/**
 * Feather: one feather apart from its bird, and how its vane holds
 * together (notebooks/assets.md, "A feather's parts"). It is neither a
 * figure nor a body plan: every form is one branching, barbs off a shaft,
 * and differs by how long the shaft is, how far down it the barbs go, how
 * long they are to each side, and whether they hook together or lie loose.
 *
 * `closeup` magnifies two barbs beside it: the barbules of one carry
 * hooks, which hold the grooved edges of the next one's.
 *
 * `zip` is counted, at rest on whole numbers: 0 whole, 1 the vane split
 * and the hooks let go, 2 the bird's bill drawing it together, half
 * zipped, 3 whole again. In the close-up the hooks slide along the edges
 * they hold, and let go at the ends of them, so it runs back as it came.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import {
  DEG,
  add,
  darker,
  facets,
  lighter,
  mid,
  put,
  putAll,
  ramp,
  ribbon,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { lined, part } from "./cell-draw.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const FEATHERS = [
  "flight",
  "contour",
  "down",
  "semiplume",
  "filoplume",
  "bristle",
] as const;
type Form = (typeof FEATHERS)[number];

/** The places `zip` rests at, the last before it comes round to the first. */
export const ZIP_STEPS: readonly string[] = [
  "whole",
  "split, its hooks let go",
  "drawn together by the bill, half zipped",
];

/** What tells one form of feather from another, in lengths of the drawing. */
interface Shape {
  /** The whole of its shaft, quill and all, and half how thick it is. */
  readonly long: number;
  readonly thick: number;
  /** How far it bows to one side. */
  readonly bow: number;
  /** Where along the shaft its barbs begin and end, from 0 to 1. */
  readonly barbed: readonly [number, number];
  /** How far up the barbs are loose and downy, from 0 to 1 of those. */
  readonly downy: number;
  /** How wide the vane is, on the leading side and on the trailing one. */
  readonly wide: readonly [number, number];
  /** Barbs to a side, and their angle from the shaft at the foot and the tip. */
  readonly barbs: number;
  readonly angle: readonly [number, number];
  /** How far a held barb rises on its way out, at the foot. */
  readonly rise: number;
  /** Where along the vane it splits, from 0 to 1. */
  readonly split: number;
  readonly color: string;
}

const SHAPES: Readonly<Record<Form, Shape>> = {
  flight: {
    long: 3,
    thick: 0.036,
    bow: 0.1,
    barbed: [0.21, 0.985],
    downy: 0.05,
    wide: [0.21, 0.6],
    barbs: 52,
    angle: [54, 16],
    rise: 0.66,
    split: 0.42,
    color: "#947a60",
  },
  contour: {
    long: 2,
    thick: 0.026,
    bow: 0.05,
    barbed: [0.13, 0.975],
    downy: 0.4,
    wide: [0.5, 0.5],
    barbs: 40,
    angle: [66, 18],
    rise: 0.46,
    split: 0.62,
    color: "#a0653c",
  },
  down: {
    long: 0.62,
    thick: 0.022,
    bow: 0,
    barbed: [0.62, 1],
    downy: 1,
    wide: [0.9, 0.9],
    barbs: 19,
    angle: [104, 4],
    rise: 0,
    split: 0,
    color: "#c2b297",
  },
  semiplume: {
    long: 2,
    thick: 0.024,
    bow: 0.06,
    barbed: [0.13, 0.97],
    downy: 1,
    wide: [0.56, 0.56],
    barbs: 36,
    angle: [72, 20],
    rise: 0,
    split: 0,
    color: "#b9aa94",
  },
  filoplume: {
    long: 2,
    thick: 0.011,
    bow: 0.16,
    barbed: [0.9, 1],
    downy: 1,
    wide: [0.14, 0.14],
    barbs: 4,
    angle: [44, 14],
    rise: 0,
    split: 0,
    color: "#8d7a64",
  },
  bristle: {
    long: 1.5,
    thick: 0.026,
    bow: 0.12,
    barbed: [0.14, 0.36],
    downy: 1,
    wide: [0.2, 0.2],
    barbs: 7,
    angle: [52, 34],
    rise: 0,
    split: 0,
    color: "#7d6b58",
  },
};

