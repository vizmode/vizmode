/**
 * How composting works: a heap cut in half, with its core's temperature
 * over the weeks, the microbes at work in it and the small animals that
 * wait at its foot, each in a lens, and where every 100 kg put in has
 * gone. "course" runs from a heap just piled to compost
 * (notebooks/assets.md, "How composting works").
 */

import { Annelid } from "./annelid.ts";
import { silhouetteOf } from "./anatomy.ts";
import { rounded } from "./arthropod.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, dist, dots, facets, ribbon, soft, strokes } from "./cell-geom.ts";
import type { Component } from "./component.ts";
import { component, z } from "./component.ts";
import { borrowed, co2, merged, rods } from "./cycle-place.ts";
import { AXIS, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { Fungus, drawFungus, fungusBuild } from "./fungus.ts";
import type { Vec } from "./geometry.ts";
import { Isopod } from "./isopod.ts";
import { clamp, lerp, window } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/**
 * The counts and their days. A tended heap stays at 49 to 66 °C for
 * several weeks and is turned for 4 to 6, shrinks to about half its
 * volume in that time, and cures for 2 to 3 months more at 27 to 43 °C
 * (Washington State University Extension 2017). It begins to warm within
 * 1 to 3 days, and past 40 °C the microbes that love heat take over
 * (University of Alaska Fairbanks; Cornell).
 */
export const STEPS = [
  { name: "piled", days: 0 },
  { name: "warming", days: 2 },
  { name: "hot", days: 7 },
  { name: "cooling", days: 42 },
  { name: "curing", days: 70 },
  { name: "compost", days: 120 },
] as const;
export const LAST = STEPS.length - 1;
/** Above this, in degrees Celsius, the microbes that love heat take over. */
export const LOVES_HEAT = 40;
/** The air's temperature round the heap: chosen, a mild spring's. */
export const AIR = 15;

export function daysAt(course: number): number {
  const i = Math.min(LAST - 1, Math.floor(course));
  return lerp(STEPS[i]!.days, STEPS[i + 1]!.days, course - i);
}
/** The core's temperature by the day, in degrees Celsius. */
export const heatAt = rounded([
  [0, AIR],
  [2, 40],
  [7, 62],
  [24, 58],
  [42, 45],
  [70, 33],
  [120, AIR + 1],
]);
/**
 * How much of what will be lost has gone by the day. Half of the carbon
 * dioxide that left a heap in 14 weeks left in its first 3 (Vergara and
 * Silver 2019); water is dried off by the same heat.
 */
export const goneAt = rounded([
  [0, 0],
  [2, 0.05],
  [7, 0.22],
  [21, 0.5],
  [42, 0.74],
  [70, 0.9],
  [120, 1],
]);
/** Its volume, over what it was. */
export const volumeAt = rounded([
  [0, 1],
  [7, 0.86],
  [42, 0.5],
  [120, 0.42],
]);
/**
 * Where 100 kg of kitchen and garden waste went, all told, in six home
 * bins over a year (Andersen and others 2011, table 1): 390 kg was left
 * of 1,091, 279 of it water, where 811 was water at the start.
 */
export const GONE = { water: 49, breath: 15 } as const;
export function weights(day: number): {
  water: number;
  breath: number;
  left: number;
} {
  const g = goneAt(day);
  const [water, breath] = [GONE.water * g, GONE.breath * g];
  return { water, breath, left: 100 - water - breath };
}

export function timeSaid(course: number): string {
  const d = daysAt(course);
  const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  return course < 0.02
    ? "just piled"
    : d < 6.5
      ? many(Math.max(1, Math.round(d)), "day")
      : d < 101
        ? many(Math.round(d / 7), "week")
        : many(Math.round(d / 30), "month");
}

// ----- Where things stand ----------------------------------------------------------------------

const HUES = {
  soil: "#6b4f38",
  soilDeep: "#54402f",
  mixed: "#a58457",
  humus: "#3b2a1e",
  crumb: "#644c39",
  crumbLit: "#8b6f55",
  leaf: "#c08a4a",
  leafDark: "#9a6a34",
  grass: "#7fa04a",
  green: "#5d8f3c",
  carrot: "#e08a3c",
  peel: "#e3c04e",
  core: "#efe3bd",
  skin: "#b5423a",
  shell: "#f3ead9",
  twig: "#6f5338",
  hot: "#f0522b",
  hotCore: "#ffb347",
  warm: "#4f8f86",
  warmLit: "#8cc4b8",
  lover: "#d9632c",
  loverLit: "#f7b183",
  thread: "#f5efe0",
  ray: "#a9a49a",
  water: "#6fa8d6",
  breath: "#8d9299",
  air: "#7fb2d8",
  steel: "#8f979e",
  field: "#dccdab",
  worm: "#d8656a",
  louse: "#6f747c",
  ring: "#ffd23f",
} as const;

/** The heap as it is piled: 5 feet wide at its foot and 3 high, which holds a cubic yard as a paraboloid. */
export const HEAP = { x: 0.35, foot: -2.85, half: 2.95, high: 3.54 } as const;
/** Centimeters in one unit of the heap. */
export const HEAP_UNIT = 76.2 / HEAP.half;
/** How large it is beside what it was, in each of its measures. */
export const sizeAt = (day: number): number => libm.cbrt(volumeAt(day));

const rough = (u: number): number =>
  0.022 * libm.sin(13 * u + 1) + 0.014 * libm.sin(31 * u + 2.3);
/** The top of the heap over its foot, `u` from -1 to 1 across it. */
const topAt = (u: number): number =>
  HEAP.high * Math.max(0, (1 - u * u) * (1 + rough(u)));
/** A place in the heap by its share of the width and of its first height. */
const inHeap = (u: number, y: number, s: number): Vec => [
  HEAP.x + HEAP.half * u * s,
  HEAP.foot + y * s,
];
const outlineOf = (s: number, n = 60): Vec[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const u = (2 * i) / n - 1;
    return inHeap(u, topAt(u), s);
  });
/** The hottest place in it. */
const CORE = { u: 0, y: 0.42 * HEAP.high } as const;

// ----- What is in it ------------------------------------------------------------------------------

