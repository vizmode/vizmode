/**
 * Cardiac arrest (notebooks/assets.md, "Cardiac arrest"): what to do
 * first, what it is, how it differs from a heart attack, what pushing on
 * the chest and a shock do, how time counts, and who it happens to.
 *
 * "shows" picks the picture, and "step" goes through it. What to do is
 * the picture that comes unasked, and every other one says to call for
 * help too, since someone may be asking in the middle of it.
 *
 * `heartAt` is the one account of the heart: its walls, its signal, its
 * trace and the blood it pushes out all follow from it. `flowAt` is the
 * blood that pushing moves, and `alive` the survival model, each drawn
 * from the one function.
 */

import { beating, EVEN, heightAt, poseAt } from "./atrial-fibrillation.ts";
import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  dots,
  facets,
  ramp,
  soft,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  ACROSS,
  DOWN,
  heart,
  outerAt,
  placed,
  rightUpperAt,
} from "./pacemaker.ts";
import type { Place, Pose } from "./pacemaker.ts";
import * as P from "./path.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const ARREST_VIEWS = [
  "act",
  "stops",
  "attack",
  "pushes",
  "shock",
  "time",
  "who",
] as const;
export type ArrestView = (typeof ARREST_VIEWS)[number];
export const LAST: Readonly<Record<ArrestView, number>> = {
  act: 3,
  stops: 6,
  attack: 2,
  pushes: 3,
  shock: 3,
  time: 2,
  who: 1,
};
export interface ArrestBuild {
  readonly shows: ArrestView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What is measured --------------------------------------------------------------------------

/** How fast and how deep to push: the American Heart Association's own numbers. */
export const PUSHING = { from: 100, to: 120, inches: 2, cm: 5 } as const;
/** Heart attacks of one kind near Paris, and those that brought on a cardiac arrest before the hospital (Karam 2016). */
export const LED = { attacks: 8112, arrests: 452 } as const;
/** Blood to the brain while the chest is pushed, of 100 parts usual: the neck artery of pigs (Steen 2003). */
export const PUSHED_FLOW = 25;
/** Survival, of 100: what each minute without it takes away (Larsen 1993). */
export const MODEL = { start: 67, cpr: 2.3, shock: 1.1, care: 2.1 } as const;
/** The example of help: the minute each comes. */
export const HELP = { cpr: 2, shock: 5, care: 10 } as const;
/** Of 100 who collapsed in casinos before someone's eyes, by when the shock came (Valenzuela 2000). */
export const SOON = [
  { key: "within", name: "in 3 minutes or less", n: 74 },
  { key: "after", name: "after more than 3", n: 49 },
] as const;
/** Of 100 whose collapse was seen and whose first signal could be shocked, by place (Weisfeldt 2011). */
export const SHOCKABLE = { public: 60, home: 35 } as const;
/** Of 100, how many lived, with CPR from someone there and without it. */
export const COUNTRIES = [
  {
    key: "sweden",
    name: "Sweden",
    with: 10.5,
    without: 4.0,
    years: "1990 to 2011, when someone saw the collapse: alive after 30 days",
  },
  {
    key: "denmark",
    name: "Denmark",
    with: 19.4,
    without: 6.1,
    years: "2001 to 2010, when someone saw the collapse: alive after 30 days",
  },
  {
    key: "us",
    name: "United States",
    with: 11.2,
    without: 7.0,
    years: "2005 to 2010, seen or not: left the hospital alive",
  },
] as const;
/** Of 100 US arrests, how many were men, and their mean age (McNally 2011). */
export const US = { men: 61, age: 64 } as const;

/** Of 100 people, how many live if help comes at these minutes and `t` have gone. */
export const alive = (
  t: number,
  help: { readonly cpr: number; readonly shock: number; readonly care: number },
): number =>
  Math.max(
    0,
    MODEL.start -
      MODEL.cpr * Math.min(t, help.cpr) -
      MODEL.shock * Math.min(t, help.shock) -
      MODEL.care * Math.min(t, help.care),
  );
export const NONE = { cpr: 99, shock: 99, care: 99 } as const;

/** When the pushing stops for a moment, in minutes. */
export const PAUSE = { from: 2.4, to: 2.65 } as const;
const TICK = 0.01;
const FLOWS: readonly number[] = (() => {
  const out = [0];
  for (let i = 1; i <= 420; i++) {
    const t = i * TICK;
    const f = out.at(-1)!;
    const rests = t > PAUSE.from && t <= PAUSE.to;
    out.push(rests ? f * 0.95 : f + (PUSHED_FLOW - f) * 0.034);
  }
  return out;
})();
/** Blood to the brain after `t` minutes of pushing, of 100 parts usual. */
export const flowAt = (t: number): number =>
  FLOWS[Math.round(clamp(t, 0, 4.2) / TICK)]!;

// ----- The heart ------------------------------------------------------------------------------------

/** When the signal goes wild, in "stops". A count is about a second. */
export const STOPS_AT = 2.1;
export interface HeartNow {
  readonly pose: Pose;
  /** The trace's height. */
  readonly trace: number;
  /** Whether the signal is wild. */
  readonly wild: boolean;
  /** How hard the lower chambers squeeze, 0 to 1. */
  readonly squeeze: number;
}
const wildTrace = (t: number): number =>
  (0.2 + 0.08 * libm.sin(t * 5.3)) * libm.sin(t * TAU * 4.6) +
  0.1 * libm.sin(t * TAU * 3.7 + 1) +
  0.07 * libm.sin(t * TAU * 6.1 + 2);
const quiver = (t: number): Pose => ({
  s: 0.1 + 0.035 * libm.sin(t * TAU * 4.6) + 0.02 * libm.sin(t * TAU * 6.1),
  u: 0.08,
});
/** The heart at `t`: beating as usual, or gone wild from `STOPS_AT` on. */
export function heartAt(arrests: boolean, t: number): HeartNow {
  if (!arrests || t < STOPS_AT) {
    const pose = poseAt(false, t);
    return {
      pose,
      trace: heightAt(
        false,
        EVEN.filter((b) => !arrests || b < STOPS_AT),
        t,
      ),
      wild: false,
      squeeze: pose.s,
    };
  }
  const pose = quiver(t);
  return {
    pose,
    trace: wildTrace(t) * ramp(t, STOPS_AT, STOPS_AT + 0.25),
    wild: true,
    squeeze: pose.s,
  };
}
/** When a push of blood has left the heart by `t`: one for each full squeeze. */
export const pushedBy = (arrests: boolean, t: number): number[] =>
  EVEN.filter((b) => b + 0.1 <= t && (!arrests || b < STOPS_AT));

// ----- Colors and words -------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  urgent: "#c22f45",
  plea: "#e0455a",
  onUrgent: "#ffffff",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  usual: "#1c8f86",
  arrest: "#cf3f52",
  signal: "#f0ad1f",
  route: "#a9772a",
  rescuer: "#1c8f86",
  person: "#8494a8",
  far: "#6d7d92",
  blood: "#c23a45",
  bone: "#fbf4e0",
  boneEdge: "#a08a5c",
  body: "#e9c9b4",
  bodyEdge: "#b58d74",
  muscle: "#d58f8c",
  muscleEdge: "#9a5552",
  pads: "#f0ad1f",
  box: "#2f73c4",
  starved: "#6b4a78",
  attack: "#9a68b0",
  without: "#9aa3ad",
  screen: "#33404d",
} as const;
const BEHIND = { container: false } as const;
type Side = "left" | "center" | "right";
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.42, "left"),
  word("subtitle", line, [-7.45, 3.37], 0.29, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  color: string = HUE.said,
  size = 0.25,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.38], size, align, color),
  );
