/**
 * How mRNA splicing works (notebooks/assets.md, "How mRNA splicing
 * works"). At the top the gene, in DNA; under it one copy of it in RNA,
 * exons and introns alike, which the spliceosome cuts down to the exons
 * alone. The lower half is for what the step is about: the lengths to one
 * scale, then the first intron up close, then the second way of splicing.
 *
 * "course" takes it in order: the copy whole, its exons and introns named
 * (0); up close, the spliceosome gathers around the first intron, U1 on
 * its start, U2 on its branch point (1); U1 gone, the intron's start is
 * cut free and joins the branch point's A, a loop with a tail (2); the
 * exons are joined and the loop let go (3); every intron cut out so, the
 * mRNA the exons alone, in order, under the copy it came from, whose
 * lines join each exon to the next one kept (4); and another copy of the
 * gene spliced another way under that, exon 3 left out with the introns
 * around it, giving another mRNA and another protein (5).
 *
 * What is drawn is counted. Each exon is drawn as long as it is, and an
 * mRNA is the exons kept, in order, joined end to end. A protein's bead is
 * ten amino acids and as wide as the 30 letters over it that it is read
 * from. The introns are drawn far shorter than they are, and broken to say
 * so, but for one strip at 0 that has every letter the same width. It has
 * the colors of Dna, Ribosome and their letters: the RNA's rose, the
 * gene's gold, the bases' own colors, and the ribosome's subunits' for the
 * spliceosome, another machine of RNA and protein.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, soft, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { box, INK, lines, word } from "./deep-time.ts";
import { BASE_COLORS, RNA_COLOR } from "./dna.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { oval } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 5;

export const HUE = {
  // As Dna and Ribosome have them.
  exon: RNA_COLOR,
  codingStrand: "#5b6fb5",
  templateStrand: "#2f8f93",
  gene: "#b9a36a",
  guanine: BASE_COLORS.guanine,
  uracil: BASE_COLORS.uracil,
  adenine: BASE_COLORS.adenine,
  letters: "#ffffff",
  spliceosome: "#c3b3da",
  protein: "#2f8f6b",
  // Every other exon a deeper rose, and each exon's ends a pale line, so
  // that exons laid end to end still read one by one.
  exonToo: mix(RNA_COLOR, "#000000", 0.3),
  end: mix(RNA_COLOR, "#ffffff", 0.75),
  // U1 and U2 a deeper blue than the rest of the spliceosome.
  snrnp: mix("#a3b6d6", "#3d5a8a", 0.3),
  // An intron a quiet gray, thinner than an exon, so the two differ by
  // more than color.
  intron: "#9a929d",
} as const;

// ----- The gene, and what is drawn of it --------------------------------------------------------

/** An example gene's exons and introns, in letters (nucleotides). */
export const EXONS = [120, 90, 60, 150] as const;
export const INTRONS = [1500, 900, 2100] as const;
const total = (all: readonly number[]): number =>
  all.reduce((s, n) => s + n, 0);
/** How long a letter of an exon is drawn: a hundred to 1.2. */
export const PER = 0.012;
/** How long an intron is drawn, whatever its length: far too short. */
export const INTRON_W = 2;
export const EXON_H = 0.3;
const INTRON_PEN = 0.06;
/** Where an intron's branch point is on the copy, before its end. */
const BRANCH_BEFORE = 0.55;

const WIDE = total(EXONS) * PER + INTRONS.length * INTRON_W;
export const X0 = 0.3 - WIDE / 2;
const Y_GENE = 2.6;
export const Y_COPY = 1.35;
/** The second copy, and how far under a copy its mRNA is. */
export const Y_COPY_TWO = -1.25;
const MRNA_UNDER = 0.82;
/** How far under an mRNA its lengths and its protein are. */
const LENGTH_UNDER = 0.41;
const PROTEIN_UNDER = 0.7;
/** The smallest words. */
const SMALL = 0.24;

/** Where each exon and intron starts and ends along a copy, whole. */
const wholeOf = (): {
  exons: [number, number][];
  introns: [number, number][];
} => {
  const exons: [number, number][] = [];
  const introns: [number, number][] = [];
  let x = X0;
  for (const [i, e] of EXONS.entries()) {
    exons.push([x, x + e * PER]);
    x += e * PER;
    if (i < INTRONS.length) {
      introns.push([x, x + INTRON_W]);
      x += INTRON_W;
    }
  }
  return { exons, introns };
};
export const WHOLE = wholeOf();

/** Which exons each way of splicing keeps, in order. */
export const KEPT: readonly [readonly number[], readonly number[]] = [
  [0, 1, 2, 3],
  [0, 1, 3],
];
const lettersOf = (kept: readonly number[]): number =>
  total(kept.map((i) => EXONS[i]!));

const shadeOf = (i: number): string => (i % 2 === 0 ? HUE.exon : HUE.exonToo);

// ----- When ---------------------------------------------------------------------------------------

