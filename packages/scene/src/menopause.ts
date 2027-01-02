/**
 * What menopause is (notebooks/assets.md, "What menopause is"): the
 * follicles running low, the cycles coming apart and the periods ending;
 * when it comes; what it can feel like and how much that differs; what a
 * hot flash is; what changes for later health; what hormone therapy and
 * the other treatments did in trials; and when to get help.
 *
 * "shows" picks the picture, and "step" goes through it.
 *
 * The years run on one clock, counted from the last period. `PERIODS` is
 * the one list of when each period starts. The estrogen of a day comes
 * from the follicle that grows in that cycle (`ESTROGEN`), and the line of
 * the years is its average over twelve months (`averageAt`), so the
 * follicles, the periods and the hormone can't tell different stories.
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
import * as libm from "./libm.ts";
import {
  LINES,
  HUES as OVARIAN,
  OVARY,
  ovaryEdge,
  through,
} from "./menstrual-cycle.ts";
import * as P from "./path.ts";
import { hashed, through as smooth } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const MENOPAUSE_VIEWS = [
  "change",
  "when",
  "feel",
  "flash",
  "later",
  "hormones",
  "others",
  "help",
] as const;
export type MenopauseView = (typeof MENOPAUSE_VIEWS)[number];
export const LAST: Readonly<Record<MenopauseView, number>> = {
  change: 4,
  when: 1,
  feel: 1,
  flash: 3,
  later: 2,
  hormones: 3,
  others: 1,
  help: 2,
};
export interface MenopauseBuild {
  readonly shows: MenopauseView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What is measured --------------------------------------------------------------------------

/** How old the person in "change" is at the last period: when half have had theirs, near enough (Faddy 1992). */
export const AGE = 51;
/** How many follicles are left at an age past 37½: 25,000 then, and 1,000 at about 51 (Faddy 1992). */
export const follicleCount = (age: number): number =>
  25_000 * libm.exp(-0.237 * (age - 37.5));
/** When the average of estrogen begins to fall and is steady again, and when FSH begins to rise, in years from the last period (Randolph 2011). */
export const TURNS = { falls: -2.03, steady: 2.17, fshRises: -6.1 } as const;
/** Of 100 women, how many had their last period at each age, by the shares and quarters of 51,450 (Mishra 2017). */
export const AGES = [
  { key: "under40", name: "under 40", n: 2 },
  { key: "to44", name: "40 to 44", n: 8 },
  { key: "to48", name: "45 to 48", n: 15 },
  { key: "to50", name: "48 to 50", n: 25 },
  { key: "to53", name: "50 to 53", n: 25 },
  { key: "over53", name: "over 53", n: 25 },
] as const;
/** Of 100 women, how hot flashes went over the years (Tepper 2016). */
export const COURSES = [
  {
    key: "few",
    name: "few all along",
    n: 27,
    at: [0.12, 0.16, 0.16, 0.14, 0.12],
  },
  {
    key: "late",
    name: "many from the last period on",
    n: 29,
    at: [0.08, 0.16, 0.62, 0.74, 0.44],
  },
  {
    key: "early",
    name: "many before it, fewer after",
    n: 18,
    at: [0.6, 0.72, 0.7, 0.34, 0.14],
  },
  {
    key: "always",
    name: "many before it and long after",
    n: 26,
    at: [0.6, 0.78, 0.88, 0.86, 0.76],
  },
] as const;
/** How long frequent hot flashes go on, in years: half of the women had them longer (Avis 2015). */
export const LASTING = [
  { key: "inAll", name: "in all", n: 7.4 },
  { key: "sinceLast", name: "after the last period", n: 4.5 },
  { key: "blackWomen", name: "in all, in Black women", n: 10.1 },
] as const;
/** How far apart, in degrees Celsius, the temperatures of sweating and of shivering were (Freedman 1999). */
export const ZONE = { usual: 0.4, narrow: 0 } as const;
/** Of 100 hot flashes at the start of a trial, how many were left at its end (MacLennan 2004): 57.7 fewer with a placebo, and with hormones 75 of 100 fewer than that. */
export const RELIEF = [
  { key: "before", name: "at the start", n: 100 },
  { key: "placebo", name: "with a placebo", n: 42 },
  { key: "hormone", name: "with hormone therapy", n: 11 },
] as const;
/** Of 10,000 women in a year, how many more or fewer had each on the combined pill than on a placebo (Rossouw 2002). */
export const TRIAL = [
  { key: "strokes", name: "stroke", n: 8 },
  { key: "lungClots", name: "blood clot in the lungs", n: 8 },
  { key: "breast", name: "breast cancer", n: 8 },
  { key: "heart", name: "heart attack or death from it", n: 7 },
  { key: "hips", name: "broken hip", n: -5 },
  { key: "colorectal", name: "colorectal cancer", n: -6 },
] as const;
/** The same, for the heart, by years since menopause, in both trials together (Rossouw 2007). */
export const BY_YEARS = [
  { key: "under10", name: "under 10 years", n: -6 },
  { key: "to19", name: "10 to 19 years", n: 4 },
  { key: "over20", name: "20 years or more", n: 17 },
] as const;
/** The same, for all the serious events counted, by age (Manson 2013). */
export const BY_AGE = [
  { key: "fifties", name: "50 to 59", both: 12, alone: -19 },
  { key: "sixties", name: "60 to 69", both: 22, alone: undefined },
  { key: "seventies", name: "70 to 79", both: 38, alone: 51 },
] as const;
/** Of 10,000 women in a year, how many were found to have breast cancer over about 20 years (Chlebowski 2020). */
export const BREAST = [
  { key: "combined", name: "combined", took: 45, placebo: 36 },
  {
    key: "single",
    name: "estrogen alone, after the womb was removed",
    took: 30,
    placebo: 37,
  },
] as const;
/** Of 100 women who bled after menopause, how many had cancer of the womb's lining (Clarke 2018). */
export const CANCER_AFTER_BLEEDING = 9;

// ----- The clock ------------------------------------------------------------------------------------

const YEAR = 365.25;
/** The days from each period to the next, from the last one back. Judged, but for where the average they give turns. */
const LATE = [104, 38, 92, 27, 118, 45, 71, 33, 83, 30, 61] as const;
const EARLY = [25, 41, 23, 36, 27, 47, 22, 31, 24, 39, 26, 35, 21, 29] as const;
/** Every period's first day, in days from the last one's, the earliest first. */
export const PERIODS: readonly number[] = (() => {
  const out = [0];
  const back = (days: number): void => {
    out.push(out.at(-1)! - days);
  };
  LATE.forEach(back);
  for (let i = 0; i < 3; i++) {
    EARLY.forEach(back);
  }
  while (out.at(-1)! > -13 * YEAR) {
    back(28);
  }
  return out.toReversed();
})();
/** When the periods stop being regular, in years from the last. */
export const IRREGULAR =
  PERIODS.find((d, i) => i > 0 && d - PERIODS[i - 1]! !== 28)! / YEAR;
const FROM = -12 * 365;
const TO = 12 * 365;
const BEAT = (u: number): number => {
  const v = clamp(1 - u * u);
  return v * v;
};
/** Estrogen on each day, of what a usual cycle has at its peak: what each cycle's follicle makes, over what the body makes without one. */
export const ESTROGEN: readonly number[] = (() => {
  const day = Array.from({ length: TO - FROM + 1 }, (_, i) => {
    const t = (i + FROM) / YEAR;
    return lerp(0.16, 0.07, ramp(t, -2, 2.4));
  });
  PERIODS.slice(1).forEach((next, i) => {
    const from = PERIODS[i]!;
    const apart = next - from;
    // An egg is let go two weeks before the next period; a follicle grows over the two before that.
    const top = next - 14;
    const regular = apart === 28;
    const tall = regular ? 1 : 0.72 + 0.95 * hashed(i, 3);
    for (let d = Math.ceil(from); d < next; d++) {
      const at = Math.round(d) - FROM;
      if (at >= 0 && at < day.length) {
        day[at]! +=
          tall *
          (0.84 * BEAT((d - top) / 6) + 0.46 * BEAT((d - top - 7.5) / 6.5));
      }
    }
  });
  return day;
})();
export const estrogenAt = (years: number): number => {
  const at = clamp(years * YEAR - FROM, 0, ESTROGEN.length - 1);
  const i = Math.floor(at);
  return lerp(
    ESTROGEN[i]!,
    ESTROGEN[Math.min(i + 1, ESTROGEN.length - 1)]!,
    at - i,
  );
};
const SUMS = (() => {
  let n = 0;
  return [0, ...ESTROGEN.map((v) => (n += v))];
})();
const meanOver = (a: number, b: number): number => {
  const i = clamp(Math.round(a * YEAR) - FROM, 0, ESTROGEN.length - 1);
  const j = clamp(Math.round(b * YEAR) - FROM, i + 1, ESTROGEN.length);
  return (SUMS[j]! - SUMS[i]!) / (j - i);
};
const USUAL = meanOver(-11, -8);
/** Estrogen's average over the twelve months around `years`, of 100 for what it was. */
export const averageAt = (years: number): number =>
  (100 * meanOver(years - 0.5, years + 0.5)) / USUAL;
