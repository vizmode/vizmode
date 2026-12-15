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
 * reads every figure in anatomy/figures/ and keeps only the concepts
 * they name.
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
 *   muscles", "Set of carpal bones"), and the organ clusters it is a
 *   part of ("Quadriceps femoris"), its own or its kinds';
 * each by its label and its English synonyms ("Cerebral lobe" for "Lobe
 * of cerebral hemisphere"), in lower case, without a side, "set of", or
 * what follows "of" (namesOf says why).
 *
 * The table is small: the concepts the figures name, each with the
 * indices of its classes' names.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** FMA's OWL, as its release serves it. */
const FMA_URL =
  "http://sig.biostr.washington.edu/share/downloads/fma/release/latest/fma.owl";

/**
 * The most classes a class may have beneath it in the is-a tree and
 * still say something: "Long bone" (208) and "Muscle of upper limb"
 * (211) do; "Bone organ" (373), "Muscle organ" (1,173) and "Segment of
 * cerebral hemisphere" (681) are FMA's frame, not a word anyone asks by.
 */
const GENERAL = 300;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIGURES = path.join(HERE, "..", "anatomy", "figures");
const OUT = path.join(HERE, "..", "src", "fma-classes.ts");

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

/** Each relation's inverse, so a set's members name the set. */
const INVERSE: Readonly<Record<string, string>> = {
  member: "member_of",
  regional_part: "regional_part_of",
  constitutional_part: "constitutional_part_of",
};

/**
 * A label without its side, in lower case: "hamate", "carpal bones";
 * an editor's bracketed note ("[c i - c vii]") left out.
 */
function plain(label: string): string {
  return label
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, "")
    .replace(/\b(right|left)\b/g, "")
    .replace(/^set of (all )?/, "")
    .replace(/ set$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The FMA ids the figures name, sorted. */
function figureTerms(): string[] {
  const ids = new Set<string>();
  for (const f of fs.readdirSync(FIGURES)) {
    if (!f.endsWith(".json")) {
      continue;
    }
    const asset = JSON.parse(
      fs.readFileSync(path.join(FIGURES, f), "utf8"),
    ) as {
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

/** What a concept is classed under: its classes' ids, and why each. */
function classify(
  concepts: ReadonlyMap<string, Concept>,
): (id: string) => Map<string, string> {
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
  const isSet = (id: string): boolean =>
    ancestors(id).some((a) => concepts.get(a)?.label === "Anatomical set");
  const isCluster = (id: string): boolean =>
    ancestors(id).some((a) => concepts.get(a)?.label === "Organ cluster");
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
          if (isCluster(w)) {
            add(w, "a part of");
          }
        }
      }
    }
    return why;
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
 * and its words would match what they do ask by.
 */
function namesOf(c: Concept): string[] {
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
        .map((n) => n.replace(/ of .*$/, ""))
        .filter((n) => !/\b(organ|anatomical)\b/.test(n))
        .filter(
          (n) => n !== "" && !FRAME.has(n.split(" ").at(-1)!.replace(/s$/, "")),
        ),
    ),
  ];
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
  const explain = args.indexOf("--explain");
  if (explain >= 0) {
    for (const id of args.slice(explain + 1)) {
      console.log(`${id} ${concepts.get(id)?.label ?? "(not in FMA)"}`);
      for (const [c, why] of classesOf(id)) {
        console.log(
          `  ${why} ${c} ${concepts.get(c)!.label}: ${namesOf(concepts.get(c)!).join("; ")}`,
        );
      }
    }
    return;
  }
  const ids = figureTerms();
  const table = new Map<string, string[]>();
  const missing: string[] = [];
  for (const id of ids) {
    if (!concepts.has(id)) {
      missing.push(id);
      continue;
    }
    const own = plain(concepts.get(id)!.label);
    const names = [
      ...new Set(
        [...classesOf(id).keys()].flatMap((c) => namesOf(concepts.get(c)!)),
      ),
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
  ];
  fs.writeFileSync(OUT, lines.join("\n"));
  // The repository's formatter, so the file reads as the rest do.
  execFileSync("pnpm", ["exec", "oxfmt", OUT], { stdio: "inherit" });
  console.log(
    `${path.relative(process.cwd(), OUT)}: ${table.size} of ${ids.length} concepts classed, ${all.length} class names, ${fs.statSync(OUT).size} bytes${missing.length > 0 ? `; not in FMA ${version}: ${missing.join(", ")}` : ""}`,
  );
}

await main();
