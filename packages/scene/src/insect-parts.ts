/**
 * What one insect has and another has not, each with what it does
 * (notebooks/assets.md, "Five insects, and the one thing each is asked
 * about"): the plate over a firefly's or a cockroach's head, the lantern
 * under a firefly's tail, a cricket's song, a mantis's strike, what an
 * aphid drinks, and how a cockroach gets into a crack.
 *
 * Each takes the body as Insect has placed it and gives back points or
 * elements. Every count is at rest on a whole number.
 */

import { painted, toned } from "./anatomy.ts";
import type { Placed } from "./arthropod.ts";
import { onPlate, radiiAt } from "./arthropod.ts";
import { hull } from "./chelonian.ts";
import { formatColor, parseColor, withAlpha } from "./color.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { radial } from "./gradient.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import type { Camera, V3 } from "./tube.ts";
import { add3, norm3, project, scale3 } from "./tube.ts";

type Toner = (color: string, k: number) => string;

const RAD = Math.PI / 180;

/** Between keys of [when, value, …], eased from each to the next. */
function keyed(
  keys: readonly (readonly [number, ...number[]])[],
  t: number,
): number[] {
  const i = Math.max(
    1,
    keys.findIndex((k) => k[0] >= t),
  );
  const [a, z] = [keys[i - 1]!, keys[i]!];
  const f = smoothstep((t - a[0]) / (z[0] - a[0]));
  return a.slice(1).map((v, j) => lerp(v, z[j + 1]!, f));
}

const disc = (at: Vec, r: number, n = 16): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const a = (2 * Math.PI * i) / n;
    return [at[0] + r * libm.cos(a), at[1] + r * libm.sin(a)];
  });

const capsule = (a: Vec, z: Vec, r0: number, r1: number): Vec[] =>
  hull([...disc(a, r0), ...disc(z, r1)]);

// ----- The plate over the head ------------------------------------------------

/** The plate over a head: its color to the edge, and what lies in its middle. */
export interface Shield {
  readonly color: string;
  readonly field?: string;
  /** How far out the field reaches, 1 the edge. */
  readonly fieldSize: number;
  readonly dot?: string;
  readonly dotSize: number;
}

/** A shield's points: `r` from its middle, 0, to its edge, 1, at `a` round it, 0 ahead. */
export type ShieldAt = (r: number, a: number) => V3;

/** The plate from before the head back to the wings, low and domed. */
export function shieldOf(head: Placed, th: Placed): ShieldAt {
  const [rx, ry] = radiiAt(th, 0.7);
  const front = -0.95 * head.plate.len;
  const back = 0.82 * th.plate.len;
  const half = (back - front) / 2;
  const middle = add3(
    th.front,
    add3(scale3(th.dir, (front + back) / 2), scale3(th.up, 0.62 * ry)),
  );
  return (r, a) => {
    const [c, s] = [libm.cos(a), libm.sin(a)];
    // Round before, squarer where it meets the wings.
    const k =
      c > 0 ? 1 : 1 / Math.sqrt(Math.sqrt(c * c * c * c + s * s * s * s));
    return add3(
      middle,
      add3(scale3(th.dir, -half * r * k * c), [
        0,
        1.04 * rx * r * k * s,
        0,
      ] as V3).map(
        (v, i) => v + th.up[i]! * 0.72 * ry * (1 - r * r),
      ) as unknown as V3,
    );
  };
}

const ring = (r: number, n = 40): readonly (readonly [number, number])[] =>
  Array.from({ length: n }, (_, i) => [r, (2 * Math.PI * i) / n] as const);

