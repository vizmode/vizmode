/**
 * The courses of the spine's roots and the trunk's nerves
 * (scripts/body/nerves.ts), each through landmarks found on the meshes
 * (landmarks.ts): the cord's end and the lumbar roots, the vagus with its
 * recurrent branch, and the phrenic.
 */

import type { PartSpec } from "../anatomy.ts";
import type { Course, CourseRun, Landmark, V } from "../course.ts";
import { vagusLeaves } from "./courses-head.ts";
import { foramen, underPedicle } from "./courses-leg.ts";
import type { Body } from "./landmarks.ts";
import { mark, mid } from "./landmarks.ts";

const WIKI = "https://en.wikipedia.org/wiki";
const TMA = "https://teachmeanatomy.info";

/** Where BodyParts3D's midline lies (common.ts's MIDLINE). */
const MIDDLE = -0.66;

// ----- The lumbar spine ----------------------------------------------------------

const LUMBAR = ["first", "second", "third", "fourth", "fifth"] as const;

/**
 * The disk under a lumbar vertebra; 0 is the last thoracic's, which the
 * lists name by its class alone, and −1 the one above.
 */
const diskOf = (n: number) =>
  n === 0
    ? "FJ3211"
    : `intervertebral disk of ${n < 0 ? "eleventh thoracic" : `${LUMBAR[n - 1]} lumbar`} vertebra`;

const vertebra = (n: number) =>
  n < 1
    ? `${["twelfth", "eleventh"][-n]} thoracic vertebra`
    : n === 6
      ? "sacrum"
      : `${LUMBAR[n - 1]} lumbar vertebra`;

/** A point in the canal, this far off the middle and behind its front wall. */
function inCanal(body: Body, z: number, n: number, out: number, back: number) {
  const around = [vertebra(n), diskOf(n), vertebra(n + 1), diskOf(n - 1)];
  return body.off(
    body.canal(
      n > -1 ? around : around.slice(0, 3),
      body.off([MIDDLE, 0, z], { lateral: out }),
    ),
    { behind: back },
  );
}

/** How high the back of a disk is: the middle of its stretch by the canal. */
function diskAt(body: Body, n: number): number {
  const { hi } = body.solid(diskOf(n));
  const cut = body.section(diskOf(n), "y", hi[1] - 5).flat();
  return (
    (Math.min(...cut.map((p) => p[2])) + Math.max(...cut.map((p) => p[2]))) / 2
  );
}

/** A point in the canal behind a disk. */
const behindDisk = (body: Body, n: number, out: number, back: number): V =>
  inCanal(body, diskAt(body, n), n, out, back);

/** A point in the canal behind a vertebra's body, halfway down it. */
const behindBody = (body: Body, n: number, out: number, back: number): V =>
  inCanal(body, (diskAt(body, n - 1) + diskAt(body, n)) / 2, n, out, back);

/** How high the back of a lumbar disk lies: where a cut across it goes. */
export const diskLevel = (body: Body, n: number): number => diskAt(body, n);

/** How far back the middle of each vertebra's canal lies, by its key. */
export function canalDepths(body: Body): Record<string, number> {
  return {
    ...Object.fromEntries(
      [1, 2, 3, 4, 5].map((n) => [`l${n}`, behindBody(body, n, 9, 8)[1]]),
    ),
    sacrum: behindDisk(body, 5, 9, 8)[1],
  };
}

const ROOTS_AFTER = [
  `${WIKI}/Cauda_equina`,
  `${TMA}/neuro/structures/spinal-cord/`,
];

/** The spinal cord's last stretch: it ends at the disk between L1 and L2. */
export function cordEnd(body: Body): Course {
  const at = (n: number, is: string) =>
    mark(body, is, behindDisk(body, n, 0, 8), { behind: [diskOf(n)] });
  const body12 = mark(
    body,
    "in the canal, behind the last thoracic vertebra",
    behindBody(body, 0, 0, 8),
  );
  const neck = at(
    0,
    "in the canal, behind the disk under the last rib's vertebra",
  );
  return {
    after: [`${WIKI}/Conus_medullaris`, `${TMA}/neuro/structures/spinal-cord/`],
    runs: [
      {
        through: [
          at(
            -1,
            "in the canal, behind the disk under the eleventh thoracic vertebra",
          ),
          body12,
          neck,
        ],
        width: 9,
      },
      {
        through: [
          neck,
          mark(
            body,
            "in the canal, behind the first lumbar vertebra",
            behindBody(body, 1, 0, 8),
          ),
          at(
            1,
            "its tip, behind the disk between the first and second lumbar vertebrae",
          ),
        ],
        width: 9,
        end: 2.5,
      },
    ],
  };
}

