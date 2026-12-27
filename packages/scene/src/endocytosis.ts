/**
 * How receptor-mediated endocytosis works (notebooks/assets.md,
 * "Receptor-mediated endocytosis"): one round trip of a receptor and what
 * it carries, LDL or iron on transferrin; two ideas of how the coat comes
 * to be curved; the cell's other ways of taking things in; and what
 * happens to LDL with fewer receptors that work.
 *
 * The membranes are one field (membrane-field.ts), so a pit, a vesicle
 * and an endosome are the same membrane, and its outer face stays on the
 * side that was outside. What is counted beside the drawing is counted
 * from where each thing is in it (`ledger`).
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, closedAll, dots, facets, hoops, spoke } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import type { Arm, Blob, Edges, Membranes } from "./membrane-field.ts";
import { edges, meets, onto, outward } from "./membrane-field.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const ENDO_VIEWS = ["trip", "coat", "ways", "receptors"] as const;
export type EndoView = (typeof ENDO_VIEWS)[number];
export const CARGOES = ["ldl", "iron"] as const;
export type Cargo = (typeof CARGOES)[number];

export interface EndoBuild {
  readonly shows: EndoView;
  readonly cargo: Cargo;
  readonly step: number;
  readonly outline?: string | undefined;
}
export const LAST: Readonly<Record<EndoView, number>> = {
  trip: 10,
  coat: 3,
  ways: 2,
  receptors: 3,
};

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  outside: "#dcebf4",
  cytosol: "#f8ecd9",
  /** The side of a membrane that faced outside, and the side that faces the cell's fluid. */
  outer: "#2f82b8",
  inner: "#b5743c",
  acid: "#f4c4cf",
  lysosome: "#e29db1",
  receptor: "#6a45b0",
  // As in the drawing of atherosclerosis.
  ldl: "#e2a21b",
  ldlShell: "#9a6a08",
  cholesterol: "#6b4300",
  transferrin: "#3f9c9a",
  iron: "#a8371c",
  coat: "#2f8a4f",
  dynamin: "#23376b",
  other: "#93a0ad",
  bond: "#8b8b8b",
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
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);

// ----- What is drawn on a membrane --------------------------------------------------------------------------------

const FACE = 0.036;
/** The cell's fluid, its compartments and both faces of its membranes. */
interface Skin {
  readonly at: Edges;
  readonly els: Element[];
}
/** What a closed loop is, and its color. */
type NameLoop = (loop: readonly Vec[]) => { key: string; fill: string };
const holds = (loop: readonly Vec[], [x, y]: Vec): boolean => {
  let odd = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [ax, ay] = loop[i]!;
    const [bx, by] = loop[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      odd = !odd;
    }
  }
  return odd;
};
const open = (l: readonly Vec[]): P.Path => P.polyline(l);
function skin(m: Membranes, name: NameLoop): Skin {
  const [at, inner, outer] = edges(m, [0, FACE, -FACE]) as [
    Edges,
    Edges,
    Edges,
  ];
  const face = (key: string, e: Edges, stroke: string): Element =>
    path([...open(e.surface), ...closedAll(e.loops)], {
      key,
      fill: null,
      stroke,
      width: 0.055,
      cap: "butt",
      join: "round",
    });
  return {
    at,
    els: [
      facets([box(m.x0, m.y0, m.x1, m.y1)], HUE.cytosol, {
        key: "cytosol",
        ...BEHIND,
      }),
      facets([[[m.x0, m.y1], ...at.surface, [m.x1, m.y1]]], HUE.outside, {
        key: "outside",
        ...BEHIND,
      }),
      ...at.loops.map((l) => {
        const { key, fill } = name(l);
        return facets([l], fill, { key, ...BEHIND });
      }),
      group({ key: "membrane" }, [
        face("innerFace", inner, HUE.inner),
        face("outerFace", outer, HUE.outer),
      ]),
    ],
  };
}

/** A point off a membrane: so far along it, and so far to the side that was outside. */
const off = (p: Vec, [nx, ny]: Vec, along: number, out: number): Vec => [
  p[0] + ny * along + nx * out,
  p[1] - nx * along + ny * out,
];
/** How far from the membrane the middle of what a receptor holds is. */
export const HELD = 0.36;
export const LDL_R = 0.13;
/** One receptor: its tail in the cell's fluid, and a cup on the other side, which folds over in acid. */
const receptor = (p: Vec, n: Vec, fold: number, k = 1): Vec[][] => {
  const q = (a: number, o: number): Vec => off(p, n, a * k, o * k);
  const bend = (a: Vec, b: Vec): Vec =>
    q(lerp(a[0], b[0], fold), lerp(a[1], b[1], fold));
  return [
    [q(0, -0.17), q(0, 0.2)],
    [
      bend([-0.13, 0.32], [0, 0.2]),
      bend([-0.09, 0.225], [0.05, 0.27]),
      bend([0, 0.19], [0.12, 0.25]),
      bend([0.09, 0.225], [0.15, 0.17]),
      bend([0.13, 0.32], [0.12, 0.08]),
    ],
  ];
};
const receptors = (all: readonly Vec[][], k = 1): Element =>
  group({ key: "receptors" }, [
    lines(all, 0.055 * k, { key: "stalks", stroke: HUE.receptor }),
  ]);

/** The cholesterol in one LDL, a few for about 1,600. */
export const CORE = 4;
const coreOf = ([x, y]: Vec, k = 1): Vec[] =>
  Array.from({ length: CORE }, (_, i) =>
    spoke([x, y], 0.06 * k, 0.6 + (i * TAU) / CORE),
  );
const particles = (at: readonly Vec[], k = 1): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, LDL_R * k] as const),
          HUE.ldl,
          { key: "particles", ...BEHIND },
        ),
        hoops(
          at.map(([x, y]) => [x, y, LDL_R * k] as const),
          HUE.ldlShell,
          0.025 * k,
          { key: "shell" },
        ),
      ];

/** One three-legged piece of the coat: loose, or `a` of the way to its place among the others. */
const triskelion = (
  loose: { readonly at: Vec; readonly turn: number },
  placed: { readonly hub: Vec; readonly n: Vec; readonly ends: readonly Vec[] },
  a: number,
  k = 1,
): Vec[][] => {
  const mix = (p: Vec, q: Vec): Vec => [
    lerp(p[0], q[0], a),
    lerp(p[1], q[1], a),
  ];
  const hub = mix(loose.at, placed.hub);
  return [0, 1, 2].map((leg) => {
    const turn = loose.turn + (leg * TAU) / 3;
    const knee = spoke(loose.at, 0.15 * k, turn);
    const toe = spoke(knee, 0.12 * k, turn + 0.95);
    const end =
      leg < 2
        ? placed.ends[leg]!
        : off(placed.hub, placed.n, 0.05 * k, -0.12 * k);
    const half: Vec =
      leg < 2
        ? [(placed.hub[0] + end[0]) / 2, (placed.hub[1] + end[1]) / 2]
        : off(placed.hub, placed.n, 0, -0.07 * k);
    return [hub, mix(knee, half), mix(toe, end)];
  });
};
const coatOf = (all: readonly Vec[][], k = 1): Element[] =>
  part("coat", [
    lines(all, 0.05 * k, { key: "pieces", stroke: HUE.coat }),
    dots(
      all
        .filter((_, i) => i % 3 === 0)
        .map((l) => [...l[0]!, 0.045 * k] as const),
      HUE.coat,
      { key: "hubs", ...BEHIND },
    ),
  ]);
const COAT_OFF = 0.13;

// ----- A pit: a patch of one length, from flat to closed ----------------------------------------------------------

/** A patch of membrane `long`, bent through `turn` each way: 0 flat, pi closed. */
interface Patch {
  readonly x: number;
  readonly long: number;
  readonly turn: number;
  /** How far its top is below the surface, once it is closed. */
  readonly sunk: number;
}
/** As near flat as a circle comes: it sags less than a hair. */
const FLAT = 0.0004;
function patchBlob(p: Patch, surface: number, key: string, k = 0.3): Blob {
  const r = p.long / 2 / p.turn;
  return {
    key,
    x: p.x,
    y: surface + r * libm.cos(p.turn) - p.sunk,
    r,
    k: k * eased(p.turn, 0.2, 1.2),
  };
}
/** The point of a circle so far along it from its bottom. */
const alongBlob = (b: Blob, s: number, out = 0): Vec => {
  const a = s / b.r;
  return [b.x + (b.r + out) * libm.sin(a), b.y - (b.r + out) * libm.cos(a)];
};

// ----- The round trip ---------------------------------------------------------------------------------------------

