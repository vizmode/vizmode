/**
 * What people ask to see that no one system's figures show
 * (scripts/body.ts; notebooks/anatomy.md, "Measured by what people
 * ask"): a layer that lies under another (the rotator cuff under the
 * deltoid, the hip's deep muscles under the gluteus maximus), a place
 * where systems meet (the carpal tunnel, the nose), and
 * the models of the Human Reference Atlas with structures BodyParts3D
 * has none of: a heart with its septum and its four valves, the
 * placenta, the nucleus of a disk, the midbrain's nuclei.
 *
 * Each figure lists its parts by the source's own terms, and says what
 * a reader would look for that its source has no mesh of (`lacks`).
 */

import type { FigureSpec, PartSpec } from "../anatomy.ts";
import type { Context, Figure, Structure, System } from "./common.ts";
import { modelStructures, partOf, structuresUnder } from "./common.ts";
import { mouthful } from "./courses-trunk.ts";
import { Body } from "./landmarks.ts";
import type { Nerve } from "./nerves.ts";
import { nervesOf } from "./nerves.ts";

const HEART = "hra-heart/3d-vh-m-heart.glb";
const PLACENTA = "hra-placenta-full-term-female/3d-vh-f-placenta-full-term.glb";
const DISKS = "hra-intervertebral-disk-male/3d-vh-m-intervertebral-disk.glb";
const BRAIN = "hra-brain-male/3d-allen-m-brain.glb";
const PELVIS = "hra-pelvis-female/3d-vh-f-pelvis.glb";

/** What the sources have that only these figures draw, for the census. */
const ROOTS = [
  "calcaneal tendon",
  "iliotibial tract",
  "flexor retinaculum of wrist",
  "thymus",
  "nasal cartilage",
  "bony part of nasal septum",
];

/** The Atlas's models whose every node these figures draw. */
const MODELS = [HEART, PLACENTA];

/** BodyParts3D's structures of these terms: of one side, or in the middle. */
type Draw = (
  key: string,
  name: string,
  system: string,
  terms: readonly string[],
  more?: Partial<PartSpec>,
) => PartSpec;

/** A part of an Atlas model, by its nodes, with its FMA concepts. */
function node(
  key: string,
  name: string,
  system: string,
  nodes: readonly string[],
  ...fma: string[]
): PartSpec {
  return { key, name, system, nodes, fma };
}

/** Each of these names on both sides, as the Allen brain's nodes are. */
function pair(...names: readonly string[]): string[] {
  return names.flatMap((n) => [`Allen_${n}_L`, `Allen_${n}_R`]);
}

const HAND_BONES = [
  ["metacarpal_1", "Thumb's hand bone (first metacarpal)", "first"],
  ["metacarpal_2", "Index finger's hand bone (second metacarpal)", "second"],
  ["metacarpal_3", "Middle finger's hand bone (third metacarpal)", "third"],
  ["metacarpal_4", "Ring finger's hand bone (fourth metacarpal)", "fourth"],
  ["metacarpal_5", "Little finger's hand bone (fifth metacarpal)", "fifth"],
] as const;

/** The shoulder, hip, thigh and ankle: what lies under, or beside. */
function layers(of: Draw, nerve: Nerve): Figure[] {
  const cuff = [
    of("supraspinatus", "Supraspinatus (rotator cuff)", "muscle", [
      "right supraspinatus",
    ]),
    of("infraspinatus", "Infraspinatus (rotator cuff)", "muscle", [
      "right infraspinatus muscle",
    ]),
    of("teres_minor", "Teres minor (rotator cuff)", "muscle", [
      "right teres minor",
    ]),
    of("subscapularis", "Subscapularis (rotator cuff)", "muscle", [
      "right subscapularis",
    ]),
    of("humerus", "Humerus (upper arm bone)", "bone", ["right humerus"]),
    of("scapula", "Shoulder blade (scapula)", "bone", ["right scapula"]),
    of("clavicle", "Collarbone (clavicle)", "bone", ["right clavicle"]),
  ];
  const hip = of("hip_bone", "Hip bone", "bone", ["right hip bone"]);
  const femur = of("femur", "Thigh bone (femur)", "bone", ["right femur"]);
  const tibia = of("tibia", "Shin bone (tibia)", "bone", ["right tibia"]);
  const fibula = of("fibula", "Fibula", "bone", ["right fibula"]);
  return [
    ...(
      [
        ["", "front", "from the front"],
        ["_back", "back", "from behind"],
      ] as const
    ).map(([suffix, view, how]) => ({
      name: `rotator_cuff${suffix}`,
      spec: {
        title: `The right shoulder's rotator cuff, the deltoid taken away, ${how}`,
        view,
        width: 1000,
        regions: ["upper limb"],
        systems: ["muscular"],
        clip: {
          parts: ["scapula", "supraspinatus"],
          margin: 15,
          clear: ["left", "right"],
        },
        parts: cuff,
        lacks: [
          "the cuff's tendons apart from their muscles",
          "the joint's capsule, labrum and bursa",
        ],
      } satisfies FigureSpec,
    })),
    {
      name: "hip_muscles_deep",
      spec: {
        title:
          "The right hip's deep muscles and the sciatic nerve, under the gluteus maximus, from behind",
        view: "back",
        width: 1000,
        regions: ["pelvis", "lower limb"],
        systems: ["muscular"],
        clip: {
          parts: ["hip_bone", "quadratus_femoris"],
          margin: 12,
          clear: ["left", "right"],
        },
        parts: [
          nerve("sciatic_nerve"),
          of("piriformis", "Piriformis", "muscle", ["right piriformis"]),
          of("gluteus_minimus", "Gluteus minimus", "muscle", [
            "right gluteus minimus",
          ]),
          of("gemellus_superior", "Superior gemellus", "muscle", [
            "right gemellus superior",
          ]),
          of("obturator_internus", "Obturator internus", "muscle", [
            "right obturator internus",
          ]),
          of("gemellus_inferior", "Inferior gemellus", "muscle", [
            "right gemellus inferior",
          ]),
          of("quadratus_femoris", "Quadratus femoris", "muscle", [
            "right quadratus femoris",
          ]),
          hip,
          of("sacrum", "Sacrum", "bone", ["sacrum"]),
          femur,
        ],
        lacks: [
          "the gluteal, pudendal and posterior cutaneous nerves",
          "the gluteus maximus and medius, taken away",
        ],
      },
    },
    {
      name: "iliotibial_band",
      spec: {
        title:
          "The iliotibial (IT) band down the outside of the right thigh, from the side",
        view: "right",
        height: 1800,
        regions: ["lower limb"],
        systems: ["muscular"],
        clip: {
          parts: ["iliotibial_tract", "hip_bone"],
          margin: 12,
          clear: ["left", "right"],
        },
        parts: [
          of("iliotibial_tract", "Iliotibial (IT) band", "tendon", [
            "right iliotibial tract",
          ]),
          of("tensor_fasciae_latae", "Tensor fasciae latae", "muscle", [
            "right tensor fasciae latae",
          ]),
          of("gluteus_maximus", "Gluteus maximus (buttock)", "muscle", [
            "right gluteus maximus",
          ]),
          of("vastus_lateralis", "Vastus lateralis (quadriceps)", "muscle", [
            "right vastus lateralis",
          ]),
          of("rectus_femoris", "Rectus femoris (quadriceps)", "muscle", [
            "right rectus femoris",
          ]),
          of("biceps_femoris", "Biceps femoris (outer hamstring)", "muscle", [
            "long head of right biceps femoris",
            "short head of right biceps femoris",
          ]),
          hip,
          femur,
          of("patella", "Kneecap (patella)", "bone", ["right patella"]),
          tibia,
          fibula,
        ],
      },
    },
    {
      name: "achilles_tendon",
      spec: {
        title:
          "The right Achilles tendon, from the calf to the heel, from behind",
        view: "back",
        height: 1600,
        regions: ["lower limb"],
        systems: ["muscular"],
        clip: {
          parts: ["achilles_tendon", "calcaneus"],
          margin: 45,
          clear: ["left", "right"],
        },
        parts: [
          of(
            "achilles_tendon",
            "Achilles tendon (calcaneal tendon)",
            "tendon",
            ["right calcaneal tendon"],
          ),
          of("gastrocnemius", "Gastrocnemius (calf muscle)", "muscle", [
            "medial head of right gastrocnemius",
            "lateral head of right gastrocnemius",
          ]),
          of("soleus", "Soleus (deep calf muscle)", "muscle", ["right soleus"]),
          of("calcaneus", "Heel bone (calcaneus)", "bone", ["right calcaneus"]),
          of(
            "talus",
            "Talus (the foot's top bone, in the ankle joint)",
            "bone",
            ["right talus"],
          ),
          tibia,
          fibula,
        ],
      },
    },
  ];
}

