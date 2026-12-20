/**
 * Sleep: a night's sleep as a hypnogram, the stages it passes through
 * hour by hour, and under it what the brain's electrical activity, its
 * EEG, looks like in each stage (notebooks/anatomy.md, "sleep through a
 * night"). "hour" follows the night: the hypnogram drawn up to it, and
 * the stage it is in picked out among the traces.
 *
 * The night is one example, judged, laid to what is measured: the share
 * of sleep in each stage, the length of a cycle, deep sleep in the first
 * half and REM lengthening toward morning. The traces are composed from
 * the measured frequency and size of each stage's waves, not recorded,
 * and are drawn as an EEG is, negative up.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets } from "./cell-geom.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- The night --------------------------------------------------------------------

/** The stages, as a sleep laboratory scores them (W, R, N1, N2, N3). */
export const STAGES = ["awake", "rem", "n1", "n2", "n3"] as const;
export type Stage = (typeof STAGES)[number];

/** How long the night drawn is, from lights out (hours). */
export const HOURS = 8;

/**
 * One night, from lights out, as [stage, minutes]: judged, as one
 * healthy young adult's might be, and laid to what is measured. Asleep
 * within 20 minutes; five cycles of 70 to 120 minutes, each ending in
 * REM; the first REM about 70 minutes after falling asleep and about 15
 * long, the last about 30; deep sleep, 70 to 90 minutes of it, in the
 * first two cycles and a little of the third; brief wakings between.
 * Of the sleep, 2 to 5% is N1, 45 to 55% N2, 13 to 23% N3 and 20 to 25%
 * REM (sleep.test.ts holds each of these).
 */
export const NIGHT: readonly (readonly [Stage, number])[] = [
  ["awake", 16],
  // Cycle 1
  ["n1", 5],
  ["n2", 14],
  ["n3", 42],
  ["n2", 9],
  ["rem", 13],
  // Cycle 2
  ["n2", 19],
  ["n3", 32],
  ["n2", 22],
  ["rem", 18],
  ["awake", 3],
  // Cycle 3
  ["n1", 4],
  ["n2", 46],
  ["n3", 10],
  ["n2", 16],
  ["rem", 23],
  // Cycle 4
  ["n1", 3],
  ["n2", 58],
  ["rem", 26],
  ["awake", 3],
  // Cycle 5
  ["n1", 4],
  ["n2", 55],
  ["rem", 30],
  ["awake", 9],
];

/** Each stretch of the night: its stage, and when it starts and ends (minutes). */
export const STRETCHES: readonly {
  readonly stage: Stage;
  readonly from: number;
  readonly to: number;
}[] = NIGHT.reduce<{ stage: Stage; from: number; to: number }[]>(
  (all, [stage, minutes]) => {
    const from = all.at(-1)?.to ?? 0;
    return [...all, { stage, from, to: from + minutes }];
  },
  [],
);

/** The cycles: from falling asleep, or the last REM's end, to the end of each REM (minutes). */
export const CYCLES: readonly (readonly [number, number])[] = STRETCHES.filter(
  (s) => s.stage === "rem",
).map((s, i, rems): readonly [number, number] => [
  i === 0
    ? STRETCHES.find((x) => x.stage !== "awake")!.from
    : STRETCHES.find((x) => x.from >= rems[i - 1]!.to && x.stage !== "awake")!
        .from,
  s.to,
]);

/** The stage at a minute of the night. */
export function stageAt(minute: number): Stage {
  const m = clamp(minute, 0, HOURS * 60 - 1e-6);
  return STRETCHES.find((s) => m >= s.from && m < s.to)!.stage;
}

// ----- The brain's waves ------------------------------------------------------------

/** How long each trace runs (seconds). */
export const SECONDS = 6;

/** A little of everything, fast and small, as every EEG has (µV). */
function hum(t: number, salt: number): number {
  return [17.3, 21.7, 26.1, 31.9, 3.1].reduce(
    (sum, f, k) =>
      sum +
      [2, 1.6, 1.2, 0.9, 2.4][k]! *
        libm.sin(TAU * f * t + TAU * hashed(k + 1, salt)),
    0,
  );
}

