/**
 * Where the eight planets are on a day, by the formula and elements that
 * NASA's Jet Propulsion Laboratory gives for 1800 to 2050 ("Approximate
 * Positions of the Planets", table 1): a slowly changing ellipse each.
 * It is good to a fifth of a degree at the worst, for Saturn.
 *
 * Days are counted from the midnight, Greenwich, that begins 1 January
 * 2027, as day 0. Places are in astronomical units from the Sun, in the
 * plane of Earth's orbit, x toward the March equinox and z north.
 */

import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import { RAD } from "./sphere.ts";

const sin = (deg: number): number => libm.sin(deg * RAD);
const cos = (deg: number): number => libm.cos(deg * RAD);

/** Days from noon on 1 January 2000 to day 0. */
const EPOCH = 9861.5;
/** The days that the elements are for: 1800 to 2050. */
export const FIRST_DAY = -82_910;
export const LAST_DAY = 8_400;

type Six = readonly [number, number, number, number, number, number];
/** Half the long axis, eccentricity, inclination, mean longitude, longitude of the nearest point, and of the node; then each one's change in a century. */
export const ELEMENTS = {
  mercury: [
    [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    [3.7e-7, 1.906e-5, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  ],
  venus: [
    [
      0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718,
      76.67984255,
    ],
    [3.9e-6, -4.107e-5, -7.889e-4, 58517.81538729, 0.00268329, -0.27769418],
  ],
  earth: [
    [1.00000261, 0.01671123, -1.531e-5, 100.46457166, 102.93768193, 0],
    [5.62e-6, -4.392e-5, -0.01294668, 35999.37244981, 0.32327364, 0],
  ],
  mars: [
    [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    [1.847e-5, 7.882e-5, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  ],
  jupiter: [
    [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    [
      -1.1607e-4, -1.3253e-4, -0.00183714, 3034.74612775, 0.21252668,
      0.20469106,
    ],
  ],
  saturn: [
    [
      9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831,
      113.66242448,
    ],
    [
      -0.0012506, -5.0991e-4, 0.00193609, 1222.49362201, -0.41897216,
      -0.28867794,
    ],
  ],
  uranus: [
    [
      19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763,
      74.01692503,
    ],
    [-0.00196176, -4.397e-5, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
  ],
  neptune: [
    [
      30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227,
      131.78422574,
    ],
    [2.6291e-4, 5.105e-5, 3.5372e-4, 218.45945325, -0.32241464, -0.00508664],
  ],
} as const satisfies Readonly<Record<string, readonly [Six, Six]>>;
export type PlanetName = keyof typeof ELEMENTS;
export const PLANET_NAMES = Object.keys(ELEMENTS) as PlanetName[];

export type Place = readonly [x: number, y: number, z: number];

/** A point of an orbit, by how far around it the mean says, in degrees. */
function onEllipse([a, e, i, , peri, node]: Six, mean: number): Place {
  const m = mean - 360 * Math.round(mean / 360);
  let u = m + (e / RAD) * sin(m);
  for (let k = 0; k < 9; k++) {
    u -= (u - (e / RAD) * sin(u) - m) / (1 - e * cos(u));
  }
  const x = a * (cos(u) - e);
  const y = a * Math.sqrt(1 - e * e) * sin(u);
  const w = peri - node;
  const [p, q] = [x * cos(w) - y * sin(w), x * sin(w) + y * cos(w)];
  return [
    p * cos(node) - q * cos(i) * sin(node),
    p * sin(node) + q * cos(i) * cos(node),
    q * sin(i),
  ];
}
const elementsOn = (name: PlanetName, day: number): Six => {
  const t = (EPOCH + day) / 36525;
  const [at, rate] = ELEMENTS[name];
  return at.map((v, i) => v + rate[i]! * t) as unknown as Six;
};
/** Where a planet is on a day. */
export function planetOn(name: PlanetName, day: number): Place {
  const six = elementsOn(name, day);
  return onEllipse(six, six[3] - six[4]);
}
/** A planet's whole orbit, as it is now, from above. */
export function orbitOf(name: PlanetName, n = 120): Vec[] {
  const six = elementsOn(name, 0);
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const [x, y] = onEllipse(six, (360 * i) / n);
    return [x, y];
  });
}
/** Another body's place on an ellipse that doesn't change, from its nearest point to the Sun. */
export const bodyAt = (six: Six, mean: number): Place => onEllipse(six, mean);

/** A direction around the Sun, or around the sky, from 0 up to 360. */
export const wayTo = ([x, y]: readonly [
  number,
  number,
  ...number[],
]): number => {
  const a = libm.atan2(y, x) / RAD;
  return a < 0 ? a + 360 : a;
};
/** Where a planet is in Earth's sky: along the Sun's path and above it, in degrees, and how far away. */
export function fromEarth(
  name: PlanetName,
  day: number,
): { readonly along: number; readonly above: number; readonly far: number } {
  const p = planetOn(name, day);
  const e = planetOn("earth", day);
  const d: Place = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
  return {
    along: wayTo(d),
    above: libm.atan2(d[2], Math.hypot(d[0], d[1])) / RAD,
    far: Math.hypot(...d),
  };
}
/** The narrowest slice around the Sun that holds all eight, where it starts and how wide it is, in degrees. */
export function slice(day: number): {
  readonly from: number;
  readonly wide: number;
} {
  const ways = PLANET_NAMES.map((n) => wayTo(planetOn(n, day))).toSorted(
    (a, b) => a - b,
  );
  let [gap, from] = [0, 0];
  ways.forEach((w, i) => {
    const next = ways[(i + 1) % ways.length]!;
    const g = (next - w + 360) % 360;
    if (g > gap) {
      [gap, from] = [g, next];
    }
  });
  return { from, wide: 360 - gap };
}

/** A day as a date, by the calendar used since 1800: its year, month from 1, and day. */
export function dateOf(day: number): { y: number; m: number; d: number } {
  // Days to a date, as Fliegel and Van Flandern count them.
  let l = Math.floor(day) + 2_461_407 + 68_569;
  const n = Math.floor((4 * l) / 146_097);
  l -= Math.floor((146_097 * n + 3) / 4);
  const i = Math.floor((4000 * (l + 1)) / 1_461_001);
  l = l - Math.floor((1461 * i) / 4) + 31;
  const j = Math.floor((80 * l) / 2447);
  const d = l - Math.floor((2447 * j) / 80);
  const k = Math.floor(j / 11);
  return { y: 100 * (n - 49) + i + k, m: j + 2 - 12 * k, d };
}