const SPINE = [
  "atlas",
  "axis",
  ...["third", "fourth", "fifth", "sixth", "seventh"].map(
    (n) => `${n} cervical vertebra`,
  ),
  ...[
    "first",
    "second",
    "third",
    "fourth",
    "fifth",
    "sixth",
    "seventh",
    "eighth",
    "ninth",
    "tenth",
    "eleventh",
    "twelfth",
  ].map((n) => `${n} thoracic vertebra`),
];

/**
 * The whole spinal cord: from the medulla down the canal, its last
 * stretch as `cordEnd` lays it.
 */
export function cord(body: Body): Course {
  const end = cordEnd(body);
  const stem = body.solid("medulla oblongata").lo;
  // The atlas's ring holds the axis's peg too, so each is asked with the
  // ones beside it.
  const down = SPINE.slice(0, 17).map((name, i) =>
    mark(
      body,
      `down the canal of the ${name}`,
      body.off(
        body.canal(SPINE.slice(Math.max(0, i - 1), i + 2), [
          MIDDLE,
          0,
          body.up(name, 0.6),
        ]),
        { behind: 7.5 },
      ),
    ),
  );
  return {
    after: end.after,
    runs: [
      {
        through: [
          mark(body, "from the medulla, at the skull's great opening", [
            MIDDLE,
            body.center("medulla oblongata", "z", stem[2] + 18)[1],
            stem[2] + 18,
          ]),
          ...down,
          end.runs[0]!.through[0]!,
        ],
        width: 11,
        end: 9,
      },
      ...end.runs,
    ],
  };
}

/**
 * One side's root of a lumbar nerve, or the first sacral (6): from the
 * cord's end down the canal, outermost behind the disk above its own
 * vertebra, then out under that vertebra's pedicle, above the next disk.
 * So the disk between the fourth and the fifth presses on the fifth's.
 */
export function lumbarRoot(body: Body, n: 1 | 2 | 3 | 4 | 5 | 6): Course {
  const start = Math.min(0, n - 2);
  const down: Landmark[] = [
    mark(
      body,
      "off the end of the cord",
      mid(
        behindDisk(body, 0, 3.2, 8),
        behindDisk(body, 1, 1.6, 8),
        n === 1 ? 0 : 0.15 * (n - 1),
      ),
    ),
  ];
  for (let k = Math.max(1, start + 1); k < n; k++) {
    const order = n - k;
    if (k > 1) {
      down.push(
        mark(
          body,
          `in the canal, behind the ${vertebra(k)}`,
          behindBody(
            body,
            k,
            Math.max(1.5, 8 - 2.2 * order),
            4 + 1.2 * (order - 1),
          ),
        ),
      );
    }
    down.push(
      mark(
        body,
        order === 1
          ? `behind the disk under the ${LUMBAR[k - 1]} lumbar vertebra, at its outer corner`
          : `down the canal, behind the disk under the ${LUMBAR[k - 1]} lumbar vertebra`,
        behindDisk(
          body,
          k,
          Math.max(1.5, 9.5 - 2.4 * (order - 1)),
          3.5 + 1.2 * (order - 1),
        ),
        { behind: [diskOf(k)] },
      ),
    );
  }
  if (n < 6) {
    const under = underPedicle(body, n, n > 3 ? 20 : 16);
    down.push(
      mark(
        body,
        `down the canal's side, inside the ${vertebra(n)}'s pedicle`,
        inCanal(body, under.at[2], n, 9, 5),
      ),
      under,
      mark(
        body,
        "out of the foramen, forward and down",
        body.off(under.at, { lateral: 13, before: 4, below: 9 }),
      ),
    );
  } else {
    const z = body.up("sacrum", 0.85);
    down.push(
      mark(
        body,
        "on into the sacrum's canal",
        body.hollow("sacrum", body.off([MIDDLE, 0, z], { lateral: 8 })),
      ),
    );
  }
  return {
    after: ROOTS_AFTER,
    runs: [{ through: down, width: n > 3 ? 3.6 : 3.2 }],
  };
}

