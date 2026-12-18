/**
 * A jellyfish before it is a medusa: the egg, the larva that swims off
 * from it, the polyp the larva settles down as, the stack of young the
 * polyp divides into, and one of those let go (notebooks/assets.md,
 * "Jellyfish: the sting and the life"). Cnidarian draws them at its
 * "stage" from what its build says of its "young", and the medusa after
 * them.
 *
 * All are round about an upright axis, as the medusa is, and looked at
 * from a little above it, the freed young from higher, where its star
 * shows. Each stage is drawn at one size; none is to scale.
 */

import { toned } from "./anatomy.ts";
import type { Element, Opts } from "./draw.ts";
import { circle, ellipse, group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { ccw, ribbonPath } from "./strand.ts";

export const JELLY_STAGES = [
  "egg",
  "larva",
  "polyp",
  "strobila",
  "ephyra",
  "adult",
] as const;
export type JellyStage = (typeof JELLY_STAGES)[number];

/** What a jellyfish's young are: what its build's "young" says. */
export interface JellyYoung {
  /** How many tentacles its polyp has. */
  readonly tentacles: number;
  /** How many young the stack is drawn with. */
  readonly discs: number;
  readonly eggColor: string;
  readonly larvaColor: string;
  readonly polypColor: string;
  readonly ephyraColor: string;
}

/** Where the young are drawn: a floor, the middle of it, and how tall. */
export interface JellyRoom {
  readonly floor: number;
  readonly middle: number;
  readonly size: number;
}

/** How wide a room is over its height, at the least: three eggs' row. */
export const ROOM_WIDE = 1.68;

const DEG = Math.PI / 180;
const ROCK = "#8d8579";

/** A camera `up` degrees above level: a point round the axis, on the page. */
type Seen = (r: number, a: number, z: number) => Vec;
const from = (up: number): Seen => {
  const [c, s] = [libm.cos(up * DEG), libm.sin(up * DEG)];
  return (r, a, z) => [
    r * libm.cos(a * DEG),
    z * c + r * libm.sin(a * DEG) * s,
  ];
};

const fill = (d: P.Path, key: string, color: string): Element =>
  path(d, { key, fill: color, stroke: null });

const stroke = (
  pts: readonly Vec[],
  key: string,
  color: string,
  width: number,
  shut = false,
  more: Opts = {},
): Element =>
  path(P.smooth(pts, shut), {
    key,
    fill: null,
    stroke: color,
    width,
    cap: "round",
    join: "round",
    ...more,
  });

const smoothed = (pts: readonly Vec[]): P.Path => P.smooth(ccw(pts), true);

/** Three eggs: one whole, one parted in two, one in many cells. */
function drawEggs(y: JellyYoung, h: number): Element[] {
  const r = 0.27 * h;
  const c = y.eggColor;
  const egg = (key: string, at: Vec, inside: readonly Element[]): Element =>
    group({ key, at }, [
      circle(r, { key: "coat", fill: toned(c, 0.1), stroke: null }),
      ...inside,
    ]);
  const cells: Element[] = [];
  for (let i = 0; i < 12; i++) {
    const ring = i < 4 ? 0.22 : 0.62;
    const a = (i < 4 ? 90 * i + 45 : 45 * (i - 4)) * DEG;
    cells.push(
      circle(0.235 * r, {
        key: `cell${i + 1}`,
        at: [ring * r * libm.cos(a), ring * r * libm.sin(a)],
        fill: toned(c, i % 2 === 0 ? -0.04 : -0.1),
        stroke: null,
      }),
    );
  }
  return [
    group({ key: "egg", at: [0, 0.5 * h] }, [
      egg(
        "whole",
        [-2.25 * r, 0],
        [
          circle(0.8 * r, { key: "yolk", fill: c, stroke: null }),
          circle(0.24 * r, {
            key: "nucleus",
            fill: toned(c, -0.22),
            stroke: null,
          }),
        ],
      ),
      egg(
        "two",
        [0, 0],
        [
          ...[-1, 1].map((k) =>
            ellipse(0.39 * r, 0.7 * r, {
              key: k < 0 ? "left" : "right",
              at: [k * 0.41 * r, 0],
              fill: k < 0 ? c : toned(c, -0.05),
              stroke: null,
            }),
          ),
          ...[-1, 1].map((k) =>
            circle(0.17 * r, {
              key: k < 0 ? "nucleusLeft" : "nucleusRight",
              at: [k * 0.41 * r, 0],
              fill: toned(c, -0.22),
              stroke: null,
            }),
          ),
        ],
      ),
      egg("many", [2.25 * r, 0], cells),
    ]),
  ];
}

/** The larva, a planula: two skins and no mouth, rowed by its cilia. */
function drawLarva(y: JellyYoung, h: number): Element[] {
  const c = y.larvaColor;
  const [L, R] = [0.62 * h, 0.27 * h];
  // Broad in front, where it swims to; narrow behind.
  const rim = (k: number, a: number): Vec => {
    const [x, up] = [libm.cos(a * DEG), libm.sin(a * DEG)];
    return [k * L * x, k * R * up * (1 + 0.22 * x)];
  };
  const loop = (k: number): Vec[] =>
    Array.from({ length: 36 }, (_, i) => rim(k, 10 * i));
  const hairs = Array.from({ length: 120 }, (_, i): Vec[] => {
    const a = 3 * i;
    const [p, q] = [rim(1, a), rim(1.02, a)];
    const n = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const long = 0.05 * h;
    // All swept back, as they row it forward.
    return [
      p,
      [
        p[0] + (long * (q[0] - p[0])) / n - 0.028 * h,
        p[1] + (long * (q[1] - p[1])) / n,
      ],
    ];
  });
  return [
    group({ key: "planula", at: [0, 0.5 * h] }, [
      path(
        hairs.flatMap((t) => P.polyline(t)),
        {
          key: "cilia",
          fill: null,
          stroke: toned(c, -0.08),
          width: 0.008 * h,
          cap: "round",
        },
      ),
      fill(smoothed(loop(1)), "outerSkin", c),
      fill(smoothed(loop(0.76)), "seam", toned(c, -0.2)),
      fill(smoothed(loop(0.72)), "innerSkin", toned(c, 0.1)),
    ]),
  ];
}

/** The stone a polyp stands on, its top at the origin. */
function stone(h: number): Element {
  return group({ key: "stone" }, [
    fill(
      smoothed([
        [-0.62 * h, -0.03 * h],
        [-0.4 * h, 0.035 * h],
        [0, 0.05 * h],
        [0.42 * h, 0.03 * h],
        [0.63 * h, -0.04 * h],
        [0.5 * h, -0.1 * h],
        [0, -0.12 * h],
        [-0.5 * h, -0.1 * h],
      ]),
      "rock",
      ROCK,
    ),
    fill(
      smoothed([
        [-0.5 * h, -0.02 * h],
        [-0.3 * h, 0.028 * h],
        [0, 0.04 * h],
        [0.34 * h, 0.022 * h],
        [0.5 * h, -0.02 * h],
        [0, -0.012 * h],
      ]),
      "top",
      toned(ROCK, 0.09),
    ),
  ]);
}

/** A body of revolution's side, by its radius at each height. */
function wall(
  see: Seen,
  profile: readonly (readonly [number, number])[],
): Vec[] {
  return [
    ...profile.map(([r, z]) => see(r, 0, z)),
    ...profile.toReversed().map(([r, z]) => see(r, 180, z)),
  ];
}

/** A polyp, a scyphistoma: a cup on a stalk, a ring of tentacles, a mouth. */
function drawPolyp(y: JellyYoung, h: number): Element[] {
  const c = y.polypColor;
  const see = from(24);
  const [rim, top] = [0.2 * h, 0.6 * h];
  const body = wall(see, [
    [0.1 * h, 0.01 * h],
    [0.06 * h, 0.06 * h],
    [0.055 * h, 0.18 * h],
    [0.085 * h, 0.3 * h],
    [0.155 * h, 0.43 * h],
    [0.195 * h, 0.54 * h],
    [rim, top],
  ]);
  const arm = (i: number): Element => {
    const a = (360 * (i + 0.35)) / y.tentacles;
    const long = (i % 2 === 0 ? 0.5 : 0.42) * h;
    const pts = Array.from({ length: 13 }, (_, k): Vec => {
      const u = k / 12;
      // Up and out from the rim, then over.
      return see(
        rim * 0.97 + long * (0.78 * u + 0.1 * u * u),
        a + 5 * libm.sin(3.6 * u + i),
        top + long * (0.72 * u - 0.5 * u * u),
      );
    });
    return fill(
      ribbonPath(pts, (k) => 0.0165 * h * lerp(1, 0.42, k / 12), 0.003),
      `t${i + 1}`,
      toned(c, libm.sin(a * DEG) > 0 ? -0.09 : 0.02),
    );
  };
  const all = Array.from({ length: y.tentacles }, (_, i) => i);
  const far = (i: number): boolean =>
    libm.sin(((360 * (i + 0.35)) / y.tentacles) * DEG) > 0;
  const ring = (r: number, z: number): P.Path => {
    const [x, at] = see(r, 0, z);
    return P.ellipse(0, at, x, see(r, 90, 0)[1]);
  };
  // The mouth stands up in the middle, its lip in four lobes.
  const lip = Array.from({ length: 24 }, (_, i) =>
    see(
      0.075 * h * (1 + 0.28 * libm.cos(4 * 15 * i * DEG)),
      15 * i + 45,
      top + 0.07 * h,
    ),
  );
  const tube = wall(see, [
    [0.05 * h, top],
    [0.055 * h, top + 0.04 * h],
    [0.07 * h, top + 0.07 * h],
  ]);
  return [
    stone(h),
    group({ key: "polyp" }, [
      group({ key: "tentaclesFar" }, all.filter(far).map(arm)),
      group({ key: "column" }, [
        fill(smoothed(body), "wall", c),
        stroke(
          [
            see(0.05 * h, -118, 0.16 * h),
            see(0.1 * h, -118, 0.36 * h),
            see(0.17 * h, -118, 0.53 * h),
          ],
          "light",
          toned(c, 0.1),
          0.035 * h,
        ),
      ]),
      fill(ring(rim, top), "rim", toned(c, 0.1)),
      fill(ring(rim * 0.86, top), "disc", toned(c, -0.06)),
      group({ key: "mouth" }, [
        fill(smoothed(tube), "tube", toned(c, 0.06)),
        fill(smoothed(lip), "lip", toned(c, 0.14)),
        fill(ring(0.035 * h, top + 0.072 * h), "opening", toned(c, -0.28)),
      ]),
      group({ key: "tentacles" }, all.filter((i) => !far(i)).map(arm)),
    ]),
  ];
}

/** Eight arms, each parted in two lappets: how far out the edge is at `a`. */
function starAt(a: number, deep: number): number {
  const t = ((((a + 22.5) % 45) + 45) % 45) - 22.5;
  const gap = smoothstep((Math.abs(t) - 12) / 8);
  const cleft = 1 - smoothstep(Math.abs(t) / 5);
  return 1 - deep * gap - 0.3 * deep * cleft;
}

/** The stack, a strobila: a polyp parted into discs, the oldest on top. */
function drawStack(y: JellyYoung, h: number): Element[] {
  const c = y.ephyraColor;
  const see = from(24);
  const n = y.discs;
  const [low, high] = [0.2 * h, 0.79 * h];
  const discs = Array.from({ length: n }, (_, i): Element => {
    const t = n === 1 ? 1 : i / (n - 1);
    const z = lerp(low, high, libm.pow(t, 0.92));
    const step = (high - low) / n;
    const r = lerp(0.13, 0.3, libm.pow(t, 0.8)) * h;
    // Shallow scallops below, where they have just begun; arms on top.
    const deep = lerp(0.1, 0.55, t * t);
    const rim = Array.from({ length: 96 }, (_, k): Vec => {
      const a = 3.75 * k;
      const s = starAt(a, deep);
      return see(r * s, a, z + (0.55 + 0.35 * s) * step);
    });
    const neck = 0.42 * r;
    const bowl = wall(see, [
      [neck, z - 0.35 * step],
      [0.62 * r, z],
      [0.9 * r * (1 - 0.5 * deep), z + 0.6 * step],
    ]);
    return group({ key: `disc${i + 1}` }, [
      fill(smoothed(bowl), "bowl", toned(c, lerp(-0.16, -0.1, t))),
      fill(P.polyline(ccw(rim), true), "rim", toned(c, lerp(-0.02, 0.05, t))),
      ...(i === n - 1
        ? [
            fill(
              P.ellipse(
                0,
                see(0, 0, z + 0.66 * step)[1],
                0.36 * r,
                see(0.36 * r, 90, 0)[1],
              ),
              "middle",
              toned(c, -0.1),
            ),
          ]
        : []),
    ]);
  });
  const p = y.polypColor;
  return [
    stone(h),
    group({ key: "strobila" }, [
      group({ key: "stalk" }, [
        fill(
          smoothed(
            wall(see, [
              [0.1 * h, 0.01 * h],
              [0.06 * h, 0.05 * h],
              [0.06 * h, 0.13 * h],
              [0.09 * h, 0.2 * h],
              [0.07 * h, 0.24 * h],
            ]),
          ),
          "wall",
          p,
        ),
      ]),
      group({ key: "discs" }, discs),
    ]),
  ];
}

/**
 * One of the young let go, an ephyra: a disc and eight arms, each parted
 * in two lappets with a sense organ between them. `squeeze` is how far
 * its arms have folded at a beat, 0 to 1.
 */
function drawEphyra(y: JellyYoung, h: number, squeeze: number): Element[] {
  const c = y.ephyraColor;
  const R = 0.62 * h;
  // The disc in the middle is 0.36 of the whole across.
  const hub = 0.36 * R;
  const arm = R - hub;
  const curl = (12 + 92 * squeeze) * DEG;
  // A point a distance out along an arm, which bends down from the hub.
  const reach = (d: number): readonly [number, number] => {
    if (d <= hub) {
      return [d, 0];
    }
    const u = (d - hub) / arm;
    const th = curl * u;
    // An arc that bends steadily: its length is the arm's own.
    return [
      hub + (arm * libm.sin(th)) / curl,
      (-arm * (1 - libm.cos(th))) / curl,
    ];
  };
  const at = (d: number, side: number, a: number): Vec => {
    const [r, z] = reach(d);
    const rad = a * DEG;
    const [x, up] = [
      r * libm.cos(rad) - side * libm.sin(rad),
      r * libm.sin(rad) + side * libm.cos(rad),
    ];
    // Looked at from higher than the rest, where the star shows.
    const [s, k] = [libm.sin(56 * DEG), libm.cos(56 * DEG)];
    return [x, z * k + up * s];
  };
  const arms = Array.from({ length: 8 }, (_, i) => 45 * i + 22.5);
  const w = 0.105 * R;
  const edge = arms.flatMap((a): Vec[] => [
    at(hub * 0.98, -1.22 * w, a),
    at(hub + 0.28 * arm, -0.98 * w, a),
    at(hub + 0.6 * arm, -1.12 * w, a),
    at(hub + 0.86 * arm, -0.92 * w, a),
    at(hub + arm, -0.5 * w, a),
    at(hub + 0.84 * arm, -0.2 * w, a),
    at(hub + 0.66 * arm, 0, a),
    at(hub + 0.84 * arm, 0.2 * w, a),
    at(hub + arm, 0.5 * w, a),
    at(hub + 0.86 * arm, 0.92 * w, a),
    at(hub + 0.6 * arm, 1.12 * w, a),
    at(hub + 0.28 * arm, 0.98 * w, a),
    at(hub * 0.98, 1.22 * w, a),
  ]);
  const round = (k: number): Vec[] =>
    Array.from({ length: 24 }, (_, i) => at(k * hub, 0, 15 * i));
  return [
    group({ key: "ephyra", at: [0, 0.54 * h] }, [
      fill(smoothed(edge), "body", c),
      stroke(edge, "edge", toned(c, -0.16), 0.01 * h, true),
      group(
        { key: "canals" },
        arms.map((a, i) =>
          stroke(
            [at(0.3 * hub, 0, a), at(hub, 0, a), at(hub + 0.5 * arm, 0, a)],
            `canal${i + 1}`,
            toned(c, -0.11),
            0.03 * h,
          ),
        ),
      ),
      fill(smoothed(round(0.72)), "stomach", toned(c, -0.11)),
      // The mouth hangs under it, and shows through.
      group({ key: "mouth" }, [
        fill(
          smoothed(
            Array.from({ length: 24 }, (_, i) =>
              at(0.42 * hub * (1 + 0.42 * libm.cos(60 * i * DEG)), 0, 15 * i),
            ),
          ),
          "lips",
          toned(c, 0.1),
        ),
      ]),
      group(
        { key: "rhopalia" },
        arms.map((a, i) =>
          circle(0.02 * h, {
            key: `sense${i + 1}`,
            at: at(hub + 0.7 * arm, 0, a),
            fill: toned(c, -0.34),
            stroke: null,
          }),
        ),
      ),
    ]),
  ];
}

/** How much of its room's height a stage takes, and how high its stone is. */
const [SHARE, STONE] = [0.88, 0.125];

/** One of the young at a stage, on the floor of its room at [0, 0]. */
export function drawJellyYoung(
  y: JellyYoung,
  h: number,
  stage: Exclude<JellyStage, "adult">,
  squeeze: number,
): Element[] {
  const k = SHARE * h;
  switch (stage) {
    case "egg":
      return drawEggs(y, k);
    case "larva":
      return drawLarva(y, k);
    case "polyp":
      return [group({ key: "standing", at: [0, STONE * k] }, drawPolyp(y, k))];
    case "strobila":
      return [group({ key: "standing", at: [0, STONE * k] }, drawStack(y, k))];
    case "ephyra":
      return drawEphyra(y, k, squeeze);
  }
}

/** Where a stage's parts are, for a label, from the floor of its room. */
export function jellyYoungAnchors(
  h: number,
  stage: JellyStage,
): Record<string, Vec> {
  const k = SHARE * h;
  const see = (r: number, a: number, z: number): Vec => {
    const [x, y] = from(24)(r, a, z);
    return [x, y + STONE * k];
  };
  switch (stage) {
    case "polyp":
      return {
        mouth: see(0, 0, 0.67 * k),
        column: see(0.12 * k, -90, 0.36 * k),
        foot: see(0, 0, 0.01 * k),
      };
    case "strobila":
      return { column: see(0.2 * k, -90, 0.5 * k), foot: see(0, 0, 0.01 * k) };
    case "ephyra":
      return { mouth: [0, 0.54 * k] };
    default:
      return {};
  }
}