const ONE = {
  // Up close: the first intron.
  close: (c: number) => ramp(c, 0.3, 0.5) * (1 - ramp(c, 3.05, 3.25)),
  u1: (c: number) => ramp(c, 0.45, 0.65),
  u2: (c: number) => ramp(c, 0.55, 0.75),
  rest: (c: number) => ramp(c, 0.7, 0.95),
  u1Off: (c: number) => ramp(c, 1.2, 1.45),
  loop: (c: number) => ramp(c, 1.4, 1.85),
  // The loop let go: down, clear of the exons, and away to the side.
  drop: (c: number) => ramp(c, 2.15, 2.35),
  away: (c: number) => ramp(c, 2.35, 2.65),
  join: (c: number) => ramp(c, 2.3, 2.7),
  u2Off: (c: number) => ramp(c, 2.15, 2.35),
  apart: (c: number) => ramp(c, 2.4, 2.75),
  // On the copy: the first intron as the close-up has it, then the rest.
  out: (c: number) => ramp(c, 2.2, 2.4),
  loopRest: (c: number) => ramp(c, 3.1, 3.4),
  fadeRest: (c: number) => ramp(c, 3.4, 3.55),
  closeRest: (c: number) => ramp(c, 3.45, 3.68),
  move: (c: number) => ramp(c, 3.68, 3.86),
  way: (c: number) => ramp(c, 3.8, 3.92),
  protein: (c: number) => ramp(c, 3.86, 3.98),
};
const TWO = {
  way: (c: number) => ramp(c, 4.05, 4.3),
  joins: (c: number) => ramp(c, 4.25, 4.45),
  move: (c: number) => ramp(c, 4.5, 4.8),
  protein: (c: number) => ramp(c, 4.8, 4.95),
};

// ----- One cut: a stretch looped out from its start to its branch point --------------------------

interface Cut {
  /** Where it starts and ends, and its row. */
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
  /** How far before its end its branch point is. */
  readonly branch: number;
  /** How far it is looped, and how far it has been let go. */
  readonly loop: number;
  readonly gone: Vec;
}
/** Which way the A is from the loop's middle: near its top. */
const TO_A: Vec = [0.28, 0.96];
/** As long around as the stretch it is made of. */
export const loopR = (cut: Cut): number =>
  (cut.x1 - cut.x0 - cut.branch) / (2 * Math.PI);
const loopMiddle = (cut: Cut): Vec => {
  const r = loopR(cut);
  return [
    cut.x1 - cut.branch - TO_A[0] * r + cut.gone[0],
    cut.y - TO_A[1] * r + cut.gone[1],
  ];
};
/**
 * Where a point a share of the way along a cut lies: on the line, or, as
 * it loops, on a circle from the branch point back to the branch point,
 * the cut's start joined to its A, with the tail from the A to its end.
 */
export const alongCut = (cut: Cut, s: number): Vec => {
  const len = cut.x1 - cut.x0;
  const bp = (len - cut.branch) / len;
  const flat: Vec = [cut.x0 + s * len + cut.gone[0], cut.y + cut.gone[1]];
  if (s >= bp || cut.loop <= 0) {
    return flat;
  }
  const r = loopR(cut);
  const [cx, cy] = loopMiddle(cut);
  const at = libm.atan2(TO_A[1], TO_A[0]) + (2 * Math.PI * s) / bp;
  return [
    lerp(flat[0], cx + r * libm.cos(at), cut.loop),
    lerp(flat[1], cy + r * libm.sin(at), cut.loop),
  ];
};
const sampled = (cut: Cut): Vec[] => {
  const len = cut.x1 - cut.x0;
  const bp = (len - cut.branch) / len;
  const n = 48;
  return [
    ...Array.from({ length: n + 1 }, (_, k) => alongCut(cut, (bp * k) / n)),
    alongCut(cut, 1),
  ];
};

// ----- Pieces -------------------------------------------------------------------------------------

/** A break in a line drawn shorter than what it stands for. */
const broken = ([x, y]: Vec, key = "broken", h = 0.1): Element =>
  lines(
    [
      [
        [x - 0.9 * h, y - h],
        [x - 0.3 * h, y + h],
      ],
      [
        [x + 0.3 * h, y - h],
        [x + 0.9 * h, y + h],
      ],
    ],
    0.022,
    { key },
  );

/** One exon as a bar, a pale line at each of its ends that is drawn. */
const exonBar = (
  i: number,
  [x0, x1]: readonly [number, number],
  y: number,
  o: {
    readonly key?: string;
    readonly h?: number;
    readonly size?: number;
    readonly ends?: readonly ("start" | "end")[];
    /** Left out of the mRNA: faint, its number still read. */
    readonly left?: boolean;
    /** How far its number has come, 1 when it is there. */
    readonly numbered?: number;
  } = {},
): Element => {
  const { h = EXON_H, size = SMALL, ends = ["start", "end"] } = o;
  const body = [
    facets([box(x0, y - h / 2, x1, y + h / 2)], shadeOf(i), { key: "body" }),
    lines(
      ends
        .map((e) => (e === "start" ? x0 + 0.011 : x1 - 0.011))
        .map((x) => [
          [x, y - h / 2],
          [x, y + h / 2],
        ]),
      0.022,
      { key: "ends", stroke: HUE.end, cap: "butt" },
    ),
  ];
  const at: Vec = [(x0 + x1) / 2, y - 0.36 * size];
  return group({ key: o.key ?? `exon${i + 1}` }, [
    ...(o.left === true ? [group({ key: "left", opacity: 0.3 }, body)] : body),
    ...(o.left === true
      ? [word("number", String(i + 1), at, size)]
      : shown("numbered", o.numbered ?? 1, () => [
          word("number", String(i + 1), at, size, "center", HUE.letters),
        ])),
  ]);
};