type Kind =
  | "leaf"
  | "grass"
  | "green"
  | "carrot"
  | "peel"
  | "apple"
  | "shell"
  | "twig";
/**
 * What each kind of scrap is like: its share of the pieces, how long it
 * is in centimeters, and by what share of the loss it has gone. Sugars
 * and soft tissue go first and wood last (Cornell).
 */
const KINDS: Readonly<
  Record<Kind, { share: number; long: number; goes: number }>
> = {
  leaf: { share: 0.4, long: 8, goes: 0.9 },
  grass: { share: 0.17, long: 9, goes: 0.55 },
  green: { share: 0.12, long: 8, goes: 0.6 },
  carrot: { share: 0.07, long: 6, goes: 0.65 },
  peel: { share: 0.06, long: 13, goes: 0.7 },
  apple: { share: 0.05, long: 7, goes: 0.65 },
  shell: { share: 0.05, long: 4.5, goes: 3 },
  twig: { share: 0.08, long: 15, goes: 2 },
};
interface Scrap {
  readonly kind: Kind;
  readonly u: number;
  readonly y: number;
  readonly turn: number;
  readonly big: number;
}
const SCRAPS: readonly Scrap[] = (() => {
  const all: Scrap[] = [];
  const [cols, rows] = [19, 11];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const u =
        ((i + 0.5 + 0.8 * (hashed(k, 1) - 0.5) + (j % 2) * 0.5) / cols) * 2 - 1;
      const y = ((j + 0.5 + 0.7 * (hashed(k, 2) - 0.5)) / rows) * HEAP.high;
      if (y > topAt(u) - 0.2) {
        continue;
      }
      let pick = hashed(k, 3);
      const kind =
        (Object.keys(KINDS) as Kind[]).find(
          (n) => (pick -= KINDS[n].share) < 0,
        ) ?? "leaf";
      all.push({
        kind,
        u,
        y,
        turn: TAU * hashed(k, 4),
        big: 0.8 + 0.4 * hashed(k, 5),
      });
    }
  }
  return all;
})();

/** Shapes of one length, their middle at the origin, by what they are filled with. */
const SHAPES: Readonly<
  Record<Kind, readonly { fill: string; loop: readonly Vec[] }[]>
> = {
  leaf: [
    {
      fill: HUES.leaf,
      loop: [
        [-0.5, 0],
        [-0.25, 0.2],
        [0.05, 0.25],
        [0.32, 0.13],
        [0.5, 0.02],
        [0.3, -0.12],
        [0, -0.2],
        [-0.3, -0.16],
      ],
    },
    {
      fill: HUES.leafDark,
      loop: ribbon(
        [
          [-0.5, 0],
          [0, 0.03],
          [0.46, 0.02],
        ],
        () => 0.022,
      ),
    },
  ],
  grass: [
    {
      fill: HUES.grass,
      loop: ribbon(
        [
          [-0.5, -0.1],
          [0, 0.06],
          [0.5, 0],
        ],
        (u) => 0.055 * (1.05 - u),
      ),
    },
  ],
  green: [
    {
      fill: HUES.green,
      loop: [
        [-0.5, 0],
        [-0.2, 0.24],
        [0.15, 0.26],
        [0.5, 0.02],
        [0.15, -0.22],
        [-0.2, -0.22],
      ],
    },
    {
      fill: HUES.grass,
      loop: ribbon(
        [
          [-0.5, 0],
          [0, 0.02],
          [0.44, 0.02],
        ],
        () => 0.025,
      ),
    },
  ],
  carrot: [
    {
      fill: HUES.carrot,
      loop: ribbon(
        [
          [-0.42, 0.03],
          [0, 0],
          [0.45, 0.04],
        ],
        (u) => 0.17 * (1 - 0.75 * u),
      ),
    },
  ],
  peel: [
    {
      fill: HUES.peel,
      loop: ribbon(
        [
          [-0.5, -0.12],
          [-0.2, 0.1],
          [0.15, 0.13],
          [0.5, -0.1],
        ],
        (u) => 0.09 * (1 - 0.6 * Math.abs(2 * u - 1)),
      ),
    },
    {
      fill: HUES.leafDark,
      loop: ribbon(
        [
          [-0.5, -0.12],
          [-0.44, -0.07],
          [-0.4, -0.04],
        ],
        () => 0.045,
      ),
    },
  ],
  apple: [
    {
      fill: HUES.core,
      loop: [
        [-0.36, 0.2],
        [-0.1, 0.09],
        [0.1, 0.09],
        [0.36, 0.2],
        [0.36, -0.2],
        [0.1, -0.09],
        [-0.1, -0.09],
        [-0.36, -0.2],
      ],
    },
    {
      fill: HUES.skin,
      loop: ribbon(
        [
          [-0.36, 0.22],
          [-0.41, 0],
          [-0.36, -0.22],
        ],
        () => 0.055,
      ),
    },
    {
      fill: HUES.skin,
      loop: ribbon(
        [
          [0.36, 0.22],
          [0.41, 0],
          [0.36, -0.22],
        ],
        () => 0.055,
      ),
    },
  ],
  shell: [
    {
      fill: HUES.shell,
      loop: [
        [-0.5, 0.1],
        [-0.3, -0.24],
        [0.1, -0.34],
        [0.46, -0.08],
        [0.3, 0.02],
        [0.14, -0.06],
        [-0.06, 0.08],
        [-0.26, 0],
      ],
    },
  ],
  twig: [
    {
      fill: HUES.twig,
      loop: ribbon(
        [
          [-0.5, 0],
          [0, 0.03],
          [0.5, -0.02],
        ],
        () => 0.032,
      ),
    },
  ],
};

