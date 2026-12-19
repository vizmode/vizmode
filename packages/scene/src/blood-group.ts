/**
 * What makes a blood type, drawn the same way by BloodTypes, Transfusion
 * and RhPregnancy (notebooks/assets.md, "blood types, and giving blood"):
 * the sugars on a red cell, the RhD protein in its membrane, and the
 * antibodies that hold to them.
 *
 * An A sugar is a square and a B sugar a dot, as the usual symbols for
 * the two are, and the caps on an antibody's arms are square or round to
 * match, so they are told apart by shape as well as by color. The
 * antibodies are small here, so each is drawn as what it is at a glance:
 * a Y, or for an IgM five of them round a middle. Antibody draws them
 * close up.
 */

import { sitesOf } from "./antibody-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  hoops,
  mid,
  put,
  spoke,
} from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { path } from "./draw.ts";
import { HUES as BLOOD } from "./gas-exchange.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

export const HUES = {
  cell: BLOOD.rich,
  plasma: BLOOD.plasma,
  wall: BLOOD.capillary,
  shared: "#8a8256",
  A: "#7a3fb8",
  B: "#0f8a74",
  D: "#d08a12",
  antibody: "#51688f",
  given: "#a3557c",
} as const;

/** A person's blood: the sugars its red cells have, and whether they have RhD. */
export interface Blood {
  readonly sugars: readonly ("A" | "B")[];
  readonly rhD: boolean;
}
export const TYPES = [
  "O-",
  "O+",
  "A-",
  "A+",
  "B-",
  "B+",
  "AB-",
  "AB+",
] as const;
export type BloodType = (typeof TYPES)[number];
export const bloodOf = (type: string): Blood => ({
  sugars: (["A", "B"] as const).filter((s) => type.includes(s)),
  rhD: type.endsWith("+"),
});

/**
 * The antibodies its plasma carries without its ever having been given
 * blood: against each of the two sugars it lacks, and never against RhD.
 */
export const plasmaOf = (b: Blood): ("A" | "B")[] =>
  (["A", "B"] as const).filter((s) => !b.sugars.includes(s));

// ----- Red cells ------------------------------------------------------------------

/** A red cell seen face on. */
export interface Disk {
  readonly at: Vec;
  readonly r: number;
  /** How far its chains of sugar are turned round it. */
  readonly turn?: number;
}

export const disks = (
  all: readonly Disk[],
  color: string = HUES.cell,
): Element[] =>
  all.length === 0
    ? []
    : [
        dots(
          all.map((c) => [...c.at, c.r] as const),
          color,
          { key: "body" },
        ),
        hoops(
          all.map((c) => [...c.at, c.r - 0.011] as const),
          darker(color, 0.17),
          0.022,
          { key: "edge" },
        ),
        dots(
          all.map((c) => [...c.at, 0.42 * c.r] as const),
          darker(color, 0.07),
          { key: "dip" },
        ),
      ];

/** How far from a cell's edge its chains of sugar reach. */
export const REACH = 0.17;
const CHAINS = 10;
/** The way out of each chain from its cell's middle. */
const chainTurn = (c: Disk, k: number): number =>
  ((k + 0.5) / CHAINS) * TAU + (c.turn ?? 0);
/** Which last sugar a chain has, if any: in turn where a cell has both. */
export const sugarOn = (b: Blood, k: number): "A" | "B" | undefined =>
  b.sugars.length === 0 ? undefined : b.sugars[k % b.sugars.length];

const square = (at: Vec, half: number, turn: number): Vec[] =>
  (
    [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ] as const
  ).map((p) => put(p, at, turn));

/** The stub of chain every red cell has, whatever its type. */
export const sharedSugars = (all: readonly Disk[], reach = REACH): Element[] =>
  all.length === 0
    ? []
    : [
        path(
          all.flatMap((c) =>
            Array.from({ length: CHAINS }, (_, k) => {
              const a = chainTurn(c, k);
              return P.polyline([
                spoke(c.at, c.r, a),
                spoke(c.at, c.r + 0.6 * reach, a),
              ]);
            }).flat(),
          ),
          {
            fill: null,
            stroke: HUES.shared,
            width: 0.28 * reach,
            cap: "round",
          },
        ),
      ];

/** Where a cell's last sugars of one kind are, and the way out of each. */
export const sugarsAt = (
  c: Disk,
  b: Blood,
  kind: "A" | "B",
  reach = REACH,
): Placing[] =>
  Array.from({ length: CHAINS }, (_, k) => k)
    .filter((k) => sugarOn(b, k) === kind)
    .map((k) => ({
      at: spoke(c.at, c.r + 0.78 * reach, chainTurn(c, k)),
      turn: chainTurn(c, k),
    }));

/** The last sugars of one kind on the cells, `size` from 0 to 1. */
export function lastSugars(
  all: readonly Disk[],
  b: Blood,
  kind: "A" | "B",
  size = 1,
  reach = REACH,
): Element[] {
  if (size < 0.02 || all.length === 0 || !b.sugars.includes(kind)) {
    return [];
  }
  const half = 0.29 * reach * size;
  const at = all.flatMap((c) => sugarsAt(c, b, kind, reach));
  return [
    kind === "A"
      ? facets(
          at.map((s) => square(s.at, half, s.turn)),
          HUES.A,
        )
      : dots(
          at.map((s) => [...s.at, 1.12 * half] as const),
          HUES.B,
        ),
  ];
}

