/**
 * An egg cut open along its length while it is sat on: what Avian's
 * `incubation` draws on a bird's egg (notebooks/assets.md, "Inside the
 * egg"). Under the shell are its two membranes, parted at the blunt end
 * round the air cell, which grows as the egg loses water. The white
 * fills the rest, and the yolk hangs in it from twisted cords, the
 * chalazae, its germinal disc on top. The embryo grows on the yolk,
 * which a web of vessels spreads over; it turns its head toward the
 * blunt end, uses up the white, fills the egg but for the air cell, and
 * draws what is left of the yolk into its body before it hatches.
 *
 * `incubation` runs from 0, laid, to 1, hatching: for a chicken its 21
 * days (Illinois Extension).
 */

import type { BirdYoung } from "./avian-hatch.ts";
import { EGG, eggArc } from "./avian-hatch.ts";
import type { Element } from "./draw.ts";
import { circle, ellipse, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { insidePolygon } from "./tube.ts";

/** What is inside, the same in both themes. */
const INSIDE = {
  white: "#f4efd9",
  membrane: "#d9cfbd",
  air: "#fbf8f1",
  fluid: "#f3dcc4",
  yolk: "#f0b428",
  disc: "#fff6dc",
  cord: "#e8e0c4",
  vessel: "#c0392b",
  embryo: "#e9a99a",
  eye: "#2a1d1a",
  beak: "#d8b36a",
} as const;

/** How the shell's inside is drawn: a little in from its outside. */
const SHELL = 0.94;
const MEMBRANE = 0.925;

/** The inside of the shell, or the membrane, at a scale of the egg. */
const outline = (k: number): Vec[] =>
  eggArc(0, 2 * Math.PI, 160)
    .slice(0, -1)
    .map(([x, y]): Vec => [x * k, y * k]);

/** The day of incubation, 0 to 1, at which each thing happens, of 21 days. */
const DAY = (d: number): number => d / 21;

/** How long the embryo is, along the egg, at `t`. */
export function embryoLength(t: number): number {
  return t < DAY(2)
    ? 0
    : lerp(0.04, 0.64, smoothstep(clamp((t - DAY(2)) / DAY(17))));
}

/** A value by the day of 21, from a table of days and values, straight between. */
function byDay(
  table: readonly (readonly [number, number])[],
  t: number,
): number {
  const day = clamp(t) * 21;
  const next = table.findIndex(([d]) => d > day);
  const i = next < 0 ? table.length - 1 : Math.max(1, next);
  const [d0, v0] = table[i - 1]!;
  const [d1, v1] = table[i]!;
  return lerp(v0, v1, clamp((day - d0) / (d1 - d0)));
}

/**
 * How much of the yolk is left, by weight, of what was laid, by the day.
 * Laid, it weighs 16 to 21 g, and about 5.6 g is left at hatching (van
 * der Wagt and others, 2020); on the eighteenth day the sac still weighs
 * about a quarter of the egg, some 10 g (Iraqi and others, 2024). Judged:
 * that little is used before the twelfth day, and the fifteenth between.
 */
const YOLK_LEFT: readonly (readonly [number, number])[] = [
  [0, 1],
  [12, 1],
  [15, 0.75],
  [18, 0.55],
  [21, 0.33],
];

/**
 * How far the yolk sac has gone into the body, 0 to 1: from the
 * nineteenth day, all of it by the twentieth (Illinois Extension; Poultry
 * Hub; Dayan and others, 2020).
 */
const inwardOf = (t: number): number =>
  smoothstep(clamp((t - DAY(19)) / DAY(1)));

/**
 * The yolk's middle and radius at `t` while the embryo lies free on it:
 * sinking a little in the white as the embryo grows, its radius as the
 * weight left gives it, until it goes into the body.
 */
function freeYolkOf(t: number): { readonly at: Vec; readonly r: number } {
  const sink = smoothstep(clamp(t / DAY(12)));
  return {
    at: [lerp(-0.03, -0.1, sink), lerp(-0.01, -0.1, sink)],
    r: 0.15 * libm.cbrt(byDay(YOLK_LEFT, t)) * (1 - inwardOf(t)),
  };
}

/**
 * Where the yolk sac lies when the embryo is tucked: outside the body at
 * the back of its belly, below the rump, until it is drawn in through the
 * navel, between the legs (Illinois Extension; Poultry Hub). Judged:
 * where each lies.
 */
const SAC: Vec = [-0.24, -0.09];
const NAVEL: Vec = [-0.09, -0.1];

/** The yolk's middle and radius at `t`: on its own, then at the belly. */
export function yolkOf(t: number): { readonly at: Vec; readonly r: number } {
  const free = freeYolkOf(t);
  const k = tuckOf(t);
  const at: Vec = [lerp(free.at[0], SAC[0], k), lerp(free.at[1], SAC[1], k)];
  const inward = inwardOf(t);
  return {
    at: [lerp(at[0], NAVEL[0], inward), lerp(at[1], NAVEL[1], inward)],
    r: free.r,
  };
}

/** How long a hen's egg is, in centimeters, for the air cell's depth. */
const EGG_CM = 5.7;

/**
 * How deep the air cell is, in centimeters, by the day: 0.87 on the
 * third day to 1.3 on the twelfth, as Mississippi State measured it in
 * broiler eggs, growing as the egg loses water; on at the same rate
 * after; small when laid.
 */
const AIR_CM: readonly (readonly [number, number])[] = [
  [0, 0.3],
  [3, 0.87],
  [12, 1.3],
  [19, 1.6],
  [21, 1.6],
];

/** How deep the air cell is along the egg at `t`, in the egg's units. */
const airOf = (t: number): number =>
  (byDay(AIR_CM, t) * 2 * EGG.along) / EGG_CM;

/**
 * How far toward the blunt end the white reaches at `t`: all the egg
 * until the tenth day, then less as the embryo takes it in, to "nearly
 * gone" on the sixteenth (Illinois Extension).
 */
const whiteTo = (t: number): number =>
  lerp(EGG.along, -EGG.along, smoothstep(clamp((t - DAY(10)) / DAY(6))));

/**
 * Whether the white is drawn at `t`: from the fifteenth day what is left
 * lies under the embryo, which fills the pointed end (judged).
 */
const WHITE_UNTIL = DAY(15);
const whiteShows = (t: number): boolean => t < WHITE_UNTIL;

/** The chalazae, twisted cords from the yolk toward either end. */
function chalazaeOf(
  yolk: { readonly at: Vec; readonly r: number },
  edge: number,
): Vec[][] {
  const twist = (from: Vec, to: Vec): Vec[] =>
    Array.from({ length: 25 }, (_, i): Vec => {
      const u = i / 24;
      const w = 0.012 * (1 - 0.6 * u);
      return [
        lerp(from[0], to[0], u),
        lerp(from[1], to[1], u) + w * libm.sin(u * 7 * Math.PI),
      ];
    });
  const [cx, cy] = yolk.at;
  return [
    twist([cx - yolk.r * 0.95, cy], [cx - 0.24, cy - 0.01]),
    twist([cx + yolk.r * 0.95, cy], [edge - 0.06, cy + 0.01]),
  ];
}

/**
 * The air cell at the blunt end, its wall at `edge`: the shell round from
 * below to above where the inner membrane parts from it, and the membrane
 * across from top to bottom, bowed a little in.
 */
function airWall(edge: number): { airCell: Vec[]; bow: Vec[] } {
  const th = libm.acos(edge / (EGG.along * MEMBRANE));
  const airCell = eggArc(-th, th, 24).map(([x, y]): Vec => [
    x * MEMBRANE,
    y * MEMBRANE,
  ]);
  const [top, low] = [airCell.at(-1)!, airCell[0]!];
  const bow: Vec[] = Array.from({ length: 9 }, (_, i): Vec => [
    lerp(top[0], low[0], i / 8) - 0.012 * libm.sin((Math.PI * i) / 8),
    lerp(top[1], low[1], i / 8),
  ]).slice(1, -1);
  return { airCell, bow };
}

/**
 * The egg cut open at `t`, in the egg's own frame (blunt end at +x), as
 * avian-hatch.ts draws it whole.
 */
export function drawEggInside(t: number, young: BirdYoung): Element[] {
  const inner = outline(SHELL);
  const skin = outline(MEMBRANE);
  const air = airOf(t);
  const edge = EGG.along * MEMBRANE - air;
  const { airCell, bow } = airWall(edge);
  const yolk = yolkOf(t);
  const out: Element[] = [
    polygon(outline(1), { key: "shell", fill: young.egg, stroke: null }),
    polygon(inner, {
      key: "membrane",
      fill: INSIDE.membrane,
      stroke: null,
    }),
    // Where the white has gone, the embryo's own sacs and their fluid,
    // which are not drawn apart (judged).
    polygon(skin, { key: "fluid", fill: INSIDE.fluid, stroke: null }),
    ...(whiteShows(t)
      ? [
          group(
            {
              key: "albumen",
              clip: [
                [-1, -1],
                [whiteTo(t), -1],
                [whiteTo(t), 1],
                [-1, 1],
              ],
            },
            [polygon(skin, { key: "white", fill: INSIDE.white, stroke: null })],
          ),
        ]
      : []),
    polygon([...airCell, ...bow], {
      key: "airCell",
      fill: INSIDE.air,
      stroke: INSIDE.membrane,
      width: 0.006,
    }),
  ];
  // The chalazae, twisted, from the yolk toward either end, until the
  // embryo is under way.
  const cords = 1 - smoothstep(clamp((t - DAY(2)) / DAY(3)));
  if (cords > 0 && yolk.r > 0) {
    out.push(
      path(
        chalazaeOf(yolk, edge).flatMap((c) => P.polyline(c)),
        {
          key: "chalazae",
          color: mix(INSIDE.cord, INSIDE.white, 1 - cords),
          width: 0.018,
          cap: "round",
          fill: null,
        },
      ),
    );
  }
  const len = embryoLength(t);
  if (len > 0) {
    // Grown, it fills the egg, pressed to its membranes; the yolk at its
    // belly, in front, until it is drawn in.
    out.push(group({ key: "inEgg", clip: skin }, [drawEmbryo(t, young)]));
  }
  if (yolk.r > 0) {
    const [cx, cy] = yolk.at;
    const sac = yolkShape(yolk);
    const vessels = inside(vesselsOf(t, yolk), sac);
    out.push(
      group({ key: "yolk" }, [
        path(P.smooth(sac, true), {
          key: "ball",
          fill: INSIDE.yolk,
          stroke: null,
        }),
        ...(vessels.length > 0
          ? [
              group({ key: "vessels", clip: sac }, [
                // Thinner as the yolk shrinks, so it stays a yolk.
                path(vessels.map((v) => P.polyline(v)).flat(), {
                  key: "web",
                  color: INSIDE.vessel,
                  width: (0.006 * yolk.r) / 0.15,
                  cap: "round",
                  fill: null,
                }),
              ]),
            ]
          : []),
      ]),
    );
    const disc = 1 - smoothstep(clamp((t - DAY(1)) / DAY(1.5)));
    if (disc > 0) {
      out.push(
        ellipse(0.032, 0.012, {
          key: "germinalDisc",
          at: [cx, cy + yolk.r * 0.96],
          fill: mix(INSIDE.yolk, INSIDE.disc, disc),
          stroke: null,
        }),
      );
    }
  }
  return out;
}

/**
 * The yolk's outline: a ball, pressed flat where it meets the membrane,
 * as a soft sac is.
 */
function yolkShape(yolk: { readonly at: Vec; readonly r: number }): Vec[] {
  return pressIn(
    ovalOf([yolk.at[0], yolk.at[1], yolk.r, yolk.r, 0], 64),
    EGG.along * MEMBRANE,
    0.006,
  );
}

/** Where the segment from `a`, inside `shape`, to `b`, outside, leaves it. */
function leaving(shape: readonly Vec[], a: Vec, b: Vec): Vec {
  let [lo, hi] = [0, 1];
  for (let k = 0; k < 24; k++) {
    const m = (lo + hi) / 2;
    if (insidePolygon(shape, [lerp(a[0], b[0], m), lerp(a[1], b[1], m)])) {
      lo = m;
    } else {
      hi = m;
    }
  }
  return [lerp(a[0], b[0], lo), lerp(a[1], b[1], lo)];
}

/** The runs of each line that lie inside `shape`, cut where they cross its edge. */
function inside(lines: readonly Vec[][], shape: readonly Vec[]): Vec[][] {
  const edgeOf = (a: Vec, b: Vec): Vec => leaving(shape, a, b);
  const out: Vec[][] = [];
  for (const line of lines) {
    let run: Vec[] = [];
    line.forEach((p, i) => {
      const inP = insidePolygon(shape, p);
      const prev = line[i - 1];
      if (prev !== undefined && inP !== insidePolygon(shape, prev)) {
        run.push(inP ? edgeOf(p, prev) : edgeOf(prev, p));
      }
      if (inP) {
        run.push(p);
      } else if (run.length > 0) {
        out.push(run);
        run = [];
      }
    });
    if (run.length > 1) {
      out.push(run);
    }
  }
  return out.filter((r) => r.length > 1);
}

/**
 * The vessels over the yolk at `t`: a web from where the embryo lies on
 * it, from the second day (Illinois Extension), edged by a ring vessel
 * where it has spread to; unclipped.
 */
function vesselsOf(
  t: number,
  yolk: { readonly at: Vec; readonly r: number },
): Vec[][] {
  const vessels: Vec[][] = [];
  const [cx, cy] = yolk.at;
  const spread =
    t < DAY(2) ? 0 : Math.max(0.3, smoothstep(clamp((t - DAY(2)) / DAY(3))));
  if (spread > 0) {
    // A web over the yolk from where the embryo lies on it, edged by
    // a ring vessel where it has spread to.
    const hub: Vec = [cx, cy + yolk.r * 0.8];
    const reach = yolk.r * 1.7 * spread;
    for (let k = 0; k < 11; k++) {
      const a = (2 * Math.PI * (k + 0.3)) / 11;
      const run = (from: number, to: number, turn: number): Vec[] =>
        Array.from({ length: 7 }, (_, i): Vec => {
          const u = lerp(from, to, i / 6) * reach;
          const w = a + turn * (i / 6) + 0.12 * libm.sin(i * 1.3 + k);
          return [hub[0] + u * libm.cos(w), hub[1] + 0.8 * u * libm.sin(w)];
        });
      vessels.push(run(0.08, 0.55, 0), run(0.5, 1, 0.22), run(0.5, 0.95, -0.2));
    }
    vessels.push(
      Array.from({ length: 49 }, (_, i): Vec => {
        const w = (2 * Math.PI * i) / 48;
        return [
          hub[0] + reach * libm.cos(w),
          hub[1] + 0.8 * reach * libm.sin(w),
        ];
      }),
    );
  }
  return vessels;
}

/** An ellipse of a pose: its middle, half its length and height, its turn in degrees. */
type Oval = readonly [x: number, y: number, a: number, b: number, turn: number];

/** A neck: the curve through four points along its middle, and its half-width. */
type Neck = readonly [
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  w: number,
];

/**
 * The embryo's shapes at a moment, in the egg's frame: its trunk, breast,
 * neck, head and wing, the eye on the head, the beak from it, the near leg
 * from the hip through the knee and the ankle to the foot, and the tail.
 */
interface Pose {
  readonly trunk: Oval;
  readonly breast: Oval;
  readonly neck: Neck;
  readonly head: readonly [x: number, y: number, r: number];
  readonly eye: readonly [x: number, y: number, r: number];
  /** Where the beak leaves the head, its heading in degrees, its length. */
  readonly beak: readonly [
    x: number,
    y: number,
    heading: number,
    length: number,
  ];
  readonly wing: Oval;
  readonly leg: readonly [hip: Vec, knee: Vec, ankle: Vec, foot: Vec];
  /** Where the toes point, in degrees, and how long they are. */
  readonly toes: readonly [heading: number, length: number];
  /** Where the tail leaves the rump, its heading in degrees, its length. */
  readonly tail: readonly [
    x: number,
    y: number,
    heading: number,
    length: number,
  ];
}

/**
 * The embryo lying free on its yolk, of length `L` with its middle at
 * `at`: on its left side, so its right side is seen, its head toward the
 * blunt end, all head and eye at first, its limbs from the fourth day.
 */
function freePose(t: number, at: Vec, L: number): Pose {
  const grown = grownOf(t);
  const limbs = smoothstep(clamp((t - DAY(4)) / DAY(3)));
  const r = L * lerp(0.3, 0.17, grown);
  const head: Vec = [at[0] + 0.3 * L, at[1] + 0.06 * L];
  const hip: Vec = [at[0] - 0.1 * L, at[1] - 0.12 * L];
  // A point of the leg at (x, y) lengths from the middle, grown out from
  // the hip as the limbs grow.
  const from = (x: number, y: number): Vec => [
    lerp(hip[0], at[0] + x * L, limbs),
    lerp(hip[1], at[1] + y * L, limbs),
  ];
  // The neck short and thick, slanting up to the head.
  const [nx, ny] = [at[0] + 0.17 * L, at[1] - 0.02 * L];
  const [cx, cy] = [
    0.05 * L * libm.cos((40 * Math.PI) / 180),
    0.05 * L * libm.sin((40 * Math.PI) / 180),
  ];
  return {
    trunk: [at[0] - 0.1 * L, at[1] - 0.02 * L, 0.4 * L, 0.27 * L, -12],
    breast: [at[0] + 0.06 * L, at[1] - 0.1 * L, 0.16 * L, 0.13 * L, 0],
    neck: [
      nx - cx,
      ny - cy,
      nx - cx / 3,
      ny - cy / 3,
      nx + cx / 3,
      ny + cy / 3,
      nx + cx,
      ny + cy,
      0.11 * L,
    ],
    head: [head[0], head[1], r],
    eye: [head[0] + 0.15 * r, head[1] + 0.12 * r, r * lerp(0.62, 0.42, grown)],
    beak: [head[0] + 0.8 * r, head[1] - 0.2 * r, -25, 0.55 * r],
    wing: [
      at[0] - 0.05 * L,
      at[1] + 0.06 * L,
      0.18 * L * limbs + 1e-4,
      0.08 * L * limbs + 1e-4,
      -20,
    ],
    leg: [hip, from(-0.14, -0.22), from(0.02, -0.28), from(0.13, -0.24)],
    toes: [10, 0.09 * L * limbs],
    tail: [at[0] - 0.48 * L, at[1] + 0.02 * L, 180, 0],
  };
}

/**
 * The embryo in the hatching position, from the eighteenth day: grown to
 * fill the egg but for the air cell, the forepart toward the blunt end,
 * the neck bent forward and down from the back, the head tucked under the
 * right wing with the beak toward the air cell, and the legs drawn up
 * under the head (Poultry Hub; Auburn's Extension). The trunk is pressed
 * to the membranes, which it fills. Judged: where each part lies. No part
 * is smaller than it was lying free: the head, eye, beak, wing and leg
 * are at least as large as on the day the embryo began to turn.
 */
const TUCKED: Pose = {
  trunk: [-0.12, -0.04, 0.31, 0.3, -12],
  breast: [-0.05, -0.15, 0.1, 0.075, 0],
  neck: [-0.09, 0.17, 0.03, 0.22, 0.11, 0.14, 0.04, 0.0, 0.066],
  head: [-0.005, -0.045, 0.11],
  eye: [0.034, -0.023, 0.05],
  beak: [0.083, -0.067, 25, 0.06],
  wing: [-0.13, 0.05, 0.15, 0.08, -18],
  leg: [
    [-0.12, -0.04],
    [-0.1, -0.18],
    [-0.02, -0.235],
    [0.07, -0.19],
  ],
  toes: [70, 0.06],
  tail: [-0.33, 0.07, 200, 0.06],
};

/** How far the embryo has come into the hatching position, 0 to 1. */
const tuckOf = (t: number): number => smoothstep(clamp((t - DAY(11)) / DAY(7)));

/** The pose between two, by `k`. */
function poseBetween(p: Pose, q: Pose, k: number): Pose {
  const mix = <T extends readonly number[]>(a: T, b: T): T =>
    a.map((v, i) => lerp(v, b[i]!, k)) as unknown as T;
  return {
    trunk: mix(p.trunk, q.trunk),
    breast: mix(p.breast, q.breast),
    neck: mix(p.neck, q.neck),
    head: mix(p.head, q.head),
    eye: mix(p.eye, q.eye),
    beak: mix(p.beak, q.beak),
    wing: mix(p.wing, q.wing),
    leg: p.leg.map((v, i) => mix(v, q.leg[i]!)) as unknown as Pose["leg"],
    toes: mix(p.toes, q.toes),
    tail: mix(p.tail, q.tail),
  };
}

/** The embryo's pose at `t`, its yolk at `yolk` while free. */
function poseOf(t: number): Pose {
  const len = embryoLength(t);
  const free = freeYolkOf(t);
  const at: Vec = [free.at[0] + 0.02, free.at[1] + free.r + 0.21 * len];
  return poseBetween(freePose(t, at, len), TUCKED, tuckOf(t));
}

/** The points along a neck's middle, from the body to the head. */
function neckLine([x0, y0, x1, y1, x2, y2, x3, y3]: Neck, n = 16): Vec[] {
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const [u, v] = [i / n, 1 - i / n];
    const [a, b, c, d] = [v * v * v, 3 * u * v * v, 3 * u * u * v, u * u * u];
    return [
      a * x0 + b * x1 + c * x2 + d * x3,
      a * y0 + b * y1 + c * y2 + d * y3,
    ];
  });
}