/** The muscles that bend an elbow and the one that straightens it, on the same hinge. */
function armPair(of: Draw): Figure[] {
  const bone = (key: string, name: string) =>
    of(key, name, "bone", [`right ${key}`]);
  return [
    {
      name: "elbow_muscles",
      spec: {
        view: "right",
        width: 1100,
        title:
          "The muscles that move the elbow, an opposing pair, from the outer side: each can only pull",
        regions: ["upper limb"],
        systems: ["muscular", "skeletal"],
        motion: "elbow_muscles",
        clip: {
          parts: ["humerus", "biceps_brachii", "triceps_brachii"],
          margin: 14,
          room: { bottom: 70, front: 92, back: 5 },
        },
        parts: [
          of("biceps_brachii", "Biceps", "muscle", [
            "long head of right biceps brachii",
            "short head of right biceps brachii",
          ]),
          of("brachialis", "Brachialis", "muscle", ["right brachialis"]),
          of("triceps_brachii", "Triceps", "muscle", [
            "long head of right triceps brachii",
            "lateral head of right triceps brachii",
            "medial head of right triceps brachii",
          ]),
          bone("scapula", "Shoulder blade (scapula)"),
          bone("humerus", "Upper arm bone (humerus)"),
          bone("radius", "Radius (forearm bone, thumb side)"),
          bone("ulna", "Ulna (forearm bone, little-finger side)"),
        ],
        lacks: [
          "the forearm's own muscles that help (brachioradialis, pronator teres, anconeus)",
          "the joint's capsule and ligaments",
        ],
      },
    },
  ];
}

/** The wrist's tunnel, whole and cut across. */
function wrist(of: Draw, nerve: Nerve): Figure[] {
  const bone = (key: string, name: string) =>
    of(key, name, "bone", [`right ${key}`]);
  const tendons = [
    of(
      "flexor_retinaculum",
      "Roof of the carpal tunnel (flexor retinaculum, transverse carpal ligament)",
      "tendon",
      ["flexor retinaculum of right wrist"],
    ),
    of(
      "flexor_digitorum_superficialis",
      "Flexor digitorum superficialis (bends the fingers)",
      "muscle",
      ["right flexor digitorum superficialis"],
    ),
    of(
      "flexor_digitorum_profundus",
      "Flexor digitorum profundus (bends the fingertips)",
      "muscle",
      ["right flexor digitorum profundus"],
    ),
    of(
      "flexor_pollicis_longus",
      "Flexor pollicis longus (bends the thumb)",
      "muscle",
      ["right flexor pollicis longus"],
    ),
  ];
  const far = [
    bone("trapezium", "Trapezium"),
    bone("trapezoid", "Trapezoid"),
    bone("capitate", "Capitate"),
    bone("hamate", "Hamate"),
  ];
  const near = [
    bone("scaphoid", "Scaphoid"),
    bone("lunate", "Lunate"),
    bone("triquetral", "Triquetrum (triquetral bone)"),
    bone("pisiform", "Pisiform"),
  ];
  const lacks = [
    "the tendons' sheaths",
    "the nerve swollen or pressed: this one is healthy",
  ];
  const at = {
    regions: ["upper limb"],
    systems: ["muscular", "nervous"],
  } as const;
  return [
    {
      name: "carpal_tunnel",
      spec: {
        ...at,
        title: "The right wrist's carpal tunnel, from the palm side",
        view: "front",
        width: 1000,
        clip: {
          parts: [
            "flexor_retinaculum",
            "lunate",
            "pisiform",
            "hamate",
            "trapezium",
            "scaphoid",
          ],
          margin: 25,
          clear: ["left", "right"],
        },
        parts: [
          nerve("median_nerve"),
          ...tendons,
          ...far,
          ...near,
          of("radius", "Radius (forearm bone, thumb side)", "bone", [
            "right radius",
          ]),
          of("ulna", "Ulna (forearm bone, little-finger side)", "bone", [
            "right ulna",
          ]),
          ...HAND_BONES.map(([key, name, nth]) =>
            of(key, name, "bone", [`right ${nth} metacarpal bone`]),
          ),
        ],
        lacks,
      },
    },
    {
      name: "carpal_tunnel_inside",
      spec: {
        ...at,
        title:
          "Inside the right wrist's carpal tunnel: the wrist cut across, palm up",
        view: "bottom",
        width: 1200,
        clip: {
          parts: ["flexor_retinaculum", "capitate", "hamate", "trapezium"],
          margin: 4,
        },
        cut: {
          parts: ["median_nerve", ...[...tendons, ...far].map((p) => p.key)],
          at: 0,
          plane: -794,
          // The tendons' cut faces alone: past the plane, the muscles they
          // come from lean away behind the bones, and would show under them.
          edge: ["median_nerve", ...tendons.map((p) => p.key)],
        },
        parts: [nerve("median_nerve"), ...tendons, ...far],
        lacks,
      },
    },
  ];
}

