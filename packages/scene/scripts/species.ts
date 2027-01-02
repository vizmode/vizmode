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
 * Then it writes what every species can do, for the search
 * (scripts/motions.ts).
 *
 * A species whose body and head are the same keeps its making, so the
 * same spec writes the same version; any other change follows the
 * version on the main branch (published.ts), which a story may have
 * pinned, so it is kept in rigs/kept/<name>/<version>.json, drawable for
 * good. One only written on a branch, before it lands, leaves nothing
 * behind. A spec the contract or the plan's own schema refuses writes
 * nothing, and says why.
 *
 * What the script adds changes with the plan as well as with the spec:
 * a part a plan learns to draw is in no asset until the plan's species
 * are written again, which species.test.ts holds every one to.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Asset, AssetSource, Provenance } from "../src/catalog.ts";
import { ASSET_FORMAT, SOURCES, assetProblems } from "../src/catalog.ts";
import type { SpeciesBody, SpeciesCite } from "../src/species.ts";
import {
  SPECIES_FAMILY,
  kindOf,
  speciesParts,
  speciesProblems,
} from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { AT_REST } from "./at-rest.ts";
import { writeMotions } from "./motions.ts";
import { successor, writeSuccessor } from "./published.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RIGS = path.join(HERE, "..", "rigs");
const SPECS = path.join(RIGS, "specs");
const OUT = path.join(RIGS, "species");

