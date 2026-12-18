/**
 * Writes each species' asset (src/species.ts) from its spec:
 *
 *     node packages/scene/scripts/species.ts [name…]
 *
 * reads rigs/specs/<name>.json (every spec when no name is given) and
 * writes rigs/species/<name>.json, the asset itself, in the contract's
 * bytes (catalog.ts's encodeAsset). A spec holds what a person decides:
 * the name and title, the plan and its build, the terms, the sources
 * and what was read in each (cites), and the checks made by looking.
 * The script adds what follows from them: the parts the plan's drawing
 * keys for that build, the plan's anchors, the provenance and standing.
 *
 * As anatomy.ts writes figures: a species whose body and head are the
 * same keeps its making, so the same spec writes the same version; any
 * other change follows the version it replaces. That is the version
 * on the main branch, which a story may have pinned, so it is kept in
 * rigs/kept/<name>/<version>.json, drawable for good; one only written
 * on a branch, before it lands, leaves nothing behind. A spec the contract or
 * the plan's own schema refuses writes nothing, and says why.
 *
 * What the script adds changes with the plan as well as with the spec:
 * a part a plan learns to draw is in no asset until the plan's species
 * are written again, which species.test.ts holds every one to.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { Asset, AssetSource, Provenance } from "../src/catalog.ts";
import {
  ASSET_FORMAT,
  SOURCES,
  assetProblems,
  encodeAsset,
} from "../src/catalog.ts";
import type { RenderContext } from "../src/component.ts";
import type { SpeciesBody, SpeciesCite } from "../src/species.ts";
import {
  SPECIES_FAMILY,
  SPECIES_KIND,
  speciesParts,
  speciesProblems,
} from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RIGS = path.join(HERE, "..", "rigs");
const SPECS = path.join(RIGS, "specs");
const OUT = path.join(RIGS, "species");
/** Versions an asset on the main branch had, for the stories that pin them. */
const KEPT = path.join(RIGS, "kept");

/** What a person decides about a species. */
export interface SpeciesSpec {
  readonly name: string;
  readonly title: string;
  readonly plan: string;
  readonly build: Readonly<Record<string, unknown>>;
  readonly sexes?: SpeciesBody["sexes"];
  /** What a reader must be told of it: extinct, and what is inferred. */
  readonly notes?: readonly string[];
  readonly terms: Readonly<Record<string, readonly string[]>>;
  /** The sources' ids, each in SOURCES. */
  readonly sources: readonly string[];
  readonly cites: readonly SpeciesCite[];
  readonly checked?: Provenance["checked"];
}

