import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { INTERIOR, SILHOUETTE, tonesOf } from "../src/anatomy.ts";
import type { RGBA } from "../src/color.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  formatColor,
  parseColor,
  toOklab,
} from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { formatIssue } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

/**
 * Figures are drawn as flat illustration draws them: no outline round
 * each part unless the author asks for one, parts told apart by tone,
 * and a dark figure lit so it shows on the dark ground.
 */

const shaper = await testShaper();

function draw(use: string, props: Record<string, unknown>, scale = 1): Frame {
  const s: Scene = {
    name: "test",
    nodes: [
      {
        id: "n",
        use,
        props,
        ...(scale === 1 ? {} : { place: [{ center: [0, 0] }, { scale }] }),
      },
    ],
    params: {},
    camera: {},
  };
  const f = evaluateScene(s, STANDARD_COMPONENTS, shaper);
  const errors = f.issues.filter((i) => i.severity === "error");
  assert.deepEqual(
    errors.map(formatIssue),
    [],
    `${use} ${JSON.stringify(props)}`,
  );
  return f;
}

/** The last key of a mark's path: the part it draws. */
const part = (m: Mark): string => m.key.split("/").at(-1)!;

/** The marks of a part, by any key on its path. */
const marksOf = (f: Frame, name: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(name));

const L = (c: RGBA | null): number => toOklab(c!)[0];
const GROUND = parseColor(BACKGROUND);
const WHITE = parseColor(LIGHT_BACKGROUND);

