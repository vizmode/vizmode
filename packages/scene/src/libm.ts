/**
 * The transcendental functions a drawing computes with, the same to the
 * last bit in every runtime: a port of fdlibm (Sun's freely
 * distributable libm, as FreeBSD's msun and V8's base/ieee754.cc carry
 * it) to JavaScript.
 *
 * JavaScript's own Math.sin, Math.exp and the rest are allowed to
 * differ in the last place, and they do: each V8 build compiles its
 * own C++ for them, its own way (V8 may take sine and cosine from a
 * port of glibc's rather than fdlibm's, and a compiler may fuse a
 * multiply and an add that the source rounds apart). Node and workerd
 * on the same computer disagree on one call in twenty to forty, and
 * V8 on Arm and on x86-64 disagree on pow too (notebooks/ci.md,
 * "2026-12-17: one picture, two runtimes"), so a story checked here
 * and hosted there drew a snake's scale with a corner 0.7 px apart.
 * JavaScript's arithmetic is exact IEEE 754 everywhere, with no wider
 * registers and no fused operations, so functions written in it alone
 * give the same bits everywhere (test/libm.test.ts).
 *
 * The scene calls these, never Math's nor the ** operator (mcp's
 * test/parity.test.ts holds it to that, and draws in both runtimes),
 * and a component's Math carries them (`componentMath`). Math's sqrt,
 * which IEEE 754 rounds exactly, and hypot, which V8 computes from it,
 * are left as they are.
 */

// ----- A double's words ------------------------------------------------------

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);
/** Which of the two 32-bit words holds the sign and exponent. */
const HI = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1 ? 1 : 0;
const LO = 1 - HI;

/** The high word, as a signed integer: the sign, exponent and 20 bits. */
function high(x: number): number {
  f64[0] = x;
  return u32[HI]! | 0;
}

/** The low word, as an unsigned integer. */
function low(x: number): number {
  f64[0] = x;
  return u32[LO]!;
}

function fromWords(hi: number, lo: number): number {
  u32[HI] = hi >>> 0;
  u32[LO] = lo >>> 0;
  return f64[0]!;
}

function withHigh(x: number, hi: number): number {
  f64[0] = x;
  u32[HI] = hi >>> 0;
  return f64[0];
}

function withLow(x: number, lo: number): number {
  f64[0] = x;
  u32[LO] = lo >>> 0;
  return f64[0];
}

/** x × 2ⁿ, by exact powers of two. */
function scalbn(x: number, n: number): number {
  let y = x;
  let k = n;
  while (k > 1023) {
    y *= fromWords(0x7fe00000, 0);
    k -= 1023;
  }
  while (k < -1022) {
    y *= fromWords(0x00100000, 0);
    k += 1022;
  }
  return y * fromWords((k + 1023) << 20, 0);
}

const huge = 1e300;
const tiny = 1e-300;

// ----- Reduction by π/2 --------------------------------------------------------

/** 2/π in 24-bit pieces, from its first bit. */
const TWO_OVER_PI = [
  0xa2f983, 0x6e4e44, 0x1529fc, 0x2757d1, 0xf534dd, 0xc0db62, 0x95993c,
  0x439041, 0xfe5163, 0xabdebb, 0xc561b7, 0x246e3a, 0x424dd2, 0xe00649,
  0x2eea09, 0xd1921c, 0xfe1deb, 0x1cb129, 0xa73ee8, 0x8235f5, 0x2ebb44,
  0x84e99c, 0x7026b4, 0x5f7e41, 0x3991d6, 0x398353, 0x39f49c, 0x845f8b,
  0xbdf928, 0x3b1ff8, 0x97ffde, 0x05980f, 0xef2f11, 0x8b5a0a, 0x6d1f6d,
  0x367ecf, 0x27cb09, 0xb74f46, 0x3f669e, 0x5fea2d, 0x7527ba, 0xc7ebe5,
  0xf17b3d, 0x0739f7, 0x8a5292, 0xea6bfb, 0x5fb11f, 0x8d5d08, 0x560330,
  0x46fc7b, 0x6babf0, 0xcfbc20, 0x9af436, 0x1da9e3, 0x91615e, 0xe61b08,
  0x659985, 0x5f14a0, 0x68408d, 0xffd880, 0x4d7327, 0x310606, 0x1556ca,
  0x73a8c9, 0x60e27b, 0xc08c6b,
];

/** π/2 in pieces of 24 bits each. */
const PIO2 = [
  fromWords(0x3ff921fb, 0x40000000),
  fromWords(0x3e74442d, 0x00000000),
  fromWords(0x3cf84698, 0x80000000),
  fromWords(0x3b78cc51, 0x60000000),
  fromWords(0x39f01b83, 0x80000000),
  fromWords(0x387a2520, 0x40000000),
  fromWords(0x36e38222, 0x80000000),
  fromWords(0x3569f31d, 0x00000000),
];

/** The tables, for the tests to check against 2/π and π computed. */
/**
 * The calls made to these functions, a nested one counted too: what a
 * drawing computes beyond the numbers it returns, counted rather than
 * timed (scene's test/warm-cost.ts). A software sine or power takes
 * about 100 ns on the M1 Max, more than building a number does.
 */
export const libmCalls = { n: 0 };

export const REDUCTION_TABLES = { TWO_OVER_PI, PIO2 } as const;

const two24 = 1.6777216e7;
const twon24 = 5.9604644775390625e-8;

/**
 * fdlibm's __kernel_rem_pio2 for a double (prec 2): x, given as `nx`
 * 24-bit pieces with exponent e0, reduced by π/2 into y[0] + y[1];
 * returns the quadrant, mod 8.
 */
