/**
 * The place the cycles of matter turn in, a coast cut open from the sky
 * to the rock, and how matter is drawn moving through it: shared by
 * carbon-cycle.ts and nitrogen-cycle.ts, so that the two can be told
 * side by side (notebooks/assets.md, "the cycles of matter").
 *
 * An arrow is as wide as what it carries in a year, by one scale over a
 * drawing. What people add is a stripe of its own color on it, or an
 * arrow all of that color. A dashed arrow is one whose size isn't drawn.
 */

import {
  TAU,
  dots,
  facets,
  ribbon,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import type { Component } from "./component.ts";
import { AXIS, INK, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { circle, group, path } from "./draw.ts";
import { unnamed } from "./cell-draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Plant } from "./plant.ts";
import { evenly, hashed, lengthOf, oval, through } from "./plant-geom.ts";
import { Quadruped } from "./quadruped.ts";

export const W = 6.4;
export const TOP = 3.65;
export const FLOOR = -3.05;
export const SEA = -0.2;
export const PANEL = P.rect(-W, FLOOR, 2 * W, TOP - FLOOR, 0.18);
/** The line of words under the picture. */
export const KEY_AT = FLOOR - 0.38;

export const HUES = {
  skyHigh: "#86bbdf",
  skyLow: "#d3e8ee",
  sea: "#62aac6",
  deep: "#4387ae",
  deepest: "#356f97",
  hill: "#a9c6a0",
  grass: "#6f9d4c",
  humus: "#6d5037",
  soil: "#a9845f",
  rock: "#b0a596",
  mud: "#c2b291",
  C: "#23272c",
  O: "#dc4a3e",
  N: "#3e63c4",
  H: "#7f97a8",
  /** An arrow of the natural cycle. */
  natural: "#f7efd8",
  /** What people add. */
  people: "#ee7a24",
  /** Words on the sky for what people add. */
  peopleInk: "#a8430c",
  steel: "#5d6870",
} as const;

// ----- The ground ---------------------------------------------------------------------------------

/** The ground's line, from the land down the shore to the deep. */
export const GROUND: readonly Vec[] = through(
  [
    [-8, 0.12],
    [-6.4, 0.12],
    [-5, 0.03],
    [-3.4, 0],
    [-1.5, 0.03],
    [0.3, 0],
    [1.5, 0],
    [2.1, -0.05],
    [2.45, -0.27],
    [2.85, -0.8],
    [3.35, -1.5],
    [4, -2.15],
    [4.9, -2.55],
    [6.4, -2.68],
    [8, -2.7],
  ],
  8,
);

export function groundAt(x: number): number {
  const i = Math.max(
    1,
    GROUND.findIndex((p) => p[0] >= x),
  );
  const [a, b] = [GROUND[i - 1]!, GROUND[i]!];
  return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1));
}

/** The ground's line from `a` to `b`, `down` under it. */
export const under = (a: number, b: number, down = 0, n = 60): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const x = lerp(a, b, i / (n - 1));
    return [x, groundAt(x) - down];
  });

/** How far out under the shore soil goes: beyond it the sea lies on rock. */
const SHORE = 3.26;
/**
 * A layer `down` thick under the ground. It is cut off by the shore where
 * that falls below it, and a deeper one comes back in under the shore.
 */
const bed = (down: number): Vec[] => {
  const low = groundAt(2) - down;
  const top = under(-8, 8, 0, 480).filter(
    ([x, y]) => x < 2 || (y > low && x < SHORE),
  );
  const [x, y] = top.at(-1)!;
  const deeper = Math.max(0, y - low - 0.05);
  const end: Vec[] =
    deeper === 0
      ? [[x, low]]
      : through(
          [
            [x, y],
            [x - 0.2 * deeper, lerp(y, low, 0.45)],
            [x - 0.45 * deeper, lerp(y, low, 0.84)],
            [x - 0.88 * deeper, low],
          ],
          8,
        );
  return [...top, ...end, ...under(-8, 2, down, 90).reverse()];
};

export const SUN: Vec = [-5.72, 3.02];
/** Where the surface water ends and the deep begins. */
export const MIXED = -0.72;

