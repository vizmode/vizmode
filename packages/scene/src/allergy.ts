/**
 * Allergy: a first meeting with an allergen, which is not felt and arms
 * the mast cells, and a second, which sets them off (notebooks/assets.md,
 * "what an allergy is"). The cells are ImmuneResponse's and the
 * antibodies Antibody's, an IgE's units drawn many times too large so
 * that what joins two of them is seen.
 */

import type { Unit } from "./antibody-draw.ts";
import { drawAntibody } from "./antibody-draw.ts";
import { PALETTE as ANTIBODY_COLORS } from "./antibody.ts";
import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  lighter,
  mid,
  parted,
  putAll,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { HUES as BLOOD } from "./gas-exchange.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { PALETTE as RESPONSE_COLORS } from "./immune-response.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `allergy` rests at. */
export const ALLERGY_STEPS = [
  "before the allergen has been met",
  "the first meeting: a B cell that fits it holds it, with a helper T cell",
  "that B cell's plasma cells making IgE",
  "the IgE on the mast cell, which is armed; nothing has been felt",
  "the second meeting: the allergen joins one IgE to the next",
  "the mast cell's granules let go, and the vessel widened and leaking",
] as const;
const LAST = ALLERGY_STEPS.length - 1;

export interface AllergyBuild {
  readonly allergy: number;
  readonly allergic: boolean;
  readonly outline?: string | undefined;
}

export const HUES = {
  mast: "#dcc4ea",
  mastNucleus: "#7a5aa6",
  granules: "#a0489a",
  histamine: "#c9357c",
  seats: "#5c4a8a",
  pollen: "#d8a31f",
  allergen: ANTIBODY_COLORS.antigen,
  site: ANTIBODY_COLORS.epitope,
  nose: "#efb9ab",
  noseNuclei: "#b9776b",
  tissue: BLOOD.fibers,
  fiber: BLOOD.fiber,
} as const;

// ----- Where things are ------------------------------------------------------------------

const HALF = 3.8;
const ROOF = 2.2;
const LINING = 0.42;
const AIR = 3.25;
const FLOOR = -2.95;
const VESSEL = -2.4;
const MAST: Vec = [1.45, -0.55];
const ROUND = 1.2;
/** Units of the drawing to an antibody's nanometer. */
const K = 0.046;
const STEM = 7.1 * K;
const SEATS = 7;
const seatTurn = (k: number): number => ((SEATS - 1) / 2 - k) * 0.42;
const seat = (k: number, out = 0): Vec =>
  spoke(MAST, ROUND + out, Math.PI / 2 + seatTurn(k));

const B_CELL: Vec = [-2.35, 0.55];
const PLASMA: readonly Vec[] = [
  [-2.75, 0.95],
  [-2.9, -0.3],
  [-1.75, 0.1],
];
const HELPER: Vec = [-2.95, -0.1];

// ----- What happens, and when ----------------------------------------------------------------

/** What an allergic body stands at; one that isn't makes nothing of it. */
const stands = (b: AllergyBuild): number => (b.allergic ? b.allergy : 0);

/** The IgE: where each is, on its way from a plasma cell to its seat. */
export function antibodiesAt(
  b: AllergyBuild,
): (Unit & { readonly seated: boolean })[] {
  const t = stands(b);
  return Array.from({ length: SEATS }, (_, k) => {
    const from = 1.72 + 0.1 * ((k * 3) % SEATS);
    const u = eased(t, from, from + 0.62);
    if (t <= from) {
      return undefined;
    }
    const out = PLASMA[k % PLASMA.length]!;
    const start: Vec = [out[0] + 0.45, out[1] + 0.12];
    const end = seat(k, STEM);
    const over: Vec = [
      lerp(start[0], end[0], 0.5),
      Math.max(start[1], end[1]) + 0.35 - 0.16 * k,
    ];
    return {
      at: mid(mid(start, over, u), mid(over, end, u), u),
      turn: seatTurn(k) + (1 - u) * (1.6 - 0.5 * k),
      seated: u === 1,
    };
  }).filter((x) => x !== undefined);
}

