/**
 * Airway: a small bronchus cut across, in the lung round it, and beside
 * it a piece of its wall twenty times larger, cell by cell
 * (notebooks/anatomy.md, "an airway in asthma and COPD"). "asthma" takes
 * it from healthy through the thickened wall of asthma to an attack, the
 * reliever that lets its muscle go and the preventer that calms its
 * swelling; "copd" through chronic bronchitis to the emphysema round it,
 * and what an inhaler does for both, which is little. The two differ in
 * kind: an attack is a narrowing that passes, and emphysema walls that
 * are gone.
 *
 * Composed from published measurements, in millimeters by `MM`, and from
 * no scan. The wall's layers are at their true thickness beside one
 * another, so the lining is the thin line it is; what can't be seen at
 * that size, its cells, their cilia and the membrane they stand on, is in
 * the enlarged piece.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  darker,
  dots,
  facets,
  inset,
  lighter,
  ramp,
  ribbon,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, text } from "./draw.ts";
import { HUE as FEVER } from "./fever.ts";
import { RenderError } from "./flatten.ts";
import { HUES as BLOOD } from "./gas-exchange.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is measured, in millimeters -------------------------------------------

/** Scene units to a millimeter, across the bronchus. */
export const MM = 1;
/** How many times larger than the bronchus its wall is drawn beside it. */
export const ENLARGED = 20;
/** The bronchus's open middle, healthy: a small bronchus, judged. */
export const LUMEN = 2;
/**
 * Its wall's layers, healthy, from the air out, in millimeters: the
 * lining, the membrane it stands on (measured: 4.77 µm), the loose tissue
 * under it, the muscle, the layer with the mucus glands, and the
 * cartilage. All but the membrane are judged; together they make the
 * wall 12% of the bronchus's width, within the 10 to 20% measured.
 */
export const LAYERS = {
  lining: 0.05,
  membrane: 0.00477,
  propria: 0.08,
  muscle: 0.06,
  submucosa: 0.22,
  cartilage: 0.2,
} as const;
/** The membrane in asthma: 6.2 to 6.77 µm, measured, against 4.77. */
export const ASTHMA_MEMBRANE = 0.0065;
/** How deep the glands are, healthy and in chronic bronchitis. */
export const GLANDS = { healthy: 0.15, bronchitis: 0.33 } as const;
/** Cilia: their length (4 to 7 µm, the shorter in the narrower airways), and the mucus on them. */
export const CILIA = 0.006;
export const MUCUS_FILM = 0.004;

/** The places `asthma` rests at. */
export const ASTHMA_STEPS: readonly string[] = [
  "a healthy airway",
  "asthma, between attacks: the wall thickened, its muscle and the membrane under the lining thicker, more mucus cells, and some swelling and inflammation",
  "an attack: the muscle tightens round the airway, the lining swells and folds, and mucus fills it",
  "a reliever inhaler, in minutes: the muscle relaxes and the airway opens; the swelling and the mucus are still there",
  "a preventer inhaler, taken every day for weeks: the swelling, the inflammation and the mucus go down; the thickened wall stays",
];
const ATTACKED = ASTHMA_STEPS.length - 1;

/** The places `copd` rests at. */
export const COPD_STEPS: readonly string[] = [
  "a healthy airway",
  "chronic bronchitis: the mucus glands larger, more mucus cells and fewer cilia, the wall scarred and the airway clogged with mucus",
  "emphysema round it as well: the walls between the air sacs destroyed, leaving larger spaces",
  "an inhaler (a bronchodilator): the muscle relaxes and the airway opens a little; the mucus, the scar and the destroyed walls are as they were",
];
const WORST = COPD_STEPS.length - 1;

const HUES = {
  lining: BLOOD.lining,
  propria: BLOOD.fibers,
  fiber: BLOOD.fiber,
  scar: "#b49a86",
  muscle: FEVER.muscle,
  tissue: "#ead2c4",
  lung: "#e7aaa0",
  lungEdge: "#c98f86",
  gland: "#d8a3b8",
  glandEdge: "#a9718c",
  cartilage: "#cfe1e6",
  cartilageEdge: "#8fb0bb",
  mucus: "#cddc9a",
  mucusEdge: "#97a85c",
  nucleus: "#7a4f8f",
  cell: "#f1c6b6",
  cellEdge: "#c98a78",
  goblet: "#e9ecd2",
  cilia: "#a8705f",
  membrane: "#c99a62",
  eosinophil: "#f3dbe2",
  granule: "#e0526a",
  capillary: BLOOD.capillary,
  blood: BLOOD.rich,
  bar: BLOOD.bar,
} as const;

export interface AirwayBuild {
  readonly asthma: number;
  readonly copd: number;
  readonly scaleBar: boolean;
  readonly outline?: string | undefined;
}

// ----- The wall, as each count has it ---------------------------------------------

