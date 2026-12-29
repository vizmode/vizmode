/**
 * A right knee cut through from side to side and seen from the front, in
 * millimeters: across, from the person's right, and up. The bones and the
 * menisci are the Human Reference Atlas's male knee (its model
 * 3d-vh-m-knee-r, CC BY 4.0), cut 20 mm behind the model's middle and
 * turned 9.5 degrees so that the leg stands upright.
 */

import type { Vec } from "./geometry.ts";

/** The thigh bone's lower end, round from its outer side. */
export const FEMUR: readonly Vec[] = [
  [-36.3, 34.6],
  [-39.4, 30.1],
  [-40.3, 27.6],
  [-41.4, 22.1],
  [-41.5, 16.7],
  [-40.8, 12.6],
  [-36.9, 4.3],
  [-36.4, 1.5],
  [-36.1, -2.8],
  [-33.1, -5.7],
  [-29.2, -6.7],
  [-25.1, -6.8],
  [-21.2, -6.4],
  [-17.6, -5.2],
  [-7.6, -0.5],
  [-3.1, 3],
  [-0.1, 7.1],
  [2.9, 6.9],
  [4.8, 2.6],
  [5.1, 0.4],
  [10.4, -4.8],
  [13.1, -6.9],
  [16.1, -8.6],
  [19.6, -9.6],
  [23.7, -9.8],
  [28.9, -9.3],
  [31.8, -8.5],
  [34.1, -7],
  [43.7, 10.7],
  [46.6, 19.1],
  [47.1, 23.9],
  [46.3, 29.4],
  [45.1, 32.4],
  [42.8, 35.8],
  [40.5, 38],
  [38, 39.8],
  [-32.4, 39.8],
];
/** The shin bone's upper end, round from the middle of its top. */
export const TIBIA: readonly Vec[] = [
  [4, -3.5],
  [5.6, -3.3],
  [12.4, -8.7],
  [18.8, -11],
  [26.4, -11.4],
  [34.8, -10.9],
  [36.4, -11.8],
  [37.2, -13.4],
  [37.5, -18.2],
  [37.1, -22.3],
  [36, -27.5],
  [33.9, -33.5],
  [26, -43],
  [-30.2, -43],
  [-33, -39.6],
  [-35.3, -37.6],
  [-39.9, -32.5],
  [-42, -28],
  [-42.9, -23.1],
  [-43.1, -18],
  [-42.3, -11.5],
  [-41.1, -9.6],
  [-39, -9],
  [-26.6, -9.8],
  [-20.1, -9.4],
  [-14.3, -6.3],
  [-10.9, -3.9],
  [-7.9, -3],
  [-4.1, -4.6],
  [-1, -4.8],
];
/** Each meniscus, across the cut: from its thin inner edge to its outer one, and how tall that is. */
export const MENISCI = {
  outer: { from: -30, to: -42, tall: 4.6 },
  inner: { from: 24.4, to: 37.3, tall: 4.6 },
} as const;
