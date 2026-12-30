/**
 * What atrial fibrillation is (notebooks/assets.md, "What atrial
 * fibrillation is"): the usual beat beside it, what the node between the
 * chambers lets through, the two traces, what is lost, where a clot can
 * form, how it starts, what it changes, that it can come and go or stay,
 * who has it, and what treatment aims at.
 *
 * `SIGNALS` is the one list: `letThrough` makes the beats from it by the
 * rule the node works by, and the hearts, the traces and the gaps all read
 * those beats. The usual beat has a list of its own.
 */

import { lined } from "./cell-draw.ts";
import {
  TAU,
  dots,
  facets,
  hoops,
  rings,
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
  BETWEEN,
  CROSSING,
  DOWN,
  START,
  heart,
  leftUpperAt,
  outerAt,
  placed,
  rightUpperAt,
} from "./pacemaker.ts";
import type { Place, Pose } from "./pacemaker.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const AFIB_VIEWS = [
  "both",
  "node",
  "trace",
  "filling",
  "pouch",
  "starts",
  "changes",
  "stays",
  "who",
  "treatment",
] as const;
export type AfibView = (typeof AFIB_VIEWS)[number];
/** The views that `beats` moves; `step` moves the others. */
export const CLOCKED: readonly AfibView[] = ["both", "node"];
/** How far the clock runs, in the usual time between beats. */
export const LAST_BEAT = 6;
export const LAST: Readonly<Record<AfibView, number>> = {
  both: 0,
  node: 0,
  trace: 2,
  filling: 2,
  pouch: 2,
  starts: 2,
  changes: 3,
  stays: 3,
  who: 2,
  treatment: 2,
};
export interface AfibBuild {
  readonly shows: AfibView;
  readonly beats: number;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- When ----------------------------------------------------------------------------

/** When the wandering signals reach the node between the chambers, in hundredths of the usual time between beats. An example, about 390 a minute. */
const REACH = [
  -55, -38, -27, -16, 2, 21, 40, 53, 73, 85, 102, 121, 137, 150, 162, 177, 189,
  208, 221, 233, 246, 259, 275, 294, 313, 330, 343, 358, 371, 390, 404, 419,
  436, 453, 470, 490, 508, 519, 538, 551, 568, 583, 597,
] as const;
export interface Rule {
  /** How long the node recovers after a signal it lets through. */
  readonly rest: number;
  /** A signal this near the end of that is stopped but still goes a little way in, and puts the end off. */
  readonly near: number;
  readonly later: number;
}
export const RULE: Rule = { rest: 42, near: 12, later: 13 };
/** The same node, slowed. */
export const SLOWED: Rule = { rest: 66, near: 12, later: 13 };
export interface Pass {
  readonly at: number;
  /** When the node is ready again. */
  readonly ready: number;
}
/** Which signals the node lets through, and how long it recovers after each. */
export function letThrough(all: readonly number[], rule: Rule): Pass[] {
  const out: { at: number; ready: number }[] = [];
  for (const at of all) {
    const last = out.at(-1);
    if (last === undefined || at >= last.ready) {
      out.push({ at, ready: at + rule.rest });
    } else if (last.ready - at < rule.near) {
      last.ready += rule.later;
    }
  }
  return out.map((p) => ({ at: p.at / 100, ready: p.ready / 100 }));
}
/** From the node to the lower chambers. */
const BELOW = 0.16;
const TO_NODE = CROSSING - BELOW;
const beatsAfter = (passes: readonly Pass[]): number[] =>
  passes.filter((p) => p.at >= 0).map((p) => p.at + BELOW);
export const PASSES = letThrough(REACH, RULE);
export const SIGNALS: readonly number[] = REACH.map((s) => s / 100);
/** When the lower chambers beat, in AFib and usually. */
export const UNEVEN: readonly number[] = beatsAfter(PASSES);
export const SLOWER: readonly number[] = beatsAfter(letThrough(REACH, SLOWED));
export const EVEN: readonly number[] = [0.4, 1.4, 2.4, 3.4, 4.4, 5.4];
const STARTS: readonly number[] = [...EVEN, 6.4].map((b) => b - CROSSING);

const swell = (
  t: number,
  [a, b]: readonly [number, number],
  [c, d]: readonly [number, number],
): number => eased(t, a, b) - eased(t, c, d);
const squeeze = (beats: readonly number[], t: number): number =>
  Math.max(0, ...beats.map((b) => swell(t - b, [0.02, 0.15], [0.24, 0.42])));
/** How the heart is: in AFib the upper chambers only quiver. */
export const poseAt = (afib: boolean, t: number): Pose =>
  afib
    ? {
        s: squeeze(UNEVEN, t),
        u: 0.16 + 0.1 * libm.sin(t * 41) + 0.06 * libm.sin(t * 67 + 1),
      }
    : {
        s: squeeze(EVEN, t),
        u: Math.max(
          0,
          ...STARTS.map((s) => swell(t - s, [0.03, 0.14], [0.22, 0.36])),
        ),
      };

/** A trace's height, from about 0 to 1. */
export function heightAt(afib: boolean, beats: readonly number[], t: number) {
  const bump = (d: number, w: number): number =>
    d <= 0 || d >= w ? 0 : eased(Math.min(d, w - d), 0, w / 2);
  const each = beats.map((b) => {
    const d = t - b;
    return (
      bump(d + 0.045, 0.09) -
      0.16 * bump(d - 0.04, 0.07) +
      0.2 * bump(d - 0.15, 0.2) +
      (afib ? 0 : 0.17 * bump(d + 0.25, 0.14))
    );
  });
  const shiver = afib
    ? 0.03 * libm.sin(t * 40) + 0.022 * libm.sin(t * 57 + 2)
    : 0;
  return each.reduce((a, b) => a + b, shiver);
}

// ----- What was measured ------------------------------------------------------------------

/** Signals a minute at one place in the upper chambers, in 25 people, worked out from 174 and 136 thousandths of a second between them (Konings and others 1994). */
export const A_MINUTE = [345, 440] as const;
/** Of 100 parts of blood that fill the left lower chamber, those the upper one pushes in, in two healthy people (Kuo and others 1987). */
export const PUSHED = { twenty: 12, eighty: 46 } as const;
/** Liters a minute in 16 people, at one rate, spaced evenly and unevenly (Clark and others 1997). */
export const PUMPED = { even: 5.2, uneven: 4.4 } as const;
/** How fast blood leaves the pouch, in centimeters a second, in 721 people with AFib (Goldman and others 1999). */
export const POUCH_SPEED = { usual: 61, afib: 33 } as const;
/** Of 100 clots in the left upper chamber, those in its pouch (Blackshear and Odell 1996). */
export const IN_POUCH = 91;
/** Where 69 early signals came from, in 45 people (Haïssaguerre and others 1998). */
export const SPOTS = {
  leftUpper: 31,
  rightUpper: 17,
  leftLower: 11,
  rightLower: 6,
  rightChamber: 3,
  leftChamber: 1,
} as const;
/** Thousandths of a second the muscle rests before it can pass on another signal, in goats (Wijffels and others 1995). */
export const GOAT_REST = { before: 146, after: 95 } as const;
/** Thousandths of a second one signal lasts in the muscle, in 9 people without AFib and 7 after it (Franz and others 1997). */
export const LASTS = { without: 325, after: 245 } as const;
/** Of 100 people whose AFib came and went, those in whom it had come to stay, by years (Padfield and others 2017). */
export const STAYED = [
  { years: 1, of100: 9 },
  { years: 5, of100: 24 },
  { years: 10, of100: 36 },
] as const;
/** Of 100 people of each age in Denmark in 2018: all, men and women (Hegelund and others 2022). */
export const BY_AGE = [
  { age: "50 to 54", all: 1.1, men: 1.5, women: 0.6 },
  { age: "60 to 64", all: 3.0, men: 4.2, women: 1.8 },
  { age: "70 to 74", all: 7.7, men: 10.1, women: 5.4 },
  { age: "80 to 84", all: 15.1, men: 18.1, women: 12.7 },
  { age: "90 to 94", all: 22.5, men: 25.8, women: 21.1 },
] as const;
/** Of 100 people when their AFib was first found: 193, 122 and 161 of 476 (Siontis and others 2016). */
export const FELT = { heart: 40, other: 26, nothing: 34 } as const;
// ----- Colors and words -----------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  usual: "#1c8f86",
  afib: "#cf3f72",
  signal: "#f0ad1f",
  route: "#a9772a",
  rest: "#7b828c",
  muscle: "#d58f8c",
  muscleRim: "#9a5552",
  chamber: "#f8e6e2",
  blood: "#a8323a",
  pale: "#c9c4bb",
  clot: "#6b35a3",
  clotRim: "#e3d3f3",
  scar: "#f1ead6",
  scarRim: "#a3946a",
  men: "#2f73c4",
  women: "#8a7a12",
} as const;
const BEHIND = { container: false } as const;

const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.29, "left"),
];
type Side = "left" | "center" | "right";
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** The other way: gone before what comes at this step begins to show. */
const leaves = (step: number, n: number): number =>
  clamp(1 - (step - n + 1) * 5);
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
const says = (step: number, all: readonly string[], title: string): Element[] =>
  titles(title, all[Math.min(all.length - 1, Math.round(step))]!);
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const paper = ([x0, y0, x1, y1]: Box): Element[] => [
  path(shut(box(x0, y0, x1, y1)), {
    key: "paper",
    fill: HUE.card,
    stroke: null,
    ...BEHIND,
  }),
  path(shut(box(x0, y0, x1, y1)), {
    key: "paperRim",
    fill: null,
    stroke: HUE.cardRim,
    width: 0.03,
  }),
];
const block = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(shut(box(x0, y0, x1, y1)), { key, fill, stroke: null, ...extra });
/** A line with a head. */
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.06,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.08 + width * 1.4;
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
const rows = (n: number, wide: number, [x, y]: Vec, apart: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + (i % wide) * apart,
    y - Math.floor(i / wide) * apart,
  ]);