const faded = (key: string, fade: number, els: Element[]): Element[] =>
  fade >= 0.98
    ? []
    : [group({ key, ...(fade > 0 ? { opacity: 1 - fade } : {}) }, els)];

// ----- The first copy -----------------------------------------------------------------------------

/** Where each exon of the first copy starts, and its row. */
export const firstCopy = (
  c: number,
): { at: number[]; y: number; cuts: (Cut & { fade: number })[] } => {
  const out = ONE.join(c);
  const rest = ONE.closeRest(c);
  const shift = [0, out, out + rest, out + 2 * rest];
  const at = WHOLE.exons.map(([x], i) => x - INTRON_W * shift[i]!);
  const cut = (i: number, loop: number, fade: number) => {
    const x0 = at[i]! + EXONS[i]! * PER;
    return {
      x0,
      x1: x0 + INTRON_W,
      y: Y_COPY,
      branch: BRANCH_BEFORE,
      loop,
      gone: [0, 0] as Vec,
      fade,
    };
  };
  return {
    at,
    y: Y_COPY - MRNA_UNDER * ONE.move(c),
    cuts: [
      cut(0, ONE.loop(c), ONE.out(c)),
      cut(1, ONE.loopRest(c), ONE.fadeRest(c)),
      cut(2, ONE.loopRest(c), ONE.fadeRest(c)),
    ],
  };
};

const drawFirst = (c: number): Element[] => {
  const copy = firstCopy(c);
  const introns = copy.cuts.flatMap((cut, k) =>
    faded(`intron${k + 1}`, cut.fade, [
      strokes([sampled(cut)], HUE.intron, INTRON_PEN, { key: "body" }),
      ...shown("break", 1 - ramp(cut.loop, 0, 0.3), () => [
        broken(alongCut(cut, 0.5)),
      ]),
    ]),
  );
  return [
    ...(introns.length === 0 ? [] : [group({ key: "introns" }, introns)]),
    group(
      { key: "exons" },
      KEPT[0].map((i) =>
        exonBar(i, [copy.at[i]!, copy.at[i]! + EXONS[i]! * PER], copy.y),
      ),
    ),
  ];
};

// ----- The first intron, up close -----------------------------------------------------------------

/** How much larger the close-up is than the copy. */
export const ZOOM = 3.2;
/** How much of the exon on each side the close-up takes in, on the copy. */
const SHOWN = 0.45;
export const Y_CLOSE = -1.2;
const CLOSE_H = EXON_H * ZOOM;
const CLOSE_PEN = 0.15;
const HALF = (INTRON_W * ZOOM) / 2;
/** A letter's disc. */
export const LETTER_R = 0.22;
const CLOSE_BRANCH = BRANCH_BEFORE * ZOOM;
/** The close-up's intron, from its start to its end. */
export const closeIntron = (c: number): Cut => {
  const away = ONE.away(c);
  return {
    x0: -HALF,
    x1: HALF,
    y: Y_CLOSE,
    branch: CLOSE_BRANCH,
    loop: ONE.loop(c),
    gone: [1.7 * away, -0.67 * ONE.drop(c) + 0.22 * away],
  };
};

const COLOR_OF = { G: HUE.guanine, U: HUE.uracil, A: HUE.adenine } as const;
type Letter = keyof typeof COLOR_OF;
interface Placed {
  readonly key: string;
  readonly base: Letter;
  readonly at: Vec;
}
const letter = ({ key, base, at: [x, y] }: Placed): Element =>
  group({ key }, [
    dots([[x, y, LETTER_R]], COLOR_OF[base], { key: "disc" }),
    word("letter", base, [x, y - 0.105], 0.3, "center", HUE.letters),
  ]);

/** Where a line is a length along it, measured as it is bent. */
const alongLine = (line: readonly Vec[], d: number): Vec => {
  let left = d;
  for (const [k, q] of line.slice(1).entries()) {
    const p = line[k]!;
    const step = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (left <= step) {
      return [lerp(p[0], q[0], left / step), lerp(p[1], q[1], left / step)];
    }
    left -= step;
  }
  return line.at(-1)!;
};
/** The intron's letters that matter: its start, its branch point, its end. */
export const lettersAt = (cut: Cut): Placed[] => {
  const len = cut.x1 - cut.x0;
  const put = (key: string, base: Letter, d: number): Placed => ({
    key,
    base,
    at: alongCut(cut, d / len),
  });
  // The start's keep their distance along the strand as it bends.
  const strand = sampled(cut);
  return [
    { key: "startG", base: "G", at: alongLine(strand, 0.47) },
    { key: "startU", base: "U", at: alongLine(strand, 0.94) },
    put("branchA", "A", len - CLOSE_BRANCH),
    put("endA", "A", len - 0.72),
    put("endG", "G", len - 0.26),
  ];
};

