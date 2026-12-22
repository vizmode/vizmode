/**
 * Plant's build, resolved: what a species and a node's props make of
 * each organ, in centimeters (tissue in micrometers), with every
 * default filled in (plant.ts). The organs' drawings read these.
 */

import type { Blade } from "./plant-geom.ts";
import type { Climb } from "./plant-water.ts";

export const PLANT_FORMS = [
  "herb",
  "tree",
  "shrub",
  "grass",
  "fern",
  "moss",
  "cactus",
  "aquatic",
  "rosette",
  "pseudostem",
  "kelp",
  "epiphyte",
  "vine",
  "scapose",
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
  "petiole",
  "blade",
  "holdfast",
  "stipe",
  "apex",
  "pitcher",
  "tuber",
  "stoma",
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
  /** Which surfaces carry stomata: a floating leaf's, only its upper. */
  readonly stomata: "lower" | "both" | "upper";
  /** A needle's hypodermis under its epidermis, its cells' height, µm. */
  readonly hypodermis: number;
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
  /**
   * A C3 grass's mesophyll cells across between two veins' sheaths,
   * lobed (arm cells); and its inner, mestome sheath of small
   * thick-walled cells without chloroplasts inside the outer one.
   */
  readonly mesophyll: number;
  readonly mestome: boolean;
  /** A grass's bulliform cells, large and clear, in the upper epidermis between its veins. */
  readonly bulliform: boolean;
  /** A moss leaf's lamellae, ridges of cells along its upper face: how many across it, how many cells tall, their top cells notched. */
  readonly lamellae: number;
  readonly lamellaCells: number;
  readonly notched: boolean;
  /** A needle's resin canals, as a cut across it meets them, and its rows of stomata on each face. */
  readonly resin: number;
  readonly rows: number;
  /** A frond's air chambers across its width, in the one layer under its green tissue. */
  readonly chambers: number;
  /** Cells holding bundles of crystal needles (raphides) of calcium oxalate. */
  readonly raphides: boolean;
  /**
   * A succulent leaf's green rind (chlorenchyma) on each face, mm; its
   * cells' length (into the leaf) and width, µm; and the cells of the
   * water-storage parenchyma (hydrenchyma) inside it, µm across.
   */
  readonly chlorenchyma: number;
  readonly rindCell: number;
  readonly rindCellWidth: number;
  readonly storageCell: number;
  /**
   * Pericyclic cells capping each bundle on its rind's side, holding a
   * latex: its color; none where it is not given.
   */
  readonly latex: string;
  /**
   * A CAM leaf's titratable acidity at dusk and at dawn, mmol H+ a
   * kilogram of fresh leaf: the malic acid its vacuoles store overnight
   * and spend by day. Both given, its stomata keep CAM's hours.
   */
  readonly acidDusk: number;
  readonly acidDawn: number;
  /**
   * Rows of the hypodermis's cells under each face, upper and lower,
   * where a leaf has one on both (`hypodermis` its thickness, µm).
   */
  readonly upperHypodermis: number;
  readonly lowerHypodermis: number;
}

