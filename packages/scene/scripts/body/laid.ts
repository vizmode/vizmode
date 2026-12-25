/**
 * What else no source has a mesh for and its course says whole
 * (scripts/body.ts): the heart's conduction system, the jugular vein, the
 * ankle's outer ligaments, the plantar fascia, the inguinal canal and
 * the pulleys of a finger, each laid by landmark as the nerves are (nerves.ts).
 *
 * Only a structure that is a line or a band between landmarks is laid: a
 * vessel, a ligament, a passage, a muscle that is a strap; or one whose
 * shape is what bounds it, as a joint's capsule is a sleeve from one bone's
 * edge to the other's, on the ball between. One that has a shape of its
 * own, a gland or a muscle's sheet, would be invented, and is left to a
 * source (notebooks/anatomy.md).
 */

import type { FigureSpec, PartSpec } from "../anatomy.ts";
import { fmaByLabel } from "../bodyparts3d.ts";
import type { Course } from "../course.ts";
import { joined } from "../course.ts";
import type { Context, Figure, System } from "./common.ts";
import { partOf, structuresUnder } from "./common.ts";
import * as Bands from "./courses-bands.ts";
import * as Hand from "./courses-hand.ts";
import * as Head from "./courses-head.ts";
import { RIBS, lung } from "./courses-chest.ts";
import { conduction } from "./courses-heart.ts";
import { capsule } from "./courses-shoulder.ts";
import { Body, bones, wrongIn } from "./landmarks.ts";

/** What each is called, how it is drawn, and its concepts' labels in FMA. */
const NAMES: Readonly<
  Record<string, readonly [name: string, system: string, ...fma: string[]]>
> = {
  sinoatrial_node: [
    "Sinoatrial node, the heart's natural pacemaker",
    "nerve",
    "Sinuatrial node",
  ],
  atrioventricular_node: [
    "Atrioventricular node, which holds the beat a moment",
    "nerve",
    "Atrioventricular node",
  ],
  atrioventricular_bundle: [
    "Bundle of His",
    "nerve",
    "Atrioventricular bundle",
  ],
  right_bundle_branch: [
    "Right bundle branch",
    "nerve",
    "Right branch of atrioventricular bundle",
  ],
  left_bundle_branch: [
    "Left bundle branch",
    "nerve",
    "Left branch of atrioventricular bundle",
  ],
  purkinje_fibers: ["Purkinje fibers", "nerve", "Purkinje fiber"],
  right_internal_jugular_vein: [
    "Right internal jugular vein",
    "deoxygenated",
    "Right internal jugular vein",
  ],
  left_internal_jugular_vein: [
    "Left internal jugular vein",
    "deoxygenated",
    "Left internal jugular vein",
  ],
  anterior_talofibular_ligament: [
    "Anterior talofibular ligament, the one most sprains tear",
    "ligament",
    "Right anterior talofibular ligament",
  ],
  calcaneofibular_ligament: [
    "Calcaneofibular ligament",
    "ligament",
    "Right calcaneofibular ligament",
  ],
  plantar_fascia: ["Plantar fascia", "ligament", "Right plantar aponeurosis"],
  inguinal_ligament: [
    "Inguinal ligament",
    "ligament",
    "Right inguinal ligament",
  ],
  inguinal_canal: ["Inguinal canal", "tube", "Right inguinal canal"],
  a1_pulley: [
    "A1 pulley, at the knuckle, where a trigger finger catches",
    "ligament",
    "A1 pulley of right middle finger",
  ],
  a2_pulley: ["A2 pulley", "ligament", "A2 pulley of right middle finger"],
  a3_pulley: ["A3 pulley", "ligament", "A3 pulley of right middle finger"],
  a4_pulley: ["A4 pulley", "ligament", "A4 pulley of right middle finger"],
  a5_pulley: [
    "A5 pulley",
    "ligament",
    "A5 pulley of fibrous tendon sheath of right middle finger",
  ],
  rectus_abdominis: [
    "Rectus abdominis (the abs, the six-pack)",
    "muscle",
    "Rectus abdominis",
  ],
  tendinous_intersections: [
    "Bands across the abs (tendinous intersections)",
    "tendon",
    "Tendinous intersection of rectus abdominis",
  ],
  terminal_extensor_tendon: [
    "End of the extensor tendon (straightens the fingertip)",
    "tendon",
    "Tendon of right extensor digitorum to right middle finger",
  ],
};

