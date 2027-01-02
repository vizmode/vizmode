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

import {
  FIGURE_MOTIONS,
  SPECIES_PROP,
  formOf,
  motionOf,
  partShares,
} from "@vizmode/scene/fold";
import type {
  Asset,
  AssetPart,
  AssetPin,
  Side,
  Standing,
} from "@vizmode/scene/catalog";
import { CONDITIONS_AT, CONDITION_NAMES } from "@vizmode/scene/conditions";
import { FMA_CLASSES, FMA_CLASS_NAMES } from "@vizmode/scene/fma-classes";
import { FMA_REGIONS, FMA_SYSTEMS } from "@vizmode/scene/fma-filed";
import { GO_CLASSES } from "@vizmode/scene/go-classes";
import { HOSTS } from "@vizmode/scene/hosts";
import { MOTION_WORDS, SPECIES_MOTIONS } from "@vizmode/scene/species-motions";
import { SPECIES_WITHIN } from "@vizmode/scene/species-within";
import { TAXA, TAXON_NAMES } from "@vizmode/scene/taxa";
import { WAYS, WAY_WORDS } from "@vizmode/scene/ways";
import { guidePageFor } from "./guides.ts";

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
  /** The parts it is of, where it states them (scene's AssetHead). */
  readonly subject?: readonly string[];
  /** What it doesn't show that a reader may look for (scene's AssetHead). */
  readonly lacks?: readonly string[];
  /** Its parts laid by landmark, not modeled from a body (scene's AssetPart). */
  readonly laid?: readonly string[];
  /** Its parts drawn larger than they are (scene's AssetPart). */
  readonly enlarged?: readonly string[];
  /**
   * True for a drawing of a person's body or a part of it: a figure of
   * the anatomy family, or an asset that says so (scene's AssetHead).
   */
  readonly person?: true;
  /** What a reader must be told of it (scene's AssetHead). */
  readonly notes?: readonly string[];
  readonly parts: readonly {
    readonly key: string;
    readonly name: string;
    readonly system?: string;
    /** How much of the drawing it is, 0 to 1 (scene's partShares). */
    readonly share?: number;
    /**
     * The words of the classes its source's terms belong to that its
     * own name lacks: "carpal bone short skeleton …" for the hamate
     * (scene's fma-classes.ts).
     */
    readonly classes?: string;
    /**
     * What commonly goes wrong with it, by the names people give it:
     * "carpal tunnel syndrome" (scene's conditions.ts).
     */
    readonly conditions?: readonly string[];
  }[];
  /**
   * The source vocabularies' terms for it and its parts: "FMA24474", a
   * species' plain and scientific names and its taxon.
   */
  readonly terms: readonly string[];
  /** Its parts kept for the stories that name them, and offered to none. */
  readonly kept?: readonly string[];
  /**
   * The words of the groups a species belongs to that its own names
   * lack: "canid carnivores mammals …" for the red fox (scene's taxa.ts).
   */
  readonly kinds?: string;
  /**
   * What a germ lives on or in, "tobacco tomato pepper …" for the tobacco
   * mosaic virus, and the signs of what it does there, "mottled mosaic …"
   * (scene's hosts.ts). A host is none of its names.
   */
  readonly hosts?: string;
  readonly signs?: string;
  /**
   * What its drawing can do, each motion as its component asks for it,
   * "hop", with the words it is looked for by, "hop hopping jump …"
   * (scene's plan-motions.ts).
   */
  readonly motions?: readonly (readonly [string, string])[];
  /**
   * The component that draws it, where its family's is not one (a
   * species' plan: "Quadruped"), with the prop that names it.
   */
  readonly use?: string;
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

/**
 * How many candidates the full-text index hands the ranking: more than
 * the library holds, so none is left out by the index's own weight, which
 * falls with an entry's length.
 */
export const CANDIDATES = 2000;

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
 *   CatalogAsset rowid; contentless, as the gallery's is. Its terms
 *   column holds the source's terms and, after them, the words of the
 *   classes its parts belong to, its kinds, what it can do and what goes
 *   wrong with it.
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

/** What nerves run among, by the systems parts are colored by. */
const AMONG: ReadonlySet<string | undefined> = new Set([
  "bone",
  "cartilage",
  "muscle",
  "organ",
  "airway",
  "artery",
  "oxygenated",
  "deoxygenated",
]);

/**
 * Whether a part is there to place another system by: a part not of a
 * figure's stated subject, a bone in a figure not of the skeleton, and in
 * a figure of the nervous system alone, the bones, disks, muscles,
 * vessels and organs its nerves run among. The stomach the vagus ends on
 * is no answer to "stomach ulcer".
 */
function isBackdrop(asset: Asset, p: AssetPart): boolean {
  if (asset.subject !== undefined) {
    return !asset.subject.includes(p.key);
  }
  const of = asset.systems;
  return (
    of !== undefined &&
    ((p.system === "bone" && !of.includes("skeletal")) ||
      (of.length === 1 && of[0] === "nervous" && AMONG.has(p.system)))
  );
}

/**
 * FMA's word for a vessel or nerve with all its branches, "peripheral
 * nerve tree". It says how the thing is laid out and not what it is, and
 * whoever asks of trees means trees.
 */
const BRANCHES = "tree";

/**
 * The words of the classes a part's terms belong to, beyond the words
 * of its own name: what the index finds it by besides its name. They
 * come from a table made from FMA when the index is built, never from
 * the asset, so a class added changes no asset's version. A species'
 * part is filed under the parts its drawing holds it within, as FMA files
 * a part under what it is part of: the rose's ovary under its pistil and
 * its flower, so "parts of a flower" finds the flower drawn with most of
 * them (scene's species-within.ts). A part only
 * there to place another by has none (isBackdrop): the muscles of the
 * pelvic floor are drawn on the hip bones, and are no answer to "pelvic
 * girdle".
 */
function classWords(asset: Asset, p: AssetPart): string | undefined {
  if (isBackdrop(asset, p)) {
    return undefined;
  }
  const own = new Set(wordsOf(`${p.key.replace(/_/g, " ")} ${p.name}`));
  const words = new Set<string>();
  for (const t of p.terms?.fma ?? []) {
    for (const i of FMA_CLASSES[t] ?? []) {
      for (const w of wordsOf(FMA_CLASS_NAMES[i] ?? "")) {
        if (!own.has(w) && !STOP.has(w) && w !== BRANCHES) {
          words.add(w);
        }
      }
    }
  }
  for (const key of SPECIES_WITHIN[asset.name]?.[p.key] ?? []) {
    const within = asset.parts.find((q) => q.key === key);
    for (const w of wordsOf(nameAndClause(within?.name ?? key)[0])) {
      if (!own.has(w) && !STOP.has(w)) {
        words.add(w);
      }
    }
  }
  for (const t of p.terms?.go ?? []) {
    for (const c of GO_CLASSES[t] ?? []) {
      for (const w of wordsOf(c)) {
        if (!own.has(w)) {
          words.add(w);
        }
      }
    }
  }
  return words.size === 0 ? undefined : [...words].join(" ");
}

/**
 * What commonly goes wrong with a part, by the conditions at its source's
 * terms. They come from a table made when the index is built, never from
 * the asset, as a part's classes do, and like them not for a part only
 * there to place another by.
 */
function conditionsOf(
  asset: Asset,
  p: AssetPart,
): readonly string[] | undefined {
  if (isBackdrop(asset, p)) {
    return undefined;
  }
  const at = new Set(
    (p.terms?.fma ?? []).flatMap((t) => CONDITIONS_AT[t] ?? []),
  );
  const names = [...at].flatMap((i) => CONDITION_NAMES[i] ?? []);
  return names.length === 0 ? undefined : names;
}

/**
 * The words of the groups a species' taxon belongs to, and of where it
 * lives and how it feeds, beyond the words of its own names: what the
 * index finds it by besides them. They come from tables, made from NCBI
 * Taxonomy (taxa.ts) and the Animal Diversity Web (ways.ts), when the
 * index is built, never from the asset, as a part's classes do.
 */
function taxonWords(asset: Asset): string | undefined {
  const terms = asset.terms ?? {};
  const own = new Set(
    wordsOf(
      [asset.name.replace(/_/g, " "), asset.title, ...Object.values(terms)]
        .flat()
        .join(" "),
    ),
  );
  const words = new Set<string>();
  for (const t of terms.ncbitaxon ?? []) {
    for (const i of TAXA[t.replace(/^NCBITaxon:/, "")] ?? []) {
      for (const w of wordsOf(TAXON_NAMES[i] ?? "")) {
        if (!own.has(w) && !STOP.has(w)) {
          words.add(w);
        }
      }
    }
  }
  // A species drawn as a cell, as Euglena is, lives somewhere too.
  for (const i of WAYS[asset.name] ?? []) {
    const w = WAY_WORDS[i]!;
    if (!own.has(w)) {
      words.add(w);
    }
  }
  return words.size === 0 ? undefined : [...words].join(" ");
}

/**
 * What a drawing can do: a species', from a table made by drawing each in
 * every motion of its body plan, so "hopping" finds the frogs and
 * "mitosis" the cells that divide by it; a figure's, from its motion. Like its kinds, it is applied
 * when the index is built and is never in the asset.
 */
function motionsOf(
  asset: Asset,
): readonly (readonly [string, string])[] | undefined {
  const [plan, ...takes] = SPECIES_MOTIONS[asset.name] ?? [""];
  const moved = motionOf(asset);
  const motions = [
    ...takes.map((i) => MOTION_WORDS[plan]![i]!),
    ...(moved === undefined ? [] : [FIGURE_MOTIONS[moved]]),
  ];
  return motions.length === 0 ? undefined : motions;
}

/**
 * Where in the body a drawing of a component is, as a traced figure is
 * filed: under the systems and regions of the FMA concepts its parts
 * are, from a table made from FMA and the figures when the index is
 * built (scene's fma-filed.ts), never from the asset. So "the
 * respiratory membrane" meets the drawing of gas exchange as it meets
 * the lungs. A part filed under the skeleton alone, in a drawing whose
 * other parts are of another system, is its setting, as a bone is in a
 * figure not of bones: the mother's spine behind a baby in the womb.
 */
function filedOf(asset: Asset): {
  systems?: readonly string[];
  regions?: readonly string[];
} {
  if (asset.family === "anatomy" || asset.systems !== undefined) {
    return {};
  }
  const parts = [
    ...(asset.terms?.fma ?? []),
    ...asset.parts.flatMap((p) => p.terms?.fma ?? []),
  ].map((t) => ({
    systems: FMA_SYSTEMS[t] ?? [],
    regions: FMA_REGIONS[t] ?? [],
  }));
  const bones = (f: { systems: readonly string[] }) =>
    f.systems.length === 1 && f.systems[0] === "skeletal";
  const others = parts.filter((f) => f.systems.length > 0 && !bones(f));
  const kept =
    others.length > 0 && !others.some((f) => f.systems.includes("skeletal"))
      ? parts.filter((f) => !bones(f))
      : parts;
  const systems = [...new Set(kept.flatMap((f) => f.systems))].sort();
  const regions = [...new Set(kept.flatMap((f) => f.regions))].sort();
  return {
    ...(systems.length === 0 ? {} : { systems }),
    ...(regions.length === 0 ? {} : { regions }),
  };
}

/** The index's entry for an asset's version. */
export function entryOf(
  asset: Asset,
  version: string,
  bytes: number,
): CatalogEntry {
  const terms = new Set<string>(Object.values(asset.terms ?? {}).flat());
  const parts = asset.parts.filter((p) => p.offered !== false);
  const kept = asset.parts.filter((p) => p.offered === false);
  const laid = parts.filter((p) => p.laid === true).map((p) => p.key);
  const enlarged = parts
    .filter((p) => p.enlarged !== undefined)
    .map((p) => p.key);
  for (const p of parts) {
    for (const list of Object.values(p.terms ?? {})) {
      for (const t of list) {
        terms.add(t);
      }
    }
  }
  const shares = partShares(asset);
  const kinds = taxonWords(asset);
  const germ = HOSTS[asset.name];
  const hosts = germ?.hosts.flatMap(wordsOf).filter((w) => w.length > 1);
  const signs = germ?.signs?.flatMap(wordsOf);
  const motions = motionsOf(asset);
  const use = formOf(asset)?.use;
  const filed = filedOf(asset);
  const regions = asset.regions ?? filed.regions;
  const systems = asset.systems ?? filed.systems;
  return {
    name: asset.name,
    family: asset.family,
    kind: asset.kind,
    title: asset.title,
    views: asset.views,
    ...(asset.sides === undefined ? {} : { sides: asset.sides }),
    ...(regions === undefined ? {} : { regions }),
    ...(systems === undefined ? {} : { systems }),
    ...(asset.subject === undefined ? {} : { subject: asset.subject }),
    ...(asset.lacks === undefined ? {} : { lacks: asset.lacks }),
    ...(laid.length === 0 ? {} : { laid }),
    ...(enlarged.length === 0 ? {} : { enlarged }),
    ...(asset.family === "anatomy" || asset.person === true
      ? { person: true as const }
      : {}),
    ...(asset.notes === undefined ? {} : { notes: asset.notes }),
    parts: parts.map((p) => {
      const classes = classWords(asset, p);
      const conditions = conditionsOf(asset, p);
      return {
        key: p.key,
        name: p.name,
        ...(p.system === undefined ? {} : { system: p.system }),
        ...(shares?.[p.key] === undefined ? {} : { share: shares[p.key] }),
        ...(classes === undefined ? {} : { classes }),
        ...(conditions === undefined ? {} : { conditions }),
      };
    }),
    ...(kept.length === 0 ? {} : { kept: kept.map((p) => p.key) }),
    terms: [...terms],
    ...(kinds === undefined ? {} : { kinds }),
    ...(hosts === undefined ? {} : { hosts: [...new Set(hosts)].join(" ") }),
    ...(signs === undefined ? {} : { signs: signs.join(" ") }),
    ...(motions === undefined ? {} : { motions }),
    ...(use === undefined ? {} : { use }),
    sources: asset.sources.map((s) => s.id),
    standing: asset.standing,
    version,
    bytes,
  };
}

