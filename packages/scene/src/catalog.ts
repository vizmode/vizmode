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
import { SOURCES } from "./sources.ts";

export { LEGACY_PINS, SOURCES };

/** The contract's format, which every asset object states. */
export const ASSET_FORMAT = 1;

/** An asset's name: lower case, a letter first, words joined by "_". */
export const ASSET_NAME = /^[a-z][a-z0-9_]{0,63}$/;

/** A source's id, as SOURCES keys it: an asset name's form. */
export const SOURCE_ID = ASSET_NAME;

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
  /**
   * False for a part kept for the stories that name it and offered to no
   * new one: a whole whose pieces took its place, a part that shows too
   * little to be seen, or one the frame cuts to an end nobody would know
   * it by. A version keeps every key of the one it follows.
   */
  readonly offered?: false;
  /**
   * True for a part laid by landmark, not modeled from a body: no source
   * has it, so its course was drawn through named points of the parts
   * round it, as anatomy texts describe it. Its asset credits the texts
   * as the source LAID.
   */
  readonly laid?: true;
  /**
   * How many times its size it is drawn, for a part too small to be made
   * out beside the rest: its name says so too. It is no picture of the
   * part as it lies, so a search for that finds others first.
   */
  readonly enlarged?: number;
  /** The family's grouping of the part, which its form colors by. */
  readonly system?: string;
  /**
   * The source vocabularies' own terms, by vocabulary: anatomy's FMA
   * concepts, `{"fma": ["FMA7088"]}`, and a cell's Cell Ontology types,
   * `{"cl": ["CL:0000182"]}`, which FMA has no concept for;
   * and a cell's parts as the Gene Ontology's cellular components,
   * `{"go": ["GO:0005739"]}`: the vocabularies of TERMS.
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
   * The keys of the parts it is of, where it draws others only as their
   * setting, to show where these lie: the thyroid gland's figure is of
   * the gland, not of the windpipe it lies on. A search for the others
   * finds the assets that are of them. Left out, it is of all its parts.
   */
  readonly subject?: readonly string[];
  /**
   * What a reader may look for in it and not find, each a noun phrase:
   * "the parotid gland". A search's answer says so, and is never found
   * by it.
   */
  readonly lacks?: readonly string[];
  /**
   * What a reader must be told of it, each a sentence without its stop:
   * that an animal is extinct, what of its drawing is known and what is
   * inferred, what its living relatives are. A search's answer says
   * them, and is never found by them.
   */
  readonly notes?: readonly string[];
  /**
   * True for a drawing of a person, or of a part of a person's body as a
   * person has it: a child sneezing, a heart beating in a child's chest,
   * a woman's womb. A question of an animal is not answered by it, as it
   * is not by a figure of the anatomy family, which draws a person's body
   * whole. Left out for what people and animals share, a cell, a tissue,
   * a molecule, and for anything else.
   */
  readonly person?: true;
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

/** The source an asset credits for its parts that are `laid`. */
export const LAID = "nerve_courses";

/**
 * The vocabularies a part's terms come from, each with the form of its
 * ids: the Foundational Model of Anatomy's concepts, the Cell
 * Ontology's cell types, and the Gene Ontology's cellular components,
 * the parts of a cell.
 */
