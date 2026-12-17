/**
 * Assets: the subjects a form draws by name, as Anatomy draws a figure
 * (PLAN.md, "The encyclopedia of visuals"; notebooks/assets.md). An
 * asset is data, never code, and every version of one is an immutable
 * object named by a digest of its bytes, so a version once published
 * draws the same for good.
 *
 * The contract is what every family shares: a name for good, a family
 * and kind, parts with stable keys, plain names and the source's own
 * terms, views, sides, sources with their license and credit,
 * provenance and standing. A family's drawing is its `body`, which only
 * its form reads (atlas.ts reads anatomy's).
 *
 * A story pins the version of each asset it draws when it first draws
 * it, as a beat pins its library version (AssetTable, kept on every
 * beat as its pictures are), so a story already made never changes
 * when a new version is published, unless it is edited to take it.
 * Beats committed before stories pinned anything draw the versions
 * the migration made of the figures they could name (LEGACY_PINS).
 *
 * Pure and small: no evaluator, so a viewer, the core and the scripts
 * read it alone (`@vizmode/scene/catalog`).
 */

import { LEGACY_PINS } from "./catalog-legacy.ts";

export { LEGACY_PINS };

/** The contract's format, which every asset object states. */
export const ASSET_FORMAT = 1;

/** An asset's name: lower case, a letter first, words joined by "_". */
export const ASSET_NAME = /^[a-z][a-z0-9_]{0,63}$/;

/**
 * A part's key: an asset name's form, or the drawing's own camel case,
 * as a body plan keys its parts ("legFront").
 */
export const PART_KEY = /^[a-z][A-Za-z0-9_]{0,63}$/;

/**
 * A version: the first 16 hex digits of the SHA-256 of the object's
 * bytes, as a player's chunks are named (packages/viewer's
 * build-chunks.ts), so the same check reads both.
 */
export const ASSET_VERSION = /^[0-9a-f]{16}$/;

/**
 * An asset's file, as every host serves it beneath `/catalog/`, and as
 * the in-chat view asks for it through its host: "knee/1a2b3c4d5e6f7a8b.json".
 */
export const ASSET_FILE = /^([a-z][a-z0-9_]{0,63})\/([0-9a-f]{16})\.json$/;

/** Where hosts serve asset files, on the site and on this computer. */
export const CATALOG_PATH = "/catalog/";

/** An asset's file: its name and version. */
export function assetFile(name: string, version: string): string {
  return `${name}/${version}.json`;
}

/** The name and version an asset file names, or undefined. */
export function parseAssetFile(
  file: string,
): { readonly name: string; readonly version: string } | undefined {
  const m = ASSET_FILE.exec(file);
  return m === null ? undefined : { name: m[1]!, version: m[2]! };
}

/** The body's sides, for an asset drawn for each side of the body. */
export type Side = "right" | "left";

/**
 * A source an asset was made from, with the license it is used under
 * and the credit that license asks for. A story that draws the asset
 * lists it among its sources, by `id`, cited or not.
 */
export interface AssetSource {
  readonly id: string;
  readonly title: string;
  readonly by: string;
  readonly url: string;
  /** The license's short name, "CC BY 4.0". */
  readonly license: string;
  /** What of it the story used, as the sources list says it. */
  readonly note: string;
}

/** A part of an asset, keyed for good: "heart.aorta". */
export interface AssetPart {
  readonly key: string;
  /** What a patient, or anyone, calls it. */
  readonly name: string;
  /** The family's grouping of the part, which its form colors by. */
  readonly system?: string;
  /**
   * The source vocabularies' own terms, by vocabulary: anatomy's FMA
   * concepts, `{"fma": ["FMA7088"]}`, and a cell's Cell Ontology types,
   * `{"cl": ["CL:0000182"]}`, which FMA has no concept for: the
   * vocabularies of TERMS.
   */
  readonly terms?: Readonly<Record<string, readonly string[]>>;
}

/** A named point of an asset, which a story may point at. */
export interface AssetAnchor {
  readonly key: string;
  readonly name: string;
  /** The part it belongs to, if one. */
  readonly part?: string;
}

/** Who made an asset and who checked it, and when (YYYY-MM-DD). */
export interface Provenance {
  readonly made: { readonly by: string; readonly at: string };
  readonly checked?: readonly {
    readonly by: string;
    readonly at: string;
    /** What was checked, in a few words. */
    readonly how: string;
  }[];
}

/**
 * Where an asset stands: made and not yet checked, checked, or kept
 * only for the stories that pin it, and offered to no new one.
 */
export type Standing = "draft" | "checked" | "retired";

/** What every asset states, whatever its family. */
export interface AssetHead {
  readonly format: typeof ASSET_FORMAT;
  readonly name: string;
  /** The family that draws it, "anatomy", and what kind it is there. */
  readonly family: string;
  readonly kind: string;
  readonly title: string;
  /** The views it is drawn from: "front", "lateral", "section". */
  readonly views: readonly string[];
  /** For an asset drawn for each side of the body, which. */
  readonly sides?: readonly Side[];
  /** The body's regions it shows: "thorax", "lower limb". */
  readonly regions?: readonly string[];
  /** The body's systems it shows: "cardiovascular", "skeletal". */
  readonly systems?: readonly string[];
  /**
   * The asset's own terms, by vocabulary, as a part has its own: a
   * species' plain names, its scientific name and its NCBI Taxonomy id,
   * `{"common": ["red fox"], "scientific": ["Vulpes vulpes"],
   * "ncbitaxon": ["NCBITaxon:9627"]}`.
   */
  readonly terms?: Readonly<Record<string, readonly string[]>>;
  readonly parts: readonly AssetPart[];
  readonly anchors?: readonly AssetAnchor[];
  readonly sources: readonly AssetSource[];
  readonly provenance: Provenance;
  readonly standing: Standing;
  /** The version this one was made to follow, if one. */
  readonly follows?: string;
}

/** An asset object: its head, and its family's drawing. */
export interface Asset<B = unknown> extends AssetHead {
  readonly body: B;
}

/**
 * The version of an asset a story draws, and the sources it owes for
 * it, which a viewer lists before the asset has loaded.
 */
export interface AssetPin {
  readonly version: string;
  readonly sources: readonly string[];
}

/** A story's assets, by name: what each beat draws with. */
export type AssetTable = Readonly<Record<string, AssetPin>>;

/**
 * The vocabularies a part's terms come from, each with the form of its
 * ids: the Foundational Model of Anatomy's concepts, and the Cell
 * Ontology's cell types.
 */
export const TERMS: Readonly<Record<string, RegExp>> = {
  fma: /^FMA\d+$/,
  cl: /^CL:\d{7}$/,
};

