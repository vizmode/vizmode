/**
 * The eye (scripts/body.ts).
 *
 * BodyParts3D's two eyes, with their muscles, eyelids' plates, tear
 * glands and ducts and the orbit's nerves, are each other's mirror,
 * remeshed (within 0.1 to 0.5 mm all over), so the eye is drawn from one
 * side, the left, as its first figure was. The Human Reference Atlas's
 * eyes are mirrors too, with every part's triangles the same count, and
 * hold what BodyParts3D lacks: the ciliary body, the drainage angle
 * (trabecular meshwork and Schlemm's canal), the conjunctiva, and on the
 * retina the macula, fovea and optic disc. They are figures of their
 * own, the Atlas's left eye, never mixed with BodyParts3D's.
 */

import type { FigureSpec, PartSpec, View } from "../anatomy.ts";
import { fmaByLabel } from "../bodyparts3d.ts";
import type { Context, Figure, Structure, System } from "./common.ts";
import { modelStructures, partOf, structuresUnder } from "./common.ts";

const HRA_EYE = "hra-eye-male-left/3d-vh-m-eye-l.glb";

/** BodyParts3D's eye, each part by the source's term without its side. */
const BP3D: readonly (readonly [string, string, string, readonly string[]])[] =
  [
    // key, lay name, color, kinds
    ["sclera", "Sclera (the white)", "sclera", ["sclera"]],
    ["cornea", "Cornea", "cornea", ["cornea"]],
    [
      "anterior_chamber",
      "Anterior chamber",
      "humor",
      ["anterior chamber of eyeball"],
    ],
    ["iris", "Iris", "iris", ["iris"]],
    ["lens", "Lens", "lens", ["lens"]],
    [
      "zonule",
      "Zonule (fibers that hold the lens)",
      "ligament",
      ["suspensory ligament of lens"],
    ],
    ["vitreous", "Vitreous body", "humor", ["vitreous body"]],
    ["choroid", "Choroid", "choroid", ["choroid"]],
    ["retina", "Retina", "retina", ["optic part of retina"]],
    ["optic_nerve", "Optic nerve", "nerve", ["optic nerve"]],
    [
      "superior_rectus",
      "Superior rectus (turns the eye up)",
      "muscle",
      ["superior rectus"],
    ],
    [
      "inferior_rectus",
      "Inferior rectus (turns the eye down)",
      "muscle",
      ["inferior rectus"],
    ],
    [
      "medial_rectus",
      "Medial rectus (turns the eye toward the nose)",
      "muscle",
      ["medial rectus"],
    ],
    [
      "lateral_rectus",
      "Lateral rectus (turns the eye outward)",
      "muscle",
      ["lateral rectus"],
    ],
    ["superior_oblique", "Superior oblique", "muscle", ["superior oblique"]],
    ["inferior_oblique", "Inferior oblique", "muscle", ["inferior oblique"]],
    [
      "levator_palpebrae_superioris",
      "Eyelid-lifting muscle (levator palpebrae)",
      "muscle",
      ["levator palpebrae superioris"],
    ],
    [
      "trochlea",
      "Trochlea (the superior oblique's pulley)",
      "ligament",
      ["trochlea of superior oblique"],
    ],
    [
      "upper_tarsal_plate",
      "Upper eyelid's plate (tarsus)",
      "ligament",
      ["tarsal plate of upper eyelid"],
    ],
    [
      "lower_tarsal_plate",
      "Lower eyelid's plate (tarsus)",
      "ligament",
      ["tarsal plate of lower eyelid"],
    ],
    [
      "lacrimal_gland",
      "Tear gland (lacrimal gland)",
      "gland",
      ["lacrimal gland"],
    ],
    [
      "lacrimal_lake",
      "Lacrimal lake (where tears pool)",
      "humor",
      ["lacrimal lake"],
    ],
    [
      "lacrimal_canaliculus",
      "Tear canals (lacrimal canaliculi)",
      "urinary",
      ["lacrimal canaliculus"],
    ],
    ["lacrimal_sac", "Tear sac (lacrimal sac)", "urinary", ["lacrimal sac"]],
    [
      "nasolacrimal_duct",
      "Tear duct to the nose (nasolacrimal duct)",
      "urinary",
      ["nasolacrimal duct"],
    ],
    // The orbit's nerves.
    [
      "oculomotor_nerve",
      "Oculomotor nerve's branches",
      "nerve",
      [
        "superior branch of oculomotor nerve",
        "inferior branch of oculomotor nerve",
      ],
    ],
    ["trochlear_nerve", "Trochlear nerve", "nerve", ["trochlear nerve"]],
    ["ophthalmic_nerve", "Ophthalmic nerve", "nerve", ["ophthalmic nerve"]],
    [
      "frontal_nerve",
      "Frontal nerve",
      "nerve",
      ["frontal nerve", "supra-orbital nerve", "supratrochlear nerve"],
    ],
    ["lacrimal_nerve", "Lacrimal nerve", "nerve", ["lacrimal nerve"]],
    [
      "nasociliary_nerve",
      "Nasociliary nerve",
      "nerve",
      [
        "nasociliary nerve",
        "anterior ethmoidal nerve",
        "posterior ethmoidal nerve",
        "infratrochlear nerve",
        "long ciliary nerve",
        "communicating branch of nasociliary nerve with ciliary ganglion",
      ],
    ],
    [
      "ciliary_ganglion",
      "Ciliary ganglion",
      "nerve",
      ["ciliary ganglion", "short ciliary nerve"],
    ],
  ];

