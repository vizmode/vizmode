/**
 * Text in the scripts beyond the faces every player carries: each from
 * its own fonts, loaded only once a text draws from them; right to left
 * where it runs so, with numbers and Latin inside it left to right;
 * lines of Chinese and Japanese broken between their characters; and
 * a script no font draws named whole by the check.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { bidiLevels, visualOrder } from "../src/bidi.ts";
import {
  FONT_FILES,
  PendingError,
  SCRIPT_FONTS,
  createShaper,
  scriptFontsFor,
  scriptsIn,
} from "../src/shape.ts";
import type { ScriptFonts, Shaped, TextOptions } from "../src/shape.ts";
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

const STYLE: TextOptions = {
  size: 1,
  font: "sans",
  weight: "regular",
  italic: false,
  leading: 1.3,
  align: "left",
};

/** Where each glyph's ink starts across, by its text, in reading order. */
function lefts(shaped: Shaped): { text: string; x: number }[] {
  return shaped.glyphs.map((g) => ({
    text: g.text,
    x: Math.min(...g.path.flatMap((s) => s.pts.filter((_, i) => i % 2 === 0))),
  }));
}

void suite("script fonts", () => {
  void test("each script's characters belong to its fonts, and Latin to none", () => {
    const name = (ch: string) => scriptFontsFor(ch.codePointAt(0)!)?.name;
    assert.equal(name("a"), undefined);
    assert.equal(name("α"), undefined);
    assert.equal(name("ש"), "hebrew");
    assert.equal(name("ب"), "arabic");
    assert.equal(name("क"), "devanagari");
    assert.equal(name("ক"), "bengali");
    assert.equal(name("த"), "tamil");
    assert.equal(name("Ж"), "cyrillic");
    assert.equal(name("ɑ"), "ipa");
    assert.equal(name("ế"), "latin");
    assert.equal(name("ἀ"), "greek");
    assert.equal(name("𐤀"), "phoenician");
    assert.equal(name("𒀭"), "cuneiform");
    assert.equal(name("𓀀"), "hieroglyphs");
    // Chinese and Japanese, sliced so that a story loads the common part.
    assert.equal(name("か"), "kana");
    assert.equal(name("。"), "kana");
    assert.equal(name("汉"), "hanzi");
    assert.equal(name("漢"), "hanzi");
    assert.equal(name("한"), "hangul");
    assert.match(name("龘")!, /^hanzi\d$/);
    assert.equal(name("😀"), undefined);
    assert.equal(name("ཀ"), undefined);
  });

  void test("scriptsIn names each script a text uses, once, in order", () => {
    assert.deepEqual(
      scriptsIn("Hello שלום, مرحبا, שלום").map((s) => s.name),
      ["hebrew", "arabic"],
    );
    assert.deepEqual(scriptsIn("Plain Latin, Ελληνικά, → ∀x"), []);
  });

  void test("every face is a file in the fonts folder", () => {
    for (const s of SCRIPT_FONTS) {
      for (const file of Object.values(s.faces)) {
        assert.ok(fs.existsSync(new URL(file, fontDir)), file);
      }
    }
  });
});

