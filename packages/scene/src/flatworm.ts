/**
 * Flatworm: a planarian or a tapeworm, seen from above and through, as
 * under a microscope (notebooks/assets.md, "flatworms: a planarian
 * regrows, a tapeworm sheds"). A body flat and soft, with no body cavity
 * and a gut, if any, with one opening.
 *
 * - A planarian glides on a triangular head with an auricle at each side
 *   and two eyespots; its gut has one branch forward and two back, either
 *   side of the pharynx, which reaches the mouth on its underside in the
 *   middle of the body. `regrow` cuts it in three and grows each piece
 *   into a whole small worm: the pale new tissue at each cut, then what
 *   the piece lacked, eyes and all.
 * - A tapeworm has no gut. It holds to the gut it lives in by the suckers
 *   and hooks of its head, the scolex, and grows a chain of segments,
 *   proglottids, from its neck: each is pushed back by the ones made
 *   after it, matures and fills with eggs. `shed` counts the last, full
 *   of eggs, breaking off. `view: "scolex"` draws the head up close,
 *   holding on among the gut's villi.
 *
 * x is along the body, the head to the right facing right; y across it.
 */

import { mirrored } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import {
  darker,
  dots,
  hoops,
  lighter,
  ramp,
  rings,
  soft,
  strokes,
} from "./cell-geom.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import { turning } from "./posing.ts";
import { drawnKeys } from "./unseen.ts";

export const FLATWORM_FORMS = ["planarian", "tapeworm"] as const;
export type FlatwormForm = (typeof FLATWORM_FORMS)[number];

const PALETTE = {
  body: "#6e5a48",
  spots: "#3e3026",
  eyePatch: "#e4dccb",
  eye: "#17110d",
  gut: "#c99a5c",
  pharynx: "#ead6bf",
  brain: "#9a8fc8",
  nerve: "#b7aee0",
  neoblasts: "#f2efe6",
  blastema: "#ece3d3",
  segment: "#efe8da",
  testes: "#d9c6a8",
  ovary: "#d49a8e",
  uterus: "#c4ad7d",
  eggs: "#7d6844",
  pore: "#8f7a5c",
  gutWall: "#d99a8c",
  villi: "#e8b2a4",
} as const;
export type FlatwormColors = Readonly<Record<keyof typeof PALETTE, string>>;

export interface FlatwormBuild {
  readonly form: FlatwormForm;
  /** Body width over length: a planarian's. */
  readonly width: number;
  /** How many proglottids are drawn: a tapeworm's. */
  readonly segments: number;
  /** Uterine branches each side in a full proglottid. */
  readonly branches: number;
  /** Hooks on the rostellum, all told, in two rows. */
  readonly hooks: number;
  /** A planarian cut in three, regrowing, 0 to 1; left out, whole. */
  readonly regrow?: number;
  readonly shed: number;
  readonly view: "whole" | "scolex";
  readonly facing: "right" | "left";
  readonly colors: FlatwormColors;
  readonly outline?: string;
  readonly squash: number;
}

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
  readonly pts: Vec[];
}

// ----- A planarian -----------------------------------------------------------------

/** The planarian's length: 2, from x -1 at its tail to 1 at its head. */
const LONG = 2;

/** Half its width along it, over its width, from the tail (0) to the head's tip (1): judged from its sources' words. */
const HALF: readonly Vec[] = [
  [0, 0],
  [0.03, 0.22],
  [0.1, 0.62],
  [0.25, 0.9],
  [0.5, 1],
  [0.72, 0.95],
  [0.82, 0.8],
  [0.86, 0.68],
  [0.89, 0.98],
  [0.905, 1.02],
  [0.92, 0.86],
  [0.97, 0.42],
  [0.99, 0.18],
  [1, 0],
];

function halfAt(s: number): number {
  const i = Math.max(
    1,
    HALF.findIndex(([x]) => x >= s),
  );
  const [x0, y0] = HALF[i - 1]!;
  const [x1, y1] = HALF[i]!;
  const t = clamp((s - x0) / (x1 - x0 || 1));
  return lerp(y0, y1, smoothstep(t));
}

/** Where its organs are, along it from the tail (0) to the head (1): judged from its sources' words. */
const AT = {
  eyes: 0.935,
  brain: 0.905,
  auricles: 0.905,
  /** The pharynx's root, ahead, where the gut's branches meet, and its free end. */
  root: 0.6,
  tip: 0.4,
  /** Where the gut's branch forward ends, and those back. */
  front: 0.86,
  back: 0.05,
} as const;

/** The pieces it is cut into: behind the pharynx, through it, ahead of it. */
const CUTS = [0.34, 0.66] as const;
const PIECES: readonly (readonly [number, number])[] = [
  [0, CUTS[0]],
  [CUTS[0], CUTS[1]],
  [CUTS[1], 1],
];
/** The room between the pieces, over the length. */
const APART = 0.14;

/** How long the new tissue grows out from a cut, toward a head and toward a tail, in the drawing's units: judged. */
const HEAD_CAP = 0.22;
const TAIL_CAP = 0.1;
/** The least a new head or tail is across, against the piece it grows from: judged. */
const BUD = 0.55;

/** How much of the new tissue goes to the head's or the tail's end, and how little to what lies between. */
const weight = (s: number): number => (s > 0.84 || s < 0.1 ? 1 : 0.2);
function weighed(s0: number, s1: number): number {
  let w = 0;
  const n = 24;
  for (let i = 0; i < n; i++) {
    w += weight(lerp(s0, s1, (i + 0.5) / n)) * ((s1 - s0) / n);
  }
  return w;
}

/**
 * One piece of a planarian, as cut and as it regrows. What it lacks grows
 * first in a small cap of new tissue at each cut, the blastema, and the
 * head and its eyes form in it; then the old tissue is remodeled until the
 * piece is a whole worm in proportion, smaller than the one it was cut from.
 */
