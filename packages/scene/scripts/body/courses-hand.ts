/**
 * The bands that hold a finger's tendons (scripts/body/laid.ts), which no
 * source has a mesh for: the five ring pulleys, each a hoop from one side
 * of the bone round the two flexor tendons to the other, and the
 * extensor's last slip. The tendons themselves are the source's meshes,
 * and each hoop is measured round them.
 */

import type { Course, V } from "../course.ts";
import type { Body } from "./landmarks.ts";
import { fastened, mark, mid } from "./landmarks.ts";

const PULLEYS = [
  "https://teachmeanatomy.info/upper-limb/misc/flexor-system-hand/",
  "https://www.wheelessonline.com/muscles-tendons/flexor-tendon-pulleys-and-sheaths/",
  "https://www.orthobullets.com/hand/6004/flexor-pulley-system",
];
const EXTENSOR = [
  "https://teachmeanatomy.info/upper-limb/misc/extensor-mechanism/",
  "https://surgeryreference.aofoundation.org/orthopedic-trauma/adult-trauma/further-reading/hand-extensor-tendon-mechanism",
];

/** The source's meshes of the tendons, each to all four fingers. */
export const TENDONS = {
  profundus: "FJ1497",
  superficialis: "FJ1475",
  extensor: "FJ1492",
} as const;

/** How far round a finger's bone its own tendons lie, and no other's (mm). */
const NEAR = 14;
/** How thick a pulley is. */
const THICK = 1;

const METACARPAL = "{side} third metacarpal bone";
const PHALANX = (which: string) => `${which} phalanx of {side} middle finger`;

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const to = (a: V, b: V, by = 1): V => [
  a[0] + b[0] * by,
  a[1] + b[1] * by,
  a[2] + b[2] * by,
];
const unit = (a: V): V => to([0, 0, 0], a, 1 / Math.hypot(...a));
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** A bone of the finger by its own line: its two ends, and the ways out. */
interface Line {
  readonly bone: string;
  readonly base: V;
  readonly head: V;
  /** Toward the fingertip, toward the palm, and toward the thumb's side. */
  readonly out: V;
  readonly palm: V;
  readonly thumb: V;
}

function lineOf(body: Body, bone: string): Line {
  const end = (share: number) => body.center(bone, "z", body.up(bone, share));
  const [a, b] = [end(0.85), end(0.15)];
  const out = unit(to(b, a, -1));
  const front: V = [0, -1, 0];
  const palm = unit(to(front, out, -dot(front, out)));
  const across = cross(out, palm);
  const thumb =
    dot(across, body.way("lateral")) > 0 ? across : to([0, 0, 0], across, -1);
  // Its ends, as far out along its line as the bone goes.
  const far = body
    .solid(bone)
    .tris.flat()
    .map((p) => dot(to(p, a, -1), out));
  return {
    bone,
    base: to(a, out, Math.min(...far)),
    head: to(a, out, Math.max(...far)),
    out,
    palm,
    thumb,
  };
}

/** The outline a finger's own part of a structure has, square to the finger at p. */
const outline = (body: Body, terms: readonly string[], p: V, n: V): V[] =>
  terms
    .flatMap((t) => body.across(t, p, n).flat())
    .filter((q) => Math.hypot(...to(q, p, -1)) < NEAR);

/** The point of an outline farthest one way. */
const farthest = (points: readonly V[], way: V): V =>
  points.reduce((m, q) => (dot(q, way) > dot(m, way) ? q : m));

/** The middle of some points. */
const middle = (points: readonly V[]): V =>
  points.reduce((m, q) => to(m, q, 1 / points.length), [0, 0, 0] as V);

/**
 * A pulley at p of a bone's line, `width` along the tendons: from the
 * bone's side, round the two tendons on its palm side, to its other side.
 * The tendons lean off the bone between two pulleys, so it lies square to
 * them, not to the bone, and goes round all it holds along its width.
 */
