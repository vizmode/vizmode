/**
 * What happens in multiple sclerosis (notebooks/assets.md, "Multiple
 * sclerosis"): a signal along a nerve fiber with its myelin and with
 * some lost; immune cells that cross from the blood and attack myelin;
 * what Epstein-Barr virus has to do with it; how the place of the damage
 * shapes what a person notices; how a relapse can pass; and how the
 * course differs from person to person.
 *
 * Where a signal is follows from one clock and the speeds given
 * (`SPEED`, `placeAt`); cells that leave the blood are the ones found in
 * the tissue (`CELLS`); bars and dots are as long, or as many, as the
 * numbers beside them (`RISK`, `PEOPLE`, `FIRST`).
 */

import { HUE as BLOOD } from "./blood-sugar-balance.ts";
import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  dots,
  facets,
  ribbon,
  soft,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { HEAD, headAndCord } from "./gut-brain.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const MS_VIEWS = [
  "signal",
  "attack",
  "cause",
  "places",
  "recovery",
  "courses",
] as const;
export type MsView = (typeof MS_VIEWS)[number];
export const LAST: Readonly<Record<MsView, number>> = {
  signal: 3,
  attack: 3,
  cause: 2,
  places: 4,
  recovery: 3,
  courses: 3,
};
export interface MsBuild {
  readonly shows: MsView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  /** The neuron's own sheath, as cell-types.ts has it. */
  myelin: "#7d88bb",
  axon: "#dcb878",
  signal: "#d97a06",
  damage: "#b3363f",
  swelling: "#eeb7b2",
  tCell: "#9fd0b4",
  tNucleus: "#2f7a57",
  clearing: "#c9a9d6",
  clearingNucleus: "#7a4a92",
  tissue: "#f6e6dc",
  virus: "#4f8fa8",
  bar: "#7b8490",
  track: "#d9dde2",
  quiet: "#9aa4ae",
  treated: "#2f7a9c",
  /** Under a course's line, a muted tint of the damage. */
  under: "#cfaaae",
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
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.36], size, align, fill),
  );
/** A heading with lines under it. */
const passage = (
  key: string,
  head: string,
  says: readonly string[],
  [x, y]: Vec,
  plain = 1,
): Element[] =>
  part(
    key,
    [
      word("head", head, [x, y], 0.29, "left"),
      ...small("says", says, [x, y - 0.38]),
    ],
    plain,
  );
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** A number that has one value at each step, and goes smoothly between them. */
const at = (values: readonly number[], t: number): number => {
  const i = Math.min(Math.floor(t), values.length - 2);
  return lerp(values[i]!, values[i + 1]!, eased(t - i, 0.1, 0.95));
};
const between = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
const round = (c: Vec, rx: number, ry = rx): Vec[] =>
  Array.from({ length: 40 }, (_, i) => [
    c[0] + rx * libm.cos((i * TAU) / 40),
    c[1] + ry * libm.sin((i * TAU) / 40),
  ]);

// ----- A nerve fiber ----------------------------------------------------------------------------------------------

/** Half the width of a bare fiber, and of one length of its wrapping. */
const AXON = 0.1;
const COAT = 0.25;
/** Half the gap between two lengths of wrapping. */
const GAP = 0.085;

/** A length of wrapping with rounded ends. */
const sheath = (x0: number, x1: number, y: number, half: number): Vec[] => {
  const q = Math.min(half * 0.9, (x1 - x0) / 2);
  return (
    [
      [x1 - q, 1, 0],
      [x0 + q, 1, 1],
      [x0 + q, -1, 2],
      [x1 - q, -1, 3],
    ] as const
  ).flatMap(([x, s, k]) =>
    Array.from({ length: 7 }, (_, i): Vec => {
      const a = ((k + i / 6) * TAU) / 4;
      return [x + q * libm.cos(a), y + s * (half - q) + q * libm.sin(a)];
    }),
  );
};
interface Wrap {
  readonly from: number;
  readonly to: number;
  /** How thick, 1 as it was at first. */
  readonly thick?: number;
  readonly plain?: number;
}
/** A fiber from one place across to another, with what is wrapped around it. */
function fiber(
  key: string,
  y: number,
  runs: readonly (readonly [number, number])[],
  wraps: readonly Wrap[],
): Element {
  return group({ key }, [
    facets(
      runs.map(([a, b]) =>
        ribbon(
          [
            [a, y],
            [(a + b) / 2, y],
            [b, y],
          ],
          () => AXON,
        ),
      ),
      HUE.axon,
      { key: "axon", ...BEHIND },
    ),
    ...part(
      "myelin",
      wraps.map(({ from, to, thick = 1, plain = 1 }, i) => {
        const half = lerp(AXON, COAT, thick);
        const inner = Math.max(half - 0.03, AXON * 0.6);
        return group(
          { key: `w${i}`, ...(plain < 0.99 ? { opacity: plain } : {}) },
          [
            soft([sheath(from, to, y, half)], HUE.myelin, {
              key: "coat",
              ...BEHIND,
            }),
            soft(
              [sheath(from + 0.03, to - 0.03, y, inner)],
              mix(HUE.myelin, "#ffffff", 0.7),
              { key: "within", ...BEHIND },
            ),
            lines(
              (thick > 0.8 ? [0.42, 0.72] : [0.5]).flatMap((k) =>
                [-1, 1].map((s): Vec[] => {
                  const h = s * lerp(AXON, half, k);
                  return [
                    [from + 0.17, y + h],
                    [to - 0.17, y + h],
                  ];
                }),
              ),
              0.022,
              { key: "turns", stroke: mix(HUE.myelin, "#ffffff", 0.2) },
            ),
            facets(
              [box(from + 0.02, y - AXON * 0.62, to - 0.02, y + AXON * 0.62)],
              HUE.axon,
              { key: "through", ...BEHIND },
            ),
          ],
        );
      }),
    ),
  ]);
}
/** A signal: a light with a pale ring, so it shows on anything. */
const light = (key: string, p: Vec, plain = 1, r = 0.14): Element[] =>
  part(
    key,
    [
      dots([[p[0], p[1], r + 0.045]], "#ffffff", { key: "halo", ...BEHIND }),
      dots([[p[0], p[1], r]], HUE.signal, { key: "dot", ...BEHIND }),
    ],
    plain,
  );
/** How high a signal's arc is over a length of wrapping. */
const HOP = 0.52;
const hop = (x0: number, x1: number, y: number): Vec[] =>
  Array.from({ length: 17 }, (_, i) => [
    lerp(x0, x1, i / 16),
    y + HOP * libm.sin((i / 16) * Math.PI),
  ]);