export function drawShield(
  cam: Camera,
  at: ShieldAt,
  s: Shield,
  tone: Toner,
  outline?: string,
): Element {
  const on = (r: number): Vec[] =>
    ring(r).map(([q, a]) => project(cam, at(q, a)));
  const patch = (key: string, r: number, color: string): Element =>
    polygon(on(r), { key, fill: tone(color, 0.15), stroke: null });
  return group({ key: "pronotum" }, [
    polygon(hull([1, 0.8, 0.55, 0.25].flatMap(on)), {
      key: "plate",
      ...painted(outline)(tone(s.color, 0.1)),
    }),
    ...(s.field === undefined ? [] : [patch("field", s.fieldSize, s.field)]),
    ...(s.dot === undefined ? [] : [patch("dot", s.dotSize, s.dot)]),
  ]);
}

/** What the plate reaches, for the box. */
export const shieldReach = (at: ShieldAt): V3[] =>
  ring(1, 12).map(([r, a]) => at(r, a));

// ----- The tail's end -----------------------------------------------------------

/** The two feelers at a tail's end, each from its root to its tip. */
export function cerciOf(last: Placed, long: number): [V3, V3][] {
  const [rx] = radiiAt(last, 0.45);
  return ([1, -1] as const).map((side) => {
    const root = onPlate(last, 0.5, 0, side * 0.6 * rx);
    const d = norm3(
      add3(add3(last.dir, [0, side * 0.5, 0]), scale3(last.up, 0.16)),
    );
    return [root, add3(root, scale3(d, long))];
  });
}

export function drawCerci(
  cam: Camera,
  cerci: readonly [V3, V3][],
  color: string,
  r: number,
): Element {
  return group(
    { key: "cerci" },
    cerci.map(([a, z], i) =>
      polygon(capsule(project(cam, a), project(cam, z), r, 0.3 * r), {
        key: i === 0 ? "far" : "near",
        fill: i === 0 ? toned(color, -0.12) : color,
        stroke: null,
      }),
    ),
  );
}

/** An aphid's two tubes on its back, and the finger of its tail. */
export function pipesOf(
  abdomen: readonly Placed[],
  L: number,
): { readonly cornicles: [V3, V3][]; readonly cauda: [V3, V3] } {
  const ring = abdomen[Math.max(0, abdomen.length - 2)]!;
  const last = abdomen.at(-1)!;
  const [rx, ry] = radiiAt(ring, 0.35);
  const tail = onPlate(last, 0.72);
  return {
    cornicles: ([1, -1] as const).map((side) => {
      const root = onPlate(ring, 0.35, 0.72 * ry, side * 0.6 * rx);
      const d = norm3(
        add3(
          scale3(ring.dir, 0.75),
          add3(scale3(ring.up, 0.8), [0, side * 0.3, 0]),
        ),
      );
      return [root, add3(root, scale3(d, 0.17 * L))];
    }),
    cauda: [
      tail,
      add3(tail, scale3(norm3(add3(last.dir, scale3(last.up, 0.3))), 0.1 * L)),
    ],
  };
}

export function drawPipes(
  cam: Camera,
  at: ReturnType<typeof pipesOf>,
  color: string,
  L: number,
  outline?: string,
): { readonly far: Element; readonly near: Element[] } {
  const tube = ([a, z]: readonly [V3, V3], key: string, k: number, r: number) =>
    group({ key }, [
      polygon(capsule(project(cam, a), project(cam, z), r, 0.78 * r), {
        key: "tube",
        ...painted(outline)(toned(color, k)),
      }),
      ...(key === "cauda"
        ? []
        : [
            polygon(disc(project(cam, z), 0.8 * r, 12), {
              key: "mouth",
              fill: toned(color, k - 0.28),
              stroke: null,
            }),
          ]),
    ]);
  const [far, near] = at.cornicles;
  return {
    far: tube(far!, "cornicleFar", -0.12, 0.014 * L),
    near: [
      tube(at.cauda, "cauda", -0.03, 0.017 * L),
      tube(near!, "cornicle", -0.06, 0.014 * L),
    ],
  };
}

// ----- The lantern ----------------------------------------------------------------

/** The rings of the tail that light, from underneath, and their color lit. */
export interface Lantern {
  readonly rings: number;
  readonly color: string;
}

