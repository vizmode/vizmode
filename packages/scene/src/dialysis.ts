/**
 * How dialysis cleans the blood: a person in a chair, the blood going
 * out of the arm through a machine and back, and beside them the filter
 * up close, where the blood and a cleaning fluid run opposite ways on
 * either side of a thin wall with tiny holes. "course" takes the
 * kidneys cleaning the blood, the kidneys failing, the blood going out
 * and back, the filter, the waste passing through it, the extra water
 * drawn off, the blood going back, and a usual week (notebooks/assets.md,
 * "How dialysis cleans the blood").
 *
 * Up close, every piece in the blood is followed: it comes in with the
 * blood, and a piece of waste, salt or water that goes through the wall
 * is the same piece in the fluid after it. So the waste thins out along
 * the filter because each piece is drawn where it is, not because the
 * drawing says so.
 */

import { lined } from "./cell-draw.ts";
import { facets, ramp, stretch, strokes, tubes } from "./cell-geom.ts";
import { arrows, shown } from "./child-side.ts";
import { borrowed } from "./cycle-place.ts";
import { component, z } from "./component.ts";
import { box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { Person } from "./person.ts";
import { hashed, lengthOf, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 7;

const HUE = {
  blood: "#f2d8d4",
  line: "#b9524f",
  lineDash: "#f6cfc9",
  lineHead: "#8f3a38",
  machineInk: "#3d4b56",
  cell: "#c45a57",
  cellPit: "#e3908a",
  protein: "#7a68ad",
  waste: "#8c5a10",
  salt: "#4f6170",
  water: "#2f7fc1",
  fluid: "#d6ecef",
  fluidTube: "#3f97a3",
  fluidLumen: "#d6ecef",
  wall: "#8297a3",
  machine: "#d4dce2",
  panel: "#bcc8d1",
  screen: "#3a4853",
  trace: "#8fcfae",
  pump: "#97a5b0",
  filter: "#eef3f5",
  cap: "#a9b6bf",
  chair: "#7d8f9e",
  cushion: "#9fb0bd",
  tape: "#f7f4ee",
  kidney: "#a8524a",
  kidneyFar: "#8f4a45",
  kidneyDull: "#9a8784",
  rim: "#e6eef4",
  week: "#c9d6de",
  session: "#3f97a3",
  zoom: "#98a2aa",
} as const;

// ----- When things come in ------------------------------------------------------------------------------

/** The machine and its lines come in on the way to 2, the filter's wall and fluid on the way to 3, and the week on the way to 7. */
const machineIn = (c: number): number => ramp(c, 1.55, 1.95);
const filterIn = (c: number): number => ramp(c, 2.5, 2.9);
const weekIn = (c: number): number => ramp(c, 6.45, 6.9);
/** How far the kidneys have failed. */
const failed = (c: number): number => ramp(c, 0.1, 0.75);
/** From when a piece that reaches its hole goes through it: waste and salt once the fluid runs, water once the pressure is lowered. */
export const THROUGH = { waste: 3.3, salt: 3.3, water: 4.3 } as const;
/** From when each count's words are said: as its change to the drawing begins, the kidneys failing, the machine, the filter's wall and fluid, the waste going through, the water, the blood named going back, and the week. */
export const WORDS_FROM = [
  0,
  0.1,
  1.55,
  2.5,
  THROUGH.waste,
  THROUGH.water,
  5.5,
  6.45,
] as const;

// ----- The person, the chair and the machine ---------------------------------------------------------

export const PATIENT = {
  pose: "sit",
  facing: "right",
  // Leaning back in a reclining chair, the head on its rest and the legs up.
  // Both forearms rest level, the far one beside the near.
  joints: {
    lean: 28,
    head: -8,
    legR: 22,
    kneeR: 62,
    legL: -22,
    kneeL: -62,
    armR: -24,
    elbowR: 24,
  },
  mood: "neutral",
  face: { smile: 0.4, raise: 0.3 },
  skin: "medium",
  hair: "short",
  hairColor: "brown",
  color: "#7fa3c4",
  pants: "#55657a",
};
const PATIENT_AT: Vec = [-5.5, -0.23];
const PATIENT_K = 1.35;
/** A point of the person's own frame, in the drawing's. */
const fromPatient = ([x, y]: Vec): Vec => [
  PATIENT_AT[0] + PATIENT_K * x,
  PATIENT_AT[1] + PATIENT_K * y,
];
const onPatient = (name: string): Vec =>
  fromPatient(
    Person.anchors!(Person.props.parse(PATIENT), undefined as never)[name]!,
  );
const ELBOW = onPatient("elbowL");
const HAND = onPatient("handL");
const along = (u: number): Vec => [
  lerp(ELBOW[0], HAND[0], u),
  lerp(ELBOW[1], HAND[1], u),
];
/** Where the two needles are, taped on the bare forearm: the one the blood goes out by, nearer the hand, and the one it comes back by. */
const NEEDLE_OUT = along(0.66);
const NEEDLE_BACK = along(0.36);
/** The place in the arm the blood is shown up close from, before the machine. */
const IN_ARM = along(0.5);
const FLOOR = -3.2;
/** The two kidneys, seen through the body at the back, wholly inside it: the far one higher and a little behind, the near one lower and ahead of it. */
const KIDNEYS: readonly { at: Vec; turn: number; far: boolean }[] = [
  { at: fromPatient([-0.46, -0.91]), turn: 0.45, far: true },
  { at: fromPatient([-0.34, -1.03]), turn: 0.45, far: false },
];
const KIDNEY_SIZE = 0.17;
/** Where the kidneys are named, above the head, with a line down past the face to them, across the person alone. */
const KIDNEY_TAG: Vec = [-5.75, 0.5];

/** A box with its corners rounded. */
const rounded = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
): Vec[] => {
  const corner = (cx: number, cy: number, from: number): Vec[] =>
    [0, 1, 2, 3, 4, 5].map((i): Vec => {
      const a = from + (i / 5) * (Math.PI / 2);
      return [cx + r * libm.cos(a), cy + r * libm.sin(a)];
    });
  return [
    ...corner(x1 - r, y0 + r, -Math.PI / 2),
    ...corner(x1 - r, y1 - r, 0),
    ...corner(x0 + r, y1 - r, Math.PI / 2),
    ...corner(x0 + r, y0 + r, Math.PI),
  ];
};
/** A slab from one point to another, `wide` across, its ends rounded. */
const slab = (a: Vec, b: Vec, wide: number): Vec[] => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const n = Math.hypot(dx, dy);
  const [ux, uy] = [dx / n, dy / n];
  const r = wide / 2;
  const end = (c: Vec, from: number): Vec[] =>
    [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i): Vec => {
      const t = from + (i / 8) * Math.PI;
      // Round the end, turning from one side of the slab to the other.
      const [cs, sn] = [libm.cos(t), libm.sin(t)];
      return [c[0] + r * (ux * cs - uy * sn), c[1] + r * (uy * cs + ux * sn)];
    });
  return [...end(b, -Math.PI / 2), ...end(a, Math.PI / 2)];
};
/** A closed outline with its corners cut round, twice over, its edges first cut short so only the corners round. */
const softened = (corners: readonly Vec[]): Vec[] =>
  [0, 1].reduce<Vec[]>(
    (ring) =>
      ring.flatMap((p, i): Vec[] => {
        const q = ring[(i + 1) % ring.length]!;
        return [
          [0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]],
          [0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]],
        ];
      }),
    corners.flatMap((p, i): Vec[] => {
      const q = corners[(i + 1) % corners.length]!;
      const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.06);
      return Array.from({ length: n }, (_, k): Vec => [
        lerp(p[0], q[0], k / n),
        lerp(p[1], q[1], k / n),
      ]);
    }),
  );