/** FSH's average, of its most: when it turns is Randolph's, how high is judged. */
export const fshAt = through([
  [-12, 0.08],
  [TURNS.fshRises, 0.09],
  [-2.05, 0.3],
  [-0.2, 0.82],
  [2, 1],
  [12, 1],
]);
/** How many periods began in the twelve months before `years`. */
export const periodsIn = (years: number): number =>
  PERIODS.filter((d) => d / YEAR > years - 1 && d / YEAR <= years).length;
/** The moments "change" rests at, in years from the last period. */
export const MOMENTS = [-9, -3.48, -0.9, 1.02, 6] as const;
export const yearsAt = (step: number): number => {
  const i = Math.min(MOMENTS.length - 2, Math.floor(step));
  return lerp(MOMENTS[i]!, MOMENTS[i + 1]!, ramp(step - i, 0.08, 0.92));
};

// ----- Colors and words -------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  plea: "#e0455a",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  track: "#d7dce2",
  estrogen: LINES.estradiol,
  fsh: LINES.fsh,
  period: "#c22f45",
  seed: "#8a4f86",
  span: "#8a63b8",
  more: "#d1483f",
  fewer: "#1c8f86",
  unsure: "#8d97a3",
  early: "#d1483f",
  usual: "#8a63b8",
  women: "#8a63b8",
  alone: "#2f73c4",
  skin: "#dcae8f",
  skinEdge: "#a97c5f",
  flushed: "#d8604f",
  vessel: "#c8323c",
  sweat: "#3f86c9",
  cloth: "#7f8ea2",
  hot: "#d1483f",
  cold: "#3f76b8",
  comfort: "#1c8f86",
  core: "#c9742a",
  bone: "#e6cf96",
  boneEdge: "#8d7a4e",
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
const BLEEDING_SAID =
  "Any bleeding after 12 months without a period needs a doctor soon, even once and even a little.";
const seeSoon = (): Element =>
  word("seeSoon", BLEEDING_SAID, [-7.45, -3.31], 0.29, "left", HUE.plea);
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

const plainText = (n: number): string => n.toLocaleString("en-US");
/** A cross-axis of bars, more to the right and fewer to the left. */
const swayRows = (
  rows: readonly {
    readonly key: string;
    readonly name: string;
    readonly n: number;
    readonly hue?: string;
  }[],
  axis: number,
  y: number,
  per: number,
  apart: number,
): Element[] =>
  rows.flatMap((r, i) => {
    const at = y - i * apart;
    const d = r.n < 0 ? -1 : 1;
    const hue = r.hue ?? (r.n < 0 ? HUE.fewer : HUE.more);
    const [x0, x1] = [axis, axis + r.n * per].toSorted((a, b) => a - b) as [
      number,
      number,
    ];
    return [
      bar(r.key, [x0, at - 0.17, x1, at + 0.17], hue),
      word(
        `${r.key}N`,
        `${Math.abs(r.n)}`,
        [axis + r.n * per + d * 0.12, at - 0.1],
        0.27,
        d > 0 ? "left" : "right",
        hue,
      ),
      word(
        `${r.key}Name`,
        r.name,
        [axis - d * 0.16, at - 0.1],
        0.26,
        d > 0 ? "right" : "left",
      ),
    ];
  });
const curve = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(P.polyline(line), {
    key,
    fill: null,
    stroke,
    width,
    cap: "round",
    join: "round",
    ...extra,
  });

// ----- "change" ------------------------------------------------------------------------------------------

const SEED = 100;
const OV = { at: [-5.35, 0.98] as Vec, k: 1.72 };
const onOvary = ([x, y]: Vec): Vec => [
  OV.at[0] + (x - OVARY[0]) * OV.k,
  OV.at[1] + (y - OVARY[1]) * OV.k,
];
/** Where each hundred follicles lie, near the ovary's edge, in the order they go. */
export const SEEDS: readonly Vec[] = (() => {
  const most = Math.round(follicleCount(AGE + MOMENTS[0]) / SEED);
  return Array.from({ length: most }, (_, i): Vec => {
    const a = i * 2.39996 + 0.5 * hashed(i, 1);
    const r = 0.66 + 0.25 * Math.sqrt(hashed(i, 2));
    return onOvary([
      OVARY[0] + 1.05 * r * libm.cos(a),
      OVARY[1] + 0.54 * r * libm.sin(a),
    ]);
  });
})();
export const seedsAt = (years: number): number =>
  Math.round(follicleCount(AGE + years) / SEED);
/** How far the follicle of the cycle has grown, 0 to 1, at a moment. */
export const growingAt = (years: number): number => {
  const d = years * YEAR;
  const next = PERIODS.find((p) => p > d);
  return next === undefined
    ? 0
    : ramp(d, next - 27, next - 14) * (1 - ramp(d, next - 14, next - 12));
};
const LONG = {
  x0: -1.75,
  x1: 7.3,
  y0: 0.15,
  y1: 2.35,
  from: -10,
  to: 8,
} as const;
const xYear = (t: number): number =>
  lerp(LONG.x0, LONG.x1, (t - LONG.from) / (LONG.to - LONG.from));