/** A count of flashes as how bright the light is: quick to light, slower to fade. */
export function glowAt(flashes: number): number {
  const p = cycle(flashes).phase;
  return smoothstep((p - 0.26) / 0.16) * (1 - smoothstep((p - 0.54) / 0.32));
}

/** A lantern's skin, dark or lit. */
export const lanternColor = (l: Lantern, glow: number): string =>
  mix("#d9d6a8", l.color, glow);

/** How far a lantern's light is drawn, over the body's length. */
export const HALO = 0.34;

/**
 * Light fading to nothing with distance, as a gradient's stops: most of
 * it close by, and no edge where it ends.
 */
export const fading = (
  color: string,
  strength: number,
): readonly (readonly [number, string])[] => {
  const c = parseColor(color);
  return Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    const left = (1 - t) * (1 - t);
    return [t, formatColor(withAlpha(c, strength * left))] as const;
  });
};

/** The light round a lantern, over the dark of the body and round it. */
export function drawLight(
  at: Vec,
  L: number,
  color: string,
  glow: number,
): Element[] {
  if (glow <= 0) {
    return [];
  }
  return [
    group({ key: "light", opacity: glow }, [
      circle(HALO * L, {
        key: "halo",
        at,
        fill: radial([0, 0], HALO * L, fading(color, 0.85)),
        stroke: null,
      }),
    ]),
  ];
}

// ----- The song of the wings ----------------------------------------------------

/** A chirp's strokes: the wings shut and open this many times in one. */
const STROKES = 4;

/** Where a cricket's wings are in a chirp: how far raised, and how far parted. */
export interface WingSong {
  readonly raised: number;
  /** The wings parted, 0 crossed to 1 at the end of a stroke. */
  readonly parted: number;
  /** The sound, which a stroke makes as it shuts. */
  readonly sound: number;
}

export const SILENT: WingSong = { raised: 0, parted: 0, sound: 0 };

export function wingSongAt(chirps: number): WingSong {
  const p = cycle(chirps).phase;
  if (p === 0) {
    return SILENT;
  }
  const raised = smoothstep(p / 0.16) * smoothstep((1 - p) / 0.16);
  const t = clamp((p - 0.14) / 0.72) * STROKES;
  const s = t >= STROKES ? 0 : t - Math.floor(t);
  // Parted quickly and shut slowly, sounding as it shuts.
  const shut = clamp((s - 0.35) / 0.65);
  return {
    raised,
    parted: raised * (s < 0.35 ? smoothstep(s / 0.35) : 1 - smoothstep(shut)),
    sound: raised * 4 * shut * (1 - shut),
  };
}

// ----- The strike -----------------------------------------------------------------

/**
 * A grasping leg's hinges through a strike, in degrees above straight
 * ahead: the coxa, the femur, and the tibia, which shuts on the femur
 * like a jackknife. Folded; drawn back; thrown out open; shut on what it
 * reached; brought to the mouth; folded again.
 */
const STRIKE: readonly (readonly [number, number, number, number])[] = [
  [0, -78, 52, -112],
  [0.28, -92, 58, -116],
  [0.4, -4, 14, 6],
  [0.46, -8, 10, -128],
  [0.68, -78, 72, -70],
  [0.9, -78, 72, -70],
  [1, -78, 52, -112],
];

/** Its segments, over the body's length: coxa, femur, tibia, tarsus. */
const GRASP = [0.16, 0.2, 0.12, 0.09] as const;

/** A count of strikes as its hinges, and what it strikes at. */
export interface Strike {
  readonly coxa: number;
  readonly femur: number;
  readonly tibia: number;
  /** How far the tibia is off its folded place, which lays the foot along it. */
  readonly open: number;
  /** The prey: 0 gone, 1 there; and whether it is held. */
  readonly prey: number;
  readonly held: boolean;
}

