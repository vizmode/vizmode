/**
 * A honey bee colony (notebooks/assets.md, "A honey bee colony"): its
 * three castes, and a face of its comb with the bees at their work.
 *
 * The queen is a fertile female, larger than the workers, with a longer
 * abdomen; a drone is a male, larger than a worker, with eyes twice as
 * large, a stouter abdomen and no sting. Workers are 10 to 15 mm long,
 * queens 18 to 20 and drones 15 to 17 (Animal Diversity Web), and each
 * is drawn at the middle of its range. A worker's cell is 5.2 to 5.4 mm
 * across and a drone's 6.2 to 6.4 (Zhang and others, 2024).
 *
 * The comb is drawn as feral colonies keep it, the brood low in the
 * middle and the honey beside and above it (Wikipedia, "Brood (honey
 * bee)"), with drone cells along its foot. `honey`, 0 to 1, makes honey:
 * a forager passes a drop of nectar mouth to mouth to a house bee, which
 * puts it in an open cell; a bee fans it, and it thickens as its water
 * goes; then the cell is capped with wax (Wikipedia, "Honey"). `lay`,
 * 0 to 1, has the queen lay two eggs: a fertilized one, a female, in a
 * worker's cell, and an unfertilized one, a male, in a drone's (Wikipedia,
 * "Queen bee").
 *
 * On the whole comb each step is small, so two close views draw one
 * large: "honey", the cell being filled and the bees round it, and
 * "lay", the queen laying in two cells cut through.
 */