const unsided = (s: Structure) => s.kind.replaceAll(/\b(right|left) /g, "");

function bp3dParts(
  eye: readonly Structure[],
  keys: readonly string[],
): PartSpec[] {
  return BP3D.filter(([k]) => keys.includes(k)).map(
    ([key, name, color, kinds]) =>
      partOf(
        key,
        name,
        color,
        eye.filter((s) => kinds.includes(unsided(s))),
      ),
  );
}

function spec(
  title: string,
  view: View,
  parts: PartSpec[],
  more: Partial<FigureSpec> = {},
): FigureSpec {
  return {
    title,
    view,
    clip: { parts: parts.map((p) => p.key), margin: 4 },
    ...more,
    parts,
  };
}

/** The Atlas's eye, each part by its node's term. */
const HRA: readonly (readonly [string, string, string, readonly string[]])[] = [
  ["cornea", "Cornea", "cornea", ["cornea"]],
  [
    "aqueous_humor",
    "Aqueous humor (the front chamber's fluid)",
    "humor",
    ["aqueous humor"],
  ],
  ["iris", "Iris", "iris", ["iris"]],
  ["pupil", "Pupil", "pupil", ["pupil"]],
  ["lens", "Lens", "lens", ["lens"]],
  [
    "zonule",
    "Zonule (fibers that hold the lens)",
    "ligament",
    ["suspensory ligament of lens"],
  ],
  [
    "ciliary_body",
    "Ciliary body (focuses the lens, makes the fluid)",
    "ciliary",
    ["ciliary body", "ciliary muscle", "ciliary processes"],
  ],
  [
    "trabecular_meshwork",
    "Trabecular meshwork (where fluid drains)",
    "drain",
    ["trabecular meshwork"],
  ],
  [
    "schlemms_canal",
    "Schlemm's canal (carries the fluid away)",
    "csf",
    ["schlemms canal"],
  ],
  [
    "limbus",
    "Limbus (where the cornea meets the white)",
    "sclera",
    ["corneo scleral junction"],
  ],
  ["sclera", "Sclera (the white)", "sclera", ["sclera"]],
  [
    "conjunctiva",
    "Conjunctiva (the clear lining)",
    "conjunctiva",
    [
      "bulbar conjunctiva",
      "palpebral conjunctiva of upper eyelid",
      "palpebral conjunctiva of lower eyelid",
    ],
  ],
  ["vitreous", "Vitreous humor", "humor", ["vitreous humor"]],
  ["retina", "Retina", "retina", ["retina", "ora serrata of retina"]],
  ["macula", "Macula (sharp central vision)", "macula", ["macula lutea"]],
  ["fovea", "Fovea (the macula's center)", "fovea", ["fovea"]],
  ["optic_disc", "Optic disc (where the nerve leaves)", "disc", ["optic disc"]],
  ["choroid", "Choroid", "choroid", ["optic choroid"]],
];

/**
 * Each Atlas node's FMA label where it is not "Left " and the node's own
 * term. FMA has no trabecular meshwork, and files the ciliary processes
 * by no side: those are null.
 */
const FMA_LABEL: Readonly<Record<string, string | null>> = {
  "aqueous humor": "Aqueous humor of left eyeball",
  fovea: "Left fovea centralis",
  "optic choroid": "Left choroid",
  "schlemms canal": "Left scleral venous sinus",
  "corneo scleral junction": "Left corneoscleral junction",
  "vitreous humor": "Humor of left vitreous body",
  "suspensory ligament of lens": "Suspensory ligament of left lens",
  "ora serrata of retina": "Left ora serrata",
  "palpebral conjunctiva of upper eyelid":
    "Palpebral conjunctiva of left upper eyelid",
  "palpebral conjunctiva of lower eyelid":
    "Palpebral conjunctiva of left lower eyelid",
  "trabecular meshwork": null,
  "ciliary processes": null,
};

