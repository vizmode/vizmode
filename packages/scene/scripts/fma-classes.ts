/**
 * Writes src/fma-classes.ts, the classes each FMA concept our figures
 * draw belongs to, in plain words, for the catalog's search
 * (notebooks/assets.md, "What a part is a kind of"):
 *
 *     node packages/scene/scripts/fma-classes.ts [--data <dir>] [--explain <FMA id>…]
 *
 * "Carpal bones" should find the wrist, though no part is named
 * "carpal": the hamate is a carpal bone only in FMA's hierarchy. So the
 * index files each part also under its concepts' classes. They are
 * applied when the index is built, never written into the figures, whose
 * versions are their bytes. Run it again when figures are added: it
 * reads every figure, traced (anatomy/figures/) and drawn
 * (rigs/species/), and keeps only the concepts they name.
 *
 * It reads FMA's OWL, from --data (by default ~/.vizmode/data/anatomy)
 * as fma-owl/fma.owl, downloaded from FMA's own release
 * (purl.org/sig/ont/fma.owl, the University of Washington's) when it is
 * not there. The file is only read as text, never run.
 *
 * A concept's classes are:
 * - its kinds: every class above it in the is-a tree but the uselessly
 *   general, those with more than GENERAL classes beneath them ("Bone
 *   organ", "Organ", "Anatomical structure"), and but its own concept
 *   without its side ("Hamate" for "Right hamate");
 * - what it is a branch of, and that's kinds: the oculomotor nerve, and
 *   so a cranial nerve, for a branch of it;
 * - the groups it is a member of (FMA's sets: "Set of rotator cuff
 *   muscles", "Set of carpal bones"), and the organ clusters and the
 *   skeleton's subdivisions it is a part of ("Quadriceps femoris", the
 *   facial skeleton), its own or its kinds';
 * - the groups English names that FMA has no members for (GROUPS): the
 *   erector spinae, the endocrine glands;
 * each by its label and its English synonyms ("Cerebral lobe" for "Lobe
 * of cerebral hemisphere"), in lower case, without a side, "set of", or
 * what follows "of" (namesOf says why).
 *
 * The table is small: the concepts the figures name, each with the
 * indices of its classes' names.
 *
 * It writes src/fma-filed.ts too: where in the body each concept a
 * drawing of a component names is, the systems and regions the catalog
 * files that drawing under, as a traced figure is filed (filedOf).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CONDITIONS, namesOf as namesOfCondition } from "./conditions.ts";

/** FMA's OWL, as its release serves it. */
const FMA_URL =
  "http://sig.biostr.washington.edu/share/downloads/fma/release/latest/fma.owl";

/**
 * The most classes a class may have beneath it in the is-a tree, or a
 * set have in it, and still say something: "Long bone" (208) and "Muscle of upper limb"
 * (211) do; "Bone organ" (373), "Muscle organ" (1,173) and "Segment of
 * cerebral hemisphere" (681) are FMA's frame, not a word anyone asks by.
 */
const GENERAL = 300;

/** A group FMA gives no members, what it goes by, and who is in it. */
interface Group {
  readonly names: readonly string[];
  /** The FMA concepts in it, each standing for its kinds and parts too. */
  readonly members: readonly string[];
}

/**
 * The groups English names that FMA gives no way to: the first three it
 * names and leaves empty, and the rest it has only under longer names.
 * Each is here by a textbook's or a dictionary's own list of it, never
 * to mend one search:
 * - the erector spinae are the iliocostalis, the longissimus and the
 *   spinalis (OpenStax, Anatomy and Physiology 2e, section 11.3;
 *   FMA71302 has no members);
 * - the endocrine glands are the pituitary, pineal, thyroid,
 *   parathyroid and adrenal glands, with the pancreas, ovaries and
 *   testes, which hold endocrine cells among others (the same, section
 *   17.1; FMA71653 has no members);
 * - the gonads are the ovaries and the testes (the same, chapter 27's
 *   key terms; FMA18250 has no kinds);
 * - the glutes are the gluteal muscles, the quads the quadriceps, and
 *   the abs the abdominal muscles (Wiktionary, "glute", "quad", "abs").
 */