export const SNRNP_R = 0.72;
export const REST: Vec = [3.75, 1.5];
const REST_AT: Vec = [0, -1.35];
/** Where the spliceosome's pieces are, up close. */
const pieces = (c: number): { u1: Vec; u2: Vec } => {
  const flat = lettersAt({ ...closeIntron(0), loop: 0 });
  const start = (flat[0]!.at[0] + flat[1]!.at[0]) / 2;
  const come1 = 1 - ONE.u1(c);
  const come2 = 1 - ONE.u2(c);
  // Each comes and goes from above, so that no strand crosses its name.
  return {
    u1: [
      start - 0.5 * come1 - 0.4 * ONE.u1Off(c),
      Y_CLOSE + 0.6 * come1 + 0.7 * ONE.u1Off(c),
    ],
    u2: [
      flat[2]!.at[0] + 0.5 * come2 + 0.3 * ONE.u2Off(c),
      Y_CLOSE + 0.6 * come2 + 0.5 * ONE.u2Off(c),
    ],
  };
};
/** A named ball: its name in its upper half, which the strand leaves free. */
const snrnp = (name: string, at: Vec, along: number): Element[] => [
  soft([oval(at, SNRNP_R, SNRNP_R, 40)], HUE.snrnp, { key: "body" }),
  word(
    `${name.toLowerCase()}Name`,
    name,
    [at[0] + along, at[1] + 0.35],
    0.28,
    "center",
    INK,
  ),
];

const closeUp = (c: number): Element[] => {
  const cut = closeIntron(c);
  const slid = HALF * ONE.join(c);
  const e1: [number, number] = [-HALF - SHOWN * ZOOM + slid, -HALF + slid];
  const e2: [number, number] = [HALF - slid, HALF + SHOWN * ZOOM - slid];
  const copy = firstCopy(c);
  const from: [number, number] = [
    copy.at[0]! + EXONS[0] * PER - SHOWN,
    copy.at[1]! + SHOWN,
  ];
  const p = pieces(c);
  const all = lettersAt(cut);
  const len = cut.x1 - cut.x0;
  return [
    lines(
      [
        [
          [from[0], Y_COPY - EXON_H / 2 - 0.05],
          [e1[0], Y_CLOSE + CLOSE_H / 2 + 0.04],
        ],
        [
          [from[1], Y_COPY - EXON_H / 2 - 0.05],
          [e2[1], Y_CLOSE + CLOSE_H / 2 + 0.04],
        ],
      ],
      0.014,
      { key: "zoom" },
    ),
    ...shown("spliceosome", ONE.u1(c) * (1 - ONE.apart(c)), () => [
      ...shown("rest", ONE.rest(c), () => [
        soft([oval(REST_AT, REST[0], REST[1], 64)], HUE.spliceosome, {
          key: "body",
        }),
      ]),
      ...shown("u1", ONE.u1(c) * (1 - ONE.u1Off(c)), () =>
        snrnp("U1", p.u1, 0),
      ),
      ...shown("u2", ONE.u2(c) * (1 - ONE.u2Off(c)), () =>
        snrnp("U2", p.u2, 0.1),
      ),
    ]),
    exonBar(0, e1, Y_CLOSE, {
      key: "exonBefore",
      h: CLOSE_H,
      size: 0.4,
      ends: ["end"],
    }),
    exonBar(1, e2, Y_CLOSE, {
      key: "exonAfter",
      h: CLOSE_H,
      size: 0.4,
      ends: ["start"],
    }),
    group({ key: "intron" }, [
      strokes([sampled(cut)], HUE.intron, CLOSE_PEN, { key: "body" }),
      ...shown("break", 1 - ramp(cut.loop, 0, 0.2), () => [
        broken(
          alongCut(cut, (len - CLOSE_BRANCH) / len / 2 + 0.06),
          "broken",
          0.2,
        ),
      ]),
      ...shown("letters", ONE.u1(c), () => [
        group(
          { key: "spliceSites" },
          [0, 1, 3, 4].map((k) => letter(all[k]!)),
        ),
        group({ key: "branchPoint" }, [letter(all[2]!)]),
      ]),
    ]),
  ];
};

// ----- The gene, in DNA ---------------------------------------------------------------------------

const inGutter = (key: string, s: string, y: number): Element =>
  word(key, s, [X0 - 0.2, y - 0.08], SMALL, "right");

const gene = (): Element[] => {
  const y = Y_GENE;
  const strand = (key: string, color: string, dy: number): Element =>
    strokes(
      [
        [
          [X0, y + dy],
          [X0 + WIDE, y + dy],
        ],
      ],
      color,
      0.035,
      { key, cap: "butt" },
    );
  return [
    group({ key: "dna" }, [
      facets(
        WHOLE.exons.map(([a, b]) => box(a, y - 0.11, b, y + 0.11)),
        HUE.gene,
        { key: "exonsInDna" },
      ),
      strand("codingStrand", HUE.codingStrand, 0.05),
      strand("templateStrand", HUE.templateStrand, -0.05),
      group(
        { key: "breaks" },
        WHOLE.introns.map(([a, b], i) =>
          broken([(a + b) / 2, y], `break${i + 1}`),
        ),
      ),
    ]),
    inGutter("dnaSaid", "the gene, in DNA", y),
  ];
};

