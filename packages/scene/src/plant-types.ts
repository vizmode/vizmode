/**
 * Plant's build, resolved: what a species and a node's props make of
 * each organ, in centimeters (tissue in micrometers), with every
 * default filled in (plant.ts). The organs' drawings read these.
 */

import type { Blade } from "./plant-geom.ts";

export const PLANT_FORMS = [
  "herb",
  "tree",
  "grass",
  "fern",
  "moss",
  "cactus",
] as const;
export type PlantForm = (typeof PLANT_FORMS)[number];

export const ORGANS = [
  "leaf",
  "flower",
  "fruit",
  "seed",
  "stem",
  "root",
  "spores",
] as const;
export type Organ = (typeof ORGANS)[number];

export interface LeafAnatomy {
  /** The blade's thickness between its two surfaces, µm. */
  readonly thickness: number;
  readonly cuticle: number;
  /** The upper epidermis's cells' height, µm. */
  readonly epidermis: number;
  /** Rows of palisade cells; 0 for a mesophyll all of one kind. */
  readonly palisade: number;
  /** The palisade's share of the mesophyll's thickness. */
  readonly palisadeShare: number;
  /** Which surfaces carry stomata. */
  readonly stomata: "lower" | "both";
  /** Stomata a square millimeter, on the lower and the upper surface. */
  readonly lowerDensity: number;
  readonly upperDensity: number;
  /** Hairs on the surfaces. */
  readonly hairs: boolean;
  /**
   * A C4 leaf's Kranz anatomy: each vein in a sheath of large cells
   * full of chloroplasts, ringed by a wreath of mesophyll.
   */
  readonly kranz: boolean;
  /** Between a parallel-veined leaf's veins, center to center, µm. */
  readonly veinSpacing: number;
  /** A grass's bulliform cells, large and clear, in the upper epidermis between its veins. */
  readonly bulliform: boolean;
  /** A moss leaf's lamellae, ridges of cells along its upper face: how many across it, how many cells tall, their top cells notched. */
  readonly lamellae: number;
  readonly lamellaCells: number;
  readonly notched: boolean;
}

export interface Leaf extends Blade {
  readonly kind: "simple" | "compound";
  readonly venation: "pinnate" | "triple" | "parallel";
  /** Secondary veins a side, or parallel veins across. */
  readonly veins: number;
  readonly petiole: number;
  readonly arrangement: "alternate" | "spiral" | "opposite" | "basal";
  /** A compound leaf's leaflet pairs, each leaflet's own length and width, its tendrils and its stipules' length. */
  readonly leaflets: number;
  readonly leaflet: number;
  readonly leafletWidth: number;
  readonly tendrils: number;
  readonly stipules: number;
  readonly color: string;
  readonly under: string;
  readonly autumn: string;
  readonly anatomy?: Partial<LeafAnatomy>;
}

export interface StemAnatomy {
  /** How its bundles lie: in a ring round a pith, or scattered. */
  readonly bundles: "ring" | "scattered";
  readonly count: number;
  /** Its diameter where cut, mm. */
  readonly diameter: number;
  /** The pith's share of the radius, or of a hollow stem the cavity's. */
  readonly pith: number;
  readonly hollow: boolean;
  /** Rows of collenchyma under the epidermis. */
  readonly collenchyma: number;
  /** A grass stem's rind, its hard outer band of fibers, µm. */
  readonly rind: number;
  /** A succulent stem's skin: its cuticle and hypodermis, µm; its stomata a square millimeter and the pits they sit in, µm deep. */
  readonly cuticle: number;
  readonly hypodermis: number;
  readonly stomata: number;
  readonly pit: number;
  /** A succulent stem's green outer cortex, mm. */
  readonly chlorenchyma: number;
  /** Woody rods, one under each rib, in a columnar cactus. */
  readonly rods: boolean;
}

