/**
 * How kidney stones form and pass (notebooks/assets.md, "Kidney stones"):
 * a stone's way from the kidney out, with a close-up that follows it; how
 * it starts on a papilla; where stones were found and which passed, one
 * dot for each person studied; why it hurts; and what more water does.
 *
 * What is counted is counted from what is drawn. In "forms" each bit of
 * calcium oxalate is one of `UNITS`, wherever it has got to (`ledger`).
 * In "passes" the kidney and ureter widen behind the stone by one number,
 * `held`, and the pressure shown is the same number.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, ribbon, soft, spoke } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased, headAt } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const STONE_VIEWS = [
  "passes",
  "forms",
  "places",
  "sizes",
  "pain",
  "water",
] as const;
export type StoneView = (typeof STONE_VIEWS)[number];
export const LAST: Readonly<Record<StoneView, number>> = {
  passes: 6,
  forms: 5,
  places: 1,
  sizes: 1,
  pain: 2,
  water: 3,
};
/** Where each is drawn unless told: the last step, but for "passes", where the stone blocks the ureter. */
export const DRAWN_AT: Readonly<Record<StoneView, number>> = {
  ...LAST,
  passes: 2,
};
export interface StoneBuild {
  readonly shows: StoneView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  page: "#f7eee2",
  kidney: "#b4685b",
  pyramid: "#8f4a42",
  tissue: "#ecc9b8",
  papilla: "#d99a86",
  wall: "#c07a5e",
  urine: "#f7e2a0",
  stone: "#7a5b2e",
  stoneEdge: "#4f3a1a",
  calcium: "#3f6fa8",
  oxalate: "#3d8a5c",
  plaque: "#fbf7ec",
  plaqueEdge: "#8c8573",
  loop: "#8a6fb5",
  vessel: "#b9454d",
  push: "#a02c3a",
  flow: "#3a78a8",
  passed: "#3d8a5c",
  stayed: "#c96a2b",
  quiet: "#9aa4ae",
  bar: "#5d6470",
} as const;
const BEHIND = { container: false } as const;

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.24,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
/** Words on the pale tissue, the same in both themes. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.24,
): Element[] => small(key, says, at, align, size, INK);
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
const between = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
/** An arrow, of one line and its head. */
const arrow = (
  key: string,
  all: readonly (readonly [Vec, Vec])[],
  color: string,
  width = 0.05,
): Element[] =>
  all.length === 0
    ? []
    : [
        lines(
          all.map(([a, b]) => {
            const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
            return [a, between(a, b, 1 - (width * 3) / long)];
          }),
          width,
          { key: `${key}Lines`, stroke: color },
        ),
        facets(
          all.map(([a, b]) =>
            headAt(b, libm.atan2(b[1] - a[1], b[0] - a[0]), width * 3.4),
          ),
          color,
          { key: `${key}Heads`, ...BEHIND },
        ),
      ];

