/**
 * ATP: what it is, where the energy it gives a cell comes from, one thing
 * that energy does, and how it is charged again (notebooks/assets.md,
 * "What ATP is").
 *
 * Three pictures move on one count, "course". The molecule is drawn atom
 * by atom, in balls and sticks, with the charges it has at a cell's pH: a
 * water is used and its atoms are kept, so every atom and every charge
 * there at one count is there at the next. Beside it is how much free
 * energy ATP and water have, and how much less ADP and phosphate do,
 * drawn to scale. Under them a kinesin takes the step that one ATP pays
 * for. No energy is drawn in a bond: the fall is from the one pair to the
 * other.
 *
 * "view": "day" is how much of it a person makes in a day, on a seesaw,
 * in disks of what there is in a body at once.
 */

import { lined } from "./cell-draw.ts";
import {
  TAU,
  add,
  darker,
  dots,
  facets,
  hoops,
  mid,
  putAll,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { ADULT } from "./biped.ts";
import { mitochondria } from "./cell-organelles.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Person } from "./person.ts";
import { HUES as LEAF, eased } from "./photosynthesis.ts";
import { hashed, oval } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 3;
export const VIEWS = ["molecule", "day"] as const;
export type View = (typeof VIEWS)[number];

// ----- What is measured ---------------------------------------------------------------

/** What ATP and water have over ADP and phosphate, in kJ a mole: with a mole of each to the liter, and in a resting muscle. */
export const FALL = { standard: 30.5, muscle: 64 } as const;
/** What ATP there is in a body at once, and how much one makes in a day, in grams. */
export const BODY = { atOnce: 250, person: 70000 } as const;
/** How many times over a day makes it. */
export const TIMES = BODY.person / BODY.atOnce;

// ----- Colors ------------------------------------------------------------------------------

export const HUE = {
  phosphorus: "#e0781e",
  oxygen: "#c8402f",
  /** The oxygen that came as water, as respiration colors it. */
  waterOxygen: LEAF.waters,
  nitrogen: "#5b4bb5",
  carbon: LEAF.carbon,
  hydrogen: LEAF.hydrogen,
  rim: LEAF.rim,
  bond: "#6b6f76",
  adenine: "#c9d6f2",
  adenineEdge: "#8ea3d1",
  ribose: "#c5e3c6",
  riboseEdge: "#86b58a",
  atp: LEAF.atp,
  atpEdge: "#9a6d00",
  spent: LEAF.spent,
  spentEdge: "#a8a695",
  charge: "#22262c",
  push: "#d6407f",
  fall: "#1f9d6b",
  fallDeep: "#0f6b47",
  /** Words on the ground under the line. */
  onGround: "#123a2a",
  food: "#c8622a",
  tubulin: ["#9cb7a4", "#c3d3c0"],
  tubulinEdge: "#7d9a87",
  headNear: "#7a4fb3",
  headFar: "#b295d6",
  stalk: "#8f74bd",
  vesicle: "#e9a54b",
  lumen: "#f8dcae",
  beam: "#7f8791",
} as const;

const n3 = (v: number): number => Math.round(1000 * v) / 1000;
const FAINT = 0.03;
const shown = (
  key: string,
  u: number,
  els: () => readonly Element[],
): Element[] =>
  u <= FAINT
    ? []
    : [group({ key, ...(u >= 1 ? {} : { opacity: n3(u) }) }, els())];

// ----- The molecule, in bonds ---------------------------------------------------------

export type Of = "adenine" | "ribose" | "phosphates" | "last" | "water";
export type Symbol = "C" | "N" | "O" | "P" | "H";
export interface Atom {
  readonly id: string;
  readonly symbol: Symbol;
  readonly of: Of;
  readonly at: Vec;
}
export interface Bond {
  readonly a: string;
  readonly b: string;
  readonly order: 1 | 2;
  /** How far it is made, 0 to 1. */
  readonly made: number;
}

const DEG = TAU / 360;
const way = (a: number, r = 1): Vec => [
  r * libm.cos(a * DEG),
  r * libm.sin(a * DEG),
];
/** A ring's atoms: `r` from its middle, at these angles. */
const RING5 = 0.8507;
const SUGAR: Vec = [7.63, -0.07];
const sugar = (a: number): Vec => add(SUGAR, way(a, RING5));
const C1 = sugar(18);
const N9 = add(C1, way(60));
const FIVE = add(N9, way(60, RING5));
const SIX = add(
  FIVE,
  way(-12, RING5 * libm.cos(36 * DEG) + libm.cos(30 * DEG)),
);
const five = (a: number): Vec => add(FIVE, way(a, RING5));
const six = (a: number): Vec => add(SIX, way(a));

const atom = (id: string, symbol: Symbol, of: Of, at: Vec): Atom => ({
  id,
  symbol,
  of,
  at,
});
const C5S = add(sugar(162), way(162));
/** Adenosine: adenine on ribose. */
const ADENOSINE: readonly Atom[] = [
  atom("N9", "N", "adenine", N9),
  atom("C4", "C", "adenine", five(312)),
  atom("C5", "C", "adenine", five(24)),
  atom("N7", "N", "adenine", five(96)),
  atom("C8", "C", "adenine", five(168)),
  atom("C6", "C", "adenine", six(78)),
  atom("N1", "N", "adenine", six(18)),
  atom("C2", "C", "adenine", six(318)),
  atom("N3", "N", "adenine", six(258)),
  atom("N6", "N", "adenine", add(six(78), way(78))),
  atom("H61", "H", "adenine", add(add(six(78), way(78)), way(18, 0.62))),
  atom("H62", "H", "adenine", add(add(six(78), way(78)), way(138, 0.62))),
  atom("O4'", "O", "ribose", sugar(90)),
  atom("C1'", "C", "ribose", C1),
  atom("C2'", "C", "ribose", sugar(-54)),
  atom("C3'", "C", "ribose", sugar(-126)),
  atom("C4'", "C", "ribose", sugar(162)),
  atom("C5'", "C", "ribose", C5S),
  atom("O2'", "O", "ribose", add(sugar(-54), way(-72))),
  atom("HO2'", "H", "ribose", add(add(sugar(-54), way(-72)), way(-20, 0.62))),
  atom("O3'", "O", "ribose", add(sugar(-126), way(-108))),
  atom(
    "HO3'",
    "H",
    "ribose",
    add(add(sugar(-126), way(-108)), way(-160, 0.62)),
  ),
];
const PHOSPHATES: readonly Atom[] = [
  atom("O5'", "O", "phosphates", [5, 0]),
  atom("Pa", "P", "phosphates", [4, 0]),
  atom("O1a", "O", "phosphates", [4, 1]),
  atom("O2a", "O", "phosphates", [4, -1]),
  atom("O3a", "O", "phosphates", [3, 0]),
  atom("Pb", "P", "phosphates", [2, 0]),
  atom("O1b", "O", "phosphates", [2, 1]),
  atom("O2b", "O", "phosphates", [2, -1]),
  atom("O3b", "O", "phosphates", [1, 0]),
];
const LASTONE: readonly Atom[] = [
  atom("Pg", "P", "last", [0, 0]),
  atom("O1g", "O", "last", [0, 1]),
  atom("O2g", "O", "last", [0, -1]),
  atom("O3g", "O", "last", [-1, 0]),
];
const b1 = (a: string, b: string): Bond => ({ a, b, order: 1, made: 1 });
const b2 = (a: string, b: string): Bond => ({ a, b, order: 2, made: 1 });
const BONDS: readonly Bond[] = [
  b1("N9", "C4"),
  b2("C4", "C5"),
  b1("C5", "N7"),
  b2("N7", "C8"),
  b1("C8", "N9"),
  b1("C5", "C6"),
  b2("C6", "N1"),
  b1("N1", "C2"),
  b2("C2", "N3"),
  b1("N3", "C4"),
  b1("C6", "N6"),
  b1("N6", "H61"),
  b1("N6", "H62"),
  b1("C1'", "N9"),
  b1("O4'", "C1'"),
  b1("C1'", "C2'"),
  b1("C2'", "C3'"),
  b1("C3'", "C4'"),
  b1("C4'", "O4'"),
  b1("C4'", "C5'"),
  b1("O5'", "C5'"),
  b1("C2'", "O2'"),
  b1("O2'", "HO2'"),
  b1("C3'", "O3'"),
  b1("O3'", "HO3'"),
  b1("O5'", "Pa"),
  b2("Pa", "O1a"),
  b1("Pa", "O2a"),
  b1("Pa", "O3a"),
  b1("O3a", "Pb"),
  b2("Pb", "O1b"),
  b1("Pb", "O2b"),
  b1("Pb", "O3b"),
  b2("Pg", "O1g"),
  b1("Pg", "O2g"),
  b1("Pg", "O3g"),
];

/** Where the molecule is in being split, 0 to 2: charging runs it back. */
export const splitAt = (c: number): number =>
  c <= 2 ? c : 2 - 0.9 * eased(c, 2.3, 2.85) - 1.1 * eased(c, 2.75, 3);

/** How far the last phosphate goes off, in bonds. */
const AWAY = 2.2;

export interface Here {
  readonly atoms: readonly Atom[];
  readonly bonds: readonly Bond[];
  /** Each charge: what it is on, which way it is drawn from it, and its sign. */
  readonly charges: readonly {
    readonly on: string;
    readonly way: number;
    readonly sign: 1 | -1;
    readonly made: number;
  }[];
}

/** Every atom, bond and charge at a count. */
export function atomsAt(c: number): Here {
  const t = splitAt(c);
  const come = eased(t, 0, 1);
  const cut = eased(t, 1.2, 1.5);
  const join = eased(t, 1.4, 1.75);
  const off = AWAY * eased(t, 1.25, 1.95);
  const go = ([x, y]: Vec): Vec => [x - off, y];
  // The water comes in over the bond, and into its place.
  const over: Vec = [
    lerp(-2.6, 1, come),
    lerp(3.05, 1.75, come) + 0.12 * libm.sin(come * Math.PI),
  ];
  const into: Vec = [1 - off, 0];
  const u = eased(t, 1.25, 1.85);
  const o: Vec = [lerp(over[0], into[0], u), lerp(over[1], into[1], u)];
  const lean = lerp(90, 35, u);
  // One of its hydrogens stays with it, and the other goes off alone.
  const freed = eased(t, 1.45, 2);
  const stays = add(o, way(lean - lerp(52, 0, u), 0.62));
  const goes = add(o, way(lean + 52, 0.62));
  const away: Vec = [0.6, 2.35];
  return {
    atoms: [
      ...ADENOSINE,
      ...PHOSPHATES,
      ...LASTONE.map((a) => ({ ...a, at: go(a.at) })),
      atom("Ow", "O", "water", o),
      atom("Hw1", "H", "water", stays),
      atom("Hw2", "H", "water", [
        lerp(goes[0], away[0], freed),
        lerp(goes[1], away[1], freed),
      ]),
    ],
    bonds: [
      ...BONDS,
      { a: "Pg", b: "O3b", order: 1, made: 1 - cut },
      { a: "Pg", b: "Ow", order: 1, made: join },
      { a: "Ow", b: "Hw1", order: 1, made: 1 },
      { a: "Ow", b: "Hw2", order: 1, made: 1 - eased(t, 1.4, 1.6) },
    ],
    charges: [
      { on: "O2a", way: -90, sign: -1, made: 1 },
      { on: "O2b", way: -90, sign: -1, made: 1 },
      { on: "O2g", way: -90, sign: -1, made: 1 },
      { on: "O3g", way: 180, sign: -1, made: 1 },
      { on: "O3b", way: 180, sign: -1, made: eased(t, 1.45, 1.7) },
      { on: "Hw2", way: 60, sign: 1, made: eased(t, 1.55, 1.8) },
    ],
  };
}

/** Scene units to a bond, and where the last phosphorus of ATP is. */
export const BOND = 0.5;
const ORIGIN: Vec = [-4.95, 0.86];
const s = ([x, y]: Vec): Vec => [ORIGIN[0] + BOND * x, ORIGIN[1] + BOND * y];

const RADIUS: Readonly<Record<Symbol, number>> = {
  P: 0.205,
  O: 0.165,
  N: 0.165,
  C: 0.12,
  H: 0.1,
};
const PAD = 0.27;
const EDGE = 0.045;

/** The ground a group of atoms lies on: one shape round them all. */
const pad = (
  key: string,
  here: Here,
  of: readonly string[],
  fill: string,
  edge: string,
): Element[] => {
  const mine = new Set(of);
  const at = new Map(here.atoms.map((a) => [a.id, s(a.at)]));
  const lines = here.bonds
    .filter((b) => b.made > 0.5 && mine.has(b.a) && mine.has(b.b))
    .map((b): Vec[] => [at.get(b.a)!, at.get(b.b)!]);
  const heads = here.atoms.filter((a) => mine.has(a.id));
  const layer = (k: string, r: number, color: string): Element[] => [
    strokes(lines, color, 2 * r, { key: `${k}Lines` }),
    dots(
      heads.map((a) => [...s(a.at), r] as const),
      color,
      { key: `${k}Dots` },
    ),
  ];
  return [
    group({ key }, [
      ...layer("rim", PAD + EDGE, edge),
      ...layer("ground", PAD, fill),
    ]),
  ];
};

const idsOf = (of: Of): string[] =>
  atomsAt(0)
    .atoms.filter((a) => a.of === of)
    .map((a) => a.id);
const RINGS: readonly (readonly string[])[] = [
  ["N9", "C4", "C5", "N7", "C8"],
  ["C4", "C5", "C6", "N1", "C2", "N3"],
  ["O4'", "C1'", "C2'", "C3'", "C4'"],
];
const colorOf = (a: Atom): string =>
  a.id === "Ow"
    ? HUE.waterOxygen
    : {
        P: HUE.phosphorus,
        O: HUE.oxygen,
        N: HUE.nitrogen,
        C: HUE.carbon,
        H: HUE.hydrogen,
      }[a.symbol];

/** Some of the atoms, their bonds under them. */
const balls = (here: Here, of: readonly Of[]): Element[] => {
  const at = new Map(here.atoms.map((a) => [a.id, a]));
  const mine = here.atoms.filter((a) => of.includes(a.of));
  const ids = new Set(mine.map((a) => a.id));
  const single: Vec[][] = [];
  const double: Vec[][] = [];
  const faint: { line: Vec[]; made: number }[] = [];
  for (const b of here.bonds) {
    if (!ids.has(b.a)) {
      continue;
    }
    const [one, other] = [at.get(b.a)!, at.get(b.b)!];
    const [from, to] = [s(one.at), s(other.at)];
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    // From one ball's edge to the other's.
    const [p, q] = [
      mid(from, to, (0.95 * RADIUS[one.symbol]) / long),
      mid(to, from, (0.95 * RADIUS[other.symbol]) / long),
    ];
    if (b.made < 1) {
      if (b.made > FAINT) {
        faint.push({ line: [p, q], made: b.made });
      }
    } else if (b.order === 1) {
      single.push([p, q]);
    } else {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n: Vec = [(-(q[1] - p[1]) / d) * 0.05, ((q[0] - p[0]) / d) * 0.05];
      double.push(
        [add(p, n), add(q, n)],
        [
          [p[0] - n[0], p[1] - n[1]],
          [q[0] - n[0], q[1] - n[1]],
        ],
      );
    }
  }
  const kinds = ["C", "H", "N", "O", "P", "W"] as const;
  return [
    strokes(single, HUE.bond, 0.07, { key: "single" }),
    strokes(double, HUE.bond, 0.045, { key: "double" }),
    ...faint.map(({ line, made }, i) =>
      strokes([line], HUE.bond, 0.07, { key: `making${i}`, opacity: n3(made) }),
    ),
    ...kinds.flatMap((k) => {
      const some = mine.filter((a) =>
        k === "W" ? a.id === "Ow" : a.symbol === k && a.id !== "Ow",
      );
      if (some.length === 0) {
        return [];
      }
      const round = some.map((a) => [...s(a.at), RADIUS[a.symbol]] as const);
      return [
        dots(round, colorOf(some[0]!), { key: `${k}Atoms` }),
        ...(k === "H" ? [hoops(round, HUE.rim, 0.022, { key: "rims" })] : []),
        ...(k === "C" || k === "H"
          ? []
          : some.map((a) =>
              word(
                `${a.id}Said`,
                a.symbol,
                add(s(a.at), [0, k === "P" ? -0.05 : -0.045]),
                k === "P" ? 0.25 : 0.225,
                "center",
                "#ffffff",
              ),
            )),
      ];
    }),
  ];
};

/** Where a charge is drawn: beside its atom. */
export const chargeAt = (here: Here, i: number): Vec => {
  const q = here.charges[i]!;
  const a = here.atoms.find((x) => x.id === q.on)!;
  return add(s(a.at), way(q.way, RADIUS[a.symbol] + 0.15));
};
const SIGN = 0.12;
const signs = (here: Here): Element[] =>
  here.charges.flatMap((q, i) =>
    shown(`charge${i}`, q.made, () => {
      const p = chargeAt(here, i);
      const bar = 0.062;
      return [
        dots([[...p, SIGN]], q.sign < 0 ? HUE.charge : HUE.push, {
          key: "disk",
        }),
        hoops([[...p, SIGN]], "#ffffff", 0.018, { key: "rim" }),
        strokes(
          [
            [add(p, [-bar, 0]), add(p, [bar, 0])],
            ...(q.sign > 0 ? [[add(p, [0, -bar]), add(p, [0, bar])]] : []),
          ],
          "#ffffff",
          0.04,
          { key: "sign" },
        ),
      ];
    }),
  );

const head = (tip: Vec, a: number, size: number): Vec[] =>
  putAll(
    [
      [0, 0],
      [-size, 0.55 * size],
      [-size, -0.55 * size],
    ],
    tip,
    a,
  );
/** A line with a head at its end, or at both. */
const arrow = (
  key: string,
  line: readonly Vec[],
  color: string,
  width: number,
  both = false,
): Element[] => {
  const size = 4.2 * width;
  const end = (l: readonly Vec[]): { tip: Vec; a: number } => {
    const tip = l.at(-1)!;
    const before = l.at(-2)!;
    return { tip, a: libm.atan2(tip[1] - before[1], tip[0] - before[0]) };
  };
  const ends = [end(line), ...(both ? [end(line.toReversed())] : [])];
  const cut = (
    l: readonly Vec[],
    { tip, a }: { tip: Vec; a: number },
  ): Vec[] => [
    ...l.slice(0, -1),
    add(tip, [-0.7 * size * libm.cos(a), -0.7 * size * libm.sin(a)]),
  ];
  let shaft = cut(line, ends[0]!);
  if (both) {
    shaft = cut(shaft.toReversed(), ends[1]!);
  }
  return [
    strokes([shaft], color, width, { key: `${key}Line` }),
    facets(
      ends.map(({ tip, a }) => head(tip, a, size)),
      color,
      { key: `${key}Head` },
    ),
  ];
};

/** Between the charges in a row under the phosphates, how they push. */
const pushes = (here: Here, c: number): Element[] => {
  const on = 1 - eased(splitAt(c), 1.1, 1.4);
  const [a, b, g] = [0, 1, 2].map((i) => chargeAt(here, i));
  return shown("push", on, () =>
    [
      [g!, b!],
      [b!, a!],
    ].flatMap(([p, q], i) =>
      arrow(
        `between${i}`,
        [add(p!, [SIGN + 0.07, 0]), add(q!, [-SIGN - 0.07, 0])],
        HUE.push,
        0.045,
        true,
      ),
    ),
  );
};

const molecule = (c: number): Element[] => {
  const here = atomsAt(c);
  const t = splitAt(c);
  const spent = eased(t, 1.3, 1.7);
  const ground = mix(HUE.atp, HUE.spent, spent);
  const edge = mix(HUE.atpEdge, HUE.spentEdge, spent);
  const joined =
    here.bonds.find((b) => b.a === "Pg" && b.b === "O3b")!.made > 0.5;
  const wet = here.bonds.find((b) => b.b === "Ow")!.made > 0.5;
  const last = [...idsOf("last"), ...(wet ? ["Ow"] : [])];
  const rings = (
    which: readonly (readonly string[])[],
    fill: string,
  ): Element =>
    facets(
      which.map((r) =>
        r.map((id) => s(here.atoms.find((a) => a.id === id)!.at)),
      ),
      fill,
      { key: "filled" },
    );
  return [
    group({ key: "adenine" }, [
      ...pad("on", here, idsOf("adenine"), HUE.adenine, HUE.adenineEdge),
      rings(RINGS.slice(0, 2), HUE.adenine),
      ...balls(here, ["adenine"]),
    ]),
    group({ key: "ribose" }, [
      ...pad("on", here, idsOf("ribose"), HUE.ribose, HUE.riboseEdge),
      rings(RINGS.slice(2), HUE.ribose),
      ...balls(here, ["ribose"]),
    ]),
    group({ key: "phosphates" }, [
      ...pad(
        "on",
        here,
        [...idsOf("phosphates"), ...(joined ? last : [])],
        ground,
        edge,
      ),
      ...balls(here, ["phosphates"]),
    ]),
    group({ key: "lastPhosphate" }, [
      ...(joined ? [] : pad("on", here, last, ground, edge)),
      ...balls(here, ["last"]),
    ]),
    group({ key: "water" }, balls(here, ["water"])),
    ...pushes(here, c),
    group({ key: "charges" }, signs(here)),
  ];
};

// ----- How much energy they have ----------------------------------------------------

const TOP = 2.5;
/** Scene units to a kilojoule a mole. */
export const KJ = 2.05 / FALL.muscle;
const LOW = TOP - KJ * FALL.muscle;
const MIDDLE = TOP - KJ * FALL.standard;
/** The ground's bottom: deep enough under the low level for its number. */
const DEEP = LOW - 0.45;
/** Along the line: ATP and water, over the hump and down, ADP and phosphate, and up again. */
const hillY = (x: number): number =>
  TOP +
  0.24 * eased(x, 3.12, 3.44) -
  (TOP + 0.24 - LOW) * eased(x, 3.44, 4.12) +
  (TOP - LOW) * eased(x, 5.62, 6.26);
const HILL = Array.from({ length: 61 }, (_, i): Vec => {
  const x = lerp(2.3, 6.95, i / 60);
  return [x, hillY(x)];
});
/** A mitochondrion bent the least. */
const SEED = 10;
const DISK = 0.25;
/** Where the disk is along the line, by x, at each count. */
const RUN = [2.76, 2.9, 4.6, 6.68] as const;
const runAt = (c: number): Vec => {
  const i = Math.min(Math.floor(c), LAST - 1);
  const x = lerp(RUN[i]!, RUN[i + 1]!, eased(c - i, 0.1, 0.95));
  // On the line, square to it, as a ball lies on a slope.
  const lean = libm.atan2(hillY(x + 0.02) - hillY(x - 0.02), 0.04);
  const up = DISK + 0.06;
  return [x - up * libm.sin(lean), hillY(x) + up * libm.cos(lean)];
};
/** Whether a small disk is charged: as the molecule is, whole or split. */
const loadAt = (c: number): number => (splitAt(c) < 1.5 ? 1 : 0);

/** A level line, broken. */
const dashes = ([a, b]: Vec, y: number): Vec[][] =>
  Array.from({ length: 8 }, (_, i): Vec[] => {
    const step = (b - a) / 7.6;
    return [
      [a + i * step, y],
      [a + (i + 0.6) * step, y],
    ];
  });

/** ATP small: respiration's disk, loaded or spent. */
const disk = (at: Vec, r: number, load: number): Element[] => [
  dots([[...at, r]], load > 0.5 ? HUE.atp : HUE.spent, { key: "energy" }),
  hoops([[...at, r]], load > 0.5 ? HUE.atpEdge : HUE.spentEdge, 0.045, {
    key: "edge",
  }),
];

const MITO: Vec = [6.18, DEEP - 0.47];
const energy = (c: number): Element[] => [
  group({ key: "energy" }, [
    ...arrow(
      "axis",
      [
        [1.95, DEEP],
        [1.95, 1],
        [1.95, TOP + 0.62],
      ],
      AXIS,
      0.04,
    ),
    facets(
      [[...HILL, [6.95, DEEP], [2.3, DEEP]]],
      mix(HUE.fall, "#dfe8e2", 0.62),
      { key: "ground" },
    ),
    strokes([HILL], HUE.fall, 0.07, { key: "line" }),
    ...arrow(
      "pays",
      [
        [2.95, TOP - 0.3],
        [2.95, 1],
        [2.95, LOW - 0.02],
      ],
      HUE.fallDeep,
      0.075,
    ),
    strokes(dashes([3.98, 5.8], MIDDLE), HUE.fall, 0.05, { key: "standard" }),
  ]),
  group({ key: "recharging" }, [
    ...arrow(
      "lifts",
      [
        [6.6, LOW - 0.02],
        [6.6, 1],
        [6.6, TOP - 0.22],
      ],
      HUE.food,
      0.075,
    ),
    group({ key: "cut", at: MITO, scale: 5.6 }, [
      ...mitochondria([{ at: [0, 0], turn: 0, size: 0.27, seed: SEED }], {
        line: "#a8452f",
        fill: "#e2937b",
        core: "#f5cdbd",
      }),
    ]),
  ]),
  ...shown(
    "smallPhosphate",
    eased(c, 1.5, 1.8) * (1 - eased(c, 2.2, 2.5)),
    () => disk(add(runAt(c), [0.55, 0.13 - DISK]), 0.13, 0),
  ),
  ...shown("smallWater", 1 - eased(c, 1.3, 1.55) + eased(c, 2.7, 2.95), () => [
    dots([[...add(runAt(c), [-0.36, 0.1 - DISK]), 0.09]], HUE.waterOxygen),
  ]),
  group({ key: "smallAtp" }, disk(runAt(c), DISK, loadAt(c))),
];

// ----- The step it pays for ----------------------------------------------------------

/** The length of one tubulin pair, which one step passes: 8 nanometers. */
export const PAIR = 0.92;
export const NM = PAIR / 8;
const TRACK = -2.62;
const FIRST = 2.05;
/** Where the two heads and the vesicle are at a count, and which is ahead. */
export function walkAt(c: number): {
  readonly back: Vec;
  readonly front: Vec;
  readonly load: number;
} {
  const u = eased(c, 1.35, 1.95);
  return {
    // The head behind goes past the other, two pairs on.
    back: [FIRST + 2 * PAIR * u, TRACK + 0.28 + 0.42 * libm.sin(Math.PI * u)],
    front: [FIRST + PAIR, TRACK + 0.28],
    load: FIRST + PAIR / 2 + PAIR * u,
  };
}
/** The tubulin pairs' left ends: a head stands on the middle of one. */
const TILES = Array.from(
  { length: 17 },
  (_, i) => FIRST - PAIR / 2 + (i - 10) * PAIR,
);
const HEAD: readonly Vec[] = oval([0, 0], 0.36, 0.3, 28);

const bagOf = (load: number): Vec => [load - 0.22, TRACK + 2.02];

const walk = (c: number): Element[] => {
  const { back, front, load } = walkAt(c);
  const neck: Vec = [load, TRACK + 1.12];
  const tail: Vec = [load - 0.12, TRACK + 1.52];
  const bag = bagOf(load);
  const tile = (row: number, half: 0 | 1): Vec[][] =>
    TILES.map((x) =>
      oval(
        [
          x + (PAIR / 4) * (half === 0 ? 1 : 3) + 0.13 * row,
          TRACK - 0.21 - 0.36 * row,
        ],
        PAIR / 4 - 0.01,
        0.2,
        20,
      ),
    );
  return [
    group({ key: "microtubule", clip: P.rect(-7, TRACK - 0.75, 14, 0.8, 0) }, [
      facets(
        [
          [
            [-7, TRACK - 0.06],
            [7, TRACK - 0.06],
            [7, TRACK - 0.8],
            [-7, TRACK - 0.8],
          ],
        ],
        HUE.tubulinEdge,
        { key: "body" },
      ),
      soft([...tile(0, 0), ...tile(1, 0)], HUE.tubulin[0], { key: "alpha" }),
      soft([...tile(0, 1), ...tile(1, 1)], HUE.tubulin[1], { key: "beta" }),
    ]),
    group({ key: "vesicle" }, [
      dots([[...bag, 0.52]], HUE.vesicle, { key: "membrane" }),
      dots([[...bag, 0.42]], HUE.lumen, { key: "within" }),
      dots(
        [0, 1, 2, 3, 4].map((i) => [
          ...add(bag, spoke([0, 0], 0.22, 0.6 + (i * TAU) / 5)),
          0.055 + 0.02 * hashed(i, 3),
        ]),
        HUE.vesicle,
        { key: "cargo" },
      ),
    ]),
    group({ key: "kinesin" }, [
      strokes([[neck, tail]], HUE.stalk, 0.15, { key: "stalk" }),
      strokes([[neck, back]], HUE.headFar, 0.11, { key: "farNeck" }),
      soft([putAll(HEAD, back, 0)], HUE.headFar, { key: "farHead" }),
      strokes([[neck, front]], HUE.headNear, 0.11, { key: "nearNeck" }),
      soft([putAll(HEAD, front, 0)], HUE.headNear, { key: "nearHead" }),
    ]),
    ...shown("motorAtp", 1 - eased(c, 2.15, 2.45), () =>
      disk(front, 0.17, loadAt(c)),
    ),
    ...shown("nextAtp", eased(c, 2.7, 2.95), () => disk(back, 0.17, 1)),
  ];
};

// ----- The words ------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  [
    "ATP: adenine, ribose and three phosphates,",
    "whose charges push one another apart",
  ],
  [
    "water comes to the last phosphate, held",
    "by a protein that has work to do",
  ],
  [
    "ADP and phosphate, their charges apart, are",
    "lower in energy than ATP and water",
  ],
  [
    "energy from food joins them again,",
    "mostly in mitochondria: ATP, charged",
  ],
];
const written = (c: number): Element[] => {
  const said = SAID[Math.floor(c + 0.5)]!;
  const t = splitAt(c);
  const here = atomsAt(c);
  const at = (id: string): Vec => s(here.atoms.find((a) => a.id === id)!.at);
  const whole = 1 - eased(t, 1.2, 1.5);
  const apart = eased(t, 1.72, 1.92);
  const under = ORIGIN[1] - 1.42;
  return [
    word("title", said[0], [-6.9, 3.62], 0.34, "left"),
    word("titleToo", said[1], [-6.9, 3.2], 0.34, "left"),
    word("adenineSaid", "adenine", [-1.1, 2.5], 0.27, "right"),
    word("riboseSaid", "ribose", [at("C2'")[0] - 0.25, under - 0.12], 0.27),
    ...shown("wholeSaid", whole, () => [
      word("phosphatesSaid", "three phosphates", [at("Pb")[0], under], 0.27),
    ]),
    ...shown("apartSaid", apart, () => [
      word("phosphateSaid", "phosphate", [at("Pg")[0], under], 0.27),
      word(
        "adpSaid",
        "two phosphates: ADP",
        [(at("Pb")[0] + at("Pa")[0]) / 2 - 0.12, under],
        0.27,
      ),
    ]),
    ...shown("protonSaid", apart, () => [
      word(
        "protonName",
        "hydrogen ion",
        add(at("Hw2"), [0.42, 0.06]),
        0.27,
        "left",
      ),
    ]),
    ...shown("waterSaid", 1 - eased(t, 1.05, 1.2), () => [
      word("waterName", "water", add(at("Ow"), [0.45, 0.05]), 0.27, "left"),
    ]),
    word("axisSaid", "free energy, in kJ a mole", [1.8, TOP + 1], 0.27, "left"),
    word("standardSaid", "30.5 standard", [4.92, MIDDLE + 0.2], 0.25),
    word(
      "muscleSaid",
      "64 in muscle",
      [4.92, (LOW + DEEP) / 2 - 0.07],
      0.25,
      "center",
      HUE.onGround,
    ),
    word("foodSaid", "energy", [5.3, MITO[1] + 0.15], 0.27, "right"),
    word("foodToo", "from food", [5.3, MITO[1] - 0.17], 0.27, "right"),
    word(
      "stepSaid",
      "one ATP, one step: kinesin, a motor protein,",
      [-6.9, TRACK + 1.12],
      0.27,
      "left",
    ),
    word(
      "stepToo",
      "hauls a vesicle 8 nanometers along a microtubule",
      [-6.9, TRACK + 0.76],
      0.27,
      "left",
    ),
  ];
};

