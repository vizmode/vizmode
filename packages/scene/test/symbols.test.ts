/**
 * The symbols of UIs and diagrams that the faces every player carries
 * lack (#161): each from one symbol font, loaded only once a text draws
 * from it; the blocks covered but for the few no font here has; and
 * each sitting on its line, in a cell of its own in monospaced text.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import * as fontkit from "fontkit";
import {
  FONT_FILES,
  SCRIPT_FONTS,
  createShaper,
  isDrawable,
  scriptFontsFor,
  scriptsIn,
} from "../src/shape.ts";
import type { Shaped, ShapedGlyph, TextOptions } from "../src/shape.ts";
import { SYMBOL_RANGES } from "../src/symbol-ranges.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { formatIssue } from "../src/mark.ts";

const fontDir = new URL("../fonts/", import.meta.url);
const read = (file: string) =>
  new Uint8Array(fs.readFileSync(new URL(file, fontDir)));
const fonts = Object.fromEntries(
  Object.entries(FONT_FILES).map(([face, file]) => [face, read(file)]),
);

/** A shaper that reads each script's fonts from disk, noting which. */
async function shaperReading(asked: string[] = []) {
  return createShaper({
    loadMathEngine: () => import("../src/math-engine.ts"),
    lazyMath: true,
    fonts,
    loadScriptFace: (s, face) => {
      asked.push(`${s.name}/${face}`);
      return read(s.faces[face]!);
    },
  });
}

const SANS: TextOptions = {
  size: 1,
  font: "sans",
  weight: "regular",
  italic: false,
  leading: 1.3,
  align: "left",
};
const MONO: TextOptions = { ...SANS, font: "mono" };

/** The blocks of symbols UIs and diagrams write in. */
const BLOCKS: readonly (readonly [number, number])[] = [
  [0x2190, 0x21ff], // Arrows
  [0x2300, 0x23ff], // Miscellaneous Technical
  [0x2500, 0x257f], // Box Drawing
  [0x2580, 0x259f], // Block Elements
  [0x25a0, 0x25ff], // Geometric Shapes
  [0x2600, 0x26ff], // Miscellaneous Symbols
  [0x2700, 0x27bf], // Dingbats
  [0x27f0, 0x27ff], // Supplemental Arrows-A
  [0x2900, 0x297f], // Supplemental Arrows-B
];

/**
 * What no font here draws: emoji, which Noto draws only in color, and
 * the scan lines. The check names them.
 */
const UNDRAWN = "⎺⎻⎼⎽⏫⏬⏰✅✊✨❌❎❔❕➕➖➗➰➿";

const SYMBOLS = SCRIPT_FONTS.filter((s) => s.name in SYMBOL_RANGES);
const faces = Object.fromEntries(
  Object.entries(FONT_FILES).map(([face, file]) => [
    face,
    fontkit.create(read(file)),
  ]),
);

/** Whether the faces every player carries draw `cp` in every style. */
function everyStyleDraws(cp: number): boolean {
  const styles = [
    ["sans-regular", "serif-regular", "mono-regular"],
    ["sans-italic", "serif-italic", "mono-regular"],
    ["sans-semibold", "serif-bold", "mono-bold"],
    ["sans-bold", "serif-bold", "mono-bold"],
  ];
  return styles.every((style) =>
    style.some((face) => faces[face]!.hasGlyphForCodePoint(cp)),
  );
}

/** Where each glyph's ink is, by its text. */
function ink(g: ShapedGlyph) {
  const xs = g.path.flatMap((s) => s.pts.filter((_, i) => i % 2 === 0));
  const ys = g.path.flatMap((s) => s.pts.filter((_, i) => i % 2 === 1));
  return {
    x0: Math.min(...xs),
    x1: Math.max(...xs),
    y0: Math.min(...ys),
    y1: Math.max(...ys),
  };
}

const glyph = (shaped: Shaped, text: string) =>
  shaped.glyphs.find((g) => g.text === text)!;

void suite("symbol fonts", () => {
  void test("each symbol the faces every player carries lack belongs to one symbol font", () => {
    const name = (ch: string) => scriptFontsFor(ch.codePointAt(0)!)?.name;
    assert.equal(name("✻"), "dingbats");
    assert.equal(name("⏵"), "dingbats");
    assert.equal(name("⏺"), "dingbats");
    assert.equal(name("✔"), "dingbats");
    assert.equal(name("✘"), "dingbats");
    assert.equal(name("⎿"), "symbols");
    assert.equal(name("↯"), "arrows");
    assert.equal(name("⤴"), "arrows");
    // What those faces draw stays theirs, and emoji no font's.
    for (const ch of "a→⇒✓✗⌘⏎─█♥★") {
      assert.equal(name(ch), undefined, ch);
    }
    assert.equal(name("✅"), undefined);
  });

  void test("the blocks are drawn, each symbol once, but for what no font here has", () => {
    const left: string[] = [];
    for (const [a, b] of BLOCKS) {
      for (let cp = a; cp <= b; cp++) {
        if (!/\p{Assigned}/u.test(String.fromCodePoint(cp))) {
          continue;
        }
        assert.ok(isDrawable(cp), `U+${cp.toString(16)} is in FONT_RANGES`);
        const holding = SYMBOLS.filter((s) =>
          s.ranges.some(([x, y]) => cp >= x && cp <= y),
        );
        assert.ok(holding.length <= 1, `U+${cp.toString(16)} is in one font`);
        if (holding.length === 0 && !everyStyleDraws(cp)) {
          left.push(String.fromCodePoint(cp));
        }
      }
    }
    assert.equal(left.join(""), UNDRAWN);
  });

  void test("each symbol font draws exactly what it holds, which the faces every player carry lack", () => {
    for (const s of SYMBOLS) {
      const file = fontkit.create(read(s.faces["sans-regular"]!));
      let count = 0;
      for (const [a, b] of s.ranges) {
        for (let cp = a; cp <= b; cp++) {
          count++;
          assert.ok(file.hasGlyphForCodePoint(cp), `${s.name} draws ${cp}`);
          assert.ok(!everyStyleDraws(cp), `U+${cp.toString(16)} is lacked`);
        }
      }
      assert.ok(count > 0);
    }
  });

  void test("scriptsIn finds a symbol font only where a text writes its symbols", () => {
    assert.deepEqual(scriptsIn("Plain → ⇒ ✓ ✗ ⌘ ─ █"), []);
    assert.deepEqual(
      scriptsIn("✻ Thinking ⎿ ↯ ✔").map((s) => s.name),
      ["dingbats", "symbols", "arrows"],
    );
  });
});

