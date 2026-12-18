/**
 * The courses of the bands and passages no source has a mesh for
 * (scripts/body/laid.ts), each between the landmarks anatomy texts give
 * it: the ligaments on the outer side of the ankle, the plantar fascia,
 * the inguinal ligament and the canal above it, and the belly's straight
 * muscle, a strap between two bones, with the bands across it.
 */

import type { Course, CourseRun, Landmark, V } from "../course.ts";
import type { Body } from "./landmarks.ts";
import { fastened, mark, mid } from "./landmarks.ts";

const TMA = "https://teachmeanatomy.info";
const ELSEVIER = "https://www.elsevier.com/resources/anatomy/connective-tissue";

// ----- The ankle ------------------------------------------------------------------

const ANKLE = [
  `${TMA}/lower-limb/joints/ankle-joint/`,
  "https://pmc.ncbi.nlm.nih.gov/articles/PMC10924277/",
];

/** The two ligaments a sprain tears, each from the end of the fibula. */
export function ankle(body: Body): Record<string, Course> {
  const fibula = "{side} fibula";
  const talus = "{side} talus";
  const heel = "{side} calcaneus";
  const tip = body.solid(fibula).lo[2];
  const between = (
    from: readonly [string, V, string],
    to: readonly [string, V, string],
    width: number,
  ): Course => {
    const end = (a: typeof from, b: typeof from) =>
      fastened(body, a[0], a[1], b[1], width, a[2]);
    return {
      after: ANKLE,
      runs: [
        {
          through: [...end(from, to), ...end(to, from).toReversed()],
          width,
          flat: 0.28,
          band: true,
        },
      ],
    };
  };
  // On its outer face, this far behind its front edge at a height.
  const outer = (up: number, behind: number) => {
    const edge = body.edge(fibula, "z", tip + up, "before");
    return body.face(fibula, body.off(edge, { behind }), "lateral");
  };
  const neck = body.face(
    talus,
    [0, body.solid(talus).lo[1] + 13, tip + 13],
    "lateral",
  );
  return {
    anterior_talofibular_ligament: between(
      [fibula, outer(12, 5), "from the front edge of the fibula's lower end"],
      [
        talus,
        neck,
        "to the talus's neck, in front of its joint with the fibula",
      ],
      7.5,
    ),
    calcaneofibular_ligament: between(
      [fibula, outer(6, 8), "from the front of the fibula's tip"],
      [
        heel,
        body.face(heel, [0, -47, tip - 21], "lateral"),
        "down and back to the side of the heel bone",
      ],
      5.5,
    ),
  };
}

// ----- The sole ---------------------------------------------------------------------

const TOES = ["big toe", "second toe", "third toe", "fourth toe", "little toe"];
const NTH = ["first", "second", "third", "fourth", "fifth"];

/** The plantar fascia's middle band, and a slip of it to each toe. */
export function plantarFascia(body: Body): Course {
  const muscle = "{side} flexor digitorum brevis";
  // Under the muscle that lies on it, this far back.
  const under = (y: number, is: string, by = 0): Landmark => {
    const [a, b] = [
      body.edge(muscle, "y", y, "medial"),
      body.edge(muscle, "y", y, "lateral"),
    ];
    const low = body.edge(muscle, "y", y, "below");
    return mark(
      body,
      is,
      body.off([(a[0] + b[0]) / 2, y, low[2]], { below: 1.5, medial: by }),
      { below: [muscle] },
    );
  };
  const heel = body.edge("{side} calcaneus", "y", -44, "below");
  const parts = under(-140, "along the sole, where it parts for the toes", 2);
  const slip = (toe: string, i: number): CourseRun => {
    const bone = `proximal phalanx of {side} ${toe}`;
    const meta = `{side} ${NTH[i]} metatarsal bone`;
    // Under the bone there and under the toe's tendon, whose sheath holds
    // the slip's end.
    const below = (term: string, y: number, by: number): V => {
      const [x] = body.center(term, "y", y);
      const low = body.edge(term, "y", y, "below")[2];
      const tendon = (() => {
        try {
          return body.face(muscle, [x, y, 0], "below")[2];
        } catch {
          return low;
        }
      })();
      return body.off([x, y, Math.min(low, tendon)], { below: by });
    };
    return {
      through: [
        parts,
        mark(
          body,
          `under the ball of the foot, to the ${toe}`,
          below(meta, body.solid(meta).lo[1] + 6, 2.5),
          { below: [meta] },
        ),
        mark(
          body,
          `to the base of the ${toe}, under its tendon`,
          below(bone, body.solid(bone).hi[1] - 8, 2.5),
          { below: [bone] },
        ),
      ],
      width: 7,
      end: 5,
      flat: 0.3,
      band: true,
    };
  };
  return {
    after: [
      `${ELSEVIER}/fasciae/plantar-aponeurosis/21470`,
      "https://www.physio-pedia.com/index.php/Plantarfasciitis",
    ],
    runs: [
      {
        through: [
          ...fastened(
            body,
            "{side} calcaneus",
            heel,
            under(-54, "").at,
            16,
            "from under the heel bone, the inner side of its knob",
          ),
          under(-54, "forward along the sole, under the short toe flexor"),
          under(-75, "forward along the sole, under the short toe flexor"),
          under(-105, "forward along the sole, under the short toe flexor"),
          parts,
        ],
        width: 16,
        end: 26,
        flat: 0.15,
        band: true,
      },
      ...TOES.map(slip),
    ],
  };
}