import type { Element } from "./draw.ts";
import { circle, ellipse, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import type { InsectBuild } from "./insect.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

export const CASTES = ["worker", "queen", "drone"] as const;
export type Caste = (typeof CASTES)[number];

/** Each caste's length over a worker's, at the middle of its range. */
export const LONG: Readonly<Record<Caste, number>> = {
  worker: 1,
  queen: 19 / 12.5,
  drone: 16 / 12.5,
};

// ----- The comb ---------------------------------------------------------------

/** A worker is drawn 2 long, so a millimeter is 2 / 12.5 of a unit. */
const MM = 2 / 12.5;
/** A worker's cell across its flats, and a drone's. */
const CELL = 5.3 * MM;
const DRONE_CELL = 6.3 * MM;

const COLS = 13;
const ROWS = 8;
const DRONE_COLS = 10;

const WAX = "#e9cd7c";
const WALL = "#d7b25c";
const FLOOR = "#b98a3e";
const EMPTY = "#5a3e1e";
const NECTAR = "#f4cf6a";
const HONEY = "#d9952a";
const CAP = "#f1e3b8";
const BROOD_CAP = "#c48d4c";
const GRUB = "#f6f0de";
const POLLEN = ["#e3a826", "#d9792a", "#cdb83c", "#e7c046"] as const;

type Store =
  | "honey"
  | "nectar"
  | "pollen"
  | "egg"
  | "larva"
  | "brood"
  | "empty";

interface Cell {
  readonly col: number;
  readonly row: number;
  readonly at: Vec;
  readonly r: number;
  readonly store: Store;
}

/** A pointed-top hexagon's corners, `r` from its middle to each. */
function hexagon(at: Vec, r: number): Vec[] {
  return Array.from({ length: 6 }, (_, i): Vec => {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    return [at[0] + r * libm.cos(a), at[1] + r * libm.sin(a)];
  });
}

const R = CELL / Math.sqrt(3);
const DRONE_R = DRONE_CELL / Math.sqrt(3);
const WIDTH = (COLS + 0.5) * CELL;
const TOP = 0;
const ROW = 1.5 * R;
const WORKER_FOOT = TOP - (ROWS - 1) * ROW - R;
const DRONE_TOP = WORKER_FOOT - 0.12 - DRONE_R;
const DRONE_ROW = 1.5 * DRONE_R;
const FOOT = DRONE_TOP - DRONE_ROW - DRONE_R;
const LEFT = -WIDTH / 2;
/** Where the drone cells and the workers' both reach, either side. */
const JOIN_LEFT = Math.max(
  LEFT + CELL,
  -((DRONE_COLS + 0.5) * DRONE_CELL) / 2 + DRONE_CELL * 0.5,
);

/** What a worker's cell holds, by where it is: honey above, brood below. */
function storeAt(col: number, row: number): Store {
  const mid = (COLS - 1) / 2;
  const off = Math.abs(col - mid);
  if (row <= 1) {
    return "honey";
  }
  if (row === 2) {
    return off > 4.5 ? "honey" : "nectar";
  }
  if (row === 3) {
    return off > 5 ? "nectar" : off > 3.5 ? "nectar" : "pollen";
  }
  if (off > 5) {
    return row % 2 === 0 ? "pollen" : "nectar";
  }
  if (off > 4.5) {
    return "pollen";
  }
  // The brood: capped in the middle, the larvae round it, the eggs last.
  const d = Math.hypot(off * 1.0, (row - 5.6) * 1.3);
  return d < 2.3 ? "brood" : d < 3.6 ? "larva" : "egg";
}

const CELLS: readonly Cell[] = [
  ...Array.from({ length: ROWS }, (_, row) =>
    Array.from({ length: COLS }, (_, col): Cell => {
      const at: Vec = [
        LEFT + CELL * (col + 0.5 + (row % 2 === 1 ? 0.5 : 0)),
        TOP - row * ROW,
      ];
      return { col, row, at, r: R, store: storeAt(col, row) };
    }),
  ).flat(),
  ...Array.from({ length: 2 }, (_, row) =>
    Array.from({ length: DRONE_COLS }, (_, col): Cell => {
      const at: Vec = [
        -((DRONE_COLS + 0.5) * DRONE_CELL) / 2 +
          DRONE_CELL * (col + 0.5 + (row % 2 === 1 ? 0.5 : 0)),
        DRONE_TOP - row * DRONE_ROW,
      ];
      return { col, row: ROWS + row, at, r: DRONE_R, store: "brood" };
    }),
  ).flat(),
];

const cellAt = (col: number, row: number): Cell =>
  CELLS.find((c) => c.col === col && c.row === row)!;

/** The open cell the nectar goes into, and the cells the queen lays in. */
const STORE_CELL = cellAt(9, 3);
const WORKER_EGG_CELL = cellAt(3, 6);
const DRONE_EGG_CELL = cellAt(3, ROWS + 1);
const SPECIAL = new Set([STORE_CELL, WORKER_EGG_CELL, DRONE_EGG_CELL]);

export const COLONY_BOUNDS: readonly [number, number, number, number] = [
  LEFT - 0.35,
  FOOT - 0.35,
  -LEFT + 0.35,
  TOP + R + 0.35,
];

// ----- The bees on it ----------------------------------------------------------

/** A bee drawn by insect.ts: its elements and its anchors. */
export type Bee = (
  b: InsectBuild,
  caste: Caste,
  key: string,
) => {
  readonly els: Element[];
  readonly at: Readonly<Record<string, Vec>>;
  /** Where each foot is drawn. */
  readonly feet: readonly Vec[];
};

export const ROLES = [
  "queen",
  "drone",
  "nurse",
  "builder",
  "receiver",
  "forager",
  "fanner",
] as const;
type Role = (typeof ROLES)[number];

/** Which of a bee's points is set where, as insect.ts anchors them. */
type Pin = "thorax" | "mouth" | "abdomen";

interface Placed {
  readonly caste: Caste;
  /** Its point `pin` is at `to`, and its head points `turn` degrees round. */
  readonly pin: Pin;
  readonly to: Vec;
  readonly turn: number;
}

/** A point at `d` from `p`, `deg` degrees round from +x. */
const out = (p: Vec, deg: number, d: number): Vec => {
  const a = (deg * Math.PI) / 180;
  return [p[0] + d * libm.cos(a), p[1] + d * libm.sin(a)];
};

const toward = (from: Vec, to: Vec): number =>
  (libm.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;

/** Turned by `deg` degrees, counter-clockwise. */
function turned(p: Vec, deg: number): Vec {
  const a = (deg * Math.PI) / 180;
  const c = libm.cos(a);
  const s = libm.sin(a);
  return [c * p[0] - s * p[1], s * p[0] + c * p[1]];
}

/** The house bee's thorax, below the cell it stores the nectar in. */
const RECEIVER = out(STORE_CELL.at, -100, 0.82);
/** It takes the drop facing the forager, then turns to the cell. */
const PASS_TURN = -12;
const PUT_TURN = toward(RECEIVER, STORE_CELL.at);
/** The gap between the two mouths that the drop crosses. */
const GAP = 0.26;

/** The way the house bee faces, at a moment of making honey. */
function receiverTurn(honey: number): number {
  const s = honeyStages(honey);
  return lerp(PASS_TURN, PUT_TURN, s.turn - s.back);
}

/** Where each bee is, at a moment of making honey and of laying. */
function placed(
  honey: number,
  lay: number,
  mouth: (caste: Caste, turn: number) => Vec,
  close = false,
): Readonly<Record<Role, Placed>> {
  const move = smoothstep((lay - 0.2) / 0.4);
  // Done, she walks on off the drone cell, head first.
  const on = smoothstep((lay - 0.76) / 0.16) * 1.1;
  // Its mouth as the house bee faces the forager to take the drop.
  const met = plus(RECEIVER, mouth("worker", PASS_TURN));
  return {
    queen: {
      caste: "queen",
      pin: "abdomen",
      to: out(
        [
          lerp(WORKER_EGG_CELL.at[0], DRONE_EGG_CELL.at[0], move),
          lerp(WORKER_EGG_CELL.at[1], DRONE_EGG_CELL.at[1], move),
        ],
        QUEEN_LAST,
        on,
      ),
      turn: lerp(62, QUEEN_LAST, move),
    },
    drone: {
      caste: "drone",
      pin: "thorax",
      to: [2.6, FOOT + 1.05],
      turn: 168,
    },
    nurse: { caste: "worker", pin: "mouth", to: NURSED.at, turn: 172 },
    builder: {
      caste: "worker",
      pin: "mouth",
      to: out(STORE_CELL.at, 160, 0.36),
      turn: -20,
    },
    receiver: {
      caste: "worker",
      pin: "thorax",
      to: RECEIVER,
      turn: receiverTurn(honey),
    },
    forager: {
      caste: "worker",
      pin: "mouth",
      to: out(met, PASS_TURN, GAP),
      turn: PASS_TURN + 180,
    },
    // Up close, the fanning bee stands at the cell's rim, its tail to
    // the nectar; on the whole comb, clear of the bees that bring it.
    fanner: {
      caste: "worker",
      pin: "thorax",
      to: close ? out(STORE_CELL.at, 84, 1.62) : out(STORE_CELL.at, 76, 1.95),
      turn: 80,
    },
  };
}

const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];

/** The way the queen faces as she lays in the drone cell. */
const QUEEN_LAST = 100;

/** The larva the nurse feeds. */
const NURSED = cellAt(8, 7);

/** The stages of making honey, each 0 to 1 in its share of `honey`. */
function honeyStages(honey: number) {
  const h = clamp(honey);
  return {
    pass: smoothstep((h - 0.03) / 0.2),
    turn: smoothstep((h - 0.24) / 0.1),
    put: smoothstep((h - 0.34) / 0.06),
    back: smoothstep((h - 0.42) / 0.1),
    fill: smoothstep((h - 0.36) / 0.1),
    fan: h > 0.44 && h < 0.8 ? (h - 0.44) / 0.36 : 0,
    thicken: smoothstep((h - 0.46) / 0.32),
    cap: smoothstep((h - 0.8) / 0.18),
  };
}

/** When the queen lays each egg, as she lifts from its cell. */
const LAID = [0.12, 0.64] as const;

/** Each egg, 0 to 1, as the queen lays it. */
function eggsLaid(lay: number) {
  const l = clamp(lay);
  return {
    fertilized: smoothstep((l - LAID[0]) / 0.1),
    unfertilized: smoothstep((l - LAID[1]) / 0.1),
  };
}

/** The wingbeats a fanning bee has made, at a moment of `honey`. */
const FANS = 9;

function beeBuilds(b: InsectBuild, honey: number) {
  const worker: InsectBuild = { ...b, view: "above", facing: "right" };
  const fan = honeyStages(honey).fan;
  return (role: Role | "nurse"): InsectBuild =>
    role === "fanner" && fan > 0
      ? {
          ...worker,
          flap: fan * FANS,
          feeling: { ...worker.feeling, spread: 0.55 },
        }
      : worker;
}

function eggShape(key: string | undefined, at: Vec, share: number): Element {
  return group(
    {
      ...(key === undefined ? {} : { key }),
      at,
      rotate: 30,
      ...(share === 1 ? {} : { opacity: share }),
    },
    [
      ellipse(0.1, 0.045, {
        fill: "#fbf7ea",
        stroke: "#cbbf9c",
        width: 0.008,
      }),
    ],
  );
}

/** A cell's inside, as what it holds. */
function contents(cell: Cell, i: number): Element[] {
  const inner = hexagon(cell.at, cell.r * 0.86);
  const floor = polygon(inner, { fill: FLOOR, stroke: null });
  switch (cell.store) {
    case "honey":
      return [
        polygon(inner, { fill: CAP, stroke: mix(CAP, WALL, 0.5), width: 0.01 }),
      ];
    case "brood":
      return [
        polygon(inner, {
          fill: BROOD_CAP,
          stroke: mix(BROOD_CAP, "#6b4a22", 0.4),
          width: 0.01,
        }),
      ];
    case "nectar":
      return [
        floor,
        group({ at: cell.at }, [
          circle(cell.r * 0.68, { fill: NECTAR, stroke: null, opacity: 0.85 }),
          ellipse(cell.r * 0.22, cell.r * 0.12, {
            at: [-cell.r * 0.25, cell.r * 0.3],
            rotate: 25,
            fill: "#fff8df",
            stroke: null,
            opacity: 0.7,
          }),
        ]),
      ];
    case "pollen":
      return [
        floor,
        group({ at: cell.at }, [
          circle(cell.r * 0.7, {
            fill: POLLEN[(i * 7 + cell.row) % POLLEN.length]!,
            stroke: null,
          }),
        ]),
      ];
    case "larva":
      return [
        floor,
        path(
          P.smooth(
            Array.from({ length: 9 }, (_, k): Vec => {
              const a = ((i % 6) * Math.PI) / 3 + (k / 8) * 1.65 * Math.PI;
              return [
                cell.at[0] + cell.r * 0.4 * libm.cos(a),
                cell.at[1] + cell.r * 0.4 * libm.sin(a),
              ];
            }),
          ),
          {
            fill: null,
            stroke: GRUB,
            width: cell.r * 0.42,
            cap: "round",
          },
        ),
      ];
    case "egg":
      return [floor, eggShape(undefined, cell.at, 1)];
    case "empty":
      return [polygon(inner, { fill: EMPTY, stroke: null })];
  }
}

const STORES: readonly [Store, string][] = [
  ["honey", "cappedHoney"],
  ["nectar", "nectar"],
  ["pollen", "pollen"],
  ["egg", "broodEggs"],
  ["larva", "broodLarvae"],
  ["brood", "cappedBrood"],
];

function drawComb(keep: (c: Cell) => boolean = () => true): Element[] {
  const allWorkers = CELLS.filter((c) => c.row < ROWS && !SPECIAL.has(c));
  const allDrones = CELLS.filter((c) => c.row >= ROWS && !SPECIAL.has(c));
  const workers = allWorkers.filter(keep);
  const drones = allDrones.filter(keep);
  // Each cell's look by its place among all of its kind, whatever shows.
  const own = (c: Cell): number =>
    (c.row >= ROWS ? allDrones : allWorkers)
      .filter((d) => d.store === c.store)
      .indexOf(c);
  const sheet = [...workers, ...drones];
  // The wax the cells are built of, under them all.
  const walls = path(
    sheet.flatMap((c) => P.polyline(hexagon(c.at, c.r + 0.012), true)),
    { fill: WAX, stroke: WALL, width: 0.02 },
  );
  // Wax joins the drone cells to the workers' above them.
  const join = polygon(
    [
      [JOIN_LEFT, WORKER_FOOT + R * 0.5],
      [-JOIN_LEFT, WORKER_FOOT + R * 0.5],
      [-JOIN_LEFT, DRONE_TOP + DRONE_R * 0.5],
      [JOIN_LEFT, DRONE_TOP + DRONE_R * 0.5],
    ],
    { fill: WAX, stroke: null },
  );
  return [
    group({ key: "honeycomb" }, [
      join,
      walls,
      ...STORES.filter(([store]) => workers.some((c) => c.store === store)).map(
        ([store, key]) =>
          group(
            { key },
            workers
              .filter((c) => c.store === store)
              .flatMap((c) => contents(c, own(c))),
          ),
      ),
      ...(drones.length === 0
        ? []
        : [
            group(
              { key: "droneCells" },
              drones.flatMap((c) => contents(c, own(c))),
            ),
          ]),
    ]),
  ];
}

/** An open cell, cleaned and waiting, on the wax of the comb. */
function openCell(key: string, cell: Cell, kids: Element[]): Element {
  return group({ key }, [
    polygon(hexagon(cell.at, cell.r + 0.012), {
      fill: WAX,
      stroke: WALL,
      width: 0.02,
    }),
    polygon(hexagon(cell.at, cell.r * 0.86), { fill: EMPTY, stroke: null }),
    ...kids,
  ]);
}

/** The cell the nectar goes in: filled, thickened, then capped. */
function storeCell(honey: number): Element {
  const s = honeyStages(honey);
  const cell = STORE_CELL;
  const kids: Element[] = [];
  if (s.fill > 0) {
    kids.push(
      group({ key: "storedNectar", at: cell.at }, [
        circle(cell.r * 0.68 * (0.45 + 0.55 * s.fill), {
          fill: mix(NECTAR, HONEY, s.thicken),
          stroke: null,
          opacity: 0.9,
        }),
      ]),
    );
  }
  if (s.cap > 0) {
    kids.push(
      group({ key: "waxCap", at: cell.at, scale: s.cap }, [
        polygon(hexagon([0, 0], cell.r * 0.86), {
          fill: CAP,
          stroke: mix(CAP, WALL, 0.5),
          width: 0.01,
        }),
      ]),
    );
  }
  return openCell("storeCell", cell, kids);
}

/** The water leaving the nectar as it is fanned: wisps over the cell. */
function vapor(honey: number): Element[] {
  const f = honeyStages(honey).fan;
  if (f === 0) {
    return [];
  }
  const cell = STORE_CELL;
  return [
    group(
      { key: "water" },
      [-0.12, 0.04, 0.18].map((dx, k) => {
        const rise = (f * 3 + k / 3) % 1;
        const base: Vec = [cell.at[0] + dx, cell.at[1] + 0.1 + rise * 0.45];
        return path(
          P.smooth([
            base,
            [base[0] + 0.04, base[1] + 0.07],
            [base[0] - 0.02, base[1] + 0.14],
            [base[0] + 0.03, base[1] + 0.21],
          ]),
          {
            fill: null,
            // Blue for water, against pale wax and dark ground alike.
            stroke: "#5b93bd",
            width: 0.035,
            cap: "round",
            opacity: libm.sin(Math.PI * rise) * 0.85,
          },
        );
      }),
    ),
  ];
}

/** Where the drop of nectar is, from the forager's mouth to the cell. */
function dropAt(
  honey: number,
  mouths: Readonly<Record<"forager" | "receiver", Vec>>,
): Vec | undefined {
  const s = honeyStages(honey);
  const h = clamp(honey);
  if (h <= 0 || h >= DROP_END) {
    return undefined;
  }
  const from = s.pass < 1 ? mouths.forager : mouths.receiver;
  const to = s.pass < 1 ? mouths.receiver : STORE_CELL.at;
  const t = s.pass < 1 ? s.pass : s.put;
  return [lerp(from[0], to[0], t), lerp(from[1], to[1], t)];
}

/** When the drop is in the cell, and no longer drawn apart. */
const DROP_END = 0.4;

/** Each bee as a stroke from its tail to its head, and how wide. */
type Strokes = readonly (readonly [Vec, Vec, number])[];

/** How far a point is from a stroke between two points. */
function fromStroke(p: Vec, a: Vec, b: Vec): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = clamp(
    ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy),
  );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** The cells no bee covers at any moment of making honey or laying. */
