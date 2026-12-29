/**
 * What a cataract is (notebooks/assets.md, "Cataract"): the eye cut down
 * the middle, and what its lens, clear or clouded, does to the light on
 * its way to the retina.
 *
 * "shows" picks the picture, and "step" goes through it: "light" clouds
 * the lens, "sees" is one street by day and by night, as it is and as
 * such an eye gives it, "why" is the lens's old cells and its proteins,
 * "who" is how many have one, and "operation" is how the lens is changed.
 *
 * One number says how clouded the lens is, from 0 to 1. The lens's color,
 * the rays that miss their point on the retina, and the picture seen all
 * read it (`scattered`), so they can't disagree.
 *
 * The eye is the library's own (`eye_inside`), as `Glaucoma` holds it.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, around, dots, facets, ramp, soft, strokes } from "./cell-geom.ts";
import { type Pane, picture, scattered } from "./cataract-sight.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import type { Loops, Place } from "./glaucoma.ts";
import { EYE_LOOPS, EYE_SIZE, PUPIL, figure, onPlace } from "./glaucoma.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { headAt } from "./photosynthesis.ts";
import { hashed, oval } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const CATARACT_VIEWS = [
  "light",
  "sees",
  "why",
  "who",
  "operation",
] as const;
export type CataractView = (typeof CATARACT_VIEWS)[number];
export const LAST: Readonly<Record<CataractView, number>> = {
  light: 3,
  sees: 2,
  why: 3,
  who: 1,
  operation: 4,
};
export interface CataractBuild {
  readonly shows: CataractView;
  readonly step: number;
  readonly outline?: string | undefined;
}

export const HUE = {
  said: "#8a8f98",
  humor: "#e3eff4",
  clear: "#d3e9f4",
  cloud: "#bfa36a",
  milk: "#efe2bd",
  ray: "#e39a12",
  stray: "#c9701c",
  spot: "#f2a91c",
  protein: "#5b8fb0",
  clump: "#b0843f",
  frame: "#64727e",
  bag: "#7d8ea0",
  steel: "#8b97a3",
  plastic: "#a5d8e8",
  has: "#c08a2c",
  rest: "#9aa3ad",
  after: "#2f8f88",
  harm: "#c4473a",
  causes: ["#c08a2c", "#7350b8", "#2f7fb5", "#b0447a", "#d8685f", "#9aa3ad"],
} as const;

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.42, "left"),
  word("subtitle", line, [-7.45, 3.37], 0.29, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: "left" | "center" | "right" = "left",
  color: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, align, color),
  );
/** A name and the thin line from it to what it names. */
const pointed = (
  key: string,
  s: string,
  at: Vec,
  align: "left" | "center" | "right",
  from: Vec,
  to: Vec,
): Element[] => [
  word(key, s, at, 0.25, align, HUE.said),
  lines([[from, to]], 0.018, { key: `${key}Lead`, stroke: HUE.frame }),
];
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);

// ----- The eye and its lens -------------------------------------------------------------------------

const WHOLE = EYE_LOOPS.filter((o) => o.key !== "eyeMuscles");
const loopOf = (key: string): Vec[] => WHOLE.find((o) => o.key === key)!.d[0]!;
const LENS = loopOf("lens");
/** The lens's middle, in the figure's pixels. */
export const MIDDLE: Vec = [308, 523];
/** The color of a lens this clouded. */
export const lensColor = (cloud: number): string =>
  mix(HUE.clear, HUE.cloud, cloud);
const lensIs = (cloud: number): Loops[] =>
  WHOLE.map((o) => (o.key === "lens" ? { ...o, fill: lensColor(cloud) } : o));
/** The eye, the pupil open, and its lens this clouded. */
const eyeAt = (at: Place, cloud: number): Element[] => {
  const to = onPlace(at, ...EYE_SIZE);
  return [
    facets([box(231, PUPIL.y0 - 14, 285, PUPIL.y1 + 14).map(to)], HUE.humor),
    ...figure(lensIs(cloud), to),
  ];
};

// ----- "light" ----------------------------------------------------------------------------------------

/** How clouded the lens is at a step: a third more each. */
export const cloudAt = (step: number): number => clamp(step / LAST.light);
export const RAYS = 10;
/** Where the light meets on the retina, in the figure's pixels: straight behind the lens. */
export const POINT: Vec = [714, 523];
/** How far each ray is turned once it is scattered, in degrees, and in what order they are. */
const TURNED = [-31, 24, -13, 38, 16, -42, -20, 30, -9, 12] as const;
const ORDER = [3, 6, 1, 4, 9, 0, 7, 2, 8, 5] as const;
/** How far ray `i` is off its way, 0 to 1: of ten rays as many as the lens scatters. */
export const offAt = (i: number, cloud: number): number =>
  clamp(RAYS * scattered(cloud) - ORDER[i]!);
