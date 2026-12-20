/**
 * The courses of the arm's nerves (scripts/body/nerves.ts), each through
 * landmarks found on the meshes (landmarks.ts): the brachial plexus from
 * its roots to its cords, and the five nerves it ends in.
 */

import type { Course, CourseRun, Landmark, V, Where } from "../course.ts";
import { curveOf, joined, mirrored } from "../course.ts";
import { MIDLINE } from "./common.ts";
import { thumbPalmar } from "./courses-hand-nerves.ts";
import type { Body } from "./landmarks.ts";
import { mark, mid } from "./landmarks.ts";

const WIKI = "https://en.wikipedia.org/wiki";
const TMA = "https://teachmeanatomy.info/upper-limb/nerves";
const ELSEVIER =
  "https://www.elsevier.com/resources/anatomy/nervous-system/peripheral-nervous-system";
const PLEXUS = [`${WIKI}/Brachial_plexus`, `${TMA}/brachial-plexus/`];

type By = { readonly [W in Where]?: number };

const lastOf = (r: CourseRun) => r.through[r.through.length - 1]!;

/** How far out from the midline a point is, as the source's x. */
const out = (body: Body, mm: number) =>
  body.off([-0.66, 0, 0], { lateral: mm })[0];

const ROOTS = ["c5", "c6", "c7", "c8", "t1"] as const;
const VERTEBRAE = [
  "fourth cervical vertebra",
  "fifth cervical vertebra",
  "sixth cervical vertebra",
  "seventh cervical vertebra",
  "first thoracic vertebra",
  "second thoracic vertebra",
] as const;

/** The axillary artery's middle this far out, and a cord's place by it. */
function byArtery(body: Body, mm: number, by: By): V {
  return body.off(
    body.center("{side} axillary artery", "x", out(body, mm)),
    by,
  );
}

const CORD: Readonly<Record<string, { by: By; is: string }>> = {
  lateral_cord: {
    by: { above: 5, before: 5 },
    is: "above the axillary artery, on its outer side",
  },
  posterior_cord: { by: { behind: 8 }, is: "behind the axillary artery" },
  medial_cord: {
    by: { below: 8, behind: 2 },
    is: "below the axillary artery, on its inner side",
  },
};

/**
 * Ways to bend a root between the cord and where it comes out, in mm back
 * and up, the least first.
 */
const BENDS: readonly (readonly [number, number])[] = [0, 2, 4, 6].flatMap(
  (r) =>
    Array.from({ length: r === 0 ? 1 : 8 }, (_, i) => {
      const turn = (i * Math.PI) / 4;
      return [r * Math.cos(turn), r * Math.sin(turn)] as const;
    }),
);

/**
 * The brachial plexus's roots from the spinal cord to where they come out
 * between the vertebrae: each as straight as the way out is clear of
 * bone, and from as high up the cord.
 */
export function cordRoots(body: Body, cord: Course): Course {
  const run0 = cord.runs[0]!;
  const line = run0.through.map((l) => l.at);
  // The cord's half width where a root leaves it: each root leaves at
  // the cord's side, never its middle, so it does not lie over the cord.
  const halfAt = (share: number) =>
    (run0.width + ((run0.end ?? run0.width) - run0.width) * share) / 2;
  const laid = plexus(body);
  // Both sides' as they are drawn, along the cord's side and on into the
  // plexus.
  const clear = (run: CourseRun, onward: Course): boolean => {
    const leaves: Course = { after: [], runs: [run] };
    const other = [leaves, onward].map((c) => mirrored(c, MIDLINE));
    const [, ...drawn] = joined([cord, leaves, onward, ...other]);
    return drawn
      .flat()
      .every((r) =>
        curveOf(r).every((p) => VERTEBRAE.every((v) => !body.holds(v, p))),
      );
  };
  const root = (key: string): CourseRun => {
    const onward = laid[`${key}_root`]!;
    const out = onward.runs[0]!.through[0]!;
    const n = key.toUpperCase();
    // From the cord's side, or, where the vertebrae leave no way from
    // there, as near it as they allow.
    for (const off of [1, 0.75, 0.5, 0.25, 0]) {
      for (const [back, above] of BENDS) {
        for (let up = 10; up >= -10; up -= 2) {
          const z = out.at[2] + up;
          const k = line.findIndex((p) => p[2] < z);
          const [a, b] = [line[k - 1]!, line[k]!];
          const t = (a[2] - z) / (a[2] - b[2]);
          const middle = mid(a, b, t);
          const side = halfAt((k - 1 + t) / (line.length - 1));
          const from: V = [
            middle[0] + Math.sign(out.at[0] - middle[0]) * side * off,
            middle[1],
            middle[2],
          ];
          const [x, y, half] = mid(from, out.at);
          const bend: V = [x, y + back, half + above];
          const run: CourseRun = {
            through: [
              mark(body, `off the cord, the ${n} root`, from),
              ...(back === 0 && above === 0
                ? []
                : [mark(body, `in the canal, the ${n} root`, bend)]),
              out,
            ],
            width: 4,
          };
          if (clear(run, onward)) {
            return run;
          }
        }
      }
    }
    throw new Error(`the vertebrae leave no way out for ${n}`);
  };
  return { after: PLEXUS, runs: ROOTS.map(root) };
}