/** How many points round each end of a neck. */
const NECK_CAP = 7;

/**
 * A neck's outline: along one side of its middle from the body, round the
 * head end, back along the other, and round the body end.
 */
function neckOf(neck: Neck): Vec[] {
  const w = neck[8];
  const line = neckLine(neck);
  const along = (i: number): Vec => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  };
  const side = (s: number): Vec[] =>
    line.map((p, i): Vec => {
      const [dx, dy] = along(i);
      return [p[0] - s * w * dy, p[1] + s * w * dx];
    });
  const cap = (i: number, from: number): Vec[] => {
    const [dx, dy] = along(i);
    const p = line[i]!;
    return Array.from({ length: NECK_CAP }, (_, k): Vec => {
      const f = from + (Math.PI * (k + 1)) / (NECK_CAP + 1);
      const [c, s] = [libm.cos(f), libm.sin(f)];
      return [p[0] + w * (c * -dy + s * dx), p[1] + w * (c * dx + s * dy)];
    });
  };
  return [
    ...side(1),
    ...cap(line.length - 1, 0),
    ...side(-1).reverse(),
    ...cap(0, Math.PI),
  ];
}

/** An oval's outline, `n` points round. */
function ovalOf([x, y, a, b, turn]: Oval, n = 48): Vec[] {
  const w = (turn * Math.PI) / 180;
  const [c, s] = [libm.cos(w), libm.sin(w)];
  return Array.from({ length: n }, (_, i): Vec => {
    const u = (2 * Math.PI * i) / n;
    const [px, py] = [a * libm.cos(u), b * libm.sin(u)];
    return [x + px * c - py * s, y + px * s + py * c];
  });
}

