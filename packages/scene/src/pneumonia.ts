/**
 * What pneumonia is (notebooks/assets.md, "Pneumonia"): an air sac open
 * and filled, with the oxygen that crosses; one air sac from the first
 * germs until it is open again; one lobe, patches in both lungs, and a
 * drawing of a chest X-ray; what was found to cause it; whom it is
 * hardest on, by age; and what the body, antibiotics, oxygen and
 * vaccines do.
 *
 * Oxygen and cells are counted (`CARRIED`, `DAYS`), and dots and bars are
 * as many, or as long, as the numbers beside them (`PASSES`, `FOUND`,
 * `STAYS`, `DEATHS`, `CLEARED`, `TRIAL`). What is filled is the same
 * green in every view.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, soft, spoke, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { HUES } from "./gas-exchange.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";
import { ARRIVES, bloodAt, leaving, shareAt } from "./ventilation-perfusion.ts";

export const PNEUMONIA_VIEWS = [
  "filled",
  "days",
  "places",
  "causes",
  "ages",
  "helps",
] as const;
export type PneumoniaView = (typeof PNEUMONIA_VIEWS)[number];
export const LAST: Readonly<Record<PneumoniaView, number>> = {
  filled: 3,
  days: 4,
  places: 3,
  causes: 3,
  ages: 2,
  helps: 4,
};
export interface PneumoniaBuild {
  readonly shows: PneumoniaView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  open: "#eef7f5",
  sac: "#f8e3da",
  sacEdge: "#d9a593",
  airway: "#e3b7a6",
  vessel: "#f1e2de",

  /** What an air sac fills with, and where a lung is filled. */
  fluid: "#bcc58e",
  bacteria: "#7a5aa6",
  virus: "#1f8a86",
  other: "#c2568f",
  neutrophil: "#dfe3f4",
  neutrophilNucleus: "#5a63ad",
  macrophage: "#f0c48a",
  macrophageNucleus: "#a06a2c",
  red: "#c9484a",
  fibrin: "#8f7a3c",
  lung: "#f3cfc8",
  fissure: "#b98579",
  windpipe: "#c48f7d",
  film: "#0e1013",
  flesh: "#4b5057",
  air: "#1b1e23",
  dense: "#c4c8ce",
  rib: "#8b9199",
  bar: "#7b8490",
  without: "#a9b1bb",
  with: "#3f7ea6",
  track: "#d3d8de",
  ground: "#eef1f4",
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
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, align, fill),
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
/** How far a step has got, 0 to 1. */
const into = (step: number, n: number, a = 0.1, b = 0.9): number =>
  eased(step - n + 1, a, b);
const round = (c: Vec, rx: number, ry = rx): Vec[] =>
  Array.from({ length: 40 }, (_, i) => [
    c[0] + rx * libm.cos((i * TAU) / 40),
    c[1] + ry * libm.sin((i * TAU) / 40),
  ]);
/** A number at any moment, through its values at the steps. */
const valueAt = (at: readonly number[], t: number): number => {
  const n = Math.min(Math.floor(t), at.length - 2);
  return lerp(at[n]!, at[n + 1]!, eased(t - n, 0.1, 0.9));
};

// ----- An air sac -------------------------------------------------------------------------------------------------

interface Spot {
  readonly at: Vec;
  readonly k: number;
}
const onto =
  ({ at, k }: Spot) =>
  ([x, y]: Vec): Vec => [at[0] + x * k, at[1] + y * k];
const SCALLOP: readonly Vec[] = Array.from({ length: 96 }, (_, i) =>
  spoke([0, 0], 0.95 + 0.055 * libm.cos((9 * TAU * i) / 96), (TAU * i) / 96),
);
/** The blood vessel's middle line, under the sac from left to right. */
const UNDER: readonly Vec[] = through(
  [
    [-1.9, -0.72],
    [-1.5, -0.74],
    [-1.12, -0.86],
    ...[236, 253, 270, 287, 304].map((d) =>
      spoke([0, 0], 1.27, (TAU * d) / 360),
    ),
    [1.12, -0.86],
    [1.5, -0.74],
    [1.9, -0.72],
  ],
  5,
);
/** Somewhere along the vessel, `off` to its left. */
function along(u: number, off = 0): Vec {
  const at = u * (UNDER.length - 1);
  const i = Math.min(Math.floor(at), UNDER.length - 2);
  const [a, b] = [UNDER[i]!, UNDER[i + 1]!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [
    lerp(a[0], b[0], at - i) - ((b[1] - a[1]) / d) * off,
    lerp(a[1], b[1], at - i) + ((b[0] - a[0]) / d) * off,
  ];
}
/** A band along the vessel, its ends cut square. */
const band = (line: readonly Vec[], half: number): Vec[] => {
  const side = (off: number): Vec[] =>
    line.map((p, i) => {
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(line.length - 1, i + 1)]!;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [
        p[0] - ((b[1] - a[1]) / d) * off,
        p[1] + ((b[0] - a[0]) / d) * off,
      ];
    });
  return [...side(half), ...side(-half).toReversed()];
};
const oxygenDots = (at: readonly Vec[], r: number, key = "bits"): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, r] as const),
          HUES.oxygen,
          { key, ...BEHIND },
        ),
        hoops(
          at.map(([x, y]) => [x, y, r] as const),
          HUES.oxygenRim,
          0.02,
        ),
      ];

/**
 * An air sac with its airway above, `high` tall, and the blood under it.
 * `fluid` is how much of it is filled, from the wall inward; `leaves` how
 * full of oxygen its blood goes on.
 */
function airSac(
  s: Spot,
  {
    fluid,
    leaves,
    high = 2.05,
    inside = [],
  }: {
    fluid: number;
    leaves: number;
    high?: number;
    inside?: readonly Element[];
  },
): Element[] {
  const to = onto(s);
  const line = UNDER.map(to);
  const [x0, x1] = [line[0]![0], line.at(-1)![0]];
  return [
    group({ key: "tube" }, [
      facets([box(...to([-0.32, 0.8]), ...to([0.32, high]))], HUE.airway, {
        key: "wall",
      }),
      facets([box(...to([-0.22, 0.8]), ...to([0.22, high]))], HUE.open, {
        key: "way",
        ...BEHIND,
      }),
    ]),
    group({ key: "sac" }, [
      facets([SCALLOP.map(to)], HUE.sac, { key: "body" }),
      ...(fluid > 0.01
        ? [
            facets(
              [SCALLOP.map(([x, y]) => to([x * 0.955, y * 0.955]))],
              HUE.fluid,
              { key: "fluid", ...BEHIND },
            ),
          ]
        : []),
      ...(fluid < 0.99
        ? [
            facets([round(to([0, 0]), 0.86 * (1 - fluid) * s.k)], HUE.open, {
              key: "airLeft",
              ...BEHIND,
            }),
          ]
        : []),
      strokes([[...SCALLOP, SCALLOP[0]!].map(to)], HUE.sacEdge, 0.035),
      ...inside,
    ]),
    group({ key: "vessel" }, [
      facets([band(line, 0.25 * s.k)], HUE.vessel, { key: "body" }),
      facets([band(line, 0.21 * s.k)], bloodAt(leaves), {
        key: "flow",
        ...BEHIND,
        fill: {
          gradient: "linear",
          from: [lerp(x0, x1, 0.25), 0],
          to: [lerp(x0, x1, 0.75), 0],
          stops: [0, 0.25, 0.5, 0.75, 1].map((t) =>
            bloodAt(lerp(ARRIVES, leaves, t)),
          ),
        },
      }),
    ]),
  ];
}

// ----- Cells and germs --------------------------------------------------------------------------------------------

/** Pneumococci, which go in pairs, each pair turned its own way. */
const bacteria = (at: readonly Vec[], r = 0.055, key = "bacteria"): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.flatMap((c, i) => {
            const d = spoke([0, 0], r * 0.95, i * 2.4);
            return [
              [c[0] + d[0], c[1] + d[1], r] as const,
              [c[0] - d[0], c[1] - d[1], r] as const,
            ];
          }),
          HUE.bacteria,
          { key, ...BEHIND },
        ),
      ];