// ----- The groin --------------------------------------------------------------------

/** The inguinal ligament, and the canal that runs above it. */
export function inguinal(body: Body): Record<string, Course> {
  const hip = "{side} hip bone";
  const oblique = "{side} external oblique";
  const artery = "{side} testicular artery";
  const vein = "{side} testicular vein";
  const after = [
    `${TMA}/abdomen/areas/inguinal-canal/`,
    "https://www.kenhub.com/en/library/anatomy/inguinal-canal",
    "https://radiopaedia.org/articles/inguinal-canal",
  ];
  // Just below the muscle's own hold on the bone, which covers it.
  const spine = body.off(body.edge(hip, "z", 888, "before"), { lateral: 3 });
  // It is that muscle's own lower edge, rolled under: on its front there.
  const edge = (z: number): Landmark => {
    const at = (by: number) => body.edge(oblique, "z", z + by, "lateral");
    const [p, q] = [at(-4), at(4)];
    const far = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const [x, up] = [(q[2] - p[2]) / far, (p[0] - q[0]) / far];
    const [a, , c] = at(0);
    // From its edge in, by the muscle's front there.
    const front = (mm: number): V => {
      const way = x * (body.side === "right" ? 1 : -1) > 0 ? 1 : -1;
      const p: V = [a + way * mm * x, 0, c + way * mm * up];
      return body.off(body.face(oblique, p, "before"), { before: 1.5 });
    };
    const [low, middle, high] = [front(0.5), front(2.5), front(5)];
    return {
      ...mark(body, "along the lower edge of the external oblique", middle),
      edges: [mark(body, "", low).at, mark(body, "", high).at],
    };
  };
  // Midway between the vessels to the testis, which the canal carries.
  const cord = (z: number) =>
    mid(body.center(artery, "z", z), body.center(vein, "z", z));
  return {
    inguinal_ligament: {
      after,
      runs: [
        {
          through: [
            ...fastened(
              body,
              hip,
              spine,
              edge(884).at,
              5,
              "from the front corner of the hip bone",
            ),
            edge(884),
            edge(870),
            edge(845),
            edge(828),
            edge(812),
            ...fastened(
              body,
              hip,
              body.off(body.edge(hip, "z", 800, "before"), { lateral: 4 }),
              edge(812).at,
              5,
              "to the pubic tubercle",
            ).toReversed(),
          ],
          width: 5,
          flat: 0.3,
          band: true,
        },
      ],
    },
    inguinal_canal: {
      after,
      runs: [
        {
          through: [
            mark(
              body,
              "the deep ring, above the middle of the inguinal ligament, outside the inferior epigastric artery",
              cord(838),
            ),
            mark(body, "down and toward the middle, round the cord", cord(831)),
            mark(body, "down and toward the middle, round the cord", cord(823)),
            mark(
              body,
              "the superficial ring, just above the pubic tubercle",
              cord(811),
            ),
          ],
          width: 12,
        },
      ],
    },
  };
}

