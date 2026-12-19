/**
 * Writes src/ways.ts, where each species lives and how it gets its food,
 * in the words people ask by, for the catalog's search (notebooks/assets.md,
 * "Measured by what people ask"):
 *
 *     node packages/scene/scripts/ways.ts [--data <dir>]
 *
 * "What eats what in a pond" and "animals that hibernate" name no species,
 * and no name or kind of one says it. The Animal Diversity Web does: each
 * of its accounts lists its species' habitats, its food and how it behaves
 * as keywords of a fixed glossary, each linked to its meaning. This reads
 * those keywords from the account each spec cites, or the one under its
 * scientific name, and writes the plain words of the ones people ask by
 * (WORDS). Only an account of a species is read so (accounts.ts). They are
 * applied when the index is built, as a species' kinds are (taxa.ts), and
 * are never in the asset. Run it again when species are added: a species
 * with no account, as plants have none, has no words.
 *
 * The accounts are kept as they came in --data (by default
 * ~/.vizmode/data/adw), and one missing there is fetched, one at a time.
 * They are only read as text.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { TAXA, TAXON_NAMES } from "../src/taxa.ts";
import { keywordsOf } from "./accounts.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SPECS = path.join(HERE, "..", "rigs", "specs");
const OUT = path.join(HERE, "..", "src", "ways.ts");
const ACCOUNTS = "https://animaldiversity.org/accounts/";

/** What a keyword of an account says, in the words it is asked for by. */
const WORDS: Readonly<Record<string, string>> = {
  "lakes and ponds": "pond lake freshwater",
  "rivers and streams": "river stream freshwater",
  "saltwater or marine": "ocean sea marine",
  pelagic: "ocean sea marine",
  reef: "reef ocean sea marine",
  coastal: "coast seashore",
  "intertidal or littoral": "seashore tidepool",
  "desert or dune": "desert",
  rainforest: "rainforest jungle",
  forest: "forest woodland",
  mountains: "mountain",
  caves: "cave",
  urban: "city",
  tundra: "tundra",
  hibernation: "hibernate hibernation hibernating",
  migratory: "migrate migration migrating",
  nocturnal: "nocturnal night",
  fossorial: "burrow burrowing",
  // "Carnivores" names the order, as NCBI does, and its species answer it.
  carnivore: "predator hunter",
  piscivore: "predator hunter",
  insectivore: "predator hunter",
  herbivore: "herbivore",
  omnivore: "omnivore",
  scavenger: "scavenger",
  "filter-feeding": "filter feeder",
  pollinates: "pollinator pollinate pollination",
  metamorphosis: "metamorphosis",
};

/**
 * Keywords whose plain words hang on where in the world it lives, by its
 * account's regions: the ice of one pole has no penguins, and a grassland
 * is a savanna in Africa.
 */
const WHERE: readonly {
  readonly keyword: string;
  readonly region: string;
  readonly words: string;
}[] = [
  ...["nearctic", "palearctic", "arctic ocean", "holarctic"].map((region) => ({
    keyword: "polar",
    region,
    words: "arctic polar",
  })),
  { keyword: "polar", region: "antarctica", words: "antarctic polar" },
  {
    keyword: "savanna or grassland",
    region: "ethiopian",
    words: "savanna africa african",
  },
  { keyword: "savanna or grassland", region: "nearctic", words: "grassland" },
  { keyword: "savanna or grassland", region: "palearctic", words: "grassland" },
];

interface Spec {
  readonly name: string;
  readonly terms: Readonly<Record<string, readonly string[]>>;
  readonly cites: readonly { readonly source: string; readonly url: string }[];
}

const at = process.argv.indexOf("--data");
const DATA =
  at > 0
    ? process.argv[at + 1]!
    : path.join(os.homedir(), ".vizmode", "data", "adw");

/** The page at a species' account, kept or fetched. */
function accountOf(s: Spec): string {
  const file = path.join(DATA, `${s.name}.html`);
  if (!fs.existsSync(file)) {
    const cited = s.cites.find(
      (c) => c.source === "adw" && c.url.startsWith(ACCOUNTS),
    );
    const scientific = s.terms.scientific?.[0]?.split(" ").slice(0, 2);
    const url = cited?.url ?? `${ACCOUNTS}${scientific?.join("_")}/`;
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(
      file,
      execFileSync("curl", ["-sL", "-m", "60", url], {
        maxBuffer: 64 * 1024 * 1024,
      }),
    );
  }
  return fs.readFileSync(file, "utf8");
}

/** The word for an animal's backbone or the want of one, by its taxon. */
function backbone(s: Spec): string | undefined {
  const groups = (s.terms.ncbitaxon ?? [])
    .flatMap((t) => TAXA[t.replace(/^NCBITaxon:/, "")] ?? [])
    .map((i) => TAXON_NAMES[i]!);
  // Every chordate here has one, and nothing else does.
  return !groups.includes("animals")
    ? undefined
    : groups.includes("chordates")
      ? "vertebrate"
      : "invertebrate";
}

const ways = new Map<string, string[]>();
for (const f of fs.readdirSync(SPECS).sort()) {
  const spec = JSON.parse(fs.readFileSync(path.join(SPECS, f), "utf8")) as Spec;
  const said = keywordsOf(accountOf(spec));
  const words = new Set<string>();
  for (const k of said) {
    for (const w of (WORDS[k] ?? "").split(" ")) {
      words.add(w);
    }
  }
  for (const { keyword, region, words: ws } of WHERE) {
    if (said.has(keyword) && said.has(region)) {
      for (const w of ws.split(" ")) {
        words.add(w);
      }
    }
  }
  const spine = backbone(spec);
  if (spine !== undefined) {
    words.add(spine);
  }
  words.delete("");
  if (words.size > 0) {
    ways.set(spec.name, [...words].sort());
  }
}

const all = [...new Set([...ways.values()].flat())].sort();
const lines = [...ways].map(
  ([name, ws]) => `  ${name}: [${ws.map((w) => all.indexOf(w)).join(", ")}],`,
);
fs.writeFileSync(
  OUT,
  `/**
 * Generated by scripts/ways.ts from the Animal Diversity Web's accounts;
 * do not edit. Run it again when species are added.
 *
 * Where each species lives and how it gets its food, in plain words: what
 * the catalog indexes a species under besides its names and its kinds.
 * WAYS maps a species to its words, as indices into WAY_WORDS.
 */

export const WAY_WORDS: readonly string[] = ${JSON.stringify(all, null, 2)};

export const WAYS: Readonly<Record<string, readonly number[]>> = {
${lines.join("\n")}
};
`,
);
console.log(`${ways.size} species, ${all.length} words`);