/** Where a ray within the eye meets its back wall. */
function backWall([x, y]: Vec, a: number): Vec {
  const jelly = loopOf("vitreous");
  const [dx, dy] = [libm.cos(a), libm.sin(a)];
  let far = 0;
  jelly.forEach((p, i) => {
    const q = jelly[(i + 1) % jelly.length]!;
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const over = dx * ey - dy * ex;
    if (Math.abs(over) > 1e-9) {
      const t = ((p[0] - x) * ey - (p[1] - y) * ex) / over;
      const u = ((p[0] - x) * dy - (p[1] - y) * dx) / over;
      if (u >= 0 && u <= 1) {
        far = Math.max(far, t);
      }
    }
  });
  return [x + dx * far, y + dy * far];
}
export interface Ray {
  /** From outside the eye, by the cornea and the lens, to the retina, in the figure's pixels. */
  readonly way: readonly Vec[];
  readonly off: number;
}
export const raysAt = (cloud: number): Ray[] =>
  Array.from({ length: RAYS }, (_, i): Ray => {
    const h = lerp(-43, 43, i / (RAYS - 1));
    const front: Vec = [160 + (h * h) / 210, MIDDLE[1] + h];
    const within: Vec = [MIDDLE[0], MIDDLE[1] + 0.8 * h];
    const off = offAt(i, cloud);
    const straight = libm.atan2(POINT[1] - within[1], POINT[0] - within[0]);
    const end = backWall(within, straight + (TURNED[i]! * off * TAU) / 360);
    return { way: [[-20, front[1]], front, within, end], off };
  });

const EYE_AT: Place = { x: -2.7, y: -0.42, k: 0.0083 };
export const onEye = onPlace(EYE_AT, ...EYE_SIZE);
export const SEEN: Pane = { x: 4.85, y: 0.62, k: 0.05 };
/** How many rays still meet at the point. */
export const meeting = (cloud: number): number =>
  raysAt(cloud).filter((r) => r.off < 0.02).length;

export const LIGHT_SAID = [
  "A clear lens bends light from one point so that it meets at one point on the retina.",
  "A cataract is a clouding of the lens. Some of the light is scattered, and lands beside its point.",
  "The more the lens clouds, the more light is scattered, and what is seen gets hazier and yellower.",
  "Little of the light still meets at its point, and the scattered light lies over all that is seen.",
] as const;

function lightView({ step }: CataractBuild): Element[] {
  const cloud = cloudAt(step);
  const rays = raysAt(cloud);
  const share = 1 - scattered(cloud);
  const straight = rays.filter((r) => r.off < 0.02);
  const strays = rays.filter((r) => r.off >= 0.02);
  const [px, py] = onEye(POINT);
  const n = straight.length;
  return [
    ...eyeAt(EYE_AT, cloud),
    ...part("rays", [
      ...(n === 0
        ? []
        : [
            lines(
              straight.map((r) => r.way.map(onEye)),
              0.028,
              { key: "straight", stroke: HUE.ray },
            ),
          ]),
      ...(strays.length === 0
        ? []
        : [
            lines(
              strays.map((r) => r.way.slice(0, 3).map(onEye)),
              0.028,
              { key: "coming", stroke: HUE.ray },
            ),
            lines(
              strays.map((r) => r.way.slice(2).map(onEye)),
              0.028,
              { key: "scattered", stroke: HUE.stray },
            ),
            dots(
              strays.map((r): [number, number, number] => {
                const [x, y] = onEye(r.way.at(-1)!);
                return [x, y, 0.06];
              }),
              HUE.stray,
              { key: "landed" },
            ),
          ]),
      dots([[px, py, 0.2 * share]], HUE.spot, { key: "spot" }),
    ]),
    ...pointed(
      "lensSaid",
      cloud < 0.02 ? "the lens, clear" : "the lens, clouded",
      [-4.1, 2.55],
      "center",
      [-4.15, 2.46],
      onEye([300, 440]),
    ),
    ...pointed(
      "retinaSaid",
      "the retina, which senses light",
      [-1.75, -3.32],
      "center",
      [-1.75, -3.08],
      onEye([660, 678]),
    ),
    ...small("fromSaid", ["light from one", "far-off point"], [-7.45, 0.6]),
    word(
      "seenSaid",
      "what is seen",
      [SEEN.x - 2.5, 2.55],
      0.27,
      "left",
      HUE.said,
    ),
    ...picture("seen", SEEN, cloud, false),
    word(
      "count",
      `${n} of ${RAYS} rays meet at the point`,
      [SEEN.x - 2.5, -1.72],
      0.32,
      "left",
      n > strays.length ? HUE.ray : HUE.stray,
    ),
    ...small(
      "example",
      [
        "An example. How much a lens scatters",
        "differs from one cataract to another.",
      ],
      [SEEN.x - 2.5, -2.2],
    ),
    ...titles("Cataract: a lens that has clouded", LIGHT_SAID[saidAt(step)]!),
  ];
}

// ----- "sees" -------------------------------------------------------------------------------------------