/** The forms whose barbs hook together, and so split and zip. */
const HOOKED: readonly Form[] = ["flight", "contour"];
/** The forms with barbs enough to magnify two of. */
const MAGNIFIED: readonly Form[] = ["flight", "contour", "down", "semiplume"];

export interface FeatherBuild {
  readonly form: Form;
  readonly color: string;
  readonly closeup: boolean;
  readonly zip: number | undefined;
  readonly outline?: string | undefined;
}

/** What has come of the vane at a count. */
export interface Zip {
  /** Out from the shaft, how far the split is closed, from 0 to 1. */
  readonly closed: number;
  /** How far one barb is from the next in the close-up: 0 held, 1 let go. */
  readonly apart: number;
  /** How far the bill is on the vane, 0 to 1. */
  readonly bill: number;
}

export function zipAt(zip: number): Zip {
  const n = ZIP_STEPS.length;
  const t = zip - Math.floor(zip / n) * n;
  if (t <= 1) {
    return {
      closed: 1 - 0.96 * ramp(t, 0.05, 1),
      apart: ramp(t, 0.15, 1),
      bill: 0,
    };
  }
  return {
    closed:
      0.04 + 0.48 * ramp(t, 1.45, 2) + (t <= 2 ? 0 : 0.48 * ramp(t, 2, 2.6)),
    apart: 1 - 0.5 * ramp(t, 1.5, 2) - (t <= 2 ? 0 : 0.5 * ramp(t, 2, 2.4)),
    bill: ramp(t, 1.05, 1.45) * (1 - ramp(t, 2.62, 2.95)),
  };
}

// ----- The feather ----------------------------------------------------------

/** A point of the shaft, from the quill's end to its tip. */
function shaftAt(s: Shape, t: number): Vec {
  return [
    s.bow * (0.35 - (1.25 * t - 0.5) * (1.25 * t - 0.5)),
    lerp(-0.5, 0.5, t) * s.long,
  ];
}

/** How wide the vane is along it, of its greatest: rounded off at the tip. */
function swell(v: number): number {
  const foot = 0.4 + 0.6 * libm.sin((Math.PI / 2) * clamp(v / 0.34));
  const over = clamp((v - 0.4) / 0.6);
  return foot * Math.sqrt(1 - libm.pow(over, 2));
}

/** How far the edges of a split part, and how many barbs are crowded by it. */
const PARTED = 0.3;
const CROWDED = 11;

/** The barb just under the split. */
const splitOf = (s: Shape): number => Math.round(s.split * (s.barbs - 1));

/** The first barb held in a vane: past the last, where none is. */
const firmFrom = (s: Shape): number =>
  s.downy >= 1 ? s.barbs : Math.ceil(s.downy * (s.barbs - 1));

