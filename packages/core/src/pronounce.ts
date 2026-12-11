/**
 * How the narration says words it would otherwise guess at, applied to
 * each line on its way to the speech service, never to its caption:
 * markup in a line for one occurrence, and a story's lexicon for a word
 * said the same everywhere.
 *
 * `<say ipa="ɑːn">an</say>` in a line says that one "an" in IPA, and
 * `as="ahn"` as a respelling; the caption shows "an" (scene's say.ts).
 * The voice is sent what its model takes (elevenlabs.ts's
 * pronunciationOn): quoted IPA, `"/ɑːn/"`, where the model reads IPA,
 * else the respelling, else the word as written. Markup overrides the
 * lexicon where it stands.
 *
 * A lexicon's spoken form is an alias, a respelling the voice reads
 * plainly ("ver-sin-jet-or-ix", "pi", "sequel", "x squared"). It is what
 * ElevenLabs' own pronunciation dictionaries do with an alias rule, and
 * it works on every model and needs no dictionary kept on the account.
 * A form written in slashes, "/ˈɛndʒɪnˈɛks/", is IPA, sent as markup's
 * IPA is. The caption keeps the word as written, and the timing the
 * service returns for the spoken text, markup included, is mapped back
 * onto the caption's characters, so a change tied to "Vercingetorix"
 * starts as the voice begins the name.
 *
 * Code written in a line is read aloud by default, as the lexicon would
 * say it (spoken-code.ts): "--model" is "dash dash model" to the voice
 * and "--model" in the caption. The lexicon overrides those readings.
 * Code is found in the caption, never in what the voice is sent, so the
 * slashes of quoted IPA are never taken for a path's.
 */

import type { SayMark, SayProblem } from "@vizmode/scene/fold";
import { ipaOf, ipaProblem, parseSay } from "@vizmode/scene/fold";
import type { Alignment, Pronunciation } from "./host.ts";
import { codeSaid } from "./spoken-code.ts";

/** A story's lexicon: a word or phrase as written, to how it is said. */
export type Lexicon = Readonly<Record<string, string>>;

/** The longest word or phrase a lexicon takes, and its spoken form. */
export const LEXICON_KEY = 60;
export const LEXICON_VALUE = 200;

/**
 * The most entries one beat's "pronounce" gives: every line is matched
 * against the lexicon as it is voiced and checked, so its size is work.
 */
export const LEXICON_ENTRIES = 300;

/** A stretch of the caption said otherwise, and where that is spoken. */
interface Swap {
  /** In the caption, from `start` up to `end`. */
  readonly start: number;
  readonly end: number;
  /** In the spoken text. */
  readonly spokenStart: number;
  readonly spokenEnd: number;
}

/** A line as spoken, and how its stretches map to the caption's. */
export interface Spoken {
  /** The line as captioned, its markup dropped. */
  readonly caption: string;
  /** The line as the voice is sent it. */
  readonly text: string;
  readonly swaps: readonly Swap[];
}

