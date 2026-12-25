/**
 * What a colonoscopy looks at (notebooks/assets.md, "What a colonoscopy
 * looks at"): a thin tube with a light and a camera led round the large
 * intestine, what the camera sees from where it is, and a polyp taken off.
 *
 * `course` is the one clock. It gives the place of the tube's tip along the
 * bowel's middle line, and both pictures read that place: the map draws the
 * tube as far as it, and the camera's view is drawn from it, looking on
 * along the same line at the same folds, each as large as its distance
 * makes it. So the view can only be of the place where the tip is.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  closedAll,
  dist,
  facets,
  hoops,
  dots,
  ribbon,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const COLONOSCOPY_VIEWS = ["looking", "polyp", "not empty"] as const;
export type ColonoscopyView = (typeof COLONOSCOPY_VIEWS)[number];

/** Where the tip is at each whole count: in to 5, and out again to 10. */
export const COLONOSCOPY_COURSE: readonly string[] = [
  "in the rectum, on the way in",
  "in the sigmoid colon",
  "in the descending colon",
  "in the transverse colon",
  "in the ascending colon",
  "in the cecum, where the small intestine joins: as far as it goes",
  "in the ascending colon, on the way out",
  "in the transverse colon, on the way out",
  "in the descending colon, on the way out, a polyp just ahead",
  "in the sigmoid colon, on the way out",
  "in the rectum, on the way out",
];
export const COURSE_LAST = COLONOSCOPY_COURSE.length - 1;
export const TURN = 5;
export const LOOP_STEPS: readonly string[] = [
  "a polyp on the lining",
  "a wire loop has come down the tube, and opens",
  "the loop is round the polyp",
  "the loop is drawn tight, and the polyp is off",
  "the polyp has gone up the tube, to be looked at in a lab",
];
export const LOOP_LAST = LOOP_STEPS.length - 1;

export interface ColonoscopyBuild {
  readonly shows: ColonoscopyView;
  readonly course: number;
  readonly loop: number;
  readonly outline?: string | undefined;
}

const HUE = {
  body: "#e9ddd2",
  bodyEdge: "#cdbbab",
  wall: "#cf948b",
  lining: "#efbbb0",
  looked: "#fdeae2",
  lookedEdge: "#2c8c8a",
  fold: "#d99f95",
  small: "#e3b9a8",
  smallIn: "#f1d6c8",
  near: "#f4bcb0",
  deep: "#8b4a4c",
  lip: "#f5cbb0",
  opening: "#a4625c",
  polyp: "#cf6f78",
  polypLit: "#e9a3a4",
  polypEdge: "#a9525d",
  after: "#f8d9cd",
  tube: "#3c4a57",
  tubeLit: "#6d7f8e",
  metal: "#c9d2d8",
  lens: "#1f2a33",
  light: "#ffe9a8",
  wire: "#5d6b76",
  wireLit: "#eef2f4",
  accent: "#2c8c8a",
  cloudy: "#cbb387",
  cloudyDeep: "#b79d70",
  jar: "#dfe9ec",
  jarEdge: "#8fa5ad",
  lid: "#7f97a1",
  said: "#6f6a66",
} as const;

// ----- The bowel -------------------------------------------------------------------------------------

/** The map's units to a centimeter. */
export const CM = 0.128;
/**
 * The bowel's middle line from the way in, in the picture's units, seen
 * from the front: the person's left is on the right.
 */
const RECTUM: readonly Vec[] = [
  [-4.3, -3.06],
  [-4.26, -2.78],
  [-4.36, -2.46],
];
const SIGMOID: readonly Vec[] = [
  [-4.75, -2.16],
  [-5.13, -1.72],
  [-4.98, -1.2],
  [-4.4, -1.06],
  [-3.88, -1.44],
  [-3.42, -1.9],
  [-2.86, -1.72],
];
const DESCENDING: readonly Vec[] = [
  [-2.62, -1.05],
  [-2.56, -0.2],
  [-2.53, 0.8],
  [-2.55, 1.62],
];
const TRANSVERSE: readonly Vec[] = [
  [-2.84, 2.03],
  [-3.24, 1.7],
  [-3.7, 1.02],
  [-4.36, 0.72],
  [-5.04, 0.96],
  [-5.6, 1.5],
];
const ASCENDING: readonly Vec[] = [
  [-5.98, 1.5],
  [-6.12, 1.0],
  [-6.1, 0.3],
  [-6.1, -0.42],
];
const CECUM: readonly Vec[] = [
  [-6.1, -0.72],
  [-6.08, -1.12],
];
export const PLACES = [
  "rectum",
  "sigmoid colon",
  "descending colon",
  "transverse colon",
  "ascending colon",
  "cecum",
] as const;
export type Place = (typeof PLACES)[number];

const PER = 24;
const LINE: readonly Vec[] = through(
  [...RECTUM, ...SIGMOID, ...DESCENDING, ...TRANSVERSE, ...ASCENDING, ...CECUM],
  PER,
);
/** How far along the line each of its points is. */
const FAR: readonly number[] = LINE.reduce<number[]>(
  (all, p, i) => [...all, i === 0 ? 0 : all[i - 1]! + dist(LINE[i - 1]!, p)],
  [],
);
export const LENGTH = FAR.at(-1)!;
/** The point of the bowel's middle `s` along it. */
export function middleAt(s: number): Vec {
  let a = 0;
  let b = FAR.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (FAR[m]! <= s) {
      a = m;
    } else {
      b = m;
    }
  }
  const t = clamp((s - FAR[a]!) / (FAR[b]! - FAR[a]! || 1));
  return [lerp(LINE[a]![0], LINE[b]![0], t), lerp(LINE[a]![1], LINE[b]![1], t)];
}
const unit = (v: Vec): Vec => {
  const d = dist([0, 0], v) || 1;
  return [v[0] / d, v[1] / d];
};
const towards = (a: Vec, b: Vec): Vec => unit([b[0] - a[0], b[1] - a[1]]);
/** The way on along the bowel at `s`, toward its far end. */
const onward = (s: number): Vec =>
  towards(
    middleAt(Math.max(0, s - 0.03)),
    middleAt(Math.min(LENGTH, s + 0.03)),
  );
/** To the camera's right, looking `f` along the page, up being out of it. */
const rightOf = (f: Vec): Vec => [f[1], -f[0]];

/** Where the cecum is named from, just above where the small intestine comes in. */
const NAMES_FROM = LENGTH - 0.86;
/** Where each place ends: halfway between its last point and the next's first. */
const ENDS: readonly number[] = (() => {
  const counts = [RECTUM, SIGMOID, DESCENDING, TRANSVERSE, ASCENDING, CECUM];
  let n = 0;
  return counts.map((l, i) => {
    n += l.length;
    return i === counts.length - 1 ? LENGTH : FAR[Math.round((n - 0.5) * PER)]!;
  });
})();
/** The cecum is named from just above it, once the camera has it in view. */
export const placeAt = (s: number): Place =>
  PLACES[
    Math.max(
      0,
      ENDS.findIndex((e, i) => s <= (i === 4 ? NAMES_FROM : e)),
    )
  ]!;
/** The end of each place and where it begins. */
export const spanOf = (place: Place): readonly [number, number] => {
  const i = PLACES.indexOf(place);
  return [i === 0 ? 0 : ENDS[i - 1]!, ENDS[i]!];
};

