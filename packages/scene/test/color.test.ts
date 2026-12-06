import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  BACKGROUND,
  PALETTE,
  formatColor,
  luminance,
  onLight,
  parseColor,
} from "../src/color.ts";

const light = (c: string) => formatColor(onLight(parseColor(c)));
const hue = (c: string) => {
  // Hue in Oklab terms, from the a/b plane, via the sRGB components' order.
  const [r, g, b] = parseColor(c);
  return Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);
};

void suite("onLight", () => {
  void test("takes the dark background to white and ink to near-black", () => {
    assert.equal(light(BACKGROUND), "#ffffff");
    // Ink is a warm white; it becomes a warm near-black, legible on white.
    const ink = onLight(parseColor(PALETTE.ink!));
    assert.ok((1 + 0.05) / (luminance(ink) + 0.05) > 14, formatColor(ink));
  });

  void test("keeps hues, darkened enough to read on white", () => {
    for (const name of [
      "blue",
      "teal",
      "green",
      "yellow",
      "orange",
      "red",
      "purple",
    ]) {
      const before = PALETTE[name]!;
      const after = light(before);
      assert.ok(
        Math.abs(hue(after) - hue(before)) < 0.25,
        `${name}: ${before} → ${after} keeps its hue`,
      );
      const contrast = (1 + 0.05) / (luminance(parseColor(after)) + 0.05);
      assert.ok(
        contrast > 1.8,
        `${name}: ${after} stands out from white (${contrast.toFixed(2)})`,
      );
    }
  });

  void test("keeps transparency", () => {
    assert.equal(onLight([0.5, 0.5, 0.5, 0.4])[3], 0.4);
  });
});