/** Whether `p` lies in an oval, and by how much: below 1 inside. */
function inOval([x, y, a, b, turn]: Oval, p: Vec): number {
  const w = (-turn * Math.PI) / 180;
  const [dx, dy] = [p[0] - x, p[1] - y];
  const [u, v] = [
    dx * libm.cos(w) - dy * libm.sin(w),
    dx * libm.sin(w) + dy * libm.cos(w),
  ];
  return Math.hypot(u / a, v / b);
}

/**
 * A soft outline pressed inside the egg: each point beyond the membrane,
 * less `gap`, is brought in along its ray from the middle, and none goes
 * past the air cell's wall, so the body curves as the shell does.
 */
function pressIn(pts: readonly Vec[], edge: number, gap: number): Vec[] {
  const rim = outline(MEMBRANE).map(([x, y]): Vec => {
    const d = Math.hypot(x, y);
    return [x * (1 - gap / d), y * (1 - gap / d)];
  });
  return pts.map((p): Vec => {
    let s = 1;
    for (let i = 0; i < rim.length; i++) {
      const a = rim[i]!;
      const b = rim[(i + 1) % rim.length]!;
      // Where the ray from the middle through p meets this edge.
      const den = p[0] * (b[1] - a[1]) - p[1] * (b[0] - a[0]);
      if (Math.abs(den) < 1e-12) {
        continue;
      }
      const k = (a[0] * (b[1] - a[1]) - a[1] * (b[0] - a[0])) / den;
      const u =
        Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1])
          ? (k * p[0] - a[0]) / (b[0] - a[0])
          : (k * p[1] - a[1]) / (b[1] - a[1]);
      if (k > 0 && u >= 0 && u <= 1) {
        s = Math.min(s, k);
      }
    }
    return [Math.min(p[0] * s, edge - gap), p[1] * s];
  });
}

