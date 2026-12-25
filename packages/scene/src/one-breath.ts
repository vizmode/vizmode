/**
 * One quiet breath, in the child of the sneeze (child-side.ts) from the
 * side, and why the air moves. "course" takes the chest at rest, the
 * chest grown round the same air, the air that comes in from outside, the
 * chest shrunk round that air, and the air that goes out
 * (notebooks/assets.md, "How breathing works").
 *
 * The air is counted: a dot is a share of it. While the chest changes
 * size no dot goes in or out, and while dots go in or out the chest keeps
 * its size, so each cause is seen before what comes of it.
 */

import { lined } from "./cell-draw.ts";
import { facets, ramp, stretch, strokes } from "./cell-geom.ts";
import type { Pose } from "./child-side.ts";
import {
  arrows,
  chest,
  childSide,
  domeOf,
  floorAt,
  head,
  HUE,
  lungOf,
  partSaid,
  shown,
  specks,
  steps,
  titled,
  wayIn,
} from "./child-side.ts";
import { component, z } from "./component.ts";
import { word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hashed, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 4;

// ----- What happens at each count -------------------------------------------------------------------

/** The chest let go, and drawn wide: more than a quiet breath does, so that it is seen. */
const SMALL = -0.6;
const LARGE = 1;
const chestAt = steps([SMALL, LARGE, LARGE, SMALL, SMALL]);
export const poseOf = (c: number): Pose => ({
  air: 0,
  chest: chestAt(c),
  throat: 0.7,
  jaw: 0,
  tip: 0,
  shut: 0,
});

// ----- The air ---------------------------------------------------------------------------------------------

/** The dots in the lungs at rest, and with the breath in them. */
export const RESTING = 19;
export const FULL = 31;
const DOT = 0.055;
const RIMMED = 0.08;

/** The lowest and the highest place of a shape at `x`. */
const column = (l: readonly Vec[], x: number): [number, number] => {
  const ys = l.flatMap((a, i): number[] => {
    const b = l[(i + 1) % l.length]!;
    return a[0] <= x === b[0] <= x
      ? []
      : [lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]))];
  });
  return [Math.min(...ys), Math.max(...ys)];
};
const SIDES: readonly [number, number] = [-1.74, 0.5];
/** A share across the lung and up it, put in the lung as it is now. */
const inLung = (pose: Pose, [u, v]: Vec): Vec => {
  const x = lerp(SIDES[0], SIDES[1], u);
  const [low, high] = column(lungOf(pose), x);
  return chest(pose)([x, lerp(low + 0.2, high - 0.13, v)]);
};
const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Points in a shape, each as far as may be from all those before it. */
const spread = (
  many: number,
  tries: (i: number) => Vec,
  at: (p: Vec) => Vec,
): Vec[] => {
  const seats: Vec[] = [];
  const placed: Vec[] = [];
  for (let i = 0; i < many; i++) {
    let best: Vec = [0, 0];
    let far = -1;
    for (let k = 0; k < 160; k++) {
      const p = tries(200 * i + k);
      const q = at(p);
      const d = Math.min(9, ...placed.map((o) => apart(o, q)));
      if (d > far) {
        [best, far] = [p, d];
      }
    }
    seats.push(best);
    placed.push(at(best));
  }
  return seats;
};
/** Where each dot lies in the lung: the first ones are spread through all of it. */
const SEATS = spread(
  FULL,
  (i) => [hashed(i, 3), hashed(i, 7)],
  (p) => inLung(poseOf(0), p),
);
const NOSTRIL: Vec = [-0.95, 0.99];
/** The air before the face. It is far more than a breath, so it never thins. */
const AROUND = spread(
  46,
  (i) => {
    const out = 1.95 * hashed(i, 5);
    const wide = 1.6 * Math.sqrt(1 - (out / 1.98) * (out / 1.98));
    const y = 0.75 + wide * (2 * hashed(i, 11) - 1);
    return [-0.62 + out + 0.12 * ramp(y, 1.2, 1.8), y];
  },
  (p) => p,
).filter(
  // The arrow before the nose has its own place.
  ([x, y]) => x > 0.2 || Math.abs(y - NOSTRIL[1]) > 0.24,
);
/** Those that breathe: the dots nearest the nose. */
const BREATH = AROUND.toSorted(
  (a, b) => apart(a, NOSTRIL) - apart(b, NOSTRIL),
).slice(0, FULL - RESTING);