const labelOf = (kind: string) =>
  kind in FMA_LABEL ? FMA_LABEL[kind]! : `Left ${kind}`;

async function hraParts(
  ctx: Context,
  eye: readonly Structure[],
  keys: readonly string[],
): Promise<PartSpec[]> {
  const rows = HRA.filter(([k]) => keys.includes(k));
  const labels = rows
    .flatMap(([, , , kinds]) => kinds.map(labelOf))
    .filter((l): l is string => l !== null);
  const ids = await fmaByLabel(ctx.data, labels);
  return rows.map(([key, name, color, kinds]) => {
    const of = eye.filter((s) => kinds.includes(s.kind));
    const fma = kinds
      .map(labelOf)
      .map((l) => (l === null ? undefined : ids.get(l)))
      .filter((x): x is string => typeof x === "string");
    return partOf(key, name, color, of, { fma });
  });
}

export const SYSTEM: System = {
  name: "eye",
  title: "The eye",
  regions: ["head"],
  systems: ["sensory", "nervous"],
  census(ctx) {
    return [
      // The source files the retina, the trochlea and the check
      // ligaments by kind only, under no eye.
      ...structuresUnder(ctx, [
        "right eye",
        "left eye",
        "optic part of retina",
        "trochlea of superior oblique",
        "check ligament of lateral rectus",
        "check ligament of medial rectus",
      ]),
      ...modelStructures(ctx.data, HRA_EYE),
      ...modelStructures(
        ctx.data,
        HRA_EYE.replaceAll("left", "right").replace("-l.glb", "-r.glb"),
      ),
    ];
  },
  async figures(ctx, all) {
    const eye = all.filter(
      (s) => s.source === "bodyparts3d" && s.side === "left",
    );
    // The orbit's nerves are the nervous system's, drawn here.
    const nerves = structuresUnder(ctx, [
      "segment of neural tree organ",
      "neural tree organ",
      "subdivision of nervous system",
    ]).filter((s) => s.side === "left" && !/optic (chiasm|tract)/.test(s.kind));
    const bp = [
      ...eye,
      ...nerves.filter((n) => !eye.some((e) => e.term === n.term)),
    ];
    const hra = all.filter((s) => s.model === HRA_EYE);
    const muscles = [
      "superior_rectus",
      "inferior_rectus",
      "medial_rectus",
      "lateral_rectus",
      "superior_oblique",
      "inferior_oblique",
      "levator_palpebrae_superioris",
      "trochlea",
    ];
    const ball = ["sclera", "cornea", "iris"];
    const inside = [
      "sclera",
      "cornea",
      "anterior_chamber",
      "iris",
      "lens",
      "zonule",
      "vitreous",
      "choroid",
      "retina",
      "optic_nerve",
    ];
    const figures: Figure[] = [
      {
        name: "eye_inside",
        spec: spec(
          "Inside the eye, from the side",
          "left",
          [
            ...bp3dParts(bp, inside),
            partOf(
              "eye_muscles",
              "Eye muscles",
              "muscle",
              bp.filter((s) => /^(superior|inferior) rectus$/.test(unsided(s))),
            ),
          ],
          {
            clip: { parts: ["sclera"], margin: 9 },
            cut: {
              parts: [
                ...inside.filter((k) => k !== "optic_nerve"),
                "eye_muscles",
              ],
              at: 0.5,
              drop: ["optic_nerve"],
            },
          },
        ),
      },
      {
        name: "eye_muscles",
        spec: spec(
          "The left eye's muscles, from above",
          "top",
          // From above, the eyelid's lifting muscle would hide the
          // superior rectus beneath it: the side view draws it.
          bp3dParts(bp, [
            ...ball,
            "optic_nerve",
            ...muscles.filter((m) => m !== "levator_palpebrae_superioris"),
          ]),
          { width: 1000 },
        ),
      },
      {
        name: "eye_muscles_side",
        spec: spec(
          "The left eye's muscles, from the outer side",
          "left",
          bp3dParts(bp, [...ball, "optic_nerve", ...muscles]),
          { width: 1000 },
        ),
      },
      {
        name: "eye_nerves",
        spec: spec(
          "The left eye's nerves in the orbit, from above",
          "top",
          bp3dParts(bp, [
            ...ball,
            "optic_nerve",
            "oculomotor_nerve",
            "trochlear_nerve",
            "ophthalmic_nerve",
            "frontal_nerve",
            "lacrimal_nerve",
            "nasociliary_nerve",
            "ciliary_ganglion",
            "lacrimal_gland",
          ]),
          { width: 1000 },
        ),
      },
      {
        name: "tear_system",
        spec: spec(
          "The left eye's tear system, from the front",
          "front",
          bp3dParts(bp, [
            ...ball,
            "upper_tarsal_plate",
            "lower_tarsal_plate",
            "lacrimal_gland",
            "lacrimal_lake",
            "lacrimal_canaliculus",
            "lacrimal_sac",
            "nasolacrimal_duct",
          ]),
          { width: 1000 },
        ),
      },
    ];
    // The Atlas's eye: the front of the eye cut through its middle, and
    // the back of the eye as a doctor sees it through the pupil.
    const front = [
      "cornea",
      "aqueous_humor",
      "iris",
      "lens",
      "zonule",
      "ciliary_body",
      "trabecular_meshwork",
      "schlemms_canal",
      "limbus",
      "sclera",
      "conjunctiva",
      "vitreous",
      "retina",
      "choroid",
    ];
    const frontParts = await hraParts(ctx, hra, front);
    figures.push({
      name: "eye_front_inside",
      spec: {
        title:
          "The front of the eye, cut through its middle: where its fluid drains",
        view: "left",
        glb: HRA_EYE,
        width: 1000,
        clip: { parts: ["cornea", "lens", "ciliary_body"], margin: 2.5 },
        cut: { parts: front, at: 0.5 },
        parts: frontParts,
      },
    });
    figures.push({
      name: "eye_focus",
      spec: {
        title:
          "How the eye focuses, near and far, cut through its middle: the ciliary muscle, the fibers and the lens changing shape",
        view: "left",
        glb: HRA_EYE,
        width: 1000,
        clip: { parts: ["cornea", "lens", "ciliary_body"], margin: 2.5 },
        // Cut faces alone, of what would fill the gap the fibers cross
        // from its far side: the muscle would seem to hold the lens.
        cut: {
          parts: front,
          at: 0.5,
          edge: ["ciliary_body", "choroid", "retina"],
        },
        motion: "eye_focus",
        parts: frontParts.map((p) =>
          p.key === "zonule" ? { ...p, system: "zonule" } : p,
        ),
        lacks: ["the pupil narrowing, as it does when the eye looks near"],
      },
    });
    figures.push({
      name: "eye_pupil",
      spec: {
        title:
          "The pupil in bright light and in the dark, from the front: the iris opens and closes it",
        view: "front",
        glb: HRA_EYE,
        width: 1000,
        clip: { parts: ["sclera"], margin: 1 },
        motion: "pupil_opens",
        parts: await hraParts(ctx, hra, ["iris", "pupil", "limbus", "sclera"]),
        lacks: [
          "the iris's two muscles, the ring that closes the pupil and the spokes that open it",
          "the eyelids",
        ],
      },
    });
    figures.push({
      name: "eye_angle",
      spec: {
        title:
          "The eye's drainage angle, where the cornea meets the iris, cut through its top",
        view: "left",
        glb: HRA_EYE,
        width: 1000,
        // The top of the front of the eye, from the cornea back past the
        // ciliary body.
        clip: {
          parts: ["cornea", "lens", "ciliary_body"],
          margin: 0.5,
          window: [0.05, 0, 0.9, 0.36],
        },
        cut: { parts: front, at: 0.5 },
        parts: frontParts,
      },
    });
    const back = [
      "retina",
      "macula",
      "fovea",
      "optic_disc",
      "choroid",
      "sclera",
    ];
    figures.push({
      name: "retina",
      spec: {
        title:
          "The back of the eye (the retina), as a doctor sees it through the pupil",
        view: "front",
        glb: HRA_EYE,
        width: 1000,
        clip: { parts: ["retina"], margin: 1 },
        // Everything in front of the back of the eye is taken away.
        cut: { parts: ["sclera", "choroid", "retina"], at: 0.75 },
        parts: await hraParts(ctx, hra, back),
      },
    });
    return figures;
  },
  leftOut: [
    [
      /(^|of )right /,
      "the right eye is the left's mirror in the model; the eye is drawn from the left",
    ],
    [
      /\(right\)$/,
      "the Atlas's right eye is its left's mirror; its figures draw the left",
    ],
    [/check ligament/, "thin bands round the muscles, hidden behind them"],
  ],
  unnamed: { trabecular_meshwork: "FMA has no trabecular meshwork" },
};
