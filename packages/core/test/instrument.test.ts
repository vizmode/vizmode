import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { parse } from "acorn";
import type { Token } from "acorn";
import { LIBM, powAssign, powOperator } from "@vizmode/scene";
import { guardLoops, lowerPowers } from "../src/instrument.ts";

/** Runs guarded code with a tick that counts, and returns its exports and the count. */
function run(code: string, budget = Infinity) {
  let ticks = 0;
  const require = (s: string) => {
    assert.equal(s, "vizmode");
    return {
      __loop: () => {
        ticks++;
        if (ticks > budget) {
          throw new Error("budget spent");
        }
      },
    };
  };
  const module = { exports: {} as Record<string, unknown> };
  // oxlint-disable-next-line typescript/no-implied-eval -- running instrumented test code is the point
  const body = new Function("module", "exports", "require", guardLoops(code));
  (body as (...a: unknown[]) => void)(module, module.exports, require);
  return { exports: module.exports, ticks: () => ticks };
}

void suite("guardLoops", () => {
  void test("ticks in every loop and every function, recursion and callbacks too", () => {
    const { exports, ticks } = run(`
      function fib(n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }
      const arrow = (x) => x + 1;
      const obj = { m() { return 1; }, get g() { return 2; } };
      class C { constructor() { this.v = 1; } k() { return [1, 2, 3].map((x) => x * 2); } }
      exports.r = [fib(10), arrow(1), obj.m(), obj.g, new C().k()];
      for (let i = 0; i < 3; i++) {}
      let j = 0; while (j < 2) j++;
    `);
    assert.deepEqual(exports.r, [55, 2, 1, 2, [2, 4, 6]]);
    // fib(10) makes 177 calls; the rest a handful each.
    assert.ok(ticks() >= 177 + 1 + 2 + 2 + 3 + 3 + 2, String(ticks()));
  });

  void test("a recursion that would run for ever is stopped by the budget", () => {
    assert.throws(
      () =>
        run(
          `function f(n) { return n <= 0 ? 1 : f(n - 1) + f(n - 1); } exports.r = f(60);`,
          100_000,
        ),
      /budget spent/,
    );
  });

  void test("so is a callback run for ever without a loop statement", () => {
    assert.throws(
      () =>
        run(
          `const a = Array.from({ length: 1000 }, (_, i) => i);
           exports.r = a.map(() => a.map(() => a.map(() => 0)));`,
          100_000,
        ),
      /budget spent/,
    );
  });

  void test("keeps arrows that return objects, nested arrows and directives working", () => {
    const { exports } = run(`"use strict";
      const o = () => ({ a: 1 });
      const add = (a) => (b) => (c) => a + b + c;
      function strict() { "use strict"; return this; }
      for (const k of [1]) exports.loose = () => k
      exports.r = [o().a, add(1)(2)(3), strict() === undefined, exports.loose()];
    `);
    assert.deepEqual(exports.r, [1, 6, true, 1]);
  });
});

/** Runs lowered code, its ** through the scene's helpers, and returns its exports. */
function runLowered(code: string): Record<string, unknown> {
  const require = (s: string) => {
    assert.equal(s, "vizmode");
    return { __pow: powOperator, __powAssign: powAssign, __loop: () => {} };
  };
  const module = { exports: {} as Record<string, unknown> };
  // oxlint-disable-next-line typescript/no-implied-eval -- running lowered test code is the point
  const body = new Function("module", "exports", "require", code);
  (body as (...a: unknown[]) => void)(module, module.exports, require);
  return module.exports;
}

/** Runs code as it is, ** and all. */
function runNative(code: string): Record<string, unknown> {
  const module = { exports: {} as Record<string, unknown> };
  // oxlint-disable-next-line typescript/no-implied-eval -- running test code is the point
  const body = new Function("module", "exports", code);
  (body as (...a: unknown[]) => void)(module, module.exports);
  return module.exports;
}

/** The ** and **= operators left in code. */
function powTokens(code: string): string[] {
  const tokens: Token[] = [];
  parse(code, { ecmaVersion: "latest", sourceType: "script", onToken: tokens });
  return tokens
    .map((t) => (t as Token & { value?: unknown }).value ?? t.type.label)
    .filter((v) => v === "**" || v === "**=") as string[];
}