/** One barb, from the shaft to its loose end. */
function barbAt(
  b: FeatherBuild,
  side: 0 | 1,
  i: number,
  zip: Zip,
): readonly Vec[] {
  const s = SHAPES[b.form];
  const v = i / (s.barbs - 1);
  const root = shaftAt(s, lerp(s.barbed[0], s.barbed[1], v));
  const out = side === 1 ? 1 : -1;
  const firm = i >= firmFrom(s);
  const a = lerp(s.angle[0], s.angle[1], v) * DEG;
  // Where it ends: out to the vane's edge, and up by its slant.
  const wide = s.wide[side] * (b.form === "down" ? 1 : swell(v));
  const reach = firm
    ? ([wide, s.rise * lerp(1, 0.2, v * v)] as const)
    : spoke(
        [0, 0],
        (b.form === "down" ? s.wide[side] : wide / Math.max(0.5, libm.sin(a))) *
          (0.82 + 0.36 * hashed(i, 3 + side)),
        Math.PI / 2 - a + 0.3 * (hashed(i, 5 + side) - 0.5),
      );
  const course = libm.atan2(reach[1], reach[0]);
  const far = Math.hypot(reach[0], reach[1]);
  const at = (t: number): Vec => {
    // It leaves the shaft wide of its course and bends toward the tip.
    const bow = firm
      ? -0.28 * Math.min(far, wide) * t * (1 - t)
      : 0.05 * far * libm.sin(5 * t + 6 * hashed(i, 9 + side)) * t;
    return [
      root[0] + out * (reach[0] * t - bow * libm.sin(course)),
      root[1] + reach[1] * t + bow * libm.cos(course),
    ];
  };
  const from = i - splitOf(s) - 0.5;
  const aside =
    side === 1 && HOOKED.includes(b.form)
      ? PARTED *
        (from > 0 ? 1 : -1) *
        libm.exp((0.5 - Math.abs(from)) / CROWDED)
      : 0;
  return Array.from({ length: 9 }, (_, k): Vec => {
    const t = k / 8;
    const off = t <= zip.closed ? 0 : aside * libm.pow(t - zip.closed, 1.15);
    const [x, y] = at(t);
    return [x - off * out * libm.sin(course), y + off * libm.cos(course)];
  });
}

/** The middle of the split, `t` of the way out from the shaft. */
export function splitAt(b: FeatherBuild, t: number): Vec {
  const s = SHAPES[b.form];
  const i = splitOf(s);
  const on = (j: number): Vec => {
    const line = barbAt(b, 1, j, zipAt(0));
    const k = Math.min(7, Math.floor(8 * t));
    return mid(line[k]!, line[k + 1]!, 8 * t - k);
  };
  return mid(on(i), on(i + 1));
}

/** The fluff a loose barb's free barbules make along it. */
function hairs(line: readonly Vec[], seed: number, long: number): Vec[][] {
  const each = 3;
  return line.slice(1).flatMap((p, k) =>
    Array.from({ length: 2 * each }, (_, n): Vec[] => {
      const q = line[k]!;
      const way = n % 2 === 0 ? 1 : -1;
      const along = libm.atan2(p[1] - q[1], p[0] - q[0]);
      const u = hashed(8 * k + n, seed);
      const root = mid(q, p, (n + 0.5) / (2 * each));
      const a = along + way * (0.75 + 0.45 * u);
      const tip = spoke(root, long * (0.65 + 0.5 * u), a);
      return [root, mid(root, tip, 0.55), spoke(tip, 0.2 * long, along)];
    }),
  );
}

