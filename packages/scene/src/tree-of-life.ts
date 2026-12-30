/**
 * How to read a tree of life (notebooks/assets.md, "How to read a tree of
 * life"): what a tree is, built fork by fork; how to read who is closest,
 * with branches that turn around their forks and change nothing; what
 * students make of one; the usual mistakes beside the right reading; how
 * a tree is worked out, from traits and from DNA; what a group is; and
 * what DNA changed, and what is still debated.
 *
 * Every tree here is one kind of thing, `Tree`, and `laid` places it. A
 * branch turns as a hanging mobile does: all of it is mirrored about the
 * middle of its own tips, so which fork two tips share cannot change.
 */

import { lined } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, soft } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { KIN } from "./tree-of-life-kin.ts";
import type { Kin, KinKey } from "./tree-of-life-kin.ts";
import { drawnKeys } from "./unseen.ts";

export const TREE_VIEWS = [
  "build",
  "turn",
  "asked",
  "mistakes",
  "traits",
  "letters",
  "groups",
  "surprises",
] as const;
export type TreeView = (typeof TREE_VIEWS)[number];
export const LAST: Readonly<Record<TreeView, number>> = {
  build: 5,
  turn: 3,
  asked: 2,
  mistakes: 3,
  traits: 2,
  letters: 3,
  groups: 2,
  surprises: 2,
};
export interface TreeBuild {
  readonly shows: TreeView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Trees ------------------------------------------------------------------------------------

/** Where a line ends: one living now, or known from fossils and ended so long ago. */
export interface Tip {
  readonly tip: string;
  readonly ended?: number;
}
/** An ancestor two lines shared, and how long ago. */
export interface Fork {
  readonly fork: string;
  readonly at: number;
  readonly of: readonly [Tree, Tree];
}
export type Tree = Tip | Fork;
const isTip = (t: Tree): t is Tip => "tip" in t;
export const tipsOf = (t: Tree): string[] =>
  isTip(t) ? [t.tip] : t.of.flatMap(tipsOf);
export const forksOf = (t: Tree): Fork[] =>
  isTip(t) ? [] : [t, ...t.of.flatMap(forksOf)];
/** The latest fork two tips share. */
export function shared(t: Tree, a: string, b: string): Fork {
  const under = isTip(t)
    ? undefined
    : t.of.find((c) => {
        const all = tipsOf(c);
        return all.includes(a) && all.includes(b);
      });
  if (isTip(t)) {
    throw new Error(`${a} and ${b} share no fork`);
  }
  return under === undefined ? t : shared(under, a, b);
}

/** How a tree is put on the page. */
export interface Lay {
  /** Where a time is, across. */
  readonly x: (ago: number) => number;
  /** The first tip's height, and how far apart they are. */
  readonly top: number;
  readonly apart: number;
  /** How far each fork is turned, 0 to 1. */
  readonly turned?: Readonly<Record<string, number>>;
}
export interface Laid {
  readonly tips: readonly { readonly tip: string; readonly at: Vec }[];
  readonly forks: readonly {
    readonly fork: string;
    readonly at: Vec;
    readonly ago: number;
  }[];
  /** One line from each fork to each of the two below it: across from the fork's height, then along. */
  readonly branches: readonly {
    readonly from: string;
    readonly to: string;
    readonly line: readonly Vec[];
  }[];
}
export function laid(tree: Tree, lay: Lay): Laid {
  let row = 0;
  /** Heights of everything in a part of the tree, and its own. */
  const place = (
    t: Tree,
  ): { own: number; all: Map<string, number>; span: [number, number] } => {
    if (isTip(t)) {
      const y = lay.top - row++ * lay.apart;
      return { own: y, all: new Map([[t.tip, y]]), span: [y, y] };
    }
    const [a, b] = [place(t.of[0]), place(t.of[1])];
    const span: [number, number] = [
      Math.min(a.span[0], b.span[0]),
      Math.max(a.span[1], b.span[1]),
    ];
    const middle = (span[0] + span[1]) / 2;
    const c = libm.cos(Math.PI * clamp(lay.turned?.[t.fork] ?? 0));
    const turn = (y: number): number => middle + (y - middle) * c;
    const own = turn((a.own + b.own) / 2);
    return {
      own,
      all: new Map([
        ...[...a.all, ...b.all].map(([k, y]) => [k, turn(y)] as const),
        [t.fork, own],
      ]),
      span,
    };
  };
  const { all } = place(tree);
  const xOf = (t: Tree): number => lay.x(isTip(t) ? (t.ended ?? 0) : t.at);
  const nameOf = (t: Tree): string => (isTip(t) ? t.tip : t.fork);
  const at = (t: Tree): Vec => [xOf(t), all.get(nameOf(t))!];
  const everyTip = (t: Tree): Tip[] =>
    isTip(t) ? [t] : t.of.flatMap(everyTip);
  return {
    tips: everyTip(tree).map((t) => ({ tip: t.tip, at: at(t) })),
    forks: forksOf(tree).map((f) => ({ fork: f.fork, at: at(f), ago: f.at })),
    branches: forksOf(tree).flatMap((f) =>
      f.of.map((c) => {
        const [p, q] = [at(f), at(c)];
        return {
          from: f.fork,
          to: nameOf(c),
          line: [p, [p[0], q[1]], q] satisfies Vec[],
        };
      }),
    ),
  };
}
/** The branches from a fork out to a tip. */
export function wayTo(tree: Laid, from: string, tip: string): Vec[][] {
  const out: Vec[][] = [];
  for (let to = tip; to !== from;) {
    const b = tree.branches.find((x) => x.to === to)!;
    out.unshift([...b.line]);
    to = b.from;
  }
  return out;
}

// ----- What was measured ------------------------------------------------------------------

/** Forks of the first tree: the middle of the estimates TimeTree puts together, in millions of years, and their range (read 2026). */
export const DATES = {
  apes: { at: 6.5, from: 6.2, to: 6.7 },
  mammals: { at: 84, from: 80.1, to: 86.9 },
  young: { at: 319, from: 316.7, to: 321 },
  limbs: { at: 352, from: 349.4, to: 354.7 },
  bony: { at: 435, from: 428.1, to: 442.1 },
  jaws: { at: 463, from: 447.1, to: 479.4 },
} as const;
export type Dated = keyof typeof DATES;
/** In the order they are added, going back in time. */
const ADDED: readonly { fork: Dated; tip: KinKey }[] = [
  { fork: "apes", tip: "chimpanzee" },
  { fork: "mammals", tip: "mouse" },
  { fork: "young", tip: "chicken" },
  { fork: "limbs", tip: "frog" },
  { fork: "bony", tip: "salmon" },
  { fork: "jaws", tip: "shark" },
];
/** The first tree with so many forks. */
export const grownTo = (n: number): Tree =>
  ADDED.slice(0, n).reduce<Tree>(
    (t, { fork, tip }) => ({ fork, at: DATES[fork].at, of: [t, { tip }] }),
    { tip: "human" },
  );
export const WHOLE = grownTo(ADDED.length);
/** Students of biology asked for the closest relatives of B on a tree like this one: how many were right, and how many named A, among those who answered (Sandvik 2008). */
export const ASKED = {
  students: 31,
  answered: 29,
  right: 0,
  namedA: 25,
} as const;
export const LETTERED: Tree = {
  fork: "all",
  at: 5,
  of: [
    { tip: "A" },
    {
      fork: "withB",
      at: 4,
      of: [
        { tip: "B" },
        {
          fork: "rest",
          at: 3,
          of: [
            { fork: "cd", at: 1.6, of: [{ tip: "C" }, { tip: "D" }] },
            { fork: "ef", at: 1, of: [{ tip: "E" }, { tip: "F" }] },
          ],
        },
      ],
    },
  ],
};
/** Letters 964 to 990 of the gene for cytochrome c oxidase subunit 1, from each one's mitochondrial DNA in GenBank. */
export const LETTERS = {
  human: { from: "NC_012920.1", says: "AGCTGACTCGCCACACTCCACGGAAGC" },
  chimpanzee: { from: "NC_001643.1", says: "AGCTGACTCGCTACACTTCACGGAAGC" },
  gorilla: { from: "NC_011120.1", says: "AGCTGACTCGCTACACTCCATGGAAGT" },
  mouse: { from: "NC_005089.1", says: "AGCTGACTTGCAACCCTACACGGAGGT" },
} as const;
export type Lettered = keyof typeof LETTERS;
export const differing = (a: Lettered, b: Lettered): number[] =>
  [...LETTERS[a].says].flatMap((l, i) => (l === LETTERS[b].says[i] ? [] : [i]));
/** Letters that differ from the human's over the gene's 1,537 letters that all four have, counted for this drawing; and of 504 stretches of 27 letters, those that give the whole gene's tree. */
export const WHOLE_GENE = {
  long: 1537,
  chimpanzee: 134,
  gorilla: 165,
  mouse: 340,
  stretches: 504,
  agree: 105,
} as const;

// ----- Colors and words -----------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  line: "#5b616b",
  ancestor: "#dd9a00",
  range: "#f2d58c",
  closer: "#137f7b",
  farther: "#7646ad",
  wrong: "#c5386c",
  change: "#2a86c8",
  changed: "#cfe3f4",
  group: "#cde4dc",
  inner: "#a9d3c6",
  pale: "#b5afa4",
} as const;
const BEHIND = { container: false } as const;