/** The way of one dot of the breath, from the air outside to its place in the lung. */
const wayOf = (pose: Pose, i: number): Vec[] => {
  const seat = inLung(pose, SEATS[RESTING + i]!);
  return through([
    BREATH[i]!,
    // In at the nostril, from under the nose's tip.
    ...(
      [
        [2.12, -0.5],
        [1.74, -0.3],
        [1.56, -0.04],
      ] as Vec[]
    ).map(head(pose)),
    ...[0.4, 0.52, 0.64, 0.76, 0.88, 1].map((u) =>
      stretch(wayIn(pose), 0, u).at(-1)!,
    ),
    seat,
  ]);
};
/** How far in each dot of the breath has come: 0 outside, 1 in its place. */
const comeIn = (c: number, i: number): number => {
  const start = (0.36 * i) / (FULL - RESTING);
  const go = (t: number): number => eased(t, start, start + 0.62);
  return c <= 2 ? go(c - 1) : 1 - go(c - 3);
};
/** How many dots' worth of air the lungs hold, between counts too. */
export const heldAt = (c: number): number =>
  RESTING +
  Array.from({ length: FULL - RESTING }, (_, i) =>
    ramp(comeIn(c, i), 0.6, 1),
  ).reduce((sum, u) => sum + u, 0);
export const areaOf = (l: readonly Vec[]): number =>
  Math.abs(
    l.reduce((sum, [x, y], i) => {
      const [a, b] = l[(i + 1) % l.length]!;
      return sum + (x * b - a * y) / 2;
    }, 0),
  );
export const roomAt = (c: number): number =>
  areaOf(lungOf(poseOf(c)).map(chest(poseOf(c))));
/** How crowded the air in the lungs is, against the air outside, which is 1. */
export const crowdedAt = (c: number): number =>
  heldAt(c) / roomAt(c) / (RESTING / roomAt(0));

/** Where the dots in the lungs lie: those that stay, and those of the breath that have come. */
export const lungDots = (c: number): Vec[] =>
  SEATS.filter((_, i) => i < RESTING || comeIn(c, i - RESTING) >= 0.999).map(
    (s) => inLung(poseOf(c), s),
  );

const air = (c: number): Element[] => {
  return [
    group({ key: "outsideAir" }, [
      specks(AROUND, HUE.gas, DOT, { key: "dots" }),
    ]),
    group({ key: "lungAir" }, [
      // A pale rim sets them off from the lung.
      specks(lungDots(c), HUE.air, RIMMED, { key: "rims" }),
      specks(lungDots(c), HUE.gas, DOT, { key: "dots" }),
    ]),
  ];
};

// ----- The head ----------------------------------------------------------------------------------------------

/** The hair over the whole head, which nothing in this drawing looks into. */
const CAP: readonly Vec[] = [
  [1.68, 1.5],
  [1.58, 2.05],
  [1.05, 2.58],
  [0.25, 2.84],
  [-0.7, 2.79],
  [-1.6, 2.3],
  [-2.1, 1.42],
  [-2.05, 0.45],
  [-1.78, -0.25],
  [-1.5, -0.72],
  [-1.12, -0.7],
  [-0.98, -0.1],
  [-0.92, 0.55],
  [-0.5, 0.85],
  [-0.38, 1.3],
  [0.2, 1.62],
  [0.95, 1.68],
];
const EAR: Vec = [-0.62, 0.28];
export const covered = (pose: Pose): Element => {
  const h = head(pose);
  return group({ key: "hairWhole" }, [
    facets([through(CAP, 8, true).map(h)], HUE.hair, { key: "cap" }),
    facets([oval(EAR, 0.2, 0.3, 28, 0.15).map(h)], "#d99a72", { key: "ear" }),
  ]);
};