function feather(b: FeatherBuild, zip: Zip): Element[] {
  const s = SHAPES[b.form];
  const c = b.color;
  const shaft = (from: number, to: number): Vec[] =>
    Array.from({ length: 15 }, (_, k) => shaftAt(s, lerp(from, to, k / 14)));
  const sides = ([0, 1] as const).map((side) =>
    Array.from({ length: s.barbs }, (_, i) => barbAt(b, side, i, zip)),
  );
  const firm = firmFrom(s);

  // A vane's web: the strip from each barb to the next, but for the split.
  const webs = sides.map((all, side) =>
    all
      .slice(firm, -1)
      .flatMap((l, k): Vec[][] =>
        side === 1 && zip.closed < 0.999 && firm + k === splitOf(s)
          ? []
          : [[...l, ...all[firm + k + 1]!.toReversed()]],
      ),
  );
  const down = sides.flatMap((all) => all.slice(0, firm));
  const fluffy = b.form !== "bristle";
  const wisps = (fluffy ? down : []).flatMap((l, i) =>
    hairs(l, i, b.form === "filoplume" ? 0.03 : 0.085),
  );
  const firmBarbs = sides.flatMap((all) => all.slice(firm));
  const quill = shaft(0, s.barbed[0]);
  const upper = shaft(s.barbed[0], 1);
  const horn = mix(
    c,
    "#f7eedb",
    b.form === "bristle" || b.form === "filoplume" ? 0.12 : 0.74,
  );
  const taper = (t: number): number => s.thick * (1 - 0.86 * t);
  return [
    ...part(
      fluffy ? "downyBarbs" : "barbs",
      down.length === 0 || s.downy < 0.1
        ? []
        : [
            ...(fluffy ? [strokes(wisps, c, 0.0065)] : []),
            strokes(down, darker(c, 0.1), fluffy ? 0.011 : 0.016),
          ],
    ),
    ...part("vane", [
      ...webs.flatMap((w, i) =>
        w.length === 0 ? [] : [facets(w, c, { key: `web${i}` })],
      ),
      ...part(
        "barbs",
        firmBarbs.length === 0
          ? []
          : [strokes(firmBarbs, darker(c, 0.15), 0.009)],
      ),
    ]),
    ...part("shaft", [
      soft([ribbon(upper, taper)], darker(horn, 0.16), { key: "stem" }),
      strokes([upper.slice(0, 13)], lighter(horn, 0.05), s.thick * 0.5),
    ]),
    ...part("quill", [
      soft(
        [ribbon(quill, (t) => s.thick * (0.62 + 0.4 * t))],
        darker(horn, 0.1),
        { key: "foot" },
      ),
      strokes([quill.slice(2)], lighter(horn, 0.08), s.thick * 0.7),
    ]),
  ];
}

// ----- The bill that draws it together ---------------------------------------

/** The way the bird's head lies from the tip of its bill, degrees. */
const HEAD = -56;

function preener(b: FeatherBuild, zip: Zip): Element[] {
  if (zip.bill <= 0.01) {
    return [];
  }
  const from = (1 - zip.bill) * 0.16;
  const tip = add(splitAt(b, zip.closed), spoke([0, 0], from, HEAD * DEG));
  const on = (pts: readonly Vec[]): Vec[] => putAll(pts, tip, HEAD * DEG);
  const skin = mix(b.color, "#3b2c20", 0.25);
  const horn = "#e0a03a";
  const at = (x: number, y: number): Vec => put([x, y], tip, HEAD * DEG);
  return [
    group({ key: "bird", opacity: clamp(1.6 * zip.bill) }, [
      soft(
        [
          on([
            [0.42, 0.1],
            [0.5, 0.25],
            [0.7, 0.33],
            [0.92, 0.31],
            [1.14, 0.32],
            [1.4, 0.4],
            [1.47, 0.02],
            [1.32, -0.44],
            [0.98, -0.34],
            [0.7, -0.26],
            [0.46, -0.1],
          ]),
        ],
        skin,
        { key: "head" },
      ),
      ...part("beak", [
        soft(
          [
            on([
              [0.5, -0.02],
              [0.3, -0.055],
              [0.06, -0.035],
              [0, 0],
              [0.2, 0.0],
              [0.5, 0.03],
            ]),
          ],
          darker(horn, 0.12),
          { key: "lower" },
        ),
        soft(
          [
            on([
              [0.52, 0.13],
              [0.34, 0.105],
              [0.12, 0.045],
              [-0.03, -0.012],
              [0.1, 0.0],
              [0.34, 0.016],
              [0.54, 0.016],
            ]),
          ],
          horn,
          { key: "upper" },
        ),
      ]),
      circle(0.052, {
        key: "eye",
        at: at(0.69, 0.12),
        fill: "#17110d",
        stroke: null,
      }),
      circle(0.016, {
        key: "glint",
        at: at(0.675, 0.14),
        fill: "#ffffff",
        stroke: null,
      }),
    ]),
  ];
}

// ----- Two barbs, close up ----------------------------------------------------

