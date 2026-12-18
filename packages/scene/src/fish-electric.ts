/**
 * How an electric eel makes electricity (notebooks/assets.md, "Five
 * fish, and the one thing each is asked about"): its three electric
 * organs, seen through its side, the current a shock sends through the
 * water, and a few of the thousands of cells that make it, up close.
 *
 * Every view runs on `shock`, a count of pulses, at rest on whole
 * numbers: the signal goes down the cord, the cells fire at once, and
 * they are ready again.
 */

import { painted, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, path, polygon } from "./draw.ts";
import type { BodyFrame } from "./fish-parts.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

const PEN = 0.016;
const SPARK = "#f2b705";
const ORGAN = "#c8b4d9";
const CORD = "#e9d27a";

/** A pulse: how far down the cord the signal is, and how hard the cells fire. */
export interface Pulse {
  readonly signal: number;
  readonly fire: number;
}

export function pulseAt(shocks: number): Pulse {
  const p = cycle(shocks).phase;
  return {
    signal: p === 0 ? 0 : clamp(p / 0.3),
    fire: smoothstep((p - 0.3) / 0.12) * (1 - smoothstep((p - 0.62) / 0.26)),
  };
}

// ----- The organs, through its side ---------------------------------------------------

/** Where each organ lies: along the body, and between which heights. */
const ORGANS = {
  electricOrgan: [0.235, 0.8, -0.2, 0.36],
  sachsOrgan: [0.815, 0.965, -0.2, 0.36],
  huntersOrgan: [0.235, 0.93, -0.62, -0.28],
} as const;

/** A band of the body from `t0` to `t1`, between two heights of it, its ends round. */
function band(
  f: BodyFrame,
  t0: number,
  t1: number,
  k0: number,
  k1: number,
): Vec[] {
  const n = 30;
  const km = (k0 + k1) / 2;
  const at = (u: number, k: number): Vec => {
    const round = Math.min(1, Math.min(u, 1 - u) / 0.04);
    const r = Math.sqrt(1 - (1 - round) * (1 - round));
    return f.at(lerp(t0, t1, u), km + (k - km) * lerp(0.35, 1, r));
  };
  return [
    ...Array.from({ length: n + 1 }, (_, i) => at(i / n, k1)),
    ...Array.from({ length: n + 1 }, (_, i) => at(1 - i / n, k0)),
  ];
}

/** Its inside, drawn on its side as if the skin were cut away. */
export function drawOrgans(
  f: BodyFrame,
  shock: number,
  flesh: string,
  outline: string | undefined,
): Element {
  const { signal, fire } = pulseAt(shock);
  const fill = painted(outline);
  const lit = (c: string, k = 1): string => mix(c, SPARK, 0.8 * fire * k);
  const organ = (
    key: keyof typeof ORGANS,
    color: string,
    plates: number,
    strong: number,
  ): Element => {
    const [t0, t1, k0, k1] = ORGANS[key];
    const c = lit(color, strong);
    return group({ key }, [
      path(P.smooth(band(f, t0, t1, k0, k1), true), {
        key: "shape",
        ...fill(c),
      }),
      // The stacks of cells, each far too thin to draw.
      path(
        Array.from({ length: plates }, (_, i) => {
          const t = lerp(t0, t1, (i + 1) / (plates + 1));
          return P.polyline([f.at(t, k0 + 0.05), f.at(t, k1 - 0.05)]);
        }).flat(),
        {
          key: "stacks",
          color: toned(c, -0.14),
          width: 0,
          pen: PEN * 0.7,
        },
      ),
    ]);
  };
  const cord = Array.from({ length: 31 }, (_, i) =>
    f.at(lerp(0.05, 0.97, i / 30), 0.64),
  );
  const run = f.at(lerp(0.05, 0.97, signal), 0.64);
  return group({ key: "inside" }, [
    path(P.polyline(band(f, 0.03, 0.985, -0.84, 0.86), true), {
      key: "flesh",
      fill: flesh,
      stroke: null,
    }),
    group({ key: "vitalOrgans" }, [
      path(P.smooth(band(f, 0.095, 0.215, -0.74, 0.34), true), {
        key: "shape",
        ...fill("#b9705f"),
      }),
      path(P.smooth(band(f, 0.1, 0.13, -0.5, -0.05), true), {
        key: "heart",
        fill: "#a3262c",
        stroke: null,
      }),
      path(P.smooth(band(f, 0.136, 0.168, -0.62, 0.16), true), {
        key: "liver",
        fill: "#7d3a2c",
        stroke: null,
      }),
    ]),
    path(P.smooth(cord), {
      key: "spinalCord",
      color: CORD,
      width: 0.008 * f.S,
      cap: "round",
    }),
    path(P.smooth(band(f, 0.035, 0.07, 0.3, 0.84), true), {
      key: "brain",
      fill: "#e7aea0",
      stroke: null,
    }),
    organ("electricOrgan", ORGAN, 46, 1),
    organ("huntersOrgan", mix(ORGAN, "#7fa8c9", 0.5), 54, 1),
    organ("sachsOrgan", mix(ORGAN, "#e59bb0", 0.5), 12, 0.35),
    ...(signal > 0 && signal < 1
      ? [
          circle(0.011 * f.S, {
            key: "signal",
            at: run,
            fill: SPARK,
            stroke: null,
          }),
        ]
      : []),
  ]);
}