function hoop(
  body: Body,
  l: Line,
  p: V,
  width: number,
  says: {
    readonly from: string;
    readonly round: string;
    /** How near the bone's palm face it holds: 0 for its side, more for nearer. */
    readonly toward: number;
  },
): Course {
  const held = (by: number) =>
    outline(
      body,
      [TENDONS.profundus, TENDONS.superficialis],
      to(p, l.out, by),
      l.out,
    );
  const out = unit(to(middle(held(width / 2)), middle(held(-width / 2)), -1));
  const palm = unit(to(l.palm, out, -dot(l.palm, out)));
  const thumb = unit(to(l.thumb, out, -dot(l.thumb, out)));
  const at = middle(held(0));
  // All it holds, drawn along the tendons onto the one plane.
  const tendons = [-0.5, -0.25, 0, 0.25, 0.5].flatMap((share) =>
    held(share * width).map((q) => to(q, out, -dot(to(q, at, -1), out))),
  );
  const bone = outline(body, [l.bone], at, out);
  // Round the tendons from the thumb's side by the palm to the other's.
  const round = [-35, 0, 45, 90, 135, 180, 215].flatMap((deg) => {
    const t = (deg * Math.PI) / 180;
    const way = to(to([0, 0, 0], thumb, Math.cos(t)), palm, Math.sin(t));
    const on = to(farthest(tendons, way), way, THICK / 2 + 0.2);
    // Where the tendons lie against the bone, it is on the bone already.
    if (
      deg !== 90 &&
      (body.holds(l.bone, on) ||
        Math.hypot(...to(body.onto(l.bone, on).at, on, -1)) < THICK)
    ) {
      return [];
    }
    return [
      {
        ...mark(body, says.round, on),
        // Straight along the tendons, however the bone beside them bends.
        edges: [
          mark(body, "", to(on, out, -width / 2)).at,
          mark(body, "", to(on, out, width / 2)).at,
        ] as const,
      },
    ];
  });
  const over = to(farthest(tendons, palm), palm, THICK);
  const hold = (side: V) =>
    fastened(
      body,
      l.bone,
      farthest(bone, to(side, palm, says.toward)),
      over,
      width,
      says.from,
    );
  return {
    after: PULLEYS,
    runs: [
      {
        through: [
          ...hold(thumb),
          ...round,
          ...hold(to([0, 0, 0], thumb, -1)).toReversed(),
        ],
        width,
        flat: THICK / width,
        across: out,
        band: true,
      },
    ],
  };
}

/** The middle finger's five ring pulleys, and the end of its extensor. */
export function finger(body: Body): Record<string, Course> {
  const [palm, first, second, last] = [
    METACARPAL,
    PHALANX("proximal"),
    PHALANX("middle"),
    PHALANX("distal"),
  ].map((b) => lineOf(body, b)) as [Line, Line, Line, Line];
  const plate = (joint: string) => ({
    from: `from the palm side of the ${joint}, whose plate it holds to`,
    round: `round the two flexor tendons at the ${joint}`,
    toward: 2.5,
  });
  const shaft = (bone: string) => ({
    from: `from the side of the ${bone}`,
    round: `round the two flexor tendons under the ${bone}`,
    toward: 0.4,
  });
  const along = (l: Line, mm: number) => to(l.base, l.out, mm);
  const before = (l: Line, mm: number) => to(l.head, l.out, -mm);
  const half = Math.hypot(...to(first.head, first.base, -1)) / 2;
  // The extensor, from the end of the source's own, which stops on the
  // middle bone's back, along the middle of that back.
  const back = (l: Line, p: V): V => {
    const way = to([0, 0, 0], l.palm, -1);
    const on = body.across(l.bone, p, l.out).flatMap(([a, b]) => {
      const [u, v] = [dot(to(a, p, -1), l.thumb), dot(to(b, p, -1), l.thumb)];
      return u > 0 !== v > 0 ? [mid(a, b, u / (u - v))] : [];
    });
    return to(farthest(on, way), way, 1);
  };
  const long = Math.hypot(...to(second.head, second.base, -1));
  const over = (share: number) =>
    mark(
      body,
      "along the back of the middle bone, where the two side bands join",
      back(second, along(second, long * share)),
    );
  const strand = body
    .solid(TENDONS.extensor)
    .tris.flat()
    .filter((q) => Math.abs(dot(to(q, second.base, -1), second.thumb)) < NEAR);
  const low = farthest(strand, second.out);
  const own = outline(
    body,
    [TENDONS.extensor],
    to(low, second.out, -3),
    second.out,
  );
  return {
    a1_pulley: hoop(body, palm, before(palm, 5), 10, plate("knuckle")),
    a2_pulley: hoop(
      body,
      first,
      along(first, half - 8),
      16,
      shaft("finger's first bone"),
    ),
    a3_pulley: hoop(body, first, before(first, 3), 4, plate("middle joint")),
    a4_pulley: hoop(
      body,
      second,
      mid(second.base, second.head),
      7,
      shaft("finger's middle bone"),
    ),
    a5_pulley: hoop(body, second, before(second, 2.5), 4, plate("end joint")),
    terminal_extensor_tendon: {
      after: EXTENSOR,
      runs: [
        {
          through: [
            mark(body, "from the end of the source's own tendon", middle(own)),
            over(0.5),
            over(0.7),
            ...fastened(
              body,
              last.bone,
              back(last, along(last, 5)),
              over(0.9).at,
              4,
              "to the back of the end bone's base",
            ).toReversed(),
          ],
          width: 4,
          flat: 0.3,
          band: true,
        },
      ],
    },
  };
}
