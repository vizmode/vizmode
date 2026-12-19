/**
 * The nerves of the back of the hand and the deep palm (scripts/body/
 * nerves.ts), which no source has a mesh for: the radial nerve's
 * superficial branch on into its dorsal digital nerves, and the ulnar
 * nerve's dorsal and deep branches, each through landmarks found on the
 * meshes (landmarks.ts), as the arm's nerves are (courses-arm.ts).
 */

import type { Course, CourseRun, Landmark, V } from "../course.ts";
import { curveOf, joined } from "../course.ts";
import type { Body } from "./landmarks.ts";
import { mark, mid } from "./landmarks.ts";

const WIKI = "https://en.wikipedia.org/wiki";
const TMA = "https://teachmeanatomy.info/upper-limb/nerves";

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: V, b: V, t = 1): V => [
  a[0] + b[0] * t,
  a[1] + b[1] * t,
  a[2] + b[2] * t,
];
const unit = (a: V): V => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

const FINGERS = [
  "thumb",
  "index finger",
  "middle finger",
  "ring finger",
  "little finger",
] as const;
type Finger = (typeof FINGERS)[number];
/** Which side of a finger: the thumb's side or the little finger's. */
type Side = "lateral" | "medial";

const METACARPAL = ["first", "second", "third", "fourth", "fifth"] as const;
const metacarpal = (i: number) => `{side} ${METACARPAL[i]} metacarpal bone`;

/** Where the dorsal digital arteries lie on the fingers where the source has none (mm): their mean on the others. */
const ASIDE = 4.5;
const BACK = 3;
/** How near that a section of the arteries is the one at that side (mm). */
const NEAR = 4;
/** How far past its artery, toward the skin, a digital nerve is drawn (mm), so both show. */
const OVER = 1.5;
/** Within this of a thumb bone's middle, an artery is the thumb's (mm). */
const THUMB = 15;
/** How far behind the metacarpals' backs the nerves cross the hand (mm), in its fascia. */
const FASCIA = 4;

/**
 * The dorsal digital arteries, one set of meshes a side, which the lists
 * name only by its class.
 */
const arteries = (body: Body) => (body.side === "right" ? "FJ2346" : "FJ2318");

/** The middles of the separate pieces of a section. */
function pieces(points: readonly V[]): V[] {
  const groups: V[][] = [];
  for (const p of points) {
    const near = groups.filter((g) =>
      g.some((q) => Math.hypot(...minus(p, q)) < 2.5),
    );
    const into = [p, ...near.flat()];
    for (const g of near) {
      groups.splice(groups.indexOf(g), 1);
    }
    groups.push(into);
  }
  return groups.map((g) =>
    g.reduce((s, p) => plus(s, p, 1 / g.length), [0, 0, 0] as V),
  );
}

/**
 * A dorsal digital nerve along one side of a finger, with its artery: in
 * cuts square to each phalanx, the artery's section on that side, or
 * where the arteries lie on the other fingers where the source has none.
 * It reaches the middle phalanx's end, short of the nail bed, which the
 * median nerve's palmar branches supply; the thumb's, its first
 * phalanx's.
 */
