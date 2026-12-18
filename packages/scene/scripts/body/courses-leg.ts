/**
 * The courses of the leg's nerves (scripts/body/nerves.ts), each through
 * landmarks found on the meshes (landmarks.ts): the sciatic nerve and
 * its roots, the tibial, the fibular nerves, the femoral and the
 * saphenous.
 */

import type { Course, CourseRun, Landmark } from "../course.ts";
import type { Body } from "./landmarks.ts";
import { mark, mid } from "./landmarks.ts";

const WIKI = "https://en.wikipedia.org/wiki";
const TMA = "https://teachmeanatomy.info";

/** The mouth of one of the sacrum's front foramina, in from its face. */
export function foramen(body: Body, n: 1 | 2 | 3): Landmark {
  const z = body.up("sacrum", { 1: 0.68, 2: 0.6, 3: 0.5 }[n]);
  const middle = body.face("sacrum", [-0.66, 0, z], "before");
  return mark(
    body,
    `out of the sacrum's ${["first", "second", "third"][n - 1]} front foramen`,
    body.hollow("sacrum", body.off(middle, { behind: 6 }), "lateral", true),
  );
}

const LUMBAR = ["first", "second", "third", "fourth", "fifth"] as const;

/**
 * Where a lumbar root leaves: just under its vertebra's pedicle, behind
 * the vertebra's body, above the disk.
 */
export function underPedicle(body: Body, n: number, out = 20): Landmark {
  const name = `${LUMBAR[n - 1]} lumbar vertebra`;
  const disk = `intervertebral disk of ${name}`;
  const back = body.tip(disk, "behind")[1];
  // The pedicle's lowest, all the way across it: the root goes under it
  // all, and a mesh folded on itself shows no face on some lines.
  const z: number[] = [];
  for (let x = 14; x <= out; x += 1) {
    try {
      z.push(
        body.underside(
          name,
          body.off([-0.66, back, 0], { lateral: x, behind: 5 }),
        )[2],
      );
    } catch {
      continue;
    }
  }
  if (z.length === 0) {
    throw new Error(`${name} has no pedicle`);
  }
  const under = Math.min(...z) - 5;
  // Behind the body and the disk, in front of the joint with the next.
  const next = n === 5 ? "sacrum" : `${LUMBAR[n]} lumbar vertebra`;
  const at = body.off(
    body.canal(
      [name, disk, next],
      body.off([-0.66, back, under], { lateral: out }),
    ),
    { behind: 4 },
  );
  return mark(body, `the foramen under the ${name}'s pedicle`, at);
}