/** Said under every picture but the first, which says all of it. */
const CALL_FIRST =
  "Someone collapsed and not breathing normally? Call the emergency number, then push on the chest.";
const callFirst = (): Element =>
  word("callFirst", CALL_FIRST, [-7.45, -3.31], 0.29, "left", HUE.plea);
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with step `n`. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : ramp(step, n - 0.6, n - 0.1);
const paper = ([x0, y0, x1, y1]: Box): Element[] => [
  facets([box(x0, y0, x1, y1)], HUE.card, { key: "paper", ...BEHIND }),
  lines([[...box(x0, y0, x1, y1), [x0, y0]]], 0.03, {
    key: "paperRim",
    stroke: HUE.cardRim,
  }),
];
const bar = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element => facets([box(x0, y0, x1, y1)], fill, { key, ...extra });
/** A name and the thin line from it to what it names. */
const pointed = (
  key: string,
  s: string,
  at: Vec,
  align: Side,
  from: Vec,
  to: Vec,
): Element[] => [
  word(key, s, at, 0.25, align, HUE.said),
  lines([[from, to]], 0.02, { key: `${key}Lead`, stroke: "#64727e" }),
];
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.07,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.1 + width * 1.3;
  const [u, v] = [((b[0] - a[0]) / d) * head, ((b[1] - a[1]) / d) * head];
  return lines(
    [
      line,
      [
        [b[0] - u - v * 0.75, b[1] - v + u * 0.75],
        b,
        [b[0] - u + v * 0.75, b[1] - v - u * 0.75],
      ],
    ],
    width,
    { key, stroke },
  );
};

// ----- People, as signs ---------------------------------------------------------------------------------

/** Where a sign is drawn, and how large. */
export interface Spot {
  readonly at: Vec;
  readonly size: number;
}
const limb = (
  key: string,
  all: readonly (readonly Vec[])[],
  { at, size }: Spot,
  color: string,
  width: number,
): Element =>
  lines(
    all.map((l) =>
      l.map(([x, y]): Vec => [at[0] + x * size, at[1] + y * size]),
    ),
    width * size,
    { key, stroke: color },
  );
const head = (c: Vec, { at, size }: Spot, color: string): Element =>
  dots([[at[0] + c[0] * size, at[1] + c[1] * size, 0.21 * size]], color, {
    key: "body",
  });
/** Someone on their back, seen from their side, the head at the left. */
export const lying = (key: string, spot: Spot): Element =>
  group({ key }, [
    limb(
      "limbs",
      [
        [
          [1.38, 0.17],
          [2.0, 0.15],
          [2.62, 0.13],
        ],
        [
          [0.5, 0.1],
          [0.95, 0.07],
          [1.3, 0.09],
        ],
      ],
      spot,
      HUE.far,
      0.19,
    ),
    limb(
      "torso",
      [
        [
          [0.5, 0.21],
          [1.36, 0.19],
        ],
      ],
      spot,
      HUE.person,
      0.34,
    ),
    head([0.08, 0.23], spot, HUE.person),
  ]);
/** Someone kneeling behind them, their hands at `hands`; `down` is how low they lean. */
export const kneeling = (
  key: string,
  spot: Spot,
  hands: Vec,
  down: number,
): Element => {
  const shoulder: Vec = [hands[0] + 0.06, hands[1] + lerp(1.0, 0.92, down)];
  return group({ key }, [
    limb(
      "limbs",
      [
        [
          [1.72, 0.78],
          [1.36, 0.1],
          [2.02, 0.1],
        ],
      ],
      spot,
      HUE.rescuer,
      0.24,
    ),
    limb("torso", [[shoulder, [1.68, 0.8]]], spot, HUE.rescuer, 0.33),
    limb("arms", [[shoulder, hands]], spot, HUE.rescuer, 0.17),
    head([shoulder[0] - 0.24, shoulder[1] + 0.32], spot, HUE.rescuer),
  ]);
};
/** Someone sitting, a hand to the chest. */
const sitting = (key: string, spot: Spot): Element =>
  group({ key }, [
    limb(
      "chair",
      [
        [
          [-0.34, 1.5],
          [-0.34, 0],
        ],
        [
          [-0.34, 0.62],
          [0.6, 0.62],
          [0.6, 0],
        ],
      ],
      spot,
      HUE.without,
      0.07,
    ),
    limb(
      "limbs",
      [
        [
          [0, 0.82],
          [0.74, 0.82],
          [0.8, 0.1],
          [1.0, 0.1],
        ],
      ],
      spot,
      HUE.far,
      0.21,
    ),
    limb(
      "torso",
      [
        [
          [0, 0.88],
          [0.05, 1.5],
        ],
      ],
      spot,
      HUE.person,
      0.33,
    ),
    limb(
      "arms",
      [
        [
          [0.06, 1.52],
          [0.4, 1.12],
          [0.17, 1.34],
        ],
      ],
      spot,
      HUE.far,
      0.13,
    ),
    head([0.1, 1.98], spot, HUE.person),
  ]);

// ----- "act" -----------------------------------------------------------------------------------------------

