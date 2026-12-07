/**
 * The math chunk: MathJax, and the glyph files for the common alphabets
 * and symbols, which a story needs only when it typesets a formula.
 * The viewer loads it then (scene's `lazyMath`): a page that carries
 * everything imports it, and the site's player has the page around it
 * fetch it as a file of its own (scripts/build-chunks.ts), kept by the
 * browser for every story.
 */

export { mathEngine } from "@vizmode/scene/math-engine";

/**
 * MathJax's glyph files every player carries: exactly scene's
 * MATH_FONT_FILES, which the shaper refuses to go beyond wherever it
 * typesets (test/font-parity.test.ts holds the two to one list). A
 * glob takes only a literal pattern, so the list is written again here.
 */
const FILES = import.meta.glob(
  "../../node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/{double-struck,calligraphic,fraktur,script,arrows,marrows,symbols,shapes,mshapes,accents,variants,math,latin,sans-serif,monospace}.js",
);

/** One of MathJax's glyph files, as it asks for it by module name. */
export function loadMathModule(specifier: string): Promise<unknown> {
  const name = specifier.split("/").pop()!;
  const key = Object.keys(FILES).find((k) => k.endsWith(`/${name}`));
  return key === undefined
    ? Promise.reject(
        new Error(`the player does not carry the glyphs in ${name}`),
      )
    : FILES[key]!();
}
