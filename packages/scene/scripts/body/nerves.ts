/**
 * The body's nerves beyond the eye's (scripts/body.ts), which no source
 * has: laid by landmark (scripts/course.ts), not modeled from a body.
 *
 * Each course is a line through points found on BodyParts3D's own
 * meshes, as two anatomy texts describe it: out of a foramen, between
 * two muscles, beside an artery. The courses are in courses-leg.ts,
 * courses-arm.ts, courses-hand-nerves.ts, courses-trunk.ts,
 * courses-ribs.ts and courses-head.ts, each with the pages it was taken
 * from; landmarks.ts finds the points. What a
 * landmark says the nerve lies behind, or beside, is measured as it is
 * laid, and no course may run through a bone: `wrongIn` says where one
 * does, and the figures are not made until none does
 * (notebooks/anatomy.md).
 *
 * A nerve's figure leaves out what would cover it in a body, as a
 * textbook's plate does, and says what in `lacks`.
 */

import type { FigureSpec, PartSpec } from "../anatomy.ts";
import type { Side } from "../bodyparts3d.ts";
import { fmaByLabel } from "../bodyparts3d.ts";
import type { Course, CourseRun, Landmark, V } from "../course.ts";
import { curveOf, joined, mirrored } from "../course.ts";
import { canalOf } from "../skeleton.ts";
import type { Context, Figure, System } from "./common.ts";
import { MIDLINE, partOf, structuresUnder } from "./common.ts";
import * as Arm from "./courses-arm.ts";
import * as HandNerves from "./courses-hand-nerves.ts";
import * as Head from "./courses-head.ts";
import * as Leg from "./courses-leg.ts";
import * as Ribs from "./courses-ribs.ts";
import * as Trunk from "./courses-trunk.ts";
import { Body, bones, mark, wrongIn } from "./landmarks.ts";

const HERNIATION = [
  "https://www.statpearls.com/articlelibrary/viewarticle/24453",
  "https://www.orthobullets.com/spine/2035/lumbar-disc-herniation",
];

/** How much of a disk its soft center is, across: the Atlas's, in disk_inside. */
const CENTER = 0.46;

/**
 * The soft center come out through a tear in the disk's ring, at its back
 * and to one side, as far as the root that passes there on its way down
 * to leave below the next vertebra. Its shape is its way out.
 */
function herniation(body: Body, root: PartSpec): PartSpec {
  const disk = "intervertebral disk of fourth lumbar vertebra";
  const z = Trunk.diskLevel(body, 4);
  const run = root.course!.runs[0]!;
  const [x, y] = run.through.reduce((m, l) =>
    Math.abs(l.at[2] - z) < Math.abs(m.at[2] - z) ? l : m,
  ).at;
  const back = body.face(disk, [x, y, z], "behind");
  const touch = y - run.width / 2;
  return {
    key: "herniation",
    name: "Herniation, the soft center pushed out through the ring",
    system: "disk_center",
    fma: ["FMA16066"],
    course: {
      after: HERNIATION,
      runs: [
        {
          through: [
            mark(body, "from the disk's soft center, at its back", [
              x * 0.55,
              back[1] - 9,
              z,
            ]),
            mark(body, "through the ring, behind and to the side", [
              x * 0.85,
              back[1] - 3,
              z,
            ]),
            mark(body, "against the front of the root that passes there", [
              x,
              touch - 3.5,
              z,
            ]),
          ],
          width: 6,
          end: 7.5,
        },
      ],
    },
  };
}

/** The disk a nerve is pinched by in the neck most: between C5 and C6. */
const NECK_DISK = "intervertebral disk of fifth cervical vertebra";
const NECK_AFTER = [
  "https://en.wikipedia.org/wiki/Radiculopathy",
  "https://en.wikipedia.org/wiki/Cervical_spinal_nerve_6",
  "https://www.merckmanuals.com/professional/musculoskeletal-and-connective-tissue-disorders/neck-and-back-pain/cervical-disc-herniation",
  "https://case.edu/med/neurology/NR/Herniated%20c56%20disk.htm",
];

/**
 * How wide the cord is in the neck (mm), the same along the short
 * stretch drawn; drawn round, though it is a flattened oval.
 */
const NECK_CORD = 13;
const CORD_AFTER = "https://en.wikipedia.org/wiki/Spinal_cord";