/** What is wrong with a part's terms, each problem one sentence. */
function termProblems(key: string, terms: unknown): string[] {
  if (typeof terms !== "object" || terms === null || Array.isArray(terms)) {
    return [`the part "${key}" gives its "terms" by vocabulary`];
  }
  const out: string[] = [];
  for (const [v, ids] of Object.entries(terms)) {
    const form = TERMS[v];
    if (form === undefined) {
      out.push(
        `the part "${key}" names terms of "${v}", not one of ${Object.keys(TERMS).join(", ")}`,
      );
    } else if (
      !Array.isArray(ids) ||
      ids.length === 0 ||
      !ids.every((id) => typeof id === "string" && form.test(id))
    ) {
      out.push(
        `the part "${key}" lists its "${v}" terms as ids of the form ${form.source}`,
      );
    }
  }
  return out;
}

/**
 * The sources assets are made from, by id: what a story's sources list
 * shows for each. An asset names its sources in full, and publishing
 * checks that it names them as here, so the credit a viewer shows is
 * the one the asset carries.
 */
export const SOURCES: Readonly<Record<string, AssetSource>> = {
  bodyparts3d: {
    id: "bodyparts3d",
    title: "BodyParts3D",
    by: "The Database Center for Life Science",
    url: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/",
    license: "CC BY 4.0",
    note: "the anatomy figures, adapted; CC BY 4.0",
  },
  hra: {
    id: "hra",
    title: "Human Reference Atlas, 3D reference organs",
    by: "HuBMAP, NIH Common Fund",
    url: "https://humanatlas.io/3d-reference-library",
    license: "CC BY 4.0",
    note: "the anatomy figures, adapted; CC BY 4.0",
  },
  hra_ftu: {
    id: "hra_ftu",
    title: "Human Reference Atlas, 2D functional tissue units",
    by: "HuBMAP, NIH Common Fund",
    url: "https://humanatlas.io/2d-ftu-illustrations",
    license: "CC BY 4.0",
    note: "the tissue figures, adapted; CC BY 4.0",
  },
  // A species' proportions and colors are facts read from its account,
  // with the page and the numbers in the asset's own cites; no text or
  // picture of the source is copied.
  adw: {
    id: "adw",
    title: "Animal Diversity Web",
    by: "University of Michigan Museum of Zoology",
    url: "https://animaldiversity.org",
    license: "facts cited",
    note: "the animals' measurements and coloring, from its species accounts",
  },
  wikipedia: {
    id: "wikipedia",
    title: "Wikipedia",
    by: "Wikipedia contributors",
    url: "https://en.wikipedia.org",
    license: "facts cited",
    note: "the animals' shapes and markings, from its species articles",
  },
  marlin: {
    id: "marlin",
    title: "MarLIN, the Marine Life Information Network",
    by: "The Marine Biological Association of the UK",
    url: "https://www.marlin.ac.uk",
    license: "facts cited",
    note: "the animals' measurements and coloring, from its species accounts",
  },
  mayer_1910: {
    id: "mayer_1910",
    title: "Medusae of the World, volume 3: the Scyphomedusae",
    by: "Alfred Goldsborough Mayer, Carnegie Institution of Washington, 1910",
    url: "https://archive.org/details/medusaeofworld03mayo",
    license: "public domain",
    note: "jellyfish measured and described; facts cited",
  },
  morandini_marques_2010: {
    id: "morandini_marques_2010",
    title: "Revision of the genus Chrysaora Péron & Lesueur, 1810",
    by: "André C. Morandini and Antonio C. Marques, Zootaxa 2464, 2010",
    url: "https://treatment.plazi.org/id/03FE87DAFF9E252FFF0BFC6CFF544594",
    license: "facts cited",
    note: "sea nettles measured and described",
  },
  efauna_bc: {
    id: "efauna_bc",
    title: "E-Fauna BC: Electronic Atlas of the Fauna of British Columbia",
    by: "Department of Geography, University of British Columbia",
    url: "https://linnet.geog.ubc.ca/efauna/",
    license: "facts cited",
    note: "earthworms measured and described, after Reynolds 1977, The Earthworms of Ontario",
  },
  fox_iao: {
    id: "fox_iao",
    title: "Invertebrate Anatomy OnLine",
    by: "Richard Fox, Lander University",
    url: "https://lanwebs.lander.edu/faculty/rsfox/invertebrates/",
    license: "facts cited",
    note: "the worms' inner anatomy, from its dissection guides",
  },
  quillin_1999: {
    id: "quillin_1999",
    title:
      "Kinematic scaling of locomotion by hydrostatic animals: ontogeny of peristaltic crawling by the earthworm Lumbricus terrestris",
    by: "Kim J. Quillin, Journal of Experimental Biology 202: 661-674, 1999",
    url: "https://doi.org/10.1242/jeb.202.6.661",
    license: "facts cited",
    note: "an earthworm's crawl measured; facts cited",
  },
  satkauskiene_2022: {
    id: "satkauskiene_2022",
    title:
      "The present state of the leech fauna (Annelida: Hirudinea) in Lithuania",
    by: "Ingrida Šatkauskienė and Jurgita Rutkauskaitė-Sucilienė, Zootaxa 5115, 2022",
    url: "https://doi.org/10.11646/zootaxa.5115.1.3",
    license: "facts cited",
    note: "leeches measured and described",
  },
  colin_2013: {
    id: "colin_2013",
    title: "Propulsion and maneuvering in cubomedusae",
    by: "Sean P. Colin and others, PLOS ONE 8(2): e56393, 2013",
    url: "https://doi.org/10.1371/journal.pone.0056393",
    license: "CC BY 4.0",
    note: "a box jellyfish's bell measured as it swims; facts cited",
  },
  magnusdottir_2018: {
    id: "magnusdottir_2018",
    title:
      "Shell morphology and color of the subtidal whelk Buccinum undatum exhibit fine-scaled spatial patterns",
    by: "Hildur Magnúsdóttir and others, Ecology and Evolution 8(9): 4552-4563, 2018",
    url: "https://doi.org/10.1002/ece3.4015",
    license: "CC BY 4.0",
    note: "whelks' shells measured; facts cited",
  },
  heekenda_2020: {
    id: "heekenda_2020",
    title:
      "Phenotypic and genetic identification of Mercenaria mercenaria, Mercenaria campechiensis, and their hybrids",
    by: "Erangi J. Heekenda, James D. Austin, Zhe Zhang and Huiping Yang, Journal of Shellfish Research 39(3): 535-546, 2020",
    url: "https://doi.org/10.2983/035.039.0304",
    license: "facts cited",
    note: "hard clams' shells measured",
  },
  alunno_bruscia_2001: {
    id: "alunno_bruscia_2001",
    title:
      "Shell allometry and length-mass-density relationship for Mytilus edulis in an experimental food-regulated situation",
    by: "Marianne Alunno-Bruscia, Edwin Bourget and Marcel Fréchette, Marine Ecology Progress Series 219: 177-188, 2001",
    url: "https://doi.org/10.3354/meps219177",
    license: "facts cited",
    note: "blue mussels' shells measured",
  },
  marelli_1997: {
    id: "marelli_1997",
    title:
      "Systematic relationships among Florida populations of Argopecten irradians (Lamarck, 1819)",
    by: "Dan C. Marelli and others, The Nautilus 110(2): 31-41, 1997",
    url: "https://www.vliz.be/imisdocs/publications/ocrd/284546.pdf",
    license: "facts cited",
    note: "bay scallops' shells measured, with Clarke's 1965 measures of the subspecies",
  },
  mortensen_1927: {
    id: "mortensen_1927",
    title: "Handbook of the Echinoderms of the British Isles",
    by: "Th. Mortensen, Oxford University Press, 1927",
    url: "https://archive.org/details/handbookofechino00mort",
    license: "facts cited",
    note: "sea stars and brittle stars measured and described",
  },
  burgaard_2023: {
    id: "burgaard_2023",
    title: "Morphology and Settling Velocity of Sea Stars (Asterias rubens)",
    by: "Karen B. Burgaard and others, Journal of Marine Science and Engineering 11(2): 296, 2023",
    url: "https://doi.org/10.3390/jmse11020296",
    license: "CC BY 4.0",
    note: "common starfish measured; facts cited",
  },
  deridoux_2026: {
    id: "deridoux_2026",
    title: "Tube feet dynamics drive adaptation in sea star locomotion",
    by: "Amandine Deridoux and others, PNAS 123: e2509681123, 2026",
    url: "https://doi.org/10.1073/pnas.2509681123",
    license: "facts cited",
    note: "a sea star's crawl and its tube feet's steps measured",
  },
  heydari_2020: {
    id: "heydari_2020",
    title: "Sea star inspired crawling and bouncing",
    by: "Sina Heydari, Amy Johnson, Olaf Ellers, Matthew J. McHenry and Eva Kanso, arXiv 1912.05700",
    url: "https://arxiv.org/abs/1912.05700",
    license: "facts cited",
    note: "a sea star's tube feet counted, measured and their stepping described",
  },
  fisher_1930: {
    id: "fisher_1930",
    title: "Asteroidea of the North Pacific and Adjacent Waters, part 3",
    by: "Walter K. Fisher, Bulletin of the United States National Museum 76, 1930",
    url: "https://archive.org/details/asteroideaofnort0000unse",
    license: "public domain",
    note: "sea stars measured and described; facts cited",
  },
  hiebert_2015: {
    id: "hiebert_2015",
    title:
      "Pisaster ochraceus, in Oregon Estuarine Invertebrates, third edition",
    by: "University of Oregon, 2015",
    url: "https://scholarsbank.uoregon.edu/xmlui/bitstream/handle/1794/12925/P_ochraceus_2015_final.pdf?sequence=3",
    license: "facts cited",
    note: "the ochre star described",
  },
  grupe_2006: {
    id: "grupe_2006",
    title:
      "Purple Sea Urchins (Strongylocentrotus purpuratus) in and out of Pits: the Effects of Microhabitat on Population Structure, Morphology, Growth, and Mortality",
    by: "Benjamin M. Grupe, master's thesis, University of Oregon, 2006",
    url: "https://scholarsbank.uoregon.edu//bitstreams/37e4ac2d-804f-49dc-8c20-4301cba5a0c3/download",
    license: "facts cited",
    note: "purple sea urchins measured",
  },
  sease_lane: {
    id: "sease_lane",
    title:
      "Urchent Mission: How Environmental Factors Influence Spine Length in Strongylocentrotus purpuratus",
    by: "M. Anna Sease and Ackley C. Lane, student report, University of Oregon",
    url: "https://scholarsbank.uoregon.edu//bitstreams/68d3ee96-6604-4930-80ae-e1267fa3b4c8/download",
    license: "facts cited",
    note: "purple sea urchins' spines measured",
  },
  astley_2012: {
    id: "astley_2012",
    title:
      "Getting around when you're round: quantitative analysis of the locomotion of the blunt-spined brittle star, Ophiocoma echinata",
    by: "Henry C. Astley, Journal of Experimental Biology 215: 1923-1929, 2012",
    url: "https://doi.org/10.1242/jeb.068460",
    license: "facts cited",
    note: "a brittle star's rowing gait measured",
  },
  fox_iao_echinoderms: {
    id: "fox_iao_echinoderms",
    title: "Invertebrate Anatomy OnLine",
    by: "Richard Fox, Lander University",
    url: "https://lanwebs.lander.edu/faculty/rsfox/invertebrates/",
    license: "facts cited",
    note: "the sea stars' and sea urchins' inner anatomy, from its dissection guides",
  },
  naturalis_sponges: {
    id: "naturalis_sponges",
    title: "Sponges of the North East Atlantic",
    by: "Naturalis Biodiversity Center, after van Soest and others",
    url: "https://sponges-ne-atlantic.linnaeus.naturalis.nl",
    license: "facts cited",
    note: "sponges measured and described, their spicules too",
  },
  naturalis_caribbean: {
    id: "naturalis_caribbean",
    title: "Caribbean diving guide",
    by: "Naturalis Biodiversity Center",
    url: "https://caribbean-diving.linnaeus.naturalis.nl",
    license: "facts cited",
    note: "reef sponges and corals measured and described",
  },
  mcmurray_2008: {
    id: "mcmurray_2008",
    title:
      "Population structure and growth of the giant barrel sponge, Xestospongia muta, on Conch Reef, Florida",
    by: "Steven E. McMurray, master's thesis, University of North Carolina Wilmington, 2008",
    url: "https://dl.uncw.edu/etd/2008-3/r1/mcmurrays/stevenmcmurray.pdf",
    license: "facts cited",
    note: "giant barrel sponges measured",
  },
  porifera_tol: {
    id: "porifera_tol",
    title: "Sponge Guide, Porifera Tree of Life",
    by: "The Porifera Tree of Life project",
    url: "https://guide.poriferatreeoflife.org",
    license: "facts cited",
    note: "Caribbean sponges described, their skeletons too",
  },
  corals_of_the_world: {
    id: "corals_of_the_world",
    title: "Corals of the World",
    by: "J.E.N. Veron, M.G. Stafford-Smith, E. Turak and L.M. DeVantier",
    url: "https://www.coralsoftheworld.org",
    license: "facts cited",
    note: "corals' growth forms, corallites and colors, from its species fact sheets",
  },
  nmita: {
    id: "nmita",
    title: "Neogene Marine Biota of Tropical America: corals",
    by: "Ann F. Budd and others, University of Iowa",
    url: "https://nmita.rsmas.miami.edu/database/corals/",
    license: "facts cited",
    note: "corallites measured, from its species pages",
  },
  wallace_2012: {
    id: "wallace_2012",
    title:
      "Revision and catalogue of worldwide staghorn corals Acropora and Isopora",
    by: "Carden C. Wallace, Barbara J. Done and Paul R. Muir, Memoirs of the Queensland Museum, Nature 57, 2012",
    url: "https://doi.org/10.5281/zenodo.2163512",
    license: "facts cited",
    note: "acroporids' branches and corallites measured",
  },
  sealifebase: {
    id: "sealifebase",
    title: "SeaLifeBase",
    by: "SeaLifeBase consortium",
    url: "https://www.sealifebase.se",
    license: "facts cited",
    note: "the animals' form and size, from its species summaries",
  },
  noaa: {
    id: "noaa",
    title: "NOAA Fisheries and NOAA Ocean Service",
    by: "National Oceanic and Atmospheric Administration",
    url: "https://www.noaa.gov",
    license: "public domain",
    note: "corals described, and bleaching explained; facts cited",
  },
  chesapeake_bay_program: {
    id: "chesapeake_bay_program",
    title: "Chesapeake Bay Program field guide",
    by: "Chesapeake Bay Program",
    url: "https://www.chesapeakebay.net/discover/field-guide",
    license: "facts cited",
    note: "the animals' look, from its field guide entries",
  },
  hortflora: {
    id: "hortflora",
    title: "Horticultural Flora of South-eastern Australia",
    by: "Royal Botanic Gardens Victoria",
    url: "https://hortflora.rbg.vic.gov.au",
    license: "facts cited",
    note: "cultivated plants' measures, from its species descriptions",
  },
  go_botany: {
    id: "go_botany",
    title: "Go Botany",
    by: "Native Plant Trust",
    url: "https://gobotany.nativeplanttrust.org",
    license: "facts cited",
    note: "plants' measures and characters, from its species pages",
  },
  uf_ifas: {
    id: "uf_ifas",
    title: "Plant Propagation: geophytes",
    by: "University of Florida, IFAS",
    url: "https://propg.ifas.ufl.edu",
    license: "facts cited",
    note: "bulbs and their parts explained",
  },
  van_doorn_2003: {
    id: "van_doorn_2003",
    title: "Journal of Experimental Botany 54: 1801 (2003)",
    by: "W. G. van Doorn and U. van Meeteren",
    url: "https://academic.oup.com/jxb/article/54/389/1801/496770",
    license: "facts cited",
    note: "how a tulip's flower opens in warmth and closes in cold",
  },
  gibson_prigge: {
    id: "gibson_prigge",
    title: "Vascular Plants of Williamson County",
    by: "Gibson and Prigge, University of Texas Plant Resources Center",
    url: "https://w3.biosci.utexas.edu/prc/K12/pdf/Helianthus%20annuus",
    license: "facts cited",
    note: "the common sunflower's measures, part by part",
  },
  cornell_weeds: {
    id: "cornell_weeds",
    title: "Weed profiles",
    by: "Cornell University, College of Agriculture and Life Sciences",
    url: "https://cals.cornell.edu/weed-science/weed-profiles",
    license: "facts cited",
    note: "plants' measures, seedlings and seeds",
  },
  purdue_crops: {
    id: "purdue_crops",
    title: "Alternative Field Crops Manual",
    by: "Purdue University, Center for New Crops and Plant Products",
    url: "https://hort.purdue.edu/newcrop/afcm/",
    license: "facts cited",
    note: "crops' growth, roots and seeds",
  },
  vicflora: {
    id: "vicflora",
    title: "Flora of Victoria (VicFlora)",
    by: "Royal Botanic Gardens Victoria",
    url: "https://vicflora.rbg.vic.gov.au",
    license: "facts cited",
    note: "plants' measures, from its species descriptions",
  },
  atamian_2016: {
    id: "atamian_2016",
    title: "Science 353: 587 (2016), the authors' manuscript",
    by: "H. S. Atamian and others",
    url: "https://zenodo.org/record/889822/files/article.pdf",
    license: "facts cited",
    note: "how a young sunflower's head follows the sun, and a grown one faces east",
  },
  roig_oliver_2020: {
    id: "roig_oliver_2020",
    title: "Journal of Experimental Botany 71: 7198 (2020), Table 3",
    by: "M. Roig-Oliver and others",
    url: "https://academic.oup.com/jxb/article/71/22/7198/5903418",
    license: "facts cited",
    note: "a sunflower leaf's tissues measured in section",
  },
  richardson_2020: {
    id: "richardson_2020",
    title: "Journal of Experimental Botany 71: 2808 (2020), Table 1",
    by: "F. Richardson, G. J. Jordan and T. J. Brodribb",
    url: "https://pdfs.semanticscholar.org/c2ff/ad808f805c028e41f081b3093f7fc0d648d0.pdf",
    license: "facts cited",
    note: "stomata counted on a sunflower leaf's two faces",
  },
  fambrini_2010: {
    id: "fambrini_2010",
    title: "Sunflower stems in section (PMC2806174)",
    by: "M. Fambrini and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC2806174/",
    license: "facts cited",
    note: "vascular bundles counted in a sunflower stem's section",
  },
  ovuka_2025: {
    id: "ovuka_2025",
    title: "Agronomy 15: 1035 (2025)",
    by: "J. Ovuka and others",
    url: "https://www.mdpi.com/2073-4395/15/5/1035/htm",
    license: "facts cited",
    note: "a sunflower achene's hull and kernel measured",
  },
  nzflora: {
    id: "nzflora",
    title: "Flora of New Zealand",
    by: "Manaaki Whenua Landcare Research",
    url: "https://floraseries.landcareresearch.co.nz",
    license: "facts cited",
    note: "plants' measures, from its species descriptions",
  },
  umich_climbers: {
    id: "umich_climbers",
    title: "Climbers",
    by: "University of Michigan",
    url: "https://climbers.lsa.umich.edu",
    license: "facts cited",
    note: "climbing plants' measures and how they climb",
  },
  mandalay_pea: {
    id: "mandalay_pea",
    title: "Morphological and Anatomical characteristics of Pisum sativum L.",
    by: "May Zin Oo and Win Win Khaing, Mandalay University Research Journal 9",
    url: "https://meral.edu.mm/record/775/files/Morphological%20and%20Anatomical%20characteristics%20of%20Pisum%20sativum%20L..pdf",
    license: "facts cited",
    note: "a pea's leaflet and stem measured in section",
  },
  zablatzka_2021: {
    id: "zablatzka_2021",
    title: "International Journal of Molecular Sciences 22: 4602 (2021)",
    by: "L. Zablatzká and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8125792",
    license: "facts cited",
    note: "a pea seed's coat, hilum and cotyledons",
  },
  sinjushin_2023: {
    id: "sinjushin_2023",
    title: "Horticulturae 9: 371 (2023)",
    by: "A. Sinjushin and others",
    url: "https://www.mdpi.com/2311-7524/9/3/371/html",
    license: "facts cited",
    note: "a pea flower's ovules and petals counted and measured",
  },
  nikolic_2010: {
    id: "nikolic_2010",
    title: "Zbornik Matice Srpske za Prirodne Nauke 118: 47 (2010)",
    by: "N. Nikolić and others",
    url: "https://doi.org/10.2298/ZMSPN1018047N",
    license: "facts cited",
    note: "pedunculate oak acorns measured in section",
  },
  popovic_2020: {
    id: "popovic_2020",
    title: "Forests 11: 153 (2020)",
    by: "V. Popović and others",
    url: "https://www.mdpi.com/1999-4907/11/2/153/htm",
    license: "facts cited",
    note: "English oak leaves measured in section",
  },
  woodland_trust: {
    id: "woodland_trust",
    title: "A-Z of British trees",
    by: "The Woodland Trust",
    url: "https://www.woodlandtrust.org.uk/trees-woods-and-wildlife/british-trees/a-z-of-british-trees/",
    license: "facts cited",
    note: "British trees' size, leaves, flowers and fruit",
  },
  natures_calendar: {
    id: "natures_calendar",
    title: "Nature's Calendar",
    by: "The Woodland Trust",
    url: "https://naturescalendar.woodlandtrust.org.uk",
    license: "facts cited",
    note: "when British trees come into leaf, flower, fruit, color and fall bare",
  },
  eaton_2016: {
    id: "eaton_2016",
    title:
      "European Atlas of Forest Tree Species: Quercus robur and Quercus petraea",
    by: "E. Eaton and others",
    url: "https://forest.jrc.ec.europa.eu/media/atlas/Quercus_robur_petraea.pdf",
    license: "facts cited",
    note: "the oaks' size, crown, bark, leaves and flowers",
  },
  usda_seed_manual: {
    id: "usda_seed_manual",
    title: "Woody Plant Seed Manual",
    by: "USDA Forest Service",
    url: "https://www.fs.usda.gov/nsl/Wpsm/",
    license: "public domain",
    note: "trees' seeds and how they germinate; facts cited",
  },
  valladares_2002: {
    id: "valladares_2002",
    title: "Trees 16: 395 (2002), Table 3",
    by: "F. Valladares and others",
    url: "https://old.valladares.info/pdfs/Fagus%20Q%20robur%20plasticity%20high%20light%20Valladares%20Tree%202002.pdf",
    license: "facts cited",
    note: "an oak leaf's thickness, tissues and stomata measured",
  },
  wood_anatomy: {
    id: "wood_anatomy",
    title: "Commercial timbers: descriptions",
    by: "H. G. Richter and M. J. Dallwitz",
    url: "https://www-archiv.fdm.uni-hamburg.de/b-online/wood/english/",
    license: "facts cited",
    note: "woods' rays, vessels and colors",
  },
  digimorph_wood: {
    id: "digimorph_wood",
    title: "Quercus robur",
    by: "University of Texas, Digital Morphology",
    url: "https://www2.geo.utexas.edu/specimens/Quercus_robur",
    license: "facts cited",
    note: "an English oak's growth rings and vessels measured",
  },
  ritchie_corn: {
    id: "ritchie_corn",
    title: "How a Corn Plant Develops, Special Report 48",
    by: "S. W. Ritchie, J. J. Hanway and G. O. Benson, Iowa State University",
    url: "https://publications.iowa.gov/18027/1/How%20a%20corn%20plant%20develops001.pdf",
    license: "facts cited",
    note: "a maize plant's leaves, roots, tassel, ear and kernel through its stages",
  },
  purdue_short_corn: {
    id: "purdue_short_corn",
    title: "Short-Stature Corn Hybrids (2024)",
    by: "D. Quinn and E. Oliva, Purdue Agronomy",
    url: "https://ag.purdue.edu/news/department/agry/kernel-news/2024/02/short-stature-corn-hybrids-next-evolution-us-corn-production.html",
    license: "facts cited",
    note: "maize hybrids' height and ear height measured",
  },
  heckwolf_2015: {
    id: "heckwolf_2015",
    title: "Plant Methods 11: 26 (2015)",
    by: "S. Heckwolf and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4404653/",
    license: "facts cited",
    note: "maize stalks measured across: diameter, rind and bundles",
  },
  fan_2021: {
    id: "fan_2021",
    title: "Journal of Agricultural Science 158: 676 (2021)",
    by: "P. P. Fan and others",
    url: "https://edepot.wur.nl/551215",
    license: "facts cited",
    note: "maize leaves measured up the stem",
  },
  nsw_flora: {
    id: "nsw_flora",
    title: "New South Wales Flora Online",
    by: "Royal Botanic Gardens Sydney",
    url: "https://plantnet.rbgsyd.nsw.gov.au",
    license: "facts cited",
    note: "plants' measures, from its species descriptions",
  },
  grass_genera: {
    id: "grass_genera",
    title: "Grass Genera of the World",
    by: "L. Watson and M. J. Dallwitz",
    url: "https://www-archiv.fdm.uni-hamburg.de/b-online/delta/grass/www/zea.htm",
    license: "facts cited",
    note: "grasses' parts and anatomy described",
  },
  ecfr_seedlings: {
    id: "ecfr_seedlings",
    title: "7 CFR 201.56: seedling descriptions for germination tests",
    by: "USDA Agricultural Marketing Service",
    url: "https://www.ecfr.gov/current/title-7/subtitle-B/chapter-I/subchapter-K/part-201",
    license: "facts cited",
    note: "how seedlings of crop families germinate",
  },
  isik_2007: {
    id: "isik_2007",
    title: "American Journal of Food Technology 2: 342 (2007)",
    by: "E. Işık and N. İzli",
    url: "https://www.uludag.edu.tr/dosyalar/ziraat/dergi/yayinlar/abstracts/Biyosistem/IsikE_izliN_2007_1.pdf",
    license: "facts cited",
    note: "dent maize kernels measured",
  },
  kurt_2026: {
    id: "kurt_2026",
    title: "Plants (2026)",
    by: "P. O. Kurt and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC13807373/",
    license: "facts cited",
    note: "maize ears measured",
  },
  gage_2017: {
    id: "gage_2017",
    title: "Plant Methods (2017)",
    by: "J. L. Gage and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5374692/",
    license: "facts cited",
    note: "maize tassels measured",
  },
  so_2019: {
    id: "so_2019",
    title: "Plant Genetic Resources (2019)",
    by: "Y.-S. So",
    url: "https://agris.fao.org/search/en/records/65e0139790674e46e6547e3b",
    license: "facts cited",
    note: "maize kernels' pericarp measured",
  },
  liang_2025: {
    id: "liang_2025",
    title: "Plant Communications (2025)",
    by: "H. Liang and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12010395/",
    license: "facts cited",
    note: "cereal grains' aleurone layer",
  },
  usgc_2018: {
    id: "usgc_2018",
    title: "Corn Harvest Quality Report 2018/2019",
    by: "U.S. Grains Council",
    url: "https://grains.org/corn_report/corn-harvest-quality-report-2018-2019/6",
    license: "facts cited",
    note: "a maize kernel's parts and its endosperm",
  },
  miranda_1981: {
    id: "miranda_1981",
    title: "New Phytologist 88: 595 (1981)",
    by: "V. Miranda, N. R. Baker and S. P. Long",
    url: "https://www.esalq.usp.br/lepse/imgs/conteudo_thumb/Anatomical-variation-along-the-length-of-the-zea-ma-ys-leaf-in-relation-to-photosynthesis.pdf",
    license: "facts cited",
    note: "a maize leaf's veins and cells measured along it",
  },
  pengelly_2011: {
    id: "pengelly_2011",
    title: "Plant Physiology (2011)",
    by: "J. J. L. Pengelly and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3177254/",
    license: "facts cited",
    note: "a maize leaf's veins, cells and stomata measured",
  },
  matschi_2020: {
    id: "matschi_2020",
    title: "Plant Direct (2020)",
    by: "S. Matschi and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7598327/",
    license: "facts cited",
    note: "maize bulliform cells and leaf rolling",
  },
  rocandio_2022: {
    id: "rocandio_2022",
    title: "Plants (2022)",
    by: "M. Rocandio-Rodríguez and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9183162/",
    license: "facts cited",
    note: "maize leaves' thickness measured",
  },
  legland_2017: {
    id: "legland_2017",
    title: "Plant Methods (2017)",
    by: "D. Legland and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5664815/",
    license: "facts cited",
    note: "maize stems' bundles counted",
  },
  mauseth_anatomy: {
    id: "mauseth_anatomy",
    title: "Plant Anatomy: figure legends, chapter 11",
    by: "J. D. Mauseth",
    url: "https://www.kbg.fpvai.ukf.sk/studium_materialy/morfologia_rastlin/webchap11stem/chapter_11.htm",
    license: "facts cited",
    note: "stems in section, a maize stem's bundles among them",
  },
  alarcon_2017: {
    id: "alarcon_2017",
    title: "Biology Open (2017)",
    by: "M. V. Alarcón and J. Salguero",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5483028/",
    license: "facts cited",
    note: "a maize root tip's cap and zones measured",
  },
  watt_2006: {
    id: "watt_2006",
    title: "Annals of Botany 97 (2006)",
    by: "M. Watt, W. K. Silk and J. B. Passioura",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC2803425/",
    license: "facts cited",
    note: "roots' growth zones measured, from the literature",
  },
  burak_2021: {
    id: "burak_2021",
    title: "Annals of Botany (2021)",
    by: "E. Burak and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8318254/",
    license: "facts cited",
    note: "root hairs measured",
  },
  reneau_2020: {
    id: "reneau_2020",
    title: "Plant Direct (2020)",
    by: "J. W. Reneau and others",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7649601/",
    license: "facts cited",
    note: "maize brace roots",
  },
  isu_corn_roots: {
    id: "isu_corn_roots",
    title: "How Fast and Deep do Corn Roots Grow in Iowa? (2017)",
    by: "S. Archontoulis, M. Licht and R. Antonio-Ordonez",
    url: "https://crops.extension.iastate.edu/cropnews/2017/06/how-fast-and-deep-do-corn-roots-grow-iowa",
    license: "facts cited",
    note: "maize roots' depth and spread measured",
  },
  purdue_earsize: {
    id: "purdue_earsize",
    title: "Ear Initiation and Size Determination in Corn",
    by: "R. L. Nielsen, Purdue University",
    url: "https://www.agry.purdue.edu/ext/corn/news/articles.03/EarSize-0609.html",
    license: "facts cited",
    note: "a maize ear's rows and ovules",
  },
  britfe: {
    id: "britfe",
    title: "Ferns of Britain and Ireland",
    by: "L. Watson and M. J. Dallwitz",
    url: "https://www.delta-intkey.com/britfe/www/dryofili.htm",
    license: "facts cited",
    note: "ferns' fronds, sori and spores described",
  },
  uwgb_herbarium: {
    id: "uwgb_herbarium",
    title: "Pteridophytes",
    by: "University of Wisconsin-Green Bay Herbarium",
    url: "https://www.uwgb.edu/biodiversity-old/herbarium/pteridophytes/dryfil01.htm",
    license: "facts cited",
    note: "ferns' fronds measured",
  },
  mickel_smith_2004: {
    id: "mickel_smith_2004",
    title: "The Pteridophytes of Mexico (2004)",
    by: "J. T. Mickel and A. R. Smith",
    url: "https://sweetgum.nybg.org/science/vh/monographs-details/?irn=26437",
    license: "facts cited",
    note: "ferns' fronds, scales and sori measured",
  },
  gorrer_2020: {
    id: "gorrer_2020",
    title: "Anais da Academia Brasileira de Ciências 92 (2020)",
    by: "D. A. Gorrer and others",
    url: "https://www.scielo.br/j/aabc/a/WJw3TyY4m3wwLvc8gNcQk7r/?lang=en",
    license: "facts cited",
    note: "Dryopteris spores measured",
  },
  ekrt_2015: {
    id: "ekrt_2015",
    title: "Annals of Botany 117: 97 (2015)",
    by: "L. Ekrt and P. Koutecký",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4701151",
    license: "facts cited",
    note: "spores counted in Dryopteris sporangia",
  },
  briggs_ferns: {
    id: "briggs_ferns",
    title: "Inanimate Life: Wood Ferns",
    by: "G. M. Briggs, Biology LibreTexts",
    url: "https://bio.libretexts.org/Bookshelves/Botany/Inanimate_Life_(Briggs)/02%3A_Organisms/2.56%3A_Wood_Ferns",
    license: "facts cited",
    note: "wood ferns' fiddleheads and sporangia",
  },
  uvm_ferns: {
    id: "uvm_ferns",
    title: "PBIO 108 lab 6: the leptosporangiate ferns (2023)",
    by: "University of Vermont",
    url: "https://www.uvm.edu/~cparis/PBIO108/PBIO108Labs/Lab_6_2023_Polypodiidae_Revised_031823.pdf",
    license: "facts cited",
    note: "a fern's sporangia and gametophyte",
  },
  ncsu_plants: {
    id: "ncsu_plants",
    title: "Plant Toolbox",
    by: "NC State Extension",
    url: "https://plants.ces.ncsu.edu",
    license: "facts cited",
    note: "garden plants' size and season",
  },
  wildlife_trusts: {
    id: "wildlife_trusts",
    title: "Wildlife Trusts species",
    by: "The Wildlife Trusts",
    url: "https://wildlifetrusts.org",
    license: "facts cited",
    note: "British plants' size and season",
  },
  kosakivska_2019: {
    id: "kosakivska_2019",
    title: "Ukrainian Botanical Journal 76: 260 (2019)",
    by: "I. Kosakivska and others",
    url: "https://ukrbotj.co.ua/archive/76/3/260",
    license: "facts cited",
    note: "male fern gametophytes grown from spores",
  },
  hyvonen_2012: {
    id: "hyvonen_2012",
    title: "Australian Mosses Online 48: Polytrichum (2012)",
    by: "J. Hyvönen, ABRS",
    url: "http://www.anbg.gov.au/abrs/Mosses_online/Polytrichaceae_Polytrichum.pdf",
    license: "facts cited",
    note: "haircap mosses measured",
  },
  sharp_1994: {
    id: "sharp_1994",
    title: "The Moss Flora of Mexico (1994)",
    by: "A. J. Sharp and others",
    url: "https://sweetgum.nybg.org/science/vh/monographs-details/?irn=32085",
    license: "facts cited",
    note: "mosses measured",
  },
  hilty_mosses: {
    id: "hilty_mosses",
    title: "Illinois Wildflowers: mosses",
    by: "J. Hilty",
    url: "https://illinoiswildflowers.info/mosses/plants/cm_haircap.html",
    license: "facts cited",
    note: "mosses' shoots and capsules",
  },
  ubc_bryophytes: {
    id: "ubc_bryophytes",
    title: "Introduction to Bryophytes (Biology 321)",
    by: "University of British Columbia",
    url: "https://blogs.ubc.ca/biology321/?p=1092",
    license: "facts cited",
    note: "mosses' leaves and sporophytes",
  },
  brodribb_2020: {
    id: "brodribb_2020",
    title: "Nature Plants 6: 273 (2020)",
    by: "T. J. Brodribb and others",
    url: "https://par.nsf.gov/servlets/purl/10191639",
    license: "facts cited",
    note: "a haircap moss's leaves and water transport",
  },
  anbg_bryophytes: {
    id: "anbg_bryophytes",
    title: "Australian Bryophytes: splash cups",
    by: "Australian National Botanic Gardens",
    url: "https://anbg.gov.au/bryophyte/splash-cups.html",
    license: "facts cited",
    note: "mosses' splash cups",
  },
  feis: {
    id: "feis",
    title: "Fire Effects Information System",
    by: "USDA Forest Service",
    url: "https://research.fs.usda.gov/feis/species-reviews/cargig",
    license: "facts cited",
    note: "plants' size, growth, flowers, fruit and roots, from its species reviews",
  },
  nrcs_plant_guide: {
    id: "nrcs_plant_guide",
    title: "Plant Guide: saguaro",
    by: "M. K. Anderson, USDA NRCS",
    url: "https://plants.sc.egov.usda.gov/DocumentLibrary/plantguide/pdf/pg_cagi7.pdf",
    license: "facts cited",
    note: "a saguaro's ribs, flowers and fruit",
  },
  nps_saguaro: {
    id: "nps_saguaro",
    title: "The Saguaro Cactus",
    by: "Saguaro National Park, NPS",
    url: "https://www.nps.gov/sagu/learn/nature/saguaro.htm",
    license: "facts cited",
    note: "a saguaro's growth, pleats and woody ribs",
  },
  llifle: {
    id: "llifle",
    title: "LLIFLE Encyclopedia of Succulents",
    by: "LLIFLE",
    url: "https://llifle.com/Encyclopedia/SUCCULENTS/",
    license: "facts cited",
    note: "succulents' stems, spines, flowers and fruit",
  },
  mauseth_2006: {
    id: "mauseth_2006",
    title: "Annals of Botany 98: 901 (2006)",
    by: "J. D. Mauseth",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC2803597",
    license: "facts cited",
    note: "cactus shoots: ribs, skin, chlorenchyma and water storage",
  },
  mosco_2012: {
    id: "mosco_2012",
    title: "Revista Mexicana de Biodiversidad 83: 413 (2012)",
    by: "A. Mosco",
    url: "https://www.redalyc.org/pdf/425/42523421012.pdf",
    license: "facts cited",
    note: "cactus skins, a saguaro's among them",
  },
  nobel_1986: {
    id: "nobel_1986",
    title: "Plant Physiology 80: 913 (1986)",
    by: "P. S. Nobel and T. L. Hartsock",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC1075229",
    license: "facts cited",
    note: "cacti's leaf and stem carbon uptake",
  },
  delta_families: {
    id: "delta_families",
    title: "The Families of Flowering Plants",
    by: "L. Watson and M. J. Dallwitz",
    url: "https://www.delta-intkey.com/angio/www/cactacea.htm",
    license: "facts cited",
    note: "plant families described",
  },
  miravel_2024: {
    id: "miravel_2024",
    title: "Plants 13: 3406 (2024)",
    by: "M. Miravel-Gabriel and others",
    url: "https://www.mdpi.com/2223-7747/13/23/3406",
    license: "facts cited",
    note: "saguaro seedlings' cotyledons and first spines",
  },
};

