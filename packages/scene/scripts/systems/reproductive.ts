/**
 * The reproductive organs (scripts/systems.ts).
 *
 * BodyParts3D is one man's body: it holds the male organs, and its
 * trees file them under no reproductive system, so the census starts
 * from their own kinds (testis, epididymis, deferent duct …). The
 * female organs come from the Human Reference Atlas's female body
 * (Visible Human female), whose uterus, uterine tubes, ovaries, pelvis
 * and mammary glands share that body's one frame; its prostate is the
 * male body's, by zone. Each figure is drawn from one source, as its
 * title and credit say.
 */

import type { PartSpec, View } from "../anatomy.ts";
import type { Context, Figure, Side, Structure, System } from "./common.ts";
import {
  fmaByLabel,
  modelStructures,
  partOf,
  structuresUnder,
} from "./common.ts";

const PROSTATE = "hra-prostate-male/3d-vh-m-prostate.glb";
const UTERUS = "hra-uterus-female/3d-vh-f-uterus.glb";
const OVARY = (s: Side) => `hra-ovary-female-${s}/3d-vh-f-ovary-${s[0]}.glb`;
const TUBE = (s: Side) =>
  `hra-fallopian-tube-female-${s}/3d-vh-f-fallopian-tube-${s[0]}.glb`;
const PELVIS = "hra-pelvis-female/3d-vh-f-pelvis.glb";
const BREAST = (s: Side) =>
  `hra-mammary-gland-female-${s}/3d-vh-f-mammary-gland-${s[0]}.glb`;
const MODELS = [
  PROSTATE,
  UTERUS,
  OVARY("right"),
  OVARY("left"),
  TUBE("right"),
  TUBE("left"),
  BREAST("right"),
  BREAST("left"),
];

/** BodyParts3D's male organs, by the kinds its is-a tree gives them. */
const MALE_KINDS = [
  "testis",
  "epididymis",
  "deferent duct",
  "seminal vesicle",
  "prostate",
  "corpus cavernosum of penis",
  "corpus spongiosum of penis",
  "glans penis",
  "dorsal artery of penis",
  "superficial dorsal vein of penis",
  "testicular artery",
  "testicular vein",
];

const capital = (s: string) =>
  s === "" ? s : `${s[0]!.toUpperCase()}${s.slice(1)}`;

function maleParts(
  male: readonly Structure[],
  bones: readonly Structure[],
  urethra: readonly Structure[],
  view: "front" | "left",
): PartSpec[] {
  const both = view === "front";
  const sided = (
    key: string,
    name: string,
    system: string,
    kind: string,
  ): PartSpec[] => {
    const of = male.filter((s) => s.kind === kind);
    if (!both) {
      return [
        partOf(
          key,
          name,
          system,
          of.filter((s) => s.side !== "right"),
        ),
      ];
    }
    return (["right", "left"] as const).map((side) =>
      partOf(
        `${side}_${key}`,
        `${capital(side)} ${name[0]!.toLowerCase()}${name.slice(1)}`,
        system,
        of.filter((s) => s.side === side),
      ),
    );
  };
  const one = (key: string, name: string, system: string, kinds: string[]) =>
    partOf(
      key,
      name,
      system,
      male.filter((s) => kinds.includes(s.kind)),
    );
  return [
    ...sided("testis", "Testicle (testis)", "gonad", "testis"),
    ...sided("epididymis", "Epididymis", "duct", "epididymis"),
    ...sided(
      "vas_deferens",
      "Vas deferens (sperm duct)",
      "duct",
      "deferent duct",
    ),
    ...sided("seminal_vesicle", "Seminal vesicle", "gland", "seminal vesicle"),
    one("prostate", "Prostate", "prostate", ["prostate"]),
    one(
      "corpus_cavernosum",
      "Corpus cavernosum (the penis's erectile body)",
      "erectile",
      ["corpus cavernosum of penis"],
    ),
    one(
      "corpus_spongiosum",
      "Corpus spongiosum (around the urethra)",
      "erectile_spongy",
      ["corpus spongiosum of penis"],
    ),
    one("glans", "Glans (head of the penis)", "erectile_spongy", [
      "glans penis",
    ]),
    partOf("urethra", "Urethra", "urinary", urethra),
    ...(both
      ? (["right", "left"] as const).map((side) =>
          partOf(
            `${side}_hip_bone`,
            `${capital(side)} hip bone`,
            "bone",
            bones.filter((b) => b.kind === "hip bone" && b.side === side),
          ),
        )
      : [
          partOf(
            "hip_bone",
            "Hip bone",
            "bone",
            bones.filter((b) => b.kind === "hip bone" && b.side !== "right"),
          ),
        ]),
    partOf(
      "sacrum",
      "Sacrum",
      "bone",
      bones.filter((b) => b.kind === "sacrum"),
      both ? {} : { half: "left" },
    ),
  ];
}

