/**
 * Respiration: how a cell gets its energy out of sugar, at two sizes
 * (notebooks/assets.md, "what a mitochondrion does"). One mitochondrion
 * cut open in its cell, and a stretch of its inner membrane. `respire`
 * counts the same steps in both.
 *
 * It is photosynthesis.ts run back, in the same atoms and the same
 * colors, so that one drawing runs into the other: the sugar, the oxygen
 * and the three new waters that a leaf ends with go in here, and the
 * carbon dioxide and the six waters it begins with come out. An oxygen
 * atom keeps its color, so all of the oxygen breathed in is seen to end
 * in water and none of it in carbon dioxide.
 *
 * What is counted is half a glucose, a sugar of three carbons: the least
 * that comes out whole. Which atom goes where is the net count's, not
 * each step's chemistry.
 */

import { lined, part } from "./cell-draw.ts";
import {
  DEG,
  add,
  darker,
  dots,
  facets,
  hoops,
  lighter,
  mid,
  ramp,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  HUES as LEAF,
  IN_CO2,
  IN_O2,
  IN_WATER,
  R,
  SUGAR,
  along,
  eased,
  headAt,
  sac,
} from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { cell, walls } from "./plant-sections.ts";
import { drawnKeys } from "./unseen.ts";

export const RESPIRATION_VIEWS = ["mitochondrion", "membrane"] as const;
type View = (typeof RESPIRATION_VIEWS)[number];

/** The places `respire` rests at. */
export const RESPIRE_STEPS: readonly string[] = [
  "a sugar in the cytoplasm, and oxygen and water on their way in",
  "the sugar, begun on outside, now in the mitochondrion",
  "its carbon off as carbon dioxide, its hydrogen on carriers",
  "the hydrogen joined to oxygen as water, and protons pumped across the inner membrane",
  "the protons back through ATP synthase, and ATP made",
];
const LAST = RESPIRE_STEPS.length - 1;

/** What is counted, for half a glucose. */
export const COUNTS = {
  carbons: 3,
  /** Carriers of two hydrogens: five of NADH and one of FADH2. */
  nadh: 5,
  fadh2: 1,
  /** Protons pumped for the two electrons of each. */
  perNadh: 10,
  perFadh2: 6,
  /** And those that bring back one ATP. */
  perAtp: 4,
  /** Made without the membrane: one in the cytoplasm and one in the matrix. */
  direct: 2,
} as const;
export const PUMPED =
  COUNTS.nadh * COUNTS.perNadh + COUNTS.fadh2 * COUNTS.perFadh2;
export const MADE = COUNTS.direct + PUMPED / COUNTS.perAtp;

export const HUES = {
  oxygenIn: LEAF.waters,
  oxygenOfSugar: LEAF.carbons,
  carbon: LEAF.carbon,
  hydrogen: LEAF.hydrogen,
  rim: LEAF.rim,
  atp: LEAF.atp,
  spent: LEAF.spent,
  nadh: "#8d63c8",
  fadh2: "#2f9c95",
  proton: "#d6407f",
  electron: "#12b5cb",
} as const;

