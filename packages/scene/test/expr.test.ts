import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Env, Value } from "../src/expr.ts";
import {
  ExprError,
  between,
  dependencies,
  evaluate,
  parse,
} from "../src/expr.ts";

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

  void test("keeps a backslash in a string but before a backslash or a quote, so TeX built from a param keeps its commands", () => {
    // From a session's feedback (2026-12-06): a formula that tracks a
    // slider. Every backslash was dropped, so \frac drew "frac".
    assert.equal(
      ev("'\\frac{f_2}{f_1} = ' + fixed(r, 2)", { r: 1.5 }),
      "\\frac{f_2}{f_1} = 1.50",
    );
    assert.equal(ev("'\\\\frac'"), "\\frac");
    assert.equal(ev("'\\theta \\neq \\nu'"), "\\theta \\neq \\nu");
    assert.equal(ev("'it\\'s'"), "it's");
    assert.equal(ev('"say \\"hi\\""'), 'say "hi"');
  });

  void test("reads params and calls functions", () => {
    assert.equal(ev("lr * 10", { lr: 0.25 }), 2.5);
    assert.equal(ev("clamp(x, 0, 1)", { x: 3 }), 1);
    assert.equal(ev("max(1, 5, 3)"), 5);
    assert.ok(Math.abs((ev("sin(PI / 2)") as number) - 1) < 1e-12);
  });

  void test("clamp holds to 0..1 unless given bounds, as the component kit's does", () => {
    assert.equal(ev("clamp(k)", { k: 3 }), 1);
    assert.equal(ev("clamp(k)", { k: -2 }), 0);
    assert.equal(ev("clamp(k)", { k: 0.4 }), 0.4);
    assert.equal(ev("clamp(k, 0.5)", { k: 0.2 }), 0.5);
    assert.equal(ev("clamp(k, 0, 3)", { k: 2 }), 2);
  });

  void test("a comparison counts as 1 or 0 in arithmetic and math", () => {
    assert.equal(ev("(x > 1) * (y < 2)", { x: 3, y: 1 }), 1);
    assert.equal(ev("(x > 1) * (y < 2)", { x: 3, y: 5 }), 0);
    assert.equal(ev("(x > 1) + (y < 2)", { x: 3, y: 1 }), 2);
    assert.equal(ev("0.5 * (x >= 1)", { x: 1 }), 0.5);
    assert.equal(ev("-(x > 1)", { x: 3 }), -1);
    assert.deepEqual(ev("[1, 2] * (x > 1)", { x: 0 }), [0, 0]);
    assert.equal(ev("max(x > 1, 0.25)", { x: 3 }), 1);
    // Alone it is still true or false, for props that take either.
    assert.equal(ev("x > 1", { x: 3 }), true);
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

  void test("builds objects, so a toggle can choose a whole list of marks", () => {
    // The Rust borrow-checker report's emphasis, as it was written.
    const src =
      "print ? [{lines: 5, style: 'squiggle'}, {lines: [7, 8], style: \"strike\"}] : []";
    assert.deepEqual(ev(src, { print: true }), [
      { lines: 5, style: "squiggle" },
      { lines: [7, 8], style: "strike" },
    ]);
    assert.deepEqual(ev(src, { print: false }), []);
    // Quoted keys, values computed, and a field read back.
    assert.deepEqual(ev("{'l12': n * 2, b: n > 1}", { n: 3 }), {
      l12: 6,
      b: true,
    });
    assert.equal(ev("{a: 1, b: [2, 3]}.b.y"), 3);
    assert.deepEqual(ev("{}"), {});
    // A key is only a key, even the one that names a prototype.
    const proto = ev("{__proto__: {polluted: 1}}") as Record<string, unknown>;
    assert.equal(Object.getPrototypeOf(proto), Object.prototype);
    assert.deepEqual(Object.keys(proto), ["__proto__"]);
    assert.equal(ev("str({a: 1})"), "{a: 1}");
  });

  void test("fixed never writes a negative zero", () => {
    assert.equal(ev("fixed(-0.3, 0)"), "0");
    assert.equal(ev("fixed(-0.004, 2)"), "0.00");
    assert.equal(ev("fixed(-0.6, 0)"), "-1");
    assert.equal(ev("fixed(-2.25, 1)"), "-2.3");
  });

  void test("refuses malformed objects, saying where", () => {
    assert.throws(() => parse("{a: 1, a: 2}"), /the key "a" is given twice/);
    assert.throws(() => parse("{a 1}"), /expected ":", found "1"/);
    assert.throws(
      () => parse("{1: 2}"),
      /expected a key, such as \{lines: 5\}/,
    );
    assert.throws(() => parse("{a: 1"), /expected "\}" before the end/);
    assert.throws(() => parse("{a: 1 b: 2}"), /expected ",", found "b"/);
    assert.throws(
      () => parse("{a: 1,}"),
      /expected a key, such as \{lines: 5\}, found "\}"/,
    );
    assert.throws(() => ev("{a: 1} + 1"), /cannot combine \{a: 1\} and 1/);
    assert.throws(() => ev("{a: 1}.b"), /cannot read "\.b" of \{a: 1\}/);
  });

  void test("mixes two colors by a clamped amount", () => {
    assert.equal(ev('mix("#ff0000", "#0000ff", 0)'), "#ff0000");
    assert.equal(ev('mix("#ff0000", "#0000ff", 1)'), "#0000ff");
    assert.equal(ev('mix("gold", "gray", 3)'), ev('mix("gold", "gray", 1)'));
    // Halfway is neither end, and blends as a set's color change does.
    const mid = ev('mix("gold", "gray", s)', { s: 0.5 });
    assert.equal(typeof mid, "string");
    assert.notEqual(mid, ev('mix("gold", "gray", 0)'));
    assert.throws(
      () => ev('mix("gren", "gray", 0.5)'),
      /mix\(\): "gren" is not a color/,
    );
    assert.throws(
      () => ev('mix(1, "gray", 0.5)'),
      /its first is 1, not a color/,
    );
  });

  void test("reads a layout's item and a numbered name, by an index it computes", () => {
    const seen: unknown[] = [];
    const v = evaluate(parse("@mem[pc + 1].bottom"), {
      param: () => 2,
      ref: (node, path, at) => {
        seen.push({ node, path, at });
        return [0, 0];
      },
    });
    assert.deepEqual(v, [0, 0]);
    assert.deepEqual(seen, [
      { node: "mem", path: ["bottom"], at: { item: 3 } },
    ]);
    const called: unknown[] = [];
    evaluate(parse("@mir.line(pt).y"), {
      param: () => 4.5,
      ref: (node, path, at) => {
        called.push({ node, path, at });
        return 1;
      },
    });
    assert.deepEqual(called, [
      { node: "mir", path: ["y"], at: { call: { name: "line", arg: 4.5 } } },
    ]);
    // An index after a name still indexes the point read, as before.
    assert.equal(ev("@a.top[1]", {}, { "a.top": [3, 4] }), 4);
    // What the index reads is a dependency; which item it reads is not
    // known until it is evaluated.
    const d = dependencies(parse("@mem[pc].label + @mir.line(k)"));
    assert.deepEqual([...d.params].sort(), ["k", "pc"]);
    assert.deepEqual([...d.nodes].sort(), ["mem", "mir"]);
    assert.deepEqual([...d.names], []);
    assert.deepEqual([...d.itemNames], ["mem.label"]);
  });

  void test("refuses an index that is not a number, and a call anywhere but first", () => {
    assert.throws(
      () =>
        evaluate(parse('@mem["a"]'), {
          param: () => undefined,
          ref: () => 0,
        }),
      /the index in @mem\[…\] must be a number, got "a"/,
    );
    assert.throws(
      () => parse("@code.l12.line(3)"),
      /only the first name after @code may take a number/,
    );
    assert.throws(() => parse("@code.line(1, 2)"), /takes one number/);
  });

  void test("reads between two neighbors at a fractional index, exactly at a whole one", () => {
    const points = [
      [0, 0],
      [1, 2],
      [4, 2],
    ];
    const read = (k: number) => points[k]!;
    assert.deepEqual(between(1, read, "@p[1]"), [1, 2]);
    assert.deepEqual(between(0.5, read, "@p[0.5]"), [0.5, 1]);
    assert.deepEqual(between(1.25, read, "@p[1.25]"), [1.75, 2]);
    // The last index reads only itself, not one past it.
    assert.deepEqual(between(2, read, "@p[2]"), [4, 2]);
    assert.throws(
      () => between(0.5, (k) => (k === 0 ? "a" : 1), "@p[0.5]"),
      /@p\[0.5\] reads between "a" and 1, which do not blend; give it a whole number/,
    );
  });
});