/** How wide the bowel is in each place, in millimeters across. */
export const ACROSS_MM: Readonly<Record<Place, number>> = {
  rectum: 36,
  "sigmoid colon": 26,
  "descending colon": 33,
  "transverse colon": 37,
  "ascending colon": 45,
  cecum: 44,
};
/** Half the bowel's width at `s`, one place's passing into the next's. */
export function halfAt(s: number): number {
  const half = (p: Place): number => (ACROSS_MM[p] / 20) * CM;
  let h = half(PLACES[0]);
  for (const [i, p] of PLACES.entries()) {
    if (i > 0) {
      const e = ENDS[i - 1]!;
      h = lerp(h, half(p), eased(s, e - 0.25, e + 0.25));
    }
  }
  return h;
}

// ----- What is on its wall ---------------------------------------------------------------------------

/** A fold of the lining: where, which side it stands in from, and whether on three sides. */
export interface Fold {
  readonly s: number;
  readonly from: number;
  readonly three: boolean;
}
const uneven = (i: number, k: number): number => {
  const x = ((i * 7919 + k * 104729 + 13) * 48271) % 2147483647;
  return (x / 2147483647) * 2 - 1;
};
/** Where the small intestine comes in, and how far the tip goes. */
export const JOINS = LENGTH - 0.46;
export const FARTHEST = LENGTH - 0.8;
/** The fold the polyp is just behind, and the polyp. */
const HIDING = ((): number => spanOf("descending colon")[0] + 1.62)();
export const POLYP = {
  s: HIDING + 0.05,
  /** Round the wall from the camera's right, counterclockwise. */
  round: -0.62,
  /** How high it stands, and half its width, in millimeters. */
  tall: 6,
  half: 3.5,
} as const;

export const FOLDS: readonly Fold[] = (() => {
  const out: Fold[] = [];
  const [, rectum] = spanOf("rectum");
  // The rectum has three, set wide apart.
  for (let i = 0; i < 3; i++) {
    out.push({
      s: rectum * (0.4 + 0.27 * i),
      from: i % 2 === 0 ? Math.PI - 0.3 : 0.3,
      three: false,
    });
  }
  let i = 3;
  for (let s = rectum + 0.24; s < JOINS - 0.12; s += 0.3) {
    const at = s + 0.05 * uneven(i, 1);
    if (Math.abs(at - HIDING) > 0.17) {
      out.push({
        s: at,
        from: (i * TAU) / 3 + 0.5 * uneven(i, 2),
        three: placeAt(at) === "transverse colon",
      });
    }
    i++;
  }
  out.push({ s: HIDING, from: POLYP.round, three: false });
  return out.sort((a, b) => a.s - b.s);
})();

// ----- When ------------------------------------------------------------------------------------------

const midOf = (p: Place): number => {
  const [a, b] = spanOf(p);
  return (a + b) / 2;
};
const STOPS: readonly number[] = [
  0.3,
  midOf("sigmoid colon"),
  POLYP.s - 0.25,
  midOf("transverse colon"),
  midOf("ascending colon"),
  FARTHEST,
];
/** How far along the bowel the tip is. */
export function tipAt(course: number): number {
  const c = course <= TURN ? course : COURSE_LAST - course;
  const i = Math.min(Math.floor(c), STOPS.length - 2);
  return lerp(STOPS[i]!, STOPS[i + 1]!, c - i);
}
/** How far the gas has opened the folds: more for the way out. */
export const openAt = (course: number): number =>
  eased(course, TURN, TURN + 0.6);

// ----- The camera's view ---------------------------------------------------------------------------------

export const EYE: { readonly at: Vec; readonly r: number } = {
  at: [3.75, -0.14],
  r: 2.72,
};
/** What the camera sees to the edge of its view: 55 degrees off its middle. */
const WIDE = 1.43;
export const FOCUS = EYE.r / WIDE;
/** How far on it sees before the light gives out. */
const SIGHT = 2.6;
/** The bowel between its folds is drawn in rounds, this far apart. */
export const ROUND = 0.13;
const SIDES = 64;

/** A place ahead of the camera: how far on, how far to its right, how much it faces it. */
interface Ahead {
  readonly on: number;
  readonly right: number;
  readonly facing: number;
}
interface Camera {
  readonly s: number;
  readonly at: Vec;
  readonly looks: Vec;
}
/** The camera at `s`, turned, as its tip is steered, to the middle of the bowel just ahead. */
export function cameraAt(s: number): Camera {
  const at = middleAt(s);
  return { s, at, looks: towards(at, middleAt(Math.min(LENGTH, s + 0.34))) };
}
export function aheadOf(c: Camera, s: number): Ahead {
  const p = middleAt(s);
  const d: Vec = [p[0] - c.at[0], p[1] - c.at[1]];
  const r = rightOf(c.looks);
  const t = onward(s);
  return {
    on: d[0] * c.looks[0] + d[1] * c.looks[1],
    right: d[0] * r[0] + d[1] * r[1],
    facing: t[0] * c.looks[0] + t[1] * c.looks[1],
  };
}
/** A point across the bowel, seen from the camera. */
const seen = (a: Ahead, [x, y]: Vec): Vec => [
  EYE.at[0] + ((a.right + x * a.facing) * FOCUS) / a.on,
  EYE.at[1] + (y * FOCUS) / a.on,
];

/** What is common to a shape and a window with no hollow in it. */
export function within(shape: readonly Vec[], window: readonly Vec[]): Vec[] {
  let out = [...shape];
  for (let i = 0; i < window.length && out.length > 0; i++) {
    const a = window[i]!;
    const b = window[(i + 1) % window.length]!;
    const side = (p: Vec): number =>
      (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const next: Vec[] = [];
    for (let k = 0; k < out.length; k++) {
      const p = out[k]!;
      const q = out[(k + 1) % out.length]!;
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) {
        next.push(p);
      }
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        next.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]);
      }
    }
    out = next;
  }
  return out;
}
const around = Array.from({ length: SIDES }, (_, i) =>
  spoke([0, 0], 1, (TAU * i) / SIDES),
);
export const RIM: readonly Vec[] = around.map((p) => [
  EYE.at[0] + p[0] * EYE.r,
  EYE.at[1] + p[1] * EYE.r,
]);

/** How far out from the middle a big circle reaches toward `p`, its own middle at `c`. */
const reach = (p: Vec, c: Vec, r: number): number => {
  const along = p[0] * c[0] + p[1] * c[1];
  const off = c[0] * c[0] + c[1] * c[1] - along * along;
  return along + Math.sqrt(Math.max(0, r * r - off));
};
/** What a fold leaves open, across the bowel. */
export function openingOf(f: Fold, half: number, open: number): Vec[] {
  const left = f.three ? lerp(0.5, 0.68, open) : lerp(0.36, 0.76, open);
  const r = f.three ? 2.1 : 1.3;
  const sides = f.three ? [0, 1, 2] : [0];
  return around.map((p) => {
    let out = 0.96;
    for (const k of sides) {
      const c = spoke([0, 0], left - r, f.from + (TAU * k) / 3);
      out = Math.min(out, reach(p, c, r));
    }
    return [p[0] * out * half, p[1] * out * half];
  });
}
const lit = (on: number): string =>
  mix(HUE.near, HUE.deep, eased(on, 0.1, SIGHT * 0.66));

