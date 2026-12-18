/**
 * A malaria parasite's life in the blood (plasmodium.ts): into a red
 * cell, growing on its hemoglobin, divided into many, and out again.
 *
 * Everything is to one scale, and the red cell, 7.5 micrometers across,
 * is 2 units. It is seen face on and through, as on a slide.
 */

import type { Element } from "./draw.ts";
import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  DEG,
  TAU,
  add,
  darker,
  dist,
  dots,
  inside,
  lighter,
  mid,
  parted,
  putAll,
  ramp,
  rings,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import { hashed } from "./plant-geom.ts";

/** What is true at each whole number of the count. */
export const STEPS = [
  "a merozoite in the blood, among red cells",
  "it holds a red cell, its narrow end to it",
  "it is in the cell, a ring in a vacuole of the cell's own membrane",
  "a trophozoite, grown on the cell's hemoglobin, with dark crystals of what it can't use",
  "a schizont, divided into 16 merozoites, filling the cell",
  "the cell has burst, and the merozoites hold the next ones",
] as const;
export const LAST = STEPS.length - 1;

export const PAINTED = [
  "redCell",
  "face",
  "hemoglobin",
  "vacuole",
  "parasite",
  "nuclei",
  "rhoptries",
  "foodVacuole",
  "hemozoin",
] as const;
export type MalariaColors = Readonly<Record<(typeof PAINTED)[number], string>>;

export interface MalariaBuild {
  readonly at: number;
  readonly colors: MalariaColors;
}

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** Micrometers to the drawing's units. */
export const UM = 2 / 7.5;
/** The other red cells, to either side of the one entered. */
export const OTHERS: readonly Vec[] = [
  [2.2, 0.5],
  [-2.15, -0.55],
];
const SKIN = 0.045;

/** A merozoite is 1.5 micrometers long and 1 across. */
const LONG = 1.5 * UM;
const WIDE = 1 * UM;
export const MANY = 16;

/** A merozoite's outline, its narrow end along x. */
const PEAR: readonly Vec[] = Array.from({ length: 40 }, (_, i): Vec => {
  const a = (i / 40) * TAU;
  const x = libm.cos(a);
  // Broad behind, and drawn in to a blunt point in front.
  const y = libm.sin(a) * (1.03 - 0.3 * x - 0.14 * x * x);
  return [(x * LONG) / 2, (y * WIDE) / 2];
});

export interface Mero {
  readonly at: Vec;
  readonly turn: number;
}

// ----- Getting in -----------------------------------------------------------------

const ENTRY = 128 * DEG;
const START: Mero = { at: [-1.16, 1.48], turn: 12 * DEG };
/** Touching a cell whose middle is `c`, at `a` round it, its end to it. */
const holding = (c: Vec, a: number): Mero => ({
  at: spoke(c, 1 + LONG / 2 - 0.012, a),
  turn: a + Math.PI,
});

/** Where the one that goes in is, until it has rounded up inside. */
export function enteringAt(t: number): Mero {
  const on = holding([0, 0], ENTRY);
  const near = ramp(t, 0.08, 0.92);
  const went = ramp(t, 1.06, 1.62);
  const at = mid(START.at, on.at, near);
  return {
    at: mid(at, spoke([0, 0], 0.66, ENTRY), went),
    turn: lerp(START.turn, on.turn - TAU, ramp(t, 0.25, 0.9)),
  };
}

/** A loop with a shape pushed into it from outside, held a little off it. */
function pushed(loop: readonly Vec[], shape: readonly Vec[]): Vec[] {
  const n = loop.length;
  const hit = loop.map((p) => inside(shape, p));
  const first = hit.findIndex((h, i) => h && !hit[(i + n - 1) % n]!);
  if (first < 0) {
    return [...loop];
  }
  let m = 0;
  while (hit[(first + m) % n]!) {
    m++;
  }
  const within = shape.map((p) => inside(loop, p));
  const k = shape.length;
  const from = within.findIndex((h, i) => h && !within[(i + k - 1) % k]!);
  let w = 0;
  while (from >= 0 && w < k && within[(from + w) % k]!) {
    w++;
  }
  return [
    ...Array.from({ length: n - m }, (_, i) => loop[(first + m + i) % n]!),
    ...Array.from({ length: w }, (_, i) => shape[(from + w - 1 - i + k) % k]!),
  ];
}

// ----- Growing ----------------------------------------------------------------------

export interface Grown {
  readonly at: Vec;
  readonly r: number;
  /** 0 a merozoite still, 1 rounded up. */
  readonly round: number;
}