/** The sciatic nerve, from where its roots meet to where it divides. */
export function sciatic(body: Body): Course {
  const femur = "{side} femur";
  const front = body.up("{side} piriformis", 0.66);
  const meet = body.off(
    body.face(
      "{side} piriformis",
      body.off([-0.66, 0, front], { lateral: 44 }),
      "before",
    ),
    { before: 4 },
  );
  const notchAt = body.off([-0.66, 0, 0], { lateral: 63 })[0];
  const under = body.off(
    body.gap("{side} piriformis", "{side} gemellus superior", "x", notchAt),
    { behind: 1 },
  );
  // Between the sitting bone and the greater trochanter, nearer the bone.
  const low = body.up("{side} quadratus femoris", 0.5);
  const x = mid(
    body.edge("{side} hip bone", "z", low, "lateral"),
    body.edge(femur, "z", low, "lateral"),
    0.3,
  );
  const gemelli = body.up("{side} gemellus superior", 0.25);
  const upper = mid(under, x, 0.45);
  const behind = (p: readonly [number, number, number], z: number) => {
    const faces = [
      "{side} gemellus superior",
      "{side} obturator internus",
      "{side} gemellus inferior",
      "{side} hip bone",
    ].flatMap((t) => {
      try {
        return [body.face(t, [p[0], p[1], z], "behind")];
      } catch {
        return [];
      }
    });
    return faces.reduce((m, q) => (q[1] > m[1] ? q : m));
  };
  // In front of the biceps, beside where the semimembranosus meets it.
  const parting = body.gap(
    "long head of {side} biceps femoris",
    "{side} semimembranosus",
    "z",
    body.up(femur, 0.25),
  );
  const apex = body.off(
    body.face(
      "long head of {side} biceps femoris",
      body.off(parting, { lateral: 7 }),
      "before",
    ),
    { before: 4 },
  );
  const line: Landmark[] = [
    mark(body, "where its roots meet, on the front of the piriformis", meet, {
      before: ["{side} piriformis"],
    }),
    mark(
      body,
      "out through the greater sciatic foramen, under the piriformis and over the superior gemellus",
      under,
      { below: ["{side} piriformis"], above: ["{side} gemellus superior"] },
    ),
    mark(
      body,
      "on the back of the gemelli and the obturator internus",
      body.off(behind(upper, gemelli), { behind: 4 }),
      { before: ["{side} gluteus maximus"] },
    ),
    mark(
      body,
      "on the back of the quadratus femoris, between the sitting bone and the greater trochanter",
      body.off(
        body.face("{side} quadratus femoris", [x[0], x[1], low], "behind"),
        { behind: 4 },
      ),
      {
        behind: ["{side} quadratus femoris"],
        before: ["{side} gluteus maximus"],
        lateral: ["{side} hip bone"],
      },
    ),
    ...[0.71, 0.5].map((f) =>
      mark(
        body,
        `${f === 0.71 ? "high" : "halfway down"} in the thigh, between the adductor magnus and the long head of the biceps`,
        body.gap(
          "{side} adductor magnus",
          "long head of {side} biceps femoris",
          "z",
          body.up(femur, f),
        ),
        {
          before: ["long head of {side} biceps femoris"],
          behind: ["{side} adductor magnus"],
        },
      ),
    ),
    mark(
      body,
      "where it divides, at the top of the hollow behind the knee, between the biceps and the semimembranosus",
      apex,
      {
        before: ["long head of {side} biceps femoris"],
        lateral: ["{side} semimembranosus"],
      },
    ),
  ];
  return {
    after: [`${WIKI}/Sciatic_nerve`, `${TMA}/lower-limb/nerves/sciatic-nerve/`],
    runs: [{ through: line, width: 14, end: 11, flat: 0.45 }],
  };
}

const last = (c: Course) => c.runs[0]!.through[c.runs[0]!.through.length - 1]!;
const first = (c: Course) => c.runs[0]!.through[0]!;

/** The L4 to S3 roots by their keys, each to where they meet as the sciatic nerve. */
export function sciaticRoots(
  body: Body,
  nerve: Course,
): Record<string, Course> {
  const to = first(nerve);
  const trunk = body.off(
    body.face(
      "sacrum",
      body.off([-0.66, 0, body.up("sacrum", 0.78)], { lateral: 40 }),
      "before",
    ),
    { before: 4 },
  );
  const ala = mark(
    body,
    "the lumbosacral trunk, over the sacrum's wing",
    trunk,
    { before: ["sacrum"] },
  );
  const course = (run: CourseRun): Course => ({
    after: [`${WIKI}/Sciatic_nerve`, `${TMA}/lower-limb/nerves/sciatic-nerve/`],
    runs: [run],
  });
  return {
    l5_root: course({
      through: [
        underPedicle(body, 5),
        mark(
          body,
          "down in front of the sacrum, at the root of its wing",
          body.off(
            body.face(
              "sacrum",
              body.off([-0.66, 0, body.up("sacrum", 0.86)], { lateral: 28 }),
              "before",
            ),
            { before: 6 },
          ),
          { before: ["sacrum"] },
        ),
        ala,
        mark(
          body,
          "over the brim of the pelvis, down the front of the sacrum",
          body.off(
            body.face(
              "sacrum",
              body.off([-0.66, 0, body.up("sacrum", 0.67)], { lateral: 40 }),
              "before",
            ),
            { before: 4 },
          ),
          { before: ["sacrum"] },
        ),
        to,
      ],
      width: 6,
    }),
    l4_root: course({
      through: [
        underPedicle(body, 4),
        mark(
          body,
          "in front of the fifth lumbar vertebra's transverse process",
          body.off(
            body.face(
              "fifth lumbar vertebra",
              body.off([-0.66, 0, body.up("fifth lumbar vertebra", 0.6)], {
                lateral: 36,
              }),
              "before",
            ),
            { before: 4 },
          ),
          { before: ["fifth lumbar vertebra"] },
        ),
        ala,
      ],
      width: 4,
    }),
    ...Object.fromEntries(
      ([1, 2, 3] as const).map((n) => [
        `s${n}_root`,
        course({
          through: [foramen(body, n), to],
          width: n === 1 ? 6 : n === 2 ? 4.5 : 3.5,
        }),
      ]),
    ),
  };
}