export const RECEPTORS = 6;
/** How many of them the pit takes, about two thirds, as was counted for LDL held at the surface. */
export const TAKEN = 4;
export const CARGO = 5;
/** Of what the taken receptors hold. */
export const FULL = 3;
export const PIECES = 9;
export const OTHERS = 14;
const BOX = { x0: -7.45, x1: 4.75, y0: -2.75, y1: 3 } as const;
const SURFACE = 1.25;
const V = 0.66;
const PIT = { x: -4.6, long: TAU * V } as const;
const RETURN = 0.58;
const HOME = { x: 2.2, long: TAU * RETURN } as const;
const E0: Vec = [-0.9, -0.95];
const Y0: Vec = [3.4, -1.2];
const STARTS = [-5.7, -3.6, -1.3, 1.7, -7.12, 4.35] as const;
/** Where each taken receptor is along the patch, from its middle. */
const SEAT = [-0.75, -0.25, 0.25, 0.75] as const;
const DEG = TAU / 360;

const between = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
/** Through places at set steps, slowing at each. */
const through = (
  t: number,
  stops: readonly (readonly [number, Vec])[],
): Vec => {
  if (t <= stops[0]![0]) {
    return stops[0]![1];
  }
  for (let i = 1; i < stops.length; i++) {
    const [b, q] = stops[i]!;
    if (t <= b) {
      const [a, p] = stops[i - 1]!;
      return between(p, q, eased(t, a, b));
    }
  }
  return stops.at(-1)![1];
};

const LDL_AT: readonly Vec[] = [
  [-6.4, 2.45],
  [-3.1, 2.25],
  [-0.4, 2.55],
  [1.35, 2.5],
  [3.7, 2.35],
];
/** Where transferrin drifts once it is empty and outside. */
const AWAY: readonly Vec[] = [
  [0.95, 2.1],
  [2.5, 1.95],
  [4.4, 1.98],
];
const OTHER_AT: readonly (readonly [number, number, number])[] = [
  [-4.6, 2.05, 0.06],
  [-7.1, 1.98, 0.08],
  [-5.6, 2.1, 0.07],
  [-5.35, 2.7, 0.08],
  [-4.15, 2.6, 0.07],
  [-2.35, 2.65, 0.08],
  [-1.95, 1.95, 0.06],
  [-0.75, 1.85, 0.08],
  [0.35, 2.1, 0.07],
  [0.15, 1.7, 0.06],
  [2.2, 2.25, 0.08],
  [2.75, 2.62, 0.06],
  [2.95, 2.0, 0.07],
  [4.45, 2.5, 0.08],
];
const LOOSE: readonly { readonly at: Vec; readonly turn: number }[] =
  Array.from({ length: PIECES }, (_, i) => ({
    at: [
      -7 + (i % 5) * 1.12 + (i >= 5 ? 0.55 : 0),
      i < 5 ? -1.72 : -2.32,
    ] as Vec,
    turn: 0.4 + i * 0.7,
  }));
/** Cholesterol let into the cell's fluid, by the lysosome it came from. */
const FREED: readonly Vec[] = Array.from({ length: FULL * CORE }, (_, i) => [
  -0.55 + (i % 4) * 0.72 + (i % 8 >= 4 ? 0.3 : 0) + 0.16 * libm.sin(i * 2.3),
  -0.55 - Math.floor(i / 4) * 0.62 + 0.14 * libm.sin(i * 4.1 + 1),
]);

/** Everything in the trip at a step, before any of it is drawn. */
export interface Trip {
  readonly m: Membranes;
  readonly seats: readonly {
    readonly at: Vec;
    readonly n: Vec;
    readonly fold: number;
  }[];
  /** Each particle's middle, and which way its receptor holds it. */
  readonly cargo: readonly { readonly at: Vec; readonly n: Vec }[];
  /** How far the taken LDL is broken up. */
  readonly broken: number;
  /** Cholesterol, or iron, wherever it is. */
  readonly small: readonly Vec[];
  readonly others: readonly (readonly [number, number, number])[];
  readonly coat: readonly {
    readonly on: number;
    readonly legs: readonly Vec[][];
  }[];
  readonly dynamin: readonly Vec[];
  readonly acid: number;
  readonly endosome: Vec;
}