export const TERMS: Readonly<Record<string, RegExp>> = {
  fma: /^FMA\d+$/,
  cl: /^CL:\d{7}$/,
  go: /^GO:\d{7}$/,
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
  Bat: "asset",
  Salamander: "asset",
  Myriapod: "asset",
  Tardigrade: "asset",
  Flatworm: "asset",
  Tick: "asset",
  Isopod: "asset",
  HermitCrab: "asset",
  Marsupial: "asset",
  Pinniped: "asset",
  SeaOtter: "asset",
  Syngnathid: "asset",
  Monotreme: "asset",
  Dinosaur: "asset",
  Sponge: "asset",
  Coral: "asset",
  Plant: "asset",
  Cell: "asset",
  MuscleFiber: "asset",
  Epithelium: "asset",
  Membrane: "asset",
  Dna: "asset",
  Ribosome: "asset",
  Pcr: "asset",
  Chromatin: "asset",
  Telomere: "asset",
  OpenChromatin: "asset",
  Antibody: "asset",
  ImmuneResponse: "asset",
  KillerTCell: "asset",
  Plasmodium: "asset",
  Feather: "asset",
  Gill: "asset",
  Enzyme: "asset",
  MuscleRepair: "asset",
  BloodTypes: "asset",
  Transfusion: "asset",
  RhPregnancy: "asset",
  Atherosclerosis: "asset",
  Cancer: "asset",
  Chemotherapy: "asset",
  Immunotherapy: "asset",
  DrugReceptor: "asset",
  Inheritance: "asset",
  Healing: "asset",
  Fever: "asset",
  AntibioticResistance: "asset",
  Antibiotic: "asset",
  HerdImmunity: "asset",
  Vaccination: "asset",
  Allergy: "asset",
  InsulinUptake: "asset",
  Clot: "asset",
  Photosynthesis: "asset",
  Respiration: "asset",
  GasExchange: "asset",
  Ear: "asset",
  EarInfection: "asset",
  Balance: "asset",
  LooseCrystals: "asset",
  Tooth: "asset",
  Skin: "asset",
  Airway: "asset",
  Pregnancy: "asset",
  MenstrualCycle: "asset",
  Endometriosis: "asset",
  Sleep: "asset",
  Scanner: "asset",
  CambrianExplosion: "asset",
  Oxygenation: "asset",
  MassExtinctions: "asset",
  EyeEvolution: "asset",
  NaturalSelection: "asset",
  GeneticDrift: "asset",
  CoralReef: "asset",
  Compost: "asset",
  Succession: "asset",
  Speciation: "asset",
  Homology: "asset",
  TreeOfLife: "asset",
  Decompression: "asset",
  BabyTeeth: "asset",
  Atp: "asset",
  CarbonCycle: "asset",
  NitrogenCycle: "asset",
  Migration: "asset",
  Heartworm: "asset",
  AntTrail: "asset",
  Cloning: "asset",
  ReflexArc: "asset",
  Taste: "asset",
  Sneeze: "asset",
  Hiccup: "asset",
  Smell: "asset",
  Cough: "asset",
  OneBreath: "asset",
  BloodSugarBalance: "asset",
  GlycatedHemoglobin: "asset",
  HemoglobinOxygen: "asset",
  SickleCell: "asset",
  Dialysis: "asset",
  Osteoporosis: "asset",
  FattyLiver: "asset",
  Ivf: "asset",
  Migraine: "asset",
  Concussion: "asset",
  Parkinsons: "asset",
  Sepsis: "asset",
  CellCycle: "asset",
  Placenta: "asset",
  BeatingHeart: "asset",
  HighBloodPressure: "asset",
  Pacemaker: "asset",
  Colonoscopy: "asset",
  RadiationTherapy: "asset",
  Memory: "asset",
  Alzheimers: "asset",
  NeuromuscularJunction: "asset",
  FrankStarling: "asset",
  StomachAcid: "asset",
  Glaucoma: "asset",
  RheumatoidArthritis: "asset",
  Biopsy: "asset",
  Spirometry: "asset",
  VentilationPerfusion: "asset",
  Gastrulation: "asset",
  Complement: "asset",
  WesternBlot: "asset",
  ApoptosisPathways: "asset",
  LoopOfHenle: "asset",
  Gluconeogenesis: "asset",
  LeftRight: "asset",
  ToothDecay: "asset",
  BodyIron: "asset",
  Pneumonia: "asset",
  Eczema: "asset",
  Fermentation: "asset",
  Ketosis: "asset",
  AutoimmuneDisease: "asset",
  CeliacDisease: "asset",
  AtrialFibrillation: "asset",
  MultipleSclerosis: "asset",
  CysticFibrosis: "asset",
  Stroke: "asset",
  GutBrain: "asset",
  KidneyStone: "asset",
  Gallstones: "asset",
  Appendicitis: "asset",
  Splicing: "asset",
  LacOperon: "asset",
  SleepApnea: "asset",
  Cataract: "asset",
  GramStain: "asset",
  KneeOsteoarthritis: "asset",
  KneeInjuries: "asset",
  EnzymeAction: "asset",
  CardiacArrest: "asset",
  WaterCycle: "asset",
  FoodWeb: "asset",
  Mimicry: "asset",
  Symbiosis: "asset",
  Biomes: "asset",
  CollapsedLung: "asset",
  Hernia: "asset",
  PredatorPrey: "asset",
  Depression: "asset",
  PopulationGrowth: "asset",
  Climate: "asset",
  Storms: "asset",
  Electricity: "asset",
  Magnetism: "asset",
  Machines: "asset",
  Osmosis: "asset",
  Plates: "asset",
  Volcano: "asset",
  Rocks: "asset",
  EarthHistory: "asset",
  Light: "asset",
  SoundWaves: "asset",
  GelElectrophoresis: "asset",
  Epidemic: "asset",
  BackPain: "asset",
  Seizures: "asset",
  Menopause: "asset",
  Copd: "asset",
  Seasons: "asset",
  Moon: "asset",
  SolarSystem: "asset",
  Stars: "asset",
  Forces: "asset",
  Heat: "asset",
  Atoms: "asset",
  Cosmos: "asset",
  Reactions: "asset",
  Endocytosis: "asset",
  Digestion: "asset",
  Virus: "asset",
  Fungus: "asset",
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

/**
 * Whether a value is a table of pins, as a story's beats carry: each a
 * version and its sources' ids. Their form, not whether this build
 * knows each source: SOURCES grows with every species, and a host that
 * reads pins doesn't hold it (sources.ts). A story made where a newer
 * source is known still forks here, and credits list only the sources
 * known where they are shown (assetCredits).
 */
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
        (s) => typeof s === "string" && SOURCE_ID.test(s),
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
 * The sources a story's beats owe a credit, by id, sorted: those of
 * each asset they draw, as its pin names them. A name with no asset
 * owes nothing.
 */
export function owedSources(
  entries: readonly {
    readonly beat: unknown;
    readonly assets?: AssetTable;
  }[],
): string[] {
  const owed = new Set<string>();
  for (const pin of Object.values(storyPins(entries))) {
    for (const id of pin.sources) {
      owed.add(id);
    }
  }
  return [...owed].sort();
}

/**
 * The credits a story's beats owe, by source id: one for each source
 * known here. A player, which doesn't hold SOURCES, loads the ones it
 * owes instead (packages/viewer's chunks/drawings.ts).
 */
export function assetCredits(
  entries: readonly {
    readonly beat: unknown;
    readonly assets?: AssetTable;
  }[],
): [string, AssetSource][] {
  return owedSources(entries)
    .filter((id) => Object.hasOwn(SOURCES, id))
    .map((id) => [id, SOURCES[id]!]);
}

/**
 * What an asset must say of a source as SOURCES says it: all but the
 * address. A page moves without a word of its credit changing, and the
 * link shown is SOURCES' own, so one that moved is mended there alone.
 */
const creditOf = ({ url: _, ...credit }: Partial<AssetSource>): string =>
  JSON.stringify(credit);

/**
 * Why an asset object breaks the contract, in words, or [] when it
 * keeps it: what publishing and every host that reads one checks. A
 * `pinned` one may be a version since replaced: its bytes never change,
 * so it credits its sources in the words they had when it was made, and
 * need only name ones known. What is shown is SOURCES' own (`assetCredits`).
 */
export function assetProblems(
  value: unknown,
  { pinned = false }: { readonly pinned?: boolean } = {},
): string[] {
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
  strings("subject", false);
  strings("lacks", false);
  strings("notes", false);
  if (a.person !== undefined && a.person !== true) {
    out.push(`"person" is true, or left out`);
  }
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
      const offered: unknown = p?.offered;
      if (offered !== undefined && offered !== false) {
        out.push(`the part "${String(p.key)}": "offered" is false or left out`);
      }
      const laid: unknown = p?.laid;
      if (laid !== undefined && laid !== true) {
        out.push(`the part "${String(p.key)}": "laid" is true or left out`);
      }
      const enlarged: unknown = p?.enlarged;
      if (
        enlarged !== undefined &&
        !(typeof enlarged === "number" && enlarged > 1)
      ) {
        out.push(
          `the part "${String(p.key)}": "enlarged" is how many times its size it is, over 1, or left out`,
        );
      }
      if (p?.terms !== undefined) {
        out.push(...termProblems(String(p.key), p.terms));
      }
    }
    if (Array.isArray(a.subject)) {
      for (const k of a.subject) {
        if (!keys.has(String(k))) {
          out.push(`"subject" names "${String(k)}", which is no part's key`);
        }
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
      } else if (!pinned && creditOf(s) !== creditOf(known)) {
        out.push(
          `the source "${known.id}" must be credited as SOURCES credits it`,
        );
      }
    }
  }
  const some = (list: unknown, is: (x: Record<string, unknown>) => boolean) =>
    Array.isArray(list) &&
    list.some((x: Record<string, unknown> | null) => x !== null && is(x));
  const laidParts = some(a.parts, (p) => p.laid === true);
  const credited = some(a.sources, (s) => s.id === LAID);
  if (laidParts !== credited) {
    out.push(
      `"sources" credits "${LAID}" where a part is "laid", and only there`,
    );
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
    "subject",
    "lacks",
    "notes",
    "person",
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
