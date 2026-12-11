/**
 * Pronunciation markup in a line of narration: `<say ipa="ɑːn">an</say>`
 * says one occurrence of a word otherwise, where a story's lexicon
 * (core's pronounce.ts) says a word the same everywhere. `ipa` gives
 * the sounds in IPA, `as` a respelling; either or both.
 *
 * The caption shows only the text inside, and a line's words, the ones
 * a step's "at" names, are the caption's: the markup never shifts word
 * indexing, so "an#2" is the caption's second "an". How the voice is
 * sent the pronunciation depends on its model and is the host's choice
 * (core's elevenlabs.ts).
 *
 * The parse is lenient, so a line always has a caption: markup it
 * cannot read is dropped and the text inside kept. Its problems are
 * what a beat is refused for (core's beat-shape.ts).
 */

/** A stretch of a caption that markup says otherwise. */
export interface SayMark {
  /** The markup as written, `<say ipa="ɑːn">an</say>`, for messages. */
  readonly markup: string;
  /** In the caption, from `start` up to `end`. */
  readonly start: number;
  readonly end: number;
  /** The sounds, in IPA, without slashes. */
  readonly ipa?: string;
  /** A respelling, as plain words. */
  readonly as?: string;
}

/** A problem with a line's markup, and the markup it is in. */
export interface SayProblem {
  /** The markup as written: a whole `<say …>…</say>`, or a lone tag. */
  readonly markup: string;
  readonly message: string;
}

/** A line read for its markup. */
export interface ParsedSay {
  /** The line as captioned: the text inside the markup, and around it. */
  readonly caption: string;
  readonly marks: readonly SayMark[];
  readonly problems: readonly SayProblem[];
}

/** The attributes `<say>` takes. */
export const SAY_ATTRIBUTES: readonly string[] = ["ipa", "as"];

/** The longest pronunciation an attribute takes. */
export const SAY_VALUE = 200;

/** An opening or closing tag of the markup, and not "<sayings". */
const TAG = /<(\/?)say(?![\p{L}\p{N}_-])/gu;

