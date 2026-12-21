/**
 * InsulinUptake: how insulin lets sugar into a muscle or fat cell
 * (notebooks/assets.md, "how insulin lets sugar in"). It is cut through
 * the cell's membrane to Membrane's scale, with Membrane's carrier,
 * glucose and colors.
 *
 * `uptake` counts it: insulin on its receptor, the carriers brought to
 * the membrane from inside, glucose in through them, the insulin gone
 * and the carriers taken back. With type 1 diabetes no insulin comes,
 * and with type 2 the cell answers what comes weakly.
 */

import { lined, part } from "./cell-draw.ts";
import {
  darker,
  dots,
  facets,
  put,
  putAll,
  ribbon,
  rings,
  roundOutline,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { SIZE, carrierHalves, hexagon } from "./membrane-draw.ts";
import { PALETTE } from "./membrane.ts";
import { NM, THICK } from "./membrane-types.ts";
import { along, eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const DIABETES = ["none", "type1", "type2"] as const;

/** The places `uptake` rests at. */
export const UPTAKE_STEPS = [
  "no insulin: the carriers inside the cell, the glucose outside",
  "insulin on its receptor, and word of it sent inside",
  "the carriers in the membrane",
  "glucose coming in through them, and stored",
  "the insulin gone, the carriers still there",
  "the carriers taken back into the cell",
] as const;
const LAST = UPTAKE_STEPS.length - 1;

export interface UptakeBuild {
  readonly uptake: number;
  readonly diabetes: (typeof DIABETES)[number];
  readonly outline?: string | undefined;
}

const HUES = {
  alpha: "#4f6fb0",
  beta: "#8098cc",
  insulin: "#b83a8a",
  signal: "#8a5a2b",
} as const;

// ----- Where things are, in nanometers ----------------------------------------------

const LEFT = -68;
const RIGHT = 68;
const TOP = 21;
const BOTTOM = -67;
/** The receptor, and the two vesicles' middles along the membrane. */
const RECEPTOR = -51;
const VESICLES = [-13, 41] as const;
/** A vesicle, 50 across. */
const R = 25 - THICK;
/** A carrier's far wall, behind its two halves, as Membrane draws it. */
const WALL: Vec[] = [
  [-2, -2.65],
  [2, -2.65],
  [2.2, 0],
  [2, 2.65],
  [-2, 2.65],
  [-2.2, 0],
];
const HOME = -38;
/** The stretch of membrane a vesicle leaves, where its three carriers stand. */
const STRETCH = 44;
const CARRIERS = 3;
const STORE: Vec = [-50, -47];
/**
 * A glucose drawn 2.5 times its size, to be seen beside a vesicle; the
 * membrane, receptor and carriers are to scale.
 */
const GLUCOSE = 2.5 * SIZE.glucose;

/** A loop turned the way asked, so that one inside another is a hole in it. */
const turned = (pts: readonly Vec[], ccw: boolean): Vec[] => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [p, q] = [pts[i]!, pts[(i + 1) % pts.length]!];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a > 0 === ccw ? [...pts] : pts.toReversed();
};
const to = (pts: readonly Vec[]): Vec[] =>
  pts.map(([x, y]) => [x * NM, y * NM]);
const dot = ([x, y]: Vec, r: number): [number, number, number] => [
  x * NM,
  y * NM,
  r * NM,
];
const unit = ([x, y]: Vec): Vec => [x * NM, y * NM];

// ----- What happens, and when ---------------------------------------------------------

/** The insulin on the receptor, 0 to 1. */
export const boundAt = (b: UptakeBuild): number =>
  b.diabetes === "type1"
    ? 0
    : eased(b.uptake, 0.1, 0.65) * (1 - eased(b.uptake, 3.2, 3.8));
/** The receptor turned on. */
const onAt = (b: UptakeBuild): number =>
  b.diabetes === "type1"
    ? 0
    : eased(b.uptake, 0.6, 0.9) * (1 - eased(b.uptake, 3.3, 3.7));

interface Vesicle {
  readonly x: number;
  /** The middle of it while it is whole. */
  readonly y: number;
  /** How far it has opened into the membrane, 1 flat in it. */
  readonly open: number;
}
/** The two vesicles. A cell that answers weakly sends one of them. */
export function vesicles(b: UptakeBuild): Vesicle[] {
  return VESICLES.map((x, i): Vesicle => {
    const goes = b.diabetes === "none" || (b.diabetes === "type2" && i === 0);
    if (!goes) {
      return { x, y: HOME, open: 0 };
    }
    const t = b.uptake;
    const late = 0.12 * i;
    const up =
      eased(t, 1.12 + late, 1.5 + late) *
      (1 - eased(t, 4.52 + late, 4.88 + late));
    const open =
      eased(t, 1.5 + late, 1.86 + late) *
      (1 - eased(t, 4.1 + late, 4.52 + late));
    return { x, y: lerp(HOME, -R, up), open };
  });
}

/** Round a vesicle from one lip to the other, `u` from 0 to 1, and the way its carriers face. */
function round(
  v: Vesicle,
  u: number,
): { readonly at: Vec; readonly turn: number } {
  const shut = 1 - v.open;
  const turn = Math.max(2 * Math.PI * shut, 1e-3);
  const r = (STRETCH + (2 * Math.PI * R - STRETCH) * shut * shut * shut) / turn;
  const a = turn * (u - 0.5);
  const lip = v.open === 0 ? v.y + R : 0;
  return {
    at: [v.x + r * libm.sin(a), lip - r * (libm.cos(a) - libm.cos(turn / 2))],
    turn: a,
  };
}
const bend = (v: Vesicle, n = 40): Vec[] =>
  Array.from({ length: n + 1 }, (_, i) => round(v, i / n).at);

/** When each carrier takes a glucose in, from its first reaching the mouth. */
const TRIPS = 2;
const LONG = 0.8;
const tripAt = (k: number, n: number): number => 2.04 + 0.05 * k + 0.86 * n;
/** Which way a carrier is open, 1 out and -1 in. */
export function carrierOpen(b: UptakeBuild, k: number): number {
  for (let n = 0; n < TRIPS; n++) {
    const u = (b.uptake - tripAt(k, n)) / LONG;
    if (u > 0 && u < 1) {
      return 1 - 2 * eased(u, 0.36, 0.56) + 2 * eased(u, 0.8, 0.98);
    }
  }
  return 1;
}
/** Whether a carrier ever comes to the membrane. */
const comes = (b: UptakeBuild, k: number): boolean =>
  b.diabetes === "none" || (b.diabetes === "type2" && k < CARRIERS);

/** Places in the water outside, nearest each carrier's mouth first. */
const WAITING: readonly Vec[] = (() => {
  const all: Vec[] = [];
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 13; i++) {
      const n = 13 * j + i;
      all.push([
        -34 + 8.05 * i + 3.4 * (hashed(n, 2) - 0.5),
        7.2 + 4.9 * j + 1.8 * (hashed(n, 3) - 0.5),
      ]);
    }
  }
  return all.toSorted((p, q) => hashed(p[0], 5) - hashed(q[0], 5));
})();
const CROSSING = 2 * CARRIERS * TRIPS;
/** Glucose outside besides what can cross: more of it where less gets in. */
const MORE = { none: 6, type1: 16, type2: 12 } as const;

