/**
 * Writes src/taxa.ts, the groups each species' taxon belongs to, in
 * plain words, for the catalog's search (notebooks/assets.md, "Species
 * as assets"):
 *
 *     node packages/scene/scripts/taxa.ts [--data <dir>] [--explain <taxon id>…]
 *
 * "Canid" should find the dog and the fox, and "rodent" the mouse and the
 * rat, though no species is named so: a red fox is a canid only in the
 * tree of life. So the index files each species also under the plain
 * names of the taxa above it. They are applied when the index is built,
 * never written into the species, whose versions are their bytes. Run it
 * again when species are added: it reads every spec in rigs/specs/ and
 * keeps only the taxa their NCBI Taxonomy ids descend from.
 *
 * It reads NCBI Taxonomy's dump, nodes.dmp and names.dmp, from --data
 * (by default ~/.vizmode/data/taxonomy/taxdump), extracted from
 * taxdump.tar.gz, downloaded from NCBI when it is not there. The files
 * are only read as text, never run.
 *
 * A species' groups are its taxon's ancestors above the species (the
 * dog's wolf is another animal), but for the unranked clades above the
 * class (tetrapods, dinosaurs), each by:
 * - its plain names, NCBI's common, GenBank common and BLAST names
 *   ("carnivores", "rodents", "owls"), but for a name that lists its
 *   members rather than naming the group ("dog, coyote, wolf, fox",
 *   "even-toed ungulates & whales"), and one a member of it goes by
 *   on another branch (the pheasants' family is "turkeys" in NCBI);
 * - the plain names NCBI gives "in part": of a wider, older group it is
 *   a part of, so its members are of that group too, as every eudicot is
 *   a dicot, though not every dicot is a eudicot. Only those in lower
 *   case, which are English; the capitalized are old scientific names
 *   ("Insectivora", "Coelenterata");
 * - for a family or subfamily, the English its Latin name makes, as
 *   zoology writes it: Canidae a canid, Murinae a murine;
 * - for a taxon of a named rank from class to genus, its scientific
 *   name ("Carnivora", "Felidae");
 * - and the few plain names NCBI has none for that a group goes by in
 *   English (PLAIN): the birds of prey, which are no one taxon, and
 *   the carp family, Cyprinidae, which NCBI names only in Latin.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** NCBI Taxonomy's dump, as NCBI serves it. */
const TAXDUMP_URL = "https://ftp.ncbi.nlm.nih.gov/pub/taxonomy/taxdump.tar.gz";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SPECS = path.join(HERE, "..", "rigs", "specs");
const OUT = path.join(HERE, "..", "src", "taxa.ts");

/** The ranks whose scientific names are words someone searches by. */
const NAMED_RANKS: ReadonlySet<string> = new Set([
  "class",
  "subclass",
  "infraclass",
  "superorder",
  "order",
  "suborder",
  "infraorder",
  "superfamily",
  "family",
  "subfamily",
  "tribe",
  "genus",
]);

/** The ranks of a species and below it. */
const SPECIES_RANKS: ReadonlySet<string> = new Set([
  "species",
  "subspecies",
  "varietas",
  "forma",
  "strain",
]);

/** NCBI's classes of names that are plain names. */
const PLAIN_CLASSES: ReadonlySet<string> = new Set([
  "common name",
  "genbank common name",
  "blast name",
]);