/** The brachial plexus, each root, trunk and cord by its key. */
export function plexus(body: Body): Record<string, Course> {
  const ant = "{side} scalenus anterior";
  const med = "{side} scalenus medius";
  const x = (mm: number) => out(body, mm);
  // Between the two scalenes, at the height each root has come down to.
  const between = (z: number) => body.gap(ant, med, "z", z);
  const low = body.up(ant, 0.22);
  const rib = body.face(
    "{side} first rib",
    [x(56), between(low)[1], 0],
    "above",
  );
  const trunkAt = (i: number, mm: number): V => {
    // Over the first rib, the lower trunk on it, the others above.
    const base =
      mm < 60
        ? rib
        : body.off(body.center("{side} subclavian artery", "x", x(mm)), {
            behind: 11,
            above: 1,
          });
    return body.off([x(mm), base[1], base[2]], {
      above: 4 + (2 - i) * 6.5,
      behind: (2 - i) * 1.5,
    });
  };
  const trunk = (i: number, key: string) =>
    [
      mark(
        body,
        `the ${key.split("_")[0]} trunk, ${i === 2 ? "on" : "over"} the first rib, clear of the scalenes`,
        trunkAt(i, 56),
        { above: ["{side} first rib"] },
      ),
      mark(
        body,
        "behind the subclavian artery, toward the collarbone",
        trunkAt(i, 70),
      ),
    ] as const;
  const trunks = {
    upper_trunk: trunk(0, "upper_trunk"),
    middle_trunk: trunk(1, "middle_trunk"),
    lower_trunk: trunk(2, "lower_trunk"),
  };
  const cord = (key: string, mm: number) =>
    mark(body, CORD[key]!.is, byArtery(body, mm, CORD[key]!.by));
  // Each trunk's two divisions pass under the collarbone, behind the artery:
  // the front ones toward their cords, above it and below, and the back
  // ones together between them.
  const under = (i: number, front: boolean) =>
    mark(
      body,
      "under the collarbone, behind the artery",
      byArtery(body, 87, {
        behind: front ? [8, 8, 5][i]! : 11,
        above: front ? [1, 1, -5.5][i]! : [-2, -2.2, -2.4][i]!,
      }),
      { below: ["{side} clavicle"] },
    );
  const course = (...runs: CourseRun[]): Course => ({ after: PLEXUS, runs });
  const to = [
    trunks.upper_trunk,
    trunks.upper_trunk,
    trunks.middle_trunk,
    trunks.lower_trunk,
    trunks.lower_trunk,
  ];
  const ribNeck = body.edge("{side} first rib", "x", x(34), "before");
  const neck = mark(
    body,
    "up in front of the neck of the first rib",
    body.off(ribNeck, { before: 4 }),
    { before: ["{side} first rib"] },
  );
  const roots = Object.fromEntries(
    ROOTS.map((key, i) => {
      const [over, under] = [VERTEBRAE[i]!, VERTEBRAE[i + 1]!];
      const z = body.up(ant, [0.7, 0.6, 0.47, 0.34, 0.22][i]!);
      return [
        `${key}_root`,
        course({
          through: [
            mark(
              body,
              `out between the ${over} and the ${under}`,
              body.gap(over, under, "x", x(i === 0 ? 24 : 20)),
              { below: [over] },
            ),
            // The first rib's neck lies between the last root and the rest.
            ...(key === "t1" ? [neck] : []),
            mark(
              body,
              "between the scalenus anterior and the scalenus medius",
              body.off(between(z), { lateral: i === 0 ? 4 : 0 }),
              i === 0 ? undefined : { behind: [ant] },
            ),
            to[i]![0],
          ],
          width: 4,
        }),
      ];
    }),
  );
  return {
    ...roots,
    ...Object.fromEntries(
      Object.entries(trunks).map(([key, through]) => [
        key,
        course({ through: [...through], width: 5.5 }),
      ]),
    ),
    // Each trunk parts in two: the fronts of the upper and the middle make
    // the lateral cord, the front of the lower the medial, and the three
    // backs the posterior.
    lateral_cord: course(
      {
        through: [cord("lateral_cord", 98), cord("lateral_cord", 122)],
        width: 5,
      },
      {
        through: [
          trunks.upper_trunk[1],
          under(0, true),
          cord("lateral_cord", 98),
        ],
        width: 3.5,
      },
      {
        through: [
          trunks.middle_trunk[1],
          under(1, true),
          cord("lateral_cord", 98),
        ],
        width: 3.5,
      },
    ),
    posterior_cord: course(
      {
        through: [cord("posterior_cord", 98), cord("posterior_cord", 124)],
        width: 5.5,
      },
      ...Object.values(trunks).map(([, at], i) => ({
        through: [at, under(i, false), cord("posterior_cord", 98)],
        width: 3.5,
      })),
    ),
    medial_cord: course(
      {
        through: [cord("medial_cord", 98), cord("medial_cord", 122)],
        width: 5,
      },
      {
        through: [
          trunks.lower_trunk[1],
          under(2, true),
          cord("medial_cord", 98),
        ],
        width: 3.5,
      },
    ),
  };
}