const GROUPS: readonly Group[] = [
  {
    names: ["erector spinae"],
    members: ["FMA77177", "FMA77178", "FMA77179"],
  },
  {
    names: ["endocrine gland"],
    members: [
      "FMA13889",
      "FMA62033",
      "FMA9603",
      "FMA13890",
      "FMA9604",
      "FMA7198",
      "FMA7209",
      "FMA7210",
    ],
  },
  { names: ["gonad"], members: ["FMA7209", "FMA7210"] },
  { names: ["glutes"], members: ["FMA64922"] },
  { names: ["quads"], members: ["FMA22428"] },
  { names: ["abs"], members: ["FMA9620"] },
];

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Where the figures are: the traced ones, and the drawn. */
const FIGURES = [
  path.join(HERE, "..", "anatomy", "figures"),
  path.join(HERE, "..", "rigs", "species"),
];
const OUT = path.join(HERE, "..", "src", "fma-classes.ts");
const CONDITIONS_OUT = path.join(HERE, "..", "src", "conditions.ts");
const FILED_OUT = path.join(HERE, "..", "src", "fma-filed.ts");

/**
 * The kinds of whole whose parts are its members in all but name: the
 * quadriceps' four muscles, and the bones of the facial skeleton, whose
 * "Set of facial bones" FMA leaves empty. An organ is not one, or the
 * heart's every part would be a heart.
 */
const WHOLES: ReadonlySet<string> = new Set([
  "Organ cluster",
  "Subdivision of skeletal system",
]);

/** A class of FMA, as its OWL says. */
interface Concept {
  label: string;
  synonyms: string[];
  isa: string[];
  rel: Record<string, string[]>;
}

/** The relations read, beyond is-a. */
const RELATIONS = new Set([
  "member_of",
  "member",
  "regional_part_of",
  "regional_part",
  "constitutional_part_of",
  "constitutional_part",
  "branch_of",
]);

/** An FMA IRI's id: "FMA24448". */
function idOf(iri: string): string | null {
  const m = /^http:\/\/purl\.org\/sig\/ont\/fma\/fma(\d+)$/.exec(iri);
  return m === null ? null : `FMA${m[1]}`;
}

function unescape(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/**
 * Reads FMA's OWL (RDF/XML, one element a line, as its release writes
 * it): each class's label, synonyms, is-a parents (subClassOf, and the
 * named class an equivalentClass's intersection is of) and the
 * relations its restrictions name.
 */
async function readOwl(
  file: string,
): Promise<{ concepts: Map<string, Concept>; version: string }> {
  const concepts = new Map<string, Concept>();
  let version = "";
  let cur: Concept | null = null;
  // The open elements within the class, by tag.
  const stack: string[] = [];
  let prop: string | null = null;
  const rl = readline.createInterface({ input: fs.createReadStream(file) });
  for await (const raw of rl) {
    const line = raw.trim();
    let m: RegExpExecArray | null;
    if (cur === null) {
      if (
        (m = /^<owl:versionInfo[^>]*>([^<]*)<\/owl:versionInfo>$/.exec(
          line,
        )) !== null &&
        version === ""
      ) {
        version = m[1]!;
      }
      if ((m = /^<owl:Class rdf:about="([^"]+)">$/.exec(line)) !== null) {
        const id = idOf(m[1]!);
        if (id !== null) {
          cur = { label: "", synonyms: [], isa: [], rel: {} };
          concepts.set(id, cur);
          stack.length = 0;
        }
      }
      continue;
    }
    if (line === "</owl:Class>" && stack.length === 0) {
      cur = null;
      continue;
    }
    if ((m = /^<\/([\w:]+)>$/.exec(line)) !== null) {
      stack.pop();
      continue;
    }
    if ((m = /^<([\w:]+)(\s[^>]*[^/])?>$/.exec(line)) !== null) {
      stack.push(m[1]!);
      continue;
    }
    if (stack.length === 0) {
      if (
        (m = /^<rdfs:label xml:lang="en">(.*)<\/rdfs:label>$/.exec(line)) !==
        null
      ) {
        cur.label = unescape(m[1]!);
      } else if (
        (m = /^<fma:synonym>(.*)<\/fma:synonym>$/.exec(line)) !== null
      ) {
        cur.synonyms.push(unescape(m[1]!));
      } else if (
        (m = /^<rdfs:subClassOf rdf:resource="([^"]+)"\/>$/.exec(line)) !== null
      ) {
        const id = idOf(m[1]!);
        if (id !== null) {
          cur.isa.push(id);
        }
      }
      continue;
    }
    // A named class directly in an equivalent class's intersection is
    // what it is a kind of.
    if (
      stack.length === 3 &&
      stack[0] === "owl:equivalentClass" &&
      stack[2] === "owl:intersectionOf" &&
      (m = /^<rdf:Description rdf:about="([^"]+)"\/>$/.exec(line)) !== null
    ) {
      const id = idOf(m[1]!);
      if (id !== null) {
        cur.isa.push(id);
      }
      continue;
    }
    if (stack.at(-1) === "owl:Restriction") {
      if (
        (m =
          /^<owl:onProperty rdf:resource="http:\/\/purl\.org\/sig\/ont\/fma\/(\w+)"\/>$/.exec(
            line,
          )) !== null
      ) {
        prop = m[1]!;
      } else if (
        (m = /^<owl:someValuesFrom rdf:resource="([^"]+)"\/>$/.exec(line)) !==
          null &&
        prop !== null &&
        RELATIONS.has(prop)
      ) {
        const id = idOf(m[1]!);
        if (id !== null) {
          (cur.rel[prop] ??= []).push(id);
        }
      }
    }
  }
  return { concepts, version };
}