function freeCells(bees: (honey: number, lay: number) => Strokes): Set<Cell> {
  const moments = Array.from({ length: 21 }, (_, i) => i / 20);
  const strokes = moments.flatMap((t) => bees(t, t));
  return new Set(
    CELLS.filter(
      (c) =>
        !SPECIAL.has(c) &&
        strokes.every(([a, b, w]) => fromStroke(c.at, a, b) > w + c.r * 0.3),
    ),
  );
}

interface Colony {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
}

/** The colony's two close views, each a step of its work drawn large. */
export const COLONY_CLOSE = ["honey", "lay"] as const;
export type ColonyClose = (typeof COLONY_CLOSE)[number];

/**
 * How much larger a close view draws the comb, so that a scene going
 * from the whole comb to one and back keeps about its size.
 */
const ZOOM = 2.4;

/** What the honey close shows of the comb: the cell and the bees round it. */
const HONEY_BOX: readonly [number, number, number, number] = [
  1.7, -3.95, 5.1, -0.45,
];
const HONEY_MID: Vec = [
  (HONEY_BOX[0] + HONEY_BOX[2]) / 2,
  (HONEY_BOX[1] + HONEY_BOX[3]) / 2,
];
/** The bees that make the honey, drawn in its close view. */
const HONEY_ROLES: readonly Role[] = [
  "builder",
  "fanner",
  "receiver",
  "forager",
];

