/**
 * The catalog: the index of every asset (scene's catalog.ts), and how a
 * story finds one by what it shows rather than from a list
 * (notebooks/assets.md). The same schema, the same SQL and the same
 * ranking run over the hosted service's index in D1 and over the one a
 * computer keeps for itself in SQLite, so a query finds the same assets
 * on either.
 *
 * A query is words, and among them may be a region ("leg", "chest"), a
 * system ("bones"), a side ("left") and a view ("side view", "inside").
 * SQLite's full-text index (FTS5) finds the candidates, any asset that
 * has any of the words; `rank` orders them, by how many of the query's
 * words each has and where, and by whether it has the side and the view
 * asked for. A few come back, each with its name, views, sides and
 * parts, which is all a beat needs to draw one.
 *
 * Pure: no Node or Worker APIs. A host gives the database (CatalogDb).
 */

import { partShares } from "@vizmode/scene";
import type { Asset, AssetPin, Side, Standing } from "@vizmode/scene/catalog";

/** An asset as the index holds it: its head, and its current version. */
export interface CatalogEntry {
  readonly name: string;
  readonly family: string;
  readonly kind: string;
  readonly title: string;
  readonly views: readonly string[];
  readonly sides?: readonly Side[];
  readonly regions?: readonly string[];
  readonly systems?: readonly string[];
  readonly parts: readonly {
    readonly key: string;
    readonly name: string;
    readonly system?: string;
    /** How much of the drawing it is, 0 to 1 (scene's partShares). */
    readonly share?: number;
  }[];
  /** The source vocabularies' terms for its parts: "FMA24474". */
  readonly terms: readonly string[];
  /** Its sources, by id (scene's SOURCES). */
  readonly sources: readonly string[];
  readonly standing: Standing;
  /** The current version, and its size in bytes. */
  readonly version: string;
  readonly bytes: number;
}

/** A candidate a search found, with how well it answers. */
export interface Candidate extends CatalogEntry {
  readonly score: number;
}

/** How a host searches and resolves assets: its index. */
export interface Catalog {
  /**
   * The current version of each asset named that the catalog has and
   * offers (not retired), with the sources it owes.
   */
  resolve(
    names: readonly string[],
  ): Promise<Readonly<Record<string, AssetPin>>>;
  /** A few candidates for a query, best first. */
  search(query: string, options?: SearchOptions): Promise<readonly Candidate[]>;
}

export interface SearchOptions {
  /** Only this family's assets: "anatomy". */
  readonly family?: string;
  /** How many, at most; ASSETS_LIMIT unless said. */
  readonly limit?: number;
}

/** How many candidates a search answers with, unless asked. */
export const ASSETS_LIMIT = 5;

/** The most candidates a search answers with. */
export const ASSETS_MAX = 12;

/** How many candidates the full-text index hands the ranking. */
const CANDIDATES = 200;

/** A database the catalog's SQL runs on: D1, or SQLite on a computer. */
export interface CatalogDb {
  all(
    sql: string,
    params: readonly (string | number)[],
  ): Promise<readonly Record<string, unknown>[]>;
}

/**
 * The index's tables, every statement idempotent, so a writer applies
 * them before it writes, however often; each ends with ";\n", which is
 * how a host that runs one statement at a time splits them.
 *
 * - CatalogAsset: each asset by name, its current version, and its
 *   entry as JSON, what a search answers with.
 * - CatalogVersion: every version ever published, which is kept for
 *   good, since a story may pin any of them.
 * - CatalogSearch: the full-text index of each asset's words, by its
 *   CatalogAsset rowid; contentless, as the gallery's is.
 */
export const CATALOG_SCHEMA = `CREATE TABLE IF NOT EXISTS CatalogAsset (
  name TEXT PRIMARY KEY,
  family TEXT NOT NULL,
  version TEXT NOT NULL,
  standing TEXT NOT NULL,
  entry TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS CatalogVersion (
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  publishedAt TEXT NOT NULL,
  PRIMARY KEY (name, version)
);
CREATE VIRTUAL TABLE IF NOT EXISTS CatalogSearch USING fts5(
  name,
  title,
  parts,
  places,
  terms,
  content='',
  contentless_delete=1,
  tokenize='porter unicode61 remove_diacritics 2',
  prefix='2 3'
);
`;