/** The heart: the Atlas's, cut open, and BodyParts3D's from above. */
function heart(of: Draw): Figure[] {
  // The septum first: each ventricle's solid holds it too.
  const walls = [
    node(
      "interventricular_septum",
      "Wall between the ventricles (interventricular septum)",
      "ventricular_septum",
      ["VH_M_interventricular_septum"],
      "FMA7133",
    ),
    node(
      "right_atrium",
      "Right atrium",
      "deoxygenated",
      ["VH_M_right_cardiac_atrium"],
      "FMA7096",
    ),
    node(
      "right_ventricle",
      "Right ventricle",
      "deoxygenated",
      ["VH_M_heart_right_ventricle"],
      "FMA7098",
    ),
    node(
      "left_atrium",
      "Left atrium",
      "oxygenated",
      ["VH_M_left_cardiac_atrium"],
      "FMA7097",
    ),
    node(
      "left_ventricle",
      "Left ventricle",
      "oxygenated",
      ["VH_M_heart_left_ventricle"],
      "FMA7101",
    ),
    node(
      "papillary_muscles",
      "Papillary muscles",
      "muscle",
      [
        "VH_M_papillary_muscle_of_heart_anterior",
        "VH_M_papillary_muscle_of_heart_anterolateral",
        "VH_M_papillary_muscle_of_heart_medial",
        "VH_M_papillary_muscle_of_heart_posterior",
        "VH_M_papillary_muscle_of_heart_posteromedial",
      ],
      "FMA12154",
    ),
    ...(
      [
        ["tricuspid", "FMA7234"],
        ["mitral", "FMA7235"],
      ] as const
    ).map(([which, fma]) =>
      node(
        `${which}_valve`,
        `${which[0]!.toUpperCase()}${which.slice(1)} valve`,
        "valve",
        [`VH_M_${which}_valve`],
        fma,
      ),
    ),
  ];
  return [
    {
      name: "heart_chambers",
      spec: {
        title:
          "The heart's four chambers, cut from top to tip, with the two valves between them",
        view: "front",
        width: 1200,
        regions: ["thorax"],
        systems: ["cardiovascular"],
        glb: HEART,
        motion: "chambers_beat",
        clip: { parts: walls.map((p) => p.key), margin: 5 },
        // The four-chamber view, as an ultrasound's: through the middles of
        // the valves between the chambers and the heart's apex.
        section: {
          through: ["mitral_valve", "tricuspid_valve", "left_ventricle"],
        },
        cut: { parts: walls.map((p) => p.key), at: 0 },
        parts: walls,
        lacks: [
          "the conduction system, with the sinoatrial and atrioventricular nodes (heart_conduction draws it)",
          "the wall between the atria, which the model has in theirs",
          "the aortic and pulmonary valves, which the cut passes by (heart_valves draws all four)",
          "the great vessels",
          "the valves' cords (chordae tendineae)",
        ],
      },
    },
    {
      name: "heart_left_side",
      spec: {
        title:
          "The heart's left side, which sends blood to the body, cut from its atrium to the aorta: the mitral valve, and the aortic valve blood leaves by",
        view: "front",
        width: 1200,
        regions: ["thorax"],
        systems: ["cardiovascular"],
        motion: "left_side_beat",
        clip: { parts: ["ventricles", "left_atrium", "aorta"], margin: 5 },
        // The long-axis view, as an ultrasound's: through the middles of
        // the mitral valve and of one of the aortic valve's cusps, where
        // the cut crosses two of them and they meet, and the heart's tip.
        section: {
          through: ["mitral_valve", "aortic_valve", "ventricles"],
          mesh: { aortic_valve: 0 },
        },
        cut: {
          parts: [
            "aortic_valve",
            "mitral_valve",
            "papillary_muscles",
            "ventricles",
            "left_atrium",
          ],
          at: 0,
          drop: ["aorta"],
          holds: { aorta: ["aortic_valve"] },
        },
        parts: [
          of("aortic_valve", "Aortic valve", "valve", [
            "anterior cusp of aortic valve",
            "right posterior cusp of aortic valve",
          ]),
          of("mitral_valve", "Mitral valve, with its cords", "valve", [
            "posterior leaflet of mitral valve",
            "anterior leaflet of mitral valve",
          ]),
          of("papillary_muscles", "Papillary muscles", "muscle", [
            "papillary muscle of left ventricle",
          ]),
          of("ventricles", "Ventricles", "muscle", ["wall of ventricle"]),
          of("left_atrium", "Left atrium", "oxygenated", [
            "wall of left atrium",
          ]),
          of("aorta", "Aorta", "oxygenated", ["ascending aorta"]),
        ],
        lacks: [
          "the aortic valve's third cusp, which the cut passes by (heart_valves draws all three)",
          "the right atrium, the tricuspid valve and the pulmonary valve (heart_chambers and heart_valves draw them)",
          "the coronary arteries",
        ],
      },
    },
    {
      name: "heart_valves",
      spec: {
        title:
          "The heart's four valves, the atria and great vessels taken away, from above",
        view: "top",
        width: 1000,
        regions: ["thorax"],
        systems: ["cardiovascular"],
        clip: { parts: ["ventricles"], margin: 6 },
        parts: [
          of("ventricles", "Ventricles", "muscle", ["wall of ventricle"]),
          of("pulmonary_valve", "Pulmonary valve", "valve", [
            "pulmonary valve",
          ]),
          of("aortic_valve", "Aortic valve", "valve", ["aortic valve"]),
          of("mitral_valve", "Mitral valve", "valve", [
            "leaflet of mitral valve",
          ]),
          of("tricuspid_valve", "Tricuspid valve", "valve", [
            "leaflet of tricuspid valve",
          ]),
        ],
        lacks: ["the valves' rings and cords"],
      },
    },
  ];
}

/** The placenta, its child's side and its layers. */
function placenta(): Figure[] {
  const cord = [
    node(
      "umbilical_vein",
      "Umbilical vein (brings food and oxygen to the baby)",
      "oxygenated",
      ["VH_F_umbilical_vein"],
      "FMA70317",
    ),
    node(
      "umbilical_arteries",
      "Umbilical arteries (carry waste from the baby)",
      "deoxygenated",
      ["VH_F_umbilical_artery_1", "VH_F_umbilical_artery_2"],
      "FMA18820",
    ),
  ];
  const vessels = node(
    "placental_vessels",
    "Blood vessels over the placenta",
    "oxygenated",
    ["VH_F_placenta_vessels"],
    "FMA0327443",
  );
  const chorionic = node(
    "chorionic_plate",
    "The placenta's face on the baby's side (chorionic plate)",
    "uterus",
    ["VH_F_chorionic_plate"],
    "FMA323120",
  );
  const common = {
    width: 1200,
    regions: ["pelvis"],
    systems: ["reproductive"],
    glb: PLACENTA,
  } as const;
  return [
    {
      name: "placenta",
      spec: {
        ...common,
        title:
          "The placenta at full term, from the baby's side, its membrane taken away",
        view: "front",
        clip: { parts: ["chorionic_plate", "umbilical_vein"], margin: 5 },
        parts: [chorionic, vessels, ...cord],
        lacks: [
          "the baby and the womb's wall",
          "the umbilical cord's covering, and the amnion, taken away",
        ],
      },
    },
    {
      name: "placenta_inside",
      spec: {
        ...common,
        title: "The placenta and umbilical cord cut through, from the side",
        view: "right",
        clip: {
          parts: ["umbilical_cord", "chorionic_plate", "basal_plate"],
          margin: 5,
        },
        cut: {
          parts: [
            "basal_plate",
            "chorionic_plate",
            "amnion",
            "placental_vessels",
            // The cord's vessels stay whole, so the vein shows between
            // the arteries wound round it.
            "umbilical_cord",
          ],
          at: 0.5,
        },
        parts: [
          node(
            "basal_plate",
            "The placenta's face on the mother's side (basal plate)",
            "uterus_lower",
            ["VH_F_basal_plate"],
          ),
          chorionic,
          node(
            "amnion",
            "Amnion (the sac's lining)",
            "conjunctiva",
            ["VH_F_amnion"],
            "FMA80223",
          ),
          vessels,
          node(
            "umbilical_cord",
            "Umbilical cord",
            "skin",
            ["VH_F_umbilical_cord"],
            "FMA85541",
          ),
          ...cord,
        ],
        lacks: [
          "the villi between the plates, where the two bloods meet",
          "the womb's wall",
        ],
      },
    },
  ];
}

