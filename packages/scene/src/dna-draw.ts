/**
 * DNA drawn (dna.ts): where each strand is at each of its bases, wound,
 * opened and copied, and the marks they make.
 *
 * Lengths are nanometers until a mark is made. A place along the helix
 * is counted in base pairs, 0 the first, and x is that times the rise.
 * The helix winds about the x axis by Helix's rules (helix.ts): its two
 * strands less than half a turn apart, so one groove is wider, and where
 * one strand passes behind the other it is cut.
 */

import type { Element } from "./draw.ts";
import { mix, path, text } from "./draw.ts";
import type { TextElement } from "./element.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { TAU, dots, facets, lighter, putAll, ramp, soft } from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import type { Base } from "./genetics.ts";
import { asRna, isLarge, pairOf } from "./genetics.ts";
import type { Stroke } from "./strands.ts";
import { crossings, cutRuns, fogged } from "./strands.ts";

/** Units of the drawing to a nanometer. */
export const NM = 1 / 7;

/** B-DNA: its rise a pair and its radius, in nanometers, its pairs a turn. */
export const RISE = 0.34;
export const RADIUS = 1;
export const PAIRS_A_TURN = 10.5;
/** Its grooves, across, in nanometers. */
export const GROOVES = { major: 2.2, minor: 1.2 } as const;

const STEP = TAU / PAIRS_A_TURN;
/** How far round the second strand lies from the first, by the grooves. */
export const APART = (TAU * GROOVES.minor) / (GROOVES.minor + GROOVES.major);
/** How far each strand leans from opposite the other, wound. */
const LEAN = (Math.PI - APART) / 2;

export interface DnaColors {
  readonly codingStrand: string;
  readonly templateStrand: string;
  readonly newStrands: string;
  readonly rna: string;
  readonly adenine: string;
  readonly thymine: string;
  readonly uracil: string;
  readonly guanine: string;
  readonly cytosine: string;
  readonly letters: string;
  readonly hydrogenBonds: string;
  readonly gene: string;
  readonly helicase: string;
  readonly primase: string;
  readonly polymerase: string;
  readonly ligase: string;
  readonly rnaPolymerase: string;
}

export interface DnaBuild {
  readonly bases: readonly Base[];
  /** What is read: from this base, up to this one. */
  readonly gene: readonly [number, number];
  readonly copy?: number;
  readonly read?: number;
  readonly unwind: number;
  readonly grooves: boolean;
  readonly spin: number;
  readonly colors: DnaColors;
}

// ----- What happens when --------------------------------------------------------

/** Pairs in a piece of the lagging strand, and in the primer it begins with. */
export const PIECE = 9;
export const PRIMER = 3;

/** How far apart the two copies' middles end, either side of the axis. */
const FORK = 1.75;

/** The copy's moments, by where its fork is, in pairs. */
export interface Copying {
  /** The fork: pairs before it are parted. */
  readonly fork: number;
  /** The leading strand is made up to here. */
  readonly leading: number;
  readonly pieces: readonly {
    /** Its right end, where it was begun, and its left, so far. */
    readonly right: number;
    readonly left: number;
    /** Where its primer, the RNA it begins with, begins and ends. */
    readonly primer: readonly [number, number];
    /** Whether it is joined to the piece before it. */
    readonly joined: boolean;
  }[];
  /** How far the two copies have wound again. */
  readonly wound: number;
  /** Where each protein is, in pairs, while it works. */
  readonly primase?: number;
  readonly lagging?: number;
  readonly ligase?: number;
}

const piecesOf = (n: number): number => Math.ceil((n + PRIMER) / PIECE);