/** The schema's statements, one at a time. */
export function schemaStatements(): string[] {
  return CATALOG_SCHEMA.split(";\n")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/** The index's entry for an asset's version. */
export function entryOf(
  asset: Asset,
  version: string,
  bytes: number,
): CatalogEntry {
  const terms = new Set<string>();
  for (const p of asset.parts) {
    for (const list of Object.values(p.terms ?? {})) {
      for (const t of list) {
        terms.add(t);
      }
    }
  }
  const shares = partShares(asset);
  return {
    name: asset.name,
    family: asset.family,
    kind: asset.kind,
    title: asset.title,
    views: asset.views,
    ...(asset.sides === undefined ? {} : { sides: asset.sides }),
    ...(asset.regions === undefined ? {} : { regions: asset.regions }),
    ...(asset.systems === undefined ? {} : { systems: asset.systems }),
    parts: asset.parts.map((p) => ({
      key: p.key,
      name: p.name,
      ...(p.system === undefined ? {} : { system: p.system }),
      ...(shares?.[p.key] === undefined ? {} : { share: shares[p.key] }),
    })),
    terms: [...terms],
    sources: asset.sources.map((s) => s.id),
    standing: asset.standing,
    version,
    bytes,
  };
}

/** The words of an entry, column by column, as the full-text index holds them. */
function columns(
  e: CatalogEntry,
): Record<"name" | "title" | "parts" | "places" | "terms", string> {
  return {
    name: e.name.replace(/_/g, " "),
    title: e.title,
    parts: e.parts
      .map((p) => `${p.key.replace(/_/g, " ")} ${p.name}`)
      .join(" · "),
    places: [
      ...e.views.map(viewWords),
      ...(e.sides ?? []),
      ...(e.regions ?? []),
      ...(e.systems ?? []),
      ...e.parts.map((p) => p.system ?? ""),
    ]
      .filter((w) => w !== "")
      .join(" · "),
    terms: e.terms.join(" "),
  };
}

/** A view's words, so "side" finds a lateral view. */
function viewWords(view: string): string {
  return VIEW_WORDS[view] ?? view;
}

const VIEW_WORDS: Readonly<Record<string, string>> = {
  front: "front anterior",
  back: "back posterior",
  lateral: "lateral side outer",
  left: "left side",
  right: "right side",
  medial: "medial inner",
  top: "top above superior",
  bottom: "bottom below base inferior underside",
  section: "section inside cutaway",
};

/**
 * The statements that publish an asset's version: the version kept,
 * the asset's entry made current, and its words indexed. Run in order,
 * as one batch.
 */
export function publishStatements(
  entry: CatalogEntry,
  publishedAt: string,
): { readonly sql: string; readonly params: readonly (string | number)[] }[] {
  const c = columns(entry);
  return [
    {
      sql: "INSERT INTO CatalogVersion (name, version, bytes, publishedAt) VALUES (?, ?, ?, ?) ON CONFLICT (name, version) DO NOTHING",
      params: [entry.name, entry.version, entry.bytes, publishedAt],
    },
    {
      sql: "DELETE FROM CatalogSearch WHERE rowid = (SELECT rowid FROM CatalogAsset WHERE name = ?)",
      params: [entry.name],
    },
    {
      sql: "INSERT INTO CatalogAsset (name, family, version, standing, entry) VALUES (?, ?, ?, ?, ?) ON CONFLICT (name) DO UPDATE SET family = excluded.family, version = excluded.version, standing = excluded.standing, entry = excluded.entry",
      params: [
        entry.name,
        entry.family,
        entry.version,
        entry.standing,
        JSON.stringify(entry),
      ],
    },
    {
      sql: "INSERT INTO CatalogSearch (rowid, name, title, parts, places, terms) SELECT rowid, ?, ?, ?, ?, ? FROM CatalogAsset WHERE name = ?",
      params: [c.name, c.title, c.parts, c.places, c.terms, entry.name],
    },
  ];
}

// ----- Queries ----------------------------------------------------------------

/** Words a query may have that say nothing of what to find. */
const STOP = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "drawing",
  "figure",
  "figures",
  "for",
  "from",
  "in",
  "its",
  "of",
  "on",
  "or",
  "picture",
  "seen",
  "show",
  "showing",
  "shows",
  "the",
  "to",
  "view",
  "views",
  "with",
]);