// ----- The signal -------------------------------------------------------------------------------------------------

/**
 * How fast a signal goes, in m/s, which is as many mm in a ms. The bare
 * stretches of rats' nerve fibers were measured (Bostock and Sears,
 * 1978), and the speed with myelin is worked out from their "1/20 to
 * 1/40"; `bare` is one between the two, for the example.
 */
export const SPEED = {
  wrapped: 45,
  slowest: 1.1,
  fastest: 2.3,
  bare: 1.5,
  times: [20, 40],
} as const;
/** The example's fiber, in mm: how long it is, and where it is bare. Each length of wrapping is 1 mm. */
export const FIBER = { long: 8, bare: [3, 6] } as const;
/** How far along its fiber a signal is, in mm, after so many ms. */
export function placeAt(ms: number, bare: boolean): number {
  const { wrapped, bare: slow } = SPEED;
  const [a, b] = FIBER.bare;
  if (!bare || ms * wrapped <= a) {
    return Math.min(FIBER.long, ms * wrapped);
  }
  const inBare = a + (ms - a / wrapped) * slow;
  return inBare <= b
    ? inBare
    : Math.min(FIBER.long, b + (ms - a / wrapped - (b - a) / slow) * wrapped);
}
/** When it comes to the end, in ms. */
export const ARRIVES = {
  wrapped: FIBER.long / SPEED.wrapped,
  bare:
    (FIBER.long - FIBER.bare[1] + FIBER.bare[0]) / SPEED.wrapped +
    (FIBER.bare[1] - FIBER.bare[0]) / SPEED.bare,
} as const;
/** The clock at each step, in ms. */
export const CLOCK = [
  0,
  FIBER.bare[0] / SPEED.wrapped,
  ARRIVES.wrapped,
  ARRIVES.bare,
] as const;
/** How far into the bare stretch the third signal gets before it stops, in mm. */
export const STOPS = 0.35;
const EACH = 1.35;
const START = -7.25;
const alongTo = (mm: number): number => START + mm * EACH;
/** Where a signal is, and the way it has come: over each length of wrapping in an arc, and along the fiber where it is bare. */
function way(mm: number, y: number, bare: boolean): Vec[] {
  const out: Vec[] = [[alongTo(0), y]];
  for (let i = 0; i < FIBER.long && mm > i + 1e-9; i++) {
    const u = Math.min(1, mm - i);
    out.push(
      ...(bare && i >= FIBER.bare[0] && i < FIBER.bare[1]
        ? [[alongTo(i + u), y] as Vec]
        : stretch(hop(alongTo(i), alongTo(i + 1), y), 0, u)),
    );
  }
  return out;
}
export const ROWS = [
  { key: "wrapped", y: 2.0, bare: false, head: "With its myelin" },
  { key: "slowed", y: 0.62, bare: true, head: "Myelin lost: slowed" },
  { key: "stopped", y: -0.76, bare: true, head: "Myelin lost: stopped" },
] as const;
const RATE = 0.2;
export const SIGNAL_SAID = [
  "Myelin is wrapped around a nerve fiber in lengths, with a small gap between each two.",
  "The signal is made anew only at the gaps, so it seems to jump from one to the next.",
  "Where the myelin is lost it creeps, while the other signal is already at the end.",
  "It comes late, or it doesn't come at all.",
] as const;
function signal({ step: t }: MsBuild): Element[] {
  const ms = at(CLOCK, t);
  return [
    ...ROWS.map(({ key, y, bare, head }) => {
      const free = placeAt(ms, bare);
      const stop = FIBER.bare[0] + STOPS;
      const mm = key === "stopped" ? Math.min(free, stop) : free;
      const came = way(mm, y, bare);
      const there = mm >= FIBER.long - 1e-9;
      const lost = key === "stopped" && free >= stop;
      const says =
        t < 0.02
          ? ""
          : there
            ? `there after ${key === "wrapped" ? "0.2" : "about 2"} ms`
            : lost
              ? "it never comes"
              : "on its way";
      return group({ key }, [
        fiber(
          "fiber",
          y,
          [[START - 0.15, alongTo(FIBER.long) + 0.15]],
          Array.from({ length: FIBER.long }, (_, i) => i)
            .filter((i) => !bare || i < FIBER.bare[0] || i >= FIBER.bare[1])
            .map((i) => ({
              from: alongTo(i) + GAP,
              to: alongTo(i + 1) - GAP,
            })),
        ),
        ...(came.length > 2
          ? [
              lines([came], 0.05, {
                key: "trail",
                stroke: HUE.signal,
              }),
            ]
          : []),
        ...light("light", came.at(-1)!),
        ...part(
          "stop",
          [
            lines(
              [
                [
                  [alongTo(stop) + 0.27, y - 0.26],
                  [alongTo(stop) + 0.27, y + 0.26],
                ],
              ],
              0.07,
              { key: "line", stroke: HUE.damage },
            ),
          ],
          lost ? 1 : 0,
        ),
        word("head", head, [4.05, y + 0.08], 0.29, "left"),
        ...(says === ""
          ? []
          : [word("says", says, [4.05, y - 0.3], 0.26, "left")]),
      ]);
    }),
    word("myelinSaid", "myelin", [alongTo(1.5), 1.38], 0.25),
    word("gapSaid", "gap", [alongTo(3), 1.38], 0.25),
    lines(
      [
        [
          [alongTo(3), 1.64],
          [alongTo(3), 1.84],
        ],
      ],
      0.025,
      { key: "gapLine", stroke: HUE.said },
    ),
    word("lostSaid", "myelin lost here", [alongTo(4.5), 0.18], 0.25),
    word(
      "clock",
      `Time: ${ms < 0.995 ? ms.toFixed(2) : ms.toFixed(1)} ms`,
      [7.45, 2.76],
      0.26,
      "right",
    ),
    word(
      "example",
      `An example, worked out: ${FIBER.long} mm of fiber, ${FIBER.bare[1] - FIBER.bare[0]} mm of it bare in the lower two`,
      [-7.45, 2.76],
      0.25,
      "left",
    ),
    ...part(
      "speeds",
      [
        word(
          "head",
          "How fast it goes, in nerve fibers of rats",
          [-7.45, -1.62],
          0.27,
          "left",
        ),
        ...(
          [
            {
              key: "fast",
              name: "with myelin",
              to: SPEED.wrapped,
              said: `about ${SPEED.wrapped} m/s, worked out`,
            },
            {
              key: "slow",
              name: "bare",
              to: SPEED.fastest,
              said: `${SPEED.slowest} to ${SPEED.fastest} m/s, ${SPEED.times[0]} to ${SPEED.times[1]} times slower`,
            },
          ] as const
        ).flatMap(({ key, name, to, said }, i) => {
          const y = -2.12 - 0.4 * i;
          return [
            group({ key }, [
              word("name", name, [-7.45, y - 0.09], 0.25, "left"),
              facets(
                [box(-5.6, y - 0.13, -5.6 + to * RATE, y + 0.13)],
                HUE.bar,
                {
                  key: "bar",
                  ...BEHIND,
                },
              ),
              word(
                "said",
                said,
                [-5.6 + to * RATE + 0.14, y - 0.09],
                0.25,
                "left",
              ),
            ]),
          ];
        }),
      ],
      comes(t, 2),
    ),
    ...part(
      "inPeople",
      small(
        "says",
        [
          "In people: of 51 with definite or possible MS, 49 had a late answer from the brain to a pattern shown to one eye or both (1973).",
        ],
        [-7.45, -3.1],
      ),
      comes(t, 3),
    ),
    ...titles("What myelin does for a nerve signal", SIGNAL_SAID[saidAt(t)]!),
  ];
}

