/**
 * The courses of the bands and passages no source has a mesh for
 * (scripts/body/laid.ts), each between the landmarks anatomy texts give
 * it: the ligaments on the outer side of the ankle, the plantar fascia,
 * the inguinal ligament and the canal above it.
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