/** A view a query asks for, by the words it may use. */
const VIEW_ASKED: Readonly<Record<string, string>> = {
  front: "front",
  anterior: "front",
  back: "back",
  posterior: "back",
  side: "lateral",
  lateral: "lateral",
  profile: "lateral",
  outer: "lateral",
  // A limb's inner side; an organ's inside is its section.
  inner: "medial",
  medial: "medial",
  top: "top",
  above: "top",
  superior: "top",
  bottom: "bottom",
  below: "bottom",
  underside: "bottom",
  inferior: "bottom",
  base: "bottom",
  inside: "section",
  interior: "section",
  cutaway: "section",
  section: "section",
  cut: "section",
  cross: "section",
};

/** Plain words for the regions and systems assets are filed under. */
const ALSO: Readonly<Record<string, readonly string[]>> = {
  leg: ["lower limb"],
  legs: ["lower limb"],
  thigh: ["lower limb"],
  arm: ["upper limb"],
  arms: ["upper limb"],
  chest: ["thorax"],
  belly: ["abdomen"],
  tummy: ["abdomen"],
  bone: ["skeletal"],
  bones: ["skeletal"],
  skeleton: ["skeletal"],
  circulatory: ["cardiovascular"],
  circulation: ["cardiovascular"],
  vessels: ["cardiovascular"],
  breathing: ["respiratory"],
  gut: ["digestive"],
  nerves: ["nervous"],
  muscles: ["muscular"],
};

/** What a query asks for. */
export interface Query {
  /** Word groups, each a word and its alternatives, every one wanted. */
  readonly words: readonly (readonly string[])[];
  readonly side?: Side;
  readonly view?: string;
  /** The words joined as a name would be: "knee_side". */
  readonly asName: string;
}

/** The words of a text, lower case, letters and digits. */
function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "");
}

/** Reads a query: its words, and the side and view it asks for. */
export function parseQuery(text: string): Query {
  const all = wordsOf(text);
  const words: string[][] = [];
  let side: Side | undefined;
  let view: string | undefined;
  for (const w of all) {
    if (w === "left" || w === "right") {
      side = w;
      continue;
    }
    // "side" is a view unless it is the only word, and after "inner"
    // or "outer" only says which side.
    if (VIEW_ASKED[w] !== undefined && all.length > 1) {
      view = w === "side" && view !== undefined ? view : VIEW_ASKED[w];
      continue;
    }
    if (STOP.has(w)) {
      continue;
    }
    words.push([w, ...(ALSO[w] ?? [])]);
  }
  return {
    words,
    ...(side === undefined ? {} : { side }),
    ...(view === undefined ? {} : { view }),
    asName: all.join("_"),
  };
}

/** A term as FTS5 reads it: quoted, so nothing in it is an operator. */
function quoted(word: string): string {
  return `"${word.replace(/"/g, '""')}"`;
}

/**
 * The full-text query for a parsed query: any of its words, or of the
 * side and view it asks for, each a prefix; null when it has none.
 */
export function ftsMatch(q: Query): string | null {
  const terms = new Set<string>();
  for (const group of q.words) {
    for (const alt of group) {
      const words = wordsOf(alt);
      terms.add(
        words.length === 1
          ? `${quoted(words[0]!)}*`
          : `(${words.map((w) => `${quoted(w)}*`).join(" AND ")})`,
      );
    }
  }
  if (q.side !== undefined) {
    terms.add(quoted(q.side));
  }
  return terms.size === 0 ? null : [...terms].join(" OR ");
}

/** A word with a plural's ending off, so "bones" meets "bone". */
function stem(w: string): string {
  if (w.length > 4 && w.endsWith("es") && !w.endsWith("ses")) {
    return w.slice(0, -2);
  }
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) {
    return w.slice(0, -1);
  }
  return w;
}

/**
 * Whether a word of an entry meets a word of a query: the same, but for
 * a plural, or begun by it, as the full-text index's prefixes are.
 */