/** Each relation's inverse, so a set's members name the set, and it them. */
const INVERSE: Readonly<Record<string, string>> = {
  member: "member_of",
  member_of: "member",
  regional_part: "regional_part_of",
  constitutional_part: "constitutional_part_of",
};

/**
 * A label without its side, in lower case: "hamate", "carpal bones";
 * an editor's bracketed note ("[c i - c vii]") left out. "Upper" and
 * "lower" go as a side does: the words are indexed one by one, and the
 * "lower appendicular skeleton" would have every bone of the leg answer
 * "lower teeth".
 */
function plain(label: string): string {
  return label
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, "")
    .replace(/\b(right|left|upper|lower)\b/g, "")
    .replace(/^set of (all )?/, "")
    .replace(/ set$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A label in lower case with its side changed for the other. */
function otherSide(label: string): string {
  return label
    .toLowerCase()
    .replace(/\b(right|left)\b/g, (w) => (w === "left" ? "right" : "left"));
}

/**
 * Whether a concept is at a condition's site (scripts/conditions.ts), by
 * the site's label with no side: it, a kind of it, or a part of either,
 * as a lobe of the liver is of the liver. A part at most two wholes
 * down: the segments of a lung's lobes are of the lung, and the bronchi
 * within them are the airways'.
 */
function sitesOf(
  concepts: ReadonlyMap<string, Concept>,
  wholes: ReadonlyMap<string, readonly string[]>,
  id: string,
): ReadonlySet<string> {
  // Each concept above it, with the fewest wholes on the way there.
  const seen = new Map([[id, 0]]);
  const todo: (readonly [string, number])[] = [[id, 0]];
  while (todo.length > 0) {
    const [at, depth] = todo.pop()!;
    const c = concepts.get(at);
    const up = [
      ...(c?.isa ?? []).map((x) => [x, depth] as const),
      ...[
        ...(c?.rel.regional_part_of ?? []),
        ...(c?.rel.constitutional_part_of ?? []),
        ...(wholes.get(at) ?? []),
      ].map((x) => [x, depth + 1] as const),
    ];
    for (const [x, d] of up) {
      if (d <= 2 && d < (seen.get(x) ?? Infinity)) {
        seen.set(x, d);
        todo.push([x, d]);
      }
    }
  }
  return new Set(
    [...seen.keys()].flatMap((x) => {
      const label = concepts.get(x)?.label;
      return label === undefined ? [] : [plain(label)];
    }),
  );
}

/** src/conditions.ts, from the table in scripts/conditions.ts. */
function writeConditions(
  concepts: ReadonlyMap<string, Concept>,
  ids: readonly string[],
): void {
  const labels = new Set([...concepts.values()].map((c) => plain(c.label)));
  const unknown = CONDITIONS.flatMap((c) => c.at).filter(
    (a) => !labels.has(plain(a)),
  );
  if (unknown.length > 0) {
    throw new Error(
      `no concept of FMA is labeled ${[...new Set(unknown)].join(", ")}`,
    );
  }
  // FMA says some parts of their wholes only, as the nasal septum's.
  const wholes = new Map<string, string[]>();
  for (const [id, c] of concepts) {
    for (const prop of ["regional_part", "constitutional_part"]) {
      for (const p of c.rel[prop] ?? []) {
        wholes.set(p, [...(wholes.get(p) ?? []), id]);
      }
    }
  }
  // A condition has no side, and FMA says more of one side's than of the
  // other's: that the right middle cerebral artery is one, and not the
  // left. So what is at either is at both.
  const byLabel = new Map(
    [...concepts].map(([id, c]) => [c.label.toLowerCase(), id]),
  );
  const at = new Map<string, number[]>();
  const found = new Set<number>();
  for (const id of ids) {
    const label = concepts.get(id)?.label;
    const twin = label === undefined ? label : byLabel.get(otherSide(label));
    const sites = new Set(
      [id, ...(twin === undefined ? [] : [twin])].flatMap((x) => [
        ...sitesOf(concepts, wholes, x),
      ]),
    );
    const has = CONDITIONS.flatMap((c, i) =>
      c.at.some((a) => sites.has(plain(a))) ? [i] : [],
    );
    if (has.length > 0) {
      at.set(id, has);
      has.forEach((i) => found.add(i));
    }
  }
  fs.writeFileSync(
    CONDITIONS_OUT,
    [
      "/**",
      " * Generated by scripts/fma-classes.ts from scripts/conditions.ts; do",
      " * not edit. Run it again when figures are added.",
      " *",
      " * What commonly goes wrong with the body, by the names people give it,",
      " * and where: CONDITIONS_AT maps each FMA concept the figures name to",
      " * the conditions that happen in it, as indices into CONDITION_NAMES.",
      " */",
      "",
      "export const CONDITION_NAMES: readonly (readonly string[])[] = [",
      ...CONDITIONS.map((c) => `  ${JSON.stringify(namesOfCondition(c))},`),
      "];",
      "",
      "export const CONDITIONS_AT: Readonly<Record<string, readonly number[]>> = {",
      ...[...at].map(([id, has]) => `  ${id}: [${has.join(", ")}],`),
      "};",
      "",
    ].join("\n"),
  );
  execFileSync("pnpm", ["exec", "oxfmt", CONDITIONS_OUT], {
    stdio: "inherit",
  });
  const nowhere = CONDITIONS.filter((_, i) => !found.has(i));
  console.log(
    `${path.relative(process.cwd(), CONDITIONS_OUT)}: ${CONDITIONS.length} conditions, ${at.size} concepts with one; in no figure: ${nowhere.map((c) => `${c.names[0]} (${c.at.join(", ")})`).join("; ") || "none"}`,
  );
}

/** src/fma-filed.ts, from filedOf. */
function writeFiled(
  filed: ReadonlyMap<string, { systems: string[]; regions: string[] }>,
): void {
  const sorted = [...filed].sort(
    ([a], [b]) => Number(a.slice(3)) - Number(b.slice(3)),
  );
  const table = (of: "systems" | "regions") =>
    sorted
      .filter(([, f]) => f[of].length > 0)
      .map(([id, f]) => `  ${id}: ${JSON.stringify(f[of])},`);
  fs.writeFileSync(
    FILED_OUT,
    [
      "/**",
      " * Generated by scripts/fma-classes.ts from FMA and the figures; do not",
      " * edit. Run it again when figures or drawings are added.",
      " *",
      " * Where in the body each FMA concept a drawing of a component names",
      " * is: the systems and regions the catalog files the drawing under, as",
      " * a traced figure is filed under its own.",
      " */",
      "",
      "export const FMA_SYSTEMS: Readonly<Record<string, readonly string[]>> = {",
      ...table("systems"),
      "};",
      "",
      "export const FMA_REGIONS: Readonly<Record<string, readonly string[]>> = {",
      ...table("regions"),
      "};",
      "",
    ].join("\n"),
  );
  execFileSync("pnpm", ["exec", "oxfmt", FILED_OUT], { stdio: "inherit" });
  console.log(
    `${path.relative(process.cwd(), FILED_OUT)}: ${filed.size} concepts filed`,
  );
}

/** A figure's or a drawing's head and parts, as its asset has them. */
interface Filed {
  readonly name: string;
  readonly regions?: readonly string[];
  readonly systems?: readonly string[];
  readonly subject?: readonly string[];
  readonly terms?: {
    readonly fma?: readonly string[];
    readonly ncbitaxon?: readonly string[];
  };
  readonly parts: readonly {
    readonly key: string;
    readonly system?: string;
    readonly terms?: { readonly fma?: readonly string[] };
  }[];
}

function readFiled(dir: string): Filed[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map(
      (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Filed,
    );
}

/** FMA's organ systems, by label, as the catalog files figures under them. */
const SYSTEMS: Readonly<Record<string, string>> = {
  "alimentary system": "digestive",
  "cardiovascular system": "cardiovascular",
  "endocrine system": "endocrine",
  "genital system": "reproductive",
  "integumentary system": "integumentary",
  "lymphatic system": "lymphatic",
  "nervous system": "nervous",
  "respiratory system": "respiratory",
  "skeletal system": "skeletal",
  "urinary system": "urinary",
};

/** FMA's regions of the body, by label, as the catalog files figures. */
const REGIONS: ReadonlySet<string> = new Set([
  "abdomen",
  "back",
  "head",
  "lower limb",
  "neck",
  "pelvis",
  "thorax",
  "upper limb",
]);

/**
 * Where in the body each concept a drawing of a component names is, as
 * the traced figures are filed: under the systems and regions FMA puts
 * it in, the nearest above it by is-a and part-of ("Epidermis" is part
 * of the skin, of the integumentary system; a subdivision of the
 * skeletal system is of it). Where FMA says none, as the temporal
 * bone's way up stops short of the head, it is filed as the traced
 * figures that draw it are: under their systems, and the regions all of
 * them share, so a bone the ear's figure and the whole skeleton both
 * draw is in the head. Only a figure that draws the concept itself
 * counts, by its label without a side, as a condition's site is found,
 * and never one that draws only a whole it is part of: the nose's skin is
 * no reason to file all skin under the head. Nor does a figure's setting:
 * a part outside the subject it states, its silhouette, or a bone in a
 * figure not of bones.
 */
function filedOf(
  concepts: ReadonlyMap<string, Concept>,
): Map<string, { systems: string[]; regions: string[] }> {
  const [figures, drawings] = FIGURES.map(readFiled) as [Filed[], Filed[]];
  const drawnBy = new Map<string, Filed[]>();
  for (const f of figures) {
    if (f.systems === undefined && f.regions === undefined) {
      continue;
    }
    for (const p of f.parts) {
      if (
        (f.subject !== undefined && !f.subject.includes(p.key)) ||
        p.system === "context" ||
        (p.system === "bone" && !(f.systems ?? []).includes("skeletal"))
      ) {
        continue;
      }
      for (const t of p.terms?.fma ?? []) {
        const label = concepts.get(t)?.label;
        if (label !== undefined) {
          const at = drawnBy.get(plain(label)) ?? [];
          if (!at.includes(f)) {
            drawnBy.set(plain(label), [...at, f]);
          }
        }
      }
    }
  }
  /** Each concept above one, with the fewest wholes on the way there. */
  const above = (id: string, most: number): Map<string, number> => {
    const seen = new Map([[id, 0]]);
    const todo: (readonly [string, number])[] = [[id, 0]];
    while (todo.length > 0) {
      const [at, depth] = todo.shift()!;
      const c = concepts.get(at);
      const up = [
        ...(c?.isa ?? []).map((x) => [x, depth] as const),
        ...[
          ...(c?.rel.regional_part_of ?? []),
          ...(c?.rel.constitutional_part_of ?? []),
        ].map((x) => [x, depth + 1] as const),
      ];
      for (const [x, d] of up) {
        if (d <= most && d < (seen.get(x) ?? Infinity)) {
          seen.set(x, d);
          todo.push([x, d]);
        }
      }
    }
    return seen;
  };
  /** The nearest of what FMA says it is in, by `named`. */
  const nearest = (
    seen: ReadonlyMap<string, number>,
    named: (label: string) => string | undefined,
  ): string[] => {
    const found = [...seen].flatMap(([x, d]) => {
      const n = named((concepts.get(x)?.label ?? "").toLowerCase());
      return n === undefined ? [] : [[n, d] as const];
    });
    const least = Math.min(...found.map(([, d]) => d));
    return [
      ...new Set(found.filter(([, d]) => d === least).map(([n]) => n)),
    ].sort();
  };
  const ids = new Set(
    drawings
      .filter((d) => (d.terms?.ncbitaxon ?? []).length === 0)
      .flatMap((d) => [
        ...(d.terms?.fma ?? []),
        ...d.parts.flatMap((p) => p.terms?.fma ?? []),
      ]),
  );
  const out = new Map<string, { systems: string[]; regions: string[] }>();
  for (const id of ids) {
    const fma = above(id, Infinity);
    let systems = nearest(
      fma,
      (l) => SYSTEMS[l.replace(/^subdivision of /, "")],
    );
    let regions = nearest(fma, (l) => (REGIONS.has(l) ? l : undefined));
    if (systems.length === 0 || regions.length === 0) {
      const figs = [
        ...new Set(
          [...above(id, 0).keys()].flatMap(
            (x) => drawnBy.get(plain(concepts.get(x)?.label ?? "")) ?? [],
          ),
        ),
      ];
      if (figs.length > 0) {
        if (systems.length === 0) {
          systems = [...new Set(figs.flatMap((f) => f.systems ?? []))].sort();
        }
        if (regions.length === 0) {
          regions = (figs[0]!.regions ?? []).filter((r) =>
            figs.every((f) => (f.regions ?? []).includes(r)),
          );
        }
      }
    }
    if (systems.length + regions.length > 0) {
      out.set(id, { systems, regions });
    }
  }
  return out;
}

/** The FMA ids the figures name, sorted. */
function figureTerms(): string[] {
  const ids = new Set<string>();
  const files = FIGURES.flatMap((dir) =>
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => path.join(dir, f)),
  );
  for (const file of files) {
    const asset = JSON.parse(fs.readFileSync(file, "utf8")) as {
      parts: { terms?: { fma?: string[] } }[];
    };
    for (const p of asset.parts) {
      for (const t of p.terms?.fma ?? []) {
        ids.add(t);
      }
    }
  }
  return [...ids].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)));
}

