/**
 * How natural selection changed Darwin's finches: the medium ground
 * finches of Daphne Major, a small island of the Galápagos, which Peter
 * and Rosemary Grant measured from 1973.
 *
 * The population is drawn as its birds, a dot each twenty, stacked by
 * the depth of their beaks. In the drought of 1977, when 24 mm of rain
 * fell in the wet season (Wikipedia, "Peter and Rosemary Grant"), the
 * plants made few seeds; the small, soft ones grew scarce and the large,
 * hard ones were left, which only deep beaks crack, and about 85% of the
 * birds died (National Geographic, on the Grants). No bird's beak
 * changed: the dots of the birds that died are emptied where they stood,
 * and the mean of those left moves from 9.2 mm to 9.9; their young, as
 * beak depth is inherited, averaged 9.7 (The Open University, OpenLearn,
 * "Natural selection in Darwin's finches", from Boag and Grant). After
 * the El Niño rains of 1982-83, eight months of rain where two are usual
 * (Wikipedia, "Peter and Rosemary Grant"), small seeds were many again,
 * small beaks did better, and the mean fell 2.5% (Wikipedia, "Medium
 * ground finch"; National Geographic).
 *
 * The spread of the beaks, a standard deviation of 0.85 mm, is judged
 * from the published histogram's span, 7.1 to 11.5 mm; so are how many
 * of the young are drawn (as many as their parents' generation was, to
 * compare the two), how many died after the rains, and the seeds
 * counted on the ground.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, group, line, named, path, rect, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { drawnKeys } from "./unseen.ts";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

/** The last step of "course": 0 1976, 1 the drought, 2 the young, 3 the rains. */
const LAST = 3;

// ----- The measures -----------------------------------------------------------------------------------------

/** Mean beak depth, mm: before the drought, of its survivors, of their young (OpenLearn, from Boag and Grant). */
export const MEANS = { before: 9.2, survivors: 9.9, young: 9.7 } as const;
/** The share the mean fell after the rains of 1982-83 (Wikipedia, "Medium ground finch"). */
export const WET_FALL = 0.025;
/** The mean after the rains, mm. */
export const AFTER_RAINS = MEANS.young * (1 - WET_FALL);
/** The share of the birds that died in the drought (National Geographic, on the Grants). */
export const DIED = 0.85;
/** Birds before the drought, about (OpenLearn). */
const BIRDS = 1400;
/** Birds a dot stands for. */
export const PER_DOT = 20;
/** Dots in a generation. */
const DOTS = BIRDS / PER_DOT;
/** The spread of beak depth, mm, judged. */
const SPREAD = 0.85;
/** The share of the young drawn dying after the rains, judged. */
const WET_DIED = 0.4;

/** The bins dots are stacked in, mm: 7 to 12 by quarters. */
const BIN = 0.25;
const LOW = 7;
const HIGH = 12;
const BINS = Math.round((HIGH - LOW) / BIN);
const binMid = (i: number): number => LOW + (i + 0.5) * BIN;

/** The share of a normal spread under x (Abramowitz and Stegun 7.1.26). */
function below(x: number, mean: number, sd: number): number {
  const z = (x - mean) / (sd * Math.SQRT2);
  const t = 1 / (1 + 0.3275911 * Math.abs(z));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      libm.exp(-z * z);
  return 0.5 * (1 + (z < 0 ? -y : y));
}

/** Whole counts in proportion to weights, adding up to a total (largest remainders). */
function apportion(weights: readonly number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (w / sum) * total);
  const whole = exact.map(Math.floor);
  const left = total - whole.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => [e - Math.floor(e), i] as const)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; k < left; k++) {
    whole[order[k]![1]]! += 1;
  }
  return whole;
}

/** A generation's dots in each bin, spread about a mean. */
function generation(mean: number): number[] {
  return apportion(
    Array.from(
      { length: BINS },
      (_, i) =>
        below(LOW + (i + 1) * BIN, mean, SPREAD) -
        below(LOW + i * BIN, mean, SPREAD),
    ),
    DOTS,
  );
}

