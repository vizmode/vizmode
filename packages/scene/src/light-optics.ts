/**
 * What light does, worked out (notebooks/assets.md, "Light and color"):
 * how it bends and bounces, what air does to sunlight, what the eye makes
 * of it, and the color of a screen that comes nearest. light.ts draws
 * every ray and every color from here, and none by eye.
 */

import { formatColor } from "./color.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;

// ----- Sunlight and the eye ---------------------------------------------------------------------------------------

/**
 * By wavelength in nanometers: the Sun's light above the air, in watts to
 * a square meter and nanometer, as the mean over 10 nm of the TSIS-1
 * reference spectrum; and how strongly the eye's L, M and S cones
 * respond, by Stockman and Rider's formulae for the standard observer; and
 * how much of it one molecule of ozone takes in, at 223 K, in 1e-23 square
 * centimeters (Serdyuchenko and others).
 */
export const MEASURED = [
  [380, 0.995, 0.0002, 0.0002, 0.0031, 0.1632],
  [390, 1.046, 0.0007, 0.0006, 0.0122, 0.3547],
  [400, 1.488, 0.0026, 0.0024, 0.0604, 0.9208],
  [410, 1.743, 0.0087, 0.0088, 0.2329, 2.018],
  [420, 1.762, 0.0188, 0.0223, 0.5434, 3.866],
  [430, 1.605, 0.029, 0.0405, 0.8161, 6.815],
  [440, 1.862, 0.0403, 0.0648, 0.9891, 12.74],
  [450, 2.026, 0.0504, 0.0881, 0.9395, 16.7],
  [460, 2.075, 0.066, 0.1185, 0.7922, 31.79],
  [470, 2.049, 0.0996, 0.1755, 0.6386, 36.89],
  [480, 2.085, 0.1416, 0.2384, 0.4058, 68.11],
  [490, 1.938, 0.1941, 0.3075, 0.2161, 77.33],
  [500, 1.962, 0.2915, 0.4319, 0.1158, 117.6],
  [510, 1.956, 0.4505, 0.6236, 0.0617, 153.2],
  [520, 1.844, 0.628, 0.8131, 0.0295, 178.9],
  [530, 1.904, 0.7763, 0.9407, 0.0127, 253.8],
  [540, 1.899, 0.8815, 0.9957, 0.0051, 287.4],
  [550, 1.901, 0.9521, 0.9897, 0.0019, 327.6],
  [560, 1.857, 0.9892, 0.9241, 0.0007, 386.4],
  [570, 1.852, 0.9998, 0.8102, 0.0003, 456.3],
  [580, 1.847, 0.9821, 0.6597, 0.0001, 455],
  [590, 1.792, 0.9302, 0.4929, 0.0, 442.3],
  [600, 1.777, 0.8373, 0.3344, 0.0, 502.1],
  [610, 1.73, 0.7067, 0.2061, 0.0, 469.8],
  [620, 1.677, 0.555, 0.117, 0.0, 399.1],
  [630, 1.654, 0.4034, 0.0624, 0.0, 348.9],
  [640, 1.624, 0.2694, 0.0316, 0.0, 292.4],
  [650, 1.585, 0.165, 0.0154, 0.0, 243.8],
  [660, 1.512, 0.0937, 0.0074, 0.0, 204.1],
  [670, 1.534, 0.0498, 0.0035, 0.0, 165],
  [680, 1.499, 0.0252, 0.0016, 0.0, 132.3],
  [690, 1.467, 0.0123, 0.0008, 0.0, 107.5],
  [700, 1.423, 0.0059, 0.0004, 0.0, 82.22],
  [710, 1.395, 0.0028, 0.0002, 0.0, 69.09],
  [720, 1.35, 0.0013, 0.0001, 0.0, 58.88],
  [730, 1.324, 0.0006, 0.0, 0.0, 44.74],
  [740, 1.283, 0.0003, 0.0, 0.0, 40.78],
  [750, 1.268, 0.0002, 0.0, 0.0, 39.69],
  [760, 1.242, 0.0001, 0.0, 0.0, 26.59],
  [770, 1.202, 0.0, 0.0, 0.0, 24.47],
  [780, 1.187, 0.0, 0.0, 0.0, 29.6],
] as const;
/** What a light does to the three kinds of cones. */
export type Cones = readonly [l: number, m: number, s: number];
/** A light, by how much of it there is at each wavelength. */
export type Light = (nm: number) => number;
const FIRST = MEASURED[0][0];
const STEP = 10;