// ----- At first: how long each stretch is, and the copy to one scale -----------------------------

const Y_SCALE = -1.45;
/** How wide a letter is where every letter is the same width. */
export const EVEN = WIDE / (total(EXONS) + total(INTRONS));
const evenly = (): { exons: Vec[]; introns: Vec[] } => {
  const exons: Vec[] = [];
  const introns: Vec[] = [];
  let x = X0;
  for (const [i, e] of EXONS.entries()) {
    exons.push([x, x + e * EVEN]);
    x += e * EVEN;
    const n = INTRONS[i];
    if (n !== undefined) {
      introns.push([x, x + n * EVEN]);
      x += n * EVEN;
    }
  }
  return { exons, introns };
};
const count = (n: number): string => n.toLocaleString("en-US");
const wholeLengths = (): Element[] => {
  const even = evenly();
  const under = Y_COPY - 0.5;
  return [
    group({ key: "lengths" }, [
      ...WHOLE.exons.map(([a, b], i) =>
        word(`length${i + 1}`, count(EXONS[i]!), [(a + b) / 2, under], SMALL),
      ),
      ...WHOLE.introns.map(([a, b], i) =>
        word(
          `intronLength${i + 1}`,
          count(INTRONS[i]!),
          [(a + b) / 2, under],
          SMALL,
        ),
      ),
    ]),
    word(
      "letters",
      "how many letters (nucleotides) long each is, in this example",
      [X0 + WIDE / 2, Y_COPY - 0.95],
      SMALL,
    ),
    word(
      "scaleSaid",
      "the same copy, with every letter drawn as wide as every other",
      [X0 + WIDE / 2, Y_SCALE + 0.4],
      SMALL,
    ),
    group({ key: "toScale" }, [
      facets(
        even.introns.map(([a, b]) =>
          box(a, Y_SCALE - INTRON_PEN / 2, b, Y_SCALE + INTRON_PEN / 2),
        ),
        HUE.intron,
        { key: "intronsEven" },
      ),
      ...even.exons.map(([a, b], i) =>
        facets(
          [box(a, Y_SCALE - EXON_H / 2, b, Y_SCALE + EXON_H / 2)],
          shadeOf(i),
          { key: `even${i + 1}` },
        ),
      ),
    ]),
    word(
      "scaleSum",
      `${count(total(EXONS))} letters of exon in all, and ${count(total(INTRONS))} of intron`,
      [X0 + WIDE / 2, Y_SCALE - 0.55],
      SMALL,
    ),
  ];
};

// ----- Each way: the copy whole, and a line from each exon to the next one kept -------------------

/** Where a line joins two exons kept: from one's end to the next's start. */
export const joinsOf = (
  kept: readonly number[],
  y: number,
): { key: string; from: Vec; top: Vec; to: Vec }[] =>
  kept.slice(1).map((j, k) => {
    const i = kept[k]!;
    const base = y + EXON_H / 2 + 0.02;
    const [x0, x1] = [WHOLE.exons[i]![1], WHOLE.exons[j]![0]];
    return {
      key: `join${i + 1}to${j + 1}`,
      from: [x0, base],
      top: [(x0 + x1) / 2, base + 0.1 + 0.25 * (j - i)],
      to: [x1, base],
    };
  });

const way = (
  key: string,
  kept: readonly number[],
  y: number,
  joins: number,
): Element =>
  group({ key }, [
    strokes(
      WHOLE.introns.map(([a, b]) => [
        [a, y],
        [b, y],
      ]),
      HUE.intron,
      INTRON_PEN,
      { key: "between", cap: "butt" },
    ),
    group(
      { key: "breaks" },
      WHOLE.introns.map(([a, b], i) =>
        broken([(a + b) / 2, y], `break${i + 1}`),
      ),
    ),
    group(
      { key: "all" },
      WHOLE.exons.map((at, i) =>
        exonBar(i, at, y, { left: !kept.includes(i) }),
      ),
    ),
    ...shown("joins", joins, () =>
      joinsOf(kept, y).map((j) =>
        lines([[j.from, j.top, j.to]], 0.035, {
          key: j.key,
          stroke: HUE.exon,
        }),
      ),
    ),
  ]);

// ----- What each way gives ------------------------------------------------------------------------

/** Where each exon kept starts in its mRNA. */
const inMrna = (kept: readonly number[]): number[] =>
  kept.map((_, k) => X0 + lettersOf(kept.slice(0, k)) * PER);

/** The second mRNA: the exons kept, come down from the second copy. */
const drawSecond = (c: number): Element[] => {
  const move = TWO.move(c);
  const to = inMrna(KEPT[1]);
  return KEPT[1].map((i, k) => {
    const x0 = lerp(WHOLE.exons[i]![0], to[k]!, move);
    return exonBar(
      i,
      [x0, x0 + EXONS[i]! * PER],
      Y_COPY_TWO - MRNA_UNDER * move,
      // Its number once it is clear of the copy's.
      { numbered: ramp(move, 0.5, 0.7) },
    );
  });
};

