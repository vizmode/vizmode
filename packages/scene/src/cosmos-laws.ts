/**
 * What Cosmos is worked out from (cosmos.ts): how the universe grows, the
 * color of something hot, how fast a galaxy turns, how small unevenness
 * grows into a web, and two galaxies falling together. The numbers they
 * take are measured ones (sources.ts).
 */

import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";

// ----- How it grows -----------------------------------------------------------------------------------

/** What the universe is made of today, as shares, and how fast it grows, in kilometers a second for each million parsecs: Planck 2018. Light and neutrinos follow from the afterglow's heat. */
export const TODAY = { grows: 67.4, matter: 0.315, light: 9.2e-5 } as const;
export const DARK = 1 - TODAY.matter - TODAY.light;
export const LIGHT_SPEED = 299_792.458;
/** Light years in a parsec. */
export const PARSEC = 3.261_56;
/** A billion years, times a kilometer a second for each million parsecs. */
const AGES = 977.792;

export interface Made {
  readonly matter: number;
  readonly light: number;
  readonly dark: number;
}
const MADE: Made = { matter: TODAY.matter, light: TODAY.light, dark: DARK };
/** How fast it grew when it was `a` of today's size, where today's rate is 1. */
export const rateAt = (a: number, of: Made = MADE): number =>
  Math.sqrt(
    of.light / (a * a * a * a) +
      of.matter / (a * a * a) +
      of.dark +
      (1 - of.light - of.matter - of.dark) / (a * a),
  );
/** A sum over the logarithm of size, from `from` to `to`, by Simpson's rule. */
const summed = (
  from: number,
  to: number,
  of: (a: number) => number,
  n = 400,
): number => {
  const [p, q] = [libm.log(from), libm.log(to)];
  const h = (q - p) / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    sum +=
      (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2) * of(libm.exp(p + i * h));
  }
  return (sum * h) / 3;
};
/** How old it was at that size, in billions of years. */
export const ageAt = (a: number): number =>
  (AGES / TODAY.grows) * summed(1e-10, a, (s) => 1 / rateAt(s));
/** How far off now a thing is whose light set out at that size, in billions of light years. */
export const farNow = (a: number): number =>
  (AGES / TODAY.grows) * summed(a, 1, (s) => 1 / (s * rateAt(s)));
/** How dim a standard candle looks once its light is stretched by `z`, in magnitudes, if the universe is made so, and for a growth of 70. */
export const dimAt = (z: number, of: Made = MADE): number => {
  const a = 1 / (1 + z);
  const open = 1 - of.light - of.matter - of.dark;
  const d = summed(a, 1, (s) => 1 / (s * rateAt(s, of)), 200);
  const root = Math.sqrt(Math.abs(open));
  const far = open > 1e-9 ? libm.sinh(root * d) / root : d;
  return 25 + 5 * libm.log10((LIGHT_SPEED / 70) * far * (1 + z));
};
/** Universes to hold the supernovae against: today's, and one of matter alone. */
export const MODELS = {
  ours: MADE,
  noDark: { matter: 1, light: 0, dark: 0 },
  empty: { matter: 0, light: 0, dark: 0 },
} as const;

// ----- Something hot -----------------------------------------------------------------------------------

/** How bright a thing with no color of its own glows at `waves` to a centimeter, in megajanskys a steradian, at a heat in kelvins: Planck's law. */
export const glows = (waves: number, kelvins: number): number =>
  // 2hc and hc/k, in those units.
  (39.7289 * waves * waves * waves) /
  (libm.exp((1.438_777 * waves) / kelvins) - 1);

// ----- A galaxy turning ---------------------------------------------------------------------------------

