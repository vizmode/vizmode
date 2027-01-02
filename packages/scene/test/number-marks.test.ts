/**
 * The point and the comma in a number (src/number-marks.ts) stand clear
 * of the digits on both sides, in every face, on the outlines as drawn.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import * as fontkit from "fontkit";
import { testShaper } from "./fixtures.ts";
import { FONT_FILES } from "../src/font-files.ts";
import type { Path } from "../src/path.ts";
import type { TextOptions } from "../src/shape.ts";

const shaper = await testShaper();
const DIGITS = Array.from("0123456789");
/** How far the mark's ink is from either digit's, side to side, of the type's size. */
const CLEAR = 0.09;

/** A face by its name, and how far it leans: across for each unit up. */
const FACES = Object.entries(FONT_FILES).map(([name, file]) => {
  const [font, style] = name.split("-") as [TextOptions["font"], string];
  const italic = style === "italic";
  const { italicAngle } = fontkit.create(
    fs.readFileSync(new URL(`../fonts/${file}`, import.meta.url)),
  ) as unknown as { italicAngle: number };
  return {
    name,
    lean: Math.tan((-italicAngle * Math.PI) / 180),
    options: {
      size: 1,
      font,
      weight: italic ? "regular" : (style as TextOptions["weight"]),
      italic,
      leading: 1.2,
      align: "left",
    } satisfies TextOptions,
  };
});

/** A glyph's ink from side to side, a slanted face's stood upright. */
function sides(path: Path, lean: number): [number, number] {
  let [low, high] = [Infinity, -Infinity];
  for (const { pts } of path) {
    for (let i = 0; i + 7 < pts.length; i += 6) {
      for (let k = 0; k <= 16; k++) {
        const t = k / 16;
        const u = 1 - t;
        const on = (d: 0 | 1): number =>
          u * u * u * pts[i + d]! +
          3 * t * u * u * pts[i + 2 + d]! +
          3 * t * t * u * pts[i + 4 + d]! +
          t * t * t * pts[i + 6 + d]!;
        const x = on(0) - lean * on(1);
        low = Math.min(low, x);
        high = Math.max(high, x);
      }
    }
  }
  return [low, high];
}
const regular = FACES.find((f) => f.name === "sans-regular")!;
const widthOf = (text: string): number =>
  shaper.text(text, regular.options).box.x1;

void suite("marks in numbers", () => {
  void test("a point and a comma stand clear of every pair of digits, in every face", () => {
    assert.equal(FACES.length, 9);
    const close: string[] = [];
    for (const { name, lean, options } of FACES) {
      for (const mark of [".", ","]) {
        for (const a of DIGITS) {
          for (const b of DIGITS) {
            const text = `${a}${mark}${b}`;
            const [l, m, r] = shaper
              .text(text, options)
              .glyphs.map((g) => sides(g.path, lean));
            const [left, right] = [m![0] - l![1], r![0] - m![1]];
            if (left < CLEAR || right < CLEAR) {
              close.push(
                `${name} ${text}: ${left.toFixed(3)}, ${right.toFixed(3)}`,
              );
            }
          }
        }
      }
    }
    assert.deepEqual(close, []);
  });

  void test("wherever the number is, and the text stays as written", () => {
    for (const text of ["27.1 of 100", "27,347 women", "(7.1)", "1.1.7"]) {
      const s = shaper.text(text, regular.options);
      assert.deepEqual(s.lines, [text]);
      assert.equal(
        s.glyphs.map((g) => g.text).join(""),
        text.replaceAll(" ", ""),
      );
    }
    // Each mark inside takes its own room, and a digit its own.
    const own = (s: string): number =>
      Array.from(s).reduce((sum, c) => sum + widthOf(c), 0);
    for (const text of ["7.1", "27,347", "11,711", "1.1.7"]) {
      assert.ok(Math.abs(widthOf(text) - own(text)) < 1e-9, text);
    }
  });

  void test("elsewhere the face's kerning is as it was", () => {
    // A point that ends a sentence, and a comma before a space.
    for (const text of ["7.", "7.a", "To", "AV"]) {
      const own = Array.from(text).reduce((sum, c) => sum + widthOf(c), 0);
      assert.ok(widthOf(text) < own - 0.05, text);
    }
  });
});