// ----- The attack -------------------------------------------------------------------------------------------------

/** The vessel's room, and the row of cells that is its wall. */
const VESSEL = { x0: -7.45, x1: 1.0, low: 1.22, high: 2.72 } as const;
const WALL = 7;
type Cell = "t" | "clearing";
/** Each immune cell: where it is in the blood, and, if it crosses, by which gap of the wall and where to. */
export const CELLS: readonly {
  readonly kind: Cell;
  readonly blood: Vec;
  readonly gap?: number;
  readonly near?: Vec;
  readonly end?: Vec;
}[] = [
  { kind: "t", blood: [-6.7, 1.72] },
  {
    kind: "t",
    blood: [-5.75, 1.75],
    gap: 1,
    near: [-5.55, 0.82],
    end: [-5.05, 0.72],
  },
  {
    kind: "clearing",
    blood: [-4.9, 1.85],
    gap: 2,
    near: [-4.35, 0.72],
    end: [-3.85, 0.62],
  },
  {
    kind: "t",
    blood: [-4.0, 1.72],
    gap: 3,
    near: [-3.45, 0.86],
    end: [-3.0, 0.72],
  },
  {
    kind: "t",
    blood: [-3.1, 2.1],
    gap: 3,
    near: [-2.95, 0.84],
    end: [-4.55, -0.29],
  },
  {
    kind: "t",
    blood: [-2.25, 1.72],
    gap: 4,
    near: [-2.05, 0.86],
    end: [-2.0, -0.29],
  },
  {
    kind: "clearing",
    blood: [-1.3, 1.85],
    gap: 5,
    near: [-1.25, 0.76],
    end: [-3.2, -0.29],
  },
  { kind: "t", blood: [-0.45, 1.75] },
  { kind: "t", blood: [0.45, 2.1] },
];
const gapAt = (k: number): number => lerp(VESSEL.x0, VESSEL.x1, k / WALL);
/** Where a cell is at a step, its way through the wall by a gap. */
export function cellAt(c: (typeof CELLS)[number], t: number): Vec {
  if (c.gap === undefined) {
    return c.blood;
  }
  const over: Vec = [gapAt(c.gap), VESSEL.low];
  const u = eased(t, 0.05, 0.95);
  return t <= 1
    ? u < 0.55
      ? between(c.blood, over, u / 0.55)
      : between(over, c.near!, (u - 0.55) / 0.45)
    : between(c.near!, c.end!, eased(t - 1, 0.05, 0.6));
}
const TISSUE_ROWS = [0.2, -0.78] as const;
const LENGTH = 1.18;
/** Which lengths of wrapping are attacked, on each of the two fibers. */
export const ATTACKED: readonly (readonly number[])[] = [
  [2, 3],
  [2, 3, 4],
];
/** Where pieces of the lost wrapping lie. */
const PIECES: readonly Vec[] = [
  [-4.5, 0.52],
  [-3.4, 0.5],
  [-4.65, -1.03],
  [-4.1, -1.1],
  [-3.5, -1.04],
  [-2.95, -1.11],
  [-2.3, -1.03],
  [-1.8, -1.1],
];
const immune = (kind: Cell, [x, y]: Vec, eaten: number): Element[] =>
  kind === "t"
    ? [
        facets([round([x, y], 0.19)], HUE.tCell, { key: "body", ...BEHIND }),
        facets([round([x - 0.015, y], 0.125)], HUE.tNucleus, {
          key: "nucleus",
          ...BEHIND,
        }),
      ]
    : [
        soft(
          [
            Array.from({ length: 14 }, (_, i): Vec => {
              const a = (i / 14) * TAU;
              const r = 0.29 + 0.035 * libm.sin(3 * a + x);
              return [x + r * libm.cos(a), y + r * 0.92 * libm.sin(a)];
            }),
          ],
          HUE.clearing,
          { key: "body", ...BEHIND },
        ),
        facets([round([x + 0.1, y + 0.04], 0.1, 0.13)], HUE.clearingNucleus, {
          key: "nucleus",
          ...BEHIND,
        }),
        ...part(
          "eaten",
          [
            strokes(
              [
                [-0.16, 0.1],
                [-0.13, -0.05],
                [-0.03, -0.16],
              ].map(([dx, dy]): Vec[] => [
                [x + dx! - 0.05, y + dy!],
                [x + dx!, y + dy! + 0.04],
                [x + dx! + 0.05, y + dy!],
              ]),
              HUE.myelin,
              0.05,
              { key: "bits" },
            ),
          ],
          eaten,
        ),
      ];