void suite("shaping a script", () => {
  void test("a text in English loads no script's fonts", async () => {
    const asked: string[] = [];
    const shaper = await shaperReading(asked);
    shaper.text("Levers trade distance for force: 2 × 3 → 6 ∀x", STYLE);
    assert.deepEqual(asked, []);
  });

  void test("Hebrew loads only Hebrew, and draws every letter", async () => {
    const asked: string[] = [];
    const shaper = await shaperReading(asked);
    const shaped = shaper.text("שלום", STYLE);
    assert.deepEqual(asked, ["hebrew/sans-regular"]);
    assert.equal(shaped.missing, undefined);
    assert.deepEqual(
      shaped.glyphs.map((g) => g.text),
      ["ש", "ל", "ו", "ם"],
    );
  });

  void test("right to left: the first letter is rightmost, and keys follow the text", async () => {
    const shaper = await shaperReading();
    const xs = lefts(shaper.text("שלום", STYLE));
    for (let i = 1; i < xs.length; i++) {
      assert.ok(xs[i]!.x < xs[i - 1]!.x, JSON.stringify(xs));
    }
    const words = shaper.text("שלום עולם", STYLE);
    const shin = lefts(words)[0]!;
    const lastMem = lefts(words).at(-1)!;
    assert.equal(shin.text, "ש");
    assert.ok(shin.x > lastMem.x, "the second word is left of the first");
    assert.deepEqual(
      words.glyphs.map((g) => g.key),
      ["u5e9", "u5dc", "u5d5", "u5dd", "u5e2", "u5d5.1", "u5dc.1", "u5dd.1"],
    );
  });

  void test("numbers run left to right inside right-to-left text", async () => {
    const shaper = await shaperReading();
    const xs = lefts(shaper.text("שנת 2024", STYLE));
    const digits = xs.filter((g) => /\d/.test(g.text));
    assert.deepEqual(
      digits.map((d) => d.text),
      ["2", "0", "2", "4"],
    );
    for (let i = 1; i < digits.length; i++) {
      assert.ok(digits[i]!.x > digits[i - 1]!.x, "digits read left to right");
    }
    const hebrew = xs.filter((g) => /[א-ת]/.test(g.text));
    assert.ok(
      Math.max(...digits.map((d) => d.x)) < Math.min(...hebrew.map((h) => h.x)),
      "the number, read last, is leftmost",
    );
  });

  void test("a Hebrew word inside English keeps its place, reversed within", async () => {
    const shaper = await shaperReading();
    const xs = lefts(shaper.text("The word שלום means peace", STYLE));
    const at = (t: string) => xs.find((g) => g.text === t)!.x;
    assert.ok(at("d") < at("ם") && at("ם") < at("ש") && at("ש") < at("m"));
  });

  void test("brackets in right-to-left text are mirrored", async () => {
    const shaper = await shaperReading();
    const xs = lefts(shaper.text("(שלום)", STYLE));
    const sorted = [...xs].sort((a, b) => a.x - b.x);
    assert.equal(sorted[0]!.text, "(");
    assert.equal(sorted.at(-1)!.text, ")");
  });

  void test("Arabic joins, and every glyph stands for a character", async () => {
    const shaper = await shaperReading();
    const shaped = shaper.text("العربية", STYLE);
    assert.equal(shaped.missing, undefined);
    assert.ok(shaped.glyphs.every((g) => g.text !== ""));
    // Joined forms are narrower than the letters set apart.
    const apart = shaper.text("ا ل ع ر ب ي ة", STYLE);
    assert.ok(shaped.box.x1 < apart.box.x1);
  });

  void test("Devanagari reorders its vowel sign before the consonant", async () => {
    const shaper = await shaperReading();
    const xs = lefts(shaper.text("कि", STYLE));
    const sign = xs.find((g) => g.text === "ि")!;
    const ka = xs.find((g) => g.text === "क")!;
    assert.ok(sign.x < ka.x, JSON.stringify(xs));
  });

  void test("a letter with a combining mark is drawn whole from one face", async () => {
    const shaper = await shaperReading();
    const shaped = shaper.text("t̪ʰ", STYLE);
    assert.equal(shaped.missing, undefined);
    assert.deepEqual(
      shaped.glyphs.map((g) => g.text),
      ["t", "̪", "ʰ"],
    );
  });

  void test("Chinese and Japanese break between characters, never before a closing mark", async () => {
    const shaper = await shaperReading();
    const one = shaper.text(
      "日本語の文章は空白なしで書かれ、行の途中で折り返されます。",
      STYLE,
    );
    const wrapped = shaper.text(
      "日本語の文章は空白なしで書かれ、行の途中で折り返されます。",
      { ...STYLE, maxWidth: 8 },
    );
    assert.ok(wrapped.box.x1 <= 8 + 1e-9);
    assert.ok(wrapped.box.y0 < one.box.y0 - 1, "it wraps to more lines");
    const rows = new Map<number, string>();
    for (const g of wrapped.glyphs) {
      const row = g.slot![0];
      rows.set(row, (rows.get(row) ?? "") + g.text);
    }
    for (const line of [...rows.values()].slice(1)) {
      assert.doesNotMatch(line, /^[、。]/);
    }
  });

  void test("a text waits for a face still loading, then draws", async () => {
    let release: () => void = () => undefined;
    const arrived = new Promise<void>((done) => (release = done));
    const shaper = await createShaper({
      loadMathEngine: () => import("../src/math-engine.ts"),
      lazyMath: true,
      fonts,
      loadScriptFace: async (s: ScriptFonts, face: string) => {
        await arrived;
        return read(s.faces[face]!);
      },
    });
    assert.throws(() => shaper.text("שלום", STYLE), PendingError);
    release();
    try {
      shaper.text("שלום", STYLE);
    } catch (err) {
      assert.ok(err instanceof PendingError);
      await err.ready;
    }
    assert.equal(shaper.text("שלום", STYLE).glyphs.length, 4);
  });

  void test("a face that fails to load stays failed, its letters left out and said, until a need tries again", async () => {
    let online = false;
    let asked = 0;
    const shaper = await createShaper({
      loadMathEngine: () => import("../src/math-engine.ts"),
      lazyMath: true,
      fonts,
      loadScriptFace: async (s: ScriptFonts, face: string) => {
        asked++;
        if (!online) {
          throw new Error("offline");
        }
        return read(s.faces[face]!);
      },
    });
    const settled = async (text: string): Promise<Shaped> => {
      while (true) {
        try {
          return shaper.text(text, STYLE);
        } catch (err) {
          assert.ok(err instanceof PendingError);
          await err.ready;
        }
      }
    };
    const failed = await settled("Shalom שלום");
    assert.deepEqual(failed.unloaded, ["Hebrew"]);
    assert.equal(failed.missing, undefined, "not a script no font draws");
    assert.deepEqual(
      failed.glyphs.map((g) => g.text).join(""),
      "Shalom",
      "the rest is drawn",
    );
    // No clock tries again: every later frame draws it the same.
    const tries = asked;
    assert.deepEqual(shaper.text("Shalom שלום", STYLE).unloaded, ["Hebrew"]);
    assert.deepEqual((await settled("עולם")).unloaded, ["Hebrew"]);
    assert.equal(asked, tries);
    // The connection's return, or a new turn, is the need that does.
    online = true;
    assert.equal(shaper.retryFailed(), true);
    const drawn = await settled("Shalom שלום");
    assert.equal(drawn.unloaded, undefined);
    assert.equal(drawn.glyphs.length, 10);
    assert.equal(shaper.retryFailed(), false, "nothing failed is left");
  });

  void test("without a way to load a script's fonts, its letters are missing", async () => {
    const shaper = await createShaper({
      loadMathEngine: () => import("../src/math-engine.ts"),
      lazyMath: true,
      fonts,
    });
    assert.deepEqual(shaper.text("שלום", STYLE).missing, ["ש", "ל", "ו", "ם"]);
  });
});