/** Where a stored glucose is in its granule. */
const stored = (n: number): Vec => {
  const a = 2.4 * n;
  const r = 2.45 * Math.sqrt(n + 0.4);
  return [STORE[0] + r * libm.cos(a), STORE[1] + r * libm.sin(a)];
};
const ALREADY = 9;

/** Every glucose that is loose: waiting, on its way, or come to the store. */
export function glucoses(
  b: UptakeBuild,
): { readonly at: Vec; readonly turn: number; readonly inside: boolean }[] {
  const vs = vesicles(b);
  const moving = Array.from({ length: CROSSING }, (_, i) => {
    const k = i % (2 * CARRIERS);
    const n = Math.floor(i / (2 * CARRIERS));
    const u = comes(b, k) ? (b.uptake - tripAt(k, n)) / LONG : 0;
    const from = WAITING[i]!;
    const turn = 6 * hashed(i, 7);
    if (u <= 0) {
      return { at: from, turn, inside: false };
    }
    const v = vs[Math.floor(k / CARRIERS)]!;
    const x =
      v.x + ((k % CARRIERS) + 1) * (STRETCH / (CARRIERS + 1)) - STRETCH / 2;
    const end = stored(ALREADY + i);
    if (u >= 1) {
      return { at: end, turn, inside: true };
    }
    const legs: [number, Vec][] = [
      [0, from],
      [0.2, [x, THICK + 1.6]],
      [0.32, [x, 0]],
      [0.58, [x, 0]],
      [0.7, [x, -THICK - 2]],
      [1, end],
    ];
    const j = legs.findIndex(([at]) => at > u);
    const [a, p] = legs[j - 1]!;
    const [z, q] = legs[j]!;
    const s = (u - a) / (z - a);
    return {
      at: [lerp(p[0], q[0], s), lerp(p[1], q[1], s)] as Vec,
      turn: turn + 3 * u,
      inside: u > 0.5,
    };
  });
  const rest = WAITING.slice(CROSSING, CROSSING + MORE[b.diabetes]).map(
    (at, i) => ({
      at,
      turn: 6 * hashed(i, 8),
      inside: false,
    }),
  );
  return [...moving, ...rest];
}