interface Piece {
  /** What of the whole worm it was cut from, and what of a whole worm it is now. */
  readonly was: readonly [number, number];
  readonly is: readonly [number, number];
  /** Where it is placed, and how long it is. */
  readonly x0: number;
  readonly long: number;
  /** How much smaller than a whole worm it is across. */
  readonly scale: number;
  /** What of its length each cap of new tissue takes, before it is remodeled. */
  readonly caps: readonly [number, number];
  /** How far remodeled, 0 to 1. */
  readonly relax: number;
  /** How new the tissue grown is, 1 just grown and pale, 0 like the rest. */
  readonly fresh: number;
  readonly r: number;
}

function piecesOf(b: FlatwormBuild): Piece[] {
  if (b.regrow === undefined) {
    return [
      {
        was: [0, 1],
        is: [0, 1],
        x0: -LONG / 2,
        long: LONG,
        scale: 1,
        caps: [0, 0],
        relax: 1,
        fresh: 0,
        r: 1,
      },
    ];
  }
  const r = b.regrow;
  const grow = ramp(r, 0.05, 0.4);
  const relax = ramp(r, 0.45, 1);
  const room = PIECES.map(
    ([a, z]) =>
      (a > 0 ? TAIL_CAP : 0) + (z - a) * LONG + (z < 1 ? HEAD_CAP : 0),
  );
  const gaps = APART * LONG * (PIECES.length - 1);
  let x = -(room.reduce((s, l) => s + l, 0) + gaps) / 2;
  return PIECES.map(([a, z], k) => {
    // The old tissue stays where it was cut, as long as it was: a piece
    // does not feed as it regrows. The new grows out from each cut.
    const tail = a > 0 ? TAIL_CAP * grow : 0;
    const head = z < 1 ? HEAD_CAP * grow : 0;
    const x0 = x + (a > 0 ? TAIL_CAP : 0) - tail;
    const long = tail + (z - a) * LONG + head;
    x += room[k]! + APART * LONG;
    return {
      was: [a, z],
      is: [lerp(a, 0, grow), lerp(z, 1, grow)],
      x0,
      long,
      scale: lerp(1, long / LONG, relax),
      caps: [tail / long, head / long],
      relax,
      fresh: 1 - ramp(r, 0.6, 1),
      r,
    };
  });
}

/** How far along a piece, 0 to 1, a place `s` along a whole worm is drawn. */
function along(p: Piece, s: number): number {
  const [i0, i1] = p.is;
  const [w0, w1] = p.was;
  const [c0, c1] = p.caps;
  const even = (s - i0) / (i1 - i0);
  const capped =
    s < w0
      ? (c0 * weighed(i0, s)) / weighed(i0, w0)
      : s > w1
        ? 1 - c1 + (c1 * weighed(w1, s)) / weighed(w1, i1)
        : c0 + ((1 - c0 - c1) * (s - w0)) / (w1 - w0 || 1);
  return lerp(capped, even, p.relax);
}

/** How large a piece is drawn at `s` along it, against a whole worm. */
function sized(p: Piece, s: number): number {
  const h = 0.01;
  const a = clamp(s - h, p.is[0], p.is[1]);
  const z = clamp(s + h, p.is[0], p.is[1]);
  return ((along(p, z) - along(p, a)) / (z - a || 1)) * (p.long / LONG);
}

/** How large a new head (at `s` near 1) or tail grows, against a whole worm. */
const budSize = (p: Piece, s: number): number =>
  Math.min(p.scale, Math.max(sized(p, s), BUD * p.scale));

/** A place in a piece: `s` along a whole worm, `v` across it, -1 to 1. */
function inPiece(b: FlatwormBuild, p: Piece, s: number, v: number): Vec {
  const u = along(p, s);
  // New tissue narrows from the cut to the size of the head or tail it is growing.
  const out =
    s < p.was[0]
      ? (along(p, p.was[0]) - u) / (p.caps[0] || 1)
      : s > p.was[1]
        ? (u - along(p, p.was[1])) / (p.caps[1] || 1)
        : 0;
  const k =
    out > 0
      ? lerp(
          p.scale,
          budSize(p, s < p.was[0] ? 0.05 : AT.eyes),
          ramp(out, 0, 0.6),
        )
      : p.scale;
  return [p.x0 + u * p.long, v * halfAt(s) * (b.width / 2) * LONG * k];
}

/** A stretch of the whole worm's line, `[s, v]` points, within a piece. */
function within(p: Piece, line: readonly Vec[]): Vec[][] {
  const out: Vec[][] = [];
  let run: Vec[] = [];
  for (const q of line) {
    if (q[0] >= p.is[0] - 1e-9 && q[0] <= p.is[1] + 1e-9) {
      run.push(q);
    } else if (run.length > 0) {
      out.push(run);
      run = [];
    }
  }
  if (run.length > 1) {
    out.push(run);
  }
  return out.filter((l) => l.length > 1);
}

/**
 * How far a part from `s0` to `s1` has come back in a piece: 1 where it
 * was, and fading in from `from` in the new tissue: the eyes and brain in
 * the cap early, the pharynx once the piece is remodeled.
 */
function back(p: Piece, s0: number, s1: number, from: number): number {
  if (s0 >= p.was[0] && s1 <= p.was[1]) {
    return 1;
  }
  if (s0 < p.is[0] || s1 > p.is[1]) {
    return 0;
  }
  return ramp(p.r, from, from + 0.15);
}

