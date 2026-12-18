/**
 * The heart and the vessels (scripts/body.ts), BodyParts3D's, from its
 * trees, keyed by what shows in each view (keyed.ts).
 */

import type { System } from "./common.ts";
import { structuresUnder } from "./common.ts";
import type { FigureDef, Fold } from "./keyed.ts";
import { keyedFigures } from "./keyed.ts";

/** What holds it: the source's wholes of the heart and vessels, and its classes of vessel. */
const ROOTS = [
  "heart",
  "cardiovascular system",
  "vasculature of body",
  "artery",
  "vein",
  "segment of artery",
  "arterial trunk",
  "venous trunk",
  "vascular tree",
  // The ventricles' wall, one mesh no part-of whole of the heart holds.
  "wall of cardiac chamber",
];

/** The heart itself: its walls, valves and own vessels. */
const HEART = ["heart", "wall of cardiac chamber"];

/** The vessels of the chest wall and shoulder, off the great vessels. */
const CHEST_WALL = [
  "{side} axillary artery",
  "{side} axillary vein",
  "{side} thoraco-acromial artery",
  "{side} dorsal scapular artery",
  "{side} suprascapular artery",
  "{side} suprascapular vein",
  "{side} internal thoracic artery",
  "{side} internal thoracic vein",
  "{side} lateral thoracic artery",
  "{side} superior intercostal vein",
];

/** The papillary muscles, inside the ventricles. */
const PAPILLARY = [
  "region of papillary muscle",
  "papillary muscle of left ventricle",
  "papillary muscle of right ventricle",
];

/** The great vessels where they meet the heart. */
const GREAT_VESSELS = [
  "ascending aorta",
  "arch of aorta",
  "descending thoracic aorta",
  "pulmonary arterial trunk",
  "{side} pulmonary artery",
  "superior vena cava",
  "inferior vena cava",
  "{side} brachiocephalic vein",
  "{side} superior pulmonary vein",
  "{side} inferior pulmonary vein",
  "brachiocephalic artery",
  "left common carotid artery",
  "left subclavian artery",
];

/**
 * Where the great vessels meet the heart: a branch whose middle lies
 * beyond these, an artery of the shoulder, is another figure's.
 */
const NEAR_HEART = [
  "wall of cardiac chamber",
  "arch of aorta",
  "superior vena cava",
  "{side} brachiocephalic vein",
  "brachiocephalic artery",
  "pulmonary arterial trunk",
  "{side} pulmonary artery",
];

/**
 * The brain's arteries by the territory each feeds, as a patient's
 * stroke is told: FMA names each branch, BodyParts3D parts few of them.
 */
const BRAIN: readonly Fold[] = [
  {
    of: /^(?!.*anterior cerebral)(.*\bright middle cerebral artery|right (anterior|posterior) parietal artery|right prefrontal artery|right lateral frontobasal artery|(artery of )?right (artery of )?(pre|post)?central sulcus|right artery of central sulcus|right (anterior|polar) temporal artery)$/,
    key: "right_middle_cerebral_artery",
    name: "Right middle cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bright (anterior cerebral|callosomarginal|pericallosal) artery|right medial frontobasal artery)$/,
    key: "right_anterior_cerebral_artery",
    name: "Right anterior cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bright posterior cerebral artery|.*\bright (lateral|medial) occipital artery|right (splenial|thalamogeniculate|thalamoperforating|posterior medial choroidal) artery)$/,
    key: "right_posterior_cerebral_artery",
    name: "Right posterior cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bright (superior cerebellar|pontine) artery)$/,
    key: "right_superior_cerebellar_artery",
    name: "Right superior cerebellar artery",
    tissues: ["artery"],
  },
  {
    of: /^((.* of )?right (internal carotid|ophthalmic|anterior choroidal) artery|branch of right anterior choroidal artery.*)$/,
    key: "right_internal_carotid_artery",
    name: "Right internal carotid artery",
    tissues: ["artery"],
  },
  {
    of: /^(?!.*anterior cerebral)(.*\bleft middle cerebral artery|left (anterior|posterior) parietal artery|left prefrontal artery|left lateral frontobasal artery|(artery of )?left (artery of )?(pre|post)?central sulcus|left artery of central sulcus|left (anterior|polar) temporal artery)$/,
    key: "left_middle_cerebral_artery",
    name: "Left middle cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bleft (anterior cerebral|callosomarginal|pericallosal) artery|left medial frontobasal artery)$/,
    key: "left_anterior_cerebral_artery",
    name: "Left anterior cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bleft posterior cerebral artery|.*\bleft (lateral|medial) occipital artery|left (splenial|thalamogeniculate|thalamoperforating|posterior medial choroidal) artery)$/,
    key: "left_posterior_cerebral_artery",
    name: "Left posterior cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bleft (superior cerebellar|pontine) artery)$/,
    key: "left_superior_cerebellar_artery",
    name: "Left superior cerebellar artery",
    tissues: ["artery"],
  },
  {
    of: /^((.* of )?left (internal carotid|ophthalmic|anterior choroidal) artery|branch of left anterior choroidal artery.*)$/,
    key: "left_internal_carotid_artery",
    name: "Left internal carotid artery",
    tissues: ["artery"],
  },
];

