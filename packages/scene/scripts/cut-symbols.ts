/**
 * Cuts the symbol fonts (#161) from Noto's whole files, and writes the
 * table of what each draws (src/symbol-ranges.ts). The symbols are the
 * blocks UIs and diagrams write in (SYMBOL_BLOCKS); each font keeps the
 * characters of them that the faces every player carries lack in some
 * style, and that no font before it in the order draws. Needs HarfBuzz's
 * `hb-subset` on the PATH.
 *
 *     node packages/scene/scripts/cut-symbols.ts <dir with the whole files>
 *
 * The whole files come from https://github.com/notofonts/notofonts.github.io
 * (fonts/<Family>/unhinted/ttf/); notebooks/viewer.md records the URLs
 * and their checksums.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import * as fontkit from "fontkit";
import { FONT_FILES } from "../src/font-files.ts";

const fonts = new URL("../fonts/", import.meta.url);
const whole = process.argv[2];
if (whole === undefined) {
  throw new Error("usage: cut-symbols.ts <dir with the whole Noto files>");
}

/** The blocks of symbols, and the fonts to draw each from, in order. */
const SYMBOL_BLOCKS: readonly {
  readonly name: string;
  readonly range: readonly [number, number];
  readonly order: readonly string[];
}[] = (() => {
  const shapes = ["dingbats", "symbols", "arrows"];
  const arrows = ["arrows", "dingbats", "symbols"];
  return [
    { name: "Arrows", range: [0x2190, 0x21ff], order: arrows },
    { name: "Miscellaneous Technical", range: [0x2300, 0x23ff], order: shapes },
    { name: "Box Drawing", range: [0x2500, 0x257f], order: shapes },
    { name: "Block Elements", range: [0x2580, 0x259f], order: shapes },
    { name: "Geometric Shapes", range: [0x25a0, 0x25ff], order: shapes },
    { name: "Miscellaneous Symbols", range: [0x2600, 0x26ff], order: shapes },
    { name: "Dingbats", range: [0x2700, 0x27bf], order: shapes },
    { name: "Supplemental Arrows-A", range: [0x27f0, 0x27ff], order: arrows },
    { name: "Supplemental Arrows-B", range: [0x2900, 0x297f], order: arrows },
  ];
})();

/** The symbol fonts, by their name in SCRIPT_FONTS. */
const SOURCES: Readonly<Record<string, string>> = {
  dingbats: "NotoSansSymbols2-Regular.ttf",
  symbols: "NotoSansSymbols-Regular.ttf",
  arrows: "NotoSansMath-Regular.ttf",
};

const open = (file: string) =>
  fontkit.create(new Uint8Array(fs.readFileSync(file)));
const base = Object.fromEntries(
  Object.entries(FONT_FILES).map(([face, file]) => [
    face,
    open(path.join(fonts.pathname, file)),
  ]),
);

/** The face the shaper sets a family in, for a style (shape.ts's #face). */
function faceOf(family: string, weight: string, italic: boolean): fontkit.Font {
  for (const name of [
    `${family}-${italic ? "italic" : weight}`,
    `${family}-${weight}`,
    `${family}-${weight === "semibold" ? "bold" : "regular"}`,
    `${family}-regular`,
  ]) {
    const f = base[name];
    if (f !== undefined) {
      return f;
    }
  }
  throw new Error(`no ${family} face`);
}

/** Each style's faces, every family: what the shaper draws a symbol from. */
const styles = ["regular", "semibold", "bold"].flatMap((weight) =>
  [false, true].map((italic) =>
    ["sans", "serif", "mono"].map((family) => faceOf(family, weight, italic)),
  ),
);

const source = Object.fromEntries(
  Object.entries(SOURCES).map(([name, file]) => [
    name,
    open(path.join(whole, file)),
  ]),
);

const assigned = /\p{Assigned}/u;
const drawn: Record<string, number[]> = Object.fromEntries(
  Object.keys(SOURCES).map((name) => [name, []]),
);
const left: number[] = [];
for (const { range, order } of SYMBOL_BLOCKS) {
  for (let cp = range[0]; cp <= range[1]; cp++) {
    if (
      !assigned.test(String.fromCodePoint(cp)) ||
      styles.every((faces) => faces.some((f) => f.hasGlyphForCodePoint(cp)))
    ) {
      continue;
    }
    const by = order.find((name) => source[name]!.hasGlyphForCodePoint(cp));
    if (by === undefined) {
      left.push(cp);
    } else {
      drawn[by]!.push(cp);
    }
  }
}

/** Code points as ranges, first to last. */
function ranges(cps: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const cp of cps) {
    const last = out.at(-1);
    if (last?.[1] === cp - 1) {
      last[1] = cp;
    } else {
      out.push([cp, cp]);
    }
  }
  return out;
}

const hex = (cp: number) => `0x${cp.toString(16)}`;
const table: string[] = [];
for (const [name, file] of Object.entries(SOURCES)) {
  const cps = drawn[name]!;
  execFileSync("hb-subset", [
    "--no-hinting",
    "--no-layout-closure",
    `--unicodes=${cps.map((cp) => cp.toString(16)).join(",")}`,
    `--output-file=${path.join(fonts.pathname, file)}`,
    path.join(whole, file),
  ]);
  const size = fs.statSync(path.join(fonts.pathname, file)).size;
  console.log(`${file}: ${cps.length} characters, ${size} bytes`);
  table.push(
    `  ${name}: [\n${ranges(cps)
      .map(([a, b]) => `    [${hex(a)}, ${hex(b)}],`)
      .join("\n")}\n  ],`,
  );
}
console.log(
  `no symbol font draws ${left.length}: ${left.map((cp) => String.fromCodePoint(cp)).join("")}`,
);

fs.writeFileSync(
  new URL("../src/symbol-ranges.ts", import.meta.url),
  `/**
 * What each symbol font draws (font-files.ts's SYMBOL_FONTS): the
 * characters of the blocks UIs and diagrams write in that the faces
 * every player carries lack, in some style, and that this font has and
 * no font before it does. Written by scripts/cut-symbols.ts, which cuts
 * each font to them; edit that, not this.
 */
export const SYMBOL_RANGES = {
${table.join("\n")}
} as const;
`,
);