const sun = (): Element =>
  group({ key: "sun" }, [
    dots([[...SUN, 0.27]], "#ffd35a", { key: "disk" }),
    strokes(
      Array.from({ length: 12 }, (_, i): Vec[] => {
        const a = (i / 12) * TAU;
        return [spoke(SUN, 0.34, a), spoke(SUN, 0.44, a)];
      }),
      "#ffd35a",
      0.04,
      { key: "rays" },
    ),
  ]);

/** What a cycle makes of the place. */
export interface Place {
  /** How deep its soil is, for what goes on there; rock lies under it. */
  readonly soil: number;
  /** What stands on the horizon. */
  readonly beyond?: readonly Element[];
  readonly sunny?: boolean;
}

/** The sky, the sea, the ground and what it lies on, as far as the panel. */
export function place({ soil, beyond = [], sunny = true }: Place): Element[] {
  const down = (a: Vec, b: Vec, stops: readonly string[]) => ({
    gradient: "linear" as const,
    from: a,
    to: b,
    stops: [...stops],
  });
  return [
    group({ key: "sky" }, [
      path(P.rect(-W, FLOOR, 2 * W, TOP - FLOOR, 0.18), {
        key: "air",
        fill: down([0, TOP], [0, 0], [HUES.skyHigh, HUES.skyLow]),
        stroke: null,
      }),
      soft(
        [
          [
            [-8, -0.3],
            [-6.6, 0.5],
            [-5.2, 0.62],
            [-3.6, 0.42],
            [-1.6, 0.55],
            [0.2, 0.4],
            [1.6, 0.3],
            [2.5, -0.3],
          ],
        ],
        HUES.hill,
        { key: "hills" },
      ),
    ]),
    ...(sunny ? [sun()] : []),
    ...beyond,
    group({ key: "sea" }, [
      path(P.rect(2.1, FLOOR, W - 2.1, SEA - FLOOR), {
        key: "surface",
        fill: HUES.sea,
        stroke: null,
      }),
      path(P.rect(2.1, FLOOR, W - 2.1, MIXED - FLOOR), {
        key: "depths",
        fill: down([0, MIXED], [0, -2.6], [HUES.deep, HUES.deepest]),
        stroke: null,
      }),
    ]),
    group({ key: "ground" }, [
      facets([[...GROUND, [8, -4], [-8, -4]]], HUES.rock, { key: "rock" }),
      strokes(
        [1.62, 1.95, 2.3, 2.66]
          .filter((d) => d > soil + 0.2)
          .map((d, i) =>
            through(
              [
                [-6.6, -d - 0.04],
                [-4, -d + 0.05],
                [-1.4, -d - 0.02],
                [0.6, -d + 0.03],
                [2.4 + 0.3 * i, -d - 0.12],
              ],
              6,
            ),
          ),
        "#9b9080",
        0.022,
        { key: "strata" },
      ),
      facets([bed(soil)], HUES.soil, { key: "subsoil" }),
      facets([bed(0.2)], HUES.humus, { key: "topsoil" }),
      facets(
        [
          [
            ...under(2.5, 8).map(([x, y]): Vec => [x, y + 0.005]),
            ...under(2.5, 8, 0)
              .map(([x, y]): Vec => [
                x,
                y - 0.12 * smoothstep(Math.min(1, (x - 2.5) / 0.9)),
              ])
              .reverse(),
          ],
        ],
        HUES.mud,
        { key: "mud" },
      ),
      strokes([under(-8, 2.28)], HUES.grass, 0.075, { key: "turf" }),
    ]),
  ];
}

// ----- What lives there -----------------------------------------------------------------------------