/** The plan's anchors a species lists, with their plain names. */
const ANCHORS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  Quadruped: {
    nose: "tip of the nose",
    mouth: "mouth",
    eye: "eye",
    ear: "ear",
    head: "top of the head",
    tail: "tip of the tail",
    rump: "rump",
    paw: "front foot",
    saddle: "back, where a rider sits",
  },
  Avian: {
    beak: "tip of the beak",
    mouth: "mouth",
    eye: "eye",
    head: "top of the head",
    wing: "wing",
    tail: "tip of the tail",
    feet: "feet",
    belly: "belly",
    neck: "middle of a long neck",
  },
  Fish: {
    nose: "tip of the snout",
    mouth: "mouth",
    eye: "eye",
    head: "top of the head",
    gills: "gills",
    dorsal: "tip of the dorsal fin",
    pectoral: "tip of the pectoral fin",
    tail: "tip of the tail fin",
    belly: "belly",
    spiracle: "spiracle",
    sting: "sting",
  },
  Serpent: {
    nose: "tip of the snout",
    mouth: "mouth",
    eye: "eye",
    head: "top of the head",
    tongue: "tip of the tongue",
    neck: "neck",
    belly: "belly",
    tail: "tip of the tail",
  },
  Reptile: {
    nose: "tip of the snout",
    mouth: "mouth",
    eye: "eye",
    head: "top of the head",
    tongue: "tip of the tongue",
    back: "back",
    belly: "belly",
    foot: "front foot",
    tail: "tip of the tail",
    casque: "top of the casque",
  },
  Insect: {
    head: "top of the head",
    eye: "eye",
    antenna: "tip of the antenna",
    mouth: "mouthparts",
    thorax: "thorax",
    wing: "wing",
    abdomen: "tip of the abdomen",
    foot: "front foot",
    pattern: "a marking",
    hairs: "the coat of hairs",
  },
  Arachnid: {
    carapace: "carapace",
    eye: "eye",
    fangs: "fangs",
    palp: "tip of the pedipalp",
    abdomen: "abdomen",
    tail: "hind end (the sting, on a scorpion)",
    foot: "front foot",
  },
  Cetacean: {
    nose: "tip of the snout",
    mouth: "mouth",
    eye: "eye",
    head: "top of the head",
    blowhole: "blowhole",
    dorsal: "tip of the dorsal fin",
    flipper: "tip of the flipper",
    fluke: "tip of the flukes",
    belly: "belly",
  },
  Chelonian: {
    nose: "tip of the snout",
    mouth: "mouth",
    eye: "eye",
    head: "top of the head",
    shell: "top of the shell",
    foot: "front foot",
    tail: "tip of the tail",
  },
  Anuran: {
    nose: "tip of the snout",
    mouth: "mouth",
    eye: "eye",
    head: "top of the head",
    back: "back, at the hips",
    throat: "throat",
    hand: "front foot",
    foot: "hind foot",
    tail: "tip of the tail (a tadpole's), or the vent",
  },
  Primate: {
    nose: "tip of the nose",
    mouth: "mouth",
    eye: "eye",
    head: "top of the head",
    chest: "chest",
    back: "middle of the back",
    hand: "near hand",
    handFar: "far hand",
    foot: "near foot",
    footFar: "far foot",
    tail: "tip of the tail, or the rump",
  },
  Cephalopod: {
    eye: "eye",
    head: "head",
    mantle: "mantle",
    apex: "tip of the mantle",
    siphon: "mouth of the siphon",
    beak: "beak, hidden at the center of the arms",
    arm: "near second arm",
    tentacle: "tentacle club",
    fin: "near fin",
    shell: "top of the shell",
    umbilicus: "umbilicus",
    hood: "hood",
    tentacles: "tip of a tentacle",
  },
  Crustacean: {
    carapace: "top of the carapace",
    rostrum: "tip of the rostrum",
    eye: "eye",
    mouth: "mouth",
    claw: "tip of the claw, the larger one if they differ",
    foot: "foot of the first walking leg",
    abdomen: "abdomen",
    tail: "end of the telson",
    back: "hind edge of the carapace",
  },
  Annelid: {
    head: "tip of the prostomium",
    mouth: "mouth",
    tail: "end of the pygidium",
    clitellum: "middle of the clitellum",
    sucker: "hind sucker",
    gills: "a middle gill",
    parapodium: "a near parapodium",
    crown: "tips of the crown",
    tube: "middle of the tube",
  },
  Gastropod: {
    head: "front of the head",
    mouth: "mouth",
    tail: "end of the foot",
    shell: "middle of the shell",
    apex: "apex of the shell",
    aperture: "aperture",
    tentacles: "tip of a near tentacle",
    eye: "a near eye",
    pneumostome: "pneumostome",
    siphon: "tip of the siphon",
    operculum: "operculum",
    mantle: "middle of the mantle",
    gills: "the gills",
    rhinophores: "tip of a near rhinophore",
  },
  Bivalve: {
    rightValve: "middle of the right valve",
    leftValve: "middle of the left valve",
    umbo: "umbo",
    hinge: "middle of the hinge",
    ligament: "ligament",
    mantle: "mantle edge in the gape",
    eyes: "a near eye",
    foot: "tip of the foot",
    incurrentSiphon: "incurrent siphon",
    excurrentSiphon: "excurrent siphon",
    byssus: "byssal threads",
  },
  Bat: {
    head: "head",
    mouth: "mouth",
    muzzle: "muzzle",
    eye: "eye",
    ear: "ear",
    tragus: "tragus",
    body: "body",
    humerus: "upper arm",
    elbow: "elbow",
    forearm: "forearm",
    wrist: "wrist",
    thumb: "thumb's claw",
    metacarpals: "hand",
    phalanges: "third finger's phalanges",
    digit2: "tip of the second finger",
    digit3: "tip of the third finger",
    digit4: "tip of the fourth finger",
    digit5: "tip of the fifth finger",
    wingtip: "wingtip",
    propatagium: "membrane before the arm",
    dactylopatagium: "membrane between the fingers",
    plagiopatagium: "wing membrane to the body",
    uropatagium: "tail membrane",
    calcar: "calcar",
    leg: "leg",
    foot: "foot",
    tail: "tail",
  },
  Pinniped: {
    nose: "tip of the nose",
    mouth: "mouth",
    eye: "eye",
    head: "top of the head",
    back: "back",
    belly: "belly",
    tail: "tail",
    foreflipper: "foreflipper",
    hindflipper: "hind flipper",
    tusks: "tusks",
  },
  Marsupial: {
    nose: "tip of the nose",
    eye: "eye",
    ear: "ear",
    head: "top of the head",
    back: "back",
    belly: "belly",
    hand: "forepaw",
    foot: "hind foot",
    tail: "tail tip",
    pouch: "pouch",
    joey: "joey",
    tree: "tree",
  },
  Syngnathid: {
    mouth: "mouth",
    snout: "snout",
    eye: "eye",
    head: "head",
    coronet: "coronet",
    body: "trunk",
    tail: "tail tip",
    dorsalFin: "dorsal fin",
    pectoralFin: "pectoral fin",
    pouch: "brood pouch",
    leaves: "a leafy appendage",
  },
  Dinosaur: {
    head: "top of the head",
    eye: "eye",
    mouth: "mouth",
    nose: "nostril",
    neck: "neck",
    back: "back",
    belly: "belly",
    hip: "hip",
    tail: "middle of the tail",
    tailTip: "tail tip",
    foot: "hind foot",
    hand: "hand",
    arm: "elbow",
    horn: "tip of a brow horn",
    frill: "frill",
    plate: "the greatest plate",
    spikes: "tail spikes",
  },
  Monotreme: {
    nose: "tip of the snout",
    snout: "snout",
    eye: "eye",
    head: "head",
    back: "back",
    belly: "belly",
    tail: "tail tip",
    forefoot: "forefoot",
    hindfoot: "hind foot",
    spur: "ankle spur",
  },
  Myriapod: {
    head: "head",
    eyes: "ocelli",
    antennae: "tip of an antenna",
    body: "middle of the back",
    legs: "a leg's knee",
    tail: "tail end",
    forcipules: "forcipules",
    ultimateLegs: "tip of a last leg",
    collum: "collum",
    telson: "telson",
  },
  Salamander: {
    nose: "snout",
    mouth: "mouth",
    eye: "eye",
    head: "head",
    back: "middle of the back",
    belly: "belly",
    flank: "flank",
    foreleg: "near elbow",
    hindleg: "near knee",
    foot: "near forefoot",
    vent: "vent",
    tail: "tip of the tail",
    gills: "external gills",
    fin: "fin",
    parotoid: "parotoid gland",
  },
  Echinoderm: {
    disc: "middle of the disc",
    arm: "middle of the leading arm",
    tip: "tip of the leading arm",
    test: "the test",
    ambulacra: "a near ambulacrum",
    madreporite: "madreporite",
    spines: "spines",
    armSpines: "spines along an arm",
    eyespot: "eyespot under the leading arm's tip",
    tubeFeet: "tube feet",
    mouth: "mouth",
    peristome: "peristome",
    teeth: "teeth",
    periproct: "periproct",
    apicalDisc: "apical disc",
    radialShields: "radial shields",
    jaws: "jaws",
    bursalSlits: "bursal slits",
    body: "middle of the body",
    anus: "anus",
    tentacles: "feeding tentacles",
    papillae: "papillae",
    sole: "sole",
  },
  Cnidarian: {
    bell: "top of the bell",
    margin: "margin of the bell",
    mouth: "mouth",
    arm: "tip of an oral arm",
    tentacle: "tip of a tentacle",
    pedalium: "pedalium",
    column: "middle of the column",
    foot: "foot",
    bud: "bud",
  },
  Sponge: {
    body: "middle of the body",
    osculum: "osculum",
    ostia: "pores of the skin",
    base: "base",
    rock: "rock",
    chimney: "an oscular chimney",
    stalk: "stalk",
    tip: "tip of the highest branch",
  },
  Coral: {
    colony: "middle of the colony",
    crown: "crown of the colony",
    base: "base",
    branch: "a branch",
    tip: "tip of the highest branch",
    axial: "an axial corallite",
    plate: "top of the plate",
    stalk: "stalk",
    margin: "growing margin",
    branchlet: "a branchlet",
    corallite: "a corallite",
    polyp: "a polyp",
    valley: "a valley",
    ridge: "a ridge",
    groove: "a groove",
  },
  Plant: {
    base: "base of the stem",
    stem: "the stem",
    top: "top of the stem",
    leaf: "a leaf",
    flower: "the flower",
    roots: "the roots",
    trunk: "the trunk",
    crown: "the crown",
  },
};