const beads = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, r] as const),
          fill,
          { key, ...BEHIND },
        ),
      ];
const hollow = (
  key: string,
  at: readonly Vec[],
  r: number,
  stroke: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        hoops(
          at.map(([x, y]) => [x, y, r * 0.86] as const),
          stroke,
          r * 0.28,
          { key },
        ),
      ];

// ----- The hearts --------------------------------------------------------------------------------

/** On to the left upper chamber. */
const ONWARD: readonly Vec[] = through([
  START,
  [-1.3, 1.5],
  [-0.5, 1.02],
  [0.2, 0.86],
  [0.9, 1.15],
  [1.6, 0.85],
]);
/** Ways the wandering signals take to the node. */
const WAYS: readonly (readonly Vec[])[] = (
  [
    [
      [-1.15, 1.5],
      [-1.72, 1.15],
      [-1.5, 0.55],
      [-0.8, 0.5],
    ],
    [
      [1.8, 0.5],
      [1.4, 1.12],
      [0.8, 1.02],
      [0.5, 0.5],
    ],
    [
      [-1.9, 0.4],
      [-1.35, 0.8],
      [-0.8, 1.15],
      [-0.56, 0.6],
    ],
    [
      [1.05, 1.32],
      [1.6, 0.9],
      [1.1, 0.4],
      [0.5, 0.35],
    ],
    [
      [-0.75, 1.35],
      [-1.2, 1.0],
      [-1.0, 0.42],
      [-0.5, 0.32],
    ],
    [
      [1.7, 1.1],
      [1.0, 0.68],
      [0.5, 0.92],
      [0.4, 0.42],
    ],
  ] satisfies Vec[][]
).map((l) => through([...l, BETWEEN]));
/** Signals that only go round. */
const ROUNDS: readonly {
  readonly at: Vec;
  readonly wide: number;
  readonly tall: number;
  readonly a: number;
  readonly each: number;
}[] = [
  { at: [-1.3, 0.92], wide: 0.5, tall: 0.42, a: 0.4, each: 0.86 },
  { at: [1.15, 0.8], wide: 0.48, tall: 0.36, a: 3.3, each: -0.74 },
];
const AWAY = 0.44;
/** An upper chamber's point, as the chamber is now. */
const upperPoint = (p: Vec, pose: Pose): Vec =>
  p[0] < -0.06 ? rightUpperAt(p, pose) : leftUpperAt(p, pose);

/** The signals over a heart, and the two nodes. */
function signals(place: Place, pose: Pose, afib: boolean, t: number) {
  const on = placed(place);
  const k = place.size;
  const over = (l: readonly Vec[]): Vec[] =>
    on(l.map((p) => upperPoint(p, pose)));
  const across = [over(ACROSS), over(ONWARD)];
  const down = DOWN.map((l) => on(l.map((p) => outerAt(p, pose))));
  const [start, node] = [across[0]![0]!, across[0]!.at(-1)!];
  const pass = afib
    ? PASSES.findLast((p) => p.at <= t)
    : { at: (STARTS.findLast((s) => s <= t) ?? -9) + TO_NODE, ready: -9 };
  const since = pass === undefined ? 9 : t - pass.at;
  const fall = clamp((since - 0.04) / 0.15);
  const left = 1 - eased(since, 0.24, 0.42);
  const began = afib ? undefined : STARTS.findLast((s) => s <= t);
  const crossed = began === undefined ? 9 : t - began;
  const fading = 1 - eased(crossed, 0.3, 0.46);
  const comets = afib
    ? [
        ...SIGNALS.flatMap((s, i): Vec[][] => {
          const u = 1 - (s - t) / AWAY;
          return u <= 0.02 || u > 1.18
            ? []
            : [
                stretch(
                  over(WAYS[i % WAYS.length]!),
                  clamp(u - 0.26),
                  clamp(u),
                ),
              ];
        }).filter((l) => l.length > 1),
        ...ROUNDS.map((r) =>
          over(
            Array.from({ length: 9 }, (_, i): Vec => {
              const a = r.a + (t / r.each + (i - 8) * 0.028) * TAU;
              return [
                r.at[0] + r.wide * libm.cos(a),
                r.at[1] + r.tall * libm.sin(a),
              ];
            }),
          ),
        ),
      ]
    : [];
  const resting = afib && pass !== undefined && t < pass.ready;
  return [
    group({ key: "route" }, [
      strokes([across[0]!, ...down], HUE.route, 0.045 * k, { key: "line" }),
    ]),
    ...lit("signal", afib ? 1 : fading, [
      ...(afib
        ? [
            strokes(comets, HUE.signal, 0.12 * k, { key: "wandering" }),
            dots(
              comets.map((l) => [...l.at(-1)!, 0.1 * k] as const),
              HUE.signal,
              { key: "heads", ...BEHIND },
            ),
          ]
        : crossed < 9
          ? [
              strokes(
                [
                  stretch(across[0]!, 0, Math.max(0.03, clamp(crossed / 0.1))),
                  stretch(across[1]!, 0, Math.max(0.03, clamp(crossed / 0.15))),
                ],
                HUE.signal,
                0.12 * k,
                { key: "crossing" },
              ),
            ]
          : []),
    ]),
    ...lit("falling", fall <= 0 ? 0 : left, [
      strokes(
        down.map((l) => stretch(l, 0, Math.max(0.02, fall))),
        HUE.signal,
        0.12 * k,
        { key: "down" },
      ),
    ]),
    group({ key: "avNode" }, [
      dots(
        [[...node, 0.14 * k]],
        since < 0.14 ? HUE.signal : resting ? HUE.rest : HUE.route,
        { key: "body", ...BEHIND },
      ),
      hoops([[...node, 0.14 * k]], HUE.route, 0.045 * k, { key: "edge" }),
    ]),
    group({ key: "sinusNode" }, [
      dots(
        [[...start, 0.15 * k]],
        !afib && crossed < 0.2 ? HUE.signal : HUE.route,
        { key: "body", ...BEHIND },
      ),
      hoops([[...start, 0.15 * k]], HUE.route, 0.045 * k, { key: "edge" }),
    ]),
  ];
}
export const beating = (
  place: Place,
  afib: boolean,
  t: number,
  top = 1.72,
): Element[] => {
  const pose = poseAt(afib, t);
  return [...heart(place, pose, top), ...signals(place, pose, afib, t)];
};
/** Words at the end of a line from what they name. */
const pointed = (
  key: string,
  from: Vec,
  to: Vec,
  rowsOf: readonly string[],
  at: Vec,
  align: Side = "left",
): Element =>
  group({ key }, [
    strokes([[from, to]], "#ffffff", 0.08, { key: "halo", opacity: 0.55 }),
    strokes([[from, to]], HUE.said, 0.035, { key: "lead" }),
    ...small("row", rowsOf, at, align),
  ]);

// ----- The traces -----------------------------------------------------------------------------------

interface Chart {
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
  readonly tall: number;
}
const along = (c: Chart, t: number): number => lerp(c.x0, c.x1, t / LAST_BEAT);
function drawTrace(
  key: string,
  c: Chart,
  afib: boolean,
  beats: readonly number[],
  t: number,
  width = 0.055,
  color: string = afib ? HUE.afib : HUE.usual,
): Element {
  const n = Math.max(1, Math.round(t / 0.0125));
  const line = Array.from({ length: n + 1 }, (_, i): Vec => {
    const at = (t * i) / n;
    return [along(c, at), c.y + c.tall * heightAt(afib, beats, at)];
  });
  return group({ key }, [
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
    path(P.polyline(line), {
      key: "line",
      fill: null,
      stroke: color,
      width,
      cap: "round",
      join: "round",
    }),
    ...(t < LAST_BEAT
      ? [dots([[...line.at(-1)!, 0.09]], color, { key: "now", ...BEHIND })]
      : []),
  ]);
}
const soFar = (all: readonly number[], t: number): number =>
  all.filter((b) => b >= 0 && b <= t).length;

// ----- "both" ----------------------------------------------------------------------------------------

const PAIR = {
  usual: { at: [-5.55, 1.05], size: 0.8 },
  afib: { at: [2.05, 1.05], size: 0.8 },
} as const satisfies Record<string, Place>;
const PAIR_TRACE = {
  usual: { x0: -7.35, x1: -0.45, y: -2.55, tall: 1.05 },
  afib: { x0: 0.25, x1: 7.15, y: -2.55, tall: 1.05 },
} as const satisfies Record<string, Chart>;
const plural = (n: number): string => `${n} ${n === 1 ? "beat" : "beats"}`;

