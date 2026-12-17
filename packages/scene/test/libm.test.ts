import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { suite, test } from "node:test";
import * as libm from "../src/libm.ts";
import { LIBM, REDUCTION_TABLES, componentMath } from "../src/libm.ts";

type Fn = (...a: number[]) => number;

/** A fixed stream of inputs across many magnitudes, the same everywhere. */
function inputs(n: number): number[] {
  const out: number[] = [];
  let s = 0x9e3779b9;
  const scales = [1, 10, 1000, 0.01, 1e9, 1e-9, 1e300, 30];
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0;
    out.push((((s >>> 0) / 2 ** 32) * 2 - 1) * scales[i & 7]! * Math.PI);
  }
  return out;
}

/** Each function's argument from the stream, within its domain. */
function argOf(name: string, x: number): number {
  if (["log", "log2", "log10", "cbrt", "log1p"].includes(name)) {
    return Math.abs(x);
  }
  if (name === "asin" || name === "acos") {
    return x % 1;
  }
  if (["exp", "expm1", "sinh", "cosh", "tanh"].includes(name)) {
    return x % 800;
  }
  return x;
}

/** The outputs of every function over the stream, as bytes. */
function outputs(): Map<string, Float64Array> {
  const xs = inputs(4000);
  const out = new Map<string, Float64Array>();
  for (const [name, f] of Object.entries(LIBM) as [string, Fn][]) {
    out.set(
      name,
      Float64Array.from(xs, (x, i) => {
        const y = xs[(i * 7 + 3) % xs.length]!;
        if (name === "atan2") {
          return f(x, y);
        }
        if (name === "pow") {
          return f(Math.abs(x) % 1e6, (y % 40) / 3);
        }
        return f(argOf(name, x));
      }),
    );
  }
  return out;
}

/** How many representable doubles apart two numbers are. */
function ulps(a: number, b: number): number {
  if (Number.isNaN(a) && Number.isNaN(b)) {
    return 0;
  }
  const v = new BigInt64Array(new Float64Array([a, b]).buffer);
  const d = v[0]! - v[1]!;
  return Number(d < 0n ? -d : d);
}

/** π to `bits` bits after the point, by Machin's formula, scaled. */
function piScaled(bits: number): bigint {
  const one = 1n << BigInt(bits + 32);
  const atanInv = (k: bigint): bigint => {
    let sum = 0n;
    let term = one / k;
    const k2 = k * k;
    for (let n = 1n; term !== 0n; n += 2n) {
      sum += (n % 4n === 1n ? term : -term) / n;
      term /= k2;
    }
    return sum;
  };
  return (16n * atanInv(5n) - 4n * atanInv(239n)) >> 32n;
}

/** A double as an exact fraction m · 2^e. */
function exact(x: number): { m: bigint; e: number } {
  const v = new BigUint64Array(new Float64Array([x]).buffer)[0]!;
  const exp = Number((v >> 52n) & 0x7ffn);
  const frac = v & ((1n << 52n) - 1n);
  return { m: frac | (1n << 52n), e: exp - 1075 };
}