/** Where the close-up is drawn, and its radius. */
const LENS = { at: [2.04, 0.74] as Vec, r: 0.86 } as const;
/** How the barbs run in it, as they do on the vane. */
const LEAN = 24 * DEG;
/** Between one barbule and the next along a barb. */
const PITCH = 0.17;
/** The two barbs' places, held, and the barbules' angles and lengths. */
const LOWER = -0.5;
const UPPER = 0.28;
const HOOKED_LIE = { angle: 62 * DEG, long: 0.79 } as const;
export const GROOVED_LIE = { angle: -32 * DEG, long: 0.92 } as const;
/** How far the hooks slide before the last lets go, and the gap after. */
const SLIDE = 0.8;
const CLEAR = 0.1;

/** How far the upper barb has been drawn from the lower. */
export function drawnOff(apart: number): Vec {
  const slid = SLIDE * clamp(apart / 0.8);
  const free = CLEAR * clamp((apart - 0.8) / 0.2);
  return [
    -slid * libm.cos(GROOVED_LIE.angle),
    -slid * libm.sin(GROOVED_LIE.angle) + free,
  ];
}

/**
 * Where a hooked barbule crosses the grooved ones over it when all is
 * held: how far along it, and how far along each of them. Moved by
 * `drawnOff`, a crossing keeps its place on the hook and slides on the
 * groove.
 */
export function crossings(): readonly { hook: number; groove: number }[] {
  const { angle: h } = HOOKED_LIE;
  const { angle: g } = GROOVED_LIE;
  const turn = libm.sin(h - g);
  const gap = UPPER - LOWER;
  return Array.from({ length: 12 }, (_, k) => {
    const x = (k - 3) * PITCH;
    // The barbule from (0, 0) at h meets the one from (x, gap) at g.
    const hook = (gap * libm.cos(g) - x * libm.sin(g)) / turn;
    const groove = (gap * libm.cos(h) - x * libm.sin(h)) / turn;
    return { hook, groove };
  })
    .filter(
      (c) =>
        c.hook > 0.3 &&
        c.hook < HOOKED_LIE.long &&
        c.groove > 0 &&
        c.groove < GROOVED_LIE.long,
    )
    .toSorted((a, c) => c.hook - a.hook)
    .slice(0, 4);
}

const HUES = { hooked: "#b4532c", grooved: "#3f7f8c", hooks: "#7d2413" };

/** The barbules' roots along a barb, and a little past the field's edge. */
const ROOTS = Array.from({ length: 22 }, (_, k) => (k - 11) * PITCH);