export interface Leaf extends Blade {
  /**
   * A blade; a compound leaf of leaflets; a snap trap, two lobes hinged
   * on the midrib, its blade (the Venus flytrap's); a conifer's
   * needles, in bundles (fascicles); or a frond, a floating plant's
   * whole body, stem and leaf in one (a thallus), flat on the water,
   * budding daughters from a pouch on each side of its base, a duckweed's.
   * A frond is a kind of leaf rather than a stem because it is drawn,
   * cut and measured as a blade is: a length, a width, veins, two faces
   * and a section through its green tissue. Or a pitcher plant's: a
   * blade on its stalk whose midrib runs on past its tip as a tendril
   * ending in a pitcher (the build's `pitcher`).
   */
  readonly kind:
    | "simple"
    | "compound"
    | "trap"
    | "needle"
    | "frond"
    | "pitcher";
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
  /**
   * Whether a herb's compound leaf ends in a leaflet of its own, larger
   * than its pairs, and whether small leaflets stand between the pairs,
   * as on a potato's leaf.
   */
  readonly terminal: boolean;
  /** How deep its teeth are cut, over the half width of the blade that bears them; 0 a fine saw's. */
  readonly toothDepth: number;
  readonly between: boolean;
  readonly color: string;
  readonly under: string;
  readonly autumn: string;
  /** A leaf from the base's rise above level, degrees. */
  readonly rise: number;
  /** A leaf stalk's width where it is flat and winged, or round, as an aquatic's leaves' and flowers' stalks are, cm. */
  readonly wing: number;
  /** A trap's lobes' inner face; its cilia (its marginal teeth, `teeth` a lobe) long, cm; its trigger hairs, a lobe, and long, cm. */
  readonly inner: string;
  readonly cilia: number;
  readonly triggers: number;
  readonly hair: number;
  /** A conifer's needles a bundle, and the sheath round a bundle's base, cm. */
  readonly fascicle: number;
  readonly sheath: number;
  /**
   * A frond's colony: the fronds held together by their stalks
   * (stipes) when grown, mother and daughters budded from its two side
   * pouches, the youngest still budding.
   */
  readonly colony: number;
  /** Its stalk's large air canals, as a cut across it meets them: an aquatic's. */
  readonly canals: number;
  /**
   * A rosette's leaves, fleshy and storing water: how many the grown
   * rosette holds; a leaf's thickness at its middle, and after drought,
   * cm; the hollow of its upper face, of its thickness (0 flat).
   */
  readonly count: number;
  readonly thickness: number;
  readonly dry: number;
  readonly channel: number;
  /** Its marginal teeth: their length and how far apart, cm, and their color. */
  readonly tooth: number;
  readonly toothSpacing: number;
  readonly toothColor: string;
  /** Pale spots on each face of a young leaf, fading as it ages, and their color. */
  readonly spots: number;
  readonly spotColor: string;
  /** A waxy bloom over its faces (glaucous): how strongly it shows, 0 to 1, and its color. */
  readonly bloom: number;
  readonly bloomColor: string;
  /**
   * A broad blade with parallel veins torn by the wind along its veins,
   * each tear from its margin to its midrib: how many a grown leaf's
   * two halves have between them.
   */
  readonly tears: number;
  /** A climbing stem's blades, where they differ from the rosette's (`length` and `width`), cm: a pitcher plant's. */
  readonly climbing: number;
  readonly climbingWidth: number;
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
  /**
   * A bush's short stem, its leaves rising steeply from it on long
   * stalks, at the leaf's `rise`, a bush squash's.
   */
  readonly bush: boolean;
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
  /** A shrub's prickles: how many to 10 cm of cane, a prickle's length, cm, and whether it hooks back. */
  readonly prickles: number;
  readonly prickle: number;
  readonly hooked: boolean;
  readonly prickleColor: string;
  /** A grass's tillers: the shoots from its base beside the main one, each a culm with its own leaves and head. */
  readonly tillers: number;
  /** A rosette's offsets (pups) round its base, each a small rosette, and an offset's height grown, cm. */
  readonly offsets: number;
  readonly offset: number;
  /**
   * A pseudostem's: its height from the ground to where its flowering
   * stalk comes out of it, cm; the corm (a rhizome, the true stem) at
   * its foot, cm across; the leaf sheaths rolled round one another
   * that make it, counted across; its suckers round the corm and the
   * tallest's height, cm; and the dark blotches on it, and their color.
   */
  readonly height: number;
  readonly corm: number;
  readonly sheaths: number;
  readonly suckers: number;
  readonly sucker: number;
  readonly blotches: number;
  readonly blotchColor: string;
  /** An epiphyte's stem, short and hidden by its leaf sheaths: its length, cm. */
  readonly length: number;
  /**
   * A scapose herb's runner, a stem creeping over the ground from its
   * crown (a stolon): how far it runs to the new plant at its tip, cm;
   * 0 where it makes none.
   */
  readonly runner: number;
  readonly anatomy?: Partial<StemAnatomy>;
}