/** The scraps left, smaller and browner as they rot, one shape a color. */
function scraps(day: number): Element[] {
  const gone = goneAt(day);
  const s = sizeAt(day);
  const by = new Map<string, Vec[][]>();
  for (const p of SCRAPS) {
    const kind = KINDS[p.kind];
    const rot = clamp(gone / (kind.goes * (0.85 + 0.3 * hashed(p.turn, 6))));
    const size =
      ((kind.long * p.big) / HEAP_UNIT) * Math.sqrt(Math.max(0, 1 - rot));
    if (size < 0.05) {
      continue;
    }
    const [x, y] = inHeap(p.u, p.y, s);
    const [c, n] = [libm.cos(p.turn), libm.sin(p.turn)];
    for (const { fill, loop } of SHAPES[p.kind]) {
      const all = by.get(fill) ?? [];
      all.push(
        loop.map(([a, b]): Vec => [
          x + size * (a * c - b * n),
          y + size * (a * n + b * c),
        ]),
      );
      by.set(fill, all);
    }
  }
  // What lasts, wood and shell, keeps its color; what rots goes brown.
  const lasts = new Set<string>([HUES.shell, HUES.twig]);
  return [...by].map(([fill, loops]) =>
    soft(
      loops,
      lasts.has(fill)
        ? mix(fill, HUES.crumbLit, 0.3 * gone)
        : mix(fill, HUES.crumb, clamp(1.05 * gone)),
    ),
  );
}

/** The crumbs that what rots turns into. */
const CRUMBS: readonly (readonly [number, number, number, number])[] =
  Array.from({ length: 420 }, (_, i) => {
    const u = 1.9 * (hashed(i, 11) - 0.5);
    const y = hashed(i, 12) * topAt(u) * 0.97;
    return [u, y, 0.02 + 0.045 * hashed(i, 13), hashed(i, 14)] as const;
  });
function crumbs(day: number): Element[] {
  const gone = goneAt(day);
  const s = sizeAt(day);
  const shown = CRUMBS.filter(([, , , k]) => k < gone);
  const some = (lit: boolean) =>
    shown
      .filter((_, i) => (i % 3 === 0) === lit)
      .map(([u, y, r]) => [...inHeap(u, y, s), r] as const);
  return shown.length < 6
    ? []
    : [
        dots(some(false), mix(HUES.mixed, HUES.crumb, gone)),
        dots(some(true), mix(HUES.leaf, HUES.crumbLit, gone)),
      ];
}

/** How hot it is at each depth, from the heap's skin to its core, drawn as a glow. */
/** Fainter than this, a part isn't drawn: it couldn't be seen, or named. */
const FAINT = 0.06;
const seen = (opacity: number): number => (opacity < FAINT ? 0 : opacity);

function glow(day: number): Element[] {
  const s = sizeAt(day);
  const heat = clamp((heatAt(day) - AIR) / 48);
  if (heat < 0.21) {
    return [];
  }
  const [cx, cy] = inHeap(CORE.u, CORE.y, s);
  const rim = outlineOf(s);
  return [
    group(
      { key: "heat", opacity: 0.92 * heat },
      [0.94, 0.8, 0.66, 0.52, 0.38, 0.24].map((k, i) =>
        soft(
          [
            [
              ...rim.filter((_, j) => j % 4 === 0),
              inHeap(0.5, 0.02, s),
              inHeap(-0.5, 0.02, s),
            ].map(([x, y]): Vec => [cx + k * (x - cx), cy + k * (y - cy)]),
          ],
          mix(HUES.hot, HUES.hotCore, i / 5),
          { opacity: 0.17 + 0.02 * i },
        ),
      ),
    ),
  ];
}

// ----- Threads ---------------------------------------------------------------------------------------

/** The library's black bread mold (rigs/species/black_bread_mold.json). */
const MOLD = {
  form: "mold",
  count: 3,
  septa: false,
  spore: { length: 11, width: 8 },
  colors: { mycelium: "#f2ecdf", sporangium: "#3f3a36", spore: "#5c5148" },
} as const;

/** One thread and the ones that branch off it, each shorter and turned aside. */
function branching(
  salt: number,
  turn: number,
  long: number,
  depth: number,
): Vec[][] {
  const bend = 0.9 * (hashed(salt, 25) - 0.5);
  const line = [0, 0.33, 0.67, 1].map((t): Vec => [
    long * t * libm.cos(turn + bend * t),
    long * t * libm.sin(turn + bend * t),
  ]);
  if (depth === 0) {
    return [line];
  }
  const off = ([1, 2, 3] as const).flatMap((k) => {
    const [x, y] = line[k]!;
    const side = (k + salt) % 2 === 0 ? 1 : -1;
    return branching(
      7 * salt + k,
      turn + bend * (k / 3) + side * (0.45 + 0.5 * hashed(salt + k, 26)),
      long * (0.42 + 0.2 * hashed(salt + k, 27)),
      depth - 1,
    ).map((l) => l.map(([a, b]): Vec => [x + a, y + b]));
  });
  return [line, ...off];
}
/** Where fungi grow: first in the outer layer, which stays cooler, then further in. */
const THREADS = Array.from({ length: 24 }, (_, i) => {
  const outer = i < 13;
  const u = outer ? -0.87 + (1.74 * i) / 12 : 1.35 * (hashed(i, 21) - 0.5);
  const deep = outer ? 0.9 - 0.05 * (i % 3) : 0.2 + 0.55 * hashed(i, 22);
  const start = TAU * hashed(i, 23);
  return {
    u,
    y: topAt(u) * deep,
    outer,
    arms: [0, 1, 2].flatMap((k) =>
      branching(31 * i + k + 1, start + (TAU * k) / 3, 0.24, 2),
    ),
  };
});
/** How far fungi have grown: in the outer layer while the core is hot, all through it once it has cooled. */
const fungiAt = rounded([
  [0, 0],
  [4, 0.1],
  [14, 0.6],
  [42, 0.7],
  [70, 1],
  [120, 1],
]);
const spreadAt = (day: number): number => window(day, 42, 72);
function threads(day: number): Element[] {
  const s = sizeAt(day);
  const all = THREADS.flatMap(({ u, y, outer, arms }) => {
    const k = outer ? fungiAt(day) : spreadAt(day);
    if (k < 0.08) {
      return [];
    }
    const [x, h] = inHeap(u, y, s);
    return arms.map((arm) =>
      arm.map(([a, b]): Vec => [x + k * a, Math.max(HEAP.foot, h + k * b)]),
    );
  });
  return all.length === 0
    ? []
    : [
        strokes(all, HUES.thread, 0.012, {
          key: "fungi",
          // They thin out as what they feed on does.
          opacity: lerp(0.85, 0.45, window(day, 74, 118)),
        }),
      ];
}