/** The roots of the last sacral nerves, down the middle of the canal. */
export function lastRoots(body: Body): Course {
  const z = body.up("sacrum", 0.85);
  return {
    after: ROOTS_AFTER,
    runs: [
      {
        through: [
          mark(body, "off the cord's tip", behindDisk(body, 1, 0, 8)),
          ...[2, 3, 4, 5].flatMap((k) => [
            mark(
              body,
              `in the canal, behind the ${vertebra(k)}`,
              behindBody(body, k, 0, 8),
            ),
            mark(
              body,
              `down the middle of the canal, behind the disk under the ${vertebra(k)}`,
              behindDisk(body, k, 0, 8),
              { behind: [diskOf(k)] },
            ),
          ]),
          mark(
            body,
            "into the sacrum's canal",
            body.hollow("sacrum", [MIDDLE + 1.5, 0, z]),
          ),
        ],
        width: 4,
        end: 3,
      },
    ],
  };
}

/**
 * One side's second to fourth lumbar nerves, from where their roots come
 * out beside the spine to where they make the femoral nerve, in the
 * psoas.
 */
export function femoralRoots(body: Body, femoral: Course): Course {
  const psoas = "{side} psoas major";
  const z = body.up("fifth lumbar vertebra", 0.2);
  const meet = mark(
    body,
    "in the psoas, where the second to the fourth lumbar nerves join",
    mid(body.center(psoas, "z", z), body.edge(psoas, "z", z, "lateral"), 0.3),
  );
  return {
    after: [`${TMA}/lower-limb/nerves/lumbar-plexus/`, `${WIKI}/Femoral_nerve`],
    runs: [
      ...([2, 3, 4] as const).map((n) => ({
        through: [lumbarRoot(body, n).runs[0]!.through.at(-1)!, meet],
        width: n === 2 ? 3.2 : 4,
      })),
      {
        through: [meet, femoral.runs[0]!.through[0]!],
        width: 7,
        end: 8,
        flat: 0.6,
      },
    ],
  };
}

/**
 * One side's first to third sacral nerves, from where their roots enter
 * the sacrum's canal to the front foramina they come out of. The source's
 * sacrum is solid where its canal is, so they run inside the bone.
 */
export function sacralRoots(body: Body): Course {
  const down = (z: number, out: number, n: string) =>
    mark(
      body,
      `down the sacrum's canal, to the ${n} foramen`,
      body.off(
        body.face("sacrum", body.off([MIDDLE, 0, z], { lateral: 3 }), "behind"),
        { before: 6, lateral: out },
      ),
    );
  const to = (
    n: 1 | 2 | 3,
    from: Landmark,
    way: readonly Landmark[],
    width: number,
  ): CourseRun => ({
    through: [from, ...way, foramen(body, n)],
    width,
    inside: ["sacrum"],
  });
  const first = lumbarRoot(body, 6).runs[0]!.through.at(-1)!;
  const rest = lastRoots(body).runs[0]!.through.at(-1)!;
  const two = foramen(body, 2).at[2];
  const three = foramen(body, 3).at[2];
  return {
    after: [`${TMA}/lower-limb/nerves/sacral-plexus/`, `${WIKI}/Sacral_plexus`],
    runs: [
      to(1, first, [], 3.6),
      to(2, rest, [down(two + 14, 2, "second")], 2.8),
      to(
        3,
        rest,
        [down(three + 26, 0, "third"), down(three + 10, 2, "third")],
        2.2,
      ),
    ],
  };
}

// ----- The vagus and the phrenic ---------------------------------------------------

/** The esophagus's face one way, at a height. */
function gullet(body: Body, z: number, way: "before" | "behind", by: number) {
  const c = body.center("esophagus", "z", z);
  return body.off(body.face("esophagus", c, way), { [way]: by });
}

