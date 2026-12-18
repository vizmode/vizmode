/**
 * BodyParts3D as its archive holds it, read from --data for the figures'
 * generators (skeleton.ts, body.ts): its lists, its meshes' headers, and
 * its concepts' names in FMA, whose ids they carry.
 *
 * bp3d-lists/ holds the is-a and part-of element lists (each concept
 * with every mesh it has) and the two inclusion lists (each concept's
 * children, and its wholes), from
 * https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html.
 */

import fs from "node:fs";
import path from "node:path";

export type Side = "right" | "left";

// ----- Its lists ------------------------------------------------------------------

/** BodyParts3D's lists, as read from bp3d-lists/. */
export interface Lists {
  /** Each concept's name, by its FMA id. */
  readonly name: ReadonlyMap<string, string>;
  /** Each concept's FMA id, by its name. */
  readonly id: ReadonlyMap<string, string>;
  /** Each concept's is-a children, by FMA id. */
  readonly kids: ReadonlyMap<string, readonly string[]>;
  /** Each concept's part-of parents, by FMA id. */
  readonly wholes: ReadonlyMap<string, readonly string[]>;
  /** Each concept's meshes, by FMA id: is-a, then part-of. */
  readonly isa: ReadonlyMap<string, ReadonlySet<string>>;
  readonly partof: ReadonlyMap<string, ReadonlySet<string>>;
}

export function readLists(data: string): Lists {
  const rows = (file: string) =>
    fs
      .readFileSync(path.join(data, "bp3d-lists", file), "utf8")
      .trim()
      .split("\n")
      .slice(1)
      .map((l) => l.split("\t"));
  const name = new Map<string, string>();
  const id = new Map<string, string>();
  const named = (fma: string, n: string) => {
    name.set(fma, n);
    id.set(n, fma);
  };
  const elements = (file: string) => {
    const out = new Map<string, Set<string>>();
    for (const [fma, n, el] of rows(file) as [string, string, string][]) {
      named(fma, n);
      const set = out.get(fma) ?? new Set();
      set.add(el);
      out.set(fma, set);
    }
    return out;
  };
  const isa = elements("isa_element_parts.txt");
  const partof = elements("partof_element_parts.txt");
  const kids = new Map<string, string[]>();
  for (const [p, pn, c, cn] of rows("isa_inclusion_relation_list.txt") as [
    string,
    string,
    string,
    string,
  ][]) {
    named(p, pn);
    named(c, cn);
    kids.set(p, [...(kids.get(p) ?? []), c]);
  }
  const wholes = new Map<string, string[]>();
  for (const [p, pn, c, cn] of rows("partof_inclusion_relation_list.txt") as [
    string,
    string,
    string,
    string,
  ][]) {
    named(p, pn);
    named(c, cn);
    wholes.set(c, [...(wholes.get(c) ?? []), p]);
  }
  return { name, id, kids, wholes, isa, partof };
}

/** A concept's FMA id by its term, or a thrown error naming it. */
export function idOf(lists: Lists, term: string): string {
  const fma = lists.id.get(term);
  if (fma === undefined) {
    throw new Error(`BodyParts3D's lists name no "${term}"`);
  }
  return fma;
}

/** Every mesh beneath a concept: its part-of meshes and its is-a ones. */
export function meshesOf(lists: Lists, term: string): ReadonlySet<string> {
  const fma = idOf(lists, term);
  return new Set([
    ...(lists.partof.get(fma) ?? []),
    ...(lists.isa.get(fma) ?? []),
  ]);
}

// ----- Its terms ------------------------------------------------------------------

export const ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
];

export const capital = (s: string): string =>
  s === "" ? s : s[0]!.toUpperCase() + s.slice(1);

/** A term as a key: "hip bone" is hip_bone. */
export const snake = (s: string): string =>
  s.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/**
 * The body's side a term names, and the term without it: its first
 * word ("right femoral artery"), or the paired thing it is part of
 * ("lateral branch of right superior cerebellar artery"). A side that
 * names a part of one organ, the heart's left coronary artery or the
 * liver's right lobe, is part of the name, not the body's side: the
 * left coronary artery's branches reach the heart's right side.
 */