/** The words a sentence has and a name doesn't. */
const SAYS = /\b(?:a|an|the|it|its|that|their|they|which|where)\b/i;

/**
 * A part's name, and the clause after it that says what the part does or
 * what happens there: "Kupffer cells", "which eat old blood cells and
 * germs". What only the clause says is no name of the part. So is what
 * it says of the part in brackets, with an article or a pronoun as a
 * sentence has (SAYS): the flexor's "(bends the fingers)", the
 * diaphragm's "(the breathing muscle)". What is in brackets without one
 * is another name: "(gullet)", "(nucleus pulposus)".
 */
function nameAndClause(name: string): readonly [string, string] {
  const at = name.search(/, (which|where) /);
  const [own, clause] =
    at < 0 ? [name, ""] : [name.slice(0, at), name.slice(at + 2)];
  const said = [...own.matchAll(/\(([^()]*)\)/g)].filter(([, g]) =>
    SAYS.test(g!),
  );
  return [
    said.reduce((n, [all]) => n.replace(all, " "), own).trim(),
    [...said.map(([, g]) => g!), clause].filter((c) => c !== "").join(" · "),
  ];
}

/**
 * The words of an entry, column by column: the full-text index's, and
 * two the index holds in its terms column: the classes, its parts' with
 * what is said of them and its own, and what it can do.
 */
function columns(e: CatalogEntry): Record<keyof typeof WEIGHTS, string> {
  return {
    name: e.name.replace(/_/g, " "),
    title: e.title,
    parts: e.parts
      .map((p) => `${p.key.replace(/_/g, " ")} ${nameAndClause(p.name)[0]}`)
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
    terms: e.terms.map(termWord).join(" "),
    classes: [
      ...e.parts.flatMap((p) => [p.classes ?? "", nameAndClause(p.name)[1]]),
      e.kinds ?? "",
      e.signs ?? "",
    ]
      .filter((c) => c !== "")
      .join(" · "),
    motions: (e.motions ?? []).map(([, words]) => words).join(" · "),
  };
}

/**
 * A term as one word, its vocabulary's prefix joined to its number:
 * "CL:0000182" as "CL0000182", so a search finds the term whole and
 * never every term of the vocabulary.
 */
function termWord(term: string): string {
  return term.replace(/^([A-Za-z]+):(\d+)$/, "$1$2");
}

/** The vocabularies whose ids are a prefix, a colon and a number. */
const TERM_PREFIXES: ReadonlySet<string> = new Set([
  "cl",
  "go",
  "ncbitaxon",
  "po",
  "uberon",
]);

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
  illustration: "illustration tissue microscopic cells",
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
  const terms = [
    c.terms,
    c.classes,
    c.motions,
    [...new Set(entry.parts.flatMap((p) => p.conditions ?? []))].join(" · "),
  ];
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
      params: [
        c.name,
        c.title,
        c.parts,
        c.places,
        terms.filter((t) => t !== "").join(" "),
        entry.name,
      ],
    },
  ];
}

// ----- Queries ----------------------------------------------------------------

/** Words a query may have that say nothing of what to find. */
const STOP = new Set([
  // A question's own words: "how does the heart work", "what happens in".
  "am",
  "are",
  "can",
  "do",
  "does",
  "each",
  "explain",
  "happen",
  "happens",
  "how",
  "into",
  "is",
  "it",
  "my",
  "that",
  "their",
  "they",
  "this",
  "was",
  "we",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "you",
  "your",
  // Where a thing lies, and what a verb says of any organ.
  "flow",
  "flows",
  "go",
  "goes",
  "lie",
  "lies",
  "make",
  "makes",
  "run",
  "runs",
  // What brings a thing about, which no drawing is of: "what causes
  // goosebumps" asks for the goosebumps.
  "cause",
  "caused",
  "causes",
  "causing",
  // Which of two, "the opposite side", and not where either is seen from.
  "opposite",
  "other",
  // A count says how many, not which: "the four quadriceps muscles" asks
  // for no fourth toe, and "on one leg" for no one leg.
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  // "The parts of the spine", "the names of the teeth": every figure's
  // parts have names.
  "name",
  "names",
  "part",
  "parts",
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
  // A possessive's ending: "the back's".
  "s",
  // "The muscular system": its system's word says it.
  "system",
  "systems",
  "the",
  "to",
  "view",
  "views",
  "with",
]);

/**
 * What a question says of any animal or plant: "what eats what", "why
 * ostriches have long legs", "the difference between a frog and a toad",
 * "where do molehills come from", "why do plants need carbon dioxide".
 */
const SAID_OF_ANY = new Set([
  "be",
  "been",
  "between",
  "came",
  "cannot",
  "come",
  "comes",
  "coming",
  "could",
  "did",
  "differ",
  "difference",
  "differences",
  "different",
  "eat",
  "eating",
  "eats",
  "get",
  "gets",
  "had",
  "has",
  "have",
  "kind",
  "kinds",
  "live",
  "lives",
  "living",
  "move",
  "moves",
  "moving",
  "need",
  "needed",
  "needs",
  "not",
  "should",
  "shouldn",
  "so",
  "some",
  "them",
  "there",
  "use",
  "used",
  "uses",
  "would",
]);

/**
 * Two words that together say only what is asked of a thing: "the life
 * cycle of a moth" names the moth.
 */
const SAID_TOGETHER: ReadonlySet<string> = new Set([
  "life cycle",
  "life cycles",
]);

/**
 * Whether "fly" or "flies" is what a thing does, not the insect: after a
 * plural ("how birds fly"), after "to" or a verb ("learn to fly", "can
 * fly"), or after one thing named ("how a bird flies").
 */
function flies(all: readonly string[], i: number): boolean {
  const before = all[i - 1] ?? "";
  return all[i] === "fly"
    ? plural(before) || ["to", "can", "not", "cannot"].includes(before)
    : all[i] === "flies" && ["a", "an", "the"].includes(all[i - 2] ?? "");
}

/** Words that begin what a verb is done to: "the blood", "it". */
const OBJECT_START: ReadonlySet<string> = new Set([
  "a",
  "an",
  "her",
  "his",
  "it",
  "its",
  "my",
  "our",
  "the",
  "their",
  "them",
  "your",
]);

/**
 * Whether "turn" or "switch" is said with "on" or "off", which make the
 * two one word: "turn a gene on", "switch genes off", "turned on by
 * light". Not where "on" begins a place, "turns the head on the neck",
 * and not "turn" by itself, as a tadpole turns into a frog.
 */
function switched(all: readonly string[], i: number): boolean {
  if (!/^(turn(s|ed|ing)?|switch(es|ed|ing)?)$/.test(all[i]!)) {
    return false;
  }
  const at = all.findIndex((w, k) => k > i && (w === "on" || w === "off"));
  return at === i + 1 || (at > i && !OBJECT_START.has(all[at + 1] ?? ""));
}

/** Words that count what follows them, a noun: "how many legs". */
const COUNTING: ReadonlySet<string> = new Set(["few", "many", "much"]);

/**
 * Whether a word in "s" is a verb, said of what is named before it and
 * done to what follows: "carbon dioxide leaves the blood", "a virus
 * leaves it". Not after a word that begins a noun or counts one: "the
 * chances their child has it", "how many legs a centipede has".
 */
function done(all: readonly string[], i: number): boolean {
  const before = all[i - 1];
  const after = all[i + 1];
  return (
    before !== undefined &&
    after !== undefined &&
    OBJECT_START.has(after) &&
    !OBJECT_START.has(before) &&
    !COUNTING.has(before) &&
    !STOP.has(before) &&
    /[^s]s$/.test(all[i]!) &&
    !/(us|is)$/.test(all[i]!)
  );
}

/**
 * Whether "moves" asks to see a thing move: "how the knee moves".
 * "The muscles that move the eye" asks which they are.
 */
function moves(all: readonly string[]): boolean {
  return all.some(
    (w, i) =>
      ["move", "moves", "moving"].includes(w) &&
      all.slice(0, i).includes("how"),
  );
}

/**
 * Whether "eat" asks to see it done: "how fungi eat" asks for the motion
 * of feeding. "What an owl eats" asks for its food, which no motion
 * shows, and there the word is said of any animal (SAID_OF_ANY).
 */
function feeds(all: readonly string[], i: number): boolean {
  return (
    ["eat", "eats", "eating"].includes(all[i]!) &&
    all.slice(0, i).includes("how")
  );
}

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

/** Words before "side" that say which of two, and ask for no view. */
const WHICH_SIDE: ReadonlySet<string> = new Set([
  "both",
  "each",
  "one",
  "opposite",
  "other",
  "same",
]);

/**
 * Words that ask what goes on inside a thing, as "how blood flows through
 * the heart" and "how the eye works" do: a cut shows it best, though a
 * whole view isn't wrong, so they are only a hint of one.
 */
const INSIDE_HINTS: ReadonlySet<string> = new Set(["through", "work", "works"]);

/**
 * The body's systems, as assets are filed under them. Not the endocrine,
 * whose glands are drawn in other systems' figures: a word for it is met
 * as any word is, by the glands' classes.
 */
const BODY_SYSTEMS: ReadonlySet<string> = new Set([
  "cardiovascular",
  "digestive",
  "integumentary",
  "lymphatic",
  "muscular",
  "nervous",
  "reproductive",
  "respiratory",
  "sensory",
  "skeletal",
  "urinary",
]);

/**
 * Words for a system that name what it carries: every organ has blood, so
 * asking what one does with it asks for no figure of the vessels.
 */
const CARRIED: ReadonlySet<string> = new Set(["blood"]);

/**
 * The body's regions, as assets are filed under them. A word for one,
 * "leg", says where in the body, as a system's word says what of it.
 */
const BODY_REGIONS: ReadonlySet<string> = new Set([
  "abdomen",
  "back",
  "head",
  "lower limb",
  "neck",
  "pelvis",
  "thorax",
  "upper limb",
]);

/** The views' words that are also regions of the body. */
const PLACE_VIEWS: ReadonlySet<string> = new Set(["back"]);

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
  blood: ["cardiovascular"],
  breathing: ["respiratory"],
  breathe: ["respiratory"],
  breathes: ["respiratory"],
  hear: ["ear"],
  hears: ["ear"],
  hearing: ["ear"],
  see: ["eye"],
  sees: ["eye"],
  seeing: ["eye"],
  pulse: ["artery"],
  pulses: ["artery"],
  gut: ["digestive"],
  nerves: ["nervous"],
  muscle: ["muscular"],
  muscles: ["muscular"],
  // A system's own word, and the plain one its figures are named by.
  muscular: ["muscles"],
  skeletal: ["bones", "skeleton"],
  // The adjective of a kind: "viral genome".
  viral: ["virus"],
  // An animal's young, by the plainest word for them.
  baby: ["young"],
  babies: ["young"],
};

/**
 * The groups of living things a query may name, each word in the singular:
 * "fish", "bird", "insect" and the Latin ones.
 */
const GROUPS: ReadonlySet<string> = new Set(
  TAXON_NAMES.filter((name) => /^[a-z]+$/.test(name)).flatMap(stems),
);

/** The groups people are of, which a figure of the body is as well. */
const OURS: ReadonlySet<string> = new Set([
  "animal",
  "chordate",
  "eukaryote",
  "haplorrhini",
  "mammal",
  "mammalia",
  "metazoan",
  "placental",
  "primate",
  "simiiforme",
  "vertebrate",
]);

/** What a query asks for. */
export interface Query {
  /** Word groups, each a word and its alternatives, every one wanted. */
  readonly words: readonly (readonly string[])[];
  readonly side?: Side;
  readonly view?: string;
  /** Whether it asks what goes on inside (INSIDE_HINTS). */
  readonly inside?: boolean;
  /** Whether it asks for a thing's parts: "the parts of the brain". */
  readonly ofParts?: boolean;
  /**
   * Whether it speaks of a person, the one asking or another: "why do I
   * shiver", "my legs", "mommy's tummy".
   */
  readonly person?: boolean;
  /**
   * Whether it names a living thing the library draws, and no person:
   * "skeleton of a whale". Set by the search, which knows what is drawn.
   */
  readonly organism?: boolean;
  /** The words asked that name such a living thing: "whale". */
  readonly organisms?: readonly string[];
  /**
   * The words asked that don't say which thing is meant: what sort it is,
   * "disease", never "diseases" (sortsNamed), or that it is made (MADE).
   * Set by the search, as `organism` is.
   */
  readonly vague?: readonly string[];
  /** Whether it asks to see a thing move: "how the knee moves". */
  readonly moves?: boolean;
  /** Whether it asks for the stages of a life: "life cycle of a moth". */
  readonly life?: boolean;
  /** Whether it asks how a thing is made: "how does a gland make sweat". */
  readonly making?: boolean;
  /** Whether it asks what a thing consists of: "what is a cell made of". */
  readonly madeOf?: boolean;
  /**
   * Whether it asks what a thing does, ending on the verb: "what the
   * spleen does", "what do platelets do".
   */
  readonly doing?: boolean;
  /**
   * Regions it names with a view's word, "of the back": met only by the
   * regions an asset is filed under, never by a part's name.
   */
  readonly places?: readonly string[];
  /**
   * Whether it asks for many, by a plural: "the vertebrae", "carpal
   * bones".
   */
  readonly many?: boolean;
  /** The words joined as a name would be: "knee_side". */
  readonly asName: string;
  /** Every word that says something, those for a side and a view too. */
  readonly said: readonly string[];
  /**
   * The words it has in capitals among others that aren't, as "why the ACL
   * tears" does: each is a name, and a figure without it is of something else.
   */
  readonly capitals?: readonly string[];
  /**
   * The proper names it writes with a capital past its first word, as
   * "Down syndrome" and "the loop of Henle" do, each with the word said
   * after it, if any, which the name says which one of: [name, word].
   */
  readonly proper?: readonly (readonly [string, string | undefined])[];
}

/**
 * A Latin or Greek plural's singulars, as anatomy names them: vertebra
 * for "vertebrae", phalanx for "phalanges", atrium for "atria" and
 * ganglion for "ganglia". A guess that is no word finds nothing. Not
 * bronchus for "bronchi": the figures name bronchi in the plural, and
 * the singular would bring every one of the segments' 22 bronchi in
 * over the bronchial tree, whose parts are the bronchi by lobe.
 */