/**
 * Plain names a group goes by that NCBI does not give it, by its
 * scientific name. "Bird of prey" and "raptor" name the hawks, eagles
 * and kites, the falcons, and the owls together, three orders that are
 * no one clade (Wikipedia, "Bird of prey"). Cyprinidae is the carp
 * family in English, and NCBI gives it no plain name, so a goldfish was
 * no answer to "carp family". "Reptile" and "lizard" name no clade
 * either: the reptiles are the squamates, the crocodilians and the
 * turtles without the birds, and the lizards are the squamates without
 * the snakes, so each is given to the groups it gathers (Wikipedia,
 * "Reptile", "Lizard"). NCBI names Crocodylia only in Latin, and
 * Viperidae and the chameleons, Chamaeleonidae, only as families. The big cats are the pantherines
 * (Wikipedia, "Big cat"); NCBI gives the bears and the tunas no plain
 * name, writes "mosquitos" where English writes "mosquitoes", and
 * calls the passerines "song birds" and never "songbirds" or the
 * "perching birds" they are in English (Wikipedia, "Passerine"). NCBI
 * names the flamingos only in Latin, and "wader" or "wading bird" names
 * the long-legged waders, the storks, herons and flamingos, which are no
 * one clade (Wikipedia, "Wader"). It gives the gibbons, the baboons,
 * the spider monkeys and the orangutans no plain name either, though
 * each is a group English names (Wikipedia, "Gibbon", "Baboon", "Spider
 * monkey", "Orangutan"). NCBI names the octopuses, Octopoda, and the
 * squids of the inshore order, Myopsida, only in Latin; English writes
 * "octopuses" and, as dictionaries record it, "octopi" (Merriam-Webster,
 * "octopus"), and "squids" (Wikipedia, "Octopus", "Squid"). NCBI's
 * "crustaceans" is its clade of crustaceans and insects, its crabs are
 * "true crabs", its lobsters "clawed lobsters", and it gives the
 * decapods, the fiddler crabs and the Dendrobranchiata, whose shrimps
 * English also calls prawns, no plain name of their own (Wikipedia,
 * "Decapoda", "Crab", "Fiddler crab", "Lobster", "Crayfish", "Prawn").
 * "Jellyfish" names the swimming form of the true jellyfish, the box
 * jellyfish and others, no one clade (Wikipedia, "Jellyfish", which
 * gives "sea jellies" too, "Box jellyfish", "Sea anemone", "Hydra
 * (genus)"); NCBI names the hydras only in Latin. The annelids are
 * the segmented worms, the worms a search for "worms" means most often
 * (Wikipedia, "Annelid", "Worm"), and the flatworms are worms too, the
 * tapeworms and the planarians among them (Wikipedia, "Worm"); NCBI calls the Nereididae
 * "sandworms", which English calls ragworms or clamworms, and names the
 * lugworms and the feather duster or fan worms only in Latin
 * (Wikipedia, "Nereididae", "Arenicolidae", "Sabellidae", "Fan worm").
 * And the molluscs: NCBI calls the bivalves only "bivalves", where
 * English says clams, and seashells for the shells of the sea's; it
 * names the land snails but not the sea snails, and the slugs, the
 * nudibranchs, the whelks, the mussels and the scallops only in Latin
 * (Wikipedia, "Bivalvia", "Clam", "Seashell", "Sea snail", "Slug",
 * "Limacidae", "Nudibranch", "Buccinidae", "Mytilidae", "Pectinidae",
 * "Quahog"). A slug is a gastropod and a land snail to NCBI, a sea
 * lemon a gastropod, so "snails" is left to the snails' own names.
 * NCBI names the echinoderms' classes as English does, but for the
 * urchins, as a sea urchin is called short, and the brittle stars'
 * other names, brittlestars and serpent stars (Wikipedia, "Sea
 * urchin", "Brittle star"). NCBI calls the Scleractinia "stony corals", which English also calls
 * hard corals and, most often, corals; and it names the demosponges
 * and the calcareous sponges only in Latin (Wikipedia, "Scleractinia",
 * "Demosponge", "Calcareous sponge"). Among the plants, NCBI names
 * the oaks and the tulips only in Latin, and calls the Fabaceae the pea
 * family, which English calls the legumes too (Wikipedia, "Oak",
 * "Tulip", "Legume"). Beside them, not among them, NCBI names the
 * kelps, the Laminariales, only in Latin, and the brown algae it names
 * are seaweeds, as English calls the large algae of the sea, no one
 * clade (Wikipedia, "Kelp", "Seaweed", "Brown algae"). NCBI names the
 * Batoidea, the rays and skates that English calls rays or batoids,
 * only in Latin (Wikipedia, "Batoidea"). Of the hoofed mammals NCBI
 * names only in Latin the camels, the hippopotamus's family, the sheep
 * and the goats, and it calls the rhinoceroses only that; and it lists
 * the Otariidae as "fur seals & sea lions" together, the eared seals
 * (Wikipedia, "Camel", "Hippopotamus", "Sheep", "Goat", "Rhinoceros",
 * "Eared seal"). NCBI names the dinosaurs, and the theropods among them
 * only in Latin. They are reptiles in the common sense of the word
 * (Wikipedia, "Dinosaur"), and birds are the dinosaurs alive today, avian
 * dinosaurs (University of California Museum of Paleontology,
 * "Dinosaur-Bird Relationships"), so a bird is found by "dinosaur" too,
 * after the extinct ones, whose own names say it. Of the
 * single-celled, the ciliates and the lobose amoebae, Tubulinea, are
 * protozoa and protists in English, neither of them one clade (Wikipedia,
 * "Protozoa", "Protist", "Amoeba"). So is malaria's group, and euglena's
 * are protists (_Biology 2e_, 23.3). The bacteria, the single-celled
 * protists and the yeasts are microorganisms, which English calls
 * microbes, and germs, a word for any of them and not bacteria alone
 * (Wikipedia, "Microorganism", "Germ theory of disease").
 */