/** A reclining chair: its back and headrest behind the person, the seat, and the leg rest under the calves, on a stand. */
const chair = (): Element =>
  group({ key: "chair" }, [
    facets(
      [
        slab(
          fromPatient([-0.55, -1.42]),
          fromPatient([-1.12, -0.36]),
          0.28 * PATIENT_K,
        ),
        slab(
          fromPatient([-1.08, -0.36]),
          fromPatient([-1.1, 0.0]),
          0.26 * PATIENT_K,
        ),
      ],
      HUE.chair,
      { key: "back" },
    ),
    facets(
      [
        slab(
          fromPatient([-0.55, -1.65]),
          fromPatient([0.45, -1.6]),
          0.2 * PATIENT_K,
        ),
      ],
      HUE.cushion,
      {
        key: "seat",
      },
    ),
    facets(
      [
        // A wedge from the seat's end, its top along the calves and under the shoes, so the legs lie on it.
        softened([
          fromPatient([0.48, -1.304]),
          fromPatient([1.148, -1.35]),
          fromPatient([1.556, -1.348]),
          fromPatient([1.526, -1.496]),
          fromPatient([0.48, -1.622]),
        ]),
      ],
      HUE.cushion,
      {
        key: "legRest",
      },
    ),
    facets(
      [
        box(
          PATIENT_AT[0] - 0.1,
          FLOOR + 0.1,
          PATIENT_AT[0] + 0.1,
          fromPatient([0, -1.65])[1],
        ),
        // A strut from the stand up to the leg rest.
        slab(fromPatient([0.05, -1.68]), fromPatient([0.95, -1.56]), 0.08),
        rounded(
          PATIENT_AT[0] - 0.7,
          FLOOR,
          PATIENT_AT[0] + 0.7,
          FLOOR + 0.12,
          0.05,
        ),
      ],
      HUE.chair,
      { key: "frame" },
    ),
  ]);
/** The armrest, beside the person and under the bare forearm, so drawn over the near hip. */
const armrest = (): Element =>
  group({ key: "armrest" }, [
    facets(
      [
        slab(
          [ELBOW[0] - 0.02, ELBOW[1] - 0.19],
          [HAND[0] + 0.02, HAND[1] - 0.19],
          0.12,
        ),
      ],
      HUE.chair,
      { key: "rest" },
    ),
  ]);

/** The person's own drawing, with the near forearm bare to a rolled sleeve, the brows short and soft, and only the near cheek's blush. */
const patientDrawing = (els: readonly Element[]): Element[] =>
  els.flatMap((e): Element[] => {
    if (e.kind === "group") {
      return [{ ...e, children: patientDrawing(e.children) }];
    }
    // Seen from the side, the far cheek is out of sight, and its blush would stand past the face's edge.
    if (e.key === "blushR") {
      return [];
    }
    if (e.kind !== "path") {
      return [e];
    }
    if (e.key === "forearmL") {
      return [
        { ...e, color: SKIN_NEAR, width: 0.17 },
        {
          ...e,
          key: "sleeve",
          d: [{ closed: false, pts: [0, 0, 0, -0.1] }],
          width: 0.23,
        },
      ];
    }
    const line = e.d[0];
    if ((e.key === "browL" || e.key === "browR") && typeof line === "object") {
      const q = line.pts;
      const [x0, y0, x1, y1] = [q[0]!, q[1]!, q.at(-2)!, q.at(-1)!];
      const [x2, y2] = [lerp(x0, x1, 0.62), lerp(y0, y1, 0.62)];
      return [
        {
          ...e,
          d: [
            {
              closed: false,
              pts: [x0, y0, (x0 + x2) / 2, (y0 + y2) / 2 + 0.018, x2, y2],
            },
          ],
          width: 0.024,
        },
      ];
    }
    return [e];
  });
/** The skin of the near arm, as the near hand is drawn. */
export const SKIN_NEAR = "#f6c297";