/** The shoulder's capsule, in FMA. */
const CAPSULE = "Articular capsule of right glenohumeral joint";

/** The plane that cuts the chest from side to side: before the windpipe, through both domes of the diaphragm and the widest of the ribs. */
const CHEST = -115;

/**
 * Side branches the source names as the vein they join: three stubs at
 * the left external iliac vein, and a loop up round each knee from the
 * anterior tibial vein.
 */
const TWIGS: ReadonlySet<string> = new Set([
  "FJ3522",
  "FJ3523",
  "FJ3524",
  "FJ2097",
  "FJ2132",
]);

/** Each as a part, by its key, once none is laid wrong. */
async function layParts(ctx: Context): Promise<(key: string) => PartSpec> {
  const right = new Body(ctx, "right");
  const left = new Body(ctx, "left");
  const laid: readonly (readonly [Body, Record<string, Course>])[] = [
    [left, conduction(left)],
    [right, { right_internal_jugular_vein: Head.jugular(right) }],
    [left, { left_internal_jugular_vein: Head.jugular(left) }],
    [right, Bands.ankle(right)],
    [right, { plantar_fascia: Bands.plantarFascia(right) }],
    [right, Bands.inguinal(right)],
    [right, Hand.finger(right)],
    // A pair's, one part of both sides.
    [right, Bands.abs(right)],
    [left, Bands.abs(left)],
  ];
  const bone = bones(ctx);
  const wrong = laid.flatMap(([body, courses]) => {
    const runs = joined(Object.values(courses));
    return Object.keys(courses).flatMap((key, i) =>
      runs[i]!.flatMap((r) => wrongIn(body, key, r, bone)),
    );
  });
  if (wrong.length > 0) {
    throw new Error(`a course is laid wrong:\n  ${wrong.join("\n  ")}`);
  }
  const all: Record<string, Course> = {};
  for (const [key, course] of laid.flatMap(([, c]) => Object.entries(c))) {
    const had = all[key]?.runs ?? [];
    all[key] = { ...course, runs: [...had, ...course.runs] };
  }
  const ids = await fmaByLabel(
    ctx.data,
    Object.values(NAMES).flatMap(([, , ...labels]) => labels),
  );
  return (key) => {
    const course = all[key];
    const named = NAMES[key];
    if (course === undefined || named === undefined) {
      throw new Error(`nothing is laid as ${key}`);
    }
    const [name, system, ...labels] = named;
    const fma = labels.flatMap((l) => ids.get(l) ?? []);
    return { key, name, system, ...(fma.length > 0 ? { fma } : {}), course };
  };
}