// ----- The small animals ------------------------------------------------------------------------------

/** How far they have come from the soil under its edge into the heap: they keep off its heat. */
export const movedIn = (day: number): number => window(day, 44, 68);
/** Where each lives once it has cooled: how far across the heap, and how high. */
const HOMES: readonly Vec[] = [
  [-0.58, 0.5],
  [0.55, 0.5],
  [-0.33, 0.98],
  [0.28, 0.42],
  [-0.12, 0.42],
  [0.3, 1.12],
  [-0.46, 1.72],
  [0.62, 1.02],
  [-0.16, 2.45],
  [0.4, 1.85],
  [0.04, 0.9],
];
const WORMS = HOMES.map(([u, y], i) => {
  const side = i % 2 === 0 ? -1 : 1;

  return {
    // Two rows under each edge of the heap.
    from: [
      HEAP.x + side * (1.6 + 0.34 * (i >> 1) + 0.1 * hashed(i, 31)),
      0.15 + 0.18 * ((i >> 1) % 2),
    ] as const,
    u,
    y,
    turn: 1.2 * (hashed(i, 34) - 0.5),
    bend: hashed(i, 35),
    louse: i % 4 === 3,
  };
});
/** A worm as long as it is beside the heap: 9 cm. */
const WORM_LONG = 9 / HEAP_UNIT;
/** Where one is on a day: it goes through the soil till it is under its place, then up. */
function placeOf(w: (typeof WORMS)[number], day: number): Vec {
  const [x, y] = inHeap(w.u, w.y, sizeAt(day));
  const k = movedIn(day);
  return [
    lerp(w.from[0], x, clamp(2 * k)),
    lerp(HEAP.foot - w.from[1], y, clamp(2 * k - 1)),
  ];
}
/** A worm from tail to head, its middle in the middle. */
function spineOf(w: (typeof WORMS)[number], day: number): Vec[] {
  const [x, y] = placeOf(w, day);
  const turn = w.turn * movedIn(day);
  const [c, n] = [libm.cos(turn), libm.sin(turn)];
  return Array.from({ length: 9 }, (_, i): Vec => {
    const a = (i / 8 - 0.5) * WORM_LONG;
    const b = 0.05 * libm.sin((i / 8) * TAU * (0.7 + 0.5 * w.bend) + w.bend);
    return [x + a * c - b * n, y + a * n + b * c];
  });
}
function animals(day: number): Element[] {
  const at = (w: (typeof WORMS)[number]): Vec => placeOf(w, day);
  return [
    group({ key: "worms" }, [
      soft(
        WORMS.filter((w) => !w.louse).map((w) =>
          ribbon(spineOf(w, day), (u) => 0.03 * (1 - 0.3 * u)),
        ),
        HUES.worm,
      ),
    ]),
    group({ key: "woodlice" }, [
      dots(
        WORMS.filter((w) => w.louse).flatMap((w) => {
          const [x, y] = at(w);
          return [-0.022, 0, 0.022].map((d) => [x + d, y, 0.024] as const);
        }),
        HUES.louse,
      ),
    ]),
  ];
}

// ----- The heap -----------------------------------------------------------------------------------------

/** What goes in and out: air drawn in at its foot, and carbon dioxide and water vapor off its top. */
const RISE = [-0.62, -0.2, 0.22, 0.6] as const;
/** A wisp of vapor off the top, and a molecule of the gas between two. */
function riseOf(i: number, k: number, s: number): Vec[] {
  const u = 0.62 * RISE[i]!;
  const [x, y] = inHeap(u, topAt(u), s);
  const tall = (0.55 + 0.35 * k) * (0.85 + 0.3 * hashed(i, 41));
  return Array.from({ length: 6 }, (_, j): Vec => [
    x + 0.09 * libm.sin(1.6 * j + i),
    y + 0.1 + (tall * j) / 5,
  ]);
}
function gasOf(i: number, k: number, s: number): Vec {
  const u = 0.26 * ((i >> 1) - 1);
  const [x, y] = inHeap(u, topAt(u), s);
  const low = i % 2 === 0;
  return [
    x + (low ? 0.05 : -0.05),
    y + 0.08 + (low ? 0.36 : 0.78) * (0.6 + 0.4 * k),
  ];
}
/** How hard it is breathing, by how far its core is above the air. */
const workAt = (day: number): number => clamp((heatAt(day) - AIR - 1.5) / 40);
function breath(course: number): Element[] {
  const day = daysAt(course);
  const s = sizeAt(day);
  const k = workAt(day);
  if (k < FAINT) {
    return [];
  }
  const vapor = RISE.map((_, i) => riseOf(i, k, s));
  const gas = Array.from({ length: 6 }, (_, i) =>
    co2(0.065)(gasOf(i, k, s), 1.3 * hashed(i, 43)),
  ).flat();
  const drawn = [-1, 1].map((side) => {
    const [x, y] = inHeap(0.98 * side, 0.32, s);
    const line: Vec[] = [
      [x + 0.72 * side, y - 0.08],
      [x + 0.3 * side, y - 0.04],
      [x - 0.28 * side, y + 0.1],
    ];
    return { line, side, tip: line[2]! };
  });
  return [
    group({ key: "airIn", opacity: k }, [
      strokes(
        drawn.map((d) => d.line),
        HUES.air,
        0.075,
      ),
      facets(
        drawn.map(({ tip: [x, y], side }): Vec[] => [
          [x + 0.05 * side, y + 0.15],
          [x - 0.2 * side, y + 0.07],
          [x + 0.03 * side, y - 0.12],
        ]),
        HUES.air,
      ),
    ]),
    group({ key: "waterVapor", opacity: 0.85 * k }, [
      strokes(vapor, HUES.water, 0.05),
    ]),
    group({ key: "carbonDioxide", opacity: k }, merged(gas)),
  ];
}