const PULL = 4.300_91e-6;
/** Andromeda's stars and its dark halo, in suns and kiloparsecs, as fitted by Zhang and others 2024: the middles of their ranges. */
export const ANDROMEDA = {
  bulge: { mass: libm.pow(10, 10.57), size: 0.84 },
  disk: { mass: libm.pow(10, 10.86), a: 5.77, b: 0.55 },
  halo: { mass: 1.14e12, reach: 220, gathered: libm.pow(10, 0.94) },
} as const;
/** How fast its stars alone would have things go around `r` kiloparsecs out, in kilometers a second. */
export const byStars = (r: number): number => {
  const { bulge, disk } = ANDROMEDA;
  const s = r + bulge.size;
  const w = disk.a + disk.b;
  const q = Math.sqrt(r * r + w * w);
  return Math.sqrt(
    PULL * ((bulge.mass * r) / (s * s) + (disk.mass * r * r) / (q * q * q)),
  );
};
/** And its dark halo alone. */
export const byHalo = (r: number): number => {
  const { mass, reach, gathered: c } = ANDROMEDA.halo;
  const g = (x: number): number => libm.log(1 + x) - x / (1 + x);
  return Math.sqrt((PULL * mass * g((c * r) / reach)) / g(c) / r);
};
/** Both, with so much of the halo, from 0 to 1. */
export const turns = (r: number, halo = 1): number => {
  const [s, d] = [byStars(r), byHalo(r)];
  return Math.sqrt(s * s + halo * d * d);
};

// ----- A web from almost nothing ------------------------------------------------------------------------

/** How much unevenness has grown by the time the universe was `a` of its size, where today is 1. */
export const grown = (a: number): number => {
  const part = (s: number): number =>
    rateAt(s) *
    summed(1e-4, s, (x) => {
      const h = x * rateAt(x);
      return x / (h * h * h);
    });
  return part(a) / part(1);
};
export const WEB = { across: 96, up: 62, waves: 90 } as const;
let slopes: Float64Array | undefined;
/** Which way each bit of matter is drawn, by a sum of waves of many lengths in fixed directions: the longer, the stronger. */
function drawn(): Float64Array {
  if (slopes !== undefined) {
    return slopes;
  }
  const { across, up, waves } = WEB;
  const out = new Float64Array(2 * across * up);
  const all = Array.from({ length: waves }, (_, i) => {
    const turn = 2 * Math.PI * hashed(i, 801);
    const k = 0.14 + 0.62 * hashed(i, 802);
    return {
      x: k * libm.cos(turn),
      y: k * libm.sin(turn),
      at: 2 * Math.PI * hashed(i, 803),
      much: 0.42 / (0.25 + 3.2 * k * k) / Math.sqrt(waves / 90),
      k,
    };
  });
  for (let j = 0; j < up; j++) {
    for (let i = 0; i < across; i++) {
      let u = 0;
      let v = 0;
      for (const w of all) {
        const s = w.much * libm.sin(w.x * i + w.y * j + w.at);
        u += (s * w.x) / w.k;
        v += (s * w.y) / w.k;
      }
      out[2 * (j * across + i)] = u;
      out[2 * (j * across + i) + 1] = v;
    }
  }
  slopes = out;
  return out;
}
/** Where each bit of matter is once unevenness has grown so much, in steps of the grid it began on: Zel'dovich's rule, which is each going straight on the way it was first drawn. */
export const webAt = (much: number): (readonly [number, number])[] => {
  const s = drawn();
  const { across, up } = WEB;
  return Array.from({ length: across * up }, (_, n) => [
    // A little off its grid, so that the grid doesn't show where it is thin.
    (n % across) + 0.8 * (hashed(n, 804) - 0.5) + much * s[2 * n]!,
    Math.floor(n / across) +
      0.8 * (hashed(n, 805) - 0.5) +
      much * s[2 * n + 1]!,
  ]);
};

// ----- Two galaxies meeting ------------------------------------------------------------------------------

