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
import { group, mix, named, path } from "./draw.ts";
import { RenderError, placement } from "./flatten.ts";
import type { Matrix, Vec } from "./geometry.ts";
import { IDENTITY, apply, multiply } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { keptPart } from "./memo.ts";
import * as P from "./path.ts";
import { LEGIBLE, drawInset, insetShown, small } from "./plant-inset.ts";
import { drawOrgan, organBounds } from "./plant-close.ts";
import { drawShrub, shrubWay } from "./plant-shrub.ts";
import { hollowCulmSection } from "./plant-cereal.ts";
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
import {
  DEG,
  HEIGHT,
  about,
  facing,
  nearOf,
  pageOf,
  turned,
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
import { drawTrapLeaf, trapPose, trapSection } from "./plant-trap.ts";
import { needleSection } from "./plant-conifer.ts";
import {
  drawAquatic,
  floatingLeafSection,
  petioleSection,
} from "./plant-aquatic.ts";
import {
  drawFloating,
  floatingCut,
  floatingPoints,
  floats,
} from "./plant-floating.ts";
import { drawRosette } from "./plant-rosette.ts";
import { drawEpiphyte } from "./plant-epiphyte.ts";
import { drawVine } from "./plant-vine.ts";
import { pitcherWallSection } from "./plant-vine-close.ts";
import { aerialRootSection } from "./plant-epiphyte-close.ts";
import { drawKelp } from "./plant-kelp.ts";
import { kelpCut } from "./plant-kelp-close.ts";
import { drawPseudostem } from "./plant-pseudostem.ts";
import { pseudostemCut } from "./plant-pseudostem-close.ts";
import { rosetteLeafSection } from "./plant-rosette-close.ts";
import { drawTree, treeBounds, treeWay } from "./plant-tree.ts";
import { drawAccessoryCut, drawBerryCut, drawPomeCut } from "./plant-fruit.ts";
import { drawRotate, drawRoundBerry, drawTruss } from "./plant-rotate.ts";
import { drawScapose, scaposePoints } from "./plant-scapose.ts";
import { drawTubers } from "./plant-tuber.ts";
import type {
  Organ,
  PlantBuild,
  PlantForm,
  PlantState,
  Shortage,
} from "./plant-types.ts";
import { ORGANS, PLANT_FORMS } from "./plant-types.ts";
import type { Way } from "./plant-water.ts";
import { climbOf, drawWater, waterBox } from "./plant-water.ts";
import { drawCucurbitSmall } from "./plant-cucurbit.ts";
import { suggest } from "./suggest.ts";
import type { V3 } from "./tube.ts";
import { add3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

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
  stomata: z.enum(["lower", "both", "upper"]).optional(),
  lowerDensity: z.number().min(0).max(1500).optional(),
  upperDensity: z.number().min(0).max(1500).optional(),
  hairs: z.boolean().optional(),
  kranz: z.boolean().optional(),
  veinSpacing: z.number().min(20).max(5000).optional(),
  mesophyll: z.number().int().min(1).max(20).optional(),
  mestome: z.boolean().optional(),
  bulliform: z.boolean().optional(),
  lamellae: z.number().int().min(0).max(120).optional(),
  lamellaCells: z.number().int().min(1).max(20).optional(),
  notched: z.boolean().optional(),
  hypodermis: z.number().min(0).max(200).optional(),
  resin: z.number().int().min(0).max(30).optional(),
  rows: z.number().int().min(0).max(30).optional(),
  chambers: z.number().int().min(1).max(60).optional(),
  raphides: z.boolean().optional(),
  chlorenchyma: z.number().min(0.05).max(20).optional(),
  rindCell: z.number().min(5).max(1000).optional(),
  rindCellWidth: z.number().min(5).max(1000).optional(),
  storageCell: z.number().min(10).max(3000).optional(),
  latex: color.optional(),
  acidDusk: z.number().min(0).max(1000).optional(),
  acidDawn: z.number().min(0).max(1000).optional(),
  upperHypodermis: z.number().int().min(0).max(6).optional(),
  lowerHypodermis: z.number().int().min(0).max(6).optional(),
});

const leafSchema = z.object({
  kind: z
    .enum(["simple", "compound", "trap", "needle", "frond", "pitcher"])
    .optional(),
  length: cm.optional(),
  width: cm.optional(),
  widest: z.number().min(0.08).max(0.92).optional(),
  base: z
    .enum(["cuneate", "rounded", "cordate", "auriculate", "sheathing"])
    .optional(),
  apex: z.enum(["acute", "acuminate", "obtuse", "rounded"]).optional(),
  margin: z
    .enum(["entire", "serrate", "lobed", "wavy", "runcinate", "palmate"])
    .optional(),
  teeth: z.number().int().min(0).max(80).optional(),
  toothDepth: z.number().min(0).max(0.6).optional(),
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
  terminal: z.boolean().optional(),
  between: z.boolean().optional(),
  color: color.optional(),
  under: color.optional(),
  autumn: color.optional(),
  rise: z.number().min(0).max(90).optional(),
  wing: cm.optional(),
  inner: color.optional(),
  cilia: cm.optional(),
  triggers: z.number().int().min(0).max(8).optional(),
  hair: cm.optional(),
  fascicle: z.number().int().min(1).max(8).optional(),
  sheath: cm.optional(),
  canals: z.number().int().min(0).max(12).optional(),
  colony: z.number().int().min(1).max(8).optional(),
  count: z.number().int().min(3).max(60).optional(),
  thickness: cm.optional(),
  dry: cm.optional(),
  channel: z.number().min(0).max(0.5).optional(),
  tooth: cm.optional(),
  toothSpacing: z.number().min(0.1).max(100).optional(),
  toothColor: color.optional(),
  spots: z.number().int().min(0).max(60).optional(),
  spotColor: color.optional(),
  bloom: z.number().min(0).max(1).optional(),
  bloomColor: color.optional(),
  tears: z.number().int().min(0).max(60).optional(),
  climbing: cm.optional(),
  climbingWidth: cm.optional(),
  anatomy: leafAnatomy.optional(),
});

