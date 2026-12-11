/**
 * The functions an expression and a component share are one list, in
 * the manual and the components guide alike, and give one answer for
 * the same arguments, whichever calls them.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  STANDARD_COMPONENTS,
  VIZMODE_MODULE,
  evaluate,
  parse,
} from "@vizmode/scene";
import {
  EXPRESSION_ONLY,
  SHARED_FUNCTIONS,
  sharedFunctions,
} from "../src/functions.ts";
import { guideText } from "../src/guides.ts";
import { manual } from "../src/primer.ts";

const env = { param: () => undefined, ref: () => 0 };
const expr = (src: string) => evaluate(parse(src), env);

/** Arguments to try each shared function with, as written in both. */
const SAMPLES: Readonly<Record<string, readonly string[]>> = {
  clamp: ["1.5", "-0.2", "0.4, 0, 0.3", "7, 2, 5"],
  lerp: ["2, 4, 0.25", "0, 10, 1.5"],
  smoothstep: ["0.3", "-1", "2"],
  remap: ["0.35, 0.2, 0.5", "0.35, 0.2, 0.5, 0, 90", "0.1, 0.2, 0.5, 0, 90"],
  window: ["0.5, 0.2, 0.8", "0.5, 0.2, 0.8, 'linear'", "0.9, 0.2, 0.8"],
  between: ["0.3, 0, 0.5", "0.5, 0, 0.5, 0.1", "0.2, -Infinity, 0.5"],
  wrap: ["3.25", "-0.5", "7, 3"],
  triangle: ["0.25", "0.75"],
  square: ["0.25", "0.75", "0.25, 0.2"],
  mix: ["'#000000', '#ffffff', 0.5", "'#000000', '#ffffff', 1.5"],
};

void suite("functions shared by expressions and components", () => {
  void test("each is in the kit and in expressions, and gives the same answer in both", () => {
    const kit = VIZMODE_MODULE as unknown as Record<
      string,
      (...args: unknown[]) => unknown
    >;
    for (const [name] of SHARED_FUNCTIONS) {
      assert.equal(typeof kit[name], "function", `the kit has ${name}`);
      const samples = SAMPLES[name];
      assert.ok(samples !== undefined, `${name} is tried`);
      for (const args of samples) {
        const values = args
          .split(/,\s*/)
          .map((a) => (a.startsWith("'") ? a.slice(1, -1) : Number(a)));
        assert.deepEqual(
          expr(`${name}(${args})`),
          kit[name]!(...values),
          `${name}(${args})`,
        );
      }
    }
  });

  void test("the manual and the components guide list them in the same words", () => {
    const line = sharedFunctions();
    assert.ok(manual(STANDARD_COMPONENTS).includes(line));
    assert.ok(guideText("components", STANDARD_COMPONENTS).includes(line));
  });

  void test("every function the manual names for expressions alone is one", () => {
    const names = [
      ...EXPRESSION_ONLY.matchAll(/\b([a-z][a-z0-9]*)(?=[\s(,]|$)/g),
    ]
      .map((m) => m[1]!)
      .filter(
        (n) =>
          ![
            "each",
            "in",
            "radians",
            "degrees",
            "for",
            "points",
            "and",
            "value",
            "digits",
            "style",
            "compact",
            "as",
            "or",
            "guide",
            "math",
            "x",
            "y",
            "r",
            "a",
            "b",
          ].includes(n),
      );
    assert.ok(names.length > 20, names.join(" "));
    for (const name of names) {
      assert.doesNotThrow(
        () => parse(`${name}(1)`),
        `${name} is an expression function`,
      );
      assert.doesNotMatch(
        (() => {
          try {
            expr(`${name}(1, 1)`);
            return "";
          } catch (err) {
            return (err as Error).message;
          }
        })(),
        /unknown function/,
        name,
      );
    }
    for (const constant of ["PI", "TAU", "E", "Infinity"]) {
      assert.equal(typeof expr(constant), "number", constant);
    }
  });

  void test("the components guide names everything a component can import", () => {
    const guide = guideText("components", STANDARD_COMPONENTS);
    const line = /of all it offers: ([^\n]*)/.exec(guide)?.[1] ?? "";
    for (const name of Object.keys(VIZMODE_MODULE)) {
      if (!name.startsWith("__")) {
        assert.ok(line.split(", ").includes(name), name);
      }
    }
    assert.ok(line.includes("clamp") && line.includes("fitText"));
  });

  void test("a param named like a function is still read as the param", () => {
    const withParam = evaluate(parse("square + 1"), {
      param: (n) => (n === "square" ? 2 : undefined),
      ref: () => 0,
    });
    assert.equal(withParam, 3);
  });
});
