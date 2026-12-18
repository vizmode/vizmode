/**
 * A deer's antlers through its year (quadruped.ts, `horns: "antlers"`):
 * bone that is dropped and grown again, where a horn is kept. They are
 * cast in spring, grow under velvet through the summer, its tines
 * branching off one after another, and are rubbed clean and hard before
 * the rut (notebooks/assets.md, "Five mammals").
 *
 * `year` counts years, at rest on whole numbers, each from September,
 * when they are clean.
 */

import { painted, tonesOf, toned } from "./anatomy.ts";
import { group, mix, path, turn } from "./draw.ts";
import type { Element } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { bent } from "./quadruped-coat.ts";

/** The share of a year each thing happens at, from the first of September. */
export const ANTLER_YEAR = {
  cast: 0.54,
  bud: 0.585,
  grown: 0.885,
  rubbed: 0.9,
  clean: 0.97,
} as const;

/** How long one takes to fall, and how long the far one hangs on after it. */
const FALL = 0.02;
const AFTER = 0.018;
/** When a cast antler, lying on the ground, is gone. */
const GONE = 0.66;

export interface Antlers {
  /** How far they have grown, 0 to 1; 0 with none. */
  readonly grown: number;
  /** In velvet, and how much of it has been rubbed off, 0 to 1. */
  readonly velvet: boolean;
  readonly rubbed: number;
  /** How far the near and the far one have fallen, 0 on the head. */
  readonly near: number;
  readonly far: number;
  /** How well what has fallen still shows. */
  readonly lying: number;
}

/** What a deer carries at a time of year. */
export function antlersAt(year: number): Antlers {
  const t = year - Math.floor(year);
  const Y = ANTLER_YEAR;
  const since = (at: number, long: number): number => clamp((t - at) / long);
  return {
    grown:
      t < Y.bud
        ? t < Y.cast + FALL + AFTER
          ? 1
          : 0
        : since(Y.bud, Y.grown - Y.bud),
    velvet: t >= Y.bud && t < Y.clean,
    rubbed: since(Y.rubbed, Y.clean - Y.rubbed),
    // What grows after them is on the head again.
    near: t < Y.bud ? since(Y.cast, FALL) : 0,
    far: t < Y.bud ? since(Y.cast + AFTER, FALL) : 0,
    lying: t < Y.cast ? 0 : 1 - since(GONE - 0.03, 0.03),
  };
}

/** How much of its winter coat a deer wears: all of it November to April. */
export function winterAt(year: number): number {
  const t = year - Math.floor(year);
  return smoothstep((t - 0.1) / 0.09) * (1 - smoothstep((t - 0.62) / 0.11));
}

/**
 * The tines of one antler, in the order they branch: where along the
 * beam, and the way they go, in shares of the beam's length.
 */
const BEAM: readonly Vec[] = [
  [0, 0],
  [-0.2, 0.22],
  [-0.29, 0.52],
  [-0.21, 0.8],
  [-0.06, 1],
];
const TINES: readonly {
  readonly at: number;
  readonly by: Vec;
  readonly to: Vec;
  readonly width: number;
}[] = [
  // The brow tine, the bez over it, the trez halfway, and the crown.
  { at: 0.035, by: [0.21, 0.0], to: [0.31, 0.2], width: 0.84 },
  { at: 0.14, by: [0.17, 0.02], to: [0.27, 0.19], width: 0.7 },
  { at: 0.46, by: [0.18, 0.02], to: [0.27, 0.2], width: 0.72 },
  { at: 0.8, by: [-0.07, 0.12], to: [-0.08, 0.27], width: 0.66 },
  { at: 0.82, by: [0.15, 0.0], to: [0.24, 0.12], width: 0.62 },
];

/** The beam as points, evenly along it. */
const LINE: readonly Vec[] = (() => {
  const [a, b, c, d, e] = BEAM as [Vec, Vec, Vec, Vec, Vec];
  return [...bent(a, b, c, 12), ...bent(c, d, e, 12).slice(1)];
})();

/**
 * One antler grown `g` of the way, `place` putting a point of it, the
 * base at the origin and the beam 1 long, where it is drawn.
 */
