/**
 * Inheritance: how a trait passes from two parents to a child
 * (notebooks/assets.md, "how a trait is inherited"). Each parent is a
 * cell with one pair of the chromosome that carries a gene, one copy
 * from each of its own parents. The pair parts as eggs or sperm are
 * made, one copy to each, and the two kinds stand along the edges of a
 * square, the father's sperm across the top and the mother's eggs down
 * its side. Each box is the child that sperm and that egg make, with one
 * copy from each: the square comes out of the cells.
 *
 * What a cell shows is what its alleles make. An allele that makes a
 * working product shows with one copy: it is dominant. One that makes
 * nothing working shows only where nothing else is made: it is
 * recessive, and a cell with one copy of it carries it and shows
 * nothing, drawn just as one without it. Two that make different
 * products both show, as the A and B of the blood groups do, in
 * BloodTypes' colors and shapes.
 *
 * The mother's chromosomes are in one color and the father's in the
 * other, as Cell colors a cell's two parents' chromosomes in meiosis, so
 * every child is seen to have one of each. On the X a father has one
 * copy and a Y, and a son, with his Y, has no second copy. Where a
 * parent's pair doesn't part (`nondisjunction`), one egg or sperm has
 * both and one has none.
 */

import { HUES as BLOOD } from "./blood-group.ts";
import { cellBuild } from "./cell.ts";
import { lined, parentColors, part, skin } from "./cell-draw.ts";
import {
  TAU,
  add,
  darker,
  dots,
  facets,
  mid,
  ribbon,
  rings,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import { eased } from "./photosynthesis.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `cross` rests at. */
export const CROSS_STEPS = [
  "the two parents, each with a pair of the chromosome that carries the gene, one copy from each of their own parents",
  "the pair parted as eggs and sperm are made: half of them carry one copy, half the other",
  "the square: in each box the child that sperm and that egg make, with one copy from each parent",
  "what each child shows: what its alleles make",
  "a family: each child is one box, drawn by chance, whatever the others were",
] as const;
const LAST = CROSS_STEPS.length - 1;

/** The cell's own colors, as Cell paints a round cell. */
const C = cellBuild({ form: "round" }).colors;
const { one: MATERNAL, two: PATERNAL } = parentColors(C);
const HUE = {
  /** What an allele that makes nothing working is banded. */
  silent: "#f3e7cf",
  nucleus: mix(C.nucleus, "#ffffff", 0.74),
  envelope: C.nucleus,
  grid: "#a49b8d",
  letters: "#8a8f98",
  rim: "#fbf6ee",
} as const;
/** The products of the first and second alleles that show: BloodTypes' A and B. */
const PRODUCTS = [
  { hue: BLOOD.A, shape: "square" },
  { hue: BLOOD.B, shape: "dot" },
] as const;

// ----- The cross ------------------------------------------------------------------------

type Kind = "pair" | "X" | "Y";
/** One copy of the chromosome: whose it is, which of the pair, and what it carries. */
export interface Chromosome {
  /** 0 the mother's, 1 the father's. */
  readonly from: 0 | 1;
  readonly k: number;
  readonly kind: Kind;
  readonly allele?: string;
}

export interface CrossBuild {
  readonly cross: number;
  readonly mother: readonly Chromosome[];
  readonly father: readonly Chromosome[];
  /** The alleles that make a working product, in the order of their colors. */
  readonly dominant: readonly string[];
  readonly incomplete: boolean;
  readonly gene: boolean;
  readonly onX: boolean;
  readonly nondisjunction?: "mother" | "father" | undefined;
  readonly family: number;
  readonly seed: number;
  readonly outline?: string | undefined;
}

/** What a parent's eggs or sperm carry, the two kinds there are. */
export function gametesOf(
  b: CrossBuild,
  who: "mother" | "father",
): Chromosome[][] {
  const pair = b[who];
  return b.nondisjunction === who ? [[...pair], []] : pair.map((c) => [c]);
}

/** What a set of copies makes: each product that shows, and how much of it, 0 to 1. */
export function shownBy(
  b: CrossBuild,
  copies: readonly Chromosome[],
): { readonly allele: string; readonly amount: number }[] {
  if (!b.gene) {
    return [];
  }
  const working = copies.flatMap((c) =>
    c.allele !== undefined && b.dominant.includes(c.allele) ? [c.allele] : [],
  );
  const kinds = b.dominant.filter((a) => working.includes(a));
  if (b.incomplete) {
    // Each copy makes half as much as a cell can hold.
    const all = Math.min(1, working.length / 2);
    return kinds.map((allele) => ({
      allele,
      amount:
        (all * working.filter((a) => a === allele).length) / working.length,
    }));
  }
  // One copy makes enough; two kinds make half each.
  return kinds.map((allele) => ({ allele, amount: 1 / kinds.length }));
}

export interface Child {
  readonly row: number;
  readonly col: number;
  readonly copies: readonly Chromosome[];
  readonly shown: readonly {
    readonly allele: string;
    readonly amount: number;
  }[];
  readonly son: boolean;
  /** Has an allele that makes nothing working, and shows what another makes. */
  readonly carrier: boolean;
}

/** The four children of the square, row by row: the mother's eggs down, the father's sperm across. */
export function childrenOf(b: CrossBuild): Child[] {
  const eggs = gametesOf(b, "mother");
  const sperm = gametesOf(b, "father");
  return eggs.flatMap((egg, row) =>
    sperm.map((sp, col): Child => {
      const copies = [...egg, ...sp];
      const shown = shownBy(b, copies);
      return {
        row,
        col,
        copies,
        shown,
        son: copies.some((c) => c.kind === "Y"),
        carrier:
          b.gene &&
          !b.incomplete &&
          shown.length > 0 &&
          copies.some(
            (c) => c.allele !== undefined && !b.dominant.includes(c.allele),
          ),
      };
    }),
  );
}

/** Which box each child of the family is, by chance: row * 2 + col. */
export const familyOf = (b: CrossBuild): number[] =>
  Array.from({ length: b.family }, (_, k) =>
    Math.min(3, Math.floor(4 * hashed(k + 1, 17 + 31 * b.seed))),
  );

// ----- When ----------------------------------------------------------------------------------

/** How far the eggs and sperm have come from their parents to the square's edges. */
export const partedAt = (t: number): number => eased(t, 0.12, 0.9);
const gridAt = (t: number): number => eased(t, 1.05, 1.5);
/** How far a box's copies have come in from its egg and its sperm. */
const cameAt = (t: number, box: number): number =>
  eased(t, 1.3 + 0.08 * box, 1.75 + 0.08 * box);
/** How far a child's cell has formed round its copies. */
export const formedAt = (t: number): number => eased(t, 1.7, 2.05);
/** How much of what each child makes is there. */
export const madeAt = (t: number): number => eased(t, 2.15, 2.85);
const bornAt = (t: number, k: number, n: number): number =>
  eased(t, 3.1 + (0.6 * k) / n, 3.3 + (0.6 * k) / n);

// ----- Where ----------------------------------------------------------------------------------

/** A box's side. */
const S = 1.5;
const boxAt = (row: number, col: number): Vec => [
  S * (col + 0.5),
  -S * (row + 0.5),
];
const FATHER: Vec = [S, 2];
const MOTHER: Vec = [-2, -S];
const spermAt = (col: number): Vec => [S * (col + 0.5), 0.6];
const eggAt = (row: number): Vec => [-0.62, -S * (row + 0.5)];
/** The family, a column beside the square. */
const KIN_X = 3.95;
const kinAt = (k: number, n: number): Vec => [KIN_X, (-3 * (k + 0.5)) / n];

interface Size {
  readonly r: number;
  readonly nucleus: number;
  readonly copy: number;
}
/** How large each sort of cell is drawn, and its nucleus and copies within it. */
const SIZES: Readonly<Record<"parent" | "egg" | "sperm" | "child", Size>> = {
  parent: { r: 0.6, nucleus: 0.36, copy: 1 },
  egg: { r: 0.4, nucleus: 0.25, copy: 0.62 },
  sperm: { r: 0.2, nucleus: 0, copy: 0.62 },
  child: { r: 0.5, nucleus: 0.31, copy: 0.84 },
};
/** A copy's length and half width at scale 1, and the Y's length. */
const LONG = 0.36;
const THICK = 0.048;
const SHORT = 0.2;
/** Copies side by side in a nucleus: their spacing at scale 1. */
const SPACED = 0.14;
/** The light rim round an allele's band, so that it reads on a copy of its own hue. */
const RIM = 0.014;
/** The letters' size. */
const LETTER = 0.2;

/** Where each of `n` copies stands in a nucleus at `at`, at scale `s`. */
const slots = (at: Vec, n: number, s: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    at[0] + (i - (n - 1) / 2) * SPACED * s,
    at[1],
  ]);

