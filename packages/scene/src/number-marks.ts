/**
 * The point and the comma inside a number, kept clear of its digits.
 *
 * A face's kerning is for reading words: Inter tucks a point a quarter
 * of the type's size under the 7 before it, and nearly a fifth under the
 * 1 after it. At a sentence's end that looks well. In "27.1" it hides
 * the point, and the number reads as 271. So between two digits a point
 * and a comma keep the room they were drawn with, in any face, while
 * the text stays as written for whoever copies, reads or searches it.
 */

import type { GlyphPosition, GlyphRun } from "fontkit";

const POINT = 0x2e;
const COMMA = 0x2c;
const DIGIT = /^\p{Nd}$/u;

const isDigit = (codePoints: readonly number[] | undefined): boolean =>
  codePoints?.length === 1 && DIGIT.test(String.fromCodePoint(codePoints[0]!));

/**
 * Where a run's glyphs go: as the face places them, but with no kerning
 * on either side of a point or a comma between two digits.
 */
export function placedNumbers({
  glyphs,
  positions,
}: GlyphRun): readonly GlyphPosition[] {
  const opened = new Set<number>();
  glyphs.forEach(({ codePoints }, i) => {
    if (
      codePoints.length === 1 &&
      (codePoints[0] === POINT || codePoints[0] === COMMA) &&
      isDigit(glyphs[i - 1]?.codePoints) &&
      isDigit(glyphs[i + 1]?.codePoints)
    ) {
      // A pair's kerning is taken from the first of the two.
      opened.add(i - 1).add(i);
    }
  });
  return opened.size === 0
    ? positions
    : positions.map((p, i) =>
        opened.has(i) ? { ...p, xAdvance: glyphs[i]!.advanceWidth } : p,
      );
}