/**
 * The props that name an asset, by the component that draws it: what
 * a story's beats are read for to know which assets they draw.
 */
export const ASSET_PROPS: Readonly<Record<string, string>> = {
  Anatomy: "figure",
  // Species (species.ts), by the body plans that draw them.
  Quadruped: "asset",
  Avian: "asset",
  Fish: "asset",
  Serpent: "asset",
  Reptile: "asset",
  Insect: "asset",
  Arachnid: "asset",
  Cetacean: "asset",
  Chelonian: "asset",
  Anuran: "asset",
  Primate: "asset",
  Cephalopod: "asset",
  Crustacean: "asset",
  Cnidarian: "asset",
  Annelid: "asset",
  Gastropod: "asset",
  Bivalve: "asset",
  Echinoderm: "asset",
  Sponge: "asset",
  Coral: "asset",
  Plant: "asset",
};

/**
 * The asset names a story's beats (or a beat, or a change to one) may
 * draw: every string a prop of an asset-drawing component names, in an
 * add or in a set. A name may name nothing, or belong to a component of
 * a story's own with a prop of that name; the catalog says which name
 * an asset, and storyPins which the story draws.
 */
export function assetNames(value: unknown): string[] {
  const json = JSON.stringify(value) ?? "";
  const found = new Set<string>();
  for (const prop of new Set(Object.values(ASSET_PROPS))) {
    for (const m of json.matchAll(new RegExp(`"${prop}":"([^"]+)"`, "g"))) {
      if (ASSET_NAME.test(m[1]!)) {
        found.add(m[1]!);
      }
    }
  }
  return [...found].sort();
}