const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
type Side = "left" | "center" | "right";
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
/** The same, on a card. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: Side = "left",
  size = 0.25,
): Element[] => small(key, says, at, align, size, INK);
const titled = (
  step: number,
  all: readonly string[],
  title: string,
): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word(
    "subtitle",
    all[Math.min(all.length - 1, Math.round(step))]!,
    [-7.45, 3.35],
    0.28,
    "left",
  ),
];
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** The other way: gone before what comes at this step begins to show. */
const leaves = (step: number, n: number): number =>
  clamp(1 - (step - n + 1) * 5);
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const block = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(shut(box(x0, y0, x1, y1)), { key, fill, stroke: null, ...extra });
const paper = ([x0, y0, x1, y1]: Box): Element[] => [
  block("paper", [x0, y0, x1, y1], HUE.card, BEHIND),
  path(shut(box(x0, y0, x1, y1)), {
    key: "paperRim",
    fill: null,
    stroke: HUE.cardRim,
    width: 0.03,
  }),
];
/** A line with a head. */
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.06,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.08 + width * 1.4;
  const [u, v] = [((b[0] - a[0]) / d) * head, ((b[1] - a[1]) / d) * head];
  return lines(
    [
      line,
      [
        [b[0] - u - v * 0.75, b[1] - v + u * 0.75],
        b,
        [b[0] - u + v * 0.75, b[1] - v - u * 0.75],
      ],
    ],
    width,
    { key, stroke },
  );
};
const rows = (n: number, wide: number, [x, y]: Vec, apart: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + (i % wide) * apart,
    y - Math.floor(i / wide) * apart,
  ]);
const beads = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, r] as const),
          fill,
          { key, ...BEHIND },
        ),
      ];
const hollow = (
  key: string,
  at: readonly Vec[],
  r: number,
  stroke: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        hoops(
          at.map(([x, y]) => [x, y, r * 0.84] as const),
          stroke,
          r * 0.32,
          { key },
        ),
      ];
/** How plain something is that is there at one step alone. */
const only = (step: number, n: number): number =>
  Math.min(comes(step, n), leaves(step, n + 1));

// ----- Animals and branches ---------------------------------------------------------------------

/** A drawing without the soil it stands in. */
const aboveGround = (els: readonly Element[]): Element[] =>
  els.flatMap((e): Element[] =>
    SOIL.has(e.key ?? "")
      ? []
      : [e.kind === "group" ? { ...e, children: aboveGround(e.children) } : e],
  );
const SOIL = new Set(["soil", "mycelium"]);
/** A living thing, its middle at a place, as large as fits. */
const beast = (
  key: string,
  who: KinKey,
  [x, y]: Vec,
  wide: number,
  tall: number,
): Element => {
  const kin: Kin = KIN[who];
  const [x0, y0, x1, y1] = kin.box;
  const s = Math.min(wide / (x1 - x0), tall / (y1 - y0));
  return group(
    { key, at: [x - (s * (x0 + x1)) / 2, y - (s * (y0 + y1)) / 2], scale: s },
    borrowed(`tree of life ${who}`, kin.from, kin.build, aboveGround),
  );
};
const nameOf = (who: string): string =>
  who in KIN ? KIN[who as KinKey].name : who;
const twigs = (
  key: string,
  all: readonly (readonly Vec[])[],
  stroke: string = HUE.line,
  width = 0.06,
): Element => lines(all, width, { key, stroke });
const ancestors = (key: string, at: readonly Vec[], r = 0.11): Element[] =>
  beads(key, at, r, HUE.ancestor);
/** A line crossed out. */
const cross = (key: string, [x, y]: Vec, r: number): Element =>
  lines(
    [
      [
        [x - r, y - r],
        [x + r, y + r],
      ],
      [
        [x - r, y + r],
        [x + r, y - r],
      ],
    ],
    0.09,
    { key, stroke: HUE.wrong },
  );
interface Drawn {
  readonly wide?: number;
  readonly tall?: number;
  /** How far past a tip its picture's middle is, and its name's start. */
  readonly out?: number;
  readonly named?: number;
  /** How plain each tip is, its picture and its name. */
  readonly plain?: (tip: string) => number;
}
/** A whole tree: its branches, its forks and what is at its tips. */
const tree = (
  key: string,
  t: Laid,
  {
    wide = 1.15,
    tall = 0.66,
    out = 0.95,
    named: start = 1.7,
    plain = () => 1,
  }: Drawn = {},
): Element =>
  group({ key }, [
    twigs(
      "branch",
      t.branches.map((b) => b.line),
    ),
    ...ancestors(
      "forks",
      t.forks.map((f) => f.at),
    ),
    ...t.tips.flatMap(({ tip, at: [x, y] }) =>
      tip in KIN
        ? lit(`${tip}Tip`, plain(tip), [
            beast(tip, tip as KinKey, [x + out, y], wide, tall),
            ...on(`${tip}Name`, [nameOf(tip)], [x + start, y - 0.07]),
          ])
        : [],
    ),
  ]);
const PAGE: Box = [-7.4, -3.2, 7.4, 2.95];
const key = (
  name: string,
  x: number,
  y: number,
  fill: string,
  says: string,
): Element[] => [
  ...beads(`${name}Key`, [[x, y + 0.07]], 0.11, fill),
  ...on(name, [says], [x + 0.25, y]),
];

// ----- Built fork by fork --------------------------------------------------------------------------