/** What a person decides about a species. */
export interface SpeciesSpec {
  readonly name: string;
  readonly title: string;
  readonly plan: string;
  readonly build: Readonly<Record<string, unknown>>;
  readonly sexes?: SpeciesBody["sexes"];
  /** What a reader must be told of it: extinct, and what is inferred. */
  readonly notes?: readonly string[];
  /** True for a drawing of a person, or of a part of a person's body (AssetHead). */
  readonly person?: true;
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
    antlers: "antlers",
    branch: "branch",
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
    lure: "light of the lure",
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
    oldShell: "the old shell, with molt",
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
  Flatworm: {
    head: "head",
    tail: "tail end",
  },
  Tick: {
    body: "middle of the body",
    scutum: "scutum",
    mouthparts: "mouthparts",
    hypostome: "hypostome",
    leg1: "tip of a first leg",
  },
  SeaOtter: {
    head: "head",
    mouth: "mouth",
    chest: "chest",
    belly: "belly",
    foreleg: "a foreleg",
    paw: "a forepaw",
    hindFoot: "a hind foot's longest toe",
    tail: "tail",
    stone: "the stone on its chest",
    mussel: "the mussel it holds",
  },
  HermitCrab: {
    shell: "middle of the shell",
    claw: "large claw",
    smallClaw: "small claw",
    carapace: "carapace",
    abdomen: "abdomen, at the shell's opening",
    eyes: "an eye",
    antennae: "an antenna",
    legs: "a walking leg",
  },
  Isopod: {
    head: "head",
    tergites: "middle of the back",
    pleotelson: "pleotelson",
    antennae: "second antenna's elbow",
    legs: "a leg",
  },
  Tardigrade: {
    mouth: "mouth",
    head: "head",
    back: "middle of the back",
    tail: "rear end",
    foot: "a front foot",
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
  Fungus: {
    cap: "cap",
    top: "top",
    stipe: "stalk",
    gills: "gills",
    pores: "pores",
    mycelium: "mycelium",
    root: "tree root",
    stolons: "a stolon",
    rhizoids: "rhizoids",
    sporangia: "a sporangium",
    sporangiophores: "a sporangium's stalk",
    lobes: "a lobe at the edge",
    apothecia: "a cup",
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
  Cell: {
    nucleus: "nucleus",
    nucleolus: "nucleolus",
    macronucleus: "macronucleus",
    nucleoid: "nucleoid",
    bud: "bud",
    crossover: "where two chromosomes exchanged pieces",
    left: "the cell at the left",
    right: "the cell at the right",
    mouth: "mouth of the gullet",
    reservoir: "the pocket its flagella stand in",
    nutrients: "some of its food, in the water",
    front: "front end",
    back: "rear end",
    start: "start of the axon",
    node1: "the first node of Ranvier",
    end: "a terminal of the axon",
    signal: "where the signal is",
    cleft: "the synaptic cleft",
    dock: "a docked vesicle",
    dimple: "middle of the dimple",
    prey: "its prey",
  },
  MuscleFiber: {
    nucleus: "a nucleus",
    cut: "where its membrane is cut back",
    end: "its cut end",
    signal: "where the signal is",
    mLine: "middle of the sarcomere",
    zDisc: "the Z disc at its right",
    zDiscLeft: "the Z disc at its left",
    tip: "free end of a thin filament",
  },
  Epithelium: {
    surface: "its free surface",
    base: "base of the cells",
    border: "a border between two cells",
  },
  Membrane: {
    outside: "the water outside the cell",
    inside: "the water inside the cell",
    middle: "the middle of the membrane",
  },
  Dna: {
    start: "where its gene begins",
    end: "where its gene ends",
    at: "where it is being copied or read",
  },
  Pcr: {
    target: "over the stretch that is copied",
    thermometer: "the top of what is in the thermometer",
  },
  OpenChromatin: {
    closed: "the middle of the closed stretch",
    gene: "where the gene is read from",
    reading: "RNA polymerase, or where it comes to",
  },
  Telomere: {
    tip: "the end of the strand that is built on",
    overhang: "the single strand past its partner",
    telomerase: "the middle of telomerase, or where it comes to",
    repeat: "over one repeat of TTAGGG",
  },
  Ribosome: {
    ribosome: "the ribosome, wherever it is along the RNA",
    exit: "where the protein leaves it",
    codon: "the codon in its middle site",
  },
  Chromatin: {
    middle: "the middle of the view",
    top: "the top of it",
    bar: "the scale bar",
  },
  Antibody: {
    site: "the binding site on its right arm",
    site2: "the one on its left",
    hinge: "where its arms meet its stem",
    stem: "the foot of its stem",
  },
  ImmuneResponse: {
    match: "the B cell whose receptors fit the germ, at first",
    germs: "where the germs are",
    memory: "a memory cell, once there are any",
    now: "the moment on the curve",
    first: "the day of the first meeting, on the curve",
    second: "the day of the second",
  },
  KillerTCell: {
    killer: "the killer T cell, wherever it is",
    contact: "where it holds the infected cell",
    infected: "the infected cell, and then the middle of its bodies",
    healthy: "the healthy cell",
    next: "the next infected cell",
  },
  Plasmodium: {
    parasite: "the parasite, wherever it is",
    cell: "the middle of the red cell it enters",
    entry: "where it goes in",
    opening: "where the cell bursts",
    next: "another red cell, which the merozoites hold at the end",
  },
  Respiration: {
    cristae: "a crista, where the inner membrane folds in",
    wheel: "the part of ATP synthase that turns",
  },
  Clot: {
    blood: "the middle of the blood",
    gap: "the middle of where the wall is cut",
  },
  InsulinUptake: {
    receptor: "the insulin receptor",
    vesicles: "the first vesicle of carriers",
    extracellularFluid: "the tissue fluid outside, among the glucose",
    cytoplasm: "the cell's inside, clear of all else",
  },
  Allergy: { mastCell: "the mast cell" },
  Vaccination: { illness: "the line above which the germ makes one ill" },
  HerdImmunity: { firstCase: "the one already ill" },
  Antibiotic: {},
  AntibioticResistance: {},
  Fever: {},
  Healing: {},
  MuscleRepair: {},
  BloodTypes: {},
  Transfusion: {},
  RhPregnancy: {},
  Placenta: {},
  Digestion: {},
  Atherosclerosis: {
    channel: "the middle of the channel",
    crossSection: "the cut across",
  },
  Cancer: {},
  Chemotherapy: {},
  Immunotherapy: {},
  DrugReceptor: {},
  Inheritance: {},
  Enzyme: {
    pocket: "the middle of its pocket",
  },
  Photosynthesis: {
    stoma: "the stoma its gases pass through",
    xylem: "the vein's xylem, which brings water",
    phloem: "the vein's phloem, which takes sugar",
    palisade: "a palisade cell",
  },
  Gill: {
    mouth: "its mouth",
    gillCover: "the edge of a gill cover",
    gillArches: "a gill arch",
    gillFilaments: "a gill filament",
  },
  Ear: {
    eardrum: "the eardrum's tip",
    ovalWindow: "the oval window",
    roundWindow: "the round window",
    notePlace: "where the note is heard",
    farEnd: "the cochlea's far end",
  },
  Tooth: {
    groove: "the groove on top, where a cavity starts",
    chamber: "the pulp's chamber",
    rootTip: "a root's tip",
    neck: "the tooth's neck, at the gum",
    outside: "the crown's outside",
  },
  LooseCrystals: {
    bend: "the middle of the jelly",
    noseTip: "the tip of the nose",
  },
  Skin: {
    pore: "where the sweat gland opens",
    hairBulb: "the hair's root, at its bottom",
    freeEndings: "the nerve's free endings, in the epidermis",
    surface: "the skin's surface, enlarged",
    bed: "the bottom of the epidermis, enlarged",
  },
  MenstrualCycle: {
    opening: "where the follicle opens",
    cavityTop: "the top of the space in the uterus",
    chartNow: "the day drawn, over the chart",
  },
  Pregnancy: {
    navelPoint: "the mother's navel",
    babysHead: "the middle of the baby's head",
    wombTop: "the top of the womb",
  },
  CambrianExplosion: {
    cambrianStart: "the start of the Cambrian, on the timeline",
    chengjiang: "the date of the Chengjiang fossils",
    burgessShale: "the date of the Burgess Shale's fossils",
    wholeTime: "this stretch, on the strip of Earth's whole history",
  },
  Oxygenation: {
    greatOxidation: "the Great Oxidation's date, on the chart",
  },
  MassExtinctions: {
    now: "the count's head, at the date drawn",
  },
  Scanner: {
    tubeFocus: "where the X-rays leave the tube",
    detectorMiddle: "the middle of CT's detectors",
    ctBody: "the body in CT",
    protonSpot: "where the enlarged protons are in the body",
    magnetTop: "the MRI's magnet",
    mriBody: "the body in MRI",
  },
  Sleep: {
    hourNow: "the hour of the night, on the hypnogram",
    lastRem: "the night's last REM sleep",
    firstDeepSleep: "the night's first deep sleep",
  },
  Airway: {
    airway: "the airway's open middle",
  },
  Balance: {
    bend: "the middle of the jelly",
    duct: "the canal, across from the jelly",
    noseTip: "the tip of the nose",
  },
  GasExchange: {
    air: "the air in the alveolus",
    wall: "the wall between air and blood",
    blood: "the middle of the blood",
    markedCell: "the red cell that is followed",
  },
  Feather: {
    tip: "its tip",
    base: "the end of its quill",
    hook: "a hook, close up",
  },
  Virus: {
    center: "its center",
    head: "middle of its head",
    foot: "the foot of its tail, where it meets a cell",
    rod: "middle of the whole rod",
    end: "top of the stretch up close, where it grows",
    coatProtein: "the gold protein, from above",
    flatEnd: "middle of its flat end, which has no spikes",
    roundEnd: "tip of its round end",
    nucleoprotein: "the gold protein, on its coil",
    envelope: "its envelope, cut through",
  },
};

/**
 * The views a body plan draws: in profile, and those drawn whole in 3D
 * from above as well. Fish draws a ray's disc from above (and below),
 * and cuts open a shark, and a bony fish whose insides its build gives;
 * Reptile cuts a crocodilian's head open.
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
      : build.hammer === true
        ? ["top", "lateral"]
        : build.electric === true
          ? ["lateral", "section"]
          : build.gills === "slits" || build.insides !== undefined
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
  Anuran: ["lateral", "top", "section"],
  Primate: ["lateral", "front"],
  Cephalopod: (build) =>
    build.form === "squid" ? ["lateral", "top", "section"] : ["lateral", "top"],
  Crustacean: ["lateral", "top"],
  Cnidarian: ["lateral", "top"],
  Annelid: ["lateral", "top"],
  Gastropod: ["lateral", "top", "section"],
  Bivalve: ["lateral", "top", "front", "section"],
  Echinoderm: ["top", "lateral", "section"],
  Bat: ["top", "lateral", "front"],
  Myriapod: ["top", "lateral"],
  Tardigrade: ["lateral"],
  Flatworm: ["top"],
  Tick: ["top", "lateral", "section"],
  Isopod: ["top", "lateral"],
  HermitCrab: ["lateral"],
  SeaOtter: ["lateral"],
  Marsupial: ["lateral"],
  Pinniped: ["lateral", "dorsal"],
  Syngnathid: ["lateral"],
  Dinosaur: ["lateral"],
  Monotreme: ["lateral", "top"],
  Salamander: ["lateral", "top"],
  Sponge: ["lateral", "top", "section"],
  Coral: ["lateral", "top", "section"],
  Plant: ["lateral", "section"],
  Cell: ["section"],
  MuscleFiber: ["section"],
  Epithelium: ["section"],
  Membrane: ["section"],
  Dna: ["side"],
  Ribosome: ["side"],
  Pcr: ["section"],
  Telomere: ["section"],
  OpenChromatin: ["section"],
  // Its nucleus is a slice, as a cell is.
  Chromatin: ["side", "section"],
  Antibody: ["side"],
  ImmuneResponse: ["side"],
  KillerTCell: ["side"],
  Plasmodium: ["section"],
  Photosynthesis: ["section"],
  Enzyme: ["side"],
  MuscleRepair: ["section"],
  BloodTypes: ["section"],
  Transfusion: ["section"],
  RhPregnancy: ["section"],
  Atherosclerosis: ["section"],
  Cancer: ["section"],
  Chemotherapy: ["section"],
  Immunotherapy: ["section"],
  DrugReceptor: ["section"],
  Inheritance: ["section"],
  Healing: ["section"],
  Fever: ["section"],
  AntibioticResistance: ["section"],
  Antibiotic: ["section"],
  HerdImmunity: ["section"],
  Vaccination: ["section"],
  Allergy: ["section"],
  InsulinUptake: ["section"],
  Clot: ["section"],
  Respiration: ["section"],
  Feather: ["lateral"],
  Gill: ["section"],
  GasExchange: ["section"],
  Ear: ["section"],
  Balance: ["section"],
  LooseCrystals: ["section"],
  Tooth: ["section"],
  Skin: ["section"],
  MenstrualCycle: ["section"],
  Endometriosis: ["section", "chart"],
  EarInfection: ["section", "chart"],
  Pregnancy: ["section"],
  Scanner: ["section"],
  CambrianExplosion: ["section"],
  Oxygenation: ["section"],
  MassExtinctions: ["section"],
  EyeEvolution: ["section"],
  NaturalSelection: ["section"],
  GeneticDrift: ["section", "chart"],
  CoralReef: ["section"],
  Compost: ["section"],
  Succession: ["section"],
  Speciation: ["section"],
  Homology: ["section"],
  TreeOfLife: ["section", "chart"],
  Decompression: ["section"],
  BabyTeeth: ["section"],
  Atp: ["section"],
  CarbonCycle: ["section"],
  NitrogenCycle: ["section"],
  Migration: ["top"],
  Heartworm: ["section"],
  AntTrail: ["top"],
  Cloning: ["section"],
  ReflexArc: ["lateral", "section"],
  Taste: ["top", "section"],
  Sneeze: ["lateral", "section"],
  Hiccup: ["lateral", "section"],
  Smell: ["section"],
  Cough: ["lateral", "section"],
  OneBreath: ["lateral", "section"],
  BloodSugarBalance: ["section"],
  GlycatedHemoglobin: ["section"],
  HemoglobinOxygen: ["section"],
  SickleCell: ["section"],
  Dialysis: ["section"],
  Osteoporosis: ["section"],
  FattyLiver: ["section"],
  Ivf: ["section"],
  Migraine: ["section"],
  Concussion: ["section", "chart"],
  Parkinsons: ["section", "chart"],
  Sepsis: ["section"],
  CellCycle: ["section"],
  Placenta: ["section"],
  BeatingHeart: ["section"],
  HighBloodPressure: ["section"],
  Pacemaker: ["section"],
  Colonoscopy: ["section"],
  RadiationTherapy: ["section"],
  Alzheimers: ["section", "chart"],
  Memory: ["side", "section"],
  NeuromuscularJunction: ["section"],
  FrankStarling: ["section", "chart"],
  // From the front of the stomach down to one cell, which is a diagram.
  StomachAcid: ["front", "chart"],
  Glaucoma: ["section", "chart"],
  RheumatoidArthritis: ["section", "chart"],
  Biopsy: ["section"],
  Spirometry: ["side", "chart"],
  VentilationPerfusion: ["section", "chart"],
  Gastrulation: ["top", "section"],
  Complement: ["section", "top"],
  WesternBlot: ["section", "chart"],
  ApoptosisPathways: ["section", "chart"],
  LoopOfHenle: ["section", "chart"],
  Gluconeogenesis: ["section", "chart"],
  LeftRight: ["section", "chart"],
  ToothDecay: ["section", "chart"],
  BodyIron: ["section", "chart"],
  Pneumonia: ["section", "chart"],
  Eczema: ["section", "chart"],
  Fermentation: ["section", "chart"],
  Ketosis: ["section", "chart"],
  AutoimmuneDisease: ["section", "chart"],
  CeliacDisease: ["section", "chart"],
  AtrialFibrillation: ["section", "chart"],
  MultipleSclerosis: ["section", "chart"],
  CysticFibrosis: ["section", "chart"],
  Stroke: ["section", "chart"],
  GutBrain: ["section", "chart"],
  KidneyStone: ["section", "chart"],
  Gallstones: ["section", "chart"],
  Appendicitis: ["section", "chart"],
  Splicing: ["section"],
  LacOperon: ["section", "chart"],
  SleepApnea: ["section", "chart"],
  Cataract: ["section", "chart"],
  GramStain: ["section", "chart"],
  KneeOsteoarthritis: ["section", "chart"],
  KneeInjuries: ["section", "chart"],
  EnzymeAction: ["section", "chart"],
  CardiacArrest: ["section", "chart"],
  WaterCycle: ["section", "chart"],
  FoodWeb: ["section", "chart"],
  Mimicry: ["section", "chart"],
  Symbiosis: ["section", "chart"],
  Biomes: ["section", "chart"],
  CollapsedLung: ["section", "chart"],
  Hernia: ["section", "chart"],
  PredatorPrey: ["section", "chart"],
  Depression: ["section", "chart"],
  PopulationGrowth: ["section", "chart"],
  Climate: ["section", "chart"],
  Storms: ["section", "chart"],
  Electricity: ["section", "chart"],
  Magnetism: ["section", "chart"],
  Machines: ["section", "chart"],
  Osmosis: ["section", "chart"],
  Plates: ["section", "chart"],
  Volcano: ["section", "chart"],
  Rocks: ["section", "chart"],
  EarthHistory: ["section", "chart"],
  Light: ["section", "chart"],
  SoundWaves: ["section", "chart"],
  GelElectrophoresis: ["section", "chart"],
  Epidemic: ["section", "chart"],
  BackPain: ["section", "back", "chart"],
  Seizures: ["section", "chart"],
  Menopause: ["section", "chart"],
  Copd: ["section", "chart"],
  Seasons: ["section", "chart"],
  Moon: ["section", "chart"],
  SolarSystem: ["section", "chart"],
  Stars: ["section", "chart"],
  Forces: ["section", "chart"],
  Heat: ["section", "chart"],
  Atoms: ["section", "chart"],
  Cosmos: ["section", "chart"],
  Reactions: ["section", "chart"],
  Endocytosis: ["section", "chart"],
  // The trip shows the child's insides from the front, and its throat
  // from the side; the food up close (enzymes) is drawn as neither, and
  // the child beside it from the front.
  Digestion: (build) =>
    build.enzymes === true ? ["front"] : ["front", "lateral", "section"],
  Sleep: ["section"],
  Airway: ["section"],
  Virus: ["section"],
  Fungus: (build) =>
    build.form === "lichen" ? ["top", "section"] : ["lateral", "section"],
};

function viewsOf(
  plan: string,
  build: Readonly<Record<string, unknown>>,
): readonly string[] {
  const v = VIEWS[plan] ?? ["lateral"];
  return typeof v === "function" ? v(build) : v;
}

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
    kind: kindOf(spec.plan),
    title: spec.title,
    views: viewsOf(spec.plan, spec.build),
    ...(spec.notes === undefined ? {} : { notes: spec.notes }),
    ...(spec.person === undefined ? {} : { person: spec.person }),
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

/**
 * Writes a species' asset (published.ts says which version it is, and
 * what it follows); the published version it replaces is kept. Throws,
 * writing nothing, for one the rules refuse.
 */
export function writeSpecies(spec: SpeciesSpec): {
  readonly file: string;
  readonly version: string;
} {
  const file = path.join(OUT, `${spec.name}.json`);
  const next = successor(
    file,
    (made) => speciesAsset(spec, made),
    "VizMode's scripts/species.ts",
  );
  const problems = [
    ...assetProblems(next.asset),
    ...speciesProblems(next.asset, STANDARD_COMPONENTS),
  ];
  if (problems.length > 0) {
    throw new Error(`${spec.name}: ${problems.join("; ")}`);
  }
  return { file, version: writeSuccessor(file, next).version };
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
  writeMotions();
  process.exitCode = failed ? 1 : 0;
}