const wave = (t: number, hz: number, phase = 0): number =>
  libm.sin(TAU * hz * t + phase);
/** A bump of height 1 at `at`, `wide` seconds across at its waist. */
const bump = (t: number, at: number, wide: number): number => {
  const u = (t - at) / wide;
  return libm.exp(-u * u);
};
/** Rising to 1 and back over a burst. */
const swell = (t: number, from: number, long: number): number => {
  const u = (t - from) / long;
  return u <= 0 || u >= 1 ? 0 : libm.sin(Math.PI * u) * libm.sin(Math.PI * u);
};

/** The K-complex in N2, and its spindle, and REM's sawtooth burst: when each starts (s) and how long it lasts. */
export const K_COMPLEX = 1.2;
export const SPINDLE = [3.4, 1.1] as const;
export const SAWTOOTH = [2.1, 2] as const;

/**
 * Each stage's EEG at a time, in microvolts, negative up as an EEG is
 * drawn. Awake with the eyes shut, alpha, 8 to 12 Hz; N1, theta, 4 to
 * 7 Hz; N2, a K-complex, its negative peak over 100 µV, and a spindle
 * of 11 to 16 Hz for 0.5 to 1.5 s; N3, delta under 2 Hz, over 75 µV
 * from peak to peak; REM, small and mixed, with sawtooth waves of 2 to
 * 6 Hz. How large each is, but N3 and the K-complex, is judged within
 * the 10 to 100 µV of a scalp EEG.
 */
export function eeg(stage: Stage, t: number): number {
  switch (stage) {
    case "awake":
      return (
        18 * (0.78 + 0.22 * wave(t, 0.35)) * wave(t, 10, 0.4) + 1.4 * hum(t, 1)
      );
    case "n1":
      return (
        15 * wave(t, 5.5, 1.1) +
        8 * wave(t, 3.6, 2.3) +
        4 * wave(t, 7, 0.2) +
        1.3 * hum(t, 2)
      );
    case "n2": {
      const k = K_COMPLEX;
      return (
        10 * wave(t, 4.4, 0.7) +
        7 * wave(t, 2.6, 1.9) +
        hum(t, 3) -
        125 * bump(t, k + 0.16, 0.09) +
        62 * bump(t, k + 0.5, 0.17) -
        18 * bump(t, k + 0.9, 0.09) +
        24 * swell(t, ...SPINDLE) * wave(t, 13, 0.3)
      );
    }
    case "n3":
      return (
        58 * wave(t, 0.9, 0.6) +
        30 * wave(t, 1.6, 2.1) +
        12 * wave(t, 0.55, 4) +
        1.2 * hum(t, 4)
      );
    case "rem": {
      const s = (3 * (t - SAWTOOTH[0])) % 1;
      const tooth = s < 0.78 ? s / 0.78 : (1 - s) / 0.22;
      return (
        5 * wave(t, 6.5, 0.9) +
        4 * wave(t, 9.5, 2.6) +
        1.3 * hum(t, 5) +
        64 * (tooth - 0.5) * swell(t, ...SAWTOOTH)
      );
    }
  }
}

// ----- The drawing ------------------------------------------------------------------

const HUES = {
  awake: PALETTE.gold!,
  rem: "#d0679a",
  n1: "#9cc9f2",
  n2: PALETTE.blue!,
  n3: "#3f6fc2",
  axis: RESPONSE.axis,
  plot: "#8a8f98",
} as const;

/** Its parts, by stage: the hypnogram's rows and the traces. */
const STAGE_PART: Record<Stage, string> = {
  awake: "awake",
  rem: "remSleep",
  n1: "n1",
  n2: "n2",
  n3: "deepSleep",
};
const WAVE_PART: Record<Stage, string> = {
  awake: "alphaWaves",
  rem: "remWaves",
  n1: "thetaWaves",
  n2: "n2Waves",
  n3: "deltaWaves",
};
const NAMES: Record<Stage, string> = {
  awake: "awake",
  rem: "REM",
  n1: "N1",
  n2: "N2",
  n3: "N3, deep",
};
const WAVE_NAMES: Record<Stage, string> = {
  awake: "alpha, 8–12 Hz",
  rem: "sawtooth, 2–6 Hz",
  n1: "theta, 4–7 Hz",
  n2: "spindle, K-complex",
  n3: "delta, under 2 Hz",
};

