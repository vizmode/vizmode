/**
 * Why hemoglobin's oxygen curve is S-shaped: one hemoglobin and its curve,
 * moved by one number, the oxygen pressure. "course" raises it until the
 * four places are full one after another, sets the lungs beside the
 * tissues, and puts myoglobin, with one place, beside it. "shift" moves
 * the curve as hard work does (notebooks/assets.md, "Why hemoglobin's
 * curve is an S").
 *
 * The curve is worked out, never traced: a hemoglobin is in a tense form
 * that grips oxygen weakly or a relaxed one that grips it strongly, all
 * four places at once, and oxygen favors the relaxed (Monod, Wyman and
 * Changeux's model). How many of the drawn molecule's places are full, and
 * which form it is in, follow from the same numbers.
 */

import { lined } from "./cell-draw.ts";
import {
  add,
  dots,
  facets,
  hoops,
  put,
  ramp,
  soft,
  strokes,
  TAU,
} from "./cell-geom.ts";
import { shown } from "./child-side.ts";

import { component, z } from "./component.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 6;
export const PLACES = 4;

// ----- The model ------------------------------------------------------------------------------------------------

/**
 * How strongly a place grips oxygen in each form, for each mmHg, in human
 * red cells at 37 degrees (Henry and others 2020).
 */
export const GRIP = { tense: 0.0093, relaxed: 1.04 } as const;
/**
 * The oxygen pressure at which half the places are full: at rest
 * (Severinghaus 1979), and 10.3 mmHg higher, as measured in the blood
 * leaving a leg in heavy work (Dempsey and others 1975).
 */
export const HALF = { rest: 26.86, work: 37.2 } as const;
/** Myoglobin's (Takakura and others 2017). */
export const MYOGLOBIN_HALF = 2.4;

/**
 * How much commoner the tense form is than the relaxed with no oxygen
 * on, for half the places to be full at a pressure.
 */
export const tenseAt = (half: number): number => {
  const [a, b] = [GRIP.relaxed * half, GRIP.tense * half];
  const cubed = ((1 + a) / (1 + b)) * ((1 + a) / (1 + b)) * ((1 + a) / (1 + b));
  return (cubed * (a - 1)) / (1 - b);
};
/** What share of the places is full at a pressure. */
export const fullAt = (p: number, tense: number): number => {
  const [a, b] = [GRIP.relaxed * p, GRIP.tense * p];
  const [a3, b3] = [(1 + a) * (1 + a) * (1 + a), (1 + b) * (1 + b) * (1 + b)];
  return (a * a3 + tense * b * b3) / ((1 + a) * a3 + tense * (1 + b) * b3);
};
/** How likely a molecule with so many oxygens on is to be relaxed. */
export const relaxedWith = (n: number, tense: number): number =>
  1 / (1 + tense * libm.exp(n * libm.log(GRIP.tense / GRIP.relaxed)));
export const myoglobinAt = (p: number): number => p / (p + MYOGLOBIN_HALF);
/** The pressure at which a share of the places is full, at rest. */
export const pressureFor = (share: number): number => {
  const tense = tenseAt(HALF.rest);
  let [low, high] = [0, 200];
  for (let i = 0; i < 50; i++) {
    const m = (low + high) / 2;
    if (fullAt(m, tense) < share) {
      low = m;
    } else {
      high = m;
    }
  }
  return (low + high) / 2;
};

/**
 * The curve's flat stretch, as in the lungs, and its steep one, as in the
 * tissues, each over an equal fall in pressure.
 */
export const FALLS = {
  flat: { from: 100, to: 80, where: "lungs" },
  steep: { from: 40, to: 20, where: "tissues" },
} as const;
/** The oxygen pressure at each count: one place full, then two, then three. */
export const PRESSURES: readonly number[] = [
  0,
  pressureFor(1 / 4),
  pressureFor(2 / 4),
  pressureFor(3 / 4),
  FALLS.flat.from,
  FALLS.steep.to,
  FALLS.steep.to,
];
const stepOf = (c: number): number => Math.min(Math.floor(c), LAST - 1);
export const pressureAt = (c: number): number => {
  const i = stepOf(c);
  return lerp(PRESSURES[i]!, PRESSURES[i + 1]!, ramp(c - i, 0.05, 0.85));
};
const halfAt = (shift: number): number => lerp(HALF.rest, HALF.work, shift);
/** How many of the four places are full, on average. */
export const held = (c: number, shift = 0): number =>
  PLACES * fullAt(pressureAt(c), tenseAt(halfAt(shift)));