function planarian(b: FlatwormBuild): Drawing {
  const c = b.colors;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const pts: Vec[] = [];
  const pieces = piecesOf(b);
  const cut = b.regrow !== undefined;
  const bodies: Vec[][] = [];
  const fresh: Vec[][] = [];
  const spots: [number, number, number][] = [];
  const gut: Vec[][] = [];
  const gutWidths: number[] = [];
  const cords: Vec[][] = [];
  const rungs: Vec[][] = [];
  const cells: [number, number, number][] = [];
  const newCells: [number, number, number][] = [];
  // Each part's drawing in every piece, under its one key.
  const bits = new Map<string, Element[]>();
  const add = (key: string, ...e: Element[]): void => {
    bits.set(key, [...(bits.get(key) ?? []), ...e]);
  };
  const N = 90;
  pieces.forEach((p, k) => {
    const S = (i: number): number => lerp(p.is[0], p.is[1], i / N);
    const loop: Vec[] = [
      ...Array.from({ length: N + 1 }, (_, i) => inPiece(b, p, S(i), -1)),
      ...Array.from({ length: N - 1 }, (_, i) =>
        inPiece(b, p, S(N - 1 - i), 1),
      ),
    ];
    bodies.push(loop);
    pts.push(...loop);
    // The new tissue at each cut, pale before its pigment comes.
    for (const [a, z] of [
      [p.is[0], p.was[0]],
      [p.was[1], p.is[1]],
    ] as const) {
      if (z - a > 1e-3 && p.fresh > 0.01) {
        const n = 20;
        const s = (i: number): number => lerp(a, z, i / n);
        fresh.push([
          ...Array.from({ length: n + 1 }, (_, i) => inPiece(b, p, s(i), -1)),
          ...Array.from({ length: n + 1 }, (_, i) =>
            inPiece(b, p, s(n - i), 1),
          ),
        ]);
        for (let i = 0; i < 14; i++) {
          const ss = lerp(a, z, hashed(i + 40 * k, 7));
          const v = lerp(-0.7, 0.7, hashed(i + 40 * k, 8));
          const [x, y] = inPiece(b, p, ss, v);
          newCells.push([x, y, 0.012 * p.scale]);
        }
      }
    }
    // Pigment spots over its back, and the stem cells, neoblasts, among its gut's branches.
    for (let i = 0; i < 160; i++) {
      const s = hashed(i, 1);
      const v = lerp(-0.85, 0.85, hashed(i, 2));
      if (s > p.is[0] && s < p.is[1] && Math.abs(v) < 0.92) {
        const [x, y] = inPiece(b, p, s, v * Math.min(1, halfAt(s) * 1.1));
        spots.push([x, y, (0.008 + 0.01 * hashed(i, 3)) * p.scale]);
      }
    }
    for (let i = 0; i < 70; i++) {
      const s = lerp(0.06, 0.88, hashed(i, 4));
      const v = lerp(-0.75, 0.75, hashed(i, 5));
      if (s > p.is[0] && s < p.is[1] && Math.abs(Math.abs(v) - 0.45) > 0.1) {
        const [x, y] = inPiece(b, p, s, v);
        cells.push([x, y, 0.009 * p.scale]);
      }
    }
    const P = (q: Vec): Vec => inPiece(b, p, q[0], q[1]);
    // The gut: a branch forward from the pharynx's root and two back,
    // either side of it, each with blind side branches to the edges.
    const trunk = (from: number, to: number, v: (s: number) => number): Vec[] =>
      Array.from({ length: 30 }, (_, i): Vec => {
        const s = lerp(from, to, i / 29);
        return [s, v(s)];
      });
    const branches: Vec[][] = [
      trunk(AT.root, AT.front, () => 0),
      ...[-1, 1].map((side) =>
        trunk(
          AT.root,
          AT.back,
          (s) => side * lerp(0.28, 0.5, ramp(s, 0.05, 0.3)),
        ),
      ),
    ];
    const caeca: Vec[][] = [];
    for (let i = 0; i < 9; i++) {
      const s = lerp(AT.root + 0.03, AT.front - 0.02, i / 8);
      for (const side of [-1, 1]) {
        caeca.push([
          [s, 0],
          [s + 0.012, side * 0.35],
          [s + 0.004, side * 0.62],
        ]);
      }
    }
    for (let i = 0; i < 14; i++) {
      const s = lerp(AT.root - 0.03, AT.back + 0.03, i / 13);
      for (const side of [-1, 1]) {
        const v0 =
          branches[side === -1 ? 1 : 2]!.find((q) => q[0] <= s)?.[1] ??
          side * 0.4;
        caeca.push([
          [s, v0],
          [s - 0.008, side * 0.66],
          [s + 0.004, side * 0.8],
        ]);
      }
    }
    for (const l of [...branches, ...caeca]) {
      for (const run of within(p, l)) {
        gut.push(run.map(P));
        gutWidths.push(p.scale);
      }
    }
    // The nerve cords, a ladder back from the brain.
    for (const side of [-1, 1]) {
      for (const run of within(
        p,
        trunk(AT.brain, 0.03, () => side * 0.5),
      )) {
        cords.push(run.map(P));
      }
    }
    for (let i = 0; i < 16; i++) {
      const s = lerp(AT.brain - 0.04, 0.06, i / 15);
      if (s > p.is[0] && s < p.is[1]) {
        rungs.push([P([s, -0.5]), P([s, 0.5])]);
      }
    }
    // The pharynx in its pocket, from its root back to its free end, which reaches the mouth.
    const ph = back(p, AT.tip, AT.root, 0.6);
    if (ph > 0.01) {
      const line = trunk(AT.root, AT.tip, () => 0).map(P);
      const w = (u: number): number =>
        lerp(0.26, 0.2, u) * halfAt(0.5) * (b.width / 2) * LONG * p.scale;
      const tube: Vec[] = [
        ...line.map(([x, y], i) => [x, y + w(i / 29)] as Vec),
        ...line.map(([x, y], i) => [x, y - w(i / 29)] as Vec).toReversed(),
      ];
      const pocket = tube.map(([x, y]): Vec => [x, y * 1.4]);
      add(
        "pharynx",
        soft([pocket], darker(c.body, 0.12), { opacity: 0.7 * ph }),
        soft([tube], c.pharynx, { opacity: ph }),
        strokes([line], darker(c.pharynx, 0.12), 0.006 * p.scale, {
          opacity: ph,
        }),
      );
      if (anchors["pharynx"] === undefined || k === 1) {
        anchors["pharynx"] = P([lerp(AT.root, AT.tip, 0.4), 0]);
        anchors["mouth"] = P([AT.tip + 0.01, 0]);
      }
    }
    // The brain under the eyes, and the eyespots, each a pigment cup in a
    // pale patch: drawn as large as the head they are in.
    const k0 = budSize(p, AT.eyes);
    const oval = (
      o: Vec,
      rx: number,
      ry: number,
      from = 0,
      to = 2 * Math.PI,
    ): Vec[] =>
      Array.from({ length: 16 }, (_, i) => {
        const t = lerp(from, to, i / 15);
        return [o[0] + rx * k0 * libm.cos(t), o[1] + ry * k0 * libm.sin(t)];
      });
    const br = back(p, AT.brain - 0.02, AT.brain + 0.02, 0.25);
    if (br > 0.01) {
      const lobes = [-1, 1].map((side) =>
        oval(P([AT.brain, side * 0.13]), 0.024, 0.016),
      );
      add("brain", soft(lobes, c.brain, { opacity: 0.85 * br }));
      anchors["brain"] ??= P([AT.brain, 0]);
    }
    const ey = back(p, AT.eyes - 0.012, AT.eyes + 0.012, 0.3);
    if (ey > 0.01) {
      const patch = [-1, 1].map((side) =>
        oval(P([AT.eyes, side * 0.3]), 0.018, 0.015),
      );
      // The cup opens forward and out, its pigment behind and within.
      const cups = [-1, 1].map((side) =>
        oval(
          P([AT.eyes - 0.002, side * 0.3]),
          0.01,
          0.008,
          0.35 * Math.PI,
          1.65 * Math.PI,
        ),
      );
      add(
        "eyespots",
        soft(patch, c.eyePatch, { opacity: ey }),
        soft(cups, c.eye, { opacity: ey }),
      );
      anchors["eyespots"] ??= P([AT.eyes, 0.3]);
    }
    const au = back(p, AT.auricles - 0.015, AT.auricles + 0.015, 0.3);
    if (au > 0.01) {
      const edge = [-1, 1].map((side) =>
        Array.from({ length: 9 }, (_, i): Vec => {
          const s = lerp(AT.auricles - 0.03, AT.auricles + 0.02, i / 8);
          return P([s, side * 0.93]);
        }),
      );
      add(
        "auricles",
        strokes(edge, lighter(c.body, 0.18), 0.02 * p.scale, {
          opacity: au,
        }),
      );
      anchors["auricles"] ??= P([AT.auricles, 0.9]);
    }
    if (k === 0 || !cut) {
      anchors["tail"] = P([p.is[0] + 0.02, 0]);
    }
    if (k === pieces.length - 1 || !cut) {
      anchors["head"] = P([Math.min(p.is[1], 0.97), 0]);
    }
  });
  const skin = c.body;
  els.push(
    ...part("body", [
      soft(bodies, skin, { key: "skin" }),
      rings(bodies, darker(skin, 0.22), 0.012),
    ]),
    ...part("spots", [dots(spots, c.spots, { opacity: 0.55 })]),
    ...(fresh.length === 0
      ? []
      : part(
          "blastema",
          [
            soft(fresh, c.blastema, { opacity: 0.85 }),
            dots(newCells, c.neoblasts),
          ],
          pieces[0]!.fresh,
        )),
    group({ key: "inside" }, [
      ...part("gut", [
        strokes(gut, c.gut, 0.02 * (gutWidths[0] ?? 1), { opacity: 0.85 }),
      ]),
      ...part("nerveCords", [
        strokes(cords, c.nerve, 0.01, { opacity: 0.75 }),
        strokes(rungs, c.nerve, 0.005, { opacity: 0.5 }),
      ]),
      ...part("neoblasts", [dots(cells, c.neoblasts, { opacity: 0.8 })]),
      ...(["pharynx", "brain"] as const).flatMap((k) =>
        bits.has(k) ? part(k, bits.get(k)!) : [],
      ),
    ]),
    ...(["auricles", "eyespots"] as const).flatMap((k) =>
      bits.has(k) ? part(k, bits.get(k)!) : [],
    ),
  );
  const p0 = pieces[cut ? 1 : 0]!;
  anchors["body"] = inPiece(b, p0, lerp(p0.is[0], p0.is[1], 0.35), 0.75);
  anchors["gut"] = inPiece(
    b,
    pieces.at(-1)!,
    Math.max(pieces.at(-1)!.is[0], 0.72),
    0,
  );
  anchors["nerveCords"] = inPiece(b, pieces[0]!, 0.15, 0.5);
  anchors["neoblasts"] =
    cells[0] === undefined ? anchors["body"] : [cells[0][0], cells[0][1]];
  anchors["spots"] =
    spots[0] === undefined ? anchors["body"] : [spots[0][0], spots[0][1]];
  if (fresh.length > 0) {
    const f = fresh[0]!;
    anchors["blastema"] = f[Math.floor(f.length / 4)]!;
  }
  return { els, anchors, pts };
}