const CARD = { x: -7.45, w: 3.58, apart: 3.774, y0: -2.5, y1: 2.62 } as const;
const cardAt = (i: number): Box => [
  CARD.x + i * CARD.apart,
  CARD.y0,
  CARD.x + i * CARD.apart + CARD.w,
  CARD.y1,
];
const CARDS = [
  {
    key: "check",
    name: "1  Check",
    says: [
      "Tap the shoulders and",
      "shout. No answer, and not",
      "breathing normally? Act.",
      "A gasp now and then is",
      "not normal breathing.",
    ],
  },
  {
    key: "callNow",
    name: "2  Call",
    says: [
      "911, 999, 112, or the",
      "number where you are, on",
      "speaker. They tell you",
      "what to do. Send someone",
      "for a defibrillator (AED).",
    ],
  },
  {
    key: "compressions",
    name: "3  Push",
    says: [
      "Hard and fast, in the",
      "middle of the chest: 100",
      "to 120 a minute, at least",
      "2 inches (5 cm) deep. Let",
      "it rise again each time.",
    ],
  },
  {
    key: "aed",
    name: "4  Shock",
    says: [
      "As soon as an AED comes,",
      "turn it on. It tells you",
      "what to do. Then push",
      "again, until help takes",
      "over or the person moves.",
    ],
  },
] as const;
const phone = ([x, y]: Vec): Element[] => [
  bar("body", [x - 0.42, y - 0.78, x + 0.42, y + 0.78], HUE.screen),
  bar("screen", [x - 0.34, y - 0.56, x + 0.34, y + 0.6], "#dfe9f2"),
  dots(
    [-1, 0, 1].flatMap((i) =>
      [0.28, 0.05, -0.18].map((j) => [x + i * 0.19, y + j, 0.062] as const),
    ),
    HUE.usual,
    { key: "keys", ...BEHIND },
  ),
  strokes(
    [0.32, 0.52, 0.72].map((r) =>
      [-0.7, -0.35, 0, 0.35, 0.7].map((a): Vec => [
        x + 0.42 + r * libm.cos(a),
        y + 0.35 + r * libm.sin(a),
      ]),
    ),
    HUE.usual,
    0.055,
    { key: "sound" },
  ),
];
const TORSO: readonly Vec[] = [
  [-0.28, 1.0],
  [-0.3, 0.82],
  [-0.86, 0.66],
  [-1.02, 0.32],
  [-0.8, -0.1],
  [-0.68, -0.5],
  [-0.66, -0.92],
  [0.66, -0.92],
  [0.68, -0.5],
  [0.8, -0.1],
  [1.02, 0.32],
  [0.86, 0.66],
  [0.3, 0.82],
  [0.28, 1.0],
];
/** A chest from the front with an AED's two pads on it, and the box. */
const padded = ([x, y]: Vec): Element[] => {
  const on = (l: readonly Vec[]): Vec[] =>
    l.map(([u, v]): Vec => [x + u, y + v]);
  const pads: readonly Vec[][] = [
    on(box(-0.66, 0.2, -0.24, 0.62)),
    on(box(0.26, -0.5, 0.66, -0.06)),
  ];
  return [
    facets([on(TORSO)], HUE.body, { key: "body" }),
    strokes(
      [
        on([
          [-0.45, 0.41],
          [-0.9, -0.55],
          [-1.25, -0.72],
        ]),
        on([
          [0.46, -0.28],
          [0.2, -0.86],
          [-0.6, -1.0],
          [-1.25, -0.8],
        ]),
      ],
      HUE.screen,
      0.035,
      { key: "wires" },
    ),
    facets(pads, HUE.pads, { key: "pads", ...BEHIND }),
    bar("box", [x - 1.68, y - 0.98, x - 1.12, y - 0.5], HUE.box, BEHIND),
    facets(
      [
        on([
          [-1.36, -0.55],
          [-1.52, -0.77],
          [-1.41, -0.77],
          [-1.46, -0.94],
          [-1.27, -0.7],
          [-1.38, -0.7],
        ]),
      ],
      "#ffffff",
      { key: "bolt", ...BEHIND },
    ),
  ];
};
function cardArt(i: number, [x0, , x1]: Box): Element[] {
  const spot: Spot = { at: [x0 + 0.34, -0.25], size: 1.05 };
  const middle: Vec = [(x0 + x1) / 2, 0.7];
  return i === 0
    ? [lying("lies", spot), kneeling("helps", spot, [0.62, 0.44], 0)]
    : i === 1
      ? phone([middle[0] - 0.25, middle[1]])
      : i === 2
        ? [
            lying("lies", spot),
            kneeling("helps", spot, [0.86, 0.4], 1),
            arrow(
              "down",
              [
                [x0 + 0.62, 1.45],
                [x0 + 0.62, 0.6],
              ],
              HUE.arrest,
              0.08,
            ),
          ]
        : padded([middle[0] + 0.3, middle[1] + 0.02]);
}
// Only a card's picture waits for its step. Its words are always at full
// strength, for whoever needs a later one now.
const lit = (step: number, i: number): number =>
  lerp(0.38, 1, clamp(step - i + 1));

function act({ step }: ArrestBuild): Element[] {
  return [
    word("title", "Cardiac arrest: what to do", [-7.45, 3.85], 0.42, "left"),
    group({ key: "now" }, [
      bar("bar", [-7.45, 2.82, 7.45, 3.48], HUE.urgent),
      word(
        "first",
        "Is it happening now? Call the emergency number first, and do what they tell you.",
        [-7.25, 3.04],
        0.33,
        "left",
        HUE.onUrgent,
      ),
    ]),
    ...CARDS.map((c, i) => {
      const at = cardAt(i);
      return group({ key: c.key }, [
        ...paper(at),
        word("name", c.name, [at[0] + 0.2, at[3] - 0.46], 0.36, "left", INK),
        group({ key: "art", opacity: lit(step, i) }, cardArt(i, at)),
        ...small("says", c.says, [at[0] + 0.2, -0.72], "left", INK, 0.26),
      ]);
    }),
    ...small(
      "note",
      [
        "For adults, by the American Heart Association and St John Ambulance. For a child, or someone who nearly drowned, breaths",
        "matter too: whoever answers the call will say how. You can do this untrained, but a picture doesn't replace a course.",
      ],
      [-7.45, -2.9],
    ),
  ];
}

// ----- "stops" -----------------------------------------------------------------------------------------------

const PAIR = {
  usual: { at: [-5.35, 0.42], size: 0.84 },
  arrest: { at: [2.25, 0.42], size: 0.84 },
} as const satisfies Record<string, Place>;
interface Chart {
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
  readonly tall: number;
}
const TRACE = {
  usual: { x0: -7.3, x1: -0.7, y: -2.72, tall: 0.62 },
  arrest: { x0: 0.5, x1: 7.1, y: -2.72, tall: 0.62 },
} as const satisfies Record<string, Chart>;
/** The ways the wild signals go round in the lower chambers. */
const ROUNDS = [
  { at: [1.05, -0.95], wide: 0.62, tall: 0.6, a: 0.4, each: 0.44 },
  { at: [-1.05, -0.85], wide: 0.55, tall: 0.42, a: 2.6, each: -0.48 },
  { at: [0.05, -1.75], wide: 0.62, tall: 0.42, a: 4.4, each: 0.41 },
  { at: [1.55, -0.35], wide: 0.32, tall: 0.42, a: 1.2, each: -0.39 },
  { at: [-0.1, -0.6], wide: 0.36, tall: 0.5, a: 5.6, each: 0.46 },
] as const;
/** The heart with its signal gone wild. */
function wildHeart(place: Place, pose: Pose, t: number): Element[] {
  const on = placed(place);
  const k = place.size;
  const route = [
    on(ACROSS.map((p) => rightUpperAt(p, pose))),
    ...DOWN.map((l) => on(l.map((p) => outerAt(p, pose)))),
  ];
  const comets = ROUNDS.map((r) =>
    on(
      Array.from({ length: 11 }, (_, i): Vec => {
        const a = r.a + (t / r.each + (i - 10) * 0.045) * TAU;
        const wander = 1 + 0.12 * libm.sin(a * 2 + t * 3);
        return outerAt(
          [
            r.at[0] + r.wide * wander * libm.cos(a),
            r.at[1] + r.tall * wander * libm.sin(a),
          ],
          pose,
        );
      }),
    ),
  );
  return [
    ...heart(place, pose, 1.72),
    group({ key: "route" }, [
      strokes(route, HUE.route, 0.045 * k, { key: "line" }),
    ]),
    group({ key: "wildSignal" }, [
      strokes(comets, HUE.signal, 0.13 * k, { key: "wandering" }),
      dots(
        comets.map((l) => [...l.at(-1)!, 0.12 * k] as const),
        HUE.signal,
        { key: "heads", ...BEHIND },
      ),
    ]),
  ];
}
/** The blood each beat pushed, on its way up out of the heart. */
function pushes(place: Place, sent: readonly number[], t: number): Element[] {
  const on = placed(place);
  const at = sent.flatMap((b): (readonly [number, number, number])[] => {
    const u = (t - b - 0.1) / 0.75;
    return u > 1
      ? []
      : [0, 1, 2, 3, 4].map((i) => {
          const [p] = on([
            [-0.06 + (i % 2 === 0 ? -0.13 : 0.13), 0.75 + u * 1.55 + i * 0.13],
          ]);
          return [...p!, 0.075 * place.size * (1 - 0.6 * u)] as const;
        });
  });
  return at.length === 0
    ? []
    : [
        group({ key: "bloodOut" }, [
          dots(at, HUE.blood, { key: "drops", ...BEHIND }),
        ]),
      ];
}
const N = 480;
/** A trace up to `upTo`, in one color for each stretch of it. */
const drawn = (
  key: string,
  c: Chart,
  last: number,
  upTo: number,
  heightOf: (t: number) => number,
  colors: readonly (readonly [from: number, color: string])[],
): Element =>
  group({ key }, [
    lines(
      [
        [
          [c.x0, c.y],
          [c.x1, c.y],
        ],
      ],
      0.02,
      { key: "ground", stroke: HUE.said, opacity: 0.45 },
    ),
    ...colors.flatMap(([from, color], i) => {
      const to = Math.min(upTo, colors[i + 1]?.[0] ?? last);
      const n = Math.max(2, Math.round((N * (to - from)) / last));
      return to <= from
        ? []
        : [
            path(
              P.polyline(
                Array.from({ length: n + 1 }, (_, k): Vec => {
                  const t = lerp(from, to, k / n);
                  return [
                    lerp(c.x0, c.x1, t / last),
                    c.y + c.tall * heightOf(t),
                  ];
                }),
              ),
              {
                key: `line${i}`,
                fill: null,
                stroke: color,
                width: 0.055,
                cap: "round",
                join: "round",
              },
            ),
          ];
    }),
  ]);