/** The cow, the trees and the wheat of the library, as their species build them (rigs/species). */
export const BUILDS = {
  cow: {
    legs: "long",
    head: "round",
    ears: "pointy",
    tail: "tuft",
    feet: "cloven",
    horns: "short",
    markings: "spots",
    udder: true,
    modeled: true,
    muzzleEnd: "square",
    pose: "graze",
    proportions: {
      height: 1.3,
      length: 1.38,
      girth: 1.35,
      neck: 1.1,
      neckWidth: 1.5,
      head: 1.05,
      snout: 1.3,
      jaw: 1.2,
      muzzle: 1.1,
      tail: 1.25,
      tailWidth: 0.9,
      limbs: 1.05,
      taper: 0.8,
      withers: 0.02,
      croup: 0.06,
      sway: 0.03,
      belly: 0.08,
      arch: -0.05,
      profile: 0,
      ears: 0.95,
      rise: 38,
      tilt: 30,
      horns: 0.8,
    },
    color: "#f2eee6",
    accent: "#2f2a28",
    faceColor: "#2f2a28",
    muzzleColor: "#e2a9a0",
    skin: "#e2a9a0",
  },
  oak: {
    form: "tree",
    size: 2400,
    deciduous: true,
    stem: { width: 100, color: "#6b6258" },
    trunk: { width: 100, clear: 380, color: "#6b6258", furrowed: true },
    crown: {
      width: 2600,
      shape: "spreading",
      limbs: 5,
      tortuous: 0.6,
      seed: 11,
    },
    leaf: { length: 10, width: 6, color: "#4a7a32" },
  },
  pine: {
    form: "tree",
    size: 2500,
    stem: { width: 40, color: "#6e6458" },
    trunk: {
      width: 55,
      clear: 1800,
      color: "#6e6458",
      upper: "#c0643a",
      furrowed: true,
    },
    crown: {
      width: 1100,
      shape: "flat",
      limbs: 5,
      tortuous: 0.45,
      seed: 11,
    },
    leaf: { length: 5, width: 0.15, color: "#4f7a5a" },
  },
} as const;

/**
 * A fill with a line round it, as a fish's iris has its ring, drawn as
 * the two: with its name gone nothing says that the line is a feature of
 * the part and no outline of it.
 */
const ringsApart = (els: readonly Element[]): Element[] =>
  els.flatMap((e): Element[] => {
    if (e.kind === "group") {
      return [{ ...e, children: ringsApart(e.children) }];
    }
    // A fill left out is none, and a stroke left out is the ink's.
    return e.kind === "path" && (e.fill ?? null) !== null && e.stroke !== null
      ? [
          { ...e, stroke: null },
          { ...e, fill: null },
        ]
      : [e];
  });

const kept = new Map<string, Element[]>();
/** A figure of the library drawn once and kept, since it never changes here. */
export function borrowed(
  name: string,
  from: Component,
  build: Readonly<Record<string, unknown>>,
  // A change to the drawing made while its parts still have their names.
  change: (els: readonly Element[]) => Element[] = (els) => [...els],
): Element[] {
  let els = kept.get(name);
  if (els === undefined) {
    const drawn = from.render(from.props.parse(build), undefined as never);
    els = ([drawn].flat() as Element[]).map((e) =>
      e.kind === "group"
        ? { ...e, children: e.children.filter((c) => c.key !== "ground") }
        : e,
    );
    els = ringsApart(unnamed(change(els)));
    kept.set(name, els);
  }
  return els;
}

/** The cow, grazing, its feet on the ground and its mouth at the grass. */
export const cow = (x: number, size: number): Element =>
  group(
    { key: "cow", at: [x, groundAt(x) + 1.13 * size], scale: size },
    borrowed("cow", Quadruped, BUILDS.cow),
  );

/** A tree or a stand of wheat, its foot at `x`. */
export const grown = (
  key: string,
  name: string,
  build: Readonly<Record<string, unknown>>,
  x: number,
  size: number,
  left = false,
): Element =>
  group(
    {
      key,
      at: [x, groundAt(x) - 0.03],
      scale: left ? [-size, size] : size,
    },
    borrowed(name, Plant, build),
  );

// ----- Matter on the move ---------------------------------------------------------------------------

/** Where an arrow runs, and how far along it has come, from 0 to 1. */
export interface Way {
  readonly along: readonly Vec[];
  readonly there: number;
}

/** A straight way at `x`, from one height to another. */
export const upright = (x: number, from: number, to: number): Vec[] => [
  [x, from],
  [x, (from + to) / 2],
  [x, to],
];

/** Where an arrow's label rests, by its share of the way: on what has come of it. */
export function onArrow(way: Way, share: number): Vec {
  const all = evenly(through(way.along, 10), 120);
  return all[Math.round(120 * share * way.there)]!;
}

