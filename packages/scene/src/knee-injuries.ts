/**
 * A torn ACL and a torn meniscus (notebooks/assets.md, "A torn ACL and
 * a torn meniscus"): what each part does, how each tears, what a scan
 * shows in people with no pain, what they feel like, when to get help,
 * and what the trials found.
 *
 * "shows" picks the picture, and "step" goes through it.
 *
 * `holdAt` is the one state of "acl": the push, the ligament and how far
 * the shin bone has slid, to scale. `loadAt` is the one state of
 * "meniscus": how much of it is gone, over how wide a patch the load is
 * spread, and how high the pressure gets there.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, ramp, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { kneeAt } from "./knee-change.ts";
import {
  ACL_ABOVE,
  ACL_SIDE,
  FEMUR_SIDE,
  INNER_EDGE,
  INNER_RIM,
  OUTER_MENISCUS,
  PCL_SIDE,
  PLATEAU,
  TIBIA_SIDE,
} from "./knee-inside.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const INJURY_VIEWS = [
  "acl",
  "meniscus",
  "tears",
  "scan",
  "signs",
  "help",
  "care",
  "sport",
  "prevent",
] as const;
export type InjuryView = (typeof INJURY_VIEWS)[number];
export const LAST: Readonly<Record<InjuryView, number>> = {
  acl: 2,
  meniscus: 2,
  tears: 2,
  scan: 1,
  signs: 1,
  help: 2,
  care: 1,
  sport: 1,
  prevent: 1,
};
export interface InjuryBuild {
  readonly shows: InjuryView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What was measured --------------------------------------------------------------------------

/** How far the shin bone goes forward under a push of 89 newtons, in millimeters: 338 people with healthy knees and 89 with one torn ACL (Daniel 1985). */
export const SLIDE = { whole: 5.7, torn: 13 } as const;
/** One meniscus whole, with its inner third trimmed, and gone: the patch that bears the load and the highest pressure in it, of 100 (Baratz 1986). */
export const BORNE = [
  { area: 100, peak: 100 },
  { area: 90, peak: 165 },
  { area: 25, peak: 335 },
] as const;
/** Of 100 knees whose ACL tore, those nobody touched: 89 athletes (Boden 2000). */
export const UNTOUCHED = 72;
/** Of 100 people in a town, not chosen for their knees, how many had a torn meniscus on a scan; and of 100 with one, how many had felt nothing for a month (Englund 2008). */
export const SCANNED = {
  groups: [
    { key: "women", name: "women aged 50 to 59", n: 19 },
    { key: "men", name: "men aged 70 to 90", n: 56 },
  ],
  painless: 61,
} as const;
/** Trials of exercise first, with an ACL operation later if needed, compared with an operation early: of 100 who began with exercise, how many had the operation later. */
export const ACL_TRIALS = [
  {
    key: "sweden",
    who: "Fresh tears: 121 active adults, average age 26, Sweden (Frobell 2013)",
    found:
      "After 5 years there was no real difference in how their knees were.",
    later: 51,
  },
  {
    key: "netherlands",
    who: "Fresh tears: 167 people aged 18 to 65, Netherlands (Reijman 2021)",
    found:
      "After 2 years they scored their knees 85 of 100 with early surgery and 79 without: too small a gap to matter, the trial judged.",
    later: 50,
  },
  {
    key: "uk",
    who: "Older tears, in knees that still gave way: 316 people, UK (Beard 2022)",
    found:
      "After 18 months they scored their knees 73 of 100 with surgery and 65 without: here surgery did better.",
    later: 41,
  },
] as const;
/** Trials of an operation on a meniscus: how much better each group got. */
export const MENISCUS_TRIALS = [
  {
    key: "finland",
    who: "Worn tears: 146 people aged 35 to 65 with no arthritis, Finland (Sihvonen 2013)",
    of: 10,
    said: "points of 10 less pain after exercise, in a year",
    groups: [
      { key: "trimmed", name: "trimmed", n: 3.1 },
      { key: "sham", name: "a sham operation", n: 3.3 },
    ],
  },
  {
    key: "denmark",
    who: "Tears in adults aged 18 to 40: 121 people, Denmark (Skou 2022)",
    of: 40,
    said: "points of 100 better for the knee, in a year",
    groups: [
      { key: "early", name: "surgery early", n: 19.2 },
      { key: "exercise", name: "exercise first", n: 16.4 },
    ],
  },
] as const;
/** Of 100 people after an ACL operation, how many went back to sport: 7,556 people (Ardern 2014). */
export const BACK = [
  { key: "any", name: "to any sport", n: 81 },
  { key: "same", name: "to the level they had", n: 65 },
  { key: "competing", name: "to competing", n: 55 },
] as const;
/** Of 100 people after an ACL operation, how many tore an ACL again, in either knee: 19 studies (Wiggins 2016). */
export const AGAIN = [
  { key: "everyone", name: "everyone", n: 15 },
  { key: "young", name: "under 25", n: 21 },
  { key: "youngBack", name: "under 25, back in sports", n: 23 },
] as const;
/** ACL tears in one season among girls who play soccer, with a warm-up program and without (Waldén 2012). */
export const SEASON = [
  { key: "program", name: "with the warm-up", tore: 7, of: 2479 },
  { key: "usual", name: "as usual", tore: 14, of: 2085 },
] as const;
/** What is left of the odds of an ACL tear with a program, of 100: eight reviews together (Webster 2018). */
export const REVIEWS = [
  { key: "all", name: "any ACL tear, all athletes", n: 50 },
  { key: "female", name: "tears with no contact, female athletes", n: 33 },
] as const;

/** The one state of "acl". */
export interface Hold {
  /** How hard the shin bone is pushed, 0 to 1. */
  readonly push: number;
  /** How far the ligament has torn, 0 to 1. */
  readonly torn: number;
  /** How far the shin bone has slid forward, in millimeters. */
  readonly slide: number;
}
export function holdAt(step: number): Hold {
  const push = ramp(step, 0.1, 0.9);
  const torn = ramp(step, 1.1, 1.9);
  return { push, torn, slide: push * lerp(SLIDE.whole, SLIDE.torn, torn) };
}
/** The one state of "meniscus". */
export interface Load {
  /** How much of the meniscus is gone, from its thin edge out, 0 to 1. */
  readonly gone: number;
  readonly area: number;
  readonly peak: number;
}
export function loadAt(step: number): Load {
  const i = Math.min(1, Math.floor(step));
  const u = ramp(step, i + 0.1, i + 0.9);
  const [a, b] = [BORNE[i]!, BORNE[i + 1]!];
  return {
    gone: lerp(i === 0 ? 0 : 1 / 3, i === 0 ? 1 / 3 : 1, u),
    area: lerp(a.area, b.area, u),
    peak: lerp(a.peak, b.peak, u),
  };
}