// ----- The chest ---------------------------------------------------------------------------------------------

const BONE = "#f3e6c8";
/** The ribs slope down from the spine to the breastbone, whose end lifts. */
const ribsOf = (pose: Pose): Vec[][] => {
  const b = chest(pose);
  const lift = 0.2 * pose.chest;
  return [0, 1, 2].map((i) => {
    const y = -3.1 - 0.38 * i;
    const back = -1.72 - 0.17 * i;
    const front = 0.5 + 0.13 * i;
    return through([
      [back, y],
      [lerp(back, front, 0.3), y - 0.12 + 0.2 * lift],
      [lerp(back, front, 0.7), y - 0.32 + 0.75 * lift],
      [front, y - 0.38 + lift],
    ]).map(b);
  });
};
const ribs = (pose: Pose): Element[] => [
  group({ key: "ribs", opacity: 0.75 }, [
    strokes(ribsOf(pose), BONE, 0.075, { key: "bones" }),
  ]),
];
/** Where the muscle under the lungs lay at rest, once it has gone down. */
const wasAt = (c: number): Element[] =>
  shown("restLine", eased(c, 0.3, 0.8) * (1 - eased(c, 2.1, 2.6)), () => {
    const line = domeOf(poseOf(0)).map(chest(poseOf(0)));
    return [
      strokes(
        Array.from({ length: 9 }, (_, i) =>
          stretch(line, (i + 0.2) / 9, (i + 0.75) / 9),
        ),
        "#ffffff",
        0.045,
        { key: "dashes" },
      ),
    ];
  });
/** The muscle under the lungs, thick and bright while it is pulled tight. */
const muscle = (c: number): Element => {
  const line = domeOf(poseOf(c)).map(chest(poseOf(c)));
  return group({ key: "diaphragm" }, [
    strokes([line], HUE.muscle, 0.13, { key: "sheet" }),
    ...shown("tight", eased(c, 0.05, 0.35) * (1 - eased(c, 2.05, 2.35)), () => [
      strokes([line], "#e2483f", 0.2, { key: "pulled" }),
    ]),
  ]);
};
/** The dots of the breath that are between their places outside and in. */
const onTheWay = (c: number): Element[] => {
  const going = Array.from({ length: FULL - RESTING }, (_, i) => i).filter(
    (i) => comeIn(c, i) > 0.001 && comeIn(c, i) < 0.999,
  );
  const at = (i: number): Vec =>
    stretch(wayOf(poseOf(c), i), 0, comeIn(c, i)).at(-1)!;
  // The rim comes in the windpipe, whose air is of its color.
  const rimmed = going.filter((i) => comeIn(c, i) > 0.6);
  return going.length === 0
    ? []
    : [
        ...(rimmed.length === 0
          ? []
          : [specks(rimmed.map(at), HUE.air, RIMMED, { key: "rims" })]),
        specks(going.map(at), HUE.gas, DOT, { key: "onTheWay" }),
      ];
};
/** The air that comes in and goes out: its dots on their way, and an arrow by the nose. */
const flow = (c: number): Element[] => {
  const [near, far]: [Vec, Vec] = [
    [-0.68, NOSTRIL[1]],
    [0.06, NOSTRIL[1]],
  ];
  const part = (key: string, u: number, line: Vec[]): Element[] => {
    const els = [
      ...onTheWay(c),
      ...shown("arrow", u, () => arrows([line], HUE.gas, 0.1)),
    ];
    return els.length === 0 ? [] : [group({ key }, els)];
  };
  return c < 3
    ? part("airIn", eased(c, 1.1, 1.4) * (1 - eased(c, 2.05, 2.35)), [
        far,
        near,
      ])
    : part("airOut", eased(c, 3.1, 3.4), [near, far]);
};
const moves = (c: number): Element[] => {
  const pose = poseOf(c);
  const b = chest(pose);
  const f = floorAt(pose);
  const [low, high] = [-5.02, -4.42];
  return [
    ...shown(
      "pullsDown",
      eased(c, 0.15, 0.5) * (1 - eased(c, 1.05, 1.35)),
      () =>
        arrows(
          [
            [b([1.12, -3.0]), b([1.62, -2.5])],
            [b([-0.95, high]), b([-0.95, Math.min(low, f + 0.02)])],
          ],
          HUE.muscle,
          0.075,
        ),
    ),
    ...shown(
      "springsBack",
      eased(c, 2.15, 2.5) * (1 - eased(c, 3.05, 3.35)),
      () =>
        arrows(
          [
            [b([1.75, -2.45]), b([1.25, -2.95])],
            [b([-0.95, -5.3]), b([-0.95, f - 0.12])],
          ],
          HUE.muscle,
          0.075,
        ),
    ),
  ];
};