function kernelRemPio2(
  x: readonly number[],
  y: number[],
  e0: number,
  nx: number,
): number {
  const jk = 4;
  const jp = jk;
  const jx = nx - 1;
  let jv = Math.trunc((e0 - 3) / 24);
  if (jv < 0) {
    jv = 0;
  }
  let q0 = e0 - 24 * (jv + 1);
  const f: number[] = [];
  const q: number[] = [];
  const fq: number[] = [];
  const iq: number[] = [];
  let j = jv - jx;
  const m = jx + jk;
  for (let i = 0; i <= m; i++, j++) {
    f[i] = j < 0 ? 0 : TWO_OVER_PI[j]!;
  }
  for (let i = 0; i <= jk; i++) {
    let fw = 0;
    for (let jj = 0; jj <= jx; jj++) {
      fw += x[jj]! * f[jx + i - jj]!;
    }
    q[i] = fw;
  }
  let jz = jk;
  let z: number;
  let n: number;
  let ih: number;
  for (;;) {
    let i = 0;
    z = q[jz]!;
    for (let jj = jz; jj > 0; i++, jj--) {
      const fw = Math.trunc(twon24 * z);
      iq[i] = Math.trunc(z - two24 * fw);
      z = q[jj - 1]! + fw;
    }
    z = scalbn(z, q0);
    z -= 8 * Math.floor(z * 0.125);
    n = Math.trunc(z);
    z -= n;
    ih = 0;
    if (q0 > 0) {
      const k = iq[jz - 1]! >> (24 - q0);
      n += k;
      iq[jz - 1]! -= k << (24 - q0);
      ih = iq[jz - 1]! >> (23 - q0);
    } else if (q0 === 0) {
      ih = iq[jz - 1]! >> 23;
    } else if (z >= 0.5) {
      ih = 2;
    }
    if (ih > 0) {
      n += 1;
      let carry = 0;
      for (let k = 0; k < jz; k++) {
        const w = iq[k]!;
        if (carry === 0) {
          if (w !== 0) {
            carry = 1;
            iq[k] = 0x1000000 - w;
          }
        } else {
          iq[k] = 0xffffff - w;
        }
      }
      if (q0 === 1) {
        iq[jz - 1]! &= 0x7fffff;
      } else if (q0 === 2) {
        iq[jz - 1]! &= 0x3fffff;
      }
      if (ih === 2) {
        z = 1 - z;
        if (carry !== 0) {
          z -= scalbn(1, q0);
        }
      }
    }
    if (z === 0) {
      let any = 0;
      for (let k = jz - 1; k >= jk; k--) {
        any |= iq[k]!;
      }
      if (any === 0) {
        // More bits of 2/π are needed.
        let k = 1;
        while (iq[jk - k] === 0) {
          k++;
        }
        for (let ii = jz + 1; ii <= jz + k; ii++) {
          f[jx + ii] = TWO_OVER_PI[jv + ii]!;
          let fw = 0;
          for (let jj = 0; jj <= jx; jj++) {
            fw += x[jj]! * f[jx + ii - jj]!;
          }
          q[ii] = fw;
        }
        jz += k;
        continue;
      }
    }
    break;
  }
  if (z === 0) {
    jz -= 1;
    q0 -= 24;
    while (iq[jz] === 0) {
      jz--;
      q0 -= 24;
    }
  } else {
    z = scalbn(z, -q0);
    if (z >= two24) {
      const fw = Math.trunc(twon24 * z);
      iq[jz] = Math.trunc(z - two24 * fw);
      jz += 1;
      q0 += 24;
      iq[jz] = fw;
    } else {
      iq[jz] = Math.trunc(z);
    }
  }
  let fw = scalbn(1, q0);
  for (let i = jz; i >= 0; i--) {
    q[i] = fw * iq[i]!;
    fw *= twon24;
  }
  for (let i = jz; i >= 0; i--) {
    fw = 0;
    for (let k = 0; k <= jp && k <= jz - i; k++) {
      fw += PIO2[k]! * q[i + k]!;
    }
    fq[jz - i] = fw;
  }
  fw = 0;
  for (let i = jz; i >= 0; i--) {
    fw += fq[i]!;
  }
  y[0] = ih === 0 ? fw : -fw;
  fw = fq[0]! - fw;
  for (let i = 1; i <= jz; i++) {
    fw += fq[i]!;
  }
  y[1] = ih === 0 ? fw : -fw;
  return n & 7;
}

const NPIO2_HW = [
  0x3ff921fb, 0x400921fb, 0x4012d97c, 0x401921fb, 0x401f6a7a, 0x4022d97c,
  0x4025fdbb, 0x402921fb, 0x402c463a, 0x402f6a7a, 0x4031475c, 0x4032d97c,
  0x40346b9c, 0x4035fdbb, 0x40378fdb, 0x403921fb, 0x403ab41b, 0x403c463a,
  0x403dd85a, 0x403f6a7a, 0x40407e4c, 0x4041475c, 0x4042106c, 0x4042d97c,
  0x4043a28c, 0x40446b9c, 0x404534ac, 0x4045fdbb, 0x4046c6cb, 0x40478fdb,
  0x404858eb, 0x404921fb,
];

const invpio2 = 6.36619772367581382433e-1;
const pio2_1 = 1.57079632673412561417;
const pio2_1t = 6.07710050650619224932e-11;
const pio2_2 = 6.0771005063039659766e-11;
const pio2_2t = 2.02226624879595063154e-21;
const pio2_3 = 2.0222662487111664558e-21;
const pio2_3t = 8.47842766036889956997e-32;

/** x reduced by π/2: y[0] + y[1], and the quadrant, as an integer. */
function remPio2(x: number, y: number[]): number {
  const hx = high(x);
  const ix = hx & 0x7fffffff;
  if (ix <= 0x3fe921fb) {
    y[0] = x;
    y[1] = 0;
    return 0;
  }
  if (ix < 0x4002d97c) {
    // |x| < 3π/4: n is ±1.
    if (hx > 0) {
      let z = x - pio2_1;
      if (ix !== 0x3ff921fb) {
        y[0] = z - pio2_1t;
        y[1] = z - y[0] - pio2_1t;
      } else {
        z -= pio2_2;
        y[0] = z - pio2_2t;
        y[1] = z - y[0] - pio2_2t;
      }
      return 1;
    }
    let z = x + pio2_1;
    if (ix !== 0x3ff921fb) {
      y[0] = z + pio2_1t;
      y[1] = z - y[0] + pio2_1t;
    } else {
      z += pio2_2;
      y[0] = z + pio2_2t;
      y[1] = z - y[0] + pio2_2t;
    }
    return -1;
  }
  if (ix <= 0x413921fb) {
    // |x| up to 2¹⁹ π/2.
    const t = Math.abs(x);
    const n = Math.trunc(t * invpio2 + 0.5);
    const fn = n;
    let r = t - fn * pio2_1;
    let w = fn * pio2_1t;
    if (n < 32 && ix !== NPIO2_HW[n - 1]) {
      y[0] = r - w;
    } else {
      const j = ix >> 20;
      y[0] = r - w;
      let i = j - ((high(y[0]) >> 20) & 0x7ff);
      if (i > 16) {
        let tt = r;
        w = fn * pio2_2;
        r = tt - w;
        w = fn * pio2_2t - (tt - r - w);
        y[0] = r - w;
        i = j - ((high(y[0]) >> 20) & 0x7ff);
        if (i > 49) {
          tt = r;
          w = fn * pio2_3;
          r = tt - w;
          w = fn * pio2_3t - (tt - r - w);
          y[0] = r - w;
        }
      }
    }
    y[1] = r - y[0] - w;
    if (hx < 0) {
      y[0] = -y[0];
      y[1] = -y[1];
      return -n;
    }
    return n;
  }
  if (ix >= 0x7ff00000) {
    y[0] = y[1] = x - x;
    return 0;
  }
  // Large: |x| as three 24-bit pieces, scaled.
  const e0 = (ix >> 20) - 1046;
  let z = fromWords(ix - (e0 << 20), low(x));
  const tx: number[] = [];
  for (let i = 0; i < 2; i++) {
    tx[i] = Math.trunc(z);
    z = (z - tx[i]!) * two24;
  }
  tx[2] = z;
  let nx = 3;
  while (tx[nx - 1] === 0) {
    nx--;
  }
  const n = kernelRemPio2(tx, y, e0, nx);
  if (hx < 0) {
    y[0] = -y[0]!;
    y[1] = -y[1]!;
    return -n;
  }
  return n;
}

