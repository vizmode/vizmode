/**
 * The face file names in `packages/scene/fonts`, by face. A module of
 * its own, importing nothing but its table of symbols, so that code
 * that only names the fonts, such as a hosted service cutting them for
 * an exported page, need not load the shaper and MathJax with them
 * (`@vizmode/scene/font-files`).
 */
import { SYMBOL_RANGES } from "./symbol-ranges.ts";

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
 * The characters every player draws from the faces it always carries,
 * as ranges of code points, first to last. Every viewer draws exactly
 * these from the faces that have them: the in-chat view carries the
 * fonts cut to them, and the shaper leaves out any other character
 * wherever it runs, even where the whole face has it, unless a script's
 * fonts draw it (SCRIPT_FONTS). So a text keys the same parts on the
 * server that checks a beat and in every player, a part a beat names
 * is drawn wherever it plays, and a character no viewer can draw is
 * reported when the beat is checked rather than lost in one viewer.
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

/**
 * Whether the faces every player carries draw this code point; see
 * {@link FONT_RANGES}.
 */
export function isDrawable(codePoint: number): boolean {
  return inRanges(FONT_RANGES, codePoint);
}

/** Code points, first to last. */
export type CodeRange = readonly [number, number];

/** Whether `ranges` hold `codePoint`. */
export function inRanges(
  ranges: readonly CodeRange[],
  codePoint: number,
): boolean {
  return ranges.some(([a, b]) => codePoint >= a && codePoint <= b);
}

/**
 * Faces a player loads only once a story draws a character of theirs:
 * the fonts of one script, or of one slice of one too large to load
 * whole (Chinese, Japanese and Korean), so that a story in English
 * loads none of them. Each face is a chunk of its own
 * (scriptChunkName), cut to the characters it draws (`ranges`, and
 * `also` where given), as the fonts every player carries are cut to
 * FONT_RANGES. The shaper draws a character of `ranges` from these
 * faces alone, wherever it runs, so a text lays out the same on the
 * server and in every player.
 */
export interface ScriptFonts {
  /** Its name: lowercase letters and digits. */
  readonly name: string;
  /** The script, as the manual names it. */
  readonly script: string;
  /** The code points it draws. */
  readonly ranges: readonly CodeRange[];
  /**
   * Which code points of `ranges` it draws, where a script is cut into
   * slices: each slice has the script's ranges, and holds its own part.
   */
  readonly holds?: (codePoint: number) => boolean;
  /** Its faces, by face name, as files in packages/scene/fonts. */
  readonly faces: Readonly<Record<string, string>>;
  /**
   * Characters outside `ranges` that some faces also draw: the letters
   * this script's marks sit on, so a letter and its marks come from one
   * face and the marks are placed over it, and the joiners and dandas
   * the shaping of a script reads. The faces are named, or all.
   */
  readonly also?: {
    readonly faces?: readonly string[];
    readonly ranges: readonly CodeRange[];
  };
  /**
   * Cut without the alternates layout may substitute: the ideographs and
   * kana need none in a line of text, and theirs would triple a slice.
   */
  readonly plain?: boolean;
  /**
   * In monospaced text, each glyph takes one cell of the mono face,
   * centered in it and shrunk to fit if wider, as a terminal sets a
   * symbol its font lacks: so the columns of a transcript stay in line.
   */
  readonly cell?: boolean;
}

/** Zero-width joiner and non-joiner, which shape the letters around them. */
const JOINERS: CodeRange = [0x200c, 0x200d];

/** The danda and double danda, written in every Indic script. */
const DANDA: CodeRange = [0x964, 0x965];