/** One side's vagus: down the neck beside the carotid, the lung's root behind, the gullet. */
export function vagus(body: Body): Course {
  const right = body.side === "right";
  const carotid = "{side} common carotid artery";
  const jugular = "{side} internal jugular vein";
  const inner = "{side} internal carotid artery";
  const neck = body.up(jugular, 0.8);
  const high = (share: number, is: string) =>
    mark(
      body,
      is,
      body.off(body.center(inner, "z", body.up(inner, share)), { behind: 5 }),
      { behind: [inner] },
    );
  const face = right ? "behind" : "before";
  const trunk = right ? "back" : "front";
  const chest: Landmark[] = right
    ? [
        mark(
          body,
          "across the front of the subclavian artery",
          body.off(body.center("right subclavian artery", "x", -25), {
            before: 7,
            above: 1,
          }),
          { before: ["right subclavian artery"] },
        ),
        mark(
          body,
          "down the side of the windpipe, behind the great vein",
          body.off(
            body.edge(
              "trachea",
              "z",
              body.up("superior vena cava", 0.7),
              "lateral",
            ),
            { lateral: 3 },
          ),
          { lateral: ["trachea"] },
        ),
        mark(
          body,
          "behind the root of the right lung",
          body.off(
            body.face(
              "right main bronchus proper",
              body.center("right main bronchus proper", "z", 1268),
              "behind",
            ),
            { behind: 3 },
          ),
          { behind: ["right main bronchus proper"] },
        ),
      ]
    : [
        mark(
          body,
          "down between the left common carotid and subclavian arteries",
          body.off(
            body.gap(
              "left common carotid artery",
              "left subclavian artery",
              "z",
              body.up("left common carotid artery", 0.35),
            ),
            { lateral: 3 },
          ),
        ),
        mark(
          body,
          "over the left side of the aorta's arch",
          body.off(
            body.edge(
              "arch of aorta",
              "z",
              body.up("arch of aorta", 0.55),
              "lateral",
            ),
            { lateral: 3 },
          ),
          { lateral: ["arch of aorta"] },
        ),
        mark(
          body,
          "behind the root of the left lung, in front of the aorta",
          body.gap("left main bronchus", "descending aorta", "z", 1262),
          { behind: ["left main bronchus"] },
        ),
      ];
  const [over, hook] = [chest[0]!, chest[right ? 0 : 1]!];
  const groove = (z: number) =>
    mark(
      body,
      "up the groove between the windpipe and the gullet",
      (() => {
        const g = body.gap("trachea", "esophagus", "z", z);
        const side = body.edge("esophagus", "z", z, "lateral");
        return body.off([side[0], g[1], z] as V, { lateral: 1.5 });
      })(),
    );
  const recurrent: CourseRun = {
    through: right
      ? [
          over,
          mark(
            body,
            "its recurrent branch, under the subclavian artery",
            body.off(body.center("right subclavian artery", "x", -22), {
              below: 8,
            }),
            { below: ["right subclavian artery"] },
          ),
          groove(1362),
          groove(1388),
        ]
      : [
          hook,
          mark(
            body,
            "its recurrent branch, under the aorta's arch",
            body.off(
              body.face(
                "arch of aorta",
                body.center(
                  "arch of aorta",
                  "z",
                  body.up("arch of aorta", 0.2),
                ),
                "below",
              ),
              { below: 3 },
            ),
            { below: ["arch of aorta"] },
          ),
          groove(1318),
          groove(1355),
          groove(1388),
        ],
    width: 2.2,
    end: 1.8,
  };
  return {
    after: [
      `${WIKI}/Vagus_nerve`,
      `${TMA}/head/cranial-nerves/vagus-nerve-cn-x/`,
    ],
    runs: [
      {
        through: [
          vagusLeaves(body),
          high(0.12, "down the neck, behind the internal carotid artery"),
          mark(
            body,
            "in the neck, between the common carotid artery and the jugular vein, behind both",
            body.off(
              mid(
                body.center(
                  carotid,
                  "z",
                  Math.min(neck, body.up(carotid, 0.9)),
                ),
                body.center(
                  jugular,
                  "z",
                  Math.min(neck, body.up(carotid, 0.9)),
                ),
              ),
              { behind: 5 },
            ),
          ),
          ...chest,
          ...[1225, 1190, 1160].map((z) =>
            mark(
              body,
              `down the ${trunk} of the gullet`,
              gullet(body, z, face, 1.5),
              { [face]: ["esophagus"] },
            ),
          ),
          mark(
            body,
            `through the diaphragm's opening for the gullet, to the stomach's ${trunk}`,
            gullet(body, 1130, face, 1.5),
          ),
          mark(
            body,
            `onto the ${trunk} of the stomach`,
            body.off(
              body.face("stomach", body.center("stomach", "z", 1112), face),
              { [face]: 1.5 },
            ),
          ),
        ],
        width: 4,
        end: 2.2,
      },
      recurrent,
    ],
  };
}