/** One way the Milky Way and Andromeda could meet: their masses in suns, how far apart they are and how fast they close now, and how much sideways. */
export const MEETING = {
  ours: { mass: 1.0e12, core: 32, disk: 17, stars: 850 },
  theirs: { mass: 1.3e12, core: 36, disk: 24, stars: 1150 },
  apart: 780,
  closing: 110,
  sideways: 22,
  long: 10,
  tick: 0.005,
  every: 10,
} as const;
const KMS = 1.022_71;
export interface Met {
  /** Where each galaxy's middle is, then each of its stars, x and y in turn, in kiloparsecs. */
  readonly frames: readonly Float32Array[];
  /** How far apart the middles are in each. */
  readonly apart: readonly number[];
}
let met: Met | undefined;
/** The whole fall, worked out once: two soft masses that pull each other and drag where they pass through, and stars with no mass of their own that follow both. */
export function meeting(): Met {
  if (met !== undefined) {
    return met;
  }
  const { ours, theirs, apart, closing, sideways, long, tick, every } = MEETING;
  const g = PULL * KMS * KMS;
  // A soft mass's pull over distance, by distance: Hernquist's.
  const pull = (mass: number, core: number, d: number): number =>
    (g * mass) / (d * (d + core) * (d + core));
  const total = ours.mass + theirs.mass;
  const share = [theirs.mass / total, ours.mass / total] as const;
  const at = [-apart * share[0], 0, apart * share[1], 0];
  const go = [
    closing * KMS * share[0],
    -sideways * KMS * share[0],
    -closing * KMS * share[1],
    sideways * KMS * share[1],
  ];
  const n = ours.stars + theirs.stars;
  const p = new Float64Array(2 * n);
  const v = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    const k = i < ours.stars ? 0 : 1;
    const of = k === 0 ? ours : theirs;
    const r = 1.2 + of.disk * libm.pow(hashed(i, 811), 0.75);
    const turn = 2 * Math.PI * hashed(i, 812);
    const fast = Math.sqrt(pull(of.mass, of.core, r)) * r;
    const way = k === 0 ? -1 : 1;
    p[2 * i] = at[2 * k]! + r * libm.cos(turn);
    p[2 * i + 1] = at[2 * k + 1]! + r * libm.sin(turn);
    v[2 * i] = go[2 * k]! - way * fast * libm.sin(turn);
    v[2 * i + 1] = go[2 * k + 1]! + way * fast * libm.cos(turn);
  }
  const frames: Float32Array[] = [];
  const gaps: number[] = [];
  const ticks = Math.round(long / tick);
  for (let s = 0; s <= ticks; s++) {
    const dx = at[2]! - at[0]!;
    const dy = at[3]! - at[1]!;
    const d = Math.sqrt(dx * dx + dy * dy) + 1e-6;
    if (s % every === 0) {
      const f = new Float32Array(4 + 2 * n);
      f.set(at);
      f.set(p, 4);
      frames.push(f);
      gaps.push(d);
    }
    // Each pulls the other, by what of its mass is inside, and passing through slows both.
    const join = (ours.core + theirs.core) / 1.3;
    const a = (g * total) / (d * (d + join) * (d + join));
    const drag = 2.1 / (1 + (d / 46) * (d / 46));
    const [ux, uy] = [go[2]! - go[0]!, go[3]! - go[1]!];
    for (const k of [0, 1] as const) {
      const sign = k === 0 ? 1 : -1;
      go[2 * k]! += sign * share[k] * (a * dx + drag * ux) * tick;
      go[2 * k + 1]! += sign * share[k] * (a * dy + drag * uy) * tick;
      at[2 * k]! += go[2 * k]! * tick;
      at[2 * k + 1]! += go[2 * k + 1]! * tick;
    }
    for (let i = 0; i < n; i++) {
      let ax = 0;
      let ay = 0;
      for (const k of [0, 1] as const) {
        const of = k === 0 ? ours : theirs;
        const ex = at[2 * k]! - p[2 * i]!;
        const ey = at[2 * k + 1]! - p[2 * i + 1]!;
        const q = pull(of.mass, of.core, Math.sqrt(ex * ex + ey * ey) + 0.4);
        ax += q * ex;
        ay += q * ey;
      }
      v[2 * i]! += ax * tick;
      v[2 * i + 1]! += ay * tick;
      p[2 * i]! += v[2 * i]! * tick;
      p[2 * i + 1]! += v[2 * i + 1]! * tick;
    }
  }
  met = { frames, apart: gaps };
  return met;
}
/** Where all are after so many billions of years. */
export function metAt(t: number): { all: Float32Array; apart: number } {
  const { frames, apart } = meeting();
  const at = Math.max(
    0,
    Math.min(frames.length - 1, t / (MEETING.tick * MEETING.every)),
  );
  const i = Math.min(frames.length - 2, Math.floor(at));
  const k = at - i;
  const [a, b] = [frames[i]!, frames[i + 1]!];
  return {
    all: a.map((v, j) => v + (b[j]! - v) * k),
    apart: apart[i]! + (apart[i + 1]! - apart[i]!) * k,
  };
}