// ----- A tapeworm ------------------------------------------------------------------

/** The scolex's width, and the neck's, in the drawing's units: judged, the scolex 1 to 2 mm (CDC). */
const SCOLEX = 0.075;
const NECK = 0.034;
const NECK_LONG = 0.12;
/** How wide a grown proglottid is. */
const WIDE = 0.16;
/** How long the one that breaks off goes before it is gone, over the chain's length. */
const DRIFT = 0.3;

/** A proglottid `t` of the way from the neck (0) to the end (1): its width, its length. */
function segmentAt(t: number): { w: number; l: number } {
  const w = lerp(NECK * 1.05, WIDE, smoothstep(clamp(t / 0.55)));
  // Wider than long while young, about square when mature, longer than wide when full (CDC).
  const l = w * lerp(0.22, 1.65, smoothstep(clamp((t - 0.05) / 0.85)));
  return { w, l };
}

export interface Segment {
  /** Its middle, along x, and its length and width. */
  readonly x: number;
  readonly l: number;
  readonly w: number;
  /** How far grown, 0 at the neck to 1 at the end. */
  readonly t: number;
  /** How far gone, 0 attached to 1 gone, for the one that breaks off. */
  readonly off: number;
}

export function chainOf(b: FlatwormBuild): {
  head: number;
  segs: Segment[];
} {
  const n = b.segments;
  const phase = cycle(b.shed).phase;
  const head = 1.45;
  let x = head - SCOLEX * 0.9 - NECK_LONG;
  const segs: Segment[] = [];
  // The newest is budding at the neck; each moves back one place a count.
  for (let k = 0; k <= n; k++) {
    const pos = k - 1 + phase;
    if (pos <= 0) {
      continue;
    }
    const t = clamp(pos / (n - 1), 0, 1.05);
    const { w, l } = segmentAt(Math.min(t, 1));
    const grown = pos < 1 ? smoothstep(pos) : 1;
    const len = l * grown;
    const last = pos > n - 1;
    const off = last ? phase : 0;
    const gap = last ? DRIFT * smoothstep(off) : 0;
    segs.push({
      x: x - len / 2 - gap,
      l: len,
      w: w * lerp(0.6, 1, grown),
      t,
      off,
    });
    x -= len;
  }
  return { head, segs };
}