/** The faces every player carries, by face, for a script they draw too. */
const SANS = {
  "sans-regular": "Inter-Regular.ttf",
  "sans-italic": "Inter-Italic.ttf",
  "sans-semibold": "Inter-SemiBold.ttf",
  "sans-bold": "Inter-Bold.ttf",
} as const;
const SERIF = {
  "serif-regular": "NewCM10-Book.otf",
  "serif-italic": "NewCM10-BookItalic.otf",
  "serif-bold": "NewCM10-Bold.otf",
} as const;
const MONO = {
  "mono-regular": "JetBrainsMono-Regular.ttf",
  "mono-bold": "JetBrainsMono-Bold.ttf",
} as const;

/** One Noto face for a script, as its sans. */
function noto(
  name: string,
  script: string,
  file: string,
  ranges: readonly CodeRange[],
  also: readonly CodeRange[] = [],
): ScriptFonts {
  return {
    name,
    script,
    ranges,
    faces: { "sans-regular": file },
    also: { ranges: [JOINERS, ...also] },
  };
}

/** The Indic scripts, which share the danda. */
function indic(
  name: string,
  script: string,
  file: string,
  ranges: readonly CodeRange[],
): ScriptFonts {
  return noto(name, script, file, ranges, [DANDA]);
}

/** The ranges of Chinese, Japanese and Korean that slices hold. */
const CJK_RANGES: readonly CodeRange[] = [
  [0x1100, 0x11ff], // Hangul Jamo
  [0x3000, 0x303f], // CJK symbols and punctuation
  [0x3040, 0x30ff], // hiragana, katakana
  [0x3130, 0x318f], // Hangul compatibility jamo
  [0x31f0, 0x31ff], // katakana phonetic extensions
  [0x3200, 0x32ff], // enclosed CJK letters and months
  [0x4e00, 0x9fff], // CJK Unified Ideographs
  [0xac00, 0xd7a3], // Hangul syllables
  [0xf900, 0xfaff], // CJK compatibility ideographs
  [0xff00, 0xffef], // half-width and full-width forms
];

const CJK_FILE = "NotoSansCJK-Regular.otf";

/**
 * How many code points of the ideographs each slice of the rarer ones
 * spans, in code point order: about 2,000 rare ideographs, a few
 * hundred kilobytes. The last of the RARE_SLICES holds the
 * compatibility ideographs.
 */
const RARE_SLICE = 0x1000;
const RARE_SLICES = Math.ceil((0x9fff - 0x4e00 + 1) / RARE_SLICE);

/**
 * Each CJK code point's slice, made on first asking: the punctuation
 * and kana; the common ideographs, those in the first level of China's
 * GB 2312 and of Japan's JIS X 0208, which most text in either is
 * written in; the next most common, in the second level of either and
 * the first of Taiwan's Big5; the rest in code point order; the common
 * Hangul syllables of Korea's KS X 1001 with the jamo; and the rest of
 * Hangul. The levels are read from the browser's own decoders of those
 * encodings (the Encoding standard's tables), so no table of them is
 * carried.
 */
let cjkSlices: Map<number, string> | undefined;

function cjkSlice(codePoint: number): string {
  cjkSlices ??= sliceCjk();
  return cjkSlices.get(codePoint) ?? "kana";
}

/** The ideographs or syllables two-byte codes in an encoding decode to. */
function decoded(
  encoding: string,
  leads: readonly [number, number],
  trails: readonly CodeRange[],
  from: number,
  to: number,
): number[] {
  // This module imports nothing, and names no platform's types.
  const Decoder = (
    globalThis as {
      TextDecoder?: new (label: string) => {
        decode(bytes: Uint8Array): string;
      };
    }
  ).TextDecoder;
  let decoder: { decode(bytes: Uint8Array): string };
  try {
    decoder = new Decoder!(encoding);
  } catch {
    return [];
  }
  const out: number[] = [];
  for (let a = leads[0]; a <= leads[1]; a++) {
    for (const [t0, t1] of trails) {
      for (let b = t0; b <= t1; b++) {
        const cp = decoder.decode(new Uint8Array([a, b])).codePointAt(0);
        if (cp !== undefined && cp >= from && cp <= to) {
          out.push(cp);
        }
      }
    }
  }
  return out;
}