/** Where the chart and the traces are (scene units). */
const LEFT = -3.85;
const RIGHT = 6.05;
const ROW: Record<Stage, number> = {
  awake: 3.0,
  rem: 2.45,
  n1: 1.9,
  n2: 1.35,
  n3: 0.8,
};
const AXIS = 0.45;
const TRACE: Record<Stage, number> = {
  awake: -0.68,
  rem: -1.33,
  n1: -1.98,
  n2: -2.63,
  n3: -3.28,
};
/** The top of the cycles' numbers, and the bottom of the scale bar's. */
const TOP = ROW.awake + 0.8;
const BOTTOM = TRACE.n3 - 1.02;
/** Scene units to a microvolt, and to a second. */
const UV = 0.0036;
const PER_SECOND = (RIGHT - LEFT) / SECONDS;
const BAR = 0.17;

const xOf = (minute: number): number =>
  lerp(LEFT, RIGHT, minute / (HOURS * 60));

/** The two charts' grounds, the night's and the waves'. */
const panelsOf = (opacity: number): Element[] => {
  const panel = (key: string, y0: number, y1: number) =>
    facets(
      [
        [
          [LEFT - 0.05, y0],
          [RIGHT + 0.05, y0],
          [RIGHT + 0.05, y1],
          [LEFT - 0.05, y1],
        ],
      ],
      HUES.plot,
      { key, opacity },
    );
  return part("panels", [
    panel("night", AXIS, ROW.awake + 0.3),
    panel("waves", TRACE.n3 - 0.45, TRACE.awake + 0.35),
  ]);
};

export interface SleepBuild {
  /** The hour of the night, from lights out, or none for the whole night. */
  readonly hour: number | undefined;
  readonly scaleBar: boolean;
  readonly outline?: string | undefined;
}

