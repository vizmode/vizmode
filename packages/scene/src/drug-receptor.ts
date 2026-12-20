/**
 * DrugReceptor: how a drug acts on a receptor (notebooks/assets.md, "how
 * a drug acts on its receptor"). A stretch of a cell's membrane is cut
 * through to Membrane's scale and colors, with eight receptors in it,
 * each a G protein-coupled receptor with a pocket open to the outside
 * and a G protein docked under it.
 *
 * The body's own signal, histamine as Allergy colors it or adrenaline,
 * fits the pocket and turns the receptor on: the G protein's alpha
 * subunit takes a GTP for its GDP and leaves, messages spread inside,
 * and the cell pulls in. How it does is the cell's own: histamine's
 * lines a small vessel, and a bundle of filaments without stripes draws
 * its edge off the cell beside it, so that fluid leaks between them, as
 * Allergy draws the vessel; adrenaline's is a heart muscle cell, and its
 * sarcomeres shorten. An agonist fits the same pocket and turns it on
 * too. An antagonist fits it and turns nothing on, and the signal that
 * comes can't reach the pocket under it. The dose decides how many
 * receptors the drug takes, a share that nears all of them and never
 * quite reaches it.
 *
 * With `elsewhere`, a second cell beside the first has other receptors,
 * which the drug doesn't fit: it reaches that cell as it reaches the
 * first, and does nothing there.
 */

