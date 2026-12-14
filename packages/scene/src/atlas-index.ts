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
  abdominal_arteries: {
    title: "The aorta in the abdomen and its branches, from the front",
    view: "front",
    width: 1000,
    height: 1997,
    source: "bodyparts3d",
    parts: [
      {
        key: "abdominal_aorta",
        name: "Abdominal aorta",
        system: "oxygenated",
      },
      {
        key: "anterior_superior_pancreaticoduodenal_artery",
        name: "Anterior superior pancreaticoduodenal artery",
        system: "oxygenated",
      },
      {
        key: "appendicular_artery",
        name: "Appendicular artery",
        system: "oxygenated",
      },
      {
        key: "ascending_branch_of_inferior_branch_of_ileocolic_artery",
        name: "Ascending branch of inferior branch of ileocolic artery",
        system: "oxygenated",
      },
      {
        key: "ascending_branch_of_left_colic_artery",
        name: "Ascending branch of left colic artery",
        system: "oxygenated",
      },
      {
        key: "celiac_trunk",
        name: "Celiac trunk",
        system: "oxygenated",
      },
      {
        key: "common_hepatic_artery",
        name: "Common hepatic artery",
        system: "oxygenated",
      },
      {
        key: "ileocolic_artery",
        name: "Ileocolic artery",
        system: "oxygenated",
      },
      {
        key: "inferior_mesenteric_artery",
        name: "Inferior mesenteric artery",
        system: "oxygenated",
      },
      {
        key: "inferior_pancreaticoduodenal_artery",
        name: "Inferior pancreaticoduodenal artery",
        system: "oxygenated",
      },
      {
        key: "left_colic_artery",
        name: "Left colic artery",
        system: "oxygenated",
      },
      {
        key: "left_common_iliac_artery",
        name: "Left common iliac artery",
        system: "oxygenated",
      },
      {
        key: "left_gastric_artery",
        name: "Left gastric artery",
        system: "oxygenated",
      },
      {
        key: "left_hepatic_artery",
        name: "Left hepatic artery",
        system: "oxygenated",
      },
      {
        key: "left_inferior_phrenic_artery",
        name: "Left inferior phrenic artery",
        system: "oxygenated",
      },
      {
        key: "left_renal_artery",
        name: "Left renal artery",
        system: "oxygenated",
      },
      {
        key: "left_testicular_artery",
        name: "Left testicular artery",
        system: "oxygenated",
      },
      {
        key: "marginal_artery_of_colon",
        name: "Marginal artery of colon",
        system: "oxygenated",
      },
      {
        key: "marginal_colic_artery",
        name: "Marginal colic artery",
        system: "oxygenated",
      },
      {
        key: "middle_colic_artery",
        name: "Middle colic artery",
        system: "oxygenated",
      },
      {
        key: "posterior_superior_pancreaticoduodenal_artery",
        name: "Posterior superior pancreaticoduodenal artery",
        system: "oxygenated",
      },
      {
        key: "right_colic_artery",
        name: "Right colic artery",
        system: "oxygenated",
      },
      {
        key: "right_common_iliac_artery",
        name: "Right common iliac artery",
        system: "oxygenated",
      },
      {
        key: "right_gastro_epiploic_artery",
        name: "Right gastro-epiploic artery",
        system: "oxygenated",
      },
      {
        key: "right_hepatic_artery",
        name: "Right hepatic artery",
        system: "oxygenated",
      },
      {
        key: "right_inferior_phrenic_artery",
        name: "Right inferior phrenic artery",
        system: "oxygenated",
      },
      {
        key: "right_renal_artery",
        name: "Right renal artery",
        system: "oxygenated",
      },
      {
        key: "right_testicular_artery",
        name: "Right testicular artery",
        system: "oxygenated",
      },
      {
        key: "sigmoid_artery",
        name: "Sigmoid artery",
        system: "oxygenated",
      },
      {
        key: "splenic_artery",
        name: "Splenic artery",
        system: "oxygenated",
      },
      {
        key: "superior_mesenteric_artery",
        name: "Superior mesenteric artery",
        system: "oxygenated",
      },
      {
        key: "trunk_of_gastroduodenal_artery",
        name: "Trunk of gastroduodenal artery",
        system: "oxygenated",
      },
      {
        key: "trunk_of_superior_mesenteric_artery",
        name: "Trunk of superior mesenteric artery",
        system: "oxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
      },
    ],
  },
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
  arm_arteries: {
    title: "The arteries of the arm, from the front",
    view: "front",
    width: 608,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 608,
      height: 1600,
    },
    parts: [
      {
        key: "acromial_branch_of_thoraco_acromial_artery",
        name: "Acromial branch of thoraco-acromial artery",
        system: "oxygenated",
      },
      {
        key: "anterior_circumflex_humeral_artery",
        name: "Anterior circumflex humeral artery",
        system: "oxygenated",
      },
      {
        key: "anterior_interosseous_artery",
        name: "Anterior interosseous artery",
        system: "oxygenated",
      },
      {
        key: "axillary_artery",
        name: "Axillary artery",
        system: "oxygenated",
      },
      {
        key: "brachial_artery",
        name: "Brachial artery",
        system: "oxygenated",
      },
      {
        key: "deep_brachial_artery",
        name: "Deep brachial artery",
        system: "oxygenated",
      },
      {
        key: "deltoid_branch_of_thoraco_acromial_artery",
        name: "Deltoid branch of thoraco-acromial artery",
        system: "oxygenated",
      },
      {
        key: "dorsal_carpal_branch_of_ulnar_artery",
        name: "Dorsal carpal branch of ulnar artery",
        system: "oxygenated",
      },
      {
        key: "first_common_palmar_digital_artery",
        name: "First common palmar digital artery",
        system: "oxygenated",
      },
      {
        key: "fourth_common_palmar_digital_artery",
        name: "Fourth common palmar digital artery",
        system: "oxygenated",
      },
      {
        key: "inferior_ulnar_collateral_artery",
        name: "Inferior ulnar collateral artery",
        system: "oxygenated",
      },
      {
        key: "lateral_proper_palmar_digital_artery_of_little_finger",
        name: "Lateral proper palmar digital artery of little finger",
        system: "oxygenated",
      },
      {
        key: "lateral_proper_palmar_digital_artery_of_middle_finger",
        name: "Lateral proper palmar digital artery of middle finger",
        system: "oxygenated",
      },
      {
        key: "lateral_proper_palmar_digital_artery_of_ring_finger",
        name: "Lateral proper palmar digital artery of ring finger",
        system: "oxygenated",
      },
      {
        key: "lateral_thoracic_artery",
        name: "Lateral thoracic artery",
        system: "oxygenated",
      },
      {
        key: "main_artery_of_the_thumb",
        name: "Main artery of the thumb",
        system: "oxygenated",
      },
      {
        key: "medial_proper_palmar_digital_artery_of_index_finger",
        name: "Medial proper palmar digital artery of index finger",
        system: "oxygenated",
      },
      {
        key: "middle_collateral_branch_of_deep_brachial_artery",
        name: "Middle collateral branch of deep brachial artery",
        system: "oxygenated",
      },
      {
        key: "palmar_metacarpal_artery",
        name: "Palmar metacarpal artery",
        system: "oxygenated",
      },
      {
        key: "pectoral_branch_of_thoraco_acromial_artery",
        name: "Pectoral branch of thoraco-acromial artery",
        system: "oxygenated",
      },
      {
        key: "posterior_circumflex_humeral_artery",
        name: "Posterior circumflex humeral artery",
        system: "oxygenated",
      },
      {
        key: "radial_artery",
        name: "Radial artery",
        system: "oxygenated",
      },
      {
        key: "radial_artery_of_the_index_finger",
        name: "Radial artery of the index finger",
        system: "oxygenated",
      },
      {
        key: "radial_collateral_branch_of_deep_brachial_artery",
        name: "Radial collateral branch of deep brachial artery",
        system: "oxygenated",
      },
      {
        key: "radial_recurrent_artery",
        name: "Radial recurrent artery",
        system: "oxygenated",
      },
      {
        key: "recurrent_interosseous_artery",
        name: "Recurrent interosseous artery",
        system: "oxygenated",
      },
      {
        key: "second_common_palmar_digital_artery",
        name: "Second common palmar digital artery",
        system: "oxygenated",
      },
      {
        key: "subscapular_artery",
        name: "Subscapular artery",
        system: "oxygenated",
      },
      {
        key: "superior_ulnar_collateral_artery",
        name: "Superior ulnar collateral artery",
        system: "oxygenated",
      },
      {
        key: "third_common_palmar_digital_artery",
        name: "Third common palmar digital artery",
        system: "oxygenated",
      },
      {
        key: "thoracodorsal_artery",
        name: "Thoracodorsal artery",
        system: "oxygenated",
      },
      {
        key: "ulnar_artery",
        name: "Ulnar artery",
        system: "oxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
      },
    ],
  },
  arm_veins: {
    title: "The veins of the arm, from the front",
    view: "front",
    width: 616,
    height: 1600,
    source: "bodyparts3d",
    left: {
      width: 616,
      height: 1600,
    },
    parts: [
      {
        key: "anterior_circumflex_humeral_vein",
        name: "Anterior circumflex humeral vein",
        system: "deoxygenated",
      },
      {
        key: "axillary_vein",
        name: "Axillary vein",
        system: "deoxygenated",
      },
      {
        key: "basilic_vein",
        name: "Basilic vein",
        system: "deoxygenated",
      },
      {
        key: "cephalic_vein",
        name: "Cephalic vein",
        system: "deoxygenated",
      },
      {
        key: "lateral_thoracic_vein",
        name: "Lateral thoracic vein",
        system: "deoxygenated",
      },
      {
        key: "medial_brachial_vein",
        name: "Medial brachial vein",
        system: "deoxygenated",
      },
      {
        key: "median_antebrachial_vein",
        name: "Median antebrachial vein",
        system: "deoxygenated",
      },
      {
        key: "median_cubital_vein",
        name: "Median cubital vein",
        system: "deoxygenated",
      },
      {
        key: "palmar_metacarpal_vein",
        name: "Palmar metacarpal vein",
        system: "deoxygenated",
      },
      {
        key: "proper_palmar_digital_vein_of_index_finger",
        name: "Proper palmar digital vein of index finger",
        system: "deoxygenated",
      },
      {
        key: "proper_palmar_digital_vein_of_little_finger",
        name: "Proper palmar digital vein of little finger",
        system: "deoxygenated",
      },
      {
        key: "proper_palmar_digital_vein_of_middle_finger",
        name: "Proper palmar digital vein of middle finger",
        system: "deoxygenated",
      },
      {
        key: "proper_palmar_digital_vein_of_ring_finger",
        name: "Proper palmar digital vein of ring finger",
        system: "deoxygenated",
      },
      {
        key: "radial_vein",
        name: "Radial vein",
        system: "deoxygenated",
      },
      {
        key: "superficial_palmar_venous_arch",
        name: "Superficial palmar venous arch",
        system: "deoxygenated",
      },
      {
        key: "thoracodorsal_vein",
        name: "Thoracodorsal vein",
        system: "deoxygenated",
      },
      {
        key: "ulnar_vein",
        name: "Ulnar vein",
        system: "deoxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
      },
    ],
  },
  arteries: {
    title: "The body's arteries, from the front",
    view: "front",
    width: 1011,
    height: 2600,
    source: "bodyparts3d",
    parts: [
      {
        key: "abdominal_aorta",
        name: "Abdominal aorta",
        system: "oxygenated",
      },
      {
        key: "aortic_arch",
        name: "Aortic arch",
        system: "oxygenated",
      },
      {
        key: "ascending_aorta",
        name: "Ascending aorta",
        system: "oxygenated",
      },
      {
        key: "brachiocephalic_artery",
        name: "Brachiocephalic artery",
        system: "oxygenated",
      },
      {
        key: "celiac_trunk",
        name: "Celiac trunk",
        system: "oxygenated",
      },
      {
        key: "common_hepatic_artery",
        name: "Common hepatic artery",
        system: "oxygenated",
      },
      {
        key: "descending_aorta",
        name: "Descending aorta",
        system: "oxygenated",
      },
      {
        key: "descending_branch_of_left_lateral_circumflex_femoral_artery",
        name: "Descending branch of left lateral circumflex femoral artery",
        system: "oxygenated",
      },
      {
        key: "descending_branch_of_right_lateral_circumflex_femoral_artery",
        name: "Descending branch of right lateral circumflex femoral artery",
        system: "oxygenated",
      },
      {
        key: "descending_thoracic_aorta",
        name: "Descending thoracic aorta",
        system: "oxygenated",
      },
      {
        key: "ileocolic_artery",
        name: "Ileocolic artery",
        system: "oxygenated",
      },
      {
        key: "inferior_mesenteric_artery",
        name: "Inferior mesenteric artery",
        system: "oxygenated",
      },
      {
        key: "left_anterior_interosseous_artery",
        name: "Left anterior interosseous artery",
        system: "oxygenated",
      },
      {
        key: "left_anterior_tibial_artery",
        name: "Left anterior tibial artery",
        system: "oxygenated",
      },
      {
        key: "left_anterior_tibial_recurrent_artery",
        name: "Left anterior tibial recurrent artery",
        system: "oxygenated",
      },
      {
        key: "left_axillary_artery",
        name: "Left axillary artery",
        system: "oxygenated",
      },
      {
        key: "left_brachial_artery",
        name: "Left brachial artery",
        system: "oxygenated",
      },
      {
        key: "left_colic_artery",
        name: "Left colic artery",
        system: "oxygenated",
      },
      {
        key: "left_common_carotid_artery",
        name: "Left common carotid artery",
        system: "oxygenated",
      },
      {
        key: "left_common_iliac_artery",
        name: "Left common iliac artery",
        system: "oxygenated",
      },
      {
        key: "left_deep_brachial_artery",
        name: "Left deep brachial artery",
        system: "oxygenated",
      },
      {
        key: "left_descending_genicular_artery",
        name: "Left descending genicular artery",
        system: "oxygenated",
      },
      {
        key: "left_dorsal_scapular_artery",
        name: "Left dorsal scapular artery",
        system: "oxygenated",
      },
      {
        key: "left_external_iliac_artery",
        name: "Left external iliac artery",
        system: "oxygenated",
      },
      {
        key: "left_femoral_artery",
        name: "Left femoral artery",
        system: "oxygenated",
      },
      {
        key: "left_inferior_epigastric_artery",
        name: "Left inferior epigastric artery",
        system: "oxygenated",
      },
      {
        key: "left_inferior_phrenic_artery",
        name: "Left inferior phrenic artery",
        system: "oxygenated",
      },
      {
        key: "left_internal_carotid_artery",
        name: "Left internal carotid artery",
        system: "oxygenated",
      },
      {
        key: "left_internal_iliac_artery",
        name: "Left internal iliac artery",
        system: "oxygenated",
      },
      {
        key: "left_internal_thoracic_artery",
        name: "Left internal thoracic artery",
        system: "oxygenated",
      },
      {
        key: "left_lateral_thoracic_artery",
        name: "Left lateral thoracic artery",
        system: "oxygenated",
      },
      {
        key: "left_musculophrenic_artery",
        name: "Left musculophrenic artery",
        system: "oxygenated",
      },
      {
        key: "left_popliteal_artery",
        name: "Left popliteal artery",
        system: "oxygenated",
      },
      {
        key: "left_posterior_tibial_artery",
        name: "Left posterior tibial artery",
        system: "oxygenated",
      },
      {
        key: "left_radial_artery",
        name: "Left radial artery",
        system: "oxygenated",
      },
      {
        key: "left_renal_artery",
        name: "Left renal artery",
        system: "oxygenated",
      },
      {
        key: "left_subclavian_artery",
        name: "Left subclavian artery",
        system: "oxygenated",
      },
      {
        key: "left_superficial_epigastric_artery",
        name: "Left superficial epigastric artery",
        system: "oxygenated",
      },
      {
        key: "left_superficial_palmar_arterial_arch",
        name: "Left superficial palmar arterial arch",
        system: "oxygenated",
      },
      {
        key: "left_superior_epigastric_artery",
        name: "Left superior epigastric artery",
        system: "oxygenated",
      },
      {
        key: "left_testicular_artery",
        name: "Left testicular artery",
        system: "oxygenated",
      },
      {
        key: "left_thoraco_acromial_artery",
        name: "Left thoraco-acromial artery",
        system: "oxygenated",
      },
      {
        key: "left_ulnar_artery",
        name: "Left ulnar artery",
        system: "oxygenated",
      },
      {
        key: "left_vertebral_artery",
        name: "Left vertebral artery",
        system: "oxygenated",
      },
      {
        key: "lumbar_artery",
        name: "Lumbar artery",
        system: "oxygenated",
      },
      {
        key: "right_anterior_interosseous_artery",
        name: "Right anterior interosseous artery",
        system: "oxygenated",
      },
      {
        key: "right_anterior_tibial_artery",
        name: "Right anterior tibial artery",
        system: "oxygenated",
      },
      {
        key: "right_anterior_tibial_recurrent_artery",
        name: "Right anterior tibial recurrent artery",
        system: "oxygenated",
      },
      {
        key: "right_axillary_artery",
        name: "Right axillary artery",
        system: "oxygenated",
      },
      {
        key: "right_brachial_artery",
        name: "Right brachial artery",
        system: "oxygenated",
      },
      {
        key: "right_colic_artery",
        name: "Right colic artery",
        system: "oxygenated",
      },
      {
        key: "right_common_carotid_artery",
        name: "Right common carotid artery",
        system: "oxygenated",
      },
      {
        key: "right_common_iliac_artery",
        name: "Right common iliac artery",
        system: "oxygenated",
      },
      {
        key: "right_deep_brachial_artery",
        name: "Right deep brachial artery",
        system: "oxygenated",
      },
      {
        key: "right_descending_genicular_artery",
        name: "Right descending genicular artery",
        system: "oxygenated",
      },
      {
        key: "right_dorsal_scapular_artery",
        name: "Right dorsal scapular artery",
        system: "oxygenated",
      },
      {
        key: "right_external_iliac_artery",
        name: "Right external iliac artery",
        system: "oxygenated",
      },
      {
        key: "right_femoral_artery",
        name: "Right femoral artery",
        system: "oxygenated",
      },
      {
        key: "right_inferior_epigastric_artery",
        name: "Right inferior epigastric artery",
        system: "oxygenated",
      },
      {
        key: "right_inferior_phrenic_artery",
        name: "Right inferior phrenic artery",
        system: "oxygenated",
      },
      {
        key: "right_internal_carotid_artery",
        name: "Right internal carotid artery",
        system: "oxygenated",
      },
      {
        key: "right_internal_iliac_artery",
        name: "Right internal iliac artery",
        system: "oxygenated",
      },
      {
        key: "right_internal_thoracic_artery",
        name: "Right internal thoracic artery",
        system: "oxygenated",
      },
      {
        key: "right_lateral_thoracic_artery",
        name: "Right lateral thoracic artery",
        system: "oxygenated",
      },
      {
        key: "right_middle_cerebral_artery",
        name: "Right middle cerebral artery",
        system: "oxygenated",
      },
      {
        key: "right_musculophrenic_artery",
        name: "Right musculophrenic artery",
        system: "oxygenated",
      },
      {
        key: "right_popliteal_artery",
        name: "Right popliteal artery",
        system: "oxygenated",
      },
      {
        key: "right_posterior_tibial_artery",
        name: "Right posterior tibial artery",
        system: "oxygenated",
      },
      {
        key: "right_radial_artery",
        name: "Right radial artery",
        system: "oxygenated",
      },
      {
        key: "right_renal_artery",
        name: "Right renal artery",
        system: "oxygenated",
      },
      {
        key: "right_subclavian_artery",
        name: "Right subclavian artery",
        system: "oxygenated",
      },
      {
        key: "right_superficial_epigastric_artery",
        name: "Right superficial epigastric artery",
        system: "oxygenated",
      },
      {
        key: "right_superficial_palmar_arterial_arch",
        name: "Right superficial palmar arterial arch",
        system: "oxygenated",
      },
      {
        key: "right_superior_epigastric_artery",
        name: "Right superior epigastric artery",
        system: "oxygenated",
      },
      {
        key: "right_testicular_artery",
        name: "Right testicular artery",
        system: "oxygenated",
      },
      {
        key: "right_thoraco_acromial_artery",
        name: "Right thoraco-acromial artery",
        system: "oxygenated",
      },
      {
        key: "right_ulnar_artery",
        name: "Right ulnar artery",
        system: "oxygenated",
      },
      {
        key: "right_vertebral_artery",
        name: "Right vertebral artery",
        system: "oxygenated",
      },
      {
        key: "sigmoid_artery",
        name: "Sigmoid artery",
        system: "oxygenated",
      },
      {
        key: "splenic_artery",
        name: "Splenic artery",
        system: "oxygenated",
      },
      {
        key: "superior_mesenteric_artery",
        name: "Superior mesenteric artery",
        system: "oxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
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
  bile_ducts: {
    title: "The gallbladder and bile ducts, from the front",
    view: "front",
    width: 1000,
    height: 1067,
    source: "bodyparts3d",
    parts: [
      {
        key: "bile_ducts_in_liver",
        name: "Bile ducts inside the liver",
        system: "bile",
      },
      {
        key: "common_hepatic_duct",
        name: "Common hepatic duct",
        system: "bile",
      },
      {
        key: "cystic_duct",
        name: "Cystic duct",
        system: "bile",
      },
      {
        key: "duodenum",
        name: "Duodenum",
        system: "gut",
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
        key: "pancreatic_duct_tree",
        name: "Pancreatic duct tree",
        system: "gland",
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
  brain_arteries: {
    title: "The arteries of the brain, from below",
    view: "bottom",
    width: 1000,
    height: 889,
    source: "bodyparts3d",
    parts: [
      {
        key: "anterior_inferior_cerebellar_artery",
        name: "Anterior inferior cerebellar artery",
        system: "oxygenated",
      },
      {
        key: "branch_of_left_middle_cerebral_artery_to_left_angular_gyrus",
        name: "Branch of left middle cerebral artery to left angular gyrus",
        system: "oxygenated",
      },
      {
        key: "branch_of_right_middle_cerebral_artery_to_right_angular_gyrus",
        name: "Branch of right middle cerebral artery to right angular gyrus",
        system: "oxygenated",
      },
      {
        key: "circle_of_willis",
        name: "Circle of Willis",
        system: "oxygenated",
      },
      {
        key: "left_anterior_cerebral_artery",
        name: "Left anterior cerebral artery",
        system: "oxygenated",
      },
      {
        key: "left_internal_carotid_artery",
        name: "Left internal carotid artery",
        system: "oxygenated",
      },
      {
        key: "left_middle_cerebral_artery",
        name: "Left middle cerebral artery",
        system: "oxygenated",
      },
      {
        key: "left_posterior_cerebral_artery",
        name: "Left posterior cerebral artery",
        system: "oxygenated",
      },
      {
        key: "left_posterior_inferior_cerebellar_artery",
        name: "Left posterior inferior cerebellar artery",
        system: "oxygenated",
      },
      {
        key: "left_superior_cerebellar_artery",
        name: "Left superior cerebellar artery",
        system: "oxygenated",
      },
      {
        key: "left_vertebral_artery",
        name: "Left vertebral artery",
        system: "oxygenated",
      },
      {
        key: "right_anterior_cerebral_artery",
        name: "Right anterior cerebral artery",
        system: "oxygenated",
      },
      {
        key: "right_internal_carotid_artery",
        name: "Right internal carotid artery",
        system: "oxygenated",
      },
      {
        key: "right_middle_cerebral_artery",
        name: "Right middle cerebral artery",
        system: "oxygenated",
      },
      {
        key: "right_posterior_cerebral_artery",
        name: "Right posterior cerebral artery",
        system: "oxygenated",
      },
      {
        key: "right_posterior_inferior_cerebellar_artery",
        name: "Right posterior inferior cerebellar artery",
        system: "oxygenated",
      },
      {
        key: "right_superior_cerebellar_artery",
        name: "Right superior cerebellar artery",
        system: "oxygenated",
      },
      {
        key: "right_vertebral_artery",
        name: "Right vertebral artery",
        system: "oxygenated",
      },
    ],
  },
  bronchial_tree: {
    title: "The windpipe and the bronchi, from the front",
    view: "front",
    width: 1000,
    height: 1257,
    source: "bodyparts3d",
    parts: [
      {
        key: "larynx",
        name: "Larynx (voice box)",
        system: "cartilage",
      },
      {
        key: "left_lower_lobe_bronchi",
        name: "Bronchi of the left lower lobe",
        system: "airway",
      },
      {
        key: "left_main_bronchus",
        name: "Left main bronchus",
        system: "airway",
      },
      {
        key: "left_upper_lobe_bronchi",
        name: "Bronchi of the left upper lobe",
        system: "airway",
      },
      {
        key: "right_lower_lobe_bronchi",
        name: "Bronchi of the right lower lobe",
        system: "airway",
      },
      {
        key: "right_main_bronchus",
        name: "Right main bronchus",
        system: "airway",
      },
      {
        key: "right_middle_lobe_bronchi",
        name: "Bronchi of the right middle lobe",
        system: "airway",
      },
      {
        key: "right_upper_lobe_bronchi",
        name: "Bronchi of the right upper lobe",
        system: "airway",
      },
      {
        key: "trachea",
        name: "Trachea",
        system: "airway",
      },
    ],
  },
  cardiac_veins: {
    title: "The heart's own veins, from behind",
    view: "back",
    width: 1000,
    height: 927,
    source: "bodyparts3d",
    parts: [
      {
        key: "coronary_sinus",
        name: "Coronary sinus",
        system: "vein",
      },
      {
        key: "great_cardiac_vein",
        name: "Great cardiac vein",
        system: "vein",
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
        key: "small_cardiac_vein",
        name: "Small cardiac vein",
        system: "vein",
      },
      {
        key: "ventricles",
        name: "Ventricles",
        system: "muscle",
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
  coronary_arteries: {
    title: "The heart's own arteries, from the front",
    view: "front",
    width: 1000,
    height: 927,
    source: "bodyparts3d",
    parts: [
      {
        key: "anterior_ventricular_branch_of_the_right_coronary_artery",
        name: "Anterior ventricular branch of the right coronary artery",
        system: "coronary",
      },
      {
        key: "ascending_aorta",
        name: "Ascending aorta",
        system: "oxygenated",
      },
      {
        key: "branches_of_the_left_anterior_descending_artery_to_the_right_ventricle",
        name: "Branches of the left anterior descending artery to the right ventricle",
        system: "coronary",
      },
      {
        key: "conus_branch_of_the_left_anterior_descending_artery",
        name: "Conus branch of the left anterior descending artery",
        system: "coronary",
      },
      {
        key: "conus_branch_of_the_right_coronary_artery",
        name: "Conus branch of the right coronary artery",
        system: "coronary",
      },
      {
        key: "diagonal_arteries",
        name: "Diagonal arteries",
        system: "coronary",
      },
      {
        key: "left_anterior_descending_artery",
        name: "Left anterior descending artery",
        system: "coronary",
      },
      {
        key: "left_atrium",
        name: "Left atrium",
        system: "muscle",
      },
      {
        key: "posterior_descending_artery",
        name: "Posterior descending artery",
        system: "coronary",
      },
      {
        key: "right_atrium",
        name: "Right atrium",
        system: "muscle",
      },
      {
        key: "right_coronary_artery",
        name: "Right coronary artery",
        system: "coronary",
      },
      {
        key: "right_marginal_artery",
        name: "Right marginal artery",
        system: "coronary",
      },
      {
        key: "ventricles",
        name: "Ventricles",
        system: "muscle",
      },
    ],
  },
  coronary_arteries_back: {
    title: "The heart's own arteries, from behind",
    view: "back",
    width: 1000,
    height: 927,
    source: "bodyparts3d",
    parts: [
      {
        key: "ascending_aorta",
        name: "Ascending aorta",
        system: "oxygenated",
      },
      {
        key: "circumflex_artery",
        name: "Circumflex artery",
        system: "coronary",
      },
      {
        key: "diagonal_arteries",
        name: "Diagonal arteries",
        system: "coronary",
      },
      {
        key: "left_atrium",
        name: "Left atrium",
        system: "muscle",
      },
      {
        key: "posterior_descending_artery",
        name: "Posterior descending artery",
        system: "coronary",
      },
      {
        key: "posterior_ventricular_branch_of_the_right_coronary_artery",
        name: "Posterior ventricular branch of the right coronary artery",
        system: "coronary",
      },
      {
        key: "right_atrium",
        name: "Right atrium",
        system: "muscle",
      },
      {
        key: "right_coronary_artery",
        name: "Right coronary artery",
        system: "coronary",
      },
      {
        key: "ventricles",
        name: "Ventricles",
        system: "muscle",
      },
    ],
  },
  diaphragm: {
    title: "The diaphragm and what passes through it, from the front",
    view: "front",
    width: 1000,
    height: 880,
    source: "bodyparts3d",
    parts: [
      {
        key: "abdominal_aorta",
        name: "Abdominal aorta",
        system: "oxygenated",
      },
      {
        key: "descending_thoracic_aorta",
        name: "Descending thoracic aorta",
        system: "oxygenated",
      },
      {
        key: "diaphragm",
        name: "Diaphragm",
        system: "muscle",
      },
      {
        key: "esophagus",
        name: "Esophagus",
        system: "gut",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "stomach",
        name: "Stomach",
        system: "gut",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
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
  digestive_system: {
    title: "The digestive system with the liver, from the front",
    view: "front",
    width: 1000,
    height: 2368,
    source: "bodyparts3d",
    parts: [
      {
        key: "appendix",
        name: "Appendix",
        system: "colon",
      },
      {
        key: "ascending_colon",
        name: "Ascending colon",
        system: "colon",
      },
      {
        key: "descending_colon",
        name: "Descending colon",
        system: "colon",
      },
      {
        key: "duodenum",
        name: "Duodenum",
        system: "gut",
      },
      {
        key: "esophagus",
        name: "Esophagus",
        system: "gut",
      },
      {
        key: "gallbladder",
        name: "Gallbladder",
        system: "bile",
      },
      {
        key: "ileum",
        name: "Ileum",
        system: "gut",
      },
      {
        key: "jejunum",
        name: "Jejunum",
        system: "gut",
      },
      {
        key: "liver",
        name: "Liver",
        system: "liver",
      },
      {
        key: "pancreas",
        name: "Pancreas",
        system: "gland",
      },
      {
        key: "rectum",
        name: "Rectum",
        system: "colon",
      },
      {
        key: "spleen",
        name: "Spleen",
        system: "spleen",
      },
      {
        key: "stomach",
        name: "Stomach",
        system: "gut",
      },
      {
        key: "transverse_colon",
        name: "Transverse colon",
        system: "colon",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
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
  great_vessels: {
    title: "The heart and the great vessels, from the front",
    view: "front",
    width: 1000,
    height: 1156,
    source: "bodyparts3d",
    parts: [
      {
        key: "aortic_arch",
        name: "Aortic arch",
        system: "oxygenated",
      },
      {
        key: "ascending_aorta",
        name: "Ascending aorta",
        system: "oxygenated",
      },
      {
        key: "brachiocephalic_artery",
        name: "Brachiocephalic artery",
        system: "oxygenated",
      },
      {
        key: "descending_thoracic_aorta",
        name: "Descending thoracic aorta",
        system: "oxygenated",
      },
      {
        key: "heart",
        name: "Heart",
        system: "muscle",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "left_brachiocephalic_vein",
        name: "Left brachiocephalic vein",
        system: "deoxygenated",
      },
      {
        key: "left_common_carotid_artery",
        name: "Left common carotid artery",
        system: "oxygenated",
      },
      {
        key: "left_pulmonary_artery",
        name: "Left pulmonary artery",
        system: "deoxygenated",
      },
      {
        key: "left_subclavian_artery",
        name: "Left subclavian artery",
        system: "oxygenated",
      },
      {
        key: "left_subclavian_vein",
        name: "Left subclavian vein",
        system: "deoxygenated",
      },
      {
        key: "left_superior_pulmonary_vein",
        name: "Left superior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "pulmonary_trunk",
        name: "Pulmonary trunk",
        system: "deoxygenated",
      },
      {
        key: "right_brachiocephalic_vein",
        name: "Right brachiocephalic vein",
        system: "deoxygenated",
      },
      {
        key: "right_common_carotid_artery",
        name: "Right common carotid artery",
        system: "oxygenated",
      },
      {
        key: "right_pulmonary_artery",
        name: "Right pulmonary artery",
        system: "deoxygenated",
      },
      {
        key: "right_subclavian_artery",
        name: "Right subclavian artery",
        system: "oxygenated",
      },
      {
        key: "right_subclavian_vein",
        name: "Right subclavian vein",
        system: "deoxygenated",
      },
      {
        key: "right_superior_pulmonary_vein",
        name: "Right superior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "superior_vena_cava",
        name: "Superior vena cava",
        system: "deoxygenated",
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
  heart_back: {
    title: "The heart, from behind",
    view: "back",
    width: 1000,
    height: 939,
    source: "bodyparts3d",
    parts: [
      {
        key: "aortic_arch",
        name: "Aortic arch",
        system: "oxygenated",
      },
      {
        key: "coronary_sinus",
        name: "Coronary sinus",
        system: "vein",
      },
      {
        key: "descending_thoracic_aorta",
        name: "Descending thoracic aorta",
        system: "oxygenated",
      },
      {
        key: "great_cardiac_vein",
        name: "Great cardiac vein",
        system: "vein",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "left_atrium",
        name: "Left atrium",
        system: "muscle",
      },
      {
        key: "left_brachiocephalic_vein",
        name: "Left brachiocephalic vein",
        system: "deoxygenated",
      },
      {
        key: "left_coronary_artery",
        name: "Left coronary artery",
        system: "coronary",
      },
      {
        key: "left_inferior_pulmonary_vein",
        name: "Left inferior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "left_pulmonary_artery",
        name: "Left pulmonary artery",
        system: "deoxygenated",
      },
      {
        key: "left_superior_pulmonary_vein",
        name: "Left superior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "right_atrium",
        name: "Right atrium",
        system: "muscle",
      },
      {
        key: "right_brachiocephalic_vein",
        name: "Right brachiocephalic vein",
        system: "deoxygenated",
      },
      {
        key: "right_coronary_artery",
        name: "Right coronary artery",
        system: "coronary",
      },
      {
        key: "right_inferior_pulmonary_vein",
        name: "Right inferior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "right_pulmonary_artery",
        name: "Right pulmonary artery",
        system: "deoxygenated",
      },
      {
        key: "right_superior_pulmonary_vein",
        name: "Right superior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "superior_vena_cava",
        name: "Superior vena cava",
        system: "deoxygenated",
      },
      {
        key: "ventricles",
        name: "Ventricles",
        system: "muscle",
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
  intestines: {
    title: "The small and large intestines, from the front",
    view: "front",
    width: 1000,
    height: 1275,
    source: "bodyparts3d",
    parts: [
      {
        key: "appendix",
        name: "Appendix",
        system: "colon",
      },
      {
        key: "ascending_colon",
        name: "Ascending colon",
        system: "colon",
      },
      {
        key: "descending_colon",
        name: "Descending colon",
        system: "colon",
      },
      {
        key: "duodenum",
        name: "Duodenum",
        system: "gut",
      },
      {
        key: "ileum",
        name: "Ileum",
        system: "gut",
      },
      {
        key: "jejunum",
        name: "Jejunum",
        system: "gut",
      },
      {
        key: "rectum",
        name: "Rectum",
        system: "colon",
      },
      {
        key: "transverse_colon",
        name: "Transverse colon",
        system: "colon",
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
  kidney_inside: {
    title:
      "Inside the kidney: cortex, medulla and papillae, cut open from the front",
    view: "front",
    width: 1000,
    height: 1352,
    source: "hra",
    parts: [
      {
        key: "capsule",
        name: "Renal capsule",
        system: "kidney",
      },
      {
        key: "cortex",
        name: "Cortex",
        system: "kidney",
      },
      {
        key: "pyramids",
        name: "Renal pyramids (medulla)",
        system: "liver",
      },
      {
        key: "papillae",
        name: "Renal papillae",
        system: "urinary",
      },
      {
        key: "hilum",
        name: "Renal sinus, where vessels and the ureter enter",
        system: "fat",
      },
    ],
  },
  kidney_vessels: {
    title: "The kidneys and their blood vessels, from the front",
    view: "front",
    width: 1000,
    height: 832,
    source: "bodyparts3d",
    parts: [
      {
        key: "abdominal_aorta",
        name: "Abdominal aorta",
        system: "oxygenated",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "left_adrenal_gland",
        name: "Left adrenal gland",
        system: "gland",
      },
      {
        key: "left_kidney",
        name: "Left kidney",
        system: "kidney",
      },
      {
        key: "left_renal_artery",
        name: "Left renal artery",
        system: "oxygenated",
      },
      {
        key: "left_renal_vein",
        name: "Left renal vein",
        system: "deoxygenated",
      },
      {
        key: "left_ureter",
        name: "Left ureter",
        system: "urinary",
      },
      {
        key: "right_adrenal_gland",
        name: "Right adrenal gland",
        system: "gland",
      },
      {
        key: "right_kidney",
        name: "Right kidney",
        system: "kidney",
      },
      {
        key: "right_renal_artery",
        name: "Right renal artery",
        system: "oxygenated",
      },
      {
        key: "right_renal_vein",
        name: "Right renal vein",
        system: "deoxygenated",
      },
      {
        key: "right_ureter",
        name: "Right ureter",
        system: "urinary",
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
  kidneys_back: {
    title: "The kidneys from behind, under the lowest ribs",
    view: "back",
    width: 1000,
    height: 1462,
    source: "bodyparts3d",
    parts: [
      {
        key: "left_adrenal_gland",
        name: "Left adrenal gland",
        system: "gland",
      },
      {
        key: "left_kidney",
        name: "Left kidney",
        system: "kidney",
      },
      {
        key: "left_ureter",
        name: "Left ureter",
        system: "urinary",
      },
      {
        key: "right_adrenal_gland",
        name: "Right adrenal gland",
        system: "gland",
      },
      {
        key: "right_kidney",
        name: "Right kidney",
        system: "kidney",
      },
      {
        key: "right_ureter",
        name: "Right ureter",
        system: "urinary",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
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
  larynx: {
    title: "The larynx (voice box), from the front",
    view: "front",
    width: 1000,
    height: 1093,
    source: "bodyparts3d",
    parts: [
      {
        key: "cricoid_cartilage",
        name: "Cricoid cartilage",
        system: "cartilage",
      },
      {
        key: "thyroid_cartilage",
        name: "Thyroid cartilage",
        system: "cartilage",
      },
      {
        key: "trachea",
        name: "Trachea",
        system: "airway",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
      },
    ],
  },
  larynx_back: {
    title: "The larynx (voice box), from behind",
    view: "back",
    width: 1000,
    height: 1093,
    source: "bodyparts3d",
    parts: [
      {
        key: "cricoid_cartilage",
        name: "Cricoid cartilage",
        system: "cartilage",
      },
      {
        key: "left_arytenoid_cartilage",
        name: "Left arytenoid cartilage",
        system: "cartilage",
      },
      {
        key: "left_corniculate_cartilage",
        name: "Left corniculate cartilage",
        system: "cartilage",
      },
      {
        key: "left_cuneiform_cartilage",
        name: "Left cuneiform cartilage",
        system: "cartilage",
      },
      {
        key: "right_arytenoid_cartilage",
        name: "Right arytenoid cartilage",
        system: "cartilage",
      },
      {
        key: "right_corniculate_cartilage",
        name: "Right corniculate cartilage",
        system: "cartilage",
      },
      {
        key: "right_cuneiform_cartilage",
        name: "Right cuneiform cartilage",
        system: "cartilage",
      },
      {
        key: "thyroid_cartilage",
        name: "Thyroid cartilage",
        system: "cartilage",
      },
      {
        key: "trachea",
        name: "Trachea",
        system: "airway",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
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
  leg_arteries: {
    title: "The arteries of the leg, from the front",
    view: "front",
    width: 309,
    height: 1800,
    source: "bodyparts3d",
    left: {
      width: 309,
      height: 1800,
    },
    parts: [
      {
        key: "anterior_tibial_artery",
        name: "Anterior tibial artery",
        system: "oxygenated",
      },
      {
        key: "anterior_tibial_recurrent_artery",
        name: "Anterior tibial recurrent artery",
        system: "oxygenated",
      },
      {
        key: "arcuate_artery",
        name: "Arcuate artery",
        system: "oxygenated",
      },
      {
        key: "descending_branch_of_lateral_circumflex_femoral_artery",
        name: "Descending branch of lateral circumflex femoral artery",
        system: "oxygenated",
      },
      {
        key: "descending_genicular_artery",
        name: "Descending genicular artery",
        system: "oxygenated",
      },
      {
        key: "dorsal_digital_artery_of_foot",
        name: "Dorsal digital artery of foot",
        system: "oxygenated",
      },
      {
        key: "dorsalis_pedis_artery",
        name: "Dorsalis pedis artery",
        system: "oxygenated",
      },
      {
        key: "femoral_artery",
        name: "Femoral artery",
        system: "oxygenated",
      },
      {
        key: "inferior_lateral_genicular_artery",
        name: "Inferior lateral genicular artery",
        system: "oxygenated",
      },
      {
        key: "inferior_medial_genicular_artery",
        name: "Inferior medial genicular artery",
        system: "oxygenated",
      },
      {
        key: "lateral_plantar_artery",
        name: "Lateral plantar artery",
        system: "oxygenated",
      },
      {
        key: "lateral_superior_genicular_artery",
        name: "Lateral superior genicular artery",
        system: "oxygenated",
      },
      {
        key: "lateral_tarsal_artery",
        name: "Lateral tarsal artery",
        system: "oxygenated",
      },
      {
        key: "medial_superior_genicular_artery",
        name: "Medial superior genicular artery",
        system: "oxygenated",
      },
      {
        key: "middle_genicular_artery",
        name: "Middle genicular artery",
        system: "oxygenated",
      },
      {
        key: "plantar_arch",
        name: "Plantar arch",
        system: "oxygenated",
      },
      {
        key: "plantar_metatarsal_artery",
        name: "Plantar metatarsal artery",
        system: "oxygenated",
      },
      {
        key: "popliteal_artery",
        name: "Popliteal artery",
        system: "oxygenated",
      },
      {
        key: "posterior_tibial_artery",
        name: "Posterior tibial artery",
        system: "oxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
      },
    ],
  },
  leg_arteries_back: {
    title: "The arteries of the leg, from behind",
    view: "back",
    width: 309,
    height: 1800,
    source: "bodyparts3d",
    left: {
      width: 309,
      height: 1800,
    },
    parts: [
      {
        key: "anterior_tibial_artery",
        name: "Anterior tibial artery",
        system: "oxygenated",
      },
      {
        key: "anterior_tibial_recurrent_artery",
        name: "Anterior tibial recurrent artery",
        system: "oxygenated",
      },
      {
        key: "arcuate_artery",
        name: "Arcuate artery",
        system: "oxygenated",
      },
      {
        key: "descending_branch_of_lateral_circumflex_femoral_artery",
        name: "Descending branch of lateral circumflex femoral artery",
        system: "oxygenated",
      },
      {
        key: "descending_genicular_artery",
        name: "Descending genicular artery",
        system: "oxygenated",
      },
      {
        key: "dorsal_digital_artery_of_foot",
        name: "Dorsal digital artery of foot",
        system: "oxygenated",
      },
      {
        key: "dorsalis_pedis_artery",
        name: "Dorsalis pedis artery",
        system: "oxygenated",
      },
      {
        key: "femoral_artery",
        name: "Femoral artery",
        system: "oxygenated",
      },
      {
        key: "inferior_lateral_genicular_artery",
        name: "Inferior lateral genicular artery",
        system: "oxygenated",
      },
      {
        key: "inferior_medial_genicular_artery",
        name: "Inferior medial genicular artery",
        system: "oxygenated",
      },
      {
        key: "lateral_plantar_artery",
        name: "Lateral plantar artery",
        system: "oxygenated",
      },
      {
        key: "lateral_superior_genicular_artery",
        name: "Lateral superior genicular artery",
        system: "oxygenated",
      },
      {
        key: "lateral_tarsal_artery",
        name: "Lateral tarsal artery",
        system: "oxygenated",
      },
      {
        key: "medial_superior_genicular_artery",
        name: "Medial superior genicular artery",
        system: "oxygenated",
      },
      {
        key: "middle_genicular_artery",
        name: "Middle genicular artery",
        system: "oxygenated",
      },
      {
        key: "plantar_arch",
        name: "Plantar arch",
        system: "oxygenated",
      },
      {
        key: "plantar_metatarsal_artery",
        name: "Plantar metatarsal artery",
        system: "oxygenated",
      },
      {
        key: "popliteal_artery",
        name: "Popliteal artery",
        system: "oxygenated",
      },
      {
        key: "posterior_tibial_artery",
        name: "Posterior tibial artery",
        system: "oxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
      },
    ],
  },
  leg_veins: {
    title: "The veins of the leg, from the front",
    view: "front",
    width: 298,
    height: 1800,
    source: "bodyparts3d",
    left: {
      width: 299,
      height: 1800,
    },
    parts: [
      {
        key: "anterior_tibial_vein",
        name: "Anterior tibial vein",
        system: "deoxygenated",
      },
      {
        key: "deep_femoral_vein",
        name: "Deep femoral vein",
        system: "deoxygenated",
      },
      {
        key: "dorsal_venous_arch_of_foot",
        name: "Dorsal venous arch of foot",
        system: "deoxygenated",
      },
      {
        key: "femoral_vein",
        name: "Femoral vein",
        system: "deoxygenated",
      },
      {
        key: "genicular_vein",
        name: "Genicular vein",
        system: "deoxygenated",
      },
      {
        key: "great_saphenous_vein",
        name: "Great saphenous vein",
        system: "deoxygenated",
      },
      {
        key: "inferior_gluteal_vein",
        name: "Inferior gluteal vein",
        system: "deoxygenated",
      },
      {
        key: "lateral_circumflex_femoral_vein",
        name: "Lateral circumflex femoral vein",
        system: "deoxygenated",
      },
      {
        key: "plantar_metatarsal_vein",
        name: "Plantar metatarsal vein",
        system: "deoxygenated",
      },
      {
        key: "popliteal_vein",
        name: "Popliteal vein",
        system: "deoxygenated",
      },
      {
        key: "posterior_tibial_vein",
        name: "Posterior tibial vein",
        system: "deoxygenated",
      },
      {
        key: "small_saphenous_vein",
        name: "Small saphenous vein",
        system: "deoxygenated",
      },
      {
        key: "tributary_of_deep_palmar_venous_arch",
        name: "Tributary of deep palmar venous arch",
        system: "deoxygenated",
      },
      {
        key: "tributary_of_plantar_venous_arch",
        name: "Tributary of plantar venous arch",
        system: "deoxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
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
  liver_segments: {
    title: "The liver's eight segments, from the front",
    view: "front",
    width: 1000,
    height: 764,
    source: "bodyparts3d",
    parts: [
      {
        key: "liver_segment_ii",
        name: "Liver segment II",
        system: "liver",
      },
      {
        key: "liver_segment_iii",
        name: "Liver segment III",
        system: "liver",
      },
      {
        key: "liver_segment_iv",
        name: "Liver segment IV",
        system: "liver",
      },
      {
        key: "liver_segment_v",
        name: "Liver segment V",
        system: "liver",
      },
      {
        key: "liver_segment_vi",
        name: "Liver segment VI",
        system: "liver",
      },
      {
        key: "liver_segment_vii",
        name: "Liver segment VII",
        system: "liver",
      },
      {
        key: "liver_segment_viii",
        name: "Liver segment VIII",
        system: "liver",
      },
    ],
  },
  liver_segments_back: {
    title: "The liver's eight segments, from behind",
    view: "back",
    width: 1000,
    height: 764,
    source: "bodyparts3d",
    parts: [
      {
        key: "caudate_lobe_segment_i",
        name: "Caudate lobe (segment I)",
        system: "liver",
      },
      {
        key: "liver_segment_ii",
        name: "Liver segment II",
        system: "liver",
      },
      {
        key: "liver_segment_iii",
        name: "Liver segment III",
        system: "liver",
      },
      {
        key: "liver_segment_iv",
        name: "Liver segment IV",
        system: "liver",
      },
      {
        key: "liver_segment_v",
        name: "Liver segment V",
        system: "liver",
      },
      {
        key: "liver_segment_vi",
        name: "Liver segment VI",
        system: "liver",
      },
      {
        key: "liver_segment_vii",
        name: "Liver segment VII",
        system: "liver",
      },
      {
        key: "liver_segment_viii",
        name: "Liver segment VIII",
        system: "liver",
      },
    ],
  },
  liver_vessels: {
    title: "Inside the liver: its vessels and bile ducts, from the front",
    view: "front",
    width: 1000,
    height: 928,
    source: "bodyparts3d",
    parts: [
      {
        key: "anterior_inferior_segmental_tributary_of_middle_hepatic_vein",
        name: "Anterior inferior segmental tributary of middle hepatic vein",
        system: "deoxygenated",
      },
      {
        key: "common_hepatic_duct",
        name: "Common hepatic duct",
        system: "bile",
      },
      {
        key: "gallbladder",
        name: "Gallbladder",
        system: "bile",
      },
      {
        key: "left_hepatic_artery",
        name: "Left hepatic artery",
        system: "oxygenated",
      },
      {
        key: "left_hepatic_bile_ducts",
        name: "Bile ducts of the liver's left half",
        system: "bile",
      },
      {
        key: "left_hepatic_vein",
        name: "Left hepatic vein",
        system: "deoxygenated",
      },
      {
        key: "left_portal_vein",
        name: "Left portal vein",
        system: "deoxygenated",
      },
      {
        key: "right_hepatic_artery",
        name: "Right hepatic artery",
        system: "oxygenated",
      },
      {
        key: "right_hepatic_bile_ducts",
        name: "Bile ducts of the liver's right half",
        system: "bile",
      },
      {
        key: "right_hepatic_vein",
        name: "Right hepatic vein",
        system: "deoxygenated",
      },
      {
        key: "right_portal_vein",
        name: "Right portal vein",
        system: "deoxygenated",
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
  neck_arteries: {
    title: "The arteries of the neck and head, from the right",
    view: "right",
    width: 1000,
    height: 1491,
    source: "bodyparts3d",
    parts: [
      {
        key: "basilar_artery",
        name: "Basilar artery",
        system: "oxygenated",
      },
      {
        key: "right_anterior_cerebral_artery",
        name: "Right anterior cerebral artery",
        system: "oxygenated",
      },
      {
        key: "right_deep_cervical_artery",
        name: "Right deep cervical artery",
        system: "oxygenated",
      },
      {
        key: "right_internal_carotid_artery",
        name: "Right internal carotid artery",
        system: "oxygenated",
      },
      {
        key: "right_middle_cerebral_artery",
        name: "Right middle cerebral artery",
        system: "oxygenated",
      },
      {
        key: "right_posterior_cerebral_artery",
        name: "Right posterior cerebral artery",
        system: "oxygenated",
      },
      {
        key: "right_posterior_inferior_cerebellar_artery",
        name: "Right posterior inferior cerebellar artery",
        system: "oxygenated",
      },
      {
        key: "right_superior_cerebellar_artery",
        name: "Right superior cerebellar artery",
        system: "oxygenated",
      },
      {
        key: "right_vertebral_artery",
        name: "Right vertebral artery",
        system: "oxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
      },
    ],
  },
  pancreas: {
    title: "The pancreas, with the duodenum and spleen, from the front",
    view: "front",
    width: 1000,
    height: 783,
    source: "bodyparts3d",
    parts: [
      {
        key: "duodenum",
        name: "Duodenum",
        system: "gut",
      },
      {
        key: "left_gastro_epiploic_artery",
        name: "Left gastro-epiploic artery",
        system: "oxygenated",
      },
      {
        key: "left_gastroepiploic_vein",
        name: "Left gastroepiploic vein",
        system: "deoxygenated",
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
      {
        key: "splenic_artery",
        name: "Splenic artery",
        system: "oxygenated",
      },
      {
        key: "splenic_vein",
        name: "Splenic vein",
        system: "deoxygenated",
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
  portal_vein: {
    title: "The portal vein and the veins that feed it, from the front",
    view: "front",
    width: 1000,
    height: 1479,
    source: "bodyparts3d",
    parts: [
      {
        key: "ileocolic_vein",
        name: "Ileocolic vein",
        system: "deoxygenated",
      },
      {
        key: "inferior_mesenteric_vein",
        name: "Inferior mesenteric vein",
        system: "deoxygenated",
      },
      {
        key: "left_colic_vein",
        name: "Left colic vein",
        system: "deoxygenated",
      },
      {
        key: "left_gastric_vein",
        name: "Left gastric vein",
        system: "deoxygenated",
      },
      {
        key: "left_gastroepiploic_vein",
        name: "Left gastroepiploic vein",
        system: "deoxygenated",
      },
      {
        key: "left_portal_vein",
        name: "Left portal vein",
        system: "deoxygenated",
      },
      {
        key: "middle_colic_vein",
        name: "Middle colic vein",
        system: "deoxygenated",
      },
      {
        key: "pancreaticoduodenal_vein",
        name: "Pancreaticoduodenal vein",
        system: "deoxygenated",
      },
      {
        key: "portal_vein",
        name: "Portal vein",
        system: "deoxygenated",
      },
      {
        key: "right_colic_vein",
        name: "Right colic vein",
        system: "deoxygenated",
      },
      {
        key: "right_gastroepiploic_vein",
        name: "Right gastroepiploic vein",
        system: "deoxygenated",
      },
      {
        key: "right_portal_vein",
        name: "Right portal vein",
        system: "deoxygenated",
      },
      {
        key: "sigmoid_vein",
        name: "Sigmoid vein",
        system: "deoxygenated",
      },
      {
        key: "splenic_vein",
        name: "Splenic vein",
        system: "deoxygenated",
      },
      {
        key: "superior_mesenteric_vein",
        name: "Superior mesenteric vein",
        system: "deoxygenated",
      },
      {
        key: "superior_rectal_vein",
        name: "Superior rectal vein",
        system: "deoxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
      },
    ],
  },
  pulmonary_vessels: {
    title: "The lungs' arteries and veins, from the front",
    view: "front",
    width: 1000,
    height: 973,
    source: "bodyparts3d",
    parts: [
      {
        key: "left_inferior_pulmonary_vein",
        name: "Left inferior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "left_lower_lobe_arteries",
        name: "Arteries of the left lower lobe",
        system: "deoxygenated",
      },
      {
        key: "left_lower_lobe_veins",
        name: "Veins of the left lower lobe",
        system: "oxygenated",
      },
      {
        key: "left_pulmonary_artery",
        name: "Left pulmonary artery",
        system: "deoxygenated",
      },
      {
        key: "left_superior_pulmonary_vein",
        name: "Left superior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "left_upper_lobe_arteries",
        name: "Arteries of the left upper lobe",
        system: "deoxygenated",
      },
      {
        key: "left_upper_lobe_veins",
        name: "Veins of the left upper lobe",
        system: "oxygenated",
      },
      {
        key: "pulmonary_trunk",
        name: "Pulmonary trunk",
        system: "deoxygenated",
      },
      {
        key: "right_inferior_pulmonary_vein",
        name: "Right inferior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "right_lower_lobe_arteries",
        name: "Arteries of the right lower lobe",
        system: "deoxygenated",
      },
      {
        key: "right_lower_lobe_veins",
        name: "Veins of the right lower lobe",
        system: "oxygenated",
      },
      {
        key: "right_middle_lobe_arteries",
        name: "Arteries of the right middle lobe",
        system: "deoxygenated",
      },
      {
        key: "right_middle_lobe_veins",
        name: "Veins of the right middle lobe",
        system: "oxygenated",
      },
      {
        key: "right_pulmonary_artery",
        name: "Right pulmonary artery",
        system: "deoxygenated",
      },
      {
        key: "right_superior_pulmonary_vein",
        name: "Right superior pulmonary vein",
        system: "oxygenated",
      },
      {
        key: "right_upper_lobe_arteries",
        name: "Arteries of the right upper lobe",
        system: "deoxygenated",
      },
      {
        key: "right_upper_lobe_veins",
        name: "Veins of the right upper lobe",
        system: "oxygenated",
      },
    ],
  },
  segmental_bronchi: {
    title: "The bronchi of each lung segment, from the front",
    view: "front",
    width: 1000,
    height: 1120,
    source: "bodyparts3d",
    parts: [
      {
        key: "inferior_lingular_bronchus",
        name: "Inferior lingular bronchus",
        system: "airway",
      },
      {
        key: "lateral_segmental_bronchus",
        name: "Lateral segmental bronchus",
        system: "airway",
      },
      {
        key: "left_anterior_basal_segmental_bronchus",
        name: "Left anterior basal segmental bronchus",
        system: "airway",
      },
      {
        key: "left_anterior_segmental_bronchus",
        name: "Left anterior segmental bronchus",
        system: "airway",
      },
      {
        key: "left_apical_segmental_bronchus",
        name: "Left apical segmental bronchus",
        system: "airway",
      },
      {
        key: "left_lateral_basal_segmental_bronchus",
        name: "Left lateral basal segmental bronchus",
        system: "airway",
      },
      {
        key: "left_main_bronchus",
        name: "Left main bronchus",
        system: "airway",
      },
      {
        key: "left_medial_basal_segmental_bronchus",
        name: "Left medial basal segmental bronchus",
        system: "airway",
      },
      {
        key: "left_posterior_basal_segmental_bronchus",
        name: "Left posterior basal segmental bronchus",
        system: "airway",
      },
      {
        key: "left_posterior_segmental_bronchus",
        name: "Left posterior segmental bronchus",
        system: "airway",
      },
      {
        key: "left_superior_segmental_bronchus",
        name: "Left superior segmental bronchus",
        system: "airway",
      },
      {
        key: "medial_segmental_bronchus",
        name: "Medial segmental bronchus",
        system: "airway",
      },
      {
        key: "right_anterior_basal_segmental_bronchus",
        name: "Right anterior basal segmental bronchus",
        system: "airway",
      },
      {
        key: "right_anterior_segmental_bronchus",
        name: "Right anterior segmental bronchus",
        system: "airway",
      },
      {
        key: "right_apical_segmental_bronchus",
        name: "Right apical segmental bronchus",
        system: "airway",
      },
      {
        key: "right_lateral_basal_segmental_bronchus",
        name: "Right lateral basal segmental bronchus",
        system: "airway",
      },
      {
        key: "right_main_bronchus",
        name: "Right main bronchus",
        system: "airway",
      },
      {
        key: "right_medial_basal_segmental_bronchus",
        name: "Right medial basal segmental bronchus",
        system: "airway",
      },
      {
        key: "right_posterior_basal_segmental_bronchus",
        name: "Right posterior basal segmental bronchus",
        system: "airway",
      },
      {
        key: "right_posterior_segmental_bronchus",
        name: "Right posterior segmental bronchus",
        system: "airway",
      },
      {
        key: "right_superior_segmental_bronchus",
        name: "Right superior segmental bronchus",
        system: "airway",
      },
      {
        key: "superior_lingular_bronchus",
        name: "Superior lingular bronchus",
        system: "airway",
      },
      {
        key: "trachea",
        name: "Trachea",
        system: "airway",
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
  urinary_tract_side: {
    title: "The kidneys and urinary tract, from the right",
    view: "right",
    width: 1000,
    height: 2622,
    source: "bodyparts3d",
    parts: [
      {
        key: "bladder",
        name: "Bladder",
        system: "urinary",
      },
      {
        key: "left_adrenal_gland",
        name: "Left adrenal gland",
        system: "gland",
      },
      {
        key: "left_kidney",
        name: "Left kidney",
        system: "kidney",
      },
      {
        key: "left_ureter",
        name: "Left ureter",
        system: "urinary",
      },
      {
        key: "right_adrenal_gland",
        name: "Right adrenal gland",
        system: "gland",
      },
      {
        key: "right_kidney",
        name: "Right kidney",
        system: "kidney",
      },
      {
        key: "right_ureter",
        name: "Right ureter",
        system: "urinary",
      },
      {
        key: "urethra",
        name: "Urethra",
        system: "urinary",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
      },
    ],
  },
  veins: {
    title: "The body's veins, from the front",
    view: "front",
    width: 1179,
    height: 2600,
    source: "bodyparts3d",
    parts: [
      {
        key: "accessory_hemiazygos_vein",
        name: "Accessory hemiazygos vein",
        system: "deoxygenated",
      },
      {
        key: "anterior_inferior_segmental_tributary_of_middle_hepatic_vein",
        name: "Anterior inferior segmental tributary of middle hepatic vein",
        system: "deoxygenated",
      },
      {
        key: "azygos_vein",
        name: "Azygos vein",
        system: "deoxygenated",
      },
      {
        key: "inferior_mesenteric_vein",
        name: "Inferior mesenteric vein",
        system: "deoxygenated",
      },
      {
        key: "inferior_phrenic_vein",
        name: "Inferior phrenic vein",
        system: "deoxygenated",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "left_anterior_tibial_vein",
        name: "Left anterior tibial vein",
        system: "deoxygenated",
      },
      {
        key: "left_axillary_vein",
        name: "Left axillary vein",
        system: "deoxygenated",
      },
      {
        key: "left_basilic_vein",
        name: "Left basilic vein",
        system: "deoxygenated",
      },
      {
        key: "left_brachiocephalic_vein",
        name: "Left brachiocephalic vein",
        system: "deoxygenated",
      },
      {
        key: "left_cephalic_vein",
        name: "Left cephalic vein",
        system: "deoxygenated",
      },
      {
        key: "left_colic_vein",
        name: "Left colic vein",
        system: "deoxygenated",
      },
      {
        key: "left_common_iliac_vein",
        name: "Left common iliac vein",
        system: "deoxygenated",
      },
      {
        key: "left_common_palmar_digital_vein",
        name: "Left common palmar digital vein",
        system: "deoxygenated",
      },
      {
        key: "left_deep_femoral_vein",
        name: "Left deep femoral vein",
        system: "deoxygenated",
      },
      {
        key: "left_external_iliac_vein",
        name: "Left external iliac vein",
        system: "deoxygenated",
      },
      {
        key: "left_femoral_vein",
        name: "Left femoral vein",
        system: "deoxygenated",
      },
      {
        key: "left_fibular_vein",
        name: "Left fibular vein",
        system: "deoxygenated",
      },
      {
        key: "left_genicular_vein",
        name: "Left genicular vein",
        system: "deoxygenated",
      },
      {
        key: "left_great_saphenous_vein",
        name: "Left great saphenous vein",
        system: "deoxygenated",
      },
      {
        key: "left_inferior_epigastric_vein",
        name: "Left inferior epigastric vein",
        system: "deoxygenated",
      },
      {
        key: "left_inferior_gluteal_vein",
        name: "Left inferior gluteal vein",
        system: "deoxygenated",
      },
      {
        key: "left_internal_iliac_vein",
        name: "Left internal iliac vein",
        system: "deoxygenated",
      },
      {
        key: "left_lateral_circumflex_femoral_vein",
        name: "Left lateral circumflex femoral vein",
        system: "deoxygenated",
      },
      {
        key: "left_lateral_thoracic_vein",
        name: "Left lateral thoracic vein",
        system: "deoxygenated",
      },
      {
        key: "left_medial_brachial_vein",
        name: "Left medial brachial vein",
        system: "deoxygenated",
      },
      {
        key: "left_median_antebrachial_vein",
        name: "Left median antebrachial vein",
        system: "deoxygenated",
      },
      {
        key: "left_musculophrenic_vein",
        name: "Left musculophrenic vein",
        system: "deoxygenated",
      },
      {
        key: "left_popliteal_vein",
        name: "Left popliteal vein",
        system: "deoxygenated",
      },
      {
        key: "left_portal_vein",
        name: "Left portal vein",
        system: "deoxygenated",
      },
      {
        key: "left_posterior_tibial_vein",
        name: "Left posterior tibial vein",
        system: "deoxygenated",
      },
      {
        key: "left_radial_vein",
        name: "Left radial vein",
        system: "deoxygenated",
      },
      {
        key: "left_renal_vein",
        name: "Left renal vein",
        system: "deoxygenated",
      },
      {
        key: "left_small_saphenous_vein",
        name: "Left small saphenous vein",
        system: "deoxygenated",
      },
      {
        key: "left_subclavian_vein",
        name: "Left subclavian vein",
        system: "deoxygenated",
      },
      {
        key: "left_superior_epigastric_vein",
        name: "Left superior epigastric vein",
        system: "deoxygenated",
      },
      {
        key: "left_testicular_vein",
        name: "Left testicular vein",
        system: "deoxygenated",
      },
      {
        key: "left_ulnar_vein",
        name: "Left ulnar vein",
        system: "deoxygenated",
      },
      {
        key: "median_sacral_vein",
        name: "Median sacral vein",
        system: "deoxygenated",
      },
      {
        key: "middle_colic_vein",
        name: "Middle colic vein",
        system: "deoxygenated",
      },
      {
        key: "middle_hepatic_vein",
        name: "Middle hepatic vein",
        system: "deoxygenated",
      },
      {
        key: "portal_vein",
        name: "Portal vein",
        system: "deoxygenated",
      },
      {
        key: "pre_hepatic_portal_vein",
        name: "Pre-hepatic portal vein",
        system: "deoxygenated",
      },
      {
        key: "right_anterior_tibial_vein",
        name: "Right anterior tibial vein",
        system: "deoxygenated",
      },
      {
        key: "right_axillary_vein",
        name: "Right axillary vein",
        system: "deoxygenated",
      },
      {
        key: "right_basilic_vein",
        name: "Right basilic vein",
        system: "deoxygenated",
      },
      {
        key: "right_brachiocephalic_vein",
        name: "Right brachiocephalic vein",
        system: "deoxygenated",
      },
      {
        key: "right_cephalic_vein",
        name: "Right cephalic vein",
        system: "deoxygenated",
      },
      {
        key: "right_colic_vein",
        name: "Right colic vein",
        system: "deoxygenated",
      },
      {
        key: "right_common_iliac_vein",
        name: "Right common iliac vein",
        system: "deoxygenated",
      },
      {
        key: "right_common_palmar_digital_vein",
        name: "Right common palmar digital vein",
        system: "deoxygenated",
      },
      {
        key: "right_deep_femoral_vein",
        name: "Right deep femoral vein",
        system: "deoxygenated",
      },
      {
        key: "right_external_iliac_vein",
        name: "Right external iliac vein",
        system: "deoxygenated",
      },
      {
        key: "right_femoral_vein",
        name: "Right femoral vein",
        system: "deoxygenated",
      },
      {
        key: "right_fibular_vein",
        name: "Right fibular vein",
        system: "deoxygenated",
      },
      {
        key: "right_genicular_vein",
        name: "Right genicular vein",
        system: "deoxygenated",
      },
      {
        key: "right_great_saphenous_vein",
        name: "Right great saphenous vein",
        system: "deoxygenated",
      },
      {
        key: "right_hepatic_vein",
        name: "Right hepatic vein",
        system: "deoxygenated",
      },
      {
        key: "right_inferior_epigastric_vein",
        name: "Right inferior epigastric vein",
        system: "deoxygenated",
      },
      {
        key: "right_inferior_gluteal_vein",
        name: "Right inferior gluteal vein",
        system: "deoxygenated",
      },
      {
        key: "right_internal_iliac_vein",
        name: "Right internal iliac vein",
        system: "deoxygenated",
      },
      {
        key: "right_internal_thoracic_vein",
        name: "Right internal thoracic vein",
        system: "deoxygenated",
      },
      {
        key: "right_lateral_circumflex_femoral_vein",
        name: "Right lateral circumflex femoral vein",
        system: "deoxygenated",
      },
      {
        key: "right_lateral_thoracic_vein",
        name: "Right lateral thoracic vein",
        system: "deoxygenated",
      },
      {
        key: "right_medial_brachial_vein",
        name: "Right medial brachial vein",
        system: "deoxygenated",
      },
      {
        key: "right_median_antebrachial_vein",
        name: "Right median antebrachial vein",
        system: "deoxygenated",
      },
      {
        key: "right_musculophrenic_vein",
        name: "Right musculophrenic vein",
        system: "deoxygenated",
      },
      {
        key: "right_popliteal_vein",
        name: "Right popliteal vein",
        system: "deoxygenated",
      },
      {
        key: "right_portal_vein",
        name: "Right portal vein",
        system: "deoxygenated",
      },
      {
        key: "right_posterior_tibial_vein",
        name: "Right posterior tibial vein",
        system: "deoxygenated",
      },
      {
        key: "right_radial_vein",
        name: "Right radial vein",
        system: "deoxygenated",
      },
      {
        key: "right_renal_vein",
        name: "Right renal vein",
        system: "deoxygenated",
      },
      {
        key: "right_small_saphenous_vein",
        name: "Right small saphenous vein",
        system: "deoxygenated",
      },
      {
        key: "right_subclavian_vein",
        name: "Right subclavian vein",
        system: "deoxygenated",
      },
      {
        key: "right_superior_epigastric_vein",
        name: "Right superior epigastric vein",
        system: "deoxygenated",
      },
      {
        key: "right_testicular_vein",
        name: "Right testicular vein",
        system: "deoxygenated",
      },
      {
        key: "right_ulnar_vein",
        name: "Right ulnar vein",
        system: "deoxygenated",
      },
      {
        key: "sigmoid_vein",
        name: "Sigmoid vein",
        system: "deoxygenated",
      },
      {
        key: "superior_mesenteric_vein",
        name: "Superior mesenteric vein",
        system: "deoxygenated",
      },
      {
        key: "superior_vena_cava",
        name: "Superior vena cava",
        system: "deoxygenated",
      },
      {
        key: "skeleton",
        name: "Skeleton",
        system: "context",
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