function sliceCjk(): Map<number, string> {
  const slices = new Map<number, string>();
  const put = (cps: Iterable<number>, name: string) => {
    for (const cp of cps) {
      if (!slices.has(cp)) {
        slices.set(cp, name);
      }
    }
  };
  const row: CodeRange[] = [[0xa1, 0xfe]];
  const big5: CodeRange[] = [
    [0x40, 0x7e],
    [0xa1, 0xfe],
  ];
  const ideograph = [0x4e00, 0x9fff] as const;
  put(decoded("gbk", [0xb0, 0xd7], row, ...ideograph), "hanzi");
  put(decoded("euc-jp", [0xb0, 0xcf], row, ...ideograph), "hanzi");
  put(decoded("gbk", [0xd8, 0xf7], row, ...ideograph), "hanzi2");
  put(decoded("euc-jp", [0xd0, 0xf4], row, ...ideograph), "hanzi2");
  put(decoded("big5", [0xa4, 0xc6], big5, ...ideograph), "hanzi2");
  for (let cp = ideograph[0]; cp <= ideograph[1]; cp++) {
    if (!slices.has(cp)) {
      const n = Math.min(
        Math.floor((cp - ideograph[0]) / RARE_SLICE),
        RARE_SLICES - 2,
      );
      slices.set(cp, `hanzi${3 + n}`);
    }
  }
  for (let cp = 0xf900; cp <= 0xfaff; cp++) {
    slices.set(cp, `hanzi${3 + RARE_SLICES - 1}`);
  }
  put(decoded("euc-kr", [0xb0, 0xc8], row, 0xac00, 0xd7a3), "hangul");
  for (const [a, b] of [
    [0x1100, 0x11ff],
    [0x3130, 0x318f],
  ] as const) {
    for (let cp = a; cp <= b; cp++) {
      slices.set(cp, "hangul");
    }
  }
  for (let cp = 0xac00; cp <= 0xd7a3; cp++) {
    if (!slices.has(cp)) {
      slices.set(cp, "hangul2");
    }
  }
  return slices;
}

function cjk(name: string, script: string): ScriptFonts {
  return {
    name,
    script,
    ranges: CJK_RANGES,
    holds: (cp) => cjkSlice(cp) === name,
    faces: { "sans-regular": CJK_FILE },
    plain: true,
  };
}

/**
 * The symbols of UIs and diagrams that the faces every player carries
 * lack, though FONT_RANGES holds their blocks: ✻ ✔ ✘ ⏵ ⏺ ☐ ♔ from Noto
 * Sans Symbols 2, ⎿ ⎯ ⚙ from Noto Sans Symbols, and arrows, ↯ ⇄ ⤴,
 * from Noto Sans Math (#161). Each draws exactly the characters
 * symbol-ranges.ts gives it, which its file is cut to, so a symbol is
 * drawn from one font alone and a story that writes none loads none.
 * Where a face every player carries draws a symbol in the style a text
 * is set in, that face draws it.
 */
const SYMBOL_FONTS: readonly ScriptFonts[] = [
  symbols(
    "dingbats",
    "Symbols (dingbats, shapes, signs)",
    "NotoSansSymbols2-Regular.ttf",
  ),
  symbols(
    "symbols",
    "Symbols (technical, signs)",
    "NotoSansSymbols-Regular.ttf",
  ),
  symbols("arrows", "Arrows", "NotoSansMath-Regular.ttf"),
];

function symbols(
  name: keyof typeof SYMBOL_RANGES,
  script: string,
  file: string,
): ScriptFonts {
  return {
    name,
    script,
    ranges: SYMBOL_RANGES[name],
    faces: { "sans-regular": file },
    cell: true,
  };
}

/** The first and last code points any symbol font draws. */
const SYMBOLS_FROM = 0x2190;
const SYMBOLS_TO = 0x297f;