const NOW = 3.55;
/** Where a time is on the first two trees, in millions of years ago. */
export const agoAt = (ago: number): number => NOW - ago * 0.0208;
const ROWS = { top: 2.52, apart: 0.745 } as const;
const BUILD_SAID = [
  "You and a chimpanzee share an ancestor. The fork is that ancestor, 6.5 million years ago.",
  "Go further back, and that line meets the mouse's. Each fork is an ancestor two lines shared.",
  "Time runs from left to right. Everything alive ends at the same place: now.",
  "Older forks are further left. The one ringed now is an ancestor of all these with four limbs.",
  "The one ringed now was a fish, long before any salmon: the salmon's ancestor, and yours.",
  "Seven living things and six forks. The whole tree of life has millions of tips.",
] as const;
function built({ step: t }: TreeBuild): Element[] {
  const whole = laid(WHOLE, { x: agoAt, ...ROWS });
  /** A line that is there from the start, grown back as far as the latest fork. */
  const steps = ADDED.map(({ fork, tip }, i): Element[] => {
    const f = whole.forks.find((x) => x.fork === fork)!;
    const two = whole.branches.filter((b) => b.from === fork);
    const { from, to } = DATES[fork];
    const [x, y] = whole.tips.find((s) => s.tip === tip)!.at;
    return [
      ...lit(fork, comes(t, i), [
        block(
          "range",
          [agoAt(to), f.at[1] - 0.26, agoAt(from), f.at[1] + 0.26],
          HUE.range,
          BEHIND,
        ),
        twigs(
          "branch",
          two.map((b) => b.line),
        ),
        ...ancestors("forks", [f.at]),
        ...on(
          "ago",
          [`${DATES[fork].at}`],
          [Math.min(f.at[0] - 0.25, agoAt(to) - 0.06), f.at[1] + 0.2],
          "right",
        ),
        beast(tip, tip, [x + 0.95, y], 1.15, 0.66),
        ...on(`${tip}Name`, [nameOf(tip)], [x + 1.75, y - 0.07]),
        ...lit("newest", i === 0 ? leaves(t, 1) : only(t, i), [
          hoops([[...f.at, 0.2]], HUE.ancestor, 0.05, { key: "ring" }),
        ]),
      ]),
    ];
  }).flat();
  const [hx, hy] = whole.tips[0]!.at;
  const ticks = [500, 400, 300, 200, 100, 0];
  return [
    ...paper(PAGE),
    ...steps,
    group({ key: "you" }, [
      beast("person", "human", [hx + 0.95, hy], 1.15, 0.66),
      ...on("humanName", ["you"], [hx + 1.75, hy - 0.07]),
    ]),
    group({ key: "clock" }, [
      lines(
        [
          [
            [agoAt(500), -2.45],
            [agoAt(0), -2.45],
          ],
          ...ticks.map((a): Vec[] => [
            [agoAt(a), -2.45],
            [agoAt(a), -2.54],
          ]),
        ],
        0.025,
        { key: "axis", stroke: HUE.said },
      ),
      ...ticks.map((a) =>
        word(
          `tick${a}`,
          a === 0 ? "now" : `${a}`,
          [agoAt(a), -2.78],
          0.25,
          "center",
          INK,
        ),
      ),
      ...on("clockName", ["million years ago"], [4.15, -2.66]),
      ...lit("rangeKey", comes(t, 1), [
        block("rangeSwatch", [4.15, -3.05, 4.45, -2.87], HUE.range, BEHIND),
        ...on("rangeName", ["range of estimates"], [4.58, -3.02]),
      ]),
    ]),
    ...titled(t, BUILD_SAID, "How to read a tree of life"),
  ];
}

// ----- Turned around its forks --------------------------------------------------------------------

/** How far each fork is turned at a step: one more at each. */
export const turnedAt = (step: number): Record<string, number> => {
  const eased = (n: number): number => {
    const u = clamp(step - n + 1);
    return u * u * (3 - 2 * u);
  };
  return { young: eased(1), bony: eased(2), limbs: eased(3) };
};
export const turnedTree = (step: number): Laid =>
  laid(WHOLE, { x: agoAt, ...ROWS, turned: turnedAt(step) });
/** How plain a tip is as its branch turns: gone while the branch is nearly edge-on, where names would lie over one another. */
const swung = (tip: string, step: number): number =>
  Math.min(
    1,
    ...forksOf(WHOLE)
      .filter((f) => tipsOf(f).includes(tip))
      .map((f) =>
        clamp(
          (Math.abs(libm.cos(Math.PI * (turnedAt(step)[f.fork] ?? 0))) - 0.6) *
            3,
        ),
      ),
  );
/** Who is next to the salmon on the page. */
export const besideSalmon = (step: number): string[] => {
  const all = [...turnedTree(step).tips].sort((a, b) => b.at[1] - a.at[1]);
  const i = all.findIndex((s) => s.tip === "salmon");
  return [all[i - 1], all[i + 1]].flatMap((s) =>
    s === undefined ? [] : [nameOf(s.tip)],
  );
};
const TURN_SAID = [
  "Is the salmon closer to the shark, or to you? Look for the latest fork each pair shares.",
  "A branch can turn around its fork, like a hanging mobile. Nothing about the family changes.",
  "Turn another, and the salmon is far from the shark on the page. Its forks are the same.",
  "However it is turned, the salmon and you share the later fork. The salmon is closer to you.",
] as const;
function turn({ step: t }: TreeBuild): Element[] {
  const at = turnedTree(t);
  const [near, far] = [
    shared(WHOLE, "salmon", "human"),
    shared(WHOLE, "salmon", "shark"),
  ];
  const fork = (f: Fork): Vec => at.forks.find((x) => x.fork === f.fork)!.at;
  const still = 1 - clamp(Math.abs(t - Math.round(t)) * 5);
  const beside = besideSalmon(Math.round(t));
  const back = (f: Fork, dy: number): Vec[][] =>
    [...wayTo(at, f.fork, "salmon")].map((l) =>
      l.map(([x, y]): Vec => [x, y + dy]),
    );
  return [
    ...paper(PAGE),
    tree("whole tree", at, { named: 1.75, plain: (tip) => swung(tip, t) }),
    group({ key: "farther" }, [
      twigs(
        "way",
        [...back(far, -0.05), ...wayTo(at, far.fork, "shark")],
        HUE.farther,
        0.07,
      ),
      ...beads("meet", [fork(far)], 0.17, HUE.farther),
    ]),
    group({ key: "closer" }, [
      twigs(
        "way",
        [...back(near, 0.05), ...wayTo(at, near.fork, "human")],
        HUE.closer,
        0.07,
      ),
      ...beads("meet", [fork(near)], 0.17, HUE.closer),
    ]),
    ...key(
      "closerSaid",
      -7.1,
      -2.62,
      HUE.closer,
      `salmon and you: one line until ${near.at} million years ago`,
    ),
    ...key(
      "fartherSaid",
      -7.1,
      -3.0,
      HUE.farther,
      `salmon and shark: one line until ${far.at} million years ago`,
    ),
    ...lit(
      "neighbors",
      still,
      on(
        "neighborsSaid",
        ["next to the salmon on the page:", beside.join(" and ")],
        [1.6, -2.62],
      ),
    ),
    ...titled(t, TURN_SAID, "Who is closest? Read the forks"),
  ];
}

// ----- What students made of one ---------------------------------------------------------------