// ----- A day of it --------------------------------------------------------------------------

/** The heap's rows, the longest at the bottom: as many disks as times a day makes what a body holds. */
const ROWS = Array.from({ length: 16 }, (_, i) => 25 - i);
const GRAIN = 0.098;
/** Where each disk of the heap is, from the plank up, about its middle. */
export const HEAP: readonly Vec[] = ROWS.flatMap((n, row) =>
  Array.from({ length: n }, (_, i): Vec => [
    (i - (n - 1) / 2) * 2 * GRAIN,
    GRAIN + row * 2 * GRAIN * 0.8660254,
  ]).toSorted((a, b) => Math.abs(a[0]) - Math.abs(b[0])),
);
/** How many are made at a part of the day: what is there to begin with, and then the rest. */
export const madeBy = (day: number): number =>
  Math.max(1, Math.round(HEAP.length * day));
const PIVOT: Vec = [0, -1.95];
const ARM = 3.55;
const PLANK = 0.09;
const SCALE = 1.36;

/** The disk by itself, of what there is at once. */
const ONCE: Vec = [1.6, 2.45];
const WEIGHED = {
  pose: "stand",
  facing: "front",
  skin: "tan",
  hair: "short",
} as const;
/** How far the plank tips: to the person's side until as much is made as the person weighs. */
const tiltOf = (day: number): number => 0.13 * (1 - madeBy(day) / HEAP.length);
const onPlank =
  (day: number) =>
  (x: number, y: number): Vec =>
    putAll([[x, y + PLANK]], PIVOT, tiltOf(day))[0]!;