function pair(b: FeatherBuild, apart: number): { els: Element[]; hook: Vec } {
  const [dx, dy] = drawnOff(apart);
  const barb = (y: number, x: number): Vec[] => [
    [-2.2 + x, y + 0.02],
    [-0.7 + x, y],
    [0.7 + x, y],
    [2.2 + x, y + 0.02],
  ];
  const turned = (pts: readonly Vec[]): Vec[] => putAll(pts, [0, 0], LEAN);
  const from = (x: number, y: number, a: number, long: number): Vec[] => [
    [x, y],
    [x + 0.5 * long * libm.cos(a + 0.05), y + 0.5 * long * libm.sin(a + 0.05)],
    [x + long * libm.cos(a), y + long * libm.sin(a)],
  ];
  const lower = { x: 0, y: LOWER };
  const upper = { x: dx, y: UPPER + dy };
  const hooked = (o: { x: number; y: number }): Vec[][] =>
    ROOTS.map((x) => from(x + o.x, o.y, HOOKED_LIE.angle, HOOKED_LIE.long));
  const grooved = (o: { x: number; y: number }): Vec[][] =>
    ROOTS.map((x) => from(x + o.x, o.y, GROOVED_LIE.angle, GROOVED_LIE.long));
  const held = crossings();
  const hooksOf = (o: { x: number; y: number }): Vec[][] =>
    ROOTS.flatMap((x) =>
      held.map(({ hook }): Vec[] => {
        // Over the groove's edge and back under it.
        const at: Vec = [
          x + o.x + hook * libm.cos(HOOKED_LIE.angle),
          o.y + hook * libm.sin(HOOKED_LIE.angle),
        ];
        return [
          [0, -0.026],
          [0.026, -0.008],
          [0.044, 0.02],
          [0.028, 0.038],
          [0.008, 0.028],
        ].map(([px, py]) => add(at, [px!, py!]));
      }),
    );
  const bars = (o: { x: number; y: number }): Vec[] =>
    ribbon(barb(o.y, o.x), () => 0.062);
  const barbColor = mix(b.color, "#2c1d12", 0.12);
  const under = [lower, upper].flatMap(grooved).map(turned);
  const over = [lower, upper].flatMap(hooked).map(turned);
  return {
    els: [
      ...part("barbules", [
        ...part("groovedBarbules", [
          strokes(under, darker(HUES.grooved, 0.1), 0.052),
          strokes(under, lighter(HUES.grooved, 0.16), 0.02),
        ]),
        ...part("hookedBarbules", [
          strokes(over, darker(HUES.hooked, 0.1), 0.034),
          strokes(over, lighter(HUES.hooked, 0.08), 0.016),
        ]),
        ...part("hooks", [
          strokes(
            [lower, upper].flatMap(hooksOf).map(turned),
            HUES.hooks,
            0.017,
          ),
        ]),
      ]),
      ...part("closeBarbs", [
        soft([lower, upper].map(bars).map(turned), barbColor),
        strokes(
          [lower, upper].map((o) => turned(barb(o.y + 0.02, o.x))),
          lighter(barbColor, 0.14),
          0.03,
        ),
      ]),
    ],
    hook: put(
      add(
        [2 * PITCH - 0.4, LOWER],
        spoke([0, 0], held[0]!.hook, HOOKED_LIE.angle),
      ),
      [0, 0],
      LEAN,
    ),
  };
}

/** Two loose barbs: barbules long and limp, with no hooks on them. */
function loosePair(b: FeatherBuild): Element[] {
  const lines = [-0.46, 0.34].map((y, j): Vec[] =>
    Array.from({ length: 13 }, (_, k): Vec => {
      const x = lerp(-1.3, 1.3, k / 12);
      return [x, y + 0.07 * libm.sin(2.1 * x + 2 * j) + 0.28 * x];
    }),
  );
  const long = lines.flatMap((l, j) =>
    Array.from({ length: 44 }, (_, k): Vec[] => {
      const t = (k + 0.5) / 44;
      const i = Math.min(11, Math.floor(t * 12));
      const p = mid(l[i]!, l[i + 1]!, t * 12 - i);
      const way = k % 2 === 0 ? 1 : -1;
      const u = hashed(k, 7 + j) - 0.5;
      const a = way * (64 + 34 * u) * DEG + 0.2;
      return Array.from({ length: 6 }, (_g, n): Vec => {
        const r = (n / 5) * (0.62 + 0.24 * u);
        return spoke(p, r, a + 0.5 * libm.sin(1.7 * n + 9 * u) * (n / 5));
      });
    }),
  );
  return [
    ...part("barbules", [strokes(long, lighter(b.color, -0.06), 0.018)]),
    ...part("closeBarbs", [
      strokes(lines, darker(b.color, 0.22), 0.07),
      strokes(lines, lighter(b.color, 0.04), 0.035),
    ]),
  ];
}

/** Where on the feather the close-up looks, and how much of it. */
function seen(b: FeatherBuild): { at: Vec; r: number } {
  if (HOOKED.includes(b.form)) {
    return { at: splitAt(b, 0.62), r: 0.07 };
  }
  const s = SHAPES[b.form];
  return {
    at: barbAt(b, 1, Math.round(0.45 * (s.barbs - 1)), zipAt(0))[5]!,
    r: 0.07,
  };
}

