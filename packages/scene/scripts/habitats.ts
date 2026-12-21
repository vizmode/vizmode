/**
 * Where the species live that have no account in the Animal Diversity
 * Web, or one that names no habitat, as a source of their own species
 * says it: a flora's entry, an encyclopedia article or a paper. Read by
 * ways.ts as an account is, and held to the same rule (accounts.ts): a
 * source of the species, never of its genus or of all its kind. A species
 * whose sources say nothing of where it lives, or say it in no word of
 * the glossary, has no entry.
 *
 * Each says what the source is `of`, by its scientific name, which must be
 * the species' own; quotes what it `says`; and gives the account keywords
 * that say the same (WORDS and WHERE in accounts.ts), with the regions
 * where a keyword is read by region.
 */

export interface Habitat {
  /** The species the source is of, by its scientific name. */
  readonly of: string;
  readonly url: string;
  /** What the source says, in its words. */
  readonly says: string;
  readonly keywords: readonly string[];
}

export const HABITATS: Readonly<Record<string, Habitat>> = {
  amoeba: {
    of: "Amoeba proteus",
    url: "https://en.wikipedia.org/wiki/Amoeba_proteus",
    says: "A. proteus inhabits freshwater environments",
    keywords: ["freshwater"],
  },
  bull_kelp: {
    of: "Nereocystis luetkeana",
    url: "https://linnet.geog.ubc.ca/Atlas/Atlas.aspx?sciname=Nereocystis+luetkeana&NoTransfer=1",
    says: "Bathymetry: mostly subtidal to about 17 meters (56 feet); rarely extreme low intertidal",
    keywords: ["saltwater or marine"],
  },
  common_duckweed: {
    of: "Lemna minor",
    url: "https://gobotany.nativeplanttrust.org/species/lemna/minor/",
    says: "Lacustrine (in lakes or ponds), riverine (in rivers or streams)",
    keywords: ["lakes and ponds", "rivers and streams"],
  },
  common_haircap_moss: {
    of: "Polytrichum commune",
    url: "https://en.wikipedia.org/wiki/Polytrichum_commune",
    says: "It typically grows in bogs, wet heathland and along forest streams.",
    keywords: ["bog"],
  },
  common_puffball: {
    of: "Lycoperdon perlatum",
    url: "https://en.wikipedia.org/wiki/Lycoperdon_perlatum",
    says: "Typical habitats include woods, grassy areas, and along roads. […] In North America, where it is considered the most common puffball species, it ranges from Alaska to Mexico […] it has been reported from Africa, […] Europe",
    // Grassland is read by where it is (WHERE): the north's, not
    // Africa's savanna, where it is only said to have been reported.
    keywords: ["forest", "savanna or grassland", "nearctic", "palearctic"],
  },
  english_oak: {
    of: "Quercus robur",
    url: "https://www.woodlandtrust.org.uk/trees-woods-and-wildlife/british-trees/a-z-of-british-trees/english-oak/",
    says: "It is especially common in deciduous woods in southern and central Britain.",
    keywords: ["forest"],
  },
  euglena_gracilis: {
    of: "Euglena gracilis",
    url: "https://en.wikipedia.org/wiki/Euglena_gracilis",
    says: "Euglena gracilis is commonly found in freshwater ponds and Sphagnum bogs with high amounts of nitrogenous matter.",
    keywords: ["lakes and ponds", "bog"],
  },
  fly_agaric: {
    of: "Amanita muscaria",
    url: "https://en.wikipedia.org/wiki/Amanita_muscaria",
    says: "native to conifer and deciduous woodlands throughout the temperate and boreal regions of the Northern Hemisphere",
    keywords: ["forest"],
  },
  giant_kelp: {
    of: "Macrocystis pyrifera",
    url: "https://en.wikipedia.org/wiki/Macrocystis_pyrifera",
    says: "Giant kelp is common along the coast of the northeastern Pacific Ocean",
    keywords: ["saltwater or marine", "coastal"],
  },
  highbush_blueberry: {
    of: "Vaccinium corymbosum",
    url: "https://gobotany.nativeplanttrust.org/species/vaccinium/corymbosum/",
    says: "Bogs, fens, forests, shores of rivers or lakes, swamps, woodlands",
    keywords: ["bog", "forest", "swamp"],
  },
  lions_mane_jellyfish: {
    of: "Cyanea capillata",
    url: "https://en.wikipedia.org/wiki/Lion%27s_mane_jellyfish",
    says: "Its range is confined to cold, boreal waters of the Arctic, northern Atlantic, and northern Pacific Oceans.",
    keywords: ["polar", "arctic ocean", "saltwater or marine"],
  },
  moth_orchid: {
    of: "Phalaenopsis amabilis",
    url: "https://orchids.naturalis.nl/linnaeus_ng/app/views/species/taxon.php?id=17258",
    says: "Epiphyte in lowland forest; 50 to 900 m.",
    keywords: ["forest"],
  },
  paramecium: {
    of: "Paramecium caudatum",
    url: "https://en.wikipedia.org/wiki/Paramecium_caudatum",
    says: "The species is very common, and widespread in marine, brackish and freshwater environments.",
    keywords: ["saltwater or marine", "freshwater"],
  },
  penny_bun: {
    of: "Boletus edulis",
    url: "https://en.wikipedia.org/wiki/Boletus_edulis",
    says: "In California, porcini have been collected in a variety of forests",
    keywords: ["forest"],
  },
  raffles_pitcher_plant: {
    of: "Nepenthes rafflesiana",
    url: "https://www.nparks.gov.sg/florafaunaweb/flora/1/4/1459",
    says: "Tropical lowland peat swamp forests, secondary rainforests and other damp degraded areas",
    keywords: ["rainforest", "forest", "swamp"],
  },
  saguaro: {
    of: "Carnegiea gigantea",
    url: "https://www.nps.gov/sagu/learn/nature/saguaro.htm",
    says: "The saguaro cactus, Carnegiea gigantea, only grows in the Sonoran Desert",
    keywords: ["desert or dune"],
  },
  scots_pine: {
    of: "Pinus sylvestris",
    url: "https://en.wikipedia.org/wiki/Pinus_sylvestris",
    says: "The species is mainly found on poorer, sandy soils, rocky outcrops, peat bogs or close to the forest limit. […] It forms either pure forests or mixes with Norway spruce",
    keywords: ["bog", "forest"],
  },
  venus_flytrap: {
    of: "Dionaea muscipula",
    url: "https://en.wikipedia.org/wiki/Venus_flytrap",
    says: "it is native only to the coastal bogs of North and South Carolina in the United States",
    keywords: ["bog", "coastal"],
  },
  water_bear: {
    of: "Hypsibius exemplaris",
    url: "https://doi.org/10.1371/journal.pone.0261485",
    says: "Fine sand and pond sediments are natural habitats for freshwater tardigrades including Hys. exemplaris",
    keywords: ["lakes and ponds"],
  },
  white_water_lily: {
    of: "Nymphaea alba",
    url: "https://nzflora.info/factsheet/taxon/Nymphaea-alba.html",
    says: "Growing in a deep mud/silt substrate in stagnant waters of sheltered bays of lakes, ponds, drains and slow-flowing streams",
    keywords: ["lakes and ponds", "rivers and streams"],
  },
};