/**
 * A wing folded at the side, from the shoulder at one end of its oval to
 * the feather tips at the other, its lower edge in three tips.
 */
function wingOf([x, y, a, b, turn]: Oval): Vec[] {
  const w = (turn * Math.PI) / 180;
  const [c, s] = [libm.cos(w), libm.sin(w)];
  const top = Array.from({ length: 17 }, (_, i): Vec => {
    const u = i / 16;
    return [-a + 2 * a * u, b * 1.1 * libm.sin(Math.PI * u) * (1 - 0.25 * u)];
  });
  const low = Array.from({ length: 25 }, (_, i): Vec => {
    const u = 1 - i / 24;
    const tips = 0.16 * b * Math.abs(libm.sin(3 * Math.PI * u)) * u;
    return [
      -a + 2 * a * u,
      -b * 0.9 * libm.sin(Math.PI * libm.pow(u, 0.8)) + tips,
    ];
  }).slice(1, -1);
  return [...top, ...low].map(([px, py]): Vec => [
    x + px * c - py * s,
    y + px * s + py * c,
  ]);
}

/**
 * A limb's outline from `a` to `b`, `ra` thick at one end and `rb` at the
 * other, its sides straight and tangent to both round ends: the thigh,
 * thick at the hip and as thin as the shank at the knee, so the one runs
 * into the other.
 */