export const ATTACK_SAID = [
  "The wall of the brain's blood vessels is a barrier.",
  "In MS the barrier leaks where damage begins, and immune cells cross it.",
  "They attack myelin in the brain and spinal cord, and some fibers are cut as well.",
  "Much of this was seen in people, and some was worked out in mice.",
] as const;
function attack({ step: t }: MsBuild): Element[] {
  const open = eased(t, 0, 0.4);
  const hit = eased(t - 1, 0.35, 1);
  const { x0, x1, low, high } = VESSEL;
  const wide = (x1 - x0) / WALL;
  const eachCell = (kind: Cell): Element[] =>
    CELLS.flatMap((c, i) =>
      c.kind === kind
        ? [group({ key: `c${i}` }, immune(kind, cellAt(c, t), c.end ? hit : 0))]
        : [],
    );
  return [
    group({ key: "tissue" }, [
      facets([box(x0, -1.62, x1, low)], HUE.tissue, {
        key: "ground",
        ...BEHIND,
      }),
    ]),
    group({ key: "vessel" }, [
      facets([box(x0, low, x1, high)], BLOOD.blood, {
        key: "blood",
        ...BEHIND,
      }),
      ...[0, 1].map((side) =>
        facets(
          Array.from({ length: WALL }, (_, i) => {
            // The gaps between the wall's cells open where cells cross.
            const by = side === 0 ? 0.03 + 0.09 * open : 0.03;
            const y = side === 0 ? low : high;
            return sheath(
              gapAt(i) + (i === 0 ? 0 : by),
              gapAt(i) + wide - (i === WALL - 1 ? 0 : by),
              y,
              0.09,
            );
          }),
          BLOOD.wall,
          { key: side === 0 ? "wall" : "farWall", ...BEHIND },
        ),
      ),
    ]),
    ...TISSUE_ROWS.map((y, row) => {
      const cut = row === 1 ? hit : 0;
      const middle = x0 + LENGTH * 3.5;
      return fiber(
        row === 0 ? "bareFiber" : "cutFiber",
        y,
        cut > 0.02
          ? [
              [x0 + 0.1, middle - 0.3 * cut],
              [middle + 0.3 * cut, x1 - 0.1],
            ]
          : [[x0 + 0.1, x1 - 0.1]],
        Array.from({ length: WALL }, (_, i) => i)
          .filter((i) => !ATTACKED[row]!.includes(i) || hit < 0.99)
          .map((i) => ({
            from: x0 + LENGTH * i + 0.1 + GAP,
            to: x0 + LENGTH * (i + 1) + 0.1 - GAP,
            plain: ATTACKED[row]!.includes(i) ? 1 - hit : 1,
          })),
      );
    }),
    ...part(
      "pieces",
      [
        strokes(
          PIECES.map(([x, y]) => [
            [x - 0.09, y],
            [x, y - 0.045],
            [x + 0.09, y],
          ]),
          HUE.myelin,
          0.05,
          { key: "bits" },
        ),
      ],
      hit,
    ),
    group({ key: "clearingCells" }, eachCell("clearing")),
    group({ key: "tCells" }, eachCell("t")),
    word(
      "inBlood",
      "in the blood",
      [x0 + 0.15, high - 0.36],
      0.25,
      "left",
      INK,
    ),
    word(
      "inTissue",
      "in the brain or spinal cord",
      [x0 + 0.15, -1.5],
      0.25,
      "left",
      INK,
    ),
    ...passage(
      "whoCrosses",
      "Immune cells, in the blood",
      [
        "T cells are the small ones here. The larger ones",
        "clear things away. B cells take part as well.",
      ],
      [1.45, 2.42],
    ),
    ...passage(
      "crossing",
      "They cross",
      [
        "Medicines that keep T cells from crossing lower",
        "the number of new damaged places.",
      ],
      [1.45, 1.14],
      comes(t, 1),
    ),
    ...passage(
      "damage",
      "Myelin is lost, and some fibers are cut",
      [
        "In 11 people studied after death, cut fibers were",
        "common in the damaged places. A cut may be",
        "what can't be mended.",
      ],
      [1.45, -0.14],
      comes(t, 2),
    ),
    ...part(
      "known",
      [
        ...passage(
          "people",
          "In people",
          [
            "The cells are found in the damaged places. But T cells that",
            "answer to myelin are found about as often in people without",
            "MS, so what sets off the attack isn't known.",
          ],
          [-7.45, -2.08],
        ),
        ...passage(
          "mice",
          "In mice",
          [
            "Immune cells made to turn on myelin bring on a similar",
            "disease. It isn't MS: it is mostly in the spinal cord, and has",
            "been a poor guide to which treatments work in people.",
          ],
          [0.35, -2.08],
        ),
      ],
      comes(t, 3),
    ),
    ...titles("What goes wrong in multiple sclerosis", ATTACK_SAID[saidAt(t)]!),
  ];
}

// ----- What starts it ---------------------------------------------------------------------------------------------