/** One bead for ten amino acids, three letters to an amino acid. */
export const BEAD = 10;
export const LETTERS_A_BEAD = 3 * BEAD;
const BEAD_R = 0.13;
/** The beads, each under the middle of the letters it is read from. */
const beadsOf = (
  kept: readonly number[],
  y: number,
): [number, number, number][] =>
  Array.from({ length: lettersOf(kept) / LETTERS_A_BEAD }, (_, k) => [
    X0 + (k + 0.5) * LETTERS_A_BEAD * PER,
    y,
    BEAD_R,
  ]);

const rowsOf = (y: number) => ({
  mrna: y - MRNA_UNDER,
  protein: y - MRNA_UNDER - PROTEIN_UNDER,
});

const listed = (kept: readonly number[]): string => {
  const n = kept.map((i) => String(i + 1));
  return `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`;
};
/** Beside and under a finished mRNA: which exons, and how long. */
const mrnaSaid = (
  key: string,
  name: string,
  kept: readonly number[],
  y: number,
): Element[] => {
  const at = inMrna(kept);
  return [
    inGutter(`${key}Said`, name, y),
    group(
      { key: "lengths" },
      kept.map((i, k) =>
        word(
          `${key}Length${i + 1}`,
          count(EXONS[i]!),
          [at[k]! + (EXONS[i]! * PER) / 2, y - LENGTH_UNDER],
          SMALL,
        ),
      ),
    ),
    word(
      `${key}Sum`,
      `exons ${listed(kept)}: ${lettersOf(kept)} letters`,
      [X0 + lettersOf(kept) * PER + 0.3, y - 0.08],
      SMALL,
      "left",
    ),
  ];
};
const protein = (
  key: string,
  name: string,
  kept: readonly number[],
  y: number,
  more = "",
): Element[] => {
  const at = beadsOf(kept, y);
  return [
    group({ key }, [
      lines([[at[0]!, at.at(-1)!].map(([x, b]): Vec => [x, b])], 0.04, {
        key: "chain",
        stroke: HUE.protein,
      }),
      dots(at, HUE.protein, { key: "beads" }),
    ]),
    inGutter(`${key}Said`, name, y),
    word(
      `${key}Sum`,
      `about ${lettersOf(kept) / 3} amino acids${more}`,
      [X0 + lettersOf(kept) * PER + 0.3, y - 0.08],
      SMALL,
      "left",
    ),
  ];
};
export const BEAD_SAID = `; each bead is ${BEAD}, read from ${LETTERS_A_BEAD} letters`;

// ----- Names, each at the step where what it names is new -----------------------------------------

/** A name and its thin line to what it names. */
const pointed = (
  key: string,
  s: string,
  at: Vec,
  align: "left" | "center" | "right",
  from: Vec,
  to: Vec,
): Element[] => [
  word(key, s, at, SMALL, align),
  lines([[from, to]], 0.014, { key: `${key}Lead` }),
];
/** How far along a line it comes to the spliceosome's edge. */
const edgeAlong = (from: Vec, to: Vec): number => {
  const [x, y] = [0, 1].map((d) => (from[d]! - REST_AT[d]!) / REST[d]!);
  const [dx, dy] = [0, 1].map((d) => (to[d]! - from[d]!) / REST[d]!);
  const a = dx! * dx! + dy! * dy!;
  const b = x! * dx! + y! * dy!;
  return (-b - Math.sqrt(b * b - a * (x! * x! + y! * y! - 1))) / a;
};
/** The same into the spliceosome, its line dark on what is pale. */
const pointedIn = (...of: Parameters<typeof pointed>): Element[] => {
  const [key, s, at, align, from, to] = of;
  const t = edgeAlong(from, to);
  const edge: Vec = [lerp(from[0], to[0], t), lerp(from[1], to[1], t)];
  return [
    ...pointed(key, s, at, align, from, edge),
    lines([[edge, to]], 0.016, { key: `${key}InLead`, stroke: INK }),
  ];
};

const NOW = {
  whole: (c: number) => 1 - ramp(c, 0.15, 0.3),
  gathered: (c: number) => ramp(c, 0.88, 1) * (1 - ramp(c, 1.1, 1.22)),
  looped: (c: number) => ramp(c, 1.85, 2) * (1 - ramp(c, 2.08, 2.2)),
  joined: (c: number) => ramp(c, 2.75, 2.9) * (1 - ramp(c, 3.02, 3.12)),
  first: (c: number) => ramp(c, 3.88, 4),
  second: (c: number) => ramp(c, 4.82, 5),
};

