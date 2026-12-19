/**
 * Reads an account of the Animal Diversity Web, kept as it came, for what
 * its keywords say of a species (ways.ts), and a source of a species with
 * no account the same way (habitats.ts).
 */

import type { Habitat } from "./habitats.ts";

/** The lists of an account that say where and how its species lives. */
export const READ: ReadonlySet<string> = new Set([
  "Biogeographic Regions",
  "Other Geographic Terms",
  "Habitat Regions",
  "Terrestrial Biomes",
  "Aquatic Biomes",
  "Other Habitat Features",
  "Key Behaviors",
  "Primary Diet",
  "Foraging Behavior",
  "Ecosystem Impact",
  "Development - Life Cycle",
]);

/** The lists of those that say where in the world it is found. */
export const PLACES: ReadonlySet<string> = new Set([
  "Biogeographic Regions",
  "Other Geographic Terms",
  "Habitat Regions",
  "Terrestrial Biomes",
  "Aquatic Biomes",
  "Other Habitat Features",
]);

/** What a keyword of an account says, in the words it is asked for by. */
export const WORDS: Readonly<Record<string, string>> = {
  "lakes and ponds": "pond lake freshwater",
  "rivers and streams": "river stream freshwater",
  "saltwater or marine": "ocean sea marine",
  pelagic: "ocean sea marine",
  reef: "reef ocean sea marine",
  coastal: "coast seashore",
  "intertidal or littoral": "seashore tidepool",
  freshwater: "freshwater",
  bog: "bog",
  swamp: "swamp",
  "desert or dune": "desert",
  rainforest: "rainforest jungle",
  forest: "forest woodland woods",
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
export const WHERE: readonly {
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

/** The rank of what an account is of, as its page says: "Species". */
export function rankOf(html: string): string | undefined {
  return /<h1 class="rank--(\w+)"/.exec(html)?.[1];
}

/**
 * The keywords of an account's lists that are read; none unless the
 * account is of a species. A genus's, a family's or a phylum's lists
 * wherever any of it lives: the water bears' has every habitat there is,
 * and says nothing of one water bear.
 */
export function keywordsOf(
  html: string,
  read: ReadonlySet<string> = READ,
): Set<string> {
  const out = new Set<string>();
  if (rankOf(html) !== "Species") {
    return out;
  }
  for (const [, list] of html.matchAll(
    /<ul class="keywords[^"]*">(.*?)<\/ul>/gs,
  )) {
    const head = /keywords-header">\s*(.*?)\s*<\/li>/s.exec(list!)?.[1];
    if (head === undefined || !READ.has(head) || !read.has(head)) {
      continue;
    }
    for (const [, item] of list!.matchAll(/<li>(.*?)<\/li>/gs)) {
      const word =
        /<a[^>]*>\s*(.*?)\s*<\/a>/s.exec(item!)?.[1] ??
        /<span>\s*(.*?)\s*<\/span>/s.exec(item!)?.[1];
      if (word !== undefined) {
        out.add(word.replace(/\s+/g, " "));
      }
    }
  }
  return out;
}

/**
 * The keywords a source of a species with no account gives it, held to
 * an account's rule: it must be of the species, by its scientific name,
 * and say it in the glossary's keywords.
 */
export function habitatKeywordsOf(
  h: Habitat,
  scientific: string | undefined,
): Set<string> {
  if (h.of !== scientific) {
    throw new Error(
      `a habitat's source is of ${h.of}, not of the species, ${scientific ?? "unnamed"}`,
    );
  }
  for (const k of h.keywords) {
    if (
      WORDS[k] === undefined &&
      !WHERE.some((w) => w.keyword === k || w.region === k)
    ) {
      throw new Error(`"${k}" is no keyword that is read`);
    }
  }
  return new Set(h.keywords);
}
