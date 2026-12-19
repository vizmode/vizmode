/**
 * Antibiotic: why an antibiotic kills a bacterium and does nothing to a
 * virus (notebooks/assets.md, "why antibiotics kill bacteria and not
 * viruses"). The bacterium is E. coli as Cell draws it, and the virus an
 * adenovirus, one of the viruses of colds, as Virus draws it, their parts
 * kept. A penicillin stops the wall being built, so it gives way and the
 * cell bursts; a tetracycline sits on the ribosomes, so no protein is
 * made. The virus has no wall and no ribosomes of its own, so there is
 * nothing in it for either to act on.
 */

import { cellBuild, drawCell } from "./cell.ts";
import { lined, part } from "./cell-draw.ts";
import { darker, dots, rodOutline, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";
import { drawVirus, virusBounds, virusBuild } from "./virus.ts";

/** The places `act` rests at. */
export const ACT_STEPS = [
  "a bacterium, and a virus beside it",
  "the antibiotic comes to both",
  "it binds what it acts on, in the bacterium only",
  "the bacterium fails: its wall gives way, or it makes no protein",
  "the bacterium bursts, or can't grow; the virus is as it was",
] as const;
const LAST = ACT_STEPS.length - 1;

/** Which antibiotic: one that stops the wall, or one on the ribosomes. */
export const DRUGS = ["penicillin", "tetracycline"] as const;
export type Drug = (typeof DRUGS)[number];

export interface AntibioticBuild {
  readonly act: number;
  readonly drug: Drug;
  readonly outline?: string | undefined;
}

// ----- The bacterium, as Cell draws E. coli -----------------------------------------------

/** Where the bacterium is, turned to swim left so its flagella trail clear. */
const CELL_AT: Vec = [0.1, 0.05];
const CELL_K = 0.9;
const E_COLI = cellBuild({ form: "rod", size: 2, width: 0.42 });
const C = E_COLI.colors;
const R = E_COLI.width;
/** How far in its wall stands, as rodCell lays its layers. */
const OUTER = E_COLI.envelope.outerMembrane ? 0.022 : 0;
const WALL = E_COLI.envelope.wall * 2;
const WALL_AT = OUTER + 0.007 + WALL / 2;
const RING = rodOutline(1, R, 0, 0, WALL_AT)[0]!;
/** Where the wall gives way, as shares of the way round it. */
const GAPS = [0.08, 0.36, 0.6, 0.86] as const;
/** The gap the membrane bulges out of, on the cell's top. */
const BULGE = 2;

/** Where on the wall a share of the way round it is. */
function onRing(u: number): { p: Vec; n: Vec } {
  const n = RING.length;
  const f = (((u % 1) + 1) % 1) * n;
  const i = Math.floor(f);
  const a = RING[i % n]!;
  const b = RING[(i + 1) % n]!;
  const p = lerp2(a, b, f - i);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  // The loop runs anticlockwise, so its outward normal is to the right.
  return { p, n: [(b[1] - a[1]) / len, -(b[0] - a[0]) / len] };
}
const lerp2 = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];

/** The wall, broken where it has given way: `open` 0 whole, 1 wide gaps. */
function wallOf(open: number): Element[] {
  const n = RING.length * 3;
  const pts = Array.from({ length: n }, (_, i) => onRing(i / n).p);
  const width = (k: number): number =>
    open * (k === BULGE ? 0.07 : 0.045) * (1 + 0.4 * hashed(k, 31));
  const gone = (u: number): boolean =>
    GAPS.some((g, k) => {
      const d = Math.abs(u - g);
      return Math.min(d, 1 - d) < width(k);
    });
  const arcs: Vec[][] = [];
  let run: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const u = (i % n) / n;
    if (gone(u)) {
      if (run.length > 1) {
        arcs.push(run);
      }
      run = [];
    } else {
      run.push(pts[i % n]!);
    }
  }
  if (run.length > 1) {
    arcs.push(run);
  }
  return [
    soft(rodOutline(1, R, 0, 0, OUTER), mix(C.wall, "#ffffff", 0.45), {
      key: "periplasm",
    }),
    strokes(arcs, C.wall, WALL * 0.8, { key: "peptidoglycan" }),
  ];
}