export interface Flow {
  readonly key: string;
  /** Where it goes, through these points. */
  readonly along: readonly Vec[];
  /** How wide the natural cycle's share is, and what people add to it. */
  readonly width: number;
  readonly people?: number;
  /** How much of the way it has come, 0 to 1. */
  readonly there: number;
  /** A moving molecule at a point, turned by an angle. */
  readonly rider?: (p: Vec, turn: number) => Element[];
  readonly riders?: number;
  readonly course: number;
  /** A dashed line: its size isn't drawn. */
  readonly unsized?: boolean;
}

/** The least width an arrow is drawn at, so that it can be seen. */
export const LEAST = 0.022;

const cut = (line: readonly Vec[], u: number): Vec[] => {
  const all = evenly(line, 60);
  return evenly(all.slice(0, Math.max(3, Math.round(60 * u) + 1)), 48);
};

/** The band between two signed distances from a line. */
const beside = (line: readonly Vec[], a: number, b: number): Vec[] => {
  const at = (d: number): Vec[] =>
    line.map((p, i): Vec => {
      const q = line[Math.max(0, i - 1)]!;
      const r = line[Math.min(line.length - 1, i + 1)]!;
      const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
      return [p[0] - (d * (r[1] - q[1])) / l, p[1] + (d * (r[0] - q[0])) / l];
    });
  return [...at(a), ...at(b).reverse()];
};

/** An arrow as wide as what it carries, its molecules riding it. */
export function flow(f: Flow): Element[] {
  if (f.there <= 0.02) {
    return [];
  }
  const extra = f.people ?? 0;
  const whole = f.width + extra;
  const wide = Math.max(LEAST, whole);
  const line = through(f.along, 10);
  const long = lengthOf(line);
  const headLong = Math.min(0.5 * long, 0.1 + 0.42 * wide);
  const tip = cut(line, f.there);
  const come = lengthOf(tip);
  const body = cut(tip, Math.max(0.05, 1 - headLong / Math.max(come, 0.01)));
  const [p, q] = [body.at(-2)!, body.at(-1)!];
  const end = tip.at(-1)!;
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const across = (d: number): Vec => [
    q[0] - (d * (q[1] - p[1])) / l,
    q[1] + (d * (q[0] - p[0])) / l,
  ];
  const half = 0.075 + 0.72 * wide;
  const split = -wide / 2 + (whole > 0 ? (wide * f.width) / whole : 0);
  const human = f.width <= 0 && f.people !== undefined;
  const base = human ? HUES.people : HUES.natural;
  const els: Element[] = [];
  if (f.unsized === true) {
    els.push(
      path(P.polyline(body), {
        key: "dashes",
        fill: null,
        stroke: base,
        width: 0.045,
        dash: [0.1, 0.075],
        cap: "round",
      }),
      facets([[across(-0.11), end, across(0.11)]], base, { key: "head" }),
    );
  } else {
    els.push(
      facets(
        [beside(body, -wide / 2, wide / 2), [across(-half), end, across(half)]],
        base,
        { key: "arrow" },
      ),
      ...(human || extra <= 0.002
        ? []
        : [
            facets(
              [
                beside(body, split, wide / 2),
                // The head turns with the stripe, whole by an eighth added.
                [
                  across(split),
                  end,
                  across(lerp(split, half, Math.min(1, (8 * extra) / whole))),
                ],
              ],
              HUES.people,
              { key: "added" },
            ),
          ]),
    );
  }
  const n = f.riders ?? 0;
  if (f.rider !== undefined && n > 0) {
    const fine = evenly(line, 120);
    const riding = Array.from({ length: n }, (_, i) => {
      const u = (i + 0.5) / n + f.course;
      const s = 0.03 + 0.9 * (u - Math.floor(u));
      if (s * long > come - 0.5 * headLong) {
        return [];
      }
      const k = Math.min(119, Math.floor(s * 120));
      const [a, b] = [fine[k]!, fine[k + 1]!];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const lane =
        wide < 0.2 ? 0 : wide * 0.62 * (((i * 0.618034 + 0.31) % 1) - 0.5);
      return f.rider!(
        [
          lerp(a[0], b[0], s * 120 - k) - (lane * (b[1] - a[1])) / d,
          lerp(a[1], b[1], s * 120 - k) + (lane * (b[0] - a[0])) / d,
        ],
        TAU * hashed(i, 7),
      );
    });
    els.push(group({ key: "riders" }, merged(riding.flat())));
  }
  return [group({ key: f.key }, els)];
}