/** The parasite in the cell, from its ring to its schizont. */
export function grownAt(t: number): Grown {
  const round = ramp(t, 1.55, 1.95);
  const settled = mid(enteringAt(1.62).at, [-0.3, 0.26], ramp(t, 1.6, 1.97));
  const at = mid(
    mid(settled, [-0.14, 0.1], ramp(t, 2.05, 2.95)),
    [0, 0],
    ramp(t, 3.05, 3.8),
  );
  // 2 micrometers across, then 4.2, then 6.
  const r =
    UM *
    (lerp(0.6, 1, round) +
      1.1 * ramp(t, 2.05, 2.95) +
      0.9 * ramp(t, 3.05, 3.75));
  return { at, r, round };
}

/** Where the 16 lie in it, in order round it, so each half is together. */
const SEATS: readonly Mero[] = [
  ...Array.from({ length: 12 }, (_, i): Mero => {
    const a = (i / 12) * TAU + 0.13;
    return { at: spoke([0, 0], 0.6, a), turn: a };
  }),
  ...Array.from({ length: 4 }, (_, i): Mero => {
    const a = (i / 4) * TAU + 0.39;
    return { at: spoke([0, 0], 0.25, a), turn: a };
  }),
].toSorted(
  (p, q) =>
    ((libm.atan2(p.at[1], p.at[0]) + TAU) % TAU) -
    ((libm.atan2(q.at[1], q.at[0]) + TAU) % TAU),
);

/** Where each goes once it is out: some to the next cells, the rest loose. */
const OUT: readonly Mero[] = [
  holding(OTHERS[0]!, 172 * DEG),
  holding(OTHERS[0]!, 134 * DEG),
  { at: [0.6, 0.62], turn: 0.5 },
  holding(OTHERS[0]!, 100 * DEG),
  { at: [0.86, 1.22], turn: 1.3 },
  { at: [0.62, 1.66], turn: 2.6 },
  { at: [0.2, 1.12], turn: -0.6 },
  { at: [-0.12, 1.6], turn: 0.9 },
  { at: [-0.5, 1.2], turn: 2.1 },
  { at: [-0.95, 1.62], turn: 3.4 },
  { at: [-1.5, 1.3], turn: 2.7 },
  holding(OTHERS[1]!, 108 * DEG),
  holding(OTHERS[1]!, 76 * DEG),
  { at: [-0.7, 0.62], turn: 4 },
  holding(OTHERS[1]!, 44 * DEG),
  { at: [0.02, 0.36], turn: 1.9 },
];

/** The opening it bursts by, at the top, as half an angle of the cell's edge. */
export const openAt = (t: number): number => 100 * DEG * ramp(t, 4.14, 4.62);

/** The merozoites made in it, once they are parted from each other. */
export function madeAt(t: number): Mero[] {
  return SEATS.map((s, i) => {
    const o = OUT[i]!;
    const late = 0.14 * (1 - (s.at[1] + 0.8) / 1.6);
    const u = ramp(t, 4.2 + late, 4.82 + late);
    // Out by the opening, then each its own way.
    const by: Vec = [0.45 * s.at[0] + 0.22 * o.at[0], 1.05];
    const p = mid(mid(s.at, by, u), mid(by, o.at, u), u);
    const d = ((((o.turn - s.turn) / TAU + 0.5) % 1) + 1) % 1;
    return { at: p, turn: s.turn + (d - 0.5) * TAU * u };
  });
}

// ----- Marks --------------------------------------------------------------------------

const HEME: readonly Vec[] = Array.from({ length: 900 }, (_, i): Vec =>
  spoke([0, 0], 0.9 * Math.sqrt(hashed(i, 51)), TAU * hashed(i, 52)),
).reduce<Vec[]>(
  (kept, p) =>
    kept.length < 120 && kept.every((q) => dist(p, q) > 0.085)
      ? [...kept, p]
      : kept,
  [],
);

const CRYSTALS: readonly { readonly at: Vec; readonly turn: number }[] =
  Array.from({ length: 13 }, (_, i) => ({
    at: spoke([0, 0], 0.78 * Math.sqrt((i + 0.4) / 13), i * 2.4),
    turn: 3 * hashed(i, 61),
  }));

const circle = (c: Vec, r: number, n = 60): Vec[] =>
  Array.from({ length: n }, (_, i) => spoke(c, r, (i / n) * TAU));

/** The burst cell's edge: what is left below the opening, its lips curled out. */
function lips(open: number): Vec[] {
  const from = Math.PI / 2 + open;
  const to = Math.PI / 2 + TAU - open;
  const curl = Math.min(1, open / 0.9);
  const arc = Array.from({ length: 61 }, (_, i) =>
    spoke([0, 0], 1, lerp(from, to, i / 60)),
  );
  const roll = (a: number, way: 1 | -1): Vec[] => {
    const r = 0.07 * curl;
    const c = spoke([0, 0], 1 + r, a);
    // From where it touches the edge, out and back over it.
    return Array.from({ length: 10 }, (_, i) =>
      spoke(c, r * (1 - 0.035 * i), a + Math.PI + way * ((i + 1) / 10) * 4.6),
    );
  };
  return curl < 0.02
    ? arc
    : [...roll(from, 1).toReversed(), ...arc, ...roll(to, -1)];
}