// ----- The Human Reference Atlas -----------------------------------------------

/**
 * Each Atlas node's FMA label, by its term; null where FMA has none.
 * "{Side}"/"{side}" take the node's side.
 */
const LABEL: Readonly<Record<string, string | null>> = {
  "vas deferens": "{Side} deferent duct",
  "seminal vesicle": "Seminal vesicle",
  "ejaculatory duct": "Ejaculatory duct",
  "prostatic utricle": "Prostatic utricle",
  "seminal colliculus": "Seminal colliculus",
  "prostate duct": "Prostatic duct",
  "apex of prostate": "Apex of prostate",
  "base of prostate": "Base of prostate",
  "peripheral zone of prostate": "Peripheral zone of prostate",
  "transition zone of prostate": "Transition zone of prostate",
  "central zone of prostate": "Central zone of prostate",
  "anterior fibromuscular stroma": "Anterior fibromuscular stroma of prostate",
  "body of uterus": "Body of uterus",
  "fundus of uterus": "Fundus of uterus",
  cornua: "Uterine horn",
  "lower uterine segment": "Lower uterine segment",
  "posterior wall of uterus": "Posterior wall of uterus",
  "anterior wall of uterus": "Anterior wall of uterus",
  cervix: "Cervix of uterus",
  "internal cervical os": "Internal cervical os",
  "external cervical os": "External cervical os",
  "cervicovaginal junction": null,
  "abdominal ostium of uterine tube": "Abdominal ostium of uterine tube",
  "left ovary": "Left ovary",
  "right ovary": "Right ovary",
  "uterine tube infundibulum": "Infundibulum of {side} uterine tube",
  "fibria of uterine tube": "Fimbria of {side} uterine tube",
  "isthmus of fallopian tube": "Isthmus of {side} uterine tube",
  "ampulla of uterine tube": "Ampulla of {side} uterine tube",
  fat: "Lobular fat of {side} breast",
  "areolar tubercles": "Areolar gland",
  nipple: "{Side} nipple",
  areola: "{Side} areola",
  "mammary lobes": "Set of lobes of mammary gland",
  "main lactiferous ducts": "Lactiferous duct",
  "main lactiferous sinuses": "Lactiferous sinus",
  "suspensory ligaments": "Suspensory ligament of breast",
  "ilium compact bone": "{Side} ilium",
  "ischium compact bone": "{Side} ischium",
  "pubis compact bone": "{Side} pubis",
  sacrum: "Sacrum",
  coccyx: "Coccyx",
};

/** A node's FMA label, its side put in. */
function labelOf(s: Structure): string | null {
  const l = LABEL[s.kind];
  if (l === undefined || l === null) {
    return null;
  }
  const side = s.side ?? "";
  return l.replace("{Side}", capital(side)).replace("{side}", side).trim();
}

/** The parts an Atlas figure draws, each with its nodes' FMA concepts. */
async function atlasParts(
  ctx: Context,
  rows: readonly {
    readonly key: string;
    readonly name: string;
    readonly system: string;
    readonly of: readonly Structure[];
  }[],
): Promise<PartSpec[]> {
  const labels = rows.flatMap((r) => r.of.map(labelOf));
  const ids = await fmaByLabel(
    ctx.data,
    labels.filter((l): l is string => l !== null),
  );
  return rows.map((r) =>
    partOf(r.key, r.name, r.system, r.of, {
      fma: [
        ...new Set(
          r.of
            .map(labelOf)
            .map((l) => (l === null ? undefined : ids.get(l)))
            .filter((x): x is string => typeof x === "string"),
        ),
      ],
    }),
  );
}