/** A standing person's ankles, left and right, about its middle. */
const [LEFT, RIGHT] = ["footL", "footR"].map(
  (name) =>
    Person.anchors!(Person.props.parse(WEIGHED), undefined as never)[name]!,
) as [Vec, Vec];
/**
 * The person on the plank, both soles on it however it tips: the leg on
 * its lower side straight and the other bent. `at` is its middle.
 */
const standingOn = (
  day: number,
): { readonly at: Vec; readonly build: Record<string, unknown> } => {
  const slope = libm.tan(tiltOf(day));
  // From an ankle straight down to a plank that slopes under its shoe,
  // whose middle is a little out from the ankle.
  const sole = Math.hypot(ADULT.footY, ADULT.footX * slope);
  const out = 0.35 * 0.45 * ADULT.footX;
  const under = LEFT[1] - slope * (LEFT[0] - out) - sole;
  const right: Vec = [RIGHT[0], under + slope * (RIGHT[0] + out) + sole];
  return {
    at: add(onPlank(day)(-ARM, 0), [0, -SCALE * under]),
    build: slope < 1e-9 ? WEIGHED : { ...WEIGHED, reach: { footR: right } },
  };
};
const heapOf = (day: number): Vec[] =>
  HEAP.slice(0, madeBy(day)).map(([x, y]) => onPlank(day)(ARM + x, y));