interface Grain {
  readonly at: Vec;
  readonly size: number;
}
/** The pollen on the lining, at the first meeting and the second. */
const grains = (b: AllergyBuild): Grain[] =>
  [0, 1]
    .flatMap((meeting) =>
      [-2.1, -0.2, 1.9].map((x, i): Grain => {
        const from = 3 * meeting + 0.04 + 0.07 * i;
        const down = eased(b.allergy, from, from + 0.35);
        const gone = meeting === 0 ? eased(b.allergy, 1.5, 1.9) : 0;
        return {
          at: [
            x + 0.3 * meeting + 0.5 * (1 - down),
            ROOF + LINING + 0.27 + 0.3 * (1 - down),
          ],
          size: b.allergy <= from ? 0 : Math.min(1, 6 * down) * (1 - gone),
        };
      }),
    )
    .filter((g) => g.size > 0.02);

/** Between which two IgE each allergen comes to rest. */
const BRIDGES = [0, 2, 4] as const;
const between = (k: number): Vec => {
  const a = (seatTurn(k) + seatTurn(k + 1)) / 2;
  return spoke(MAST, ROUND + STEM + 4.75 * K, Math.PI / 2 + a);
};
interface Allergen {
  readonly at: Vec;
  readonly size: number;
  readonly turn: number;
}
export function allergensAt(b: AllergyBuild): Allergen[] {
  const t = b.allergy;
  const out: Allergen[] = [];
  const come = (
    i: number,
    x: number,
    end: Vec,
    from: number,
    long: number,
    gone: number,
    turn: number,
  ): void => {
    const u = eased(t, from, from + long);
    const size = eased(t, from, from + 0.1) * (1 - gone);
    if (size > 0.02) {
      out.push({
        at: [lerp(x, end[0], u), lerp(ROOF + LINING + 0.1, end[1], u)],
        size,
        turn: turn + 2 * (1 - u) * (i % 2 === 0 ? 1 : -1),
      });
    }
  };
  // In the fork of the receptor that points up, the third of ten.
  const held: Vec = spoke(B_CELL, 0.72, (2 / 10) * TAU + 0.31);
  come(
    0,
    -2.05,
    held,
    0.35,
    0.5,
    b.allergic ? eased(t, 1.1, 1.4) : eased(t, 1.4, 1.9),
    0,
  );
  (
    [
      [-1.1, 1.5],
      [-0.35, 1.15],
      [0.5, 1.55],
      [1.8, 1.45],
    ] as const
  ).forEach(([x, y], i) => {
    come(
      i + 1,
      x + 0.2,
      [x, y],
      0.38 + 0.05 * i,
      0.5,
      eased(t, 1.35 + 0.08 * i, 1.75 + 0.08 * i),
      i,
    );
  });
  BRIDGES.forEach((k, i) => {
    const end: Vec = b.allergic
      ? between(k)
      : spoke(between(k), 0.35, Math.PI / 2);
    come(
      i + 5,
      [0.4, 1.6, 2.4][i]!,
      end,
      3.34 + 0.06 * i,
      0.5,
      0,
      (seatTurn(k) + seatTurn(k + 1)) / 2,
    );
  });
  (
    [
      [-1.6, 1.3],
      [-0.6, 1.5],
    ] as const
  ).forEach(([x, y], i) => {
    come(i + 8, x + 0.2, [x, y], 3.36 + 0.06 * i, 0.5, 0, i);
  });
  return out;
}

interface Granule {
  readonly at: Vec;
  readonly r: number;
}
const GRANULES: readonly Vec[] = (() => {
  const kept: Vec[] = [];
  for (let k = 0; kept.length < 46 && k < 900; k++) {
    const p = spoke(
      [0, 0],
      (ROUND - 0.13) * Math.sqrt(hashed(k, 61)),
      TAU * hashed(k, 62),
    );
    const clear = Math.hypot(p[0] + 0.1, p[1] + 0.12) > 0.52;
    if (
      clear &&
      kept.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.185)
    ) {
      kept.push(p);
    }
  }
  return kept;
})();
/** How far each granule has gone to the edge and emptied, 0 to 1. */
const letGo = (b: AllergyBuild, k: number): number =>
  k % 3 === 2
    ? 0
    : eased(
        stands(b),
        4.08 + 0.35 * hashed(k, 63),
        4.45 + 0.35 * hashed(k, 63),
      );
export const granulesAt = (b: AllergyBuild): Granule[] =>
  GRANULES.flatMap((p, k): Granule[] => {
    const u = letGo(b, k);
    const far = Math.hypot(p[0], p[1]);
    const out = lerp(far, ROUND, clamp(1.6 * u)) / far;
    const r = 0.075 * (1 - clamp((u - 0.55) / 0.45));
    return r < 0.004
      ? []
      : [{ at: [MAST[0] + p[0] * out, MAST[1] + p[1] * out], r }];
  });