/** How high the back of the neck's disk is: the middle of its stretch by the canal. */
function neckLevel(body: Body): number {
  const { hi } = body.solid(NECK_DISK);
  const back = body.section(NECK_DISK, "y", hi[1] - 2).flat();
  const all = back.map((p) => p[2]);
  return (Math.min(...all) + Math.max(...all)) / 2;
}

/**
 * The same in the neck, where a root leaves straight out to the side at
 * the disk's own height: the soft center comes out at the disk's back
 * corner, where it lies nearest the root, and as far as the root.
 */
function neckHerniation(body: Body, root: PartSpec): PartSpec {
  const z = neckLevel(body);
  const disk = body.section(NECK_DISK, "z", z).flat();
  const line = curveOf(joined([root.course!])[0]![0]!);
  const away = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const [edge, at] = line
    .flatMap((q) => disk.map((d) => [d, q] as const))
    .reduce((m, c) => (away(...c) < away(...m) ? c : m));
  const gap = away(edge, at);
  const to = (by: number): V => {
    const k = by / gap;
    return [
      edge[0] + (at[0] - edge[0]) * k,
      edge[1] + (at[1] - edge[1]) * k,
      z,
    ];
  };
  return {
    key: "herniation",
    name: "Herniation, the soft center pushed out through the ring",
    system: "disk_center",
    fma: ["FMA16066"],
    course: {
      after: NECK_AFTER,
      runs: [
        {
          through: [
            mark(body, "from the disk's soft center, toward the root", to(-5)),
            mark(body, "through the ring, at its back corner", to(-1)),
            mark(body, "against the root that leaves there", to(gap - 2.5)),
          ],
          width: 3,
          end: 4,
        },
      ],
    },
  };
}

/** What lays each course, by the key of the part it is; the right limbs' unless it says. */
type Laying = Record<string, Course>;

function legs(body: Body): Laying {
  const sciatic = Leg.sciatic(body);
  const common = Leg.commonFibular(body, sciatic);
  const femoral = Leg.femoral(body);
  return {
    sciatic_nerve: sciatic,
    ...Leg.sciaticRoots(body, sciatic),
    tibial_nerve: Leg.tibial(body, sciatic),
    common_fibular_nerve: common,
    deep_fibular_nerve: Leg.deepFibular(body, common),
    superficial_fibular_nerve: Leg.superficialFibular(body, common),
    femoral_nerve: femoral,
    saphenous_nerve: Leg.saphenous(body, femoral),
  };
}

function arms(body: Body): Laying {
  const cords = Arm.plexus(body);
  const radial = Arm.radial(body, cords);
  const ends = Arm.radialEnds(body, radial);
  const ulnar = Arm.ulnar(body, cords);
  return {
    ...cords,
    median_nerve: Arm.median(body, cords),
    ulnar_nerve: ulnar,
    dorsal_ulnar_nerve: HandNerves.dorsalUlnar(body, ulnar),
    deep_ulnar_nerve: HandNerves.deepUlnar(body, ulnar),
    radial_nerve: radial,
    superficial_radial_nerve: HandNerves.superficialRadialHand(
      body,
      ends.superficial,
    ),
    deep_radial_nerve: ends.deep,
    axillary_nerve: Arm.axillary(body, cords),
    musculocutaneous_nerve: Arm.musculocutaneous(body, cords),
  };
}

/**
 * One side's nerves of the spine and the trunk, by their keys' ends;
 * `t1` is where that side's T1 root comes out, as the brachial plexus
 * is drawn.
 */
function trunkSide(body: Body, t1: Landmark): Laying {
  return {
    ...Object.fromEntries(
      ([1, 2, 3, 4, 5, 6] as const).map((n) => [
        n === 6 ? "s1_root" : `l${n}_root`,
        Trunk.lumbarRoot(body, n),
      ]),
    ),
    femoral_roots: Trunk.femoralRoots(body, Leg.femoral(body)),
    sacral_roots: Trunk.sacralRoots(body),
    vagus_nerve: Trunk.vagus(body),
    phrenic_nerve: Trunk.phrenic(body),
    intercostal_nerves: Ribs.fromCord(
      body,
      Trunk.cord(body),
      Ribs.intercostals(body),
      t1,
    ),
  };
}

/** Both sides' runs of each course, as one part draws a pair. */
const pairs = (right: Laying, left: Laying): Laying =>
  Object.fromEntries(
    Object.entries(right).map(([k, c]) => [
      k,
      { after: c.after, runs: [...c.runs, ...left[k]!.runs] },
    ]),
  );