/** A point beside an artery, at a height. */
function beside(body: Body, artery: string, z: number, by: By, is: string) {
  const way = (Object.keys(by) as Where[])[0]!;
  return mark(body, is, body.off(body.center(artery, "z", z), by), {
    [way]: [artery],
  });
}

/** Where a cord gives way to its nerves. */
const endOf = (c: Course) => lastOf(c.runs[0]!);

/** The median nerve, from both its cords to the fingers. */
export function median(body: Body, cords: Record<string, Course>): Course {
  const h = (share: number) => body.up("{side} humerus", share);
  const u = (share: number) => body.up("{side} ulna", share);
  const brachial = "{side} brachial artery";
  const fds = "{side} flexor digitorum superficialis";
  const fdp = "{side} flexor digitorum profundus";
  const roof = "flexor retinaculum of {side} wrist";
  const join = beside(
    body,
    "{side} axillary artery",
    body.up("{side} axillary artery", 0.28),
    { before: 5 },
    "where its two roots meet, in front of the axillary artery",
  );
  const wrist = body.up(roof, 0.35);
  const tunnel = body.gap(roof, fds, "z", wrist);
  const palm = mark(
    body,
    "in the palm, past the tunnel, where it divides",
    body.off(body.center(fds, "z", body.up(roof, 0) - 5), {
      before: 4,
      lateral: 4,
    }),
  );
  const trunk: Landmark[] = [
    join,
    beside(
      body,
      brachial,
      h(0.66),
      { lateral: 5 },
      "down the arm, to the outer side of the brachial artery",
    ),
    beside(
      body,
      brachial,
      h(0.47),
      { before: 5 },
      "across the front of the artery, halfway down the arm",
    ),
    beside(
      body,
      brachial,
      h(0.17),
      { medial: 5 },
      "to the inner side of the artery, above the elbow",
    ),
    beside(
      body,
      brachial,
      u(0.97),
      { medial: 5 },
      "in the crook of the elbow, to the inner side of the artery",
    ),
    mark(
      body,
      "between the two heads of the pronator teres",
      body.gap(
        "humeral head of {side} pronator teres",
        "ulnar head of {side} pronator teres",
        "z",
        u(0.8),
      ),
      { behind: ["humeral head of {side} pronator teres"] },
    ),
    ...[0.5, 0.27].map((s) =>
      mark(
        body,
        `${s === 0.5 ? "halfway down" : "low in"} the forearm, between the flexor digitorum superficialis and profundus`,
        body.gap(fds, fdp, "z", u(s)),
        { behind: [fds], before: [fdp] },
      ),
    ),
    mark(
      body,
      "above the wrist, between the tendons of the flexor carpi radialis and the flexor digitorum superficialis",
      body.gap("{side} flexor carpi radialis", fds, "z", u(0.09)),
      { before: ["{side} pronator quadratus"] },
    ),
    mark(
      body,
      "through the carpal tunnel, under its roof and in front of the fingers' tendons",
      body.off(body.face(roof, body.off(tunnel, { lateral: 7 }), "behind"), {
        behind: 2.2,
      }),
      { behind: [roof], before: ["{side} capitate"] },
    ),
    palm,
  ];
  const digit = (artery: string, share: number) => {
    const z = body.up(artery, share);
    return body.off(body.center(artery, "z", z), { before: 1.5 });
  };
  const along = (
    artery: string,
    is: string,
    shares: readonly number[] = [0.95, 0.5, 0.05],
  ) => shares.map((s) => mark(body, is, digit(artery, s)));
  const finger = (
    common: string,
    ...proper: readonly (readonly [string, string])[]
  ): CourseRun[] => {
    const [fork] = along(
      `{side} ${common} common palmar digital artery`,
      `beside the ${common} common artery of the palm`,
      [0.3],
    );
    return [
      { through: [palm, fork!], width: 2.6, end: 2.2 },
      ...proper.map(([side, name]) => ({
        through: [
          fork!,
          ...along(
            `${side} proper palmar digital artery of {side} ${name}`,
            `along the ${side === "medial" ? "little-finger" : "thumb"} side of the ${name}`,
          ),
        ],
        width: 2,
        end: 1.4,
      })),
    ];
  };
  const index = body.up(
    "medial proper palmar digital artery of {side} index finger",
    0.5,
  );
  return {
    after: [
      `${WIKI}/Median_nerve`,
      `${WIKI}/Proper_palmar_digital_nerves_of_median_nerve`,
      `${TMA}/median-nerve/`,
    ],
    runs: [
      { through: trunk, width: 6, end: 5, flat: 0.6 },
      {
        through: [endOf(cords["lateral_cord"]!), join],
        width: 4,
      },
      { through: [endOf(cords["medial_cord"]!), join], width: 4 },
      // The thumb's: its muscles', and its skin's two.
      {
        through: [
          palm,
          mark(
            body,
            "the recurrent branch, back to the ball of the thumb",
            body.off(
              body.edge(
                "{side} abductor pollicis brevis",
                "z",
                palm.at[2] + 8,
                "before",
              ),
              { behind: 2 },
            ),
          ),
        ],
        width: 2,
        end: 1.4,
      },
      ...thumbPalmar(body, palm),
      // The index finger's thumb side, which has no artery of its own here.
      {
        through: [
          palm,
          mark(
            body,
            "along the thumb side of the index finger",
            body.off(
              body.edge(
                "proximal phalanx of {side} index finger",
                "z",
                index + 10,
                "lateral",
              ),
              { before: 5 },
            ),
          ),
          mark(
            body,
            "along the thumb side of the index finger",
            body.off(
              body.edge(
                "middle phalanx of {side} index finger",
                "z",
                body.up("middle phalanx of {side} index finger", 0.3),
                "lateral",
              ),
              { before: 4 },
            ),
          ),
        ],
        width: 2.2,
        end: 1.4,
      },
      ...finger(
        "first",
        ["medial", "index finger"],
        ["lateral", "middle finger"],
      ),
      ...finger(
        "second",
        ["medial", "middle finger"],
        ["lateral", "ring finger"],
      ),
    ],
  };
}