function drawing(b: SleepBuild): {
  els: Element[];
  anchors: Record<string, Vec>;
} {
  const now = b.hour === undefined ? undefined : b.hour * 60;
  const at = now === undefined ? undefined : stageAt(now);
  const pen = { fill: null, stroke: HUES.axis, width: 0.022 } as const;
  const label = (key: string, s: string, y: number, size = 0.28) =>
    text(s, {
      key,
      at: [LEFT - 0.2, y - 0.08],
      size,
      fill: HUES.axis,
      align: "right",
    });

  // The night, up to the hour solid and after it faint.
  const until = now ?? HOURS * 60;
  const box = (stage: Stage, a: number, c: number): Vec[] => [
    [xOf(a), ROW[stage] - BAR / 2],
    [xOf(c), ROW[stage] - BAR / 2],
    [xOf(c), ROW[stage] + BAR / 2],
    [xOf(a), ROW[stage] + BAR / 2],
  ];
  const bars = (stage: Stage): Element[] => {
    const its = STRETCHES.filter((s) => s.stage === stage);
    const done = its
      .filter((s) => s.from < until)
      .map((s) => box(stage, s.from, Math.min(s.to, until)));
    const later = its
      .filter((s) => s.to > until)
      .map((s) => box(stage, Math.max(s.from, until), s.to));
    return [
      ...(done.length === 0 ? [] : [facets(done, HUES[stage], { key: "bar" })]),
      ...(later.length === 0
        ? []
        : [facets(later, HUES[stage], { key: "later", opacity: 0.3 })]),
    ];
  };
  const steps = (done: boolean): Vec[][] =>
    STRETCHES.slice(1).flatMap((s, i) =>
      s.from <= until === done
        ? [
            [
              [xOf(s.from), ROW[STRETCHES[i]!.stage]],
              [xOf(s.from), ROW[s.stage]],
            ],
          ]
        : [],
    );
  const panels = panelsOf(0.08);
  const hypnogram = part("hypnogram", [
    path_(steps(true), { stroke: HUES.axis, width: 0.025, key: "steps" }),
    ...(now === undefined || steps(false).length === 0
      ? []
      : [
          path_(steps(false), {
            stroke: HUES.axis,
            width: 0.025,
            key: "laterSteps",
            opacity: 0.3,
          }),
        ]),
    ...STAGES.flatMap((stage) =>
      part(STAGE_PART[stage], [
        ...bars(stage),
        label("label", NAMES[stage], ROW[stage]),
      ]),
    ),
  ]);

  const hoursAxis = part("hoursAxis", [
    path_(
      [
        [
          [LEFT, AXIS],
          [RIGHT, AXIS],
        ],
        ...Array.from({ length: HOURS + 1 }, (_, h): Vec[] => [
          [xOf(h * 60), AXIS],
          [xOf(h * 60), AXIS - 0.08],
        ]),
      ],
      pen,
    ),
    ...Array.from({ length: HOURS + 1 }, (_, h) =>
      text(h === HOURS ? `${h} hours` : `${h}`, {
        key: `hour ${h}`,
        at: [xOf(h * 60), AXIS - 0.36],
        size: 0.25,
        fill: HUES.axis,
        align: "center",
      }),
    ),
  ]);

  const cycles = part("cycles", [
    path_(
      CYCLES.map(([a, c]): Vec[] => [
        [xOf(a) + 0.03, ROW.awake + 0.36],
        [xOf(a) + 0.03, ROW.awake + 0.44],
        [xOf(c) - 0.03, ROW.awake + 0.44],
        [xOf(c) - 0.03, ROW.awake + 0.36],
      ]),
      pen,
    ),
    ...CYCLES.map(([a, c], i) =>
      text(i === 0 ? "cycle 1" : `${i + 1}`, {
        key: `cycle ${i + 1}`,
        at: [(xOf(a) + xOf(c)) / 2, ROW.awake + 0.54],
        size: 0.24,
        fill: HUES.axis,
        align: "center",
      }),
    ),
  ]);

  // The traces, the stage the hour is in picked out.
  const trace = (stage: Stage, from: number, to: number): Vec[] => {
    const n = Math.max(2, Math.round((to - from) * 240));
    return Array.from({ length: n + 1 }, (_, i): Vec => {
      const t = from + ((to - from) * i) / n;
      return [LEFT + t * PER_SECOND, TRACE[stage] + eeg(stage, t) * -UV];
    });
  };
  const line = (stage: Stage, key: string, from: number, to: number) =>
    path_([trace(stage, from, to)], {
      fill: null,
      stroke: HUES[stage],
      width: 0.022,
      key,
    });
  const traceOf = (stage: Stage): Element[] => {
    const all = [
      label("label", NAMES[stage], TRACE[stage] + 0.1),
      label("band", WAVE_NAMES[stage], TRACE[stage] - 0.21, 0.245),
    ];
    if (stage === "n2") {
      const [s0, long] = SPINDLE;
      const [k0, k1] = [K_COMPLEX - 0.1, K_COMPLEX + 1.15];
      return [
        ...all,
        line(stage, "before", 0, k0),
        ...part("kComplex", [line(stage, "line", k0, k1)]),
        line(stage, "between", k1, s0),
        ...part("sleepSpindle", [line(stage, "line", s0, s0 + long)]),
        line(stage, "after", s0 + long, SECONDS),
      ];
    }
    if (stage === "rem") {
      const [s0, long] = SAWTOOTH;
      return [
        ...all,
        line(stage, "before", 0, s0),
        ...part("sawtoothWaves", [line(stage, "line", s0, s0 + long)]),
        line(stage, "after", s0 + long, SECONDS),
      ];
    }
    return [...all, line(stage, "line", 0, SECONDS)];
  };
  const brainWaves = part("brainWaves", [
    ...STAGES.flatMap((stage) =>
      part(
        WAVE_PART[stage],
        traceOf(stage),
        at === undefined || at === stage ? 1 : 0.35,
      ),
    ),
  ]);

  // A second along the traces, and 100 µV up beside the deepest's.
  const corner: Vec = [RIGHT + 0.2, TRACE.n3 - 0.62];
  const scale = b.scaleBar
    ? part("scaleBar", [
        path_(
          [
            [
              [corner[0] - PER_SECOND, corner[1]],
              corner,
              [corner[0], corner[1] + 100 * UV],
            ],
          ],
          { ...pen, width: 0.03, key: "bar" },
        ),
        text("1 s", {
          key: "seconds",
          at: [corner[0] - PER_SECOND / 2, corner[1] - 0.32],
          size: 0.24,
          fill: HUES.axis,
          align: "center",
        }),
        text("100 µV", {
          key: "microvolts",
          at: [corner[0] + 0.1, corner[1] + 50 * UV - 0.08],
          size: 0.24,
          fill: HUES.axis,
          align: "left",
        }),
      ])
    : [];

  const cursor =
    now === undefined || at === undefined
      ? []
      : part("now", [
          path_(
            [
              [
                [xOf(now), AXIS],
                [xOf(now), ROW.awake + 0.3],
              ],
            ],
            { ...pen, dash: [0.08, 0.07], key: "line" },
          ),
          dots([[xOf(now), ROW[at], 0.09]], HUES[at], { key: "dot" }),
        ]);

  const lastRem = STRETCHES.filter((s) => s.stage === "rem").at(-1)!;
  const deepest = STRETCHES.find((s) => s.stage === "n3")!;
  return {
    els: [
      panels,
      hypnogram,
      hoursAxis,
      cycles,
      brainWaves,
      scale,
      cursor,
    ].flat(),
    anchors: {
      hourNow: [xOf(now ?? HOURS * 60), ROW[at ?? "awake"]],
      lastRem: [(xOf(lastRem.from) + xOf(lastRem.to)) / 2, ROW.rem],
      firstDeepSleep: [(xOf(deepest.from) + xOf(deepest.to)) / 2, ROW.n3],
    },
  };
}

