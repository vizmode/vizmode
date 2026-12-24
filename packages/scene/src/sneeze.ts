/**
 * Why we sneeze: a child's head and chest from the side, with the nose,
 * throat, brainstem and lungs showing in them. "course" takes dust on
 * the nose's lining, the nerve's signal to the brainstem, the deep
 * breath, the throat shut while the chest squeezes, the burst out
 * through nose and mouth, and the nose cleared (notebooks/assets.md,
 * "Why we sneeze").
 *
 * Where the parts lie is taken from the library's own head cut down the
 * middle (throat_inside, brain_inside, nose_inside), drawn with a child's
 * proportions. How far each part moves is judged.
 */

import { lined } from "./cell-draw.ts";
import { facets, ramp, stretch, strokes } from "./cell-geom.ts";
import type { Pose } from "./child-side.ts";
import {
  ARRIVES,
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
  partsSaid,
  pebble,
  shown,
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
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 5;

// ----- What happens at each count -------------------------------------------------------------------

/** How full of air the lungs are: 0 at rest, 1 after the deep breath. Squeezed at 3, no air has left them. */
export const airIn = steps([0, 0, 1, 1, -0.35, 0]);
/** How large the chest is, on the same scale: at 3 it is squeezed round the same air. */
export const chestAt = steps([0, 0, 1, 0.2, -0.35, 0]);
/** How far the throat is open at the vocal folds: 1 wide, 0 shut. */
export const throatAt = (c: number): number =>
  c <= 3
    ? steps([0.7, 0.7, 1, 0])(Math.min(c, 2.999))
    : c < 4
      ? eased(c, 3.02, 3.3)
      : lerp(1, 0.7, eased(c, 4, 5));
/** How far the mouth is open. */
const jawAt = (c: number): number =>
  c <= 3
    ? steps([0, 0, 0.55, 0.3])(Math.min(c, 2.999))
    : c < 4
      ? lerp(0.3, 1, eased(c, 3.02, 3.4))
      : 1 - eased(c, 4, 4.7);
/** How far the head is tipped, in radians: back with the breath, forward with the burst. */
const tipAt = steps([0, 0, 0.15, 0.17, -0.13, 0]);
/** How far the eye is shut. */
const shutAt = steps([0, 0, 0.45, 1, 1, 0]);

const poseOf = (c: number): Pose => ({
  air: airIn(c),
  chest: chestAt(c),
  throat: throatAt(c),
  jaw: jawAt(c),
  tip: tipAt(c),
  shut: shutAt(c),
});
/** How far the burst has gone, and how much of it is still to be seen. */
export const burstAt = (c: number): number => clamp((c - 3.1) / 0.9);
const burstSeen = (c: number): number =>
  eased(c, 3.06, 3.2) * (1 - eased(c, 4.15, 4.8));

/** Where dust has come to lie on the lining. */
const DUST: readonly Vec[] = [
  [1.34, 0.17],
  [1.18, 0.22],
  [1.02, 0.25],
  [1.24, 0.31],
  [1.44, 0.06],
];
const NERVE: readonly Vec[] = through([
  [1.12, 0.3],
  [0.78, 0.54],
  [0.35, 0.76],
  [-0.05, 0.66],
  ARRIVES,
]);
const TWIGS: readonly (readonly Vec[])[] = [
  [
    [1.42, 0.14],
    [1.12, 0.3],
  ],
  [
    [0.78, 0.18],
    [0.78, 0.54],
  ],
];

/** The burst: out of the mouth, forward and a little down, and out of the nose, more down. */
const JETS = [
  { from: "mouth", way: -0.22, wide: 0.3, long: 6.3, many: 34, dust: 1 },
  { from: "nose", way: -0.72, wide: 0.17, long: 3.3, many: 14, dust: 4 },
] as const;
// ----- The drawing --------------------------------------------------------------------------------------------

const drawing = (c: number): Element[] => {
  const pose = poseOf(c);
  const h = head(pose);
  const squeeze = eased(c, 2.3, 2.9) * (1 - eased(c, 3.05, 3.4));
  const signal = eased(c, 0.05, 0.3) * (1 - eased(c, 2.2, 2.7));
  const order = eased(c, 1.15, 1.5) * (1 - eased(c, 3.2, 3.6));
  const dustIn = 1 - eased(c, 3.1, 3.3);
  const lit = eased(c, 0.6, 0.95) * (1 - eased(c, 3.3, 3.8));
  return [
    ...childSide(pose, lit),
    ...shown("dust", dustIn, () => [
      specks(DUST.map(h), HUE.dust, 0.052, { key: "specks" }),
    ]),
    ...shown("nerve", signal, () => {
      const to = ramp(c, 0.1, 0.9);
      return [
        strokes(
          [...TWIGS, NERVE].map((l) => l.map(h)),
          HUE.nerveLine,
          0.085,
          {
            key: "sheath",
          },
        ),
        strokes(
          [...TWIGS, NERVE].map((l) => l.map(h)),
          HUE.nerve,
          0.05,
          {
            key: "wire",
          },
        ),
        specks(
          [stretch(NERVE, 0, Math.max(0.02, to)).at(-1)!].map(h),
          "#ffffff",
          0.1,
          {
            key: "signal",
          },
        ),
      ];
    }),
    ...shown("breathNerve", order, () => breathNerve(pose)),
    ...shown("squeeze", squeeze, () =>
      arrows(squeezeOf(pose), HUE.muscle, 0.075),
    ),
    ...shown("breathIn", eased(c, 1.2, 1.6) * (1 - eased(c, 2.1, 2.5)), () => {
      const way = wayIn(pose);
      return arrows(
        [stretch(way, 0, 0.17), stretch(way, 0.62, 0.86)],
        HUE.gas,
        0.075,
      );
    }),
    ...close(c),
    ...burst(c),
    ...written(c),
  ];
};

/** The burst: the dust goes out with it, most of it by the nose. */
const burst = (c: number): Element[] =>
  shown("burst", burstSeen(c), () => {
    const on = c > 4 ? 1 + 0.12 * (c - 4) : 1;
    return JETS.map((jet, seed) =>
      jetOut(
        poseOf(c),
        { ...jet, seed },
        jet.long * (0.12 + 0.88 * burstAt(c)) * on,
        (spot) => [
          specks(
            Array.from({ length: jet.dust }, (_, i) => spot(i + 60)),
            HUE.dust,
            0.06,
            { key: "dustOut" },
          ),
        ],
      ),
    );
  });

// ----- Close up ------------------------------------------------------------------------------------------------

/** How far the lining is in it, and how far the folds. */
const liningIn = (c: number): number =>
  c < 3 ? 1 - eased(c, 1.25, 1.5) : eased(c, 4.6, 4.95);
const foldsIn = (c: number): number =>
  eased(c, 1.5, 1.75) * (1 - eased(c, 3.02, 3.12));

/** Dust on the lining, close up: where each grain lies, how large, how turned. */
const GRAINS: readonly (readonly [number, number, number, number])[] = [
  [-0.95, 0.42, 0.21, 0.3],
  [0.02, 0.3, 0.26, 1.1],
  [0.92, 0.45, 0.19, 2.2],
  [-1.5, 0.3, 0.13, 0.9],
  [1.45, 0.27, 0.12, 0.2],
];
const grains = (at: (p: Vec) => Vec): Element[] => [
  group({ key: "grains" }, [
    facets(
      GRAINS.map(([x, y, r, a], k) => pebble(at([x, y]), r, a, 31 + k)),
      HUE.dust,
      { key: "grain" },
    ),
  ]),
  word("dustName", "dust", at([0, 0.94]), 0.28, "center", HUE.ink),
];

const close = (c: number): Element[] => {
  const pose = poseOf(c);
  const h = head(pose);
  return [
    ...closeUp(
      "closeLining",
      liningIn(c),
      h([1.2, 0.2]),
      0.2,
      () =>
        liningClose(
          eased(c, 0.05, 0.3) * (1 - eased(c, 1.2, 1.4)),
          ramp(c, 0.1, 0.95),
          c > 4 ? () => [] : grains,
        ),
      "the nose's lining, close up",
    ),
    ...closeUp(
      "closeFolds",
      foldsIn(c),
      h(FOLD),
      0.3,
      () => foldsClose(pose),
      "the vocal folds, seen from above",
    ),
  ];
};

// ----- The words ----------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  ["dust tickles", "the lining of the nose"],
  ["a nerve carries the tickle", "to the brainstem"],
  ["the brainstem answers:", "a deep breath in"],
  ["the throat shuts, the chest squeezes,", "and pressure builds"],
  ["the throat opens, and air bursts out", "through the nose and mouth"],
  ["the dust is out,", "and breathing goes on"],
];