/** The nose: its wall down the middle, and the turbinates at its side. */
function nose(of: Draw): Figure[] {
  const skull = [
    of("ethmoid", "Ethmoid (between the eyes)", "bone", ["ethmoid"]),
    of("nasal_bone", "Nasal bone (the bridge)", "bone", ["right nasal bone"]),
    of("maxilla", "Upper jaw (maxilla)", "bone", ["right maxilla"]),
    of("palatine_bone", "Palatine bone (back of the mouth's roof)", "bone", [
      "right palatine bone",
    ]),
    of("frontal_bone", "Forehead bone (frontal bone)", "bone", [
      "frontal bone",
    ]),
    of("sphenoid_bone", "Sphenoid", "bone", ["sphenoid bone"]),
    of("skin", "Skin", "skin", ["skin"]),
  ];
  const cut = skull.map((p) => p.key).filter((k) => k !== "nasal_bone");
  const at = {
    view: "left",
    width: 1200,
    regions: ["head"],
    systems: ["respiratory"],
  } as const;
  const lacks = ["the nose's lining and its blood vessels", "the sinuses"];
  return [
    // The vomer is bone, colored apart from the skull's, so the wall reads
    // as one thing of two pieces.
    {
      name: "nose_inside",
      spec: {
        ...at,
        title:
          "Inside the nose: the wall between the nostrils (nasal septum), from the left",
        clip: {
          parts: ["septal_cartilage", "ethmoid", "vomer"],
          margin: 12,
          clear: ["left"],
        },
        cut: { parts: cut, at: 0, plane: 3, edge: ["skin"] },
        parts: [
          of("septal_cartilage", "Cartilage of the nasal septum", "cartilage", [
            "cartilaginous part of nasal septum",
          ]),
          of("vomer", "Vomer (the nasal septum's lower bone)", "vomer", [
            "bony part of nasal septum",
          ]),
          ...skull,
        ],
        lacks,
      },
    },
    {
      name: "nose_walls",
      spec: {
        ...at,
        title:
          "Inside the nose, the septum taken away: the right side's turbinate and cartilages",
        clip: {
          parts: ["nasal_cartilages", "ethmoid", "inferior_turbinate"],
          margin: 12,
          clear: ["left"],
        },
        cut: { parts: cut, at: 0, plane: -3, edge: ["skin"] },
        parts: [
          of(
            "inferior_turbinate",
            "Lower turbinate (inferior nasal concha)",
            "turbinate",
            ["right inferior nasal concha"],
          ),
          of("nasal_cartilages", "Cartilages of the nostril", "cartilage", [
            "right lateral nasal cartilage",
            "right major alar cartilage",
          ]),
          ...skull,
        ],
        lacks,
      },
    },
  ];
}

/** A knee and an elbow that bend, from the outer side, with room to. */
function hinges(): Figure[] {
  const bone = (key: string, name: string) => ({
    key,
    name,
    system: "bone",
    concepts: [`{side} ${key}`],
  });
  const base = {
    view: "lateral",
    sides: true,
    width: 1000,
    systems: ["skeletal"],
  } as const;
  return [
    {
      name: "knee_hinge",
      spec: {
        ...base,
        title: "The knee as it bends, from the outer side",
        regions: ["lower limb"],
        motion: "knee_bend",
        clip: {
          parts: ["patella"],
          margin: 20,
          room: { top: 110, bottom: 97, back: 165 },
          inset: 7,
        },
        parts: [
          bone("femur", "Thigh bone (femur)"),
          bone("patella", "Kneecap (patella)"),
          bone("tibia", "Shin bone (tibia)"),
          bone("fibula", "Fibula"),
        ],
      },
    },
    {
      name: "elbow_hinge",
      spec: {
        ...base,
        title: "The elbow as it bends, from the outer side",
        regions: ["upper limb"],
        motion: "elbow_bend",
        clip: {
          parts: ["radius"],
          margin: 20,
          room: { top: 120, bottom: -120, front: 80, back: 15 },
        },
        parts: [
          bone("humerus", "Upper arm bone (humerus)"),
          bone("radius", "Radius (forearm bone, thumb side)"),
          bone("ulna", "Ulna (forearm bone, little-finger side)"),
        ],
        lacks: ["the joint's capsule, ligaments and cartilage"],
      },
    },
  ];
}

/**
 * How long the lower esophageal sphincter is, in millimeters: 2 to 4
 * centimeters, and 2.78 measured on MRI (LES_TEXTS). No mesh has it
 * apart from the gullet.
 */
const LES_LONG = 30;
const LES_TEXTS = [
  "https://www.mdpi.com/1424-8220/14/8/14700",
  "https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2023.1195067/full",
];