function closeUp(b: FeatherBuild, zip: Zip): { els: Element[]; hook?: Vec } {
  const { at, r } = LENS;
  const spot = seen(b);
  const gray = "#8f8a82";
  const hooked = HOOKED.includes(b.form);
  const two = hooked ? pair(b, zip.apart) : undefined;
  // The two lines that widen from what is looked at to what is seen.
  const toward = libm.atan2(at[1] - spot.at[1], at[0] - spot.at[0]);
  const far = Math.hypot(at[0] - spot.at[0], at[1] - spot.at[1]);
  const open = libm.acos((spot.r - r) / far);
  return {
    els: [
      group({ key: "closeup" }, [
        strokes(
          [1, -1].map((way) => [
            spoke(spot.at, spot.r, toward + way * open),
            spoke(at, r, toward + way * open),
          ]),
          gray,
          0.012,
        ),
        circle(spot.r, {
          key: "spot",
          at: spot.at,
          fill: null,
          color: gray,
          width: 0,
          pen: 0.02,
        }),
        circle(r, { key: "ground", at, fill: "#f6f0e4", stroke: null }),
        group(
          { key: "field", at, scale: r, clip: P.ellipse(0, 0, 1, 1) },
          two?.els ?? loosePair(b),
        ),
        circle(r, {
          key: "rim",
          at,
          fill: null,
          color: gray,
          width: 0,
          pen: 0.03,
        }),
      ]),
    ],
    ...(two === undefined
      ? {}
      : { hook: add(at, [two.hook[0] * r, two.hook[1] * r]) }),
  };
}

// ----- The component -----------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

function draw(b: FeatherBuild): Drawing {
  const zip = zipAt(b.zip ?? 0);
  const s = SHAPES[b.form];
  const close = b.closeup ? closeUp(b, zip) : undefined;
  const bill = preener(b, zip);
  return {
    els: [...feather(b, zip), ...bill, ...(close?.els ?? [])],
    anchors: {
      tip: shaftAt(s, 1),
      base: shaftAt(s, 0),
      // A barb is a hair on the web: its label is sent to the middle of one.
      ...(HOOKED.includes(b.form)
        ? { barbs: barbAt(b, 1, Math.round(0.78 * (s.barbs - 1)), zip)[5]! }
        : {}),
      ...(close?.hook === undefined ? {} : { hook: close.hook }),
    },
  };
}

/** What an outline the author asks for runs round, and the shapes inside it. */
const SOLID = ["vane", "shaft", "quill", "bird"];
const INKED = ["web0", "web1", "stem", "foot", "head"];

export function drawFeather(b: FeatherBuild): Element[] {
  return [
    group(
      { key: "feather", trueColor: true, scaleWidth: true },
      lined(draw(b).els, b.outline, SOLID, INKED),
    ),
  ];
}

const REACH: Readonly<Record<Form, readonly [number, number, number, number]>> =
  {
    flight: [-0.2, -1.52, 0.65, 1.6],
    contour: [-0.72, -1.04, 0.72, 1.1],
    down: [-1.1, -0.34, 1.1, 1.38],
    semiplume: [-0.78, -1.03, 0.78, 1.54],
    filoplume: [-0.2, -1.02, 0.2, 1.23],
    bristle: [-0.27, -0.78, 0.27, 0.77],
  };

/** The layout box: the feather's, with room for what it is given. */
export function featherBounds(
  b: FeatherBuild,
): readonly [number, number, number, number] {
  const [x0, y0, x1, y1] = REACH[b.form];
  const { at, r } = LENS;
  const right = Math.max(
    x1,
    b.closeup ? at[0] + r + 0.02 : 0,
    b.zip === undefined ? 0 : 1.85,
  );
  return [
    x0,
    Math.min(y0, b.zip === undefined ? y0 : -1.17),
    right,
    Math.max(y1, b.closeup ? at[1] + r + 0.02 : y1),
  ];
}