const patient = (c: number): Element[] => {
  const dim = failed(c);
  return [
    group(
      { key: "patient", at: PATIENT_AT, scale: PATIENT_K },
      borrowed("dialysis patient", Person, PATIENT, patientDrawing),
    ),
    // Seen through the body: two, each a kidney's shape and color, dulled a little as they fail, and a pale rim round each, as an organ is drawn through the skin.
    group(
      { key: "kidneys" },
      KIDNEYS.flatMap(({ at, turn, far }, i) => [
        facets([kidneyShape(at, KIDNEY_SIZE + 0.03, turn)], HUE.rim, {
          key: i === 0 ? "farRim" : "nearRim",
        }),
        facets(
          [kidneyShape(at, KIDNEY_SIZE, turn)],
          mix(far ? HUE.kidneyFar : HUE.kidney, HUE.kidneyDull, 0.55 * dim),
          { key: i === 0 ? "far" : "near" },
        ),
      ]),
    ),
  ];
};

/** A kidney's bean, `size` long from its middle, its dent toward the body's middle. */
const kidneyShape = (at: Vec, size: number, turn: number): Vec[] =>
  Array.from({ length: 36 }, (_, i): Vec => {
    const t = (i / 36) * 2 * Math.PI;
    // An oval, pulled in on one side for the dent.
    const dent = 0.32 * libm.exp(-4 * (libm.cos(t) + 1) * (libm.cos(t) + 1));
    const x = size * 0.62 * libm.cos(t) * (1 - dent) + size * 0.1 * dent;
    const y = size * libm.sin(t);
    return [
      at[0] + x * libm.cos(turn) - y * libm.sin(turn),
      at[1] + x * libm.sin(turn) + y * libm.cos(turn),
    ];
  });

/** The machine, from the floor up, beside the chair. */
const MACHINE = { x0: -3.3, x1: -1.45, y0: FLOOR, y1: 0.25 } as const;
/** The filter, lying across the front of the machine near its top. */
const FILTER = { x0: -3.05, x1: -1.72, y: -0.6, r: 0.16 } as const;
const PUMP: Vec = [-2.38, -1.75];
const PUMP_R = 0.3;
/** Where the cleaning fluid goes into the filter and comes out, under it. */
const PORTS = { fresh: -1.95, used: -2.45 } as const;

const OUT_LINE: readonly Vec[] = through(
  [
    NEEDLE_OUT,
    [NEEDLE_OUT[0] + 0.3, NEEDLE_OUT[1] + 0.12],
    [-4.45, -1.42],
    [-3.85, -1.95],
    [-3.45, -2.25],
    [PUMP[0] - 0.42, PUMP[1] - PUMP_R - 0.1],
    [PUMP[0], PUMP[1] - PUMP_R - 0.06],
    [PUMP[0] + PUMP_R + 0.06, PUMP[1]],
    [PUMP[0], PUMP[1] + PUMP_R + 0.06],
    [PUMP[0] - 0.5, PUMP[1] + 0.48],
    [FILTER.x0 - 0.18, FILTER.y - 0.32],
    [FILTER.x0 - 0.16, FILTER.y - 0.04],
    [FILTER.x0, FILTER.y],
  ],
  10,
);
const BACK_LINE: readonly Vec[] = through(
  [
    [FILTER.x1, FILTER.y],
    [FILTER.x1 + 0.3, FILTER.y + 0.15],
    [FILTER.x1 + 0.3, 0.5],
    [-2.9, 0.88],
    [-4.45, 0.62],
    [-5.15, -0.5],
    [NEEDLE_BACK[0] + 0.1, NEEDLE_BACK[1] + 0.45],
    NEEDLE_BACK,
  ],
  10,
);

/** Where each line's arrowhead is along it, and its name beside that. */
const OUT_HEAD = 0.42;
const BACK_HEAD = 0.55;
const OUT_SAID: Vec = [-3.95, -2.62];
const BACK_SAID: Vec = [-4.0, 0.05];
/** An arrowhead on a line at a share of its length, pointing the way the blood goes. */
const headOn = (line: readonly Vec[], u: number): Vec[] => {
  const length = lengthOf(line);
  const tip = stretch(line, 0, u).at(-1)!;
  const tail = stretch(line, 0, u - 0.22 / length).at(-1)!;
  const [dx, dy] = [tip[0] - tail[0], tip[1] - tail[1]];
  const n = Math.hypot(dx, dy);
  const [ux, uy] = [dx / n, dy / n];
  const back: Vec = [tip[0] - 0.3 * ux, tip[1] - 0.3 * uy];
  return [
    [tip[0] + 0.04 * ux, tip[1] + 0.04 * uy],
    [back[0] - 0.17 * uy, back[1] + 0.17 * ux],
    [back[0] + 0.17 * uy, back[1] - 0.17 * ux],
  ];
};

/** The blood in a line, moving: pale marks along it, a little at a time. */
const flowing = (
  line: readonly Vec[],
  head: number,
  c: number,
  key: string,
): Element => {
  const length = lengthOf(line);
  const gap = 0.28;
  const moved = (c * 1.9) % gap;
  const marks: Vec[][] = [];
  for (let s = moved; s + 0.08 < length; s += gap) {
    marks.push(stretch(line, s / length, (s + 0.08) / length));
  }
  return group({ key }, [
    strokes([line], HUE.line, 0.11, { key: "tube" }),
    strokes(marks, HUE.lineDash, 0.04, { key: "blood" }),
    facets([headOn(line, head)], HUE.lineHead, { key: "way" }),
  ]);
};