/** A conifer's cones: its seed cones (the flower's measures) and its pollen cones (`male`). */
export type FlowerType =
  | "cup"
  | "head"
  | "pea"
  | "catkin"
  | "spikelet"
  | "cone"
  | "urn"
  | "spathe"
  | "tube"
  | "bracted"
  | "orchid"
  | "apetalous"
  | "rotate"
  | "ligulate"
  | "cucurbit";

/**
 * A duckweed's flower is a `spathe`: a membranous sac in a budding
 * pouch, open at its top, round two stamens and a pistil, with no
 * petals or sepals. A rosette's is a `tube`: six tepals joined into a
 * tube, hanging from its pedicel in a raceme, its stamens and style
 * out of its mouth. A pseudostem herb's is `bracted`: its flowers in
 * clusters (hands), each under a bract, along a hanging stalk; each
 * flower a compound tepal of five tepals fused and one free, over an
 * inferior ovary, the female flowers nearest the plant. An epiphyte's
 * is an `orchid`: three sepals (one dorsal, two lateral), two petals
 * and the third petal a lip (labellum) of side lobes and a midlobe
 * with a callus and cirri, round a column (gynostemium) of stamen and
 * pistil fused, its pollen in pollinia under an anther cap; its ovary
 * inferior, its pedicel twisted half a turn so the lip hangs lowest. A
 * pitcher plant's is `apetalous`: four tepals and no petals, the plant
 * male or female (`sex`); a male flower's stamens joined into a column
 * (androphore) carrying a head of anthers, a female's superior ovary
 * of four carpels topped by four sessile stigmas; many in a raceme.
 * A `rotate` flower is a wheel: petals joined at their base into one
 * flat corolla of pointed lobes, its anthers standing together in a
 * cone round the style (a tomato's, a potato's). A `ligulate` head is
 * many flowers, every one a strap (ligule), on one receptacle in a cup
 * of bracts (a dandelion's). A `cucurbit` plant's flowers are male and
 * female apart on one plant, each a bell of five petals fused into a
 * corolla: a male's on a long stalk, its anthers joined in a column; a
 * female's on a short thick one over its inferior ovary, a small fruit
 * already, under three stigmas (a squash's).
 */
export interface Flower {
  readonly type: FlowerType;
  /** How far a cup that opens flat spreads, its petals' tips off its axis, degrees; 0 for a goblet. */
  readonly spread: number;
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
  /** A conifer's pollen cones: each one's length, cm, and their color; `count` of them in a cluster. */
  readonly male: number;
  readonly maleColor: string;
  /**
   * How a grass bears its spikelets: a tassel of male ones at its top,
   * its female ones in an ear in an axil (maize's); a spike of them
   * stalkless up its axis (wheat's); a panicle on branching stalks
   * (rice's). `length` is the tassel's, spike's or panicle's, `width` a
   * spikelet's length, `parts` a tassel's or a panicle's branches.
   */
  readonly inflorescence: "tassel" | "spike" | "panicle";
  /** A spike's or a panicle's spikelets, and each one's florets (in `florets`). */
  readonly spikelets: number;
  /** The bristle off a grass floret's lemma, cm; 0 where it has none. */
  readonly awn: number;
  /** A rosette's flowering stalk: its height from the ground, and its raceme's length at its top, cm. */
  readonly scape: number;
  readonly raceme: number;
  /**
   * A bracted spike's: the male flower's length (the female's is
   * `length`), cm; the male bud (bell) at its end, its length and width,
   * cm; its stalk (peduncle) from where it leaves the plant to the
   * first hand, and its bare rachis below the hands, grown, cm; the
   * bracts' inner face's color (`bractColor` their outer face's).
   */
  readonly maleLength: number;
  readonly bud: number;
  readonly budWidth: number;
  readonly peduncle: number;
  readonly rachis: number;
  readonly bractInnerColor: string;
  /**
   * An orchid's: its dorsal sepal's length and width, its lateral
   * sepals', and its lip's length and its width across its spread side
   * lobes (its petals' are `length` and `width`), cm; each of the
   * cirri, the two filaments at its midlobe's tip, cm; the callus on
   * its disc, cm across; its column, cm; its pollinia, how many and
   * each one's size, cm; its inflorescence (spike) from the plant,
   * cm, and the branches it carries its flowers on (`count` the
   * flowers on it in all); the colors of its lip's midlobe, its
   * callus, the streaks on its side lobes, and its column.
   */
  readonly sepal: number;
  readonly sepalWidth: number;
  readonly lateral: number;
  readonly lateralWidth: number;
  readonly lip: number;
  readonly lipWidth: number;
  readonly cirri: number;
  readonly callus: number;
  readonly column: number;
  readonly pollinia: number;
  readonly pollinium: number;
  readonly spike: number;
  readonly branches: number;
  readonly lipColor: string;
  readonly callusColor: string;
  readonly streakColor: string;
  readonly columnColor: string;
  /** A male apetalous flower's androphore, its anther head's height and width, cm. */
  readonly androphore: number;
  readonly antherHead: number;
  readonly antherHeadWidth: number;
  /** A rotate flower's petals: the share of their length joined into the wheel. */
  readonly fused: number;
  /** The bracts of a ligulate head's cup, how many stand in a row, and their length, cm. */
  readonly bracts: number;
  readonly bract: number;
  /** Flowers on each stalk from a herb's stem, a truss of them, one above another; 0 for one flower a node. */
  readonly truss: number;
}

