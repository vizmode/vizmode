/**
 * Sources: where an explainer's claims come from, and how sure each is.
 *
 * A story declares its sources once, by id, in "story": {"sources"},
 * and they last for the whole story, as its lexicon does. A line or a
 * node cites them by id with "cite", and says how sure its claim is
 * with "confidence": "verified" when checked first-hand, "reported"
 * when a source says so, "contested" when sources disagree; the story
 * may set the confidence a citation has when it says none. Nothing is
 * spoken: a line's caption carries footnote marks, [1], [2], numbered
 * in the order the story first cites each source, a node wears a small
 * badge, and the viewer, the exported page and the readout list the
 * sources with links. A story may close on a card of its sources.
 */

import type { Citation, Confidence } from "@vizmode/scene/fold";
import { CONFIDENCES, citationOf, suggest } from "@vizmode/scene/fold";

/** A source the story cites: a book, a paper, a page, a file of code. */
export interface SourceEntry {
  readonly title: string;
  /** Who wrote or made it: "Leon Festinger", "Lifton, R. J.". */
  readonly by?: string;
  readonly year?: number | string;
  /** Where to read it: an http or https address. */
  readonly url?: string;
  /** A word on what it is or what in it is cited: "ch. 3", "line 212". */
  readonly note?: string;
}

/** The story's sources by id, in the order they were declared. */
export type Sources = Readonly<Record<string, SourceEntry>>;

const ID = /^[A-Za-z_][A-Za-z0-9_-]*$/;

const ENTRY_KEYS = ["title", "by", "year", "url", "note"];

const USAGE = `story.sources: {"festinger": {"title": "When Prophecy Fails", "by": "Leon Festinger", "year": 1956, "url"?: "https://…", "note"?: "ch. 1"}}, each source by an id that lines and nodes cite; null drops one`;

/** Whether a string is an http or https address, the only links a scene makes. */
export function isWebAddress(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** The problems with a story's "sources", written for its author. */
export function sourcesErrors(value: unknown): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [USAGE];
  }
  const errors: string[] = [];
  for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
    const at = `story.sources["${id}"]`;
    if (!ID.test(id)) {
      errors.push(
        `${at}: a source's id is a short name of letters, digits, _ and -, such as "festinger1956", which lines and nodes cite`,
      );
      continue;
    }
    if (entry === null) {
      continue;
    }
    if (typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(`${at}: ${USAGE}`);
      continue;
    }
    const e = entry as Record<string, unknown>;
    const unknown = Object.keys(e).filter((k) => !ENTRY_KEYS.includes(k));
    if (unknown.length > 0) {
      errors.push(
        `${at}: unknown key${unknown.length === 1 ? "" : "s"} ${unknown.map((k) => `"${k}"`).join(", ")}; a source has ${ENTRY_KEYS.join(", ")}`,
      );
    }
    if (typeof e.title !== "string" || e.title.trim() === "") {
      errors.push(`${at}.title: what the source is called, as text`);
    }
    for (const key of ["by", "note"] as const) {
      if (e[key] !== undefined && typeof e[key] !== "string") {
        errors.push(`${at}.${key}: text`);
      }
    }
    if (
      e.year !== undefined &&
      !(typeof e.year === "number" && Number.isInteger(e.year)) &&
      typeof e.year !== "string"
    ) {
      errors.push(`${at}.year: a year, such as 1956`);
    }
    if (
      e.url !== undefined &&
      (typeof e.url !== "string" || !isWebAddress(e.url))
    ) {
      errors.push(
        `${at}.url: an http or https address, such as "https://doi.org/10.1037/10030-000"; a scene links nowhere else`,
      );
    }
  }
  return errors;
}

/** The story's sources after a beat's changes: entries added or replaced, null ones dropped. */
export function withSources(
  before: Sources | undefined,
  changes: Readonly<Record<string, SourceEntry | null>>,
): Record<string, SourceEntry> {
  const out: Record<string, SourceEntry> = { ...before };
  for (const [id, entry] of Object.entries(changes)) {
    if (entry === null) {
      delete out[id];
    } else {
      out[id] = entry;
    }
  }
  return out;
}