void suite("bidi", () => {
  void test("levels: a right-to-left paragraph, with a number and an English word", () => {
    const chars = Array.from("שלום 12 abc");
    assert.deepEqual(bidiLevels(chars), [1, 1, 1, 1, 1, 2, 2, 1, 2, 2, 2]);
  });

  void test("visual order reverses from the highest level down", () => {
    assert.deepEqual(visualOrder([0, 1, 1, 0]), [0, 2, 1, 3]);
    assert.deepEqual(visualOrder([1, 2, 2, 1]), [3, 1, 2, 0]);
  });
});

void suite("the check's warning", () => {
  void test("names a script no font draws as a whole, and symbols by character", async () => {
    const shaper = await shaperReading();
    const frame = evaluateScene(
      {
        name: "main",
        params: {},
        camera: {},
        nodes: [
          {
            id: "label",
            use: "Text",
            props: { text: "བོད་ཡིག and ሰላም 😀" },
          },
        ],
      },
      new Map(STANDARD_COMPONENTS),
      shaper,
    );
    const warned = frame.issues.map(formatIssue).join("\n");
    assert.match(
      warned,
      /written partly or wholly in Tibetan and Ethiopic, scripts no bundled font draws/,
    );
    assert.match(warned, /"😀" \(U\+1F600\)/);
    assert.doesNotMatch(warned, /U\+0F56|U\+1230/);
  });
});