const between = (nm: number, column: 1 | 2 | 3 | 4 | 5): number => {
  const at = clamp((nm - FIRST) / STEP, 0, MEASURED.length - 1);
  const i = Math.min(Math.floor(at), MEASURED.length - 2);
  return lerp(MEASURED[i]![column], MEASURED[i + 1]![column], at - i);
};
export const sunlight: Light = (nm) => between(nm, 1);
/** What the cones make of one pure wavelength. */
export const conesAt = (nm: number): Cones => [
  between(nm, 2),
  between(nm, 3),
  between(nm, 4),
];
/** What the cones make of a whole light. */
export const conesOf = (light: Light): Cones =>
  MEASURED.reduce<Cones>(
    (sum, [nm, , l, m, s]) => {
      const a = light(nm);
      return [sum[0] + a * l, sum[1] + a * m, sum[2] + a * s];
    },
    [0, 0, 0],
  );

// ----- The nearest color of a screen ------------------------------------------------------------------------------

type RGB = readonly [r: number, g: number, b: number];
/** The red, green and blue of a screen that do the same to the cones; below zero where a screen can't. */
export function screenOf([l, m, s]: Cones): RGB {
  // To the eye's standard coordinates, and to a screen's (sRGB).
  const x = 1.94735469 * l - 1.41445123 * m + 0.36476327 * s;
  const y = 0.68990272 * l + 0.34832189 * m;
  const w = 1.93485343 * s;
  return [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * w,
    -0.969266 * x + 1.8760108 * y + 0.041556 * w,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * w,
  ];
}
/** A color from amounts of red, green and blue light, which a screen's numbers only follow by a curve. */
export const hueOf = ([r, g, b]: RGB): string => {
  const shown = (v: number): number => {
    const c = clamp(v);
    return c <= 0.0031308 ? 12.92 * c : 1.055 * libm.pow(c, 1 / 2.4) - 0.055;
  };
  return formatColor([shown(r), shown(g), shown(b), 1]);
};
const brightest = (c: RGB): number => Math.max(...c, 1e-9);
const SUN = screenOf(conesOf(sunlight));
/**
 * The color of a light beside sunlight, which the eye takes for white:
 * its hue, as bright as `bright` of the brightest a screen shows.
 */
export const colorOf = (light: Light, bright = 1): string => {
  const c = screenOf(conesOf(light)).map((v, i) => v / SUN[i]!);
  const top = brightest(c as unknown as RGB);
  return hueOf([
    (bright * c[0]!) / top,
    (bright * c[1]!) / top,
    (bright * c[2]!) / top,
  ]);
};
/**
 * The nearest a screen comes to one pure wavelength. It darkens toward
 * both ends, where the eye responds less and less.
 */
export const colorAt = (nm: number): string => {
  const pure = screenOf(conesAt(nm));
  // What a screen can't take away it makes up for with a little white.
  const less = Math.min(...pure, 0);
  const c = pure.map((v) => v - 0.55 * less) as unknown as RGB;
  const top = brightest(c);
  const [l, m, s] = conesAt(nm);
  const bright = clamp(0.16 + 1.25 * libm.pow(l + m + 0.35 * s, 0.42));
  return hueOf([
    (bright * c[0]) / top,
    (bright * c[1]) / top,
    (bright * c[2]) / top,
  ]);
};

// ----- Air --------------------------------------------------------------------------------------------------------

/**
 * How much of a light clean air turns aside on its way straight down to
 * the sea, as an optical depth: Rayleigh's law, by Bodhaine and others'
 * fit. Close to one over the fourth power of the wavelength.
 */