export interface Stem {
  /** Diameter at the base, cm. */
  readonly width: number;
  readonly color: string;
  readonly hairs: boolean;
  /** Leaf-bearing nodes on the main stem. */
  readonly nodes: number;
  /** A climber, held up by what its tendrils grip. */
  readonly climbs: boolean;
  /** A columnar cactus's ribs, and how deep they stand, cm. */
  readonly ribs: number;
  readonly ribDepth: number;
  /** Its areoles along each rib's crest, cm apart; the spines each bears and the longest's length, cm. */
  readonly areoles: number;
  readonly spines: number;
  readonly spine: number;
  readonly spineColor: string;
  /** Its arms, and where up the stem they start, over its height. */
  readonly arms: number;
  readonly armsAt: number;
  readonly anatomy?: Partial<StemAnatomy>;
}

export type FlowerType = "cup" | "head" | "pea" | "catkin" | "spikelet";

export interface Flower {
  readonly type: FlowerType;
  /** Tepals or petals, and their length and width, cm; a head's rays. */
  readonly parts: number;
  readonly length: number;
  readonly width: number;
  readonly color: string;
  /** The inside of a petal, where it differs; the blotch at its base. */
  readonly inner: string;
  readonly blotch: string;
  readonly stamens: number;
  readonly filament: number;
  readonly anther: number;
  readonly antherColor: string;
  readonly pollenColor: string;
  /** The pistil: its ovary's length and width, its style's, its stigma's lobes, cm. */
  readonly ovary: number;
  readonly ovaryWidth: number;
  readonly style: number;
  readonly stigma: number;
  readonly locules: number;
  readonly ovules: number;
  readonly pistilColor: string;
  readonly stigmaColor: string;
  /** Sepals, and their color. */
  readonly sepals: number;
  readonly sepalColor: string;
  /** Whether it closes at night. */
  readonly closes: boolean;
  readonly where: "terminal" | "axillary";
  /** Flowers a plant (terminal) or a raceme (axillary). */
  readonly count: number;
  readonly pedicel: number;
  /** A head's disc, cm across; its florets and the spirals they lie in. */
  readonly disc: number;
  readonly florets: number;
  readonly discColor: string;
  readonly bractColor: string;
  /** A pea flower's wings and keel. */
  readonly wingColor: string;
  readonly keelColor: string;
  /** A young head that follows the sun by day and turns back east by night. */
  readonly tracks: boolean;
}

export type FruitType =
  | "capsule"
  | "achenes"
  | "pod"
  | "acorn"
  | "ear"
  | "berry";

export interface Fruit {
  readonly type: FruitType;
  readonly length: number;
  readonly width: number;
  readonly color: string;
  readonly seeds: number;
  /** An acorn's cup: its share of the nut's length, its color, its stalk. */
  readonly cup: number;
  readonly cupColor: string;
  readonly stalk: number;
  readonly count: number;
  /** An ear's rows of kernels, and the husk round it; a berry's pulp. */
  readonly rows: number;
  readonly husk: string;
  readonly inner: string;
}

export interface Seed {
  readonly length: number;
  readonly width: number;
  readonly color: string;
  /** Stripes on a hull, where it has them. */
  readonly stripeColor: string;
  readonly germination: "epigeal" | "hypogeal" | "bulb";
  readonly cotyledons: 1 | 2;
  readonly endosperm: boolean;
  /** The inside: its cotyledons' color. */
  readonly inner: string;
  /** The fruit's wall round it, where it is a fruit's (an achene, an acorn), µm; 0 where it is not. */
  readonly hull: number;
  /** The seed coat's thickness, µm. */
  readonly testa: number;
  readonly hilum: number;
  /** A grain's aleurone, the layer of cells round its endosperm, µm; its embryo's length over the grain's. */
  readonly aleurone: number;
  readonly embryo: number;
}

export interface Root {
  readonly type: "taproot" | "fibrous" | "bulb";
  readonly depth: number;
  readonly spread: number;
  readonly color: string;
  /** A bulb's diameter and tunic. */
  readonly bulb: number;
  readonly tunic: string;
  /** A legume's nodules. */
  readonly nodules: boolean;
  /** A grass's brace roots: the whorls of them from its lowest nodes above the ground. */
  readonly brace: number;
  readonly anatomy?: Partial<RootAnatomy>;
}