/** Whether a value is a table of pins, as a story's beats carry. */
export function isAssetTable(value: unknown): value is AssetTable {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return Object.entries(value).every(
    ([name, pin]: [string, unknown]) =>
      ASSET_NAME.test(name) &&
      pin !== null &&
      typeof pin === "object" &&
      typeof (pin as AssetPin).version === "string" &&
      ASSET_VERSION.test((pin as AssetPin).version) &&
      Array.isArray((pin as AssetPin).sources) &&
      (pin as AssetPin).sources.every(
        (s) => typeof s === "string" && Object.hasOwn(SOURCES, s),
      ),
  );
}

/**
 * The pin a name draws with: the story's, else, for a story made before
 * stories pinned their assets, the version the migration made.
 */
export function pinOf(
  table: AssetTable | undefined,
  name: string,
): AssetPin | undefined {
  return (
    (table !== undefined && Object.hasOwn(table, name)
      ? table[name]
      : undefined) ??
    (Object.hasOwn(LEGACY_PINS, name) ? LEGACY_PINS[name] : undefined)
  );
}

/**
 * The pins a story's beats draw with, each beat's own table over the
 * ones before it, as a viewer takes them: by name, for every asset a
 * beat names that has a pin.
 */
export function storyPins(
  entries: readonly {
    readonly beat: unknown;
    readonly assets?: AssetTable;
  }[],
): Record<string, AssetPin> {
  const held: Record<string, AssetPin> = {};
  for (const e of entries) {
    Object.assign(held, e.assets ?? {});
  }
  const out: Record<string, AssetPin> = {};
  const story = JSON.stringify(entries.map((e) => e.beat));
  const uses = Object.keys(ASSET_PROPS).some((u) =>
    story.includes(`"use":"${u}"`),
  );
  if (!uses) {
    return out;
  }
  for (const name of assetNames(entries.map((e) => e.beat))) {
    const pin = pinOf(held, name);
    if (pin !== undefined) {
      out[name] = pin;
    }
  }
  return out;
}