/** How many folds the lining makes when the muscle squeezes it, judged. */
const FOLDS = 10;
/** How much the muscle's ring shrinks in an attack, and by its tone in COPD, which an inhaler takes off: judged. */
const SQUEEZE = 0.3;
const TONE = 0.04;
/** How much the loose tissue thickens with chronic bronchitis's scar (mm), judged. */
const SCAR = 0.04;
/** How much the loose tissue swells at the worst of an attack (mm), judged. */
const SWELLING = 0.08;
/** Where the cartilage starts: it is stiff, so the wall thickens inward. */
const CARTILAGE_IN =
  LUMEN +
  LAYERS.lining +
  LAYERS.membrane +
  LAYERS.propria +
  LAYERS.muscle +
  LAYERS.submucosa;
const CARTILAGE_OUT = CARTILAGE_IN + LAYERS.cartilage;
/**
 * The sheath of loose tissue round it all, judged, deep enough that a
 * label's leader to the bronchus ends on its wall outside the cartilage,
 * and the lung round that.
 */
const ROUND = CARTILAGE_OUT + 0.2;
export const LUNG = 4.3;

export interface Wall {
  /** How far each change has gone, 0 to 1. */
  readonly remodeled: number;
  readonly squeezed: number;
  readonly swollen: number;
  readonly bronchitis: number;
  readonly emphysema: number;
  readonly inflamed: number;
  /** The layers' thickness, in millimeters. */
  readonly membrane: number;
  readonly propria: number;
  readonly muscle: number;
  readonly glands: number;
  readonly submucosa: number;
  /** The lining's membrane at rest, the muscle's ring as it is, and the folds. */
  readonly membraneAtRest: number;
  readonly muscleIn: number;
  readonly muscleOut: number;
  readonly membraneMean: number;
  readonly fold: number;
  /** How much mucus is in the airway, 0 to 1, and its film's depth (mm). */
  readonly mucus: number;
  readonly film: number;
  /** Of every 14 cells of the lining, how many make mucus. */
  readonly goblets: number;
  /** How much of the cilia is left, 0 to 1. */
  readonly cilia: number;
}

export function wallOf(asthma: number, copd: number): Wall {
  // Each of asthma's changes has its own course through the counts. The
  // muscle lets go at 3, in minutes; what is swollen and inflamed only at
  // 4, over weeks; and the thickened wall doesn't go back.
  const course = (...at: readonly number[]): number => {
    const i = Math.min(at.length - 2, Math.floor(asthma));
    return lerp(at[i]!, at[i + 1]!, clamp(asthma - i));
  };
  const remodeled = ramp(asthma, 0, 1);
  const squeezed = course(0, 0, 1, 0, 0);
  const swollen = course(0, 0.25, 1, 1, 0.1);
  const inflamed = course(0, 0.6, 1, 1, 0.15);
  const bronchitis = clamp(copd);
  const emphysema = clamp(copd - 1);
  const relieved = clamp(copd - 2);
  const membrane = lerp(LAYERS.membrane, ASTHMA_MEMBRANE, remodeled);
  const muscle = LAYERS.muscle * (1 + remodeled);
  // Thickened by asthma's remodeling; in bronchitis scarred as well, and
  // the scar, which no inhaler undoes, takes room from the lining and
  // folds it; and, over that, swollen in an attack.
  const unswollen = LAYERS.propria + 0.02 * remodeled;
  const propria = unswollen + SCAR * bronchitis + SWELLING * swollen;
  const glands =
    GLANDS.healthy +
    0.05 * remodeled +
    (GLANDS.bronchitis - GLANDS.healthy) * bronchitis;
  const submucosa = LAYERS.submucosa - GLANDS.healthy + glands;
  const muscleOutAtRest = CARTILAGE_IN - submucosa;
  const muscleInAtRest = muscleOutAtRest - muscle;
  // The membrane doesn't stretch: squeezed, or swollen inward, its length folds.
  const membraneAtRest = muscleInAtRest - unswollen - membrane;
  const muscleIn =
    muscleInAtRest *
    (1 - SQUEEZE * squeezed - TONE * bronchitis * (1 - relieved));
  const muscleOut = Math.sqrt(
    muscleIn * muscleIn +
      muscleOutAtRest * muscleOutAtRest -
      muscleInAtRest * muscleInAtRest,
  );
  const membraneMean = muscleIn - propria - membrane;
  const fold =
    Math.sqrt(
      Math.max(
        0,
        2 * (membraneAtRest * membraneAtRest - membraneMean * membraneMean),
      ),
    ) / FOLDS;
  const mucus = course(0, 0, 1, 1, 0.1) + 0.55 * bronchitis;
  return {
    remodeled,
    squeezed,
    swollen,
    inflamed,
    bronchitis,
    emphysema,
    membrane,
    propria,
    muscle,
    glands,
    submucosa,
    membraneAtRest,
    muscleIn,
    muscleOut,
    membraneMean,
    fold,
    mucus,
    film: MUCUS_FILM + 0.016 * mucus,
    goblets: 3 + 3 * Math.max(course(0, 1, 1, 1, 0.4), bronchitis),
    cilia: 1 - 0.55 * bronchitis,
  };
}