const ASKED_SAID = [
  "Letters stand for living things. Which one, or ones, is B's closest relative?",
  "A teacher in Norway asked 31 students of biology. Most said A, and none was right.",
  "C, D, E and F are all equally close to B. All of them share a later fork with it than A does.",
] as const;
function asked({ step: t }: TreeBuild): Element[] {
  const at = laid(LETTERED, {
    x: (ago) => -2.2 - ago * 0.92,
    top: 2.2,
    apart: 0.86,
  });
  const answer = comes(t, 2);
  const fork = at.forks.find((f) => f.fork === "withB")!.at;
  const all = rows(ASKED.students, 8, [1.0, 1.75], 0.62);
  return [
    ...paper(PAGE),
    group({ key: "question" }, [
      twigs(
        "branch",
        at.branches.map((b) => b.line),
      ),
      ...at.tips.map(({ tip, at: [x, y] }) =>
        word(`tip${tip}`, tip, [x + 0.35, y - 0.08], 0.42, "center", INK),
      ),
    ]),
    ...lit("answer", answer, [
      twigs(
        "way",
        ["B", "C", "D", "E", "F"].flatMap((s) => wayTo(at, "withB", s)),
        HUE.closer,
        0.09,
      ),
      ...beads("meet", [fork], 0.17, HUE.closer),
      ...on(
        "answerSaid",
        ["B shares this fork", "with C, D, E and F"],
        [fork[0] - 0.2, fork[1] - 2.55],
      ),
      lines(
        [
          [
            [fork[0], fork[1] - 0.25],
            [fork[0], fork[1] - 2.3],
          ],
        ],
        0.03,
        { key: "lead", stroke: HUE.closer },
      ),
    ]),
    ...lit("students", comes(t, 1), [
      ...beads("saidA", all.slice(0, ASKED.namedA), 0.23, HUE.wrong),
      ...beads(
        "saidOther",
        all.slice(ASKED.namedA, ASKED.answered),
        0.23,
        HUE.pale,
      ),
      ...hollow("silent", all.slice(ASKED.answered), 0.23, HUE.pale),
      ...on(
        "saidASaid",
        ["25 named A, which is next to B on the page."],
        [0.8, -1.05],
      ),
      ...on(
        "saidOtherSaid",
        ["4 gave another wrong answer, and 2 gave none."],
        [0.8, -1.5],
      ),
      ...on(
        "saidRightSaid",
        [
          "Nobody was right. Reading a tree is a skill,",
          "and at the end of the course the university",
          "students had it.",
        ],
        [0.8, -1.95],
      ),
    ]),
    ...titled(t, ASKED_SAID, "A question none of 31 students got right"),
  ];
}

// ----- Mistakes beside the right reading ----------------------------------------------------------

const LEFT: Box = [-7.4, -3.2, -0.12, 2.95];
const RIGHT: Box = [0.12, -3.2, 7.4, 2.95];
const pair = (
  wrong: readonly Element[],
  right: readonly Element[],
  said: readonly [readonly string[], readonly string[]],
): Element[] => [
  group({ key: "mistake" }, [
    ...wrong,
    ...on("mistakeSaid", said[0], [-7.1, -2.3]),
  ]),
  group({ key: "reading" }, [
    ...right,
    ...on("readingSaid", said[1], [0.42, -2.3]),
  ]),
];
/** A small tree on the right-hand card, its times only an order. */
const onRight = (t: Tree, apart: number, deep: number): Laid =>
  laid(t, { x: (ago) => 4.3 - (ago / deep) * 3.6, top: 1.75, apart });
const FOUR: Tree = {
  fork: "bony",
  at: 3,
  of: [
    {
      fork: "limbs",
      at: 2,
      of: [
        { fork: "mammals", at: 1, of: [{ tip: "human" }, { tip: "mouse" }] },
        { tip: "frog" },
      ],
    },
    { tip: "salmon" },
  ],
};
export const MISTAKES = [
  "ranked",
  "livingTips",
  "fromApes",
  "moreForks",
] as const;
const MISTAKES_SAID = [
  "A tree isn't a ladder. Nothing alive now is higher or lower than anything else.",
  "The tips aren't ancestors. The ancestors are at the forks, and lived long ago.",
  "People didn't come from chimpanzees. The two are cousins.",
  "More forks don't mean more evolved. Every line here has had the same time.",
] as const;
function mistake(which: (typeof MISTAKES)[number]): Element[] {
  switch (which) {
    case "ranked": {
      const rungs: readonly KinKey[] = ["salmon", "frog", "mouse", "human"];
      return pair(
        [
          facets(
            rungs.map((_, i) =>
              box(-6.9 + i * 1.6, -1.9, -5.35 + i * 1.6, -1.55 + i * 0.75),
            ),
            HUE.pale,
            { key: "rungs" },
          ),
          ...rungs.map((who, i) =>
            beast(who, who, [-6.12 + i * 1.6, -1.05 + i * 0.75], 1.25, 0.85),
          ),
          cross("no", [-5.9, 1.5], 0.42),
        ],
        [tree("four", onRight(FOUR, 1.15, 3), {})],
        [
          ["From “lower” to “higher”, with us on top."],
          [
            "All four are alive now. Each has a line just",
            "as long behind it.",
          ],
        ],
      );
    }
    case "livingTips":
      return pair(
        [
          beast("salmon", "salmon", [-6.35, 0.1], 1.4, 0.8),
          arrow(
            "first",
            [
              [-5.45, 0.1],
              [-4.7, 0.1],
            ],
            HUE.wrong,
            0.07,
          ),
          beast("frog", "frog", [-3.85, 0.1], 1.3, 0.9),
          arrow(
            "second",
            [
              [-3.05, 0.1],
              [-2.35, 0.1],
            ],
            HUE.wrong,
            0.07,
          ),
          beast("mouse", "mouse", [-1.35, 0.1], 1.6, 0.8),
          cross("no", [-3.85, 1.45], 0.42),
        ],
        [
          tree(
            "three",
            onRight(
              {
                fork: "bony",
                at: 3,
                of: [
                  {
                    fork: "limbs",
                    at: 1.7,
                    of: [{ tip: "mouse" }, { tip: "frog" }],
                  },
                  { tip: "salmon" },
                ],
              },
              1.6,
              3,
            ),
          ),
        ],
        [
          [
            "A living salmon as the ancestor of a living",
            "frog, and a frog as the mouse's.",
          ],
          [
            "The frog is the mouse's cousin. Their ancestor,",
            "at the fork, was neither.",
          ],
        ],
      );
    case "fromApes":
      return pair(
        [
          beast("chimpanzee", "chimpanzee", [-5.6, 0.0], 1.9, 2.1),
          arrow(
            "into",
            [
              [-4.3, 0.0],
              [-3.2, 0.0],
            ],
            HUE.wrong,
            0.08,
          ),
          beast("human", "human", [-2.0, 0.0], 1.6, 2.4),
          cross("no", [-3.75, 1.35], 0.42),
        ],
        [
          tree(
            "two",
            laid(
              {
                fork: "apes",
                at: 1,
                of: [{ tip: "human" }, { tip: "chimpanzee" }],
              },
              { x: (ago) => 3.75 - ago * 1.6, top: 1.2, apart: 2.2 },
            ),
            { wide: 1.6, tall: 1.75, out: 1.0, named: 1.75 },
          ),
          twigs("stem", [
            [
              [1.0, 0.1],
              [2.15, 0.1],
            ],
          ]),
          ...on("wasNeither", ["an ape that", "was neither"], [0.5, -0.28]),
        ],
        [
          ["A living chimpanzee as our ancestor."],
          [
            "Both lines have changed since the fork,",
            "about 6.5 million years ago.",
          ],
        ],
      );
    default: {
      const comb = (who: readonly string[]): Tree =>
        who
          .slice(1)
          .reduce<Tree>(
            (t, tip, i) => ({ fork: `f${i}`, at: i + 1, of: [t, { tip }] }),
            { tip: who[0]! },
          );
      const t = comb(["human", "chimpanzee", "mouse", "chicken", "salmon"]);
      const l = laid(t, {
        x: (ago) => -3.55 - ago * 0.82,
        top: 1.6,
        apart: 0.82,
      });
      const r = laid(t, {
        x: (ago) => 3.95 - ago * 0.82,
        top: 1.6,
        apart: 0.82,
      });
      const way = (a: Laid, tip: string): Vec[][] => wayTo(a, "f3", tip);
      return pair(
        [
          tree("left tree", l, { named: 1.65 }),
          twigs("most", way(l, "human"), HUE.wrong, 0.09),
          cross("no", [-6.3, 1.75], 0.38),
        ],
        [
          tree("right tree", r, { named: 1.65 }),
          twigs("oneWay", way(r, "human"), HUE.closer, 0.09),
          twigs("otherWay", way(r, "salmon"), HUE.closer, 0.09),
        ],
        [
          [
            "Our line has four forks and the salmon's one,",
            "so we must be more evolved.",
          ],
          [
            "Both have been changing for the same time.",
            "With more fish drawn, the salmon's line",
            "would have more forks.",
          ],
        ],
      );
    }
  }
}
function mistakes({ step: t }: TreeBuild): Element[] {
  return [
    group({ key: "leftCard" }, paper(LEFT)),
    group({ key: "rightCard" }, paper(RIGHT)),
    ...on("mistakeName", ["The mistake"], [-7.1, 2.5], "left", 0.3),
    ...on("readingName", ["How it is"], [0.42, 2.5], "left", 0.3),
    ...MISTAKES.flatMap((which, i) => lit(which, only(t, i), mistake(which))),
    ...titled(t, MISTAKES_SAID, "Reading a tree: mistakes people make"),
  ];
}