/** The polyp as the camera sees it: its middle, its size, and whether it is ahead. */
interface Seen {
  readonly at: Vec;
  readonly r: number;
  readonly foot: Vec;
}
const mm = CM / 10;
export function polypSeen(c: Camera): Seen | undefined {
  const a = aheadOf(c, POLYP.s);
  if (a.on < 0.06 || POLYP.s - c.s > SIGHT) {
    return undefined;
  }
  const half = halfAt(POLYP.s);
  const at = (d: number): Vec => seen(a, spoke([0, 0], d, POLYP.round));
  return {
    at: at(half - (POLYP.tall - POLYP.half) * mm),
    r: (POLYP.half * mm * FOCUS) / a.on,
    foot: at(half),
  };
}
const round = (c: Vec, r: number, n = 28): Vec[] =>
  Array.from({ length: n }, (_, i) => spoke(c, r, (TAU * i) / n));

function polypOf(p: Seen, window: readonly Vec[]): Element[] {
  const show = (key: string, l: readonly Vec[], fill: string): Element[] => {
    const v = within(l, window);
    return v.length < 3 ? [] : [facets([v], fill, { key })];
  };
  const up = towards(p.foot, p.at);
  const side: Vec = [-up[1], up[0]];
  const neck: Vec[] = [
    add(p.foot, [side[0] * -p.r * 0.95, side[1] * -p.r * 0.95]),
    add(p.foot, [side[0] * p.r * 0.95, side[1] * p.r * 0.95]),
    add(p.at, [side[0] * p.r * 0.8, side[1] * p.r * 0.8]),
    add(p.at, [side[0] * -p.r * 0.8, side[1] * -p.r * 0.8]),
  ];
  return [
    ...show("edge", round(p.at, p.r * 1.1), HUE.polypEdge),
    ...show("neck", neck, HUE.polyp),
    ...show("body", round(p.at, p.r), HUE.polyp),
    ...show(
      "shine",
      round(add(p.at, [-0.28 * p.r, 0.32 * p.r]), p.r * 0.36, 16),
      HUE.polypLit,
    ),
  ];
}
/** What the camera sees, and how much of the polyp and of the joining place. */
interface Sight {
  readonly wall: Element[];
  readonly polyp: Element[];
  readonly after: Element[];
  readonly joins: Element[];
  readonly polypShown: readonly Vec[];
  readonly afterShown: readonly Vec[];
  readonly joinsShown: readonly Vec[];
}
/** The bowel from the camera, nearest first, each stretch seen through the last. */
function bowelSeen(course: number, loop: number): Sight {
  const cam = cameraAt(tipAt(course));
  const open = openAt(course);
  const wall: Element[] = [facets([RIM], lit(0.1), { key: "near" })];
  const things: { -readonly [K in Exclude<keyof Sight, "wall">]: Sight[K] } = {
    polyp: [],
    after: [],
    joins: [],
    polypShown: [],
    afterShown: [],
    joinsShown: [],
  };
  // The bowel between its folds, in steps, so the light falls off evenly.
  const rounds = Array.from(
    { length: Math.ceil(LENGTH / ROUND) },
    (_, i) => ({ s: i * ROUND, i, fold: undefined }) as const,
  );
  const all = [...rounds, ...FOLDS.map((fold, i) => ({ s: fold.s, i, fold }))]
    .filter(({ s }) => s > cam.s + 0.02 && s < cam.s + SIGHT)
    .sort((a, b) => a.s - b.s);
  let window: Vec[] = [...RIM];
  let polyp = false;
  let joins = false;
  let shut = false;
  const passing = (s: number): void => {
    if (!polyp && s > POLYP.s) {
      polyp = true;
      const p = polypSeen(cam);
      if (p !== undefined && cam.s < POLYP.s) {
        if (loop < LOOP_LAST - 1) {
          things.polyp = polypOf(p, window);
          things.polypShown = within(round(p.at, p.r), window);
        } else {
          const l = within(round(p.foot, p.r * 0.95), window);
          things.afterShown = l;
          things.after =
            l.length < 3 ? [] : [facets([l], HUE.after, { key: "body" })];
        }
      }
    }
    if (!joins && s > JOINS) {
      joins = true;
      const lips = joiningSeen(cam, window);
      things.joins = lips.els;
      things.joinsShown = lips.shown;
    }
  };
  for (const { s, i, fold } of all) {
    const a = aheadOf(cam, s);
    if (a.on < 0.03) {
      if (s - cam.s > 0.3) {
        shut = true;
        break;
      }
      continue;
    }
    if (a.facing < 0.12) {
      shut = true;
      break;
    }
    passing(s);
    const half = halfAt(s) * lerp(0.94, 1.06, open);
    const color = lit(dist([0, 0], [a.on, a.right]));
    const across = (l: readonly Vec[]): Vec[] =>
      within(
        l.map((p) => seen(a, p)),
        window,
      );
    if (fold === undefined) {
      const l = across(around.map((p) => [p[0] * half, p[1] * half]));
      if (l.length < 3) {
        shut = true;
        break;
      }
      wall.push(facets([l], color, { key: `wall${i}` }));
      window = l;
      continue;
    }
    const opening = openingOf(fold, half, open);
    const face = across(around.map((p) => [p[0] * half, p[1] * half]));
    const edge = across(opening.map((p) => [p[0] * 1.045, p[1] * 1.045]));
    const l = across(opening);
    if (l.length < 3) {
      shut = true;
      break;
    }
    wall.push(
      facets([face], mix(color, "#ffffff", 0.16), { key: `fold${i}` }),
      facets([edge], mix(color, "#ffffff", 0.42), { key: `edge${i}` }),
      facets([l], mix(color, HUE.deep, 0.3), { key: `past${i}` }),
    );
    window = l;
  }
  if (!shut) {
    passing(LENGTH);
    if (cam.s + SIGHT > LENGTH) {
      // The far end: the bowel is closed here.
      const a = aheadOf(cam, LENGTH - 0.02);
      const c = lit(a.on);
      wall.push(
        facets([window], mix(c, "#ffffff", 0.1), { key: "farEnd" }),
        ...farEnd(a, window, c),
      );
    }
  }
  return { wall, ...things };
}
/** The small opening of the appendix, in the far end's wall. */
function farEnd(a: Ahead, window: readonly Vec[], c: string): Element[] {
  const at = seen(a, [0.03, -0.03]);
  const k = FOCUS / a.on;
  const one = within(
    round([0, 0], 1).map(([x, y]) => [
      at[0] + x * 0.062 * k,
      at[1] + y * 0.034 * k,
    ]),
    window,
  );
  return one.length < 3
    ? []
    : [facets([one], mix(c, HUE.deep, 0.75), { key: "small" })];
}
/** The two soft lips where the small intestine comes in, on its side. */
function joiningSeen(
  cam: Camera,
  window: readonly Vec[],
): { readonly els: Element[]; readonly shown: readonly Vec[] } {
  const a = aheadOf(cam, JOINS);
  if (a.on < 0.08 || cam.s > JOINS) {
    return { els: [], shown: [] };
  }
  const [from, to] = [middleAt(JOINS), SMALL[1]!];
  const r = rightOf(cam.looks);
  const right =
    (to[0] - from[0]) * r[0] + (to[1] - from[1]) * r[1] > 0 ? 1 : -1;
  const half = halfAt(JOINS);
  const oval = (mid: number, rx: number, ry: number): Vec[] =>
    within(
      round([0, 0], 1).map(([x, y]) =>
        seen(a, [right * half * (mid + x * rx), y * ry * half]),
      ),
      window,
    );
  const els = (
    [
      ["edge", 1.02, 0.6, 0.74, mix(lit(a.on), HUE.deep, 0.3)],
      ["lips", 1.02, 0.55, 0.69, HUE.lip],
      ["slit", 0.7, 0.05, 0.34, HUE.opening],
    ] as const
  ).flatMap(([key, mid, rx, ry, fill]) => {
    const l = oval(mid, rx, ry);
    return l.length < 3 ? [] : [facets([l], fill, { key })];
  });
  return { els, shown: oval(1.02, 0.55, 0.69) };
}