/** What a concept is classed under. */
interface Classes {
  /** Its classes' ids, and why each. */
  readonly why: ReadonlyMap<string, string>;
  /** The names of the groups FMA does not put it in (GROUPS). */
  readonly groups: readonly string[];
}

function classify(
  concepts: ReadonlyMap<string, Concept>,
): (id: string) => Classes {
  const children = new Map<string, string[]>();
  const related = new Map<string, Record<string, string[]>>();
  for (const [id, c] of concepts) {
    for (const p of c.isa) {
      let list = children.get(p);
      if (list === undefined) {
        list = [];
        children.set(p, list);
      }
      list.push(id);
    }
    for (const [prop, targets] of Object.entries(c.rel)) {
      const back = INVERSE[prop];
      if (back === undefined) {
        continue;
      }
      for (const t of targets) {
        let rel = related.get(t);
        if (rel === undefined) {
          rel = {};
          related.set(t, rel);
        }
        (rel[back] ??= []).push(id);
      }
    }
  }
  const beneath = new Map<string, number>();
  function count(id: string): number {
    const known = beneath.get(id);
    if (known !== undefined) {
      return known;
    }
    const seen = new Set<string>();
    const todo = [id];
    while (todo.length > 0) {
      for (const k of children.get(todo.pop()!) ?? []) {
        if (!seen.has(k)) {
          seen.add(k);
          todo.push(k);
        }
      }
    }
    beneath.set(id, seen.size);
    return seen.size;
  }
  function ancestors(id: string): string[] {
    const seen = new Set<string>();
    const todo = [id];
    while (todo.length > 0) {
      for (const p of concepts.get(todo.pop()!)?.isa ?? []) {
        if (!seen.has(p)) {
          seen.add(p);
          todo.push(p);
        }
      }
    }
    return [...seen];
  }
  const relOf = (id: string, prop: string): string[] => [
    ...(concepts.get(id)?.rel[prop] ?? []),
    ...(related.get(id)?.[prop] ?? []),
  ];
  const members = new Map<string, number>();
  /** How many a set has in it, its subsets' members with its own. */
  function size(id: string): number {
    const known = members.get(id);
    if (known !== undefined) {
      return known;
    }
    const seen = new Set<string>();
    const todo = [id];
    while (todo.length > 0) {
      for (const m of relOf(todo.pop()!, "member")) {
        if (!seen.has(m)) {
          seen.add(m);
          todo.push(m);
        }
      }
    }
    members.set(id, seen.size);
    return seen.size;
  }
  const isSet = (id: string): boolean =>
    size(id) <= GENERAL &&
    ancestors(id).some((a) => concepts.get(a)?.label === "Anatomical set");
  const isWhole = (id: string): boolean =>
    ancestors(id).some((a) => WHOLES.has(concepts.get(a)?.label ?? ""));
  /** Its kinds that say something, itself without its side left out. */
  function kinds(id: string): string[] {
    const own = plain(concepts.get(id)?.label ?? "");
    return ancestors(id).filter(
      (a) =>
        count(a) <= GENERAL &&
        concepts.get(a)!.label !== "" &&
        plain(concepts.get(a)!.label) !== own,
    );
  }
  return (id) => {
    const why = new Map<string, string>();
    const add = (c: string, reason: string) => {
      if (!why.has(c)) {
        why.set(c, reason);
      }
    };
    const mine = kinds(id);
    for (const k of mine) {
      add(k, "is a");
    }
    // Itself, and its kinds, for what it is a branch, member or part of.
    const own = [
      id,
      ...ancestors(id).filter(
        (a) =>
          plain(concepts.get(a)?.label ?? "") ===
          plain(concepts.get(id)?.label ?? ""),
      ),
      ...mine,
    ];
    for (const o of own) {
      for (const w of relOf(o, "branch_of")) {
        add(w, "a branch of");
        for (const k of kinds(w)) {
          add(k, "a branch of one, which is a");
        }
      }
      for (const w of relOf(o, "member_of")) {
        if (isSet(w)) {
          add(w, "a member of");
        }
      }
      for (const prop of ["regional_part_of", "constitutional_part_of"]) {
        for (const w of relOf(o, prop)) {
          if (isWhole(w)) {
            add(w, "a part of");
          }
        }
      }
    }
    // A subset's members are the set's, and a subdivision's bones the
    // skeleton's: the hamate is of the appendicular skeleton.
    for (const [w] of why) {
      for (const up of relOf(w, "member_of").filter(isSet)) {
        add(up, "a member of a part of");
      }
    }
    const within = new Set([...own, ...why.keys()]);
    return {
      why,
      groups: GROUPS.filter((g) =>
        g.members.some((m) => within.has(m)),
      ).flatMap((g) => g.names),
    };
  };
}

