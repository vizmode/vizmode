/**
 * How the gallery is searched: the semantics `listGallery` must have,
 * what both of its implementations share (reading a query, the cursor),
 * and the in-memory implementation the fixtures use. vizmode-mcp
 * implements the same over SQLite's FTS5 in its PublicDomain
 * (publication-sql.ts), reading queries with these same functions.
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
 * about, and a title or description match outranks it. On-screen text
 * is left out: it nearly always repeats the narration, and reading it
 * means evaluating the scene.
 *
 * How words match:
 *
 * - Text is folded before comparing: Unicode compatibility forms,
 *   accents dropped, lower case, apostrophes removed (so "Alpöge"
 *   matches "alpoge" and "6502's" is one word).
 * - A word is a run of letters and digits; everything else separates,
 *   so no character a person types is ever read as an operator.
 * - Common English words ("how", "does", "the") are never searched for,
 *   so "how does a sewing machine work" finds the sewing machine; a
 *   query of nothing else lists everything, as an empty one does.
 * - A query term matches any word it begins, so typing "mito" already
 *   finds mitochondria, and "egg" finds "eggs". A plural term matches
 *   its singular too ("eggs" finds "egg").
 * - Every term must match somewhere in the story (AND).
 *
 * How results are ordered: a story's score sums, over the terms, the
 * weight of the best field each matched in, plus 1 where it is a whole
 * word of the title; best first, and ties in the order the gallery's
 * sort chose (ranking.ts: Popular unless Top or Newest is asked for),
 * as every listing without a query is ordered. So a title match always
 * outranks a narration match, however often the narration says the
 * word, and of two stories matching alike, the better liked is first.
 *
 * A score depends on the story and the query alone, never on the rest
 * of the gallery, and that is what lets pages follow one another
 * exactly. FTS5's own ranking, bm25, weighs a word by how many stories
 * hold it and a story by its length against the rest, so every
 * approval moves every score a little; a cursor's place moves with
 * them, and a search under way showed some stories twice and skipped
 * others when it was tried.
 *
 * How pages follow one another: by a cursor naming the last story
 * shown (keyset, never an offset), and the gallery as it stood at the
 * first page. For Newest, that is the last story published then: one
 * published after the first page joins a search begun afresh, never
 * the pages of one under way. Popular and Top move as people vote and
 * watch, so vizmode-mcp ranks the gallery in snapshots, every few
 * minutes while anything changed, and a cursor names the snapshot its
 * first page was read from, and the place of its last story there.
 * Its pages hold still while the votes move. A cursor whose snapshot
 * is gone, minutes later, carries on from the same place in the newest
 * one: the pages after may repeat or skip a story whose place changed
 * meanwhile, never start over, and never fail.
 */

import { categoryOf } from "./categories.ts";
import type { CategoryId } from "./categories.ts";
import type { GalleryEntry, GalleryPage, GalleryQuery } from "./contract.ts";
import { GALLERY_PAGE_LIMIT } from "./contract.ts";
import type { GallerySort, Tally } from "./ranking.ts";
import { DEFAULT_SORT, NO_TALLY, isGallerySort, rank } from "./ranking.ts";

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
 * Words too common to narrow a search, as folded. Kept short on
 * purpose: each one here is a word a person can't search for.
 */
