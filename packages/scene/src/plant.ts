/**
 * Plant: a plant by its growth form and the organs every plant shares,
 * root, stem, leaf, flower, fruit and seed (PLAN.md, "The encyclopedia
 * of visuals", step 6; notebooks/assets.md, "plants, the design").
 *
 * A form is the architecture that places the organs: a herb's soft stem
 * with its leaves at nodes, a tree's trunk dividing into a crown. An
 * organ is drawn by the same code whatever form carries it, from its
 * measures, so a species is its form and those measures (a tulip's
 * tepals, an oak's lobed leaf), in centimeters.
 *
 * The plant is seen from the side and a little above, standing on its
 * ground; `roots` cuts the soil away below it. `organ` draws one organ
 * up close, and `section` cuts it. Its motion is a plant's own, each
 * count at rest on whole numbers: `grow` through its life from seed,
 * `sway` in the wind, `days` (a flower that closes at night), `year` (a
 * deciduous tree's).
 */

import { INTERIOR, silhouette, tonesOf } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { keptPart } from "./memo.ts";
import * as P from "./path.ts";
import { drawInset, insetShown } from "./plant-inset.ts";
import { drawOrgan, organBounds } from "./plant-close.ts";
import {
  drawCapsule,
  drawCotyledons,
  drawHead,
  drawPeaFlower,
  drawPod,
  drawSeedling,
  drawSupport,
} from "./plant-flowers.ts";
import type { View } from "./plant-geom.ts";
import type { Frame3 } from "./plant-geom.ts";
import {
  DEG,
  HEIGHT,
  about,
  nearOf,
  pageOf,
  rolled,
  viewOf,
} from "./plant-geom.ts";
import type { HerbLayout } from "./plant-herb.ts";
import { layoutHerb, swayAt } from "./plant-herb.ts";
import type { Drawn } from "./plant-organs.ts";
import {
  bladeFrame,
  drawBlade,
  drawBulb,
  drawCup,
  drawRoots,
  filled,
  leafletBlade,
  SOIL,
  stipuleBlade,
  stroked,
  tendrilLine,
} from "./plant-organs.ts";
import { drawSection } from "./plant-sections.ts";
import { cactusStemSection, drawCactus } from "./plant-cactus.ts";
import { drawFern, sorusSection } from "./plant-fern.ts";
import {
  drawGrass,
  grainSection,
  grassLeafSection,
  grassStemSection,
} from "./plant-grass.ts";
import { capsuleSection, drawMoss, lamellaeSection } from "./plant-moss.ts";
import { rootTipSection } from "./plant-roottip.ts";
import { drawTree, treeBounds } from "./plant-tree.ts";
import type {
  Organ,
  PlantBuild,
  PlantForm,
  PlantState,
} from "./plant-types.ts";
import { ORGANS, PLANT_FORMS } from "./plant-types.ts";
import { suggest } from "./suggest.ts";
import type { V3 } from "./tube.ts";
import { add3, dot3, norm3, scale3 } from "./tube.ts";

export { HEIGHT, viewOf } from "./plant-geom.ts";

// ----- The schema -------------------------------------------------------------------------

const color = z.string();
const cm = z.number().min(0).max(10000);

const leafAnatomy = z.object({
  thickness: z.number().min(40).max(2000).optional(),
  cuticle: z.number().min(0).max(40).optional(),
  epidermis: z.number().min(5).max(120).optional(),
  palisade: z.number().int().min(0).max(4).optional(),
  palisadeShare: z.number().min(0).max(0.9).optional(),
  stomata: z.enum(["lower", "both"]).optional(),
  lowerDensity: z.number().min(0).max(1500).optional(),
  upperDensity: z.number().min(0).max(1500).optional(),
  hairs: z.boolean().optional(),
  kranz: z.boolean().optional(),
  veinSpacing: z.number().min(20).max(5000).optional(),
  bulliform: z.boolean().optional(),
  lamellae: z.number().int().min(0).max(120).optional(),
  lamellaCells: z.number().int().min(1).max(20).optional(),
  notched: z.boolean().optional(),
});

const leafSchema = z.object({
  kind: z.enum(["simple", "compound"]).optional(),
  length: cm.optional(),
  width: cm.optional(),
  widest: z.number().min(0.08).max(0.92).optional(),
  base: z
    .enum(["cuneate", "rounded", "cordate", "auriculate", "sheathing"])
    .optional(),
  apex: z.enum(["acute", "acuminate", "obtuse", "rounded"]).optional(),
  margin: z.enum(["entire", "serrate", "lobed", "wavy"]).optional(),
  teeth: z.number().int().min(0).max(80).optional(),
  lobes: z.number().int().min(0).max(12).optional(),
  sinus: z.number().min(0).max(0.9).optional(),
  ears: z.number().min(0).max(0.4).optional(),
  venation: z.enum(["pinnate", "triple", "parallel"]).optional(),
  veins: z.number().int().min(0).max(1000).optional(),
  petiole: cm.optional(),
  arrangement: z.enum(["alternate", "spiral", "opposite", "basal"]).optional(),
  leaflets: z.number().int().min(0).max(8).optional(),
  leaflet: cm.optional(),
  leafletWidth: cm.optional(),
  tendrils: z.number().int().min(0).max(9).optional(),
  stipules: cm.optional(),
  color: color.optional(),
  under: color.optional(),
  autumn: color.optional(),
  anatomy: leafAnatomy.optional(),
});

const stemSchema = z.object({
  width: cm.optional(),
  color: color.optional(),
  hairs: z.boolean().optional(),
  nodes: z.number().int().min(1).max(40).optional(),
  climbs: z.boolean().optional(),
  ribs: z.number().int().min(0).max(40).optional(),
  ribDepth: cm.optional(),
  areoles: cm.optional(),
  spines: z.number().int().min(0).max(40).optional(),
  spine: cm.optional(),
  spineColor: color.optional(),
  arms: z.number().int().min(0).max(12).optional(),
  armsAt: z.number().min(0.1).max(0.9).optional(),
  anatomy: z
    .object({
      bundles: z.enum(["ring", "scattered"]).optional(),
      count: z.number().int().min(3).max(1000).optional(),
      diameter: z.number().min(0.2).max(1000).optional(),
      pith: z.number().min(0).max(0.9).optional(),
      hollow: z.boolean().optional(),
      collenchyma: z.number().int().min(0).max(10).optional(),
      rind: z.number().min(0).max(5000).optional(),
      cuticle: z.number().min(0).max(200).optional(),
      hypodermis: z.number().min(0).max(5000).optional(),
      stomata: z.number().min(0).max(1500).optional(),
      pit: z.number().min(0).max(500).optional(),
      chlorenchyma: z.number().min(0).max(100).optional(),
      rods: z.boolean().optional(),
    })
    .optional(),
});

const flowerSchema = z.object({
  type: z.enum(["cup", "head", "pea", "catkin", "spikelet"]).optional(),
  parts: z.number().int().min(3).max(60).optional(),
  length: cm.optional(),
  width: cm.optional(),
  color: color.optional(),
  inner: color.optional(),
  blotch: color.optional(),
  stamens: z.number().int().min(0).max(100).optional(),
  filament: cm.optional(),
  anther: cm.optional(),
  antherColor: color.optional(),
  pollenColor: color.optional(),
  ovary: cm.optional(),
  ovaryWidth: cm.optional(),
  style: cm.optional(),
  stigma: cm.optional(),
  locules: z.number().int().min(1).max(6).optional(),
  ovules: z.number().int().min(1).max(60).optional(),
  pistilColor: color.optional(),
  stigmaColor: color.optional(),
  sepals: z.number().int().min(0).max(8).optional(),
  sepalColor: color.optional(),
  closes: z.boolean().optional(),
  where: z.enum(["terminal", "axillary"]).optional(),
  count: z.number().int().min(1).max(40).optional(),
  pedicel: cm.optional(),
  disc: cm.optional(),
  florets: z.number().int().min(0).max(4000).optional(),
  discColor: color.optional(),
  bractColor: color.optional(),
  wingColor: color.optional(),
  keelColor: color.optional(),
  tracks: z.boolean().optional(),
});

const fruitSchema = z.object({
  type: z
    .enum(["capsule", "achenes", "pod", "acorn", "ear", "berry"])
    .optional(),
  length: cm.optional(),
  width: cm.optional(),
  color: color.optional(),
  seeds: z.number().int().min(1).max(4000).optional(),
  cup: z.number().min(0).max(1).optional(),
  cupColor: color.optional(),
  stalk: cm.optional(),
  count: z.number().int().min(1).max(10).optional(),
  rows: z.number().int().min(0).max(40).optional(),
  husk: color.optional(),
  inner: color.optional(),
});

const seedSchema = z.object({
  length: cm.optional(),
  width: cm.optional(),
  color: color.optional(),
  stripeColor: color.optional(),
  germination: z.enum(["epigeal", "hypogeal", "bulb"]).optional(),
  cotyledons: z.union([z.literal(1), z.literal(2)]).optional(),
  endosperm: z.boolean().optional(),
  inner: color.optional(),
  hull: z.number().min(0).max(5000).optional(),
  testa: z.number().min(0).max(2000).optional(),
  hilum: cm.optional(),
  aleurone: z.number().min(0).max(500).optional(),
  embryo: z.number().min(0.05).max(0.9).optional(),
});