/** Loops wound one way, so that where they overlap they fill as one. */
const wound = (loops: readonly (readonly Vec[])[]): Vec[][] =>
  loops.map((l) => {
    const area = l.reduce((sum, p, i) => {
      const q = l[(i + 1) % l.length]!;
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0);
    return area < 0 ? l.toReversed() : [...l];
  });
/** A circle, or an oval, as a loop. */
const round = (c: Vec, rx: number, ry = rx): Vec[] =>
  Array.from({ length: 48 }, (_, i) => [
    c[0] + rx * libm.cos((i * TAU) / 48),
    c[1] + ry * libm.sin((i * TAU) / 48),
  ]);
/** A line's length so far at each of its points. */
const lengths = (line: readonly Vec[]): number[] => {
  const all = [0];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    all.push(all[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return all;
};
/** The point so far along a line. */
function onLine(line: readonly Vec[], far: number): Vec {
  const all = lengths(line);
  const at = clamp(far, 0, all.at(-1));
  const i = Math.max(
    1,
    all.findIndex((d) => d >= at),
  );
  return between(
    line[i - 1]!,
    line[i]!,
    (at - all[i - 1]!) / (all[i]! - all[i - 1]! || 1),
  );
}
/** A line cut into short pieces of one length. */
const even = (line: readonly Vec[], n: number): Vec[] => {
  const long = lengths(line).at(-1)!;
  return Array.from({ length: n + 1 }, (_, i) => onLine(line, (long * i) / n));
};
/** A line through points, rounded at them. */
const bend = (at: readonly Vec[]): Vec[] => {
  let all = [...at];
  for (let k = 0; k < 3; k++) {
    all = [
      all[0]!,
      ...all
        .slice(1)
        .flatMap((q, i): Vec[] => [
          between(all[i]!, q, 0.25),
          between(all[i]!, q, 0.75),
        ]),
      all.at(-1)!,
    ];
  }
  return all;
};

/** A stone's rough edge, about its middle. */
const rough = (c: Vec, r: number, turn = 0): Vec[] =>
  Array.from({ length: 18 }, (_, i) =>
    spoke(
      c,
      r * (0.88 + 0.12 * (i % 2) + 0.06 * libm.sin(i * 2.4 + 1)),
      turn + (i * TAU) / 18,
    ),
  );
/** A stone, with a few lines across it. */
const stoneAt = (c: Vec, r: number, turn = 0): Element[] => [
  facets([rough(c, r, turn)], HUE.stone, { key: "body", ...BEHIND }),
  lines(
    [0.4, 2.3, 4.1].map((a) => [
      spoke(c, r * 0.15, turn + a),
      spoke(c, r * 0.62, turn + a + 0.35),
    ]),
    r * 0.09,
    { key: "grain", stroke: "#b8955a" },
  ),
];

// ----- The way out ------------------------------------------------------------------------------------------------

/** The kidney, cut open: the person's right one, from the front, so its inner side is on the reader's right. */
const KIDNEY: readonly Vec[] = [
  [-5.2, 2.86],
  [-5.95, 2.78],
  [-6.62, 2.3],
  [-6.95, 1.55],
  [-6.85, 0.8],
  [-6.4, 0.18],
  [-5.75, -0.05],
  [-5.15, 0.12],
  [-4.86, 0.55],
  [-5.0, 0.98],
  [-5.12, 1.4],
  [-4.95, 1.85],
  [-4.68, 2.25],
  [-4.75, 2.66],
];
const MIDDLE: Vec = [-5.8, 1.4];
/** The cups that catch urine: where each opens, and its pyramid's middle outside it. */
const CUPS: readonly { readonly at: Vec; readonly out: Vec }[] = [
  { at: [-5.35, 2.12], out: [-5.18, 2.62] },
  { at: [-6.0, 1.95], out: [-6.35, 2.32] },
  { at: [-6.2, 1.3], out: [-6.72, 1.3] },
  { at: [-5.95, 0.68], out: [-6.32, 0.36] },
];
const PELVIS: Vec = [-5.32, 1.3];
/** Down from the kidney's pelvis to the bladder. */
const URETER = bend([
  PELVIS,
  [-4.85, 1.25],
  [-4.35, 0.95],
  [-4.1, 0.35],
  [-4.05, -0.4],
  [-3.95, -1.0],
  [-3.6, -1.4],
  [-3.15, -1.55],
]);
const BLADDER = { at: [-2.75, -1.5], rx: 0.62, ry: 0.5 } as const;
const URETHRA: readonly Vec[] = [
  [-2.75, -1.9],
  [-2.75, -2.44],
];
/** The stone's way: off the lowest cup's papilla, through the pelvis, down the ureter, and out. */
const WAY: readonly Vec[] = [
  [-6.0, 0.63],
  [-5.82, 0.82],
  [-5.62, 1.02],
  ...URETER,
  [-2.85, -1.72],
  [-2.75, -1.84],
  [-2.75, -2.4],
];
const farOf = (p: Vec): number => {
  const all = lengths(WAY);
  let best = 0;
  let near = Infinity;
  for (let i = 0; i < 600; i++) {
    const s = (all.at(-1)! * i) / 599;
    const [x, y] = onLine(WAY, s);
    const d = Math.hypot(x - p[0], y - p[1]);
    if (d < near) {
      [near, best] = [d, s];
    }
  }
  return best;
};
/** How far along its way the stone is at each step. */
const STOPS: readonly number[] = [
  0,
  0.12,
  farOf([-4.13, 0.45]),
  farOf([-4.03, -0.55]),
  farOf([-3.4, -1.48]),
  farOf([-2.85, -1.72]),
  lengths(WAY).at(-1)!,
];
/** How much urine is held back, 0 to 1: none until the stone sticks, and none once it moves on. */
export const held = (t: number): number =>
  eased(t, 1.6, 2) -
  eased(t, 2.35, 2.75) +
  eased(t, 3.6, 4) -
  eased(t, 4.35, 4.75);
/** Where the stone is: it gets there before the urine backs up. */
export function stonePlace(t: number): { at: Vec; far: number } {
  const i = Math.min(Math.floor(t), STOPS.length - 2);
  const [a, b] = [STOPS[i]!, STOPS[i + 1]!];
  const f =
    i === 1 || i === 3 ? eased(t, i + 0.1, i + 0.6) : eased(t, i + 0.35, i + 1);
  const far = lerp(a, b, f);
  return { at: onLine(WAY, far), far };
}

const TUBE = 0.055;
/** The inside of the kidney and ureter, as wide as the urine held back makes it. */
export function tract(t: number): {
  readonly inside: Vec[][];
  readonly walls: Vec[][];
  readonly wide: number;
} {
  const h = held(t);
  const { far } = stonePlace(t);
  const from = farOf(PELVIS);
  const ureter = even(URETER, 60);
  const long = lengths(ureter).at(-1)!;
  /** Half the ureter's width, so far from the pelvis. */
  const half = (u: number): number => {
    const s = u * long;
    const pelvis = 0.2 * (1 - eased(s, 0.25, 1));
    const above = 1 - eased(s + from, far - 0.34, far + 0.03);
    return TUBE + pelvis + h * above * (0.1 + 0.35 * pelvis);
  };
  const tubes = (more: number): Vec[][] => [
    ribbon(ureter, (u) => half(u) + more),
    ...CUPS.map(({ at }) =>
      ribbon(even([PELVIS, at], 8), () => 0.08 + 0.05 * h + more),
    ),
    ...CUPS.map(({ at }) => round(at, 0.18 + 0.05 * h + more)),
    round(BLADDER.at, BLADDER.rx + more, BLADDER.ry + more),
    ribbon(even(URETHRA, 6), () => 0.07 + more),
  ];
  return {
    inside: wound(tubes(0)),
    walls: wound(tubes(0.05)),
    wide: half(0.35),
  };
}
const grown = (loop: readonly Vec[], k: number): Vec[] =>
  loop.map(([x, y]) => [
    MIDDLE[0] + (x - MIDDLE[0]) * k,
    MIDDLE[1] + (y - MIDDLE[1]) * k,
  ]);

function wayOut(t: number): Element[] {
  const h = held(t);
  const s = tract(t);
  const at = stonePlace(t);
  return [
    facets([box(-7.45, -2.6, -1.75, 3.05)], HUE.page, {
      key: "page",
      ...BEHIND,
    }),
    group({ key: "kidney" }, [
      soft([grown(KIDNEY, 1 + 0.045 * h)], HUE.kidney, {
        key: "body",
        ...BEHIND,
      }),
      facets(
        CUPS.map(({ at: c, out }) => {
          const [dx, dy] = [out[0] - c[0], out[1] - c[1]];
          const d = Math.hypot(dx, dy);
          const n: Vec = [(-dy / d) * 0.3, (dx / d) * 0.3];
          return [
            [c[0] - dx * 0.12, c[1] - dy * 0.12],
            [out[0] + n[0], out[1] + n[1]],
            [out[0] - n[0], out[1] - n[1]],
          ] as Vec[];
        }),
        HUE.pyramid,
        { key: "pyramids", ...BEHIND },
      ),
    ]),
    group({ key: "ureter" }, [
      facets(s.walls.slice(0, 1 + 2 * CUPS.length), HUE.wall, {
        key: "walls",
        ...BEHIND,
      }),
    ]),
    group({ key: "bladder" }, [
      facets(s.walls.slice(1 + 2 * CUPS.length), HUE.wall, {
        key: "walls",
        ...BEHIND,
      }),
    ]),
    group({ key: "urine" }, [
      facets(s.inside, HUE.urine, { key: "inside", ...BEHIND }),
    ]),
    group({ key: "stone" }, stoneAt(at.at, 0.125, at.far * 1.3)),
    ...on("kidneySaid", ["kidney,", "cut open"], [-7.3, -0.4]),
    ...on("ureterSaid", ["ureter"], [-4.35, -0.55], "right"),
    ...on("bladderSaid", ["bladder"], [-3.45, -2.1], "right"),
  ];
}

/** The close-up's shape at each step: the inside's half width above the stone, at it, and below. */
const SEEN = [
  { above: 1.35, below: 1.35, end: 1.35, at: [-0.02, 1.7], open: 1 },
  { above: 1.35, below: 1.35, end: 1.35, at: [0.35, -0.42], open: 1 },
  { above: 0.95, below: 0.24, end: 0.24, at: [0, 0.95], open: 0 },
  { above: 0.56, below: 0.56, end: 0.56, at: [-0.14, 0.95], open: 1 },
  { above: 0.95, below: 0.24, end: 1.35, at: [0, 0.95], open: 0 },
  { above: 1.35, below: 1.35, end: 1.35, at: [0.1, -0.42], open: 1 },
  { above: 0.56, below: 0.56, end: 0.56, at: [-0.14, 0.2], open: 1 },
] as const;
const VIEW_R = 0.42;
interface Close {
  readonly above: number;
  readonly below: number;
  readonly end: number;
  readonly at: Vec;
  /** How freely urine gets by, 0 to 1. */
  readonly open: number;
  /** How plain the papilla is that the stone grew on. */
  readonly papilla: number;
}
export function closeUp(t: number): Close {
  const i = Math.min(Math.floor(t), SEEN.length - 2);
  const f =
    i === 1 || i === 3 ? eased(t, i + 0.1, i + 0.7) : eased(t, i + 0.3, i + 1);
  const [a, b] = [SEEN[i]!, SEEN[i + 1]!];
  return {
    above: lerp(a.above, b.above, f),
    below: lerp(a.below, b.below, f),
    end: lerp(a.end, b.end, f),
    at: between(a.at, b.at, f),
    open: lerp(a.open, b.open, f),
    papilla: 1 - eased(t, 1.05, 1.5),
  };
}
/** A close-up in a box, `x` its middle. */
function lens(c: Close, x: number, y0: number, y1: number): Element[] {
  const n = 40;
  const top = y1 - 0.02;
  const low = y0 + 0.02;
  const half = (y: number): number => {
    const near = lerp(
      c.below,
      c.above,
      eased(y, c.at[1] - 0.3, c.at[1] + 0.35),
    );
    return lerp(c.end, near, eased(y, low + 0.15, low + 0.75));
  };
  const side = (more: number): Vec[] => {
    const all = Array.from({ length: n + 1 }, (_, i): [number, number] => {
      const y = lerp(top, low, i / n);
      return [Math.min(half(y) + more, 1.93), y];
    });
    return [
      ...all.map(([w, y]): Vec => [x + w, y]),
      ...all.toReversed().map(([w, y]): Vec => [x - w, y]),
    ];
  };
  const stone: Vec = [x + c.at[0], c.at[1]];
  const blocked = 1 - c.open;
  const by = half(c.at[1]) - 0.16;
  return [
    facets([box(x - 1.95, y0, x + 1.95, y1)], HUE.tissue, {
      key: "tissue",
      ...BEHIND,
    }),
    facets([side(0.12)], HUE.wall, { key: "walls", ...BEHIND }),
    facets([side(0)], HUE.urine, { key: "inside", ...BEHIND }),
    ...part(
      "papilla",
      [
        facets(
          [
            [
              [x - 1.1, top],
              ...Array.from({ length: 21 }, (_, i): Vec => {
                const u = i / 10 - 1;
                return [x + 1.1 * u, top - 0.98 * (1 - u * u)];
              }),
              [x + 1.1, top],
            ],
          ],
          HUE.papilla,
          { key: "body", ...BEHIND },
        ),
      ],
      c.papilla,
    ),
    ...part("stone", stoneAt(stone, VIEW_R, c.at[1])),
    ...part(
      "flow",
      arrow(
        "flow",
        // On both sides where there is room, and else on the free side.
        (by > 0.9 ? [-1.12, 1.12] : [by + 0.02]).map(
          (dx): readonly [Vec, Vec] => {
            const y = Math.max(c.at[1] + 0.05, y0 + 0.95);
            return [
              [x + dx, y + 0.75],
              [x + dx, y - 0.75],
            ];
          },
        ),
        HUE.flow,
      ),
      clamp(c.open * 2 - 1),
    ),
    ...part(
      "push",
      arrow(
        "push",
        [0.95, 1.5].flatMap((up) =>
          [-1, 1].map((s): readonly [Vec, Vec] => [
            [x + s * 0.3, c.at[1] + up],
            [x + s * (c.above - 0.06), c.at[1] + up],
          ]),
        ),
        HUE.push,
      ),
      clamp(blocked * 2 - 1),
    ),
  ];
}

export const PASSES_SAID = [
  "A stone grows on the kidney's inside. Urine gets by, and often nothing is felt.",
  "It comes loose. While urine still gets by, it can lie there unnoticed for years.",
  "It sticks in the ureter. Urine backs up behind it, and that is thought to hurt most.",
  "It moves on. Urine gets past, the pressure falls, and the pain can ease.",
  "The place most stones were found: where the ureter goes into the bladder.",
  "It drops into the bladder. Nothing holds the urine back now.",
  "It goes out with the urine.",
];
/** What is felt goes by the pressure drawn. */
const feltAt = (t: number): string =>
  held(t) > 0.5
    ? "pain, often in waves"
    : t < 2
      ? "often nothing"
      : t < 4
        ? "the pain can ease"
        : "less, or nothing";
const INSIDE = [
  "a cup of the kidney",
  "a cup of the kidney",
  "the ureter, high up",
  "the ureter",
  "its way into the bladder",
  "the bladder",
  "the way out of the bladder",
];
const PASSES_NOTE: readonly (readonly string[])[] = [
  [
    "The stone is drawn too large for the kidney. In the close-up it is",
    "still held to the papilla, the tip that urine drips from.",
  ],
  [
    "Of 395 people with stones and no pain, found by chance on scans,",
    "4 in 5 had none over a ten-year span (2010).",
  ],
  [
    "In 15 people, more pressure in the kidney's inside went with more",
    "pain (2012). It is the main explanation, but people were seldom measured.",
  ],
  [
    "A ureter squeezes in waves that carry urine down. It takes days or",
    "weeks: about 8 days for stones up to 2 mm, 22 for those of 4 or more,",
    "on average, in people whose stones passed (1999).",
  ],
  [
    "On scans of 94 people who came in with the pain, 57 of the stones",
    "were here (2009).",
  ],
  ["The bladder's way out is drawn short, with no sex shown."],
  [
    "Not every stone gets this far by itself: 312 of 392 people's stones",
    "did within 20 weeks (2017).",
  ],
];

function passes({ step: t }: StoneBuild): Element[] {
  // The words change where the stone sticks or lets go.
  const n = Math.floor(t + 0.45);
  const { at } = stonePlace(t);
  const [x, y0, y1] = [0.65, -1.05, 3.05];
  const h = held(t);
  const bar = { x: 3.2, y: 2.15, long: 3.9 };
  return [
    ...wayOut(t),
    group({ key: "leader" }, [
      lines(
        [
          [
            [at[0] + 0.17, at[1] + 0.05],
            [x - 1.95, y1],
          ],
          [
            [at[0] + 0.17, at[1] - 0.05],
            [x - 1.95, y0],
          ],
        ],
        0.025,
        { key: "lines", stroke: HUE.said },
      ),
    ]),
    group({ key: "closeUp" }, lens(closeUp(t), x, y0, y1)),
    ...part("pressure", [
      ...small("pressureSaid", ["pressure behind the stone"], [bar.x, 2.75]),
      facets([box(bar.x, bar.y, bar.x + bar.long, bar.y + 0.28)], "#d9dde2", {
        key: "track",
        ...BEHIND,
      }),
      facets(
        [box(bar.x, bar.y, bar.x + bar.long * (0.18 + 0.67 * h), bar.y + 0.28)],
        HUE.push,
        { key: "fill", ...BEHIND },
      ),
      ...small("usual", ["usual"], [bar.x, 1.92]),
      ...small("raised", ["raised"], [bar.x + bar.long, 1.92], "right"),
    ]),
    ...part("felt", [
      ...small("feltSaid", ["what is felt"], [bar.x, 1.2]),
      word("feeling", feltAt(t), [bar.x, 0.82], 0.32, "left"),
    ]),
    ...small("inside", ["in the close-up"], [bar.x, 0.1]),
    word("insideOf", INSIDE[n]!, [bar.x, -0.28], 0.32, "left"),
    ...small("note", PASSES_NOTE[n]!, [-1.3, -1.45]),
    ...titles("How a kidney stone passes", PASSES_SAID[n]!),
  ];
}

// ----- How one starts ---------------------------------------------------------------------------------------------

/** Every bit of calcium oxalate that comes with the urine in "forms". */
export const UNITS = 60;
/** Those that end in the stone. */
export const IN_STONE = 26;
const PAP = { x: -3.6, tip: 0.6, top: 3.05, wide: 2 } as const;
/** Half the papilla's width at a height. */
const papHalf = (y: number): number =>
  PAP.wide * Math.sqrt(clamp((y - PAP.tip) / (PAP.top - PAP.tip)));
/** Where the stone sits on the papilla, and which way is out. */
const SEAT: Vec = [PAP.x + papHalf(1.2), 1.2];
const OUT = -0.72;
const LAIN: Vec = [-2.95, -0.75];
const DUCTS: readonly (readonly Vec[])[] = [
  [
    [-4.35, 2.92],
    [-4.2, 1.9],
    [-3.95, 0.86],
  ],
  [
    [-3.62, 2.92],
    [-3.62, 1.8],
    [-3.6, 0.62],
  ],
  [
    [-3.0, 2.92],
    [-3.08, 1.9],
    [-3.28, 0.84],
  ],
];

/** Half the cup's width at a height: wide, and then the way down to the pelvis. */
const cupHalf = (y: number): number => lerp(0.75, 3.15, eased(y, -2.5, -0.2));
/** A place in the cup's urine, clear of the papilla and of where the stone will be. */
const HOME: readonly Vec[] = (() => {
  const all: Vec[] = [];
  for (let j = 0; j < 11; j++) {
    for (let i = 0; i < 16; i++) {
      const y = 1.9 - j * 0.36 + 0.06 * libm.sin(i * 5.1 + j);
      const x = PAP.x - 3 + i * 0.4 + 0.07 * libm.sin(i * 3.7 + j * 2.1);
      const clear =
        Math.abs(x - PAP.x) > papHalf(y) + 0.24 || y < PAP.tip - 0.3;
      const seat = Math.hypot(x - SEAT[0] - 0.35, y - SEAT[1] + 0.3);
      const lain = Math.hypot(x - LAIN[0], y - LAIN[1]);
      if (
        clear &&
        seat > 1.15 &&
        lain > 0.95 &&
        Math.hypot(x + 1.75, y - 1.9) > 0.5 &&
        Math.abs(x - PAP.x) < cupHalf(y) - 0.25
      ) {
        all.push([x, y]);
      }
    }
  }
  // Taken from all over, not row by row, and no place twice.
  return all
    .map((p, i) => ({ p, order: (i * 0.618034) % 1 }))
    .toSorted((a, b) => a.order - b.order)
    .slice(0, UNITS)
    .map(({ p }) => p);
})();

export type Where = "duct" | "cup" | "stone" | "gone";
export interface Unit {
  readonly at: Vec;
  readonly where: Where;
}
/** How many come by each step, how many settle in it, and how many are carried off in it. */
const BY_STEP = [
  { come: 12, settle: 0, go: 0 },
  { come: 18, settle: 0, go: 0 },
  { come: 8, settle: 0, go: 3 },
  { come: 10, settle: 11, go: 6 },
  { come: 8, settle: 15, go: 6 },
  { come: 4, settle: 0, go: 6 },
] as const;
/** So many times spread between two. */
const spread = (n: number, a: number, b: number): number[] =>
  Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(n - 1, 1));
/**
 * When each comes, and what becomes of it. Nothing is halfway at a whole
 * step but the last three to come, which are still in the ducts.
 */
const FATE: readonly {
  readonly comes: number;
  readonly settles?: number;
  readonly goes?: number;
  readonly k: number;
}[] = (() => {
  const comes = BY_STEP.flatMap(({ come }, s) => [
    ...(s === 0
      ? spread(come - 3, -1, -1)
      : spread(come - 3, s - 0.96, s - 0.46)),
    s - 0.17,
    s - 0.12,
    s - 0.07,
  ]);
  const settles = BY_STEP.flatMap(({ settle }, s) =>
    spread(settle, s - 0.6, s - 0.02),
  );
  const goes = BY_STEP.flatMap(({ go }, s) => spread(go, s - 0.95, s - 0.45));
  let stone = 0;
  let gone = 0;
  return comes.map((at, i) => {
    if (i % 5 !== 1 && i % 5 !== 4 && stone < IN_STONE) {
      const k = stone++;
      return { comes: at, settles: settles[k]!, k };
    }
    const k = gone++;
    return k < goes.length
      ? { comes: at, goes: goes[k]!, k }
      : { comes: at, k };
  });
})();
const GRAIN = 0.148;
/** Where each bit is in the stone, from its seat: layer on layer, out from the papilla. */
const inStone = (k: number): Vec => {
  const r = GRAIN * Math.sqrt(k + 0.4);
  const a = (((k * 0.618034) % 1) - 0.5) * 2.7;
  return spoke([0, 0], r, a);
};
/** How big the stone is with so many bits in it: as many again take as much room again. */
export const stoneReach = (n: number): number =>
  n === 0 ? 0 : GRAIN * Math.sqrt(n) + 0.09;
/** The stone's own place and turn: on its seat, and then loose in the cup. */
const seated = (t: number): { at: Vec; turn: number } => {
  const f = eased(t, 4.2, 4.9);
  return {
    at: between(SEAT, [LAIN[0] - 0.3, LAIN[1] - 0.1], f),
    turn: lerp(OUT, 0.25, f),
  };
};
const placed = (p: Vec, s: { at: Vec; turn: number }): Vec => {
  const [c, q] = [libm.cos(s.turn), libm.sin(s.turn)];
  return [s.at[0] + p[0] * c - p[1] * q, s.at[1] + p[0] * q + p[1] * c];
};

export function units(t: number): Unit[] {
  const s = seated(t);
  return FATE.flatMap((u, i): Unit[] => {
    if (t < u.comes) {
      return [];
    }
    const duct = DUCTS[i % 3]!;
    const long = lengths(duct).at(-1)!;
    const f = clamp((t - u.comes) / 0.45);
    if (f < 0.45) {
      return [{ at: onLine(duct, (long * f) / 0.45), where: "duct" }];
    }
    const home = HOME[i]!;
    // Around the papilla's tip, never through it.
    const under: Vec = [home[0], Math.min(home[1], 0.2)];
    const run = (line: readonly Vec[], far: number): Vec =>
      onLine(line, lengths(line).at(-1)! * far);
    const cup = run([duct.at(-1)!, under, home], eased(f, 0.45, 1));
    if (u.settles !== undefined) {
      const got = eased(t, u.settles - 0.4, u.settles);
      const seat = placed(inStone(u.k), s);
      return [
        got === 1
          ? { at: seat, where: "stone" }
          : {
              at:
                got === 0
                  ? cup
                  : run(
                      [cup, under, [SEAT[0] + 0.9, SEAT[1] - 0.8], seat],
                      got,
                    ),
              where: "cup",
            },
      ];
    }
    if (u.goes !== undefined) {
      const g = eased(t, u.goes, u.goes + 0.4);
      const side = home[0] - PAP.x;
      const out: Vec = [PAP.x + 0.15 * side, -2.42];
      return [
        {
          at:
            g === 0
              ? cup
              : run([cup, under, [PAP.x + 0.3 * side, -1.4], out], g),
          where: g === 1 ? "gone" : "cup",
        },
      ];
    }
    return [{ at: cup, where: "cup" }];
  });
}
/** How many are where, counted from where they are drawn; those carried off have left the picture. */
export function ledger(t: number): Readonly<Record<Where, number>> & {
  readonly all: number;
} {
  const all = units(t);
  const n = (w: Where): number => all.filter((u) => u.where === w).length;
  return {
    all: all.length,
    duct: n("duct"),
    cup: n("cup"),
    stone: n("stone"),
    gone: n("gone"),
  };
}

export const FORMS_SAID = [
  "Urine drips from a papilla into a cup. In it are calcium and oxalate, dissolved.",
  "The kidney takes water back, and urine comes to hold more than would stay dissolved.",
  "In many people, a patch of calcium phosphate has built up under the tip's lining.",
  "Where the patch is exposed to the urine, calcium oxalate starts to settle on it.",
  "It grows layer on layer, held to the papilla.",
  "Then it comes loose, a kidney stone.",
];
const FORMS_NOTE: readonly (readonly string[])[] = [
  [
    "Of 43,545 stones, one to",
    "a person, sent to one US",
    "laboratory in 2010, 67%",
    "were mostly calcium",
    "oxalate.",
  ],
  [
    "That alone is common: on",
    "average, the urine of 101",
    "people with no stones held",
    "too much as well (1996).",
  ],
  [
    "Randall's plaque, seen in",
    "people's kidneys during",
    "surgery. Just where it",
    "starts, and why, is still",
    "debated.",
  ],
  [
    "Urine often holds enough",
    "for a crystal to grow on",
    "something, though not to",
    "start one from nothing.",
  ],
  [
    "Of 115 stones taken from",
    "9 people, 81 were held to",
    "such a patch (2009).",
  ],
  [
    "Others start on plugs in",
    "the ducts, or free in the",
    "urine. Much of what is",
    "known of that comes from",
    "animals and cells in dishes.",
  ],
];
const pairs = (
  at: readonly Vec[],
  gap: number,
  r: number,
): [Element, Element] | [] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x - gap, y, r] as const),
          HUE.calcium,
          { key: "calcium", ...BEHIND },
        ),
        dots(
          at.map(([x, y]) => [x + gap, y, r] as const),
          HUE.oxalate,
          { key: "oxalate", ...BEHIND },
        ),
      ];