function stops({ step: t }: ArrestBuild): Element[] {
  const now = heartAt(true, t);
  const [a, b] = [pushedBy(false, t).length, pushedBy(true, t).length];
  const gone = now.wild;
  return [
    group({ key: "usual" }, [
      ...beating(PAIR.usual, false, t),
      ...pushes(PAIR.usual, pushedBy(false, t), t),
    ]),
    group({ key: "arrest" }, [
      ...(gone
        ? wildHeart(PAIR.arrest, now.pose, t)
        : beating(PAIR.arrest, false, t)),
      ...pushes(PAIR.arrest, pushedBy(true, t), t),
    ]),
    ...small(
      "usualName",
      ["A usual beat"],
      [-3.2, 2.2],
      "left",
      HUE.usual,
      0.32,
    ),
    ...small(
      "usualSaid",
      [
        "One signal starts each",
        "beat. The walls squeeze",
        "together and push blood",
        "out, to the brain and",
        "the whole body.",
      ],
      [-3.2, 1.72],
    ),
    word(
      "usualCount",
      `blood pushed out: ${a} ${a === 1 ? "time" : "times"}`,
      [-3.2, -0.3],
      0.25,
      "left",
      HUE.usual,
    ),
    ...small(
      "arrestName",
      [gone ? "Cardiac arrest" : "Before it"],
      [4.4, 2.2],
      "left",
      gone ? HUE.arrest : HUE.usual,
      0.32,
    ),
    ...small(
      "arrestSaid",
      gone
        ? [
            "Signals run wild in the",
            "lower chambers. The",
            "walls only quiver, and",
            "push no blood out. The",
            "person collapses.",
          ]
        : ["This heart beats", "as usual, for now."],
      [4.4, 1.72],
    ),
    word(
      "arrestCount",
      `blood pushed out: ${b} ${b === 1 ? "time" : "times"}`,
      [4.4, -0.3],
      0.25,
      "left",
      gone ? HUE.arrest : HUE.usual,
    ),
    drawn(
      "usualTrace",
      TRACE.usual,
      LAST.stops,
      t,
      (u) => heartAt(false, u).trace,
      [[0, HUE.usual]],
    ),
    drawn(
      "arrestTrace",
      TRACE.arrest,
      LAST.stops,
      t,
      (u) => heartAt(true, u).trace,
      [
        [0, HUE.usual],
        [STOPS_AT, HUE.arrest],
      ],
    ),
    ...titles(
      "What cardiac arrest is: the heart stops pumping",
      "Often the signal runs wild, as here (ventricular fibrillation). It can also be too slow, or gone.",
    ),
    callFirst(),
  ];
}

// ----- "attack" ---------------------------------------------------------------------------------------------------

const ATTACKED: Place = { at: [-5.55, 0.8], size: 0.76 };
const ARRESTED: Place = { at: [2.3, 0.8], size: 0.76 };
/** An artery over the left lower chamber's wall, blocked partway. */
const ARTERY: readonly Vec[] = through([
  [1.98, 1.1],
  [2.02, 0.4],
  [2.3, -0.35],
  [2.2, -1.1],
  [1.75, -1.85],
  [1.05, -2.5],
]);
const BLOCKED = 0.4;
const STARVED: readonly Vec[] = [
  [2.1, -0.75],
  [2.02, -1.25],
  [1.62, -1.85],
  [1.0, -2.45],
  [0.55, -2.68],
  [0.62, -2.35],
  [1.15, -1.85],
  [1.48, -1.3],
  [1.66, -0.78],
];
const ATTACK_SAID = [
  "In a heart attack, an artery that feeds the heart is blocked. The heart usually goes on beating.",
  "In a cardiac arrest, the heart itself stops pumping. The two are different, and both are emergencies.",
  "They are linked: a heart attack can bring on a cardiac arrest, then or later.",
] as const;
function attack({ step }: ArrestBuild): Element[] {
  const t = 2.52;
  const { pose } = heartAt(false, t);
  const on = placed(ATTACKED);
  const vessel = on(ARTERY.map((p) => outerAt(p, pose)));
  const second = comes(step, 1);
  const third = comes(step, 2);
  const strip = (x0: number): Chart => ({
    x0,
    x1: x0 + 6.4,
    y: -2.05,
    tall: 0.42,
  });
  return [
    group({ key: "blockedHeart" }, [
      ...beating(ATTACKED, false, t),
      group({ key: "starved" }, [
        soft([on(STARVED.map((p) => outerAt(p, pose)))], HUE.starved, {
          key: "muscle",
          ...BEHIND,
        }),
      ]),
      group({ key: "blockedArtery" }, [
        strokes([vessel], HUE.blood, 0.13, { key: "whole" }),
        strokes([stretch(vessel, BLOCKED, 1)], "#a99aa0", 0.13, {
          key: "beyond",
        }),
        dots([[...stretch(vessel, 0, BLOCKED).at(-1)!, 0.13]], INK, {
          key: "block",
          ...BEHIND,
        }),
      ]),
    ]),
    ...small(
      "attackName",
      ["Heart attack"],
      [-3.55, 2.4],
      "left",
      HUE.attack,
      0.32,
    ),
    sitting("awake", { at: [-2.95, 0.2], size: 0.82 }),
    ...small(
      "attackSaid",
      [
        "The person is usually",
        "awake and breathing.",
        "Call at once for this too.",
      ],
      [-3.55, -0.2],
    ),
    ...pointed(
      "starvedName",
      "muscle with no blood",
      [-3.55, -1.4],
      "left",
      [-3.65, -1.3],
      on([[1.75, -1.5]])[0]!,
    ),
    drawn("attackTrace", strip(-7.3), 6, 6, (u) => heartAt(false, u).trace, [
      [0, HUE.usual],
    ]),
    word(
      "attackBeats",
      "still beating",
      [-7.3, -2.47],
      0.25,
      "left",
      HUE.usual,
    ),
    ...part(
      "arrested",
      [
        ...wildHeart(ARRESTED, quiver(t), t),
        ...small(
          "arrestName",
          ["Cardiac arrest"],
          [4.35, 2.4],
          "left",
          HUE.arrest,
          0.32,
        ),
        lying("collapsed", { at: [4.55, 0.55], size: 0.98 }),
        ...small(
          "arrestSaid",
          [
            "The person collapses,",
            "doesn't answer, and isn't",
            "breathing normally.",
          ],
          [4.35, -0.2],
        ),
        drawn("wildTrace", strip(0.7), 6, 6, wildTrace, [[0, HUE.arrest]]),
        word(
          "noBeats",
          "no beat, only a quiver",
          [0.7, -2.47],
          0.25,
          "left",
          HUE.arrest,
        ),
      ],
      second,
    ),
    ...part(
      "leadsTo",
      [
        arrow(
          "arrow",
          [
            [-1.15, 1.2],
            [0.35, 1.2],
          ],
          HUE.arrest,
          0.09,
        ),
        ...small(
          "canLead",
          ["can bring on"],
          [-0.4, 1.46],
          "center",
          HUE.arrest,
        ),
        ...small(
          "paris",
          [
            `Near Paris it did in ${LED.arrests} of ${LED.attacks.toLocaleString("en-US")} heart attacks of one kind, before the hospital: about 6 in 100 (Karam 2016).`,
          ],
          [-7.45, -2.9],
        ),
      ],
      third,
    ),
    ...titles(
      "A heart attack isn't a cardiac arrest",
      ATTACK_SAID[saidAt(step)]!,
    ),
    callFirst(),
  ];
}