const machine = (c: number): Element[] =>
  shown("machine", machineIn(c), () => {
    const { x0, x1, y0, y1 } = MACHINE;
    return [
      facets([rounded(x0, y0 + 0.12, x1, y1, 0.14)], HUE.machine, {
        key: "body",
      }),
      facets(
        [rounded(x0 + 0.15, y1 - 0.45, x1 - 0.15, y1 - 0.12, 0.05)],
        HUE.screen,
        {
          key: "screen",
        },
      ),
      strokes(
        [
          Array.from({ length: 13 }, (_, i): Vec => [
            lerp(x0 + 0.3, x1 - 0.3, i / 12),
            y1 - 0.3 + 0.06 * libm.sin(i * 1.3 + c * 3),
          ]),
        ],
        HUE.trace,
        0.03,
        { key: "trace" },
      ),
      facets(
        [
          oval([x0 + 0.3, y0 + 0.08], 0.09, 0.09, 16),
          oval([x1 - 0.3, y0 + 0.08], 0.09, 0.09, 16),
        ],
        HUE.screen,
        { key: "wheels" },
      ),
      facets([rounded(x0 + 0.12, -2.55, x1 - 0.12, -1.2, 0.08)], HUE.panel, {
        key: "panel",
      }),
    ];
  });

const pump = (c: number): Element[] =>
  shown("pump", machineIn(c), () => {
    const turn = c * 2.4;
    return [
      facets([oval(PUMP, PUMP_R, PUMP_R, 36)], HUE.pump, { key: "wheel" }),
      strokes(
        [0, 1].map((i): Vec[] => {
          const a = turn + i * Math.PI;
          return [
            [
              PUMP[0] - (PUMP_R - 0.07) * libm.cos(a),
              PUMP[1] - (PUMP_R - 0.07) * libm.sin(a),
            ],
            [
              PUMP[0] + (PUMP_R - 0.07) * libm.cos(a),
              PUMP[1] + (PUMP_R - 0.07) * libm.sin(a),
            ],
          ];
        }),
        HUE.screen,
        0.06,
        { key: "rotor" },
      ),
    ];
  });

const filter = (c: number): Element[] =>
  shown("filter", machineIn(c), () => {
    const { x0, x1, y, r } = FILTER;
    return [
      group({ key: "fluidLines" }, [
        ...tubes(
          [
            [
              [PORTS.fresh, y - r],
              [PORTS.fresh, -0.92],
            ],
            [
              [PORTS.used, y - r],
              [PORTS.used, -0.92],
            ],
          ],
          0.12,
          0.035,
          { membrane: HUE.fluidTube, lumen: HUE.fluidLumen },
        ).map((e, i): Element => ({ ...e, key: ["tube", "inside"][i]! })),
      ]),
      facets([rounded(x0, y - r, x1, y + r, 0.07)], HUE.filter, {
        key: "body",
      }),
      strokes(
        [-0.07, 0, 0.07].map((d): Vec[] => [
          [x0 + 0.1, y + d],
          [x1 - 0.1, y + d],
        ]),
        HUE.line,
        0.025,
        { key: "fibers" },
      ),
      facets(
        [
          box(x0 - 0.05, y - r - 0.03, x0 + 0.06, y + r + 0.03),
          box(x1 - 0.06, y - r - 0.03, x1 + 0.05, y + r + 0.03),
        ],
        HUE.cap,
        { key: "caps" },
      ),
    ];
  });

const tape = (at: Vec, key: string): Element =>
  group({ key }, [
    facets(
      [rounded(at[0] - 0.09, at[1] - 0.075, at[0] + 0.09, at[1] + 0.075, 0.03)],
      HUE.tape,
      {
        key: "tape",
      },
    ),
  ]);

const bloodLines = (c: number): Element[] =>
  shown("lines", machineIn(c), () => [
    flowing(OUT_LINE, OUT_HEAD, c, "bloodOut"),
    flowing(BACK_LINE, BACK_HEAD, c, "bloodBack"),
    tape(NEEDLE_OUT, "needleOut"),
    tape(NEEDLE_BACK, "needleBack"),
  ]);

// ----- The filter up close ------------------------------------------------------------------------------

/** The close-up: the blood above the wall, the fluid below it. */
export const X0 = -0.75;
export const X1 = 5.85;
export const BLOOD = { low: 0.47, high: 2.45 } as const;
export const WALL = { low: 0.27, high: 0.47 } as const;
export const FLUID = { low: -1.85, high: 0.27 } as const;
/** How far the blood and the fluid go in a count. */
export const BLOOD_SPEED = 8;
export const FLUID_SPEED = 10;
export const HOLE = 0.12;
/** Where the holes in the wall are. */
export const HOLES: readonly number[] = Array.from(
  { length: 20 },
  (_, i) => X0 + 0.25 + 0.33 * i,
).filter((x) => x < X1 - 0.2);

export type Kind = "cell" | "protein" | "waste" | "salt" | "water";
const KINDS: readonly Kind[] = ["cell", "protein", "waste", "salt", "water"];
/** How large each is, and how many to a unit of blood's length at most. */
export const SIZE: Readonly<Record<Kind, number>> = {
  cell: 0.17,
  protein: 0.1,
  waste: 0.068,
  salt: 0.05,
  water: 0.075,
};
const MOST: Readonly<Record<Kind, number>> = {
  cell: 1.0,
  protein: 0.8,
  waste: 6.0,
  salt: 2.4,
  water: 2.0,
};
/** How much of each there is in the blood, against the most: the waste a little in health, and more of all three as the kidneys fail, building up all along the blood at once. */
const share = (kind: Kind, time: number): number => {
  const f = failed(time);
  return kind === "cell" || kind === "protein"
    ? 1
    : kind === "waste"
      ? lerp(0.13, 1, f)
      : f;
};
/** How far a piece goes along the blood before it reaches its hole, on average. */
const REACH: Readonly<Record<"waste" | "salt" | "water", number>> = {
  waste: 2.1,
  salt: 2.6,
  water: 2.8,
};
/** How far before its hole a piece starts down to it. */
const APPROACH = 1.4;
const ACROSS = 0.05;
const SETTLE = 0.2;
const FIRST_IN = -1.2;
const LAST_IN = LAST + 0.1;