const names = (c: number): Element[] => {
  const cut = closeIntron(c);
  const at = lettersAt(cut).map((l) => l.at);
  const [, e2] = WHOLE.exons;
  const i2 = WHOLE.introns[1]!;
  const low = (k: number): Vec => [at[k]![0], at[k]![1] - LETTER_R - 0.02];
  const middle = loopMiddle(cut);
  const over = Y_COPY + 0.7;
  return [
    inGutter("copySaid", "a copy, in RNA", Y_COPY),
    ...shown("wholeNamed", NOW.whole(c), () => [
      ...pointed(
        "exonsSaid",
        "exons, kept",
        [e2![0] - 0.4, over],
        "right",
        [e2![0] - 0.32, over + 0.07],
        [(e2![0] + e2![1]) / 2, Y_COPY + EXON_H / 2 + 0.02],
      ),
      ...pointed(
        "intronsSaid",
        "introns, cut out",
        [i2[1], over],
        "left",
        [i2[1] - 0.08, over + 0.07],
        [(i2[0] + i2[1]) / 2 + 0.4, Y_COPY + 0.05],
      ),
      ...wholeLengths(),
    ]),
    ...shown("gatheredNamed", NOW.gathered(c), () => [
      ...pointedIn(
        "startSaid",
        "its start, GU",
        [-4.05, -2.6],
        "right",
        [-3.97, -2.52],
        low(0),
      ),
      ...pointedIn(
        "endSaid",
        "its end, AG",
        [4.05, -2.6],
        "left",
        [3.97, -2.52],
        low(4),
      ),
      ...pointedIn(
        "restSaid",
        "the spliceosome gathers around it",
        [-2.2, -3.31],
        "center",
        [-1.6, -3.07],
        [-1.4, -2.6],
      ),
      ...pointedIn(
        "branchSaid",
        "the branch point, an A",
        [2, -3.31],
        "center",
        [1.7, -3.07],
        low(2),
      ),
    ]),
    ...shown("loopedNamed", NOW.looped(c), () =>
      pointedIn(
        "joinSaid",
        "its start joins the A",
        [-0.25, 0.36],
        "right",
        [-0.17, 0.42],
        [
          (at[0]![0] + at[2]![0]) / 2,
          (at[0]![1] + at[2]![1]) / 2 + LETTER_R - 0.03,
        ],
      ),
    ),
    ...shown("joinedNamed", NOW.joined(c), () => [
      ...pointed(
        "joinedSaid",
        "the exons are joined",
        [0, -2.6],
        "center",
        [0, -2.34],
        [0, Y_CLOSE - CLOSE_H / 2 - 0.03],
      ),
      ...pointed(
        "letGoSaid",
        "the loop is let go",
        [4.25, -2.6],
        "left",
        [4.17, -2.52],
        [middle[0] + loopR(cut) + CLOSE_PEN / 2 + 0.02, middle[1]],
      ),
    ]),
  ];
};

// ----- Words ------------------------------------------------------------------------------------

export const SAID: readonly (readonly [string, string, string])[] = [
  [
    "mRNA splicing: a copy cut down to its message",
    "A gene is copied into RNA whole: exons, which are kept, and introns between them, which are cut out.",
    "Simplified: introns are often far longer than exons, so here they are drawn short and broken.",
  ],
  [
    "1. The spliceosome gathers",
    "Up close, its part U1 binds the first intron's start, GU. Its part U2 binds the branch point, an A some way",
    "before the intron's end, AG. The rest, drawn as one shape, gathers around them.",
  ],
  [
    "2. A loop forms",
    "U1 leaves. The intron is cut from the exon before it, and its start joins the branch point's A,",
    "so the intron becomes a loop with a tail.",
  ],
  [
    "3. The exons are joined, the loop let go",
    "The first exon's free end is joined to the next exon, and the intron leaves as a loop, to be broken down.",
    "The spliceosome comes apart, and its parts are used again.",
  ],
  [
    "4. Every intron out: the mRNA",
    "The other introns are cut out the same way. A line joins each exon to the next one kept.",
    "The mRNA is then read into a protein. Simplified: here every letter is read.",
  ],
  [
    "5. The same gene, spliced another way",
    "Another copy leaves exon 3 out with the introns around it, so its mRNA and its protein are different.",
    "Most human genes that code for proteins can be spliced in more than one way.",
  ],
];
export const WORDS_FROM = [0, 0.3, 1.25, 2.2, 3.05, 4.02] as const;

const written = (c: number): Element[] => {
  const now = WORDS_FROM.findLastIndex((from) => c >= from);
  const [title, one, two] = SAID[now]!;
  return [
    word("title", title, [-7.45, 3.88], 0.36, "left"),
    word("said", one, [-7.45, 3.46], 0.28, "left"),
    word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
  ];
};

// ----- The whole --------------------------------------------------------------------------------

const drawing = (c: number): Element[] => {
  const one = rowsOf(Y_COPY);
  const two = rowsOf(Y_COPY_TWO);
  return [
    ...gene(),
    ...shown("wayOne", ONE.way(c), () => [
      way("wayOneCopy", KEPT[0], Y_COPY, 1),
    ]),
    group({ key: "copyOne" }, drawFirst(c)),
    ...shown("closeUp", ONE.close(c), () => closeUp(c)),
    ...shown("oneSaid", NOW.first(c), () =>
      mrnaSaid("mrnaOne", "the mRNA", KEPT[0], one.mrna),
    ),
    ...shown("oneRead", ONE.protein(c), () =>
      protein("proteinOne", "the protein", KEPT[0], one.protein, BEAD_SAID),
    ),
    // It comes out from under its copy, which keeps its numbers.
    ...shown("mrnaTwo", ramp(c, 4.44, 4.5), () => drawSecond(c)),
    ...shown("wayTwo", TWO.way(c), () => [
      way("wayTwoCopy", KEPT[1], Y_COPY_TWO, TWO.joins(c)),
      inGutter("copyTwoSaid", "another copy", Y_COPY_TWO),
    ]),
    ...shown("twoSaid", NOW.second(c), () =>
      mrnaSaid("mrnaTwo", "its mRNA", KEPT[1], two.mrna),
    ),
    ...shown("twoRead", TWO.protein(c), () =>
      protein("proteinTwo", "its protein", KEPT[1], two.protein),
    ),
    ...names(c),
    ...written(c),
  ];
};