const written = (c: number): Element[] => {
  // The burst starts soon after 3, and is said as soon as it is seen.
  const said = SAID[c > 3.06 && c < 4 ? 4 : Math.floor(c + 0.5)]!;
  return [
    ...titled(said),
    ...partsSaid(poseOf(c)),
    ...shown(
      "speedSaid",
      eased(c, 3.75, 3.95) * (1 - eased(c, 4.1, 4.4)),
      () => [
        word(
          "speed",
          "air measured at up to about 16 meters",
          [0.35, -2.82],
          0.28,
          "left",
        ),
        word(
          "speedToo",
          "a second, or 36 miles an hour",
          [0.35, -3.14],
          0.28,
          "left",
        ),
      ],
    ),
  ];
};

export interface SneezeBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

const SOLID = ["body", "head"];
const INKED = ["cerebrum", "stem", "lung", "tongue"];
export const drawSneeze = (b: SneezeBuild): Element[] => [
  group(
    { key: "sneeze", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const SNEEZE_BOUNDS: readonly [number, number, number, number] = [
  -7, -3.38, 7, 3.95,
];

/** Where a label for each part ends. */
export function sneezeAnchors(b: SneezeBuild): Record<string, Vec> {
  const c = b.course;
  const here = drawnKeys(drawSneeze(b));
  const pose = poseOf(c);
  const [h, j, w] = [head(pose), jaw(pose), chest(pose)];
  const every: Record<string, Vec> = {
    nose: h([0.6, 0.095]),
    lining: h([0.86, 0.69]),
    dust: h(DUST[4]!),
    nerve: h([0.56, 0.665]),
    brainstem: h([-0.36, 0.76]),
    brain: h([0, 1.6]),
    mouth: j([0.6, -0.8]),
    softPalate: h([0.05, -0.42]),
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
  dust: 'is on the lining to "course" 3, before the burst',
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
function buildOf(p: Props): SneezeBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, dust on the nose's lining, to ${LAST}, the nose cleared, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Sneeze = component({
  describe:
    "Why we sneeze, in a child's head and chest from the side: dust on the lining of the nose, the nerve's signal to the brainstem, a deep breath, the throat shut, and the burst out through nose and mouth.",
  props,
  presets: "asset",
  render: (p: Props) => drawSneeze(buildOf(p)),
  anchors: (p: Props) => sneezeAnchors(buildOf(p)),
  bounds: () => SNEEZE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSneeze({ course: p.course }));
    return Object.fromEntries(
      Object.entries(WHEN).filter(([k]) => !here.has(k)),
    );
  },
});