/** The ulnar nerve, behind the elbow and down to the little finger. */
export function ulnar(body: Body, cords: Record<string, Course>): Course {
  const h = (share: number) => body.up("{side} humerus", share);
  const u = (share: number) => body.up("{side} ulna", share);
  const brachial = "{side} brachial artery";
  const humeral = "humeral head of {side} flexor carpi ulnaris";
  const own = "ulnar head of {side} flexor carpi ulnaris";
  const artery = "{side} ulnar artery";
  const fdp = "{side} flexor digitorum profundus";
  const funny = h(0.07);
  const inner = body.edge("{side} humerus", "z", funny, "medial");
  const canal = mark(
    body,
    "over the retinaculum, beside the pisiform, into the hand",
    body.off(
      body.edge(
        "{side} pisiform",
        "z",
        body.up("{side} pisiform", 0.4),
        "lateral",
      ),
      { lateral: 2.5, before: 1 },
    ),
    { lateral: ["{side} pisiform"] },
  );
  const along = (name: string, is: string, shares: readonly number[]) =>
    shares.map((s) =>
      mark(
        body,
        is,
        body.off(body.center(name, "z", body.up(name, s)), { before: 1.5 }),
      ),
    );
  const [fork] = along(
    "{side} third common palmar digital artery",
    "beside the third common artery of the palm",
    [0.3],
  );
  return {
    after: [`${WIKI}/Ulnar_nerve`, `${TMA}/ulnar-nerve/`],
    runs: [
      {
        through: [
          endOf(cords["medial_cord"]!),
          beside(
            body,
            "{side} axillary artery",
            body.up("{side} axillary artery", 0.2),
            { medial: 8 },
            "to the inner side of the axillary artery",
          ),
          beside(
            body,
            brachial,
            h(0.66),
            { medial: 6 },
            "down the arm, to the inner side of the brachial artery",
          ),
          beside(
            body,
            "{side} superior ulnar collateral artery",
            h(0.27),
            { behind: 3 },
            "through to the back of the arm, with the superior ulnar collateral artery",
          ),
          beside(
            body,
            "{side} superior ulnar collateral artery",
            h(0.15),
            { behind: 2 },
            "down the inner side of the triceps",
          ),
          mark(
            body,
            "behind the inner knob of the elbow, the medial epicondyle, in the cubital tunnel",
            body.off(
              body.face(
                "{side} humerus",
                body.off(inner, { lateral: 7 }),
                "behind",
              ),
              { behind: 3 },
            ),
            { behind: ["{side} humerus"] },
          ),
          beside(
            body,
            "{side} posterior ulnar recurrent artery",
            h(0.01),
            { before: 1 },
            "past the elbow joint, with the posterior ulnar recurrent artery",
          ),
          mark(
            body,
            "between the two heads of the flexor carpi ulnaris",
            body.gap(humeral, own, "z", u(0.87)),
            { medial: ["{side} ulna"] },
          ),
          ...[0.5, 0.27].map((s) =>
            mark(
              body,
              `${s === 0.5 ? "halfway down" : "low in"} the forearm, under the flexor carpi ulnaris and on the flexor digitorum profundus`,
              body.gap(humeral, fdp, "z", u(s)),
              { medial: [fdp] },
            ),
          ),
          beside(
            body,
            artery,
            u(0.1),
            { medial: 4 },
            "above the wrist, to the little-finger side of the ulnar artery",
          ),
          canal,
        ],
        width: 5.5,
        end: 4,
      },
      { through: [canal, fork!], width: 2.4, end: 2 },
      {
        through: [
          fork!,
          ...along(
            "medial proper palmar digital artery of {side} ring finger",
            "along the little-finger side of the ring finger",
            [0.95, 0.5, 0.05],
          ),
        ],
        width: 2,
        end: 1.4,
      },
      {
        through: [
          fork!,
          ...along(
            "lateral proper palmar digital artery of {side} little finger",
            "along the ring-finger side of the little finger",
            [0.95, 0.5, 0.05],
          ),
        ],
        width: 2,
        end: 1.4,
      },
      {
        through: [
          canal,
          ...along(
            "{side} fourth common palmar digital artery",
            "along the outer side of the little finger",
            [0.7, 0.4, 0.05],
          ),
        ],
        width: 2.2,
        end: 1.4,
      },
    ],
  };
}