function meets(entryWord: string, queryWord: string): boolean {
  const e = stem(entryWord);
  const q = stem(queryWord);
  return e === q || (q.length >= 3 && e.startsWith(q));
}

/** How much a word found in each column counts. */
const WEIGHTS = {
  name: 6,
  title: 5,
  parts: 4,
  places: 3,
  terms: 3,
} as const;

/**
 * What a figure wholly of the parts a query names gains over one they
 * are only in: the forearm's figure, for "radius and ulna", over the
 * elbow's, which has them too.
 */
const SUBJECT = 6;

/**
 * How much of an entry's drawing the parts a query names are, 0 to 1.
 * A word that names every part, as "bones" may, tells none apart, and
 * counts for none.
 */
function namedShare(e: CatalogEntry, q: Query): number {
  const parts = e.parts.filter((p) => p.share !== undefined);
  if (parts.length === 0) {
    return 0;
  }
  // A word that names the figure itself, as "heart" the heart's, names
  // the whole of it.
  const own = wordsOf(e.name.replace(/_/g, " "));
  const asked = q.words.flatMap((group) => group.flatMap(wordsOf));
  if (own.every((o) => asked.some((a) => meets(o, a)))) {
    return 1;
  }
  const words = parts.map((p) =>
    wordsOf(`${p.key.replace(/_/g, " ")} ${p.name}`),
  );
  const named = new Set<number>();
  for (const group of q.words) {
    const met = parts
      .map((_, i) => i)
      .filter((i) =>
        group.some((alt) =>
          wordsOf(alt).every((a) => words[i]!.some((w) => meets(w, a))),
        ),
      );
    if (met.length < parts.length) {
      for (const i of met) {
        named.add(i);
      }
    }
  }
  let share = 0;
  for (const i of named) {
    share += parts[i]!.share!;
  }
  return Math.min(share, 1);
}

/** How well an entry answers a query: 0 for not at all. */
export function scoreOf(e: CatalogEntry, q: Query): number {
  const cols = columns(e);
  const words = Object.fromEntries(
    Object.entries(cols).map(([k, v]) => [k, wordsOf(v)]),
  ) as Record<keyof typeof WEIGHTS, string[]>;
  let matched = 0;
  let found = 0;
  for (const group of q.words) {
    let best = 0;
    for (const alt of group) {
      const altWords = wordsOf(alt);
      for (const [col, weight] of Object.entries(WEIGHTS) as [
        keyof typeof WEIGHTS,
        number,
      ][]) {
        if (altWords.every((a) => words[col].some((w) => meets(w, a)))) {
          best = Math.max(best, weight);
        }
      }
    }
    if (best > 0) {
      matched += 1;
      found += best;
    }
  }
  const groups = q.words.length;
  if (groups > 0 && matched === 0) {
    return 0;
  }
  let score = groups === 0 ? 0 : 20 * (matched / groups) + found / groups;
  score += SUBJECT * namedShare(e, q);
  if (q.asName === e.name) {
    score += 50;
  }
  if (q.side !== undefined) {
    if (e.sides?.includes(q.side) === true) {
      score += 6;
    } else if (words.title.includes(q.side) || words.parts.includes(q.side)) {
      score += 3;
    } else {
      score -= 2;
    }
  }
  if (q.view !== undefined) {
    const views = e.views.flatMap((v) =>
      v === "left" || v === "right" ? [v, "lateral"] : [v],
    );
    score += views.includes(q.view) ? 6 : -3;
  } else if (e.views.includes("front")) {
    // Asked for no view, the front, as a figure is first drawn, before
    // its other views.
    score += 0.5;
  }
  if (e.standing === "draft") {
    score -= 1;
  }
  return groups === 0 && score <= 0 ? 0 : Math.max(score, 0.001);
}

/**
 * The candidates for a query, best first: the full-text index's, in
 * the order `scoreOf` gives them, then its own, then by name.
 */