const inHoneyBox = (c: Cell): boolean =>
  c.at[0] + c.r > HONEY_BOX[0] &&
  c.at[0] - c.r < HONEY_BOX[2] &&
  c.at[1] + c.r > HONEY_BOX[1] &&
  c.at[1] - c.r < HONEY_BOX[3];

/** A cell the honey close shows whole, a label's to point at. */
const wholeInHoneyBox = (c: Cell): boolean =>
  c.at[0] - c.r > HONEY_BOX[0] &&
  c.at[0] + c.r < HONEY_BOX[2] &&
  c.at[1] - c.r > HONEY_BOX[1] &&
  c.at[1] + c.r < HONEY_BOX[3];

/** A point of the comb as a close view draws it, `mid` at its middle. */
const zoomed = (p: Vec, mid: Vec): Vec => [
  (p[0] - mid[0]) * ZOOM,
  (p[1] - mid[1]) * ZOOM,
];

/** A box of the comb as a close view draws it. */
const zoomedBox = (
  box: readonly [number, number, number, number],
  mid: Vec,
): [number, number, number, number] => {
  const [x0, y0] = zoomed([box[0], box[1]], mid);
  const [x1, y1] = zoomed([box[2], box[3]], mid);
  return [x0, y0, x1, y1];
};

/** A close view's drawing: the comb's, enlarged about `mid` and cut to `box`. */
function enlarged(
  c: Colony,
  box: readonly [number, number, number, number],
  mid: Vec,
): Colony {
  return {
    els: [
      group({ clip: zoomedBox(box, mid) }, [
        group({ at: zoomed([0, 0], mid), scale: ZOOM }, c.els),
      ]),
    ],
    anchors: Object.fromEntries(
      Object.entries(c.anchors).map(([k, p]) => [k, zoomed(p, mid)]),
    ),
  };
}