const viruses = (at: readonly Vec[], r = 0.085): Element[] => [
  facets(
    at.map((c) =>
      Array.from({ length: 24 }, (_, i) =>
        spoke(c, i % 2 === 0 ? r * 1.35 : r * 0.9, (i * TAU) / 24),
      ),
    ),
    HUE.virus,
    { key: "viruses", ...BEHIND },
  ),
];
/** A white blood cell with a nucleus in three lobes. */
const neutrophil = (key: string, c: Vec, r = 0.2, plain = 1): Element[] =>
  part(
    key,
    [
      facets([round(c, r)], HUE.neutrophil, { key: "body", ...BEHIND }),
      dots(
        [90, 210, 330].map(
          (d) => [...spoke(c, r * 0.42, (d * TAU) / 360), r * 0.36] as const,
        ),
        HUE.neutrophilNucleus,
        { key: "nucleus", ...BEHIND },
      ),
    ],
    plain,
  );
/** A cell that lives in the air sac and eats germs and dead cells; `eaten` is how many it has in it. */
const macrophage = (
  key: string,
  c: Vec,
  { r = 0.27, plain = 1, eaten = 0 } = {},
): Element[] =>
  part(
    key,
    [
      facets(
        [
          Array.from({ length: 40 }, (_, i) =>
            spoke(
              c,
              r * (1 + 0.07 * libm.cos((5 * i * TAU) / 40)),
              (i * TAU) / 40,
            ),
          ),
        ],
        HUE.macrophage,
        { key: "body", ...BEHIND },
      ),
      facets(
        [round([c[0] - r * 0.25, c[1] + r * 0.2], r * 0.42, r * 0.34)],
        HUE.macrophageNucleus,
        { key: "nucleus", ...BEHIND },
      ),
      ...(eaten > 0.5
        ? [
            dots(
              [
                [0.45, 0.1],
                [0.2, -0.5],
                [-0.35, -0.45],
              ].map(
                ([x, y]) => [c[0] + x! * r, c[1] + y! * r, r * 0.17] as const,
              ),
              HUE.neutrophilNucleus,
              { key: "eaten", ...BEHIND },
            ),
          ]
        : []),
    ],
    plain,
  );

// ----- What fills the air sacs ------------------------------------------------------------------------------------

/** Dots of oxygen in 100 mL of blood, 2.5 mL each, as `GasExchange` counts them. */
export const CARRIED = { comes: 6, leaves: 8 } as const;
/** Blood that has passed an open air sac, as full as it goes on. */
export const OPEN = shareAt(leaving({ air: 1, blood: 1 }));
/**
 * Of 100 parts of blood, how many went past air sacs with no air in them,
 * in people in the hospital with pneumonia (Gea and others 1991).
 */
export const PASSES = [
  { key: "none", says: "no air sac filled", parts: 0 },
  { key: "own", says: "13 people, breathing unaided", parts: 7 },
  { key: "machine", says: "10 people on a ventilator", parts: 22 },
] as const;
/** How full all the blood is together when `parts` in 100 got no oxygen. */
export const together = (parts: number): number =>
  (parts * ARRIVES + (100 - parts) * OPEN) / 100;
const percent = (share: number): string => `${Math.round(100 * share)}%`;

const OPEN_SAC: Spot = { at: [-5.6, 0.62], k: 0.92 };
const FULL_SAC: Spot = { at: [-1.35, 0.62], k: 0.92 };
export const FILLED_SAID = [
  "Air fills the sac. Oxygen crosses its thin wall into the blood.",
  "In pneumonia, air sacs fill with fluid and cells. No air gets in, and no oxygen crosses.",
  "The blood from all the sacs runs together, so the more that are filled, the less oxygen.",
  "So there is less room for air, each breath takes more work, and the blood carries less.",
] as const;
const inBlood = (n: number, from: number, to: number): Vec[] =>
  Array.from({ length: n }, (_, i) =>
    along(
      lerp(from, to, (Math.floor(i / 2) + 0.5) / Math.ceil(n / 2)),
      i % 2 === 0 ? 0.09 : -0.09,
    ),
  );
/** Where oxygen is in the air of an open sac. */
const IN_AIR: readonly Vec[] = [
  [-0.45, 0.35],
  [0, 0.5],
  [0.45, 0.32],
  [-0.58, -0.08],
  [-0.12, 0.08],
  [0.3, -0.08],
  [0.62, -0.12],
  [-0.38, -0.45],
  [0.1, -0.4],
  [0.5, -0.5],
];
function oxygenSac(
  key: string,
  s: Spot,
  head: string,
  says: string,
  full: number,
): Element[] {
  const to = onto(s);
  const { comes: first, leaves } = CARRIED;
  const cross = leaves - first;
  const r = 0.075 * s.k;
  return [
    group({ key }, [
      ...airSac(s, {
        fluid: full,
        leaves: lerp(OPEN, ARRIVES, full),
        inside: [
          ...part(
            "contents",
            [
              ...neutrophil("n0", to([-0.42, 0.3]), 0.17),
              ...neutrophil("n1", to([0.4, 0.12]), 0.17),
              ...neutrophil("n2", to([-0.12, -0.42]), 0.17),
              ...bacteria(
                (
                  [
                    [0.02, 0.5],
                    [-0.62, -0.18],
                    [0.02, 0.02],
                    [0.45, -0.42],
                  ] as Vec[]
                ).map(to),
                0.05,
              ),
            ],
            clamp(full * 2 - 1),
          ),
        ],
      }),
      ...part(
        "airOxygen",
        oxygenDots(IN_AIR.map(to), r),
        clamp(1 - full * 1.6),
      ),
      group({ key: "carried" }, [
        ...oxygenDots(inBlood(first, 0.02, 0.32).map(to), r, "comes"),
        ...oxygenDots(inBlood(first, 0.68, 0.98 - 0.06).map(to), r, "goes"),
      ]),
      ...part(
        "crossed",
        [
          ...oxygenDots(inBlood(cross, 0.93, 0.99).map(to), r, "bits"),
          ...[-0.2, 0.2].flatMap((x, i) => {
            const [a, b] = [to([x, -0.82]), to([x, -1.2])];
            return [
              lines([[a, b]], 0.05, { key: `shaft${i}`, stroke: INK }),
              facets(
                [
                  [
                    [b[0] - 0.1, b[1] + 0.03],
                    [b[0] + 0.1, b[1] + 0.03],
                    [b[0], b[1] - 0.12],
                  ],
                ],
                INK,
                { key: `tip${i}`, ...BEHIND },
              ),
            ];
          }),
        ],
        1 - full,
      ),
    ]),
    word(`${key}Head`, head, [s.at[0] - 1.8, 2.72], 0.29, "left"),
    word(`${key}Says`, says, [s.at[0], -1.08], 0.25, "center"),
  ];
}
const PART = { x: -3.55, wide: 5 } as const;
function filled({ step: t }: PneumoniaBuild): Element[] {
  const full = into(t, 1);
  const isFull = full > 0.85;
  return [
    ...oxygenSac(
      "openSac",
      OPEN_SAC,
      "An open air sac",
      `${CARRIED.comes} dots come, ${CARRIED.leaves} leave`,
      0,
    ),
    ...oxygenSac(
      "filledSac",
      FULL_SAC,
      isFull ? "Filled, in pneumonia" : "A second air sac",
      isFull
        ? `${CARRIED.comes} dots come, ${CARRIED.comes} leave`
        : `${CARRIED.comes} dots come, ${CARRIED.leaves} leave`,
      full,
    ),
    ...part(
      "scale",
      small(
        "says",
        ["A dot is 2.5 mL of oxygen", "in 100 mL of blood."],
        [1.0, 2.72],
      ),
    ),
    ...passage(
      "narrows",
      "Why blood still goes there",
      [
        "Vessels narrow where there is no air, which sends",
        "blood elsewhere. Early in pneumonia caused by",
        "pneumococci they do this less.",
      ],
      [1.0, 1.75],
      comes(t, 1),
    ),
    ...passage(
      "harder",
      "Why it is hard to breathe",
      [
        "Filled sacs hold no air, and don't stretch easily, so",
        "each breath takes more work. It can also hurt.",
      ],
      [1.0, 0.1],
      comes(t, 3),
    ),
    ...part(
      "mixed",
      [
        word(
          "head",
          "Of 100 parts, past filled sacs",
          [PART.x, -1.62],
          0.25,
          "left",
        ),
        word("head2", "all together", [1.75, -1.62], 0.25, "left"),
        ...PASSES.flatMap((p, i) => {
          const y = -2.02 - i * 0.44;
          const cut = PART.x + (PART.wide * p.parts) / 100;
          return [
            word(`${p.key}Name`, p.says, [-3.75, y - 0.09], 0.25, "right"),

            group({ key: p.key }, [
              ...(p.parts > 0
                ? [
                    facets(
                      [box(PART.x, y - 0.15, cut, y + 0.15)],
                      bloodAt(ARRIVES),
                      { key: "past", ...BEHIND },
                    ),
                  ]
                : []),
              facets(
                [box(cut, y - 0.15, PART.x + PART.wide, y + 0.15)],
                bloodAt(OPEN),
                { key: "bar", ...BEHIND },
              ),
              facets(
                [box(1.75, y - 0.15, 2.05, y + 0.15)],
                bloodAt(together(p.parts)),
                { key: "sum", ...BEHIND },
              ),
            ]),
            ...(p.parts > 0
              ? [
                  word(
                    `${p.key}Parts`,
                    `${p.parts}`,
                    [(PART.x + cut) / 2, y - 0.09],
                    0.25,
                    "center",
                    "#ffffff",
                  ),
                ]
              : []),
            word(
              `${p.key}Full`,
              `${percent(together(p.parts))} full of oxygen`,
              [2.2, y - 0.09],
              0.25,
              "left",
            ),
          ];
        }),
        ...small(
          "worked",
          [
            "Worked out, if blood",
            "comes 75% full.",
            "Partly filled sacs",
            "lower it more.",
          ],
          [4.95, -1.62],
        ),
      ],
      comes(t, 2),
    ),
    ...titles("What fills the air sacs", FILLED_SAID[saidAt(t)]!),
  ];
}