/** How deep the glands are for how thick the wall is, inside the cartilage. */
export const reidOf = (w: Wall): number =>
  w.glands / (CARTILAGE_IN - (w.membraneAtRest - LAYERS.lining));

/** The lining's membrane round the bronchus, folded as far as the muscle squeezes it. */
export function membraneLine(w: Wall, n = 240): Vec[] {
  return Array.from({ length: n }, (_, i): Vec => {
    const a = (i / n) * TAU;
    const r = w.membraneMean + w.fold * libm.cos(FOLDS * a);
    return [r * libm.cos(a) * MM, r * libm.sin(a) * MM];
  });
}

/** A circle's points, counterclockwise, or clockwise to cut a hole. */
const circle = (r: number, n = 160, hole = false, c: Vec = [0, 0]): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const a = ((hole ? -i : i) / n) * TAU;
    return [c[0] + r * libm.cos(a) * MM, c[1] + r * libm.sin(a) * MM];
  });

/** An arc's band, from `r0` to `r1`, between two angles, its ends rounded. */
function band(r0: number, r1: number, a0: number, a1: number): Vec[] {
  const n = 24;
  const mid = (r0 + r1) / 2;
  const half = (r1 - r0) / 2;
  const line = Array.from({ length: n + 1 }, (_, i): Vec => {
    const a = lerp(a0, a1, i / n);
    return [mid * libm.cos(a) * MM, mid * libm.sin(a) * MM];
  });
  return ribbon(line, (u) => half * MM * Math.min(1, 6 * u, 6 * (1 - u)));
}

/** The cartilage's plates, by their middles and how far round each goes (degrees). */
const PLATES: readonly (readonly [number, number])[] = [
  [20, 48],
  [95, 58],
  [168, 44],
  [232, 52],
  [302, 46],
];
/** The glands, by where round they are (degrees), between and under the plates. */
const GLAND_AT = [60, 130, 200, 268, 336, 0] as const;

/** The lung round it: its air sacs, about 0.23 mm apart, on a shaken grid. */
const SAC = 0.23;
/** The thin wall between two sacs, drawn thicker than its micrometers. */
const SEPTUM = 0.04;
const CENTERS: readonly Vec[] = (() => {
  const out: Vec[] = [];
  const rows = Math.ceil((2 * LUNG) / (SAC * 0.866));
  for (let row = -rows; row <= rows; row++) {
    for (let col = -rows; col <= rows; col++) {
      const k = (row + 99) * 1000 + col;
      const x = (col + 0.5 * (row & 1)) * SAC + 0.06 * (hashed(k, 2) - 0.5);
      const y = row * SAC * 0.866 + 0.06 * (hashed(k, 3) - 0.5);
      const r = Math.hypot(x, y);
      if (r > ROUND - SAC && r < LUNG + SAC) {
        out.push([x, y]);
      }
    }
  }
  return out;
})();
/** Where emphysema breaks the sacs' walls into larger spaces, and how large (mm), judged. */
const BROKEN: readonly [number, number, number][] = [
  [3.3, 1.35, 0.78],
  [-3.45, 0.55, 0.8],
  [0.75, -3.5, 0.76],
  [-1.95, -2.95, 0.7],
  [1.75, 3.05, 0.72],
  [-2.2, 2.75, 0.64],
  [3.25, -1.35, 0.72],
  [-0.3, 3.6, 0.5],
];
const brokenAt = (c: Vec): boolean =>
  BROKEN.some(([bx, by, r]) => Math.hypot(c[0] - bx, c[1] - by) < r);

/**
 * Each sac's outline: the space nearer its center than any other's, less
 * half a wall, inside the lung's edge and outside the bronchus's sheath.
 * With `broken`, no wall is left between two sacs where emphysema is.
 */