interface Piece {
  readonly id: number;
  readonly kind: Kind;
  /** When it comes in at the left. */
  readonly enters: number;
  /** It is in the blood while the share of its kind is more than this: so waste builds up evenly all along as the kidneys fail. */
  readonly rank: number;
  readonly lane: number;
  /** Where it goes through the wall, and the lane it takes in the fluid, if it ever does. */
  readonly hole?: number;
  readonly fluidLane?: number;
}
const SEEDS: Readonly<Record<Kind, number>> = {
  cell: 11,
  protein: 23,
  waste: 37,
  salt: 41,
  water: 53,
};
/** Draws spread evenly over 0 to 1, one after another, so that how far pieces go is not left to chance. */
const spread = (j: number, seed: number, step: number): number =>
  (j * step + hashed(seed, 1)) % 1;
/** Every piece that ever comes in with the blood. */
export const PIECES: readonly Piece[] = (() => {
  const out: Piece[] = [];
  for (const kind of KINDS) {
    const gap = 1 / (MOST[kind] * BLOOD_SPEED);
    const seed = SEEDS[kind];
    const r = SIZE[kind];
    for (let j = 0; FIRST_IN + j * gap < LAST_IN; j++) {
      const enters = FIRST_IN + (j + 0.6 * (hashed(j, seed) - 0.5)) * gap;
      const rank = 0.96 * hashed(j, seed + 1);
      const lane = lerp(
        BLOOD.low + r + 0.06,
        BLOOD.high - r - 0.06,
        spread(j, seed + 2, 0.6180339887498949),
      );
      let hole: number | undefined;
      if (kind === "waste" || kind === "salt" || kind === "water") {
        const far =
          -REACH[kind] *
          libm.log(1 - 0.999 * spread(j, seed + 3, 0.41421356237309515));
        const at = HOLES.find((x) => x >= X0 + Math.max(0.4, far));
        // It goes through only if the wall lets it by when it gets there.
        if (
          at !== undefined &&
          enters + (at - X0) / BLOOD_SPEED >= THROUGH[kind]
        ) {
          hole = at;
        }
      }
      out.push({
        id: out.length,
        kind,
        enters,
        rank,
        lane,
        ...(hole === undefined
          ? {}
          : {
              hole,
              fluidLane: lerp(
                FLUID.low + r + 0.08,
                FLUID.high - r - 0.12,
                hashed(j, seed + 4),
              ),
            }),
      });
    }
  }
  return out;
})();

export type Side = "blood" | "wall" | "fluid" | "gone";
export interface Place {
  readonly id: number;
  readonly kind: Kind;
  readonly side: Side;
  readonly at: Vec;
  /** How large it is drawn: less at the close-up's ends, where it comes in and goes out. */
  readonly r: number;
}
/** Where a piece is at a count. */
export const placeOf = (p: Piece, c: number): Place => {
  const t = c - p.enters;
  const x = X0 + BLOOD_SPEED * t;
  // Never wider than the room to the close-up's end, so that none sticks out
  // of it (a cell is 1.25 of its size wide).
  const edge = (at: number, kind: Kind): number =>
    Math.min(SIZE[kind], Math.max(0, Math.min(at - X0, X1 - at)) / 1.3);
  const base = { id: p.id, kind: p.kind };
  if (t < 0) {
    return { ...base, side: "gone", at: [X0, p.lane], r: 0 };
  }
  // Not yet built up in the blood: it grows in where it is.
  const there = clamp((share(p.kind, c) - p.rank) / 0.04);
  if (there <= 0) {
    return { ...base, side: "gone", at: [x, p.lane], r: 0 };
  }
  if (p.hole === undefined || x < p.hole) {
    const top = WALL.high + SIZE[p.kind] + 0.01;
    const down = p.hole === undefined ? 0 : ramp(x, p.hole - APPROACH, p.hole);
    const at: Vec = [x, lerp(p.lane, top, down)];
    return x > X1
      ? { ...base, side: "gone", at, r: 0 }
      : { ...base, side: "blood", at, r: edge(x, p.kind) * there };
  }
  const reached = p.enters + (p.hole - X0) / BLOOD_SPEED;
  const u = (c - reached) / ACROSS;
  if (u < 1) {
    return {
      ...base,
      side: "wall",
      at: [
        p.hole,
        lerp(WALL.high + SIZE[p.kind], WALL.low - SIZE[p.kind], clamp(u)),
      ],
      r: SIZE[p.kind],
    };
  }
  const s = c - reached - ACROSS;
  const fx = p.hole - FLUID_SPEED * s;
  const at: Vec = [
    fx,
    lerp(WALL.low - SIZE[p.kind] - 0.01, p.fluidLane!, ramp(s, 0, SETTLE)),
  ];
  return fx < X0
    ? { ...base, side: "gone", at, r: 0 }
    : { ...base, side: "fluid", at, r: edge(fx, p.kind) };
};
/** Every piece in the close-up at a count. */
export const piecesAt = (c: number): Place[] =>
  PIECES.map((p) => placeOf(p, c)).filter(
    (q) => q.side !== "gone" && q.r > 0.004,
  );