/** The tibial nerve, from the sciatic's division to the inner ankle. */
export function tibial(body: Body, sciaticNerve: Course): Course {
  const tibia = "{side} tibia";
  const beside = (share: number, is: string) => {
    const z = body.up(tibia, share);
    return mark(
      body,
      is,
      body.off(body.center("{side} posterior tibial artery", "z", z), {
        lateral: 5,
        behind: share > 0.5 ? -1 : 1,
      }),
      { lateral: ["{side} posterior tibial artery"] },
    );
  };
  const knee = body.up("{side} femur", 0.155);
  return {
    after: [`${WIKI}/Tibial_nerve`, `${TMA}/lower-limb/nerves/tibial-nerve/`],
    runs: [
      {
        through: [
          last(sciaticNerve),
          mark(
            body,
            "in the hollow behind the knee, behind the popliteal vessels",
            body.off(body.center("{side} popliteal vein", "z", knee), {
              behind: 7,
              medial: 4,
            }),
            { behind: ["{side} popliteal vein", "{side} femur"] },
          ),
          mark(
            body,
            "behind the knee joint, between the two heads of the gastrocnemius",
            body.off(
              body.center("{side} popliteal artery", "z", body.up(tibia, 0.97)),
              { medial: 5, behind: 8 },
            ),
            { behind: [tibia] },
          ),
          mark(
            body,
            "behind the popliteus, in front of the soleus's arch",
            body.gap(
              "{side} popliteus",
              "{side} plantaris",
              "z",
              body.up(tibia, 0.86),
            ),
            { behind: ["{side} popliteus"] },
          ),
          beside(
            0.67,
            "deep to the soleus, to the outer side of the posterior tibial artery",
          ),
          beside(0.36, "halfway down the calf, beside the artery"),
          beside(0.12, "above the ankle, beside the artery"),
          mark(
            body,
            "behind the inner ankle, between the artery and the flexor hallucis longus",
            body.gap(
              "{side} posterior tibial artery",
              "{side} flexor hallucis longus",
              "z",
              body.up(tibia, 0.005),
            ),
            { behind: ["{side} talus"] },
          ),
        ],
        width: 8,
        end: 4.5,
      },
    ],
  };
}