const yShare = (share: number): number => lerp(LONG.y0, LONG.y1, share / 1.3);
const NEAR = { x0: -1.75, x1: 7.3, y0: -1.85, y1: -0.75 } as const;
const CHANGE_SAID = [
  "In each cycle a few of the ovary's follicles grow. The one that ripens holds the egg, and makes estrogen.",
  "With fewer left, periods come closer together, then further apart. Estrogen swings, at times higher than before.",
  "Periods are skipped. From about two years before the last one, the average of estrogen falls.",
  "A year without a period: this is menopause. Only now can anyone tell that the last one was the last.",
  "Estrogen stays low and steady. The ovaries have a few follicles left, and they no longer ripen.",
] as const;
function change({ step }: MenopauseBuild): Element[] {
  const t = yearsAt(step);
  const left = seedsAt(t);
  const grown = growingAt(t);
  const ripe: Vec = onOvary([OVARY[0] + 0.12, OVARY[1] + 0.02]);
  const r = 0.1 + 0.42 * grown;
  const span = (a: number, b: number, n: number): number[] =>
    Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  const long = (f: (at: number) => number, to: number): Vec[] =>
    span(LONG.from, to, Math.max(2, Math.round((to - LONG.from) * 14))).map(
      (at): Vec => [xYear(at), yShare(f(at))],
    );
  const xDay = (at: number): number => lerp(NEAR.x0, NEAR.x1, at - (t - 1));
  const near = span(t - 1, t, 365).map((at): Vec => [
    xDay(at),
    lerp(NEAR.y0, NEAR.y1, estrogenAt(at) / 1.55),
  ]);
  const begun = PERIODS.map((d) => d / YEAR).filter(
    (at) => at > t - 1 && at <= t,
  );
  const n = periodsIn(t);
  return [
    group({ key: "ovary" }, [
      soft([ovaryEdge(OVARY, 0).map(onOvary)], OVARIAN.ovary, { key: "body" }),
      path(P.smooth(ovaryEdge(OVARY, 0).map(onOvary), true), {
        key: "rim",
        fill: null,
        stroke: OVARIAN.granulosa,
        width: 0.03,
      }),
    ]),
    group({ key: "follicles" }, [
      dots(
        SEEDS.slice(0, left).map(([x, y]) => [x, y, 0.047] as const),
        HUE.seed,
        { key: "body" },
      ),
      word(
        "said",
        `follicles left: about ${plainText(left * SEED)}`,
        [-7.45, -0.42],
        0.27,
        "left",
        HUE.seed,
      ),
      ...small(
        "each",
        [
          "Each dot is 100, by averages at each",
          "age (Faddy 1992), for someone whose",
          "last period comes at 51.",
        ],
        [-7.45, -0.82],
      ),
    ]),
    ...part(
      "ripening",
      grown > 0.02
        ? [
            dots([[...ripe, r]], OVARIAN.granulosa, { key: "wall", ...BEHIND }),
            dots([[...ripe, r * 0.8]], OVARIAN.fluid, { key: "body" }),
            dots(
              [[ripe[0] + r * 0.45, ripe[1] - r * 0.3, 0.05 + 0.03 * grown]],
              OVARIAN.eggEdge,
              { key: "egg" },
            ),
          ]
        : [],
    ),
    group({ key: "longLine" }, [
      facets([box(xYear(IRREGULAR), LONG.y0, xYear(1), LONG.y1)], HUE.span, {
        key: "spanBand",
        opacity: 0.13,
        ...BEHIND,
      }),
      word(
        "spanName",
        "perimenopause",
        [xYear(-2.2), LONG.y1 + 0.12],
        0.26,
        "center",
        HUE.span,
      ),
      word(
        "afterName",
        "after menopause",
        [xYear(4.5), LONG.y1 + 0.12],
        0.26,
        "center",
      ),
      lines(
        [
          [
            [LONG.x0, LONG.y1],
            [LONG.x0, LONG.y0],
            [LONG.x1, LONG.y0],
          ],
          ...[-10, -5, 0, 5].map((at): Vec[] => [
            [xYear(at), LONG.y0],
            [xYear(at), LONG.y0 - 0.08],
          ]),
        ],
        0.025,
        { key: "axis", stroke: HUE.said },
      ),
      ...[-10, -5, 0, 5].map((at) =>
        word(
          `tick${at}`,
          at === 0
            ? "last period"
            : at === -10
              ? "10 years before"
              : at < 0
                ? `${-at} before`
                : `${at} after`,
          [xYear(at), LONG.y0 - 0.33],
          0.24,
          at === -10 ? "left" : "center",
        ),
      ),
    ]),
    ...(
      [
        ["estrogenLine", HUE.estrogen, (at: number) => averageAt(at) / 100],
        ["callLine", HUE.fsh, (at: number) => fshAt(at) * 1.12],
      ] as const
    ).map(([key, hue, f]) =>
      group({ key }, [
        curve("whole", long(f, LONG.to), hue, 0.03, { opacity: 0.35 }),
        curve("soFar", long(f, t), hue, 0.065),
        dots([[xYear(t), yShare(f(t)), 0.085]], hue, { key: "body" }),
      ]),
    ),
    word(
      "estrogenName",
      "estrogen, average",
      [xYear(-9.7), yShare(1) - 0.36],
      0.26,
      "left",
      HUE.estrogen,
    ),
    word(
      "fshName",
      "FSH, the call to the ovary",
      [xYear(2.5), yShare(1.12) - 0.36],
      0.26,
      "left",
      HUE.fsh,
    ),
    group({ key: "twelveMonths" }, [
      lines(
        [
          [
            [NEAR.x0, NEAR.y0],
            [NEAR.x1, NEAR.y0],
          ],
          ...Array.from({ length: 13 }, (_, i): Vec[] => {
            const x = lerp(NEAR.x0, NEAR.x1, i / 12);
            return [
              [x, NEAR.y0],
              [x, NEAR.y0 - 0.06],
            ];
          }),
        ],
        0.02,
        { key: "axis", stroke: HUE.said },
      ),
      curve("trace", near, HUE.estrogen, 0.04),
      word(
        "name",
        "the 12 months up to now, day by day",
        [NEAR.x0, NEAR.y1 + 0.14],
        0.26,
        "left",
      ),
      word(
        "count",
        n === 0
          ? "no period in 12 months"
          : `${n} ${n === 1 ? "period" : "periods"}`,
        [NEAR.x1, NEAR.y1 + 0.14],
        0.27,
        "right",
        HUE.period,
      ),
    ]),
    ...part(
      "periods",
      begun.length === 0
        ? []
        : [
            facets(
              begun.map((at) =>
                box(
                  xDay(at),
                  NEAR.y0 - 0.24,
                  Math.min(xDay(at + 5 / YEAR), NEAR.x1),
                  NEAR.y0 - 0.06,
                ),
              ),
              HUE.period,
              { key: "body" },
            ),
          ],
    ),
    ...small(
      "note",
      [
        "When the lines turn is from 1,215 US women (Randolph 2011). Their height, and these periods, are an example. Pregnancy is",
        "still possible until menopause is complete. The studies were of women, and not everyone who goes through it is a woman.",
      ],
      [-7.45, -2.5],
    ),
    ...titles("What menopause is", CHANGE_SAID[saidAt(step)]!),
    seeSoon(),
  ];
}

// ----- "when" ------------------------------------------------------------------------------------------------

const WHEN_SAID = [
  "Half of women have had their last period by 50 to 52, and there is a wide range on either side.",
  "Before 45 it is called early, and before 40 premature. It can come by itself, or after treatment.",
] as const;
const COL = { x0: -7.2, apart: 1.12, y0: -0.2 } as const;
const EARLIER = [
  {
    key: "byItself",
    name: "By itself",
    says: ["More likely if it runs in the family, and in", "people who smoke."],
  },
  {
    key: "ovariesOut",
    name: "After the ovaries are removed",
    says: [
      "It starts at once, and not over years, at",
      "whatever age that is.",
    ],
  },
  {
    key: "treated",
    name: "After other treatment",
    says: ["Chemotherapy, radiation, or some hormone", "medicines."],
  },
] as const;
function when({ step }: MenopauseBuild): Element[] {
  const early = comes(step, 1);
  return [
    group({ key: "ages" }, [
      word(
        "name",
        "Of 100 women, at what age the last period came",
        [-7.45, 2.6],
        0.29,
        "left",
      ),
      ...AGES.flatMap((a, i) => {
        const x = COL.x0 + i * COL.apart;
        const hue = i < 2 ? mix(HUE.usual, HUE.early, early) : HUE.usual;
        return [
          dots(
            Array.from(
              { length: a.n },
              (_, j) =>
                [
                  x + (j % 4) * 0.2,
                  COL.y0 + Math.floor(j / 4) * 0.2,
                  0.078,
                ] as const,
            ),
            hue,
            { key: a.key },
          ),
          word(
            `${a.key}N`,
            `${a.n}`,
            [x + 0.3, COL.y0 - 0.42],
            0.27,
            "center",
            hue,
          ),
          word(
            `${a.key}Name`,
            a.name,
            [x + 0.3, COL.y0 - 0.78],
            0.24,
            "center",
          ),
        ];
      }),
      ...small(
        "whom",
        [
          "51,450 women in the UK, Scandinavia, Australia and Japan: a",
          "quarter by 48, half by 50, three quarters by 53 (Mishra 2017).",
          "In 3,302 US women it was half by 52½ (Gold 2013).",
        ],
        [-7.45, -1.45],
      ),
    ]),
    ...EARLIER.map((c, i) =>
      group({ key: c.key }, [
        ...paper(
          [0.55, 1.62 - i * 1.42, 7.45, 2.88 - i * 1.42],
          mix(HUE.cardRim, HUE.early, early),
          lerp(0.03, 0.05, early),
        ),
        word("name", c.name, [0.8, 2.51 - i * 1.42], 0.3, "left", INK),
        ...small("says", c.says, [0.8, 2.12 - i * 1.42], "left", INK, 0.25),
      ]),
    ),
    ...small(
      "meaning",
      [
        "Early menopause leaves bones and heart longer without",
        "estrogen, so doctors usually offer to replace it (NHS).",
      ],
      [0.55, -1.62],
    ),
    ...small(
      "note",
      [
        "Pregnancy is possible until it is complete. The NHS counts 1 year from the last period at 50 or over, and 2 years from 40 to 49.",
      ],
      [-7.45, -2.78],
    ),
    ...titles("When it comes", WHEN_SAID[saidAt(step)]!),
    seeSoon(),
  ];
}