/**
 * The credits a story's beats owe, by source id: one for each source
 * of an asset they draw, as its pin names them. A name with no asset
 * owes nothing.
 */
export function assetCredits(
  entries: readonly {
    readonly beat: unknown;
    readonly assets?: AssetTable;
  }[],
): [string, AssetSource][] {
  const owed = new Set<string>();
  for (const pin of Object.values(storyPins(entries))) {
    for (const id of pin.sources) {
      owed.add(id);
    }
  }
  return [...owed]
    .filter((id) => Object.hasOwn(SOURCES, id))
    .sort()
    .map((id) => [id, SOURCES[id]!]);
}

/**
 * Why an asset object breaks the contract, in words, or [] when it
 * keeps it: what publishing and every host that reads one checks.
 */
export function assetProblems(value: unknown): string[] {
  const out: string[] = [];
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return ["an asset is a JSON object"];
  }
  const a = value as Partial<Record<keyof Asset, unknown>>;
  const str = (k: keyof Asset) => {
    if (typeof a[k] !== "string" || a[k] === "") {
      out.push(`"${k}" is a string`);
    }
  };
  if (a.format !== ASSET_FORMAT) {
    out.push(`"format" is ${ASSET_FORMAT}`);
  }
  str("name");
  if (typeof a.name === "string" && !ASSET_NAME.test(a.name)) {
    out.push(
      `"name" is lower case, a letter first, words joined by "_": "${a.name}" is not`,
    );
  }
  str("family");
  str("kind");
  str("title");
  const strings = (k: keyof Asset, need: boolean) => {
    const v = a[k];
    if (v === undefined && !need) {
      return;
    }
    if (
      !Array.isArray(v) ||
      (need && v.length === 0) ||
      !v.every((s) => typeof s === "string" && s !== "")
    ) {
      out.push(`"${k}" is a list of words${need ? ", at least one" : ""}`);
    }
  };
  strings("views", true);
  strings("regions", false);
  strings("systems", false);
  if (
    a.sides !== undefined &&
    (!Array.isArray(a.sides) ||
      a.sides.length === 0 ||
      !a.sides.every((s) => s === "right" || s === "left"))
  ) {
    out.push(`"sides" lists "right" and "left"`);
  }
  if (
    a.terms !== undefined &&
    (typeof a.terms !== "object" ||
      a.terms === null ||
      Array.isArray(a.terms) ||
      !Object.values(a.terms).every(
        (v) =>
          Array.isArray(v) && v.every((t) => typeof t === "string" && t !== ""),
      ))
  ) {
    out.push(`"terms" lists each vocabulary's terms: {"common": ["…"]}`);
  }
  if (!Array.isArray(a.parts) || a.parts.length === 0) {
    out.push(`"parts" lists at least one part`);
  } else {
    const keys = new Set<string>();
    for (const p of a.parts as Partial<AssetPart>[]) {
      if (typeof p?.key !== "string" || !PART_KEY.test(p.key)) {
        out.push(
          `a part's "key" is a letter first, then letters, digits or "_"`,
        );
      } else if (keys.has(p.key)) {
        out.push(`the part "${p.key}" is listed twice`);
      } else {
        keys.add(p.key);
      }
      if (typeof p?.name !== "string" || p.name === "") {
        out.push(`the part "${String(p?.key)}" has no "name"`);
      }
      if (p?.terms !== undefined) {
        out.push(...termProblems(String(p.key), p.terms));
      }
    }
  }
  if (!Array.isArray(a.sources) || a.sources.length === 0) {
    out.push(`"sources" names at least one source`);
  } else {
    for (const s of a.sources as Partial<AssetSource>[]) {
      const known = typeof s?.id === "string" ? SOURCES[s.id] : undefined;
      if (known === undefined) {
        out.push(
          `the source "${String(s?.id)}" is not one of ${Object.keys(SOURCES).join(", ")}; a new source joins SOURCES once its license is checked`,
        );
      } else if (JSON.stringify(s) !== JSON.stringify(known)) {
        out.push(
          `the source "${known.id}" must be credited as SOURCES credits it`,
        );
      }
    }
  }
  const prov = a.provenance as Partial<Provenance> | undefined;
  if (
    typeof prov?.made?.by !== "string" ||
    typeof prov.made.at !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(prov.made.at)
  ) {
    out.push(`"provenance" says who made it and when: {"made": {"by", "at"}}`);
  }
  if (
    a.standing !== "draft" &&
    a.standing !== "checked" &&
    a.standing !== "retired"
  ) {
    out.push(`"standing" is "draft", "checked" or "retired"`);
  }
  if (
    a.follows !== undefined &&
    (typeof a.follows !== "string" || !ASSET_VERSION.test(a.follows))
  ) {
    out.push(`"follows" is a version, 16 hex digits`);
  }
  if (a.body === undefined) {
    out.push(`"body" holds the family's drawing`);
  }
  return out;
}

/**
 * An asset object's bytes as every host stores and serves them, in the
 * order the contract lists its fields, one line of JSON: what its
 * version is the digest of.
 */
export function encodeAsset(asset: Asset): string {
  const order: (keyof Asset)[] = [
    "format",
    "name",
    "family",
    "kind",
    "title",
    "views",
    "sides",
    "regions",
    "systems",
    "terms",
    "parts",
    "anchors",
    "sources",
    "provenance",
    "standing",
    "follows",
    "body",
  ];
  const out: Record<string, unknown> = {};
  for (const k of order) {
    if (asset[k] !== undefined) {
      out[k] = asset[k];
    }
  }
  return `${JSON.stringify(out)}\n`;
}