/** The mean depth of dots by bin. */
export function meanOf(counts: readonly number[]): number {
  const n = counts.reduce((a, b) => a + b, 0);
  return counts.reduce((a, c, i) => a + c * binMid(i), 0) / n;
}

/**
 * Those of a generation that live: as many as are kept, more of them
 * the more a bin's depth is favored, by a weight e^(k x); of the k
 * tried, the one whose whole dots come nearest the mean measured.
 */
function survivors(
  counts: readonly number[],
  kept: number,
  mean: number,
): number[] {
  let best: number[] = [];
  let off = Infinity;
  for (let n = -4000; n <= 4000; n++) {
    const k = n / 500;
    const lived = apportion(
      counts.map((c, i) => c * libm.exp(k * (binMid(i) - LOW))),
      kept,
    ).map((s, i) => Math.min(s, counts[i]!));
    const miss = Math.abs(meanOf(lived) - mean);
    if (lived.reduce((a, b) => a + b, 0) === kept && miss < off) {
      best = lived;
      off = miss;
    }
  }
  return best;
}

/** The birds before the drought, by bin. */
export const BEFORE = generation(MEANS.before);
/** Those that lived through it. */
export const LIVED = survivors(
  BEFORE,
  Math.round(DOTS * (1 - DIED)),
  MEANS.survivors,
);
/** Their young. */
export const YOUNG = generation(MEANS.young);
/** The young that lived on after the rains. */
export const LIVED_RAINS = survivors(
  YOUNG,
  Math.round(DOTS * (1 - WET_DIED)),
  AFTER_RAINS,
);

// ----- Colors -----------------------------------------------------------------------------------------------

/** Drawn for the dark ground and restated for a light one. */
const INK = "#c9d1da";
const EDGE = "#5d6976";
const BIRD = "#e0a45a";
const YOUNG_BIRD = "#8fbf6a";
const DEAD = "#7b8794";
const GROUND = "#5a4a3a";
const SMALL_SEED = "#e3c27a";
const LARGE_SEED = "#a57c4c";
const SPINE = "#d9c39a";
const RAIN = "#6aa6d8";

// ----- Layout -----------------------------------------------------------------------------------------------

/** The island's panel: its year, its rain, its seeds and two beaks. */
const PANEL_AT: Vec = [-5.45, 0];
const PANEL_W = 3.7;
const PANEL_H = 8;

/** The plot: depth across, mm to units. */
const X0 = -2.45;
const PER_MM = 1.86;
const xOf = (mm: number): number => X0 + (mm - LOW) * PER_MM;
/** The two rows' baselines: the parents', and their young's. */
const TOP_BASE = 0.8;
const LOW_BASE = -3.05;
const DOT_R = 0.11;
const PITCH = 0.25;

// ----- The drawing ------------------------------------------------------------------------------------------

export interface SelectionBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