/** One side's phrenic nerve, from the neck to the diaphragm. */
export function phrenic(body: Body): Course {
  const right = body.side === "right";
  const ant = "{side} scalenus anterior";
  const vein = "{side} subclavian vein";
  const before = (share: number) => {
    const z = body.up(ant, share);
    return body.off(body.edge(ant, "z", z, "before"), { before: 2 });
  };
  const start = mark(
    body,
    "onto the front of the scalenus anterior, where its roots meet",
    before(0.7),
    { before: [ant] },
  );
  const root = (over: string, under: string, out = 26) =>
    mark(
      body,
      `out between the ${over} and the ${under}`,
      body.gap(over, under, "x", body.off([MIDDLE, 0, 0], { lateral: out })[0]),
    );
  const z = body.up(ant, 0.86);
  const bend = mark(
    body,
    "forward round the scalenus anterior",
    body.off(body.edge(ant, "z", z, "lateral"), { lateral: 3, before: 3 }),
  );
  const pass = body.center(
    vein,
    "x",
    body.off([MIDDLE, 0, 0], { lateral: 34 })[0],
  );
  const beside = (term: string, z: number, is: string, y?: number) => {
    const e = body.edge(term, "z", z, "lateral");
    const at = y === undefined ? e : body.face(term, [0, y, z], "lateral");
    return mark(body, is, body.off(at, { lateral: 2.5 }), {
      lateral: [term],
    });
  };
  const floor = (x: number, y: number) =>
    body.off(body.face("diaphragm", [x, y, 0], "above"), { above: 0.5 });
  const chest: Landmark[] = right
    ? [
        beside("superior vena cava", 1295, "down the side of the great vein"),
        beside(
          "wall of right atrium",
          1245,
          "over the right side of the heart, in front of the lung's root",
        ),
        beside(
          "wall of right atrium",
          1205,
          "down the side of the right atrium",
        ),
      ]
    : [
        beside(
          "arch of aorta",
          1300,
          "over the left side of the aorta's arch, in front of the vagus",
          -112,
        ),
        beside(
          "wall of ventricle",
          1235,
          "over the left side of the heart, in front of the lung's root",
        ),
        beside(
          "wall of ventricle",
          1205,
          "down the side of the left ventricle",
        ),
      ];
  const last = chest[2]!.at;
  const land = mark(
    body,
    right
      ? "to the diaphragm, beside the opening for the great vein"
      : "to the diaphragm, beside the tip of the heart",
    floor(last[0] + (right ? -1 : 2), last[1]),
    { above: ["diaphragm"] },
  );
  const out = right ? -1 : 1;
  const spread = ([x, y]: readonly [number, number]): CourseRun => ({
    through: [
      land,
      mark(
        body,
        "over the diaphragm",
        floor(land.at[0] + (out * x) / 2, land.at[1] + y / 2),
      ),
      mark(
        body,
        "over the diaphragm",
        floor(land.at[0] + out * x, land.at[1] + y),
      ),
    ],
    width: 1.8,
    end: 1.2,
  });
  return {
    after: [`${WIKI}/Phrenic_nerve`, `${TMA}/neck/nerves/phrenic/`],
    runs: [
      {
        through: [
          root("third cervical vertebra", "fourth cervical vertebra"),
          bend,
          start,
          mark(body, "down the front of the scalenus anterior", before(0.35), {
            before: [ant],
          }),
          mark(
            body,
            "behind the subclavian vein, into the chest",
            body.off(pass, { behind: 7, below: 1 }),
            { behind: [vein] },
          ),
          ...chest,
          land,
        ],
        width: 3,
        end: 2.2,
      },
      {
        through: [
          root("axis", "third cervical vertebra", 25),
          mark(
            body,
            "down in front of the neck's side processes",
            body.off(bend.at, { above: 18, lateral: 2 }),
          ),
          bend,
        ],
        width: 2,
      },
      {
        through: [
          root("fourth cervical vertebra", "fifth cervical vertebra"),
          start,
        ],
        width: 2,
      },
      spread([26, -14]),
      spread([30, 14]),
      spread([-14, -18]),
    ],
  };
}

/**
 * A mouthful of food where it waits to be swallowed, above the gullet: a
 * soft lump two centimeters across, which the gullet opens to.
 */
export function mouthful(body: Body): NonNullable<PartSpec["sleeve"]> {
  const [x0, x1] = [
    body.edge("esophagus", "z", body.up("esophagus", 0.97), "medial"),
    body.edge("esophagus", "z", body.up("esophagus", 0.97), "lateral"),
  ];
  const middle: V = [
    (x0[0] + x1[0]) / 2,
    (x0[1] + x1[1]) / 2,
    body.up("esophagus", 1) + 19,
  ];
  const RINGS = 12;
  return {
    rings: Array.from({ length: RINGS + 1 }, (_, i) => {
      const down = (Math.PI * i) / RINGS;
      return Array.from({ length: 24 }, (__, k): V => {
        const round = (2 * Math.PI * k) / 24;
        const r = 10 * Math.max(0.01, Math.sin(down));
        return [
          middle[0] + r * Math.cos(round),
          middle[1] + r * Math.sin(round),
          middle[2] + 14 * Math.cos(down),
        ];
      });
    }),
    after: [
      "https://openstax.org/books/anatomy-and-physiology-2e/pages/23-3-the-mouth-pharynx-and-esophagus",
      "https://radiologykey.com/pharynx-and-esophagus/",
    ],
  };
}