/** The gullet, and a mouthful to go down it. */
function gullet(of: Draw, body: Body): Figure[] {
  // The ring is the gullet's last few centimeters, where it meets the
  // stomach (LES_TEXTS).
  const sphincter = body.up("esophagus", 0) + LES_LONG;
  return [
    {
      name: "esophagus",
      spec: {
        title:
          "The esophagus (gullet), which carries food down from the throat, from the front",
        view: "front",
        width: 1000,
        regions: ["thorax", "abdomen"],
        systems: ["digestive"],
        motion: "gullet_swallow",
        clip: { parts: ["food", "esophagus", "diaphragm"], margin: 12 },
        // Its front half taken away, to show the gullet pass through it.
        cut: { parts: ["diaphragm"], at: 0.5, plane: 115 },
        carries: [
          {
            key: "food",
            name: "A mouthful of food",
            system: "food",
            sleeve: mouthful(body),
          },
        ],
        parts: [
          of("esophagus", "Esophagus (gullet)", "gut", ["esophagus"], {
            bare: true,
          }),
          of("stomach", "Stomach", "gut", ["stomach"]),
          of("diaphragm", "Diaphragm (the breathing muscle)", "muscle", [
            "diaphragm",
          ]),
          of(
            "skeleton",
            "Skeleton",
            "context",
            ["vertebral column", "rib cage"],
            { behind: true },
          ),
        ],
        lacks: [
          "the mouth and the throat, where a swallow begins (throat_inside draws them)",
          "the ring of muscle at the stomach's door (the lower esophageal sphincter) apart from the gullet",
          "the windpipe and the heart, which lie before the gullet",
        ],
      },
    },
    {
      name: "acid_reflux",
      spec: {
        title:
          "Acid reflux (GERD): the ring of muscle at the stomach's door, the lower esophageal sphincter, open when it should be shut, the stomach's acid up the esophagus, and what an antacid and a proton pump inhibitor do, from the front",
        view: "front",
        width: 1000,
        regions: ["thorax", "abdomen"],
        systems: ["digestive"],
        motion: "acid_reflux",
        clip: { parts: ["les", "stomach"], margin: 12, room: { top: 140 } },
        parts: [
          of("esophagus", "Esophagus (gullet)", "gut", ["esophagus"], {
            parted: { at: sphincter, keep: "above" },
          }),
          of(
            "les",
            "Lower esophageal sphincter (the ring of muscle at the stomach's door)",
            "muscle",
            ["esophagus"],
            {
              fma: ["FMA14915"],
              parted: { at: sphincter, keep: "below", after: LES_TEXTS },
            },
          ),
          of("stomach", "Stomach", "gut", ["stomach"]),
          of(
            "skeleton",
            "Skeleton",
            "context",
            ["vertebral column", "rib cage"],
            { behind: true },
          ),
        ],
        lacks: [
          "the linings of the stomach and the gullet, where the acid does its harm",
          "the diaphragm, whose gap the gullet passes through at the ring, and which hides it from the front",
          "a hiatal hernia, part of the stomach pushed up through the diaphragm",
          "the proton pumps themselves, in the stomach's parietal cells, too small to see here",
        ],
      },
    },
    {
      name: "stomach",
      spec: {
        title:
          "The stomach and the duodenum, the start of the small intestine, from the front",
        view: "front",
        width: 1000,
        regions: ["abdomen"],
        systems: ["digestive"],
        motion: "stomach_digest",
        clip: { parts: ["stomach", "duodenum"], margin: 12 },
        parts: [
          of("esophagus", "Esophagus (gullet)", "gut", ["esophagus"]),
          of("stomach", "Stomach", "gut", ["stomach"]),
          of("duodenum", "Duodenum (start of the small intestine)", "gut", [
            "duodenum",
          ]),
        ],
        lacks: [
          "the ring of muscle at the stomach's way out (the pyloric sphincter) apart from the stomach",
          "the stomach's inside, its folds and its layers of muscle",
          "the pancreas and the bile duct, which empty into the duodenum",
        ],
      },
    },
  ];
}

/**
 * The skull's bones. BodyParts3D's skull has the eyes in its orbits, and
 * a skull drawn faint behind a figure is no drawing of an eye, so its
 * orbits are left out.
 */
const SKULL_BONES = [
  "neurocranium",
  ...[
    "vomer",
    "sphenoid bone",
    "ethmoid",
    "mandible",
    "hyoid bone",
    "osseous skeleton of nose",
    "skeleton of mouth",
  ],
  ...[
    "temporal bone",
    "zygomatic bone",
    "lacrimal bone",
    "nasal bone",
    "maxilla",
    "palatine bone",
    "inferior nasal concha",
  ].flatMap((bone) => [`right ${bone}`, `left ${bone}`]),
];

/**
 * A clot's way from the leg to the lung: every vessel it is carried
 * through, one leg's, and the heart between them.
 */
function embolism(of: Draw): Figure[] {
  const vein = (key: string, name: string, terms: readonly string[]) =>
    of(key, name, "deoxygenated", terms);
  return [
    {
      name: "pulmonary_embolism",
      spec: {
        title:
          "Venous thromboembolism (VTE), a clot carried from the leg through the heart to the lung; deep vein thrombosis, the clot in the thigh's deep vein; a pulmonary embolism, where it lodges, from the front",
        view: "front",
        width: 800,
        regions: ["lower limb", "pelvis", "abdomen", "thorax"],
        systems: ["cardiovascular"],
        motion: "pulmonary_embolism",
        cites: [
          "medlineplus_enc_pulmonary_embolus",
          "nhlbi_2022_vte",
          "nhlbi_2022_pe",
          "nhlbi_2022_vte_treatment",
          "nhlbi_2025_heart",
          "nhs_pulmonary_embolism",
          "medlineplus_pulmonary_embolism",
        ],
        clip: {
          parts: [
            "popliteal_vein",
            "left_pulmonary_artery",
            "right_pulmonary_artery",
          ],
          margin: 40,
        },
        parts: [
          vein("popliteal_vein", "Popliteal vein, behind the knee", [
            "right popliteal vein",
          ]),
          vein("femoral_vein", "Femoral vein, the thigh's deep vein", [
            "right femoral vein",
          ]),
          vein("iliac_veins", "Iliac veins, through the pelvis", [
            "right external iliac vein",
            "right common iliac vein",
          ]),
          vein("inferior_vena_cava", "Great vein (inferior vena cava)", [
            "inferior vena cava",
          ]),
          vein("right_atrium", "Right atrium of the heart", [
            "wall of right atrium",
          ]),
          of("ventricles", "Ventricles of the heart", "muscle", [
            "wall of ventricle",
          ]),
          vein("pulmonary_trunk", "Pulmonary trunk", ["pulmonary trunk"]),
          vein(
            "right_pulmonary_artery",
            "Artery of the right lung, where the clot lodges and blocks the blood",
            ["right pulmonary artery"],
          ),
          vein("left_pulmonary_artery", "Artery of the left lung", [
            "left pulmonary artery",
          ]),
          of(
            "skeleton",
            "Skeleton",
            "context",
            [
              "right femur",
              "right tibia",
              "bony pelvis",
              "vertebral column",
              "rib cage",
            ],
            { behind: true },
          ),
        ],
        lacks: [
          "the lungs round their arteries, which the source has no mesh of",
          "the heart's chambers inside, so the clot goes straight through",
          "the other leg, and the veins of the calf",
          "what follows when the blood can't get through: low oxygen in the blood, and what that does to the lungs, the heart and other organs",
        ],
      },
    },
  ];
}

/** The thyroid gland, one person's from CT, where it lies in this body. */
const THYROID: PartSpec = {
  key: "thyroid_gland",
  name: "Thyroid gland",
  system: "gland",
  mesh: {
    file: "thyroid-totalsegmentator/s0974.ply",
    source: "thyroid_shapes",
    axes: ["z", "x", "-y"],
    scale: 54.6,
    at: [-0.7, -100.1, 1378.5],
  },
  fma: ["FMA9603"],
};