/** The histamine each has let go. */
export const histamineAt = (b: AllergyBuild): Vec[] =>
  GRANULES.flatMap((p, k) => {
    const u = letGo(b, k);
    if (u < 0.6) {
      return [];
    }
    const way = libm.atan2(p[1], p[0]);
    const s = eased(stands(b), 4.3 + 0.35 * hashed(k, 63), 5);
    return [0, 1, 2].map((i) =>
      spoke(
        MAST,
        ROUND + lerp(0.02, 0.12 + 0.62 * hashed(3 * k + i, 64), s),
        way + (0.1 + 0.3 * s) * (hashed(3 * k + i, 65) - 0.5) * 2,
      ),
    );
  }).filter(([x, y]) => x < HALF - 0.1 && y > VESSEL + 0.1);

// ----- Drawn --------------------------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}
const slab = (x0: number, x1: number, y0: number, y1: number): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const cell = (at: Vec, r: number, turn = 0): Vec[] =>
  putAll(roundOutline(r, r * 0.94, 0.05, 32), at, turn);

/** A grain, spiny as ragweed's and many others' are. */
const grain = (g: Grain): Vec[] =>
  Array.from({ length: 48 }, (_, i) =>
    spoke(g.at, g.size * (i % 4 === 0 ? 0.3 : 0.235), (i / 48) * TAU),
  );

