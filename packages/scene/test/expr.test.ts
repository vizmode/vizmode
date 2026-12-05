import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Env, Value } from "../src/expr.ts";
import { ExprError, dependencies, evaluate, parse } from "../src/expr.ts";

const env = (
  params: Record<string, Value> = {},
  refs: Record<string, Value> = {},
): Env => ({
  param: (name) => params[name],
  ref: (node, path) => {
    const v = refs[[node, ...path].join(".")];
    if (v === undefined) {
      throw new ExprError(`no @${node}.${path.join(".")}`);
    }
    return v;
  },
});

const ev = (
  src: string,
  params?: Record<string, Value>,
  refs?: Record<string, Value>,
) => evaluate(parse(src), env(params, refs));

void suite("expressions", () => {
  void test("follows arithmetic precedence, with ^ right-associative above unary minus", () => {
    assert.equal(ev("1 + 2 * 3"), 7);
    assert.equal(ev("(1 + 2) * 3"), 9);
    assert.equal(ev("2 ^ 3 ^ 2"), 512);
    assert.equal(ev("-2 ^ 2"), -4);
    assert.equal(ev("7 % 3"), 1);
    assert.equal(ev("-1 % 3"), 2);
  });

  void test("reads params and calls functions", () => {
    assert.equal(ev("lr * 10", { lr: 0.25 }), 2.5);
    assert.equal(ev("clamp(x, 0, 1)", { x: 3 }), 1);
    assert.equal(ev("max(1, 5, 3)"), 5);
    assert.ok(Math.abs((ev("sin(PI / 2)") as number) - 1) < 1e-12);
  });

  void test("does vector arithmetic elementwise and broadcasts scalars", () => {
    assert.deepEqual(ev("[1, 2] + [3, 4]"), [4, 6]);
    assert.deepEqual(ev("[1, 2] * 2"), [2, 4]);
    assert.deepEqual(
      ev("@a.right + [0.5, 0]", {}, { "a.right": [1, 1] }),
      [1.5, 1],
    );
    assert.equal(ev("@a.top.y", {}, { "a.top.y": 3 }), 3);
    assert.equal(ev("[3, 4].y"), 4);
    assert.equal(ev("len([3, 4])"), 5);
  });

  void test("returns booleans from comparisons and supports conditionals", () => {
    assert.equal(ev("lr > 1", { lr: 2 }), true);
    assert.equal(ev("!(lr > 1)", { lr: 2 }), false);
    assert.equal(
      ev('lr > 1 ? "diverges" : "converges"', { lr: 0.5 }),
      "converges",
    );
    assert.equal(ev("true && false"), false);
  });

  void test("joins strings and formats numbers without float noise", () => {
    assert.equal(ev('"lr = " + lr', { lr: 0.1 + 0.2 }), "lr = 0.3");
  });

  void test("reports syntax errors with their column", () => {
    assert.throws(
      () => parse("1 + * 2"),
      (e: ExprError) => e.column === 5,
    );
    assert.throws(() => parse("[1, 2"), /expected "\]" before the end/);
    assert.throws(() => parse("foo(1)"), /unknown function "foo"/);
    assert.throws(() => parse("1 $ 2"), /unexpected "\$"/);
  });

  void test("reports type errors by naming the values", () => {
    assert.throws(() => ev("[1, 2] + [1, 2, 3]"), /different lengths/);
    assert.throws(() => ev("missing + 1"), /unknown param "missing"/);
    assert.throws(() => ev('sqrt("a")'), /needs a number/);
  });

  void test("lists the params and nodes an expression depends on", () => {
    const d = dependencies(parse("@a.right + [lr * x, @b.top.y]"));
    assert.deepEqual([...d.params].sort(), ["lr", "x"]);
    assert.deepEqual([...d.nodes].sort(), ["a", "b"]);
  });
});