// ----- Worked out from traits ------------------------------------------------------------------------

export const TRAIT_TREE: Tree = {
  fork: "bony",
  at: 3,
  of: [
    {
      fork: "limbs",
      at: 2,
      of: [
        { fork: "young", at: 1, of: [{ tip: "mouse" }, { tip: "chicken" }] },
        { tip: "frog" },
      ],
    },
    { tip: "salmon" },
  ],
};
/** Traits, who has each, and the branch each came on: the one that leads to these. */
export const TRAITS = [
  {
    key: "backbone",
    short: "spine",
    says: ["a", "backbone"],
    has: ["mouse", "chicken", "frog", "salmon"],
    to: "bony",
  },
  {
    key: "fourLimbs",
    short: "limbs",
    says: ["four", "limbs"],
    has: ["mouse", "chicken", "frog"],
    to: "limbs",
  },
  {
    key: "sac",
    short: "sac",
    says: ["a sac of", "fluid around", "the young"],
    has: ["mouse", "chicken"],
    to: "young",
  },
  {
    key: "hair",
    short: "hair",
    says: ["hair", "and milk"],
    has: ["mouse"],
    to: "mouse",
  },
] as const;
const TRAITS_SAID = [
  "To work out a tree, compare. Which traits does each one have?",
  "Traits they share fit inside one another, like boxes. Each came once, on one branch.",
  "But a likeness can mislead. It counts only if it came from a shared ancestor.",
] as const;
const traitRow = (i: number): number => 2.05 - i * 0.92;
function traits({ step: t }: TreeBuild): Element[] {
  const at = laid(TRAIT_TREE, {
    x: (ago) => -2.7 - ago * 1.2,
    top: 2.05,
    apart: 0.92,
  });
  const col = (i: number): number => 1.3 + i * 1.62;
  const mark = (to: string): Vec => {
    const b = at.branches.find((x) => x.to === to);
    const q = b === undefined ? at.forks[0]!.at : b.line[2]!;
    return b === undefined
      ? [q[0] - 0.42, q[1]]
      : [(b.line[1]![0] + q[0]) / 2, q[1]];
  };
  return [
    ...paper(PAGE),
    group({ key: "table" }, [
      ...at.tips.flatMap(({ tip, at: [, y] }) => [
        beast(tip, tip as KinKey, [-1.75, y], 1.2, 0.72),
        ...on(`${tip}Name`, [nameOf(tip)], [-0.95, y - 0.07]),
      ]),
      ...TRAITS.flatMap(({ key: k, says, has }, i) => [
        ...small(`${k}Says`, says, [col(i), -1.35], "center", 0.25, INK),
        ...beads(
          `${k}Has`,
          at.tips
            .filter((s) => (has as readonly string[]).includes(s.tip))
            .map((s): Vec => [col(i), s.at[1]]),
          0.17,
          HUE.change,
        ),
        ...hollow(
          `${k}Lacks`,
          at.tips
            .filter((s) => !(has as readonly string[]).includes(s.tip))
            .map((s): Vec => [col(i), s.at[1]]),
          0.17,
          HUE.pale,
        ),
      ]),
    ]),
    ...lit("fits", comes(t, 1), [
      twigs("branch", [
        ...at.branches.map((b) => b.line),
        [[at.forks[0]!.at[0] - 0.8, at.forks[0]!.at[1]], at.forks[0]!.at],
      ]),
      ...ancestors(
        "forks",
        at.forks.map((f) => f.at),
      ),
      ...TRAITS.flatMap(({ key: k, short, to }) => {
        const [x, y] = mark(to);
        return [
          lines(
            [
              [
                [x, y - 0.17],
                [x, y + 0.17],
              ],
            ],
            0.11,
            { key: `${k}Mark`, stroke: HUE.change },
          ),
          word(`${k}Short`, short, [x, y + 0.3], 0.25, "center", INK),
        ];
      }),
    ]),
    ...lit("misled", comes(t, 2), [
      beast("sharkShape", "shark", [-6.1, -2.6], 1.9, 0.9),
      beast("whaleShape", "whale", [-3.5, -2.6], 2.4, 0.95),
      ...on(
        "misledSaid",
        [
          "A shark and a whale are alike in shape. But a whale breathes air, feeds",
          "its young milk, and has its kin on land. The shape came twice.",
        ],
        [-2.0, -2.55],
      ),
    ]),
    ...titled(t, TRAITS_SAID, "How a tree is worked out: traits"),
  ];
}

// ----- Worked out from letters -------------------------------------------------------------------------