// ----- The belly ----------------------------------------------------------------------

const BELLY = [
  `${TMA}/abdomen/muscles/abdominal-wall/`,
  "https://www.kenhub.com/en/library/anatomy/rectus-abdominis-muscle",
  "https://www.elsevier.com/resources/anatomy/muscular-system/muscles-of-abdomen/rectus-abdominis-muscle/23517",
];

/** How thick the muscle is, as a share of its width. */
const FLAT = 0.14;

/**
 * The rectus abdominis of one side, from the pubic crest to the cartilages
 * of the fifth to the seventh rib, beside the linea alba, and its three
 * bands: at the navel, at the breastbone's tip, and midway. It is broader
 * above than below. It follows the belly wall as the outer muscle's sheet,
 * which runs over it to the middle, has it.
 */
export function abs(body: Body): Record<string, Course> {
  const wall = [
    "{side} external oblique",
    "{side} fifth costal cartilage",
    "{side} sixth costal cartilage",
    "{side} seventh costal cartilage",
    "{side} hip bone",
  ];
  const crest = body.up("{side} hip bone", 0) + 52;
  const tip = body.solid("xiphoid process").lo[2];
  // The navel is level with the disk under the third lumbar vertebra.
  const disk = "intervertebral disk of third lumbar vertebra";
  const navel = (body.solid(disk).lo[2] + body.solid(disk).hi[2]) / 2;
  const top = body.up("{side} fifth costal cartilage", 0.25);
  const width = (z: number) =>
    z < navel
      ? 26 + (30 * (z - crest)) / (navel - crest)
      : 56 + (8 * (z - navel)) / (top - navel);
  /**
   * The wall's front at a height, this far out from the linea alba: between
   * two ribs' cartilages, the nearer one's.
   */
  const front = (z: number, out: number, off: number): V => {
    const [x] = body.edge("linea alba", "z", Math.min(z, tip - 2), "lateral");
    const p = body.off([x, 0, z], { lateral: out });
    for (let by = 0; by < 30; by += 2) {
      const ys = [by, -by].flatMap((dz) =>
        wall.flatMap((t) => {
          try {
            return [body.face(t, body.off(p, { above: dz }), "before")[1]];
          } catch {
            return [];
          }
        }),
      );
      if (ys.length > 0) {
        return body.off([p[0], Math.min(...ys), z], { before: off });
      }
    }
    throw new Error(`the belly has no wall at height ${z.toFixed(0)}`);
  };
  const at = (z: number, is: string): Landmark => {
    const w = width(z);
    return {
      ...mark(body, is, front(z, 1 + w / 2, 1)),
      edges: [
        mark(body, "", front(z, 1, 1)).at,
        mark(body, "", front(z, 1 + w, 1)).at,
      ],
    };
  };
  const along = "down the belly, beside the linea alba";
  const steps = (a: number, b: number) =>
    [1, 2, 3].map((i) => at(a + ((b - a) * i) / 4, along));
  const middle = at(navel, "level with the navel");
  const band = (z: number, is: string): CourseRun => ({
    through: [0.02, 0.25, 0.5, 0.75, 0.98].map((t) =>
      mark(body, is, front(z, 1 + width(z) * t, 4 + FLAT * width(z))),
    ),
    width: 5,
    flat: 0.3,
    band: true,
    across: [0, 0, 1],
  });
  return {
    rectus_abdominis: {
      after: BELLY,
      runs: [
        {
          through: [
            at(top, "from the cartilages of the fifth, sixth and seventh ribs"),
            ...steps(top, navel),
            middle,
          ],
          width: width(top),
          end: width(navel),
          flat: FLAT,
        },
        {
          through: [
            middle,
            ...steps(navel, crest),
            at(crest, "to the pubic crest"),
          ],
          width: width(navel),
          end: width(crest),
          flat: FLAT,
        },
      ],
    },
    tendinous_intersections: {
      after: BELLY,
      runs: [
        band(navel, "across it, level with the navel"),
        band((navel + tip) / 2, "across it, midway between the two"),
        band(tip, "across it, level with the breastbone's tip"),
      ],
    },
  };
}
