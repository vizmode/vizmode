/**
 * The body's nerves beyond the eye's (scripts/body.ts), which no source
 * has: laid by landmark (scripts/course.ts), not modeled from a body.
 *
 * Each course is a line through points found on BodyParts3D's own
 * meshes, as two anatomy texts describe it: out of a foramen, between
 * two muscles, beside an artery. The courses are in courses-leg.ts,
 * courses-arm.ts and courses-trunk.ts, each with the pages it was taken
 * from; landmarks.ts finds the points. What a landmark says the nerve
 * lies behind, or beside, is measured as it is laid, and no course may
 * run through a bone: `wrongIn` says where one does, and the figures
 * are not made until none does (notebooks/anatomy.md).
 *
 * A nerve's figure leaves out what would cover it in a body, as a
 * textbook's plate does, and says what in `lacks`.
 */

import type { FigureSpec, PartSpec } from "../anatomy.ts";
import type { Side } from "../bodyparts3d.ts";
import { fmaByLabel } from "../bodyparts3d.ts";
import type { Course } from "../course.ts";
import { joined } from "../course.ts";
import type { Context, Figure, System } from "./common.ts";
import { partOf, structuresUnder } from "./common.ts";
import * as Arm from "./courses-arm.ts";
import * as Leg from "./courses-leg.ts";
import * as Trunk from "./courses-trunk.ts";
import { Body, bones, wrongIn } from "./landmarks.ts";

/** What lays each course, by the key of the part it is; right-sided limbs. */
type Laying = Record<string, Course>;

function limbs(body: Body): Laying {
  const sciatic = Leg.sciatic(body);
  const common = Leg.commonFibular(body, sciatic);
  const femoral = Leg.femoral(body);
  const cords = Arm.plexus(body);
  const radial = Arm.radial(body, cords);
  const ends = Arm.radialEnds(body, radial);
  return {
    sciatic_nerve: sciatic,
    ...Leg.sciaticRoots(body, sciatic),
    tibial_nerve: Leg.tibial(body, sciatic),
    common_fibular_nerve: common,
    deep_fibular_nerve: Leg.deepFibular(body, common),
    superficial_fibular_nerve: Leg.superficialFibular(body, common),
    femoral_nerve: femoral,
    saphenous_nerve: Leg.saphenous(body, femoral),
    ...cords,
    median_nerve: Arm.median(body, cords),
    ulnar_nerve: Arm.ulnar(body, cords),
    radial_nerve: radial,
    superficial_radial_nerve: ends.superficial,
    deep_radial_nerve: ends.deep,
    axillary_nerve: Arm.axillary(body, cords),
    musculocutaneous_nerve: Arm.musculocutaneous(body, cords),
  };
}

/** One side's nerves of the spine and the trunk, by their keys' ends. */
function trunkSide(body: Body): Laying {
  return {
    ...Object.fromEntries(
      ([1, 2, 3, 4, 5, 6] as const).map((n) => [
        n === 6 ? "s1_root" : `l${n}_root`,
        Trunk.lumbarRoot(body, n),
      ]),
    ),
    vagus_nerve: Trunk.vagus(body),
    phrenic_nerve: Trunk.phrenic(body),
  };
}

/** Every course laid, each key's, and what is wrong with any. */
export function layAll(ctx: Context): {
  readonly limb: Laying;
  readonly trunk: Laying;
  readonly wrong: readonly string[];
} {
  const body = { right: new Body(ctx, "right"), left: new Body(ctx, "left") };
  const limb = limbs(body.right);
  const sides = (["right", "left"] as const).map(
    (side) =>
      [
        side,
        Object.fromEntries(
          Object.entries(trunkSide(body[side])).map(([k, c]) => [
            `${side}_${k}`,
            c,
          ]),
        ),
      ] as const,
  );
  const middle = {
    spinal_cord_end: Trunk.cordEnd(body.right),
    last_sacral_roots: Trunk.lastRoots(body.right),
  };
  const bone = bones(ctx);
  const wrong = (laying: Laying, side: Side) => {
    const runs = joined(Object.values(laying));
    return Object.keys(laying).flatMap((key, i) =>
      runs[i]!.flatMap((r) => wrongIn(body[side], key, r, bone)),
    );
  };
  return {
    limb,
    trunk: { ...sides[0]![1], ...sides[1]![1], ...middle },
    wrong: [
      ...wrong(limb, "right"),
      ...sides.flatMap(([side, laying]) => wrong(laying, side)),
      ...wrong(middle, "right"),
    ],
  };
}