export const STOP_WORDS: ReadonlySet<string> = new Set(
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
 * common ones, and at most MAX_TERMS. None for a query of common words
 * only, which lists everything.
 */
export function queryTerms(q: string | undefined): string[] {
  return [...new Set(words(q ?? ""))]
    .filter((w) => !STOP_WORDS.has(w))
    .slice(0, MAX_TERMS);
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

/** A card's fields alone: what the gallery sends, without the narration. */
export function toStory<E extends Pick<GalleryEntry, "narration">>(
  entry: E,
): Omit<E, "narration"> {
  const { narration: _narration, ...story } = entry;
  return story;
}

/** How many stories a page holds, of as many as were asked for. */
export function pageLimit(limit: number | undefined): number {
  const asked =
    typeof limit === "number" && Number.isFinite(limit)
      ? Math.floor(limit)
      : GALLERY_PAGE_LIMIT;
  return Math.max(1, Math.min(asked, GALLERY_PAGE_LIMIT));
}

/** The sort a query asks for: Popular unless it names another. */
export function sortOf(query: GalleryQuery): GallerySort {
  return isGallerySort(query.sort) ? query.sort : DEFAULT_SORT;
}

/**
 * Whether a sort's places run upward: a rank in a snapshot, 1 first,
 * for Popular and Top; the order of publishing, newest (highest)
 * first, for Newest.
 */
export function ranked(sort: GallerySort): boolean {
  return sort !== "newest";
}

/** A story's place in a search's order, as a cursor remembers one. */
export interface Place {
  /** How well it matched, lower first; null without terms. */
  readonly score: number | null;
  /**
   * Its place in the sort: its rank in the snapshot, lower first, for
   * Popular and Top; for Newest, its place in the implementation's
   * order of publishing, higher first.
   */
  readonly at: number;
  /** Its gallery id. */
  readonly id: string;
}

/**
 * Where the next page starts: the search it continues, the gallery as
 * it stood at that search's first page, and the last story shown.
 * Opaque to the site; both implementations read it the same way.
 */
export interface GalleryCursor extends Place {
  /** The search it continues (searchKey); any other starts afresh. */
  readonly search: string;
  /**
   * The gallery as the first page saw it. For Newest, the newest story
   * it could show, as `at` orders them: nothing published since is
   * shown on later pages. For Popular and Top, the snapshot it was
   * ranked in (vizmode-mcp's rank/), whose places `at` names; the
   * fixtures keep no snapshots, and read every order as Newest does.
   */
  readonly asOf: number;
}

/**
 * Which search a cursor continues: its terms, its category and its
 * sort, as a short digest (FNV-1a), so a cursor carried to another
 * search is ignored rather than read against the wrong order.
 */
export function searchKey(
  terms: readonly string[],
  category: CategoryId | undefined,
  sort: GallerySort = DEFAULT_SORT,
): string {
  let h = 0x811c9dc5;
  for (const ch of `${terms.join(" ")}\u0000${category ?? ""}\u0000${sort}`) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** The cursor's form: a cursor of any other is read as none. */
const CURSOR_VERSION = 2;

/** The cursor as the site carries it: base64url of a short JSON array. */
export function encodeCursor(cursor: GalleryCursor): string {
  const json = JSON.stringify([
    CURSOR_VERSION,
    cursor.search,
    cursor.asOf,
    cursor.score,
    cursor.at,
    cursor.id,
  ]);
  return btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The longest cursor read; one made here is about a hundred characters. */
const MAX_CURSOR = 200;

/**
 * A cursor read back, if it is one of `search`'s; undefined for any
 * other, made-up or damaged one, and the search starts from its first
 * page.
 */
export function decodeCursor(
  cursor: string | undefined,
  search: string,
): GalleryCursor | undefined {
  if (
    cursor === undefined ||
    cursor.length > MAX_CURSOR ||
    !/^[A-Za-z0-9_-]+$/.test(cursor)
  ) {
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(atob(cursor.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return undefined;
  }
  if (
    !Array.isArray(value) ||
    value.length !== 6 ||
    value[0] !== CURSOR_VERSION
  ) {
    return undefined;
  }
  const [, given, asOf, score, at, id] = value as unknown[];
  const finite = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n);
  if (
    given !== search ||
    !finite(asOf) ||
    !(score === null || finite(score)) ||
    !finite(at) ||
    typeof id !== "string" ||
    !/^[\w-]{1,64}$/.test(id)
  ) {
    return undefined;
  }
  return { search, asOf, score, at, id };
}

/**
 * Whether a story comes after `cursor`'s in a search's order: better
 * matches first (lower scores), then by its place in the sort (lower
 * ranks first for Popular and Top, newer first for Newest), then by
 * id, so the order is total. vizmode-mcp says the same in SQL
 * (publication-sql.ts).
 */
export function follows(
  cursor: Place,
  place: Place,
  sort: GallerySort = "newest",
): boolean {
  const s = place.score ?? 0;
  const c = cursor.score ?? 0;
  if (s !== c) {
    return s > c;
  }
  if (place.at !== cursor.at) {
    return ranked(sort) ? place.at > cursor.at : place.at < cursor.at;
  }
  return place.id > cursor.id;
}

/**
 * One page of the gallery from entries in memory, by the semantics
 * above. `entries` holds only approved publications; their order of
 * publishing is the time each was published. `tallyOf` gives each its
 * votes and views, as Popular and Top rank them; with none, a story
 * has only the views its card shows. Here, every order's pages read
 * the gallery as of the first page's newest story, as Newest's do, and
 * Popular and Top rank those afresh for each page: the fixtures' votes
 * and views never change, so that ranking is the first page's.
 */
export function searchGallery(
  entries: readonly Indexed[],
  query: GalleryQuery,
  tallyOf: (entry: GalleryEntry) => Tally = (e) => ({
    ...NO_TALLY,
    views: e.views,
  }),
): GalleryPage {
  const terms = queryTerms(query.q);
  const sort = sortOf(query);
  const search = searchKey(terms, query.category, sort);
  const given = decodeCursor(query.cursor, search);
  const asOf =
    given?.asOf ??
    Math.max(0, ...entries.map((e) => Date.parse(e.entry.publishedAt)));
  const shown = entries.filter((e) => Date.parse(e.entry.publishedAt) <= asOf);
  const ranks = rank(
    shown.map((e) => ({
      id: e.entry.id,
      tally: tallyOf(e.entry),
      publishedAt: Date.parse(e.entry.publishedAt),
      seq: Date.parse(e.entry.publishedAt),
    })),
    sort,
  );
  const matched: (Place & { readonly story: GalleryEntry })[] = [];
  const counts: Partial<Record<CategoryId, number>> = {};
  for (const indexed of shown) {
    const published = Date.parse(indexed.entry.publishedAt);
    const s = score(indexed, terms);
    if (s === null) {
      continue;
    }
    const c = indexed.entry.category;
    counts[c] = (counts[c] ?? 0) + 1;
    if (query.category === undefined || c === query.category) {
      matched.push({
        story: indexed.entry,
        score: terms.length === 0 ? null : -s,
        at: ranked(sort) ? ranks.get(indexed.entry.id)! : published,
        id: indexed.entry.id,
      });
    }
  }
  matched.sort((a, b) =>
    follows(a, b, sort) ? -1 : follows(b, a, sort) ? 1 : 0,
  );
  const rest =
    given === undefined
      ? matched
      : matched.filter((m) => follows(given, m, sort));
  const limit = pageLimit(query.limit);
  const page = rest.slice(0, limit);
  const last = page.at(-1);
  return {
    stories: page.map((m) => toStory(m.story)),
    counts,
    total: matched.length,
    // The fixtures hold no series: a card for each story.
    cards: matched.length,
    next:
      rest.length > limit && last !== undefined
        ? encodeCursor({
            search,
            asOf,
            score: last.score,
            at: last.at,
            id: last.id,
          })
        : null,
  };
}