/** Where the ribosomes stand, inside the membrane. */
const RIBOSOMES: readonly Vec[] = (() => {
  const out: Vec[] = [];
  for (let k = 0; out.length < E_COLI.has.ribosomes && k < 400; k++) {
    const p: Vec = [
      (hashed(k, 41) * 2 - 1) * 0.78,
      (hashed(k, 43) * 2 - 1) * (R - 0.12),
    ];
    if (out.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.075)) {
      out.push(p);
    }
  }
  return out;
})();
const RIB_R = E_COLI.sizes.ribosomes;
/** The ribosomes making the proteins drawn, and those a tetracycline sits on. */
const MAKING = RIBOSOMES.slice(0, 6);
const HELD = RIBOSOMES.slice(0, 10);

/** Swap a part of a drawing for another, wherever it is. */
function swapped(
  els: readonly Element[],
  key: string,
  to: readonly Element[],
): Element[] {
  return els.flatMap((e): Element[] => {
    if (e.key === key) {
      return [...to];
    }
    return e.kind === "group"
      ? [{ ...e, children: swapped(e.children, key, to) }]
      : [e];
  });
}

// ----- The virus, as Virus draws an adenovirus --------------------------------------------

/** Where the virus is, and how far it reaches. */
export const VIRUS = { at: [-1.85, 0.05] as Vec, across: 1.05 } as const;
const VIRUS_AT: Vec = VIRUS.at;
const VIRUS_ACROSS = VIRUS.across;
const ADENOVIRUS = virusBuild({
  form: "icosahedral",
  size: 95,
  edge: 5,
  fiber: 30,
});
const VB = virusBounds(ADENOVIRUS);
const VK = VIRUS_ACROSS / Math.max(VB[2] - VB[0], VB[3] - VB[1]);
const VIRUS_C: Vec = [(VB[0] + VB[2]) / 2, (VB[1] + VB[3]) / 2];

// ----- The antibiotic ---------------------------------------------------------------------

const FIELD = { left: -2.5, right: 2.5, low: -0.75, high: 0.85 } as const;
const DRUG_COLOR: Readonly<Record<Drug, string>> = {
  penicillin: "#2a9d8f",
  tetracycline: "#d9a21b",
};
const MOLECULE = 0.032;
const MOLECULES = 30;
/** Where each molecule drifts when it has bound nothing. */
const FREE: readonly Vec[] = (() => {
  const out: Vec[] = [];
  for (let k = 0; out.length < MOLECULES && k < 2000; k++) {
    const p: Vec = [
      lerp(FIELD.left + 0.1, FIELD.right - 0.1, hashed(k, 51)),
      lerp(FIELD.low + 0.08, FIELD.high - 0.08, hashed(k, 53)),
    ];
    const inCell =
      Math.abs(p[0] - CELL_AT[0]) < CELL_K + 0.12 &&
      Math.abs(p[1] - CELL_AT[1]) < CELL_K * R + 0.16;
    const inVirus =
      Math.hypot(p[0] - VIRUS_AT[0], p[1] - VIRUS_AT[1]) <
      VIRUS_ACROSS / 2 + 0.1;
    if (
      !inCell &&
      !inVirus &&
      out.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.2)
    ) {
      out.push(p);
    }
  }
  return out;
})();
/**
 * Where each comes from: straight down from the field's top, or up from
 * its bottom, whichever is nearer, so none crosses the virus or the cell.
 */
const FROM: readonly Vec[] = FREE.map((p): Vec => [
  p[0],
  p[1] > 0.05 ? FIELD.high + 0.3 : FIELD.low - 0.3,
]);

