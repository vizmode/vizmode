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
  ankle: {
    title: "The ankle's bones, from the front",
    view: "front",
    width: 1000,
    height: 832,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 839,
    },
    parts: [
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
        name: "Talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Ankle joint",
        system: "cartilage",
      },
    ],
  },
  ankle_side: {
    title: "The ankle's bones, from the outer side",
    view: "lateral",
    width: 1000,
    height: 938,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 918,
    },
    parts: [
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
        name: "Talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "cuboid_bone",
        name: "Cuboid",
        system: "bone",
      },
      {
        key: "lateral_cuneiform_bone",
        name: "Lateral cuneiform",
        system: "bone",
      },
      {
        key: "intermediate_cuneiform_bone",
        name: "Intermediate cuneiform",
        system: "bone",
      },
      {
        key: "navicular_bone_of_foot",
        name: "Navicular",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "metatarsal_5",
        name: "Little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_4",
        name: "Fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_3",
        name: "Third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_2",
        name: "Second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Ankle joint",
        system: "cartilage",
      },
    ],
  },
  atlas_axis: {
    title: "The top two vertebrae, atlas (C1) and axis (C2), from above",
    view: "top",
    width: 1000,
    height: 673,
    source: "bodyparts3d",
    parts: [
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "c2",
        name: "Axis, the second cervical vertebra (C2)",
        system: "bone",
      },
    ],
  },
  atlas_axis_side: {
    title:
      "The top two vertebrae, atlas (C1) and axis (C2), from the left side",
    view: "left",
    width: 1000,
    height: 957,
    source: "bodyparts3d",
    parts: [
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "c2",
        name: "Axis, the second cervical vertebra (C2)",
        system: "bone",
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
        key: "brainstem",
        name: "Brainstem",
        system: "brainstem",
      },
    ],
  },
  brain_base: {
    title: "The brain from below",
    view: "bottom",
    width: 1000,
    height: 1256,
    source: "bodyparts3d",
    parts: [
      {
        key: "right_frontal_lobe",
        name: "Right frontal lobe",
        system: "frontal",
      },
      {
        key: "right_parietal_lobe",
        name: "Right parietal lobe",
        system: "parietal",
      },
      {
        key: "right_temporal_lobe",
        name: "Right temporal lobe",
        system: "temporal",
      },
      {
        key: "right_occipital_lobe",
        name: "Right occipital lobe",
        system: "occipital",
      },
      {
        key: "right_limbic_lobe",
        name: "Right limbic lobe",
        system: "gray_matter",
      },
      {
        key: "left_frontal_lobe",
        name: "Left frontal lobe",
        system: "frontal",
      },
      {
        key: "left_parietal_lobe",
        name: "Left parietal lobe",
        system: "parietal",
      },
      {
        key: "left_temporal_lobe",
        name: "Left temporal lobe",
        system: "temporal",
      },
      {
        key: "left_occipital_lobe",
        name: "Left occipital lobe",
        system: "occipital",
      },
      {
        key: "left_limbic_lobe",
        name: "Left limbic lobe",
        system: "gray_matter",
      },
      {
        key: "cerebellum",
        name: "Cerebellum",
        system: "cerebellum",
      },
      {
        key: "midbrain",
        name: "Midbrain",
        system: "brainstem",
      },
      {
        key: "pons",
        name: "Pons",
        system: "brainstem",
      },
      {
        key: "medulla_oblongata",
        name: "Medulla oblongata (lowest part of the brainstem)",
        system: "brainstem",
      },
      {
        key: "right_optic_nerve",
        name: "Right optic nerve",
        system: "nerve",
      },
      {
        key: "left_optic_nerve",
        name: "Left optic nerve",
        system: "nerve",
      },
      {
        key: "right_optic_tract",
        name: "Right optic tract",
        system: "nerve",
      },
      {
        key: "left_optic_tract",
        name: "Left optic tract",
        system: "nerve",
      },
      {
        key: "optic_chiasm",
        name: "Optic chiasm (where the optic nerves cross)",
        system: "nerve",
      },
      {
        key: "pituitary_gland",
        name: "Pituitary gland",
        system: "gland",
      },
      {
        key: "mammillary_body",
        name: "Mammillary body",
        system: "gray_matter",
      },
      {
        key: "hypothalamus",
        name: "Hypothalamus",
        system: "gray_matter",
      },
      {
        key: "right_white_matter_of_cerebral_hemisphere",
        name: "Right white matter",
        system: "white_matter",
      },
      {
        key: "left_white_matter_of_cerebral_hemisphere",
        name: "Left white matter",
        system: "white_matter",
      },
    ],
  },
  brain_deep: {
    title:
      "Deep inside the brain: the basal ganglia, thalamus and hippocampus, from the left side",
    view: "left",
    width: 1000,
    height: 1452,
    source: "bodyparts3d",
    parts: [
      {
        key: "caudate_nucleus",
        name: "Caudate nucleus",
        system: "caudate",
      },
      {
        key: "putamen",
        name: "Putamen",
        system: "putamen",
      },
      {
        key: "thalamus",
        name: "Thalamus",
        system: "thalamus",
      },
      {
        key: "hippocampus",
        name: "Hippocampus",
        system: "hippocampus",
      },
      {
        key: "amygdala",
        name: "Amygdala",
        system: "amygdala",
      },
      {
        key: "brainstem",
        name: "Brainstem",
        system: "brainstem",
      },
    ],
  },
  brain_deep_top: {
    title:
      "Deep inside the brain, from above: the basal ganglia, thalamus and hippocampus",
    view: "top",
    width: 1000,
    height: 979,
    source: "bodyparts3d",
    parts: [
      {
        key: "right_caudate_nucleus",
        name: "Right caudate nucleus",
        system: "caudate",
      },
      {
        key: "left_caudate_nucleus",
        name: "Left caudate nucleus",
        system: "caudate",
      },
      {
        key: "right_putamen",
        name: "Right putamen",
        system: "putamen",
      },
      {
        key: "left_putamen",
        name: "Left putamen",
        system: "putamen",
      },
      {
        key: "right_globus_pallidus",
        name: "Right globus pallidus",
        system: "pallidus",
      },
      {
        key: "left_globus_pallidus",
        name: "Left globus pallidus",
        system: "pallidus",
      },
      {
        key: "right_thalamus",
        name: "Right thalamus",
        system: "thalamus",
      },
      {
        key: "left_thalamus",
        name: "Left thalamus",
        system: "thalamus",
      },
      {
        key: "right_hippocampus",
        name: "Right hippocampus",
        system: "hippocampus",
      },
      {
        key: "left_hippocampus",
        name: "Left hippocampus",
        system: "hippocampus",
      },
      {
        key: "right_amygdala",
        name: "Right amygdala",
        system: "amygdala",
      },
      {
        key: "left_amygdala",
        name: "Left amygdala",
        system: "amygdala",
      },
      {
        key: "brainstem",
        name: "Brainstem",
        system: "brainstem",
      },
    ],
  },
  brain_inside: {
    title: "Inside the brain: cut down the middle, seen from the left",
    view: "left",
    width: 1000,
    height: 927,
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
        key: "cingulate_gyrus",
        name: "Cingulate gyrus",
        system: "gray_matter",
      },
      {
        key: "parahippocampal_gyrus",
        name: "Parahippocampal gyrus",
        system: "gray_matter",
      },
      {
        key: "corpus_callosum",
        name: "Corpus callosum (bridge between the halves)",
        system: "white_matter",
      },
      {
        key: "septum_of_telencephalon",
        name: "Septum pellucidum",
        system: "white_matter",
      },
      {
        key: "thalamus",
        name: "Thalamus",
        system: "thalamus",
      },
      {
        key: "hypothalamus",
        name: "Hypothalamus",
        system: "gray_matter",
      },
      {
        key: "mammillary_body",
        name: "Mammillary body",
        system: "gray_matter",
      },
      {
        key: "pituitary_gland",
        name: "Pituitary gland",
        system: "gland",
      },
      {
        key: "pineal_body",
        name: "Pineal gland",
        system: "gland",
      },
      {
        key: "anterior_commissure",
        name: "Anterior commissure",
        system: "white_matter",
      },
      {
        key: "posterior_commissure",
        name: "Posterior commissure",
        system: "white_matter",
      },
      {
        key: "optic_chiasm",
        name: "Optic chiasm (where the optic nerves cross)",
        system: "nerve",
      },
      {
        key: "third_ventricle",
        name: "Third ventricle",
        system: "csf",
      },
      {
        key: "cerebral_aqueduct",
        name: "Cerebral aqueduct",
        system: "csf",
      },
      {
        key: "fourth_ventricle",
        name: "Fourth ventricle",
        system: "csf",
      },
      {
        key: "central_canal_of_spinal_cord",
        name: "Central canal (top of the spinal cord's)",
        system: "csf",
      },
      {
        key: "interventricular_foramen",
        name: "Interventricular foramen",
        system: "csf",
      },
      {
        key: "fornix",
        name: "Fornix",
        system: "white_matter",
      },
      {
        key: "cerebellum",
        name: "Cerebellum",
        system: "cerebellum",
      },
      {
        key: "midbrain",
        name: "Midbrain",
        system: "brainstem",
      },
      {
        key: "pons",
        name: "Pons",
        system: "brainstem",
      },
      {
        key: "medulla_oblongata",
        name: "Medulla oblongata (lowest part of the brainstem)",
        system: "brainstem",
      },
      {
        key: "white_matter_of_cerebral_hemisphere",
        name: "White matter",
        system: "white_matter",
      },
    ],
  },
  brain_top: {
    title: "The brain from above, by lobe",
    view: "top",
    width: 1000,
    height: 1256,
    source: "bodyparts3d",
    parts: [
      {
        key: "right_frontal_lobe",
        name: "Right frontal lobe",
        system: "frontal",
      },
      {
        key: "right_parietal_lobe",
        name: "Right parietal lobe",
        system: "parietal",
      },
      {
        key: "right_temporal_lobe",
        name: "Right temporal lobe",
        system: "temporal",
      },
      {
        key: "right_occipital_lobe",
        name: "Right occipital lobe",
        system: "occipital",
      },
      {
        key: "left_frontal_lobe",
        name: "Left frontal lobe",
        system: "frontal",
      },
      {
        key: "left_parietal_lobe",
        name: "Left parietal lobe",
        system: "parietal",
      },
      {
        key: "left_temporal_lobe",
        name: "Left temporal lobe",
        system: "temporal",
      },
      {
        key: "left_occipital_lobe",
        name: "Left occipital lobe",
        system: "occipital",
      },
      {
        key: "cerebellum",
        name: "Cerebellum",
        system: "cerebellum",
      },
    ],
  },
  cervical_spine: {
    title: "The cervical spine (C1 to C7), from the front",
    view: "front",
    width: 1029,
    height: 1400,
    source: "bodyparts3d",
    parts: [
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "c6",
        name: "Sixth cervical vertebra (C6)",
        system: "bone",
      },
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
      },
      {
        key: "c4",
        name: "Fourth cervical vertebra (C4)",
        system: "bone",
      },
      {
        key: "c3",
        name: "Third cervical vertebra (C3)",
        system: "bone",
      },
      {
        key: "c2",
        name: "Axis, the second cervical vertebra (C2)",
        system: "bone",
      },
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "disk_c2_c3",
        name: "Disk between C2 and C3",
        system: "cartilage",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_c5_c6",
        name: "Disk between C5 and C6",
        system: "cartilage",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
      {
        key: "disk_c3_c4",
        name: "Disk between C3 and C4",
        system: "cartilage",
      },
    ],
  },
  cervical_spine_side: {
    title: "The cervical spine (C1 to C7), from the left side",
    view: "left",
    width: 911,
    height: 1400,
    source: "bodyparts3d",
    parts: [
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "c6",
        name: "Sixth cervical vertebra (C6)",
        system: "bone",
      },
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
      },
      {
        key: "c4",
        name: "Fourth cervical vertebra (C4)",
        system: "bone",
      },
      {
        key: "c3",
        name: "Third cervical vertebra (C3)",
        system: "bone",
      },
      {
        key: "c2",
        name: "Axis, the second cervical vertebra (C2)",
        system: "bone",
      },
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "disk_c2_c3",
        name: "Disk between C2 and C3",
        system: "cartilage",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_c5_c6",
        name: "Disk between C5 and C6",
        system: "cartilage",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
      {
        key: "disk_c3_c4",
        name: "Disk between C3 and C4",
        system: "cartilage",
      },
    ],
  },
  cervical_vertebra: {
    title: "A cervical vertebra (C5) and the disk on it, from above",
    view: "top",
    width: 1000,
    height: 952,
    source: "bodyparts3d",
    parts: [
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
    ],
  },
  cervical_vertebra_side: {
    title:
      "Two cervical vertebrae (C4 and C5) and the disk between, from the left side",
    view: "left",
    width: 1000,
    height: 750,
    source: "bodyparts3d",
    parts: [
      {
        key: "c4",
        name: "Fourth cervical vertebra (C4)",
        system: "bone",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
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
  elbow: {
    title: "The elbow's bones, from the front",
    view: "front",
    width: 1000,
    height: 913,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 900,
    },
    parts: [
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Elbow joint",
        system: "cartilage",
      },
    ],
  },
  elbow_side: {
    title: "The elbow's bones, from the outer side",
    view: "lateral",
    width: 1000,
    height: 1017,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1014,
    },
    parts: [
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Elbow joint",
        system: "cartilage",
      },
    ],
  },
  eye_angle: {
    title:
      "The eye's drainage angle, where the cornea meets the iris, cut through its top",
    view: "left",
    width: 1000,
    height: 875,
    source: "hra",
    parts: [
      {
        key: "cornea",
        name: "Cornea",
        system: "cornea",
      },
      {
        key: "aqueous_humor",
        name: "Aqueous humor (the front chamber's fluid)",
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
        key: "zonule",
        name: "Zonule (fibers that hold the lens)",
        system: "ligament",
      },
      {
        key: "ciliary_body",
        name: "Ciliary body (focuses the lens, makes the fluid)",
        system: "ciliary",
      },
      {
        key: "trabecular_meshwork",
        name: "Trabecular meshwork (where fluid drains)",
        system: "drain",
      },
      {
        key: "schlemms_canal",
        name: "Schlemm's canal (carries the fluid away)",
        system: "csf",
      },
      {
        key: "limbus",
        name: "Limbus (where the cornea meets the white)",
        system: "sclera",
      },
      {
        key: "sclera",
        name: "Sclera (the white)",
        system: "sclera",
      },
      {
        key: "conjunctiva",
        name: "Conjunctiva (the clear lining)",
        system: "conjunctiva",
      },
      {
        key: "vitreous",
        name: "Vitreous humor",
        system: "humor",
      },
      {
        key: "retina",
        name: "Retina",
        system: "retina",
      },
      {
        key: "choroid",
        name: "Choroid",
        system: "choroid",
      },
    ],
  },
  eye_front_inside: {
    title:
      "The front of the eye, cut through its middle: where its fluid drains",
    view: "left",
    width: 1000,
    height: 1704,
    source: "hra",
    parts: [
      {
        key: "cornea",
        name: "Cornea",
        system: "cornea",
      },
      {
        key: "aqueous_humor",
        name: "Aqueous humor (the front chamber's fluid)",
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
        key: "zonule",
        name: "Zonule (fibers that hold the lens)",
        system: "ligament",
      },
      {
        key: "ciliary_body",
        name: "Ciliary body (focuses the lens, makes the fluid)",
        system: "ciliary",
      },
      {
        key: "trabecular_meshwork",
        name: "Trabecular meshwork (where fluid drains)",
        system: "drain",
      },
      {
        key: "schlemms_canal",
        name: "Schlemm's canal (carries the fluid away)",
        system: "csf",
      },
      {
        key: "limbus",
        name: "Limbus (where the cornea meets the white)",
        system: "sclera",
      },
      {
        key: "sclera",
        name: "Sclera (the white)",
        system: "sclera",
      },
      {
        key: "conjunctiva",
        name: "Conjunctiva (the clear lining)",
        system: "conjunctiva",
      },
      {
        key: "vitreous",
        name: "Vitreous humor",
        system: "humor",
      },
      {
        key: "retina",
        name: "Retina",
        system: "retina",
      },
      {
        key: "choroid",
        name: "Choroid",
        system: "choroid",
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
        key: "zonule",
        name: "Zonule (fibers that hold the lens)",
        system: "ligament",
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
  eye_muscles: {
    title: "The left eye's muscles, from above",
    view: "top",
    width: 1000,
    height: 1421,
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
        key: "optic_nerve",
        name: "Optic nerve",
        system: "nerve",
      },
      {
        key: "superior_rectus",
        name: "Superior rectus (turns the eye up)",
        system: "muscle",
      },
      {
        key: "inferior_rectus",
        name: "Inferior rectus (turns the eye down)",
        system: "muscle",
      },
      {
        key: "medial_rectus",
        name: "Medial rectus (turns the eye toward the nose)",
        system: "muscle",
      },
      {
        key: "lateral_rectus",
        name: "Lateral rectus (turns the eye outward)",
        system: "muscle",
      },
      {
        key: "superior_oblique",
        name: "Superior oblique",
        system: "muscle",
      },
      {
        key: "inferior_oblique",
        name: "Inferior oblique",
        system: "muscle",
      },
      {
        key: "trochlea",
        name: "Trochlea (the superior oblique's pulley)",
        system: "ligament",
      },
    ],
  },
  eye_muscles_side: {
    title: "The left eye's muscles, from the outer side",
    view: "left",
    width: 1000,
    height: 653,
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
        key: "optic_nerve",
        name: "Optic nerve",
        system: "nerve",
      },
      {
        key: "superior_rectus",
        name: "Superior rectus (turns the eye up)",
        system: "muscle",
      },
      {
        key: "inferior_rectus",
        name: "Inferior rectus (turns the eye down)",
        system: "muscle",
      },
      {
        key: "lateral_rectus",
        name: "Lateral rectus (turns the eye outward)",
        system: "muscle",
      },
      {
        key: "superior_oblique",
        name: "Superior oblique",
        system: "muscle",
      },
      {
        key: "inferior_oblique",
        name: "Inferior oblique",
        system: "muscle",
      },
      {
        key: "levator_palpebrae_superioris",
        name: "Eyelid-lifting muscle (levator palpebrae)",
        system: "muscle",
      },
      {
        key: "trochlea",
        name: "Trochlea (the superior oblique's pulley)",
        system: "ligament",
      },
    ],
  },
  eye_nerves: {
    title: "The left eye's nerves in the orbit, from above",
    view: "top",
    width: 1000,
    height: 2235,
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
        key: "optic_nerve",
        name: "Optic nerve",
        system: "nerve",
      },
      {
        key: "lacrimal_gland",
        name: "Tear gland (lacrimal gland)",
        system: "gland",
      },
      {
        key: "oculomotor_nerve",
        name: "Oculomotor nerve's branches",
        system: "nerve",
      },
      {
        key: "trochlear_nerve",
        name: "Trochlear nerve",
        system: "nerve",
      },
      {
        key: "ophthalmic_nerve",
        name: "Ophthalmic nerve",
        system: "nerve",
      },
      {
        key: "frontal_nerve",
        name: "Frontal nerve",
        system: "nerve",
      },
      {
        key: "lacrimal_nerve",
        name: "Lacrimal nerve",
        system: "nerve",
      },
      {
        key: "nasociliary_nerve",
        name: "Nasociliary nerve",
        system: "nerve",
      },
      {
        key: "ciliary_ganglion",
        name: "Ciliary ganglion",
        system: "nerve",
      },
    ],
  },
  foot: {
    title: "The foot's bones, from above",
    view: "top",
    width: 1000,
    height: 1606,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1605,
    },
    parts: [
      {
        key: "cuboid_bone",
        name: "Cuboid",
        system: "bone",
      },
      {
        key: "lateral_cuneiform_bone",
        name: "Lateral cuneiform",
        system: "bone",
      },
      {
        key: "intermediate_cuneiform_bone",
        name: "Intermediate cuneiform",
        system: "bone",
      },
      {
        key: "medial_cuneiform_bone",
        name: "Medial cuneiform",
        system: "bone",
      },
      {
        key: "navicular_bone_of_foot",
        name: "Navicular",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "talus",
        name: "Talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_little_toe",
        name: "Little toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_little_toe",
        name: "Little toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_little_toe",
        name: "Little toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_fourth_toe",
        name: "Fourth toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_fourth_toe",
        name: "Fourth toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_fourth_toe",
        name: "Fourth toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_third_toe",
        name: "Third toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_third_toe",
        name: "Third toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_third_toe",
        name: "Third toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_second_toe",
        name: "Second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_second_toe",
        name: "Second toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_second_toe",
        name: "Second toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_big_toe",
        name: "Big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_big_toe",
        name: "Big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "metatarsal_5",
        name: "Little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_4",
        name: "Fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_3",
        name: "Third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_2",
        name: "Second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_1",
        name: "Big toe's foot bone (first metatarsal)",
        system: "bone",
      },
    ],
  },
  foot_inner: {
    title: "The foot's bones, from the inner side",
    view: "medial",
    width: 1000,
    height: 403,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 404,
    },
    parts: [
      {
        key: "cuboid_bone",
        name: "Cuboid",
        system: "bone",
      },
      {
        key: "lateral_cuneiform_bone",
        name: "Lateral cuneiform",
        system: "bone",
      },
      {
        key: "intermediate_cuneiform_bone",
        name: "Intermediate cuneiform",
        system: "bone",
      },
      {
        key: "medial_cuneiform_bone",
        name: "Medial cuneiform",
        system: "bone",
      },
      {
        key: "navicular_bone_of_foot",
        name: "Navicular",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "talus",
        name: "Talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_little_toe",
        name: "Little toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_little_toe",
        name: "Little toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_little_toe",
        name: "Little toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_fourth_toe",
        name: "Fourth toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_fourth_toe",
        name: "Fourth toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_fourth_toe",
        name: "Fourth toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_third_toe",
        name: "Third toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_third_toe",
        name: "Third toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_third_toe",
        name: "Third toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_second_toe",
        name: "Second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_big_toe",
        name: "Big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_big_toe",
        name: "Big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "metatarsal_5",
        name: "Little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_4",
        name: "Fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_3",
        name: "Third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_1",
        name: "Big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "sesamoid_bone_of_foot",
        name: "Sesamoid bones of the big toe",
        system: "bone",
      },
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
    ],
  },
  foot_side: {
    title: "The foot's bones, from the outer side",
    view: "lateral",
    width: 1000,
    height: 403,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 404,
    },
    parts: [
      {
        key: "cuboid_bone",
        name: "Cuboid",
        system: "bone",
      },
      {
        key: "lateral_cuneiform_bone",
        name: "Lateral cuneiform",
        system: "bone",
      },
      {
        key: "intermediate_cuneiform_bone",
        name: "Intermediate cuneiform",
        system: "bone",
      },
      {
        key: "medial_cuneiform_bone",
        name: "Medial cuneiform",
        system: "bone",
      },
      {
        key: "navicular_bone_of_foot",
        name: "Navicular",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "talus",
        name: "Talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_little_toe",
        name: "Little toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_little_toe",
        name: "Little toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_little_toe",
        name: "Little toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_fourth_toe",
        name: "Fourth toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_fourth_toe",
        name: "Fourth toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_fourth_toe",
        name: "Fourth toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_third_toe",
        name: "Third toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_third_toe",
        name: "Third toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_third_toe",
        name: "Third toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_second_toe",
        name: "Second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_second_toe",
        name: "Second toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_second_toe",
        name: "Second toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_big_toe",
        name: "Big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_big_toe",
        name: "Big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "metatarsal_5",
        name: "Little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_4",
        name: "Fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_3",
        name: "Third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_2",
        name: "Second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_1",
        name: "Big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
    ],
  },
  forearm: {
    title: "The forearm's bones, from the front",
    view: "front",
    width: 650,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 647,
      height: 1600,
    },
    parts: [
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "hamate",
        name: "Hamate",
        system: "bone",
      },
      {
        key: "capitate",
        name: "Capitate",
        system: "bone",
      },
      {
        key: "trapezoid",
        name: "Trapezoid",
        system: "bone",
      },
      {
        key: "trapezium",
        name: "Trapezium",
        system: "bone",
      },
      {
        key: "pisiform",
        name: "Pisiform",
        system: "bone",
      },
      {
        key: "triquetral",
        name: "Triquetrum (triquetral bone)",
        system: "bone",
      },
      {
        key: "lunate",
        name: "Lunate",
        system: "bone",
      },
      {
        key: "scaphoid",
        name: "Scaphoid",
        system: "bone",
      },
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "metacarpal_1",
        name: "Thumb's hand bone (first metacarpal)",
        system: "bone",
      },
    ],
  },
  forearm_side: {
    title: "The forearm's bones, from the outer side",
    view: "lateral",
    width: 647,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 650,
      height: 1600,
    },
    parts: [
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "hamate",
        name: "Hamate",
        system: "bone",
      },
      {
        key: "capitate",
        name: "Capitate",
        system: "bone",
      },
      {
        key: "trapezoid",
        name: "Trapezoid",
        system: "bone",
      },
      {
        key: "trapezium",
        name: "Trapezium",
        system: "bone",
      },
      {
        key: "pisiform",
        name: "Pisiform",
        system: "bone",
      },
      {
        key: "lunate",
        name: "Lunate",
        system: "bone",
      },
      {
        key: "scaphoid",
        name: "Scaphoid",
        system: "bone",
      },
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "metacarpal_1",
        name: "Thumb's hand bone (first metacarpal)",
        system: "bone",
      },
    ],
  },
  hand: {
    title: "The wrist's and hand's bones, from the front",
    view: "front",
    width: 1000,
    height: 1430,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1426,
    },
    parts: [
      {
        key: "hamate",
        name: "Hamate",
        system: "bone",
      },
      {
        key: "capitate",
        name: "Capitate",
        system: "bone",
      },
      {
        key: "trapezoid",
        name: "Trapezoid",
        system: "bone",
      },
      {
        key: "trapezium",
        name: "Trapezium",
        system: "bone",
      },
      {
        key: "pisiform",
        name: "Pisiform",
        system: "bone",
      },
      {
        key: "triquetral",
        name: "Triquetrum (triquetral bone)",
        system: "bone",
      },
      {
        key: "lunate",
        name: "Lunate",
        system: "bone",
      },
      {
        key: "scaphoid",
        name: "Scaphoid",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_little_finger",
        name: "Little finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_little_finger",
        name: "Little finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_little_finger",
        name: "Little finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_ring_finger",
        name: "Ring finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_ring_finger",
        name: "Ring finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_ring_finger",
        name: "Ring finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_middle_finger",
        name: "Middle finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_middle_finger",
        name: "Middle finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_middle_finger",
        name: "Middle finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_index_finger",
        name: "Index finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_index_finger",
        name: "Index finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_index_finger",
        name: "Index finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_thumb",
        name: "Thumb's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_thumb",
        name: "Thumb's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "metacarpal_5",
        name: "Little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_4",
        name: "Ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_3",
        name: "Middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_2",
        name: "Index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_1",
        name: "Thumb's hand bone (first metacarpal)",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
    ],
  },
  hand_side: {
    title: "The wrist's and hand's bones, from the outer side",
    view: "lateral",
    width: 1000,
    height: 1704,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1706,
    },
    parts: [
      {
        key: "hamate",
        name: "Hamate",
        system: "bone",
      },
      {
        key: "capitate",
        name: "Capitate",
        system: "bone",
      },
      {
        key: "trapezoid",
        name: "Trapezoid",
        system: "bone",
      },
      {
        key: "trapezium",
        name: "Trapezium",
        system: "bone",
      },
      {
        key: "pisiform",
        name: "Pisiform",
        system: "bone",
      },
      {
        key: "lunate",
        name: "Lunate",
        system: "bone",
      },
      {
        key: "scaphoid",
        name: "Scaphoid",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_little_finger",
        name: "Little finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_little_finger",
        name: "Little finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_little_finger",
        name: "Little finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_ring_finger",
        name: "Ring finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_ring_finger",
        name: "Ring finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_ring_finger",
        name: "Ring finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_middle_finger",
        name: "Middle finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_middle_finger",
        name: "Middle finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_middle_finger",
        name: "Middle finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_index_finger",
        name: "Index finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_index_finger",
        name: "Index finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_index_finger",
        name: "Index finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_thumb",
        name: "Thumb's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_thumb",
        name: "Thumb's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "metacarpal_5",
        name: "Little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_4",
        name: "Ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_3",
        name: "Middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_2",
        name: "Index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_1",
        name: "Thumb's hand bone (first metacarpal)",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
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
        name: "Hip bone (one half of the pelvis)",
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
        name: "Hip bone (one half of the pelvis)",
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
  jaw: {
    title: "The jaw and its joint (TMJ), from the outer side",
    view: "lateral",
    width: 1000,
    height: 1026,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1032,
    },
    parts: [
      {
        key: "hyoid_bone",
        name: "Hyoid bone",
        system: "bone",
      },
      {
        key: "mandible",
        name: "Lower jaw (mandible)",
        system: "bone",
      },
      {
        key: "zygomatic_bone",
        name: "Cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "palatine_bone",
        name: "Palatine bone",
        system: "bone",
      },
      {
        key: "lacrimal_bone",
        name: "Lacrimal bone",
        system: "bone",
      },
      {
        key: "ethmoid",
        name: "Ethmoid bone",
        system: "bone",
      },
      {
        key: "temporal_bone",
        name: "Temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "sphenoid_bone",
        name: "Sphenoid bone",
        system: "bone",
      },
      {
        key: "maxilla",
        name: "Upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "nasal_bone",
        name: "Nasal bone",
        system: "bone",
      },
      {
        key: "occipital_bone",
        name: "Back of the skull (occipital bone)",
        system: "bone",
      },
      {
        key: "frontal_bone",
        name: "Forehead bone (frontal bone)",
        system: "bone",
      },
      {
        key: "parietal_bone",
        name: "Parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "upper_teeth",
        name: "Upper teeth",
        system: "tooth",
      },
      {
        key: "lower_teeth",
        name: "Lower teeth",
        system: "tooth",
      },
      {
        key: "joint",
        name: "Jaw joint (temporomandibular joint)",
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
    title: "The leg's bones, from the front",
    view: "front",
    width: 600,
    height: 3574,
    source: "bodyparts3d",
    left: {
      width: 600,
      height: 3572,
    },
    parts: [
      {
        key: "hip_bone",
        name: "Hip bone (one half of the pelvis)",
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
        name: "Talus (the foot's top bone, in the ankle joint)",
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
  lower_leg: {
    title: "The lower leg's bones, from the front",
    view: "front",
    width: 429,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 429,
      height: 1600,
    },
    parts: [
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
      {
        key: "patella",
        name: "Kneecap (patella)",
        system: "bone",
      },
      {
        key: "lateral_cuneiform_bone",
        name: "Lateral cuneiform",
        system: "bone",
      },
      {
        key: "intermediate_cuneiform_bone",
        name: "Intermediate cuneiform",
        system: "bone",
      },
      {
        key: "medial_cuneiform_bone",
        name: "Medial cuneiform",
        system: "bone",
      },
      {
        key: "navicular_bone_of_foot",
        name: "Navicular",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "talus",
        name: "Talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "metatarsal_4",
        name: "Fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_3",
        name: "Third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_2",
        name: "Second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_1",
        name: "Big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
    ],
  },
  lower_leg_side: {
    title: "The lower leg's bones, from the outer side",
    view: "lateral",
    width: 359,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 358,
      height: 1600,
    },
    parts: [
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
      {
        key: "patella",
        name: "Kneecap (patella)",
        system: "bone",
      },
      {
        key: "cuboid_bone",
        name: "Cuboid",
        system: "bone",
      },
      {
        key: "lateral_cuneiform_bone",
        name: "Lateral cuneiform",
        system: "bone",
      },
      {
        key: "intermediate_cuneiform_bone",
        name: "Intermediate cuneiform",
        system: "bone",
      },
      {
        key: "medial_cuneiform_bone",
        name: "Medial cuneiform",
        system: "bone",
      },
      {
        key: "navicular_bone_of_foot",
        name: "Navicular",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "talus",
        name: "Talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "metatarsal_4",
        name: "Fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_3",
        name: "Third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_2",
        name: "Second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
    ],
  },
  lower_limb: {
    title: "The leg's bones, hip to toes, from the front",
    view: "front",
    width: 420,
    height: 2400,
    source: "bodyparts3d",
    left: {
      width: 420,
      height: 2400,
    },
    parts: [
      {
        key: "hip_bone",
        name: "Hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "patella",
        name: "Kneecap (patella)",
        system: "bone",
      },
      {
        key: "cuboid_bone",
        name: "Cuboid",
        system: "bone",
      },
      {
        key: "lateral_cuneiform_bone",
        name: "Lateral cuneiform",
        system: "bone",
      },
      {
        key: "intermediate_cuneiform_bone",
        name: "Intermediate cuneiform",
        system: "bone",
      },
      {
        key: "medial_cuneiform_bone",
        name: "Medial cuneiform",
        system: "bone",
      },
      {
        key: "navicular_bone_of_foot",
        name: "Navicular",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "talus",
        name: "Talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_little_toe",
        name: "Little toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_little_toe",
        name: "Little toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_fourth_toe",
        name: "Fourth toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_fourth_toe",
        name: "Fourth toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_fourth_toe",
        name: "Fourth toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_third_toe",
        name: "Third toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_third_toe",
        name: "Third toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_third_toe",
        name: "Third toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_second_toe",
        name: "Second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_second_toe",
        name: "Second toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_second_toe",
        name: "Second toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_big_toe",
        name: "Big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_big_toe",
        name: "Big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "metatarsal_5",
        name: "Little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_4",
        name: "Fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_3",
        name: "Third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_2",
        name: "Second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_1",
        name: "Big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
      {
        key: "sesamoid_bone_of_foot",
        name: "Sesamoid bones of the big toe",
        system: "bone",
      },
    ],
  },
  lower_limb_side: {
    title: "The leg's bones, hip to toes, from the outer side",
    view: "lateral",
    width: 577,
    height: 2400,
    source: "bodyparts3d",
    left: {
      width: 576,
      height: 2400,
    },
    parts: [
      {
        key: "hip_bone",
        name: "Hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "patella",
        name: "Kneecap (patella)",
        system: "bone",
      },
      {
        key: "cuboid_bone",
        name: "Cuboid",
        system: "bone",
      },
      {
        key: "lateral_cuneiform_bone",
        name: "Lateral cuneiform",
        system: "bone",
      },
      {
        key: "intermediate_cuneiform_bone",
        name: "Intermediate cuneiform",
        system: "bone",
      },
      {
        key: "medial_cuneiform_bone",
        name: "Medial cuneiform",
        system: "bone",
      },
      {
        key: "navicular_bone_of_foot",
        name: "Navicular",
        system: "bone",
      },
      {
        key: "calcaneus",
        name: "Heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "talus",
        name: "Talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_little_toe",
        name: "Little toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_little_toe",
        name: "Little toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_little_toe",
        name: "Little toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_fourth_toe",
        name: "Fourth toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_fourth_toe",
        name: "Fourth toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_fourth_toe",
        name: "Fourth toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_third_toe",
        name: "Third toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_third_toe",
        name: "Third toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_third_toe",
        name: "Third toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_second_toe",
        name: "Second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_second_toe",
        name: "Second toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_second_toe",
        name: "Second toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_big_toe",
        name: "Big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_big_toe",
        name: "Big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "metatarsal_5",
        name: "Little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_4",
        name: "Fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_3",
        name: "Third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_2",
        name: "Second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "metatarsal_1",
        name: "Big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
    ],
  },
  lumbar_spine: {
    title: "The lumbar spine (L1 to L5), from the front",
    view: "front",
    width: 890,
    height: 1400,
    source: "bodyparts3d",
    parts: [
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
      },
      {
        key: "l4",
        name: "Fourth lumbar vertebra (L4)",
        system: "bone",
      },
      {
        key: "l3",
        name: "Third lumbar vertebra (L3)",
        system: "bone",
      },
      {
        key: "l2",
        name: "Second lumbar vertebra (L2)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "disk_l5_s1",
        name: "Disk between L5 and S1",
        system: "cartilage",
      },
      {
        key: "disk_l4_l5",
        name: "Disk between L4 and L5",
        system: "cartilage",
      },
      {
        key: "disk_l3_l4",
        name: "Disk between L3 and L4",
        system: "cartilage",
      },
      {
        key: "disk_l2_l3",
        name: "Disk between L2 and L3",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  lumbar_spine_side: {
    title: "The lumbar spine (L1 to L5), from the left side",
    view: "left",
    width: 863,
    height: 1400,
    source: "bodyparts3d",
    parts: [
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
      },
      {
        key: "l4",
        name: "Fourth lumbar vertebra (L4)",
        system: "bone",
      },
      {
        key: "l3",
        name: "Third lumbar vertebra (L3)",
        system: "bone",
      },
      {
        key: "l2",
        name: "Second lumbar vertebra (L2)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "disk_l5_s1",
        name: "Disk between L5 and S1",
        system: "cartilage",
      },
      {
        key: "disk_l4_l5",
        name: "Disk between L4 and L5",
        system: "cartilage",
      },
      {
        key: "disk_l3_l4",
        name: "Disk between L3 and L4",
        system: "cartilage",
      },
      {
        key: "disk_l2_l3",
        name: "Disk between L2 and L3",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  lumbar_vertebra: {
    title: "A lumbar vertebra (L5) and the disk on it, from above",
    view: "top",
    width: 1000,
    height: 825,
    source: "bodyparts3d",
    parts: [
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
      },
      {
        key: "disk_l4_l5",
        name: "Disk between L4 and L5",
        system: "cartilage",
      },
    ],
  },
  lumbar_vertebra_side: {
    title:
      "Two lumbar vertebrae (L4 and L5) and the disk between, from the left side",
    view: "left",
    width: 1000,
    height: 872,
    source: "bodyparts3d",
    parts: [
      {
        key: "l4",
        name: "Fourth lumbar vertebra (L4)",
        system: "bone",
      },
      {
        key: "disk_l4_l5",
        name: "Disk between L4 and L5",
        system: "cartilage",
      },
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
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
  pelvis: {
    title: "The pelvis, from the front",
    view: "front",
    width: 1000,
    height: 727,
    source: "bodyparts3d",
    parts: [
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "left_hip_bone",
        name: "Left hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "right_hip_bone",
        name: "Right hip bone (one half of the pelvis)",
        system: "bone",
      },
    ],
  },
  pelvis_side: {
    title: "The pelvis, from the left side",
    view: "left",
    width: 1000,
    height: 1368,
    source: "bodyparts3d",
    parts: [
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "left_hip_bone",
        name: "Left hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "right_hip_bone",
        name: "Right hip bone (one half of the pelvis)",
        system: "bone",
      },
    ],
  },
  pelvis_top: {
    title: "The pelvis, from above",
    view: "top",
    width: 1000,
    height: 531,
    source: "bodyparts3d",
    parts: [
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "left_hip_bone",
        name: "Left hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "right_hip_bone",
        name: "Right hip bone (one half of the pelvis)",
        system: "bone",
      },
    ],
  },
  retina: {
    title:
      "The back of the eye (the retina), as a doctor sees it through the pupil",
    view: "front",
    width: 1000,
    height: 1004,
    source: "hra",
    parts: [
      {
        key: "sclera",
        name: "Sclera (the white)",
        system: "sclera",
      },
      {
        key: "retina",
        name: "Retina",
        system: "retina",
      },
      {
        key: "macula",
        name: "Macula (sharp central vision)",
        system: "macula",
      },
      {
        key: "fovea",
        name: "Fovea (the macula's center)",
        system: "fovea",
      },
      {
        key: "optic_disc",
        name: "Optic disc (where the nerve leaves)",
        system: "disc",
      },
      {
        key: "choroid",
        name: "Choroid",
        system: "choroid",
      },
    ],
  },
  shoulder: {
    title: "The shoulder's bones, from the front",
    view: "front",
    width: 1000,
    height: 956,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 948,
    },
    parts: [
      {
        key: "scapula",
        name: "Shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "clavicle",
        name: "Collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Shoulder joint",
        system: "cartilage",
      },
    ],
  },
  shoulder_back: {
    title: "The shoulder's bones, from behind",
    view: "back",
    width: 1000,
    height: 1079,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1070,
    },
    parts: [
      {
        key: "scapula",
        name: "Shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "clavicle",
        name: "Collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Shoulder joint",
        system: "cartilage",
      },
    ],
  },
  shoulder_side: {
    title: "The shoulder's bones, from the outer side",
    view: "lateral",
    width: 1000,
    height: 1107,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1105,
    },
    parts: [
      {
        key: "scapula",
        name: "Shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "clavicle",
        name: "Collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Shoulder joint",
        system: "cartilage",
      },
    ],
  },
  skeleton: {
    title: "The skeleton, from the front",
    view: "front",
    width: 1000,
    height: 2586,
    source: "bodyparts3d",
    parts: [
      {
        key: "left_inferior_nasal_concha",
        name: "Left inferior nasal concha",
        system: "bone",
      },
      {
        key: "right_inferior_nasal_concha",
        name: "Right inferior nasal concha",
        system: "bone",
      },
      {
        key: "mandible",
        name: "Lower jaw (mandible)",
        system: "bone",
      },
      {
        key: "left_zygomatic_bone",
        name: "Left cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "right_zygomatic_bone",
        name: "Right cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "left_lacrimal_bone",
        name: "Left lacrimal bone",
        system: "bone",
      },
      {
        key: "right_lacrimal_bone",
        name: "Right lacrimal bone",
        system: "bone",
      },
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
      },
      {
        key: "l4",
        name: "Fourth lumbar vertebra (L4)",
        system: "bone",
      },
      {
        key: "l3",
        name: "Third lumbar vertebra (L3)",
        system: "bone",
      },
      {
        key: "l2",
        name: "Second lumbar vertebra (L2)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "c6",
        name: "Sixth cervical vertebra (C6)",
        system: "bone",
      },
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
      },
      {
        key: "c4",
        name: "Fourth cervical vertebra (C4)",
        system: "bone",
      },
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "vomer",
        name: "Vomer",
        system: "bone",
      },
      {
        key: "ethmoid",
        name: "Ethmoid bone",
        system: "bone",
      },
      {
        key: "left_temporal_bone",
        name: "Left temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "right_temporal_bone",
        name: "Right temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "sphenoid_bone",
        name: "Sphenoid bone",
        system: "bone",
      },
      {
        key: "left_maxilla",
        name: "Left upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "right_maxilla",
        name: "Right upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "left_nasal_bone",
        name: "Left nasal bone",
        system: "bone",
      },
      {
        key: "right_nasal_bone",
        name: "Right nasal bone",
        system: "bone",
      },
      {
        key: "occipital_bone",
        name: "Back of the skull (occipital bone)",
        system: "bone",
      },
      {
        key: "frontal_bone",
        name: "Forehead bone (frontal bone)",
        system: "bone",
      },
      {
        key: "left_hip_bone",
        name: "Left hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "right_hip_bone",
        name: "Right hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "left_scapula",
        name: "Left shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "right_scapula",
        name: "Right shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "left_parietal_bone",
        name: "Left parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "right_parietal_bone",
        name: "Right parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "left_patella",
        name: "Left kneecap (patella)",
        system: "bone",
      },
      {
        key: "right_patella",
        name: "Right kneecap (patella)",
        system: "bone",
      },
      {
        key: "left_cuboid_bone",
        name: "Left cuboid",
        system: "bone",
      },
      {
        key: "right_cuboid_bone",
        name: "Right cuboid",
        system: "bone",
      },
      {
        key: "left_lateral_cuneiform_bone",
        name: "Left lateral cuneiform",
        system: "bone",
      },
      {
        key: "right_lateral_cuneiform_bone",
        name: "Right lateral cuneiform",
        system: "bone",
      },
      {
        key: "left_intermediate_cuneiform_bone",
        name: "Left intermediate cuneiform",
        system: "bone",
      },
      {
        key: "right_intermediate_cuneiform_bone",
        name: "Right intermediate cuneiform",
        system: "bone",
      },
      {
        key: "left_medial_cuneiform_bone",
        name: "Left medial cuneiform",
        system: "bone",
      },
      {
        key: "right_medial_cuneiform_bone",
        name: "Right medial cuneiform",
        system: "bone",
      },
      {
        key: "left_navicular_bone_of_foot",
        name: "Left navicular",
        system: "bone",
      },
      {
        key: "right_navicular_bone_of_foot",
        name: "Right navicular",
        system: "bone",
      },
      {
        key: "left_calcaneus",
        name: "Left heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "right_calcaneus",
        name: "Right heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "left_talus",
        name: "Left talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "right_talus",
        name: "Right talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "left_hamate",
        name: "Left hamate",
        system: "bone",
      },
      {
        key: "right_hamate",
        name: "Right hamate",
        system: "bone",
      },
      {
        key: "left_capitate",
        name: "Left capitate",
        system: "bone",
      },
      {
        key: "right_capitate",
        name: "Right capitate",
        system: "bone",
      },
      {
        key: "left_trapezoid",
        name: "Left trapezoid",
        system: "bone",
      },
      {
        key: "right_trapezoid",
        name: "Right trapezoid",
        system: "bone",
      },
      {
        key: "left_trapezium",
        name: "Left trapezium",
        system: "bone",
      },
      {
        key: "right_trapezium",
        name: "Right trapezium",
        system: "bone",
      },
      {
        key: "left_pisiform",
        name: "Left pisiform",
        system: "bone",
      },
      {
        key: "right_pisiform",
        name: "Right pisiform",
        system: "bone",
      },
      {
        key: "left_triquetral",
        name: "Left triquetrum (triquetral bone)",
        system: "bone",
      },
      {
        key: "right_triquetral",
        name: "Right triquetrum (triquetral bone)",
        system: "bone",
      },
      {
        key: "left_lunate",
        name: "Left lunate",
        system: "bone",
      },
      {
        key: "right_lunate",
        name: "Right lunate",
        system: "bone",
      },
      {
        key: "left_scaphoid",
        name: "Left scaphoid",
        system: "bone",
      },
      {
        key: "right_scaphoid",
        name: "Right scaphoid",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_little_toe",
        name: "Left little toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_little_toe",
        name: "Right little toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_fourth_toe",
        name: "Left fourth toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_fourth_toe",
        name: "Right fourth toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_fourth_toe",
        name: "Left fourth toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_fourth_toe",
        name: "Right fourth toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_fourth_toe",
        name: "Left fourth toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_fourth_toe",
        name: "Right fourth toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_third_toe",
        name: "Left third toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_third_toe",
        name: "Right third toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_third_toe",
        name: "Left third toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_third_toe",
        name: "Right third toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_third_toe",
        name: "Left third toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_third_toe",
        name: "Right third toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_second_toe",
        name: "Left second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_second_toe",
        name: "Right second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_second_toe",
        name: "Left second toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_second_toe",
        name: "Right second toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_second_toe",
        name: "Left second toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_second_toe",
        name: "Right second toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_big_toe",
        name: "Left big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_big_toe",
        name: "Right big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_big_toe",
        name: "Left big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_big_toe",
        name: "Right big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_metatarsal_5",
        name: "Left little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_5",
        name: "Right little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_4",
        name: "Left fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_4",
        name: "Right fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_3",
        name: "Left third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_3",
        name: "Right third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_2",
        name: "Left second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_2",
        name: "Right second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_1",
        name: "Left big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_1",
        name: "Right big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "left_fibula",
        name: "Left fibula",
        system: "bone",
      },
      {
        key: "right_fibula",
        name: "Right fibula",
        system: "bone",
      },
      {
        key: "left_tibia",
        name: "Left shin bone (tibia)",
        system: "bone",
      },
      {
        key: "right_tibia",
        name: "Right shin bone (tibia)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_little_finger",
        name: "Right little finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_little_finger",
        name: "Left little finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_little_finger",
        name: "Right little finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_little_finger",
        name: "Left little finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_little_finger",
        name: "Left little finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_little_finger",
        name: "Right little finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_ring_finger",
        name: "Right ring finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_ring_finger",
        name: "Left ring finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_ring_finger",
        name: "Right ring finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_ring_finger",
        name: "Left ring finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_ring_finger",
        name: "Left ring finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_ring_finger",
        name: "Right ring finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_middle_finger",
        name: "Right middle finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_middle_finger",
        name: "Left middle finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_middle_finger",
        name: "Right middle finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_middle_finger",
        name: "Left middle finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_middle_finger",
        name: "Left middle finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_middle_finger",
        name: "Right middle finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_index_finger",
        name: "Right index finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_index_finger",
        name: "Left index finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_index_finger",
        name: "Right index finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_index_finger",
        name: "Left index finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_index_finger",
        name: "Left index finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_index_finger",
        name: "Right index finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_thumb",
        name: "Right thumb's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_thumb",
        name: "Left thumb's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_thumb",
        name: "Left thumb's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_thumb",
        name: "Right thumb's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_ulna",
        name: "Left ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "right_ulna",
        name: "Right ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "left_radius",
        name: "Left radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "right_radius",
        name: "Right radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "left_clavicle",
        name: "Left collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "right_clavicle",
        name: "Right collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "left_humerus",
        name: "Left upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "right_humerus",
        name: "Right upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "left_metacarpal_5",
        name: "Left little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_5",
        name: "Right little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_4",
        name: "Left ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_4",
        name: "Right ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_3",
        name: "Left middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_3",
        name: "Right middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_2",
        name: "Left index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_2",
        name: "Right index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_1",
        name: "Left thumb's hand bone (first metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_1",
        name: "Right thumb's hand bone (first metacarpal)",
        system: "bone",
      },
      {
        key: "left_femur",
        name: "Left thigh bone (femur)",
        system: "bone",
      },
      {
        key: "right_femur",
        name: "Right thigh bone (femur)",
        system: "bone",
      },
      {
        key: "left_rib_10",
        name: "Left tenth rib",
        system: "bone",
      },
      {
        key: "right_rib_10",
        name: "Right tenth rib",
        system: "bone",
      },
      {
        key: "left_rib_9",
        name: "Left ninth rib",
        system: "bone",
      },
      {
        key: "right_rib_9",
        name: "Right ninth rib",
        system: "bone",
      },
      {
        key: "left_rib_8",
        name: "Left eighth rib",
        system: "bone",
      },
      {
        key: "right_rib_8",
        name: "Right eighth rib",
        system: "bone",
      },
      {
        key: "left_rib_12",
        name: "Left twelfth rib",
        system: "bone",
      },
      {
        key: "right_rib_12",
        name: "Right twelfth rib",
        system: "bone",
      },
      {
        key: "left_rib_11",
        name: "Left eleventh rib",
        system: "bone",
      },
      {
        key: "right_rib_11",
        name: "Right eleventh rib",
        system: "bone",
      },
      {
        key: "left_rib_2",
        name: "Left second rib",
        system: "bone",
      },
      {
        key: "right_rib_2",
        name: "Right second rib",
        system: "bone",
      },
      {
        key: "left_rib_1",
        name: "Left first rib",
        system: "bone",
      },
      {
        key: "right_rib_1",
        name: "Right first rib",
        system: "bone",
      },
      {
        key: "left_rib_6",
        name: "Left sixth rib",
        system: "bone",
      },
      {
        key: "right_rib_6",
        name: "Right sixth rib",
        system: "bone",
      },
      {
        key: "left_rib_7",
        name: "Left seventh rib",
        system: "bone",
      },
      {
        key: "right_rib_7",
        name: "Right seventh rib",
        system: "bone",
      },
      {
        key: "left_rib_5",
        name: "Left fifth rib",
        system: "bone",
      },
      {
        key: "right_rib_5",
        name: "Right fifth rib",
        system: "bone",
      },
      {
        key: "left_rib_4",
        name: "Left fourth rib",
        system: "bone",
      },
      {
        key: "right_rib_4",
        name: "Right fourth rib",
        system: "bone",
      },
      {
        key: "left_rib_3",
        name: "Left third rib",
        system: "bone",
      },
      {
        key: "right_rib_3",
        name: "Right third rib",
        system: "bone",
      },
      {
        key: "body_of_sternum",
        name: "Main part of the breastbone (body of the sternum)",
        system: "bone",
      },
      {
        key: "manubrium",
        name: "Top of the breastbone (manubrium)",
        system: "bone",
      },
      {
        key: "xiphoid_process",
        name: "Tip of the breastbone (xiphoid process)",
        system: "bone",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_c5_c6",
        name: "Disk between C5 and C6",
        system: "cartilage",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
      {
        key: "disk_l5_s1",
        name: "Disk between L5 and S1",
        system: "cartilage",
      },
      {
        key: "disk_l4_l5",
        name: "Disk between L4 and L5",
        system: "cartilage",
      },
      {
        key: "disk_l3_l4",
        name: "Disk between L3 and L4",
        system: "cartilage",
      },
      {
        key: "disk_l2_l3",
        name: "Disk between L2 and L3",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_7",
        name: "Left cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_7",
        name: "Right cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_6",
        name: "Left cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_6",
        name: "Right cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_5",
        name: "Left cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_5",
        name: "Right cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_4",
        name: "Left cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_4",
        name: "Right cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_3",
        name: "Left cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_3",
        name: "Right cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_2",
        name: "Left cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_2",
        name: "Right cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_1",
        name: "Left cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_1",
        name: "Right cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
      {
        key: "upper_teeth",
        name: "Upper teeth",
        system: "tooth",
      },
      {
        key: "lower_teeth",
        name: "Lower teeth",
        system: "tooth",
      },
    ],
  },
  skeleton_back: {
    title: "The skeleton, from behind",
    view: "back",
    width: 1000,
    height: 2586,
    source: "bodyparts3d",
    parts: [
      {
        key: "mandible",
        name: "Lower jaw (mandible)",
        system: "bone",
      },
      {
        key: "left_zygomatic_bone",
        name: "Left cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "right_zygomatic_bone",
        name: "Right cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "left_palatine_bone",
        name: "Left palatine bone",
        system: "bone",
      },
      {
        key: "right_palatine_bone",
        name: "Right palatine bone",
        system: "bone",
      },
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
      },
      {
        key: "l4",
        name: "Fourth lumbar vertebra (L4)",
        system: "bone",
      },
      {
        key: "l3",
        name: "Third lumbar vertebra (L3)",
        system: "bone",
      },
      {
        key: "l2",
        name: "Second lumbar vertebra (L2)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "c6",
        name: "Sixth cervical vertebra (C6)",
        system: "bone",
      },
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
      },
      {
        key: "c4",
        name: "Fourth cervical vertebra (C4)",
        system: "bone",
      },
      {
        key: "c3",
        name: "Third cervical vertebra (C3)",
        system: "bone",
      },
      {
        key: "c2",
        name: "Axis, the second cervical vertebra (C2)",
        system: "bone",
      },
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "t5",
        name: "Fifth thoracic vertebra (T5)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "left_temporal_bone",
        name: "Left temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "right_temporal_bone",
        name: "Right temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "left_maxilla",
        name: "Left upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "right_maxilla",
        name: "Right upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "occipital_bone",
        name: "Back of the skull (occipital bone)",
        system: "bone",
      },
      {
        key: "left_hip_bone",
        name: "Left hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "right_hip_bone",
        name: "Right hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "left_scapula",
        name: "Left shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "right_scapula",
        name: "Right shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "left_parietal_bone",
        name: "Left parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "right_parietal_bone",
        name: "Right parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "left_sesamoid_bone_of_foot",
        name: "Left sesamoid bones of the big toe",
        system: "bone",
      },
      {
        key: "right_sesamoid_bone_of_foot",
        name: "Right sesamoid bones of the big toe",
        system: "bone",
      },
      {
        key: "left_patella",
        name: "Left kneecap (patella)",
        system: "bone",
      },
      {
        key: "right_patella",
        name: "Right kneecap (patella)",
        system: "bone",
      },
      {
        key: "left_cuboid_bone",
        name: "Left cuboid",
        system: "bone",
      },
      {
        key: "right_cuboid_bone",
        name: "Right cuboid",
        system: "bone",
      },
      {
        key: "left_lateral_cuneiform_bone",
        name: "Left lateral cuneiform",
        system: "bone",
      },
      {
        key: "right_lateral_cuneiform_bone",
        name: "Right lateral cuneiform",
        system: "bone",
      },
      {
        key: "left_navicular_bone_of_foot",
        name: "Left navicular",
        system: "bone",
      },
      {
        key: "right_navicular_bone_of_foot",
        name: "Right navicular",
        system: "bone",
      },
      {
        key: "left_calcaneus",
        name: "Left heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "right_calcaneus",
        name: "Right heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "left_talus",
        name: "Left talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "right_talus",
        name: "Right talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "left_hamate",
        name: "Left hamate",
        system: "bone",
      },
      {
        key: "right_hamate",
        name: "Right hamate",
        system: "bone",
      },
      {
        key: "left_capitate",
        name: "Left capitate",
        system: "bone",
      },
      {
        key: "right_capitate",
        name: "Right capitate",
        system: "bone",
      },
      {
        key: "left_trapezoid",
        name: "Left trapezoid",
        system: "bone",
      },
      {
        key: "right_trapezoid",
        name: "Right trapezoid",
        system: "bone",
      },
      {
        key: "left_trapezium",
        name: "Left trapezium",
        system: "bone",
      },
      {
        key: "right_trapezium",
        name: "Right trapezium",
        system: "bone",
      },
      {
        key: "left_triquetral",
        name: "Left triquetrum (triquetral bone)",
        system: "bone",
      },
      {
        key: "right_triquetral",
        name: "Right triquetrum (triquetral bone)",
        system: "bone",
      },
      {
        key: "left_lunate",
        name: "Left lunate",
        system: "bone",
      },
      {
        key: "right_lunate",
        name: "Right lunate",
        system: "bone",
      },
      {
        key: "left_scaphoid",
        name: "Left scaphoid",
        system: "bone",
      },
      {
        key: "right_scaphoid",
        name: "Right scaphoid",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_little_toe",
        name: "Left little toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_little_toe",
        name: "Right little toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_second_toe",
        name: "Left second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_second_toe",
        name: "Right second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_big_toe",
        name: "Left big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_big_toe",
        name: "Right big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_big_toe",
        name: "Left big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_big_toe",
        name: "Right big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_metatarsal_5",
        name: "Left little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_5",
        name: "Right little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_4",
        name: "Left fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_4",
        name: "Right fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_3",
        name: "Left third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_3",
        name: "Right third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_2",
        name: "Left second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_2",
        name: "Right second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_1",
        name: "Left big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "right_metatarsal_1",
        name: "Right big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "left_fibula",
        name: "Left fibula",
        system: "bone",
      },
      {
        key: "right_fibula",
        name: "Right fibula",
        system: "bone",
      },
      {
        key: "left_tibia",
        name: "Left shin bone (tibia)",
        system: "bone",
      },
      {
        key: "right_tibia",
        name: "Right shin bone (tibia)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_little_finger",
        name: "Right little finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_little_finger",
        name: "Left little finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_little_finger",
        name: "Right little finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_little_finger",
        name: "Left little finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_little_finger",
        name: "Left little finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_little_finger",
        name: "Right little finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_ring_finger",
        name: "Right ring finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_ring_finger",
        name: "Left ring finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_ring_finger",
        name: "Right ring finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_ring_finger",
        name: "Left ring finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_ring_finger",
        name: "Left ring finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_ring_finger",
        name: "Right ring finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_middle_finger",
        name: "Right middle finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_middle_finger",
        name: "Left middle finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_middle_finger",
        name: "Right middle finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_middle_finger",
        name: "Left middle finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_middle_finger",
        name: "Left middle finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_middle_finger",
        name: "Right middle finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_index_finger",
        name: "Right index finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_index_finger",
        name: "Left index finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "right_middle_phalanx_of_index_finger",
        name: "Right index finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_index_finger",
        name: "Left index finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_index_finger",
        name: "Left index finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_index_finger",
        name: "Right index finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_distal_phalanx_of_thumb",
        name: "Right thumb's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_thumb",
        name: "Left thumb's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_thumb",
        name: "Left thumb's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "right_proximal_phalanx_of_thumb",
        name: "Right thumb's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_ulna",
        name: "Left ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "right_ulna",
        name: "Right ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "left_radius",
        name: "Left radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "right_radius",
        name: "Right radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "left_clavicle",
        name: "Left collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "right_clavicle",
        name: "Right collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "left_humerus",
        name: "Left upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "right_humerus",
        name: "Right upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "left_metacarpal_5",
        name: "Left little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_5",
        name: "Right little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_4",
        name: "Left ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_4",
        name: "Right ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_3",
        name: "Left middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_3",
        name: "Right middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_2",
        name: "Left index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_2",
        name: "Right index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_1",
        name: "Left thumb's hand bone (first metacarpal)",
        system: "bone",
      },
      {
        key: "right_metacarpal_1",
        name: "Right thumb's hand bone (first metacarpal)",
        system: "bone",
      },
      {
        key: "left_femur",
        name: "Left thigh bone (femur)",
        system: "bone",
      },
      {
        key: "right_femur",
        name: "Right thigh bone (femur)",
        system: "bone",
      },
      {
        key: "left_rib_10",
        name: "Left tenth rib",
        system: "bone",
      },
      {
        key: "right_rib_10",
        name: "Right tenth rib",
        system: "bone",
      },
      {
        key: "left_rib_9",
        name: "Left ninth rib",
        system: "bone",
      },
      {
        key: "right_rib_9",
        name: "Right ninth rib",
        system: "bone",
      },
      {
        key: "left_rib_8",
        name: "Left eighth rib",
        system: "bone",
      },
      {
        key: "right_rib_8",
        name: "Right eighth rib",
        system: "bone",
      },
      {
        key: "left_rib_12",
        name: "Left twelfth rib",
        system: "bone",
      },
      {
        key: "right_rib_12",
        name: "Right twelfth rib",
        system: "bone",
      },
      {
        key: "left_rib_11",
        name: "Left eleventh rib",
        system: "bone",
      },
      {
        key: "right_rib_11",
        name: "Right eleventh rib",
        system: "bone",
      },
      {
        key: "left_rib_2",
        name: "Left second rib",
        system: "bone",
      },
      {
        key: "right_rib_2",
        name: "Right second rib",
        system: "bone",
      },
      {
        key: "left_rib_1",
        name: "Left first rib",
        system: "bone",
      },
      {
        key: "right_rib_1",
        name: "Right first rib",
        system: "bone",
      },
      {
        key: "left_rib_6",
        name: "Left sixth rib",
        system: "bone",
      },
      {
        key: "right_rib_6",
        name: "Right sixth rib",
        system: "bone",
      },
      {
        key: "left_rib_7",
        name: "Left seventh rib",
        system: "bone",
      },
      {
        key: "right_rib_7",
        name: "Right seventh rib",
        system: "bone",
      },
      {
        key: "left_rib_5",
        name: "Left fifth rib",
        system: "bone",
      },
      {
        key: "right_rib_5",
        name: "Right fifth rib",
        system: "bone",
      },
      {
        key: "left_rib_4",
        name: "Left fourth rib",
        system: "bone",
      },
      {
        key: "right_rib_4",
        name: "Right fourth rib",
        system: "bone",
      },
      {
        key: "left_rib_3",
        name: "Left third rib",
        system: "bone",
      },
      {
        key: "right_rib_3",
        name: "Right third rib",
        system: "bone",
      },
      {
        key: "body_of_sternum",
        name: "Main part of the breastbone (body of the sternum)",
        system: "bone",
      },
      {
        key: "manubrium",
        name: "Top of the breastbone (manubrium)",
        system: "bone",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_l5_s1",
        name: "Disk between L5 and S1",
        system: "cartilage",
      },
      {
        key: "disk_l4_l5",
        name: "Disk between L4 and L5",
        system: "cartilage",
      },
      {
        key: "disk_l2_l3",
        name: "Disk between L2 and L3",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_7",
        name: "Left cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_7",
        name: "Right cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_6",
        name: "Left cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_6",
        name: "Right cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_5",
        name: "Left cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_5",
        name: "Right cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_4",
        name: "Left cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_4",
        name: "Right cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_3",
        name: "Left cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_3",
        name: "Right cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_2",
        name: "Left cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_2",
        name: "Right cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_1",
        name: "Left cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_1",
        name: "Right cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
      {
        key: "upper_teeth",
        name: "Upper teeth",
        system: "tooth",
      },
      {
        key: "lower_teeth",
        name: "Lower teeth",
        system: "tooth",
      },
    ],
  },
  skeleton_side: {
    title: "The skeleton, from the left side",
    view: "left",
    width: 413,
    height: 2600,
    source: "bodyparts3d",
    parts: [
      {
        key: "hyoid_bone",
        name: "Hyoid bone",
        system: "bone",
      },
      {
        key: "mandible",
        name: "Lower jaw (mandible)",
        system: "bone",
      },
      {
        key: "left_zygomatic_bone",
        name: "Left cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "left_palatine_bone",
        name: "Left palatine bone",
        system: "bone",
      },
      {
        key: "left_lacrimal_bone",
        name: "Left lacrimal bone",
        system: "bone",
      },
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
      },
      {
        key: "l4",
        name: "Fourth lumbar vertebra (L4)",
        system: "bone",
      },
      {
        key: "l3",
        name: "Third lumbar vertebra (L3)",
        system: "bone",
      },
      {
        key: "l2",
        name: "Second lumbar vertebra (L2)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "c6",
        name: "Sixth cervical vertebra (C6)",
        system: "bone",
      },
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
      },
      {
        key: "c4",
        name: "Fourth cervical vertebra (C4)",
        system: "bone",
      },
      {
        key: "c3",
        name: "Third cervical vertebra (C3)",
        system: "bone",
      },
      {
        key: "c2",
        name: "Axis, the second cervical vertebra (C2)",
        system: "bone",
      },
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "t5",
        name: "Fifth thoracic vertebra (T5)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "ethmoid",
        name: "Ethmoid bone",
        system: "bone",
      },
      {
        key: "left_temporal_bone",
        name: "Left temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "sphenoid_bone",
        name: "Sphenoid bone",
        system: "bone",
      },
      {
        key: "left_maxilla",
        name: "Left upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "left_nasal_bone",
        name: "Left nasal bone",
        system: "bone",
      },
      {
        key: "occipital_bone",
        name: "Back of the skull (occipital bone)",
        system: "bone",
      },
      {
        key: "frontal_bone",
        name: "Forehead bone (frontal bone)",
        system: "bone",
      },
      {
        key: "left_hip_bone",
        name: "Left hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "left_scapula",
        name: "Left shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "left_parietal_bone",
        name: "Left parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "left_patella",
        name: "Left kneecap (patella)",
        system: "bone",
      },
      {
        key: "left_cuboid_bone",
        name: "Left cuboid",
        system: "bone",
      },
      {
        key: "left_lateral_cuneiform_bone",
        name: "Left lateral cuneiform",
        system: "bone",
      },
      {
        key: "left_intermediate_cuneiform_bone",
        name: "Left intermediate cuneiform",
        system: "bone",
      },
      {
        key: "left_medial_cuneiform_bone",
        name: "Left medial cuneiform",
        system: "bone",
      },
      {
        key: "left_navicular_bone_of_foot",
        name: "Left navicular",
        system: "bone",
      },
      {
        key: "left_calcaneus",
        name: "Left heel bone (calcaneus)",
        system: "bone",
      },
      {
        key: "left_talus",
        name: "Left talus (the foot's top bone, in the ankle joint)",
        system: "bone",
      },
      {
        key: "left_hamate",
        name: "Left hamate",
        system: "bone",
      },
      {
        key: "left_capitate",
        name: "Left capitate",
        system: "bone",
      },
      {
        key: "left_trapezoid",
        name: "Left trapezoid",
        system: "bone",
      },
      {
        key: "left_trapezium",
        name: "Left trapezium",
        system: "bone",
      },
      {
        key: "left_pisiform",
        name: "Left pisiform",
        system: "bone",
      },
      {
        key: "left_lunate",
        name: "Left lunate",
        system: "bone",
      },
      {
        key: "left_scaphoid",
        name: "Left scaphoid",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_little_toe",
        name: "Left little toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_little_toe",
        name: "Left little toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_little_toe",
        name: "Left little toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_fourth_toe",
        name: "Left fourth toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_fourth_toe",
        name: "Left fourth toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_fourth_toe",
        name: "Left fourth toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_third_toe",
        name: "Left third toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_third_toe",
        name: "Left third toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_third_toe",
        name: "Left third toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_second_toe",
        name: "Left second toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_second_toe",
        name: "Left second toe's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_second_toe",
        name: "Left second toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_big_toe",
        name: "Left big toe's bone nearest the foot (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_big_toe",
        name: "Left big toe's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_metatarsal_5",
        name: "Left little toe's foot bone (fifth metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_4",
        name: "Left fourth toe's foot bone (fourth metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_3",
        name: "Left third toe's foot bone (third metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_2",
        name: "Left second toe's foot bone (second metatarsal)",
        system: "bone",
      },
      {
        key: "left_metatarsal_1",
        name: "Left big toe's foot bone (first metatarsal)",
        system: "bone",
      },
      {
        key: "left_fibula",
        name: "Left fibula",
        system: "bone",
      },
      {
        key: "left_tibia",
        name: "Left shin bone (tibia)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_little_finger",
        name: "Left little finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_little_finger",
        name: "Left little finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_little_finger",
        name: "Left little finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_ring_finger",
        name: "Left ring finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_ring_finger",
        name: "Left ring finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_ring_finger",
        name: "Left ring finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_middle_finger",
        name: "Left middle finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_middle_finger",
        name: "Left middle finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_middle_finger",
        name: "Left middle finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_index_finger",
        name: "Left index finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_middle_phalanx_of_index_finger",
        name: "Left index finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_index_finger",
        name: "Left index finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_distal_phalanx_of_thumb",
        name: "Left thumb's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "left_proximal_phalanx_of_thumb",
        name: "Left thumb's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "left_ulna",
        name: "Left ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "left_radius",
        name: "Left radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "left_clavicle",
        name: "Left collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "left_humerus",
        name: "Left upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "left_metacarpal_5",
        name: "Left little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_4",
        name: "Left ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_3",
        name: "Left middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_2",
        name: "Left index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "left_metacarpal_1",
        name: "Left thumb's hand bone (first metacarpal)",
        system: "bone",
      },
      {
        key: "left_femur",
        name: "Left thigh bone (femur)",
        system: "bone",
      },
      {
        key: "left_rib_10",
        name: "Left tenth rib",
        system: "bone",
      },
      {
        key: "left_rib_9",
        name: "Left ninth rib",
        system: "bone",
      },
      {
        key: "left_rib_8",
        name: "Left eighth rib",
        system: "bone",
      },
      {
        key: "left_rib_12",
        name: "Left twelfth rib",
        system: "bone",
      },
      {
        key: "left_rib_11",
        name: "Left eleventh rib",
        system: "bone",
      },
      {
        key: "left_rib_2",
        name: "Left second rib",
        system: "bone",
      },
      {
        key: "left_rib_1",
        name: "Left first rib",
        system: "bone",
      },
      {
        key: "left_rib_6",
        name: "Left sixth rib",
        system: "bone",
      },
      {
        key: "left_rib_7",
        name: "Left seventh rib",
        system: "bone",
      },
      {
        key: "left_rib_5",
        name: "Left fifth rib",
        system: "bone",
      },
      {
        key: "left_rib_4",
        name: "Left fourth rib",
        system: "bone",
      },
      {
        key: "left_rib_3",
        name: "Left third rib",
        system: "bone",
      },
      {
        key: "body_of_sternum",
        name: "Main part of the breastbone (body of the sternum)",
        system: "bone",
      },
      {
        key: "manubrium",
        name: "Top of the breastbone (manubrium)",
        system: "bone",
      },
      {
        key: "disk_c2_c3",
        name: "Disk between C2 and C3",
        system: "cartilage",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_c5_c6",
        name: "Disk between C5 and C6",
        system: "cartilage",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
      {
        key: "disk_c3_c4",
        name: "Disk between C3 and C4",
        system: "cartilage",
      },
      {
        key: "disk_l3_l4",
        name: "Disk between L3 and L4",
        system: "cartilage",
      },
      {
        key: "disk_l2_l3",
        name: "Disk between L2 and L3",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t7_t8",
        name: "Disk between T7 and T8",
        system: "cartilage",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
      {
        key: "disk_t5_t6",
        name: "Disk between T5 and T6",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_7",
        name: "Left cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_6",
        name: "Left cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_5",
        name: "Left cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_4",
        name: "Left cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_3",
        name: "Left cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_2",
        name: "Left cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_1",
        name: "Left cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
      {
        key: "upper_teeth",
        name: "Upper teeth",
        system: "tooth",
      },
      {
        key: "lower_teeth",
        name: "Lower teeth",
        system: "tooth",
      },
    ],
  },
  skull: {
    title: "The skull, from the front",
    view: "front",
    width: 1000,
    height: 1390,
    source: "bodyparts3d",
    parts: [
      {
        key: "left_inferior_nasal_concha",
        name: "Left inferior nasal concha",
        system: "bone",
      },
      {
        key: "right_inferior_nasal_concha",
        name: "Right inferior nasal concha",
        system: "bone",
      },
      {
        key: "mandible",
        name: "Lower jaw (mandible)",
        system: "bone",
      },
      {
        key: "left_zygomatic_bone",
        name: "Left cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "right_zygomatic_bone",
        name: "Right cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "left_palatine_bone",
        name: "Left palatine bone",
        system: "bone",
      },
      {
        key: "right_palatine_bone",
        name: "Right palatine bone",
        system: "bone",
      },
      {
        key: "left_lacrimal_bone",
        name: "Left lacrimal bone",
        system: "bone",
      },
      {
        key: "right_lacrimal_bone",
        name: "Right lacrimal bone",
        system: "bone",
      },
      {
        key: "vomer",
        name: "Vomer",
        system: "bone",
      },
      {
        key: "ethmoid",
        name: "Ethmoid bone",
        system: "bone",
      },
      {
        key: "left_temporal_bone",
        name: "Left temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "right_temporal_bone",
        name: "Right temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "sphenoid_bone",
        name: "Sphenoid bone",
        system: "bone",
      },
      {
        key: "left_maxilla",
        name: "Left upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "right_maxilla",
        name: "Right upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "left_nasal_bone",
        name: "Left nasal bone",
        system: "bone",
      },
      {
        key: "right_nasal_bone",
        name: "Right nasal bone",
        system: "bone",
      },
      {
        key: "occipital_bone",
        name: "Back of the skull (occipital bone)",
        system: "bone",
      },
      {
        key: "frontal_bone",
        name: "Forehead bone (frontal bone)",
        system: "bone",
      },
      {
        key: "left_parietal_bone",
        name: "Left parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "right_parietal_bone",
        name: "Right parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "upper_teeth",
        name: "Upper teeth",
        system: "tooth",
      },
      {
        key: "lower_teeth",
        name: "Lower teeth",
        system: "tooth",
      },
    ],
  },
  skull_base: {
    title: "The skull, from below, without the lower jaw",
    view: "bottom",
    width: 1000,
    height: 1354,
    source: "bodyparts3d",
    parts: [
      {
        key: "right_inferior_nasal_concha",
        name: "Right inferior nasal concha",
        system: "bone",
      },
      {
        key: "left_zygomatic_bone",
        name: "Left cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "right_zygomatic_bone",
        name: "Right cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "left_palatine_bone",
        name: "Left palatine bone",
        system: "bone",
      },
      {
        key: "right_palatine_bone",
        name: "Right palatine bone",
        system: "bone",
      },
      {
        key: "vomer",
        name: "Vomer",
        system: "bone",
      },
      {
        key: "ethmoid",
        name: "Ethmoid bone",
        system: "bone",
      },
      {
        key: "left_temporal_bone",
        name: "Left temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "right_temporal_bone",
        name: "Right temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "sphenoid_bone",
        name: "Sphenoid bone",
        system: "bone",
      },
      {
        key: "left_maxilla",
        name: "Left upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "right_maxilla",
        name: "Right upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "left_nasal_bone",
        name: "Left nasal bone",
        system: "bone",
      },
      {
        key: "right_nasal_bone",
        name: "Right nasal bone",
        system: "bone",
      },
      {
        key: "occipital_bone",
        name: "Back of the skull (occipital bone)",
        system: "bone",
      },
      {
        key: "frontal_bone",
        name: "Forehead bone (frontal bone)",
        system: "bone",
      },
      {
        key: "left_parietal_bone",
        name: "Left parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "right_parietal_bone",
        name: "Right parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "upper_teeth",
        name: "Upper teeth",
        system: "tooth",
      },
    ],
  },
  skull_side: {
    title: "The skull, from the left side",
    view: "left",
    width: 1000,
    height: 1026,
    source: "bodyparts3d",
    parts: [
      {
        key: "hyoid_bone",
        name: "Hyoid bone",
        system: "bone",
      },
      {
        key: "mandible",
        name: "Lower jaw (mandible)",
        system: "bone",
      },
      {
        key: "left_zygomatic_bone",
        name: "Left cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "left_palatine_bone",
        name: "Left palatine bone",
        system: "bone",
      },
      {
        key: "left_lacrimal_bone",
        name: "Left lacrimal bone",
        system: "bone",
      },
      {
        key: "ethmoid",
        name: "Ethmoid bone",
        system: "bone",
      },
      {
        key: "left_temporal_bone",
        name: "Left temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "sphenoid_bone",
        name: "Sphenoid bone",
        system: "bone",
      },
      {
        key: "left_maxilla",
        name: "Left upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "right_maxilla",
        name: "Right upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "left_nasal_bone",
        name: "Left nasal bone",
        system: "bone",
      },
      {
        key: "right_nasal_bone",
        name: "Right nasal bone",
        system: "bone",
      },
      {
        key: "occipital_bone",
        name: "Back of the skull (occipital bone)",
        system: "bone",
      },
      {
        key: "frontal_bone",
        name: "Forehead bone (frontal bone)",
        system: "bone",
      },
      {
        key: "left_parietal_bone",
        name: "Left parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "right_parietal_bone",
        name: "Right parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "upper_teeth",
        name: "Upper teeth",
        system: "tooth",
      },
      {
        key: "lower_teeth",
        name: "Lower teeth",
        system: "tooth",
      },
    ],
  },
  skull_top: {
    title: "The skull, from above",
    view: "top",
    width: 1000,
    height: 1354,
    source: "bodyparts3d",
    parts: [
      {
        key: "left_zygomatic_bone",
        name: "Left cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "right_zygomatic_bone",
        name: "Right cheekbone (zygomatic bone)",
        system: "bone",
      },
      {
        key: "left_temporal_bone",
        name: "Left temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "right_temporal_bone",
        name: "Right temporal bone (around the ear)",
        system: "bone",
      },
      {
        key: "left_maxilla",
        name: "Left upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "right_maxilla",
        name: "Right upper jaw (maxilla)",
        system: "bone",
      },
      {
        key: "left_nasal_bone",
        name: "Left nasal bone",
        system: "bone",
      },
      {
        key: "right_nasal_bone",
        name: "Right nasal bone",
        system: "bone",
      },
      {
        key: "occipital_bone",
        name: "Back of the skull (occipital bone)",
        system: "bone",
      },
      {
        key: "frontal_bone",
        name: "Forehead bone (frontal bone)",
        system: "bone",
      },
      {
        key: "left_parietal_bone",
        name: "Left parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "right_parietal_bone",
        name: "Right parietal bone (side and top of the skull)",
        system: "bone",
      },
      {
        key: "upper_teeth",
        name: "Upper teeth",
        system: "tooth",
      },
    ],
  },
  spinal_cord: {
    title:
      "The spinal cord by segment, with the disks of the spine, from behind",
    view: "back",
    width: 168,
    height: 2000,
    source: "hra",
    parts: [
      {
        key: "c1_segment",
        name: "C1 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c2_segment",
        name: "C2 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c3_segment",
        name: "C3 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c4_segment",
        name: "C4 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c5_segment",
        name: "C5 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c6_segment",
        name: "C6 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c7_segment",
        name: "C7 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c8_segment",
        name: "C8 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "t1_segment",
        name: "T1 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t2_segment",
        name: "T2 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t3_segment",
        name: "T3 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t4_segment",
        name: "T4 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t5_segment",
        name: "T5 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t6_segment",
        name: "T6 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t7_segment",
        name: "T7 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t8_segment",
        name: "T8 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t9_segment",
        name: "T9 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t10_segment",
        name: "T10 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t11_segment",
        name: "T11 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t12_segment",
        name: "T12 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "l1_segment",
        name: "L1 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "l2_segment",
        name: "L2 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "l3_segment",
        name: "L3 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "l4_segment",
        name: "L4 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "l5_segment",
        name: "L5 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "s1_segment",
        name: "S1 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "s2_segment",
        name: "S2 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "s3_segment",
        name: "S3 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "s4_segment",
        name: "S4 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "s5_segment",
        name: "S5 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "disk_c2_c3",
        name: "Disk between C2 and C3",
        system: "cartilage",
      },
      {
        key: "disk_c3_c4",
        name: "Disk between C3 and C4",
        system: "cartilage",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
      {
        key: "disk_c5_c6",
        name: "Disk between C5 and C6",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t7_t8",
        name: "Disk between T7 and T8",
        system: "cartilage",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
      {
        key: "disk_t5_t6",
        name: "Disk between T5 and T6",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t3_t4",
        name: "Disk between T3 and T4",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "disk_l2_l3",
        name: "Disk between L2 and L3",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
    ],
  },
  spinal_cord_side: {
    title:
      "The spinal cord by segment, with the disks of the spine, from the left side",
    view: "left",
    width: 411,
    height: 2000,
    source: "hra",
    parts: [
      {
        key: "c1_segment",
        name: "C1 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c2_segment",
        name: "C2 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c3_segment",
        name: "C3 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c4_segment",
        name: "C4 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c5_segment",
        name: "C5 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c6_segment",
        name: "C6 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c7_segment",
        name: "C7 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "c8_segment",
        name: "C8 segment of the spinal cord (neck)",
        system: "nerve",
      },
      {
        key: "t1_segment",
        name: "T1 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t2_segment",
        name: "T2 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t3_segment",
        name: "T3 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t4_segment",
        name: "T4 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t5_segment",
        name: "T5 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t6_segment",
        name: "T6 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t7_segment",
        name: "T7 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t8_segment",
        name: "T8 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t9_segment",
        name: "T9 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t10_segment",
        name: "T10 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t11_segment",
        name: "T11 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "t12_segment",
        name: "T12 segment of the spinal cord (chest)",
        system: "nerve",
      },
      {
        key: "l1_segment",
        name: "L1 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "l2_segment",
        name: "L2 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "l3_segment",
        name: "L3 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "l4_segment",
        name: "L4 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "l5_segment",
        name: "L5 segment of the spinal cord (lower back)",
        system: "nerve",
      },
      {
        key: "s1_segment",
        name: "S1 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "s2_segment",
        name: "S2 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "s3_segment",
        name: "S3 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "s4_segment",
        name: "S4 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "s5_segment",
        name: "S5 segment of the spinal cord (base of the spine)",
        system: "nerve",
      },
      {
        key: "disk_c2_c3",
        name: "Disk between C2 and C3",
        system: "cartilage",
      },
      {
        key: "disk_c3_c4",
        name: "Disk between C3 and C4",
        system: "cartilage",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
      {
        key: "disk_c5_c6",
        name: "Disk between C5 and C6",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t7_t8",
        name: "Disk between T7 and T8",
        system: "cartilage",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
      {
        key: "disk_t5_t6",
        name: "Disk between T5 and T6",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t3_t4",
        name: "Disk between T3 and T4",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
    ],
  },
  spine: {
    title: "The spine, from the front",
    view: "front",
    width: 374,
    height: 2000,
    source: "bodyparts3d",
    parts: [
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
      },
      {
        key: "l4",
        name: "Fourth lumbar vertebra (L4)",
        system: "bone",
      },
      {
        key: "l3",
        name: "Third lumbar vertebra (L3)",
        system: "bone",
      },
      {
        key: "l2",
        name: "Second lumbar vertebra (L2)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "c6",
        name: "Sixth cervical vertebra (C6)",
        system: "bone",
      },
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
      },
      {
        key: "c4",
        name: "Fourth cervical vertebra (C4)",
        system: "bone",
      },
      {
        key: "c3",
        name: "Third cervical vertebra (C3)",
        system: "bone",
      },
      {
        key: "c2",
        name: "Axis, the second cervical vertebra (C2)",
        system: "bone",
      },
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "t5",
        name: "Fifth thoracic vertebra (T5)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "disk_c2_c3",
        name: "Disk between C2 and C3",
        system: "cartilage",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_c5_c6",
        name: "Disk between C5 and C6",
        system: "cartilage",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
      {
        key: "disk_c3_c4",
        name: "Disk between C3 and C4",
        system: "cartilage",
      },
      {
        key: "disk_l5_s1",
        name: "Disk between L5 and S1",
        system: "cartilage",
      },
      {
        key: "disk_l4_l5",
        name: "Disk between L4 and L5",
        system: "cartilage",
      },
      {
        key: "disk_l3_l4",
        name: "Disk between L3 and L4",
        system: "cartilage",
      },
      {
        key: "disk_l2_l3",
        name: "Disk between L2 and L3",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t7_t8",
        name: "Disk between T7 and T8",
        system: "cartilage",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
      {
        key: "disk_t5_t6",
        name: "Disk between T5 and T6",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t3_t4",
        name: "Disk between T3 and T4",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  spine_back: {
    title: "The spine, from behind",
    view: "back",
    width: 374,
    height: 2000,
    source: "bodyparts3d",
    parts: [
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
      },
      {
        key: "l4",
        name: "Fourth lumbar vertebra (L4)",
        system: "bone",
      },
      {
        key: "l3",
        name: "Third lumbar vertebra (L3)",
        system: "bone",
      },
      {
        key: "l2",
        name: "Second lumbar vertebra (L2)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "c6",
        name: "Sixth cervical vertebra (C6)",
        system: "bone",
      },
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
      },
      {
        key: "c4",
        name: "Fourth cervical vertebra (C4)",
        system: "bone",
      },
      {
        key: "c3",
        name: "Third cervical vertebra (C3)",
        system: "bone",
      },
      {
        key: "c2",
        name: "Axis, the second cervical vertebra (C2)",
        system: "bone",
      },
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "t5",
        name: "Fifth thoracic vertebra (T5)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_c5_c6",
        name: "Disk between C5 and C6",
        system: "cartilage",
      },
      {
        key: "disk_l5_s1",
        name: "Disk between L5 and S1",
        system: "cartilage",
      },
      {
        key: "disk_l4_l5",
        name: "Disk between L4 and L5",
        system: "cartilage",
      },
      {
        key: "disk_l2_l3",
        name: "Disk between L2 and L3",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  spine_side: {
    title: "The spine, from the left side",
    view: "left",
    width: 388,
    height: 2000,
    source: "bodyparts3d",
    parts: [
      {
        key: "sacrum",
        name: "Sacrum",
        system: "bone",
      },
      {
        key: "l5",
        name: "Fifth lumbar vertebra (L5)",
        system: "bone",
      },
      {
        key: "l4",
        name: "Fourth lumbar vertebra (L4)",
        system: "bone",
      },
      {
        key: "l3",
        name: "Third lumbar vertebra (L3)",
        system: "bone",
      },
      {
        key: "l2",
        name: "Second lumbar vertebra (L2)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "c6",
        name: "Sixth cervical vertebra (C6)",
        system: "bone",
      },
      {
        key: "c5",
        name: "Fifth cervical vertebra (C5)",
        system: "bone",
      },
      {
        key: "c4",
        name: "Fourth cervical vertebra (C4)",
        system: "bone",
      },
      {
        key: "c3",
        name: "Third cervical vertebra (C3)",
        system: "bone",
      },
      {
        key: "c2",
        name: "Axis, the second cervical vertebra (C2)",
        system: "bone",
      },
      {
        key: "c1",
        name: "Atlas, the first cervical vertebra (C1)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "t5",
        name: "Fifth thoracic vertebra (T5)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "disk_c2_c3",
        name: "Disk between C2 and C3",
        system: "cartilage",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_c5_c6",
        name: "Disk between C5 and C6",
        system: "cartilage",
      },
      {
        key: "disk_c4_c5",
        name: "Disk between C4 and C5",
        system: "cartilage",
      },
      {
        key: "disk_c3_c4",
        name: "Disk between C3 and C4",
        system: "cartilage",
      },
      {
        key: "disk_l5_s1",
        name: "Disk between L5 and S1",
        system: "cartilage",
      },
      {
        key: "disk_l4_l5",
        name: "Disk between L4 and L5",
        system: "cartilage",
      },
      {
        key: "disk_l3_l4",
        name: "Disk between L3 and L4",
        system: "cartilage",
      },
      {
        key: "disk_l2_l3",
        name: "Disk between L2 and L3",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t7_t8",
        name: "Disk between T7 and T8",
        system: "cartilage",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
      {
        key: "disk_t5_t6",
        name: "Disk between T5 and T6",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t3_t4",
        name: "Disk between T3 and T4",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  tear_system: {
    title: "The left eye's tear system, from the front",
    view: "front",
    width: 1000,
    height: 1272,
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
        key: "upper_tarsal_plate",
        name: "Upper eyelid's plate (tarsus)",
        system: "ligament",
      },
      {
        key: "lower_tarsal_plate",
        name: "Lower eyelid's plate (tarsus)",
        system: "ligament",
      },
      {
        key: "lacrimal_gland",
        name: "Tear gland (lacrimal gland)",
        system: "gland",
      },
      {
        key: "lacrimal_lake",
        name: "Lacrimal lake (where tears pool)",
        system: "humor",
      },
      {
        key: "lacrimal_canaliculus",
        name: "Tear canals (lacrimal canaliculi)",
        system: "urinary",
      },
      {
        key: "lacrimal_sac",
        name: "Tear sac (lacrimal sac)",
        system: "urinary",
      },
      {
        key: "nasolacrimal_duct",
        name: "Tear duct to the nose (nasolacrimal duct)",
        system: "urinary",
      },
    ],
  },
  thigh: {
    title: "The thigh's bone (femur), from the front",
    view: "front",
    width: 478,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 478,
      height: 1600,
    },
    parts: [
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
      {
        key: "hip_bone",
        name: "Hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "patella",
        name: "Kneecap (patella)",
        system: "bone",
      },
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
    ],
  },
  thigh_side: {
    title: "The thigh's bone (femur), from the outer side",
    view: "lateral",
    width: 299,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 299,
      height: 1600,
    },
    parts: [
      {
        key: "femur",
        name: "Thigh bone (femur)",
        system: "bone",
      },
      {
        key: "hip_bone",
        name: "Hip bone (one half of the pelvis)",
        system: "bone",
      },
      {
        key: "patella",
        name: "Kneecap (patella)",
        system: "bone",
      },
      {
        key: "fibula",
        name: "Fibula",
        system: "bone",
      },
      {
        key: "tibia",
        name: "Shin bone (tibia)",
        system: "bone",
      },
    ],
  },
  thoracic_spine: {
    title: "The thoracic spine (T1 to T12), from the front",
    view: "front",
    width: 366,
    height: 1400,
    source: "bodyparts3d",
    parts: [
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "t5",
        name: "Fifth thoracic vertebra (T5)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t7_t8",
        name: "Disk between T7 and T8",
        system: "cartilage",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
      {
        key: "disk_t5_t6",
        name: "Disk between T5 and T6",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t3_t4",
        name: "Disk between T3 and T4",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  thoracic_spine_side: {
    title: "The thoracic spine (T1 to T12), from the left side",
    view: "left",
    width: 479,
    height: 1400,
    source: "bodyparts3d",
    parts: [
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "t5",
        name: "Fifth thoracic vertebra (T5)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "c7",
        name: "Seventh cervical vertebra (C7)",
        system: "bone",
      },
      {
        key: "l1",
        name: "First lumbar vertebra (L1)",
        system: "bone",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_c6_c7",
        name: "Disk between C6 and C7",
        system: "cartilage",
      },
      {
        key: "disk_l1_l2",
        name: "Disk between L1 and L2",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t7_t8",
        name: "Disk between T7 and T8",
        system: "cartilage",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
      {
        key: "disk_t5_t6",
        name: "Disk between T5 and T6",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t3_t4",
        name: "Disk between T3 and T4",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  thoracic_vertebra: {
    title: "A thoracic vertebra (T7) and the disk on it, from above",
    view: "top",
    width: 1000,
    height: 915,
    source: "bodyparts3d",
    parts: [
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
    ],
  },
  thoracic_vertebra_side: {
    title:
      "Two thoracic vertebrae (T6 and T7) and the disk between, from the left side",
    view: "left",
    width: 1000,
    height: 1300,
    source: "bodyparts3d",
    parts: [
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
    ],
  },
  thorax: {
    title: "The chest's bones (rib cage), from the front",
    view: "front",
    width: 1000,
    height: 1332,
    source: "bodyparts3d",
    parts: [
      {
        key: "left_rib_10",
        name: "Left tenth rib",
        system: "bone",
      },
      {
        key: "right_rib_10",
        name: "Right tenth rib",
        system: "bone",
      },
      {
        key: "left_rib_9",
        name: "Left ninth rib",
        system: "bone",
      },
      {
        key: "right_rib_9",
        name: "Right ninth rib",
        system: "bone",
      },
      {
        key: "left_rib_8",
        name: "Left eighth rib",
        system: "bone",
      },
      {
        key: "right_rib_8",
        name: "Right eighth rib",
        system: "bone",
      },
      {
        key: "left_rib_12",
        name: "Left twelfth rib",
        system: "bone",
      },
      {
        key: "right_rib_12",
        name: "Right twelfth rib",
        system: "bone",
      },
      {
        key: "left_rib_11",
        name: "Left eleventh rib",
        system: "bone",
      },
      {
        key: "right_rib_11",
        name: "Right eleventh rib",
        system: "bone",
      },
      {
        key: "left_rib_2",
        name: "Left second rib",
        system: "bone",
      },
      {
        key: "right_rib_2",
        name: "Right second rib",
        system: "bone",
      },
      {
        key: "left_rib_1",
        name: "Left first rib",
        system: "bone",
      },
      {
        key: "right_rib_1",
        name: "Right first rib",
        system: "bone",
      },
      {
        key: "left_rib_6",
        name: "Left sixth rib",
        system: "bone",
      },
      {
        key: "right_rib_6",
        name: "Right sixth rib",
        system: "bone",
      },
      {
        key: "left_rib_7",
        name: "Left seventh rib",
        system: "bone",
      },
      {
        key: "right_rib_7",
        name: "Right seventh rib",
        system: "bone",
      },
      {
        key: "left_rib_5",
        name: "Left fifth rib",
        system: "bone",
      },
      {
        key: "right_rib_5",
        name: "Right fifth rib",
        system: "bone",
      },
      {
        key: "left_rib_4",
        name: "Left fourth rib",
        system: "bone",
      },
      {
        key: "right_rib_4",
        name: "Right fourth rib",
        system: "bone",
      },
      {
        key: "left_rib_3",
        name: "Left third rib",
        system: "bone",
      },
      {
        key: "right_rib_3",
        name: "Right third rib",
        system: "bone",
      },
      {
        key: "body_of_sternum",
        name: "Main part of the breastbone (body of the sternum)",
        system: "bone",
      },
      {
        key: "manubrium",
        name: "Top of the breastbone (manubrium)",
        system: "bone",
      },
      {
        key: "xiphoid_process",
        name: "Tip of the breastbone (xiphoid process)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_7",
        name: "Left cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_7",
        name: "Right cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_6",
        name: "Left cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_6",
        name: "Right cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_5",
        name: "Left cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_5",
        name: "Right cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_4",
        name: "Left cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_4",
        name: "Right cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_3",
        name: "Left cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_3",
        name: "Right cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_2",
        name: "Left cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_2",
        name: "Right cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_1",
        name: "Left cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_1",
        name: "Right cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  thorax_back: {
    title: "The chest's bones (rib cage), from behind",
    view: "back",
    width: 1000,
    height: 1332,
    source: "bodyparts3d",
    parts: [
      {
        key: "left_rib_10",
        name: "Left tenth rib",
        system: "bone",
      },
      {
        key: "right_rib_10",
        name: "Right tenth rib",
        system: "bone",
      },
      {
        key: "left_rib_9",
        name: "Left ninth rib",
        system: "bone",
      },
      {
        key: "right_rib_9",
        name: "Right ninth rib",
        system: "bone",
      },
      {
        key: "left_rib_8",
        name: "Left eighth rib",
        system: "bone",
      },
      {
        key: "right_rib_8",
        name: "Right eighth rib",
        system: "bone",
      },
      {
        key: "left_rib_12",
        name: "Left twelfth rib",
        system: "bone",
      },
      {
        key: "right_rib_12",
        name: "Right twelfth rib",
        system: "bone",
      },
      {
        key: "left_rib_11",
        name: "Left eleventh rib",
        system: "bone",
      },
      {
        key: "right_rib_11",
        name: "Right eleventh rib",
        system: "bone",
      },
      {
        key: "left_rib_2",
        name: "Left second rib",
        system: "bone",
      },
      {
        key: "right_rib_2",
        name: "Right second rib",
        system: "bone",
      },
      {
        key: "left_rib_1",
        name: "Left first rib",
        system: "bone",
      },
      {
        key: "right_rib_1",
        name: "Right first rib",
        system: "bone",
      },
      {
        key: "left_rib_6",
        name: "Left sixth rib",
        system: "bone",
      },
      {
        key: "right_rib_6",
        name: "Right sixth rib",
        system: "bone",
      },
      {
        key: "left_rib_7",
        name: "Left seventh rib",
        system: "bone",
      },
      {
        key: "right_rib_7",
        name: "Right seventh rib",
        system: "bone",
      },
      {
        key: "left_rib_5",
        name: "Left fifth rib",
        system: "bone",
      },
      {
        key: "right_rib_5",
        name: "Right fifth rib",
        system: "bone",
      },
      {
        key: "left_rib_4",
        name: "Left fourth rib",
        system: "bone",
      },
      {
        key: "right_rib_4",
        name: "Right fourth rib",
        system: "bone",
      },
      {
        key: "left_rib_3",
        name: "Left third rib",
        system: "bone",
      },
      {
        key: "right_rib_3",
        name: "Right third rib",
        system: "bone",
      },
      {
        key: "body_of_sternum",
        name: "Main part of the breastbone (body of the sternum)",
        system: "bone",
      },
      {
        key: "manubrium",
        name: "Top of the breastbone (manubrium)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "t5",
        name: "Fifth thoracic vertebra (T5)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_7",
        name: "Left cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_7",
        name: "Right cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_6",
        name: "Left cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_6",
        name: "Right cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_5",
        name: "Left cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_5",
        name: "Right cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_4",
        name: "Left cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_4",
        name: "Right cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_3",
        name: "Left cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_3",
        name: "Right cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_2",
        name: "Left cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_2",
        name: "Right cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_1",
        name: "Left cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "right_costal_cartilage_1",
        name: "Right cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  thorax_side: {
    title: "The chest's bones (rib cage), from the left side",
    view: "left",
    width: 1000,
    height: 1674,
    source: "bodyparts3d",
    parts: [
      {
        key: "left_rib_10",
        name: "Left tenth rib",
        system: "bone",
      },
      {
        key: "left_rib_9",
        name: "Left ninth rib",
        system: "bone",
      },
      {
        key: "left_rib_8",
        name: "Left eighth rib",
        system: "bone",
      },
      {
        key: "left_rib_12",
        name: "Left twelfth rib",
        system: "bone",
      },
      {
        key: "left_rib_11",
        name: "Left eleventh rib",
        system: "bone",
      },
      {
        key: "left_rib_2",
        name: "Left second rib",
        system: "bone",
      },
      {
        key: "left_rib_1",
        name: "Left first rib",
        system: "bone",
      },
      {
        key: "left_rib_6",
        name: "Left sixth rib",
        system: "bone",
      },
      {
        key: "left_rib_7",
        name: "Left seventh rib",
        system: "bone",
      },
      {
        key: "left_rib_5",
        name: "Left fifth rib",
        system: "bone",
      },
      {
        key: "left_rib_4",
        name: "Left fourth rib",
        system: "bone",
      },
      {
        key: "left_rib_3",
        name: "Left third rib",
        system: "bone",
      },
      {
        key: "body_of_sternum",
        name: "Main part of the breastbone (body of the sternum)",
        system: "bone",
      },
      {
        key: "manubrium",
        name: "Top of the breastbone (manubrium)",
        system: "bone",
      },
      {
        key: "xiphoid_process",
        name: "Tip of the breastbone (xiphoid process)",
        system: "bone",
      },
      {
        key: "t12",
        name: "Twelfth thoracic vertebra (T12)",
        system: "bone",
      },
      {
        key: "t11",
        name: "Eleventh thoracic vertebra (T11)",
        system: "bone",
      },
      {
        key: "t10",
        name: "Tenth thoracic vertebra (T10)",
        system: "bone",
      },
      {
        key: "t9",
        name: "Ninth thoracic vertebra (T9)",
        system: "bone",
      },
      {
        key: "t8",
        name: "Eighth thoracic vertebra (T8)",
        system: "bone",
      },
      {
        key: "t7",
        name: "Seventh thoracic vertebra (T7)",
        system: "bone",
      },
      {
        key: "t6",
        name: "Sixth thoracic vertebra (T6)",
        system: "bone",
      },
      {
        key: "t5",
        name: "Fifth thoracic vertebra (T5)",
        system: "bone",
      },
      {
        key: "t4",
        name: "Fourth thoracic vertebra (T4)",
        system: "bone",
      },
      {
        key: "t3",
        name: "Third thoracic vertebra (T3)",
        system: "bone",
      },
      {
        key: "t2",
        name: "Second thoracic vertebra (T2)",
        system: "bone",
      },
      {
        key: "t1",
        name: "First thoracic vertebra (T1)",
        system: "bone",
      },
      {
        key: "disk_c7_t1",
        name: "Disk between C7 and T1",
        system: "cartilage",
      },
      {
        key: "disk_t11_t12",
        name: "Disk between T11 and T12",
        system: "cartilage",
      },
      {
        key: "disk_t10_t11",
        name: "Disk between T10 and T11",
        system: "cartilage",
      },
      {
        key: "disk_t9_t10",
        name: "Disk between T9 and T10",
        system: "cartilage",
      },
      {
        key: "disk_t8_t9",
        name: "Disk between T8 and T9",
        system: "cartilage",
      },
      {
        key: "disk_t7_t8",
        name: "Disk between T7 and T8",
        system: "cartilage",
      },
      {
        key: "disk_t6_t7",
        name: "Disk between T6 and T7",
        system: "cartilage",
      },
      {
        key: "disk_t5_t6",
        name: "Disk between T5 and T6",
        system: "cartilage",
      },
      {
        key: "disk_t4_t5",
        name: "Disk between T4 and T5",
        system: "cartilage",
      },
      {
        key: "disk_t3_t4",
        name: "Disk between T3 and T4",
        system: "cartilage",
      },
      {
        key: "disk_t2_t3",
        name: "Disk between T2 and T3",
        system: "cartilage",
      },
      {
        key: "disk_t1_t2",
        name: "Disk between T1 and T2",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_7",
        name: "Left cartilage of the seventh rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_6",
        name: "Left cartilage of the sixth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_5",
        name: "Left cartilage of the fifth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_4",
        name: "Left cartilage of the fourth rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_3",
        name: "Left cartilage of the third rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_2",
        name: "Left cartilage of the second rib",
        system: "cartilage",
      },
      {
        key: "left_costal_cartilage_1",
        name: "Left cartilage of the first rib",
        system: "cartilage",
      },
      {
        key: "disk_t12_l1",
        name: "Disk between T12 and L1",
        system: "cartilage",
      },
    ],
  },
  upper_arm: {
    title: "The upper arm's bone (humerus), from the front",
    view: "front",
    width: 620,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 620,
      height: 1600,
    },
    parts: [
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "scapula",
        name: "Shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "clavicle",
        name: "Collarbone (clavicle)",
        system: "bone",
      },
    ],
  },
  upper_arm_side: {
    title: "The upper arm's bone (humerus), from the outer side",
    view: "lateral",
    width: 376,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 376,
      height: 1600,
    },
    parts: [
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "scapula",
        name: "Shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "clavicle",
        name: "Collarbone (clavicle)",
        system: "bone",
      },
    ],
  },
  upper_limb: {
    title: "The arm's bones, shoulder to fingertips, from the front",
    view: "front",
    width: 919,
    height: 2000,
    source: "bodyparts3d",
    left: {
      width: 924,
      height: 2000,
    },
    parts: [
      {
        key: "scapula",
        name: "Shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "hamate",
        name: "Hamate",
        system: "bone",
      },
      {
        key: "capitate",
        name: "Capitate",
        system: "bone",
      },
      {
        key: "trapezoid",
        name: "Trapezoid",
        system: "bone",
      },
      {
        key: "trapezium",
        name: "Trapezium",
        system: "bone",
      },
      {
        key: "pisiform",
        name: "Pisiform",
        system: "bone",
      },
      {
        key: "triquetral",
        name: "Triquetrum (triquetral bone)",
        system: "bone",
      },
      {
        key: "lunate",
        name: "Lunate",
        system: "bone",
      },
      {
        key: "scaphoid",
        name: "Scaphoid",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_little_finger",
        name: "Little finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_little_finger",
        name: "Little finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_little_finger",
        name: "Little finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_ring_finger",
        name: "Ring finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_ring_finger",
        name: "Ring finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_ring_finger",
        name: "Ring finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_middle_finger",
        name: "Middle finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_middle_finger",
        name: "Middle finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_middle_finger",
        name: "Middle finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_index_finger",
        name: "Index finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_index_finger",
        name: "Index finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_index_finger",
        name: "Index finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_thumb",
        name: "Thumb's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_thumb",
        name: "Thumb's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "clavicle",
        name: "Collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "metacarpal_5",
        name: "Little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_4",
        name: "Ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_3",
        name: "Middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_2",
        name: "Index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_1",
        name: "Thumb's hand bone (first metacarpal)",
        system: "bone",
      },
    ],
  },
  upper_limb_side: {
    title: "The arm's bones, shoulder to fingertips, from the outer side",
    view: "lateral",
    width: 603,
    height: 2000,
    source: "bodyparts3d",
    left: {
      width: 602,
      height: 2000,
    },
    parts: [
      {
        key: "scapula",
        name: "Shoulder blade (scapula)",
        system: "bone",
      },
      {
        key: "hamate",
        name: "Hamate",
        system: "bone",
      },
      {
        key: "capitate",
        name: "Capitate",
        system: "bone",
      },
      {
        key: "trapezoid",
        name: "Trapezoid",
        system: "bone",
      },
      {
        key: "trapezium",
        name: "Trapezium",
        system: "bone",
      },
      {
        key: "pisiform",
        name: "Pisiform",
        system: "bone",
      },
      {
        key: "lunate",
        name: "Lunate",
        system: "bone",
      },
      {
        key: "scaphoid",
        name: "Scaphoid",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_little_finger",
        name: "Little finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_little_finger",
        name: "Little finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_little_finger",
        name: "Little finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_ring_finger",
        name: "Ring finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_ring_finger",
        name: "Ring finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_ring_finger",
        name: "Ring finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_middle_finger",
        name: "Middle finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_middle_finger",
        name: "Middle finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_middle_finger",
        name: "Middle finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_index_finger",
        name: "Index finger's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "middle_phalanx_of_index_finger",
        name: "Index finger's middle bone (middle phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_index_finger",
        name: "Index finger's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "distal_phalanx_of_thumb",
        name: "Thumb's tip bone (distal phalanx)",
        system: "bone",
      },
      {
        key: "proximal_phalanx_of_thumb",
        name: "Thumb's bone nearest the hand (proximal phalanx)",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "clavicle",
        name: "Collarbone (clavicle)",
        system: "bone",
      },
      {
        key: "humerus",
        name: "Upper arm bone (humerus)",
        system: "bone",
      },
      {
        key: "metacarpal_5",
        name: "Little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_4",
        name: "Ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_3",
        name: "Middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_2",
        name: "Index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_1",
        name: "Thumb's hand bone (first metacarpal)",
        system: "bone",
      },
    ],
  },
  ventricles: {
    title: "The brain's ventricles, from the left side",
    view: "left",
    width: 1000,
    height: 1094,
    source: "bodyparts3d",
    parts: [
      {
        key: "lateral_ventricle",
        name: "Lateral ventricle",
        system: "csf",
      },
      {
        key: "interventricular_foramen",
        name: "Interventricular foramen",
        system: "csf",
      },
      {
        key: "third_ventricle",
        name: "Third ventricle",
        system: "csf",
      },
      {
        key: "cerebral_aqueduct",
        name: "Cerebral aqueduct",
        system: "csf",
      },
      {
        key: "fourth_ventricle",
        name: "Fourth ventricle",
        system: "csf",
      },
      {
        key: "central_canal_of_spinal_cord",
        name: "Central canal (top of the spinal cord's)",
        system: "csf",
      },
      {
        key: "choroid_plexus_of_cerebral_hemisphere",
        name: "Choroid plexus (makes the brain's fluid)",
        system: "choroid_plexus",
      },
    ],
  },
  ventricles_front: {
    title: "The brain's ventricles, from the front",
    view: "front",
    width: 1000,
    height: 1483,
    source: "bodyparts3d",
    parts: [
      {
        key: "right_lateral_ventricle",
        name: "Right lateral ventricle",
        system: "csf",
      },
      {
        key: "left_lateral_ventricle",
        name: "Left lateral ventricle",
        system: "csf",
      },
      {
        key: "third_ventricle",
        name: "Third ventricle",
        system: "csf",
      },
      {
        key: "cerebral_aqueduct",
        name: "Cerebral aqueduct",
        system: "csf",
      },
      {
        key: "fourth_ventricle",
        name: "Fourth ventricle",
        system: "csf",
      },
      {
        key: "central_canal_of_spinal_cord",
        name: "Central canal (top of the spinal cord's)",
        system: "csf",
      },
      {
        key: "choroid_plexus_of_cerebral_hemisphere",
        name: "Choroid plexus (makes the brain's fluid)",
        system: "choroid_plexus",
      },
    ],
  },
  ventricles_top: {
    title: "The brain's ventricles, from above",
    view: "top",
    width: 1000,
    height: 1356,
    source: "bodyparts3d",
    parts: [
      {
        key: "right_lateral_ventricle",
        name: "Right lateral ventricle",
        system: "csf",
      },
      {
        key: "left_lateral_ventricle",
        name: "Left lateral ventricle",
        system: "csf",
      },
      {
        key: "third_ventricle",
        name: "Third ventricle",
        system: "csf",
      },
      {
        key: "fourth_ventricle",
        name: "Fourth ventricle",
        system: "csf",
      },
      {
        key: "choroid_plexus_of_cerebral_hemisphere",
        name: "Choroid plexus (makes the brain's fluid)",
        system: "choroid_plexus",
      },
    ],
  },
  visual_pathway: {
    title: "From the eyes to the brain: the visual pathway, from above",
    view: "top",
    width: 1000,
    height: 1877,
    source: "bodyparts3d",
    parts: [
      {
        key: "right_eye",
        name: "Right eye",
        system: "sclera",
      },
      {
        key: "left_eye",
        name: "Left eye",
        system: "sclera",
      },
      {
        key: "right_optic_nerve",
        name: "Right optic nerve",
        system: "nerve",
      },
      {
        key: "left_optic_nerve",
        name: "Left optic nerve",
        system: "nerve",
      },
      {
        key: "optic_chiasm",
        name: "Optic chiasm (where the optic nerves cross)",
        system: "nerve",
      },
      {
        key: "right_optic_tract",
        name: "Right optic tract",
        system: "nerve",
      },
      {
        key: "left_optic_tract",
        name: "Left optic tract",
        system: "nerve",
      },
      {
        key: "right_lateral_geniculate_body",
        name: "Right lateral geniculate body (relay to the visual cortex)",
        system: "gray_matter",
      },
      {
        key: "left_lateral_geniculate_body",
        name: "Left lateral geniculate body (relay to the visual cortex)",
        system: "gray_matter",
      },
      {
        key: "right_occipital_lobe",
        name: "Right occipital lobe (where seeing happens)",
        system: "occipital",
      },
      {
        key: "left_occipital_lobe",
        name: "Left occipital lobe (where seeing happens)",
        system: "occipital",
      },
    ],
  },
  wrist: {
    title: "The wrist's bones, from the front",
    view: "front",
    width: 1000,
    height: 739,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 736,
    },
    parts: [
      {
        key: "hamate",
        name: "Hamate",
        system: "bone",
      },
      {
        key: "capitate",
        name: "Capitate",
        system: "bone",
      },
      {
        key: "trapezoid",
        name: "Trapezoid",
        system: "bone",
      },
      {
        key: "trapezium",
        name: "Trapezium",
        system: "bone",
      },
      {
        key: "pisiform",
        name: "Pisiform",
        system: "bone",
      },
      {
        key: "triquetral",
        name: "Triquetrum (triquetral bone)",
        system: "bone",
      },
      {
        key: "lunate",
        name: "Lunate",
        system: "bone",
      },
      {
        key: "scaphoid",
        name: "Scaphoid",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "metacarpal_5",
        name: "Little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_4",
        name: "Ring finger's hand bone (fourth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_3",
        name: "Middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_2",
        name: "Index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_1",
        name: "Thumb's hand bone (first metacarpal)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Wrist joint",
        system: "cartilage",
      },
    ],
  },
  wrist_side: {
    title: "The wrist's bones, from the outer side",
    view: "lateral",
    width: 1000,
    height: 1066,
    source: "bodyparts3d",
    left: {
      width: 1000,
      height: 1067,
    },
    parts: [
      {
        key: "hamate",
        name: "Hamate",
        system: "bone",
      },
      {
        key: "capitate",
        name: "Capitate",
        system: "bone",
      },
      {
        key: "trapezoid",
        name: "Trapezoid",
        system: "bone",
      },
      {
        key: "trapezium",
        name: "Trapezium",
        system: "bone",
      },
      {
        key: "pisiform",
        name: "Pisiform",
        system: "bone",
      },
      {
        key: "lunate",
        name: "Lunate",
        system: "bone",
      },
      {
        key: "scaphoid",
        name: "Scaphoid",
        system: "bone",
      },
      {
        key: "ulna",
        name: "Ulna (forearm bone, little-finger side)",
        system: "bone",
      },
      {
        key: "radius",
        name: "Radius (forearm bone, thumb side)",
        system: "bone",
      },
      {
        key: "metacarpal_5",
        name: "Little finger's hand bone (fifth metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_3",
        name: "Middle finger's hand bone (third metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_2",
        name: "Index finger's hand bone (second metacarpal)",
        system: "bone",
      },
      {
        key: "metacarpal_1",
        name: "Thumb's hand bone (first metacarpal)",
        system: "bone",
      },
      {
        key: "joint",
        name: "Wrist joint",
        system: "cartilage",
      },
    ],
  },
};

export const FIGURE_NAMES: readonly string[] = Object.keys(FIGURES);