void suite("shaping symbols", () => {
  void test("a text with no symbol a face lacks loads no symbol font", async () => {
    const asked: string[] = [];
    const shaper = await shaperReading(asked);
    shaper.text("Done ✓, skipped ✗ → next ⌘K ⏎ ─┼─", SANS);
    shaper.text("Done ✓, skipped ✗ → next ⌘K ⏎ ─┼─", MONO);
    assert.deepEqual(asked, []);
  });

  void test("✻ ↯ ⏵ ⎿ ✓ ✗ draw, each from its font, loading only those", async () => {
    const asked: string[] = [];
    const shaper = await shaperReading(asked);
    for (const style of [SANS, MONO]) {
      const shaped = shaper.text("✻ ↯ ⏵ ⎿ ✓ ✗", style);
      assert.equal(shaped.missing, undefined);
      assert.deepEqual(
        shaped.glyphs.map((g) => g.text),
        ["✻", "↯", "⏵", "⎿", "✓", "✗"],
      );
    }
    assert.deepEqual(asked.sort(), [
      "arrows/sans-regular",
      "dingbats/sans-regular",
      "symbols/sans-regular",
    ]);
  });

  void test("a symbol sits on the line, as tall as the letters around it", async () => {
    const shaper = await shaperReading();
    for (const style of [SANS, MONO]) {
      const shaped = shaper.text("H ✻ ↯ ⏵ ⎿ ✔ ✘ ⏺", style);
      const h = ink(glyph(shaped, "H"));
      for (const ch of "✻↯⏵⎿✔✘⏺") {
        const g = ink(glyph(shaped, ch));
        const middle = (g.y0 + g.y1) / 2;
        // Its middle near a capital's, and no taller than a line.
        assert.ok(
          Math.abs(middle - (h.y0 + h.y1) / 2) < 0.16,
          `${style.font} ${ch}: middle ${middle}, H ${h.y0}..${h.y1}`,
        );
        assert.ok(
          g.y1 - g.y0 < 1,
          `${style.font} ${ch} is no taller than a line`,
        );
        assert.ok(g.y0 > -0.25, `${style.font} ${ch} stands on the line`);
      }
    }
  });

  void test("in monospaced text, a symbol takes one cell, so the columns stay in line", async () => {
    const shaper = await shaperReading();
    const plain = shaper.text("a Read", MONO);
    const at = (s: Shaped, text: string) => glyph(s, text).cell![0];
    for (const line of ["✻ Read", "⏺ Read", "⎿ Read", "↯ Read", "✔ Read"]) {
      const shaped = shaper.text(line, MONO);
      assert.ok(
        Math.abs(at(shaped, "R") - at(plain, "R")) < 1e-9,
        `${line}: R at ${at(shaped, "R")}, not ${at(plain, "R")}`,
      );
      // Its ink inside its cell.
      const sym = glyph(shaped, Array.from(line)[0]!);
      const box = ink(sym);
      assert.ok(box.x0 >= sym.cell![0] && box.x1 <= sym.cell![1], line);
    }
    // In proportional text, it keeps its own width.
    const sans = shaper.text("✻ Read", SANS);
    const star = glyph(sans, "✻");
    assert.ok(star.cell![1] - star.cell![0] > 0.7);
  });

  void test("the check warns of no symbol a font draws, and still names one none does", async () => {
    const shaper = await shaperReading();
    const frame = evaluateScene(
      {
        name: "main",
        params: {},
        camera: {},
        nodes: [
          {
            id: "term",
            use: "Code",
            props: {
              lang: "text",
              source:
                "✻ Thinking… (esc to interrupt)\n  ⎿  Read 3 files ✓ ✗ ↯ ⏵",
            },
          },
          {
            id: "label",
            use: "Text",
            props: { text: "✻ ↯ ⏵ ⎿ ✓ ✗ done ✅" },
            place: { center: [0, -3] },
          },
        ],
      },
      new Map(STANDARD_COMPONENTS),
      shaper,
    );
    const warned = frame.issues.map(formatIssue).join("\n");
    assert.doesNotMatch(warned, /U\+(273B|21AF|23F5|23BF|2713|2717)/);
    assert.match(warned, /"✅" \(U\+2705\)/);
  });
});
