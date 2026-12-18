/**
 * The courses of the head and neck (scripts/body/nerves.ts and laid.ts),
 * each through landmarks found on the meshes (landmarks.ts): the cranial
 * nerves from the brain to the openings they leave the skull by, and the
 * internal jugular vein from the skull to behind the collarbone.
 */

import type { Course, CourseRun, Landmark, V, Where } from "../course.ts";
import type { Body } from "./landmarks.ts";
import { mark } from "./landmarks.ts";

const TMA = "https://teachmeanatomy.info";

/** The middle of the gap two bones leave across the body, this far back. */
function between(
  body: Body,
  inner: string,
  outer: string,
  y: number,
  z: number,
): V {
  const near = (term: string, way: Where) => {
    const here = body
      .section(term, "z", z)
      .flat()
      .filter((p) => Math.abs(p[1] - y) < 4 && Math.abs(p[0]) < 48);
    const d = body.way(way)[0];
    return here.reduce((m, p) => (p[0] * d > m[0] * d ? p : m));
  };
  return [(near(inner, "lateral")[0] + near(outer, "medial")[0]) / 2, y, z];
}

/** Where the vein and three nerves leave the skull, between two of its bones. */
const jugularForamen = (body: Body): V =>
  between(body, "occipital bone", "{side} temporal bone", -73, 1497);

/** The internal jugular vein, from the skull to the great vein behind the collarbone. */
export function jugular(body: Body): Course {
  const inner = "{side} internal carotid artery";
  const stub = "{side} internal jugular vein";
  const own = (share: number, is: string) =>
    mark(body, is, body.center(stub, "z", body.up(stub, share)));
  const by = (z: number, way: { readonly [W in Where]?: number }, is: string) =>
    mark(body, is, body.off(body.center(inner, "z", z), way));
  return {
    after: [
      `${TMA}/neck/vessels/venous-drainage/`,
      "https://www.elsevier.com/resources/anatomy/cardiovascular-system/veins/internal-jugular-vein/18458",
    ],
    runs: [
      {
        through: [
          mark(
            body,
            "out of the jugular foramen, between the temporal bone and the back of the skull",
            jugularForamen(body),
          ),
          by(
            1474,
            { behind: 20, lateral: 4 },
            "down behind the internal carotid artery",
          ),
          by(
            1440,
            { behind: 10, lateral: 9 },
            "down the outer side of the internal carotid artery, in the same sheath",
          ),
          own(0.96, "down the outer side of the common carotid artery"),
          own(0.5, "down the outer side of the common carotid artery"),
          own(
            0.04,
            "into the great vein, behind the inner end of the collarbone",
          ),
        ],
        width: 10,
      },
    ],
  };
}

/** Where the vagus leaves the skull, and its course down the neck begins. */
export const vagusLeaves = (body: Body): Landmark =>
  mark(
    body,
    "out through the jugular foramen",
    body.off(jugularForamen(body), { before: 0.5 }),
  );