/** Dots of one color as one shape, in the order the colors first come. */
export function merged(els: readonly Element[]): Element[] {
  const by = new Map<string, P.Subpath[]>();
  for (const e of els) {
    if (e.kind === "path" && typeof e.fill === "string") {
      const all = by.get(e.fill) ?? [];
      all.push(...(e.d as P.Path));
      by.set(e.fill, all);
    }
  }
  return [...by].map(([fill, d]) => path(d, { fill, stroke: null }));
}

/** How much an arrow carries, written at its end on the sky. */
export const amount = (
  key: string,
  said: string,
  at: Vec,
  people = false,
  size = 0.3,
): Element =>
  word(key, said, at, size, "center", people ? HUES.peopleInk : INK);

// ----- Molecules --------------------------------------------------------------------------------------

/** An atom with others round it, at angles from its own turn. */
const molecule = (
  color: string,
  r: number,
  others: readonly (readonly [string, number, number, number])[],
) =>
  function drawn(p: Vec, turn: number): Element[] {
    return [
      ...others.map(([c, a, d, s]) =>
        dots([[...spoke(p, d * r, turn + a), s * r]], c),
      ),
      dots([[...p, r]], color),
    ];
  };

/** Carbon dioxide: a carbon atom between two of oxygen, in a line. */
export const co2 = (r: number) =>
  molecule(HUES.C, r, [
    [HUES.O, 0, 1.45, 0.86],
    [HUES.O, Math.PI, 1.45, 0.86],
  ]);
/** Nitrogen gas: two atoms held fast. */
export const n2 = (r: number) =>
  function drawn(p: Vec, turn: number): Element[] {
    return [
      dots(
        [
          [...spoke(p, 0.72 * r, turn), r],
          [...spoke(p, 0.72 * r, turn + Math.PI), r],
        ],
        HUES.N,
      ),
    ];
  };
/** Ammonium: nitrogen with four of hydrogen. */
export const nh4 = (r: number) =>
  molecule(
    HUES.N,
    r,
    [0, 1, 2, 3].map((i) => [HUES.H, (i * TAU) / 4 + 0.4, 1.22, 0.56] as const),
  );
/** Nitrate: nitrogen with three of oxygen. */
export const no3 = (r: number) =>
  molecule(
    HUES.N,
    r,
    [0, 1, 2].map((i) => [HUES.O, (i * TAU) / 3 + 0.5, 1.4, 0.82] as const),
  );
/** One atom of a kind, as it is held in what is alive. */
export const atom = (color: string, r: number) =>
  function drawn(p: Vec): Element[] {
    return [dots([[...p, r]], color)];
  };

// ----- A lens ---------------------------------------------------------------------------------------------

/** A place in the soil magnified, open by `k`, and what it is a view of: nothing points where it lies on the place itself. */
export function lens(
  key: string,
  at: Vec,
  r: number,
  from: Vec,
  k: number,
  els: readonly Element[],
): Element[] {
  if (k <= 0.02) {
    return [];
  }
  const a = libm.atan2(from[1] - at[1], from[0] - at[0]);
  return [
    group({ key, at, scale: k }, [
      ...(Math.hypot(from[0] - at[0], from[1] - at[1]) < r
        ? []
        : [
            facets(
              [
                [
                  [from[0] - at[0], from[1] - at[1]],
                  spoke([0, 0], r, a - 0.6),
                  spoke([0, 0], r, a + 0.6),
                ],
              ],
              "#f6f1e2",
              { key: "pointer", opacity: 0.5 },
            ),
          ]),
      circle(r, { key: "field", fill: "#efe6d2", stroke: null }),
      group({ key: "inside", clip: P.circle(0, 0, r) }, els),
      circle(r, { key: "rim", fill: null, stroke: HUES.steel, width: 0.05 }),
    ]),
  ];
}