/** A thermometer for compost: a dial on a long stem, its tip in the core. */
const STEM = { long: 2.75, lean: 0.95 } as const;
const DIAL = 0.36;
function headOf(day: number): Vec {
  const [x, y] = inHeap(CORE.u, CORE.y, sizeAt(day));
  return [
    x + STEM.long * libm.cos(STEM.lean),
    y + STEM.long * libm.sin(STEM.lean),
  ];
}
function thermometer(day: number): Element[] {
  const [x, y] = inHeap(CORE.u, CORE.y, sizeAt(day));
  const head = headOf(day);
  // From lower left round to lower right, 0 to 80 degrees.
  const turn = (t: number): number => (Math.PI * (225 - (270 * t) / 80)) / 180;
  const on = (r: number, t: number): Vec => [
    head[0] + r * libm.cos(turn(t)),
    head[1] + r * libm.sin(turn(t)),
  ];
  const arc = (from: number, to: number): Vec[] =>
    Array.from({ length: 13 }, (_, i) => on(0.27, lerp(from, to, i / 12)));
  return [
    group({ key: "thermometer" }, [
      path(P.polyline([[x, y], head]), {
        key: "stem",
        fill: null,
        stroke: HUES.steel,
        width: 0.055,
        cap: "round",
      }),
      dots([[x, y, 0.05]], HUES.steel, { key: "tip" }),
      dots([[...head, DIAL]], HUES.steel, { key: "case" }),
      dots([[...head, DIAL - 0.045]], "#fbf8f0", { key: "face" }),
      strokes([arc(0, LOVES_HEAT)], HUES.warm, 0.05, { key: "cool" }),
      strokes([arc(LOVES_HEAT, 80)], HUES.hot, 0.05, { key: "hot" }),
      path(P.polyline([head, on(0.22, heatAt(day))]), {
        key: "needle",
        fill: null,
        stroke: "#2f2a26",
        width: 0.045,
        cap: "round",
      }),
      dots([[...head, 0.045]], "#2f2a26", { key: "pin" }),
    ]),
  ];
}

const GROUND = { from: -3.35, to: 3.95, deep: 0.5 } as const;
function heap(course: number): Element[] {
  const day = daysAt(course);
  const s = sizeAt(day);
  const gone = goneAt(day);
  const rim = outlineOf(s);
  const body = [...rim, inHeap(1, 0, s), inHeap(-1, 0, s)];
  return [
    group({ key: "ground" }, [
      facets(
        [
          [
            [GROUND.from, HEAP.foot],
            [GROUND.to, HEAP.foot],
            [GROUND.to, HEAP.foot - GROUND.deep],
            [GROUND.from, HEAP.foot - GROUND.deep],
          ],
        ],
        HUES.soil,
        {
          key: "soil",
          fill: {
            gradient: "linear",
            from: [0, HEAP.foot],
            to: [0, HEAP.foot - GROUND.deep],
            stops: [
              [0, HUES.soil],
              [1, HUES.soilDeep],
            ],
          },
        },
      ),
    ]),
    ...part(
      "firstSize",
      [
        path(P.polyline(outlineOf(1)), {
          fill: null,
          stroke: AXIS,
          width: 0.035,
          dash: [0.12, 0.1],
        }),
      ],
      seen(window(day, 3, 12)),
    ),
    group({ key: "heap" }, [
      facets([body], mix(HUES.mixed, HUES.humus, gone), { key: "mass" }),
      group({ key: "crumbs", clip: P.polyline(body, true) }, crumbs(day)),
      group({ key: "scraps", clip: P.polyline(body, true) }, scraps(day)),
      ...glow(day),
      group({ key: "within", clip: P.polyline(body, true) }, threads(day)),
    ]),
    ...animals(day),
    ...breath(course),
    ...thermometer(day),
  ];
}

// ----- The lens on the microbes ------------------------------------------------------------------------

export const LENS = 1.2;
const MICROBES: Vec = [-5.2, 0.5];
const ANIMALS: Vec = [-5.2, -2.12];
/** Micrometers in one unit of the microbes' lens, and centimeters in one of the animals'. */
const MICRON = 10;
const CENTI = 1.75;

/** How many are at work, over the most there are. */
export const warmAt = rounded([
  [0, 0.15],
  [2, 1],
  [4, 0.4],
  [7, 0],
  [42, 0.02],
  [70, 0.75],
  [120, 0.5],
]);
export const loversAt = rounded([
  [0, 0],
  [1, 0],
  [2, 0.12],
  [7, 1],
  [24, 0.95],
  [42, 0.5],
  [58, 0],
  [120, 0],
]);
/** Places in the lens, no two close: `n` of them, by turns round from the middle. */
const places = (
  n: number,
  salt: number,
): (readonly [number, number, number])[] =>
  Array.from({ length: n }, (_, i) => {
    const r = 1.06 * Math.sqrt((i + 0.6) / n);
    const a = 2.399963 * i + salt;
    return [
      r * libm.cos(a),
      r * libm.sin(a),
      Math.PI * hashed(i, 51 + salt),
    ] as const;
  });
const ALL_MICROBES = places(46, 0.4);
const WARM = ALL_MICROBES.filter((_, i) => i % 2 === 0);
/** Where the gas they breathe out is drawn: the clearest places between them. */
const CLEAR: readonly Vec[] = (() => {
  const taken: Vec[] = ALL_MICROBES.map(([x, y]) => [x, y]);
  const room = (p: Vec): number => Math.min(...taken.map((q) => dist(p, q)));
  const spots: Vec[] = Array.from({ length: 400 }, (_, i) => {
    const r = 1.02 * Math.sqrt((i + 0.5) / 400);
    return [r * libm.cos(2.399963 * i), r * libm.sin(2.399963 * i)];
  });
  return Array.from({ length: 6 }, () => {
    const best = spots.reduce((a, b) => (room(b) > room(a) ? b : a));
    taken.push(best);
    return best;
  });
})();
const LOVERS = ALL_MICROBES.filter((_, i) => i % 2 === 1);

/** A thread of the library's mold, its food and the enzymes it lets out left off. */
const HYPHA: Component = {
  ...Fungus,
  render: (p) => {
    const found: Element[] = [];
    const look = (els: readonly Element[]): void => {
      for (const e of els) {
        if (e.key === "hyphae" || e.key === "nuclei") {
          found.push(e);
        } else if (e.kind === "group") {
          look(e.children);
        }
      }
    };
    look(drawFungus(fungusBuild(p as Record<string, unknown>)));
    return found;
  },
};