/** The largest of some dots, where a label points. */
const biggest = (all: readonly (readonly [number, number, number])[]): Vec => {
  const [x, y] = all.reduce((a, d) => (d[2] > a[2] ? d : a));
  return [x, y];
};

// ----- Drawn ------------------------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** Insulin's two chains, seen as one small bean with a fold. */
const INSULIN = roundOutline(1.75, 1.35, 0.12, 20);
/** The fold between its two chains, drawn as a line across it. */
const FOLD: readonly Vec[] = [
  [-0.9, 0.2],
  [0, -0.35],
  [0.9, 0.2],
];

function drawing(b: UptakeBuild): Drawing {
  const vs = vesicles(b);
  const on = onAt(b);
  const open = vs.filter((v) => v.open > 0);
  const whole = vs.filter((v) => v.open === 0);
  // The cell's own membrane, left to right, down round each open vesicle.
  const runs: Vec[][] = [];
  let edge: Vec[] = [[LEFT, 0]];
  for (const v of open) {
    const line = bend(v);
    edge.push(line[0]!);
    runs.push(edge, line);
    edge = [line.at(-1)!];
  }
  edge.push([RIGHT, 0]);
  runs.push(edge);
  const surface = runs.flat();
  const loops = whole.map((v) => bend(v).slice(0, -1));
  const corner = 5;
  const inside: Vec[] = [
    ...surface,
    [RIGHT, BOTTOM + corner],
    [RIGHT - corner * 0.3, BOTTOM + corner * 0.3],
    [RIGHT - corner, BOTTOM],
    [LEFT + corner, BOTTOM],
    [LEFT + corner * 0.3, BOTTOM + corner * 0.3],
    [LEFT, BOTTOM + corner],
  ];
  const outside: Vec[] = [
    ...surface,
    [RIGHT, TOP - corner],
    [RIGHT - corner * 0.3, TOP - corner * 0.3],
    [RIGHT - corner, TOP],
    [LEFT + corner, TOP],
    [LEFT + corner * 0.3, TOP - corner * 0.3],
    [LEFT, TOP - corner],
  ];
  const band = (width: number, color: string): Element =>
    strokes([to(surface)], color, width * NM, { cap: "butt" });
  const ring = (width: number, color: string): Element =>
    rings(loops.map(to), color, width * NM);

  // ----- The receptor: legs apart, and together once it holds insulin.
  const side = (s: 1 | -1) => {
    const at = (x: number, y: number): Vec => [RECEPTOR + s * x, y];
    const p = (a: Vec, z: Vec): Vec =>
      at(lerp(a[0], z[0], on), lerp(a[1], z[1], on));
    const arm = [
      p([1.6, 15.6], [7.2, 13.4]),
      p([2.6, 14], [4.6, 13.2]),
      p([3.9, 11], [2.1, 11]),
      p([5, 7.6], [1.75, 7.4]),
      p([5.6, 4.6], [1.7, 4.6]),
    ];
    const leg = [
      p([5.6, 5.4], [1.7, 5.4]),
      p([5.6, 2.5], [1.7, 2.5]),
      p([5.6, -2.5], [1.7, -2.5]),
      p([5.6, -4.6], [1.9, -4.6]),
    ];
    const kinase = p([5.8, -7.6], [2.7, -7.4]);
    return {
      alpha: [ribbon(arm, (u) => lerp(2.1, 1.35, u))],
      beta: [
        ribbon(leg, () => 0.8),
        putAll(roundOutline(2.4, 3.1, 0.2, 24), kinase, 0),
      ],
      marks: [0, 1].map((i): Vec => [
        kinase[0] + s * (2.5 - 0.5 * i),
        kinase[1] - 1.4 + 2.5 * i,
      ]),
      holds: p([4.2, 17], [4.4, 16.4]),
    };
  };
  const halves = [side(1), side(-1)];
  const bound = boundAt(b);
  const leaving = b.uptake > 2;
  // It comes and goes in the blood, too small to be seen far off.
  const grow = Math.min(1, bound / 0.25);
  const insulin: Vec[] =
    b.diabetes === "type1" || bound < 0.02
      ? []
      : halves.map((h, i): Vec => {
          const far: Vec = leaving
            ? [RECEPTOR + (i === 0 ? 14 : -13), 18.4]
            : [RECEPTOR + (i === 0 ? 13 : -12), 18.2 - 2 * i];
          return along([far, h.holds], bound);
        });

  // ----- Word of it, protein to protein, to each vesicle that answers.
  const told = open.length + (b.uptake > 0.8 && b.uptake < 2 && on > 0 ? 1 : 0);
  const signals: [number, number, number][] = [];
  if (told > 0 && b.uptake > 0.85 && b.uptake < 2) {
    for (const [i, v] of vs.entries()) {
      if (b.diabetes === "type2" && i > 0) {
        continue;
      }
      const path: Vec[] = [
        [RECEPTOR + 7, -9],
        [RECEPTOR + 15, -10.5],
        [v.x - 15, -8.5 - 1.5 * i],
        [v.x - 10, -10],
      ];
      for (let k = 0; k < 4; k++) {
        const come =
          eased(b.uptake, 0.85 + 0.05 * k, 1 + 0.05 * k) *
          (1 - eased(b.uptake, 1.3 + 0.1 * k, 1.5 + 0.1 * k));
        if (come > 0.02) {
          signals.push(dot(along(path, (k + 0.5) / 4), 1.7 * come));
        }
      }
    }
  }

  // ----- The carriers, each wherever its vesicle has it.
  const carriers = vs.flatMap((v, i) =>
    Array.from({ length: CARRIERS }, (_, j) => {
      const k = i * CARRIERS + j;
      const { at, turn } = round(v, (j + 1) / (CARRIERS + 1));
      return {
        at,
        wall: to(putAll(WALL, at, turn)),
        loops: carrierHalves(carrierOpen(b, k)).map((l) =>
          to(putAll(l, at, turn)),
        ),
      };
    }),
  );
  const sugar = glucoses(b);
  const loose = sugar.filter(
    (g) => !g.inside || Math.hypot(g.at[0] - STORE[0], g.at[1] - STORE[1]) > 15,
  );
  const kept = [
    ...Array.from({ length: ALREADY }, (_, n) => ({
      at: stored(n),
      turn: 0.6 * n,
    })),
    ...sugar.filter((g) => !loose.includes(g)),
  ];
  const hexes = (
    all: readonly { readonly at: Vec; readonly turn: number }[],
  ): Vec[][] => all.map((g) => to(hexagon(g.at, GLUCOSE, g.turn)));
  const marks =
    on > 0.02
      ? halves.flatMap((h) => h.marks.slice(0, b.diabetes === "type2" ? 1 : 2))
      : [];
  const front = open[0] ?? vs[0]!;
  return {
    els: [
      ...part("extracellularFluid", [
        // Inside a vesicle is the water from outside the cell.
        facets(
          [to(turned(outside, true)), ...loops.map((l) => to(turned(l, true)))],
          PALETTE.extracellularFluid,
          {
            key: "outside",
            opacity: 0.22,
          },
        ),
      ]),
      ...part("cytoplasm", [
        facets(
          [to(turned(inside, true)), ...loops.map((l) => to(turned(l, false)))],
          PALETTE.cytoplasm,
          {
            key: "inside",
          },
        ),
      ]),
      ...part("membrane", [
        band(2 * THICK, PALETTE.heads),
        band(2 * THICK - 1.7, PALETTE.tails),
      ]),
      ...(loops.length === 0
        ? []
        : part("vesicles", [
            ring(2 * THICK, PALETTE.heads),
            ring(2 * THICK - 1.7, PALETTE.tails),
          ])),
      ...part("receptor", [
        soft(
          halves.flatMap((h) => h.beta.map(to)),
          HUES.beta,
          { key: "beta" },
        ),
        soft(
          halves.flatMap((h) => h.alpha.map(to)),
          HUES.alpha,
          { key: "alpha" },
        ),
      ]),
      ...(marks.length === 0
        ? []
        : part("phosphates", [
            dots(
              marks.map((p) => dot(p, 0.85 * on)),
              PALETTE.phosphate,
            ),
          ])),
      ...(signals.length === 0
        ? []
        : part("signal", [dots(signals, HUES.signal)])),
      ...part("carrier", [
        soft(
          carriers.map((c) => c.wall),
          mix(PALETTE.carrier, "#1c1626", 0.42),
          { key: "passage" },
        ),
        soft(
          carriers.flatMap((c) => c.loops),
          PALETTE.carrier,
        ),
      ]),
      ...part("glycogen", [facets(hexes(kept), darker(PALETTE.glucose, 0.12))]),
      ...part("glucose", [facets(hexes(loose), PALETTE.glucose)]),
      ...(insulin.length === 0
        ? []
        : part("insulin", [
            soft(
              insulin.map((p, i) =>
                to(putAll(INSULIN, p, i === 0 ? 0.5 : -0.5, grow)),
              ),
              HUES.insulin,
            ),
            strokes(
              insulin.map((p, i) =>
                to(FOLD.map((q) => put(q, p, i === 0 ? 0.5 : -0.5, grow))),
              ),
              mix(HUES.insulin, "#ffffff", 0.55),
              0.35 * NM,
            ),
          ])),
    ],
    anchors: {
      extracellularFluid: unit([2, 14]),
      cytoplasm: unit([14, -60]),
      receptor: unit([RECEPTOR, 9]),
      membrane: unit([-30, 0]),
      carrier: unit(carriers[1]!.at),
      vesicles: unit([front.x, front.open > 0 ? 0 : front.y]),
      glycogen: unit(STORE),
      glucose: unit(
        (loose.find((g) => Math.abs(g.at[0] - 14) < 8) ?? loose[0]!).at,
      ),
      ...(insulin.length === 0 ? {} : { insulin: unit(insulin[0]!) }),
      ...(signals.length === 0 ? {} : { signal: biggest(signals) }),
    },
  };
}