/** The radial nerve, round the back of the humerus to the front of the elbow. */
export function radial(body: Body, cords: Record<string, Course>): Course {
  const h = (share: number) => body.up("{side} humerus", share);
  const long = "long head of {side} triceps brachii";
  const lateral = "lateral head of {side} triceps brachii";
  const medial = "medial head of {side} triceps brachii";
  const groove = (share: number, out_: number, is: string) => {
    const z = h(share);
    const c = body.center("{side} humerus", "z", z);
    return mark(
      body,
      is,
      body.off(
        body.face("{side} humerus", body.off(c, { lateral: out_ }), "behind"),
        { behind: 2.5 },
      ),
      { behind: ["{side} humerus"], before: [lateral] },
    );
  };
  return {
    after: [`${WIKI}/Radial_nerve`, `${TMA}/radial-nerve/`],
    runs: [
      {
        through: [
          endOf(cords["posterior_cord"]!),
          beside(
            body,
            "{side} axillary artery",
            body.up("{side} axillary artery", 0.15),
            { behind: 7 },
            "behind the axillary artery, in front of the teres major",
          ),
          mark(
            body,
            "back between the long and the medial heads of the triceps",
            body.gap(long, medial, "z", h(0.66)),
            { before: [long] },
          ),
          groove(0.52, -3, "in the groove on the back of the humerus"),
          groove(0.4, 5, "down the groove, toward the outer side"),
          beside(
            body,
            "radial collateral branch of {side} deep brachial artery",
            h(0.24),
            { lateral: 2 },
            "through to the front, with the radial collateral artery",
          ),
          mark(
            body,
            "round the outer edge of the humerus",
            body.off(body.edge("{side} humerus", "z", h(0.17), "lateral"), {
              lateral: 3,
            }),
            { lateral: ["{side} humerus"] },
          ),
          mark(
            body,
            "in front of the outer knob of the elbow, between the brachialis and the brachioradialis",
            body.gap(
              "{side} brachialis",
              "{side} brachioradialis",
              "z",
              h(0.09),
            ),
            { before: ["{side} humerus"] },
          ),
          mark(
            body,
            "where it divides, in front of the radius's head",
            body.gap(
              "{side} brachialis",
              "{side} brachioradialis",
              "z",
              h(0.0),
            ),
          ),
        ],
        width: 6,
        end: 4.5,
      },
    ],
  };
}