const WHO: readonly Lettered[] = ["human", "chimpanzee", "gorilla", "mouse"];
const CELL = 0.325;
const letterAt = (row: number, i: number): Vec => [
  -4.3 + i * CELL,
  2.3 - row * 0.62,
];
const LETTERS_SAID = [
  "DNA is read letter by letter. Here are the same 27 letters of one gene, from four of us.",
  "Mark each letter that isn't the same as yours, and count.",
  "The fewer the differences, the later the shared ancestor. Join the closest first.",
  "So short a stretch often misleads. Real trees use thousands or millions of letters.",
] as const;
export const LETTER_TREE: Tree = {
  fork: "six",
  at: 6,
  of: [
    {
      fork: "three",
      at: 3,
      of: [
        { fork: "two", at: 2, of: [{ tip: "human" }, { tip: "chimpanzee" }] },
        { tip: "gorilla" },
      ],
    },
    { tip: "mouse" },
  ],
};
function letters({ step: t }: TreeBuild): Element[] {
  const at = laid(LETTER_TREE, {
    x: (n) => -2.9 - n * 0.6,
    top: -0.35,
    apart: 0.68,
  });
  const most = WHOLE_GENE.mouse;
  return [
    ...paper(PAGE),
    ...lit("differ", comes(t, 1), [
      ...WHO.slice(1).flatMap((who, r) => [
        facets(
          differing("human", who).map((i) => {
            const [x, y] = letterAt(r + 1, i);
            return box(x - 0.15, y - 0.17, x + 0.15, y + 0.3);
          }),
          HUE.changed,
          { key: `${who}Spots`, ...BEHIND },
        ),
        ...on(
          `${who}Count`,
          [`${differing("human", who).length} differ`],
          [4.75, letterAt(r + 1, 0)[1]],
        ),
      ]),
    ]),
    group({ key: "stretch" }, [
      ...WHO.flatMap((who, r) => [
        beast(who, who, [-6.85, letterAt(r, 0)[1] + 0.08], 0.8, 0.54),
        ...on(`${who}Name`, [nameOf(who)], [-6.3, letterAt(r, 0)[1]]),
        ...[...LETTERS[who].says].map((l, i) =>
          word(
            `${who}${i}`,
            l,
            letterAt(r, i),
            0.27,
            "center",
            r > 0 && t > 0.6 && l !== LETTERS.human.says[i] ? HUE.change : INK,
          ),
        ),
      ]),
    ]),
    ...lit("follows", comes(t, 2), [
      twigs(
        "branch",
        at.branches.map((b) => b.line),
      ),
      ...ancestors(
        "forks",
        at.forks.map((f) => f.at),
      ),
      ...at.forks.map((f) =>
        word(
          `${f.fork}Count`,
          `${f.ago}`,
          [f.at[0] - 0.2, f.at[1] + 0.12],
          0.25,
          "right",
          INK,
        ),
      ),
      ...at.tips.flatMap(({ tip, at: [x, y] }) => [
        beast(tip, tip as KinKey, [x + 0.6, y], 0.9, 0.58),
        ...on(`${tip}TipName`, [nameOf(tip)], [x + 1.15, y - 0.07]),
      ]),
      ...on(
        "followsSaid",
        ["The numbers are the letters that differ."],
        [-7.1, -2.95],
      ),
    ]),
    ...lit("wholeGene", comes(t, 3), [
      ...on(
        "wholeSaid",
        [
          "In the whole gene, 1,537 letters, this many",
          "differ from yours, by our own count:",
        ],
        [0.75, -0.3],
      ),
      ...(["chimpanzee", "gorilla", "mouse"] as const).flatMap((who, i) => {
        const y = -1.2 - i * 0.42;
        return [
          ...on(`${who}Whole`, [nameOf(who)], [0.75, y]),
          block(
            `${who}Bar`,
            [2.35, y - 0.05, 2.35 + (WHOLE_GENE[who] / most) * 3.9, y + 0.19],
            HUE.change,
          ),
          ...on(
            `${who}Number`,
            [`${WHOLE_GENE[who]}`],
            [2.35 + (WHOLE_GENE[who] / most) * 3.9 + 0.12, y],
          ),
        ];
      }),
      ...on(
        "agreeSaid",
        [
          "Of 504 stretches as short as this one, only",
          "105 give the same tree as the whole gene.",
        ],
        [0.75, -2.55],
      ),
    ]),
    ...titled(t, LETTERS_SAID, "How a tree is worked out: DNA"),
  ];
}

// ----- What a group is -----------------------------------------------------------------------------------

export const REPTILES: Tree = {
  fork: "young",
  at: 4,
  of: [
    { tip: "mouse" },
    {
      fork: "scaly",
      at: 3,
      of: [
        { tip: "lizard" },
        {
          fork: "ruling",
          at: 2.1,
          of: [
            { tip: "crocodile" },
            {
              fork: "dinosaurs",
              at: 1.2,
              of: [{ tip: "tyrannosaur", ended: 0.45 }, { tip: "chicken" }],
            },
          ],
        },
      ],
    },
  ],
};
export const FISH: Tree = {
  fork: "jaws",
  at: 4,
  of: [
    { tip: "shark" },
    {
      fork: "bony",
      at: 2.9,
      of: [
        { tip: "salmon" },
        {
          fork: "limbs",
          at: 1.9,
          of: [
            { tip: "frog" },
            {
              fork: "mammals",
              at: 0.9,
              of: [{ tip: "mouse" }, { tip: "human" }],
            },
          ],
        },
      ],
    },
  ],
};
const GROUPS_SAID = [
  "A true group is an ancestor and everything that came from it. Is this one?",
  "The chicken came from that ancestor too. So birds are reptiles, and birds are dinosaurs.",
  "And “fish”? A salmon is closer to you than to a shark. Either there is no such group, or you are a fish.",
] as const;
const area = (k: string, [x0, y0, x1, y1]: Box, fill: string): Element =>
  path(P.rect(x0, y0, x1 - x0, y1 - y0, 0.28), {
    key: k,
    fill,
    stroke: null,
    ...BEHIND,
  });
const fence = (k: string, line: readonly Vec[]): Element =>
  path(P.polyline(line, true), {
    key: k,
    fill: null,
    stroke: HUE.wrong,
    width: 0.06,
    dash: [0.18, 0.13],
    join: "round",
  });
function groups({ step: t }: TreeBuild): Element[] {
  const x = (ago: number): number => 1.6 - ago * 1.95;
  const first = laid(REPTILES, { x, top: 2.25, apart: 1.02 });
  const second = laid(FISH, { x, top: 2.25, apart: 1.02 });
  const tipY = (l: Laid, s: string): number =>
    l.tips.find((a) => a.tip === s)!.at[1];
  const scaly = first.forks.find((f) => f.fork === "scaly")!.at;
  const dino = first.forks.find((f) => f.fork === "dinosaurs")!.at;
  const end = 5.15;
  const half = 0.49;
  return [
    ...paper(PAGE),
    ...lit("reptiles", t < 1.5 ? leaves(t, 2) : 0, [
      ...lit("birdsToo", comes(t, 1), [
        area(
          "group",
          [
            scaly[0] - 0.35,
            tipY(first, "chicken") - half,
            end + 0.35,
            tipY(first, "lizard") + half,
          ],
          HUE.group,
        ),
        area(
          "dinosaurs",
          [
            dino[0] - 0.3,
            tipY(first, "chicken") - half + 0.08,
            end + 0.25,
            tipY(first, "tyrannosaur") + half - 0.03,
          ],
          HUE.inner,
        ),
        ...on("groupSaid", ["reptiles,", "with birds"], [end + 0.55, 0.65]),
        ...on(
          "dinosaursSaid",
          ["dinosaurs,", "with birds"],
          [end + 0.55, tipY(first, "chicken") + 0.62],
        ),
      ]),
      tree("branches", first, { named: 2.0, out: 1.15, wide: 1.45, tall: 0.8 }),
      ...on(
        "gone",
        ["(died out)"],
        [x(0.45) + 2.85, tipY(first, "tyrannosaur") - 0.07],
      ),
      ...lit("people", leaves(t, 1), [
        fence("fence", [
          [scaly[0] - 0.35, tipY(first, "lizard") + half],
          [end + 0.3, tipY(first, "lizard") + half],
          [end + 0.3, tipY(first, "tyrannosaur") - 0.4],
          [scaly[0] - 0.35, tipY(first, "tyrannosaur") - 0.4],
        ]),
        ...on(
          "peopleSaid",
          ["“reptiles”, as", "people often", "mean it"],
          [end + 0.5, 0.75],
        ),
      ]),
    ]),
    ...lit("fish", comes(t, 2), [
      tree("branches", second, {
        named: 2.0,
        out: 1.15,
        wide: 1.45,
        tall: 0.8,
      }),
      fence("fence", [
        [x(4) - 0.35, tipY(second, "shark") + half],
        [end + 0.3, tipY(second, "shark") + half],
        [end + 0.3, tipY(second, "salmon") - half],
        [x(4) - 0.35, tipY(second, "salmon") - half],
      ]),
      ...on("fishSaid", ["“fish”"], [end + 0.5, 1.7]),
      ...on(
        "fishNot",
        [
          "the frog, the",
          "mouse and",
          "you are from",
          "that ancestor",
          "as well",
        ],
        [end + 0.5, 0.0],
      ),
    ]),
    ...titled(t, GROUPS_SAID, "What a group is"),
  ];
}