/** How far a thread of a fungus has grown into the lens. */
const grownAt = (day: number): number => window(day, 44, 72);
const raysAt = (day: number): number => window(day, 24, 60);
/** How high the `i`th thread of the actinomycetes runs, by its share of the way across. */
const rayAt = (i: number, t: number): number =>
  -0.95 +
  0.42 * i +
  0.16 * libm.sin(7.8 * t + 2 * i) +
  0.48 * t * (i % 2 === 0 ? 1 : -0.6);

function microbes(course: number): Element[] {
  const day = daysAt(course);
  const gone = goneAt(day);
  const count = (n: number, k: number) => Math.round(n * k);
  const warm = WARM.slice(0, count(WARM.length, warmAt(day)));
  const lovers = count(LOVERS.length, loversAt(day));
  const grown = grownAt(day);
  const rays = raysAt(day);
  const work = workAt(day);
  const scrap: Vec[] = [
    [-1.4, -0.35],
    [-0.8, -0.5],
    [-0.2, -0.42],
    [0.4, -0.62],
    [1.4, -0.5],
    [1.4, -1.4],
    [-1.4, -1.4],
  ].map(([x, y]): Vec => [x!, y! - 0.62 * gone]);
  return [
    circle(LENS, { key: "field", fill: HUES.field, stroke: null }),
    group({ key: "inside", clip: P.circle(0, 0, LENS) }, [
      soft([scrap], mix("#b98f55", "#7b5c3e", gone), { key: "scrap" }),
      ...part(
        "actinomycetes",
        [
          strokes(
            Array.from({ length: 5 }, (_, i): Vec[] => {
              return Array.from({ length: 7 }, (_unused, j): Vec => [
                lerp(-1.3, lerp(-1.3, 1.3, rays), j / 6),
                rayAt(i, j / 6),
              ]);
            }),
            HUES.ray,
            0.055,
          ),
        ],
        seen(rays),
      ),
      ...part("warmMicrobes", [
        ...(warm.length === 0
          ? []
          : rods(warm, 3 / MICRON, 1 / MICRON, HUES.warm, HUES.warmLit)),
      ]),
      ...part("heatLovers", [
        ...(lovers === 0
          ? []
          : rods(
              LOVERS.slice(0, lovers),
              3.6 / MICRON,
              1.1 / MICRON,
              HUES.lover,
              HUES.loverLit,
            )),
        // Those not at work wait as spores.
        ...(lovers === LOVERS.length
          ? []
          : [
              dots(
                LOVERS.slice(lovers).map(([x, y]) => [x, y, 0.045] as const),
                HUES.lover,
                { key: "spores" },
              ),
              dots(
                LOVERS.slice(lovers).map(([x, y]) => [x, y, 0.02] as const),
                HUES.loverLit,
                { key: "sporeMiddles" },
              ),
            ]),
      ]),
      ...(grown < 0.03
        ? []
        : [
            group(
              {
                key: "fungalThread",
                at: [-2.7 + 2.7 * grown, -0.5],
                rotate: 8,
                scale: 0.9,
              },
              borrowed("compost hypha", HYPHA, { ...MOLD, organ: "hypha" }),
            ),
          ]),
      ...part(
        "gas",
        merged(CLEAR.map((p, i) => co2(0.042)(p, TAU * hashed(i, 63))).flat()),
        seen(work),
      ),
    ]),
    circle(LENS, { key: "rim", fill: null, stroke: HUES.steel, width: 0.05 }),
  ];
}

// ----- The lens on the animals --------------------------------------------------------------------------

const WIGGLER = {
  form: "earthworm",
  segments: 95,
  clitellum: [26, 32],
  tubercles: [28, 30],
  prostomium: "epilobic",
  bands: true,
  proportions: { width: 0.05, tail: 0.8 },
  color: "#8c3036",
  bellyColor: "#b0605a",
  headColor: "#7a2a30",
  tailColor: "#c9a35a",
  clitellumColor: "#b0524a",
  markColor: "#5e2420",
  lives: "litter",
} as const;

function visitors(course: number): Element[] {
  const day = daysAt(course);
  const k = movedIn(day);
  const floor = mix(HUES.soilDeep, mix(HUES.humus, HUES.crumb, 0.35), k);
  const bits = Array.from({ length: 60 }, (_, i) => {
    const r = 1.2 * Math.sqrt(hashed(i, 71));
    const a = TAU * hashed(i, 72);
    return [
      r * libm.cos(a),
      r * libm.sin(a),
      0.03 + 0.05 * hashed(i, 73),
    ] as const;
  });
  return [
    circle(LENS, { key: "field", fill: floor, stroke: null }),
    group({ key: "inside", clip: P.circle(0, 0, LENS) }, [
      dots(bits.slice(0, 36), mix("#3f2f22", "#241811", k), { key: "dark" }),
      dots(bits.slice(36), mix("#86684c", HUES.crumbLit, k), { key: "light" }),
      ...part(
        "leaves",
        [
          soft(
            [
              [-0.55, 0.72, 0.5, 0.7],
              [0.62, 0.02, 0.62, -0.5],
              [-0.35, -0.86, 0.55, 0.2],
            ].map(([x, y, l, a]) =>
              SHAPES.leaf[0]!.loop.map(([p, q]): Vec => [
                x! + l! * (p * libm.cos(a!) - q * libm.sin(a!)),
                y! + l! * (p * libm.sin(a!) + q * libm.cos(a!)),
              ]),
            ),
            HUES.leafDark,
          ),
        ],
        k,
      ),
      group(
        {
          key: "earthworm",
          at: [0.1, -0.42],
          rotate: 14,
          scale: 9 / CENTI / 4,
        },
        borrowed("compost worm", Annelid, WIGGLER),
      ),
      group(
        { key: "woodlouse", at: [-0.3, 0.42], rotate: -24, scale: 0.78 },
        borrowed("compost woodlouse", Isopod, { spots: true }),
      ),
    ]),
    circle(LENS, { key: "rim", fill: null, stroke: HUES.steel, width: 0.05 }),
  ];
}

// ----- The temperature ------------------------------------------------------------------------------------