export interface RespirationBuild {
  readonly view: View;
  readonly respire: number;
  readonly color: string;
  readonly outline?: string | undefined;
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

// ----- The atoms --------------------------------------------------------------------

type Kind = "carbon" | "oxygenOfSugar" | "oxygenIn" | "hydrogen";
type Molecule =
  | "sugar"
  | "pyruvate"
  | "water"
  | "oxygen"
  | "carbonDioxide"
  | "hydrogen"
  | "newWater";

export interface Atom {
  readonly element: Kind;
  readonly of: Molecule;
  readonly which: number;
  readonly at: Vec;
}

const CARBONS = COUNTS.carbons;
const CARRIERS = COUNTS.nadh + COUNTS.fadh2;

/** When the first two hydrogens are taken, when the rest are, and when oxygen takes them all. */
const begunAt = (r: number): number => eased(r, 0.3, 0.6);
const takenAt = (r: number): number => eased(r, 1.15, 1.8);
const joinedAt = (r: number): number => eased(r, 2.35, 2.85);

/** The atoms of one kind of molecule, as one part. */
function molecules(atoms: readonly Atom[], of: Molecule, k: number): Element[] {
  const mine = atoms.filter((a) => a.of === of);
  const of4 = (element: Kind, r: number): [number, number, number][] =>
    mine.filter((a) => a.element === element).map(({ at }) => [...at, r * k]);
  const kinds: [string, [number, number, number][], string][] = [
    ["carbon", of4("carbon", R.carbon), HUES.carbon],
    ["breathedIn", of4("oxygenIn", R.oxygen), HUES.oxygenIn],
    ["fromSugar", of4("oxygenOfSugar", R.oxygen), HUES.oxygenOfSugar],
    ["hydrogens", of4("hydrogen", R.hydrogen), HUES.hydrogen],
  ];
  return part(
    of,
    kinds.flatMap(([key, all, fill]) =>
      all.length === 0
        ? []
        : [
            dots(all, fill, { key }),
            hoops(
              all,
              key === "hydrogens" ? HUES.rim : darker(fill, 0.12),
              0.014 * k,
            ),
          ],
    ),
  );
}

// ----- What both views draw ------------------------------------------------------------

/** ATP, and what it is made from: a disk that is spent or loaded. */
function energy(
  all: readonly { readonly at: Vec; readonly full: number }[],
  r: number,
): Element[] {
  const on = all.filter((a) => a.full > 0.5);
  const off = all.filter((a) => a.full <= 0.5);
  const some = (
    key: string,
    which: readonly { readonly at: Vec; readonly full: number }[],
    fill: string,
    edge: string,
  ): Element[] =>
    which.length === 0
      ? []
      : part(key, [
          dots(
            which.map(({ at }) => [...at, r] as const),
            fill,
            { key: "energy" },
          ),
          hoops(
            which.map(({ at }) => [...at, r] as const),
            edge,
            0.018,
          ),
        ]);
  return [
    ...some("adp", off, HUES.spent, "#a8a695"),
    ...some("atp", on, HUES.atp, "#9a6d00"),
  ];
}

/** A proton: a dot with a plus on it, where there is room for one. */
function protons(all: readonly Vec[], r: number, opacity = 1): Element[] {
  return all.length === 0
    ? []
    : part(
        "protons",
        [
          dots(
            all.map(([x, y]) => [x, y, r] as const),
            HUES.proton,
            { key: "charge" },
          ),
          ...(r < 0.04
            ? []
            : [
                strokes(
                  all.flatMap(([x, y]): Vec[][] => [
                    [
                      [x - 0.55 * r, y],
                      [x + 0.55 * r, y],
                    ],
                    [
                      [x, y - 0.55 * r],
                      [x, y + 0.55 * r],
                    ],
                  ]),
                  "#ffffff",
                  0.28 * r,
                ),
              ]),
        ],
        opacity,
      );
}

/** The carriers, each colored by how much it holds: those alike are one shape. */
function pills(
  key: string,
  all: readonly { readonly at: Vec; readonly load: number }[],
  fill: string,
): Element[] {
  const some = (
    name: string,
    which: readonly { readonly at: Vec; readonly load: number }[],
  ): Element[] => {
    const load = which[0]?.load ?? 0;
    const shapes = which.map(({ at: [x, y] }) => sac(x, y, 0.145, 0.07));
    return which.length === 0
      ? []
      : [
          facets(shapes, mix(HUES.spent, fill, load), { key: name }),
          walls(shapes, mix("#a8a695", darker(fill, 0.14), load), 0.016),
        ];
  };
  const first = all[0]?.load;
  return all.length === 0
    ? []
    : part(key, [
        ...some(
          "carrier",
          all.filter((c) => c.load === first),
        ),
        ...some(
          "others",
          all.filter((c) => c.load !== first),
        ),
      ]);
}

// ----- One mitochondrion, cut open -------------------------------------------------------

const BODY = { half: 2.72, tall: 1.4, x: 0.22 } as const;
const CYCLE = { at: [-1.56, 0] as Vec, r: 0.62 } as const;
/** Each crista: where it folds in from, and whether from above. */
const CRISTAE = [
  { x: -0.4, top: true },
  { x: 0.2, top: false },
  { x: 0.8, top: true },
  { x: 1.4, top: false },
  { x: 2, top: true },
] as const;
const FOLD = { half: 0.14, deep: 1.72 } as const;
/** The matrix between two folds: four columns, in the middle of each. */
const COLUMNS = [-0.1, 0.5, 1.1, 1.7] as const;

/** Half the height of its outline, `d` in from its edge, at `x` from its middle. */
function tallAt(x: number, d: number): number {
  const u = clamp(Math.abs(x) / (BODY.half - d));
  return (BODY.tall - d) * libm.pow(1 - libm.pow(u, 3.2), 1 / 2.4);
}
const bodyLoop = (d: number): Vec[] => {
  const n = 44;
  const xs = Array.from(
    { length: n + 1 },
    (_, i) => -(BODY.half - d) * libm.cos((Math.PI * i) / n),
  );
  return [
    ...xs.map((x): Vec => [BODY.x + x, -tallAt(x, d)]),
    ...xs
      .slice(1, -1)
      .reverse()
      .map((x): Vec => [BODY.x + x, tallAt(x, d)]),
  ];
};

/** The inner membrane's outline `d` in from it: the body's, folded in at each crista. */
function innerLoop(d: number): Vec[] {
  const gap = 0.16 + d;
  const loop = (top: boolean): Vec[] => {
    const s = top ? 1 : -1;
    const folds = CRISTAE.filter((c) => c.top === top);
    const n = 60;
    const out: Vec[] = [];
    const half = FOLD.half + d;
    for (let i = 0; i <= n; i++) {
      const x = -(BODY.half - gap) * libm.cos((Math.PI * i) / n);
      const wx = BODY.x + x;
      if (folds.some((f) => Math.abs(wx - f.x) < half + 0.02)) {
        continue;
      }
      out.push([wx, s * tallAt(x, gap)]);
    }
    for (const f of folds) {
      const edge = (side: number): number =>
        s * tallAt(f.x + side * half - BODY.x, gap);
      const end = s * (tallAt(f.x - BODY.x, gap) - FOLD.deep - d);
      const at = out.findIndex(([x]) => x > f.x);
      out.splice(
        at,
        0,
        [f.x - half, edge(-1)],
        [f.x - half, end + s * half],
        ...[150, 120, 90, 60, 30].map((a): Vec => [
          f.x + half * libm.cos(a * DEG),
          end + s * half - s * half * libm.sin(a * DEG),
        ]),
        [f.x + half, end + s * half],
        [f.x + half, edge(1)],
      );
    }
    return out;
  };
  return [...loop(false), ...loop(true).slice(1, -1).reverse()];
}

const OUTSIDE = {
  sugar: [-3.05, 1.42] as Vec,
  begun: [-2.78, 1.06] as Vec,
} as const;

/** Where a carrier is loaded, and where on the folds it gives up what it holds. */
const LOADS: readonly Vec[] = [
  [-3.2, 0.62],
  ...[0, 1, 2, 3, 4].map((i): Vec => [-0.77, 0.56 - 0.28 * i]),
];
const column = (i: number, y: number): Vec => [COLUMNS[i]!, y];
const GIVES: readonly Vec[] = [
  column(0, 0.36),
  column(0, -0.36),
  column(1, 0.36),
  column(1, -0.36),
  column(2, 0.36),
  column(2, -0.36),
];
const GAS: readonly Vec[] = [column(0, 0), column(1, 0), column(2, 0)];

const waterFrom = (i: number): Vec => [-3.28 + 0.1 * i, -0.62 - 0.36 * i];

function atomsAt(r: number): Atom[] {
  const [begun, taken, joined] = [begunAt(r), takenAt(r), joinedAt(r)];
  const out: Atom[] = [];
  const sugar = along(
    [OUTSIDE.sugar, OUTSIDE.begun, [-2.3, 0.6], CYCLE.at],
    lerp(0.22 * eased(r, 0, 0.3), 1, eased(r, 0.6, 1)),
  );
  const off = (c: Vec, d: Vec): Vec => add(c, d);
  const leaves = eased(r, 2, 3);
  const gasOut = (m: number): Vec =>
    along(
      [
        spoke(CYCLE.at, 0.3, (90 + 120 * m) * DEG),
        [-2.2, 0.25 - 0.25 * m],
        [-3.12, 0.4 - 0.42 * m],
      ],
      leaves,
    );
  const waterIn = (i: number): Vec =>
    along(
      [waterFrom(i), [-2.4, -0.5], spoke(CYCLE.at, 0.42, (30 + 120 * i) * DEG)],
      eased(r, 0.3, 1),
    );
  const waterOut = (k: number): Vec => {
    const from = add(GAS[Math.floor(k / 2)]!, [0, k % 2 === 0 ? 0.13 : -0.13]);
    const way = eased(r, 3 + 0.04 * k, 3.76 + 0.04 * k);
    return along(
      [from, [from[0], -1.02], [from[0] + (k % 2 === 0 ? -0.15 : 0.15), -1.72]],
      way,
    );
  };
  const carrier = (i: number): Vec => carrierAt(r, i);
  const held = (i: number, j: number): Vec =>
    off(carrier(i), [(j === 0 ? -1 : 1) * 0.07, 0.075]);
  const CO = begun > 0.5 ? "pyruvate" : "sugar";
  for (let m = 0; m < CARBONS; m++) {
    const gone = gasOut(m);
    out.push({
      element: "carbon",
      of: taken > 0.5 ? "carbonDioxide" : CO,
      which: taken > 0.5 ? m : 0,
      at: mid(off(sugar, SUGAR.carbon[m]!), gone, taken),
    });
    // Each carbon dioxide takes one oxygen of the sugar's, and one of the water's.
    out.push({
      element: "oxygenOfSugar",
      of: taken > 0.5 ? "carbonDioxide" : CO,
      which: taken > 0.5 ? m : 0,
      at: mid(off(sugar, SUGAR.oxygen[m]!), off(gone, [-IN_CO2, 0]), taken),
    });
    out.push({
      element: "oxygenOfSugar",
      of: taken > 0.5 ? "carbonDioxide" : "water",
      which: m,
      at: mid(waterIn(m), off(gone, [IN_CO2, 0]), taken),
    });
  }
  // Oxygen comes in on its side and waits on end, clear of the folds beside it.
  const turn = 90 * DEG * eased(r, 0.1, 1);
  for (let m = 0; m < CARBONS; m++) {
    const c = along(
      [[0.5 + 0.55 * m, 1.78 - 0.04 * (m % 2)], [COLUMNS[m]!, 1.2], GAS[m]!],
      eased(r, 0.1, 1),
    );
    for (const side of [0, 1]) {
      const k = 2 * m + side;
      out.push({
        element: "oxygenIn",
        of: joined > 0.5 ? "newWater" : "oxygen",
        which: joined > 0.5 ? k : m,
        at: mid(
          off(c, [
            (side === 0 ? -1 : 1) * IN_O2 * libm.cos(turn),
            (side === 0 ? 1 : -1) * IN_O2 * libm.sin(turn),
          ]),
          waterOut(k),
          joined,
        ),
      });
    }
  }
  // The sugar's six hydrogens, then the waters' six: two to a carrier.
  for (let h = 0; h < 2 * CARRIERS; h++) {
    const i = Math.floor(h / 2);
    const j = h % 2;
    const early = h < 2;
    const left = early ? begun : taken;
    const from =
      h < 6
        ? off(sugar, SUGAR.hydrogen[h]!)
        : off(waterIn(Math.floor((h - 6) / 2)), IN_WATER[j]!);
    const free = joined > 0.5;
    out.push({
      element: "hydrogen",
      of: free ? "newWater" : left > 0.5 ? "hydrogen" : h < 6 ? CO : "water",
      which: i,
      at: mid(
        mid(from, held(i, j), left),
        off(waterOut(i), IN_WATER[j]!),
        joined,
      ),
    });
  }
  return out;
}

/** Past the open end of each fold, so a carrier goes through the matrix and no membrane. */
const ROUND: readonly Vec[] = [
  [-0.4, -0.86],
  [0.2, 0.86],
  [0.8, -0.86],
];

/** The first is loaded outside, and what it holds is passed in; the rest are loaded in the matrix. */
function carrierAt(r: number, i: number): Vec {
  const home: Vec = i === 0 ? [-0.77, 0.84] : LOADS[i]!;
  if (r < 2) {
    return i === 0
      ? along([LOADS[0]!, [-2.3, 0.94], [-1.4, 0.94], home], eased(r, 1.2, 2))
      : home;
  }
  const way = [home, ...ROUND.slice(0, 1 + Math.floor(i / 2)), GIVES[i]!];
  return along(way, eased(r, 2, 2.35) * (1 - eased(r, 3, 4)));
}

/** Where each ATP is made: one outside, one by the cycle, and the rest on the folds. */
const ATP_AT: readonly Vec[] = [
  [-2.42, 1.46],
  [-1.56, -0.9],
  ...COLUMNS.flatMap((_, i) =>
    (i === 3 ? [0.5, 0.2, -0.1, -0.4, -0.7] : [0.66, 0.9, -0.66]).map((y) =>
      column(i, y),
    ),
  ),
];

export interface Counted {
  readonly atoms: Atom[];
  readonly protonsOut: number;
  readonly atp: number;
}

const fullAt = (r: number, i: number): number =>
  i === 0
    ? ramp(r, 0.4, 0.7)
    : i === 1
      ? ramp(r, 1.5, 1.85)
      : ramp(r, 3.12 + (0.7 * (i - 2)) / 13, 3.24 + (0.7 * (i - 2)) / 13);

/** Each proton's place in a fold, and beside it. */
const HELD_OUT_THERE: readonly (readonly [Vec, Vec])[] = Array.from(
  { length: PUMPED },
  (_, i): readonly [Vec, Vec] => {
    const f = CRISTAE[i % CRISTAE.length]!;
    const k = Math.floor(i / CRISTAE.length);
    const side = k % 2 === 0 ? -1 : 1;
    const row = Math.floor(k / 2);
    const s = f.top ? 1 : -1;
    const y = s * (0.98 - 0.235 * row - 0.05 * hashed(i, 3));
    return [
      [f.x + side * (0.3 + 0.06 * hashed(i, 5)), y - s * 0.02],
      [f.x + side * 0.042, y],
    ];
  },
);

function mitochondrion(b: RespirationBuild): Drawing {
  const r = b.respire;
  const atoms = atomsAt(r);
  const outer = darker(b.color, 0.06);
  const matrix = mix(b.color, "#fff6ee", 0.74);
  const load = (i: number): number =>
    (i === 0 ? begunAt(r) : takenAt(r)) * (1 - joinedAt(r));
  const at = LOADS.map((_, i) => carrierAt(r, i));
  const there = r > 2.3 && r < 3.98;
  const pumped = HELD_OUT_THERE.map(([from, to], i): Vec => {
    const up = eased(r, 2.35 + 0.005 * i, 2.7 + 0.005 * i);
    const down = eased(r, 3.05 + 0.011 * i, 3.3 + 0.011 * i);
    return mid(from, to, up * (1 - down));
  });
  const seen = pumped.filter((_, i) => r < 3.32 + 0.011 * i);
  const arcs = [0, 1, 2].map((i): Vec[] =>
    Array.from({ length: 9 }, (_, j) =>
      spoke(CYCLE.at, CYCLE.r, (80 - 120 * i - 11 * j) * DEG),
    ),
  );
  const ring = darker(b.color, 0.2);
  return {
    els: [
      ...part("cytoplasm", [
        facets([cell(-3.5, -1.95, 7, 3.9, 0.16)], "#f3f1e8", { key: "sheet" }),
      ]),
      ...part("outerMembrane", [
        facets([bodyLoop(0)], outer, { key: "outer" }),
        facets([bodyLoop(0.05)], lighter(b.color, 0.2)),
      ]),
      ...part("innerMembrane", [
        facets([innerLoop(0)], darker(b.color, 0.14), { key: "inner" }),
      ]),
      ...part("matrix", [facets([innerLoop(0.05)], matrix, { key: "fluid" })]),
      ...part("citricAcidCycle", [
        strokes(arcs, ring, 0.055),
        facets(
          arcs.map((arc, i) =>
            headAt(arc.at(-1)!, (80 - 120 * i - 88 - 90) * DEG, 0.12),
          ),
          ring,
        ),
      ]),
      ...(there ? protons(seen, 0.03, ramp(r, 2.3, 2.45)) : []),
      ...energy(
        ATP_AT.map((p, i) => ({ at: p, full: fullAt(r, i) })),
        0.076,
      ),
      ...pills(
        "nadh",
        at.slice(0, COUNTS.nadh).map((p, i) => ({ at: p, load: load(i) })),
        HUES.nadh,
      ),
      ...pills(
        "fadh2",
        at.slice(COUNTS.nadh).map((p) => ({ at: p, load: load(CARRIERS - 1) })),
        HUES.fadh2,
      ),
      ...(
        [
          "newWater",
          "water",
          "oxygen",
          "hydrogen",
          "carbonDioxide",
          "pyruvate",
          "sugar",
        ] as const
      ).flatMap((of) => molecules(atoms, of, 1)),
    ],
    anchors: {
      ...pointed(atoms),
      outerMembrane: bodyLoop(0.02)[70]!,
      innerMembrane: [BODY.x - 1.5, -tallAt(-1.5, 0.18)],
      cristae: [CRISTAE[4].x, 0.55],
      matrix: [-0.86, -0.98],
      citricAcidCycle: spoke(CYCLE.at, CYCLE.r, 200 * DEG),
      cytoplasm: [3.2, -1.6],
      nadh: at[2]!,
      fadh2: at[5]!,
      ...(there && seen.length > 0 ? { protons: seen[0]! } : {}),
      ...(r > 0.6 ? { atp: ATP_AT[r > 3.9 ? 4 : 0]! } : {}),
      adp: ATP_AT[12]!,
    },
  };
}

/** A part of many molecules is pointed at on one of them. */
function pointed(atoms: readonly Atom[]): Record<string, Vec> {
  const out: Record<string, Vec> = {};
  for (const a of atoms) {
    const was = out[a.of];
    if (was === undefined) {
      out[a.of] = a.at;
    }
  }
  return out;
}

/** What is counted at a moment: every atom, the protons across, and the ATP made. */
export function respirationCounts(r: number): Counted {
  const across = HELD_OUT_THERE.filter(
    (_, i) =>
      eased(r, 2.35 + 0.005 * i, 2.7 + 0.005 * i) > 0.5 &&
      eased(r, 3.05 + 0.011 * i, 3.3 + 0.011 * i) < 0.5,
  ).length;
  return {
    atoms: atomsAt(r),
    protonsOut: across,
    atp: ATP_AT.filter((_, i) => fullAt(r, i) > 0.5).length,
  };
}

// ----- A stretch of the inner membrane ------------------------------------------------

const ONE = -2.75;
const TWO = -1.62;
const THREE = -0.6;
const FOUR = 0.72;
const SYNTHASE = 2.4;
/** What two carriers give: their electrons, and the protons pumped for them at each complex. */
const PAIRS = 2;
export const PUMPS = [
  { name: "complexI", x: ONE, wait: 0.72, each: 4 },
  { name: "complexIII", x: THREE, wait: 0, each: 4 },
  { name: "complexIV", x: FOUR, wait: 0.72, each: 2 },
] as const;
/** The wheel of ATP synthase, in mammals eight subunits round. */
export const WHEEL = 8;
const HEAD = { y: -1.28, tall: 0.36 } as const;

export const MEMBRANE_PROTONS = PUMPS.reduce((s, p) => s + p.each * PAIRS, 0);
/** Those that come back in what is shown: a seat of the wheel each, for one turn. */
export const BACK = WHEEL;
/** A turn passes the three places in its head that make ATP. */
export const MEMBRANE_ATP = 3;

interface Crossing {
  readonly x: number;
  readonly from: Vec;
  readonly out: Vec;
  readonly home: Vec;
  readonly when: number;
}
const CROSSINGS: readonly Crossing[] = PUMPS.flatMap(({ x, wait, each }, c) =>
  Array.from({ length: each * PAIRS }, (_, i): Omit<Crossing, "home"> => {
    const across = (i % 4) - 1.5;
    const row = Math.floor(i / 4);
    return {
      x: x + across * 0.07,
      from: [x + wait + across * 0.2, -1.02 - 0.26 * row - 0.1 * (i % 2)],
      out: [x + across * 0.27, 0.84 + 0.28 * row + 0.1 * (i % 2)],
      when: 2.2 + 0.2 * c + 0.06 * row,
    };
  }),
).map((c, i): Crossing => {
  // Back by the wheel, and off to either side of the head.
  const side = i % 2 === 0 ? -1 : 1;
  const k = Math.floor(i / 2);
  return {
    ...c,
    home: [
      SYNTHASE + side * (0.78 + 0.2 * (k % 2)),
      -0.62 - 0.22 * Math.floor(k / 2),
    ],
  };
});

function protonAt(r: number, i: number): Vec {
  const c = CROSSINGS[i]!;
  if (r < 3) {
    const t = ramp(r, c.when, c.when + 0.3);
    return along([c.from, [c.x, -0.5], [c.x, 0.5], c.out], t);
  }
  // Those nearest go first, and the rest wait their turn.
  const order = CROSSINGS.length - 1 - i;
  if (order >= BACK) {
    return c.out;
  }
  const t = ramp(r, 3.02 + 0.085 * order, 3.3 + 0.085 * order);
  return along(
    [
      c.out,
      [SYNTHASE + 0.1, 0.7],
      [SYNTHASE + 0.1, -0.5],
      [c.home[0], -0.5],
      c.home,
    ],
    t,
  );
}
/** How far the wheel has turned. */
const turnAt = (r: number): number => ramp01(r, 3.1, 3.95);
const ramp01 = (t: number, a: number, b: number): number =>
  clamp((t - a) / (b - a));

const blob = (
  x: number,
  y0: number,
  y1: number,
  half: number,
  waist = 0.1,
): Vec[] =>
  Array.from({ length: 28 }, (_, i): Vec => {
    const a = (i / 28) * 2 * Math.PI;
    const s = libm.sin(a);
    const c = libm.cos(a);
    const y = (y0 + y1) / 2 + ((y1 - y0) / 2) * s;
    const square = libm.pow(Math.abs(c), 0.55) * Math.sign(c);
    const in_ = 1 - waist * libm.exp(-((y * y) / 0.06));
    return [x + half * square * in_, y];
  });

function membrane(b: RespirationBuild): Drawing {
  const r = b.respire;
  const lipid = mix(b.color, "#f2d9a8", 0.5);
  const heads: [number, number, number][] = [];
  const tails: Vec[][] = [];
  for (let x = -3.42; x <= 3.43; x += 0.114) {
    for (const s of [-1, 1]) {
      heads.push([x, s * 0.24, 0.052]);
      for (const d of [-0.02, 0.02]) {
        tails.push([
          [x + d, s * 0.2],
          [x + d * 1.4, s * 0.12],
          [x + d, s * 0.03],
        ]);
      }
    }
  }
  const carried = eased(r, 1, 2);
  const given = eased(r, 2.05, 2.3);
  const carriers = [0, 1].map((i): Vec =>
    mid(
      mid(
        [-3.3 + 0.5 * i, -1.84],
        [ONE - 0.5 + 0.48 * i, -1.16 - 0.22 * i],
        carried,
      ),
      [-3.2 + 0.6 * i, -1.78],
      eased(r, 3, 4),
    ),
  );
  const full = carried * (1 - given);
  // The electrons, two from each.
  const flowing = r >= 2.02 && r < 2.97;

  const on = (a: number, z_: number): number => eased(r, a, z_);
  // What carries them: one to and fro in the membrane, one along its face.
  const q: Vec = [
    lerp(ONE + 0.52, THREE - 0.42, on(2.2, 2.45) - on(2.6, 2.85)),
    0.12,
  ];
  const cytc: Vec = [
    lerp(THREE + 0.4, FOUR - 0.42, on(2.52, 2.72) - on(2.78, 2.95)),
    0.43,
  ];
  const load: Vec =
    r < 2.2
      ? mid([ONE - 0.2, -0.85], q, on(2.03, 2.2))
      : r < 2.45
        ? q
        : r < 2.52
          ? mid([THREE - 0.42, 0.12], cytc, on(2.45, 2.52))
          : r < 2.72
            ? cytc
            : mid([FOUR - 0.42, 0.43], [FOUR, -0.62], on(2.72, 2.9));
  const electrons = [0, 1, 2, 3].map((i): Vec => [
    load[0] + (i % 2 === 0 ? -0.055 : 0.055),
    load[1] + (i < 2 ? -0.055 : 0.055),
  ]);
  // Oxygen takes them and four hydrogens, and is two waters.
  const joined = on(2.74, 2.97);
  const gas: Vec = mid([FOUR + 0.05, -1.75], [FOUR, -0.92], carried);
  const away = eased(r, 3, 4);
  const waters = [0, 1].map((i): Vec => [
    FOUR - 0.22 + 0.44 * i,
    lerp(-0.96, -1.56, away),
  ]);
  const oxygens = [0, 1].map((i): Vec =>
    mid(add(gas, [(i === 0 ? -1 : 1) * IN_O2, 0]), waters[i]!, joined),
  );
  const hydrogens = [0, 1, 2, 3].map((i): Vec => {
    const c = Math.floor(i / 2);
    const heldAt = add(carriers[c]!, [(i % 2 === 0 ? -1 : 1) * 0.07, 0.075]);
    const let_ = along(
      [
        add(heldAt, [0, 0]),
        [-1.4, -1.6 - 0.06 * i],
        [FOUR - 0.5, -1.5 - 0.05 * i],
        add(waters[c]!, IN_WATER[i % 2]!),
      ],
      on(2.1, 2.95),
    );
    return let_;
  });
  const here = CROSSINGS.map((_, i) => protonAt(r, i));
  // The wheel, its subunits going round behind and in front.
  const turn = turnAt(r) * 360;
  const spokes = Array.from({ length: WHEEL }, (_, i) => ({
    i,
    a: (i / WHEEL) * 360 + turn,
  })).filter(({ a }) => libm.cos(a * DEG) > 0.05);
  const bar = (a: number): Vec[] => {
    const x = SYNTHASE + 0.31 * libm.sin(a * DEG);
    const half = 0.115 * libm.cos(a * DEG) + 0.012;
    return blob(x, -0.31, 0.31, half, 0);
  };
  const lean = 0.07 * libm.sin(turn * DEG);
  const wheel = "#d98a3a";
  const headA = "#c9d3e6";
  const headB = "#8ea6cf";
  const made = Array.from({ length: MEMBRANE_ATP }, (_, i) => ({
    at: [SYNTHASE - 0.26 + 0.26 * i, -1.86] as Vec,
    full: ramp01(r, 3.3 + 0.28 * i, 3.4 + 0.28 * i),
  }));
  const complex = (key: string, loops: Vec[][], fill: string): Element[] =>
    part(key, [
      soft(loops, fill, { key: "protein" }),
      walls(loops, darker(fill, 0.16), 0.022),
    ]);
  const hydrogenOf = joined > 0.5 ? "newWater" : "hydrogen";
  const watery: Atom[] = [
    ...oxygens.map((p, i): Atom => ({
      element: "oxygenIn",
      of: joined > 0.5 ? "newWater" : "oxygen",
      which: i,
      at: p,
    })),
    ...(r < 1.5
      ? []
      : hydrogens.map((p, i): Atom => ({
          element: "hydrogen",
          of: hydrogenOf,
          which: i,
          at: p,
        }))),
  ];
  return {
    els: [
      ...part("intermembraneSpace", [
        facets([cell(-3.5, 0, 7, 1.75, 0.1)], mix(b.color, "#ffffff", 0.82), {
          key: "above",
        }),
      ]),
      ...part("matrix", [
        facets(
          [cell(-3.5, -2.05, 7, 2.05, 0.1)],
          mix(b.color, "#fff6ee", 0.7),
          {
            key: "fluid",
          },
        ),
      ]),
      ...part("innerMembrane", [
        facets(
          [
            [
              [-3.5, -0.26],
              [3.5, -0.26],
              [3.5, 0.26],
              [-3.5, 0.26],
            ],
          ],
          mix(lipid, "#ffffff", 0.45),
          { key: "inner" },
        ),
        strokes(tails, darker(lipid, 0.06), 0.016),
        dots(heads, darker(lipid, 0.12)),
      ]),
      ...complex(
        "complexI",
        [
          blob(ONE + 0.08, -0.34, 0.36, 0.46),
          blob(ONE - 0.2, -0.98, -0.2, 0.22, 0),
        ],
        "#7fb08a",
      ),
      ...complex("complexII", [blob(TWO, -0.78, -0.04, 0.2, 0)], "#b9a35e"),
      ...complex("complexIII", [blob(THREE, -0.62, 0.42, 0.32)], "#6f9fc4"),
      ...complex("complexIV", [blob(FOUR, -0.52, 0.4, 0.32)], "#c58a9a"),
      ...part("ubiquinone", [
        soft([blob(q[0], q[1] - 0.1, q[1] + 0.1, 0.12, 0)], "#e9b949", {
          key: "protein",
        }),
        walls([blob(q[0], q[1] - 0.1, q[1] + 0.1, 0.12, 0)], "#8a6410", 0.016),
      ]),
      ...part("cytochromeC", [
        soft([blob(cytc[0], 0.31, 0.55, 0.13, 0)], "#d0583f", {
          key: "protein",
        }),
        walls([blob(cytc[0], 0.31, 0.55, 0.13, 0)], "#7d2a1c", 0.016),
      ]),
      ...part("atpSynthase", [
        // What holds the head still while the wheel turns.
        strokes(
          [
            [
              [SYNTHASE + 0.46, 0.2],
              [SYNTHASE + 0.56, -0.5],
              [SYNTHASE + 0.5, -1.2],
              [SYNTHASE + 0.28, -1.6],
            ],
          ],
          "#6f7f9d",
          0.07,
        ),
        soft([blob(SYNTHASE + 0.46, -0.3, 0.3, 0.14, 0)], "#9aa8c2", {
          key: "holder",
        }),
        strokes(
          [
            [
              [SYNTHASE, -0.28],
              [SYNTHASE + lean, -0.66],
              [SYNTHASE - 0.3 * lean, -1.3],
            ],
          ],
          darker(wheel, 0.12),
          0.12,
          { key: "stalk" },
        ),
        soft(
          spokes.map(({ a }) => bar(a)),
          wheel,
          { key: "wheel" },
        ),
        walls(
          spokes.map(({ a }) => bar(a)),
          darker(wheel, 0.18),
          0.014,
        ),
        // One of them is marked, so that the turning shows.
        ...(spokes.some(({ i }) => i === 0)
          ? [soft([bar(turn)], darker(wheel, 0.24), { key: "marked" })]
          : []),
        soft(
          [-0.3, 0.3].map((x) =>
            blob(SYNTHASE + x, HEAD.y - HEAD.tall, HEAD.y + HEAD.tall, 0.2, 0),
          ),
          headB,
        ),
        soft(
          [
            blob(
              SYNTHASE,
              HEAD.y - HEAD.tall - 0.03,
              HEAD.y + HEAD.tall + 0.03,
              0.2,
              0,
            ),
          ],
          headA,
          { key: "head" },
        ),
        walls(
          [-0.3, 0.3, 0].map((x) =>
            blob(
              SYNTHASE + x,
              HEAD.y - HEAD.tall - (x === 0 ? 0.03 : 0),
              HEAD.y + HEAD.tall + (x === 0 ? 0.03 : 0),
              0.2,
              0,
            ),
          ),
          "#5c6f95",
          0.018,
        ),
      ]),
      ...protons(here, 0.07),
      ...energy(made, 0.085),
      ...pills(
        "nadh",
        carriers.map((p) => ({ at: p, load: full })),
        HUES.nadh,
      ),
      ...(["hydrogen", "oxygen", "newWater"] as const).flatMap((of) =>
        molecules(watery, of, 1),
      ),
      ...(flowing
        ? part("electrons", [
            dots(
              electrons.map(([x, y]) => [x, y, 0.05] as const),
              HUES.electron,
              { key: "charge" },
            ),
            hoops(
              electrons.map(([x, y]) => [x, y, 0.05] as const),
              "#ffffff",
              0.014,
            ),
          ])
        : []),
    ],
    anchors: {
      ...pointed(watery),
      intermembraneSpace: [-1.6, 1.4],
      matrix: [-1.2, -0.95],
      innerMembrane: [3.3, 0.24],
      complexI: [ONE + 0.3, -0.1],
      complexII: [TWO, -0.5],
      complexIII: [THREE, -0.4],
      complexIV: [FOUR + 0.1, 0.1],
      ubiquinone: q,
      cytochromeC: cytc,
      atpSynthase: [SYNTHASE - 0.3, HEAD.y],
      wheel: [SYNTHASE, 0],
      nadh: carriers[1]!,
      protons: here[here.length - 1]!,
      ...(flowing ? { electrons: electrons[0]! } : {}),
      ...(made[0]!.full > 0.5 ? { atp: made[0]!.at } : {}),
      ...(made[2]!.full <= 0.5 ? { adp: made[2]!.at } : {}),
    },
  };
}

/** What the membrane's view counts at a moment, for its tests: protons out, ATP made, how far round the wheel is. */
export const membraneCounts = (
  r: number,
): { out: number; atp: number; turns: number } => ({
  out: CROSSINGS.filter((_, i) => protonAt(r, i)[1] > 0.3).length,
  atp: Array.from({ length: MEMBRANE_ATP }, (_, i) => i).filter(
    (i) => r > 3.35 + 0.28 * i,
  ).length,
  turns: turnAt(r),
});

// ----- The component ------------------------------------------------------------------

const draw = (b: RespirationBuild): Drawing =>
  b.view === "mitochondrion" ? mitochondrion(b) : membrane(b);

const SOLID: Readonly<Record<View, readonly string[]>> = {
  mitochondrion: ["outerMembrane"],
  membrane: ["atpSynthase", "complexI", "complexII", "complexIII", "complexIV"],
};
const INKED = ["outer", "inner", "protein"];

const REACH: Readonly<Record<View, readonly [number, number, number, number]>> =
  {
    mitochondrion: [-3.52, -1.97, 3.52, 1.97],
    membrane: [-3.52, -2.07, 3.52, 1.77],
  };

/** The layout box: the view's, the same at every count. */
export const respirationBounds = (
  b: Pick<RespirationBuild, "view">,
): readonly [number, number, number, number] => REACH[b.view];

/** Every part some view draws at some count, in words. */
const NAMES: Readonly<Record<string, string>> = {
  sugar: "the sugar",
  pyruvate: "pyruvate",
  water: "the water taken in",
  oxygen: "oxygen",
  carbonDioxide: "carbon dioxide",
  hydrogen: "the hydrogen on its carriers",
  newWater: "the new water",
  cytoplasm: "the cell round it",
  outerMembrane: "the outer membrane",
  innerMembrane: "the inner membrane",
  matrix: "the matrix",
  citricAcidCycle: "the citric acid cycle",
  nadh: "NADH",
  fadh2: "FADH2",
  atp: "ATP",
  adp: "ADP",
  protons: "protons",
  intermembraneSpace: "the intermembrane space",
  complexI: "complex I",
  complexII: "complex II",
  complexIII: "complex III",
  complexIV: "complex IV",
  ubiquinone: "ubiquinone",
  cytochromeC: "cytochrome c",
  atpSynthase: "ATP synthase",
  electrons: "electrons",
};

function absentOf(b: RespirationBuild): Record<string, string> {
  const here = drawnKeys(draw(b).els);
  const out: Record<string, string> = {};
  const halves = Array.from({ length: 2 * LAST + 1 }, (_, i) => i / 2);
  for (const key of Object.keys(NAMES)) {
    if (here.has(key)) {
      continue;
    }
    const counts = halves.filter((respire) =>
      drawnKeys(draw({ ...b, respire }).els).has(key),
    );
    if (counts.length > 0) {
      out[key] =
        `${NAMES[key]} is not there at this count: it is drawn at "respire" ${counts.join(", ")}`;
      continue;
    }
    const view = RESPIRATION_VIEWS.find((v) => v !== b.view)!;
    out[key] =
      `${NAMES[key]} is not drawn at this size: "view" "${view}" draws it`;
  }
  return out;
}

const props = z.object({
  /** Respiration by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** One mitochondrion cut open, or a stretch of its inner membrane. */
  view: z.enum(RESPIRATION_VIEWS).default("mitochondrion"),
  /** Half a glucose burned, 0 to 4; RESPIRE_STEPS has the stops. */
  respire: z.number().default(0),
  /** The color of its membranes. */
  color: z.string().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): RespirationBuild {
  if (p.respire < 0 || p.respire > LAST) {
    throw new RenderError(
      `"respire" runs from 0 to ${LAST}, not ${p.respire}`,
      "respire",
    );
  }
  return {
    view: p.view,
    respire: p.respire,
    color: p.color === undefined ? "#d9774e" : named(p.color, {}),
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build its props make, for its tests. */
export const respirationBuild = (
  given: Record<string, unknown>,
): RespirationBuild => buildOf(props.parse(given));

export const Respiration = component({
  describe:
    "How a cell gets its energy out of sugar: view is mitochondrion (one cut open) or membrane (a stretch of its inner membrane).",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "respiration", trueColor: true, scaleWidth: true },
        lined(draw(b).els, b.outline, SOLID[b.view], INKED),
      ),
    ];
  },
  anchors: (p: Props) => draw(buildOf(p)).anchors,
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => respirationBounds(buildOf(p)),
});