/** The spine's bones, from the skull down as far as the third of the loin. */
const VERTEBRAE = [
  "atlas",
  "axis",
  ...["third", "fourth", "fifth", "sixth", "seventh"].map(
    (n) => `${n} cervical vertebra`,
  ),
  ...[
    ...["first", "second", "third", "fourth", "fifth", "sixth"],
    ...["seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"],
  ].map((n) => `${n} thoracic vertebra`),
  ...["first", "second", "third"].map((n) => `${n} lumbar vertebra`),
];

/**
 * The spine down to a vertebra, whole, with the disks between: a figure
 * that needs no more of it ends at a bone, and is cut by no edge.
 */
const spineTo = (last: string): string[] => {
  const bones = VERTEBRAE.slice(0, VERTEBRAE.indexOf(last) + 1);
  return [
    ...bones,
    ...bones
      .slice(1, -1)
      .filter((bone) => bone !== DISKLESS)
      .map((bone) => `intervertebral disk of ${bone}`),
  ];
};

/** The one bone whose disk BodyParts3D's lists don't name, and its mesh. */
const DISKLESS = "twelfth thoracic vertebra";
const ITS_DISK = "FJ3211";

/** How many times their size the brain's two are drawn beside the rest. */
const LARGER = 3;

/**
 * What the pituitary's stalk is laid by: how long it is and how wide at
 * each end, on scans of 29 people, and what it joins.
 */
const STALK_AFTER = [
  "https://doi.org/10.3174/ajnr.A1836",
  "https://www.merckmanuals.com/home/hormonal-and-metabolic-disorders/pituitary-gland-disorders/overview-of-the-pituitary-gland",
];

/**
 * The glands the brain calls on through the pituitary, and the hormones
 * that pass between them in the blood: the adrenals under stress, and the
 * thyroid (notebooks/anatomy.md, "Hormones the brain calls for").
 *
 * The hypothalamus and the pituitary are LARGER times their size, and set
 * as far apart as the stalk between them is long, at that size: 5.9 mm,
 * and 3.3 mm wide narrowing to 2.2.
 */
function hormones(of: Draw): Figure[] {
  const about = (z: number) => ({
    enlarged: { by: LARGER, about: [-0.6, -101, z] as const },
  });
  const brain: PartSpec[] = [
    {
      key: "pituitary_stalk",
      name: "Pituitary stalk, drawn three times its size",
      system: "nerve",
      ...about(1515),
      course: {
        after: STALK_AFTER,
        runs: [
          {
            through: [
              { is: "in the foot of the hypothalamus", at: [-0.6, -101, 1530] },
              { is: "halfway between the two", at: [-0.6, -101, 1515] },
              {
                is: "in the top of the pituitary gland",
                at: [-0.6, -101, 1500],
              },
            ],
            width: 3.3 * LARGER,
            end: 2.2 * LARGER,
          },
        ],
      },
      fma: ["FMA74635"],
    },
    of(
      "hypothalamus",
      "Hypothalamus, drawn three times its size",
      "gland",
      ["hypothalamus"],
      about(1537),
    ),
    of(
      "pituitary_gland",
      "Pituitary gland, drawn three times its size",
      "gland",
      ["pituitary gland"],
      {
        ...about(1541.25),
        // Its mesh runs up into a spike, for which the stalk is laid.
        parted: { at: 1530.6, keep: "below" },
      },
    ),
  ];
  const lacks = [
    "the blood vessels the hormones travel in: they are drawn going straight, where in life the blood takes them through the heart",
    "the brain round the hypothalamus, taken away",
  ];
  // The skeleton, the kidneys and the windpipe only show where these lie.
  const theirs = brain.map((p) => p.key);
  const bones = of(
    "skeleton",
    "Skeleton",
    "context",
    [...SKULL_BONES, ...spineTo("third lumbar vertebra"), "rib cage"],
    { behind: true },
  );
  return [
    {
      name: "stress_hormones",
      spec: {
        title:
          "Stress hormones, the HPA axis: how the brain, through the pituitary gland, calls for cortisol from the adrenal glands on the kidneys, by CRH and ACTH, and how cortisol holds back its own release, from the front",
        view: "front",
        width: 800,
        regions: ["head", "neck", "thorax", "abdomen"],
        systems: ["endocrine"],
        motion: "stress_hormones",
        subject: [...theirs, "adrenal_glands"],
        cites: [
          "herman_2016",
          "niddk_adrenal",
          "merck_pituitary",
          "satogami_2010",
        ],
        clip: { margin: 10 },
        parts: [
          ...brain,
          of("adrenal_glands", "Adrenal glands", "gland", ["adrenal gland"]),
          of("kidneys", "Kidneys", "context", ["kidney"]),
          {
            ...bones,
            elements: [...(bones.elements as readonly string[]), ITS_DISK],
          },
        ],
        lacks: [
          ...lacks,
          "the adrenal glands' two layers: cortisol is made in the outer, the cortex, and adrenaline in the inner, the medulla, at a nerve's call",
        ],
      },
    },
    {
      name: "thyroid_hormones",
      spec: {
        title:
          "Thyroid hormones: how the brain, through the pituitary gland, calls for T4 from the thyroid gland, by TRH and TSH, how T4 holds back their release, and an underactive thyroid, from the front",
        view: "front",
        width: 800,
        regions: ["head", "neck"],
        systems: ["endocrine"],
        motion: "thyroid_hormones",
        subject: [...theirs, "thyroid_gland"],
        cites: [
          "ortiga_carvalho_2016",
          "niddk_thyroid_tests",
          "niddk_hypothyroidism",
          "merck_pituitary",
          "satogami_2010",
        ],
        clip: { margin: 10 },
        parts: [
          ...brain,
          THYROID,
          of("trachea", "Windpipe (trachea)", "context", ["trachea"], {
            behind: true,
          }),
          of(
            "skeleton",
            "Skeleton",
            "context",
            [...SKULL_BONES, ...spineTo("fourth thoracic vertebra")],
            { behind: true },
          ),
        ],
        lacks: [
          ...lacks,
          "most of the body's T3, made from T4 in its other organs",
        ],
      },
    },
  ];
}

/**
 * The thyroid gland on the windpipe, below the larynx. BodyParts3D has no
 * mesh of it: its shape is one person's, from CT, set into this body
 * where the gland lies (notebooks/anatomy.md, "The thyroid gland").
 */
function thyroid(of: Draw): Figure[] {
  return [
    {
      name: "thyroid_gland",
      spec: {
        title:
          "The thyroid gland, on the windpipe below the voice box, from the front",
        view: "front",
        regions: ["neck"],
        systems: ["endocrine"],
        subject: ["thyroid_gland"],
        clip: {
          parts: ["thyroid_gland", "thyroid_cartilage", "hyoid_bone"],
          margin: 8,
          room: { bottom: 16 },
        },
        parts: [
          THYROID,
          of(
            "thyroid_cartilage",
            "Thyroid cartilage (the Adam's apple)",
            "cartilage",
            ["thyroid cartilage"],
          ),
          of("cricoid_cartilage", "Cricoid cartilage", "cartilage", [
            "cricoid cartilage",
          ]),
          of("trachea", "Windpipe (trachea)", "airway", ["trachea"]),
          of("hyoid_bone", "Hyoid bone", "bone", ["hyoid bone"]),
        ],
        lacks: [
          "the parathyroid glands behind it",
          "its arteries and veins",
          "the muscles in front of it",
        ],
      },
    },
  ];
}

