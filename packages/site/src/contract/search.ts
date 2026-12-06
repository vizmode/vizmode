/**
 * How the gallery is searched: the semantics `listGallery` must have,
 * and an implementation of them over entries in memory, which the
 * fixtures use and vizmode-mcp may use as is while the gallery is small
 * enough to hold in one object.
 *
 * What is searched, and how much each counts:
 *
 *   title        8   what a person remembers of a story
 *   description  4   the author's own sentence on what it explains
 *   category     2   so "music" finds the music shelf
 *   sources      2   titles and authors cited, so "Feynman" finds
 *                    what draws on him
 *   narration    1   every line the story says
 *
 * Narration is searched because it is where a story names the things it
 * shows: the cell story says "mitochondria" only in its narration, and
 * someone looking for mitochondria should find it. It counts least,
 * since a word said once in passing says little about what a story is
 * about, and a title or description match always outranks it. On-screen
 * text is left out: it nearly always repeats the narration, and reading
 * it means evaluating the scene.
 *
 * How words match:
 *
 * - Text is folded before comparing: Unicode compatibility forms,
 *   accents dropped, lower case, apostrophes removed (so "Alpöge"
 *   matches "alpoge" and "6502's" is one word).
 * - A word is a run of letters and digits; everything else separates.
 * - A query term matches any word it begins, so typing "mito" already
 *   finds mitochondria, and "egg" finds "eggs". A plural term matches
 *   its singular too ("eggs" finds "egg").
 * - Every term must match somewhere in the story (AND). Common English
 *   words ("how", "does", "the") are dropped from a query that has other
 *   words, so "how does a sewing machine work" finds the sewing machine.
 * - A story's score sums, over the terms, the weight of the best field
 *   each matched in, plus 1 when it is a whole word of the title. Ties,
 *   and every listing without a query, go newest first.
 *
 * With SQLite's FTS5, the same comes from a table over these five
 * columns with `tokenize = "unicode61 remove_diacritics 2"`, each term
 * queried as a prefix (`"term"*`), and bm25 weighted 8, 4, 2, 2, 1.
 * Its ranking differs in detail (bm25 weighs rarity and length); the
 * matching, which is what a person notices, is the same.
 */

import { categoryOf } from "./categories.ts";
import type { CategoryId } from "./categories.ts";
import type {
  GalleryEntry,
  GalleryPage,
  GalleryQuery,
  GalleryStory,
} from "./contract.ts";
import { GALLERY_PAGE_LIMIT } from "./contract.ts";

/** The fields searched, and what a term found in each is worth. */
export const FIELD_WEIGHTS = {
  title: 8,
  description: 4,
  category: 2,
  sources: 2,
  narration: 1,
} as const;

export type Field = keyof typeof FIELD_WEIGHTS;

/** The most terms a query is read for; the rest are ignored. */
export const MAX_TERMS = 8;

/**
 * Words too common to narrow a search. Kept short on purpose: each one
 * here is a word a person can't search for alongside others.
 */
const STOP_WORDS: ReadonlySet<string> = new Set(
  (
    "a an and are as at be by can do does for from how i in into is it " +
    "its me my of on or so that the this to what when where which who " +
    "why with work works you your"
  ).split(" "),
);

/** Text as search compares it: folded, accentless, lower case. */
export function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/['’ʼ]/g, "")
    .toLowerCase();
}

/** The words of a text, folded. */
export function words(text: string): string[] {
  return fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "");
}

/**
 * The terms a query searches for: its words, once each, without the
 * common ones unless nothing else is left, and at most MAX_TERMS.
 */
export function queryTerms(q: string | undefined): string[] {
  const all = [...new Set(words(q ?? ""))];
  const kept = all.filter((w) => !STOP_WORDS.has(w));
  return (kept.length > 0 ? kept : all).slice(0, MAX_TERMS);
}

/** The forms of a term that may begin a word: itself, and its singular. */
function stems(term: string): string[] {
  const out = [term];
  if (term.length > 4 && term.endsWith("es")) {
    out.push(term.slice(0, -2));
  }
  if (term.length > 3 && term.endsWith("s") && !term.endsWith("ss")) {
    out.push(term.slice(0, -1));
  }
  return out;
}

/** An entry's words, field by field, folded once. */
export interface Indexed {
  readonly entry: GalleryEntry;
  readonly fields: Readonly<Record<Field, readonly string[]>>;
}

/** An entry made ready to search. */
export function indexEntry(entry: GalleryEntry): Indexed {
  return {
    entry,
    fields: {
      title: words(entry.title),
      description: words(entry.description),
      category: words(categoryOf(entry.category)?.label ?? ""),
      sources: entry.sources.flatMap((s) => words(`${s.title} ${s.by ?? ""}`)),
      narration: entry.narration.flatMap((line) => words(line)),
    },
  };
}

const FIELDS = Object.keys(FIELD_WEIGHTS) as Field[];

/**
 * How well an entry matches the terms: null if any term matches
 * nowhere, else the score (higher is better). No terms match everything,
 * at 0.
 */
export function score(
  indexed: Indexed,
  terms: readonly string[],
): number | null {
  let total = 0;
  for (const term of terms) {
    const forms = stems(term);
    let best = 0;
    for (const field of FIELDS) {
      if (
        FIELD_WEIGHTS[field] > best &&
        indexed.fields[field].some((w) => forms.some((f) => w.startsWith(f)))
      ) {
        best = FIELD_WEIGHTS[field];
      }
    }
    if (best === 0) {
      return null;
    }
    const whole = indexed.fields.title.some((w) => forms.includes(w));
    total += best + (whole ? 1 : 0);
  }
  return total;
}

/** Newest first, then by id, so the order is total and stable. */
function newestFirst(a: GalleryStory, b: GalleryStory): number {
  if (a.publishedAt !== b.publishedAt) {
    return a.publishedAt < b.publishedAt ? 1 : -1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** A cursor: where the next page starts, opaque to the site. */
function encodeCursor(offset: number): string {
  return `o${offset.toString(36)}`;
}

function decodeCursor(cursor: string | undefined): number {
  const m = /^o([0-9a-z]{1,8})$/.exec(cursor ?? "");
  return m === null ? 0 : parseInt(m[1]!, 36);
}

/** A card's fields alone: what the gallery sends, without the narration. */
export function toStory(entry: GalleryEntry): GalleryStory {
  const { narration: _narration, ...story } = entry;
  return story;
}

/**
 * One page of the gallery from entries in memory, by the semantics
 * above. `entries` holds only approved publications.
 */
export function searchGallery(
  entries: readonly Indexed[],
  query: GalleryQuery,
): GalleryPage {
  const terms = queryTerms(query.q);
  const matched: { story: GalleryEntry; score: number }[] = [];
  const counts: Partial<Record<CategoryId, number>> = {};
  for (const indexed of entries) {
    const s = score(indexed, terms);
    if (s === null) {
      continue;
    }
    const c = indexed.entry.category;
    counts[c] = (counts[c] ?? 0) + 1;
    if (query.category === undefined || c === query.category) {
      matched.push({ story: indexed.entry, score: s });
    }
  }
  matched.sort((a, b) => b.score - a.score || newestFirst(a.story, b.story));
  const limit = Math.max(
    1,
    Math.min(query.limit ?? GALLERY_PAGE_LIMIT, GALLERY_PAGE_LIMIT),
  );
  const start = decodeCursor(query.cursor);
  const page = matched.slice(start, start + limit);
  return {
    stories: page.map((m) => toStory(m.story)),
    counts,
    total: matched.length,
    next: start + limit < matched.length ? encodeCursor(start + limit) : null,
  };
}