export const airDepth = (nm: number): number => {
  const q = (nm / 1000) * (nm / 1000);
  return (
    (0.002152 * (1.0455996 - 341.29061 / q - 0.9023085 * q)) /
    (1 + 0.0027059889 / q - 85.968563 * q)
  );
};
/** How much air a light comes through, straight down being 1, with the Sun so many degrees up (Kasten and Young). */
export const airAt = (up: number): number =>
  1 / (libm.sin(up * DEG) + 0.50572 * libm.pow(up + 6.07995, -1.6364));
/** How much of a light an ozone layer of average thickness, 300 Dobson units, takes in on the way straight down. */
export const ozoneDepth = (nm: number): number =>
  between(nm, 5) * 1e-23 * 300 * 2.687e16;
/** The sunlight left after so much air, and so much of the ozone layer. */
export const passed =
  (air: number, ozone = 0): Light =>
  (nm) =>
    sunlight(nm) * libm.exp(-air * airDepth(nm) - ozone * ozoneDepth(nm));
/** The sunlight that the air overhead turns aside, which is the sky. */
export const turned: Light = (nm) => sunlight(nm) - passed(1)(nm);
/**
 * The light of a clear sky so many degrees up, with the Sun `sun` degrees
 * up: what the air along that way turns toward you, and what is left of it
 * when it gets to you. Near the horizon there is so much air that every
 * color has been turned, and the sky is pale.
 */
export const dayAt = (up: number, sun = 50): Light => {
  const [look, down] = [airAt(up), airAt(sun)];
  return (nm) => {
    const d = airDepth(nm);
    return (
      (sunlight(nm) * look * (libm.exp(-down * d) - libm.exp(-look * d))) /
      (look - down)
    );
  };
};

/** In kilometers: the Earth, how high air thins to a third, and where most of its ozone is. */
const EARTH = { round: 6371, thins: 8, ozone: [15, 35] } as const;
/** How much air and ozone are on a straight way from a place, in straight-down amounts. */
function crossed([x0, y0]: Vec, [dx, dy]: Vec): Vec {
  let [air, ozone] = [0, 0];
  // Short steps first, where the air is thick.
  for (let i = 0, at = 0; i < 72; i++) {
    const step = 2 * libm.exp(i * 0.058);
    const u = at + step / 2;
    const high = Math.hypot(x0 + dx * u, y0 + dy * u) - EARTH.round;
    air += (step * libm.exp(-high / EARTH.thins)) / EARTH.thins;
    ozone +=
      high > EARTH.ozone[0] && high < EARTH.ozone[1]
        ? step / (EARTH.ozone[1] - EARTH.ozone[0])
        : 0;
    at += step;
  }
  return [air, ozone];
}
/** How much air and ozone the light of a Sun on the horizon comes through. */
export const SUNSET: Vec = crossed([0, EARTH.round], [1, 0]);
/**
 * The light of the sky so many degrees up, over a Sun that is setting: for
 * each stretch of air along the way, the sunlight that gets there, past the
 * Earth's round side and through its ozone, and what of it gets to you.
 * Light turned aside more than once is left out.
 */
export function duskAt(up: number): Light {
  const way: Vec = [libm.cos(up * DEG), libm.sin(up * DEG)];
  const pieces: (readonly [weight: number, air: number, ozone: number])[] = [];
  let air = 0;
  for (let i = 0, at = 0; i < 44; i++) {
    const step = 1.2 * libm.exp(i * 0.085);
    const u = at + step / 2;
    const p: Vec = [way[0] * u, EARTH.round + way[1] * u];
    const weight =
      (step * libm.exp(-(Math.hypot(...p) - EARTH.round) / EARTH.thins)) /
      EARTH.thins;
    const sun = crossed(p, [1, 0]);
    pieces.push([weight, sun[0] + air + weight / 2, sun[1]]);
    air += weight;
    at += step;
  }
  return (nm) => {
    const [d, o] = [airDepth(nm), ozoneDepth(nm)];
    return (
      sunlight(nm) *
      d *
      pieces.reduce((sum, [w, a, z]) => sum + w * libm.exp(-a * d - z * o), 0)
    );
  };
}