// ----- How it goes ------------------------------------------------------------------------------------------------

/** An example of one air sac: what is in it at each step. */
export const DAYS = {
  germs: [3, 12, 8, 0, 0],
  macrophages: [1, 1, 1, 3, 1],
  neutrophils: [0, 1, 12, 5, 0],
  reds: [0, 4, 4, 1, 0],
  fluid: [0, 0.55, 1, 0.5, 0],
  fibrin: [0, 0, 1, 0, 0],
} as const;
type Counted = "germs" | "macrophages" | "neutrophils" | "reds";
const DAY_SAC: Spot = { at: [-4.4, 0.72], k: 1.6 };
/** Which ring of places round the middle one a place is in. */
const ring = (p: Vec): number => {
  const far = Math.hypot(...p);
  return far < 0.1 ? 0 : far < 0.7 ? 1 : 2;
};
/** Places in the sac: the middle one, the 6 around it, and the 12 around those, each ring in order. */
const HEX: readonly Vec[] = Array.from({ length: 7 }, (_, j) =>
  Array.from({ length: 7 }, (_, i): Vec => [
    (i - 3) * 0.56 + (j % 2 === 0 ? 0.28 : 0),
    (j - 3) * 0.485,
  ]),
)
  .flat()
  .filter(([x, y]) => Math.hypot(x, y) < 1.3)
  .toSorted(
    (a, b) =>
      ring(a) - ring(b) || libm.atan2(a[1], a[0]) - libm.atan2(b[1], b[0]),
  );
/** Who takes which place. */
const SEATS: Readonly<Record<Exclude<Counted, "germs">, readonly number[]>> = {
  macrophages: [17, 9, 13],
  neutrophils: [8, 12, 16, 10, 14, 0, 1, 2, 3, 4, 5, 6],
  reds: [11, 7, 15, 18],
};
/** Germs lie in the gaps between places, clear of the first macrophage. */
const GERM_SPOTS: readonly Vec[] = HEX.map(([x, y]): Vec => [
  x + 0.28,
  y + 0.162,
])
  .filter(
    ([x, y]) =>
      Math.hypot(x, y) < 1.2 &&
      Math.hypot(x - HEX[17]![0], y - HEX[17]![1]) > 0.45,
  )
  .slice(0, 12)
  .map((_, i, all) => all[(i * 5) % all.length]!);