/** RhD, a protein set through the membrane and not a sugar on it. */
export const rhD = (all: readonly Disk[], size = 1): Element[] =>
  size < 0.02 || all.length === 0
    ? []
    : [
        facets(
          all.flatMap((c) =>
            Array.from({ length: CHAINS / 2 }, (_, k) => {
              const a = chainTurn(c, 2 * k + 0.5);
              const at = spoke(c.at, c.r + 0.005, a);
              const w = 0.055 * size;
              const h = 0.085 * size;
              return (
                [
                  [-h, -0.6 * w],
                  [h, -w],
                  [h, w],
                  [-h, 0.6 * w],
                ] as const
              ).map((p) => put(p, at, a));
            }),
          ),
          HUES.D,
        ),
      ];

// ----- Antibodies ------------------------------------------------------------------------

/** An antibody, where its middle is and how it is turned. */
export interface Placing {
  readonly at: Vec;
  readonly turn: number;
}

/** How an IgM is made, in parts of its reach from its middle to its tips. */
const HUB = 0.07;
const FORK = 0.46;
/** How far each arm's tip is turned from its stem. */
const SPREAD = TAU / 24;

/** An IgM's ten tips, two to each of its five Ys in turn, as ways out. */
export const tipTurns = (turn: number): number[] =>
  Array.from({ length: 5 }, (_, k) => turn + (k / 5) * TAU).flatMap((a) => [
    a - SPREAD,
    a + SPREAD,
  ]);

/**
 * IgMs against one sugar, `reach` from the middle of one to its tips: five
 * Ys with their stems joined, and a cap in the sugar's color on each arm,
 * flat across its end for an A sugar and domed for a B.
 */
export function igms(
  all: readonly Placing[],
  against: "A" | "B",
  as: { readonly reach: number; readonly stem: string },
): Element[] {
  if (all.length === 0) {
    return [];
  }
  const K = as.reach;
  const chains: P.Path[] = [];
  const caps: Vec[][] = [];
  // Out along x from the arm's tip.
  const wide = 0.17;
  const cap: readonly Vec[] = [
    [-0.21, -wide],
    ...(against === "A"
      ? ([
          [0, -wide],
          [0, wide],
        ] as const)
      : Array.from({ length: 9 }, (_, k): Vec => {
          const [x, y] = spoke([0, 0], wide, (k / 8 - 0.5) * (TAU / 2));
          return [0.8 * (x - wide), y];
        })),
    [-0.21, wide],
  ];
  for (const o of all) {
    const tips = tipTurns(o.turn);
    const ways = tips.filter((_, k) => k % 2 === 0).map((a) => a + SPREAD);
    chains.push(
      P.polyline(
        ways.map((a) => spoke(o.at, HUB * K, a)),
        true,
      ),
    );
    ways.forEach((a, k) => {
      const fork = spoke(o.at, FORK * K, a);
      chains.push(P.polyline([spoke(o.at, HUB * K, a), fork]));
      for (const out of [tips[2 * k]!, tips[2 * k + 1]!]) {
        const tip = spoke(o.at, K, out);
        const way = libm.atan2(tip[1] - fork[1], tip[0] - fork[0]);
        chains.push(P.polyline([fork, mid(fork, tip, 0.7)]));
        caps.push(cap.map((p) => put(p, tip, way, K)));
      }
    });
  }
  return [
    path(chains.flat(), {
      fill: null,
      cap: "round",
      join: "round",
      stroke: as.stem,
      width: 0.13 * K,
      key: "chains",
    }),
    facets(caps, HUES[against], { key: "heads" }),
  ];
}

/** The end of an IgG's arm, cut to a V for RhD, in nanometers along x. */
const CUT: readonly Vec[] = [
  [1.1, -2.6],
  [1.1, -1.32],
  [-0.9, 0],
  [1.1, 1.32],
  [1.1, 2.6],
  [-2.6, 1.95],
  [-2.6, -1.95],
];

/** IgGs against RhD, each one Y `reach` tall, placed as Antibody places it. */
export function iggs(
  all: readonly Placing[],
  as: { readonly reach: number; readonly stem: string },
): Element[] {
  if (all.length === 0) {
    return [];
  }
  const K = as.reach / 11;
  const to = (p: Vec, o: Placing): Vec =>
    put([p[0] * K, p[1] * K], o.at, o.turn);
  const sites = sitesOf({ class: "IgG" });
  return [
    path(
      all.flatMap((o) =>
        sites.flatMap((s) =>
          P.polyline(
            [[0, -5.2] as const, [0, 0] as const, mid([0, 0], s.at, 0.8)].map(
              (p) => to(p, o),
            ),
          ),
        ),
      ),
      {
        fill: null,
        cap: "round",
        join: "round",
        stroke: as.stem,
        width: 2 * K,
        key: "chains",
      },
    ),
    facets(
      all.flatMap((o) =>
        sites.map((s) => CUT.map((p) => to(put(p, s.at, s.out), o))),
      ),
      HUES.D,
      { key: "heads" },
    ),
  ];
}