function tapeworm(b: FlatwormBuild): Drawing {
  const c = b.colors;
  const anchors: Record<string, Vec> = {};
  const pts: Vec[] = [];
  const { head, segs } = chainOf(b);
  const outlines: Vec[][] = [];
  const offs: Vec[][] = [];
  // What is inside the attached segments, and inside the one breaking off.
  const inside = () => ({
    testes: [] as [number, number, number][],
    ovaries: [] as Vec[][],
    stems: [] as Vec[][],
    uteri: [] as Vec[][],
    eggs: [] as [number, number, number][],
    pores: [] as [number, number, number][],
  });
  const held = inside();
  const going = inside();
  const box = (s: Segment): Vec[] => {
    const [x0, x1] = [s.x - s.l / 2, s.x + s.l / 2];
    const h = s.w / 2;
    // A little narrower at its front, where it joins the one before.
    return [
      [x1, -h * 0.9],
      [x1 - s.l * 0.08, -h],
      [x0 + s.l * 0.06, -h],
      [x0, -h * 0.97],
      [x0, h * 0.97],
      [x0 + s.l * 0.06, h],
      [x1 - s.l * 0.08, h],
      [x1, h * 0.9],
    ];
  };
  segs.forEach((s, k) => {
    const loop = box(s);
    pts.push(...loop);
    (s.off > 0 ? offs : outlines).push(loop);
    const { testes, ovaries, stems, uteri, eggs, pores } =
      s.off > 0 ? going : held;
    // Which segment it is, the same as it moves back count by count.
    const id = k - Math.floor(b.shed);
    const mature = ramp(s.t, 0.18, 0.32) * (1 - ramp(s.t, 0.62, 0.78));
    const full = ramp(s.t, 0.62, 0.78);
    const h = s.w / 2;
    // The genital pore on one edge, its side by turns, irregularly.
    const side = hashed(id, 11) > 0.5 ? 1 : -1;
    if (s.t > 0.15) {
      pores.push([s.x + s.l * 0.08, side * h * 0.92, 0.006]);
    }
    if (mature > 0.02) {
      for (let i = 0; i < 26; i++) {
        const u = lerp(-0.4, 0.4, hashed(i + 40 * id, 21));
        const v = lerp(-0.75, 0.75, hashed(i + 40 * id, 22));
        if (Math.abs(v) > 0.12) {
          testes.push([s.x + u * s.l, v * h, 0.0075 * mature]);
        }
      }
      // The ovary in three lobes behind the middle.
      ovaries.push(
        ...[-1, 0, 1].map((j): Vec[] =>
          Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * 2 * Math.PI;
            return [
              s.x - s.l * 0.28 + 0.012 * mature * libm.cos(a),
              j * h * 0.32 + h * 0.16 * mature * libm.sin(a),
            ];
          }),
        ),
      );
      stems.push([
        [s.x - s.l * 0.38, 0],
        [s.x + s.l * 0.4, 0],
      ]);
    }
    if (full > 0.02) {
      // The uterus: a stem down the middle and side branches full of eggs.
      stems.push([
        [s.x - s.l * 0.42, 0],
        [s.x + s.l * 0.42, 0],
      ]);
      for (let i = 0; i < b.branches; i++) {
        const u = lerp(-0.36, 0.36, (i + 0.5) / b.branches);
        for (const sd of [-1, 1]) {
          const tip: Vec = [s.x + u * s.l - 0.015, sd * h * 0.78 * full];
          uteri.push([
            [s.x + u * s.l, 0],
            [s.x + u * s.l + 0.004, sd * h * 0.4 * full],
            tip,
          ]);
          for (let e = 0; e < 3; e++) {
            const f = (e + 1) / 3.5;
            eggs.push([
              lerp(s.x + u * s.l, tip[0], f),
              lerp(0, tip[1], f),
              0.0055 * full,
            ]);
          }
        }
      }
    }
  });
  // The scolex and the neck, and on the scolex its four suckers and the crown of hooks.
  const sc: Vec = [head - SCOLEX / 2, 0];
  const R = SCOLEX / 2;
  const scolex: Vec[] = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * 2 * Math.PI;
    return [sc[0] + R * 1.05 * libm.cos(a), R * libm.sin(a)];
  });
  const neckX = segs[0]?.x === undefined ? sc[0] - R : sc[0] - R * 0.6;
  const neck: Vec[] = [
    [neckX, -NECK / 2],
    [neckX - NECK_LONG - 0.01, -NECK / 2],
    [neckX - NECK_LONG - 0.01, NECK / 2],
    [neckX, NECK / 2],
  ];
  pts.push(...scolex, ...neck);
  const suckers: [number, number, number][] = [
    [sc[0] - R * 0.15, -R * 0.5, R * 0.3],
    [sc[0] - R * 0.15, R * 0.5, R * 0.3],
    [sc[0] - R * 0.65, -R * 0.82, R * 0.17],
    [sc[0] - R * 0.65, R * 0.82, R * 0.17],
  ];
  const crown: Vec = [sc[0] + R * 0.78, 0];
  const hooks: Vec[][] = Array.from(
    { length: Math.round(b.hooks / 2) },
    (_, i) => {
      const a = (i / Math.round(b.hooks / 2)) * 2 * Math.PI;
      const r0 = R * 0.12;
      const r1 = R * (i % 2 === 0 ? 0.3 : 0.22);
      return [
        [crown[0] + r0 * libm.cos(a) * 0.5, r0 * libm.sin(a)],
        [crown[0] + r1 * libm.cos(a) * 0.5, r1 * libm.sin(a)],
      ];
    },
  );
  const segEls = (loops: Vec[][]): Element[] => [
    soft(loops, c.segment),
    rings(loops, darker(c.segment, 0.22), 0.004),
  ];
  const els: Element[] = [
    ...part("neck", [
      soft([neck], c.segment),
      rings([neck], darker(c.segment, 0.22), 0.004),
    ]),
    ...part("proglottids", segEls(outlines)),
    ...part(
      "shedProglottid",
      [
        ...(offs.length === 0
          ? []
          : [
              ...segEls(offs),
              strokes(going.stems, c.uterus, 0.008),
              strokes(going.uteri, c.uterus, 0.009),
              dots(going.eggs, c.eggs),
              dots(going.pores, c.pore),
            ]),
      ],
      1 - ramp(segs.at(-1)?.off ?? 0, 0.6, 1),
    ),
    group({ key: "inside" }, [
      ...part("testes", [dots(held.testes, c.testes)]),
      ...part("ovary", [soft(held.ovaries, c.ovary, { opacity: 0.85 })]),
      ...part("uterus", [
        strokes(held.stems, c.uterus, 0.008),
        strokes(held.uteri, c.uterus, 0.009),
      ]),
      ...part("eggs", [dots(held.eggs, c.eggs)]),
      ...part("genitalPores", [dots(held.pores, c.pore)]),
    ]),
    ...part("scolex", [
      soft([scolex], lighter(c.segment, 0.02)),
      rings([scolex], darker(c.segment, 0.25), 0.004),
    ]),
    ...part("suckers", [
      dots(suckers, darker(c.segment, 0.1)),
      hoops(suckers, darker(c.segment, 0.35), 0.004),
    ]),
    ...part("rostellum", [
      dots([[crown[0], crown[1], R * 0.14]], darker(c.segment, 0.15)),
    ]),
    ...part("hooks", [strokes(hooks, c.eye, 0.003)]),
  ];
  // The segment nearest a stage, still attached.
  const at = (t: number): Segment | undefined =>
    segs
      .filter((s) => s.off === 0)
      .toSorted((a, z) => Math.abs(a.t - t) - Math.abs(z.t - t))[0];
  const young = at(0.12);
  const ripe = at(0.45);
  const fullS = at(0.92);
  anchors["scolex"] = sc;
  anchors["suckers"] = [suckers[1]![0], suckers[1]![1]];
  anchors["rostellum"] = crown;
  anchors["hooks"] = [crown[0], R * 0.25];
  anchors["neck"] = [neckX - NECK_LONG / 2, 0];
  anchors["proglottids"] = ripe === undefined ? sc : [ripe.x, ripe.w * 0.3];
  if (young !== undefined) {
    anchors["immature"] = [young.x, 0];
  }
  if (ripe !== undefined) {
    anchors["testes"] = [ripe.x + ripe.l * 0.2, ripe.w * 0.3];
    anchors["ovary"] = [ripe.x - ripe.l * 0.28, 0];
  }
  if (fullS !== undefined) {
    anchors["uterus"] = [fullS.x, fullS.w * 0.2];
    anchors["eggs"] = [fullS.x, -fullS.w * 0.3];
    anchors["gravid"] = [fullS.x, 0];
  }
  const p0 = at(0.55);
  if (p0 !== undefined) {
    const pore = held.pores.toSorted(
      (a, z) => Math.abs(a[0] - p0.x) - Math.abs(z[0] - p0.x),
    )[0];
    if (pore !== undefined) {
      anchors["genitalPores"] = [pore[0], pore[1]];
    }
  }
  const gone = segs.at(-1);
  if (gone !== undefined && gone.off > 0.05) {
    anchors["shedProglottid"] = [gone.x, 0];
  }
  anchors["head"] = sc;
  anchors["tail"] = [segs.filter((s) => s.off === 0).at(-1)?.x ?? 0, 0];
  return { els, anchors, pts };
}

