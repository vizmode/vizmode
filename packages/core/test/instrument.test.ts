import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { guardLoops } from "../src/instrument.ts";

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