// ----- Colors and words -------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  plea: "#e0455a",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  bone: "#ecd9a8",
  boneEdge: "#8d7a4e",
  cartilage: "#f4f8fb",
  meniscus: "#5d8fb4",
  meniscusEdge: "#3c6a8c",
  acl: "#2f9a78",
  pcl: "#b9c3cf",
  pclEdge: "#7c8896",
  push: "#7a4fb0",
  whole: "#1c8f86",
  torn: "#d1483f",
  calm: "#e39a86",
  high: "#b3263a",
  track: "#d7dce2",
  other: "#8d97a3",
  women: "#8a63b8",
  men: "#2f73c4",
  person: "#7f8ea2",
  now: "#c22f45",
  soon: "#b8701d",
  see: "#2f73a8",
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
const FIRST =
  "Knee out of place, or a leg or foot that is numb, or cold and blue? Go to an emergency room now.";
const goNow = (): Element =>
  word("goNow", FIRST, [-7.45, -3.31], 0.29, "left", HUE.plea);
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with step `n`. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : ramp(step, n - 0.6, n - 0.1);
/** How plain something is that is there only at step `n`. */
const turn = (step: number, n: number): number =>
  (n === 0 ? 1 : ramp(step, n - 0.6, n - 0.15)) *
  (1 - ramp(step, n + 0.05, n + 0.42));
const bar = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element => facets([box(x0, y0, x1, y1)], fill, { key, ...extra });
const paper = (
  [x0, y0, x1, y1]: Box,
  rim: string = HUE.cardRim,
  width = 0.03,
): Element[] => [
  bar("paper", [x0, y0, x1, y1], HUE.card, BEHIND),
  lines([[...box(x0, y0, x1, y1), [x0, y0]]], width, {
    key: "paperRim",
    stroke: rim,
  }),
];
const rim = (
  key: string,
  loop: readonly Vec[],
  stroke: string,
  width = 0.025,
): Element =>
  path(P.polyline(loop, true), {
    key,
    fill: null,
    stroke,
    width,
    join: "round",
  });