export function strikeAt(strikes: number): Strike {
  const p = cycle(strikes).phase;
  const [coxa, femur, tibia] = keyed(STRIKE, p) as [number, number, number];
  return {
    coxa,
    femur,
    tibia,
    open: clamp((tibia + 118) / 124),
    prey: smoothstep(p / 0.1) * (1 - smoothstep((p - 0.76) / 0.14)),
    held: p >= 0.44,
  };
}

const along = (a: number, len: number): V3 => [
  len * libm.cos(a * RAD),
  0,
  len * libm.sin(a * RAD),
];

/** A grasping leg's joints: the root, the femur's, the tibia's, the foot's, the tip. */
export function graspingLeg(
  root: V3,
  s: Strike,
  L: number,
  side: -1 | 1,
): V3[] {
  const [c, f, t, g] = GRASP.map((k) => k * L) as [
    number,
    number,
    number,
    number,
  ];
  const hip = add3(add3(root, along(s.coxa, c)), [0, side * 0.012 * L, 0]);
  const knee = add3(hip, along(s.femur, f));
  const wrist = add3(knee, along(s.tibia, t));
  // The foot lies back along the femur folded, and trails the reach.
  const foot = add3(wrist, along(s.tibia + lerp(58, -34, s.open), g));
  return [root, hip, knee, wrist, foot];
}

/** Where the prey is: where the legs reach to, then between them. */
export function preyAt(root: V3, strikes: number, L: number): V3 {
  const p = cycle(strikes).phase;
  const at = (s: Strike): V3 => {
    // Between the femur and the tibia, toward the knee they shut at.
    const [, hip, knee, wrist] = graspingLeg(root, s, L, -1);
    return add3(
      scale3(knee!, 0.34),
      add3(scale3(hip!, 0.26), scale3(wrist!, 0.4)),
    );
  };
  return at(strikeAt(p < 0.46 ? 0.46 : p));
}

/** The spines down the inner edges of a grasping leg, and its hooked end. */
export function drawGrasp(
  cam: Camera,
  key: string,
  joints: readonly V3[],
  L: number,
  color: string,
  spine: string,
  spot: string | undefined,
  outline?: string,
): Element {
  const [root, hip, knee, wrist, foot] = joints.map((p) => project(cam, p)) as [
    Vec,
    Vec,
    Vec,
    Vec,
    Vec,
  ];
  const ink = painted(outline);
  const seg = (k: string, a: Vec, z: Vec, r0: number, r1: number): Element =>
    group({ key: k }, [
      polygon(capsule(a, z, r0 * L, r1 * L), { key: "shell", ...ink(color) }),
    ]);
  // Off one side of a line from a to z, evenly, each a little toward z.
  const spines = (
    a: Vec,
    z: Vec,
    side: -1 | 1,
    r0: number,
    r1: number,
    n: number,
  ): Vec[][] => {
    const d = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
    const u: Vec = [(z[0] - a[0]) / d, (z[1] - a[1]) / d];
    const v: Vec = [-u[1] * side, u[0] * side];
    return Array.from({ length: n }, (_, i): Vec[] => {
      const t = 0.22 + (0.72 * i) / (n - 1);
      const r = lerp(r0, r1, t) * L * 0.8;
      const long = (i % 2 === 0 ? 0.026 : 0.016) * L;
      const p: Vec = [
        a[0] + u[0] * d * t + v[0] * r,
        a[1] + u[1] * d * t + v[1] * r,
      ];
      return [
        p,
        [
          p[0] + v[0] * long + u[0] * 0.4 * long,
          p[1] + v[1] * long + u[1] * 0.4 * long,
        ],
      ];
    });
  };
  // The tibia shuts up under the femur, so each faces the other.
  const rows = [
    ...spines(hip, knee, -1, 0.029, 0.017, 9),
    ...spines(knee, wrist, 1, 0.013, 0.009, 7),
  ];
  const tip: Vec = [wrist[0] - hip[0], wrist[1] - hip[1]];
  const far = Math.hypot(tip[0], tip[1]) || 1;
  return group({ key }, [
    seg("coxa", root, hip, 0.02, 0.015),
    ...(spot === undefined
      ? []
      : [
          group({ key: "legSpot" }, [
            polygon(disc(mid2(root, hip, 0.34), 0.0155 * L), {
              key: "ring",
              fill: spot,
              stroke: null,
            }),
            polygon(disc(mid2(root, hip, 0.34), 0.006 * L), {
              key: "center",
              fill: "#f4f0dc",
              stroke: null,
            }),
          ]),
        ]),
    path(
      rows.flatMap((s) => P.polyline(s)),
      { key: "spines", color: spine, width: 0.0045 * L, cap: "round" },
    ),
    seg("tarsus", wrist, foot, 0.005, 0.0035),
    seg("femur", hip, knee, 0.029, 0.017),
    group({ key: "tibia" }, [
      polygon(capsule(knee, wrist, 0.013 * L, 0.008 * L), {
        key: "shell",
        ...ink(color),
      }),
      polygon(
        capsule(
          wrist,
          [
            wrist[0] - (tip[0] / far) * 0.022 * L,
            wrist[1] - (tip[1] / far) * 0.022 * L,
          ],
          0.007 * L,
          0.002 * L,
        ),
        { key: "claw", fill: spine, stroke: null },
      ),
    ]),
  ]);
}

