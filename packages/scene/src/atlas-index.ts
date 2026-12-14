/**
 * Every anatomy figure's name, title, size and parts (atlas.ts), which a
 * story may name before any figure has loaded. Written by
 * scripts/anatomy.ts; do not edit by hand.
 */

export interface FigureEntry {
  readonly title: string;
  readonly view: string;
  readonly width: number;
  readonly height: number;
  /** Whose meshes it was drawn from, which a story credits. */
  readonly source: "bodyparts3d" | "hra";
  /**
   * A figure drawn for each side: the left's size. The figure's own is
   * the right's, and both sides have the same parts.
   */
  readonly left?: { readonly width: number; readonly height: number };
  readonly parts: readonly {
    readonly key: string;
    readonly name: string;
    readonly system: string;
  }[];
}

export const FIGURES: Readonly<Record<string, FigureEntry>> = {
  airways: {
    title: "The airways: windpipe and bronchi, from the front",
    view: "front",
    width: 1000,
    height: 796,
    source: "hra",
    parts: [
      {
        key: "main_bronchi",
        name: "Windpipe and main bronchi",
        system: "airway",
      },
      {
        key: "lobar_bronchi",
        name: "Lobar bronchi",
        system: "airway",
      },
      {
        key: "segmental_bronchi",
        name: "Segmental bronchi",
        system: "airway",
      },
    ],
  },
  brain: {
    title: "The brain from the left side, by lobe",
    view: "left",
    width: 1000,
    height: 812,
    source: "bodyparts3d",
    parts: [
      {
        key: "frontal_lobe",
        name: "Frontal lobe",
        system: "frontal",
      },
      {
        key: "parietal_lobe",
        name: "Parietal lobe",
        system: "parietal",
      },
      {
        key: "temporal_lobe",
        name: "Temporal lobe",
        system: "temporal",
      },
      {
        key: "occipital_lobe",
        name: "Occipital lobe",
        system: "occipital",
      },
      {
        key: "cerebellum",
        name: "Cerebellum",
        system: "cerebellum",
      },
      {
        key: "white_matter",
        name: "White matter",
        system: "white_matter",
      },
    ],
  },
  digestive: {
    title: "The digestive tract, from the front (without the liver)",
    view: "front",
    width: 1000,
    height: 1566,
    source: "bodyparts3d",
    parts: [
      {
        key: "esophagus",
        name: "Esophagus (food pipe)",
        system: "gut",
      },
      {
        key: "stomach",
        name: "Stomach",
        system: "gut",
      },
      {
        key: "duodenum",
        name: "Duodenum",
        system: "gut",
      },
      {
        key: "small_intestine",
        name: "Small intestine",
        system: "gut",
      },
      {
        key: "large_intestine",
        name: "Large intestine (colon)",
        system: "colon",
      },
      {
        key: "appendix",
        name: "Appendix",
        system: "colon",
      },
      {
        key: "rectum",
        name: "Rectum",
        system: "colon",
      },
      {
        key: "gallbladder",
        name: "Gallbladder",
        system: "bile",
      },
      {
        key: "pancreas",
        name: "Pancreas",
        system: "gland",
      },
      {
        key: "spleen",
        name: "Spleen",
        system: "spleen",
      },
    ],
  },
  eye_inside: {
    title: "Inside the eye, from the side",
    view: "left",
    width: 1000,
    height: 1038,
    source: "bodyparts3d",
    parts: [
      {
        key: "sclera",
        name: "Sclera (the white)",
        system: "sclera",
      },
      {
        key: "cornea",
        name: "Cornea",
        system: "cornea",
      },
      {
        key: "anterior_chamber",
        name: "Anterior chamber",
        system: "humor",
      },
      {
        key: "iris",
        name: "Iris",
        system: "iris",
      },
      {
        key: "lens",
        name: "Lens",
        system: "lens",
      },
      {
        key: "vitreous",
        name: "Vitreous body",
        system: "humor",
      },
      {
        key: "choroid",
        name: "Choroid",
        system: "choroid",
      },
      {
        key: "retina",
        name: "Retina",
        system: "retina",
      },
      {
        key: "optic_nerve",
        name: "Optic nerve",
        system: "nerve",
      },
      {
        key: "eye_muscles",
        name: "Eye muscles",
        system: "muscle",
      },
    ],
  },
  heart: {
    title: "The heart, from the front",
    view: "front",
    width: 1000,
    height: 939,
    source: "bodyparts3d",
    parts: [
      {
        key: "ventricles",
        name: "Ventricles",
        system: "muscle",
      },
      {
        key: "left_atrium",
        name: "Left atrium",
        system: "muscle",
      },
      {
        key: "right_atrium",
        name: "Right atrium",
        system: "muscle",
      },
      {
        key: "aorta",
        name: "Aorta",
        system: "oxygenated",
      },
      {
        key: "pulmonary_artery",
        name: "Pulmonary artery",
        system: "deoxygenated",
      },
      {
        key: "superior_vena_cava",
        name: "Superior vena cava",
        system: "deoxygenated",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "pulmonary_veins",
        name: "Pulmonary veins",
        system: "oxygenated",
      },
      {
        key: "left_coronary_artery",
        name: "Left coronary artery",
        system: "coronary",
      },
      {
        key: "right_coronary_artery",
        name: "Right coronary artery",
        system: "coronary",
      },
      {
        key: "cardiac_veins",
        name: "Cardiac veins",
        system: "vein",
      },
    ],
  },
  heart_inside: {
    title: "Inside the heart: the four chambers",
    view: "front",
    width: 1000,
    height: 1152,
    source: "bodyparts3d",
    parts: [
      {
        key: "ventricles",
        name: "Ventricles",
        system: "muscle",
      },
      {
        key: "left_atrium",
        name: "Left atrium",
        system: "muscle",
      },
      {
        key: "right_atrium",
        name: "Right atrium",
        system: "muscle",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "pulmonary_veins",
        name: "Pulmonary veins",
        system: "oxygenated",
      },
      {
        key: "mitral_valve",
        name: "Mitral valve",
        system: "valve",
      },
      {
        key: "tricuspid_valve",
        name: "Tricuspid valve",
        system: "valve",
      },
      {
        key: "papillary_muscles",
        name: "Papillary muscles",
        system: "muscle",
      },
    ],
  },
  hip: {
    title: "The hip's bones, from the front",
    view: "front",
    width: 1000,
    height: 1287,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1289,
    },
    parts: [
      {
        key: "hip_bone",
        name: "Hip bone",
        system: "bone",
      },
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Hip joint",
        system: "cartilage",
      },
    ],
  },
  hip_side: {
    title: "The hip's bones, from the outer side",
    view: "lateral",
    width: 1000,
    height: 1311,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1314,
    },
    parts: [
      {
        key: "hip_bone",
        name: "Hip bone",
        system: "bone",
      },
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Hip joint",
        system: "cartilage",
      },
    ],
  },
  kidneys: {
    title: "The kidneys and urinary tract, from the front",
    view: "front",
    width: 1000,
    height: 1563,
    source: "bodyparts3d",
    parts: [
      {
        key: "right_kidney",
        name: "Right kidney",
        system: "kidney",
      },
      {
        key: "left_kidney",
        name: "Left kidney",
        system: "kidney",
      },
      {
        key: "adrenal_glands",
        name: "Adrenal glands",
        system: "gland",
      },
      {
        key: "ureters",
        name: "Ureters",
        system: "urinary",
      },
      {
        key: "bladder",
        name: "Bladder",
        system: "urinary",
      },
      {
        key: "urethra",
        name: "Urethra",
        system: "urinary",
      },
      {
        key: "aorta",
        name: "Aorta",
        system: "oxygenated",
      },
      {
        key: "renal_arteries",
        name: "Renal arteries",
        system: "oxygenated",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "renal_veins",
        name: "Renal veins",
        system: "deoxygenated",
      },
    ],
  },
  knee: {
    title: "The knee's bones, from the front",
    view: "front",
    width: 1000,
    height: 988,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 988,
    },
    parts: [
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
      {
        key: "patella",
        name: "Kneecap (patella)",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "joint",
        name: "Knee joint",
        system: "cartilage",
      },
    ],
  },
  knee_side: {
    title: "The knee's bones, from the outer side",
    view: "lateral",
    width: 1000,
    height: 1102,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1101,
    },
    parts: [
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
      {
        key: "patella",
        name: "Kneecap (patella)",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "joint",
        name: "Knee joint",
        system: "cartilage",
      },
    ],
  },
  leg: {
    title: "The right leg's bones, from the front",
    view: "front",
    width: 600,
    height: 3574,
    source: "bodyparts3d",
    parts: [
      {
        key: "hip_bone",
        name: "Hip bone",
        system: "bone",
      },
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
      {
        key: "patella",
        name: "Kneecap (patella)",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "talus",
        name: "Talus",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
    ],
  },
  liver: {
    title: "The liver, from the front",
    view: "front",
    width: 1000,
    height: 919,
    source: "hra",
    parts: [
      {
        key: "right_lobe",
        name: "Right lobe",
        system: "liver",
      },
      {
        key: "left_lobe",
        name: "Left lobe",
        system: "liver",
      },
      {
        key: "caudate_lobe",
        name: "Caudate lobe",
        system: "liver",
      },
      {
        key: "falciform_ligament",
        name: "Falciform ligament",
        system: "ligament",
      },
      {
        key: "round_ligament",
        name: "Round ligament",
        system: "ligament",
      },
    ],
  },
  lungs: {
    title: "The lungs and airways, from the front",
    view: "front",
    width: 1000,
    height: 893,
    source: "hra",
    parts: [
      {
        key: "right_upper_lobe",
        name: "Right upper lobe",
        system: "lung",
      },
      {
        key: "right_middle_lobe",
        name: "Right middle lobe",
        system: "lung",
      },
      {
        key: "right_lower_lobe",
        name: "Right lower lobe",
        system: "lung",
      },
      {
        key: "left_upper_lobe",
        name: "Left upper lobe",
        system: "lung",
      },
      {
        key: "left_lower_lobe",
        name: "Left lower lobe",
        system: "lung",
      },
    ],
  },
  lungs_inside: {
    title: "Inside the lungs: the airways in the lobes",
    view: "front",
    width: 1000,
    height: 893,
    source: "hra",
    parts: [
      {
        key: "right_upper_lobe",
        name: "Right upper lobe",
        system: "lung",
      },
      {
        key: "right_middle_lobe",
        name: "Right middle lobe",
        system: "lung",
      },
      {
        key: "right_lower_lobe",
        name: "Right lower lobe",
        system: "lung",
      },
      {
        key: "left_upper_lobe",
        name: "Left upper lobe",
        system: "lung",
      },
      {
        key: "left_lower_lobe",
        name: "Left lower lobe",
        system: "lung",
      },
      {
        key: "airways",
        name: "Windpipe and bronchi",
        system: "airway",
      },
    ],
  },
};

export const FIGURE_NAMES: readonly string[] = Object.keys(FIGURES);