/**
 * The views a body plan draws: in profile, and those drawn whole in 3D
 * from above as well. Fish draws a ray's disc from above (and below),
 * and cuts a shark open; Reptile cuts a crocodilian's head open.
 */
const VIEWS: Readonly<
  Record<
    string,
    | readonly string[]
    | ((build: Readonly<Record<string, unknown>>) => readonly string[])
  >
> = {
  Fish: (build) =>
    build.body === "disc"
      ? ["top"]
      : build.gills === "slits"
        ? ["lateral", "section"]
        : ["lateral"],
  Serpent: ["lateral", "top"],
  Reptile: (build) =>
    build.head === "crocodile" || build.head === "alligator"
      ? ["lateral", "top", "section"]
      : ["lateral", "top"],
  Insect: ["lateral", "top"],
  Arachnid: ["lateral", "top"],
  Cetacean: ["lateral", "top"],
  Chelonian: ["lateral", "top"],
  Anuran: ["lateral", "top"],
  Primate: ["lateral", "front"],
  Cephalopod: ["lateral", "top"],
  Crustacean: ["lateral", "top"],
  Cnidarian: ["lateral", "top"],
  Annelid: ["lateral", "top"],
  Gastropod: ["lateral", "top", "section"],
  Bivalve: ["lateral", "top", "front", "section"],
  Echinoderm: ["top", "lateral", "section"],
  Bat: ["top", "lateral", "front"],
  Myriapod: ["top", "lateral"],
  Marsupial: ["lateral"],
  Pinniped: ["lateral", "dorsal"],
  Syngnathid: ["lateral"],
  Dinosaur: ["lateral"],
  Monotreme: ["lateral", "top"],
  Salamander: ["lateral", "top"],
  Sponge: ["lateral", "top", "section"],
  Coral: ["lateral", "top", "section"],
  Plant: ["lateral", "section"],
};