function singulars(w: string): string[] {
  const out: string[] = [];
  if (w.length > 4 && w.endsWith("ae")) {
    out.push(w.slice(0, -1));
  }
  if (w.length > 5 && w.endsWith("ges")) {
    out.push(`${w.slice(0, -3)}x`);
  }
  if (w.length > 5 && w.endsWith("ices")) {
    out.push(`${w.slice(0, -4)}ex`, `${w.slice(0, -4)}ix`);
  }
  if (w.length > 4 && w.endsWith("ia")) {
    out.push(`${w.slice(0, -1)}um`, `${w.slice(0, -1)}on`);
  }
  // The full-text index's stemmer takes the "s" off "sinus", so a prefix
  // of "sinuses" never begins it.
  if (w.length > 5 && w.endsWith("uses")) {
    out.push(w.slice(0, -2));
  }
  if (w === "teeth" || w === "feet" || w === "geese") {
    out.push(w.replace("ee", "oo"));
  }
  if (w === "mice" || w === "lice") {
    out.push(w.replace("ice", "ouse"));
  }
  // "Leaves" is leaf, "wolves" wolf and "hooves" hoof.
  if (w.length > 5 && w.endsWith("ves")) {
    out.push(`${w.slice(0, -3)}f`);
  }
  return out;
}

/** Whether a word is a plural: "bones", "vertebrae", but not "pelvis". */
function plural(w: string): boolean {
  return (
    singulars(w).length > 0 ||
    (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w))
  );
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

/**
 * A contraction is one word, never a word and a stray letter: "I'm",
 * "don't", "it's", "what's", "I've", "won't". One that denies is "not",
 * or "cannot", since "why doesn't a kiwi fly" says what it doesn't do;
 * the rest say nothing of what to find, as "am" and "is" don't, and are
 * left out. An "'s" is a contraction only after a pronoun or a question
 * word; after a noun it is the possessive's ending, "the back's".
 */
const CANNOT = /(?<![\p{L}\p{N}])can['’]t(?![\p{L}\p{N}])/giu;
const NOT = /(?<![\p{L}\p{N}])\p{L}+n['’]t(?![\p{L}\p{N}])/giu;
const CONTRACTION =
  /(?<![\p{L}\p{N}])(?:\p{L}+['’](?:m|re|ve|ll|d)|(?:it|he|she|that|there|here|what|who|where|when|why|how|let)['’]s)(?![\p{L}\p{N}])/giu;

/**
 * The words for a person: "why do we yawn", "your skin", "mommy's
 * tummy". Not "you", who is anyone ("a worm that grows back when you cut
 * it"), nor "mother", which any animal is ("a mother kangaroo"). "I" is
 * the one asking only where ASKER_AFTER says so.
 */
const PERSON: ReadonlySet<string> = new Set([
  "me",
  "my",
  "mine",
  "myself",
  "we",
  "us",
  "our",
  "ourselves",
  "your",
  "mommy",
  "mom",
  "mum",
  "daddy",
  "dad",
]);

/**
 * The words before which "I" is the one asking, as in "why do I shiver"
 * and "if I water it", and says nothing of what to find. After a noun,
 * as in "type I" and "class I", and before one, as in "the I band", it
 * names a thing.
 */
const ASKER_AFTER: ReadonlySet<string> = new Set([
  "am",
  "and",
  "because",
  "but",
  "can",
  "could",
  "did",
  "do",
  "if",
  "may",
  "might",
  "must",
  "should",
  "so",
  "when",
  "while",
  "will",
  "would",
]);

/** Reads a query: its words, and the side and view it asks for. */
export function parseQuery(text: string): Query {
  // A term asked for by its id, "CL:0000182", is one word, as indexed.
  const spoken = text
    .replace(CANNOT, "cannot")
    .replace(NOT, "not")
    .replace(CONTRACTION, " ")
    // "Made up of" and "made out of" say no more than "made of".
    .replace(/\bmade (?:up|out) of\b/gi, "made of");
  const all = wordsOf(spoken).flatMap((w, i, ws) =>
    TERM_PREFIXES.has(w) && /^\d+$/.test(ws[i + 1] ?? "")
      ? [`${w}${ws[i + 1]}`]
      : TERM_PREFIXES.has(ws[i - 1] ?? "") && /^\d+$/.test(w)
        ? []
        : [w],
  );
  const words: string[][] = [];
  let side: Side | undefined;
  let view: string | undefined;
  const places: string[] = [];
  let many = false;
  let inside = false;
  let ofParts = false;
  for (const [i, w] of all.entries()) {
    // "A fish's internal organs" asks what is inside it. "Internal" alone
    // is also in names, as the internal carotid artery's, and the two words
    // alone have nothing to be inside of.
    if (
      all.length > 2 &&
      ((w === "internal" && all[i + 1] === "organs") ||
        (w === "organs" && all[i - 1] === "internal"))
    ) {
      inside = true;
      continue;
    }
    if (INSIDE_HINTS.has(w) && all.length > 1) {
      // Through a whole system is from organ to organ, inside none, and
      // through many of a thing is among them: monkeys swing through trees.
      inside =
        !all.includes("system") &&
        !(w === "through" && plural(all[i + 1] ?? ""));
      continue;
    }
    if (w === "left" || w === "right") {
      side = w;
      continue;
    }
    if (w === "i" && ASKER_AFTER.has(all[i - 1] ?? "")) {
      continue;
    }
    // "side" is a view unless it is the only word, and after "inner"
    // or "outer" only says which side.
    // "Of the back", "the back's", or "back" alone: a place, not where
    // it is seen from.
    const before = all[i - 1] === "the" ? all[i - 2] : all[i - 1];
    const place =
      PLACE_VIEWS.has(w) &&
      (before === "of" || all[i + 1] === "s" || all.length === 1);
    if (VIEW_ASKED[w] !== undefined && place) {
      places.push(w);
      continue;
    }
    // "The opposite side" is of the thing, and no view of it.
    if (w === "side" && WHICH_SIDE.has(all[i - 1] ?? "")) {
      continue;
    }
    if (VIEW_ASKED[w] !== undefined && all.length > 1) {
      view = w === "side" && view !== undefined ? view : VIEW_ASKED[w];
      continue;
    }
    ofParts ||= w === "parts";
    if (feeds(all, i)) {
      words.push(["feeding"]);
      continue;
    }
    if (
      STOP.has(w) ||
      SAID_OF_ANY.has(w) ||
      SAID_TOGETHER.has(`${w} ${all[i + 1]}`) ||
      SAID_TOGETHER.has(`${all[i - 1]} ${w}`)
    ) {
      continue;
    }
    if (flies(all, i)) {
      // What flies is asked for by what it does, so a penguin, with its
      // wings, is no answer to "how birds fly"; but why one can't is
      // asked of the wing.
      words.push([all.slice(0, i).includes("cannot") ? "wing" : "flying"]);
      continue;
    }
    // A word ending in a consonant and "y" also asks for its plural in
    // "ies", which a prefix of it never begins: "dragonfly", "dragonflies".
    const ies =
      /[^aeiou]y$/.test(w) && w.length > 3 ? [`${w.slice(0, -1)}ies`] : [];
    // A verb that is also a plural of its own, as "leaves" is of leaf,
    // asks for what is done, as "flies" does: "carbon dioxide leaves the
    // blood" asks for no leaf.
    if (done(all, i) && singulars(w).length > 0) {
      words.push([`${w.replace(/e?s$/, "")}ing`]);
      continue;
    }
    // "On and off" asks for either, which a drawing of the one answers.
    if (
      w === "off" &&
      ["and", "or"].includes(all[i - 1] ?? "") &&
      all[i - 2] === "on" &&
      all.some((_, k) => k < i && switched(all, k))
    ) {
      continue;
    }
    if (switched(all, i)) {
      words.push([...new Set([w, "turn", "switch"])]);
      continue;
    }
    words.push([w, ...singulars(w), ...ies, ...(ALSO[w] ?? [])]);
    many ||= plural(w);
  }
  const proper = properNames(spoken);
  const capitals = /[a-z]/.test(text)
    ? (text.match(/\b[A-Z]{2,}\b/g) ?? []).map((w) => w.toLowerCase())
    : [];
  return {
    words,
    ...(capitals.length === 0 ? {} : { capitals }),
    ...(proper.length === 0 ? {} : { proper }),
    ...(side === undefined ? {} : { side }),
    ...(view === undefined ? {} : { view }),
    ...(places.length === 0 ? {} : { places }),
    ...(many ? { many } : {}),
    ...(inside ? { inside } : {}),
    ...(ofParts ? { ofParts } : {}),
    ...(moves(all) ? { moves: true } : {}),
    ...(all.some(
      (w, i) =>
        PERSON.has(w) ||
        (w === "i" && (i === 0 || ASKER_AFTER.has(all[i - 1]!))),
    )
      ? { person: true }
      : {}),
    ...(/\blife ?cycles?\b/.test(all.join(" ")) ? { life: true } : {}),
    ...(all.some((w) => w === "make" || w === "makes") ? { making: true } : {}),
    ...(/\bmade of\b/.test(all.join(" ")) ? { madeOf: true } : {}),
    ...(all.length > 1 && ["do", "does"].includes(all.at(-1)!)
      ? { doing: true }
      : {}),
    asName: all.join("_"),
    said: all.filter((w) => !STOP.has(w) && !INSIDE_HINTS.has(w)),
  };
}

/**
 * The words a text writes as names, with a capital, lower case: past its
 * first word, a word of two letters or more that begins with one ("Down",
 * "Henle"; never "I"), and anywhere, one with a capital past its first
 * letter ("HPA", "IgM"). `first` says whether its first word counts
 * as a later one would, as in a name. Each comes with the word after it,
 * past an "s" of the possessive.
 */
function namesWritten(
  text: string,
  first: boolean,
): [string, string | undefined][] {
  const raw = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "");
  const out: [string, string | undefined][] = [];
  for (const [i, w] of raw.entries()) {
    const capital =
      /^\p{Lu}./u.test(w) && (/^.+\p{Lu}/u.test(w) || i > 0 || first);
    if (capital) {
      const next = raw.slice(i + 1).find((x) => x.toLowerCase() !== "s");
      out.push([w.toLowerCase(), next?.toLowerCase()]);
    }
  }
  return out;
}

/** A query's proper names, each with the word after it (Query.proper). */
function properNames(text: string): [string, string | undefined][] {
  return namesWritten(text, false).filter(([w]) => !STOP.has(w));
}

/**
 * Whether an entry writes a word as a name: with a capital in what it is
 * called, or past the first word of its title or a part's name, which
 * begin with one as a sentence does.
 */
function writesAsName(e: CatalogEntry, word: string): boolean {
  const has = (text: string, first: boolean) =>
    text.toLowerCase().includes(word) &&
    namesWritten(text, first).some(([w]) => w === word);
  return (
    e.terms.some((t) => has(t, true)) ||
    has(e.title, false) ||
    e.parts.some((p) => has(p.name, false))
  );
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
  for (const place of q.places ?? []) {
    terms.add(`${quoted(place)}*`);
  }
  if (q.side !== undefined) {
    terms.add(quoted(q.side));
  }
  return terms.size === 0 ? null : [...terms].join(" OR ");
}

/**
 * A word with a plural's ending off, so "bones" meets "bone": "es" after
 * the sounds that take it ("branches", "arteries", "boxes"), else the
 * "s", so "carnivores" is "carnivore" and "lobes" is "lobe", which never
 * begins "lobule". A short word's "ies" is its "y": "flies" is "fly",
 * never the start of "flipper". A singular in "us" or "is" keeps its
 * "s", so "sinuses" meets "sinus".
 */
function stems(w: string): readonly string[] {
  if (w.length <= 6 && /[^aeiou]ies$/.test(w)) {
    return [`${w.slice(0, -3)}y`];
  }
  // "Noses" is "nose" and "sinuses" "sinus": the spelling doesn't say.
  if (w.length > 4 && /[^s]ses$/.test(w)) {
    return [w.slice(0, -2), w.slice(0, -1)];
  }
  if (w.length > 4 && /([xz]|[cs]h|i)es$/.test(w)) {
    return [w.slice(0, -2)];
  }
  if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) {
    return [w.slice(0, -1)];
  }
  return [w];
}

/**
 * Whether a word of an entry meets a word of a query: the same, but for
 * a plural, or begun by it as it is written, as the full-text index's
 * prefixes are. A plural is a finished word, and only its own: "bears"
 * is "bear", never the start of "beard", where "bear", which may be the
 * start of a word still being typed, is both.
 */
function meets(entryWord: string, queryWord: string): boolean {
  return (
    whole(entryWord, queryWord) ||
    (queryWord.length >= 3 && entryWord.startsWith(queryWord))
  );
}

/**
 * Whether a word of an entry is a word of a query whole, but for a
 * plural, not only begun by it: "hen" is the chicken's whole, and only
 * the start of "Henle".
 */
function whole(entryWord: string, queryWord: string): boolean {
  const qs = stems(queryWord);
  return stems(entryWord).some((e) => qs.includes(e));
}

/**
 * Whether a word of an asset's own name meets a word of a query, in
 * number too: a figure named in the singular is one of a thing ("a
 * cervical vertebra"), and a query in the plural ("the vertebrae") asks
 * for many, which its name does not answer. "Bronchial" is no singular
 * of "bronchi", so it does. `asked` is the word as the query has it,
 * when `queryWord` is its alternate.
 */
function names(
  nameWord: string,
  queryWord: string,
  asked = queryWord,
): boolean {
  return (
    meets(nameWord, queryWord) &&
    !(
      plural(asked) &&
      nameWord !== asked &&
      [
        ...singulars(asked),
        asked.replace(/es$/, ""),
        asked.replace(/s$/, ""),
      ].includes(nameWord)
    )
  );
}

/**
 * How much a word found in each column counts: a part's classes least,
 * below its own name, as what it is a kind of says less of it than
 * what it is. The title says what a figure is of, whatever else it
 * draws: the upper arm's, of the humerus, though the shoulder blade it
 * hangs from is as much of the drawing.
 * What the drawing can do says as little.
 */
