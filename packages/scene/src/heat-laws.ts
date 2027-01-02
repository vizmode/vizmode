/**
 * What Heat is worked out from (heat.ts): a box of particles that attract
 * and repel, run from a fixed start; water as it is heated; how warmth
 * goes along a rod and into a finger; and in how many ways a fixed amount
 * of energy can be shared. Each is the plainest law that does the job,
 * and the numbers for water are measured ones (sources.ts).
 */

import * as libm from "./libm.ts";

// ----- A box of particles ------------------------------------------------------------------------------

/**
 * The box: `count` particles in a box so `wide` and `tall`, each about 1
 * across, started as a crystal and warmed slowly and evenly from `cold` to
 * `hot` over `long` units of time.
 */
export const BOX = {
  count: 72,
  row: 12,
  wide: 24,
  tall: 17,
  pull: 0.09,
  cold: 0.12,
  hot: 1.05,
  long: 240,
  tick: 0.015,
  every: 10,
} as const;
/** Where two particles neither pull nor push. */
const REST = 1.122_462;

/** Numbers from 0 to 1 in a fixed order. */
const dice = (seed: number): (() => number) => {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0;
    return s / 4_294_967_296;
  };
};

/** How hard two particles push apart, over their distance, by its square: the Lennard-Jones force. */
export const pushApart = (far2: number): number => {
  const s = 1 / far2;
  const s3 = s * s * s;
  return Math.min(300, 24 * s3 * (2 * s3 - 1) * s);
};

let run: Float32Array | undefined;
/**
 * Every tenth tick of the run: x and y of each particle in turn. It is
 * worked out once, the first time it is asked for, with nothing but sums,
 * products and roots, so it comes out the same on every computer.
 */
export function boxRun(): Float32Array {
  if (run !== undefined) {
    return run;
  }
  const { count: n, row, wide, tall, pull, cold, hot, long, tick, every } = BOX;
  const roll = dice(29);
  // Three rolls stand in for a bell curve of width 1, near enough.
  const knock = (): number => 2 * (roll() + roll() + roll() - 1.5);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const u = new Float64Array(n);
  const v = new Float64Array(n);
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / row);
    x[i] = wide / 2 - (row * REST) / 2 + ((i % row) + (r % 2) / 2) * REST;
    y[i] = 0.62 + r * REST * 0.866_025_4;
    u[i] = knock() * Math.sqrt(cold);
    v[i] = knock() * Math.sqrt(cold);
  }
  let pairs: number[] = [];
  const meet = (): void => {
    pairs = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = x[i]! - x[j]!;
        const dy = y[i]! - y[j]!;
        if (dx * dx + dy * dy < 9) {
          pairs.push(i, j);
        }
      }
    }
  };
  // A wall only pushes back, as another particle would from half a width outside.
  const wall = (d: number): number => (d >= REST ? 0 : pushApart(d * d) * d);
  const forces = (): void => {
    for (let i = 0; i < n; i++) {
      fx[i] = wall(x[i]! + 0.5) - wall(wide + 0.5 - x[i]!);
      fy[i] = wall(y[i]! + 0.5) - wall(tall + 0.5 - y[i]!) - pull;
    }
    for (let k = 0; k < pairs.length; k += 2) {
      const i = pairs[k]!;
      const j = pairs[k + 1]!;
      const dx = x[i]! - x[j]!;
      const dy = y[i]! - y[j]!;
      const d2 = dx * dx + dy * dy;
      if (d2 < 6.25) {
        const f = pushApart(d2);
        fx[i]! += f * dx;
        fy[i]! += f * dy;
        fx[j]! -= f * dx;
        fy[j]! -= f * dy;
      }
    }
  };
  const ticks = Math.round(long / tick);
  const out = new Float32Array((Math.floor(ticks / every) + 1) * 2 * n);
  // The box's walls and gas warm the particles by small knocks, and slow them as much.
  const slow = 1 - 0.1 * tick;
  for (let s = 0; s <= ticks; s++) {
    if (s % every === 0) {
      const from = (s / every) * 2 * n;
      for (let i = 0; i < n; i++) {
        out[from + 2 * i] = x[i]!;
        out[from + 2 * i + 1] = y[i]!;
      }
      meet();
    }
    forces();
    const warm = cold + ((hot - cold) * s) / ticks;
    const kick = Math.sqrt(0.2 * warm * tick);
    for (let i = 0; i < n; i++) {
      u[i] = (u[i]! + fx[i]! * tick) * slow + kick * knock();
      v[i] = (v[i]! + fy[i]! * tick) * slow + kick * knock();
      x[i]! += u[i]! * tick;
      y[i]! += v[i]! * tick;
    }
  }
  run = out;
  return out;
}
/** How long a box goes on when its temperature is left alone: so short that it warms by less than 4 in 100. */
export const BOX_GOES = 10;
/** Where the particles are at a temperature from 0 to 100, a time after. */
export function boxAt(
  temperature: number,
  t = 0,
): (readonly [number, number])[] {
  const all = boxRun();
  const n = BOX.count;
  const last = all.length / (2 * n) - 1;
  // The last part of the run is kept for the time after it is at its hottest.
  const held = BOX_GOES / (BOX.tick * BOX.every);
  const at = Math.min(
    last,
    Math.max(0, temperature / 100) * (last - held) + (t / BOX_GOES) * held,
  );
  const a = Math.floor(at);
  const b = Math.min(last, a + 1);
  const k = at - a;
  return Array.from({ length: n }, (_, i) => {
    const p = 2 * (a * n + i);
    const q = 2 * (b * n + i);
    return [
      all[p]! + (all[q]! - all[p]!) * k,
      all[p + 1]! + (all[q + 1]! - all[p + 1]!) * k,
    ] as const;
  });
}
/** How many others each particle has close by, on average: 6 deep in a crystal, near none in a gas. */
export const closeBy = (at: readonly (readonly [number, number])[]): number => {
  let n = 0;
  at.forEach(([x, y], i) => {
    for (let j = i + 1; j < at.length; j++) {
      const [a, b] = at[j]!;
      n += (a - x) * (a - x) + (b - y) * (b - y) < 2.25 ? 2 : 0;
    }
  });
  return n / at.length;
};