// ----- "feel" -------------------------------------------------------------------------------------------------

const FEELS: readonly {
  readonly key: string;
  readonly name: string;
  readonly hue: string;
  readonly says: readonly (readonly string[])[];
}[] = [
  {
    key: "shown",
    name: "Well shown to come with it",
    hue: HUE.women,
    says: [
      ["Hot flashes and night sweats:", "75 to 85 of 100 (Merck Manual)"],
      ["Periods that change"],
      ["Broken sleep, more as it goes on:", "3,045 US women (Kravitz 2008)"],
      [
        "Vaginal dryness: 19 of 100 at 42 to",
        "53, 34 at 57 to 69 (Waetjen 2018)",
      ],
    ],
  },
  {
    key: "linked",
    name: "Linked to it, and debated",
    hue: HUE.soon,
    says: [
      [
        "Low mood. One review found 1.4",
        "times the odds around it (Badawy",
        "2024). Another found no rise for",
        "everyone, but one for some, after",
        "depression before or with bad",
        "flashes and sleep (Brown 2024)",
      ],
      ["Sore muscles and joints: 1.6 times", "the odds (Lu 2020)"],
    ],
  },
  {
    key: "tangled",
    name: "Hard to tell from other causes",
    hue: HUE.unsure,
    says: [
      [
        "Trouble concentrating, tiredness",
        "and worry. Poor sleep and a hard",
        "time in life bring these too",
      ],
      [
        "Leaking urine, and less wish for",
        "sex. These also come with age",
        "(Merck Manual)",
      ],
    ],
  },
];
const FEEL_SAID = [
  "For some it is hardly noticed, and for some it gets in the way of every day. Both are real.",
  "Hot flashes don't follow one course. These are four that were found in 1,455 US women.",
] as const;
function feel({ step }: MenopauseBuild): Element[] {
  return [
    ...FEELS.flatMap((c, i) => {
      const [x0, x1] = [-7.45 + i * 5.02, -2.59 + i * 5.02];
      return part(
        c.key,
        [
          ...paper([x0, -2.05, x1, 2.88]),
          bar("stripe", [x0, 2.75, x1, 2.88], c.hue, BEHIND),
          word("name", c.name, [x0 + 0.25, 2.25], 0.3, "left", INK),
          ...c.says.flatMap((lines, j) => {
            const above = c.says
              .slice(0, j)
              .reduce((n, l) => n + l.length * 0.37 + 0.22, 0);
            return small(
              `says${j}_`,
              lines,
              [x0 + 0.25, 1.72 - above],
              "left",
              INK,
              0.26,
            );
          }),
        ],
        step < 0.5 ? 1 : 0,
      );
    }),
    ...part(
      "courses",
      [
        ...COURSES.flatMap((c, i) => {
          const y = 2.05 - i * 1.02;
          const [x0, x1] = [-7.45, -4.05];
          const at = c.at.map((v, j): Vec => [
            lerp(x0, x1, j / 4),
            y - 0.32 + v * 0.72,
          ]);
          return [
            lines(
              [
                [
                  [x0, y - 0.34],
                  [x1, y - 0.34],
                ],
                [
                  [lerp(x0, x1, 0.55), y - 0.34],
                  [lerp(x0, x1, 0.55), y + 0.44],
                ],
              ],
              0.02,
              { key: `${c.key}Axis`, stroke: HUE.said },
            ),
            curve(`${c.key}Line`, smooth(at, 8), HUE.hot, 0.06),
            word(
              `${c.key}N`,
              `${c.n}`,
              [-3.8, y - 0.12],
              0.36,
              "left",
              HUE.hot,
            ),
            word(
              `${c.key}Name`,
              `of 100 had ${c.name}`,
              [-3.2, y - 0.1],
              0.26,
              "left",
            ),
          ];
        }),
        ...small(
          "whence",
          [
            "How often they came, from 11 years before the last period (the",
            "upright line) to years after. The shapes are simplified (Tepper 2016).",
          ],
          [-7.45, -1.65],
        ),
      ],
      step < 0.5 ? 0 : 1,
    ),
    ...part(
      "lasting",
      [
        word(
          "name",
          "How long frequent ones went on",
          [3.0, 2.6],
          0.29,
          "left",
        ),
        ...barRows(
          LASTING.map((l) => ({
            ...l,
            hue: HUE.hot,
            said: `${l.n} years`,
          })),
          [3.0, 1.75],
          0.3,
          1.0,
        ),
        ...small(
          "whom",
          [
            "Half of 1,449 US women with frequent",
            "hot flashes had them for longer than",
            "this (Avis 2015).",
          ],
          [3.0, -0.95],
        ),
      ],
      step < 0.5 ? 0 : 1,
    ),
    ...small(
      "note",
      [
        "Other illnesses can bring the same signs, so what doesn't fit, or doesn't ease, is worth asking about again.",
      ],
      [-7.45, -2.7],
    ),
    ...titles("What it can feel like", FEEL_SAID[saidAt(step)]!),
    seeSoon(),
  ];
}

// ----- "flash" ------------------------------------------------------------------------------------------------

/** The minutes "flash" rests at. */
export const MINUTES = [1.5, 3.6, 7, 14] as const;
export const minuteAt = (step: number): number => {
  const i = Math.min(MINUTES.length - 2, Math.floor(step));
  return lerp(MINUTES[i]!, MINUTES[i + 1]!, ramp(step - i, 0.05, 0.95));
};
const SET = 37;
/** The small rise that both have: a tenth or two of a degree, over some minutes. */
const risen = (m: number): number => 0.15 * BEAT((m - 13) / 11);
/** How near to nothing the narrow zone is drawn. */
const SLIT = 0.05;
export interface Warmth {
  /** The body's temperature inside. */
  readonly core: number;
  /** How much heat is being let out, 0 to 1, and how cold it feels after. */
  readonly flushed: number;
  readonly chilled: number;
}
/**
 * What the body does, minute by minute, with this much room between
 * sweating and shivering: inside it, nothing. Past the top, heat is let
 * out until the body is below the bottom, and then kept in.
 */
export function courseOf(zone: number): readonly Warmth[] {
  const out: Warmth[] = [];
  const dt = 0.1;
  let off = 0;
  let flushed = 0;
  let chilled = 0;
  let letting = false;
  let keeping = false;
  for (let i = 0; i <= 300; i++) {
    const core = SET + risen(i * dt) + off;
    if (core > SET + zone / 2 && !keeping) {
      letting = true;
    }
    if (letting && core < SET - zone / 2 - 0.1) {
      letting = false;
      keeping = true;
    }
    if (keeping && core > SET - zone / 2 && risen(i * dt) < 0.02) {
      keeping = false;
    }
    flushed = clamp(flushed + (letting ? 0.9 : -0.5) * dt);
    chilled = clamp(chilled + (keeping ? 0.5 : -0.3) * dt);
    off += (letting ? -0.07 * flushed : keeping ? 0.03 : 0) * dt;
    out.push({ core, flushed, chilled });
  }
  return out;
}
const USUALLY = courseOf(ZONE.usual);
const NARROWLY = courseOf(SLIT);
export const warmthAt = (line: readonly Warmth[], m: number): Warmth =>
  line[Math.round(clamp(m, 0, 30) * 10)]!;