/** The thymus, on the heart. */
function thymus(of: Draw): Figure[] {
  return [
    {
      name: "thymus",
      spec: {
        title: "The thymus, behind the breastbone and over the heart",
        view: "front",
        width: 1000,
        regions: ["thorax"],
        systems: ["lymphatic"],
        clip: { parts: ["thymus", "heart"], margin: 15 },
        parts: [
          of("thymus", "Thymus", "gland", ["thymus"]),
          of("heart", "Heart", "muscle", [
            "wall of ventricle",
            "wall of left atrium",
            "wall of right atrium",
          ]),
          of("aorta", "Aorta", "oxygenated", [
            "ascending aorta",
            "arch of aorta",
          ]),
          of("superior_vena_cava", "Superior vena cava", "vein", [
            "superior vena cava",
          ]),
          of("trachea", "Windpipe (trachea)", "airway", ["trachea"]),
        ],
        lacks: ["the breastbone in front of it, taken away", "the lymph nodes"],
      },
    },
  ];
}

/** The teeth by kind. */
function teeth(of: Draw): Figure[] {
  const kinds = (which: "lower " | "upper " | "") => [
    of("incisors", "Incisors (cut)", "incisor", [
      `${which}secondary incisor tooth`,
    ]),
    of("canines", "Canines (tear)", "canine", [
      `${which}secondary canine tooth`,
    ]),
    of(
      "premolars",
      "Premolars (crush)",
      "premolar",
      which === ""
        ? ["premolar tooth"]
        : [
            `${which}first secondary premolar tooth`,
            `${which}second secondary premolar tooth`,
          ],
    ),
    of("molars", "Molars (grind)", "molar", [`${which}secondary molar tooth`]),
  ];
  const mandible = of("mandible", "Lower jaw (mandible)", "bone", ["mandible"]);
  const maxilla = of("maxilla", "Upper jaw (maxilla)", "bone", ["maxilla"]);
  const at = { width: 1000, regions: ["head"], systems: ["digestive"] };
  const lacks = [
    "the wisdom teeth, which would be the last molars",
    "the teeth's roots, pulp and nerves, as each is one solid",
  ];
  return [
    {
      name: "teeth",
      spec: {
        ...at,
        title: "The teeth by kind, from the right side",
        view: "right",
        clip: { parts: ["incisors", "molars"], margin: 14 },
        parts: [...kinds(""), mandible, maxilla],
        lacks,
      },
    },
    {
      name: "teeth_lower",
      spec: {
        ...at,
        title: "The lower teeth by kind, from above",
        view: "top",
        clip: { parts: ["mandible"], margin: 5 },
        parts: [...kinds("lower "), mandible],
        lacks,
      },
    },
    {
      name: "teeth_upper",
      spec: {
        ...at,
        title: "The upper teeth by kind, from below",
        view: "bottom",
        clip: { parts: ["maxilla"], margin: 5 },
        parts: [
          ...kinds("upper "),
          maxilla,
          of(
            "palatine_bones",
            "Palatine bones (the back of the mouth's roof)",
            "bone",
            ["palatine bone"],
          ),
        ],
        lacks,
      },
    },
  ];
}

/** The brain's areas by what they do, and its nuclei of movement. */
function brain(of: Draw): Figure[] {
  return [
    {
      name: "brain_areas",
      spec: {
        title:
          "The brain's areas for movement, touch, sight, hearing and speech, from the left",
        view: "left",
        width: 1200,
        regions: ["head"],
        systems: ["nervous"],
        clip: {
          parts: ["frontal_association_area", "visual_cortex", "cerebellum"],
          margin: 8,
        },
        parts: [
          of(
            "motor_cortex",
            "Motor cortex (movement; precentral gyrus)",
            "movement",
            ["left precentral gyrus"],
          ),
          of(
            "sensory_cortex",
            "Sensory cortex (touch; postcentral gyrus)",
            "touch",
            ["left postcentral gyrus"],
          ),
          of(
            "brocas_area",
            "Speaking (Broca's area, in the inferior frontal gyrus)",
            "speech",
            ["left inferior frontal gyrus"],
          ),
          of(
            "wernickes_area",
            "Understanding speech (Wernicke's area, in the back of the superior temporal gyrus)",
            "language",
            ["posterior part of left superior temporal gyrus"],
          ),
          of("auditory_area", "Hearing (superior temporal gyrus)", "hearing", [
            "anterior part of left superior temporal gyrus",
          ]),
          of("visual_cortex", "Sight (occipital lobe)", "sight", [
            "left occipital lobe",
          ]),
          of(
            "frontal_association_area",
            "Planning and judgment (the front of the frontal lobe)",
            "frontal",
            ["left superior frontal gyrus", "left middle frontal gyrus"],
          ),
          of(
            "parietal_association_area",
            "Space and attention (the back of the parietal lobe)",
            "parietal",
            [
              "left superior parietal lobule",
              "left supramarginal gyrus",
              "left angular gyrus",
            ],
          ),
          of(
            "temporal_association_area",
            "Faces and names of things (the lower temporal lobe)",
            "temporal",
            ["left middle temporal gyrus", "left inferior temporal gyrus"],
          ),
          of("cerebellum", "Cerebellum (balance and timing)", "cerebellum", [
            "cerebellum",
          ]),
        ],
        lacks: [
          "the primary auditory cortex, folded inside the groove above the temporal lobe",
        ],
      },
    },
    {
      name: "basal_ganglia",
      spec: {
        title:
          "The basal ganglia and the midbrain's substantia nigra, which steady movement, from the front",
        view: "front",
        width: 1200,
        regions: ["head"],
        systems: ["nervous"],
        glb: BRAIN,
        clip: {
          parts: ["caudate_nucleus", "putamen", "substantia_nigra"],
          margin: 6,
        },
        parts: [
          node(
            "substantia_nigra",
            "Substantia nigra (makes dopamine)",
            "substantia_nigra",
            pair("substantia_nigra"),
            "FMA67947",
          ),
          node(
            "red_nucleus",
            "Red nucleus",
            "red_nucleus",
            pair("red_nucleus"),
            "FMA62407",
          ),
          node(
            "subthalamic_nucleus",
            "Subthalamic nucleus",
            "subthalamic",
            pair("subthalamic_nucleus"),
            "FMA62035",
          ),
          node(
            "caudate_nucleus",
            "Caudate nucleus",
            "caudate",
            pair("head_of_caudate", "body_of_caudate", "tail_of_caudate"),
            "FMA61833",
          ),
          node("putamen", "Putamen", "putamen", pair("putamen"), "FMA61834"),
          node(
            "globus_pallidus",
            "Globus pallidus",
            "pallidus",
            pair(
              "external_segment_of_globus_pallidus",
              "internal_segment_of_globus_pallidus",
            ),
            "FMA61835",
          ),
          node(
            "thalamus",
            "Thalamus",
            "thalamus",
            pair("thalamus"),
            "FMA62007",
          ),
        ],
        lacks: ["the brain round them, taken away"],
      },
    },
  ];
}