export type FruitType =
  | "capsule"
  | "achenes"
  | "pod"
  | "acorn"
  | "ear"
  | "berry"
  | "cone"
  | "hip"
  | "grain"
  | "utricle"
  | "pome"
  | "accessory";

/**
 * A utricle is a small fruit whose thin wall sits loose round its seed,
 * a duckweed's. A pome is an apple's kind: the ovary, its core, grown
 * inside the flower's own cup, which is most of the flesh. An
 * `accessory` fruit is a strawberry's kind: the flower's receptacle
 * grown fleshy, the fruits themselves, achenes, on its outside.
 */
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
  /** A cone's scales, and its color while it grows, green. */
  readonly scales: number;
  readonly unripe: string;
  /** Whether its calyx's lobes stay on at its tip, as on a fruit from an inferior ovary. */
  readonly calyx: boolean;
  /**
   * A bunch's hands (each a cluster of fruit in two rows) and the
   * fingers (fruits) on the largest hand; the peel's thickness, cm.
   * A fruit with `seeds` 0 is seedless, set without pollination.
   */
  readonly hands: number;
  readonly fingers: number;
  readonly peel: number;
  /** The chambers its seeds lie in, as a cut across meets them: a berry's, a pome's carpels. */
  readonly locules: number;
  /** An achene's parachute, its pappus's hairs, and the stalk (beak) that holds them off it, cm. */
  readonly pappus: number;
  readonly beak: number;
}

export interface Seed {
  readonly length: number;
  readonly width: number;
  readonly color: string;
  /** Stripes on a hull, where it has them. */
  readonly stripeColor: string;
  readonly germination: "epigeal" | "hypogeal" | "bulb";
  /** One or two, or a conifer's whorl of several. */
  readonly cotyledons: number;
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
  /** A winged seed's wing, its length, cm, and its color. */
  readonly wing: number;
  readonly wingColor: string;
  /** A grain's crease down its face (wheat's); a grain shed in its hull, its lemma and palea (rice's). */
  readonly crease: boolean;
  readonly hulled: boolean;
  /** A seed's ribs running from end to end, and the lid (operculum) at its end where the seedling breaks out. */
  readonly ribs: number;
  readonly operculum: boolean;
  /** Whether its embryo lies coiled in its endosperm, a tomato's kind, which is not cut here. */
  readonly coiled: boolean;
}