/**
 * The names a class is found by: its label and English synonyms, plain,
 * each without what follows "of": "muscle of shoulder" is a muscle, and
 * where it is is the figure's to say, as its regions do; "chamber of
 * heart" would otherwise name every part of the heart's wall a chamber.
 * So a synonym that is such a name's words in another order ("shoulder
 * muscle", "cardiac chamber wall") goes too. A name in FMA's own frame
 * ("neural tree organ", "anatomical valve") goes, as no one asks by it
 * and its words would match what they do ask by. So do a name that
 * lists ("eye and related structures"), and FMA's "brain box" for the
 * neurocranium, which would file the skull's bones under the brain.
 *
 * A zone, a place in its whole, is not what the word for that place
 * names alone (placesOf): the body of the sternum is no body, the head
 * of the triceps no head, the neck of the uterus no neck. The word goes
 * from each of its names, and the rest stays: "sternal body" files it
 * under "sternal", as the index holds words and not names, and "body"
 * alone would file every bone with a body under "the body". The part is
 * still found by its own name, which has its whole in it, and by its
 * other names ("mesosternum", "cervix").
 */
function namesOf(c: Concept, where: ReadonlySet<string>): string[] {
  const all = [c.label, ...c.synonyms].map(plain);
  const wordSet = (n: string) =>
    n
      .split(" ")
      .filter((w) => w !== "of")
      .sort()
      .join(" ");
  const reordered = new Set(all.filter((n) => n.includes(" of ")).map(wordSet));
  return [
    ...new Set(
      all
        .filter((n) => n.includes(" of ") || !reordered.has(wordSet(n)))
        .map((n) =>
          n
            .replace(/ of .*$/, "")
            .split(" ")
            .filter((w) => !where.has(w))
            .join(" "),
        )
        .filter((n) => !/\b(organs?|anatomical|and)\b/.test(n))
        .filter((n) => n !== "brain box")
        .filter(
          (n) => n !== "" && !FRAME.has(n.split(" ").at(-1)!.replace(/s$/, "")),
        ),
    ),
  ];
}

