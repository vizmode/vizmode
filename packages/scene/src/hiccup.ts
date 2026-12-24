/**
 * Why we hiccup: the child of the sneeze (child-side.ts), from the side,
 * with the vocal folds close up beside it all through. "course" takes a
 * quiet breath, the order from the brainstem, the diaphragm's jerk with
 * the breath it draws in, the vocal folds shut on that breath, and the
 * throat open again (notebooks/assets.md, "Why we hiccup").
 */

import { lined } from "./cell-draw.ts";
import { ramp, stretch, strokes } from "./cell-geom.ts";
import type { Pose } from "./child-side.ts";
import {
  arrows,
  breathNerve,
  chest,
  childSide,
  closeUp,
  domeOf,
  floorAt,
  FOLD,
  foldsClose,
  head,
  HUE,
  jaw,
  lidAt,
  orderOf,
  partsSaid,
  shown,
  specks,
  steps,
  titled,
  wayIn,
} from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 4;

// ----- What happens at each count -------------------------------------------------------------------

/** How far the diaphragm is pulled down, and the chest out with it. */
export const pullAt = steps([0, 0, 0.8, 1, 0]);
/** How far the throat is open at the vocal folds: 1 wide, 0 shut. */
export const throatAt = (c: number): number =>
  c <= 2
    ? 0.7 + 0.3 * eased(c, 1.1, 1.9)
    : c <= 3
      ? 1 - eased(c, 2.45, 2.8)
      : 0.7 * eased(c, 3.25, 3.7);
const jawAt = steps([0, 0, 0.3, 0.4, 0]);
const tipAt = steps([0, 0, 0.04, 0.1, 0]);
export const poseOf = (c: number): Pose => ({
  // What little air gets in is drawn on its way, by its own dots.
  air: 0,
  chest: pullAt(c),
  throat: throatAt(c),
  jaw: jawAt(c),
  tip: tipAt(c),
  shut: 0,
});

// ----- The breath --------------------------------------------------------------------------------------------

/** How much of the way in, from before the nose to the lungs, lies before the vocal folds. */
const TO_FOLDS = 0.75;
/** The dots of air drawn in, and how far apart they come. */
const BREATH = 8;
const APART = 0.082;
/** How far along the way in each dot is: three are past the folds as they shut, and the rest are not. */
export const breathAt = (c: number): number[] => {
  const first =
    c <= 3
      ? (TO_FOLDS + 2.5 * APART) * eased(c, 1.15, 2.6)
      : TO_FOLDS + 2.5 * APART;
  return Array.from({ length: BREATH }, (_, i) => first - APART * i).filter(
    (u) => u > 0.02,
  );
};
const breath = (c: number): Element[] =>
  shown("airIn", eased(c, 1.2, 1.45) * (1 - eased(c, 3.35, 3.8)), () => {
    const way = wayIn(poseOf(c));
    return [
      specks(
        breathAt(c).map((u) => stretch(way, 0, u).at(-1)!),
        HUE.gas,
        0.062,
        { key: "air" },
      ),
    ];
  });

/** What the brainstem's order to the folds runs along. */
const TO_THROAT: readonly Vec[] = through([
  [-0.7, -0.2],
  [-0.66, -0.8],
  [-0.62, -1.35],
  [-0.46, -1.7],
]);
const order = (c: number): Element[] =>
  shown("order", eased(c, 0.15, 0.4) * (1 - eased(c, 3.1, 3.5)), () => {
    const pose = poseOf(c);
    const [h, b] = [head(pose), chest(pose)];
    const down = orderOf(pose).map((p) => (p[1] < -2.3 ? b(p) : h(p)));
    const over = TO_THROAT.map(h);
    return [
      ...breathNerve(pose),
      strokes([over], HUE.nerveLine, 0.085, { key: "throatSheath" }),
      strokes([over], HUE.nerve, 0.05, { key: "throatWire" }),
      ...shown("signal", 1 - eased(c, 1.75, 2), () => [
        // On their way at 1, and at the muscles by 1.7.
        specks(
          [
            stretch(down, 0, 0.12 + 0.86 * ramp(c, 0.4, 1.7)).at(-1)!,
            stretch(over, 0, 0.12 + 0.76 * ramp(c, 0.4, 1.7)).at(-1)!,
          ],
          "#ffffff",
          0.1,
          { key: "pulses" },
        ),
      ]),
    ];
  });

/** The diaphragm's jerk: where it was, and arrows down to where it is. */
const jerk = (c: number): Element[] =>
  shown("jerk", eased(c, 1.4, 1.8) * (1 - eased(c, 3.1, 3.5)), () => {
    const pose = poseOf(c);
    const b = chest(pose);
    const f = floorAt(pose);
    return [
      group({ key: "from", opacity: 0.45 }, [
        strokes([domeOf({ ...pose, chest: 0 }).map(b)], HUE.muscle, 0.05, {
          key: "was",
        }),
      ]),
      ...arrows(
        [-0.62, -0.04].map((x): Vec[] =>
          (
            [
              [x, f + 0.76],
              [x, f + 0.14],
            ] as Vec[]
          ).map(b),
        ),
        HUE.muscle,
        0.075,
      ),
    ];
  });