void suite("lowerPowers", () => {
  const FORMS = `
    "use strict";
    let x = 3, n = 0;
    const o = { p: 2, q: { r: 5 }, list: [1, 2, 3] };
    const f = () => (n++, o);
    class C {
      #v = 2;
      w = 3;
      bump() { this.#v **= 3; this.w **= 2; return [this.#v, this.w]; }
    }
    class D extends C { up() { return super.bump(); } }
    let i = 0;
    x **= 2;
    o.p **= 3;
    o["q"].r **= 2;
    f().p **= 2;
    o.list[i++] **= 3;
    exports.r = [
      2 ** 10, (-2) ** 3, 2 ** -1, 2 ** 3 ** 2, (2 ** 3) ** 2, -(2 ** 2),
      x, o.p, o.q.r, n, o.list, i,
      new D().up(),
      "3" ** 2, ({ valueOf: () => 4 }) ** 0.5,
      2n ** 64n, (-3n) ** 3n,
      [1, 2, 3].map((v) => v ** 2),
      \`\${2 ** 5}\`,
      0 ** 0, NaN ** 0, 1 ** Infinity, (-0) ** -1,
      "a ** b", /* 9 ** 9 */ 7,
    ];
  `;

  void test("means what ** means, every form of it", () => {
    const lowered = lowerPowers(FORMS);
    assert.deepEqual(powTokens(lowered), []);
    const want = runNative(FORMS).r as unknown[];
    const got = runLowered(lowered).r as unknown[];
    assert.equal(got.length, want.length);
    want.forEach((w, k) => {
      assert.deepEqual(got[k], w, `item ${k}`);
    });
    // f() ran once, and i++ once: each evaluated as the operator does.
    assert.equal(got[9], 1);
    assert.equal(got[11], 1);
  });

  void test("computes the power with the scene's pow, not the runtime's", () => {
    // V8's pow and the scene's round this one to neighbors.
    const [x, y] = [1049 / 997, 2.5];
    assert.notEqual(x ** y, LIBM.pow(x, y));
    const got = runLowered(
      lowerPowers(`let v = 2.5; let b = { v: 1049 / 997 }; b.v **= v;
        exports.r = [(1049 / 997) ** v, b.v];`),
    ).r;
    assert.deepEqual(got, [LIBM.pow(x, y), LIBM.pow(x, y)]);
  });

  void test("refuses BigInt mixed with a number, and a negative BigInt power", () => {
    const code = lowerPowers(
      `exports.mix = () => 2n ** 2; exports.neg = () => 2n ** -1n;`,
    );
    const r = runLowered(code) as Record<string, () => unknown>;
    assert.throws(() => r.mix!(), TypeError);
    assert.throws(() => r.neg!(), RangeError);
  });

  void test("leaves code with no ** as it was, and lowers once", () => {
    const plain = `exports.a = 2 * 3; // a ** in a comment\nexports.b = "**";`;
    assert.equal(lowerPowers(`exports.a = 2 * 3;`), `exports.a = 2 * 3;`);
    assert.equal(lowerPowers(plain), plain);
    const once = lowerPowers(FORMS);
    assert.equal(lowerPowers(once), once);
  });

  void test("keeps the directive, and composes with the loop guard", () => {
    const code = `"use strict";\nconst sq = (v) => v ** 2;\nexports.r = [1, 2].map(sq);`;
    const both = guardLoops(lowerPowers(code));
    assert.ok(both.startsWith(`"use strict";`));
    const r = runLowered(both).r;
    assert.deepEqual(r, [1, 4]);
    // Strict still: an undeclared write throws.
    assert.throws(() =>
      runLowered(lowerPowers(`"use strict";\nundeclared = 2 ** 2;`)),
    );
  });

  void test("names the one form it cannot lower", () => {
    assert.throws(
      () =>
        lowerPowers(
          `class K { #v = 1; static m(k) { (k || new K()).#v **= 2; } }`,
        ),
      /"\(k \|\| new K\(\)\)\.#v \*\*=": a power assigned to a private field/,
    );
  });
});