// ----- The map -------------------------------------------------------------------------------------------

/** The person from the ribs to the hips, a plain outline. */
const BODY: readonly Vec[] = through(
  [
    [-6.55, 3.02],
    [-6.62, 2.2],
    [-6.5, 1.3],
    [-6.52, 0.4],
    [-6.78, -0.6],
    [-6.98, -1.6],
    [-7.02, -2.5],
    [-6.88, -3.0],
    [-6.5, -3.2],
    [-4.3, -3.22],
    [-2.1, -3.2],
    [-1.72, -3.0],
    [-1.58, -2.5],
    [-1.62, -1.6],
    [-1.82, -0.6],
    [-2.08, 0.4],
    [-2.1, 1.3],
    [-1.98, 2.2],
    [-2.05, 3.02],
  ],
  8,
);
/** The end of the small intestine, coming in at the side. */
const SMALL: readonly Vec[] = [
  middleAt(JOINS),
  add(middleAt(JOINS), [0.5, 0.06]),
  add(middleAt(JOINS), [0.86, 0.3]),
  add(middleAt(JOINS), [1.22, 0.34]),
];
const APPENDIX: readonly Vec[] = [
  [-6.02, -1.24],
  [-5.86, -1.46],
  [-5.64, -1.5],
];
/** Where the wall's outline is taken: at each fold, and three times between. */
const TAKEN: readonly { readonly s: number; readonly swell: number }[] = [
  0,
  ...FOLDS.map((f) => f.s),
  LENGTH,
].flatMap((s, i, all) => {
  const next = all[i + 1];
  return (next === undefined ? [0] : [0, 0.25, 0.5, 0.75]).map((u) => ({
    s: next === undefined ? s : lerp(s, next, u),
    swell: 4 * u * (1 - u),
  }));
});
/** The two sides of the wall at each of those, `less` inside it. */
const sidesOf = (less: number): readonly (readonly [Vec, Vec])[] =>
  TAKEN.map(({ s, swell }) => {
    const h = halfAt(s) * (0.93 + 0.13 * swell) - less;
    const c = middleAt(s);
    const r = rightOf(onward(s));
    return [
      [c[0] - r[0] * h, c[1] - r[1] * h],
      [c[0] + r[0] * h, c[1] + r[1] * h],
    ];
  });
const RIND = 0.045;
const OUTER_SIDES = sidesOf(0);
const INNER_SIDES = sidesOf(RIND);
/** The wall from `from` to the far end, closed: it bulges between two folds, and is drawn in at each. */
function outlineOf(sides: readonly (readonly [Vec, Vec])[], from = 0): Vec[] {
  const k = Math.max(
    1,
    TAKEN.findIndex((t) => t.s > from),
  );
  const [p, q] = [TAKEN[k - 1]!.s, TAKEN[k]!.s];
  const u = clamp((from - p) / (q - p));
  const cut = [0, 1].map((n): Vec => [
    lerp(sides[k - 1]![n]![0], sides[k]![n]![0], u),
    lerp(sides[k - 1]![n]![1], sides[k]![n]![1], u),
  ]);
  const left = [cut[0]!, ...sides.slice(k).map((v) => v[0])];
  const right = [cut[1]!, ...sides.slice(k).map((v) => v[1])];
  // Closed and round at its far end.
  const c = middleAt(LENGTH);
  const r = dist(c, left.at(-1)!);
  const f = onward(LENGTH);
  const x = rightOf(f);
  const cap = [1, 2, 3, 4, 5, 6, 7].map((k): Vec => {
    const [u, v] = spoke([0, 0], r, Math.PI - (k / 8) * Math.PI);
    return [c[0] + x[0] * u + f[0] * v, c[1] + x[1] * u + f[1] * v];
  });
  return [...left, ...cap, ...right.toReversed()];
}
const OUTSIDE = outlineOf(OUTER_SIDES);
/** The inside of the bowel, and so where the tube may be. */
export const INSIDE: readonly Vec[] = outlineOf(INNER_SIDES);
/** Each fold on the map, standing in from the side it is on. */
const FOLD_LINES: readonly (readonly Vec[])[] = FOLDS.map((f) => {
  const c = middleAt(f.s);
  const r = rightOf(onward(f.s));
  const h = halfAt(f.s) - RIND;
  const side = spoke([0, 0], 1, f.from)[0] >= 0 ? 1 : -1;
  const reachIn = f.three ? 0.35 : 0.5;
  return [1, 1 - reachIn].map((k): Vec => [
    c[0] + r[0] * h * side * k,
    c[1] + r[1] * h * side * k,
  ]);
});
/** The bowel's middle line from `a` to `b`. */
const middle = (a: number, b: number): Vec[] => {
  const n = Math.max(2, Math.ceil((b - a) / 0.05));
  return Array.from({ length: n + 1 }, (_, i) => middleAt(lerp(a, b, i / n)));
};
/** Straight between its many points: a smoothed line through these would be the same. */
const drawnLine = (
  l: readonly Vec[],
  color: string,
  width: number,
  key: string,
  cap: "round" | "butt" = "round",
): Element =>
  path(P.polyline(l), {
    key,
    fill: null,
    stroke: color,
    width,
    cap,
    join: "round",
  });

/** The words for each place, and where they stand beside it. */
const NAMED: Readonly<
  Record<Place, { readonly rows: readonly string[]; readonly at: Vec }>
> = {
  rectum: { rows: ["rectum"], at: [-5.12, -2.72] },
  "sigmoid colon": { rows: ["sigmoid", "colon"], at: [-2.86, -2.4] },
  "descending colon": { rows: ["descending", "colon"], at: [-3.66, -0.22] },
  "transverse colon": { rows: ["transverse", "colon"], at: [-4.36, 1.95] },
  "ascending colon": { rows: ["ascending", "colon"], at: [-5.03, 0.26] },
  cecum: { rows: ["cecum"], at: [-6.24, -1.84] },
};
const KEY_OF: Readonly<Record<Place, string>> = {
  rectum: "rectum",
  "sigmoid colon": "sigmoid",
  "descending colon": "descending",
  "transverse colon": "transverse",
  "ascending colon": "ascending",
  cecum: "cecum",
};