// ----- The current through the water ------------------------------------------------------

/** How far off its body the current is drawn, over its length. */
export const FIELD = 0.17;

/**
 * The current a shock drives: out at the head, the positive end, round
 * through the water, and in at the tail.
 */
export function drawField(f: BodyFrame, shock: number): Element[] {
  const { fire } = pulseAt(shock);
  if (fire <= 0) {
    return [];
  }
  const p = cycle(shock).phase;
  const [head, tail] = [f.at(0.03, 0), f.at(0.96, 0)];
  const mid: Vec = [(head[0] + tail[0]) / 2, (head[1] + tail[1]) / 2];
  const half = (head[0] - tail[0]) / 2;
  const out: Element[] = [];
  for (const side of [1, -1] as const) {
    [0.5, 0.75, 1].forEach((far, i) => {
      const loop = (u: number): Vec => {
        const a = Math.PI * u;
        return [
          mid[0] + (half + 0.02 * f.S * far) * libm.cos(a),
          mid[1] + side * FIELD * f.S * far * libm.pow(libm.sin(a), 0.55),
        ];
      };
      const name = `${side > 0 ? "above" : "below"}${i}`;
      out.push(
        path(P.polyline(Array.from({ length: 41 }, (_, j) => loop(j / 40))), {
          key: name,
          color: SPARK,
          width: 0,
          pen: PEN * (1.9 - 0.4 * i),
          opacity: 0.85 - 0.2 * i,
          cap: "round",
        }),
      );
      // Chevrons, the way the current goes.
      [0.2, 0.5, 0.8].forEach((u0, j) => {
        const u = clamp(u0 + 0.14 * (p - 0.5));
        const at = loop(u);
        const [a, z] = [loop(u - 0.01), loop(u + 0.01)];
        const m = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
        const [dx, dy] = [(z[0] - a[0]) / m, (z[1] - a[1]) / m];
        const h = 0.013 * f.S;
        out.push(
          polygon(
            [
              [at[0] + dx * h, at[1] + dy * h],
              [at[0] - dx * h - dy * h * 0.8, at[1] - dy * h + dx * h * 0.8],
              [at[0] - dx * h + dy * h * 0.8, at[1] - dy * h - dx * h * 0.8],
            ],
            { key: `${name}way${j}`, fill: SPARK, stroke: null },
          ),
        );
      });
    });
  }
  return [group({ key: "current", opacity: fire }, out)];
}

// ----- The cells, up close --------------------------------------------------------------------

export const ORGAN_BOUNDS: readonly [number, number, number, number] = [
  -1.62, -1.06, 1.62, 1.62,
];
/** How many cells are drawn, of about 6,000 in a row. */
export const CELLS = 5;
const PITCH = 0.56;
const THICK = 0.28;
const LOW = -0.56;
const HIGH = 0.56;

const sign = (key: string, at: Vec, plus: boolean, color: string): Element => {
  const r = 0.045;
  return path(
    [
      ...P.polyline([
        [at[0] - r, at[1]],
        [at[0] + r, at[1]],
      ]),
      ...(plus
        ? P.polyline([
            [at[0], at[1] - r],
            [at[0], at[1] + r],
          ])
        : []),
    ],
    { key, color, width: 0, pen: PEN * 2, cap: "round" },
  );
};