// ----- What DNA changed -----------------------------------------------------------------------------------

const WHALES: Tree = {
  fork: "even",
  at: 3,
  of: [
    {
      fork: "chews",
      at: 2,
      of: [
        { fork: "swims", at: 1, of: [{ tip: "whale" }, { tip: "hippo" }] },
        { tip: "cow" },
      ],
    },
    { tip: "pig" },
  ],
};
const KINGDOMS: Tree = {
  fork: "all",
  at: 2,
  of: [
    { fork: "both", at: 1, of: [{ tip: "human" }, { tip: "mushroom" }] },
    { tip: "oak" },
  ],
};
const SURPRISES_SAID = [
  "The hippopotamus's closest living relatives are the whales. DNA gave it away.",
  "A mushroom is closer to you than to a plant.",
  "Trees are revised as evidence comes in, and some of it is still debated.",
] as const;
/** A sponge, a few tubes. */
const spongeAt = (k: string, [x, y]: Vec, s: number): Element =>
  group({ key: k }, [
    facets(
      [
        [
          [-0.42, 0.25],
          [-0.36, -0.4],
          [-0.12, -0.4],
          [-0.14, 0.2],
        ],
        [
          [-0.12, 0.5],
          [-0.14, -0.4],
          [0.14, -0.4],
          [0.16, 0.5],
        ],
        [
          [0.18, 0.12],
          [0.12, -0.4],
          [0.38, -0.4],
          [0.44, 0.16],
        ],
      ].map((l) => l.map(([a, b]): Vec => [x + a! * s, y + b! * s])),
      "#e2bb2e",
      { key: "tubes" },
    ),
    dots(
      (
        [
          [-0.28, 0.225],
          [0.02, 0.5],
          [0.31, 0.14],
        ] as const
      ).map(([a, b]) => [x + a * s, y + b * s, 0.1 * s] as const),
      "#a87a16",
      { key: "openings", ...BEHIND },
    ),
  ]);
/** A comb jelly: a clear oval, its rows of combs, and two trailing arms. */
const jellyAt = (k: string, [x, y]: Vec, s: number): Element =>
  group({ key: k }, [
    lines(
      [-1, 1].map((d) =>
        Array.from({ length: 7 }, (_, i): Vec => [
          x + d * (0.2 + i * 0.035) * s + 0.04 * s * libm.sin(i * 1.3),
          y - (0.1 + i * 0.09) * s,
        ]),
      ),
      0.03,
      { key: "arms", stroke: "#7d9fb8" },
    ),
    soft(
      [
        Array.from({ length: 18 }, (_, i): Vec => {
          const a = (i / 18) * TAU;
          return [
            x + 0.36 * s * libm.cos(a),
            y + 0.1 * s + 0.44 * s * libm.sin(a),
          ];
        }),
      ],
      "#b9d6e8",
      { key: "bell" },
    ),
    lines(
      [-0.2, -0.07, 0.07, 0.2].map((d) =>
        Array.from({ length: 9 }, (_, i): Vec => {
          const u = -0.8 + i * 0.2;
          return [x + d * s * (1.25 - 0.55 * u * u), y + 0.1 * s + u * 0.4 * s];
        }),
      ),
      0.045,
      { key: "combs", stroke: "#4f7f9e" },
    ),
  ]);