/** What a patient calls each nerve, and its concept's label in FMA. */
const NAMES: Readonly<Record<string, readonly [string, string?]>> = {
  sciatic_nerve: ["Sciatic nerve", "Right sciatic nerve"],
  tibial_nerve: ["Tibial nerve", "Right tibial nerve"],
  common_fibular_nerve: [
    "Common fibular (peroneal) nerve",
    "Right common fibular nerve",
  ],
  deep_fibular_nerve: [
    "Deep fibular (peroneal) nerve",
    "Right deep fibular nerve",
  ],
  superficial_fibular_nerve: [
    "Superficial fibular (peroneal) nerve",
    "Right superficial fibular nerve",
  ],
  femoral_nerve: ["Femoral nerve", "Right femoral nerve"],
  saphenous_nerve: ["Saphenous nerve", "Right saphenous nerve"],
  median_nerve: ["Median nerve", "Right median nerve"],
  ulnar_nerve: ["Ulnar nerve", "Right ulnar nerve"],
  radial_nerve: ["Radial nerve", "Right radial nerve"],
  superficial_radial_nerve: [
    "Superficial branch of the radial nerve",
    "Superficial branch of right radial nerve",
  ],
  deep_radial_nerve: [
    "Deep branch of the radial nerve (posterior interosseous)",
    "Right posterior interosseous nerve",
  ],
  axillary_nerve: ["Axillary nerve", "Right axillary nerve"],
  musculocutaneous_nerve: [
    "Musculocutaneous nerve",
    "Right musculocutaneous nerve",
  ],
  brachial_plexus: ["Brachial plexus", "Right brachial nerve plexus"],
  c5_root: ["C5 root"],
  c6_root: ["C6 root"],
  c7_root: ["C7 root"],
  c8_root: ["C8 root"],
  t1_root: ["T1 root"],
  upper_trunk: ["Upper trunk", "Superior trunk of right brachial nerve plexus"],
  middle_trunk: ["Middle trunk", "Middle trunk of right brachial nerve plexus"],
  lower_trunk: ["Lower trunk", "Inferior trunk of right brachial nerve plexus"],
  lateral_cord: ["Lateral cord", "Lateral cord of right brachial nerve plexus"],
  posterior_cord: [
    "Posterior cord",
    "Posterior cord of right brachial nerve plexus",
  ],
  medial_cord: ["Medial cord", "Medial cord of right brachial nerve plexus"],
  l4_root: ["L4 root"],
  l5_root: ["L5 root"],
  s1_root: ["S1 root"],
  s2_root: ["S2 root"],
  s3_root: ["S3 root"],
  spinal_cord_end: [
    "End of the spinal cord (conus medullaris)",
    "Conus medullaris",
  ],
  last_sacral_roots: ["Last sacral roots (S2 down)", "Cauda equina"],
  right_vagus_nerve: ["Right vagus nerve", "Right vagus nerve"],
  left_vagus_nerve: ["Left vagus nerve", "Left vagus nerve"],
  right_phrenic_nerve: ["Right phrenic nerve", "Right phrenic nerve"],
  left_phrenic_nerve: ["Left phrenic nerve", "Left phrenic nerve"],
};

/** The spinal nerve a root is of: "right_l5_root" is the right fifth lumbar's. */
function rootOf(key: string): { name: string; label: string } | undefined {
  const m = /^(?:(right|left)_)?([clst])(\d)_root$/.exec(key);
  if (m === null) {
    return undefined;
  }
  const [, side, letter, n] = m;
  const nth =
    ["first", "second", "third", "fourth", "fifth", "sixth"][Number(n) - 1] ??
    ["seventh", "eighth"][Number(n) - 7];
  const region = { c: "cervical", t: "thoracic", l: "lumbar", s: "sacral" }[
    letter!
  ];
  const level = `${letter!.toUpperCase()}${n}`;
  return {
    name:
      side === undefined
        ? `${level} nerve root`
        : `${side === "right" ? "Right" : "Left"} ${level} nerve root`,
    label: `${side === "left" ? "Left" : "Right"} ${nth} ${region} nerve`,
  };
}

type Draw = (
  key: string,
  name: string,
  system: string,
  terms: readonly string[],
) => PartSpec;

const regions = (...r: string[]) => r;