/** How often MS came after infection, against no infection (Bjornevik and others, 2022). */
export const RISK = { without: 1, after: 32 } as const;
const PER_TIME = 0.15;
/** Of 1,000 adults: how many have had the virus, more than 90 in 100, and about how many get MS, 0.1 in 100. */
export const PEOPLE = { all: 1000, had: 900, ms: 1, across: 50 } as const;
export const CAUSE_SAID = [
  "In a large study, MS came far more often after infection with Epstein-Barr virus.",
  "Yet most people have had this virus, and nearly all of them never get MS.",
  "So the virus seems to matter, and something more is needed. What it is isn't settled.",
] as const;
const personAt = (i: number): Vec => [
  0.62 + 0.138 * (i % PEOPLE.across),
  2.05 - 0.138 * Math.floor(i / PEOPLE.across),
];
/** Which of the thousand is the one with MS. */
export const THE_ONE = 474;
function cause({ step: t }: MsBuild): Element[] {
  const some = Array.from({ length: PEOPLE.all }, (_, i) => i);
  const [mx, my] = personAt(THE_ONE);
  return [
    word(
      "risksHead",
      "How often MS came, compared",
      [-7.45, 2.48],
      0.29,
      "left",
    ),
    ...(
      [
        {
          key: "without",
          name: "without the virus",
          times: RISK.without,
          said: "1",
        },
        {
          key: "after",
          name: "after Epstein-Barr virus",
          times: RISK.after,
          said: `${RISK.after} times as often`,
        },
      ] as const
    ).map(({ key, name, times, said }, i) => {
      const y = 1.72 - 0.84 * i;
      return group({ key }, [
        word("name", name, [-7.45, y + 0.26], 0.25, "left"),
        facets(
          [box(-7.45, y - 0.16, -7.45 + times * PER_TIME, y + 0.16)],
          i === 0 ? HUE.quiet : HUE.virus,
          {
            key: "bar",
            ...BEHIND,
          },
        ),
        word(
          "said",
          said,
          [-7.45 + times * PER_TIME + 0.15, y - 0.1],
          0.29,
          "left",
        ),
      ]);
    }),
    ...small(
      "study",
      [
        "More than 10 million young adults in the US military,",
        "955 of them with MS. After other viruses, MS came",
        "no more often. The authors suggest this virus is",
        "the leading cause. Others say that isn't shown yet.",
      ],
      [-7.45, 0.12],
    ),
    ...part(
      "thousand",
      [
        word("head", "Of 1,000 adults", [0.55, 2.48], 0.29, "left"),
        dots(
          some
            .filter((i) => i < PEOPLE.had && i !== THE_ONE)
            .map((i) => [...personAt(i), 0.05] as const),
          HUE.virus,
          { key: "had", ...BEHIND },
        ),
        dots(
          some
            .filter((i) => i >= PEOPLE.had)
            .map((i) => [...personAt(i), 0.05] as const),
          HUE.quiet,
          { key: "hadNot", ...BEHIND },
        ),
        dots([[mx, my, 0.17]], "#ffffff", { key: "halo", ...BEHIND }),
        dots([[mx, my, 0.12]], HUE.damage, { key: "one", ...BEHIND }),
        group({ key: "legend" }, [
          dots([[0.66, -0.86, 0.09]], HUE.virus, { key: "hadDot", ...BEHIND }),
          word(
            "hadSaid",
            "more than 900 have had it",
            [0.88, -0.95],
            0.25,
            "left",
          ),
          dots([[4.86, -0.86, 0.12]], HUE.damage, { key: "oneDot", ...BEHIND }),
          word("oneSaid", "about 1 gets MS", [5.1, -0.95], 0.25, "left"),
        ]),
      ],
      comes(t, 1),
    ),
    ...passage(
      "more",
      "What else raises the risk",
      [
        "More than 200 gene variants, most of them to do with the immune system; the strongest makes MS about 3 times as likely.",
        "Smoking and obesity. Perhaps little sunlight and low vitamin D. Of people whose parent, brother or sister has MS,",
        "2 to 4 in 100 get it. Why it starts in one person and not in another isn't known.",
      ],
      [-7.45, -1.92],
      comes(t, 2),
    ),
    ...titles("What starts multiple sclerosis", CAUSE_SAID[saidAt(t)]!),
  ];
}

// ----- The places -------------------------------------------------------------------------------------------------

/** What each place can do, in the words of the reviews. */
export const PLACES = [
  {
    key: "eyeNerve",
    head: "The nerve of the eye",
    says: "Sight can blur or go in one eye, and the eye can hurt as it moves.",
    spot: [0.22, 0.04],
    badge: [0.98, 0.3],
  },
  {
    key: "brainstem",
    head: "The brainstem",
    says: "A person can see double.",
    spot: [-0.1, -0.26],
    badge: [0.98, -0.62],
  },
  {
    key: "cerebellum",
    head: "The cerebellum",
    says: "Movement can become unsteady and clumsy.",
    spot: [-0.4, -0.2],
    badge: [-1.12, -0.29],
  },
  {
    key: "spinalCord",
    head: "The spinal cord",
    says: "An arm or a leg can become weak or numb.",
    spot: [-0.61, -2.05],
    badge: [-1.22, -2.05],
  },
] as const satisfies readonly {
  key: string;
  head: string;
  says: string;
  spot: Vec;
  badge: Vec;
}[];
/** The first symptoms of 1,385 people whose MS began with a relapse, one group each (Hedström and others, 2025). */
export const FIRST = [
  { key: "feeling", name: ["feeling"], people: 539, color: "#b9c1ca" },
  {
    key: "stem",
    name: ["brainstem or", "cerebellum"],
    people: 334,
    color: "#a3adb8",
  },
  { key: "sight", name: ["sight"], people: 318, color: "#ccd2d9" },
  { key: "strength", name: ["movement"], people: 194, color: "#94a0ad" },
] as const;
export const COUNTED = FIRST.reduce((n, f) => n + f.people, 0);
export const PLACES_SAID = [
  "It depends on the place. Damage in the nerve of an eye can change what that eye sees.",
  "The brainstem lies between the brain and the spinal cord.",
  "The cerebellum lies at the back of the head, and helps to steer movement.",
  "The spinal cord serves the arms, the legs and the body. Some new damage isn't noticed at all.",
  "So MS begins in different ways in different people.",
] as const;
const BODY_SCALE = 1.08;
const BODY_AT: Vec = [-5.75, 2.02];
const inPlace = (p: Vec): Vec => [
  BODY_AT[0] + p[0] * BODY_SCALE,
  BODY_AT[1] + p[1] * BODY_SCALE,
];
/** From the eye back to the brain, from the head's middle. */
const EYE_NERVE: readonly Vec[] = [
  [0.45, 0.0],
  [0.3, 0.02],
  [0.12, 0.05],
  [-0.02, 0.1],
];
const LIST_X = -3.35;
const placeRow = (i: number): number => 2.34 - 0.98 * i;
function places({ step: t }: MsBuild): Element[] {
  const last = comes(t, 4);
  return [
    group({ key: "body" }, [
      group(
        {
          key: "cutOpen",
          at: [
            BODY_AT[0] - HEAD[0] * BODY_SCALE,
            BODY_AT[1] - HEAD[1] * BODY_SCALE,
          ],
          scale: BODY_SCALE,
        },
        headAndCord(),
      ),
    ]),
    group({ key: "nerveOfEye" }, [
      strokes([EYE_NERVE.map(inPlace)], HUE.axon, 0.08, { key: "line" }),
    ]),
    ...PLACES.map((p, i) => {
      const plain = comes(t, i);
      const [sx, sy] = inPlace(p.spot);
      const [bx, by] = inPlace(p.badge);
      const y = placeRow(i);
      return part(
        p.key,
        [
          lines(
            [
              [
                [sx, sy],
                [bx, by],
              ],
            ],
            0.03,
            { key: "lead", stroke: HUE.damage },
          ),
          dots([[sx, sy, 0.13]], "#ffffff", { key: "halo", ...BEHIND }),
          dots([[sx, sy, 0.09]], HUE.damage, { key: "spot", ...BEHIND }),
          dots(
            [
              [bx, by, 0.2],
              [LIST_X, y + 0.1, 0.2],
            ],
            HUE.damage,
            { key: "badges", ...BEHIND },
          ),
          word(
            "number",
            `${i + 1}`,
            [bx, by - 0.09],
            0.26,
            "center",
            "#ffffff",
          ),
          word(
            "listed",
            `${i + 1}`,
            [LIST_X, y + 0.01],
            0.26,
            "center",
            "#ffffff",
          ),
          word("head", p.head, [LIST_X + 0.42, y], 0.3, "left"),
          word("says", p.says, [LIST_X + 0.42, y - 0.39], 0.26, "left"),
        ],
        plain,
      );
    }).flat(),
    ...part(
      "firstSigns",
      [
        word(
          "head",
          `What came first in ${COUNTED.toLocaleString("en-US")} people in Sweden`,
          [LIST_X - 0.2, -1.72],
          0.27,
          "left",
        ),
        ...FIRST.flatMap((f, i) => {
          const before = FIRST.slice(0, i).reduce((n, g) => n + g.people, 0);
          const a = LIST_X - 0.2 + (before / COUNTED) * SHARE_LONG;
          const b = a + (f.people / COUNTED) * SHARE_LONG;
          return [
            group({ key: f.key }, [
              facets([box(a, -2.36, b - 0.03, -1.98)], f.color, {
                key: "bar",
                ...BEHIND,
              }),
              word(
                "share",
                `${Math.round((100 * f.people) / COUNTED)}%`,
                [a + 0.12, -2.26],
                0.26,
                "left",
                INK,
              ),
              ...small("name", f.name, [a, -2.62], "left", 0.24),
            ]),
          ];
        }),
        word(
          "note",
          "Their MS began with a relapse. Anyone with several signs is counted once.",
          [LIST_X - 0.2, -3.3],
          0.24,
          "left",
        ),
      ],
      last,
    ),
    ...titles(
      "Where the damage is shapes what a person notices",
      PLACES_SAID[saidAt(t)]!,
    ),
  ];
}
export const SHARE_LONG = 10.9;