function drawing(b: AllergyBuild): Drawing {
  const t = stands(b);
  const c = RESPONSE_COLORS;
  const swell = eased(t, 4.45, 4.95);
  const wide = lerp(0.2, 0.37, swell);
  const gap = 0.07 * swell;
  const grown = eased(t, 1.45, 1.85);
  const split = clamp((t - 1.1) / 0.5);
  const made =
    t < 1.1 ? [B_CELL] : PLASMA.map((_, k) => parted(k, B_CELL, PLASMA, split));
  const bodies = made.map((at, i) => cell(at, lerp(0.5, 0.46, split), i * 1.3));
  const nuclei = made.map((at): [number, number, number] => [
    at[0] - 0.16 * grown,
    at[1] + 0.07 * grown,
    lerp(0.32, 0.21, grown),
  ]);
  const feet = made.flatMap((at) =>
    Array.from({ length: 10 }, (_, k) => ({ at, a: (k / 10) * TAU + 0.31 })),
  );
  const helper = eased(t, 0.5, 0.9) * (1 - eased(t, 1.1, 1.4));
  const ige = antibodiesAt(b);
  const all = allergensAt(b);
  const pollen = grains(b);
  const granules = granulesAt(b);
  const histamine = histamineAt(b);
  const cells = 12;
  const roof = Array.from({ length: cells }, (_, i): [number, number] => [
    lerp(-HALF, HALF, i / cells),
    lerp(-HALF, HALF, (i + 1) / cells),
  ]);
  const walls = Array.from({ length: 6 }, (_, i): [number, number] => [
    lerp(-HALF, HALF, i / 6) + (i === 0 ? 0 : gap),
    lerp(-HALF, HALF, (i + 1) / 6) - (i === 5 ? 0 : gap),
  ]);
  const leaks =
    swell === 0
      ? []
      : Array.from({ length: 22 }, (_, i): [number, number, number] => {
          const x = lerp(-HALF, HALF, (1 + (i % 5)) / 6);
          const far = hashed(i, 71);
          return [
            x + 0.75 * swell * far * (hashed(i, 72) - 0.5),
            VESSEL + wide + 0.06 + swell * far * 0.75,
            0.05,
          ];
        });
  const fibers = [-1.75, -0.95, -0.1, 0.8, 1.65].map((y, n) =>
    Array.from({ length: 15 }, (_, i): Vec => {
      const x = lerp(-HALF, HALF, i / 14);
      return [x, y + 0.07 * libm.sin(1.5 * x + 2 * n)];
    }),
  );
  const anchorOf = (key: string, p: Vec | undefined): Record<string, Vec> =>
    p === undefined ? {} : { [key]: p };
  const bridge = all.toSorted(
    (p, q) =>
      Math.hypot(p.at[0] - MAST[0], p.at[1] - MAST[1]) -
      Math.hypot(q.at[0] - MAST[0], q.at[1] - MAST[1]),
  );
  return {
    els: [
      ...part("tissue", [
        facets([slab(-HALF, HALF, FLOOR, ROOF)], HUES.tissue, { key: "bed" }),
        strokes(fibers, HUES.fiber, 0.025),
      ]),
      ...part("lining", [
        soft(
          roof.map(([a, z]) =>
            putAll(
              roundOutline((z - a) / 2 - 0.015, LINING / 2, 0.75, 24),
              [(a + z) / 2, ROOF + LINING / 2],
              0,
            ),
          ),
          HUES.nose,
        ),
        dots(
          roof.map(([a, z]) => [(a + z) / 2, ROOF + 0.17, 0.085] as const),
          HUES.noseNuclei,
          { key: "nuclei" },
        ),
      ]),
      ...part("vessel", [
        facets(
          [slab(-HALF, HALF, VESSEL - wide, VESSEL + wide)],
          BLOOD.plasma,
          { key: "plasma" },
        ),
        soft(
          Array.from({ length: 7 }, (_, i) =>
            putAll(
              roundOutline(0.2, 0.09, 0.2, 20),
              [-3.3 + 1.1 * i, VESSEL + 0.06 * (i % 2 === 0 ? 1 : -1)],
              0.3 * (hashed(i, 73) - 0.5),
            ),
          ),
          BLOOD.rich,
          { key: "cells" },
        ),
        facets(
          walls.flatMap(([a, z]) => [
            slab(a, z, VESSEL + wide, VESSEL + wide + 0.08),
            slab(a, z, VESSEL - wide - 0.08, VESSEL - wide),
          ]),
          BLOOD.capillary,
          { key: "wall" },
        ),
      ]),
      ...(leaks.length === 0
        ? []
        : part("leakedFluid", [dots(leaks, darker(BLOOD.plasma, 0.16))])),
      ...(pollen.length === 0
        ? []
        : part("pollen", [
            facets(pollen.map(grain), HUES.pollen),
            dots(
              pollen.map((g) => [...g.at, 0.15 * g.size] as const),
              lighter(HUES.pollen, 0.09),
              { key: "middle" },
            ),
          ])),
      ...(helper < 0.02
        ? []
        : part("helperTCell", [
            soft(
              [cell(mid([-HALF - 0.6, -0.3], HELPER, helper), 0.46)],
              c.helperTCell,
              { key: "body" },
            ),
            dots(
              [[...mid([-HALF - 0.6, -0.3], HELPER, helper), 0.3] as const],
              c.tNucleus,
            ),
          ])),
      ...part(t < 1.45 ? "bCell" : "plasmaCells", [
        ...(grown > 0.9
          ? []
          : [
              strokes(
                feet.flatMap(({ at, a }) => {
                  const foot = spoke(at, 0.47, a);
                  const fork = spoke(at, 0.58, a);
                  return [
                    [foot, fork, spoke(fork, 0.1, a + 0.6)],
                    [fork, spoke(fork, 0.1, a - 0.6)],
                  ];
                }),
                c.receptors,
                0.035 * (1 - grown) + 0.004,
                { key: "receptors", cap: "round" },
              ),
            ]),
        soft(bodies, mix(c.bCells, c.plasmaCells, grown), { key: "body" }),
        dots(nuclei, mix(c.bNuclei, c.plasmaNuclei, grown), { key: "nucleus" }),
      ]),
      ...part("mastCell", [
        soft(
          [putAll(roundOutline(ROUND, ROUND, 0.02, 48), MAST, 0)],
          HUES.mast,
          { key: "body" },
        ),
        soft(
          [
            putAll(
              roundOutline(0.42, 0.36, 0.08, 28),
              [MAST[0] - 0.1, MAST[1] - 0.12],
              0.3,
            ),
          ],
          HUES.mastNucleus,
          { key: "nucleus" },
        ),
      ]),
      ...part("granules", [
        dots(
          granules.map((g) => [...g.at, g.r] as const),
          HUES.granules,
        ),
      ]),
      ...part("receptors", [
        strokes(
          Array.from({ length: SEATS }, (_, k) => [
            seat(k, -0.1),
            seat(k, 0.05),
          ]),
          HUES.seats,
          0.15,
          { cap: "round" },
        ),
      ]),
      ...(ige.length === 0
        ? []
        : part(
            "antibodies",
            drawAntibody(
              { class: "IgE", colors: ANTIBODY_COLORS },
              {
                units: ige.map(({ at, turn }) => ({
                  at: [at[0] / K, at[1] / K] as Vec,
                  turn,
                })),
                scale: K,
              },
            ).els,
          )),
      ...(all.length === 0
        ? []
        : part("allergen", [
            soft(
              all.map((a) =>
                putAll(
                  roundOutline(0.13 * a.size, 0.11 * a.size, 0.14, 24),
                  a.at,
                  a.turn,
                ),
              ),
              HUES.allergen,
            ),
            dots(
              all.flatMap((a) =>
                [0, Math.PI].map(
                  (w) =>
                    [
                      ...spoke(a.at, 0.115 * a.size, a.turn + w),
                      0.042 * a.size,
                    ] as const,
                ),
              ),
              HUES.site,
              { key: "sites" },
            ),
          ])),
      ...(histamine.length === 0
        ? []
        : part("histamine", [
            dots(
              histamine.map((p) => [...p, 0.034] as const),
              HUES.histamine,
            ),
          ])),
    ],
    anchors: {
      mastCell: [MAST[0] - 0.1, MAST[1] - 0.12],
      lining: [0.95, ROOF + LINING / 2],
      vessel: [-1.6, VESSEL],
      // Open tissue, clear of every cell and of what leaks.
      tissue: [-2, -1.05],
      receptors: seat(SEATS - 1),
      ...anchorOf(
        "granules",
        granules.find((g) => g.at[0] > MAST[0] + 0.4)?.at,
      ),
      ...anchorOf(t < 1.45 ? "bCell" : "plasmaCells", made[0]),
      ...anchorOf("antibodies", ige.find((a) => a.seated)?.at ?? ige[0]?.at),
      ...anchorOf("allergen", (b.allergy > 3 ? bridge[0] : all[0])?.at),
      ...anchorOf("pollen", pollen[1]?.at ?? pollen[0]?.at),
      ...anchorOf("histamine", histamine.toSorted((p, q) => q[0] - p[0])[4]),
    },
  };
}