// ----- "pushes" --------------------------------------------------------------------------------------------------------

/** The chest is drawn this many units to a centimeter, and is this deep. */
export const PER_CM = 0.115;
const DEEP = 22;
const FLOOR = -1.95;
const TOP = FLOOR + 0.35 + DEEP * PER_CM;
/** How far down the breastbone is at each step: pressed at 1, up again from 2. */
export const pressedAt = (step: number): number =>
  ramp(step, 0.05, 0.95) - ramp(step, 1.05, 1.95);
const bones = (loops: readonly (readonly Vec[])[]): Element[] => [
  facets(loops, HUE.bone, { key: "bones", ...BEHIND }),
  lines(
    loops.map((l) => [...l, l[0]!]),
    0.025,
    { key: "edge", stroke: HUE.boneEdge },
  ),
];
const FLOW: Chart = { x0: 1.05, x1: 7.05, y: -1.35, tall: 3.1 };
const FLOW_LAST = 4.2;
const PUSHES_SAID = [
  "A stopped heart lies between the breastbone and the spine, and no longer pumps.",
  "Pushing the breastbone down squeezes the chest, and drives some blood out, to the brain too.",
  "Let the chest come all the way back up: that is when blood reaches the heart's own muscle.",
  "Each pause costs flow at once, and it takes about a minute to build up again. So keep going.",
] as const;
function compressions({ step }: ArrestBuild): Element[] {
  const press = pressedAt(step);
  const sink = press * PUSHING.cm * PER_CM;
  // The top of the chest dips most under the hands and not at its ends.
  const topAt = (x: number): number => {
    const u = clamp(1 - Math.abs(x + 4.05) / 1.9);
    return TOP - sink * u * u * (3 - 2 * u);
  };
  const xs = Array.from({ length: 41 }, (_, i) => -7.1 + i * 0.155);
  const trunk: Vec[] = [
    ...xs.map((x): Vec => [x, topAt(x)]),
    [-0.9, FLOOR + 0.35],
    [-0.9, FLOOR],
    [-7.1, FLOOR],
  ];
  const bone = (y: (x: number) => number): Vec[] => {
    const at = Array.from({ length: 13 }, (_, i) => -5.35 + i * 0.215);
    return [
      ...at.map((x): Vec => [x, y(x)]),
      ...at.toReversed().map((x): Vec => [x, y(x) - 0.17]),
    ];
  };
  const [low, high] = [FLOOR + 0.95, topAt(-4.05) - 0.5];
  const middle = (low + high) / 2;
  const tall = (high - low) / 2;
  const wide = 0.98 + 0.12 * press;
  const loop = Array.from({ length: 36 }, (_, i): Vec => {
    const a = (i / 36) * TAU;
    return [-3.95 + wide * libm.cos(a), middle + tall * libm.sin(a)];
  });
  const inner = loop.map(([x, y]): Vec => [
    -3.95 + (x + 3.95) * lerp(0.74, 0.62, press),
    middle + (y - middle) * lerp(0.7, 0.42, press),
  ]);
  const hand = topAt(-4.05);
  const upTo =
    step <= 1
      ? 0
      : step <= 2
        ? lerp(0, 2.2, step - 1)
        : lerp(2.2, FLOW_LAST, step - 2);
  const flowY = (f: number): number => FLOW.y + (f / 100) * FLOW.tall;
  const at = (m: number): number => lerp(FLOW.x0, FLOW.x1, m / FLOW_LAST);
  return [
    group({ key: "trunk" }, [
      facets([trunk], HUE.body, { key: "body" }),
      lines([xs.map((x): Vec => [x, topAt(x)])], 0.04, {
        key: "edge",
        stroke: HUE.bodyEdge,
      }),
    ]),
    group(
      { key: "spine" },
      bones(
        Array.from({ length: 11 }, (_, i) =>
          box(-6.95 + i * 0.55, FLOOR + 0.3, -6.52 + i * 0.55, FLOOR + 0.78),
        ),
      ),
    ),
    group({ key: "breastbone" }, bones([bone((x) => topAt(x) - 0.2)])),
    group({ key: "squeezed" }, [
      soft([loop], HUE.muscle, { key: "muscle", ...BEHIND }),
      soft([inner], HUE.blood, { key: "inside", ...BEHIND }),
    ]),
    group({ key: "pushing" }, [
      limb(
        "arms",
        [
          [
            [-4.3, 1.6 + 0.85],
            [-4.05, hand + 0.36],
          ],
          [
            [-3.75, 1.6 + 0.85],
            [-4.0, hand + 0.36],
          ],
        ],
        { at: [0, 0], size: 1 },
        HUE.rescuer,
        0.3,
      ),
      limb(
        "hands",
        [
          [
            [-4.42, hand + 0.16],
            [-3.68, hand + 0.16],
          ],
        ],
        { at: [0, 0], size: 1 },
        HUE.rescuer,
        0.34,
      ),
    ]),
    ...part(
      "drivenOut",
      [
        arrow(
          "toHead",
          [
            [-5.05, middle + 0.1],
            [-6.0, middle + 0.18],
            [-6.85, middle + 0.2],
          ],
          HUE.blood,
          0.1,
        ),
        word(
          "toBrain",
          "to the brain",
          [-7.05, middle - 0.35],
          0.25,
          "left",
          INK,
        ),
        lines(
          Array.from({ length: 9 }, (_, i): Vec[] => [
            [-5.95 + i * 0.44, TOP],
            [-5.73 + i * 0.44, TOP],
          ]),
          0.03,
          { key: "wasHere", stroke: HUE.bodyEdge },
        ),
      ],
      press,
    ),

    ...pointed(
      "breastboneName",
      "breastbone",
      [-7.05, 1.72],
      "left",
      [-5.75, 1.62],
      [-5.2, topAt(-5.2) - 0.28],
    ),
    ...pointed(
      "heartName",
      "the heart",
      [-1.65, 1.72],
      "center",
      [-1.8, 1.55],
      [-3.15, middle + 0.12],
    ),
    ...pointed(
      "spineName",
      "spine",
      [-7.05, -2.42],
      "left",
      [-6.45, -2.24],
      [-6.2, FLOOR + 0.42],
    ),
    ...small(
      "depth",
      ["at least 2 inches (5 cm) down, 100 to 120 times a minute"],
      [-5.75, -2.42],
    ),
    group({ key: "flow" }, [
      word("flowName", "blood to the brain", [FLOW.x0, 2.6], 0.29, "left"),
      bar(
        "bar",
        [FLOW.x0, flowY(100) - 0.02, FLOW.x1, flowY(100) + 0.02],
        HUE.usual,
      ),
      word(
        "usualFlow",
        "with a usual beat",
        [FLOW.x1, flowY(100) + 0.2],
        0.25,
        "right",
        HUE.usual,
      ),
      lines(
        [
          [
            [FLOW.x0, flowY(100)],
            [FLOW.x0, FLOW.y],
            [FLOW.x1, FLOW.y],
          ],
          ...[0, 1, 2, 3, 4].map((m): Vec[] => [
            [at(m), FLOW.y],
            [at(m), FLOW.y - 0.09],
          ]),
        ],
        0.025,
        { key: "axes" },
      ),
      ...[0, 1, 2, 3, 4].map((m) =>
        word(`m${m}`, `${m}`, [at(m), FLOW.y - 0.3], 0.25),
      ),
      word(
        "minutes",
        "minutes of pushing",
        [(FLOW.x0 + FLOW.x1) / 2, FLOW.y - 0.66],
        0.25,
      ),
      ...(upTo <= 0
        ? []
        : [
            path(
              P.polyline(
                Array.from({ length: 200 }, (_, i): Vec => {
                  const m = (i / 199) * upTo;
                  return [at(m), flowY(flowAt(m))];
                }),
              ),
              {
                key: "line",
                fill: null,
                stroke: HUE.arrest,
                width: 0.07,
                cap: "round",
                join: "round",
              },
            ),
          ]),
      ...part(
        "quarter",
        small(
          "said",
          ["about a quarter, in pigs"],
          [at(0.15), flowY(PUSHED_FLOW) + 0.26],
          "left",
          HUE.arrest,
        ),
        comes(step, 2),
      ),
      ...part(
        "pause",
        [
          ...small(
            "said",
            ["a pause"],
            [at(2.55), FLOW.y + 1.62],
            "center",
            HUE.arrest,
          ),
          lines(
            [
              [
                [at(2.55), FLOW.y + 1.46],
                [at(2.55), flowY(flowAt(2.6)) + 0.75],
              ],
            ],
            0.02,
            { key: "lead", stroke: "#64727e" },
          ),
        ],
        comes(step, 3),
      ),
    ]),
    ...small(
      "note",
      [
        "The quarter was measured in pigs' neck arteries (Steen 2003). The rise and fall is a sketch, from a review (Andreka 2006).",
      ],
      [-7.45, -2.9],
    ),
    ...titles("What pushing on the chest does", PUSHES_SAID[saidAt(step)]!),
    callFirst(),
  ];
}