export function copying(b: DnaBuild): Copying {
  const n = b.bases.length;
  const count = piecesOf(n);
  const last = PIECE * count + 15.5;
  const first = (b.gene[0] % PAIRS_A_TURN) - PAIRS_A_TURN;
  const t = b.copy ?? 0;
  const f = lerp(first, last, clamp(t / 0.88));
  const pieces: Copying["pieces"][number][] = [];
  let primase: number | undefined;
  let lagging: number | undefined;
  let ligase: number | undefined;
  for (let k = 1; k <= count; k++) {
    const right = PIECE * k;
    if (f < right + 4) {
      break;
    }
    const primed = PRIMER * clamp(f - right - 4);
    const done = clamp((f - right - 5) / 8);
    const left = right - PRIMER - PIECE * done;
    // The next piece's end takes the place of this one's primer.
    const over = PIECE * k + 5 + 8 * (1 - PRIMER / PIECE) + PIECE;
    const gone = PRIMER * clamp((f - over) / 2.7);
    pieces.push({
      right,
      left: Math.max(left, k === 1 ? 0 : -Infinity),
      primer: [right - primed, right - gone],
      joined: f >= right + 14.5,
    });
    if (f < right + 5) {
      primase = right - primed / 2;
    }
    if (f >= right + 5 && f < right + 13) {
      lagging = left;
    } else if (f >= right + 13 && f < right + 14 && k < count) {
      lagging = lerp(
        left,
        right + PIECE - PRIMER,
        ramp(f, right + 13, right + 14),
      );
    }
    if (k > 1 && f >= right + 13 && f < right + 14.5) {
      ligase = left;
    }
  }
  return {
    fork: f,
    leading: clamp(f - 4, 0, n),
    pieces,
    wound: ramp(t, 0.88, 1),
    ...(primase === undefined ? {} : { primase }),
    ...(lagging === undefined ? {} : { lagging }),
    ...(ligase === undefined ? {} : { ligase }),
  };
}

/** The reading's moments: where the polymerase is, and how far it holds the helix open. */
export function reading(b: DnaBuild): {
  readonly at: number;
  readonly open: number;
  /** How far the finished RNA has left. */
  readonly free: number;
} {
  const t = b.read ?? 0;
  const [from, to] = b.gene;
  return {
    at: lerp(from, to, clamp((t - 0.06) / 0.84)),
    open: ramp(t, 0, 0.08) * (1 - ramp(t, 0.9, 1)),
    free: ramp(t, 0.9, 1),
  };
}

/** How far behind where it adds a base the polymerase holds the helix open, and ahead. */
const BUBBLE = [9, 3] as const;
/** The bases of RNA still paired with the strand they were read from. */
const HYBRID = 7.5;
const RNA_OUT = 3.5;

// ----- Where each strand is --------------------------------------------------------

interface At {
  readonly y: number;
  readonly z: number;
  /** Across to where its partner would be: the whole pair, signed. */
  readonly across: number;
}

interface Sides {
  readonly a: At;
  readonly b: At;
}

/** Two strands `angle` round from lying flat, about a middle, parted by `more`. */
function wound(
  angle: number,
  lean: number,
  middle = 0,
  moreA = 0,
  moreB = 0,
): Sides {
  const a = angle + lean;
  const b = angle + Math.PI - lean;
  const ya = RADIUS * libm.cos(a);
  const yb = RADIUS * libm.cos(b);
  return {
    a: { y: middle + ya + moreA, z: RADIUS * libm.sin(a), across: yb - ya },
    b: { y: middle + yb - moreB, z: RADIUS * libm.sin(b), across: ya - yb },
  };
}

/** The two strands it began with, at a place along them. */
export function parents(b: DnaBuild, i: number): Sides {
  if (b.copy !== undefined) {
    const c = copying(b);
    const d = c.fork - i;
    if (d <= 0) {
      return wound(-STEP * d, LEAN * clamp(-d / 2));
    }
    const apart = FORK * ramp(d, 0, 5.5);
    const turn = STEP * (i - (b.bases.length - 1) / 2) * c.wound;
    const top = wound(turn, LEAN * c.wound, apart);
    const low = wound(turn, LEAN * c.wound, -apart);
    return { a: top.a, b: low.b };
  }
  if (b.read !== undefined) {
    const r = reading(b);
    const from = r.at - BUBBLE[0] * r.open;
    const to = r.at + BUBBLE[1] * r.open;
    if (i <= from || i >= to) {
      const d = i <= from ? i - from : i - to;
      return wound(STEP * d, LEAN * clamp(Math.abs(d) / 2));
    }
    const s = ramp(Math.min(i - from, to - i), 0, 2.5) * r.open;
    return wound(0, 0, 0, s * 1.05, s * 0.65);
  }
  const coiled = 1 - b.unwind;
  return wound(
    (STEP * (i - b.gene[0]) + (b.spin * Math.PI) / 180) * coiled,
    LEAN * coiled,
  );
}

/** The strands made in copying, each beside the old one it pairs with. */
function made(b: DnaBuild, i: number): Sides {
  const c = copying(b);
  const apart = FORK * ramp(c.fork - i, 0, 5.5);
  const turn = STEP * (i - (b.bases.length - 1) / 2) * c.wound;
  return {
    // On the first strand's copy the new one is the second, and the other way.
    a: wound(turn, LEAN * c.wound, -apart).a,
    b: wound(turn, LEAN * c.wound, apart).b,
  };
}