// ----- Drawing ------------------------------------------------------------------------------

/** A copy stood upright at `at`, at scale `s`: its body and its allele's band. */
interface Drawn {
  readonly from: 0 | 1;
  readonly body: Vec[];
  /** The band and the product its allele makes, -1 for none. */
  readonly band?: {
    readonly loop: Vec[];
    readonly rim: Vec[];
    readonly product: number;
  };
}
function copyOf(b: CrossBuild, c: Chromosome, at: Vec, s: number): Drawn {
  const long = (c.kind === "Y" ? SHORT : LONG) * s;
  const half = THICK * s;
  const top = at[1] + long / 2;
  const line = Array.from({ length: 15 }, (_, i): Vec => [
    at[0],
    top - (long * i) / 14,
  ]);
  // Waisted at its centromere, a little above its middle.
  const waist = (u: number): number => {
    const z = (u - 0.42) / 0.09;
    return half * (1 - 0.38 * libm.exp(-z * z));
  };
  const body = ribbon(line, waist);
  if (!b.gene || c.allele === undefined) {
    return { from: c.from, body };
  }
  // The gene's place, on the upper arm.
  const band = Array.from({ length: 4 }, (_, i): Vec => [
    at[0],
    top - long * (0.17 + (0.11 * i) / 3),
  ]);
  return {
    from: c.from,
    body,
    band: {
      loop: ribbon(band, () => half * 1.3),
      rim: ribbon(
        [add(band[0]!, [0, RIM * s]), ...band, add(band[3]!, [0, -RIM * s])],
        () => half * 1.3 + RIM * s,
      ),
      product: b.dominant.indexOf(c.allele),
    },
  };
}