/** The common fibular nerve, from the sciatic's division to the fibula's neck. */
export function commonFibular(body: Body, sciaticNerve: Course): Course {
  const fibula = "{side} fibula";
  const biceps = "long head of {side} biceps femoris";
  const neck = body.up(fibula, 0.905);
  const turn = body.up(fibula, 0.93);
  const outer = body.edge(fibula, "z", turn, "lateral");
  const round = body.off(
    [outer[0], body.edge(fibula, "z", turn, "behind")[1], turn],
    { lateral: 1, before: 3 },
  );
  return {
    after: [
      `${WIKI}/Common_fibular_nerve`,
      `${TMA}/lower-limb/nerves/common-fibular-nerve/`,
    ],
    runs: [
      {
        through: [
          last(sciaticNerve),
          mark(
            body,
            "down the inner edge of the biceps",
            body.off(
              body.edge(biceps, "z", body.up("{side} femur", 0.13), "medial"),
              { medial: 0.5, before: 2 },
            ),
            { medial: [biceps] },
          ),
          mark(
            body,
            "over the outer head of the gastrocnemius, beside the biceps's tendon",
            body.off(
              body.gap(
                biceps,
                "lateral head of {side} gastrocnemius",
                "z",
                body.up("{side} tibia", 0.99),
              ),
              { medial: 3, behind: 3 },
            ),
          ),
          mark(
            body,
            "behind the fibula's head",
            body.off(body.edge(fibula, "z", body.up(fibula, 0.955), "behind"), {
              behind: 3,
              lateral: 3,
            }),
            { behind: [fibula] },
          ),
          mark(body, "turning outward round the fibula's neck", round),
          mark(
            body,
            "around the outer side of the fibula's neck",
            body.off(body.edge(fibula, "z", neck, "lateral"), { lateral: 2.5 }),
            { lateral: [fibula] },
          ),
        ],
        width: 6,
        end: 5,
        flat: 0.7,
      },
    ],
  };
}

/** The deep fibular nerve: into the front of the leg, with the anterior tibial artery. */
export function deepFibular(body: Body, common: Course): Course {
  const tibia = "{side} tibia";
  const artery = "{side} anterior tibial artery";
  const beside = (share: number, is: string, where: "lateral" | "before") =>
    mark(
      body,
      is,
      body.off(body.center(artery, "z", body.up(tibia, share)), {
        before: where === "before" ? 5 : 2.5,
        lateral: where === "before" ? 1 : 5,
      }),
      { [where]: [artery] },
    );
  const neck = body.up("{side} fibula", 0.86);
  return {
    after: [
      `${WIKI}/Deep_fibular_nerve`,
      `${TMA}/lower-limb/nerves/deep-fibular/`,
    ],
    runs: [
      {
        through: [
          last(common),
          mark(
            body,
            "forward, in front of the fibula",
            body.off(body.edge("{side} fibula", "z", neck, "before"), {
              before: 3,
            }),
            { before: ["{side} fibula"] },
          ),
          beside(
            0.67,
            "to the outer side of the anterior tibial artery",
            "lateral",
          ),
          beside(0.36, "down the shin, in front of the artery", "before"),
          // Texts part on its side of the artery at the ankle: it is laid in front.
          beside(0.05, "to the front of the ankle, with the artery", "before"),
        ],
        width: 3.5,
        end: 2.5,
      },
    ],
  };
}

/** The superficial fibular nerve: down the outer side of the leg. */
export function superficialFibular(body: Body, common: Course): Course {
  const tibia = "{side} tibia";
  return {
    after: [
      `${WIKI}/Superficial_fibular_nerve`,
      `${TMA}/lower-limb/nerves/superficial-fibular-nerve/`,
    ],
    runs: [
      {
        through: [
          last(common),
          ...(
            [
              [0.67, "{side} fibularis longus"],
              [0.4, "{side} fibularis brevis"],
            ] as const
          ).map(([share, muscle]) =>
            mark(
              body,
              `between the ${muscle.replace("{side} ", "")} and the extensor digitorum longus`,
              body.off(
                body.gap(
                  muscle,
                  "{side} extensor digitorum longus",
                  "z",
                  body.up(tibia, share),
                ),
                { lateral: 2.5 },
              ),
              { lateral: ["{side} extensor digitorum longus"] },
            ),
          ),
          mark(
            body,
            "under the skin, in front of the outer ankle",
            body.off(
              body.edge(
                "{side} extensor digitorum longus",
                "z",
                body.up(tibia, 0.08),
                "before",
              ),
              { before: 3, lateral: 2 },
            ),
            { before: ["{side} extensor digitorum longus"] },
          ),
        ],
        width: 3.5,
        end: 2.5,
      },
    ],
  };
}