/** A stretch of the caption, from `start` up to `end`, and how it is said. */
interface Said {
  readonly start: number;
  readonly end: number;
  readonly said: string;
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

/**
 * A line as its say writes it, markup and all, from a line that keeps
 * its markup apart from its caption (scene's Line, core's LineEntry).
 */
export function writtenOf(line: {
  readonly text: string;
  readonly say?: string;
}): string {
  return line.say ?? line.text;
}

/** Whether a lexicon's spoken form is IPA: written in slashes, "/ɑːn/". */
export function isIpaForm(said: string): boolean {
  return /^\/[^/]+\/$/u.test(said.trim());
}

/**
 * IPA as the voice is sent it: in slashes inside double quotes, the
 * form Eleven v4 honored most and never broke (notebooks/foundations.md,
 * 2026-12-10). Bare slashes spelled short words out letter by letter.
 */
function quotedIpa(ipa: string): string {
  return `"/${ipa}/"`;
}

/** How a voice is sent a stretch that markup says otherwise. */
function markSaid(mark: SayMark, voice: Pronunciation, inner: string): string {
  if (voice === "ipa" && mark.ipa !== undefined) {
    return quotedIpa(mark.ipa);
  }
  if (voice !== "none" && mark.as !== undefined) {
    return mark.as;
  }
  return inner;
}

/**
 * The line as the voice should say it, from the line as its say writes
 * it, markup and all, for a voice that takes pronunciations as `voice`
 * says (host.ts). A stretch of markup is said as it says, and nothing
 * else applies within it.
 *
 * Each lexicon entry matches whatever its case, "Riemann" the "riemann"
 * of a line and "RIEMANN" too, but for an acronym, an entry in capitals
 * ("US", "IT"), which matches only as written, so it leaves the words
 * "us" and "it" alone. Where two entries differ only in case, the one
 * written as the line writes it wins. One that begins or ends with a
 * letter or digit matches only whole words there, so "Gaul" leaves
 * "Gauls" alone unless the lexicon has "Gauls" too, and one led by a
 * dash or slash before a letter ("--model", "-p", "/fast") only where a
 * word begins, so "-p" leaves "re-p" alone. Where entries overlap, the
 * longest wins. An entry in IPA goes to a voice that reads no IPA as
 * the word is written.
 *
 * Code neither covers is then read aloud as code is (spoken-code.ts);
 * where markup or an entry covers any of a stretch of code, that is how
 * the stretch is said.
 */
export function spokenForm(
  written: string,
  lexicon: Lexicon,
  voice: Pronunciation = "respelling",
): Spoken {
  const { caption: text, marks } = parseSay(written);
  // The entries by their first character, folded to lower case, longest
  // first, so a place in the line is tried only against those that can
  // begin there.
  const byFirst = new Map<string, string[]>();
  for (const k of Object.keys(lexicon)
    .filter((k) => k !== "")
    .sort((a, b) => b.length - a.length)) {
    const first = k[0]!.toLowerCase();
    const list = byFirst.get(first);
    if (list === undefined) {
      byFirst.set(first, [k]);
    } else {
      list.push(k);
    }
  }
  const marked: Said[] = marks.map((m) => ({
    start: m.start,
    end: m.end,
    said: markSaid(m, voice, text.slice(m.start, m.end)),
  }));
  // The lexicon is looked for only between the stretches of markup.
  const entries: Said[] = [];
  let nextMark = 0;
  for (let i = 0; i < text.length && byFirst.size > 0;) {
    const mark = marked[nextMark];
    if (mark !== undefined && i >= mark.start) {
      i = Math.max(i, mark.end);
      nextMark++;
      continue;
    }
    const room = mark?.start ?? text.length;
    const keys = (byFirst.get(text[i]!.toLowerCase()) ?? []).filter(
      (k) => i + k.length <= room,
    );
    const found = keys.find((k) => matchesAt(text, k, i));
    // Of the entries as long as the one found, the one in the line's
    // own case.
    const key =
      found === undefined
        ? undefined
        : (keys.find(
            (k) =>
              k.length === found.length &&
              text.startsWith(k, i) &&
              matchesAt(text, k, i),
          ) ?? found);
    if (key === undefined) {
      i++;
      continue;
    }
    const said = lexicon[key]!;
    entries.push({
      start: i,
      end: i + key.length,
      said: !isIpaForm(said)
        ? said
        : voice === "ipa"
          ? quotedIpa(ipaOf(said))
          : text.slice(i, i + key.length),
    });
    i += key.length;
  }
  // Markup and entries, in order and apart: the one a stretch of code
  // may overlap is the last to start before that stretch ends.
  const claimed = [...marked, ...entries].sort((a, b) => a.start - b.start);
  const overlapsClaimed = (code: { start: number; end: number }): boolean => {
    let lo = 0;
    let hi = claimed.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (claimed[mid]!.start < code.end) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    const c = claimed[lo - 1];
    return c !== undefined && code.start < c.end;
  };
  const chosen: Said[] = [
    ...entries,
    // Markup said as written needs no swap.
    ...marked.filter((m) => m.said !== text.slice(m.start, m.end)),
    ...codeSaid(text).filter((code) => !overlapsClaimed(code)),
  ];
  if (chosen.length === 0) {
    return { caption: text, text, swaps: [] };
  }
  chosen.sort((a, b) => a.start - b.start);
  const swaps: Swap[] = [];
  let out = "";
  let i = 0;
  for (const c of chosen) {
    out += text.slice(i, c.start);
    swaps.push({
      start: c.start,
      end: c.end,
      spokenStart: out.length,
      spokenEnd: out.length + c.said.length,
    });
    out += c.said;
    i = c.end;
  }
  out += text.slice(i);
  return { caption: text, text: out, swaps };
}

/**
 * The problems with a line's markup (scene's say.ts), and markup set in
 * code the voice reads aloud (spoken-code.ts): code is read as code, and
 * a story's "pronounce" is how to say it otherwise.
 */
export function sayProblems(written: string): SayProblem[] {
  const { caption, marks, problems } = parseSay(written);
  if (marks.length === 0) {
    return [...problems];
  }
  const code = codeSaid(caption);
  const inCode: SayProblem[] = [];
  for (const m of marks) {
    const c = code.find((c) => c.start < m.end && m.start < c.end);
    if (c !== undefined) {
      const token = codeToken(caption, c);
      inCode.push({
        markup: m.markup,
        message: `is inside code the voice reads aloud ("${token}"), and markup can't change how code is read: move the <say> out of the code, or give story.pronounce an entry for "${token}" as written`,
      });
    }
  }
  return [...problems, ...inCode];
}

/** The whole token of code that a stretch the voice reads is part of. */
function codeToken(caption: string, c: { start: number; end: number }): string {
  let start = c.start;
  let end = c.end;
  while (start > 0 && !/\s/u.test(caption[start - 1]!)) {
    start--;
  }
  while (end < caption.length && !/\s/u.test(caption[end]!)) {
    end++;
  }
  return caption.slice(start, end).replace(/[.,;:!?]+$/u, "");
}

/**
 * The numbers in a line as the voice is sent it whose reading the voice
 * chooses itself: VizMode sends numerals as written, and a speech model
 * reads a whole number under 1,000 as that number, but a year or a
 * count ("1956"), a decimal ("3.5"), a time, a ratio or a fraction, a
 * number with a unit or a sign ("40%", "5°", "1st", "3D") it reads by
 * its own judgment, which may not be the reading meant. Each is a word
 * "pronounce" can settle: {"1956": "nineteen fifty-six"}.
 */
export function numbersReadByVoice(spoken: string): string[] {
  const found = new Set<string>();
  for (const m of spoken.matchAll(
    /(?<![\p{L}\p{N}_.])[-+]?\d[\d,.:/]*\d?[%°‰]?[\p{L}]*/gu,
  )) {
    // A sentence's full stop or a list's comma is not the number's.
    const n = m[0].replace(/[.,:/]+$/, "");
    if (!/^\d{1,3}$/.test(n) && /\d/.test(n)) {
      found.add(n);
    }
  }
  return [...found];
}

/**
 * An acronym: capitals, and digits or marks perhaps, with no lower-case
 * letter, matched only as written, since many spell a word ("US", "IT").
 */
function isAcronym(key: string): boolean {
  return /\p{Lu}/u.test(key) && !/\p{Ll}/u.test(key);
}

function matchesAt(text: string, key: string, i: number): boolean {
  const here = text.slice(i, i + key.length);
  if (
    here !== key &&
    (isAcronym(key) || here.toLowerCase() !== key.toLowerCase())
  ) {
    return false;
  }
  const before = text[i - 1];
  const after = text[i + key.length];
  // A flag or command ("-p", "--model", "/fast") begins a word, as a
  // word does.
  const wordStart =
    WORD_CHAR.test(key[0]!) || /^(?:-{1,2}|\/)[\p{L}\p{N}]/u.test(key);
  const wordEnd = WORD_CHAR.test(key.at(-1)!);
  return (
    !(wordStart && before !== undefined && WORD_CHAR.test(before)) &&
    !(wordEnd && after !== undefined && WORD_CHAR.test(after))
  );
}

/**
 * The timing of speech made from `spoken`, laid on the caption's
 * characters: those outside a swap take their spoken twins' times, and
 * a swapped stretch is spread evenly over the time its spoken form
 * took, from its first letter or digit. A word of the caption therefore
 * starts when the voice starts saying it, however it is said.
 */
export function captionAlignment(
  caption: string,
  spoken: Spoken,
  alignment: Alignment,
): Alignment {
  if (spoken.swaps.length === 0) {
    return alignment;
  }
  const times = perUnit(spoken.text, alignment);
  const chars: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let shift = 0;
  let next = 0;
  for (let i = 0; i < caption.length;) {
    const swap = spoken.swaps[next];
    if (swap?.start === i) {
      const t0 = times.starts[swap.spokenStart] ?? times.last;
      const t1 = Math.max(t0, times.ends[swap.spokenEnd - 1] ?? t0);
      const n = swap.end - swap.start;
      // Punctuation leading the stretch ("--" of "--model", a backtick)
      // is no word, so the word after it takes the stretch's start: a
      // change at "--model" comes as the voice begins "dash dash".
      let lead = 0;
      while (lead < n && !WORD_CHAR.test(caption[i + lead]!)) {
        lead++;
      }
      if (lead === n) {
        lead = 0;
      }
      for (let k = 0; k < n; k++) {
        const at = Math.max(0, k - lead);
        chars.push(caption[i + k]!);
        starts.push(t0 + ((t1 - t0) * at) / (n - lead));
        ends.push(k < lead ? t0 : t0 + ((t1 - t0) * (at + 1)) / (n - lead));
      }
      shift = swap.spokenEnd - swap.end;
      i = swap.end;
      next++;
      continue;
    }
    const j = i + shift;
    chars.push(caption[i]!);
    starts.push(times.starts[j] ?? times.last);
    ends.push(times.ends[j] ?? times.last);
    i++;
  }
  return { chars, starts, ends };
}

/**
 * Start and end times for each UTF-16 unit of the spoken text, as the
 * caption's word offsets count. The service times characters, which
 * are code points; when what it timed is not exactly the text sent,
 * the times are spread over the text in proportion.
 */
function perUnit(
  text: string,
  a: Alignment,
): { starts: number[]; ends: number[]; last: number } {
  const last = a.ends.at(-1) ?? 0;
  const starts: number[] = [];
  const ends: number[] = [];
  if (a.chars.join("") === text) {
    a.chars.forEach((c, k) => {
      for (let u = 0; u < c.length; u++) {
        starts.push(a.starts[k] ?? last);
        ends.push(a.ends[k] ?? last);
      }
    });
    return { starts, ends, last };
  }
  const n = a.starts.length;
  for (let u = 0; u < text.length; u++) {
    const k = Math.min(n - 1, Math.floor((u / text.length) * n));
    starts.push(a.starts[k] ?? 0);
    ends.push(a.ends[k] ?? last);
  }
  return { starts, ends, last };
}

/**
 * The problems with a story's "pronounce", written for its author:
 * each entry a word or phrase as the narration writes it, to how the
 * voice should say it, or to null to say it as written again.
 */
export function lexiconErrors(value: unknown): string[] {
  const usage = `story.pronounce: {"Vercingetorix": "ver-sin-jet-or-ix", "π": "pi"}, each word or phrase as the narration writes it, to how the voice should say it; null drops an entry`;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [usage];
  }
  const errors: string[] = [];
  const entries = Object.entries(value);
  if (entries.length > LEXICON_ENTRIES) {
    return [
      `story.pronounce: at most ${LEXICON_ENTRIES} entries in one beat, and this gives ${entries.length}; give the words the narration says otherwise than it writes, not a dictionary`,
    ];
  }
  for (const [key, said] of entries) {
    const at = `story.pronounce["${key}"]`;
    if (key.trim() === "" || key !== key.trim()) {
      errors.push(
        `${at}: give the word or phrase as the narration writes it, without spaces around it`,
      );
    } else if (key.length > LEXICON_KEY) {
      errors.push(`${at}: at most ${LEXICON_KEY} characters`);
    }
    if (said === null) {
      continue;
    }
    if (typeof said !== "string" || said.trim() === "") {
      errors.push(
        `${at}: how the voice should say it, as plain words or a respelling such as "ver-sin-jet-or-ix"; null drops the entry`,
      );
    } else if (said.length > LEXICON_VALUE) {
      errors.push(`${at}: at most ${LEXICON_VALUE} characters`);
    } else if (/[<>]/.test(said)) {
      errors.push(
        `${at}: plain words or a respelling, with no tags: the voice reads the text as given`,
      );
    } else if (isIpaForm(said)) {
      const problem = ipaProblem(ipaOf(said));
      if (problem !== undefined) {
        errors.push(`${at}: a form in slashes is IPA, and this one ${problem}`);
      }
    }
  }
  return errors;
}

/** A lexicon with a beat's changes to it: null drops an entry. */
export function withLexicon(
  lexicon: Lexicon | undefined,
  changes: Readonly<Record<string, string | null>> | undefined,
): Record<string, string> {
  const out: Record<string, string> = { ...lexicon };
  for (const [key, said] of Object.entries(changes ?? {})) {
    if (said === null) {
      delete out[key];
    } else {
      out[key] = said.trim();
    }
  }
  return out;
}