const PLAIN: Readonly<Record<string, readonly string[]>> = {
  Accipitriformes: ["birds of prey", "raptors"],
  Quercus: ["oaks"],
  Tulipa: ["tulips"],
  Fabaceae: ["legumes"],
  Laminariales: ["kelps"],
  Phaeophyceae: ["seaweeds", "brown seaweeds"],
  Falconiformes: ["birds of prey", "raptors"],
  Strigiformes: ["birds of prey", "raptors"],
  Cyprinidae: ["carp family", "carps"],
  Squamata: ["reptiles"],
  Crocodylia: ["reptiles", "crocodilians"],
  Testudines: ["reptiles"],
  Iguania: ["lizards"],
  Gekkota: ["lizards"],
  Anguimorpha: ["lizards"],
  Chamaeleonidae: ["chameleons"],
  Viperidae: ["vipers"],
  Pantherinae: ["big cats"],
  Ursidae: ["bears"],
  Thunnini: ["tunas"],
  Culicidae: ["mosquitoes"],
  Passeriformes: ["songbirds", "perching birds"],
  Phoenicopteridae: ["flamingos", "wading birds", "waders"],
  Ardeidae: ["wading birds", "waders"],
  Ciconiidae: ["wading birds", "waders"],
  Hylobatidae: ["gibbons"],
  Papio: ["baboons"],
  Ateles: ["spider monkeys"],
  Pongo: ["orangutans"],
  Octopoda: ["octopuses", "octopi"],
  Myopsida: ["squids"],
  Malacostraca: ["crustaceans"],
  Decapoda: ["decapods"],
  Brachyura: ["crabs"],
  Gelasiminae: ["fiddler crabs"],
  Nephropidae: ["lobsters"],
  Astacoidea: ["crawfish"],
  Dendrobranchiata: ["prawns", "shrimps"],
  Scyphozoa: ["true jellyfish", "jellyfish", "sea jellies", "jellies"],
  Cubozoa: ["box jellyfish", "box jellies", "jellyfish", "jellies"],
  Actiniaria: ["sea anemones", "anemones"],
  Hydra: ["hydras"],
  Annelida: ["annelids", "worms"],
  Platyhelminthes: ["flatworms", "worms"],
  Nereididae: ["ragworms", "clamworms", "clam worms"],
  Arenicolidae: ["lugworms"],
  Sabellidae: ["feather duster worms", "fan worms", "fanworms"],
  Limacidae: ["slugs", "keelback slugs"],
  Nudibranchia: ["nudibranchs", "sea slugs"],
  Neogastropoda: ["sea snails", "seashells"],
  Buccinidae: ["whelks", "true whelks"],
  Bivalvia: ["clams", "seashells"],
  Mercenaria: ["quahogs", "hard clams"],
  Mytilidae: ["mussels"],
  Pectinidae: ["scallops"],
  Echinoidea: ["urchins"],
  Ophiuroidea: ["brittlestars", "serpent stars"],
  Scleractinia: ["corals", "hard corals"],
  Demospongiae: ["demosponges"],
  Calcarea: ["calcareous sponges"],
  Batoidea: ["rays", "batoids", "skates and rays"],
  Camelus: ["camels"],
  Hippopotamidae: ["hippopotamuses", "hippos"],
  Ovis: ["sheep"],
  Capra: ["goats"],
  Rhinocerotidae: ["rhinos"],
  Dinosauria: ["reptiles"],
  Theropoda: ["theropods"],
  Aves: ["avian dinosaurs"],
  Otariidae: ["eared seals", "sea lions", "fur seals"],
  Bacteria: ["microbes", "germs", "microorganisms"],
  Ciliophora: ["protozoa", "protists", "microbes", "germs", "microorganisms"],
  Tubulinea: [
    "amoebae",
    "amoebas",
    "protozoa",
    "protists",
    "microbes",
    "germs",
    "microorganisms",
  ],
  Saccharomycetes: ["microbes", "germs", "microorganisms"],
  Euglenophyceae: ["euglenoids", "protists", "microbes", "microorganisms"],
  Apicomplexa: ["protozoa", "protists", "microbes", "germs", "microorganisms"],
};