// ----- sin, cos, tan -----------------------------------------------------------

const S1 = -1.66666666666666324348e-1;
const S2 = 8.33333333332248946124e-3;
const S3 = -1.98412698298579493134e-4;
const S4 = 2.75573137070700676789e-6;
const S5 = -2.50507602534068634195e-8;
const S6 = 1.58969099521155010221e-10;

/** sin(x + y) on [-π/4, π/4], y the tail of x if iy is 1. */
function kernelSin(x: number, y: number, iy: number): number {
  const ix = high(x) & 0x7fffffff;
  if (ix < 0x3e400000 && Math.trunc(x) === 0) {
    return x;
  }
  const z = x * x;
  const v = z * x;
  const r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
  if (iy === 0) {
    return x + v * (S1 + z * r);
  }
  return x - (z * (0.5 * y - v * r) - y - v * S1);
}

const C1 = 4.16666666666666019037e-2;
const C2 = -1.38888888888741095749e-3;
const C3 = 2.48015872894767294178e-5;
const C4 = -2.75573143513906633035e-7;
const C5 = 2.0875723212981748279e-9;
const C6 = -1.13596475577881948265e-11;

/** cos(x + y) on [-π/4, π/4]. */
function kernelCos(x: number, y: number): number {
  const ix = high(x) & 0x7fffffff;
  if (ix < 0x3e400000 && Math.trunc(x) === 0) {
    return 1;
  }
  const z = x * x;
  const r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
  if (ix < 0x3fd33333) {
    return 1 - (0.5 * z - (z * r - x * y));
  }
  const qx = ix > 0x3fe90000 ? 0.28125 : fromWords(ix - 0x00200000, 0);
  const hz = 0.5 * z - qx;
  const a = 1 - qx;
  return a - (hz - (z * r - x * y));
}

const T = [
  3.33333333333334091986e-1, 1.33333333333201242699e-1,
  5.39682539762260521377e-2, 2.18694882948595424599e-2,
  8.86323982359930005737e-3, 3.59207910759131235356e-3,
  1.45620945432529025516e-3, 5.88041240820264096874e-4,
  2.46463134818469906812e-4, 7.817944429395570923e-5, 7.14072491382608190305e-5,
  -1.85586374855275456654e-5, 2.59073051863633712884e-5,
] as const;
const pio4 = 7.85398163397448278999e-1;
const pio4lo = 3.06161699786838301793e-17;

/** tan(x + y) on [-π/4, π/4] if iy is 1, -1/tan if iy is -1. */
function kernelTan(x0: number, y0: number, iy: number): number {
  let x = x0;
  let y = y0;
  const hx = high(x);
  const ix = hx & 0x7fffffff;
  if (ix < 0x3e300000 && Math.trunc(x) === 0) {
    if ((ix | low(x) | (iy + 1)) === 0) {
      return 1 / Math.abs(x);
    }
    if (iy === 1) {
      return x;
    }
    const w = x + y;
    const z = withLow(w, 0);
    const v = y - (z - x);
    const a = -1 / w;
    const t = withLow(a, 0);
    const s = 1 + t * z;
    return t + a * (s + t * v);
  }
  if (ix >= 0x3fe59428) {
    if (hx < 0) {
      x = -x;
      y = -y;
    }
    const z = pio4 - x;
    const w = pio4lo - y;
    x = z + w;
    y = 0;
  }
  const z = x * x;
  let w = z * z;
  let r = T[1] + w * (T[3] + w * (T[5] + w * (T[7] + w * (T[9] + w * T[11]))));
  let v =
    z * (T[2] + w * (T[4] + w * (T[6] + w * (T[8] + w * (T[10] + w * T[12])))));
  const s = z * x;
  r = y + z * (s * (r + v) + y);
  r += T[0] * s;
  w = x + r;
  if (ix >= 0x3fe59428) {
    v = iy;
    return (1 - ((hx >> 30) & 2)) * (v - 2 * (x - ((w * w) / (w + v) - r)));
  }
  if (iy === 1) {
    return w;
  }
  const zz = withLow(w, 0);
  v = r - (zz - x);
  const a = -1 / w;
  const t = withLow(a, 0);
  const ss = 1 + t * zz;
  return t + a * (ss + t * v);
}

const reduced = [0, 0];

export function sin(x: number): number {
  libmCalls.n++;
  const ix = high(x) & 0x7fffffff;
  if (ix <= 0x3fe921fb) {
    return kernelSin(x, 0, 0);
  }
  if (ix >= 0x7ff00000) {
    return x - x;
  }
  const n = remPio2(x, reduced);
  const [a, b] = reduced as [number, number];
  switch (n & 3) {
    case 0:
      return kernelSin(a, b, 1);
    case 1:
      return kernelCos(a, b);
    case 2:
      return -kernelSin(a, b, 1);
    default:
      return -kernelCos(a, b);
  }
}

export function cos(x: number): number {
  libmCalls.n++;
  const ix = high(x) & 0x7fffffff;
  if (ix <= 0x3fe921fb) {
    return kernelCos(x, 0);
  }
  if (ix >= 0x7ff00000) {
    return x - x;
  }
  const n = remPio2(x, reduced);
  const [a, b] = reduced as [number, number];
  switch (n & 3) {
    case 0:
      return kernelCos(a, b);
    case 1:
      return -kernelSin(a, b, 1);
    case 2:
      return -kernelCos(a, b);
    default:
      return kernelSin(a, b, 1);
  }
}

export function tan(x: number): number {
  libmCalls.n++;
  const ix = high(x) & 0x7fffffff;
  if (ix <= 0x3fe921fb) {
    return kernelTan(x, 0, 1);
  }
  if (ix >= 0x7ff00000) {
    return x - x;
  }
  const n = remPio2(x, reduced);
  return kernelTan(reduced[0]!, reduced[1]!, 1 - ((n & 1) << 1));
}

// ----- asin, acos, atan, atan2 -------------------------------------------------

const pio2_hi = 1.570796326794896558;
const pio2_lo = 6.12323399573676603587e-17;
const pio4_hi = 7.85398163397448278999e-1;
const pi = 3.141592653589793116;
const pS0 = 1.66666666666666657415e-1;
const pS1 = -3.25565818622400915405e-1;
const pS2 = 2.01212532134862925881e-1;
const pS3 = -4.00555345006794114027e-2;
const pS4 = 7.91534994289814532176e-4;
const pS5 = 3.4793310759602116757e-5;
const qS1 = -2.40339491173441421878;
const qS2 = 2.02094576023350569471;
const qS3 = -6.8828397160545329303e-1;
const qS4 = 7.70381505559019352791e-2;

const pOf = (t: number) =>
  t * (pS0 + t * (pS1 + t * (pS2 + t * (pS3 + t * (pS4 + t * pS5)))));