function digital(body: Body, finger: Finger, side: Side): Landmark[] {
  const lateral = body.way("lateral");
  const behind = body.way("behind");
  const phalanges = finger === "thumb" ? ["proximal"] : ["proximal", "middle"];
  const which = side === "lateral" ? "thumb's" : "little finger's";
  return phalanges.flatMap((ph) => {
    const bone = `${ph} phalanx of {side} ${finger}`;
    const top = body.center(bone, "z", body.up(bone, 0.85));
    const bottom = body.center(bone, "z", body.up(bone, 0.15));
    const along = unit(minus(bottom, top));
    const across = unit(plus(lateral, along, -dot(lateral, along)));
    const back = unit(plus(behind, along, -dot(behind, along)));
    const way = side === "lateral" ? 1 : -1;
    // On the bone's back, and never in it.
    const outOf = (bone: string, q: V): V => {
      let at = q;
      while (body.holds(bone, at)) {
        at = plus(at, back, 0.5);
      }
      return at === q ? q : plus(at, back, 1);
    };
    return [0.2, 0.5, 0.8].map((t) => {
      const p = mid(top, bottom, t);
      const expect = plus(plus(p, across, way * ASIDE), back, BACK);
      const cut = body.across(arteries(body), p, along).flat();
      const found = pieces(cut)
        .filter((c) => Math.hypot(...minus(c, expect)) < NEAR)
        .sort(
          (a, b) =>
            Math.hypot(...minus(a, expect)) - Math.hypot(...minus(b, expect)),
        )[0];
      return mark(
        body,
        `along the back of the ${finger}'s ${ph} phalanx, on its ${which} side${found === undefined ? "" : ", with its artery"}`,
        outOf(bone, plus(found ?? expect, back, OVER)),
      );
    });
  });
}

/**
 * The thumb's two proper palmar digital nerves, from where the median
 * nerve divides in the palm: one along each side of it, with the branch
 * of its main artery there, in cuts square to its bones, and toward its
 * palm side of the artery, as the nerves lie nearer the skin. The thumb
 * is turned, so its palm side faces in across the hand.
 */
export function thumbPalmar(body: Body, palm: Landmark): CourseRun[] {
  const lateral = body.way("lateral");
  const before = body.way("before");
  const artery = "{side} arteria princeps pollicis";
  // Both arteries, the thumb's outer side's first, and a step toward its
  // palm side, `t` of the way down a bone.
  const at = (bone: string, t: number): readonly [V, V] => {
    const top = body.center(bone, "z", body.up(bone, 0.85));
    const bottom = body.center(bone, "z", body.up(bone, 0.15));
    const along = unit(minus(bottom, top));
    const p = mid(top, bottom, t);
    const sides = pieces(body.across(artery, p, along).flat())
      .filter((c) => Math.hypot(...minus(c, p)) < THUMB)
      .sort((a, b) => dot(b, lateral) - dot(a, lateral));
    if (sides.length !== 2) {
      throw new Error(`${sides.length} arteries beside the ${bone}`);
    }
    const [outer, inner] = [sides[0]!, sides[1]!];
    const across = unit(minus(outer, inner));
    const front = plus(before, along, -dot(before, along));
    const palmar = unit(plus(front, across, -dot(front, across)));
    return [plus(outer, palmar, OVER), plus(inner, palmar, OVER)];
  };
  const where = [
    ["{side} first metacarpal bone", 1, "beside the thumb's knuckle"],
    ["proximal phalanx of {side} thumb", 0.25, "along the thumb"],
    ["proximal phalanx of {side} thumb", 0.75, "along the thumb"],
    ["distal phalanx of {side} thumb", 0.5, "to the ball of its tip"],
  ] as const;
  return ([0, 1] as const).map((i) => ({
    through: [
      palm,
      // The inner one crosses the web of the thumb, clear of its knuckle.
      ...where
        .slice(i)
        .map(([bone, t, is]) =>
          mark(
            body,
            `${is}, on its ${i === 0 ? "outer side" : "side toward the index finger"}, with its artery`,
            at(bone, t)[i],
          ),
        ),
    ],
    width: 2.2,
    end: 1.4,
  }));
}

/**
 * Over the back of the hand, between two metacarpals, `share` of the way
 * up them: midway between their middles, in the fascia behind their
 * backs.
 */
function overSpace(body: Body, i: number, share: number, is: string): Landmark {
  const [a, b] = [metacarpal(i), metacarpal(i + 1)];
  const c = (m: string) => body.center(m, "z", body.up(m, share));
  const behind = body.way("behind");
  const m = mid(c(a), c(b));
  const back = Math.max(
    ...[a, b].flatMap((n) =>
      body
        .section(n, "z", m[2])
        .flat()
        .map((p) => dot(p, behind)),
    ),
  );
  return mark(body, is, plus(m, behind, back + FASCIA - dot(m, behind)));
}