const FLASH_SAID = [
  "The brain keeps the body's heat inside a narrow band. Below it we shiver, and above it we sweat.",
  "Through the day the body warms and cools a little. With room in the band, nothing comes of it.",
  "With no room, the same small rise sets off everything that lets out heat: a hot flash.",
  "Then the body has lost too much heat, and there may be a chill. It can last from half a minute to five.",
] as const;
const PANEL = [
  {
    key: "withRoom",
    name: "8 women without hot flashes",
    y: 1.55,
    zone: ZONE.usual,
  },
  { key: "withNone", name: "12 women who have them", y: -0.45, zone: SLIT },
] as const;
const PER_DEGREE = 2.3;
const person = (w: Warmth): Element[] => {
  const at = ([x, y]: Vec): Vec => [-5.3 + x * 0.86, 0.42 + y * 0.86];
  const all = (l: readonly Vec[]): Vec[] => l.map(at);
  const red = mix(HUE.skin, HUE.flushed, 0.75 * w.flushed);
  const head = Array.from({ length: 40 }, (_, i): Vec => {
    const a = (i / 40) * TAU;
    return [0.72 * libm.cos(a), 1.25 + 0.92 * libm.sin(a)];
  });
  const chest = smooth(
    [
      [-0.3, 0.55],
      [-0.34, 0.05],
      [-0.95, -0.28],
      [-1.55, -0.55],
      [-1.8, -1.2],
      [-1.85, -2.05],
      [1.85, -2.05],
      [1.8, -1.2],
      [1.55, -0.55],
      [0.95, -0.28],
      [0.34, 0.05],
      [0.3, 0.55],
    ],
    5,
  );
  const wide = lerp(0.028, 0.085, w.flushed);
  return [
    facets([all(chest)], red, { key: "chest" }),
    facets([all(head)], red, { key: "body" }),
    facets(
      [
        all([
          [-1.95, -2.14],
          [-1.93, -1.45],
          [-1.28, -1.2],
          [-1.12, -0.52],
          [-0.82, -0.42],
          [-0.66, -1.15],
          [0, -1.35],
          [0.66, -1.15],
          [0.82, -0.42],
          [1.12, -0.52],
          [1.28, -1.2],
          [1.93, -1.45],
          [1.95, -2.14],
        ]),
      ],
      HUE.cloth,
      { key: "shirt" },
    ),
    strokes(
      (
        [
          [
            [-0.16, 0.5],
            [-0.2, 0],
            [-0.5, -0.5],
            [-0.95, -0.72],
          ],
          [
            [0.16, 0.5],
            [0.2, 0],
            [0.5, -0.5],
            [0.95, -0.72],
          ],
          [
            [-0.2, 0.75],
            [-0.45, 1.05],
            [-0.42, 1.5],
          ],
          [
            [0.2, 0.75],
            [0.45, 1.05],
            [0.42, 1.5],
          ],
        ] as const
      ).map((l) => all(l)),
      HUE.vessel,
      wide,
      { key: "vessels" },
    ),
    ...(w.flushed > 0.25
      ? [
          dots(
            (
              [
                [-0.4, 1.86],
                [0.05, 1.98],
                [0.45, 1.8],
                [-0.62, 1.2],
                [0.63, 1.1],
                [-0.1, -0.35],
                [0.2, -0.75],
              ] as const
            ).map(([x, y]) => [...at([x, y]), 0.06] as const),
            HUE.sweat,
            { key: "sweat", opacity: ramp(w.flushed, 0.25, 0.8) },
          ),
        ]
      : []),
  ];
};
function flash({ step }: MenopauseBuild): Element[] {
  const m = minuteAt(step);
  const w = warmthAt(NARROWLY, m);
  const [x0, x1] = [-3.0, 0.95];
  const xOf = (at: number): number => lerp(x0, x1, at / 30);
  const feels =
    w.flushed > 0.3
      ? ["Vessels in the skin open wide,", "and sweat comes: a rush of heat"]
      : w.chilled > 0.3
        ? ["Vessels close again:", "a chill may follow"]
        : ["At rest", ""];
  return [
    group({ key: "person" }, [
      ...person(w),
      ...small(
        "feels",
        feels.filter((s) => s !== ""),
        [-5.3, -1.78],
        "center",
        w.flushed > 0.3 ? HUE.hot : w.chilled > 0.3 ? HUE.cold : HUE.said,
        0.27,
      ),
    ]),
    ...PANEL.map((p, i) => {
      const line = i === 0 ? USUALLY : NARROWLY;
      const yOf = (c: number): number => p.y + (c - SET) * PER_DEGREE;
      const [top, low] = [SET + p.zone / 2, SET - p.zone / 2];
      const n = Math.max(1, Math.round(m * 10));
      return group({ key: p.key }, [
        bar("hotSide", [x0, yOf(top), x1, p.y + 0.72], HUE.hot, {
          opacity: 0.16,
          ...BEHIND,
        }),
        bar("zone", [x0, yOf(low), x1, yOf(top)], HUE.comfort, {
          opacity: i === 0 ? 0.28 : 0.6,
          ...BEHIND,
        }),
        bar("coldSide", [x0, p.y - 0.72, x1, yOf(low)], HUE.cold, {
          opacity: 0.16,
          ...BEHIND,
        }),
        curve(
          "trace",
          line.slice(0, n + 1).map((q, j): Vec => [xOf(j / 10), yOf(q.core)]),
          HUE.core,
          0.055,
        ),
        dots([[xOf(m), yOf(warmthAt(line, m).core), 0.085]], HUE.core, {
          key: "body",
        }),
        word("name", p.name, [x0, p.y + 0.82], 0.27, "left"),
        word("sweats", "sweats", [x1 + 0.12, p.y + 0.5], 0.25, "left", HUE.hot),
        word(
          "room",
          i === 0 ? "room of 0.4°C (0.7°F)" : "almost no room",
          [x1 + 0.12, p.y - 0.08],
          0.25,
          "left",
          HUE.comfort,
        ),
        word(
          "shivers",
          "shivers",
          [x1 + 0.12, p.y - 0.65],
          0.25,
          "left",
          HUE.cold,
        ),
      ]);
    }),
    word("minutes", "half an hour", [(x0 + x1) / 2, -1.45], 0.25, "center"),
    group({ key: "unknown" }, [
      word("name", "What isn't known", [3.95, 2.6], 0.3, "left", HUE.span),
      ...small(
        "says",
        [
          "Why the band narrows. It goes",
          "with estrogen's swings and fall.",
          "",
          "Nerve cells by the brain's",
          "thermostat change after",
          "menopause, and may set it off.",
          "Most of that is from rats",
          "(Rance 2013). Medicines that",
          "block their signal bring fewer",
          "flashes, which fits (Johnson",
          "2023).",
        ],
        [3.95, 2.18],
      ).filter((e) => e.kind !== "text" || e.text !== ""),
    ]),
    ...small(
      "note",
      [
        "The room was measured in 20 women after menopause, which is few. With hot flashes it came to zero (Freedman 1999). The",
        "small rise, and the minutes drawn, are an example.",
      ],
      [-7.45, -2.6],
    ),
    ...titles("What a hot flash is", FLASH_SAID[saidAt(step)]!),
    seeSoon(),
  ];
}

// ----- "later" -----------------------------------------------------------------------------------------------

/** What a spine loses in a year, in hundredths of a gram per square centimeter (Finkelstein 2008). */
export const SPINE = [
  { key: "atFirst", name: "while periods still come", n: 0 },
  { key: "nearing", name: "once some are skipped", n: 1.8 },
  { key: "afterward", name: "in the first years after", n: 2.2 },
] as const;
const LATER = [
  {
    key: "bones",
    name: "Bones",
    says: [
      "Estrogen helps to keep bone. As it",
      "falls, bone is lost faster: up to a",
      "tenth in the first 5 years (Better",
      "Health Channel). It can't be felt,",
      "and it can be measured.",
    ],
  },
  {
    key: "heartRisk",
    name: "Heart and vessels",
    says: [
      "LDL cholesterol jumps around the",
      "last period. Most other risks rise",
      "just with age (Matthews 2009). How",
      "much of the added risk is from",
      "menopause itself isn't settled.",
    ],
  },
  {
    key: "bladder",
    name: "Bladder and vagina",
    says: [
      "The lining gets thinner and drier,",
      "so sex can hurt, and infections of",
      "the bladder come more often. It can",
      "get worse untreated, and it can be",
      "treated. What it adds to leaking",
      "isn't clear.",
    ],
  },
] as const;
const LATER_SAID = [
  "Bone is lost fastest in the years around the last period. The osteoporosis drawing goes on from here.",
  "Heart disease becomes more common after menopause. Part of that is age, and part may be the change.",
  "These tend to stay, where hot flashes mostly ease. They can be treated, so they are worth bringing up.",
] as const;
const thinLine = (key: string, at: readonly Vec[], hue: string): Element =>
  curve(key, smooth(at, 10), hue, 0.06);