// ----- Bending and bouncing ---------------------------------------------------------------------------------------

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1];
const along = (p: Vec, d: Vec, k: number): Vec => [
  p[0] + d[0] * k,
  p[1] + d[1] * k,
];
/** A direction after a mirror that faces `n`. */
export const bounce = (d: Vec, n: Vec): Vec => along(d, n, -2 * dot(d, n));
/**
 * A direction after a surface that faces `n`, against the light, by
 * Snell's law, where `ratio` is the index it leaves over the one it
 * enters; nothing when none of it gets through.
 */
export function bend(d: Vec, n: Vec, ratio: number): Vec | undefined {
  const c = -dot(d, n);
  const k = 1 - ratio * ratio * (1 - c * c);
  return k < 0
    ? undefined
    : [
        ratio * d[0] + (ratio * c - Math.sqrt(k)) * n[0],
        ratio * d[1] + (ratio * c - Math.sqrt(k)) * n[1],
      ];
}
const sellmeier =
  (terms: readonly Vec[]) =>
  (nm: number): number => {
    const q = (nm / 1000) * (nm / 1000);
    return Math.sqrt(
      1 + terms.reduce((sum, [b, c]) => sum + (b * q) / (q - c), 0),
    );
  };
/** How many times slower light goes in water of 20 °C than in empty space (Daimon and Masumura). */
export const water = sellmeier([
  [5.684027565e-1, 5.101829712e-3],
  [1.726177391e-1, 1.821153936e-2],
  [2.086189578e-2, 2.620722293e-2],
  [1.130748688e-1, 1.069792721e1],
]);
/** The same in a heavy glass that spreads colors well, Schott's N-SF11. */
export const flint = sellmeier([
  [1.73759695, 0.013188707],
  [0.313747346, 0.0623068142],
  [1.89878101, 155.23629],
]);

/** A ray through a round drop of radius 1 at the origin: where it touches the drop, and the way it leaves. */
export interface DropRay {
  readonly at: readonly Vec[];
  readonly out: Vec;
}
/** A ray going right that meets the drop `high` above its middle, and bounces inside so many times. */
export function throughDrop(
  high: number,
  nm: number,
  bounces: number,
): DropRay {
  const n = water(nm);
  const first: Vec = [-Math.sqrt(1 - high * high), high];
  let d = bend([1, 0], first, 1 / n)!;
  const at: Vec[] = [first];
  for (let i = 0; i <= bounces; i++) {
    const p = at[at.length - 1]!;
    const q = along(p, d, -2 * dot(p, d));
    at.push(q);
    if (i < bounces) {
      d = bounce(d, [-q[0], -q[1]]);
    }
  }
  const last = at[at.length - 1]!;
  return { at, out: bend(d, [-last[0], -last[1]], n)! };
}
/** How far from the point opposite the Sun a ray that left a drop is seen, in degrees. */
export const seenAt = ({ out }: DropRay): number =>
  libm.acos(clamp(-out[0], -1, 1)) / DEG;
/** Where on the drop the rays crowd together, for a bow of one bounce or of two. */
export const crowdAt = (nm: number, bounces: 1 | 2): number => {
  const n = water(nm);
  const k = (bounces + 1) * (bounces + 1);
  return Math.sqrt((k - n * n) / (k - 1));
};
/** How far from the point opposite the Sun a color's bow is, in degrees. */
export const bowAt = (nm: number, bounces: 1 | 2): number =>
  seenAt(throughDrop(crowdAt(nm, bounces), nm, bounces));

/** What share of a light bounces off where it meets water, or leaves it, at these slants in air and in water. */
function shareBack(air: number, inside: number, n: number): number {
  const [a, b] = [libm.cos(air), libm.cos(inside)];
  const s = (a - n * b) / (a + n * b);
  const p = (b - n * a) / (b + n * a);
  return (s * s + p * p) / 2;
}
/** Degrees between two places of `BOW_LIGHT`, and how many there are. */
export const BOW_EACH = 0.1;
const BOW_MANY = 600;
/**
 * The red, green and blue light that round drops send from each tenth of a
 * degree around the point opposite the Sun, up to 60 degrees, by one bounce
 * inside and by two, where sunlight on all of them would be white. Rays of
 * every color are sent in all over a drop, each keeps what every surface
 * leaves it, and the Sun is as wide as it is. Nothing here knows where a
 * bow should be.
 */