/**
 * The radial nerve's superficial branch on from the back of the wrist:
 * it divides into a lateral branch, to the thumb's outer side, and a
 * medial, whose four digital nerves go to the thumb's inner side, the
 * index finger's outer, and the sides the index and middle fingers, and
 * the middle and ring fingers, share. Each runs with its dorsal digital
 * artery.
 */
export function superficialRadialHand(body: Body, branch: Course): Course {
  const from = branch.runs[0]!.through.at(-1)!;
  const space = (i: number, share: number) =>
    overSpace(
      body,
      i,
      share,
      `over the back of the hand, between the ${METACARPAL[i]} and ${METACARPAL[i + 1]} metacarpals`,
    );
  const first = space(0, 0.5);
  const second = space(1, 0.15);
  const third = space(2, 0.15);
  const run = (through: Landmark[]): CourseRun => ({
    through,
    width: 1.4,
    end: 1,
  });
  return {
    after: [
      ...branch.after,
      `${WIKI}/Radial_nerve`,
      `${WIKI}/Dorsal_digital_nerves_of_radial_nerve`,
      `${TMA}/radial-nerve/`,
    ],
    runs: [
      ...branch.runs,
      run([from, ...digital(body, "thumb", "lateral")]),
      { through: [from, first], width: 2, end: 1.6 },
      run([first, ...digital(body, "thumb", "medial")]),
      run([first, ...digital(body, "index finger", "lateral")]),
      { through: [first, second], width: 1.6, end: 1.4 },
      run([second, ...digital(body, "index finger", "medial")]),
      run([second, ...digital(body, "middle finger", "lateral")]),
      { through: [first, third], width: 1.6, end: 1.4 },
      run([third, ...digital(body, "middle finger", "medial")]),
      run([third, ...digital(body, "ring finger", "lateral")]),
    ],
  };
}

/** How far above the wrist the ulnar nerve's dorsal branch leaves it (mm). */
const ABOVE_WRIST = 50;

/**
 * The ulnar nerve's dorsal branch: it leaves the nerve 5 cm above the
 * wrist, passes back under the flexor carpi ulnaris, round the ulna's
 * inner side, and along the little-finger side of the back of the wrist
 * and hand, where it divides into two dorsal digital nerves: one to the
 * little finger's outer side, and one to the sides the ring and little
 * fingers share.
 */
export function dorsalUlnar(body: Body, ulnar: Course): Course {
  // The wrist, where the radius ends.
  const wrist = body.solid("{side} radius").lo[2];
  const z = wrist + ABOVE_WRIST;
  const [nerve] = joined([{ after: [], runs: [ulnar.runs[0]!] }])[0]!;
  const leaves = curveOf(nerve!).reduce((a, b) =>
    Math.abs(b[2] - z) < Math.abs(a[2] - z) ? b : a,
  );
  const ulna = "{side} ulna";
  const round = body.off(body.edge(ulna, "z", wrist + 25, "medial"), {
    medial: 4,
  });
  const triquetral = "{side} triquetral";
  const t = body.center(triquetral, "z", body.up(triquetral, 0.5));
  const wristBack = body.off(body.face(triquetral, t, "behind"), {
    behind: FASCIA,
    medial: 3,
  });
  const fifth = metacarpal(4);
  const f = body.center(fifth, "z", body.up(fifth, 0.6));
  const overFifth = body.off(body.face(fifth, f, "behind"), {
    behind: FASCIA,
  });
  const over = mark(
    body,
    "over the back of the fifth metacarpal, where it divides",
    overFifth,
  );
  const space = overSpace(
    body,
    3,
    0.15,
    "over the back of the hand, between the fourth and fifth metacarpals",
  );
  const run = (through: Landmark[]): CourseRun => ({
    through,
    width: 1.4,
    end: 1,
  });
  return {
    after: [`${WIKI}/Dorsal_branch_of_ulnar_nerve`, `${TMA}/ulnar-nerve/`],
    runs: [
      {
        through: [
          mark(body, "off the ulnar nerve, 5 cm above the wrist", leaves),
          mark(
            body,
            "back under the flexor carpi ulnaris, round the ulna's inner side",
            round,
            { medial: [ulna] },
          ),
          mark(
            body,
            "over the back of the wrist, on its little-finger side",
            wristBack,
          ),
          over,
        ],
        width: 2.2,
        end: 1.8,
      },
      run([over, ...digital(body, "little finger", "medial")]),
      { through: [over, space], width: 1.6, end: 1.4 },
      run([space, ...digital(body, "little finger", "lateral")]),
      run([space, ...digital(body, "ring finger", "medial")]),
    ],
  };
}