function both({ beats: t }: AfibBuild): Element[] {
  const [a, b] = [soFar(EVEN, t), soFar(UNEVEN, t)];
  return [
    group({ key: "usual" }, beating(PAIR.usual, false, t)),
    group({ key: "afib" }, beating(PAIR.afib, true, t)),
    ...small(
      "usualName",
      ["The usual beat"],
      [-3.35, 2.45],
      "left",
      0.32,
      HUE.usual,
    ),
    ...small(
      "usualSaid",
      [
        "One signal starts at",
        "the sinus node, crosses",
        "the upper chambers,",
        "then goes down.",
        "They squeeze, and then",
        "the lower ones do.",
      ],
      [-3.35, 1.92],
    ),
    ...small("afibName", ["AFib"], [4.25, 2.45], "left", 0.32, HUE.afib),
    ...small(
      "afibSaid",
      [
        "Many signals wander in",
        "the upper chambers, and",
        "those only quiver.",
        "The AV node lets some",
        "of the signals through,",
        "at uneven times.",
      ],
      [4.25, 1.92],
    ),
    ...(["usual", "afib"] as const).flatMap((k) => {
      const at = placed(PAIR[k]);
      const pose = poseAt(k === "afib", t);
      const [sinus, av] = at([
        rightUpperAt(START, pose),
        rightUpperAt(BETWEEN, pose),
      ]);
      const [x] = PAIR[k].at;
      return [
        ...small(`${k}Sinus`, ["sinus node"], [x - 1.8, 2.68]),
        lines(
          [
            [
              [sinus![0], sinus![1] + 0.16],
              [sinus![0], 2.6],
            ],
          ],
          0.03,
          {
            key: `${k}SinusLead`,
            stroke: HUE.said,
          },
        ),
        ...small(`${k}Av`, ["AV node"], [x + 0.36, 0.42], "left", 0.25, INK),
        lines(
          [
            [
              [av![0] + 0.13, av![1] - 0.09],
              [x + 0.36, 0.62],
            ],
          ],
          0.03,
          {
            key: `${k}AvLead`,
            stroke: INK,
          },
        ),
      ];
    }),
    drawTrace("usualTrace", PAIR_TRACE.usual, false, EVEN, t),
    drawTrace("afibTrace", PAIR_TRACE.afib, true, UNEVEN, t),
    ...(a < 1
      ? []
      : small(
          "usualCount",
          [`${plural(a)}${a > 2 ? ", evenly spaced" : ""}`],
          [PAIR_TRACE.usual.x0, -3.12],
          "left",
          0.27,
          HUE.usual,
        )),
    ...(b < 1
      ? []
      : small(
          "afibCount",
          [`${plural(b)}${b > 2 ? ", unevenly spaced" : ""}`],
          [PAIR_TRACE.afib.x0, -3.12],
          "left",
          0.27,
          HUE.afib,
        )),
    ...titles(
      "Atrial fibrillation: the upper chambers quiver, and the beat is uneven",
      "Atrial fibrillation is AFib for short. The lines are drawn for this, not recorded from anyone.",
    ),
  ];
}

// ----- "node" ----------------------------------------------------------------------------------------

const NEAR: Place = { at: [-4.95, -0.1], size: 1.06 };
const NODE_CHART: Chart = { x0: -1.25, x1: 7.3, y: -0.95, tall: 1.1 };
const TICK = { y1: 2.2, y0: 1.32, rest: 0.98 } as const;

function node({ beats: t }: AfibBuild): Element[] {
  const c = NODE_CHART;
  const here = SIGNALS.filter((s) => s >= 0 && s <= t);
  const passes = PASSES.filter((p) => p.at >= 0 && p.at <= t);
  const passed = new Set(passes.map((p) => p.at));
  const pose = poseAt(true, t);
  const at = placed(NEAR)([upperPoint(BETWEEN, pose)])[0]!;
  const rest = PASSES.filter((p) => p.at <= t && p.ready > 0).map((p): Vec[] =>
    box(
      along(c, Math.max(0, p.at)),
      TICK.rest,
      along(c, Math.min(t, p.ready, LAST_BEAT)),
      TICK.y0,
    ),
  );
  return [
    group({ key: "heart" }, beating(NEAR, true, t, 1.9)),
    pointed(
      "nodeSaid",
      [at[0], at[1] + 0.18],
      [at[0], 2.3],
      ["the AV node"],
      [at[0], 2.42],
      "center",
    ),
    ...(rest.length === 0
      ? []
      : [
          group({ key: "notReady" }, [
            facets(rest, HUE.rest, { key: "body", ...BEHIND }),
          ]),
        ]),
    ...(here.length === 0
      ? []
      : [
          group({ key: "arrivals" }, [
            lines(
              here
                .filter((s) => !passed.has(s))
                .map((s): Vec[] => [
                  [along(c, s), TICK.y1],
                  [along(c, s), TICK.y0 + 0.05],
                ]),
              0.045,
              { key: "stopped", stroke: HUE.signal },
            ),
          ]),
        ]),
    ...(passes.length === 0
      ? []
      : [
          group({ key: "passed" }, [
            lines(
              passes.map(({ at: s }): Vec[] => {
                const u = clamp((t - s) / BELOW);
                const [x, to] = [along(c, s), along(c, s + BELOW)];
                const foot = TICK.rest - 0.02;
                return [
                  [x, TICK.y1],
                  [x, foot],
                  [lerp(x, to, u), lerp(foot, c.y + c.tall + 0.06, u)],
                ];
              }),
              0.075,
              { key: "body", stroke: HUE.signal },
            ),
          ]),
        ]),
    drawTrace("afibTrace", c, true, UNEVEN, t),
    ...small("arrive", ["signals reaching the AV node"], [c.x0, 2.42]),
    ...small("beatSaid", ["beats of the lower chambers"], [c.x0, -1.45]),
    ...small(
      "count",
      [
        `so far: ${here.length} ${here.length === 1 ? "signal" : "signals"}, ${passes.length} let through`,
      ],
      [c.x1, 2.42],
      "right",
    ),
    group({ key: "restKey" }, [
      block("swatch", [c.x0, -2.12, c.x0 + 0.42, -1.88], HUE.rest, BEHIND),
      ...small(
        "restSaid",
        [
          "The node has let one through and is recovering. It stops what",
          "comes now, and a late one can make it take longer.",
        ],
        [c.x0 + 0.6, -2.08],
      ),
    ]),
    ...small(
      "rate",
      [
        `About ${A_MINUTE[0]} to ${A_MINUTE[1]} a minute pass one place. That is worked out from`,
        "times measured in 25 people. The times drawn are an example.",
      ],
      [c.x0, -2.98],
    ),
    ...titles(
      "Why the beat is uneven: the AV node lets only some signals through",
      "Between the upper and lower chambers it must recover after each signal it passes on.",
    ),
  ];
}

// ----- "trace" ----------------------------------------------------------------------------------------

const STRIPS = {
  usual: { x0: -7.3, x1: 7.3, y: 1.42, tall: 1.05 },
  afib: { x0: -7.3, x1: 7.3, y: -1.9, tall: 1.05 },
} as const satisfies Record<string, Chart>;
/** The time between beats, a bar for each. */
function gaps(
  key: string,
  c: Chart,
  beats: readonly number[],
  y: number,
  fill: string,
): Element {
  const pairs = beats
    .slice(1)
    .map((b, i) => [along(c, beats[i]!), along(c, b)] as const);
  return group({ key }, [
    facets(
      pairs.map(([a, b]) => box(a + 0.05, y - 0.09, b - 0.05, y + 0.09)),
      fill,
      { key: "body", ...BEHIND },
    ),
  ]);
}
const TRACE_SAID = [
  "The usual beat first: a small wave, then a tall spike, over and over.",
  "Below it, AFib over the same time: no small waves, and the spikes come unevenly.",
  "The bars are the time from one beat to the next: one length in the usual beat, and many in AFib.",
] as const;
function traces({ step: t }: AfibBuild): Element[] {
  const [a, b] = [STRIPS.usual, STRIPS.afib];
  return [
    ...small(
      "usualName",
      ["The usual beat"],
      [a.x0, 2.78],
      "left",
      0.32,
      HUE.usual,
    ),
    drawTrace("usualTrace", a, false, EVEN, LAST_BEAT, 0.065),
    ...(
      [
        ["pWave", EVEN[1]! - 0.18, "P wave: the upper chambers' signal"],
        ["spike", EVEN[4]!, "spike: the lower chambers' signal"],
      ] as const
    ).map(([key, when, said]) => {
      const x = along(a, when);
      return group({ key }, [
        lines(
          [
            [
              [x, a.y - 0.2],
              [x, a.y - 0.46],
            ],
          ],
          0.035,
          {
            key: "lead",
            stroke: HUE.said,
          },
        ),
        ...small("said", [said], [x, a.y - 0.76], "center"),
      ]);
    }),
    ...lit("second", comes(t, 1), [
      ...small("afibName", ["AFib"], [b.x0, -0.58], "left", 0.32, HUE.afib),
      drawTrace("afibTrace", b, true, UNEVEN, LAST_BEAT, 0.065),
      ...small(
        "noWaves",
        ["no P waves: small, uneven ripples instead"],
        [b.x0 + 1.2, -0.56],
      ),
    ]),
    ...lit("spacing", comes(t, 2), [
      gaps("evenGaps", a, EVEN, 0.24, HUE.usual),
      gaps("unevenGaps", b, UNEVEN, -2.42, HUE.afib),
    ]),
    ...small(
      "drawn",
      [
        "Drawn for this, not recorded from anyone. On both, the low bump after a spike is the lower chambers resetting.",
      ],
      [a.x0, -3.12],
    ),
    ...says(t, TRACE_SAID, "The trace: what an ECG of each looks like"),
  ];
}

// ----- "filling" -------------------------------------------------------------------------------------------