/**
 * The copies in a cell: the mother's and the father's each one shape,
 * the bands of what makes nothing ("recessive") and of what makes a
 * product ("dominant", one shape for each product).
 */
function copiesOf(drawn: readonly Drawn[]): Element[] {
  const bodies = ([0, 1] as const).flatMap((from) => {
    const loops = drawn.filter((d) => d.from === from).map((d) => d.body);
    return loops.length === 0
      ? []
      : [
          soft(loops, from === 0 ? MATERNAL : PATERNAL, {
            key: from === 0 ? "maternal" : "paternal",
          }),
        ];
  });
  const bands = (product: number): Vec[][] =>
    drawn.flatMap((d) => (d.band?.product === product ? [d.band.loop] : []));
  const silent = bands(-1);
  const rims = drawn.flatMap((d) => (d.band === undefined ? [] : [d.band.rim]));
  return [
    ...part("chromosomes", bodies),
    ...part("alleles", [
      ...(rims.length === 0 ? [] : [soft(rims, HUE.rim)]),
      ...(silent.length === 0
        ? []
        : [facets(silent, HUE.silent, { key: "recessive" })]),
      ...part(
        "dominant",
        PRODUCTS.flatMap(({ hue }, k) => {
          const loops = bands(k);
          return loops.length === 0 ? [] : [facets(loops, hue)];
        }),
      ),
    ]),
  ];
}

/** How many places a cell's product fills, round its nucleus. */
const MADE = 14;
/** The `i`th of them, between the nucleus (`inner`) and the membrane. */
const madePlace = (i: number, at: Vec, inner: number, outer: number): Vec =>
  spoke(
    at,
    lerp(inner, outer, 0.5 + 0.16 * (hashed(i, 5) - 0.5)),
    ((i + 0.3 * hashed(i, 6)) / MADE) * TAU + 0.4,
  );