/** The polyp's place on the wall, on the map. */
const polypOnMap = (): Vec => {
  const c = middleAt(POLYP.s);
  const r = rightOf(onward(POLYP.s));
  const [x] = spoke([0, 0], 1, POLYP.round);
  const k = (halfAt(POLYP.s) - RIND) * (x > 0 ? 0.72 : -0.72);
  return [c[0] + r[0] * k, c[1] + r[1] * k];
};
/** From where, on the way out, the polyp has been seen. */
export const POLYP_SEEN = 7.97;

function map(b: ColonoscopyBuild): Element[] {
  const tip = tipAt(b.course);
  const out = b.course > TURN;
  const here = placeAt(tip);
  const reached = out ? PLACES.length - 1 : PLACES.indexOf(here);
  const cone = Math.min(LENGTH - 0.05, tip + 0.5);
  const at = middleAt(tip);
  return [
    group({ key: "person" }, [
      facets([BODY], HUE.body, { key: "body" }),
      path(closedAll([BODY]), {
        key: "edge",
        fill: null,
        stroke: HUE.bodyEdge,
        width: 0.05,
        join: "round",
      }),
    ]),
    group({ key: "smallIntestine" }, [
      strokes([SMALL], HUE.small, 0.32, { key: "wall", cap: "butt" }),
      strokes([SMALL], HUE.smallIn, 0.22, { key: "inside", cap: "butt" }),
    ]),
    group({ key: "bowel" }, [
      strokes([APPENDIX], HUE.wall, 0.13, { key: "appendix" }),
      facets([OUTSIDE], HUE.wall, { key: "body" }),
      facets([INSIDE], HUE.lining, { key: "lining" }),
    ]),
    // What has been looked at: from the far end back to the tip.
    ...(out && b.shows === "looking"
      ? [
          group({ key: "lookedAt" }, [
            facets([outlineOf(INNER_SIDES, tip)], HUE.looked, {
              key: "body",
            }),
            path(closedAll([outlineOf(INNER_SIDES, tip)]), {
              key: "edge",
              fill: null,
              stroke: HUE.lookedEdge,
              width: 0.035,
              join: "round",
            }),
          ]),
        ]
      : []),
    group({ key: "foldsAcross" }, [
      path(
        FOLD_LINES.flatMap((l) => P.polyline(l)),
        {
          key: "lines",
          fill: null,
          stroke: HUE.fold,
          width: 0.045,
          cap: "round",
          join: "round",
        },
      ),
    ]),
    ...(b.shows === "looking" &&
    b.course >= POLYP_SEEN &&
    b.loop < LOOP_LAST - 1
      ? [
          group({ key: "polypPlace" }, [
            dots([[...polypOnMap(), 0.075]], HUE.polyp, { key: "body" }),
            hoops([[...polypOnMap(), 0.075]], "#ffffff", 0.025, {
              key: "edge",
            }),
          ]),
        ]
      : []),
    group({ key: "light" }, [
      facets(
        [
          ribbon(middle(tip, cone), (u) =>
            lerp(0.05, 0.72 * halfAt(lerp(tip, cone, u)), u),
          ),
        ],
        HUE.light,
        { key: "body", opacity: 0.85 },
      ),
    ]),
    group({ key: "tube" }, [
      drawnLine(
        [[-4.31, -3.3], ...middle(0, tip)],
        HUE.tube,
        TUBE_MM * mm,
        "body",
      ),
    ]),
    group({ key: "tip" }, [
      dots([[...at, 0.115]], "#ffffff", { key: "edge" }),
      dots([[...at, 0.085]], HUE.accent, { key: "body" }),
    ]),
    group(
      { key: "names" },
      PLACES.filter((_, i) => i <= reached).map((p) =>
        group(
          { key: KEY_OF[p] },
          NAMED[p].rows.map((w, i) =>
            word(
              `row${i}`,
              w,
              add(NAMED[p].at, [0, -0.33 * i]),
              0.3,
              "center",
              p === here ? HUE.accent : HUE.said,
            ),
          ),
        ),
      ),
    ),
  ];
}
/** How wide the tube is, in millimeters. */
export const TUBE_MM = 12;

// ----- The screen ------------------------------------------------------------------------------------------

const rim = (): Element =>
  hoops([[...EYE.at, EYE.r]], HUE.accent, 0.09, { key: "rim" });

/** What is left in a bowel that isn't empty, over the lower part of the view. */
const LEFT_IN: readonly Vec[] = [
  [-1.02, 0.36],
  [-0.7, 0.3],
  [-0.4, 0.42],
  [-0.05, 0.3],
  [0.3, 0.38],
  [0.62, 0.24],
  [1.02, 0.34],
];
const onEye = (l: readonly Vec[]): Vec[] =>
  l.map(([x, y]): Vec => [EYE.at[0] + x * EYE.r, EYE.at[1] + y * EYE.r]);
function cloudy(): Element[] {
  const top = through(LEFT_IN, 8);
  const under = (by: number): Vec[] =>
    within(
      onEye([
        ...top.map((q): Vec => [q[0], q[1] - by]),
        [1.1, -1.1],
        [-1.1, -1.1],
      ]),
      RIM,
    );
  return [
    group({ key: "cloudy" }, [
      facets([under(0)], HUE.cloudy, { key: "body" }),
      facets([under(0.34)], HUE.cloudyDeep, { key: "deeper", opacity: 0.55 }),
      facets(
        (
          [
            [-0.62, 0.62, 0.09],
            [0.18, 0.6, 0.07],
            [0.52, 0.66, 0.1],
            [-0.2, 0.78, 0.06],
          ] as const
        ).map(([x, y, r]) => round(onEye([[x, y]])[0]!, r * EYE.r, 18)),
        HUE.cloudy,
        { key: "bits" },
      ),
    ]),
  ];
}

function screen(b: ColonoscopyBuild, sight: Sight): Element[] {
  const { wall, polyp, after, joins } = sight;
  const hidden = b.shows === "not empty";
  return [
    group({ key: "view" }, [
      group({ key: "lining" }, wall),
      ...part("joins", joins),
      ...part("afterwards", hidden ? [] : after),
      ...part("polyp", hidden ? [] : polyp),
      ...(hidden ? cloudy() : []),
      rim(),
    ]),
  ];
}

// ----- The polyp, close to -----------------------------------------------------------------------------------

/** The picture's units to a millimeter, close to. */
export const CLOSE_MM = 0.15;
const PANEL = [-7.45, 0.4] as const;
const FLOOR = -2.15;
const ROOF = 2.42;
const POLYP_X = -1.35;
/** The floor of the bowel, close to, rising where the polyp stands. */
const floorAt = (x: number): number =>
  FLOOR + 0.1 * eased(-Math.abs(x - POLYP_X), -1.1, -0.2);
const FOOT: Vec = [POLYP_X, floorAt(POLYP_X)];
/** The tube's end: where it comes from, and its face. */
const END: Vec = [-4.35, -0.52];
const FACE = towards(END, [POLYP_X - 0.3, -1.7]);
const FACE_SIDE: Vec = [-FACE[1], FACE[0]];
const HALF_TUBE = (TUBE_MM * CLOSE_MM) / 2;
/** Where, in its face, tools come out: its lower side. */
const MOUTH: Vec = add(END, [
  FACE_SIDE[0] * -0.4 * HALF_TUBE,
  FACE_SIDE[1] * -0.4 * HALF_TUBE,
]);
const TUBE_LINE: readonly Vec[] = through(
  [
    [-8.2, 0.95],
    [-6.8, 0.68],
    [-5.4, 0.04],
    add(END, [FACE[0] * -0.2, FACE[1] * -0.2]),
    END,
  ],
  10,
);
const BALL: Vec = [FOOT[0], FOOT[1] + (POLYP.tall - POLYP.half) * CLOSE_MM];