/** How far up the pisiform the deep branch leaves the nerve, as a share of its height. */
const LEAVES = 0.5;

/**
 * How far above the deep palmar arch its nerve runs, center to center
 * (mm), on its palm side, clear of the metacarpals' bases.
 */
const ON_ARCH = 2.5;
/**
 * How far along the arch, from its inner end to its outer, the nerve is
 * laid with it: from where the arch runs level, past its inner end's
 * rise to the hook of the hamate, to the adductor of the thumb.
 */
const ALONG_ARCH = [0.25, 0.4, 0.55, 0.65];

/**
 * The ulnar nerve's deep branch: from the canal by the pisiform, between
 * the pisiform and the hook of the hamate, between the abductor and the
 * short flexor of the little finger, through its opponens, and across the
 * deep palm with the deep palmar arch, to the adductor of the thumb,
 * where it ends.
 */
export function deepUlnar(body: Body, ulnar: Course): Course {
  const pisiform = "{side} pisiform";
  // It leaves the nerve's side in the canal, beside the pisiform, above
  // where the nerve's superficial branch divides at the canal's end.
  const z = body.up(pisiform, LEAVES);
  const [nerve] = joined([{ after: [], runs: [ulnar.runs[0]!] }])[0]!;
  const leaves = curveOf(nerve!).reduce((a, b) =>
    Math.abs(b[2] - z) < Math.abs(a[2] - z) ? b : a,
  );
  const hamate = "{side} hamate";
  const abductor = "abductor digiti minimi of {side} hand";
  const flexor = "flexor digiti minimi brevis of {side} hand";
  const opponens = "opponens digiti minimi of {side} hand";
  const arch = "{side} deep palmar arch";
  const { lo, hi } = body.solid(arch);
  const lateral = body.way("lateral")[0];
  // From the arch's inner end out toward the thumb.
  const [inner, outer] = lateral < 0 ? [hi[0], lo[0]] : [lo[0], hi[0]];
  return {
    after: [`${WIKI}/Deep_branch_of_ulnar_nerve`, `${TMA}/ulnar-nerve/`],
    runs: [
      {
        through: [
          mark(
            body,
            "off the ulnar nerve's side in the canal, beside the pisiform",
            leaves,
          ),
          mark(
            body,
            "between the pisiform and the hook of the hamate",
            body.gap(pisiform, hamate, "z", body.up(pisiform, 0.2)),
          ),
          mark(
            body,
            "between the abductor and the short flexor of the little finger",
            body.gap(abductor, flexor, "z", body.up(flexor, 0.75)),
          ),
          mark(
            body,
            "through the opponens of the little finger",
            body.center(opponens, "z", body.up(opponens, 0.7)),
          ),
          ...ALONG_ARCH.map((s) =>
            mark(
              body,
              s === ALONG_ARCH.at(-1)
                ? "to the adductor of the thumb, where it ends"
                : "across the deep palm, with the deep palmar arch",
              body.off(body.center(arch, "x", inner + (outer - inner) * s), {
                above: ON_ARCH,
                before: 1.5,
              }),
            ),
          ),
        ],
        width: 2.2,
        end: 1.4,
      },
    ],
  };
}