const mid2 = (a: Vec, z: Vec, t: number): Vec => [
  lerp(a[0], z[0], t),
  lerp(a[1], z[1], t),
];

/** A fly, small: what a mantis is shown striking at. */
export function drawPrey(at: Vec, L: number, there: number): Element {
  const k = 0.052 * L;
  const part = (key: string, pts: Vec[], fill: string, opacity = 1): Element =>
    polygon(pts, { key, fill, stroke: null, opacity });
  const oval = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    lean = 0,
  ): Vec[] =>
    disc([0, 0], 1).map(([u, v]): Vec => {
      const [c, s] = [libm.cos(lean * RAD), libm.sin(lean * RAD)];
      return [x + c * u * rx - s * v * ry, y + s * u * rx + c * v * ry];
    });
  return group({ key: "prey", at, scale: k, opacity: there }, [
    path(
      [-0.5, 0, 0.5].flatMap((x) =>
        P.polyline([
          [x * 0.6, -0.3],
          [x, -0.8],
          [x * 1.3, -1.05],
        ]),
      ),
      { key: "legs", color: "#4a4f57", width: 0.11, cap: "round" },
    ),
    part("body", oval(0.35, 0, 0.85, 0.46), "#5b626d"),
    part("head", oval(-0.62, 0.06, 0.34, 0.36), "#6d7480"),
    part("eye", oval(-0.74, 0.12, 0.17, 0.22), "#a8473a"),
    part("wing", oval(0.55, 0.5, 0.95, 0.3, 14), "#c3d2db", 0.85),
  ]);
}

// ----- What an aphid drinks from ----------------------------------------------

/** Half the width of the stem it stands on, and how far down it is cut, over its length. */
const STEM = { wide: 0.27, deep: 0.34, ahead: 0.72, behind: 0.8 } as const;
/** How deep in the stem the tube of sap runs, its middle and half its depth. */
const PHLOEM = { at: 0.205, half: 0.052 } as const;

const stemEdge = (cam: Camera, L: number): number =>
  project(cam, [0, -STEM.wide * L, 0])[1];

/** What the stem takes of the picture. */
export function stemReach(cam: Camera, L: number): Vec[] {
  const low = stemEdge(cam, L) - STEM.deep * L;
  return [
    [-STEM.behind * L, low],
    [STEM.ahead * L, -stemEdge(cam, L)],
  ];
}

/** Where the mouthparts meet the sap. */
export const tapAt = (cam: Camera, x: number, L: number): Vec => [
  x,
  stemEdge(cam, L) - PHLOEM.at * L,
];