/** A whole opening tag at a place: attributes, then ">" or "/>". */
const OPENING =
  /<say((?:\s+[^\s=<>"'/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/uy;

const ATTRIBUTE = /([^\s=<>"'/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;

const CLOSING = /<\/say\s*>/uy;

/**
 * The characters IPA writes: lower-case Latin letters, the IPA
 * extensions, the modifier letters (ˈ ˌ ː ʰ, tone letters), combining
 * diacritics, the Latin and Greek letters IPA borrows (æ ç ð ø ħ ŋ œ β θ
 * χ), clicks, the few phonetic letters outside those blocks (ᵊ ᵻ ᵿ ⁿ),
 * the tie and linking marks, syllable and group breaks, and spaces.
 */
const IPA_CHAR = /[a-zæçðøħŋœǀ-ǃɐ-ͯβθχᵊᵻᵿⁿ‿‖↗↘ .|]/u;

/** Whether a line has any markup to read. */
export function hasSayMarkup(text: string): boolean {
  TAG.lastIndex = 0;
  return TAG.test(text);
}

/** The line as captioned, its markup dropped. */
export function captionOf(text: string): string {
  return hasSayMarkup(text) ? parseSay(text).caption : text;
}

/** Reads a line's markup. */
export function parseSay(text: string): ParsedSay {
  if (!hasSayMarkup(text)) {
    return { caption: text, marks: [], problems: [] };
  }
  const marks: SayMark[] = [];
  const problems: SayProblem[] = [];
  let caption = "";
  let i = 0;
  // The markup open here: where its tag starts in the line, where its
  // text starts in the caption, and what it says.
  let open:
    | {
        readonly tag: number;
        readonly from: number;
        readonly attributes: { ipa?: string; as?: string };
        readonly ok: boolean;
      }
    | undefined;
  // Closing tags still owed by markup a nesting dropped, taken quietly.
  let owed = 0;
  TAG.lastIndex = 0;
  for (let m = TAG.exec(text); m !== null; m = TAG.exec(text)) {
    if (m.index < i) {
      continue;
    }
    caption += text.slice(i, m.index);
    if (m[1] === "/") {
      CLOSING.lastIndex = m.index;
      const close = CLOSING.exec(text);
      const end = close === null ? m.index + m[0].length : CLOSING.lastIndex;
      if (open === undefined && owed > 0) {
        owed--;
      } else if (open === undefined) {
        problems.push({
          markup: text.slice(m.index, end),
          message: `closes a <say> that was never opened; write <say ipa="…">word</say>`,
        });
      } else {
        const markup = text.slice(open.tag, end);
        const inner = caption.slice(open.from);
        if (close === null) {
          problems.push({
            markup,
            message: `the closing tag is </say>, with nothing inside it`,
          });
        } else if (inner.trim() === "") {
          problems.push({
            markup,
            message: `has no text inside: put the word it says between <say …> and </say>, as in <say ipa="ɑːn">an</say>`,
          });
        } else if (open.ok) {
          marks.push({
            markup,
            start: open.from,
            end: caption.length,
            ...open.attributes,
          });
        }
        open = undefined;
      }
      i = end;
      TAG.lastIndex = i;
      continue;
    }
    OPENING.lastIndex = m.index;
    const tag = OPENING.exec(text);
    if (tag === null) {
      // Up to the tag's own end, if it has one before the next tag.
      const gt = text.indexOf(">", m.index);
      const lt = text.indexOf("<", m.index + 1);
      const end =
        gt >= 0 && (lt < 0 || gt < lt) ? gt + 1 : m.index + m[0].length;
      problems.push({
        markup: text.slice(m.index, end),
        message: `is not a tag that can be read: write <say ipa="ɑːn">an</say>, each attribute as name="value" and the tag ending in >`,
      });
      // Its closing tag, if it has one, is taken quietly.
      owed++;
      i = end;
      TAG.lastIndex = i;
      continue;
    }
    const end = OPENING.lastIndex;
    const markup = text.slice(m.index, end);
    if (open !== undefined) {
      problems.push({
        markup: text.slice(open.tag, end),
        message: `has a <say> inside another; markup does not nest, so close the first with </say> before opening the next`,
      });
      // The outer one is dropped, its text kept, and its closing tag
      // taken quietly; the inner one is read.
      open = undefined;
      owed++;
    }
    const read = attributesOf(tag[1]!, markup);
    problems.push(...read.problems);
    if (tag[2] === "/") {
      problems.push({
        markup,
        message: `has no text inside: put the word it says between <say …> and </say>, as in <say ipa="ɑːn">an</say>`,
      });
    } else {
      open = {
        tag: m.index,
        from: caption.length,
        attributes: read.attributes,
        ok: read.problems.length === 0,
      };
    }
    i = end;
    TAG.lastIndex = i;
  }
  caption += text.slice(i);
  if (open !== undefined) {
    problems.push({
      markup: text.slice(open.tag, open.tag + 40),
      message: `is never closed: end it with </say>, as in <say ipa="ɑːn">an</say>`,
    });
  }
  return { caption, marks, problems };
}

/** A tag's attributes, and what is wrong with them. */
function attributesOf(
  source: string,
  markup: string,
): { attributes: { ipa?: string; as?: string }; problems: SayProblem[] } {
  const attributes: { ipa?: string; as?: string } = {};
  const problems: SayProblem[] = [];
  const problem = (message: string) => problems.push({ markup, message });
  const seen = new Set<string>();
  for (const a of source.matchAll(ATTRIBUTE)) {
    const name = a[1]!;
    const value = a[2] ?? a[3] ?? "";
    if (!SAY_ATTRIBUTES.includes(name)) {
      problem(
        `has an unknown attribute "${name}"; <say> takes ipa, the sounds in IPA, and as, a respelling: <say ipa="ɑːn" as="ahn">an</say>`,
      );
      continue;
    }
    if (seen.has(name)) {
      problem(`gives "${name}" twice; give it once`);
      continue;
    }
    seen.add(name);
    if (value.trim() === "") {
      problem(
        `gives an empty "${name}"; give how the word is said, or leave the attribute out`,
      );
    } else if (value.length > SAY_VALUE) {
      problem(`"${name}" is at most ${SAY_VALUE} characters`);
    } else if (name === "ipa") {
      const ipa = ipaOf(value);
      const bad = ipaProblem(ipa);
      if (bad !== undefined) {
        problem(`"ipa" ${bad}, or give a respelling with "as"`);
      } else {
        attributes.ipa = ipa;
      }
    } else if (/[<>]/.test(value)) {
      problem(`"as" is a respelling in plain words, with no tags`);
    } else {
      attributes.as = value.trim();
    }
  }
  if (seen.size === 0) {
    problem(
      `says nothing of how the word is said: give ipa, the sounds in IPA, or as, a respelling, as in <say ipa="ɑːn">an</say>`,
    );
  }
  return { attributes, problems };
}

/**
 * IPA as written, without the slashes or brackets a transcription is
 * often given in: "/ɑːn/" and "[ɑːn]" are "ɑːn".
 */
export function ipaOf(value: string): string {
  const v = value.trim();
  const m = /^\/(.*)\/$/su.exec(v) ?? /^\[(.*)\]$/su.exec(v);
  return (m === null ? v : m[1]!).trim();
}

/**
 * What is wrong with an IPA transcription, written for its author, or
 * undefined for none: the characters it holds that IPA does not write.
 */
export function ipaProblem(ipa: string): string | undefined {
  if (ipa === "") {
    return `is empty: give the sounds in IPA, as in "ɑːn"`;
  }
  const bad = [...new Set(Array.from(ipa).filter((c) => !IPA_CHAR.test(c)))];
  if (bad.length === 0) {
    return undefined;
  }
  const quoted = bad.map((c) => `"${c}"`).join(", ");
  const capitals = bad.some((c) => /\p{Lu}/u.test(c));
  return `holds ${quoted}, which IPA does not write; give the sounds in IPA's own letters, as in "ɑːn" or "ˈdɑːtə"${capitals ? " (IPA is lower case)" : ""}`;
}