/** The scolex up close, side on, holding to the gut's lining among its villi. */
function scolexClose(b: FlatwormBuild): Drawing {
  const c = b.colors;
  const anchors: Record<string, Vec> = {};
  const R = 0.42;
  const sc: Vec = [0.35, 0];
  // The head, a rounded knob, narrowing behind into the neck.
  const knob: Vec[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = lerp(-0.62 * Math.PI, 0.62 * Math.PI, i / 40);
    knob.push([sc[0] + R * libm.cos(a), R * libm.sin(a)]);
  }
  const neck: Vec[] = [
    [sc[0] - R * 0.65, R * 0.62],
    [sc[0] - R * 1.4, R * 0.36],
    [-1.25, R * 0.34],
    [-1.25, -R * 0.34],
    [sc[0] - R * 1.4, -R * 0.36],
    [sc[0] - R * 0.65, -R * 0.62],
  ];
  const head: Vec[] = [...knob, neck[0]!, neck[1]!, neck[4]!, neck[5]!];
  // The neck runs on under the head, so the two meet without a seam.
  const stalk: Vec[] = [
    ...Array.from({ length: 6 }, (_, i): Vec => [
      lerp(sc[0] - R * 0.9, -1.25, i / 5),
      R * 0.3,
    ]),
    ...Array.from({ length: 6 }, (_, i): Vec => [
      lerp(-1.25, sc[0] - R * 0.9, i / 5),
      -R * 0.3,
    ]),
  ];
  // Four suckers round it: two face the viewer, two at its sides.
  const suckers: [number, number, number][] = [
    [sc[0] - R * 0.05, R * 0.42, R * 0.27],
    [sc[0] - R * 0.05, -R * 0.42, R * 0.27],
  ];
  const sides: Vec[][] = [-1, 1].map((sd) =>
    Array.from({ length: 12 }, (_, i): Vec => {
      const a = lerp(0, 2 * Math.PI, i / 12);
      return [
        sc[0] - R * 0.15 + R * 0.08 * libm.cos(a),
        sd * R * 0.9 + R * 0.22 * libm.sin(a),
      ];
    }),
  );
  // The rostellum at its tip, with two rows of hooks, large and small, curved back.
  const tip: Vec = [sc[0] + R * 1.02, 0];
  const rostellum: Vec[] = Array.from({ length: 20 }, (_, i) => {
    const a = (i / 20) * 2 * Math.PI;
    return [tip[0] + R * 0.16 * libm.cos(a), R * 0.28 * libm.sin(a)];
  });
  // Seen from the side, half of each row: the large hooks in front, the
  // small ones between and behind them, each pointing out and curving back.
  const hooks: Vec[][] = [];
  const seen = Math.max(1, Math.round(b.hooks / 4));
  for (let row = 0; row < 2; row++) {
    const len = R * (row === 0 ? 0.3 : 0.2);
    const ring = R * (row === 0 ? 0.16 : 0.14);
    for (let i = 0; i < seen; i++) {
      const a = lerp(
        -0.42 * Math.PI,
        0.42 * Math.PI,
        (i + 0.25 + 0.5 * row) / seen,
      );
      const ca = libm.cos(a);
      const sa = libm.sin(a);
      const base: Vec = [tip[0] + ring * ca - R * 0.04 * row, R * 0.28 * sa];
      const out: Vec = [base[0] + len * ca * 0.7, base[1] + len * sa];
      const back: Vec = [
        out[0] - len * 0.35,
        out[1] + len * 0.25 * (sa >= 0 ? 1 : -1),
      ];
      hooks.push([base, out, back]);
    }
  }
  // The gut's lining, the head pushed in among its villi.
  // Its edges each drawn through many points, so the wall stays square.
  const edge = (a: Vec, z: Vec): Vec[] =>
    Array.from({ length: 8 }, (_, i): Vec => [
      lerp(a[0], z[0], i / 8),
      lerp(a[1], z[1], i / 8),
    ]);
  const wall: Vec[] = [
    ...edge([0.62, 1.0], [0.62, -1.0]),
    ...edge([0.62, -1.0], [1.4, -1.0]),
    ...edge([1.4, -1.0], [1.4, 1.0]),
    ...edge([1.4, 1.0], [0.62, 1.0]),
  ];
  const villi: Vec[][] = [];
  for (let i = 0; i < 9; i++) {
    const y = lerp(-0.92, 0.92, i / 8);
    if (Math.abs(y) < R * 0.75) {
      continue;
    }
    const base = 0.66;
    const reach = 0.3 + 0.06 * hashed(i, 31);
    villi.push(
      Array.from({ length: 14 }, (_, j): Vec => {
        const a = lerp(-Math.PI / 2, Math.PI / 2, j / 13);
        return [
          base - reach * libm.cos(a) * (j === 0 || j === 13 ? 0 : 1),
          y + 0.08 * libm.sin(a),
        ];
      }),
    );
  }
  const els: Element[] = [
    ...part("gutWall", [soft([wall], c.gutWall)]),
    ...part("villi", [
      soft(villi, c.villi),
      rings(villi, darker(c.villi, 0.15), 0.006),
    ]),
    ...part("neck", [
      soft([stalk], c.segment),
      rings([stalk], darker(c.segment, 0.25), 0.008),
    ]),
    ...part("scolex", [
      soft([head], lighter(c.segment, 0.02)),
      rings([head], darker(c.segment, 0.25), 0.008),
    ]),
    ...part("suckers", [
      dots(suckers, darker(c.segment, 0.12)),
      hoops(suckers, darker(c.segment, 0.35), 0.008),
      dots(
        suckers.map(
          ([x, y, r]) => [x, y, r * 0.45] as [number, number, number],
        ),
        darker(c.segment, 0.3),
      ),
      soft(sides, darker(c.segment, 0.14)),
    ]),
    ...part("rostellum", [soft([rostellum], darker(c.segment, 0.08))]),
    ...part("hooks", [strokes(hooks, c.eye, 0.012)]),
  ];
  anchors["scolex"] = [sc[0] - R * 0.45, -R * 0.62];
  anchors["suckers"] = [suckers[0]![0], suckers[0]![1]];
  anchors["rostellum"] = tip;
  anchors["hooks"] = hooks[seen - 1]![1]!;
  anchors["neck"] = [-0.8, 0];
  anchors["villi"] = villi[0]![6]!;
  anchors["gutWall"] = [1.25, -0.8];
  anchors["head"] = sc;
  return { els, anchors, pts: [...head, ...stalk, ...wall] };
}