/**
 * The problems with a citation's shape on a line, a node or a set, at
 * `at`: "cite" names a source or several, "confidence" one of three.
 * Null is for a set, which takes them away.
 */
export function citeShapeErrors(
  cite: unknown,
  confidence: unknown,
  at: string,
  nullable: boolean,
): string[] {
  const errors: string[] = [];
  if (
    cite !== undefined &&
    !(nullable && cite === null) &&
    typeof cite !== "string" &&
    !(
      Array.isArray(cite) &&
      cite.length > 0 &&
      cite.every((c) => typeof c === "string")
    )
  ) {
    errors.push(
      `${at}.cite: the id of a source in "story": {"sources"}, or a list of them, such as "festinger" or ["festinger", "lifton"]${nullable ? "; null cites nothing" : ""}`,
    );
  }
  if (
    confidence !== undefined &&
    !(nullable && confidence === null) &&
    !CONFIDENCES.includes(confidence as Confidence)
  ) {
    errors.push(
      `${at}.confidence: how sure the claim is, one of "verified" (checked first-hand: you ran it or read the code), "reported" (a source says so) or "contested" (sources disagree)`,
    );
  }
  return errors;
}

/** Every citation a beat's script makes, with where it is made. */
export function citationsIn(
  script: readonly unknown[],
): { readonly where: string; readonly cite: Citation }[] {
  const out: { where: string; cite: Citation }[] = [];
  const of = (v: unknown): string | readonly string[] | undefined =>
    typeof v === "string" || Array.isArray(v)
      ? (v as string | readonly string[])
      : undefined;
  const conf = (v: unknown): Confidence | undefined =>
    CONFIDENCES.includes(v as Confidence) ? (v as Confidence) : undefined;
  script.forEach((raw, i) => {
    if (typeof raw !== "object" || raw === null) {
      return;
    }
    const step = raw as Record<string, unknown>;
    const where = `script[${i}]`;
    const take = (s: Record<string, unknown>, at: string) => {
      const c = citationOf(of(s.cite), conf(s.confidence));
      if (c !== undefined) {
        out.push({ where: at, cite: c });
      }
    };
    if ("say" in step || "set" in step) {
      take(step, where);
    } else if ("add" in step) {
      const nodes = Array.isArray(step.add) ? step.add : [step.add];
      nodes.forEach((n, j) => {
        if (typeof n === "object" && n !== null) {
          take(
            n as Record<string, unknown>,
            Array.isArray(step.add) ? `${where}.add[${j}]` : `${where}.add`,
          );
        }
      });
    }
  });
  return out;
}

/** What a story's "confidence" may be, written for its author. */
export function storyConfidenceError(value: unknown): string | undefined {
  return CONFIDENCES.includes(value as Confidence)
    ? undefined
    : `story.confidence: how sure the story's citations are where a line or node says nothing of it, one of "verified", "reported" or "contested"`;
}

/**
 * A beat's script with the story's confidence given to every line,
 * node and set that cites a source and says nothing of how sure it is,
 * so the beat is committed as if each had said it. The script itself
 * when none needs it.
 */
export function withConfidence(
  script: readonly unknown[],
  confidence: Confidence | undefined,
): readonly unknown[] {
  if (confidence === undefined || confidence === "reported") {
    // "reported" is what a citation saying nothing already means.
    return script;
  }
  const bare = (o: Record<string, unknown>): boolean =>
    o.cite !== undefined && o.cite !== null && o.confidence === undefined;
  let changed = false;
  const out = script.map((raw) => {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      return raw;
    }
    const step = raw as Record<string, unknown>;
    if (("say" in step || "set" in step) && bare(step)) {
      changed = true;
      return { ...step, confidence };
    }
    if ("add" in step) {
      const one = !Array.isArray(step.add);
      const nodes = (one ? [step.add] : step.add) as unknown[];
      let touched = false;
      const next = nodes.map((n) => {
        if (
          typeof n === "object" &&
          n !== null &&
          bare(n as Record<string, unknown>)
        ) {
          touched = true;
          return { ...(n as Record<string, unknown>), confidence };
        }
        return n;
      });
      if (touched) {
        changed = true;
        return { ...step, add: one ? next[0] : next };
      }
    }
    return raw;
  });
  return changed ? out : script;
}