/** Straight lines, as one path. */
function path_(
  lines: readonly (readonly Vec[])[],
  style: Record<string, unknown>,
): Element {
  return path(
    lines.flatMap((l) => P.polyline(l)),
    { cap: "round", join: "round", ...style },
  );
}

/** How large it is placed, and how far up, so that all of it stands in the view above the captions. */
const FIT = 0.84;
const LIFT = (-FIT * (TOP + BOTTOM)) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

export const drawSleep = (b: SleepBuild): Element[] => [
  group(
    {
      key: "sleep",
      trueColor: true,
      scaleWidth: true,
      scale: FIT,
      at: [0, LIFT],
    },
    // The line goes round the night's bars; the grounds are too faint
    // to hide one.
    lined(drawing(b).els, b.outline, ["hypnogram"], ["bar"]),
  ),
];

export const SLEEP_BOUNDS: readonly [number, number, number, number] = [
  ...placed([-6.75, BOTTOM]),
  ...placed([RIGHT + 1.2, TOP]),
];

// ----- The component ----------------------------------------------------------------

const props = z.object({
  /** A night by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** The hour of the night, from lights out, 0 to 8; left out, the whole night with no hour marked. */
  hour: z.number().optional(),
  scaleBar: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): SleepBuild {
  if (p.hour !== undefined && (p.hour < 0 || p.hour > HOURS)) {
    throw new RenderError(
      `"hour" goes from 0, lights out, to ${HOURS}, not ${p.hour}`,
      "hour",
    );
  }
  return {
    hour: p.hour,
    scaleBar: p.scaleBar,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const sleepBuild = (given: Record<string, unknown>): SleepBuild =>
  buildOf(props.parse(given));

export const Sleep = component({
  describe:
    "A night's sleep as a hypnogram over eight hours. Its stages, awake, REM, N1, N2 and N3, deep sleep, in five cycles, deep sleep early and REM lengthening toward morning; and under it the brain's waves in each stage on an EEG: alpha awake, theta in N1, the spindle and K-complex of N2, the slow delta waves of deep sleep and REM's sawtooth waves.",
  props,
  presets: "asset",
  render: (p: Props) => drawSleep(buildOf(p)),
  anchors: (p: Props) =>
    Object.fromEntries(
      Object.entries(drawing(buildOf(p)).anchors).map(([k, q]) => [
        k,
        placed(q),
      ]),
    ),
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const why: Record<string, string> = {
      now: `the whole night is drawn: give "hour", from 0 to ${HOURS}`,
      scaleBar: `it is left out: give "scaleBar": true`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: () => SLEEP_BOUNDS,
});