/** A stable number in [0, 1) for a dot, so the dead don't go in order. */
function hashed(i: number, j: number): number {
  const s = libm.sin(i * 12.9898 + j * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * A row of the population: each bin's dots stacked from the baseline,
 * those that live at the foot, those that die above them, emptied as
 * `dying` goes from 0 to 1, each at a moment of its own.
 */
function row(
  key: string,
  base: number,
  counts: readonly number[],
  lived: readonly number[],
  dying: number,
  color: string,
  grow = 1,
): Element {
  const live: Element[] = [];
  const dead: Element[] = [];
  counts.forEach((n, i) => {
    for (let j = 0; j < n; j++) {
      const at: Vec = [xOf(binMid(i)), base + DOT_R + 0.04 + j * PITCH];
      const born = smooth((grow - hashed(i + 40, j) * 0.6) / 0.4);
      if (born <= 0) {
        continue;
      }
      const gone =
        j < lived[i]! ? 0 : smooth((dying - hashed(i, j) * 0.6) / 0.4);
      const r = DOT_R * born;
      if (gone < 1) {
        live.push(
          circle(r, {
            key: `bird${i}_${j}`,
            at,
            fill: color,
            stroke: null,
            opacity: 1 - gone,
          }),
        );
      }
      if (gone > 0) {
        dead.push(
          circle(r - 0.02, {
            key: `died${i}_${j}`,
            at,
            fill: null,
            stroke: DEAD,
            width: 0.03,
            opacity: gone,
          }),
        );
      }
    }
  });
  return group({ key }, [
    ...(dead.length > 0 ? [group({ key: "dead" }, dead)] : []),
    group({ key: "living" }, live),
  ]);
}

/**
 * A row's axis: a line and the millimeters under it, and what they
 * measure, as strongly as `titled` gives: under the lower row once it is
 * drawn, and till then under the upper.
 */
function axis(key: string, base: number, titled: number, opacity = 1): Element {
  const marks: Element[] = [
    line([xOf(LOW) - 0.1, base], [xOf(HIGH) + 0.1, base], {
      key: "line",
      color: EDGE,
      width: 0.025,
    }),
  ];
  for (let mm = LOW; mm <= HIGH; mm++) {
    marks.push(
      line([xOf(mm), base], [xOf(mm), base - 0.08], {
        key: `tick${mm}`,
        color: EDGE,
        width: 0.025,
      }),
      text(String(mm), {
        key: `mm${mm}`,
        at: [xOf(mm), base - 0.27],
        size: 0.25,
        fill: INK,
        align: "center",
        valign: "middle",
      }),
    );
  }
  if (titled > 0) {
    marks.push(
      text("beak depth, mm", {
        key: "title",
        at: [xOf((LOW + HIGH) / 2), base - 0.62],
        size: 0.25,
        fill: INK,
        align: "center",
        valign: "middle",
        opacity: titled,
      }),
    );
  }
  return group({ key, opacity }, marks);
}

/** A mean, as a line up from the baseline and its depth over it. */
function meanMark(
  key: string,
  base: number,
  mm: number,
  words: string,
  side: "left" | "right",
  opacity = 1,
): Element {
  const x = xOf(mm);
  return group({ key, opacity }, [
    line([x, base], [x, base + 2.55], {
      key: "line",
      color: INK,
      width: 0.025,
      dash: [0.08, 0.06],
    }),
    // A point atop it, at the mean.
    path(
      P.polyline(
        [
          [x - 0.08, base + 2.7],
          [x + 0.08, base + 2.7],
          [x, base + 2.56],
        ],
        true,
      ),
      { key: "point", fill: INK, stroke: null },
    ),
    text(words, {
      key: "depth",
      at: [x + (side === "right" ? 0.08 : -0.08), base + 2.45],
      size: 0.25,
      fill: INK,
      align: side === "right" ? "left" : "right",
      valign: "middle",
    }),
  ]);
}

/** A small seed, soft, and a large one, hard: a caltrop's woody fruit with its spines. */
function smallSeed(key: string, at: Vec, opacity = 1): Element {
  return path(P.ellipse(at[0], at[1], 0.055, 0.038), {
    key,
    fill: SMALL_SEED,
    stroke: null,
    opacity,
  });
}
function largeSeed(key: string, at: Vec, opacity = 1): Element {
  const [x, y] = at;
  return group({ key, opacity }, [
    line([x - 0.08, y + 0.05], [x - 0.17, y + 0.17], {
      key: "spineLeft",
      color: SPINE,
      width: 0.025,
      cap: "round",
    }),
    line([x + 0.08, y + 0.05], [x + 0.17, y + 0.17], {
      key: "spineRight",
      color: SPINE,
      width: 0.025,
      cap: "round",
    }),
    path(
      P.smooth(
        [
          [x - 0.14, y + 0.06],
          [x, y + 0.1],
          [x + 0.14, y + 0.06],
          [x + 0.08, y - 0.08],
          [x, y - 0.11],
          [x - 0.08, y - 0.08],
        ],
        true,
      ),
      { key: "husk", fill: LARGE_SEED, stroke: null },
    ),
  ]);
}

/**
 * Seeds on the ground in each year, judged: many small in 1976, few in
 * the drought, more than ever after the rains. None are drawn for 1978,
 * the young's year, as no source found gives its seeds.
 */
const SEEDS = [
  { small: 36, large: 8 },
  { small: 3, large: 7 },
  { small: 0, large: 0 },
  { small: 56, large: 4 },
] as const;
/** How much of the ground is drawn at a count: none in 1978. */
const groundShown = (course: number): number =>
  course <= 1 ? 1 : course < 2 ? 1 - smooth(course - 1) : smooth(course - 2);

/** How many of a kind of seed lie on the ground at a count. */
function seedsAt(course: number, kind: "small" | "large"): number {
  const i = Math.min(Math.floor(course), LAST - 1);
  const t = smooth(course - i);
  return lerp(SEEDS[i]![kind], SEEDS[Math.min(i + 1, LAST)]![kind], t);
}

/** The ground's box, in the island's panel. */
const GROUND_BOX = [-7.05, -3.8, -3.85, -1.5] as const;

/** Points in the ground, each the first of a stable series of tries that keeps `apart` from those before it and clear of what is given. */
function spaced(
  n: number,
  salt: number,
  pad: number,
  apart: number,
  clear: readonly (readonly [Vec, number])[],
): Vec[] {
  const [x0, y0, x1, y1] = GROUND_BOX;
  const out: Vec[] = [];
  let k = 0;
  while (out.length < n) {
    const at: Vec = [
      lerp(x0 + pad, x1 - pad, hashed(k, salt)),
      lerp(y0 + pad, y1 - pad, hashed(salt, k + 7)),
    ];
    k++;
    const free =
      out.every((o) => Math.hypot(o[0] - at[0], o[1] - at[1]) >= apart) &&
      clear.every(([o, r]) => Math.hypot(o[0] - at[0], o[1] - at[1]) >= r);
    if (free || k > 4000) {
      out.push(at);
    }
  }
  return out;
}

/** Where each large seed lies, apart from those before it, so where one lies never depends on how many there are. */
const LARGE_AT: readonly Vec[] = spaced(
  Math.max(...SEEDS.map((n) => n.large)),
  11,
  0.25,
  0.6,
  [],
);
/** Where each small seed lies, apart from the large ones and from each other. */
const SMALL_AT: readonly Vec[] = spaced(
  Math.max(...SEEDS.map((n) => n.small)),
  3,
  0.12,
  0.13,
  LARGE_AT.map((at) => [at, 0.3] as const),
);

function seedBed(course: number): Element {
  const [x0, y0, x1, y1] = GROUND_BOX;
  const small = seedsAt(course, "small");
  const large = seedsAt(course, "large");
  const smalls: Element[] = [];
  for (let i = 0; i < Math.ceil(small); i++) {
    smalls.push(smallSeed(`seed${i}`, SMALL_AT[i]!, clamp(small - i, 0, 1)));
  }
  const larges: Element[] = [];
  for (let i = 0; i < Math.ceil(large); i++) {
    larges.push(largeSeed(`seed${i}`, LARGE_AT[i]!, clamp(large - i, 0, 1)));
  }
  return group({ key: "seeds", opacity: groundShown(course) }, [
    path(P.rect(x0, y0, x1 - x0, y1 - y0, 0.12), {
      key: "ground",
      fill: GROUND,
      stroke: null,
    }),
    group({ key: "smallSeeds" }, smalls),
    group({ key: "largeSeeds" }, larges),
  ]);
}

/** The year and its rain, at a count. */
function yearOf(course: number): { year: string; rain: string } {
  if (course < 0.5) {
    return { year: "1976", rain: "two months of rain, as usual" };
  }
  if (course < 1.5) {
    return { year: "1977: the drought", rain: "wet season: 24 mm of rain" };
  }
  if (course < 2.5) {
    // No source found gives 1978's rain or seeds, so only its year.
    return { year: "1978: their young", rain: "" };
  }
  return { year: "1982-83: El Niño", rain: "eight months of rain" };
}

// ----- The two beaks ---------------------------------------------------------------------------------------

/** The heads, both at one scale: units a millimeter. */
export const HEAD_MM = 0.065;
/** A beak's length, mm, judged: the same for both. */
const BEAK_LONG = 11;
/** How much of a beak's depth at its base is the upper mandible's, judged. */
const UPPER = 0.58;
/** A female's gray-brown, judged: a male is black, beak and all. */
const HEAD_FILL = "#6e6259";
/** A beak's horn color, judged. */
const BEAK_FILL = "#c4b296";
const BEAK_SHADE = "#a8957a";
const EYE = "#140f0c";
const GLINT = "#f4f1ea";
const MOUTH = "#3a312b";
/** The depth's mark: a color that shows on the beak and on the head. */
const MEASURE = "#d9622b";

/** A quadratic curve from one point to another, sampled. */
function curve(from: Vec, via: Vec, to: Vec, n = 12): Vec[] {
  return Array.from({ length: n }, (_, i): Vec => {
    const t = (i + 1) / n;
    const a = (1 - t) * (1 - t);
    const b = 2 * t * (1 - t);
    const c = t * t;
    return [
      a * from[0] + b * via[0] + c * to[0],
      a * from[1] + b * via[1] + c * to[1],
    ];
  });
}

/**
 * The head and neck in profile, in millimeters from the corner of the
 * face where the beak's base meets the mouth's line, facing right: the
 * crown running into the nape, the neck cut level below, and the throat
 * up to the chin. The same for both heads.
 */
const BUST: readonly Vec[] = [
  [0.3, 5],
  ...curve([0.3, 5], [-0.2, 9.4], [-5, 10.3]),
  ...curve([-5, 10.3], [-11, 10.8], [-12.8, 5.5]),
  ...curve([-12.8, 5.5], [-13.8, 0], [-13, -9]),
  [-3.5, -9],
  ...curve([-3.5, -9], [-1.6, -7], [-0.4, -5.4]),
  ...curve([-0.4, -5.4], [0.5, 0], [0.3, 5]).slice(0, -1),
];
/** The eye and the mouth's corner, under it, in the same millimeters. */
const EYE_AT: Vec = [-3.4, 3.1];
const EYE_R = 1.5;
const CORNER: Vec = [-3.1, -0.7];

/**
 * A ground finch's head in profile, facing right, its beak `mm` deep at
 * its base: two mandibles with the mouth's line between them, the upper
 * one's edge curving down to the tip, and the depth marked across the
 * base with its value beyond the tip. `at` is where the beak's base
 * meets the mouth's line.
 */
function head(key: string, mm: number, at: Vec, words: string): Element {
  const k = HEAD_MM;
  const to = ([x, y]: Vec): Vec => [at[0] + x * k, at[1] + y * k];
  const up = UPPER * mm;
  const low = (1 - UPPER) * mm;
  const long = BEAK_LONG;
  const tip: Vec = [long, -0.08 * mm];
  const lowTip: Vec = [0.93 * long, -0.1 * mm];
  const upper: Vec[] = [
    [0, up],
    ...curve([0, up], [0.55 * long, up], tip),
    ...curve(tip, [0.5 * long, 0.02 * mm], [0, 0]),
  ];
  // Its top runs under the upper mandible, which covers it.
  const lower: Vec[] = [
    [0, 0.1 * mm],
    ...curve([0, 0.1 * mm], [0.5 * long, 0.1 * mm], lowTip),
    ...curve(lowTip, [0.45 * long, -low], [0, -low]),
  ];
  return group({ key }, [
    group({ key: "bird", trueColor: true }, [
      path(P.polyline(BUST.map(to), true), {
        key: "head",
        fill: HEAD_FILL,
        stroke: null,
      }),
      path(P.polyline(lower.map(to), true), {
        key: "lower",
        fill: BEAK_SHADE,
        stroke: null,
      }),
      path(P.polyline(upper.map(to), true), {
        key: "upper",
        fill: BEAK_FILL,
        stroke: null,
      }),
      line(to(CORNER), to([0.5 * long, 0.01 * mm]), {
        key: "mouth",
        color: MOUTH,
        width: 0.025,
        cap: "round",
      }),
      circle(EYE_R * k, {
        key: "eye",
        at: to(EYE_AT),
        fill: EYE,
        stroke: null,
      }),
      circle(0.45 * k, {
        key: "glint",
        at: to([EYE_AT[0] + 0.5, EYE_AT[1] + 0.5]),
        fill: GLINT,
        stroke: null,
      }),
    ]),
    group({ key: "measure", trueColor: true }, [
      line(to([0, -low]), to([0, up]), {
        key: "depth",
        color: MEASURE,
        width: 0.035,
      }),
      ...[up, -low].map((y, i) =>
        line(to([-1, y]), to([1.6, y]), {
          key: `depthEnd${i}`,
          color: MEASURE,
          width: 0.035,
        }),
      ),
    ]),
    text(`${mm} mm`, {
      key: "value",
      at: [at[0] + (long + 1.6) * k, at[1] + 0.15],
      size: 0.26,
      fill: INK,
      align: "left",
      valign: "middle",
    }),
    text(words, {
      key: "words",
      at: [at[0] + (long + 1.6) * k, at[1] - 0.2],
      size: 0.25,
      fill: INK,
      align: "left",
      valign: "middle",
    }),
  ]);
}

/** Where each head's beak meets its mouth's line. */
export const SHALLOW_AT: Vec = [-6.2, 1.85];
export const DEEP_AT: Vec = [-6.2, 0.4];

function island(course: number): Element {
  const [cx, cy] = PANEL_AT;
  const top = cy + PANEL_H / 2;
  const { year, rain } = yearOf(course);
  const rainy = course > 2.5;
  return group({ key: "island" }, [
    rect(PANEL_W, PANEL_H, {
      key: "panel",
      at: PANEL_AT,
      fill: null,
      stroke: EDGE,
      width: 0.025,
      radius: 0.18,
    }),
    text("Daphne Major", {
      key: "caption",
      at: [cx, top - 0.3],
      size: 0.26,
      fill: INK,
      align: "center",
      valign: "middle",
    }),
    text(year, {
      key: "year",
      at: [cx, top - 0.75],
      size: 0.26,
      fill: INK,
      align: "center",
      valign: "middle",
    }),
    ...(rain === ""
      ? []
      : [
          text(rain, {
            key: "rain",
            at: [cx, top - 1.15],
            size: 0.25,
            fill: rainy ? RAIN : INK,
            align: "center",
            valign: "middle",
          }),
        ]),
    head("shallowBeak", 8, SHALLOW_AT, "shallow"),
    head("deepBeak", 11, DEEP_AT, "deep"),
    ...(groundShown(course) > 0 ? [seedBed(course), seedKey(course)] : []),
  ]);
}

/** What the seeds are, over the bed, drawn with it. */
function seedKey(course: number): Element {
  const cx = PANEL_AT[0];
  return group({ key: "key", opacity: groundShown(course) }, [
    smallSeed("smallSeed", [cx - 1.5, KEY_Y[0]]),
    text("small, soft seeds", {
      key: "smallWord",
      at: [cx - 1.2, KEY_Y[0]],
      size: 0.25,
      fill: INK,
      align: "left",
      valign: "middle",
    }),
    largeSeed("largeSeed", [cx - 1.5, KEY_Y[1]]),
    text("large, hard seeds", {
      key: "largeWord",
      at: [cx - 1.2, KEY_Y[1]],
      size: 0.25,
      fill: INK,
      align: "left",
      valign: "middle",
    }),
    text("deep beaks crack them", {
      key: "cracks",
      at: [cx - 1.2, KEY_Y[1] - 0.32],
      size: 0.25,
      fill: INK,
      align: "left",
      valign: "middle",
    }),
  ]);
}

/** The key's two lines. */
const KEY_Y = [-0.5, -0.92] as const;

function laidOut(b: SelectionBuild): Element[] {
  const c = b.course;
  const drought = smooth(c);
  const young = c >= 1 ? smooth(c - 1) : 0;
  const rains = c >= 2 ? smooth(c - 2) : 0;
  const parentsMean = lerp(meanOf(BEFORE), meanOf(LIVED), drought);
  const out: Element[] = [
    island(c),
    text(
      `${BIRDS.toLocaleString("en-US")} finches in 1976, a dot each ${PER_DOT}`,
      {
        key: "parentsWord",
        at: [X0 - 0.35, TOP_BASE + 2.95],
        size: 0.25,
        fill: INK,
        align: "left",
        valign: "middle",
      },
    ),
    axis("parentsAxis", TOP_BASE, 1 - young),
    row("parents", TOP_BASE, BEFORE, LIVED, drought, BIRD),
    meanMark(
      "meanBefore",
      TOP_BASE,
      meanOf(BEFORE),
      `${MEANS.before} mm`,
      "left",
      c > 0 ? 0.55 : 1,
    ),
  ];
  if (c > 0) {
    out.push(
      meanMark(
        "meanSurvivors",
        TOP_BASE,
        parentsMean,
        c >= 1 ? `survivors ${MEANS.survivors} mm` : "",
        "right",
        drought,
      ),
      group(
        { key: "diedWord", opacity: drought },
        [`about ${Math.round(DIED * 100)}% died;`, "no beak changed"].map(
          (said, i) =>
            text(said, {
              key: `line${i}`,
              at: [xOf(HIGH) + 0.1, TOP_BASE + 1.85 - 0.33 * i],
              size: 0.25,
              fill: INK,
              align: "right",
              valign: "middle",
            }),
        ),
      ),
    );
  }
  if (c > 1) {
    const youngMean = lerp(meanOf(YOUNG), meanOf(LIVED_RAINS), rains);
    out.push(
      text("their young, 1978: beak depth is inherited", {
        key: "youngWord",
        at: [X0 - 0.35, LOW_BASE + 2.95],
        size: 0.25,
        fill: INK,
        align: "left",
        valign: "middle",
        opacity: young,
      }),
      axis("youngAxis", LOW_BASE, 1, young),
      row("young", LOW_BASE, YOUNG, LIVED_RAINS, rains, YOUNG_BIRD, young),
      meanMark(
        "meanYoung",
        LOW_BASE,
        meanOf(YOUNG),
        `${MEANS.young} mm`,
        "right",
        (c > 2 ? 0.55 : 1) * young,
      ),
    );
    if (c > 2) {
      out.push(
        meanMark(
          "meanRains",
          LOW_BASE,
          youngMean,
          `after the rains ${AFTER_RAINS.toFixed(1)} mm`,
          "left",
          rains,
        ),
      );
    }
  }
  return out;
}

/** The island's panel and the two rows, as they are laid out. */
const LAID = [-7.35, -4.05, 7.35, 4.05] as const;
/** Drawn a little smaller and raised, as the other figures of courses are. */
const FIT = 0.92;
const LIFT = 0.47 - (FIT * (LAID[1] + LAID[3])) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

/** The drawing's box. */
export const SELECTION_BOUNDS = [
  ...placed([LAID[0], LAID[1]]),
  ...placed([LAID[2], LAID[3]]),
] as unknown as readonly [number, number, number, number];

/** What an outline draws a thin line round inside: the ground, the seeds' husks and the two heads. */
const INKED = ["ground", "husk", "head", "upper", "lower"];

/** What an outline goes round: the island's panel, open, along its edge, and the ground in it, solid. */
function framesOf(): Element[] {
  const ring = 0.06;
  const [x0, y0, x1, y1] = GROUND_BOX;
  return [
    path(P.rect(x0, y0, x1 - x0, y1 - y0, 0.12), {
      key: "groundFrame",
      fill: "#000000",
      stroke: null,
    }),
    rect(PANEL_W - ring, PANEL_H - ring, {
      key: "panelFrame",
      at: PANEL_AT,
      fill: null,
      stroke: "#000000",
      width: ring,
      radius: 0.18 - ring / 2,
    }),
  ];
}

export function drawSelection(b: SelectionBuild): Element[] {
  return [
    group(
      { key: "selection", at: [0, LIFT], scale: FIT, scaleWidth: true },
      lined(laidOut(b), b.outline, [], INKED, (color) =>
        silhouetteOf(framesOf(), color),
      ),
    ),
  ];
}

/** Each part drawn only from a count, and what it is. */
const LATER: readonly (readonly [number, string, readonly string[]])[] = [
  [1, "who died in the drought", ["dead", "meanSurvivors", "diedWord"]],
  [2, "their young", ["young", "youngWord", "meanYoung"]],
  [3, "the mean after the rains", ["meanRains"]],
];

/** The foot of the tallest stack in a row: there is a dot there. */
function stackFoot(counts: readonly number[], base: number): Vec {
  const i = counts.indexOf(Math.max(...counts));
  return [xOf(binMid(i)), base + DOT_R + 0.04];
}

/** A point on a beak's upper mandible, a third of the way to its tip. */
const beakAt = (mm: number, at: Vec): Vec => [
  at[0] + 0.35 * BEAK_LONG * HEAD_MM,
  at[1] + 0.25 * mm * HEAD_MM,
];

/** The point atop a mean's line. */
const onLine = (mm: number, base: number): Vec => [xOf(mm), base + 2.63];

function anchorsOf(b: SelectionBuild): Record<string, Vec> {
  const laid: Record<string, Vec> = {
    // On the panel's edge.
    island: [PANEL_AT[0] - PANEL_W / 2, 0],
    // On each beak, before its depth's mark.
    shallowBeak: beakAt(8, SHALLOW_AT),
    deepBeak: beakAt(11, DEEP_AT),
    parents: stackFoot(LIVED, TOP_BASE),
    parentsAxis: [xOf(LOW), TOP_BASE],
    meanBefore: onLine(meanOf(BEFORE), TOP_BASE),
  };
  if (groundShown(b.course) > 0) {
    laid.seeds = [GROUND_BOX[0] + 0.3, GROUND_BOX[3] - 0.3];
    laid.smallSeed = [PANEL_AT[0] - 1.5, KEY_Y[0]];
    laid.largeSeed = [PANEL_AT[0] - 1.5, KEY_Y[1]];
  }
  if (b.course >= 1) {
    laid.meanSurvivors = onLine(meanOf(LIVED), TOP_BASE);
    // On the ring of the highest emptied dot in the tallest bin.
    const i = BEFORE.indexOf(Math.max(...BEFORE));
    laid.dead = [
      DOT_R - 0.02 + xOf(binMid(i)),
      TOP_BASE + DOT_R + 0.04 + (BEFORE[i]! - 1) * PITCH,
    ];
  }
  if (b.course >= 2) {
    laid.young = stackFoot(LIVED_RAINS, LOW_BASE);
    laid.meanYoung = onLine(meanOf(YOUNG), LOW_BASE);
  }
  if (b.course >= 3) {
    laid.meanRains = onLine(meanOf(LIVED_RAINS), LOW_BASE);
  }
  return Object.fromEntries(
    Object.entries(laid).map(([k, v]) => [k, placed(v)]),
  );
}

function absentOf(b: SelectionBuild): Record<string, string> {
  const here = drawnKeys(drawSelection(b));
  const later: [string, string][] = LATER.flatMap(([course, what, parts]) =>
    parts
      .filter((k) => !here.has(k))
      .map((k): [string, string] => [
        k,
        `${what} is drawn from "course" ${course}`,
      ]),
  );
  for (const part of ["smallSeed", "largeSeed"]) {
    if (!here.has(part)) {
      later.push([
        part,
        'the seeds\' key is drawn with the seeds on the ground, for 1976, the drought and the rains, "course" 0, 1 and 3',
      ]);
    }
  }
  if (!here.has("seeds")) {
    later.push([
      "seeds",
      'the seeds on the ground are drawn for 1976, the drought and the rains, "course" 0, 1 and 3, as no source found gives 1978\'s',
    ]);
  }
  return Object.fromEntries(later);
}

// ----- The component ----------------------------------------------------------------------------------------

const props = z.object({
  /** The finches by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 1976, before the drought; 1 the drought of 1977, and who died; 2 their young; 3 the El Niño rains of 1982-83. */
  course: z.number().default(0),
  /** A cartoon line round the island's panel. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): SelectionBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, 1976, to ${LAST}, the rains of 1982-83, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const NaturalSelection = component({
  describe:
    "Natural selection in Darwin's ground finches on Daphne Major: the birds as dots by beak depth, the 1977 drought that killed the shallow-beaked, their young, and the rains that turned it back.",
  props,
  presets: "asset",
  render: (p: Props) => drawSelection(buildOf(p)),
  anchors: (p: Props) => anchorsOf(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => SELECTION_BOUNDS,
});