/** The box each view of the colony is drawn in. */
export function colonyBounds(
  close: ColonyClose | undefined,
): readonly [number, number, number, number] {
  return close === "honey"
    ? zoomedBox(HONEY_BOX, HONEY_MID)
    : close === "lay"
      ? LAY_BOUNDS
      : COLONY_BOUNDS;
}

/** The colony on its comb, at a moment of making honey and of laying. */
export function colonyOf(
  b: InsectBuild,
  bee: Bee,
  honey: number,
  lay: number,
  close?: ColonyClose,
): Colony {
  if (close === "lay") {
    return layClose(b, bee, lay);
  }
  const shown = close === "honey" ? inHoneyBox : () => true;
  const roles = close === "honey" ? HONEY_ROLES : ROLES;
  const builds = beeBuilds(b, honey);
  const plain = Object.fromEntries(
    CASTES.map((c) => [c, bee(builds("nurse"), c, "bee").at]),
  ) as Record<Caste, Readonly<Record<string, Vec>>>;
  const rel = (c: Caste, k: string): Vec => {
    const p = plain[c][k]!;
    const t = plain[c]["thorax"]!;
    return [p[0] - t[0], p[1] - t[1]];
  };
  const mouth = (c: Caste, turn: number) => turned(rel(c, "mouth"), turn);
  const at = placed(honey, lay, mouth, close === "honey");
  const FREE = freeCells((h, l) => {
    const all = placed(h, l, mouth, close === "honey");
    return ROLES.map((role) => {
      const w = all[role];
      const pinned = turned(rel(w.caste, w.pin), w.turn);
      const thorax: Vec = [w.to[0] - pinned[0], w.to[1] - pinned[1]];
      const p = (k: string) => plus(thorax, turned(rel(w.caste, k), w.turn));
      return [p("abdomen"), p("head"), w.caste === "drone" ? 0.6 : 0.45];
    });
  });
  const bees = ROLES.map((role) => {
    const where = at[role];
    const drawn = bee(builds(role), where.caste, "bee");
    const thorax = drawn.at["thorax"]!;
    const pinned = turned(rel(where.caste, where.pin), where.turn);
    const to: Vec = [where.to[0] - pinned[0], where.to[1] - pinned[1]];
    return {
      role,
      el: group({ key: role, at: to, rotate: where.turn }, [
        group({ at: [-thorax[0], -thorax[1]] }, drawn.els),
      ]),
      point: (k: string): Vec =>
        plus(to, turned(rel(where.caste, k), where.turn)),
    };
  });
  const of = (role: Role) => bees.find((x) => x.role === role)!;
  const mouths = {
    forager: of("forager").point("mouth"),
    receiver: of("receiver").point("mouth"),
  };
  const drop = dropAt(honey, mouths);
  const eggs = eggsLaid(lay);
  const laid: Element[] = [
    openCell(
      "workerEggCell",
      WORKER_EGG_CELL,
      eggs.fertilized > 0
        ? [eggShape("fertilizedEgg", WORKER_EGG_CELL.at, eggs.fertilized)]
        : [],
    ),
    openCell(
      "droneEggCell",
      DRONE_EGG_CELL,
      eggs.unfertilized > 0
        ? [eggShape("unfertilizedEgg", DRONE_EGG_CELL.at, eggs.unfertilized)]
        : [],
    ),
  ];
  // The queen and the bees under her drawn last, over the comb; the
  // drop over the two that pass it.
  const order: Role[] = [
    "drone",
    "nurse",
    "builder",
    "fanner",
    "receiver",
    "forager",
    "queen",
  ];
  const els: Element[] = [
    ...drawComb(shown),
    storeCell(honey),
    ...(close === undefined ? laid : []),
    ...order.filter((r) => roles.includes(r)).map((r) => of(r).el),
    // The water rises over whatever is near.
    ...vapor(honey),
    ...(drop === undefined
      ? []
      : [
          group({ key: "nectarDrop", at: drop }, [
            circle(0.12, { fill: NECTAR, stroke: "#b98a2e", width: 0.014 }),
            ellipse(0.04, 0.025, {
              at: [-0.035, 0.04],
              rotate: 25,
              fill: "#fff8df",
              stroke: null,
            }),
          ]),
        ]),
  ];
  const anchors: Record<string, Vec> = {
    honeycomb: close === undefined ? [0, (TOP + FOOT) / 2] : STORE_CELL.at,
    ...Object.fromEntries(
      STORES.flatMap(([store, key]) => {
        const cs = CELLS.filter(
          (c) =>
            c.row < ROWS &&
            c.store === store &&
            !SPECIAL.has(c) &&
            (close === undefined || wholeInHoneyBox(c)),
        );
        // The one nearest the middle of them all that no bee covers at
        // rest, so a label meets it.
        const mx = cs.reduce((s, c) => s + c.at[0], 0) / cs.length;
        const my = cs.reduce((s, c) => s + c.at[1], 0) / cs.length;
        // Up close, one at the box's middle is the one in plain view.
        const near = (c: Cell) =>
          close === undefined
            ? Math.hypot(c.at[0] - mx, c.at[1] - my)
            : Math.hypot(c.at[0] - HONEY_MID[0], c.at[1] - HONEY_MID[1]);
        const clear = cs
          .filter((c) => FREE.has(c))
          .sort((p, q) => near(p) - near(q));
        return clear.length === 0 ? [] : [[key, clear[0]!.at]];
      }),
    ),
    ...(close === undefined
      ? {
          droneCells: [...FREE].find((c) => c.row >= ROWS && !SPECIAL.has(c))!
            .at,
        }
      : {}),
    storeCell: STORE_CELL.at,
    ...Object.fromEntries(
      bees
        .filter((x) => roles.includes(x.role))
        .map((x) => [x.role, x.point("thorax")]),
    ),
    ...(drop === undefined ? {} : { nectarDrop: drop }),
    ...(eggs.fertilized > 0 && close === undefined
      ? { fertilizedEgg: WORKER_EGG_CELL.at }
      : {}),
    ...(eggs.unfertilized > 0 && close === undefined
      ? { unfertilizedEgg: DRONE_EGG_CELL.at }
      : {}),
  };
  return close === "honey"
    ? enlarged({ els, anchors }, HONEY_BOX, HONEY_MID)
    : { els, anchors };
}