export function sided(term: string): { side: Side | null; kind: string } {
  const organ =
    /^(coronary|conus|marginal|atri|ventric|(anterior|posterior) cusp|hepatic|portal|lobe|posterior interventricular|anterior interventricular|segmental hepatic|superior segmental vein|lingular|gastr(?!ocnemius))/;
  const first = /^(right|left) (.*)$/.exec(term);
  if (first !== null && !organ.test(first[2]!)) {
    return { side: first[1] as Side, kind: first[2]! };
  }
  const of = /\bof (right|left) /.exec(term);
  if (of !== null && !organ.test(term.slice(of.index + of[0].length))) {
    return { side: of[1] as Side, kind: term.replace(`${of[1]} `, "") };
  }
  return { side: null, kind: term };
}

// ----- Its meshes -----------------------------------------------------------------

/** A box round meshes, [low, high], in BodyParts3D's millimeters. */
export type Box = [number[], number[]];

const fileOf = (data: string, el: string) =>
  path.join(data, "bp3d-isa", "isa_BP3D_4.0_obj_99", `${el}.obj`);

const headers = new Map<string, { name: string; box: Box }>();

/**
 * A mesh's header: its English name, empty in some, and its box, which
 * BodyParts3D writes in each file.
 */
export function headerOf(
  data: string,
  el: string,
): { readonly name: string; readonly box: Box } {
  const file = fileOf(data, el);
  const had = headers.get(file);
  if (had !== undefined) {
    return had;
  }
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(1024);
  fs.readSync(fd, head, 0, 1024, 0);
  fs.closeSync(fd);
  const text = head.toString();
  const m = /^# Bounds\(mm\): \(([^)]+)\)-\(([^)]+)\)/m.exec(text);
  if (m === null) {
    throw new Error(`${el} has no bounds in its header`);
  }
  const header = {
    name: /^# English name :(.*)$/m.exec(text)?.[1]?.trim() ?? "",
    box: [m[1]!.split(",").map(Number), m[2]!.split(",").map(Number)] as Box,
  };
  headers.set(file, header);
  return header;
}

/** A mesh's vertices and triangles, from its OBJ file. */
export function meshOf(
  data: string,
  el: string,
): { readonly v: number[][]; readonly t: number[][][] } {
  const lines = fs.readFileSync(fileOf(data, el), "utf8").split("\n");
  const v = lines
    .filter((l) => l.startsWith("v "))
    .map((l) => l.trim().split(/\s+/).slice(1).map(Number));
  const t = lines
    .filter((l) => l.startsWith("f "))
    .flatMap((l) => {
      const f = l
        .trim()
        .split(/\s+/)
        .slice(1)
        .map((x) => Number(x.split("/")[0]) - 1);
      return f
        .slice(1, -1)
        .map((_, k) => [v[f[0]!]!, v[f[k + 1]!]!, v[f[k + 2]!]!]);
    });
  return { v, t };
}

// ----- Its concepts in FMA --------------------------------------------------------

/** A cache in --data, its entries by name; empty where there is none yet. */
function kept(file: string): Map<string, string | null> {
  return new Map(
    fs.existsSync(file)
      ? Object.entries(
          JSON.parse(fs.readFileSync(file, "utf8")) as Record<
            string,
            string | null
          >,
        )
      : [],
  );
}

function keep(file: string, entries: Iterable<[string, string | null]>): void {
  fs.writeFileSync(
    file,
    `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`,
  );
}

/**
 * What the EBI's Ontology Lookup Service answers, or a thrown error: a
 * lookup that fails says nothing of FMA, so it is never kept as "none",
 * and the check that asked fails, saying so. A 404 with the service's
 * own word is an answer, null: it has no such thing.
 */
async function ols(
  what: string,
  query: string,
  ask: typeof fetch,
): Promise<unknown> {
  const failed = (why: string) =>
    new Error(
      `${what} could not be looked up in FMA (EBI's OLS: ${why}), which says nothing of whether FMA has it; run this again`,
    );
  let res: Response;
  let body: unknown;
  try {
    res = await ask(`https://www.ebi.ac.uk/ols4/api/${query}`);
    body = await res.json();
  } catch (err) {
    throw failed(err instanceof Error ? err.message : String(err));
  }
  if (
    res.status === 404 &&
    (body as { status?: number } | null)?.status === 404
  ) {
    return null;
  }
  if (!res.ok) {
    throw failed(`status ${res.status}`);
  }
  return body;
}