/** Every part some feather draws, in words. */
const NAMES: Readonly<Record<string, string>> = {
  quill: "a quill",
  shaft: "a shaft",
  vane: "a vane",
  barbs: "bare barbs",
  downyBarbs: "downy barbs",
  barbules: "barbules",
  hookedBarbules: "barbules with hooks",
  groovedBarbules: "barbules with a grooved edge",
  hooks: "hooks",
  closeBarbs: "two barbs close up",
  beak: "the bill that draws it together",
};

function absentOf(b: FeatherBuild): Record<string, string> {
  const here = drawnKeys(draw(b).els);
  const out: Record<string, string> = {};
  for (const key of Object.keys(NAMES)) {
    if (!here.has(key)) {
      Object.defineProperty(out, key, {
        enumerable: true,
        configurable: true,
        get: () => whyAbsent(b, key),
      });
    }
  }
  return out;
}

function whyAbsent(b: FeatherBuild, key: string): string {
  const draws = (given: FeatherBuild): boolean =>
    drawnKeys(draw(given).els).has(key);
  if (key === "beak" && HOOKED.includes(b.form)) {
    return `the bill is drawn as it zips the vane, near "zip" 2`;
  }
  if (MAGNIFIED.includes(b.form) && draws({ ...b, closeup: true })) {
    return `it is too small to see on the whole feather: "closeup": true draws it`;
  }
  const other = FEATHERS.filter((form) =>
    draws({
      ...b,
      form,
      closeup: MAGNIFIED.includes(form),
      zip: key === "beak" ? 2 : undefined,
    }),
  );
  return `a ${b.form} feather has no part drawn as ${NAMES[key]}; "form" ${other.map((f) => `"${f}"`).join(", ")} has`;
}

const props = z.object({
  /** A feather by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(FEATHERS).default("flight"),
  color: z.string().optional(),
  /** Two of its barbs magnified beside it. */
  closeup: z.boolean().default(false),
  /** The vane split and drawn together again, from 0; ZIP_STEPS has the stops. */
  zip: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): FeatherBuild {
  const { form, closeup, zip } = p;
  if (zip !== undefined && !HOOKED.includes(form)) {
    throw new RenderError(
      `a ${form} feather's barbs have no hooks to zip: leave "zip" out, or give "form" "flight" or "contour"`,
      "zip",
    );
  }
  if (zip !== undefined && zip < 0) {
    throw new RenderError(`"zip" counts from 0, not ${zip}`, "zip");
  }
  if (closeup && !MAGNIFIED.includes(form)) {
    throw new RenderError(
      `a ${form} has too few barbs to magnify two of: leave "closeup" out, or give "form" ${MAGNIFIED.map((f) => `"${f}"`).join(", ")}`,
      "closeup",
    );
  }
  return {
    form,
    closeup,
    zip,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),

    color: p.color === undefined ? SHAPES[form].color : named(p.color, {}),
  };
}

/** The build a feather's props make, for its tests. */
export const featherBuild = (given: Record<string, unknown>): FeatherBuild =>
  buildOf(props.parse(given));

export const featherAnchors = (
  b: FeatherBuild,
): Readonly<Record<string, Vec>> => draw(b).anchors;

export const Feather = component({
  describe:
    "One feather, and how its vane holds together. Its form is flight, contour, down, semiplume, filoplume or bristle; closeup magnifies two barbs and their barbules' hooks; zip splits the vane and zips it again, resting on whole numbers: 0 whole, 1 split, its hooks let go, 2 drawn together by the bird's bill, half zipped, 3 whole again.",
  props,
  presets: "asset",
  render: (p: Props) => drawFeather(buildOf(p)),
  anchors: (p: Props) => featherAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => featherBounds(buildOf(p)),
});