/** Where the molecules a drug binds sit, in the cell's own frame. */
function bound(drug: Drug): Vec[] {
  return drug === "penicillin"
    ? Array.from({ length: 12 }, (_, k) => {
        const { p, n } = onRing((k + 0.5) / 12);
        return [p[0] + n[0] * 0.035, p[1] + n[1] * 0.035];
      })
    : HELD.map((q): Vec => [q[0] + RIB_R * 1.4, q[1] + RIB_R * 0.6]);
}
const toField = (p: Vec): Vec => [
  CELL_AT[0] - CELL_K * p[0],
  CELL_AT[1] + CELL_K * p[1],
];
/** The bacterium's frame in the drawing's: placed, scaled, turned to face left. */
const CELL_FRAME = { at: CELL_AT, scale: [-CELL_K, CELL_K] as Vec };

/** The molecules nearest each place they bind, so none crosses far. */
function binders(drug: Drug): Map<number, Vec> {
  const free = FREE.map((p, k) => ({ p, k }));
  const out = new Map<number, Vec>();
  for (const at of bound(drug).map(toField)) {
    let best = -1;
    let far = Infinity;
    for (const { p, k } of free) {
      const d = Math.hypot(p[0] - at[0], p[1] - at[1]);
      if (!out.has(k) && p[0] > -1.2 && d < far) {
        far = d;
        best = k;
      }
    }
    if (best >= 0) {
      out.set(best, at);
    }
  }
  return out;
}

/** One molecule: a ring with a tail, as a drug is drawn small. */
const molecule = (at: Vec, turn: number): Vec[] => [
  [at[0] + MOLECULE * libm.cos(turn), at[1] + MOLECULE * libm.sin(turn)],
  [
    at[0] + 2.4 * MOLECULE * libm.cos(turn),
    at[1] + 2.4 * MOLECULE * libm.sin(turn),
  ],
];

// ----- The drawing ------------------------------------------------------------------------

