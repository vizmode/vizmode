/**
 * The ear (scripts/systems.ts).
 *
 * BodyParts3D holds the ear as one concept, "external ear" (FJ2811), a
 * single mesh of both auricles; it has no ear canal, eardrum, ossicles
 * or inner ear, and the Human Reference Atlas has no ear at all. So the
 * ear is the auricle alone, the left of the one mesh (`half`), drawn on
 * the skull's bones round it so a patient sees where it sits.
 */

import type { Context, Figure, Structure, System } from "./common.ts";
import { MIDLINE, partOf, structuresUnder } from "./common.ts";

/** The skull's bones round the left ear, from the source's own terms. */
const SKULL = [
  ["temporal_bone", "Temporal bone", "left temporal bone"],
  ["parietal_bone", "Parietal bone", "left parietal bone"],
  ["zygomatic_bone", "Cheekbone (zygomatic bone)", "left zygomatic bone"],
  ["occipital_bone", "Occipital bone", "occipital bone"],
  ["sphenoid_bone", "Sphenoid bone", "sphenoid bone"],
  ["mandible", "Lower jaw (mandible)", "mandible"],
  ["frontal_bone", "Frontal bone", "frontal bone"],
  ["maxilla", "Upper jaw (maxilla)", "left maxilla"],
  ["nasal_bone", "Nasal bone", "left nasal bone"],
] as const;

function skull(ctx: Context): Structure[] {
  return structuresUnder(
    ctx,
    SKULL.map(([, , term]) => term),
  );
}

export const SYSTEM: System = {
  name: "ear",
  title: "The ear",
  regions: ["head"],
  systems: ["sensory"],
  census(ctx) {
    return structuresUnder(ctx, ["external ear"]);
  },
  async figures(ctx, all) {
    const ear = all.filter((s) => s.term === "external ear");
    const bones = skull(ctx);
    const bone = (term: string) =>
      bones.filter((b) => b.term === term && b.side !== "right");
    const auricle = (title: string, withSkull: boolean): Figure["spec"] => ({
      title,
      view: "left",
      width: 1000,
      midline: MIDLINE,
      // The whole skull's side, as the skeleton's jaw is drawn: a box
      // round the ear alone cuts the bones square.
      clip: {
        parts: withSkull
          ? ["auricle", ...SKULL.map(([key]) => key)]
          : ["auricle"],
        margin: 4,
      },
      parts: [
        partOf("auricle", "Outer ear (auricle)", "skin", ear, {
          half: "left",
        }),
        ...(withSkull
          ? SKULL.map(([key, name, term]) =>
              partOf(key, name, "bone", bone(term), {
                // The midline bones' left half, as the ear's side shows.
                ...(term.startsWith("left ") ? {} : { half: "left" as const }),
              }),
            )
          : []),
      ],
    });
    return [
      {
        name: "ear",
        spec: {
          ...auricle(
            "The outer ear (auricle), on the left side of the skull",
            true,
          ),
          systems: ["sensory", "skeletal"],
        },
      },
    ];
  },
  leftOut: [],
};
