/**
 * The Frank-Starling mechanism (notebooks/assets.md, "The more the heart
 * fills"): the more a ventricle fills, the harder it squeezes, so what comes
 * in goes out.
 *
 * One number leads the rest. `volumeAt` says how full the left ventricle is,
 * and `sentAt` what its squeeze then sends out; that is the curve. The heart
 * is `beating_heart`'s, squeezed until the ventricle drawn holds that much,
 * as measured from its outline the way it is from a scan. The muscle's length
 * up close, how many heads pull, and the two sides' beats come from the same
 * two functions.
 */

import { heartPosed, lowerAt } from "./beating-heart.ts";
import { lined, part } from "./cell-draw.ts";
import { add, dots, facets, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { HEADS, PALETTE, filaments } from "./muscle.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const STARLING_VIEWS = ["curve", "fills", "fiber", "sides"] as const;
export type StarlingView = (typeof STARLING_VIEWS)[number];

export interface StarlingBuild {
  readonly shows: StarlingView;
  /** How full: 0 less than usual, 1 as usual, 2 more. */
  readonly fill: number;
  /** 0 filled, 1 squeezed. */
  readonly squeeze: number;
  /** Beats of the two sides gone by. */
  readonly beats: number;
  readonly outline?: string | undefined;
}

const HUE = {
  blood: "#cf3a34",
  poor: "#3f78c2",
  left: "#8d98a3",
  before: "#5b1d24",
  curve: "#c9604f",
  pulling: "#f08a00",
  picked: "#8862cf",
} as const;

// ----- How much ------------------------------------------------------------------------------------

export const FILL_LAST = 2;
/** How full the left ventricle is before it squeezes, in milliliters: an example. */
export const volumeAt = (fill: number): number => 90 + 30 * fill;
/** What the squeeze sends out of a ventricle that full: the curve. */
export const sentAt = (volume: number): number => {
  const d = (volume - 120) / 30;
  return 70 + 17.5 * d - 2.5 * d * d;
};
/** How much of the squeeze is done. */
const doneAt = (squeeze: number): number => eased(squeeze, 0.1, 1);
/** What the ventricle holds part of the way through a squeeze. */
export const heldAt = (volume: number, squeeze: number): number =>
  volume - sentAt(volume) * doneAt(squeeze);

/** Where `f`, which only falls, comes down to `to`. */
function where(f: (x: number) => number, to: number, lo: number, hi: number) {
  let [a, b] = [lo, hi];
  for (let i = 0; i < 26; i++) {
    const m = (a + b) / 2;
    if (f(m) > to) {
      a = m;
    } else {
      b = m;
    }
  }
  return (a + b) / 2;
}

/** A closed outline's area, and how long it is from top to tip. */
function measured(loop: readonly Vec[]): { area: number; long: number } {
  let twice = 0;
  for (const [i, p] of loop.entries()) {
    const q = loop[(i + 1) % loop.length]!;
    twice += p[0] * q[1] - q[0] * p[1];
  }
  const ys = loop.map((p) => p[1]);
  return { area: Math.abs(twice) / 2, long: Math.max(...ys) - Math.min(...ys) };
}
/** What an outline holds goes as its area squared over its length, as from a scan of one plane. */
const holds = (loop: readonly Vec[]): number => {
  const { area, long } = measured(loop);
  return (area * area) / long;
};
const FULL = holds(lowerAt("left", 0));
/** What a left ventricle of this outline holds: the heart as drawn full holds the usual amount. */
export const volumeOf = (loop: readonly Vec[]): number =>
  (volumeAt(1) * holds(loop)) / FULL;
/** How far `beating_heart` is squeezed for its left ventricle to hold this much. */
export const squeezedTo = (volume: number): number =>
  where((s) => volumeOf(lowerAt("left", s)), volume, -0.7, 1.7);

// ----- The muscle's length -----------------------------------------------------------------------------

/** Half the muscle around the ventricle, in milliliters: its middle layer goes round that and the blood. */
const HALF_WALL = 40;
/** Micrometers, as usually filled. */
export const USUAL_LONG = 2.1;
export const CARDIAC = { thick: 1.6, thin: 1 } as const;
/** A sarcomere's length in the middle of the wall round this much blood: it goes as the way round does. */
export const longAt = (volume: number): number => {
  const share = (volume + HALF_WALL) / (volumeAt(1) + HALF_WALL);
  return USUAL_LONG * where((x) => -x * x * x, -share, 0.4, 1.6);
};
/** One head pulls for each this many milliliters sent out. */
export const PER_HEAD = 5;
export const headsAt = (volume: number): number =>
  Math.round(sentAt(volume) / PER_HEAD);

// ----- The two sides, beat by beat -----------------------------------------------------------------------

/** What the right side sends each beat: from the second on, a little more. */
export const RIGHT = [70, 80, 80, 80, 80, 80, 80] as const;
export const BEATS = RIGHT.length;
/** How full the left side is before each beat: what it kept, and what the right sent it the beat before. */
export const LEFT_FULL: readonly number[] = RIGHT.reduce<number[]>(
  (all, _, i) =>
    i === 0
      ? [volumeAt(1)]
      : [...all, all[i - 1]! - sentAt(all[i - 1]!) + RIGHT[i - 1]!],
  [],
);

// ----- The heart ------------------------------------------------------------------------------------------

/** The heart with its left ventricle holding `volume`, and its valves out open so far. */
const heart = (
  key: string,
  at: Vec,
  k: number,
  volume: number,
  outlets: number,
  inlets = 0,
): Element =>
  group(
    { key, at, scale: [k, k] },
    heartPosed({
      t: 2,
      squeezed: squeezedTo(volume),
      upper: 0.4,
      inlets,
      outlets,
    }),
  );
/** The ventricle's walls when it was full, less the muscles that stand up from them. */
const wasFull = (at: Vec, k: number, volume: number): Vec[] => {
  const loop = lowerAt("left", squeezedTo(volume)).filter(
    (_, i) => (i > 0 && i <= 4) || (i >= 13 && i <= 17) || (i >= 26 && i < 30),
  );
  return loop.map(([x, y]) => add(at, [x * k, y * k]));
};
const before = (walls: readonly Vec[][], there: number): Element[] =>
  part(
    "filled",
    [
      strokes(walls, HUE.before, 0.05, {
        key: "was",
        dash: [0.1, 0.08],
        cap: "butt",
      }),
    ],
    there,
  );
const mL = (v: number): string => `${Math.round(v)} mL`;

// ----- One heart, and the curve ------------------------------------------------------------------------------

const ONE = { at: [-4.35, -0.3], k: 0.68 } as const;
const CHART = {
  x: [1.3, 7.1],
  y: [-2.25, 2.2],
  fill: [70, 165],
  sent: [0, 100],
};
/** Where on the chart: so full, and so much sent out. */
export const onChart = (volume: number, sent: number): Vec => [
  lerp(
    CHART.x[0]!,
    CHART.x[1]!,
    (volume - CHART.fill[0]!) / (CHART.fill[1]! - CHART.fill[0]!),
  ),
  lerp(CHART.y[0]!, CHART.y[1]!, sent / CHART.sent[1]!),
];
const CURVE: readonly Vec[] = Array.from({ length: 33 }, (_, i) => {
  const v = lerp(80, 160, i / 32);
  return onChart(v, sentAt(v));
});
function curve({ fill, squeeze }: StarlingBuild): Element[] {
  const volume = volumeAt(fill);
  const now = heldAt(volume, squeeze);
  const sent = volume - now;
  const at = onChart(volume, sent);
  const foot = onChart(volume, 0);
  const side = onChart(CHART.fill[0]!, sent);
  const [x0, y0] = onChart(CHART.fill[0]!, 0);
  return [
    heart("heart", ONE.at, ONE.k, now, eased(squeeze, 0.02, 0.2)),
    ...before([wasFull(ONE.at, ONE.k, volume)], eased(squeeze, 0.15, 0.4)),
    ...part("nameLine", [
      strokes(
        [
          [
            [-2.2, -2.75],
            [-3.3, -1.75],
          ],
        ],
        AXIS,
        0.03,
      ),
    ]),
    word("nameSaid", "the left ventricle", [-2.1, -3.02], 0.3, "center"),
    ...part("axes", [
      strokes(
        [
          [
            [x0, CHART.y[1]! + 0.1],
            [x0, y0],
          ],
          [
            [x0, y0],
            [CHART.x[1]!, y0],
          ],
        ],
        AXIS,
        0.035,
      ),
    ]),
    ...part("curve", [strokes([CURVE], HUE.curve, 0.075)]),
    ...part("across", [
      strokes([[foot, at], ...(sent < 2 ? [] : [[side, at]])], AXIS, 0.03, {
        dash: [0.09, 0.09],
        cap: "butt",
      }),
    ]),
    ...part("point", [dots([[...at, 0.15]], HUE.blood)]),
    word("sentTitle", "sent out by the squeeze", [x0, 2.55], 0.3, "left"),
    word("fillSaid", mL(volume), [foot[0], y0 - 0.48], 0.34, "center"),
    word(
      "fillTitle",
      "how full before the squeeze",
      [CHART.x[1]!, y0 - 0.88],
      0.3,
      "right",
    ),
    ...(sent < 2
      ? []
      : [
          word("sentSaid", mL(sent), [x0 - 0.15, side[1] - 0.1], 0.34, "right"),
        ]),
    word(
      "example",
      "The numbers are an example.",
      [-7.45, -3.22],
      0.25,
      "left",
    ),
  ];
}

// ----- Three hearts --------------------------------------------------------------------------------------------

const THREE = [
  { key: "less", says: "less full", x: -5 },
  { key: "usual", says: "as usual", x: 0 },
  { key: "more", says: "fuller", x: 5 },
] as const;
const SMALL = { y: 0.75, k: 0.48 } as const;
/** A bar as long as the blood is much. */
const BAR = { y: -1.88, half: 0.17, perMl: 0.0265 } as const;
const slab = (x0: number, x1: number, y: number, half: number): Vec[] => [
  [x0, y - half],
  [x1, y - half],
  [x1, y + half],
  [x0, y + half],
];
/** Where a bar begins, how far of it is sent out, and where it ends. */
function barOf(x: number, i: number, squeeze: number) {
  const volume = volumeAt(i);
  const from = x - (volume * BAR.perMl) / 2;
  return {
    from,
    cut: from + (volume - heldAt(volume, squeeze)) * BAR.perMl,
    to: from + volume * BAR.perMl,
  };
}
function fills({ squeeze }: StarlingBuild): Element[] {
  const at = (x: number): Vec => [x - 0.15, SMALL.y];
  return [
    ...THREE.map(({ key, x }, i) =>
      heart(
        `${key}Heart`,
        at(x),
        SMALL.k,
        heldAt(volumeAt(i), squeeze),
        eased(squeeze, 0.02, 0.2),
      ),
    ),
    ...before(
      THREE.map(({ x }, i) => wasFull(at(x), SMALL.k, volumeAt(i))),
      eased(squeeze, 0.15, 0.4),
    ),
    ...part(
      "amounts",
      THREE.flatMap(({ x, key }, i): Element[] => {
        const { from, cut, to } = barOf(x, i, squeeze);
        return [
          facets([slab(cut, to, BAR.y, BAR.half)], HUE.left, {
            key: `${key}Stays`,
            opacity: 0.6,
          }),
          ...(cut - from < 0.01
            ? []
            : [
                facets([slab(from, cut, BAR.y, BAR.half)], HUE.blood, {
                  key: `${key}Out`,
                }),
              ]),
        ];
      }),
    ),
    ...THREE.flatMap(({ key, says, x }, i): Element[] => {
      const volume = volumeAt(i);
      const now = heldAt(volume, squeeze);
      return [
        word(`${key}Said`, says, [x, -1.5], 0.34),
        word(`${key}Full`, `filled with ${mL(volume)}`, [x, -2.42], 0.3),
        ...(volume - now < 2
          ? []
          : [
              word(
                `${key}Sent`,
                `sends out ${mL(volume - now)}`,
                [x, -2.82],
                0.34,
                "center",
                HUE.blood,
              ),
            ]),
      ];
    }),
    word(
      "example",
      "The numbers are an example.",
      [-7.45, -3.22],
      0.25,
      "left",
    ),
  ];
}

// ----- Up close ---------------------------------------------------------------------------------------------------

const STRIP = { x: -1.1, k: 3.4, high: 0.25 } as const;
export const STRIP_Y = [2.1, 0.27, -1.56] as const;
/** The heads take hold in an order that spreads them out along the filament. */
const turnOf = (k: number): number => (k * 11) % HEADS;
/** What is named before the calcium comes, on the middle one. */
const NAME_LINE = "#6f6a75";
const NAMED = [
  { key: "thin", says: "a thin filament", to: [0.62, 0.19], y: 0.82 },
  { key: "heads", says: "heads on a thick one", to: [0.43, 0.075], y: 0.27 },
  { key: "ends", says: "the end of the unit", to: [0.665, -0.12], y: -0.28 },
] as const;
function fiber({ squeeze }: StarlingBuild): Element[] {
  const names = 1 - eased(squeeze, 0.05, 0.25);
  return STRIP_Y.flatMap((y, i): Element[] => {
    const volume = volumeAt(i);
    const many = headsAt(volume);
    const long = longAt(volume);
    const held = eased(squeeze, 0.5, 1);
    const { els } = filaments({
      colors: PALETTE,
      long,
      ...CARDIAC,
      thickRows: [0],
      thinRows: [-0.18, 0.18],
      high: STRIP.high,
      calcium: eased(squeeze, 0, 0.5),
      held: (k) => (turnOf(k) < many ? held : 0),
      holding: HUE.pulling,
    });
    const name = THREE[i]!;
    return [
      group(
        { key: `${name.key}Unit`, at: [STRIP.x, y], scale: [STRIP.k, STRIP.k] },
        els,
      ),
      word(`${name.key}Said`, name.says, [-7.45, y + 0.1], 0.34, "left"),
      word(
        `${name.key}Full`,
        `filled with ${mL(volume)}`,
        [-7.45, y - 0.33],
        0.27,
        "left",
      ),
      ...(held < 0.6
        ? []
        : [
            word(
              `${name.key}Heads`,
              `${many} heads pull`,
              [2.75, y + 0.1],
              0.36,
              "left",
              HUE.pulling,
            ),
            word(
              `${name.key}Sent`,
              `sends out ${mL(sentAt(volume))}`,
              [2.75, y - 0.33],
              0.27,
              "left",
            ),
          ]),
    ];
  }).concat([
    ...(names < 0.1
      ? []
      : NAMED.flatMap((n): Element[] => {
          const at: Vec = [2.6, n.y];
          return [
            ...part(
              `${n.key}Line`,
              [
                strokes(
                  [
                    [
                      add(at, [-0.1, 0.08]),
                      [
                        STRIP.x + n.to[0] * STRIP.k,
                        STRIP_Y[1] + n.to[1] * STRIP.k,
                      ],
                    ],
                  ],
                  NAME_LINE,
                  0.03,
                ),
              ],
              names,
            ),
            ...part(
              `${n.key}Named`,
              [word("says", n.says, at, 0.3, "left")],
              names,
            ),
          ];
        })),
    word(
      "settled",
      "Settled: stretched, the muscle answers the same calcium with a stronger pull.",
      [-7.45, -2.82],
      0.29,
      "left",
    ),
    word(
      "debated",
      "Still debated: what the stretch changes in the filaments to do that.",
      [-7.45, -3.2],
      0.29,
      "left",
    ),
  ]);
}

// ----- Both sides -----------------------------------------------------------------------------------------------------

const PAIR = {
  x: -0.95,
  step: 1.2,
  wide: 0.42,
  y: -2.05,
  perMl: 0.036,
} as const;
/** How much of beat `i` is sent, by then. */
const sentBy = (beats: number, i: number): number =>
  eased(beats, i + 0.05, i + 0.45);
function sides({ beats }: StarlingBuild): Element[] {
  const i = Math.min(BEATS - 1, Math.floor(beats));
  const f = beats - i;
  const full = LEFT_FULL[i]!;
  const next = LEFT_FULL[Math.min(BEATS - 1, i + 1)]!;
  const left = full - sentAt(full);
  const now =
    f < 0.5
      ? lerp(full, left, sentBy(beats, i))
      : lerp(left, next, eased(f, 0.55, 1));
  const at: Vec = [-4.9, 0.35];
  const here = RIGHT.map((r, k) => ({
    k,
    right: r,
    left: sentAt(LEFT_FULL[k]!),
    up: sentBy(beats, k),
    x: PAIR.x + k * PAIR.step,
  })).filter((b) => b.up > 0.01);
  const bar = (x: number, v: number): Vec[] => [
    [x, PAIR.y],
    [x + PAIR.wide, PAIR.y],
    [x + PAIR.wide, PAIR.y + v * PAIR.perMl],
    [x, PAIR.y + v * PAIR.perMl],
  ];
  const told = (v: number, x: number, key: string, fill: string): Element =>
    word(
      key,
      `${Math.round(v)}`,
      [x + PAIR.wide / 2, PAIR.y + v * PAIR.perMl + 0.12],
      0.27,
      "center",
      fill,
    );
  const done = here.filter((b) => b.up > 0.95);
  return [
    heart(
      "heart",
      at,
      0.5,
      now,
      f < 0.5 ? clamp(sentBy(beats, i) * 4) : 1 - eased(f, 0.5, 0.55),
      eased(f, 0.52, 0.6) - eased(f, 0.92, 0.99),
    ),
    word("rightName", "the right side", [-6.2, -2.1], 0.3, "center", HUE.poor),
    word("rightTo", "sends to the lungs", [-6.2, -2.48], 0.25),
    word("leftName", "the left side", [-3.7, -2.1], 0.3, "center", HUE.blood),
    word("leftTo", "sends to the body", [-3.7, -2.48], 0.25),
    word(
      "rightKey",
      "mL sent by the right side",
      [PAIR.x, 1.75],
      0.3,
      "left",
      HUE.poor,
    ),
    word(
      "leftKey",
      "mL sent by the left side",
      [PAIR.x + 4.1, 1.75],
      0.3,
      "left",
      HUE.blood,
    ),
    ...part(
      "rightSends",
      here.length === 0
        ? []
        : [
            facets(
              here.map((b) => bar(b.x, b.right * b.up)),
              HUE.poor,
              { key: "body" },
            ),
          ],
    ),
    ...part(
      "leftSends",
      here.length === 0
        ? []
        : [
            facets(
              here.map((b) => bar(b.x + PAIR.wide + 0.05, b.left * b.up)),
              HUE.blood,
              { key: "body" },
            ),
          ],
    ),
    ...part("ground", [
      strokes(
        [
          [
            [PAIR.x - 0.1, PAIR.y],
            [PAIR.x + BEATS * PAIR.step - 0.1, PAIR.y],
          ],
        ],
        AXIS,
        0.035,
      ),
    ]),
    ...done.flatMap((b) => [
      told(b.right, b.x, `right${b.k}`, HUE.poor),
      told(b.left, b.x + PAIR.wide + 0.05, `left${b.k}`, HUE.blood),
    ]),
    word(
      "fullTitle",
      "how full the left side was, in mL:",
      [PAIR.x, -2.55],
      0.27,
      "left",
    ),
    ...here.map((b) =>
      word(
        `full${b.k}`,
        `${Math.round(LEFT_FULL[b.k]!)}`,
        [b.x + PAIR.wide + 0.02, -2.98],
        0.3,
      ),
    ),
    word(
      "example",
      "The numbers are an example.",
      [-7.45, -3.22],
      0.25,
      "left",
    ),
  ];
}

// ----- What it says --------------------------------------------------------------------------------------------------------

function said(b: StarlingBuild): readonly [string, string] {
  const volume = volumeAt(b.fill);
  switch (b.shows) {
    case "curve":
      return [
        "The more it fills, the harder it squeezes",
        doneAt(b.squeeze) < 0.5
          ? `Filled with ${mL(volume)}.`
          : `Filled with ${mL(volume)}, it sends out ${mL(sentAt(volume))}.`,
      ];
    case "fills":
      return [
        "When more comes in, more goes out",
        "One heart, filled three amounts. The muscle does this by itself, with nothing telling it to.",
      ];
    case "fiber":
      return [
        "Why: stretched muscle pulls harder",
        "One unit of the heart's muscle at each filling. The calcium, the green dots, is the same.",
      ];
    case "sides":
      return [
        "How the two sides stay matched",
        b.beats < 1.45
          ? "Both send out the same. What the right side sends reaches the left by the lungs."
          : b.beats < BEATS - 0.55
            ? "The right side sends a little more. The left fills more, and so sends more."
            : "They are level again, and nothing told the left side to.",
      ];
  }
}
const VIEW: Readonly<Record<StarlingView, (b: StarlingBuild) => Element[]>> = {
  curve,
  fills,
  fiber,
  sides,
};
export const drawStarling = (b: StarlingBuild): Element[] => {
  const [one, two] = said(b);
  return [
    group(
      { key: "starling", trueColor: true, scaleWidth: true },
      lined(
        [
          ...VIEW[b.shows](b),
          word("title", one, [-7.45, 3.85], 0.44, "left"),
          word("titleToo", two, [-7.45, 3.35], 0.34, "left"),
        ],
        b.outline,
        [
          "heart",
          ...THREE.flatMap((t) => [`${t.key}Heart`, `${t.key}Unit`]),
          "amounts",
          "rightSends",
          "leftSends",
        ],
        ["wall", "body", "lessOut", "usualOut", "moreOut", "rods"],
      ),
    ),
  ];
};
export const STARLING_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.4, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function starlingAnchors(b: StarlingBuild): Record<string, Vec> {
  const here = drawnKeys(drawStarling({ ...b, outline: undefined }));
  const volume = volumeAt(b.fill);
  const inHeart = (at: Vec, k: number, held: number): Record<string, Vec> => {
    const loop = lowerAt("left", squeezedTo(held));
    const on = (p: Vec): Vec => add(at, [p[0] * k, p[1] * k]);
    return {
      leftVentricle: on([(loop[1]![0] + loop[29]![0]) / 2, loop[1]![1]]),
    };
  };
  const inUnit = (x: number, y: number): Vec => [
    STRIP.x + x * STRIP.k,
    STRIP_Y[1] + y * STRIP.k,
  ];
  const all: Record<string, Vec> = {
    curve: {
      ...inHeart(ONE.at, ONE.k, heldAt(volume, b.squeeze)),
      filled: wasFull(ONE.at, ONE.k, volume)[2]!,
      curve: CURVE.at(-1)!,
      point: onChart(volume, volume - heldAt(volume, b.squeeze)),
      axes: onChart(CHART.fill[0]!, 0),
    },
    fills: {
      ...inHeart([-0.15, SMALL.y], SMALL.k, heldAt(volumeAt(1), b.squeeze)),
      filled: wasFull([-0.15, SMALL.y], SMALL.k, volumeAt(1))[2]!,
      amounts: [(volumeAt(1) * BAR.perMl) / 2 - 0.1, BAR.y] as Vec,
    },
    fiber: {
      thickFilaments: inUnit(0.2, 0),
      thinFilaments: inUnit(0.55, 0.18),
      zDiscs: inUnit((longAt(volumeAt(1)) / 2) * 0.625, 0),
    },
    sides: {
      rightSends: [PAIR.x + 0.2, PAIR.y + 1.2 * sentBy(b.beats, 0)] as Vec,
      leftSends: [
        PAIR.x + PAIR.wide + 0.25,
        PAIR.y + 1.2 * sentBy(b.beats, 0),
      ] as Vec,
    },
  }[b.shows];
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}

const DRAWN: Readonly<Record<string, string>> = {
  curve: 'is drawn with "shows": "curve"',
  point: 'is drawn with "shows": "curve"',
  axes: 'is drawn with "shows": "curve"',
  leftVentricle: 'is drawn with "shows": "curve" or "fills"',
  filled:
    'is drawn with "shows": "curve" or "fills" once "squeeze" is on its way to 1',
  amounts: 'is drawn with "shows": "fills"',
  thickFilaments: 'is drawn with "shows": "fiber"',
  thinFilaments: 'is drawn with "shows": "fiber"',
  zDiscs: 'is drawn with "shows": "fiber"',
  calcium: 'is drawn with "shows": "fiber" as "squeeze" goes to 1',
  rightSends: 'is drawn with "shows": "sides" once "beats" is past 0',
  leftSends: 'is drawn with "shows": "sides" once "beats" is past 0',
};
const props = z.object({
  asset: z.string().optional(),
  /** "curve" one heart and its place on the curve; "fills" three fillings side by side; "fiber" why, in the muscle; "sides" the right and left sides, beat by beat. */
  shows: z.enum(STARLING_VIEWS).default("curve"),
  /** In "curve", how full the ventricle is before it squeezes: 0 less than usual, 1 as usual, 2 more. */
  fill: z.number().default(1),
  /** 0 filled, 1 squeezed. In "fiber", 1 is calcium in and the heads pulling. */
  squeeze: z.number().default(1),
  /** In "sides", the beats gone by, 0 to 7: the right side sends more from the second. */
  beats: z.number().default(BEATS),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): StarlingBuild {
  const within = (
    key: "fill" | "squeeze" | "beats",
    last: number,
    says: string,
  ) => {
    if (p[key] < 0 || p[key] > last) {
      throw new RenderError(
        `"${key}" goes from ${says}, and not ${p[key]}`,
        key,
      );
    }
  };
  within("fill", FILL_LAST, "0, less full than usual, to 2, fuller");
  within("squeeze", 1, "0, filled, to 1, squeezed");
  within("beats", BEATS, `0, before the first beat, to ${BEATS}`);
  return {
    shows: p.shows,
    fill: p.fill,
    squeeze: p.squeeze,
    beats: p.beats,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const FrankStarling = component({
  describe:
    "The Frank-Starling mechanism: a heart that fills more squeezes harder and sends out more. It draws the ventricle and its curve, three fillings, why in the muscle, and how its two sides stay matched.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => drawStarling(buildOf(p)),
  anchors: (p: Props) => starlingAnchors(buildOf(p)),
  absent: (p: Props) => {
    const here = drawnKeys(drawStarling({ ...buildOf(p), outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
  bounds: () => STARLING_BOUNDS,
});