// ----- "shock" ------------------------------------------------------------------------------------------------------------

const SHOCKED: Place = { at: [-5.0, -0.12], size: 0.86 };
const SHOCK_LINE: Chart = { x0: -1.6, x1: 7.2, y: 1.15, tall: 0.85 };
/** When the shock comes on its line, and the first beat after it. */
export const SHOCK_AT = 2.2;
export const BACK = [3.5, 4.5, 5.5] as const;
const REACHED = [1.95, 3.1, 6, 6] as const;
/** The line of a shock that works: wild, still, then its own beats. */
export function shockedAt(t: number): number {
  if (t < SHOCK_AT) {
    return wildTrace(t);
  }
  const since = t - SHOCK_AT;
  const spike =
    since < 0.05
      ? since / 0.05
      : since < 0.13
        ? lerp(1, -0.5, (since - 0.05) / 0.08)
        : since < 0.2
          ? lerp(-0.5, 0, (since - 0.13) / 0.07)
          : 0;
  return spike * 1.1 + heightAt(false, BACK, t);
}
/** How far along its line a step is, and what the heart does there. */
export function shockAt(step: number): {
  readonly upTo: number;
  readonly heart: "wild" | "still" | "back";
} {
  const upTo = lerp(
    REACHED[Math.floor(step)]!,
    REACHED[Math.ceil(step)]!,
    step - Math.floor(step),
  );
  return {
    upTo,
    heart:
      upTo < SHOCK_AT
        ? "wild"
        : upTo <= BACK[0] - 0.4 + 1e-6
          ? "still"
          : "back",
  };
}
const SHOCK_SAID = [
  "While the signal runs wild, no beat can start.",
  "A shock from the pads stops the wild signal. For a moment the whole heart is still.",
  "Then the heart's own signal can take over, and it beats. That can take more than one shock, or fail.",
  "A shock can't restart a flat line. The AED checks the signal and shocks only when that can help.",
] as const;
function shock({ step }: ArrestBuild): Element[] {
  const { upTo, heart: phase } = shockAt(step);
  const zap = ramp(step, 0.22, 0.4) - ramp(step, 1, 1.15);
  const c = SHOCK_LINE;
  const at = (t: number): number => lerp(c.x0, c.x1, t / 6);
  const flat = comes(step, 3);
  return [
    group({ key: "shockedHeart" }, [
      ...(phase === "wild"
        ? wildHeart(SHOCKED, quiver(2.6 + step), 2.6 + step)
        : phase === "still"
          ? [
              ...heart(SHOCKED, { s: 0.05, u: 0.05 }, 1.72),
              group({ key: "route" }, [
                strokes(
                  [
                    placed(SHOCKED)(ACROSS),
                    ...DOWN.map((l) => placed(SHOCKED)(l)),
                  ],
                  HUE.route,
                  0.04,
                  { key: "line" },
                ),
              ]),
            ]
          : beating(SHOCKED, false, 2.28)),
    ]),
    group({ key: "shockPads" }, [
      facets(
        [box(-7.38, 0.55, -7.12, 1.75), box(-2.88, -2.05, -2.62, -0.85)],
        HUE.pads,
        { key: "body", ...BEHIND },
      ),
    ]),
    ...part(
      "current",
      [
        lines(
          [0.28, 0, -0.28].map((d): Vec[] => [
            [-7.05, 1.15 + d],
            [-6.2, 0.95 + d],
            [-5.9, 0.35 + d],
            [-5.1, 0.35 + d],
            [-4.8, -0.45 + d],
            [-3.95, -0.55 + d],
            [-3.6, -1.25 + d],
            [-2.95, -1.45 + d],
          ]),
          0.055,
          { key: "bolts", stroke: HUE.signal },
        ),
      ],
      zap,
    ),
    drawn("shockLine", c, 6, upTo, shockedAt, [
      [0, HUE.arrest],
      [SHOCK_AT + 0.2, HUE.said],
      [BACK[0] - 0.4, HUE.usual],
    ]),
    word("wildSaid", "wild", [at(1), 2.25], 0.27, "center", HUE.arrest),
    ...part(
      "stillSaid",
      [
        word(
          "said",
          "shock, then still",
          [at(2.72), 2.25],
          0.27,
          "center",
          HUE.said,
        ),
      ],
      comes(step, 1),
    ),
    ...part(
      "backSaid",
      [
        word(
          "said",
          "its own beat",
          [at(4.7), 2.25],
          0.27,
          "center",
          HUE.usual,
        ),
      ],
      comes(step, 2),
    ),
    ...part(
      "flatLine",
      [
        drawn(
          "line",
          { ...c, y: -0.55 },
          6,
          6,
          (t) => 0.018 * libm.sin(t * 2.1),
          [[0, HUE.said]],
        ),
        ...small(
          "said",
          [
            "A flat line: no signal to stop, so a shock can't help. Go on pushing.",
            "Someone there doesn't have to know which it is. The AED does.",
          ],
          [c.x0, -1.0],
        ),
        ...small(
          "share",
          [
            `Where someone saw the collapse, ${SHOCKABLE.public} of 100 first signals could be shocked`,
            `in public places, and ${SHOCKABLE.home} of 100 at home (Weisfeldt 2011, North America).`,
          ],
          [c.x0, -1.95],
        ),
      ],
      flat,
    ),
    ...titles("What a shock does", SHOCK_SAID[saidAt(step)]!),
    callFirst(),
  ];
}

// ----- "time" ---------------------------------------------------------------------------------------------------------------