/** What the colony draws only at some moments, and when. */
export function colonyAbsent(
  honey: number,
  lay: number,
): Record<string, string> {
  const h = clamp(honey);
  const eggs = eggsLaid(lay);
  return {
    ...(h > 0 && h < DROP_END
      ? {}
      : {
          nectarDrop: `the drop of nectar passes from the forager to the cell while "honey" runs from 0 to ${DROP_END}, and "honey" is ${h} here`,
        }),
    ...(eggs.fertilized > 0
      ? {}
      : {
          fertilizedEgg: `the queen lays the fertilized egg as "lay" passes ${LAID[0]}: give "lay" past it`,
        }),
    ...(eggs.unfertilized > 0
      ? {}
      : {
          unfertilizedEgg: `the queen lays the unfertilized egg as "lay" passes ${LAID[1]}: give "lay" past it`,
        }),
  };
}

/** The parts only the colony draws, each named as its anchor is. */
export const COLONY_PARTS: readonly string[] = [
  "honeycomb",
  ...STORES.map(([, key]) => key),
  "droneCells",
  "storeCell",
  ...ROLES,
  "nectarDrop",
  "fertilizedEgg",
  "unfertilizedEgg",
];

// ----- Laying, up close ----------------------------------------------------------

/**
 * The lay close: the comb cut through a row of cells, turned so they
 * open upward, a worker's cell and a drone's among them, and the queen,
 * seen from the side, laying in each. An egg stands on its end on the
 * cell's floor, glued by its small end (Tew, 2024): under a sixteenth of an
 * inch, it is drawn 1.5 mm long and 0.4 mm wide, judged.
 * A cell's depth no source gives: a worker's is drawn 11.6 mm, deep
 * enough that the queen, her feet on the rims, reaches down it to lay on
 * its floor, and a drone's as much deeper as it is wider, judged.
 */
const W_DEEP = 11.6 * MM;
const D_DEEP = W_DEEP * (DRONE_CELL / CELL);
const WALL_W = 0.4 * MM;
const EGG_LONG = 1.5 * MM;
const EGG_WIDE = 0.4 * MM;

interface CutCell {
  readonly x: number;
  readonly wide: number;
  readonly deep: number;
  readonly drone: boolean;
}