void suite("the scene's transcendental functions", () => {
  void test("reduce by π/2 with 2/π's own bits and π/2 in pieces", () => {
    const bits = 24 * REDUCTION_TABLES.TWO_OVER_PI.length;
    const pi = piScaled(bits + 64);
    // 2/π scaled by 2^bits: 2^(bits + 1) / π.
    const twoOverPi = ((1n << BigInt(2 * bits + 65)) / pi) >> 0n;
    let table = 0n;
    for (const piece of REDUCTION_TABLES.TWO_OVER_PI) {
      table = (table << 24n) | BigInt(piece);
    }
    assert.equal(table, twoOverPi);
    // The pieces of π/2 sum to it within the last piece's precision.
    const scale = 260;
    let sum = 0n;
    for (const p of REDUCTION_TABLES.PIO2) {
      const { m, e } = exact(p);
      sum += m << BigInt(scale + e);
    }
    const halfPi = piScaled(scale) >> 1n;
    const err = sum > halfPi ? sum - halfPi : halfPi - sum;
    assert.ok(
      err < 1n << BigInt(scale - 190),
      `π/2's pieces are off by ${err}`,
    );
  });

  void test("are within a unit in the last place of V8's own", () => {
    const xs = inputs(4000);
    const M = Math as unknown as Record<string, Fn>;
    for (const [name, f] of Object.entries(LIBM) as [string, Fn][]) {
      let worst = 0;
      for (let i = 0; i < xs.length; i++) {
        const y = xs[(i * 7 + 3) % xs.length]!;
        const args =
          name === "atan2"
            ? [xs[i]!, y]
            : name === "pow"
              ? [Math.abs(xs[i]!) % 1e6, (y % 40) / 3]
              : [argOf(name, xs[i]!)];
        worst = Math.max(worst, ulps(f(...args), M[name]!(...args)));
      }
      // fdlibm's log10 and tanh are within a unit of the true value,
      // as V8's are, so the two may be two apart.
      assert.ok(
        worst <= (name === "log10" || name === "tanh" ? 2 : 1),
        `${name} is ${worst} units from Math.${name}`,
      );
    }
  });

  void test("give the same bits on every machine", () => {
    // Pure IEEE 754 arithmetic: any runtime, on any processor, gives
    // these bits, and CI's x86-64 lane checks it as Arm does.
    const hash = createHash("sha256");
    for (const [name, values] of outputs()) {
      hash.update(name);
      hash.update(new Uint8Array(values.buffer));
    }
    assert.equal(hash.digest("hex").slice(0, 16), "bc444ba5a5acd6fe");
  });

  void test("are exact where the answer is representable", () => {
    // 10⁻ᵏ to 10⁻¹⁵, where 10ᵏ is exact, is the nearest double.
    for (let k = -15; k <= 22; k++) {
      assert.equal(libm.pow(10, k), Number(`1e${k}`), `10^${k}`);
      if (k >= 0) {
        assert.equal(libm.log10(Number(`1e${k}`)), k, `log10 1e${k}`);
      }
    }
    for (let k = -1074; k <= 1023; k++) {
      assert.equal(libm.pow(2, k), 2 ** k, `2^${k}`);
      assert.equal(libm.log2(2 ** k), k, `log2 2^${k}`);
    }
    for (let n = -50; n <= 50; n++) {
      assert.equal(libm.cbrt(n * n * n), n, `cbrt ${n}³`);
      for (let e = 0; e < 8; e++) {
        assert.equal(libm.pow(n, e), n ** e, `${n}^${e}`);
      }
    }
  });

  void test("keep the language's special values", () => {
    const cases: [number, number][] = [
      [libm.sin(0), 0],
      [libm.sin(-0), -0],
      [libm.cos(0), 1],
      [libm.tan(-0), -0],
      [libm.exp(0), 1],
      [libm.exp(Infinity), Infinity],
      [libm.exp(-Infinity), 0],
      [libm.log(1), 0],
      [libm.log(0), -Infinity],
      [libm.log(-1), NaN],
      [libm.sin(Infinity), NaN],
      [libm.atan2(0, -1), Math.PI],
      [libm.atan2(-0, -1), -Math.PI],
      [libm.atan2(1, 0), Math.PI / 2],
      [libm.asin(1), Math.PI / 2],
      [libm.acos(-1), Math.PI],
      [libm.pow(1, Infinity), NaN],
      [libm.pow(NaN, 0), 1],
      [libm.pow(-8, 1 / 3), NaN],
      [libm.pow(0, -1), Infinity],
      [libm.pow(-0, -1), -Infinity],
      [libm.pow(-2, 3), -8],
      [libm.pow(4, 0.5), 2],
      [libm.sinh(-0), -0],
      [libm.tanh(Infinity), 1],
      [libm.cosh(0), 1],
    ];
    cases.forEach(([got, want], i) => {
      assert.ok(Object.is(got, want), `case ${i}: ${got}, not ${want}`);
    });
  });

  void test("are what a component's Math calls, with random refused", () => {
    const M = componentMath();
    assert.equal(M.sin, libm.sin);
    assert.equal(M.pow, libm.pow);
    assert.equal(M.sqrt, Math.sqrt);
    assert.equal(M.PI, Math.PI);
    assert.throws(() => M.random(), /Math\.random is not allowed/);
  });
});
