/**
 * The lungs and airways, with the larynx and the diaphragm
 * (scripts/body.ts), BodyParts3D's, keyed by what shows in each view
 * (keyed.ts). The source has the bronchi and vessels of each lung's
 * segments but no lung's surface: the lungs' own figures are the Human
 * Reference Atlas's, their specs written by hand.
 */

import type { System } from "./common.ts";
import { structuresUnder } from "./common.ts";
import type { FigureDef } from "./keyed.ts";
import { keyedFigures } from "./keyed.ts";

const ROOTS = [
  "respiratory system",
  "laryngeal cartilage",
  "epiglottis",
  "diaphragm",
];

/** The lungs' lobes: FMA's term, a key and a name. */
const LOBES: readonly (readonly [string, string, string])[] = [
  ["upper lobe of right lung", "right_upper_lobe", "right upper lobe"],
  ["middle lobe of lung", "right_middle_lobe", "right middle lobe"],
  ["lower lobe of right lung", "right_lower_lobe", "right lower lobe"],
  ["upper lobe of left lung", "left_upper_lobe", "left upper lobe"],
  ["lower lobe of left lung", "left_lower_lobe", "left lower lobe"],
];

/**
 * The bone the larynx hangs from, its body before the epiglottis. Its
 * key is the one it had when it was drawn as the faint skeleton behind
 * the larynx, as a figure's next version keeps every key of the one it
 * follows (notebooks/assets.md).
 */
const HYOID = {
  of: ["hyoid bone"],
  key: "skeleton",
  name: "Hyoid bone",
  term: "hyoid bone",
};

/** Its figures. */
export const FIGURES: readonly FigureDef[] = [
  {
    name: "bronchial_tree",
    title: "The windpipe and the bronchi, from the front",
    view: "front",
    regions: ["thorax", "neck"],
    include: ["*"],
    tissues: ["airway", "cartilage"],
    fold: [
      {
        of: "laryngeal cartilage",
        key: "larynx",
        name: "Larynx (voice box)",
      },
      ...LOBES.map(([of, key, name]) => ({
        of,
        key: `${key}_bronchi`,
        name: `Bronchi of the ${name}`,
      })),
    ],
    margin: 10,
    keyed: 0.004,
  },
  {
    name: "segmental_bronchi",
    title: "The bronchi of each lung segment, from the front",
    view: "front",
    regions: ["thorax"],
    include: ["*"],
    tissues: ["airway"],
    margin: 10,
    keyed: 0,
  },
  {
    name: "pulmonary_vessels",
    title: "The lungs' blood vessels, their arteries and veins, from the front",
    view: "front",
    regions: ["thorax"],
    beside: ["heart"],
    include: [
      "pulmonary trunk",
      "{side} pulmonary artery",
      "{side} superior pulmonary vein",
      "{side} inferior pulmonary vein",
      "right lung",
      "left lung",
    ],
    tissues: ["artery", "vein"],
    fold: LOBES.flatMap(([of, key, name]) => [
      {
        of,
        key: `${key}_arteries`,
        name: `Arteries of the ${name}`,
        tissues: ["artery"],
      },
      {
        of,
        key: `${key}_veins`,
        name: `Veins of the ${name}`,
        tissues: ["vein"],
      },
    ]),
    margin: 10,
    keyed: 0.006,
  },
  {
    name: "larynx",
    title: "The larynx (voice box), from the front",
    view: "front",
    regions: ["neck"],
    include: ["laryngeal cartilage", "epiglottis", "trachea"],
    tissues: ["cartilage", "airway"],
    frame: ["laryngeal cartilage", "epiglottis"],
    margin: 8,
    keyed: 0,
    lacks: [
      "the thyroid gland, which lies over it",
      "the vocal folds (vocal_folds draws them)",
    ],
    bones: [HYOID],
  },
  {
    name: "larynx_back",
    title: "The larynx (voice box), from behind",
    view: "back",
    regions: ["neck"],
    include: ["laryngeal cartilage", "epiglottis", "trachea"],
    tissues: ["cartilage", "airway"],
    frame: ["laryngeal cartilage", "epiglottis"],
    margin: 8,
    keyed: 0,
    lacks: [
      "the thyroid gland, which lies over it",
      "the vocal folds (vocal_folds draws them)",
    ],
    bones: [HYOID],
  },
  {
    name: "diaphragm",
    title: "The diaphragm and what passes through it, from the front",
    view: "front",
    regions: ["thorax", "abdomen"],
    beside: ["digestive", "heart"],
    include: [
      "diaphragm",
      "esophagus",
      "stomach",
      "descending thoracic aorta",
      "abdominal aorta",
      "inferior vena cava",
    ],
    tissues: ["muscle", "gut", "artery", "vein"],
    frame: ["diaphragm"],
    margin: 30,
    keyed: 0,
    context: ["rib cage", "vertebral column"],
  },
];

export const SYSTEM: System = {
  name: "lungs",
  title: "The lungs and airways",
  regions: ["thorax"],
  systems: ["respiratory"],
  census(ctx) {
    return structuresUnder(ctx, ROOTS);
  },
  figures(ctx) {
    return keyedFigures(ctx, "lungs", FIGURES);
  },
  leftOut: [],
  /**
   * The Atlas names its nodes by UBERON (its crosswalk, node to term).
   * Each is the UBERON term's FMA cross-reference, or where UBERON gives
   * none or the part is more or less than the node, FMA's concept for
   * what the part's name says: VH_M_bronchus (UBERON "bronchus") draws
   * the windpipe and both main bronchi, so Trachea and Main bronchus, not
   * Bronchus; and the lobar bronchi, UBERON's of each lung with no
   * cross-reference, are FMA's Lobar bronchus.
   */
  terms: {
    FMA9583: "Pleura",
    FMA7393: "Tracheobronchial tree",
    FMA7394: "Trachea",
    FMA7405: "Main bronchus",
    FMA7406: "Lobar bronchus",
    FMA7407: "Segmental bronchus",
    FMA7333: "Upper lobe of right lung",
    FMA7383: "Middle lobe of right lung",
    FMA7337: "Lower lobe of right lung",
    FMA7370: "Upper lobe of left lung",
    FMA7371: "Lower lobe of left lung",
  },
};