/**
 * A disk of the lower back, the one under L3, cut across. The Atlas's
 * nuclei are named one vertebra below the disks they lie in: the nucleus
 * of "the fourth lumbar" lies inside the disk of the third, where its
 * mesh is (z 221 to 235 mm, the disk's 221 to 237), and the disk of the
 * fourth has none. The nucleus is listed first, as the disk's solid
 * holds it too, and both cut faces lie in the one plane.
 */
function disk(): Figure[] {
  return [
    {
      name: "disk_inside",
      spec: {
        title:
          "Inside a disk of the spine: the soft center and the tough ring, L3's, cut across, from above",
        view: "top",
        width: 1000,
        regions: ["back"],
        systems: ["skeletal"],
        glb: DISKS,
        clip: { parts: ["annulus_fibrosus"], margin: 4 },
        cut: { parts: ["annulus_fibrosus", "nucleus_pulposus"], at: 0.5 },
        parts: [
          node(
            "nucleus_pulposus",
            "Soft center (nucleus pulposus)",
            "disk_center",
            [
              "VH_M_nucleus_pulposus_of_intervertebral_disk_of_fourth_lumbar_vertebra",
            ],
            "FMA16065",
          ),
          node(
            "annulus_fibrosus",
            "The disk's tough outer ring (annulus fibrosus)",
            "cartilage",
            ["VH_M_intervertebral_disk_of_third_lumbar_vertebra"],
            "FMA16071",
          ),
        ],
        lacks: [
          "the nerve roots beside it, which a herniated disk presses on (disk_nerves draws them)",
          "the vertebra and the spinal canal behind it",
        ],
      },
    },
  ];
}

/**
 * The tailbone, which BodyParts3D's sacrum ends in and has no mesh of its
 * own for: the Atlas's, close from behind, and in its place from the side,
 * the near hip bone taken away.
 */
function tailbone(): Figure[] {
  const hip = (bone: string) => [`VH_F_${bone}_compact_bone_L`];
  const own = [
    node("coccyx", "Tailbone (coccyx)", "bone", ["VH_F_coccyx"], "FMA20229"),
    node("sacrum", "Sacrum", "bone", ["VH_F_sacrum"], "FMA16202"),
    {
      key: "joint",
      name: "Joint of the sacrum and the tailbone",
      system: "cartilage",
      meet: { parts: ["sacrum", "coccyx"], within: 4 },
      fma: ["FMA16210"],
    },
  ];
  const lacks = [
    "the ligaments across the joint of the sacrum and the tailbone",
    "the muscles that fasten to the tailbone (pelvic_floor_muscles_top draws them)",
  ];
  const filed = { regions: ["pelvis", "back"], systems: ["skeletal"] };
  return [
    {
      name: "tailbone",
      spec: {
        title: "The tailbone (coccyx), the end of the spine, from behind",
        view: "back",
        width: 1000,
        glb: PELVIS,
        clip: { parts: ["sacrum", "coccyx"], margin: 8 },
        parts: own,
        lacks: ["the hip bones beside the sacrum, taken away", ...lacks],
        ...filed,
      },
    },
    {
      name: "tailbone_side",
      spec: {
        title:
          "The tailbone (coccyx) in the pelvis, curving forward between the sit bones, from the right, the near hip bone taken away",
        view: "right",
        width: 1000,
        glb: PELVIS,
        parts: [
          ...own,
          node(
            "ilium",
            "Ilium (the hip bone's wing)",
            "bone",
            hip("ilium"),
            "FMA16591",
          ),
          node(
            "ischium",
            "Sit bone (ischium)",
            "bone",
            hip("ischium"),
            "FMA16594",
          ),
          node("pubis", "Pubic bone (pubis)", "bone", hip("pubis"), "FMA16597"),
        ],
        lacks,
        ...filed,
      },
    },
  ];
}

async function figuresOf(ctx: Context): Promise<Figure[]> {
  const nerve = await nervesOf(ctx);
  const of: Draw = (key, name, system, terms, more) =>
    partOf(key, name, system, structuresUnder(ctx, terms), more);
  return [
    ...layers(of, nerve),
    ...wrist(of, nerve),
    ...heart(of),
    ...placenta(),
    ...nose(of),
    ...gullet(of, new Body(ctx, "right")),
    ...hinges(),
    ...armPair(of),
    ...thymus(of),
    ...thyroid(of),
    ...hormones(of),
    ...embolism(of),
    ...teeth(of),
    ...brain(of),
    ...disk(),
    ...tailbone(),
  ];
}

/** What the figures draw of their own, and the census counts. */
function census(ctx: Context): Structure[] {
  return [
    ...structuresUnder(ctx, ROOTS),
    ...MODELS.flatMap((m) => modelStructures(ctx.data, m)),
  ];
}

export const SYSTEM: System = {
  name: "asked",
  title: "What people ask for across the systems",
  regions: [],
  systems: [],
  census,
  figures: (ctx) => figuresOf(ctx),
  leftOut: [
    [
      /^left |of left |\(left\)$/,
      "its right is drawn, as the limbs and the neck are drawn from the right",
    ],
    [
      /^(aortic|pulmonary) valve$/,
      "the four-chamber cut passes the Atlas's by; heart_valves draws BodyParts3D's",
    ],
  ],
  terms: {
    FMA16210: "Sacrococcygeal joint",
    FMA7096: "Right atrium",
    FMA7097: "Left atrium",
    FMA7098: "Right ventricle",
    FMA7101: "Left ventricle",
    FMA7133: "Interventricular septum",
    FMA7234: "Tricuspid valve",
    FMA7235: "Mitral valve",
    FMA7236: "Aortic valve",
    FMA7246: "Pulmonary valve",
    FMA12154: "Papillary muscle",
    FMA16065:
      "Nucleus pulposus of intervertebral disk of third lumbar vertebra",
    FMA16071: "Anulus fibrosus of intervertebral disk of third lumbar vertebra",
    FMA18820: "Umbilical artery",
    FMA61833: "Caudate nucleus",
    FMA61834: "Putamen",
    FMA61835: "Globus pallidus",
    FMA62007: "Thalamus",
    FMA62035: "Subthalamic nucleus",
    FMA62407: "Red nucleus",
    FMA67947: "Substantia nigra",
    FMA70317: "Umbilical vein",
    FMA80223: "Amnion",
    FMA85541: "Umbilical cord",
    FMA323120: "Chorionic plate",
    FMA0327443: "Placental vessel",
  },
  unnamed: {
    basal_plate: "FMA has no basal plate of the placenta",
  },
};
