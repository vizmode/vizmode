/**
 * Closed and open chromatin drawn (open-chromatin.ts): a nucleus with both
 * in it, and one chain of nucleosomes up close that is closed against the
 * nucleus's edge and, further along, can be opened for a gene to be read.
 *
 * The close view is to scale in itself: nucleosomes 11 nanometers across,
 * DNA 2, and the DNA between two nucleosomes about 50 letters, 17.
 */

import type { Element } from "./draw.ts";
import { mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import {
  TAU,
  dist,
  dots,
  hoops,
  lighter,
  mid,
  ramp,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { hashed } from "./plant-geom.ts";
import { part } from "./cell-draw.ts";

export interface OpenChromatinColors {
  readonly nucleus: string;
  readonly envelope: string;
  readonly heterochromatin: string;
  readonly euchromatin: string;
  readonly dna: string;
  readonly gene: string;
  readonly histoneTails: string;
  readonly acetylGroups: string;
  readonly rnaPolymerase: string;
  readonly messengerRna: string;
}

export interface OpenChromatinBuild {
  readonly open: number;
  readonly colors: OpenChromatinColors;
}

export const OPEN_MOST = 3;

/** One unit of the close view, in nanometers. */
export const NANOMETERS = 61;
/** A nucleosome's radius, and how thick DNA is. */
export const BEAD = 5.5 / NANOMETERS;
export const DNA = 2 / NANOMETERS;
/** RNA polymerase's radius: about 14 nanometers across. */
const POLYMERASE = 7 / NANOMETERS;

/** The nucleosomes of the closed stretch, and of the gene's. */
const ROWS = 6;
const ACROSS = 5;
export const CLOSED = ROWS * ACROSS;
export const GENE = 7;
/** The gene is read from between these two of its nucleosomes. */
const START = 3;

/** The edge of the nucleus, in the close view. */
const EDGE = -0.92;
const STEP = 0.205;

/** How near two nucleosomes' middles come, side by side. */
const ROOMY = 11.2 / NANOMETERS;

/** Nucleosomes from this one on, pushed clear of one another and the rest. */
function pushedApart(
  beads: readonly Vec[],
  from: number,
  rounds: number,
): Vec[] {
  const all = beads.map(([x, y]): [number, number] => [x, y]);
  for (let round = 0; round < rounds; round++) {
    for (let i = from; i < all.length; i++) {
      for (let j = 0; j < i; j++) {
        const [a, b] = [all[i]!, all[j]!];
        const d = dist(a, b) || 0.001;
        if (d < ROOMY) {
          // Each gives way by half, or one by all of it if the other is held.
          const push = ((j < from ? 1 : 0.5) * (ROOMY - d)) / d;
          const [x, y] = [(a[0] - b[0]) * push, (a[1] - b[1]) * push];
          a[0] += x;
          a[1] += y;
          if (j >= from) {
            b[0] -= x;
            b[1] -= y;
          }
        }
      }
      // None goes through the edge of the nucleus.
      all[i]![0] = Math.max(all[i]![0], EDGE + 0.17);
    }
  }
  return all;
}

/**
 * Where each nucleosome lies in the packed chain, counted along it. The
 * chain doubles back on itself, shaken out of its rows and then pushed
 * apart until none overlap, so it packs as it happens to and makes no
 * regular fiber.
 */
const PACKED: readonly Vec[] = pushedApart(
  Array.from({ length: CLOSED + GENE }, (_, i): Vec => {
    const column = Math.floor(i / ROWS);
    const k = i % ROWS;
    const row = column % 2 === 0 ? k : ROWS - 1 - k;
    return [
      EDGE + 0.2 + column * STEP * 0.92 + 0.17 * (hashed(i, 11) - 0.5),
      (row - (ROWS - 1) / 2) * STEP +
        (column % 2 === 0 ? 0.05 : -0.05) +
        0.15 * (hashed(i, 12) - 0.5),
    ];
  }),
  0,
  60,
);

/** The open chain's line: out from the closed stretch, in two slow bends. */
const LINE: readonly Vec[] = Array.from({ length: 81 }, (_, i): Vec => {
  const u = i / 80;
  return [0.5 + 1.95 * u, 0.12 + 0.42 * libm.sin(1.3 * TAU * u + 0.9)];
});

/** The gene's nucleosomes, opened out along it, with the gene's start bare. */
const OPENED: readonly Vec[] = (() => {
  const bare = 0.5;
  const steps = GENE - 1 + bare;
  return Array.from({ length: GENE }, (_, i): Vec => {
    const u = (i + (i >= START ? bare : 0)) / steps;
    return stretch(LINE, 0, 0.06 + 0.94 * u).at(-1)!;
  });
})();

/**
 * Every nucleosome along the chain, with the gene's let apart by this
 * much. The outermost leaves first, and they give way to one another, so
 * none passes through another.
 */
export function beadsAt(apart: number): Vec[] {
  return pushedApart(
    PACKED.map((home, i) => {
      if (i < CLOSED) {
        return home;
      }
      const k = i - CLOSED;
      const waits = (0.42 * (GENE - 1 - k)) / (GENE - 1);
      return mid(home, OPENED[k]!, ramp(apart, waits, waits + 0.58));
    }),
    CLOSED,
    30,
  );
}

export interface Moment {
  /** How many of the gene's nucleosomes have been tagged, 0 to 1. */
  readonly tagged: number;
  readonly apart: number;
  /** How near RNA polymerase is, and how far along it has read. */
  readonly on: number;
  readonly read: number;
}

export const momentAt = (open: number): Moment => ({
  tagged: ramp(open, 0.1, 0.95),
  apart: ramp(open, 1.05, 1.95),
  on: ramp(open, 2.02, 2.35),
  read: ramp(open, 2.35, 2.98),
});

// ----- Where it is -----------------------------------------------------------------------

/** The whole nucleus: its middle and radius. */
const WHOLE: Vec = [-2.05, 0];
const R = 0.78;

export const ROOM: readonly [number, number, number, number] = [
  -2.95, -0.98, 2.66, 0.98,
];

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** The closed chromatin of the whole nucleus, in clumps against its edge. */
const CLUMPS: readonly (readonly Vec[])[] = (() => {
  const n = 9;
  return Array.from({ length: n }, (_, k) => {
    const a0 = ((k + 0.12) / n) * TAU;
    const a1 = ((k + 0.86) / n) * TAU;
    const deep = 0.1 + 0.1 * hashed(k, 4);
    const us = [0, 0.25, 0.5, 0.75, 1];
    return [
      ...us.map((u) => spoke(WHOLE, R - 0.03, lerp(a0, a1, u))),
      ...[0.8, 0.5, 0.2].map((u) =>
        spoke(WHOLE, R - 0.03 - deep * (u === 0.5 ? 1 : 0.75), lerp(a0, a1, u)),
      ),
    ];
  });
})();

/** The whole nucleus, with its open chromatin in threads. */
function nucleus(c: OpenChromatinColors): Element[] {
  const threads = Array.from({ length: 15 }, (_, k): Vec[] => {
    // One in the middle, and the rest in two rings round it.
    const ring = k === 0 ? 0 : k < 6 ? 0.2 : 0.4;
    const from = spoke(WHOLE, ring, TAU * ((k - 1) / (k < 6 ? 5 : 9)));
    return Array.from({ length: 12 }, (__, i): Vec => {
      const a = TAU * (hashed(k, 33) + 0.16 * i + 0.1 * hashed(i, k + 40));
      return spoke(from, 0.05 + 0.09 * hashed(i, k + 60), a);
    });
  });
  return [
    dots([[WHOLE[0], WHOLE[1], R]], c.envelope),
    dots([[WHOLE[0], WHOLE[1], R - 0.035]], c.nucleus),
    strokes(threads, c.euchromatin, 0.016),
  ];
}

export function drawOpenChromatin(b: OpenChromatinBuild): Drawing {
  const c = b.colors;
  const m = momentAt(b.open);
  const beads = beadsAt(m.apart);
  const closed = beads.slice(0, CLOSED);
  const gene = beads.slice(CLOSED);

  /** The DNA between nucleosomes, slack where they lie close. */
  const between = (from: number, to: number): Vec[][] => {
    const out: Vec[][] = [];
    for (let i = from; i < to; i++) {
      const [a, z] = [beads[i]!, beads[i + 1]!];
      const d = dist(a, z) || 1;
      const slack =
        (0.07 * Math.max(0, 0.34 - d) * (i % 2 === 0 ? 1 : -1)) / 0.14;
      const o = mid(a, z);
      // Drawn out, it follows the bend of the chain on either side.
      const [p, n] = [beads[i - 1] ?? a, beads[i + 2] ?? z];
      const bend = ramp(d, 0.22, 0.4) / 16;
      out.push([
        a,
        [
          o[0] -
            ((z[1] - a[1]) / d) * slack +
            bend * (a[0] + z[0] - p[0] - n[0]),
          o[1] +
            ((z[0] - a[0]) / d) * slack +
            bend * (a[1] + z[1] - p[1] - n[1]),
        ],
        z,
      ]);
    }
    return out;
  };

  /** Histone tails: short threads past the DNA, with their tags. */
  const tails: Vec[][] = [];
  const tags: [number, number, number][] = [];
  beads.forEach((at, i) => {
    for (let k = 0; k < 3; k++) {
      const a = TAU * (k / 3 + hashed(i, 21 + k) * 0.2 + hashed(i, 20));
      const tip = spoke(at, BEAD * 1.52, a + 0.25);
      tails.push([
        spoke(at, BEAD * 0.95, a),
        spoke(at, BEAD * 1.2, a - 0.1),
        tip,
      ]);
      const mine = i - CLOSED;
      if (mine >= 0) {
        const grown = ramp(m.tagged * GENE, mine * 0.7, mine * 0.7 + 3);
        if (grown > 0.02) {
          tags.push([tip[0], tip[1], 0.027 * grown]);
        }
      }
    }
  });

  const ringed = (list: readonly Vec[], color: string): Element[] => [
    dots(
      list.map(([x, y]) => [x, y, BEAD]),
      c.dna,
    ),
    dots(
      list.map(([x, y]) => [x, y, BEAD - DNA]),
      color,
    ),
    hoops(
      list.map(([x, y]) => [x, y, BEAD - DNA / 2]),
      lighter(c.dna, 0.1),
      DNA * 0.35,
    ),
  ];

  // RNA polymerase starts in the bare stretch and reads along the gene.
  const [g0, g1] = [gene[START - 1]!, gene[START]!];
  const bare = mid(g0, g1);
  const along = lerp(0.27, 0.56, m.read);
  const work = mid(g0, g1, along);
  const away: Vec = [bare[0] + 0.1, 0.8];
  const at = mid(away, work, m.on);
  const body = Array.from({ length: 22 }, (_, i): Vec => {
    const a = (i / 22) * TAU;
    const r = POLYMERASE * (1 + 0.06 * libm.sin(3 * a + 0.6));
    return spoke(at, r * 1.08, a);
  });
  const rna: Vec[] = Array.from({ length: 9 }, (_, i): Vec => {
    const u = i / 8;
    return [
      at[0] - 0.02 - 0.14 * u * m.read,
      at[1] + 0.08 + 0.46 * u * m.read + 0.04 * libm.sin(9 * u) * m.read,
    ];
  });

  const wedge = spoke(WHOLE, R, 0.2);
  const under = spoke(WHOLE, R, -0.2);
  return {
    els: [
      ...part("nucleus", nucleus(c)),
      ...part("closeup", [
        path(
          P.polyline(
            [wedge, [EDGE - 0.06, 0.8], [EDGE - 0.06, -0.8], under],
            true,
          ),
          { fill: c.envelope, stroke: null, opacity: 0.14 },
        ),
      ]),
      ...part("envelope", [
        strokes(
          [
            [
              [EDGE - 0.03, -0.8],
              [EDGE, -0.4],
              [EDGE + 0.01, 0],
              [EDGE, 0.4],
              [EDGE - 0.03, 0.8],
            ],
          ],
          c.envelope,
          0.07,
        ),
      ]),
      ...part("linkerDna", [strokes(between(0, CLOSED), c.dna, DNA)]),
      ...part("gene", [
        strokes(between(CLOSED, beads.length - 1), c.gene, DNA * 1.25),
      ]),
      ...part("heterochromatin", [
        ...ringed(closed, c.heterochromatin),
        // The clumps in the nucleus are the same stuff, and named with it.
        soft(CLUMPS, c.heterochromatin),
      ]),
      // The same nucleosomes, as dark as the rest until they are let apart.
      ...part(
        "euchromatin",
        ringed(gene, mix(c.heterochromatin, c.euchromatin, m.apart)),
      ),
      ...part("histoneTails", [strokes(tails, c.histoneTails, 0.013)]),
      ...part(
        "acetylGroups",
        tags.length === 0 ? [] : [dots(tags, c.acetylGroups)],
      ),
      ...part(
        "rnaPolymerase",
        m.on <= 0.01 ? [] : [soft([body], c.rnaPolymerase)],
        m.on,
      ),
      ...part(
        "messengerRna",
        m.read <= 0.02 ? [] : [strokes([rna], c.messengerRna, DNA)],
      ),
    ],
    anchors: {
      closed: closed[Math.floor(CLOSED / 2)]!,
      // Bare DNA in plain sight, and never under the polymerase.
      gene: between(CLOSED, CLOSED + 1)[0]![1]!,
      reading: at,
    },
  };
}