// ----- A relapse, and recovery ------------------------------------------------------------------------------------

/** Where the swollen place is, across. */
const SWOLLEN = { x: -2.55, y: 0.62, rx: 1.95, ry: 1.95 } as const;
const LINE = { x0: -7.25, x1: 2.15, each: 0.94, lost: [3, 4, 5, 6] } as const;
export const RECOVERY_SAID = [
  "In a relapse a place in the brain or spinal cord is inflamed, and signals can't get through.",
  "As the swelling goes down, signals may get through again, though late.",
  "Some of the myelin may be put back.",
  "And the brain can come to use other ways. How much comes back differs.",
] as const;
/** What each fiber's signal does at each step: 0 stopped, 1 through. */
export const THROUGH = {
  mended: [0, 1, 1, 1],
  leftBare: [0, 1, 1, 1],
  cut: [0, 0, 0, 0],
} as const;
const RELAPSE_ROWS = [
  {
    key: "mended",
    y: 1.72,
    note: "new myelin: thin, short lengths",
    from: 2,
  },
  { key: "leftBare", y: 0.6, note: "still bare: late", from: 1 },
  { key: "cut", y: -0.52, note: "cut: nothing gets through", from: 1 },
] as const;
const OTHER_WAY: readonly Vec[] = (() => {
  const { x0, x1 } = LINE;
  const pts: Vec[] = [];
  for (let i = 0; i <= 48; i++) {
    const u = i / 48;
    pts.push([
      lerp(x0 + 0.2, x1, u),
      -2.35 + 0.62 * libm.pow(Math.abs(2 * u - 1), 3),
    ]);
  }
  return pts;
})();
function recovery({ step: t }: MsBuild): Element[] {
  const swelling = at([1, 0.12, 0, 0], t);
  const put = eased(t - 1, 0.2, 1);
  const { x0, x1, each, lost } = LINE;
  const xAt = (i: number): number => x0 + 0.1 + each * i;
  const [a, b] = [xAt(lost[0]), xAt(lost.at(-1)! + 1)];
  const short = (b - a) / 7;
  const through = eased(t, 0.35, 1);
  const other = eased(t - 2, 0.2, 1);
  return [
    ...part(
      "swelling",
      [
        soft(
          [
            Array.from({ length: 22 }, (_, i): Vec => {
              const q = (i / 22) * TAU;
              const k = 1 + 0.04 * libm.sin(5 * q);
              return [
                SWOLLEN.x + SWOLLEN.rx * k * libm.cos(q),
                SWOLLEN.y + SWOLLEN.ry * k * libm.sin(q) * 0.92,
              ];
            }),
          ],
          HUE.swelling,
          { key: "cloud", ...BEHIND },
        ),
      ],
      swelling,
    ),
    ...part(
      "swellingSaid",
      [word("says", "inflamed", [SWOLLEN.x, 1.08], 0.25, "center", INK)],
      at([1, 0, 0, 0], t),
    ),
    ...RELAPSE_ROWS.map(({ key, y, note, from }) => {
      const middle = (a + b) / 2;
      const stop = a - 0.1;
      const goes = key === "cut" ? 0 : through;
      const front = lerp(stop, x1, goes);
      return group({ key }, [
        fiber(
          "fiber",
          y,
          key === "cut"
            ? [
                [x0, middle - 0.35],
                [middle + 0.35, x1],
              ]
            : [[x0, x1]],
          [
            ...Array.from({ length: 10 }, (_, i) => i)
              .filter((i) => !lost.includes(i as 3))
              .map((i) => ({ from: xAt(i) + 0.07, to: xAt(i + 1) - 0.07 })),
            // What is put back is thinner, and in shorter lengths.
            ...(key === "mended" && put > 0.02
              ? Array.from({ length: 7 }, (_, i) => ({
                  from: a + short * i + 0.05,
                  to: a + short * (i + 1) - 0.05,
                  thick: 0.42 * put,
                  plain: clamp(put * 2),
                }))
              : []),
          ],
        ),
        lines(
          [
            [
              [x0 - 0.02, y + 0.36],
              [front, y + 0.36],
            ],
          ],
          0.05,
          { key: "trail", stroke: HUE.signal },
        ),
        ...light("light", [front, y + 0.36], 1, 0.11),
        ...part(
          "note",
          [word("said", note, [middle, y - 0.45], 0.25)],
          comes(t, from),
        ),
        ...part(
          "stop",
          [
            lines(
              [
                [
                  [stop + 0.24, y + 0.18],
                  [stop + 0.24, y + 0.54],
                ],
              ],
              0.06,
              { key: "line", stroke: HUE.damage },
            ),
          ],
          key === "cut" ? 1 : 1 - eased(t, 0.1, 0.35),
        ),
      ]);
    }),
    ...part(
      "otherWay",
      [
        lines([OTHER_WAY], 0.16, { key: "line", stroke: HUE.axon }),
        ...(other > 0.02
          ? [
              lines([stretch(OTHER_WAY, 0, other)], 0.05, {
                key: "trail",
                stroke: HUE.signal,
              }),
              ...light("light", stretch(OTHER_WAY, 0, other).at(-1)!, 1, 0.11),
            ]
          : []),
        word("said", "another way", [(x0 + x1) / 2, -2.85], 0.25),
      ],
      comes(t, 3),
    ),
    ...passage(
      "relapse",
      "A relapse",
      ["It usually lasts days to weeks."],
      [2.6, 2.42],
    ),
    ...passage(
      "goesDown",
      "The swelling goes down",
      [
        "In 9 of 11 inflamed eye nerves the",
        "leak from the blood had stopped after",
        "4 weeks, and sight was better.",
      ],
      [2.6, 1.42],
      comes(t, 1),
    ),
    ...passage(
      "putBack",
      "Some myelin is put back",
      [
        "In 51 people studied after death it varied:",
        "in 1 in 5 of them, 60 to 96% of the",
        "damaged area had myelin again.",
      ],
      [2.6, -0.26],
      comes(t, 2),
    ),
    ...passage(
      "ways",
      "Other ways are used",
      [
        "More of the brain worked for a simple",
        "hand movement in 9 people with MS.",
        "But a fiber that is cut stays cut.",
      ],
      [2.6, -1.94],
      comes(t, 3),
    ),
    ...titles("Why it can come and go", RECOVERY_SAID[saidAt(t)]!),
  ];
}