const FILLED: Place = { at: [-5.55, -0.55], size: 0.86 };
const PARTS = { apart: 0.235, r: 0.09, y: 1.62, left: -2.85, right: 0.35 };
const FILLING_SAID = [
  "Blood pours down by itself, and then the upper chambers squeeze and push in the rest.",
  "In AFib the upper chambers only quiver, so that push is lost.",
  "And when beats come unevenly, some come before the lower chambers have filled.",
] as const;
function hundredParts(key: string, x: number, pushed: number, t: number) {
  const at = rows(100, 10, [x, PARTS.y], PARTS.apart);
  const push = at.slice(0, pushed);
  return group({ key }, [
    ...beads("poured", at.slice(pushed), PARTS.r, HUE.blood),
    ...lit("push", leaves(t, 1), beads("body", push, PARTS.r, HUE.usual)),
    ...lit("lost", comes(t, 1), hollow("body", push, PARTS.r, HUE.afib)),
  ]);
}
function filling({ step: t }: AfibBuild): Element[] {
  const afib = t > 0.5;
  const pose: Pose = {
    s: 0,
    u: lerp(1, 0.16, eased(t, 0.1, 0.6)),
  };
  const on = placed(FILLED);
  const flow = (key: string, x: number): Element =>
    arrow(
      key,
      on([
        [x, 0.62],
        [x, -0.75],
      ]),
      HUE.blood,
      0.08,
    );
  const nextTo = (x: number, who: string, n: number): Element[] => [
    ...small(`who${n}`, [who], [x - PARTS.r, 2.02]),
    ...lit(
      `pushed${n}`,
      leaves(t, 1),
      small(
        "t",
        [`${n} pushed in`],
        [x - PARTS.r, -1.02],
        "left",
        0.27,
        HUE.usual,
      ),
    ),
    ...lit(
      `lost${n}`,
      comes(t, 1),
      small(
        "t",
        [`${n} would be missing`],
        [x - PARTS.r, -1.02],
        "left",
        0.27,
        HUE.afib,
      ),
    ),
  ];
  const bar = { y: -1.95, high: 0.66 };
  const upTo = (liters: number): number => bar.y + liters * bar.high;
  return [
    group({ key: "heart" }, heart(FILLED, pose, 1.8)),
    group({ key: "flow" }, [flow("rightSide", -1.15), flow("leftSide", 1.05)]),
    ...lit(
      "squeezing",
      leaves(t, 1),
      small(
        "t",
        ["the upper chambers squeeze"],
        [-7.4, 2.02],
        "left",
        0.25,
        HUE.usual,
      ),
    ),
    ...lit(
      "quivering",
      comes(t, 1),
      small(
        "t",
        ["the upper chambers quiver"],
        [-7.4, 2.02],
        "left",
        0.25,
        HUE.afib,
      ),
    ),
    ...small(
      "filled",
      ["What fills the left lower chamber, in 100 parts"],
      [PARTS.left - PARTS.r, 2.5],
    ),
    hundredParts("atTwenty", PARTS.left, PUSHED.twenty, t),
    hundredParts("atEighty", PARTS.right, PUSHED.eighty, t),
    ...nextTo(PARTS.left, "a healthy man of 20", PUSHED.twenty),
    ...nextTo(PARTS.right, "a healthy woman of 80", PUSHED.eighty),
    ...small(
      "ages",
      [
        "Measured in healthy people: the older, the",
        "larger the push. AFib takes the push away.",
      ],
      [PARTS.left - PARTS.r, -1.55],
    ),
    ...lit("pumped", comes(t, 2), [
      ...small("title", ["blood pumped in a minute"], [4.0, 2.5]),
      block("evenBar", [4.2, bar.y, 5.3, upTo(PUMPED.even)], HUE.usual, BEHIND),
      block(
        "unevenBar",
        [6.0, bar.y, 7.1, upTo(PUMPED.uneven)],
        HUE.afib,
        BEHIND,
      ),
      ...small(
        "evenNumber",
        [`${PUMPED.even} liters`],
        [4.75, upTo(PUMPED.even) + 0.12],
        "center",
        0.27,
        HUE.usual,
      ),
      ...small(
        "unevenNumber",
        [`${PUMPED.uneven} liters`],
        [6.55, upTo(PUMPED.uneven) + 0.12],
        "center",
        0.27,
        HUE.afib,
      ),
      ...small("even", ["even beats"], [4.75, bar.y - 0.32], "center"),
      ...small("uneven", ["uneven beats"], [6.55, bar.y - 0.32], "center"),
      ...small(
        "who",
        [
          "16 people with AFib, paced both ways",
          "at the same number of beats a minute",
        ],
        [7.35, -2.8],
        "right",
      ),
    ]),
    ...says(
      afib ? t : 0,
      FILLING_SAID,
      "What is lost: the last push, and time to fill",
    ),
  ];
}

// ----- "pouch" ------------------------------------------------------------------------------------------------

/** The left upper chamber from in front, cut open: its pouch goes off to the person's left. */
const ROOM: readonly Vec[] = through(
  [
    [-1.32, 0.15],
    [-1.05, 0.85],
    [-0.35, 1.14],
    [0.45, 1.06],
    [1.05, 0.72],
    [1.3, 0.1],
    [1.12, -0.6],
    [0.62, -1.0],
    [-0.66, -1.0],
    [-1.16, -0.55],
  ],
  12,
  true,
);
/** Down the middle of the pouch, from the chamber to its tip. */
const POUCH: readonly Vec[] = through(
  [
    [0.8, 0.45],
    [1.45, 0.86],
    [2.1, 1.02],
    [2.68, 0.72],
    [2.95, 0.1],
    [2.86, -0.55],
  ],
  10,
);
/** The pouch itself: narrow at its neck, wider and folded farther in. */
const POUCH_WALL: readonly Vec[] = through(
  [
    [0.9, 0.62],
    [1.45, 1.04],
    [2.05, 1.3],
    [2.68, 1.2],
    [3.1, 0.82],
    [3.24, 0.28],
    [3.12, -0.16],
    [3.18, -0.56],
    [2.92, -0.86],
    [2.6, -0.7],
    [2.52, -0.4],
    [2.3, -0.24],
    [2.42, 0.06],
    [2.4, 0.36],
    [2.14, 0.56],
    [1.8, 0.58],
    [1.45, 0.42],
    [0.9, 0.1],
  ],
  10,
  true,
);
/** Two of the veins that bring blood in. */
const INFLOW: readonly (readonly Vec[])[] = [
  through([
    [-0.8, 0.5],
    [-1.4, 0.72],
    [-1.95, 0.84],
  ]),
  through([
    [-0.8, -0.35],
    [-1.4, -0.42],
    [-1.95, -0.52],
  ]),
];
/** Out through the floor, to the lower chamber. */
const OUTFLOW: readonly Vec[] = [
  [-0.02, -0.7],
  [-0.02, -1.42],
];
const POUCH_TIP: Vec = [2.84, -0.28];
const outward = (l: readonly Vec[], by: number): Vec[] =>
  l.map((p, i) => {
    const [a, b] = [l.at(i - 1)!, l[(i + 1) % l.length]!];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / d) * by, p[1] + ((b[0] - a[0]) / d) * by];
  });
const clotLine = ([x, y]: Vec, r: number): Vec[] =>
  Array.from({ length: 10 }, (_, i): Vec => {
    const a = (i / 10) * TAU;
    const far = r * (i % 2 === 0 ? 1.08 : 0.86);
    return [x + far * libm.cos(a), y + far * libm.sin(a)];
  });
const clots = (key: string, at: Vec, r: number): Element =>
  group({ key }, [
    soft([clotLine(at, r)], HUE.clot, { key: "lump", ...BEHIND }),
    rings([clotLine(at, r)], HUE.clotRim, r * 0.18, { key: "lumpRim" }),
  ]);