const stemSchema = z.object({
  width: cm.optional(),
  color: color.optional(),
  hairs: z.boolean().optional(),
  nodes: z.number().int().min(1).max(40).optional(),
  climbs: z.boolean().optional(),
  bush: z.boolean().optional(),
  ribs: z.number().int().min(0).max(40).optional(),
  ribDepth: cm.optional(),
  areoles: cm.optional(),
  spines: z.number().int().min(0).max(40).optional(),
  spine: cm.optional(),
  spineColor: color.optional(),
  arms: z.number().int().min(0).max(12).optional(),
  armsAt: z.number().min(0.1).max(0.9).optional(),
  prickles: z.number().min(0).max(100).optional(),
  prickle: cm.optional(),
  hooked: z.boolean().optional(),
  prickleColor: color.optional(),
  tillers: z.number().int().min(0).max(30).optional(),
  offsets: z.number().int().min(0).max(8).optional(),
  offset: cm.optional(),
  height: cm.optional(),
  corm: cm.optional(),
  sheaths: z.number().int().min(3).max(40).optional(),
  suckers: z.number().int().min(0).max(8).optional(),
  sucker: cm.optional(),
  blotches: z.number().int().min(0).max(80).optional(),
  blotchColor: color.optional(),
  length: cm.optional(),
  runner: cm.optional(),
  anatomy: z
    .object({
      bundles: z.enum(["ring", "scattered"]).optional(),
      count: z.number().int().min(3).max(1000).optional(),
      diameter: z.number().min(0.2).max(1000).optional(),
      pith: z.number().min(0).max(0.95).optional(),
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
  type: z
    .enum([
      "cup",
      "head",
      "pea",
      "catkin",
      "spikelet",
      "cone",
      "urn",
      "spathe",
      "tube",
      "bracted",
      "orchid",
      "apetalous",
      "rotate",
      "ligulate",
      "cucurbit",
    ])
    .optional(),
  spread: z.number().min(0).max(90).optional(),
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
  ovules: z.number().int().min(1).max(400).optional(),
  pistilColor: color.optional(),
  stigmaColor: color.optional(),
  sepals: z.number().int().min(0).max(8).optional(),
  sepalColor: color.optional(),
  closes: z.boolean().optional(),
  where: z.enum(["terminal", "axillary"]).optional(),
  count: z.number().int().min(1).max(100).optional(),
  pedicel: cm.optional(),
  disc: cm.optional(),
  florets: z.number().int().min(0).max(4000).optional(),
  discColor: color.optional(),
  bractColor: color.optional(),
  wingColor: color.optional(),
  keelColor: color.optional(),
  tracks: z.boolean().optional(),
  male: cm.optional(),
  maleColor: color.optional(),
  inflorescence: z.enum(["tassel", "spike", "panicle"]).optional(),
  spikelets: z.number().int().min(1).max(400).optional(),
  awn: cm.optional(),
  scape: cm.optional(),
  raceme: cm.optional(),
  maleLength: cm.optional(),
  bud: cm.optional(),
  budWidth: cm.optional(),
  peduncle: cm.optional(),
  rachis: cm.optional(),
  bractInnerColor: color.optional(),
  sepal: cm.optional(),
  sepalWidth: cm.optional(),
  lateral: cm.optional(),
  lateralWidth: cm.optional(),
  lip: cm.optional(),
  lipWidth: cm.optional(),
  cirri: cm.optional(),
  callus: cm.optional(),
  column: cm.optional(),
  pollinia: z.number().int().min(1).max(8).optional(),
  pollinium: cm.optional(),
  spike: cm.optional(),
  branches: z.number().int().min(1).max(6).optional(),
  lipColor: color.optional(),
  callusColor: color.optional(),
  streakColor: color.optional(),
  columnColor: color.optional(),
  androphore: cm.optional(),
  antherHead: cm.optional(),
  antherHeadWidth: cm.optional(),
  fused: z.number().min(0).max(0.95).optional(),
  bracts: z.number().int().min(5).max(24).optional(),
  bract: cm.optional(),
  truss: z.number().int().min(0).max(12).optional(),
});

const fruitSchema = z.object({
  type: z
    .enum([
      "capsule",
      "achenes",
      "pod",
      "acorn",
      "ear",
      "berry",
      "cone",
      "hip",
      "grain",
      "utricle",
      "pome",
      "accessory",
    ])
    .optional(),
  length: cm.optional(),
  width: cm.optional(),
  color: color.optional(),
  seeds: z.number().int().min(0).max(4000).optional(),
  cup: z.number().min(0).max(1).optional(),
  cupColor: color.optional(),
  stalk: cm.optional(),
  count: z.number().int().min(1).max(10).optional(),
  rows: z.number().int().min(0).max(40).optional(),
  husk: color.optional(),
  inner: color.optional(),
  scales: z.number().int().min(0).max(200).optional(),
  unripe: color.optional(),
  calyx: z.boolean().optional(),
  hands: z.number().int().min(1).max(30).optional(),
  fingers: z.number().int().min(1).max(40).optional(),
  peel: cm.optional(),
  locules: z.number().int().min(1).max(8).optional(),
  pappus: cm.optional(),
  beak: cm.optional(),
});

const seedSchema = z.object({
  length: cm.optional(),
  width: cm.optional(),
  color: color.optional(),
  stripeColor: color.optional(),
  germination: z.enum(["epigeal", "hypogeal", "bulb"]).optional(),
  cotyledons: z.number().int().min(1).max(12).optional(),
  endosperm: z.boolean().optional(),
  inner: color.optional(),
  hull: z.number().min(0).max(5000).optional(),
  testa: z.number().min(0).max(2000).optional(),
  hilum: cm.optional(),
  aleurone: z.number().min(0).max(500).optional(),
  embryo: z.number().min(0.05).max(0.9).optional(),
  wing: cm.optional(),
  wingColor: color.optional(),
  crease: z.boolean().optional(),
  hulled: z.boolean().optional(),
  ribs: z.number().int().min(0).max(30).optional(),
  operculum: z.boolean().optional(),
  coiled: z.boolean().optional(),
});

const rootSchema = z.object({
  type: z
    .enum(["taproot", "fibrous", "bulb", "rhizome", "free", "aerial", "tuber"])
    .optional(),
  depth: cm.optional(),
  spread: cm.optional(),
  color: color.optional(),
  bulb: cm.optional(),
  tunic: color.optional(),
  nodules: z.boolean().optional(),
  brace: z.number().int().min(0).max(6).optional(),
  water: cm.optional(),
  count: z.number().int().min(1).max(30).optional(),
  tip: cm.optional(),
  tipColor: color.optional(),
  tubers: z.number().int().min(1).max(20).optional(),
  tuber: cm.optional(),
  tuberWidth: cm.optional(),
  tuberColor: color.optional(),
  eyes: z.number().int().min(1).max(24).optional(),
  stolon: cm.optional(),
  anatomy: z
    .object({
      diameter: z.number().min(0.05).max(20).optional(),
      cap: z.number().min(20).max(3000).optional(),
      meristem: z.number().min(0.1).max(10).optional(),
      elongation: z.number().min(0.2).max(40).optional(),
      hairs: z.number().min(0.2).max(80).optional(),
      hairLength: z.number().min(0).max(10).optional(),
      cortex: z.number().int().min(1).max(20).optional(),
      velamen: z.number().min(5).max(2000).optional(),
      velamenLayers: z.number().int().min(1).max(20).optional(),
      exodermis: z.number().min(5).max(300).optional(),
      stele: z.number().min(0.1).max(0.8).optional(),
      arches: z.number().int().min(3).max(40).optional(),
      flat: z.number().min(0.3).max(1).optional(),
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

const thallusSchema = z.object({
  holdfast: cm.optional(),
  holdfastHeight: cm.optional(),
  haptera: cm.optional(),
  primary: cm.optional(),
  dichotomies: z.number().int().min(0).max(6).optional(),
  fronds: z.number().int().min(1).max(40).optional(),
  stipe: cm.optional(),
  canopy: cm.optional(),
  blade: cm.optional(),
  bladeWidth: cm.optional(),
  tooth: cm.optional(),
  spacing: z.number().min(1).max(500).optional(),
  bladder: z.enum(["each", "terminal"]).optional(),
  blades: z.number().int().min(1).max(200).optional(),
  clusters: z.number().int().min(1).max(8).optional(),
  hollow: z.number().min(0).max(0.9).optional(),
  apophysis: cm.optional(),
  surface: z.enum(["corrugated", "smooth"]).optional(),
  ruffle: z.number().min(1).max(2).optional(),
  sorus: cm.optional(),
  bladderLength: cm.optional(),
  bladderWidth: cm.optional(),
  apex: cm.optional(),
  laterals: z.number().int().min(0).max(30).optional(),
  sporophylls: z.number().int().min(0).max(40).optional(),
  sporophyll: cm.optional(),
  sporophyllWidth: cm.optional(),
  color: color.optional(),
  shade: color.optional(),
  stipeColor: color.optional(),
  holdfastColor: color.optional(),
  soriColor: color.optional(),
  zoospore: z.number().min(1).max(100).optional(),
  anatomy: z
    .object({
      meristoderm: z.number().min(0.005).max(0.2).optional(),
      medulla: z.number().min(0.05).max(0.7).optional(),
      wall: z.number().min(0.05).max(0.95).optional(),
    })
    .optional(),
});

const trunkSchema = z.object({
  width: cm.optional(),
  clear: cm.optional(),
  color: color.optional(),
  upper: color.optional(),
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
  shape: z
    .enum(["spreading", "oval", "round", "flat", "arching", "upright"])
    .optional(),
  limbs: z.number().int().min(2).max(24).optional(),
  tortuous: z.number().min(0).max(1).optional(),
  seed: z.number().int().min(0).max(9999).optional(),
});

const pitcherSchema = z.object({
  lower: cm.optional(),
  lowerWidth: cm.optional(),
  tendril: cm.optional(),
  upper: cm.optional(),
  upperWidth: cm.optional(),
  upperTendril: cm.optional(),
  coil: cm.optional(),
  wing: cm.optional(),
  fringe: cm.optional(),
  fringeSpacing: cm.optional(),
  peristome: cm.optional(),
  ribs: z.number().min(0.01).max(1).optional(),
  teeth: cm.optional(),
  column: cm.optional(),
  upperColumn: cm.optional(),
  lid: cm.optional(),
  lidWidth: cm.optional(),
  lidGlands: cm.optional(),
  spur: cm.optional(),
  waxy: z.number().min(0).max(0.9).optional(),
  fluid: z.number().min(0).max(0.9).optional(),
  color: color.optional(),
  blotchColor: color.optional(),
  peristomeColor: color.optional(),
  innerColor: color.optional(),
  upperColor: color.optional(),
  upperPeristomeColor: color.optional(),
  stripeColor: color.optional(),
  fluidColor: color.optional(),
  anatomy: z
    .object({
      wall: z.number().min(50).max(5000).optional(),
      waxyWall: z.number().min(50).max(5000).optional(),
      outerCuticle: z.number().min(0).max(0.2).optional(),
      outerEpidermis: z.number().min(0).max(0.2).optional(),
      innerEpidermis: z.number().min(0).max(0.2).optional(),
      innerCuticle: z.number().min(0).max(0.2).optional(),
      gland: z.number().min(10).max(1000).optional(),
      glandDepth: z.number().min(5).max(500).optional(),
      density: z.number().min(0.5).max(200).optional(),
      head: z.number().min(2).max(100).optional(),
      second: z.number().min(2).max(100).optional(),
      third: z.number().min(2).max(100).optional(),
      lunate: z.number().min(5).max(200).optional(),
      wax: z.number().min(0.5).max(50).optional(),
    })
    .optional(),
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
  thallus: thallusSchema.prefault({}),
  pitcher: pitcherSchema.prefault({}),
  deciduous: z.boolean().optional(),
  sex: z.enum(["male", "female"]).optional(),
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
  catch: z.number().optional(),
  scatter: z.number().optional(),
  runner: z.number().optional(),
  pollen: z.number().optional(),
  scent: z.number().optional(),
  prune: z.number().optional(),
  nitrogenShort: z.number().optional(),
  ironShort: z.number().optional(),
  waterlogged: z.number().optional(),
  water: z.number().optional(),
  stomata: z.number().min(0).max(1).optional(),
});

type Props = z.infer<typeof props>;

// ----- Defaults ---------------------------------------------------------------------------

const GREEN = "#4f8a3a";

/**
 * A kelp's thallus with no species: its measures are the giant kelp's
 * (rigs/specs/giant_kelp.json, where each is cited and the judged ones
 * said so). Every plant's build carries one, which only a kelp draws.
 */
const THALLUS: PlantBuild["thallus"] = {
  holdfast: 60,
  holdfastHeight: 40,
  haptera: 0.7,
  primary: 13,
  dichotomies: 4,
  fronds: 16,
  stipe: 0.7,
  canopy: 700,
  blade: 60,
  bladeWidth: 10,
  tooth: 0.4,
  spacing: 15,
  bladder: "each",
  blades: 0,
  clusters: 1,
  hollow: 0,
  apophysis: 0,
  surface: "corrugated",
  ruffle: 1,
  sorus: 0,
  bladderLength: 5,
  bladderWidth: 1.6,
  apex: 40,
  laterals: 10,
  sporophylls: 8,
  sporophyll: 45,
  sporophyllWidth: 4,
  color: "#7a6a32",
  shade: "#4b423c",
  stipeColor: "#bfa361",
  holdfastColor: "#3e3222",
  soriColor: "#5a4526",
  zoospore: 7,
};

/**
 * A pitcher plant's pitchers with no species: their measures are Raffles'
 * pitcher plant's (rigs/specs/raffles_pitcher_plant.json, where each is
 * cited and the judged ones said so). Every plant's build carries them,
 * which only a vine draws.
 */
const PITCHER: PlantBuild["pitcher"] = {
  lower: 14,
  lowerWidth: 7,
  tendril: 15,
  upper: 15,
  upperWidth: 5,
  upperTendril: 25,
  coil: 2,
  wing: 2,
  fringe: 0.75,
  fringeSpacing: 0.25,
  peristome: 0.6,
  ribs: 0.085,
  teeth: 0.2,
  column: 4,
  upperColumn: 2,
  lid: 6.8,
  lidWidth: 5.4,
  lidGlands: 0.04,
  spur: 1.9,
  waxy: 0.33,
  fluid: 0.48,
  color: "#a3ad5b",
  blotchColor: "#5e2c27",
  peristomeColor: "#a9ae51",
  innerColor: "#a4ad56",
  upperColor: "#b7c27c",
  upperPeristomeColor: "#d6c45a",
  stripeColor: "#a33a2f",
  fluidColor: "#dcd9b0",
  anatomy: {
    wall: 630,
    waxyWall: 440,
    outerCuticle: 0.005,
    outerEpidermis: 0.028,
    innerEpidermis: 0.033,
    innerCuticle: 0.013,
    gland: 160,
    glandDepth: 63,
    density: 13.9,
    head: 19.1,
    second: 13,
    third: 9,
    lunate: 40,
    wax: 5,
  },
};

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
    bush: false,
    ribs: 0,
    ribDepth: 0,
    areoles: 0,
    spines: 0,
    spine: 0,
    spineColor: "#e6dcc2",
    arms: 0,
    armsAt: 0.5,
    prickles: 0,
    prickle: 0,
    hooked: false,
    prickleColor: "#a8543a",
    tillers: 0,
    offsets: 0,
    offset: 0,
    height: 0,
    corm: 0,
    sheaths: 0,
    suckers: 0,
    sucker: 0,
    blotches: 0,
    blotchColor: "#4a3426",
    length: 0,
    runner: 0,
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
    terminal: false,
    toothDepth: 0,
    between: false,
    color: GREEN,
    under: "#7fa866",
    autumn: "#c8862e",
    rise: 66,
    wing: 0,
    inner: "#b8322a",
    cilia: 0,
    triggers: 0,
    hair: 0,
    fascicle: 0,
    sheath: 0,
    canals: 0,
    colony: 1,
    count: 0,
    thickness: 0,
    dry: 0,
    channel: 0,
    tooth: 0,
    toothSpacing: 1,
    toothColor: "#ede6cf",
    spots: 0,
    spotColor: "#e4eadf",
    bloom: 0,
    bloomColor: "#d6ddd2",
    tears: 0,
    climbing: 0,
    climbingWidth: 0,
  },
  flower: {
    type: "cup",
    spread: 0,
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
    male: 0,
    maleColor: "#e0c25a",
    inflorescence: "tassel",
    spikelets: 0,
    awn: 0,
    scape: 0,
    raceme: 0,
    maleLength: 0,
    bud: 0,
    budWidth: 0,
    peduncle: 0,
    rachis: 0,
    bractInnerColor: "#952c3d",
    sepal: 0,
    sepalWidth: 0,
    lateral: 0,
    lateralWidth: 0,
    lip: 0,
    lipWidth: 0,
    cirri: 0,
    callus: 0,
    column: 0,
    pollinia: 2,
    pollinium: 0,
    spike: 0,
    branches: 1,
    lipColor: "#e4e1a3",
    callusColor: "#d6b556",
    streakColor: "#91505d",
    columnColor: "#f1efe6",
    androphore: 0,
    antherHead: 0,
    antherHeadWidth: 0,
    fused: 0,
    bracts: 0,
    bract: 0,
    truss: 0,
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
    scales: 0,
    unripe: "#6f8a3a",
    calyx: false,
    hands: 0,
    fingers: 0,
    peel: 0,
    locules: 0,
    pappus: 0,
    beak: 0,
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
    wing: 0,
    wingColor: "#c9a878",
    crease: false,
    hulled: false,
    ribs: 0,
    operculum: false,
    coiled: false,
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
    water: 0,
    count: 1,
    tip: 0,
    tipColor: "#7ea556",
    tubers: 8,
    tuber: 8,
    tuberWidth: 6,
    tuberColor: "#c9a063",
    eyes: 12,
    stolon: 14,
  },
  trunk: { width: 0, clear: 0, color: "#6f5a48", upper: "", furrowed: false },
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
  thallus: THALLUS,
  pitcher: PITCHER,
  deciduous: false,
  sex: "female",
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
  trunk: { width: 50, clear: 300, color: "#6f5a48", upper: "", furrowed: true },
  crown: { width: 1300, shape: "round", limbs: 4, tortuous: 0.35, seed: 7 },
  deciduous: true,
};

/**
 * A shrub with no species: a deciduous shrub of a few canes from its
 * crown, rounded, its simple leaves along their side shoots, cup
 * flowers at their tips and berries after.
 */
const SHRUB: PlantBuild = {
  ...HERB,
  form: "shrub",
  size: 150,
  stem: { ...HERB.stem, width: 1.5, color: "#7a6a52", nodes: 1 },
  leaf: { ...HERB.leaf, length: 6, width: 3, petiole: 0.6, autumn: "#c8862e" },
  flower: {
    ...HERB.flower,
    spread: 70,
    parts: 5,
    length: 1.5,
    width: 1.2,
    count: 3,
    color: "#f4eef0",
  },
  fruit: {
    ...HERB.fruit,
    type: "berry",
    length: 1,
    width: 1,
    color: "#3a3f6a",
  },
  root: { ...HERB.root, type: "fibrous", depth: 50, spread: 120 },
  crown: { width: 150, shape: "round", limbs: 6, tortuous: 0.3, seed: 7 },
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
    // A maize blade's margins ripple.
    margin: "wavy",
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

/**
 * An aquatic with no species: a water lily's kind, its leaves floating
 * on long stalks from a rhizome in the mud, its flowers on the water.
 * Its size is the depth of the water it grows up through.
 */
const AQUATIC: PlantBuild = {
  ...HERB,
  form: "aquatic",
  size: 100,
  stem: { ...HERB.stem, width: 3, color: "#6a5a3a", nodes: 6 },
  leaf: {
    ...HERB.leaf,
    length: 20,
    width: 18,
    widest: 0.5,
    base: "cordate",
    apex: "rounded",
    margin: "entire",
    teeth: 0,
    sinus: 0,
    ears: 0.08,
    venation: "pinnate",
    veins: 12,
    petiole: 0,
    wing: 0.8,
    canals: 4,
    arrangement: "basal",
    color: "#4f8a3a",
    under: "#8a4a4a",
  },
  flower: {
    ...HERB.flower,
    type: "cup",
    parts: 20,
    length: 6,
    width: 2,
    color: "#f4f1ea",
    inner: "#f4f1ea",
    blotch: "#f4f1ea",
    stamens: 60,
    antherColor: "#e8c84a",
    sepals: 4,
    sepalColor: "#4f7a3a",
    closes: true,
    spread: 80,
  },
  fruit: {
    ...HERB.fruit,
    type: "berry",
    length: 3,
    width: 3,
    color: "#5a7a3a",
  },
  root: {
    ...HERB.root,
    type: "rhizome",
    depth: 20,
    spread: 60,
    color: "#d8cfb8",
  },
};

/**
 * A floating aquatic with no species: a duckweed's kind, a colony of
 * fronds on the water, each with one root hanging free under it. Its
 * size is its height from the frond to its root's tip. Its measures are
 * the common duckweed's (rigs/specs/common_duckweed.json, where each is
 * cited); its flower's are judged, none being measured, to sit in its
 * pouch under a millimeter.
 */
const FLOATING: PlantBuild = {
  ...AQUATIC,
  size: 4,
  leaf: {
    ...HERB.leaf,
    kind: "frond",
    length: 0.3,
    width: 0.2,
    widest: 0.55,
    base: "rounded",
    apex: "rounded",
    margin: "entire",
    teeth: 0,
    veins: 3,
    petiole: 0,
    arrangement: "basal",
    color: "#4f9a2e",
    under: "#8db86a",
    colony: 4,
  },
  flower: {
    ...HERB.flower,
    type: "spathe",
    parts: 3,
    length: 0.07,
    width: 0.045,
    color: "#e4ecd6",
    stamens: 2,
    filament: 0.085,
    anther: 0.02,
    antherColor: "#e6c84a",
    ovary: 0.025,
    ovaryWidth: 0.02,
    style: 0.04,
    stigma: 0.01,
    locules: 1,
    ovules: 1,
    pistilColor: "#a8c07a",
    stigmaColor: "#eef0dc",
    sepals: 0,
    closes: false,
    count: 1,
  },
  fruit: {
    ...HERB.fruit,
    type: "utricle",
    length: 0.09,
    width: 0.065,
    color: "#d8dfbf",
    seeds: 1,
  },
  seed: {
    ...HERB.seed,
    length: 0.07,
    width: 0.045,
    color: "#b89a62",
    stripeColor: "#b89a62",
    ribs: 12,
    operculum: true,
  },
  root: {
    ...HERB.root,
    type: "free",
    depth: 4,
    spread: 0,
    color: "#e9ebdd",
  },
};

/**
 * A rosette with no species: a succulent's fleshy leaves in a rosette
 * at the ground, stemless, its offsets round it, a raceme of tubular
 * flowers on a stalk from its middle. Its measures are the aloe's
 * (rigs/specs/aloe_vera.json, where each is cited and the judged ones
 * said so).
 */
const ROSETTE: PlantBuild = {
  ...HERB,
  form: "rosette",
  size: 50,
  stem: {
    ...HERB.stem,
    width: 2,
    color: "#8a9f86",
    nodes: 1,
    offsets: 3,
    offset: 18,
  },
  leaf: {
    ...HERB.leaf,
    length: 45,
    width: 7,
    base: "sheathing",
    apex: "acute",
    margin: "serrate",
    teeth: 0,
    venation: "parallel",
    veins: 0,
    petiole: 0,
    arrangement: "basal",
    color: "#8a9f86",
    under: "#a4b59e",
    rise: 62,
    count: 16,
    thickness: 2,
    dry: 1.52,
    channel: 0.15,
    tooth: 0.2,
    toothSpacing: 1.5,
    toothColor: "#ede6cf",
    spots: 12,
    spotColor: "#e4eadf",
    bloom: 0.35,
    bloomColor: "#d6ddd2",
  },
  flower: {
    ...HERB.flower,
    type: "tube",
    parts: 6,
    length: 2.9,
    width: 0.7,
    color: "#f0c12e",
    stamens: 6,
    filament: 3.2,
    anther: 0.25,
    antherColor: "#d98a1c",
    style: 3.3,
    stigma: 0.05,
    locules: 3,
    sepals: 0,
    count: 1,
    pedicel: 0.45,
    bractColor: "#e6e0c8",
    scape: 80,
    raceme: 35,
  },
  fruit: {
    ...HERB.fruit,
    type: "capsule",
    length: 2,
    width: 1,
    color: "#9c8655",
    unripe: "#7d9a4a",
  },
  seed: {
    ...HERB.seed,
    length: 0.57,
    width: 0.43,
    color: "#2b2826",
    stripeColor: "#2b2826",
    cotyledons: 1,
    germination: "epigeal",
  },
  root: {
    ...HERB.root,
    type: "fibrous",
    depth: 20,
    spread: 50,
    color: "#d9c39a",
  },
};

/**
 * A giant herb on a pseudostem with no species: its "trunk" the leaf
 * sheaths rolled round one another over a corm, a crown of broad leaves
 * torn along their veins, a bunch hanging from its middle and suckers
 * round its foot. Its measures are the Cavendish banana's
 * (rigs/specs/banana.json, where each is cited and the judged ones
 * said so).
 */
const PSEUDOSTEM: PlantBuild = {
  ...HERB,
  form: "pseudostem",
  size: 400,
  stem: {
    ...HERB.stem,
    width: 25,
    color: "#87a04e",
    nodes: 1,
    height: 298,
    corm: 30,
    sheaths: 18,
    suckers: 3,
    sucker: 90,
    blotches: 14,
    blotchColor: "#4a3426",
  },
  leaf: {
    ...HERB.leaf,
    length: 210,
    width: 75,
    widest: 0.5,
    base: "rounded",
    apex: "rounded",
    margin: "entire",
    teeth: 0,
    venation: "parallel",
    veins: 48,
    petiole: 50,
    arrangement: "spiral",
    color: "#4e6c2f",
    under: "#7f9261",
    rise: 55,
    count: 10,
    tears: 6,
  },
  flower: {
    ...HERB.flower,
    type: "bracted",
    parts: 6,
    length: 7.8,
    width: 1.1,
    color: "#efe6cc",
    stamens: 5,
    filament: 3.3,
    anther: 1.6,
    antherColor: "#d8c48a",
    style: 3,
    stigma: 0.5,
    locules: 3,
    ovules: 250,
    sepals: 0,
    bractColor: "#6d3354",
    bractInnerColor: "#952c3d",
    maleLength: 4.9,
    bud: 16,
    budWidth: 8,
    peduncle: 60,
    rachis: 70,
  },
  fruit: {
    ...HERB.fruit,
    type: "berry",
    length: 17.6,
    width: 3.44,
    color: "#e1c648",
    unripe: "#64802c",
    inner: "#e6d3a5",
    seeds: 0,
    stalk: 2,
    hands: 12,
    fingers: 18,
    peel: 0.3,
  },
  seed: {
    ...HERB.seed,
    length: 0.65,
    width: 0.5,
    color: "#423126",
    stripeColor: "#423126",
    cotyledons: 1,
  },
  root: {
    ...HERB.root,
    type: "fibrous",
    depth: 150,
    spread: 490,
    color: "#d8ccad",
  },
};

/**
 * A kelp, a brown alga, with no species: a holdfast on the rock, fronds
 * rising through the water to trail along its surface as a canopy.
 * Its size is the depth it stands in, from its holdfast to the
 * surface; its measures are the giant kelp's (THALLUS).
 */
const KELP: PlantBuild = {
  ...HERB,
  form: "kelp",
  size: 1500,
};

/**
 * An epiphyte with no species: an orchid growing on a tree's branch,
 * its short stem hidden by the sheaths of its few fleshy leaves in two
 * ranks, its aerial roots clinging to the bark and hanging in the air,
 * an arching spike of orchid flowers from below its leaves. Its
 * measures are the moth orchid's (rigs/specs/moth_orchid.json, where
 * each is cited and the judged ones said so).
 */
const EPIPHYTE: PlantBuild = {
  ...HERB,
  form: "epiphyte",
  size: 60,
  stem: {
    ...HERB.stem,
    width: 1.5,
    length: 3,
    color: "#4a5e2e",
    nodes: 1,
  },
  leaf: {
    ...HERB.leaf,
    length: 22,
    width: 6.5,
    widest: 0.65,
    base: "sheathing",
    apex: "rounded",
    margin: "entire",
    teeth: 0,
    venation: "parallel",
    veins: 0,
    petiole: 0,
    arrangement: "alternate",
    color: "#2e5a2b",
    under: "#4c7a3e",
    count: 4,
    thickness: 0.15,
  },
  flower: {
    ...HERB.flower,
    type: "orchid",
    parts: 6,
    length: 2.7,
    width: 3.1,
    color: "#f6f5f1",
    sepalColor: "#fcfbf7",
    stamens: 1,
    sepal: 2.7,
    sepalWidth: 2.1,
    lateral: 3.1,
    lateralWidth: 2,
    lip: 2.2,
    lipWidth: 3.5,
    cirri: 1,
    callus: 0.65,
    column: 0.8,
    pollinia: 2,
    pollinium: 0.1,
    spike: 60,
    branches: 2,
    count: 13,
    pedicel: 3,
    antherColor: "#f2e2e4",
    pollenColor: "#e2a23a",
    pistilColor: "#d9b8c2",
  },
  fruit: {
    ...HERB.fruit,
    type: "capsule",
    length: 6,
    width: 1.2,
    color: "#a08f55",
    unripe: "#5f7f35",
    count: 2,
  },
  seed: {
    ...HERB.seed,
    length: 0.0433,
    width: 0.0072,
    color: "#b08a5a",
    stripeColor: "#b08a5a",
    endosperm: false,
    embryo: 0.43,
    cotyledons: 1,
  },
  root: {
    ...HERB.root,
    type: "aerial",
    depth: 40,
    spread: 25,
    color: "#c8ccc2",
    count: 10,
    tip: 1.5,
    tipColor: "#7ea556",
  },
};

/**
 * A vine with no species: Raffles' pitcher plant's measures, as its
 * pitchers' are (rigs/specs/raffles_pitcher_plant.json). Its flowers
 * are a female's; a male's raceme is longer, of more flowers.
 */
const VINE: PlantBuild = {
  ...HERB,
  form: "vine",
  size: 250,
  stem: {
    ...HERB.stem,
    width: 0.7,
    color: "#6b6a36",
    nodes: 14,
  },
  leaf: {
    ...HERB.leaf,
    kind: "pitcher",
    length: 27,
    width: 5.5,
    widest: 0.55,
    apex: "acute",
    margin: "entire",
    teeth: 0,
    venation: "parallel",
    veins: 4,
    petiole: 10,
    arrangement: "alternate",
    color: "#4c804f",
    under: "#6f9a5e",
    count: 8,
    climbing: 15,
    climbingWidth: 4.5,
  },
  flower: {
    ...HERB.flower,
    type: "apetalous",
    parts: 4,
    length: 0.65,
    width: 0.5,
    color: "#76312b",
    inner: "#8a3a30",
    stamens: 0,
    ovary: 0.5,
    ovaryWidth: 0.25,
    stigma: 0.08,
    locules: 4,
    pistilColor: "#a08a5c",
    stigmaColor: "#c9b46a",
    antherColor: "#bf9272",
    androphore: 0.53,
    antherHead: 0.14,
    antherHeadWidth: 0.23,
    where: "terminal",
    count: 40,
    pedicel: 1.35,
    raceme: 15,
    peduncle: 14,
  },
  fruit: {
    ...HERB.fruit,
    type: "capsule",
    length: 4.1,
    width: 1,
    color: "#9a6a3c",
    unripe: "#6f7f3a",
    stalk: 0.6,
    seeds: 300,
  },
  seed: {
    ...HERB.seed,
    length: 1.75,
    width: 0.03,
    color: "#b89a6a",
    stripeColor: "#b89a6a",
    germination: "epigeal",
    cotyledons: 2,
    endosperm: true,
    embryo: 0.1,
  },
  root: {
    ...HERB.root,
    type: "fibrous",
    depth: 30,
    spread: 40,
    color: "#8a6a4a",
  },
};

/**
 * A scapose herb's defaults, judged: a rosette plant 25 cm tall, its
 * leaves toothed back toward their base, its heads of straps on bare
 * stalks from its crown.
 */
const SCAPOSE: PlantBuild = {
  ...HERB,
  form: "scapose",
  size: 25,
  stem: { ...HERB.stem, width: 0.5, nodes: 12, color: "#8a9a5a" },
  leaf: {
    ...HERB.leaf,
    length: 18,
    width: 5,
    widest: 0.7,
    base: "cuneate",
    apex: "obtuse",
    margin: "runcinate",
    lobes: 5,
    sinus: 0.72,
    petiole: 0,
    arrangement: "basal",
  },
  flower: {
    ...HERB.flower,
    type: "ligulate",
    parts: 5,
    bracts: 16,
    bract: 1.8,
    count: 3,
    disc: 1.5,
    florets: 150,
    length: 1.8,
    width: 0.2,
    color: "#f2c21e",
    inner: "#f2c21e",
    bractColor: "#6f9247",
    where: "terminal",
    closes: true,
  },
  fruit: {
    ...HERB.fruit,
    type: "achenes",
    length: 0.35,
    width: 0.12,
    seeds: 150,
    pappus: 0.6,
    beak: 0.9,
  },
  seed: {
    ...HERB.seed,
    length: 0.35,
    width: 0.12,
    color: "#8a6b3a",
    wingColor: "#b9bdc2",
  },
  root: { ...HERB.root, type: "taproot", depth: 25, spread: 14 },
};

const DEFAULTS: Readonly<Record<PlantForm, PlantBuild>> = {
  herb: HERB,
  tree: TREE,
  shrub: SHRUB,
  grass: GRASS,
  fern: FERN,
  moss: MOSS,
  cactus: CACTUS,
  aquatic: AQUATIC,
  rosette: ROSETTE,
  pseudostem: PSEUDOSTEM,
  kelp: KELP,
  epiphyte: EPIPHYTE,
  vine: VINE,
  scapose: SCAPOSE,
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
  rotate: {
    parts: 5,
    length: 1,
    width: 0.8,
    sepals: 5,
    stamens: 5,
    anther: 0.6,
    fused: 0.3,
    spread: 84,
    color: "#f0cf3a",
    inner: "#f0cf3a",
    blotch: "",
    antherColor: "#e8b42c",
  },
  cone: {
    length: 0.7,
    width: 0.5,
    color: "#a8405a",
    male: 1,
    maleColor: "#e0c25a",
    count: 12,
    where: "terminal",
  },
};

// ----- Refusals ---------------------------------------------------------------------------

const CALLED: Readonly<Record<PlantForm, string>> = {
  herb: "a herb",
  tree: "a tree",
  shrub: "a shrub",
  grass: "a grass",
  fern: "a fern",
  moss: "a moss",
  cactus: "a cactus",
  aquatic: "an aquatic plant",
  rosette: "a rosette",
  pseudostem: "a pseudostem herb",
  kelp: "a kelp (a brown alga, not a plant)",
  epiphyte: "an epiphyte",
  vine: "a climbing vine",
  scapose: "a stemless herb",
};

/** The forms each part of a build shapes, where not every form has it. */
const SHAPES: Readonly<
  Partial<
    Record<
      "trunk" | "crown" | "frond" | "spores" | "thallus" | "pitcher",
      readonly PlantForm[]
    >
  >
> = {
  trunk: ["tree"],
  crown: ["tree", "shrub"],
  frond: ["fern"],
  spores: ["fern", "moss"],
  thallus: ["kelp"],
  pitcher: ["vine"],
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

/** A shrub's stem measures, which no other form's stem has. */
const SHRUB_STEM = ["prickles", "prickle", "hooked", "prickleColor"] as const;

/** The shapes of a tree's crown, and of a shrub's. */
const CROWN_SHAPES: Readonly<Record<"tree" | "shrub", readonly string[]>> = {
  tree: ["spreading", "oval", "round", "flat"],
  shrub: ["arching", "upright", "round"],
};

/** What a plant that makes spores has instead of flowers, fruit and seeds. */
const SPORES_IN: Readonly<Partial<Record<PlantForm, string>>> = {
  fern: "in the sori under its fronds",
  moss: "in the capsule its sporophyte holds up on a stalk",
  kelp: "in its sori",
};

/**
 * What a floating plant (a duckweed's kind) refuses, and what is a
 * floating plant's alone: its body is a frond, stem and leaf in one,
 * and its root hangs free, so a rooted aquatic's stem (its rhizome),
 * its leaves' stalks and their air canals have no place on it; and its
 * frond, colony, spathe, utricle and ribbed seed none off it.
 */
function refuseFloating(p: Props, b: PlantBuild, called: string): void {
  const floating = floats(b);
  if (b.root.type === "free" && b.form !== "aquatic") {
    throw new RenderError(
      `a free root hangs in the water from a plant afloat at the surface, and ${called} is rooted in the ground: give another "type" in "root", or give "form": "aquatic"`,
      "root",
    );
  }
  if (!floating) {
    const rooted =
      b.form === "aquatic"
        ? `an aquatic rooted in the mud holds its leaves up on stalks: give "root": {"type": "free"} for a plant afloat`
        : `give "form": "aquatic" and "root": {"type": "free"}`;
    const own: readonly (readonly [string, boolean, string])[] = [
      [
        "leaf",
        b.leaf.kind === "frond",
        `a frond, stem and leaf in one, is the body of a plant afloat on the water, and ${called}'s leaves are no fronds: give another "kind" in "leaf", or ${rooted}`,
      ],
      [
        "leaf",
        p.leaf.colony !== undefined,
        `"colony" counts the fronds of a floating plant held together as they bud, and ${called} has no fronds; leave "colony" out of "leaf", or ${rooted}`,
      ],
      [
        "leaf",
        p.leaf.anatomy?.chambers !== undefined ||
          p.leaf.anatomy?.raphides !== undefined,
        `"chambers" and "raphides" shape a floating frond's section, and ${called} has no fronds; leave them out of the leaf's "anatomy", or ${rooted}`,
      ],
      [
        "flower",
        b.flower.type === "spathe",
        `a spathe, a sac round two stamens and a pistil in a frond's pouch, is a floating plant's flower, and ${called}'s is not: give another "type" in "flower", or ${rooted}`,
      ],
      [
        "fruit",
        b.fruit.type === "utricle",
        `a utricle, a thin loose wall round one seed, is a floating plant's fruit here, and ${called}'s is not: give another "type" in "fruit", or ${rooted}`,
      ],
      [
        "seed",
        p.seed.ribs !== undefined || p.seed.operculum !== undefined,
        `"ribs" and "operculum" shape a floating plant's seed, ribbed with a lid at its end, and ${called}'s seed is drawn without them; leave them out of "seed", or ${rooted}`,
      ],
    ];
    const hit = own.find(([, given]) => given);
    if (hit !== undefined) {
      throw new RenderError(hit[2], hit[0]);
    }
    return;
  }
  const given = (o: object): string | undefined =>
    Object.entries(o).find(([, v]) => v !== undefined)?.[0];
  const stem = given(p.stem);
  if (stem !== undefined) {
    throw new RenderError(
      `a floating plant's stem and leaf are one frond, so it has no stem apart from it: shape the frond in "leaf" (length, width, veins, colony); leave "${stem}" and "stem" out`,
      "stem",
    );
  }
  for (const key of ["wing", "canals"] as const) {
    if (p.leaf[key] !== undefined) {
      throw new RenderError(
        `"${key}" shapes a rooted aquatic's leaf stalks, and a floating plant's fronds lie on the water with no stalks; leave "${key}" out of "leaf"`,
        "leaf",
      );
    }
  }
  if (b.leaf.kind !== "frond") {
    throw new RenderError(
      `a floating plant's body is a frond, stem and leaf in one, lying on the water: leave "kind" out of "leaf", or give "frond"`,
      "leaf",
    );
  }
  if (b.flower.type !== "spathe") {
    throw new RenderError(
      `a floating plant flowers in a spathe, a sac in a frond's pouch round two stamens and a pistil: leave "type" out of "flower", or give "spathe"`,
      "flower",
    );
  }
  if (b.fruit.type !== "utricle") {
    throw new RenderError(
      `a floating plant's fruit is a utricle, a thin wall loose round one seed: leave "type" out of "fruit", or give "utricle"`,
      "fruit",
    );
  }
  if (p.organ === "petiole") {
    throw new RenderError(
      `"organ": "petiole" cuts a rooted aquatic's leaf stalk, and a floating plant's fronds have no stalks${cutInstead(p, "petiole")}`,
      "organ",
    );
  }
  if (p.roots !== undefined) {
    throw new RenderError(
      `a floating plant's roots hang in the open water under its fronds and are always drawn; leave "roots" out`,
      "roots",
    );
  }
  if (p.year !== 0 || p.season !== undefined) {
    const key = p.year !== 0 ? "year" : "season";
    throw new RenderError(
      `"${key}" turns a deciduous tree or shrub through its year, and a floating plant is drawn without one: it buds new fronds while it is warm and rests the winter as fronds at the surface; drive "grow" from 0 to 6 to bud its colony, and leave "${key}" out`,
      key,
    );
  }
  if ((p.organ === "seed" || p.organ === "root") && p.grow !== undefined) {
    throw new RenderError(
      `a floating plant is drawn budding its colony from a frond, not growing from a seed: drive "grow" on the whole plant, leaving "organ" out`,
      "grow",
    );
  }
}

/** A rosette's leaf measures, which no other form's leaf has. */
const ROSETTE_LEAF = [
  "count",
  "thickness",
  "dry",
  "channel",
  "tooth",
  "toothSpacing",
  "toothColor",
  "spots",
  "spotColor",
  "bloom",
  "bloomColor",
] as const;

/** A rosette's leaf tissues, which no other form's leaf is cut to. */
const ROSETTE_TISSUES = [
  "chlorenchyma",
  "rindCell",
  "rindCellWidth",
  "storageCell",
  "latex",
  "acidDusk",
  "acidDawn",
] as const;

/**
 * What a rosette (an aloe's or an agave's kind) refuses, and what is a
 * rosette's alone: it is stemless, its fleshy leaves at the ground, so
 * a stem's measures have no place on it, but its offsets round its
 * base; its flowers are tubes in a raceme, its fruit a capsule; its
 * stiff leaves do not sway, and it keeps them the year round. Its
 * leaves' fleshy measures, its tubes and its offsets none off it.
 */
function refuseRosette(p: Props, b: PlantBuild, called: string): void {
  if (b.form !== "rosette") {
    // A pseudostem herb counts its crown's leaves as a rosette does,
    // and an epiphyte counts its fleshy leaves and gives their thickness.
    const leaf = ROSETTE_LEAF.find(
      (k) =>
        p.leaf[k] !== undefined &&
        !(k === "count" && (b.form === "pseudostem" || b.form === "vine")) &&
        !((k === "count" || k === "thickness") && b.form === "epiphyte"),
    );
    if (leaf !== undefined) {
      throw new RenderError(
        `"${leaf}" shapes a rosette's fleshy leaves, and ${called}'s leaves are drawn without it; leave "${leaf}" out of "leaf", or give "form": "rosette"`,
        "leaf",
      );
    }
    const tissue = ROSETTE_TISSUES.find(
      (k) => p.leaf.anatomy?.[k] !== undefined,
    );
    if (tissue !== undefined) {
      throw new RenderError(
        `"${tissue}" shapes a rosette's fleshy leaf in section, and ${called}'s leaf is cut without it; leave "${tissue}" out of the leaf's "anatomy", or give "form": "rosette"`,
        "leaf",
      );
    }
    const stem = (["offsets", "offset"] as const).find(
      (k) => p.stem[k] !== undefined,
    );
    if (stem !== undefined) {
      throw new RenderError(
        `"${stem}" sets the offsets round a rosette's base, and ${called} makes none; leave "${stem}" out of "stem", or give "form": "rosette"`,
        "stem",
      );
    }
    // A vine's flowers are in a raceme too, at the top of its climbing stem.
    const flower = (["scape", "raceme"] as const).find(
      (k) =>
        p.flower[k] !== undefined && !(k === "raceme" && b.form === "vine"),
    );
    if (flower !== undefined) {
      throw new RenderError(
        `"${flower}" sizes the flowering stalk from a rosette's middle, and ${called}'s flowers are not borne on one; leave "${flower}" out of "flower", or give "form": "rosette"`,
        "flower",
      );
    }
    if (b.flower.type === "tube") {
      throw new RenderError(
        `a tube flower hangs in a rosette's raceme here, and ${called}'s flowers are not: give another "type" in "flower", or give "form": "rosette"`,
        "flower",
      );
    }
    return;
  }
  const stem = (Object.keys(p.stem) as (keyof Props["stem"])[]).find(
    (k) =>
      p.stem[k] !== undefined &&
      k !== "color" &&
      k !== "offsets" &&
      k !== "offset",
  );
  if (stem !== undefined) {
    throw new RenderError(
      `a rosette is stemless: its leaves rise from the ground, their bases sheathing one another, so it has no stem to shape; leave "${stem}" out of "stem" ("offsets", "offset" and "color", its flowering stalk's, are its own)`,
      "stem",
    );
  }
  if (b.leaf.kind !== "simple") {
    throw new RenderError(
      `a rosette's leaves are simple, fleshy and undivided: leave "kind" out of "leaf", or give "simple"`,
      "leaf",
    );
  }
  if (b.flower.type !== "tube") {
    throw new RenderError(
      `a rosette flowers in a raceme of tubes, six tepals joined, hanging from their stalks: leave "type" out of "flower", or give "tube"`,
      "flower",
    );
  }
  if (b.fruit.type !== "capsule") {
    throw new RenderError(
      `a rosette's fruit is a capsule, three-angled, splitting down each of its three locules: leave "type" out of "fruit", or give "capsule"`,
      "fruit",
    );
  }
  if (p.sway !== 0) {
    throw new RenderError(
      `a rosette's leaves are stiff with the water they store and barely move in a wind: it is drawn without a sway; leave "sway" out`,
      "sway",
    );
  }
  if (p.year !== 0 || p.season !== undefined) {
    const key = p.year !== 0 ? "year" : "season";
    throw new RenderError(
      `"${key}" turns a deciduous tree or shrub through its year, and a rosette is evergreen, keeping its leaves the year round: drive "grow" from 0 to 6 through its life instead, or "days" on its leaf's section for its hours; leave "${key}" out`,
      key,
    );
  }
}

/** A pseudostem's measures, which no other form's stem has. */
const PSEUDOSTEM_STEM = [
  "height",
  "corm",
  "sheaths",
  "suckers",
  "sucker",
  "blotches",
  "blotchColor",
] as const;

/** A bracted bunch's measures, which no other form's flowers have. */
const BUNCH_FLOWER = [
  "maleLength",
  "bud",
  "budWidth",
  "peduncle",
  "rachis",
  "bractInnerColor",
] as const;

/** A bunch's fruit measures, which no other form's fruit has. */
const BUNCH_FRUIT = ["hands", "fingers", "peel"] as const;

/** A divided or toothed leaf's measures, which a pseudostem herb's lamina has none of. */
const UNDIVIDED = [
  "leaflets",
  "leaflet",
  "leafletWidth",
  "tendrils",
  "stipules",
  "lobes",
  "sinus",
  "teeth",
  "ears",
] as const;

/** An orchid's flower measures, which no other form's flowers have. */
const ORCHID_FLOWER = [
  "sepal",
  "sepalWidth",
  "lateral",
  "lateralWidth",
  "lip",
  "lipWidth",
  "cirri",
  "callus",
  "column",
  "pollinia",
  "pollinium",
  "spike",
  "branches",
  "lipColor",
  "callusColor",
  "streakColor",
  "columnColor",
] as const;

/** An aerial root's measures, which no other form's roots have. */
const AERIAL_ROOT = ["count", "tip", "tipColor"] as const;

/** An aerial root's tissues cut across, which no other form's root is cut to. */
const AERIAL_TISSUES = [
  "velamen",
  "velamenLayers",
  "exodermis",
  "stele",
  "arches",
  "flat",
] as const;

/**
 * What an epiphyte (an orchid's kind, growing on a tree) refuses, and
 * what is its alone: it grows on a branch's bark, not in the ground, so
 * its roots are aerial and always drawn; its short stem is hidden by
 * its leaf sheaths, so a herb's stem measures have no place on it; its
 * flowers are orchids on an arching spike, its fruit a capsule; its
 * thick leaves hang stiff and it keeps them the year round. Its orchid
 * flowers, its aerial roots and their tissues none off it.
 */
function refuseEpiphyte(p: Props, b: PlantBuild, called: string): void {
  if (b.form !== "epiphyte") {
    const flower = ORCHID_FLOWER.find((k) => p.flower[k] !== undefined);
    if (flower !== undefined) {
      throw new RenderError(
        `"${flower}" shapes an orchid's flower or its spike, and ${called}'s flowers are drawn without it; leave "${flower}" out of "flower", or give "form": "epiphyte"`,
        "flower",
      );
    }
    if (b.flower.type === "orchid") {
      throw new RenderError(
        `an orchid flower is drawn here on an epiphyte's spike, and ${called}'s flowers are not: give another "type" in "flower", or give "form": "epiphyte"`,
        "flower",
      );
    }
    if (p.stem.length !== undefined) {
      throw new RenderError(
        `"length" sizes an epiphyte's short stem hidden in its leaf sheaths, and ${called}'s stem is drawn by its own measures; leave "length" out of "stem", or give "form": "epiphyte"`,
        "stem",
      );
    }
    const root = AERIAL_ROOT.find((k) => p.root[k] !== undefined);
    if (root !== undefined || b.root.type === "aerial") {
      throw new RenderError(
        `${root === undefined ? `"aerial" roots grow` : `"${root}" shapes the aerial roots`} of an epiphyte, in the air from its stem on a tree's bark, and ${called} roots otherwise; ${root === undefined ? `give another "type" in "root"` : `leave "${root}" out of "root"`}, or give "form": "epiphyte"`,
        "root",
      );
    }
    const tissue = AERIAL_TISSUES.find(
      (k) => p.root.anatomy?.[k] !== undefined,
    );
    if (tissue !== undefined) {
      throw new RenderError(
        `"${tissue}" shapes an epiphyte's aerial root cut across, and ${called}'s root is cut along its tip without it; leave "${tissue}" out of the root's "anatomy", or give "form": "epiphyte"`,
        "root",
      );
    }
    return;
  }
  const stem = (Object.keys(p.stem) as (keyof Props["stem"])[]).find(
    (k) =>
      p.stem[k] !== undefined &&
      k !== "width" &&
      k !== "length" &&
      k !== "color",
  );
  if (stem !== undefined) {
    throw new RenderError(
      `an epiphyte's stem is short, its leaves' sheaths hiding it: leave "${stem}" out of "stem" (its own are width, length and color, its flower spike's)`,
      "stem",
    );
  }
  if (b.leaf.kind !== "simple") {
    throw new RenderError(
      `an epiphyte's leaves are simple, fleshy and undivided, in two ranks: leave "kind" out of "leaf", or give "simple"`,
      "leaf",
    );
  }
  if (b.flower.type !== "orchid") {
    throw new RenderError(
      `an epiphyte flowers here as an orchid, on an arching spike from below its leaves: leave "type" out of "flower", or give "orchid"`,
      "flower",
    );
  }
  if (b.fruit.type !== "capsule") {
    throw new RenderError(
      `an orchid's fruit is a capsule, ribbed, splitting along its sides to let its dust seed out: leave "type" out of "fruit", or give "capsule"`,
      "fruit",
    );
  }
  if (b.root.type !== "aerial") {
    throw new RenderError(
      `an epiphyte grows on a tree's bark, not in the ground, and its roots are aerial: leave "type" out of "root", or give "aerial"`,
      "root",
    );
  }
  if (p.roots !== undefined) {
    throw new RenderError(
      `an epiphyte's roots are in the air, clinging to the bark and hanging free, and are always drawn; leave "roots" out, or give "organ": "root" with "section": true to see one cut across`,
      "roots",
    );
  }
  if (p.sway !== 0) {
    throw new RenderError(
      `an epiphyte's thick leaves hang stiff from the bark and it is drawn without a sway; leave "sway" out`,
      "sway",
    );
  }
  if (p.year !== 0 || p.season !== undefined) {
    const key = p.year !== 0 ? "year" : "season";
    throw new RenderError(
      `"${key}" turns a deciduous tree or shrub through its year, and an epiphyte is evergreen, keeping its leaves for years: drive "grow" from 0 to 6 through its life instead; leave "${key}" out`,
      key,
    );
  }
}

/** A male apetalous flower's measures, which no other form's flowers have. */
const APETALOUS_FLOWER = [
  "androphore",
  "antherHead",
  "antherHeadWidth",
] as const;

/**
 * What a vine (a tropical pitcher plant's kind) refuses, and what is
 * its alone: every leaf ends in a tendril and a pitcher; its stem
 * climbs a support from a rosette at the ground, so a herb's stem
 * measures other than its width, color and nodes have no place on it;
 * its flowers are apetalous in a raceme, a plant male or female, its
 * fruit a capsule; its roots fibrous; it is evergreen and its climbing
 * stem is drawn without a sway. Its pitchers, its pitcher leaves, its
 * climbing blades, its apetalous flowers and their sex none off it.
 */
function refuseVine(p: Props, b: PlantBuild, called: string): void {
  if (b.form !== "vine") {
    if (b.leaf.kind === "pitcher") {
      throw new RenderError(
        `a pitcher leaf, its tendril ending in a pitcher, is a pitcher plant's, a vine's, and ${called}'s leaves are not: give another "kind" in "leaf", or give "form": "vine"`,
        "leaf",
      );
    }
    const leaf = (["climbing", "climbingWidth"] as const).find(
      (k) => p.leaf[k] !== undefined,
    );
    if (leaf !== undefined) {
      throw new RenderError(
        `"${leaf}" sizes the blades up a vine's climbing stem, and ${called} has no climbing stem; leave "${leaf}" out of "leaf", or give "form": "vine"`,
        "leaf",
      );
    }
    const flower = APETALOUS_FLOWER.find((k) => p.flower[k] !== undefined);
    if (flower !== undefined) {
      throw new RenderError(
        `"${flower}" shapes a pitcher plant's male flower, its stamens joined in a column, and ${called}'s flowers are drawn without it; leave "${flower}" out of "flower", or give "form": "vine"`,
        "flower",
      );
    }
    if (b.flower.type === "apetalous") {
      throw new RenderError(
        `an apetalous flower, four tepals and no petals, is drawn here in a pitcher plant's raceme, and ${called}'s flowers are not: give another "type" in "flower", or give "form": "vine"`,
        "flower",
      );
    }
    if (p.sex !== undefined) {
      throw new RenderError(
        `"sex" makes a plant whose flowers are of one sex male or female, a pitcher plant's, and ${called}'s flowers are drawn with both; leave "sex" out, or give "form": "vine"`,
        "sex",
      );
    }
    if (p.organ === "pitcher") {
      throw new RenderError(
        `"organ": "pitcher" draws a pitcher plant's pitcher, and ${called} has none: give "organ": "leaf", "flower", "fruit" or "seed", or give "form": "vine"`,
        "organ",
      );
    }
    return;
  }
  const stem = (Object.keys(p.stem) as (keyof Props["stem"])[]).find(
    (k) =>
      p.stem[k] !== undefined &&
      k !== "width" &&
      k !== "color" &&
      k !== "nodes",
  );
  if (stem !== undefined) {
    throw new RenderError(
      `a vine's stem climbs its support from a rosette at the ground: leave "${stem}" out of "stem" (its own are width, color and nodes, the leaves up its climbing stem)`,
      "stem",
    );
  }
  if (b.leaf.kind !== "pitcher") {
    throw new RenderError(
      `a vine's leaves here are a pitcher plant's, each blade's midrib running on as a tendril to a pitcher: leave "kind" out of "leaf", or give "pitcher"`,
      "leaf",
    );
  }
  if (b.flower.type !== "apetalous") {
    throw new RenderError(
      `a vine flowers here as a pitcher plant does, apetalous flowers of four tepals in a raceme at the top of its climbing stem: leave "type" out of "flower", or give "apetalous"`,
      "flower",
    );
  }
  if (b.fruit.type !== "capsule") {
    throw new RenderError(
      `a pitcher plant's fruit is a capsule, splitting into four valves to let its thread-like seeds out: leave "type" out of "fruit", or give "capsule"`,
      "fruit",
    );
  }
  if (b.root.type !== "fibrous") {
    throw new RenderError(
      `a vine's roots here are fibrous and shallow, a pitcher plant's: leave "type" out of "root", or give "fibrous"`,
      "root",
    );
  }
  if (p.sex === "male" && p.organ === "fruit") {
    throw new RenderError(
      `a male plant bears no fruit, only a female's flowers ripen into capsules: give "sex": "female", or "organ": "flower" to see a male flower`,
      "sex",
    );
  }
  if (p.sway !== 0) {
    throw new RenderError(
      `a vine's stem is bound to its support by its tendrils and drawn without a sway; leave "sway" out`,
      "sway",
    );
  }
}

/**
 * What a pseudostem herb (a banana's, a plantain's or an enset's kind)
 * refuses, and what is its alone: above the ground its only stem is
 * its pseudostem, leaf sheaths rolled round one another with no wood,
 * so a herb's nodes and a cactus's ribs have no place on it; its leaves
 * are simple and entire, torn only along their veins; its flowers hang
 * in a bracted bunch and its fruit is a berry; its roots are fibrous
 * from its corm; it is evergreen. Its pseudostem, its bunch, its tears
 * and a seedless fruit none off it.
 */
function refusePseudostem(p: Props, b: PlantBuild, called: string): void {
  if (b.form !== "pseudostem") {
    const stem = PSEUDOSTEM_STEM.find((k) => p.stem[k] !== undefined);
    if (stem !== undefined) {
      throw new RenderError(
        `"${stem}" shapes a pseudostem, leaf sheaths rolled round one another over a corm, and ${called} has none; leave "${stem}" out of "stem", or give "form": "pseudostem"`,
        "stem",
      );
    }
    if (p.leaf.tears !== undefined) {
      throw new RenderError(
        `"tears" tears a pseudostem herb's broad leaves along their parallel veins, and ${called}'s leaves are drawn whole; leave "tears" out of "leaf", or give "form": "pseudostem"`,
        "leaf",
      );
    }
    // An epiphyte's leaf has a hypodermis under its upper face too.
    const tissue = (["upperHypodermis", "lowerHypodermis"] as const).find(
      (k) => p.leaf.anatomy?.[k] !== undefined && b.form !== "epiphyte",
    );
    if (tissue !== undefined) {
      throw new RenderError(
        `"${tissue}" counts the rows of the hypodermis under a pseudostem herb's leaf faces, and ${called}'s leaf is cut without them; leave "${tissue}" out of the leaf's "anatomy", or give "form": "pseudostem"`,
        "leaf",
      );
    }
    // A vine's raceme has a stalk (peduncle) as a bunch has.
    const flower = BUNCH_FLOWER.find(
      (k) =>
        p.flower[k] !== undefined && !(k === "peduncle" && b.form === "vine"),
    );
    if (flower !== undefined) {
      throw new RenderError(
        `"${flower}" shapes the bunch hanging from a pseudostem herb's middle, and ${called}'s flowers are not borne in one; leave "${flower}" out of "flower", or give "form": "pseudostem"`,
        "flower",
      );
    }
    const fruit = BUNCH_FRUIT.find((k) => p.fruit[k] !== undefined);
    if (fruit !== undefined) {
      throw new RenderError(
        `"${fruit}" shapes a pseudostem herb's bunch, its fruit in hands of fingers, and ${called}'s fruit is not borne in one; leave "${fruit}" out of "fruit", or give "form": "pseudostem"`,
        "fruit",
      );
    }
    if (b.flower.type === "bracted") {
      throw new RenderError(
        `bracted flowers hang in a pseudostem herb's bunch here, and ${called}'s are not: give another "type" in "flower", or give "form": "pseudostem"`,
        "flower",
      );
    }
    if (b.fruit.seeds === 0) {
      throw new RenderError(
        `"seeds": 0 is a seedless fruit, set without pollination, and is drawn here only in a pseudostem herb's bunch; give 1 or more in "fruit", or give "form": "pseudostem"`,
        "fruit",
      );
    }
    return;
  }
  const own = new Set<string>(["width", "color", ...PSEUDOSTEM_STEM]);
  const stem = (Object.keys(p.stem) as (keyof Props["stem"])[]).find(
    (k) => p.stem[k] !== undefined && !own.has(k),
  );
  if (stem !== undefined) {
    throw new RenderError(
      `a pseudostem herb's only stem above the ground is its pseudostem, leaf sheaths rolled round one another with no wood, nodes or branches: leave "${stem}" out of "stem" (its own are width, color, ${PSEUDOSTEM_STEM.join(", ")})`,
      "stem",
    );
  }
  if (b.leaf.kind !== "simple") {
    throw new RenderError(
      `a pseudostem herb's leaves are simple, each a sheath, a petiole, a midrib and a lamina: leave "kind" out of "leaf", or give "simple"`,
      "leaf",
    );
  }
  const divided = UNDIVIDED.find((k) => p.leaf[k] !== undefined);
  if (divided !== undefined || b.leaf.margin !== "entire") {
    throw new RenderError(
      `a pseudostem herb's lamina is undivided, its margin entire, torn by the wind only along its parallel veins from the margin to the midrib ("tears" in "leaf"): leave ${divided === undefined ? `"margin" out of "leaf", or give "entire"` : `"${divided}" out of "leaf"`}`,
      "leaf",
    );
  }
  if (b.flower.type !== "bracted") {
    throw new RenderError(
      `a pseudostem herb flowers in a bunch hanging from its middle, its flowers in hands under bracts: leave "type" out of "flower", or give "bracted"`,
      "flower",
    );
  }
  if (b.fruit.type !== "berry") {
    throw new RenderError(
      `a pseudostem herb's fruit is a berry, its fingers in hands on the bunch: leave "type" out of "fruit", or give "berry"`,
      "fruit",
    );
  }
  if (b.root.type !== "fibrous") {
    throw new RenderError(
      `a pseudostem herb's roots are fibrous, cords from its corm, and it has no taproot: leave "type" out of "root", or give "fibrous"`,
      "root",
    );
  }
  if (p.year !== 0 || p.season !== undefined) {
    const key = p.year !== 0 ? "year" : "season";
    throw new RenderError(
      `"${key}" turns a deciduous tree or shrub through its year, and a pseudostem herb is an evergreen tropical herb, unrolling a new leaf from its middle as an old one dies, the year round: drive "grow" from 0 to 6 through its life instead; leave "${key}" out`,
      key,
    );
  }
  if (p.organ === "seed" && b.fruit.seeds === 0) {
    throw new RenderError(
      `this species sets no seed: its fruit grows without pollination, and the dark specks along the middle of its pulp are aborted ovules, not seeds; give "organ": "fruit" with "section": true to see them`,
      "organ",
    );
  }
  if (p.organ === "seed" && p.grow !== undefined) {
    throw new RenderError(
      `a pseudostem herb is drawn growing from a sucker, the offshoot of a corm, as it is planted, not from a seed: drive "grow" on the whole plant, leaving "organ" out`,
      "grow",
    );
  }
}

/** A kelp's organs up close or cut, which no plant has. */
const KELP_ORGANS = ["blade", "holdfast", "stipe", "apex"] as const;

/** What a plant has in place of each of a kelp's parts, to ask for instead. */
const PLANT_FOR: Readonly<Record<(typeof KELP_ORGANS)[number], string>> = {
  blade: `"organ": "leaf"`,
  holdfast: `"roots": true on the whole plant`,
  stipe: `"organ": "stem" with "section": true`,
  apex: `"organ": "leaf"`,
};

/** Where a kelp bears its sori: on sporophylls near its base, on its floating blades, or both. */
function soriOn(t: PlantBuild["thallus"]): string {
  return t.sporophylls > 0 && t.sorus > 0
    ? "on its sporophylls and its blades"
    : t.sporophylls > 0
      ? "on its sporophylls"
      : "on its blades";
}

/** A plant's organs, and what a kelp has in their place. */
function kelpFor(organ: string, t: PlantBuild["thallus"]): string | undefined {
  const bulb = t.bladder === "terminal";
  const sori = `it makes zoospores in the sori ${soriOn(t)}`;
  switch (organ) {
    case "leaf":
      return bulb
        ? `a kelp has no leaves: its flat blades (laminae), streaming from the bulb at its stipe's top, do their work; give "organ": "blade"`
        : `a kelp has no leaves: its flat blades (laminae), each buoyed on its pneumatocyst along a stipe, do their work; give "organ": "blade"`;
    case "stem":
      return t.dichotomies === 0
        ? `a kelp has no stem: its stalk is its stipe, rising unbranched from its holdfast; give "organ": "stipe" with "section": true to cut it, or "organ": "holdfast" to see its foot`
        : `a kelp has no stem: its stalks are stipes, a primary stipe forking near the holdfast into a stipe for each frond; give "organ": "stipe" with "section": true to cut one, or "organ": "holdfast" to see the primary stipe`;
    case "root":
      return `a kelp has no roots: its holdfast's branching haptera grip the rock; give "organ": "holdfast"`;
    case "petiole":
      return bulb
        ? `a kelp's blades have no stalks: they rise from short forks at the top of its bulb; give "organ": "blade"`
        : `a kelp's blades have no stalks: each joins its stipe through its pneumatocyst; give "organ": "blade"`;
    case "flower":
    case "fruit":
      return `a kelp bears no flowers, fruit or seeds: ${sori}; give "organ": "spores"`;
    case "seed":
      return `a kelp bears no flowers, fruit or seeds: ${sori}; give "organ": "spores", with "grow" 0 to 3 for a zoospore growing`;
    default:
      return undefined;
  }
}

/** A plant's parts given on a kelp, and the thallus's part to shape instead. */
function kelpPart(key: string, t: PlantBuild["thallus"]): string | undefined {
  const sori =
    t.sporophylls > 0
      ? `sporophylls, sporophyll, sporophyllWidth, soriColor`
      : `sorus, soriColor`;
  switch (key) {
    case "stem":
      return `a kelp has no stem: its stalks are stipes; shape them in "thallus" (stipe, primary, dichotomies, fronds)`;
    case "leaf":
      return t.bladder === "terminal"
        ? `a kelp has no leaves: its flat blades do their work; shape them in "thallus" (blade, bladeWidth, blades, clusters, color, shade)`
        : `a kelp has no leaves: its flat blades do their work; shape them in "thallus" (blade, bladeWidth, tooth, spacing, color, shade)`;
    case "flower":
      return t.sporophylls > 0
        ? `a kelp bears no flowers: it makes zoospores in sori on its sporophylls; shape them in "thallus" (sporophylls, sporophyll, sporophyllWidth, soriColor)`
        : `a kelp bears no flowers: it makes zoospores in sori ${soriOn(t)}; shape them in "thallus" (${sori})`;
    case "fruit":
      return t.sporophylls > 0
        ? `a kelp bears no fruit: it makes zoospores in sori on its sporophylls; shape them in "thallus" (sporophylls, sporophyll, soriColor)`
        : `a kelp bears no fruit: it makes zoospores in sori ${soriOn(t)}; shape them in "thallus" (${sori})`;
    case "seed":
      return `a kelp bears no seeds: it makes zoospores; give their length in "thallus" ("zoospore", µm)`;
    case "root":
      return `a kelp has no roots: its holdfast grips the rock; shape it in "thallus" (holdfast, holdfastHeight, haptera)`;
    case "trunk":
      return `a kelp has no trunk: its fronds rise from a primary stipe; shape them in "thallus" (primary, dichotomies, fronds, stipe)`;
    case "crown":
      return `a kelp has no crown: its fronds trail along the surface as its canopy; shape it in "thallus" (fronds, canopy)`;
    case "frond":
      return `"frond" shapes a fern's fronds; a kelp's fronds are its stipes carrying blades; shape them in "thallus" (fronds, stipe, blade, spacing, canopy)`;
    case "spores":
      return `"spores" shapes a fern's or a moss's spores; a kelp's zoospores are sized in "thallus" ("zoospore", µm)`;
    default:
      return undefined;
  }
}

/** The plant's parts a kelp refuses given, in the order they are checked. */
const KELP_PARTS = [
  "stem",
  "leaf",
  "flower",
  "fruit",
  "seed",
  "root",
  "trunk",
  "crown",
  "frond",
  "spores",
] as const;

/**
 * What a kelp refuses, and what is a kelp's alone. A kelp is a brown
 * alga (Phaeophyceae, a stramenopile), not a plant: Plant draws it
 * because a catalog files seaweeds with plants, so every refusal says
 * which of its own parts to ask for. It has no roots, stem, leaves,
 * flowers, fruit or seeds; it lives under water, so it neither wilts
 * nor turns to a light; it has no year of leafing and no flowers to
 * shut at night. Its blade, holdfast, stipe and apex are no plant's.
 */
function refuseKelp(p: Props, b: PlantBuild, called: string): void {
  const organ = p.organ;
  if (b.form !== "kelp") {
    const own = KELP_ORGANS.find((o) => o === organ);
    if (own === "apex" && b.form === "herb") {
      // A herb's apex is its shoot's tip, drawn cut along; a monocot's
      // is sheathed in its leaves' bases, which are not drawn, and a
      // rosette's sits at the ground among its leaves, with no shoot.
      if (b.seed.cotyledons !== 2) {
        throw new RenderError(
          `"organ": "apex" draws a herb's shoot tip cut along, its dome open between two young leaves, as a plant with two seed leaves has it; this plant has one, and its shoot tip is sheathed in its leaves' bases, which are not drawn; give "light" on the whole plant to bend its top toward a light`,
          "organ",
        );
      }
      if (b.leaf.arrangement === "basal") {
        throw new RenderError(
          `"organ": "apex" draws a herb's shoot tip cut along, at the top of a stem that grows up with its leaves spaced along it and a side bud at each; this plant's leaves rise in a rosette from a short stem at the ground, and its tip sits among their bases, so it has no such shoot to bend or to cut; give "light" on the whole plant to turn its leaves toward a light`,
          "organ",
        );
      }
      return;
    }
    if (own !== undefined) {
      throw new RenderError(
        own === "apex"
          ? `"organ": "apex" draws a herb's shoot tip cut along, or a kelp's apical scimitar blade, and ${called} is drawn with neither: give ${PLANT_FOR[own]}, or give "form": "herb"`
          : `"organ": "${own}" draws a kelp's ${own}, a brown alga's part, and ${called} has none: give ${PLANT_FOR[own]}, or give "form": "kelp"`,
        "organ",
      );
    }
    return;
  }
  const t = b.thallus;
  for (const key of KELP_PARTS) {
    const given = p[key] as Record<string, unknown>;
    if (Object.values(given).some((v) => v !== undefined)) {
      throw new RenderError(`${kelpPart(key, t)!}; leave "${key}" out`, key);
    }
  }
  if (t.bladder === "terminal" && t.blades < 1) {
    throw new RenderError(
      `a terminal bulb carries the blades streaming from it: give their count as "blades" in "thallus"`,
      "thallus",
    );
  }
  if (t.bladder === "each" && p.thallus.blades !== undefined) {
    throw new RenderError(
      `"blades" counts the blades streaming from a terminal bulb, and here each blade has its own bladder along the stipe, so "spacing" sets how many a frond carries; leave "blades" out of "thallus", or give "bladder": "terminal"`,
      "thallus",
    );
  }
  const given = p.thallus;
  if (t.bladder === "terminal") {
    for (const key of ["apex", "laterals", "spacing"] as const) {
      if (given[key] !== undefined) {
        throw new RenderError(
          `"${key}" shapes a frond that grows at its tip, its blades spaced along it each on its own bladder, and here the stipe ends in one bulb, the blades streaming from its top; leave "${key}" out of "thallus", or give "bladder": "each"`,
          "thallus",
        );
      }
    }
  } else if (given.clusters !== undefined) {
    throw new RenderError(
      `"clusters" groups the blades streaming from a terminal bulb, and here each blade has its own bladder along the stipe; leave "clusters" out of "thallus", or give "bladder": "terminal"`,
      "thallus",
    );
  }
  if (
    t.hollow === 0 &&
    (given.apophysis !== undefined || given.anatomy?.wall !== undefined)
  ) {
    throw new RenderError(
      `${given.apophysis !== undefined ? `"apophysis" is a hollow stipe's width under its bulb` : `"wall" in "anatomy" is a hollow stipe's wall`}, and this stipe is solid throughout; give "hollow", the share of the stipe from its top that is hollow, in "thallus", or leave ${given.apophysis !== undefined ? `"apophysis"` : `"wall"`} out`,
      "thallus",
    );
  }
  if (t.sporophylls === 0 && t.sorus === 0) {
    throw new RenderError(
      `a kelp bears its sori, where its zoospores are made, on sporophylls near its base or on its floating blades: give "sporophylls" or "sorus" (a sorus's length on a blade, cm) in "thallus"`,
      "thallus",
    );
  }
  if (p.deciduous !== undefined) {
    throw new RenderError(
      `"deciduous" drops a tree's leaves in winter, and a kelp has no leaves; leave "deciduous" out`,
      "deciduous",
    );
  }
  const instead = organ === undefined ? undefined : kelpFor(organ, t);
  if (instead !== undefined) {
    throw new RenderError(instead, "organ");
  }
  if (organ === "apex" && t.bladder === "terminal") {
    throw new RenderError(
      `a kelp whose stipe ends in one bulb has no apical scimitar blade: its blades split lengthwise from short forks at the bulb's top; give "organ": "blade" to see the bulb and its blades`,
      "organ",
    );
  }
  if (p.roots !== undefined) {
    throw new RenderError(
      `a kelp has no roots to uncover: its holdfast grips the rock's surface and is always drawn; leave "roots" out, or give "organ": "holdfast" to see its haptera`,
      "roots",
    );
  }
  if (p.wilt !== undefined || p.mood === "wilted") {
    throw new RenderError(
      `a kelp lives under water and does not wilt: ${t.bladder === "terminal" ? "the gas in its bulb holds its stipe up" : "the gas in its pneumatocysts holds its fronds up"}; leave ${p.wilt !== undefined ? `"wilt"` : `"mood": "wilted"`} out`,
      p.wilt !== undefined ? "wilt" : "mood",
    );
  }
  if (p.year !== 0 || p.season !== undefined) {
    const key = p.year !== 0 ? "year" : "season";
    throw new RenderError(
      `"${key}" turns a deciduous tree or shrub through its year, and a kelp is drawn without one: ${t.fronds === 1 && t.dichotomies === 0 ? "it grows one stipe in its life, which cannot grow again once lost" : "each frond lives some six to eight months and is replaced by new ones"}; drive "grow" from 0 to 6 through its life instead; leave "${key}" out`,
      key,
    );
  }
  if (p.days !== 0 || p.mood === "night") {
    const key = p.days !== 0 ? "days" : "mood";
    throw new RenderError(
      `a kelp has no flowers to shut at night, and nothing of it is drawn otherwise by night; leave ${key === "days" ? `"days"` : `"mood": "night"`} out`,
      key,
    );
  }
  if (p.light !== undefined) {
    throw new RenderError(
      `"light" turns a herb's leaves toward a light from one side, and a kelp is drawn without that turn: ${t.bladder === "terminal" ? "its stipe rises to the surface, held up by its bulb" : "its fronds rise to the surface, held up by their pneumatocysts"}; leave "light" out`,
      "light",
    );
  }
  if (p.open !== undefined) {
    throw new RenderError(
      `a kelp has no flowers to open: it makes zoospores in the sori ${soriOn(t)}; leave "open" out`,
      "open",
    );
  }
  if (p.catch !== undefined) {
    throw new RenderError(
      `"catch" counts a snap trap's catch, and a kelp has no traps; leave "catch" out`,
      "catch",
    );
  }
  if (p.section && organ === undefined) {
    throw new RenderError(
      `"section" cuts one part: give "organ": "stipe" or "blade" with it`,
      "section",
    );
  }
  if (organ === undefined) {
    return;
  }
  if (organ === "stipe" && !p.section) {
    throw new RenderError(
      `"organ": "stipe" draws a stipe cut across: give "section": true with it, or "organ": "holdfast" to see the primary stipe rising from its holdfast`,
      "organ",
    );
  }
  if (p.sway !== 0) {
    throw new RenderError(
      `"sway" swings the whole kelp in the swell, and "organ" draws one part up close; leave "sway" out, or leave "organ" out`,
      "sway",
    );
  }
  if (p.grow !== undefined && organ !== "spores") {
    throw new RenderError(
      `"grow" grows the whole kelp, or with "organ": "spores" a zoospore growing into a young sporophyte; leave "grow" out of "organ": "${organ}"`,
      "grow",
    );
  }
  if (organ === "spores" && !p.section && p.grow !== undefined && p.grow > 3) {
    throw new RenderError(
      `"organ": "spores" shows a zoospore growing, from "grow" 0 (zoospores) through 1 (male and female gametophytes) and 2 (an egg fertilized on the female) to 3 (the young sporophyte, a blade on a holdfast); to grow it on, leave "organ" out and drive "grow" on the whole kelp`,
      "grow",
    );
  }
}

/** A tuber plant's root measures, which no other root has. */
const TUBER_ROOT = [
  "tubers",
  "tuber",
  "tuberWidth",
  "tuberColor",
  "eyes",
  "stolon",
] as const;

/**
 * What a scapose herb refuses, and the parts of a build that only the
 * plants they are measured on have: a wheel-shaped flower and its
 * truss, a head of straps and its flying fruits, a runner, a tuber, and
 * the fruits that are more than an ovary.
 */
function refuseGarden(p: Props, b: PlantBuild, called: string): void {
  const no = (message: string, key: string): never => {
    throw new RenderError(message, key);
  };
  const scapose = b.form === "scapose";
  const straps = b.flower.type === "ligulate";
  const accessory = b.fruit.type === "accessory";
  if (scapose) {
    const stem = (Object.keys(p.stem) as (keyof Props["stem"])[]).find(
      (k) =>
        p.stem[k] !== undefined &&
        !["width", "color", "nodes", "runner"].includes(k),
    );
    if (stem !== undefined) {
      no(
        `a scapose herb's stem is a short crown at the soil: it has "nodes" (its leaves), "width" and "color" (its flower stalks') and "runner" (cm); leave "${stem}" out of "stem"`,
        "stem",
      );
    }
    if (!straps && !(b.flower.type === "cup" && accessory)) {
      no(
        `a scapose herb is drawn with a dandelion's heads ("type": "ligulate" in "flower") or a strawberry's flowers ("cup" in "flower" with "accessory" in "fruit"); give one of them`,
        "flower",
      );
    }
    if (straps && b.fruit.type !== "achenes") {
      no(
        `a head of straps ripens into achenes, each with its parachute: leave "type" out of "fruit", or give "achenes"`,
        "fruit",
      );
    }
    if (b.leaf.kind !== "simple" && b.leaf.kind !== "compound") {
      no(
        `a scapose herb's leaves are simple or compound here: give "kind" "simple" or "compound" in "leaf"`,
        "leaf",
      );
    }
  } else if (straps || accessory || p.stem.runner !== undefined) {
    const [what, key] = straps
      ? [`a head of straps ("ligulate") is a dandelion's`, "flower"]
      : accessory
        ? [`an "accessory" fruit is a strawberry's`, "fruit"]
        : [`"runner" is a strawberry's creeping stem`, "stem"];
    no(
      `${what}, borne here on a stemless herb, and ${called} is not one; leave it out of "${key}", or give "form": "scapose"`,
      key,
    );
  }
  const strapOnly = (["bracts", "bract"] as const).find(
    (k) => p.flower[k] !== undefined,
  );
  if (strapOnly !== undefined && !straps) {
    no(
      `"${strapOnly}" shapes the cup of a head of straps, and this flower is a ${b.flower.type}; leave "${strapOnly}" out of "flower", or give "type": "ligulate"`,
      "flower",
    );
  }
  const flier = (["pappus", "beak"] as const).find(
    (k) => p.fruit[k] !== undefined,
  );
  if (flier !== undefined && !straps) {
    no(
      `"${flier}" is part of a dandelion's kind of fruit, and this plant's is none; leave "${flier}" out of "fruit", or give "type": "ligulate" in "flower"`,
      "fruit",
    );
  }
  const wheel = (["fused", "truss"] as const).find(
    (k) => p.flower[k] !== undefined,
  );
  if (wheel !== undefined && b.flower.type !== "rotate") {
    no(
      `"${wheel}" shapes a tomato's or a potato's kind of flower, and this flower is a ${b.flower.type}; leave "${wheel}" out of "flower", or give "type": "rotate"`,
      "flower",
    );
  }
  if (b.flower.type === "rotate") {
    if (b.form !== "herb") {
      no(
        `a wheel-shaped flower ("rotate") is drawn on a herb here, and ${called}'s is not: give another "type" in "flower", or give "form": "herb"`,
        "flower",
      );
    }
    if (b.fruit.type !== "berry") {
      no(
        `a wheel-shaped flower ripens into a round berry here: give "type": "berry" in "fruit"`,
        "fruit",
      );
    }
    if (b.flower.truss === 0 && b.flower.where !== "terminal") {
      no(
        `wheel-shaped flowers stand at the stem's top ("where": "terminal" with a "count") or hang in trusses up it: give "truss", the flowers on each, in "flower"`,
        "flower",
      );
    }
  }
  if (b.fruit.type === "pome" && b.form !== "tree") {
    no(
      `a pome is an apple tree's kind of fruit, and ${called} bears none: give another "type" in "fruit", or give "form": "tree"`,
      "fruit",
    );
  }
  if (
    p.fruit.locules !== undefined &&
    b.fruit.type !== "pome" &&
    b.flower.type !== "rotate"
  ) {
    no(
      `"locules" counts the chambers of a pome or of a tomato's kind of berry, and this fruit is a ${b.fruit.type} drawn without them; leave "locules" out of "fruit"`,
      "fruit",
    );
  }
  if (b.root.type === "tuber" && b.form !== "herb") {
    no(
      `a tuber plant is a herb here, and ${called} is not: give another "type" in "root", or give "form": "herb"`,
      "root",
    );
  }
  const tuber = TUBER_ROOT.find((k) => p.root[k] !== undefined);
  if (tuber !== undefined && b.root.type !== "tuber") {
    no(
      `"${tuber}" shapes a potato's kind of plant underground, its tubers on their stolons, and this plant has none; leave "${tuber}" out of "root", or give "type": "tuber"`,
      "root",
    );
  }
  if (p.organ === "tuber" && b.root.type !== "tuber") {
    no(
      `"organ": "tuber" draws a potato's kind of tuber up close, and this plant has none; leave "organ" out for the whole plant`,
      "organ",
    );
  }
  const ended = (["terminal", "between"] as const).find(
    (k) => p.leaf[k] !== undefined,
  );
  if (ended !== undefined && b.leaf.kind !== "compound") {
    no(
      `"${ended}" adds leaflets to a compound leaf, and this plant's leaves are ${b.leaf.kind}; leave "${ended}" out of "leaf", or give "kind": "compound"`,
      "leaf",
    );
  }
  if (p.scatter !== undefined) {
    if (!straps) {
      no(
        `"scatter" sends a dandelion's fruits off on the wind, and this plant's do not fly; leave "scatter" out`,
        "scatter",
      );
    }
    if (p.scatter < 0 || p.scatter > 4) {
      no(
        `"scatter" runs from 0 (every fruit on its head) through 1 (the first away), 2 (half gone) and 3 (a few left) to 4 (the bare head); ${p.scatter} is outside it`,
        "scatter",
      );
    }
    if (p.section || (p.organ !== undefined && p.organ !== "fruit")) {
      no(
        `"scatter" empties a ripe head, on the whole plant or up close with "organ": "fruit"; leave "scatter" out of ${p.section ? "a section" : `"organ": "${p.organ}"`}`,
        "scatter",
      );
    }
    if (p.scatter > 0 && p.grow !== undefined && p.grow < 6) {
      no(
        `"scatter" takes fruits from a ripe head, which opens at "grow" 6, and "grow" is ${p.grow} here; leave "grow" out, or bring it to 6 first`,
        "scatter",
      );
    }
  }
  if (p.runner !== undefined) {
    if (b.stem.runner <= 0) {
      no(
        `"runner" sends out a strawberry's runner, and this plant makes none; leave "runner" out`,
        "runner",
      );
    }
    if (p.runner < 0 || p.runner > 4) {
      no(
        `"runner" runs from 0 (none) through 1 (out over the ground), 2 (a new plant in leaf at its second node) and 3 (that plant rooted) to 4 (the runner withered, the new plant on its own); ${p.runner} is outside it`,
        "runner",
      );
    }
    if (p.organ !== undefined) {
      no(
        `"runner" is the whole plant's, and "organ" draws one organ; leave "runner" out, or leave "organ" out`,
        "runner",
      );
    }
    if (p.runner > 0 && p.grow !== undefined && p.grow < 4) {
      no(
        `a plant sends out runners once it is in leaf, from "grow" 4, and "grow" is ${p.grow} here; bring "grow" to 4 first, or leave "runner" at 0`,
        "runner",
      );
    }
  }
  if (p.scent !== undefined) {
    if (b.flower.type !== "cucurbit") {
      no(
        `"scent" draws the scent a squash's flowers give off ("flower": {"type": "cucurbit"}), up close, and this plant's flowers are not a squash's; leave "scent" out`,
        "scent",
      );
    } else if (p.organ !== "flower" || p.section) {
      no(
        `"scent" rises from a squash's two flowers up close: give "organ": "flower" with it, and no "section", or leave "scent" out`,
        "scent",
      );
    }
    if (p.scent < 0) {
      no(
        `"scent" counts puffs of scent, from 0; ${p.scent} is below it`,
        "scent",
      );
    }
  }
  if (p.prune !== undefined) {
    if (p.organ !== "apex") {
      no(
        `"prune" cuts a herb's shoot tip away above a side bud, drawn up close: give "organ": "apex" with it, or leave "prune" out`,
        "prune",
      );
    } else if (p.light !== undefined) {
      no(
        `"prune" cuts away the shoot's tip, which senses the light that "light" bends it toward; give one of them, not both`,
        "prune",
      );
    }
    if (p.prune < 0 || p.prune > 2) {
      no(
        `"prune" runs from 0 (the tip growing) through 1 (cut, the side bud starting) to 2 (the bud grown out); ${p.prune} is outside it`,
        "prune",
      );
    }
  }
  for (const [prop, says] of [
    [
      "nitrogenShort",
      "too little nitrogen, which yellows the older, lower leaves first, the whole leaf",
    ],
    [
      "ironShort",
      "too little iron, which yellows the young, upper leaves first, between their veins",
    ],
    [
      "waterlogged",
      "soil so wet the roots lack air, which yellows and wilts the lower leaves",
    ],
  ] as const) {
    const v = p[prop];
    if (v === undefined) {
      continue;
    }
    if (!yellows(b)) {
      no(
        `"${prop}" draws ${says}, on a herb's simple leaves along its stem, oldest lowest, and this plant is ${b.form !== "herb" ? `a ${b.form}` : b.leaf.kind !== "simple" ? `a herb whose leaves are ${b.leaf.kind}` : "a herb whose leaves rise from its base"}; leave "${prop}" out`,
        prop,
      );
    } else if (p.organ !== undefined) {
      no(
        `"${prop}" draws ${says}: it is the whole plant's, by its leaves' age, and "organ" draws one organ; leave "${prop}" out, or leave "organ" out`,
        prop,
      );
    }
    if (v < 0 || v > 1) {
      no(`"${prop}" runs from 0 (none) to 1; ${v} is outside it`, prop);
    }
  }
  if (b.flower.type === "cucurbit" && p.section && p.organ === "flower") {
    no(
      `a squash's flowers up close are drawn with the near half of each corolla cut away already, its anthers, style and stigma inside; leave "section" out`,
      "section",
    );
  }
  if (p.pollen !== undefined && b.flower.type === "cucurbit") {
    if (p.organ !== "flower" || p.section) {
      no(
        `"pollen" on a squash is the pollen a bee brings from its male flower onto its female flower's stigma, up close: give "organ": "flower" with it, and no "section", or leave "pollen" out`,
        "pollen",
      );
    }
    if (p.pollen < 0 || p.pollen > 1) {
      no(
        `"pollen" on a squash runs from 0 (none on the stigma) to 1 (its stigma dusted with the grains a bee brought); ${p.pollen} is outside it`,
        "pollen",
      );
    }
  } else if (p.pollen !== undefined) {
    if (b.fruit.type !== "pome") {
      no(
        `"pollen" is followed to an ovule on a flower cut open whose ovary lies in its cup, an apple's kind ("fruit": {"type": "pome"}), and this plant's is not; leave "pollen" out`,
        "pollen",
      );
    }
    if (p.pollen < 0 || p.pollen > 4) {
      no(
        `"pollen" runs from 0 (the flower open) through 1 (pollen on its stigmas), 2 (its tubes down the styles) and 3 (a tube in at each ovule, its two sperm cells let out) to 4 (one joined to the egg, the other to the central cell); ${p.pollen} is outside it`,
        "pollen",
      );
    }
    if (p.organ !== "fruit" || !p.section) {
      no(
        `"pollen" is followed inside a flower cut open: give "organ": "fruit" and "section": true with it, the flower being its fruit's first stage, or leave "pollen" out`,
        "pollen",
      );
    }
    if (p.pollen < 4 && p.grow !== undefined && p.grow > 0) {
      no(
        `the ovary grows into the fruit once its ovules are fertilized, at "pollen" 4, and "pollen" is ${p.pollen} here with "grow" ${p.grow}; bring "pollen" to 4 first, or leave "grow" at 0`,
        "pollen",
      );
    }
  }
}

/** Whether it has broad leaves on a stem or a crown, which water is followed up. */
const isBroad = (b: PlantBuild): boolean =>
  ["herb", "tree", "shrub", "vine", "scapose"].includes(b.form) &&
  b.leaf.kind !== "trap" &&
  b.leaf.kind !== "needle";

/** Refuses water up a plant and a stoma close up where this one has no drawing of them. */
function refuseWater(p: Props, b: PlantBuild, called: string): void {
  const no = (message: string, key: string): never => {
    throw new RenderError(message, key);
  };
  const broad = isBroad(b);
  if (p.organ === "stoma") {
    if (!broad) {
      no(
        b.form === "grass"
          ? `"organ": "stoma" draws a stoma between two kidney-shaped guard cells, and a grass's are shaped like dumbbells, which are not drawn; give "organ": "leaf" with "section": true to see its stomata across`
          : `"organ": "stoma" draws a stoma of a broad leaf, between two kidney-shaped guard cells, and ${called}'s are not drawn so; leave "organ" out, or draw a broad-leaved plant's`,
        "organ",
      );
    }
    if (p.section) {
      no(
        `a stoma is drawn face on, as it lies in the leaf's skin, and is not cut; leave "section" out, or give "organ": "leaf" with "section": true to see stomata across`,
        "section",
      );
    }
  } else if (p.stomata !== undefined && p.water === undefined) {
    no(
      `"stomata" opens (1) and shuts (0) the pores that "water" leaves a plant by: give "water" with it on the whole plant, or "organ": "stoma" to see one face on`,
      "stomata",
    );
  }
  if (p.water === undefined) {
    return;
  }
  if (p.organ !== undefined) {
    no(
      `"water" follows water up the whole plant, each stretch close up in a lens; leave "organ" out, or leave "water" out of one`,
      "water",
    );
  }
  if (!broad) {
    no(
      `"water" is followed up a broad-leaved plant (a herb, a tree, a shrub, a climber or one whose leaves rise from a crown), and not up ${called}${b.leaf.kind === "trap" ? " with traps" : b.leaf.kind === "needle" ? " with needles" : ""} here; leave "water" out`,
      "water",
    );
  }
  if (p.roots === false) {
    no(
      `"water" comes in by the roots, so they are drawn with it; leave "roots": false out`,
      "roots",
    );
  }
  if (p.grow !== undefined && p.grow < 4) {
    no(
      `"water" is followed up a grown plant, from "grow" 4, and "grow" is ${p.grow} here`,
      "water",
    );
  }
  if (p.season === "autumn" || p.season === "winter" || p.year !== 0) {
    no(
      `"water" is followed up a plant in full leaf, since it leaves by the leaves; leave ${p.year !== 0 ? `"year"` : `"season": "${p.season}"`} out`,
      p.year !== 0 ? "year" : "season",
    );
  }
}

function refuse(p: Props, b: PlantBuild): void {
  const form = b.form;
  const called = CALLED[form];
  refuseKelp(p, b, called);
  refuseFloating(p, b, called);
  refuseRosette(p, b, called);
  refusePseudostem(p, b, called);
  refuseEpiphyte(p, b, called);
  refuseVine(p, b, called);
  refuseGarden(p, b, called);
  refuseWater(p, b, called);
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
  if (form !== "shrub") {
    const given = SHRUB_STEM.find((k) => p.stem[k] !== undefined);
    if (given !== undefined) {
      throw new RenderError(
        `"${given}" arms a shrub's canes with prickles, and ${called}'s stem has none; leave it out of "stem", or give "form": "shrub"`,
        "stem",
      );
    }
  }
  if (form === "tree" || form === "shrub") {
    const shapes = CROWN_SHAPES[form];
    if (!shapes.includes(b.crown.shape)) {
      throw new RenderError(
        `${called}'s crown is ${shapes.map((x) => `"${x}"`).join(", ")}, and "${b.crown.shape}" is not one; give one of them as "shape" in "crown"`,
        "crown",
      );
    }
  }
  if (form !== "grass") {
    const grassOnly =
      p.stem.tillers !== undefined
        ? (["stem", "tillers"] as const)
        : p.root.water !== undefined
          ? (["root", "water"] as const)
          : p.seed.crease !== undefined
            ? (["seed", "crease"] as const)
            : p.seed.hulled !== undefined
              ? (["seed", "hulled"] as const)
              : undefined;
    if (grassOnly !== undefined) {
      const [organ, key] = grassOnly;
      throw new RenderError(
        `"${key}" shapes a grass, and ${called} has no such thing; leave it out of "${organ}", or give "form": "grass"`,
        organ,
      );
    }
  }
  const head = (["inflorescence", "spikelets", "awn"] as const).find(
    (k) => p.flower[k] !== undefined,
  );
  if (head !== undefined && b.flower.type !== "spikelet") {
    throw new RenderError(
      `"${head}" shapes how a grass bears its spikelets, and this plant's flowers are no spikelets; leave "${head}" out of "flower", or give "form": "grass"`,
      "flower",
    );
  }
  if (b.flower.type === "urn" && form !== "shrub") {
    throw new RenderError(
      `an urn flower is drawn on a shrub's racemes here, and ${called}'s is not: give another "type" in "flower", or give "form": "shrub"`,
      "flower",
    );
  }
  if (b.fruit.type === "hip" && form !== "shrub") {
    throw new RenderError(
      `a hip is a rose's fruit, its achenes inside a fleshy cup, and ${called} bears none: give another "type" in "fruit", or give "form": "shrub"`,
      "fruit",
    );
  }
  if (p.fruit.calyx !== undefined && form !== "shrub") {
    throw new RenderError(
      `"calyx" crowns a shrub's berries and hips with their calyx's lobes, and ${called}'s fruit is drawn without one; leave "calyx" out of "fruit"`,
      "fruit",
    );
  }
  if (form === "grass") {
    const tassel = b.flower.inflorescence === "tassel";
    if (tassel !== (b.fruit.type === "ear")) {
      throw new RenderError(
        tassel
          ? `a grass with a tassel bears its grains on an ear, maize's: give "fruit": {"type": "ear"}, or give "inflorescence": "spike" or "panicle" in "flower"`
          : `an ear is the fruit of a grass whose male flowers are in a tassel, maize's; a grass with a ${b.flower.inflorescence} ripens its grains in it: give "fruit": {"type": "grain"}`,
        "fruit",
      );
    }
  } else if (b.fruit.type === "grain") {
    throw new RenderError(
      `"grain" is a grass's fruit, ripening in its spike or panicle, and ${called} bears none: give another "type" in "fruit", or give "form": "grass"`,
      "fruit",
    );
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
  if (p.flower.spread !== undefined && b.flower.type !== "cup") {
    throw new RenderError(
      `"spread" opens a cup flower's petals out flat round its sepals, and this flower is a ${b.flower.type}; leave "spread" out of "flower", or give "type": "cup"`,
      "flower",
    );
  }
  if (p.flower.male !== undefined && b.flower.type !== "cone") {
    throw new RenderError(
      `"male" sizes a conifer's pollen cones, and this plant's flowers are no cones; leave "male" out of "flower", or give "type": "cone"`,
      "flower",
    );
  }
  if (p.fruit.scales !== undefined && b.fruit.type !== "cone") {
    throw new RenderError(
      `"scales" counts a cone's scales, and this plant's fruit is no cone; leave "scales" out of "fruit", or give "type": "cone"`,
      "fruit",
    );
  }
  if (b.flower.type === "cone" && form !== "tree") {
    throw new RenderError(
      `cones are a conifer's, and ${called} bears none: give another "type" in "flower", or give "form": "tree"`,
      "flower",
    );
  }
  if ((b.fruit.type === "cone") !== (b.flower.type === "cone")) {
    throw new RenderError(
      b.fruit.type === "cone"
        ? `a cone is the fruit of a conifer's seed cones: give "flower": {"type": "cone"} with it, or another "type" in "fruit"`
        : `a conifer's seed cones ripen into cones: give "fruit": {"type": "cone"} with them`,
      "fruit",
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
  const woody = form === "tree" || form === "shrub";
  if (!woody && (p.year !== 0 || p.season !== undefined)) {
    const key = p.year !== 0 ? "year" : "season";
    throw new RenderError(
      `"${key}" turns a deciduous tree or shrub through its year, and ${called}'s year is its life: drive "grow" from 0 to 6 instead; leave "${key}" out`,
      key,
    );
  }
  if (woody && !b.deciduous && (p.year !== 0 || p.season !== undefined)) {
    const key = p.year !== 0 ? "year" : "season";
    throw new RenderError(
      `"${key}" turns a deciduous tree or shrub through its year, and this ${form} keeps its leaves: give "deciduous": true, or leave "${key}" out`,
      key,
    );
  }
  if (p.organ === "petiole") {
    if (form !== "aquatic") {
      throw new RenderError(
        `"organ": "petiole" cuts an aquatic's leaf stalk through its air canals, and ${called}'s stalks are not cut here${cutInstead(p, "petiole")}`,
        "organ",
      );
    }
    if (!p.section) {
      throw new RenderError(
        `"organ": "petiole" draws a leaf's stalk cut across: give "section": true with it, or leave "organ" out for the whole plant`,
        "organ",
      );
    }
  }
  if (form === "aquatic") {
    if (p.sway !== 0 && !floats(b)) {
      throw new RenderError(
        `an aquatic's leaves float flat on the water, and its stalks are held by it: nothing sways in the wind; leave "sway" out`,
        "sway",
      );
    }
    if (p.wilt !== undefined || p.mood === "wilted") {
      throw new RenderError(
        `an aquatic grows in water and does not wilt; leave ${p.wilt !== undefined ? `"wilt"` : `"mood": "wilted"`} out`,
        p.wilt !== undefined ? "wilt" : "mood",
      );
    }
    if (p.organ === "seed" && p.grow !== undefined) {
      throw new RenderError(
        `an aquatic is drawn growing its year from its rhizome in the mud, not from a seed: drive "grow" on the whole plant, leaving "organ" out`,
        "grow",
      );
    }
  }
  if (form === "cactus" && p.sway !== 0) {
    throw new RenderError(
      `a cactus's column is too stiff to sway in the wind; leave "sway" out`,
      "sway",
    );
  }
  const kind = b.leaf.kind;
  if (kind === "trap" && form !== "herb") {
    throw new RenderError(
      `a snap trap is a herb's leaf, and ${called}'s leaves are not traps: give another "kind" in "leaf", or give "form": "herb"`,
      "leaf",
    );
  }
  if (kind === "needle" && form !== "tree") {
    throw new RenderError(
      `needles are a conifer's leaves, and ${called}'s are not needles: give another "kind" in "leaf", or give "form": "tree"`,
      "leaf",
    );
  }
  const trapOnly = (["wing", "cilia", "triggers", "hair"] as const).find(
    (k) => p.leaf[k] !== undefined,
  );
  if (
    trapOnly !== undefined &&
    kind !== "trap" &&
    !(trapOnly === "wing" && form === "aquatic")
  ) {
    throw new RenderError(
      `"${trapOnly}" shapes a snap trap's leaf, and this plant's leaf is no trap; leave "${trapOnly}" out of "leaf", or give "kind": "trap"`,
      "leaf",
    );
  }
  const needleOnly = (["fascicle", "sheath"] as const).find(
    (k) => p.leaf[k] !== undefined,
  );
  if (needleOnly !== undefined && kind !== "needle") {
    throw new RenderError(
      `"${needleOnly}" shapes a conifer's needles, and this plant's leaves are no needles; leave "${needleOnly}" out of "leaf", or give "kind": "needle"`,
      "leaf",
    );
  }
  if (p.catch !== undefined) {
    if (kind !== "trap") {
      throw new RenderError(
        `"catch" counts a snap trap's catching its prey, and this plant has no traps; leave "catch" out`,
        "catch",
      );
    }
    if (p.catch < 0 || p.catch > 6) {
      throw new RenderError(
        `"catch" runs from 0 (the trap set, its prey on it) through 1 (a trigger hair touched), 2 (a second touched), 3 (shut), 4 (sealed), 5 (digesting) to 6 (open again); ${p.catch} is outside it`,
        "catch",
      );
    }
    if (p.section || (p.organ !== undefined && p.organ !== "leaf")) {
      throw new RenderError(
        `"catch" moves a trap, on the whole plant or up close with "organ": "leaf"; leave "catch" out of ${p.section ? "a section" : `"organ": "${p.organ}"`}`,
        "catch",
      );
    }
  }
  if (p.light !== undefined && form !== "herb" && form !== "grass") {
    throw new RenderError(
      `"light" turns a herb's leaves and its growing top toward a light from one side, and ${called} is drawn without that turn; leave "light" out`,
      "light",
    );
  }
  if (p.light !== undefined && p.organ !== undefined && p.organ !== "apex") {
    throw new RenderError(
      `"light" turns the whole plant's leaves toward a light, and bends its shoot's tip up close with "organ": "apex"; "organ": "${p.organ}" draws one organ without it: leave "light" out, or give "organ": "apex"`,
      "light",
    );
  }
  if (p.organ === "apex" && p.section) {
    throw new RenderError(
      `"organ": "apex" draws a herb's shoot tip already cut along its length; leave "section" out`,
      "section",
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
      form === "vine"
        ? `"section" cuts one organ: give "organ": "pitcher" with it, to cut a pitcher's wall through its digestive glands`
        : `"section" cuts one organ: give "organ": "leaf", "flower", "seed", "stem", "root", "spores" or "petiole" with it`,
      "section",
    );
  }
  if (p.organ === "stem" && !p.section) {
    throw new RenderError(
      `"organ": "stem" draws the stem cut across: give "section": true with it, or leave "organ" out for the whole plant`,
      "organ",
    );
  }
  if (p.organ === "root" && !p.section && !floats(b)) {
    throw new RenderError(
      `"organ": "root" draws a root's tip cut along its length: give "section": true with it, or "roots": true on the whole plant to show its roots`,
      "organ",
    );
  }
  // A fruit followed from its flower, cut or not given cut.
  const formed =
    p.organ === "fruit" && p.section && TRUE_FRUIT[b.fruit.type] !== undefined;
  if (
    p.organ === "fruit" &&
    p.section &&
    form !== "pseudostem" &&
    !formed &&
    !(b.fruit.type === "berry" && b.fruit.locules > 0)
  ) {
    throw new RenderError(
      `a fruit is not cut here; leave "section" out to draw the fruit whole${cutInstead(p, "fruit")}`,
      "section",
    );
  }
  if (p.organ !== undefined) {
    // A rosette's leaf cut keeps its hours: CAM opens its stomata by
    // night and stores the acid by night that it spends by day.
    const hours = form === "rosette" && p.organ === "leaf" && p.section;
    if (form === "rosette" && p.days !== 0 && !hours) {
      throw new RenderError(
        `"days" turns a rosette's leaf through its hours cut across, its stomata opening by night and its cells storing acid: give "organ": "leaf" with "section": true, or leave "days" out`,
        "days",
      );
    }
    for (const key of hours
      ? (["sway", "year"] as const)
      : (["sway", "days", "year"] as const)) {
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
  if (formed && p.grow !== undefined && (p.grow < 0 || p.grow > 3)) {
    throw new RenderError(
      `a section of this fruit follows ${TRUE_FRUIT[b.fruit.type]}, from "grow" 0 (the open flower) through 1 (its petals down) and 2 (a green fruit) to 3 (ripe); ${p.grow} is outside it`,
      "grow",
    );
  }
  if (
    p.section &&
    ((p.grow !== undefined && !formed) || p.mood !== undefined)
  ) {
    const key = p.grow !== undefined && !formed ? "grow" : "mood";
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
  const cone = p.organ === "fruit" && b.fruit.type === "cone";
  if (cone && p.grow !== undefined && (p.grow < 0 || p.grow > 3)) {
    throw new RenderError(
      `"organ": "fruit" grows a cone over its two seasons, from "grow" 0 (the seed cone at pollination) through 1 (a year on, hardly grown) and 2 (full size, green) to 3 (ripe and open); ${p.grow} is outside it`,
      "grow",
    );
  }
  if (
    (p.organ === "leaf" ||
      p.organ === "pitcher" ||
      p.organ === "tuber" ||
      (p.organ === "fruit" && !cone && !formed)) &&
    p.grow !== undefined
  ) {
    throw new RenderError(
      TRUE_FRUIT[b.fruit.type] !== undefined && p.organ === "fruit"
        ? `"grow" on this fruit follows it from its flower cut open: give "section": true with it, or leave "grow" out to draw the ripe fruit whole`
        : `"grow" grows the whole plant, or with "organ": "seed" or "spores" what grows from one; leave "grow" out of a ${p.organ}`,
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
    // Fruits on the wind are a head's at the end of its life.
    grow: clamp(p.grow ?? (p.scatter === undefined ? 5 : 6), 0, 6),
    open: clamp(p.open ?? 1) * (1 - closes),
    wilt,
    bend: libm.sin(2 * Math.PI * p.sway) * p.wind,
    swing: (libm.cos(2 * Math.PI * p.sway) - 1) * p.wind,
    day,
    year: (((at + p.year) % 1) + 1) % 1,
    light: p.light ?? null,
    catch: p.catch ?? null,
    ...(p.scatter === undefined ? {} : { scatter: clamp(p.scatter, 0, 4) }),
    ...(p.runner === undefined ? {} : { runner: clamp(p.runner, 0, 4) }),
    ...(p.pollen === undefined ? {} : { pollen: clamp(p.pollen, 0, 4) }),
    ...(p.scent === undefined ? {} : { scent: Math.max(0, p.scent) }),
    ...(p.prune === undefined ? {} : { prune: clamp(p.prune, 0, 2) }),
    ...(p.nitrogenShort === undefined &&
    p.ironShort === undefined &&
    p.waterlogged === undefined
      ? {}
      : {
          short: {
            nitrogen: clamp(p.nitrogenShort ?? 0),
            iron: clamp(p.ironShort ?? 0),
            water: clamp(p.waterlogged ?? 0),
          },
        }),
    ...(p.water === undefined && p.organ !== "stoma"
      ? {}
      : { climb: climbOf(p.water ?? 0, wilt, dark, p.stomata) }),
  };
}

const COLOR_KEYS =
  /(?:^color$|Color$|^inner$|^under$|^autumn$|^blotch$|^tunic$|^heartwood$|^husk$|^scales$|^calyptra$|^unripe$|^upper$|^latex$|^shade$)/;

function colored(k: string, v: unknown): unknown {
  return typeof v === "string" && COLOR_KEYS.test(k) ? named(v, {}) : v;
}

/** A node's props over its form's defaults, every organ merged key by key. */
function buildOf(p: Props): PlantBuild {
  // An aquatic whose root hangs free floats: a duckweed's kind.
  const d =
    p.form === "aquatic" && p.root.type === "free"
      ? FLOATING
      : DEFAULTS[p.form];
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
    thallus: pick(d.thallus, p.thallus),
    pitcher: pick(d.pitcher, p.pitcher),
    deciduous: p.deciduous ?? d.deciduous,
    sex: p.sex ?? d.sex,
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
    libm.cos(slot.rise) * libm.cos(slot.azimuth),
    libm.cos(slot.rise) * libm.sin(slot.azimuth),
    libm.sin(slot.rise),
  ];
}

/**
 * Where a light from one side shines from, -1 (the left) to 1 (the
 * right), 0 straight above: a little in front of the plant, so the
 * faces turned to it show.
 */
function lightFrom(light: number): V3 {
  const a = light * 70 * DEG;
  return norm3([libm.sin(a), -0.3, libm.cos(a)]);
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

/** The leaf that catches: the nearest of the grown traps, the first grown where none is. */
function catcherOf(w: View, b: PlantBuild, lay: HerbLayout): number {
  let best = -1;
  let near = -Infinity;
  lay.leaves.forEach((slot, i) => {
    const n = leafNear(w, b, lay, i) + (slot.grown >= 0.99 ? 1e6 : 0);
    if (n > near) {
      near = n;
      best = i;
    }
  });
  return best;
}

/** How near the viewer a leaf lies, from its layout alone. */
function leafNear(w: View, b: PlantBuild, lay: HerbLayout, i: number): number {
  const slot = lay.leaves[i]!;
  const reach = (b.leaf.petiole + b.leaf.length * 0.4) * slot.size;
  return nearOf(w, add3(slot.node, scale3(leafDir(slot), reach)));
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
  /** A snap trap's catch, where this leaf is the one catching; else null. */
  readonly catch: number | null;
  /** How far it has yellowed, 0 to 1, and whether its veins keep their green. */
  readonly yellow: number;
  readonly greenVeins: boolean;
}

/**
 * The yellow a leaf turns short of what it needs: a pale lemon, judged.
 * Too little nitrogen yellows a leaf whole, veins and all; too little
 * iron between its veins, which stay green (UC IPM).
 */
const CHLOROSIS = "#d9cf5a";

/** Whether a plant's leaves yellow by their age: a herb's simple leaves along its stem. */
function yellows(b: PlantBuild): boolean {
  return (
    b.form === "herb" &&
    b.leaf.kind === "simple" &&
    b.leaf.arrangement !== "basal"
  );
}

/**
 * How far each shortage has yellowed a leaf, by its age: `young` is 0 at
 * the lowest, oldest leaf and 1 at the youngest, at the top. Nitrogen
 * is mobile in a plant, so its shortage shows first in the older, lower
 * leaves, and more of the plant yellows as it goes on; iron is not, so
 * its shortage shows first in the young, upper leaves (Iowa State;
 * Cornell's SoilNow). Soil too wet wilts or yellows the lower leaves
 * (Maryland Extension).
 */
function shortOf(
  s: Shortage | undefined,
  young: number,
): { yellow: number; greenVeins: boolean; wilt: number } {
  if (s === undefined) {
    return { yellow: 0, greenVeins: false, wilt: 0 };
  }
  // Each spreads from the leaves it starts in as it grows, so even at
  // its worst the leaves at the far end keep their green (judged).
  const n = clamp((s.nitrogen - young * 0.95) * 2.2);
  const fe = clamp((s.iron - (1 - young) * 0.95) * 2.2);
  const wet = clamp((s.water - young * 0.95) * 2.2);
  return {
    yellow: Math.max(n, fe, wet * 0.85),
    greenVeins: fe > Math.max(n, wet * 0.85),
    wilt: wet * 0.8,
  };
}

/** What a leaf at a slot is, for `leafAt`. */
function leafKey(
  b: PlantBuild,
  lay: HerbLayout,
  i: number,
  wilt: number,
  light: number | null,
  caught: number | null = null,
  short?: Shortage,
): LeafAt {
  const slot = lay.leaves[i]!;
  const reach =
    (b.leaf.petiole + b.leaf.length * 1.2 + b.leaf.stipules) * slot.size;
  const top = Math.max(...lay.leaves.map((l) => l.along));
  const sh = shortOf(short, top > 0 ? slot.along / top : 0);
  return {
    b,
    i,
    size: slot.size,
    rise: slot.rise,
    azimuth: slot.azimuth,
    along: slot.along,
    wilt: Math.max(wilt, sh.wilt),
    ground: slot.node[2] > reach ? null : -slot.node[2],
    light,
    catch: caught,
    yellow: sh.yellow,
    greenVeins: sh.greenVeins,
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
    q.catch,
    q.yellow,
    q.greenVeins,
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
    catch: null,
    yellow: 0,
    greenVeins: false,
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
  caught: number | null = null,
  yellow = 0,
  greenVeins = false,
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
  if (leaf.kind === "trap") {
    // A snap trap on its winged stalk, lying out from the rosette.
    const f = bladeFrame(o, norm3(add3(dir, [0, 0, -0.1 * wilt])), 0);
    const d = drawTrapLeaf(w, b, f, k, trapPose(caught), ground);
    return { els: [group({ key: `leaf${i}` }, d.els)], pts: d.pts, near: 0 };
  }
  if (leaf.kind === "compound") {
    // A pea's leaf: a rachis with leaflets in pairs and tendrils at its
    // end, a pair of broad stipules clasping the node.
    const rachis = leaf.length * k;
    const pairs = Math.max(1, leaf.leaflets);
    const d0 = leaf.terminal
      ? norm3([dir[0], dir[1] * 0.75, dir[2] + 0.28])
      : norm3(add3(dir, [0, 0, 0.2]));
    const side0 = norm3([-d0[1], d0[0], 0]);
    const flatD = norm3([d0[0], d0[1], 0]);
    const pts3: V3[] = [];
    for (let j = 0; j <= 12; j++) {
      const t = j / 12;
      // A climber's leaf turns up to hold on by its end; one that ends in
      // a leaflet arches out and down by its own weight.
      // One close to the soil arches less, held off it.
      const turn = leaf.terminal
        ? clamp((o[2] - ground) / (rachis * 0.55)) * 46 + wilt * 50
        : -(30 + wilt * 40);
      const d = about(d0, side0, turn * t * DEG);
      const q = add3(o, scale3(d, rachis * t));
      // Limp, it lies along the soil, never under it.
      pts3.push(leaf.terminal ? [q[0], q[1], Math.max(q[2], ground)] : q);
    }
    const line = pts3.map((q) => pageOf(w, q));
    out.push(
      stroked(line, tonesOf(leaf.color).base, b.stem.width * w.k * 0.3, {
        key: "rachis",
      }),
    );
    pts.push(...line);
    const leaflets: Element[] = [];
    if (leaf.terminal) {
      for (const p of endedLeaflets(leaf)) {
        const at = pts3[Math.round(p.t * 12)]!;
        const ax =
          p.side === 0
            ? norm3(add3(pts3[12]!, scale3(pts3[10]!, -1)))
            : about(flatD, w.look.v, p.side * 58 * DEG);
        const dr = drawBlade(
          w,
          facing(bladeFrame(at, ax, 0), face, toFace),
          leaf,
          leafletBlade(leaf, k * p.size),
          (24 + wilt * 45) * DEG,
          0.15,
          p.key,
          leaf.color,
          p.size > 0.5,
          ground,
        );
        leaflets.push(...dr.els);
        pts.push(...dr.pts);
      }
    }
    for (let j = 0; j < (leaf.terminal ? 0 : pairs); j++) {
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
    const a = libm.atan2(tip[1] - prev[1], tip[0] - prev[0]);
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
    if (!leaf.terminal) {
      out.push(
        path(tl, {
          key: "tendrils",
          fill: null,
          stroke: tonesOf(leaf.color).lit,
          width: b.stem.width * w.k * 0.12,
          cap: "round",
        }),
      );
    }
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
    yellow > 0 ? mix(leaf.color, CHLOROSIS, yellow) : leaf.color,
    true,
    ground,
    greenVeins ? leaf.color : undefined,
  );
  out.push(...dr.els);
  pts.push(...dr.pts);
  return {
    els: [group({ key: `leaf${i}` }, out)],
    pts,
    near: 0,
  };
}

/** The leaflets of a leaf that ends in one of its own: its end leaflet, its pairs, and small ones between them. */
function endedLeaflets(
  leaf: PlantBuild["leaf"],
): { t: number; side: number; size: number; key: string }[] {
  const out: { t: number; side: number; size: number; key: string }[] = [];
  const pairs = Math.max(1, leaf.leaflets);
  const from = clamp(leaf.petiole / leaf.length, 0.16, 0.9);
  const step = pairs === 1 ? 0 : (0.8 - from) / (pairs - 1);
  for (let j = 0; j < pairs; j++) {
    const t = from + step * j;
    const size = lerp(0.72, 0.94, pairs === 1 ? 1 : j / (pairs - 1));
    for (const side of [1, -1]) {
      const s = side > 0 ? "a" : "b";
      out.push({ t, side, size, key: `leaflet${j}${s}` });
      if (leaf.between && j < pairs - 1) {
        out.push({
          t: t + step * 0.5,
          side,
          size: 0.26,
          key: `leafletSmall${j}${s}`,
        });
      }
    }
  }
  out.push({ t: 1, side: 0, size: 1.12, key: "leafletEnd" });
  return out;
}

/** How far a sway bends a herb's stem at its top, radians. */
const SWAY_MOST = 0.3;

/** The ground, or the soil cut away under it with the roots in it. */
function drawGround(
  w: View,
  b: PlantBuild,
  lay: HerbLayout,
  roots: boolean,
  grow = 0,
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
    const tuber = b.root.type === "tuber";
    const full = tuber
      ? drawTubers(w, b, 6, 1)
      : b.root.type === "bulb"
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
    if (tuber) {
      const r = drawTubers(w, b, grow, lay.roots);
      els.push(...r.els);
      pts.push(...r.pts);
    } else if (b.root.type === "bulb") {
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
    const one = b.flower.where === "terminal" && b.flower.count <= 1;
    let key = one ? "flower" : `flower${f.index}`;
    if (b.flower.type === "cucurbit") {
      // Male and female apart on one plant; the males open first and
      // outnumber the females (umd_squash): one in three female, judged.
      const female = f.index % 3 === 1;
      d = drawCucurbitSmall(w, f, b, female);
      key = female && f.fruit > 0.6 ? `fruit${f.index}` : `flower${f.index}`;
    } else if (b.flower.type === "head") {
      d = drawHead(w, f, b, st);
    } else if (b.flower.truss > 0) {
      d = drawTruss(w, f, b);
      key = `truss${f.index}`;
    } else if (b.flower.type === "rotate") {
      if (f.fruit > 0.2) {
        // Its berry hangs from its stalk's end.
        d = drawRoundBerry(b, pageOf(w, f.at), -90 * DEG, f.fruit, w.k);
        key = `fruit${f.index}`;
      } else {
        d = drawRotate(w, f.at, f.axis, b.flower, f.open, f.size, f.green);
      }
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
    if (b.flower.where === "terminal" && !one && b.flower.truss === 0) {
      // Its stalk from the top of the stem.
      const stalk = [pageOf(w, lay.stem.at(-1)!), pageOf(w, f.at)];
      d = {
        ...d,
        els: [
          stroked(stalk, b.stem.color, b.stem.width * w.k * 0.4, {
            key: "pedicel",
          }),
          ...d.els,
        ],
      };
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
  /** The way water takes up it, where its form's drawing says. */
  readonly way?: Way;
  /**
   * Names its drawing keys that are there too small to read: no part
   * to point at, though drawn so that it grows on from where it was.
   */
  readonly unseen?: ReadonlySet<string>;
  /** Names it boxes itself: under the lens, the lens's of a name the plant draws too. */
  readonly parts?: Readonly<
    Record<string, readonly [number, number, number, number]>
  >;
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
    swing: 0,
    day: 0,
    year: 0,
    light: null,
    catch: null,
  };
  return {
    ...drawGround(viewOf(q.b), q.b, layoutHerb(q.b, st), q.roots, st.grow),
    near: 0,
  };
}

/**
 * How far a herb's stem sways in a state. A climber is held to its
 * support by its tendrils: a gust stirs it a fifth as far as a free stem.
 */
const swayOf = (b: PlantBuild, st: PlantState): number =>
  st.bend * (b.stem.climbs ? 0.2 : 1);

/**
 * A herb drawn in a state. In a frame, its ground and leaves are kept
 * apart through `ctx`; alone, `drawn` keeps them by the same props
 * across the drawings made together, as a box's are.
 */
function drawHerb(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
  drawn?: Map<string, Drawn>,
): Whole {
  const w = viewOf(b);
  const lay = layoutHerb(b, st);
  const pts: Vec[] = [];
  const once = <Q extends object>(
    name: string,
    q: Q,
    draw: (q: Q) => Drawn,
  ): Drawn => {
    if (drawn === undefined) {
      return draw(q);
    }
    const key = `${name}\u0000${JSON.stringify(q)}`;
    const hit = drawn.get(key);
    if (hit !== undefined) {
      return hit;
    }
    const d = draw(q);
    drawn.set(key, d);
    return d;
  };
  // The ground, and each leaf about its node, drawn once and kept while
  // the sway, the day and the flowers move, and a leaf grown while the
  // stem carries it on up.
  const keep = <Q extends object>(
    name: string,
    q: Q,
    draw: (q: Q) => Drawn,
  ): Element[] => {
    if (ctx === undefined) {
      const d = once(name, q, draw);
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
  // A snap trap's catch is the nearest grown trap's.
  const catcher =
    b.leaf.kind === "trap" && st.catch !== null ? catcherOf(w, b, lay) : -1;
  const leaves = leafOrder(w, b, lay).map((i) => {
    const node = pageOf(w, lay.leaves[i]!.node);
    const q = leafKey(
      b,
      lay,
      i,
      st.wilt,
      st.light,
      i === catcher ? st.catch : null,
      st.short,
    );
    if (ctx === undefined) {
      const d = once("leaf", q, leafAt);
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
  const bend = swayOf(b, st);
  const els: Element[] = [...ground];
  const wet = st.short?.water ?? 0;
  if (wet > 0) {
    // Water standing on the soil round the stem, wider the wetter:
    // soil that drains too slowly, or is watered too often (Maryland
    // Extension). Its color and spread are judged.
    const rx =
      Math.max(b.leaf.length * 1.4, b.size * 0.22) * w.k * lerp(0.45, 1, wet);
    const pool: Vec[] = [
      [-rx, 0],
      [0, rx * 0.09],
      [rx, 0],
      [0, -rx * 0.09],
    ];
    els.push(
      // Opaque, over the ground's line, which would run through it
      // seen through; deeper, the wetter.
      path(P.ellipse(0, 0, rx, rx * 0.09), {
        key: "standingWater",
        fill: mix("#a9c6de", "#7ea6c8", wet),
        stroke: null,
      }),
    );
    pts.push(...pool);
  }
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
  if (b.flower.where === "terminal" && b.flower.count <= 1) {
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

/** Where a leaf's blade lies on the page, about its node. */
function leafMiddle(
  b: PlantBuild,
  lay: HerbLayout,
  i: number,
  wilt: number,
  light: number | null,
): Vec {
  const box = boxOf(leafAt(leafKey(b, lay, i, wilt, light)).pts, 0);
  return [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
}

/** The leaf water is followed to in each herb, by its build. */
const FOLLOWED = new Map<string, number>();

/**
 * The leaf water is followed to: well out on the right, two thirds of
 * the way up the herb in flower. It is one the herb has from "grow" 4,
 * so that the same leaf is followed however the herb stands.
 */
function followedLeaf(b: PlantBuild): number {
  const key = JSON.stringify(b);
  let best = FOLLOWED.get(key);
  if (best === undefined) {
    const w = viewOf(b);
    const lay = layoutHerb(b, herbAt(5));
    const top = pageOf(w, lay.stem.at(-1)!)[1];
    const score = (i: number): number =>
      leafMiddle(b, lay, i, 0, null)[0] -
      0.8 * Math.abs(pageOf(w, lay.leaves[i]!.node)[1] - top * 0.62);
    const scores = layoutHerb(b, herbAt(4)).leaves.map((_, i) => score(i));
    best = scores.indexOf(Math.max(...scores));
    if (FOLLOWED.size > 64) {
      FOLLOWED.clear();
    }
    FOLLOWED.set(key, best);
  }
  return best;
}

/** A herb at a stage, firm and still. */
const herbAt = (grow: number): PlantState => ({
  grow,
  open: 1,
  wilt: 0,
  bend: 0,
  swing: 0,
  day: 0,
  year: 0,
  light: null,
  catch: null,
});

/**
 * The way water takes up a herb: along a root, up its stem and out to
 * the middle of a leaf.
 */
function herbWay(b: PlantBuild, st: PlantState): Way {
  const w = viewOf(b);
  const lay = layoutHerb(b, st);
  const i = followedLeaf(b);
  const leaf = lay.leaves[i]!;
  const bend = swayOf(b, st);
  const m = swayAt(w, lay, leaf.s, bend, SWAY_MOST);
  const mid = turned(leafMiddle(b, lay, i, st.wilt, st.light), m.angle);
  const root = (
    b.root.type === "tuber"
      ? drawTubers(w, b, st.grow, 1)
      : b.root.type === "bulb"
        ? drawRoots(
            w,
            [0, -b.root.bulb * w.k * 1.92],
            b.root,
            1,
            b.root.bulb * 0.3,
          )
        : drawRoots(w, [0, 0], b.root, 1, Math.max(b.stem.width, 0.2))
  ).way!;
  const n = 14;
  return {
    root,
    stem: [
      [0, 0],
      ...Array.from(
        { length: n },
        (_, j) => swayAt(w, lay, (leaf.s * (j + 1)) / n, bend, SWAY_MOST).to,
      ),
    ],
    leaf: [m.to, add(m.to, mid)],
  };
}

const add = (a: Vec, d: Vec): Vec => [a[0] + d[0], a[1] + d[1]];

// ----- Drawing ----------------------------------------------------------------------------

/** What an organ up close or cut is drawn from: its build, and its state value by value. */
interface OrganView extends PlantState {
  readonly organ: Organ;
  readonly section: boolean;
  readonly growing: boolean;
  readonly b: PlantBuild;
}

/** The whole each kept organ drawing was drawn with, by the drawing. */
const ORGAN_WHOLES = new WeakMap<object, Whole>();

/**
 * Whether an organ's view, by its props but its motions' values, reads
 * none of the plant's state: found the first time it is drawn.
 */
const STILL_VIEWS = new Map<string, boolean>();

/**
 * An organ up close or cut. Most of a plant's motions move none of it:
 * a leaf's section is the same in a wind, a wilt or a flower's opening.
 * A view that reads none of the plant's state is kept apart from the
 * render, so a drive the whole plant would show costs it nothing. One
 * that reads the state, a flower opening or a cactus's stem wilting,
 * is drawn with the render and keeps what does not move apart itself.
 */
function organOf(
  p: Props,
  organ: Organ,
  b: PlantBuild,
  st: PlantState,
  ctx: RenderContext | undefined,
): Whole {
  const draw = (
    v: OrganView,
    c: RenderContext | undefined,
    read: () => void = () => {},
  ): Whole => {
    if (v.section) {
      return sectionOf(
        p,
        v.organ,
        v.b,
        () => {
          read();
          return v.wilt;
        },
        c,
        () => {
          read();
          return v.day;
        },
        () => {
          read();
          // A flower whose pollen is followed stays in flower.
          return v.growing ? v.grow : v.pollen === undefined ? 3 : 0;
        },
        () => {
          read();
          return v.pollen;
        },
      );
    }
    // Read field by field, as the drawing asks for each.
    const field = <K extends keyof PlantState>(k: K): PlantState[K] => {
      read();
      return v[k];
    };
    const state: PlantState = {
      get grow() {
        return field("grow");
      },
      get open() {
        return field("open");
      },
      get wilt() {
        return field("wilt");
      },
      get bend() {
        return field("bend");
      },
      get swing() {
        return field("swing");
      },
      get day() {
        return field("day");
      },
      get year() {
        return field("year");
      },
      get catch() {
        return field("catch");
      },
      get light() {
        return field("light");
      },
      ...(v.climb === undefined
        ? {}
        : {
            get climb() {
              read();
              return v.climb!;
            },
          }),
      ...(v.scatter === undefined
        ? {}
        : {
            get scatter() {
              read();
              return v.scatter ?? 0;
            },
          }),
      ...(v.pollen === undefined
        ? {}
        : {
            get pollen() {
              read();
              return v.pollen ?? 0;
            },
          }),
      ...(v.scent === undefined
        ? {}
        : {
            get scent() {
              read();
              return v.scent ?? 0;
            },
          }),
      ...(v.prune === undefined
        ? {}
        : {
            get prune() {
              read();
              return v.prune ?? 0;
            },
          }),
    };
    return drawOrgan(v.organ, v.b, state, v.growing, c);
  };
  const view: OrganView = {
    ...st,
    organ,
    section: p.section ?? false,
    growing: p.grow !== undefined,
    b,
  };
  // By its props but its motions' values: which are given counts, as a
  // seed's "grow" given germinates it.
  const given: Record<string, unknown> = { ...p };
  for (const m of MOTIONS) {
    given[m] = p[m] !== undefined;
  }
  const key = JSON.stringify(given);
  if (ctx === undefined) {
    return draw(view, ctx);
  }
  let still = STILL_VIEWS.get(key);
  if (still === undefined) {
    // Found by drawing it once with nothing kept, so that from its first
    // frame a view is drawn one way.
    let reads = false;
    draw(view, undefined, () => {
      reads = true;
    });
    still = !reads;
    if (STILL_VIEWS.size > 256) {
      STILL_VIEWS.clear();
    }
    STILL_VIEWS.set(key, still);
  }
  if (!still) {
    return draw(view, ctx);
  }
  const els = keptPart("organ", view, ctx, (v, c) => {
    const whole = draw(v, c);
    ORGAN_WHOLES.set(whole.els, whole);
    return whole.els;
  });
  return ORGAN_WHOLES.get(els) ?? draw(view, ctx);
}

/** A plant without its water's lenses, its roots shown, by which they are placed. */
const dry = (p: Props): Props => ({
  ...p,
  water: undefined,
  stomata: undefined,
  roots: true,
});

function wholeOf(
  p: Props,
  b: PlantBuild,
  st: PlantState,
  ctx: RenderContext | undefined,
): Whole {
  if (p.organ !== undefined) {
    return organOf(p, p.organ, b, st, ctx);
  }
  const roots = p.roots ?? p.water !== undefined;
  const whole = formOf(b, st, roots, ctx, p.open !== undefined);
  if (p.water !== undefined && st.climb !== undefined) {
    const way =
      b.form === "tree"
        ? treeWay(b, st)
        : b.form === "shrub"
          ? shrubWay(b, st)
          : (whole.way ?? herbWay(b, st));
    const water = drawWater(way, bounds(dry(p)), st.climb);
    return {
      els: [...whole.els, ...water.els],
      pts: whole.pts,
      anchors: { ...whole.anchors, ...water.anchors },
    };
  }
  // Its first stages, too small to read at the grown plant's scale, inset.
  const box = bounds(p);
  const k = HEIGHT / b.size;
  // An aquatic grows its year from its rhizome, which shows at its size.
  // A pseudostem herb grows from a sucker, tall enough to read.
  const shown =
    st.grow < 4 && b.form !== "aquatic" && b.form !== "pseudostem"
      ? insetShown(b, st, box, k, roots)
      : 0;
  if (shown <= 0) {
    return whole;
  }
  const inset = drawInset(b, st, box, k, roots, shown);
  // While the lens shows, what the plant draws too small to read is no
  // part to point at, but what the lens shows is.
  const faint = unread(
    whole,
    LEGIBLE * (box[3] - box[1]),
    small(b, st.grow, box, k, roots),
  );
  const lensBoxes = boxesOfKeys(inset.els);
  const shows = new Set([
    ...[...lensBoxes].filter(([, b]) => b !== undefined).map(([k]) => k),
    ...Object.keys(inset.anchors),
  ]);
  const unseen = new Set([...faint].filter((name) => !shows.has(name)));
  // A part the plant draws too faint to read is the lens's where it
  // shows one of that name, as a seedling's roots.
  const anchors = { ...inset.anchors };
  for (const [name, at] of Object.entries(whole.anchors)) {
    if (!faint.has(name)) {
      anchors[name] = at;
    }
  }
  // And a name both draw is the lens's, so that a label to the soil
  // points at the lens's soil, not between it and the ground.
  const plant = boxesOfKeys(whole.els);
  const parts: Record<string, Rect> = {};
  for (const [name, b] of lensBoxes) {
    if (b !== undefined && plant.has(name)) {
      parts[name] = b;
    }
  }
  return {
    els: [...whole.els, ...inset.els],
    pts: [...whole.pts, ...inset.pts],
    anchors,
    unseen,
    parts,
  };
}

/** Places, not parts: a plant has a foot and a top at every stage. */
const PLACES = new Set(["base", "top"]);

/**
 * The names of a plant's parts it draws too small to read: a keyed
 * part none of whose drawing spans `legible` units, and a point on no
 * drawing of its own, while the whole plant is `tiny`.
 */
function unread(whole: Whole, legible: number, tiny: boolean): Set<string> {
  const reach = reachOfKeys(whole.els);
  const out = new Set<string>();
  for (const name of [...reach.keys(), ...Object.keys(whole.anchors)]) {
    const span = reach.get(name);
    if (!PLACES.has(name) && (span === undefined ? tiny : span < legible)) {
      out.add(name);
    }
  }
  return out;
}

/**
 * Each key in a drawing, and the most any element so keyed spans: the
 * longer side of its box, less what a window clips away, as a lens's.
 */
function reachOfKeys(els: readonly Element[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const [key, b] of boxesOfKeys(els)) {
    out.set(key, b === undefined ? 0 : Math.max(b[2] - b[0], b[3] - b[1]));
  }
  return out;
}

type Rect = [number, number, number, number];

/** Each key in a drawing, and the box of what it draws, less what a window clips away. */
function boxesOfKeys(els: readonly Element[]): Map<string, Rect | undefined> {
  const out = new Map<string, Rect | undefined>();
  const visit = (e: Element, m: Matrix, window?: Rect): Rect | undefined => {
    const at = multiply(m, placement(e));
    let inside = window;
    if (e.kind === "group" && Array.isArray(e.clip) && e.clip.length === 4) {
      const [x0, y0, x1, y1] = e.clip as readonly number[];
      const [p, q] = [apply(at, x0!, y0!), apply(at, x1!, y1!)];
      const own: Rect = [
        Math.min(p[0], q[0]),
        Math.min(p[1], q[1]),
        Math.max(p[0], q[0]),
        Math.max(p[1], q[1]),
      ];
      // Windows that do not meet leave nothing to see.
      inside =
        window === undefined
          ? own
          : (cut(own, window) ?? [Infinity, Infinity, -Infinity, -Infinity]);
    }
    let box: Rect | undefined;
    const take = (b: Rect | undefined): void => {
      if (b !== undefined) {
        box =
          box === undefined
            ? b
            : [
                Math.min(box[0], b[0]),
                Math.min(box[1], b[1]),
                Math.max(box[2], b[2]),
                Math.max(box[3], b[3]),
              ];
      }
    };
    if (e.kind === "group") {
      for (const c of e.children) {
        take(visit(c, at, inside));
      }
    } else if (e.kind === "path" && typeof e.d !== "string") {
      for (const sub of e.d) {
        for (let i = 0; i < sub.pts.length; i += 2) {
          const [x, y] = apply(at, sub.pts[i]!, sub.pts[i + 1]!);
          take([x, y, x, y]);
        }
      }
      if (box !== undefined && inside !== undefined) {
        box = cut(box, inside);
      }
    }
    if (e.key !== undefined) {
      const was = out.get(e.key);
      const b = box;
      out.set(
        e.key,
        was === undefined
          ? b
          : b === undefined
            ? was
            : [
                Math.min(was[0], b[0]),
                Math.min(was[1], b[1]),
                Math.max(was[2], b[2]),
                Math.max(was[3], b[3]),
              ],
      );
    }
    return box;
  };
  for (const e of els) {
    visit(e, IDENTITY);
  }
  return out;
}

/** Where two boxes overlap, or undefined where they do not. */
function cut(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): [number, number, number, number] | undefined {
  const o: [number, number, number, number] = [
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
    Math.min(a[2], b[2]),
    Math.min(a[3], b[3]),
  ];
  return o[0] <= o[2] && o[1] <= o[3] ? o : undefined;
}

/** The whole plant by its form, without the lens over its first stages. */
function formOf(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
  flowering = false,
): Whole {
  if (floats(b)) {
    // Its rare flower is drawn when a story opens it.
    return drawFloating(b, st, flowering);
  }
  switch (b.form) {
    case "tree":
      return drawTree(b, st, roots, ctx);
    case "shrub":
      return drawShrub(b, st, roots, ctx);
    case "fern":
      return drawFern(viewOf(b), b, st, roots, ctx);
    case "moss":
      return drawMoss(viewOf(b), b, st, roots, ctx);
    case "cactus":
      return drawCactus(viewOf(b), b, st, roots, ctx);
    case "grass":
      return drawGrass(viewOf(b), b, st, roots, ctx);
    case "aquatic":
      return drawAquatic(b, st, roots, ctx);
    case "rosette":
      return drawRosette(b, st, roots);
    case "pseudostem":
      return drawPseudostem(b, st, roots);
    case "kelp":
      return drawKelp(b, st);
    case "epiphyte":
      return drawEpiphyte(b, st);
    case "vine":
      return drawVine(b, st, roots);
    case "scapose":
      return drawScapose(b, st, roots);
    default:
      return drawHerb(b, st, roots, ctx);
  }
}

/** Props that move a plant without changing what parts it has. */
const MOTIONS = [
  "grow",
  "open",
  "wilt",
  "sway",
  "wind",
  "days",
  "year",
  "season",
  "light",
  "catch",
  "scatter",
  "runner",
  "pollen",
  "scent",
  "prune",
  "nitrogenShort",
  "ironShort",
  "waterlogged",
  "water",
  "stomata",
] as const;

/** The organs a form's drawing does not cut, and why. */
const UNCUT: Readonly<
  Partial<Record<PlantForm, Partial<Record<Organ, string>>>>
> = {
  aquatic: {
    stem: `a water lily's stem is its rhizome, in the mud, and is not cut here`,
    flower: `an aquatic's flower is not cut here: its many carpels sunk in the receptacle are unmeasured; leave "section" out to draw the flower whole`,
    seed: `an aquatic's seed is not cut here: its store (a perisperm) is unmeasured; leave "section" out to draw the seed whole`,
  },
  fern: {
    leaf: `a fern's frond is not cut here; leave "section" out to lay the frond out whole`,
    stem: `a fern's stem is its rhizome, at the ground, and is not cut here`,
  },
  moss: {
    stem: `a moss's stem is not cut here`,
  },
  cactus: {
    leaf: `a cactus's leaves are its spines, too fine to cut here, and its stem does a leaf's work; leave "section" out to see an areole and its spines`,
    flower: `a cactus's flower is not cut here; leave "section" out to see the flower whole`,
    seed: `a cactus's seed is not cut here, its inside unmeasured; leave "section" out to see the seed whole`,
  },
  grass: {
    flower: `a grass's flowers, its spikelets, are not cut here; leave "section" out to see the spikelets whole`,
  },
  epiphyte: {
    stem: `an epiphyte's stem is short and hidden in its leaves' sheaths, and is not cut here; give "organ": "root" to cut an aerial root across, or "leaf"`,
    flower: `an orchid's flower is not cut here: its inferior ovary's tissues are unmeasured; leave "section" out to see the flower whole, its column magnified`,
    seed: `an orchid's dust seed is not cut here: its seed coat is one layer of cells round an embryo with no endosperm, drawn whole up close; leave "section" out`,
  },
  rosette: {
    stem: `a rosette is stemless: its stem is a short stump at the ground, hidden in its leaves' sheathing bases, and is not cut here`,
    flower: `a rosette's flower is not cut here: its ovary inside the tube is unmeasured; leave "section" out to see the flower whole`,
    seed: `a rosette's seed is not cut here, its inside unmeasured; leave "section" out to see the seed whole`,
  },
  pseudostem: {
    flower: `a pseudostem herb's flower is not cut here: its inferior ovary's tissues are unmeasured; leave "section" out to see the flowers whole`,
    seed: `a pseudostem herb's seed is not cut here, its inside unmeasured; leave "section" out to see the seed whole`,
  },
  vine: {
    leaf: `a pitcher plant's leaf blade is not cut here, its tissues unmeasured; give "organ": "pitcher" to cut its pitcher's wall, or leave "section" out to see the leaf whole, its tendril and pitcher`,
    stem: `a vine's climbing stem is not cut here, its tissues unmeasured; give "organ": "pitcher" to cut a pitcher's wall`,
    flower: `a pitcher plant's flower is not cut here, its ovary's tissues unmeasured; leave "section" out to see the flower whole`,
    seed: `a pitcher plant's seed is not cut here: it is a thread a fifth of a millimeter across, its small embryo unmeasured; leave "section" out to see the seed whole`,
    root: `a pitcher plant's root tip is not cut here, its tissues unmeasured; give "organ": "pitcher" to cut a pitcher's wall`,
  },
  shrub: {
    stem: `a shrub's cane is not cut here: its wood and bark are unmeasured; leave "section" out to see the shrub whole`,
    flower: `a shrub's flower is not cut here: its ovary sunk in the flower's cup (a rose's hypanthium, a blueberry's inferior ovary) is unmeasured; leave "section" out to see the flower whole`,
  },
};

/**
 * An organ cut. A cut refused for want of measures says what else of
 * the species is cut, so it names only what is.
 */
function sectionOf(
  p: Props,
  organ: Organ,
  b: PlantBuild,
  wilt: () => number = () => 0,
  ctx?: RenderContext,
  day: () => number = () => 0,
  grow: () => number = () => 3,
  pollen: () => number | undefined = () => undefined,
): Whole {
  try {
    return cutOf(organ, b, wilt, ctx, day, grow, pollen);
  } catch (err) {
    if (err instanceof RenderError && err.prop === "section") {
      // Asked for a root, how the plant drinks may be what was meant.
      const drinks =
        organ === "root" && isBroad(b) && !probing
          ? `; or, to follow water in at its root hairs and up the plant, give "water" (0 to 1) and leave "organ" and "section" out`
          : "";
      throw new RenderError(
        `${err.message}${cutInstead(p, organ)}${drinks}`,
        "section",
      );
    }
    throw err;
  }
}

/** The fruits cut from their flower on, `grow` 0 to 3, and what each grows from. */
const TRUE_FRUIT: Readonly<Record<string, string>> = {
  pome: "an apple's kind of fruit from the flower's cup round its ovary",
  accessory:
    "a strawberry's kind of fruit from the dome its flower's pistils stand on",
};

/** The organs a section may cut, and how a message names each of a species. */
const CUTS: readonly Organ[] = [
  "leaf",
  "stem",
  "flower",
  "seed",
  "root",
  "spores",
  "petiole",
  "fruit",
  "stipe",
  "blade",
  "holdfast",
  "apex",
  "pitcher",
];

function cutCalled(organ: Organ, b: PlantBuild): string {
  switch (organ) {
    case "stem":
      return b.form === "tree"
        ? "its trunk"
        : b.form === "pseudostem"
          ? "its pseudostem"
          : "its stem";
    case "fruit":
      return b.form === "pseudostem" ? "a finger" : "its fruit";
    case "root":
      return b.form === "epiphyte" ? "an aerial root" : "a root tip";
    case "spores":
      return b.form === "moss"
        ? "its capsule"
        : b.form === "kelp"
          ? "a sporophyll's sorus"
          : "a sorus";
    case "stipe":
      return "a stipe";
    case "blade":
      return "a blade";
    case "petiole":
      return "a leaf stalk";
    case "pitcher":
      return "a pitcher's wall";
    case "leaf":
      return b.leaf.kind === "needle"
        ? "a needle"
        : b.leaf.kind === "frond"
          ? "its frond"
          : "its leaf";
    default:
      return `its ${organ}`;
  }
}

/** Props that do not change what of a species is cut. */
const UNCUT_PROPS = [
  ...MOTIONS,
  "organ",
  "section",
  "roots",
  "outline",
  "mood",
] as const;

const CUTTABLE = new Map<string, readonly (readonly [Organ, string])[]>();
let probing = false;

/** The organs this species is cut through, as a message names them. */
function cuttable(p: Props, but: Organ | "fruit"): readonly string[] {
  const still: Record<string, unknown> = { ...p };
  for (const k of UNCUT_PROPS) {
    delete still[k];
  }
  const key = JSON.stringify(still);
  let out = CUTTABLE.get(key);
  if (out === undefined) {
    probing = true;
    try {
      out = CUTS.flatMap((organ) => {
        try {
          const b = buildOf(props.parse({ ...still, organ, section: true }));
          cutOf(organ, b);
          return [
            [organ, `${cutCalled(organ, b)} ("organ": "${organ}")`],
          ] as const;
        } catch (err) {
          if (err instanceof RenderError) {
            return [];
          }
          throw err;
        }
      });
    } finally {
      probing = false;
    }
    if (CUTTABLE.size > 64) {
      CUTTABLE.clear();
    }
    CUTTABLE.set(key, out);
  }
  return out.filter(([o]) => o !== but).map(([, said]) => said);
}

/**
 * The end of a refused cut's message: what else of this species is cut,
 * after the refusal's own way out, or in its place where it has none, as
 * a stem has no whole to draw instead.
 */
function cutInstead(p: Props, organ: Organ | "fruit"): string {
  if (probing) {
    return "";
  }
  const others = cuttable(p, organ);
  const list =
    others.length < 2
      ? others.join("")
      : `${others.slice(0, -1).join(", ")} or ${others.at(-1)!}`;
  const whole = organ !== "stem" && organ !== "root" && organ !== "petiole";
  if (list === "") {
    return whole
      ? ""
      : `; nothing else of it is cut here: leave "organ" and "section" out to draw the whole plant`;
  }
  return whole ? `, or cut ${list}` : `; cut ${list} instead`;
}

/**
 * An organ cut, by the organ and the plant's form. `wilt` is asked only
 * by a cut a wilt changes, a cactus's stem or a rosette's leaf, and
 * `day` only by a rosette's leaf, whose stomata and acid keep CAM's
 * hours, and `grow` only by a fruit cut from its flower on, so a kept
 * cut of another holds through each.
 */
function cutOf(
  organ: Organ,
  b: PlantBuild,
  wilt: () => number = () => 0,
  ctx?: RenderContext,
  day: () => number = () => 0,
  grow: () => number = () => 3,
  pollen: () => number | undefined = () => undefined,
): Whole {
  if (b.form === "kelp") {
    return kelpCut(organ, b);
  }
  const alga = KELP_ORGANS.find((o) => o === organ);
  if (alga !== undefined) {
    throw new RenderError(
      `a kelp's ${alga} is cut here, and this plant has none`,
      "section",
    );
  }
  if (organ === "pitcher") {
    return pitcherWallSection(b);
  }
  if (organ === "root" && b.form !== "vine") {
    return b.form === "epiphyte" ? aerialRootSection(b) : rootTipSection(b);
  }
  if (floats(b)) {
    return floatingCut(organ, b);
  }
  const unmeasured = UNCUT[b.form]?.[organ];
  if (unmeasured !== undefined) {
    throw new RenderError(unmeasured, "section");
  }
  if (organ === "leaf" && b.form === "rosette") {
    return rosetteLeafSection(b, wilt(), day());
  }
  if (b.form === "pseudostem") {
    return pseudostemCut(organ, b);
  }
  if (organ === "fruit") {
    if (b.fruit.type === "pome") {
      return drawPomeCut(b, grow(), pollen());
    }
    if (b.fruit.type === "accessory") {
      return drawAccessoryCut(b, grow());
    }
    if (b.fruit.type === "berry" && b.fruit.locules > 0) {
      return drawBerryCut(b);
    }
    throw new RenderError(
      `a fruit is not cut here; leave "section" out to draw the fruit whole`,
      "section",
    );
  }
  if (organ === "tuber") {
    throw new RenderError(
      `a tuber is not cut here, its tissues unmeasured; leave "section" out to draw the tuber whole, its eyes in their spiral`,
      "section",
    );
  }
  if (organ === "seed" && b.seed.coiled) {
    throw new RenderError(
      `this seed is not cut here: its embryo lies coiled in its endosperm, which is unmeasured; leave "section" out to draw the seed whole`,
      "section",
    );
  }
  if (
    organ === "seed" &&
    (TRUE_FRUIT[b.fruit.type] !== undefined || b.flower.type === "ligulate")
  ) {
    throw new RenderError(
      `this seed is not cut here: its coat and the wall round it are unmeasured; leave "section" out to draw the seed whole`,
      "section",
    );
  }
  if (organ === "flower" && TRUE_FRUIT[b.fruit.type] !== undefined) {
    throw new RenderError(
      `this flower is cut as the first stage of its fruit: give "organ": "fruit" with "section": true and "grow": 0`,
      "section",
    );
  }
  if (
    organ === "flower" &&
    (b.flower.type === "rotate" || b.flower.type === "ligulate")
  ) {
    throw new RenderError(
      b.flower.type === "rotate"
        ? `a wheel-shaped flower is not cut here, its ovary unmeasured; leave "section" out to draw the flower whole, its anthers in a cone`
        : `a head of straps is not cut here; leave "section" out to draw the head, one of its flowers taken out beside it`,
      "section",
    );
  }
  if (organ === "spores") {
    return b.form === "moss" ? capsuleSection(b) : sorusSection(b);
  }
  if (organ === "leaf" && b.form === "moss") {
    return lamellaeSection(b);
  }
  if (organ === "leaf" && b.leaf.kind === "trap") {
    return trapSection(b);
  }
  if (organ === "leaf" && b.leaf.kind === "needle") {
    return needleSection(b);
  }
  if (organ === "seed" && b.seed.wing > 0) {
    throw new RenderError(
      `a conifer's seed is not cut here: its store, the female gametophyte round its embryo, is unmeasured; leave "section" out to draw the winged seed whole`,
      "section",
    );
  }
  if (organ === "flower" && b.flower.type === "cone") {
    throw new RenderError(
      `a cone is not cut here; leave "section" out to draw the cones whole`,
      "section",
    );
  }
  if (organ === "petiole") {
    return petioleSection(b);
  }
  if (organ === "leaf" && b.leaf.anatomy?.stomata === "upper") {
    return floatingLeafSection(b);
  }
  if (organ === "stem" && b.form === "cactus") {
    return cactusStemSection(b, wilt(), ctx);
  }
  if (b.form === "grass") {
    switch (organ) {
      case "leaf":
        return grassLeafSection(b);
      case "stem":
        return b.stem.anatomy?.bundles === "ring" &&
          b.stem.anatomy.hollow === true
          ? hollowCulmSection(b)
          : grassStemSection(b);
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
  const whole = wholeOf(p, b, stateOf(p, b), ctx);
  drew(drawnKey(p, ctx), whole);
  const { els } = whole;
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

/** A kelp grown and still, the state its box is taken in. */
const kelpState: PlantState = {
  grow: 6,
  open: 1,
  wilt: 0,
  bend: 0,
  swing: 0,
  day: 0,
  year: 0,
  light: null,
  catch: null,
};

/** The ways a plant bends that its box is taken over: none without wind. */
const bendsIn = (wind: number): readonly number[] =>
  wind === 0 ? [0] : [-1, 0, 1];

/** The box of the plant grown, wilted or not, in fruit, swaying either way: it holds still whatever the plant does. */
function bounds(p: Props): readonly [number, number, number, number] {
  if (p.water !== undefined) {
    return waterBox(bounds(dry(p)));
  }
  const b = buildOf(p);
  const key = JSON.stringify({
    b,
    organ: p.organ,
    section: p.section,
    roots: p.roots,
    wind: p.wind,
    grow:
      p.organ === "seed" || p.organ === "spores" || p.organ === "fruit"
        ? p.grow !== undefined
        : null,
    ...(p.pollen === undefined ? {} : { pollen: true }),
  });
  let box = BOUNDS.get(key);
  if (box === undefined) {
    if (p.organ !== undefined) {
      box = p.section
        ? boxOf(
            sectionOf(
              p,
              p.organ,
              b,
              undefined,
              undefined,
              undefined,
              undefined,
              () => p.pollen,
            ).pts,
            0.05,
          )
        : organBounds(p.organ, b, p.grow !== undefined);
    } else if (b.form === "scapose") {
      box = boxOf(scaposePoints(b, p.roots ?? false, p.wind));
    } else if (b.form === "tree") {
      box = treeBounds(b, p.roots ?? false, p.wind);
    } else if (b.form === "kelp") {
      // Its water and rock are drawn to hold its grown fronds swaying
      // either way, so the grown kelp's box is every stage's.
      box = boxOf(formOf(b, kelpState, false, undefined).pts);
    } else if (floats(b)) {
      box = boxOf(floatingPoints(b, p.wind));
    } else if (b.form !== "herb") {
      const pts: Vec[] = [];
      // Only the states that draw it otherwise: an aquatic neither
      // sways nor wilts, and a cactus does not sway, so each would be
      // drawn again the same.
      const wilts = b.form === "aquatic" ? [0] : [0, 1];
      const bends =
        b.form === "aquatic" ||
        b.form === "cactus" ||
        b.form === "rosette" ||
        b.form === "vine"
          ? [0]
          : bendsIn(p.wind);
      // A pseudostem herb's bunch rises from its middle before it hangs,
      // and its follower grows on after the bunch has ripened.
      const grows = (bend: number): readonly number[] =>
        b.form === "pseudostem"
          ? [3.9, 4.15, 4.3, 4.45, 4.6, 5, 6]
          : bend === 0
            ? [5, 6]
            : [5];
      for (const wilt of wilts) {
        for (const bend of bends) {
          for (const grow of grows(bend)) {
            const st: PlantState = {
              grow,
              open: 1,
              wilt,
              bend: bend * p.wind,
              swing: 0,
              day: 0,
              year: 0,
              light: null,
              catch: null,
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
      // A leaf or the ground the same in two states is drawn once.
      const drawn = new Map<string, Drawn>();
      for (const wilt of [0, 1]) {
        for (const bend of bendsIn(p.wind)) {
          for (const grow of bend === 0 ? [4.5, 4.75, 5, 6] : [5]) {
            for (const day of grow < 5 ? days : [0]) {
              const st: PlantState = {
                grow,
                open: 1,
                wilt,
                bend: bend * p.wind,
                swing: 0,
                day,
                year: 0,
                light: null,
                // A trap with its prey on it.
                catch: b.leaf.kind === "trap" ? 0 : null,
              };
              // A sway moves only the stem's points: the rest are taken
              // unbent, as they stand at bend 0 in this state, which is
              // drawn too.
              pts.push(
                ...(bend === 0
                  ? drawHerb(b, st, p.roots ?? false, undefined, drawn).pts
                  : stemShape(viewOf(b), layoutHerb(b, st), swayOf(b, st))),
              );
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
  return { ...nowOf(p, ctx).anchors };
}

/**
 * The plants last drawn, by `drawnKey`, the newest last: a few, so that
 * plants side by side, whose renders a frame keeps, do not each draw the
 * other out between their render and their anchors.
 */
const DRAWN = new Map<string, Whole>();

/** Keeps a plant's drawing for its anchors and parts. */
function drew(key: string, whole: Whole): Whole {
  DRAWN.delete(key);
  DRAWN.set(key, whole);
  if (DRAWN.size > 8) {
    DRAWN.delete(DRAWN.keys().next().value!);
  }
  return whole;
}

/**
 * What names a plant's drawing: its props, and whether it is drawn in
 * a frame, where its parts are kept apart through the context. It reads
 * nothing else of the context, so a frame's anchors and parts are its
 * render's drawing.
 */
const drawnKey = (p: Props, ctx: RenderContext | undefined): string =>
  `${ctx === undefined ? "alone" : "framed"}\u0000${JSON.stringify(p)}`;

/**
 * The plant as drawn now: its render's drawing, which its anchors, its
 * parts and what it leaves out are read from. Drawn again only when
 * nothing drew it with these props, as when a frame takes its render
 * kept from an earlier one: anchors that drew it again each frame took
 * three fifths of a water lily's frame as it opened.
 */
function nowOf(p: Props, ctx: RenderContext | undefined): Whole {
  const key = drawnKey(p, ctx);
  const kept = DRAWN.get(key);
  if (kept !== undefined) {
    return kept;
  }
  const b = buildOf(p);
  return drew(key, wholeOf(p, b, stateOf(p, b), ctx));
}

/** The names a drawing shows: the keys of what it draws and its anchors, but what is too small to read. */
function namesIn(w: Whole): Set<string> {
  const out = new Set(Object.keys(w.anchors));
  for (const [name, span] of reachOfKeys(w.els)) {
    if (span > 0) {
      out.add(name);
    }
  }
  for (const name of w.unseen ?? []) {
    out.delete(name);
  }
  return out;
}

const STAGES = new Map<string, ReadonlyMap<string, readonly number[]>>();

/** Each name the whole plant shows at some stage at rest, and those stages. */
function stagesOf(
  p: Props,
  ctx: RenderContext | undefined,
): ReadonlyMap<string, readonly number[]> {
  const still: Record<string, unknown> = { ...p };
  for (const m of MOTIONS) {
    delete still[m];
  }
  const key = JSON.stringify(still);
  let out = STAGES.get(key);
  if (out === undefined) {
    const at = new Map<string, number[]>();
    for (let g = 0; g <= 6; g++) {
      let names: Set<string>;
      try {
        const q = props.parse({ ...still, grow: g });
        const b = buildOf(q);
        names = namesIn(wholeOf(q, b, stateOf(q, b), ctx));
      } catch (err) {
        if (err instanceof RenderError) {
          continue;
        }
        throw err;
      }
      for (const name of names) {
        at.set(name, [...(at.get(name) ?? []), g]);
      }
    }
    out = at;
    if (STAGES.size > 64) {
      STAGES.clear();
    }
    STAGES.set(key, out);
  }
  return out;
}

/** Stages as a reader says them: "from grow 3", "at grow 0 to 2", "at grow 5". */
function stagesSaid(stages: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const g of stages) {
    const last = runs.at(-1);
    if (last?.[1] === g - 1) {
      last[1] = g;
    } else {
      runs.push([g, g]);
    }
  }
  return runs
    .map(([a, z]) =>
      z === 6 && a > 0
        ? `from grow ${a}`
        : a === z
          ? `at grow ${a}`
          : `at grow ${a} to ${z}`,
    )
    .join(" and ");
}

/**
 * The parts the whole plant draws at other stages but not at this one,
 * each with when it shows: a seed has no crown, and a lens shows a
 * seedling's parts only while the plant is too small to see whole.
 */
function absentOf(
  p: Props,
  ctx: RenderContext | undefined,
): Record<string, string> {
  if (p.organ === "flower" && !p.section) {
    const b = buildOf(p);
    if (b.flower.type !== "cucurbit") {
      return {};
    }
    // What a squash's flowers draw only at some moments up close.
    const st = stateOf(p, b);
    const phase = (st.scent ?? 0) - Math.floor(st.scent ?? 0);
    return {
      ...((st.pollen ?? 0) > 0
        ? {}
        : {
            pollen: `the pollen a bee brings onto the female flower's stigma is drawn with "pollen" above 0: give "pollen", 0 to 1`,
          }),
      ...(phase > 0
        ? {}
        : {
            scent: `the scent rising from the flowers is drawn between whole counts of "scent", a puff a count: animate "scent" from 0 to 1`,
          }),
    };
  }
  if (p.organ === "apex") {
    // What a shoot's tip up close draws only while it is pruned, or not.
    const cut = p.prune;
    const tipGone = `cut away with the tip once "prune" reaches 1: give "prune" below 1`;
    return {
      ...(cut === undefined
        ? {
            sugar: `the sugar the leaves send up the stem is drawn while a pruning is followed: give "prune", 0 to 2`,
          }
        : {
            lightRays: `the light is drawn on a shoot that is not pruned: leave "prune" out, and give "light"`,
          }),
      ...((cut ?? 0) > 0
        ? {}
        : {
            pruningCut: `the cut across the stem is drawn once the tip is cut: give "prune" above 0`,
          }),
      ...((cut ?? 0) >= 1
        ? {
            meristem: tipGone,
            youngLeaves: tipGone,
            leafPrimordia: tipGone,
            nuclei: tipGone,
          }
        : {}),
    };
  }
  if (p.organ !== undefined) {
    return {};
  }
  const herb = buildOf(p);
  const wet =
    (p.waterlogged ?? 0) > 0 || !yellows(herb)
      ? {}
      : {
          standingWater: `water stands on the soil round a herb only when its soil is waterlogged: give "waterlogged", 0 to 1`,
        };
  const whole = nowOf(p, ctx);
  const shown = namesIn(whole);
  const grow = stateOf(p, buildOf(p)).grow;
  const out: Record<string, string> = { ...wet };
  for (const [name, stages] of stagesOf(p, ctx)) {
    if (shown.has(name) || PLACES.has(name)) {
      continue;
    }
    out[name] =
      whole.unseen?.has(name) === true
        ? `at grow ${round2(grow)} the plant draws it too small to read, while a lens shows its first stages; it reads ${stagesSaid(stages)}`
        : `the plant draws it ${stagesSaid(stages)}, and grow is ${round2(grow)} here`;
  }
  return out;
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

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
    "A plant, built from its growth form and the organs every plant shares: root, stem, leaf, flower, fruit and seed. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: herb (a soft stem, its leaves along it or from its base, its flowers at its top or in the axils of its leaves), tree (a trunk, its limbs and a crown of leaf masses), grass (a jointed stem, leaves in two ranks of sheath and strap blade, spikelets in a tassel and an ear, brace roots), fern (a crown of fronds from a rhizome, sori under them), moss (a carpet of leafy shoots, sporophytes with capsules on setae), cactus (a ribbed column of water storage, spines in areoles, arms, flowers and fruit at the tips), aquatic (rooted in the mud from a rhizome, its leaves floating on long stalks, its flowers at the surface, its fruit drawn under), rosette (stemless, thick water-storing leaves toothed at their margins in a spiral at the ground, offsets round its base, a scape from its middle carrying a raceme of hanging tube flowers, then capsules), pseudostem (a giant herb with no wood: leaf sheaths rolled into a pseudostem over a corm, broad leaves torn along their veins, suckers round its base, a hanging inflorescence of hands of fingers under bracts; grow 0 is its planting sucker, 4 to 5 its flowering, 6 its ripe bunch as it dies back and its follower grows; it refuses year and season, and a seed where it sets none), kelp (a brown alga, not a plant: a holdfast on a rock, stipes forking into fronds with their blades on gas bladders, or one stipe under a single bulb, and sori; size is the depth it stands in; grow 0 to 3 its microscopic life in the lens, its fronds at the surface by 4, its canopy and sori by 5; sway is the swell's surge; it refuses wilt, year, season, days, light, roots and every plant organ, naming its own), epiphyte (growing on a tree's branch: fleshy leaves hanging in two ranks, aerial roots silvery with velamen, always drawn, an arching spike of orchid flowers, then a capsule; grow 0 to 3 in the lens its dust seed germinating with a fungus; it refuses sway, year, season and roots), vine (a climbing pitcher plant's: a rosette at the ground and a stem climbing a sapling, each leaf's midrib running on as a tendril to a pitcher, lower ones on the ground, upper ones hanging; a raceme of small apetalous flowers; grow 0 to 3 in the lens, climbing from 4, in flower at 5, a female's capsules split at 6; it refuses sway, year, season and light), or scapose (a stemless herb: leaves from its crown at the soil, flowers on leafless stalks, a head of straps ripening into a ball of fruits that fly, or flowers in cymes ripening into berries; runners along the ground). size: its height in centimeters. stem: width, color, hairs, nodes, climbs, bush (a short stem, its leaves rising steeply on long stalks at leaf rise, its flowers low among them); a cactus's ribs, ribDepth, areoles (cm apart), spines, spine (cm), spineColor, arms, armsAt; a rosette's offsets and offset (cm across), color (its scape's); a pseudostem's height (cm), corm (cm across), sheaths (across it), suckers, sucker (the tallest, cm), blotches and blotchColor; an epiphyte's length (cm), color (its spike's); a vine's width, color and nodes (the leaves up its climbing stem); a scapose herb's nodes (its leaves), color (its stalks') and runner (cm out to the new plant). leaf: kind (simple, compound, trap: two hinged lobes edged with cilia, trigger hairs inside, on a winged stalk; needle: a conifer's, in fascicles), length, width, widest (along it, 0 to 1), base (cuneate, rounded, cordate, auriculate, sheathing), apex (acute, acuminate, obtuse, rounded), margin (entire, serrate, lobed, wavy, runcinate: teeth pointing back to the base; palmate: lobes fanned from the base, veins to each), teeth, lobes, sinus, venation (pinnate, triple, parallel), veins, petiole, arrangement (alternate, spiral, opposite, basal), leaflets (pairs), leaflet, terminal (it ends in a leaflet), between (small leaflets between the pairs), tendrils, stipules, color, under, autumn; a trap's wing (its stalk's width), inner (its face's color), cilia, triggers (hairs a lobe), hair (cm), rise (degrees off the ground); a needle's fascicle (needles to a bundle), sheath (cm); an aquatic's wing (its round stalk's width) and canals (air canals in it); a rosette's, a pseudostem's, an epiphyte's and a vine's own measures, on their pages. flower: type (cup, head, pea, catkin, spikelet, cone, tube: a rosette's, with scape and raceme in cm), parts, length, color, inner, blotch, stamens, ovary, stigma, locules, ovules, closes (shuts at night), where (terminal, axillary), count, disc and florets (of a head), discColor, tracks (a young head follows the sun), spread (degrees: a cup opening flat, its sepals outside its petals), male and maleColor (a conifer's pollen cones; its seed cones are its flowers); bracted (a pseudostem's, on its page); orchid (an epiphyte's, its measures on its page); apetalous (a vine's, on its page); rotate (a herb's wheel of petals, joined by the share fused, its anthers in a cone, on a truss in cm); ligulate (a scapose herb's head of straps), with bracts and bract (cm); cucurbit (a squash's: male and female flowers apart on one plant, bells of five fused petals, the female's ovary swelling into the fruit; up close, organ flower draws one of each on the vine, the near half of each cut away: the male's anthers joined in a column, the female's ovary, style and stigma, nectar at their foot, and flight, an unseen path from the male's anthers to the female's stigma for a bee to ride, as place along). fruit: type (capsule, achenes, pod, acorn, ear, berry, cone, pome, accessory: the flower's receptacle swollen, its true fruits on it), length, width, color, seeds, cup, stalk, rows (an ear's), husk, inner; a cone's scales and unripe (its green color); a pseudostem's hands, fingers (on its largest hand) and peel (cm), seeds 0 where it sets none; a round berry's locules; a flying fruit's beak and pappus (cm). seed: length, width, color, germination (epigeal, hypogeal, bulb), cotyledons (1, 2, or a conifer's whorl of more), endosperm (true where it stores its food there), hilum, hull (the wall of an achene or acorn, micrometers), testa (the seed coat, micrometers), wing and wingColor (a conifer's seed's), aleurone (a grain's, micrometers), embryo (its share of the grain). root: type (taproot, fibrous, bulb, rhizome; tuber, with tubers, tuber and tuberWidth (cm), tuberColor, eyes and stolon (cm): tubers are stems, swollen at the tips of underground stems, drawn apart from the roots; aerial, an epiphyte's, with count, depth how far they hang, spread along the bark, tip and tipColor, its green tip's), depth, spread, bulb, nodules, brace (a grass's whorls of brace roots), anatomy (a root tip: diameter mm, cap µm, meristem, elongation and hairs mm from the tip, hairLength, cortex layers; an aerial root cut across: diameter, cortex, velamen µm, velamenLayers, exodermis µm, stele (its share of the radius), arches, flat). frond (a fern's): length, stipe (its share), width, pinnae (pairs), segments, count, color, under, scales. spores (a fern's or a moss's): size (µm), color, sorus (mm), sori, indusium (reniform, none), sporangium (µm), annulus, count, prothallus (mm), seta, capsule, capsuleWidth, capsuleColor, calyptra, teeth. thallus (a kelp's): its holdfast, stipes, blades, bladders and sori, on its page. pitcher (a vine's): its length, rim, lid, zones and glands, on its page. sex: male or female, a vine's (a male's raceme of more flowers, which fall; a female's ripening into capsules). trunk: width, clear (to the first limb), furrowed, color, upper (the upper bole's color, where it differs). crown: width, shape (spreading, oval, round, flat), limbs, tortuous (0 to 1). deciduous: true drops the leaves of a tree in winter. roots: true cuts the soil away to show them. Counts that rest on whole numbers: grow (0 seed, 1 the root out, 2 the shoot up, 3 its first leaves, 4 leafy, 5 in flower, 6 in fruit; a tree from seedling to grown; while the plant is too small to see whole, a lens shows its seed and seedling up close), open (of a flower, 0 to 1; a catkin has nothing to open and refuses it), days (a day a count, midday on whole numbers; a flower that closes shuts each night; on a rosette's leaf cut, CAM's hours: its stomata open by night, its vacuoles filling with malic acid), sway (a gust a count; wind, 0 to 1, how hard; a cactus and a rosette refuse it), light (-1 left, 0 above, 1 right: a herb's or a grass's leaves turn to face it and its top bends to it; up close, organ apex shows why), year (a year of a tree a count from midsummer; or season: summer, autumn, winter, spring), wilt (0 to 1), catch (a trap's prey, by its rule: 0 set, 1 a trigger hair touched once, remembered, nothing moves; 2 touched again within the half minute it remembers, so it snaps; 3 shut, its cilia a cage; 4 sealed round the prey; 5 digesting; 6 open again on the remains; on the whole plant the nearest trap, or up close). scatter (a ripe head's fruits taken by the wind: 0 whole, 1 the first away, 2 half gone, 3 a few left, 4 bare; on the whole plant or on organ fruit), runner (0 none, 1 out over the ground, 2 a new plant in leaf at its second node, 3 that plant rooted, 4 the runner withered and the plant on its own), pollen (a pome's flower cut open, from pollen landing on its stigmas to its ovules fertilized, 0 to 4, then grow on to the ripe seed: on figures/trees; a squash's flowers up close, 0 to 1, the grains a bee brings onto the stigma), scent (a squash's flowers up close, scent rising from both, a puff a count). What yellows a herb's leaves along its stem, each 0 to 1: nitrogenShort, the older, lower leaves first, whole, veins and all; ironShort, the young, upper leaves first, between their veins, which stay green; waterlogged, water standing on the soil (standingWater), the lower leaves yellowing and wilting. An aquatic neither sways nor wilts. mood: day, night (its flowers closed) or wilted. organ: leaf, flower, fruit or seed, drawn alone up close; grow 0 to 3 on a seed germinates it, on a cone grows it over its two seasons (0 at pollination, 1 a year on, 2 full size, 3 ripe and open, its winged seeds flying), and on a pome or an accessory fruit, with section, follows it from its flower (0 the flower cut, 1 the petals fallen, 2 swollen, 3 ripe); tuber, its eyes and lenticels; apex on a herb with two seed leaves and its leaves up a stem, not a rosette, its shoot's tip cut along: the meristem's dome, leaf primordia and two young leaves over it, the elongation zone below, a node with its leaf's stalk and a side bud, epidermis, cortex, procambium and pith, and auxin, made at the tip, down both flanks past the bud; with light from one side the auxin moves to the shaded flank, whose cells grow longer, so the shoot bends toward the light; prune, 0 to 2, cuts the tip away above the node (1), the sugar the tip drew up the stem going to the bud, which starts while the stem by it still holds auxin, then (2) the auxin drains down and the bud grows out into a shoot; spores on a fern or a moss, the sori or the capsules, grow 0 to 3 a spore growing; root, with section, a root tip cut along, or an epiphyte's aerial root across; pitcher on a vine, its lower pitcher whole beside the same pitcher cut down its middle (its waxy zone, digestive zone and fluid, its rim rolled in with its teeth, the nectar glands under its lid), its waxy surface (lunate cells under wax) and its glands under their hoods magnified; on a kelp blade (on its pneumatocyst, or a terminal bulb and its blades' bases), holdfast, apex (a frond's growing tip) and spores (a sporophyll's sori, or a blade's, one dropping off; grow 0 to 3 its life from zoospore to young sporophyte). section: true with organ cuts it, magnified: leaf (cuticle, upper epidermis, palisade, spongy mesophyll and its air spaces, chloroplasts, a vein with its xylem, phloem and bundle sheath, stomata and their guard cells, lower epidermis), stem (of a herb: epidermis, collenchyma, cortex, the ring of vascular bundles with xylem, cambium, phloem and fibers, pith or its hollow; of a tree, a young trunk, its rings at their measured width, twenty at most: bark, cambium, sapwood, heartwood, the yearly rings, rays, pores), flower (cut down its middle: tepals, stamens, ovary, locules, ovules, stigma; the receptacle of a head, its florets with their ovaries, anthers and chaff; the standard, wings, keel, calyx, the staminal tube of nine stamens with the free tenth, ovary, ovules, style and stigma), seed (seed coat, cotyledons or endosperm and embryo, the axis of the embryo, radicle and plumule, hilum, the pericarp of an achene or acorn); a trap's lobes (outer and inner epidermis, mesophyll, digestive glands, a trigger hair on its sensory cells); a needle (epidermis, hypodermis, folded mesophyll, resin canals and their epithelium, sunken stomata, endodermis, transfusion tissue, two bundles); a floating leaf, its stomata on top; fruit: a pome's core (its ovary) in the flesh of the flower's cup, an accessory fruit's receptacle with a bundle to every achene, a round berry's locules; petiole, an aquatic's leaf stalk across its air canals; a pseudostem's stem (its sheaths, their air chambers, the peduncle at the middle, diaphragms, laticifers), fruit (a finger: peel, pulp, locules, aborted ovules) and leaf (a hypodermis under each epidermis); a kelp's stipe (meristoderm, cortex, medulla, and the trumpet hyphae, its sieve elements, where they meet; a hollow stipe under its bulb round its gas-filled cavity, the solid lower stipe beside it) and blade; a vine's pitcher (its wall through its digestive zone at its true proportions: fluid, cuticle, inner epidermis, digestive glands sunk in pits under hoods at the vascular bundles' ends, mesophyll with spirally thickened cells, outer epidermis with stomata; one gland's head cells, second and third layers magnified). A section refuses an organ its species has no measures for, and names what of the species is cut. A part is named only while it is drawn to read: under the lens, the seedling's; a name for one not drawn yet is refused with the stage it shows at. Anchors: base, stem, top, leaf, flower, roots; on a tree, trunk and crown; up close: blade, midrib, rachis, tip, disc, ray, tepal, pistil, standard, keel, pod, capsule, achene, seeds, radicle, shoot, cotyledons, firstLeaves; cut: each part named above. Keyed parts: stem, leaves (leavesNear in front of the stem), blade, petiole, veins, rachis, leaflets, tendrils, stipules, cane, flower or flowers, outerTepal, innerTepal, blotch, filament, anther, ovary, stigma, head, rays, discFlorets, openFlorets, bracts, standard, wings, keel, calyx, pedicel, fruit, pod, capsule, seeds, cotyledons, seed, radicle, roots, nodules, bulb, tunic, basalPlate, soil, ground; on a tree, trunk, limbs, crown, falling; up close: midrib, catkins, femaleFlower, acorns, nut, cup, achene, openPod, hypocotyl, epicotyl, firstLeaves, hilum; a tuber plant's seedTuber, sprouts, buriedStem, stolons, tubers, up close tuber, eyes, lenticels; a wheel flower's corolla, throat, anthers; a pome's hypanthium, core, carpels, style, kingBloom, windfalls (its pollen's and ovule's on figures/trees); an accessory fruit's receptacle, pistils, achenes; a berry's pericarp, gel; a scapose herb's crown, scape, clock, pappus, beak, achenes, flying, strapFlorets, floret, ligule, runners, daughterPlant, daughterRoots; a trap's trap, lobe, trapFace, triggerHairs, cilia, glands, prey, remains; a conifer's upperBark, fascicles, needles, sheath, pollenCones, seedCones, seedCone, scales, umbo, wing; an aquatic's mud, water, waterSurface, rhizome, scars, underside, peduncle, coil, petal, sepal; a squash's maleFlower, femaleFlower, corolla, anthers, style, nectar, pollen, scent, flight; a shoot tip's meristem, leafPrimordia, youngLeaves, epidermis, cortex, procambium, pith, nuclei, auxin, petiole, sideBud, lightRays (not pruned), sugar and pruningCut (pruned), anchors elongationZone, shadedSide, litSide, node, tip; a rosette's, a pseudostem's, a kelp's, an epiphyte's and a vine's, on their pages; cut, under section: each part named above.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  render: (p: Props, ctx) => render(p, ctx),
  anchors: (p: Props, ctx) => anchorsOf(p, ctx),
  absent: (p: Props, ctx) => absentOf(p, ctx),
  parts: (p: Props, ctx) => ({ ...nowOf(p, ctx).parts }),
  bounds: (p: Props) => bounds(p),
});