/** The shape each is drawn as, so that none is told by its color alone. */
const outlineOf = (kind: Kind, [x, y]: Vec, r: number, id: number): Vec[][] => {
  switch (kind) {
    case "cell":
      return [oval([x, y], r * 1.25, r * 0.8, 28, 0.3 * (hashed(id, 5) - 0.5))];
    case "protein":
      // A folded chain: three lobes as one.
      return [0, 1, 2].map((i) => {
        const a = (i * 2 * Math.PI) / 3 + id;
        return oval(
          [x + 0.55 * r * libm.cos(a), y + 0.55 * r * libm.sin(a)],
          0.62 * r,
          0.62 * r,
          16,
        );
      });
    case "waste":
      return [oval([x, y], r, r, 16)];
    case "salt":
      return [box(x - r, y - r, x + r, y + r)];
    case "water":
      // A drop, its point up.
      return [
        Array.from({ length: 18 }, (_, i): Vec => {
          const a = -Math.PI / 2 + (i / 17) * 2 * Math.PI;
          const k = 1 - 0.75 * clamp(libm.sin(a));
          return [x + r * libm.cos(a) * k, y + r * (libm.sin(a) * 1.35 + 0.2)];
        }),
      ];
  }
};
const FILL: Readonly<Record<Kind, string>> = {
  cell: HUE.cell,
  protein: HUE.protein,
  waste: HUE.waste,
  salt: HUE.salt,
  water: HUE.water,
};
const pieces = (c: number, side: Side, kind: Kind, key: string): Element[] => {
  const those = piecesAt(c).filter((q) => q.side === side && q.kind === kind);
  if (those.length === 0) {
    return [];
  }
  return [
    group({ key }, [
      facets(
        those.flatMap((q) => outlineOf(kind, q.at, q.r, q.id)),
        FILL[kind],
        { key: "pieces" },
      ),
      ...(kind === "cell"
        ? [
            facets(
              those.map((q) => oval(q.at, q.r * 0.55, q.r * 0.3, 18)),
              HUE.cellPit,
              { key: "pits" },
            ),
          ]
        : []),
    ]),
  ];
};

const closeUp = (c: number): Element[] => {
  // The wall between its holes.
  const edges = [X0, ...HOLES.flatMap((x) => [x - HOLE / 2, x + HOLE / 2]), X1];
  const wallParts = Array.from({ length: edges.length / 2 }, (_, i) =>
    box(edges[2 * i]!, WALL.low, edges[2 * i + 1]!, WALL.high),
  );
  return [
    group({ key: "bloodSide" }, [
      facets([box(X0, BLOOD.low, X1, BLOOD.high)], HUE.blood, {
        key: "ground",
      }),
    ]),
    ...shown("fluidSide", filterIn(c), () => [
      // Up under the wall, so that its holes open on the fluid.
      facets([box(X0, FLUID.low, X1, WALL.high)], HUE.fluid, {
        key: "ground",
      }),
      // The fluid's way, as faint lines along it.
      strokes(
        [-1.25, -0.55].map((y): Vec[] => {
          const s = (c * FLUID_SPEED * 0.1) % 1;
          return [
            [lerp(X1, X0, 0.1 + 0.08 * s), y],
            [lerp(X1, X0, 0.9), y],
          ];
        }),
        mix(HUE.fluid, HUE.fluidTube, 0.35),
        0.03,
        { key: "way" },
      ),
    ]),
    ...shown("wall", filterIn(c), () => [
      facets(wallParts, HUE.wall, { key: "band" }),
    ]),
    ...pieces(c, "blood", "cell", "cells"),
    ...pieces(c, "blood", "protein", "proteins"),
    ...pieces(c, "blood", "waste", "waste"),
    ...pieces(c, "blood", "salt", "salt"),
    ...pieces(c, "blood", "water", "water"),
    ...pieces(c, "wall", "waste", "wasteThrough"),
    ...pieces(c, "wall", "salt", "saltThrough"),
    ...pieces(c, "wall", "water", "waterThrough"),
    ...pieces(c, "fluid", "waste", "wasteInFluid"),
    ...pieces(c, "fluid", "salt", "saltInFluid"),
    ...pieces(c, "fluid", "water", "waterInFluid"),
  ];
};

/** The faint lines from where the close-up is of to the close-up. */
const zoom = (c: number): Element[] => {
  // From the arm until the machine comes in, and from the filter once its wall is drawn.
  const arm = 1 - machineIn(c);
  const inFilter = filterIn(c);
  const lines = (ends: readonly Vec[], low: number): Vec[][] => [
    [ends[0]!, [X0, BLOOD.high]],
    [ends[1]!, [X0, low]],
  ];
  const ring = oval(IN_ARM, 0.13, 0.13, 20);
  return [
    ...shown("zoom", 0.6 * arm, () => [
      strokes(
        lines(
          [
            [IN_ARM[0], IN_ARM[1] + 0.13],
            [IN_ARM[0], IN_ARM[1] - 0.13],
          ],
          BLOOD.low,
        ),
        HUE.zoom,
        0.025,
        { key: "lines" },
      ),
      strokes([[...ring, ring[0]!]], HUE.zoom, 0.025, { key: "spot" }),
    ]),
    ...shown("zoomFilter", 0.6 * inFilter, () => [
      strokes(
        lines(
          [
            [FILTER.x1 - 0.4, FILTER.y + FILTER.r],
            [FILTER.x1 - 0.4, FILTER.y - FILTER.r],
          ],
          FLUID.low,
        ),
        HUE.zoom,
        0.025,
        { key: "lines" },
      ),
    ]),
  ];
};

// ----- A usual week ---------------------------------------------------------------------------------------

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SESSION_DAYS = [0, 2, 4];
const WEEK = {
  x0: -7.2,
  step: 0.84,
  wide: 0.62,
  low: 1.4,
  high: 2.08,
} as const;
/** When in the day a session is drawn, from the morning: four hours of the day's twenty-four. */
export const SESSION_HOURS: readonly [number, number] = [8, 12];
const week = (c: number): Element[] =>
  shown("week", weekIn(c), () => {
    const { x0, step, wide, low, high } = WEEK;
    const at = (h: number): number => lerp(high, low, h / 24);
    return [
      facets(
        DAYS.map((_, i) => box(x0 + i * step, low, x0 + i * step + wide, high)),
        HUE.week,
        { key: "days" },
      ),
      facets(
        SESSION_DAYS.map((i) =>
          box(
            x0 + i * step,
            at(SESSION_HOURS[1]),
            x0 + i * step + wide,
            at(SESSION_HOURS[0]),
          ),
        ),
        HUE.session,
        { key: "sessions" },
      ),
      ...DAYS.map((d, i) =>
        word(`day${i}`, d, [x0 + i * step + wide / 2, low - 0.27], 0.22),
      ),
      word(
        "weekSaid",
        "a usual week at a center:",
        [x0, high + 0.55],
        0.26,
        "left",
      ),
      word(
        "hoursSaid",
        "3 sessions, each about 4 hours",
        [x0, high + 0.22],
        0.26,
        "left",
      ),
    ];
  });