function antler(
  key: string,
  place: (v: Vec) => Vec,
  /** The beam's width at its base, in the drawing's units. */
  width: number,
  g: number,
  state: {
    readonly velvet: boolean;
    readonly rubbed: number;
    readonly far: boolean;
  },
  outline: string | undefined,
): Element {
  const filled = painted(outline);
  const bone = tonesOf(mix("#8a6f52", "#b99f7c", state.velvet ? 0.15 : 0.4));
  const fur = tonesOf("#93775f");
  const shade = (t: typeof bone): string => (state.far ? t.shade : t.base);
  const dressed = state.velvet && state.rubbed < 1;
  // In velvet it is thick and blunt; clean, it runs out to points.
  const thick = dressed ? lerp(1.4, 1.05, state.rubbed) : 1;
  const tip = dressed ? lerp(0.62, 0.2, state.rubbed) : 0.12;
  const color = dressed
    ? mix(shade(fur), shade(bone), state.rubbed)
    : shade(bone);
  const out: Element[] = [];
  const last = LINE.length - 1;
  const upTo = Math.max(1, Math.round(g * last));
  const beam = LINE.slice(0, upTo + 1).map(place);
  const limb = (k: string, line: Vec[], w: readonly number[]): Element =>
    path(P.smooth(ribbon(line, [...w]), true), { key: k, ...filled(color) });
  TINES.forEach((t, i) => {
    const grown = smoothstep(clamp((g - t.at - 0.04) / 0.36));
    if (grown < 0.04) {
      return;
    }
    const from = LINE[Math.round(t.at * last)]!;
    const k = (v: Vec): Vec =>
      place([from[0] + v[0] * grown, from[1] + v[1] * grown]);
    const w = width * t.width * thick * lerp(0.7, 1, grown);
    out.push(
      limb(`tine${i}`, bent(place(from), k(t.by), k(t.to), 10), [
        w,
        w * 0.8,
        w * tip,
      ]),
    );
  });
  const w = width * thick * lerp(0.75, 1, g);
  out.push(limb("beam", beam, [w, w * 0.86, w * 0.78, w * lerp(0.6, tip, g)]));
  if (!state.velvet) {
    // The burr: the ring of knobs at its foot, over the pedicle.
    out.push(
      path(
        P.smooth(
          [
            place([-0.055, -0.005]),
            place([0, 0.028]),
            place([0.055, 0.01]),
            place([0.045, -0.03]),
            place([-0.045, -0.035]),
          ],
          true,
        ),
        { key: "burr", ...filled(toned(color, -0.07)) },
      ),
    );
  }
  if (dressed && state.rubbed > 0) {
    // Dry velvet, hanging in strips from where it has been rubbed.
    const strips = [0.2, 0.42, 0.6, 0.78, 0.94].map((s, i) => {
      const at = LINE[Math.round(s * last)]!;
      const long = 0.2 * smoothstep(state.rubbed * 1.7 - 0.12 * i);
      const a = place(at);
      const down = width * (long / 0.09);
      return path(
        P.smooth(
          ribbon(
            bent(
              a,
              [a[0] + (i % 2 === 0 ? 0.35 : -0.35) * width, a[1] - 0.5 * down],
              [a[0] + (i % 2 === 0 ? -0.1 : 0.2) * width, a[1] - down],
              8,
            ),
            [0.5 * width, 0.42 * width, 0.14 * width],
          ),
          true,
        ),
        {
          key: `strip${i}`,
          fill: mix(shade(fur), "#6d3a33", 0.4),
          stroke: null,
        },
      );
    });
    out.push(group({ key: "velvetStrips" }, strips));
  }
  const parts = dressed ? [group({ key: "velvet" }, out)] : out;
  return group({ key }, parts);
}

/**
 * Both antlers, the far behind the head and the near over it: `hp` puts
 * a point of the head's frame, `k` is the head's size, and `ground` is
 * where a cast one comes to lie.
 */
export function drawAntlers(
  hp: (v: Vec) => Vec,
  k: number,
  length: number,
  ground: number,
  state: Antlers,
  skin: string,
  outline: string | undefined,
): { behind: Element[]; over: Element[] } {
  const L = 1.6 * length;
  const filled = painted(outline);
  const one = (far: boolean): Element[] => {
    const root: Vec = far ? [0.1, 0.26] : [-0.05, 0.27];
    const fallen = far ? state.far : state.near;
    const size = far ? 0.95 : 1;
    const on = (v: Vec): Vec =>
      hp([root[0] + v[0] * L * size, root[1] + 0.05 + v[1] * L * size]);
    const tone = tonesOf(skin);
    // The pedicle, the skull's own short stump, which is never cast.
    const out: Element[] = [
      path(
        P.smooth(
          ribbon(
            [hp(root), hp([root[0] - 0.02, root[1] + 0.065])],
            [0.12 * k, 0.1 * k],
          ),
          true,
        ),
        {
          key: far ? "pedicleFar" : "pedicle",
          ...filled(far ? tone.shade : tone.base),
        },
      ),
    ];
    const held = { velvet: state.velvet, rubbed: state.rubbed, far };
    if (state.grown > 0 && fallen < 1) {
      // It drops straight, turning over as it goes.
      out.push(
        antler(
          far ? "antlersFar" : "antlers",
          dropped(on, fallen, far),
          0.15 * k,
          state.grown,
          held,
          outline,
        ),
      );
    }
    return out;
  };
  // Where one lies once it is down: on its back, its tines up.
  function dropped(
    on: (v: Vec) => Vec,
    t: number,
    far: boolean,
  ): (v: Vec) => Vec {
    if (t === 0) {
      return on;
    }
    const from = on([0, 0]);
    const rest: Vec = [
      from[0] + (far ? 2.0 : 1.75) * k,
      ground + (far ? 0.2 : 0.14),
    ];
    const at: Vec = [lerp(from[0], rest[0], t), lerp(from[1], rest[1], t * t)];
    const spin = (far ? 74 : 88) * t;
    return (v) => {
      const p = on(v);
      const q = turn([p[0] - from[0], p[1] - from[1]], spin);
      return [at[0] + q[0], at[1] + q[1]];
    };
  }
  const over = one(false);
  const behind = one(true);
  if (state.lying > 0) {
    const bone = { velvet: false, rubbed: 1 };
    const lie = (far: boolean): Element[] => {
      const t = far ? state.far : state.near;
      if (t < 1 && !state.velvet && state.grown > 0) {
        return [];
      }
      const root: Vec = far ? [0.1, 0.26] : [-0.05, 0.27];
      const size = far ? 0.95 : 1;
      const on = (v: Vec): Vec =>
        hp([root[0] + v[0] * L * size, root[1] + 0.05 + v[1] * L * size]);
      return [
        antler(
          far ? "castFar" : "cast",
          dropped(on, 1, far),
          0.15 * k,
          1,
          { ...bone, far },
          outline,
        ),
      ];
    };
    const down = [...lie(true), ...lie(false)];
    if (down.length > 0) {
      over.push(group({ key: "castAntlers", opacity: state.lying }, down));
    }
  }
  return { behind, over };
}