/** The row of cells, left to right: workers', then drones'. */
const CUT: readonly CutCell[] = (() => {
  const widths = [
    CELL,
    CELL,
    CELL,
    DRONE_CELL,
    DRONE_CELL,
    DRONE_CELL,
    DRONE_CELL,
  ];
  const total = widths.reduce((s, w) => s + w, 0);
  let x = -total / 2;
  return widths.map((w) => {
    const c = {
      x: x + w / 2,
      wide: w,
      deep: w === CELL ? W_DEEP : D_DEEP,
      drone: w !== CELL,
    };
    x += w;
    return c;
  });
})();
const LAY_WORKER = CUT[1]!;
const LAY_DRONE = CUT[3]!;
const CUT_FLOOR = -D_DEEP - 1.2 * MM;

export const LAY_BOUNDS: readonly [number, number, number, number] = [
  (CUT[0]!.x - CELL / 2 - 0.45) * ZOOM,
  (CUT_FLOOR - 0.25) * ZOOM,
  (CUT.at(-1)!.x + DRONE_CELL / 2 + 0.45) * ZOOM,
  2.3 * ZOOM,
];

/** A cell cut down its middle: its back wall, its floor, and its two walls. */
function cutCell(c: CutCell): Element[] {
  const x0 = c.x - c.wide / 2 + WALL_W / 2;
  const x1 = c.x + c.wide / 2 - WALL_W / 2;
  // Its floor a shallow point, as the three faces of its base meet.
  const dip = c.wide * 0.18;
  const inside: Vec[] = [
    [x0, 0],
    [x1, 0],
    [x1, -c.deep],
    [c.x, -c.deep - dip],
    [x0, -c.deep],
  ];
  return [
    polygon(inside, { fill: EMPTY, stroke: null }),
    // The back wall's light, deepening to the floor.
    polygon(
      [
        [x0, 0],
        [x1, 0],
        [x1, -c.deep * 0.45],
        [x0, -c.deep * 0.45],
      ],
      { fill: mix(EMPTY, FLOOR, 0.3), stroke: null, opacity: 0.45 },
    ),
  ];
}

/** An egg standing on its small end on a cell's floor. */
function standingEgg(key: string, c: CutCell, share: number): Element {
  const foot: Vec = [c.x, -c.deep - c.wide * 0.18 + 0.01];
  return group({ key, at: foot, ...(share === 1 ? {} : { opacity: share }) }, [
    path(
      P.smooth(
        [
          [0, 0],
          [EGG_WIDE * 0.45, EGG_LONG * 0.25],
          [EGG_WIDE * 0.55, EGG_LONG * 0.7],
          [EGG_WIDE * 0.2, EGG_LONG],
          [-EGG_WIDE * 0.35, EGG_LONG * 0.85],
          [-EGG_WIDE * 0.45, EGG_LONG * 0.4],
          [-EGG_WIDE * 0.2, EGG_LONG * 0.08],
        ],
        true,
      ),
      { fill: "#fbf7ea", stroke: "#cbbf9c", width: 0.012 },
    ),
  ]);
}

/**
 * The comb cut through, its cells' floors in wax, and the walls between
 * them, cut faces drawn in front of the queen, so that her abdomen,
 * leaning as she turns in a cell, goes behind them.
 */
function cutComb(): { readonly comb: Element[]; readonly walls: Element[] } {
  const left = CUT[0]!.x - CELL / 2;
  const right = CUT.at(-1)!.x + DRONE_CELL / 2;
  // The wax under the floors, round each cell's pointed foot, and the
  // walls between: never behind a cell's open inside.
  const under: Vec[] = [[left, 0]];
  for (const c of CUT) {
    under.push(
      [c.x - c.wide / 2, -c.deep],
      [c.x, -c.deep - c.wide * 0.18],
      [c.x + c.wide / 2, -c.deep],
    );
  }
  under.push([right, 0], [right, CUT_FLOOR], [left, CUT_FLOOR]);
  const wax = polygon(under, { fill: WAX, stroke: null });
  const edges = [...CUT.map((c) => c.x - c.wide / 2), right];
  const walls = edges.map((x, i) =>
    polygon(
      [
        [x - WALL_W / 2, 0.02],
        [x + WALL_W / 2, 0.02],
        [x + WALL_W / 2, -CUT[Math.min(i, CUT.length - 1)]!.deep],
        [x - WALL_W / 2, -CUT[Math.min(i, CUT.length - 1)]!.deep],
      ],
      { fill: WAX, stroke: WALL, width: 0.012 },
    ),
  );
  const cells = (drone: boolean, skip: CutCell) =>
    CUT.filter((c) => c.drone === drone && c !== skip).flatMap(cutCell);
  return {
    comb: [
      group({ key: "honeycomb" }, [
        wax,
        ...cells(false, LAY_WORKER),
        group({ key: "droneCells" }, cells(true, LAY_DRONE)),
      ]),
    ],
    walls,
  };
}

/**
 * Where the queen is and which way she faces, at a moment of laying.
 * Her lowest foot is always on the rims: to lay she turns head up and
 * slides her abdomen straight down a cell, her feet stepping back along
 * the rims as she turns; to come out she turns forward the same way, so
 * the abdomen is drawn up the cell, and walks on once it is level.
 */