// ----- Drawing ----------------------------------------------------------------------

export function drawFlatworm(b: FlatwormBuild): Drawing {
  if (b.form === "planarian") {
    return planarian(b);
  }
  return b.view === "scolex" ? scolexClose(b) : tapeworm(b);
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/** Its room: the same whatever it does, facing right. */
function boundsRight(
  b: FlatwormBuild,
): readonly [number, number, number, number] {
  const base = { ...b, facing: "right" as const, squash: 1, shed: 0 };
  const key = JSON.stringify({
    ...base,
    regrow: b.regrow === undefined ? null : 0,
    colors: null,
  });
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    const states: FlatwormBuild[] =
      b.regrow !== undefined
        ? [0, 0.25, 0.5, 0.75, 1].map((r) => ({ ...base, regrow: r }))
        : b.form === "tapeworm" && b.view === "whole"
          ? Array.from({ length: 12 }, (_, i) => ({ ...base, shed: i / 12 }))
          : [base];
    for (const s of states) {
      pts.push(...drawFlatworm(s).pts);
    }
    const pad = 0.06;
    box = [
      Math.min(...pts.map((p) => p[0])) - pad,
      Math.min(...pts.map((p) => p[1])) - pad,
      Math.max(...pts.map((p) => p[0])) + pad,
      Math.max(...pts.map((p) => p[1])) + pad,
    ];
    if (BOUNDS.size > 64) {
      BOUNDS.clear();
    }
    BOUNDS.set(key, box);
  }
  return box;
}