function forms({ step: t }: StoneBuild): Element[] {
  const n = saidAt(t);
  const all = units(t);
  const of = ledger(t);
  const at = (w: readonly Where[]): Vec[] =>
    all.filter((u) => w.includes(u.where)).map((u) => u.at);
  const s = seated(t);
  const reach = stoneReach(of.stone);
  const edge: Vec[] = Array.from({ length: 25 }, (_, i) => {
    const a = lerp(-1.62, 1.62, i / 24);
    return placed(
      spoke([0, 0], reach * (1 + 0.05 * libm.sin(i * 2.4) + 0.02 * (i % 2)), a),
      s,
    );
  });
  const cup = Array.from({ length: 31 }, (_, i): [number, number] => {
    const y = lerp(2.3, -2.6, i / 30);
    return [cupHalf(y), y];
  });
  const cupShape = (more: number): Vec[] => [
    ...cup.map(([w, y]): Vec => [PAP.x + w + more, y]),
    ...cup.toReversed().map(([w, y]): Vec => [PAP.x - w - more, y]),
  ];
  const papilla = Array.from({ length: 33 }, (_, i): Vec => {
    const u = (i / 32) * 2 - 1;
    const w = PAP.wide * u;
    return [PAP.x + w, PAP.tip + (PAP.top - PAP.tip) * u * u];
  });
  const patch = eased(t, 1.2, 2);
  // Along the papilla's own edge, and into it.
  const lie = (y: number, deep: number): Vec => [
    PAP.x + papHalf(y) - deep,
    y + deep * 0.35,
  ];
  // Thick in the middle, and thinning to nothing at each end.
  const plaque = Array.from({ length: 32 }, (_, i): Vec => {
    const u = i < 16 ? i / 16 : 2 - i / 16;
    const thick = i < 16 ? 0 : 0.3 * patch * Math.sqrt(4 * u * (1 - u));
    return lie(lerp(0.88, 1.56, u), 0.03 + thick);
  });
  const rows: readonly (readonly [string, string, number])[] = [
    ["duct", "in the ducts", of.duct],
    ["cup", "dissolved, in the cup", of.cup],
    ["stone", "in the stone", of.stone],
    ["gone", "carried off", of.gone],
  ];
  const X = 0.15;
  return [
    facets([box(-7.45, -2.6, -0.15, 3.05)], HUE.tissue, {
      key: "page",
      ...BEHIND,
    }),
    group({ key: "cup" }, [
      facets([cupShape(0.1)], HUE.wall, { key: "walls", ...BEHIND }),
      facets([cupShape(0)], HUE.urine, { key: "inside", ...BEHIND }),
    ]),
    ...(of.stone === 0
      ? []
      : part("stone", [
          facets([edge], "#c9ab74", { key: "body", ...BEHIND }),
          ...pairs(at(["stone"]), 0.045, 0.045),
          lines([[...edge, edge[0]!]], 0.03, {
            key: "rim",
            stroke: HUE.stoneEdge,
          }),
        ])),
    group({ key: "papilla" }, [
      facets([papilla], HUE.papilla, { key: "body", ...BEHIND }),
      facets(
        DUCTS.map((d) => ribbon(even(bend(d), 14), () => 0.13)),
        HUE.urine,
        { key: "ducts", ...BEHIND },
      ),
      lines(
        [
          bend([
            [-2.62, 3.02],
            [-2.68, 2.0],
            [-2.66, 1.62],
            [-2.48, 1.62],
            [-2.42, 2.0],
            [-2.3, 3.02],
          ]),
        ],
        0.05,
        { key: "loop", stroke: HUE.loop },
      ),
      lines([papilla], 0.05, { key: "lining", stroke: HUE.wall }),
    ]),
    ...part(
      "plaque",
      [
        facets([plaque], HUE.plaque, { key: "patch", ...BEHIND }),
        lines([[...plaque, plaque[0]!]], 0.03, {
          key: "rim",
          stroke: HUE.plaqueEdge,
        }),
      ],
      patch,
    ),
    ...part("dissolved", pairs(at(["duct", "cup"]), 0.075, 0.05)),
    ...on("papillaSaid", ["papilla"], [-4.62, 2.72], "right"),
    ...on("loopWord", ["loop", "of Henle"], [-1.45, 2.78]),
    group({ key: "loopLeader" }, [
      lines(
        [
          [
            [-1.52, 2.78],
            [-2.27, 2.78],
          ],
        ],
        0.025,
        { key: "line", stroke: INK },
      ),
    ]),
    ...on("cupWord", ["cup of", "the kidney"], [-7.3, -1.75]),
    ...on("downSaid", ["to the ureter"], [-2.65, -2.38]),
    ...part(
      "plaqueSaid",
      on("plaqueWord", ["patch"], [-1.98, 1.86]),
      comes(t, 2) * (1 - eased(t, 2.3, 2.7)),
    ),
    ...part("counts", [
      dots([[X + 0.1, 2.83, 0.08]], HUE.calcium, {
        key: "calciumMark",
        ...BEHIND,
      }),
      dots([[X + 0.1, 2.45, 0.08]], HUE.oxalate, {
        key: "oxalateMark",
        ...BEHIND,
      }),
      ...small("calciumSaid", ["calcium"], [X + 0.32, 2.76]),
      ...small("oxalateSaid", ["oxalate"], [X + 0.32, 2.38]),
      ...small("allSaid", ["pairs so far"], [X, 1.72], "left", 0.25),
      word("allOf", String(of.all), [X + 3.05, 1.72], 0.25, "right"),
      ...rows.flatMap(([key, says, count], i) => [
        ...small(`${key}Said`, [says], [X + 0.2, 1.32 - i * 0.36]),
        word(
          `${key}Of`,
          String(count),
          [X + 3.05, 1.32 - i * 0.36],
          0.24,
          "right",
        ),
      ]),
    ]),
    ...small("note", FORMS_NOTE[n]!, [X + 3.75, 2.76], "left", 0.25),
    ...titles("How a kidney stone forms", FORMS_SAID[n]!),
  ];
}

