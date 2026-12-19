/**
 * Immunotherapy: a cancer cell that a killer T cell has found, and the
 * brake that stops it (notebooks/assets.md, "how a cancer grows and
 * spreads"). The T cell, its receptors, and the molecules that hold up
 * peptides to it are KillerTCell's, in its colors; the cancer cell is
 * Cancer's.
 *
 * `free` counts it: the T cell come, its receptors fitting a peptide
 * changed as the cell's genes are; PD-L1 on the cancer cell holding PD-1
 * on the T cell, its brake; antibodies over the PD-1, which let it go;
 * the T cell killing the cell; the cell in pieces. The T cell was there
 * all along. The drug is for it, and does nothing to the cancer cell.
 */

import { sitesOf } from "./antibody-draw.ts";
import { HUES as BLOOD } from "./blood-group.ts";
import { lined, part } from "./cell-draw.ts";
import {
  DEG,
  TAU,
  add,
  dots,
  facets,
  mid,
  putAll,
  rings,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { BODY, CHANGES, markAt, marks } from "./cell-pack.ts";
import type { Core } from "./cell-pack.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as KILLER } from "./killer-cell.ts";
import { CUP, FORK, POINT, ROUNDED } from "./killer-draw.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `free` rests at. */
export const FREE_STEPS = [
  "a killer T cell has found the cancer cell: its receptors fit a changed peptide held up on it",
  "PD-L1 on the cancer cell holds PD-1 on the T cell, its brake, and it does nothing",
  "antibodies, the drug, cover the PD-1, and PD-L1 has nothing to hold",
  "the brake off, the T cell lets its granules go, and granzymes are in by the pores",
  "the cancer cell dying in pieces, and the T cell leaving, unharmed",
] as const;
const LAST = FREE_STEPS.length - 1;

export interface FreeBuild {
  readonly free: number;
  readonly outline?: string | undefined;
}

const HUE = {
  ...KILLER,
  cancer: BODY.cancer,
  cancerMembrane: BODY.membrane,
  changed: CHANGES[3],
  pd1: "#c2452d",
  pdl1: "#a8407f",
  antibody: BLOOD.antibody,
} as const;

// ----- The course of it ---------------------------------------------------------------------------

/** How far the PD-L1 is out on the cancer cell, and how far it holds the brake. */
const shownAt = (t: number): number => eased(t, 0.1, 0.55);
export const brakedAt = (t: number): number =>
  eased(t, 0.6, 0.95) * (1 - eased(t, 1.45, 1.75));
/** How many of the PD-1 an antibody covers, 0 to 1. */
export const coveredAt = (t: number): number => eased(t, 1.2, 1.95);
/** How far the T cell has let its granules go: not with its brake held. */
export const killsAt = (t: number): number => eased(t, 2.2, 2.9);
const leavesAt = (t: number): number => eased(t, 3.45, 4);

// ----- Where things are -----------------------------------------------------------------------------

const R_T = 1.3;
const R_C = 1.62;
/** The gap between the two where they are pressed together, and its sides. */
const GAP_TOP = 0.45;
const GAP_LOW = -0.45;
const T_AT: Vec = [0, GAP_TOP + 1];
const C_AT: Vec = [0, GAP_LOW - 1.32];
/** How tall a molecule stands: two that meet cross the gap. */
const TALL = (GAP_TOP - GAP_LOW) / 2;

/** A round cell pressed flat on one side, `flat` from its middle. */
function pressed(r: number, flat: number, way: 1 | -1, n = 96): Vec[] {
  return roundOutline(r, r, 0.35, n).map(([x, y]): Vec => {
    const up = way * y;
    if (up <= 0) {
      return [x, y];
    }
    const level = up / libm.pow(1 + libm.pow(up / flat, 9), 1 / 9);
    return [x * (1 + 0.04 * clamp(up / r)), way * level];
  });
}
const tAt = (t: number): Vec =>
  add(T_AT, [0.35 * leavesAt(t), 0.3 * leavesAt(t)]);

/** Along the gap: the receptors' places, then the brakes'. */
const RECEPTORS = [-0.27, 0.27] as const;
const BRAKES = [-0.8, 0.8] as const;
/** Brakes and receptors round the rest of the T cell, degrees. */
const ROUND_PD1 = [150, 78, 12] as const;
const ROUND_TCR = [172, 114, 46] as const;
/** What the cancer cell holds up round the rest of it: its own, mostly. */
const ROUND_MHC = [
  { a: 148, changed: false },
  { a: 184, changed: false },
  { a: 222, changed: true },
  { a: 258, changed: false },
  { a: 296, changed: false },
  { a: 334, changed: false },
  { a: 10, changed: true },
] as const;
const ROUND_PDL1 = [166, 204, 278, 352, 28] as const;

interface Foot {
  readonly at: Vec;
  readonly turn: number;
}
const stand = (
  shape: readonly (readonly Vec[])[],
  feet: readonly Foot[],
  tall = TALL,
): Vec[][] =>
  feet.flatMap((f) => shape.map((l) => putAll([...l], f.at, f.turn, tall)));
const around = (c: Vec, r: number, a: number): Foot => ({
  at: spoke(c, r, a * DEG),
  turn: a * DEG - TAU / 4,
});

/** PD-1, a stalk with a socket, and PD-L1, a stalk with the knob that fits it. */
const SOCKET: readonly (readonly Vec[])[] = [
  [
    [0, 0],
    [0, 0.46],
  ],
  [
    [-0.3, 1.02],
    [-0.28, 0.62],
    [0, 0.46],
    [0.28, 0.62],
    [0.3, 1.02],
  ],
];
const STALK: readonly (readonly Vec[])[] = [
  [
    [0, 0],
    [0, 0.8],
  ],
];
const KNOB: readonly Vec[] = roundOutline(0.2, 0.26, 0, 14).map(
  ([x, y]): Vec => [x, y + 0.98],
);

/** An antibody, one arm's tip on a place and its stem away from it. */
const ARMS = sitesOf({ class: "IgG" });
const SMALL = 0.075;
function antibody(tip: Vec, way: number): { chain: Vec[][]; heads: Vec[][] } {
  // Its first arm along `way`, from the fork to the tip.
  const turn = way - ARMS[0]!.out;
  const at0 = putAll([ARMS[0]!.at], [0, 0], turn, SMALL)[0]!;
  const at: Vec = [tip[0] - at0[0], tip[1] - at0[1]];
  const to = (pts: readonly Vec[]): Vec[] => putAll(pts, at, turn, SMALL);
  return {
    chain: ARMS.map((s) =>
      to([
        [0, -5],
        [0, 0],
        [s.at[0] * 0.86, s.at[1] * 0.86],
      ]),
    ),
    heads: ARMS.map((s) =>
      to(
        putAll(
          [
            [-2.5, -1.35],
            [0.2, -1.35],
            [0.2, 1.35],
            [-2.5, 1.35],
          ],
          s.at,
          s.out,
        ),
      ),
    ),
  };
}

const GRANULES: readonly Vec[] = [
  [-0.6, 0.62],
  [-0.24, 0.86],
  [0.24, 0.86],
  [0.64, 0.6],
  [-0.88, 0.2],
  [0.9, 0.12],
  [0.02, 1.08],
];
const GATHERED: readonly Vec[] = [
  [-0.54, -0.78],
  [-0.18, -0.82],
  [0.18, -0.82],
  [0.54, -0.78],
  [-0.86, -0.46],
  [0.88, -0.44],
  [0.02, 1.08],
];
const OPENED = 4;
const PORES = [0, -0.53, 0.53] as const;
/** What the cancer cell breaks into. */
const PIECES: readonly (readonly [number, number, number])[] = [
  [-1.12, -0.96, 0.42],
  [-1.25, -1.82, 0.38],
  [-0.46, -2.42, 0.44],
  [0.48, -2.5, 0.36],
  [1.2, -2.0, 0.42],
  [1.28, -1.14, 0.38],
  [0.0, -1.5, 0.56],
  [0.36, -0.62, 0.3],
];
const C_NUCLEUS: Vec = [0.12, -2.2];
const NUCLEUS_R = 0.6;

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

function drawing(b: FreeBuild): Drawing {
  const t = b.free;
  const braked = brakedAt(t);
  const covered = coveredAt(t);
  const shown = shownAt(t);
  const kills = killsAt(t);
  const away = leavesAt(t);
  const T = tAt(t);
  const pen = { cap: "round", join: "round" } as const;

  // ----- The two cells.
  const shrunk = lerp(1, 0.84, eased(t, 2.9, 3.3));
  const killer = pressed(R_T, lerp(1, 1.28, away), -1).map((p) => add(p, T));
  const cell = pressed(R_C * shrunk, 1.32, 1).map((p) =>
    add(p, [C_AT[0], GAP_LOW - 1.32 * shrunk]),
  );
  const burst = PIECES.map(([x, y, r], k) => {
    const u = eased(t, 3.12 + 0.03 * k, 3.6 + 0.03 * k);
    const from: Vec = mid(C_AT, [x, y], 0.72);
    return { at: mid(from, [x, y], u), r: r * lerp(0.55, 1, u), u };
  }).filter((p) => p.u > 0.02);
  const whole = 1 - eased(t, 3.35, 3.6);

  // ----- What stands on them.
  const low = (x: number): Foot => ({ at: [x, GAP_LOW], turn: 0 });
  const high = (x: number): Foot => ({
    at: [x + T[0] - T_AT[0], T[1] - T_AT[1] + GAP_TOP],
    turn: Math.PI,
  });
  const held = whole > 0.5;
  const c0: Vec = [C_AT[0], GAP_LOW - 1.32 * shrunk];
  const mhc = [
    ...RECEPTORS.map((x) => ({ ...low(x), changed: true })),
    ...ROUND_MHC.map((m) => ({
      ...around(c0, R_C * shrunk, m.a),
      changed: m.changed,
    })),
  ];
  const knobs: Foot[] = [
    ...BRAKES.map(low),
    ...ROUND_PDL1.map((a) => around(c0, R_C * shrunk, a)),
  ];
  // It stands back from a brake it can't hold.
  const reach = (i: number): number =>
    i < BRAKES.length
      ? TALL * lerp(0.62, 1, braked) * shown
      : 0.85 * TALL * shown;
  const pd1: Foot[] = [
    ...BRAKES.map(high),
    ...ROUND_PD1.map((a) => around(T, R_T, a)),
  ];
  const tcr: Foot[] = [
    ...RECEPTORS.map(high),
    ...ROUND_TCR.map((a) => around(T, R_T, a)),
  ];

  // ----- The antibodies: on the brakes, and some not yet on any.
  const tips = pd1.map((f, i) => ({
    tip: add(f.at, spoke([0, 0], 0.62 * TALL, f.turn + TAU / 4)),
    // Beside a brake in the gap there is room only from the side.
    way:
      i < BRAKES.length ? (i === 0 ? 1 : Math.PI - 1) : f.turn - TAU / 4 + 0.3,
    i,
  }));
  const bodies = tips.map(({ tip, way, i }) => {
    const u = eased(covered, 0.08 * i, 0.6 + 0.08 * i);
    const far: Vec = add(tip, spoke([0, 0], 1.1, way + Math.PI));
    return { ...antibody(mid(far, tip, u), way), u };
  });
  const ys = bodies.filter((a) => a.u > 0.04);

  // ----- Its granules, and what they hold.
  const gathers = kills * (1 - away);
  const opens = eased(t, 2.45, 2.85);
  const granules = GRANULES.flatMap((g, i): [number, number, number][] => {
    const r = 0.1 * (i < OPENED ? 1 - opens : 1);
    const p = add(T, mid(g, GATHERED[i]!, gathers));
    return r < 0.01 ? [] : [[...p, r]];
  });
  const granzymes = Array.from(
    { length: 16 },
    (_, i): [number, number, number] | undefined => {
      const out = eased(t, 2.5 + 0.012 * i, 2.75 + 0.012 * i);
      const goes = eased(t, 2.72 + 0.012 * i, 3);
      const stays = i % 4 === 3;
      const gate = PORES[i % PORES.length]!;
      const from: Vec = [GATHERED[i % OPENED]![0], GAP_TOP + 0.1];
      const gap: Vec = [
        gate + 0.12 * (hashed(i, 3) - 0.5),
        -0.2 + 0.4 * hashed(i, 4),
      ];
      const within: Vec = [
        gate + 0.9 * (hashed(i, 5) - 0.45),
        GAP_LOW - 0.16 - 0.75 * hashed(i, 6),
      ];
      const p = mid(mid(from, gap, out), within, stays ? 0 : goes);
      const r = 0.045 * clamp(out * 3) * (1 - eased(t, 3.1, 3.4));
      return r < 0.004 ? undefined : [...p, r];
    },
  ).filter((p) => p !== undefined);
  const pores = eased(t, 2.55, 2.8) * (1 - eased(t, 3.1, 3.3));

  // ----- What is in the cancer cell.
  const nucleus: Core = {
    at: add(C_NUCLEUS, [0, 0.1 * (1 - shrunk)]),
    r: NUCLEUS_R * shrunk,
    changes: 4,
  };
  const killerCore: Vec = add(T, [0, 0.12]);
  const changedHere = mhc.filter((m) => m.changed);
  const ownHere = mhc.filter((m) => !m.changed);
  const firstY = ys.find((a) => a.u > 0.9) ?? ys[0];
  return {
    els: [
      ...(whole < 0.02
        ? []
        : part(
            "cancerCell",
            [
              soft([cell], HUE.cancer, { key: "body" }),
              rings([cell], HUE.cancerMembrane, 0.045, { key: "membrane" }),
              dots([[...nucleus.at, nucleus.r] as const], BODY.nucleus, {
                key: "nucleus",
              }),
            ],
            whole,
          )),
      ...(whole < 0.02 ? [] : part("changes", marks([nucleus], 0.2), whole)),
      ...(burst.length === 0
        ? []
        : part("pieces", [
            dots(
              burst.map((p) => [...p.at, p.r] as const),
              HUE.cancer,
              { key: "bodies" },
            ),
            rings(
              burst.map((p) =>
                Array.from({ length: 20 }, (_, k) =>
                  spoke(p.at, p.r, (k / 20) * TAU),
                ),
              ),
              HUE.cancerMembrane,
              0.035,
              { key: "membranes" },
            ),
            dots(
              burst
                .filter((_, k) => k % 3 !== 1)
                .map((p) => [...p.at, 0.48 * p.r] as const),
              BODY.chromosomes,
              { key: "chromatin" },
            ),
          ])),
      ...(held
        ? [
            ...part("mhc", [strokes(stand(CUP, mhc), HUE.mhc, 0.045, pen)]),
            ...part("ownPeptides", [
              soft(stand([ROUNDED], ownHere), HUE.ownPeptides),
            ]),
            ...part("changedPeptides", [
              facets(stand([POINT], changedHere), HUE.changed),
            ]),
            ...(shown < 0.05
              ? []
              : part("pdl1", [
                  strokes(
                    knobs.flatMap((f, i) => stand(STALK, [f], reach(i))),
                    HUE.pdl1,
                    0.05,
                    pen,
                  ),
                  soft(
                    knobs.flatMap((f, i) => stand([KNOB], [f], reach(i))),
                    HUE.pdl1,
                    { key: "knobs" },
                  ),
                ])),
          ]
        : []),
      ...part("receptors", [
        strokes(stand(FORK, tcr), HUE.receptors, 0.05, pen),
      ]),
      ...part("pd1", [strokes(stand(SOCKET, pd1), HUE.pd1, 0.055, pen)]),
      ...part("killerTCell", [
        soft([killer], HUE.killerTCell, { key: "body" }),
        dots([[...killerCore, 0.6] as const], HUE.killerNucleus, {
          key: "nucleus",
        }),
      ]),
      ...part("granules", [
        dots(granules, HUE.granules),
        dots(
          granules.map(([x, y, r]) => [x, y, 0.45 * r] as const),
          HUE.granzymes,
        ),
      ]),
      ...(ys.length === 0
        ? []
        : part(
            "antibodies",
            [
              strokes(
                ys.flatMap((a) => a.chain),
                HUE.antibody,
                0.075,
                { key: "chains", ...pen },
              ),
              facets(
                ys.flatMap((a) => a.heads),
                HUE.antibody,
                { key: "heads" },
              ),
            ],
            eased(t, 1.2, 1.4),
          )),
      ...(pores < 0.05
        ? []
        : part("perforin", [
            strokes(
              PORES.flatMap((x) =>
                [-1, 1].map((s): Vec[] => [
                  [x + s * 0.075, GAP_LOW + 0.1 * pores],
                  [x + s * 0.075, GAP_LOW - 0.13 * pores],
                ]),
              ),
              HUE.perforin,
              0.045,
              pen,
            ),
          ])),
      ...(granzymes.length === 0
        ? []
        : part("granzymes", [dots(granzymes, HUE.granzymes)])),
    ],
    anchors: {
      killerTCell: add(T, [0, 0.12]),
      receptors: add(tcr[4]!.at, spoke([0, 0], 0.3, tcr[4]!.turn + TAU / 4)),
      pd1: add(pd1[3]!.at, spoke([0, 0], 0.3, pd1[3]!.turn + TAU / 4)),
      ...(granules.length === 0
        ? {}
        : { granules: [granules.at(-1)![0], granules.at(-1)![1]] as Vec }),
      ...(whole < 0.02
        ? {}
        : { cancerCell: add(c0, [-0.95, 0.1]), changes: markAt(nucleus, 0) }),
      ...(burst.length === 0 ? {} : { pieces: burst[0]!.at }),
      ...(held
        ? {
            mhc: add(mhc[5]!.at, spoke([0, 0], 0.12, mhc[5]!.turn + TAU / 4)),
            ownPeptides: add(
              mhc[3]!.at,
              spoke([0, 0], 0.34, mhc[3]!.turn + TAU / 4),
            ),
            changedPeptides: [RECEPTORS[0], GAP_LOW + 0.4] as Vec,
            ...(shown < 0.05
              ? {}
              : {
                  pdl1: add(
                    knobs[3]!.at,
                    spoke([0, 0], 0.36, knobs[3]!.turn + TAU / 4),
                  ),
                }),
          }
        : {}),
      ...(firstY === undefined ? {} : { antibodies: firstY.chain[0]![1]! }),
      ...(pores < 0.05 ? {} : { perforin: [PORES[0], GAP_LOW] as Vec }),
      ...(granzymes.length === 0
        ? {}
        : { granzymes: [granzymes[0]![0], granzymes[0]![1]] as Vec }),
    },
  };
}

// ----- The component ------------------------------------------------------------------------------------

const props = z.object({
  /** A treatment by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 the T cell's brake held, 2 the drug over it, 3 the T cell killing, 4 the cancer cell in pieces. */
  free: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): FreeBuild {
  if (p.free < 0 || p.free > LAST) {
    throw new RenderError(
      `"free" counts the steps from a T cell that has found a cancer cell to the cell in pieces, from 0 to ${LAST}, not ${p.free}`,
      "free",
    );
  }
  return {
    free: p.free,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const freeBuild = (given: Record<string, unknown>): FreeBuild =>
  buildOf(props.parse(given));
/** It is laid out with the T cell over the cancer cell, and drawn on its side. */
const ON_SIDE = 90;
export const drawFree = (b: FreeBuild): Element[] => drawing(b).els;
export const freeAnchors = (b: FreeBuild): Readonly<Record<string, Vec>> =>
  Object.fromEntries(
    Object.entries(drawing(b).anchors).map(([k, [x, y]]) => [k, [-y, x]]),
  );

function absentOf(b: FreeBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const gone = `the cancer cell is in pieces at this count: it is whole to "free" 3.3`;
  const why: Readonly<Record<string, string>> = {
    cancerCell: gone,
    changes: gone,
    mhc: gone,
    ownPeptides: gone,
    changedPeptides: gone,
    pdl1:
      b.free > 3 ? gone : `the cancer cell puts it out from "free" 0.2 to 0.6`,
    antibodies: `the drug comes from "free" 1.2`,
    perforin: `the pores are there from "free" 2.6 to 3.2`,
    granzymes: `they go in by the pores from "free" 2.5 to 3.4`,
    pieces: `the cancer cell breaks up from "free" 3 to 4`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Immunotherapy = component({
  describe:
    "How a checkpoint inhibitor works: a killer T cell that has found a cancer cell is stopped by its brake, PD-1, which the cancer's PD-L1 holds; antibodies cover the brake, and the T cell kills.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        {
          key: "immunotherapy",
          trueColor: true,
          scaleWidth: true,
          rotate: ON_SIDE,
        },
        lined(drawFree(b), b.outline, ["killerTCell", "cancerCell"], ["body"]),
      ),
    ];
  },
  anchors: (p: Props) => freeAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [-3.85, -2.3, 3.9, 2.8] as const,
});