const rootSchema = z.object({
  type: z.enum(["taproot", "fibrous", "bulb"]).optional(),
  depth: cm.optional(),
  spread: cm.optional(),
  color: color.optional(),
  bulb: cm.optional(),
  tunic: color.optional(),
  nodules: z.boolean().optional(),
  brace: z.number().int().min(0).max(6).optional(),
  anatomy: z
    .object({
      diameter: z.number().min(0.05).max(20).optional(),
      cap: z.number().min(20).max(3000).optional(),
      meristem: z.number().min(0.1).max(10).optional(),
      elongation: z.number().min(0.2).max(40).optional(),
      hairs: z.number().min(0.2).max(80).optional(),
      hairLength: z.number().min(0).max(10).optional(),
      cortex: z.number().int().min(1).max(20).optional(),
    })
    .optional(),
});

const frondSchema = z.object({
  length: cm.optional(),
  stipe: z.number().min(0.05).max(0.7).optional(),
  width: cm.optional(),
  pinnae: z.number().int().min(2).max(60).optional(),
  segments: z.number().int().min(0).max(40).optional(),
  count: z.number().int().min(1).max(40).optional(),
  color: color.optional(),
  under: color.optional(),
  scales: color.optional(),
});

const sporesSchema = z.object({
  size: z.number().min(2).max(200).optional(),
  color: color.optional(),
  sorus: z.number().min(0.1).max(10).optional(),
  sori: z.number().int().min(0).max(20).optional(),
  indusium: z.enum(["reniform", "none"]).optional(),
  indusiumColor: color.optional(),
  sporangium: z.number().min(50).max(2000).optional(),
  annulus: z.number().int().min(0).max(40).optional(),
  count: z.number().int().min(4).max(1000).optional(),
  prothallus: z.number().min(0.5).max(30).optional(),
  seta: cm.optional(),
  setaColor: color.optional(),
  capsule: cm.optional(),
  capsuleWidth: cm.optional(),
  capsuleColor: color.optional(),
  calyptra: color.optional(),
  teeth: z.number().int().min(0).max(128).optional(),
});

const trunkSchema = z.object({
  width: cm.optional(),
  clear: cm.optional(),
  color: color.optional(),
  furrowed: z.boolean().optional(),
  anatomy: z
    .object({
      rings: z.number().min(0.5).max(40).optional(),
      sapwood: z.number().int().min(1).max(80).optional(),
      porous: z.enum(["ring", "diffuse"]).optional(),
      rays: z.enum(["broad", "fine"]).optional(),
      bark: z.number().min(0.1).max(20).optional(),
      heartwood: color.optional(),
      sapwoodColor: color.optional(),
    })
    .optional(),
});

const crownSchema = z.object({
  width: cm.optional(),
  shape: z.enum(["spreading", "oval", "round"]).optional(),
  limbs: z.number().int().min(2).max(8).optional(),
  tortuous: z.number().min(0).max(1).optional(),
  seed: z.number().int().min(0).max(9999).optional(),
});

export const PLANT_MOODS = ["day", "night", "wilted"] as const;
export const SEASONS = ["summer", "autumn", "winter", "spring"] as const;

/** Where in the year each season puts a tree, from midsummer. */
export const SEASON_AT: Readonly<Record<(typeof SEASONS)[number], number>> = {
  summer: 0,
  autumn: 0.3,
  winter: 0.5,
  spring: 0.88,
};

const props = z.object({
  asset: z.string().optional(),
  form: z.enum(PLANT_FORMS).default("herb"),
  size: z.number().min(0.5).max(12000).optional(),
  stem: stemSchema.prefault({}),
  leaf: leafSchema.prefault({}),
  flower: flowerSchema.prefault({}),
  fruit: fruitSchema.prefault({}),
  seed: seedSchema.prefault({}),
  root: rootSchema.prefault({}),
  trunk: trunkSchema.prefault({}),
  crown: crownSchema.prefault({}),
  frond: frondSchema.prefault({}),
  spores: sporesSchema.prefault({}),
  deciduous: z.boolean().optional(),
  organ: z.enum(ORGANS).optional(),
  section: z.boolean().default(false),
  roots: z.boolean().optional(),
  outline: z.string().optional(),
  mood: z.string().optional(),
  grow: z.number().optional(),
  open: z.number().optional(),
  wilt: z.number().optional(),
  sway: z.number().default(0),
  wind: z.number().min(0).max(1).default(0.5),
  days: z.number().default(0),
  year: z.number().default(0),
  season: z.enum(SEASONS).optional(),
  light: z.number().min(-1).max(1).optional(),
});

type Props = z.infer<typeof props>;

// ----- Defaults ---------------------------------------------------------------------------

const GREEN = "#4f8a3a";

/** A herb with no species: a generic leafy flowering herb. */
const HERB: PlantBuild = {
  form: "herb",
  size: 60,
  stem: {
    width: 0.8,
    color: "#5f8f3e",
    hairs: false,
    nodes: 9,
    climbs: false,
    ribs: 0,
    ribDepth: 0,
    areoles: 0,
    spines: 0,
    spine: 0,
    spineColor: "#e6dcc2",
    arms: 0,
    armsAt: 0.5,
  },
  leaf: {
    kind: "simple",
    length: 9,
    width: 4.5,
    widest: 0.4,
    base: "rounded",
    apex: "acute",
    margin: "serrate",
    teeth: 14,
    lobes: 0,
    sinus: 0,
    ears: 0,
    venation: "pinnate",
    veins: 6,
    petiole: 2.5,
    arrangement: "alternate",
    leaflets: 0,
    leaflet: 0,
    leafletWidth: 0,
    tendrils: 0,
    stipules: 0,
    color: GREEN,
    under: "#7fa866",
    autumn: "#c8862e",
  },
  flower: {
    type: "cup",
    parts: 6,
    length: 3,
    width: 1.6,
    color: "#e0b62c",
    inner: "#e8c13a",
    blotch: "#e8c13a",
    stamens: 6,
    filament: 0.8,
    anther: 0.5,
    antherColor: "#6b4a1a",
    pollenColor: "#e8c13a",
    ovary: 1,
    ovaryWidth: 0.45,
    style: 0,
    stigma: 0.3,
    locules: 3,
    ovules: 8,
    pistilColor: "#9bb35a",
    stigmaColor: "#e6dca6",
    sepals: 0,
    sepalColor: GREEN,
    closes: false,
    where: "terminal",
    count: 1,
    pedicel: 0,
    disc: 0,
    florets: 0,
    discColor: "#5b3a1e",
    bractColor: GREEN,
    wingColor: "#f4f1ea",
    keelColor: "#f4f1ea",
    tracks: false,
  },
  fruit: {
    type: "capsule",
    length: 3,
    width: 1.6,
    color: "#7d9a4a",
    seeds: 40,
    cup: 0,
    cupColor: "#8a7a52",
    stalk: 0,
    count: 1,
    rows: 0,
    husk: "#a9b77a",
    inner: "#c8323a",
  },
  seed: {
    length: 0.4,
    width: 0.3,
    color: "#8a6a44",
    stripeColor: "#8a6a44",
    germination: "epigeal",
    cotyledons: 2,
    endosperm: false,
    inner: "#ece3b8",
    hull: 0,
    testa: 40,
    hilum: 0.05,
    aleurone: 0,
    embryo: 0.35,
  },
  root: {
    type: "taproot",
    depth: 25,
    spread: 20,
    color: "#d9c39a",
    bulb: 0,
    tunic: "#a5774e",
    nodules: false,
    brace: 0,
  },
  trunk: { width: 0, clear: 0, color: "#6f5a48", furrowed: false },
  crown: { width: 0, shape: "round", limbs: 3, tortuous: 0.3, seed: 7 },
  frond: {
    length: 60,
    stipe: 0.25,
    width: 20,
    pinnae: 20,
    segments: 12,
    count: 8,
    color: "#5c8f3c",
    under: "#7da55c",
    scales: "#9a7448",
  },
  spores: {
    size: 40,
    color: "#7a5a2a",
    sorus: 1,
    sori: 4,
    indusium: "none",
    indusiumColor: "#cfd6bd",
    sporangium: 250,
    annulus: 13,
    count: 64,
    prothallus: 6,
    seta: 5,
    setaColor: "#9a4a2a",
    capsule: 0.4,
    capsuleWidth: 0.18,
    capsuleColor: "#8a6a3a",
    calyptra: "#c9a25a",
    teeth: 64,
  },
  deciduous: false,
};