/** A stem cut open along its side: its skin, its cells, and the tube of sap. */
export function drawStem(cam: Camera, L: number, sap: number): Element {
  const [x0, x1] = [-STEM.behind * L, STEM.ahead * L];
  const top = stemEdge(cam, L);
  const low = top - STEM.deep * L;
  const box = (
    key: string,
    y0: number,
    y1: number,
    fill: string,
    a = x0,
    z = x1,
  ): Element =>
    polygon(
      [
        [a, y0],
        [z, y0],
        [z, y1],
        [a, y1],
      ],
      { key, fill, stroke: null },
    );
  const tube = top - PHLOEM.at * L;
  const half = PHLOEM.half * L;
  // The soft cells, in rows above the tube and below it.
  const cells = (key: string, y0: number, y1: number, shift: number) =>
    Array.from({ length: 12 }, (_, i) => {
      const w = (x1 - x0) / 12;
      const a = x0 + (i + shift) * w;
      return box(
        `${key}${i}`,
        y0,
        y1,
        "#b9d79a",
        Math.max(x0, a + 0.06 * w),
        Math.min(x1, a + 0.94 * w),
      );
    });
  const n = 9;
  return group({ key: "cutStem" }, [
    box("top", -top, top, "#7fae5c"),
    box("cut", low, top, "#92bd70"),
    ...cells("upper", top - 0.135 * L, top - 0.045 * L, 0),
    ...cells("lower", low + 0.012 * L, low + 0.068 * L, 0.5),
    box("skin", top - 0.026 * L, top, "#5f8f45"),
    group({ key: "phloem" }, [
      box("wall", tube - half, tube + half, "#c99a3e"),
      box("sap", tube - 0.72 * half, tube + 0.72 * half, "#f3dc8e"),
      // The sieves across it, with the sap running through.
      ...[0.2, 0.5, 0.8].map((t, i) =>
        box(
          `sieve${i}`,
          tube - 0.72 * half,
          tube + 0.72 * half,
          "#dfb65c",
          lerp(x0, x1, t) - 0.004 * L,
          lerp(x0, x1, t) + 0.004 * L,
        ),
      ),
      ...Array.from({ length: n }, (_, i) =>
        circle(0.011 * L, {
          key: `grain${i}`,
          at: [
            x0 + 0.02 * L + cycle(i / n + sap).phase * (x1 - x0 - 0.04 * L),
            tube + (i % 2 === 0 ? 0.28 : -0.28) * half,
          ],
          fill: "#b9822a",
          stroke: null,
        }),
      ),
    ]),
    box("edge", low, low + 0.006 * L, "#7fae5c", x0, x1),
  ]);
}

/** The thread-thin mouthparts, down from the beak to the sap, and the sap going up. */
export function drawStylets(
  from: Vec,
  to: Vec,
  L: number,
  sap: number,
  color: string,
): Element {
  const p = cycle(sap).phase;
  // Sap is seen going up it while it drinks, and not at rest.
  const drinking = smoothstep(p / 0.08) * smoothstep((1 - p) / 0.08);
  return group({ key: "stylets" }, [
    path(P.polyline([from, to]), {
      key: "tube",
      color,
      width: 0.0105 * L,
      cap: "round",
    }),
    ...Array.from({ length: 3 }, (_, i) => {
      const t = cycle((i + 3 * sap) / 3).phase;
      return circle(0.0095 * L, {
        key: `sip${i}`,
        at: mid2(to, from, t),
        fill: "#f7e29a",
        stroke: null,
        opacity: drinking * Math.min(1, 8 * t, 8 * (1 - t)),
      });
    }),
  ]);
}

