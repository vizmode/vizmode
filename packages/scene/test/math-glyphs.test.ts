/**
 * MathJax's on-demand glyph files, as the shaper's engine loads them.
 * A file of its own: MathJax keeps a font's glyphs in its class, shared
 * by every engine in a process, so a file one test loaded would be
 * there for the next. The one that never loads runs first.
 */

import assert from "node:assert/strict";
import { mock, suite, test } from "node:test";
import { mathEngine } from "../src/math-engine.ts";
import { MATH_FONT_FILES } from "../src/shape.ts";

void suite("MathJax's glyph files", () => {
  /** Loads glyph files as Node does, failing `file` while `failing()`. */
  const loader =
    (file: string, failing: () => boolean, asked: string[] = []) =>
    (specifier: string) => {
      asked.push(specifier);
      return specifier.endsWith(`/${file}.js`) && failing()
        ? Promise.reject(new Error(`net::ERR_FAILED ${file}`))
        : import(specifier);
    };

  void test("one that will not load leaves out only the formulas that need it, and stays failed, with no clock, until a real need (#211)", async () => {
    let down = true;
    const asked: string[] = [];
    const timers = mock.method(globalThis, "setTimeout");
    try {
      const engine = mathEngine(
        loader("double-struck", () => down, asked),
        MATH_FONT_FILES,
      );
      await engine.preload();
      const tried = () =>
        asked.filter((s) => s.endsWith("/double-struck.js")).length;
      assert.equal(tried(), 1, "tried once");
      // Other formulas typeset as ever.
      engine.convert(String.raw`\frac{a}{b} + \mathcal{F}`, true);
      const unloaded = (tex: string) => {
        try {
          engine.convert(tex, true);
          return null;
        } catch (e) {
          return (e as { name?: string }).name ?? "error";
        }
      };
      // Failed, it stays so, however often or late a formula asks.
      const now = Date.now;
      Date.now = () => now() + 3_600_000;
      try {
        for (let i = 0; i < 5; i++) {
          assert.equal(unloaded(String.raw`\mathbb{A}`), "GlyphsNotLoaded");
        }
      } finally {
        Date.now = now;
      }
      down = false;
      assert.equal(unloaded(String.raw`\mathbb{A}`), "GlyphsNotLoaded");
      assert.equal(tried(), 1, "no try of its own");
      assert.equal(timers.mock.callCount(), 0, "no timer set");
      // A real need: the next formula that needs it tries again, and waits.
      assert.equal(engine.retry(), true);
      let waited: unknown;
      try {
        engine.convert(String.raw`\mathbb{A}`, true);
      } catch (e) {
        waited = (e as { retry?: unknown }).retry;
      }
      assert.ok(waited instanceof Promise, "the formula waits for the file");
      await waited;
      assert.equal(unloaded(String.raw`\mathbb{A}`), null);
      assert.equal(tried(), 2);
      assert.equal(engine.retry(), false, "nothing failed is left");
      assert.equal(timers.mock.callCount(), 0, "no timer set");
    } finally {
      timers.mock.restore();
    }
  });

  void test("are all loaded before the first formula, each tried once", async () => {
    const asked: string[] = [];
    const engine = mathEngine(
      loader("double-struck", () => false, asked),
      MATH_FONT_FILES,
    );
    await engine.preload();
    for (const file of MATH_FONT_FILES) {
      assert.equal(
        asked.filter((s) => s.endsWith(`/${file}.js`)).length,
        1,
        `${file} loaded once`,
      );
    }
    // Typesetting waits on nothing now.
    engine.convert(String.raw`\mathbb{R} \mathcal{F} \to \sum`, true);
    assert.equal(engine.retry(), false);
  });
});