/** The radial's two ends: the skin's, and the deep one to the back of the forearm. */
export function radialEnds(
  body: Body,
  trunk: Course,
): { superficial: Course; deep: Course } {
  const u = (share: number) => body.up("{side} ulna", share);
  const from = endOf(trunk);
  const artery = "{side} radial artery";
  const ed = "{side} extensor digitorum";
  const radius = "{side} radius";
  const vein = (z: number) =>
    mark(
      body,
      "over the back of the wrist's thumb side, with the cephalic vein",
      body.off(body.center("{side} cephalic vein", "z", z), { behind: 3 }),
    );
  return {
    superficial: {
      after: [
        `${WIKI}/Superficial_branch_of_the_radial_nerve`,
        `${ELSEVIER}/superficial-branch-of-radial-nerve/20785`,
      ],
      runs: [
        {
          through: [
            from,
            ...[0.75, 0.5, 0.3].map((s) =>
              beside(
                body,
                artery,
                u(s),
                { lateral: 4 },
                "under the brachioradialis, to the thumb side of the radial artery",
              ),
            ),
            mark(
              body,
              "out round the thumb side of the radius",
              body.off(body.edge(radius, "z", u(0.14), "lateral"), {
                lateral: 4,
              }),
              { lateral: [radius] },
            ),
            vein(u(0.0)),
            vein(u(-0.1)),
          ],
          width: 3,
          end: 2,
        },
      ],
    },
    deep: {
      after: [
        `${WIKI}/Deep_branch_of_the_radial_nerve`,
        `${ELSEVIER}/posterior-interosseous-nerve-of-forearm/16619`,
      ],
      runs: [
        {
          through: [
            from,
            mark(
              body,
              "through the supinator, round the neck of the radius",
              body.off(body.edge(radius, "z", u(0.83), "lateral"), {
                lateral: 4,
              }),
              { lateral: [radius] },
            ),
            mark(
              body,
              "behind the radius, out of the supinator",
              body.off(body.edge(radius, "z", u(0.74), "behind"), {
                behind: 4.5,
                lateral: 1,
              }),
              { behind: [radius], before: [ed] },
            ),
            mark(
              body,
              "between the long muscles of the back of the forearm and the deep ones",
              body.gap(ed, "{side} abductor pollicis longus", "z", u(0.5)),
              { before: [ed] },
            ),
            mark(
              body,
              "low in the forearm, under the extensor digitorum",
              body.gap(ed, "{side} extensor pollicis longus", "z", u(0.27)),
            ),
            mark(
              body,
              "to the back of the wrist",
              body.off(body.edge(radius, "z", u(0.06), "behind"), {
                behind: 1.5,
                medial: 2,
              }),
              { behind: [radius] },
            ),
          ],
          width: 3.5,
          end: 1.8,
        },
      ],
    },
  };
}