/** A tree with no species: a generic broad-leaved deciduous tree. */
const TREE: PlantBuild = {
  ...HERB,
  form: "tree",
  size: 1500,
  stem: { ...HERB.stem, width: 40, color: "#6f5a48", nodes: 1 },
  leaf: {
    ...HERB.leaf,
    length: 8,
    width: 4,
    widest: 0.45,
    base: "cuneate",
    petiole: 1.5,
  },
  flower: {
    ...HERB.flower,
    type: "catkin",
    length: 4,
    width: 0.5,
    color: "#c9c36a",
    where: "axillary",
  },
  fruit: {
    ...HERB.fruit,
    type: "acorn",
    length: 2,
    width: 1.4,
    color: "#8a6a3a",
    cup: 0.3,
    stalk: 4,
    count: 2,
  },
  seed: {
    ...HERB.seed,
    germination: "hypogeal",
    length: 2,
    width: 1.4,
    hull: 450,
    testa: 100,
  },
  root: { ...HERB.root, depth: 150, spread: 1400 },
  trunk: { width: 50, clear: 300, color: "#6f5a48", furrowed: true },
  crown: { width: 1300, shape: "round", limbs: 4, tortuous: 0.35, seed: 7 },
  deciduous: true,
};

/** A grass with no species: a cereal's culm, two ranks of strap leaves, a tassel and an ear. */
const GRASS: PlantBuild = {
  ...HERB,
  form: "grass",
  size: 220,
  stem: { ...HERB.stem, width: 2.2, color: "#8aa860", nodes: 14 },
  leaf: {
    ...HERB.leaf,
    length: 95,
    width: 9,
    petiole: 14,
    venation: "parallel",
    veins: 60,
    arrangement: "alternate",
    color: "#4f8a3a",
    under: "#6f9f55",
  },
  flower: {
    ...HERB.flower,
    type: "spikelet",
    length: 35,
    width: 1,
    parts: 14,
    anther: 0.5,
    color: "#a9b26a",
    antherColor: "#e0c25a",
    stigmaColor: "#d8c28a",
    style: 20,
    count: 1,
  },
  fruit: {
    ...HERB.fruit,
    type: "ear",
    length: 18,
    width: 5,
    color: "#e8b830",
    rows: 16,
    husk: "#a9b77a",
    count: 1,
  },
  seed: {
    ...HERB.seed,
    length: 1.1,
    width: 0.8,
    color: "#e8b830",
    germination: "hypogeal",
    cotyledons: 1,
    endosperm: true,
    testa: 48,
    aleurone: 0,
    embryo: 0.4,
  },
  root: {
    ...HERB.root,
    type: "fibrous",
    depth: 150,
    spread: 50,
    color: "#e6dcc0",
    brace: 2,
  },
};

/** A fern with no species: a crown of twice-cut fronds from a rhizome. */
const FERN: PlantBuild = {
  ...HERB,
  form: "fern",
  size: 80,
  stem: { ...HERB.stem, width: 0.5, color: "#6b5a3a", nodes: 1 },
  root: {
    ...HERB.root,
    type: "fibrous",
    depth: 30,
    spread: 40,
    color: "#5b4632",
  },
  spores: { ...HERB.spores, indusium: "reniform" },
};

/** A moss with no species: a carpet of leafy shoots, its capsules on setae. */
const MOSS: PlantBuild = {
  ...HERB,
  form: "moss",
  size: 10,
  stem: { ...HERB.stem, width: 0.08, color: "#6a5a3a", nodes: 1 },
  leaf: {
    ...HERB.leaf,
    length: 0.7,
    width: 0.08,
    teeth: 10,
    margin: "serrate",
    color: "#46702e",
  },
  root: {
    ...HERB.root,
    type: "fibrous",
    depth: 2,
    spread: 4,
    color: "#7a5a3a",
  },
  spores: { ...HERB.spores, size: 10, color: "#9a8a3a" },
};

/** A cactus with no species: a ribbed column, its arms, its flowers at the tips. */
const CACTUS: PlantBuild = {
  ...HERB,
  form: "cactus",
  size: 1000,
  stem: {
    ...HERB.stem,
    width: 50,
    color: "#5d7a4a",
    nodes: 1,
    ribs: 20,
    ribDepth: 4,
    areoles: 2.5,
    spines: 20,
    spine: 5,
    arms: 3,
    armsAt: 0.35,
  },
  flower: {
    ...HERB.flower,
    type: "cup",
    color: "#f4f1e6",
    width: 6,
    count: 8,
    closes: false,
  },
  fruit: {
    ...HERB.fruit,
    type: "berry",
    length: 7,
    width: 4,
    color: "#8a3a2a",
    inner: "#c8323a",
  },
  root: {
    ...HERB.root,
    type: "taproot",
    depth: 100,
    spread: 1000,
    color: "#8a6a4a",
  },
};

const DEFAULTS: Readonly<Record<PlantForm, PlantBuild>> = {
  herb: HERB,
  tree: TREE,
  grass: GRASS,
  fern: FERN,
  moss: MOSS,
  cactus: CACTUS,
};

/** The defaults a flower type takes, under what the build gives. */
const FLOWER_TYPE: Readonly<Record<string, Partial<PlantBuild["flower"]>>> = {
  head: { parts: 21, length: 4, width: 1.2, disc: 6, florets: 600 },
  pea: {
    parts: 5,
    length: 2,
    width: 2,
    stamens: 10,
    where: "axillary",
    count: 2,
  },
  catkin: { length: 4, width: 0.5, where: "axillary" },
};

// ----- Refusals ---------------------------------------------------------------------------

const CALLED: Readonly<Record<PlantForm, string>> = {
  herb: "a herb",
  tree: "a tree",
  grass: "a grass",
  fern: "a fern",
  moss: "a moss",
  cactus: "a cactus",
};

/** The forms each part of a build shapes, where not every form has it. */
const SHAPES: Readonly<
  Partial<Record<"trunk" | "crown" | "frond" | "spores", readonly PlantForm[]>>
> = {
  trunk: ["tree"],
  crown: ["tree"],
  frond: ["fern"],
  spores: ["fern", "moss"],
};

/** A cactus's stem measures, which no other form's stem has. */
const CACTUS_STEM = [
  "ribs",
  "ribDepth",
  "areoles",
  "spines",
  "spine",
  "spineColor",
  "arms",
  "armsAt",
] as const;

/** What a plant that makes spores has instead of flowers, fruit and seeds. */
const SPORES_IN: Readonly<Partial<Record<PlantForm, string>>> = {
  fern: "in the sori under its fronds",
  moss: "in the capsule its sporophyte holds up on a stalk",
};