/** Where the drug's molecules are at a count, those in the field. */
export function moleculesOf(b: AntibioticBuild): Vec[] {
  const t = b.act;
  const come = eased(t, 0.25, 1);
  const bind = eased(t, 1.2, 1.9);
  const holds = binders(b.drug);
  const at = FREE.map((p, k): Vec => {
    const drift: Vec = [
      p[0] + 0.05 * libm.sin(t * 2.1 + k),
      p[1] + 0.05 * libm.cos(t * 1.7 + k * 1.3),
    ];
    const here = lerp2(FROM[k]!, drift, come);
    const to = holds.get(k);
    return to === undefined ? here : lerp2(here, to, bind);
  });
  return come <= 0.02
    ? []
    : at.filter(
        (p) =>
          p[0] > FIELD.left - 0.05 &&
          p[0] < FIELD.right + 0.05 &&
          p[1] > FIELD.low - 0.05 &&
          p[1] < FIELD.high + 0.05,
      );
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

function drawing(b: AntibioticBuild): Drawing {
  const t = b.act;
  const pen = b.drug === "penicillin";
  const color = DRUG_COLOR[b.drug];
  const fail = eased(t, 2.15, 3);
  const burst = pen ? eased(t, 3.2, 3.9) : 0;
  // ----- The bacterium.
  const open = pen ? fail : 0;
  const made = pen ? 1 - burst : 1 - eased(t, 1.6, 2.6);
  const proteins = MAKING.map((q, k): Vec[] => {
    const len = (0.16 + 0.06 * hashed(k, 61)) * made;
    const a0 = hashed(k, 63) * 6.283;
    return Array.from({ length: 6 }, (_, i): Vec => {
      const s = (i / 5) * len;
      const a = a0 + 0.9 * libm.sin(i * 1.7 + k);
      return [q[0] + s * libm.cos(a), q[1] + s * libm.sin(a)];
    });
  });
  const cell = drawCell(E_COLI);
  let inside = swapped(cell, "ribosomes", [
    ...part("ribosomes", [
      dots(
        RIBOSOMES.map((q): [number, number, number] => [q[0], q[1], RIB_R]),
        C.ribosomes,
      ),
    ]),
    ...(made > 0.05
      ? part("proteins", [
          strokes(proteins, "#c4572a", 0.022, { key: "chains" }),
        ])
      : []),
  ]);
  if (open > 0) {
    inside = swapped(inside, "wall", part("wall", wallOf(open)));
  }
  const gap = onRing(GAPS[BULGE]);
  const swell = pen ? eased(t, 2.5, 3.1) * (1 - burst) : 0;
  const bulgeAt: Vec = [
    gap.p[0] + gap.n[0] * 0.12 * swell,
    gap.p[1] + gap.n[1] * 0.12 * swell,
  ];
  // The membrane pushed out through every gap, most through the widest.
  const blebs = GAPS.map((u, k): [number, number, number] => {
    const g = onRing(u);
    const size = (k === BULGE ? 0.15 : 0.065) * swell;
    const out = k === BULGE ? 0.12 : 0.05;
    return [g.p[0] + g.n[0] * out * swell, g.p[1] + g.n[1] * out * swell, size];
  });
  const bulge =
    swell > 0.03
      ? part("bulge", [
          dots(blebs, C.membrane),
          dots(
            blebs.map(([x, y, r]): [number, number, number] => [
              x,
              y,
              Math.max(0.004, r - 0.024),
            ]),
            C.cytoplasm,
            { key: "inside" },
          ),
        ])
      : [];
  // What was inside, spilled from the gap as the cell bursts.
  const spilled = Array.from(
    { length: 24 },
    (_, k): [number, number, number] => {
      const a = libm.atan2(gap.n[1], gap.n[0]) + (hashed(k, 71) - 0.5) * 2.2;
      const d = (0.08 + 0.75 * hashed(k, 73)) * burst;
      return [
        gap.p[0] + d * libm.cos(a),
        gap.p[1] + d * libm.sin(a),
        RIB_R * (k % 3 === 0 ? 1.6 : 1),
      ];
    },
  );
  const bacterium = group(
    {
      key: "bacterium",
      ...CELL_FRAME,
      ...(burst > 0.01 ? { opacity: lerp(1, 0.35, burst) } : {}),
    },
    [...inside, ...bulge],
  );
  // ----- The virus, as it is at every count.
  const virus = group(
    {
      key: "adenovirus",
      at: [VIRUS_AT[0] - VIRUS_C[0] * VK, VIRUS_AT[1] - VIRUS_C[1] * VK],
      scale: [VK, VK],
    },
    drawVirus(ADENOVIRUS),
  );
  // ----- The drug: it comes, and some of it binds in the bacterium.
  const shown = moleculesOf(b);
  const drug =
    shown.length === 0
      ? []
      : part("drug", [
          dots(
            shown.map((p): [number, number, number] => [p[0], p[1], MOLECULE]),
            color,
            { key: "molecules" },
          ),
          strokes(
            shown.map((p, k) => molecule(p, hashed(k, 81) * 6.283)),
            darker(color, 0.1),
            0.016,
            { key: "tails" },
          ),
        ]);
  const spill =
    burst > 0.05
      ? [
          group({ key: "spilled", ...CELL_FRAME }, [
            dots(spilled, C.ribosomes),
            strokes(
              spilled
                .filter((_, k) => k % 4 === 1)
                .map(([x, y], k): Vec[] => [
                  [x - 0.05, y],
                  [x, y + 0.03 * (k % 2 === 0 ? 1 : -1)],
                  [x + 0.05, y],
                ]),
              C.nucleoid,
              0.018,
              { key: "dna" },
            ),
          ]),
        ]
      : [];
  const cellAnchors: Record<string, Vec> = {
    bacterium: toField([-0.55, R + 0.05]),
    wall: toField(onRing(0.12).p),
    outerMembrane: toField(onRing(0.7).p),
    membrane: toField(onRing(0.64).p),
    nucleoid: toField([0.05, 0]),
    ribosomes: toField(RIBOSOMES[RIBOSOMES.length - 1]!),
    ...(made > 0.05 ? { proteins: toField(MAKING[0]!) } : {}),
    ...(swell > 0.03 ? { bulge: toField(bulgeAt) } : {}),
    ...(burst > 0.05 ? { spilled: toField([gap.p[0], gap.p[1] + 0.4]) } : {}),
  };
  return {
    els: [bacterium, ...spill, virus, ...drug],
    anchors: {
      ...cellAnchors,
      adenovirus: [VIRUS_AT[0] - 0.12, VIRUS_AT[1] - 0.16],
      capsid: [VIRUS_AT[0] + 0.19, VIRUS_AT[1] + 0.06],
      ...(shown.length > 0 ? { drug: shown[shown.length - 1]! } : {}),
    },
  };
}

// ----- The component ----------------------------------------------------------------------

const antibioticProps = z.object({
  /** An antibiotic by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 the drug comes, 2 it binds, 3 the bacterium fails, 4 bursts or stops. */
  act: z.number().default(0),
  /** "penicillin" stops the wall being built; "tetracycline" sits on the ribosomes. */
  drug: z.enum(DRUGS).default("penicillin"),
  outline: z.string().optional(),
});
type AntibioticProps = z.infer<typeof antibioticProps>;

function antibioticOf(p: AntibioticProps): AntibioticBuild {
  if (p.act < 0 || p.act > LAST) {
    throw new RenderError(
      `"act" counts the steps from before the antibiotic comes to the bacterium dead or stopped, from 0 to ${LAST}, not ${p.act}`,
      "act",
    );
  }
  return {
    act: p.act,
    drug: p.drug,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build its props make, for its tests. */
export const antibioticBuild = (
  given: Record<string, unknown>,
): AntibioticBuild => antibioticOf(antibioticProps.parse(given));
export const drawAntibiotic = (b: AntibioticBuild): Element[] => drawing(b).els;
export const antibioticAnchors = (
  b: AntibioticBuild,
): Readonly<Record<string, Vec>> => drawing(b).anchors;

function antibioticAbsent(b: AntibioticBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const pen = b.drug === "penicillin";
  const why: Readonly<Record<string, string>> = {
    drug: `the antibiotic comes from "act" 0.25 on`,
    proteins: pen
      ? `the bacterium makes proteins until it bursts, at "act" 4`
      : `a tetracycline on the ribosomes stops them: no protein is made from "act" 2.6`,
    bulge: pen
      ? `the membrane bulges out of the wall from "act" 2.5 to 3.5, then the cell bursts`
      : `only a penicillin breaks the wall: set "drug" to "penicillin"`,
    spilled: pen
      ? `the cell bursts at "act" 4`
      : `a tetracycline stops the bacterium without bursting it: set "drug" to "penicillin"`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const Antibiotic = component({
  describe:
    "Why an antibiotic kills a bacterium and does nothing to a virus: E. coli beside an adenovirus, a virus of colds; a penicillin stops the wall being built so the cell bursts, a tetracycline sits on the ribosomes so no protein is made, and the virus, with no wall or ribosomes of its own, is untouched.",
  props: antibioticProps,
  presets: "asset",
  render: (p: AntibioticProps): Element[] => {
    const b = antibioticOf(p);
    return [
      group(
        { key: "antibiotic", trueColor: true, scaleWidth: true },
        lined(
          drawAntibiotic(b),
          b.outline,
          ["bacterium", "adenovirus"],
          ["bilayer", "outside"],
        ),
      ),
    ];
  },
  anchors: (p: AntibioticProps) => antibioticAnchors(antibioticOf(p)),
  absent: (p: AntibioticProps) => antibioticAbsent(antibioticOf(p)),
  bounds: () =>
    [
      FIELD.left - 0.1,
      FIELD.low - 0.1,
      FIELD.right + 0.1,
      FIELD.high + 0.1,
    ] as const,
});