const WEIGHTS = {
  name: 6,
  title: 5.5,
  parts: 4,
  places: 3,
  terms: 3,
  classes: 2,
  motions: 2,
} as const;

/** The columns that hold what an asset is called, not what it is of. */
const NAMED_IN: ReadonlySet<string> = new Set(["name", "title", "terms"]);

/**
 * How much a word of a condition's name counts in a figure that draws
 * where it happens: as the figure's own name does. A condition is met only
 * whole: the elbow is no tennis elbow, and "attack" alone finds nothing.
 */
const CONDITION = WEIGHTS.name;

/**
 * The words of a query's conditions, and the parts each is in; and whether
 * the entry draws one, by a state named for it, as a component's asthma
 * is, or by what it is said to be of (isOf), as the clogged artery is of a
 * heart attack too.
 */
function conditionsMet(
  e: CatalogEntry,
  q: Query,
): {
  readonly words: ReadonlySet<string>;
  readonly parts: readonly number[];
  readonly drawn: boolean;
} {
  // Two words together are also one, as "why noses bleed" asks of a
  // nosebleed.
  const asked = new Map(q.said.flatMap(stems).map((w) => [w, [w]]));
  // What a structure has is said of it too: a sprained ankle has an ankle
  // sprain.
  for (const w of asked.keys()) {
    const had = w.length > 5 && w.endsWith("ed") ? w.slice(0, -2) : undefined;
    if (had !== undefined && !asked.has(had)) {
      asked.set(had, [w]);
    }
  }
  for (const [i, w] of q.said.slice(1).entries()) {
    for (const a of stems(q.said[i]!)) {
      for (const b of stems(w)) {
        asked.set(a + b, [a, b]);
      }
    }
  }
  const words = new Set<string>();
  const parts: number[] = [];
  for (const [i, p] of e.parts.entries()) {
    const met = (p.conditions ?? [])
      .map((n) =>
        wordsOf(n)
          .filter((w) => !STOP.has(w))
          .flatMap(stems),
      )
      .filter((ws) => ws.every((w) => asked.has(w)));
    if (met.length > 0) {
      parts.push(i);
      for (const ws of met) {
        ws.flatMap((w) => asked.get(w) ?? []).forEach((w) => words.add(w));
      }
    }
  }
  // A state named for a condition draws it, and so does what is said to be
  // of it by any of its names, the herniated disk for "slipped disk": all
  // of what it draws is that condition's, whatever parts it has and however
  // much of it each is.
  const acts = new Set(
    (e.motions ?? []).flatMap(([, w]) => wordsOf(w)).flatMap(stems),
  );
  let drawn = false;
  for (const alts of CONDITION_NAMES) {
    for (const n of alts) {
      const ws = wordsOf(n)
        .filter((w) => !STOP.has(w))
        .flatMap(stems);
      if (
        ws.length > 0 &&
        ws.every((w) => asked.has(w)) &&
        (ws.every((w) => acts.has(w)) || alts.some((a) => isOf(e, a)))
      ) {
        drawn = true;
        ws.flatMap((w) => asked.get(w) ?? []).forEach((w) => words.add(w));
      }
    }
  }
  return { words, parts, drawn };
}

/**
 * Whether an entry is said to be of a thing, by a name of its own or by
 * its title: one of the title's clauses opens with it, as "A pinched nerve
 * in the neck: a herniated disk between C5 and C6" does with each. A title
 * that only mentions one is of something else: the sleeve round the joint
 * that stiffens in a frozen shoulder is a healthy shoulder's.
 */
export function isOf(e: CatalogEntry, thing: string): boolean {
  const said = wordsOf(thing).join(" ");
  return (
    e.terms.some((t) => wordsOf(t).join(" ") === said) ||
    e.title
      .split(/[:,;]/)
      .map((clause) =>
        wordsOf(clause.replace(/^\s*(an?|the)\s/i, "")).join(" "),
      )
      .some((clause) => `${clause} `.startsWith(`${said} `))
  );
}

/**
 * What a column met only by a prefix gives, of its weight: below what
 * the lightest column gives met whole, so the start of a word in a
 * name never outweighs a whole word anywhere.
 */
export const PREFIX_SHARE =
  (0.75 * Math.min(...Object.values(WEIGHTS))) /
  Math.max(...Object.values(WEIGHTS));

/**
 * How much a word of the query counts as met when it is met only as the
 * start of words, never whole: less than met, so "plants" finds the
 * plants, which are of its kind, before the figures whose "plantar"
 * muscles and arteries it only begins.
 */
const PREFIX_MATCH = 0.9;

/**
 * What a figure wholly of the parts a query names gains over one they
 * are only in: the forearm's figure, for "radius and ulna", over the
 * elbow's, which has them too.
 */
const SUBJECT = 6;

/**
 * The parts of an entry a query names, by their names or their classes.
 * A word for the figure's system, as "bones" for the skeleton's, says
 * what it all is, and names no part. Asked to tell them apart, as a
 * share is, a word in every part's own name, as "liver" in every one of
 * the liver's segments', names none. A class of every part names them
 * all, the pelvis's figure being wholly the bony pelvis, unless another
 * word says which.
 */
function namedParts(
  e: CatalogEntry,
  groups: readonly (readonly string[])[],
  apart: boolean,
): readonly number[] {
  const systems = (e.systems ?? []).flatMap(wordsOf);
  const owns = e.parts.map(ownWords);
  const words = e.parts.map((p, i) => [
    ...owns[i]!,
    ...wordsOf(p.classes ?? ""),
  ]);
  const named = new Set<number>();
  let wholly = false;
  for (const group of groups) {
    if (
      group.some((alt) =>
        wordsOf(alt).every((a) => systems.some((w) => meets(w, a))),
      )
    ) {
      continue;
    }
    // Named whole: "hen" begins "Henle" and names no part of it.
    const met = (part: readonly string[]) =>
      group.some((alt) =>
        wordsOf(alt).every((a) => part.some((w) => meets(w, a) && whole(w, a))),
      );
    if (apart && owns.every(met)) {
      continue;
    }
    if (apart && words.every(met)) {
      wholly = true;
      continue;
    }
    for (const [i, part] of words.entries()) {
      if (met(part)) {
        named.add(i);
      }
    }
  }
  return wholly && named.size === 0 ? [...words.keys()] : [...named];
}

/**
 * The words of a part's own key and name, but not those for the side it
 * lies on: the radius, the "forearm bone, thumb side", is no bone of the
 * thumb.
 */
function ownWords(p: CatalogEntry["parts"][number]): string[] {
  const name = nameAndClause(p.name)[0].replace(/\S+ side\b/g, " ");
  return wordsOf(`${p.key.replace(/_/g, " ")} ${name}`);
}

/**
 * The nouns that say what a part is, in its name and in what its name
 * gives in parentheses: the last word, or the one before "of". A "tree
 * root" is a root, and "hyphae of the gill" are hyphae.
 */
function nounsOf(p: CatalogEntry["parts"][number]): string[] {
  return nameAndClause(p.name)[0]
    .split(/[(),]/)
    .flatMap((phrase) => wordsOf(phrase.split(/ of /)[0]!).slice(-1));
}

/**
 * Whether a word of a query is, in a species, only what some part's noun
 * is qualified by, with the noun not asked for: a mushroom that has a
 * "tree root" is no tree, though it answers "tree roots". In a figure of
 * the body the word before the noun is a place in that body, the "radial"
 * of an artery, and asks for it as much as its noun does.
 */
function onlyQualifies(e: CatalogEntry, q: Query, word: string): boolean {
  return (
    e.kind === "species" &&
    !e.parts.some(
      (p) =>
        ownWords(p).some((w) => whole(w, word)) &&
        nounsOf(p).some((n) => q.said.some((a) => whole(n, a))),
    )
  );
}

/**
 * Whether a query is, whole, the name of one part, or words of it: "hip
 * bone", not "foot bones", in a plural no part's name has. Each word is
 * one the part's own name has as it was asked.
 */
function namesPart(e: CatalogEntry, q: Query): boolean {
  const asked = [
    ...q.words.flatMap((group) => wordsOf(group[0] ?? "")),
    ...(q.places ?? []),
  ];
  return (
    asked.length > 1 &&
    e.parts.some((p) => {
      const own = ownWords(p);
      return asked.every((a) => own.includes(a));
    })
  );
}

/**
 * Whether the whole of what a query asks for is a part that a figure
 * draws larger than it is, and none that it draws as it is: the pituitary
 * gland, for "where the pituitary gland is", in the figure of the
 * hormones that go through it. It is no picture of how big that part is
 * or how it lies, so one that draws it true comes first. What the part
 * does, "what the pituitary gland does", it shows as well as any.
 */
function onlyEnlarged(e: CatalogEntry, q: Query): boolean {
  const asked = [
    ...q.words.flatMap((group) => wordsOf(group[0] ?? "")),
    ...(q.places ?? []),
  ];
  const named = e.parts.filter((p) => {
    const own = ownWords(p);
    return asked.every((a) => own.includes(a));
  });
  return (
    e.enlarged !== undefined &&
    q.doing !== true &&
    asked.length > 0 &&
    named.length > 0 &&
    named.every((p) => e.enlarged!.includes(p.key))
  );
}

const WAYS_SAID: ReadonlySet<string> = new Set(WAY_WORDS);

/**
 * The words that only say which, in the names of kinds, each with the
 * nouns it says it of: "green" of plants, "Old World" of monkeys. A word
 * some kind ends with, as "fish", is a noun itself.
 */
const KIND_QUALIFIERS: ReadonlyMap<string, ReadonlySet<string>> = (() => {
  const nouns = new Set<string>();
  const out = new Map<string, Set<string>>();
  for (const name of TAXON_NAMES) {
    const words = wordsOf(name);
    const noun = words.pop();
    if (noun === undefined) {
      continue;
    }
    nouns.add(noun);
    for (const w of words) {
      out.set(w, (out.get(w) ?? new Set()).add(noun));
    }
  }
  for (const noun of nouns) {
    out.delete(noun);
  }
  return out;
})();

/**
 * Whether a word is only part of a kind's name, with the kind not asked
 * for: every plant is of the "green plants", and "why are leaves green"
 * asks for none of them by it, as "green plants" does.
 */
function onlySaysWhich(q: Query, word: string): boolean {
  const nouns = KIND_QUALIFIERS.get(word);
  return (
    nouns !== undefined &&
    !q.said.some((a) => [...nouns].some((n) => whole(n, a)))
  );
}

/**
 * The words that say what a germ is, met by a question that asks about
 * it: its name and title, the noun of each of its names, its kind, and
 * the signs of what it does. Not a word that only says which: the tobacco
 * mosaic virus is a "plant virus", and "tomato plant" asks for no virus.
 */
function germWords(e: CatalogEntry): string[] {
  return [
    ...wordsOf(e.name.replace(/_/g, " ")),
    ...wordsOf(e.title),
    ...e.terms.flatMap((t) => wordsOf(t).slice(-1)),
    e.kind,
    ...wordsOf(e.signs ?? ""),
  ];
}

/**
 * How wholly a query names a species, 0 to 1, by what it is ("cow", and
 * "jellyfish" of the lion's mane jellyfish, never "lion") or by a kind it
 * is of ("monkeys"): such a question is about that animal or plant,
 * whatever part of it is asked of, so "why flamingos stand on one leg" is
 * no question of the human leg. The more of its name is asked the more
 * it is meant: the lion, for "lions", before the sea lion. Several words
 * all of its name name it, whichever they are: "lion's mane" is the
 * jellyfish. Where a species lives names none.
 */
function speciesShare(e: CatalogEntry, q: Query): number {
  const asked = q.words.map((group) => group[0] ?? "");
  const met = (w: string) => asked.some((a) => whole(w, a));
  const kinds = wordsOf(e.kinds ?? "").filter(
    (w) => !WAYS_SAID.has(w) && !onlySaysWhich(q, w),
  );
  let share = kinds.some(met) ? 0.5 : 0;
  // A query that is the whole name of a part asks for the part, and is met
  // by its last word in no name: the "basement membrane" is not the
  // respiratory one.
  const part = namesPart(e, q);
  // Asked for nothing but a system, "the names of the bones", the
  // whole system is asked for, as in wholeSystem, and a name that ends
  // in its word is of a few of them: "ear bones" names no answer to it.
  const onlySystems = q.words.every((g) =>
    g.some((alt) => BODY_SYSTEMS.has(alt)),
  );
  // By its title, or another name it goes by: "sea star".
  for (const name of [e.title, ...e.terms]) {
    const words = wordsOf(name).filter((w) => !STOP.has(w));
    if (
      asked.length > 1 &&
      asked.every((a) => words.some((w) => whole(w, a)))
    ) {
      return 1;
    }
    if (!part && !onlySystems && words.slice(-1).some(met)) {
      share = Math.max(
        share,
        0.5 + (0.5 * words.filter(met).length) / words.length,
      );
    }
  }
  return share;
}

/**
 * Whether a query's words for a side or a view are of the name of one
 * part, with all its others: "left anterior descending artery" asks for
 * no left side, nor for a view from the front.
 */
function sideIsName(e: CatalogEntry, q: Query): boolean {
  return (
    q.words.length > 1 &&
    e.parts.some((p) => {
      const own = ownWords(p);
      return q.said.every((a) => own.includes(a));
    })
  );
}

/**
 * The words of a figure's name that say what it is of: not those for how
 * it is seen, so the "heart_inside" is a figure of the heart as the
 * "heart" is, nor "system", which its system's own word says. One with
 * no others, as the back's "back", keeps them.
 */
function ownNameWords(e: CatalogEntry): readonly string[] {
  const all = wordsOf(e.name.replace(/_/g, " "));
  const own = all.filter((w) => VIEW_ASKED[w] === undefined && !STOP.has(w));
  return own.length === 0 ? all : own;
}

/** Whether a figure's name says how it is seen: "heart_inside". */
function namedByView(e: CatalogEntry): boolean {
  return wordsOf(e.name.replace(/_/g, " ")).some(
    (w) => VIEW_ASKED[w] !== undefined,
  );
}