/** The loop's middle, how wide and how tall it is drawn, and how far it is out. */
export interface Loop {
  readonly at: Vec;
  readonly wide: number;
  readonly tall: number;
  readonly out: number;
}
/** The loop as `loop` has it, in the picture from the side. */
export function loopAt(loop: number): Loop {
  const out = eased(loop, 0, 0.7) * (1 - eased(loop, 3, 3.5));
  const opened = eased(loop, 0.45, 1);
  const over = eased(loop, 1, 2);
  const tight = eased(loop, 2, 3);
  const free: Vec = [-2.35, -0.86];
  const down: Vec = [FOOT[0], FOOT[1] + 0.09];
  const lift = add(free, [0.75, 0.42]);
  // Up and over the polyp, then down round its foot.
  const u = over;
  const at: Vec = [
    (1 - u) * (1 - u) * free[0] + 2 * u * (1 - u) * lift[0] + u * u * down[0],
    (1 - u) * (1 - u) * free[1] + 2 * u * (1 - u) * lift[1] + u * u * down[1],
  ];
  const wide = lerp(0.72 * opened, 0.06, tight);
  return { at, wide, tall: wide * 0.26, out };
}
/** The polyp's middle from the side, and its size, as it goes up the tube. */
export function polypAt(loop: number): { at: Vec; k: number } {
  const away = eased(loop, 3, 3.7);
  return {
    at: [lerp(BALL[0], MOUTH[0], away), lerp(BALL[1], MOUTH[1], away)],
    k: lerp(1, 0.3, eased(loop, 3.35, 3.7)),
  };
}
const gone = (loop: number): boolean => loop >= 3.7;

const arcOf = (l: Loop, from: number, to: number): Vec[] =>
  Array.from({ length: 13 }, (_, i) => {
    const [x, y] = spoke([0, 0], 1, lerp(from, to, i / 12));
    return [l.at[0] + x * l.wide, l.at[1] + y * l.tall];
  });
const wireOf = (l: readonly Vec[], key: string, width = 0.075): Element[] => [
  drawnLine(l, HUE.wireLit, width + 0.05, `${key}Halo`),
  drawnLine(l, HUE.wire, width, key),
];

function fromTheSide(loop: number): Element[] {
  const l = loopAt(loop);
  const p = polypAt(loop);
  const r = POLYP.half * CLOSE_MM * p.k;
  const off = loop >= 3;
  const xs = Array.from({ length: 41 }, (_, i) =>
    lerp(PANEL[0], PANEL[1], i / 40),
  );
  const floor = xs.map((x): Vec => [x, floorAt(x)]);
  const roof = xs.map((x): Vec => [x, ROOF]);
  const drop = (line: readonly Vec[], by: number): Vec[] =>
    line.map(([x, y]) => [x, y + by]);
  const sheathEnd: Vec = [l.at[0] - l.wide, l.at[1]];
  const face = [1, -1].map((k): Vec =>
    add(END, [FACE_SIDE[0] * k * HALF_TUBE, FACE_SIDE[1] * k * HALF_TUBE]),
  );
  const lens = (k: number): Vec =>
    add(END, [FACE_SIDE[0] * k * HALF_TUBE, FACE_SIDE[1] * k * HALF_TUBE]);
  return [
    group({ key: "bowel" }, [
      facets([[...drop(floor, 0), ...roof.toReversed()]], HUE.looked, {
        key: "inside",
      }),
      facets(
        [[...floor, [PANEL[1], FLOOR - 0.72], [PANEL[0], FLOOR - 0.72]]],
        HUE.wall,
        {
          key: "body",
        },
      ),
      facets([[...drop(roof, 0.5), ...roof.toReversed()]], HUE.wall, {
        key: "roof",
      }),
      facets([[...floor, ...drop(floor, -0.2).toReversed()]], HUE.near, {
        key: "lining",
      }),
      facets([[...drop(roof, 0.16), ...roof.toReversed()]], HUE.near, {
        key: "roofLining",
      }),
    ]),
    group({ key: "light" }, [
      facets(
        [
          [
            lens(0.62),
            lens(0.3),
            [POLYP_X - 1.35, floorAt(POLYP_X - 1.35)],
            [POLYP_X + 1.3, floorAt(POLYP_X + 1.3)],
            [0.36, -0.72],
          ],
        ],
        HUE.light,
        { key: "body", opacity: 0.55 },
      ),
    ]),
    // The far half of the loop is behind the polyp, and the near half before it.
    ...(l.out > 0.01 && l.wide > 0.01
      ? [group({ key: "loopBehind" }, wireOf(arcOf(l, 0, Math.PI), "wire"))]
      : []),
    ...(off
      ? [
          group({ key: "afterwards" }, [
            facets(
              [
                round([0, 0], 1).map(([x, y]) => [
                  FOOT[0] + x * 0.4,
                  FOOT[1] - 0.035 + y * 0.055,
                ]),
              ],
              HUE.after,
              { key: "body" },
            ),
          ]),
        ]
      : []),
    ...(gone(loop)
      ? []
      : [
          group({ key: "polyp" }, [
            ...(off
              ? []
              : [
                  facets(
                    [
                      [
                        [FOOT[0] - 0.4, FOOT[1] - 0.06],
                        [FOOT[0] + 0.4, FOOT[1] - 0.06],
                        [BALL[0] + 0.36, BALL[1]],
                        [BALL[0] - 0.36, BALL[1]],
                      ],
                    ],
                    HUE.polyp,
                    { key: "foot" },
                  ),
                ]),
            dots([[...p.at, r]], HUE.polyp, { key: "body" }),
            dots(
              [[p.at[0] - 0.3 * r, p.at[1] + 0.34 * r, 0.3 * r]],
              HUE.polypLit,
              { key: "shine" },
            ),
          ]),
        ]),
    ...(l.out > 0.01
      ? [
          group({ key: "loop" }, [
            drawnLine(
              stretch([MOUTH, sheathEnd], 0, l.out),
              HUE.wireLit,
              0.2,
              "sheathHalo",
            ),
            drawnLine(
              stretch([MOUTH, sheathEnd], 0, l.out),
              HUE.wire,
              0.13,
              "sheath",
            ),
            ...(l.wide > 0.01 ? wireOf(arcOf(l, Math.PI, TAU), "wire") : []),
          ]),
        ]
      : []),
    group({ key: "tube" }, [
      facets(
        [
          within(ribbonFlat(TUBE_LINE, HALF_TUBE), [
            [PANEL[0], -9],
            [PANEL[1], -9],
            [PANEL[1], 9],
            [PANEL[0], 9],
          ]),
        ],
        HUE.tube,
        { key: "body" },
      ),
      drawnLine(
        TUBE_LINE.slice(6).map((q) => add(q, [0.05, 0.36])),
        HUE.tubeLit,
        0.12,
        "shine",
      ),
    ]),
    group({ key: "tip" }, [
      drawnLine(face, HUE.metal, 0.2, "face", "butt"),
      drawnLine([lens(0.86), lens(0.5)], HUE.light, 0.15, "lamp", "butt"),
      drawnLine([lens(0.32), lens(-0.08)], HUE.lens, 0.15, "camera", "butt"),
      drawnLine([lens(-0.24), lens(-0.56)], HUE.opening, 0.15, "way", "butt"),
    ]),
  ];
}
/** A band of one width along a line, square at its ends. */
function ribbonFlat(line: readonly Vec[], half: number): Vec[] {
  const side = (k: number): Vec[] =>
    line.map((p, i) => {
      const t = towards(
        line[Math.max(0, i - 1)]!,
        line[Math.min(line.length - 1, i + 1)]!,
      );
      return [p[0] - t[1] * half * k, p[1] + t[0] * half * k];
    });
  return [...side(1), ...side(-1).toReversed()];
}