/** What a cell makes, in its cytoplasm round the nucleus. */
function productOf(
  b: CrossBuild,
  shown: Child["shown"],
  at: Vec,
  inner: number,
  outer: number,
  made: number,
): Element[] {
  const n = MADE;
  const place = Array.from({ length: n }, (_, i) =>
    madePlace(i, at, inner, outer),
  );
  // Each product takes its share of the places, in turn round the cell.
  const out: Element[] = [];
  let given = 0;
  const size = (outer - inner) * 0.27;
  for (const { allele, amount } of shown) {
    const count = Math.round(amount * n * made);
    const mine = place.filter((_, i) => i % shown.length === given);
    const k = b.dominant.indexOf(allele);
    const { hue, shape } = PRODUCTS[k]!;
    const here = mine.slice(0, Math.min(count, mine.length));
    if (here.length > 0) {
      out.push(
        shape === "dot"
          ? dots(
              here.map(([x, y]) => [x, y, size] as const),
              hue,
            )
          : facets(
              here.map((p, i) =>
                [0, 1, 2, 3].map((j) =>
                  spoke(p, size * 1.25, (j / 4) * TAU + 0.785 + 0.3 * i),
                ),
              ),
              hue,
            ),
      );
    }
    given++;
  }
  return part("shown", out);
}

/** A round cell: its membrane and cytoplasm, what it makes, its nucleus and its copies. */
function cellOf(
  b: CrossBuild,
  at: Vec,
  size: Size,
  copies: readonly {
    readonly c: Chromosome;
    readonly at: Vec;
    readonly s: number;
  }[],
  shown: Child["shown"],
  made: number,
  formed = 1,
): Element[] {
  const loop = roundOutline(size.r * formed, size.r * formed, 0.6, 40).map(
    (p) => add(p, at),
  );
  const drawn = copies.map(({ c, at: there, s }) => copyOf(b, c, there, s));

  return [
    ...(formed > 0.02 ? skin([loop], C, 0, 0.034 * formed) : []),
    ...(formed > 0.5
      ? productOf(b, shown, at, size.nucleus, size.r - 0.04, made)
      : []),
    ...(size.nucleus > 0 && formed > 0.02
      ? part("nuclei", [
          dots([[...at, size.nucleus * formed]], HUE.nucleus),
          rings(
            [
              roundOutline(
                size.nucleus * formed,
                size.nucleus * formed,
                0.3,
                36,
              ).map((p) => add(p, at)),
            ],
            HUE.envelope,
            0.022,
          ),
        ])
      : []),
    ...copiesOf(drawn),
  ];
}

/** A sperm: its head, with its copies in it, and its tail up and away from the square. */
function spermOf(
  b: CrossBuild,
  at: Vec,
  copies: readonly {
    readonly c: Chromosome;
    readonly at: Vec;
    readonly s: number;
  }[],
  grown: number,
): Element[] {
  const head = roundOutline(0.17 * grown, 0.25 * grown, 0.2, 32).map((p) =>
    add(p, at),
  );
  const tail = Array.from({ length: 9 }, (_, i): Vec => [
    at[0] + 0.05 * libm.sin(i * 1.3) * grown,
    at[1] + (0.25 + 0.07 * i) * grown,
  ]);
  const drawn = copies.map(({ c, at: there, s }) => copyOf(b, c, there, s));
  return [
    strokes([tail], darker(C.membrane, 0.05), 0.03, { key: "tail" }),
    ...skin([head], C, 0, 0.03),
    ...copiesOf(drawn),
  ];
}

const placed = (
  copies: readonly Chromosome[],
  at: Vec,
  s: number,
): { c: Chromosome; at: Vec; s: number }[] =>
  slots(at, copies.length, s).map((p, i) => ({ c: copies[i]!, at: p, s }));

/** A child's genotype, as a Punnett square writes it. */
export const genotypeOf = (
  b: CrossBuild,
  copies: readonly Chromosome[],
): string =>
  copies
    .map((c) =>
      c.kind === "Y"
        ? "Y"
        : `${b.onX ? "X" : ""}${b.gene ? (c.allele ?? "") : ""}`,
    )
    .join(" ");

interface Drawing {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
}

