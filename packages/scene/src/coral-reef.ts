/**
 * How a coral reef is built: one place at four sizes, a polyp on the
 * floors of limestone it has laid under itself, the colony it began, the
 * edge of the reef such colonies pile up, and the island the reef stands
 * round, each the ringed spot of the next made larger. "course" runs from
 * one settled larva to an atoll (notebooks/assets.md, "How a coral reef is
 * built").
 */

import { silhouetteOf, toned } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import { dots, facets, rings, strokes } from "./cell-geom.ts";
import type { Component } from "./component.ts";
import { component, z } from "./component.ts";
import { Coral, coralBuild, drawCoral } from "./coral.ts";
import { borrowed } from "./cycle-place.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { Fish } from "./fish.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, window } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/**
 * The counts and how long each takes, in years. A star coral's skeleton
 * grows 1.02 cm a year and it lays a floor with each moon (Orbicella
 * faveolata: 2024, and Winter and Sammarco 2010). Bora Bora's fringing
 * reef began 8,700 years ago and is up to 13.5 m thick, 3.12 mm a year,
 * on ground that sinks no more than 0.11 mm a year (Gischler and others
 * 2018); its lavas are 3.10 to 3.83 million years old. The limestone of
 * Enewetak is 1,405 m thick on basalt, and its oldest is of the Eocene,
 * which ended 34 million years ago (USGS 1986).
 */
export const STEPS = [
  { name: "larva", years: 0 },
  { name: "polyp", years: 0.25 },
  { name: "colony", years: 100 },
  { name: "fringing", years: 1e4 },
  { name: "barrier", years: 3.5e6 },
  { name: "atoll", years: 3.4e7 },
] as const;
export const LAST = STEPS.length - 1;
/** Millimeters a year. */
export const RATES = { coral: 10, reef: 3, sinking: 0.1 } as const;
/** How far down enough light reaches for most corals that build reefs, in meters (NOAA). */
export const LIT = 30;
/** How far the island has sunk by each count from the fringing reef on, in kilometers. */
export const SUNK = [0, 0.35, 1.405] as const;