function later({ step }: MenopauseBuild): Element[] {
  const plain = (i: number): number => lerp(0.28, 1, comes(step, i));
  return [
    ...LATER.map((c, i) => {
      const [x0, x1] = [-7.45 + i * 5.02, -2.59 + i * 5.02];
      const on = clamp(1 - Math.abs(step - i));
      const [a, b] = [x0 + 0.3, x1 - 0.3];
      const pictures: readonly (readonly Element[])[] = [
        [
          word(
            "spineName",
            "lost from the spine in a year",
            [a, 1.72],
            0.25,
            "left",
            INK,
          ),
          ...SPINE.flatMap((s, j) => {
            const y = 1.28 - j * 0.42;
            return [
              word(`${s.key}Name`, s.name, [a, y - 0.09], 0.24, "left", INK),
              bar(
                s.key,
                [
                  a + 2.95,
                  y - 0.13,
                  a + 2.95 + Math.max(0.02, s.n * 0.36),
                  y + 0.15,
                ],
                HUE.boneEdge,
              ),
              word(
                `${s.key}N`,
                s.n === 0 ? "little" : s.n.toFixed(1),
                [a + 3.05 + s.n * 0.36, y - 0.09],
                0.25,
                "left",
                INK,
              ),
            ];
          }),
        ],
        [
          lines(
            [
              [
                [a, 1.78],
                [a, 0.42],
                [b, 0.42],
              ],
              [
                [(a + b) / 2, 0.42],
                [(a + b) / 2, 1.78],
              ],
            ],
            0.02,
            { key: "axis", stroke: HUE.unsure },
          ),
          thinLine(
            "ldl",
            [
              [a, 0.72],
              [(a + b) / 2 - 0.55, 0.8],
              [(a + b) / 2 + 0.5, 1.42],
              [b, 1.52],
            ],
            HUE.more,
          ),
          thinLine(
            "others",
            [
              [a, 0.55],
              [(a + b) / 2, 0.75],
              [b, 0.95],
            ],
            HUE.alone,
          ),
          word("ldlName", "LDL", [b - 0.05, 1.18], 0.25, "right", HUE.more),
          word(
            "othersName",
            "others",
            [b - 0.05, 0.6],
            0.25,
            "right",
            HUE.alone,
          ),
        ],
        [
          ...([0, 1] as const).flatMap((j) => {
            const left = lerp(a, (a + b) / 2 + 0.15, j);
            const thick = j === 0 ? 0.62 : 0.2;
            return [
              bar(
                `under${j}`,
                [left, 0.5, left + 1.75, 0.78],
                "#c98a86",
                BEHIND,
              ),
              bar(
                `lining${j}`,
                [left, 0.78, left + 1.75, 0.78 + thick],
                "#eeb4ac",
                BEHIND,
              ),
              ...Array.from({ length: j === 0 ? 3 : 1 }, (_, row) =>
                dots(
                  Array.from(
                    { length: 6 },
                    (_x, q) =>
                      [
                        left + 0.17 + q * 0.28 + (row % 2) * 0.06,
                        0.88 + row * 0.2,
                        0.06,
                      ] as const,
                  ),
                  "#a85f5a",
                  { key: `cells${j}${row}` },
                ),
              ),
              word(
                `name${j}`,
                j === 0 ? "before" : "after",
                [left, 1.58],
                0.25,
                "left",
                INK,
              ),
            ];
          }),
        ],
      ];
      return group({ key: c.key }, [
        ...paper(
          [x0, -2.05, x1, 2.88],
          mix(HUE.cardRim, HUE.span, on),
          lerp(0.03, 0.06, on),
        ),
        word("name", c.name, [x0 + 0.3, 2.3], 0.31, "left", INK),
        group({ key: "picture", opacity: plain(i) }, pictures[i]!),
        ...small("says", c.says, [x0 + 0.3, -0.12], "left", INK, 0.25),
      ]);
    }),
    ...small(
      "note",
      [
        "Spine: hundredths of a gram per square centimeter, in 1,902 US women (Finkelstein 2008). The other two pictures show only",
        "the shape of the change. Bladder and vagina: Merck Manual and the US Office on Women's Health.",
      ],
      [-7.45, -2.48],
    ),
    ...titles("What changes for later health", LATER_SAID[saidAt(step)]!),
    seeSoon(),
  ];
}

// ----- "hormones" --------------------------------------------------------------------------------------------