/** The same, as the camera sees it, its tip turned to the polyp. */
export const FACED: Vec = add(EYE.at, [0.15, 0.1]);
const FACED_R = 0.78;
function facingIt(loop: number): Element[] {
  const l = loopAt(loop);
  const off = loop >= 3;
  const p = polypAt(loop);
  const away = eased(loop, 3, 3.7);
  const from: Vec = [EYE.at[0] + 1.1, EYE.at[1] - 2.42];
  const free = add(FACED, [0.8, -1.5]);
  const over = eased(loop, 1, 2);
  const at: Vec = [
    lerp(free[0], FACED[0], over),
    lerp(free[1], FACED[1] - 0.03, over),
  ];
  const wide = (l.wide / 0.72) * lerp(0.86, 1.22, over);
  const ring = (a: number, b: number): Vec[] =>
    Array.from({ length: 41 }, (_, i) => spoke(at, wide, lerp(a, b, i / 40)));
  const near = towards(at, from);
  const mouth: Vec = add(at, [near[0] * wide, near[1] * wide]);
  const folds: readonly (readonly [Vec, number])[] = [
    [[-3.3, 3.4], 3.1],
    [[3.9, 2.9], 2.75],
  ];
  const ball = within(
    round(
      [lerp(FACED[0], from[0], away), lerp(FACED[1], from[1], away)],
      FACED_R * p.k,
    ),
    RIM,
  );
  const polyp: Element[] =
    gone(loop) || ball.length < 3
      ? []
      : [
          group({ key: "seenPolyp" }, [
            ...(off
              ? []
              : [
                  dots([[...FACED, FACED_R * 1.12]], HUE.polypEdge, {
                    key: "edge",
                    opacity: 0.55,
                  }),
                ]),
            facets([ball], HUE.polyp, { key: "body" }),
            ...(away > 0
              ? []
              : [
                  dots(
                    [[FACED[0] - 0.24, FACED[1] + 0.28, 0.23]],
                    HUE.polypLit,
                    { key: "shine" },
                  ),
                ]),
          ]),
        ];
  const noose: Element[] =
    l.out > 0.01
      ? [
          group({ key: "seenLoop" }, [
            ...wireOf(
              stretch([from, wide > 0.02 ? mouth : at], 0, l.out),
              "sheath",
              0.17,
            ),
            ...(wide > 0.02
              ? wireOf(ring(-1.13, -1.13 + TAU), "wire", 0.085)
              : []),
          ]),
        ]
      : [];
  return [
    group({ key: "view" }, [
      group({ key: "lining" }, [
        facets([RIM], HUE.near, { key: "near" }),
        ...folds.flatMap(([c, r], i) => {
          const f = within(round(add(EYE.at, c), r, 64), RIM);
          return [
            facets([f], mix(HUE.near, HUE.deep, 0.24), { key: `past${i}` }),
            facets(
              [
                within(
                  round(add(EYE.at, [c[0] * 1.09, c[1] * 1.09]), r, 64),
                  RIM,
                ),
              ],
              mix(HUE.near, HUE.deep, 0.42),
              { key: `deep${i}` },
            ),
          ];
        }),
      ]),
      ...(off
        ? [
            group({ key: "seenAfter" }, [
              dots([[...FACED, FACED_R * 0.7]], HUE.after, { key: "body" }),
            ]),
          ]
        : []),
      // Over the polyp as it is brought down, and under it once it is round it.
      ...(loop < 2 ? [...polyp, ...noose] : [...noose, ...polyp]),
      rim(),
    ]),
  ];
}
/** The polyp, on its way to a lab. */
function jar(loop: number): Element[] {
  const at: Vec = [-0.72, 1.12];
  const glass = through(
    [
      [-0.42, 0.42],
      [-0.44, -0.38],
      [-0.3, -0.5],
      [0.3, -0.5],
      [0.44, -0.38],
      [0.42, 0.42],
    ].map((p) => add(at, [p[0]!, p[1]!])),
    6,
  );
  return part(
    "jar",
    [
      facets([glass], HUE.jar, { key: "body" }),
      drawnLine(glass, HUE.jarEdge, 0.04, "glass"),
      facets(
        [
          [
            [-0.5, 0.4],
            [0.5, 0.4],
            [0.5, 0.64],
            [-0.5, 0.64],
          ].map((p) => add(at, [p[0]!, p[1]!])),
        ],
        HUE.lid,
        { key: "lid" },
      ),
      dots([[at[0], at[1] - 0.24, 0.2]], HUE.polyp, { key: "polypIn" }),
    ],
    eased(loop, 3.7, 4),
  );
}

// ----- The words -------------------------------------------------------------------------------------------