export function drawMalaria(b: MalariaBuild): Drawing {
  const c = b.colors;
  const t = b.at;
  const pen = { cap: "round", join: "round" } as const;
  const g = grownAt(t);
  const before = t < 1.62;
  const eaten = 0.75 * ramp(t, 2.1, 3.9);
  const open = openAt(t);
  const left = 1 - ramp(t, 4.16, 4.4);

  // ----- The cell it is in, and the vacuole it comes in with.
  const one = enteringAt(t);
  const body = putAll(PEAR, one.at, one.turn);
  const wrap = putAll(PEAR, one.at, one.turn, 1.16);
  const edge = circle([0, 0], 1, 260);
  const closed = wrap.every((p) => inside(edge, p));
  const cell = t < 1.04 || closed || !before ? edge : pushed(edge, wrap);
  const split = ramp(t, 3.62, 3.95);
  const loosed = ramp(t, 4.02, 4.16);
  const gap = lerp(0.028, 0.02, split);
  const rounded = mid2(
    body.map((p) => add(p, [g.at[0] - one.at[0], g.at[1] - one.at[1]])),
    putAll(
      roundOutline(g.r, g.r, 1.2 * ramp(t, 2.1, 2.9) * (1 - split), 40),
      g.at,
      one.turn,
    ),
    g.round,
  );
  const sac =
    before && !closed ? [] : before ? [wrap] : [swollen(rounded, g.at, gap)];

  // ----- The red cells: a face paler in the middle, and what fills them.
  const others = OTHERS.map((o) => circle(o, 1));
  const bare = ramp(t, 2.1, 3.2);
  const pale = mix(c.face, "#ffffff", 0.42 * eaten);
  const face = (at: Vec, k: number, color: string): Element[] =>
    [0.62, 0.48, 0.34].map((r, i) =>
      soft(
        [circle(at, r, 24)],
        mix(color, lighter(color, 0.055), ((i + 1) / 3) * k),
      ),
    );
  const heme = (
    at: Vec,
    of: (p: Vec, i: number) => number,
  ): [number, number, number][] =>
    HEME.flatMap((p, i): [number, number, number][] => {
      const r = 0.0135 * of(p, i);
      return r < 0.001 ? [] : [[at[0] + p[0], at[1] + p[1], r]];
    });
  const clear = (p: Vec): number =>
    before
      ? inside(wrap, p)
        ? 0
        : 1
      : clamp((dist(p, g.at) - g.r - 0.035) / 0.03);

  // ----- In it: one nucleus, then two, then sixteen.
  const ringed = ramp(t, 1.7, 1.97) * (1 - ramp(t, 2.1, 2.6));
  const parting = clamp((t - 3.04) / 0.66);
  const lone = mid(
    add(g.at, spoke([0, 0], 0.74 * g.r, 48 * DEG)),
    add(g.at, [0.24, 0.12]),
    ramp(t, 2.1, 2.9),
  );
  const heart = mid(
    add(one.at, spoke([0, 0], -0.2 * LONG, one.turn)),
    lone,
    g.round,
  );
  const made = madeAt(t);
  const back = (m: Mero): Vec => add(m.at, spoke([0, 0], -0.2 * LONG, m.turn));
  const whole = made.map(back);
  const nuclei: [number, number, number][] =
    t < 3.04
      ? [[heart[0], heart[1], lerp(0.062, 0.15, ramp(t, 2.1, 2.9))]]
      : whole.map((_, k) => {
          const p = t >= 3.96 ? whole[k]! : parted(k, lone, whole, parting);
          return [p[0], p[1], lerp(0.15, 0.06, ramp(t, 3.04, 3.6))];
        });

  // ----- What it eats from, and the crystals it leaves.
  const food = ramp(t, 2.15, 2.85);
  const foodAt = mid(add(g.at, [-0.2, -0.14]), [0, 0], ramp(t, 3.1, 3.7));
  const foodR = lerp(0.2 * food, 0.06, ramp(t, 3.1, 3.75));
  const rest = add(foodAt, [0, -0.42 * ramp(t, 4.3, 4.9)]);
  const grains = CRYSTALS.flatMap((k, i): Vec[][] => {
    const size = ramp(food, 0.05 * i, 0.05 * i + 0.3);
    const at = add(rest, [k.at[0] * foodR, k.at[1] * foodR]);
    const half = 0.021 * size;
    return size < 0.05
      ? []
      : [[spoke(at, half, k.turn), spoke(at, -half, k.turn)]];
  });

  // ----- The knobs it makes on the cell's edge.
  const knobs = ramp(t, 2.5, 2.95);
  const bumps = Array.from({ length: 30 }, (_, i) => {
    const a = (i / 30) * TAU + 0.05;
    return { a, p: spoke([0, 0], 1.02, a) };
  }).filter(({ a }) => Math.abs(around(a - Math.PI / 2)) > open + 0.06);

  const meros = [...(before ? [one] : []), ...(split > 0.02 ? made : [])];
  const size = before ? 1 : lerp(0.72, 1, split);
  const clubs = meros.flatMap((m) =>
    [-1, 1].map((s): Vec[] =>
      putAll(
        [
          [0.44 * LONG, s * 0.012],
          [0.2 * LONG, s * 0.042],
        ],
        m.at,
        m.turn,
        size,
      ),
    ),
  );
  const pears = meros.map((m) => putAll(PEAR, m.at, m.turn, size));

  return {
    els: [
      ...part("otherCells", [
        soft(others, c.face),
        ...OTHERS.flatMap((o) => face(o, 1, c.face)),
        rings(others, c.redCell, SKIN),
      ]),
      ...part("redCell", [
        ...(left < 0.01
          ? []
          : [
              soft([cell], pale, { opacity: left }),
              ...(bare < 1 ? face([0, 0], 1 - bare, pale) : []),
            ]),
        open === 0
          ? rings([cell], c.redCell, SKIN)
          : strokes(
              [lips(open)],
              mix(c.redCell, c.face, 0.5 * (1 - left)),
              SKIN,
              pen,
            ),
      ]),
      ...part(
        "knobs",
        knobs < 0.05
          ? []
          : [
              dots(
                bumps.map(({ p }) => [p[0], p[1], 0.027 * knobs]),
                darker(c.redCell, 0.06),
              ),
            ],
      ),
      ...part("hemoglobin", [
        dots(
          [
            ...OTHERS.flatMap((o) => heme(o, () => 1)),
            ...heme(
              [0, 0],
              (p, i) =>
                clear(p) * left * (1 - clamp((eaten - hashed(i, 71)) / 0.06)),
            ),
          ],
          c.hemoglobin,
        ),
      ]),
      ...part(
        "vacuole",
        sac.length === 0
          ? []
          : [soft(sac, c.vacuole), rings(sac, darker(c.vacuole, 0.16), 0.018)],
        1 - loosed,
      ),
      ...part(
        "parasite",
        before || split >= 0.99
          ? []
          : [
              soft([rounded], c.parasite),
              ...(ringed < 0.02
                ? []
                : [
                    soft(
                      [circle(g.at, 0.56 * g.r, 24)],
                      mix(c.parasite, c.vacuole, 0.8 * ringed),
                    ),
                  ]),
            ],
        1 - split,
      ),
      ...part(
        "merozoites",
        pears.length === 0
          ? []
          : [
              soft(pears, c.parasite),
              rings(pears, darker(c.parasite, 0.14), 0.012),
            ],
        before ? 1 : split,
      ),
      ...part(
        "rhoptries",
        clubs.length === 0 ? [] : [strokes(clubs, c.rhoptries, 0.026, pen)],
        before ? 1 : split,
      ),
      ...part(
        "foodVacuole",
        foodR < 0.01 || loosed >= 0.99
          ? []
          : [dots([[foodAt[0], foodAt[1], foodR * 1.22]], c.foodVacuole)],
        1 - loosed,
      ),
      ...part(
        "hemozoin",
        grains.length === 0 ? [] : [strokes(grains, c.hemozoin, 0.024, pen)],
      ),
      ...part("nuclei", [dots(nuclei, c.nuclei)]),
    ],
    anchors: {
      parasite: before ? [...one.at] : t < 4.2 ? [...g.at] : [...made[7]!.at],
      cell: [0, 0],
      entry: spoke([0, 0], 1, ENTRY),
      opening: [0, 1],
      next: [...OTHERS[0]!],
    },
  };
}

/** An angle, from half a turn behind to half a turn ahead. */
const around = (a: number): number => a - TAU * Math.round(a / TAU);

const mid2 = (a: readonly Vec[], b: readonly Vec[], t: number): Vec[] =>
  a.map((p, i) => mid(p, b[i]!, t));

/** A loop held `d` farther from a point within it. */
const swollen = (loop: readonly Vec[], c: Vec, d: number): Vec[] =>
  loop.map((p) => {
    const r = dist(p, c) || 1;
    return mid(c, p, (r + d) / r);
  });

/** The room it takes, the same from the first moment to the last. */
export const ROOM: readonly [number, number, number, number] = [
  -3.26, -1.84, 3.26, 1.94,
];