function queenAt(
  lay: number,
  tip: (turn: number) => Vec,
  low: (turn: number) => number,
  down: number,
  stride: number,
): { readonly thorax: Vec; readonly turn: number; readonly walked: number } {
  const l = clamp(lay);
  // As far down as she turns in a cell: head up, unless her abdomen's
  // tip would reach the egg's place before she is.
  const deepest = (c: CutCell): number => {
    const want = -c.deep + EGG_LONG * 1.3;
    for (let i = 0; i <= 48; i++) {
      const turn = lerp(down, 0, i / 48);
      if (tip(turn)[1] - low(turn) >= want) return turn;
    }
    return 0;
  };
  // Turned `turn` over a cell, her abdomen's tip over its middle.
  const over = (c: CutCell, turn: number): Vec => [
    c.x - tip(turn)[0],
    -low(turn),
  ];
  const W = LAY_WORKER;
  const D = LAY_DRONE;
  const inW = deepest(W);
  const inD = deepest(D);
  const leftW = over(W, 0)[0];
  const atD = over(D, 0)[0];
  // Where she is at `t`, and the way her feet have gone along the rims.
  const at = (t: number): { thorax: Vec; turn: number } => {
    const k = (a: number, z: number) => smoothstep((t - a) / (z - a));
    if (t < 0.16) return { thorax: over(W, inW), turn: inW };
    if (t < 0.34) {
      const turn = lerp(inW, 0, k(0.16, 0.34));
      return { thorax: over(W, turn), turn };
    }
    if (t < 0.48) {
      return { thorax: [lerp(leftW, atD, k(0.34, 0.48)), -low(0)], turn: 0 };
    }
    if (t < 0.66) {
      const turn = lerp(0, inD, k(0.48, 0.62));
      return { thorax: over(D, turn), turn };
    }
    if (t < 0.84) {
      const turn = lerp(inD, 0, k(0.66, 0.84));
      return { thorax: over(D, turn), turn };
    }
    return { thorax: [atD, -low(0)], turn: 0 };
  };
  const now = at(l);
  // Her strides, counted along the way her thorax has gone, so her legs
  // step as her feet move along the rims.
  let gone = 0;
  let last = at(0).thorax;
  const steps = Math.ceil(l * 60);
  for (let i = 1; i <= steps; i++) {
    const p = at((l * i) / steps).thorax;
    gone += Math.abs(p[0] - last[0]);
    last = p;
  }
  return { thorax: now.thorax, turn: now.turn, walked: gone / stride };
}

/** The queen laying in a worker's cell and a drone's, the comb cut through. */
function layClose(b: InsectBuild, bee: Bee, lay: number): Colony {
  const still = bee({ ...b, view: "side", facing: "right" }, "queen", "bee");
  const thorax0 = still.at["thorax"]!;
  const rel = (k: string): Vec => [
    still.at[k]![0] - thorax0[0],
    still.at[k]![1] - thorax0[1],
  ];
  const tip = (turn: number) => turned(rel("abdomen"), turn);
  // Her lowest foot, turned, below her thorax.
  const feet = still.feet.map((f): Vec => [
    f[0] - thorax0[0],
    f[1] - thorax0[1],
  ]);
  const low = (turn: number) =>
    Math.min(...feet.map((f) => turned(f, turn)[1]));
  // Laying, she is turned head up so her abdomen runs straight down
  // into the cell.
  const a = rel("abdomen");
  const toDown = -90 - (libm.atan2(a[1], a[0]) * 180) / Math.PI;
  const down = ((((toDown + 180) % 360) + 360) % 360) - 180;
  // A stride carries her about half the reach of her feet, judged.
  const xs = feet.map((f) => f[0]);
  const stride = (Math.max(...xs) - Math.min(...xs)) * 0.5;
  const q = queenAt(lay, tip, low, down, stride);
  const drawn = bee(
    { ...b, view: "side", facing: "right", stride: q.walked },
    "queen",
    "bee",
  );
  const th = drawn.at["thorax"]!;
  // Her lowest foot as drawn mid-stride, set on the rims.
  const thorax: Vec = [
    q.thorax[0],
    -Math.min(
      ...drawn.feet.map((f) => turned([f[0] - th[0], f[1] - th[1]], q.turn)[1]),
    ),
  ];
  const queen = group({ key: "queen", at: thorax, rotate: q.turn }, [
    group({ at: [-th[0], -th[1]] }, drawn.els),
  ]);
  const eggs = eggsLaid(lay);
  const cell = (key: string, c: CutCell, egg: Element[]): Element =>
    group({ key }, [...cutCell(c), ...egg]);
  const cut = cutComb();
  const els: Element[] = [
    ...cut.comb,
    cell(
      "workerEggCell",
      LAY_WORKER,
      eggs.fertilized > 0
        ? [standingEgg("fertilizedEgg", LAY_WORKER, eggs.fertilized)]
        : [],
    ),
    cell(
      "droneEggCell",
      LAY_DRONE,
      eggs.unfertilized > 0
        ? [standingEgg("unfertilizedEgg", LAY_DRONE, eggs.unfertilized)]
        : [],
    ),
    queen,
    ...cut.walls,
  ];
  const eggAt = (c: CutCell): Vec => [
    c.x,
    -c.deep - c.wide * 0.18 + EGG_LONG * 0.5,
  ];
  const anchors: Record<string, Vec> = {
    honeycomb: [CUT[0]!.x, CUT_FLOOR * 0.55],
    droneCells: [CUT[4]!.x, -D_DEEP * 0.5],
    queen: thorax,
    ...(eggs.fertilized > 0 ? { fertilizedEgg: eggAt(LAY_WORKER) } : {}),
    ...(eggs.unfertilized > 0 ? { unfertilizedEgg: eggAt(LAY_DRONE) } : {}),
  };
  return {
    els: [group({ scale: ZOOM }, els)],
    anchors: Object.fromEntries(
      Object.entries(anchors).map(([k, p]) => [k, zoomed(p, [0, 0])]),
    ),
  };
}