function drawing(b: CrossBuild): Drawing {
  const t = b.cross;
  const anchors: Record<string, Vec> = {};
  const parted = partedAt(t);
  const kids = childrenOf(b);

  // ----- The parents, who keep their own pair.
  const parent = (who: "mother" | "father", at: Vec): Element[] => {
    const pair = b[who];
    const copies = placed(pair, [at[0], at[1]], SIZES.parent.copy);
    // Away from the square and clear of what is written: the mother's
    // on her left, the father's up on his right.
    anchors[who] = add(
      at,
      who === "mother"
        ? [-SIZES.parent.r * 0.8, 0.12]
        : [SIZES.parent.r * 0.55, SIZES.parent.r * 0.55],
    );
    // Written as a square writes them: the mother's under her, the
    // father's on his left, clear of his sperm and his labels.
    const written = text(genotypeOf(b, pair), {
      at:
        who === "mother"
          ? add(at, [0, -SIZES.parent.r - 0.2])
          : add(at, [-SIZES.parent.r - 0.12, 0]),
      size: LETTER,
      fill: HUE.letters,
      align: who === "mother" ? "center" : "right",
      valign: "middle",
      key: "genotypes",
    });
    return part(who, [
      ...cellOf(b, at, SIZES.parent, copies, shownBy(b, pair), 1),
      ...(genotypeOf(b, pair).trim() === "" ? [] : [written]),
    ]);
  };

  // ----- The eggs and sperm, each with a copy of what it carries, come out to the edges.
  const egg = gametesOf(b, "mother");
  const sperm = gametesOf(b, "father");
  const fromParent = (who: "mother" | "father", c: Chromosome): Vec => {
    const pair = b[who];
    return slots(who === "mother" ? MOTHER : FATHER, pair.length, 1)[
      pair.indexOf(c)
    ]!;
  };
  const gameteCopies = (
    who: "mother" | "father",
    copies: readonly Chromosome[],
    at: Vec,
  ) =>
    placed(copies, at, SIZES.egg.copy).map((p) => ({
      ...p,
      at: mid(fromParent(who, p.c), p.at, parted),
      s: lerp(1, SIZES.egg.copy, parted),
    }));
  // What each egg and sperm carries, written beside it once it is out,
  // as a square's edges are.
  const gameteLetters = (
    copies: readonly Chromosome[],
    at: Vec,
    align: "left" | "right",
  ): Element[] => {
    const said = genotypeOf(b, copies);
    return said === "" || parted < 0.6
      ? []
      : part(
          "letters",
          [
            text(said, {
              at,
              size: LETTER,
              fill: HUE.letters,
              align,
              valign: "middle",
            }),
          ],
          eased(parted, 0.6, 0.95),
        );
  };
  const eggs =
    t < 0.12
      ? []
      : egg.flatMap((copies, row) => {
          const at = mid(MOTHER, eggAt(row), parted);
          return [
            group({ key: `egg${row}` }, [
              ...cellOf(
                b,
                at,
                SIZES.egg,
                gameteCopies("mother", copies, at),
                [],
                0,
                lerp(0.35, 1, parted),
              ),
              ...gameteLetters(
                copies,
                add(at, [-SIZES.egg.r - 0.08, 0]),
                "right",
              ),
            ]),
          ];
        });
  const sperms =
    t < 0.12
      ? []
      : sperm.flatMap((copies, col) => {
          const at = mid(FATHER, spermAt(col), parted);
          return [
            group({ key: `sperm${col}` }, [
              ...spermOf(
                b,
                at,
                gameteCopies("father", copies, at),
                lerp(0.35, 1, parted),
              ),
              ...gameteLetters(copies, add(at, [-0.17 - 0.08, -0.04]), "right"),
            ]),
          ];
        });
  if (t >= 0.12) {
    anchors["eggs"] = add(mid(MOTHER, eggAt(0), parted), [
      0,
      0.3 * lerp(0.35, 1, parted),
    ]);
    // On the last, its side away from the rest.
    anchors["sperm"] = add(
      mid(FATHER, spermAt(sperm.length - 1), parted),
      [0.1, -0.08],
    );
  }

  // ----- The square, and the child in each box.
  const grid = gridAt(t);
  const square =
    grid <= 0.01
      ? []
      : [
          strokes(
            [0, 1, 2].flatMap((i) => [
              [
                [S * i, 0],
                [S * i, -2 * S * grid],
              ] as Vec[],
              [
                [0, -S * i],
                [2 * S * grid, -S * i],
              ] as Vec[],
            ]),
            HUE.grid,
            0.024,
          ),
          strokes(
            [
              [
                [2 * S, 0],
                [2 * S, -2 * S * grid],
              ],
              [
                [0, -2 * S],
                [2 * S * grid, -2 * S],
              ],
            ],
            HUE.grid,
            0.024,
          ),
        ];
  if (grid > 0.01) {
    anchors["square"] = [S, -0.2];
  }
  const formed = formedAt(t);
  const made = madeAt(t);
  const boxes = kids.flatMap((k, box) => {
    const came = cameAt(t, box);
    if (came <= 0) {
      return [];
    }
    const center = add(boxAt(k.row, k.col), [0, 0.1]);
    const s = SIZES.child.copy;
    const there = slots(center, k.copies.length, s);
    const egg0 = placed(egg[k.row]!, eggAt(k.row), SIZES.egg.copy);
    const sp0 = placed(sperm[k.col]!, spermAt(k.col), SIZES.egg.copy);
    const from = [...egg0, ...sp0];
    const copies = k.copies.map((c, i) => ({
      c,
      at: mid(from[i]!.at, there[i]!, came),
      s: lerp(SIZES.egg.copy, s, came),
    }));
    const body = cellOf(b, center, SIZES.child, copies, k.shown, made, formed);
    const written =
      formed < 0.5
        ? []
        : [
            text(genotypeOf(b, k.copies), {
              at: add(boxAt(k.row, k.col), [0, -0.6]),
              size: 0.2,
              fill: HUE.letters,
              align: "center",
              valign: "middle",
              key: "genotypes",
            }),
          ];
    return [
      { k, center, el: group({ key: `box${box}` }, [...body, ...written]) },
    ];
  });
  // Sons and daughters apart on the X, and within them the carriers: a
  // child's place in the parts is its genotype's, the same at every count.
  const sexes = b.onX
    ? ([
        ["daughters", false],
        ["sons", true],
      ] as const)
    : ([[undefined, undefined]] as const);
  const children = sexes.flatMap(([sex, son]) => {
    const these = boxes.filter((x) => son === undefined || x.k.son === son);
    if (sex !== undefined && these.length > 0) {
      anchors[sex] = add(these[0]!.center, [
        these[0]!.k.col === 0 ? -0.32 : 0.32,
        0.3,
      ]);
    }
    const carriers = these.filter((x) => x.k.carrier);
    if (carriers.length > 0) {
      // On its side away from the other boxes.
      anchors["carriers"] ??= add(carriers[0]!.center, [
        carriers[0]!.k.col === 0 ? -0.4 : 0.4,
        -0.1,
      ]);
    }
    const els = [
      ...these.filter((x) => !x.k.carrier).map((x) => x.el),
      ...part(
        "carriers",
        carriers.map((x) => x.el),
      ),
    ];
    return sex === undefined ? els : part(sex, els);
  });
  if (children.length > 0) {
    anchors["children"] = add(boxAt(0, 0), [-0.3, 0.42]);
  }

  // ----- A family, each child one box by chance.
  const picks = familyOf(b);
  const family = picks.flatMap((box, k) => {
    const born = bornAt(t, k, picks.length);
    if (born <= 0.01) {
      return [];
    }
    const kid = kids[box]!;
    const n = picks.length;
    const at = kinAt(k, n);
    const shrink = Math.min(0.62, 2.4 / n / 1.1);
    const size = {
      r: SIZES.child.r * shrink,
      nucleus: SIZES.child.nucleus * shrink,
      copy: SIZES.child.copy * shrink,
    };
    const copies = placed(kid.copies, at, size.copy);
    const corner = add(boxAt(kid.row, kid.col), [
      -S / 2 + 0.16 + 0.19 * picks.slice(0, k).filter((p) => p === box).length,
      S / 2 - 0.18,
    ]);
    return [
      group({ key: `kin${k}`, opacity: born }, [
        ...cellOf(b, at, size, copies, kid.shown, 1, 1),
        ...part("numbers", [
          text(`${k + 1}`, {
            at: add(at, [-size.r - 0.2, 0]),
            size: LETTER,
            fill: HUE.letters,
            align: "center",
            valign: "middle",
          }),
          // And in the corner of its box.
          text(`${k + 1}`, {
            at: corner,
            size: 0.17,
            fill: HUE.letters,
            align: "center",
            valign: "middle",
          }),
        ]),
      ]),
    ];
  });
  if (family.length > 0) {
    anchors["family"] = add(kinAt(0, picks.length), [0.2, 0.2]);
  }

  // ----- Where the parts' labels go.
  const motherCopies = placed(b.mother, MOTHER, 1);
  // On the father's last copy, the mother's being crowded with the rest.
  const fatherCopies = placed(b.father, FATHER, 1);
  anchors["chromosomes"] = add(fatherCopies.at(-1)!.at, [0, -0.08]);
  anchors["nuclei"] = add(MOTHER, [0, SIZES.parent.nucleus - 0.03]);
  if (b.gene && b.mother[0]!.allele !== undefined) {
    anchors["alleles"] = add(motherCopies[0]!.at, [0, LONG * 0.28]);
  }
  // On what a parent makes, on its side away from the square: the
  // places that face left for the mother and up and left for the father,
  // even ones, which a first product fills whatever it shares them with.
  const showing = [
    ...(shownBy(b, b.mother).length > 0 ? [[MOTHER, 6] as const] : []),
    ...(shownBy(b, b.father).length > 0 ? [[FATHER, 4] as const] : []),
  ];
  if (showing.length > 0) {
    const [at, i] = showing[0]!;
    anchors["shown"] = madePlace(
      i,
      at,
      SIZES.parent.nucleus,
      SIZES.parent.r - 0.04,
    );
  }

  return {
    els: [
      ...part("square", square),
      ...parent("mother", MOTHER),
      ...parent("father", FATHER),
      ...part("eggs", eggs),
      ...part("sperm", sperms),
      ...part("children", children),
      ...part("family", family),
    ],
    anchors,
  };
}