const dayOf = (day: number): Element[] => {
  const n = madeBy(day);
  const tilt = tiltOf(day);
  const stands = standingOn(day);
  const heap = heapOf(day).map((p) => [...p, GRAIN] as const);
  return [
    group({ key: "seesaw" }, [
      facets(
        [[PIVOT, add(PIVOT, [0.62, -1.1]), add(PIVOT, [-0.62, -1.1])]],
        darker(HUE.beam, 0.12),
        { key: "foot" },
      ),
      facets(
        [
          putAll(
            [
              [-6.4, PLANK],
              [6.4, PLANK],
              [6.4, -PLANK],
              [-6.4, -PLANK],
            ],
            PIVOT,
            tilt,
          ),
        ],
        HUE.beam,
        { key: "plank" },
      ),
    ]),
    group(
      { key: "maker", at: stands.at, scale: SCALE },
      borrowed(`weighed ${n}`, Person, stands.build),
    ),
    group({ key: "madeInADay" }, [
      dots(heap, HUE.atp, { key: "disks" }),
      hoops(heap, HUE.atpEdge, 0.022, { key: "rims" }),
    ]),
    group({ key: "atOnce" }, [
      dots([[...ONCE, GRAIN]], HUE.atp, { key: "disk" }),
      hoops([[...ONCE, GRAIN]], HUE.atpEdge, 0.022, { key: "rim" }),
    ]),
    word(
      "title",
      "a body holds about 250 grams of ATP at once,",
      [-6.9, 3.62],
      0.34,
      "left",
    ),
    word(
      "titleToo",
      "and in a day makes about its own weight of it",
      [-6.9, 3.2],
      0.34,
      "left",
    ),
    word(
      "onceSaid",
      "250 grams: all there is at once",
      [ONCE[0] + 0.25, ONCE[1]],
      0.27,
      "left",
    ),
    word(
      "timesSaid",
      n === HEAP.length
        ? `${n} times that, in a day`
        : `${n} of the ${HEAP.length} made in a day`,
      [ONCE[0] + 0.25, ONCE[1] - 0.4],
      0.27,
      "left",
    ),
  ];
};