/** The femoral nerve: out between the psoas and the iliacus, to the thigh. */
export function femoral(body: Body): Course {
  const psoas = "{side} psoas major";
  const iliacus = "{side} iliacus";
  const groove = (z: number) => body.gap(psoas, iliacus, "z", z);
  const z = (share: number) => body.up("{side} hip bone", share);
  const inguinal = body.off(groove(z(0.36)), { before: 5 });
  const high = z(0.14);
  const split = mark(
    body,
    "where it divides, 4 cm into the thigh, to the outer side of the femoral artery",
    body.off(body.edge("{side} femoral artery", "z", high, "lateral"), {
      lateral: 6,
      behind: 2,
    }),
    { lateral: ["{side} femoral artery"] },
  );
  const toward = (muscle: string, share: number) =>
    mark(
      body,
      `to the ${muscle.replace("{side} ", "")}`,
      body.off(
        body.edge(muscle, "z", body.up("{side} femur", share), "medial"),
        { lateral: 2 },
      ),
    );
  return {
    after: [`${WIKI}/Femoral_nerve`, `${TMA}/lower-limb/nerves/femoral-nerve/`],
    runs: [
      {
        through: [
          mark(body, "out from the psoas's outer border", groove(z(0.66)), {
            lateral: [psoas],
          }),
          mark(
            body,
            "down the groove between the psoas and the iliacus",
            groove(z(0.5)),
            { lateral: [psoas], medial: [iliacus] },
          ),
          mark(
            body,
            "under the inguinal ligament, in front of the two muscles' groove",
            inguinal,
            { lateral: ["{side} external iliac artery"] },
          ),
          split,
        ],
        width: 8,
        end: 7,
        flat: 0.6,
      },
      {
        through: [split, toward("{side} rectus femoris", 0.78)],
        width: 3.5,
        end: 2,
      },
      {
        through: [split, toward("{side} vastus medialis", 0.62)],
        width: 3.5,
        end: 2,
      },
    ],
  };
}

/** The saphenous nerve: the femoral's skin branch, to the inner ankle. */
export function saphenous(body: Body, femoralNerve: Course): Course {
  const femur = "{side} femur";
  const tibia = "{side} tibia";
  const split = femoralNerve.runs[0]!.through[3]!;
  const artery = (share: number, by: { before: number; lateral?: number }) =>
    mark(
      body,
      share > 0.6
        ? "down the thigh beside the femoral artery"
        : "across the front of the artery, in the adductor canal",
      body.off(
        body.center("{side} femoral artery", "z", body.up(femur, share)),
        by,
      ),
    );
  const vein = (share: number, is: string) =>
    mark(
      body,
      is,
      body.off(
        body.center("{side} great saphenous vein", "z", body.up(tibia, share)),
        { before: 4 },
      ),
    );
  return {
    after: [
      `${WIKI}/Saphenous_nerve`,
      "https://www.elsevier.com/resources/anatomy/nervous-system/peripheral-nervous-system/saphenous-nerve/20692",
    ],
    runs: [
      {
        through: [
          split,
          artery(0.7, { before: 0, lateral: 7 }),
          artery(0.45, { before: 7 }),
          mark(
            body,
            "out under the sartorius, on the inner side of the knee",
            body.off(body.edge(femur, "z", body.up(femur, 0.07), "medial"), {
              medial: 6,
            }),
            { medial: [femur] },
          ),
          vein(
            0.8,
            "down the inner side of the leg with the great saphenous vein",
          ),
          vein(0.4, "halfway down the leg, with the vein"),
          vein(0.08, "in front of the inner ankle, with the vein"),
        ],
        width: 3,
        end: 2,
      },
    ],
  };
}