/** A bacterium: a rod `long` from end to end, its middle lit. */
export const rods = (
  all: readonly (readonly [number, number, number])[],
  long: number,
  wide: number,
  color: string,
  lit: string,
): Element[] => {
  const rod = (l: number, w: number, d: number) =>
    all.map(([x, y, a]) => {
      const [c, s] = [libm.cos(a), libm.sin(a)];
      return ribbon(
        [-1, -0.33, 0.33, 1].map((u): Vec => [
          x + c * u * l - s * d,
          y + s * u * l + c * d,
        ]),
        () => w,
      );
    });
  return [
    soft(rod(long / 2 - wide / 2, wide / 2, 0), color),
    soft(rod(long / 2 - wide / 2, wide / 7, wide * 0.14), lit),
  ];
};

/** What rots a leaf: threads of a fungus over it, and bacteria. */
export function rotters(): Element[] {
  const leaf: Vec[] = [
    [-0.52, -0.2],
    [-0.3, 0.08],
    [0.02, 0.2],
    [0.32, 0.12],
    [0.52, -0.1],
    [0.26, -0.3],
    [-0.06, -0.36],
    [-0.34, -0.32],
  ];
  return [
    soft([leaf], "#b07a3c", { key: "leaf" }),
    soft(
      [
        oval([-0.12, -0.16], 0.09, 0.06, 10),
        oval([0.24, -0.04], 0.07, 0.05, 10),
      ],
      "#efe6d2",
      { key: "holes" },
    ),
    strokes(
      [
        [
          [-0.52, -0.2],
          [0, -0.09],
          [0.52, -0.1],
        ],
        [
          [-0.24, -0.15],
          [-0.12, 0.08],
        ],
        [
          [0.06, -0.08],
          [0.2, 0.1],
        ],
        [
          [0.02, -0.09],
          [0.14, -0.28],
        ],
      ],
      "#7d5226",
      0.018,
      { key: "ribs" },
    ),
    strokes(
      [
        [
          [-0.56, 0.3],
          [-0.3, 0.16],
          [-0.18, -0.06],
          [-0.3, -0.3],
        ],
        [
          [-0.3, 0.16],
          [0, 0.3],
          [0.2, 0.02],
          [0.4, -0.24],
        ],
        [
          [0, 0.3],
          [0.3, 0.42],
        ],
        [
          [0.2, 0.02],
          [0.5, 0.18],
        ],
      ],
      "#ffffff",
      0.035,
      { key: "threads" },
    ),
    ...rods(
      [
        [-0.34, -0.02, 0.6],
        [0.06, -0.24, -0.3],
        [0.3, -0.32, 0.2],
        [0.1, 0.12, 1.2],
        [-0.14, -0.42, 0.1],
      ],
      0.17,
      0.07,
      "#4f8f86",
      "#8cc4b8",
    ),
  ];
}

/** Grass grown tall round `x`. */
export const tuft = (key: string, x: number, wide: number, tall: number) =>
  strokes(
    Array.from({ length: 9 }, (_, i): Vec[] => {
      const u = i / 8 - 0.5;
      const at = x + wide * u;
      const h = tall * (0.7 + 0.3 * hashed(i, 41));
      return [
        [at, groundAt(at) - 0.01],
        [at + 0.15 * wide * u, groundAt(at) + 0.6 * h],
        [at + 0.55 * wide * u, groundAt(at) + h],
      ];
    }),
    "#5f9440",
    0.03,
    { key },
  );

/** The words under the picture, which say how to read it. */
export const reading = (said: string, people: string, shown: number): Element =>
  group({ key: "scale" }, [
    word("measure", said, [-W, KEY_AT], 0.25, "left", AXIS),
    ...(shown <= 0.01
      ? []
      : [
          group({ key: "added", ...(shown > 0.99 ? {} : { opacity: shown }) }, [
            facets(
              [
                [
                  [W - 2.42, KEY_AT + 0.01],
                  [W - 2.12, KEY_AT + 0.01],
                  [W - 2.12, KEY_AT + 0.17],
                  [W - 2.42, KEY_AT + 0.17],
                ],
              ],
              HUES.people,
              { key: "swatch" },
            ),
            word("people", people, [W, KEY_AT], 0.25, "right", AXIS),
          ]),
        ]),
  ]);
