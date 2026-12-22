/**
 * A bird before it is grown (avian.ts; notebooks/assets.md, "Measured by
 * what people ask"): the egg, the chick breaking out of it, and the
 * downy chick of a bird that can stand when it hatches. The chick chips
 * round the egg's blunt end with the tooth on its beak, pushes the end
 * off and climbs out. The egg and the chick are drawn larger beside the
 * grown bird than they are.
 */

import { painted, toned } from "./anatomy.ts";
import type { AvianBuild } from "./avian.ts";
import type { Element } from "./draw.ts";
import { ellipse, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

export const BIRD_STAGES = ["egg", "hatching", "chick", "adult"] as const;

export interface BirdYoung {
  readonly egg: string;
  readonly down: string;
  /** A darker down on the back and crown, as a duckling's. */
  readonly cap?: string;
}

/** The egg's half length and half breadth, and where the chick breaks it. */
export const EGG = { along: 0.42, across: 0.315 } as const;
const BREAK = 0.17;

/** An egg's outline, its blunt end at +x, from angle to angle. */
export function eggArc(a0: number, a1: number, n: number): Vec[] {
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const a = lerp(a0, a1, i / n);
    const c = libm.cos(a);
    return [EGG.along * c, EGG.across * libm.sin(a) * (1 + 0.13 * c)];
  });
}

/** The broken edge across the egg: teeth about a line, from its top down. */
const EDGE: readonly Vec[] = (() => {
  const top = libm.acos(BREAK / EGG.along);
  const h = eggArc(top, top, 1)[0]![1];
  const n = 10;
  return Array.from({ length: n + 1 }, (_, i): Vec => [
    BREAK + (i === 0 || i === n ? 0 : i % 2 === 0 ? -0.026 : 0.03),
    lerp(h, -h, i / n),
  ]);
})();

const TOP = libm.acos(BREAK / EGG.along);

/** The egg's blunt end, and the rest of it. */
const CAP: readonly Vec[] = [...eggArc(-TOP, TOP, 18), ...EDGE.slice(1, -1)];
const SHELL: readonly Vec[] = [
  ...eggArc(TOP, 2 * Math.PI - TOP, 30),
  ...[...EDGE].reverse().slice(1, -1),
];

/** How far through hatching each thing happens, stage 0 to 2. */
const PIP = 0.2;
const CUT = 0.95;

/**
 * The egg with its crack, or the two halves of its shell about the
 * chick, at a stage from 0 to 2. `ground` is where it lies; `chick`,
 * drawn at its size about the ground, is clipped by nothing and comes
 * out in front of the shell's far edge.
 */