const qOf = (t: number) => 1 + t * (qS1 + t * (qS2 + t * (qS3 + t * qS4)));

export function asin(x: number): number {
  libmCalls.n++;
  const hx = high(x);
  const ix = hx & 0x7fffffff;
  if (ix >= 0x3ff00000) {
    if (((ix - 0x3ff00000) | low(x)) === 0) {
      return x * pio2_hi + x * pio2_lo;
    }
    return (x - x) / (x - x);
  }
  if (ix < 0x3fe00000) {
    if (ix < 0x3e400000 && huge + x > 1) {
      return x;
    }
    const t = x * x;
    return x + x * (pOf(t) / qOf(t));
  }
  const w = 1 - Math.abs(x);
  let t = w * 0.5;
  let p = pOf(t);
  let q = qOf(t);
  const s = Math.sqrt(t);
  if (ix >= 0x3fef3333) {
    t = pio2_hi - (2 * (s + s * (p / q)) - pio2_lo);
  } else {
    const ww = withLow(s, 0);
    const c = (t - ww * ww) / (s + ww);
    const r = p / q;
    p = 2 * s * r - (pio2_lo - 2 * c);
    q = pio4_hi - 2 * ww;
    t = pio4_hi - (p - q);
  }
  return hx > 0 ? t : -t;
}

export function acos(x: number): number {
  libmCalls.n++;
  const hx = high(x);
  const ix = hx & 0x7fffffff;
  if (ix >= 0x3ff00000) {
    if (((ix - 0x3ff00000) | low(x)) === 0) {
      return hx > 0 ? 0 : pi + 2 * pio2_lo;
    }
    return (x - x) / (x - x);
  }
  if (ix < 0x3fe00000) {
    if (ix <= 0x3c600000) {
      return pio2_hi + pio2_lo;
    }
    const z = x * x;
    const r = pOf(z) / qOf(z);
    return pio2_hi - (x - (pio2_lo - x * r));
  }
  if (hx < 0) {
    const z = (1 + x) * 0.5;
    const s = Math.sqrt(z);
    const r = pOf(z) / qOf(z);
    const w = r * s - pio2_lo;
    return pi - 2 * (s + w);
  }
  const z = (1 - x) * 0.5;
  const s = Math.sqrt(z);
  const df = withLow(s, 0);
  const c = (z - df * df) / (s + df);
  const r = pOf(z) / qOf(z);
  const w = r * s + c;
  return 2 * (df + w);
}

const atanhi = [
  4.63647609000806093515e-1, 7.85398163397448278999e-1,
  9.82793723247329054082e-1, 1.570796326794896558,
] as const;
const atanlo = [
  2.26987774529616870924e-17, 3.06161699786838301793e-17,
  1.39033110312309984516e-17, 6.12323399573676603587e-17,
] as const;
const aT = [
  3.33333333333329318027e-1, -1.99999999998764832476e-1,
  1.42857142725034663711e-1, -1.1111110405462355788e-1,
  9.09088713343650656196e-2, -7.69187620504482999495e-2,
  6.66107313738753120669e-2, -5.83357013379057348645e-2,
  4.97687799461593236017e-2, -3.6531572744216915527e-2,
  1.62858201153657823623e-2,
] as const;

export function atan(x0: number): number {
  libmCalls.n++;
  let x = x0;
  const hx = high(x);
  const ix = hx & 0x7fffffff;
  let id: number;
  if (ix >= 0x44100000) {
    // |x| ≥ 2⁶⁶, or NaN.
    if (x !== x) {
      return x + x;
    }
    return hx > 0 ? atanhi[3] + atanlo[3] : -atanhi[3] - atanlo[3];
  }
  if (ix < 0x3fdc0000) {
    if (ix < 0x3e400000 && huge + x > 1) {
      return x;
    }
    id = -1;
  } else {
    x = Math.abs(x);
    if (ix < 0x3ff30000) {
      if (ix < 0x3fe60000) {
        id = 0;
        x = (2 * x - 1) / (2 + x);
      } else {
        id = 1;
        x = (x - 1) / (x + 1);
      }
    } else if (ix < 0x40038000) {
      id = 2;
      x = (x - 1.5) / (1 + 1.5 * x);
    } else {
      id = 3;
      x = -1 / x;
    }
  }
  const z = x * x;
  const w = z * z;
  const s1 =
    z *
    (aT[0] +
      w * (aT[2] + w * (aT[4] + w * (aT[6] + w * (aT[8] + w * aT[10])))));
  const s2 = w * (aT[1] + w * (aT[3] + w * (aT[5] + w * (aT[7] + w * aT[9]))));
  if (id < 0) {
    return x - x * (s1 + s2);
  }
  const r = atanhi[id]! - (x * (s1 + s2) - atanlo[id]! - x);
  return hx < 0 ? -r : r;
}

const pi_o_4 = 7.85398163397448279e-1;
const pi_o_2 = 1.570796326794896558;
const pi_lo = 1.2246467991473532e-16;

export function atan2(y: number, x: number): number {
  libmCalls.n++;
  if (x !== x || y !== y) {
    return x + y;
  }
  const hx = high(x);
  const ix = hx & 0x7fffffff;
  const lx = low(x);
  const hy = high(y);
  const iy = hy & 0x7fffffff;
  const ly = low(y);
  if (((hx - 0x3ff00000) | lx) === 0) {
    return atan(y);
  }
  let m = ((hy >> 31) & 1) | ((hx >> 30) & 2);
  if ((iy | ly) === 0) {
    switch (m) {
      case 0:
      case 1:
        return y;
      case 2:
        return pi + tiny;
      default:
        return -pi - tiny;
    }
  }
  if ((ix | lx) === 0) {
    return hy < 0 ? -pi_o_2 - tiny : pi_o_2 + tiny;
  }
  if (ix === 0x7ff00000) {
    if (iy === 0x7ff00000) {
      switch (m) {
        case 0:
          return pi_o_4 + tiny;
        case 1:
          return -pi_o_4 - tiny;
        case 2:
          return 3 * pi_o_4 + tiny;
        default:
          return -3 * pi_o_4 - tiny;
      }
    }
    switch (m) {
      case 0:
        return 0;
      case 1:
        return -0;
      case 2:
        return pi + tiny;
      default:
        return -pi - tiny;
    }
  }
  if (iy === 0x7ff00000) {
    return hy < 0 ? -pi_o_2 - tiny : pi_o_2 + tiny;
  }
  const k = (iy - ix) >> 20;
  let z: number;
  if (k > 60) {
    z = pi_o_2 + 0.5 * pi_lo;
    m &= 1;
  } else if (hx < 0 && k < -60) {
    z = 0;
  } else {
    z = atan(Math.abs(y / x));
  }
  switch (m) {
    case 0:
      return z;
    case 1:
      return -z;
    case 2:
      return pi - (z - pi_lo);
    default:
      return z - pi_lo - pi;
  }
}

// ----- exp, expm1 --------------------------------------------------------------

