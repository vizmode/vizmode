/**
 * How the voice reads code written in narration. A line that writes
 * `--model`, `/fast`, `ANTHROPIC_API_KEY` or `src/tools.ts` is captioned
 * as written, and these rules say it the way a person reading it aloud
 * would: "dash dash model", "slash fast", "anthropic API key", "src slash
 * tools dot T S".
 *
 * Only shapes that are code and not prose are read: a long flag, a
 * command led by a slash, a path, a file name with a known extension, a
 * name joined by underscores, a comparison standing alone. Each is
 * table-driven and deterministic, and a story's "pronounce" overrides
 * any of them (pronounce.ts). What is left alone, and why, is in
 * notebooks/authoring.md (2026-12-08, #162).
 *
 * Each token is cut where the caption's words begin (`wordsOf`), and
 * each piece is said on its own, so a word of the caption is timed from
 * the moment the voice starts saying it: "--model" from "dash", and
 * "tools.ts" in "src/tools.ts" from "tools".
 */

import { wordsOf } from "@vizmode/scene/fold";

/** A stretch of a line, from `start` up to `end`, and how it is said. */
export interface Said {
  readonly start: number;
  readonly end: number;
  readonly said: string;
}

/** Comparisons and logic, said only where one stands alone. */
export const OPERATORS: Readonly<Record<string, string>> = {
  ">=": "greater than or equal to",
  "<=": "less than or equal to",
  "!=": "not equal to",
  "!==": "not equal to",
  "==": "equals",
  "===": "equals",
  "&&": "and",
  "||": "or",
};

/** File extensions, as a programmer says them after "dot". */
export const EXTENSIONS: Readonly<Record<string, string>> = {
  ts: "T S",
  tsx: "T S X",
  mts: "M T S",
  js: "J S",
  jsx: "J S X",
  mjs: "M J S",
  cjs: "C J S",
  json: "jay-son",
  jsonl: "jay-son L",
  md: "M D",
  mdx: "M D X",
  py: "P Y",
  rs: "R S",
  rb: "R B",
  kt: "K T",
  cpp: "C P P",
  hpp: "H P P",
  cs: "C S",
  sh: "S H",
  zsh: "Z S H",
  yml: "yam-ul",
  yaml: "yam-ul",
  toml: "tom-ul",
  html: "H T M L",
  css: "C S S",
  scss: "S C S S",
  sql: "S Q L",
  txt: "text",
  csv: "C S V",
  svg: "S V G",
  png: "P N G",
  jpg: "jay-peg",
  jpeg: "jay-peg",
  pdf: "P D F",
  xml: "X M L",
  wasm: "wazm",
  lock: "lock",
  env: "env",
  log: "log",
};

/**
 * Capitalized words in names, as said: acronyms spelled, the rest as
 * words. A capital run not listed is spelled if it has no vowel (SDK,
 * HTTP) and said as a word if it has (KEY, MAX).
 */
export const CAPITALS: Readonly<Record<string, string>> = {
  API: "API",
  ID: "ID",
  IO: "IO",
  UI: "UI",
  UX: "UX",
  AI: "AI",
  OS: "OS",
  CI: "CI",
  CD: "CD",
  DB: "DB",
  IP: "IP",
  URL: "URL",
  URI: "URI",
  UUID: "UUID",
  EOF: "EOF",
  AWS: "AWS",
  README: "read me",
};

const LETTER = /\p{L}/u;
const WORD = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/uy;