function viewsOf(
  plan: string,
  build: Readonly<Record<string, unknown>>,
): readonly string[] {
  const v = VIEWS[plan] ?? ["lateral"];
  return typeof v === "function" ? v(build) : v;
}

/**
 * What a body plan's render reads of its context at rest: nothing of
 * the scene, so a context that has none of it is enough.
 */
const AT_REST = new Proxy({} as RenderContext, {
  get: (_t, key) =>
    key === "asset" || key === "image" || key === "nodeInfo"
      ? () => undefined
      : key === "assetNames" || key === "imageNames" || key === "neighbors"
        ? () => []
        : undefined,
});

/** The asset a spec makes, made by `made`. */
export function speciesAsset(
  spec: SpeciesSpec,
  made: Provenance["made"],
): Asset<SpeciesBody> {
  const comp = STANDARD_COMPONENTS.get(spec.plan);
  if (comp === undefined) {
    throw new Error(`${spec.name}: no component "${spec.plan}"`);
  }
  const parts = speciesParts(spec.plan, comp, spec.build, AT_REST);
  const anchors = Object.keys(
    comp.anchors?.(comp.props.parse(spec.build), AT_REST) ?? {},
  )
    .filter((k) => ANCHORS[spec.plan]?.[k] !== undefined)
    .map((k) => ({ key: k, name: ANCHORS[spec.plan]![k]! }));
  const checked = spec.checked ?? [];
  return {
    format: ASSET_FORMAT,
    name: spec.name,
    family: SPECIES_FAMILY,
    kind: SPECIES_KIND,
    title: spec.title,
    views: viewsOf(spec.plan, spec.build),
    ...(spec.notes === undefined ? {} : { notes: spec.notes }),
    terms: spec.terms,
    parts,
    ...(anchors.length === 0 ? {} : { anchors }),
    sources: spec.sources.map((id) => {
      const s: AssetSource | undefined = SOURCES[id];
      if (s === undefined) {
        throw new Error(`${spec.name}: no source "${id}" in SOURCES`);
      }
      return s;
    }),
    provenance: { made, ...(checked.length === 0 ? {} : { checked }) },
    standing: checked.length === 0 ? "draft" : "checked",
    body: {
      plan: spec.plan,
      build: spec.build,
      ...(spec.sexes === undefined ? {} : { sexes: spec.sexes }),
      cites: spec.cites,
    },
  };
}