/**
 * The scripts text draws beyond FONT_RANGES, each loaded only when a
 * story uses it, and the symbols that the faces every player carries
 * lack (SYMBOL_FONTS). A character no entry draws is left out, and the
 * check names its script (missingScripts).
 */
export const SCRIPT_FONTS: readonly ScriptFonts[] = [
  {
    name: "latin",
    script: "Latin (extended, as Vietnamese and African alphabets)",
    ranges: [
      [0x180, 0x24f], // Latin Extended-B
      [0x1e00, 0x1eff], // Latin Extended Additional
      [0x2c60, 0x2c7f], // Latin Extended-C
      [0xa720, 0xa7ff], // Latin Extended-D
      [0xab30, 0xab6f], // Latin Extended-E
    ],
    faces: { ...SANS, ...SERIF, ...MONO, "sans-noto": "NotoSans-Regular.ttf" },
  },
  {
    name: "ipa",
    script: "IPA, phonetic letters and combining marks",
    ranges: [
      [0x250, 0x2af], // IPA Extensions
      [0x2b0, 0x2ff], // Spacing Modifier Letters
      [0x300, 0x36f], // Combining Diacritical Marks
      [0x1d00, 0x1dbf], // Phonetic Extensions
      [0x1dc0, 0x1dff], // Combining Diacritical Marks Supplement
      [0xa700, 0xa71f], // Modifier Tone Letters
      [0xfe20, 0xfe2f], // Combining Half Marks
    ],
    faces: { ...SANS, ...SERIF, ...MONO, "sans-noto": "NotoSans-Regular.ttf" },
    // A letter with a mark over or under it (t̪, ɑ̃) is drawn whole
    // from Noto Sans, which places the mark.
    also: {
      faces: ["sans-noto"],
      ranges: [
        [0x41, 0x5a],
        [0x61, 0x7a],
        [0xc0, 0x24f],
        [0x370, 0x3ff],
        [0x400, 0x4ff],
      ],
    },
  },
  {
    name: "greek",
    script: "Greek (polytonic)",
    ranges: [[0x1f00, 0x1fff]],
    faces: { ...SANS, ...SERIF },
  },
  {
    name: "cyrillic",
    script: "Cyrillic",
    ranges: [
      [0x400, 0x52f],
      [0x1c80, 0x1c8f],
      [0x2de0, 0x2dff],
      [0xa640, 0xa69f],
    ],
    faces: { ...SANS, ...SERIF, ...MONO, "sans-noto": "NotoSans-Regular.ttf" },
    also: { faces: ["sans-noto"], ranges: [[0x300, 0x36f]] },
  },
  noto("hebrew", "Hebrew", "NotoSansHebrew-Regular.ttf", [
    [0x590, 0x5ff],
    [0xfb1d, 0xfb4f],
  ]),
  noto("arabic", "Arabic", "NotoSansArabic-Regular.ttf", [
    [0x600, 0x6ff],
    [0x750, 0x77f],
    [0x870, 0x8ff],
    [0xfb50, 0xfdff],
    [0xfe70, 0xfeff],
  ]),
  indic("devanagari", "Devanagari", "NotoSansDevanagari-Regular.ttf", [
    [0x900, 0x97f],
    [0xa8e0, 0xa8ff],
    [0x1cd0, 0x1cff],
  ]),
  indic("bengali", "Bengali", "NotoSansBengali-Regular.ttf", [[0x980, 0x9ff]]),
  indic("gurmukhi", "Gurmukhi", "NotoSansGurmukhi-Regular.ttf", [
    [0xa00, 0xa7f],
  ]),
  indic("gujarati", "Gujarati", "NotoSansGujarati-Regular.ttf", [
    [0xa80, 0xaff],
  ]),
  indic("oriya", "Odia", "NotoSansOriya-Regular.ttf", [[0xb00, 0xb7f]]),
  indic("tamil", "Tamil", "NotoSansTamil-Regular.ttf", [
    [0xb80, 0xbff],
    [0x11fc0, 0x11fff],
  ]),
  indic("telugu", "Telugu", "NotoSansTelugu-Regular.ttf", [[0xc00, 0xc7f]]),
  indic("kannada", "Kannada", "NotoSansKannada-Regular.ttf", [[0xc80, 0xcff]]),
  indic("malayalam", "Malayalam", "NotoSansMalayalam-Regular.ttf", [
    [0xd00, 0xd7f],
  ]),
  cjk("kana", "Japanese kana and CJK punctuation"),
  cjk("hanzi", "Chinese and Japanese ideographs (common)"),
  cjk("hanzi2", "Chinese and Japanese ideographs"),
  ...Array.from({ length: RARE_SLICES }, (_, i) =>
    cjk(`hanzi${3 + i}`, "Chinese and Japanese ideographs (rare)"),
  ),
  cjk("hangul", "Korean Hangul (common)"),
  cjk("hangul2", "Korean Hangul"),
  noto("phoenician", "Phoenician", "NotoSansPhoenician-Regular.ttf", [
    [0x10900, 0x1091f],
  ]),
  noto("cuneiform", "Cuneiform", "NotoSansCuneiform-Regular.ttf", [
    [0x12000, 0x1254f],
  ]),
  noto(
    "hieroglyphs",
    "Egyptian hieroglyphs",
    "NotoSansEgyptianHieroglyphs-Regular.ttf",
    [[0x13000, 0x1345f]],
  ),
  ...SYMBOL_FONTS,
];