// ----- Where they were found --------------------------------------------------------------------------------------

/** Where 94 people's stones were when they came in with the pain (Eisner and others, 2009). */
export const FOUND = [
  { key: "top", n: 10, says: "where it leaves the kidney", taught: true },
  { key: "upper", n: 22, says: "the upper stretch", taught: false },
  {
    key: "crossing",
    n: 1,
    says: "where it crosses the leg's vessels",
    taught: true,
  },
  { key: "lower", n: 4, says: "the lower stretch", taught: false },
  { key: "entry", n: 57, says: "where it enters the bladder", taught: true },
] as const;
const LONG_URETER = bend([
  [-6.35, 2.35],
  [-5.75, 2.2],
  [-5.35, 1.7],
  [-5.25, 0.9],
  [-5.2, 0.1],
  [-5.3, -0.7],
  [-5.15, -1.4],
  [-4.6, -1.85],
]);
const SITES: readonly number[] = [0.13, 0.37, 0.6, 0.78, 0.97];
const ROWS: readonly number[] = [2.45, 1.4, 0.45, -0.45, -1.5];
export const PLACES_SAID = [
  "Books name three narrow places where stones are said to catch.",
  "In 94 people who came in with the pain, stones were mostly in two places: high up, and at the end.",
];

function places({ step: t }: StoneBuild): Element[] {
  const long = lengths(LONG_URETER).at(-1)!;
  const at = SITES.map((s) => onLine(LONG_URETER, s * long));
  const here = comes(t, 1);
  const X = -2.7;
  const tubes = (more: number): Vec[][] =>
    wound([
      ribbon(even(LONG_URETER, 60), () => 0.08 + more),
      ribbon(
        even(
          [
            [-6.75, 2.4],
            [-6.1, 2.33],
          ],
          16,
        ),
        (u) => lerp(0.24, 0.08, eased(u, 0, 1)) + more,
      ),
      round([-6.85, 2.42], 0.34 + more, 0.4 + more),
      round([-4.08, -1.98], 0.48 + more, 0.42 + more),
    ]);
  return [
    facets([box(-7.45, -2.6, -3.45, 3.05)], HUE.page, {
      key: "page",
      ...BEHIND,
    }),
    group({ key: "vessels" }, [
      facets(
        [
          ribbon(
            even(
              [
                [-4.1, 0.55],
                [-5.3, -0.05],
                [-6.7, -1.0],
              ],
              20,
            ),
            () => 0.15,
          ),
        ],
        HUE.vessel,
        { key: "body", ...BEHIND },
      ),
      facets(
        [
          ribbon(
            even(
              [
                [-4.0, 0.2],
                [-5.2, -0.4],
                [-6.45, -1.25],
              ],
              20,
            ),
            () => 0.15,
          ),
        ],
        "#5a78a8",
        { key: "vein", ...BEHIND },
      ),
    ]),
    group({ key: "ureter" }, [
      facets(tubes(0.06).slice(0, 3), HUE.wall, { key: "walls", ...BEHIND }),
    ]),
    group({ key: "bladder" }, [
      facets(tubes(0.06).slice(3), HUE.wall, { key: "walls", ...BEHIND }),
    ]),
    group({ key: "urine" }, [
      facets(tubes(0), HUE.urine, { key: "inside", ...BEHIND }),
    ]),
    group({ key: "leaders" }, [
      lines(
        at.map((p, i) => [
          p,
          [-3.2, ROWS[i]! + 0.1],
          [X - 0.12, ROWS[i]! + 0.1],
        ]),
        0.025,
        { key: "lines", stroke: HUE.said },
      ),
    ]),
    group({ key: "taught" }, [
      hoops(
        FOUND.flatMap((f, i) => (f.taught ? [[...at[i]!, 0.24] as const] : [])),
        HUE.push,
        0.045,
        { key: "rings" },
      ),
    ]),
    ...FOUND.flatMap((f, i) => [
      ...small(`${f.key}Said`, [f.says], [X, ROWS[i]! + 0.03], "left", 0.26),
      ...(f.taught
        ? small(
            `${f.key}Taught`,
            ["taught as narrow"],
            [X + 4.55, ROWS[i]! + 0.03],
            "left",
            0.24,
            "#c4505c",
          )
        : []),
    ]),
    ...part(
      "found",
      [
        dots(
          FOUND.flatMap((f, i) =>
            Array.from(
              { length: f.n },
              (_, j) =>
                [
                  X + 0.1 + (j % 29) * 0.2,
                  ROWS[i]! - 0.36 - Math.floor(j / 29) * 0.2,
                  0.075,
                ] as const,
            ),
          ),
          "#b8893c",
          { key: "stones", ...BEHIND },
        ),
        ...FOUND.map((f, i) =>
          word(
            `${f.key}Of`,
            `${f.n} of 94`,
            [7.4, ROWS[i]! + 0.03],
            0.26,
            "right",
          ),
        ),
      ],
      here,
    ),
    ...small(
      "note",
      saidAt(t) === 0
        ? [
            "Drawn longer and wider than it is. The rings mark the three places.",
          ]
        : [
            "From scans, a dot for each person's stone (2009). X-rays of 622 people sent for treatment had the same",
            "two peaks (2013). They show where stones were that day, not every place one stopped.",
          ],
      [-7.45, -2.88],
      "left",
      0.24,
    ),
    ...titles("Where a stone catches on its way down", PLACES_SAID[saidAt(t)]!),
  ];
}