async function figuresOf(ctx: Context): Promise<Figure[]> {
  const laid = await layParts(ctx);
  const of = (
    key: string,
    name: string,
    system: string,
    terms: readonly string[],
    more?: Partial<PartSpec>,
  ): PartSpec => partOf(key, name, system, structuresUnder(ctx, terms), more);
  const bone = (key: string, name: string, ...terms: string[]) =>
    of(key, name, "bone", terms);
  const hip = bone("hip_bone", "Hip bone", "right hip bone");
  const tibia = bone("tibia", "Shin bone (tibia)", "right tibia");
  const fibula = bone("fibula", "Fibula", "right fibula");
  const talus = bone("talus", "Talus", "right talus");
  const heel = bone("calcaneus", "Heel bone (calcaneus)", "right calcaneus");
  const NTH = ["first", "second", "third", "fourth", "fifth"];
  const TOES = ["big", "second", "third", "fourth", "little"];
  const midfoot = [
    "navicular bone of right foot",
    "right cuboid bone",
    "right medial cuneiform bone",
    "right intermediate cuneiform bone",
    "right lateral cuneiform bone",
  ];
  const metatarsals = NTH.map((n) => `right ${n} metatarsal bone`);
  // Each tendon is one mesh to all four fingers, apart below the palm:
  // the strand nearest this point of the middle finger's first bone.
  const tendon = (
    key: string,
    name: string,
    mesh: string,
    fma: string,
  ): PartSpec => ({
    key,
    name,
    system: "tendon",
    elements: [mesh],
    fma: [fma],
    strand: { below: 757, by: [-270, -150, 705] },
  });
  // A vessel of both sides by its own stretches, without the branches the
  // source's concept holds as well: small ones no reader sees at the
  // size of a whole body, and large ones that are parts of their own.
  const vessel = (
    key: string,
    name: string,
    system: string,
    terms: readonly string[] = [`{side} ${key.replaceAll("_", " ")}`],
  ): PartSpec => {
    const named = terms.flatMap((t) =>
      t.includes("{side}")
        ? ["right", "left"].map((s) => t.replace("{side}", s))
        : [t],
    );
    const own = structuresUnder(ctx, named)
      .filter((s) => named.includes(s.term))
      .map((s) => ({ ...s, els: s.els.filter((el) => !TWIGS.has(el)) }));
    return partOf(key, name, system, own);
  };
  const capsuleId = (await fmaByLabel(ctx.data, [CAPSULE])).get(CAPSULE)!;
  const lungIds = await fmaByLabel(ctx.data, ["Right lung", "Left lung"]);
  const specs: Record<string, FigureSpec> = {
    heart_conduction: {
      title:
        "How the heart knows when to beat: its electrical conduction system, on the heart cut from top to tip",
      view: "front",
      width: 1200,
      regions: ["thorax"],
      systems: ["cardiovascular"],
      clip: {
        parts: ["ventricles", "left_atrium", "right_atrium"],
        margin: 14,
      },
      section: { through: ["mitral_valve", "tricuspid_valve", "ventricles"] },
      cut: {
        parts: [
          "ventricles",
          "left_atrium",
          "right_atrium",
          "mitral_valve",
          "tricuspid_valve",
        ],
        at: 0,
      },
      parts: [
        ...[
          "sinoatrial_node",
          "atrioventricular_node",
          "atrioventricular_bundle",
          "right_bundle_branch",
          "left_bundle_branch",
          "purkinje_fibers",
        ].map((k) => ({ ...laid(k), bare: true })),
        of("ventricles", "Ventricles", "heart", ["wall of ventricle"]),
        of("left_atrium", "Left atrium", "heart", ["wall of left atrium"]),
        of("right_atrium", "Right atrium", "heart", ["wall of right atrium"]),
        of(
          "whole_heart",
          "The heart's outline before the cut",
          "context",
          [
            "wall of ventricle",
            "wall of left atrium",
            "wall of right atrium",
            "superior vena cava",
          ],
          { behind: true },
        ),
        of("mitral_valve", "Mitral valve", "valve", [
          "anterior leaflet of mitral valve",
          "posterior leaflet of mitral valve",
        ]),
        of("tricuspid_valve", "Tricuspid valve", "valve", [
          "anterior leaflet of tricuspid valve",
          "posterior leaflet of tricuspid valve",
          "septal leaflet of tricuspid valve",
        ]),
      ],
      lacks: [
        "the wall over each part of it, taken away",
        "the way from the first node to the second, which is the atrium's own muscle",
        "most of the Purkinje fibers, which spread all over the ventricles' lining",
        "the papillary muscles, the aortic and pulmonary valves and the great vessels",
      ],
    },
    neck_veins: {
      title:
        "The internal jugular veins, from the skull to the heart's great vein, from the front",
      view: "front",
      height: 1600,
      regions: ["neck", "head", "thorax"],
      systems: ["cardiovascular"],
      clip: {
        parts: [
          "right_internal_jugular_vein",
          "left_internal_jugular_vein",
          "subclavian_veins",
          "superior_vena_cava",
        ],
        margin: 22,
      },
      parts: [
        laid("right_internal_jugular_vein"),
        laid("left_internal_jugular_vein"),
        of("subclavian_veins", "Subclavian veins", "deoxygenated", [
          "left subclavian vein",
          "right subclavian vein",
        ]),
        {
          // Their own stretches, without the veins that join them.
          key: "brachiocephalic_veins",
          name: "Brachiocephalic veins",
          system: "deoxygenated",
          elements: ["FJ3482", "FJ3583"],
          fma: ["FMA4761", "FMA4751"],
        },
        of("superior_vena_cava", "Superior vena cava", "deoxygenated", [
          "superior vena cava",
        ]),
        {
          ...of("skeleton", "Skeleton", "context", [
            "skull",
            "cervical vertebral column",
            "hyoid bone",
            "left clavicle",
            "right clavicle",
          ]),
          behind: true,
        },
      ],
      lacks: [
        "the external jugular vein, which runs under the skin",
        "the neck's muscles, which cover the vein",
        "the carotid artery, which runs beside the vein (neck_arteries draws it)",
      ],
    },
    arteries_veins: {
      title:
        "The body's main arteries, in red, and veins, in blue, with the heart, from the front",
      view: "front",
      height: 2400,
      regions: [
        "head",
        "neck",
        "thorax",
        "abdomen",
        "pelvis",
        "upper limb",
        "lower limb",
      ],
      systems: ["cardiovascular"],
      parts: [
        of("heart", "Heart", "heart", ["wall of cardiac chamber"]),
        vessel("aorta", "Aorta, the great artery", "oxygenated", [
          "ascending aorta",
          "arch of aorta",
          "descending thoracic aorta",
          "abdominal aorta",
        ]),
        vessel("carotid_artery", "Carotid artery, to the head", "oxygenated", [
          "{side} common carotid artery",
          "{side} internal carotid artery",
        ]),
        vessel(
          "subclavian_artery",
          "Subclavian artery, under the collarbone",
          "oxygenated",
          [
            "brachiocephalic artery",
            "{side} subclavian artery",
            "{side} axillary artery",
          ],
        ),
        vessel("brachial_artery", "Brachial artery", "oxygenated"),
        vessel(
          "radial_artery",
          "Radial artery, where a pulse is felt at the wrist",
          "oxygenated",
        ),
        vessel("ulnar_artery", "Ulnar artery", "oxygenated"),
        vessel("renal_artery", "Renal artery, to the kidney", "oxygenated"),
        vessel("iliac_artery", "Iliac artery, of the pelvis", "oxygenated", [
          "{side} common iliac artery",
          "{side} external iliac artery",
        ]),
        vessel("femoral_artery", "Femoral artery", "oxygenated"),
        vessel(
          "popliteal_artery",
          "Popliteal artery, behind the knee",
          "oxygenated",
        ),
        vessel("tibial_artery", "Tibial arteries", "oxygenated", [
          "{side} anterior tibial artery",
          "{side} posterior tibial artery",
        ]),
        vessel(
          "pulmonary_artery",
          "Pulmonary artery, to the lungs, blue though it is an artery",
          "deoxygenated",
          ["pulmonary trunk", "{side} pulmonary artery"],
        ),
        vessel(
          "superior_vena_cava",
          "Superior vena cava, from the upper body",
          "deoxygenated",
          ["superior vena cava"],
        ),
        vessel(
          "inferior_vena_cava",
          "Inferior vena cava, from the lower body",
          "deoxygenated",
          ["inferior vena cava"],
        ),
        {
          ...laid("right_internal_jugular_vein"),
          key: "jugular_vein",
          name: "Internal jugular vein, from the head",
          fma: ["FMA4754", "FMA4762"],
          course: {
            after: laid("right_internal_jugular_vein").course!.after,
            runs: (["right", "left"] as const).flatMap(
              (s) => laid(`${s}_internal_jugular_vein`).course!.runs,
            ),
          },
        },
        vessel(
          "subclavian_vein",
          "Subclavian vein, under the collarbone",
          "deoxygenated",
          [
            "{side} brachiocephalic vein",
            "{side} subclavian vein",
            "{side} axillary vein",
          ],
        ),
        vessel("cephalic_vein", "Cephalic vein", "deoxygenated"),
        vessel("basilic_vein", "Basilic vein", "deoxygenated"),
        vessel("renal_vein", "Renal vein, from the kidney", "deoxygenated"),
        vessel("iliac_vein", "Iliac vein, of the pelvis", "deoxygenated", [
          "{side} common iliac vein",
          "{side} external iliac vein",
        ]),
        vessel("femoral_vein", "Femoral vein", "deoxygenated"),
        vessel(
          "great_saphenous_vein",
          "Great saphenous vein, the longest",
          "deoxygenated",
        ),
        vessel(
          "popliteal_vein",
          "Popliteal vein, behind the knee",
          "deoxygenated",
        ),
        vessel("tibial_vein", "Tibial veins", "deoxygenated", [
          "{side} anterior tibial vein",
          "{side} posterior tibial vein",
        ]),
        {
          key: "body",
          name: "Body",
          system: "context",
          behind: true,
          elements: ["FJ2810"],
          fma: ["FMA7163"],
        },
      ],
      lacks: [
        "every smaller vessel, each too thin to make out on a whole body (arteries and veins draw them)",
        "the veins from the lungs, the only ones that would be drawn red, behind the heart",
        "the carotid artery's way up the neck, which the jugular vein covers from here (neck_arteries draws it)",
        "the deep veins of the arm, which run beside its arteries",
        "the vessels of the hand",
      ],
    },
    ankle_ligaments: {
      title:
        "The outer ankle's ligaments, the ones a sprain tears, from the outer side",
      view: "right",
      width: 1000,
      regions: ["lower limb"],
      systems: ["skeletal"],
      clip: {
        parts: [
          "anterior_talofibular_ligament",
          "calcaneofibular_ligament",
          "talus",
          "calcaneus",
        ],
        margin: 12,
        clear: ["bottom"],
      },
      parts: [
        laid("anterior_talofibular_ligament"),
        laid("calcaneofibular_ligament"),
        tibia,
        fibula,
        talus,
        heel,
        of("foot_bones", "The rest of the foot's bones", "context", [
          ...midfoot,
          ...metatarsals,
        ]),
      ],
      lacks: [
        "the third ligament of the outer side (posterior talofibular), which the fibula hides from here",
        "the ligaments between the shin bone and the fibula, and the inner side's",
        "the tendons that pass behind the fibula",
      ],
    },
    foot_sole: {
      title:
        "The sole of the right foot: the plantar fascia, from the heel bone to the toes",
      view: "bottom",
      height: 1500,
      regions: ["lower limb"],
      systems: ["muscular"],
      parts: [
        laid("plantar_fascia"),
        of(
          "flexor_digitorum_brevis",
          "Short toe flexor (flexor digitorum brevis)",
          "muscle",
          ["right flexor digitorum brevis"],
        ),
        of(
          "abductor_hallucis",
          "Abductor hallucis, along the inner edge",
          "muscle",
          ["right abductor hallucis"],
        ),
        of(
          "abductor_digiti_minimi",
          "Abductor digiti minimi, along the outer edge",
          "muscle",
          ["abductor digiti minimi of right foot"],
        ),
        heel,
        bone("midfoot_bones", "Midfoot bones", "right talus", ...midfoot),
        bone("metatarsals", "Metatarsals (foot bones)", ...metatarsals),
        bone(
          "toe_bones",
          "Toe bones",
          ...TOES.flatMap((t) =>
            (t === "big"
              ? ["proximal", "distal"]
              : ["proximal", "middle", "distal"]
            ).map((p) => `${p} phalanx of right ${t} toe`),
          ),
        ),
      ],
      lacks: [
        "the fascia's thinner side bands, over the two muscles at the edges",
        "the deeper muscles (foot_muscles draws them), the heel's fat pad and the skin",
      ],
    },
    finger_tendons: {
      title:
        "A finger's tendons, which bend and straighten it, and the pulleys that hold them: the right middle finger, from the thumb's side",
      view: "right",
      width: 1200,
      regions: ["upper limb"],
      systems: ["muscular"],
      clip: {
        parts: ["a1_pulley", "proximal_phalanx", "distal_phalanx"],
        margin: 16,
      },
      parts: [
        tendon(
          "flexor_digitorum_profundus",
          "Flexor digitorum profundus, the deep tendon (bends the fingertip)",
          Hand.TENDONS.profundus,
          "FMA38479",
        ),
        tendon(
          "flexor_digitorum_superficialis",
          "Flexor digitorum superficialis, the tendon over it (bends the finger's middle joint)",
          Hand.TENDONS.superficialis,
          "FMA38470",
        ),
        tendon(
          "extensor_digitorum",
          "Extensor digitorum (straightens the finger)",
          Hand.TENDONS.extensor,
          "FMA38501",
        ),
        laid("terminal_extensor_tendon"),
        ...["a1", "a2", "a3", "a4", "a5"].map((k) => laid(`${k}_pulley`)),
        bone(
          "metacarpal",
          "Bone of the palm (third metacarpal)",
          "right third metacarpal bone",
        ),
        bone(
          "proximal_phalanx",
          "First finger bone (proximal phalanx)",
          "proximal phalanx of right middle finger",
        ),
        bone(
          "middle_phalanx",
          "Middle finger bone (middle phalanx)",
          "middle phalanx of right middle finger",
        ),
        bone(
          "distal_phalanx",
          "End finger bone (distal phalanx)",
          "distal phalanx of right middle finger",
        ),
      ],
      lacks: [
        "the crossed pulleys between the ring ones, and the sheath that lines them",
        "the plates on the palm side of the joints, which the first, third and fifth pulleys hold to",
        "the hand's small muscles, and the side bands they send to the extensor",
        "the other fingers, and the skin",
      ],
    },
    inguinal_canal: {
      title:
        "The right inguinal canal, above the inguinal ligament, where most groin hernias come through, from the front",
      view: "front",
      width: 1200,
      regions: ["pelvis", "abdomen"],
      systems: ["muscular", "reproductive"],
      clip: {
        parts: ["inguinal_ligament", "inguinal_canal", "testis"],
        margin: 24,
      },
      parts: [
        { ...laid("inguinal_canal"), bare: true },
        laid("inguinal_ligament"),
        of(
          "testicular_vessels",
          "Testicular artery and vein, in the spermatic cord",
          "artery",
          ["right testicular artery", "right testicular vein"],
        ),
        {
          key: "femoral_artery",
          name: "Femoral artery",
          system: "artery",
          elements: ["FJ2143"],
          fma: ["FMA70249"],
        },
        of("femoral_vein", "Femoral vein", "deoxygenated", [
          "right femoral vein",
        ]),
        of("testis", "Testis", "gonad", ["right testis"]),
        of(
          "external_oblique",
          "External oblique, the belly wall's outer muscle",
          "muscle",
          ["right external oblique"],
        ),
        hip,
        bone("sacrum", "Sacrum", "sacrum"),
      ],
      lacks: [
        "the belly wall's two inner muscles and its front sheet, which the canal passes through: it is drawn over the outer one to show it",
        "the spermatic cord's other parts, the vas deferens among them; in a woman the round ligament runs here",
        "a hernia: this groin is healthy",
      ],
    },
    abdominal_muscles: {
      title:
        "The abs (rectus abdominis) and the external obliques beside them, from the front, the sheet over the abs taken away",
      view: "front",
      height: 1500,
      regions: ["abdomen"],
      systems: ["muscular"],
      clip: { parts: ["external_oblique"], margin: 10 },
      parts: [
        { ...laid("tendinous_intersections"), bare: true },
        { ...laid("rectus_abdominis"), bare: true },
        of(
          "linea_alba",
          "Linea alba, the seam between the two sides",
          "tendon",
          ["linea alba"],
          { bare: true },
        ),
        of(
          "external_oblique",
          "External oblique, the belly wall's outer muscle",
          "muscle",
          ["external oblique"],
        ),
        bone("hip_bone", "Hip bones", "hip bone"),
        bone("sternum", "Breastbone (sternum)", "sternum"),
        of("costal_cartilages", "Rib cartilages", "cartilage", [
          "costal cartilage",
        ]),
        bone("ribs", "Ribs", "rib"),
      ],
      lacks: [
        "the belly wall's two deeper muscles, the internal oblique and the transversus abdominis",
        "the sheet of the obliques' tendons (the rectus sheath) that wraps the abs",
        "the chest's muscles (torso_muscles draws them)",
      ],
    },
    chest_inside: {
      title:
        "Inside the chest, cut from side to side: the ribs, the lungs, and the diaphragm under them, from the front",
      view: "front",
      width: 1200,
      regions: ["thorax"],
      systems: ["respiratory"],
      motion: "chest_breath",
      clip: { parts: ["ribs", "diaphragm"], margin: 40 },
      cut: {
        parts: ["ribs", "rib_muscles", "diaphragm"],
        at: 0.5,
        plane: -CHEST,
        edge: ["rib_muscles"],
      },
      parts: [
        of(
          "airways",
          "Windpipe and bronchi",
          "airway",
          ["trachea", "right main bronchus", "left main bronchus"],
          { bare: true },
        ),
        of("heart", "Heart", "muscle", ["wall of cardiac chamber"], {
          bare: true,
        }),
        ...(["right", "left"] as const).map((s): PartSpec => ({
          key: `${s}_lung`,
          name: `${s === "right" ? "Right" : "Left"} lung`,
          system: "lung",
          fma: [lungIds.get(`${s === "right" ? "Right" : "Left"} lung`)!],
          sleeve: lung(new Body(ctx, s), CHEST),
        })),
        bone(
          "ribs",
          "Ribs",
          ...RIBS.flatMap((n) => [`right ${n} rib`, `left ${n} rib`]),
        ),
        of("rib_muscles", "Muscles between the ribs (intercostals)", "muscle", [
          "external intercostal muscle",
          "internal intercostal muscle",
        ]),
        of("diaphragm", "Diaphragm (the breathing muscle)", "muscle", [
          "diaphragm",
        ]),
        bone("spine", "Spine", "thoracic vertebral column"),
      ],
      lacks: [
        "the front of the chest: the breastbone and the ribs' front ends",
        "the lungs' lobes, and the bronchi in them (lungs and lungs_inside draw them)",
        "the liver and the stomach, which the diaphragm pushes down",
      ],
    },
    shoulder_capsule: {
      title:
        "The right shoulder joint's capsule, the sleeve round the joint that stiffens in a frozen shoulder, from the front",
      view: "front",
      width: 1000,
      regions: ["upper limb"],
      systems: ["skeletal"],
      clip: { parts: ["joint_capsule"], margin: 34 },
      parts: [
        {
          key: "joint_capsule",
          name: "Joint capsule, the sleeve round the joint",
          system: "ligament",
          fma: [capsuleId],
          sleeve: capsule(new Body(ctx, "right")),
        },
        bone("scapula", "Shoulder blade (scapula)", "right scapula"),
        bone("clavicle", "Collarbone (clavicle)", "right clavicle"),
        bone("humerus", "Upper arm bone (humerus)", "right humerus"),
      ],
      lacks: [
        "the ligaments that thicken the capsule, and the rim of cartilage round the socket",
        "the rotator cuff, whose tendons blend into it (rotator_cuff draws it)",
        "a frozen shoulder: this capsule is healthy, loose and folded under the joint",
      ],
    },
  };
  return Object.entries(specs).map(([name, spec]) => ({ name, spec }));
}

export const SYSTEM: System = {
  name: "laid",
  title: "Vessels, ligaments and passages laid by landmark",
  regions: [],
  systems: [],
  // No source names them, so none is counted: these are the figures' own.
  census: () => [],
  figures: (ctx) => figuresOf(ctx),
  leftOut: [],
};