/**
 * The script fonts that draw `codePoint`, or null: for a character of
 * FONT_RANGES, only the symbols those faces lack.
 */
export function scriptFontsFor(codePoint: number): ScriptFonts | null {
  if (isDrawable(codePoint)) {
    if (codePoint < SYMBOLS_FROM || codePoint > SYMBOLS_TO) {
      return null;
    }
    return SYMBOL_FONTS.find((s) => inRanges(s.ranges, codePoint)) ?? null;
  }
  for (const s of SCRIPT_FONTS) {
    if (
      inRanges(s.ranges, codePoint) &&
      (s.holds === undefined || s.holds(codePoint))
    ) {
      return s;
    }
  }
  return null;
}

/** Whether a face of `fonts` draws `codePoint` where it has a glyph for it. */
export function scriptFaceDraws(
  fonts: ScriptFonts,
  face: string,
  codePoint: number,
): boolean {
  if (
    inRanges(fonts.ranges, codePoint) &&
    (fonts.holds === undefined || fonts.holds(codePoint))
  ) {
    return true;
  }
  const also = fonts.also;
  return (
    also !== undefined &&
    (also.faces === undefined || also.faces.includes(face)) &&
    inRanges(also.ranges, codePoint)
  );
}

/**
 * Every code point a face of `fonts` may draw, as one string: what its
 * chunk is cut to.
 */
export function scriptFaceText(fonts: ScriptFonts, face: string): string {
  const out: string[] = [];
  const ranges = [...fonts.ranges, ...(fonts.also?.ranges ?? [])];
  const seen = new Set<number>();
  for (const [a, b] of ranges) {
    for (let cp = a; cp <= b; cp++) {
      if (!seen.has(cp) && scriptFaceDraws(fonts, face, cp)) {
        seen.add(cp);
        out.push(String.fromCodePoint(cp));
      }
    }
  }
  return out.join("");
}

/**
 * The name of the chunk one face of a script's fonts is served as
 * (packages/viewer's scripts/build-chunks.ts): the script's name, with
 * the face's place among its faces where it has more than one.
 */
export function scriptChunkName(fonts: ScriptFonts, face: string): string {
  const faces = Object.keys(fonts.faces);
  return faces.length === 1
    ? fonts.name
    : `${fonts.name}${faces.indexOf(face)}`;
}