/** A root's tip cut along its length. */
export interface RootAnatomy {
  /** Its diameter behind the tip, mm. */
  readonly diameter: number;
  /** Its cap's length, µm; its meristem's and its elongation zone's, mm. */
  readonly cap: number;
  readonly meristem: number;
  readonly elongation: number;
  /** Where its hairs start, mm from the tip, and their length, mm. */
  readonly hairs: number;
  readonly hairLength: number;
  /** Layers of cells in its cortex. */
  readonly cortex: number;
}

/** A fern's frond: a stalk (stipe) and a blade cut into pinnae, each cut into segments. */
export interface Frond {
  /** The whole frond's length, its stalk's share of it, the blade's width, cm. */
  readonly length: number;
  readonly stipe: number;
  readonly width: number;
  /** Pairs of pinnae; segments a side of a pinna. */
  readonly pinnae: number;
  readonly segments: number;
  /** Fronds in a crown. */
  readonly count: number;
  readonly color: string;
  readonly under: string;
  /** The scales on its stalk and its fiddleheads. */
  readonly scales: string;
}

/** What makes a fern's or a moss's spores, and the spores. */
export interface Spores {
  /** A spore's length, µm, and its color. */
  readonly size: number;
  readonly color: string;
  /** A fern's sori: their diameter, mm, how many a segment, their cover. */
  readonly sorus: number;
  readonly sori: number;
  readonly indusium: "reniform" | "none";
  readonly indusiumColor: string;
  /** A fern's sporangium, µm across, the thick-walled cells of its annulus and the spores it holds. */
  readonly sporangium: number;
  readonly annulus: number;
  readonly count: number;
  /** A fern's prothallus, mm across. */
  readonly prothallus: number;
  /** A moss's sporophyte: its stalk (seta), cm, its capsule's length and width, cm, the hood (calyptra) on it, and its peristome's teeth. */
  readonly seta: number;
  readonly setaColor: string;
  readonly capsule: number;
  readonly capsuleWidth: number;
  readonly capsuleColor: string;
  readonly calyptra: string;
  readonly teeth: number;
}

export interface WoodAnatomy {
  /** Rings a centimeter of radius. */
  readonly rings: number;
  /** The sapwood's rings. */
  readonly sapwood: number;
  readonly porous: "ring" | "diffuse";
  readonly rays: "broad" | "fine";
  /** The bark's thickness, cm. */
  readonly bark: number;
  readonly heartwood: string;
  readonly sapwoodColor: string;
}

export interface Trunk {
  /** Diameter at breast height, cm. */
  readonly width: number;
  /** The bole, from the ground to the first limbs, cm. */
  readonly clear: number;
  readonly color: string;
  readonly furrowed: boolean;
  readonly anatomy?: Partial<WoodAnatomy>;
}

export interface Crown {
  readonly width: number;
  readonly shape: "spreading" | "oval" | "round";
  readonly limbs: number;
  readonly tortuous: number;
  readonly seed: number;
}

export interface PlantBuild {
  readonly form: PlantForm;
  /** The grown plant's height, cm. */
  readonly size: number;
  readonly stem: Stem;
  readonly leaf: Leaf;
  readonly flower: Flower;
  readonly fruit: Fruit;
  readonly seed: Seed;
  readonly root: Root;
  readonly trunk: Trunk;
  readonly crown: Crown;
  readonly frond: Frond;
  readonly spores: Spores;
  readonly deciduous: boolean;
}

/** What the plant is doing: its state, from its mood and its counts. */
export interface PlantState {
  /** Its life from seed, 0 to 6. */
  readonly grow: number;
  /** How open its flowers are. */
  readonly open: number;
  /** How far it has lost its turgor. */
  readonly wilt: number;
  /** The stem's or crown's bend in the wind, -1 to 1, and the wind. */
  readonly bend: number;
  /** The time of day, 0 at midday, 0.5 at midnight. */
  readonly day: number;
  /** The time of year, 0 at midsummer. */
  readonly year: number;
  /** Where a light from one side stands, -1 (left) to 1 (right); null where none is given. */
  readonly light: number | null;
}
