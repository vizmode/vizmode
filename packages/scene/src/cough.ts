/**
 * Why we cough: the child of the sneeze (child-side.ts), from the side,
 * with mucus and a crumb in the windpipe. "course" takes them lying
 * there, the vagus nerve's signal to the brainstem, a deep breath, the
 * throat shut while the chest squeezes, the burst out of the mouth that
 * carries them along, and the windpipe clear (notebooks/assets.md, "Why
 * we cough").
 */

import { lined } from "./cell-draw.ts";
import { facets, ramp, ribbon, stretch, strokes } from "./cell-geom.ts";
import type { Pose } from "./child-side.ts";
import {
  arrows,
  breathNerve,
  chest,
  childSide,
  closeUp,
  floorAt,
  FOLD,
  foldsClose,
  head,
  HUE,
  jaw,
  jetOut,
  lidAt,
  liningClose,
  partSaid,
  partsSaid,
  pebble,
  shown,
  sourceOf,
  specks,
  squeezeOf,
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
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 5;

// ----- What happens at each count -------------------------------------------------------------------

const airIn = steps([0, 0, 1, 1, -0.35, 0]);
const chestAt = steps([0, 0, 1, 0.2, -0.35, 0]);
/** How far the throat is open at the vocal folds: 1 wide, 0 shut. */
export const throatAt = (c: number): number =>
  c <= 3
    ? steps([0.7, 0.7, 1, 0])(Math.min(c, 2.999))
    : c < 4
      ? eased(c, 3.02, 3.25)
      : lerp(1, 0.7, eased(c, 4, 5));
const jawAt = (c: number): number =>
  c <= 3
    ? steps([0, 0, 0.45, 0.25])(Math.min(c, 2.999))
    : c < 4
      ? lerp(0.25, 1, eased(c, 3.02, 3.4))
      : 1 - eased(c, 4, 4.7);
const tipAt = steps([0, 0, 0.07, 0.02, -0.16, 0]);
const shutAt = steps([0, 0, 0, 0.35, 0.45, 0]);
export const poseOf = (c: number): Pose => ({
  air: airIn(c),
  chest: chestAt(c),
  throat: throatAt(c),
  jaw: jawAt(c),
  tip: tipAt(c),
  shut: shutAt(c),
});

// ----- What is in the way ---------------------------------------------------------------------------------

const SLIME = "#a9c27a";
const placed =
  (pose: Pose) =>
  (p: Vec): Vec =>
    p[1] < -2.3 ? chest(pose)(p) : head(pose)(p);
/** From the windpipe's branching up through the throat to the lips. */
const wayOut = (pose: Pose): Vec[] =>
  through([
    ...(
      [
        [-0.82, -3.5],
        [-0.64, -3.3],
        [-0.53, -2.95],
        [-0.36, -2.5],
        [-0.17, -1.85],
        [-0.17, -1.4],
        [-0.16, -1.02],
      ] as Vec[]
    ).map(placed(pose)),
    ...(
      [
        [0.08, -0.78],
        [0.5, -0.56],
        [1.05, -0.6],
        [1.42, -0.72],
      ] as Vec[]
    ).map(head(pose)),
  ]);
/** When it has all come to the lips, and is in the burst. */
const OUT = 3.5;
/** How much of the way out the mucus takes up, and where along it the crumb lies. */
const LONG = 0.17;
const CRUMB = 0.146;
const goneUp = (c: number): number => (1 - LONG) * ramp(c, 3.12, OUT);
const along = (c: number, u: number): Vec =>
  stretch(wayOut(poseOf(c)), 0, goneUp(c) + u).at(-1)!;
const lump = (u: number): number =>
  0.1 * Math.sqrt(clamp(4 * u * (1 - u))) * (0.78 + 0.3 * libm.sin(19 * u));
const inTheWay = (c: number): Element[] =>
  c >= OUT
    ? []
    : [
        group({ key: "stuck" }, [
          facets(
            [
              ribbon(
                Array.from({ length: 41 }, (_, i) =>
                  along(c, 0.002 + (LONG * i) / 41),
                ),
                lump,
              ),
            ],
            SLIME,
            { key: "slime" },
          ),
          facets([pebble(along(c, CRUMB), 0.1, 0.4, 31)], HUE.dust, {
            key: "crumb",
          }),
        ]),
      ];

// ----- The nerve --------------------------------------------------------------------------------------------------

/** From where the windpipe branches, behind it, up to the brainstem. */
const VAGUS: readonly Vec[] = through([
  [-0.76, -3.24],
  [-0.68, -2.85],
  [-0.58, -2.4],
  [-0.56, -1.9],
  [-0.52, -1.2],
  [-0.56, -0.6],
  [-0.66, -0.1],
  [-0.54, 0.24],
]);
const TWIGS: readonly (readonly Vec[])[] = [
  [
    [-0.64, -3.3],
    [-0.76, -3.24],
  ],
  [
    [-0.46, -2.78],
    [-0.64, -2.72],
  ],
];
const vagus = (c: number): Element[] =>
  shown("nerve", eased(c, 0.05, 0.3) * (1 - eased(c, 2.2, 2.7)), () => {
    const at = placed(poseOf(c));
    const lines = [...TWIGS, VAGUS].map((l) => l.map(at));
    return [
      strokes(lines, HUE.nerveLine, 0.085, { key: "sheath" }),
      strokes(lines, HUE.nerve, 0.05, { key: "wire" }),
      specks(
        [at(stretch(VAGUS, 0, Math.max(0.02, ramp(c, 0.1, 0.9))).at(-1)!)],
        "#ffffff",
        0.1,
        { key: "signal" },
      ),
    ];
  });

// ----- The burst --------------------------------------------------------------------------------------------------

/** What came out of the mouth, on its way from the lips to its place in the burst. */
const thrown = (c: number, to: Vec): Vec => {
  const lips = sourceOf(poseOf(c), "mouth");
  const u = ramp(c, OUT - 0.02, 3.85);
  return [lerp(lips[0], to[0], u), lerp(lips[1], to[1], u)];
};
export const burstAt = (c: number): number => clamp((c - 3.12) / 0.88);
const burst = (c: number): Element[] =>
  shown("burst", eased(c, 3.1, 3.25) * (1 - eased(c, 4.15, 4.8)), () => [
    jetOut(
      poseOf(c),
      { from: "mouth", way: -0.2, wide: 0.27, many: 30, seed: 2 },
      6 * (0.12 + 0.88 * burstAt(c)) * (c > 4 ? 1 + 0.12 * (c - 4) : 1),
      (seat) =>
        c < OUT
          ? []
          : [
              specks(
                [41, 43, 48].map((i) => thrown(c, seat(i))),
                SLIME,
                0.1,
                { key: "mucusOut" },
              ),
              facets([pebble(thrown(c, seat(46)), 0.1, 0.4, 31)], HUE.dust, {
                key: "crumbOut",
              }),
            ],
    ),
  ]);

// ----- Close up ------------------------------------------------------------------------------------------------

/**
 * What lies on the lining, close up: thick mucus, and the rough edge of
 * the crumb pressed into it. A crumb is far wider than these cells, so
 * only its edge is in the round.
 */
const heap = (at: (p: Vec) => Vec): Element[] => [
  facets(
    [
      [
        ...through([
          [-2.3, 0.62],
          [-1.5, 0.78],
          [-0.8, 0.98],
          [-0.3, 1.2],
          [0.4, 1.1],
          [2.3, 1.1],
        ]),
        [2.3, -0.08] as Vec,
        [-2.3, -0.08] as Vec,
      ].map(at),
    ],
    SLIME,
    { key: "heap" },
  ),
  facets(
    [
      (
        [
          [-0.3, 2.3],
          [-0.42, 1.7],
          [-0.22, 1.42],
          [-0.3, 1.06],
          [0.02, 0.86],
          [0.14, 0.6],
          [0.52, 0.56],
          [0.74, 0.38],
          [1.1, 0.46],
          [1.36, 0.3],
          [1.7, 0.44],
          [2.3, 0.34],
          [2.3, 2.3],
        ] as Vec[]
      ).map(at),
    ],
    HUE.dust,
    { key: "grain" },
  ),
  word("crumbName", "crumb", at([0.72, 0.98]), 0.28, "center", "#ffffff"),
  word("slimeName", "mucus", at([-1.02, 0.28]), 0.28, "center", HUE.ink),
];
const liningIn = (c: number): number =>
  c < 3 ? 1 - eased(c, 1.25, 1.5) : eased(c, 4.6, 4.95);
const foldsIn = (c: number): number =>
  eased(c, 1.5, 1.75) * (1 - eased(c, 3.02, 3.12));
const close = (c: number): Element[] => {
  const pose = poseOf(c);
  return [
    ...closeUp(
      "closeLining",
      liningIn(c),
      chest(pose)([-0.52, -2.95]),
      0.36,
      () =>
        liningClose(
          eased(c, 0.05, 0.3) * (1 - eased(c, 1.2, 1.4)),
          ramp(c, 0.1, 0.95),
          c > 4 ? () => [] : heap,
        ),
      "the windpipe's lining, close up",
    ),
    ...closeUp(
      "closeFolds",
      foldsIn(c),
      head(pose)(FOLD),
      0.3,
      () => foldsClose(pose),
      "the vocal folds, seen from above",
    ),
  ];
};

// ----- The words ----------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  ["mucus and a crumb", "are in the way of the air"],
  ["the vagus nerve carries the tickle", "to the brainstem"],
  ["the brainstem answers:", "a deep breath in"],
  ["the throat shuts, the chest squeezes,", "and pressure builds"],
  ["the throat opens, and air bursts out", "with the mucus and the crumb"],
  ["the way is clear,", "and breathing goes on"],
];
const written = (c: number): Element[] => {
  const pose = poseOf(c);
  return [
    ...titled(SAID[c > 3.1 && c < 4 ? 4 : Math.floor(c + 0.5)]!),
    ...partsSaid(pose),
    partSaid("pipeSaid", "windpipe", -1.05, head(pose)([-0.31, -2.2])),
    ...shown(
      "speedSaid",
      eased(c, 3.75, 3.95) * (1 - eased(c, 4.1, 4.4)),
      () => [
        word(
          "speed",
          "air measured in adults: 11 to 15 meters",
          [0.35, -2.82],
          0.28,
          "left",
        ),
        word(
          "speedToo",
          "a second on average, 24 to 34 miles an hour",
          [0.35, -3.14],
          0.28,
          "left",
        ),
      ],
    ),
  ];
};