export function drawHatching(
  stage: number,
  y: BirdYoung,
  ground: number,
  beak: string,
  chick: readonly Element[],
  outline?: string,
): Element[] {
  const paint = painted(outline);
  const tilt = 14;
  const at: Vec = [0, ground + EGG.across * 1.04];
  const inside = mix(y.egg, "#fffaf0", 0.45);
  const shade = toned(y.egg, -0.12);
  if (stage < 1) {
    const cut = clamp((stage - PIP) / (CUT - PIP));
    const n = EDGE.length - 1;
    const k = cut * n;
    // It chips first at the near side's middle, and works round.
    const crack = EDGE.filter((_, i) => Math.abs(i - n / 2) <= k / 2 + 0.5);
    const pipped = smoothstep((stage - PIP * 0.6) / (PIP * 0.8));
    const rock =
      stage <= 0 ? 0 : 4 * libm.sin(stage * 6 * Math.PI) * (1 - stage);
    const hole: Vec = EDGE[n / 2]!;
    return [
      group({ key: "eggGroup", at, rotate: tilt + rock }, [
        path(P.smooth(eggArc(0, 2 * Math.PI, 36).slice(0, -1), true), {
          key: "egg",
          ...paint(y.egg),
        }),
        ellipse(0.11, 0.05, {
          key: "eggLight",
          at: [0.02, EGG.across * 0.62],
          rotate: 4,
          fill: mix(y.egg, "#ffffff", 0.5),
          stroke: null,
        }),
        ...(cut > 0 && crack.length > 1
          ? [
              path(P.polyline(crack), {
                key: "crack",
                color: mix(y.egg, "#3a2c20", 0.75),
                width: 0.014,
                cap: "round",
                join: "round",
              }),
            ]
          : []),
        ...(pipped > 0
          ? [
              group({ key: "pip", at: hole, scale: pipped }, [
                polygon(
                  [
                    [-0.05, 0.01],
                    [-0.02, 0.05],
                    [0.035, 0.045],
                    [0.055, -0.005],
                    [0.02, -0.05],
                    [-0.03, -0.04],
                  ],
                  { key: "hole", fill: "#3a2c26", stroke: null },
                ),
                polygon(
                  [
                    [-0.02, 0.024],
                    [0.05, 0.004],
                    [-0.015, -0.026],
                  ],
                  { key: "beakInside", fill: beak, stroke: null },
                ),
                ellipse(0.011, 0.009, {
                  key: "eggTooth",
                  at: [0.037, 0.013],
                  fill: "#fffdf6",
                  stroke: null,
                }),
              ]),
            ]
          : []),
      ]),
    ];
  }
  const t = clamp(stage - 1);
  const off = smoothstep(t / 0.35);
  const out = smoothstep((t - 0.15) / 0.65);
  const gone = 1 - smoothstep((t - 0.86) / 0.14);
  const turned = (deg: number, q: Vec): Vec => {
    const a = (deg * Math.PI) / 180;
    return [
      q[0] * libm.cos(a) - q[1] * libm.sin(a),
      q[0] * libm.sin(a) + q[1] * libm.cos(a),
    ];
  };
  // The end tips off over its lower lip and comes to rest on the ground.
  const capAt: Vec = [at[0] + lerp(0, 0.42, off), at[1] + lerp(0, -0.02, off)];
  const back = lerp(0, -0.42, out);
  const shellAt: Vec = [at[0] + back, at[1]];
  const mouth: Vec[] = Array.from({ length: 21 }, (_, i): Vec => {
    const a = (i / 20) * 2 * Math.PI;
    const h = EDGE[0]![1];
    return [BREAK + 0.06 * libm.cos(a), h * 0.97 * libm.sin(a)];
  });
  const s = lerp(0.62, 1, out);
  // Out of the opening, head first, and then up on its feet.
  const lie = lerp(-32, 0, smoothstep((t - 0.4) / 0.5));
  const p = turned(tilt, [BREAK, 0]);
  const seat: Vec = [
    lerp(at[0] + p[0] - 0.12, 0.2, out),
    lerp(ground + 0.12, ground, out),
  ];
  const opacity = gone < 1 ? { opacity: gone } : {};
  return [
    ...(gone > 0
      ? [
          group({ key: "shellInside", at: shellAt, rotate: tilt, ...opacity }, [
            polygon(mouth, {
              key: "lining",
              fill: inside,
              stroke: shade,
              width: 0.01,
            }),
          ]),
        ]
      : []),
    group({ key: "chick", at: seat, rotate: lie, scale: s }, [...chick]),
    ...(gone > 0
      ? [
          group({ key: "shellGroup", at: shellAt, rotate: tilt, ...opacity }, [
            polygon(SHELL, { key: "shell", ...paint(y.egg), join: "round" }),
          ]),
          group(
            {
              key: "capGroup",
              at: capAt,
              rotate: lerp(tilt, tilt - 62, off),
              ...opacity,
            },
            [polygon(CAP, { key: "shellEnd", ...paint(y.egg), join: "round" })],
          ),
        ]
      : []),
  ];
}

/** How large the chick is drawn beside the grown bird. */
export const CHICK_SIZE = 0.56;

/** The downy chick a grown bird's build was. */
export function chickOf(b: AvianBuild, y: BirdYoung): AvianBuild {
  const {
    comb: _c,
    tailUp: _u,
    longNeck: _n,
    retract: _r,
    outline,
    reach: _e,
    ...rest
  } = b;
  return {
    ...rest,
    ...(outline === undefined ? {} : { outline }),
    along: 0.47,
    across: 0.43,
    tilt: 24,
    head: 0.36,
    rise: 0.74,
    bill: b.beak === "flat" ? 0.26 : 0.15,
    wing: 0.4,
    tail: 0.07,
    tailTip: "square",
    tufts: false,
    iris: null,
    brow: false,
    talons: false,
    markings: "none",
    loose: true,
    plumage: {
      back: y.cap ?? y.down,
      breast: y.down,
      face: y.down,
      legs: b.plumage.legs,
      beak: b.plumage.beak,
      ...(y.cap === undefined ? {} : { crown: y.cap }),
      wing:
        y.cap === undefined ? toned(y.down, -0.08) : mix(y.cap, y.down, 0.35),
    },
  };
}

/** A young bird grown part way, 0 the chick to 1 the adult. */
export function grownBy(a: AvianBuild, b: AvianBuild, t: number): AvianBuild {
  const mixed = (x: unknown, z: unknown, from: unknown): unknown =>
    typeof x === "number" && typeof z === "number"
      ? lerp(x, z, t)
      : t < 0.45
        ? x
        : (from ?? z);
  const src = t < 0.45 ? a : b;
  const num = Object.fromEntries(
    Object.keys(src).map((k) => {
      const key = k as keyof AvianBuild;
      return [k, mixed(a[key], b[key], src[key])];
    }),
  );
  const pa = a.plumage;
  const pb = b.plumage;
  return {
    ...(num as unknown as AvianBuild),
    plumage: {
      ...src.plumage,
      back: mix(pa.back, pb.back, t),
      breast: mix(pa.breast, pb.breast, t),
      face: mix(pa.face, pb.face, t),
    },
  };
}