/**
 * A nerve as far as its first run goes, without what it divides into
 * there and past there: the median and the ulnar to the hand, without
 * the fingers' branches, which at a whole body's size are threads.
 */
function beforeHand(course: Course): Course {
  const past = new Set([course.runs[0]!.through.at(-1)!.at.join()]);
  const runs = course.runs.filter((r) => {
    if (!past.has(r.through[0]!.at.join())) {
      return true;
    }
    past.add(r.through.at(-1)!.at.join());
    return false;
  });
  return { after: course.after, runs };
}

/**
 * A nerve from where it first lies below `z` on: for a figure of the hand,
 * which draws neither the plexus the arm's nerves come from nor where they
 * part, so that the median and the ulnar don't start there at one point
 * with nothing coming into it.
 */
function below(course: Course, z: number): Course {
  return {
    after: course.after,
    runs: course.runs.flatMap((r) => {
      const i = r.through.findIndex((l) => l.at[2] < z);
      return i < 0 ? [] : [{ ...r, through: r.through.slice(i) }];
    }),
  };
}

/** Every course laid, each key's, and what is wrong with any. */
export function layAll(ctx: Context): {
  readonly limb: Laying;
  /** The left leg's, by the right's keys. */
  readonly leftLeg: Laying;
  readonly trunk: Laying;
  /** The cranial nerves at the brain's base, each both sides'. */
  readonly head: Laying;
  readonly wrong: readonly string[];
} {
  const body = { right: new Body(ctx, "right"), left: new Body(ctx, "left") };
  const limb = { ...legs(body.right), ...arms(body.right) };
  const leftLeg = legs(body.left);
  // The left arm's nerves are drawn as the right's mirror (nervous_system).
  const t1: Course = {
    after: [],
    runs: [
      {
        through: [Arm.plexus(body.right)["t1_root"]!.runs[0]!.through[0]!],
        width: 1,
      },
    ],
  };
  const t1Of = {
    right: t1.runs[0]!.through[0]!,
    left: mirrored(t1, MIDLINE).runs[0]!.through[0]!,
  };
  const sides = (["right", "left"] as const).map(
    (side) =>
      [
        side,
        Object.fromEntries(
          Object.entries(trunkSide(body[side], t1Of[side])).map(([k, c]) => [
            `${side}_${k}`,
            c,
          ]),
        ),
      ] as const,
  );
  const heads = {
    right: Head.cranial(body.right),
    left: Head.cranial(body.left),
  };
  const middle = {
    spinal_cord: Trunk.cord(body.right),
    brachial_roots: Arm.cordRoots(body.right, Trunk.cord(body.right)),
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
  const ends = {
    spinal_cord_end: middle.spinal_cord_end,
    last_sacral_roots: middle.last_sacral_roots,
  };
  return {
    limb,
    leftLeg,
    head: pairs(heads.right, heads.left),
    trunk: { ...sides[0]![1], ...sides[1]![1], ...middle },
    wrong: [
      ...wrong(limb, "right"),
      ...sides.flatMap(([side, laying]) => wrong(laying, side)),
      ...wrong(leftLeg, "left"),
      ...wrong(heads.right, "right"),
      ...wrong(heads.left, "left"),
      ...wrong(
        {
          spinal_cord: middle.spinal_cord,
          brachial_roots: middle.brachial_roots,
        },
        "right",
      ),
      ...wrong(ends, "right"),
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
  dorsal_ulnar_nerve: [
    "Dorsal branch of the ulnar nerve",
    "Dorsal branch of right ulnar nerve",
  ],
  deep_ulnar_nerve: [
    "Deep branch of the ulnar nerve",
    "Deep branch of right ulnar nerve",
  ],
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
  right_intercostal_nerves: [
    "Intercostal nerves, and the subcostal under the last rib",
    "Intercostal nerve",
  ],
  left_intercostal_nerves: [
    "Intercostal nerves, and the subcostal under the last rib",
    "Intercostal nerve",
  ],
  spinal_cord: ["Spinal cord", "Spinal cord"],
  olfactory_nerve: ["Olfactory nerve (I), for smell", "Olfactory nerve"],
  oculomotor_nerve: [
    "Oculomotor nerve (III), which moves the eye and lifts the lid",
    "Oculomotor nerve",
  ],
  trigeminal_nerve: [
    "Trigeminal nerve (V), for the face's feeling and chewing",
    "Trigeminal nerve",
  ],
  abducens_nerve: [
    "Abducens nerve (VI), which turns the eye out",
    "Abducens nerve",
  ],
  facial_nerve: ["Facial nerve (VII), which moves the face", "Facial nerve"],
  vestibulocochlear_nerve: [
    "Vestibulocochlear nerve (VIII), for hearing and balance",
    "Vestibulocochlear nerve",
  ],
  glossopharyngeal_nerve: [
    "Glossopharyngeal nerve (IX), for the throat and taste",
    "Glossopharyngeal nerve",
  ],
  vagus_nerve: [
    "Vagus nerve (X), to the throat, heart, lungs and gut",
    "Vagus nerve",
  ],
  accessory_nerve: [
    "Accessory nerve (XI), which turns the head and lifts the shoulder",
    "Spinal accessory nerve",
  ],
  hypoglossal_nerve: [
    "Hypoglossal nerve (XII), which moves the tongue",
    "Hypoglossal nerve",
  ],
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

/** A nerve as a part, by its key; and the left leg's courses, by the right's keys. */
export type Nerve = ((key: string) => PartSpec) & {
  readonly leftLeg: Laying;
  /** Every course by its key, those that are no part alone among them. */
  readonly laid: Laying;
};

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
  const { limb, leftLeg, trunk, head, wrong } = layAll(ctx);
  if (wrong.length > 0) {
    throw new Error(`a nerve is laid wrong:\n  ${wrong.join("\n  ")}`);
  }
  const all: Laying = {
    ...limb,
    ...trunk,
    ...head,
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
  const part = (key: string): PartSpec => {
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
  return Object.assign(part, { leftLeg, laid: all });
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
  // The disk between L4 and L5 cut across from above, with the roots
  // behind it and, where the disk is torn, what has come out of it.
  const diskCut = (out: readonly PartSpec[]) => {
    const roots = [
      ...rootKeys.filter((k) => /_(l4|l5|s1)_/.test(k)),
      "last_sacral_roots",
    ].map((k) => nerve(k));
    const cut = [...out, lumbar[4]!, disks[3]!, ...roots].map((p) => p.key);
    return {
      view: "top" as const,
      width: 1200,
      regions: ["back", "abdomen"],
      systems: ["nervous", "skeletal"],
      cut: {
        parts: cut,
        at: 0,
        plane: Trunk.diskLevel(new Body(ctx, "right"), 4),
      },
      parts: [
        ...roots,
        ...out,
        {
          key: "nucleus_pulposus",
          name: "Soft center of the disk (nucleus pulposus)",
          system: "disk_center",
          fma: ["FMA16066"],
          inside: { of: "disk_l4_l5", share: CENTER, after: HERNIATION },
        },
        disks[3]!,
        lumbar[4]!,
        canalOf("l5", "lumbar"),
      ],
    };
  };
  // The neck's, between C5 and C6, with the cord and the two C6 nerves.
  const neck = new Body(ctx, "right");
  const c6 = nerve("c6_root");
  const c6Course: Course = {
    after: [...c6.course!.after, ...NECK_AFTER],
    runs: [nerve.laid["brachial_roots"]!.runs[1]!, c6.course!.runs[0]!],
  };
  const c6Nerves = (["right", "left"] as const).map((side): PartSpec => ({
    ...c6,
    key: `${side}_c6_root`,
    name: `${side === "right" ? "Right" : "Left"} C6 nerve root`,
    course: side === "right" ? c6Course : mirrored(c6Course, MIDLINE),
  }));
  // The cord only where the vertebra is: below, it bends back down the
  // spine and would show behind it from above.
  const cord = nerve("spinal_cord");
  const level = neckLevel(neck);
  const cordRun = cord.course!.runs[0]!;
  const near = cordRun.through.filter((l) => Math.abs(l.at[2] - level) < 25);
  if (near.length < 2) {
    throw new Error("the cord has no two points laid by the neck's disk");
  }
  const neckParts = [
    neckHerniation(neck, c6Nerves[0]!),
    {
      ...cord,
      course: {
        after: [...cord.course!.after, CORD_AFTER],
        runs: [{ ...cordRun, through: near, width: NECK_CORD, end: NECK_CORD }],
      },
    },
    ...c6Nerves,
    of("disk_c5_c6", "Disk between C5 and C6", "cartilage", [NECK_DISK]),
    of("c6", "Sixth cervical vertebra (C6)", "bone", [
      "sixth cervical vertebra",
    ]),
  ];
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
  const handBones = [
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
  ];
  const hand = of("hand_bones", "Wrist and hand bones", "bone", handBones);
  // The elbow, where the radius's head is: a figure of the hand draws the
  // arm's nerves from there.
  const elbow = new Body(ctx, "right").solid("{side} radius").hi[2];
  const handPlace = {
    regions: regions("upper limb"),
    systems: ["nervous"],
    clip: {
      parts: [],
      // The whole hand, and the forearm's last few centimeters, where the
      // ulnar nerve's dorsal branch leaves it, which the pronator
      // quadratus spans.
      concepts: [...handBones, "right pronator quadratus"],
      margin: 15,
    },
  };
  const armNerves = [
    "brachial_plexus",
    "median_nerve",
    "ulnar_nerve",
    "radial_nerve",
    "superficial_radial_nerve",
    "deep_radial_nerve",
    "dorsal_ulnar_nerve",
    "deep_ulnar_nerve",
    "axillary_nerve",
    "musculocutaneous_nerve",
  ];
  const rootKeys = (["right", "left"] as const).flatMap((s) =>
    ["l1", "l2", "l3", "l4", "l5", "s1"].map((r) => `${s}_${r}_root`),
  );
  // Both limbs'. The left leg's are its own; the left arm's the right's
  // mirror, as the source's left hand lacks some of the arteries they are
  // laid beside.
  const both = (
    key: string,
    name: string,
    of = [key],
    as = (c: Course) => c,
  ): PartSpec => {
    const { after } = nerve.laid[of[0]!]!;
    const runs = of.flatMap((k) => as(nerve.laid[k]!).runs);
    const own = of.every((k) => k in nerve.leftLeg);
    const left = own
      ? of.flatMap((k) => nerve.leftLeg[k]!.runs)
      : mirrored({ after, runs }, MIDLINE).runs;
    return {
      ...nerve(key),
      name,
      course: { after, runs: [...runs, ...left] },
    };
  };
  const femoralPair = both("femoral_nerve", "Femoral nerve", [
    "femoral_nerve",
    "saphenous_nerve",
  ]);
  // Where the sciatic nerve is drawn, the fifth lumbar root goes on into
  // it from under its vertebra's pedicle, so its own stretch past there
  // would double it.
  const onward = new Set(
    [nerve("l5_root").course!, nerve.leftLeg["l5_root"]!].map((c) =>
      c.runs[0]!.through[0]!.at.join(),
    ),
  );
  const goesOn = (run: CourseRun): CourseRun => {
    const i = run.through.findIndex((l) => onward.has(l.at.join()));
    return i < 0 ? run : { ...run, through: run.through.slice(0, i + 1) };
  };
  const leg = { regions: regions("lower limb"), systems: ["nervous"] };
  const armPlace = { regions: regions("upper limb"), systems: ["nervous"] };
  const brain = (...names: string[]) =>
    names.flatMap((n) => [`left ${n}`, `right ${n}`]);
  const specs: Record<string, FigureSpec> = {
    nervous_system: {
      title:
        "The nervous system, from the front: the brain, the spinal cord and the body's main nerves",
      view: "front",
      height: 2400,
      regions: regions(
        "head",
        "neck",
        "back",
        "thorax",
        "abdomen",
        "pelvis",
        "upper limb",
        "lower limb",
      ),
      systems: ["nervous"],
      parts: [
        of("brain", "Brain", "organ", [
          ...brain("frontal lobe", "parietal lobe", "temporal lobe"),
          ...brain("occipital lobe"),
          "cerebellum",
        ]),
        of("brainstem", "Brainstem", "brainstem", [
          "midbrain",
          "pons",
          "medulla oblongata",
        ]),
        nerve("spinal_cord"),
        both(
          "brachial_plexus",
          "Brachial plexus, the arm's nerves leaving the neck",
          ["brachial_plexus", "brachial_roots"],
        ),
        both("median_nerve", "Median nerve", ["median_nerve"], beforeHand),
        both("ulnar_nerve", "Ulnar nerve", ["ulnar_nerve"], beforeHand),
        both(
          "radial_nerve",
          "Radial nerve",
          ["radial_nerve", "superficial_radial_nerve", "deep_radial_nerve"],
          (c) =>
            c === nerve.laid["superficial_radial_nerve"] ? beforeHand(c) : c,
        ),
        both("musculocutaneous_nerve", "Musculocutaneous nerve"),
        both("axillary_nerve", "Axillary nerve"),
        {
          ...nerve("right_vagus_nerve"),
          key: "vagus_nerve",
          name: "Vagus nerves",
          fma: nerve("vagus_nerve").fma ?? [],
          course: {
            after: nerve("right_vagus_nerve").course!.after,
            runs: [
              ...nerve("vagus_nerve").course!.runs,
              ...nerve("right_vagus_nerve").course!.runs,
              ...nerve("left_vagus_nerve").course!.runs,
            ],
          },
        },
        {
          ...nerve("last_sacral_roots"),
          key: "lumbar_roots",
          name: "Nerve roots of the lower back (cauda equina)",
          course: {
            after: nerve("last_sacral_roots").course!.after,
            runs: [
              ...rootKeys.flatMap((k) => nerve(k).course!.runs.map(goesOn)),
              ...nerve("last_sacral_roots").course!.runs,
              ...(["right", "left"] as const).flatMap(
                (s) => nerve.laid[`${s}_sacral_roots`]!.runs,
              ),
            ],
          },
        },
        {
          ...femoralPair,
          course: {
            after: femoralPair.course!.after,
            runs: [
              ...(["right", "left"] as const).flatMap(
                (s) => nerve.laid[`${s}_femoral_roots`]!.runs,
              ),
              ...femoralPair.course!.runs,
            ],
          },
        },
        both("sciatic_nerve", "Sciatic nerve", [
          "l4_root",
          "l5_root",
          "s1_root",
          "s2_root",
          "s3_root",
          "sciatic_nerve",
        ]),
        both("tibial_nerve", "Tibial nerve"),
        both("common_fibular_nerve", "Common fibular (peroneal) nerve", [
          "common_fibular_nerve",
          "deep_fibular_nerve",
          "superficial_fibular_nerve",
        ]),
        {
          ...nerve("right_intercostal_nerves"),
          key: "intercostal_nerves",
          course: {
            after: nerve("right_intercostal_nerves").course!.after,
            runs: (["right", "left"] as const).flatMap(
              (s) => nerve.laid[`${s}_intercostal_nerves`]!.runs,
            ),
          },
        },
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
        "the smaller branches, and those of the nerves between the ribs (intercostal_nerves draws where they run)",
        "where the first lumbar nerve goes on to the groin, and the last sacral nerves in the pelvis",
        "the nerves of the skin",
        "the median and ulnar nerves' branches in the hand (arm_nerves draws them)",
        "the left arm's own nerves: they are the right's, mirrored",
      ],
    },
    cranial_nerves: {
      title:
        "The twelve pairs of cranial nerves at the base of the brain, from below",
      view: "bottom",
      width: 1400,
      regions: regions("head"),
      systems: ["nervous"],
      clip: {
        parts: ["olfactory_nerve", "trigeminal_nerve", "accessory_nerve"],
        margin: 9,
      },
      parts: [
        nerve("olfactory_nerve"),
        of("optic_nerve", "Optic nerve (II), for sight", "nerve", [
          "left optic nerve",
          "right optic nerve",
          "optic chiasm",
        ]),
        nerve("oculomotor_nerve"),
        of(
          "trochlear_nerve",
          "Trochlear nerve (IV), which turns the eye down",
          "nerve",
          ["left trochlear nerve", "right trochlear nerve"],
        ),
        ...[
          "trigeminal_nerve",
          "abducens_nerve",
          "facial_nerve",
          "vestibulocochlear_nerve",
          "glossopharyngeal_nerve",
          "vagus_nerve",
          "accessory_nerve",
          "hypoglossal_nerve",
        ].map((k) => nerve(k)),
        of("pituitary_gland", "Pituitary gland", "gland", ["pituitary gland"]),
        of("pons", "Pons", "brainstem", ["pons"]),
        of("medulla_oblongata", "Medulla", "brainstem", ["medulla oblongata"]),
        of("cerebellum", "Cerebellum", "cerebellum", ["cerebellum"]),
        of("frontal_lobes", "Frontal lobes", "frontal", brain("frontal lobe")),
        of(
          "temporal_lobes",
          "Temporal lobes",
          "temporal",
          brain("temporal lobe"),
        ),
      ],
      lacks: [
        "the nerves past the skull: each is drawn to the opening it leaves by",
        "the skull itself, and the arteries between the nerves",
        "the small roots each nerve gathers from",
      ],
    },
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
      clip: { parts: ["l5", "disk_l4_l5"], margin: 6 },
      ...diskCut([]),
      lacks: [
        "the sac round the roots (the dura)",
        "the ligaments and joint capsules",
        "a herniated disk: this one is healthy (herniated_disk draws one)",
      ],
    },
    herniated_disk: {
      title:
        "A herniated disk between L4 and L5 that pinches a nerve, the right L5's root, cut across, from above",
      clip: { parts: ["disk_l4_l5"], margin: 24 },
      ...diskCut([herniation(new Body(ctx, "right"), nerve("right_l5_root"))]),
      lacks: [
        "the sac round the roots (the dura)",
        "the ligaments and joint capsules",
        "the root's swelling, and how far it is pushed aside",
      ],
    },
    neck_pinched_nerve: {
      title:
        "A pinched nerve in the neck: a herniated disk between C5 and C6 against the right C6's root, cut across, from above",
      view: "top",
      width: 1200,
      regions: ["neck", "back"],
      systems: ["nervous", "skeletal"],
      // Close round the disk and the canal, where the soft center meets
      // the root: the vertebra's sides and the roots run on past it.
      clip: { parts: ["disk_c5_c6", "spinal_canal"], margin: 14 },
      // The roots whole, from the cord out through the gap between the
      // vertebrae, as they run over the disk's back corner.
      cut: {
        parts: neckParts
          .map((p) => p.key)
          .filter((k) => !k.endsWith("_c6_root")),
        at: 0,
        plane: level,
      },
      parts: [
        ...neckParts.slice(0, 4),
        {
          key: "nucleus_pulposus",
          name: "Soft center of the disk (nucleus pulposus)",
          system: "disk_center",
          fma: ["FMA16066"],
          inside: { of: "disk_c5_c6", share: CENTER, after: HERNIATION },
        },
        ...neckParts.slice(4),
        canalOf("c6", "cervical"),
      ],
      lacks: [
        "the sac round the cord and the roots (the dura), and each root's own two parts, one for feeling and one for moving",
        "the ligaments and joint capsules, and the artery that runs up through the vertebra's side holes",
        "a bone spur, which can pinch a root there too",
        "the root's swelling, and how far it is pushed aside",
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
      // The ulnar's deep branch lies in the palm, behind the hand's bones.
      parts: [
        ...armNerves
          .filter((k) => k !== "deep_ulnar_nerve")
          .map((k) => nerve(k)),
        ...arm,
        scapula,
        hand,
      ],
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
    hand_nerves: {
      title:
        "The nerves of the right hand, from the palm: the median and the ulnar, and the ulnar's deep branch",
      view: "front",
      width: 1000,
      ...handPlace,
      parts: [
        ...["median_nerve", "ulnar_nerve"].map((k) => ({
          ...nerve(k),
          course: below(nerve(k).course!, elbow),
        })),
        nerve("deep_ulnar_nerve"),
        of("deep_palmar_arch", "Deep palmar arch", "artery", [
          "right deep palmar arch",
        ]),
        of("pisiform", "Pisiform", "bone", ["right pisiform"]),
        of("hamate", "Hamate", "bone", ["right hamate"]),
        of(
          "hand_bones",
          "Wrist and hand bones",
          "bone",
          handBones.filter((b) => !/pisiform|hamate/.test(b)),
        ),
        ...arm.filter((p) => p.key !== "humerus"),
      ],
      lacks: [
        "the muscles of the palm, the little finger's and the thumb's, taken away",
        "the band that roofs the canal by the pisiform",
        "the deep branch's twigs to the muscles",
        "the palm's skin branches",
      ],
    },
    hand_nerves_back: {
      title:
        "The nerves of the back of the right hand: the radial nerve's superficial branch and the ulnar nerve's dorsal branch",
      view: "back",
      width: 1000,
      ...handPlace,
      parts: [
        nerve("superficial_radial_nerve"),
        nerve("dorsal_ulnar_nerve"),
        nerve("ulnar_nerve"),
        {
          ...of(
            "dorsal_digital_arteries",
            "Dorsal digital arteries",
            "artery",
            ["set of dorsal digital arteries"],
          ),
          // The right hand's set, which the lists name only by its class.
          elements: ["FJ2346"],
        },
        hand,
        ...arm.filter((p) => p.key !== "humerus"),
      ],
      lacks: [
        "the tendons on the back of the hand",
        "the veins of the back of the hand",
        "the twig by which the ulnar's dorsal branch joins the radial's at the middle and ring fingers",
        "the left hand, the right's mirror",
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
    intercostal_nerves: {
      title:
        "The nerves between the ribs, seen from inside the chest's right half: each round under its rib, below its artery",
      view: "left",
      // The spine and the breastbone halved down the middle, so the
      // nerves show from their foramina on.
      cut: {
        parts: ["thoracic_vertebrae", "sternum"],
        at: 0,
        plane: MIDLINE,
      },
      height: 1400,
      regions: regions("thorax", "back"),
      systems: ["nervous"],
      parts: [
        {
          ...nerve("right_intercostal_nerves"),
          key: "intercostal_nerves",
          course: Ribs.fromForamen(nerve("right_intercostal_nerves").course!),
        },
        {
          ...of(
            "intercostal_arteries",
            "Intercostal arteries",
            "oxygenated",
            [1, 2]
              .map(
                (n) => `right ${Ribs.RIB[n - 1]} posterior intercostal artery`,
              )
              .concat("right subcostal artery"),
          ),
          elements: [
            ...[1, 2].flatMap((n) =>
              structuresUnder(ctx, [
                `right ${Ribs.RIB[n - 1]} posterior intercostal artery`,
              ]).flatMap((s) => s.els),
            ),
            "FJ1961",
            ...structuresUnder(ctx, ["right subcostal artery"]).flatMap(
              (s) => s.els,
            ),
          ],
        },
        of(
          "ribs",
          "Ribs",
          "bone",
          Ribs.RIB.map((r) => `right ${r} rib`),
        ),
        partOf(
          "costal_cartilages",
          "Costal cartilages",
          "cartilage",
          structuresUnder(ctx, ["costal cartilage"]).filter(
            (s) => s.lies === "right",
          ),
        ),
        of("sternum", "Breastbone (sternum)", "bone", ["sternum"]),
        of(
          "thoracic_vertebrae",
          "Thoracic vertebrae",
          "bone",
          Ribs.RIB.map((r) => `${r} thoracic vertebra`),
        ),
      ],
      lacks: [
        "the muscles between the ribs, taken away, and the lung and its lining inside",
        "the veins that run above the arteries",
        "the nerves' branches to the skin, at the side and the front",
        "where the lower nerves go on, past the ribs, into the wall of the belly",
        "the left side's, which are the right's, mirrored",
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
    gut_microbiome: {
      title:
        "What the gut's microbes do: the bowel, where they live and ferment fiber, and the vagus nerves to the brain, from the front",
      view: "front",
      width: 800,
      regions: regions("head", "neck", "thorax", "abdomen"),
      systems: ["digestive", "nervous"],
      motion: "gut_microbiome",
      // The small intestine is there to show how few live in it, whole:
      // its last part, where some of its diseases are, isn't told apart.
      subject: [
        "ascending_colon",
        "transverse_colon",
        "descending_colon",
        "right_vagus_nerve",
        "left_vagus_nerve",
        "brain",
        "brainstem",
      ],
      cites: [
        "sender_2016",
        "den_besten_2013",
        "hill_1997",
        "kronsteiner_2024",
      ],
      // Room for what goes out through the colon's wall.
      clip: { margin: 14 },
      parts: [
        of("ascending_colon", "Colon, going up (ascending)", "colon", [
          "ascending colon",
        ]),
        of("transverse_colon", "Colon, going across (transverse)", "colon", [
          "transverse colon",
        ]),
        of("descending_colon", "Colon, going down (descending)", "colon", [
          "descending colon",
        ]),
        of("rectum", "Rectum", "colon", ["rectum"]),
        of("small_intestine", "Small intestine", "gut", ["small intestine"]),
        nerve("right_vagus_nerve"),
        nerve("left_vagus_nerve"),
        of("brain", "Brain", "organ", [
          ...brain("frontal lobe", "parietal lobe", "temporal lobe"),
          ...brain("occipital lobe"),
          "cerebellum",
        ]),
        of("brainstem", "Brainstem", "brainstem", [
          "midbrain",
          "pons",
          "medulla oblongata",
        ]),
        of("stomach", "Stomach", "context", ["stomach"]),
        of("esophagus", "Gullet (esophagus)", "context", ["esophagus"]),
      ],
      lacks: [
        "the vagus nerves' branches to the bowel, so what goes between it and the stomach is drawn straight",
        "the blood that carries what the microbes make, and the gut's own nerves",
        "the liver, the heart and the lungs, taken away",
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