export function flatwormBounds(
  b: FlatwormBuild,
): readonly [number, number, number, number] {
  const box = boundsRight(b);
  return b.facing === "left" ? mirrored(box) : box;
}

const middleOf = (b: FlatwormBuild): number => {
  const [x0, , x1] = flatwormBounds(b);
  return (x0 + x1) / 2;
};

/** A place in the drawing facing right, where it is as it faces or turns. */
function turned(b: FlatwormBuild, [x, y]: Vec): Vec {
  const way = b.facing === "left" ? -1 : 1;
  const about = middleOf({ ...b, facing: "right" });
  return [middleOf(b) + way * b.squash * (x - about), y];
}

function figure(b: FlatwormBuild): Element[] {
  const { els } = drawFlatworm(b);
  const way = b.facing === "left" ? -1 : 1;
  return [
    group(
      {
        key: "scene",
        trueColor: true,
        scaleWidth: true,
        ...(way * b.squash === 1
          ? {}
          : {
              at: [turned(b, [0, 0])[0], 0] as Vec,
              scale: [way * b.squash, 1] as Vec,
            }),
      },
      lined(
        els,
        b.outline,
        ["body", "proglottids", "scolex", "neck"],
        ["skin"],
      ),
    ),
  ];
}

// ----- Props -------------------------------------------------------------------------

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(FLATWORM_FORMS).default("planarian"),
  /** A planarian's width over its length. */
  width: z.number().min(0.08).max(0.4).optional(),
  /** How many of a tapeworm's proglottids are drawn. */
  segments: z.number().int().min(8).max(40).optional(),
  /** The side branches of a full proglottid's uterus, each side. */
  branches: z.number().int().min(3).max(30).optional(),
  /** The hooks on a tapeworm's rostellum, all told; none on one without. */
  hooks: z.number().int().min(0).max(60).optional(),
  regrow: z.number().optional(),
  shed: z.number().default(0),
  view: z.enum(["whole", "scolex"]).default("whole"),
  facing: z.enum(["right", "left"]).default("right"),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof typeof PALETTE, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function refuse(p: Props): void {
  if (p.form === "tapeworm") {
    if (p.regrow !== undefined) {
      throw new RenderError(
        `"regrow" cuts a planarian in three and grows each piece whole; a tapeworm's chain grows from its neck instead: count its last segment breaking off with "shed", or give "form": "planarian"`,
        "regrow",
      );
    }
    if (p.width !== undefined) {
      throw new RenderError(
        `"width" is a planarian's, over its length; a tapeworm's segments grow to their own width: leave "width" out`,
        "width",
      );
    }
    if (p.view === "scolex" && p.shed !== 0) {
      throw new RenderError(
        `"view": "scolex" draws the head up close, holding on, and the segments that break off are at the far end: leave "shed" out, or the view`,
        "shed",
      );
    }
    return;
  }
  for (const [key, why] of [
    ["segments", "counts a tapeworm's proglottids"],
    ["branches", "counts the branches of a tapeworm's uterus"],
    ["hooks", "counts the hooks on a tapeworm's head"],
  ] as const) {
    if (p[key] !== undefined) {
      throw new RenderError(
        `"${key}" ${why}, and a planarian has none: leave "${key}" out, or give "form": "tapeworm"`,
        key,
      );
    }
  }
  if (p.shed !== 0) {
    throw new RenderError(
      `"shed" counts a tapeworm's last segment breaking off, and a planarian is one body: to cut it and see each piece grow whole, give "regrow" from 0 to 1, or give "form": "tapeworm"`,
      "shed",
    );
  }
  if (p.view !== "whole") {
    throw new RenderError(
      `"view": "scolex" draws a tapeworm's head up close, and a planarian has none: leave "view" out, or give "form": "tapeworm"`,
      "view",
    );
  }
  if (p.regrow !== undefined && (p.regrow < 0 || p.regrow > 1)) {
    throw new RenderError(
      `"regrow" goes from the worm just cut in three, 0, to three whole small worms, 1, not ${p.regrow}`,
      "regrow",
    );
  }
}

function buildOf(p: Props): FlatwormBuild {
  refuse(p);
  return {
    form: p.form,
    width: p.width ?? 0.16,
    segments: p.segments ?? 24,
    branches: p.branches ?? 9,
    hooks: p.hooks ?? 26,
    ...(p.regrow === undefined ? {} : { regrow: p.regrow }),
    shed: p.shed,
    view: p.view,
    facing: p.facing,
    colors: {
      ...PALETTE,
      ...Object.fromEntries(
        Object.entries(p.colors).flatMap(([k, v]) =>
          v === undefined ? [] : [[k, named(v, {})]],
        ),
      ),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    squash: 1,
  };
}

/** The build a flatworm's props make, for its tests. */
export const flatwormBuild = (given: Record<string, unknown>): FlatwormBuild =>
  buildOf(props.parse(given));

function buildIn(p: Props, ctx: RenderContext | undefined): FlatwormBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const { facing, squash } = turning(
    (was.from as Props).facing,
    p.facing,
    was.t,
  );
  return { ...buildOf({ ...p, facing }), squash };
}

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: FlatwormBuild): Record<string, string> {
  const here = drawnKeys(drawFlatworm(b).els);
  const out: Record<string, string> = {};
  if (b.form === "planarian" && !here.has("blastema")) {
    out["blastema"] =
      b.regrow === undefined
        ? `the new tissue grows where it is cut: give "regrow" from 0`
        : `by now the new tissue has its color: give "regrow" below 0.9`;
  }
  if (
    b.form === "tapeworm" &&
    b.view === "whole" &&
    !here.has("shedProglottid")
  ) {
    out["shedProglottid"] =
      `it breaks off as a count goes: give "shed" between whole numbers`;
  }
  return out;
}

export const Flatworm = component({
  describe:
    "A planarian regrows from pieces, or a tapeworm holds on by its head and sheds its segments, seen from above and through.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx): Element[] => figure(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    return Object.fromEntries(
      Object.entries(drawFlatworm(b).anchors).map(([k, v]) => [
        k,
        turned(b, v),
      ]),
    );
  },
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => flatwormBounds(buildOf(p)),
});