/** The sound, out of the mouth. */
const hic = (c: number): Element[] =>
  shown("hic", eased(c, 2.75, 2.95) * (1 - eased(c, 3.05, 3.25)), () => {
    const from = head(poseOf(c))([1.5, -0.62]);
    return [
      strokes(
        [0.42, 0.66, 0.9].map((r): Vec[] =>
          Array.from({ length: 13 }, (_, i): Vec => {
            const a = -0.1 + (0.75 * i) / 12;
            return [from[0] + r * libm.cos(a), from[1] + r * libm.sin(a)];
          }),
        ),
        AXIS,
        0.05,
        { key: "waves" },
      ),
      word("hicSaid", "hic!", [0.35, 1.32], 0.5, "left"),
    ];
  });

// ----- The drawing --------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  ["breathing quietly,", "with the throat open"],
  ["the brainstem sends out an order,", "often for no clear reason"],
  ["the diaphragm jerks down,", "and a breath rushes in"],
  ["the vocal folds snap shut,", "and cut the breath off"],
  ["the throat opens,", "until the next hiccup"],
];
/** The folds are said to be shut while they are more shut than open. */
const saidAt = (c: number): readonly [string, string] => {
  const shut = throatAt(c) < 0.35;
  return SAID[c <= 2 ? Math.floor(c + 0.5) : shut ? 3 : c < 3 ? 2 : 4]!;
};
const note = (key: string, u: number, text: string): Element[] =>
  shown(key, u, () => [word("text", text, [0.35, 2.5], 0.28, "left")]);

const drawing = (c: number): Element[] => {
  const pose = poseOf(c);
  const lit = eased(c, 0.4, 0.8) * (1 - eased(c, 3.1, 3.6));
  return [
    ...childSide(pose, lit),
    ...jerk(c),
    ...order(c),
    ...breath(c),
    ...closeUp(
      "closeFolds",
      1,
      head(pose)(FOLD),
      0.3,
      () => foldsClose(pose),
      "the vocal folds, seen from above",
    ),
    ...hic(c),
    ...titled(saidAt(c)),
    ...note(
      "soon",
      eased(c, 2.75, 2.95) * (1 - eased(c, 3.05, 3.25)),
      "about 35 thousandths of a second into the jerk",
    ),
    ...note("often", eased(c, 3.6, 3.9), "4 to 60 times a minute"),
    ...partsSaid(pose),
  ];
};

export interface HiccupBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["body", "head"];
const INKED = ["cerebrum", "stem", "lung", "tongue"];
export const drawHiccup = (b: HiccupBuild): Element[] => [
  group(
    { key: "hiccup", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const HICCUP_BOUNDS: readonly [number, number, number, number] = [
  -7, -3.38, 7, 3.95,
];

/** Where a label for each part ends. */
export function hiccupAnchors(b: HiccupBuild): Record<string, Vec> {
  const here = drawnKeys(drawHiccup(b));
  const pose = poseOf(b.course);
  const [h, j, w] = [head(pose), jaw(pose), chest(pose)];
  const every: Record<string, Vec> = {
    brainstem: h([-0.36, 0.76]),
    brain: h([0, 1.6]),
    mouth: j([0.6, -0.8]),
    vocalFolds: h([-0.4, -1.66]),
    airway: h([-0.36, -0.6]),
    order: w([-1.2, -3.6]),
    lungs: w([-1.5, -3.8]),
    diaphragm: w([-0.75, floorAt(pose)]),
    eye: h([1.1, 0.84 + lidAt(pose)]),
  };
  return Object.fromEntries(Object.entries(every).filter(([k]) => here.has(k)));
}

/** When each part that comes and goes is drawn. */
const WHEN: Readonly<Record<string, string>> = {
  order: 'is drawn at "course" 1, 2 and 3, from the order to the shut throat',
  airIn: 'is drawn at "course" 2 and 3, drawn in and cut off',
  jerk: 'is drawn at "course" 2 and 3, the diaphragm pulled down',
  hic: 'is drawn at "course" 3, the vocal folds shut',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): HiccupBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, breathing quietly, to ${LAST}, the throat open again, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Hiccup = component({
  describe:
    "Why we hiccup, in a child's head and chest: the diaphragm jerks, and the throat snaps shut.",
  props,
  presets: "asset",
  render: (p: Props) => drawHiccup(buildOf(p)),
  anchors: (p: Props) => hiccupAnchors(buildOf(p)),
  bounds: () => HICCUP_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawHiccup({ course: p.course }));
    return Object.fromEntries(
      Object.entries(WHEN).filter(([k]) => !here.has(k)),
    );
  },
});
