/**
 * A knee, cut through, as osteoarthritis changes it: one number, 0 to 1,
 * moves the cartilage, the space between the bones, the spurs at their
 * edges, the lining, the fluid, the menisci and the bone beneath, all in
 * millimeters (knee-cut.ts). The bones lie as far apart as the cartilage
 * between them holds them, so the space can't narrow by itself.
 */

import type { Vec } from "./geometry.ts";
import { FEMUR, MENISCI, TIBIA } from "./knee-cut.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";

/** How thick both cartilages are together where the bones meet, on the inner side and the outer: means of 686 US adults without osteoarthritis (Eckstein and others 2010). */
export const THICK = { inner: 3.59, outer: 3.86 } as const;
/** How much of it is left at the end of the change. At least a quarter was in the most changed knees measured, on average, in every part (Frobell and others 2010). */
export const LEFT = { inner: 0.3, outer: 0.8 } as const;
/** The film of fluid between them. */
export const FILM = 0.3;
/** How far the largest spur stands out, at the end. */
export const SPUR = 5;
/** How thick the lining is, from first to last. */
export const LINING = { from: 0.9, to: 3.6 } as const;

export type Side = "inner" | "outer";
const SIDES: readonly Side[] = ["inner", "outer"];

const from = (c: number, a: number, b: number): number =>
  smoothstep(clamp((c - a) / (b - a)));
/** What each part has come to. The order differs between knees; this is one. */
export const spurAt = (c: number): number => SPUR * from(c, 0.12, 1);
export const liningAt = (c: number): number =>
  lerp(LINING.from, LINING.to, from(c, 0.2, 1));
/** How far the capsule stands out over what it does in a healthy knee. */
export const swellAt = (c: number): number => 11 * from(c, 0.25, 1);
/** How far the bone beneath the worn place has changed. */
export const boneAt = (c: number): number => from(c, 0.3, 1);
/** Both cartilages where the bones meet. */
export const thickAt = (c: number, side: Side): number =>
  THICK[side] * lerp(1, LEFT[side], from(c, 0, 1));
/** How far the inner meniscus is pushed out, and how much of its height is left. */
export const pushedAt = (c: number): number => 3.5 * from(c, 0.3, 1);

// ----- Lines ------------------------------------------------------------------------------------