const YEARS: Chart = { x0: -6.45, x1: 1.75, y: -1.75, tall: 4.2 };
const MINUTES = 12;
const TIME_SAID = [
  "Without any help, the chance of living falls by about 5 or 6 in 100 with every minute.",
  "CPR slows the fall, and a shock and then full care stop it. Each one counts, and sooner is better.",
  "Where shocks came fast, many more lived: in casinos, guards had learned to use an AED.",
] as const;
function time({ step }: ArrestBuild): Element[] {
  const c = YEARS;
  const at = (m: number, n: number): Vec => [
    lerp(c.x0, c.x1, m / MINUTES),
    c.y + (n / 100) * c.tall,
  ];
  const run = (help: typeof NONE | typeof HELP): Vec[] =>
    Array.from({ length: MINUTES * 4 + 1 }, (_, i) =>
      at(i / 4, alive(i / 4, help)),
    );
  const ends = [alive(MINUTES, NONE), alive(MINUTES, HELP)] as const;
  const come = (key: string, m: number, says: string, y: number): Element[] => [
    lines([[at(m, 0), [at(m, 0)[0], y - 0.17]]], 0.02, {
      key: `${key}Lead`,
      stroke: "#64727e",
    }),
    word(
      key,
      says,
      [at(m, 0)[0], y],
      0.25,
      m > 9 ? "center" : "left",
      HUE.usual,
    ),
  ];
  const second = comes(step, 1);
  return [
    group({ key: "falls" }, [
      facets([[at(0, 0), ...run(NONE), at(MINUTES, 0)]], "#e7b8bf", {
        key: "body",
      }),
      lines([run(NONE)], 0.07, { key: "line", stroke: HUE.arrest }),
      word(
        "said",
        "no help",
        [at(7.1, 0)[0], at(0, alive(7.1, NONE))[1] - 0.62],
        0.27,
        "center",
        INK,
      ),
      word(
        "end",
        `${Math.round(ends[0])} of 100`,
        [c.x1 + 0.14, at(0, ends[0])[1] + 0.1],
        0.27,
        "left",
        HUE.arrest,
      ),
    ]),
    group({ key: "scale" }, [
      lines(
        [
          [at(0, 100), at(0, 0), at(MINUTES, 0)],
          ...[0, 50, 100].map((n): Vec[] => [
            at(0, n),
            [c.x0 - 0.09, at(0, n)[1]],
          ]),
          ...[0, 2, 4, 6, 8, 10, 12].map((m): Vec[] => [
            at(m, 0),
            [at(m, 0)[0], c.y - 0.09],
          ]),
        ],
        0.025,
        { key: "axes" },
      ),
      ...[0, 50, 100].map((n) =>
        word(`n${n}`, `${n}`, [c.x0 - 0.18, at(0, n)[1]], 0.25, "right"),
      ),
      ...[0, 2, 4, 6, 8, 10, 12].map((m) =>
        word(`m${m}`, `${m}`, [at(m, 0)[0], c.y - 0.3], 0.25),
      ),
      word("minutes", "minutes since the collapse", at(6, -15.5), 0.25),
      word(
        "living",
        "of 100 people, how many live",
        at(0.15, 97),
        0.25,
        "left",
      ),
    ]),
    ...part(
      "helped",
      [
        lines([run(HELP)], 0.07, { key: "line", stroke: HUE.usual }),
        ...come("cpr", HELP.cpr, `CPR at ${HELP.cpr}`, 1.86),
        ...come("aShock", HELP.shock, `a shock at ${HELP.shock}`, 1.44),
        ...come("care", HELP.care, `full care at ${HELP.care}`, 1.02),
        word(
          "end",
          `${Math.round(ends[1])} of 100`,
          [c.x1 + 0.14, at(0, ends[1])[1]],
          0.27,
          "left",
          HUE.usual,
        ),
      ],
      second,
    ),
    ...part(
      "casinos",
      [
        word(
          "name",
          "A shock in casinos, of 100 people",
          [3.65, 2.36],
          0.25,
          "left",
        ),
        ...SOON.flatMap((s, i) => {
          const y = 1.35 - i * 1.45;
          return [
            word(`${s.key}Name`, s.name, [3.65, y + 0.52], 0.25, "left"),
            bar(
              s.key,
              [3.65, y - 0.24, 3.65 + s.n * 0.036, y + 0.28],
              i === 0 ? HUE.usual : HUE.without,
            ),
            word(
              `${s.key}N`,
              `${s.n} lived`,
              [3.65 + s.n * 0.036 + 0.12, y],
              0.27,
              "left",
            ),
          ];
        }),
        ...small(
          "whom",
          [
            "90 people whose collapse was",
            "seen, the signal wild",
            "(Valenzuela 2000)",
          ],
          [3.65, -0.98],
        ),
      ],
      comes(step, 2),
    ),
    ...small(
      "note",
      [
        "A model from 1,667 people in one US county whose chances were better than most (Larsen 1993). It is no one's own chance.",
      ],
      [-7.45, -2.9],
    ),
    ...titles("Every minute counts", TIME_SAID[saidAt(step)]!),
    callFirst(),
  ];
}

// ----- "who" -------------------------------------------------------------------------------------------------------------------