/** Punctuation around a token that belongs to the sentence, not the token. */
const OPENING = /^[("'“‘[{]*/u;
const CLOSING = /(?:['’]s)?[)"'”’\]},;:!?.]*$/u;

type Kind = "operator" | "flag" | "short" | "path" | "file" | "snake";

/**
 * The stretches of a line the voice should say otherwise, for the code
 * written in it. Backticks around code are never said.
 */
export function codeSaid(text: string): Said[] {
  const ticked = [...text.matchAll(/`[^`\n]+`/g)].map((m) => [
    m.index,
    m.index + m[0].length,
  ]);
  // The ticked stretches are in order and apart, so the one that may
  // hold `i` is the last to start before it: found by halving, as a
  // line of thousands of ticks once took seconds to scan for each word.
  const inTicks = (i: number) => {
    let lo = 0;
    let hi = ticked.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ticked[mid]![0]! < i) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    const t = ticked[lo - 1];
    return t !== undefined && i < t[1]!;
  };
  const out: Said[] = [];
  for (const chunk of text.matchAll(/\S+/g)) {
    const raw = chunk[0];
    const lead = OPENING.exec(raw)![0].length;
    const trail = CLOSING.exec(raw.slice(lead))![0].length;
    const start = chunk.index + lead;
    const end = chunk.index + raw.length - trail;
    if (end <= start) {
      continue;
    }
    const core = text.slice(start, end);
    const tl = /^`*/.exec(core)![0].length;
    const tr = /`*$/.exec(core.slice(tl))![0].length;
    const inner = core.slice(tl, core.length - tr);
    const at = start + tl;
    const kind =
      inner === "" ? undefined : kindOf(inner, inTicks(at) || tl > 0);
    if (kind === undefined) {
      // Code in backticks that needs no reading: the ticks go unsaid.
      if (tl + tr > 0 && inner !== "") {
        out.push({ start, end, said: inner });
      }
      continue;
    }
    out.push(...pieces(text, start, end, at, inner, kind));
  }
  return out;
}

/** What shape of code a token is, or undefined for prose. */
function kindOf(token: string, ticked: boolean): Kind | undefined {
  if (OPERATORS[token] !== undefined) {
    return "operator";
  }
  // Addresses are left to the voice, which reads them itself.
  if (token.includes("://") || /^www\./i.test(token)) {
    return undefined;
  }
  if (/^--\p{L}[\p{L}\p{N}-]*$/u.test(token)) {
    return "flag";
  }
  // "-x" is minus x in a formula, so a short flag is read only in ticks.
  if (ticked && /^-\p{L}[\p{L}\p{N}]*$/u.test(token)) {
    return "short";
  }
  if (token.includes("/") && LETTER.test(token)) {
    const slashes = token.split("/").length - 1;
    const named = /^[\w~.@/-]+$/u.test(token);
    const led = /^(?:\/|~\/|\.\.?\/)/.test(token);
    const last = token.split("/").at(-1)!;
    if (named && (led || slashes >= 2 || fileName(last))) {
      return "path";
    }
    return undefined;
  }
  if (fileName(token)) {
    return "file";
  }
  if (/^[\p{L}\p{N}]+(?:_[\p{L}\p{N}]+)+$/u.test(token) && LETTER.test(token)) {
    return "snake";
  }
  return undefined;
}

/** A file name: name.ext with a known extension, or a dotfile (.env). */
function fileName(token: string): boolean {
  if (/^\.\p{L}[\w.-]*$/u.test(token)) {
    return true;
  }
  const m = /^([\w-]+(?:\.[\w-]+)*)\.([A-Za-z0-9]+)$/u.exec(token);
  return (
    m !== null &&
    LETTER.test(m[1]!) &&
    EXTENSIONS[m[2]!.toLowerCase()] !== undefined
  );
}

/**
 * A token cut into pieces where the caption's words begin, the first
 * piece taking the token's leading punctuation and each taking the
 * separator after its word, each with how it is said. Pieces said as
 * written are left out.
 */
function pieces(
  text: string,
  start: number,
  end: number,
  at: number,
  token: string,
  kind: Kind,
): Said[] {
  if (kind === "operator") {
    return [{ start, end, said: OPERATORS[token]! }];
  }
  const cuts = wordsOf(token)
    .slice(1)
    .map((w) => at + w.start);
  const bounds = [start, ...cuts, end];
  const out: Said[] = [];
  for (let k = 0; k + 1 < bounds.length; k++) {
    const from = bounds[k]!;
    const to = bounds[k + 1]!;
    const last = k + 2 === bounds.length;
    const piece = text.slice(from, to);
    // The token's own text in this piece, without backticks.
    const own = text.slice(Math.max(from, at), Math.min(to, at + token.length));
    const said = sayPiece(own, kind, last, from === start) + (last ? "" : " ");
    if (said !== piece) {
      out.push({ start: from, end: to, said });
    }
  }
  return out;
}

/** How one piece of a token is said. */
function sayPiece(
  piece: string,
  kind: Kind,
  lastPiece: boolean,
  firstPiece: boolean,
): string {
  const words: string[] = [];
  let i = 0;
  let dashes = 0;
  while (i < piece.length) {
    WORD.lastIndex = i;
    const m = WORD.exec(piece);
    if (m !== null) {
      const word = m[0];
      const rest = piece.slice(i + word.length);
      const extension =
        (kind === "file" || kind === "path") &&
        lastPiece &&
        rest === "" &&
        piece[i - 1] === "." &&
        i > 1;
      words.push(sayWord(word, kind, extension));
      i += word.length;
      continue;
    }
    const c = piece[i]!;
    if (c === "-" && firstPiece && i === dashes) {
      words.push("dash");
      dashes++;
    } else if (c === "/") {
      words.push("slash");
    } else if (c === "~") {
      words.push("tilde");
    } else if (c === ".") {
      words.push("dot");
    } else if (c === "@") {
      words.push("at");
    } else if (c !== "_") {
      words.push(c);
    }
    i++;
  }
  return words.join(" ");
}

function sayWord(word: string, kind: Kind, extension: boolean): string {
  if (extension) {
    return EXTENSIONS[word.toLowerCase()] ?? word;
  }
  if (kind === "short" && word.length <= 3) {
    // Letters given together after one dash are flags of their own.
    return Array.from(word).join(" ");
  }
  // Names in capitals are said as words, acronyms aside.
  if (
    kind !== "flag" &&
    kind !== "short" &&
    /\p{Lu}/u.test(word) &&
    !/\p{Ll}/u.test(word) &&
    !word.includes("-")
  ) {
    const known = CAPITALS[word];
    if (known !== undefined) {
      return known;
    }
    return /[AEIOUY]/.test(word.replace(/\P{L}/gu, ""))
      ? word.toLowerCase()
      : word;
  }
  return word;
}
