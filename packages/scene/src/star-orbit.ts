/**
 * The star S2, which goes around the black hole at the middle of our
 * galaxy every 16 years: where it is in the sky, how far out, and how
 * fast, by the orbit the GRAVITY Collaboration measured (2020, table E.1).
 */

import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";

const RAD = Math.PI / 180;
/** Half the long way across in thousandths of an arcsecond; how long a shape; its lean, its turn and where it is nearest, in degrees; that moment, as a year. */
export const S2 = {
  half: 125.058,
  long: 0.884649,
  lean: 134.567,
  turn: 228.171,
  near: 66.263,
  at: 2018.379,
  /** Times the Sun's mass, and parsecs away. */
  mass: 4.261e6,
  away: 8246.7,
} as const;
/** Half its long way across, in times Earth's distance from the Sun. */
export const S2_HALF = (S2.half * S2.away) / 1000;
/** Once around, in years: Kepler's third law. */
export const S2_YEARS = libm.pow((S2_HALF * S2_HALF * S2_HALF) / S2.mass, 0.5);

/** Where S2 is in a year: in the sky from the black hole, in thousandths of an arcsecond east and north, how far out in times Earth's distance, and how fast in kilometers a second. */
export function s2At(year: number): {
  readonly sky: Vec;
  readonly far: number;
  readonly fast: number;
} {
  const e = S2.long;
  const turns = (year - S2.at) / S2_YEARS;
  const mean = 2 * Math.PI * (turns - Math.round(turns));
  let E = mean + (mean < 0 ? -e : e) * 0.8;
  for (let i = 0; i < 30; i++) {
    E -= (E - e * libm.sin(E) - mean) / (1 - e * libm.cos(E));
  }
  const x = libm.cos(E) - e;
  const y = libm.pow(1 - e * e, 0.5) * libm.sin(E);
  const [cw, sw] = [libm.cos(S2.near * RAD), libm.sin(S2.near * RAD)];
  const [cn, sn] = [libm.cos(S2.turn * RAD), libm.sin(S2.turn * RAD)];
  const ci = libm.cos(S2.lean * RAD);
  const north = x * (cw * cn - sw * sn * ci) + y * (-sw * cn - cw * sn * ci);
  const east = x * (cw * sn + sw * cn * ci) + y * (-sw * sn + cw * cn * ci);
  const far = S2_HALF * (1 - e * libm.cos(E));
  // 29.785 is Earth's own speed, and the Sun's mass its pull at Earth.
  const fast = 29.785 * libm.pow(S2.mass * (2 / far - 1 / S2_HALF), 0.5);
  return { sky: [S2.half * east, S2.half * north], far, fast };
}
