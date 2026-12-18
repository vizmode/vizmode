/**
 * A fish through its life, for a species whose build says what its
 * "young" look like (notebooks/assets.md, "Two lives: the salmon and the
 * sea turtle"). A spawn of eggs lies in the gravel, and one that hatches
 * carries its yolk under it. From there a fish is a fish, and changes by
 * degrees, as a tadpole does: each stage is a look, a few of Fish's own
 * colors and proportions, and between two of them the one turns into
 * the other. The adult is the build itself. Each stage is drawn at one
 * size; none is to scale.
 */

import { painted } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, ellipse, group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, smoothstep } from "./kit.ts";
import { lookBetween } from "./life-stages.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

export const FISH_STAGES = [
  "egg",
  "alevin",
  "fry",
  "parr",
  "smolt",
  "adult",
  "spawner",
] as const;

/** The grown fish's place among them. */
export const FISH_ADULT = 5;

/** What a fish looks like at one stage: what differs from the adult, over its build. */
export type FishLook = {
  readonly flank: string;
  readonly back: string;
  readonly belly: string;
  readonly fins: string;
  /** How much of the adult's own markings shows, 0 to 1. */
  readonly marked: number;
  /** How much the dark bars of a young one show, 0 to 1. */
  readonly barred: number;
  /** How much the red spots show, 0 to 1. */
  readonly red: number;
  /** How far the lower jaw is hooked, 0 to 1. */
  readonly kype: number;
  readonly depth: number;
  readonly head: number;
  readonly eye: number;
  readonly snout: number;
  readonly mouth: number;
};

/** What a fish's young are, and it when it spawns: its build's "young". */
export interface FishYoung {
  readonly eggColor: string;
  /** How many dark bars a parr has on its side. */
  readonly bars: number;
  readonly looks: Readonly<
    Record<Exclude<(typeof FISH_STAGES)[number], "egg" | "adult">, FishLook>
  >;
}

/** The look at a stage from 1 to 6, the one turning into the next between two. */
export function lookAt(y: FishYoung, adult: FishLook, stage: number): FishLook {
  const at = clamp(stage, 1, FISH_STAGES.length - 1);
  const i = Math.min(Math.floor(at), FISH_STAGES.length - 2);
  const of = (k: number): FishLook => {
    const name = FISH_STAGES[k]!;
    return name === "adult" || name === "egg" ? adult : y.looks[name];
  };
  return lookBetween(of(i), of(i + 1), at - i);
}

/** The box a fish's eggs are drawn in: the adult's. */
export interface Bed {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

const STONES = ["#8d8a80", "#a39c8c", "#77787a", "#b0a796", "#69706f"];

/** A pebble, rounder or flatter by its number. */
function pebble(
  i: number,
  at: Vec,
  r: number,
  outline: string | undefined,
): Element {
  const n = 10;
  return path(
    P.smooth(
      Array.from({ length: n }, (_, j): Vec => {
        const a = (2 * Math.PI * j) / n;
        const k =
          1 + 0.09 * libm.sin(a * 2 + i * 1.7) + 0.05 * libm.sin(a * 3 + i);
        return [r * k * libm.cos(a), r * 0.72 * k * libm.sin(a)];
      }),
      true,
    ),
    { key: `stone${i}`, at, ...painted(outline)(STONES[i % STONES.length]!) },
  );
}

/** A row of pebbles across the bed at a height. */
function row(
  bed: Bed,
  y: number,
  n: number,
  from: number,
  outline: string | undefined,
): Element[] {
  const w = bed.x1 - bed.x0;
  const r = (0.56 * w) / n;
  return Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n;
    return pebble(
      from + i,
      [bed.x0 + r + (w - 2 * r) * u, y + 0.12 * r * libm.sin(i * 2.4 + from)],
      r * (1 + 0.1 * libm.sin(i * 1.9 + from)),
      outline,
    );
  });
}

/** The stream's bed: gravel, the far stones and the near ones. */
export function drawGravel(
  bed: Bed,
  outline?: string,
): { far: Element; near: Element } {
  const w = bed.x1 - bed.x0;
  return {
    far: group({ key: "gravel" }, [
      ...row(bed, bed.y0 + 0.115 * w, 11, 0, outline),
      ...row(bed, bed.y0 + 0.075 * w, 10, 11, outline),
    ]),
    near: group(
      { key: "gravelNear" },
      row(bed, bed.y0 + 0.034 * w, 12, 21, outline),
    ),
  };
}

/** A clutch in a hollow of the gravel: round eggs, an eye showing in each. */
export function drawSpawn(bed: Bed, color: string, outline?: string): Element {
  const w = bed.x1 - bed.x0;
  const r = 0.041 * w;
  const at: Vec[] = [];
  // Heaped, each row one fewer than the row it lies on.
  [6, 5, 3].forEach((n, j) => {
    for (let i = 0; i < n; i++) {
      at.push([
        (bed.x0 + bed.x1) / 2 +
          (i - (n - 1) / 2) * 2.02 * r +
          (j === 2 ? 0.6 * r : 0),
        bed.y0 + 0.1 * w + j * 1.74 * r,
      ]);
    }
  });
  return group(
    { key: "egg" },
    at.map((p, i) =>
      group({ key: `egg${i}`, at: p }, [
        circle(r, { key: "coat", ...painted(outline)(color) }),
        circle(r * 0.62, {
          key: "yolk",
          at: [0.1 * r, -0.16 * r],
          fill: mix(color, "#d8572a", 0.35),
          stroke: null,
        }),
        ellipse(r * 0.2, r * 0.2, {
          key: "eye",
          at: [
            r * 0.3 * libm.cos(i * 2.1),
            r * (0.2 + 0.16 * libm.sin(i * 2.1)),
          ],
          fill: "#22201f",
          stroke: null,
        }),
        ellipse(r * 0.22, r * 0.13, {
          key: "glint",
          at: [-0.4 * r, 0.52 * r],
          fill: "#fff6ea",
          stroke: null,
          opacity: 0.85,
        }),
      ]),
    ),
  );
}

/** How much of the gravel is there at a stage: gone once the fry leaves it. */
export const gravelAt = (stage: number): number =>
  1 - smoothstep((stage - 1.1) / 0.6);