// ----- The drawing -------------------------------------------------------------------------------

export interface AtpBuild {
  readonly view: View;
  readonly course: number;
  readonly day: number;
  readonly outline?: string | undefined;
}
/** What an outline goes round, and the shapes inside with a thin line of it. */
const SOLID = [
  "adenine",
  "ribose",
  "phosphates",
  "lastPhosphate",
  "vesicle",
  "kinesin",
  "seesaw",
  "maker",
  "madeInADay",
];
const INKED = ["membrane", "nearHead", "farHead", "foot", "plank"];

export const drawAtp = (b: AtpBuild): Element[] => [
  group(
    { key: "atp", trueColor: true, scaleWidth: true },
    lined(
      b.view === "day"
        ? dayOf(b.day)
        : [
            ...molecule(b.course),
            ...energy(b.course),
            ...walk(b.course),
            ...written(b.course),
          ],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const ATP_BOUNDS: readonly [number, number, number, number] = [
  -7, -3.4, 7, 3.95,
];

/** Where a label for each part ends. */
export function atpAnchors(b: AtpBuild): Record<string, Vec> {
  const c = b.course;
  const here = drawnKeys(drawAtp(b));
  const mol = atomsAt(c);
  const at = (id: string): Vec => s(mol.atoms.find((a) => a.id === id)!.at);
  const { front, load } = walkAt(c);
  const every: Record<string, Vec> =
    b.view === "day"
      ? {
          maker: standingOn(b.day).at,
          madeInADay: heapOf(b.day)[0]!,
          atOnce: ONCE,
          seesaw: PIVOT,
        }
      : {
          adenine: s(SIX),
          ribose: s(SUGAR),
          phosphates: at("Pb"),
          lastPhosphate: at("Pg"),
          water: at("Ow"),
          charges: chargeAt(mol, 1),
          energy: [2.55, lerp(LOW, TOP, 0.5)],
          smallAtp: runAt(c),
          recharging: MITO,
          kinesin: add(front, [0.27, 0]),
          microtubule: [front[0], TRACK - 0.21],
          vesicle: bagOf(load),
        };
  return Object.fromEntries(Object.entries(every).filter(([k]) => here.has(k)));
}

// ----- Props --------------------------------------------------------------------------------------------

const props = z.object({
  /** The drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** "molecule": the molecule, what energy it has and the step it pays for. "day": how much a person makes in a day, on a seesaw. */
  view: z.enum(VIEWS).default("molecule"),
  /** 0 is ATP whole; 1, water at its last phosphate; 2, ADP and phosphate, lower in energy, and a kinesin one step on; 3, ATP charged again. */
  course: z.number().default(0),
  /** With "view": "day", how much of the day has gone, 0 to 1. */
  day: z.number().optional(),
  /** A cartoon line round the molecule, the kinesin and its vesicle, or the seesaw and what is on it. */
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

/** The view each part is drawn in, for those that aren't in both. */
const DAY_PARTS = ["maker", "madeInADay", "atOnce", "seesaw"] as const;
const MOLECULE_PARTS = [
  "adenine",
  "ribose",
  "phosphates",
  "lastPhosphate",
  "water",
  "charges",
  "energy",
  "smallAtp",
  "recharging",
  "kinesin",
  "microtubule",
  "vesicle",
] as const;
const absentOf = (b: AtpBuild): Record<string, string> =>
  Object.fromEntries(
    (b.view === "day" ? MOLECULE_PARTS : DAY_PARTS).map((k) => [
      k,
      `is drawn with "view": "${b.view === "day" ? "molecule" : "day"}"`,
    ]),
  );

function buildOf(p: Props): AtpBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, ATP whole, to ${LAST}, ATP charged again, not ${p.course}`,
      "course",
    );
  }
  if (p.view === "day" && p.course !== 0) {
    throw new RenderError(
      '"course" is the molecule\'s, and "view": "day" doesn\'t draw it: count "day" there, 0 to 1, or leave "view" out',
      "course",
    );
  }
  if (p.view !== "day" && p.day !== undefined) {
    throw new RenderError(
      '"day" is how much of a day has gone, which only "view": "day" draws: add that, or count "course" here',
      "day",
    );
  }
  if (p.day !== undefined && (p.day < 0 || p.day > 1)) {
    throw new RenderError(
      `"day" is how much of the day has gone, 0 to 1, not ${p.day}`,
      "day",
    );
  }
  return {
    view: p.view,
    course: p.course,
    day: p.day ?? 1,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const atpBuild = (given: Record<string, unknown>): AtpBuild =>
  buildOf(props.parse(given));

export const Atp = component({
  describe:
    "What ATP is and how it gives a cell energy: the molecule meeting water and losing a phosphate, the fall in energy that pays for a motor's step, and its charging again.",
  props,
  presets: "asset",
  render: (p: Props) => drawAtp(buildOf(p)),
  anchors: (p: Props) => atpAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => ATP_BOUNDS,
});