export interface Root {
  /**
   * A taproot, fibrous roots, a bulb, or a rhizome, a stem creeping in
   * the ground or the mud with roots along it; or `free`, a root
   * hanging free in the water from a plant afloat at the surface, one
   * from each frond, sheathed at its base and capped at its tip. A
   * floating aquatic is told from a rooted one by its root, because
   * that is where the two differ: one is anchored in the mud by a
   * rhizome and holds its leaves up on stalks; the other has nothing
   * under it but water, so it has no stalks, and its body lies on the
   * surface. An epiphyte's are `aerial`: grown from its stem into the
   * air, some clinging along the bark it grows on, some hanging free,
   * sheathed in a velamen of dead cells but at their green tips. A
   * `tuber` plant grows from a tuber, fibrous roots from its buried
   * stem, and swells new tubers at the tips of its stolons: both are
   * stems, not roots, and are filed here with what is underground.
   */
  readonly type:
    | "taproot"
    | "fibrous"
    | "bulb"
    | "rhizome"
    | "free"
    | "aerial"
    | "tuber";
  /** Its depth, or a free root's or an aerial root's length, cm (an aerial root's `spread` how far it runs along the bark). */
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
  /** Water standing over the ground it grows in, cm, as in a rice paddy; 0 where none. */
  readonly water: number;
  /** An epiphyte's aerial roots: how many show, the green tip each grows at with no velamen, cm, and its color. */
  readonly count: number;
  readonly tip: number;
  readonly tipColor: string;
  /**
   * A tuber plant's: the tubers a grown plant carries, a tuber's length
   * and width, cm, its skin's color and its eyes; the stolons, the
   * buried stems they swell on, how long, cm.
   */
  readonly tubers: number;
  readonly tuber: number;
  readonly tuberWidth: number;
  readonly tuberColor: string;
  readonly eyes: number;
  readonly stolon: number;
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
  /**
   * An aerial root cut across: its velamen's thickness, µm, and its
   * layers of dead cells; the exodermis's cells inside it, µm deep;
   * the vascular cylinder's (stele's) share of the root's radius, and
   * the arches of xylem in it, alternating with as many phloem
   * strands; and how flat the root is, its narrow width over its broad.
   */
  readonly velamen: number;
  readonly velamenLayers: number;
  readonly exodermis: number;
  readonly stele: number;
  readonly arches: number;
  readonly flat: number;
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
  /** The bark up the trunk into the crown, where it differs from the bole's. */
  readonly upper: string;
  readonly furrowed: boolean;
  readonly anatomy?: Partial<WoodAnatomy>;
}

export interface Crown {
  readonly width: number;
  /**
   * A tree's spreading, oval or round; flat, an old pine's, high on a
   * long bole. A shrub's canes arching over (a rose's), standing up in
   * a vase (a blueberry's), or round.
   */
  readonly shape:
    | "spreading"
    | "oval"
    | "round"
    | "flat"
    | "arching"
    | "upright";
  /** A tree's limbs, or a shrub's canes from its crown. */
  readonly limbs: number;
  readonly tortuous: number;
  readonly seed: number;
}

/**
 * A kelp's body, its thallus: a brown alga's (Phaeophyceae, a
 * stramenopile), not a plant's. It has no roots, stem, leaves,
 * flowers, fruit or seeds: a holdfast of branching haptera grips the
 * rock; a primary stipe forks near its base (its dichotomies) into
 * fronds, each a stipe carrying blades, each blade buoyed by a gas
 * bladder (pneumatocyst), and growing at its tip from an apical
 * scimitar blade that splits off new blades; sporophylls near the base
 * bear sori of sporangia that release zoospores. Or one unbranched
 * stipe, hollow at its top, ends in a single bulb, its blades in
 * clusters on the bulb's top bearing the sori themselves. Sizes in
 * centimeters.
 */