const o_threshold = 7.09782712893383973096e2;
const u_threshold = -7.4513321910194110842e2;
const ln2_hi = 6.9314718036912381649e-1;
const ln2_lo = 1.90821492927058770002e-10;
const invln2 = 1.442695040888963387;
const twom1000 = 9.3326361850321887899e-302;
const P1 = 1.66666666666666019037e-1;
const P2 = -2.77777777770155933842e-3;
const P3 = 6.61375632143793436117e-5;
const P4 = -1.6533902205465251539e-6;
const P5 = 4.13813679705723846039e-8;

export function exp(x0: number): number {
  libmCalls.n++;
  let x = x0;
  let hx = high(x);
  const xsb = (hx >>> 31) & 1;
  hx &= 0x7fffffff;
  if (hx >= 0x40862e42) {
    if (hx >= 0x7ff00000) {
      if (((hx & 0xfffff) | low(x)) !== 0) {
        return x + x;
      }
      return xsb === 0 ? x : 0;
    }
    if (x > o_threshold) {
      return huge * huge;
    }
    if (x < u_threshold) {
      return twom1000 * twom1000;
    }
  }
  let hi = 0;
  let lo = 0;
  let k = 0;
  if (hx > 0x3fd62e42) {
    if (hx < 0x3ff0a2b2) {
      hi = xsb === 0 ? x - ln2_hi : x + ln2_hi;
      lo = xsb === 0 ? ln2_lo : -ln2_lo;
      k = 1 - xsb - xsb;
    } else {
      k = Math.trunc(invln2 * x + (xsb === 0 ? 0.5 : -0.5));
      const t = k;
      hi = x - t * ln2_hi;
      lo = t * ln2_lo;
    }
    x = hi - lo;
  } else if (hx < 0x3e300000) {
    if (huge + x > 1) {
      return 1 + x;
    }
  }
  const t = x * x;
  const c = x - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
  if (k === 0) {
    return 1 - ((x * c) / (c - 2) - x);
  }
  const y = 1 - (lo - (x * c) / (2 - c) - hi);
  if (k >= -1021) {
    return withHigh(y, high(y) + (k << 20));
  }
  return withHigh(y, high(y) + ((k + 1000) << 20)) * twom1000;
}

const Q1 = -3.33333333333331316428e-2;
const Q2 = 1.58730158725481460165e-3;
const Q3 = -7.93650757867487942473e-5;
const Q4 = 4.00821782732936239552e-6;
const Q5 = -2.01099218183624371326e-7;

export function expm1(x0: number): number {
  libmCalls.n++;
  let x = x0;
  let hx = high(x);
  const xsb = hx & 0x80000000;
  hx &= 0x7fffffff;
  if (hx >= 0x4043687a) {
    if (hx >= 0x40862e42) {
      if (hx >= 0x7ff00000) {
        if (((hx & 0xfffff) | low(x)) !== 0) {
          return x + x;
        }
        return xsb === 0 ? x : -1;
      }
      if (x > o_threshold) {
        return huge * huge;
      }
    }
    if (xsb !== 0 && x + tiny < 0) {
      return tiny - 1;
    }
  }
  let k = 0;
  let c = 0;
  if (hx > 0x3fd62e42) {
    let hi: number;
    let lo: number;
    if (hx < 0x3ff0a2b2) {
      if (xsb === 0) {
        hi = x - ln2_hi;
        lo = ln2_lo;
        k = 1;
      } else {
        hi = x + ln2_hi;
        lo = -ln2_lo;
        k = -1;
      }
    } else {
      k = Math.trunc(invln2 * x + (xsb === 0 ? 0.5 : -0.5));
      const t = k;
      hi = x - t * ln2_hi;
      lo = t * ln2_lo;
    }
    x = hi - lo;
    c = hi - x - lo;
  } else if (hx < 0x3c900000) {
    const t = huge + x;
    return x - (t - (huge + x));
  }
  const hfx = 0.5 * x;
  const hxs = x * hfx;
  const r1 = 1 + hxs * (Q1 + hxs * (Q2 + hxs * (Q3 + hxs * (Q4 + hxs * Q5))));
  let t = 3 - r1 * hfx;
  let e = hxs * ((r1 - t) / (6 - x * t));
  if (k === 0) {
    return x - (x * e - hxs);
  }
  e = x * (e - c) - c;
  e -= hxs;
  if (k === -1) {
    return 0.5 * (x - e) - 0.5;
  }
  if (k === 1) {
    return x < -0.25 ? -2 * (e - (x + 0.5)) : 1 + 2 * (x - e);
  }
  let y: number;
  if (k <= -2 || k > 56) {
    y = 1 - (e - x);
    y = withHigh(y, high(y) + (k << 20));
    return y - 1;
  }
  if (k < 20) {
    t = fromWords(0x3ff00000 - (0x200000 >> k), 0);
    y = t - (e - x);
    y = withHigh(y, high(y) + (k << 20));
  } else {
    t = fromWords((0x3ff - k) << 20, 0);
    y = x - (e + t);
    y += 1;
    y = withHigh(y, high(y) + (k << 20));
  }
  return y;
}

// ----- log, log1p, log2, log10 -------------------------------------------------

const two54 = 1.8014398509481984e16;
const Lg1 = 6.66666666666673513e-1;
const Lg2 = 3.999999999940941908e-1;
const Lg3 = 2.857142874366239149e-1;
const Lg4 = 2.222219843214978396e-1;
const Lg5 = 1.818357216161805012e-1;
const Lg6 = 1.531383769920937332e-1;
const Lg7 = 1.479819860511658591e-1;

export function log(x0: number): number {
  libmCalls.n++;
  let x = x0;
  let hx = high(x);
  const lx = low(x);
  let k = 0;
  if (hx < 0x00100000) {
    if (((hx & 0x7fffffff) | lx) === 0) {
      return -Infinity;
    }
    if (hx < 0) {
      return NaN;
    }
    k -= 54;
    x *= two54;
    hx = high(x);
  }
  if (hx >= 0x7ff00000) {
    return x + x;
  }
  k += (hx >> 20) - 1023;
  hx &= 0x000fffff;
  let i = (hx + 0x95f64) & 0x100000;
  x = withHigh(x, hx | (i ^ 0x3ff00000));
  k += i >> 20;
  const f = x - 1;
  if ((0x000fffff & (2 + hx)) < 3) {
    if (f === 0) {
      return k === 0 ? 0 : k * ln2_hi + k * ln2_lo;
    }
    const R = f * f * (0.5 - 0.3333333333333333 * f);
    return k === 0 ? f - R : k * ln2_hi - (R - k * ln2_lo - f);
  }
  const s = f / (2 + f);
  const dk = k;
  const z = s * s;
  i = hx - 0x6147a;
  const w = z * z;
  const j = 0x6b851 - hx;
  const t1 = w * (Lg2 + w * (Lg4 + w * Lg6));
  const t2 = z * (Lg1 + w * (Lg3 + w * (Lg5 + w * Lg7)));
  i |= j;
  const R = t2 + t1;
  if (i > 0) {
    const hfsq = 0.5 * f * f;
    return k === 0
      ? f - (hfsq - s * (hfsq + R))
      : dk * ln2_hi - (hfsq - (s * (hfsq + R) + dk * ln2_lo) - f);
  }
  return k === 0
    ? f - s * (f - R)
    : dk * ln2_hi - (s * (f - R) - dk * ln2_lo - f);
}

