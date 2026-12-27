/**
 * Tooth: a lower first molar in its jaw, cut through from front to back,
 * with a cavity that grows from its groove to its nerve and the root canal
 * treatment that saves it (notebooks/anatomy.md, "a tooth cut open").
 *
 * Composed from published measurements, in millimeters by `MM`, and from
 * no scan. The roots' canals and the cementum are drawn wider than they
 * are, or they couldn't be seen.
 */

import { lined, part } from "./cell-draw.ts";
import {
  darker,
  dots,
  facets,
  ramp,
  ribbon,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is measured, in millimeters -------------------------------------------

/** Scene units to a millimeter. */
export const MM = 0.27;
/** The crown's height, the roots' length, and the crown's width, in men. */
export const CROWN = 7.6;
export const ROOT = 13.3;
export const WIDE = 12.6;
/** The enamel over a cusp, where it is thickest. */
export const ENAMEL = 2.5;

// ----- Where things are -----------------------------------------------------------
// From the middle of the tooth's neck: x across, y up.

/** A curve through a few points. */
function through(pts: readonly Vec[], per = 6): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [
      pts[Math.max(0, i - 1)]!,
      pts[i]!,
      pts[i + 1]!,
      pts[Math.min(pts.length - 1, i + 2)]!,
    ];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const at = (j: 0 | 1): number =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * t +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
          (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  out.push(pts.at(-1)!);
  return out;
}

const HALF = WIDE / 2;
/** The crown's outside, from its neck on the left over both cusps. */
export const CROWN_LINE = through([
  [-4.7, 0],
  [-5.8, 1.8],
  [-HALF, 3.8],
  [-5.3, 6],
  [-3.4, CROWN],
  [-1.5, 6.5],
  [0, 5.6],
  [1.5, 6.5],
  [3.4, CROWN - 0.15],
  [5.3, 6],
  [HALF, 3.8],
  [5.8, 1.8],
  [4.7, 0],
]);
/** The dentin's top, under the enamel: thickest over the cusps, none at the neck. */
export const DENTIN_LINE = through([
  [-4.7, 0],
  [-5.05, 1.7],
  [-4.9, 3.3],
  [-4.3, 4.4],
  [-3.4, CROWN - ENAMEL],
  [-1.7, 4.55],
  [0, 3.9],
  [1.7, 4.55],
  [3.4, CROWN - 0.15 - ENAMEL],
  [4.3, 4.4],
  [4.9, 3.3],
  [5.05, 1.7],
  [4.7, 0],
]);
/** How high the chewing side is, over its groove and up to the cusps. */
function surfaceAt(x: number): number {
  const i = CROWN_LINE.findIndex(
    (p, k) =>
      p[0] <= x && x <= (CROWN_LINE[k + 1]?.[0] ?? -Infinity) && p[1] > 5,
  );
  const [a, b] = [CROWN_LINE[i]!, CROWN_LINE[i + 1]!];
  return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
}
const TIPS: readonly [Vec, Vec] = [
  [-4.1, -ROOT],
  [3.7, -ROOT + 0.5],
];
/** The roots, from the neck on the right, round both and back. */
export const ROOTS_LINE = through([
  [4.7, 0],
  [4.75, -3],
  [4.7, -7],
  [4.45, -10.6],
  TIPS[1],
  [2.6, -11],
  [1.8, -7.5],
  [1.2, -4.6],
  [0, -3.4],
  [-1.2, -4.6],
  [-1.9, -7.6],
  [-2.8, -11.2],
  TIPS[0],
  [-4.9, -11],
  [-5, -7],
  [-4.85, -3],
  [-4.7, 0],
]);
/** The ligament's middle: outside the root, between its cementum and the bone. */
const LIGAMENT: readonly Vec[] = ROOTS_LINE.slice(6, -6).map((p, i): Vec => {
  const [a, b] = [ROOTS_LINE[i + 5]!, ROOTS_LINE[i + 7]!];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const k = 0.31 / Math.hypot(dx, dy);
  return [p[0] - dy * k, p[1] + dx * k];
});
/** The middle of each canal, from the chamber to its root's tip. */
export const CANALS: readonly Vec[][] = [
  through([[-2.5, 0], [-3.2, -4], [-3.7, -8.6], TIPS[0]]),
  through([[2.5, 0], [3.1, -4], [3.5, -8.4], TIPS[1]]),
];
/** The pulp's chamber, with a horn toward each cusp. */
export const CHAMBER = through([
  [-3.1, -0.6],
  [-3.3, 1],
  [-3.1, 2.7],
  [-2.2, 1.9],
  [0, 1.6],
  [2.2, 1.9],
  [3.1, 2.7],
  [3.3, 1],
  [3.1, -0.6],
  [1.4, -1.2],
  [0, -1.35],
  [-1.4, -1.2],
  [-3.1, -0.6],
]);

// ----- A cavity, and what is done -------------------------------------------------

/** What each count of `decay` is. */
export const DECAY_STEPS: readonly string[] = [
  "a sound tooth",
  "acid has eaten through the enamel at the groove: nothing is felt",
  "the softer dentin goes faster, and the hole spreads under the enamel",
  "the hole has reached the pulp, which swells and hurts",
  "the pulp has died, and the infection is out past the roots' tips",
];
/** What each count of `treat` is. */
export const TREAT_STEPS: readonly string[] = [
  "untreated",
  "the decay is drilled away and the pulp's chamber opened",
  "the pulp is taken out and its canals are cleaned",
  "the canals are filled with a rubber, and the opening closed",
  "a crown covers the tooth",
];

export const HUES = {
  bone: "#e8dcc2",
  grain: "#cdbb97",
  gum: "#e08f8a",
  ligament: "#c9655a",
  cementum: "#c9b27c",
  dentin: "#f0d48a",
  enamel: "#f6f3ea",
  pulp: "#e5737b",
  sore: "#c8203a",
  dead: "#7d6a63",
  nerve: "#f2c14e",
  artery: "#d64545",
  vein: "#4a6fc0",
  decay: "#5a3b22",
  pus: "#b8b04a",
  empty: "#2c2a33",
  filler: "#e88ab0",
  cover: "#a9b4c4",
  plug: "#76849b",
  ink: "#4b4034",
} as const;

const u2 = ([x, y]: Vec): Vec => [x * MM, y * MM];
const all = (pts: readonly Vec[]): Vec[] => pts.map(u2);

export interface ToothBuild {
  readonly decay: number;
  readonly treat: number;
  readonly scaleBar: boolean;
  readonly outline?: string | undefined;
}

const LEFT = -10.5;
const RIGHT = 10.5;
const LOW = -18.5;
/** Where the bone ends, and the gum over it, beside the neck. */
const CREST = -2;
const GUM = 1.1;
/** How far above the tooth its new crown starts. */
const DROP = 2;

/** The line between two, by t: a hole as it grows, a pulp as it dies. */
const between = (a: string, b: string, t: number, key: string, d: Vec[][]) =>
  [
    facets(d, a, { key }),
    ...(t > 0.01 ? [facets(d, b, { key: `${key}Turned`, opacity: t })] : []),
  ] as Element[];

/** How deep the hole goes at each count, and how wide, in the dentin and the enamel. */
function holeAt(decay: number): { deep: number; wide: number; gap: number } {
  const d = [0, 1.75, 3, 4.15, 4.4];
  const w = [0, 0.55, 1.9, 2.5, 2.8];
  const g = [0, 0.45, 0.8, 1.15, 1.4];
  const i = Math.min(3, Math.floor(decay));
  const t = decay - i;
  return {
    deep: lerp(d[i]!, d[i + 1]!, t),
    wide: lerp(w[i]!, w[i + 1]!, t),
    gap: lerp(g[i]!, g[i + 1]!, t),
  };
}

/** The groove's floor, where the decay starts. */
const TOP = 5.6;
/** The decay at each count, in millimeters: narrow through the enamel, wide in the softer dentin. */
export function decayedAt(decay: number): Vec[] {
  const neck = 1.75;
  const hole = holeAt(decay);
  const floor = TOP - hole.deep;
  if (hole.deep <= neck) {
    return [
      [-hole.gap, surfaceAt(-hole.gap)],
      [0, TOP],
      [hole.gap, surfaceAt(hole.gap)],
      [0.12, floor],
      [-0.12, floor],
    ];
  }
  const side = (s: number): Vec[] => [
    [s * hole.gap, surfaceAt(s * hole.gap)],
    [s * hole.gap * 0.8, TOP - neck + 0.1],
    [s * hole.wide, TOP - neck - 0.25],
    [s * hole.wide * 0.8, lerp(TOP - neck, floor, 0.7)],
    [s * 0.5, floor],
  ];
  return [[0, TOP], ...side(-1), ...side(1).toReversed()];
}

function drawing(b: ToothBuild): {
  els: Element[];
  anchors: Record<string, Vec>;
} {
  const [drilled, emptied, filled, covered] = [0, 1, 2, 3].map((k) =>
    clamp(b.treat - k),
  ) as [number, number, number, number];

  const sore = ramp(b.decay, 2.2, 3) * (1 - ramp(b.decay, 3.1, 3.9));
  const dead = ramp(b.decay, 3.1, 3.9);
  const abscess = ramp(b.decay, 3.2, 4) * (1 - ramp(b.treat, 2.2, 4));

  // The opening drilled: as wide as the decay was, straight down to the pulp.
  const w = 2.15;
  const opening = (to: number): Vec[] => [
    ...Array.from({ length: 9 }, (_, i): Vec => {
      const x = lerp(-w - 0.3, w + 0.3, i / 8);
      return [x, surfaceAt(x)];
    }),
    [w, to],
    [-w, to],
  ];
  const floorOf = lerp(TOP - 0.1, 1.4, drilled);

  const canal = (line: readonly Vec[], k = 1): Vec[] =>
    ribbon(line, (u) => k * lerp(0.5, 0.16, u));
  const pulpShape = [all(CHAMBER), ...CANALS.map((c) => all(canal(c)))];
  /** What is left of the pulp goes from the top down. */
  const left = 1 - emptied;

  const grains = Array.from(
    { length: 170 },
    (_, i): [number, number, number] => {
      const r = (k: number): number => {
        const x = libm.sin(i * 12.9898 + k * 78.233) * 43758.5453;
        return x - Math.floor(x);
      };
      return [
        lerp(LEFT, RIGHT, r(1)),
        lerp(LOW, CREST - 0.6, r(2)),
        0.08 + 0.1 * r(3),
      ];
    },
  ).filter(
    ([x, y]) =>
      (Math.abs(Math.abs(x) - 3.6) > 2.2 || y < -ROOT - 1.4) &&
      Math.abs(x) < RIGHT - 0.3 &&
      (y > -14 || x < 4.6),
  );

  const cord = (dx: number, s: 0 | 1): Vec[] =>
    through([
      [TIPS[s][0] + dx, TIPS[s][1] + 0.4],
      [TIPS[s][0] + dx * 1.2, -15],
      [TIPS[s][0] + dx + (s === 0 ? 0.6 : -0.6), -16.6],
    ]);
  const main = (y: number): Vec[] => [
    [LEFT + 0.2, y],
    [0, y],
    [RIGHT - 0.2, y],
  ];
  const round: Vec[] = [...CROWN_LINE, ...ROOTS_LINE.slice(1)];
  const crownOver = CROWN_LINE.map(([x, y]): Vec => {
    // Over the cusps and down to the gum, which it meets at the tooth.
    const k =
      1 + (0.9 * ramp(y, 0.6, 2.4)) / Math.max(1, Math.hypot(x, y - 2.5));
    return [x * k, 2.5 + (y - 2.5) * k];
  });

  return {
    els: [
      ...part("bone", [
        facets(
          [
            all([
              [LEFT, LOW],
              [RIGHT, LOW],
              [RIGHT, CREST],
              [5.4, CREST + 0.25],
              [-5.5, CREST + 0.25],
              [LEFT, CREST],
            ]),
          ],
          HUES.bone,
          { key: "bed" },
        ),
        dots(
          grains.map(([x, y, r]) => [x * MM, y * MM, r * MM] as const),
          HUES.grain,
          { key: "grain" },
        ),
      ]),
      ...part("gum", [
        facets(
          [-1, 1].map((s) =>
            all([
              [s * RIGHT, CREST - 0.1],
              ...through([
                [s * RIGHT, GUM - 0.4],
                [s * 8.4, GUM - 0.1],
                [s * 6.6, GUM],
                [s * 5.5, GUM - 0.2],
                [s * 4.9, 0.1],
              ]),
              [s * 4.4, -0.6],
              [s * 4.4, CREST - 0.1],
            ]),
          ),
          HUES.gum,
        ),
      ]),
      ...part("ligament", [strokes([all(LIGAMENT)], HUES.ligament, 0.36 * MM)]),
      ...part("nerve", [
        strokes(
          [main(-16.6), cord(0, 0), cord(0, 1)].map(all),
          HUES.nerve,
          0.42 * MM,
        ),
      ]),
      ...part("bloodVessels", [
        strokes(
          [main(-17.3), cord(-0.3, 0), cord(-0.3, 1)].map(all),
          HUES.artery,
          0.22 * MM,
          { key: "artery" },
        ),
        strokes(
          [main(-17.8), cord(0.3, 0), cord(0.3, 1)].map(all),
          HUES.vein,
          0.22 * MM,
          { key: "vein" },
        ),
      ]),
      ...part(
        "abscess",
        abscess <= 0.01
          ? []
          : [
              dots(
                TIPS.map(
                  ([x, y]) =>
                    [x * MM, (y - 0.5) * MM, 1.5 * abscess * MM] as const,
                ),
                HUES.pus,
              ),
            ],
      ),
      ...part("dentin", [
        facets([all([...DENTIN_LINE, ...ROOTS_LINE.slice(1)])], HUES.dentin, {
          key: "dentin",
        }),
      ]),
      ...part("cementum", [
        strokes([all(ROOTS_LINE)], HUES.cementum, 0.3 * MM),
      ]),
      ...part("enamel", [
        facets(
          [all([...CROWN_LINE, ...DENTIN_LINE.toReversed()])],
          HUES.enamel,
        ),
        ...(covered < 0.99
          ? [
              strokes([all(CROWN_LINE)], darker(HUES.enamel, 0.16), 0.1 * MM, {
                key: "edge",
              }),
            ]
          : []),
      ]),
      ...part(
        "pulp",
        left <= 0.01
          ? []
          : [
              ...between(HUES.pulp, HUES.sore, sore, "flesh", pulpShape),
              ...(dead > 0.01
                ? [facets(pulpShape, HUES.dead, { key: "dead", opacity: dead })]
                : []),
            ],
        left,
      ),
      ...part(
        "cleanCanals",
        emptied <= 0.01 || filled >= 0.99
          ? []
          : [facets(pulpShape, HUES.empty)],
        emptied * (1 - filled),
      ),
      ...part(
        "filling",
        filled <= 0.01
          ? []
          : [facets(pulpShape, HUES.filler, { key: "rubber" })],
        filled,
      ),
      ...part(
        "decay",
        b.decay <= 0.01 || drilled >= 0.99
          ? []
          : [soft([all(decayedAt(b.decay))], HUES.decay)],
        1 - drilled,
      ),
      ...part(
        "opening",
        drilled <= 0.01 || filled >= 0.99
          ? []
          : [facets([all(opening(floorOf))], HUES.empty)],
        1 - filled,
      ),
      ...part(
        "plug",
        filled <= 0.01 ? [] : [facets([all(opening(1.4))], HUES.plug)],
        filled,
      ),
      ...part(
        "crown",
        covered <= 0.01
          ? []
          : [
              facets(
                [
                  all([...crownOver, ...CROWN_LINE.toReversed()]).map(
                    ([x, y]): Vec => [x, y + (1 - covered) * DROP * MM],
                  ),
                ],
                HUES.cover,
              ),
            ],
        ramp(covered, 0, 0.4),
      ),
      ...(b.scaleBar
        ? part("scaleBar", [
            strokes(
              [
                all([
                  [5.1, -15],
                  [7.6, -15],
                  [10.1, -15],
                ]),
              ],
              HUES.ink,
              0.045,
            ),
            text("5 mm", {
              at: u2([7.6, -14.5]),
              size: 0.24,
              fill: HUES.ink,
              align: "center",
            }),
          ])
        : []),
    ],
    anchors: {
      groove: u2([0, TOP]),
      chamber: u2([0, 0.2]),
      rootTip: u2(TIPS[0]),
      neck: u2([-4.7, 0]),
      outside: u2(round[Math.floor(CROWN_LINE.length / 4)]!),
    },
  };
}

export const drawTooth = (b: ToothBuild): Element[] => [
  group(
    { key: "tooth", trueColor: true, scaleWidth: true },
    lined(
      drawing(b).els,
      b.outline,
      ["bone", "gum", "enamel", "crown"],
      ["dentin"],
    ),
  ),
];

export const TOOTH_BOUNDS: readonly [number, number, number, number] = [
  LEFT * MM,
  LOW * MM,
  RIGHT * MM,
  (CROWN + 0.9 + DROP) * MM,
];

// ----- The component --------------------------------------------------------------

const props = z.object({
  /** A tooth by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** A cavity, from 0, sound, to 4, past the roots (DECAY_STEPS). */
  decay: z.number().default(0),
  /** The root canal treatment, from 0, none, to 4, crowned (TREAT_STEPS). */
  treat: z.number().default(0),
  scaleBar: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): ToothBuild {
  if (p.decay < 0 || p.decay > 4) {
    throw new RenderError(
      `"decay" counts a cavity's stages, from 0, a sound tooth, to 4, infected past the roots, not ${p.decay}`,
      "decay",
    );
  }
  if (p.treat < 0 || p.treat > 4) {
    throw new RenderError(
      `"treat" counts a root canal treatment, from 0, none, to 4, crowned, not ${p.treat}`,
      "treat",
    );
  }
  return {
    decay: p.decay,
    treat: p.treat,
    scaleBar: p.scaleBar,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const toothBuild = (given: Record<string, unknown>): ToothBuild =>
  buildOf(props.parse(given));

export const Tooth = component({
  describe:
    "A lower molar cut open in its jaw, composed from measurements. The enamel, the dentin, the pulp and its canals, the gum and the bone; a cavity that grows to the nerve, and the root canal treatment that saves the tooth.",
  props,
  presets: "asset",
  render: (p: Props) => drawTooth(buildOf(p)),
  anchors: (p: Props) => drawing(buildOf(p)).anchors,
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const why: Record<string, string> = {
      decay: `the tooth is sound, or drilled: give "decay": 1 or more and "treat": 0`,
      abscess: `the infection hasn't come past the roots: give "decay": 4`,
      pulp: `it has been taken out: give "treat": 0 or 1`,
      opening: `the tooth isn't open: give "treat": 1 or 2`,
      cleanCanals: `the pulp is in them, or the filling: give "treat": 2`,
      filling: `the canals aren't filled: give "treat": 3`,
      plug: `the opening isn't closed: give "treat": 3`,
      crown: `there is none yet: give "treat": 4`,
      scaleBar: `it is left out: give "scaleBar": true`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: () => TOOTH_BOUNDS,
});