export interface SplicingBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = ["dna", "copyOne", "closeUp", "wayOne", "wayTwo", "mrnaTwo"];
const INKED = ["body"];
export const drawSplicing = (b: SplicingBuild): Element[] => [
  group(
    { key: "splicing", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const SPLICING_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function splicingAnchors(b: SplicingBuild): Record<string, Vec> {
  const c = b.course;
  const one = firstCopy(c);
  const last = one.cuts[2]!;
  const at = lettersAt(closeIntron(c)).map((l) => l.at);
  const p = pieces(c);
  const close = ONE.close(c) >= 0.5;
  const gathered = close && ONE.u1(c) >= 0.5 && ONE.apart(c) < 0.5;
  const slid = HALF * ONE.join(c);
  const when = (yes: boolean, all: Record<string, Vec>): Record<string, Vec> =>
    yes ? all : {};
  return {
    dna: [X0 + 0.6, Y_GENE],
    copyOne: [one.at[0]! + 0.3, one.y],
    exons: [one.at[1]! + 0.25, one.y],
    ...when(last.fade < 0.5 && last.loop < 0.3, {
      introns: alongCut(last, 0.25),
    }),
    ...when(NOW.whole(c) >= 0.5, {
      toScale: [evenly().introns[0]![0] + 1, Y_SCALE],
    }),
    ...when(close, { closeUp: [-HALF - 0.4 + slid, Y_CLOSE + 0.3] }),
    ...when(close && ONE.u1(c) >= 0.5, {
      spliceSites: [at[4]![0] + 0.12, at[4]![1] + 0.12],
      branchPoint: [at[2]![0] + 0.12, at[2]![1] + 0.12],
    }),
    ...when(gathered && ONE.rest(c) >= 0.5, {
      spliceosome: [-0.6, REST_AT[1] - 0.85 * REST[1]],
    }),
    ...when(gathered && ONE.u1Off(c) < 0.5, {
      u1: [p.u1[0] - 0.4, p.u1[1] + 0.35],
    }),
    ...when(gathered && ONE.u2(c) >= 0.5 && ONE.u2Off(c) < 0.5, {
      u2: [p.u2[0] + 0.45, p.u2[1] + 0.3],
    }),
    ...when(ONE.way(c) >= 0.5, {
      wayOne: [WHOLE.exons[3]![0] + 0.4, Y_COPY],
    }),
    ...when(TWO.way(c) >= 0.5, {
      wayTwo: [WHOLE.introns[0]![0] + INTRON_W / 2, Y_COPY_TWO],
    }),
    ...when(TWO.move(c) >= 0.5, {
      mrnaTwo: [X0 + 0.3, Y_COPY_TWO - MRNA_UNDER * TWO.move(c)],
    }),
    ...when(ONE.protein(c) >= 0.5, {
      proteinOne: [X0 + 0.5 * LETTERS_A_BEAD * PER, rowsOf(Y_COPY).protein],
    }),
    ...when(TWO.protein(c) >= 0.5, {
      proteinTwo: [X0 + 0.5 * LETTERS_A_BEAD * PER, rowsOf(Y_COPY_TWO).protein],
    }),
  };
}

/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  toScale: 'is drawn at "course" 0, every letter as wide as the next (to 0.3)',
  closeUp:
    'is drawn at "course" 1 to 3, the first intron up close (0.3 to 3.25)',
  spliceosome:
    'is drawn at "course" 1 and 2, around the first intron (0.45 to 2.75)',
  u1: 'is drawn at "course" 1, on the first intron\'s start (0.45 to 1.45)',
  u2: 'is drawn at "course" 1 and 2, on its branch point (0.55 to 2.35)',
  spliceSites: 'is drawn at "course" 1 to 3, up close (0.45 to 3.25)',
  branchPoint: 'is drawn at "course" 1 to 3, up close (0.45 to 3.25)',
  introns: 'is drawn at "course" 0 to 3, until the last is cut out (to 3.55)',
  wayOne: 'is drawn at "course" 4 and 5, the first way (from 3.8)',
  wayTwo: 'is drawn at "course" 5, the second way (from 4.05)',
  mrnaTwo: 'is drawn at "course" 5, the second mRNA (from 4.44)',
  proteinOne: 'is drawn at "course" 4 and 5, from the first mRNA (from 3.86)',
  proteinTwo: 'is drawn at "course" 5, from the second mRNA (from 4.8)',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SplicingBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a gene's copy whole, to ${LAST}, the same gene spliced another way, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Splicing = component({
  describe:
    "How mRNA splicing works: the spliceosome cutting the introns out of a gene's copy in RNA and joining its exons, and the same gene spliced another way into another mRNA and protein.",
  props,
  presets: "asset",
  render: (p: Props) => drawSplicing(buildOf(p)),
  anchors: (p: Props) => splicingAnchors(buildOf(p)),
  bounds: () => SPLICING_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSplicing({ course: p.course }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