function surprises({ step: t }: TreeBuild): Element[] {
  const w = laid(WHALES, {
    x: (ago) => 2.0 - ago * 1.4,
    top: 2.1,
    apart: 1.22,
  });
  const k = laid(KINGDOMS, {
    x: (ago) => 0.6 - ago * 2.3,
    top: 1.85,
    apart: 1.55,
  });
  const markOn = (l: Laid, to: string): Vec => {
    const b = l.branches.find((q) => q.to === to)!.line;
    return [(b[1]![0] + b[2]![0]) / 2, b[2]![1]];
  };
  const stray = (key2: string, [x, y]: Vec): Element =>
    lines(
      [
        [
          [x, y - 0.18],
          [x, y + 0.18],
        ],
      ],
      0.12,
      { key: key2, stroke: HUE.change },
    );
  const debated = (
    side: string,
    x0: number,
    order: readonly ["sponge" | "jelly", "sponge" | "jelly"],
    said: readonly string[],
  ): Element[] => {
    const l = laid(
      {
        fork: "all",
        at: 2,
        of: [
          { fork: "rest", at: 1, of: [{ tip: "other" }, { tip: order[1] }] },
          { tip: order[0] },
        ],
      },
      { x: (ago) => x0 + 3.6 - ago * 1.4, top: 1.6, apart: 1.3 },
    );
    const at = (s: string): Vec => l.tips.find((q) => q.tip === s)!.at;
    const put = (s: "sponge" | "jelly"): Element[] => {
      const [x, y] = at(s);
      return [
        (s === "sponge" ? spongeAt : jellyAt)(s, [x + 0.75, y], 0.95),
        ...on(
          `${s}Name`,
          [s === "sponge" ? "sponges" : "comb jellies"],
          [x + 1.4, y - 0.07],
        ),
      ];
    };
    const [ox, oy] = at("other");
    return [
      group({ key: side }, [
        twigs(
          "branch",
          l.branches.map((b) => b.line),
        ),
        ...ancestors(
          "forks",
          l.forks.map((f) => f.at),
        ),
        beast("others", "frog", [ox + 0.75, oy], 1.0, 0.75),
        ...on("othersName", ["all other", "animals"], [ox + 1.4, oy + 0.1]),
        ...put("sponge"),
        ...put("jelly"),
        ...on(`${side}Said`, said, [x0 + 0.1, -2.05]),
      ]),
    ];
  };
  return [
    ...lit("card", leaves(t, 2), paper(PAGE)),
    ...lit("seaKin", only(t, 0), [
      tree("branches", w, { wide: 1.75, tall: 0.95, out: 1.2, named: 2.2 }),
      stray("oneStray", markOn(w, "swims")),
      stray("twoStray", markOn(w, "chews")),
      ...on(
        "strayMark",
        [
          "The blue marks are stray pieces",
          "of DNA, copied into one spot in",
          "an ancestor and passed on.",
        ],
        [-7.1, 2.4],
      ),
      ...on(
        "strayWhy",
        [
          "Whales and hippos have some",
          "in the same spots that cows and",
          "pigs lack.",
        ],
        [-7.1, 1.15],
      ),
      ...on(
        "whalesWhen",
        [
          "The lines of whales and hippos",
          "parted about 53 million years ago.",
        ],
        [-7.1, -2.3],
      ),
    ]),
    ...lit("mushrooms", only(t, 1), [
      tree("branches", k, { wide: 1.6, tall: 1.35, out: 1.25, named: 2.35 }),
      stray("extra", markOn(k, "both")),
      ...on(
        "extraSaid",
        [
          "The blue mark is an extra piece in one",
          "protein. Animals and fungi have it, and",
          "plants don't.",
        ],
        [-7.1, 2.4],
      ),
      ...on(
        "mushroomsWhen",
        ["The lines of animals and fungi parted over a billion years ago."],
        [-7.1, -2.85],
      ),
    ]),
    ...lit("debate", only(t, 2), [
      group({ key: "leftCard" }, paper(LEFT)),
      group({ key: "rightCard" }, paper(RIGHT)),
      ...on(
        "debateLeft",
        ["Comb jellies branched off first"],
        [-7.1, 2.5],
        "left",
        0.3,
      ),
      ...on(
        "debateRight",
        ["Sponges branched off first"],
        [0.42, 2.5],
        "left",
        0.3,
      ),
      ...debated(
        "jelliesFirst",
        -7.2,
        ["jelly", "sponge"],
        ["For it: which genes sit together", "on the chromosomes (2023)."],
      ),
      ...debated(
        "spongesFirst",
        0.32,
        ["sponge", "jelly"],
        [
          "For it: many genes compared, allowing",
          "for how each part changes (2021).",
        ],
      ),
    ]),
    ...titled(t, SURPRISES_SAID, "Surprises, and one that isn't settled"),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<TreeView, (b: TreeBuild) => readonly Element[]>> = {
  build: built,
  turn,
  asked,
  mistakes,
  traits,
  letters,
  groups,
  surprises,
};
const SOLID = ["paper", "leftCard", "rightCard", "card", "debate"];
const INKED = ["paper"];
export const drawTreeOfLife = (b: TreeBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID, INKED),
  ),
];
export const TREE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function treeAnchors(b: TreeBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  const at = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 && t < n + 0.15 ? all : {};
  switch (b.shows) {
    case "build": {
      const whole = laid(WHOLE, { x: agoAt, ...ROWS });
      return {
        you: [NOW + 0.95, ROWS.top],
        clock: [agoAt(250), -2.45],
        ...Object.assign(
          {},
          ...ADDED.map(({ fork }, i) =>
            from(i, {
              [fork]: whole.forks.find((f) => f.fork === fork)!.at,
            }),
          ),
        ),
      } as Record<string, Vec>;
    }
    case "turn": {
      const l = turnedTree(t);
      const f = (k: string): Vec => l.forks.find((x) => x.fork === k)!.at;
      return { closer: f("bony"), farther: f("jaws") };
    }
    case "asked":
      return {
        question: [-1.85, 2.2],
        ...from(1, { students: [1.0, 1.75] }),
        ...from(2, { answer: [-5.88, 0.7] }),
      };
    case "mistakes":
      return Object.assign(
        {},
        ...MISTAKES.map((m, i) => at(i, { [m]: [0.5, -2.25] as Vec })),
      ) as Record<string, Vec>;
    case "traits":
      return {
        table: [1.3, traitRow(0)],
        ...from(1, { fits: [-6.3, 0.9] }),
        ...from(2, { misled: [-3.5, -2.5] }),
      };
    case "letters":
      return {
        stretch: letterAt(0, 0),
        ...from(1, { differ: letterAt(3, 8) }),
        ...from(2, { follows: [-6.5, -1.2] }),
        ...from(3, { wholeGene: [2.6, -1.13] }),
      };
    case "groups":
      return {
        ...(t < 0.19 ? { people: [5.45, 1.2] as Vec } : {}),
        ...(t > 0.3 && t < 1.15 ? { birdsToo: [5.4, 0.2] as Vec } : {}),
        ...from(2, { fish: [5.45, 2.0] }),
      };
    default:
      return {
        ...at(0, { seaKin: [-7.0, 2.45] }),
        ...at(1, { mushrooms: [-7.0, 2.45] }),
        ...at(2, { debate: [-3.75, 2.95] }),
      };
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  you: `${WITH("build")}, the default`,
  clock: `${WITH("build")}, the default`,
  apes: `${WITH("build")}, the default`,
  mammals: `${WITH("build")} from step 1`,
  young: `${WITH("build")} from step 2`,
  limbs: `${WITH("build")} from step 3`,
  bony: `${WITH("build")} from step 4`,
  jaws: `${WITH("build")} at step 5`,
  closer: WITH("turn"),
  farther: WITH("turn"),
  question: WITH("asked"),
  students: `${WITH("asked")} from step 1`,
  answer: `${WITH("asked")} at step 2`,
  ranked: `${WITH("mistakes")} at step 0`,
  livingTips: `${WITH("mistakes")} at step 1`,
  fromApes: `${WITH("mistakes")} at step 2`,
  moreForks: `${WITH("mistakes")} at step 3`,
  table: WITH("traits"),
  fits: `${WITH("traits")} from step 1`,
  misled: `${WITH("traits")} at step 2`,
  stretch: WITH("letters"),
  differ: `${WITH("letters")} from step 1`,
  follows: `${WITH("letters")} from step 2`,
  wholeGene: `${WITH("letters")} at step 3`,
  people: `${WITH("groups")} at step 0`,
  birdsToo: `${WITH("groups")} at step 1`,
  fish: `${WITH("groups")} at step 2`,
  seaKin: `${WITH("surprises")} at step 0`,
  mushrooms: `${WITH("surprises")} at step 1`,
  debate: `${WITH("surprises")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "build" a tree built fork by fork, over time; "turn" branches turned around their forks, which changes nothing; "asked" a question students got wrong; "mistakes" the usual mistakes beside the right reading; "traits" a tree worked out from traits; "letters" one worked out from DNA; "groups" what a true group is, reptiles and fish; "surprises" what DNA changed, and what is debated. */
  shows: z.enum(TREE_VIEWS).default("build"),
  /** "build": 0 to 5, one more fork at each. "turn": 0 as built, then one more fork turned at each, up to 3; between, a branch on its way around. "asked": 0 the question, 1 what they said, 2 the answer. "mistakes": 0 a ladder, 1 living tips as ancestors, 2 people from chimpanzees, 3 more forks as more evolved. "traits": 0 who has which, 1 the tree that fits, 2 a likeness that misleads. "letters": 0 the letters, 1 those that differ, 2 the tree that follows, 3 the whole gene. "groups": 0 reptiles as people mean it, 1 with the birds, 2 fish. "surprises": 0 whales, 1 mushrooms, 2 a debate. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): TreeBuild {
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
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const TreeOfLife = component({
  describe:
    "How to read a tree of life (a phylogenetic tree): forks as shared ancestors, who is closest, the usual mistakes, how one is worked out from traits and DNA, and what a true group is.",
  props,
  presets: "asset",
  render: (p: Props) => drawTreeOfLife(buildOf(p)),
  anchors: (p: Props) => treeAnchors(buildOf(p)),
  bounds: () => TREE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawTreeOfLife(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