function limbOf(a: Vec, ra: number, b: Vec, rb: number): Vec[] {
  const d = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), 1e-6);
  const th = libm.atan2(b[1] - a[1], b[0] - a[0]);
  const f = Math.PI / 2 - libm.asin(clamp((ra - rb) / d, -0.99, 0.99));
  const arc = (c: Vec, r: number, from: number, to: number): Vec[] =>
    Array.from({ length: 13 }, (_, i): Vec => {
      const w = lerp(from, to, i / 12);
      return [c[0] + r * libm.cos(w), c[1] + r * libm.sin(w)];
    });
  return [
    ...arc(a, ra, th + f, th + 2 * Math.PI - f),
    ...arc(b, rb, th - f, th + f),
  ];
}

/**
 * Short strokes of down along part of an outline, from `from` to `to` of
 * its length, each slanting in from the edge and back, toward the outline's
 * start; `inward` is 1 for an outline drawn counterclockwise, -1 for one
 * drawn clockwise.
 */
function downOn(
  outline: readonly Vec[],
  from: number,
  to: number,
  every: number,
  long: number,
  inward: number,
): Vec[][] {
  const n = outline.length;
  const out: Vec[][] = [];
  const steps = Math.max(1, Math.round(((to - from) * n) / every));
  for (let k = 0; k <= steps; k++) {
    const i = Math.round(lerp(from, to, k / steps) * n) % n;
    const p = outline[i]!;
    const a = outline[(i + n - 1) % n]!;
    const b = outline[(i + 1) % n]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [dx, dy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
    const [nx, ny] = [-dy * inward, dx * inward];
    const l = long * (k % 2 === 0 ? 1 : 0.65);
    out.push([
      [p[0] + 0.004 * nx, p[1] + 0.004 * ny],
      [p[0] + l * (0.85 * nx - 0.5 * dx), p[1] + l * (0.85 * ny - 0.5 * dy)],
    ]);
  }
  return out;
}

/** The signed area of an outline: above 0 when drawn counterclockwise. */
function turnOf(o: readonly Vec[]): number {
  return o.reduce((s, p, i) => {
    const q = o[(i + 1) % o.length]!;
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0);
}

/**
 * The embryo on its left side: on the yolk at first, all head and eye;
 * then grown, a chick in down from the tenth day, coming into the
 * hatching position from the eleventh, tucked and filling the egg by the
 * eighteenth. Tucked, its parts are drawn apart where they lie over each
 * other, the back, the neck, the breast, the thigh and the wing, and its
 * down in short strokes along their edges.
 */
function drawEmbryo(t: number, young: BirdYoung): Element {
  const pose = poseOf(t);
  const tuck = tuckOf(t);
  const len = embryoLength(t);
  // Bare and pink, then downy from the tenth day (Auburn's Extension).
  const downy = smoothstep(clamp((t - DAY(10)) / DAY(6)));
  // The down a little paler than the hatched chick's, so the embryo never
  // reads as the yolk at its belly (judged).
  const coat = mix(INSIDE.embryo, mix(young.down, "#ffffff", 0.4), downy);
  const shade = mix(coat, "#000000", 0.1);
  // The head and neck a little lighter, so the face reads on the body.
  const face = mix(coat, "#ffffff", 0.18);
  // Where one part lies over another, an edge, as the embryo turns.
  const edge = (fill: string) => ({
    stroke: mix(fill, mix(young.down, INSIDE.eye, 0.6), 0.75 * tuck),
    width: 0.006,
    join: "round" as const,
  });
  // The legs bare, darker than the down as they harden.
  const legColor = mix(
    mix(INSIDE.embryo, INSIDE.beak, lerp(0.4, 0.8, downy)),
    "#8a5a1a",
    0.4 * tuck,
  );
  const beakShows = smoothstep(clamp((t - DAY(5)) / DAY(2)));
  const [hx, hy, hr] = pose.head;
  const [ex, ey, er] = pose.eye;
  // The eyelids close over the eye from the eleventh day (Auburn).
  const lids = smoothstep(clamp((t - DAY(10)) / DAY(2)));
  // Pressed to the membranes, and to the air cell's wall where it stands
  // at the last, so the body never gives up room it has filled.
  const pressed = (pts: readonly Vec[]): Vec[] =>
    pressIn(pts, EGG.along * MEMBRANE - airOf(1), 0.01 * tuck + 1e-4);
  const trunk = pressed(ovalOf(pose.trunk, 64));
  const [hip, knee, ankle, foot] = pose.leg;
  const [toeTurn, toeLen] = pose.toes;
  const toes: Vec[][] = [-28, 0, 28, 180].map((d) => {
    const w = ((toeTurn + d) * Math.PI) / 180;
    const len = d === 180 ? 0.45 * toeLen : toeLen;
    return [foot, [foot[0] + len * libm.cos(w), foot[1] + len * libm.sin(w)]];
  });
  const thigh = limbOf(hip, 0.1 * len, knee, 0.015 * len);
  const neck = pressed(neckOf(pose.neck));
  const breast = ovalOf(pose.breast);
  // Short strokes of down along an edge, drawn over the part they are on
  // and under whatever lies over it.
  const fluff = downy * tuck;
  const side = (o: readonly Vec[]): number => (turnOf(o) > 0 ? 1 : -1);
  const down = (key: string, strokes: Vec[][]): Element[] =>
    fluff > 0.01
      ? [
          path(
            strokes.flatMap((s) => P.polyline(s)),
            {
              key,
              color: mix(coat, mix(young.down, INSIDE.eye, 0.6), 0.6),
              width: 0.004,
              cap: "round",
              fill: null,
              opacity: fluff,
            },
          ),
        ]
      : [];
  const parts: Element[] = [
    path(P.smooth(trunk, true), { key: "trunk", fill: coat, ...edge(coat) }),
    // Along the back, from the shoulder to the rump.
    ...down("backDown", downOn(trunk, 0.2, 0.55, 2, 0.022, side(trunk))),
  ];
  const [tx, ty, heading, tl] = pose.tail;
  if (tl > 1e-3) {
    // The tail, a short tuft of down standing at the rump on the body's
    // edge, pointing along it and pressed to the membrane.
    const n = trunk.length;
    const i = trunk.reduce(
      (best, p, k) =>
        Math.hypot(p[0] - tx, p[1] - ty) <
        Math.hypot(trunk[best]![0] - tx, trunk[best]![1] - ty)
          ? k
          : best,
      0,
    );
    const [a, b] = [trunk[(i + n - 1) % n]!, trunk[(i + 1) % n]!];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = (heading * Math.PI) / 180;
    const way = (b[0] - a[0]) * libm.cos(w) + (b[1] - a[1]) * libm.sin(w);
    const along: Vec = [
      (Math.sign(way) * (b[0] - a[0])) / d,
      (Math.sign(way) * (b[1] - a[1])) / d,
    ];
    const base = trunk[i]!;
    const probe: Vec = [base[0] - 0.01 * along[1], base[1] + 0.01 * along[0]];
    const out = insidePolygon(trunk, probe) ? -1 : 1;
    const at = (u: number, v: number): Vec => [
      base[0] + tl * (u * along[0] - out * v * along[1]),
      base[1] + tl * (u * along[1] + out * v * along[0]),
    ];
    parts.push(
      path(
        P.smooth(
          pressed([
            at(-0.3, -0.4),
            at(0.4, -0.3),
            at(1, 0.1),
            at(0.55, 0.3),
            at(0, 0.35),
          ]),
          true,
        ),
        { key: "tail", fill: shade, ...edge(shade) },
      ),
    );
  }
  parts.push(
    path(P.smooth(breast, true), {
      key: "breast",
      fill: mix(coat, face, tuck),
      ...edge(coat),
    }),
  );
  if (toeLen > 1e-3) {
    parts.push(
      group({ key: "leg" }, [
        path(P.polyline([knee, ankle, foot]), {
          key: "shank",
          color: legColor,
          width: 0.03 * len,
          cap: "round",
          join: "round",
          fill: null,
        }),
        path(
          toes.flatMap((p) => P.polyline(p)),
          {
            key: "toes",
            color: legColor,
            width: 0.016 * len,
            cap: "round",
            fill: null,
          },
        ),
        // The thigh, feathered, from the hip, narrowing into the shank at
        // the knee.
        path(P.smooth(thigh, true), {
          key: "thigh",
          fill: shade,
          ...edge(shade),
        }),
      ]),
      // At the back of the thigh.
      ...down("thighDown", downOn(thigh, 0.15, 0.45, 2, 0.018, side(thigh))),
    );
  }
  const rim = neck.slice(0, -(NECK_CAP + 8));
  const out = rim.findIndex((p) => !insidePolygon(trunk, p));
  const nape =
    out > 0
      ? [leaving(trunk, rim[out - 1]!, rim[out]!), ...rim.slice(out)]
      : rim;
  parts.push(
    path(P.smooth(neck, true), {
      key: "neck",
      fill: mix(face, coat, tuck),
      stroke: null,
    }),
    // Its edge from where it rises out of the back, so the back's line runs
    // on into it unbroken, round the head end and back along its
    // underside: none where it grows out of the body.
    path(P.smooth(nape, false), {
      key: "neckEdge",
      fill: null,
      ...edge(coat),
      cap: "round",
    }),
    // On its outer side, under the head and the wing.
    ...down("neckDown", downOn(neck, 0.05, 0.45, 2, 0.016, side(neck))),
    circle(hr, {
      key: "head",
      at: [hx, hy],
      fill: face,
      ...edge(face),
    }),
    circle(er, {
      key: "eye",
      at: [ex, ey],
      fill: mix(INSIDE.eye, shade, 0.75 * lids),
      stroke: null,
    }),
  );
  if (lids > 0) {
    parts.push(
      path(
        P.polyline(
          Array.from({ length: 9 }, (_, i): Vec => {
            // Where the lids meet, across the eye, a little bowed.
            const u = Math.PI * (1.1 + (0.8 * i) / 8);
            return [ex + 0.9 * er * libm.cos(u), ey + 0.3 * er * libm.sin(u)];
          }),
        ),
        {
          key: "lid",
          color: mix(coat, INSIDE.eye, 0.5),
          width: 0.25 * er,
          cap: "round",
          fill: null,
          opacity: lids,
        },
      ),
    );
  }
  if (beakShows > 0) {
    const [bx, by, heading, len] = pose.beak;
    const w = (heading * Math.PI) / 180;
    const along: Vec = [libm.cos(w), libm.sin(w)];
    const across: Vec = [-along[1], along[0]];
    const at = (u: number, v: number): Vec => [
      bx + len * (u * along[0] + v * across[0]),
      by + len * (u * along[1] + v * across[1]),
    ];
    // The upper bill curved over the lower, an egg tooth at its tip from
    // the tenth day (Auburn).
    parts.push(
      polygon(
        [
          at(-0.1, 0.42),
          at(0.55, 0.3),
          at(1, 0.02),
          at(0.5, -0.02),
          at(-0.1, -0.05),
        ],
        {
          key: "beak",
          fill: INSIDE.beak,
          stroke: null,
          opacity: beakShows,
        },
      ),
      polygon(
        [at(-0.1, -0.05), at(0.5, -0.02), at(0.85, -0.08), at(-0.1, -0.4)],
        {
          key: "lowerBeak",
          fill: mix(INSIDE.beak, "#000000", 0.12),
          stroke: null,
          opacity: beakShows,
        },
      ),
    );
    const tooth = smoothstep(clamp((t - DAY(9.5)) / DAY(1)));
    if (tooth > 0) {
      parts.push(
        circle(0.1 * len, {
          key: "eggTooth",
          at: at(0.88, 0.07),
          fill: "#fffaf0",
          stroke: null,
          opacity: tooth,
        }),
      );
    }
  }
  if (pose.wing[2] > 1e-3) {
    parts.push(
      path(P.smooth(wingOf(pose.wing), true), {
        key: "wing",
        fill: shade,
        ...edge(shade),
      }),
    );
  }
  return group({ key: "embryo" }, parts);
}

/** How far the embryo has grown into its last shape, 0 to 1. */
const grownOf = (t: number): number =>
  smoothstep(clamp((t - DAY(2)) / DAY(17)));

/**
 * Where each part's anchor is, in the egg's frame, each on what it
 * names where it shows: the shell on its ring at the top, the membrane
 * where the inner one parts from the shell and crosses the air cell's
 * wall, the air cell in its middle, the chalazae halfway along the one
 * toward the pointed end, the germinal disc on the yolk's top; the yolk,
 * low on it, and its vessels at their lowest, where the embryo on top
 * does not cover them; the white where it is most open, clear of the
 * yolk and the embryo; the embryo on its trunk.
 */
export function eggPlaces(t: number): Record<string, Vec> {
  const yolk = yolkOf(t);
  const air = airOf(t);
  const edge = EGG.along * MEMBRANE - air;
  const len = embryoLength(t);
  const [cx, cy] = yolk.at;
  const out: Record<string, Vec> = {
    shell: [0, EGG.across * (1 + SHELL) * 0.5],
    membrane: airWall(edge).bow[1]!,
    airCell: [(edge + EGG.along * MEMBRANE) * 0.5, 0],
  };
  // What the white must keep clear of: the yolk, and each of the
  // embryo's shapes, as ovals.
  const clearOf: Oval[] = [];
  if (yolk.r > 0) {
    clearOf.push([yolk.at[0], yolk.at[1], yolk.r, yolk.r, 0]);
    const sac = yolkShape(yolk);
    const vessels = inside(vesselsOf(t, yolk), sac).flat();
    // On the yolk where it is farthest from a vessel, low on it.
    out.yolk = Array.from({ length: 9 * 9 }, (_, i): Vec => [
      cx + yolk.r * 0.7 * ((i % 9) / 4 - 1),
      cy + yolk.r * 0.7 * (Math.floor(i / 9) / 4 - 1),
    ])
      .filter(
        (p) =>
          Math.hypot(p[0] - cx, p[1] - cy) < yolk.r * 0.75 &&
          insidePolygon(sac, p),
      )
      .map((p): [Vec, number] => [
        p,
        Math.min(
          yolk.r,
          ...vessels.map(([x, y]) => Math.hypot(p[0] - x, p[1] - y)),
        ) -
          0.05 * (p[1] - cy),
      ])
      .reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    if (t < DAY(2.5)) {
      out.germinalDisc = [cx, cy + yolk.r * 0.96];
    }
    if (t < DAY(5)) {
      out.chalazae = chalazaeOf(yolk, edge)[0]![12]!;
    }
    const web = vessels.filter(
      ([x, y]) => Math.hypot(x - cx, y - cy) < yolk.r * 0.9,
    );
    if (web.length > 0) {
      out.vessels = web.reduce((a, p) =>
        p[1] - 0.3 * p[0] < a[1] - 0.3 * a[0] ? p : a,
      );
    }
  }
  if (len > 0) {
    const pose = poseOf(t);
    const [tx, ty, , tb] = pose.trunk;
    // On its back, above the wing and the yolk at its belly.
    out.embryo = [tx - 0.3 * pose.trunk[2], ty + 0.7 * tb];
    const [hip, knee, ankle, foot] = pose.leg;
    const span = (a: Vec, b: Vec, w: number): Oval => [
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + w,
      w,
      (libm.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
    ];
    const neck = neckLine(pose.neck, 4);
    clearOf.push(
      pose.trunk,
      ...neck.slice(1).map((p, i) => span(neck[i]!, p, pose.neck[8])),
      [pose.head[0], pose.head[1], pose.head[2], pose.head[2], 0],
      pose.wing,
      span(hip, knee, 0.03),
      span(knee, ankle, 0.03),
      span(ankle, foot, 0.03),
    );
  }
  const to = whiteTo(t);
  if (whiteShows(t)) {
    let best: Vec = [-0.3, 0.08];
    let room = -Infinity;
    const rim = eggArc(0, 2 * Math.PI, 192)
      .slice(0, -1)
      .map(([x, y]): Vec => [x * MEMBRANE, y * MEMBRANE]);
    for (let i = 0; i <= 40; i++) {
      for (let k = 0; k <= 30; k++) {
        const p: Vec = [
          lerp(-EGG.along, Math.min(to, edge), i / 40),
          lerp(-EGG.across, EGG.across, k / 30),
        ];
        const wall = Math.min(
          ...rim.map(([x, y]) => Math.hypot(p[0] - x, p[1] - y)),
        );
        const r = Math.min(
          insidePolygon(rim, p) ? wall : -wall,
          to - p[0],
          edge - 0.012 - p[0],
          ...clearOf.map((o) => (inOval(o, p) - 1) * Math.min(o[2], o[3])),
        );
        if (r > room) {
          [best, room] = [p, r];
        }
      }
    }
    out.white = best;
  }
  return out;
}

/** The parts of an egg cut open. */
export const EGG_INSIDE = [
  "yolk",
  "white",
  "airCell",
  "chalazae",
  "membrane",
  "germinalDisc",
  "embryo",
  "vessels",
] as const;

/** When each part that comes or goes shows: from, and until. */
const SHOWS: readonly (readonly [string, number, number, string])[] = [
  [
    "germinalDisc",
    0,
    DAY(2.5),
    "the embryo grows from it, so after the second day it is the embryo",
  ],
  [
    "chalazae",
    0,
    DAY(5),
    "they hold the yolk in the white, and are lost as the embryo grows, by the fifth day",
  ],
  ["embryo", DAY(2), 2, "it shows from the second day on the yolk"],
  [
    "white",
    0,
    WHITE_UNTIL,
    "the embryo takes it in, and what is left from the fifteenth day lies under the embryo, nearly all gone by the sixteenth",
  ],
  [
    "vessels",
    DAY(2),
    DAY(20),
    "they spread over the yolk from the second day, and go into the body with it",
  ],
  [
    "yolk",
    0,
    DAY(20),
    "it is drawn into the chick's body by the twentieth day",
  ],
];

/** What is not drawn at `t`, and when it is. */
export function eggUnseen(t: number): Record<string, string> {
  const days = (x: number): string => `${Math.round(x * 21 * 10) / 10}`;
  return Object.fromEntries(
    SHOWS.filter(([, from, to]) => t < from || t >= to).map(
      ([k, from, to, why]) => [
        k,
        `at "incubation" ${Math.round(t * 1000) / 1000} the ${k} is not drawn: ${why}; it shows from "incubation" ${Math.round(from * 1000) / 1000}${to <= 1 ? ` until ${Math.round(to * 1000) / 1000}` : ""}, day ${days(from)}${to <= 1 ? ` to ${days(to)}` : " on"} of 21`,
      ],
    ),
  );
}

/** Where the cut egg lies, as avian-hatch.ts lays the whole one. */
function eggPlace(ground: number): { readonly at: Vec; readonly tilt: number } {
  return { at: [0, ground + EGG.across * 1.04], tilt: 14 };
}

/** The egg cut open, placed where the whole egg lies. */
export function drawEggCut(
  t: number,
  young: BirdYoung,
  ground: number,
): Element[] {
  const { at, tilt } = eggPlace(ground);
  return [
    group({ key: "eggGroup", at, rotate: tilt }, drawEggInside(t, young)),
  ];
}

/** The anchors of the egg cut open, placed as drawEggCut places it. */
export function eggCutPlaces(t: number, ground: number): Record<string, Vec> {
  const { at, tilt } = eggPlace(ground);
  const a = (tilt * Math.PI) / 180;
  const [c, sn] = [libm.cos(a), libm.sin(a)];
  return Object.fromEntries(
    Object.entries(eggPlaces(t)).map(([k, [x, y]]) => [
      k,
      [at[0] + c * x - sn * y, at[1] + sn * x + c * y] as Vec,
    ]),
  );
}

/** The box the egg cut open takes, placed as drawEggCut places it. */
export function eggCutBox(
  ground: number,
): readonly [number, number, number, number] {
  const { at, tilt } = eggPlace(ground);
  const a = (tilt * Math.PI) / 180;
  const [c, sn] = [libm.cos(a), libm.sin(a)];
  const pts = eggArc(0, 2 * Math.PI, 96).map(([x, y]): Vec => [
    at[0] + c * x - sn * y,
    at[1] + sn * x + c * y,
  ]);
  const pad = 0.02;
  return [
    Math.min(...pts.map((p) => p[0])) - pad,
    Math.min(...pts.map((p) => p[1])) - pad,
    Math.max(...pts.map((p) => p[0])) + pad,
    Math.max(...pts.map((p) => p[1])) + pad,
  ];
}