const PLAIN_WHY = "NCBI's plain name";
const IN_PART_WHY = "NCBI's plain name of a wider group it is part of";

/** A plain name as names are compared: lower case, without a plural's s. */
function normal(name: string): string {
  return name.toLowerCase().replace(/s$/, "");
}

/** A name that lists a group's members, never one for the group. */
function isList(name: string): boolean {
  return /,|&|\band\b/.test(name);
}

/** One field of a .dmp line, which separates fields by "\t|\t". */
function fields(line: string): string[] {
  return line.replace(/\t\|$/, "").split("\t|\t");
}

/** The NCBI Taxonomy ids the species' specs name, as numbers. */
function speciesTaxa(): number[] {
  const ids = new Set<number>();
  for (const f of fs.readdirSync(SPECS)) {
    if (!f.endsWith(".json")) {
      continue;
    }
    const spec = JSON.parse(fs.readFileSync(path.join(SPECS, f), "utf8")) as {
      terms?: { ncbitaxon?: string[] };
    };
    for (const t of spec.terms?.ncbitaxon ?? []) {
      const m = /^NCBITaxon:(\d+)$/.exec(t);
      if (m !== null) {
        ids.add(Number(m[1]));
      }
    }
  }
  return [...ids].sort((a, b) => a - b);
}

/** Each taxon's parent and rank, from nodes.dmp. */
async function readNodes(
  file: string,
): Promise<{ parent: Map<number, number>; rank: Map<number, string> }> {
  const parent = new Map<number, number>();
  const rank = new Map<number, string>();
  const rl = readline.createInterface({ input: fs.createReadStream(file) });
  for await (const line of rl) {
    const f = fields(line);
    const id = Number(f[0]);
    parent.set(id, Number(f[1]));
    rank.set(id, f[2]!);
  }
  return { parent, rank };
}

/** A taxon's names, by NCBI's class. */
interface Names {
  scientific: string;
  plain: string[];
  /** Its plain names "in part", of a wider group it is part of. */
  inPart: string[];
}

/** The names of the taxa wanted, by id and class, from names.dmp. */
async function readNames(
  file: string,
  wanted: ReadonlySet<number>,
): Promise<Map<number, Names>> {
  const out = new Map<number, Names>();
  const rl = readline.createInterface({ input: fs.createReadStream(file) });
  for await (const line of rl) {
    const f = fields(line);
    const id = Number(f[0]);
    if (!wanted.has(id)) {
      continue;
    }
    let t = out.get(id);
    if (t === undefined) {
      t = { scientific: "", plain: [], inPart: [] };
      out.set(id, t);
    }
    const name = f[1]!;
    const cls = f[3]!;
    if (cls === "scientific name") {
      t.scientific = name;
    } else if (PLAIN_CLASSES.has(cls) && !t.plain.includes(name)) {
      t.plain.push(name);
    } else if (
      cls === "in-part" &&
      name === name.toLowerCase() &&
      !t.inPart.includes(name)
    ) {
      t.inPart.push(name);
    }
  }
  return out;
}

