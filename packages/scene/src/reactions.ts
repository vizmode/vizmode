/**
 * Chemical reactions, acids and bases (notebooks/assets.md, "Chemical
 * reactions, acids and bases"): methane burning, atom by atom; what it
 * costs to break bonds and what making them gives back; the hill between,
 * and what a catalyst does to it; what makes a reaction faster; what acids
 * and bases do, and the pH scale; rust; baking soda and vinegar; a
 * reaction that goes both ways; and how to keep safe.
 *
 * "shows" picks the picture, and "step" goes through it. "t", in seconds,
 * moves flames and bubbles.
 *
 * In every reaction the atoms are one list (`BURNS`, `RUSTS`, `FIZZES`),
 * each with a place for each step. None is made or lost because there is
 * nowhere else for one to come from or go.
 */

import type { Puff, Tones } from "./atom-art.ts";
import {
  ATOM,
  glow,
  signs,
  sphere,
  spheres,
  windowOn,
  windowRim,
} from "./atom-art.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, ramp } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";
import type { Thing } from "./reaction-art.ts";
import {
  bubbles,
  drop,
  eye,
  gasRing,
  match,
  nail,
  panOver,
  sodaBottle,
  thing,
  tumbler,
} from "./reaction-art.ts";
import { drawnKeys } from "./unseen.ts";

export const REACTION_VIEWS = [
  "burn",
  "energy",
  "hill",
  "speed",
  "acids",
  "scale",
  "rust",
  "fizz",
  "bothWays",
  "safety",
] as const;
export type ReactionView = (typeof REACTION_VIEWS)[number];
export const LAST: Readonly<Record<ReactionView, number>> = {
  burn: 3,
  energy: 3,
  hill: 3,
  speed: 3,
  acids: 3,
  scale: 2,
  rust: 2,
  fizz: 2,
  bothWays: 1,
  safety: 0,
};
export interface ReactionsBuild {
  readonly shows: ReactionView;
  readonly step: number;
  /** Seconds, for what wavers and rises. */
  readonly t?: number | undefined;
  readonly outline?: string | undefined;
}

// ----- Numbers ---------------------------------------------------------------------------------------------

/** What it takes to make each from its elements, in kilojoules a mole: CODATA's key values. */
const MAKES = {
  H: 217.998,
  C: 716.68,
  O: 249.18,
  CO2: -393.51,
  steam: -241.826,
  water: -285.83,
  OH: -230.015,
  HCO3: -689.93,
} as const;
/** To take all four hydrogens off a methane: Purdue's 1662.09. */
const METHANE_APART = 1662.09;
const O2_APART = 2 * MAKES.O;
const STEAM_APART = 2 * MAKES.H + MAKES.O - MAKES.steam;
const CO2_APART = MAKES.C + 2 * MAKES.O - MAKES.CO2;
/** Kilojoules to take the old apart, and given back as the new is made. */
export const ENERGY = {
  burning: {
    broken: METHANE_APART + 2 * O2_APART,
    made: CO2_APART + 2 * STEAM_APART,
  },
  splitting: {
    broken: 2 * STEAM_APART,
    made: 2 * 2 * MAKES.H + O2_APART,
  },
} as const;
/** An acid and a base in water, and the acid with baking soda's own ion. */
export const NEUTRAL_HEAT = MAKES.water - MAKES.OH;
export const FIZZ_HEAT = MAKES.CO2 + MAKES.water - MAKES.HCO3;
/** Hydrogen peroxide falling apart: its hill alone, with platinum, with catalase, and where it ends. */
export const HILLS = {
  alone: 75,
  platinum: 49,
  catalase: 8,
  ends: -98,
} as const;
/** What stands on the scale, and where. */
export const ON_SCALE: readonly (readonly [Thing, number, string])[] = [
  ["battery", 1, "battery acid"],
  ["lemon", 2, "lemon juice"],
  ["vinegar", 3, "vinegar"],
  ["cola", 4, "cola"],
  ["coffee", 5, "coffee"],
  ["milk", 6, "milk"],
  ["water", 7, "pure water"],
  ["soda", 8, "baking soda"],
  ["soap", 10, "soap"],
  ["ammonia", 12, "ammonia"],
  ["lye", 13, "drain cleaner"],
];

// ----- Colors and words -------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  head: "#c65a2c",
  night: "#131c29",
  nightLow: "#1d2a3d",
  rim: "#56657a",
  /** Words on the dark. */
  pale: "#dbe4ef",
  dim: "#9fb0c4",
  spends: "#f0a63c",
  gives: "#ff7a59",
  lower: "#57c7b4",
  lowest: "#a8d86a",
  acid: "#e2574c",
  base: "#4a86d8",
  between: "#9a6fb8",
  gold: "#f2c14b",
  danger: "#b3352c",
  card: "#f3f1ec",
} as const;
const BEHIND = { container: false } as const;
type Side = "left" | "center" | "right";
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.42, "left"),
  word("subtitle", line, [-7.45, 3.37], 0.29, "left"),
];
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  color: string = HUE.said,
  size = 0.26,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.38], size, align, color),
  );
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with step `n` and stays. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : ramp(step, n - 0.6, n - 0.15);
/** How plain something is that is there only at step `n`. */
const turn = (step: number, n: number): number =>
  (n === 0 ? 1 : ramp(step, n - 0.7, n - 0.35)) *
  (1 - ramp(step, n + 0.05, n + 0.3));
/** The dark the pictures are drawn on. */
const STAGE = { x0: -7.45, x1: 7.45, y0: -1.25, y1: 3.0 } as const;
const INSIDE: Box = [STAGE.x0, STAGE.y0, STAGE.x1, STAGE.y1];
const stage = (): Element =>
  group({ key: "stage" }, [
    path(P.rect(STAGE.x0, STAGE.y0, 14.9, STAGE.y1 - STAGE.y0, 0), {
      key: "dark",
      fill: linear(
        [0, STAGE.y0],
        [0, STAGE.y1],
        [
          [0, HUE.nightLow],
          [0.5, HUE.night],
          [1, HUE.night],
        ],
      ),
      stroke: null,
    }),
    path(P.polyline(box(STAGE.x0, STAGE.y0, STAGE.x1, STAGE.y1), true), {
      key: "stageRim",
      fill: null,
      stroke: HUE.rim,
      width: 0.03,
    }),
  ]);
interface Said {
  readonly head: string;
  readonly says: readonly string[];
  readonly hue?: string;
}
/** Three short notes under the picture. */
const notes = (all: readonly Said[]): Element =>
  group(
    { key: "notes" },
    all.flatMap((n, i) => {
      const x = -7.45 + i * 5.05;
      return [
        facets([box(x, -1.58, x + 4.75, -1.52)], n.hue ?? HUE.said, {
          key: `over${i}`,
        }),
        word(`head${i}`, n.head, [x, -1.98], 0.31, "left", n.hue ?? HUE.said),
        ...small(`note${i}`, n.says, [x, -2.38], "left", HUE.said, 0.255),
      ];
    }),
  );