export const bowLight = (() => {
  let made: readonly RGB[] | undefined;
  return (): readonly RGB[] => {
    if (made !== undefined) {
      return made;
    }
    const sum = Array.from({ length: BOW_MANY }, (): number[] => [0, 0, 0]);
    const white = screenOf(conesOf(sunlight));
    const rays = 700;
    // The Sun's disk, half a degree wide, as five strips of it.
    const disk = [
      [-0.2, 0.15],
      [-0.1, 0.22],
      [0, 0.26],
      [0.1, 0.22],
      [0.2, 0.15],
    ] as const;
    for (const [nm] of MEASURED) {
      const cones = conesAt(nm);
      const light = sunlight(nm);
      const rgb = screenOf([
        cones[0] * light,
        cones[1] * light,
        cones[2] * light,
      ]);
      const n = water(nm);
      for (let i = 0; i < rays; i++) {
        const high = (i + 0.5) / rays;
        const [air, inside] = [libm.asin(high), libm.asin(high / n)];
        const back = shareBack(air, inside, n);
        const through = (1 - back) * (1 - back);
        for (const bounces of [1, 2] as const) {
          // How far the ray has turned in all, and where it is seen.
          const turned = 2 * (air - inside) + bounces * (Math.PI - 2 * inside);
          const seen = Math.abs(Math.PI - (turned % (2 * Math.PI))) / DEG;
          const sent =
            (2 * high * through * (bounces === 1 ? back : back * back)) / rays;
          for (const [off, share] of disk) {
            const k = Math.floor((seen + off) / BOW_EACH);
            if (k >= 0 && k < BOW_MANY) {
              // Spread over a ring of the sky, which is wider farther out.
              const thin =
                (sent * share) / libm.sin((k + 0.5) * BOW_EACH * DEG);
              for (const c of [0, 1, 2] as const) {
                sum[k]![c] = sum[k]![c]! + (thin * rgb[c]) / white[c];
              }
            }
          }
        }
      }
    }
    made = sum as unknown as readonly RGB[];
    return made;
  };
})();

/** Where a light `deep` under water has to leave it, sideways from there, to reach an eye `far` away and `high` up. */
export function leavesAt(deep: number, far: number, high: number): number {
  const n = water(589);
  let [lo, hi] = [0, far];
  for (let i = 0; i < 60; i++) {
    const x = (lo + hi) / 2;
    const below = x / Math.hypot(x, deep);
    const above = (far - x) / Math.hypot(far - x, high);
    if (n * below < above) {
      lo = x;
    } else {
      hi = x;
    }
  }
  return (lo + hi) / 2;
}
/** Where that light seems to come from: how far sideways of the real place, toward the eye, and how deep. */
export function seemsAt(deep: number, far: number, high: number): Vec {
  // Two rays a hair apart, carried back until they cross.
  const ray = (x: number): { x: number; slope: number } => {
    const s = (water(589) * x) / Math.hypot(x, deep);
    return { x, slope: s / Math.sqrt(1 - s * s) };
  };
  const x = leavesAt(deep, far, high);
  const [a, b] = [ray(x - 1e-4), ray(x + 1e-4)];
  const d = (b.x - a.x) / (b.slope - a.slope);
  return [x - ray(x).slope * d, d];
}

/** Where a thin lens makes its image, for a thing so far before it: farther behind it than 0, or before it. */
export const imageAt = (away: number, focus: number): number =>
  1 / (1 / focus - 1 / away);

/** How bright the bands behind two slits are at `x`, where bands are 1 apart and each slit alone spreads over `wide` of them. */
export const bandsAt = (x: number, wide: number): number => {
  const c = libm.cos(Math.PI * x);
  const a = (Math.PI * x) / wide;
  const s = Math.abs(a) < 1e-9 ? 1 : libm.sin(a) / a;
  return c * c * s * s;
};