/** Its figures. */
export const FIGURES: readonly FigureDef[] = [
  {
    name: "heart_back",
    title: "The heart, from behind",
    view: "back",
    regions: ["thorax"],
    include: [...HEART, ...GREAT_VESSELS.slice(0, 10)],
    tissues: ["heart", "artery", "vein", "coronary", "cardiac_vein"],
    exclude: [...PAPILLARY, "right lung", "left lung"],
    inside: NEAR_HEART,
    fold: ["left coronary artery", "right coronary artery"],
    frame: ["wall of cardiac chamber"],
    margin: 25,
    keyed: 0.004,
  },
  {
    name: "coronary_arteries",
    title: "The heart's own arteries, from the front",
    view: "front",
    regions: ["thorax"],
    include: [...HEART, "ascending aorta"],
    tissues: ["heart", "coronary", "artery"],
    exclude: PAPILLARY,
    frame: ["wall of cardiac chamber"],
    margin: 12,
    keyed: 0.0015,
  },
  {
    name: "coronary_arteries_back",
    title: "The heart's own arteries, from behind",
    view: "back",
    regions: ["thorax"],
    include: [...HEART, "ascending aorta"],
    tissues: ["heart", "coronary", "artery"],
    exclude: PAPILLARY,
    frame: ["wall of cardiac chamber"],
    margin: 12,
    keyed: 0.0015,
  },
  {
    name: "cardiac_veins",
    title: "The heart's own veins, from behind",
    view: "back",
    regions: ["thorax"],
    include: [...HEART],
    tissues: ["heart", "cardiac_vein"],
    exclude: PAPILLARY,
    frame: ["wall of cardiac chamber"],
    margin: 12,
    keyed: 0.0015,
  },
  {
    name: "great_vessels",
    title: "The heart and the great vessels, from the front",
    view: "front",
    regions: ["thorax"],
    include: [...HEART, ...GREAT_VESSELS],
    tissues: ["heart", "artery", "vein"],
    inside: NEAR_HEART,
    exclude: [...PAPILLARY, "right lung", "left lung", ...CHEST_WALL],
    fold: [
      { of: "wall of cardiac chamber", key: "heart", name: "Heart" },
      "heart",
    ],
    frame: ["wall of cardiac chamber", "arch of aorta", "superior vena cava"],
    margin: 30,
    keyed: 0.004,
  },
  {
    name: "arteries",
    title: "The body's arteries, from the front",
    view: "front",
    regions: [
      "head",
      "neck",
      "thorax",
      "abdomen",
      "pelvis",
      "upper limb",
      "lower limb",
    ],
    include: ["*"],
    tissues: ["artery"],
    colors: ["oxygenated"],
    margin: 10,
    height: 2600,
    keyed: 0.006,
    context: ["*"],
  },
  {
    name: "veins",
    title: "The body's veins, from the front",
    view: "front",
    regions: [
      "head",
      "neck",
      "thorax",
      "abdomen",
      "pelvis",
      "upper limb",
      "lower limb",
    ],
    include: ["*"],
    tissues: ["vein"],
    colors: ["deoxygenated"],

    margin: 10,
    height: 2600,
    keyed: 0.006,
    context: ["*"],
  },
  {
    name: "neck_arteries",
    title: "The arteries of the neck and head, from the right",
    view: "right",
    regions: ["neck", "head"],
    include: [
      "brachiocephalic artery",
      "right common carotid artery",
      "right subclavian artery",
      "arch of aorta",
    ],
    tissues: ["artery"],
    fold: BRAIN,
    inside: ["skull", "cervical vertebral column"],
    margin: 10,
    keyed: 0.015,
    context: ["skull", "cervical vertebral column", "hyoid bone"],
  },
  {
    name: "brain_arteries",
    title: "The arteries of the brain, from below",
    view: "bottom",
    regions: ["head"],
    include: ["*"],
    tissues: ["artery"],
    fold: BRAIN,
    inside: ["skull"],
    frame: ["cerebral arterial circle"],
    margin: 75,
    keyed: 0.012,
  },
  {
    name: "arm_arteries",
    title: "The arteries of the arm, from the front",
    view: "front",
    regions: ["upper limb"],
    sides: true,
    include: ["*"],
    tissues: ["artery"],
    inside: ["{side} free upper limb"],
    margin: 10,
    height: 1600,
    keyed: 0.006,
    context: ["{side} upper limb"],
  },
  {
    name: "arm_veins",
    title: "The veins of the arm, from the front",
    view: "front",
    regions: ["upper limb"],
    sides: true,
    include: ["*"],
    tissues: ["vein"],
    inside: ["{side} free upper limb"],
    margin: 10,
    height: 1600,
    keyed: 0.006,
    context: ["{side} upper limb"],
  },
  {
    name: "leg_arteries",
    title: "The arteries of the leg, from the front",
    view: "front",
    regions: ["lower limb"],
    sides: true,
    include: ["*"],
    tissues: ["artery"],
    inside: ["{side} free lower limb"],
    outside: ["{side} hand"],
    margin: 10,
    height: 1800,
    keyed: 0.006,
    context: ["{side} lower limb"],
  },
  {
    name: "leg_arteries_back",
    title: "The arteries of the leg, from behind",
    view: "back",
    regions: ["lower limb"],
    sides: true,
    include: ["*"],
    tissues: ["artery"],
    inside: ["{side} free lower limb"],
    outside: ["{side} hand"],
    margin: 10,
    height: 1800,
    keyed: 0.006,
    context: ["{side} lower limb"],
  },
  {
    name: "leg_veins",
    title: "The veins of the leg, from the front",
    view: "front",
    regions: ["lower limb"],
    sides: true,
    include: ["*"],
    tissues: ["vein"],
    inside: ["{side} free lower limb"],
    outside: ["{side} hand"],
    margin: 10,
    height: 1800,
    keyed: 0.006,
    context: ["{side} lower limb"],
  },
  {
    name: "abdominal_arteries",
    title: "The aorta in the abdomen and its branches, from the front",
    view: "front",
    regions: ["abdomen", "pelvis"],
    include: [
      "abdominal aorta",
      "celiac artery",
      "superior mesenteric artery",
      "inferior mesenteric artery",
      "{side} renal artery",
      "{side} common iliac artery",
      "{side} inferior phrenic artery",
      "{side} testicular artery",
    ],
    tissues: ["artery"],
    fold: [
      "{side} renal artery",
      "right hepatic artery",
      "left hepatic artery",
    ],
    exclude: ["{side} external iliac artery", "{side} internal iliac artery"],
    margin: 15,
    keyed: 0.01,
    context: ["lumbar vertebral column", "bony pelvis"],
  },
  {
    name: "portal_vein",
    title: "The portal vein and the veins that feed it, from the front",
    view: "front",
    regions: ["abdomen"],
    beside: ["digestive"],
    include: [
      "hepatic portal vein",
      "splenic vein",
      "superior mesenteric vein",
      "inferior mesenteric vein",
    ],
    tissues: ["vein"],
    fold: ["right portal vein", "left portal vein"],
    margin: 15,
    keyed: 0.012,
    context: ["lumbar vertebral column"],
  },
];

export const SYSTEM: System = {
  name: "heart",
  title: "The heart and vessels",
  regions: ["thorax"],
  systems: ["cardiovascular"],
  census(ctx) {
    return structuresUnder(ctx, ROOTS);
  },
  figures(ctx) {
    return keyedFigures(ctx, "heart", FIGURES);
  },
  leftOut: [
    [/^cavity of /, "a chamber's space, the blood in it"],
    [
      /septal branch of/,
      "inside the wall between the ventricles, which hides it",
    ],
    [
      /^right marginal vein$/,
      "hidden in the views from behind, where the heart's own veins are drawn",
    ],
    [
      /^left marginal vein$/,
      "the source makes it no part of the heart, whose parts the heart's figures draw",
    ],
    [
      /^(bronchial|esophageal) artery$|^bronchial branch|posterior intercostal artery|subcostal|suprarenal|^lumbar vein|segmental tributary|^(left|right) lobe branch|plantar venous arch|dorsal vein of penis|^superior phrenic vein/,
      "too small to point at, or hidden, in the figures of the region or the whole body that reach it, and with no whole keyed there to be drawn in",
    ],
  ],
  quiet: true,
};