// ----- Water ------------------------------------------------------------------------------------------

/**
 * A kilogram of water at the sea's pressure, in kilojoules: what a degree
 * takes as ice, water and steam, and what melting and boiling take. Ice by
 * IAPWS, the rest by NIST.
 */
export const WATER = {
  ice: 2.097,
  melts: 333.4,
  water: 4.191,
  boils: 2256.5,
  steam: 2.06,
  from: -20,
  to: 120,
} as const;
/** The heat at which each part of the warming ends, from ice at -20 °C. */
export const STAGES = (() => {
  const iced = -WATER.from * WATER.ice;
  const melted = iced + WATER.melts;
  const hot = melted + 100 * WATER.water;
  const boiled = hot + WATER.boils;
  return {
    iced,
    melted,
    hot,
    boiled,
    all: boiled + (WATER.to - 100) * WATER.steam,
  } as const;
})();
export interface Warmed {
  readonly degrees: number;
  /** How much of it is ice, water and steam, of 1. */
  readonly ice: number;
  readonly water: number;
  readonly steam: number;
}
/** What a kilogram of ice at -20 °C has become after so much heat. */
export function warmed(heat: number): Warmed {
  const { iced, melted, hot, boiled } = STAGES;
  if (heat < iced) {
    return {
      degrees: WATER.from + heat / WATER.ice,
      ice: 1,
      water: 0,
      steam: 0,
    };
  }
  if (heat < melted) {
    const water = (heat - iced) / WATER.melts;
    return { degrees: 0, ice: 1 - water, water, steam: 0 };
  }
  if (heat < hot) {
    return {
      degrees: (heat - melted) / WATER.water,
      ice: 0,
      water: 1,
      steam: 0,
    };
  }
  if (heat < boiled) {
    const steam = (heat - hot) / WATER.boils;
    return { degrees: 100, ice: 0, water: 1 - steam, steam };
  }
  return {
    degrees: 100 + (heat - boiled) / WATER.steam,
    ice: 0,
    water: 0,
    steam: 1,
  };
}
/** The pressure at which water boils at each whole degree from 70 to 101 °C, in kilopascals: NIST. */
const BOILS = [
  31.201, 32.575, 34.0, 35.478, 37.009, 38.595, 40.239, 41.941, 43.703, 45.527,
  47.414, 49.367, 51.387, 53.476, 55.635, 57.867, 60.173, 62.556, 65.017,
  67.558, 70.182, 72.89, 75.684, 78.568, 81.541, 84.608, 87.771, 91.03, 94.39,
  97.852, 101.42, 105.09,
] as const;
/** Where water boils under so many kilopascals, in °C. */
export function boilsAt(pressure: number): number {
  const i = Math.max(
    0,
    Math.min(BOILS.length - 2, BOILS.findIndex((p) => p > pressure) - 1),
  );
  return 70 + i + (pressure - BOILS[i]!) / (BOILS[i + 1]! - BOILS[i]!);
}
/** The air's pressure so many meters up on an average day, in kilopascals: NASA's model. */
export const airAt = (meters: number): number =>
  101.29 * libm.pow((15.04 - 0.006_49 * meters + 273.1) / 288.08, 5.256);
/** What was measured on the top of Mount Everest: 253 torr (West 1999). */
export const EVEREST = { up: 8848, pressure: 253 * 0.133_322 } as const;