export const CHART = {
  x0: -5.65,
  x1: 3.55,
  y0: 2.12,
  y1: 3.45,
  days: 120,
  top: 70,
} as const;
export const onChart = (day: number, t: number): Vec => [
  lerp(CHART.x0, CHART.x1, day / CHART.days),
  lerp(CHART.y0, CHART.y1, t / CHART.top),
];
const SIZE = 0.26;
function chart(course: number): Element[] {
  const now = daysAt(course);
  const curve = (from: number, to: number): Vec[] => {
    const n = Math.max(2, Math.ceil((to - from) / 1.2));
    return Array.from({ length: n + 1 }, (_, i) => {
      const d = lerp(from, to, i / n);
      return onChart(d, heatAt(d));
    });
  };
  const [x40, y40] = onChart(0, LOVES_HEAT);
  return [
    group({ key: "temperature" }, [
      facets(
        [
          [
            [x40, y40],
            [CHART.x1, y40],
            [CHART.x1, CHART.y1],
            [x40, CHART.y1],
          ],
        ],
        HUES.hot,
        { key: "hotBand", opacity: 0.16 },
      ),
      lines(
        [
          [onChart(0, CHART.top), onChart(0, 0), onChart(CHART.days, 0)],
          ...[4, 8, 12, 16].map((w): Vec[] => [
            onChart(7 * w, 0),
            [onChart(7 * w, 0)[0], CHART.y0 - 0.08],
          ]),
        ],
        0.03,
        { key: "axes" },
      ),
      ...[4, 8, 12, 16].map((w) =>
        word(
          `week${w}`,
          w === 16 ? "16 weeks" : String(w),
          [onChart(7 * w, 0)[0], CHART.y0 - 0.36],
          SIZE,
        ),
      ),
      word("forty", "40 °C", [x40 - 0.1, y40 - 0.09], SIZE, "right"),
      path(P.polyline(curve(0, CHART.days)), {
        key: "toCome",
        fill: null,
        stroke: AXIS,
        width: 0.035,
        dash: [0.1, 0.08],
      }),
      ...(now < 0.05
        ? []
        : [
            path(P.polyline(curve(0, now)), {
              key: "soFar",
              fill: null,
              stroke: HUES.hot,
              width: 0.075,
              cap: "round",
              join: "round",
            }),
          ]),
      dots([[...onChart(now, heatAt(now)), 0.11]], HUES.hot, { key: "now" }),
    ]),
  ];
}

// ----- Where 100 kg went ---------------------------------------------------------------------------------

export const BAR = { x: 4.45, wide: 0.66, foot: -2.85, tall: 6.3 } as const;
const bar = (kg: number): number => (BAR.tall * kg) / 100;
function ledger(course: number): Element[] {
  const day = daysAt(course);
  const w = weights(day);
  const [water, breathed] = [Math.round(w.water), Math.round(w.breath)];
  const left = 100 - water - breathed;
  const tops = [w.left, w.left + w.breath, 100].map((k) => BAR.foot + bar(k));
  const block = (key: string, from: number, to: number, fill: string) =>
    to - from < 0.012
      ? []
      : [
          group({ key }, [
            path(P.rect(BAR.x, from, BAR.wide, to - from), {
              fill,
              stroke: null,
            }),
          ]),
        ];
  const beside = (
    key: string,
    kg: number,
    said: string,
    from: number,
    to: number,
  ) =>
    to - from < 0.72
      ? []
      : [
          word(
            `${key}Weight`,
            `${kg} kg`,
            [BAR.x + BAR.wide + 0.14, (from + to) / 2 + 0.02],
            0.34,
            "left",
          ),
          word(
            `${key}Said`,
            said,
            [BAR.x + BAR.wide + 0.14, (from + to) / 2 - 0.32],
            0.27,
            "left",
          ),
        ];
  return [
    group({ key: "ledger" }, [
      ...block(
        "leftInHeap",
        BAR.foot,
        tops[0]!,
        mix(HUES.mixed, HUES.crumb, goneAt(day)),
      ),
      ...block("breathedOut", tops[0]!, tops[1]!, HUES.breath),
      ...block("driedOff", tops[1]!, tops[2]!, HUES.water),
      ...beside(
        "left",
        left,
        course < 0.02 ? "put in" : "left",
        BAR.foot,
        tops[0]!,
      ),
      ...beside("breath", breathed, "breathed out", tops[0]!, tops[1]!),
      ...beside("water", water, "dried off", tops[1]!, tops[2]!),
    ]),
  ];
}

// ----- The rings, and what is written ----------------------------------------------------------------------

/** Where each lens looks: the core, and the soil at the heap's foot or, once it has cooled, the heap. */
export function looksAt(course: number): { at: Vec; r: number; to: Vec }[] {
  const day = daysAt(course);
  const s = sizeAt(day);
  const [x, y] = inHeap(CORE.u - 0.2, CORE.y - 0.1, s);
  const [wx, wy] = spineOf(WORMS[0]!, day)[4]!;
  return [
    { at: [x, y], r: 0.13, to: MICROBES },
    // The first worm, wherever it has got to.
    { at: [wx, wy], r: 0.17, to: ANIMALS },
  ];
}
function joined(course: number): Element[] {
  return looksAt(course).map(({ at, r, to }, i) => {
    const d = Math.sqrt(
      (at[0] - to[0]) * (at[0] - to[0]) + (at[1] - to[1]) * (at[1] - to[1]),
    );
    const a = libm.atan2(at[1] - to[1], at[0] - to[0]);
    const half = libm.acos(clamp((LENS - r) / d, -1, 1));
    const on = (c: Vec, rr: number, b: number): Vec => [
      c[0] + rr * libm.cos(b),
      c[1] + rr * libm.sin(b),
    ];
    return group({ key: i === 0 ? "coreSpot" : "footSpot" }, [
      path(
        [1, -1].flatMap((e) =>
          P.polyline([on(to, LENS, a + e * half), on(at, r, a + e * half)]),
        ),
        {
          key: "lines",
          fill: null,
          stroke: HUES.ring,
          width: 0.025,
          opacity: 0.5,
        },
      ),
      path(P.circle(at[0], at[1], r), {
        key: "ring",
        fill: null,
        stroke: HUES.ring,
        width: 0.045,
      }),
    ]);
  });
}

