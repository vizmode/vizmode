/**
 * The face file names in `packages/scene/fonts`, by face. A module of
 * its own, importing nothing, so that code that only names the fonts,
 * such as a hosted service cutting them for an exported page, need not
 * load the shaper and MathJax with them (`@vizmode/scene/font-files`).
 */
export const FONT_FILES: Readonly<Record<string, string>> = {
  "sans-regular": "Inter-Regular.ttf",
  "sans-italic": "Inter-Italic.ttf",
  "sans-semibold": "Inter-SemiBold.ttf",
  "sans-bold": "Inter-Bold.ttf",
  "serif-regular": "NewCM10-Book.otf",
  "serif-italic": "NewCM10-BookItalic.otf",
  "serif-bold": "NewCM10-Bold.otf",
  "mono-regular": "JetBrainsMono-Regular.ttf",
  "mono-bold": "JetBrainsMono-Bold.ttf",
};

/**
 * The characters text may draw, as ranges of code points, first to
 * last. Every viewer draws exactly these from the faces that have
 * them: the in-chat view carries the fonts cut to them, and the shaper
 * leaves out any other character wherever it runs, even where the
 * whole face has it. So a text keys the same parts on the server that
 * checks a beat and in every player, a part a beat names is drawn
 * wherever it plays, and a character no viewer can draw is reported
 * when the beat is checked rather than lost in one viewer.
 */
export const FONT_RANGES: readonly (readonly [number, number])[] = [
  [0x20, 0x7e], // ASCII
  [0xa0, 0x17f], // Latin-1 and Latin Extended-A
  [0x370, 0x3ff], // Greek
  [0x2000, 0x206f], // punctuation
  [0x2070, 0x209f], // super- and subscripts
  [0x20a0, 0x20cf], // currency
  [0x2100, 0x218f], // letterlike symbols, number forms
  [0x2190, 0x21ff], // arrows
  [0x2200, 0x22ff], // mathematical operators
  [0x2300, 0x23ff], // technical
  [0x2460, 0x24ff], // enclosed numbers and letters: ① ⓐ
  [0x2500, 0x259f], // box drawing, block elements: diagrams in code
  [0x25a0, 0x25ff], // geometric shapes
  [0x2600, 0x26ff], // symbols: ★ ♥ ☐ ⚠
  [0x2700, 0x27bf], // dingbats
  [0x27c0, 0x27ff], // ⟨ ⟩ ⟦ ⟧ and long arrows
  [0x2900, 0x29ff], // more arrows and math brackets
  [0xfb00, 0xfb06], // ligatures
];

/**
 * MathJax's on-demand glyph files that every player carries (the
 * viewer's math chunk, packages/viewer's src/chunks/math.ts), by name:
 * the common alphabets and symbols. Every shaper typesets only what
 * these and MathJax's own base files draw, refusing a formula that
 * needs another (bold or italic sans-serif math, rarer scripts), so a
 * formula the server's check accepts draws in every player, and one
 * that can't is reported when the beat is checked. As FONT_RANGES does
 * for text; packages/viewer's test/font-parity.test.ts holds the
 * players to it.
 */
export const MATH_FONT_FILES: readonly string[] = [
  "double-struck",
  "calligraphic",
  "fraktur",
  "script",
  "arrows",
  "marrows",
  "symbols",
  "shapes",
  "mshapes",
  "accents",
  "variants",
  "math",
  "latin",
  "sans-serif",
  "monospace",
];

/** Whether text may draw this code point; see {@link FONT_RANGES}. */
export function isDrawable(codePoint: number): boolean {
  return FONT_RANGES.some(([a, b]) => codePoint >= a && codePoint <= b);
}