function refuse(p: Props, b: PlantBuild): void {
  const form = b.form;
  const called = CALLED[form];
  for (const [key, forms] of Object.entries(SHAPES) as [
    keyof typeof SHAPES,
    readonly PlantForm[],
  ][]) {
    if (
      !forms.includes(form) &&
      Object.values(p[key]).some((v) => v !== undefined)
    ) {
      throw new RenderError(
        `"${key}" shapes ${forms.map((f) => CALLED[f]).join(" or ")}, and ${called} has none; leave "${key}" out, or give "form": "${forms[0]}"`,
        key,
      );
    }
  }
  if (form !== "cactus") {
    const given = CACTUS_STEM.find((k) => p.stem[k] !== undefined);
    if (given !== undefined) {
      throw new RenderError(
        `"${given}" shapes a cactus's stem, and ${called}'s stem has none; leave it out of "stem", or give "form": "cactus"`,
        "stem",
      );
    }
  }
  if (form !== "grass" && p.root.brace !== undefined) {
    throw new RenderError(
      `"brace" gives a grass the roots it props itself on from its lowest nodes, and ${called} has none; leave it out of "root", or give "form": "grass"`,
      "root",
    );
  }
  if ((form === "grass") !== (b.flower.type === "spikelet")) {
    throw new RenderError(
      form === "grass"
        ? `a grass's flowers are spikelets, small and green in its tassel and its ears: leave "type" out of "flower", or give "spikelet"`
        : `"spikelet" is a grass's flower, and ${called}'s flowers are not: give another "type" in "flower", or give "form": "grass"`,
      "flower",
    );
  }
  if (b.fruit.type === "ear" && form !== "grass") {
    throw new RenderError(
      `an ear is a grass's fruit, its grains in rows on a cob, and ${called} bears none: give another "type" in "fruit", or give "form": "grass"`,
      "fruit",
    );
  }
  if (p.flower.tracks !== undefined && b.flower.type !== "head") {
    throw new RenderError(
      `"tracks" is a young flower head's following the sun, and this plant's flower is no head; leave "tracks" out of "flower"`,
      "flower",
    );
  }
  if (form !== "tree" && (p.year !== 0 || p.season !== undefined)) {
    const key = p.year !== 0 ? "year" : "season";
    throw new RenderError(
      `"${key}" turns a deciduous tree through its year, and ${called}'s year is its life: drive "grow" from 0 to 6 instead; leave "${key}" out`,
      key,
    );
  }
  if (
    form === "tree" &&
    !b.deciduous &&
    (p.year !== 0 || p.season !== undefined)
  ) {
    const key = p.year !== 0 ? "year" : "season";
    throw new RenderError(
      `"${key}" turns a deciduous tree through its year, and this tree keeps its leaves: give "deciduous": true, or leave "${key}" out`,
      key,
    );
  }
  if (form === "cactus" && p.sway !== 0) {
    throw new RenderError(
      `a cactus's column is too stiff to sway in the wind; leave "sway" out`,
      "sway",
    );
  }
  if (p.light !== undefined && form !== "herb" && form !== "grass") {
    throw new RenderError(
      `"light" turns a herb's leaves and its growing top toward a light from one side, and ${called} is drawn without that turn; leave "light" out`,
      "light",
    );
  }
  if (p.light !== undefined && p.organ !== undefined) {
    throw new RenderError(
      `"light" turns the whole plant's leaves toward a light, and "organ" draws one organ; leave "light" out, or leave "organ" out`,
      "light",
    );
  }
  const spores = SPORES_IN[form];
  if (spores !== undefined) {
    if (p.open !== undefined) {
      throw new RenderError(
        `${called} has no flowers to open: it makes spores ${spores}; leave "open" out`,
        "open",
      );
    }
    if (p.organ === "flower" || p.organ === "fruit" || p.organ === "seed") {
      throw new RenderError(
        `${called} bears no flowers, fruit or seeds: it makes spores ${spores}; give "organ": "spores"`,
        "organ",
      );
    }
  } else if (p.organ === "spores") {
    throw new RenderError(
      `"organ": "spores" draws a fern's sori or a moss's capsule, and ${called} makes seeds: give "organ": "flower" or "seed"`,
      "organ",
    );
  }
  // A catkin has no petals to open: it hangs and sheds its pollen as it
  // is, so an "open" on it would change nothing the viewer could see.
  if (b.flower.type === "catkin" && p.open !== undefined) {
    throw new RenderError(
      `a catkin does not open: its flowers have no petals, and it hangs and sheds its pollen as it is; leave "open" out; "organ": "flower" draws its catkins and female flowers up close`,
      "open",
    );
  }
  if (p.section && p.organ === undefined) {
    throw new RenderError(
      `"section" cuts one organ: give "organ": "leaf", "flower", "seed", "stem", "root" or "spores" with it`,
      "section",
    );
  }
  if (p.organ === "stem" && !p.section) {
    throw new RenderError(
      `"organ": "stem" draws the stem cut across: give "section": true with it, or leave "organ" out for the whole plant`,
      "organ",
    );
  }
  if (p.organ === "root" && !p.section) {
    throw new RenderError(
      `"organ": "root" draws a root's tip cut along its length: give "section": true with it, or "roots": true on the whole plant to show its roots`,
      "organ",
    );
  }
  if (p.organ === "fruit" && p.section) {
    throw new RenderError(
      `a fruit is not cut here: cut its seed ("organ": "seed"), or leave "section" out to draw the fruit whole`,
      "section",
    );
  }
  if (p.organ !== undefined) {
    for (const key of ["sway", "days", "year"] as const) {
      if (p[key] !== 0) {
        throw new RenderError(
          `"${key}" moves the whole plant, and "organ" draws one organ up close; leave "${key}" out, or leave "organ" out`,
          key,
        );
      }
    }
    if (p.roots !== undefined) {
      throw new RenderError(
        `"roots" shows the whole plant's roots under its ground, and "organ" draws one organ; leave "roots" out`,
        "roots",
      );
    }
    if (p.season !== undefined && p.organ !== "leaf") {
      throw new RenderError(
        `"season" colors a tree's leaves through its year; with "organ" it takes only a leaf ("organ": "leaf"); leave "season" out`,
        "season",
      );
    }
  }
  if (p.section && (p.grow !== undefined || p.mood !== undefined)) {
    const key = p.grow !== undefined ? "grow" : "mood";
    throw new RenderError(
      `a section is the organ cut open, still: leave "${key}" out`,
      key,
    );
  }
  if (p.organ === "seed" && !p.section && p.grow !== undefined && p.grow > 3) {
    throw new RenderError(
      `"organ": "seed" shows the seed germinating, from "grow" 0 (the seed) to 3 (a seedling with its first leaves); to grow it on, leave "organ" out and drive "grow" on the whole plant`,
      "grow",
    );
  }
  if (
    p.organ === "spores" &&
    !p.section &&
    p.grow !== undefined &&
    p.grow > 3
  ) {
    throw new RenderError(
      `"organ": "spores" shows a spore growing, from "grow" 0 (the spore) to 3 (the young plant on what it grew into); to grow it on, leave "organ" out and drive "grow" on the whole plant`,
      "grow",
    );
  }
  if ((p.organ === "leaf" || p.organ === "fruit") && p.grow !== undefined) {
    throw new RenderError(
      `"grow" grows the whole plant, or with "organ": "seed" or "spores" what grows from one; leave "grow" out of a ${p.organ}`,
      "grow",
    );
  }
}

/** A mood's state, under the numbers a node gives. */
function stateOf(p: Props, b: PlantBuild): PlantState {
  const mood = p.mood ?? "day";
  if (!(PLANT_MOODS as readonly string[]).includes(mood)) {
    throw new RenderError(
      `a plant has no mood "${mood}"${suggest(mood, PLANT_MOODS)}; its moods are ${PLANT_MOODS.join(", ")}`,
      "mood",
    );
  }
  // A day a count, at midday on whole numbers, midnight at the half.
  const day = ((p.days % 1) + 1) % 1;
  // Dark from dusk (a quarter past) to dawn (three quarters), easing in
  // over an hour and a half either side.
  const dark =
    mood === "night"
      ? 1
      : smoothstep(clamp((0.25 - Math.abs(day - 0.5)) / 0.06 + 0.5));
  const closes = b.flower.closes ? dark : 0;
  const wilt = clamp(p.wilt ?? (mood === "wilted" ? 1 : 0));
  const at = p.season === undefined ? 0 : SEASON_AT[p.season];
  return {
    grow: clamp(p.grow ?? 5, 0, 6),
    open: clamp(p.open ?? 1) * (1 - closes),
    wilt,
    bend: Math.sin(2 * Math.PI * p.sway) * p.wind,
    day,
    year: (((at + p.year) % 1) + 1) % 1,
    light: p.light ?? null,
  };
}

const COLOR_KEYS =
  /(?:^color$|Color$|^inner$|^under$|^autumn$|^blotch$|^tunic$|^heartwood$|^husk$|^scales$|^calyptra$)/;

function colored(k: string, v: unknown): unknown {
  return typeof v === "string" && COLOR_KEYS.test(k) ? named(v, {}) : v;
}

/** A node's props over its form's defaults, every organ merged key by key. */
function buildOf(p: Props): PlantBuild {
  const d = DEFAULTS[p.form];
  const pick = <T extends object>(over: T, given: object): T => {
    const out: Record<string, unknown> = {
      ...(over as Record<string, unknown>),
    };
    for (const [k, v] of Object.entries(given)) {
      if (v === undefined) {
        continue;
      }
      out[k] =
        k === "anatomy" && typeof v === "object" && v !== null
          ? Object.fromEntries(
              Object.entries(v as Record<string, unknown>)
                .filter(([, x]) => x !== undefined)
                .map(([a, x]) => [a, colored(a, x)]),
            )
          : colored(k, v);
    }
    return out as T;
  };
  const flowerType = p.flower.type ?? d.flower.type;
  const flowerBase = { ...d.flower, ...(FLOWER_TYPE[flowerType] ?? {}) };
  const b: PlantBuild = {
    form: p.form,
    size: p.size ?? d.size,
    stem: pick(d.stem, p.stem),
    leaf: pick(d.leaf, p.leaf),
    flower: pick(flowerBase, p.flower),
    fruit: pick(d.fruit, p.fruit),
    seed: pick(d.seed, p.seed),
    root: pick(d.root, p.root),
    trunk: pick(d.trunk, p.trunk),
    crown: pick(d.crown, p.crown),
    frond: pick(d.frond, p.frond),
    spores: pick(d.spores, p.spores),
    deciduous: p.deciduous ?? d.deciduous,
  };
  refuse(p, b);
  // A seed's coat is of one color unless the species gives it stripes.
  const striped =
    p.seed.stripeColor === undefined
      ? { ...b, seed: { ...b.seed, stripeColor: b.seed.color } }
      : b;
  // A plant of no species, an organ described by nothing, is cut
  // through a typical leaf, stem and trunk. A species, or an organ
  // given its measures, is cut only through what was measured of it.
  const tissues = <T extends object>(
    measured: T | undefined,
    given: object | undefined,
    typical: T,
  ): T =>
    measured === undefined &&
    p.asset === undefined &&
    Object.values(given ?? {}).every((v) => v === undefined)
      ? typical
      : (measured ?? ({} as T));
  return {
    ...striped,
    leaf: {
      ...striped.leaf,
      anatomy: tissues(striped.leaf.anatomy, p.leaf, TYPICAL.leaf),
    },
    stem: {
      ...striped.stem,
      anatomy: tissues(striped.stem.anatomy, p.stem, TYPICAL.stem),
    },
    trunk: {
      ...striped.trunk,
      anatomy: tissues(striped.trunk.anatomy, p.trunk, TYPICAL.trunk),
    },
  };
}