/** The axillary nerve, round the neck of the humerus under the deltoid. */
export function axillary(body: Body, cords: Record<string, Course>): Course {
  const artery = "{side} posterior circumflex humeral artery";
  const x = (mm: number) => out(body, mm);
  const c = body.center("{side} humerus", "z", body.up(artery, 0.5));
  const z = body.up(artery, 0.5);
  const back = body.off(
    body.face("{side} humerus", [c[0], c[1], z], "behind"),
    { behind: 4 },
  );
  const outer = body.edge("{side} humerus", "z", z, "lateral");
  const side = body.off(outer, { lateral: 4 });
  const corner = body.off(
    body.face("{side} humerus", body.off(outer, { medial: 5 }), "behind"),
    { behind: 4, lateral: 2 },
  );
  const front = (medial: number) =>
    body.off(
      body.face("{side} humerus", body.off(outer, { medial }), "before"),
      { before: 4 },
    );
  const inner = body.off(
    body.face(
      "{side} humerus",
      body.off(body.edge("{side} humerus", "z", z, "medial"), { lateral: 4 }),
      "behind",
    ),
    { behind: 3, medial: 3 },
  );
  return {
    after: [`${WIKI}/Axillary_nerve`, `${TMA}/axillary-nerve/`],
    runs: [
      {
        through: [
          endOf(cords["posterior_cord"]!),
          mark(
            body,
            "back through the quadrangular space, with the posterior circumflex humeral artery",
            body.off(body.center(artery, "x", x(152)), { above: 2 }),
          ),
          mark(body, "out of the space, behind the humerus", inner),
          mark(body, "behind the neck of the humerus", back, {
            behind: ["{side} humerus"],
            before: ["spinal part of {side} deltoid"],
          }),
          mark(body, "on round it, under the deltoid", corner, {
            behind: ["{side} humerus"],
          }),
          mark(
            body,
            "round to the deltoid, on the outer side of the humerus",
            side,
            { lateral: ["{side} humerus"] },
          ),
          mark(
            body,
            "round the front of the neck of the humerus, under the deltoid",
            front(4),
            { before: ["{side} humerus"] },
          ),
          mark(body, "on toward the deltoid's front edge", front(16), {
            before: ["{side} humerus"],
            behind: ["clavicular part of {side} deltoid"],
          }),
        ],
        width: 4.5,
        end: 3,
      },
    ],
  };
}

/** The musculocutaneous nerve, through the coracobrachialis, under the biceps. */
export function musculocutaneous(
  body: Body,
  cords: Record<string, Course>,
): Course {
  const h = (share: number) => body.up("{side} humerus", share);
  const short = "short head of {side} biceps brachii";
  const long = "long head of {side} biceps brachii";
  const brachialis = "{side} brachialis";
  return {
    after: [`${WIKI}/Musculocutaneous_nerve`, `${TMA}/musculocutaneous-nerve/`],
    runs: [
      {
        through: [
          endOf(cords["lateral_cord"]!),
          ...[
            ["outward, into the coracobrachialis", h(0.86)] as const,
            ["through the coracobrachialis", h(0.72)] as const,
          ].map(([is, z]) =>
            mark(
              body,
              is,
              body.off(body.center("{side} coracobrachialis", "z", z), {
                lateral: 3,
              }),
            ),
          ),
          mark(
            body,
            "between the biceps and the brachialis",
            body.gap(short, brachialis, "z", h(0.47)),
            { behind: [short] },
          ),
          mark(
            body,
            "lower, between the biceps and the brachialis",
            body.gap(long, brachialis, "z", h(0.28)),
            { behind: [long], before: [brachialis] },
          ),
          mark(
            body,
            "out beside the biceps's tendon, to the skin of the forearm",
            body.off(body.edge(long, "z", h(0.07), "lateral"), {
              lateral: 3,
              before: 1,
            }),
            { lateral: [long] },
          ),
        ],
        width: 4,
        end: 2.5,
      },
    ],
  };
}