export interface Thallus {
  /** The holdfast, cm across at the rock and tall. */
  readonly holdfast: number;
  readonly holdfastHeight: number;
  /** A hapteron's thickness where it leaves the holdfast, cm. */
  readonly haptera: number;
  /** The primary stipe, from the holdfast to its first fork, cm; how many times it forks near the base. */
  readonly primary: number;
  readonly dichotomies: number;
  /** Fronds a grown kelp holds. */
  readonly fronds: number;
  /** A frond's stipe across, cm. */
  readonly stipe: number;
  /** How far a grown frond trails along the surface past where it reaches it, cm. */
  readonly canopy: number;
  /** A blade's length and width, its marginal teeth's length and the stipe between blades, cm. */
  readonly blade: number;
  readonly bladeWidth: number;
  readonly tooth: number;
  readonly spacing: number;
  /**
   * Where the gas bladders are: one at the base of each blade, joining
   * it to the stipe; or one bulb at the stipe's top, the blades
   * streaming from it.
   */
  readonly bladder: "each" | "terminal";
  /** A terminal bulb's blades, streaming from it; where each blade has its bladder, `spacing` sets how many a frond carries. */
  readonly blades: number;
  /** The clusters a terminal bulb's blades grow in, on opposite sides of its top. */
  readonly clusters: number;
  /**
   * The share of a stipe's length, from its top, that is hollow, a tube
   * round a gas-filled cavity open to the bulb; 0 where it is solid
   * throughout. Over it the stipe widens to `apophysis`, cm across just
   * under the bulb.
   */
  readonly hollow: number;
  readonly apophysis: number;
  /** A blade's face: corrugated across, or smooth; its ruffle index, its margin's length over the blade's (1 flat). */
  readonly surface: "corrugated" | "smooth";
  readonly ruffle: number;
  /** A sorus on a floating blade, cm long; 0 where the sori are borne only on sporophylls. */
  readonly sorus: number;
  readonly bladderLength: number;
  readonly bladderWidth: number;
  /** The apical scimitar blade at a growing frond's tip, cm, and the young blades still splitting off its inner margin. */
  readonly apex: number;
  readonly laterals: number;
  /** The sporophylls near the base, and one's length and width, cm. */
  readonly sporophylls: number;
  readonly sporophyll: number;
  readonly sporophyllWidth: number;
  /** A blade's color, its shadowed face's, the stipes' and bladders', the holdfast's and the sori's. */
  readonly color: string;
  readonly shade: string;
  readonly stipeColor: string;
  readonly holdfastColor: string;
  readonly soriColor: string;
  /** A zoospore's length, µm. */
  readonly zoospore: number;
  readonly anatomy?: Partial<ThallusAnatomy>;
}

/** A kelp's tissues, cut: its stipe's and its blade's. */
export interface ThallusAnatomy {
  /** A stipe cut across: its meristoderm and its medulla, each a share of its radius; its cortex the rest. */
  readonly meristoderm: number;
  readonly medulla: number;
  /** A hollow stipe's wall, a share of its radius round its cavity. */
  readonly wall: number;
}

/**
 * A pitcher plant's pitchers (Nepenthes): each the end of a leaf, its
 * tendril's tip swollen into a hollow, lidded pitcher that traps and
 * digests insects. A rosette's lower pitchers stand on the ground,
 * squat, with two fringed wings down their fronts; a climbing stem's
 * upper pitchers hang from a coiled tendril, funnel-shaped, the wings
 * reduced to ridges. Inside, a waxy zone under the rim that insects
 * cannot grip, and below it a digestive zone of glands, its fluid
 * pooled in its foot. Sizes in centimeters; tissue in micrometers.
 */