/** The taxa that go by each of `wanted`'s plain names (normal), by name. */
async function readNamed(
  file: string,
  wanted: ReadonlySet<string>,
): Promise<Map<string, number[]>> {
  const out = new Map<string, number[]>();
  const rl = readline.createInterface({ input: fs.createReadStream(file) });
  for await (const line of rl) {
    const f = fields(line);
    if (!PLAIN_CLASSES.has(f[3]!)) {
      continue;
    }
    const n = normal(f[1]!);
    if (wanted.has(n)) {
      let ids = out.get(n);
      if (ids === undefined) {
        ids = [];
        out.set(n, ids);
      }
      ids.push(Number(f[0]));
    }
  }
  return out;
}

/** The ancestors of a taxon, nearest first, up to the root (1). */
function lineage(id: number, parent: ReadonlyMap<number, number>): number[] {
  const out: number[] = [];
  let at = parent.get(id);
  while (at !== undefined && at !== 1 && !out.includes(at)) {
    out.push(at);
    at = parent.get(at);
  }
  return out;
}

/** The English a family's or subfamily's Latin name makes: Canidae, canid. */
function anglicized(scientific: string, rank: string): string | undefined {
  if (rank === "family" && scientific.endsWith("idae")) {
    return `${scientific.slice(0, -4).toLowerCase()}id`;
  }
  if (rank === "subfamily" && scientific.endsWith("inae")) {
    return `${scientific.slice(0, -4).toLowerCase()}ine`;
  }
  return undefined;
}