const PLEXUS = [
  "c5_root",
  "c6_root",
  "c7_root",
  "c8_root",
  "t1_root",
  "upper_trunk",
  "middle_trunk",
  "lower_trunk",
  "lateral_cord",
  "posterior_cord",
  "medial_cord",
];

/** A nerve as a part, by its key. */
export type Nerve = (key: string) => PartSpec;

const laid = new WeakMap<Context, Promise<Nerve>>();

/**
 * The nerves as parts, laid once for a run: what these figures draw, and
 * what another system's draws among its own parts.
 */
export function nervesOf(ctx: Context): Promise<Nerve> {
  let made = laid.get(ctx);
  if (made === undefined) {
    made = layParts(ctx);
    laid.set(ctx, made);
  }
  return made;
}

async function layParts(ctx: Context): Promise<Nerve> {
  const { limb, trunk, wrong } = layAll(ctx);
  if (wrong.length > 0) {
    throw new Error(`a nerve is laid wrong:\n  ${wrong.join("\n  ")}`);
  }
  const all: Laying = {
    ...limb,
    ...trunk,
    brachial_plexus: {
      after: limb["upper_trunk"]!.after,
      runs: PLEXUS.flatMap((k) => limb[k]!.runs),
    },
  };
  const labelOf = (key: string) => rootOf(key)?.label ?? NAMES[key]?.[1];
  const ids = await fmaByLabel(
    ctx.data,
    Object.keys(all).flatMap((k) => labelOf(k) ?? []),
  );
  return (key) => {
    const course = all[key];
    if (course === undefined) {
      throw new Error(`no nerve is laid as ${key}`);
    }
    const id = ids.get(labelOf(key) ?? "") ?? undefined;
    return {
      key,
      name: rootOf(key)?.name ?? NAMES[key]![0],
      system: "nerve",
      ...(id === undefined ? {} : { fma: [id] }),
      course,
    };
  };
}