/**
 * The tissues of a typical broad leaf, a herb's stem and a tree's
 * trunk, judged, for a plant of no species: a leaf of 200 µm, one row
 * of palisade over spongy mesophyll, stomata below; a ring of
 * bundles; diffuse-porous wood with fine rays, its rings 3 mm apart.
 */
const TYPICAL = {
  leaf: {
    thickness: 200,
    cuticle: 2,
    epidermis: 16,
    palisade: 1,
    palisadeShare: 0.45,
    stomata: "lower",
    lowerDensity: 200,
  },
  stem: { bundles: "ring", count: 14, collenchyma: 3 },
  trunk: { rings: 0.3, porous: "diffuse", rays: "fine" },
} as const;

// ----- The whole herb ---------------------------------------------------------------------

/** A leaf's direction out from its node. */
function leafDir(slot: HerbLayout["leaves"][number]): V3 {
  return [
    Math.cos(slot.rise) * Math.cos(slot.azimuth),
    Math.cos(slot.rise) * Math.sin(slot.azimuth),
    Math.sin(slot.rise),
  ];
}

/**
 * Where a light from one side shines from, -1 (the left) to 1 (the
 * right), 0 straight above: a little in front of the plant, so the
 * faces turned to it show.
 */
function lightFrom(light: number): V3 {
  const a = light * 70 * DEG;
  return norm3([Math.sin(a), -0.3, Math.cos(a)]);
}

/**
 * A leaf's direction turned toward a light: its stalk bends to carry
 * the blade toward the light's side and up into it.
 */
function towardLight(dir: V3, light: number | null): V3 {
  if (light === null) {
    return dir;
  }
  const l = lightFrom(light);
  return norm3(add3(dir, [l[0] * 0.55, 0, l[2] * 0.25]));
}

/** How near the viewer a leaf lies, from its layout alone. */
function leafNear(w: View, b: PlantBuild, lay: HerbLayout, i: number): number {
  const slot = lay.leaves[i]!;
  const reach = (b.leaf.petiole + b.leaf.length * 0.4) * slot.size;
  return nearOf(w, add3(slot.node, scale3(leafDir(slot), reach)));
}

/** A blade's frame rolled about its midrib `share` of the way to face `eye`. */
function facing(f: Frame3, eye: V3, share: number): Frame3 {
  const a = Math.atan2(-dot3(f.across, eye), dot3(f.out, eye));
  return rolled(f, a * share);
}

/**
 * What a leaf is, apart from where its node stands: it is drawn about
 * its node and kept while the stem carries it up, so a plant growing
 * draws again only the leaves still growing.
 */
interface LeafAt {
  readonly b: PlantBuild;
  readonly i: number;
  readonly size: number;
  readonly rise: number;
  readonly azimuth: number;
  readonly along: number;
  readonly wilt: number;
  /** The ground's height under the node, where the leaf could reach it; else null. */
  readonly ground: number | null;
  /** A light from one side it turns to, or null. */
  readonly light: number | null;
}

/** What a leaf at a slot is, for `leafAt`. */
function leafKey(
  b: PlantBuild,
  lay: HerbLayout,
  i: number,
  wilt: number,
  light: number | null,
): LeafAt {
  const slot = lay.leaves[i]!;
  const reach =
    (b.leaf.petiole + b.leaf.length * 1.2 + b.leaf.stipules) * slot.size;
  return {
    b,
    i,
    size: slot.size,
    rise: slot.rise,
    azimuth: slot.azimuth,
    along: slot.along,
    wilt,
    ground: slot.node[2] > reach ? null : -slot.node[2],
    light,
  };
}

/** A leaf's slot about its node, at the page's origin. */
function slotAt(q: LeafAt): HerbLayout["leaves"][number] {
  return {
    index: q.i,
    s: 0,
    along: q.along,
    node: [0, 0, 0] as V3,
    azimuth: q.azimuth,
    rise: q.rise,
    size: q.size,
    grown: 1,
  };
}

/**
 * A leaf drawn about its node, at the page's origin: its stipules too,
 * unless `stipules` is false and they are drawn apart (`stipulesAt`).
 */
function leafAt(q: LeafAt, stipules = true): Drawn {
  return drawHerbLeaf(
    viewOf(q.b),
    q.b,
    slotAt(q),
    q.i,
    q.wilt,
    q.ground ?? -Infinity,
    q.light,
    stipules,
  );
}

/** What a compound leaf's stipules are, for `stipulesAt`: neither wilt nor light moves them. */
interface StipulesAt {
  readonly b: PlantBuild;
  readonly i: number;
  readonly size: number;
  readonly ground: number | null;
}

/** A compound leaf's stipules drawn about its node, at the page's origin. */
function stipulesAt(q: StipulesAt): Drawn {
  const slot = slotAt({
    ...q,
    along: 0,
    azimuth: 0,
    rise: 0,
    wilt: 0,
    light: null,
  });
  return drawStipules(viewOf(q.b), q.b, slot, q.ground ?? -Infinity);
}

/**
 * The pair of stipules either side of the stem at a compound leaf's
 * node, clasping it, rising outward, turned to the eye. They sit on the
 * node with no stalk to turn on, so a light or a wilt leaves them as
 * they are.
 */
function drawStipules(
  w: View,
  b: PlantBuild,
  slot: HerbLayout["leaves"][number],
  ground: number,
): Drawn {
  const st: Element[] = [];
  const pts: Vec[] = [];
  for (const side of [1, -1]) {
    const ax = about([0, 0, 1], w.look.v, side * 50 * DEG);
    const f = facing(bladeFrame(slot.node, ax, 0), w.look.v, 0.8);
    const dr = drawBlade(
      w,
      f,
      b.leaf,
      stipuleBlade(b.leaf, slot.size),
      22 * DEG,
      0.2,
      `stipule${side > 0 ? "a" : "b"}`,
      b.leaf.color,
      true,
      ground,
    );
    st.push(...dr.els);
    pts.push(...dr.pts);
  }
  return { els: [group({ key: "stipules" }, st)], pts, near: 0 };
}