/** A taxon's plain words, and why each. */
function namesOf(t: Names, rank: string): [string, string][] {
  const out: [string, string][] = [];
  for (const p of t.plain) {
    if (!isList(p)) {
      out.push([p.toLowerCase(), PLAIN_WHY]);
    }
  }
  for (const p of t.inPart) {
    if (!isList(p)) {
      out.push([p, IN_PART_WHY]);
    }
  }
  const english = anglicized(t.scientific, rank);
  if (english !== undefined) {
    out.push([english, `the English of ${t.scientific}`]);
  }
  if (NAMED_RANKS.has(rank)) {
    out.push([t.scientific.toLowerCase(), `its ${rank}'s scientific name`]);
  }
  for (const p of PLAIN[t.scientific] ?? []) {
    out.push([p, "what the group goes by in English (PLAIN)"]);
  }
  return out;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const at = args.indexOf("--data");
  const data =
    at >= 0
      ? path.resolve(args[at + 1]!)
      : path.join(os.homedir(), ".vizmode", "data", "taxonomy", "taxdump");
  const nodesFile = path.join(data, "nodes.dmp");
  const namesFile = path.join(data, "names.dmp");
  if (!fs.existsSync(nodesFile) || !fs.existsSync(namesFile)) {
    const tar = path.join(path.dirname(data), "taxdump.tar.gz");
    if (!fs.existsSync(tar)) {
      console.log(`fetching NCBI Taxonomy's dump from ${TAXDUMP_URL}`);
      const res = await fetch(TAXDUMP_URL);
      if (!res.ok) {
        throw new Error(`NCBI's taxdump: ${res.status} ${res.statusText}`);
      }
      fs.mkdirSync(path.dirname(tar), { recursive: true });
      fs.writeFileSync(`${tar}.part`, Buffer.from(await res.arrayBuffer()));
      fs.renameSync(`${tar}.part`, tar);
    }
    fs.mkdirSync(data, { recursive: true });
    // Only the two tables, by name, so the archive writes nothing else.
    execFileSync("tar", ["-xzf", tar, "-C", data, "nodes.dmp", "names.dmp"]);
  }
  const { parent, rank } = await readNodes(nodesFile);
  const explain = args.indexOf("--explain");
  const ids =
    explain >= 0 ? args.slice(explain + 1).map(Number) : speciesTaxa();
  const wanted = new Set<number>(ids);
  for (const id of ids) {
    for (const a of lineage(id, parent)) {
      wanted.add(a);
    }
  }
  const names = await readNames(namesFile, wanted);
  // Every other taxon that goes by one of the ancestors' plain names,
  // for `borrowed`.
  const plainOf = new Set<string>();
  for (const [a, t] of names) {
    if (!ids.includes(a)) {
      for (const p of t.plain) {
        plainOf.add(normal(p));
      }
    }
  }
  const named = await readNamed(namesFile, plainOf);
  /**
   * Whether a group's plain name is one of its members' own, as NCBI
   * calls the pheasants' family "turkeys": a name another taxon beneath
   * it goes by, on another branch than the species', which would file
   * a chicken under "turkey".
   */
  const borrowed = (group: number, name: string, species: number): boolean => {
    const mine = new Set([species, ...lineage(species, parent)]);
    return (named.get(normal(name)) ?? []).some(
      (other) =>
        other !== group &&
        !mine.has(other) &&
        lineage(other, parent).includes(group),
    );
  };
  const groupsOf = (id: number): Map<string, string> => {
    const out = new Map<string, string>();
    let aboveClass = false;
    for (const a of lineage(id, parent)) {
      const t = names.get(a);
      const r = rank.get(a) ?? "";
      const passed = aboveClass;
      aboveClass ||= r === "class";
      // A species a taxon belongs to names another animal, not a group:
      // the dog is a subspecies of the wolf, and no answer to "wolf".
      // Above the class, an unranked clade is the tree's own name, and
      // a wide one: Dinosauria would file every bird with a T. rex.
      if (
        t === undefined ||
        SPECIES_RANKS.has(r) ||
        (passed && (r === "clade" || r === "no rank"))
      ) {
        continue;
      }
      for (const [n, why] of namesOf(t, r)) {
        if (why === PLAIN_WHY && borrowed(a, n, id)) {
          continue;
        }
        if (!out.has(n)) {
          out.set(n, `${why}, ${t.scientific} (${a}, ${rank.get(a)})`);
        }
      }
    }
    return out;
  };
  if (explain >= 0) {
    for (const id of ids) {
      console.log(`${id} ${names.get(id)?.scientific ?? "(not in NCBI)"}`);
      for (const [n, why] of groupsOf(id)) {
        console.log(`  ${n}: ${why}`);
      }
    }
    return;
  }
  const table = new Map<number, string[]>();
  const missing: number[] = [];
  for (const id of ids) {
    if (!parent.has(id)) {
      missing.push(id);
      continue;
    }
    table.set(id, [...groupsOf(id).keys()].sort());
  }
  const all = [...new Set([...table.values()].flat())].sort();
  const index = new Map(all.map((n, i) => [n, i]));
  const dated = fs.statSync(nodesFile).mtime.toISOString().slice(0, 10);
  const lines = [
    "/**",
    ` * Generated by scripts/taxa.ts from NCBI Taxonomy (taxdump of ${dated}); do not edit.`,
    " * Run it again when species are added.",
    " *",
    " * The groups each species' taxon belongs to, in plain words: what the",
    " * catalog indexes a species under besides its own names. TAXA maps an",
    " * NCBI Taxonomy id to its groups, as indices into TAXON_NAMES.",
    " */",
    "",
    "export const TAXON_NAMES: readonly string[] = [",
    ...all.map((n) => `  ${JSON.stringify(n)},`),
    "];",
    "",
    "export const TAXA: Readonly<Record<string, readonly number[]>> = {",
    ...[...table].map(
      ([id, ns]) => `  "${id}": [${ns.map((n) => index.get(n)!).join(", ")}],`,
    ),
    "};",
    "",
  ];
  fs.writeFileSync(OUT, lines.join("\n"));
  // The repository's formatter, so the file reads as the rest do.
  execFileSync("pnpm", ["exec", "oxfmt", OUT], { stdio: "inherit" });
  console.log(
    `${path.relative(process.cwd(), OUT)}: ${table.size} of ${ids.length} taxa, ${all.length} group names, ${fs.statSync(OUT).size} bytes${missing.length > 0 ? `; not in NCBI Taxonomy: ${missing.join(", ")}` : ""}`,
  );
}

await main();