export interface Pitcher {
  /** A lower pitcher's length (its foot to the lid's hinge) and width, and its tendril's length, cm. */
  readonly lower: number;
  readonly lowerWidth: number;
  readonly tendril: number;
  /** An upper pitcher's length and width, and its tendril's, cm; the diameter of the tendril's coil. */
  readonly upper: number;
  readonly upperWidth: number;
  readonly upperTendril: number;
  readonly coil: number;
  /** A lower pitcher's wings: how wide, cm, and the fringe's elements, how long and how far apart, cm. */
  readonly wing: number;
  readonly fringe: number;
  readonly fringeSpacing: number;
  /** The rim (peristome): how wide, and its ribs apart and its inner teeth long, cm. */
  readonly peristome: number;
  readonly ribs: number;
  readonly teeth: number;
  /** The column the peristome rises into at the rear, cm high: a lower pitcher's, an upper's. */
  readonly column: number;
  readonly upperColumn: number;
  /** The lid's length and width, the nectar glands under it across, and the spur behind its hinge, cm. */
  readonly lid: number;
  readonly lidWidth: number;
  readonly lidGlands: number;
  readonly spur: number;
  /** The share of the inside from the rim down that is waxy; the fluid's depth, a share of the pitcher's height. */
  readonly waxy: number;
  readonly fluid: number;
  /** A lower pitcher's color and its blotches', its peristome's, inside it; an upper pitcher's, its peristome's and the stripes across it; the fluid's. */
  readonly color: string;
  readonly blotchColor: string;
  readonly peristomeColor: string;
  readonly innerColor: string;
  readonly upperColor: string;
  readonly upperPeristomeColor: string;
  readonly stripeColor: string;
  readonly fluidColor: string;
  readonly anatomy?: Partial<PitcherAnatomy>;
}

/** A pitcher's wall cut through, in its digestive zone and its waxy zone, µm. */
export interface PitcherAnatomy {
  /** The wall's thickness in the digestive zone and the waxy zone. */
  readonly wall: number;
  readonly waxyWall: number;
  /** Shares of the wall: the outer cuticle and epidermis, the inner epidermis and cuticle; the mesophyll the rest. */
  readonly outerCuticle: number;
  readonly outerEpidermis: number;
  readonly innerEpidermis: number;
  readonly innerCuticle: number;
  /** A digestive gland across, how deep its pit, and how many a square millimeter. */
  readonly gland: number;
  readonly glandDepth: number;
  readonly density: number;
  /** A gland's three layers of cells, each one's height: its head cells', the second's, the third's. */
  readonly head: number;
  readonly second: number;
  readonly third: number;
  /** A lunate cell across, in the waxy zone, and its wax's depth. */
  readonly lunate: number;
  readonly wax: number;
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
  readonly thallus: Thallus;
  readonly pitcher: Pitcher;
  readonly deciduous: boolean;
  /** A plant whose flowers are of one sex: male or female (a pitcher plant's). */
  readonly sex: "male" | "female";
}

/**
 * What yellows a herb's leaves, each 0 (none) to 1: too little nitrogen,
 * too little iron, or soil so wet its roots lack air.
 */
export interface Shortage {
  readonly nitrogen: number;
  readonly iron: number;
  readonly water: number;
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
  /**
   * The sway a quarter cycle on, less its value at rest: (cos(2π sway)
   * − 1) × wind, 0 at rest. With `bend` it lets a part swing in its own
   * phase and still stand where it does at rest.
   */
  readonly swing: number;
  /** The time of day, 0 at midday, 0.5 at midnight. */
  readonly day: number;
  /** The time of year, 0 at midsummer. */
  readonly year: number;
  /** A snap trap's catch, 0 set to 6 open again; null where none is caught. */
  readonly catch: number | null;
  /** How far a dandelion's fruits have left its heads, 0 none to 4 all; absent where none is given. */
  readonly scatter?: number;
  /** How far a runner has made a new plant, 0 none to 4 on its own; absent where it keeps the plant's stage. */
  readonly runner?: number;
  /** How far pollen has come on a flower cut open, 0 none to 4 its ovules fertilized; absent where it is not followed. */
  readonly pollen?: number;
  /** Puffs of scent from a squash's flowers up close, a count; absent where none is given. */
  readonly scent?: number;
  /** How far a shoot tip up close is pruned, 0 growing to 2 its side bud grown out; absent where it is not. */
  readonly prune?: number;
  /** What yellows a herb's leaves, each 0 to 1; absent where nothing does. */
  readonly short?: Shortage;
  /** How water stands in it, and how far up it has gone; absent where neither it nor a stoma is drawn. */
  readonly climb?: Climb;
  /** Where a light from one side stands, -1 (left) to 1 (right); null where none is given. */
  readonly light: number | null;
}