export const drawCross = (b: CrossBuild): Element[] => drawing(b).els;
export const crossAnchors = (b: CrossBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function absentOf(b: CrossBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const why: Readonly<Record<string, string>> = {
    eggs: `the eggs and sperm are made from "cross" 0.12`,
    sperm: `the eggs and sperm are made from "cross" 0.12`,
    square: `the square is drawn from "cross" 1.05`,
    children: `the children form in the square from "cross" 1.3`,
    shown: b.gene
      ? `no allele here makes a working product: each one given is recessive. "dominant" names those that do`
      : `no gene is marked: "gene" is false`,
    alleles: `no gene is marked: "gene" is false`,
    carriers:
      b.cross < 1.3
        ? `the children form from "cross" 1.3`
        : `no child here has one copy of a recessive allele beside a dominant one, with "dominance" "complete"`,
    sons: b.onX
      ? `the children form from "cross" 1.3`
      : `sons and daughters are told apart with "on": "X"`,
    daughters: b.onX
      ? `the children form from "cross" 1.3`
      : `sons and daughters are told apart with "on": "X"`,
    family: `the family is drawn from "cross" 3.1`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

// ----- The component ------------------------------------------------------------------------------

const props = z.object({
  /** A drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 eggs and sperm made, 2 the children in the square, 3 what each shows, 4 a family. */
  cross: z.number().default(0),
  /** The mother's two alleles, one on each copy: ["A", "a"]. */
  mother: z.array(z.string()).default(["A", "a"]),
  /** The father's two alleles, ["A", "a"] unless given; on the X, his one, beside his Y, ["A"] unless given. */
  father: z.array(z.string()).optional(),
  /** "X" puts the gene on the X chromosome, which a father has one of. */
  on: z.enum(["pair", "X"]).default("pair"),
  /** The alleles that make a working product and show over the rest; at most two, which then both show. */
  dominant: z.array(z.string()).optional(),
  /** "incomplete": each copy makes half, and one copy shows half. */
  dominance: z.enum(["complete", "incomplete"]).default("complete"),
  /** false draws the copies with no gene marked: for how many there are. */
  gene: z.boolean().default(true),
  /** The parent whose pair doesn't part: one egg or sperm has both copies and one has none. */
  nondisjunction: z.enum(["mother", "father"]).optional(),
  /** How many children the family has, drawn by chance, 1 to 6. */
  family: z.number().default(4),
  /** Which family chance draws. */
  seed: z.number().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

const ALLELE = /^[A-Za-z0-9]{1,3}$/;

function buildOf(p: Props): CrossBuild {
  if (p.cross < 0 || p.cross > LAST) {
    throw new RenderError(
      `"cross" counts the steps from two parents to a family of children, from 0 to ${LAST}, not ${p.cross}`,
      "cross",
    );
  }
  const onX = p.on === "X";
  if (p.mother.length !== 2) {
    throw new RenderError(
      `"mother" gives her two alleles, one on each copy${onX ? " of her X" : ""}, as ["A", "a"]: not ${p.mother.length}`,
      "mother",
    );
  }
  const fathers = onX ? 1 : 2;
  const father = p.father ?? (onX ? ["A"] : ["A", "a"]);
  if (father.length !== fathers) {
    throw new RenderError(
      onX
        ? `"father" gives the one allele on his X, as ["a"], since his other is a Y, which doesn't carry the gene: not ${father.length}`
        : `"father" gives his two alleles, one on each copy, as ["A", "a"]: not ${father.length}`,
      "father",
    );
  }
  for (const [prop, list] of [
    ["mother", p.mother],
    ["father", father],
  ] as const) {
    for (const a of list) {
      if (!ALLELE.test(a)) {
        throw new RenderError(
          `"${prop}" names each allele in one to three letters or digits, as "A" or "a": not "${a}"`,
          prop,
        );
      }
    }
  }
  const all = [...new Set([...p.mother, ...father])];
  const dominant = p.dominant ?? all.filter((a) => /^[A-Z]/.test(a));
  for (const a of dominant) {
    if (!all.includes(a)) {
      throw new RenderError(
        `"dominant" names "${a}", which neither parent has: they have ${all.map((x) => `"${x}"`).join(", ")}`,
        "dominant",
      );
    }
  }
  if (dominant.length > PRODUCTS.length) {
    throw new RenderError(
      `"dominant" can name two alleles at most, which then both show: give the ones that show over the rest, as ["A", "B"] for the blood groups, not ${dominant.map((x) => `"${x}"`).join(", ")}`,
      "dominant",
    );
  }
  if (p.family < 1 || p.family > 6 || !Number.isInteger(p.family)) {
    throw new RenderError(
      `"family" is how many children are drawn, a whole number from 1 to 6, not ${p.family}`,
      "family",
    );
  }
  const pair = (
    from: 0 | 1,
    alleles: readonly string[],
    kinds: readonly Kind[],
  ): Chromosome[] =>
    kinds.map((kind, k) => ({
      from,
      k,
      kind,
      ...(kind === "Y" ? {} : { allele: alleles[k]! }),
    }));
  return {
    cross: p.cross,
    mother: pair(0, p.mother, onX ? ["X", "X"] : ["pair", "pair"]),
    father: pair(1, father, onX ? ["X", "Y"] : ["pair", "pair"]),
    dominant,
    incomplete: p.dominance === "incomplete",
    gene: p.gene,
    onX,
    nondisjunction: p.nondisjunction,
    family: p.family,
    seed: p.seed,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const crossBuild = (given: Record<string, unknown>): CrossBuild =>
  buildOf(props.parse(given));

export const Inheritance = component({
  describe:
    "How a trait passes from two parents to a child: each parent's pair of chromosomes parts into its eggs or sperm, which stand along the edges of a Punnett square, each box the child they make; dominant, recessive and both showing, on the X, and a pair that doesn't part.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "inheritance", trueColor: true, scaleWidth: true },
        lined(
          drawCross(b),
          b.outline,
          ["mother", "father", "eggs", "sperm", "children", "family"],
          ["bilayer"],
        ),
      ),
    ];
  },
  anchors: (p: Props) => crossAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [-2.75, -3.2, 4.4, 2.75] as const,
});
