/**
 * CellCycle: how a cell knows when to divide (notebooks/assets.md, "How a
 * cell knows when to divide"). On the left, one cell of the body, cut open,
 * its chromosomes shown one by one; on the right, the round it goes, with a
 * gate at each of its three checkpoints.
 *
 * `course` counts one round: the cell at rest, off the round, no growth
 * signal on it and the first gate shut; signals on its receptors, the gate
 * open and the cell growing; its DNA copied, a break in the copy, and the
 * second gate shut on it; the break mended and that gate open; its
 * chromosomes lined up, each held from both sides, and the third gate open;
 * two cells, each waiting at the first gate for a signal of its own. With
 * `stuck` the first gate can't shut, as in many cancers, and the cell goes
 * round with no signal.
 *
 * The cell is Cell's round one, dividing as it does there.
 */

import { cellBuild } from "./cell.ts";
import type { CellBuild } from "./cell-types.ts";
import { lined, parentColors, part, roundCell, stanceOf } from "./cell-draw.ts";
import {
  TAU,
  add,
  dist,
  dots,
  facets,
  hoops,
  mid,
  put,
  putAll,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { layoutOf, restLoop } from "./cell-layout.ts";
import { CHANGES } from "./cell-pack.ts";
import { component, z } from "./component.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `course` rests at. */
export const CYCLE_STEPS = [
  "at rest: no growth signal, and the first gate shut",
  "growth signals on its receptors: the first gate opens, and the cell grows",
  "its DNA copied, with a break in the copy: the second gate stays shut",
  "the break mended: the second gate opens",
  "its chromosomes lined up, each held from both sides: the third gate opens",
  "two cells, each waiting at the first gate for a signal of its own",
] as const;
const LAST = CYCLE_STEPS.length - 1;

export interface CycleBuild {
  readonly course: number;
  readonly stuck: boolean;
  readonly outline?: string | undefined;
}

export const HUE = {
  grow: "#5f8dac",
  copy: "#8a75bb",
  check: "#5f8dac",
  divide: "#bf7140",
  shut: "#cf4a36",
  open: "#43996a",
  post: "#6f6a72",
  idle: "#a39ea6",
  signal: "#efb53c",
  receptor: "#3f7fa3",
  relay: "#efb53c",
  stuck: CHANGES[0],
  body: "#f3d9bd",
  edge: "#b9735a",
  nucleus: "#a08ccb",
  /** Restated by the theme, so it is light on a deep stretch and dark on a pale one. */
  chevron: "ink",
} as const;

// ----- The round ------------------------------------------------------------------------------

/** The round's middle, its radius, and half its band. */
const ROUND: Vec = [3.4, -0.1];
const RADIUS = 1.94;
const BAND = 0.23;

/** Where each stage begins, in turns from the top, clockwise. Not to scale: dividing takes far less. */
export const STAGES = [
  { key: "grow", from: 0, to: 0.36, ways: [0.055, 0.205] },
  { key: "copy", from: 0.36, to: 0.6, ways: [0.44, 0.52] },
  { key: "check", from: 0.6, to: 0.8, ways: [0.64, 0.685] },
  { key: "divide", from: 0.8, to: 1, ways: [0.885] },
] as const;
/** Where each gate stands, and by it, where the cell waits and where it has gone through. */
export const GATES = [
  { key: "firstGate", at: 0.25, before: 0.17, past: 0.315 },
  { key: "secondGate", at: 0.79, before: 0.725, past: 0.845 },
  { key: "thirdGate", at: 0.915, before: 0.875, past: 0.965 },
] as const;
/** Off the round, where a cell at rest stays. */
const REST: Vec = add(ROUND, spoke([0, 0], RADIUS + 0.62, TAU / 4 - 0.1 * TAU));

const onRound = (u: number, out = 0): Vec =>
  spoke(ROUND, RADIUS + out, TAU / 4 - u * TAU);

/** A gate's door, from its post to the middle of the band, in half gates. */
const DOOR: readonly Vec[] = [
  [0, -0.1],
  [1, -0.1],
  [1, 0.1],
  [0, 0.1],
];

/** How far each gate is open. */
export function openAt(t: number, stuck: boolean): readonly number[] {
  return [
    stuck ? 1 : eased(t, 0.5, 0.72) * (1 - eased(t, 1.2, 1.45)),
    eased(t, 2.6, 2.8) * (1 - eased(t, 3.15, 3.4)),
    eased(t, 3.78, 3.9) * (1 - eased(t, 4.2, 4.4)),
  ];
}

/** How far the cell is stopped at each gate: at the first both before its round and after. */
const waits = (t: number, i: number): number =>
  [
    1 - eased(t, 1.2, 1.4) + eased(t, 4.7, 5),
    eased(t, 1.75, 1.95) * (1 - eased(t, 3.15, 3.4)),
    eased(t, 3.3, 3.55) * (1 - eased(t, 4.2, 4.4)),
  ][i]!;

/** Where the cell is on the round, in turns, from the top it set out from. */
export function turnAt(t: number): number {
  const [one, two, three] = GATES;
  const go = (a: number, b: number, from: number, to: number) =>
    (to - from) * eased(t, a, b);
  return (
    0.1 +
    go(0.35, 0.6, 0.1, one.before) +
    go(0.68, 1, one.before, one.past) +
    go(1.05, 1.95, one.past, two.before) +
    go(2.75, 3, two.before, two.past) +
    go(3.2, 3.6, two.past, three.before) +
    go(3.86, 4, three.before, three.past) +
    go(4.5, 5, three.past, 1.105)
  );
}
/** How far it is from its rest onto the round. */
const setsOut = (t: number, stuck: boolean): number =>
  stuck ? 1 : eased(t, 0.3, 0.55);

/** What the gate it is at says, from one count to another, and why. */
export const SAID = [
  { from: 0, to: 0.58, go: false, why: "no signal to grow" },
  { from: 0.58, to: 1.5, go: true, why: "signals to grow" },
  { from: 1.85, to: 2.62, go: false, why: "a break in the copy" },
  { from: 2.62, to: 3.25, go: true, why: "the break is mended" },
  { from: 3.4, to: 3.82, go: false, why: "not yet lined up" },
  { from: 3.82, to: 4.5, go: true, why: "held from both sides" },
  { from: 4.8, to: LAST + 1, go: false, why: "no signal yet" },
] as const;
/** With the first gate stuck, what it says in place of the first two and the last. */
export const STUCK_SAID = [
  { from: 0, to: 1.5, go: true, why: "with no signal" },
  ...SAID.slice(2, -1),
  { from: 4.8, to: LAST + 1, go: true, why: "with no signal, again" },
] as const;
/** The stages' names, inside the round. */
const NAMED = [
  { key: "growSaid", text: "grows", at: [0.9, 0.96] },
  { key: "copySaid", text: "copies its DNA", at: [0.02, -1.35] },
  { key: "checkSaid", text: "checks", at: [-1.04, -0.74] },
  { key: "divideSaid", text: "divides", at: [-0.58, 0.96] },
] as const;

// ----- The cell ---------------------------------------------------------------------------------

const CELL: Vec = [-2.75, 0];
/** Its radius as it is made; it has twice the room inside by the time it divides. */
const SMALL = 1.42;
export const sizeAt = (t: number): number =>
  SMALL * libm.cbrt(1 + 0.62 * eased(t, 0.6, 2) + 0.38 * eased(t, 2, 3.05));

/** How far the signals are on the receptors, and how far the DNA is copied. */
export const boundAt = (t: number, i = 0): number =>
  eased(t, 0.08 + 0.07 * i, 0.32 + 0.07 * i) *
  (1 - eased(t, 1.25 + 0.06 * i, 1.6 + 0.06 * i));
export const copiedAt = (t: number): number => {
  const [, s] = STAGES;
  return clamp((turnAt(t) - s.from) / (s.to - s.from));
};
export const mendedAt = (t: number): number => eased(t, 2.15, 2.55);
export const dividesAt = (t: number): number =>
  t <= 3
    ? 0
    : t <= 4
      ? lerp(0, 3, clamp((t - 3) / 0.78))
      : lerp(3, 6, clamp((t - 4) / 0.95));

/** Where each chromosome lies in the nucleus, in its radii, and how far it leans. */
const LAID = [
  [0.36, 0.37, 0.25],
  [-0.38, 0.38, -0.25],
  [-0.37, -0.38, 0.3],
  [0.55, -0.31, -0.3],
] as const;
/** A chromosome unwound: a line with a wave in it, its copy beside it. */
const COPY = 0.03;
/** Where along the second chromosome the changed gene is, with the gate stuck. */
const CHANGED = 14;
function threadOf(
  k: number,
  side: number,
  at: Vec,
  r: number,
  apart: (v: number) => number,
  /** -1 in the left of two cells, which is the right one mirrored. */
  hand = 1,
): Vec[] {
  const [x0, y0, lean] = LAID[k]!;
  const c = add(at, [x0 * r, y0 * r]);
  const long = r * 0.3;
  const wave = r * 0.08;
  return Array.from({ length: 25 }, (_, i): Vec => {
    const u = i / 12 - 1;
    const w = 4.2 * u + 1.9 * k;
    // The copy lies beside it, square to the line, so the two never cross.
    const slope = wave * 4.2 * libm.cos(w);
    const off =
      (side * apart((u + 1) / 2) * (r / 0.48)) / Math.hypot(slope, long);
    const p = put(
      [wave * libm.sin(w) + off * long, u * long - off * slope],
      c,
      lean,
    );
    return [at[0] + hand * (p[0] - at[0]), p[1]];
  });
}

function buildAt(t: number): CellBuild {
  const d = dividesAt(t);
  return {
    ...cellBuild({
      form: "round",
      divide: d,
      organelles: {
        chromosomes: d > 0 && d < 6 ? 4 : 0,
        cytoskeleton: 0,
        ribosomes: 0,
        roughER: 0,
        smoothER: 0,
        golgi: 0,
        lysosomes: 0,
        peroxisomes: 0,
        vesicles: 0,
        lipidDroplets: 0,
        mitochondria: 4,
      },
      sizes: { nucleus: 0.48, nucleolus: 0.05, chromosomes: 1 },
    }),
    unwound: {
      half: 0.0145,
      line: (k, side, at, r, copied) =>
        copied
          ? threadOf(k, side, at, r, () => COPY)
          : threadOf(k, 0, at, r, () => COPY, side),
    },
  };
}

/** Where a line out from `c` at an angle meets a loop round it. */
function outward(loop: readonly Vec[], c: Vec, a: number): Vec {
  const [ux, uy] = [libm.cos(a), libm.sin(a)];
  let far = 0;
  for (const [i, p] of loop.entries()) {
    const q = loop[(i + 1) % loop.length]!;
    const [px, py, dx, dy] = [
      p[0] - c[0],
      p[1] - c[1],
      q[0] - p[0],
      q[1] - p[1],
    ];
    const den = ux * dy - uy * dx;
    if (Math.abs(den) < 1e-9) {
      continue;
    }
    const s = (px * dy - py * dx) / den;
    const v = (px * uy - py * ux) / den;
    if (v >= 0 && v <= 1 && s > far) {
      far = s;
    }
  }
  return add(c, [ux * far, uy * far]);
}

/** Round the cell, where its receptors stand, degrees; the halves have them as mirrored. */
const RECEPTORS = [100, 132, 164, 196, 224] as const;
/** A receptor: a stem in the membrane, and a cup the signal fits. */
const STEM: readonly Vec[] = [
  [0, -0.13],
  [0, 0.12],
];
const CUP: readonly Vec[] = [
  [-0.125, 0.3],
  [-0.115, 0.18],
  [0, 0.115],
  [0.115, 0.18],
  [0.125, 0.3],
];
const HELD = 0.225;
const SIGNAL_R = 0.092;

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** A stretch of the round's band between two turns, less a hair at each end. */
function bandOf(from: number, to: number): Vec[] {
  const n = Math.ceil((to - from) * 80);
  const [a, b] = [from + 0.0035, to - 0.0035];
  const us = Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  return [
    ...us.map((u) => onRound(u, BAND)),
    ...us.toReversed().map((u) => onRound(u, -BAND)),
  ];
}

function drawing(b: CycleBuild): Drawing {
  const t = b.course;
  const pen = { cap: "round", join: "round" } as const;

  // ----- The cell.
  const built = buildAt(t);
  const L = layoutOf(built);
  const d = built.divide;
  const k = sizeAt(t);
  const inCell = (p: Vec): Vec => add(CELL, [p[0] * k, p[1] * k]);
  const body = roundCell(built);
  const stance = d > 0 ? stanceOf(built, d) : undefined;
  const loops = (stance?.loops ?? [restLoop(built)]).map((l) => l.map(inCell));
  const hues = parentColors(built.colors);
  const home = L.nucleus.at;
  const half = layoutOf(built, 0.5).nucleus;

  // ----- Its chromosomes, between divisions: Cell draws them as they part.
  const copied = copiedAt(t);
  const apart = (v: number): number => COPY * clamp((copied * 1.25 - v) / 0.25);
  const nuclei =
    d <= 0
      ? [{ at: home, r: L.nucleus.r, sides: [-1, 1] as const, hand: 1 }]
      : d >= 6
        ? [-1, 1].map((s) => ({
            at: [
              s * (stance!.x + stance!.kNow * half.at[0]),
              stance!.kNow * half.at[1],
            ] as Vec,
            r: L.nucleus.r * stance!.kNow,
            sides: [0] as const,
            hand: s,
          }))
        : [];
  // The break: a gap in one copy, until it is mended.
  const broken = d > 0 ? 0 : eased(copied, 0.86, 0.94) * (1 - mendedAt(t));
  const BROKEN = { k: 0, side: 1, at: 0.4, half: 0.075 } as const;
  const strandsOf = (kind: 0 | 1): Vec[][] =>
    nuclei.flatMap((n) =>
      [kind, kind + 2].flatMap((j) =>
        n.sides.flatMap((side) => {
          const line = threadOf(
            j,
            side,
            n.at,
            n.r,
            d > 0 ? () => 0 : apart,
            n.hand,
          );
          const gap =
            j === BROKEN.k && side === BROKEN.side ? BROKEN.half * broken : 0;
          return (
            gap > 0.004
              ? [
                  stretch(line, 0, BROKEN.at - gap),
                  stretch(line, BROKEN.at + gap, 1),
                ]
              : [line]
          ).map((l) => l.map(inCell));
        }),
      ),
    );
  const brokenAt = inCell(
    threadOf(BROKEN.k, BROKEN.side, home, L.nucleus.r, () => COPY)[10]!,
  );
  const checked = d > 0 ? 0 : eased(copied, 0.86, 0.96);

  // ----- Its receptors, on the one cell and then on both.
  const halves = stance !== undefined && stance.x > 0.02;
  const standing = (halves ? [-1, 1] : [-1]).flatMap((s) =>
    RECEPTORS.map((deg, i) => {
      const a = s < 0 ? (deg * TAU) / 360 : Math.PI - (deg * TAU) / 360;
      const c = inCell([s * (stance?.x ?? 0), 0]);
      const loop = loops.length > 1 && s > 0 ? loops[1]! : loops[0]!;
      return { at: outward(loop, c, a), turn: a - TAU / 4, i, s };
    }),
  );
  // Those of the right half come as it parts from the left.
  const shownRight = eased(d, 3.6, 5);
  const cups = (s: number) => standing.filter((f) => f.s === s);
  const signals = b.stuck
    ? []
    : cups(-1).flatMap((f) => {
        const on = boundAt(t, f.i);
        const was = t > 0.9;
        const away = add(
          f.at,
          spoke(
            [0, 0],
            was ? 0.95 : 1.15,
            f.turn + TAU / 4 + (was ? 0.3 : -0.25),
          ),
        );
        const p = mid(away, put([0, HELD], f.at, f.turn), on);
        const there = was ? clamp(on * 2.5) : eased(t, 0.03, 0.12);
        return there < 0.03 ? [] : [[...p, SIGNAL_R * there] as const];
      });
  const bound = signals.length === 0 ? 0 : boundAt(t, RECEPTORS.length - 1);
  // The word passed on: dots from the receptors to the nucleus.
  const relays =
    bound < 0.02 || t > 1.6
      ? []
      : cups(-1)
          .filter((f) => f.i < 3)
          .flatMap((f) => {
            const from = add(f.at, spoke([0, 0], -0.24, f.turn + TAU / 4));
            const c = inCell(home);
            const far = dist(from, c);
            const to = mid(c, from, (L.nucleus.r * k + 0.1) / far);
            return Array.from({ length: 4 }, (_, j) => {
              const u = j / 3;
              const p = mid(from, to, u);
              const r = 0.036 * clamp(bound * 4 - 3 * u);
              return [...p, r] as const;
            }).filter((p) => p[2] > 0.004);
          });

  const onIt = b.stuck ? 0 : eased(t, 0.22, 0.3) * (1 - eased(t, 1.2, 1.28));
  const empty = b.stuck
    ? 1 - eased(t, 1.2, 1.3) + eased(t, 4.92, 5)
    : 1 - eased(t, 0.08, 0.16) + eased(t, 4.92, 5);

  // ----- The round, and the cell on it.
  const open = openAt(t, b.stuck);
  const u = turnAt(t);
  const lit = STAGES.map(({ from, to }, i) => {
    const w = u >= 1 ? u - 1 : u;
    const edge = 0.02;
    const inside =
      clamp((w - from + edge) / (2 * edge)) *
      clamp((to + edge - w) / (2 * edge));
    // The last stage and the first meet at the top.
    return i === 3 && u >= 1
      ? clamp((1 + edge - u) / edge) * 0.5
      : i === 0 && u > 0.9
        ? clamp((u - 1 + edge) / (2 * edge))
        : inside;
  });
  const out = setsOut(t, b.stuck);
  const two = eased(t, 4.78, 5);
  const markers: Vec[] =
    two > 0.02
      ? [onRound(u + 0.055 * two), onRound(u - 0.055 * two)]
      : [mid(REST, onRound(u), out)];
  const markR =
    0.21 * lerp(0.86, 1.06, clamp((k - SMALL) / 0.37)) * lerp(1, 0.86, two);
  const gate = (i: number): { doors: Vec[][]; posts: Vec[] } => {
    const g = GATES[i]!;
    const at = TAU / 4 - g.at * TAU;
    const half = BAND + 0.15;
    const swing = 1.35 * open[i]!;
    return {
      doors: [-1, 1].map((s) => {
        const hinge = spoke(ROUND, RADIUS + s * half, at);
        // A door from its post to the middle of the band, swung on, the way the cell goes.
        const way = at + (s > 0 ? Math.PI : 0) + s * swing;
        return putAll(
          DOOR.map(([x, y]): Vec => [x * half, y]),
          hinge,
          way,
        );
      }),
      posts: [-1, 1].map((s) => spoke(ROUND, RADIUS + s * half, at)),
    };
  };
  const gates = GATES.map((g, i) => ({
    key: g.key,
    open: open[i]!,
    ...gate(i),
  }));

  const membrane = outward(
    loops[0]!,
    inCell([-(stance?.x ?? 0), 0]),
    (290 * TAU) / 360,
  );
  const nucleusAt = nuclei[0] === undefined ? undefined : inCell(nuclei[0].at);
  return {
    els: [
      // The receptors' stems go into the membrane, so they lie under it.
      ...part("cell", [
        group({ key: "drawn", at: CELL, scale: [k, k] }, body.els),
      ]),
      ...(nuclei.length === 0
        ? []
        : part("dna", [
            strokes(strandsOf(0), hues.one, 0.029 * k, { key: "one", ...pen }),
            strokes(strandsOf(1), hues.two, 0.029 * k, { key: "two", ...pen }),
          ])),
      ...(!b.stuck || nuclei.length === 0
        ? []
        : part("change", [
            dots(
              nuclei.flatMap((n) =>
                n.sides.map((side) => {
                  const line = threadOf(
                    1,
                    side,
                    n.at,
                    n.r,
                    d > 0 ? () => 0 : apart,
                    n.hand,
                  );
                  return [...inCell(line[CHANGED]!), 0.075] as const;
                }),
              ),
              HUE.stuck,
            ),
          ])),
      ...(checked < 0.02 || t > 3
        ? []
        : part(
            "break",
            [
              hoops(
                [[...brokenAt, 0.21]],
                mendedAt(t) > 0.9 ? HUE.open : HUE.shut,
                0.055,
              ),
            ],
            checked * (1 - eased(t, 3, 3.1)),
          )),
      ...[-1, 1].flatMap((s) =>
        cups(s).length === 0
          ? []
          : part(
              s < 0 ? "receptors" : "otherReceptors",
              [
                strokes(
                  cups(s).flatMap((f) =>
                    [STEM, CUP].map((l) => putAll([...l], f.at, f.turn)),
                  ),
                  HUE.receptor,
                  0.062,
                  pen,
                ),
              ],
              s < 0 ? 1 : shownRight,
            ),
      ),
      ...(relays.length === 0 ? [] : part("relay", [dots(relays, HUE.relay)])),
      ...(signals.length === 0
        ? []
        : part("signals", [dots(signals, HUE.signal)])),
      // ----- The round.
      ...part("rest", [
        hoops([[...REST, 0.29]], HUE.post, 0.035, { opacity: 0.8 }),
        strokes(
          [
            [
              add(REST, spoke([0, 0], 0.29, Math.PI + TAU / 4 - 0.1 * TAU)),
              onRound(0.1, BAND + 0.02),
            ],
          ],
          HUE.post,
          0.035,
          { opacity: 0.8, key: "way" },
        ),
      ]),
      ...STAGES.flatMap((s, i) =>
        part(s.key, [
          facets([bandOf(s.from, s.to)], HUE[s.key], {
            key: "band",
            opacity: lerp(0.42, 1, lit[i]!),
          }),
          strokes(
            s.ways.map((v) => {
              return [
                onRound(v - 0.008, 0.075),
                onRound(v + 0.008),
                onRound(v - 0.008, -0.075),
              ];
            }),
            HUE.chevron,
            0.035,
            { key: "way", trueColor: false, cap: "round", join: "round" },
          ),
        ]),
      ),
      ...gates.flatMap((g, i) =>
        part(g.key, [
          facets(
            g.doors,
            i === 0 && b.stuck
              ? HUE.stuck
              : mix(
                  mix(HUE.idle, HUE.shut, waits(t, i)),
                  HUE.open,
                  clamp(g.open * 3),
                ),
            { key: "doors" },
          ),
          dots(
            g.posts.map((p) => [...p, 0.115] as const),
            HUE.post,
            { key: "posts" },
          ),
        ]),
      ),
      ...[
        { text: "empty receptors", there: empty, to: 0.12 },
        { text: "growth signals", there: onIt, to: HELD },
      ].flatMap(({ text, there, to }) =>
        part(
          "receptorSaid",
          [
            strokes(
              [
                [
                  [-4.75, 2.1],
                  put([0, to], cups(-1)[1]!.at, cups(-1)[1]!.turn),
                ],
              ],
              AXIS,
              0.03,
              { key: "leader" },
            ),
            word("line0", text, [-4.8, 2.2], 0.28),
          ],
          there,
        ),
      ),
      group({ key: "restSaid", opacity: lerp(1, 0.88, out) }, [
        word("line0", "at rest", add(REST, [0, 0.45]), 0.25),
      ]),
      ...NAMED.map(({ key, text, at }, i) =>
        group({ key, opacity: lerp(0.88, 1, lit[i]!) }, [
          word("line0", text, add(ROUND, at as Vec), 0.25),
        ]),
      ),
      ...(b.stuck ? STUCK_SAID : SAID).flatMap((v) => {
        const there =
          (v.from === 0 ? 1 : eased(t, v.from, v.from + 0.08)) *
          (1 - eased(t, v.to - 0.06, v.to));
        return there < 0.03
          ? []
          : part(
              "verdict",
              [
                word(
                  "line0",
                  v.go ? "Go" : "Stop",
                  add(ROUND, [0, 0.16]),
                  0.56,
                  "center",
                  v.go ? HUE.open : HUE.shut,
                ),
                word("line1", v.why, add(ROUND, [0, -0.24]), 0.25),
              ],
              there,
            );
      }),
      ...part("place", [
        dots(
          markers.map((p) => [...p, markR] as const),
          HUE.body,
          { key: "bodies" },
        ),
        hoops(
          markers.map((p) => [...p, markR] as const),
          HUE.edge,
          0.035,
          { key: "membranes" },
        ),
        dots(
          markers.map((p) => [...p, markR * 0.42] as const),
          HUE.nucleus,
          { key: "nuclei" },
        ),
      ]),
    ],
    anchors: {
      cell: membrane,
      ...(nucleusAt === undefined ? {} : { nucleus: nucleusAt }),
      place: markers[0]!,
      ...Object.fromEntries(
        GATES.map((g) => [g.key, onRound(g.at, BAND + 0.13)]),
      ),
      ...Object.fromEntries(
        STAGES.map((s) => [s.key, onRound((s.from + s.to) / 2, -0.218)]),
      ),
      rest: add(REST, spoke([0, 0], 0.29, TAU / 8)),
      receptors: put([0, 0.1], cups(-1)[2]!.at, cups(-1)[2]!.turn),
      ...(signals[2] === undefined
        ? {}
        : { signals: [signals[2][0], signals[2][1]] as Vec }),
      ...(checked > 0.5 && t < 3.05
        ? { break: add(brokenAt, spoke([0, 0], 0.21, TAU / 8)) }
        : {}),
      ...(b.stuck && nuclei[0] !== undefined
        ? {
            change: inCell(
              threadOf(1, 0, nuclei[0].at, nuclei[0].r, apart, nuclei[0].hand)[
                CHANGED
              ]!,
            ),
          }
        : {}),
    },
  };
}

// ----- The component --------------------------------------------------------------------------------

const props = z.object({
  /** A process by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 1 growth signals, 2 the DNA copied with a break in it, 3 it mended, 4 the chromosomes lined up, 5 two cells. */
  course: z.number().default(0),
  /** The first gate can't shut, as in many cancers: it goes round with no signal. */
  stuck: z.boolean().default(false),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): CycleBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts one round of a cell's cycle, from 0, a cell at rest, to ${LAST}, two cells, and not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    stuck: p.stuck,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const cycleBuild = (given: Record<string, unknown>): CycleBuild =>
  buildOf(props.parse(given));
export const drawCycle = (b: CycleBuild): Element[] => drawing(b).els;
export const cycleAnchors = (b: CycleBuild): Readonly<Record<string, Vec>> =>
  drawing(b).anchors;

function absentOf(b: CycleBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const why: Readonly<Record<string, string>> = {
    signals: b.stuck
      ? `with "stuck" no growth signal comes, and the cell goes round all the same`
      : `the growth signals are on it at "course" 1, and leave by 1.8`,
    relay: b.stuck
      ? `with "stuck" no growth signal comes, so nothing is passed on`
      : `the signals are passed on to the nucleus at "course" 1`,
    dna: `its DNA is wound up as it divides: name "chromosomes" there, and "dna" at "course" 3 or 5`,
    chromosomes: `its DNA is wound up only as it divides, at "course" 4: name "dna"`,
    spindle: `the spindle is there at "course" 4, as it divides`,
    nucleus: `the nucleus comes apart as the cell divides: it is there to "course" 3, and in each cell at 5`,
    break: `the copy's break is there at "course" 2, and mended by 3`,
    otherReceptors: `there is one cell until "course" 5`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const CellCycle = component({
  describe:
    "How a cell knows when to divide: a cell and the round it goes, with three gates. Growth signals open the first; its copied DNA is checked at the second, and its chromosomes at the third.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "cellCycle", trueColor: true, scaleWidth: true },
        lined(drawCycle(b), b.outline, ["cell", "place"], ["bilayer"]),
      ),
    ];
  },
  anchors: (p: Props) => cycleAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => [-6, -2.6, 6, 2.6] as const,
});
