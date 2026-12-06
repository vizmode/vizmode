import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  BACKGROUND,
  PALETTE,
  formatColor,
  luminance,
  notAColor,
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

void suite("notAColor", () => {
  void test("lists the palette, and names the nearest color where there is one", () => {
    const listed =
      /use a palette name, ink white gray blue teal green yellow gold orange red pink purple, each also -light and -dark/;
    assert.match(notAColor("muted"), listed);
    assert.doesNotMatch(notAColor("muted"), /did you mean/);
    assert.match(notAColor("violet"), /\(did you mean "purple"\?\)$/);
    assert.match(notAColor("gren"), /\(did you mean "green"\?\)$/);
    assert.match(notAColor("light blue"), /\(did you mean "blue-light"\?\)$/);
    assert.match(notAColor("darkred"), /\(did you mean "red-dark"\?\)$/);
    assert.throws(() => parseColor("violet"), /did you mean "purple"/);
  });

  void test("every color it names is in the palette", () => {
    for (const name of ["violet", "cyan", "brown", "navy", "deep violet"]) {
      const near = /did you mean "([^"]+)"/.exec(notAColor(name))?.[1];
      assert.ok(near !== undefined && near in PALETTE, `${name}: ${near}`);
    }
  });
});