import { HUES as ALLERGY } from "./allergy.ts";
import { lined, part } from "./cell-draw.ts";
import {
  darker,
  dots,
  facets,
  put,
  putAll,
  roundOutline,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { PALETTE } from "./membrane.ts";
import { NM, THICK } from "./membrane-types.ts";
import { HUES as BLOOD } from "./gas-exchange.ts";
import { eased } from "./photosynthesis.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The receptors drawn: the histamine H1 receptor, or the beta-1 adrenergic receptor. */
export const RECEPTORS = ["H1", "beta1"] as const;
export const DRUGS = ["none", "agonist", "antagonist"] as const;

/** The most `dose` may be: the doses that would take half the receptors. */
export const MOST_DOSE = 20;

export interface DrugBuild {
  readonly receptor: (typeof RECEPTORS)[number];
  readonly drug: (typeof DRUGS)[number];
  readonly signal: boolean;
  readonly dose: number;
  readonly bound: number;
  readonly elsewhere: boolean;
  readonly outline?: string | undefined;
}

const HUES = {
  receptor: "#8a74c0",
  other: "#5f9a8a",
  alpha: "#3f8f9a",
  betaGamma: "#86b8be",
  gdp: "#7a6a4a",
  gtp: PALETTE.phosphate,
  messenger: "#8a5a2b",
  histamine: ALLERGY.histamine,
  adrenaline: "#d9822b",
  agonist: "#2f9e5a",
  antagonist: "#3f63b8",
  actin: "#c0566a",
  myosin: "#7a3b52",
  // The vessel's plasma, as Allergy draws what leaks from it.
  leaked: darker(BLOOD.plasma, 0.16),
  otherCytoplasm: "#e9dcc6",
} as const;

// ----- Where things are, in nanometers ----------------------------------------------

/** The receptors' middles along the membrane. */
const SPOTS = [-70, -50, -30, -10, 10, 30, 50, 70] as const;
const N = SPOTS.length;
/** The order the drug takes them in, so those taken are spread along it. */
const FIRST = [2, 5, 0, 7, 3, 6, 1, 4] as const;
const RANK = SPOTS.map((_, i) => FIRST.indexOf(i as (typeof FIRST)[number]));
const LEFT = -82;
const TOP = 34;
const BOTTOM = -36;
/** Where the first cell ends and the second begins, with `elsewhere`. */
export const JOIN = 88;
const GAP = 5;
const OTHERS = [JOIN + 26, JOIN + 46] as const;
/**
 * The edge of the cell that lines a vessel, and of the one beside it on
 * the left: where each stands at rest, touching, and how far each draws
 * back as the cells pull in.
 */
const EDGE = -91;
const DRAWN_BACK = 6;
/** The drops of fluid that leak between them, with every receptor on. */
const LEAKS = 16;
/** Where the drawing begins: past the cell beside it, where there is one. */
const leftOf = (b: DrugBuild): number => (b.receptor === "H1" ? -114 : LEFT);
const rightOf = (b: DrugBuild): number => (b.elsewhere ? JOIN + 58 : 82);
/** A receptor's reach above and below the middle of the membrane, and its half width. */
const RTOP = THICK + 4;
const RBOTTOM = THICK + 3;
const HALF = 6.2;
/** The filaments that pull, their middle and the width of one unit relaxed. */
const PULL_Y = -26;
const UNIT = 22;
const UNITS = 6;

const to = (pts: readonly Vec[]): Vec[] =>
  pts.map(([x, y]) => [x * NM, y * NM]);
const dot = ([x, y]: Vec, r: number): [number, number, number] => [
  x * NM,
  y * NM,
  r * NM,
];
const unit = ([x, y]: Vec): Vec => [x * NM, y * NM];

// ----- Shapes, about the top of a receptor's pocket ----------------------------------

/** The pocket, from its left lip down and round to its right. */
const POCKET: readonly Vec[] = [
  [-2.8, 0],
  [-2.2, -2.4],
  [-0.9, -3.2],
  [0, -2.3],
  [0.9, -3.2],
  [2.2, -2.4],
  [2.8, 0],
];
/** What fits it, from the right of its rim down and round to the left. */
const PLUG: readonly Vec[] = [
  [2.45, 0.2],
  [1.95, -2.2],
  [0.9, -2.85],
  [0, -1.95],
  [-0.9, -2.85],
  [-1.95, -2.2],
  [-2.45, 0.2],
];
const HISTAMINE: readonly Vec[] = [
  ...PLUG,
  [-2.3, 1.4],
  [-1.2, 2.4],
  [1.2, 2.4],
  [2.3, 1.4],
];
const ADRENALINE: readonly Vec[] = [
  ...PLUG,
  [-2.3, 1.4],
  [-1.4, 2.4],
  [1.0, 2.4],
  [3.2, 3.1],
  [3.7, 2.3],
  [2.3, 1.2],
];
const AGONIST: readonly Vec[] = [
  ...PLUG,
  [-2.3, 1.4],
  [-1.6, 2.3],
  [-0.9, 3.6],
  [0.9, 3.6],
  [1.6, 2.3],
  [2.3, 1.4],
];
/** An antagonist's plug under a lid wider than the pocket. */
const ANTAGONIST: readonly Vec[] = [
  ...PLUG,
  [-4.8, 0.6],
  [-5.1, 2.3],
  [-3.8, 3.3],
  [3.8, 3.3],
  [5.1, 2.3],
  [4.8, 0.6],
];
/** The other cell's receptors' pocket: narrower than any drug's plug. */
const NARROW: readonly Vec[] = [
  [-1.4, 0],
  [-1.2, -3.4],
  [1.2, -3.4],
  [1.4, 0],
];

/** A receptor's outline about its middle, its foot parted by `on`. */
function receptorAt(x: number, on: number, pocket: readonly Vec[]): Vec[] {
  const o = 0.8 * on;
  return [
    [x - HALF + 1, RTOP],
    ...pocket.map(([px, py]): Vec => [x + px, RTOP + py]),
    [x + HALF - 1, RTOP],
    [x + HALF, RTOP - 1],
    [x + HALF + o, -RBOTTOM + 1],
    [x + HALF - 1 + o, -RBOTTOM],
    [x + 0.9 + 1.1 * on, -RBOTTOM],
    [x, -RBOTTOM + 1.8 * on],
    [x - 0.9 - 1.1 * on, -RBOTTOM],
    [x - HALF + 1 - o, -RBOTTOM],
    [x - HALF - o, -RBOTTOM + 1],
    [x - HALF, RTOP - 1],
  ];
}

/** Its seven helices, as six grooves between them. */
function groovesAt(x: number, on: number): Vec[][] {
  return Array.from({ length: 6 }, (_, j) => {
    const gx = -HALF + ((j + 1) * 2 * HALF) / 7;
    const top = Math.abs(gx) < 3 ? RTOP - 3.6 : RTOP - 0.9;
    const lean = (gx < 0 ? -0.7 : 0.7) * on;
    return [
      [x + gx + lean, -RBOTTOM + 0.9],
      [x + gx, top],
    ];
  });
}

// ----- What happens ------------------------------------------------------------------

/** The share of receptors a dose takes: half at a dose of 1. */
export const shareAt = (dose: number): number => dose / (dose + 1);

/** How far the drug has taken each receptor, 0 to 1, whatever it is. */
export function takenAt(b: DrugBuild): number[] {
  if (b.drug === "none") {
    return SPOTS.map(() => 0);
  }
  const k = N * shareAt(b.dose);
  return RANK.map((r) => clamp((k - r - 0.35) / 0.3, 0, 1));
}

/** How far each drug molecule has come to its receptor. */
const drugIn = (b: DrugBuild, i: number): number =>
  eased(b.bound, 0.04 * i, 0.42 + 0.04 * i);
/** How far each of the signal has come, to its pocket or to the lid over it. */
const signalIn = (b: DrugBuild, i: number): number =>
  eased(b.bound, 0.3 + 0.03 * i, 0.72 + 0.03 * i);
/** Each receptor turned on, 0 to 1. */
export function onAt(b: DrugBuild): number[] {
  const taken = takenAt(b);
  const late = eased(b.bound, 0.78, 0.98);
  return taken.map((t) => {
    const bySignal = b.signal ? 1 - t : 0;
    const byDrug = b.drug === "agonist" ? t : 0;
    return late * clamp(bySignal + byDrug, 0, 1);
  });
}
/** How hard the cell pulls in, 0 to 1: the share of its receptors on. */
export const responseAt = (b: DrugBuild): number =>
  onAt(b).reduce((s, v) => s + v, 0) / N;

/** A place in the water, a little off the row it is on. */
const jitter = (x: number, y: number, n: number): Vec => [
  x + hashed(n, 11) - 0.5,
  y + hashed(n, 12) - 0.5,
];
/** Where receptor i's signal waits, and its drug, before they come. */
const signalHome = (i: number): Vec => jitter(SPOTS[i]! + 5, 17.5, 200 + i);
const drugHome = (i: number): Vec => jitter(SPOTS[i]! - 5, 17.5, 100 + i);
/**
 * Where the rest wait, the signal's two first and then the drug's, the
 * same places whatever the dose, so that more of it only adds to them: a
 * row above those, its places taken three apart, so that the first few
 * lie along the whole width, and as far from one another as the widest
 * molecule is wide.
 */
const ROW = 14;
const WATER: readonly Vec[] = Array.from({ length: ROW }, (_, k) =>
  jitter(LEFT + 8 + (148 / (ROW - 1)) * ((3 * k) % ROW), 28, 300 + k),
);
/** The same over the cell beside the first. */
const BESIDE: readonly Vec[] = [
  jitter(JOIN + 16, 25, 500),
  jitter(JOIN + 42, 22, 501),
];
/**
 * How many molecules of the drug float free besides those on receptors:
 * more as the dose grows, and over a cell beside, some at any dose.
 */
const looseCount = (b: DrugBuild): number =>
  b.drug === "none" || b.dose === 0
    ? 0
    : Math.max(b.elsewhere ? 2 : 1, Math.ceil(2.2 * libm.log1p(b.dose)));

interface Molecule {
  readonly at: Vec;
  readonly turn: number;
}

/** From where it waits to its seat, over the last stretch straight down. */
function arriving(from: Vec, seat: Vec, u: number, turn: number): Molecule {
  const above: Vec = [seat[0], seat[1] + 6];
  const s = clamp(u, 0, 1);
  const at: Vec =
    s < 0.7
      ? [lerp(from[0], above[0], s / 0.7), lerp(from[1], above[1], s / 0.7)]
      : [above[0], lerp(above[1], seat[1], eased(s, 0.7, 1))];
  return { at, turn: turn * (1 - eased(s, 0.4, 0.8)) };
}

// ----- Drawn ------------------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** Filaments that pull: each line, by what draws it. */
interface Filaments {
  readonly actin: Vec[][];
  readonly myosin: Vec[][];
  /** The Z-lines a muscle's sarcomeres end on; none in another cell. */
  readonly discs: Vec[][];
}

/** A heart muscle cell's: sarcomeres end to end, which shorten as `pull` goes to 1. */
function sarcomeres(pull: number): Filaments {
  const unitNow = UNIT * (1 - 0.2 * pull);
  const across = UNITS * unitNow;
  const zs = Array.from(
    { length: UNITS + 1 },
    (_, k) => -across / 2 + k * unitNow,
  );
  const actin: Vec[][] = [];
  const myosin: Vec[][] = [];
  for (let k = 0; k < UNITS; k++) {
    const z0 = zs[k]!;
    const z1 = zs[k + 1]!;
    const mid = (z0 + z1) / 2;
    for (const dy of [-2, 0, 2]) {
      actin.push(
        [
          [z0, PULL_Y + dy],
          [z0 + 0.42 * UNIT, PULL_Y + dy],
        ],
        [
          [z1, PULL_Y + dy],
          [z1 - 0.42 * UNIT, PULL_Y + dy],
        ],
      );
    }
    for (const dy of [-1, 1]) {
      myosin.push([
        [mid - 0.27 * UNIT, PULL_Y + dy],
        [mid + 0.27 * UNIT, PULL_Y + dy],
      ]);
    }
  }
  const discs = zs.map((z): Vec[] => [
    [z, PULL_Y - 3.6],
    [z, PULL_Y + 3.6],
  ]);
  return { actin, myosin, discs };
}

/**
 * A vessel lining's: one bundle held to the cell's edge, its filaments
 * lying every which way along it, so no stripes show. They slide past
 * one another, none of them shorter, as `pull` goes to 1, and the bundle
 * shortens toward the edge it is held to.
 */
function bundle(pull: number, edge: number): Filaments {
  const at = edge + THICK;
  const row = (
    n: number,
    long: number,
    reach: number,
    y: (i: number) => number,
    seed: number,
  ): Vec[][] =>
    Array.from({ length: n }, (_, i): Vec[] => {
      // The first few are held to the edge itself; the rest lie along it.
      const off =
        i < 3 && seed === 21 ? 0 : (reach * (i + 0.8 * hashed(i, seed))) / n;
      const x = at + off * (1 - 0.2 * pull);
      const h = PULL_Y + y(i);
      return [
        [x, h],
        [x + long, h + 1.2 * (hashed(i, seed + 1) - 0.5)],
      ];
    });
  return {
    actin: row(22, 34, 112, (i) => -3.2 + 1.6 * ((2 * i) % 5), 21),
    myosin: row(13, 9, 124, (i) => -2.4 + 1.6 * ((3 * i) % 4), 23),
    discs: [],
  };
}

function drawing(b: DrugBuild): Drawing {
  const left = leftOf(b);
  const right = rightOf(b);
  const lining = b.receptor === "H1";
  const taken = takenAt(b);
  const on = onAt(b);
  const pull = responseAt(b);
  const signalShape = b.receptor === "H1" ? HISTAMINE : ADRENALINE;
  const signalHue = b.receptor === "H1" ? HUES.histamine : HUES.adrenaline;
  const drugShape = b.drug === "agonist" ? AGONIST : ANTAGONIST;
  const drugHue = b.drug === "agonist" ? HUES.agonist : HUES.antagonist;

  // ----- The cells and the water round them.
  const r = 1.5;
  // Points close along the flat, as the membrane is a curve through them.
  const flat = (x0: number, x1: number): Vec[] =>
    Array.from({ length: 11 }, (_, i): Vec => [lerp(x0, x1, i / 10), 0]);
  const down = (x: number): Vec[] => [
    [x, -2 * r],
    [x, BOTTOM / 2],
    [x, BOTTOM],
  ];
  // A vessel's lining stands edge to edge with the cell beside it, and as
  // they pull in the two part.
  const edge = EDGE + DRAWN_BACK * pull;
  const beyond = lining ? EDGE - 2 * THICK - DRAWN_BACK * pull : undefined;
  const start = lining ? edge + 2 * r : LEFT;
  const first: Vec[] = [
    ...(lining ? down(edge).toReversed() : []),
    ...(b.elsewhere
      ? [...flat(start, JOIN - 2 * r), ...down(JOIN)]
      : flat(start, right)),
  ];
  const neighbor: Vec[] =
    beyond === undefined
      ? []
      : [[left, 0], [left + 4, 0], [beyond - 7, 0], ...down(beyond)];
  const second: Vec[] = [
    ...down(JOIN + GAP).toReversed(),
    ...flat(JOIN + GAP + 2 * r, right),
  ];
  const corner = 5;
  // The first cell's foot on the left, cut across where no edge of it is.
  const foot: Vec[] = lining
    ? []
    : [
        [LEFT + corner, BOTTOM],
        [LEFT, BOTTOM + corner],
      ];
  const inside: Vec[] = b.elsewhere
    ? [...first, ...foot]
    : [...first, [right, BOTTOM + corner], [right - corner, BOTTOM], ...foot];
  const beside: Vec[] = [
    ...second,
    [right, BOTTOM + corner],
    [right - corner, BOTTOM],
  ];
  const outside: Vec[] = [
    [left, TOP - corner],
    [left + corner, TOP],
    [right - corner, TOP],
    [right, TOP - corner],
    [right, 0],
    ...(b.elsewhere ? second.toReversed() : []),
    ...(b.elsewhere || lining ? first.toReversed() : []),
    ...neighbor.toReversed(),
    [left, 0],
  ];
  const walls = b.elsewhere ? [first, second] : [first];
  const bands = (of: readonly (readonly Vec[])[]): Element[] =>
    (
      [
        [2 * THICK, PALETTE.heads],
        [2 * THICK - 1.7, PALETTE.tails],
      ] as const
    ).map(([width, color]) =>
      strokes(of.map(to), color, width * NM, { cap: "butt" }),
    );

  // ----- The drug and the signal, each where it has come to.
  const drugs: Molecule[] = [];
  const blocked: Molecule[] = [];
  const signals: Molecule[] = [];
  for (const [i, x] of SPOTS.entries()) {
    const seat: Vec = [x, RTOP];
    if (taken[i]! > 0.02) {
      const from = drugHome(i);
      // Coming in from further off as the dose that brings it is reached.
      const u = drugIn(b, i) * eased(taken[i]!, 0, 1);
      drugs.push(arriving(from, seat, u, 5 * hashed(i, 13)));
    }
    if (!b.signal) {
      continue;
    }
    const from = signalHome(i);
    const turn = 5 * hashed(i, 14);
    const free = 1 - taken[i]!;
    if (b.drug === "antagonist" && taken[i]! > 0.5) {
      // Kept out: it comes to the lid over the pocket and goes no further.
      const lid: Vec = [x + 1.8, RTOP + 6.8];
      const u = signalIn(b, i);
      blocked.push({
        at: [lerp(from[0], lid[0], u), lerp(from[1], lid[1], u)],
        turn: lerp(turn, 0.5, u),
      });
    } else if (b.drug === "agonist" && taken[i]! > 0.5) {
      // Its pocket is taken: it stays in the water.
      signals.push({ at: from, turn });
    } else {
      signals.push(arriving(from, seat, signalIn(b, i) * free, turn));
    }
  }
  // The rest of the drug, some of it over the other cell where there is one.
  const loose: Molecule[] = [];
  let near = 2;
  let far = 0;
  for (let n = 0; n < looseCount(b); n++) {
    const at =
      b.elsewhere && n % 3 === 1 && far < BESIDE.length
        ? BESIDE[far++]!
        : WATER[near++]!;
    loose.push({ at, turn: 6 * hashed(n, 15) });
  }
  if (b.signal) {
    for (let n = 0; n < 2; n++) {
      signals.push({ at: WATER[n]!, turn: 6 * hashed(n, 16) });
    }
  }
  const shapes = (ms: readonly Molecule[], shape: readonly Vec[]): Vec[][] =>
    ms.map((m) => to(putAll(shape, m.at, m.turn)));

  // ----- The G proteins, the messages they send, and the cell pulling in.
  // The other cell's receptors have G proteins too, which nothing turns on.
  const under = [...SPOTS, ...(b.elsewhere ? OTHERS : [])];
  const lit = under.map((_, i) => on[i] ?? 0);
  const alphas = under.map((x, i): Vec => [
    x - 2.4 - 4.5 * lit[i]!,
    -RBOTTOM - 2.8 - 7 * lit[i]!,
  ]);
  const nucleotide = (a: Vec): Vec => [a[0] + 1.2, a[1] - 0.6];
  const messages: [number, number, number][] = [];
  for (const [i, a] of alphas.entries()) {
    const o = lit[i]!;
    if (o < 0.02) {
      continue;
    }
    for (let k = 0; k < 5; k++) {
      const ang = 1.256 * k + 2 * hashed(i * 5 + k, 17);
      const reach = (4 + 3 * hashed(i * 5 + k, 18)) * (0.4 + 0.6 * o);
      const p = put([reach, 0], a, ang);
      // Kept inside the cell, over its filaments.
      const x = lining ? Math.max(p[0], edge + THICK + 1.5) : p[0];
      messages.push(dot([x, Math.max(p[1], PULL_Y + 6)], 0.75 * o));
    }
  }
  const { actin, myosin, discs } = lining
    ? bundle(pull, edge)
    : sarcomeres(pull);
  // What the vessel holds, out through the gap and over the cells: more of
  // it and further as the gap opens, each drop growing in its turn.
  const opened = beyond === undefined ? 0 : edge - beyond - 2 * THICK;
  const leaks = Array.from({ length: LEAKS }, (_, i) => {
    const y = lerp(BOTTOM + 2, 22 * pull, (i + 0.5) / LEAKS);
    const reach = y < 2 ? Math.max(0, opened / 2 - 2.4) : opened / 2 + 0.5 * y;
    const grown = clamp(8 * (pull - (0.6 * ((5 * i) % LEAKS)) / LEAKS), 0, 1);
    return dot(
      [EDGE - THICK + 2 * reach * (hashed(i, 25) - 0.5), y],
      Math.min(1.1, opened / 4) * grown,
    );
  }).filter(([, , size]) => lining && size > 0.3 * NM);

  // GDP on a G protein at rest, GTP on one turned on, each where it is.
  const nucleotides = (
    size: (on: number) => number,
    color: string,
    key: string,
  ): Element[] => {
    const at = alphas.flatMap((a, i) =>
      size(lit[i]!) < 0.02 ? [] : [dot(nucleotide(a), 0.85 * size(lit[i]!))],
    );
    return at.length === 0 ? [] : [dots(at, color, { key })];
  };
  const receptors = SPOTS.map((x, i) => to(receptorAt(x, on[i]!, POCKET)));
  const grooves = SPOTS.flatMap((x, i) => groovesAt(x, on[i]!).map(to));
  // The lowest of the messages, the furthest from the G proteins.
  const lowest = (ds: readonly [number, number, number][]): Vec => {
    const d = ds.reduce((m, e) => (e[1] < m[1] ? e : m));
    return [d[0], d[1]];
  };
  // The biggest drop of what leaks, the highest of those alike.
  const biggest = (ds: readonly [number, number, number][]): Vec => {
    const d = ds.reduce((m, e) => (e[2] >= m[2] ? e : m));
    return [d[0], d[1]];
  };
  const seat = (m: Molecule): boolean => m.at[1] < RTOP + 1;
  /** An anchor on the molecule nearest x, where there is one. */
  const onOne = (
    name: string,
    ms: readonly Molecule[],
    x: number,
  ): Record<string, Vec> =>
    ms.length === 0
      ? {}
      : {
          [name]: unit(
            ms.reduce((best, m) =>
              Math.abs(m.at[0] - x) < Math.abs(best.at[0] - x) ? m : best,
            ).at,
          ),
        };
  return {
    els: [
      ...part("extracellularFluid", [
        facets([to(outside)], PALETTE.extracellularFluid, {
          key: "outside",
          opacity: 0.22,
        }),
      ]),
      ...part("cytoplasm", [
        facets([to(inside)], PALETTE.cytoplasm, { key: "inside" }),
      ]),
      ...(b.elsewhere
        ? part("otherCell", [
            facets([to(beside)], HUES.otherCytoplasm, { key: "beside" }),
          ])
        : []),
      ...(lining
        ? part("neighbor", [
            facets(
              [
                to([
                  ...neighbor,
                  [left + corner, BOTTOM],
                  [left, BOTTOM + corner],
                ]),
              ],
              PALETTE.cytoplasm,
              { key: "beyond" },
            ),
            ...bands([neighbor]),
          ])
        : []),
      ...(leaks.length === 0
        ? []
        : part("leakedFluid", [dots(leaks, HUES.leaked)])),
      ...part("membrane", bands(walls)),
      ...part("response", [
        strokes(to2(actin), HUES.actin, 0.4 * NM, { key: "actin" }),
        strokes(to2(myosin), HUES.myosin, 1.1 * NM, { key: "myosin" }),
        ...(discs.length === 0
          ? []
          : [
              strokes(to2(discs), darker(HUES.myosin, 0.1), 0.7 * NM, {
                key: "discs",
              }),
            ]),
      ]),
      ...part("gProteins", [
        soft(
          under.map((x) =>
            to(
              putAll(
                roundOutline(2.2, 1.9, 0.1, 18),
                [x + 2.9, -RBOTTOM - 2.5],
                0,
              ),
            ),
          ),
          HUES.betaGamma,
          { key: "betaGamma" },
        ),
        soft(
          alphas.map((a) => to(putAll(roundOutline(3.3, 2.6, 0.1, 20), a, 0))),
          HUES.alpha,
          { key: "alpha" },
        ),
        ...nucleotides((v) => 1 - v, HUES.gdp, "gdp"),
        ...nucleotides((v) => v, HUES.gtp, "gtp"),
      ]),
      ...(messages.length === 0
        ? []
        : part("messengers", [dots(messages, HUES.messenger)])),
      ...part("receptors", [
        soft(receptors, HUES.receptor, { key: "bodies" }),
        strokes(grooves, darker(HUES.receptor, 0.22), 0.35 * NM, {
          key: "helices",
        }),
      ]),
      ...(b.elsewhere
        ? part("otherReceptors", [
            soft(
              OTHERS.map((x) => to(receptorAt(x, 0, NARROW))),
              HUES.other,
              { key: "bodies" },
            ),
            strokes(
              OTHERS.flatMap((x) => groovesAt(x, 0).map(to)),
              darker(HUES.other, 0.22),
              0.35 * NM,
              { key: "helices" },
            ),
          ])
        : []),
      ...(signals.length === 0
        ? []
        : part("signal", [soft(shapes(signals, signalShape), signalHue)])),
      ...(blocked.length === 0
        ? []
        : part("blocked", [soft(shapes(blocked, signalShape), signalHue)])),
      ...(drugs.length + loose.length === 0
        ? []
        : part("drug", [
            soft(shapes([...drugs, ...loose], drugShape), drugHue),
          ])),
    ],
    // Each where a leader from it has room, spread along the strip.
    anchors: {
      extracellularFluid: unit([left + 5, TOP - 3]),
      cytoplasm: unit([LEFT + 5, BOTTOM + (lining ? 3 : 7)]),
      membrane: unit([LEFT + 3, 0]),
      receptors: unit([SPOTS[7] + HALF - 1.2, RTOP - 1.2]),
      gProteins: unit(alphas[0]!),
      response: unit([0, PULL_Y]),
      // The signal and the drug in the water, where a leader has room, and
      // one of each on a receptor, for a story that points at the fit.
      ...onOne("signal", signals.slice(-1), 0),
      ...onOne("drug", loose.slice(0, 1), 0),
      ...onOne("seatedSignal", signals.filter(seat), -10),
      ...onOne("seatedDrug", drugs.filter(seat), 30),
      ...onOne("blocked", blocked, -30),
      ...(messages.length === 0 ? {} : { messengers: lowest(messages) }),
      ...(lining ? { neighbor: unit([left + 5, -14]) } : {}),
      ...(leaks.length === 0 ? {} : { leakedFluid: biggest(leaks) }),
      ...(b.elsewhere
        ? {
            otherCell: unit([JOIN + GAP + 8, -16]),
            otherReceptors: unit([OTHERS[0], 0]),
          }
        : {}),
    },
  };
}
const to2 = (lines: readonly (readonly Vec[])[]): Vec[][] => lines.map(to);

// ----- The component ------------------------------------------------------------------------

const props = z.object({
  /** A drug by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** "H1": the histamine H1 receptor. "beta1": the beta-1 adrenergic receptor. */
  receptor: z.enum(RECEPTORS).default("H1"),
  /** "agonist": a drug that fits and turns the receptor on. "antagonist": one that fits and turns nothing on. */
  drug: z.enum(DRUGS).default("none"),
  /** Whether the body's own signal comes: histamine to H1, adrenaline to beta-1. */
  signal: z.boolean().default(true),
  /** How much of the drug, in the doses that take half the receptors: from 0 to 20. */
  dose: z.number().default(3),
  /** 0 the molecules in the water, 1 each come to its receptor, and what it turns on, on. */
  bound: z.number().default(1),
  /** A second cell beside the first, with other receptors, which the drug doesn't fit. */
  elsewhere: z.boolean().default(false),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): DrugBuild {
  if (p.dose < 0 || p.dose > MOST_DOSE) {
    throw new RenderError(
      `"dose" counts the doses that take half the receptors, from 0 to ${MOST_DOSE}, not ${p.dose}`,
      "dose",
    );
  }
  if (p.bound < 0 || p.bound > 1) {
    throw new RenderError(
      `"bound" goes from 0, the molecules in the water, to 1, each on its receptor, not ${p.bound}`,
      "bound",
    );
  }
  return {
    receptor: p.receptor,
    drug: p.drug,
    signal: p.signal,
    dose: p.dose,
    bound: p.bound,
    elsewhere: p.elsewhere,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const drugBuild = (given: Record<string, unknown>): DrugBuild =>
  buildOf(props.parse(given));
export const drawDrug = (b: DrugBuild): Element[] => drawing(b).els;
export const drugAnchors = (b: DrugBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function absentOf(b: DrugBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const noDrug =
    b.drug === "none"
      ? `with "drug": "none" no drug is given`
      : `at "dose" 0 none of the drug is given`;
  const why: Readonly<Record<string, string>> = {
    signal: `with "signal": false the body's own signal doesn't come`,
    drug: noDrug,
    blocked: !b.signal
      ? `with "signal": false no signal comes to be kept out`
      : b.drug !== "antagonist"
        ? `only an antagonist keeps the signal out: "drug": "antagonist"`
        : b.dose === 0
          ? noDrug
          : `the drug has taken no receptor yet: it does as "dose" grows`,
    messengers:
      b.bound < 0.8
        ? `nothing is sent inside until the receptors are turned on, near "bound" 1`
        : `no receptor is turned on: neither the signal nor an agonist is on one`,
    neighbor: `it is drawn beside a cell that lines a vessel: "receptor": "H1"`,
    leakedFluid:
      b.receptor === "beta1"
        ? `a heart muscle cell leaks nothing: histamine's does, "receptor": "H1"`
        : `the cells stand edge to edge, and nothing leaks between them: too few receptors are on`,
    otherCell: `the cell beside, without the receptor, is drawn with "elsewhere": true`,
    otherReceptors: `the other cell's receptors are drawn with "elsewhere": true`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const DrugReceptor = component({
  describe:
    "How a drug acts on a receptor: on a cell's membrane, receptors that the body's own signal fits and turns on, so that the cell answers; an agonist that fits and turns them on too; an antagonist that fits and turns nothing on, keeping the signal out; and the dose deciding how many receptors the drug takes. The histamine H1 receptor, as an antihistamine blocks it, or the beta-1 receptor, as a beta blocker does.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "receptorDrug", trueColor: true, scaleWidth: true },
        lined(
          drawDrug(b),
          b.outline,
          ["cytoplasm", "receptors", "gProteins"],
          ["outside"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => drugAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) =>
    [
      (leftOf(buildOf(p)) - 0.5) * NM,
      BOTTOM * NM,
      (rightOf(buildOf(p)) + 0.5) * NM,
      TOP * NM,
    ] as const,
});