const HORMONES_SAID = [
  "Hormone therapy gives back estrogen, and it is what eases hot flashes most.",
  "In 2002 a large US trial stopped early. Of 10,000 women in a year on its pill, how many more or fewer had each",
  "The first reports gave one answer for all. These are the same trials, by time since menopause and by age.",
  "What was learned afterward, over about 20 years",
] as const;
const PER_WOMAN = 0.085;
function hormones({ step }: MenopauseBuild): Element[] {
  const headed = (x: number, y: number): Element[] => [
    word("fewer", "fewer", [x - 0.2, y], 0.27, "right", HUE.fewer),
    word("more", "more", [x + 0.2, y], 0.27, "left", HUE.more),
  ];
  const axis = (key: string, x: number, y0: number, y1: number): Element =>
    lines(
      [
        [
          [x, y0],
          [x, y1],
        ],
      ],
      0.025,
      { key, stroke: HUE.said },
    );
  return [
    ...part(
      "relief",
      [
        word(
          "name",
          "Of 100 hot flashes, how many were left",
          [-7.45, 2.55],
          0.29,
          "left",
        ),
        ...barRows(
          RELIEF.map((r, i) => ({
            ...r,
            hue: [HUE.unsure, HUE.unsure, HUE.fewer][i]!,
            said: `${r.n}`,
          })),
          [-7.45, 1.75],
          0.055,
          1.0,
          100,
        ),
        ...small(
          "whom",
          [
            "24 trials of pills, 3,329 women, 3 months to 3 years",
            "(MacLennan 2004). The last bar is worked out from two of its",
            "numbers. A placebo eases many too, and some of that is time.",
          ],
          [-7.45, -0.95],
        ),
        word(
          "alsoName",
          "What else it does",
          [0.7, 2.55],
          0.3,
          "left",
          HUE.fewer,
        ),
        ...small(
          "also",
          [
            "It eases night sweats, dryness and the broken sleep",
            "that come with them, and slows the loss of bone.",
          ],
          [0.7, 2.12],
          "left",
          HUE.said,
          0.26,
        ),
        word("kindsName", "Its kinds", [0.7, 1.1], 0.3, "left", HUE.span),
        ...small(
          "kinds",
          [
            "Combined: estrogen with a progestogen, which protects",
            "the womb's lining from cancer. Estrogen alone is for",
            "those whose womb was removed.",
            "As a pill, or through the skin: a patch, gel or spray.",
            "Through the skin it doesn't raise the risk of clots (NHS).",
            "A little in the vagina, for dryness and the bladder.",
            "Very little of that reaches the rest of the body.",
          ],
          [0.7, 0.67],
          "left",
          HUE.said,
          0.26,
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "firstTrial",
      [
        ...headed(-2.6, 2.6),
        axis("axis", -2.6, -0.75, 2.45),
        ...swayRows(TRIAL, -2.6, 2.1, PER_WOMAN * 2, 0.54),
        word("whoName", "Who they were", [0.9, 2.6], 0.3, "left", HUE.span),
        ...small(
          "who",
          [
            "16,608 healthy US women, 50 to 79 years old. Their",
            "average age was 63, and two in three were past 60.",
            "Most had been through menopause 10 years or more",
            "before, and 6 in 10 had no hot flashes.",
            "",
            "They took one kind of combined pill. The trial asked",
            "whether it prevents disease, and overall the harm was",
            "greater than the gain.",
            "",
            "As many died with it as without. Each bar is a small",
            "number: 8 is 8 women in 10,000, in a year.",
          ],
          [0.9, 2.18],
          "left",
          HUE.said,
          0.26,
        ).filter((e) => e.kind !== "text" || e.text !== ""),
        ...small(
          "whence",
          ["Averages over 5.2 years (Rossouw 2002; Manson 2013)."],
          [-7.45, -1.2],
        ),
      ],
      turn(step, 1),
    ),
    ...part(
      "byAge",
      [
        word(
          "name",
          "Heart attack or death from it, by years since menopause",
          [-7.45, 2.6],
          0.28,
          "left",
        ),
        axis("axis", -3.9, 0.85, 2.4),
        ...swayRows(BY_YEARS, -3.9, 2.1, PER_WOMAN * 1.35, 0.5),
        word(
          "allName",
          "All the serious events counted, by age and by kind",
          [-7.45, 0.35],
          0.28,
          "left",
        ),
        axis("allAxis", -3.9, -1.95, 0.15),
        ...swayRows(
          [
            ...BY_AGE.map((a) => ({
              key: `${a.key}Both`,
              name: `${a.name}, combined`,
              n: a.both,
            })),
            ...BY_AGE.flatMap((a) =>
              a.alone === undefined
                ? []
                : [
                    {
                      key: `${a.key}Alone`,
                      name: `${a.name}, estrogen alone`,
                      n: a.alone,
                    },
                  ],
            ),
          ],
          -3.9,
          -0.1,
          PER_WOMAN * 1.0,
          0.42,
        ),
        word(
          "meansName",
          "What that means",
          [1.25, 2.6],
          0.3,
          "left",
          HUE.span,
        ),
        ...small(
          "means",
          [
            "Begun near menopause, the harm is smaller, and",
            "for the heart there may be none. Begun 20 years",
            "later, it is larger. Some of that could be chance.",
            "The risk of stroke rose at every age, from a low",
            "one in the younger (Rossouw 2007, Manson 2013).",
            "",
            "The Merck Manual and the NHS now say that under",
            "60, or within 10 years of menopause, the gain most",
            "likely outweighs the harm in healthy women whose",
            "signs trouble them. Not for everyone: after breast",
            "cancer it is usually advised against (NHS).",
            "",
            "Whether to take it is up to each person, with",
            "someone who knows their health.",
          ],
          [1.25, 2.2],
          "left",
          HUE.said,
          0.25,
        ).filter((e) => e.kind !== "text" || e.text !== ""),
      ],
      turn(step, 2),
    ),
    ...part(
      "sinceThen",
      [
        word(
          "name",
          "Breast cancer: of 10,000 women, how many in a year",
          [-7.45, 2.6],
          0.28,
          "left",
        ),
        ...BREAST.flatMap((r, i) => {
          const y = 1.75 - i * 1.32;
          return [
            word(`${r.key}Name`, r.name, [-7.45, y + 0.38], 0.26, "left"),
            ...(
              [
                ["Took", "took it", r.took, i === 0 ? HUE.more : HUE.fewer],
                ["Placebo", "placebo", r.placebo, HUE.unsure],
              ] as const
            ).flatMap(([k, s, n, hue], j) => {
              const at = y - j * 0.42;
              return [
                word(`${r.key}${k}Name`, s, [-5.95, at - 0.09], 0.25, "right"),
                bar(
                  `${r.key}${k}`,
                  [-5.8, at - 0.16, -5.8 + n * PER_WOMAN, at + 0.16],
                  hue,
                ),
                word(
                  `${r.key}${k}N`,
                  `${n}`,
                  [-5.68 + n * PER_WOMAN, at - 0.09],
                  0.27,
                  "left",
                  hue,
                ),
              ];
            }),
          ];
        }),
        ...small(
          "whom",
          [
            "The same trials' 27,347 women, for about 20 years (Chlebowski 2020). Studies that",
            "only watch women find a small rise with estrogen alone too. By those, 5 years of",
            "therapy from age 50 means 1 more breast cancer by age 70 in every 50 women who",
            "take it combined, daily, and in every 200 with estrogen alone (Collaborative Group",
            "2019). Which is right for estrogen alone isn't settled.",
          ],
          [-7.45, -0.72],
        ),
        word("livesName", "Length of life", [2.6, 2.6], 0.3, "left", HUE.span),
        ...small(
          "lives",
          [
            "After 18 years as many had died with the",
            "hormones as without: 27.1 of 100, and",
            "27.6 (Manson 2017).",
          ],
          [2.6, 2.18],
          "left",
          HUE.said,
          0.26,
        ),
        word("formsName", "Other forms", [2.6, 0.85], 0.3, "left", HUE.span),
        ...small(
          "forms",
          [
            "Most of this comes from one kind of pill,",
            "so it may not hold for the others. Through",
            "the skin, for one, clots don't rise (NHS).",
          ],
          [2.6, 0.43],
          "left",
          HUE.said,
          0.26,
        ),
      ],
      turn(step, 3),
    ),
    ...small(
      "note",
      [
        "These are averages for groups of women, and not anyone's own odds. Names and amounts of medicines are for a prescriber.",
      ],
      [-7.45, -2.75],
    ),
    ...titles("What hormone therapy does", HORMONES_SAID[saidAt(step)]!),
    seeSoon(),
  ];
}

// ----- "others" ------------------------------------------------------------------------------------------------

const OTHERS_SAID = [
  "For people who can't or don't want to take hormones. None of these eases hot flashes as much as they do.",
  "Some of what is sold or advised for it was tested, and didn't help enough to be recommended.",
] as const;
const HELPED = [
  "Talking therapy made for it (cognitive behavioral)",
  "Clinical hypnosis",
  "Some antidepressants",
  "Blockers of the signal at the brain's thermostat",
  "A medicine for seizures, and one for the bladder",
  "Losing weight, if there is some to lose (less certain)",
] as const;
const NOT_HELPED = [
  "Herbs and supplements, black cohosh among them",
  "Soy, in food or as an extract (trials are mixed)",
  "Cooling, and keeping away from triggers",
  "Exercise, yoga, mindfulness and relaxation",
  "Slow breathing, and acupuncture",
  "Cannabis products",
] as const;
function others({ step }: MenopauseBuild): Element[] {
  const on = clamp(step);
  const sheet = (
    key: string,
    name: string,
    hue: string,
    says: readonly string[],
    x0: number,
    lit: number,
  ): Element =>
    group({ key }, [
      ...paper(
        [x0, -0.35, x0 + 7.3, 2.88],
        mix(HUE.cardRim, hue, lit),
        lerp(0.03, 0.07, lit),
      ),
      bar("stripe", [x0, 2.75, x0 + 7.3, 2.88], hue, BEHIND),
      word("name", name, [x0 + 0.25, 2.27], 0.31, "left", INK),
      ...says.map((s, i) =>
        word(`says${i}`, s, [x0 + 0.25, 1.75 - i * 0.37], 0.26, "left", INK),
      ),
    ]);
  return [
    sheet(
      "helped",
      "Shown to ease hot flashes",
      HUE.fewer,
      HELPED,
      -7.45,
      1 - on,
    ),
    sheet(
      "notHelped",
      "Not shown to, or not enough",
      HUE.unsure,
      NOT_HELPED,
      0.15,
      on,
    ),
    group({ key: "howMuch" }, [
      word("name", "How much", [-7.45, -0.85], 0.28, "left", HUE.fewer),
      ...small(
        "says",
        [
          "Talking therapy: 2 points less bothered, of 10, than with",
          "none at 6 weeks, and 1 at 26, in 140 women (Ayers 2012).",
          "Blockers: about 2 fewer a day than a placebo (Johnson 2023).",
        ],
        [-7.45, -1.23],
      ),
    ]),
    group({ key: "forTheRest" }, [
      word(
        "name",
        "For the other signs",
        [0.15, -0.85],
        0.28,
        "left",
        HUE.span,
      ),
      ...small(
        "says",
        [
          "Dryness: lubricants and moisturizers, or a little estrogen in",
          "the vagina. Low mood: talking therapy, or medicine.",
          "Exercise still helps bones, sleep and the rest of health.",
        ],
        [0.15, -1.23],
      ),
    ]),
    ...small(
      "note",
      [
        "Both lists are from The Menopause Society's review (2023); on soy, also Franco 2016. A supplement can do harm, and can",
        "change how a medicine works, so whoever prescribes should know of it.",
      ],
      [-7.45, -2.48],
    ),
    ...titles("What else helps, and what doesn't", OTHERS_SAID[saidAt(step)]!),
    seeSoon(),
  ];
}

// ----- "help" ----------------------------------------------------------------------------------------------------

const TIERS = [
  {
    key: "cantWait",
    name: "1  Emergency help, now",
    hue: HUE.now,
    says: [
      "A racing or pounding heart that doesn't stop, or with chest pain, trouble breathing or faintness",
      "Thoughts of ending your life. In the US, call or text 988",
    ],
  },
  {
    key: "soon",
    name: "2  A doctor soon",
    hue: HUE.soon,
    says: [
      "The same day: bleeding that soaks a pad or tampon every hour for 2 to 3 hours, or makes you weak",
      "Within days: any bleeding after 12 months without a period, even once, a little, or only pink or brown",
    ],
  },
  {
    key: "doctor",
    name: "3  A doctor or nurse",
    hue: HUE.see,
    says: [
      "Signs that trouble you, or wanting to know what can be done. That is reason enough",
      "Periods that are heavier than before, or bleeding between them or after sex",
      "Signs of menopause before 45",
    ],
  },
] as const;
const TIER_Y = [
  [1.42, 2.88],
  [-0.16, 1.3],
  [-2.08, -0.28],
] as const;
function help({ step }: MenopauseBuild): Element[] {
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
        word("name", t.name, [-6.95, y1 - 0.42], 0.32, "left", t.hue),
        ...t.says.map((s, j) =>
          word(`says${j}`, s, [-6.55, y1 - 0.83 - j * 0.38], 0.27, "left", INK),
        ),
      ]);
    }),
    ...small(
      "note",
      [
        `Of 100 women who bled after menopause, ${CANCER_AFTER_BLEEDING} had cancer of the womb's lining and ${100 - CANCER_AFTER_BLEEDING} did not (Clarke 2018).`,
        "Found early, it may be easier to treat. The levels join the lists of the NHS, MedlinePlus and the US Office on Women's Health.",
      ],
      [-7.45, -2.48],
    ),
    ...titles(
      "When to get help",
      "The most urgent first. No one should have to put up with this unheard.",
    ),
    seeSoon(),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<MenopauseView, (b: MenopauseBuild) => readonly Element[]>