/**
 * How much of what a query names a figure named for how it is seen is:
 * a little less than the one of the same name alone, as "heart" is the
 * heart's before "heart_inside", and the more the more of it the parts
 * asked for are.
 */
const ASIDE = 0.9;

/**
 * How much of an entry's drawing the parts a query names are, 0 to 1:
 * the wrist's, for "carpal bones", over the hand's, which has them too.
 * A query that names the figure itself, as "heart" the heart's, names
 * the whole of it. Where its other words say which of it, a figure of
 * many regions is named for that one only: "calf muscles" asks the
 * body's muscles for the calf's, and "veins of the leg" the body's veins
 * for the leg's.
 */
function namedShare(
  e: CatalogEntry,
  q: Query,
  named: readonly number[],
): number {
  // One a component draws, an animal, a cell or a virus, has names of its
  // own to be asked for by.
  if (e.use !== undefined) {
    return speciesShare(e, q);
  }
  if (e.parts.every((p) => p.share === undefined)) {
    return 0;
  }
  const own = ownNameWords(e);
  // Its own words only: an alternate, as "skeleton" for "bones", names
  // no figure.
  const asked = [
    ...q.words.flatMap((group) => wordsOf(group[0] ?? "")),
    ...(q.places ?? []),
  ];
  // An act in its name is met by any form of it: the eye's focus, by "how
  // the eye focuses".
  const acts = wordsOf(columns(e).motions);
  const meant = (o: string) =>
    asked.some((a) => names(o, a) || (acts.includes(o) && acts.includes(a)));
  if (!own.every(meant)) {
    return partsShare(e, named);
  }
  const others = q.words.filter(
    (group) =>
      !own.some((o) => wordsOf(group[0] ?? "").some((a) => names(o, a))),
  );
  const some = namedParts(e, others, true);
  const regions = e.regions ?? [];
  const which =
    some.length > 0 ||
    others.some((group) =>
      group.some((alt) =>
        wordsOf(alt).every((a) => regions.flatMap(wordsOf).includes(a)),
      ),
    );
  // A joint's figure is of the two regions it joins, and no more.
  if (which && regions.length > 2) {
    return Math.max(1 / regions.length, partsShare(e, some));
  }
  return namedByView(e) ? ASIDE + (1 - ASIDE) * partsShare(e, named) : 1;
}

/**
 * Whether a part is what its figure is set on. A figure that states its
 * subject is set on all else it draws: the thyroid gland's, on the
 * windpipe and the larynx, is no figure of them, and "windpipe" finds the
 * airways first. A figure of another system draws bones and teeth to set
 * it on, and is no figure of them: the skull, for "mandible", comes over
 * the mouth's floor, which hangs from that bone.
 */
function isSetting(e: CatalogEntry, part: number): boolean {
  const { key, system } = e.parts[part]!;
  if (e.subject !== undefined) {
    return !e.subject.includes(key);
  }
  return (
    e.systems?.includes("skeletal") === false &&
    (system === "bone" || system === "tooth")
  );
}

/** How much of an entry's drawing some of its parts are, 0 to 1. */
function partsShare(e: CatalogEntry, parts: readonly number[]): number {
  let share = 0;
  for (const i of parts) {
    share += isSetting(e, i) ? 0 : (e.parts[i]!.share ?? 0);
  }
  return Math.min(share, 1);
}

/**
 * What a figure of the parts a query names gains when the query is in
 * the plural, by how many kinds of them it draws, up to MANY_PARTS (a
 * spine's vertebrae, a chest's ribs): the spine, for "the vertebrae",
 * over a figure of two of them. It counts in full for a figure at least
 * half of them, and less for one less of them: the skeleton, which has
 * every carpal bone but is little of them, gains little for "carpal
 * bones".
 */
const MANY = 4;

const MANY_PARTS = 24;

/**
 * What a figure gains, at most, for how much of a condition's site it
 * draws: three quarters of it for the spine's 24 vertebrae, and half for
 * eight arteries of the brain (HALF_SITE).
 */
const SITE = 8;

const HALF_SITE = 8;

/**
 * What a figure gains for being about a condition's site: ABOUT for one
 * of nothing else, as the bile ducts' is for gallstones before the liver's
 * vessels, which draw the gallbladder among much else. And NAMED for one
 * whose name the query has, as the brain's arteries for a brain aneurysm.
 */
const ABOUT = 4;

const NAMED = 2;

/**
 * Whether a figure is named for a part of its own that is none of these:
 * the diaphragm's shows the stomach under it, and is no figure of the
 * stomach.
 */
function namedForAnother(e: CatalogEntry, parts: readonly number[]): boolean {
  const name = ownNameWords(e);
  const subject = [...e.parts.keys()].filter((i) => {
    const part = e.parts[i]!;
    const key = wordsOf(
      part.key.replace(/^(right|left)_/, "").replace(/_/g, " "),
    );
    return (
      part.share !== undefined &&
      !isSetting(e, i) &&
      key.length === name.length &&
      key.every((w, at) => whole(w, name[at]!))
    );
  });
  return subject.length > 0 && !subject.some((i) => parts.includes(i));
}

/**
 * How much of what a figure is of some of its parts are, 0 to 1: how many
 * kinds of part they are among all it draws, however large each is. None
 * of it where the figure is named for another of its parts.
 */
function aboutShare(e: CatalogEntry, parts: readonly number[]): number {
  const own = [...e.parts.keys()].filter(
    (i) => e.parts[i]!.share !== undefined && !isSetting(e, i),
  );
  if (own.length === 0 || namedForAnother(e, parts)) {
    return 0;
  }
  return Math.min(1, kindsOf(e, parts) / kindsOf(e, own));
}

/** How much of a figure's own name a query has, less for one named for a view. */
function nameShare(e: CatalogEntry, q: Query): number {
  const own = ownNameWords(e);
  const asked = own.filter((o) => q.said.some((a) => names(o, a)));
  return (asked.length / own.length) * (namedByView(e) ? ASIDE : 1);
}

/**
 * How many kinds of part some parts are. A pair is one kind drawn twice:
 * the brain's lobes from above are four, not eight.
 */
/**
 * What a species' part is, by the last word of its key in the singular:
 * a flower's "dorsalSepal" and another's "sepal" are sepals, "anthers"
 * anthers.
 */
function nounOfKey(key: string): string {
  const w = key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[ _]/)
    .at(-1)!;
  return singulars(w)[0] ?? (plural(w) ? w.slice(0, -1) : w);
}

/**
 * Of the species that draw a part, the share that draw each other part
 * within it, both by what they are (nounOfKey): of the flowers, nearly
 * every one draws a stigma, and one a lip.
 */
const SHARED: ReadonlyMap<string, ReadonlyMap<string, number>> = (() => {
  const holders = new Map<string, number>();
  const counts = new Map<string, Map<string, number>>();
  for (const parts of Object.values(SPECIES_WITHIN)) {
    const seen = new Map<string, Set<string>>();
    for (const [key, within] of Object.entries(parts)) {
      for (const c of within) {
        const of = nounOfKey(c);
        seen.set(of, (seen.get(of) ?? new Set()).add(nounOfKey(key)));
      }
    }
    for (const [of, nouns] of seen) {
      holders.set(of, (holders.get(of) ?? 0) + 1);
      const count = counts.get(of) ?? new Map<string, number>();
      for (const n of nouns) {
        count.set(n, (count.get(n) ?? 0) + 1);
      }
      counts.set(of, count);
    }
  }
  return new Map(
    [...counts].map(([of, count]) => [
      of,
      new Map([...count].map(([n, k]) => [n, k / holders.get(of)!])),
    ]),
  );
})();

/**
 * How many kinds of part a species draws of the part a query asks the
 * parts of: the part itself, and each kind drawn within it by the share
 * of the species drawing that part that draw it too (SHARED). The parts
 * flowers have in common count whole, and an orchid's lip, of one flower
 * alone, little; a part only named for a flower, as a flower spike, not
 * at all. Where nothing is drawn within the part, its kinds count.
 */
function sharedKindsOf(
  e: CatalogEntry,
  q: Query,
  parts: readonly number[],
): number {
  const within = SPECIES_WITHIN[e.name] ?? {};
  const asked = new Set(
    q.words.flatMap((g) => g.flatMap(wordsOf)).map(nounOfKey),
  );
  const kinds = new Map<string, number>();
  for (const i of parts) {
    const key = e.parts[i]!.key;
    const shares = (within[key] ?? [])
      .filter((c) => asked.has(nounOfKey(c)))
      .map((c) => SHARED.get(nounOfKey(c))?.get(nounOfKey(key)) ?? 0);
    if (shares.length > 0) {
      const kind = key.replace(/^(right|left)_/, "");
      kinds.set(kind, Math.max(kinds.get(kind) ?? 0, ...shares));
    }
  }
  return kinds.size === 0
    ? kindsOf(e, parts)
    : 1 + [...kinds.values()].reduce((a, b) => a + b, 0);
}

function kindsOf(e: CatalogEntry, parts: readonly number[]): number {
  return new Set(
    parts.map((i) => e.parts[i]!.key.replace(/^(right|left)_/, "")),
  ).size;
}

/** What a figure gains for a query in the plural (MANY). */
function manyOf(e: CatalogEntry, q: Query): number {
  // Many of what the query names as a whole: the lumbar ones of the
  // vertebrae for "lumbar vertebrae", and in "carpal bones", where the
  // plural is the system's word, the carpal ones. A word of the
  // figure's own name ("liver", for the liver's lobes) names the figure,
  // all of it when it is the plural ("lobes of the brain", for the
  // brain's lobes); and a word that names no part here says where they
  // are, not which.
  const own = wordsOf(e.name.replace(/_/g, " "));
  const sets = q.words
    .filter((g) => !g.some((alt) => BODY_SYSTEMS.has(alt)))
    .map((g) => {
      const asked = g[0]!;
      const named = !own.some((o) => names(o, asked))
        ? namedParts(e, [g], false)
        : plural(asked)
          ? [...e.parts.keys()]
          : [];
      return { plural: plural(asked), parts: new Set(named) };
    })
    .filter((set) => set.plural || set.parts.size > 0);
  const many = [...(sets[0]?.parts ?? [])].filter((i) =>
    sets.every((set) => set.parts.has(i)),
  );
  return (
    (MANY *
      Math.min(1, 2 * partsShare(e, many)) *
      Math.min(kindsOf(e, many), MANY_PARTS)) /
    MANY_PARTS
  );
}

/**
 * For a query that names only a system, "the muscular system", what a
 * figure of that system alone, and of more of the body, gains: the
 * whole body's muscles over the arm's, and the arteries over the
 * diaphragm, which has two of them.
 */
function wholeSystem(e: CatalogEntry, q: Query): number {
  const systems = e.systems ?? [];
  if (
    q.words.length === 0 ||
    systems.length === 0 ||
    (q.places?.length ?? 0) > 0
  ) {
    return 0;
  }
  const words = systems.flatMap(wordsOf);
  const only = q.words.every((group) =>
    group.some((alt) =>
      wordsOf(alt).every((a) => words.some((w) => meets(w, a))),
    ),
  );
  if (!only) {
    return 0;
  }
  return 2 / systems.length + Math.min(e.regions?.length ?? 0, 6) / 2;
}

/** Whether one of an entry's plain names is the whole of what is asked. */
function isCalled(e: CatalogEntry, q: Query): boolean {
  return e.terms.some((t) => wordsOf(t).join("_") === q.asName);
}

/**
 * Whether what is asked is a plain name of an entry with a condition's name
 * only a part of it: "stroke volume", what a heartbeat sends out, is no
 * stroke. In a question too: "What is stroke volume?".
 */
function namesOver(e: CatalogEntry, q: Query): boolean {
  const said = q.said.join("_");
  const told = (name: string) => wordsOf(name).filter((w) => !STOP.has(w));
  return (
    e.terms.some((t) => told(t).join("_") === said) &&
    CONDITION_NAMES.some((alts) =>
      alts.some((n) => {
        const words = told(n);
        return (
          words.length > 0 &&
          words.length < q.said.length &&
          words.every((w) => q.said.includes(w))
        );
      }),
    )
  );
}

/**
 * The proper names of a query an entry doesn't write as names, and the
 * words said after them (Query.proper), but for the words of conditions
 * it meets.
 */
function otherNames(
  e: CatalogEntry,
  q: Query,
  words: Record<keyof typeof WEIGHTS, string[]>,
  conditions: ReadonlySet<string>,
): {
  readonly names: ReadonlySet<string>;
  readonly which: ReadonlySet<string>;
} {
  const names = new Set<string>();
  const which = new Set<string>();
  if (q.proper === undefined) {
    return { names, which };
  }
  const all = new Set(Object.values(words).flat());
  const of = (w: string) => stems(w).some((x) => conditions.has(x));
  for (const [name, next] of q.proper) {
    if (of(name) || (all.has(name) && writesAsName(e, name))) {
      continue;
    }
    names.add(name);
    if (next !== undefined && !of(next)) {
      which.add(next);
    }
  }
  return { names, which };
}