/** The leaf at a slot, drawn on the page. */
function drawHerbLeaf(
  w: View,
  b: PlantBuild,
  slot: HerbLayout["leaves"][number],
  i: number,
  wilt: number,
  ground: number,
  light: number | null = null,
  stipules = true,
): Drawn {
  const leaf = b.leaf;
  const k = slot.size;
  const out: Element[] = [];
  const pts: Vec[] = [];
  const dir = towardLight(leafDir(slot), light);
  // What a blade turns its face to: the eye, as a plate lays leaves out,
  // or a light from one side, as a living leaf does.
  const face = light === null ? w.look.v : lightFrom(light);
  const toFace = light === null ? 0.8 : 0.9;
  // From just inside the side of the stem grown, the thickest it gets.
  const stemR = (b.stem.width / 2) * lerp(1, 0.45, slot.along) * 0.8;
  const o = add3(slot.node, scale3(norm3([dir[0], dir[1], 0]), stemR));
  if (leaf.kind === "compound") {
    // A pea's leaf: a rachis with leaflets in pairs and tendrils at its
    // end, a pair of broad stipules clasping the node.
    const rachis = leaf.length * k;
    const pairs = Math.max(1, leaf.leaflets);
    const d0 = norm3(add3(dir, [0, 0, 0.2]));
    const side0 = norm3([-d0[1], d0[0], 0]);
    const flatD = norm3([d0[0], d0[1], 0]);
    const pts3: V3[] = [];
    for (let j = 0; j <= 12; j++) {
      const t = j / 12;
      const d = about(d0, side0, -(30 + wilt * 40) * t * DEG);
      pts3.push(add3(o, scale3(d, rachis * t)));
    }
    const line = pts3.map((q) => pageOf(w, q));
    out.push(
      stroked(line, tonesOf(leaf.color).base, b.stem.width * w.k * 0.3, {
        key: "rachis",
      }),
    );
    pts.push(...line);
    const leaflets: Element[] = [];
    for (let j = 0; j < pairs; j++) {
      const t = pairs === 1 ? 0.6 : 0.32 + (0.5 * j) / (pairs - 1);
      const at = pts3[Math.round(t * 12)]!;
      for (const side of [1, -1]) {
        // The pair spread either side of the rachis and turned to the
        // eye, as a plate lays a compound leaf out flat.
        const ax = about(flatD, w.look.v, side * 52 * DEG);
        const f = facing(bladeFrame(at, ax, 0), face, toFace);
        const dr = drawBlade(
          w,
          f,
          leaf,
          leafletBlade(leaf, k),
          (28 + wilt * 45) * DEG,
          0.15,
          `leaflet${j}${side > 0 ? "a" : "b"}`,
          leaf.color,
          true,
          ground,
        );
        leaflets.push(...dr.els);
        pts.push(...dr.pts);
      }
    }
    out.push(group({ key: "leaflets" }, leaflets));
    // Tendrils from the rachis's tip, branched, each curling.
    const tip = line.at(-1)!;
    const prev = line.at(-3)!;
    const a = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
    const tl: P.Subpath[] = [];
    for (let j = 0; j < leaf.tendrils; j++) {
      const off = (j - (leaf.tendrils - 1) / 2) * 0.5;
      const tline = tendrilLine(
        tip,
        a + off,
        rachis * 0.5 * w.k,
        2.4,
        j % 2 === 0 ? 1 : -1,
      );
      // A curl is smooth: a spline through every seventh point draws it.
      tl.push(
        ...P.smooth(
          tline.filter((_, i) => i % 7 === 0 || i === tline.length - 1),
        ),
      );
      pts.push(...tline);
    }
    out.push(
      path(tl, {
        key: "tendrils",
        fill: null,
        stroke: tonesOf(leaf.color).lit,
        width: b.stem.width * w.k * 0.12,
        cap: "round",
      }),
    );
    if (leaf.stipules > 0 && stipules) {
      const dr = drawStipules(w, b, slot, ground);
      out.unshift(...dr.els);
      pts.push(...dr.pts);
    }
    return {
      els: [group({ key: `leaf${i}` }, out)],
      pts,
      near: 0,
    };
  }
  const blade = { ...leaf, length: leaf.length * k, width: leaf.width * k };
  let start = o;
  if (leaf.petiole > 0) {
    const pd = norm3(add3(dir, [0, 0, 0.18]));
    const end = add3(o, scale3(pd, leaf.petiole * k));
    const line: Vec[] = [
      pageOf(w, o),
      pageOf(w, add3(o, scale3(pd, leaf.petiole * k * 0.5))),
      pageOf(w, end),
    ];
    out.push(
      stroked(
        line,
        tonesOf(b.stem.color).base,
        Math.max(stemR * 0.5, leaf.width * 0.035) * w.k * Math.sqrt(k),
        { key: "petiole" },
      ),
    );
    pts.push(...line);
    start = end;
  }
  // A blade arches down under its own weight, the larger the more, and
  // is turned about its midrib toward the eye, as a plate shows a
  // plant's leaves by their faces. Wilted, its stalk lets it hang and
  // its halves fold together along the midrib, its tip curling under
  // a little: it hangs limp, it does not roll up. A leaf from the base
  // slumps to the ground, and no further.
  const droop =
    (leaf.arrangement === "basal"
      ? 46 + wilt * 20
      : 42 + 24 * Math.min(1, blade.length / 20) + wilt * 22) * DEG;
  const hang =
    leaf.arrangement === "basal" ? dir : norm3(add3(dir, [0, 0, -1.4 * wilt]));
  const f = facing(
    bladeFrame(start, hang, (i % 2 === 0 ? 1 : -1) * 0.5),
    face,
    light !== null ? toFace : leaf.arrangement === "basal" ? 0 : 0.45,
  );
  const dr = drawBlade(
    w,
    f,
    leaf,
    blade,
    droop,
    (leaf.venation === "parallel" ? 0.4 : 0.12) + wilt * 0.55,
    "blade",
    leaf.color,
    true,
    ground,
  );
  out.push(...dr.els);
  pts.push(...dr.pts);
  return {
    els: [group({ key: `leaf${i}` }, out)],
    pts,
    near: 0,
  };
}

/** How far a sway bends a herb's stem at its top, radians. */
const SWAY_MOST = 0.3;

/** The ground, or the soil cut away under it with the roots in it. */
function drawGround(
  w: View,
  b: PlantBuild,
  lay: HerbLayout,
  roots: boolean,
): Drawn {
  const k = w.k;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const reach =
    Math.max(b.root.spread * 0.5, b.leaf.length * 1.4, b.size * 0.22) * k;
  if (roots) {
    // The soil cut away holds the roots grown full, with a margin.
    let side = reach;
    let depth = Math.max(b.root.depth, b.root.bulb * 2.6) * k * 1.08;
    const full =
      b.root.type === "bulb"
        ? drawRoots(
            w,
            [0, -b.root.bulb * k * 1.92],
            b.root,
            1,
            b.root.bulb * 0.3,
          )
        : drawRoots(w, [0, 0], b.root, 1, Math.max(b.stem.width, 0.2));
    for (const [x, y] of full.pts) {
      side = Math.max(side, Math.abs(x) * 1.06);
      depth = Math.max(depth, -y * 1.04);
    }
    const soil: Vec[] = [
      [-side, 0],
      [side, 0],
      [side, -depth],
      [-side, -depth],
    ];
    els.push(filled(soil, SOIL, { key: "soil" }));
    pts.push(...soil);
    if (b.root.type === "bulb") {
      const d = b.root.bulb * k;
      const c: Vec = [0, -b.root.bulb * k * 1.5];
      const r = drawRoots(
        w,
        [c[0], c[1] - d * 0.42],
        b.root,
        lay.roots,
        b.root.bulb * 0.3,
      );
      els.push(...r.els);
      els.push(
        stroked(
          [
            [c[0], c[1] + d * 0.5],
            [0, 0],
          ],
          tonesOf(b.stem.color).base,
          Math.max(lay.radius[0]! * 2 * k, d * 0.1),
          { key: "shoot" },
        ),
      );
      els.push(...drawBulb(c, d, b.root).els);
      pts.push(...r.pts);
    } else if (lay.roots > 0) {
      const r = drawRoots(
        w,
        [0, 0],
        b.root,
        lay.roots,
        Math.max(b.stem.width, 0.2),
      );
      els.push(...r.els);
      pts.push(...r.pts);
    }
    if (lay.seed > 0) {
      const s = drawSeedling(w, b, lay);
      els.push(...s.els);
      pts.push(...s.pts);
    }
  }
  const t = 0.012 * HEIGHT;
  const ground: Vec[] = [
    [-reach, 0],
    [reach, 0],
    [reach, -t],
    [-reach, -t],
  ];
  els.push(filled(ground, "#8a6a4a", { key: "ground" }));
  pts.push(...ground);
  return { els, pts, near: 0 };
}

/** The leaves in the order they are drawn: far to near. */
function leafOrder(w: View, b: PlantBuild, lay: HerbLayout): number[] {
  return lay.leaves
    .map((_, i) => i)
    .sort((a, c) => leafNear(w, b, lay, a) - leafNear(w, b, lay, c));
}

/** The herb's flowers or fruits, drawn as their state has them. */
function herbFlowers(
  w: View,
  b: PlantBuild,
  lay: HerbLayout,
  st: PlantState,
): { s: number; drawn: Drawn }[] {
  const out: { s: number; drawn: Drawn }[] = [];
  for (const f of lay.flowers) {
    let d: Drawn;
    const one = b.flower.where === "terminal";
    let key = one ? "flower" : `flower${f.index}`;
    if (b.flower.type === "head") {
      d = drawHead(w, f, b, st);
    } else if (b.flower.type === "pea") {
      if (f.fruit > 0.3) {
        d = drawPod(w, f, b);
        key = `fruit${f.index}`;
      } else {
        d = drawPeaFlower(w, f, b);
      }
    } else if (f.fruit > 0.35) {
      d = drawCapsule(w, f, b);
      key = one ? "fruit" : `fruit${f.index}`;
    } else {
      d = drawCup(w, f.at, f.axis, b.flower, f.open, f.size, f.green);
      if (f.fruit > 0) {
        d = { ...d, els: [group({ opacity: 1 - f.fruit / 0.35 }, d.els)] };
      }
    }
    out.push({ s: f.s, drawn: { ...d, els: [group({ key }, d.els)] } });
  }
  return out;
}

/** The stem on the page, bent by a sway. */
function stemShape(w: View, lay: HerbLayout, bend: number): Vec[] {
  const n = lay.stem.length - 1;
  const line: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    line.push(swayAt(w, lay, i / n, bend, SWAY_MOST).to);
  }
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / d;
    const ny = (c[0] - a[0]) / d;
    const h = lay.radius[i]! * w.k;
    left.push([line[i]![0] + nx * h, line[i]![1] + ny * h]);
    right.push([line[i]![0] - nx * h, line[i]![1] - ny * h]);
  }
  return [...left, ...right.reverse()];
}

/** A drawn organ moved as the stem carries it in a sway. */
function carried(
  w: View,
  lay: HerbLayout,
  s: number,
  el: Element,
  bend: number,
): Element {
  if (bend === 0) {
    return el;
  }
  const m = swayAt(w, lay, s, bend, SWAY_MOST);
  return group(
    {
      at: [m.to[0] - m.from[0], m.to[1] - m.from[1]],
      pivot: m.from,
      rotate: (m.angle * 180) / Math.PI,
    },
    [el],
  );
}

export interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** The ground under a herb, and with `roots` its roots in the soil cut away, as they are at `grow`. */
interface Ground {
  readonly b: PlantBuild;
  readonly grow: number | null;
  readonly roots: boolean;
}