// ----- The molecule --------------------------------------------------------------------------------------------

export const HUE = {
  empty: "#7c4058",
  full: "#d63b40",
  pocket: "#3b1626",
  heme: "#f0a08e",
  iron: "#e9e2da",
  bridge: "#c9a15a",
  oxygen: "#ffe36e",
  oxygenRim: "#8a6a12",
  curve: "#d4474c",
  myoglobin: "#3f8fc4",
  band: "#6f8ba3",
} as const;

/** The chains, in the order their places fill: which way each lies from the middle. */
export const CHAINS: readonly Vec[] = [
  [-1, 1],
  [1, -1],
  [1, 1],
  [-1, -1],
];
export const CHAIN = 0.93;
/** How a molecule is held. */
export interface Pose {
  readonly at: Vec;
  readonly size: number;
  /** From 0, tense, to 1, relaxed. */
  readonly form: number;
}
/** A chain's middle and how far it is turned. */
export const chainAt = (i: number, { at, size, form }: Pose): [Vec, number] => {
  const [sx, sy] = CHAINS[i]!;
  // The two pairs, left and right, lean apart in the tense form and turn
  // upright as it lets go, closing the gap between them.
  const lean = sx * lerp(0.07, 0, form);
  const local: Vec = [0, sy * 0.985];
  const turned = put(local, [sx * lerp(1.17, 0.985, form), 0], lean);
  return [
    [at[0] + size * turned[0], at[1] + size * turned[1]],
    lean + libm.atan2(sy, sx),
  ];
};
/** A chain: round, a little squared, its pocket's mouth facing out, along x. */
const edgeAt = (a: number, r: number): Vec => {
  const wave = 1 + 0.03 * libm.cos(3 * a + 0.7) + 0.025 * libm.cos(4 * a);
  return [r * wave * libm.cos(a), r * wave * libm.sin(a)];
};
const chainOutline = (c: Vec, turn: number, r: number): Vec[] =>
  Array.from({ length: 40 }, (_, k) => put(edgeAt((k / 40) * TAU, r), c, turn));
/** The pocket: a mouth in the chain's edge, narrow or wide, going in to the heme. */
const pocket = (c: Vec, turn: number, r: number, wide: number): Vec[] => {
  const half = lerp(0.13, 0.36, wide);
  const mouth = r * half;
  const deep = r * lerp(0.2, 0.27, wide);
  const pts: Vec[] = [
    edgeAt(half, 1.004 * r),
    [0.62 * r, lerp(mouth, deep, 0.6)],
    [0.26 * r, deep],
    [0.16 * r, 0],
    [0.26 * r, -deep],
    [0.62 * r, -lerp(mouth, deep, 0.6)],
    ...[-1, -0.5, 0, 0.5].map((k) => edgeAt(k * half, 1.004 * r)),
  ];
  return pts.map((p) => put(p, c, turn));
};
interface Gas {
  readonly at: Vec;
  readonly turn: number;
  readonly r: number;
}
/** Oxygen molecules, two atoms each. */
const oxygens = (key: string, all: readonly Gas[]): Element[] => {
  const atoms = all
    .filter((g) => g.r > 0.004)
    .flatMap(({ at, turn, r }) =>
      [-0.78, 0.78].map((k): [number, number, number] => {
        const [x, y] = put([0, k * r], at, turn);
        return [x, y, r];
      }),
    );
  return atoms.length === 0
    ? []
    : [
        group({ key }, [
          dots(
            atoms.map(([x, y, r]) => [x, y, r + 0.03]),
            HUE.oxygenRim,
            { key: "rims" },
          ),
          dots(atoms, HUE.oxygen, { key: "dots" }),
        ]),
      ];
};
const ATOM = 0.135;
/** How far on its place an oxygen is, for how many are held on average. */
const onPlace = (n: number, i: number): number => ramp(n - i, 0.3, 0.6);
export const formOf = (n: number, tense: number): number =>
  ramp(relaxedWith(n, tense), 0.15, 0.7);

