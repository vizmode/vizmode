/**
 * What a host that voices nothing says in the manual and the guides,
 * as `ToolOptions.unvoiced` chooses, as the hosted service's sandbox
 * does (notebooks/hosting.md, 2026-12-11, "The sandbox"). Such a host
 * makes no speech: every line
 * plays with its caption, and only narration a story already has is
 * heard. So its manual and guides promise no voice. Each passage that
 * does is said here as the manual and the guides write it, with what
 * an unvoiced host says in its place, as localGuide swaps how a
 * picture gets in. core/test/unvoiced.test.ts holds every passage to
 * text that is there, so a passage reworded in the manual or a guide
 * fails there rather than going unswapped.
 */

/** Each passage that promises a voice, and what an unvoiced host says instead. */
export const UNVOICED_PASSAGES: readonly (readonly [
  voiced: string,
  unvoiced: string,
])[] = [
  // The manual.
  [
    "VizMode: explain with a live, narrated, animated scene instead of text.",
    "VizMode: explain with a live, animated scene instead of text, its narration shown as captions.",
  ],
  [
    '"one or two sentences, spoken aloud"',
    '"one or two sentences, shown as a caption"',
  ],
  ["marked on screen, never spoken;", "marked on screen;"],
  ["a spoken one takes its count", "one in a line takes its count"],
  [
    '"pronounce"?: {"Vercingetorix": "ver-sin-jet-or-ix", "π": "pi", "SQL": "sequel"}, ',
    "",
  ],
  [
    '"pronounce" tells the voice how to say a name, symbol, acronym or formula it would guess at, for the whole story, while captions keep the words as written; the voice reads it as written, and capitals as letters; null drops one. An entry matches its word in any case, so "scoliosis" covers "Scoliosis": give a word once (an acronym in capitals matches only as written). To say one occurrence otherwise, mark it in the line, IPA preferred: <say ipa="ɑːn">an</say>, or as="ahn" to respell it; the caption shows "an", and "at" counts its words. Keep "pronounce" for a name said the same everywhere. Respell in lower case, never as a real word ("red" is said "reed"); where the sense of a sentence overrides any pronunciation ("We live here"), rephrase. Write code in a line as code, never spelled out: --model, /fast, scene_beat and src/tools.ts are captioned so and read aloud ("dash dash model"), and "pronounce" overrides a reading. A draft shows each line it changes as it will be said. ',
    "Write code in a line as code, never spelled out: --model, /fast, scene_beat and src/tools.ts are captioned as written. ",
  ],
  [
    "\n- A readout's voice line that says paused means the user's voice minutes ran out: new lines show captions, and the player says so too. The user hears it from you once in the conversation, in one plain sentence beside your answer: what happened, when minutes refill, and where to get more. No apology, no repeat in later replies, and the story goes on being built.",
    "",
  ],
  // The code guide.
  [
    "Write code in the narration as code, never as its spoken form: the caption shows what you write, and the voice reads common code aloud.",
    "Write code in the narration as code, never spelled out: the caption shows what you write.",
  ],
  ['   ← heard "dash dash model opus", "slash model"', ""],
  [
    String.raw`Read aloud: long flags (--model), commands (/fast), paths (src/tools.ts, ~/.claude), file names with a known extension (package.json), names joined by underscores (ANTHROPIC_API_KEY as "anthropic API key", scene_beat), a comparison standing alone (>=), and anything in backticks, whose ticks go unsaid; a short flag only in backticks (\`-p\`), since -x is minus x in a formula. camelCase, dotted names (Session.submit), versions, numbers and web addresses go to the voice as written. To say one otherwise, give "story": {"pronounce": {"-p": "dash p", "--model": "the model flag"}}; a draft shows each line as it will be said. Anchor`,
    "Anchor",
  ],
  [
    'is the word --model leads, not a bare "model" said before it.',
    'is the word --model leads, not a bare "model" before it.',
  ],
  // The sound guide.
  [
    "Notes and Tones dip while the narration speaks, so every word is heard; the voice is never turned down. ",
    "",
  ],
  [
    "Playing never pauses the story, and under a spoken line it dips like any note.",
    "Playing never pauses the story.",
  ],
  // The sources guide.
  ["and no hedge is spoken.", "and no line needs a hedge."],
];

/** The manual or a guide as a host that voices nothing says it. */
export function unvoicedText(text: string): string {
  let out = text;
  for (const [voiced, unvoiced] of UNVOICED_PASSAGES) {
    out = out.replaceAll(voiced, unvoiced);
  }
  return out;
}