function groundAt(q: Ground): Drawn {
  const st: PlantState = {
    grow: q.grow ?? 0,
    open: 1,
    wilt: 0,
    bend: 0,
    day: 0,
    year: 0,
    light: null,
  };
  return {
    ...drawGround(viewOf(q.b), q.b, layoutHerb(q.b, st), q.roots),
    near: 0,
  };
}

/** The whole herb at its state. */
function drawHerb(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
): Whole {
  const w = viewOf(b);
  const lay = layoutHerb(b, st);
  const pts: Vec[] = [];
  // The ground, and each leaf about its node, drawn once and kept while
  // the sway, the day and the flowers move, and a leaf grown while the
  // stem carries it on up.
  const keep = <Q extends object>(
    name: string,
    q: Q,
    draw: (q: Q) => Drawn,
  ): Element[] => {
    if (ctx === undefined) {
      const d = draw(q);
      pts.push(...d.pts);
      return d.els;
    }
    return keptPart(name, q, ctx, (p) => [group({}, draw(p).els)]);
  };
  // Without its roots, the ground is the same however grown the plant.
  const ground = keep(
    "ground",
    { b, grow: roots ? st.grow : null, roots },
    groundAt,
  );
  const leaves = leafOrder(w, b, lay).map((i) => {
    const node = pageOf(w, lay.leaves[i]!.node);
    const q = leafKey(b, lay, i, st.wilt, st.light);
    if (ctx === undefined) {
      const d = leafAt(q);
      pts.push(...d.pts.map(([x, y]): Vec => [x + node[0], y + node[1]]));
      return group({ at: node }, d.els);
    }
    // A compound leaf's stipules are kept apart from the rest of it,
    // which a wilt or a light moves and they do not.
    const apart = b.leaf.kind === "compound" && b.leaf.stipules > 0;
    const stipules = apart
      ? keptPart(
          `stipules${i}`,
          { b, i, size: q.size, ground: q.ground },
          ctx,
          (p) => stipulesAt(p).els,
        )
      : [];
    const rest = keptPart(`leaf${i}`, q, ctx, (p) => {
      const [leaf] = leafAt(p, !apart).els;
      return leaf?.kind === "group" ? leaf.children : [];
    });
    return group({ at: node }, [
      group({}, [group({ key: `leaf${i}` }, [...stipules, ...rest])]),
    ]);
  });
  const order = leafOrder(w, b, lay);
  // A climber is held to its support by its tendrils: a gust stirs it
  // a fifth as far as a free stem.
  const bend = st.bend * (b.stem.climbs ? 0.2 : 1);
  const els: Element[] = [...ground];
  if (b.stem.climbs) {
    const cane = drawSupport(w, b, roots);
    els.push(...cane.els);
    pts.push(...cane.pts);
  }
  const cot = drawCotyledons(w, b, lay);
  const stemPts = stemShape(w, lay, bend);
  const stem = filled(stemPts, tonesOf(b.stem.color).base, { key: "stem" });
  // The leaves behind the stem, the stem, then those before it.
  const far: Element[] = [];
  const near: Element[] = [];
  order.forEach((i, j) => {
    (leafNear(w, b, lay, i) >= 0 ? near : far).push(
      carried(w, lay, lay.leaves[i]!.s, leaves[j]!, bend),
    );
  });
  if (far.length > 0) {
    els.push(group({ key: "leaves" }, far));
  }
  els.push(stem);
  if (near.length > 0) {
    els.push(group({ key: far.length > 0 ? "leavesNear" : "leaves" }, near));
  }
  els.push(...cot.els);
  const flowers = herbFlowers(w, b, lay, st);
  const blooms = flowers.flatMap((f) =>
    f.drawn.els.map((e) => carried(w, lay, f.s, e, bend)),
  );
  if (b.flower.where === "terminal") {
    els.push(...blooms);
  } else if (blooms.length > 0) {
    els.push(group({ key: "flowers" }, blooms));
  }
  pts.push(...stemPts, ...cot.pts, ...flowers.flatMap((f) => f.drawn.pts));
  const anchors: Record<string, Vec> = {
    base: [0, 0],
    stem: pageOf(w, lay.stem[Math.round(lay.stem.length * 0.4)]!),
    top: pageOf(w, lay.stem.at(-1)!),
  };
  if (lay.leaves.length > 0) {
    anchors["leaf"] = pageOf(
      w,
      lay.leaves[Math.floor(lay.leaves.length / 2)]!.node,
    );
  }
  if (lay.flowers.length > 0) {
    anchors["flower"] = pageOf(w, lay.flowers[0]!.at);
  }
  if (roots) {
    anchors["roots"] = [
      0,
      -Math.max(b.root.depth, b.root.bulb * 2) * w.k * 0.45,
    ];
  }
  return { els, pts, anchors };
}

// ----- Drawing ----------------------------------------------------------------------------

function wholeOf(
  p: Props,
  b: PlantBuild,
  st: PlantState,
  ctx: RenderContext | undefined,
): Whole {
  if (p.organ !== undefined) {
    return p.section
      ? sectionOf(p.organ, b, st.wilt, ctx)
      : drawOrgan(p.organ, b, st, p.grow !== undefined, ctx);
  }
  const roots = p.roots ?? false;
  const whole = formOf(b, st, roots, ctx);
  // Its first stages, too small to read at the grown plant's scale, inset.
  const box = bounds(p);
  const k = HEIGHT / b.size;
  const shown = st.grow < 4 ? insetShown(b, st, box, k, roots) : 0;
  if (shown <= 0) {
    return whole;
  }
  const inset = drawInset(b, st, box, k, roots, shown);
  return {
    els: [...whole.els, ...inset.els],
    pts: [...whole.pts, ...inset.pts],
    anchors: { ...inset.anchors, ...whole.anchors },
  };
}

/** The whole plant by its form, without the lens over its first stages. */
function formOf(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
): Whole {
  switch (b.form) {
    case "tree":
      return drawTree(b, st, roots, ctx);
    case "fern":
      return drawFern(viewOf(b), b, st, roots, ctx);
    case "moss":
      return drawMoss(viewOf(b), b, st, roots, ctx);
    case "cactus":
      return drawCactus(viewOf(b), b, st, roots, ctx);
    case "grass":
      return drawGrass(viewOf(b), b, st, roots, ctx);
    default:
      return drawHerb(b, st, roots, ctx);
  }
}

/** The organs a form's drawing does not cut, and what to cut instead. */
const UNCUT: Readonly<
  Partial<Record<PlantForm, Partial<Record<Organ, string>>>>
> = {
  fern: {
    leaf: `a fern's frond is not cut here: cut a sorus under it ("organ": "spores"), or leave "section" out to lay the frond out whole`,
    stem: `a fern's stem is its rhizome, at the ground, and is not cut here: cut a sorus ("organ": "spores")`,
  },
  moss: {
    stem: `a moss's stem is not cut here: cut its leaf ("organ": "leaf") or its capsule ("organ": "spores")`,
  },
  cactus: {
    leaf: `a cactus's leaves are its spines, too fine to cut here: cut its stem ("organ": "stem"), which does a leaf's work, or leave "section" out to see an areole and its spines`,
    flower: `a cactus's flower is not cut here: cut its stem ("organ": "stem"), or leave "section" out to see the flower whole`,
    seed: `a cactus's seed is not cut here, its inside unmeasured: cut its stem ("organ": "stem"), or leave "section" out to see the seed whole`,
  },
  grass: {
    flower: `a grass's flowers, its spikelets, are not cut here: cut its leaf, its stem or its grain, or leave "section" out to see the spikelets whole`,
  },
};

/** An organ cut, by the organ and the plant's form. */
function sectionOf(
  organ: Organ,
  b: PlantBuild,
  wilt = 0,
  ctx?: RenderContext,
): Whole {
  if (organ === "root") {
    return rootTipSection(b);
  }
  const unmeasured = UNCUT[b.form]?.[organ];
  if (unmeasured !== undefined) {
    throw new RenderError(unmeasured, "section");
  }
  if (organ === "spores") {
    return b.form === "moss" ? capsuleSection(b) : sorusSection(b);
  }
  if (organ === "leaf" && b.form === "moss") {
    return lamellaeSection(b);
  }
  if (organ === "stem" && b.form === "cactus") {
    return cactusStemSection(b, wilt, ctx);
  }
  if (b.form === "grass") {
    switch (organ) {
      case "leaf":
        return grassLeafSection(b);
      case "stem":
        return grassStemSection(b);
      case "seed":
        return grainSection(b);
      default:
        break;
    }
  }
  return drawSection(organ, b);
}

function inked(els: readonly Element[], c: string): Element[] {
  return els.map((e): Element => {
    if (e.kind === "group") {
      return { ...e, children: inked(e.children, c) };
    }
    if (
      e.kind === "path" &&
      e.fill !== null &&
      e.fill !== undefined &&
      e.opacity === undefined &&
      e.key !== undefined
    ) {
      return { ...e, stroke: c, width: 0, pen: INTERIOR };
    }
    return e;
  });
}