export function log1p(x: number): number {
  libmCalls.n++;
  const hx = high(x);
  const ax = hx & 0x7fffffff;
  let k = 1;
  let f = 0;
  let hu = 0;
  let c = 0;
  if (hx < 0x3fda827a) {
    if (ax >= 0x3ff00000) {
      return x === -1 ? -Infinity : NaN;
    }
    if (ax < 0x3e200000) {
      if (two54 + x > 0 && ax < 0x3c900000) {
        return x;
      }
      return x - x * x * 0.5;
    }
    if (hx > 0 || hx <= (0xbfd2bec3 | 0)) {
      k = 0;
      f = x;
      hu = 1;
    }
  }
  if (hx >= 0x7ff00000) {
    return x + x;
  }
  if (k !== 0) {
    let u: number;
    if (hx < 0x43400000) {
      u = 1 + x;
      hu = high(u);
      k = (hu >> 20) - 1023;
      c = k > 0 ? 1 - (u - x) : x - (u - 1);
      c /= u;
    } else {
      u = x;
      hu = high(u);
      k = (hu >> 20) - 1023;
      c = 0;
    }
    hu &= 0x000fffff;
    if (hu < 0x6a09e) {
      u = withHigh(u, hu | 0x3ff00000);
    } else {
      k += 1;
      u = withHigh(u, hu | 0x3fe00000);
      hu = (0x00100000 - hu) >> 2;
    }
    f = u - 1;
  }
  const hfsq = 0.5 * f * f;
  if (hu === 0) {
    if (f === 0) {
      if (k === 0) {
        return 0;
      }
      c += k * ln2_lo;
      return k * ln2_hi + c;
    }
    const R = hfsq * (1 - 0.6666666666666666 * f);
    return k === 0 ? f - R : k * ln2_hi - (R - (k * ln2_lo + c) - f);
  }
  const s = f / (2 + f);
  const z = s * s;
  const R =
    z *
    (Lg1 + z * (Lg2 + z * (Lg3 + z * (Lg4 + z * (Lg5 + z * (Lg6 + z * Lg7))))));
  return k === 0
    ? f - (hfsq - s * (hfsq + R))
    : k * ln2_hi - (hfsq - (s * (hfsq + R) + (k * ln2_lo + c)) - f);
}

/** log(1 + f) - f + f²/2 for f in [√2/2 - 1, √2 - 1], FreeBSD's k_log1p. */
function kLog1p(f: number): number {
  const s = f / (2 + f);
  const z = s * s;
  const w = z * z;
  const t1 = w * (Lg2 + w * (Lg4 + w * Lg6));
  const t2 = z * (Lg1 + w * (Lg3 + w * (Lg5 + w * Lg7)));
  const hfsq = 0.5 * f * f;
  return s * (hfsq + (t2 + t1));
}

const ivln2hi = 1.44269504072144627571;
const ivln2lo = 1.67517131648865118353e-10;

/** FreeBSD's e_log2.c: exact at every power of two. */
export function log2(x0: number): number {
  libmCalls.n++;
  let x = x0;
  let hx = high(x);
  const lx = low(x);
  let k = 0;
  if (hx < 0x00100000) {
    if (((hx & 0x7fffffff) | lx) === 0) {
      return -Infinity;
    }
    if (hx < 0) {
      return NaN;
    }
    k -= 54;
    x *= two54;
    hx = high(x);
  }
  if (hx >= 0x7ff00000) {
    return x + x;
  }
  if (hx === 0x3ff00000 && lx === 0) {
    return 0;
  }
  k += (hx >> 20) - 1023;
  hx &= 0x000fffff;
  const i = (hx + 0x95f64) & 0x100000;
  x = withHigh(x, hx | (i ^ 0x3ff00000));
  k += i >> 20;
  const y = k;
  const f = x - 1;
  const hfsq = 0.5 * f * f;
  const r = kLog1p(f);
  const hi = withLow(f - hfsq, 0);
  const lo = f - hi - hfsq + r;
  let valHi = hi * ivln2hi;
  let valLo = (lo + hi) * ivln2lo + lo * ivln2hi;
  const w = y + valHi;
  valLo += y - w + valHi;
  valHi = w;
  return valLo + valHi;
}

const ivln10 = 4.34294481903251816668e-1;
const log10_2hi = 3.01029995663611771306e-1;
const log10_2lo = 3.69423907715893078616e-13;

/** fdlibm's e_log10.c: log10(10ⁿ) is n for n from 0 to 22. */
export function log10(x0: number): number {
  libmCalls.n++;
  let x = x0;
  let hx = high(x);
  const lx = low(x);
  let k = 0;
  if (hx < 0x00100000) {
    if (((hx & 0x7fffffff) | lx) === 0) {
      return -Infinity;
    }
    if (hx < 0) {
      return NaN;
    }
    k -= 54;
    x *= two54;
    hx = high(x);
  }
  if (hx >= 0x7ff00000) {
    return x + x;
  }
  k += (hx >> 20) - 1023;
  const i = (k & 0x80000000) >>> 31;
  hx = (hx & 0x000fffff) | ((0x3ff - i) << 20);
  const y = k + i;
  x = withHigh(x, hx);
  const z = y * log10_2lo + ivln10 * log(x);
  return z + y * log10_2hi;
}

// ----- cbrt, sinh, cosh, tanh --------------------------------------------------

const B1 = 715094163;
const B2 = 696219795;
const CB = 5.42857142857142815906e-1;
const DB = -7.0530612244897961105e-1;
const EB = 1.41428571428571436819;
const FB = 1.6071428571428572063;
const GB = 3.57142857142857150787e-1;

export function cbrt(x0: number): number {
  libmCalls.n++;
  let x = x0;
  let hx = high(x);
  const sign = hx & 0x80000000;
  hx ^= sign;
  if (hx >= 0x7ff00000) {
    return x + x;
  }
  if ((hx | low(x)) === 0) {
    return x;
  }
  x = withHigh(x, hx);
  let t: number;
  if (hx < 0x00100000) {
    t = fromWords(0x43500000, 0) * x;
    t = withHigh(t, Math.trunc(high(t) / 3) + B2);
  } else {
    t = fromWords(Math.trunc(hx / 3) + B1, 0);
  }
  let r = (t * t) / x;
  let s = CB + r * t;
  t *= GB + FB / (s + EB + DB / s);
  t = fromWords(high(t) + 1, 0);
  s = t * t;
  r = x / s;
  const w = t + t;
  r = (r - t) / (w + r);
  t = t + t * r;
  return withHigh(t, high(t) | sign);
}

