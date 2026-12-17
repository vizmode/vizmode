/**
 * Special functions for expressions: the Riemann zeta function, and the
 * counting functions of the primes.
 *
 * Number theory is taught from real values more than from formulas: a
 * picture of ψ(x) − x or of ζ(1/2 + it) spiraling through zero says
 * what the theorems are about. An author cannot compute those in a
 * beat, and a session in a chat has nothing else to compute them with,
 * so the expression language carries them.
 *
 * Every function here is pure and deterministic. The prime tables are
 * built on first use and grown as larger arguments need them, up to a
 * cap that keeps a browser's memory small.
 */

/** A complex number as a point, [re, im]. */
import * as libm from "./libm.ts";

export type Complex = readonly [number, number];

/** Why a special function refused its argument, for the author. */
export class NumberError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NumberError";
  }
}

// ----- The zeta function ---------------------------------------------------

/**
 * B₂ₖ / (2k)!, the coefficients of Euler–Maclaurin's corrections, for
 * k = 1 … 12.
 */
const EM: readonly number[] = [
  [1, 6],
  [-1, 30],
  [1, 42],
  [-1, 30],
  [5, 66],
  [-691, 2730],
  [7, 6],
  [-3617, 510],
  [43867, 798],
  [-174611, 330],
  [854513, 138],
  [-236364091, 2730],
].map(([num, den], i) => num! / den! / factorial(2 * (i + 1)));

function factorial(n: number): number {
  let f = 1;
  for (let k = 2; k <= n; k++) {
    f *= k;
  }
  return f;
}

/** n^(-s) for a whole n ≥ 1 and complex s. */
function powNeg(n: number, re: number, im: number): [number, number] {
  const ln = libm.log(n);
  const mag = libm.exp(-re * ln);
  return [mag * libm.cos(im * ln), -mag * libm.sin(im * ln)];
}

function mul(a: Complex, b: Complex): [number, number] {
  return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
}

function div(a: Complex, b: Complex): [number, number] {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
}

/**
 * Below this real part the zeta function comes from its functional
 * equation, since Euler–Maclaurin's sum of ever larger powers of N
 * cancels badly there.
 */
const REFLECT_BELOW = -0.5;

/**
 * ζ(s) for complex s ≠ 1, by Euler–Maclaurin summation: the first N − 1
 * terms of the series, the integral of the rest, and twelve correction
 * terms. N grows with |s| so the corrections fall off fast, which holds
 * the error near 1e-12 for |Im s| up to a few thousand; the cost grows
 * with |Im s| as well. Left of the critical strip it reflects through
 * the functional equation. The pole at s = 1 gives NaN.
 */
export function zeta(s: Complex): [number, number] {
  const [re, im] = s;
  if (!Number.isFinite(re) || !Number.isFinite(im)) {
    return [NaN, NaN];
  }
  if (re === 1 && im === 0) {
    return [NaN, NaN];
  }
  if (re < REFLECT_BELOW) {
    return reflect(s);
  }
  const size = Math.hypot(re, im);
  const n = Math.max(12, Math.ceil((size + 2 * EM.length) / Math.PI) + 2);
  let sum: [number, number] = [0, 0];
  // Smallest terms first, so they are not lost against the largest.
  for (let k = n - 1; k >= 1; k--) {
    const t = powNeg(k, re, im);
    sum = [sum[0] + t[0], sum[1] + t[1]];
  }
  const nS = powNeg(n, re, im);
  // N^(1-s) / (s - 1) = N · N^(-s) / (s - 1).
  const tail = div([n * nS[0], n * nS[1]], [re - 1, im]);
  sum = [sum[0] + tail[0] + nS[0] / 2, sum[1] + tail[1] + nS[1] / 2];
  // The corrections: B₂ₖ/(2k)! · s(s+1)…(s+2k−2) · N^(−s−2k+1).
  let rising: [number, number] = [re, im];
  let power = 1 / n;
  for (let k = 0; k < EM.length; k++) {
    const c = mul(rising, nS);
    sum = [sum[0] + EM[k]! * power * c[0], sum[1] + EM[k]! * power * c[1]];
    rising = mul(mul(rising, [re + 2 * k + 1, im]), [re + 2 * k + 2, im]);
    power /= n * n;
  }
  return sum;
}

/**
 * ζ(s) = 2^s π^(s−1) sin(πs/2) Γ(1−s) ζ(1−s), for s left of the
 * critical strip, where 1 − s is right of it.
 */
function reflect(s: Complex): [number, number] {
  const [re, im] = s;
  const one: Complex = [1 - re, -im];
  const z = zeta(one);
  const g = gamma(one);
  // 2^s π^(s−1) = exp(s ln 2 + (s − 1) ln π).
  const lr = re * Math.LN2 + (re - 1) * libm.log(Math.PI);
  const li = im * Math.LN2 + im * libm.log(Math.PI);
  const pre: Complex = [
    libm.exp(lr) * libm.cos(li),
    libm.exp(lr) * libm.sin(li),
  ];
  // sin(x + iy) = sin x cosh y + i cos x sinh y.
  const x = (Math.PI * re) / 2;
  const y = (Math.PI * im) / 2;
  const sin: Complex = [libm.sin(x) * libm.cosh(y), libm.cos(x) * libm.sinh(y)];
  return mul(mul(pre, sin), mul(g, z));
}

/** Lanczos's coefficients for g = 7, n = 9. */
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028,
  771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** Γ(s) for complex s with real part at least 1/2, by Lanczos. */