export async function searchCatalog(
  db: CatalogDb,
  text: string,
  options: SearchOptions = {},
): Promise<Candidate[]> {
  const q = parseQuery(text);
  const match = ftsMatch(q);
  if (match === null) {
    return [];
  }
  const rows = await db.all(
    `SELECT a.entry AS entry FROM CatalogSearch JOIN CatalogAsset a ON a.rowid = CatalogSearch.rowid WHERE CatalogSearch MATCH ? AND a.standing != 'retired'${options.family === undefined ? "" : " AND a.family = ?"} ORDER BY bm25(CatalogSearch, 10, 6, 4, 3, 2) LIMIT ${CANDIDATES}`,
    options.family === undefined ? [match] : [match, options.family],
  );
  const limit = Math.min(options.limit ?? ASSETS_LIMIT, ASSETS_MAX);
  return rows
    .map((r, i) => {
      const e = JSON.parse(String(r.entry)) as CatalogEntry;
      return { e, i, score: scoreOf(e, q) };
    })
    .filter((c) => c.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.i - b.i ||
        (a.e.name < b.e.name ? -1 : a.e.name > b.e.name ? 1 : 0),
    )
    .slice(0, limit)
    .map(({ e, score }) => ({ ...e, score: Math.round(score * 100) / 100 }));
}

/** The current version of each asset named, from the index. */
export async function resolveCatalog(
  db: CatalogDb,
  names: readonly string[],
): Promise<Record<string, AssetPin>> {
  const out: Record<string, AssetPin> = {};
  const wanted = [...new Set(names)];
  for (let i = 0; i < wanted.length; i += 50) {
    const some = wanted.slice(i, i + 50);
    const rows = await db.all(
      `SELECT name, entry FROM CatalogAsset WHERE standing != 'retired' AND name IN (${some.map(() => "?").join(", ")})`,
      some,
    );
    for (const r of rows) {
      const e = JSON.parse(String(r.entry)) as CatalogEntry;
      out[e.name] = { version: e.version, sources: e.sources };
    }
  }
  return out;
}

/** The catalog over a database that holds the index. */
export function sqlCatalog(db: CatalogDb): Catalog {
  return {
    resolve: (names) => resolveCatalog(db, names),
    search: (query, options) => searchCatalog(db, query, options),
  };
}

// ----- Answers ----------------------------------------------------------------

/** How a family's assets are drawn: the component, and the prop naming one. */
export const FAMILY_FORMS: Readonly<
  Record<string, { readonly use: string; readonly prop: string }>
> = {
  anatomy: { use: "Anatomy", prop: "figure" },
};

/** How many of a candidate's parts an answer lists. */
const PARTS_SHOWN = 24;

/** One candidate, as an answer lists it. */
function candidateText(c: Candidate, all: boolean): string {
  const shown = all ? c.parts : c.parts.slice(0, PARTS_SHOWN);
  const more = c.parts.length - shown.length;
  const parts = shown
    .map((p) =>
      p.name
        .toLowerCase()
        .replace(/[^a-z]+/g, " ")
        .trim() === p.key.replace(/_/g, " ")
        ? p.key
        : `${p.key} (${p.name})`,
    )
    .join(", ");
  return [
    `"${c.name}": ${c.title}`,
    `   views: ${c.views.join(", ")}${c.sides === undefined ? "" : ` · sides: ${c.sides.join(", ")} ("side": "left" draws the left)`}${c.standing === "draft" ? " · a draft, not yet checked" : ""}`,
    `   parts: ${parts}${more > 0 ? `, and ${more} more (search its name for all)` : ""}`,
  ].join("\n");
}

/** What scene_library answers a search with. */
export function searchAnswer(
  query: string,
  found: readonly Candidate[],
): string {
  if (found.length === 0) {
    return `No asset answers "${query}". Search with other words: the part or organ ("femur", "heart"), and a region ("leg", "chest"), a system ("bones"), a side ("left") or a view ("side view", "inside").`;
  }
  const first = found[0]!;
  const form = FAMILY_FORMS[first.family];
  const how =
    form === undefined
      ? ""
      : ` Draw one by its name, {"use": "${form.use}", "props": {"${form.prop}": "${first.name}"}}, and point at a part as "node.part".`;
  const exact = parseQuery(query).asName === first.name;
  return [
    `Assets for "${query}", best first.${how}`,
    ...found.map((c, i) => `${i + 1}. ${candidateText(c, exact && i === 0)}`),
  ].join("\n");
}