const chain = (
  key: string,
  c: Vec,
  turn: number,
  r: number,
  on: number,
  wide: number,
): Element =>
  group({ key }, [
    soft([chainOutline(c, turn, r)], mix(HUE.empty, HUE.full, on), {
      key: "body",
    }),
    facets([pocket(c, turn, r, Math.max(wide, on))], HUE.pocket, {
      key: "pocket",
    }),
    strokes(
      [
        [
          put([0.24 * r, 0.24 * r], c, turn),
          put([0.24 * r, -0.24 * r], c, turn),
        ],
      ],
      HUE.heme,
      0.14 * r,
      { key: "heme" },
    ),
    dots([[...put([0.26 * r, 0], c, turn), 0.1 * r] as const], HUE.iron, {
      key: "iron",
    }),
  ]);
const seatOf = (c: Vec, turn: number, r: number, on: number): Gas => ({
  at: put([lerp(1.75, 0.6, on) * r, 0], c, turn),
  turn: turn,
  r: ATOM * (r / CHAIN) * ramp(on, 0, 0.25),
});

const MIDDLE: Vec = [-4.72, 0.2];
const SMALL = { at: [-4.72, 0.98], size: 0.66 } as const;
const poseOf = (c: number, form: number): Pose => {
  const t = ramp(c, LAST - 0.95, LAST - 0.7);
  return {
    at: [MIDDLE[0], lerp(MIDDLE[1], SMALL.at[1], t)],
    size: lerp(1, SMALL.size, t),
    form,
  };
};
/** A molecule of hemoglobin with `n` oxygens on, of its four. */
export const molecule = (key: string, pose: Pose, n: number): Element => {
  const r = CHAIN * pose.size;
  const chains = CHAINS.map((_, i) => chainAt(i, pose));
  // Links between the chains hold the tense form.
  const link = 1 - ramp(pose.form, 0.1, 0.6);
  return group({ key }, [
    ...shown("bridges", link, () => [
      strokes(
        [
          [0, 2],
          [3, 1],
        ].flatMap(([i, j]) =>
          [-0.24, 0.24].map((dy): Vec[] => {
            const [a, b] = [chains[i!]![0], chains[j!]![0]];
            return [
              [a[0] + 0.7 * r, a[1] + dy * r],
              [b[0] - 0.7 * r, b[1] + dy * r],
            ];
          }),
        ),
        HUE.bridge,
        0.11 * pose.size,
        { key: "lines" },
      ),
    ]),
    group(
      { key: "chains" },
      chains.map(([at, turn], i) =>
        chain(`chain${i + 1}`, at, turn, r, onPlace(n, i), pose.form),
      ),
    ),
    ...oxygens(
      "boundOxygen",
      chains.map(([at, turn], i) => seatOf(at, turn, r, onPlace(n, i))),
    ),
  ]);
};

/** Places for the loose oxygen: round the molecule, taken in a mixed order. */
const LOOSE = 21;
const HALF_BOX: Vec = [2.42, 2.5];
const loosePlace = (j: number): Gas => {
  const k = (j * 8 + 1) % LOOSE;
  const [w, h] = HALF_BOX;
  const round = 4 * (w + h);
  let s = ((k + 0.5) / LOOSE) * round;
  const sides: readonly [number, (d: number) => Vec][] = [
    [2 * w, (d) => [-w + d, h]],
    [2 * h, (d) => [w, h - d]],
    [2 * w, (d) => [w - d, -h]],
    [2 * h, (d) => [-w, -h + d]],
  ];
  let at: Vec = [0, 0];
  for (const [long, on] of sides) {
    if (s <= long) {
      at = on(s);
      break;
    }
    s -= long;
  }
  return { at: add(MIDDLE, at), turn: 2.4 * k, r: 0.1 };
};
/** One loose oxygen for each 5 mmHg. */
export const EACH = 5;
const looseOxygen = (p: number): Element[] =>
  oxygens(
    "looseOxygen",
    Array.from({ length: LOOSE }, (_, j) => {
      const g = loosePlace(j);
      return { ...g, r: g.r * clamp(p / EACH - j) };
    }),
  );