/** How clouded the lens is in "sees" once it is. */
export const SEES = 0.6;
const LEFT: Pane = { x: -3.85, y: -0.5, k: 0.07 };
const RIGHT: Pane = { x: 3.85, y: -0.5, k: 0.07 };
export const SEES_SAID = [
  "One street, seen by two eyes. Both lenses are clear.",
  "Through a cataract: blur, haze and paler colors. It mostly comes on slowly, and differs between people.",
  "At night, lamps can glare through a cataract, and a ring can show around each.",
] as const;
export const seesAt = (step: number): number => SEES * ramp(step, 0, 0.9);
function sees({ step }: CataractBuild): Element[] {
  const cloud = seesAt(step);
  const dark = ramp(step, 1.2, 1.8);
  const pane = (key: string, at: Pane, c: number): Element[] => [
    group({ key }, [
      ...(dark < 0.99 ? picture("day", at, c, false) : []),
      ...picture("night", at, c, true, dark),
    ]),
  ];
  return [
    ...pane("clearView", LEFT, 0),
    ...pane("cloudedView", RIGHT, cloud),
    word("leftSaid", "through a clear lens", [-7.35, 2.2], 0.3, "left"),
    word(
      "rightSaid",
      cloud < 0.02 ? "through another clear lens" : "through a cataract",
      [0.35, 2.2],
      0.3,
      "left",
    ),
    ...small(
      "example",
      ["Worked out for one example. Others see it more, or less."],
      [-7.35, -3.3],
    ),
    ...small(
      "sudden",
      ["A sudden loss of sight is different: it is an emergency."],
      [0.35, -3.3],
    ),
    ...titles(
      "What a person with a cataract may see",
      SEES_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- "why" ----------------------------------------------------------------------------------------------

const OLD: Vec = [-3.55, -0.3];
const YOUNG: Vec = [-6.35, -0.3];
/** Alone at first, they stand further in, and go aside for what is up close. */
const aside = (step: number): number => 3.4 * (1 - ramp(step, 0.05, 0.5));
const shifted = ([x, y]: Vec, over: number): Vec => [x + over, y];
const BIG_K = 0.0215;
/** The lens's edge, drawn in from it by a share, round a place. */
const lensLoop = ([x, y]: Vec, k: number, share = 1): Vec[] =>
  LENS.map(([px, py]): Vec => [
    x + (px - MIDDLE[0]) * k * share,
    y - (py - MIDDLE[1]) * k * share,
  ]);
/** The lens's cells in layers, each laid over the last: how many there are from the start, and in the end. */
export const LAYERS = { young: 3, old: 7 } as const;
const layered = (c: Vec, n: number): Element[] =>
  Array.from({ length: n }, (_, i) => n - i).map((nth) =>
    soft(
      [lensLoop(c, BIG_K, (nth + 0.4) / (LAYERS.old + 0.4))],
      mix("#6fa3c4", "#dcedf5", (nth - 1) / (LAYERS.old - 1)),
      { key: `layer${nth}` },
    ),
  );
/** What is close up: proteins, evenly packed or in clumps, and light on its way through. */
export const CLOSE = { x: 3.1, y: -0.55, r: 2.35 } as const;
const CLUMPS: readonly Vec[] = [
  [-1.1, 1.05],
  [0.75, 1.2],
  [-0.15, 0.1],
  [1.35, -0.25],
  [-1.35, -0.75],
  [0.4, -1.3],
];
const GAP = 0.42;
/** Where each protein is while all are apart: rows a little out of line. */
export const APART: readonly Vec[] = Array.from({ length: 13 }, (_, j) =>
  Array.from({ length: 13 }, (_i, i): Vec => {
    const n = 13 * j + i;
    return [
      (i - 6 + (j % 2) / 2) * GAP + 0.09 * (hashed(n, 3) - 0.5),
      (j - 6) * GAP * 0.9 + 0.09 * (hashed(n, 7) - 0.5),
    ];
  }),
)
  .flat()
  .filter(([x, y]) => Math.hypot(x, y) < CLOSE.r - 0.16);
/** The clump each goes to, and its place there: the nearer the sooner taken, round and round from the middle. */
const HOMES: readonly Vec[] = (() => {
  const held = CLUMPS.map(() => 0);
  return APART.map((p) => {
    const best = CLUMPS.map((c, i) => ({
      i,
      d: Math.hypot(p[0] - c[0], p[1] - c[1]) + 0.05 * held[i]!,
    })).toSorted((a, b) => a.d - b.d)[0]!.i;
    const n = held[best]!;
    held[best] = n + 1;
    const a = n * 2.399963;
    const r = 0.115 * Math.sqrt(n);
    const c = CLUMPS[best]!;
    return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)] as Vec;
  });
})();
export const proteinsAt = (clumped: number): Vec[] =>
  APART.map((p, i): Vec => [
    lerp(p[0], HOMES[i]![0], clumped),
    lerp(p[1], HOMES[i]![1], clumped),
  ]);
/** How far out a clump reaches. */
export const CLUMP_R = 0.52;
const CROSSING = [1.15, 0.45, -0.3, -0.95, -1.55] as const;
/** Light on its way across: straight on, or turned at the first clump it meets. */
export const crossings = (clumped: number): Vec[][] =>
  CROSSING.map((y, i): Vec[] => {
    const half = Math.sqrt(CLOSE.r * CLOSE.r - y * y);
    const hit =
      clumped < 0.9
        ? undefined
        : CLUMPS.filter((c) => Math.abs(c[1] - y) < CLUMP_R * 0.8).toSorted(
            (a, b) => a[0] - b[0],
          )[0];
    if (hit === undefined) {
      return [
        [-half - 0.6, y],
        [half + 0.6, y],
      ];
    }
    const a = ([52, -38, 44, -47, -30][i]! * TAU) / 360;
    const long = 1.5;
    return [
      [-half - 0.6, y],
      [hit[0], y],
      [hit[0] + long * libm.cos(a), y + long * libm.sin(a)],
    ];
  });

export interface Kind {
  readonly key: string;
  readonly name: string;
  readonly also: string;
  /** Of 100 people of 43 to 84 in Beaver Dam, Wisconsin. */
  readonly n: number;
}
export const KINDS: readonly Kind[] = [
  { key: "nuclear", name: "in the middle", also: "nuclear", n: 17.3 },
  { key: "cortical", name: "in the outer part", also: "cortical", n: 16.3 },
  { key: "back", name: "at the back", also: "posterior subcapsular", n: 6 },
];
const KIND_K = 0.0165;
export const kindAt = (i: number): Vec => [-4.9 + i * 4.9, 0.55];
/** Of how far from the middle to the edge a cloud in the outer part reaches in. */
const SPOKES = 14;
const clouding = (kind: string, c: Vec): Element => {
  if (kind === "nuclear") {
    return soft([lensLoop(c, KIND_K, 0.55)], HUE.cloud, { key: "clouded" });
  }
  const edge = around(lensLoop(c, KIND_K, 0.96), SPOKES * 4);
  if (kind === "cortical") {
    // Spokes from the edge inward, as such a cataract grows.
    return facets(
      Array.from({ length: SPOKES }, (_, i): Vec[] => {
        const [a, b, d] = [edge[4 * i]!, edge[4 * i + 1]!, edge[4 * i + 2]!];
        const deep = i % 2 === 0 ? 0.42 : 0.6;
        return [a, b, d, [lerp(c[0], b[0], deep), lerp(c[1], b[1], deep)]];
      }),
      HUE.cloud,
      { key: "clouded" },
    );
  }
  // A thin layer against the lens's back, at its middle.
  const back = edge
    .filter(([x, y]) => x > c[0] && Math.abs(y - c[1]) < 1)
    .toSorted((a, b) => a[1] - b[1]);
  return facets(
    [
      [
        ...back,
        ...back.toReversed().map(([x, y]): Vec => {
          const u = (y - c[1]) / 1.02;
          return [x - 0.2 * (1 - u * u), y];
        }),
      ],
    ],
    HUE.cloud,
    { key: "clouded" },
  );
};

export const WHY_SAID = [
  "The lens has no blood vessels and sheds no cells. New ones are laid on the outside, over the old.",
  "Its cells are full of clear proteins. Packed evenly, as measured in calves, they let light through.",
  "With age the proteins are damaged and clump together. The clumps scatter light, and the lens looks cloudy.",
  "It can start in three places. Found in 4,926 people of 43 to 84 in Beaver Dam, Wisconsin (Klein 1992).",
] as const;
function why({ step }: CataractBuild): Element[] {
  const kinds = ramp(step, 2.3, 2.9);
  const over = aside(step);
  const old = shifted(OLD, over);
  const young = shifted(YOUNG, over);
  const leaving = 1 - ramp(step, 2.05, 2.35);
  const near = comes(step, 1) * leaving;
  const clumped = ramp(step, 1.1, 1.9);
  const { x, y, r } = CLOSE;
  const round = oval([x, y], r, r, 64);
  const put = ([px, py]: Vec): Vec => [x + px, y + py];
  const crossing = crossings(clumped).map((l) => l.map(put));
  const passing = near > 0.01;
  return [
    ...part("layers", layered(old, LAYERS.old), leaving),
    ...part("firstLayers", layered(young, LAYERS.young), leaving),
    ...part(
      "layersSaid",
      [
        word(
          "young",
          "about birth",
          [young[0], -3.1],
          0.27,
          "center",
          HUE.said,
        ),
        word("old", "in old age", [old[0], -3.1], 0.27, "center", HUE.said),
        ...pointed(
          "newest",
          "newer cells",
          shifted([-1.95, 2.05], over),
          "left",
          shifted([-2.03, 2.1], over),
          shifted([-2.92, 1.35], over),
        ),
        ...pointed(
          "oldest",
          "the first cells, still there",
          shifted([-5.95, 2.45], over),
          "center",
          shifted([-5.9, 2.36], over),
          shifted([-3.75, 0.05], over),
        ),
      ],
      leaving,
    ),
    ...(passing
      ? part(
          "proteins",
          [
            facets([round], mix("#e4f1f7", HUE.milk, clumped), {
              key: "body",
            }),
            dots(
              proteinsAt(clumped).map(([px, py]) => [x + px, y + py, 0.1]),
              mix(HUE.protein, HUE.clump, clumped),
              { key: "balls" },
            ),
            path(P.polyline(round, true), {
              key: "rim",
              fill: null,
              stroke: HUE.frame,
              width: 0.06,
            }),
            lines(crossing, 0.05, { key: "crossing", stroke: HUE.ray }),
            facets(
              crossing.map((l) => {
                const [a, b] = [l.at(-2)!, l.at(-1)!];
                return headAt(b, libm.atan2(b[1] - a[1], b[0] - a[0]), 0.16);
              }),
              HUE.ray,
              { key: "heads" },
            ),
          ],
          near,
        )
      : []),
    ...part(
      "proteinsSaid",
      [
        word(
          "near",
          "inside its cells, not to scale",
          [CLOSE.x, -3.32],
          0.25,
          "center",
          HUE.said,
        ),
      ],
      near,
    ),
    ...part(
      "kinds",
      KINDS.flatMap((k, i) => {
        const c = kindAt(i);
        return [
          group({ key: k.key }, [
            facets([lensLoop(c, KIND_K)], HUE.clear, { key: "body" }),
            clouding(k.key, c),
            word("name", k.name, [c[0], -1.75], 0.32, "center"),
            word("also", k.also, [c[0], -2.13], 0.25, "center", HUE.said),
            word(
              "n",
              `${Math.round(k.n)} of 100`,
              [c[0], -2.72],
              0.36,
              "center",
              HUE.has,
            ),
          ]),
        ];
      }),
      kinds,
    ),
    ...part(
      "kindsSaid",
      small(
        "marked",
        [
          "In the middle, only the more marked ones are counted. A person can have more than one kind.",
        ],
        [0, -3.3],
        "center",
      ),
      kinds,
    ),
    ...titles("Why a lens clouds with age", WHY_SAID[saidAt(step)]!),
  ];
}

// ----- "who" ----------------------------------------------------------------------------------------------

/** Of 100 people of an age in the US, how many had a cataract, by 2000's census. */
export const AGES = [
  { key: "from40", name: "40 to 49", n: 2.5 },
  { key: "from50", name: "50 to 59", n: 6.8 },
  { key: "from60", name: "60 to 69", n: 20 },
  { key: "from70", name: "70 to 79", n: 42.8 },
  { key: "from80", name: "80 and older", n: 68.3 },
] as const;
/** What blinded people of 50 and older in the world in 2020, in millions. */
export const BLIND = 33.6;
export const CAUSES = [
  { key: "byCataract", name: "cataract", m: 15.2 },
  { key: "byGlaucoma", name: "glaucoma", m: 3.6 },
  { key: "byFocus", name: "lack of glasses", m: 2.3 },
  { key: "byMacula", name: "macular degeneration", m: 1.8 },
  { key: "byDiabetes", name: "diabetes", m: 0.86 },
] as const;
/** Of 100 people who are blind, how many by each cause, and then by all others. */
export const OF_100: readonly number[] = (() => {
  const each = CAUSES.map((c) => Math.round((100 * c.m) / BLIND));
  return [...each, 100 - each.reduce((a, b) => a + b, 0)];
})();
export const PER = 0.05;
export const WHO_SAID = [
  "US adults with a cataract in either eye, for 2000, worked out from large eye studies (Congdon 2004).",
  "Worldwide in 2020, cataract blinded more people of 50 and older than anything else (GBD study, 2021).",
] as const;
function who({ step: t }: CataractBuild): Element[] {
  const at = (i: number): Vec => [
    0.9 + (i % 10) * 0.34,
    1.65 - Math.floor(i / 10) * 0.34,
  ];
  const upTo = OF_100.map((_, i) =>
    OF_100.slice(0, i).reduce((a, b) => a + b, 0),
  );
  const rows = [
    ...CAUSES.map((c, i) => `${c.name}, ${OF_100[i]!}`),
    `all other causes, ${OF_100.at(-1)!}`,
  ];
  return [
    group({ key: "ages" }, [
      word(
        "place",
        "Of 100 people of each age, US, 2000",
        [-7.45, 2.5],
        0.29,
        "left",
      ),
      ...AGES.map((a, i) => {
        const y = 1.75 - i * 0.78;
        return group({ key: a.key }, [
          word("age", a.name, [-5.75, y - 0.09], 0.27, "right", HUE.said),
          facets([box(-5.6, y - 0.24, -5.6 + a.n * PER, y + 0.24)], HUE.has, {
            key: "bar",
          }),
          word(
            "n",
            `${Math.round(a.n)}`,
            [-5.6 + a.n * PER + 0.12, y - 0.1],
            0.29,
            "left",
            HUE.said,
          ),
        ]);
      }),
      ...small(
        "note",
        ["Not counted: those whose lens had", "already been replaced."],
        [-7.45, -2.3],
      ),
    ]),
    ...part(
      "world",
      [
        word(
          "place",
          "Of 100 blind people of 50 and older, worldwide, 2020",
          [0.75, 2.5],
          0.27,
          "left",
        ),
        ...OF_100.map((n, i) =>
          dots(
            Array.from({ length: n }, (_, j): [number, number, number] => [
              ...(at(upTo[i]! + j) as [number, number]),
              0.135,
            ]),
            HUE.causes[i]!,
            { key: CAUSES[i]?.key ?? "byOthers" },
          ),
        ),
        ...rows.map((s, i) =>
          word(
            `row${i}`,
            s,
            [4.5, 1.55 - i * 0.6],
            i === 0 ? 0.29 : 0.25,
            "left",
            i === rows.length - 1 ? HUE.said : HUE.causes[i]!,
          ),
        ),
        ...small(
          "note",
          [
            "15.2 million of 33.6 million people. An operation can",
            "reverse it, but many can't get one (Lam 2015).",
          ],
          [0.75, -2.3],
        ),
      ],
      comes(t, 1),
    ),
    ...titles(
      "Who has a cataract, and what it does in the world",
      WHO_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- "operation" ------------------------------------------------------------------------------------------

const PANE = { x: -4.35, y: -0.35, r: 2.95 } as const;
/** The front of the eye up close, in the round pane. */
const FRONT_K = 0.0222;
const FRONT_AT: Vec = [288, 523];
const onFront = ([x, y]: Vec): Vec => [
  PANE.x + (x - FRONT_AT[0]) * FRONT_K,
  PANE.y - (y - FRONT_AT[1]) * FRONT_K,
];
export const PIECES = 6;
/** The lens's pieces: wedges round its middle, each an equal stretch of its edge. */
const EDGE = around(LENS, PIECES * 10);
export const pieceOf = (i: number): Vec[] => [
  MIDDLE,
  ...Array.from({ length: 11 }, (_, k) => EDGE[(10 * i + k) % EDGE.length]!),
];
/** The new lens: its clear plastic, 6 mm across, and the two loops that hold it. */
const NEW = { half: 67, thick: 13 } as const;
const newLens = (): { body: Vec[]; loops: Vec[][] } => {
  const [cx, cy] = [MIDDLE[0] + 6, MIDDLE[1]];
  const side = (s: 1 | -1): Vec[] =>
    Array.from({ length: 13 }, (_, i): Vec => {
      const u = i / 6 - 1;
      return [
        cx + s * NEW.thick * (1 - u * u) + s * 1.5,
        cy + s * u * NEW.half,
      ];
    });
  return {
    body: [...side(1), ...side(-1)],
    loops: [-1, 1].map((s): Vec[] => [
      [cx, cy + s * NEW.half],
      [cx + s * 6 - 5, cy + s * (NEW.half + 11)],
      [cx - 6, cy + s * (NEW.half + 21)],
      [cx - s * 5 - 11, cy + s * (NEW.half + 27)],
    ]),
  };
};

export const OPERATION_SAID = [
  "The clouded lens sits in a thin, clear bag behind the iris.",
  "Through a tiny cut the bag's front is opened, and a thin tool breaks up the lens.",
  "The pieces are drawn out by suction. The bag stays.",
  "A clear plastic lens goes in, and the bag holds it in place.",
  "About 9 in 10 people see better after it, the US National Eye Institute says. Serious harm is rare.",
] as const;

/** UK eyes: how many could read the 6/12 line, before and after. Day and others 2015. */
export const READS = [
  { key: "before", name: "before", n: 36.2 },
  { key: "after", name: "after", n: 89.6 },
] as const;
export const WORSE = 1.5;
/** Of 200 people on Medicare, how many had serious harm in the year after: 1,086 of 221,594. Stein and others 2011. */
export const HARM = { of: 200, n: Math.round((200 * 1086) / 221594) } as const;

const operated = (step: number): Element[] => {
  const opened = ramp(step, 0.1, 0.5);
  const broken = ramp(step, 0.5, 1);
  const gone = ramp(step, 1.1, 1.9);
  const placed = ramp(step, 2.2, 2.9);
  const tool = opened * (1 - ramp(step, 2.05, 2.2));
  const round = oval([PANE.x, PANE.y], PANE.r, PANE.r, 72);
  const cloud = lensColor(0.85);
  const left = Math.round(PIECES * (1 - gone));
  const plastic = newLens();
  const front = WHOLE.filter((o) => o.key !== "lens");
  const wide = lerp(0.35, 1, placed);
  const unfold = ([x, y]: Vec): Vec => [x, MIDDLE[1] + (y - MIDDLE[1]) * wide];
  return [
    group({ key: "front" }, [
      facets([round], HUE.humor, { key: "ground" }),
      group({ key: "pane", clip: round, container: false }, [
        facets([round], HUE.humor, { key: "body" }),
        ...figure(front, onFront),
        facets([box(225, PUPIL.y0, 275, PUPIL.y1).map(onFront)], HUE.humor),
        // Where the lens is, or was: the bag, and the fluid that fills it.
        facets([LENS.map(onFront)], HUE.humor),
        ...part(
          "oldLens",
          broken < 0.02
            ? [facets([LENS.map(onFront)], cloud, { key: "whole" })]
            : Array.from({ length: left }, (_, i) => {
                const loop = pieceOf(i);
                const mid = loop.reduce<Vec>(
                  (s, p) => [
                    s[0] + p[0] / loop.length,
                    s[1] + p[1] / loop.length,
                  ],
                  [0, 0],
                );
                const [dx, dy] = [mid[0] - MIDDLE[0], mid[1] - MIDDLE[1]];
                return facets(
                  [
                    loop.map(([x, y]) =>
                      onFront([
                        mid[0] +
                          (x - mid[0]) * lerp(1, 0.88, broken) +
                          dx * 0.03 * broken,
                        mid[1] +
                          (y - mid[1]) * lerp(1, 0.88, broken) +
                          dy * 0.03 * broken,
                      ]),
                    ),
                  ],
                  mix(cloud, "#8a6f3a", (i % 3) * 0.12),
                  { key: `piece${i + 1}` },
                );
              }),
        ),
        ...part("bag", [
          lines(
            [opened < 0.5 ? [...LENS, LENS[0]!] : openBag()].map((l) =>
              l.map(onFront),
            ),
            0.05,
            { key: "line", stroke: HUE.bag },
          ),
        ]),
        ...part(
          "newLens",
          [
            strokes(
              plastic.loops.map((l) => l.map(unfold).map(onFront)),
              "#2f6f8f",
              0.06,
              { key: "holds" },
            ),
            facets([plastic.body.map(unfold).map(onFront)], HUE.plastic, {
              key: "optic",
            }),
          ],
          ramp(step, 2.15, 2.4),
        ),
        ...part(
          "tool",
          [
            facets(
              [
                [
                  [118, 660],
                  [285, 545],
                  [289, 552],
                  [126, 674],
                ].map(([x, y]) => onFront([x!, y!])),
              ],
              HUE.steel,
              { key: "tube" },
            ),
          ],
          tool,
        ),
      ]),
      path(P.polyline(round, true), {
        key: "rim",
        fill: null,
        stroke: HUE.frame,
        width: 0.07,
      }),
    ]),
  ];
};
/** The bag with its front opened: its line from one edge of the hole, around the back, to the other. */
export const openBag = (): Vec[] => {
  const hole = 58;
  const start = LENS.findIndex(
    ([x, y]) => x < MIDDLE[0] && y < MIDDLE[1] - hole,
  );
  const turned = [...LENS.slice(start), ...LENS.slice(0, start)];
  const isHole = ([x, y]: Vec): boolean =>
    x < 280 && Math.abs(y - MIDDLE[1]) <= hole;
  const first = turned.findIndex(isHole);
  const last = turned.length - 1 - turned.toReversed().findIndex(isHole);
  return [...turned.slice(last + 1), ...turned.slice(0, first)];
};

const SIGHT: Pane = { x: 4.85, y: 0.35, k: 0.05 };

function operation({ step }: CataractBuild): Element[] {
  const results = comes(step, 4);
  const during = 1 - ramp(step, 3.05, 3.25);
  const after = ramp(step, 2.5, 3);
  const label = saidAt(step);
  return [
    ...operated(step),
    ...pointed(
      "corneaSaid",
      "the clear front of the eye",
      [-7.45, 2.75],
      "left",
      [-6.35, 2.6],
      onFront([169, 500]),
    ),
    ...(label <= 0
      ? pointed(
          "bagSaid",
          "the lens, in its bag",
          [-1.35, 2.3],
          "left",
          [-1.4, 2.3],
          onFront([340, 450]),
        )
      : []),
    ...(label === 1
      ? pointed(
          "toolSaid",
          "the cut",
          [-7.45, -3.3],
          "left",
          [-6.85, -2.98],
          onFront([203, 607]),
        )
      : []),
    ...(label === 2
      ? pointed(
          "bagSaid",
          "the bag",
          [-1.35, 2.3],
          "left",
          [-1.4, 2.3],
          onFront([345, 463]),
        )
      : []),
    ...(label >= 3
      ? pointed(
          "newSaid",
          "the new lens",
          [-1.35, 2.3],
          "left",
          [-1.4, 2.3],
          onFront([320, 490]),
        )
      : []),
    ...part(
      "sight",
      [
        ...picture("seenBefore", SIGHT, 0.7, false),
        ...picture("seenAfter", SIGHT, 0, false, after),
        word(
          "seenSaid",
          after > 0.5
            ? "what is seen after, once healed"
            : "what is seen before",
          [SIGHT.x - 2.5, 2.28],
          0.27,
          "left",
          HUE.said,
        ),
        ...small(
          "still",
          [
            "An example. After the operation",
            "a person may still need glasses.",
          ],
          [SIGHT.x - 2.5, -1.8],
        ),
      ],
      during,
    ),
    ...part(
      "results",
      [
        word(
          "place",
          "Of 100 eyes, UK, 2006 to 2010",
          [0.35, 1.85],
          0.29,
          "left",
        ),
        ...READS.map((r, i) => {
          const y = 1.27 - i * 0.6;
          return group({ key: r.key }, [
            word("name", r.name, [1.45, y - 0.09], 0.27, "right", HUE.said),
            facets(
              [box(1.6, y - 0.2, 1.6 + r.n * 0.045, y + 0.2)],
              i === 0 ? HUE.rest : HUE.after,
              { key: "bar" },
            ),
            word(
              "n",
              `${Math.round(r.n)}`,
              [1.6 + r.n * 0.045 + 0.12, y - 0.1],
              0.29,
              "left",
              HUE.said,
            ),
          ]);
        }),
        ...small(
          "reads",
          [
            "could read at 6 meters what a usual eye reads at 12",
            "(6/12, or 20/40). Not all are the same eyes.",
            "1 or 2 of 100 saw clearly worse.",
          ],
          [0.35, 0.07],
        ),
        word(
          "harmPlace",
          "Of 200 people on Medicare, US, 1994 to 2006",
          [0.35, -1.2],
          0.29,
          "left",
        ),
        dots(
          Array.from(
            { length: HARM.of - HARM.n },
            (_, i): [number, number, number] => [
              0.45 + ((i + HARM.n) % 50) * 0.135,
              -1.55 - Math.floor((i + HARM.n) / 50) * 0.15,
              0.05,
            ],
          ),
          HUE.rest,
          { key: "unharmed" },
        ),
        dots(
          Array.from({ length: HARM.n }, (_, i): [number, number, number] => [
            0.45 + i * 0.135,
            -1.55,
            0.065,
          ]),
          HUE.harm,
          { key: "harmed" },
        ),
        ...small(
          "harm",
          [
            `${HARM.n} had serious harm within a year: an infection or`,
            "bleeding inside the eye, or a detached retina.",
          ],
          [0.35, -2.45],
        ),
      ],
      results,
    ),
    ...titles("The operation: a new, clear lens", OPERATION_SAID[label]!),
  ];
}

// ----- The component ------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<CataractView, (b: CataractBuild) => readonly Element[]>
> = { light: lightView, sees, why, who, operation };
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<CataractView, readonly string[]>> = {
  light: ["sclera", "cornea", "opticNerve", "seen"],
  sees: ["clearView", "cloudedView"],
  why: ["layers", "firstLayers", "proteins", "kinds"],
  who: ["ages", "world"],
  operation: ["front", "sight"],
};
const INKED = ["body", "bar", "layer3", "optic", "whole"] as const;
export const drawCataract = (b: CataractBuild): Element[] => [
  group(
    { key: "cataractDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const CATARACT_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.65, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function cataractAnchors(b: CataractBuild): Record<string, Vec> {
  const all: Readonly<Record<CataractView, Record<string, Vec>>> = {
    light: {
      cornea: onEye([165, 519]),
      iris: onEye([255, 430]),
      lens: onEye([310, 600]),
      retina: onEye([726, 519]),
      opticNerve: onEye([900, 390]),
      rays: onEye([60, 523]),
      seen: [SEEN.x, SEEN.y],
    },
    sees: {
      clearView: [LEFT.x, LEFT.y],
      cloudedView: [RIGHT.x, RIGHT.y],
    },
    why: {
      layers: shifted(OLD, aside(b.step)),
      firstLayers: shifted(YOUNG, aside(b.step)),
      proteins: [CLOSE.x, CLOSE.y],
      kinds: kindAt(1),
    },
    who: {
      ages: [-5.5, 1.75 - 4 * 0.78],
      world: [0.9, 1.65],
    },
    operation: {
      front: [PANE.x, PANE.y + PANE.r],
      oldLens: onFront(MIDDLE),
      bag: onFront(LENS.toSorted((p, q) => q[0] - p[0])[0]!),
      tool: onFront([240, 581]),
      newLens: onFront([MIDDLE[0] + 6, MIDDLE[1]]),
      sight: [SIGHT.x, SIGHT.y],
      results: [1.7, 0.48],
    },
  };
  const here = drawnKeys(drawCataract({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([k]) => here.has(k)),
  );
}

const IN = (view: CataractView): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  cornea: `${IN("light")}, the default`,
  iris: `${IN("light")}, the default`,
  lens: `${IN("light")}, the default`,
  retina: `${IN("light")}, the default`,
  opticNerve: `${IN("light")}, the default`,
  rays: `${IN("light")}, the default`,
  seen: `${IN("light")}, the default`,
  clearView: IN("sees"),
  cloudedView: IN("sees"),
  layers: `${IN("why")} at step 0`,
  firstLayers: `${IN("why")} at step 0`,
  proteins: `${IN("why")} at step 1`,
  kinds: `${IN("why")} at step 3`,
  ages: IN("who"),
  world: `${IN("who")} at step 1`,
  front: IN("operation"),
  bag: IN("operation"),
  oldLens: `${IN("operation")} at step 0`,
  tool: `${IN("operation")} at step 1`,
  newLens: `${IN("operation")} from step 3`,
  sight: `${IN("operation")} at step 0`,
  results: `${IN("operation")} at step 4`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "light" the eye, its lens clouding, the light and what is seen; "sees" one street, clear and through a cataract, by day and by night; "why" the lens's old cells, its proteins and where it clouds; "who" how many have one, by age, and the world's blindness; "operation" the clouded lens changed for a clear one. */
  shows: z.enum(CATARACT_VIEWS).default("light"),
  /** "light": 0 a clear lens, 1 to 3 more and more clouded. "sees": 0 both clear, 1 through a cataract, 2 by night. "why": 0 the lens's cells, 1 its proteins, 2 clumped, 3 where it clouds. "who": 0 by age, 1 the world's blindness. "operation": 0 before, 1 the lens broken up, 2 taken out, 3 the new one in, 4 how it goes. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): CataractBuild {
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

export const Cataract = component({
  describe:
    "What a cataract is: the eye's lens clouding and scattering light on its way to the retina, what is seen through it, why lenses cloud with age, who has one, and the operation that puts in a clear lens.",
  props,
  presets: "asset",
  render: (p: Props) => drawCataract(buildOf(p)),
  anchors: (p: Props) => cataractAnchors(buildOf(p)),
  bounds: () => CATARACT_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawCataract(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
