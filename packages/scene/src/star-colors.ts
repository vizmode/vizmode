/** The color of a star by its heat, as an eye in space would see it. */

import { mix } from "./draw.ts";

/**
 * What a star's light looks like from space, by the temperature of its
 * surface in kelvins: the linear red, green and blue of Harre and Heller
 * (2021, table 5), encoded for a screen.
 */
export const LIGHT: readonly (readonly [number, string])[] = [
  [2300, "#ffba6a"],
  [2400, "#ffbf75"],
  [2600, "#ffcc8a"],
  [2800, "#ffd391"],
  [3000, "#ffd192"],
  [3200, "#ffd195"],
  [3400, "#ffd198"],
  [3600, "#ffd19b"],
  [3800, "#ffd19f"],
  [4000, "#ffd1a4"],
  [4200, "#ffd5ac"],
  [4400, "#ffd9b6"],
  [4600, "#ffdfc1"],
  [4800, "#ffe5cb"],
  [5000, "#ffead4"],
  [5200, "#ffeedd"],
  [5400, "#fff2e5"],
  [5600, "#fff5ed"],
  [5800, "#fff7f4"],
  [6000, "#fff9fb"],
  [6200, "#faf7ff"],
  [6400, "#f3f2ff"],
  [6600, "#edeeff"],
  [6800, "#e7eaff"],
  [7000, "#e2e7ff"],
  [7600, "#d6dfff"],
  [8200, "#c8d6ff"],
  [9000, "#bfcfff"],
  [10000, "#b8caff"],
  [11000, "#b4c7ff"],
  [12000, "#b2c6ff"],
  [14000, "#afc3ff"],
  [17000, "#abc1ff"],
  [20000, "#a8bfff"],
  [25000, "#a6bdff"],
  [30000, "#a3bbff"],
  [40000, "#a1b9ff"],
  [55000, "#a2baff"],
];

/** The color of a star's light by its surface's temperature in kelvins, as an eye in space would see it. */
export function lightOf(kelvins: number): string {
  const [first, last] = [LIGHT[0]!, LIGHT.at(-1)!];
  if (kelvins <= first[0]) {
    return first[1];
  }
  if (kelvins >= last[0]) {
    return last[1];
  }
  const i = LIGHT.findIndex(([t]) => t > kelvins);
  const [a, b] = [LIGHT[i - 1]!, LIGHT[i]!];
  return mix(a[1], b[1], (kelvins - a[0]) / (b[0] - a[0]));
}
