/**
 * The kidneys and urinary tract, a man's, with the adrenal glands
 * (scripts/body.ts), BodyParts3D's, keyed by what shows in each view
 * (keyed.ts). Its kidneys are one mesh each: the kidney cut open is the
 * Human Reference Atlas's, its spec written by hand.
 */

import type { System } from "./common.ts";
import { structuresUnder } from "./common.ts";
import type { FigureDef } from "./keyed.ts";
import { keyedFigures } from "./keyed.ts";

const ROOTS = [
  "urinary system",
  // Its neighbor, on each kidney.
  "adrenal gland",
];

/** Its figures. */
export const FIGURES: readonly FigureDef[] = [
  {
    name: "urinary_tract_side",
    title: "A man's right kidney and urinary tract, from the right",
    view: "right",
    regions: ["abdomen", "pelvis"],
    include: ["*"],
    margin: 20,
    keyed: 0,
    context: ["vertebral column", "bony pelvis", "rib cage"],
    // The spine runs along the left edge.
    clear: ["left", "right"],
  },
  {
    name: "kidneys_back",
    title: "The kidneys from behind, under the lowest ribs",
    view: "back",
    regions: ["abdomen"],
    include: ["*"],
    exclude: ["urinary bladder", "urethra"],
    margin: 40,
    keyed: 0,
    // The ribs and spine a kidney lies under, over it as they are seen.
    bones: [
      {
        of: ["vertebral column", "bony pelvis", "rib cage"],
        key: "skeleton",
        name: "Skeleton",
        term: "skeletal system",
      },
    ],
    clear: ["left", "right"],
  },
  {
    name: "kidney_vessels",
    title: "The kidneys and their blood vessels, from the front",
    view: "front",
    regions: ["abdomen"],
    beside: ["heart"],
    include: [
      "{side} kidney",
      "{side} adrenal gland",
      "{side} ureter",
      "{side} renal artery",
      "{side} renal vein",
      "abdominal aorta",
      "inferior vena cava",
    ],
    frame: ["{side} kidney", "{side} adrenal gland"],
    fold: ["{side} renal artery"],
    margin: 20,
    keyed: 0.02,
  },
];

export const SYSTEM: System = {
  name: "urinary",
  title: "The kidneys and urinary tract",
  regions: ["abdomen"],
  systems: ["urinary"],
  census(ctx) {
    return structuresUnder(ctx, ROOTS);
  },
  figures(ctx) {
    return keyedFigures(ctx, "urinary", FIGURES);
  },
  leftOut: [],
  /**
   * The Atlas's kidney is the left one, so its pyramids are FMA's of the
   * left kidney, under UBERON's Renal pyramid; VH_M_hilum_of_kidney_L
   * (UBERON "hilum of kidney") fills the renal sinus behind the hilum,
   * so Hilum of kidney and Renal sinus.
   */
  terms: {
    FMA66610: "Fibrous capsule of kidney",
    FMA74285: "Outer cortex of kidney",
    FMA17633: "Renal column",
    FMA258874: "Renal pyramid of left kidney",
    FMA15622: "Renal papilla",
    FMA15610: "Hilum of kidney",
    FMA284412: "Renal sinus",
    FMA15579: "Left renal pelvis",
  },
};
