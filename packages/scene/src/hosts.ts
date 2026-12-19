/**
 * What a germ lives on or in, and what it does there: the hosts of each
 * virus and parasite drawn, and the signs of what it does to them, in the
 * words of a source on that germ itself (notebooks/assets.md, "What a germ
 * infects"). A host is no name of the germ: the tobacco mosaic virus is
 * not a tomato, and "parts of a tomato" asks for the plant. The catalog
 * counts a host only where a question meets the germ by something else
 * too, its name, its kind or a sign, and the germ is then what is asked
 * about, as a condition is in a figure of the body. They are applied when
 * the index is built, and are never in the asset.
 *
 * One that lives inside its hosts, as a source says in its own words
 * (`within`), lives where they do: a list of the places its species is
 * found is the range of its hosts, and is not read as where it lives
 * (scripts/ways.ts).
 */

/** A source's sentences, word for word, "…" where one is left out. */
export interface Said {
  readonly url: string;
  readonly says: string;
}

export interface Hosts {
  /**
   * What the sources are about, one of the germ's own names: the germ, or
   * the disease it is named for, as rabies is the rabies virus's.
   */
  readonly of: string;
  readonly sources: readonly Said[];
  /** Whole living things it lives on or in, each in a source's words. */
  readonly hosts: readonly string[];
  /** What it does to them, each in a source's words. */
  readonly signs?: readonly string[];
  /** Where it lives inside them, in a source's words, if a source says so. */
  readonly within?: string;
}

export const HOSTS: Readonly<Record<string, Hosts>> = {
  bacteriophage_lambda: {
    of: "lambda phage",
    sources: [
      {
        url: "https://en.wikipedia.org/wiki/Lambda_phage",
        says: "Lambda phage … is a bacterial virus … that infects the bacterial species Escherichia coli (E. coli).",
      },
    ],
    hosts: ["Escherichia coli", "E. coli", "bacterial"],
  },
  bacteriophage_t4: {
    of: "bacteriophage T4",
    sources: [
      {
        url: "https://en.wikipedia.org/wiki/Escherichia_virus_T4",
        says: "Escherichia virus T4 is a species of bacteriophages that infects Escherichia coli bacteria.",
      },
    ],
    hosts: ["Escherichia coli", "bacteria"],
  },
  cat_flea: {
    of: "cat flea",
    sources: [
      {
        url: "https://en.wikipedia.org/wiki/Cat_flea",
        says: "C. felis most commonly parasitises cats but also dogs, humans, livestock, and some wild mammals.",
      },
    ],
    hosts: ["cats", "dogs", "humans", "livestock", "mammals"],
  },
  hiv_1: {
    of: "HIV",
    sources: [
      {
        url: "https://en.wikipedia.org/wiki/HIV",
        says: "HIV infects vital cells in the human immune system, such as helper T cells.",
      },
    ],
    hosts: ["human"],
    within: "cells in the human immune system",
  },
  influenza_a_virus: {
    of: "influenza A",
    sources: [
      {
        url: "https://en.wikipedia.org/wiki/Influenza_A_virus",
        says: "Influenza A virus, or IAV, is a pathogen with strains that cause seasonal flu in humans; it can also infect birds and some mammals. Strains of IAV circulate constantly in bats, pigs, horses, and dogs, while other mammals may be infected occasionally. Bird-adapted strains of the virus can be asymptomatic in some aquatic birds but lethal if they spread to other species, such as chickens.",
      },
    ],
    hosts: [
      "humans",
      "birds",
      "mammals",
      "bats",
      "pigs",
      "horses",
      "dogs",
      "chickens",
    ],
  },
  plasmodium_falciparum: {
    of: "Plasmodium falciparum",
    sources: [
      {
        url: "https://en.wikipedia.org/wiki/Plasmodium_falciparum",
        says: "Humans are the intermediate hosts in which asexual reproduction occurs … female anopheline mosquitoes are the definitive hosts harbouring the sexual reproduction stage.",
      },
      {
        url: "https://en.wikipedia.org/wiki/Plasmodium_falciparum",
        says: "The parasite forms a parasitophorous vacuole, to allow for its development inside the erythrocyte.",
      },
    ],
    hosts: ["humans", "mosquitoes"],
    within: "inside the erythrocyte",
  },
  pork_tapeworm: {
    of: "pork tapeworm",
    sources: [
      {
        url: "https://animaldiversity.org/accounts/Taenia_solium/",
        says: "The preadult tapeworm and adult tapeworm can be found in the small intestine of a human host. … The habitat of the oncosphere is the gut and tissue of the pig host and continues its life stage in the muscle and brain of the pig in the cysticercus stage.",
      },
    ],
    hosts: ["human", "pig"],
    within: "in the small intestine of a human host",
  },
  rabies_virus: {
    of: "rabies",
    sources: [
      {
        url: "https://en.wikipedia.org/wiki/Rabies_virus",
        says: "… infected vampire bats could transmit rabies to humans and other animals. … In the wild it has been found infecting many mammalian species.",
      },
      {
        url: "https://en.wikipedia.org/wiki/Rabies",
        says: "Rabies is a viral disease that causes inflammation of the brain in humans and other mammals. … Globally, dogs are the most common animal involved. … Other sources of rabies in humans include bats, monkeys, raccoons, foxes, skunks, cattle, wolves, coyotes, cats, …",
      },
    ],
    hosts: [
      "vampire bats",
      "bats",
      "humans",
      "mammalian",
      "mammals",
      "dogs",
      "monkeys",
      "raccoons",
      "foxes",
      "skunks",
      "cattle",
      "wolves",
      "coyotes",
      "cats",
    ],
  },
  sars_cov_2: {
    of: "SARS-CoV-2",
    sources: [
      {
        url: "https://en.wikipedia.org/wiki/SARS-CoV-2",
        says: "Bats are considered the most likely natural reservoir of SARS-CoV-2. Studies have identified a range of animals—such as cats, ferrets, hamsters, non-human primates, minks, tree shrews, raccoon dogs, fruit bats, and rabbits—that are susceptible and permissive to SARS-CoV-2 infection.",
      },
    ],
    hosts: [
      "bats",
      "cats",
      "ferrets",
      "hamsters",
      "primates",
      "minks",
      "tree shrews",
      "raccoon dogs",
      "fruit bats",
      "rabbits",
    ],
  },
  tobacco_mosaic_virus: {
    of: "tobacco mosaic virus",
    sources: [
      {
        url: "https://en.wikipedia.org/wiki/Tobacco_mosaic_virus",
        says: 'It is known to infect members of nine plant families, and at least 125 individual species, including tobacco, tomato, pepper (all members of the Solanaceae), cucumbers, a number of ornamental flowers, and beans. The first symptom of this virus disease is a light green coloration between the veins of young leaves. This is followed quickly by the development of a "mosaic" or mottled pattern of light and dark green areas in the leaves. Rugosity may also be seen where the infected plant leaves display small localized random wrinkles. Infected leaves may be crinkled, puckered, or elongated.',
      },
    ],
    hosts: ["tobacco", "tomato", "pepper", "cucumbers", "beans"],
    signs: ["mottled", "mosaic", "wrinkles", "crinkled", "puckered"],
  },
};