/** A story's cited sources numbered as footnotes; see `footnotes`. */
export interface Footnotes {
  /** Each cited source's number, from 1, by id. */
  readonly numbers: ReadonlyMap<string, number>;
  /** The story's sources as its latest beats carry them, by id. */
  readonly table: Readonly<Record<string, SourceEntry>>;
}

/**
 * The story's sources numbered as footnotes are: 1, 2, … in the order
 * its beats first cite them, lines and nodes alike, so a line's mark
 * and a source's place in the sources list agree wherever they show. A
 * source declared and never cited has no number. Every beat carries
 * the sources as they stood when it was committed; later beats' win.
 */
export function footnotes(
  beats: readonly {
    readonly beat: { readonly script: readonly unknown[] };
    readonly sources?: Sources;
  }[],
): Footnotes {
  const table: Record<string, SourceEntry> = {};
  for (const b of beats) {
    Object.assign(table, b.sources ?? {});
  }
  const numbers = new Map<string, number>();
  for (const b of beats) {
    for (const { cite } of citationsIn(b.beat.script)) {
      for (const id of cite.sources) {
        if (!numbers.has(id) && Object.hasOwn(table, id)) {
          numbers.set(id, numbers.size + 1);
        }
      }
    }
  }
  return { numbers, table };
}

/** The footnote numbers a citation's sources have, each once, in its order. */
export function footnoteNumbers(
  cite: Citation | undefined,
  numbers: ReadonlyMap<string, number>,
): number[] {
  const out: number[] = [];
  for (const id of cite?.sources ?? []) {
    const n = numbers.get(id);
    if (n !== undefined && !out.includes(n)) {
      out.push(n);
    }
  }
  return out;
}

/** Footnote marks as text: "[1]", or "[1][3]" for a line citing two. */
export function footnoteText(marks: readonly number[]): string {
  return marks.map((n) => `[${n}]`).join("");
}

/**
 * Where a source can be read, in words: its address without the scheme
 * or a slash that ends it.
 */
export function shortAddress(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** A source's author, year and note, as one line under its title. */
export function sourceByline(entry: SourceEntry): string {
  return [entry.by, entry.year, entry.note]
    .map((v) => (v === undefined ? "" : String(v).trim()))
    .filter((v) => v !== "")
    .join(" · ");
}

/**
 * Citations of sources the story does not have, written for the
 * author, with the closest id when one is near.
 */
export function unknownSources(
  script: readonly unknown[],
  sources: Sources,
): string[] {
  const ids = Object.keys(sources);
  const errors: string[] = [];
  for (const { where, cite } of citationsIn(script)) {
    for (const id of cite.sources) {
      if (!Object.hasOwn(sources, id)) {
        errors.push(
          ids.length === 0
            ? `${where}.cite: the story has no sources yet, so none named "${id}"; declare it with the beat: "story": {"sources": {"${id}": {"title": "…", "by"?: "…", "year"?: …, "url"?: "https://…"}}}`
            : `${where}.cite: the story has no source "${id}"${suggest(id, ids)}; its sources are ${ids.map((s) => `"${s}"`).join(", ")}, or declare it in "story": {"sources"}`,
        );
      }
    }
  }
  return errors;
}

/**
 * A source as a short label beside a caption or in a readout: its
 * author's surname and year, as a footnote would cite it, or its title
 * when it names no author or no year, as a file of code or a page
 * reads best by its name.
 */
export function sourceLabel(entry: SourceEntry): string {
  const year = entry.year === undefined ? "" : ` ${String(entry.year)}`;
  if (entry.by === undefined || entry.by.trim() === "" || year === "") {
    return `${entry.title}${year}`;
  }
  const first = entry.by.split(/,|&| and /)[0]!.trim();
  // "Lifton, R. J." puts the surname first; "Robert J. Lifton" last.
  const surname = entry.by.includes(",")
    ? first
    : (first.split(/\s+/).at(-1) ?? first);
  const more = /,.*(,|&| and )| and |&/.test(entry.by) ? " et al." : "";
  return `${surname}${more}${year}`;
}