// ----- The words ------------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string, string])[] = [
  [
    "healthy kidneys",
    "Healthy kidneys clean the blood all day, taking out waste, extra salt and extra water.",
    "",
  ],
  [
    "when kidneys fail",
    "When the kidneys fail, waste, extra salt and extra water stay in the blood.",
    "Dialysis does part of their work: it cleans the blood outside the body.",
  ],
  [
    "out and back",
    "A needle in the arm lets blood out, a little at a time. A pump moves it through a filter",
    "and back. Only about a small teacup of blood is outside the body at once.",
  ],
  [
    "the filter",
    "In the filter, blood and a cleaning fluid flow opposite ways, on either side of a thin wall",
    "with tiny holes. They never mix.",
  ],
  [
    "waste goes through",
    "Waste and extra salt pass through the holes, because there is less of them in the fluid,",
    "so the blood has less and less along the way. Blood cells and proteins are too big, and stay.",
  ],
  [
    "extra water",
    "The pressure is lower on the fluid's side, and that draws extra water off the blood.",
    "",
  ],
  [
    "back to the body",
    "The cleaned blood goes back into the arm through a second needle.",
    "",
  ],
  [
    "how often",
    "Usually about four hours, three times a week, at a dialysis center. Dialysis does part",
    "of the kidneys' work, not all of it, and it doesn't heal them.",
  ],
];
const LEGEND: readonly (readonly [Kind, string])[] = [
  ["cell", "blood cell"],
  ["protein", "protein"],
  ["waste", "waste"],
  ["salt", "extra salt"],
  ["water", "extra water"],
];
const legend = (): Element[] => {
  let x = X0 + 0.1;
  const y = -2.72;
  const out: Element[] = [];
  for (const [kind, name] of LEGEND) {
    const r = Math.max(SIZE[kind], 0.07);
    out.push(
      group({ key: `${kind}Key` }, [
        facets(outlineOf(kind, [x + r, y], r, 2), FILL[kind], { key: "mark" }),
        word("name", name, [x + 2 * r + 0.12, y - 0.09], 0.25, "left"),
      ]),
    );
    x += 2 * r + 0.12 + name.length * 0.128 + 0.3;
  }
  return out;
};

const written = (c: number): Element[] => {
  // What is drawn is said as it begins to be drawn.
  const now = WORDS_FROM.findLastIndex((from) => c >= from);
  const [title, one, two] = SAID[now]!;
  const fluid = filterIn(c) > 0.5;
  return [
    word("title", title, [-7.3, 3.95], 0.36, "left"),
    word("said", one, [-7.3, 3.52], 0.28, "left"),
    ...(two === "" ? [] : [word("saidToo", two, [-7.3, 3.17], 0.28, "left")]),
    word("bloodSaid", "blood", [X1 + 0.18, 1.42], 0.28, "left"),
    word(
      "closeSaid",
      fluid ? "inside the filter, up close" : "blood in the arm, up close",
      [X0, 2.62],
      0.26,
      "left",
    ),
    ...(fluid
      ? [
          word("wallSaid", "thin wall,", [X1 + 0.18, 0.43], 0.24, "left"),
          word("holesSaid", "tiny holes", [X1 + 0.18, 0.12], 0.24, "left"),
          word("fluidSaid", "cleaning", [X1 + 0.18, -0.62], 0.28, "left"),
          word("fluidToo", "fluid", [X1 + 0.18, -0.95], 0.28, "left"),
          word(
            "freshSaid",
            "fresh fluid in",
            [X1 - 0.75, -2.15],
            0.24,
            "right",
          ),
          word("usedSaid", "used fluid out", [X0 + 0.55, -2.15], 0.24, "left"),
          ...arrows(
            [
              [
                [X1 - 0.05, -2.06],
                [X1 - 0.65, -2.06],
              ],
              [
                [X0 + 0.5, -2.06],
                [X0 - 0.05, -2.06],
              ],
            ],
            HUE.fluidTube,
            0.05,
          ).map((e, i): Element => ({
            ...e,
            key: ["fluidShafts", "fluidHeads"][i]!,
          })),
        ]
      : []),
    ...(c >= THROUGH.water
      ? [
          word(
            "pressureSaid",
            "lower pressure",
            [X1 + 0.18, -1.3],
            0.22,
            "left",
          ),
        ]
      : []),
    ...arrows(
      [
        [
          [X0 + 3.4, 2.71],
          [X0 + 4.1, 2.71],
        ],
      ],
      HUE.line,
      0.05,
    ).map((e, i): Element => ({
      ...e,
      key: ["bloodShafts", "bloodHeads"][i]!,
    })),
    ...(c >= WORDS_FROM[6]
      ? [word("backSaid", "back to the arm", [X1, 2.62], 0.26, "right")]
      : []),
    ...(machineIn(c) > 0.5
      ? [
          word(
            "pumpSaid",
            "pump",
            [PUMP[0], PUMP[1] - PUMP_R - 0.42],
            0.24,
            "center",
            HUE.machineInk,
          ),
          word(
            "filterSaid",
            "filter",
            [FILTER.x0 + 0.24, FILTER.y - 0.42],
            0.22,
            "center",
            HUE.machineInk,
          ),
          word("outSaid", "blood out", OUT_SAID, 0.22),
          word("inArmSaid", "blood back", BACK_SAID, 0.22),
        ]
      : []),
    word(
      "kidneysSaid",
      failed(c) < 0.5 ? "kidneys" : "kidneys, failing",
      [KIDNEY_TAG[0], KIDNEY_TAG[1]],
      0.24,
    ),
    strokes(
      [
        [
          [KIDNEY_TAG[0] + 0.15, KIDNEY_TAG[1] - 0.14],
          [KIDNEYS[1]!.at[0], KIDNEYS[1]!.at[1] + 0.2],
        ],
      ],
      HUE.zoom,
      0.025,
      { key: "kidneysLeader" },
    ),
  ];
};