/** How well an entry answers a query: 0 for not at all. */
export function scoreOf(e: CatalogEntry, q: Query): number {
  const cols = columns(e);
  const words = Object.fromEntries(
    Object.entries(cols).map(([k, v]) => [k, wordsOf(v)]),
  ) as Record<keyof typeof WEIGHTS, string[]>;
  let matched = 0;
  let found = 0;
  // Whether it meets a word asked besides the living thing's name.
  let metOther = false;
  // How much of `matched` is by words that don't say which (Query.vague).
  let sorted = 0;
  const conditions = conditionsMet(e, q);
  // A proper name is met only by the same name, never by a word spelled
  // as it is: "Down syndrome" is no down. The word after it is of that
  // name, and no other thing it names: the "HPA axis" is no atlas and
  // axis. A condition's name is the condition's, as it always is.
  const others = otherNames(e, q, words, conditions.words);
  const heard =
    others.names.size + others.which.size === 0
      ? q
      : {
          ...q,
          words: q.words.filter(
            (g) => !others.which.has(g[0]!) && !others.names.has(g[0]!),
          ),
        };
  // The systems asked for by name that it is no figure of. An animal is
  // filed under none, and one the query names has them all: "how whales
  // breathe".
  const animal = e.kind === "species" && speciesShare(e, heard) > 0;
  let missed = 0;
  const systems = (e.systems ?? []).flatMap(wordsOf);
  const byName = namesPart(e, q);
  // One that has a place in the body, asked for by the whole of its own
  // name, is what is asked about, wherever it is: a region it isn't in is
  // then what it acts on, as in "which spinal cord segment controls the
  // arms", and not where to look. What has no place of its own, as a
  // blood clot, is where the question puts it. And a word of a condition's
  // name is the condition's: a heart attack asks for no heart.
  const placed =
    (e.regions ?? []).length > 0 &&
    ownNameWords(e).every((o) =>
      q.said.some(
        (a) => names(o, a) && !stems(a).some((w) => conditions.words.has(w)),
      ),
    );
  const hosts = wordsOf(e.hosts ?? "");
  let hostGroups = 0;
  let germMet = false;
  const germ = hosts.length === 0 ? [] : germWords(e);
  // One named by its kind, as the plant cell of the kind "cell", is one
  // of those, and the rest of its names say whose: no answer to "plants"
  // before a plant. Asked for by one of them whole, as the cell membrane is
  // by "plasma membrane", it is what is asked for.
  const whose =
    !isCalled(e, q) &&
    words.name.includes(e.kind) &&
    !q.words.some((g) => g.some((alt) => meets(e.kind, alt)));
  for (const group of q.words) {
    if (others.names.has(group[0]!)) {
      continue;
    }
    // What a thing is made of is what it consists of, and an entry says
    // "made" of what is brought about, and where: respiration, "how ATP is
    // made and cells get energy", is no answer to what a cell is made of.
    if (q.madeOf === true && group[0] === "made") {
      continue;
    }
    const which = others.which.has(group[0]!);
    let best = 0;
    let wholly = false;
    if (stems(group[0]!).some((w) => conditions.words.has(w))) {
      best = CONDITION;
      wholly = true;
    }
    // A system's word, "bones", is met by a figure of that system, or
    // one named by it, as the eye's muscles are, filed under its senses,
    // or titled with it, as the alveolus is, "where blood takes up oxygen",
    // or one of the body's cells that does its work, as a neuron carries
    // a nerve's signals, where what an animal does is its own;
    // never by its parts' names: the back's muscles are drawn on bones,
    // and are no answer to "the bones of the back". But where the query
    // is a part's name, "hyoid bone", the word is of that name and asks
    // for no system, so a figure with the part meets it.
    if (group.some((alt) => BODY_SYSTEMS.has(alt))) {
      // A system asked for by what it does, "how we breathe", is answered
      // better by a figure that does it than by one that is only of it.
      // Before another word it says which: "a breathing tube" is a tube.
      if (
        e.kind !== "species" &&
        !(group[0]!.endsWith("ing") && group !== q.words.at(-1)) &&
        words.motions.some((w) => whole(w, group[0]!))
      ) {
        found += WEIGHTS.motions;
      }
      if (
        byName ||
        group.some((alt) =>
          wordsOf(alt).every((a) => systems.some((w) => meets(w, a))),
        ) ||
        words.name.some((w) => names(w, group[0]!)) ||
        words.title.includes(group[0]!) ||
        (e.kind !== "species" &&
          group.some((alt) => words.motions.some((w) => whole(w, alt))))
      ) {
        matched += 1;
        found += WEIGHTS.places;
        metOther = true;
      } else if (!animal && !CARRIED.has(group[0]!)) {
        missed += 1;
      }
      continue;
    }
    // A region's word, "leg", says where: an answer filed under no such
    // region, and with nothing of it in its words, is of somewhere else,
    // as one of no system asked is of another system. A close-up named
    // by the other words, as the blood clot's, doesn't take the whole
    // question when it puts that in the leg, where the leg's veins are.
    // An animal is drawn whole, and has every region; and what is asked
    // for by name is where it is (placed, above).
    const region = group.some((alt) => BODY_REGIONS.has(alt));
    // The word for its kind is its name too: an amoeba is a cell.
    if (group.some((alt) => whole(e.kind, alt))) {
      best = WEIGHTS.name;
      wholly = true;
    }
    for (const alt of group) {
      const altWords = wordsOf(alt);
      for (const [col, weight] of Object.entries(WEIGHTS) as [
        keyof typeof WEIGHTS,
        number,
      ][]) {
        // A plural is met by a figure's name only in the plural, and
        // so is its singular, an alternate. A species is named in the
        // singular and stands for its kind. An act's words are met
        // whole, each listed in its forms: "flies" are no flying bird.
        const meet =
          col === "name" && e.kind !== "species"
            ? (w: string, a: string) => names(w, a, group[0])
            : col === "motions"
              ? whole
              : meets;
        if (altWords.every((a) => words[col].some((w) => meet(w, a)))) {
          // A word met only as the start of another answers less than
          // one met whole anywhere: "carp" is the goldfish's kind, and
          // only the start of the forearm's "carpi". So does one that only
          // qualifies a part's noun.
          const met =
            altWords.every((a) =>
              words[col].some((w) => meet(w, a) && whole(w, a)),
            ) &&
            !((whose || which) && NAMED_IN.has(col)) &&
            !(col === "parts" && altWords.every((a) => onlyQualifies(e, q, a)));
          best = Math.max(best, met ? weight : weight * PREFIX_SHARE);
          wholly ||= met;
        }
      }
    }
    if (
      best === 0 &&
      group.some((alt) =>
        wordsOf(alt).every((a) => hosts.some((w) => whole(w, a))),
      )
    ) {
      hostGroups += 1;
      continue;
    }
    if (best > 0) {
      matched += wholly ? 1 : PREFIX_MATCH;
      found += best;
      if (q.vague?.includes(group[0]!) === true) {
        sorted += wholly ? 1 : PREFIX_MATCH;
      }
      metOther ||= !(q.organisms ?? []).includes(group[0]!);
      germMet ||= group.some((alt) =>
        wordsOf(alt).every((a) => germ.some((w) => whole(w, a))),
      );
    } else if (region && !animal && !placed) {
      missed += 1;
    }
  }
  // A host is none of a germ's names, and counts only where the query
  // meets the germ by what it is too (germWords): "what makes tomato
  // leaves mottled", and never "parts of a tomato" or "tomato plant". Then
  // the germ is what is asked about, as a condition is.
  const infects = hostGroups > 0 && germMet;
  if (infects) {
    matched += hostGroups;
    found += WEIGHTS.classes * hostGroups;
  }
  const regions = (e.regions ?? []).flatMap(wordsOf);
  for (const place of q.places ?? []) {
    if (regions.some((w) => meets(w, place))) {
      // More for a figure of that place than for one that has it among
      // many: the spine's, for "the back", over the skeleton's.
      matched += 1;
      found += WEIGHTS.places + WEIGHTS.places / (e.regions?.length ?? 1);
    }
  }
  const groups = q.words.length + (q.places?.length ?? 0);
  // Asked for more than a sort of thing or that it is made, and meeting
  // nothing of it but that, it is no answer, as one that meets nothing is
  // none: "does a vaccine give you the disease" asks for no heartworm,
  // though that is a disease. A condition known by its whole name is more
  // than its sort.
  const onlyVague =
    sorted === matched &&
    groups > 1 &&
    conditions.parts.length === 0 &&
    !conditions.drawn;
  if (groups > 0 && (matched === 0 || onlyVague)) {
    return 0;
  }
  let score = groups === 0 ? 0 : 20 * (matched / groups) + found / groups;
  if (infects) {
    // As much as a condition gives the figure that draws all of where it
    // is (below): the germ is all of what its host suffers from.
    score += SUBJECT * 2;
  }
  if (conditions.parts.length > 0 || conditions.drawn) {
    // What is asked about is the condition, whatever else is said of it:
    // the alveolus, for "what emphysema does to the lungs", over the
    // lungs. And the more of its site a figure draws, the better: the
    // whole spine, for scoliosis, over two of its vertebrae. A drawing
    // of the condition is all the condition's, whatever share of it the
    // site is, and draws all of that site, however few parts it names: the
    // herniated disk's, before the healthy disk's whole.
    const share = conditions.drawn
      ? 1
      : namedForAnother(e, conditions.parts)
        ? 0
        : partsShare(e, conditions.parts);
    const many = conditions.parts.length;
    score +=
      SUBJECT * (1 + share) +
      (conditions.drawn
        ? SITE
        : (SITE * Math.min(1, 2 * share) * many) / (many + HALF_SITE)) +
      ABOUT * (conditions.drawn ? 1 : aboutShare(e, conditions.parts)) +
      NAMED * nameShare(e, q);
  } else {
    // One of the kind asked for is wholly that: a cell, for "cells", as
    // much as a tissue's figure, whose parts are all cells.
    const ofKind = q.words.some((g) => g.some((alt) => whole(e.kind, alt)));
    score +=
      SUBJECT *
      (ofKind ? 1 : namedShare(e, heard, namedParts(e, heard.words, true)));
    if (q.many === true) {
      score += manyOf(e, q);
    }
  }
  // Every animal moves, and few of the body's figures do.
  if (q.moves === true && e.kind !== "species" && e.motions !== undefined) {
    score += WEIGHTS.places;
  }
  // A life asked for is met by what goes through its stages.
  if (
    q.life === true &&
    (e.motions ?? []).some(([, words]) => /\blife cycle\b/.test(words))
  ) {
    score += WEIGHTS.places;
  }
  // A figure about an animal, of something it does, that meets nothing
  // asked but the animal's name, is no answer to the animal, nor to its
  // parts, of which it draws none (below).
  const drawsNoneAsked =
    q.organism === true && e.kind !== "species" && !metOther;
  if (q.ofParts === true && !drawsNoneAsked) {
    // The figure that shows the most of them, as a plural's does. A
    // species is always drawn whole, so how many it has says nothing;
    // but of one of its parts asked for, "parts of a flower", the one
    // that draws the most within that part of what such parts share
    // shows the most of it.
    const kinds =
      e.use === undefined
        ? kindsOf(e, [...e.parts.keys()])
        : sharedKindsOf(e, q, namedParts(e, q.words, false));
    score += (MANY * Math.min(kinds, MANY_PARTS)) / MANY_PARTS;
  }
  score += wholeSystem(e, q);
  // A question of a person is asked of a person's body: a living thing
  // of another kind that it doesn't name is of something else, as a
  // figure of a system not asked for is. "Mommy's tummy" is no crayfish's
  // abdomen.
  if (
    q.person === true &&
    e.kind === "species" &&
    !animal &&
    e.terms.some((t) => t.startsWith("NCBITaxon:"))
  ) {
    missed += 1;
  }
  // And a question of an animal or a plant the library draws, and of no
  // person, is asked of that one, not of a person's body, whatever the
  // drawing of it is filed as: "skeleton of a whale" is no question of
  // the body's skeleton, nor "how does a whale's heart work" of a heart
  // beating in a child.
  if (q.organism === true && e.person === true) {
    missed += 1;
  }
  // And of that animal, or of one of its kind, by any name it goes by:
  // "how does a whale's heart work" is asked of a whale, not of a frog
  // drawn with a heart, and "how do fish breathe" of any fish.
  if (
    q.organism === true &&
    e.kind === "species" &&
    !animal &&
    e.terms.some((t) => t.startsWith("NCBITaxon:"))
  ) {
    missed += 1;
  }
  // So is one about it that meets nothing else asked: "bird" and "parts
  // of a bird" ask for a bird, and no bird's migration.
  if (drawsNoneAsked) {
    missed += 1;
  }
  if (onlyEnlarged(e, q)) {
    missed += 1;
  }
  score -= SUBJECT * missed;
  if (q.asName === e.name) {
    score += 50;
  } else if (isCalled(e, q)) {
    // The whole of what is asked is one of its plain names, and no words
    // met here and there: "T cells" are lymphocytes, and no muscle's cell
    // with its T tubules.
    score += NAMED;
  }
  if (!conditions.drawn && conditions.parts.length === 0 && namesOver(e, q)) {
    // What a drawing of the condition gains by the word it only shares.
    score += SUBJECT + SITE + ABOUT;
  }
  // A side or view that is a word of a name asks for neither: "lower back
  // pain", "left anterior descending artery".
  const asked = q.said.filter(
    (w) => w === "left" || w === "right" || VIEW_ASKED[w] !== undefined,
  );
  const named =
    asked.length > 0 &&
    (sideIsName(e, q) || asked.every((w) => conditions.words.has(w)));
  if (q.side !== undefined && !named) {
    if (e.sides?.includes(q.side) === true) {
      score += 6;
    } else if (words.title.includes(q.side) || words.parts.includes(q.side)) {
      score += 3;
    } else {
      score -= 2;
    }
  }
  // A disease's cut shows what goes wrong inside a thing, not what is
  // inside it: it answers a look inside only when it is the disease that
  // is asked about. Fatty liver's shows no healthy liver at work, nor
  // osteoarthritis's the fluid inside a healthy knee.
  const looksInside =
    e.kind !== "disease" || conditions.drawn || nameShare(e, q) === 1;
  if (named) {
    // As much as a figure seen so would gain, and the name is its own.
    score += 6 * asked.length + WEIGHTS.name;
  } else if (q.view !== undefined) {
    const views = e.views.flatMap((v) =>
      v === "left" || v === "right" ? [v, "lateral"] : [v],
    );
    // A cut seen from the asked side shows what it shows halved, so it
    // answers the view only half as well as the whole, unless the
    // query asks for a cut.
    const cut = q.view !== "section" && views.includes("section");
    if (q.view !== "section" || looksInside || !views.includes("section")) {
      score += views.includes(q.view) ? (cut ? 3 : 6) : -3;
    }
  } else if (
    q.inside === true &&
    e.views.includes("section") &&
    missed === 0 &&
    looksInside
  ) {
    // A look inside is worth something only when it is inside what is
    // asked: a drawing of something else, or of no part asked, gains
    // nothing for being cut open.
    score += 6;
  } else if (
    e.views.includes("front") &&
    e.use === undefined &&
    conditions.parts.length === 0
  ) {
    // Asked for no view, the front, as a figure is first drawn, before
    // its other views. A species is first drawn in profile, so one that
    // is drawn from the front as well gains nothing over one that is
    // not; nor does a figure of where a condition happens, which is best
    // seen from where the most of that place shows.
    score += 0.5;
  }
  // Of several of a kind that answer alike, one that people call by the
  // kind's word alone stands for it before one that is a sort of it: for
  // "cell" or "lysosome", an animal's cell before a lymphocyte.
  if (
    e.terms.some((t) => {
      const called = wordsOf(t);
      return called.length === 1 && whole(called[0]!, e.kind);
    })
  ) {
    score += 0.5;
  }
  if (e.standing === "draft") {
    score -= 1;
  }
  // Something else, by the half of it: whatever it has of "ACL tear", the
  // eye's tear glands are none of the ACL. So is a drawing of no living
  // thing's kind, a figure or a part of the body, for a group of living
  // things people are not of that it doesn't name, unless the query names
  // it too: whatever its organs, the neck is no answer to "a fish's
  // internal organs", where a fish is; but the antibiotic is to "why
  // can't antibiotics kill viruses".
  const all = Object.values(words).flat();
  const ofKind =
    e.terms.some((t) => t.startsWith("NCBITaxon:")) ||
    q.words.some((group) =>
      group.some((alt) => words.name.some((w) => whole(w, alt))),
    );
  if (
    (q.capitals ?? []).some(
      (w) =>
        !all.some((x) => whole(x, w)) &&
        !stems(w).some((x) => conditions.words.has(x)),
    ) ||
    q.words.some(
      (group) =>
        stems(group[0]!).some(
          (w) => GROUPS.has(w) && !OURS.has(w) && !ofKind,
        ) &&
        !group.some((alt) =>
          wordsOf(alt).every((a) =>
            [...all, ...hosts].some((x) => whole(x, a)),
          ),
        ),
    )
  ) {
    score /= 2;
  }
  return groups === 0 && score <= 0 ? 0 : Math.max(score, 0.001);
}