// ----- The courses ------------------------------------------------------------------------------------------------

/** A relapse in an example: when it comes, in years, how much harder things get, and how much of that stays. */
interface Relapse {
  readonly year: number;
  readonly by: number;
  readonly stays: number;
}
const relapses: readonly Relapse[] = [
  { year: 2, by: 2.2, stays: 0.1 },
  { year: 5.5, by: 2.6, stays: 0.35 },
  { year: 9, by: 1.8, stays: 0.1 },
  { year: 15, by: 2.4, stays: 0.4 },
  { year: 22, by: 1.8, stays: 0.2 },
];
/** Three examples over 30 years, none of them anyone's forecast. */
export const COURSES: readonly {
  readonly key: string;
  readonly head: string;
  readonly says: readonly string[];
  readonly relapses: readonly Relapse[];
  /** When slow worsening begins, in years, and how much a year brings. */
  readonly slow?: readonly [number, number];
}[] = [
  {
    key: "comesAndGoes",
    head: "Relapses, and recovery",
    says: [
      "About 85 in 100 people begin",
      "this way. After a relapse all may",
      "come back, or some may stay.",
    ],
    relapses,
  },
  {
    key: "laterSlow",
    head: "Slow worsening later",
    says: [
      "Many of them come to this,",
      "typically after 10 to 20 years.",
      "Relapses may go on or stop.",
    ],
    relapses: relapses.slice(0, 4),
    slow: [13, 0.2],
  },
  {
    key: "slowFromStart",
    head: "Slow from the start",
    says: [
      "About 10 to 15 in 100 people.",
      "It grows harder bit by bit,",
      "with no relapses before.",
    ],
    relapses: [],
    slow: [0, 0.15],
  },
];
/** With treatment, the same example has fewer relapses. */
export const TREATED: readonly Relapse[] = [relapses[1]!];
/** How hard things are in an example, after so many years. */
export function hardAt(
  year: number,
  all: readonly Relapse[],
  slow?: readonly [number, number],
): number {
  const jumps = all.reduce((n, r) => {
    const d = year - r.year;
    return d < 0
      ? n
      : n +
          (d < 0.25
            ? r.by * (d / 0.25)
            : lerp(r.by, r.stays, clamp((d - 0.25) / 1)));
  }, 0);
  return (
    0.2 +
    jumps +
    (slow === undefined ? 0 : Math.max(0, year - slow[0]) * slow[1])
  );
}
const CHART = {
  wide: 4.35,
  tall: 2.35,
  low: 0.02,
  years: 30,
  most: 7,
} as const;
const chartX = (i: number): number => -7.42 + 5.25 * i;
export const COURSES_SAID = [
  "Most people begin with relapses that come and go.",
  "In many of them things later grow slowly harder, with relapses or without.",
  "In some it is slow from the start. These examples can't tell how it will go for anyone.",
  "Treatments lower the number of relapses. They don't undo damage that is already there.",
] as const;
function courses({ step: t }: MsBuild): Element[] {
  const { wide, tall, low, years, most } = CHART;
  return [
    ...COURSES.flatMap((c, i) => {
      const x = chartX(i);
      const line = (
        all: readonly Relapse[],
        slow?: readonly [number, number],
      ): Vec[] =>
        Array.from({ length: years * 8 + 1 }, (_, k): Vec => [
          x + (k / (years * 8)) * wide,
          low + (hardAt(k / 8, all, slow) / most) * tall,
        ]);
      const own = comes(t, i);
      return part(
        c.key,
        [
          facets(
            [[...line(c.relapses, c.slow), [x + wide, low], [x, low]]],
            HUE.under,
            { key: "under", ...BEHIND },
          ),
          word("head", c.head, [x, 2.55], 0.29, "left"),
          lines(
            [
              [
                [x, low + tall],
                [x, low],
                [x + wide, low],
              ],
            ],
            0.035,
            { key: "axis", stroke: HUE.said },
          ),
          lines([line(c.relapses, c.slow)], 0.06, {
            key: "course",
            stroke: HUE.damage,
          }),
          ...(i === 0
            ? part(
                "treated",
                [
                  lines([line(TREATED)], 0.06, {
                    key: "line",
                    stroke: HUE.treated,
                    dash: [0.16, 0.13],
                  }),
                  word(
                    "said",
                    "treated: fewer relapses",
                    [x + wide, low + tall - 0.5],
                    0.25,
                    "right",
                    HUE.treated,
                  ),
                ],
                comes(t, 3),
              )
            : []),
          ...[0, 10, 20, 30].map((yr) =>
            word(
              `y${yr}`,
              yr === 30 ? "30 years" : `${yr}`,
              [x + (yr / years) * wide, low - 0.32],
              0.24,
              yr === 0 ? "left" : yr === 30 ? "right" : "center",
            ),
          ),
          ...(i === 0
            ? [
                word(
                  "harder",
                  "things are harder",
                  [x + 0.12, low + tall - 0.12],
                  0.24,
                  "left",
                ),
              ]
            : []),
          ...small("says", c.says, [x, -0.82]),
        ],
        own,
      );
    }),
    word(
      "examples",
      "Each line is an example, and no one's forecast.",
      [-7.45, -1.98],
      0.25,
      "left",
    ),
    ...part(
      "both",
      small(
        "says",
        [
          "The kinds overlap: in two trials with 1,656 treated people, most of the lasting worsening came apart from any relapse.",
        ],
        [-7.45, -2.32],
      ),
      comes(t, 2),
    ),
    ...part(
      "treatment",
      small(
        "says",
        [
          "Treatments lower the number of relapses, some more than others (a review of 50 studies with 36,541 people, 2024).",
          "None fully prevents or reverses slow worsening, and how far they hold it back is still debated.",
        ],
        [-7.45, -2.76],
      ),
      comes(t, 3),
    ),
    ...titles(
      "How it goes differs from person to person",
      COURSES_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<MsView, (b: MsBuild) => readonly Element[]>> = {
  signal,
  attack,
  cause,
  places,
  recovery,
  courses,
};
const SILHOUETTE: Readonly<Record<MsView, readonly string[]>> = {
  signal: ROWS.map((r) => r.key),
  attack: ["vessel", "bareFiber", "cutFiber"],
  cause: ["without", "after"],
  places: ["body"],
  recovery: RELAPSE_ROWS.map((r) => r.key),
  courses: COURSES.map((c) => c.key),
};
const INKED = [
  "axon",
  "coat",
  "blood",
  "wall",
  "body",
  "cerebrum",
  "little",
  "bar",
  "cloud",
  "under",
] as const;
export const drawMs = (b: MsBuild): Element[] => [
  group(
    { key: "sclerosisDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const MS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function msAnchors(b: MsBuild): Record<string, Vec> {
  const { step: t } = b;
  switch (b.shows) {
    case "signal":
      return {
        ...Object.fromEntries(
          ROWS.map((r): [string, Vec] => [r.key, [alongTo(0.5), r.y]]),
        ),
        ...(t > 1.6 ? { speeds: [-3, -2.12] as Vec } : {}),
      };
    case "attack":
      return {
        vessel: [-7.0, 1.6],
        tCells: cellAt(CELLS[1]!, t),
        clearingCells: cellAt(CELLS[2]!, t),
        bareFiber: [VESSEL.x0 + LENGTH * 0.6, TISSUE_ROWS[0]],
        cutFiber: [VESSEL.x0 + LENGTH * 0.6, TISSUE_ROWS[1]],
      };
    case "cause":
      return {
        without: [-7.42, 1.72],
        after: [-5, 0.88],
        ...(t > 0.6 ? { thousand: personAt(THE_ONE) } : {}),
      };
    case "places":
      return Object.fromEntries([
        ["body", inPlace([0.2, -2.6])],
        ...PLACES.flatMap((p, i): [string, Vec][] =>
          comes(t, i) > 0.3 ? [[p.key, inPlace(p.spot)]] : [],
        ),
        ...(t > 3.6 ? [["firstSigns", [-2, -2.15]]] : []),
      ]) as Record<string, Vec>;
    case "recovery":
      return {
        ...(t < 0.5 ? { swelling: [SWOLLEN.x, 2.2] as Vec } : {}),
        ...Object.fromEntries(
          RELAPSE_ROWS.map((r): [string, Vec] => [r.key, [-6.5, r.y]]),
        ),
        ...(t > 2.6 ? { otherWay: OTHER_WAY[10]! } : {}),
      };
    default:
      return Object.fromEntries(
        COURSES.flatMap((c, i): [string, Vec][] =>
          comes(t, i) > 0.3
            ? [[c.key, [chartX(i) + 0.02, CHART.low + 0.6]]]
            : [],
        ),
      );
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const SIGNAL = `${IN("signal")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  wrapped: SIGNAL,
  slowed: SIGNAL,
  stopped: SIGNAL,
  speeds: `${SIGNAL}, from step 2`,
  vessel: IN("attack"),
  tCells: IN("attack"),
  clearingCells: IN("attack"),
  bareFiber: IN("attack"),
  cutFiber: IN("attack"),
  without: IN("cause"),
  after: IN("cause"),
  thousand: `${IN("cause")} from step 1`,
  body: IN("places"),
  eyeNerve: IN("places"),
  brainstem: `${IN("places")} from step 1`,
  cerebellum: `${IN("places")} from step 2`,
  spinalCord: `${IN("places")} from step 3`,
  firstSigns: `${IN("places")} at step 4`,
  swelling: `${IN("recovery")} at step 0`,
  mended: IN("recovery"),
  leftBare: IN("recovery"),
  cut: IN("recovery"),
  otherWay: `${IN("recovery")} at step 3`,
  comesAndGoes: IN("courses"),
  laterSlow: `${IN("courses")} from step 1`,
  slowFromStart: `${IN("courses")} from step 2`,
  treated: `${IN("courses")} at step 3`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "signal" a signal along a fiber with its myelin and with some lost; "attack" immune cells that cross from the blood and attack myelin; "cause" what Epstein-Barr virus has to do with it; "places" what damage in each of four places can do; "recovery" a relapse and what comes back; "courses" how it goes over the years, in three examples. */
  shows: z.enum(MS_VIEWS).default("signal"),
  /** "signal": 0 before it starts, 1 at the first missing myelin, 2 the wrapped one is there, 3 the slowed one too. "attack": 0 the barrier, 1 cells cross, 2 myelin lost, 3 what is known. "cause": 0 the study, 1 of 1,000 people, 2 what else. "places": 0 the nerve of the eye, 1 the brainstem, 2 the cerebellum, 3 the spinal cord, 4 what came first. "recovery": 0 a relapse, 1 the swelling goes down, 2 myelin put back, 3 other ways. "courses": 0 relapses, 1 slow later, 2 slow from the start, 3 treatments. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): MsBuild {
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

export const MultipleSclerosis = component({
  describe:
    "Multiple sclerosis: what myelin does for a nerve signal, how immune cells attack it, what Epstein-Barr virus has to do with it, why symptoms differ, and why it can come and go.",
  props,
  presets: "asset",
  render: (p: Props) => drawMs(buildOf(p)),
  anchors: (p: Props) => msAnchors(buildOf(p)),
  bounds: () => MS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawMs(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