const shuge = 1e307;

export function sinh(x: number): number {
  libmCalls.n++;
  const jx = high(x);
  const ix = jx & 0x7fffffff;
  if (ix >= 0x7ff00000) {
    return x + x;
  }
  const h = jx < 0 ? -0.5 : 0.5;
  if (ix < 0x40360000) {
    if (ix < 0x3e300000 && shuge + x > 1) {
      return x;
    }
    const t = expm1(Math.abs(x));
    if (ix < 0x3ff00000) {
      return h * (2 * t - (t * t) / (t + 1));
    }
    return h * (t + t / (t + 1));
  }
  if (ix < 0x40862e42) {
    return h * exp(Math.abs(x));
  }
  if (ix < 0x408633ce || (ix === 0x408633ce && low(x) <= 0x8fb9f87d)) {
    const w = exp(0.5 * Math.abs(x));
    const t = h * w;
    return t * w;
  }
  return x * shuge;
}

export function cosh(x: number): number {
  libmCalls.n++;
  const ix = high(x) & 0x7fffffff;
  if (ix >= 0x7ff00000) {
    return x * x;
  }
  if (ix < 0x3fd62e43) {
    const t = expm1(Math.abs(x));
    const w = 1 + t;
    if (ix < 0x3c800000) {
      return w;
    }
    return 1 + (t * t) / (w + w);
  }
  if (ix < 0x40360000) {
    const t = exp(Math.abs(x));
    return 0.5 * t + 0.5 / t;
  }
  if (ix < 0x40862e42) {
    return 0.5 * exp(Math.abs(x));
  }
  if (ix < 0x408633ce || (ix === 0x408633ce && low(x) <= 0x8fb9f87d)) {
    const w = exp(0.5 * Math.abs(x));
    const t = 0.5 * w;
    return t * w;
  }
  return huge * huge;
}

export function tanh(x: number): number {
  libmCalls.n++;
  const jx = high(x);
  const ix = jx & 0x7fffffff;
  if (ix >= 0x7ff00000) {
    return jx >= 0 ? 1 / x + 1 : 1 / x - 1;
  }
  let z: number;
  if (ix < 0x40360000) {
    if (ix < 0x3c800000) {
      return x * (1 + x);
    }
    if (ix >= 0x3ff00000) {
      const t = expm1(2 * Math.abs(x));
      z = 1 - 2 / (t + 2);
    } else {
      const t = expm1(-2 * Math.abs(x));
      z = -t / (t + 2);
    }
  } else {
    z = 1 - tiny;
  }
  return jx >= 0 ? z : -z;
}

// ----- pow ---------------------------------------------------------------------------

const bp = [1, 1.5] as const;
const dp_h = [0, 5.84962487220764160156e-1] as const;
const dp_l = [0, 1.35003920212974897128e-8] as const;
const two53 = 9007199254740992;
const L1 = 5.99999999999994648725e-1;
const L2 = 4.28571428578550184252e-1;
const L3 = 3.33333329818377432918e-1;
const L4 = 2.72728123808534006489e-1;
const L5 = 2.30660745775561754067e-1;
const L6 = 2.06975017800338417784e-1;
const lg2 = 6.93147180559945286227e-1;
const lg2_h = 6.93147182464599609375e-1;
const lg2_l = -1.90465429995776804525e-9;
const ovt = 8.008566259537294e-17;
const cp = 9.61796693925975554329e-1;
const cp_h = 9.61796700954437255859e-1;
const cp_l = -7.02846165095275826516e-9;
const ivln2 = 1.442695040888963387;
const ivln2_h = 1.44269502162933349609;
const ivln2_l = 1.92596299112661746887e-8;

/**
 * An integer to an integer power, where every product on the way is an
 * integer below 2⁵³ and so exact: the power itself, or for a negative
 * one its reciprocal, which division rounds correctly. fdlibm's pow is
 * within a unit of the answer, not always the nearest double, and a
 * step of 10 ** -5 should be the double nearest 0.00001.
 */
function integerPower(x: number, y: number): number | undefined {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x === 0) {
    return undefined;
  }
  const n = Math.abs(y);
  if (n > 64) {
    return undefined;
  }
  const base = Math.abs(x);
  let r = 1;
  for (let i = 0; i < n; i++) {
    r *= base;
    if (r > two53) {
      return undefined;
    }
  }
  const signed = x < 0 && n % 2 === 1 ? -r : r;
  return y < 0 ? 1 / signed : signed;
}

/**
 * xʸ, as JavaScript's ** defines it: fdlibm's e_pow.c, whose special
 * cases are the language's (1 ** Infinity is NaN). An integer to an
 * integer power is exact wherever the result is representable.
 */