// ----- Which passed -----------------------------------------------------------------------------------------------

/** 392 stones by width, and how many passed by themselves within 20 weeks (Jendeberg and others, 2017). */
export const WIDTHS = [
  { key: "w2", says: "up to 2.4 mm", n: 84, passed: 82 },
  { key: "w3", says: "2.5 to 3.4 mm", n: 121, passed: 119 },
  { key: "w4", says: "3.5 to 4.4 mm", n: 83, passed: 67 },
  { key: "w5", says: "4.5 to 5.4 mm", n: 48, passed: 31 },
  { key: "w6", says: "5.5 to 6.4 mm", n: 33, passed: 11 },
  { key: "w7", says: "6.5 mm or more", n: 23, passed: 2 },
] as const;
export const SIZES_SAID = [
  "392 people's stones, each a dot, by how wide it was on a scan of the ureter.",
  "Within 20 weeks nearly all the narrow ones had passed by themselves, and few wide ones.",
];
const percent = (a: number, b: number): string =>
  `${Math.round((100 * a) / b)}%`;

function sizes({ step: t }: StoneBuild): Element[] {
  const here = comes(t, 1);
  const ACROSS = 9;
  const [X, WIDE, LOW, GAP] = [-6.95, 2.42, -1.2, 0.235];
  const at = (col: number, j: number): readonly [number, number, number] => [
    X + col * WIDE + (j % ACROSS) * GAP,
    LOW + Math.floor(j / ACROSS) * GAP,
    0.088,
  ];
  return [
    ...WIDTHS.map((w, c) =>
      group({ key: w.key }, [
        dots(
          Array.from({ length: w.passed }, (_, j) => at(c, j)),
          mix("#b8893c", HUE.passed, here),
          { key: "passed", ...BEHIND },
        ),
        dots(
          Array.from({ length: w.n - w.passed }, (_, j) => at(c, w.passed + j)),
          mix("#b8893c", HUE.stayed, here),
          { key: "stayed", ...BEHIND },
        ),
        ...small(
          "wide",
          [w.says],
          [X + c * WIDE + 4 * GAP, -1.62],
          "center",
          0.26,
        ),
      ]),
    ),
    ...part(
      "shares",
      WIDTHS.flatMap((w, c) => [
        word(
          `${w.key}Share`,
          percent(w.passed, w.n),
          [X + c * WIDE + 4 * GAP, -2.02],
          0.34,
          "center",
          "#4f9a6d",
        ),
        ...small(
          `${w.key}Of`,
          [`${w.passed} of ${w.n}`],
          [X + c * WIDE + 4 * GAP, -2.38],
          "center",
          0.24,
        ),
      ]),
      here,
    ),
    ...part(
      "key",
      [
        dots([[2.75, 2.83, 0.1]], HUE.passed, { key: "yes", ...BEHIND }),
        dots([[2.75, 2.48, 0.1]], HUE.stayed, { key: "no", ...BEHIND }),
        ...small("yesSaid", ["passed by itself"], [2.95, 2.75], "left", 0.24),
        ...small(
          "noSaid",
          ["didn't: 73 of these 80 were treated"],
          [2.95, 2.4],
          "left",
          0.24,
        ),
      ],
      here,
    ),
    ...small(
      "note",
      saidAt(t) === 0
        ? [
            "One Swedish hospital, 2012 to 2014, people who came in with the pain.",
          ]
        : [
            "One Swedish hospital, 2012 to 2014. Of stones found in the upper ureter 55% passed, and 91% of those found lower.",
            "What happened to these people doesn't say what one person's stone will do.",
          ],
      [-7.45, -2.84],
      "left",
      0.24,
    ),
    ...titles("Which stones pass by themselves", SIZES_SAID[saidAt(t)]!),
  ];
}

