/**
 * A story with text in every script VizMode draws beyond Latin, in its
 * picture and in its captions, for the end-to-end tests that look at
 * each player (scripts.e2e.ts, app.e2e.ts): Greek, Cyrillic, IPA,
 * Vietnamese, Hebrew and Arabic with numbers and brackets inside them,
 * the nine Indic scripts, Chinese, Japanese and Korean, a paragraph of
 * Japanese that wraps with no spaces, and Phoenician, cuneiform and
 * Egyptian hieroglyphs. Every node is added before the first line, so
 * the whole picture is there from the start.
 */

/** Where each row of texts starts across, left and right. */
const LEFT = -4;
const RIGHT = 3.6;

function row(id: string, text: string, x: number, y: number) {
  return {
    add: {
      id,
      use: "Text",
      props: { text, size: 0.36 },
      place: { origin: [x, y] },
    },
  };
}

/** The lines the story says, one per script it captions. */
export const SCRIPT_LINES = {
  cuneiform: "Writing began in Sumer, in cuneiform: 𒀭𒂗𒆠.",
  hebrew: "שָׁלוֹם עוֹלָם, שנת 2024 (תשפ״ד).",
  arabic: "اللغة العربية تكتب من اليمين إلى اليسار.",
  devanagari: "हिन्दी देवनागरी लिपि में लिखी जाती है।",
  japanese: "漢字とかなで書きます。한국어도 있습니다.",
} as const;

export const SCRIPTS_BEAT = {
  story: {
    title: "Scripts of the world",
    description: "Text in every script VizMode draws.",
    category: "language-and-writing",
  },
  script: [
    row("latin", "Tiếng Việt · Ǝ ŋ ƛ · /ˈfoʊnətɪk/ [t̪ʰɑ̃]", LEFT, 3.9),
    row("greek", "Ἑλληνικὴ γλῶσσα", LEFT, 3.3),
    row("cyrillic", "Кириллица — русский язык", LEFT, 2.7),
    row("hebrew", "שָׁלוֹם עוֹלָם (2024)", LEFT, 2.1),
    row("arabic", "اللغة العربية ١٢٣", LEFT, 1.5),
    row("mixed", "The word שלום means peace.", LEFT, 0.9),
    row("phoenician", "𐤀𐤋𐤐 𐤁𐤕", LEFT, 0.3),
    row("cuneiform", "𒀭𒂗𒆠", LEFT, -0.3),
    row("hieroglyphs", "𓀀𓁐𓂀𓃀", LEFT, -0.9),
    row("cjk", "汉字 漢字 ひらがな カタカナ 한국어", LEFT, -1.5),
    row("devanagari", "हिन्दी देवनागरी क्षत्रिय", RIGHT, 3.9),
    row("bengali", "বাংলা লিপি", RIGHT, 3.3),
    row("gurmukhi", "ਗੁਰਮੁਖੀ ਲਿਪੀ", RIGHT, 2.7),
    row("gujarati", "ગુજરાતી લિપિ", RIGHT, 2.1),
    row("odia", "ଓଡ଼ିଆ ଲିପି", RIGHT, 1.5),
    row("tamil", "தமிழ் எழுத்து", RIGHT, 0.9),
    row("telugu", "తెలుగు లిపి", RIGHT, 0.3),
    row("kannada", "ಕನ್ನಡ ಲಿಪಿ", RIGHT, -0.3),
    row("malayalam", "മലയാളം ലിപി", RIGHT, -0.9),
    {
      add: {
        id: "wrap",
        use: "Text",
        props: {
          text: "日本語の文章は空白なしで書かれ、行の途中で折り返されます。",
          size: 0.32,
          maxWidth: 5,
        },
        place: { origin: [RIGHT, -1.9] },
      },
    },
    ...Object.values(SCRIPT_LINES).map((say) => ({ say })),
  ],
};

/**
 * The script fonts the story draws from, by chunk family (scene's
 * scriptChunkName), in its sans: what a player must load, and nothing
 * more of the scripts' fonts.
 */
export const SCRIPT_CHUNKS = [
  "latin0",
  "ipa0",
  "ipa9",
  "greek0",
  "cyrillic0",
  "hebrew",
  "arabic",
  "devanagari",
  "bengali",
  "gurmukhi",
  "gujarati",
  "oriya",
  "tamil",
  "telugu",
  "kannada",
  "malayalam",
  "kana",
  "hanzi",
  "hangul",
  "phoenician",
  "cuneiform",
  "hieroglyphs",
] as const;