> = { change, when, feel, flash, later, hormones, others, help };
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<MenopauseView, readonly string[]>> = {
  change: ["ovary"],
  when: ["ages", ...EARLIER.map((c) => c.key)],
  feel: [...FEELS.map((c) => c.key), "lasting"],
  flash: ["person"],
  later: LATER.map((c) => c.key),
  hormones: ["relief", "firstTrial", "byAge", "sinceThen"],
  others: ["helped", "notHelped"],
  help: TIERS.map((t) => t.key),
};
const INKED = [
  "body",
  "paper",
  ...AGES.map((a) => a.key),
  ...LASTING.map((a) => a.key),
  ...SPINE.map((a) => a.key),
  ...RELIEF.map((a) => a.key),
  ...TRIAL.map((a) => a.key),
  ...BY_YEARS.map((a) => a.key),
  ...BY_AGE.flatMap((a) => [`${a.key}Both`, `${a.key}Alone`]),
  ...BREAST.flatMap((a) => [`${a.key}Took`, `${a.key}Placebo`]),
];
export const drawMenopause = (b: MenopauseBuild): Element[] => [
  group(
    { key: "menopauseDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const MENOPAUSE_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.65, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function menopauseAnchors(b: MenopauseBuild): Record<string, Vec> {
  const t = b.shows === "change" ? yearsAt(b.step) : 0;
  const all: Readonly<Record<MenopauseView, Record<string, Vec>>> = {
    change: {
      ovary: [OV.at[0], OV.at[1] + 0.92],
      follicles: SEEDS[0]!,
      ripening: onOvary([OVARY[0] + 0.12, OVARY[1] + 0.02]),
      longLine: [xYear(-2.2), LONG.y1],
      estrogenLine: [xYear(t), yShare(averageAt(t) / 100)],
      callLine: [xYear(t), yShare(fshAt(t) * 1.12)],
      twelveMonths: [NEAR.x1, NEAR.y1],
      periods: [NEAR.x0 + 0.1, NEAR.y0 - 0.15],
    },
    when: {
      ages: [COL.x0, 1.2],
      ...Object.fromEntries(
        EARLIER.map((c, i): [string, Vec] => [c.key, [0.8, 2.6 - i * 1.42]]),
      ),
    },
    feel: {
      ...Object.fromEntries(
        FEELS.map((c, i): [string, Vec] => [c.key, [-5.02 + i * 5.02, 2.8]]),
      ),
      courses: [-7.4, 2.05],
      lasting: [3.1, 1.75],
    },
    flash: {
      person: [-5.3, 1.4],
      ...Object.fromEntries(
        PANEL.map((p): [string, Vec] => [p.key, [-3.0, p.y]]),
      ),
      unknown: [3.95, 2.65],
    },
    later: Object.fromEntries(
      LATER.map((c, i): [string, Vec] => [c.key, [-5.02 + i * 5.02, 2.8]]),
    ),
    hormones: {
      relief: [-7.35, 1.75],
      firstTrial: [-2.5, 2.1],
      byAge: [-3.8, 1.6],
      sinceThen: [-5.7, 1.75],
    },
    others: {
      helped: [-3.8, 2.8],
      notHelped: [3.8, 2.8],
      howMuch: [-7.4, -0.75],
      forTheRest: [0.2, -0.75],
    },
    help: Object.fromEntries(
      TIERS.map((x, i): [string, Vec] => [x.key, [-7.3, TIER_Y[i]![1] - 0.4]]),
    ),
  };
  const here = drawnKeys(drawMenopause({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([key]) => here.has(key)),
  );
}

const IN = (view: MenopauseView): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  ovary: `${IN("change")}, the default`,
  follicles: `${IN("change")}, the default`,
  ripening: `${IN("change")} at step 0`,
  longLine: `${IN("change")}, the default`,
  estrogenLine: `${IN("change")}, the default`,
  callLine: `${IN("change")}, the default`,
  twelveMonths: `${IN("change")}, the default`,
  periods: `${IN("change")} at step 0`,
  ages: IN("when"),
  byItself: IN("when"),
  ovariesOut: IN("when"),
  treated: IN("when"),
  shown: `${IN("feel")} at step 0`,
  linked: `${IN("feel")} at step 0`,
  tangled: `${IN("feel")} at step 0`,
  courses: `${IN("feel")} at step 1`,
  lasting: `${IN("feel")} at step 1`,
  person: IN("flash"),
  withRoom: IN("flash"),
  withNone: IN("flash"),
  unknown: IN("flash"),
  bones: IN("later"),
  heartRisk: IN("later"),
  bladder: IN("later"),
  relief: `${IN("hormones")} at step 0`,
  firstTrial: `${IN("hormones")} at step 1`,
  byAge: `${IN("hormones")} at step 2`,
  sinceThen: `${IN("hormones")} at step 3`,
  helped: IN("others"),
  notHelped: IN("others"),
  howMuch: IN("others"),
  forTheRest: IN("others"),
  cantWait: IN("help"),
  soon: IN("help"),
  doctor: IN("help"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "change" the follicles running low, the cycles and the hormones, by the years; "when" the ages it comes at, and early; "feel" what comes with it and how much people differ; "flash" a hot flash; "later" bones, heart and bladder; "hormones" what hormone therapy did in trials, by age; "others" what else helps and what doesn't; "help" when to get help, the most urgent first. */
  shows: z.enum(MENOPAUSE_VIEWS).default("change"),
  /** "change": 0 regular cycles, 1 irregular, 2 skipped, 3 a year without a period: menopause, 4 after. "when": 0 the ages, 1 early. "feel": 0 the signs, 1 the courses of hot flashes. "flash": 0 before, 1 a small rise, 2 the flash, 3 a chill. "later": 0 bones, 1 heart, 2 bladder and vagina. "hormones": 0 the relief, 1 the trial of 2002, 2 by age, 3 since then. "others": 0 what helps, 1 what wasn't shown to. "help": 0 an emergency, 1 soon, 2 a doctor. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): MenopauseBuild {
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

export const Menopause = component({
  describe:
    "What menopause is: follicles running low, cycles and estrogen over the years, when it comes, hot flashes, later health, what hormone therapy and the rest did in trials, and when to get help.",
  props,
  presets: "asset",
  render: (p: Props) => drawMenopause(buildOf(p)),
  anchors: (p: Props) => menopauseAnchors(buildOf(p)),
  bounds: () => MENOPAUSE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawMenopause(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