// ----- The component ------------------------------------------------------------------------

const props = z.object({
  /** An uptake by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 insulin bound, 2 the carriers up, 3 glucose in, 4 insulin gone, 5 the carriers back. */
  uptake: z.number().default(0),
  /** "type1": no insulin comes. "type2": the cell answers it weakly. */
  diabetes: z.enum(DIABETES).default("none"),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): UptakeBuild {
  if (p.uptake < 0 || p.uptake > LAST) {
    throw new RenderError(
      `"uptake" counts the steps from no insulin to the carriers taken back, from 0 to ${LAST}, not ${p.uptake}`,
      "uptake",
    );
  }
  return {
    uptake: p.uptake,
    diabetes: p.diabetes,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const uptakeBuild = (given: Record<string, unknown>): UptakeBuild =>
  buildOf(props.parse(given));
export const drawUptake = (b: UptakeBuild): Element[] => drawing(b).els;
export const uptakeAnchors = (b: UptakeBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function absentOf(b: UptakeBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const none = `with "diabetes": "type1" no insulin comes`;
  const why: Readonly<Record<string, string>> = {
    insulin:
      b.diabetes === "type1"
        ? none
        : `the insulin has gone at this count: it is on its receptor from "uptake" 1 to 3`,
    phosphates:
      b.diabetes === "type1"
        ? `${none}, so the receptor stays off`
        : `the receptor is off at this count: it is on from "uptake" 1 to 3`,
    signal:
      b.diabetes === "type1"
        ? `${none}, so nothing is sent inside`
        : `nothing is being sent at this count: it is at "uptake" 1`,
    vesicles: `they have opened into the membrane at this count: they are inside the cell at "uptake" 0, 1 and 5`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const InsulinUptake = component({
  describe:
    "How insulin lets sugar into a cell. Insulin on its receptor, glucose carriers brought to the membrane from inside, glucose in through them, and the carriers taken back; or with type 1 or type 2 diabetes.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "uptake", trueColor: true, scaleWidth: true },
        lined(
          drawUptake(b),
          b.outline,
          ["cytoplasm", "receptor", "carrier"],
          ["outside"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => uptakeAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () =>
    [(LEFT - 0.5) * NM, BOTTOM * NM, (RIGHT + 0.5) * NM, TOP * NM] as const,
});