/** The room, its walls, two veins into it and the way down; the neck of the pouch shut if `closed`. */
function room(key: string, place: Place, closed = false): Element {
  const on = placed(place);
  const k = place.size;
  const wall = 0.15;
  const ways = [...INFLOW, OUTFLOW].map((l) => on(l));
  // Each way in or out is cut off square, its walls ending where its inside does.
  const tubesOf = (key2: string, color: string, by: number): Element[] => [
    strokes(ways.slice(0, 2), color, (0.48 + 2 * by) * k, {
      key: `${key2}Veins`,
      cap: "butt",
    }),
    strokes(ways.slice(2), color, (1.02 + 2 * by) * k, {
      key: `${key2}Way`,
      cap: "butt",
    }),
  ];
  return group({ key }, [
    ...tubesOf("wall", HUE.muscle, wall),
    facets(
      [on(outward(ROOM, wall)), on(outward(POUCH_WALL, wall))],
      HUE.muscle,
      { key: "muscle" },
    ),
    ...tubesOf("inside", HUE.chamber, 0),
    facets([on(ROOM), on(POUCH_WALL)], HUE.chamber, { key: "chamber" }),
    strokes(
      (
        [
          [
            [-0.58, -1.0],
            [-0.42, -1.2],
            [-0.3, -1.34],
          ],
          [
            [0.54, -1.0],
            [0.38, -1.2],
            [0.26, -1.34],
          ],
        ] satisfies Vec[][]
      ).map((l) => on(l)),
      HUE.muscleRim,
      0.05 * place.size,
      { key: "valve" },
    ),
    ...(closed
      ? [
          strokes(
            [
              on([
                [1.42, 1.16],
                [1.5, 0.86],
                [1.56, 0.56],
              ]),
            ],
            HUE.rest,
            0.2 * place.size,
            { key: "plug" },
          ),
        ]
      : []),
  ]);
}
const ROOMS = {
  usual: { at: [-5.05, 0.72], size: 1.12 },
  afib: { at: [2.55, 0.72], size: 1.12 },
} as const satisfies Record<string, Place>;
/** Units to a centimeter a second. */
const PER_CM = 0.029;
/** Along the pouch's middle, out into the chamber. */
const speedLine = (place: Place, speed: number): Vec[] => {
  const out = placed(place)([...POUCH].toReversed().slice(14));
  let left = speed * PER_CM;
  const line: Vec[] = [out[0]!];
  for (const [i, p] of out.slice(1).entries()) {
    const from = out[i]!;
    const d = Math.hypot(p[0] - from[0], p[1] - from[1]);
    if (d >= left) {
      const u = left / d;
      return [...line, [lerp(from[0], p[0], u), lerp(from[1], p[1], u)]];
    }
    line.push(p);
    left -= d;
  }
  return line;
};
const POUCH_SAID = [
  "The left upper chamber has a pouch at its side. Usually each squeeze pushes blood out of it.",
  "In AFib the chamber quivers, and blood leaves the pouch more slowly.",
  "Blood that lingers can clot. A clot that comes loose can reach the brain: a stroke.",
] as const;
function pouch({ step: t }: AfibBuild): Element[] {
  const [a, b] = [ROOMS.usual, ROOMS.afib];
  const on = placed(b);
  const usualPouch = placed(a)([[2.2, 1.6]])[0]!;
  return [
    ...small(
      "usualName",
      ["The usual beat"],
      [-7.35, 2.65],
      "left",
      0.32,
      HUE.usual,
    ),
    room("usualRoom", a),
    group({ key: "usualSpeed" }, [
      arrow("line", speedLine(a, POUCH_SPEED.usual), HUE.usual, 0.1),
    ]),
    ...small(
      "pouchSaid",
      ["its pouch"],
      [usualPouch[0], usualPouch[1] + 0.14],
      "center",
    ),
    ...small(
      "usualNumber",
      [`blood leaves the pouch at ${POUCH_SPEED.usual} centimeters a second`],
      [-7.35, -1.62],
      "left",
      0.25,
      HUE.usual,
    ),
    ...lit("second", comes(t, 1), [
      ...small("afibName", ["AFib"], [0.3, 2.65], "left", 0.32, HUE.afib),
      room("afibRoom", b),
      group({ key: "afibSpeed" }, [
        arrow("line", speedLine(b, POUCH_SPEED.afib), HUE.afib, 0.1),
      ]),
      ...small(
        "afibNumber",
        [`blood leaves the pouch at ${POUCH_SPEED.afib} centimeters a second`],
        [0.3, -1.62],
        "left",
        0.25,
        HUE.afib,
      ),
      ...small(
        "source",
        [
          "Both were measured in 721 people who have AFib: some while in it,",
          "some while their beat was the usual one. An arrow's length is its speed.",
        ],
        [-7.35, -2.15],
      ),
    ]),
    ...lit("clotted", comes(t, 2), [
      clots("clot", on([POUCH_TIP])[0]!, 0.3),
      ...small(
        "clotSaid",
        ["a clot"],
        [on([[3.5, -0.3]])[0]![0], on([[3.5, -0.3]])[0]![1] - 0.08],
        "left",
      ),
      ...small(
        "share",
        [
          `Of 100 clots found in this chamber in people with AFib and no rheumatic heart disease, ${IN_POUCH} were in the pouch.`,
        ],
        [-7.35, -3.02],
      ),
    ]),
    ...says(t, POUCH_SAID, "Why a clot can form: blood lingers in a pouch"),
  ];
}

// ----- "starts" --------------------------------------------------------------------------------------------------

/** Units to a centimeter. */
const CM = 0.62;
const BACK: Vec = [-3.05, -0.05];
const back = (l: readonly Vec[]): Vec[] =>
  l.map(([x, y]): Vec => [BACK[0] + x * CM, BACK[1] + y * CM]);
/** The left upper chamber from behind, in centimeters. */
const BEHIND_ROOM: readonly Vec[] = through(
  [
    [-2.3, 1.2],
    [-1.2, 1.75],
    [0.2, 1.85],
    [1.5, 1.7],
    [2.3, 1.15],
    [2.45, 0],
    [2.25, -1.25],
    [1.2, -2.0],
    [-0.2, -2.15],
    [-1.6, -1.85],
    [-2.35, -1.05],
    [-2.5, 0],
  ],
  10,
  true,
);
const RIGHT_ROOM: readonly Vec[] = through(
  [
    [1.6, 1.9],
    [2.6, 2.5],
    [3.9, 2.2],
    [4.7, 1.0],
    [4.85, -0.8],
    [4.3, -2.4],
    [3.1, -3.1],
    [1.9, -2.7],
    [1.3, -1.2],
    [1.2, 0.6],
  ],
  10,
  true,
);
/** Down the middle of each vein, from the chamber outward, in centimeters. */
const VEINS = {
  leftUpper: [
    [-2.0, 1.0],
    [-3.4, 1.75],
    [-4.9, 2.25],
    [-6.4, 2.65],
  ],
  leftLower: [
    [-2.1, -0.95],
    [-3.5, -1.5],
    [-4.9, -1.95],
    [-6.4, -2.3],
  ],
  rightUpper: [
    [2.0, 1.0],
    [3.4, 1.75],
    [4.9, 2.25],
    [6.4, 2.65],
  ],
  rightLower: [
    [2.1, -0.95],
    [3.5, -1.5],
    [4.9, -1.95],
    [6.4, -2.3],
  ],
} as const satisfies Record<string, readonly Vec[]>;
type Vein = keyof typeof VEINS;
const VEIN_KEYS = [
  "leftUpper",
  "leftLower",
  "rightUpper",
  "rightLower",
] as const;
/** So many spots 2 to 4 centimeters into a vein: across it in rows, along it in columns. */
function spotsIn(v: Vein): Vec[] {
  const n = SPOTS[v];
  const line = through([...VEINS[v]], 24);
  const across = 4;
  const cols = Math.ceil(n / across);
  const from = 0.62;
  return Array.from({ length: n }, (_, i): Vec => {
    const col = Math.floor(i / across);
    const inCol = Math.min(across, n - col * across);
    const row = (i % across) - (inCol - 1) / 2;
    const far =
      from + 2.05 + (cols === 1 ? 0.9 : (col * 1.8) / Math.max(7, cols - 1));
    let left = far;
    for (let j = 1; j < line.length; j++) {
      const [a, b] = [line[j - 1]!, line[j]!];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (left <= d) {
        const [u, w] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
        return [
          a[0] + u * left - w * row * 0.27,
          a[1] + w * left + u * row * 0.27,
        ];
      }
      left -= d;
    }
    return line.at(-1)!;
  });
}
const IN_RIGHT_ROOM: readonly Vec[] = [
  [3.6, 0.35],
  [4.15, -0.4],
  [3.5, -0.6],
];
const IN_LEFT_ROOM: readonly Vec[] = [[-0.25, -1.25]];
const STARTS_SAID = [
  "The left upper chamber from behind. Four veins bring blood back to it from the lungs.",
  "In people who had it often, most of the early signals that set it off came from inside those veins.",
  "A sudden burst from one such spot, faster than the sinus node, spreads through the chambers.",
] as const;
function starts({ step: t }: AfibBuild): Element[] {
  const tubes = VEIN_KEYS.map((v) => back(through([...VEINS[v]], 10)));
  const spots = VEIN_KEYS.flatMap((v) => back(spotsIn(v)));
  const inVeins =
    SPOTS.leftUpper + SPOTS.leftLower + SPOTS.rightUpper + SPOTS.rightLower;
  const others = SPOTS.rightChamber + SPOTS.leftChamber;
  const burst = back([spotsIn("leftUpper")[5]!])[0]!;
  const waves = [
    [
      [-2.4, 1.25],
      [-1.2, 0.7],
      [0.2, 0.9],
      [1.6, 0.3],
    ],
    [
      [-2.4, 1.05],
      [-1.5, -0.2],
      [-1.2, -1.2],
    ],
    [
      [-2.3, 1.15],
      [-0.7, 0],
      [0.9, -1.2],
    ],
  ] as const;
  const end = back([[-6.4, 2.65]])[0]!;
  return [
    group({ key: "rightChamber" }, [
      facets([back(RIGHT_ROOM)], "#dcb6b2", { key: "body" }),
      rings([back(RIGHT_ROOM)], HUE.muscleRim, 0.02, { key: "rim" }),
    ]),
    group({ key: "veins" }, [
      strokes(tubes, HUE.muscleRim, 1.42 * CM, { key: "rim", cap: "butt" }),
      strokes(tubes, HUE.chamber, 1.34 * CM, { key: "inside", cap: "butt" }),
    ]),
    group({ key: "leftChamber" }, [
      facets([back(BEHIND_ROOM)], HUE.muscle, { key: "body" }),
      rings([back(BEHIND_ROOM)], HUE.muscleRim, 0.02, { key: "rim" }),
    ]),
    ...lit("found", comes(t, 1), [
      group({ key: "spots" }, [
        dots(
          [...spots, ...back(IN_RIGHT_ROOM), ...back(IN_LEFT_ROOM)].map(
            ([x, y]) => [x, y, 0.066] as const,
          ),
          HUE.afib,
          { key: "body", ...BEHIND },
        ),
      ]),
    ]),
    ...lit("bursting", comes(t, 2), [
      group({ key: "burst" }, [
        strokes(
          waves.map((l) => through(back(l))),
          HUE.signal,
          0.08,
          {
            key: "waves",
          },
        ),
        strokes(
          [
            [
              burst,
              ...back([
                [-3.2, 1.65],
                [-2.4, 1.2],
              ]),
            ],
          ],
          HUE.signal,
          0.08,
          { key: "down" },
        ),
        dots([[...burst, 0.15]], HUE.signal, { key: "body", ...BEHIND }),
      ]),
    ]),
    ...small("lungsLeft", ["from the left lung"], [end[0] - 0.05, 2.3]),
    ...small(
      "lungsRight",
      ["from the right lung"],
      [back([[6.4, 0]])[0]![0] + 0.05, 2.3],
      "right",
    ),
    ...small(
      "leftSaid",
      ["left upper chamber"],
      [BACK[0] - 0.42, -1.74],
      "center",
    ),
    ...small(
      "rightSaid",
      ["right upper chamber"],
      [back([[3.4, 0]])[0]![0], -2.25],
      "center",
    ),
    ...lit("counted", comes(t, 1), [
      ...small(
        "where",
        ["Where 69 early signals started,", "in 45 people"],
        [2.15, 2.3],
        "left",
        0.29,
      ),
      ...small(
        "inVeins",
        [
          `${inVeins} in the four veins,`,
          "2 to 4 centimeters from the chamber",
        ],
        [2.15, 1.3],
      ),
      ...small(
        "others",
        [`${others} elsewhere in the upper chambers`],
        [2.15, 0.45],
      ),
      ...small(
        "whom",
        [
          "They had it often, and medicines",
          "hadn't stopped it. For others the start",
          "may be different.",
        ],
        [2.15, -0.1],
      ),
    ]),
    ...lit("burstSaid", comes(t, 2), [
      ...small(
        "t",
        [
          "Measured in the same people: the burst",
          "that began it came at about 340 signals",
          "a minute. It is drawn at one of the spots.",
        ],
        [2.15, -1.5],
      ),
    ]),
    ...says(
      t,
      STARTS_SAID,
      "How it starts: early signals, mostly from the veins of the lungs",
    ),
  ];
}