/**
 * Looks up each name a cache in --data lacks and keeps what it finds,
 * what came before a failed lookup included.
 */
async function lookedUp(
  file: string,
  names: readonly string[],
  look: (name: string) => Promise<string | null>,
): Promise<Map<string, string | null>> {
  const had = kept(file);
  const missing = [...new Set(names)].filter((n) => !had.has(n));
  try {
    for (const name of missing) {
      had.set(name, await look(name));
    }
  } finally {
    if (missing.length > 0) {
      keep(
        file,
        [...had].sort(([a], [b]) => a.localeCompare(b)),
      );
    }
  }
  return had;
}

/**
 * Each concept's label in FMA itself, by id, from the EBI's Ontology
 * Lookup Service, kept in --data's fma-labels.json so a check asks once;
 * null for an id FMA doesn't have.
 */
export function fmaLabels(
  data: string,
  ids: readonly string[],
  ask: typeof fetch = fetch,
): Promise<Map<string, string | null>> {
  return lookedUp(path.join(data, "fma-labels.json"), ids, async (id) => {
    const iri = `http://purl.org/sig/ont/fma/${id.toLowerCase()}`;
    const body = (await ols(
      id,
      `ontologies/fma/terms?iri=${encodeURIComponent(iri)}`,
      ask,
    )) as { _embedded?: { terms?: { label: string }[] } } | null;
    if (body === null) {
      return null;
    }
    const label = body._embedded?.terms?.[0]?.label;
    if (label === undefined) {
      throw new Error(`EBI's OLS answered ${id} with no term and no error`);
    }
    return label;
  });
}

/**
 * Each label's FMA concept, by its exact label in FMA (EBI's OLS), kept
 * in --data's fma-search.json so a figure asks once; null for a label
 * FMA doesn't have.
 */
export function fmaByLabel(
  data: string,
  labels: readonly string[],
  ask: typeof fetch = fetch,
): Promise<Map<string, string | null>> {
  return lookedUp(path.join(data, "fma-search.json"), labels, async (label) => {
    const body = (await ols(
      `"${label}"`,
      `search?q=${encodeURIComponent(label)}&ontology=fma&exact=true&fieldList=label,obo_id`,
      ask,
    )) as {
      response?: { docs?: { label: string; obo_id: string }[] };
    } | null;
    const docs = body?.response?.docs;
    if (docs === undefined) {
      throw new Error(`EBI's OLS answered "${label}" with no list of terms`);
    }
    return (
      docs
        .find((d) => d.label.toLowerCase() === label.toLowerCase())
        ?.obo_id.toUpperCase() ?? null
    );
  });
}

/**
 * Concepts checked against FMA, by id with the term given for each:
 * the term is FMA's label for the id, letter case aside. Returns the
 * ones that differ, in words.
 */
export async function checkTerms(
  data: string,
  terms: ReadonlyMap<string, string>,
): Promise<string[]> {
  const labels = await fmaLabels(data, [...terms.keys()]);
  const out: string[] = [];
  for (const [fma, term] of terms) {
    const label = labels.get(fma);
    if (label === null || label === undefined) {
      out.push(`${fma} ("${term}") is not in FMA`);
    } else if (
      label.toLowerCase() !== term.toLowerCase() &&
      !relabeled(label, term)
    ) {
      out.push(`${fma} is "${label}" in FMA, "${term}" in BodyParts3D`);
    }
  }
  return out;
}

/**
 * A label FMA has reworded since BodyParts3D took it: its permanent
 * teeth dropped "secondary" and reordered their words ("Right second
 * lower molar tooth", once "right lower second secondary molar tooth"),
 * the concept and its id the same.
 */
function relabeled(label: string, term: string): boolean {
  const words = (s: string) =>
    s
      .toLowerCase()
      .split(" ")
      .filter((w) => w !== "secondary")
      .sort()
      .join(" ");
  return term.endsWith(" tooth") && words(label) === words(term);
}