/** The cranial nerves of one side no source has, from the brain to the skull. */
export function cranial(body: Body): Record<string, Course> {
  const pons = "pons";
  const medulla = "medulla oblongata";
  const after = [
    `${TMA}/head/cranial-nerves/summary/`,
    "https://en.wikipedia.org/wiki/Cranial_nerves",
  ];
  const of = (...runs: CourseRun[]): Course => ({ after, runs });
  const out = (mm: number) => body.off([-0.66, 0, 0], { lateral: mm })[0];
  /** On a face of the brainstem, this far out and this high. */
  const side = (term: string, y: number, z: number, is: string) =>
    mark(body, is, body.face(term, [out(5), y, z], "lateral"));
  const front = (term: string, mm: number, z: number, is: string) =>
    mark(body, is, body.face(term, [out(mm), 0, z], "before"));
  const at = (mm: number, y: number, z: number, is: string) =>
    mark(body, is, [out(mm), y, z]);
  const foramen = jugularForamen(body);
  const jugularAt = (by: number, is: string) =>
    mark(body, is, body.off(foramen, { before: by }));
  const leaves = vagusLeaves(body);
  const over = at(
    19,
    -70,
    1500.5,
    "over the edge of the skull's great opening",
  );
  const eye = body.solid("{side} ophthalmic nerve");
  // The eye's share runs in its own mesh from here on.
  const first = body.center("{side} ophthalmic nerve", "y", eye.hi[1] - 3);
  const ganglion = mark(
    body,
    "over the tip of the temporal bone's ridge, where it parts in three",
    body.off(first, { lateral: 1.5, behind: 4, below: 5 }),
  );
  const toEye = "toward the superior orbital fissure, the way to the eye";
  const beside = "forward beside the pituitary gland";
  const meatus = (by: number) =>
    at(
      22.5,
      -78.5 + by,
      1508,
      "toward the internal acoustic meatus, in the temporal bone",
    );
  return {
    olfactory_nerve: of({
      through: [
        at(
          9,
          -114,
          1547,
          "from under the frontal lobe, in front of the optic chiasm",
        ),
        at(7, -130, 1546, "forward along the frontal lobe's underside"),
        at(
          4.5,
          -148,
          1541,
          "to its bulb, over the sieve of bone in the nose's roof",
        ),
      ],
      width: 2,
      end: 4,
    }),
    oculomotor_nerve: of({
      through: [
        front("midbrain", 4, 1531, "from between the midbrain's two stalks"),
        at(15.5, -108, 1527, beside),
        at(16.5, -118, 1526, toEye),
      ],
      width: 2.4,
    }),
    trigeminal_nerve: of(
      {
        through: [side(pons, -80, 1517, "from the side of the pons"), ganglion],
        width: 5,
      },
      {
        through: [
          ganglion,
          mark(
            body,
            toEye,
            body.center("{side} ophthalmic nerve", "y", eye.lo[1] + 12),
          ),
        ],
        width: 2.4,
      },
      {
        through: [
          ganglion,
          at(
            17.5,
            -112,
            1519,
            "toward the foramen rotundum, for the upper jaw",
          ),
        ],
        width: 2.6,
      },
      {
        through: [
          ganglion,
          at(24, -100.5, 1509, "toward the foramen ovale, for the lower jaw"),
        ],
        width: 3,
      },
    ),
    abducens_nerve: of({
      through: [
        front(medulla, 6, 1503, "from between the pons and the medulla"),
        at(11, -86, 1508, "up beside the slope of bone before the pons"),
        at(14.5, -95, 1515.5, "over the tip of the temporal bone's ridge"),
        at(17, -106, 1521, beside),
        at(16.5, -117, 1525, toEye),
      ],
      width: 1.6,
    }),
    facial_nerve: of({
      through: [
        side(
          medulla,
          -73,
          1504.5,
          "from the corner between the pons, the medulla and the cerebellum",
        ),
        meatus(0),
      ],
      width: 2,
    }),
    vestibulocochlear_nerve: of({
      through: [
        side(
          medulla,
          -70,
          1504,
          "from the same corner, just outside the facial nerve",
        ),
        meatus(3),
      ],
      width: 2.6,
    }),
    glossopharyngeal_nerve: of({
      through: [
        side(
          medulla,
          -70,
          1499.5,
          "from the side of the medulla, behind the olive",
        ),
        jugularAt(3, "out through the jugular foramen"),
      ],
      width: 1.8,
    }),
    vagus_nerve: of({
      through: [
        side(
          medulla,
          -68,
          1495.5,
          "from the side of the medulla, behind the olive",
        ),
        over,
        leaves,
      ],
      width: 2.4,
    }),
    accessory_nerve: of({
      through: [
        at(12, -60, 1468, "from the upper end of the spinal cord"),
        at(13, -63, 1487, "up beside the medulla, into the skull"),
        at(19, -67, 1501, "over the edge of the skull's great opening"),
        jugularAt(-2, "out through the jugular foramen"),
      ],
      width: 1.8,
    }),
    hypoglossal_nerve: of({
      through: [
        front(
          medulla,
          7,
          1492,
          "from the front of the medulla, inside the olive",
        ),
        mark(
          body,
          "toward the hypoglossal canal, in the edge of the skull's great opening",
          [out(11.5), -74, 1491],
        ),
      ],
      width: 1.8,
    }),
  };
}