const PER = 0.2;
const WHO_SAID = [
  "More people live where someone there starts CPR. Out of 100 people, how many lived:",
  "It can happen to anyone, and more often with age. About half never knew they had a heart problem.",
] as const;
function who({ step }: ArrestBuild): Element[] {
  const x = -4.55;
  const first = 1 - ramp(step, 0.05, 0.42);
  const second = ramp(step, 0.45, 0.9);
  return [
    ...part(
      "countries",
      [
        ...COUNTRIES.flatMap((c, i) => {
          const y = 2.05 - i * 1.42;
          return [
            word(`${c.key}Name`, c.name, [x - 0.2, y + 0.02], 0.29, "right"),
            word(
              `${c.key}Years`,
              c.years,
              [x, y - 0.95],
              0.25,
              "left",
              HUE.said,
            ),
            group({ key: c.key }, [
              bar("bar", [x, y - 0.12, x + c.with * PER, y + 0.24], HUE.usual),
              bar(
                "less",
                [x, y - 0.66, x + c.without * PER, y - 0.3],
                HUE.without,
              ),
              word(
                "with",
                `${c.with.toFixed(1)} with CPR from someone there`,
                [x + c.with * PER + 0.14, y + 0.06],
                0.27,
                "left",
                HUE.usual,
              ),
              word(
                "without",
                `${c.without.toFixed(1)} without`,
                [x + c.without * PER + 0.14, y - 0.48],
                0.27,
                "left",
              ),
            ]),
          ];
        }),
        ...small(
          "note",
          [
            "Hasselqvist-Ax 2015, Wissenberg 2013, McNally 2011. Each counted in its own way, so compare within a country, not",
            "between them. Some of the difference may not come from the CPR.",
          ],
          [-7.45, -2.5],
        ),
      ],
      first,
    ),
    ...part(
      "causes",
      [
        group({ key: "hundred" }, [
          dots(
            Array.from(
              { length: US.men },
              (_, i) =>
                [
                  -7.2 + (i % 10) * 0.36,
                  1.95 - Math.floor(i / 10) * 0.36,
                  0.135,
                ] as const,
            ),
            "#2f73c4",
            { key: "body" },
          ),
          dots(
            Array.from({ length: 100 - US.men }, (_, j) => {
              const i = j + US.men;
              return [
                -7.2 + (i % 10) * 0.36,
                1.95 - Math.floor(i / 10) * 0.36,
                0.135,
              ] as const;
            }),
            "#c98a2b",
            { key: "women", ...BEHIND },
          ),
        ]),
        word(
          "menSaid",
          `${US.men} men`,
          [-3.35, 1.95],
          0.29,
          "left",
          "#2f73c4",
        ),
        word(
          "womenSaid",
          `${100 - US.men} women`,
          [-3.35, 1.5],
          0.29,
          "left",
          "#a8701c",
        ),
        ...small(
          "whom",
          [
            `Mean age ${US.age}. Of 31,689`,
            "in the United States",
            "(McNally 2011).",
            "About 10 in 100 live",
            "through one outside a",
            "hospital (American",
            "Heart Association).",
          ],
          [-3.35, 1.0],
        ),
        ...[
          [
            "Most often behind it",
            "The heart's arteries clogged, a heart attack",
            "now or in the past, or a weak, scarred or",
            "thickened heart muscle.",
          ],
          [
            "In the young",
            "More often a heart rhythm or a heart muscle",
            "disorder that runs in the family, or a heart",
            "that formed differently before birth.",
          ],
          [
            "Not only the heart",
            "Breathing that stops, as in drowning or choking.",
            "And sometimes no cause is found.",
          ],
        ].flatMap(([name, ...rest], i) => [
          word(`why${i}`, name!, [0.65, 2.0 - i * 1.68], 0.29, "left"),
          ...small(`because${i}`, rest, [0.65, 1.56 - i * 1.68]),
        ]),
      ],
      second,
    ),
    ...titles("Who it happens to, and who lives", WHO_SAID[saidAt(step)]!),
    callFirst(),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<ArrestView, (b: ArrestBuild) => readonly Element[]>
> = { act, stops, attack, pushes: compressions, shock, time, who };
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<ArrestView, readonly string[]>> = {
  act: CARDS.map((c) => c.key),
  stops: ["usual", "arrest"],
  attack: ["blockedHeart", "arrested"],
  pushes: ["trunk"],
  shock: ["shockedHeart"],
  time: ["falls"],
  who: ["countries", "causes"],
};
const INKED = ["body", "bar", "paper"] as const;
export const drawCardiacArrest = (b: ArrestBuild): Element[] => [
  group(
    { key: "arrestDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const ARREST_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.65, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function arrestAnchors(b: ArrestBuild): Record<string, Vec> {
  const inHeart = (place: Place, p: Vec): Vec => placed(place)([p])[0]!;
  const tip = (place: Place): Vec => inHeart(place, [0.7, -2.6]);
  const t = b.step;
  const all: Readonly<Record<ArrestView, Record<string, Vec>>> = {
    act: Object.fromEntries(
      CARDS.map((c, i): [string, Vec] => {
        const [x0, , x1, y1] = cardAt(i);
        return [c.key, [(x0 + x1) / 2, y1]];
      }),
    ),
    stops: {
      usual: tip(PAIR.usual),
      arrest: tip(PAIR.arrest),
      wildSignal: inHeart(PAIR.arrest, [1.05, -0.95]),
      bloodOut: inHeart(PAIR.usual, [-0.06, 1.6]),
      usualTrace: [TRACE.usual.x0, TRACE.usual.y],
      arrestTrace: [TRACE.arrest.x0, TRACE.arrest.y],
    },
    attack: {
      blockedHeart: tip(ATTACKED),
      blockedArtery: inHeart(ATTACKED, [2.0, -0.3]),
      starved: inHeart(ATTACKED, [1.6, -1.6]),
      awake: [-2.9, 1.4],
      arrested: tip(ARRESTED),
      wildSignal: inHeart(ARRESTED, [1.05, -0.95]),
      collapsed: [5.4, 0.78],
      leadsTo: [-0.4, 1.2],
    },
    pushes: {
      trunk: [-1.4, FLOOR + 0.8],
      breastbone: [-5.2, TOP - 0.28],
      spine: [-6.2, FLOOR + 0.5],
      squeezed: [-3.2, 0],
      pushing: [-4.05, TOP - pressedAt(t) * PUSHING.cm * PER_CM + 0.16],
      drivenOut: [-6.0, 0],
      flow: [FLOW.x0, FLOW.y],
    },
    shock: {
      shockedHeart: tip(SHOCKED),
      wildSignal: inHeart(SHOCKED, [1.05, -0.95]),
      shockPads: [-7.25, 1.15],
      shockLine: [SHOCK_LINE.x0, SHOCK_LINE.y],
      flatLine: [SHOCK_LINE.x0, -0.55],
    },
    time: {
      falls: [YEARS.x0 + 1.4, YEARS.y + 2],
      helped: [YEARS.x1, YEARS.y + (alive(12, HELP) / 100) * YEARS.tall],
      casinos: [3.65, 1.35],
    },
    who: { countries: [-4.5, 2.1], causes: [0.65, 1.95] },
  };
  const here = drawnKeys(drawCardiacArrest({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([key]) => here.has(key)),
  );
}

const IN = (view: ArrestView): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  check: `${IN("act")}, the default`,
  callNow: `${IN("act")}, the default`,
  compressions: `${IN("act")}, the default`,
  aed: `${IN("act")}, the default`,
  usual: IN("stops"),
  arrest: IN("stops"),
  wildSignal: `${IN("stops")} from step ${STOPS_AT}, with "attack" from step 1 and with "shock" at step 0`,
  bloodOut: `${IN("stops")} just after a beat`,
  usualTrace: IN("stops"),
  arrestTrace: IN("stops"),
  blockedHeart: IN("attack"),
  blockedArtery: IN("attack"),
  starved: IN("attack"),
  awake: IN("attack"),
  arrested: `${IN("attack")} from step 1`,
  collapsed: `${IN("attack")} from step 1`,
  leadsTo: `${IN("attack")} at step 2`,
  trunk: IN("pushes"),
  breastbone: IN("pushes"),
  spine: IN("pushes"),
  squeezed: IN("pushes"),
  pushing: IN("pushes"),
  drivenOut: `${IN("pushes")} at step 1`,
  flow: IN("pushes"),
  shockedHeart: IN("shock"),
  shockPads: IN("shock"),
  shockLine: IN("shock"),
  flatLine: `${IN("shock")} at step 3`,
  falls: IN("time"),
  helped: `${IN("time")} from step 1`,
  casinos: `${IN("time")} at step 2`,
  countries: `${IN("who")} at step 0`,
  causes: `${IN("who")} at step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "act" what to do, in order; "stops" a usual beat beside a heart that stops pumping; "attack" how a heart attack differs; "pushes" what pushing on the chest does; "shock" what a shock does and can't do; "time" how each minute counts; "who" who lives with help and without, and who it happens to. */
  shows: z.enum(ARREST_VIEWS).default("act"),
  /** "act": 0 check, 1 call, 2 push, 3 shock. "stops": the clock, 0 to 6, a count being about a second, the signal wild from 2.1; animate it evenly. "attack": 0 the heart attack, 1 the cardiac arrest, 2 how they are linked. "pushes": 0 at rest, 1 pressed, 2 let up, 3 a pause. "shock": 0 wild, 1 the shock, 2 its own beat, 3 a flat line. "time": 0 no help, 1 with help, 2 shocks in casinos. "who": 0 by country, 1 who and why. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ArrestBuild {
  const last = LAST[p.shows];
  const step = p.step ?? last;
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const CardiacArrest = component({
  describe:
    "Cardiac arrest: what to do, in order, and what it is, how a heart attack differs, what CPR and a shock do, how each minute counts, and who lives.",
  props,
  presets: "asset",
  render: (p: Props) => drawCardiacArrest(buildOf(p)),
  anchors: (p: Props) => arrestAnchors(buildOf(p)),
  bounds: () => ARREST_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawCardiacArrest(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