/** The drop of sugary water left over, swelling at the tail and falling. */
export function honeydewAt(
  tail: Vec,
  ground: number,
  L: number,
  sap: number,
): Element[] {
  const p = cycle(sap).phase;
  if (p <= 0.12) {
    return [];
  }
  const grown = smoothstep((p - 0.12) / 0.6);
  const r = lerp(0.006, 0.036, grown) * L;
  const fall = clamp((p - 0.76) / 0.18);
  const y = lerp(tail[1] - 0.8 * r, ground + 0.6 * r, fall * fall);
  return [
    group({ key: "honeydew", opacity: 1 - smoothstep((p - 0.94) / 0.06) }, [
      circle(r, {
        key: "drop",
        at: [tail[0] - 0.5 * r, y],
        fill: "#e8b84a",
        stroke: null,
      }),
      circle(0.3 * r, {
        key: "glint",
        at: [tail[0] - 0.8 * r, y + 0.35 * r],
        fill: "#fff4cf",
        stroke: null,
      }),
    ]),
  ];
}

// ----- The crack ----------------------------------------------------------------

/**
 * A crack as an insect goes into it: how low its roof is over how high it
 * stands (an American cockroach's 3.2 mm of 12.5, its body pressed to
 * about half), and where the roof's edge has come to along it.
 */
export interface Gap {
  readonly edge: number;
  readonly roof: number;
  readonly front: number;
  readonly wide: number;
  /** How much lower everything under it is. */
  readonly low: number;
}

/** How low the body is pressed: to half of how high it stood. */
const PRESSED = 0.46;

/** The crack for a body `tall`, its roof's edge from ahead of it to past its tail. */
export function gapAt(
  share: number,
  L: number,
  tall: number,
  front: number,
  back: number,
): Gap {
  return {
    edge: lerp(front, back, clamp(share)),
    roof: tall * PRESSED + 0.012 * L,
    front: front + 0.6 * L,
    wide: 0.42 * L,
    low: PRESSED,
  };
}

/** Where a point of the insect is, in the crack: pressed down under its roof. */
export function pressed(g: Gap, L: number): (p: V3) => V3 {
  return (p) => {
    const k = smoothstep((p[0] - (g.edge - 0.2 * L)) / (0.2 * L));
    return [p[0], p[1] * lerp(1, 1.08, k), p[2] * lerp(1, g.low, k)];
  };
}

/** The floor the insect runs on, and the roof over it, clear so the insect shows through. */
export function drawGap(
  cam: Camera,
  g: Gap,
  L: number,
  back: number,
): { readonly floor: Element; readonly roof: Element[] } {
  const thick = 0.05 * L;
  const rise = g.wide * cam.sin;
  const at = (z: number): number => z * cam.cos;
  const box = (
    key: string,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    fill: string,
    opacity: number,
  ): Element =>
    polygon(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      { key, fill, stroke: null, opacity },
    );
  return {
    floor: group({ key: "floor" }, [
      box("top", back, g.front, -rise, rise, "#b9a98c", 0.55),
      box("side", back, g.front, -rise - at(thick), -rise, "#8d7d62", 0.8),
    ]),
    roof:
      g.edge >= g.front
        ? []
        : [
            group({ key: "gap" }, [
              box(
                "top",
                g.edge,
                g.front,
                at(g.roof + thick) - rise,
                at(g.roof + thick) + rise,
                "#8fb2c6",
                0.26,
              ),
              box(
                "side",
                g.edge,
                g.front,
                at(g.roof) - rise,
                at(g.roof + thick) - rise,
                "#5f8ca6",
                0.62,
              ),
              path(
                P.polyline([
                  [g.edge, at(g.roof) - rise],
                  [g.edge, at(g.roof + thick) + rise],
                ]),
                { key: "edge", color: "#5f8ca6", width: 0.009 * L },
              ),
            ]),
          ],
  };
}

/** What the crack takes of the picture, wherever its edge is. */
export const gapReach = (
  cam: Camera,
  g: Gap,
  L: number,
  back: number,
): Vec[] => [
  [back, -g.wide * cam.sin - 0.05 * L],
  [g.front, (g.roof + 0.05 * L) * cam.cos + g.wide * cam.sin],
];