/** The RNA, as it is read and as it leaves. */
function message(b: DnaBuild, i: number): At {
  const r = reading(b);
  const peeled = Math.max(ramp(r.at - i, HYBRID, HYBRID + 6), r.free);
  return { y: lerp(RADIUS - 0.65, RNA_OUT, peeled), z: 2, across: -2 };
}

// ----- Marks --------------------------------------------------------------------------

/** Each letter's strokes in a box one across and one high. */
const arc = (from: number, to: number): Vec[] =>
  Array.from({ length: 11 }, (_, k): Vec => {
    const a = lerp(from, to, k / 10);
    return [0.5 + 0.5 * libm.cos(a), 0.5 + 0.5 * libm.sin(a)];
  });
export const GLYPHS: Readonly<Record<Base, readonly (readonly Vec[])[]>> = {
  A: [
    [
      [0, 0],
      [0.5, 1],
      [1, 0],
    ],
    [
      [0.2, 0.36],
      [0.8, 0.36],
    ],
  ],
  C: [arc(0.8, TAU - 0.8)],
  G: [[...arc(0.8, TAU - 0.35), [0.97, 0.45], [0.6, 0.45]]],
  T: [
    [
      [0, 1],
      [1, 1],
    ],
    [
      [0.5, 1],
      [0.5, 0],
    ],
  ],
  U: [
    [[0, 1], ...arc(Math.PI, TAU).map(([x, y]): Vec => [x, y * 0.8]), [1, 1]],
  ],
};

/** A letter's lines, `h` high about a point. */
export const letter = (l: Base, [x, y]: Vec, h: number): Vec[][] =>
  GLYPHS[l].map((line) =>
    line.map(([u, v]): Vec => [x + (u - 0.5) * 0.74 * h, y + (v - 0.5) * h]),
  );

const BASE_KEYS: Readonly<
  Record<Base, "adenine" | "thymine" | "uracil" | "guanine" | "cytosine">
> = {
  A: "adenine",
  T: "thymine",
  U: "uracil",
  G: "guanine",
  C: "cytosine",
};
export const keyOfBase = (b: Base): (typeof BASE_KEYS)[Base] => BASE_KEYS[b];

interface Bar {
  readonly base: Base;
  readonly x: number;
  readonly from: number;
  readonly to: number;
  readonly paired: boolean;
}

/** The share of a pair's width a large base takes, and what lies between the two. */
const LARGE = 0.57;
const BOND = 0.16;
const PEN = 0.24;

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