/** A name and the thin line from it to what it names. */
const pointed = (
  key: string,
  s: string,
  at: Vec,
  align: Side,
  from: Vec,
  to: Vec,
  color: string = HUE.said,
): Element[] => [
  word(key, s, at, 0.25, align, color),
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
/** A row of bars, each named above and numbered at its end. */
const barRows = (
  rows: readonly {
    readonly key: string;
    readonly name: string;
    readonly n: number;
    readonly hue: string;
    readonly said: string;
  }[],
  [x, y]: Vec,
  per: number,
  apart: number,
  whole?: number,
): Element[] =>
  rows.flatMap((r, i) => {
    const at = y - i * apart;
    return [
      word(`${r.key}Name`, r.name, [x, at + 0.36], 0.27, "left"),
      ...(whole === undefined
        ? []
        : [
            bar(
              `${r.key}Whole`,
              [x, at - 0.2, x + whole * per, at + 0.18],
              HUE.track,
              BEHIND,
            ),
          ]),
      bar(r.key, [x, at - 0.2, x + r.n * per, at + 0.18], r.hue),
      word(
        `${r.key}N`,
        r.said,
        [x + (whole ?? r.n) * per + 0.14, at - 0.09],
        0.27,
        "left",
        r.hue,
      ),
    ];
  });

// ----- "acl" ---------------------------------------------------------------------------------------------

/** How large a millimeter is in "acl", and where the knee's middle is. */
export const K = 0.05;
const KNEE: Vec = [-4.75, 0.32];
export const put = ([x, y]: Vec): Vec => [KNEE[0] + x * K, KNEE[1] + y * K];
/** A band from `a` to `b`, `wide` across, a little narrower in the middle. */
const band = (a: Vec, b: Vec, wide: number): Vec[] => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n: Vec = [(-(b[1] - a[1]) / d) * wide, ((b[0] - a[0]) / d) * wide];
  const at = (u: number, k: number): Vec => [
    lerp(a[0], b[0], u) + n[0] * k,
    lerp(a[1], b[1], u) + n[1] * k,
  ];
  return [
    at(0, 0.5),
    at(0.5, 0.42),
    at(1, 0.5),
    at(1.05, 0),
    at(1, -0.5),
    at(0.5, -0.42),
    at(0, -0.5),
    at(-0.05, 0),
  ];
};
/** The loose fibers at a torn end. */
const frays = (a: Vec, b: Vec, wide: number): Vec[][] => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [u, v] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  return [-0.36, -0.12, 0.12, 0.36].map((k, i): Vec[] => [
    [b[0] - v * wide * k - u, b[1] + u * wide * k - v],
    [
      b[0] - v * wide * k * 1.5 + u * (2 + (i % 2) * 1.6),
      b[1] + u * wide * k * 1.5 + v * (2 + (i % 2) * 1.6),
    ],
  ]);
};
/** The knee from the side, as pushed and as torn as `h` says. */
function sideKnee(h: Hold): Element[] {
  const moved = ([x, y]: Vec): Vec => [x + h.slide, y];
  const { thigh, wide } = ACL_SIDE;
  const shin = moved(ACL_SIDE.shin);
  const along = (u: number): Vec => [
    lerp(thigh[0], shin[0], u),
    lerp(thigh[1], shin[1], u),
  ];
  // The back ligament's lower end goes with the shin bone.
  const back = PCL_SIDE.map(([x, y]): Vec => [
    x + h.slide * clamp((12 - y) / 22),
    y,
  ]);
  const left = lerp(0.5, 0.3, h.torn);
  // A torn end sags.
  const sag = h.torn * 3.5;
  const upper: Vec = [along(left)[0] - sag * 0.3, along(left)[1] - sag];
  const lower: Vec = [
    along(1 - left)[0] + sag * 0.6,
    along(1 - left)[1] - sag * 0.35,
  ];
  const is = h.torn > 0.02;
  return [
    group({ key: "thighBone" }, [
      facets([FEMUR_SIDE.map(put)], HUE.bone, { key: "body" }),
      rim("edge", FEMUR_SIDE.map(put), HUE.boneEdge),
    ]),
    group({ key: "backLigament" }, [
      soft([back.map(put)], HUE.pcl, { key: "band", ...BEHIND }),
      path(P.smooth(back.map(put), true), {
        key: "edge",
        fill: null,
        stroke: HUE.pclEdge,
        width: 0.02,
      }),
    ]),
    group({ key: "shinBone" }, [
      facets([TIBIA_SIDE.map(moved).map(put)], HUE.bone, { key: "body" }),
      rim("edge", TIBIA_SIDE.map(moved).map(put), HUE.boneEdge),
    ]),
    group({ key: "ligament" }, [
      soft(
        is
          ? [
              band(thigh, upper, wide).map(put),
              band(shin, lower, wide).map(put),
            ]
          : [band(thigh, shin, wide).map(put)],
        HUE.acl,
        { key: "band", ...BEHIND },
      ),
      ...(is
        ? [
            strokes(
              [...frays(thigh, upper, wide), ...frays(shin, lower, wide)].map(
                (l) => l.map(put),
              ),
              HUE.acl,
              0.045,
              { key: "frays" },
            ),
          ]
        : []),
    ]),
  ];
}
const ACL_SAID = [
  "The ACL is a band in the middle of the knee, from the back of the thigh bone to the front of the shin bone.",
  "Pushed from behind, the shin bone slides forward a little, and then the ACL holds it.",
  "With the ACL torn, the same push slides it more than twice as far, and the knee can give way.",
] as const;
function acl({ step }: InjuryBuild): Element[] {
  const h = holdAt(step);
  const front = Math.max(...TIBIA_SIDE.map((p) => p[0]));
  const low = -22;
  const from = put([front, low]);
  const to = put([front + h.slide, low]);
  return [
    ...sideKnee(h),
    ...part(
      "push",
      [
        arrow(
          "arrow",
          [put([-52 + h.slide, -22]), put([-33 + h.slide, -22])],
          HUE.push,
          0.12,
        ),
        word("said", "a push", put([-52, -33]), 0.27, "left", HUE.push),
      ],
      ramp(step, 0.05, 0.4),
    ),
    ...part(
      "slid",
      [
        lines(
          [
            [put([front, low + 10]), put([front, low - 14])],
            [
              put([front + h.slide, low + 10]),
              put([front + h.slide, low - 14]),
            ],
          ],
          0.025,
          { key: "marks", stroke: h.torn > 0.2 ? HUE.torn : HUE.whole },
        ),
        lines([[from, to]], 0.09, {
          key: "gap",
          stroke: h.torn > 0.2 ? HUE.torn : HUE.whole,
        }),
        word(
          "said",
          `${h.slide.toFixed(1)} mm`,
          [put([front + SLIDE.torn, 0])[0] + 0.15, from[1] - 0.09],
          0.29,
          "left",
          h.torn > 0.2 ? HUE.torn : HUE.whole,
        ),
      ],
      ramp(step, 0.3, 0.7),
    ),
    ...small("back", ["back"], put([-50, 38]), "left"),
    ...small("front", ["front"], put([40, 38]), "left"),
    ...pointed(
      "thighName",
      "thigh bone",
      put([44, 24]),
      "left",
      put([43, 25]),
      put([25, 25]),
    ),
    ...pointed(
      "aclName",
      h.torn > 0.2 ? "ACL, torn" : "ACL",
      put([44, 10]),
      "left",
      put([43, 11]),
      put([ACL_SIDE.shin[0] + h.slide - 3, 2.4]),
      HUE.acl,
    ),
    ...pointed(
      "shinName",
      "shin bone",
      put([44, -42]),
      "left",
      put([43, -41]),
      put([8 + h.slide, -41]),
    ),
    group({ key: "slides" }, [
      word("name", "How far the shin bone slides", [1.35, 2.1], 0.31, "left"),
      ...barRows(
        [
          {
            key: "whole",
            name: "healthy knees, 338 people",
            n: SLIDE.whole,
            hue: HUE.whole,
            said: `${SLIDE.whole} mm`,
          },
          {
            key: "torn",
            name: "ACL torn, 89 people",
            n: SLIDE.torn,
            hue: HUE.torn,
            said: `${SLIDE.torn.toFixed(1)} mm`,
          },
        ],
        [1.35, 1.2],
        0.33,
        1.05,
      ),
      ...small(
        "how",
        [
          "Averages, under a push of 20 pounds (89",
          "newtons), by a measuring device (Daniel",
          "1985). People differ. It takes training to",
          "measure, and isn't a test to try.",
        ],
        [1.35, -0.55],
      ),
      ...small(
        "twist",
        ["The ACL also steadies the knee when it twists."],
        [1.35, -2.15],
      ),
    ]),
    ...small(
      "note",
      [
        "ACL is short for anterior cruciate ligament. The slide is drawn to scale, on a man's right knee cut down its middle.",
      ],
      [-7.45, -2.9],
    ),
    ...titles("What the ACL does", ACL_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "meniscus" -------------------------------------------------------------------------------------------

const CUT = { at: [-5.35, 0.2] as Vec, k: 0.043 };
const ABOVE = { at: [-0.75, 0.05] as Vec, k: 0.044 };
const onCut = ([x, y]: Vec): Vec => [
  CUT.at[0] + x * CUT.k,
  CUT.at[1] + y * CUT.k,
];
/** The top of the shin bone is seen from above with its inner side on the right, as in the cut. */
export const onTop = ([x, y]: Vec): Vec => [
  ABOVE.at[0] - x * ABOVE.k,
  ABOVE.at[1] + y * ABOVE.k,
];
/** Points along a line, `n` of them, evenly. */
const evenly = (line: readonly Vec[], n: number): Vec[] => {
  const smooth = through(line, 8);
  return Array.from({ length: n }, (_, i): Vec => {
    const at = (i / (n - 1)) * (smooth.length - 1);
    const j = Math.min(smooth.length - 2, Math.floor(at));
    const [a, b] = [smooth[j]!, smooth[j + 1]!];
    return [lerp(a[0], b[0], at - j), lerp(a[1], b[1], at - j)];
  });
};
const RIM = evenly(INNER_RIM, 40);
const EDGE = evenly(INNER_EDGE, 40);
/** The inner meniscus from above with this much gone, from its thin edge out. */
export const crescent = (gone: number): Vec[] => [
  ...RIM,
  ...EDGE.map((p, i): Vec => [
    lerp(p[0], RIM[i]![0], gone),
    lerp(p[1], RIM[i]![1], gone),
  ]).toReversed(),
];
/** The patch that bears the load, seen from above: its area is `area` of 100. */
export const patchAt = (area: number): { at: Vec; r: number } => ({
  at: [-21.5, 0.5],
  r: 13.2 * Math.sqrt(area / 100),
});
const heat = (peak: number): string =>
  mix(HUE.calm, HUE.high, clamp((peak - 100) / 235));
const MENISCUS_SAID = [
  "Each knee has two menisci, wedges of cartilage. They spread the load over a wide patch, and steady the joint.",
  "With the inner third of one trimmed away, the patch is a little smaller and the pressure in it higher.",
  "With all of it gone, a small patch bears the whole load, at more than three times the pressure.",
] as const;
function meniscus({ step }: InjuryBuild): Element[] {
  const l = loadAt(step);
  const k = kneeAt(0);
  const patch = patchAt(l.area);
  // In the cut, the wedge goes from its thin edge out.
  const wedge = k.menisci.inner;
  const [x0, x1] = [
    Math.min(...wedge.map((p) => p[0])),
    Math.max(...wedge.map((p) => p[0])),
  ];
  const cutAt = lerp(x0, x1, l.gone);
  const kept = wedge.map((p): Vec => [Math.max(p[0], cutAt), p[1]]);
  const wide = 8.5 * Math.sqrt(l.area / 100);
  const tall = lerp(5, 15, clamp((l.peak - 100) / 235));
  return [
    group({ key: "cutKnee" }, [
      facets([k.femur.map(onCut), k.tibia.map(onCut)], HUE.bone, {
        key: "body",
      }),
      rim("edge", k.femur.map(onCut), HUE.boneEdge),
      rim("edgeToo", k.tibia.map(onCut), HUE.boneEdge),
      facets(
        k.layers.map((y) => [...y.on, ...y.face.toReversed()].map(onCut)),
        HUE.cartilage,
        { key: "cartilage", ...BEHIND },
      ),
    ]),
    group({ key: "wedges" }, [
      facets(
        [
          k.menisci.outer.map(onCut),
          ...(l.gone > 0.98 ? [] : [kept.map(onCut)]),
        ],
        HUE.meniscus,
        { key: "cut", ...BEHIND },
      ),
    ]),
    group({ key: "pressing" }, [
      ...[-1, -0.5, 0, 0.5, 1].map((u, i) =>
        arrow(
          `a${i}`,
          [onCut([22 + u * wide, 6 + tall]), onCut([22 + u * wide, 3])],
          heat(l.peak),
          0.055,
        ),
      ),
    ]),
    group({ key: "fromAbove" }, [
      facets([through(PLATEAU, 4, true).map(onTop)], HUE.bone, {
        key: "body",
      }),
      rim("edge", through(PLATEAU, 4, true).map(onTop), HUE.boneEdge),
      dots([[...onTop(patch.at), patch.r * ABOVE.k]], heat(l.peak), {
        key: "patch",
        ...BEHIND,
      }),
      facets(
        [
          through(OUTER_MENISCUS, 3, true).map(onTop),
          ...(l.gone > 0.98 ? [] : [crescent(l.gone).map(onTop)]),
        ],
        HUE.meniscus,
        { key: "menisci", ...BEHIND },
      ),
      soft([ACL_ABOVE.map(onTop)], HUE.acl, { key: "ligament", ...BEHIND }),
    ]),
    ...small(
      "cutName",
      ["from the front, cut through"],
      [-5.35, 2.35],
      "center",
    ),
    ...small("topName", ["the shin bone, from above"], [-0.75, 2.35], "center"),
    ...pointed(
      "outerName",
      "outer meniscus",
      [-3.1, -1.75],
      "left",
      [-2.05, -1.5],
      onTop([30, -14]),
    ),
    ...pointed(
      "innerName",
      l.gone > 0.98 ? "inner meniscus, gone" : "inner meniscus",
      [1.9, -1.75],
      "right",
      [0.65, -1.5],
      onTop([-34, -10]),
    ),
    word(
      "patchName",
      "where the load is",
      [-0.75, 1.7],
      0.25,
      "center",
      HUE.torn,
    ),
    group({ key: "measures" }, [
      ...barRows(
        [
          {
            key: "area",
            name: "the size of the patch",
            n: l.area,
            hue: HUE.whole,
            said: `${Math.round(l.area)}`,
          },
          {
            key: "peak",
            name: "the highest pressure in it",
            n: l.peak,
            hue: HUE.torn,
            said: `${Math.round(l.peak)}`,
          },
        ],
        [2.45, 1.75],
        0.0125,
        1.15,
      ),
      ...small(
        "how",
        [
          "100 is with a whole meniscus. In four",
          "knees of people who had died, pressed",
          "with 400 pounds (Baratz 1986): few, and",
          "a first report. Twelve more knees agreed",
          "(Lee 2006).",
        ],
        [2.45, -0.35],
      ),
    ]),
    ...small(
      "note",
      [
        "Cutting one segment all the way across did as much harm as removing it all, so it is best to keep what can be kept (Lee 2006).",
      ],
      [-7.45, -2.9],
    ),
    ...titles("What the menisci do", MENISCUS_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "tears" -----------------------------------------------------------------------------------------------

const CARD = { x: -7.45, w: 4.8, apart: 5.05, y0: -2.95, y1: 2.85 } as const;
const cardAt = (i: number): Box => [
  CARD.x + i * CARD.apart,
  CARD.y0,
  CARD.x + i * CARD.apart + CARD.w,
  CARD.y1,
];
const CARDS = [
  {
    key: "landing",
    name: "The ACL: a landing or a turn",
    says: [
      "Most often no one hits the knee.",
      "The foot is planted, and the body",
      "slows, lands or turns on it. That was",
      `so in ${UNTOUCHED} of 100 torn knees, in 89`,
      "athletes (Boden 2000). A blow to the",
      "knee can tear it too.",
    ],
  },
  {
    key: "twist",
    name: "Meniscus, when young: a twist",
    says: [
      "The knee twists with weight on it,",
      "often in sports. A meniscus can tear",
      "alone, or along with the ACL.",
    ],
  },
  {
    key: "wear",
    name: "Meniscus, when older: wear",
    says: [
      "With age a meniscus wears and",
      "tears more easily. An awkward twist",
      "getting up from a chair can do it.",
    ],
  },
] as const;
const mini =
  ([x, y]: Vec) =>
  ([u, v]: Vec): Vec => [x - (u + 20) * 0.052, y + v * 0.052];
function cardArt(i: number, [x0, , x1, y1]: Box): Element[] {
  const mid: Vec = [(x0 + x1) / 2, y1 - 1.75];
  if (i === 0) {
    const at = ([u, v]: Vec): Vec => [mid[0] + u, y1 - 2.9 + v * 0.84];
    const limb = (key: string, l: readonly Vec[], hue: string, w: number) =>
      lines([l.map(at)], w, { key, stroke: hue });
    return [
      lines([[at([-1.5, -0.02]), at([1.6, -0.02])]], 0.04, {
        key: "ground",
        stroke: HUE.boneEdge,
      }),
      limb(
        "farLeg",
        [
          [-0.05, 1.18],
          [-0.75, 0.86],
          [-1.05, 0.34],
        ],
        "#a9b4c2",
        0.19,
      ),
      limb(
        "leg",
        [
          [0.05, 1.18],
          [0.2, 0.62],
          [0.62, 0.1],
        ],
        HUE.person,
        0.22,
      ),
      limb(
        "foot",
        [
          [0.62, 0.1],
          [0.95, 0.08],
        ],
        HUE.person,
        0.18,
      ),
      limb(
        "body",
        [
          [0, 1.25],
          [-0.22, 1.88],
        ],
        HUE.person,
        0.34,
      ),
      dots([[...at([-0.34, 2.3]), 0.18]], HUE.person, {
        key: "head",
        ...BEHIND,
      }),
      dots([[...at([0.2, 0.62]), 0.13]], HUE.torn, { key: "knee", ...BEHIND }),
      arrow(
        "turns",
        through(
          [
            [0.55, 1.75],
            [0.42, 1.95],
            [0.1, 2.05],
          ].map(([u, v]) => at([u!, v!])),
          5,
        ),
        HUE.push,
        0.06,
      ),
      arrow("knocks", [at([1.0, 0.72]), at([0.42, 0.64])], HUE.push, 0.06),
    ];
  }
  const to = mini([mid[0], y1 - 1.8]);
  const mended = crescent(0).map(to);
  const inner = (u: number, by: number): Vec => {
    const j = Math.round(u * 39);
    return to([
      lerp(EDGE[j]![0], RIM[j]![0], by),
      lerp(EDGE[j]![1], RIM[j]![1], by),
    ]);
  };
  const us = Array.from({ length: 25 }, (_, j) => j / 24);
  return [
    ...(i === 1
      ? [
          facets([mended], HUE.meniscus, { key: "meniscus", ...BEHIND }),
          facets(
            [
              [
                ...us.map((u) => inner(lerp(0.3, 0.85, u), 0.52)),
                ...us
                  .toReversed()
                  .map((u) =>
                    inner(
                      lerp(0.3, 0.85, u),
                      0.52 + 0.3 * u * (1 - u) * 4 * 0.6,
                    ),
                  ),
              ],
            ],
            HUE.torn,
            { key: "tear", ...BEHIND },
          ),
          arrow(
            "turns",
            through(
              Array.from({ length: 7 }, (_, j): Vec => {
                const a = (-0.12 + 0.07 * j) * TAU;
                return [
                  mid[0] + 1.75 + 0.35 * libm.cos(a),
                  y1 - 1.8 + 0.55 * libm.sin(a),
                ];
              }),
              3,
            ),
            HUE.push,
            0.06,
          ),
        ]
      : [
          facets(
            [
              [
                ...us.map((u) => inner(u, 1)),
                ...us
                  .toReversed()
                  .map((u, j) =>
                    inner(
                      u,
                      u > 0.35 && u < 0.95
                        ? 0.16 + 0.2 * (j % 2) + 0.08 * libm.sin(j * 2.1)
                        : 0,
                    ),
                  ),
              ],
            ],
            HUE.meniscus,
            { key: "meniscus", ...BEHIND },
          ),
          strokes(
            [0.42, 0.58, 0.74, 0.88].map((u) => [
              inner(u, 0.3),
              inner(u + 0.02, 0.62),
            ]),
            HUE.torn,
            0.05,
            { key: "tear" },
          ),
        ]),
  ];
}
function tears({ step }: InjuryBuild): Element[] {
  return [
    ...CARDS.map((c, i) => {
      const at = cardAt(i);
      return group({ key: c.key }, [
        ...paper(at),
        word("name", c.name, [at[0] + 0.25, at[3] - 0.42], 0.29, "left", INK),
        // The words never wait for a step: only the picture does.
        ...part("art", cardArt(i, at), lerp(0.3, 1, clamp(step - i + 1))),
        ...small("says", c.says, [at[0] + 0.25, -0.55], "left", INK),
      ]);
    }),
    ...titles(
      "How each one tears",
      "A sudden stop, a landing or a twist can do it, and a worn meniscus needs less.",
    ),
    goNow(),
  ];
}

// ----- "scan" ---------------------------------------------------------------------------------------------------

const SCAN_SAID = [
  "Scans were made of 991 people aged 50 to 90 in one US town, not chosen for having trouble with their knees.",
  "Of 100 who had a tear, 61 had felt no pain, ache or stiffness in that knee for a month.",
] as const;
function scan({ step }: InjuryBuild): Element[] {
  return [
    group({ key: "howMany" }, [
      word(
        "name",
        "Of 100, how many had a torn meniscus",
        [-7.2, 2.35],
        0.29,
        "left",
      ),
      ...barRows(
        SCANNED.groups.map((g, i) => ({
          ...g,
          hue: i === 0 ? HUE.women : HUE.men,
          said: `${g.n}`,
        })),
        [-7.2, 1.45],
        0.05,
        1.2,
        100,
      ),
      ...small(
        "range",
        [
          "The lowest and the highest of the groups by age and sex.",
          "It counts tears and menisci worn away (Englund 2008).",
        ],
        [-7.2, -0.65],
      ),
    ]),
    ...part(
      "unfelt",
      [
        word("name", "Of 100 people with a tear", [1.4, 2.35], 0.29, "left"),
        dots(
          Array.from(
            { length: SCANNED.painless },
            (_, i) =>
              [
                1.55 + (i % 20) * 0.28,
                1.85 - Math.floor(i / 20) * 0.28,
                0.105,
              ] as const,
          ),
          HUE.whole,
          { key: "body" },
        ),
        dots(
          Array.from({ length: 100 - SCANNED.painless }, (_, j) => {
            const i = j + SCANNED.painless;
            return [
              1.55 + (i % 20) * 0.28,
              1.85 - Math.floor(i / 20) * 0.28,
              0.105,
            ] as const;
          }),
          HUE.torn,
          { key: "hurt", ...BEHIND },
        ),
        word(
          "none",
          `${SCANNED.painless} with nothing felt for a month`,
          [1.45, 0.2],
          0.27,
          "left",
          HUE.whole,
        ),
        word(
          "some",
          `${100 - SCANNED.painless} with pain, an ache or stiffness`,
          [1.45, -0.18],
          0.27,
          "left",
          HUE.torn,
        ),
        ...small(
          "so",
          [
            "So a tear on a scan isn't always what",
            "hurts. Whoever examines the knee puts",
            "the scan and the signs together.",
          ],
          [1.45, -0.75],
        ),
      ],
      comes(step, 1),
    ),
    ...small(
      "note",
      [
        "These are older people. It says nothing about a young person whose knee has just been hurt.",
      ],
      [-7.45, -2.6],
    ),
    ...titles("A tear on a scan", SCAN_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "signs" ------------------------------------------------------------------------------------------------------

const SIGNS = [
  {
    key: "aclSigns",
    name: "A torn ACL, more often",
    hue: HUE.acl,
    says: [
      "A pop as it happens",
      "Swells a lot within hours",
      "Hard to go on with the game",
      "Later, gives way, mostly in sports",
    ],
  },
  {
    key: "meniscusSigns",
    name: "A torn meniscus, more often",
    hue: HUE.meniscus,
    says: [
      "Can sometimes go on playing",
      "Swells over hours or days",
      "Catches, clicks or locks",
      "Stiffens over the next days",
    ],
  },
  {
    key: "bothSigns",
    name: "Either one",
    hue: HUE.other,
    says: [
      "Pain and swelling",
      "Hard to bend or straighten",
      "A knee that gives way",
      "And both can tear at once",
    ],
  },
] as const;
function signs({ step }: InjuryBuild): Element[] {
  return [
    ...SIGNS.map((s, i) => {
      const [x0, , x1] = cardAt(i);
      return group({ key: s.key }, [
        ...paper([x0, 0.05, x1, 2.85]),
        bar("stripe", [x0, 2.72, x1, 2.85], s.hue, BEHIND),
        word("name", s.name, [x0 + 0.25, 2.25], 0.3, "left", INK),
        ...s.says.map((t, j) =>
          word(`says${j}`, t, [x0 + 0.25, 1.72 - j * 0.43], 0.26, "left", INK),
        ),
      ]);
    }),
    group({ key: "exam" }, [
      word(
        "name",
        "What only an examination can tell",
        [-7.45, -0.55],
        0.31,
        "left",
        HUE.whole,
      ),
      ...small(
        "says",
        [
          "Which one it is, and whether it is both. The signs overlap, and a sprain can feel the same.",
          "Someone trained compares the hurt knee with the other one. An X-ray is for a broken bone, and shows no tear.",
          "A scan (MRI) shows the ligaments and the menisci, and is often made to be sure or to look for more.",
        ],
        [-7.45, -1.05],
        "left",
        HUE.said,
        0.27,
      ),
      ...(step > 0.4
        ? part(
            "mark",
            [
              lines(
                [
                  [
                    [-7.6, -0.3],
                    [-7.6, -1.85],
                  ],
                ],
                0.08,
                { key: "line", stroke: HUE.whole },
              ),
            ],
            comes(step, 1),
          )
        : []),
    ]),
    ...small(
      "note",
      [
        "From MedlinePlus, the American Academy of Orthopaedic Surgeons and the NHS. No one has to have them all.",
      ],
      [-7.45, -2.6],
    ),
    ...titles(
      "What it feels like",
      step > 0.5
        ? "Signs point one way or the other, and don't settle it."
        : "Some signs come more often with one than with the other.",
    ),
    goNow(),
  ];
}

// ----- "help" --------------------------------------------------------------------------------------------------------

const TIERS = [
  {
    key: "cantWait",
    name: "1  To an emergency room, now",
    hue: HUE.now,
    says: [
      "The knee has moved out of place, changed shape or points at an odd angle",
      "Tingling, or no feeling, in the knee, leg or toes",
      "A foot that is cool and blue after a knee injury",
    ],
  },
  {
    key: "urgent",
    name: "2  Urgent care, the same day",
    hue: HUE.soon,
    says: [
      "Very bad pain after a fall or an injury, or you can't walk or put weight on it",
      "The leg can't bend or straighten",
      "The skin around the knee is swollen and hot, or the pain comes with a fever or shivering",
    ],
  },
  {
    key: "doctor",
    name: "3  See a doctor",
    hue: HUE.see,
    says: [
      "Pain that stops usual activities or sleep, gets worse or keeps coming back",
      "No better after care at home, or stiff for more than 30 minutes after waking",
    ],
  },
] as const;
const TIER_Y = [
  [0.98, 2.85],
  [-0.99, 0.85],
  [-2.58, -1.12],
] as const;
function help({ step }: InjuryBuild): Element[] {
  return [
    ...TIERS.map((t, i) => {
      const [y0, y1] = TIER_Y[i]!;
      const on = clamp(1 - Math.abs(step - i));
      return group({ key: t.key }, [
        ...paper(
          [-7.45, y0, 7.45, y1],
          mix(HUE.cardRim, t.hue, on),
          lerp(0.03, 0.08, on),
        ),
        bar("stripe", [-7.45, y0, -7.2, y1], t.hue, BEHIND),
        word("name", t.name, [-6.95, y1 - 0.43], 0.33, "left", t.hue),
        ...t.says.map((s, j) =>
          word(`says${j}`, s, [-6.55, y1 - 0.87 - j * 0.4], 0.28, "left", INK),
        ),
      ]);
    }),
    ...small(
      "note",
      [
        "By the NHS's list for a torn meniscus (September 2026), and MedlinePlus's for a torn ACL. What it is can be settled after.",
      ],
      [-7.45, -2.9],
    ),
    ...titles(
      "When to get help for a hurt knee",
      "The most urgent first. Someone else should drive.",
    ),
    goNow(),
  ];
}

// ----- "care" ---------------------------------------------------------------------------------------------------------

const CARE_SAID = [
  "For the ACL, trials compared exercise first, with an operation later if needed, with an early operation.",
  "For a meniscus, trials compared an operation with a sham one, or with exercise.",
] as const;
function care({ step }: InjuryBuild): Element[] {
  return [
    ...part(
      "aclTrials",
      [
        word(
          "name",
          "Of 100 who began with exercise under a physical therapist, how many had the operation later",
          [-7.45, 2.65],
          0.27,
          "left",
          HUE.acl,
        ),
        ...ACL_TRIALS.flatMap((t, i) => {
          const y = 1.95 - i * 1.55;
          return [
            word(`${t.key}Who`, t.who, [-7.45, y + 0.2], 0.27, "left"),
            bar(
              `${t.key}Whole`,
              [-7.45, y - 0.35, -2.45, y + 0.02],
              HUE.track,
              BEHIND,
            ),
            bar(
              t.key,
              [-7.45, y - 0.35, -7.45 + t.later * 0.05, y + 0.02],
              HUE.acl,
            ),
            word(
              `${t.key}N`,
              `${t.later}`,
              [-2.3, y - 0.24],
              0.27,
              "left",
              HUE.acl,
            ),
            word(`${t.key}Found`, t.found, [-7.45, y - 0.72], 0.25, "left"),
          ];
        }),
        ...small(
          "note",
          [
            "The operation puts a new band where the ACL was, most often from the person's own tendon. Whoever treats the",
            "knee weighs its other injuries, the sport someone wants to go back to, and whether it gives way.",
          ],
          [-7.45, -2.56],
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "meniscusTrials",
      [
        ...MENISCUS_TRIALS.flatMap((t, i) => {
          const y = 2.1 - i * 2.15;
          const per = 5 / t.of;
          return [
            word(`${t.key}Who`, t.who, [-7.45, y + 0.45], 0.27, "left"),
            ...t.groups.flatMap((g, j) => {
              const at = y - j * 0.5;
              const hue = j === 0 ? HUE.men : HUE.whole;
              return [
                word(
                  `${t.key}${g.key}Name`,
                  g.name,
                  [-5.05, at - 0.12],
                  0.25,
                  "right",
                ),
                bar(g.key, [-4.9, at - 0.2, -4.9 + g.n * per, at + 0.16], hue),
                word(
                  `${t.key}${g.key}N`,
                  g.n.toFixed(1),
                  [-4.9 + g.n * per + 0.12, at - 0.11],
                  0.27,
                  "left",
                  hue,
                ),
              ];
            }),
            word(`${t.key}Said`, t.said, [-4.9, y - 0.98], 0.25, "left"),
          ];
        }),
        ...small(
          "finlandSo",
          [
            "Trimming a worn meniscus did no better than an",
            "operation in which nothing was trimmed. In Norway,",
            "140 adults, average age 50, with worn tears did as",
            "well after 2 years with 12 weeks of exercise as with",
            "trimming (Kise 2016). 19 of 100 changed to surgery.",
          ],
          [0.95, 2.1],
        ),
        ...small(
          "denmarkSo",
          [
            "The difference was too unsure to call. 26 of 100",
            "who began with exercise had an operation later.",
          ],
          [0.95, -0.1],
        ),
        ...small(
          "note",
          [
            "A tear near the outer rim, which has a good blood supply, may heal or be stitched. The inner part has little, so it is",
            "trimmed if it keeps giving trouble. The two trials drawn are of different people, and their bars can't be compared.",
          ],
          [-7.45, -2.4],
        ),
      ],
      turn(step, 1),
    ),
    ...titles(
      "What is done, and what the trials found",
      CARE_SAID[saidAt(step)]!,
    ),
    goNow(),
  ];
}

// ----- "sport" ---------------------------------------------------------------------------------------------------------

const SPORT_SAID = [
  "Of 100 people who had an ACL operation, how many went back to sports",
  "Of 100 people who had an ACL operation, how many tore an ACL again, in that knee or the other",
] as const;
function sport({ step }: InjuryBuild): Element[] {
  return [
    ...part(
      "goBack",
      [
        ...barRows(
          BACK.map((b) => ({ ...b, hue: HUE.whole, said: `${b.n}` })),
          [-7.45, 2.0],
          0.062,
          1.15,
          100,
        ),
        ...small(
          "whom",
          ["7,556 people in 69 studies (Ardern 2014)."],
          [-7.45, -0.85],
        ),
        ...small(
          "time",
          [
            "How long it takes",
            "After an ACL operation, several months",
            "or more (NHS). In 106 people from sports",
            "with quick turns, every month of waiting,",
            "up to nine, went with about half as many",
            "new knee injuries (Grindem 2016).",
            "After a meniscus is stitched, 3 to 6 months.",
            "After it is trimmed, 3 to 6 weeks (American",
            "Academy of Orthopaedic Surgeons).",
          ],
          [0.75, 2.2],
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "tornAgain",
      [
        ...barRows(
          AGAIN.map((b) => ({ ...b, hue: HUE.torn, said: `${b.n}` })),
          [-7.45, 2.0],
          0.062,
          1.15,
          100,
        ),
        ...small(
          "whom",
          ["19 studies together (Wiggins 2016)."],
          [-7.45, -0.85],
        ),
        ...small(
          "which",
          [
            "Of the 15, about 7 tore the new ligament",
            "and 8 the ACL of the other knee.",
            "These are groups of people, and no one's",
            "own chance. Those who go back to sports",
            "with quick turns tear it more often than",
            "those who don't.",
          ],
          [0.75, 2.2],
        ),
      ],
      turn(step, 1),
    ),
    ...small(
      "note",
      [
        "When to go back is up to the person and whoever treats the knee. In studies, about half of those with either tear had arthritis",
        "in that knee 10 to 20 years later (Lohmander 2007).",
      ],
      [-7.45, -2.4],
    ),
    ...titles("Back to sports", SPORT_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "prevent" ----------------------------------------------------------------------------------------------------------

const PREVENT_SAID = [
  "A 15-minute warm-up twice a week, for balance, core strength and knee control: did fewer girls tear an ACL?",
  "Eight reviews together: the odds of a tear with such a program, if they are 100 without it",
] as const;
function prevent({ step }: InjuryBuild): Element[] {
  return [
    ...part(
      "season",
      [
        ...SEASON.flatMap((g, i) => {
          const y = 1.75 - i * 1.5;
          const hue = i === 0 ? HUE.whole : HUE.torn;
          return [
            word(`${g.key}Name`, g.name, [-7.45, y + 0.45], 0.29, "left", hue),
            dots(
              Array.from(
                { length: g.tore },
                (_, j) => [-7.28 + j * 0.42, y, 0.16] as const,
              ),
              hue,
              { key: g.key },
            ),
            word(
              `${g.key}N`,
              `${g.tore} of ${g.of.toLocaleString("en-US")} players, or ${((1000 * g.tore) / g.of).toFixed(1)} of 1,000`,
              [-7.45, y - 0.55],
              0.27,
              "left",
              hue,
            ),
          ];
        }),
        ...small(
          "whom",
          [
            "One season of girls' soccer in Sweden,",
            "players aged 12 to 17, in 230 clubs. Which",
            "clubs did the warm-up was drawn by lot",
            "(Waldén 2012).",
            "Tears were few in both groups, so how",
            "large the difference is stays unsure.",
          ],
          [1.4, 2.2],
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "reviews",
      [
        ...barRows(
          REVIEWS.map((b) => ({ ...b, hue: HUE.whole, said: `${b.n}` })),
          [-7.45, 1.85],
          0.062,
          1.25,
          100,
        ),
        ...small(
          "whom",
          [
            "Six of the eight reviews were of",
            "female athletes only. There was too",
            "little to say how well it works for",
            "males (Webster 2018).",
          ],
          [1.4, 2.0],
        ),
      ],
      turn(step, 1),
    ),
    ...small(
      "note",
      [
        "A coach or a physical therapist can teach such a program. This shows what was tried, and isn't one to follow.",
      ],
      [-7.45, -2.4],
    ),
    ...titles("Can it be prevented?", PREVENT_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<InjuryView, (b: InjuryBuild) => readonly Element[]>
> = { acl, meniscus, tears, scan, signs, help, care, sport, prevent };
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<InjuryView, readonly string[]>> = {
  acl: ["thighBone", "shinBone"],
  meniscus: ["cutKnee", "fromAbove"],
  tears: CARDS.map((c) => c.key),
  scan: ["howMany", "unfelt"],
  signs: SIGNS.map((s) => s.key),
  help: TIERS.map((t) => t.key),
  care: ["aclTrials", "meniscusTrials"],
  sport: ["goBack", "tornAgain"],
  prevent: ["season", "reviews"],
};
const INKED = [
  "body",
  "paper",
  "women",
  "men",
  ...ACL_TRIALS.map((t) => t.key),
  ...MENISCUS_TRIALS.flatMap((t) => t.groups.map((g) => g.key)),
  ...BACK.map((b) => b.key),
  ...AGAIN.map((b) => b.key),
  ...SEASON.map((b) => b.key),
  ...REVIEWS.map((b) => b.key),
];
export const drawKneeInjuries = (b: InjuryBuild): Element[] => [
  group(
    { key: "injuriesDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const INJURY_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.65, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function injuryAnchors(b: InjuryBuild): Record<string, Vec> {
  const h = holdAt(b.step);
  const top = (i: number): Vec => {
    const [x0, , x1, y1] = cardAt(i);
    return [(x0 + x1) / 2, y1];
  };
  const all: Readonly<Record<InjuryView, Record<string, Vec>>> = {
    acl: {
      thighBone: put([12, 32]),
      shinBone: put([4 + h.slide, -30]),
      ligament: put([
        lerp(ACL_SIDE.shin[0], ACL_SIDE.thigh[0], 0.2) + h.slide,
        lerp(ACL_SIDE.shin[1], ACL_SIDE.thigh[1], 0.2),
      ]),
      backLigament: put([-24, 2]),
      push: put([-42 + h.slide, -22]),
      slides: [1.4, 1.2],
      slid: put([29 + h.slide, -22]),
    },
    meniscus: {
      cutKnee: onCut([0, 26]),
      wedges: onCut([-38, -2]),
      pressing: onCut([22, 12]),
      fromAbove: onTop([10, 28]),
      measures: [2.5, 1.75],
    },
    tears: Object.fromEntries(
      CARDS.map((c, i): [string, Vec] => [c.key, top(i)]),
    ),
    scan: { howMany: [-7.1, 1.45], unfelt: [1.55, 1.85] },
    signs: {
      ...Object.fromEntries(
        SIGNS.map((s, i): [string, Vec] => [s.key, top(i)]),
      ),
      exam: [-7.45, -0.45],
    },
    help: Object.fromEntries(
      TIERS.map((t, i): [string, Vec] => [t.key, [-7.3, TIER_Y[i]![1] - 0.4]]),
    ),
    care: { aclTrials: [-7.4, 1.8], meniscusTrials: [-4.8, 2.1] },
    sport: { goBack: [-7.4, 2.0], tornAgain: [-7.4, 2.0] },
    prevent: { season: [-7.28, 1.75], reviews: [-7.4, 1.85] },
  };
  const here = drawnKeys(drawKneeInjuries({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([key]) => here.has(key)),
  );
}

const IN = (view: InjuryView): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  thighBone: `${IN("acl")}, the default`,
  shinBone: `${IN("acl")}, the default`,
  ligament: `${IN("acl")}, the default`,
  backLigament: `${IN("acl")}, the default`,
  push: `${IN("acl")} from step 1`,
  slid: `${IN("acl")} from step 1`,
  slides: `${IN("acl")}, the default`,
  cutKnee: IN("meniscus"),
  wedges: IN("meniscus"),
  pressing: IN("meniscus"),
  fromAbove: IN("meniscus"),
  measures: IN("meniscus"),
  landing: IN("tears"),
  twist: IN("tears"),
  wear: IN("tears"),
  howMany: IN("scan"),
  unfelt: `${IN("scan")} at step 1`,
  aclSigns: IN("signs"),
  meniscusSigns: IN("signs"),
  bothSigns: IN("signs"),
  exam: IN("signs"),
  cantWait: IN("help"),
  urgent: IN("help"),
  doctor: IN("help"),
  aclTrials: `${IN("care")} at step 0`,
  meniscusTrials: `${IN("care")} at step 1`,
  goBack: `${IN("sport")} at step 0`,
  tornAgain: `${IN("sport")} at step 1`,
  season: `${IN("prevent")} at step 0`,
  reviews: `${IN("prevent")} at step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "acl" what the ACL does, and the knee without it; "meniscus" what the menisci do, and the load without one; "tears" how each tears; "scan" how many people have a torn meniscus and feel nothing; "signs" what each feels like, and what only an examination can tell; "help" when to get help, the most urgent first; "care" what the trials of exercise and operations found; "sport" how many go back to sports, and tear it again; "prevent" what warm-up programs did. */
  shows: z.enum(INJURY_VIEWS).default("acl"),
  /** "acl": 0 at rest, 1 pushed, the ACL holding, 2 the ACL torn. "meniscus": 0 whole, 1 its inner third trimmed, 2 gone. "tears": 0 the ACL, 1 a meniscus when young, 2 when older. "scan": 0 how many have a tear, 1 how many of those feel nothing. "signs": 0 the signs, 1 the examination. "help": 0 an emergency, 1 urgent, 2 a doctor. "care": 0 the ACL, 1 a meniscus. "sport": 0 back to it, 1 torn again. "prevent": 0 one trial, 1 the reviews together. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): InjuryBuild {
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

export const KneeInjuries = component({
  describe:
    "A torn ACL and a torn meniscus: what each part of the knee does, how each tears, what it feels like, when to get help, and what trials of exercise, operations and prevention found.",
  props,
  presets: "asset",
  render: (p: Props) => drawKneeInjuries(buildOf(p)),
  anchors: (p: Props) => injuryAnchors(buildOf(p)),
  bounds: () => INJURY_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawKneeInjuries(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