const arrow = (
  key: string,
  from: Vec,
  to: Vec,
  width: number,
  color: string,
): Element => {
  const d = Math.max(1e-6, Math.hypot(to[0] - from[0], to[1] - from[1]));
  const [ux, uy] = [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
  const head = Math.min(d, 1.5 * width);
  const put = (along: number, across: number): Vec => [
    from[0] + along * ux - across * uy,
    from[1] + along * uy + across * ux,
  ];
  const [w, neck] = [0.5 * width, d - head];
  return facets(
    [
      [
        put(0, w),
        put(neck, w),
        put(neck, 2.1 * w),
        put(d, 0),
        put(neck, -2.1 * w),
        put(neck, -w),
        put(0, -w),
      ],
    ],
    color,
    { key },
  );
};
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

// ----- Atoms -----------------------------------------------------------------------------------------------------

type Kind = "hydrogen" | "carbon" | "oxygen" | "iron" | "sodium";
const WIDE: Readonly<Record<Kind, number>> = {
  hydrogen: 0.24,
  carbon: 0.4,
  oxygen: 0.34,
  iron: 0.4,
  sodium: 0.36,
};
const turned = ([x, y]: Vec, a: number): Vec => {
  const [c, s] = [libm.cos(a * TAU), libm.sin(a * TAU)];
  return [x * c - y * s, x * s + y * c];
};
/** Where the atoms of a molecule sit about its middle, in the order of its formula here. */
const SHAPES = {
  /** C, then four H. */
  methane: [
    [0, 0],
    ...[0.13, 0.38, 0.63, 0.88].map((a) => turned([0.47, 0], a)),
  ],
  /** O, O. */
  oxygen: [
    [-0.24, 0],
    [0.24, 0],
  ],
  /** C, O, O. */
  carbonDioxide: [
    [0, 0],
    [-0.5, 0],
    [0.5, 0],
  ],
  /** O, H, H: 104.5 degrees between the two. */
  water: [
    [0, 0.08],
    ...[-1, 1].map((d): Vec => {
      const [x, y] = turned([0.38, 0], 0.75 + (d * 104.5) / 720);
      return [x, y + 0.08];
    }),
  ],
  /** H, H. */
  hydrogen: [
    [-0.17, 0],
    [0.17, 0],
  ],
} as const satisfies Record<string, readonly (readonly number[])[]>;
/** A molecule's atoms, at a place, turned by a part of a turn. */
const placed = (shape: keyof typeof SHAPES, at: Vec, k = 1, by = 0): Vec[] =>
  SHAPES[shape].map((q) => {
    const [x, y] = turned([q[0], q[1]], by);
    return [at[0] + k * x, at[1] + k * y];
  });
export interface Moving {
  readonly kind: Kind;
  /** Where it is at each step. */
  readonly at: readonly Vec[];
}
/** Each atom where it is at a step, between two places on its way. */
const atomsAt = (
  key: string,
  all: readonly Moving[],
  step: number,
  k = 1,
): Element => {
  const i = Math.min(Math.floor(step), all[0]!.at.length - 1);
  const u = ramp(step - i, 0.12, 0.92);
  return group(
    { key },
    all
      .map((a, n) => {
        const from = a.at[i]!;
        const to = a.at[Math.min(i + 1, a.at.length - 1)]!;
        return {
          n,
          kind: a.kind,
          at: [lerp(from[0], to[0], u), lerp(from[1], to[1], u)] as Vec,
        };
      })
      // Hydrogens lie over what they are joined to.
      .toSorted((p, q) => WIDE[q.kind] - WIDE[p.kind] || p.n - q.n)
      .map((a) =>
        sphere(`${a.kind}${a.n}`, a.at, k * WIDE[a.kind], ATOM[a.kind], BEHIND),
      ),
  );
};
/** How many of each there are. */
export const countOf = (
  all: readonly Moving[],
): Partial<Record<Kind, number>> => {
  const n: Partial<Record<Kind, number>> = {};
  for (const a of all) {
    n[a.kind] = (n[a.kind] ?? 0) + 1;
  }
  return n;
};
/** A row for each kind: its atoms, and how many before and now. */
const tally = (all: readonly Moving[], [x, y]: Vec, each = 0.27): Element => {
  const n = countOf(all);
  const kinds = (Object.keys(n) as Kind[]).toSorted(
    (a, b) =>
      ["iron", "carbon", "hydrogen", "oxygen", "sodium"].indexOf(a) -
      ["iron", "carbon", "hydrogen", "oxygen", "sodium"].indexOf(b),
  );
  const most = Math.max(...kinds.map((k) => n[k]!));
  const beads = most <= 6;
  const col = beads ? x + 1.5 + most * each : x + 1.85;
  return group({ key: "tally" }, [
    word("before", "before", [col + 0.2, y + 0.5], 0.25, "center", HUE.dim),
    word("after", "after", [col + 1.02, y + 0.5], 0.25, "center", HUE.dim),
    ...kinds.flatMap((k, i) => {
      const yy = y - i * 0.5;
      return [
        word(`${k}Name`, k, [x, yy - 0.09], 0.27, "left", HUE.pale),
        ...spheres(
          `${k}Each`,
          beads
            ? Array.from({ length: n[k]! }, (_, j): Puff => [
                x + 1.5 + j * each,
                yy,
                0.45 * each,
              ])
            : [[x + 1.5, yy, 0.12]],
          ATOM[k],
        ),
        word(
          `${k}Before`,
          `${n[k]}`,
          [col + 0.2, yy - 0.1],
          0.3,
          "center",
          HUE.pale,
        ),
        word(
          `${k}After`,
          `${n[k]}`,
          [col + 1.02, yy - 0.1],
          0.3,
          "center",
          HUE.pale,
        ),
      ];
    }),
  ]);
};

// ----- "burn" -------------------------------------------------------------------------------------------------------

const LENS = { at: [1.35, 0.95] as Vec, r: 1.85 } as const;
/** One methane and two oxygens, which become a carbon dioxide and two waters. */
export const BURNS: readonly Moving[] = (() => {
  const c = LENS.at;
  const at = (x: number, y: number): Vec => [c[0] + x, c[1] + y];
  const k = 1.05;
  const before = [
    ...placed("methane", at(-0.75, 0.55), k, 0.03),
    ...placed("oxygen", at(0.85, 0.75), k, 0.1),
    ...placed("oxygen", at(0.1, -0.95), k, -0.04),
  ];
  const apart = [
    at(0, 0.05),
    at(-1.1, 0.95),
    at(-0.2, 1.3),
    at(-1.35, -0.2),
    at(-0.55, -1.15),
    at(-0.75, 0.25),
    at(0.75, 0.35),
    at(1.0, 1.0),
    at(0.55, -0.95),
  ];
  // The carbon keeps one oxygen from each molecule, and each of the others
  // takes two hydrogens.
  const carbon = placed("carbonDioxide", at(-0.15, 0.85), k, 0.04);
  const one = placed("water", at(-0.85, -0.6), k, 0.04);
  const two = placed("water", at(0.9, -0.55), k, -0.05);
  const fit = (
    co2: readonly Vec[],
    a: readonly Vec[],
    b: readonly Vec[],
  ): Vec[] => [
    co2[0]!,
    a[1]!,
    b[1]!,
    a[2]!,
    b[2]!,
    co2[1]!,
    co2[2]!,
    b[0]!,
    a[0]!,
  ];
  const after = fit(carbon, one, two);
  const last = fit(
    placed("carbonDioxide", [1.75, 1.3], 1.3),
    placed("water", [4.55, 1.2], 1.3),
    placed("water", [6.3, 1.2], 1.3),
  );
  const kinds: Kind[] = [
    "carbon",
    ...Array.from({ length: 4 }, (): Kind => "hydrogen"),
    ...Array.from({ length: 4 }, (): Kind => "oxygen"),
  ];
  return kinds.map((kind, i) => ({
    kind,
    at: [before[i]!, apart[i]!, after[i]!, last[i]!],
  }));
})();
const BURN_SAID = [
  "Gas burning. Each molecule of methane meets two of oxygen from the air.",
  "The old bonds break. No atom is used up: count them.",
  "The same atoms in new company: one carbon dioxide and two waters. That is a chemical reaction.",
  "Written down, it is an equation, and it balances: as many atoms of each kind on both sides.",
] as const;
const still = (
  key: string,
  kinds: readonly Kind[],
  at: readonly Vec[],
  k: number,
): Element =>
  atomsAt(
    key,
    kinds.map((kind, i) => ({ kind, at: [at[i]!] })),
    0,
    k,
  );
function burn({ step, t = 0 }: ReactionsBuild): Element[] {
  const written = ramp(step, 2.25, 2.6);
  const shown = 1 - ramp(step, 2.02, 2.24);
  return [
    stage(),
    ...part(
      "gasFlame",
      [
        gasRing("ring", [-4.75, -0.1], 1.75, INSIDE, t),
        panOver("pan", -7.1, -2.4, 2.35, STAGE.y1 - 0.02),
      ],
      shown,
    ),
    ...part(
      "zoomedIn",
      [
        lines(
          [
            [
              [-4.0, 0.95],
              [LENS.at[0] - 1.05, LENS.at[1] + 1.52],
            ],
            [
              [-4.0, 0.85],
              [LENS.at[0] - 1.05, LENS.at[1] - 1.52],
            ],
          ],
          0.025,
          { key: "from", stroke: HUE.rim, opacity: 0.8 },
        ),
        ...windowOn(LENS.at, LENS.r),
        windowRim(LENS.at, LENS.r),
      ],
      shown,
    ),
    ...part("tallied", [tally(BURNS, [3.4, 1.45], 0.26)], shown),
    ...part(
      "equation",
      [
        still(
          "methane",
          ["carbon", "hydrogen", "hydrogen", "hydrogen", "hydrogen"],
          placed("methane", [-6.2, 1.25], 1.3, 0.03),
          1.3,
        ),
        still(
          "oxygenA",
          ["oxygen", "oxygen"],
          placed("oxygen", [-3.85, 1.82], 1.3),
          1.3,
        ),
        still(
          "oxygenB",
          ["oxygen", "oxygen"],
          placed("oxygen", [-3.85, 0.78], 1.3),
          1.3,
        ),
        ...(
          [
            ["CH₄", -6.2],
            ["+", -5.0],
            ["2 O₂", -3.85],
            ["CO₂", 1.75],
            ["+", 3.3],
            ["2 H₂O", 5.45],
          ] as const
        ).map(([s, x], i) =>
          word(`formula${i}`, s, [x, -0.35], 0.56, "center", HUE.pale),
        ),
        arrow("becomes", [-2.5, 1.2], [-0.25, 1.2], 0.17, HUE.gold),
        ...(
          [
            ["methane", -6.2],
            ["oxygen", -3.85],
            ["carbon dioxide", 1.75],
            ["water", 5.45],
          ] as const
        ).map(([s, x]) =>
          word(`called${s}`, s, [x, -0.85], 0.27, "center", HUE.dim),
        ),
      ],
      written,
    ),
    atomsAt("sameAtoms", BURNS, step, lerp(1.05, 1.3, ramp(step, 2.12, 2.92))),
    notes(
      step > 2 + 1e-6
        ? [
            {
              head: "Count each side",
              says: [
                "Left: 1 carbon, 4 hydrogen, 4 oxygen.",
                "Right: the same. That is what",
                "“balanced” means.",
              ],
              hue: HUE.head,
            },
            {
              head: "The large numbers",
              says: [
                "2 O₂ is two molecules. Balance by",
                "changing how many there are.",
              ],
            },
            {
              head: "The small ones stay",
              says: [
                "H₂O is water. Change its small 2, and",
                "it is no longer water.",
              ],
            },
          ]
        : [
            {
              head: "What burns",
              says: [
                "Methane is most of natural gas: one",
                "carbon with four hydrogens.",
              ],
            },
            {
              head: "Nothing is used up",
              says: [
                "The gas is gone, but its atoms aren't.",
                "They leave as other gases.",
              ],
              hue: HUE.head,
            },
            {
              head: "Drawn simply",
              says: [
                "In a real flame they never all come",
                "apart at once. One account of it counts",
                "325 small steps.",
              ],
            },
          ],
    ),
    ...titles(
      step > 2 + 1e-6 ? "A balanced equation" : "What a chemical reaction is",
      BURN_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- "energy" --------------------------------------------------------------------------------------------------------

const ENERGY_SAID = [
  "First, bonds must break, and that always takes energy in.",
  "Then new bonds form, and that always gives energy out.",
  "Burning gives back more than it took. What is left over is the heat and the light of the flame.",
  "Splitting water is the other way around: it takes more than it gives back, so energy must be put in.",
] as const;
const ENERGY_AT = { zero: -0.25, per: 2.5 / 2700 } as const;
/** Three figures, as they are known. */
const plain = (n: number): string => {
  const r = Math.round(n / 10) * 10;
  return r >= 1000
    ? `${Math.floor(r / 1000)},${String(r % 1000).padStart(3, "0")}`
    : `${r}`;
};
function energy({ step }: ReactionsBuild): Element[] {
  const other = ramp(step, 2.15, 2.9);
  const { burning, splitting } = ENERGY;
  const broken = lerp(burning.broken, splitting.broken, other);
  const made = lerp(burning.made, splitting.made, other);
  const Y = (e: number): number => ENERGY_AT.zero + ENERGY_AT.per * e;
  const down = comes(step, 1);
  const left = comes(step, 2);
  const now = other > 0.5 ? splitting : burning;
  const [a, b, c]: readonly Vec[] = [
    [-6.9, -4.1],
    [-1.75, 1.6],
    [3.9, 6.9],
  ];
  const level = (
    key: string,
    [x0, x1]: Vec,
    y: number,
    color: string,
  ): Element =>
    lines(
      [
        [
          [x0, y],
          [x1, y],
        ],
      ],
      0.07,
      { key, stroke: color },
    );
  const ends = Y(broken - made);
  const swap = (els: readonly Element[], key: string, second: boolean) =>
    part(
      key,
      els,
      second ? ramp(other, 0.4, 0.7) : 1 - ramp(other, 0.25, 0.55),
    );
  return [
    stage(),
    group({ key: "startsAt" }, [
      level("level", a!, Y(0), HUE.pale),
      ...swap(
        [
          still(
            "methane",
            ["carbon", "hydrogen", "hydrogen", "hydrogen", "hydrogen"],
            placed("methane", [-6.35, 0.4], 0.8, 0.03),
            0.8,
          ),
          still(
            "oxygenA",
            ["oxygen", "oxygen"],
            placed("oxygen", [-5.35, 0.3], 0.8),
            0.8,
          ),
          still(
            "oxygenB",
            ["oxygen", "oxygen"],
            placed("oxygen", [-4.5, 0.3], 0.8),
            0.8,
          ),
          word(
            "is",
            "methane and oxygen",
            [-5.5, -0.65],
            0.27,
            "center",
            HUE.pale,
          ),
        ],
        "gasAndAir",
        false,
      ),
      ...swap(
        [
          still(
            "waterA",
            ["oxygen", "hydrogen", "hydrogen"],
            placed("water", [-6.1, 0.3], 0.8),
            0.8,
          ),
          still(
            "waterB",
            ["oxygen", "hydrogen", "hydrogen"],
            placed("water", [-4.95, 0.3], 0.8),
            0.8,
          ),
          word(
            "is",
            "two waters, as steam",
            [-5.5, -0.65],
            0.27,
            "center",
            HUE.pale,
          ),
        ],
        "waters",
        true,
      ),
    ]),
    group({ key: "bondsBroken" }, [
      arrow("up", [-2.9, Y(0)], [-2.9, Y(broken)], 0.42, HUE.spends),
      word("takes", plain(now.broken), [-3.35, 1.45], 0.4, "right", HUE.spends),
      word("takesIs", "goes in", [-3.35, 1.02], 0.28, "right", HUE.spends),
      level("top", b!, Y(broken), HUE.spends),
      ...swap(
        [
          ...spheres("c", [[-1.5, Y(broken) + 0.25, 0.2]], ATOM.carbon),
          ...spheres(
            "h",
            [0, 1, 2, 3].map((i) => [-1.08 + 0.32 * i, Y(broken) + 0.19, 0.13]),
            ATOM.hydrogen,
          ),
          ...spheres(
            "o",
            [0, 1, 2, 3].map((i) => [0.24 + 0.4 * i, Y(broken) + 0.23, 0.17]),
            ATOM.oxygen,
          ),
        ],
        "gasApart",
        false,
      ),
      ...swap(
        [
          ...spheres(
            "h",
            [0, 1, 2, 3].map((i) => [-1.25 + 0.36 * i, Y(broken) + 0.22, 0.15]),
            ATOM.hydrogen,
          ),
          ...spheres(
            "o",
            [0, 1].map((i) => [0.35 + 0.5 * i, Y(broken) + 0.25, 0.2]),
            ATOM.oxygen,
          ),
        ],
        "waterApart",
        true,
      ),
      word(
        "apart",
        "all apart",
        [-0.08, Y(broken) - 0.36],
        0.28,
        "center",
        HUE.pale,
      ),
    ]),
    ...part(
      "bondsMade",
      [
        arrow("down", [2.7, Y(broken)], [2.7, ends], 0.42, HUE.gives),
        word(
          "gives",
          plain(now.made),
          other > 0.5 ? [2.3, 0.62] : [3.15, 1.25],
          0.4,
          other > 0.5 ? "right" : "left",
          HUE.gives,
        ),
        word(
          "givesIs",
          "comes out",
          other > 0.5 ? [2.3, 0.22] : [3.15, 0.84],
          0.28,
          other > 0.5 ? "right" : "left",
          HUE.gives,
        ),
        level("end", c!, ends, HUE.gives),
        ...swap(
          [
            still(
              "co2",
              ["carbon", "oxygen", "oxygen"],
              placed("carbonDioxide", [4.55, ends + 0.3], 0.66),
              0.66,
            ),
            still(
              "waterA",
              ["oxygen", "hydrogen", "hydrogen"],
              placed("water", [5.55, ends + 0.31], 0.66),
              0.66,
            ),
            still(
              "waterB",
              ["oxygen", "hydrogen", "hydrogen"],
              placed("water", [6.4, ends + 0.31], 0.66),
              0.66,
            ),
          ],
          "burnt",
          false,
        ),
        ...swap(
          [
            still(
              "h2A",
              ["hydrogen", "hydrogen"],
              placed("hydrogen", [4.35, ends + 0.3], 0.9),
              0.9,
            ),
            still(
              "h2B",
              ["hydrogen", "hydrogen"],
              placed("hydrogen", [5.15, ends + 0.3], 0.9),
              0.9,
            ),
            still(
              "o2",
              ["oxygen", "oxygen"],
              placed("oxygen", [6.15, ends + 0.34], 0.8),
              0.8,
            ),
            word(
              "is",
              "hydrogen and oxygen",
              [5.4, -0.65],
              0.27,
              "center",
              HUE.pale,
            ),
          ],
          "split",
          true,
        ),
      ],
      down,
    ),
    ...part(
      "leftOver",
      [
        lines(
          Array.from({ length: 22 }, (_, i) => [
            [-4.0 + i * 0.505, Y(0)],
            [-3.8 + i * 0.505, Y(0)],
          ]),
          0.025,
          { key: "startLine", stroke: HUE.dim, opacity: 0.8 },
        ),
        arrow("net", [7.15, Y(0)], [7.15, ends], 0.16, HUE.gold),
        word(
          "netIs",
          other > 0.5
            ? `${plain(now.broken - now.made)} short: taken in`
            : `${plain(now.made - now.broken)} left over: given off`,
          other > 0.5 ? [7.2, 1.5] : [6.9, Y(0) + 0.16],
          0.3,
          "right",
          HUE.gold,
        ),
      ],
      left,
    ),
    notes(
      other > 0.02
        ? [
            {
              head: "Endothermic",
              says: [
                "A reaction that takes in more than it",
                "gives. Electricity can split water.",
              ],
              hue: HUE.head,
            },
            {
              head: "The same bonds",
              says: [
                "Burn the hydrogen again, and the very",
                "same energy comes back out.",
              ],
            },
            {
              head: "The numbers",
              says: [
                "Kilojoules for 36 grams of water, as",
                "steam, and to three figures.",
              ],
            },
          ]
        : [
            {
              head: "Exothermic",
              says: [
                "A reaction that gives off more than it",
                "takes in, as all burning does.",
              ],
              hue: HUE.head,
            },
            {
              head: "Not in the bonds",
              says: [
                "Breaking a bond never gives energy.",
                "Making a stronger one does.",
              ],
            },
            {
              head: "The numbers",
              says: [
                "Kilojoules for 16 grams of methane, to",
                "three figures. The water is steam.",
              ],
            },
          ],
    ),
    ...titles(
      other > 0.02
        ? "Why some reactions take energy in"
        : "Why burning gives heat",
      ENERGY_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- "hill" --------------------------------------------------------------------------------------------------------------

const HILL_SAID = [
  "Gas and air can mix and do nothing. The old bonds must break first, and that is a hill. A match starts it.",
  "Hydrogen peroxide falls apart by itself into water and oxygen, but slowly. Few molecules can climb the hill.",
  "Platinum gives it another way, over a lower hill. More molecules can climb it, so it goes faster.",
  "In your blood an enzyme, catalase, lowers it to almost nothing. Now most can get over.",
] as const;
const HILL = { zero: 0.85, per: 0.0205, x0: -4.3, x1: 6.9 } as const;
const smooth = (u: number): number => u * u * (3 - 2 * u);
/** The way's height at `u`, from 0 to 1 along it, over a hill of `top`. */
export const heightAt = (u: number, top: number): number =>
  u < 0.16
    ? 0
    : u < 0.44
      ? top * smooth((u - 0.16) / 0.28)
      : u < 0.84
        ? lerp(top, HILLS.ends, smooth((u - 0.44) / 0.4))
        : HILLS.ends;
/** How high the hill is at a step: the match's own isn't measured here. */
export const hillAt = (step: number): number => {
  const all = [62, HILLS.alone, HILLS.platinum, HILLS.catalase];
  const i = Math.min(3, Math.floor(step));
  return lerp(all[i]!, all[Math.min(3, i + 1)]!, ramp(step - i, 0.15, 0.85));
};
/** Forty molecules, by how much energy each has: few have much. A model. */
export const CROWD: readonly number[] = Array.from(
  { length: 40 },
  (_, i) => -26 * libm.log(1 - (i + 0.5) / 40),
);
function hill({ step, t = 0 }: ReactionsBuild): Element[] {
  const top = hillAt(step);
  const Y = (e: number): number => HILL.zero + HILL.per * e;
  const way = (h: number): Vec[] =>
    Array.from({ length: 81 }, (_, i) => [
      lerp(HILL.x0, HILL.x1, i / 80),
      Y(heightAt(i / 80, h)),
    ]);
  const line = way(top);
  const peak = lerp(HILL.x0, HILL.x1, 0.44);
  const color =
    step < 1
      ? HUE.spends
      : step < 2
        ? mix(HUE.spends, HUE.lower, ramp(step, 1.15, 1.85))
        : mix(HUE.lower, HUE.lowest, ramp(step, 2.15, 2.85));
  const lit = 1 - ramp(step, 0.1, 0.4);
  const model = comes(step, 1);
  const names = ["by itself", "with platinum", "with catalase"];
  const tops = [HILLS.alone, HILLS.platinum, HILLS.catalase];
  return [
    stage(),
    // What came before it stays, faint, to be measured against.
    ...part(
      "hillsBefore",
      tops.slice(0, 2).flatMap((h, i) => {
        const seen = ramp(step, i + 1.3, i + 1.7);
        return seen <= 0.01
          ? []
          : [
              curve(
                `was${i}`,
                way(h).slice(12, 68),
                i === 0 ? HUE.spends : HUE.lower,
                0.04,
                { dash: [0.12, 0.12], opacity: 0.75 * seen },
              ),
            ];
      }),
    ),
    group({ key: "theHill" }, [
      facets(
        [[...line, [HILL.x1, STAGE.y0 + 0.03], [HILL.x0, STAGE.y0 + 0.03]]],
        color,
        { key: "ground", opacity: 0.2, ...BEHIND },
      ),
      curve("way", line, color, 0.09),
    ]),
    ...part(
      "matchLit",
      [
        match("match", [-2.62, 1.3], 1.5, INSIDE, t),
        ...spheres(
          "over",
          [0.3, 0.44, 0.56, 0.72].map((u) => {
            const i = Math.round(u * 80);
            return [line[i]![0], line[i]![1] + 0.17, 0.13];
          }),
          ["#fff2c9", "#f6a53c", "#a85a14"],
        ),
        word("start", "gas and air", [-4.1, 0.2], 0.28, "left", HUE.pale),
        word(
          "end",
          "carbon dioxide and water",
          [6.8, 0.02],
          0.28,
          "right",
          HUE.pale,
        ),
        ...small(
          "chain",
          [
            "Each one that gets over gives off heat,",
            "and that takes the next ones over.",
          ],
          [6.8, 2.4],
          "right",
          HUE.gold,
          0.28,
        ),
      ],
      lit,
    ),
    ...part(
      "byEnergy",
      [
        word("crowdIs", "40 molecules,", [-6.95, 0.45], 0.26, "left", HUE.dim),
        word("crowdBy", "by energy", [-6.95, 0.12], 0.26, "left", HUE.dim),
        ...(() => {
          const low = CROWD.map((e, i) => ({ e, i })).filter((q) => q.e <= top);
          const high = CROWD.map((e, i) => ({ e, i })).filter((q) => q.e > top);
          const at = (q: { e: number; i: number }): Puff => [
            -6.85 + ((q.i * 7) % 10) * 0.2,
            Y(Math.min(q.e, 84)) + 0.07,
            0.085,
          ];
          return [
            ...spheres("cannot", low.map(at), [
              "#c9d3de",
              "#7f8c9b",
              "#47525f",
            ]),
            ...spheres("can", high.map(at), ["#fff2c9", "#f2b93c", "#a8740f"]),
          ];
        })(),
        curve(
          "mark",
          [
            [-6.95, Y(top)],
            [peak, Y(top)],
          ],
          HUE.pale,
          0.025,
          { dash: [0.08, 0.1], opacity: 0.8 },
        ),
        word(
          "height",
          step > 2 + 1e-6 && step >= 2.5
            ? "under 8"
            : `${step >= 1.5 ? HILLS.platinum : HILLS.alone}`,
          [peak, Y(top) - 0.6],
          0.42,
          "center",
          color,
        ),
        word(
          "which",
          names[step >= 2.5 ? 2 : step >= 1.5 ? 1 : 0]!,
          [peak, Y(top) - 0.95],
          0.28,
          "center",
          HUE.pale,
        ),
        word(
          "from",
          "hydrogen peroxide",
          [-4.15, 0.48],
          0.26,
          "left",
          HUE.pale,
        ),
        word("to", "water and oxygen", [6.8, -0.75], 0.28, "right", HUE.pale),
        ...small(
          "out",
          ["98 given off,", "whichever way"],
          [6.8, 0.5],
          "right",
          HUE.gives,
          0.28,
        ),
      ],
      model,
    ),
    notes(
      step > 1e-6
        ? [
            {
              head: "What a catalyst does",
              says: [
                "It offers a lower way over, and isn't",
                "used up. It can do it again and again.",
              ],
              hue: HUE.head,
            },
            {
              head: "What it can't do",
              says: [
                "The start and the end stay where they",
                "are. It changes how fast it goes, and",
                "not what comes out.",
              ],
            },
            {
              head: "How to read it",
              says: [
                "Heights are kilojoules a mole. The 40",
                "molecules are a model: of real ones, far",
                "fewer have so much energy.",
              ],
            },
          ]
        : [
            {
              head: "Why a match is needed",
              says: [
                "Without a flame or a spark, methane in",
                "air must reach 537 °C (999 °F) to burn.",
              ],
              hue: HUE.head,
            },
            {
              head: "Then it goes by itself",
              says: [
                "The heat of the first takes the next",
                "ones over, for as long as there is gas",
                "and air.",
              ],
            },
            {
              head: "Its name",
              says: [
                "The height of the hill is called the",
                "activation energy. This one isn't drawn",
                "to scale.",
              ],
            },
          ],
    ),
    ...titles("The hill before a reaction", HILL_SAID[saidAt(step)]!),
  ];
}

// ----- "speed" ---------------------------------------------------------------------------------------------------------------

/** The model's box, and how hard two must meet for anything to come of it. */
const ROOM = { w: 7.6, h: 3.95, r: 0.15 } as const;
const HARD = 2.55;
/** Of sixty seeds tried, the one whose three runs come nearest to the averages. */
const SEED = 132;
const TICKS = 300;
const TICK = 0.02;
interface Run {
  /** Every particle's place, each fifth tick. */
  readonly frames: readonly (readonly Vec[])[];
  /** The tick each one went through at, or never. */
  readonly when: readonly number[];
  /** How often a blue one met an orange one, and how often that was hard enough. */
  readonly met: number;
  readonly through: number;
}
const runs = new Map<string, Run>();
/** Particles that fly straight, bounce, and join when two kinds meet hard enough. From a fixed seed. */
export function runOf(each: number, pace: number): Run {
  const key = `${each},${pace}`;
  const had = runs.get(key);
  if (had !== undefined) {
    return had;
  }
  const n = 2 * each;
  const cols = Math.ceil(Math.sqrt((n * ROOM.w) / ROOM.h));
  const rows = Math.ceil(n / cols);
  const at: [number, number][] = [];
  const go: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    at.push([
      ((i % cols) + 0.5 + 0.3 * (hashed(i, SEED + 0) - 0.5)) * (ROOM.w / cols),
      (Math.floor(i / cols) + 0.5 + 0.3 * (hashed(i, SEED + 1) - 0.5)) *
        (ROOM.h / rows),
    ]);
    const a = hashed(i, SEED + 2) * TAU;
    const v = pace * (0.5 + 1.3 * hashed(i, SEED + 3));
    go.push([v * libm.cos(a), v * libm.sin(a)]);
  }
  const when = Array.from({ length: n }, () => Infinity);
  const frames: Vec[][] = [];
  let [met, through] = [0, 0];
  const close = 2 * ROOM.r;
  for (let tick = 0; tick <= TICKS; tick++) {
    if (tick % 5 === 0) {
      frames.push(at.map(([x, y]): Vec => [x, y]));
    }
    for (let i = 0; i < n; i++) {
      for (const d of [0, 1] as const) {
        at[i]![d] += go[i]![d] * TICK;
        const far = (d === 0 ? ROOM.w : ROOM.h) - ROOM.r;
        if (at[i]![d] < ROOM.r) {
          at[i]![d] = 2 * ROOM.r - at[i]![d];
          go[i]![d] = Math.abs(go[i]![d]);
        } else if (at[i]![d] > far) {
          at[i]![d] = 2 * far - at[i]![d];
          go[i]![d] = -Math.abs(go[i]![d]);
        }
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const [dx, dy] = [at[j]![0] - at[i]![0], at[j]![1] - at[i]![1]];
        const d = Math.hypot(dx, dy);
        if (d >= close || d < 1e-9) {
          continue;
        }
        const [ux, uy] = [dx / d, dy / d];
        const hit = (go[i]![0] - go[j]![0]) * ux + (go[i]![1] - go[j]![1]) * uy;
        if (hit <= 0) {
          continue;
        }
        met += i % 2 === j % 2 ? 0 : 1;
        // Two alike, or done already, only bounce.
        if (i % 2 !== j % 2 && when[i] === Infinity && when[j] === Infinity) {
          if (hit > HARD) {
            through++;
            when[i] = tick;
            when[j] = tick;
          }
        }
        go[i]![0] -= hit * ux;
        go[i]![1] -= hit * uy;
        go[j]![0] += hit * ux;
        go[j]![1] += hit * uy;
      }
    }
  }
  const run = { frames, when, met, through };
  runs.set(key, run);
  return run;
}
/** The three runs: as it is, warmer, and more crowded. */
export const SPEEDS = [
  { each: 14, pace: 1.0, name: "as it is" },
  { each: 14, pace: 1.4, name: "warmer" },
  { each: 28, pace: 1.0, name: "twice as crowded" },
] as const;
/** A block of 64, in one piece or cut: how many are at an edge. */
export const edgeOf = (side: number): number => {
  let n = 0;
  for (let i = 0; i < 64; i++) {
    const [c, r] = [(i % 8) % side, Math.floor(i / 8) % side];
    n += c === 0 || r === 0 || c === side - 1 || r === side - 1 ? 1 : 0;
  }
  return n;
};
const SPEED_SAID = [
  "For two molecules to react they must meet, and meet hard enough. Here is a model, run for a little while.",
  "Warmer: they fly faster, so they meet more often, and more of the meetings are hard enough.",
  "More crowded: as fast as before, and they meet far more often.",
  "Cut finely: only what is at the surface can be met. In small pieces, all of it is.",
] as const;
const JOINED: Tones = ["#eaffc9", "#8fce54", "#477a24"];
const TYPE_A: Tones = ["#d3e8ff", "#5b9be8", "#27548f"];
const TYPE_B: Tones = ["#ffe0b8", "#f09a3a", "#98571a"];
function speed({ step }: ReactionsBuild): Element[] {
  const i = Math.min(2, saidAt(Math.min(step, 2)));
  const s = SPEEDS[i]!;
  const run = runOf(s.each, s.pace);
  // A step is the run itself, from its start to its end.
  const u = i === 0 ? 1 : clamp((step - (i - 1) - 0.06) / 0.88);
  const f = u * (run.frames.length - 1);
  const [k, w] = [Math.floor(f), f - Math.floor(f)];
  const from = run.frames[k]!;
  const to = run.frames[Math.min(k + 1, run.frames.length - 1)]!;
  const tick = u * TICKS;
  const corner: Vec = [-7.3, -1.1];
  const puff = (n: number): Puff => [
    corner[0] + lerp(from[n]![0], to[n]![0], w),
    corner[1] + lerp(from[n]![1], to[n]![1], w),
    ROOM.r,
  ];
  const which = (test: (n: number) => boolean): Puff[] =>
    run.when.flatMap((_, n) => (test(n) ? [puff(n)] : []));
  const done = (n: number): boolean => run.when[n]! <= tick;
  const boxed = 1 - ramp(step, 2.1, 2.45);
  const cut = ramp(step, 2.5, 2.9);
  const most = Math.max(...SPEEDS.map((q) => runOf(q.each, q.pace).through));
  const grid = (
    at: Vec,
    side: number,
    apart: number,
  ): Record<"in" | "out", Puff[]> => {
    const all: Record<"in" | "out", Puff[]> = { in: [], out: [] };
    for (let n = 0; n < 64; n++) {
      const [c, r] = [n % 8, Math.floor(n / 8)];
      const [pc, pr] = [c % side, r % side];
      const edge = pc === 0 || pr === 0 || pc === side - 1 || pr === side - 1;
      all[edge ? "out" : "in"].push([
        at[0] + c * 0.31 + Math.floor(c / side) * apart,
        at[1] + r * 0.31 + Math.floor(r / side) * apart,
        0.155,
      ]);
    }
    return all;
  };
  const [whole, pieces] = [
    grid([-6.2, -0.35], 8, 0),
    grid([0.9, -0.72], 2, 0.24),
  ];
  return [
    stage(),
    ...part(
      "modelBox",
      [
        path(P.rect(corner[0], corner[1], ROOM.w, ROOM.h, 0.06), {
          key: "box",
          fill: null,
          stroke: HUE.rim,
          width: 0.03,
        }),
        ...spheres(
          "blueOnes",
          which((n) => n % 2 === 0 && !done(n)),
          TYPE_A,
        ),
        ...spheres(
          "orangeOnes",
          which((n) => n % 2 === 1 && !done(n)),
          TYPE_B,
        ),
        ...spheres("joined", which(done), JOINED),
      ],
      boxed,
    ),
    ...part(
      "wentThrough",
      [
        word(
          "counted",
          "meetings hard enough, in the same time",
          [0.75, 2.4],
          0.29,
          "left",
          HUE.pale,
        ),
        ...SPEEDS.flatMap((q, n) => {
          const r = runOf(q.each, q.pace);
          const now =
            n < i
              ? r.through
              : n > i
                ? 0
                : r.when.filter((a) => a <= tick).length / 2;
          const y = 1.55 - n * 0.95;
          const on = n <= i;
          return [
            word(
              `name${n}`,
              q.name,
              [0.75, y + 0.16],
              0.27,
              "left",
              on ? HUE.pale : HUE.rim,
            ),
            facets(
              [box(0.75, y - 0.32, 0.75 + 0.02 + (4.6 * now) / most, y)],
              on ? JOINED[1] : HUE.rim,
              { key: `bar${n}`, ...BEHIND },
            ),
            ...(on
              ? [
                  word(
                    `n${n}`,
                    now === r.through
                      ? `${r.through} of ${r.met}`
                      : `${Math.floor(now)}`,
                    [0.95 + (4.6 * now) / most, y - 0.27],
                    0.32,
                    "left",
                    JOINED[1],
                  ),
                ]
              : []),
          ];
        }),
      ],
      boxed,
    ),
    ...part(
      "cutFinely",
      [
        ...spheres("wholeIn", whole.in, ["#8b97a5", "#4b5665", "#262e39"]),
        ...spheres("wholeOut", whole.out, TYPE_B),
        ...spheres("cutOut", pieces.out, TYPE_B),
        word("wholeIs", "one piece", [-5.1, 2.5], 0.3, "center", HUE.pale),
        word(
          "wholeN",
          `${edgeOf(8)} of 64 can be met`,
          [-5.1, -0.95],
          0.3,
          "center",
          HUE.gold,
        ),
        arrow("cut", [-2.7, 0.75], [-0.4, 0.75], 0.18, HUE.pale),
        word(
          "cutIs",
          "the same, in 16 pieces",
          [2.35, 2.5],
          0.3,
          "center",
          HUE.pale,
        ),
        word("cutN", `all ${edgeOf(2)}`, [5.9, 0.7], 0.36, "center", HUE.gold),
      ],
      cut,
    ),
    notes([
      {
        head: "Two things count",
        says: [
          "How often they meet, and how hard.",
          "Most meetings come to nothing.",
        ],
        hue: HUE.head,
      },
      {
        head: "Warmth does both",
        says: [
          "As a rule, 10 °C (18 °F) warmer makes",
          "a reaction about twice as fast. Cold",
          "slows it down.",
        ],
      },
      {
        head: "It is only a model",
        says: [
          "Blue and orange stand for any two that",
          "react, and green for what they make.",
          "Its numbers are its own.",
        ],
      },
    ]),
    ...titles("What makes a reaction faster", SPEED_SAID[saidAt(step)]!),
  ];
}

// ----- "acids" -----------------------------------------------------------------------------------------------------------------

const ACIDS_SAID = [
  "Pure water. A very few of its molecules have split into H+ and OH−, as many of one as of the other.",
  "An acid gives H+ to the water. That is what makes it an acid.",
  "A base does the opposite: it gives OH−, or takes H+ away.",
  "Together, each H+ finds an OH−, and they are water again. That is neutralizing, and it gives off heat.",
] as const;
const PAIRS = 9;
const TANK = { x0: -7.1, x1: 7.1, y0: -0.95, y1: 2.35 } as const;
/** Evenly scattered places in a part of the tank, none near another. */
const spread = (
  n: number,
  [x0, y0, x1, y1]: Box,
  seed: number,
  cols: number,
): Vec[] => {
  const rows = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, i): Vec => [
    lerp(x0, x1, ((i % cols) + 0.5 + 0.5 * (hashed(i, seed) - 0.5)) / cols),
    lerp(
      y0,
      y1,
      (Math.floor(i / cols) + 0.5 + 0.5 * (hashed(i, seed + 1) - 0.5)) / rows,
    ),
  ]);
};
const LEFT: Box = [TANK.x0 + 0.85, TANK.y0 + 0.25, -0.5, TANK.y1 - 0.25];
const RIGHT: Box = [0.5, TANK.y0 + 0.25, TANK.x1 - 0.85, TANK.y1 - 0.25];
const ALL: Box = [
  TANK.x0 + 0.85,
  TANK.y0 + 0.25,
  TANK.x1 - 0.85,
  TANK.y1 - 0.25,
];
const SPOTS = {
  faint: [...spread(24, LEFT, 71, 8), ...spread(24, RIGHT, 73, 8)],
  acid: spread(2 * PAIRS, LEFT, 75, 6),
  base: spread(2 * PAIRS, RIGHT, 77, 6),
  /** Where each pair becomes water, and where what is left goes. */
  met: spread(3 * PAIRS, ALL, 79, 9),
};
/** H+ is a hydrogen still, so it is drawn as one, with its sign on it. */
const H_PLUS: Tones = ATOM.hydrogen;
const PLUS = "#c8372b";
const CHLORIDE: Tones = ATOM.chlorine;
/** H+ and OH− meet as the wall goes up. */
function acids({ step }: ReactionsBuild): Element[] {
  const acidIn = ramp(step, 0.15, 0.85);
  const baseIn = ramp(step, 1.15, 1.85);
  const together = ramp(step, 2.2, 2.92);
  const wall = 1 - ramp(step, 2.02, 2.25);
  const mid = (TANK.x0 + TANK.x1) / 2;
  const on = (p: Vec, q: Vec): Vec => [
    lerp(p[0], q[0], together),
    lerp(p[1], q[1], together),
  ];
  const k = 0.62;
  const joined = (i: number): Vec[] =>
    placed("water", SPOTS.met[3 * i]!, k, 0.9 * hashed(i, 81));
  const hydroxides = Array.from({ length: PAIRS }, (_, i) => {
    const q = SPOTS.base[2 * i]!;
    const to = joined(i);
    return {
      o: on(q, to[0]!),
      h: on([q[0] + 0.24, q[1] + 0.08], to[1]!),
      size: clamp(baseIn * PAIRS * 1.0 - i + 0.0001),
    };
  }).filter((q) => q.size > 0.02);
  const protons = Array.from({ length: PAIRS }, (_, i) => ({
    at: on(SPOTS.acid[2 * i]!, joined(i)[2]!),
    size: clamp(acidIn * PAIRS - i + 0.0001),
  })).filter((q) => q.size > 0.02);
  const chlorides = Array.from({ length: PAIRS }, (_, i): Puff => [
    ...on(SPOTS.acid[2 * i + 1]!, SPOTS.met[3 * i + 1]!),
    0.25 * clamp(acidIn * PAIRS - i),
  ]).filter((q) => q[2] > 0.01);
  const sodiums = Array.from({ length: PAIRS }, (_, i): Puff => [
    ...on(SPOTS.base[2 * i + 1]!, SPOTS.met[3 * i + 2]!),
    0.19 * clamp(baseIn * PAIRS - i),
  ]).filter((q) => q[2] > 0.01);
  const own = 1 - Math.max(acidIn, 0);
  const ownRight = 1 - baseIn;
  const charged = 1 - ramp(together, 0.75, 1);
  const few = (at: Vec, seen: number, key: string): Element[] =>
    part(
      key,
      [
        sphere("h", at, k * 0.3, H_PLUS, BEHIND),
        ...signs("plus", [[at[0], at[1], k * 0.3]], true, PLUS),
        sphere("o", [at[0] + 1.3, at[1] - 0.9], k * 0.34, ATOM.oxygen, BEHIND),
        sphere(
          "oh",
          [at[0] + 1.54, at[1] - 0.82],
          k * 0.24,
          ATOM.hydrogen,
          BEHIND,
        ),
        ...signs("minus", [[at[0] + 1.3, at[1] - 0.9, k * 0.32]], false),
      ],
      seen,
    );
  const strip = (key: string, x: number, color: string): Element =>
    group({ key }, [
      path(P.rect(x - 0.24, 1.3, 0.48, 1.62, 0.03), {
        key: "paper",
        fill: "#f4efe2",
        stroke: null,
        ...BEHIND,
      }),
      path(P.rect(x - 0.24, 1.3, 0.48, 0.95, 0.03), {
        key: "wet",
        fill: color,
        stroke: null,
        ...BEHIND,
      }),
    ]);
  const purple = "#8c6aa8";
  return [
    stage(),
    group({ key: "tank" }, [
      path(
        P.rect(TANK.x0, TANK.y0, TANK.x1 - TANK.x0, TANK.y1 - TANK.y0, 0.08),
        {
          key: "water",
          fill: linear(
            [0, TANK.y1],
            [0, TANK.y0],
            [
              [0, "#2f6c93"],
              [0.5, "#245678"],
              [1, "#1a4160"],
            ],
          ),
          stroke: null,
          ...BEHIND,
        },
      ),
      group(
        { key: "manyWaters", opacity: 0.3 },
        SPOTS.faint.map((at, i) =>
          still(
            `w${i}`,
            ["oxygen", "hydrogen", "hydrogen"],
            placed("water", at, k, hashed(i, 83)),
            k,
          ),
        ),
      ),
    ]),
    ...part("acidSide", [
      ...few([-4.6, 1.2], own, "ownLeft"),
      ...spheres("chloride", chlorides, CHLORIDE),
      ...(protons.length === 0
        ? []
        : [
            ...spheres(
              "hydrogenIons",
              protons.map((q): Puff => [q.at[0], q.at[1], k * 0.3 * q.size]),
              H_PLUS,
            ),
          ]),
      ...(charged > 0.02 && protons.length > 0
        ? [
            group({ key: "plusSigns", opacity: charged }, [
              ...signs(
                "plus",
                protons.map((q): Puff => [q.at[0], q.at[1], k * 0.3 * q.size]),
                true,
                PLUS,
              ),
            ]),
          ]
        : []),
    ]),
    ...part("baseSide", [
      ...few([2.4, 1.2], ownRight, "ownRight"),
      ...spheres("sodium", sodiums, ATOM.sodium),
      ...(hydroxides.length === 0
        ? []
        : [
            ...spheres(
              "hydroxideO",
              hydroxides.map((q): Puff => [q.o[0], q.o[1], k * 0.34 * q.size]),
              ATOM.oxygen,
            ),
            ...spheres(
              "hydroxideH",
              hydroxides.map((q): Puff => [q.h[0], q.h[1], k * 0.24 * q.size]),
              ATOM.hydrogen,
            ),
          ]),
      ...(charged > 0.02 && hydroxides.length > 0
        ? [
            group({ key: "minusSigns", opacity: charged }, [
              ...signs(
                "minus",
                hydroxides.map((q): Puff => [
                  q.o[0],
                  q.o[1],
                  k * 0.32 * q.size,
                ]),
                false,
              ),
            ]),
          ]
        : []),
    ]),
    ...part(
      "newWater",
      [
        hoops(
          Array.from({ length: PAIRS }, (_, i): Puff => [
            ...SPOTS.met[3 * i]!,
            0.44,
          ]),
          HUE.gold,
          0.035,
          { key: "rings" },
        ),
      ],
      ramp(step, 2.75, 2.97),
    ),
    ...part(
      "wall",
      [
        path(
          P.rect(mid - 0.07, TANK.y0, 0.14, TANK.y1 - TANK.y0 + 0.25, 0.03),
          {
            key: "glass",
            fill: "#cfe3f2",
            stroke: null,
            ...BEHIND,
          },
        ),
      ],
      wall,
    ),
    group({ key: "litmus" }, [
      strip(
        "leftStrip",
        -6.75,
        mix(mix(purple, "#d8433f", acidIn), purple, together),
      ),
      strip(
        "rightStrip",
        6.75,
        mix(mix(purple, "#3a68c8", baseIn), purple, together),
      ),
    ]),
    word(
      "leftIs",
      step > 2.2 ? "" : acidIn > 0.5 ? "an acid in water" : "water",
      [-3.8, 2.55],
      0.3,
      "center",
      HUE.pale,
    ),
    word(
      "rightIs",
      step > 2.2 ? "" : baseIn > 0.5 ? "a base in water" : "water",
      [3.8, 2.55],
      0.3,
      "center",
      HUE.pale,
    ),
    ...(step > 2.2
      ? [word("bothAre", "salt water", [0, 2.55], 0.3, "center", HUE.pale)]
      : []),
    notes(
      step > 2 + 1e-6
        ? [
            {
              head: "H+ and OH− make H₂O",
              says: [
                "The new waters are circled. It gives",
                `off ${Math.round(-NEUTRAL_HEAT)} kilojoules a mole, so it gets`,
                "warm.",
              ],
              hue: HUE.head,
            },
            {
              head: "What is left",
              says: [
                "Chloride (green) and sodium (purple),",
                "which is table salt, dissolved.",
              ],
            },
            {
              head: "Never on skin",
              says: [
                "Don't neutralize a splash: the heat can",
                "burn as well. Rinse it with water.",
              ],
              hue: HUE.danger,
            },
          ]
        : [
            {
              head: "Strong or weak",
              says: [
                "A strong acid gives up nearly all of",
                "its H+. A weak one, as in vinegar,",
                "gives up little of it.",
              ],
              hue: HUE.head,
            },
            {
              head: "The paper is litmus",
              says: ["Acid turns it red, and a base turns it", "blue."],
            },
            {
              head: "Drawn simply",
              says: [
                "In pure water only 2 molecules in a",
                "billion are split. And H+ never goes",
                "alone: a water molecule carries it.",
              ],
            },
          ],
    ),
    ...titles("What acids and bases do", ACIDS_SAID[saidAt(step)]!),
  ];
}

// ----- "scale" --------------------------------------------------------------------------------------------------------------------

const SCALE_SAID = [
  "The pH scale says how acid or how basic something in water is. In the middle, at 7, is pure water.",
  "Each step down is ten times as much H+. So lemon juice, at 2, has 100,000 times as much as pure water.",
  "Both ends harm. A strong base, such as drain cleaner, burns skin and eyes as a strong acid does.",
] as const;
const pHx = (v: number): number => lerp(-7.0, 7.0, v / 14);
const SCALE_Y = -0.2;
function scale({ step }: ReactionsBuild): Element[] {
  const tens = turn(step, 1);
  const ends = comes(step, 2);
  const things = 1 - ramp(step, 0.1, 0.4) + ramp(step, 1.6, 1.95);
  const stops: [number, string][] = [
    [0, "#b3261e"],
    [0.22, "#e2574c"],
    [0.42, "#dba3b4"],
    [0.5, "#d9cfe4"],
    [0.6, "#a3b4dc"],
    [0.8, "#4a86d8"],
    [1, "#1f4f9e"],
  ];
  return [
    stage(),
    group({ key: "scaleBar" }, [
      path(P.rect(-7.2, SCALE_Y - 0.19, 14.4, 0.38, 0.08), {
        key: "bar",
        fill: linear([-7.2, 0], [7.2, 0], stops),
        stroke: null,
        ...BEHIND,
      }),
      lines(
        Array.from({ length: 15 }, (_, i) => [
          [pHx(i), SCALE_Y - 0.19],
          [pHx(i), SCALE_Y - 0.28],
        ]),
        0.03,
        { key: "ticks", stroke: HUE.pale },
      ),
      ...Array.from({ length: 15 }, (_, i) =>
        word(
          `n${i}`,
          `${i}`,
          [pHx(i), SCALE_Y - 0.6],
          0.28,
          "center",
          HUE.pale,
        ),
      ),
      word(
        "more",
        "more acid",
        [-7.0, STAGE.y0 + 0.05],
        0.25,
        "left",
        "#f08a7c",
      ),
      word(
        "neutral",
        "neutral",
        [0, STAGE.y0 + 0.05],
        0.25,
        "center",
        HUE.pale,
      ),
      word(
        "less",
        "more basic",
        [7.0, STAGE.y0 + 0.05],
        0.25,
        "right",
        "#8fb6ef",
      ),
    ]),
    ...part(
      "bothEnds",
      [
        facets(
          [
            box(-7.35, SCALE_Y + 0.24, -5.45, 2.9),
            box(5.55, SCALE_Y + 0.24, 7.35, 2.9),
          ],
          "#ff6a55",
          { key: "where", opacity: 0.22, ...BEHIND },
        ),
        word("here", "burns", [-6.45, 2.2], 0.32, "center", "#ffb3a6"),
        word("hereToo", "burns, too", [6.45, 2.2], 0.32, "center", "#ffb3a6"),
      ],
      ends,
    ),
    ...part(
      "theThings",
      ON_SCALE.flatMap(([what, at, name], i) => {
        // Every other one stands higher, so that their names have room.
        const up = i % 2 === 0 ? 0 : 1.42;
        const x = pHx(at);
        return [
          lines(
            [
              [
                [x, SCALE_Y + 0.21],
                [x, SCALE_Y + 0.38 + up],
              ],
            ],
            0.025,
            { key: `${what}Line`, stroke: HUE.dim, opacity: 0.7 },
          ),
          thing(what, [x, SCALE_Y + 0.4 + up], 0.92),
          word(
            `${what}Name`,
            name,
            [x, SCALE_Y + 1.38 + up - (what === "soap" ? 0.2 : 0)],
            0.25,
            "center",
            HUE.pale,
          ),
        ];
      }),
      things,
    ),
    ...part(
      "tenTimes",
      [
        ...[7, 6, 5, 4].flatMap((v, i) => {
          const n = [1, 10, 100, 1000][i]!;
          const cols = [1, 5, 10, 40][i]!;
          const d = [0.15, 0.15, 0.11, 0.07][i]!;
          const rows = Math.ceil(n / cols);
          const x = [-0.6, -2.0, -3.65, -5.85][i]!;
          const y = SCALE_Y + 0.85;
          return [
            // Each leads down to its own place on the scale.
            lines(
              [
                [
                  [x, y - 0.14],
                  [pHx(v), SCALE_Y + 0.21],
                ],
              ],
              0.025,
              { key: `to${v}`, stroke: HUE.dim, opacity: 0.8 },
            ),
            dots(
              Array.from({ length: n }, (_, j): Puff => [
                x + ((j % cols) - (cols - 1) / 2) * d,
                y + Math.floor(j / cols) * d,
                0.4 * d,
              ]),
              "#ffd0c6",
              { key: `of${v}`, ...BEHIND },
            ),
            word(
              `times${v}`,
              ["1", "10", "100", "1,000"][i]!,
              [x, y + rows * d + 0.06],
              0.32,
              "center",
              HUE.pale,
            ),
          ];
        }),
        ...small(
          "onward",
          [
            "Each dot is as much H+ as pure water has.",
            "Lemon juice, at 2, would need 100,000:",
            "a hundred pictures like the largest here.",
            "Above 7 there is less and less: at 8 a tenth",
            "of a dot, and ten times as much OH−.",
          ],
          [1.35, 2.3],
          "left",
          HUE.pale,
          0.28,
        ),
      ],
      tens,
    ),
    notes([
      {
        head: "Which way is which",
        says: [
          "Lower than 7 is an acid, and higher is",
          "a base. The lower it is, the more H+.",
        ],
        hue: HUE.head,
      },
      {
        head: "Foods are often acid",
        says: [
          "Sour is the taste of acid. Never taste",
          "anything to find out.",
        ],
      },
      ends > 0.5
        ? {
            head: "If it splashes",
            says: [
              "Rinse at once with a lot of water, for",
              "at least 15 minutes. For an eye, get",
              "medical help right away.",
            ],
            hue: HUE.danger,
          }
        : {
            head: "About where they are",
            says: [
              "Each is at its nearest whole number,",
              "and brands differ. The colors are only",
              "litmus's: red for acid, blue for base.",
            ],
          },
    ]),
    ...titles("The pH scale", SCALE_SAID[saidAt(step)]!),
  ];
}

// ----- "rust" -----------------------------------------------------------------------------------------------------------------------

const RUST_LENS = { at: [1.55, 0.88] as Vec, r: 2.0 } as const;
/** Four irons, three oxygens and six waters, which become rust with water in it. */
export const RUSTS: readonly Moving[] = (() => {
  const c = RUST_LENS.at;
  const at = (x: number, y: number): Vec => [c[0] + x, c[1] + y];
  const k = 0.62;
  const iron: Vec[] = [-0.84, -0.28, 0.28, 0.84].map((x) => at(x, -0.92));
  const air = [at(-0.95, 1.2), at(0.1, 1.5), at(1.05, 1.1)].flatMap((p, i) =>
    placed("oxygen", p, k, 0.1 * (i - 1)),
  );
  const wetAt = [
    at(-1.4, 0.55),
    at(-0.5, 0.6),
    at(0.4, 0.75),
    at(1.45, 0.45),
    at(-0.95, -0.05),
    at(0.75, 0.05),
  ];
  const wet = wetAt.flatMap((p, i) =>
    placed("water", p, k, 0.2 * hashed(i, 51)),
  );
  // The irons stand in two rows with the oxygens from the air between
  // them, and the waters stay whole around them.
  const rustIron: Vec[] = [
    at(-0.5, 0.2),
    at(-0.5, -0.5),
    at(0.5, -0.5),
    at(0.5, 0.2),
  ];
  const rustAir: Vec[] = [
    at(-0.98, -0.15),
    at(0, -0.15),
    at(0.98, -0.15),
    at(0, 0.5),
    at(-0.02, -0.82),
    at(1.0, 0.5),
  ];
  const around = [
    at(-1.35, 0.55),
    at(-0.5, 0.98),
    at(0.55, 1.05),
    at(1.45, -0.72),
    at(-1.2, -0.85),
    at(0.65, -1.28),
  ].flatMap((p, i) => placed("water", p, k, 0.3 * hashed(i, 52)));
  const near = (p: Vec, q: Vec, u: number): Vec => [
    lerp(p[0], q[0], u),
    lerp(p[1], q[1], u),
  ];
  return [
    ...iron.map((p, i): Moving => ({
      kind: "iron",
      at: [p, near(p, rustIron[i]!, 0.35), rustIron[i]!],
    })),
    ...air.map((p, i): Moving => ({
      kind: "oxygen",
      at: [p, near(p, rustAir[i]!, 0.62), rustAir[i]!],
    })),
    ...wet.map((p, i): Moving => ({
      kind: i % 3 === 0 ? "oxygen" : "hydrogen",
      at: [p, near(p, around[i]!, 0.55), around[i]!],
    })),
  ];
})();
const RUST_SAID = [
  "A new nail, in damp air. Iron needs two things to rust: oxygen and water.",
  "Oxygen joins the iron, with water there to help. Without both of them it hardly happens at all.",
  "Rust: iron and oxygen with water held among them. The same atoms, and no longer a metal.",
] as const;
function rust({ step }: ReactionsBuild): Element[] {
  const u = ramp(step, 0.3, 1.95);
  const c = RUST_LENS.at;
  return [
    stage(),
    group({ key: "theNail" }, [
      glow("air", [-4.6, 1.1], 2.6, "#7fb0d8", 0.18),
      nail("nail", [-6.85, 0.95], 4.1, u),
      drop("dropA", [-5.6, 1.09], 0.55),
      drop("dropB", [-4.2, 1.09], 0.42),
      word(
        "nailIs",
        u < 0.35
          ? "bright iron"
          : u < 0.9
            ? "where it is wet, it rusts"
            : "rusted",
        [-4.85, 0.25],
        0.28,
        "center",
        HUE.pale,
      ),
    ]),
    group({ key: "zoomedToIron" }, [
      lines(
        [
          [
            [-5.3, 1.15],
            [c[0] - 1.2, c[1] + 1.6],
          ],
          [
            [-5.3, 1.05],
            [c[0] - 1.2, c[1] - 1.6],
          ],
        ],
        0.025,
        { key: "from", stroke: HUE.rim, opacity: 0.8 },
      ),
      ...windowOn(c, RUST_LENS.r),
      // The iron under it goes on and on.
      ...spheres(
        "moreIron",
        [0, 1].flatMap((r) =>
          Array.from({ length: r === 0 ? 5 : 4 }, (_, i): Puff => [
            c[0] + (i - (r === 0 ? 2 : 1.5)) * 0.56,
            c[1] - 1.32 - r * 0.4,
            0.27,
          ]).filter(
            ([x, y]) =>
              Math.hypot(x - c[0], y - c[1]) < RUST_LENS.r - 0.28 &&
              // None under what is drawn over it once it is rust.
              true,
          ),
        ),
        ["#aab3bc", "#66717d", "#333c46"],
      ),
      windowRim(c, RUST_LENS.r),
    ]),
    atomsAt("rustAtoms", RUSTS, step, 0.66),
    ...part("rustTally", [tally(RUSTS, [3.85, 1.35], 0.125)]),
    notes([
      {
        head: "The equation",
        says: [
          "4 Fe + 3 O₂ + 6 H₂O → 2 Fe₂O₃·3H₂O",
          "Fe is iron. The water stays whole, held",
          "in the rust.",
        ],
        hue: HUE.head,
      },
      {
        head: "Keep one of them out",
        says: [
          "Paint and oil keep water and air off",
          "the iron. Cars tend to rust first where",
          "water collects.",
        ],
      },
      {
        head: "Drawn simply",
        says: [
          "It goes in two stages, and the second",
          "takes more oxygen. How the atoms sit",
          "in rust is a scheme here.",
        ],
      },
    ]),
    ...titles("Why iron rusts", RUST_SAID[saidAt(step)]!),
  ];
}

// ----- "fizz" --------------------------------------------------------------------------------------------------------------------------

const FIZZ_LENS = { at: [1.55, 0.88] as Vec, r: 2.0 } as const;
/** Vinegar's acid (C2H4O2) and baking soda (NaHCO3), which become sodium acetate, water and carbon dioxide. */
export const FIZZES: readonly Moving[] = (() => {
  const c = FIZZ_LENS.at;
  const at = (x: number, y: number): Vec => [c[0] + x, c[1] + y];
  const k = 0.85;
  const rel = (o: Vec, all: readonly Vec[], by = 0): Vec[] =>
    all.map((q) => {
      const [x, y] = turned(q, by);
      return [o[0] + k * x, o[1] + k * y];
    });
  // C with three H, C, O, O, and the H it can give.
  const acetate: Vec[] = [
    [-0.42, 0],
    [-0.72, 0.3],
    [-0.78, -0.16],
    [-0.42, -0.42],
    [0.12, 0.02],
    [0.38, 0.46],
    [0.4, -0.38],
  ];
  // C, O, O, O and its H.
  const bicarbonate: Vec[] = [
    [0, 0],
    [0, 0.48],
    [-0.44, -0.24],
    [0.44, -0.24],
    [0.78, -0.02],
  ];
  const a0 = at(-0.72, 0.6);
  const b0 = at(0.75, -0.35);
  const a1 = at(-0.75, 0.8);
  const b1 = at(0.72, -0.4);
  const a2 = at(-0.75, 0.85);
  const gives = ([x, y]: Vec): Vec => [x + 0.74 * k, y - 0.26 * k];
  const takes: Vec = [b1[0] - 0.8 * k, b1[1] - 0.1 * k];
  const before = [
    ...rel(a0, acetate),
    gives(a0),
    ...rel(b0, bicarbonate),
    at(-0.9, -1.15),
  ];
  const passed = [
    ...rel(a1, acetate),
    takes,
    ...rel(b1, bicarbonate),
    at(-0.95, -0.7),
  ];
  const gas = placed("carbonDioxide", at(0.98, 0.45), 1.0, 0.06);
  const wet = placed("water", at(0.45, -0.95), 1.0, 0);
  // The oxygen that held the H takes the other, and leaves as water.
  const after = [
    ...rel(a2, acetate),
    wet[1]!,
    gas[0]!,
    gas[1]!,
    gas[2]!,
    wet[0]!,
    wet[2]!,
    at(-0.75, -0.25),
  ];
  const kinds: Kind[] = [
    "carbon",
    "hydrogen",
    "hydrogen",
    "hydrogen",
    "carbon",
    "oxygen",
    "oxygen",
    "hydrogen",
    "carbon",
    "oxygen",
    "oxygen",
    "oxygen",
    "hydrogen",
    "sodium",
  ];
  return kinds.map((kind, i) => ({
    kind,
    at: [before[i]!, passed[i]!, after[i]!],
  }));
})();
const FIZZ_SAID = [
  "Vinegar is an acid, and baking soda is a base. In the circle: a molecule of each, just before they meet.",
  "The acid gives its H+ (ringed) to the baking soda. That makes carbonic acid, which doesn't last.",
  "It falls apart into water and carbon dioxide. That gas is the fizz. What stays behind is a salt.",
] as const;
function fizz({ step, t = 0 }: ReactionsBuild): Element[] {
  const u = ramp(step, 0.7, 1.95);
  const c = FIZZ_LENS.at;
  const foot: Vec = [-4.9, -0.95];
  const [wide, tall] = [2.3, 3.3];
  const full = lerp(1.45, 1.62, u);
  const rising = Array.from({ length: 46 }, (_, i): Puff => {
    const up = (hashed(i, 61) + 0.16 * t * (0.6 + 0.8 * hashed(i, 62))) % 1;
    const r =
      (0.03 + 0.06 * hashed(i, 63)) * clamp(1.4 * u - 0.4 * hashed(i, 64));
    return [
      foot[0] + (hashed(i, 65) - 0.5) * 1.7,
      foot[1] + 0.15 + up * (full - 0.2),
      r * (0.5 + 0.5 * up),
    ];
  }).filter((q) => q[2] > 0.008);
  const foam = Array.from({ length: 130 }, (_, i): Puff => [
    foot[0] + (hashed(i, 66) - 0.5) * 1.92,
    foot[1] + full + 0.02 + u * 0.95 * hashed(i, 67),
    u * (0.045 + 0.075 * hashed(i, 68)),
  ]).filter((q) => q[2] > 0.008);
  const held = FIZZES[7]!;
  const k = Math.min(1, Math.floor(step));
  const v = ramp(step - k, 0.12, 0.92);
  const ringed: Vec = [
    lerp(held.at[k]![0], held.at[k + 1]![0], v),
    lerp(held.at[k]![1], held.at[k + 1]![1], v),
  ];
  return [
    stage(),
    group({ key: "theGlass" }, [
      tumbler(
        "glass",
        foot,
        wide,
        tall,
        full,
        ["#f3e6b4aa", "#d9bd6e99"],
        [
          ...(u < 0.99
            ? [
                group({ key: "powder", opacity: Math.max(0.02, 1 - u) }, [
                  path(
                    P.smooth(
                      [
                        [foot[0] - 0.75, foot[1] + 0.12],
                        [foot[0] - 0.3, foot[1] + 0.34],
                        [foot[0] + 0.25, foot[1] + 0.32],
                        [foot[0] + 0.75, foot[1] + 0.12],
                      ],
                      true,
                    ),
                    { key: "heap", fill: "#ffffff", stroke: null, ...BEHIND },
                  ),
                ]),
              ]
            : []),
          ...bubbles("rising", rising),
          ...(foam.length === 0
            ? []
            : [
                group({ key: "foam" }, [
                  dots(foam, "#fdfbf3", {
                    key: "white",
                    opacity: 0.82,
                    ...BEHIND,
                  }),
                ]),
              ]),
        ],
      ),
    ]),
    group({ key: "zoomedToBoth" }, [
      lines(
        [
          [
            [-4.3, 0.15],
            [c[0] - 1.2, c[1] + 1.6],
          ],
          [
            [-4.3, 0.05],
            [c[0] - 1.2, c[1] - 1.6],
          ],
        ],
        0.025,
        { key: "from", stroke: HUE.rim, opacity: 0.8 },
      ),
      ...windowOn(c, FIZZ_LENS.r),
      windowRim(c, FIZZ_LENS.r),
    ]),
    atomsAt("fizzAtoms", FIZZES, step, 0.82),
    group({ key: "itsProton" }, [
      hoops([[...ringed, 0.25]], HUE.gold, 0.05, { key: "ring" }),
    ]),
    ...part("fizzTally", [tally(FIZZES, [3.7, 1.55], 0.17)]),
    notes([
      {
        head: "The equation",
        says: [
          "NaHCO₃ + CH₃COOH →",
          "NaCH₃COO + H₂O + CO₂",
          "The purple one is sodium.",
        ],
        hue: HUE.head,
      },
      {
        head: "It gets colder",
        says: [
          "This one takes in a little heat, and",
          "goes by itself all the same.",
        ],
      },
      {
        head: "Leave the glass open",
        says: [
          "Gas takes far more room than powder.",
          "In a closed bottle it can burst it.",
        ],
        hue: HUE.danger,
      },
    ]),
    ...titles("Why baking soda and vinegar fizz", FIZZ_SAID[saidAt(step)]!),
  ];
}

// ----- "bothWays" ------------------------------------------------------------------------------------------------------------------------

/** The model: of 50, how many are joined, and how many go each way at every moment. */
export const BOTH = { all: 50, joins: 0.2, parts: 0.3 } as const;
export const bothAt = (
  step: number,
): {
  readonly joined: number;
  readonly joins: number;
  readonly parts: number;
} => {
  const end = (BOTH.all * BOTH.joins) / (BOTH.joins + BOTH.parts);
  const joined = end * ramp(step, 0.05, 0.95);
  return {
    joined,
    joins: BOTH.joins * (BOTH.all - joined),
    parts: BOTH.parts * joined,
  };
};
const BOTH_SAID = [
  "In a bottle of soda, carbon dioxide joins with water to make carbonic acid. Just filled, it goes one way.",
  "But carbonic acid falls apart again. Soon as many fall apart as join, and it looks as if nothing happens.",
] as const;
function bothWays({ step, t = 0 }: ReactionsBuild): Element[] {
  const now = bothAt(step);
  const places = spread(BOTH.all, [-2.5, -0.95, 3.2, 2.7], 91, 10);
  const order = places
    .map((_, i) => i)
    .toSorted((a, b) => hashed(a, 93) - hashed(b, 93));
  const joined = new Set(order.slice(0, Math.round(now.joined)));
  const gas = (at: Vec, i: number): Element =>
    still(
      `free${i}`,
      ["carbon", "oxygen", "oxygen"],
      placed("carbonDioxide", at, 0.34, 0.5 * hashed(i, 94)),
      0.34,
    );
  const acid = (at: Vec, i: number): Element =>
    still(
      `joined${i}`,
      ["carbon", "oxygen", "oxygen", "oxygen", "hydrogen", "hydrogen"],
      [
        [0, 0],
        [0, 0.46],
        [-0.42, -0.24],
        [0.42, -0.24],
        [-0.72, 0],
        [0.72, 0],
      ].map((q): Vec => [at[0] + 0.34 * q[0]!, at[1] + 0.34 * q[1]!]),
      0.34,
    );
  const rate = (n: number): number => 0.35 + 0.25 * n;
  return [
    stage(),
    group({ key: "theBottle" }, [
      sodaBottle(
        "bottle",
        [-5.25, -1.1],
        3.95,
        bubbles(
          "fizz",
          Array.from({ length: 16 }, (_, i): Puff => [
            -5.25 + (hashed(i, 95) - 0.5) * 0.95,
            -0.95 + 2.4 * ((hashed(i, 96) + 0.08 * t) % 1),
            0.03 + 0.03 * hashed(i, 97),
          ]),
        ),
      ),
    ]),
    group({ key: "theModel" }, [
      path(P.rect(-2.65, -1.1, 6.0, 3.95, 0.08), {
        key: "water",
        fill: linear([0, 2.85], [0, -1.1], ["#2a5f83", "#193f5c"]),
        stroke: null,
        ...BEHIND,
      }),
      lines(
        [
          [
            [-4.65, 0.75],
            [-2.65, 2.8],
          ],
          [
            [-4.65, 0.65],
            [-2.65, -1.05],
          ],
        ],
        0.025,
        { key: "from", stroke: HUE.rim, opacity: 0.8 },
      ),
      group(
        { key: "stillFree" },
        places.flatMap((p, i) => (joined.has(i) ? [] : [gas(p, i)])),
      ),
      group(
        { key: "nowJoined" },
        places.flatMap((p, i) =>
          joined.has(i)
            ? [
                group({ key: `one${i}` }, [
                  dots([[p[0], p[1], 0.32]], HUE.gold, {
                    key: "halo",
                    opacity: 0.3,
                    ...BEHIND,
                  }),
                  acid(p, i),
                ]),
              ]
            : [],
        ),
      ),
    ]),
    group({ key: "joining" }, [
      arrow(
        "arrow",
        [3.75, 1.55],
        [3.75 + rate(now.joins), 1.55],
        0.34,
        HUE.lower,
      ),
      word(
        "n",
        `${Math.round(now.joins)}`,
        [3.75, 2.25],
        0.44,
        "left",
        HUE.lower,
      ),
      word("is", "join at each moment", [4.4, 2.27], 0.28, "left", HUE.pale),
    ]),
    group({ key: "fallingApart" }, [
      ...(now.parts > 0.3
        ? [
            arrow(
              "arrow",
              [3.75 + rate(now.parts), -0.05],
              [3.75, -0.05],
              0.34,
              HUE.gives,
            ),
          ]
        : []),
      word(
        "n",
        `${Math.round(now.parts)}`,
        [3.75, 0.65],
        0.44,
        "left",
        HUE.gives,
      ),
      word("is", "fall apart", [4.4, 0.67], 0.28, "left", HUE.pale),
      word(
        "haveJoined",
        `${Math.round(now.joined)} of ${BOTH.all} are joined`,
        [3.75, -0.85],
        0.28,
        "left",
        HUE.gold,
      ),
    ]),
    notes([
      {
        head: "It hasn't stopped",
        says: [
          "Both go on all the time, and cancel.",
          "That is a chemical equilibrium.",
        ],
        hue: HUE.head,
      },
      {
        head: "Open the bottle",
        says: [
          "The gas gets away, so more falls apart",
          "than joins. In the end the soda goes",
          "flat.",
        ],
      },
      {
        head: "It is a model",
        says: [
          "50 molecules, with odds chosen so that",
          "both ways show. Soda has its own.",
        ],
      },
    ]),
    ...titles("A reaction that goes both ways", BOTH_SAID[saidAt(step)]!),
  ];
}

// ----- "safety" -----------------------------------------------------------------------------------------------------------------------------

function safety(): Element[] {
  const cards: readonly (readonly [string, string, readonly string[]])[] = [
    [
      "neverMix",
      "Never mix bleach",
      [
        "Not with an acid, such as",
        "vinegar or toilet cleaner,",
        "not with ammonia, and not",
        "with any other cleaner. It",
        "can give off a gas that",
        "harms you.",
      ],
    ],
    [
      "splash",
      "If something splashes",
      [
        "Rinse the eye or the skin",
        "at once with a lot of water,",
        "for at least 15 minutes.",
        "For an eye, get medical help",
        "right away. Don't try to",
        "neutralize it.",
      ],
    ],
    [
      "getHelp",
      "If you breathe fumes",
      [
        "Get into fresh air. In the US,",
        "poison control answers at",
        "1-800-222-1222.",
        "If someone can't breathe well",
        "or won't wake, call your",
        "emergency number.",
      ],
    ],
  ];
  return [
    group({ key: "redBar" }, [
      facets([box(-7.45, 2.35, 7.45, 3.0)], HUE.danger, { key: "bar" }),
      word(
        "says",
        "Two cleaners together can make a dangerous gas. Use one at a time, with a window open.",
        [-7.2, 2.58],
        0.31,
        "left",
        "#ffffff",
      ),
    ]),
    ...cards.map(([key, head, says], i) => {
      const x = -7.45 + i * 5.05;
      return group({ key }, [
        facets([box(x, -2.9, x + 4.8, 2.15)], HUE.card, { key: "card" }),
        facets([box(x, 2.07, x + 4.8, 2.15)], HUE.danger, {
          key: "edge",
          ...BEHIND,
        }),
        facets([box(x + 0.15, 0.35, x + 4.65, 1.95)], "#dfe7ee", {
          key: "picture",
          ...BEHIND,
        }),
        ...(i === 0
          ? [
              bleach([x + 1.25, 0.42]),
              thing("vinegar", [x + 3.0, 0.42], 1.0),
              thing("ammonia", [x + 3.85, 0.42], 1.0),
              lines(
                [
                  [
                    [x + 2.02, 0.95],
                    [x + 2.42, 1.35],
                  ],
                  [
                    [x + 2.02, 1.35],
                    [x + 2.42, 0.95],
                  ],
                ],
                0.11,
                { key: "never", stroke: HUE.danger },
              ),
            ]
          : i === 1
            ? [eye("eye", [x + 2.4, 0.82], 1.25), ...rinsing([x + 2.4, 0.82])]
            : [
                path(P.rect(x + 1.95, 0.45, 0.9, 1.42, 0.13), {
                  key: "phone",
                  fill: linear(
                    [x + 1.95, 0],
                    [x + 2.85, 0],
                    ["#4a545f", "#20262d"],
                  ),
                  stroke: null,
                  ...BEHIND,
                }),
                path(P.rect(x + 2.03, 0.6, 0.74, 1.12, 0.05), {
                  key: "screen",
                  fill: "#eef5fb",
                  stroke: null,
                  ...BEHIND,
                }),
                dots([[x + 2.4, 1.16, 0.25]], "#3f9a5f", {
                  key: "call",
                  ...BEHIND,
                }),
                lines(
                  [
                    [
                      [x + 2.3, 1.26],
                      [x + 2.34, 1.13],
                      [x + 2.43, 1.06],
                      [x + 2.52, 1.07],
                    ],
                  ],
                  0.06,
                  { key: "receiver", stroke: "#ffffff" },
                ),
              ]),
        word("name", head, [x + 0.2, -0.12], 0.34, "left", HUE.danger),
        ...small("says", says, [x + 0.2, -0.58], "left", INK, 0.28),
      ]);
    }),
    ...titles(
      "Chemicals at home: how to keep safe",
      "Bleach, ammonia and drain cleaner are useful, and each is safest by itself.",
    ),
  ];
}
/** Water running from a tap over what is at a point. */
const rinsing = ([x, y]: Vec): Element[] => [
  path(P.rect(x - 0.2, y + 0.86, 0.4, 0.27, 0.05), {
    key: "tap",
    fill: linear(
      [x - 0.2, 0],
      [x + 0.2, 0],
      [
        [0, "#8b98a5"],
        [0.35, "#f2f6f9"],
        [1, "#6d7a87"],
      ],
    ),
    stroke: null,
    ...BEHIND,
  }),
  path(
    P.smooth(
      [
        [x - 0.13, y + 0.86],
        [x - 0.15, y + 0.4],
        [x - 0.42, y + 0.08],
        [x - 0.72, y - 0.24],
        [x - 0.3, y - 0.34],
        [x + 0.3, y - 0.34],
        [x + 0.72, y - 0.24],
        [x + 0.42, y + 0.08],
        [x + 0.15, y + 0.4],
        [x + 0.13, y + 0.86],
      ],
      true,
    ),
    {
      key: "running",
      fill: linear(
        [0, y + 0.86],
        [0, y - 0.34],
        [
          [0, "#58aee4dd"],
          [0.5, "#7cc4eebb"],
          [1, "#9ad5f566"],
        ],
      ),
      stroke: null,
      ...BEHIND,
    },
  ),
  lines(
    [-0.07, 0.05].map((d) => [
      [x + d, y + 0.8],
      [x + 1.1 * d, y + 0.42],
      [x + 4 * d, y + 0.02],
    ]),
    0.035,
    { key: "gleam", stroke: "#ffffff", opacity: 0.75 },
  ),
];
/** A white bleach bottle, its foot at a point, named. */
const bleach = ([x, y]: Vec): Element =>
  group({ key: "bleach" }, [
    path(P.rect(x - 0.42, y, 0.84, 0.95, 0.12), {
      key: "body",
      fill: linear(
        [x - 0.42, 0],
        [x + 0.42, 0],
        [
          [0, "#eef2f6"],
          [0.3, "#ffffff"],
          [1, "#9fb0c0"],
        ],
      ),
      stroke: null,
      ...BEHIND,
    }),
    path(P.rect(x - 0.13, y + 0.93, 0.26, 0.2, 0.03), {
      key: "neck",
      fill: "#a9b8c6",
      stroke: null,
      ...BEHIND,
    }),
    path(P.rect(x - 0.17, y + 1.1, 0.34, 0.2, 0.04), {
      key: "cap",
      fill: "#3f6fa8",
      stroke: null,
      ...BEHIND,
    }),
    facets([box(x - 0.42, y + 0.22, x + 0.42, y + 0.62)], "#3f6fa8", {
      key: "label",
      ...BEHIND,
    }),
    word("name", "bleach", [x, y + 0.34], 0.25, "center", "#ffffff"),
  ]);

// ----- The component -----------------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<ReactionView, (b: ReactionsBuild) => readonly Element[]>
> = {
  burn,
  energy,
  hill,
  speed,
  acids,
  scale,
  rust,
  fizz,
  bothWays,
  safety,
};
const SOLID = ["stage", "redBar", "neverMix", "splash", "getHelp"];
const INKED = ["dark", "bar", "card"];
export const drawReactions = (b: ReactionsBuild): Element[] => [
  group(
    { key: "reactionsDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID, INKED),
  ),
];
export const REACTIONS_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.55, 7.65, 4.25,
];

/** Where a label for each part ends. */
const ANCHORS: Readonly<Record<ReactionView, Record<string, Vec>>> = {
  burn: {
    gasFlame: [-4.75, 0.6],
    zoomedIn: [1.35, 2.8],
    sameAtoms: [1.35, 1.0],
    tallied: [3.55, 1.5],
    equation: [-1.35, 1.2],
  },
  energy: {
    startsAt: [-5.5, -0.25],
    bondsBroken: [-2.9, 1.0],
    bondsMade: [2.7, 1.0],
    leftOver: [7.15, -0.6],
  },
  hill: {
    theHill: [0.63, 1.9],
    hillsBefore: [0.63, 2.7],
    matchLit: [-2.72, 1.9],
    byEnergy: [-5.9, 1.3],
  },
  speed: {
    modelBox: [-3.5, 1.0],
    wentThrough: [0.75, 2.4],
    cutFinely: [2.3, 0.6],
  },
  acids: {
    tank: [0, 2.3],
    acidSide: [-3.8, 0.7],
    baseSide: [3.8, 0.7],
    wall: [0, 1.5],
    litmus: [-6.75, 1.7],
    newWater: SPOTS.met[0]!,
  },
  scale: {
    scaleBar: [0, SCALE_Y],
    theThings: [pHx(7), 1.0],
    tenTimes: [-5.75, 1.4],
    bothEnds: [4.55, 1.5],
  },
  rust: {
    theNail: [-4.8, 0.95],
    zoomedToIron: [1.55, 2.85],
    rustAtoms: [1.55, 0.7],
    rustTally: [3.85, 1.4],
  },
  fizz: {
    theGlass: [-4.9, 0.4],
    zoomedToBoth: [1.55, 2.85],
    fizzAtoms: [1.55, 0.9],
    itsProton: [1.3, 0.5],
    fizzTally: [3.85, 1.6],
  },
  bothWays: {
    theBottle: [-5.25, 0.8],
    theModel: [0.3, 2.8],
    joining: [3.9, 1.55],
    fallingApart: [3.9, -0.05],
  },
  safety: {
    redBar: [-7.3, 2.7],
    neverMix: [-5, 1.9],
    splash: [0, 1.9],
    getHelp: [5, 1.9],
  },
};
export function reactionsAnchors(b: ReactionsBuild): Record<string, Vec> {
  const here = drawnKeys(drawReactions({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(ANCHORS[b.shows]).filter(([key]) => here.has(key)),
  );
}

/** The step a part is first there at, where that isn't the first. */
const FIRST: Readonly<Record<string, number>> = {
  equation: 3,
  bondsMade: 1,
  leftOver: 2,
  hillsBefore: 2,
  byEnergy: 1,
  cutFinely: 3,
  newWater: 3,
  tenTimes: 1,
  bothEnds: 2,
};
const DRAWN: Readonly<Record<string, string>> = Object.fromEntries(
  REACTION_VIEWS.flatMap((v) =>
    Object.keys(ANCHORS[v]).map((key) => [
      key,
      `is drawn with "shows": "${v}"${v === "burn" ? ", the default," : ""} at step ${FIRST[key] ?? 0}`,
    ]),
  ),
);

const props = z.object({
  asset: z.string().optional(),
  /** "burn" gas burning, atom by atom, and its balanced equation; "energy" bonds broken and made; "hill" activation energy, and what a catalyst does; "speed" what makes a reaction faster; "acids" what acids and bases do; "scale" the pH scale; "rust" iron rusting; "fizz" baking soda and vinegar; "bothWays" a reaction that goes both ways; "safety" what never to mix, and what to do. */
  shows: z.enum(REACTION_VIEWS).default("burn"),
  /** "burn": 0 the flame, 1 apart, 2 new company, 3 the equation. "energy": 0 bonds broken, 1 made, 2 what is left over, 3 splitting water. "hill": 0 a match, 1 a hill of its own, 2 with platinum, 3 with an enzyme. "speed": 0 as it is, 1 warmer, 2 more crowded, 3 cut finely. "acids": 0 water, 1 an acid, 2 a base, 3 together. "scale": 0 what stands on it, 1 powers of ten, 2 both ends harm. "rust" and "fizz": 0 before, 1 on the way, 2 after. "bothWays": 0 one way, 1 both. "safety": 0. The first unless given. */
  step: z.number().default(0),
  /** Seconds, which move flames and bubbles. */
  t: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ReactionsBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      last === 0
        ? `with "shows": "${p.shows}" there is one picture, so "step" is 0, and not ${p.step}`
        : `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    t: p.t,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Reactions = component({
  describe:
    "Chemical reactions, acids and bases: what happens to the atoms, and why.",
  props,
  presets: "asset",
  render: (p: Props) => drawReactions(buildOf(p)),
  anchors: (p: Props) => reactionsAnchors(buildOf(p)),
  bounds: () => REACTIONS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawReactions(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