/**
 * The words that say where a zone is in its whole and that name another
 * thing alone. A zone is one of FMA's places in a whole, named by where
 * it is: it or a class above it in the is-a tree is a zone ("Zone of
 * sternum", "Proximal zone of muscle organ"). Its place is the last
 * word of a name once its whole is gone ("body" of "body of sternum",
 * "head" of "medial head of triceps brachii"), or of a name of a zone
 * class ("head" for the proximal zone of a muscle). It names another
 * thing alone when another concept has it for its label: the body, the
 * head and the neck are FMA's own. The cervix and the fundus of the
 * uterus are named by their places, but no other thing is, and they
 * keep them.
 */
function placesOf(
  concepts: ReadonlyMap<string, Concept>,
): (id: string) => Set<string> {
  const labeled = new Map<string, string[]>();
  for (const [id, c] of concepts) {
    const l = plain(c.label);
    labeled.set(l, [...(labeled.get(l) ?? []), id]);
  }
  const zoneName = (c: Concept) =>
    plain(c.label)
      .replace(/ of .*$/, "")
      .split(" ")
      .at(-1) === "zone";
  const isZone = (id: string): boolean => {
    const seen = new Set<string>([id]);
    const todo = [id];
    while (todo.length > 0) {
      const c = concepts.get(todo.pop()!);
      if (c !== undefined && zoneName(c)) {
        return true;
      }
      for (const p of c?.isa ?? []) {
        if (!seen.has(p)) {
          seen.add(p);
          todo.push(p);
        }
      }
    }
    return false;
  };
  return (id) => {
    const c = concepts.get(id);
    if (c === undefined || !isZone(id)) {
      return new Set();
    }
    const all = [c.label, ...c.synonyms].map(plain);
    return new Set(
      all
        .filter((n) => n.includes(" of ") || zoneName(c))
        .map((n) =>
          n
            .replace(/ of .*$/, "")
            .split(" ")
            .at(-1)!,
        )
        .filter((w) => (labeled.get(w) ?? []).some((other) => other !== id)),
    );
  };
}