// ----- The drawing ----------------------------------------------------------------------------------------------

const drawing = (c: number): Element[] => [
  chair(),
  ...patient(c),
  armrest(),
  ...zoom(c),
  ...machine(c),
  ...pump(c),
  ...bloodLines(c),
  ...filter(c),
  ...closeUp(c),
  ...week(c),
  ...legend(),
  ...written(c),
];

export interface DialysisBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["chair", "patient", "armrest", "machine", "filter"];
/** Inked inside the outline: the chair, and the machine's and filter's bodies. */
const INKED = ["back", "seat", "legRest", "rest", "frame", "body"];
export const drawDialysis = (b: DialysisBuild): Element[] => [
  group(
    { key: "dialysis", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const DIALYSIS_BOUNDS: readonly [number, number, number, number] = [
  -7.5, -3.3, 7.5, 4.25,
];
/** A place in the blood or the fluid with no piece near it, for a label of the ground itself. */
const clearIn = (c: number, low: number, high: number): Vec => {
  const near = piecesAt(c);
  for (let i = 0; i < 60; i++) {
    const at: Vec = [
      lerp(X1 - 0.3, X0 + 0.3, (i % 10) / 9),
      lerp(high - 0.18, low + 0.18, Math.floor(i / 10) / 5),
    ];
    if (
      near.every(
        (q) => Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) > q.r + 0.12,
      )
    ) {
      return at;
    }
  }
  return [X1 - 0.3, high - 0.18];
};
/** A piece of one kind in the blood, whole and clear of the others, for its label. */
const pieceIn = (c: number, kind: Kind): Vec | undefined => {
  const all = piecesAt(c);
  return all.find(
    (q) =>
      q.kind === kind &&
      q.side === "blood" &&
      q.r >= SIZE[kind] * 0.99 &&
      q.at[1] > WALL.high + 0.3 &&
      all.every(
        (o) =>
          o === q ||
          Math.hypot(o.at[0] - q.at[0], o.at[1] - q.at[1]) > o.r + q.r + 0.04,
      ),
  )?.at;
};
/** Where a label for each part ends. */
export function dialysisAnchors(b: DialysisBuild): Record<string, Vec> {
  const c = b.course;
  const machineOn = machineIn(c) > 0.5;
  const fluidOn = filterIn(c) > 0.5;
  return {
    patient: onPatient("chest"),
    kidneys: KIDNEYS[1]!.at,
    chair: fromPatient([0, -1.62]),
    armrest: [(ELBOW[0] + HAND[0]) / 2, (ELBOW[1] + HAND[1]) / 2 - 0.19],
    bloodSide: clearIn(c, BLOOD.low, BLOOD.high),
    ...Object.fromEntries(
      (
        [
          ["cells", "cell"],
          ["proteins", "protein"],
          ["waste", "waste"],
        ] as const
      ).flatMap(([part, kind]) => {
        const at = pieceIn(c, kind);
        return at === undefined ? [] : [[part, at]];
      }),
    ),
    ...(machineOn
      ? {
          machine: [MACHINE.x0 + 0.3, -2.8],
          pump: PUMP,
          filter: [(FILTER.x0 + FILTER.x1) / 2, FILTER.y],
          bloodOut: stretch(OUT_LINE, 0, 0.4).at(-1)!,
          bloodBack: stretch(BACK_LINE, 0, 0.5).at(-1)!,
          needleOut: NEEDLE_OUT,
          needleBack: NEEDLE_BACK,
          fluidLines: [PORTS.fresh, -0.8],
        }
      : {}),
    ...(fluidOn
      ? {
          wall: [X1 - 0.2, (WALL.low + WALL.high) / 2],
          fluidSide: clearIn(c, FLUID.low, FLUID.high),
        }
      : {}),
    ...(weekIn(c) > 0.5 ? { week: [WEEK.x0 + 0.3, WEEK.high - 0.1] } : {}),
  };
}
/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  machine: 'is drawn from "course" 2, the blood going out and back',
  pump: 'is drawn from "course" 2, the blood going out and back',
  filter: 'is drawn from "course" 2, the blood going out and back',
  lines: 'is drawn from "course" 2, the blood going out and back',
  bloodOut: 'is drawn from "course" 2, the blood going out and back',
  bloodBack: 'is drawn from "course" 2, the blood going out and back',
  needleOut: 'is drawn from "course" 2, the blood going out and back',
  needleBack: 'is drawn from "course" 2, the blood going out and back',
  fluidLines: 'is drawn from "course" 2, the blood going out and back',
  wall: 'is drawn from "course" 3, the filter up close',
  fluidSide: 'is drawn from "course" 3, the filter up close',
  week: 'is drawn at "course" 7, a usual week',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): DialysisBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, healthy kidneys, to ${LAST}, a usual week of dialysis, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Dialysis = component({
  describe:
    "How dialysis cleans the blood: out of the arm, through a filter where waste passes a thin wall into a cleaning fluid, and back.",
  props,
  presets: "asset",
  render: (p: Props) => drawDialysis(buildOf(p)),
  anchors: (p: Props) => dialysisAnchors(buildOf(p)),
  bounds: () => DIALYSIS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawDialysis({ course: p.course }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