/** How plain the `i`th of a kind is at any moment. */
const there = (k: Counted, i: number, t: number): number => {
  const n = Math.min(Math.floor(t), LAST.days - 1);
  const here = (m: number): number => (i < DAYS[k][m]! ? 1 : 0);
  return lerp(here(n), here(n + 1), eased(t - n, 0.15, 0.85));
};
export const DAYS_SAID = [
  "Some germs are breathed in, or come down from the throat. Most often they are cleared.",
  "If they multiply, the wall turns leaky and fluid from the blood seeps in.",
  "White cells crowd in to kill the germs, until the sac is full and holds no air.",
  "As the germs go, macrophages clear up the dead white cells, and the fluid drains.",
  "The sac opens again. The lungs take longer to clear than a person takes to feel better.",
] as const;
/** What is in the sac: from which step until which, and what it is. */
const KEY_ROWS = [
  ["germs", "Bacteria, here pneumococci", 0, 2],
  ["macrophages", "Macrophages: they live there, and eat germs", 0, 4],
  ["fluid", "Fluid from the blood", 1, 3],
  ["reds", "Red blood cells", 1, 3],
  ["neutrophils", "Neutrophils, white cells from the blood", 1, 3],
  ["fibrin", "Fibrin, the threads of a clot", 2, 2],
] as const;
/** People whose chest X-ray had cleared (Mittl and others 1994). */
export const CLEARED = [
  { key: "twoWeeks", says: "after 2 weeks", clear: 41, of: 81 },
  { key: "fourWeeks", says: "after 4 weeks", clear: 50, of: 75 },
] as const;
/** Days in monkeys: which of the two pictures the lungs showed (Blake and Cecil 1920). */
export const MONKEYS = [
  { key: "redStage", from: 1, to: 5, says: "red with blood cells" },
  { key: "grayStage", from: 6, to: 9, says: "gray: white cells" },
] as const;
const DAY_AXIS = { x: 0.95, each: 0.62, y: -0.74 } as const;
function days({ step: t }: PneumoniaBuild): Element[] {
  const to = ([x, y]: Vec): Vec => [DAY_SAC.at[0] + x, DAY_SAC.at[1] + y];
  const seated = (k: Exclude<Counted, "germs">) =>
    SEATS[k].map((s, i) => ({ i, at: to(HEX[s]!), plain: there(k, i, t) }));
  const fluid = valueAt(DAYS.fluid, t);
  const threads = valueAt(DAYS.fibrin, t);
  const now = saidAt(t);
  return [
    group({ key: "sacOverDays" }, [
      ...airSac(DAY_SAC, {
        fluid,
        leaves: lerp(OPEN, ARRIVES, clamp(fluid)),
        high: 1.24,
        inside: [
          ...part(
            "fibrin",
            [
              strokes(
                [
                  [
                    [-1.25, 0.35],
                    [-0.6, 0.55],
                    [0.1, 0.35],
                    [0.7, 0.7],
                    [1.1, 0.6],
                  ],
                  [
                    [-1.3, -0.25],
                    [-0.6, -0.1],
                    [0, -0.45],
                    [0.7, -0.4],
                    [1.25, -0.1],
                  ],
                  [
                    [-0.8, -1.0],
                    [-0.4, -0.4],
                    [-0.35, 0.3],
                    [-0.6, 1.05],
                  ],
                  [
                    [0.75, -1.0],
                    [0.5, -0.3],
                    [0.55, 0.3],
                    [0.35, 1.15],
                  ],
                ].map((l) => l.map((p) => to(p as unknown as Vec))),
                HUE.fibrin,
                0.035,
                { key: "threads" },
              ),
            ],
            threads,
          ),
          ...seated("reds").flatMap(({ i, at, plain }) =>
            part(
              `red${i}`,
              [
                facets([round(at, 0.14)], HUE.red, {
                  key: "body",
                  ...BEHIND,
                }),
              ],
              plain,
            ),
          ),
          ...seated("neutrophils").flatMap(({ i, at, plain }) =>
            neutrophil(`neutrophil${i}`, at, 0.2, plain),
          ),
          ...seated("macrophages").flatMap(({ i, at, plain }) =>
            macrophage(`macrophage${i}`, at, {
              plain,
              eaten: into(t, 3) * (1 - into(t, 4)),
            }),
          ),
          ...GERM_SPOTS.flatMap((g, i) =>
            part(`germ${i}`, bacteria([to(g)], 0.06), there("germs", i, t)),
          ),
        ],
      }),
    ]),
    word("blood", "blood", [-7.3, -0.52], 0.25, "left", "#ffffff"),
    ...part(
      "asleep",
      small(
        "says",
        [
          "Seen in people: a trace put in the nose reached",
          "the lungs of 5 of 10 healthy men as they slept.",
        ],
        [-7.45, -2.12],
      ),
      now === 0 ? 1 : clamp(1 - t * 2),
    ),
    ...part(
      "one",
      small(
        "says",
        [
          "One air sac, as an example. This is how it goes with",
          "bacteria. With other germs it can go another way.",
        ],
        [-7.45, -2.94],
      ),
    ),
    word("inIt", "In the sac", [-0.7, 2.62], 0.29, "left"),
    ...KEY_ROWS.filter(([, , a, b]) => now >= a && now <= b).flatMap(
      ([key, says], i) => {
        const at: Vec = [-0.42, 2.26 - i * 0.385];
        const swatch: Record<string, Element[]> = {
          germs: bacteria([at], 0.06),
          macrophages: macrophage("m", at, { r: 0.18 }),
          fluid: [
            facets([round(at, 0.17, 0.13)], HUE.fluid, {
              key: "f",
              ...BEHIND,
            }),
          ],
          reds: [facets([round(at, 0.13)], HUE.red, { key: "r", ...BEHIND })],
          neutrophils: neutrophil("n", at, 0.16),
          fibrin: [
            strokes(
              [
                [
                  [at[0] - 0.18, at[1] - 0.06],
                  [at[0], at[1] + 0.07],
                  [at[0] + 0.18, at[1] - 0.03],
                ],
              ],
              HUE.fibrin,
              0.035,
            ),
          ],
        };
        return [
          group({ key: `${key}Key` }, swatch[key]!),
          word(
            `${key}Name`,
            now === 3 && key === "neutrophils" ? "Dead neutrophils" : says,
            [-0.08, at[1] - 0.09],
            0.25,
            "left",
          ),
        ];
      },
    ),
    ...part(
      "monkeys",
      [
        word(
          "head",
          "Seen in monkeys given pneumococci: their lungs, by day",
          [-0.7, -0.3],
          0.25,
          "left",
        ),
        ...MONKEYS.flatMap((m, i) => [
          group({ key: m.key }, [
            facets(
              [
                box(
                  DAY_AXIS.x + (m.from - 1) * DAY_AXIS.each + 0.02,
                  DAY_AXIS.y - 0.12,
                  DAY_AXIS.x + m.to * DAY_AXIS.each - 0.02,
                  DAY_AXIS.y + 0.16,
                ),
              ],
              i === 0 ? HUE.red : HUE.bar,
              { key: "bar", ...BEHIND },
            ),
          ]),
          word(
            `${m.key}Says`,
            m.says,
            [
              DAY_AXIS.x + ((m.from - 1 + m.to) / 2) * DAY_AXIS.each,
              DAY_AXIS.y - 0.74,
            ],
            0.25,
          ),
        ]),
        word(
          "day",
          "day",
          [DAY_AXIS.x - 0.18, DAY_AXIS.y - 0.42],
          0.25,
          "right",
        ),
        ...Array.from({ length: 9 }, (_, i) =>
          word(
            `day${i + 1}`,
            `${i + 1}`,
            [DAY_AXIS.x + (i + 0.5) * DAY_AXIS.each, DAY_AXIS.y - 0.42],
            0.25,
          ),
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "cleared",
      [
        word(
          "head",
          "Seen in people: chest X-rays that were clear again",
          [-0.7, -2.02],
          0.25,
          "left",
        ),
        ...CLEARED.flatMap((c, i) => {
          const y = -2.4 - i * 0.39;
          const wide = 3.4;
          return [
            word(`${c.key}Name`, c.says, [-0.7, y - 0.09], 0.25, "left"),
            group({ key: c.key }, [
              facets([box(1.35, y - 0.14, 1.35 + wide, y + 0.14)], HUE.track, {
                key: "track",
                ...BEHIND,
              }),
              facets(
                [box(1.35, y - 0.14, 1.35 + (wide * c.clear) / c.of, y + 0.14)],
                HUE.with,
                { key: "bar", ...BEHIND },
              ),
            ]),
            word(
              `${c.key}Count`,
              `${c.clear} of ${c.of} people`,
              [1.35 + wide + 0.15, y - 0.09],
              0.25,
              "left",
            ),
          ];
        }),
        word(
          "slower",
          "Slower in older people, and when more than one lobe has it.",
          [-0.7, -3.28],
          0.25,
          "left",
        ),
      ],
      comes(t, 4),
    ),
    ...titles("How it goes, in one air sac", DAYS_SAID[now]!),
  ];
}

// ----- Where it is ------------------------------------------------------------------------------------------------

/** One lung from the front, its inner side toward 0. */
export const LUNG: readonly Vec[] = through(
  [
    [0.42, 1.2],
    [0.62, 2.0],
    [1.15, 2.32],
    [1.7, 1.95],
    [2.2, 0.9],
    [2.5, -0.5],
    [2.62, -2.05],
    [2.45, -2.55],
    [1.75, -2.0],
    [0.95, -1.78],
    [0.45, -1.95],
    [0.36, -1.1],
    [0.55, -0.1],
  ],
  6,
  true,
);
/** What of a shape is on the left of a line from `a` to `b`. */
export function cutBy(loop: readonly Vec[], a: Vec, b: Vec): Vec[] {
  const side = (p: Vec): number =>
    (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  return loop.flatMap((p, i) => {
    const q = loop[(i + 1) % loop.length]!;
    const [s, t] = [side(p), side(q)];
    const met: Vec[] =
      s * t < 0
        ? [[lerp(p[0], q[0], s / (s - t)), lerp(p[1], q[1], s / (s - t))]]
        : [];
    return s >= 0 ? [p, ...met] : met;
  });
}
/** The fissures, from a lung's outer side to its inner one. */
const LEVEL: readonly [Vec, Vec] = [
  [3, 0.42],
  [0, 0.52],
];
export const SLANT: readonly [Vec, Vec] = [
  [2.75, 0.25],
  [0.6, -2.1],
];
const LEFT_SLANT: readonly [Vec, Vec] = [
  [2.6, 0.85],
  [0.62, -2.1],
];
/** What is seen of the right lung's lower lobe from the front. */
const LOWER_LOBE = cutBy(LUNG, ...SLANT);
const CHEST = { k: 0.78, y: 0.72 } as const;
const PANEL_X = [-5.2, -0.1, 5.1] as const;
/** A point of a lung on a chest drawn at `cx`, on one side or the other. */
export const inChest =
  (cx: number, side: -1 | 1) =>
  ([x, y]: Vec): Vec => [cx + side * CHEST.k * x, CHEST.y + CHEST.k * y];

/** Patches in both lungs: place, how wide and how tall. */
export const PATCHES: readonly (readonly [number, number, number, number])[] = [
  [-1.6, 0.95, 0.3, 0.26],
  [-1.0, -0.35, 0.28, 0.34],
  [-1.95, -1.0, 0.33, 0.28],
  [-1.25, -1.4, 0.22, 0.2],
  [1.35, 1.35, 0.26, 0.24],
  [1.75, 0.1, 0.33, 0.28],
  [1.05, -0.75, 0.24, 0.3],
  [1.95, -1.3, 0.3, 0.32],
];
const chest = (cx: number): Element[] => [
  group({ key: "tubes" }, [
    facets(
      [
        [
          [-0.14, 2.62],
          [0.14, 2.62],
          [0.14, 1.12],
          [0.95, 0.6],
          [0.85, 0.36],
          [0, 0.86],
          [-0.85, 0.36],
          [-0.95, 0.6],
          [-0.14, 1.12],
        ].map(([x, y]) => inChest(cx, 1)([x!, y!])),
      ],
      HUE.windpipe,
      { key: "body" },
    ),
  ]),
  group({ key: "lungs" }, [
    facets(
      ([-1, 1] as const).map((s) => LUNG.map(inChest(cx, s))),
      HUE.lung,
      { key: "body" },
    ),
  ]),
];
/** Where a line crosses a lung's edge, from one side to the other. */
const across = (a: Vec, b: Vec): Vec[] => {
  const met = cutBy(LUNG, a, b).filter(
    (p) => !LUNG.some((q) => q[0] === p[0] && q[1] === p[1]),
  );
  return [met[0]!, met.at(-1)!];
};
const fissures = (cx: number): Element =>
  lines(
    [
      across(...LEVEL).map(inChest(cx, -1)),
      across(...SLANT).map(inChest(cx, -1)),
      across(...LEFT_SLANT).map(inChest(cx, 1)),
    ],
    0.03,
    { key: "fissures", stroke: HUE.fissure },
  );
/** The bare film of a chest: what lies under the lungs' air, and the heart and ribs over it. */
export function bareFilm(cx: number): {
  readonly under: Element[];
  readonly over: Element[];
} {
  const to = inChest(cx, 1);
  const at = (pts: readonly (readonly [number, number])[]): Vec[] =>
    pts.map(([x, y]) => to([x, y]));
  return {
    under: [
      facets([box(cx - 2.25, -1.36, cx + 2.25, 2.78)], HUE.film, {
        key: "ground",
        ...BEHIND,
      }),
      facets(
        [
          through(
            at([
              [-0.75, 2.6],
              [-0.8, 2.35],
              [-2.0, 1.95],
              [-2.72, 1.2],
              [-2.78, -2.7],
              [2.78, -2.7],
              [2.72, 1.2],
              [2.0, 1.95],
              [0.8, 2.35],
              [0.75, 2.6],
            ]),
            5,
            true,
          ).map(([x, y]): Vec => [
            clamp(x, cx - 2.25, cx + 2.25),
            clamp(y, -1.36, 2.78),
          ]),
        ],
        HUE.flesh,
        { key: "flesh", ...BEHIND },
      ),
    ],
    over: [
      facets(
        [
          // The heart, more of it on the person's left, and what is above it.
          through(
            at([
              [-0.26, 2.5],
              [0.26, 2.5],
              [0.36, 1.6],
              [0.55, 0.9],
              [0.6, 0.35],
              [1.05, -0.3],
              [1.5, -1.05],
              [1.52, -1.6],
              [1.1, -1.95],
              [0.2, -2.0],
              [-0.55, -1.9],
              [-0.74, -1.3],
              [-0.62, -0.5],
              [-0.42, 0.3],
              [-0.4, 1.2],
            ]),
            5,
            true,
          ),
        ],
        HUE.dense,
        { key: "heartShadow", ...BEHIND },
      ),
      strokes(
        ([-1, 1] as const).flatMap((s) =>
          [1.75, 1.15, 0.55, -0.05, -0.65, -1.25].map((y, i) => {
            const out = [1.75, 2.2, 2.4, 2.52, 2.58, 2.62][i]!;
            return at([
              [s * 0.32, y + 0.12],
              [s * out * 0.55, y + 0.2],
              [s * out * 0.93, y - 0.12],
              [s * out, y - 0.42],
            ]);
          }),
        ),
        HUE.rib,
        0.07,
        { key: "ribs", opacity: 0.4 },
      ),
    ],
  };
}
/** A chest X-ray as it is drawn here: air is dark, and what stops the rays is pale. */
function film(cx: number, plain: number): Element[] {
  const { under, over } = bareFilm(cx);
  const lower = LOWER_LOBE;
  const mid: Vec = [
    lower.reduce((a, p) => a + p[0], 0) / lower.length,
    lower.reduce((a, p) => a + p[1], 0) / lower.length,
  ];
  const shadow = (grow: number): Vec[] =>
    lower.map((p) =>
      inChest(cx, -1)([lerp(mid[0], p[0], grow), lerp(mid[1], p[1], grow)]),
    );
  return part(
    "film",
    [
      ...under,
      facets(
        ([-1, 1] as const).map((s) => LUNG.map(inChest(cx, s))),
        HUE.air,
        { key: "airInLungs", ...BEHIND },
      ),
      group({ key: "shadow" }, [
        facets([shadow(1)], HUE.dense, {
          key: "haze",
          opacity: 0.45,
          ...BEHIND,
        }),
        facets([shadow(0.84)], HUE.dense, {
          key: "body",
          opacity: 0.75,
          ...BEHIND,
        }),
      ]),
      ...over,
    ],
    plain,
  );
}
/** Of 100 adults in the hospital with pneumonia, what their X-rays showed (Jain and others 2015). */
export const SHOWN = [
  { key: "dense", says: "a dense area (consolidation)", of: 62 },
  { key: "patchy", says: "patches or streaks", of: 40 },
  { key: "around", says: "fluid around the lung", of: 31 },
] as const;
export const PLACES_SAID = [
  "It can fill much of one lobe. The right lung has three lobes, and the left has two.",
  "Or it lies in patches, in one lung or both.",
  "Air looks dark on a chest X-ray. Filled lung stops more of the rays, and looks pale.",
  "An X-ray shows where it is, and how much. It hardly tells which germ it is.",
] as const;
function places({ step: t }: PneumoniaBuild): Element[] {
  const [one, both, ray] = PANEL_X;
  const lower = LOWER_LOBE.map(inChest(one, -1));
  return [
    group({ key: "oneLobe" }, [
      ...chest(one),
      facets([lower], HUE.fluid, { key: "affected", ...BEHIND }),
      fissures(one),
    ]),
    word("oneSaid", "one lobe", [one, -1.72], 0.29),
    ...part(
      "patches",
      [
        ...chest(both),
        fissures(both),
        soft(
          PATCHES.map(([x, y, rx, ry], i) =>
            Array.from({ length: 9 }, (_, j) => {
              const a = (j * TAU) / 9;
              const k = 1 + 0.16 * libm.cos(3 * a + i);
              return inChest(
                both,
                1,
              )([x + rx * k * libm.cos(a), y + ry * k * libm.sin(a)]);
            }),
          ),
          HUE.fluid,
          { key: "affected", ...BEHIND },
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "bothSaid",
      [word("says", "patches in both", [both, -1.72], 0.29)],
      comes(t, 1),
    ),
    ...film(ray, comes(t, 2)),
    ...part(
      "filmSaid",
      [
        word("says", "a chest X-ray, drawn", [ray, -1.72], 0.29),
        ...small(
          "more",
          [
            "A drawing of the first one's",
            "X-ray, not a photograph.",
            "The pale corner on the left is",
            "the filled lobe.",
          ],
          [ray - 2.25, -2.2],
        ),
      ],
      comes(t, 2),
    ),
    ...part(
      "sides",
      small(
        "says",
        [
          "From the front, so the person's",
          "right is on the left. Green is filled.",
          "Much of a lower lobe is hidden",
          "behind the others.",
        ],
        [-7.45, -2.2],
      ),
    ),
    ...part(
      "seen",
      [
        word(
          "head",
          "Of 100 adults in a US study:",
          [-2.35, -2.2],
          0.25,
          "left",
        ),
        ...SHOWN.map((s, i) =>
          word(
            s.key,
            `${s.of}  ${s.says}`,
            [-2.35, -2.5 - i * 0.29],
            0.25,
            "left",
          ),
        ),
        word("two", "Some had two of these.", [-2.35, -3.37], 0.25, "left"),
      ],
      comes(t, 3),
    ),
    ...titles("Where it is in the lungs", PLACES_SAID[saidAt(t)]!),
  ];
}

// ----- What causes it ---------------------------------------------------------------------------------------------

/**
 * Of 100 people in the hospital with pneumonia, what was found: 2,259 adults
 * and 2,222 children in the US, 2010 to 2012 (Jain and others 2015, two
 * studies). `exact` is how many people.
 */
export const FOUND = {
  adults: { people: 2259, virus: 530, bacteria: 247, both: 59, other: 17 },
  children: { people: 2222, virus: 1472, bacteria: 175, both: 155, other: 0 },
} as const;
export type Who = keyof typeof FOUND;
type Cause = "virus" | "bacteria" | "both" | "other" | "none";
export const inHundred = (who: Who): Readonly<Record<Cause, number>> => {
  const { people, ...f } = FOUND[who];
  const of = (n: number): number => Math.round((100 * n) / people);
  const none = people - f.virus - f.bacteria - f.both - f.other;
  return {
    virus: of(f.virus),
    bacteria: of(f.bacteria),
    both: of(f.both),
    other: of(f.other),
    none: of(none),
  };
};
const CAUSES = [
  ["virus", "a virus"],
  ["bacteria", "bacteria"],
  ["both", "both of these"],
  ["other", "fungi, or TB and its kin"],
  ["none", "no germ found"],
] as const;
/** One person as a dot, in the color of what was found. */
function person(cause: Cause, at: readonly Vec[], r: number): Element[] {
  const each = (fill: string): Element =>
    dots(
      at.map(([x, y]) => [x, y, r] as const),
      fill,
      { key: cause, ...BEHIND },
    );
  if (at.length === 0) {
    return [];
  }
  switch (cause) {
    case "virus":
      return [each(HUE.virus)];
    case "bacteria":
      return [each(HUE.bacteria)];
    case "other":
      return [each(HUE.other)];
    case "both":
      return [
        each(HUE.virus),
        facets(
          at.map((c) =>
            Array.from({ length: 17 }, (_, i) =>
              spoke(c, r, -Math.PI / 2 + (i * Math.PI) / 16),
            ),
          ),
          HUE.bacteria,
          { key: "half", ...BEHIND },
        ),
      ];
    default:
      return [
        hoops(
          at.map(([x, y]) => [x, y, r * 0.85] as const),
          HUE.said,
          0.03,
          { key: cause },
        ),
      ];
  }
}
const GRID = { each: 0.33, top: 2.3, r: 0.125 } as const;
const GRID_X: Readonly<Record<Who, number>> = { adults: -7.3, children: 4.3 };
const spotAt = (who: Who, i: number): Vec => [
  GRID_X[who] + GRID.each * (i % 10),
  GRID.top - GRID.each * Math.floor(i / 10),
];
function hundred(who: Who, plain: number): Element[] {
  const n = inHundred(who);
  let at = 0;
  return part(
    who,
    [
      group(
        { key: "people" },
        CAUSES.flatMap(([cause]) => {
          const mine = Array.from({ length: n[cause] }, () =>
            spotAt(who, at++),
          );
          return person(cause, mine, GRID.r);
        }),
      ),
    ],
    plain,
  );
}
export const CAUSES_SAID = [
  "Of 100 adults in the hospital with pneumonia, no germ was found in 62.",
  "In children, a virus was found in most.",
  "These are the germs that were found most often.",
  "Finding a germ doesn't prove it is the cause, and finding none doesn't mean there was none.",
] as const;
function causes({ step: t }: PneumoniaBuild): Element[] {
  const [adults, children] = [inHundred("adults"), inHundred("children")];
  const kids = comes(t, 1);
  return [
    word("adultsHead", "100 adults", [-7.42, 2.62], 0.29, "left"),
    ...hundred("adults", 1),
    ...part(
      "childrenHead",
      [word("says", "100 children", [4.18, 2.62], 0.29, "left")],
      kids,
    ),
    ...hundred("children", kids),
    word("tableHead", "What was found", [-3.5, 2.62], 0.29, "left"),
    word("adultsColumn", "adults", [1.35, 2.62], 0.25, "right"),
    ...part(
      "childrenColumn",
      [word("says", "children", [3.2, 2.62], 0.25, "right")],
      kids,
    ),
    ...CAUSES.flatMap(([cause, says], i) => {
      const y = 2.12 - i * 0.46;
      return [
        group({ key: `${cause}Key` }, person(cause, [[-3.35, y]], 0.125)),
        word(`${cause}Name`, says, [-3.05, y - 0.09], 0.25, "left"),
        word(
          `${cause}Adults`,
          `${adults[cause]}`,
          [1.35, y - 0.09],
          0.25,
          "right",
        ),
        ...part(
          `${cause}Children`,
          [
            word(
              "says",
              cause === "other" ? "not given" : `${children[cause]}`,
              [3.2, y - 0.09],
              0.25,
              "right",
            ),
          ],
          kids,
        ),
      ];
    }),
    ...part(
      "who",
      small(
        "says",
        ["Of 2,259 adults in hospitals", "in the US, 2010 to 2012."],
        [-7.42, -1.16],
      ),
    ),
    ...part(
      "whoChildren",
      small(
        "says",
        ["Of 2,222 children in", "hospitals, the same years."],
        [4.18, -1.16],
      ),
      kids,
    ),
    ...passage(
      "mostAdults",
      "Most often, in adults",
      [
        "rhinovirus, a cold virus: 9 in 100",
        "influenza, the flu: 6 in 100",
        "pneumococcus, a bacterium: 5 in 100",
      ],
      [-7.42, -2.12],
      comes(t, 2),
    ),
    ...passage(
      "mostChildren",
      "Most often, in children",
      ["RSV: 28 in 100", "rhinovirus: 27 in 100", "metapneumovirus: 13 in 100"],
      [4.18, -2.12],
      comes(t, 2),
    ),
    ...passage(
      "limits",
      "What this can't say",
      [
        "Tests miss some germs. And some are found in healthy",
        "people too: rhinovirus in 17 of 100 healthy children,",
        "and in 22 of 100 with pneumonia. This was before",
        "COVID-19, and it differs by country and year.",
      ],
      [-3.5, -0.55],
      comes(t, 3),
    ),
    ...titles("What causes it", CAUSES_SAID[saidAt(t)]!),
  ];
}

// ----- Who it hits hardest ----------------------------------------------------------------------------------------

/** Hospital stays with pneumonia in a year, for each 10,000 people of an age (Jain and others 2015, two studies). */
export const STAYS = [
  ["0–1", 62.2],
  ["2–4", 23.8],
  ["5–9", 10.1],
  ["10–17", 4.2],
  ["18–49", 6.7],
  ["50–64", 26.3],
  ["65–79", 63.0],
  ["80+", 164.3],
] as const;
/** Deaths from lower respiratory infections in 2021, for each 100,000 people of an age, in the world (GBD 2021). */
export const DEATHS = [
  ["0–4", 76.2],
  ["5–14", 3.2],
  ["15–49", 4.1],
  ["50–69", 25.5],
  ["70+", 224.6],
] as const;
const AGE_CHART = { low: -0.55, tall: 2.2 } as const;
const barChart = (
  key: string,
  rows: readonly (readonly [string, number])[],
  x: number,
  each: number,
  most: number,
  plain: number,
): Element[] =>
  part(
    key,
    [
      facets(
        rows.map(([, n], i) =>
          box(
            x + each * i + each * 0.14,
            AGE_CHART.low,
            x + each * i + each * 0.86,
            AGE_CHART.low + (AGE_CHART.tall * n) / most,
          ),
        ),
        HUE.with,
        { key: "bar", ...BEHIND },
      ),
      lines(
        [
          [
            [x, AGE_CHART.low],
            [x + each * rows.length, AGE_CHART.low],
          ],
        ],
        0.03,
        { key: "axis", stroke: HUE.said },
      ),
      ...rows.flatMap(([age, n], i) => {
        const mx = x + each * (i + 0.5);
        return [
          word(`age${i}`, age, [mx, AGE_CHART.low - 0.35], 0.25),
          word(
            `count${i}`,
            n.toFixed(1),
            [mx, AGE_CHART.low + (AGE_CHART.tall * n) / most + 0.1],
            0.25,
          ),
        ];
      }),
    ],
    plain,
  );
export const AGES_SAID = [
  "The oldest go to the hospital with it most, and babies often do too.",
  "Across the world, too, it kills the youngest and the oldest most often.",
  "The youngest are still building defenses, and the oldest have weaker ones.",
] as const;
function ages({ step: t }: PneumoniaBuild): Element[] {
  return [
    word(
      "staysHead",
      "Hospital stays in a year, of 10,000 people",
      [-7.45, 2.62],
      0.29,
      "left",
    ),
    word("staysWhere", "US cities, 2010 to 2012", [-7.45, 2.24], 0.25, "left"),
    ...barChart("stays", STAYS, -7.45, 0.89, 164.3, 1),
    ...part(
      "deathsHead",
      [
        word(
          "says",
          "Deaths in a year, of 100,000 people",
          [0.95, 2.62],
          0.29,
          "left",
        ),
        word("where", "the world, 2021", [0.95, 2.24], 0.25, "left"),
      ],
      comes(t, 1),
    ),
    ...barChart("deaths", DEATHS, 0.95, 1.28, 224.6, comes(t, 1)),
    word("staysAge", "age in years", [-7.45, -1.26], 0.25, "left"),
    ...part(
      "deathsAge",
      [
        word("says", "age in years", [0.95, -1.26], 0.25, "left"),
        ...small(
          "more",
          [
            "These are lower respiratory infections: pneumonia, and",
            "bronchiolitis in babies. COVID-19 isn't counted.",
          ],
          [0.95, -1.68],
        ),
      ],
      comes(t, 1),
    ),
    ...passage(
      "whyAge",
      "Why these ages",
      [
        "In babies the immune system is still developing. With",
        "age it weakens, and other illnesses add to the risk: 78",
        "of 100 adults in the hospital study had one.",
      ],
      [-7.45, -1.98],
      comes(t, 2),
    ),
    ...part(
      "alsoRaises",
      small(
        "says",
        [
          "Smoking, polluted air, crowded places, trouble",
          "swallowing and weakened defenses raise it too.",
        ],
        [0.95, -2.7],
      ),
      comes(t, 2),
    ),
    ...titles("Who it hits hardest", AGES_SAID[saidAt(t)]!),
  ];
}

// ----- What the body and treatments do ----------------------------------------------------------------------------

/**
 * First cases of pneumonia among 84,496 people of 65 and older, half of
 * them given a pneumococcal vaccine (Bonten and others 2015).
 */
export const TRIAL = [
  { key: "itsTypes", says: "its types", without: 90, with: 49 },
  { key: "anyCause", says: "any cause", without: 787, with: 747 },
] as const;
const HELPS = [
  {
    key: "ownWork",
    x: -7.45,
    head: "The body's own work",
    says: [
      "White cells kill the germs,",
      "and macrophages clear up.",
      "Most people get better, but",
      "it can kill: 2 in 100 of the",
      "adults in a US study died.",
    ],
  },
  {
    key: "antibiotics",
    x: -3.6,
    head: "Antibiotics",
    says: [
      "They act on bacteria, and",
      "not on viruses. Which it is",
      "often isn't known at first,",
      "so most adults in hospitals",
      "get them: 99 in 100 in the",
      "US study of 2010 to 2012.",
    ],
  },
  {
    key: "richerAir",
    x: 0.25,
    head: "Extra oxygen",
    says: [
      "Sacs with too little air",
      "get more oxygen. Blood",
      "past filled ones still gets",
      "none. It gives the body",
      "time, and kills no germ.",
    ],
  },
  {
    key: "prevented",
    x: 4.1,
    head: "Vaccines",
    says: [
      "Some prevent it: those",
      "against pneumococci, Hib",
      "(a bacterium), flu, measles",
      "and whooping cough.",
    ],
  },
] as const;
type Help = (typeof HELPS)[number]["key"];
export const HELPS_SAID = [
  "The body clears pneumonia. Treatments help it, or keep it from starting.",
  "White cells do most of the clearing, once they have reached the air sacs.",
  "Antibiotics act on bacteria. They do nothing to viruses.",
  "Extra oxygen helps the blood that passes sacs with some air in them.",
  "Vaccines prevent some pneumonia: the kinds they are made for.",
] as const;
function helps({ step: t }: PneumoniaBuild): Element[] {
  const [own, kill, air, shot] = [1, 2, 3, 4].map((n) => into(t, n)) as [
    number,
    number,
    number,
    number,
  ];
  const BOX = { wide: 3.35, low: 0.72, high: 2.36 } as const;
  const sac = (c: Vec, r: number, fluid: number): Element[] => [
    facets([round(c, r)], HUE.sac, { key: "wall", ...BEHIND }),
    facets([round(c, r * 0.92)], HUE.fluid, {
      key: "fluid",
      ...BEHIND,
      opacity: fluid,
    }),
    ...(fluid < 1
      ? [
          facets([round(c, r * 0.92)], HUE.open, {
            key: "airIn",
            ...BEHIND,
            opacity: 1 - fluid,
          }),
        ]
      : []),
  ];
  const [a, b, c, d] = HELPS.map((h) => h.x) as [
    number,
    number,
    number,
    number,
  ];
  const mid: Vec = [a + BOX.wide / 2, 1.54];
  const tall = (n: number): number => (1.12 * n) / 787;
  const drawn: Record<Help, Element[]> = {
    ownWork: [
      ...sac(mid, 0.76, 1 - own),
      ...(
        [
          [-0.36, 0.3],
          [0.38, 0.2],
          [-0.1, -0.42],
        ] as Vec[]
      ).flatMap(([x, y], i) =>
        neutrophil(`n${i}`, [mid[0] + x, mid[1] + y], 0.16, 1 - own),
      ),
      ...macrophage("m", [mid[0] + 0.05, mid[1] + 0.02], {
        r: 0.2,
        eaten: own,
      }),
      ...part(
        "germs",
        bacteria(
          (
            [
              [0, 0.5],
              [-0.5, -0.12],
              [0.36, -0.28],
              [0.5, -0.05],
            ] as Vec[]
          ).map(([x, y]): Vec => [mid[0] + x, mid[1] + y]),
          0.045,
        ),
        1 - own,
      ),
    ],
    antibiotics: [
      ...part(
        "killed",
        bacteria(
          [0, 1, 2, 3, 4, 5].map((i): Vec => [
            b + 0.35 + 0.48 * (i % 3),
            1.95 - 0.52 * Math.floor(i / 3),
          ]),
          0.075,
        ),
        1 - kill,
      ),
      ...part(
        "remains",
        [
          hoops(
            [0, 1, 2, 3, 4, 5].map(
              (i) =>
                [
                  b + 0.35 + 0.48 * (i % 3),
                  1.95 - 0.52 * Math.floor(i / 3),
                  0.13,
                ] as const,
            ),
            HUE.bacteria,
            0.025,
            { key: "ring", dash: [0.05, 0.06] },
          ),
        ],
        kill,
      ),
      ...viruses(
        [0, 1, 2, 3, 4, 5].map((i): Vec => [
          b + 2.05 + 0.48 * (i % 3),
          1.95 - 0.52 * Math.floor(i / 3),
        ]),
        0.11,
      ),
    ],
    richerAir: [
      ...([0, 1] as const).flatMap((i) => {
        const at: Vec = [c + 0.85 + 1.65 * i, 1.72];
        return [
          group({ key: i === 0 ? "partFilled" : "wholeFilled" }, [
            facets([round(at, 0.52)], HUE.sac, { key: "wall", ...BEHIND }),
            facets([round(at, 0.47)], HUE.fluid, { key: "fluid", ...BEHIND }),
            ...(i === 0
              ? [
                  facets([round([at[0], at[1] + 0.08], 0.33)], HUE.open, {
                    key: "airIn",
                    ...BEHIND,
                  }),
                  ...oxygenDots(
                    [
                      [at[0] - 0.12, at[1] + 0.16],
                      [at[0] + 0.12, at[1] + 0.0],
                    ],
                    0.055,
                  ),
                  ...part(
                    "added",
                    oxygenDots(
                      [
                        [at[0] + 0.1, at[1] + 0.26],
                        [at[0] - 0.14, at[1] - 0.04],
                        [at[0] - 0.01, at[1] - 0.14],
                        [at[0] + 0.23, at[1] + 0.14],
                        [at[0] - 0.02, at[1] + 0.08],
                      ],
                      0.055,
                    ),
                    air,
                  ),
                ]
              : []),
          ]),
          facets(
            [box(at[0] - 0.72, 0.84, at[0] + 0.72, 1.12)],
            bloodAt(i === 0 ? lerp(0.85, OPEN, air) : ARRIVES),
            { key: i === 0 ? "bloodPart" : "bloodWhole", ...BEHIND },
          ),
        ];
      }),
    ],
    prevented: TRIAL.flatMap((r, i) => {
      const x = d + 0.3 + 1.65 * i;
      return [
        facets([box(x, 0.8, x + 0.5, 0.8 + tall(r.without))], HUE.without, {
          key: `${r.key}Without`,
          ...BEHIND,
        }),
        ...part(
          `${r.key}With`,
          [
            facets(
              [box(x + 0.68, 0.8, x + 1.18, 0.8 + tall(r.with))],
              HUE.with,
              { key: "with", ...BEHIND },
            ),
          ],
          shot,
        ),
      ];
    }),
  };
  const state: Readonly<Record<Help, readonly [string, string]>> = {
    ownWork: ["a filled air sac", "cleared, and open again"],
    antibiotics: ["bacteria, and viruses", "bacteria gone, viruses not"],
    richerAir: ["partly filled, and filled", "more oxygen in the first"],
    prevented: ["cases without a vaccine", "gray without, blue with"],
  };
  return [
    ...HELPS.flatMap((h, i) => {
      const done = [own, kill, air, shot][i]!;
      return [
        group({ key: h.key }, [
          facets([box(h.x, BOX.low, h.x + BOX.wide, BOX.high)], HUE.ground, {
            key: "ground",
            ...BEHIND,
          }),
          ...drawn[h.key],
        ]),
        word(
          `${h.key}State`,
          state[h.key][done > 0.85 ? 1 : 0],
          [h.x, 2.52],
          0.25,
          "left",
        ),
        ...passage(
          `${h.key}Said`,
          h.head,
          h.says,
          [h.x, i === 3 ? -0.05 : 0.28],
          comes(t, i + 1),
        ),
      ];
    }),
    ...TRIAL.flatMap((r, i) => {
      const x = d + 0.3 + 1.65 * i;
      return [
        word(`${r.key}Name`, r.says, [x + 0.59, 0.4], 0.25),
        word(
          `${r.key}N`,
          `${r.without}`,
          [x + 0.25, 0.9 + tall(r.without)],
          0.25,
          "center",
          INK,
        ),
        ...part(
          `${r.key}M`,
          [
            word(
              "says",
              `${r.with}`,
              [x + 0.93, 0.9 + tall(r.with)],
              0.25,
              "center",
              INK,
            ),
          ],
          shot,
        ),
      ];
    }),
    ...part(
      "trialSaid",
      small(
        "says",
        [
          "The trial: 84,496 people 65 and older, half given a vaccine against pneumococci. Its types caused fewer cases.",
          "From any cause, 747 and 787 are too close to tell apart.",
          "For some viruses, such as flu, there are medicines too, and for fungi. Very ill people may need a ventilator.",
        ],
        [-7.45, -2.5],
      ),
      comes(t, 4),
    ),
    ...titles("What the body and treatments do", HELPS_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<PneumoniaView, (b: PneumoniaBuild) => readonly Element[]>
> = { filled, days, places, causes, ages, helps };
const SILHOUETTE: Readonly<Record<PneumoniaView, readonly string[]>> = {
  filled: ["openSac", "filledSac"],
  days: ["sacOverDays"],
  places: ["oneLobe", "patches", "film"],
  causes: ["adults", "children"],
  ages: ["stays", "deaths"],
  helps: HELPS.map((h) => h.key),
};
const INKED = [
  "body",
  "wall",
  "ground",
  "bar",
  "virus",
  "bacteria",
  "both",
] as const;
export const drawPneumonia = (b: PneumoniaBuild): Element[] => [
  group(
    { key: "pneumoniaDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const PNEUMONIA_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function pneumoniaAnchors(b: PneumoniaBuild): Record<string, Vec> {
  const { step: t } = b;
  switch (b.shows) {
    case "filled":
      return {
        openSac: [OPEN_SAC.at[0] - 0.8, OPEN_SAC.at[1]],
        filledSac: [FULL_SAC.at[0] - 0.8, FULL_SAC.at[1]],
        ...(comes(t, 2) > 0.3 ? { mixed: [PART.x + 2, -2.02] as Vec } : {}),
        ...(comes(t, 3) > 0.3 ? { harder: [1.05, 0.2] as Vec } : {}),
      };
    case "days":
      return {
        sacOverDays: [DAY_SAC.at[0] - 1.45, DAY_SAC.at[1]],
        ...(comes(t, 1) > 0.3
          ? { monkeys: [DAY_AXIS.x + 1, DAY_AXIS.y] as Vec }
          : {}),
        ...(comes(t, 4) > 0.3 ? { cleared: [2, -2.32] as Vec } : {}),
      };
    case "places":
      return {
        oneLobe: [PANEL_X[0] - 1.6, -0.6],
        ...(comes(t, 1) > 0.3
          ? { patches: [PANEL_X[1] + 1.4, 0.8] as Vec }
          : {}),
        ...(comes(t, 2) > 0.3 ? { film: [PANEL_X[2] - 1.6, -0.6] as Vec } : {}),
      };
    case "causes":
      return {
        adults: spotAt("adults", 0),
        ...(comes(t, 1) > 0.3 ? { children: spotAt("children", 0) } : {}),
      };
    case "ages":
      return {
        stays: [-7.45 + 0.89 * 7.5, 0.6],
        ...(comes(t, 1) > 0.3
          ? { deaths: [0.95 + 1.28 * 4.5, 0.6] as Vec }
          : {}),
      };
    default:
      return Object.fromEntries(
        HELPS.map((h): [string, Vec] => [h.key, [h.x + 0.1, 1.5]]),
      );
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const FILLS = `${IN("filled")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  openSac: FILLS,
  filledSac: FILLS,
  mixed: `${FILLS}, from step 2`,
  harder: `${FILLS}, at step 3`,
  sacOverDays: IN("days"),
  monkeys: `${IN("days")} from step 1`,
  cleared: `${IN("days")} at step 4`,
  oneLobe: IN("places"),
  patches: `${IN("places")} from step 1`,
  film: `${IN("places")} from step 2`,
  adults: IN("causes"),
  children: `${IN("causes")} from step 1`,
  stays: IN("ages"),
  deaths: `${IN("ages")} from step 1`,
  ownWork: IN("helps"),
  antibiotics: IN("helps"),
  richerAir: IN("helps"),
  prevented: IN("helps"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "filled" an open air sac beside a filled one, and the oxygen in the blood; "days" one air sac from the first germs until it is clear; "places" one lobe, patches in both lungs, and a chest X-ray drawn; "causes" of 100 adults and 100 children, which germs were found; "ages" hospital stays and deaths by age; "helps" what the body, antibiotics, oxygen and vaccines do. */
  shows: z.enum(PNEUMONIA_VIEWS).default("filled"),
  /** "filled": 0 both open, 1 one filled, 2 the blood together, 3 why it is hard to breathe. "days": 0 germs arrive, 1 fluid, 2 white cells, 3 clearing up, 4 open again. "places": 0 one lobe, 1 patches, 2 the X-ray, 3 what it can't tell. "causes": 0 adults, 1 children, 2 the germs found most, 3 what this can't say. "ages": 0 hospital stays, 1 deaths, 2 why. "helps": 0 before, 1 the body, 2 antibiotics, 3 oxygen, 4 vaccines. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): PneumoniaBuild {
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

export const Pneumonia = component({
  describe:
    "What pneumonia is: what fills the air sacs and what that does to oxygen, how it goes and clears, where it is in the lungs, what causes it, whom it is hardest on, and what helps.",
  props,
  presets: "asset",
  render: (p: Props) => drawPneumonia(buildOf(p)),
  anchors: (p: Props) => pneumoniaAnchors(buildOf(p)),
  bounds: () => PNEUMONIA_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawPneumonia(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