// ----- The same room outside and in ----------------------------------------------------------------------------

const WIDE = 1.12;
const LENSES: Readonly<Record<"outside" | "inside", Vec>> = {
  outside: [3.55, 1.28],
  inside: [3.55, -1.62],
};
const RIM = "#64757f";
/** Dots spread evenly over more than the round, which are drawn apart as the air thins. */
const FIELD: readonly Vec[] = Array.from({ length: 11 }, (_, r) =>
  Array.from({ length: 11 }, (__, i): Vec => [
    0.5 *
      (i - 5 + (r % 2 === 0 ? 0 : 0.5) + 0.42 * (hashed(11 * r + i, 3) - 0.5)),
    0.44 * (r - 5 + 0.42 * (hashed(11 * r + i, 9) - 0.5)),
  ]),
).flat();
/** The dots of air in a round, "crowded" times as many as outside. */
export const inRound = (which: keyof typeof LENSES, crowded: number): Vec[] => {
  const [x, y] = LENSES[which];
  const far = 1 / Math.sqrt(crowded);
  return FIELD.map(([a, b]): Vec => [a * far, b * far])
    .filter(([a, b]) => Math.hypot(a, b) < WIDE - 0.1)
    .map(([a, b]): Vec => [x + a, y + b]);
};
const lens = (
  which: keyof typeof LENSES,
  from: Vec,
  crowded: number,
  said: readonly [string, string],
): Element => {
  const at = LENSES[which];
  const round = oval(at, WIDE, WIDE, 60);
  const [dx, dy] = [at[0] - from[0], at[1] - from[1]];
  const d = Math.hypot(dx, dy);
  const turn = libm.atan2(dy, dx);
  const r = 0.24;
  const lean = libm.acos((WIDE - r) / d);
  const small = oval(from, r, r, 24);
  return group({ key: `${which}Close` }, [
    strokes(
      [
        [...small, small[0]!],
        ...([1, -1] as const).map((s): Vec[] => {
          const a = turn + s * (Math.PI - lean);
          const [co, si] = [libm.cos(a), libm.sin(a)];
          return [
            [from[0] + r * co, from[1] + r * si],
            [at[0] + WIDE * co, at[1] + WIDE * si],
          ];
        }),
      ],
      RIM,
      0.03,
      { key: "lines" },
    ),
    facets([round], HUE.air, { key: "air" }),
    specks(inRound(which, crowded), HUE.gas, 0.075, { key: "dots" }),
    strokes([[...round, round[0]!]], RIM, 0.07, { key: "round" }),
    word("said", said[0], [at[0] + WIDE + 0.25, at[1] + 0.05], 0.28, "left"),
    ...(said[1] === ""
      ? []
      : [
          word(
            "saidToo",
            said[1],
            [at[0] + WIDE + 0.25, at[1] - 0.32],
            0.28,
            "left",
          ),
        ]),
  ]);
};
const close = (c: number): Element[] => {
  const crowded = crowdedAt(c);
  const pose = poseOf(c);
  return [
    lens("outside", [0.55, 0.82], 1, ["outside", ""]),
    lens("inside", inLung(pose, [0.72, 0.5]), crowded, [
      "in the lungs",
      crowded < 0.93
        ? "less crowded"
        : crowded > 1.07
          ? "more crowded"
          : "as crowded",
    ]),
  ];
};