// ----- Why it hurts -----------------------------------------------------------------------------------------------

/** People with stones and no symptoms, found by scans for something else, and those with any over a ten-year span (Boyce and others, 2010). */
export const QUIET = { people: 395, later: 81 } as const;
export const PAIN_SAID = [
  "A stone that lets urine by often causes no pain at all.",
  "One that blocks the ureter does: urine backs up and stretches what holds it.",
  "Pressure is thought to be the main cause. The ureter also cramps around the stone.",
];

function pain({ step: t }: StoneBuild): Element[] {
  const [y0, y1] = [-0.55, 3.05];
  const left: Close = {
    above: 1.35,
    below: 1.35,
    end: 1.35,
    at: [0.3, 0.05],
    open: 1,
    papilla: 1,
  };
  const right: Close = {
    above: lerp(0.3, 0.95, eased(t, 0.4, 1)),
    below: 0.24,
    end: 0.24,
    at: [0, 0.85],
    open: 1 - eased(t, 0.3, 0.7),
    papilla: 0,
  };
  return [
    group({ key: "quiet" }, lens(left, -5.5, y0, y1)),
    ...part("blocked", lens(right, 0.1, y0, y1), comes(t, 1)),
    group({ key: "people" }, [
      dots(
        Array.from(
          { length: QUIET.people },
          (_, j) =>
            [
              -7.38 + (j % 40) * 0.107,
              -1.32 - Math.floor(j / 40) * 0.107,
              0.042,
            ] as const,
        ).filter((_, j) => j >= QUIET.later),
        HUE.quiet,
        { key: "none", ...BEHIND },
      ),
      dots(
        Array.from(
          { length: QUIET.later },
          (_, j) =>
            [
              -7.38 + (j % 40) * 0.107,
              -1.32 - Math.floor(j / 40) * 0.107,
              0.042,
            ] as const,
        ),
        HUE.stayed,
        { key: "some", ...BEHIND },
      ),
    ]),
    ...small(
      "quietSaid",
      ["395 people with stones and no symptoms:"],
      [-7.45, -0.85],
    ),
    ...small(
      "laterSaid",
      ["81 (orange) had any over ten years (2010)"],
      [-7.45, -2.6],
    ),
    ...part(
      "blockedSaid",
      small(
        "blockedWord",
        ["urine held back pushes out", "on the ureter and kidney"],
        [-1.85, -0.85],
      ),
      comes(t, 1),
    ),
    ...part(
      "evidence",
      [
        ...["In people", "In the laboratory", "Still open"].map((s, i) =>
          word(`head${i}`, s, [2.6, 2.75 - i * 1.65], 0.3, "left"),
        ),
        ...small(
          "inPeople",
          [
            "15 people, before their stones were",
            "taken out: more pressure in the",
            "kidney's inside, more pain (2012).",
          ],
          [2.6, 2.33],
          "left",
          0.25,
        ),
        ...small(
          "inLab",
          [
            "Pieces of people's ureters, stretched,",
            "let out ATP, which may be what sets",
            "off the pain nerves (2008).",
          ],
          [2.6, 0.68],
          "left",
          0.25,
        ),
        ...small(
          "open",
          [
            "Few people have been measured. And",
            "some stones that block nothing may",
            "hurt: 43 people had less pain once",
            "theirs were out (2024). None were",
            "left in to compare.",
          ],
          [2.6, -0.97],
          "left",
          0.25,
        ),
      ],
      comes(t, 2),
    ),
    ...titles("Why a kidney stone hurts", PAIN_SAID[saidAt(t)]!),
  ];
}