/**
 * Cells of the main organ in their row, the tail to the left and the
 * head to the right. A nerve ends on the tail side of each. At rest the
 * two sides are alike and cancel. Fired, sodium goes in by the nerve's
 * side alone, that side turns over, and each is a little battery, all
 * facing one way; the line above adds them up, from the tail to the head.
 */
export function drawCells(
  shock: number,
  outline: string | undefined,
): Element[] {
  const { signal, fire } = pulseAt(shock);
  const fill = painted(outline);
  const body = mix(ORGAN, SPARK, 0.5 * fire);
  // Between the two grounds, so a sign shows on either.
  const ink = toned(ORGAN, -0.2);
  const turned = fire > 0.5;
  const cells: Element[] = [];
  const nerves: Element[] = [];
  const sodium: Element[] = [];
  const charges: Element[] = [];
  for (let i = 0; i < CELLS; i++) {
    const x = (i - (CELLS - 1) / 2) * PITCH;
    const [back, front] = [x - THICK / 2, x + THICK / 2];
    // Smooth where the nerve ends, folded on the side toward the head.
    const folds = Array.from({ length: 25 }, (_, j): Vec => [
      front + (j % 2 === 0 ? 0 : 0.045),
      lerp(LOW + 0.03, HIGH - 0.03, j / 24),
    ]);
    cells.push(
      path(P.polyline([[back, HIGH], [back, LOW], ...folds], true), {
        key: `cell${i}`,
        ...fill(body),
      }),
    );
    nerves.push(
      path(
        [-0.3, 0.02, 0.34].flatMap((y) =>
          P.smooth([
            [back - 0.17, -0.86],
            [back - 0.17, y - 0.16],
            [back - 0.03, y],
          ]),
        ),
        {
          key: `branch${i}`,
          color: mix(CORD, SPARK, signal > 0 && fire < 1 ? signal : 0),
          width: 0.024,
          cap: "round",
        },
      ),
      ...[-0.3, 0.02, 0.34].map((y, j) =>
        circle(0.032, {
          key: `end${i}x${j}`,
          at: [back - 0.028, y],
          fill: toned(CORD, -0.06),
          stroke: null,
        }),
      ),
    );
    [-0.44, -0.14, 0.18, 0.48].forEach((y, j) =>
      sodium.push(
        circle(0.025, {
          key: `na${i}x${j}`,
          at: [lerp(back - 0.075, back + 0.07, fire), y],
          fill: "#e07a2f",
          stroke: null,
        }),
      ),
    );
    // The charge each side of each face: the tail side turns over.
    const y = HIGH + 0.085;
    charges.push(
      sign(`outBack${i}`, [back - 0.05, y], !turned, ink),
      sign(`inBack${i}`, [back + 0.055, y], turned, ink),
      sign(`inFront${i}`, [front - 0.055, y], false, ink),
      sign(`outFront${i}`, [front + 0.05, y], true, ink),
    );
  }
  // The voltage along the row: flat, or a step up over every cell.
  const step = (0.62 / CELLS) * fire;
  const steps: Vec[] = [[-1.52, 0.86]];
  for (let i = 0; i < CELLS; i++) {
    const x = (i - (CELLS - 1) / 2) * PITCH;
    steps.push(
      [x - THICK / 2, 0.86 + i * step],
      [x + THICK / 2, 0.86 + (i + 1) * step],
    );
  }
  steps.push([1.52, 0.86 + CELLS * step]);
  return [
    group({ key: "nerve" }, [
      path(
        P.polyline([
          [-1.52, -0.86],
          [1.52, -0.86],
        ]),
        {
          key: "trunk",
          color: CORD,
          width: 0.05,
          cap: "round",
        },
      ),
      ...nerves,
      ...(signal > 0 && signal < 1
        ? [
            circle(0.05, {
              key: "signal",
              at: [lerp(1.5, -1.5, signal), -0.86],
              fill: SPARK,
              stroke: null,
            }),
          ]
        : []),
    ]),
    group({ key: "electrocyte" }, cells),
    group({ key: "sodium" }, sodium),
    group({ key: "charge" }, charges),
    group({ key: "voltage" }, [
      path(P.polyline(steps), {
        key: "line",
        color: toned(SPARK, -0.06),
        width: 0.035,
        cap: "round",
        join: "round",
      }),
    ]),
  ];
}