/**
 * Unicode's scripts, by the names its regular expressions know them by,
 * to say which script a character no font draws is in. Each is tried
 * only where the engine knows it.
 */
const UNICODE_SCRIPTS =
  "Latin Greek Cyrillic Armenian Hebrew Arabic Syriac Thaana Nko Samaritan Mandaic Devanagari Bengali Gurmukhi Gujarati Oriya Tamil Telugu Kannada Malayalam Sinhala Thai Lao Tibetan Myanmar Georgian Hangul Ethiopic Cherokee Canadian_Aboriginal Ogham Runic Tagalog Hanunoo Buhid Tagbanwa Khmer Mongolian Limbu Tai_Le New_Tai_Lue Buginese Tai_Tham Balinese Sundanese Batak Lepcha Ol_Chiki Glagolitic Tifinagh Hiragana Katakana Bopomofo Han Yi Lisu Vai Bamum Syloti_Nagri Phags_Pa Saurashtra Kayah_Li Rejang Javanese Cham Tai_Viet Meetei_Mayek Linear_A Linear_B Lycian Carian Old_Italic Gothic Old_Permic Ugaritic Old_Persian Deseret Shavian Osmanya Osage Elbasan Caucasian_Albanian Vithkuqi Todhri Cypriot Cypro_Minoan Imperial_Aramaic Palmyrene Nabataean Hatran Phoenician Lydian Sidetic Meroitic_Hieroglyphs Meroitic_Cursive Kharoshthi Old_South_Arabian Old_North_Arabian Manichaean Avestan Inscriptional_Parthian Inscriptional_Pahlavi Psalter_Pahlavi Old_Turkic Old_Hungarian Hanifi_Rohingya Garay Yezidi Old_Sogdian Sogdian Old_Uyghur Chorasmian Elymaic Brahmi Kaithi Sora_Sompeng Chakma Mahajani Sharada Khojki Multani Khudawadi Grantha Tulu_Tigalari Newa Tirhuta Siddham Modi Takri Ahom Dogra Warang_Citi Dives_Akuru Nandinagari Zanabazar_Square Soyombo Pau_Cin_Hau Sunuwar Bhaiksuki Marchen Masaram_Gondi Gunjala_Gondi Makasar Kawi Cuneiform Egyptian_Hieroglyphs Anatolian_Hieroglyphs Mro Tangsa Bassa_Vah Pahawh_Hmong Gurung_Khema Kirat_Rai Medefaidrin Miao Tangut Khitan_Small_Script Nushu Duployan SignWriting Nyiakeng_Puachue_Hmong Toto Wancho Nag_Mundari Ol_Onal Mende_Kikakui Adlam Beria_Erfe Tai_Yo Tolong_Siki Coptic Braille";

let scriptTests: { readonly name: string; readonly test: RegExp }[] | undefined;

/**
 * The Unicode script `codePoint` is written in, by name ("Tibetan",
 * "Old Italic"), or null for a symbol, a mark or punctuation, which
 * belong to none.
 */
export function scriptOf(codePoint: number): string | null {
  scriptTests ??= UNICODE_SCRIPTS.split(" ").flatMap((name) => {
    try {
      return [
        {
          name: name.replaceAll("_", " "),
          test: new RegExp(`^\\p{Script=${name}}$`, "u"),
        },
      ];
    } catch {
      return [];
    }
  });
  const ch = String.fromCodePoint(codePoint);
  return scriptTests.find((s) => s.test.test(ch))?.name ?? null;
}

/**
 * The script fonts `text` draws from, each once, in the order their
 * characters first come.
 */
export function scriptsIn(text: string): ScriptFonts[] {
  const found = new Set<ScriptFonts>();
  for (const ch of text) {
    const s = scriptFontsFor(ch.codePointAt(0)!);
    if (s !== null) {
      found.add(s);
    }
  }
  return [...found];
}
