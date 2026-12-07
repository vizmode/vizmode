/**
 * MathJax's on-demand glyph files, as the shaper's engine loads them.
 * A file of its own: MathJax keeps a font's glyphs in its class, shared
 * by every engine in a process, so a file one test loaded would be
 * there for the next. The one that never loads runs first.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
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

  void test("one that will not load leaves out only the formulas that need it, until it loads", async () => {
    let down = true;
    const engine = mathEngine(
      loader("double-struck", () => down),
      MATH_FONT_FILES,
      { retries: [0], againAfter: 0 },
    );
    await engine.preload();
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
    assert.equal(unloaded(String.raw`\mathbb{A}`), "GlyphsNotLoaded");
    // Back up: the next ask tries again, and once loaded it typesets.
    down = false;
    assert.equal(unloaded(String.raw`\mathbb{A}`), "GlyphsNotLoaded");
    for (let i = 0; i < 50 && unloaded(String.raw`\mathbb{A}`) !== null; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(unloaded(String.raw`\mathbb{A}`), null);
  });

  void test("are all loaded before the first formula, each tried again when it fails", async () => {
    let failures = 2;
    const asked: string[] = [];
    const engine = mathEngine(
      loader("double-struck", () => failures-- > 0, asked),
      MATH_FONT_FILES,
      { retries: [0, 0, 0] },
    );
    await engine.preload();
    assert.equal(
      asked.filter((s) => s.endsWith("/double-struck.js")).length,
      3,
      "tried until it loaded",
    );
    for (const file of MATH_FONT_FILES) {
      assert.ok(
        asked.some((s) => s.endsWith(`/${file}.js`)),
        `${file} loaded`,
      );
    }
    // Typesetting waits on nothing now.
    engine.convert(String.raw`\mathbb{R} \mathcal{F} \to \sum`, true);
  });
});