// ----- What more water does ---------------------------------------------------------------------------------------

/** The same salt in each jar, one dot a share of it. */
export const SALT = 24;
export const JARS = [
  { key: "less", liters: 1 },
  { key: "more", liters: 2 },
] as const;
export const TRIALS = [
  {
    key: "first",
    head: "1996, Italy: a first stone, followed for 5 years",
    arms: [
      { says: "asked to drink much more", n: 99, again: 12 },
      { says: "not asked to", n: 100, again: 27 },
    ],
    tail: "had another stone",
  },
  {
    key: "second",
    head: "2026, United States: followed for 2 years",
    arms: [
      { says: "helped to drink more", n: 826, again: 154 },
      { says: "only advised to", n: 832, again: 165 },
    ],
    tail: "passed or were treated for a stone",
  },
] as const;
export const WATER_SAID = [
  "A day's salt in 1 liter of urine: it is crowded, and crystals can grow.",
  "The same salt in 2 liters is half as crowded.",
  "In people who had had a stone, being asked to drink much more meant fewer new ones.",
  "In 2026, help to drink more didn't mean fewer stones. Urine rose only a little more with it.",
];
/** How far up a liter comes in a jar. */
const LITER = 1.95;
const JAR = { wide: 1.9, y: -1.85 } as const;