// ----- "changes" -----------------------------------------------------------------------------------------------------

const CARDS = { x: -7.4, w: 4.75, apart: 5.02, y0: -3.2, y1: 2.85 } as const;
const cardBox = (i: number): Box => [
  CARDS.x + i * CARDS.apart,
  CARDS.y0,
  CARDS.x + i * CARDS.apart + CARDS.w,
  CARDS.y1,
];
const inCard = (i: number): number => CARDS.x + i * CARDS.apart + 0.25;
/** Words on a card, the same in both themes. */
const on = (
  key: string,
  ls: readonly string[],
  at: Vec,
  align: Side = "left",
  size = 0.25,
  fill: string = INK,
): Element[] => small(key, ls, at, align, size, fill);
/** Two lengths of time, one bar under another. */
function twoBars(
  [x, y]: Vec,
  scale: number,
  rowsOf: readonly (readonly [
    says: string,
    ms: number,
    fill: string,
    k: number,
  ])[],
): Element[] {
  return rowsOf.flatMap(([name, ms, fill, k], i) =>
    lit(`bar${i}`, k, [
      ...on("name", [name], [x, y - i * 0.82]),
      block(
        "body",
        [x, y - i * 0.82 - 0.38, x + ms * scale, y - i * 0.82 - 0.12],
        fill,
        BEHIND,
      ),
      ...on(
        "ms",
        [`${ms}`],
        [x + ms * scale + 0.1, y - i * 0.82 - 0.34],
        "left",
        0.25,
      ),
    ]),
  );
}
const CELLS: readonly Vec[] = [0, 1, 2, 3].flatMap((r) =>
  [0, 1, 2, 3].map((c): Vec => [c * 1.08 + (r % 2) * 0.3, -r * 0.33]),
);
const SCARS: readonly (readonly Vec[])[] = [
  [
    [1.0, 0.18],
    [1.5, 0.24],
    [1.62, -0.12],
    [1.36, -0.46],
    [1.02, -0.36],
    [0.9, -0.05],
  ],
  [
    [2.5, -0.5],
    [2.98, -0.46],
    [3.2, -0.82],
    [2.98, -1.14],
    [2.5, -1.12],
    [2.32, -0.8],
  ],
];
const CHANGES_SAID = [
  "A goat's upper chambers, at first: a bout of AFib was over in seconds.",
  "A device kept it going. After about a week it went on by itself for more than a day.",
  "In people it changes the muscle's signals too: each one is over sooner.",
  "In people with no other heart disease that could be found, the muscle itself had changed.",
] as const;
function changes({ step: t }: AfibBuild): Element[] {
  const [a, b, c] = [inCard(0), inCard(1), inCard(2)];
  const goats = rows(11, 11, [a + 0.1, 0.72], 0.3);
  const strip: Vec = [c + 0.02, 1.45];
  const put = (l: readonly Vec[]): Vec[] =>
    l.map(([x, y]): Vec => [strip[0] + x, strip[1] + y]);
  return [
    group({ key: "goats" }, [
      ...paper(cardBox(0)),
      ...on("name", ["In goats"], [a, 2.42], "left", 0.32),
      ...on("first", ["a bout at first: about 6 seconds"], [a, 1.92]),
      ...lit("week", comes(t, 1), [
        ...on(
          "t",
          ["after about a week of AFib: more", "than a day, in 10 of 11 goats"],
          [a, 1.5],
        ),
        ...beads("held", goats.slice(0, 10), 0.105, HUE.afib),
        ...hollow("not", goats.slice(10), 0.105, HUE.afib),
      ]),
      ...on(
        "rest",
        [
          "how long the muscle rests before it",
          "can pass on the next signal, in",
          "thousandths of a second",
        ],
        [a, 0.18],
      ),
      ...twoBars([a, -1.1], 0.02, [
        ["at first", GOAT_REST.before, HUE.usual, 1],
        ["later", GOAT_REST.after, HUE.afib, comes(t, 1)],
      ]),
      ...lit(
        "undone",
        comes(t, 1),
        on(
          "t",
          [
            "In 5 goats all of it went back within",
            "a week of the usual beat.",
          ],
          [a, -2.68],
        ),
      ),
    ]),
    ...lit("second", comes(t, 2), [
      group({ key: "people" }, [
        ...paper(cardBox(1)),
        ...on("name", ["In people: the signals"], [b, 2.42], "left", 0.32),
        ...on(
          "long",
          [
            "how long one signal lasts in the",
            "muscle, in thousandths of a second",
          ],
          [b, 1.92],
        ),
        ...twoBars([b, 0.95], 0.0112, [
          ["9 people without AFib", LASTS.without, HUE.usual, 1],
          ["7 people, just after long AFib", LASTS.after, HUE.afib, 1],
        ]),
        ...on(
          "why",
          [
            "When each signal is over sooner,",
            "the muscle is ready for another",
            "sooner. That makes it easier for",
            "signals to go on wandering, so",
            "AFib can help itself to last.",
          ],
          [b, -0.95],
        ),
      ]),
    ]),
    ...lit("third", comes(t, 3), [
      group({ key: "scarred" }, [
        ...paper(cardBox(2)),
        ...on("name", ["In people: the muscle"], [c, 2.42], "left", 0.32),
        ...on("example", ["muscle cells with scar between them"], [c, 1.92]),
        soft(
          CELLS.map((p) =>
            put([
              [p[0] + 0.05, p[1] + 0.12],
              [p[0] + 0.5, p[1] + 0.15],
              [p[0] + 0.98, p[1] + 0.12],
              [p[0] + 1.03, p[1]],
              [p[0] + 0.98, p[1] - 0.12],
              [p[0] + 0.5, p[1] - 0.15],
              [p[0] + 0.05, p[1] - 0.12],
              [p[0], p[1]],
            ]),
          ).filter((l) => l.every(([x]) => x < cardBox(2)[2] - 0.1)),
          HUE.muscle,
          { key: "cells", ...BEHIND },
        ),
        soft(SCARS.map(put), HUE.scar, { key: "scar", ...BEHIND }),
        rings(SCARS.map(put), HUE.scarRim, 0.04, { key: "scarRim" }),
        arrow(
          "path",
          through(
            put([
              [0.05, -0.17],
              [0.6, -0.2],
              [0.95, -0.62],
              [1.7, -0.62],
              [2.05, -0.17],
              [3.0, -0.12],
              [3.95, -0.17],
            ]),
          ),
          HUE.signal,
          0.07,
        ),
        ...on(
          "scarSaid",
          ["Scar gets in the way of signals, so", "they go around it."],
          [c, -0.2],
        ),
        ...on(
          "samples",
          [
            "Samples from 12 people with AFib",
            "and no other heart disease found:",
            "all 12 had changes, and 7 of them",
            "scar. Samples from 11 others were",
            "normal. What had caused the",
            "changes wasn't known in most.",
          ],
          [c, -1.12],
        ),
      ]),
    ]),
    ...says(t, CHANGES_SAID, "How it goes on: AFib changes the upper chambers"),
  ];
}

// ----- "stays" ------------------------------------------------------------------------------------------------------------

