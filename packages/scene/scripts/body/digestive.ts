/**
 * The digestive tract and liver, with the spleen (scripts/body.ts),
 * BodyParts3D's, keyed by what shows in each view (keyed.ts). The liver
 * by its lobes is the Human Reference Atlas's, its spec written by hand.
 */

import type { System } from "./common.ts";
import { gutEnd, structuresUnder } from "./common.ts";
import type { FigureDef } from "./keyed.ts";
import { keyedFigures } from "./keyed.ts";

const ROOTS = [
  "gastrointestinal tract",
  // Its neighbor, behind the stomach.
  "spleen",
];

/** Its figures. */
export const FIGURES: readonly FigureDef[] = [
  {
    name: "digestive_system",
    title:
      "The digestive system with the liver, from the front: where food goes",
    view: "front",
    motion: "gullet_swallow",
    regions: ["abdomen", "thorax", "pelvis"],
    include: ["*"],
    tissues: ["gut", "colon", "liver", "bile", "gland", "spleen"],
    exclude: ["muscle layer of large intestine"],
    fold: ["liver", "pancreas", "jejunum", "ileum"],
    margin: 20,
    keyed: 0,
    context: ["rib cage", "vertebral column", "bony pelvis"],
  },
  {
    name: "intestines",
    title: "The small and large intestines, from the front",
    view: "front",
    regions: ["abdomen", "pelvis"],
    include: ["small intestine", "large intestine", "appendix"],
    tissues: ["gut", "colon"],
    exclude: ["muscle layer of large intestine"],
    fold: ["jejunum", "ileum"],
    margin: 15,
    lacks: ["the peritoneum that holds them"],
    keyed: 0,
  },
  {
    name: "liver_segments",
    title: "The liver's eight segments, from the front",
    view: "front",
    regions: ["abdomen"],
    include: ["liver"],
    tissues: ["liver"],
    margin: 10,
    keyed: 0,
  },
  {
    name: "liver_segments_back",
    title: "The liver's eight segments, from behind",
    view: "back",
    regions: ["abdomen"],
    include: ["liver"],
    tissues: ["liver"],
    margin: 10,
    keyed: 0,
  },
  {
    name: "liver_vessels",
    title: "Inside the liver: its vessels and bile ducts, from the front",
    view: "front",
    regions: ["abdomen"],
    include: ["liver", "biliary tree", "hepatic portal vein", "gallbladder"],
    tissues: ["artery", "vein", "bile"],
    fold: [
      "right portal vein",
      "left portal vein",
      "right hepatic artery",
      "left hepatic artery",
      {
        of: "right hepatic biliary tree",
        key: "right_hepatic_bile_ducts",
        name: "Bile ducts of the liver's right half",
      },
      {
        of: "left hepatic biliary tree",
        key: "left_hepatic_bile_ducts",
        name: "Bile ducts of the liver's left half",
      },
    ],
    margin: 10,
    keyed: 0.03,
  },
  {
    name: "bile_ducts",
    title: "The gallbladder and bile ducts, from the front",
    view: "front",
    regions: ["abdomen"],
    include: ["biliary tree", "gallbladder", "duodenum", "pancreas"],
    tissues: ["bile", "gut", "gland"],
    fold: [
      {
        of: "intrahepatic biliary tree",
        key: "bile_ducts_in_liver",
        name: "Bile ducts inside the liver",
      },
    ],
    margin: 10,
    keyed: 0,
  },
  {
    name: "pancreas",
    title: "The pancreas, with the duodenum and spleen, from the front",
    view: "front",
    regions: ["abdomen"],
    beside: ["heart"],
    include: [
      "pancreas",
      "duodenum",
      "spleen",
      "splenic artery",
      "splenic vein",
    ],
    exclude: ["inferior mesenteric vein"],
    tissues: ["gland", "gut", "spleen", "artery", "vein"],
    margin: 10,
    keyed: 0.01,
  },
];

export const SYSTEM: System = {
  name: "digestive",
  title: "The digestive tract and liver",
  regions: ["abdomen"],
  systems: ["digestive"],
  census(ctx) {
    return structuresUnder(ctx, ROOTS);
  },
  figures(ctx) {
    // The intestines have the rectum apart from the canal it ends in.
    return keyedFigures(ctx, "digestive", FIGURES).map((f) =>
      f.name !== "intestines"
        ? f
        : {
            ...f,
            spec: async () => {
              const spec =
                typeof f.spec === "function" ? await f.spec() : f.spec;
              return {
                ...spec,
                parts: spec.parts.flatMap((p) =>
                  p.key === "rectum" ? gutEnd(ctx, p) : [p],
                ),
              };
            },
          },
    );
  },
  leftOut: [
    [
      /mesentery|mesocol|mesoappendix/,
      "the folds that hang the bowel, sheets that would hide it",
    ],
    [
      /^taenia /,
      "the colon's bands of muscle, too thin to point at on the colon",
    ],
  ],
  /**
   * The Atlas liver's "left lobe" is the classical one, left of the
   * falciform ligament (UBERON "liver left lateral lobe"), FMA's Lateral
   * segment; its right lobe holds the medial segment, beside the
   * quadrate lobe.
   */
  terms: {
    FMA13362: "Right lobe of liver (classical)",
    FMA14500: "Medial segment of left lobe of liver",
    FMA14501: "Lateral segment of left lobe of liver",
    FMA13364: "Quadrate lobe of liver",
    FMA13365: "Caudate lobe of liver",
    FMA15823: "Falciform ligament",
    FMA14079: "Ligamentum teres of liver",
  },
};