/**
 * How an entry's motions suit what is asked, between entries that answer
 * alike: 1 where one is what the query asks about, "what do stomata do",
 * or asks to see made, "how does a flower make a seed"; 0 where nothing
 * asked about moves; and -1 for one named for something else that it
 * does, as the eye that focuses is for "what is a cataract". One that
 * only can do something else as well is no worse for it, and nor is one
 * named for what it does when the query asks what a thing does: what the
 * semicircular canals do is the balance drawn in one.
 */
function suits(e: CatalogEntry, q: Query): number {
  const motions = e.motions ?? [];
  if (motions.length === 0) {
    return 0;
  }
  const acts = motions.flatMap(([how, words]) => [
    how.split(" ")[0]!,
    ...wordsOf(words),
  ]);
  return q.words.some((group) =>
    group.some((alt) => acts.some((act) => whole(act, alt))),
  ) ||
    (q.making === true && acts.includes("forming"))
    ? 1
    : q.doing !== true &&
        wordsOf(e.name.replace(/_/g, " ")).some((w) =>
          acts.some((act) => whole(act, w)),
        )
      ? -1
      : 0;
}

/**
 * How many of the words asked an entry's title says, between entries that
 * answer alike: for "how does oxygen get into cells", the cell membrane
 * before the pump drawn in one.
 */
function titled(e: CatalogEntry, q: Query): number {
  const title = wordsOf(e.title);
  return q.words.filter((group) =>
    group.some((alt) => title.some((word) => whole(word, alt))),
  ).length;
}

/**
 * The longest run of a query's words that an entry says together, in
 * their order, in one of its names or what it says of one part, between
 * entries that answer alike: "white blood cells" is what the lymphocyte
 * says it is, and the red blood cell says "blood" and "cell" apart. Of
 * runs alike, one in a column that says more of what the entry is comes
 * first, a title before a part; and then one that is the whole of what it
 * is said in, so a word alone counts where it is all of a name: the red
 * blood cell's part named "hemoglobin" is the thing asked for, and a
 * transfusion's "hemoglobin, spilled" is a state of it. It is a phrase
 * met, and no measure of how much else an entry says.
 */
function runOf(e: CatalogEntry, q: Query): number {
  const cols = columns(e);
  const said: (readonly [number, string])[] = [
    [WEIGHTS.name, cols.name],
    [WEIGHTS.title, cols.title],
    ...e.parts.map((p) => [WEIGHTS.parts, nameAndClause(p.name)[0]] as const),
    ...(["places", "classes", "motions"] as const).flatMap((col) =>
      cols[col].split(" · ").map((text) => [WEIGHTS[col], text] as const),
    ),
    ...e.terms.map((t) => [WEIGHTS.terms, t] as const),
  ];
  const meet = (w: string, group: readonly string[]) =>
    group.some((alt) => {
      const asked = wordsOf(alt);
      return asked.length === 1 && whole(w, asked[0]!);
    });
  let best = 0;
  for (const [weight, text] of said) {
    const words = wordsOf(text).filter((w) => !STOP.has(w));
    for (let i = 0; i < words.length; i += 1) {
      for (let g = 0; g < q.words.length; g += 1) {
        let n = 0;
        while (
          i + n < words.length &&
          g + n < q.words.length &&
          meet(words[i + n]!, q.words[g + n]!)
        ) {
          n += 1;
        }
        const all = n === words.length;
        if (n > 1 || (n === 1 && all)) {
          best = Math.max(best, n + weight / 100 + (all ? 0.001 : 0));
        }
      }
    }
  }
  return best;
}

/**
 * How much an entry says of what is asked, whatever else it says, between
 * entries that answer alike: for each word asked, how many of the
 * entry's words meet it, each column's counted by its weight and the first
 * for most. The full-text index's own weight (bm25) divides that by
 * the entry's length, and so puts a drawing lower for every other thing
 * it can show.
 */
function saysOf(e: CatalogEntry, q: Query): number {
  const said = Object.entries(columns(e)).map(
    ([col, text]) =>
      [WEIGHTS[col as keyof typeof WEIGHTS], wordsOf(text)] as const,
  );
  const of = (alt: string) => {
    const asked = wordsOf(alt);
    return said.reduce((sum, [weight, words]) => {
      const n =
        words.filter((w) => asked.some((a) => meets(w, a))).length /
        asked.length;
      return sum + (weight * n) / (n + 1);
    }, 0);
  };
  return q.words.reduce((sum, group) => sum + Math.max(0, ...group.map(of)), 0);
}

/**
 * The candidates for a query, best first: all the full-text index finds,
 * in the order `scoreOf` gives them, then by how their motions suit it
 * (`suits`), then by the longest phrase of it they say (`runOf`), then by
 * how much of it their title says (`titled`), then by how much they say
 * of it (`saysOf`), then by name; a drawing of how living things are
 * related before those of the things, where that is asked
 * (`kinshipAsked`); and one whose title asks the question before all
 * (`titledAsked`). None of these falls for what else an
 * entry says, so a drawing that gains a state is found as before by every
 * question that doesn't ask for it.
 */
export async function searchCatalog(
  db: CatalogDb,
  text: string,
  options: SearchOptions = {},
): Promise<Candidate[]> {
  const q = parseQuery(text);
  const words = ftsMatch(q);
  if (words === null) {
    return [];
  }
  // A drawing of how living things are related may share no word with a
  // question of it, "the closest relative of the hippo", so it is found by
  // what it is filed as.
  const match = speaksOfKin(q)
    ? `${words} OR ${quoted(termWord(PHYLOGENY))}`
    : words;
  const rows = await db.all(
    `SELECT a.entry AS entry, bm25(CatalogSearch, 10, 6, 4, 3, 2) AS weight FROM CatalogSearch JOIN CatalogAsset a ON a.rowid = CatalogSearch.rowid WHERE CatalogSearch MATCH ? AND a.standing != 'retired'${options.family === undefined ? "" : " AND a.family = ?"} ORDER BY weight LIMIT ${CANDIDATES}`,
    options.family === undefined ? [match] : [match, options.family],
  );
  const limit = Math.min(options.limit ?? ASSETS_LIMIT, ASSETS_MAX);
  const entries = rows.map((r) => JSON.parse(String(r.entry)) as CatalogEntry);
  const organisms = organismsNamed(q, entries);
  const kin = kinshipAsked(text, q, entries);
  const asked = {
    ...q,
    vague: [
      ...sortsNamed(q, entries),
      ...q.words.flatMap(([w]) => (w !== undefined && MADE.has(w) ? [w] : [])),
    ],
    ...(organisms.length > 0 ? { organism: true, organisms } : {}),
  };
  const sorted = entries
    .map((e) => ({
      e,
      run: runOf(e, q),
      says: saysOf(e, q),
      score: scoreOf(e, asked),
    }))
    .filter((c) => c.score > 0 || kin.has(c.e.name))
    .sort(
      (a, b) =>
        b.score - a.score ||
        suits(b.e, q) - suits(a.e, q) ||
        b.run - a.run ||
        titled(b.e, q) - titled(a.e, q) ||
        b.says - a.says ||
        (a.e.name < b.e.name ? -1 : a.e.name > b.e.name ? 1 : 0),
    );
  return firstOf(
    firstOf(
      firstOf(speciesFirst(eachAsked(sorted, q), q, organisms), kin),
      treatmentsAsked(text, entries),
    ),
    titledAsked(text, entries),
  )
    .slice(0, limit)
    .map(({ e, score }) => ({ ...e, score: Math.round(score * 100) / 100 }));
}

/** The words a question asks by: "what", "how", "why" and the rest. */
const ASKING: ReadonlySet<string> = new Set([
  "how",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
]);

/**
 * The words a question puts in that a title asking the same leaves out,
 * "do", "does" and "did", and the articles: "what does the placenta do"
 * is what "What the placenta does" asks.
 */
const ASKED_ALIKE: ReadonlySet<string> = new Set([
  "a",
  "an",
  "did",
  "do",
  "does",
  "the",
]);

/**
 * What one asking says of the one who asks, and what a title says of the
 * same person, its reader: "where does my food go after I eat it" is what
 * "Where your food goes after you eat it" asks.
 */
const ASKER_AS_READER: ReadonlyMap<string, string> = new Map([
  ["i", "you"],
  ["me", "you"],
  ["my", "your"],
  ["mine", "yours"],
  ["myself", "yourself"],
]);

/** A text's words but those a question and a title asking it differ by. */
function askedWords(text: string): string[] {
  return wordsOf(text)
    .filter((w) => !ASKED_ALIKE.has(w))
    .map((w) => ASKER_AS_READER.get(w) ?? w);
}

/**
 * The entries whose title asks the question: its first clause, up to a
 * colon or a comma, begins with a word that asks, and says the same words
 * as the question, in any order and but for a plural's or a verb's "s",
 * once "do", "does", "did" and the articles are left out of both, and
 * the asker's "I" and "my" read as the reader's "you" and "your". A
 * verb's "s" may be an "es", as in "goes". "How
 * does taste work?" is what "How taste works" asks, and "what is an
 * allergy" what "What an allergy is" asks. A drawing whose title is the
 * question is its answer, however much more another says of its words.
 */
function titledAsked(
  text: string,
  entries: readonly CatalogEntry[],
): ReadonlySet<string> {
  const asked = askedWords(text);
  if (!ASKING.has(asked[0] ?? "")) {
    return new Set();
  }
  // A verb's "s" is "es" after an o: "goes" is "go".
  const alike = (x: string, y: string) =>
    whole(x, y) || `${x}es` === y || `${y}es` === x;
  const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length &&
    a.every((x) => b.some((y) => alike(x, y))) &&
    b.every((y) => a.some((x) => alike(x, y)));
  return new Set(
    entries
      .filter((e) => {
        const title = askedWords(e.title.split(/[:,;]/)[0]!);
        return ASKING.has(title[0] ?? "") && same(title, asked);
      })
      .map((e) => e.name),
  );
}

/** The answers named first, each in its order among its own. */
function firstOf<C extends { e: CatalogEntry }>(
  sorted: readonly C[],
  named: ReadonlySet<string>,
): C[] {
  return [
    ...sorted.filter((c) => named.has(c.e.name)),
    ...sorted.filter((c) => !named.has(c.e.name)),
  ];
}

/** What a question says brings one thing about by another. */
const CAUSING: ReadonlySet<string> = new Set([
  "cause",
  "caused",
  "causes",
  "causing",
]);

/** "Treat" in any form: "treated with antibiotics". */
const TREATING = /^treat(s|ed|ing|ments?)?$/;

/**
 * The treatments a question names with the condition they are for:
 * "pneumonia vaccine", "antibiotics for pneumonia", "how do antibiotics
 * treat pneumonia". A condition is found where it happens, which answers a
 * question about the condition. Here the treatment is what is asked, and
 * the condition only says what for.
 *
 * A treatment is an entry of the kind "medicine", named by a name no other
 * medicine goes by, said whole: "side effects" is said of two, and names
 * neither. So one that isn't drawn, a hip replacement or a statin, names
 * none. It is for the condition where it is said right after it or
 * anywhere before it, or where the question says "treat". It is not where
 * one is said to cause the other, "can antibiotics cause hives", or the
 * condition comes first and the treatment some way after, "hepatitis from
 * a blood transfusion". And "where" asks for the place.
 */
function treatmentsAsked(
  text: string,
  entries: readonly CatalogEntry[],
): ReadonlySet<string> {
  const said = wordsOf(text);
  const medicines = entries.filter((e) => e.kind === "medicine");
  if (medicines.length === 0 || said.includes("where")) {
    return new Set();
  }
  // Where a name is said, its words together and whole: [from, to).
  const spans = (name: string): (readonly [number, number])[] => {
    const words = wordsOf(name);
    return said.flatMap((_, i) =>
      words.length > 0 &&
      words.every((w, k) => i + k < said.length && whole(said[i + k]!, w))
        ? [[i, i + words.length] as const]
        : [],
    );
  };
  const conditions = [
    ...CONDITION_NAMES.flat(),
    ...entries.filter((e) => e.kind === "disease").flatMap((e) => e.terms),
  ].flatMap(spans);
  const treats = said.some((w) => TREATING.test(w));
  const isFor = ([from, to]: readonly [number, number]) =>
    conditions.some(
      ([start, end]) =>
        end === from ||
        (to <= start && !said.slice(to, start).some((w) => CAUSING.has(w))) ||
        (end < from && treats),
    );
  return new Set(
    medicines
      .filter((e) =>
        e.terms.some(
          (t) =>
            !medicines.some((o) => o !== e && o.terms.includes(t)) &&
            spans(t).some(isFor),
        ),
      )
      .map((e) => e.name),
  );
}