/**
 * The words of FMA's frame: a class whose name ends in one ("anterior
 * branch", "abdominal part", once its "of the aorta" is gone) says
 * nothing of what the thing is.
 */
const FRAME: ReadonlySet<string> = new Set([
  "branch",
  "cluster",
  "component",
  "content",
  "division",
  "layer",
  "part",
  "portion",
  "region",
  "segment",
  "side",
  "subdivision",
  "subsegment",
  "trunk",
  "tributary",
  "zone",
]);

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const at = args.indexOf("--data");
  const data =
    at >= 0
      ? path.resolve(args[at + 1]!)
      : path.join(os.homedir(), ".vizmode", "data", "anatomy");
  const owl = path.join(data, "fma-owl", "fma.owl");
  if (!fs.existsSync(owl)) {
    console.log(`fetching FMA's OWL from ${FMA_URL}`);
    const res = await fetch(FMA_URL);
    if (!res.ok || res.body === null) {
      throw new Error(`FMA's OWL: ${res.status} ${res.statusText}`);
    }
    fs.mkdirSync(path.dirname(owl), { recursive: true });
    fs.writeFileSync(`${owl}.part`, Buffer.from(await res.arrayBuffer()));
    fs.renameSync(`${owl}.part`, owl);
  }
  const { concepts, version } = await readOwl(owl);
  const classesOf = classify(concepts);
  const places = placesOf(concepts);
  const namesFor = (id: string): string[] =>
    namesOf(concepts.get(id)!, places(id));
  const explain = args.indexOf("--explain");
  if (explain >= 0) {
    for (const id of args.slice(explain + 1)) {
      console.log(`${id} ${concepts.get(id)?.label ?? "(not in FMA)"}`);
      const { why, groups } = classesOf(id);
      for (const [c, reason] of why) {
        console.log(
          `  ${reason} ${c} ${concepts.get(c)!.label}: ${namesFor(c).join("; ")}`,
        );
      }
      if (groups.length > 0) {
        console.log(`  one of (GROUPS): ${groups.join("; ")}`);
      }
    }
    return;
  }
  const ids = figureTerms();
  writeConditions(concepts, ids);
  writeFiled(filedOf(concepts));
  const table = new Map<string, string[]>();
  const missing: string[] = [];
  for (const id of ids) {
    if (!concepts.has(id)) {
      missing.push(id);
      continue;
    }
    const own = plain(concepts.get(id)!.label);
    const { why, groups } = classesOf(id);
    const names = [
      ...new Set([
        // Its own other names first: "vocal cord" for the vocal fold.
        ...namesFor(id),
        ...[...why.keys()].flatMap(namesFor),
        ...groups,
      ]),
    ]
      .filter((n) => n !== own)
      .sort();
    if (names.length > 0) {
      table.set(id, names);
    }
  }
  const all = [...new Set([...table.values()].flat())].sort();
  const index = new Map(all.map((n, i) => [n, i]));
  const lines = [
    "/**",
    ` * Generated by scripts/fma-classes.ts from FMA ${version}; do not edit.`,
    " * Run it again when figures are added.",
    " *",
    " * The classes each FMA concept the figures name belongs to, in plain",
    " * words: what the catalog indexes a part under besides its own name.",
    " * FMA_CLASSES maps a concept to its classes, as indices into",
    " * FMA_CLASS_NAMES.",
    " */",
    "",
    "export const FMA_CLASS_NAMES: readonly string[] = [",
    ...all.map((n) => `  ${JSON.stringify(n)},`),
    "];",
    "",
    "export const FMA_CLASSES: Readonly<Record<string, readonly number[]>> = {",
    ...[...table].map(
      ([id, names]) =>
        `  ${id}: [${names.map((n) => index.get(n)!).join(", ")}],`,
    ),
    "};",
    "",
    "/**",
    " * The concepts the figures name that have no class, so a test can tell",
    " * that this was written from today's figures. Nothing else reads it.",
    " */",
    "export const FMA_UNCLASSED: readonly string[] = [",
    ...ids.filter((id) => !table.has(id)).map((id) => `  "${id}",`),
    "];",
    "",
  ];
  fs.writeFileSync(OUT, lines.join("\n"));
  // The repository's formatter, so the file reads as the rest do.
  execFileSync("pnpm", ["exec", "oxfmt", OUT], { stdio: "inherit" });
  console.log(
    `${path.relative(process.cwd(), OUT)}: ${table.size} of ${ids.length} concepts classed, ${all.length} class names, ${fs.statSync(OUT).size} bytes${missing.length > 0 ? `; not in FMA ${version}: ${missing.join(", ")}` : ""}`,
  );
}

await main();