export function trip(t: number, cargo: Cargo): Trip {
  const ldl = cargo === "ldl";
  // The membranes.
  const patch: Patch = {
    x: PIT.x,
    long: PIT.long,
    turn:
      t < 3
        ? lerp(FLAT, 2.45, eased(t, 2, 3))
        : lerp(2.45, TAU / 2, eased(t, 3, 3.5)),
    sunk: 0.5 * eased(t, 3.5, 4),
  };
  const pit = patchBlob(patch, SURFACE, "vesicle");
  const v: Blob = {
    ...pit,
    ...(() => {
      const [x, y] = through(t, [
        [4, [pit.x, pit.y]],
        [5, [-3.65, -0.4]],
        [6, E0],
      ]);
      return { x, y };
    })(),
    k: t > 4 ? 0.2 : pit.k,
  };
  const moved = ldl ? eased(t, 8, 9) : 0;
  const e: Blob = {
    key: "endosome",
    x: lerp(E0[0], Y0[0], moved),
    y: lerp(E0[1], Y0[1], moved),
    r: 0.92 + 0.16 * eased(t, 5.4, 6) - 0.12 * eased(t, 7.2, 7.6),
    k: 0.2,
  };
  const y: Blob = {
    key: "lysosome",
    x: Y0[0],
    y: Y0[1],
    r: 0.88 + (ldl ? 0.17 * eased(t, 8.5, 9) : 0),
    k: 0.2,
  };
  const landing = patchBlob(
    {
      x: HOME.x,
      long: HOME.long,
      turn: lerp(TAU / 2, FLAT, eased(t, 7.72, 8)),
      sunk: lerp(0.5, 0, eased(t, 7.62, 7.76)),
    },
    SURFACE,
    "carrier",
  );
  const from: Vec = [e.x + 0.42, e.y + 0.42];
  const [rx, ry] = through(t, [
    [7.1, from],
    [7.62, [HOME.x, SURFACE - RETURN - 0.5]],
  ]);
  const r: Blob =
    t < 7.62
      ? {
          key: "carrier",
          x: rx,
          y: ry,
          r: lerp(0.44, RETURN, eased(t, 7.1, 7.5)),
          k: 0.2,
        }
      : { ...landing, k: Math.min(0.2, landing.k) };
  const m: Membranes = {
    ...BOX,
    surface: SURFACE,
    blobs: [
      ...(t < 6 ? [v] : []),
      ...(ldl && t >= 9 ? [] : [e]),
      y,
      ...(t > 7.02 && t < 8 ? [r] : []),
    ],
  };

  // The receptors, each on whichever membrane it has got to.
  const seat = (i: number): { at: Vec; n: Vec } => {
    const placed = (p: Vec): { at: Vec; n: Vec } => {
      const at = onto(m, p);
      return { at, n: outward(m, at) };
    };
    if (i >= TAKEN) {
      return placed([STARTS[i]!, SURFACE]);
    }
    const s = (SEAT[i]! * PIT.long) / 2;
    if (t <= 2) {
      return placed([lerp(STARTS[i]!, PIT.x + s, eased(t, 1, 1.9)), SURFACE]);
    }
    if (t <= 5) {
      return placed(alongBlob(v, s));
    }
    const out = (c: Vec, a: number): { at: Vec; n: Vec } =>
      placed(meets(m, c, spoke([0, 0], 1, a)));
    // Where the patch's seats are in the closed vesicle, and where they turn to, off the way it opens.
    const seated = [135, 225, 315, 45];
    const turned = [130, 178, 226, 80];
    if (t < 6) {
      return out(
        [v.x, v.y],
        lerp(seated[i]!, turned[i]!, eased(t, 5, 5.45)) * DEG,
      );
    }
    const spread = [122, 160, 198, 84];
    const by = [68, 88, 108, 48];
    const last = [30, 75, 120, -15];
    const go = 7.14;
    if (t < go) {
      return out(
        [e.x, e.y],
        lerp(
          lerp(turned[i]!, spread[i]!, eased(t, 6, 6.6)),
          by[i]!,
          eased(t, 6.93, go),
        ) * DEG,
      );
    }
    if (t < 7.72) {
      const p = spoke([e.x, e.y], e.r, by[i]! * DEG);
      const a = libm.atan2(p[1] - from[1], p[0] - from[0]) / DEG;
      const budding = lerp(a, last[i]!, eased(t, go, 7.35));
      const spun = lerp(budding, seated[i]! - 360, eased(t, 7.4, 7.7));
      return out([r.x, r.y], spun * DEG);
    }
    const back = (SEAT[i]! * HOME.long) / 2;
    return t < 8
      ? placed(alongBlob(r, back))
      : placed([HOME.x + back, SURFACE]);
  };
  const acid = eased(t, 6.05, 6.5);
  const seats = Array.from({ length: RECEPTORS }, (_, i) => ({
    ...seat(i),
    fold: ldl && i < TAKEN ? eased(t, 6.45, 6.75) * (1 - eased(t, 7.75, 8)) : 0,
  }));

  // What they carry.
  const held = (i: number): { at: Vec; n: Vec } => {
    const { at, n } = seats[i]!;
    return { at: off(at, n, 0, HELD), n };
  };
  const up: Vec = [0, 1];
  /** Where a let-go LDL is in the endosome and then in the lysosome. */
  const REST: readonly Vec[] = [
    [-0.5, -0.2],
    [-0.05, -0.52],
    [0.45, -0.22],
  ];
  const cargoes = LDL_AT.map((start, i): { at: Vec; n: Vec } => {
    if (i < FULL) {
      const got = eased(t, 0.1 + 0.12 * i, 0.6 + 0.12 * i);
      const h = held(i);
      const on = { at: between(start, h.at, got), n: h.n };
      if (ldl) {
        const free = eased(t, 6.5, 6.95);
        const rest: Vec = [e.x + REST[i]![0], e.y + REST[i]![1]];
        return free === 0 ? on : { at: between(h.at, rest, free), n: h.n };
      }
      // Empty transferrin lets go once it is outside again, at the surface.
      const left = eased(t, 8.2 + 0.1 * i, 8.8 + 0.1 * i);
      return left === 0 ? on : { at: between(h.at, AWAY[i]!, left), n: up };
    }
    const k = i - FULL;
    const got = eased(t, 9.2 + 0.15 * k, 9.8 + 0.15 * k);
    const h = held([1, 3][k]!);
    return { at: between(start, h.at, got), n: got > 0 ? h.n : up };
  });
  const broken = ldl ? eased(t, 9.2, 9.6) : 0;
  const small = ldl
    ? cargoes.flatMap(({ at }, i) =>
        coreOf(at).map((p, j): Vec =>
          i < FULL
            ? between(
                p,
                FREED[i * CORE + j]!,
                eased(t, 9.4 + 0.02 * j, 9.9 + 0.02 * j),
              )
            : p,
        ),
      )
    : cargoes.flatMap(({ at, n }, i) =>
        [-1, 1].map((side, j): Vec => {
          const p = off(at, n, side * LOBE, 0);
          if (i >= FULL) {
            return p;
          }
          const inE: Vec = [
            e.x - 0.45 + 0.3 * i + 0.12 * j,
            e.y - 0.25 - 0.3 * j,
          ];
          const out: Vec = [
            e.x + 1.5 + 0.3 * i,
            e.y - 0.1 - 0.35 * j - 0.1 * (i % 2),
          ];
          const free = eased(t, 6.4 + 0.03 * i, 6.9 + 0.03 * i);
          return between(
            free === 0 ? p : between(p, inE, free),
            out,
            eased(t, 7.3, 7.9),
          );
        }),
      );

  // A little of everything else, which comes in with the fluid.
  const [ox, oy, or] = OTHER_AT[0]!;
  const inPit: Vec =
    t < 6 ? [v.x, v.y + (v.r > 2 ? v.r : 0)] : [e.x + 0.02, e.y + 0.1];
  const others = OTHER_AT.map((o, i): readonly [number, number, number] =>
    i === 0 && t > 2.3
      ? [
          ...between(
            [ox, oy],
            t < 3 ? [v.x, Math.max(v.y, SURFACE - 0.6)] : inPit,
            eased(t, 2.3, 3),
          ),
          or,
        ]
      : o,
  );

  // The coat.
  const gap = PIT.long / PIECES;
  // No leg reaches over the neck while it is open.
  const reach = (PIT.long / 2) * lerp(0.9, 1.1, patch.sunk / 0.5);
  const coat = LOOSE.map((loose, i) => {
    const on =
      eased(t, 1.05 + 0.04 * i, 1.5 + 0.04 * i) *
      (1 - eased(t, 4.15 + 0.04 * i, 4.5 + 0.04 * i));
    const s = (i - (PIECES - 1) / 2) * gap;
    const place = (d: number): { p: Vec; n: Vec } => {
      const q = onto(m, alongBlob(v, clamp(s + d, -reach, reach)));
      const n = outward(m, q);
      return { p: off(q, n, 0, -COAT_OFF), n };
    };
    const hub = place(0);
    // Off the coat it goes around the vesicle, and not through it.
    const aside = 4 * on * (1 - on) * (t > 3 ? (2.2 * s) / PIT.long : 0);
    return {
      on,
      legs: triskelion(
        loose,
        {
          hub: hub.p,
          n: hub.n,
          ends: [place(-gap * 0.62).p, place(gap * 0.62).p],
        },
        on,
      ).map((leg) => leg.map(([x, high]): Vec => [x + aside, high])),
    };
  });

  // Dynamin round the neck, seen cut: a row of beads on each side.
  const near = eased(t, 3.05, 3.35) * (1 - eased(t, 4.05, 4.4));
  const dynamin = Array.from({ length: 6 }, (_, i): Vec => {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const loose: Vec = [
      side < 0 ? -7.15 + 0.2 * row : -2.25 + 0.2 * row,
      side < 0 ? 0.62 : 0.86,
    ];
    const h = SURFACE - 0.12 - 0.13 * row;
    // Out from the middle of the neck to its wall, or to the middle once it is closed.
    const wide = near > 0 ? neckAt(m, PIT.x, h) : 0;
    return between(loose, [PIT.x + side * (wide + 0.12), h], near);
  });
  return {
    m,
    seats,
    cargo: cargoes,
    broken,
    small,
    others,
    coat,
    dynamin,
    acid,
    endosome: [e.x, e.y],
  };
}
/** Half the width of the neck at a height. */
function neckAt(m: Membranes, x: number, h: number): number {
  const p = meets(m, [x, h], [1, 0]);
  return Math.min(1.1, Math.max(0, p[0] - x));
}
/** How far each lobe of a transferrin is from its middle. */
const LOBE = 0.085;

/** Where everything is, counted from where it is drawn. */
export interface Ledger {
  readonly receptors: { readonly surface: number; readonly inside: number };
  readonly cargo: {
    readonly outside: number;
    readonly inside: number;
    readonly apart: number;
  };
  /** Iron on a transferrin, and let go. */
  readonly iron: { readonly carried: number; readonly free: number };
  readonly coat: { readonly loose: number; readonly on: number };
}
export function ledger(
  t: number,
  cargo: Cargo,
  at?: Edges,
  of = trip(t, cargo),
): Ledger {
  const loops = (at ?? edges(of.m, [0])[0]!).loops;
  const within = (p: Vec): boolean => loops.some((l) => holds(l, p));
  const inside = of.seats.filter((s) => within(off(s.at, s.n, 0, 0.1))).length;
  const inCell = of.cargo.filter((c) => within(c.at)).length;
  const apart = of.broken >= 0.5 ? FULL : 0;
  const on = of.coat.filter((c) => c.on >= 0.5).length;
  const free =
    cargo === "iron"
      ? of.small.filter((p, i) => {
          const c = of.cargo[Math.floor(i / 2)]!.at;
          return Math.hypot(p[0] - c[0], p[1] - c[1]) > 0.2;
        }).length
      : 0;
  return {
    receptors: { surface: RECEPTORS - inside, inside },
    cargo: { outside: CARGO - inCell, inside: inCell - apart, apart },
    iron: { carried: cargo === "iron" ? 2 * CARGO - free : 0, free },
    coat: { loose: PIECES - on, on },
  };
}

export const TRIP_SAID: Readonly<Record<Cargo, readonly string[]>> = {
  ldl: [
    "LDL, which carries cholesterol, is thinly spread among much else outside the cell.",
    "LDL binds its receptors, which fit it and not the rest.",
    "Receptors, full or empty, gather where a clathrin coat forms on the inner side.",
    "The coated patch bends into a pit. What was outside is now down in it.",
    "Dynamin pinches the neck, and the pit comes off as a vesicle inside the cell.",
    "The coat comes off. Its pieces can be used again.",
    "The vesicle joins an early endosome.",
    "Pumps make the endosome acidic. The receptors fold over and let the LDL go.",
    "The receptors go back to the surface. The LDL stays behind.",
    "The endosome matures, joins a lysosome and brings it the LDL.",
    "The LDL is taken apart for its cholesterol. The same receptors hold the next LDL.",
  ],
  iron: [
    "Iron rides in the blood on a protein, transferrin, which has room for two.",
    "Transferrin with its iron binds receptors of its own.",
    "Its receptors gather where a clathrin coat forms on the inner side.",
    "The coated patch bends into a pit. What was outside is now down in it.",
    "Dynamin pinches the neck, and the pit comes off as a vesicle inside the cell.",
    "The coat comes off. Its pieces can be used again.",
    "The vesicle joins an early endosome.",
    "In the acid the iron comes off, but the transferrin holds on to its receptor.",
    "The iron passes into the cell. The receptors take the empty transferrin back.",
    "Outside it isn't acidic, so the empty transferrin lets go.",
    "Receptors and transferrin have both come back whole. The receptors hold the next.",
  ],
};
/** Whose cells, or whether in a test tube, for each step. */
export const TRIP_SEEN: Readonly<
  Record<Cargo, readonly (readonly string[])[]>