/** What a drawing of how living things are related is filed as: phylogeny. */
const PHYLOGENY = "MESH:D010802";

/** The words a question asks by who is kin to whom. */
const KIN: ReadonlySet<string> = new Set(["related", "relative", "relatives"]);

/**
 * What a question of kin says besides the living things it names: how
 * near they are, and that they are alive.
 */
const KIN_ASIDE: ReadonlySet<string> = new Set([
  ...KIN,
  "close",
  "closely",
  "closer",
  "closest",
  "distant",
  "distantly",
  "evolutionary",
  "family",
  "living",
  "near",
  "nearest",
  "same",
]);

/** Whether a query has the words that ask who is kin to whom: "related", or "the same family". */
function speaksOfKin(q: Query): boolean {
  return (
    q.said.some((w) => KIN.has(w)) ||
    (q.said.includes("same") && q.said.includes("family"))
  );
}

/** How a question begins that asks whether one thing is another: "are birds dinosaurs". */
const IS_ONE = /^\s*(?:are|is)\s/i;

/**
 * The drawings of how living things are related that a question of it
 * asks for, by what they are filed as (PHYLOGENY).
 *
 * A species' own drawing answers what is asked of that kind. Who its
 * relatives are is no part of it, and none of its drawing shows it: "what
 * are whales related to" asks for the tree they are on, and the whales come
 * after. So it is where a question has the words of kin (`speaksOfKin`), names a
 * kind of living thing, and says nothing else, since "are fleas related to
 * plague" asks of a disease. A virus is on no tree of living things.
 *
 * "Are birds dinosaurs" asks it too, whether one group is among another,
 * and no drawing of a kind is of either. Of a thing that is drawn, "is a
 * mushroom a plant" asks its own drawing. So do two groups that no tree
 * speaks of: a spider's eight legs answer "is a spider an insect". So it is
 * for the tree only where both are groups (GROUPS), and it says the two
 * together, of one part.
 */
function kinshipAsked(
  text: string,
  q: Query,
  entries: readonly CatalogEntry[],
): ReadonlySet<string> {
  const ofKin = speaksOfKin(q);
  if (!ofKin && !IS_ONE.test(text)) {
    return new Set();
  }
  const trees = entries.filter((e) => e.terms.includes(PHYLOGENY));
  const asked = q.words
    .map((group) => group[0] ?? "")
    .filter((w) => !ofKin || !KIN_ASIDE.has(w));
  if (
    trees.length === 0 ||
    asked.length === 0 ||
    asked.some((a) => stems(a).includes("virus"))
  ) {
    return new Set();
  }
  const isGroup = (a: string) => stems(a).some((w) => GROUPS.has(w));
  if (!ofKin) {
    return new Set(
      trees
        .filter(
          (e) =>
            asked.length > 1 &&
            asked.every(isGroup) &&
            e.parts.some((p) => {
              const said = wordsOf(p.name);
              return asked.every((a) => said.some((w) => whole(w, a)));
            }),
        )
        .map((e) => e.name),
    );
  }
  const species = entries.filter((e) => namedBy(e, q, asked).length > 0);
  const kinds = asked.filter(
    (a) => isGroup(a) || species.some((e) => namedBy(e, q, [a]).length > 0),
  );
  // "Killer whale" names one kind: a word may be of a name one goes by.
  const said = (a: string) =>
    kinds.includes(a) ||
    HUMAN.has(a) ||
    species.some((e) =>
      [e.title, ...e.terms].some((t) => wordsOf(t).some((w) => whole(w, a))),
    );
  return new Set(
    kinds.length > 0 && asked.every(said) ? trees.map((e) => e.name) : [],
  );
}

/**
 * A query that is only a living thing's name, "dog" or "mosquitos", asks
 * for the living thing: the species of that name come before any figure
 * that only holds it, as the heartworm's cycle holds a dog and a
 * mosquito. Each keeps its order among its own.
 */
function speciesFirst<C extends { e: CatalogEntry }>(
  sorted: readonly C[],
  q: Query,
  organisms: readonly string[],
): C[] {
  const asked = q.words.map((group) => group[0] ?? "");
  if (asked.length === 0 || !asked.every((a) => organisms.includes(a))) {
    return [...sorted];
  }
  const named = sorted.filter((c) => namedBy(c.e, q, asked).length > 0);
  return [...named, ...sorted.filter((c) => !named.includes(c))];
}

/**
 * The words that name a person of any kind, besides those of the one
 * asking (PERSON): "how is a whale's flipper like a human arm" asks of
 * the arm as well as the flipper.
 */
const HUMAN: ReadonlySet<string> = new Set([
  "human",
  "humans",
  "person",
  "people",
]);

/**
 * Whether a query names a living thing one of these draws, and no
 * person: then it is asked of that one (`scoreOf`). It is named by what
 * it is, the last word of its title, or by a kind it is of: "whale" names
 * the sperm whale, and "snakes" the cobra. Another name it goes by, a
 * rose's "hip" or a woodpecker's "major", names none here. A group a
 * person is of (OURS) names a person too: "how a mammal's heart pumps".
 *
 * Nor does a word name one that is the whole name of something else drawn,
 * and only part of its own: "how do stars die" asks of the stars, and not
 * of the ochre star. It does where the question says more of its name:
 * "sea star", "how brittle stars move".
 */
function organismsNamed(q: Query, entries: readonly CatalogEntry[]): string[] {
  const asked = q.words.map((group) => group[0] ?? "");
  if (
    q.person === true ||
    q.said.some((w) => HUMAN.has(w)) ||
    asked.some((a) => stems(a).some((w) => OURS.has(w)))
  ) {
    return [];
  }
  const taken = asked.filter((a) =>
    entries.some((e) => {
      const name = wordsOf(e.name.replace(/_/g, " "));
      return e.kind !== "species" && name.length === 1 && whole(name[0]!, a);
    }),
  );
  const saysMore = (e: CatalogEntry, a: string): boolean =>
    [e.title, ...e.terms].some((t) => {
      const words = wordsOf(t);
      return (
        (words.length === 1 && whole(words[0]!, a)) ||
        asked.some((b) => b !== a && words.some((w) => whole(w, b)))
      );
    });
  const named = new Set<string>();
  for (const e of entries) {
    for (const a of namedBy(e, q, asked)) {
      if (!taken.includes(a) || saysMore(e, a)) {
        named.add(a);
      }
    }
  }
  return [...named];
}

/** The words asked that name a species entry, by what it is or a kind it is of; none for any other entry. */
function namedBy(
  e: CatalogEntry,
  q: Query,
  asked: readonly string[],
): string[] {
  if (
    e.kind !== "species" ||
    !e.terms.some((t) => t.startsWith("NCBITaxon:"))
  ) {
    return [];
  }
  const what = wordsOf(e.title.replace(/\(.*?\)/g, "")).slice(-1);
  const kinds = wordsOf(e.kinds ?? "").filter(
    (w) => !WAYS_SAID.has(w) && !onlySaysWhich(q, w),
  );
  return asked.filter((a) => [...what, ...kinds].some((w) => whole(w, a)));
}

/**
 * The other forms of "make" and "makes", which a query's words leave out
 * since they say nothing of which thing is meant (STOP). No form of it says
 * more: "how is honey made" and "how do bees make honey" both ask for the
 * honey. But these are kept and counted, as they tell apart two entries
 * that have the thing: "how is ATP made" asks for the respiration that
 * makes it, before ATP. Alone they are no answer (Query.vague).
 */
const MADE: ReadonlySet<string> = new Set(["made", "making"]);

/**
 * How many conditions' names a word must end to say only what sort of
 * thing they are. Of the words that are no condition's whole name,
 * "cancer" ends 24 of the names known, "disease" 17 and "syndrome" 10,
 * and the next, "fracture", 7: a fracture, an ulcer or a hernia says what
 * is wrong, wherever it is, where a disease or a syndrome says only that
 * something is. This is the middle of that gap.
 */
const SORT_NAMES = 9;

/** The words that end so many conditions' names, and are none's whole name. */
const SORTS: ReadonlySet<string> = (() => {
  const ends = new Map<string, number>();
  const alone = new Set<string>();
  for (const names of CONDITION_NAMES) {
    const last = new Set<string>();
    for (const words of names.map(wordsOf)) {
      for (const w of stems(words.at(-1) ?? "")) {
        last.add(w);
        if (words.length === 1) {
          alone.add(w);
        }
      }
    }
    for (const w of last) {
      ends.set(w, (ends.get(w) ?? 0) + 1);
    }
  }
  return new Set(
    [...ends].flatMap(([w, n]) =>
      n >= SORT_NAMES && !alone.has(w) ? [w] : [],
    ),
  );
})();

/**
 * The words asked that say what sort of thing is meant and not which one:
 * those that end many conditions' names (SORTS), but one that something
 * drawn is called. "Crohn's disease" and "celiac disease" are diseases,
 * and nothing is called "disease"; "cancer" ends as many, but a drawing
 * is called that, so asked for it means that. In the plural the word asks
 * for several of the sort, "infectious diseases", so there the sort is the
 * answer; by the word itself, as another plural says nothing of it: "how
 * do antibiotics treat a disease". SORTS is worked out once, in the
 * singular, and the drawings' names are read only for a word in it, so a search
 * that asks no such word pays nothing.
 */
function sortsNamed(q: Query, entries: readonly CatalogEntry[]): string[] {
  return q.words
    .map((group) => group[0] ?? "")
    .filter(
      (asked) =>
        SORTS.has(asked) &&
        !entries.some((e) =>
          e.terms.some((t) => {
            const words = wordsOf(t);
            return words.length === 1 && whole(words[0]!, asked);
          }),
        ),
    );
}

/**
 * Answers that score alike in the order that shows each thing asked for
 * before more of one: of those, one that meets a word asked that none
 * before it meets comes next. "Monocot and dicot leaves" scores a tulip
 * and a pea alike, the one for "monocot" and the other for "dicot", and
 * a person asking for both wants to see both. Where they all meet the
 * same words, the order is as it was.
 */
function eachAsked<C extends { e: CatalogEntry; score: number }>(
  sorted: readonly C[],
  q: Query,
): C[] {
  const metBy = (e: CatalogEntry): Set<number> => {
    const words = Object.values(columns(e)).flatMap(wordsOf);
    return new Set(
      q.words.flatMap((group, g) =>
        group.some((alt) =>
          wordsOf(alt).every((a) => words.some((w) => meets(w, a))),
        )
          ? [g]
          : [],
      ),
    );
  };
  const out: C[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j < sorted.length && sorted[j]!.score === sorted[i]!.score) {
      j += 1;
    }
    const left = sorted.slice(i, j).map((c) => ({ c, met: metBy(c.e) }));
    const seen = new Set<number>();
    while (left.length > 0) {
      const at = Math.max(
        0,
        left.findIndex(({ met }) => [...met].some((g) => !seen.has(g))),
      );
      const { c, met } = left.splice(at, 1)[0]!;
      out.push(c);
      for (const g of met) {
        seen.add(g);
      }
    }
    i = j;
  }
  return out;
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

/**
 * How an entry is drawn: its family's form, or for a species, the
 * component its entry names, with the prop a species is named by.
 */
function formOfEntry(
  e: CatalogEntry,
): { readonly use: string; readonly prop: string } | undefined {
  return e.use !== undefined
    ? { use: e.use, prop: SPECIES_PROP }
    : FAMILY_FORMS[e.family];
}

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
  const page = c.use === undefined ? undefined : guidePageFor(c.use);
  const does = [...new Set((c.motions ?? []).map(([name]) => name))];
  return [
    `"${c.name}": ${c.title}${c.use === undefined ? "" : ` · drawn by ${c.use}${page === undefined ? "" : ` (guide: ${page})`}`}`,
    `   views: ${c.views.join(", ")}${c.sides === undefined ? "" : ` · sides: ${c.sides.join(", ")} ("side": "left" draws the left)`}${c.standing === "draft" ? " · a draft, not yet checked" : ""}`,
    `   parts: ${parts}${more > 0 ? `, and ${more} more (search its name for all)` : ""}`,
    ...(c.lacks === undefined ? [] : [`   not drawn: ${c.lacks.join("; ")}`]),
    ...(c.laid === undefined
      ? []
      : [
          `   laid by landmark, not modeled from a body (say so where it matters): ${c.laid.join(", ")}`,
        ]),
    ...(c.notes === undefined ? [] : [`   to say: ${c.notes.join(". ")}.`]),
    ...(does.length === 0 ? [] : [`   motions: ${does.join(", ")}`]),
  ].join("\n");
}

/** What scene_library answers a search with. */
export function searchAnswer(
  query: string,
  found: readonly Candidate[],
): string {
  if (found.length === 0) {
    return `No asset answers "${query}": nothing in the library is drawn under those words. Search with other words: the part or organ ("femur", "heart") or what it is a kind of ("carpal bones"), and a region ("leg", "chest"), a system ("bones"), a side ("left") or a view ("side view", "inside"); an animal by its name ("dog") or its kind ("birds of prey"). An animal with no species here can be composed from the nearest body's parts: scene_guide {"topic": "figures"} says what each component draws. What the library doesn't have, draw from the components: scene_guide with no topic lists them.`;
  }
  const first = found[0]!;
  const form = formOfEntry(first);
  const how =
    form === undefined
      ? ""
      : ` Draw one by its name, {"use": "${form.use}", "props": {"${form.prop}": "${first.name}"}}${new Set(found.map((c) => formOfEntry(c)?.use)).size > 1 ? ", each with the component its line names" : ""}, and point at a part as "node.part".`;
  const exact = parseQuery(query).asName === first.name;
  return [
    `Assets for "${query}", best first.${how}`,
    ...found.map((c, i) => `${i + 1}. ${candidateText(c, exact && i === 0)}`),
  ].join("\n");
}