function water({ step: t }: StoneBuild): Element[] {
  const n = saidAt(t);
  const jar = (i: number): Element[] => {
    const { key, liters } = JARS[i]!;
    const x = -7.3 + i * 2.75;
    const tall = LITER * liters;
    const cols = 4;
    const rows = SALT / cols;
    return part(
      key,
      [
        facets(
          [box(x, JAR.y, x + JAR.wide, JAR.y + tall)],
          i === 0 ? "#f0c95c" : HUE.urine,
          { key: "urine", ...BEHIND },
        ),
        dots(
          Array.from({ length: SALT }, (_, j) => {
            const [c, r] = [j % cols, Math.floor(j / cols)];
            return [
              x + ((c + 0.5 + 0.18 * libm.sin(j * 2.7)) * JAR.wide) / cols,
              JAR.y + ((r + 0.5 + 0.18 * libm.sin(j * 4.3 + 1)) * tall) / rows,
              0.075,
            ] as const;
          }),
          HUE.stone,
          { key: "salt", ...BEHIND },
        ),
        lines(
          [
            [
              [x, JAR.y + 2 * LITER + 0.25],
              [x, JAR.y],
              [x + JAR.wide, JAR.y],
              [x + JAR.wide, JAR.y + 2 * LITER + 0.25],
            ],
          ],
          0.05,
          { key: "glass", stroke: HUE.bar },
        ),
        ...small(
          "holds",
          [
            `${SALT} in ${liters} liter${liters === 1 ? "" : "s"}`,
            `${SALT / liters} in each`,
          ].slice(0, i + 1),
          [x + JAR.wide / 2, JAR.y - 0.27],
          "center",
          0.25,
        ),
      ],
      comes(t, i),
    );
  };
  const [X, LONG] = [-1.4, 5.4];
  const trial = (i: number): Element[] => {
    const T = TRIALS[i]!;
    const y = 2.75 - i * 2.7;
    return part(
      T.key,
      [
        ...small("head", [T.head], [X, y], "left", 0.27),
        ...T.arms.flatMap((a, j) => {
          const at = y - 0.45 - j * 0.78;
          return [
            ...small(`arm${j}`, [a.says], [X, at], "left", 0.24),
            facets([box(X, at - 0.46, X + LONG, at - 0.2)], "#d9dde2", {
              key: `track${j}`,
              ...BEHIND,
            }),
            facets(
              [box(X, at - 0.46, X + (LONG * a.again) / a.n, at - 0.2)],
              j === 0 ? HUE.flow : HUE.stayed,
              { key: `share${j}`, ...BEHIND },
            ),
            word(
              `of${j}`,
              `${a.again} of ${a.n}, ${percent(a.again, a.n)}`,
              [X + LONG + 0.15, at - 0.4],
              0.25,
              "left",
            ),
          ];
        }),
        ...small("tail", [T.tail], [X, y - 2.02], "left", 0.24),
      ],
      comes(t, i + 2),
    );
  };
  return [
    ...jar(0),
    ...jar(1),
    ...trial(0),
    ...trial(1),
    ...small(
      "note",
      n < 2
        ? ["Each dot stands for the same share of a day's calcium oxalate."]
        : n === 2
          ? [
              "199 people in all. Those asked to drink more were to pass at least 2 liters a day; most had passed about 1.",
              "A review in 2020 found no other trial, and rated what this one shows as of low certainty.",
            ]
          : [
              "1,658 people. At 6 months adults passed 0.6 liter a day more than before with help, and 0.36 without. So small a",
              "difference may be why the two groups did alike, the authors say. More water means less crowding; doing it is hard.",
            ],
      [-7.45, -2.9],
      "left",
      0.24,
    ),
    ...titles("What more water does", WATER_SAID[n]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<StoneView, (b: StoneBuild) => Element[]>> = {
  passes,
  forms,
  places,
  sizes,
  pain,
  water,
};
const SILHOUETTE: Readonly<Record<StoneView, readonly string[]>> = {
  passes: ["kidney", "ureter", "bladder", "closeUp"],
  forms: ["cup", "papilla", "stone"],
  places: ["ureter", "bladder", "vessels"],
  sizes: WIDTHS.map((w) => w.key),
  pain: ["quiet", "blocked"],
  water: ["less", "more", "first", "second"],
};
const INKED = [
  "body",
  "inside",
  "pyramids",
  "passed",
  "stayed",
  "stones",
  "salt",
  "ducts",
] as const;
export const drawStone = (b: StoneBuild): Element[] => [
  group(
    { key: "stoneStory", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const STONE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function stoneAnchors(b: StoneBuild): Record<string, Vec> {
  const { step: t } = b;
  switch (b.shows) {
    case "passes":
      return {
        kidney: [-6.6, 1.75],
        ureter: [-4.07, -0.2],
        bladder: [-2.75, -1.02],
        stone: stonePlace(t).at,
        closeUp: [0.65, 2.9],
        pressure: [3.3, 2.29],
      };
    case "forms":
      return {
        papilla: [-4.9, 2.6],
        cup: [-6.4, 0.5],
        ...(t > 1.3 ? { plaque: [SEAT[0] - 0.1, 1.25] as Vec } : {}),
        ...(ledger(t).stone > 0 ? { stone: seated(t).at } : {}),
        dissolved: units(t).find((u) => u.where === "cup")!.at,
      };
    case "places":
      return {
        ureter: onLine(LONG_URETER, 1.7),
        bladder: [-4.08, -1.98],
        vessels: [-6.3, -0.73],
        ...(t > 0.3 ? { found: [-2.6, ROWS[0]! - 0.36] as Vec } : {}),
      };
    case "sizes":
      return Object.fromEntries(
        WIDTHS.map((w, c) => [w.key, [-6.95 + c * 2.42, -1.2] as Vec]),
      );
    case "pain":
      return {
        quiet: [-5.5, 1.2],
        people: [-7.38 + 39 * 0.107, -1.32],
        ...(t > 0.3 ? { blocked: [0.1, 0.85] as Vec } : {}),
      };
    default:
      return {
        less: [-6.35, JAR.y + 1],
        ...(t > 0.3 ? { more: [-3.6, JAR.y + 1] as Vec } : {}),
        ...(t > 1.3 ? { first: [-1.3, 1.97] as Vec } : {}),
        ...(t > 2.3 ? { second: [-1.3, -0.73] as Vec } : {}),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  kidney: `${IN("passes")}, the default`,
  ureter: `${IN("passes")}, the default, and in "places"`,
  bladder: `${IN("passes")}, the default, and in "places"`,
  stone: `${IN("passes")}, the default, and in "forms" from step 2.4`,
  closeUp: `${IN("passes")}, the default`,
  pressure: `${IN("passes")}, the default`,
  papilla: IN("forms"),
  cup: IN("forms"),
  plaque: `${IN("forms")} from step 2`,
  dissolved: IN("forms"),
  counts: IN("forms"),
  vessels: IN("places"),
  found: `${IN("places")} at step 1`,
  ...Object.fromEntries(WIDTHS.map((w) => [w.key, IN("sizes")])),
  shares: `${IN("sizes")} at step 1`,
  quiet: IN("pain"),
  people: IN("pain"),
  blocked: `${IN("pain")} from step 1`,
  evidence: `${IN("pain")} at step 2`,
  less: IN("water"),
  more: `${IN("water")} from step 1`,
  first: `${IN("water")} from step 2`,
  second: `${IN("water")} at step 3`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "passes" a stone's way out, with a close-up; "forms" how one starts and grows; "places" where stones were found; "sizes" which passed by themselves; "pain" why it hurts; "water" what more water does. */
  shows: z.enum(STONE_VIEWS).default("passes"),
  /** "passes": 0 on the papilla, 1 loose, 2 stuck in the ureter, 3 moving on, 4 at the bladder's door, 5 in the bladder, 6 out; 2 unless given. "forms": 0 dissolved, 1 too much, 2 a patch, 3 a start, 4 grown, 5 loose. "places" and "sizes": 0, then 1 what was found. "pain": 0 quiet, 1 blocked, 2 what was measured. "water": 0 and 1 the jars, 2 and 3 a trial each. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): StoneBuild {
  const last = LAST[p.shows];
  const step = p.step ?? DRAWN_AT[p.shows];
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

export const KidneyStone = component({
  describe:
    "A kidney stone: how it starts and grows on a papilla, its way down the ureter and out, where stones catch, which pass by width, why it hurts, and what more water does.",
  props,
  presets: "asset",
  render: (p: Props) => drawStone(buildOf(p)),
  anchors: (p: Props) => stoneAnchors(buildOf(p)),
  bounds: () => STONE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawStone(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