function said(b: ColonoscopyBuild): readonly [string, string] {
  if (b.shows === "not empty") {
    return [
      "Why the bowel has to be empty",
      "Anything left in it hides the lining.",
    ];
  }
  if (b.shows === "polyp") {
    const at = Math.min(LOOP_LAST, Math.floor(b.loop + 1e-9));
    return (
      [
        [
          "A polyp: a small growth on the lining",
          "Most are harmless. A few could turn into cancer over many years, so it comes off.",
        ],
        ["A wire loop comes down the tube", "It opens beside the polyp."],
        ["The loop goes round the polyp", "It isn't felt."],
        ["The loop is drawn tight", "The polyp comes away."],
        [
          "The polyp goes up the tube",
          "It is sent to a lab, to see what kind it is.",
        ],
      ] as const
    )[at]!;
  }
  if (b.course < TURN - 0.02) {
    return [
      "On the way in",
      "A thin, bendy tube with a light and a camera is led round the large intestine.",
    ];
  }
  if (b.course <= TURN + 0.02) {
    return [
      "As far as it goes",
      "The small intestine joins here. Most of the looking is still to come.",
    ];
  }
  return [
    "On the way out, slowly",
    "A little gas opens the folds, and the lining is looked at all the way back.",
  ];
}
const words = (b: ColonoscopyBuild): Element[] => {
  const [one, two] = said(b);
  const under: Vec = [EYE.at[0], EYE.at[1] - EYE.r - 0.36];
  const place = placeAt(tipAt(b.course));
  return [
    word("title", one, [-7.45, 3.85], 0.44, "left"),
    word("titleToo", two, [-7.45, 3.35], 0.34, "left"),
    word(
      "viewSaid",
      b.shows === "polyp"
        ? "what the camera sees"
        : `what the camera sees: the ${place}`,
      under,
      0.32,
      "center",
      HUE.accent,
    ),
  ];
};
/** The middle of a shape with no hollow in it. */
const middleOf = (l: readonly Vec[]): Vec => [
  l.reduce((n, p) => n + p[0], 0) / l.length,
  l.reduce((n, p) => n + p[1], 0) / l.length,
];
const areaOf = (l: readonly Vec[]): number =>
  Math.abs(
    l.reduce((n, p, i) => {
      const q = l[(i + 1) % l.length]!;
      return n + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2,
  );
/** What is pointed out in the camera's view, once enough of it shows. */
function pointed(b: ColonoscopyBuild, sight: Sight): Element[] {
  if (b.shows !== "looking") {
    return [];
  }
  return [
    ...(areaOf(sight.polypShown) > 0.1
      ? tag("polypSaid", "a polyp", middleOf(sight.polypShown), [6.1, 2.86])
      : []),
    ...(Math.abs(b.course - TURN) < 0.12
      ? tag(
          "joinsSaid",
          "where the small intestine joins",
          middleOf(sight.joinsShown),
          [1.35, 2.86],
        )
      : []),
  ];
}
const tag = (key: string, w: string, at: Vec, from: Vec): Element[] => {
  const start = add(from, [0, -0.24]);
  return [
    group({ key }, [
      drawnLine([start, at], "#ffffff", 0.09, "halo"),
      drawnLine([start, at], HUE.said, 0.04, "line"),
      word("said", w, from, 0.32),
    ]),
  ];
};

// ----- The drawing -------------------------------------------------------------------------------------------

function picture(b: ColonoscopyBuild): Element[] {
  if (b.shows === "polyp") {
    return [
      ...fromTheSide(b.loop),
      ...jar(b.loop),
      ...(b.loop >= 3.85
        ? [word("jarSaid", "to a lab", [-0.72, 0.36], 0.3)]
        : []),
      ...facingIt(b.loop),
    ];
  }
  const sight = bowelSeen(b.course, b.loop);
  return [...map(b), ...screen(b, sight), ...pointed(b, sight)];
}
export const drawColonoscopy = (b: ColonoscopyBuild): Element[] => [
  group(
    { key: "colonoscopy", trueColor: true, scaleWidth: true },
    lined(
      [...picture(b), ...words(b)],
      b.outline,
      ["person", "bowel", "tube", "view", "jar"],
      ["body"],
    ),
  ),
];
export const COLONOSCOPY_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.4, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function colonoscopyAnchors(b: ColonoscopyBuild): Record<string, Vec> {
  const here = drawnKeys(drawColonoscopy({ ...b, outline: undefined }));
  const all: Record<string, Vec> = {};
  if (b.shows === "polyp") {
    const l = loopAt(b.loop);
    Object.assign(all, {
      bowel: [-3.1, FLOOR - 0.45],
      tube: [-6.0, 0.25],
      tip: add(END, [FACE_SIDE[0] * 0.12, FACE_SIDE[1] * 0.12]),
      light: [-2.6, -1.7],
      polyp: polypAt(b.loop).at,
      loop: [
        lerp(MOUTH[0], l.at[0] - l.wide, 0.5 * l.out),
        lerp(MOUTH[1], l.at[1], 0.5 * l.out),
      ],
      afterwards: [FOOT[0] - 0.3, FOOT[1] - 0.05],
      jar: [-1.0, 1.3],
      view: [EYE.at[0] - 2.3, EYE.at[1] - 0.2],
    });
  } else {
    const tip = tipAt(b.course);
    const sight = bowelSeen(b.course, b.loop);
    const up = spanOf("ascending colon")[1] - 0.75;
    Object.assign(all, {
      person: [-6.45, 2.6],
      bowel: add(middleAt(up), [0.05 - halfAt(up), 0]),
      smallIntestine: SMALL[2]!,
      tube: middleAt(0.12),
      tip: middleAt(tip),
      light: middleAt(tip + 0.32),
      lookedAt: middleAt(LENGTH - 0.05),
      foldsAcross: FOLD_LINES[8]![0]!,
      polypPlace: polypOnMap(),
      view: [EYE.at[0] - EYE.r, EYE.at[1]],
      cloudy: [EYE.at[0], EYE.at[1] - 1.6],
      ...(sight.polypShown.length > 2
        ? { polyp: middleOf(sight.polypShown) }
        : {}),
      ...(sight.afterShown.length > 2
        ? { afterwards: middleOf(sight.afterShown) }
        : {}),
      ...(sight.joinsShown.length > 2
        ? { joins: middleOf(sight.joinsShown) }
        : {}),
    });
  }
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}
/** Each part that isn't in every picture, and what it is drawn with. */
const DRAWN: Readonly<Record<string, string>> = {
  person: 'is drawn with "shows": "looking" or "not empty"',
  smallIntestine: 'is drawn with "shows": "looking" or "not empty"',
  foldsAcross: 'is drawn with "shows": "looking" or "not empty"',
  lookedAt:
    'is drawn with "shows": "looking", on the way out, as at "course" 6',
  polypPlace: `is drawn with "shows": "looking", from "course" ${POLYP_SEEN}, until "loop" 3`,
  polyp:
    'is drawn with "shows": "polyp", until it has gone up the tube at "loop" 3.7, and with "shows": "looking" at "course" 8',
  joins: 'is drawn with "shows": "looking" at "course" 5',
  loop: 'is drawn with "shows": "polyp" at "loop" 1',
  afterwards: 'is drawn with "shows": "polyp" from "loop" 3',
  jar: 'is drawn with "shows": "polyp" at "loop" 4',
  cloudy: 'is drawn with "shows": "not empty"',
};
const props = z.object({
  asset: z.string().optional(),
  /** "looking" the way round and what the camera sees; "polyp" one taken off, close to; "not empty" what hides the lining. */
  shows: z.enum(COLONOSCOPY_VIEWS).default("looking"),
  /** Where the tube's tip is: 0 the rectum, 1 the sigmoid colon, 2 the descending colon, 3 the transverse colon, 4 the ascending colon, 5 the cecum, and out again, 6 to 10. */
  course: z.number().default(8),
  /** The polyp: 0 on the lining, 1 the loop out, 2 round it, 3 off, 4 gone up the tube. */
  loop: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ColonoscopyBuild {
  if (p.course < 0 || p.course > COURSE_LAST) {
    throw new RenderError(
      `"course" goes from 0, the way in, through ${TURN}, as far as it goes, to ${COURSE_LAST}, the way out, and not ${p.course}`,
      "course",
    );
  }
  if (p.loop < 0 || p.loop > LOOP_LAST) {
    throw new RenderError(
      `"loop" goes from 0, the polyp on the lining, to ${LOOP_LAST}, the polyp gone up the tube, and not ${p.loop}`,
      "loop",
    );
  }
  return {
    shows: p.shows,
    course: p.course,
    loop: p.loop,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Colonoscopy = component({
  describe:
    "What a colonoscopy looks at: a tube with a light and a camera led round the large intestine, what the camera sees where its tip is, and a polyp taken off with a wire loop.",
  props,
  presets: "asset",
  render: (p: Props) => drawColonoscopy(buildOf(p)),
  anchors: (p: Props) => colonoscopyAnchors(buildOf(p)),
  bounds: () => COLONOSCOPY_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawColonoscopy({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