/** How much a cubic meter of water weighs by temperature, in kilograms, and of ice at 0 °C: NIST and IAPWS. */
export const HEAVY = {
  ice: 916.7,
  water: [
    [0, 999.84],
    [2, 999.94],
    [4, 999.97],
    [6, 999.94],
    [8, 999.85],
    [10, 999.7],
    [12, 999.5],
  ],
} as const;
/** How much of a floating piece of ice is under the water. */
export const UNDER = HEAVY.ice / HEAVY.water[0][1];

// ----- Heat on the move --------------------------------------------------------------------------------

/** How strongly each draws heat from what touches it, in J/(m²·K·√s), by Bhattacharjee and others, and how well each carries it, in W/(m·K), by HyperPhysics and the Wood Handbook. */
export const TOUCH = {
  finger: 1450,
  pine: 331,
  aluminum: 23_664,
  carries: { pine: 0.12, aluminum: 205 },
} as const;
/** Where two things meet just after they touch: it is nearer the one that draws more strongly. */
export const meetsAt = (
  a: number,
  drawsA: number,
  b: number,
  drawsB: number,
): number => (a * drawsA + b * drawsB) / (drawsA + drawsB);
/** How fast warmth spreads in each, in square meters a second. */
export const spreads = (carries: number, draws: number): number => {
  const k = carries / draws;
  return k * k;
};
/**
 * How warm a rod is, from 0 to 1, at a share `x` of its length from an end
 * kept at 1, when the rest began at 0 and no heat leaves its sides or its
 * far end. `gone` is the time times how fast it spreads over the length
 * squared.
 */
export function alongRod(x: number, gone: number): number {
  if (gone <= 0) {
    return x <= 0 ? 1 : 0;
  }
  let sum = 1;
  for (let n = 0; n < 60; n++) {
    const w = ((2 * n + 1) * Math.PI) / 2;
    const fades = w * w * gone;
    if (fades > 40) {
      break;
    }
    sum -= (2 / w) * libm.sin(w * x) * libm.exp(-fades);
  }
  return Math.max(0, Math.min(1, sum));
}

// ----- Energy shared -----------------------------------------------------------------------------------

/** Two blocks side by side, each so many atoms across and down, with so many equal bits of energy, all in the left one at first. */
export const SHARED = {
  across: 6,
  down: 6,
  bits: 108,
  swaps: 320_000,
  every: 800,
} as const;
let swapped: Uint8Array | undefined;
/** The bits each atom has, every 800th try: one atom is drawn and one beside it, and a bit goes over if there is one. */
function shareRun(): Uint8Array {
  if (swapped !== undefined) {
    return swapped;
  }
  const { across, down, bits, swaps, every } = SHARED;
  const w = 2 * across;
  const n = w * down;
  const roll = dice(11);
  const has = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    has[i] = i % w < across ? bits / (across * down) : 0;
  }
  const out = new Uint8Array((swaps / every + 1) * n);
  for (let s = 0; s <= swaps; s++) {
    if (s % every === 0) {
      out.set(has, (s / every) * n);
    }
    const i = Math.floor(roll() * n);
    const way = Math.floor(roll() * 4);
    const c = (i % w) + (way === 0 ? 1 : way === 1 ? -1 : 0);
    const r = Math.floor(i / w) + (way === 2 ? 1 : way === 3 ? -1 : 0);
    if (c >= 0 && c < w && r >= 0 && r < down && has[i]! > 0) {
      has[i]!--;
      has[r * w + c]!++;
    }
  }
  swapped = out;
  return out;
}
/** The bits each atom has at a time from 0 to 100. */
export function sharedAt(t: number): number[] {
  const all = shareRun();
  const n = 2 * SHARED.across * SHARED.down;
  const last = all.length / n - 1;
  const at = (Math.max(0, Math.min(100, t)) / 100) * last;
  const a = Math.floor(at);
  const b = Math.min(last, a + 1);
  return Array.from(
    { length: n },
    (_, i) => all[a * n + i]! + (all[b * n + i]! - all[a * n + i]!) * (at - a),
  );
}
/** In how many ways `atoms` can hold `bits` equal bits of energy, as a natural logarithm. */
export function ways(atoms: number, bits: number): number {
  let sum = 0;
  for (let k = 1; k <= bits; k++) {
    sum += libm.log((atoms - 1 + k) / k);
  }
  return sum;
}
/** Of all the ways two blocks of `atoms` each can share `bits`, the part with `left` of them on the left. */
export const shareOfWays = (
  atoms: number,
  bits: number,
  left: number,
): number =>
  libm.exp(
    ways(atoms, left) + ways(atoms, bits - left) - ways(2 * atoms, bits),
  );