function sacOf(c: Vec, broken: boolean): Vec[] {
  let poly: Vec[] = Array.from({ length: 8 }, (_, i): Vec => {
    const a = (i / 8) * TAU;
    return [c[0] + SAC * libm.cos(a), c[1] + SAC * libm.sin(a)];
  });
  // Keep where p·n is at most d.
  const cut = (n: Vec, d: number) => {
    const out: Vec[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      const fp = p[0] * n[0] + p[1] * n[1] - d;
      const fq = q[0] * n[0] + q[1] * n[1] - d;
      if (fp <= 0) {
        out.push(p);
      }
      if (fp <= 0 !== fq <= 0) {
        const t = fp / (fp - fq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    poly = out;
  };
  const gone = broken && brokenAt(c);
  for (const o of CENTERS) {
    const dx = o[0] - c[0];
    const dy = o[1] - c[1];
    const d = Math.hypot(dx, dy);
    if (d < 1e-9 || d > 2 * SAC) {
      continue;
    }
    const n: Vec = [dx / d, dy / d];
    const wall = gone && brokenAt(o) ? 0 : SEPTUM;
    cut(n, c[0] * n[0] + c[1] * n[1] + d / 2 - wall / 2);
  }
  const r = Math.hypot(c[0], c[1]);
  const n: Vec = [c[0] / r, c[1] / r];
  cut(n, LUNG - SEPTUM);
  cut([-n[0], -n[1]], -(ROUND + SEPTUM));
  return poly.length > 2 ? poly.toReversed() : [];
}
const SACS = {
  whole: CENTERS.map((c) => sacOf(c, false)).filter((p) => p.length > 0),
  broken: CENTERS.map((c) => sacOf(c, true)).filter((p) => p.length > 0),
};
/** What is left of the walls emphysema broke: short stubs, loose in the spaces. */
const STUBS: readonly Vec[][] = CENTERS.flatMap((c, i) =>
  CENTERS.slice(i + 1)
    .filter(
      (o, k) =>
        Math.hypot(o[0] - c[0], o[1] - c[1]) < 1.2 * SAC &&
        brokenAt(c) &&
        brokenAt(o) &&
        hashed(i * 7 + k, 41) < 0.2,
    )
    .map((o): Vec[] => {
      const m: Vec = [(c[0] + o[0]) / 2, (c[1] + o[1]) / 2];
      const d = Math.hypot(o[0] - c[0], o[1] - c[1]);
      const across: Vec = [-(o[1] - c[1]) / d, (o[0] - c[0]) / d];
      const long = 0.035 + 0.03 * hashed(i, 43);
      return [
        [m[0] + across[0] * SAC * 0.55, m[1] + across[1] * SAC * 0.55],
        [
          m[0] + across[0] * (SAC * 0.55 - long),
          m[1] + across[1] * (SAC * 0.55 - long),
        ],
      ];
    })
    .filter((stub) =>
      stub.every(([x, y]) => {
        const r = Math.hypot(x, y);
        return r < LUNG - SEPTUM && r > ROUND + SEPTUM;
      }),
    ),
);

// ----- The wall enlarged: micrometers, from the top of its strip -------------------

/** Where the strip is, in scene units. */
const STRIP = { left: 5.4, right: 9.4, top: 4.0, bottom: -4.4 } as const;
/** Scene units to a micrometer, in the strip. */
const UM = (MM * ENLARGED) / 1000;
const CELLS = 14;
/** Room above the cilia's tips for the mucus, as it thickens. */
const ROOM = 0.8;
/** The lining's height, judged, and its basal cells. */
const TALL = 50;
/** Which of the 14 cells make mucus, in the order more of them do. */
const GOBLETS = [2, 7, 11, 4, 9, 13] as const;

/** The strip's layers, down from its top, in scene units. */
export function stripOf(w: Wall): {
  tips: number;
  cells: number;
  membrane: number;
  propria: number;
  muscle: number;
} {
  const tips = STRIP.top - ROOM;
  const cells = tips - CILIA * 1000 * UM;
  const membrane = cells - TALL * UM;
  const propria = membrane - w.membrane * 1000 * UM;
  const muscle = propria - w.propria * 1000 * UM;
  return { tips, cells, membrane, propria, muscle };
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
}

function drawing(b: AirwayBuild): Drawing {
  const w = wallOf(b.asthma, b.copd);
  const pen = { cap: "round", join: "round" } as const;

  // ----- The bronchus, across.
  const bm = membraneLine(w);
  // The lining lies inside the membrane: drawn in by its thickness.
  const surface = inset(bm, LAYERS.lining * MM);
  const hole = (loop: readonly Vec[]): Vec[] => loop.toReversed();
  const outer = circle(ROUND);

  const lung = (sacs: readonly Vec[][]) => [
    circle(LUNG),
    circle(ROUND, 160, true),
    ...sacs,
  ];

  const plates = PLATES.map(([at, wide]) =>
    band(
      CARTILAGE_IN,
      CARTILAGE_OUT,
      ((at - wide / 2) * TAU) / 360,
      ((at + wide / 2) * TAU) / 360,
    ),
  );

  // The glands: lobes of small sacs near the cartilage, a duct from each
  // through the muscle to the lining.
  const glandMid = CARTILAGE_IN - 0.02 - w.glands / 2;
  const acini = GLAND_AT.flatMap((deg, g) => {
    const a = (deg * TAU) / 360;
    const count = Math.round(12 + 60 * (w.glands - GLANDS.healthy));
    return Array.from({ length: count }, (_, k) => {
      const u = hashed(g * 31 + k, 5) - 0.5;
      const v = hashed(g * 31 + k, 7) - 0.5;
      const r = glandMid + v * w.glands * 0.85;
      const t =
        a +
        (u * 0.34 * (1 + (0.6 * (w.glands - GLANDS.healthy)) / 0.15)) /
          glandMid;
      return [r * libm.cos(t) * MM, r * libm.sin(t) * MM, 0.026 * MM] as const;
    });
  });
  const lobes = GLAND_AT.map((deg, g): Vec[] => {
    const a = (deg * TAU) / 360;
    const across = 0.2 * (1 + (0.6 * (w.glands - GLANDS.healthy)) / 0.15);
    return Array.from({ length: 10 }, (_, k): Vec => {
      const t = (k / 10) * TAU;
      const bump = 1 + 0.14 * (hashed(g * 10 + k, 9) - 0.5);
      const r = glandMid + (w.glands / 2) * libm.sin(t) * bump;
      const along = a + (across * libm.cos(t) * bump) / glandMid;
      return [r * libm.cos(along) * MM, r * libm.sin(along) * MM];
    });
  });
  const ducts = GLAND_AT.map((deg): Vec[] => {
    const a = (deg * TAU) / 360;
    const from = glandMid - w.glands * 0.3;
    const to = w.membraneMean + w.fold * libm.cos(FOLDS * a);
    return [0, 0.5, 1].map((t): Vec => {
      const r = lerp(from, to, t);
      return [r * libm.cos(a) * MM, r * libm.sin(a) * MM];
    });
  });

  // Mucus in the airway: a pool along its floor.
  const plug = (() => {
    if (w.mucus <= 0.01) {
      return [];
    }
    const n = 60;
    const span = lerp(0.9, 2.2, w.mucus);
    const depth = lerp(0.12, 0.62, w.mucus);
    const edge = Array.from({ length: n + 1 }, (_, i): Vec => {
      const a = -TAU / 4 + span * (i / n - 0.5);
      const k = surface.length;
      const j = Math.round(((((a / TAU) % 1) + 1) % 1) * k) % k;
      return surface[j]!;
    });
    // Its own surface is smooth, whatever the folds it fills do below it.
    const level = w.membraneMean - LAYERS.lining;
    const inner = edge.toReversed().map(([x, y], i): Vec => {
      const dip = depth * Math.sqrt(libm.sin((Math.PI * i) / n));
      const r = Math.hypot(x, y);
      const k = Math.max(0.05, Math.min(1, (level - dip) / r));
      return [x * k, y * k];
    });
    return [soft([[...edge, ...inner]], HUES.mucus, { key: "pool" })];
  })();

  // The lung is round the bronchus, not part of it.
  const lungRound = [
    ...part("airSacs", [
      ...(w.emphysema < 0.99
        ? [
            facets(lung(SACS.whole), HUES.lung, {
              key: "whole",
              ...(w.emphysema > 0.01 ? { opacity: 1 - w.emphysema } : {}),
            }),
          ]
        : []),
      ...(w.emphysema > 0.01
        ? [
            facets(lung(SACS.broken), HUES.lung, {
              key: "broken",
              ...(w.emphysema < 0.99 ? { opacity: w.emphysema } : {}),
            }),
          ]
        : []),
      strokes(
        [[...circle(LUNG - SEPTUM / 2), [LUNG - SEPTUM / 2, 0]]],
        HUES.lung,
        SEPTUM,
        { key: "edge", ...pen },
      ),
    ]),
    ...part(
      "emphysema",
      w.emphysema > 0.01 ? [strokes(STUBS, HUES.lung, SEPTUM, pen)] : [],
      w.emphysema,
    ),
  ];
  const bronchus = group({ key: "bronchus" }, [
    ...part("submucosa", [
      facets([outer, circle(w.muscleOut, 160, true)], HUES.tissue),
    ]),
    ...part("cartilage", [
      facets(plates, HUES.cartilage, { key: "plates" }),
      strokes(
        plates.map((l) => [...l, l[0]!]),
        HUES.cartilageEdge,
        0.02,
        { key: "edge", ...pen },
      ),
    ]),
    ...part("mucusGlands", [
      soft(lobes, HUES.gland, { key: "lobes" }),
      dots(acini, darker(HUES.gland, 0.08), { key: "acini" }),
      strokes(ducts, HUES.glandEdge, 0.03 * MM, { key: "ducts", ...pen }),
    ]),
    ...part("smoothMuscle", [
      facets([circle(w.muscleOut), circle(w.muscleIn, 160, true)], HUES.muscle),
    ]),
    ...part("laminaPropria", [
      facets([circle(w.muscleIn), hole(bm)], looseHue(w), { key: "loose" }),
    ]),
    ...part("lining", [
      facets([bm, hole(surface)], HUES.lining, { key: "epithelium" }),
    ]),
    ...part("mucus", plug),
  ]);

  // ----- The wall, enlarged.
  const s = stripOf(w);
  const W = STRIP.right - STRIP.left;
  const cw = W / CELLS;
  const x0 = STRIP.left;
  const goblet = (i: number): number => {
    const k = GOBLETS.indexOf(i as (typeof GOBLETS)[number]);
    return k < 0 ? 0 : clamp(w.goblets - k);
  };
  const cellLoop = (i: number, g: number): Vec[] => {
    // A goblet cell's top swells with its mucus, its foot narrow.
    const l = x0 + i * cw;
    const r = l + cw;
    const swell = 0.12 * cw * g;
    const top = s.cells - 0.02 * hashed(i, 4);
    return [
      [l + 0.01 + 0.25 * cw * g, s.membrane],
      [r - 0.01 - 0.25 * cw * g, s.membrane],
      [r - 0.01 + swell, lerp(s.membrane, top, 0.55)],
      [r - 0.03, top],
      [l + 0.03, top],
      [l + 0.01 - swell, lerp(s.membrane, top, 0.55)],
    ];
  };
  const ciliated = Array.from({ length: CELLS }, (_, i) => i).filter(
    (i) => goblet(i) < 0.99,
  );
  const goblets = Array.from({ length: CELLS }, (_, i) => i).filter(
    (i) => goblet(i) > 0.01,
  );
  const nuclei = Array.from({ length: CELLS }, (_, i) => {
    // Pseudostratified: the nuclei at different heights, so the one
    // layer looks like several.
    const g = goblet(i);
    const y = lerp(
      lerp(s.membrane, s.cells, 0.35 + 0.25 * hashed(i, 9)),
      s.membrane + 0.25,
      g,
    );
    return [x0 + (i + 0.5) * cw, y, 0.1] as const;
  });
  const basal = Array.from({ length: CELLS - 1 }, (_, i): Vec[] => {
    const x = x0 + (i + 1) * cw;
    return [
      [x - 0.13, s.membrane],
      [x + 0.13, s.membrane],
      [x, s.membrane + 0.3],
    ];
  }).filter((_, i) => i % 2 === 0);
  const cilia = ciliated.flatMap((i) => {
    const on = clamp(w.cilia * 1.4 - 0.4 * hashed(i, 12)) * (1 - goblet(i));
    if (on <= 0.05) {
      return [];
    }
    return Array.from({ length: 6 }, (_, k): Vec[] => {
      const x = x0 + i * cw + ((k + 0.5) / 6) * cw;
      const len = CILIA * 1000 * UM * on;
      const lean = 0.05 * libm.sin(k + i);
      return [
        [x, s.cells - 0.01],
        [x + lean, s.cells + len * 0.55],
        [x + 2 * lean, s.cells + len],
      ];
    });
  });
  const granules = goblets.flatMap((i) => {
    const g = goblet(i);
    return Array.from({ length: 9 }, (_, k) => {
      const cx = x0 + (i + 0.5) * cw + (hashed(i * 9 + k, 3) - 0.5) * cw * 0.6;
      const cy = lerp(s.membrane, s.cells, 0.55 + 0.38 * hashed(i * 9 + k, 5));
      return [cx, cy, 0.055 * g] as const;
    });
  });
  const film = w.film * 1000 * UM;
  const mucusLayer: Vec[] = [
    [x0, s.tips - 0.04],
    ...Array.from({ length: 9 }, (_, k): Vec => {
      const x = lerp(x0, STRIP.right, k / 8);
      return [x, s.tips + film * (1 + 0.15 * libm.sin(3 * k))];
    }),
    [STRIP.right, s.tips - 0.04],
  ];
  const eos = Math.round(10 * w.inflamed);
  const eosinophils = Array.from({ length: eos }, (_, k): Vec => {
    const x = lerp(x0 + 0.35, STRIP.right - 0.35, hashed(k, 21));
    const y = lerp(s.propria - 0.35, s.muscle + 0.35, hashed(k, 23));
    return [x, y];
  });
  const fibers = Array.from(
    { length: 22 + Math.round(26 * w.bronchitis) },
    (_, k) => {
      const x = lerp(x0 + 0.2, STRIP.right - 0.2, hashed(k, 31));
      const y = lerp(s.propria - 0.12, s.muscle + 0.12, hashed(k, 33));
      const a = (hashed(k, 35) - 0.5) * 0.8;
      const h = 0.28;
      return [
        [x - h * libm.cos(a), y - h * libm.sin(a)],
        [x, y + 0.03 * libm.sin(k)],
        [x + h * libm.cos(a), y + h * libm.sin(a)],
      ] as Vec[];
    },
  );
  // Muscle cells: long spindles, shorter and fatter as they contract.
  const longBy = 1 - 0.35 * w.squeezed;
  const spindles: Vec[][] = [];
  for (let row = 0; row < 40; row++) {
    const y = s.muscle - 0.16 - row * (0.2 / longBy);
    if (y < STRIP.bottom + 0.1) {
      break;
    }
    for (let k = -1; k < 6; k++) {
      const cx = x0 + (k + 0.5 * (row % 2)) * (0.85 * longBy) + 0.3;
      const half = 0.42 * longBy;
      if (cx - half < x0 + 0.02 || cx + half > STRIP.right - 0.02) {
        continue;
      }
      spindles.push(
        Array.from({ length: 12 }, (_, i): Vec => {
          const t = (i / 12) * TAU;
          return [cx + half * libm.cos(t), y + (0.075 / longBy) * libm.sin(t)];
        }),
      );
    }
  }
  const muscleBottom = s.muscle - w.muscle * 1000 * UM;
  const rect = (top: number, low: number): Vec[] => [
    [x0, low],
    [STRIP.right, low],
    [STRIP.right, top],
    [x0, top],
  ];
  const capillaries = [0.25, 0.7].map(
    (t) =>
      [
        lerp(x0 + 0.5, STRIP.right - 0.5, t),
        lerp(s.propria, s.muscle, 0.3 + 0.35 * t),
        0.16,
      ] as const,
  );

  const enlarged = group({ key: "enlarged" }, [
    ...part("wallBelow", [
      facets([rect(muscleBottom, STRIP.bottom)], HUES.tissue),
    ]),
    ...part("muscleCells", [
      facets([rect(s.muscle, muscleBottom)], lighter(HUES.muscle, 0.12), {
        key: "band",
      }),
      soft(
        spindles.filter((l) => l.every(([, y]) => y > muscleBottom)),
        HUES.muscle,
        { key: "cells" },
      ),
    ]),
    ...part("laminaPropria", [
      facets([rect(s.propria, s.muscle)], looseHue(w), { key: "loose" }),
      strokes(fibers, w.bronchitis > 0.5 ? HUES.scar : HUES.fiber, 0.035, {
        key: "fibers",
        ...pen,
      }),
      dots(capillaries, HUES.capillary, { key: "capillaries" }),
      dots(
        capillaries.map(([x, y, r]) => [x, y, r * 0.6] as const),
        HUES.blood,
        { key: "blood" },
      ),
    ]),
    ...part(
      "eosinophils",
      eosinophils.length === 0
        ? []
        : [
            dots(
              eosinophils.map(([x, y]) => [x, y, 0.19] as const),
              HUES.eosinophil,
              { key: "bodies" },
            ),
            dots(
              eosinophils.flatMap(([x, y]) => [
                [x - 0.07, y + 0.02, 0.07] as const,
                [x + 0.07, y - 0.02, 0.07] as const,
              ]),
              HUES.nucleus,
              { key: "eosinophilNuclei" },
            ),
            dots(
              eosinophils.flatMap(([x, y], k) =>
                Array.from({ length: 6 }, (_, j) => {
                  const a = (j / 6) * TAU + k;
                  return [
                    x + 0.12 * libm.cos(a),
                    y + 0.12 * libm.sin(a),
                    0.025,
                  ] as const;
                }),
              ),
              HUES.granule,
              { key: "granules" },
            ),
          ],
    ),
    ...part("basementMembrane", [
      facets([rect(s.membrane, s.propria)], HUES.membrane),
    ]),
    ...part("ciliatedCells", [
      facets(
        ciliated.map((i) => cellLoop(i, 0)),
        HUES.cell,
        { key: "bodies" },
      ),
      strokes(
        ciliated.map((i) => [...cellLoop(i, 0), cellLoop(i, 0)[0]!]),
        HUES.cellEdge,
        0.02,
        { key: "membranes", ...pen },
      ),
    ]),
    ...part("basalCells", [facets(basal, darker(HUES.cell, 0.06))]),
    ...part(
      "gobletCells",
      goblets.length === 0
        ? []
        : [
            facets(
              goblets.map((i) => cellLoop(i, goblet(i))),
              HUES.goblet,
              { key: "bodies" },
            ),
            strokes(
              goblets.map((i) => {
                const l = cellLoop(i, goblet(i));
                return [...l, l[0]!];
              }),
              HUES.cellEdge,
              0.02,
              { key: "membranes", ...pen },
            ),
            dots(granules, HUES.mucus, { key: "granules" }),
          ],
    ),
    ...part("nuclei", [dots(nuclei, HUES.nucleus)]),
    // Under the cilia, whose tips reach into it.
    ...part("mucusFilm", [soft([mucusLayer], HUES.mucus)], 0.85),
    ...part(
      "cilia",
      cilia.length === 0 ? [] : [strokes(cilia, HUES.cilia, 0.018, pen)],
    ),
  ]);

  // ----- What the enlarged piece is of: the wall low on the right, where
  // the lining faces up and to the left, as the strip's does.
  const spotAt = -TAU / 6;
  const rim = w.membraneMean + w.fold * libm.cos(FOLDS * spotAt);
  const along = (r: number): Vec => [
    r * libm.cos(spotAt) * MM,
    r * libm.sin(spotAt) * MM,
  ];
  const zoom = part("enlargement", [
    strokes(
      [
        [
          along(rim - (STRIP.top - s.membrane) / ENLARGED / MM),
          [x0, STRIP.top],
        ],
        [
          along(rim + (s.membrane - STRIP.bottom) / ENLARGED / MM),
          [x0, STRIP.bottom],
        ],
      ],
      HUES.bar,
      0.02,
      { key: "lines", ...pen },
    ),
  ]);

  const bar = (x: number, y: number, long: number, says: string): Element[] => [
    strokes(
      [
        [
          [x, y],
          [x + long / 2, y],
          [x + long, y],
        ],
      ],
      HUES.bar,
      0.035,
      { key: `bar ${says}` },
    ),
    text(says, {
      key: `says ${says}`,
      at: [x + long / 2, y + 0.1],
      size: 0.29,
      fill: HUES.bar,
      align: "center",
    }),
  ];

  const midCell = GOBLETS[0];
  return {
    els: [
      ...lungRound,
      bronchus,
      enlarged,
      ...zoom,
      ...(b.scaleBar
        ? part("scaleBar", [
            ...bar(2.8, -LUNG - 0.05, 1 * MM, "1 mm"),
            ...bar(STRIP.right - 1.05, STRIP.bottom - 0.35, 50 * UM, "0.05 mm"),
          ])
        : []),
    ],
    anchors: {
      airway: [0, 0],
      smoothMuscle: [0, ((w.muscleIn + w.muscleOut) / 2) * MM],
      mucusGlands: [
        glandMid * libm.cos((GLAND_AT[0] * TAU) / 360) * MM,
        glandMid * libm.sin((GLAND_AT[0] * TAU) / 360) * MM,
      ],
      cartilage: [0, ((CARTILAGE_IN + CARTILAGE_OUT) / 2) * MM],
      gobletCells: [x0 + (midCell + 0.5) * cw, lerp(s.membrane, s.cells, 0.7)],
      emphysema: [BROKEN[0]![0], BROKEN[0]![1]],
    },
  };
}

/** The loose tissue: paler as it swells, browner as it scars. */
function looseHue(w: Wall): string {
  return w.bronchitis > 0.5
    ? lighter(HUES.scar, 0.22)
    : lighter(HUES.propria, 0.03 * w.swollen);
}

/** How large it is placed, so that all of it stands in the view above the captions. */
const FIT = 0.74;

export const drawAirway = (b: AirwayBuild): Element[] => [
  group(
    { key: "airway", trueColor: true, scale: FIT, scaleWidth: true },
    lined(
      drawing(b).els,
      b.outline,
      ["airSacs", "bronchus", "enlarged"],
      ["epithelium"],
    ),
  ),
];

export const AIRWAY_BOUNDS: readonly [number, number, number, number] = [
  (-LUNG - 0.1) * FIT,
  (STRIP.bottom - 0.5) * FIT,
  (STRIP.right + 0.1) * FIT,
  (LUNG + 0.1) * FIT,
];

// ----- The component --------------------------------------------------------------

const props = z.object({
  /** An airway by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** Asthma, from 0, healthy, through 1, its thickened wall, 2, an attack, and 3, a reliever inhaler, to 4, weeks of a preventer (ASTHMA_STEPS). */
  asthma: z.number().default(0),
  /** COPD, from 0, healthy, through 1, chronic bronchitis, and 2, emphysema round it, to 3, an inhaler (COPD_STEPS). */
  copd: z.number().default(0),
  scaleBar: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): AirwayBuild {
  if (p.asthma < 0 || p.asthma > ATTACKED) {
    throw new RenderError(
      `"asthma" goes from 0, a healthy airway, through 2, an attack, to ${ATTACKED}, weeks of a preventer inhaler, not ${p.asthma}`,
      "asthma",
    );
  }
  if (p.copd < 0 || p.copd > WORST) {
    throw new RenderError(
      `"copd" goes from 0, a healthy airway, through 2, emphysema, to ${WORST}, an inhaler, not ${p.copd}`,
      "copd",
    );
  }
  if (p.asthma > 0 && p.copd > 0) {
    throw new RenderError(
      `"asthma" and "copd" are two diseases, drawn one at a time: give one of them 0`,
      "copd",
    );
  }
  return {
    asthma: p.asthma,
    copd: p.copd,
    scaleBar: p.scaleBar,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const airwayBuild = (given: Record<string, unknown>): AirwayBuild =>
  buildOf(props.parse(given));

export const Airway = component({
  describe:
    "A small bronchus of the lung cut across, composed from measurements. Its lining, the muscle round it, its mucus glands and cartilage, and the air sacs round it; beside it a piece of its wall twenty times larger, cell by cell, with cilia, mucus cells and the membrane they stand on; asthma, from its thickened wall to an attack, the reliever inhaler that relaxes the muscle and the preventer that calms the swelling; and COPD, chronic bronchitis and the emphysema that an inhaler does not mend.",
  props,
  presets: "asset",
  render: (p: Props) => drawAirway(buildOf(p)),
  anchors: (p: Props) =>
    Object.fromEntries(
      Object.entries(drawing(buildOf(p)).anchors).map(([k, [x, y]]) => [
        k,
        [x * FIT, y * FIT] as const,
      ]),
    ),
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const why: Record<string, string> = {
      mucus: `the airway is clear: give "asthma": 2 or "copd": 1`,
      eosinophils: `there is no asthma: give "asthma": 1 or more`,
      emphysema: `the air sacs are whole: give "copd": 2`,
      scaleBar: `it is left out: give "scaleBar": true`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: () => AIRWAY_BOUNDS,
});