// ----- The words ----------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  ["at rest, the air inside pushes", "as hard as the air outside"],
  ["the chest grows: more room,", "the same air, so it pushes less"],
  ["the air outside pushes in", "until both push equally"],
  ["the lungs spring back: less room,", "the same air, so it pushes more"],
  [
    "air goes out until both push equally:",
    "at rest, breathing out takes no effort",
  ],
];
/** What the muscle under the lungs does on the way to each count. */
const MUSCLE: readonly (readonly [string, string])[] = [
  ["relaxed,", "domed up"],
  ["pulls tight,", "goes down"],
  ["held tight,", "down"],
  ["lets go,", "rises"],
  ["relaxed,", "domed up"],
];
const RIBS = ["ribs", "ribs lift", "ribs", "ribs fall", "ribs"];
const written = (c: number): Element[] => {
  const pose = poseOf(c);
  const b = chest(pose);
  // What is under way is said as soon as it begins.
  const now = Math.ceil(c - 0.1);
  return [
    ...titled(SAID[now]!),
    partSaid("pipeSaid", "windpipe", -0.35, head(pose)([-0.31, -2.2])),
    partSaid("lungSaid", "lung", -1.05, b([-1.55, -3.5])),
    partSaid("ribsSaid", RIBS[now]!, -1.65, ribsOf(pose)[2]![2]!),
    partSaid("domeSaid", "diaphragm", -2.35, b(domeOf(pose)[4]!)),
    word("domeDoes", MUSCLE[now]![0], [-4.95, -2.71], 0.28, "right"),
    word("domeDoesToo", MUSCLE[now]![1], [-4.95, -3.05], 0.28, "right"),
  ];
};

// ----- The drawing --------------------------------------------------------------------------------------------

const drawing = (c: number): Element[] => {
  const pose = poseOf(c);
  return [
    ...childSide(pose, 0, true),
    covered(pose),
    ...ribs(pose),
    muscle(c),
    ...wasAt(c),
    ...air(c),
    ...flow(c),
    ...moves(c),
    ...close(c),
    ...written(c),
  ];
};

export interface OneBreathBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["body", "head"];
const INKED = ["cerebrum", "stem", "lung", "tongue"];
export const drawOneBreath = (b: OneBreathBuild): Element[] => [
  group(
    { key: "oneBreath", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const ONE_BREATH_BOUNDS: readonly [number, number, number, number] = [
  -7, -3.38, 7, 3.95,
];

/** Where a label for each part ends. */
export function oneBreathAnchors(b: OneBreathBuild): Record<string, Vec> {
  const pose = poseOf(b.course);
  const [h, w] = [head(pose), chest(pose)];
  return {
    outsideAir: BREATH[0]!,
    nose: h([0.8, 0.41]),
    lungs: w([-1.5, -3.8]),
    ribs: ribsOf(pose)[1]![2]!,
    diaphragm: w([-0.75, floorAt(pose)]),
    outsideClose: [LENSES.outside[0], LENSES.outside[1] + WIDE],
    insideClose: [LENSES.inside[0], LENSES.inside[1] + WIDE],
  };
}

/** When each part that comes and goes is drawn. */
const WHEN: Readonly<Record<string, string>> = {
  pullsDown: 'is drawn at "course" 1, the chest growing',
  springsBack: 'is drawn at "course" 3, the chest shrinking',
  tight: 'is drawn at "course" 1 and 2, the diaphragm pulled tight',
  airIn: 'is drawn at "course" 2, the air coming in',
  airOut: 'is drawn at "course" 4, the air going out',
  restLine: 'is drawn at "course" 1 and 2, the diaphragm down',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): OneBreathBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, the chest at rest, to ${LAST}, the air gone out, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const OneBreath = component({
  describe:
    "One breath and what moves the air: the chest grows, the air in it thins, and the air outside pushes in.",
  props,
  presets: "asset",
  render: (p: Props) => drawOneBreath(buildOf(p)),
  anchors: (p: Props) => oneBreathAnchors(buildOf(p)),
  bounds: () => ONE_BREATH_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawOneBreath({ course: p.course }));
    return Object.fromEntries(
      Object.entries(WHEN).filter(([k]) => !here.has(k)),
    );
  },
});