const LANE = { x0: -3.2, x1: 7.35, high: 0.2 } as const;
const LANES: readonly {
  readonly key: string;
  readonly name: string;
  readonly over: string;
  readonly y: number;
  readonly on: readonly (readonly [number, number])[];
}[] = [
  {
    key: "goes",
    name: "It comes and goes",
    over: "a month: each bout stops by itself, usually in under a day, or within a week",
    y: 2.3,
    on: [
      [0.07, 0.085],
      [0.24, 0.27],
      [0.5, 0.515],
      [0.61, 0.68],
      [0.86, 0.875],
    ],
  },
  {
    key: "lasts",
    name: "It lasts",
    over: "a month: it goes on for more than a week, often until it is treated",
    y: 1.1,
    on: [[0.22, 0.83]],
  },
  {
    key: "longer",
    name: "It lasts very long",
    over: "two years: it goes on for more than a year",
    y: -0.1,
    on: [[0.17, 1]],
  },
];
const STAYS_SAID = [
  "Three examples, each a stretch of one person's time: the usual beat, and AFib.",
  "At first it may come and go. In some people it comes to stay, in more as the years go by.",
] as const;
const CROWD = { x: -7.3, y: -1.62, apart: 0.235, r: 0.09, wide: 25 } as const;
function stays({ step: t }: AfibBuild): Element[] {
  const wide = LANE.x1 - LANE.x0;
  const at = rows(100, CROWD.wide, [CROWD.x, CROWD.y], CROWD.apart);
  const u = clamp(t - 1, 0, 2);
  const i = Math.min(1, Math.floor(u));
  const n = Math.round(
    lerp(STAYED[i]!.of100, STAYED[i + 1]!.of100, clamp(u - i)),
  );
  const now = STAYED[Math.round(u)]!;
  const still = Math.abs(u - Math.round(u)) < 0.02;
  return [
    ...LANES.map((l) =>
      group({ key: l.key }, [
        block(
          "usual",
          [LANE.x0, l.y - LANE.high, LANE.x1, l.y + LANE.high],
          HUE.usual,
          { ...BEHIND, opacity: 0.55 },
        ),
        facets(
          l.on.map(([a, b]) =>
            box(
              LANE.x0 + a * wide,
              l.y - LANE.high,
              LANE.x0 + b * wide,
              l.y + LANE.high,
            ),
          ),
          HUE.afib,
          { key: "body", ...BEHIND },
        ),
        ...small("name", [l.name], [-7.35, l.y - 0.1], "left", 0.32),
        ...small("over", [l.over], [LANE.x0, l.y - 0.52]),
      ]),
    ),
    ...small(
      "keyUsual",
      ["the usual beat"],
      [LANE.x0, 2.72],
      "left",
      0.25,
      HUE.usual,
    ),
    ...small(
      "keyAfib",
      ["AFib"],
      [LANE.x0 + 1.95, 2.72],
      "left",
      0.25,
      HUE.afib,
    ),
    ...lit("crowd", comes(t, 1), [
      ...beads("stayed", at.slice(0, n), CROWD.r, HUE.afib),
      ...hollow("not", at.slice(n), CROWD.r, HUE.usual),
      ...(still
        ? small(
            "count",
            [
              `${now.years} ${now.years === 1 ? "year" : "years"} on, in about ${now.of100} of 100 it had come to stay`,
            ],
            [-1.0, -1.7],
            "left",
            0.29,
          )
        : []),
      ...small(
        "who",
        [
          "755 people in Canada, from when theirs was first found",
          "to come and go. Not a forecast for any one person.",
        ],
        [-1.0, -2.18],
      ),
    ]),
    ...says(t, STAYS_SAID, "It can come and go, or stay"),
  ];
}

// ----- "who" ----------------------------------------------------------------------------------------------------------------

const AGES = { x: -6.9, y: -2.1, apart: 1.72, w: 1.05, high: 0.166 } as const;
const WHO_SAID = [
  "The older people are, the more of them have it.",
  "At each age here, a larger share of men than of women have it.",
  "Some people feel nothing, so it can go unnoticed.",
] as const;
function who({ step: t }: AfibBuild): Element[] {
  const up = (n: number): number => AGES.y + n * AGES.high;
  const felt = rows(100, 10, [3.35, 2.2], 0.25);
  const kinds = [
    { key: "nothing", n: FELT.nothing, fill: HUE.afib },
    { key: "heart", n: FELT.heart, fill: HUE.pale },
    { key: "other", n: FELT.other, fill: HUE.rest },
  ] as const;
  const one = (n: number): string => n.toFixed(1);
  return [
    ...small(
      "of",
      [
        "Of every 100 people of an age in Denmark in 2018,",
        "how many had been found at a hospital to have it",
      ],
      [-7.35, 2.62],
    ),
    group({ key: "ages" }, [
      lines(
        [
          [
            [AGES.x - 0.2, AGES.y],
            [AGES.x + 4 * AGES.apart + AGES.w + 0.2, AGES.y],
          ],
        ],
        0.025,
        { key: "ground", stroke: HUE.said },
      ),
      ...BY_AGE.flatMap((a, i) => [
        ...small(
          `age${i}`,
          [a.age],
          [AGES.x + i * AGES.apart + AGES.w / 2, AGES.y - 0.35],
          "center",
        ),
        ...lit(`all${i}`, leaves(t, 1), [
          block(
            "bar",
            [
              AGES.x + i * AGES.apart,
              AGES.y,
              AGES.x + i * AGES.apart + AGES.w,
              up(a.all),
            ],
            HUE.afib,
            BEHIND,
          ),
          ...small(
            "n",
            [one(a.all)],
            [AGES.x + i * AGES.apart + AGES.w / 2, up(a.all) + 0.1],
            "center",
            0.27,
          ),
        ]),
        ...lit(`each${i}`, comes(t, 1), [
          block(
            "men",
            [
              AGES.x + i * AGES.apart - 0.08,
              AGES.y,
              AGES.x + i * AGES.apart + 0.47,
              up(a.men),
            ],
            HUE.men,
            BEHIND,
          ),
          block(
            "women",
            [
              AGES.x + i * AGES.apart + 0.55,
              AGES.y,
              AGES.x + i * AGES.apart + 1.1,
              up(a.women),
            ],
            HUE.women,
            BEHIND,
          ),
          ...small(
            "m",
            [one(a.men)],
            [AGES.x + i * AGES.apart + 0.195, up(a.men) + 0.1],
            "center",
            0.25,
            HUE.men,
          ),
          ...small(
            "w",
            [one(a.women)],
            [AGES.x + i * AGES.apart + 0.825, up(a.women) + 0.1],
            "center",
            0.25,
            HUE.women,
          ),
        ]),
      ]),
    ]),
    ...small("ageName", ["age, in years"], [AGES.x - 0.2, AGES.y - 0.78]),
    ...lit("sexes", comes(t, 1), [
      ...small("men", ["men"], [-7.1, 1.55], "left", 0.29, HUE.men),
      ...small("women", ["women"], [-6.3, 1.55], "left", 0.29, HUE.women),
    ]),
    ...lit("feels", comes(t, 2), [
      ...small("title", ["When it was found, of 100 people:"], [3.24, 2.62]),
      group({ key: "felt" }, [
        ...kinds.flatMap((k, i) => {
          const from = kinds.slice(0, i).reduce((s, q) => s + q.n, 0);
          return beads(k.key, felt.slice(from, from + k.n), 0.095, k.fill);
        }),
      ]),
      ...kinds.flatMap((k, i) => [
        ...beads(`key${k.key}`, [[3.35, -0.55 - i * 0.38]], 0.095, k.fill),
        ...small(
          `said${k.key}`,
          [
            [
              `${FELT.nothing} felt nothing`,
              `${FELT.heart} felt their heart pound or flutter`,
              `${FELT.other} felt something else`,
            ][i]!,
          ],
          [3.6, -0.63 - i * 0.38],
        ),
      ]),
      ...small(
        "place",
        [
          "476 people in Olmsted County,",
          "Minnesota, 2000 to 2010. Left out:",
          "AFib brought on by something else,",
          "or that had already done harm.",
        ],
        [3.24, -1.98],
      ),
    ]),
    ...says(t, WHO_SAID, "Who has it, by age"),
  ];
}

// ----- "treatment" ----------------------------------------------------------------------------------------------------------------