function versionOf(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

/**
 * A file's text on the main branch, where this one left it: what a story
 * may have pinned. Without a main branch to ask, as last committed;
 * undefined for a file that never was.
 */
function published(file: string): string | undefined {
  const git = (...args: string[]): string =>
    execFileSync("git", args, {
      cwd: path.dirname(file),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  let from = "HEAD";
  try {
    from = git("merge-base", "HEAD", "origin/main").trim();
  } catch {
    // No such branch here.
  }
  try {
    return git("show", `${from}:./${path.basename(file)}`);
  } catch {
    return undefined;
  }
}

/**
 * Writes a species' asset: made today, unless its body is the main
 * branch's, whose making stands; a new version follows the one it
 * replaces, which is kept. Throws, writing nothing, for one the rules
 * refuse.
 */
export function writeSpecies(spec: SpeciesSpec): {
  readonly file: string;
  readonly version: string;
} {
  const file = path.join(OUT, `${spec.name}.json`);
  const was =
    published(file) ??
    (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined);
  const had =
    was === undefined ? undefined : (JSON.parse(was) as Asset<SpeciesBody>);
  const today = {
    by: "VizMode's scripts/species.ts",
    at: new Date().toISOString().slice(0, 10),
  };
  let asset = speciesAsset(spec, today);
  if (had !== undefined) {
    if (JSON.stringify(had.body) === JSON.stringify(asset.body)) {
      asset = {
        ...speciesAsset(spec, had.provenance.made),
        ...(had.follows === undefined ? {} : { follows: had.follows }),
      };
    }
    if (encodeAsset(asset) !== was) {
      asset = { ...asset, follows: versionOf(was!) };
    }
  }
  const problems = [
    ...assetProblems(asset),
    ...speciesProblems(asset, STANDARD_COMPONENTS),
  ];
  if (problems.length > 0) {
    throw new Error(`${spec.name}: ${problems.join("; ")}`);
  }
  const text = encodeAsset(asset);
  if (was !== undefined && text !== was) {
    const dir = path.join(KEPT, spec.name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${versionOf(was)}.json`), was);
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(file, text);
  return { file, version: versionOf(text) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const asked = process.argv.slice(2);
  const names =
    asked.length > 0
      ? asked
      : fs
          .readdirSync(SPECS)
          .filter((f) => f.endsWith(".json"))
          .map((f) => f.slice(0, -5))
          .sort();
  let failed = false;
  for (const name of names) {
    try {
      const spec = JSON.parse(
        fs.readFileSync(path.join(SPECS, `${name}.json`), "utf8"),
      ) as SpeciesSpec;
      const { version } = writeSpecies(spec);
      console.log(`${name}: ${version}`);
    } catch (err) {
      failed = true;
      console.error((err as Error).message);
    }
  }
  process.exitCode = failed ? 1 : 0;
}