async function figuresOf(ctx: Context): Promise<Figure[]> {
  const nerve = await nervesOf(ctx);
  const of: Draw = (key, name, system, terms) =>
    partOf(key, name, system, structuresUnder(ctx, terms));
  const hip = of("hip_bone", "Hip bone", "bone", ["right hip bone"]);
  const sacrum = of("sacrum", "Sacrum", "bone", ["sacrum"]);
  const femur = of("femur", "Thigh bone (femur)", "bone", ["right femur"]);
  const tibia = of("tibia", "Shin bone (tibia)", "bone", ["right tibia"]);
  const fibula = of("fibula", "Fibula", "bone", ["right fibula"]);
  const foot = of("foot_bones", "Foot bones", "bone", [
    "right talus",
    "right calcaneus",
    "navicular bone of right foot",
    "right cuboid bone",
    "right medial cuneiform bone",
    "right intermediate cuneiform bone",
    "right lateral cuneiform bone",
    ...["first", "second", "third", "fourth", "fifth"].map(
      (n) => `right ${n} metatarsal bone`,
    ),
  ]);
  const deep = [
    of("piriformis", "Piriformis", "muscle", ["right piriformis"]),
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
  ];
  const lumbar = [1, 2, 3, 4, 5].map((n) =>
    of(
      `l${n}`,
      `${["First", "Second", "Third", "Fourth", "Fifth"][n - 1]} lumbar vertebra (L${n})`,
      "bone",
      [
        `${["first", "second", "third", "fourth", "fifth"][n - 1]} lumbar vertebra`,
      ],
    ),
  );
  const disks = [1, 2, 3, 4, 5].map((n) =>
    of(
      `disk_l${n}_${n === 5 ? "s1" : `l${n + 1}`}`,
      `Disk between L${n} and ${n === 5 ? "S1" : `L${n + 1}`}`,
      "cartilage",
      [
        `intervertebral disk of ${["first", "second", "third", "fourth", "fifth"][n - 1]} lumbar vertebra`,
      ],
    ),
  );
  const arm = [
    of("humerus", "Humerus (upper arm bone)", "bone", ["right humerus"]),
    of("ulna", "Ulna (forearm bone, little-finger side)", "bone", [
      "right ulna",
    ]),
    of("radius", "Radius (forearm bone, thumb side)", "bone", ["right radius"]),
  ];
  const scapula = of("scapula", "Shoulder blade (scapula)", "bone", [
    "right scapula",
  ]);
  const hand = of("hand_bones", "Wrist and hand bones", "bone", [
    ...[
      "scaphoid",
      "lunate",
      "triquetral",
      "pisiform",
      "trapezium",
      "trapezoid",
      "capitate",
      "hamate",
    ].map((b) => `right ${b}`),
    ...["first", "second", "third", "fourth", "fifth"].map(
      (n) => `right ${n} metacarpal bone`,
    ),
    ...[
      "thumb",
      "index finger",
      "middle finger",
      "ring finger",
      "little finger",
    ].flatMap((f) =>
      (f === "thumb"
        ? ["proximal", "distal"]
        : ["proximal", "middle", "distal"]
      ).map((p) => `${p} phalanx of right ${f}`),
    ),
  ]);
  const armNerves = [
    "brachial_plexus",
    "median_nerve",
    "ulnar_nerve",
    "radial_nerve",
    "superficial_radial_nerve",
    "deep_radial_nerve",
    "axillary_nerve",
    "musculocutaneous_nerve",
  ];
  const rootKeys = (["right", "left"] as const).flatMap((s) =>
    ["l1", "l2", "l3", "l4", "l5", "s1"].map((r) => `${s}_${r}_root`),
  );
  const leg = { regions: regions("lower limb"), systems: ["nervous"] };
  const armPlace = { regions: regions("upper limb"), systems: ["nervous"] };
  const specs: Record<string, FigureSpec> = {
    sciatic_nerve: {
      title:
        "The right sciatic nerve, from under the piriformis to its division behind the knee, from behind",
      view: "back",
      height: 1800,
      regions: regions("pelvis", "lower limb"),
      systems: ["nervous", "muscular"],
      clip: {
        parts: ["sacrum", "hip_bone", "common_fibular_nerve"],
        margin: 14,
        clear: ["left", "right"],
      },
      parts: [
        ...["sciatic_nerve", "tibial_nerve", "common_fibular_nerve"].map((k) =>
          nerve(k),
        ),
        ...deep,
        of("adductor_magnus", "Adductor magnus (inner thigh)", "muscle", [
          "right adductor magnus",
        ]),
        hip,
        sacrum,
        femur,
        tibia,
        fibula,
      ],
      lacks: [
        "the gluteus maximus and the hamstrings, taken away to show the nerve under them",
        "the nerve's branches to the muscles",
      ],
    },
    sciatic_roots: {
      title:
        "The roots of the right sciatic nerve (L4 to S3), meeting on the piriformis inside the pelvis, from the front",
      view: "front",
      width: 1000,
      regions: regions("pelvis"),
      systems: ["nervous"],
      clip: { parts: ["sacrum", "hip_bone"], margin: 10, clear: ["left"] },
      parts: [
        ...[
          "l4_root",
          "l5_root",
          "s1_root",
          "s2_root",
          "s3_root",
          "sciatic_nerve",
        ].map((k) => nerve(k)),
        deep[0]!,
        lumbar[3]!,
        lumbar[4]!,
        disks[3]!,
        disks[4]!,
        sacrum,
        hip,
      ],
      lacks: [
        "the other nerves of the sacral plexus (the gluteal and the pudendal)",
        "the pelvis's organs and vessels",
      ],
    },
    leg_nerves: {
      title:
        "The nerves of the right leg from the front: femoral, saphenous and fibular",
      view: "front",
      height: 2000,
      ...leg,
      parts: [
        ...[
          "femoral_nerve",
          "saphenous_nerve",
          "common_fibular_nerve",
          "deep_fibular_nerve",
          "superficial_fibular_nerve",
        ].map((k) => nerve(k)),
        hip,
        femur,
        of("patella", "Kneecap (patella)", "bone", ["right patella"]),
        tibia,
        fibula,
        foot,
      ],
      lacks: [
        "the obturator nerve",
        "the nerves' branches in the foot",
        "the muscles, taken away",
      ],
    },
    leg_nerves_back: {
      title:
        "The nerves of the right leg from behind: sciatic, tibial and common fibular",
      view: "back",
      height: 2000,
      ...leg,
      parts: [
        ...["sciatic_nerve", "tibial_nerve", "common_fibular_nerve"].map((k) =>
          nerve(k),
        ),
        hip,
        sacrum,
        femur,
        tibia,
        fibula,
        foot,
      ],
      lacks: [
        "the sural nerve",
        "the nerves of the sole of the foot",
        "the muscles, taken away",
      ],
    },
    lumbar_nerve_roots: {
      title:
        "The end of the spinal cord and the lumbar nerve roots, each leaving beside its disk, from behind with the arches cut away",
      view: "back",
      height: 1800,
      regions: regions("back", "abdomen"),
      systems: ["nervous", "skeletal"],
      clip: {
        parts: ["l1", "l5", "spinal_cord_end"],
        margin: 6,
        clear: ["left", "right"],
      },
      cut: {
        parts: [...lumbar.map((p) => p.key), "sacrum"],
        at: 0,
        planes: planesOf(ctx),
      },
      parts: [
        nerve("spinal_cord_end"),
        ...rootKeys.map((k) => nerve(k)),
        nerve("last_sacral_roots"),
        ...lumbar,
        ...disks,
        sacrum,
      ],
      lacks: [
        "the sac round the roots (the dura)",
        "the arches and joints at the back of the vertebrae, cut away",
        "a herniated disk: these are healthy",
      ],
    },
    disk_nerves: {
      title:
        "The disk between L4 and L5 and the nerve roots behind it, cut across, from above",
      view: "top",
      width: 1200,
      regions: regions("back", "abdomen"),
      systems: ["nervous", "skeletal"],
      clip: { parts: ["l5", "disk_l4_l5"], margin: 6 },
      cut: {
        parts: [
          "l5",
          "disk_l4_l5",
          ...rootKeys.filter((k) => /_(l4|l5|s1)_/.test(k)),
          "last_sacral_roots",
        ],
        at: 0,
        plane: Trunk.diskLevel(new Body(ctx, "right"), 4),
      },
      parts: [
        ...rootKeys.filter((k) => /_(l4|l5|s1)_/.test(k)).map((k) => nerve(k)),
        nerve("last_sacral_roots"),
        disks[3]!,
        lumbar[4]!,
      ],
      lacks: [
        "the disk's soft center apart from its ring (disk_inside draws them)",
        "the sac round the roots (the dura)",
        "the ligaments and joint capsules",
        "a herniated disk: this one is healthy",
      ],
    },
    arm_nerves: {
      title:
        "The nerves of the right arm, from the neck to the fingers, from the front",
      view: "front",
      height: 2000,
      ...armPlace,
      parts: [...armNerves.map((k) => nerve(k)), ...arm, scapula, hand],
      lacks: [
        "the collarbone and the ribs, taken away",
        "the muscles, taken away",
        "the skin's nerves of the upper arm and forearm",
      ],
    },
    arm_nerves_back: {
      title: "The nerves of the right arm, from behind",
      view: "back",
      height: 2000,
      ...armPlace,
      parts: [...armNerves.map((k) => nerve(k)), ...arm, scapula, hand],
      lacks: [
        "the collarbone and the ribs, taken away",
        "the muscles, taken away",
        "the skin's nerves of the upper arm and forearm",
      ],
    },
    elbow_nerve: {
      title:
        "The ulnar nerve behind the right elbow, the funny bone, from behind",
      view: "back",
      width: 1000,
      ...armPlace,
      clip: {
        parts: [],
        concepts: ["right anconeus"],
        margin: 30,
        clear: ["left", "right"],
      },
      parts: [
        nerve("ulnar_nerve"),
        of("flexor_carpi_ulnaris", "Flexor carpi ulnaris", "muscle", [
          "humeral head of right flexor carpi ulnaris",
          "ulnar head of right flexor carpi ulnaris",
        ]),
        of("triceps", "Triceps", "muscle", [
          "long head of right triceps brachii",
          "lateral head of right triceps brachii",
          "medial head of right triceps brachii",
        ]),
        ...arm,
      ],
      lacks: [
        "the band that roofs the cubital tunnel",
        "the other muscles of the arm and forearm",
      ],
    },
    brachial_plexus: {
      title:
        "The right brachial plexus, from its roots in the neck to the arm's five nerves, from the front",
      view: "front",
      width: 1400,
      regions: regions("neck", "upper limb"),
      systems: ["nervous"],
      clip: {
        // Down past where the cords' nerves part from the artery.
        parts: [...PLEXUS, "axillary_nerve"],
        concepts: ["right coracobrachialis"],
        margin: 12,
        window: [0, 0, 1, 0.74],
      },
      parts: [
        ...PLEXUS.map((k) => nerve(k)),
        ...[
          "musculocutaneous_nerve",
          "axillary_nerve",
          "radial_nerve",
          "median_nerve",
          "ulnar_nerve",
        ].map((k) => nerve(k)),
        of("axillary_artery", "Axillary artery", "artery", [
          "right axillary artery",
        ]),
        of("scalenus_anterior", "Scalenus anterior", "muscle", [
          "right scalenus anterior",
        ]),
        of("scalenus_medius", "Scalenus medius", "muscle", [
          "right scalenus medius",
        ]),
        ...["fourth", "fifth", "sixth", "seventh"].map((n, i) =>
          of(`c${i + 4}`, `C${i + 4} vertebra`, "bone", [
            `${n} cervical vertebra`,
          ]),
        ),
        of("t1", "T1 vertebra", "bone", ["first thoracic vertebra"]),
        of("first_rib", "First rib", "bone", ["right first rib"]),
        scapula,
        arm[0]!,
      ],
      lacks: [
        "the collarbone, taken away, which the plexus passes under",
        "the pectoral muscles",
        "the plexus's smaller branches",
      ],
    },
    phrenic_nerves: {
      title:
        "The phrenic nerves, from the neck past the heart to the diaphragm, from the front",
      view: "front",
      height: 1600,
      regions: regions("neck", "thorax"),
      systems: ["nervous"],
      parts: [
        nerve("right_phrenic_nerve"),
        nerve("left_phrenic_nerve"),
        of("diaphragm", "Diaphragm (the breathing muscle)", "muscle", [
          "diaphragm",
        ]),
        of("heart", "Heart", "organ", [
          "wall of ventricle",
          "wall of left atrium",
          "wall of right atrium",
        ]),
        of("aorta", "Aorta", "oxygenated", [
          "ascending aorta",
          "arch of aorta",
        ]),
        of("superior_vena_cava", "Superior vena cava", "deoxygenated", [
          "superior vena cava",
        ]),
        of("pulmonary_artery", "Pulmonary artery", "deoxygenated", [
          "pulmonary trunk",
        ]),
        of("scalenus_anterior", "Scalenus anterior", "muscle", [
          "left scalenus anterior",
          "right scalenus anterior",
        ]),
        ...["third", "fourth", "fifth"].map((n, i) =>
          of(`c${i + 3}`, `C${i + 3} vertebra`, "bone", [
            `${n} cervical vertebra`,
          ]),
        ),
        of("neck_bones", "The other bones of the neck", "bone", [
          "atlas",
          "axis",
          "sixth cervical vertebra",
          "seventh cervical vertebra",
        ]),
      ],
      lacks: [
        "the lungs, the ribs and the great veins of the neck, taken away",
        "the sac round the heart (the pericardium), which the nerves run on",
      ],
    },
    vagus_nerves: {
      title:
        "The vagus nerves, from the neck to the stomach, with the recurrent branches to the voice box, from the front",
      view: "front",
      height: 1800,
      regions: regions("neck", "thorax", "abdomen"),
      systems: ["nervous"],
      parts: [
        nerve("right_vagus_nerve"),
        nerve("left_vagus_nerve"),
        of("voice_box", "Voice box (larynx)", "cartilage", [
          "thyroid cartilage",
          "cricoid cartilage",
        ]),
        of("trachea", "Windpipe (trachea)", "airway", ["trachea"]),
        of("bronchi", "Main bronchi", "airway", [
          "right main bronchus proper",
          "left main bronchus",
        ]),
        of("esophagus", "Gullet (esophagus)", "organ", ["esophagus"]),
        of("stomach", "Stomach", "organ", ["stomach"]),
        of("aorta", "Aorta", "oxygenated", [
          "arch of aorta",
          "descending thoracic aorta",
        ]),
        of("carotid_arteries", "Common carotid arteries", "artery", [
          "common carotid artery",
        ]),
        of("subclavian_arteries", "Subclavian arteries", "artery", [
          "subclavian artery",
        ]),
      ],
      lacks: [
        "the heart, the lungs and the great veins, taken away",
        "the branches to the heart, the lungs and the bowel",
        "the nerves' course inside the skull",
      ],
    },
  };
  return Object.entries(specs).map(([name, spec]) => ({ name, spec }));
}

/**
 * How deep each vertebra is cut from behind: halfway through its canal,
 * so its arch is taken away and its body and the stumps of its pedicles
 * stay.
 */
function planesOf(ctx: Context): Record<string, number> {
  return Trunk.canalDepths(new Body(ctx, "right"));
}

export const SYSTEM: System = {
  name: "nerves",
  title: "The nerves of the body, laid by landmark",
  regions: [],
  systems: ["nervous"],
  // No source names them, so none is counted: these are the figures' own.
  census: () => [],
  figures: (ctx) => figuresOf(ctx),
  leftOut: [],
};