> = {
  ldl: [
    [
      "Drawn cut through, a few for very many, and the membrane too thick. A coated vesicle is about 0.1 µm across.",
    ],
    [
      "Known from skin cells grown from people, with LDL made radioactive so that it could be followed (1974).",
    ],
    [
      "In skin cells grown from people, 60 to 70% of the LDL held at the surface was over coated patches,",
      "though these were at most 2% of the surface (1977).",
    ],
    [
      "It is drawn flat first, and then bent. Whether a coat is curved from its start, or grows flat and bends later,",
      "is still debated.",
    ],
    [
      "Learned first from fruit flies whose dynamin fails when they are warm, then from mammals' cells and in the test tube.",
    ],
    [
      "In the test tube, a protein from calf brain took coats apart, using ATP. Coats in cells come off soon after the pinch.",
    ],
    [
      "Followed in skin cells grown from people, and in cells of many other animals.",
    ],
    [
      "The fold was seen in crystals of the human receptor, made at pH 5.3. How acidic an endosome gets was measured",
      "in cells from hamsters.",
    ],
    [
      "In skin cells grown from people, one round trip takes about 10 minutes,",
      "and each receptor brings in about 100 LDL in 20 hours.",
    ],
    [
      "In skin cells grown from people, LDL began to reach lysosomes within about 6 minutes.",
    ],
    [
      "In skin cells grown from people, the protein of the LDL was cut into its amino acids within about an hour.",
    ],
  ],
  iron: [
    [
      "Drawn cut through, a few for very many. A coated vesicle is about 0.1 µm across.",
    ],
    [
      "Each receptor is really a pair, and can hold two transferrins. One is drawn.",
    ],
    ["The coat is the same one that LDL's receptors use."],
    [
      "It is drawn flat first, and then bent. Whether a coat is curved from its start, or grows flat and bends later,",
      "is still debated.",
    ],
    [
      "Learned first from fruit flies whose dynamin fails when they are warm, then from mammals' cells and in the test tube.",
    ],
    [
      "In the test tube, a protein from calf brain took coats apart, using ATP. Coats in cells come off soon after the pinch.",
    ],
    ["Followed in human and other mammals' cells grown in dishes."],
    [
      "Measured with cells from a human liver tumor: at pH 5.4 empty transferrin holds on as well as full does at pH 7.",
    ],
    [
      "The iron crosses the endosome's membrane through a carrier protein, which isn't drawn.",
    ],
    [
      "Measured with cells from a human liver tumor: back at pH 7, empty transferrin comes off quickly.",
    ],
    ["So taking in is one thing, and where the cargo goes next is another."],
  ],
};
function table(l: Ledger, cargo: Cargo): Element[] {
  const x = 5.05;
  const right = 7.4;
  const rows: Element[] = [];
  let y = 2.72;
  const head = (key: string, says: string, n: number, icon: Element): void => {
    rows.push(
      icon,
      word(key, says, [x + 0.42, y], 0.25, "left"),
      word(`${key}Of`, `${n}`, [right, y], 0.25, "right"),
    );
    y -= 0.38;
  };
  const row = (key: string, says: string, n: number): void => {
    rows.push(
      word(key, says, [x + 0.42, y], 0.24, "left", HUE.said),
      word(`${key}Of`, `${n}`, [right, y], 0.24, "right", HUE.said),
    );
    y -= 0.34;
  };
  const gap = (): void => {
    y -= 0.16;
  };
  head(
    "receptorRows",
    "receptors",
    RECEPTORS,
    lines(receptor([x + 0.15, 2.72], [0, 1], 0, 0.9), 0.055, {
      key: "receptorIcon",
      stroke: HUE.receptor,
    }),
  );
  row("receptorsOut", "at the surface", l.receptors.surface);
  row("receptorsIn", "in the cell", l.receptors.inside);
  gap();
  if (cargo === "ldl") {
    head(
      "cargoRows",
      "LDL",
      CARGO,
      group({ key: "cargoIcon" }, particles([[x + 0.15, y + 0.09]])),
    );
    row("cargoOut", "outside", l.cargo.outside);
    row("cargoIn", "in the cell", l.cargo.inside);
    row("cargoApart", "taken apart", l.cargo.apart);
  } else {
    head(
      "cargoRows",
      "transferrin",
      CARGO,
      group(
        { key: "cargoIcon" },
        lobes([{ at: [x + 0.15, y + 0.09], n: [0, 1] }]),
      ),
    );
    row("cargoOut", "outside", l.cargo.outside);
    row("cargoIn", "in the cell", l.cargo.inside);
    gap();
    head(
      "ironRows",
      "iron",
      2 * CARGO,
      dots([[x + 0.15, y + 0.09, 0.05]], HUE.iron, {
        key: "ironIcon",
        ...BEHIND,
      }),
    );
    row("ironOn", "on transferrin", l.iron.carried);
    row("ironFree", "let go", l.iron.free);
  }
  gap();
  head(
    "coatRows",
    "coat pieces",
    PIECES,
    lines(
      triskelion(
        { at: [x + 0.15, y + 0.08], turn: 0.5 },
        {
          hub: [0, 0],
          n: [0, 1],
          ends: [
            [0, 0],
            [0, 0],
          ],
        },
        0,
        0.75,
      ),
      0.045,
      { key: "coatIcon", stroke: HUE.coat },
    ),
  );
  row("coatLoose", "loose", l.coat.loose);
  row("coatOn", "in the coat", l.coat.on);
  return [group({ key: "counts" }, rows)];
}
const lobes = (
  all: readonly { readonly at: Vec; readonly n: Vec }[],
): Element[] => [
  dots(
    all.flatMap(({ at, n }) =>
      [-1, 1].map((s) => [...off(at, n, s * LOBE, 0), 0.1] as const),
    ),
    HUE.transferrin,
    { key: "particles", ...BEHIND },
  ),
];
const mixed = (a: string, b: string, t: number): string => {
  const at = (s: string, i: number): number =>
    Number.parseInt(s.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(lerp(at(a, i), at(b, i), clamp(t)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};

function trips(b: EndoBuild): Element[] {
  const { step: t, cargo } = b;
  const ldl = cargo === "ldl";
  const of = trip(t, cargo);
  const s = skin(of.m, (loop) => {
    const has = (k: string): boolean => {
      const blob = of.m.blobs.find((x) => x.key === k);
      return blob !== undefined && holds(loop, [blob.x, blob.y]);
    };
    const sour = mixed(HUE.outside, HUE.acid, of.acid);
    return has("lysosome")
      ? { key: "lysosome", fill: HUE.lysosome }
      : has("endosome")
        ? {
            key: "endosome",
            fill: ldl ? mixed(sour, HUE.lysosome, eased(t, 8, 8.5)) : sour,
          }
        : has("carrier")
          ? {
              key: "carrier",
              fill: mixed(sour, HUE.outside, eased(t, 7.4, 7.7)),
            }
          : { key: "vesicle", fill: HUE.outside };
  });
  const l = ledger(t, cargo, s.at, of);
  const whole = of.cargo.filter((_, i) => i >= FULL || of.broken < 0.5);
  const inY = of.broken >= 0.5 && ldl;
  const label = (
    key: string,
    says: readonly string[],
    at: Vec,
    seen: number,
    align: "left" | "center" | "right" = "left",
  ): Element[] => part(key, small("w", says, at, align, 0.24, INK), seen);
  const seen = (from: number, to: number): number =>
    eased(t, from, from + 0.25) * (1 - eased(t, to - 0.25, to));
  return [
    ...s.els,
    ...part("rest", [dots(of.others, HUE.other, { key: "bits", ...BEHIND })]),
    ...coatOf(of.coat.flatMap((c) => c.legs)),
    receptors(of.seats.flatMap((r) => receptor(r.at, r.n, r.fold))),
    ...part("dynamin", [
      dots(
        of.dynamin.map((p) => [...p, 0.065] as const),
        HUE.dynamin,
        { key: "ring", ...BEHIND },
      ),
    ]),
    ...part(cargo === "ldl" ? "ldl" : "transferrin", [
      ...(ldl ? particles(whole.map((c) => c.at)) : lobes(of.cargo)),
      ...(inY
        ? [
            dots(
              of.cargo
                .slice(0, FULL)
                .flatMap(({ at }) =>
                  coreOf(at, 1.6 + 1.6 * of.broken).map(
                    (p) => [...p, 0.05] as const,
                  ),
                ),
              HUE.ldl,
              { key: "taken", ...BEHIND },
            ),
          ]
        : []),
    ]),
    ...part(ldl ? "cholesterol" : "iron", [
      dots(
        of.small.map(
          (p, i) =>
            [
              ...p,
              ldl
                ? i < FULL * CORE
                  ? lerp(0.03, 0.05, eased(t, 9.4, 9.9))
                  : 0.03
                : 0.052,
            ] as const,
        ),
        ldl ? HUE.cholesterol : HUE.iron,
        { key: "dots", ...BEHIND },
      ),
    ]),
    ...label("outsideSaid", ["outside, pH 7.4"], [-7.3, 2.74], 1),
    ...label("insideSaid", ["inside the cell"], [-7.3, -0.55], 1),
    ...label(
      "faces",
      ["blue: the side that", "faced outside"],
      [-7.3, -0.95],
      1,
    ),
    ...label("coatSaid", ["clathrin coat"], [-3.12, 0.2], seen(1.4, 4.4)),
    ...label("dynaminSaid", ["dynamin"], [-3.7, 0.85], seen(3.05, 4.4)),
    ...label("looseSaid", ["dynamin"], [-7.3, 0.29], 1 - seen(3, 4.7)),
    ...label(
      "vesicleSaid",
      ["vesicle"],
      [-3.65, 0.6],
      seen(4.4, 5.5),
      "center",
    ),
    ...label(
      "endosomeSaid",
      t > 8.02 && ldl
        ? ["late endosome"]
        : ["early endosome", ...(of.acid > 0.5 ? ["pH about 6"] : [])],
      [of.endosome[0], of.endosome[1] - 1.35],
      ldl ? 1 - eased(t, 8.3, 8.5) : 1,
      "center",
    ),
    ...label(
      "lysosomeSaid",
      [ldl ? "lysosome, pH about 5" : "lysosome: not used"],
      [Y0[0], -2.53],
      1,
      "center",
    ),
    ...label(
      "freedSaid",
      ldl ? ["cholesterol,", "for the cell"] : ["iron, for the cell"],
      ldl ? [-2.55, -0.9] : [0.35, -1.95],
      ldl ? eased(t, 9.7, 9.95) : eased(t, 7.7, 7.95),
      "left",
    ),
    ...table(l, cargo),
    ...small("seen", TRIP_SEEN[cargo][saidAt(t)]!, [-7.45, -3.0], "left", 0.24),
    ...titles(
      ldl
        ? "How receptor-mediated endocytosis takes in LDL"
        : "Iron on transferrin: the carrier comes back out as well",
      TRIP_SAID[cargo][saidAt(t)]!,
    ),
  ];
}

// ----- How the coat comes to be curved --------------------------------------------------------------------------

const PIT_LONG = TAU * 0.42;
const COLUMNS = [-3.35, -0.25, 2.85] as const;
/** The two ideas, each at three times: how many pieces, and how far bent. */
export const IDEAS = {
  bent: [3, 6, 9].map((n) => ({
    n,
    turn: (2.75 * n) / PIECES,
    long: (PIT_LONG * n) / PIECES,
  })),
  flat: [FLAT, 1.3, 2.75].map((turn) => ({ n: PIECES, turn, long: PIT_LONG })),
} as const;
type Idea = keyof typeof IDEAS;

/** A small pit in its own box: the membrane, its coat, and receptors with what they hold. */
interface Small {
  readonly key: string;
  readonly at: Vec;
  readonly wide: number;
  readonly up: number;
  readonly down: number;
  readonly blobs: readonly Blob[];
  readonly arms?: readonly Arm[];
}
const smallSkin = (s: Small): { m: Membranes; els: Element[]; at: Edges } => {
  const m: Membranes = {
    x0: s.at[0] - s.wide / 2,
    x1: s.at[0] + s.wide / 2,
    y0: s.at[1] - s.down,
    y1: s.at[1] + s.up,
    surface: s.at[1],
    blobs: s.blobs,
    ...(s.arms === undefined ? {} : { arms: s.arms }),
  };
  const { els, at } = skin(m, () => ({ key: "vesicle", fill: HUE.outside }));
  return { m, els, at };
};
/** So many pieces of coat in place along a patch from its middle. */
const coatOn = (
  m: Membranes,
  b: Blob,
  n: number,
  long: number,
  k: number,
): Vec[][] => {
  const gap = long / n;
  return Array.from({ length: n }, (_, i) => {
    const s = (i - (n - 1) / 2) * gap;
    const place = (d: number): { p: Vec; n: Vec } => {
      const q = onto(m, alongBlob(b, s + d));
      const o = outward(m, q);
      return { p: off(q, o, 0, -COAT_OFF * 0.85), n: o };
    };
    const hub = place(0);
    return triskelion(
      { at: hub.p, turn: 0 },
      { hub: hub.p, n: hub.n, ends: [place(-gap * 0.6).p, place(gap * 0.6).p] },
      1,
      k,
    );
  }).flat();
};
function idea(which: Idea, y: number, step: number): Element[] {
  return IDEAS[which].flatMap((c, i) => {
    const seen = comes(step, i);
    const patch: Patch = {
      x: COLUMNS[i]!,
      long: c.long,
      turn: c.turn,
      sunk: 0,
    };
    const blob = patchBlob(patch, y, "pit", 0.24);
    const s = smallSkin({
      key: "pit",
      at: [COLUMNS[i]!, y],
      wide: 2.9,
      up: 0.38,
      down: 1.12,
      blobs: [blob],
    });
    return part(
      `${which}${i}`,
      [
        ...s.els,
        ...coatOf(coatOn(s.m, blob, c.n, c.long, 0.8), 0.8),
        ...small(
          "pieces",
          [`${c.n} pieces`],
          [COLUMNS[i]! - 1.38, y + 0.14],
          "left",
          0.24,
          INK,
        ),
      ],
      seen,
    );
  });
}

/** The corners of a closed cage of 60 pieces: 12 rings of five and 20 of six. */
export const CAGE = (() => {
  const g = (1 + Math.sqrt(5)) / 2;
  type P3 = readonly [number, number, number];
  const all: P3[] = [];
  for (const [a, b, c] of [
    [0, 1, 3 * g],
    [1, 2 + g, 2 * g],
    [g, 2, 2 * g + 1],
  ] as const) {
    for (const sa of a === 0 ? [1] : [1, -1]) {
      for (const sb of [1, -1]) {
        for (const sc of [1, -1]) {
          const [x, y, w] = [a * sa, b * sb, c * sc];
          all.push([x, y, w], [y, w, x], [w, x, y]);
        }
      }
    }
  }
  const far = (p: P3, q: P3): number =>
    Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const links: [number, number][] = [];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (far(all[i]!, all[j]!) < 2.01) {
        links.push([i, j]);
      }
    }
  }
  const middles: P3[] = [];
  for (const s of [1, -1]) {
    for (const t of [g, -g]) {
      middles.push([0, s, t], [s, t, 0], [t, 0, s]);
    }
  }
  const others: P3[] = [];
  for (const s of [1, -1]) {
    for (const t of [1, -1]) {
      const [a, b] = [s / g, t * g];
      others.push([a, 0, b], [0, b, a], [b, a, 0]);
      others.push([s, t, 1], [s, t, -1]);
    }
  }
  /** The ring of `n` that a way out of the middle goes through. */
  const ring = (m: P3, n: number): number[] =>
    all
      .map((p, i) => [p[0] * m[0] + p[1] * m[1] + p[2] * m[2], i] as const)
      .toSorted((a, b) => b[0] - a[0])
      .slice(0, n)
      .map(([, i]) => i);
  return {
    corners: all,
    links,
    fives: middles.map((m) => ring(m, 5)),
    sixes: others.map((m) => ring(m, 6)),
  };
})();
/** The cage turned a little, seen from the front. */
function cage([cx, cy]: Vec, size: number): Element[] {
  const [ca, sa] = [libm.cos(0.35), libm.sin(0.35)];
  const [cb, sb] = [libm.cos(0.2), libm.sin(0.2)];
  const at = CAGE.corners.map(([x, y, w]) => {
    const [x1, w1] = [x * ca + w * sa, w * ca - x * sa];
    const [y1, w2] = [y * cb - w1 * sb, w1 * cb + y * sb];
    return { p: [cx + x1 * size, cy + y1 * size] as Vec, front: w2 };
  });
  /** Whether a ring is on the side that is seen. */
  const seen = (f: readonly number[]): boolean =>
    f.reduce((sum, i) => sum + at[i]!.front, 0) > 0;
  /** Points in order around their middle. */
  const around = (all: readonly Vec[]): Vec[] => {
    const [mx, my] = [0, 1].map(
      (d) => all.reduce((sum, p) => sum + p[d]!, 0) / all.length,
    ) as [number, number];
    return all.toSorted(
      (p, q) =>
        libm.atan2(p[1] - my, p[0] - mx) - libm.atan2(q[1] - my, q[0] - mx),
    );
  };
  const shape = (f: readonly number[]): Vec[] => around(f.map((i) => at[i]!.p));
  const rings = [...CAGE.fives, ...CAGE.sixes].filter(seen);
  const near = CAGE.links.filter(([i, j]) =>
    rings.some((f) => f.includes(i) && f.includes(j)),
  );
  return [
    facets(rings.map(shape), "#e3efe2", { key: "ball", ...BEHIND }),
    facets(CAGE.fives.filter(seen).map(shape), "#8fc79d", {
      key: "fives",
      ...BEHIND,
    }),
    lines(
      near.map(([i, j]) => [at[i]!.p, at[j]!.p]),
      0.035,
      { key: "struts", stroke: HUE.coat },
    ),
  ];
}
/** A flat sheet of rings of six. */
function sheet([cx, cy]: Vec, size: number): Element[] {
  const w = Math.sqrt(3) * size;
  const hexes = [
    [0, 0],
    [w, 0],
    [-w, 0],
    [w / 2, 1.5 * size],
    [-w / 2, 1.5 * size],
    [w / 2, -1.5 * size],
    [-w / 2, -1.5 * size],
  ].map(([x, y]) =>
    Array.from({ length: 6 }, (_, i) =>
      spoke([cx + x!, cy + y!], size, TAU / 12 + (i * TAU) / 6),
    ),
  );
  return [
    facets(hexes, "#e3efe2", { key: "sixes", ...BEHIND }),
    lines(
      hexes.map((h) => [...h, h[0]!]),
      0.035,
      { key: "struts", stroke: HUE.coat },
    ),
  ];
}
export const COAT_SAID = [
  "The coat helps bend the membrane. When it starts to is still debated.",
  "One idea: it is curved from the start and grows. The other: it grows flat, and then bends.",
  "Both ideas end with the same pit.",
  "Both flat and curved coats are seen in cells. The question is whether one turns into the other.",
] as const;
function coats(b: EndoBuild): Element[] {
  const { step } = b;
  const seen = comes(step, 3);
  return [
    ...COLUMNS.flatMap((x, i) =>
      small(
        `time${i}`,
        [["early", "halfway", "nearly closed"][i]!],
        [x, 2.98],
        "center",
        0.24,
      ),
    ),
    ...small(
      "bentSaid",
      ["curved from", "the start"],
      [-7.45, 2.1],
      "left",
      0.28,
      HUE.coat,
    ),
    ...idea("bent", 2.38, step),
    ...small(
      "flatSaid",
      ["flat first,", "then bent"],
      [-7.45, 0.35],
      "left",
      0.28,
      HUE.coat,
    ),
    ...idea("flat", 0.68, step),
    group({ key: "sheet" }, sheet([5.95, 2.1], 0.27)),
    ...small(
      "sheetSaid",
      ["Rings of six lie flat."],
      [5.95, 1.12],
      "center",
      0.24,
    ),
    group({ key: "cage" }, cage([5.95, 0.32], 0.135)),
    ...small(
      "cageSaid",
      ["To close, a coat needs", "12 rings of five."],
      [5.95, -0.6],
      "center",
      0.24,
    ),
    ...part(
      "evidence",
      [
        ...small(
          "found",
          [
            "2015: in cells grown in a dish, at every stage of bending, coats covered about the same area, as if flat first.",
            "2018: in cells from a monkey's kidney, coats lay flat until about 70% of the coat was there.",
            "2018: in living cells, about half the coats curved from the very beginning, and half after a delay.",
            "2021: in living cells and in tissues of growing animals, coats curved early, with no flat stage.",
          ],
          [-7.45, -1.2],
          "left",
          0.24,
        ),
        ...small(
          "both",
          ["Cells may well do both."],
          [-7.45, -2.62],
          "left",
          0.26,
          HUE.coat,
        ),
      ],
      seen,
    ),
    ...small(
      "note",
      [
        "Drawn cut through. A real coat has more pieces than these, and other proteins help with the bending too.",
      ],
      [-7.45, -3.0],
      "left",
      0.24,
    ),
    ...titles(
      "How a clathrin coat comes to be curved",
      COAT_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- Three ways in ----------------------------------------------------------------------------------------------

const WAY_X = [-5.1, 0, 5.1] as const;
const WAY_WIDE = 4.7;
const WAY_Y = 1.15;
const LDL_IN_MIX: readonly number[] = [2, 12, 34, 43, 67, 69];
/** Everything loose outside the cell, 6 LDL among 78 others: how it is before any is taken in. */
export const MIX: readonly { readonly at: Vec; readonly ldl: boolean }[] =
  (() => {
    const all: { at: Vec; ldl: boolean }[] = [];
    let n = 0;
    for (let j = 0; j < 6; j++) {
      for (let i = 0; i < 14; i++) {
        const [a, b] = [libm.sin(n * 12.9 + 1.7), libm.sin(n * 7.3 + 0.4)];
        all.push({
          at: [-2.15 + i * 0.33 + 0.07 * a, 0.2 + j * 0.3 + 0.06 * b],
          ldl: LDL_IN_MIX.includes(n),
        });
        n++;
      }
    }
    return all;
  })();
export type Taking = "eat" | "drink" | "receptor";
export const TAKINGS = ["eat", "drink", "receptor"] as const;
/** How big each one's vesicle is, in micrometers across: the size that is said, which is drawn. */
export const SIZES = {
  eat: { said: "over 0.5 µm", across: 0.5 },
  drink: { said: "over 0.2 µm", across: 0.2 },
  receptor: { said: "about 0.1 µm", across: 0.1 },
} as const;

/** One way at a step, about the middle of its own box: its membranes, and what is where. */
export function taking(
  way: Taking,
  step: number,
  x: number,
): {
  readonly m: Membranes;
  readonly blob: Blob;
  readonly food: Vec | undefined;
  readonly bits: readonly { readonly at: Vec; readonly ldl: boolean }[];
  readonly seats: readonly { readonly at: Vec; readonly n: Vec }[];
} {
  const s = step / 2;
  const box_ = {
    x0: x - WAY_WIDE / 2,
    x1: x + WAY_WIDE / 2,
    y0: WAY_Y - 1.95,
    y1: 3,
    surface: WAY_Y,
  };
  if (way === "receptor") {
    const patch: Patch = {
      x,
      long: TAU * 0.5,
      turn:
        s < 0.8
          ? lerp(FLAT, 2.6, eased(s, 0, 0.75))
          : lerp(2.6, TAU / 2, eased(s, 0.75, 0.88)),
      sunk: 0.62 * eased(s, 0.85, 1),
    };
    const blob = patchBlob(patch, WAY_Y, "in", 0.24);
    const m = { ...box_, blobs: [blob] };
    const seats = SEAT.map((k) => {
      const at = onto(m, alongBlob(blob, (k * patch.long) / 2));
      return { at, n: outward(m, at) };
    });
    let got = 0;
    const bits = MIX.map((b) => {
      if (!b.ldl || got >= FULL) {
        return { at: [x + b.at[0], WAY_Y + b.at[1]] as Vec, ldl: b.ldl };
      }
      const seat = seats[got++]!;
      return {
        at: between(
          [x + b.at[0], WAY_Y + b.at[1]],
          off(seat.at, seat.n, 0, HELD * 0.8),
          eased(s, 0.02 + 0.05 * got, 0.3 + 0.05 * got),
        ),
        ldl: true,
      };
    });
    // One other thing goes down with the fluid.
    const one = MIX.findIndex((b) => !b.ldl && Math.abs(b.at[0]) < 0.25);
    bits[one] = {
      at: between(
        bits[one]!.at,
        [blob.x, Math.max(-9, blob.y)],
        eased(s, 0.25, 0.75),
      ),
      ldl: false,
    };
    return { m, blob, food: undefined, bits, seats };
  }
  const r = way === "eat" ? 0.64 : 0.68;
  // Arms of the cell go up round it, meet over it, and what they close on sinks in.
  const reach = eased(s, 0, 0.5);
  const sink = eased(s, 0.55, 1);
  const cy = lerp(WAY_Y + r * 0.92, WAY_Y - r - 0.3, sink);
  const gone = eased(s, 0.7, 1);
  const k = 0.12;
  const arm = (side: 1 | -1): Arm => ({
    r: 0.17 * (1 - gone),
    along: Array.from({ length: 25 }, (_, i): Vec => {
      const a = -TAU / 4 + ((side * i) / 24) * (TAU / 2 - 0.06) * reach;
      return spoke([x, cy], r + 0.17, a);
    }),
  });
  const closed = reach;
  const blob: Blob = { key: "in", x, y: cy, r, k };
  const m: Membranes = {
    ...box_,
    arms: gone < 1 && s > 0 ? [arm(1), arm(-1)] : [],
    blobs: closed > 0.05 ? [blob] : [],
  };
  const from = WAY_Y + r * 0.92;
  // What the arms pass is pushed aside, and what they close on goes in.
  const aside = reach * (1 - gone);
  const bits = MIX.flatMap((b) => {
    const at: Vec = [x + b.at[0], WAY_Y + b.at[1]];
    const d = Math.hypot(at[0] - x, at[1] - from);
    if (d < r - 0.1) {
      return way === "eat"
        ? []
        : [{ at: [at[0], at[1] + cy - from] as Vec, ldl: b.ldl }];
    }
    // How far out the arms reach at its height, which is where it is pushed to from the middle.
    const up = Math.max(0, at[1] - from) / (r + 0.42);
    const arms = up >= 1 ? 0 : (r + 0.42) * Math.sqrt(1 - up * up);
    const side = at[0] < x ? -1 : 1;
    const wide = Math.abs(at[0] - x);
    const to = arms + (wide * (WAY_WIDE / 2 - arms)) / (WAY_WIDE / 2);
    return [
      { at: [x + side * lerp(wide, to, aside), at[1]] as Vec, ldl: b.ldl },
    ];
  });
  return {
    m,
    blob,
    food: way === "eat" ? [x, cy] : undefined,
    bits,
    seats: [],
  };
}
/** What is inside the cell at a step, of each kind, counted from where it is. */
export function takenIn(
  way: Taking,
  step: number,
): { readonly ldl: number; readonly rest: number; readonly food: number } {
  const { m, food, bits } = taking(way, step, 0);
  const { loops } = edges(m, [0])[0]!;
  const within = (p: Vec): boolean => loops.some((l) => holds(l, p));
  const inside = bits.filter((b) => within(b.at));
  const ldl = inside.filter((b) => b.ldl).length;
  return {
    ldl,
    rest: inside.length - ldl,
    food: food !== undefined && within(food) ? 1 : 0,
  };
}
const WAY_NAMES: Readonly<Record<Taking, string>> = {
  eat: "eating",
  drink: "drinking",
  receptor: "by receptors",
};
export const WAYS_SAID = [
  "Outside, only a few of the particles are LDL (gold). How can a cell take in LDL and leave the rest?",
  "The cell can reach around one big thing, gulp the fluid, or let receptors gather what they hold.",
  "Only receptors choose LDL out of the fluid, and bring many together before the cell takes them in.",
] as const;
function ways(b: EndoBuild): Element[] {
  const { step } = b;
  const said = (way: Taking): string => {
    const n = takenIn(way, step);
    return way === "eat"
      ? `taken in here: ${n.food}`
      : `taken in here: ${n.ldl} LDL, ${n.rest} other${n.rest === 1 ? "" : "s"}`;
  };
  const says: Readonly<Record<Taking, string>> = {
    eat: "phagocytosis: a microbe or a dead cell",
    drink: "macropinocytosis: fluid, as it comes",
    receptor: "receptor-mediated: what fits, held fast",
  };
  return [
    ...TAKINGS.flatMap((way, i) => {
      const x = WAY_X[i]!;
      const w = taking(way, step, x);
      const s = skin(w.m, () => ({ key: "vesicle", fill: HUE.outside }));
      const long = TAU * 0.5;
      return [
        group({ key: way }, [
          ...s.els,
          ...(w.food === undefined
            ? []
            : part("food", [
                dots([[...w.food, 0.48]], "#a9a06a", {
                  key: "body",
                  ...BEHIND,
                }),
                dots(
                  [0, 1, 2, 3, 4].map(
                    (j) => [...spoke(w.food!, 0.25, j * 1.26), 0.065] as const,
                  ),
                  "#7f7745",
                  { key: "spots", ...BEHIND },
                ),
              ])),
          ...part("rest", [
            dots(
              w.bits
                .filter((p) => !p.ldl)
                .map((p) => [...p.at, 0.055] as const),
              HUE.other,
              { key: "bits", ...BEHIND },
            ),
          ]),
          ...(way === "receptor"
            ? [
                ...coatOf(coatOn(w.m, w.blob, PIECES, long, 0.8), 0.8),
                receptors(
                  w.seats.flatMap((r) => receptor(r.at, r.n, 0, 0.8)),
                  0.85,
                ),
              ]
            : []),
          ...part(
            "ldl",
            particles(
              w.bits.filter((p) => p.ldl).map((p) => p.at),
              0.78,
            ),
          ),
          ...small(
            "name",
            [WAY_NAMES[way]],
            [x - 2.25, -0.6],
            "left",
            0.24,
            INK,
          ),
        ]),
        ...small(
          `${way}Said`,
          [says[way], said(way)],
          [x - 2.35, -1.06],
          "left",
          0.24,
        ),
      ];
    }),
    ...part("sizes", [
      ...small("true", ["to one scale:"], [-7.45, -1.78], "left", 0.24),
      hoops(
        TAKINGS.map(
          (way, i) =>
            [WAY_X[i]! - 0.35, -2.2, SIZES[way].across * 1.08] as const,
        ),
        HUE.outer,
        0.045,
        { key: "circles" },
      ),
      ...TAKINGS.flatMap((way, i) =>
        small(
          `size${way}`,
          [SIZES[way].said, "across"],
          [WAY_X[i]! + (way === "eat" ? 0.4 : 0.05), -2.13],
          "left",
          0.24,
        ),
      ),
    ]),
    ...small(
      "note",
      [
        "Drawn cut through; the boxes aren't to one scale. Phagocytosis uses receptors too, all over one big thing.",
        "Cells have other ways in as well.",
      ],
      [-7.45, -3.05],
      "left",
      0.24,
    ),
    ...titles(
      "Three ways for a cell to take things in",
      WAYS_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- Fewer receptors that work ------------------------------------------------------------------------------------

/** Four people's cells: receptors there are, those of them in a pit, and LDL left in the blood, 1 being usual. */
export const PEOPLE = [
  {
    key: "two",
    receptors: 6,
    pit: 4,
    blood: 1,
    name: "both copies work",
    says: ["6 receptors"],
  },
  {
    key: "one",
    receptors: 3,
    pit: 2,
    blood: 2,
    name: "one copy works",
    says: ["3 receptors"],
  },
  {
    key: "none",
    receptors: 0,
    pit: 0,
    blood: 8,
    name: "neither copy works",
    says: ["no receptors"],
  },
  {
    key: "stray",
    receptors: 6,
    pit: 0,
    blood: 8,
    name: "they hold, but don't gather",
    says: ["6 receptors, none in the pit"],
  },
] as const;
/** LDL drawn in the blood where the amount is the usual one. */
export const USUAL = 4;
const BLOOD_SAID = [
  "the usual LDL",
  "about 2 times the LDL",
  "6 to 10 times the LDL",
  "far more LDL, too",
] as const;
export const PEOPLE_SAID = [
  "Most people have two working copies of the gene for the LDL receptor.",
  "With one, there are half the receptors, and about twice the LDL stays in the blood.",
  "With none, LDL can't bind. It stays in the blood, 6 to 10 times as much of it.",
  "One patient's receptors held LDL but didn't gather in pits, and it stayed out. So pits matter.",
] as const;
const PERSON_X = [-5.65, -1.88, 1.88, 5.65] as const;
function people(b: EndoBuild): Element[] {
  const { step } = b;
  return [
    ...PEOPLE.flatMap((who, i) => {
      const x = PERSON_X[i]!;
      const y = 0.35;
      const patch: Patch = { x, long: TAU * 0.4, turn: 1.75, sunk: 0 };
      const blob = patchBlob(patch, y, "pit", 0.24);
      const s = smallSkin({
        key: "pit",
        at: [x, y],
        wide: 3.6,
        up: 2.65,
        down: 1.5,
        blobs: [blob],
      });
      const seat = (p: Vec): { at: Vec; n: Vec } => {
        const at = onto(s.m, p);
        return { at, n: outward(s.m, at) };
      };
      const inPit = ([[], [], [-0.32, 0.32], [], SEAT] as const)[who.pit];
      const outside = who.receptors - who.pit;
      const beside = (
        [
          [],
          [1.3],
          [-1.35, 1.35],
          [],
          [],
          [],
          [-1.6, -1.3, -1.0, 1.0, 1.3, 1.6],
        ] as const
      )[outside]!;
      const seats = [
        ...inPit.map((k) => seat(alongBlob(blob, (k * patch.long) / 2))),
        ...beside.map((d) => seat([x + d, y])),
      ];
      const k = 0.78;
      const held = seats
        .slice(0, who.key === "stray" ? 4 : who.pit)
        .map((r) => off(r.at, r.n, 0, HELD * k));
      const n = USUAL * who.blood;
      const across = 8;
      const loose = Array.from({ length: n }, (_, j): Vec => {
        const m =
          n === USUAL
            ? j * 8 + ((j * 3) % 8)
            : n === 2 * USUAL
              ? j * 4 + ((j * 3) % 4)
              : j;
        const [cx, cy] = [m % across, Math.floor(m / across)];
        return [
          x - 1.52 + cx * 0.42 + (cy % 2) * 0.1,
          y + 0.98 + cy * 0.36 + 0.06 * libm.sin(m * 5.1),
        ];
      });
      return part(
        who.key,
        [
          ...s.els,
          ...coatOf(coatOn(s.m, blob, PIECES, patch.long, 0.8), 0.8),
          ...(seats.length === 0
            ? []
            : [
                receptors(
                  seats.flatMap((r) => receptor(r.at, r.n, 0, k)),
                  0.85,
                ),
              ]),
          ...part("held", particles(held, k)),
          ...part("ldl", particles(loose, k)),
          ...small(
            "blood",
            [BLOOD_SAID[i]!],
            [x - 1.68, y + 2.4],
            "left",
            0.24,
            INK,
          ),
          ...small("name", [who.name], [x - 1.8, y - 1.85], "left", 0.25),
          ...small("says", who.says, [x - 1.8, y - 2.2], "left", 0.24),
        ],
        comes(step, i),
      );
    }),
    ...small(
      "note",
      [
        "The receptors were compared in skin cells grown from people. Drawn a few for very many, and not to scale.",
      ],
      [-7.45, -2.62],
      "left",
      0.24,
    ),
    ...part(
      "named",
      small(
        "namedSaid",
        [
          "This is familial hypercholesterolemia, which runs in families, and most often it is this gene. It isn't the only reason for high LDL.",
        ],
        [-7.45, -2.62 - 0.24 * 1.42],
        "left",
        0.24,
      ),
      comes(step, 1),
    ),
    ...titles(
      "When fewer LDL receptors work, LDL stays in the blood",
      PEOPLE_SAID[saidAt(step)]!,
    ),
  ];
}

// ----- Out -------------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<EndoView, (b: EndoBuild) => Element[]>> = {
  trip: trips,
  coat: coats,
  ways,
  receptors: people,
};
const SILHOUETTE: Readonly<Record<EndoView, readonly string[]>> = {
  trip: ["cytosol", "outside"],
  coat: ["bent0", "bent1", "bent2", "flat0", "flat1", "flat2", "sheet", "cage"],
  ways: ["eat", "drink", "receptor"],
  receptors: ["two", "one", "none", "stray"],
};
const INKED = [
  "particles",
  "vesicle",
  "endosome",
  "lysosome",
  "sixes",
  "ball",
  "body",
] as const;
export const drawEndo = (b: EndoBuild): Element[] => [
  group(
    { key: "takenIn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const ENDO_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function endoAnchors(b: EndoBuild): Record<string, Vec> {
  const { step: t } = b;
  if (b.shows === "trip") {
    const of = trip(t, b.cargo);
    const free = of.coat.toSorted(
      (p, q) => q.legs[0]![0]![1] - p.legs[0]![0]![1],
    )[0]!;
    const has = (k: string): Record<string, Vec> => {
      const blob = of.m.blobs.find((x) => x.key === k);
      return blob === undefined ? {} : { [k]: [blob.x, blob.y - blob.r * 0.6] };
    };
    return {
      membrane: [0.2, SURFACE],
      outside: [-7.2, 2.2],
      cytosol: [0.6, 0.6],
      receptors: of.seats[4]!.at,
      [b.cargo === "ldl" ? "ldl" : "transferrin"]: of.cargo[4]!.at,
      [b.cargo === "ldl" ? "cholesterol" : "iron"]: of.small[0]!,
      coat: free.legs[0]![0]!,
      dynamin: of.dynamin[1]!,
      ...(t > 3.72 && t < 5.45 ? has("vesicle") : {}),
      ...(b.cargo === "iron" || t < 8.5 ? has("endosome") : {}),
      ...has("lysosome"),
      ...(t > 7.35 && t < 7.71 ? has("carrier") : {}),
    };
  }
  if (b.shows === "coat") {
    return {
      membrane: [COLUMNS[0] - 1.2, 2.38],
      coat: [COLUMNS[0], 2.1],
      sheet: [5.95, 2.1],
      cage: [5.95, 0.32],
    };
  }
  if (b.shows === "ways") {
    return {
      eat: [WAY_X[0], WAY_Y - 1.6],
      drink: [WAY_X[1], WAY_Y - 1.6],
      receptor: [WAY_X[2], WAY_Y - 1.6],
      sizes: [WAY_X[1] - 0.35, -2.2],
    };
  }
  return Object.fromEntries(
    PEOPLE.flatMap((who, i) =>
      comes(t, i) > 0.01 ? [[who.key, [PERSON_X[i]! - 1.4, 0.35] as Vec]] : [],
    ),
  );
}
const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  outside: `${IN("trip")}, the default`,
  cytosol: `${IN("trip")}, the default`,
  receptors: `${IN("trip")}, the default, and in "ways" and "receptors"`,
  dynamin: `${IN("trip")}, the default`,
  ldl: `${IN("trip")} unless "cargo" is "iron", and in "ways" and "receptors"`,
  cholesterol: `${IN("trip")} unless "cargo" is "iron"`,
  transferrin: `${IN("trip")} and "cargo": "iron"`,
  iron: `${IN("trip")} and "cargo": "iron"`,
  vesicle: `${IN("trip")} from step 4 until it joins the endosome, at about 5.4`,
  endosome: `${IN("trip")}; with "cargo": "ldl" it joins the lysosome before step 9`,
  lysosome: `${IN("trip")}, the default`,
  carrier: `${IN("trip")} between steps 7.4 and 7.7`,
  sheet: IN("coat"),
  cage: IN("coat"),
  evidence: `${IN("coat")} at step 3`,
  eat: IN("ways"),
  drink: IN("ways"),
  receptor: IN("ways"),
  sizes: IN("ways"),
  two: IN("receptors"),
  one: `${IN("receptors")} from step 1`,
  none: `${IN("receptors")} from step 2`,
  stray: `${IN("receptors")} at step 3`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "trip" a receptor's round trip with what it carries; "coat" two ideas of how the coat comes to be curved; "ways" receptors beside eating and drinking; "receptors" what happens to LDL when fewer of them work. */
  shows: z.enum(ENDO_VIEWS).default("trip"),
  /** With "trip": "ldl", which is taken apart in a lysosome, or "iron" on transferrin, whose carrier comes back out. */
  cargo: z.enum(CARGOES).default("ldl"),
  /** "trip": 0 before, 1 bound, 2 gathered under a coat, 3 a pit, 4 pinched off, 5 coat off, 6 in the endosome, 7 acid lets the cargo go, 8 receptors back at the surface, 9 LDL in the lysosome, 10 taken apart, and the receptors in use again. "coat": 0 to 2 early to nearly closed, 3 what was seen. "ways": 0 to 2. "receptors": 0 both copies work, 1 one, 2 neither, 3 they don't gather. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): EndoBuild {
  if (p.shows !== "trip" && p.cargo !== "ldl") {
    throw new RenderError(
      `"cargo" goes with "shows": "trip", and "${p.shows}" has none: leave "cargo" out`,
      "cargo",
    );
  }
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
    cargo: p.cargo,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Endocytosis = component({
  describe:
    "Receptor-mediated endocytosis: LDL or iron bound, gathered in a coated pit, pinched off and sorted, and the receptor's way back; how the coat bends, other ways in, and fewer receptors.",
  props,
  presets: "asset",
  render: (p: Props) => drawEndo(buildOf(p)),
  anchors: (p: Props) => endoAnchors(buildOf(p)),
  bounds: () => ENDO_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawEndo(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
