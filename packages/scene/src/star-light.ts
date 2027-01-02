/**
 * What a star is like by its mass, and the Sun by its age: how large, hot, bright and long-lived a star of a mass is.
 */

import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { SUN_LIFE } from "./star-data.ts";

/** The Sun's surface, in kelvins. */
export const SUN_HEAT = 5772;

export interface StarOf {
  /** Kelvins. */
  readonly heat: number;
  /** Across, where the Sun is 1. */
  readonly wide: number;
  /** All its light, where the Sun's is 1. */
  readonly bright: number;
  /** How long its hydrogen lasts, in millions of years. */
  readonly lasts: number;
}

/** How bright a star on the main sequence is, by its mass, in six pieces (Eker and others 2018, table 4). */
const BRIGHT: readonly (readonly [number, number, number])[] = [
  [0.45, 2.028, -0.976],
  [0.72, 4.572, -0.102],
  [1.05, 5.743, -0.007],
  [2.4, 4.329, 0.01],
  [7, 3.967, 0.093],
  [Infinity, 2.865, 1.105],
];
/** How long hydrogen lasts in the core, by Hurley, Pols and Tout's formula (2000), in millions of years. */
const LASTS: readonly (readonly [number, number])[] = [
  [0.2, 914_012],
  [0.3, 403_716],
  [0.4, 219_924],
  [0.5, 128_762],
  [0.6, 75_741],
  [0.7, 44_344],
  [0.8, 26_518],
  [0.9, 16_612],
  [1, 11_003],
  [1.1, 7684.5],
  [1.25, 4869.9],
  [1.5, 2729.2],
  [2, 1164.2],
  [3, 377.5],
  [5, 104.2],
  [8, 37.4],
  [12, 17.9],
  [20, 8.8],
  [30, 6],
];
const MASSES = [0.2, 30] as const;
/** The logarithm of a star's light by that of its mass. The pieces as published step down by up to an eighth where they meet, so each passes into the next over a tenth of a step of ten. */
const lightBy = (lm: number): number =>
  BRIGHT.slice(1).reduce(
    (so, [, slope, from], i) =>
      lerp(
        so,
        slope * lm + from,
        clamp((lm - libm.log10(BRIGHT[i]![0])) / 0.1 + 0.5),
      ),
    BRIGHT[0]![1] * lm + BRIGHT[0]![2],
  );

/** A star in the long middle of its life, by its mass, where the Sun's is 1, from 0.2 to 30. */
export function starOf(mass: number): StarOf {
  const m = clamp(mass, ...MASSES);
  const lm = libm.log10(m);
  const bright = libm.pow(10, lightBy(lm));
  // Under 1.5 Suns the width was measured and the heat follows from it;
  // over that, the other way around, and near it they are blended. Light goes as width squared times
  // the fourth power of heat.
  const i = LASTS.findIndex(([at]) => at >= m);
  const [a, b] = [LASTS[Math.max(0, i - 1)]!, LASTS[i]!];
  const u = a === b ? 0 : (lm - libm.log10(a[0])) / libm.log10(b[0] / a[0]);
  const lasts = libm.pow(10, lerp(libm.log10(a[1]), libm.log10(b[1]), u));
  const narrow = 0.438 * m * m + 0.479 * m + 0.075;
  const hot = libm.pow(10, -0.17 * lm * lm + 0.888 * lm + 3.671);
  const heat = lerp(heatOf(bright, narrow), hot, clamp((m - 1.3) / 0.4));
  return { wide: widthOf(bright, heat), bright, lasts, heat };
}
/** How wide a star of a brightness and a heat is, where the Sun is 1. */
export const widthOf = (bright: number, heat: number): number => {
  const t = SUN_HEAT / heat;
  return libm.pow(bright, 0.5) * t * t;
};
const heatOf = (bright: number, wide: number): number =>
  SUN_HEAT * libm.pow(bright / (wide * wide), 0.25);

/** The Sun at an age in billions of years: its light where today's is 1, its heat in kelvins, and its width where today's is 1. */
export function sunAt(age: number): {
  readonly bright: number;
  readonly heat: number;
  readonly wide: number;
} {
  const t = clamp(age, 0, SUN_LIFE.at(-1)![0]);
  const i = Math.max(
    1,
    SUN_LIFE.findIndex(([at]) => at >= t),
  );
  const [a, b] = [SUN_LIFE[i - 1]!, SUN_LIFE[i]!];
  const u = (t - a[0]) / (b[0] - a[0]);
  const between = (k: 1 | 2): number =>
    libm.pow(10, lerp(libm.log10(a[k]), libm.log10(b[k]), u));
  const [bright, heat] = [between(1), between(2)];
  return { bright, heat, wide: widthOf(bright, heat) };
}