const MYO: Vec = [-4.72, -1.92];
const myoglobin = (c: number, p: number): Element[] =>
  shown("myoglobin", ramp(c, LAST - 0.7, LAST - 0.4), () => {
    const r = CHAIN * 0.72;
    const on = ramp(myoglobinAt(p), 0.3, 0.6);
    return [
      chain("chain", MYO, 0, r, on, 1),
      ...oxygens("oxygen", [seatOf(MYO, 0, r, on)]),
    ];
  });

// ----- The curve ------------------------------------------------------------------------------------------------

const PLOT = {
  left: 0.2,
  right: 7.25,
  low: -2.1,
  high: 2.6,
  most: 107,
} as const;
export const onChart = (p: number, share: number): Vec => [
  lerp(PLOT.left, PLOT.right, p / PLOT.most),
  lerp(PLOT.low, PLOT.high, share),
];
const curveOf = (share: (p: number) => number, to: number): Vec[] => {
  // Closer together where it turns, near the start.
  const n = 90;
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const t = i / n;
    const p = to * t * lerp(t, 1, 0.55);
    return onChart(p, share(p));
  });
};
const line = (
  key: string,
  pts: readonly Vec[],
  color: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element => strokes([pts], color, width, { key, ...extra });

/** Four places as a little square of dots, so many of them full. */
const tally = (at: Vec, n: number): Element =>
  group({ key: `of${n}` }, [
    hoops(
      CHAINS.map(([x, y]) => [at[0] + 0.12 * x, at[1] + 0.12 * y, 0.075]),
      AXIS,
      0.025,
      { key: "places" },
    ),
    ...(n === 0
      ? []
      : [
          dots(
            CHAINS.slice(0, n).map(([x, y]) => [
              at[0] + 0.12 * x,
              at[1] + 0.12 * y,
              0.088,
            ]),
            HUE.full,
            { key: "full" },
          ),
        ]),
  ]);
/** A millimeter of mercury in kilopascals. */
export const KPA = 0.133322;
const axes = (): Element =>
  group({ key: "axes" }, [
    lines(
      [
        [
          [PLOT.left, PLOT.high],
          [PLOT.left, PLOT.low],
          [PLOT.right, PLOT.low],
        ],
        ...[0, 20, 40, 60, 80, 100].map((p): Vec[] => {
          const [x, y] = onChart(p, 0);
          return [
            [x, y],
            [x, y - 0.1],
          ];
        }),
      ],
      0.04,
      { key: "lines" },
    ),
    lines(
      [1, 2, 3, 4].map((k): Vec[] => [
        [PLOT.left, onChart(0, k / 4)[1]],
        [PLOT.right, onChart(0, k / 4)[1]],
      ]),
      0.018,
      { key: "quarters", opacity: 0.45 },
    ),
    ...[0, 1, 2, 3, 4].flatMap((k) => {
      const [, y] = onChart(0, k / 4);
      return [
        tally([-1.13, y], k),
        word(`share${k}`, `${25 * k}%`, [0.02, y - 0.09], 0.25, "right"),
      ];
    }),
    word("shares", "places full", [-1.28, 2.98], 0.28, "left"),
    ...[0, 20, 40, 60, 80, 100].flatMap((p) => {
      const [x] = onChart(p, 0);
      return [
        word(`mass${p}`, `${p}`, [x, -2.51], 0.26),
        word(`si${p}`, (p * KPA).toFixed(p === 0 ? 0 : 1), [x, -2.85], 0.23),
      ];
    }),
    word("mass", "mmHg", [-0.12, -2.51], 0.25, "right"),
    word("si", "kPa", [-0.12, -2.85], 0.23, "right"),
    word("pressure", "oxygen pressure", [3.7, -3.24], 0.28),
  ]);

const comparing = (c: number, shift: number): number =>
  ramp(c, 4.1, 4.35) * (1 - ramp(c, 5.05, 5.3)) * (1 - ramp(shift, 0, 0.3));
/** How far the mark's own pressure is written: not while the two are compared. */
const reading = (c: number, shift: number): number =>
  Math.max(1 - ramp(c, 4.02, 4.1), ramp(c, 5.3, 5.45), ramp(shift, 0.3, 0.45));
const falls = (c: number, shift: number): Element[] => {
  const u = comparing(c, shift);
  const tense = tenseAt(HALF.rest);
  return shown("falls", u, () =>
    (["flat", "steep"] as const).map((key) => {
      const { from, to, where } = FALLS[key];
      const [a, b] = [
        onChart(from, fullAt(from, tense)),
        onChart(to, fullAt(to, tense)),
      ];
      const lost = Math.round(100 * (fullAt(from, tense) - fullAt(to, tense)));
      return group({ key }, [
        facets([box(b[0], PLOT.low, a[0], PLOT.high)], HUE.band, {
          key: "band",
          opacity: 0.24,
        }),
        // Once the mark has come down past both.
        ...shown("words", ramp(c, 4.87, 4.98), () => [
          word("said", where, [(a[0] + b[0]) / 2, PLOT.low + 0.92], 0.3),
          word("lost", "lets go", [(a[0] + b[0]) / 2, PLOT.low + 0.57], 0.27),
          word("much", `${lost}%`, [(a[0] + b[0]) / 2, PLOT.low + 0.14], 0.4),
        ]),
      ]);
    }),
  );
};

/** The pressure from which there is any curve to see beside its mark. */
const BEGUN = 5;
const chart = (c: number, shift: number): Element => {
  const p = pressureAt(c);
  const now = tenseAt(halfAt(shift));
  const rest = tenseAt(HALF.rest);
  // Up to the lungs the curve is drawn as the pressure rises; from there
  // on, or once it is shifted, it is all there.
  const whole = Math.max(ramp(c, 4, 4.01), ramp(shift, 0, 0.2));
  const to = lerp(p, PLOT.most, whole);
  const at = onChart(p, fullAt(p, now));
  const was = onChart(p, fullAt(p, rest));
  // What the pressure is, at the foot of the line down from the mark: right
  // of it, and left where there is no room, gone while it changes sides.
  const beside = p < 62 ? 0.13 : -1.66;
  return group({ key: "chart" }, [
    ...falls(c, shift),
    axes(),
    ...shown("atRest", ramp(shift, 0.05, 0.4), () => [
      line(
        "line",
        curveOf((q) => fullAt(q, rest), PLOT.most),
        HUE.curve,
        0.05,
        {
          dash: [0.02, 0.13],
        },
      ),
      word(
        "said",
        "at rest",
        [onChart(43, 0)[0], onChart(0, 0.86)[1]],
        0.27,
        "right",
      ),
      // Gone while the line down from the mark goes by.
      ...shown("work", 1 - ramp(p, 46, 50) + ramp(p, 84, 88), () => [
        word(
          "said",
          "in hard work",
          [onChart(52, 0)[0], onChart(0, 0.62)[1]],
          0.27,
          "left",
        ),
      ]),
      hoops([[...was, 0.11] as const], HUE.curve, 0.05, { key: "was" }),
      // The oxygen let go at the same pressure, where there is room to say it.
      ...shown("fall", ramp(was[1] - at[1], 0.6, 0.8), () => [
        strokes(
          [
            [
              [was[0], was[1] - 0.17],
              [at[0], at[1] + 0.4],
            ],
          ],
          AXIS,
          0.05,
          { key: "stem" },
        ),
        facets(
          [
            [
              [at[0] - 0.12, at[1] + 0.42],
              [at[0] + 0.12, at[1] + 0.42],
              [at[0], at[1] + 0.2],
            ],
          ],
          AXIS,
          { key: "head" },
        ),
      ]),
    ]),
    ...shown("myoglobinCurve", ramp(c, LAST - 0.65, LAST - 0.4), () => [
      line("line", curveOf(myoglobinAt, PLOT.most), HUE.myoglobin, 0.085, {
        dash: [0.26, 0.17],
      }),
      word(
        "said",
        "myoglobin",
        [onChart(9, 0)[0], onChart(0, 0.66)[1]],
        0.3,
        "left",
      ),
    ]),
    ...(to > BEGUN
      ? [
          line(
            "curve",
            curveOf((q) => fullAt(q, now), to),
            HUE.curve,
            0.1,
          ),
        ]
      : []),
    ...shown(
      "named",
      ramp(c, LAST - 0.65, LAST - 0.4) * (1 - ramp(shift, 0, 0.1)),
      () => [
        word(
          "said",
          "hemoglobin",
          [onChart(50, 0)[0], onChart(0, 0.66)[1]],
          0.3,
          "left",
        ),
      ],
    ),
    group({ key: "reading" }, [
      lines(
        [
          [
            [at[0], at[1]],
            [at[0], PLOT.low],
          ],
        ],
        0.035,
        { key: "drop", dash: [0.07, 0.09] },
      ),
      dots([[...at, 0.15] as const], "#ffffff", { key: "rim" }),
      dots([[...at, 0.11] as const], HUE.curve, { key: "mark" }),
      ...shown(
        "pressure",
        ramp(p, 11, 15) *
          (1 - ramp(p, 50, 58) + ramp(p, 66, 74)) *
          reading(c, shift),
        () => [
          word(
            "said",
            `${Math.round(p)} mmHg`,
            [at[0] + beside, PLOT.low + 0.17],
            0.32,
            "left",
          ),
        ],
      ),
    ]),
  ]);
};

// ----- The words ------------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  [
    "one hemoglobin has four places for oxygen;",
    "empty, it is in its tense form, which grips oxygen weakly",
  ],
  [
    "the first goes on with difficulty: it takes 17 mmHg",
    "to fill one place in four, so the curve starts out low",
  ],
  [
    "the second takes only 10 more: each one on makes the whole",
    "molecule readier to shift, so the curve steepens",
  ],
  [
    "now the whole molecule shifts to its relaxed form,",
    "and the place still empty grips oxygen strongly",
  ],
  [
    "in the lungs all four are nearly always full,",
    "and there is no fifth, so the curve flattens: an S",
  ],
  [
    "flat in the lungs: a little less oxygen, and it still fills;",
    "steep in the tissues: the same fall lets much go",
  ],
  [
    "myoglobin, in muscle, has one place and nothing to shift:",
    "no S, and it lets go only where oxygen is very low",
  ],
];
const SHIFTED = [
  "hard work brings heat, acid and carbon dioxide, which favor",
  "the tense form: at the same pressure, more oxygen is let go",
] as const;
/** How many are full on average, to a tenth where it isn't whole. */
const average = (n: number): string => n.toFixed(1).replace(/\.0$/, "");
const written = (
  c: number,
  shift: number,
  n: number,
  form: number,
): Element[] => {
  const said = shift > 0.02 ? SHIFTED : SAID[Math.ceil(c - 0.05)]!;
  const two = c > LAST - 0.7;
  const relaxed = form > 0.5;
  return [
    word("title", said[0], [-7.45, 3.94], 0.38, "left"),
    word("titleToo", said[1], [-7.45, 3.47], 0.38, "left"),
    group(
      { key: "form" },
      two
        ? [
            word(
              "said",
              `hemoglobin: ${average(n)} of ${PLACES} full`,
              [MIDDLE[0], -0.88],
              0.3,
            ),
            word(
              "too",
              `myoglobin: ${average(myoglobinAt(pressureAt(c)))} of 1 full`,
              [MIDDLE[0], -3.02],
              0.3,
            ),
          ]
        : [
            word(
              "said",
              `${average(n)} of ${PLACES} places full, on average`,
              [MIDDLE[0], -2.86],
              0.32,
            ),
            word(
              "too",
              relaxed ? "relaxed form: strong grip" : "tense form: weak grip",
              [MIDDLE[0], -3.24],
              0.3,
            ),
          ],
    ),
  ];
};