function written(course: number): Element[] {
  const scale = (key: string, [x, y]: Vec, long: number, said: string) =>
    group({ key }, [
      path(P.rect(x, y + 0.05, long, 0.05), {
        key: "bar",
        fill: AXIS,
        stroke: null,
      }),
      word("said", said, [x + long / 2, y - 0.27], SIZE),
    ]);
  return [
    word(
      "time",
      `${timeSaid(course)}, ${Math.round(heatAt(daysAt(course)))} °C`,
      [CHART.x0, CHART.y1 + 0.16],
      0.42,
      "left",
    ),
    scale(
      "microbesScale",
      [MICROBES[0] + 1.27, MICROBES[1] - 0.36],
      5 / MICRON,
      "5 µm",
    ),
    // Between the lines to what the lens looks at, wherever it is.
    scale(
      "animalsScale",
      [ANIMALS[0] + 1.27, ANIMALS[1] - 0.36],
      1 / CENTI,
      "1 cm",
    ),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------

export interface CompostBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

function drawing({ course }: CompostBuild): Element[] {
  return [
    ...chart(course),
    ...heap(course),
    ...ledger(course),
    ...joined(course),
    group({ key: "microbesLens", at: MICROBES }, microbes(course)),
    group({ key: "animalsLens", at: ANIMALS }, visitors(course)),
    ...written(course),
  ];
}

export const drawCompost = (b: CompostBuild): Element[] => [
  group(
    { key: "compost", trueColor: true, scaleWidth: true },
    lined(drawing(b), b.outline, [], ["mass", "soil"], (color) =>
      silhouetteOf(
        [
          facets([outlineOf(sizeAt(daysAt(b.course)))], HUES.humus, {
            key: "outline",
          }),
        ],
        color,
      ),
    ),
  ),
];

export const COMPOST_BOUNDS: readonly [number, number, number, number] = [
  -6.65, -3.4, 6.9, 4.05,
];

export function compostAnchors(b: CompostBuild): Record<string, Vec> {
  const c = b.course;
  const day = daysAt(c);
  const here = drawnKeys(drawCompost(b));
  const s = sizeAt(day);
  const twig = SCRAPS.find((p) => p.kind === "twig" && p.y < 1.4 && p.u > 0.2)!;
  const crumb = [...CRUMBS].sort((a, b) => a[3] - b[3])[0]!;
  const thread = THREADS[3]!;
  const [worm, louse] = [WORMS[1]!, WORMS[7]!];
  const w = weights(day);
  const inLens = (at: Vec, [x, y]: readonly [number, number, number]): Vec => [
    at[0] + x,
    at[1] + y,
  ];
  const block = (from: number, to: number): Vec => [
    BAR.x + BAR.wide / 2,
    BAR.foot + bar((from + to) / 2),
  ];
  const [side, foot] = inHeap(-0.98, 0.32, s);
  const RAY = 3;

  const all: Record<string, Vec> = {
    scraps: inHeap(twig.u, twig.y, s),
    crumbs: inHeap(crumb[0], crumb[1], s),
    heat: inHeap(-0.14, 1.54, s),
    fungi: inHeap(thread.u, thread.y, s),
    worms: spineOf(worm, day)[4]!,
    woodlice: placeOf(louse, day),
    firstSize: inHeap(0.62, topAt(0.62), 1),
    airIn: [side - 0.3, foot - 0.04],
    waterVapor: riseOf(1, workAt(day), s)[2]!,
    carbonDioxide: gasOf(2, workAt(day), s),
    thermometer: headOf(day),
    temperature: onChart(day, heatAt(day)),
    warmMicrobes: inLens(MICROBES, WARM[0]!),
    heatLovers: inLens(MICROBES, LOVERS[0]!),
    actinomycetes: [
      MICROBES[0] + lerp(-1.3, lerp(-1.3, 1.3, raysAt(day)), RAY / 6),
      MICROBES[1] + rayAt(2, RAY / 6),
    ],
    fungalThread: [MICROBES[0] - 3.6 + 2.7 * grownAt(day), MICROBES[1] - 0.5],
    earthworm: [ANIMALS[0] + 0.1, ANIMALS[1] - 0.42],
    woodlouse: [ANIMALS[0] - 0.3, ANIMALS[1] + 0.42],
    leftInHeap: block(0, w.left),
    breathedOut: block(w.left, w.left + w.breath),
    driedOff: block(w.left + w.breath, 100),
  };
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}

function absentOf(b: CompostBuild): Record<string, string> {
  const here = drawnKeys(drawCompost(b));
  const cool = `the heap is as cool as the air, so nothing is breathing hard: it is drawn from "course" 1 to 4`;
  const none = `nothing has rotted yet: it is drawn from "course" 1`;
  const late = `the heap is too hot or too new for it: it is drawn from "course" 4`;
  const why: Record<string, string> = {
    heat: cool,
    airIn: cool,
    waterVapor: cool,
    carbonDioxide: cool,
    crumbs: none,
    breathedOut: none,
    driedOff: none,
    firstSize: `it hasn't shrunk enough to show: it is drawn from "course" 2`,
    fungi: `the heap is too new for their threads to show: they are drawn from "course" 2`,
    warmMicrobes: `the core is too hot for them: they are drawn at "course" 0, 1, 4 and 5`,
    actinomycetes: `their threads show late: they are drawn from "course" 3`,
    fungalThread: late,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

// ----- The component --------------------------------------------------------------------------------------

const props = z.object({
  /** The drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 a heap just piled; 1 warming; 2 at its hottest; 3 cooling, half its size; 4 curing, with fungi and worms all through it; 5 compost. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): CompostBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a heap just piled, to ${LAST}, compost, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const compostBuild = (given: Record<string, unknown>): CompostBuild =>
  buildOf(props.parse(given));

export const Compost = component({
  describe:
    "How composting works: a heap cut in half that heats itself, cools and shrinks as microbes, fungi and worms break scraps down, with its temperature and where its weight goes.",
  props,
  presets: "asset",
  render: (p: Props) => drawCompost(buildOf(p)),
  anchors: (p: Props) => compostAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => COMPOST_BOUNDS,
});