/** The female pelvis's bones, compact bone only (the spongy is inside). */
function pelvisBones(
  pelvis: readonly Structure[],
  sides: readonly Side[],
): { key: string; name: string; system: string; of: Structure[] }[] {
  const hip = (side: Side) => ({
    key: sides.length === 1 ? "hip_bone" : `${side}_hip_bone`,
    name: sides.length === 1 ? "Hip bone" : `${capital(side)} hip bone`,
    system: "bone",
    of: pelvis.filter(
      (s) =>
        s.side === side && /^(ilium|ischium|pubis) compact bone$/.test(s.kind),
    ),
  });
  return [
    ...sides.map(hip),
    {
      key: "sacrum",
      name: "Sacrum",
      system: "bone",
      of: pelvis.filter((s) => s.kind === "sacrum"),
    },
    {
      key: "coccyx",
      name: "Tailbone (coccyx)",
      system: "bone",
      of: pelvis.filter((s) => s.kind === "coccyx"),
    },
  ];
}

export const SYSTEM: System = {
  name: "reproductive",
  title: "The reproductive organs",
  regions: ["pelvis"],
  systems: ["reproductive"],
  census(ctx) {
    return [
      ...structuresUnder(ctx, MALE_KINDS),
      ...MODELS.flatMap((m) => modelStructures(ctx.data, m)),
    ];
  },
  async figures(ctx, all) {
    const male = all.filter((s) => s.source === "bodyparts3d");
    const bones = structuresUnder(ctx, ["hip bone", "sacrum"]);
    const urethra = structuresUnder(ctx, ["urethra"]);
    const at = (model: string) => all.filter((s) => s.model === model);
    const node = (model: string, kinds: readonly string[], side?: Side) =>
      at(model).filter(
        (s) =>
          kinds.includes(s.kind) && (side === undefined || s.side === side),
      );
    const figures: Figure[] = [];

    // The male organs, BodyParts3D's.
    for (const [suffix, view, how] of [
      ["", "front", "from the front"],
      ["_side", "left", "from the left side"],
    ] as const) {
      const parts = maleParts(male, bones, urethra, view);
      figures.push({
        name: `male_reproductive${suffix}`,
        spec: {
          title: `The male reproductive organs, ${how}`,
          view,
          width: 1000,
          ...(view === "left" ? { midline: -0.6556 } : {}),
          clip: {
            parts: parts
              .map((p) => p.key)
              .filter((k) => !/hip_bone|sacrum/.test(k)),
            margin: 25,
          },
          parts,
        },
      });
    }

    // The prostate by zone, the Atlas's male body.
    const zones = (sides: readonly Side[] | null) => {
      const zone = (key: string, name: string, system: string, kind: string) =>
        sides === null
          ? [{ key, name, system, of: node(PROSTATE, [kind]) }]
          : sides.map((side) => ({
              key: `${side}_${key}`,
              name: `${capital(side)} ${name[0]!.toLowerCase()}${name.slice(1)}`,
              system,
              of: node(PROSTATE, [kind], side),
            }));
      return [
        ...zone(
          "peripheral_zone",
          "Peripheral zone (where most cancers start)",
          "zone_peripheral",
          "peripheral zone of prostate",
        ),
        ...zone(
          "transition_zone",
          "Transition zone (which grows with age)",
          "zone_transition",
          "transition zone of prostate",
        ),
        ...zone(
          "central_zone",
          "Central zone",
          "zone_central",
          "central zone of prostate",
        ),
        ...zone(
          "anterior_stroma",
          "Anterior fibromuscular stroma",
          "ligament",
          "anterior fibromuscular stroma",
        ),
        {
          key: "urethra_crest",
          name: "Seminal colliculus (on the urethra's floor)",
          system: "urinary",
          of: node(PROSTATE, ["seminal colliculus", "prostatic utricle"]),
        },
        {
          key: "ejaculatory_ducts",
          name: "Ejaculatory ducts",
          system: "duct",
          of: node(PROSTATE, ["ejaculatory duct"]),
        },
        {
          key: "seminal_vesicles",
          name: "Seminal vesicles",
          system: "gland",
          of: node(PROSTATE, ["seminal vesicle"]),
        },
        ...(["right", "left"] as const).map((side) => ({
          key: `${side}_vas_deferens`,
          name: `${capital(side)} vas deferens (sperm duct)`,
          system: "duct",
          of: node(PROSTATE, ["vas deferens"], side),
        })),
      ];
    };
    const prostate =
      (
        name: string,
        title: string,
        view: View,
        sides: readonly Side[] | null,
        cut?: number,
      ) =>
      async (): Promise<Figure> => {
        const parts = await atlasParts(ctx, zones(sides));
        return {
          name,
          spec: {
            title,
            view,
            width: 1000,
            glb: PROSTATE,
            clip: { parts: parts.map((p) => p.key), margin: 3 },
            ...(cut === undefined
              ? {}
              : {
                  cut: {
                    parts: parts
                      .map((p) => p.key)
                      .filter((k) => !/vas_deferens|seminal_vesicles/.test(k)),
                    at: cut,
                    drop: parts
                      .map((p) => p.key)
                      .filter((k) => /vas_deferens|seminal_vesicles/.test(k)),
                  },
                }),
            parts,
            regions: ["pelvis"],
            systems: ["reproductive"],
          },
        };
      };
    figures.push(
      await prostate(
        "prostate",
        "The prostate by zone, from the front",
        "front",
        ["right", "left"],
      )(),
      await prostate(
        "prostate_side",
        "The prostate by zone, from the left side",
        "left",
        null,
      )(),
      await prostate(
        "prostate_inside",
        "The prostate's zones, cut across from above, its front up",
        "top",
        ["right", "left"],
        0.5,
      )(),
    );

    // The female organs, the Atlas's female body, on its pelvis.
    const pelvis = modelStructures(ctx.data, PELVIS);
    const female = (sides: readonly Side[]) => [
      {
        key: "uterus",
        name: "Uterus (womb)",
        system: "uterus",
        of: node(UTERUS, [
          "body of uterus",
          "fundus of uterus",
          "cornua",
          "lower uterine segment",
          "anterior wall of uterus",
          "posterior wall of uterus",
        ]),
      },
      {
        key: "cervix",
        name: "Cervix (neck of the womb)",
        system: "cervix",
        of: node(UTERUS, [
          "cervix",
          "internal cervical os",
          "external cervical os",
          "cervicovaginal junction",
        ]),
      },
      ...sides.flatMap((side) => [
        {
          key: sides.length === 1 ? "ovary" : `${side}_ovary`,
          name: sides.length === 1 ? "Ovary" : `${capital(side)} ovary`,
          system: "gonad",
          of: at(OVARY(side)),
        },
        {
          key: sides.length === 1 ? "fallopian_tube" : `${side}_fallopian_tube`,
          name:
            sides.length === 1
              ? "Fallopian tube (uterine tube)"
              : `${capital(side)} fallopian tube`,
          system: "tube",
          of: at(TUBE(side)),
        },
      ]),
      // From the side, the hip bone stands in front of the organs, and
      // the sacrum alone floats: the side view draws the organs alone.
      ...(sides.length === 2 ? pelvisBones(pelvis, sides) : []),
    ];
    for (const [suffix, view, how, sides] of [
      ["", "front", "from the front", ["right", "left"]],
      ["_side", "left", "from the left side", ["left"]],
    ] as const) {
      const parts = await atlasParts(ctx, female(sides));
      figures.push({
        name: `female_reproductive${suffix}`,
        spec: {
          title:
            sides.length === 2
              ? `The female reproductive organs in the pelvis, ${how}`
              : `The uterus, left tube and ovary, ${how}`,
          view,
          width: 1000,
          glb: [
            UTERUS,
            ...sides.flatMap((s) => [OVARY(s), TUBE(s)]),
            ...(sides.length === 2 ? [PELVIS] : []),
          ],
          // The whole pelvis: a box round the organs cuts its bones square.
          clip: { parts: parts.map((p) => p.key), margin: 4 },
          parts,
        },
      });
    }

    // The uterus cut down its middle, the cervix's canal and its walls.
    {
      const rows = [
        {
          key: "fundus",
          name: "Fundus (top of the womb)",
          system: "uterus",
          of: node(UTERUS, ["fundus of uterus"]),
        },
        {
          key: "body_of_uterus",
          name: "Body of the womb",
          system: "uterus",
          of: node(UTERUS, ["body of uterus", "cornua"]),
        },
        {
          key: "lower_uterine_segment",
          name: "Lower uterine segment",
          system: "uterus_lower",
          of: node(UTERUS, ["lower uterine segment"]),
        },
        {
          key: "cervix",
          name: "Cervix (neck of the womb)",
          system: "cervix",
          of: node(UTERUS, ["cervix", "cervicovaginal junction"]),
        },
        {
          key: "internal_os",
          name: "Internal os (the cervix's inner opening)",
          system: "os",
          of: node(UTERUS, ["internal cervical os"]),
        },
        {
          key: "external_os",
          name: "External os (the cervix's opening to the vagina)",
          system: "os",
          of: node(UTERUS, ["external cervical os"]),
        },
      ];
      const parts = await atlasParts(ctx, rows);
      figures.push({
        name: "uterus_inside",
        spec: {
          title: "The uterus cut down its middle, from the left side",
          view: "left",
          width: 1000,
          glb: UTERUS,
          clip: { parts: parts.map((p) => p.key), margin: 3 },
          cut: { parts: parts.map((p) => p.key), at: 0.5 },
          parts,
        },
      });
    }

    // The left breast, front and cut through its nipple.
    {
      const rows = [
        {
          key: "fat",
          name: "Fat",
          system: "fat",
          of: node(BREAST("left"), ["fat"]),
        },
        {
          key: "lobes",
          name: "Milk-making lobes (mammary lobes)",
          system: "breast_lobe",
          of: node(BREAST("left"), ["mammary lobes"]),
        },
        {
          key: "milk_ducts",
          name: "Milk ducts (lactiferous ducts)",
          system: "milk_duct",
          of: node(BREAST("left"), [
            "main lactiferous ducts",
            "main lactiferous sinuses",
          ]),
        },
        {
          key: "suspensory_ligaments",
          name: "Suspensory ligaments",
          system: "ligament",
          of: node(BREAST("left"), ["suspensory ligaments"]),
        },
        {
          key: "areola",
          name: "Areola",
          system: "areola",
          of: node(BREAST("left"), ["areola", "areolar tubercles"]),
        },
        {
          key: "nipple",
          name: "Nipple",
          system: "nipple",
          of: node(BREAST("left"), ["nipple"]),
        },
      ];
      const parts = await atlasParts(ctx, rows);
      const keys = parts.map((p) => p.key);
      // From the front, the fat hides the glands: it is taken away.
      const front = parts.filter((p) => p.key !== "fat");
      figures.push(
        {
          name: "breast",
          spec: {
            title:
              "The left breast's milk glands and ducts, from the front, its fat taken away",
            view: "front",
            width: 1000,
            glb: BREAST("left"),
            clip: { parts: keys, margin: 4 },
            parts: front,
            regions: ["thorax"],
          },
        },
        {
          name: "breast_inside",
          spec: {
            title:
              "Inside the left breast, cut down its middle, from the left side",
            view: "left",
            width: 1000,
            glb: BREAST("left"),
            clip: { parts: keys, margin: 4 },
            // The nipple and areola stand whole at the front.
            cut: {
              parts: keys.filter((k) => k !== "nipple" && k !== "areola"),
              at: 0.5,
            },
            parts,
            regions: ["thorax"],
          },
        },
      );
    }
    return figures;
  },
  leftOut: [
    [
      /^(fat|areolar tubercles|nipple|areola|mammary lobes|main lactiferous ducts|main lactiferous sinuses|suspensory ligaments) \(right\)$/,
      "the right breast; the breast is drawn from the left",
    ],
    [
      /artery|vein/,
      "the penis's and testicles' vessels, thin and behind the organs, left to a figure of vessels",
    ],
    [/spongy bone/, "inside the compact bone"],
    [
      /^(apex|base) of prostate$/,
      "the prostate's top and bottom, drawn as its zones",
    ],
    [/^prostate duct/, "inside the zones"],
    [/abdominal ostium/, "the tube's opening, drawn as the tube's end"],
  ],
};