export function drawDna(b: DnaBuild): Drawing {
  const c = b.colors;
  const n = b.bases.length;
  const xOf = (i: number): number => (i - (n - 1) / 2) * RISE;
  const to = (pts: readonly Vec[]): Vec[] =>
    pts.map(([x, y]): Vec => [x * NM, y * NM]);
  const copied = b.copy === undefined ? undefined : copying(b);
  const read = b.read === undefined ? undefined : reading(b);

  const bars: Bar[] = [];
  const bar = (base: Base, i: number, at: At, paired: boolean): void => {
    const share = isLarge(base) ? LARGE : 1 - LARGE;
    const s = Math.sign(at.across);
    const reach =
      Math.abs(at.across) * share - (BOND / 2) * Math.abs(at.across / 2);
    bars.push({ base, x: xOf(i), from: at.y, to: at.y + s * reach, paired });
  };

  // ----- The strands, as lines with a height at each point.
  interface Line {
    readonly key: string;
    readonly color: string;
    readonly stroke: Stroke;
  }
  const lines: Line[] = [];
  const run = (
    key: string,
    color: string,
    from: number,
    end: number,
    at: (i: number) => At,
  ): void => {
    if (end - from < 0.05) {
      return;
    }
    const count = Math.max(2, Math.ceil((end - from) * 3));
    const pts = Array.from({ length: count + 1 }, (_, k) => {
      const i = lerp(from, end, k / count);
      return { x: xOf(i), ...at(i) };
    });
    lines.push({
      key,
      color,
      stroke: {
        points: to(pts.map((p): Vec => [p.x, p.y])),
        heights: pts.map((p) => p.z),
        width: PEN * NM,
        closed: false,
      },
    });
  };
  // Each strand reaches half a pair past its last base.
  const ENDS = [-0.5, n - 0.5] as const;
  const opened = (i: number): boolean => {
    if (copied !== undefined) {
      return i < copied.fork;
    }
    return (
      read !== undefined &&
      i > read.at - BUBBLE[0] * read.open &&
      i < read.at + BUBBLE[1] * read.open
    );
  };
  for (let i = 0; i < n; i++) {
    const at = parents(b, i);
    const whole = !opened(i);
    bar(b.bases[i]!, i, at.a, whole);
    bar(pairOf(b.bases[i]!), i, at.b, whole);
  }
  run("codingStrand", c.codingStrand, ...ENDS, (i) => parents(b, i).a);
  run("templateStrand", c.templateStrand, ...ENDS, (i) => parents(b, i).b);

  const primers: Line[] = [];
  const loose: Line[] = [];
  if (copied !== undefined) {
    const lay = (
      side: "a" | "b",
      from: number,
      end: number,
      rna: boolean,
    ): void => {
      for (
        let i = Math.max(0, Math.ceil(from));
        i < Math.min(n, end - 0.02);
        i++
      ) {
        const base = side === "a" ? b.bases[i]! : pairOf(b.bases[i]!);
        bar(rna ? asRna(base) : base, i, made(b, i)[side], true);
      }
    };
    const cap = (i: number): number => clamp(i - 0.5, -0.5, n - 0.5);
    // The leading strand, in one piece from its one primer.
    const primer = PRIMER * (1 - clamp((copied.fork - PIECE - 13) / 2.7));
    const lead = copied.leading;
    lay("a", 0, Math.min(primer, lead), true);
    lay("a", Math.min(primer, lead), lead, false);
    run(
      "leadingStrand",
      c.newStrands,
      cap(Math.min(primer, lead)),
      cap(lead),
      (i) => made(b, i).a,
    );
    const into = (list: Line[], f: () => void): void => {
      const before = lines.length;
      f();
      list.push(...lines.splice(before));
    };
    into(primers, () => {
      run(
        "primers",
        c.rna,
        cap(0),
        cap(Math.min(primer, lead)),
        (i) => made(b, i).a,
      );
    });
    copied.pieces.forEach((p) => {
      const [from, end] = p.primer;
      lay("b", from, end, true);
      lay("b", p.left, p.right - PRIMER, false);
      into(primers, () => {
        run("primers", c.rna, cap(from), cap(end), (i) => made(b, i).b);
      });
      const nick = p.joined ? 0 : 0.35;
      into(p.joined ? lines : loose, () => {
        run(
          p.joined ? "joined" : "okazakiFragments",
          c.newStrands,
          cap(p.left + nick),
          cap(p.right - PRIMER),
          (i) => made(b, i).b,
        );
      });
    });
  }
  let rna: Line | undefined;
  if (read !== undefined && read.at - b.gene[0] > 0.02) {
    const end = Math.min(read.at, b.gene[1]);
    for (let i = b.gene[0]; i < end - 0.02; i++) {
      const at = message(b, i);
      bar(asRna(b.bases[i]!), i, at, read.at - i < HYBRID && read.free < 0.5);
    }
    run("messengerRna", c.rna, b.gene[0] - 0.5, end - 0.5, (i) =>
      message(b, i),
    );
    rna = lines.pop();
  }

  // ----- One strand behind another is cut where it passes.
  const all = [
    ...lines,
    ...loose,
    ...primers,
    ...(rna === undefined ? [] : [rna]),
  ];
  const { gaps } = crossings(
    all.map((l) => l.stroke),
    0.09 * NM,
  );
  const recede = { fog: 0.35, near: RADIUS, far: -RADIUS };
  const drawn = (l: Line): Element[] => {
    const runs = cutRuns(l.stroke, gaps[all.indexOf(l)]!);
    const d = runs.flatMap((r) => P.polyline(r.points));
    const pen = {
      fill: null,
      width: PEN * NM,
      cap: "round",
      join: "round",
    } as const;
    const paint = fogged(runs, l.color, recede);
    // What fades goes to a darker shade of its own, hiding the bases under it.
    return paint === undefined
      ? [path(d, { ...pen, stroke: l.color })]
      : [
          path(d, { ...pen, stroke: mix(l.color, "#141220", 0.6) }),
          path(d, { ...pen, stroke: paint }),
        ];
  };
  const strand = (key: string, from: readonly Line[] = all): Element[] =>
    part(key, from.filter((l) => l.key === key).flatMap(drawn));

  // ----- The bases, a mark for each letter.
  const wide = 0.27;
  const bases = (["A", "T", "U", "G", "C"] as const).flatMap((l) =>
    part(
      keyOfBase(l),
      bars.some((x) => x.base === l)
        ? [
            facets(
              bars
                .filter((x) => x.base === l)
                .map((x) =>
                  to([
                    [x.x - wide / 2, x.from],
                    [x.x + wide / 2, x.from],
                    [x.x + wide / 2, x.to],
                    [x.x - wide / 2, x.to],
                  ]),
                ),
              c[keyOfBase(l)],
            ),
          ]
        : [],
    ),
  );
  const readable = bars.filter((x) => Math.abs(x.to - x.from) > 0.62);
  const letters =
    readable.length === 0
      ? []
      : [
          path(
            readable.flatMap((x) => {
              const s = Math.sign(x.to - x.from);
              const y = x.to - s * 0.27;
              return letter(x.base, [x.x, y], 0.25).flatMap((l) =>
                P.polyline(to(l)),
              );
            }),
            {
              fill: null,
              stroke: c.letters,
              width: 0.042 * NM,
              cap: "round",
              join: "round",
            },
          ),
        ];
  // Two bonds hold A to T, and three G to C.
  const bonds: (readonly [number, number, number])[] = [];
  for (const x of bars) {
    if (x.paired && isLarge(x.base) && Math.abs(x.to - x.from) > 0.5) {
      const s = Math.sign(x.to - x.from);
      const many = x.base === "A" ? 2 : 3;
      for (let k = 0; k < many; k++) {
        const [px, py] = to([
          [x.x + (k - (many - 1) / 2) * 0.085, x.to + s * (BOND / 2)],
        ])[0]!;
        bonds.push([px, py, 0.027 * NM]);
      }
    }
  }

  const blob = (
    color: string,
    i: number | undefined,
    y: number,
    rx: number,
    ry: number,
    size = 1,
    waist = 0,
  ): Element[] => {
    if (i === undefined || size < 0.02) {
      return [];
    }
    const loop = Array.from({ length: 24 }, (_, k): Vec => {
      const a = (k / 24) * TAU;
      const r = 1 - waist * libm.cos(a) * libm.cos(a) + 0.04 * libm.sin(3 * a);
      return [rx * r * libm.cos(a), ry * r * libm.sin(a)];
    });
    const at: Vec = [xOf(i), y];
    return [
      soft([to(putAll(loop, at, 0, size))], color),
      soft(
        [
          to(
            putAll(
              loop,
              [at[0] - 0.12 * rx, at[1] + 0.14 * ry],
              0,
              0.72 * size,
            ),
          ),
        ],
        lighter(color, 0.05),
      ),
    ];
  };

  // ----- Behind the strands: the proteins, and the stretch that is read.
  const behind: Element[] = [];
  if (read !== undefined) {
    const [from, end] = [xOf(b.gene[0] - 0.5), xOf(b.gene[1] - 0.5)];
    behind.push(
      ...part("gene", [
        facets(
          [
            to([
              [from, -3.2],
              [end, -3.2],
              [end, -2.95],
              [from, -2.95],
            ]),
          ],
          c.gene,
        ),
      ]),
      ...part(
        "rnaPolymerase",
        blob(c.rnaPolymerase, read.at - 2.6, 0.2, 2.95, 2.75, read.open, 0.1),
      ),
    );
  }
  if (copied !== undefined) {
    const f = copied.fork;
    const working = ramp(f, -2, 1) * (1 - ramp(f, n, n + 3));
    const leadEnd = copied.leading;
    const onLead = leadEnd > 0 && leadEnd < n ? leadEnd - 0.5 : undefined;
    const inside = (i: number | undefined): number | undefined =>
      i === undefined || i > n - 0.3 || i < -0.5 ? undefined : i - 0.5;
    const yOf = (i: number | undefined, side: "a" | "b"): number =>
      i === undefined ? 0 : made(b, i)[side].y + (side === "a" ? -1 : 1);
    const lag = inside(copied.lagging);
    const prim = inside(copied.primase);
    const lig = inside(copied.ligase);
    behind.push(
      ...part(
        "helicase",
        blob(c.helicase, f + 0.4, 0, 0.95, 1.55, working, 0.18),
      ),
      ...part("polymerase", [
        ...blob(c.polymerase, onLead, yOf(onLead, "a"), 1.2, 1.4),
        ...blob(c.polymerase, lag, yOf(lag, "b"), 1.2, 1.4),
      ]),
      ...part(
        "primase",
        blob(c.primase, prim, yOf(prim, "b") - 0.8, 0.75, 0.6),
      ),
      ...part("ligase", blob(c.ligase, lig, yOf(lig, "b") - 0.85, 0.6, 0.6)),
    );
  }

  // ----- The ends, and the grooves where they are asked for.
  const names: Element[] = [];
  const ends: Record<"fivePrimeEnds" | "threePrimeEnds", TextElement[]> = {
    fivePrimeEnds: [],
    threePrimeEnds: [],
  };
  const tell = (five: boolean, x: number, y: number, color: string): void => {
    const at = to([[x, y]])[0]!;
    ends[five ? "fivePrimeEnds" : "threePrimeEnds"].push(
      text(five ? "5′" : "3′", {
        at,
        size: 0.6 * NM,
        fill: color,
        align: "center",
      }),
    );
  };
  for (const side of [0, 1] as const) {
    const i = side === 0 ? -0.5 : n - 0.5;
    const at = parents(b, i);
    // Where the two lie close together their names still stand apart.
    const gap = Math.max(0.7, Math.abs(at.a.y - at.b.y)) / 2;
    const middle = (at.a.y + at.b.y) / 2;
    const s = at.a.y >= at.b.y ? 1 : -1;
    const x = xOf(i) + (side === 0 ? -0.45 : 0.45);
    tell(side === 0, x, middle + s * gap, c.codingStrand);
    tell(side === 1, x, middle - s * gap, c.templateStrand);
  }
  names.push(
    ...part("fivePrimeEnds", ends.fivePrimeEnds),
    ...part("threePrimeEnds", ends.threePrimeEnds),
  );
  if (b.grooves && copied === undefined && read === undefined) {
    const turn0 = (b.spin * Math.PI) / 180 / STEP;
    const first = b.gene[0] - turn0 - LEAN / STEP;
    const major = ((TAU - APART) / TAU) * PAIRS_A_TURN;
    const near =
      Math.floor((n / 2 - first) / PAIRS_A_TURN) * PAIRS_A_TURN + first;
    const y = RADIUS + 0.45;
    const bracket = (from: number, end: number): Vec[][] => [
      to([
        [xOf(from) + 0.06, y - 0.16],
        [xOf(from) + 0.06, y],
        [xOf(end) - 0.06, y],
        [xOf(end) - 0.06, y - 0.16],
      ]),
    ];
    const ink = {
      fill: null,
      width: 0.07 * NM,
      cap: "round",
      join: "round",
    } as const;
    const line = (key: string, from: number, end: number): Element[] =>
      part(key, [
        path(
          bracket(from, end).flatMap((l) => P.polyline(l)),
          { ...ink, stroke: c.gene },
        ),
      ]);
    names.push(
      ...line("majorGroove", near, near + major),
      ...line("minorGroove", near - (PAIRS_A_TURN - major), near),
    );
  }

  const basePairs = [
    ...bases,
    ...part(
      "hydrogenBonds",
      bonds.length === 0 ? [] : [dots(bonds, c.hydrogenBonds)],
    ),
    ...letters,
  ];
  return {
    els: [
      ...behind,
      ...part("basePairs", basePairs),
      ...part("backbone", [
        ...strand("templateStrand"),
        ...strand("codingStrand"),
      ]),
      ...strand("leadingStrand"),
      ...part("laggingStrand", [
        ...lines.filter((l) => l.key === "joined").flatMap(drawn),
        ...strand("okazakiFragments"),
      ]),
      ...strand("primers"),
      ...strand("messengerRna"),
      ...names,
    ],
    anchors: {
      start: [xOf(b.gene[0]) * NM, 0],
      end: [xOf(b.gene[1]) * NM, 0],
      at: [
        (read !== undefined
          ? xOf(read.at)
          : copied !== undefined
            ? xOf(clamp(copied.fork, 0, n - 1))
            : 0) * NM,
        0,
      ],
    },
  };
}

/** The room it takes: as much at every moment of what it is shown doing. */
export function roomOf(b: DnaBuild): readonly [number, number, number, number] {
  const x = (b.bases.length * RISE) / 2 + 0.85;
  const y =
    b.read !== undefined
      ? RNA_OUT + 0.35
      : b.copy !== undefined
        ? FORK + RADIUS + 0.35
        : RADIUS + (b.grooves ? 0.65 : 0.25);
  return [-x * NM, -y * NM, x * NM, y * NM];
}