/** Points a set way apart along a line, its ends kept. */
export function spaced(line: readonly Vec[], step: number): Vec[] {
  const out: Vec[] = [line[0]!];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const n = Math.max(
      1,
      Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step),
    );
    for (let k = 1; k <= n; k++) {
      out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
    }
  }
  return out;
}
/** A line's corners eased, its ends kept. */
const eased = (line: readonly Vec[], rounds: number): Vec[] => {
  let all = [...line];
  for (let r = 0; r < rounds; r++) {
    all = all.map((p, i): Vec =>
      i === 0 || i === all.length - 1
        ? p
        : [
            (all[i - 1]![0] + 2 * p[0] + all[i + 1]![0]) / 4,
            (all[i - 1]![1] + 2 * p[1] + all[i + 1]![1]) / 4,
          ],
    );
  }
  return all;
};
/** A closed loop's points a millimeter apart, its corners eased, but for the straight cut across the shaft. */
const closedSpaced = (loop: readonly Vec[], cut: number): Vec[] => {
  let all = spaced([...loop, loop[0]!], 1).slice(0, -1);
  for (let r = 0; r < 6; r++) {
    all = all.map((p, i): Vec => {
      const [a, b] = [all.at(i - 1)!, all[(i + 1) % all.length]!];
      return Math.abs(p[1] - cut) < 0.01
        ? p
        : [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  return all;
};
/** Height of a line at `x`, where it runs one way across. */
export function heightAt(line: readonly Vec[], x: number): number {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    if (Math.min(a[0], b[0]) <= x && Math.max(a[0], b[0]) >= x) {
      return a[0] === b[0]
        ? a[1]
        : lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
    }
  }
  return Number.NaN;
}

// ----- Bones -------------------------------------------------------------------------------------

/** Where spurs grow, which way they point, and how large each is of the largest. */
const SPURS: Readonly<
  Record<"femur" | "tibia", readonly { at: Vec; way: Vec; size: number }[]>
> = {
  femur: [
    { at: [35.6, -4.4], way: [0.9, -0.42], size: 0.9 },
    { at: [-36.3, -1.6], way: [-0.92, -0.4], size: 0.6 },
  ],
  tibia: [
    { at: [37, -12.6], way: [0.96, 0.28], size: 1 },
    { at: [-42.2, -11], way: [-0.96, 0.28], size: 0.65 },
  ],
};
const SPREAD = 3.4;
const spurred = (loop: readonly Vec[], bone: "femur" | "tibia", c: number) =>
  loop.map(([x, y]): Vec => {
    let [dx, dy] = [0, 0];
    for (const s of SPURS[bone]) {
      const d = Math.hypot(x - s.at[0], y - s.at[1]) / SPREAD;
      const out = spurAt(c) * s.size * libm.exp(-d * d);
      dx += out * s.way[0];
      dy += out * s.way[1];
    }
    return [x + dx, y + dy];
  });
/** Where each bone bears cartilage, by its ends on the bone's edge, and toward which side it faces. */
const BEARS = {
  femur: { inner: [6.4, 35], outer: [-35.6, -8.2] },
  tibia: { inner: [11.6, 35.6], outer: [-40, -13.6] },
} as const;
const FEMUR_FACE: readonly Vec[] = eased(spaced(FEMUR.slice(8, 28), 0.5), 6);
const TIBIA_FACE: readonly Vec[] = eased(
  spaced([...TIBIA.slice(20), ...TIBIA.slice(0, 7)], 0.5),
  6,
);
const faceOf = (
  bone: "femur" | "tibia",
  side: Side,
  face: readonly Vec[],
): Vec[] => {
  const [a, b] = BEARS[bone][side];
  return face.filter(([x]) => x >= a && x <= b);
};
/** Of the whole thickness, how much lies on the thigh bone: medially 1.86 of 3.59, laterally 1.77 of 3.86. */
const SHARE: Readonly<Record<Side, number>> = { inner: 0.518, outer: 0.459 };
/** Where the bones bear on each other, and so where most is lost. */
const MEETS: Readonly<Record<Side, number>> = { inner: 24, outer: -24 };

/** How thick one cartilage is at `x`, `t` of the way along it. */
function layerAt(
  c: number,
  bone: "femur" | "tibia",
  side: Side,
  x: number,
  t: number,
): number {
  const share = bone === "femur" ? SHARE[side] : 1 - SHARE[side];
  const near = libm.exp(
    -((x - MEETS[side]) * (x - MEETS[side])) / (2 * 11 * 11),
  );
  const whole = THICK[side];
  const lost = whole - thickAt(c, side);
  const ends = Math.sqrt(clamp(Math.min(t, 1 - t) / 0.12));
  // Roughness bites into it, and never adds to it.
  const n = Math.floor(x * 0.9 + 200);
  const u = x * 0.9 + 200 - n;
  const pit = lerp(
    hashed(n, bone === "femur" ? 5 : 11),
    hashed(n + 1, bone === "femur" ? 5 : 11),
    smoothstep(u),
  );
  const rough = 0.5 * from(c, 0.05, 0.7) * (side === "inner" ? 1 : 0.4);
  return Math.max(
    0.12,
    share * (whole - lost * (0.35 + 0.65 * near)) * ends -
      rough * pit * share * (1 - near * 0.9),
  );
}
/** A bone's face with its cartilage on it: the outer line. `toward` is +1 up, −1 down. */
const covered = (
  c: number,
  bone: "femur" | "tibia",
  side: Side,
  face: readonly Vec[],
): Vec[] => {
  const toward = bone === "femur" ? -1 : 1;
  return face.map(([x, y], i): Vec => {
    const [a, b] = [
      face[Math.max(0, i - 2)]!,
      face[Math.min(face.length - 1, i + 2)]!,
    ];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const n = Math.hypot(dx, dy);
    const flip = (dx > 0 ? 1 : -1) * toward;
    const d = layerAt(c, bone, side, x, i / (face.length - 1));
    return [x - (dy / n) * d * flip, y + (dx / n) * d * flip];
  });
};

export interface Layer {
  readonly bone: "femur" | "tibia";
  readonly side: Side;
  /** Its line on the bone, and its line toward the joint. */
  readonly on: readonly Vec[];
  readonly face: readonly Vec[];
}
export interface Knee {
  readonly femur: readonly Vec[];
  readonly tibia: readonly Vec[];
  readonly layers: readonly Layer[];
  readonly menisci: Readonly<Record<Side, readonly Vec[]>>;
  /** The capsule's outer line on each side, from the thigh bone to the shin bone, and its lining's inner one. */
  readonly capsule: Readonly<Record<Side, readonly Vec[]>>;
  readonly lining: Readonly<Record<Side, readonly Vec[]>>;
  /** All the lining closes in, bones too: the fluid fills what they leave. */
  readonly within: readonly Vec[];
  /** The changed bone beneath the worn place. */
  readonly patch: readonly Vec[];
  /** Between the bones where they meet. */
  readonly space: Readonly<Record<Side, number>>;
}

/** How many stretches a capsule is drawn in. */
const LAST = 96;

function build(c: number): Knee {
  const tibiaLayers = SIDES.map((side): Layer => {
    const on = spurred(faceOf("tibia", side, TIBIA_FACE), "tibia", c);
    return { bone: "tibia", side, on, face: covered(c, "tibia", side, on) };
  });
  const femurLayers = SIDES.map((side) => {
    const on = spurred(faceOf("femur", side, FEMUR_FACE), "femur", c);
    return { side, on, face: covered(c, "femur", side, on) };
  });
  // The thigh bone is let down on each side until its cartilage lies on the other's.
  const lift: Record<Side, number> = { inner: 0, outer: 0 };
  const lifted = ([x, y]: Vec): Vec => {
    const t = (x - MEETS.outer) / (MEETS.inner - MEETS.outer);
    return [x, y + lerp(lift.outer, lift.inner, t)];
  };
  for (let round = 0; round < 8; round++) {
    for (const side of SIDES) {
      const low = tibiaLayers.find((l) => l.side === side)!.face;
      const high = femurLayers.find((l) => l.side === side)!.face.map(lifted);
      let least = Infinity;
      for (const [x, y] of high) {
        const under = heightAt(low, x);
        if (!Number.isNaN(under) && Math.abs(x - MEETS[side]) < 9) {
          least = Math.min(least, y - under);
        }
      }
      lift[side] += FILM - least;
    }
  }
  const layers: Layer[] = [
    ...femurLayers.map((l): Layer => ({
      bone: "femur",
      side: l.side,
      on: l.on.map(lifted),
      face: l.face.map(lifted),
    })),
    ...tibiaLayers,
  ];
  const femur = spurred(closedSpaced(FEMUR, 39.8), "femur", c).map(lifted);
  const tibia = spurred(closedSpaced(TIBIA, -43), "tibia", c);
  const femurFace = FEMUR_FACE.map(lifted);
  const top = (side: Side): readonly Vec[] =>
    layers.find((l) => l.bone === "femur" && l.side === side)!.face;
  const foot = (side: Side): readonly Vec[] =>
    layers.find((l) => l.bone === "tibia" && l.side === side)!.face;

  const meniscus = (side: Side): Vec[] => {
    const m = MENISCI[side];
    const out = Math.sign(m.to);
    const push = side === "inner" ? pushedAt(c) : 0.8 * from(c, 0.3, 1);
    const tall = m.tall * (side === "inner" ? 1 - 0.3 * from(c, 0.3, 1) : 1);
    const n = 14;
    const at = Array.from({ length: n + 1 }, (_, i) => i / n);
    const x = (t: number): number =>
      lerp(m.from + out * push, m.to + out * push, t);
    const edge = foot(side);
    const end = out > 0 ? edge.at(-1)! : edge[0]!;
    const low = at.map((t): Vec => {
      const h = heightAt(edge, x(t));
      return [x(t), (Number.isNaN(h) ? end[1] : h) + 0.12];
    });
    const high = at.map((t, i): Vec => {
      const over = heightAt(top(side), x(t));
      const bone = heightAt(femurFace, x(t));
      const roof = Number.isNaN(over) ? bone : over;
      const want = low[i]![1] + 0.35 + (tall - 0.35) * t;
      return [
        x(t),
        Number.isNaN(roof)
          ? want
          : Math.max(low[i]![1] + 0.1, Math.min(want, roof - 0.12)),
      ];
    });
    const [a, b] = [low.at(-1)!, high.at(-1)!];
    return [
      ...low,
      [a[0] + out * 0.9, lerp(a[1], b[1], 0.5)],
      ...high.toReversed(),
    ];
  };

  const capsuleOf = (side: Side): { outer: Vec[]; inner: Vec[] } => {
    const s = side === "inner" ? 1 : -1;
    const start: Vec = lifted(side === "inner" ? [44.6, 13.5] : [-41.1, 14]);
    const stop: Vec = side === "inner" ? [37.2, -21.5] : [-43, -21.5];
    const out = 3 + swellAt(c) + spurAt(c);
    const mid: Vec = [(side === "inner" ? 44 : -44) + s * out * 0.55, -3.5];
    const curve = Array.from({ length: LAST + 1 }, (_, i): Vec => {
      const t = i / LAST;
      const [u, v] = [(1 - t) * (1 - t), t * t];
      const w = 2 * t * (1 - t);
      // Through `mid` at half way.
      const p: Vec = [
        2 * mid[0] - (start[0] + stop[0]) / 2,
        2 * mid[1] - (start[1] + stop[1]) / 2,
      ];
      return [
        u * start[0] + w * p[0] + v * stop[0],
        u * start[1] + w * p[1] + v * stop[1],
      ];
    });
    const inner = curve.map(([x, y], i): Vec => {
      const [a, b] = [
        curve[Math.max(0, i - 1)]!,
        curve[Math.min(LAST, i + 1)]!,
      ];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const n = Math.hypot(dx, dy);
      const t = i / LAST;
      const ends = Math.sqrt(clamp(Math.min(t, 1 - t) / 0.14));
      const folds = 1 + 0.28 * from(c, 0.2, 1) * libm.sin(t * 58);
      const d = liningAt(c) * ends * folds;
      // Inward, toward the middle of the knee.
      return [x + (dy / n) * d * s, y - (dx / n) * d * s];
    });
    return { outer: curve, inner };
  };
  const [inner, outer] = [capsuleOf("inner"), capsuleOf("outer")];
  const [px, py] = [25, -17.2];
  const r = boneAt(c);
  const patch =
    r < 0.02
      ? []
      : Array.from({ length: 26 }, (_, i): Vec => {
          const a = (i / 26) * 2 * Math.PI;
          const wob = 1 + 0.12 * libm.sin(3 * a + 0.8);
          return [
            px + 8.5 * r * wob * libm.cos(a),
            py + 4.3 * r * wob * libm.sin(a) + (1 - r) * 3.5,
          ];
        });
  const spaceAt = (side: Side): number =>
    heightAt(femurFace, MEETS[side]) - heightAt(TIBIA_FACE, MEETS[side]);
  return {
    femur,
    tibia,
    layers,
    menisci: { inner: meniscus("inner"), outer: meniscus("outer") },
    capsule: { inner: inner.outer, outer: outer.outer },
    lining: { inner: inner.inner, outer: outer.inner },
    within: [...outer.inner, ...inner.inner.toReversed()],
    patch,
    space: { inner: spaceAt("inner"), outer: spaceAt("outer") },
  };
}
const made = new Map<number, Knee>();
/** The knee, this far changed, 0 to 1. */
export function kneeAt(c: number): Knee {
  let k = made.get(c);
  if (k === undefined) {
    if (made.size > 60) {
      made.clear();
    }
    k = build(c);
    made.set(c, k);
  }
  return k;
}