// ----- The drawing --------------------------------------------------------------------------------------------

const drawing = (c: number): Element[] => {
  const pose = poseOf(c);
  return [
    ...childSide(pose, eased(c, 0.6, 0.95) * (1 - eased(c, 3.3, 3.8))),
    ...vagus(c),
    ...inTheWay(c),
    ...shown(
      "breathNerve",
      eased(c, 1.15, 1.5) * (1 - eased(c, 3.2, 3.6)),
      () => breathNerve(pose),
    ),
    ...shown("squeeze", eased(c, 2.3, 2.9) * (1 - eased(c, 3.05, 3.4)), () =>
      arrows(squeezeOf(pose), HUE.muscle, 0.075),
    ),
    ...shown("breathIn", eased(c, 1.2, 1.6) * (1 - eased(c, 2.1, 2.5)), () => {
      const way = wayIn(pose);
      return arrows(
        [stretch(way, 0, 0.17), stretch(way, 0.62, 0.8)],
        HUE.gas,
        0.075,
      );
    }),
    ...close(c),
    ...burst(c),
    ...written(c),
  ];
};

export interface CoughBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["body", "head"];
const INKED = ["cerebrum", "stem", "lung", "tongue"];
export const drawCough = (b: CoughBuild): Element[] => [
  group(
    { key: "cough", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const COUGH_BOUNDS: readonly [number, number, number, number] = [
  -7, -3.38, 7, 3.95,
];

/** Where a label for each part ends. */
export function coughAnchors(b: CoughBuild): Record<string, Vec> {
  const here = drawnKeys(drawCough(b));
  const pose = poseOf(b.course);
  const [h, j, w] = [head(pose), jaw(pose), chest(pose)];
  const every: Record<string, Vec> = {
    stuck: along(b.course, CRUMB),
    nerve: h([-0.52, -1.35]),
    brainstem: h([-0.36, 0.76]),
    brain: h([0, 1.6]),
    mouth: j([0.6, -0.8]),
    vocalFolds: h([-0.4, -1.66]),
    airway: h([-0.22, -0.6]),
    breathNerve: w([-1.2, -3.6]),
    lungs: w([-1.5, -3.8]),
    diaphragm: w([-0.75, floorAt(pose)]),
    eye: h([1.1, 0.84 + lidAt(pose)]),
  };
  return Object.fromEntries(Object.entries(every).filter(([k]) => here.has(k)));
}

/** When each part that comes and goes is drawn. */
const WHEN: Readonly<Record<string, string>> = {
  stuck: 'is in the windpipe to "course" 3, before the burst',
  nerve: 'is drawn at "course" 1 and 2, as it carries the signal',
  breathNerve: 'is drawn at "course" 2 and 3, the breath and the squeeze',
  breathIn: 'is drawn at "course" 2, the deep breath',
  squeeze: 'is drawn at "course" 3, the throat shut',
  burst: 'is drawn at "course" 4',
  closeLining: 'is drawn at "course" 0, 1 and 5',
  closeFolds: 'is drawn at "course" 2 and 3',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): CoughBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, mucus and a crumb in the windpipe, to ${LAST}, the windpipe clear, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Cough = component({
  describe:
    "Why we cough, in a child's head and chest: the windpipe cleared by a burst of air.",
  props,
  presets: "asset",
  render: (p: Props) => drawCough(buildOf(p)),
  anchors: (p: Props) => coughAnchors(buildOf(p)),
  bounds: () => COUGH_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawCough({ course: p.course }));
    return Object.fromEntries(
      Object.entries(WHEN).filter(([k]) => !here.has(k)),
    );
  },
});