const TREATED_SAID = [
  "One aim is to slow the beat. The upper chambers go on quivering.",
  "Another is to bring back the usual beat, and to keep it.",
  "The third is to make a clot less likely, and so a stroke.",
] as const;
function treatment({ step: t }: AfibBuild): Element[] {
  const [a, b, c] = [inCard(0), inCard(1), inCard(2)];
  const strip = (x: number, y: number): Chart => ({
    x0: x,
    x1: x + 4.25,
    y,
    tall: 0.72,
  });
  return [
    group({ key: "slower" }, [
      ...paper(cardBox(0)),
      ...on("name", ["Slow the beat"], [a, 2.42], "left", 0.32),
      ...on("was", [`before: ${UNEVEN.length} beats`], [a, 1.92]),
      drawTrace("before", strip(a, 0.95), true, UNEVEN, LAST_BEAT, 0.045),
      ...on(
        "is",
        [`slowed: ${SLOWER.length} beats in the same time`],
        [a, 0.35],
      ),
      drawTrace("after", strip(a, -0.62), true, SLOWER, LAST_BEAT, 0.045),
      ...on(
        "how",
        [
          "Medicines make the AV node let",
          "fewer signals through. The beat is",
          "still uneven, but the lower chambers",
          "have more time to fill.",
        ],
        [a, -1.35],
      ),
    ]),
    ...lit("second", comes(t, 1), [
      group({ key: "usualAgain" }, [
        ...paper(cardBox(1)),
        ...on("name", ["Bring back the usual beat"], [b, 2.42], "left", 0.32),
        ...on("was", ["before"], [b, 1.92]),
        drawTrace("before", strip(b, 0.95), true, UNEVEN, LAST_BEAT, 0.045),
        ...on("is", ["after"], [b, 0.35]),
        drawTrace("after", strip(b, -0.62), false, EVEN, LAST_BEAT, 0.045),
        ...on(
          "how",
          [
            "With medicines, a brief shock given",
            "in a hospital, or small scars made",
            "where the early signals start.",
            "It can come back.",
          ],
          [b, -1.35],
        ),
      ]),
    ]),
    ...lit("third", comes(t, 2), [
      group({ key: "noClot" }, [
        ...paper(cardBox(2)),
        ...on("name", ["Make a clot less likely"], [c, 2.42], "left", 0.32),
        ...on("where", ["the pouch, closed off"], [c, 1.92]),
        room("room", { at: [c + 1.45, 0.5], size: 0.72 }, true),
        ...on(
          "how",
          [
            "Medicines that make blood slower to",
            "clot. They also make bleeding more",
            "likely, so the two are weighed. For",
            "some people who can't take them,",
            "the pouch is closed off instead.",
          ],
          [c, -1.35],
        ),
      ]),
    ]),
    ...says(t, TREATED_SAID, "What treatment aims at"),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<AfibView, (b: AfibBuild) => readonly Element[]>> = {
  both,
  node,
  trace: traces,
  filling,
  pouch,
  starts,
  changes,
  stays,
  who,
  treatment,
};
const SILHOUETTE: Readonly<Record<AfibView, readonly string[]>> = {
  both: ["usual", "afib"],
  node: ["heart"],
  trace: ["spacing"],
  filling: ["heart"],
  pouch: ["usualRoom", "afibRoom"],
  starts: ["rightChamber", "leftChamber"],
  changes: ["goats", "people", "scarred"],
  stays: ["goes", "lasts", "longer"],
  who: ["ages"],
  treatment: ["slower", "usualAgain", "noClot"],
};
const INKED = ["body", "muscle", "paper", "bar", "men", "women"] as const;
export const drawAfib = (b: AfibBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const AFIB_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function afibAnchors(b: AfibBuild): Record<string, Vec> {
  const { step: t, beats } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  const top = (i: number): Vec => [
    CARDS.x + i * CARDS.apart + CARDS.w / 2,
    CARDS.y1,
  ];
  const inHeart = (place: Place, afib: boolean): Record<string, Vec> => {
    const pose = poseAt(afib, beats);
    const [sinusNode, avNode, upperChambers, lowerChambers] = placed(place)([
      rightUpperAt(START, pose),
      rightUpperAt(BETWEEN, pose),
      leftUpperAt([1.9, 0.9], pose),
      outerAt([2.12, -0.5], pose),
    ]);
    return {
      sinusNode: sinusNode!,
      avNode: avNode!,
      upperChambers: upperChambers!,
      lowerChambers: lowerChambers!,
    };
  };
  const start = (c: Chart): Vec => [c.x0, c.y];
  switch (b.shows) {
    case "both":
      return {
        ...inHeart(PAIR.usual, false),
        usual: placed(PAIR.usual)([[0.8, -2.95]])[0]!,
        afib: placed(PAIR.afib)([[0.8, -2.95]])[0]!,
        usualTrace: start(PAIR_TRACE.usual),
        afibTrace: start(PAIR_TRACE.afib),
      };
    case "node": {
      const c = NODE_CHART;
      const first = PASSES.find((p) => p.at >= 0)!;
      return {
        ...inHeart(NEAR, true),
        afibTrace: start(c),
        ...(beats >= 0.25
          ? {
              arrivals: [along(c, 0.21), TICK.y1] as Vec,
              passed: [along(c, first.at), TICK.y1] as Vec,
              notReady: [along(c, 0.12), (TICK.y0 + TICK.rest) / 2] as Vec,
            }
          : {}),
      };
    }
    case "trace": {
      const { usual, afib } = STRIPS;
      return {
        usualTrace: start(usual),
        pWave: [along(usual, EVEN[1]! - 0.18), usual.y - 0.2],
        spike: [along(usual, EVEN[4]!), usual.y - 0.2],
        ...from(1, { afibTrace: start(afib) }),
        ...from(2, {
          evenGaps: [along(usual, EVEN[0]! + 0.5), 0.24],
          unevenGaps: [along(afib, UNEVEN[0]! + 0.3), -2.42],
        }),
      };
    }
    case "filling": {
      const pose: Pose = { s: 0, u: lerp(1, 0.16, eased(t, 0.1, 0.6)) };
      const [upperChambers, lowerChambers, flow] = placed(FILLED)([
        leftUpperAt([1.9, 0.9], pose),
        outerAt([2.12, -0.5], pose),
        [1.05, 0.3],
      ]);
      return {
        upperChambers: upperChambers!,
        lowerChambers: lowerChambers!,
        flow: flow!,
        atTwenty: [PARTS.left, PARTS.y],
        atEighty: [PARTS.right, PARTS.y],
        ...from(2, { pumped: [4.75, 0.5] }),
      };
    }
    case "pouch": {
      const [a, c] = [placed(ROOMS.usual), placed(ROOMS.afib)];
      const mid = (l: readonly Vec[]): Vec => l[Math.floor(l.length / 2)]!;
      return {
        usualRoom: a([[0, 1.1]])[0]!,
        usualSpeed: mid(speedLine(ROOMS.usual, POUCH_SPEED.usual)),
        ...from(1, {
          afibRoom: c([[0, 1.1]])[0]!,
          afibSpeed: mid(speedLine(ROOMS.afib, POUCH_SPEED.afib)),
        }),
        ...from(2, { clot: c([POUCH_TIP])[0]! }),
      };
    }
    case "starts":
      return {
        leftChamber: BACK,
        rightChamber: back([[3.9, 0]])[0]!,
        veins: back([[-3.4, 1.75]])[0]!,
        ...from(1, { spots: back(spotsIn("rightUpper"))[4]! }),
        ...from(2, { burst: back([spotsIn("leftUpper")[5]!])[0]! }),
      };
    case "changes":
      return {
        goats: top(0),
        ...from(2, { people: top(1) }),
        ...from(3, {
          scarred: top(2),
          scar: [inCard(2) + 1.26, 1.45],
        }),
      };
    case "stays":
      return {
        ...Object.fromEntries(
          LANES.map((l): [string, Vec] => [l.key, [LANE.x0, l.y]]),
        ),
        ...from(1, { stayed: [CROWD.x, CROWD.y] }),
      };
    case "who":
      return {
        ages: [AGES.x, AGES.y],
        ...from(2, { felt: [3.35, 2.2] }),
      };
    default:
      return {
        slower: top(0),
        ...from(1, { usualAgain: top(1) }),
        ...from(2, { noClot: top(2) }),
      };
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  usual: `${WITH("both")}, the default`,
  afib: `${WITH("both")}, the default`,
  sinusNode: `${WITH("both")}, the default, and with "node"`,
  avNode: `${WITH("both")}, the default, and with "node"`,
  upperChambers: `${WITH("both")}, the default, and with "node" and "filling"`,
  lowerChambers: `${WITH("both")}, the default, and with "node" and "filling"`,
  usualTrace: `${WITH("both")}, the default, and with "trace"`,
  afibTrace: `${WITH("both")}, the default, and with "node" and "trace"`,
  arrivals: `${WITH("node")} from "beats" 0.25`,
  passed: `${WITH("node")} from "beats" 0.25`,
  notReady: `${WITH("node")} from "beats" 0.25`,
  pWave: WITH("trace"),
  spike: WITH("trace"),
  evenGaps: `${WITH("trace")} at step 2`,
  unevenGaps: `${WITH("trace")} at step 2`,
  flow: WITH("filling"),
  atTwenty: WITH("filling"),
  atEighty: WITH("filling"),
  pumped: `${WITH("filling")} at step 2`,
  usualRoom: WITH("pouch"),
  usualSpeed: WITH("pouch"),
  afibRoom: `${WITH("pouch")} from step 1`,
  afibSpeed: `${WITH("pouch")} from step 1`,
  clot: `${WITH("pouch")} at step 2`,
  leftChamber: WITH("starts"),
  rightChamber: WITH("starts"),
  veins: WITH("starts"),
  spots: `${WITH("starts")} from step 1`,
  burst: `${WITH("starts")} at step 2`,
  goats: WITH("changes"),
  people: `${WITH("changes")} from step 2`,
  scarred: `${WITH("changes")} at step 3`,
  scar: `${WITH("changes")} at step 3`,
  goes: WITH("stays"),
  lasts: WITH("stays"),
  longer: WITH("stays"),
  stayed: `${WITH("stays")} from step 1`,
  ages: WITH("who"),
  felt: `${WITH("who")} at step 2`,
  slower: WITH("treatment"),
  usualAgain: `${WITH("treatment")} from step 1`,
  noClot: `${WITH("treatment")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "both" the usual beat and AFib side by side, each with its trace; "node" what the AV node lets through; "trace" the two traces, one over the other; "filling" what is lost; "pouch" where a clot can form; "starts" where the early signals come from; "changes" what AFib does to the upper chambers; "stays" how it comes and goes, or stays; "who" who has it, by age; "treatment" what treatment aims at. */
  shows: z.enum(AFIB_VIEWS).default("both"),
  /** With "both" and "node": the one clock, 0 to 6, a count being the usual time between beats, about a second. Animate it evenly. 5.25 unless given. */
  beats: z.number().optional(),
  /** With the others. "trace": 0 the usual beat, 1 AFib below it, 2 the time between beats. "filling": 0 the upper chambers' push, 1 without it, 2 beats coming unevenly. "pouch": 0 the usual beat, 1 AFib, 2 a clot. "starts": 0 the chamber and its veins, 1 where the early signals came from, 2 a burst from one. "changes": 0 goats at first, 1 after a week, 2 people's signals, 3 people's muscle. "stays": 0 three examples, 1 after a year, 2 after 5, 3 after 10. "who": 0 by age, 1 men and women, 2 what they felt. "treatment": 0 slow the beat, 1 bring back the usual one, 2 a clot less likely. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): AfibBuild {
  const last = LAST[p.shows];
  const clocked = CLOCKED.includes(p.shows);
  const beats = p.beats ?? 5.25;
  const step = p.step ?? last;
  if (beats < 0 || beats > LAST_BEAT) {
    throw new RenderError(
      `"beats" goes from 0 to ${LAST_BEAT}, and not ${beats}`,
      "beats",
    );
  }
  if (step < 0 || step > last) {
    throw new RenderError(
      clocked
        ? `with "shows": "${p.shows}", "beats" is what moves, and "step" stays 0`
        : `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    beats,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const AtrialFibrillation = component({
  describe:
    "What atrial fibrillation (AFib) is: the usual beat beside this one, each with its trace, why the beat is uneven, where a clot can form, how it starts and lasts, who has it, and what treatment aims at.",
  props,
  presets: "asset",
  render: (p: Props) => drawAfib(buildOf(p)),
  anchors: (p: Props) => afibAnchors(buildOf(p)),
  bounds: () => AFIB_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawAfib(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