// ----- The component ----------------------------------------------------------------------------

const props = z.object({
  /** An allergy by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 met, 2 the IgE made, 3 the mast cell armed, 4 met again, 5 set off. */
  allergy: z.number().default(0),
  /** False for a body that makes no IgE to it: nothing happens either time. */
  allergic: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): AllergyBuild {
  if (p.allergy < 0 || p.allergy > LAST) {
    throw new RenderError(
      `"allergy" counts the steps from before the first meeting to the second one's end, from 0 to ${LAST}, not ${p.allergy}`,
      "allergy",
    );
  }
  return {
    allergy: p.allergy,
    allergic: p.allergic,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const allergyBuild = (given: Record<string, unknown>): AllergyBuild =>
  buildOf(props.parse(given));
export const drawAllergy = (b: AllergyBuild): Element[] => drawing(b).els;
export const allergyAnchors = (
  b: AllergyBuild,
): Readonly<Record<string, Vec>> => drawing(b).anchors;

function absentOf(b: AllergyBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const not = `with "allergic": false none is made`;
  const why: Readonly<Record<string, string>> = {
    pollen: `there is none at this count: it lands at "allergy" 1 and again at 4`,
    allergen: `there is none at this count: it comes at "allergy" 1 and again at 4`,
    helperTCell: b.allergic
      ? `it comes at the first meeting: "allergy" 1`
      : `with "allergic": false it isn't called`,
    bCell: `it has become plasma cells at this count: it is drawn up to "allergy" 1`,
    plasmaCells: b.allergic
      ? `the B cell has not become them at this count: they are drawn from "allergy" 2`
      : not,
    antibodies: b.allergic
      ? `none is made at this count: they are drawn from "allergy" 2`
      : not,
    histamine: b.allergic
      ? `the mast cell has let none go at this count: it does at "allergy" 5`
      : `with "allergic": false the mast cell lets none go`,
    leakedFluid: b.allergic
      ? `the vessel isn't leaking at this count: it does at "allergy" 5`
      : `with "allergic": false the vessel doesn't leak`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Allergy = component({
  describe:
    "What an allergy is: a first meeting that isn't felt and arms a mast cell, and a second that sets it off.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "allergy", trueColor: true, scaleWidth: true },
        lined(drawAllergy(b), b.outline, ["tissue", "lining"], ["body"]),
      ),
    ];
  },
  anchors: (p: Props) => allergyAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [-HALF, FLOOR, HALF, AIR] as const,
});