/** How old the reef is, by ratios between the counts. */
export function yearsAt(course: number): number {
  const i = Math.min(LAST - 1, Math.floor(course));
  const t = course - i;
  const [a, b] = [STEPS[i]!.years, STEPS[i + 1]!.years];
  return a === 0 ? b * t : libm.exp(lerp(libm.log(a), libm.log(b), t));
}
/** A number to two figures, its thousands apart. */
const tidy = (x: number): string =>
  String(Number(x.toPrecision(2))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export function ageSaid(course: number): string {
  const y = yearsAt(course);
  if (course < 0.02) {
    return "just settled";
  }
  if (course > LAST - 0.02) {
    return "over 34 million years";
  }
  const months = Math.max(1, Math.round(12 * y));
  return y < 0.96
    ? `${months} month${months === 1 ? "" : "s"}`
    : y < 1e6
      ? `${tidy(y)} year${tidy(y) === "1" ? "" : "s"}`
      : `${tidy(y / 1e6)} million years`;
}

// ----- Where things stand ----------------------------------------------------------------------

const W = 6.6;
/** The three pictures over the island: half their width and height, and where each stands. */
const WIDE = 2.05;
const HIGH = 1.35;
const ROW = 2.42;
export const PICTURES = {
  polyps: { at: [-W + WIDE, ROW], unit: 2.4147, bar: 2, said: "2 mm" },
  colony: { at: [0, ROW], unit: 1000, bar: 1000, said: "1 m" },
  reef: { at: [W - WIDE, ROW], unit: 13_600, bar: 10_000, said: "10 m" },
} as const satisfies Record<
  string,
  { at: Vec; unit: number; bar: number; said: string }
>;
type Picture = keyof typeof PICTURES;
const FRAME: readonly [number, number, number, number] = [
  -WIDE,
  -HIGH,
  WIDE,
  HIGH,
];
const inPicture = (k: Picture, [x, y]: Vec): Vec => [
  PICTURES[k].at[0] + x,
  PICTURES[k].at[1] + y,
];

const HUES = {
  shallow: "#8fd3dc",
  sea: "#3f93ad",
  deep: "#1f5a78",
  lagoon: "#7fd8d0",
  reefTop: "#c9b27a",
  foam: "#f4fafa",
  basalt: "#574b47",
  basaltLit: "#6d5e58",
  soil: "#5f8a4e",
  forest: "#46733f",
  limestone: "#e9dfc6",
  old: "#cbbd9c",
  oldest: "#b3a482",
  fresh: "#ffffff",
  tissue: "#d3a066",
  tentacle: "#e7c79b",
  gut: "#f0d9c0",
  mouth: "#8fae5f",
  algae: "#7d4e14",
  crust: "#cf7f93",
  sand: "#efe2bd",
  ring: "#ffd54a",
} as const;

const SEA = [
  [0, HUES.shallow],
  [0.45, HUES.sea],
  [1, HUES.deep],
] as const;
const water = (
  key: string,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  stops: readonly (readonly [number, string])[] = SEA,
): Element =>
  path(P.rect(x0, y0, x1 - x0, y1 - y0), {
    key,
    fill: { gradient: "linear", from: [0, y1], to: [0, y0], stops: [...stops] },
    stroke: null,
  });

/** Evenly from `a` to `b`, `n` steps. */
const along = (a: number, b: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
const square = (x: number): number => x * x;
/** Uneven ground, the same each time. */
const rough = (x: number, k = 1): number =>
  k * (0.6 * libm.sin(3.1 * x + 1) + 0.4 * libm.sin(7.7 * x + 2.3));

// ----- The polyp ---------------------------------------------------------------------------------

/** The library's coral, drawn without the scene that its own render reads. */
const still = (of: (root: Element) => Element[]): Component => ({
  ...Coral,
  render: (p) =>
    drawCoral(coralBuild(p as Record<string, unknown>)).flatMap(of),
});
const inside = (e: Element | undefined): readonly Element[] =>
  e?.kind === "group" ? e.children : [];
/** One layer of the library's cut polyp, its floors left out: they are laid here. */
const layer = (of: (key: string) => boolean): Component =>
  still((root) =>
    inside(inside(root)[0]).flatMap((e) =>
      !of(e.key ?? "")
        ? []
        : e.key === "skeleton"
          ? inside(e).filter((c) => c.key !== "dissepiments")
          : [e],
    ),
  );
const BONE = layer((k) => k === "skeleton");
const ALGAE = layer((k) => k === "zooxanthellae");
const TISSUE = layer((k) => k !== "skeleton" && k !== "zooxanthellae");
const POLYP = {
  form: "massive",
  section: true,
  extend: 0.75,
  polyps: {
    corallite: 2.5,
    spacing: 3.3,
    septa: 24,
    tentacles: 24,
    columella: true,
  },
  color: "#b8742a",
  tentacleColor: "#dba45e",
  oralColor: "#93b86a",
  skeletonColor: HUES.limestone,
  algaeColor: "#6e4310",
};
/** The library's own shades of the wall and the post up a cup's middle. */
const WALL = toned(HUES.limestone, -0.1);
const POST = toned(HUES.limestone, -0.08);
/**
 * The cut polyp's own measures: a cup 0.8 across is 2.5 mm, its wall
 * stands from `edge` to `wall`, its neighbor's middle is `apart` away,
 * and it sits on its floor at `sits`.
 */
const CUT = { edge: 0.4, wall: 0.496, apart: 1.056, sits: 0.5, post: 0.04 };
/** Three polyps fill the picture. */
const MAG = (2 * WIDE) / (3 * CUT.apart);
const HALF = (MAG * CUT.apart) / 2;
/** From one floor to the next: a twelfth of a year's growth. */
export const FLOOR = RATES.coral / 12 / PICTURES.polyps.unit;
const FIRST = -1.17;
const FLOORS = { polyp: 3, bud: 4.5, full: 2.5, colony: 11 };

/** The rock it settled on, and the floor the polyp sits on now. */
export function standing(course: number): {
  rock: number;
  floor: number;
  laid: number;
} {
  const laid =
    FLOORS.polyp * window(course, 0, 1) +
    (FLOORS.colony - FLOORS.polyp) * window(course, 1, 2);
  // Past its first floors the picture goes up with the polyp.
  const rock = FIRST - Math.max(0, laid - FLOORS.polyp) * FLOOR;
  return { rock, floor: rock + laid * FLOOR + 0.05, laid };
}

/** One skeleton of floors, from where it began up to its polyp. */
interface Stack {
  /** Its middle and its size, by how many floors were laid. */
  readonly x: (laid: number) => number;
  readonly size: (laid: number) => number;
  readonly from: number;
}
const STACKS: readonly Stack[] = [
  { x: () => 0, size: (n) => lerp(0.6, 1, clamp(n / 2)), from: 0 },
  // A new polyp buds beside the first and widens as it is laid up.
  ...[-1, 1].map((s): Stack => {
    const size = (n: number) => clamp((n - FLOORS.bud) / FLOORS.full);
    return { x: (n) => s * HALF * (1 + size(n)), size, from: FLOORS.bud };
  }),
];

function stack(s: Stack, course: number): Element[] {
  const { rock, laid } = standing(course);
  const low = Math.max(s.from, (-HIGH - 0.1 - rock) / FLOOR);
  const y = (n: number): number => rock + n * FLOOR + 0.05;
  const foot = (n: number, i: number): number =>
    i === 0 && n <= 0 ? rock - 0.04 : y(n);
  const ns = along(low, laid, 12);
  // A band of it between two shares of its width, from its foot to its top.
  const band = (a: number, b: number): Vec[] => [
    ...ns.map((n, i): Vec => [s.x(n) + a * MAG * s.size(n), foot(n, i)]),
    ...ns
      .map((n, i): Vec => [s.x(n) + b * MAG * s.size(n), foot(n, i)])
      .toReversed(),
  ];
  const { edge, wall, apart, post } = CUT;
  const side = s.from === 0 && laid <= FLOORS.bud ? wall : apart / 2;
  const floors = Array.from({ length: Math.floor(laid) + 1 }, (_, k) => k)
    .filter((k) => k > low && k < laid - 0.15)
    .map((k): Vec[] =>
      [-0.92, -0.5, 0, 0.5, 0.92].map((t) => [
        s.x(k) + t * edge * MAG * s.size(k),
        y(k) + 0.05 * (1 - t * t),
      ]),
    );
  return [
    facets([band(-side, side)], HUES.limestone, { key: "chambers" }),
    facets([band(-wall, -edge), band(edge, wall)], WALL, { key: "walls" }),
    facets([band(-post, post)], POST, { key: "post" }),
    ...(floors.length === 0
      ? []
      : [strokes(floors, HUES.oldest, 0.03, { key: "oldFloors" })]),
  ];
}

/** Where a stack's polyp is now: the library's, sitting on the last floor. */
const seated = (s: Stack, course: number) => {
  const { floor, laid } = standing(course);
  const k = MAG * s.size(laid);
  return { at: [s.x(laid), floor - CUT.sits * k] as Vec, scale: k };
};

function polyps(course: number): Element[] {
  const { rock, laid } = standing(course);
  const all = STACKS.filter((s) => s.size(laid) > 0.05);
  const alone = laid <= FLOORS.bud;
  const half = alone ? CUT.wall : CUT.apart / 2;
  return [
    water("water", FRAME, [
      [0, HUES.shallow],
      [1, HUES.sea],
    ]),
    ...(rock < -HIGH
      ? []
      : [
          facets(
            [
              [
                [-WIDE, -HIGH],
                ...along(-WIDE, WIDE, 20).map((x): Vec => [
                  x,
                  rock + rough(x, 0.02),
                ]),
                [WIDE, -HIGH],
              ],
            ],
            HUES.basalt,
            { key: "rock" },
          ),
        ]),
    group(
      { key: "skeleton" },
      all.map((s, i) =>
        group({ key: `stack${i}` }, [
          ...stack(s, course),
          group(
            {
              key: "cup",
              ...seated(s, course),
              clip: [-half, CUT.sits - 0.02, half, 2],
            },
            borrowed("reef cup", BONE, POLYP),
          ),
        ]),
      ),
    ),
    ...(
      [
        ["polyps", TISSUE],
        ["zooxanthellae", ALGAE],
      ] as const
    ).map(([key, from]) =>
      group(
        { key },
        all.map((s, i) =>
          group(
            { key: `one${i}`, ...seated(s, course) },
            borrowed(`reef ${key}`, from, POLYP),
          ),
        ),
      ),
    ),
  ];
}

// ----- The colony --------------------------------------------------------------------------------

/** The mound's middle, its foot and its height, in meters. */
const MOUND = { x: -0.62, foot: -0.72, tall: 1, wide: 1.12 };
const heightOf = (course: number): number =>
  course <= 1
    ? lerp(0.012, 0.045, window(course, 0, 1))
    : lerp(0.045, MOUND.tall, window(course, 1, 2));
const dome = (tall: number, less = 0): Vec[] =>
  along(0, Math.PI, 24).map((a) => {
    const c = libm.cos(a);
    const s = libm.sin(a);
    const wide = (MOUND.wide * tall) / MOUND.tall - less;
    return [
      MOUND.x - wide * (c < 0 ? -1 : 1) * libm.pow(Math.abs(c), 0.82),
      MOUND.foot - 0.05 + (tall + 0.05 - less) * libm.pow(s, 0.8),
    ];
  });
/** A line in the skeleton for every ten years. */
const YEARS = 10;
const ground = (x: number): number =>
  MOUND.foot -
  0.02 +
  rough(x, 0.025) +
  0.24 * libm.exp(-square(x - 0.98) / 0.02);

const PARROTFISH = {
  body: "deep",
  tail: "rounded",
  teeth: "beak",
  color: "#3fa7a0",
  back: "#2f7f92",
  belly: "#8fd0b4",
  fins: "#d98a9a",
  accent: "#e59a6a",
};
const FISH = { size: 0.29, at: [1.33, -0.36] as Vec, turn: 25 };

const reefed = (course: number): number => window(course, 2, 3);

/** The fish swims in from the picture's edge as there is reef to eat. */
const fishAt = (course: number): Vec => {
  const away = 1 - window(course, 2.45, 3);
  return [FISH.at[0] + 1.6 * away, FISH.at[1] + 0.5 * away];
};
/** What is fainter than this isn't there yet, to be drawn or named. */
const FAINT = 0.06;

function colony(course: number): Element[] {
  const tall = heightOf(course);
  const g = reefed(course);
  const bands = Array.from(
    { length: 12 },
    (_, k) => ((k + 1) * YEARS * RATES.coral) / PICTURES.colony.unit,
  ).filter((h) => h < tall - 0.05);
  const xs = along(-WIDE, WIDE, 60);
  const floorOf = (lift = 0): Vec[] => [
    [-WIDE, -HIGH],
    ...xs.map((x): Vec => [x, ground(x) + lift]),
    [WIDE, -HIGH],
  ];
  const fish = fishAt(course);
  const sanded = window(course, 2.45, 3);
  const vent: Vec = [FISH.at[0] + 0.14, FISH.at[1] - 0.06];
  return [
    water("water", FRAME, [
      [0, HUES.shallow],
      [1, HUES.sea],
    ]),
    group({ key: "colony" }, [
      ...(tall < 0.12
        ? []
        : [
            facets([dome(tall)], HUES.limestone, { key: "deadSkeleton" }),
            ...(bands.length === 0
              ? []
              : [
                  strokes(
                    bands.map((h) => dome(h).filter((_, i) => i % 2 === 0)),
                    HUES.oldest,
                    0.022,
                    { key: "yearLines" },
                  ),
                ]),
          ]),
      strokes(
        [dome(Math.max(tall, 0.02))],
        HUES.tissue,
        lerp(0.035, 0.07, window(course, 0.5, 2)),
        { key: "livingSkin" },
      ),
    ]),
    facets([floorOf()], HUES.basalt, { key: "rock" }),
    ...(g <= 0.01
      ? []
      : [
          group({ key: "olderReef", opacity: g }, [
            facets([floorOf()], HUES.old, { key: "oldLimestone" }),
            strokes(
              [-1.5, -0.7, 0.2, 1.25].map((x) =>
                along(0.15, Math.PI - 0.15, 6).map((a): Vec => [
                  x + 0.32 * libm.cos(a),
                  -1.3 + 0.34 * libm.sin(a),
                ]),
              ),
              HUES.oldest,
              0.035,
              { key: "oldCorals" },
            ),
          ]),
          strokes(
            [
              xs.filter((x) => x < MOUND.x - 1.1),
              xs.filter((x) => x > MOUND.x + 1.12 && x < 0.9),
              xs.filter((x) => x > 1.06 && x < 1.4),
            ].map((l) => l.map((x): Vec => [x, ground(x)])),
            HUES.crust,
            0.075 * g,
            { key: "crust", cap: "butt" },
          ),
        ]),
    ...(sanded < FAINT
      ? []
      : [
          group({ key: "sand", opacity: sanded }, [
            dots(
              Array.from({ length: 16 }, (_, i) => {
                const t = i / 15;
                return [
                  vent[0] + 0.28 * t + 0.05 * libm.sin(9 * i),
                  lerp(vent[1], ground(1.8) + 0.03, t * t),
                  0.018,
                ] as const;
              }),
              HUES.sand,
              { key: "falling" },
            ),
            facets(
              [
                along(1.3, 2.3, 24)
                  .map((x): Vec => [
                    x,
                    ground(x) + 0.13 * libm.exp(-square(x - 1.82) / 0.04),
                  ])
                  .concat(
                    [2.3, 2.05, 1.8, 1.55, 1.3].map((x) => [
                      x,
                      ground(x) - 0.02,
                    ]),
                  ),
              ],
              HUES.sand,
              { key: "pile" },
            ),
          ]),
        ]),
    ...(fish[0] > WIDE
      ? []
      : [
          group(
            {
              key: "parrotfish",
              at: fish,
              scale: [-FISH.size, FISH.size],
              rotate: FISH.turn,
            },
            borrowed("parrotfish", Fish, PARROTFISH),
          ),
        ]),
  ];
}

// ----- The reef's edge -----------------------------------------------------------------------------

/** Meters in the reef's picture, down from the surface. */
const SURFACE = 1.13;
export const metersDown = (m: number): number =>
  SURFACE - (m * 1000) / PICTURES.reef.unit;

/** The volcano's side: shore at the left, steeper as it goes down. */
const rockAt = (x: number): number =>
  1.28 - 0.26 * libm.pow(Math.max(0, x + WIDE), 1.9) + rough(x, 0.025);
/** The reef: a flat under the surface, and a front that falls away. */
const EDGE = 0.32;
const reefAt = (x: number): number =>
  metersDown(3.6) -
  (x < EDGE ? 0 : 1.9 * libm.pow(x - EDGE, 1.5)) +
  rough(x, 0.018);

/** Where corals stand, which kind, and how wide each is drawn: 1 to 3 m. */
const STANDING = [
  { x: -1.98, kind: "brain", size: 0.065 },
  { x: -1.84, kind: "branch", size: 0.08 },
  { x: -1.66, kind: "table", size: 0.12 },
  { x: -1.42, kind: "star", size: 0.1 },
  { x: -1.2, kind: "branch", size: 0.11 },
  { x: -0.96, kind: "table", size: 0.13 },
  { x: -0.72, kind: "brain", size: 0.09 },
  { x: -0.38, kind: "star", size: 0.113 },
  { x: -0.14, kind: "branch", size: 0.12 },
  { x: 0.08, kind: "table", size: 0.13 },
  { x: 0.3, kind: "branch", size: 0.12 },
  { x: 0.52, kind: "star", size: 0.1 },
  { x: 0.69, kind: "brain", size: 0.09 },
  { x: 0.85, kind: "table", size: 0.11 },
  { x: 1, kind: "star", size: 0.08 },
  { x: 1.14, kind: "table", size: 0.08 },
] as const;
/** The colony in the picture before. */
const HOME = 7;
const FIRST_COME = new Set<number>([HOME, 9, 12]);

const CORALS = {
  star: {
    form: "massive",
    size: 150,
    proportions: { height: 0.55 },
    color: "#b08a57",
  },
  brain: { form: "brain", size: 100, color: "#a89245" },
  table: { form: "plate", size: 150, color: "#c48f63" },
} as const;

/** What of a colony shows at a tenth of its size; its cups, a hair wide each, don't. */
const SHOWS = new Set([
  "colony",
  "valleys",
  "stalk",
  "margin",
  "plate",
  "marginTop",
]);
/** Its shapes through as few points as that size can show. */
const plain = (e: Element): Element =>
  e.kind === "group"
    ? { ...e, children: e.children.map(plain) }
    : e.kind === "path" && typeof e.d !== "string"
      ? {
          ...e,
          d: e.d.flatMap((sub) =>
            P.polyline(
              P.simplifiedLoop(
                Array.from(
                  { length: Math.ceil(sub.pts.length / 6) },
                  (_, i) => [sub.pts[6 * i]!, sub.pts[6 * i + 1]!],
                ),
                0.025,
              ),
              true,
            ),
          ),
        }
      : e;
const STILL = still((root) =>
  inside(root)
    .filter((e) => SHOWS.has(e.key ?? ""))
    .map(plain),
);

function reefTop(course: number): (x: number) => number {
  const g = reefed(course);
  const down = 3 * window(course, 3, 3.9);
  return (x) => {
    const rock = rockAt(x) - down;
    return lerp(rock, Math.max(rock, reefAt(x)), g);
  };
}

/** A branching coral, small: a few forks. */
function branching(): Element[] {
  const arms: Vec[][] = [-0.9, -0.5, -0.15, 0.2, 0.55, 0.95].flatMap((a) => {
    const tip: Vec = [1.05 * libm.sin(a), 0.2 + 1.25 * libm.cos(a)];
    const fork: Vec = [0.5 * tip[0], 0.52 * tip[1]];
    const twig: Vec = [0.78 * tip[0] - 0.16, 0.86 * tip[1] + 0.12];
    return [
      [[0, 0], fork, tip],
      [fork, twig],
    ];
  });
  return [
    strokes(arms, "#c9925a", 0.17, { key: "arms" }),
    dots(
      arms.map((a) => [...a.at(-1)!, 0.085] as const),
      "#f3e6cf",
      { key: "tips" },
    ),
  ];
}

/** How big a coral is, of its full size: none until it is under water. */
function sizeAt(i: number, course: number): number {
  const c = STANDING[i]!;
  const deep = SURFACE - reefTop(course)(c.x);
  return (
    window(deep, 0.05 + c.size, 0.12 + c.size) *
    (FIRST_COME.has(i)
      ? window(course, 1, 2)
      : window(course, 2.1 + 0.04 * i, 3))
  );
}

function coralAt(i: number, course: number): Element[] {
  const c = STANDING[i]!;
  const k = sizeAt(i, course);
  if (k <= 0.08) {
    return [];
  }
  const y = reefTop(course)(c.x);
  const s = c.size * k;
  return [
    group(
      { key: `coral${i}`, at: [c.x, y - 0.02], scale: s },
      c.kind === "branch"
        ? branching()
        : [
            group(
              { key: "whole", at: [0, c.kind === "table" ? 0.35 : 0.45] },
              borrowed(`reef ${c.kind}`, STILL, CORALS[c.kind]),
            ),
          ],
    ),
  ];
}

/** The line where the light runs out, dashed from the picture's edge in. */
const DASH = { on: 0.09, off: 0.07 };

function reefEdge(course: number): Element[] {
  const g = reefed(course);
  const top = reefTop(course);
  const down = 3 * window(course, 3, 3.9);
  const xs = along(-WIDE, WIDE, 70);
  const body = (of: (x: number) => number): Vec[] => [
    [-WIDE, -HIGH - 0.1],
    ...xs.map((x): Vec => [x, Math.max(-HIGH - 0.1, of(x))]),
    [WIDE, -HIGH - 0.1],
  ];
  // Corals dead and grown over, wherever there is reef enough over them.
  const buried = (
    [
      [-1.7, 0.45],
      [-1.05, 0.5],
      [-0.45, 0.42],
      [0.2, 0.4],
      [-1.4, 0.12],
      [-0.7, 0.05],
      [0, -0.02],
      [0.62, 0.02],
      [-1.8, -0.35],
      [-1.05, -0.42],
      [-0.3, -0.45],
      [0.45, -0.42],
      [-1.45, -0.85],
      [-0.65, -0.92],
      [0.1, -0.9],
      [0.8, -0.85],
    ] as const
  ).filter(
    ([x, y]) => y + 0.3 < top(x + 0.24) && y > rockAt(x) - down && g > 0.5,
  );
  const sky = SURFACE;
  // The light's end is marked in the water, from the slope outward.
  const limit = xs.find((x) => x > 1 && top(x) < metersDown(LIT)) ?? WIDE - 0.5;
  return [
    path(P.rect(-WIDE, sky, 2 * WIDE, HIGH - sky), {
      key: "air",
      fill: "#cfe6ee",
      stroke: null,
    }),
    water(
      "water",
      [-WIDE, -HIGH, WIDE, sky],
      [
        [0, HUES.shallow],
        [0.35, HUES.sea],
        [0.9, HUES.deep],
        [1, "#184760"],
      ],
    ),
    facets(
      [0.1, 0.55, 1].map((x) => [
        [x, sky],
        [x + 0.2, sky],
        [x + 0.62, metersDown(LIT)],
        [x + 0.2, metersDown(LIT)],
      ]),
      HUES.ring,
      {
        key: "sunlight",
        fill: {
          gradient: "linear",
          from: [0, sky],
          to: [0, metersDown(LIT)],
          stops: [
            [0, "#fff3c4a0"],
            [1, "#fff3c400"],
          ],
        },
      },
    ),
    ...(g <= 0.01
      ? []
      : [facets([body(top)], HUES.limestone, { key: "reefLimestone" })]),
    ...(buried.length === 0
      ? []
      : [
          strokes(
            buried.map(([x, y], i) =>
              i % 3 === 1
                ? [
                    [x - 0.2, y + 0.17],
                    [x, y + 0.17],
                    [x + 0.2, y + 0.17],
                  ]
                : along(0, Math.PI, 6).map((a): Vec => [
                    x + 0.19 * libm.cos(a),
                    y + 0.19 * libm.sin(a),
                  ]),
            ),
            HUES.oldest,
            0.028,
            { key: "buriedCorals", opacity: window(g, 0.5, 1) },
          ),
        ]),
    ...(down > 2.4
      ? []
      : [
          facets([body((x) => rockAt(x) - down)], HUES.basalt, {
            key: "rock",
          }),
        ]),
    ...(g <= 0.01
      ? []
      : [
          strokes(
            [
              xs
                .filter((x) => top(x) < SURFACE - 0.06)
                .map((x): Vec => [x, top(x)]),
            ],
            HUES.crust,
            0.045 * g,
            { key: "reefCrust" },
          ),
        ]),
    ...part(
      "corals",
      STANDING.flatMap((_, i) => coralAt(i, course)),
    ),
    group({ key: "lightLimit" }, [
      path(
        P.polyline(
          along(WIDE, limit, 40).map((x): Vec => [x, metersDown(LIT)]),
        ),
        {
          key: "line",
          fill: null,
          stroke: HUES.foam,
          width: 0.022,
          dash: [DASH.on, DASH.off],
        },
      ),
      word(
        "depth",
        `${LIT} m`,
        [WIDE - 0.05, metersDown(LIT) + 0.06],
        0.22,
        "right",
        HUES.foam,
      ),
    ]),
  ];
}

// ----- The island ---------------------------------------------------------------------------------

/** A unit is 2 km across and 1 km high. */
const LAND = { sea: -1.08, foot: -2.98, half: 6.3, shore: 3.9, peak: 1.25 };
/** How far back lies up the page. */
const BACK = 0.2;
const RIM = { inner: LAND.shore - 0.02, outer: LAND.shore + 0.3 };
/** As deep as Enewetak's lagoon, 60 m. */
const LAGOON = 0.06;

export const sunkAt = (course: number): number =>
  course <= 3
    ? 0
    : course <= 4
      ? lerp(SUNK[0], SUNK[1], course - 3)
      : lerp(SUNK[1], SUNK[2], course - 4);
/** The volcano's height over today's sea at a distance from its middle, in kilometers. */
export function volcanoAt(r: number, sunk: number): number {
  const a = Math.abs(r);
  const h =
    a < LAND.shore
      ? // Rain wears the peak down through the ages it sinks.
        LAND.peak *
          (1 - 0.4 * window(sunk, SUNK[1], SUNK[2])) *
          libm.pow(1 - a / LAND.shore, 1.25) +
        rough(r, 0.05) * Math.min(1, (LAND.shore - a) / 0.8)
      : -(a - LAND.shore) * 0.95;
  return h - sunk;
}
/** Where its shore is now; 0 when it is all under water. */
export function shoreAt(sunk: number): number {
  for (let r = LAND.shore; r > 0; r -= 0.02) {
    if (volcanoAt(r, sunk) > 0 || volcanoAt(-r, sunk) > 0) {
      return r;
    }
  }
  return 0;
}
/** How much of a lagoon there is: some, once the shore is off the ring. */
const lagoonAt = (sunk: number): number =>
  window(RIM.inner - shoreAt(sunk), 0.2, 1.2);
const rimOut = (course: number): number =>
  RIM.outer + 0.08 * window(course, 3, 5);
/** The limestone's top: the lagoon's floor, the rim at the sea, and the front. */
export function limestoneAt(r: number, course: number): number {
  const a = Math.abs(r);
  const out = rimOut(course);
  const lagoon = LAGOON * window(sunkAt(course), 0.02, 0.4);
  return a <= RIM.inner
    ? -lagoon * window(RIM.inner - a, 0, 0.12)
    : a <= out
      ? 0
      : -2.1 * (a - out);
}

const onLand = (x: number, y: number): Vec => [x, LAND.sea + y];
/** The half of a ring behind the cut, seen from a little above. */
const behind = (r: number, n = 40): Vec[] =>
  along(0, Math.PI, n).map((a) =>
    onLand(-r * libm.cos(a), BACK * r * libm.sin(a)),
  );

function island(course: number): Element[] {
  const sunk = sunkAt(course);
  const g = reefed(course);
  const shore = shoreAt(sunk);
  const out = rimOut(course);
  const xs = along(-LAND.half, LAND.half, 160);
  const foot = LAND.foot - LAND.sea;
  const rock = (x: number): number => Math.max(foot, volcanoAt(x, sunk));
  const stone = (x: number): number =>
    Math.max(rock(x), foot, lerp(rock(x), limestoneAt(x, course), g));
  // The land behind the cut: as high as any of it stands on the page.
  const landed = along(-shore, shore, 80).map((x) =>
    onLand(
      x,
      Math.max(
        0,
        ...along(0, 1, 24).map((t) => {
          const back = t * Math.sqrt(Math.max(0, shore * shore - x * x));
          const r = Math.sqrt(x * x + back * back);
          return Math.max(0, volcanoAt(x < 0 ? -r : r, sunk)) + BACK * back;
        }),
      ),
    ),
  );
  const layers = [0.25, 0.5, 0.75, 1, 1.25]
    .filter((d) => d < sunk - 0.04)
    .flatMap((d) =>
      [-1, 1].flatMap((s): Vec[][] => {
        const line = xs
          .map((x) => s * Math.abs(x))
          .filter((x) => stone(x) > -d + 0.02 && rock(x) < -d - 0.02)
          .toSorted((a, b) => a - b);
        return line.length < 2
          ? []
          : [[onLand(line[0]!, -d), onLand(line.at(-1)!, -d)]];
      }),
    );
  const islets = window(course, 3.4, 4);
  return [
    group({ key: "sea" }, [
      facets([behind(LAND.half)], HUES.sea, { key: "surface" }),
      water("cut", [-LAND.half, LAND.foot, LAND.half, LAND.sea]),
    ]),
    ...(g < FAINT
      ? []
      : [
          group({ key: "reefRing", opacity: g }, [
            facets([behind(out + 0.12)], HUES.shallow, { key: "shoal" }),
            facets([behind(out)], HUES.reefTop, { key: "flat" }),
            rings([behind(out)], HUES.foam, 0.035, { key: "surf" }),
          ]),
          ...(lagoonAt(sunk) < FAINT
            ? []
            : [
                facets([behind(RIM.inner)], HUES.lagoon, {
                  key: "lagoon",
                  opacity: lagoonAt(sunk),
                }),
              ]),
        ]),
    ...(islets < FAINT
      ? []
      : [
          group({ key: "islets", opacity: islets }, [
            ...[0.42, 0.8, 1.25, 1.8, 2.2, 2.62].map((a, i) => {
              const r = (RIM.inner + out) / 2;
              const [x, y] = onLand(
                -r * libm.cos(a),
                BACK * r * libm.sin(a) + 0.005,
              );
              return group({ key: `islet${i}` }, [
                path(P.ellipse(x, y, 0.2, 0.035), {
                  key: "beach",
                  fill: HUES.sand,
                  stroke: null,
                }),
                path(P.ellipse(x, y + 0.03, 0.13, 0.04), {
                  key: "trees",
                  fill: HUES.forest,
                  stroke: null,
                }),
              ]);
            }),
          ]),
        ]),
    ...(shore < 0.05
      ? []
      : [
          facets(
            [[onLand(-shore, 0), ...landed, onLand(shore, 0)]],
            HUES.forest,
            { key: "slopes" },
          ),
        ]),
    group({ key: "cutOpen", clip: [-LAND.half, LAND.foot, LAND.half, 0.6] }, [
      ...(g <= 0.01
        ? []
        : [
            facets(
              [
                [
                  onLand(-LAND.half, foot),
                  ...xs.map((x) => onLand(x, stone(x))),
                  onLand(LAND.half, foot),
                ],
              ],
              HUES.limestone,
              { key: "reefRock" },
            ),
            ...(layers.length === 0
              ? []
              : [strokes(layers, HUES.oldest, 0.022, { key: "layers" })]),
          ]),
      facets(
        [
          [
            onLand(-LAND.half, foot),
            ...xs.map((x) => onLand(x, rock(x))),
            onLand(LAND.half, foot),
          ],
        ],
        HUES.basalt,
        {
          key: "volcano",
          fill: {
            gradient: "linear",
            from: [0, LAND.sea + 1],
            to: [0, LAND.foot],
            stops: [
              [0, HUES.basaltLit],
              [1, HUES.basalt],
            ],
          },
        },
      ),
      ...(shore < 0.05
        ? []
        : [
            strokes(
              [
                xs
                  .filter((x) => Math.abs(x) <= shore && rock(x) > 0)
                  .map((x) => onLand(x, rock(x))),
              ],
              HUES.soil,
              0.06,
              { key: "growing" },
            ),
          ]),
      ...(g <= 0.01
        ? []
        : [
            strokes(
              [-1, 1].map((s) =>
                [RIM.inner + 0.03, (RIM.inner + out) / 2, out, out + 0.035].map(
                  (r) => onLand(s * r, limestoneAt(r, course) + 0.01),
                ),
              ),
              HUES.tissue,
              0.06 * g,
              { key: "livingRim" },
            ),
          ]),
    ]),
  ];
}

// ----- The rings that join them, and what is written ------------------------------------------------------

interface Spot {
  readonly at: Vec;
  readonly r: number;
  /** The picture it is made larger in. */
  readonly to: Picture;
}
/** What each picture shows, where it lies in the next one. */
export function spots(course: number): Spot[] {
  const home = STANDING[HOME];
  return [
    {
      at: inPicture("colony", [MOUND.x, MOUND.foot + heightOf(course)]),
      r: 0.12,
      to: "polyps",
    },
    {
      at: inPicture("reef", [home.x, reefTop(course)(home.x) + 0.05]),
      r: 0.17,
      to: "colony",
    },
    { at: onLand(RIM.outer - 0.05, -0.02), r: 0.2, to: "reef" },
  ];
}

function joined(course: number): Element[] {
  return spots(course).map(({ at, r, to }) => {
    const [cx, cy] = PICTURES[to].at;
    const corners: Vec[] =
      to === "reef"
        ? [
            [cx - WIDE, cy - HIGH],
            [cx + WIDE, cy - HIGH],
          ]
        : [
            [cx + WIDE, cy + HIGH],
            [cx + WIDE, cy - HIGH],
          ];
    return group({ key: `${to}Spot` }, [
      path(
        corners.flatMap((c) => {
          const d = Math.sqrt(square(c[0] - at[0]) + square(c[1] - at[1]));
          return P.polyline([
            [
              at[0] + (r * (c[0] - at[0])) / d,
              at[1] + (r * (c[1] - at[1])) / d,
            ],
            c,
          ]);
        }),
        {
          key: "lines",
          fill: null,
          stroke: HUES.ring,
          width: 0.025,
          opacity: 0.45,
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

const SIZE = 0.27;
function written(course: number): Element[] {
  const over = ROW + HIGH + 0.14;
  const rates: Record<Picture, string> = {
    polyps: "a floor a month",
    colony: "1 cm a year",
    reef: "3 mm a year",
  };
  const scale = (key: string, x: number, y: number, long: number, s: string) =>
    group({ key }, [
      path(P.rect(x, y + 0.05, long, 0.05), {
        key: "bar",
        fill: AXIS,
        stroke: null,
      }),
      word("said", s, [x + long + 0.1, y], SIZE, "left"),
    ]);
  return [
    ...(Object.keys(PICTURES) as Picture[]).flatMap((k) => {
      const p = PICTURES[k];
      return [
        scale(`${k}Scale`, p.at[0] - WIDE, over, p.bar / p.unit, p.said),
        word(`${k}Rate`, rates[k], [p.at[0] + WIDE, over], SIZE, "right"),
      ];
    }),
    word("age", ageSaid(course), [-W, 0.36], 0.42, "left"),
    scale("islandScale", -W + 0.3, LAND.foot - 0.34, 2.5, "5 km"),
    word(
      "sinking",
      "the island sinks, up to 0.1 mm a year",
      [W - 0.3, LAND.foot - 0.34],
      SIZE,
      "right",
    ),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------

export interface ReefBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

function drawing({ course }: ReefBuild): Element[] {
  const framed = (k: Picture, els: readonly Element[]): Element =>
    group({ key: `${k}Picture`, at: PICTURES[k].at, clip: FRAME }, els);
  return [
    ...island(course),
    framed("polyps", polyps(course)),
    framed("colony", colony(course)),
    framed("reef", reefEdge(course)),
    ...joined(course),
    ...written(course),
  ];
}

export const drawCoralReef = (b: ReefBuild): Element[] => [
  group(
    { key: "coralReef", trueColor: true, scaleWidth: true },
    lined(drawing(b), b.outline, [], ["volcano", "colony"], (color) =>
      silhouetteOf(
        [
          ...Object.values(PICTURES).map(({ at }, i) =>
            path(P.rect(at[0] - WIDE, at[1] - HIGH, 2 * WIDE, 2 * HIGH), {
              key: `panel${i}`,
              fill: HUES.sea,
              stroke: null,
            }),
          ),
          facets(
            [
              [
                onLand(-LAND.half, LAND.foot - LAND.sea),
                ...behind(LAND.half),
                onLand(LAND.half, LAND.foot - LAND.sea),
              ],
            ],
            HUES.sea,
            { key: "block" },
          ),
        ],
        color,
      ),
    ),
  ),
];

export const REEF_BOUNDS: readonly [number, number, number, number] = [
  -W - 0.02,
  LAND.foot - 0.42,
  W + 0.02,
  ROW + HIGH + 0.42,
];

/** A place on the crust, one of the points it is drawn through. */
const CRUSTED = along(-WIDE, WIDE, 60)[40]!;
/** The middle of one of the algae in the polyp's skin, in the cut's own measures. */
const ONE_ALGA: Vec = [-0.297, 1.085];

export function reefAnchors(b: ReefBuild): Record<string, Vec> {
  const c = b.course;
  const here = drawnKeys(drawCoralReef(b));
  const seat = seated(STACKS[0]!, c);
  const inPolyp = ([x, y]: Vec): Vec =>
    inPicture("polyps", [
      seat.at[0] + seat.scale * x,
      seat.at[1] + seat.scale * y,
    ]);
  const tall = heightOf(c);
  const top = reefTop(c);
  const home = STANDING[HOME];
  const between = (shoreAt(sunkAt(c)) + RIM.inner) / 2;
  const all: Record<string, Vec> = {
    polyps: inPolyp([0.2, 1.15]),
    zooxanthellae: inPolyp(ONE_ALGA),
    skeleton: inPolyp([0.45, 0.6]),
    livingSkin: inPicture("colony", dome(Math.max(tall, 0.02))[15]!),
    // Between its first two lines, and clear of the ring over a young one.
    deadSkeleton: inPicture("colony", [
      MOUND.x - Math.min(0.15, 0.75 * tall),
      MOUND.foot + 0.03,
    ]),
    crust: inPicture("colony", [CRUSTED, ground(CRUSTED)]),
    parrotfish: inPicture("colony", [fishAt(c)[0] - 0.12, fishAt(c)[1] - 0.06]),
    sand: inPicture("colony", [1.82, ground(1.82) + 0.05]),
    corals: inPicture("reef", [
      home.x,
      top(home.x) - 0.02 + 0.45 * home.size * sizeAt(HOME, c),
    ]),
    reefLimestone: inPicture("reef", [0.5, lerp(rockAt(0.5), top(0.5), 0.5)]),
    lightLimit: inPicture("reef", [
      WIDE - DASH.on * 1.5 - DASH.off,
      metersDown(LIT),
    ]),
    volcano: onLand(0, volcanoAt(0, sunkAt(c)) - 0.3),
    // Between two islets, and clear of the island's slopes.
    reefRing: onLand(-4.1 * libm.cos(0.6), BACK * 4.1 * libm.sin(0.6)),
    // Halfway from the shore to the ring, a little behind the cut.
    lagoon: onLand(-between * libm.cos(0.15), BACK * between * libm.sin(0.15)),
    islets: onLand(
      -((RIM.inner + rimOut(c)) / 2) * libm.cos(0.8),
      BACK * ((RIM.inner + rimOut(c)) / 2) * libm.sin(0.8) + 0.03,
    ),
  };
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}

function absentOf(b: ReefBuild): Record<string, string> {
  const here = drawnKeys(drawCoralReef(b));
  const none = `there is no reef yet: it is drawn from "course" 3`;
  const why: Record<string, string> = {
    deadSkeleton: `it has laid down too little to see at this size: it is drawn from "course" 2`,
    corals: `no coral is big enough to see at this size: it is drawn from "course" 2`,
    crust: none,
    parrotfish: none,
    sand: none,
    reefLimestone: none,
    reefRing: none,
    lagoon: `the island hasn't sunk, so the reef is at its shore: it is drawn from "course" 4`,
    islets: `they are drawn from "course" 4, on a reef that stands off the shore`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

// ----- The component --------------------------------------------------------------------------------------

const props = z.object({
  /** The drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 a larva has settled; 1 a polyp on the floors it has laid; 2 a colony; 3 a fringing reef; 4 a barrier reef; 5 an atoll. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): ReefBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a coral larva just settled, to ${LAST}, an atoll, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const reefBuild = (given: Record<string, unknown>): ReefBuild =>
  buildOf(props.parse(given));

export const CoralReef = component({
  describe:
    "How a coral reef is built: a polyp on the limestone it lays down, its colony, the reef's edge and the island it stands round, from a settled larva to an atoll.",
  props,
  presets: "asset",
  render: (p: Props) => drawCoralReef(buildOf(p)),
  anchors: (p: Props) => reefAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => REEF_BOUNDS,
});