function gamma(s: Complex): [number, number] {
  const z: Complex = [s[0] - 1, s[1]];
  let x: [number, number] = [LANCZOS[0]!, 0];
  for (let i = 1; i < LANCZOS.length; i++) {
    const t = div([LANCZOS[i]!, 0], [z[0] + i, z[1]]);
    x = [x[0] + t[0], x[1] + t[1]];
  }
  const t: Complex = [z[0] + 7.5, z[1]];
  // t^(z + 1/2) e^(−t) √(2π) x, through logarithms.
  const lnT: Complex = [
    libm.log(Math.hypot(t[0], t[1])),
    libm.atan2(t[1], t[0]),
  ];
  const e = mul([z[0] + 0.5, z[1]], lnT);
  const re = e[0] - t[0] + 0.5 * libm.log(2 * Math.PI);
  const im = e[1] - t[1];
  return mul([libm.exp(re) * libm.cos(im), libm.exp(re) * libm.sin(im)], x);
}

// ----- The primes ----------------------------------------------------------

/**
 * The largest argument the prime tables reach: about 4.2 million, whose
 * tables take some 5 MB at most. Past it the counting functions refuse,
 * rather than freeze a viewer sieving.
 */
export const PRIME_LIMIT = libm.pow(2, 22);

interface Tables {
  /** Every n up to `limit` is in the tables. */
  readonly limit: number;
  readonly primes: Float64Array;
  /** The prime powers p^k up to `limit`, ascending. */
  readonly powers: Float64Array;
  /** ψ at each prime power: the sum of log p over those up to it. */
  readonly psi: Float64Array;
}

let tables: Tables | undefined;

/** The tables reaching at least `n`, sieved anew when they fall short. */
function tablesTo(n: number, fn: string): Tables {
  if (tables !== undefined && n <= tables.limit) {
    return tables;
  }
  if (n > PRIME_LIMIT) {
    throw new NumberError(
      `${fn}() reaches ${PRIME_LIMIT.toLocaleString("en-US")}, not ${Math.floor(n).toLocaleString("en-US")}; plot a smaller range, or pass the values as data`,
    );
  }
  let limit = 1024;
  while (limit < n) {
    limit *= 2;
  }
  const composite = new Uint8Array(limit + 1);
  const primes: number[] = [];
  for (let i = 2; i <= limit; i++) {
    if (composite[i] === 0) {
      primes.push(i);
      for (let j = i * i; j <= limit; j += i) {
        composite[j] = 1;
      }
    }
  }
  const powers: [number, number][] = [];
  for (const p of primes) {
    const lp = libm.log(p);
    for (let q = p; q <= limit; q *= p) {
      powers.push([q, lp]);
    }
  }
  powers.sort((a, b) => a[0] - b[0]);
  const psi = new Float64Array(powers.length);
  let sum = 0;
  powers.forEach(([, lp], i) => {
    sum += lp;
    psi[i] = sum;
  });
  tables = {
    limit,
    primes: Float64Array.from(primes),
    powers: Float64Array.from(powers.map(([q]) => q)),
    psi,
  };
  return tables;
}

/** How many entries of an ascending list are at most x. */
function countUpTo(list: Float64Array, x: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]! <= x) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/** π(x): how many primes are at most x. */
export function primePi(x: number): number {
  if (Number.isNaN(x)) {
    return NaN;
  }
  if (x < 2) {
    return 0;
  }
  return countUpTo(tablesTo(x, "primepi").primes, x);
}

/** Chebyshev's ψ(x): the sum of log p over the prime powers p^k ≤ x. */
export function chebyshevPsi(x: number): number {
  if (Number.isNaN(x)) {
    return NaN;
  }
  if (x < 2) {
    return 0;
  }
  const t = tablesTo(x, "psi");
  const k = countUpTo(t.powers, x);
  return k === 0 ? 0 : t.psi[k - 1]!;
}

/**
 * Von Mangoldt's Λ(n): log p when n is a power of the prime p, else 0.
 * It is defined on whole numbers; any other n gives 0.
 */
export function mangoldt(n: number): number {
  if (!Number.isInteger(n) || n < 2) {
    return 0;
  }
  const t = tablesTo(n, "mangoldt");
  const k = countUpTo(t.powers, n);
  if (k === 0 || t.powers[k - 1] !== n) {
    return 0;
  }
  return t.psi[k - 1]! - (k > 1 ? t.psi[k - 2]! : 0);
}

/** Whether n is a prime: 1 or 0, as a comparison gives. */
export function isPrime(n: number): number {
  if (!Number.isInteger(n) || n < 2) {
    return 0;
  }
  const t = tablesTo(n, "isprime");
  const k = countUpTo(t.primes, n);
  return k > 0 && t.primes[k - 1] === n ? 1 : 0;
}

/** The Euler–Mascheroni constant. */
const EULER_GAMMA = 0.5772156649015329;

/**
 * The logarithmic integral li(x), the integral of 1/log t from 0 to x,
 * by Ramanujan's series, which converges for every x > 0 but 1, where
 * li has its pole.
 */
export function logIntegral(x: number): number {
  if (!(x > 0) || x === 1) {
    return x === 0 ? 0 : NaN;
  }
  if (!Number.isFinite(x)) {
    return x;
  }
  const L = libm.log(x);
  let sum = 0;
  let term = 1;
  let inner = 0;
  for (let n = 1; n < 200; n++) {
    term *= L / n;
    if ((n - 1) % 2 === 0) {
      inner += 1 / n;
    }
    const add = ((n % 2 === 1 ? 1 : -1) * term * inner) / libm.pow(2, n - 1);
    sum += add;
    if (Math.abs(add) < 1e-17 * Math.abs(sum)) {
      break;
    }
  }
  return EULER_GAMMA + libm.log(Math.abs(L)) + Math.sqrt(x) * sum;
}