/** A species' build, as its spec gives it. */
const buildOf = (name: string): Record<string, unknown> =>
  (
    JSON.parse(
      fs.readFileSync(
        new URL(`../rigs/specs/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { build: Record<string, unknown> }
  ).build;

const FIGURES: [string, Record<string, unknown>][] = [
  ["Person", {}],
  ["Person", { facing: "right", pose: "walk", hair: "long", age: 70 }],
  ["Person", { facing: "left", pose: "sit", hair: "curly", mood: "afraid" }],
  ["Person", { pose: "lie", hair: "bun", hairColor: "black", age: 8 }],
  ["Quadruped", {}],
  ["Quadruped", buildOf("european_hedgehog")],
  ["Quadruped", { ...buildOf("european_hedgehog"), curl: 0.5 }],
  ["Quadruped", buildOf("brown_throated_sloth")],
  ["Quadruped", { ...buildOf("european_mole"), tunnel: true, dig: 0.3 }],
  [
    "Quadruped",
    { ...buildOf("north_american_beaver"), work: "tree", done: 0.5 },
  ],
  ["Quadruped", { ...buildOf("north_american_beaver"), work: "dam", done: 1 }],
  ["Quadruped", { ...buildOf("red_deer"), year: 0.94 }],
  ["Quadruped", { ...buildOf("red_deer"), year: 0.6 }],
  ["Quadruped", { color: "black", ears: "pointy", whiskers: true, pant: 1 }],
  [
    "Quadruped",
    { legs: "short", head: "pointed", ears: "round", tail: "thin", unease: 1 },
  ],
  [
    "Quadruped",
    {
      feet: "hooves",
      tail: "hair",
      mane: "crest",
      horns: "short",
      udder: true,
    },
  ],
  ["Avian", {}],
  [
    "Avian",
    {
      face: "front",
      tufts: true,
      iris: "#f2b52a",
      markings: "bars",
      perch: true,
    },
  ],
  ["Avian", { color: "#1c1c22", pose: "fly", brow: true, talons: true }],
  ["Avian", { pose: "fly", feathers: true, bones: true }],
  ["Fish", {}],
  ["Fish", buildOf("longspined_porcupinefish")],
  ["Fish", { ...buildOf("longspined_porcupinefish"), puff: 1 }],
  ["Fish", { ...buildOf("humpback_anglerfish"), mouth: 1 }],
  ["Fish", buildOf("scalloped_hammerhead")],
  ["Fish", { ...buildOf("scalloped_hammerhead"), view: "below" }],
  ["Fish", { ...buildOf("scalloped_hammerhead"), view: "side" }],
  ["Fish", { ...buildOf("giant_oceanic_manta_ray"), swim: 0.25 }],
  ["Fish", { ...buildOf("giant_oceanic_manta_ray"), view: "below" }],
  ["Fish", { ...buildOf("electric_eel"), section: true, shock: 0.5 }],
  ["Fish", { ...buildOf("electric_eel"), close: "organ", shock: 0.5 }],
  [
    "Fish",
    {
      rays: false,
      gills: "slits",
      mouthAt: "under",
      tail: "lunate",
      dorsal: "double",
      mood: "feeding",
      teeth: true,
    },
  ],
  [
    "Fish",
    {
      body: "deep",
      dorsal: "notched",
      markings: "bars",
      accent: "#fbfaf5",
      fringe: "#17110f",
      swim: 0.3,
    },
  ],
  ["Serpent", {}],
  [
    "Serpent",
    {
      head: "triangular",
      markings: "diamonds",
      rattle: true,
      mood: "defensive",
    },
  ],
  [
    "Serpent",
    { head: "hooded", markings: "bands", mood: "alert", view: "above" },
  ],
  ["Reptile", {}],
  [
    "Reptile",
    {
      head: "crocodile",
      teeth: true,
      scutes: true,
      feet: "webbed",
      stride: 0.3,
    },
  ],
  ["Reptile", { crest: true, dewlap: true, frill: true, mood: "threatening" }],
  ["Insect", {}],
  [
    "Insect",
    {
      wings: "scaled",
      rest: "upright",
      antennae: "clubbed",
      mouth: "proboscis",
      mood: "feeding",
    },
  ],
  [
    "Insect",
    {
      wings: "elytra",
      abdomen: "round",
      markings: "spots",
      marks: 7,
      mood: "flying",
    },
  ],
  [
    "Insect",
    { wings: "net", abdomen: "long", hairs: true, view: "above", stride: 0.3 },
  ],
  ["Insect", { ...buildOf("common_eastern_firefly"), glow: 0.5 }],
  [
    "Insect",
    { ...buildOf("common_eastern_firefly"), close: "lantern", glow: 0.45 },
  ],
  ["Insect", { ...buildOf("house_cricket"), chirp: 0.4 }],
  ["Insect", { ...buildOf("house_cricket"), close: "file", chirp: 0.4 }],
  ["Insect", { ...buildOf("european_mantis"), strike: 0.5 }],
  ["Insect", { ...buildOf("pea_aphid"), stem: true, sap: 0.6 }],
  ["Insect", { ...buildOf("american_cockroach"), gap: true, squeeze: 0.5 }],
  ["Arachnid", {}],
  [
    "Arachnid",
    { eyes: "jumping", markings: "spots", hairs: true, mood: "threat" },
  ],
  [
    "Arachnid",
    {
      palps: "pincers",
      abdomen: "segmented",
      tail: true,
      eyes: "scorpion",
      view: "above",
    },
  ],
  ["Cetacean", {}],
  [
    "Cetacean",
    {
      head: "blunt",
      dorsal: "tall",
      eyePatch: true,
      saddle: true,
      flank: true,
      color: "#15171a",
      mood: "feeding",
    },
  ],
  [
    "Cetacean",
    {
      head: "broad",
      mouth: "baleen",
      flippers: "long",
      grooves: true,
      knobs: true,
      view: "above",
      swim: 0.3,
    },
  ],
  ["Cetacean", { head: "block", wrinkles: true, dorsal: "hump", blow: 0.4 }],
  ["Chelonian", {}],
  [
    "Chelonian",
    {
      shell: "flat",
      scutes: "lines",
      headMarks: "stripes",
      ear: "#c8322b",
      mood: "alert",
      stride: 0.3,
    },
  ],
  [
    "Chelonian",
    { shell: "sea", scutes: "rays", mood: "swimming", stroke: 0.3 },
  ],
  [
    "Chelonian",
    { feet: "claws", hinge: true, scutes: "spots", mood: "withdrawn" },
  ],
  ["Chelonian", { shell: "flat", view: "above" }],
  ["Anuran", {}],
  ["Anuran", { skin: "warty", parotoids: true, mood: "defensive" }],
  ["Anuran", { toes: "pads", markings: "bars", mood: "calling", hop: 0.5 }],
  ["Anuran", { stage: "tadpole", swim: 0.3 }],
  ["Anuran", { stage: 2.8, view: "above" }],
  ["Cephalopod", {}],
  ["Cephalopod", { mood: "resting", markings: "mottled", eyespots: true }],
  ["Cephalopod", { form: "squid", mood: "hunting", strike: 0.3 }],
  ["Cephalopod", { form: "cuttlefish", view: "above", swim: 0.25 }],
  ["Cephalopod", { form: "nautilus" }],
  ["Crustacean", {}],
  [
    "Crustacean",
    { shell: "spined", paddles: true, mood: "swimming", swim: 0.3 },
  ],
  ["Crustacean", { claws: "fiddler", shell: "square", wave: 0.4 }],
  ["Crustacean", { view: "below", markings: "mottled" }],
  ["Crustacean", { form: "lobster", mood: "threatened", flip: 0.3 }],
  ["Crustacean", { form: "shrimp", view: "above", markings: "bands" }],
  ["Cnidarian", {}],
  ["Cnidarian", { view: "above", pulse: 0.2 }],
  ["Cnidarian", { arms: "frilled", rays: 16, mood: "swimming" }],
  ["Cnidarian", { section: true }],
  ["Cnidarian", { form: "box", mood: "hunting" }],
  ["Cnidarian", { form: "anemone", beads: true, feed: 0.5 }],
  ["Cnidarian", { form: "anemone", section: true }],
  ["Cnidarian", { form: "hydra", withdraw: 0.4, buds: 2 }],
  ["Annelid", {}],
  ["Annelid", { crawl: 0.4, bands: true }],
  ["Annelid", { section: "across", crawl: 0.3 }],
  ["Annelid", { section: "along" }],
  ["Annelid", { form: "leech", loop: 0.3, spots: true }],
  ["Annelid", { form: "ragworm", view: "above", swim: 0.4 }],
  ["Annelid", { form: "ragworm", section: "across" }],
  ["Annelid", { form: "lugworm", mood: "feeding" }],
  ["Annelid", { form: "fanworm", retract: 0.6 }],
  ["Gastropod", {}],
  ["Gastropod", { glide: 0.4, bands: [[0.3, 0.5]], flecked: true }],
  ["Gastropod", { withdraw: 0.3, view: "above" }],
  ["Gastropod", { view: "aperture", shell: { coil: "left" } }],
  ["Gastropod", { section: "along" }],
  ["Gastropod", { form: "seasnail", glide: 0.6 }],
  ["Gastropod", { form: "slug", spots: true, stripes: 2, retract: 0.3 }],
  ["Gastropod", { form: "nudibranch", spots: true, retract: 0.2 }],
  ["Bivalve", {}],
  ["Bivalve", { dig: 0.5, view: "end" }],
  ["Bivalve", { section: "open" }],
  ["Bivalve", { form: "mussel", close: 0.2, view: "above" }],
  ["Bivalve", { form: "scallop", swim: 0.4, rays: true }],
  ["Bivalve", { form: "scallop", section: "open" }],
  ["Echinoderm", {}],
  ["Echinoderm", { view: "side", crawl: 0.4, mood: "alert" }],
  ["Echinoderm", { view: "below", mood: "feeding", pattern: "net" }],
  ["Echinoderm", { section: "along" }],
  ["Echinoderm", { form: "brittle", crawl: 0.3 }],
  ["Echinoderm", { form: "urchin", chew: 0.5, view: "below" }],
  ["Echinoderm", { form: "urchin", section: "along" }],
  ["Echinoderm", { form: "cucumber" }],
  ["Echinoderm", { form: "cucumber", sole: true, papillae: true, crawl: 0.4 }],
  [
    "Echinoderm",
    { form: "cucumber", mood: "feeding", feed: 0.5, eviscerate: 0.6 },
  ],
  ["Echinoderm", { form: "cucumber", section: "along" }],
  ["Bat", {}],
  ["Bat", { view: "side", flap: 0.3 }],
  ["Bat", { view: "front", mood: "roosting" }],
  ["Bat", { view: "side", call: 0.7, prey: 3 }],
  ["Bat", { view: "side", call: 0.7, clicks: true }],
  ["Salamander", {}],
  ["Salamander", { markings: "blotches", parotoids: true, stride: 0.3 }],
  ["Salamander", { gills: true, fin: "back", mood: "swimming", swim: 0.4 }],
  ["Salamander", { view: "above", fin: "back", wavy: true, markings: "spots" }],
  ["Marsupial", {}],
  ["Marsupial", { mood: "hopping", hop: 0.3 }],
  ["Marsupial", { form: "koala", sex: "female", joey: 2.8, section: true }],
  ["Pinniped", {}],
  ["Pinniped", { markings: "spots", claws: true, stride: 0.4 }],
  [
    "Pinniped",
    { hind: "turned", tusks: true, whiskers: "mat", folds: true, stride: 0.3 },
  ],
  [
    "Pinniped",
    { hind: "turned", stroke: "fore", ears: true, pose: "swim", swim: 0.3 },
  ],
  ["Pinniped", { pose: "swim", view: "above", swim: 0.3, crest: true }],
  ["Syngnathid", {}],
  ["Syngnathid", { mood: "holding", brood: 1.5, swim: 0.3 }],
  ["Syngnathid", { form: "seadragon", brood: 0.6, strike: 0.1 }],
  ["Dinosaur", {}],
  ["Dinosaur", { mouth: 1, stride: 0.3 }],
  ["Dinosaur", { form: "ceratopsian", mood: "feeding" }],
  ["Dinosaur", { form: "stegosaur", bones: true }],
  ["Dinosaur", { form: "sauropod", mood: "walking" }],
  ["Fungus", {}],
  ["Fungus", { grow: 1.4 }],
  ["Fungus", { section: true, under: { type: "pores" } }],
  ["Fungus", { partner: true, exchange: 0.4 }],
  ["Fungus", { form: "bracket", release: 0.3 }],
  ["Fungus", { form: "puffball", release: 0.4 }],
  ["Fungus", { form: "mold", section: true }],
  ["Fungus", { form: "lichen" }],
  ["Fungus", { form: "lichen", section: true, exchange: 0.5 }],
  ["Monotreme", {}],
  ["Monotreme", { mood: "swimming", swim: 0.3, sweep: 0.2 }],
  ["Monotreme", { form: "echidna", sex: "female", lay: 0.5, feed: 0.3 }],
  ["Cell", {}],
  ["Cell", { divide: 3 }],
  ["Cell", { divide: 4.6 }],
  ["Cell", { form: "walled" }],
  ["Cell", { form: "rod", divide: 2.6, swim: 0.2 }],
  ["Cell", { form: "budding", divide: 2 }],
  ["Cell", { form: "ciliate", swim: 0.3, pump: 0.4 }],
  ["Cell", { form: "amoeboid", crawl: 0.4 }],
  ["Cell", { form: "amoeboid", engulf: 2.4 }],
  ["Cell", { form: "amoeboid", engulf: 3.5 }],
  ["Cell", { form: "disk" }],
  ["Cell", { form: "disk", whole: true }],
  ["Cell", { form: "disk", osmosis: -0.6 }],
  ["Cell", { form: "disk", osmosis: -1, whole: true }],
  ["Cell", { form: "disk", osmosis: 1.6 }],
  ["Cell", { form: "disk", osmosis: 2, whole: true }],
  ["Cell", { form: "walled", osmosis: -1.5 }],
  ["MuscleFiber", {}],
  ["MuscleFiber", { contract: 1.5 }],
  ["MuscleFiber", { form: "sarcomere", contract: 1.5 }],
  ["Epithelium", {}],
  ["Membrane", {}],
  ["Membrane", { pump: 0.45, flow: 0.5, carry: 0.5, drift: 2.5 }],
  ["Membrane", { osmosis: 0.5, diffuse: 0.5 }],
  ["Membrane", { proteins: ["pump", "symporter"], cotransport: 0.5 }],
  ["Cnidarian", { close: "stingingCell" }],
  ["Cnidarian", { close: "stingingCell", sting: 1 }],
  ["Cnidarian", { close: "stingingCell", sting: 3 }],
  ...["egg", "larva", "polyp", "strobila", "ephyra"].map(
    (stage): [string, Record<string, unknown>] => [
      "Cnidarian",
      {
        stage,
        young: {
          tentacles: 16,
          discs: 8,
          eggColor: "#e8c3a6",
          larvaColor: "#dcae93",
          polypColor: "#dcb79d",
          ephyraColor: "#d99f80",
        },
      },
    ],
  ),
  ...["egg", "alevin", "parr", "spawner"].map(
    (stage): [string, Record<string, unknown>] => [
      "Fish",
      { ...buildOf("atlantic_salmon"), stage },
    ],
  ),
  ...["egg", "hatching", "hatchling", "juvenile"].map(
    (stage): [string, Record<string, unknown>] => [
      "Chelonian",
      { ...buildOf("green_sea_turtle"), stage },
    ],
  ),
  ["Respiration", {}],
  ["Respiration", { respire: 2 }],
  ["Respiration", { respire: 3 }],
  ["Respiration", { respire: 4 }],
  ["Respiration", { view: "membrane" }],
  ["Respiration", { view: "membrane", respire: 2.5 }],
  ["Respiration", { view: "membrane", respire: 4 }],
  ["Clot", {}],
  ["Clot", { clot: 1 }],
  ["Clot", { clot: 2 }],
  ["Clot", { clot: 3 }],
  ["Clot", { clot: 3.6 }],
  ["Clot", { clot: 4.5 }],
  ["Clot", { clot: 3, hemophilia: true }],
  ["Clot", { clot: 3, wall: "unbroken" }],
  ["InsulinUptake", {}],
  ["InsulinUptake", { uptake: 1 }],
  ["InsulinUptake", { uptake: 1.7 }],
  ["InsulinUptake", { uptake: 2 }],
  ["InsulinUptake", { uptake: 3 }],
  ["InsulinUptake", { uptake: 4.5 }],
  ["InsulinUptake", { uptake: 5 }],
  ["InsulinUptake", { uptake: 3, diabetes: "type1" }],
  ["InsulinUptake", { uptake: 3, diabetes: "type2" }],
  ["Allergy", {}],
  ["Allergy", { allergy: 1 }],
  ["Allergy", { allergy: 2 }],
  ["Allergy", { allergy: 3 }],
  ["Allergy", { allergy: 4 }],
  ["Allergy", { allergy: 4.6 }],
  ["Allergy", { allergy: 5 }],
  ["Allergy", { allergy: 5, allergic: false }],
  ["Vaccination", {}],
  ["Vaccination", { vaccinate: 1 }],
  ["Vaccination", { vaccinate: 2 }],
  ["Vaccination", { vaccinate: 3 }],
  ["Vaccination", { vaccinate: 4 }],
  ["Vaccination", { vaccinate: 4.6 }],
  ["Vaccination", { vaccinate: 5 }],
  ["Vaccination", { vaccinate: 5, vaccinated: false }],
  ["HerdImmunity", {}],
  ["HerdImmunity", { spread: 2 }],
  ["HerdImmunity", { spread: 5 }],
  ["HerdImmunity", { spread: 5, vaccinated: 0 }],
  ["HerdImmunity", { spread: 3, vaccinated: 0.5 }],
  ["Antibiotic", {}],
  ["Antibiotic", { act: 1 }],
  ["Antibiotic", { act: 2 }],
  ["Antibiotic", { act: 3 }],
  ["Antibiotic", { act: 3.5 }],
  ["Antibiotic", { act: 4 }],
  ["Antibiotic", { act: 2, drug: "tetracycline" }],
  ["Antibiotic", { act: 4, drug: "tetracycline" }],
  ["AntibioticResistance", {}],
  ["AntibioticResistance", { course: 1 }],
  ["AntibioticResistance", { course: 2 }],
  ["AntibioticResistance", { course: 3 }],
  ["AntibioticResistance", { course: 4 }],
  ["AntibioticResistance", { course: 2, stopped: true }],
  ["AntibioticResistance", { course: 4, stopped: true }],
  ["Fever", {}],
  ["Fever", { fever: 1 }],
  ["Fever", { fever: 2 }],
  ["Fever", { fever: 3 }],
  ["Fever", { fever: 4 }],
  ["Fever", { fever: 5 }],
  ["Healing", {}],
  ["Healing", { heal: 1 }],
  ["Healing", { heal: 2 }],
  ["Healing", { heal: 2.5 }],
  ["Healing", { heal: 3 }],
  ["Healing", { heal: 4 }],
  ["Healing", { heal: 5 }],
  ["BloodTypes", {}],
  ["BloodTypes", { layers: 0 }],
  ["BloodTypes", { layers: 1 }],
  ["BloodTypes", { layers: 3 }],
  ["BloodTypes", { types: ["O"] }],
  ["Transfusion", {}],
  ["Transfusion", { transfuse: 1 }],
  ["Transfusion", { transfuse: 2 }],
  ["Transfusion", { transfuse: 3 }],
  ["Transfusion", { transfuse: 4 }],
  ["Transfusion", { transfuse: 4, give: "plasma" }],
  ["Transfusion", { transfuse: 4, donor: "O-", receiver: "AB+" }],
  ["RhPregnancy", {}],
  ["RhPregnancy", { course: 1 }],
  ["RhPregnancy", { course: 1, injection: true }],
  ["RhPregnancy", { course: 2 }],
  ["RhPregnancy", { course: 3 }],
  ["RhPregnancy", { course: 4 }],
  ["RhPregnancy", { course: 5 }],
  ["Atherosclerosis", {}],
  ["Atherosclerosis", { clog: 1 }],
  ["Atherosclerosis", { clog: 2 }],
  ["Atherosclerosis", { clog: 3 }],
  ["Atherosclerosis", { clog: 4 }],
  ["Atherosclerosis", { clog: 5 }],
  ["Atherosclerosis", { clog: 6 }],
  ["Atherosclerosis", { clog: 3, narrow: true, effort: 1 }],
  ["Atherosclerosis", { clog: 3, statin: true }],
  ["Atherosclerosis", { clog: 5, feeds: "brain" }],
  ["Atherosclerosis", { clog: 6, feeds: "brain" }],
  ["Atherosclerosis", { clog: 5, stent: 1 }],
  ["Atherosclerosis", { clog: 5, stent: 2 }],
  ["Atherosclerosis", { clog: 5, stent: 3 }],
  ["Cancer", {}],
  ["Cancer", { grow: 1 }],
  ["Cancer", { grow: 2 }],
  ["Cancer", { grow: 3 }],
  ["Cancer", { grow: 4 }],
  ["Cancer", { grow: 5 }],
  ["Cancer", { grow: 6 }],
  ["Cancer", { grow: 7 }],
  ["Cancer", { grow: 3, benign: true }],
  ["Cancer", { grow: 7, benign: true }],
  ["Chemotherapy", {}],
  ["Chemotherapy", { treat: 1 }],
  ["Chemotherapy", { treat: 2 }],
  ["Chemotherapy", { treat: 3 }],
  ["Chemotherapy", { treat: 4 }],
  ["Immunotherapy", {}],
  ["Immunotherapy", { free: 1 }],
  ["Immunotherapy", { free: 2 }],
  ["Immunotherapy", { free: 3 }],
  ["Immunotherapy", { free: 4 }],
  ["Inheritance", {}],
  ["Inheritance", { cross: 1 }],
  ["Inheritance", { cross: 2 }],
  ["Inheritance", { cross: 3 }],
  ["Inheritance", { cross: 4 }],
  ["Inheritance", { cross: 3, on: "X", father: ["a"] }],
  [
    "Inheritance",
    { cross: 3, mother: ["A", "O"], father: ["B", "O"], dominant: ["A", "B"] },
  ],
  ["Inheritance", { cross: 3, dominance: "incomplete" }],
  ["Inheritance", { cross: 2, nondisjunction: "mother", gene: false }],
  ["DrugReceptor", {}],
  ["DrugReceptor", { drug: "agonist", signal: false }],
  ["DrugReceptor", { drug: "antagonist", dose: 1 }],
  ["DrugReceptor", { drug: "antagonist", receptor: "beta1", dose: 7 }],
  ["DrugReceptor", { drug: "antagonist", elsewhere: true, bound: 0.5 }],
  ["MuscleRepair", {}],
  ["MuscleRepair", { train: 1 }],
  ["MuscleRepair", { train: 2 }],
  ["MuscleRepair", { train: 3 }],
  ["MuscleRepair", { train: 3.5 }],
  ["MuscleRepair", { train: 4 }],
  ["MuscleRepair", { train: 5 }],
  ["Enzyme", {}],
  ["Enzyme", { react: 1 }],
  ["Enzyme", { react: 5 }],
  ["Enzyme", { react: 9 }],
  ["Enzyme", { heat: 1 }],
  ["Enzyme", { inhibitor: "competitive", inhibit: 1 }],
  ["Enzyme", { inhibitor: "other site", inhibit: 1 }],
  ["Photosynthesis", {}],
  ["Photosynthesis", { make: 2 }],
  ["Photosynthesis", { make: 4 }],
  ["Photosynthesis", { view: "chloroplast" }],
  ["Photosynthesis", { view: "chloroplast", make: 2 }],
  ["Photosynthesis", { view: "chloroplast", make: 3.3 }],
  ["Photosynthesis", { view: "chloroplast", make: 4 }],
  ["Gill", {}],
  ["Gill", { breathe: 1 }],
  ["Gill", { view: "arch" }],
  ["Gill", { view: "filament" }],
  ["Gill", { view: "lamella" }],
  ["Gill", { view: "lamella", flow: "same", exchange: 2 }],
  ["GasExchange", {}],
  ["GasExchange", { exchange: 1 }],
  ["Ear", {}],
  ["Ear", { sound: 6, uncoil: 1 }],
  ["Balance", { spin: 1 }],
  ["LooseCrystals", { lie: 2 }],
  ["Skin", {}],
  ["Airway", {}],
  ["Airway", { asthma: 2 }],
  ["Pregnancy", {}],
  ["Pregnancy", { week: 10 }],
  ["Pregnancy", { week: 38, scan: "head" }],
  ["MenstrualCycle", {}],
  ["MenstrualCycle", { day: 14.4 }],
  ["MenstrualCycle", { day: 21 }],
  ["Sleep", {}],
  ["Sleep", { hour: 7.5 }],
  ["Scanner", {}],
  ["Scanner", { turn: 0.3, spin: 1.5 }],
  ["CambrianExplosion", {}],
  ["CambrianExplosion", { course: 4 }],
  ["Oxygenation", {}],
  ["Oxygenation", { course: 1.5 }],
  ["Oxygenation", { course: 5 }],
  ["MassExtinctions", {}],
  ["MassExtinctions", { course: 6 }],
  ["EyeEvolution", {}],
  ["EyeEvolution", { course: 2, pupil: 1 }],
  ["EyeEvolution", { course: 4 }],
  ["NaturalSelection", {}],
  ["NaturalSelection", { course: 1.5 }],
  ["NaturalSelection", { course: 3 }],
  ["CoralReef", {}],
  ["CoralReef", { course: 3 }],
  ["CoralReef", { course: 5 }],
  ["Compost", {}],
  ["Compost", { course: 2 }],
  ["Compost", { course: 5 }],
  ["Succession", {}],
  ["Succession", { course: 3 }],
  ["Succession", { course: 6 }],
  ["Speciation", {}],
  ["Speciation", { course: 3 }],
  ["Speciation", { course: 6 }],
  ["Homology", {}],
  ["Homology", { course: 4 }],
  ["Homology", { course: 7 }],
  ["Homology", { compare: "wings", course: 7 }],
  ["Decompression", {}],
  ["Decompression", { course: 2 }],
  ["Decompression", { course: 4 }],
  ["Decompression", { course: 5 }],
  ["Decompression", { course: 7 }],
  ["BabyTeeth", {}],
  ["BabyTeeth", { course: 1 }],
  ["BabyTeeth", { course: 2 }],
  ["BabyTeeth", { course: 3 }],
  ["BabyTeeth", { course: 5 }],
  ["Atp", {}],
  ["Atp", { course: 1 }],
  ["Atp", { course: 2 }],
  ["Atp", { course: 3 }],
  ["Atp", { view: "day" }],
  ["CarbonCycle", {}],
  ["CarbonCycle", { course: 6 }],
  ["AntTrail", {}],
  ["AntTrail", { time: 1.75 }],
  ["AntTrail", { time: 12 }],
  ["AntTrail", { time: 30, gone: 20 }],
  ["AntTrail", { ways: 2, time: 15 }],
  ["Cloning", { course: 1 }],
  ["Cloning", { course: 3.5 }],
  ["Cloning", { course: 7 }],
  ["ReflexArc", {}],
  ["ReflexArc", { course: 3.5 }],
  ["ReflexArc", { course: 6 }],
  ["Taste", {}],
  ["Taste", { course: 3.5 }],
  ["Taste", { course: 6 }],
  ["Sneeze", { course: 0 }],
  ["Sneeze", { course: 1 }],
  ["Sneeze", { course: 2 }],
  ["Sneeze", { course: 3 }],
  ["Sneeze", { course: 4 }],
  ["Sneeze", { course: 5 }],
  ["Hiccup", { course: 0 }],
  ["Hiccup", { course: 1 }],
  ["Hiccup", { course: 2 }],
  ["Hiccup", { course: 3 }],
  ["Hiccup", { course: 4 }],
  ["Smell", {}],
  ["Smell", { course: 3.5 }],
  ["Smell", { course: 5 }],
  ["SickleCell", { course: 0 }],
  ["SickleCell", { course: 0.6 }],
  ["SickleCell", { course: 1 }],
  ["SickleCell", { course: 2 }],
  ["SickleCell", { course: 3 }],
  ["SickleCell", { course: 3.5 }],
  ["SickleCell", { course: 4 }],
  ["SickleCell", { course: 5 }],
  ["SickleCell", { course: 5.6 }],
  ["SickleCell", { course: 6 }],
  ["SickleCell", { course: 6.5 }],
  ["SickleCell", { course: 7 }],
  ["Colonoscopy", {}],
  ["Colonoscopy", { course: 0 }],
  ["Colonoscopy", { course: 1 }],
  ["Colonoscopy", { course: 2.45 }],
  ["Colonoscopy", { course: 3 }],
  ["Colonoscopy", { course: 3.6 }],
  ["Colonoscopy", { course: 5 }],
  ["Colonoscopy", { course: 6 }],
  ["Colonoscopy", { course: 8, loop: 4 }],
  ["Colonoscopy", { course: 9.4 }],
  ["Colonoscopy", { course: 10 }],
  ["Colonoscopy", { shows: "polyp" }],
  ["Colonoscopy", { shows: "polyp", loop: 1 }],
  ["Colonoscopy", { shows: "polyp", loop: 1.6 }],
  ["Colonoscopy", { shows: "polyp", loop: 2 }],
  ["Colonoscopy", { shows: "polyp", loop: 3 }],
  ["Colonoscopy", { shows: "polyp", loop: 3.5 }],
  ["Colonoscopy", { shows: "polyp", loop: 4 }],
  ["Colonoscopy", { shows: "not empty", course: 7 }],
  ["RadiationTherapy", {}],
  ["RadiationTherapy", { given: 0 }],
  ["RadiationTherapy", { given: 1.2 }],
  ["RadiationTherapy", { given: 3.7 }],
  ["RadiationTherapy", { shows: "one side" }],
  ["RadiationTherapy", { shows: "one side", given: 2.7 }],
  ["RadiationTherapy", { shows: "cell", after: 0 }],
  ["RadiationTherapy", { shows: "cell", after: 0.4 }],
  ["RadiationTherapy", { shows: "cell", after: 1 }],
  ["RadiationTherapy", { shows: "cell", after: 2 }],
  ["RadiationTherapy", { shows: "cell", after: 3 }],
  ["RadiationTherapy", { shows: "cell", after: 4 }],
  ["RadiationTherapy", { shows: "days", day: 0 }],
  ["RadiationTherapy", { shows: "days", day: 2.2 }],
  ["RadiationTherapy", { shows: "days", day: 4.6 }],
  ["RadiationTherapy", { shows: "days" }],
  ["NeuromuscularJunction", { course: 0 }],
  ["NeuromuscularJunction", { course: 0.8 }],
  ["NeuromuscularJunction", { course: 1 }],
  ["NeuromuscularJunction", { course: 1.7 }],
  ["NeuromuscularJunction", { course: 2 }],
  ["NeuromuscularJunction", { course: 2.6 }],
  ["NeuromuscularJunction", { course: 3 }],
  ["NeuromuscularJunction", { course: 3.6 }],
  ["NeuromuscularJunction", { course: 4 }],
  ["NeuromuscularJunction", { course: 4.5 }],
  ["NeuromuscularJunction", { course: 5 }],
  ["NeuromuscularJunction", { course: 5.6 }],
  ["NeuromuscularJunction", { course: 6 }],
  ["NeuromuscularJunction", { shows: "margin" }],
  ["FrankStarling", { squeeze: 0 }],
  ["FrankStarling", {}],
  ["FrankStarling", { fill: 0 }],
  ["FrankStarling", { fill: 2 }],
  ["FrankStarling", { fill: 1.5, squeeze: 0.5 }],
  ["FrankStarling", { shows: "fills", squeeze: 0 }],
  ["FrankStarling", { shows: "fills" }],
  ["FrankStarling", { shows: "fiber", squeeze: 0 }],
  ["FrankStarling", { shows: "fiber", squeeze: 0.6 }],
  ["FrankStarling", { shows: "fiber" }],
  ["FrankStarling", { shows: "sides", beats: 0 }],
  ["FrankStarling", { shows: "sides", beats: 2.7 }],
  ["FrankStarling", { shows: "sides" }],
  ["Gastrulation", {}],
  ["Gastrulation", { step: 0 }],
  ["Gastrulation", { step: 1 }],
  ["Gastrulation", { step: 1.5 }],
  ["Gastrulation", { step: 2 }],
  ["Gastrulation", { step: 2.6 }],
  ["Gastrulation", { step: 3 }],
  ["Gastrulation", { shows: "body", layer: 0 }],
  ["Gastrulation", { shows: "body", layer: 0.5 }],
  ["Gastrulation", { shows: "body", layer: 2 }],
  ["Gastrulation", { shows: "body", layer: 3 }],
  ["VentilationPerfusion", {}],
  ["VentilationPerfusion", { spread: 0 }],
  ["VentilationPerfusion", { spread: 0.5 }],
  ["VentilationPerfusion", { shows: "mix", air: 0 }],
  ["VentilationPerfusion", { shows: "mix", air: 0.25 }],
  ["VentilationPerfusion", { shows: "mix", air: 1 }],
  ["VentilationPerfusion", { shows: "mix", narrows: 1 }],
  ["VentilationPerfusion", { shows: "oxygen", oxygen: 21 }],
  ["VentilationPerfusion", { shows: "oxygen", oxygen: 40 }],
  ["VentilationPerfusion", { shows: "oxygen", oxygen: 60 }],
  ["VentilationPerfusion", { shows: "upright" }],
  ["Spirometry", {}],
  ["Spirometry", { course: 0 }],
  ["Spirometry", { course: 0.5 }],
  ["Spirometry", { course: 1.4 }],
  ["Spirometry", { course: 2 }],
  ["Spirometry", { shows: "amounts", amount: 0 }],
  ["Spirometry", { shows: "amounts", amount: 1.5 }],
  ["Spirometry", { shows: "amounts", amount: 2 }],
  ["Spirometry", { shows: "shapes", blow: 0.5 }],
  ["Spirometry", { shows: "shapes", blow: 2 }],
  ["Spirometry", { shows: "flow", blow: 0.5 }],
  ["Spirometry", { shows: "flow", blow: 2 }],
  ["Spirometry", { shows: "inhaler", after: 0 }],
  ["Spirometry", { shows: "inhaler", after: 0.4 }],
  ["Spirometry", { shows: "inhaler", after: 1 }],
  ["Spirometry", { shows: "stays", out: 0 }],
  ["Spirometry", { shows: "stays", out: 0.5 }],
  ["Spirometry", { shows: "stays", out: 1 }],
  ["Biopsy", {}],
  ["Biopsy", { step: 0 }],
  ["Biopsy", { step: 2.4 }],
  ["Biopsy", { shows: "slice", stain: 0 }],
  ["Biopsy", { shows: "slice", stain: 0.5 }],
  ["Biopsy", { shows: "slice", stain: 1 }],
  ["Biopsy", { shows: "compare", closer: 0 }],
  ["Biopsy", { shows: "compare", closer: 0.4 }],
  ["Biopsy", { shows: "compare", closer: 1 }],
  ["Biopsy", { shows: "thin", stack: 1 }],
  ["Biopsy", { shows: "thin", stack: 7 }],
  ["Biopsy", { shows: "thin", stack: 20 }],
  ["Biopsy", { shows: "wait", more: 0 }],
  ["Biopsy", { shows: "wait", more: 0.5 }],
  ["Biopsy", { shows: "wait", more: 1 }],
  ["RheumatoidArthritis", {}],
  ["RheumatoidArthritis", { attack: 0 }],
  ["RheumatoidArthritis", { attack: 0.6 }],
  ["RheumatoidArthritis", { shows: "joint", course: 0 }],
  ["RheumatoidArthritis", { shows: "joint", course: 1 }],
  ["RheumatoidArthritis", { shows: "joint", course: 2.4 }],
  ["RheumatoidArthritis", { shows: "joint", course: 3 }],
  ["RheumatoidArthritis", { shows: "joint", course: 4 }],
  ["RheumatoidArthritis", { shows: "body", felt: 0 }],
  ["RheumatoidArthritis", { shows: "body", felt: 1 }],
  ["RheumatoidArthritis", { shows: "body", felt: 2 }],
  ["RheumatoidArthritis", { shows: "kinds", wears: 0 }],
  ["RheumatoidArthritis", { shows: "kinds", wears: 0.6 }],
  ["RheumatoidArthritis", { shows: "kinds", wears: 1 }],
  ["Glaucoma", {}],
  ["Glaucoma", { follow: 0 }],
  ["Glaucoma", { follow: 1.6 }],
  ["Glaucoma", { shows: "pressure", drain: 0 }],
  ["Glaucoma", { shows: "pressure", drain: 1 }],
  ["Glaucoma", { shows: "pressure", drain: 2.3 }],
  ["Glaucoma", { shows: "pressure", drain: 3 }],
  ["Glaucoma", { shows: "angle", closes: 0 }],
  ["Glaucoma", { shows: "angle", closes: 0.5 }],
  ["Glaucoma", { shows: "angle", closes: 1 }],
  ["Glaucoma", { shows: "nerve", lost: 0 }],
  ["Glaucoma", { shows: "nerve", lost: 0.37 }],
  ["Glaucoma", { shows: "nerve", lost: 0.8 }],
  ["Glaucoma", { shows: "sight", gaps: 0 }],
  ["Glaucoma", { shows: "sight", gaps: 1 }],
  ["Glaucoma", { shows: "sight", gaps: 1.6 }],
  ["Glaucoma", { shows: "sight", gaps: 2 }],
  ["StomachAcid", {}],
  ["StomachAcid", { near: 0 }],
  ["StomachAcid", { near: 1.6 }],
  ["StomachAcid", { shows: "cell", course: 0 }],
  ["StomachAcid", { shows: "cell", course: 0.63 }],
  ["StomachAcid", { shows: "cell", course: 1 }],
  ["StomachAcid", { shows: "cell", course: 1.6 }],
  ["StomachAcid", { shows: "cell", course: 2.6 }],
  ["StomachAcid", { shows: "cell", course: 3.5 }],
  ["StomachAcid", { shows: "cell", course: 4 }],
  ["StomachAcid", { shows: "control", signals: 0 }],
  ["StomachAcid", { shows: "control", signals: 1 }],
  ["StomachAcid", { shows: "control", signals: 2 }],
  ["StomachAcid", { shows: "control", signals: 2.7 }],
  ["StomachAcid", { shows: "control", signals: 3 }],
  ["StomachAcid", { shows: "lining" }],
  ["StomachAcid", { shows: "lining", meets: 0.7 }],
  ["StomachAcid", { shows: "lining", meets: 1 }],
  ["Memory", { time: 0 }],
  ["Memory", { time: 0.5 }],
  ["Memory", { time: 1 }],
  ["Memory", { time: 2 }],
  ["Memory", { time: 2.3 }],
  ["Memory", { time: 3 }],
  ["Memory", { time: 4 }],
  ["Memory", { time: 4.5 }],
  ["Memory", { time: 5 }],
  ["Memory", { shows: "debated" }],
  ["Memory", { shows: "synapse", used: 0 }],
  ["Memory", { shows: "synapse", used: 0.5 }],
  ["Memory", { shows: "synapse", used: 1 }],
  ["Memory", { shows: "synapse", used: 1.55 }],
  ["Memory", { shows: "synapse", used: 2 }],
  ["Memory", { shows: "synapse", used: 2.7 }],
  ["Memory", { shows: "synapse", used: 3 }],
  ["Memory", { shows: "synapse", used: 3.6 }],
  ["Memory", { shows: "synapse", used: 4 }],
  ["Pacemaker", { shows: "own signal", beats: 0 }],
  ["Pacemaker", { shows: "own signal", beats: 2.3 }],
  ["Pacemaker", { shows: "own signal", beats: 3.55 }],
  ["Pacemaker", { shows: "slow", beats: 3.4 }],
  ["Pacemaker", { shows: "slow", beats: 7.5 }],
  ["Pacemaker", { shows: "held up", beats: 3.4 }],
  ["Pacemaker", { shows: "held up", beats: 7.5 }],
  ["Pacemaker", { shows: "device" }],
  ["Pacemaker", {}],
  ["Pacemaker", { beats: 0 }],
  ["Pacemaker", { beats: 2.45 }],
  ["Pacemaker", { beats: 3.7 }],
  ["Pacemaker", { beats: 3.95 }],
  ["Pacemaker", { beats: 6.1 }],
  ["Pacemaker", { beats: 7.5 }],
  ["HighBloodPressure", {}],
  ["HighBloodPressure", { beats: 0.15 }],
  ["HighBloodPressure", { years: 0.5 }],
  ["HighBloodPressure", { years: 1 }],
  ["HighBloodPressure", { shows: "small artery" }],
  ["HighBloodPressure", { shows: "small artery", years: 1 }],
  ["HighBloodPressure", { shows: "larger artery" }],
  ["HighBloodPressure", { shows: "larger artery", years: 1 }],
  ["HighBloodPressure", { shows: "heart" }],
  ["HighBloodPressure", { shows: "heart", years: 1 }],
  ["HighBloodPressure", { shows: "brain" }],
  ["HighBloodPressure", { shows: "brain", years: 1 }],
  ["HighBloodPressure", { shows: "kidney" }],
  ["HighBloodPressure", { shows: "kidney", years: 1 }],
  ["HighBloodPressure", { shows: "eye" }],
  ["HighBloodPressure", { shows: "eye", years: 1 }],
  ["HighBloodPressure", { shows: "body" }],
  ["HemoglobinOxygen", { course: 0 }],
  ["HemoglobinOxygen", { course: 0.5 }],
  ["HemoglobinOxygen", { course: 1 }],
  ["HemoglobinOxygen", { course: 2 }],
  ["HemoglobinOxygen", { course: 2.6 }],
  ["HemoglobinOxygen", { course: 3 }],
  ["HemoglobinOxygen", { course: 3, shift: 1 }],
  ["HemoglobinOxygen", { course: 4 }],
  ["HemoglobinOxygen", { course: 5 }],
  ["HemoglobinOxygen", { course: 5.5 }],
  ["HemoglobinOxygen", { course: 6 }],
  ["GlycatedHemoglobin", { course: 0 }],
  ["GlycatedHemoglobin", { course: 1 }],
  ["GlycatedHemoglobin", { course: 1.5 }],
  ["GlycatedHemoglobin", { course: 2 }],
  ["GlycatedHemoglobin", { course: 2.6 }],
  ["GlycatedHemoglobin", { course: 3 }],
  ["GlycatedHemoglobin", { course: 3.6 }],
  ["GlycatedHemoglobin", { course: 4 }],
  ["GlycatedHemoglobin", { course: 5 }],
  ["Dialysis", { course: 0 }],
  ["Dialysis", { course: 1 }],
  ["Dialysis", { course: 2 }],
  ["Dialysis", { course: 2.7 }],
  ["Dialysis", { course: 3 }],
  ["Dialysis", { course: 4 }],
  ["Dialysis", { course: 5 }],
  ["Dialysis", { course: 6 }],
  ["Dialysis", { course: 7 }],
  ["Osteoporosis", { course: 0 }],
  ["Osteoporosis", { course: 1 }],
  ["Osteoporosis", { course: 1.5 }],
  ["Osteoporosis", { course: 2 }],
  ["Osteoporosis", { course: 2.7 }],
  ["Osteoporosis", { course: 3 }],
  ["Osteoporosis", { course: 3.5 }],
  ["Osteoporosis", { course: 4 }],
  ["Osteoporosis", { course: 5 }],
  ["Osteoporosis", { course: 6 }],
  ["Osteoporosis", { course: 7 }],
  ["FattyLiver", { course: 0 }],
  ["FattyLiver", { course: 1 }],
  ["FattyLiver", { course: 1.5 }],
  ["FattyLiver", { course: 2 }],
  ["FattyLiver", { course: 2.5 }],
  ["FattyLiver", { course: 3 }],
  ["FattyLiver", { course: 3.5 }],
  ["FattyLiver", { course: 4 }],
  ["FattyLiver", { course: 5 }],
  ["FattyLiver", { course: 6 }],
  ["Ivf", { course: 0 }],
  ["Ivf", { course: 1 }],
  ["Ivf", { course: 1.55 }],
  ["Ivf", { course: 2 }],
  ["Ivf", { course: 2.4 }],
  ["Ivf", { course: 3 }],
  ["Ivf", { course: 3.5 }],
  ["Ivf", { course: 4 }],
  ["Ivf", { course: 4.6 }],
  ["Ivf", { course: 5 }],
  ["Ivf", { course: 6 }],
  ["Migraine", { course: 0 }],
  ["Migraine", { course: 1 }],
  ["Migraine", { course: 2 }],
  ["Migraine", { course: 2.5 }],
  ["Migraine", { course: 3 }],
  ["Migraine", { course: 3.5 }],
  ["Migraine", { course: 4 }],
  ["Migraine", { course: 4.6 }],
  ["Migraine", { course: 5 }],
  ["Migraine", { course: 5.4 }],
  ["Migraine", { course: 6 }],
  ["Sepsis", { course: 0 }],
  ["Sepsis", { course: 1 }],
  ["Sepsis", { course: 1.5 }],
  ["Sepsis", { course: 2 }],
  ["Sepsis", { course: 2.5 }],
  ["Sepsis", { course: 3 }],
  ["Sepsis", { course: 4 }],
  ["Sepsis", { course: 3.6 }],
  ["Sepsis", { course: 4.7 }],
  ["Sepsis", { course: 5 }],
  ["BloodSugarBalance", { course: 0 }],
  ["BloodSugarBalance", { course: 1 }],
  ["BloodSugarBalance", { course: 1.5 }],
  ["BloodSugarBalance", { course: 2 }],
  ["BloodSugarBalance", { course: 3 }],
  ["BloodSugarBalance", { course: 4 }],
  ["BloodSugarBalance", { course: 4.5 }],
  ["BloodSugarBalance", { course: 5 }],
  ["OneBreath", { course: 0 }],
  ["OneBreath", { course: 1 }],
  ["OneBreath", { course: 1.5 }],
  ["OneBreath", { course: 2 }],
  ["OneBreath", { course: 3 }],
  ["OneBreath", { course: 3.5 }],
  ["OneBreath", { course: 4 }],
  ["Cough", { course: 0 }],
  ["Cough", { course: 1 }],
  ["Cough", { course: 2 }],
  ["Cough", { course: 3 }],
  ["Cough", { course: 4 }],
  ["Cough", { course: 5 }],
  ["CellCycle", { course: 0 }],
  ["CellCycle", { course: 1 }],
  ["CellCycle", { course: 2 }],
  ["CellCycle", { course: 3 }],
  ["CellCycle", { course: 4 }],
  ["CellCycle", { course: 5 }],
  ["CellCycle", { course: 2, stuck: true }],
  ["Placenta", {}],
  ["Digestion", {}],
  ["Digestion", { course: 2 }],
  ["Digestion", { course: 3.5 }],
  ["Digestion", { course: 5 }],
  ["Placenta", { course: 1.5 }],
  ["Placenta", { course: 4 }],
  ["BeatingHeart", { course: 0 }],
  ["BeatingHeart", { course: 1 }],
  ["BeatingHeart", { course: 2 }],
  ["BeatingHeart", { course: 3 }],
  ["BeatingHeart", { course: 4 }],
  ["BeatingHeart", { course: 0, drop: true }],
  ["BeatingHeart", { course: 5, drop: true }],
  ["BeatingHeart", { course: 8, drop: true }],
  ["Heartworm", {}],
  ["Heartworm", { course: 2.5 }],
  ["Heartworm", { course: 6 }],
  ["Migration", {}],
  ["Migration", { course: 4, along: 0.4, hour: 23 }],
  ["Migration", { course: 4, season: "spring", along: 0.7 }],
  ["NitrogenCycle", {}],
  ["NitrogenCycle", { course: 6 }],
  ["Tooth", { decay: 3 }],
  ["Tooth", { decay: 4, treat: 4 }],
  ["Feather", {}],
  ["Feather", { closeup: true, zip: 1 }],
  ["Feather", { form: "contour", closeup: true, zip: 2 }],
  ["Feather", { form: "down", closeup: true }],
  ["Feather", { form: "semiplume" }],
  ["Feather", { form: "filoplume" }],
  ["Feather", { form: "bristle" }],
  ["Virus", {}],
  ["Virus", { whole: true }],
  ["Virus", { infect: 1.5 }],
  ["Virus", { infect: 3.4 }],
  ["Virus", { form: "icosahedral" }],
  ["Virus", { form: "icosahedral", whole: true }],
  ["Virus", { form: "icosahedral", infect: 3.6 }],
  ["Virus", { form: "phage" }],
  ["Virus", { form: "phage", infect: 1.6 }],
  ["Virus", { form: "phage", infect: 3.5 }],
  ["Myriapod", {}],
  ["Myriapod", { view: "side", crawl: 0.3, mood: "striking" }],
  ["Myriapod", { form: "millipede", view: "side", crawl: 0.4 }],
  ["Myriapod", { form: "millipede", coil: 0.6 }],
  ["Tardigrade", {}],
  ["Tardigrade", { walk: 0.4, facing: "left" }],
  ["Tardigrade", { dry: 0.6 }],
  ["Tardigrade", { dry: 1 }],
  ["Tick", {}],
  ["Tick", { view: "side", engorge: 1 }],
  ["Tick", { mood: "questing" }],
  ["Tick", { view: "bite", remove: 0.6 }],
  ["Isopod", { spots: true }],
  ["Isopod", { view: "side" }],
  ["Isopod", { curl: 0.5 }],
  ["Isopod", { curl: 1 }],
  ["Crustacean", { molt: 0.45, view: "above" }],
  ["Crustacean", { molt: 0.45, form: "lobster" }],
  ["SeaOtter", {}],
  ["SeaOtter", { crack: 0.72 }],
  ["SeaOtter", { crack: 1, facing: "left" }],
  ["HermitCrab", {}],
  ["HermitCrab", { withdraw: 1 }],
  ["HermitCrab", { change: 0.45 }],
  ["HermitCrab", { change: 0.75, facing: "left" }],
  ["Sponge", {}],
  ["Sponge", { form: "barrel", surface: "ridged", flow: 0.4 }],
  ["Sponge", { form: "encrusting" }],
  ["Sponge", { form: "branching" }],
  ["Sponge", { form: "tubes", section: "along" }],
  ["Sponge", { form: "barrel", section: "wall" }],
  ["Coral", {}],
  ["Coral", { form: "branching", mood: "night" }],
  ["Coral", { form: "brain", view: "above" }],
  ["Coral", { form: "plate", mood: "bleached" }],
  ["Coral", { view: "close", mood: "night" }],
  ["Coral", { section: true, mood: "night" }],
  ["Plant", {}],
  ["Plant", { roots: true, grow: 2.5, sway: 0.25 }],
  ["Plant", { mood: "wilted" }],
  ["Plant", { organ: "flower" }],
  ["Plant", { organ: "seed", grow: 2 }],
  ["Plant", { organ: "seed", section: true }],
  ["Plant", { form: "tree" }],
  ["Plant", { form: "scapose" }],
  ["Plant", { form: "scapose", scatter: 2 }],
  ["Plant", { form: "scapose", organ: "flower" }],
  ["Plant", { form: "scapose", organ: "fruit", scatter: 2 }],
  ["Plant", { form: "scapose", organ: "leaf" }],
  ["Plant", { form: "tree", season: "winter", roots: true }],
  ["Primate", {}],
  ["Primate", { pose: "upright", mood: "display", beat: 0.25, crest: true }],
  ["Primate", { pose: "sit", mood: "feeding", tail: "question", tailBands: 6 }],
  ["Primate", { pose: "hang", stride: 0.3, facing: "front", hair: "shaggy" }],
  ["Primate", { pose: "climb", tail: "prehensile", mane: true }],
  ["Rig", { plan: "biped" }],
  ["Rig", { plan: "quadruped", color: "#2a2a30", pins: true }],
  ["Rig", { plan: "winged" }],
  ["Rig", { plan: "legs" }],
];

/**
 * Features drawn with a line of their own, which are no outline: the
 * white of a frightened eye, an open mouth, an iris, a crow's eye ring,
 * an owl's facial disc.
 */
const FEATURES = new Set([
  "eyeLWhite",
  "eyeRWhite",
  "eyeWhite",
  "white",
  "mouth",
  "mouthOpen",
  "iris",
  "ball",
  "disc",
]);

const stroked = (m: Mark): boolean =>
  m.stroke !== null && m.stroke[3] > 0 && m.width > 0;
const filled = (m: Mark): boolean => m.fill !== null && m.fill[3] > 0;

void suite("flat figures", () => {
  void test("no part is outlined unless the author asks", () => {
    for (const [use, props] of FIGURES) {
      const f = draw(use, props);
      const what = `${use} ${JSON.stringify(props)}`;
      const ringed = f.marks
        .filter((m) => filled(m) && stroked(m) && !FEATURES.has(part(m)))
        .map((m) => m.key);
      assert.deepEqual(ringed, [], what);
      // Nor is a rim drawn under any part.
      assert.ok(
        !f.marks.some((m) => /Edge$|\/silhouette\/|\/edges/.test(m.key)),
        what,
      );
    }
  });

  void test("an outline given is a cartoon line: heavy round the silhouette, thin inside", () => {
    const ink = parseColor("#c9b6ff");
    for (const [use, props] of FIGURES) {
      const f = draw(use, { ...props, outline: "#c9b6ff" });
      const what = `${use} ${JSON.stringify(props)}`;
      const outer = f.marks.filter((m) => m.key.includes("/silhouette/"));
      assert.ok(outer.length > 0, what);
      // Under the whole figure, every mark of it in the outline's color.
      const last = Math.max(...outer.map((m) => f.marks.indexOf(m)));
      const first = f.marks.findIndex(
        (m) => m.node === "n" && !m.key.includes("/silhouette/"),
      );
      assert.ok(last < first, what);
      for (const m of outer) {
        assert.equal(formatColor(m.stroke!), formatColor(ink), what);
      }
      // Its line round the figure reaches out more than twice as far as
      // the line inside, where one part crosses another, reaches.
      const inside = f.marks.filter(
        (m) =>
          !m.key.includes("/silhouette/") &&
          filled(m) &&
          stroked(m) &&
          formatColor(m.stroke!) === formatColor(ink),
      );
      assert.ok(inside.length > 0, what);
      const heavy = Math.min(...outer.filter(filled).map((m) => m.width / 2));
      const thin = Math.max(...inside.map((m) => m.width / 2));
      assert.ok(heavy > 2 * thin, `${what}: ${heavy} against ${thin}`);
    }
  });

  void test("near parts carry more light than the body, far parts less", () => {
    const person = draw("Person", { facing: "right", pose: "walk" });
    // Facing right, the left of the picture is the near side.
    const stroke = (name: string) => L(marksOf(person, name)[0]!.stroke);
    const torso = L(marksOf(person, "torso")[0]!.fill);
    assert.ok(stroke("upperArmL") > torso && torso > stroke("upperArmR"));
    assert.ok(stroke("thighL") > stroke("thighR"));
    const animal = draw("Quadruped", {});
    const body = L(marksOf(animal, "body")[0]!.fill);
    const leg = (name: string) => L(marksOf(animal, name)[0]!.stroke);
    assert.ok(leg("legFrontFill") > body && body > leg("legFrontFarFill"));
    assert.ok(L(marksOf(animal, "haunch")[0]!.fill) > body);
    const rig = draw("Rig", { plan: "quadruped" });
    const bone = (name: string) => L(marksOf(rig, name)[0]!.fill);
    assert.ok(
      bone("legFront") > bone("back") && bone("back") > bone("legFrontFar"),
    );
  });

  void test("a dark figure's lit side stands off the dark ground", () => {
    const dark: [string, Record<string, unknown>, string][] = [
      ["Quadruped", { color: "black" }, "bodyLight"],
      [
        "Quadruped",
        { color: "black", legs: "short", head: "pointed" },
        "bodyLight",
      ],
      [
        "Avian",
        { color: "#1c1c22", plumage: { face: "#1c1c22" } },
        "bodyLight",
      ],
      ["Person", { hairColor: "black" }, "hairLight"],
      ["Rig", { plan: "legs", color: "#1c1c22" }, "bodyLight"],
      ["Fish", { color: "#1c1c22", back: false }, "bodyLight"],
    ];
    for (const [use, props, band] of dark) {
      const f = draw(use, props);
      const what = `${use} ${JSON.stringify(props)}`;
      const lit = f.marks.find(
        (m) => m.key.includes(`/${band}/`) && part(m) === "light",
      );
      assert.ok(lit !== undefined, what);
      assert.ok(
        contrast(lit.fill!, GROUND) >= 2,
        `${what}: ${contrast(lit.fill!, GROUND)}`,
      );
    }
    // Its near legs too, and its far ones still show, a step down.
    const cat = draw("Quadruped", { color: "black" });
    const near = marksOf(cat, "legFrontFill")[0]!.stroke!;
    const far = marksOf(cat, "legFrontFarFill")[0]!.stroke!;
    assert.ok(contrast(near, GROUND) >= 2);
    assert.ok(L(far) > L(GROUND) + 0.06 && L(far) < L(near));
  });

  void test("a light figure keeps a far side that shows on white", () => {
    const dog = draw("Quadruped", { color: "white" });
    assert.ok(L(marksOf(dog, "body")[0]!.fill) <= 0.92);
    const far = marksOf(dog, "legFrontFarFill")[0]!.stroke!;
    assert.ok(contrast(far, WHITE) >= 1.75, `${contrast(far, WHITE)}`);
  });

  void test("tones lift a fill too dark for the dark ground and lower one too light for white", () => {
    const of = (c: string) => {
      const t = tonesOf(c);
      return [t.shade, t.base, t.lit].map((x) => L(parseColor(x)));
    };
    // A mid tone is drawn as given, its light and shade either side.
    const [s, b, l] = of("#8a5a36");
    assert.equal(tonesOf("#8a5a36").base, "#8a5a36");
    assert.ok(s! < b! && b! < l!);
    // Black: its shade stays above the ground, its body still dark.
    const [ks, kb] = of("#111111");
    assert.ok(ks! >= L(GROUND) + 0.07 && kb! < 0.42);
    // White: its light stays under white.
    const [, , wl] = of("#ffffff");
    assert.ok(wl! < 0.92);
  });

  void test("an outline keeps its weight in the frame however large the figure is drawn, and thins drawn small", () => {
    // A story enlarges a figure by scaling its node; a cartoonist's pen
    // is the same width at every size, while the figure's own forms,
    // a limb's thickness, grow with it. Drawn smaller than its own size,
    // a figure's line thins with it, never heavier than designed.
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    for (const [use, props] of FIGURES) {
      for (const scale of [0.3, 0.5, 1, 2, 4]) {
        const k = Math.min(1, scale);
        const f = draw(use, { ...props, outline: "#c9b6ff" }, scale);
        const what = `${use} ${JSON.stringify(props)} at ${scale}`;
        const outer = f.marks.filter(
          (m) => m.key.includes("/silhouette/") && filled(m),
        );
        assert.ok(outer.length > 0, what);
        for (const m of outer) {
          assert.ok(
            near(m.width, 2 * SILHOUETTE * k),
            `${what}: ${m.key} ${m.width}`,
          );
        }
        const inside = f.marks.filter(
          (m) =>
            !m.key.includes("/silhouette/") &&
            filled(m) &&
            stroked(m) &&
            !FEATURES.has(part(m)),
        );
        assert.ok(inside.length > 0, what);
        for (const m of inside) {
          // Over a part, or under a Rig layer, half of which shows.
          assert.ok(
            near(m.width, INTERIOR * k) || near(m.width, 2 * INTERIOR * k),
            `${what}: ${m.key} ${m.width}`,
          );
        }
      }
    }
    const thigh = (scale: number) =>
      marksOf(draw("Person", { outline: "gold" }, scale), "thighL").find(
        (m) => part(m) === "thighL" && !m.key.includes("/silhouette/"),
      )!.width;
    assert.ok(near(thigh(2), 2 * thigh(1)));
  });

  void test("whiskers and a wing's bars are drawn with a pen too", () => {
    const widths = (
      use: string,
      props: Record<string, unknown>,
      name: RegExp,
    ) =>
      [1, 3].map((scale) =>
        draw(use, props, scale)
          .marks.filter((m) => name.test(part(m)))
          .map((m) => m.width),
      );
    const [w1, w3] = widths("Quadruped", { whiskers: true }, /^w\d$/);
    assert.equal(w1!.length, 3);
    assert.deepEqual(w3, w1);
    const [b1, b3] = widths("Avian", {}, /^bar\d$/);
    assert.ok(b1!.length > 0);
    assert.deepEqual(b3, b1);
  });
});