export function pow(x: number, y: number): number {
  libmCalls.n++;
  const hx = high(x);
  const lx = low(x);
  const hy = high(y);
  const ly = low(y);
  let ix = hx & 0x7fffffff;
  const iy = hy & 0x7fffffff;
  if ((iy | ly) === 0) {
    return 1;
  }
  if (x !== x || y !== y) {
    return x + y;
  }
  const exactly = integerPower(x, y);
  if (exactly !== undefined) {
    return exactly;
  }
  // Whether y is an integer, odd (1) or even (2), when x < 0.
  let yisint = 0;
  if (hx < 0) {
    if (iy >= 0x43400000) {
      yisint = 2;
    } else if (iy >= 0x3ff00000) {
      const k = (iy >> 20) - 0x3ff;
      if (k > 20) {
        const j = ly >>> (52 - k);
        if ((j << (52 - k)) >>> 0 === ly) {
          yisint = 2 - (j & 1);
        }
      } else if (ly === 0) {
        const j = iy >> (20 - k);
        if (j << (20 - k) === iy) {
          yisint = 2 - (j & 1);
        }
      }
    }
  }
  if (ly === 0) {
    if (iy === 0x7ff00000) {
      if (((ix - 0x3ff00000) | lx) === 0) {
        return y - y;
      }
      if (ix >= 0x3ff00000) {
        return hy >= 0 ? y : 0;
      }
      return hy < 0 ? -y : 0;
    }
    if (iy === 0x3ff00000) {
      return hy < 0 ? 1 / x : x;
    }
    if (hy === 0x40000000) {
      return x * x;
    }
    if (hy === 0x3fe00000 && hx >= 0) {
      return Math.sqrt(x);
    }
  }
  let ax = Math.abs(x);
  if (lx === 0 && (ix === 0x7ff00000 || ix === 0 || ix === 0x3ff00000)) {
    let z = ax;
    if (hy < 0) {
      z = 1 / z;
    }
    if (hx < 0) {
      if (((ix - 0x3ff00000) | yisint) === 0) {
        z = (z - z) / (z - z);
      } else if (yisint === 1) {
        z = -z;
      }
    }
    return z;
  }
  let n = (hx >> 31) + 1;
  if ((n | yisint) === 0) {
    return (x - x) / (x - x);
  }
  let s = 1;
  if ((n | (yisint - 1)) === 0) {
    s = -1;
  }
  let t1: number;
  let t2: number;
  if (iy > 0x41e00000) {
    // |y| > 2³¹.
    if (iy > 0x43f00000) {
      if (ix <= 0x3fefffff) {
        return hy < 0 ? huge * huge : tiny * tiny;
      }
      if (ix >= 0x3ff00000) {
        return hy > 0 ? huge * huge : tiny * tiny;
      }
    }
    if (ix < 0x3fefffff) {
      return hy < 0 ? s * huge * huge : s * tiny * tiny;
    }
    if (ix > 0x3ff00000) {
      return hy > 0 ? s * huge * huge : s * tiny * tiny;
    }
    const t = ax - 1;
    const w = t * t * (0.5 - t * (0.3333333333333333 - t * 0.25));
    const u = ivln2_h * t;
    const v = t * ivln2_l - w * ivln2;
    t1 = withLow(u + v, 0);
    t2 = v - (t1 - u);
  } else {
    n = 0;
    if (ix < 0x00100000) {
      ax *= two53;
      n -= 53;
      ix = high(ax);
    }
    n += (ix >> 20) - 0x3ff;
    const j = ix & 0x000fffff;
    ix = j | 0x3ff00000;
    let k: 0 | 1;
    if (j <= 0x3988e) {
      k = 0;
    } else if (j < 0xbb67a) {
      k = 1;
    } else {
      k = 0;
      n += 1;
      ix -= 0x00100000;
    }
    ax = withHigh(ax, ix);
    const u = ax - bp[k];
    const v = 1 / (ax + bp[k]);
    const ss = u * v;
    const s_h = withLow(ss, 0);
    let t_h = fromWords(((ix >> 1) | 0x20000000) + 0x00080000 + (k << 18), 0);
    let t_l = ax - (t_h - bp[k]);
    const s_l = v * (u - s_h * t_h - s_h * t_l);
    let s2 = ss * ss;
    let r =
      s2 * s2 * (L1 + s2 * (L2 + s2 * (L3 + s2 * (L4 + s2 * (L5 + s2 * L6)))));
    r += s_l * (s_h + ss);
    s2 = s_h * s_h;
    t_h = withLow(3 + s2 + r, 0);
    t_l = r - (t_h - 3 - s2);
    const uu = s_h * t_h;
    const vv = s_l * t_h + t_l * ss;
    const p_h = withLow(uu + vv, 0);
    const p_l = vv - (p_h - uu);
    const z_h = cp_h * p_h;
    const z_l = cp_l * p_h + p_l * cp + dp_l[k];
    const t = n;
    t1 = withLow(z_h + z_l + dp_h[k] + t, 0);
    t2 = z_l - (t1 - t - dp_h[k] - z_h);
  }
  // (y1 + y2)(t1 + t2), y1 y's high part.
  const y1 = withLow(y, 0);
  const p_l = (y - y1) * t1 + y * t2;
  let p_h = y1 * t1;
  let z = p_l + p_h;
  let j = high(z);
  const i = low(z);
  if (j >= 0x40900000) {
    if (((j - 0x40900000) | i) !== 0 || p_l + ovt > z - p_h) {
      return s * huge * huge;
    }
  } else if ((j & 0x7fffffff) >= 0x4090cc00) {
    if (((j - (0xc090cc00 | 0)) | i) !== 0 || p_l <= z - p_h) {
      return s * tiny * tiny;
    }
  }
  // 2^(p_h + p_l).
  const ii = j & 0x7fffffff;
  let k = (ii >> 20) - 0x3ff;
  n = 0;
  if (ii > 0x3fe00000) {
    n = j + (0x00100000 >> (k + 1));
    k = ((n & 0x7fffffff) >> 20) - 0x3ff;
    const t = fromWords(n & ~(0x000fffff >> k), 0);
    n = ((n & 0x000fffff) | 0x00100000) >> (20 - k);
    if (j < 0) {
      n = -n;
    }
    p_h -= t;
  }
  const t = withLow(p_l + p_h, 0);
  const u = t * lg2_h;
  const v = (p_l - (t - p_h)) * lg2 + t * lg2_l;
  z = u + v;
  const w = v - (z - u);
  const tt = z * z;
  const tt1 = z - tt * (P1 + tt * (P2 + tt * (P3 + tt * (P4 + tt * P5))));
  const r = (z * tt1) / (tt1 - 2) - (w + z * w);
  z = 1 - (r - z);
  j = high(z);
  j += n << 20;
  if (j >> 20 <= 0) {
    z = scalbn(z, n);
  } else {
    z = withHigh(z, high(z) + (n << 20));
  }
  return s * z;
}

// ----- A component's Math -----------------------------------------------------------

/** The functions here, by the names Math gives them. */
export const LIBM = {
  sin,
  cos,
  tan,
  asin,
  acos,
  atan,
  atan2,
  exp,
  expm1,
  log,
  log1p,
  log2,
  log10,
  cbrt,
  sinh,
  cosh,
  tanh,
  pow,
} as const;

/**
 * Math as a component sees it: these functions in place of Math's, so a
 * person's component draws the same in every runtime too, and random
 * refused, since a picture must be the same every time (`ctx.random`
 * is seeded).
 */
export function componentMath(): Math {
  const props: PropertyDescriptorMap = {
    random: {
      value: () => {
        throw new Error(
          "Math.random is not allowed in a component; use ctx.random(seed)",
        );
      },
    },
  };
  for (const [name, f] of Object.entries(LIBM)) {
    props[name] = { value: f };
  }
  return Object.create(Math, props) as Math;
}

// ----- A component's ** -------------------------------------------------------

/**
 * A component's `a ** b`, as core's instrument.ts lowers it: the
 * operator's own meaning, numbers through `pow` here, so that a person's
 * component computes a power the same in every runtime. Unary minus
 * coerces as the operator does (ToNumeric: valueOf, strings, BigInt
 * kept), and twice gives the value back, -0 included.
 */
export function powOperator(a: unknown, b: unknown): number | bigint {
  const x = -(-(a as number)) as number | bigint;
  const y = -(-(b as number)) as number | bigint;
  if (typeof x === "number" && typeof y === "number") {
    return pow(x, y);
  }
  if (typeof x !== "bigint" || typeof y !== "bigint") {
    throw new TypeError(
      "Cannot mix BigInt and other types, use explicit conversions",
    );
  }
  if (y < 0n) {
    throw new RangeError("Exponent must be non-negative");
  }
  let result = 1n;
  let base = x;
  for (let e = y; e > 0n; e >>= 1n) {
    if ((e & 1n) === 1n) {
      result *= base;
    }
    base *= base;
  }
  return result;
}

/**
 * A component's `object[key] **= b`, where the object is more than a
 * name and so is evaluated once: the property set to the power, and
 * that value returned, as the assignment's own.
 */
export function powAssign(
  object: Record<PropertyKey, unknown>,
  key: PropertyKey,
  b: unknown,
): number | bigint {
  return (object[key] = powOperator(object[key], b));
}