// ----- The drawing ------------------------------------------------------------------------------------------------

export interface HemoglobinBuild {
  readonly course: number;
  readonly shift: number;
  readonly outline?: string | undefined;
}
const drawing = ({ course: c, shift }: HemoglobinBuild): Element[] => {
  const n = held(c, shift);
  const form = formOf(n, tenseAt(halfAt(shift)));
  return [
    ...looseOxygen(pressureAt(c)),
    molecule("hemoglobin", poseOf(c, form), n),
    ...myoglobin(c, pressureAt(c)),
    chart(c, shift),
    ...written(c, shift, n, form),
  ];
};
export const drawHemoglobinOxygen = (b: HemoglobinBuild): Element[] => [
  group(
    { key: "hemoglobinOxygen", trueColor: true, scaleWidth: true },
    lined(drawing(b), b.outline, ["hemoglobin", "myoglobin"], ["body"]),
  ),
];
export const HEMOGLOBIN_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.38, 7.6, 4.25,
];
/** Where a label for each part ends. */
export function hemoglobinAnchors({
  course: c,
  shift,
}: HemoglobinBuild): Record<string, Vec> {
  const n = held(c, shift);
  const p = pressureAt(c);
  const tense = tenseAt(halfAt(shift));
  const pose = poseOf(c, formOf(n, tense));
  const r = CHAIN * pose.size;
  const [first, turn] = chainAt(0, pose);
  const g = seatOf(first, turn, r, 1);
  // Behind the mark on the curve, clear of it.
  const along = p > BEGUN ? 0.4 * p : 50;
  const inFirst = onPlace(n, 0) >= 1;
  return {
    hemoglobin: put([-0.45 * r, 0], first, turn),
    chains: put([-0.45 * r, 0.3 * r], first, turn),
    ...(inFirst ? { boundOxygen: put([0, 0.78 * g.r], g.at, g.turn) } : {}),
    ...(p > 2 * EACH
      ? { looseOxygen: put([0, 0.078], loosePlace(0).at, loosePlace(0).turn) }
      : {}),
    ...(p > BEGUN || shift > 0
      ? { curve: onChart(along, fullAt(along, tense)) }
      : {}),
    ...(comparing(c, shift) > 0.5
      ? { flat: onChart(90, 0.6), steep: onChart(36, 0.38) }
      : {}),
    ...(shift > 0.4
      ? { atRest: onChart(62, fullAt(62, tenseAt(HALF.rest))) }
      : {}),
    ...(c > LAST - 0.5
      ? {
          myoglobin: [MYO[0] - 0.4, MYO[1]] as Vec,
          myoglobinCurve: onChart(1.5, myoglobinAt(1.5)),
        }
      : {}),
  };
}
const DRAWN: Readonly<Record<string, string>> = {
  curve: 'is drawn at "course" 1, as the oxygen pressure rises',
  boundOxygen: 'is drawn at "course" 1, the first place full',
  looseOxygen: 'is drawn at "course" 1, as the oxygen pressure rises',
  falls: 'is drawn at "course" 5, the lungs and the tissues compared',
  flat: 'is drawn at "course" 5, the lungs and the tissues compared',
  steep: 'is drawn at "course" 5, the lungs and the tissues compared',
  myoglobin: 'is drawn at "course" 6, beside hemoglobin',
  myoglobinCurve: 'is drawn at "course" 6, beside hemoglobin\'s',
  bridges: 'is drawn at "course" 0 to 2, in the tense form',
  atRest: 'is drawn with "shift": 1, the curve before it moved',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  shift: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): HemoglobinBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, no oxygen, to ${LAST}, myoglobin beside it, not ${p.course}`,
      "course",
    );
  }
  if (p.shift < 0 || p.shift > 1) {
    throw new RenderError(
      `"shift" goes from 0, at rest, to 1, in hard work, not ${p.shift}`,
      "shift",
    );
  }
  return {
    course: p.course,
    shift: p.shift,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const HemoglobinOxygen = component({
  describe:
    "Why hemoglobin's oxygen curve is S-shaped: one molecule filling its four places as the curve rises, lungs and tissues, myoglobin beside it, and the shift in hard work.",
  props,
  presets: "asset",
  render: (p: Props) => drawHemoglobinOxygen(buildOf(p)),
  anchors: (p: Props) => hemoglobinAnchors(buildOf(p)),
  bounds: () => HEMOGLOBIN_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawHemoglobinOxygen(buildOf(p)));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
