/**
 * Text into and out of SQLite's FTS5 indexes. A query a person typed
 * is never passed to MATCH as it stands: FTS5 reads `"`, `*`, `(`,
 * `)`, `:`, `^`, `-`, `+`, `{` and the words AND, OR, NOT and NEAR as
 * its own syntax, so a stray one is a syntax error or a different
 * search. Both sides read text into words as the gallery's search
 * semantics say (the site's search.ts), so what is indexed and what is
 * asked for are the same words.
 */

import { STOP_WORDS, queryTerms, words } from "@vizmode/site/search";

/**
 * A query for MATCH: every term the gallery's semantics read from `q`,
 * each a quoted prefix (`"term"*`), all of them required. Undefined
 * when nothing is left to search for (empty, or common words only),
 * for the caller to leave MATCH out and list everything.
 */
export function prepareFtsQuery(q: string | undefined): string | undefined {
  return ftsMatch(queryTerms(q));
}

/**
 * Terms already read from a query (queryTerms) as a MATCH requiring
 * every one as a prefix; undefined for none.
 */
export function ftsMatch(terms: readonly string[]): string | undefined {
  return terms.length === 0
    ? undefined
    : terms.map((t) => ftsPhrase(t, true)).join(" ");
}

/**
 * One term as an FTS5 phrase: quoted, and a prefix where `prefix` says.
 * A term from queryTerms is letters and digits only, so it holds no
 * quote; doubling one anyway keeps it a single phrase whatever it is.
 */
export function ftsPhrase(term: string, prefix: boolean): string {
  return `"${term.replaceAll('"', '""')}"${prefix ? "*" : ""}`;
}

/**
 * One term, sought in one column only: `{column} : "term"*`. The
 * column is the caller's constant, never input.
 */
export function ftsColumnQuery(
  column: string,
  term: string,
  prefix: boolean,
): string {
  return `{${column}} : ${ftsPhrase(term, prefix)}`;
}

/**
 * Text for an FTS5 column: its words, folded, without the common ones
 * no query searches for, which only make the index larger.
 */
export function prepareFtsContent(text: string): string {
  return words(text)
    .filter((w) => !STOP_WORDS.has(w))
    .join(" ");
}