function render(p: Props, ctx: RenderContext | undefined): Element[] {
  const b = buildOf(p);
  const st = stateOf(p, b);
  const { els } = wholeOf(p, b, st, ctx);
  const outline = p.outline === undefined ? undefined : named(p.outline, {});
  const all =
    outline === undefined
      ? els
      : [
          silhouette(
            els.filter((e) => e.kind !== "path" || e.fill !== null),
            outline,
          ),
          ...inked(els, outline),
        ];
  return [group({ key: "plant", trueColor: true, scaleWidth: true }, all)];
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

export function boxOf(
  pts: readonly Vec[],
  pad = 0.05,
): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

/** The box of the plant grown, wilted or not, in fruit, swaying either way: it holds still whatever the plant does. */
function bounds(p: Props): readonly [number, number, number, number] {
  const b = buildOf(p);
  const key = JSON.stringify({
    b,
    organ: p.organ,
    section: p.section,
    roots: p.roots,
    wind: p.wind,
    grow:
      p.organ === "seed" || p.organ === "spores" ? p.grow !== undefined : null,
  });
  let box = BOUNDS.get(key);
  if (box === undefined) {
    if (p.organ !== undefined) {
      box = p.section
        ? boxOf(sectionOf(p.organ, b).pts, 0.05)
        : organBounds(p.organ, b, p.grow !== undefined);
    } else if (b.form === "tree") {
      box = treeBounds(b, p.roots ?? false, p.wind);
    } else if (b.form !== "herb") {
      const pts: Vec[] = [];
      for (const wilt of [0, 1]) {
        for (const bend of [-1, 0, 1]) {
          for (const grow of bend === 0 ? [5, 6] : [5]) {
            const st: PlantState = {
              grow,
              open: 1,
              wilt,
              bend: bend * p.wind,
              day: 0,
              year: 0,
              light: null,
            };
            pts.push(...formOf(b, st, p.roots ?? false, undefined).pts);
          }
        }
      }
      box = boxOf(pts);
    } else {
      const pts: Vec[] = [];
      // A head rises tallest as it opens, before it nods; a young one
      // that follows the sun, tallest leaning west at dusk.
      const days = b.flower.tracks ? [0, 0.25] : [0];
      for (const wilt of [0, 1]) {
        for (const bend of [-1, 0, 1]) {
          for (const grow of bend === 0 ? [4.5, 4.75, 5, 6] : [5]) {
            for (const day of grow < 5 ? days : [0]) {
              const st: PlantState = {
                grow,
                open: 1,
                wilt,
                bend: bend * p.wind,
                day,
                year: 0,
                light: null,
              };
              pts.push(...drawHerb(b, st, p.roots ?? false, undefined).pts);
            }
          }
        }
      }
      box = boxOf(pts);
    }
    if (BOUNDS.size > 64) {
      BOUNDS.clear();
    }
    BOUNDS.set(key, box);
  }
  return box;
}

function anchorsOf(
  p: Props,
  ctx: RenderContext | undefined,
): Record<string, Vec> {
  const b = buildOf(p);
  return { ...wholeOf(p, b, stateOf(p, b), ctx).anchors };
}

/** A node's props resolved, for tests and measures. */
export function plantBuild(given: Record<string, unknown>): PlantBuild {
  return buildOf(props.parse(given));
}

export function plantState(given: Record<string, unknown>): PlantState {
  const p = props.parse(given);
  return stateOf(p, buildOf(p));
}

export const Plant = component({
  describe:
    "A plant, built from its growth form and the organs every plant shares: root, stem, leaf, flower, fruit and seed. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: herb (a soft stem, its leaves along it or from its base, its flowers at its top or in the axils of its leaves), tree (a trunk, its limbs and a crown of leaf masses), grass (a jointed stem, leaves in two ranks of sheath and strap blade, spikelets in a tassel and an ear, brace roots), fern (a crown of fronds from a rhizome, sori under them), moss (a carpet of leafy shoots, sporophytes with capsules on setae) or cactus (a ribbed column of water storage, spines in areoles, arms, flowers and fruit at the tips). size: its height in centimeters. stem: width, color, hairs, nodes, climbs; a cactus's ribs, ribDepth, areoles (cm apart), spines, spine (cm), spineColor, arms, armsAt. leaf: kind (simple or compound), length, width, widest (along it, 0 to 1), base (cuneate, rounded, cordate, auriculate, sheathing), apex (acute, acuminate, obtuse, rounded), margin (entire, serrate, lobed, wavy), teeth, lobes, sinus, venation (pinnate, triple, parallel), veins, petiole, arrangement (alternate, spiral, opposite, basal), leaflets (pairs), leaflet, tendrils, stipules, color, under, autumn. flower: type (cup, head, pea, catkin, spikelet), parts, length, color, inner, blotch, stamens, ovary, stigma, locules, ovules, closes (shuts at night), where (terminal, axillary), count, disc and florets (of a head), discColor, tracks (a young head follows the sun). fruit: type (capsule, achenes, pod, acorn, ear, berry), length, width, color, seeds, cup, stalk, rows (an ear's), husk, inner. seed: length, width, color, germination (epigeal, hypogeal, bulb), cotyledons (1 or 2), endosperm (true where it stores its food there), hilum, hull (the wall of an achene or acorn, micrometers), testa (the seed coat, micrometers), aleurone (a grain's, micrometers), embryo (its share of the grain). root: type (taproot, fibrous, bulb), depth, spread, bulb, nodules, brace (a grass's whorls of brace roots), anatomy (a root tip: diameter mm, cap µm, meristem, elongation and hairs mm from the tip, hairLength, cortex layers). frond (a fern's): length, stipe (its share), width, pinnae (pairs), segments, count, color, under, scales. spores (a fern's or a moss's): size (µm), color, sorus (mm), sori, indusium (reniform, none), sporangium (µm), annulus, count, prothallus (mm), seta, capsule, capsuleWidth, capsuleColor, calyptra, teeth. trunk: width, clear (to the first limb), furrowed, color. crown: width, shape (spreading, oval, round), limbs, tortuous (0 to 1). deciduous: true drops the leaves of a tree in winter. roots: true cuts the soil away to show them. Counts that rest on whole numbers: grow (0 seed, 1 the root out, 2 the shoot up, 3 its first leaves, 4 leafy, 5 in flower, 6 in fruit; a tree from seedling to grown; while the plant is too small to see whole, a lens shows its seed and seedling up close), open (of a flower, 0 to 1; a catkin has nothing to open and refuses it), days (a day a count, midday on whole numbers; a flower that closes shuts each night), sway (a gust a count; wind, 0 to 1, how hard; a cactus refuses it), light (-1 left, 0 above, 1 right: a herb's or a grass's leaves turn to face it and its top bends to it), year (a year of a tree a count from midsummer; or season: summer, autumn, winter, spring), wilt (0 to 1). mood: day, night (its flowers closed) or wilted. organ: leaf, flower, fruit or seed, drawn alone up close; grow 0 to 3 on a seed germinates it; spores on a fern or a moss, the sori or the capsules, grow 0 to 3 a spore growing; root, with section, a root tip cut along. section: true with organ cuts it, magnified: leaf (cuticle, upper epidermis, palisade, spongy mesophyll and its air spaces, chloroplasts, a vein with its xylem, phloem and bundle sheath, stomata and their guard cells, lower epidermis), stem (of a herb: epidermis, collenchyma, cortex, the ring of vascular bundles with xylem, cambium, phloem and fibers, pith or its hollow; of a tree, a young trunk, its rings at their measured width, twenty at most: bark, cambium, sapwood, heartwood, the yearly rings, rays, pores), flower (cut down its middle: tepals, stamens, ovary, locules, ovules, stigma; the receptacle of a head, its florets with their ovaries, anthers and chaff; the standard, wings, keel, calyx, the staminal tube of nine stamens with the free tenth, ovary, ovules, style and stigma), seed (seed coat, cotyledons or endosperm and embryo, the axis of the embryo, radicle and plumule, hilum, the pericarp of an achene or acorn). A section refuses an organ its species has no measures for. Anchors: base, stem, top, leaf, flower, roots; on a tree, trunk and crown; up close: blade, midrib, rachis, tip, disc, ray, tepal, pistil, standard, keel, pod, capsule, achene, seeds, radicle, shoot, cotyledons, firstLeaves; cut: each part named above. Keyed parts: stem, leaves (leavesNear in front of the stem), blade, petiole, veins, rachis, leaflets, tendrils, stipules, cane, flower or flowers, outerTepal, innerTepal, blotch, filament, anther, ovary, stigma, head, rays, discFlorets, openFlorets, bracts, standard, wings, keel, calyx, pedicel, fruit, pod, capsule, seeds, cotyledons, seed, radicle, roots, nodules, bulb, tunic, basalPlate, soil, ground; on a tree, trunk, limbs, crown, falling; up close: midrib, catkins, femaleFlower, acorns, nut, cup, achene, openPod, hypocotyl, epicotyl, firstLeaves, hilum; cut, under section: each part named above.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  render: (p: Props, ctx) => render(p, ctx),
  anchors: (p: Props, ctx) => anchorsOf(p, ctx),
  bounds: (p: Props) => bounds(p),
});
