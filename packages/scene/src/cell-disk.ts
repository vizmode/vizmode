/**
 * A red blood cell (cell.ts): a disk hollowed on both faces, with no
 * nucleus and no organelle, only hemoglobin within a membrane held in
 * its shape by a net of protein. It is seen tilted, whole, or with its
 * near half cut away so the hollows show in the cut. "osmosis" takes
 * water out of it, which leaves it spiky, or lets it in until it is a
 * ball, and then bursts (cell-osmosis.ts).
 */

import type { Element } from "./draw.ts";
import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import {
  TAU,
  add,
  mid,
  put,
  around,
  darker,
  dots,
  inset,
  inside,
  lighter,
  normals,
  ramp,
  rings,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import { PLUMP, diskShape, halfThick } from "./cell-osmosis.ts";
import type { CellBuild, Drawing } from "./cell-types.ts";

/** How far it leans toward the viewer: 0 edge on, 90 degrees face on. */
const LEAN = 0.62;

/** The outline round some points: their hull, counter-clockwise. */
function hull(pts: readonly Vec[]): Vec[] {
  const s = pts.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (all: readonly Vec[]): Vec[] => {
    const out: Vec[] = [];
    for (const p of all) {
      while (out.length > 1) {
        const a = out.at(-2)!;
        const b = out.at(-1)!;
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) {
          break;
        }
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(s), ...half(s.toReversed())];
}

export function disk(b: CellBuild): Drawing {
  const c = b.colors;
  const T = b.width;
  const { R, half, ball, shrunk, spikes, torn } = diskShape(b.osmosis, T);
  const up = libm.cos(LEAN);
  const back = libm.sin(LEAN);
  /** A point of its surface, `r` out along `a`, on its top face or its bottom. */
  const at = (r: number, a: number, side: 1 | -1 | 0): Vec => [
    R * r * libm.cos(a),
    R * r * libm.sin(a) * back + side * half(r) * up,
  ];
  const a1 = b.whole ? TAU : Math.PI;
  const surface: Vec[] = [];
  for (let i = 0; i <= 72; i++) {
    for (const r of b.osmosis === 0
      ? [0.6, 0.75, 0.87, 0.95, 0.99, 1]
      : [0.6, 0.68, 0.75, 0.81, 0.87, 0.91, 0.95, 0.975, 0.99, 1]) {
      const a = (i / 72) * a1;
      surface.push(at(r, a, 1), at(r, a, -1));
    }
  }
  const round = around(hull(surface), 72);
  // What of it faces up: past its rim its under face shows.
  const lit = around(hull(surface.filter((_, i) => i % 2 === 0)), 72);
  const flat = ramp(-b.osmosis, 0, 0.5);
  /** Its edge, straight out from the middle past a point. */
  const edge = (p: Vec): Vec => {
    const a = libm.atan2(p[1], p[0]);
    return round.reduce((best, q) =>
      Math.abs(angleOf(q, a)) < Math.abs(angleOf(best, a)) ? q : best,
    );
  };
  // As it turns spiky all round, its spikes shade it and not its underside.
  const upper = flat === 0 ? lit : lit.map((p) => mid(p, edge(p), flat));
  // The cut face: its section, the hollows above and below.
  const xs = Array.from(
    { length: 41 },
    (_, i) => -libm.cos((i / 40) * Math.PI),
  );
  const smooth: Vec[] = [
    ...xs.map((x): Vec => [R * x, -half(Math.abs(x)) * up]),
    ...xs
      .slice(1, -1)
      .map((x): Vec => [R * x, half(Math.abs(x)) * up])
      .toReversed(),
  ];
  const section = spikes === 0 ? smooth : spiked(smooth, spikes);
  const outline = b.whole
    ? round
    : [
        ...xs.map((x): Vec => [R * x, -half(Math.abs(x)) * up]),
        ...round.filter((p) => p[1] > 0.004 && Math.abs(p[0]) < 0.999 * R),
      ];
  /** A ring of its top face at `r`, or the far half of it. */
  const ring = (r: number): Vec[] =>
    Array.from({ length: 41 }, (_, i) =>
      at(r, (i / (b.whole ? 41 : 40)) * a1, 1),
    );
  const top = lighter(c.membrane, 0.02);
  const shades: Element[] = [0.6, 0.5, 0.4, 0.3].map((r, i) =>
    soft(
      [b.whole ? ring(r) : [...ring(r), ...floor(r, R, half, up)]],
      mix(
        top,
        darker(c.membrane, 0.09),
        ((i + 1) / 4) * (1 - ball) * (1 - flat),
      ),
    ),
  );
  // It keeps inside the edge as the hollow it lay beside goes.
  const gleam = Array.from({ length: 15 }, (_, i): Vec => {
    const p = at(0.74, lerp(0.9, 0.64, i / 14) * Math.PI, 1);
    const [x, y] = edge(p);
    return b.osmosis === 0
      ? p
      : mid(p, [x * 0.9, y * 0.9], Math.max(ball, shrunk));
  });
  // The spikes are the membrane's: what is within goes less far into them.
  const under = (far: number, deep: number): Vec[] =>
    inset(spikes === 0 ? smooth : spiked(smooth, spikes * far), deep);
  const within = under(0.75, 0.03);
  const net = under(0.25, 0.05 + 0.005 * spikes);
  const heme: [number, number, number][] = [];
  if (!b.whole || torn > 0) {
    const inner = inset(
      [
        ...xs.map((x): Vec => [x, -halfThick(Math.abs(x), T) * up]),
        ...xs
          .slice(1, -1)
          .map((x): Vec => [x, halfThick(Math.abs(x), T) * up])
          .toReversed(),
      ],
      0.075,
    );
    for (let i = 0; heme.length < b.has.hemoglobin && i < 6000; i++) {
      const p: Vec = [
        hashed(i, b.seed + 1) * 2 - 1,
        (hashed(i, b.seed + 2) - 0.5) * 2 * T,
      ];
      if (
        inside(inner, p) &&
        heme.every(([x, y]) => Math.hypot(x - p[0], y - p[1]) > 0.034)
      ) {
        heme.push([p[0], p[1], 0.0135]);
      }
    }
  }
  // Where each is now: they stay in it, closer together or farther apart,
  // until its membrane tears and most are let out.
  const mouth = spoke([0, 0], (b.whole ? 0.6 : 0.9) * R, TEAR);
  const spread = spreadOver(
    (u) => halfThick(u, T) - 0.06,
    (u) => half(u) - 0.06,
  );
  const molecules = heme
    .map(
      (
        [x, y, r],
        i,
      ): { at: readonly [number, number, number]; out: boolean } => {
        const u = Math.abs(x);
        const v = b.osmosis === 0 ? u : spread(u);
        const tall = (half(v) - 0.06) / (halfThick(u, T) - 0.06);
        const p: Vec =
          b.osmosis === 0 ? [x, y] : [Math.sign(x) * R * v, y * tall];
        const late = 0.1 + 0.45 * hashed(i, 31);
        const gone =
          hashed(i, 32) < LET_OUT ? ramp(torn, late, late + 0.45) : 0;
        if (gone === 0) {
          return { at: [p[0], p[1], r], out: false };
        }
        const far = spoke(
          mouth,
          0.08 + (b.whole ? 0.62 : 0.42) * Math.sqrt(hashed(i, 34)),
          TEAR + 1.9 * (hashed(i, 33) - 0.5),
        );
        const [q, z, k]: [Vec, Vec, number] =
          gone < 0.5 ? [p, mouth, 2 * gone] : [mouth, far, 2 * gone - 1];
        return {
          at: [lerp(q[0], z[0], k), lerp(q[1], z[1], k), r],
          out: gone > 0.5,
        };
      },
    )
    .filter((m) => !b.whole || m.out)
    .map((m) => m.at);
  const open = ramp(torn, 0, 0.35) * 0.3;
  const skin = (loop: readonly Vec[], deep: readonly Vec[]): readonly Vec[] =>
    open === 0 || b.whole ? loop : notched(loop, inset(deep, 0.02), TEAR, open);
  const bumps = spikes === 0 ? [] : spikesOf(R, half, spikes, b.whole);
  /** Its outline, or its face, which runs on into the membrane at its foot. */
  const cone = (s: Spike, face: boolean): Vec[] => {
    const d = face ? 0.21 * s.r : 0;
    return hull([
      ...roundOutline(s.r, s.r, 0, 16).map((p) =>
        add(p, face ? mid(s.base, s.tip, -0.3) : s.base),
      ),
      ...roundOutline(s.r * 0.5 - d, s.r * 0.5 - d, 0, 12).map((p) =>
        add(p, s.tip),
      ),
    ]);
  };
  /** The light on its upper left side, which one seen end on shows as a bump. */
  const glint = (s: Spike): Vec[] => {
    const off: Vec = [-0.22 * s.r, 0.22 * s.r];
    return hull([
      ...roundOutline(s.r * 0.34, s.r * 0.34, 0, 12).map((p) =>
        add(add(p, off), mid(s.base, s.tip, 0.25)),
      ),
      ...roundOutline(s.r * 0.16, s.r * 0.16, 0, 8).map((p) =>
        add(add(p, off), s.tip),
      ),
    ]);
  };
  const below = darker(c.membrane, 0.08);
  // One by one, those behind first, so each stands clear of the next.
  const cones = (all: readonly Spike[], face: string): Element[] =>
    all.flatMap((s) => [
      soft([cone(s, false)], darker(face, 0.08), { key: `rim${s.i}` }),
      soft([cone(s, true)], face, { key: `face${s.i}` }),
      ...(s.near
        ? [soft([glint(s)], lighter(face, 0.07), { key: `lit${s.i}` })]
        : []),
    ]);
  const pale = mix(
    c.cytoplasm,
    "#ffffff",
    0.12 * ball + 0.4 * ramp(torn, 0.2, 1),
  );
  return {
    els: [
      ...part("membrane", [
        ...cones(
          bumps.filter((s) => !s.near),
          below,
        ),
        soft([skin(outline, within)], darker(c.membrane, 0.08), {
          key: "outside",
        }),
        soft([skin(inset(b.whole ? upper : outline, 0.018), within)], top),
        strokes([gleam], lighter(c.membrane, 0.14), 0.04, { opacity: 0.7 }),
        ...(b.whole && open > 0
          ? [
              soft([rent(mouth, R, open / 0.3)], darker(c.membrane, 0.2), {
                key: "tear",
              }),
            ]
          : []),
      ]),
      ...(ball < 1 && flat < 1 ? part("dimple", shades) : []),
      ...(bumps.length === 0
        ? []
        : part(
            "spikes",
            cones(
              bumps.filter((s) => s.near),
              top,
            ),
          )),
      ...(b.whole
        ? []
        : [
            soft([skin(section, within)], darker(c.membrane, 0.1), {
              key: "cutRim",
            }),
            ...part("cytoplasm", [soft([within], pale)]),
            ...part(
              "hemoglobin",
              molecules.length === 0 ? [] : [dots(molecules, c.hemoglobin)],
            ),
            ...part(
              "cytoskeleton",
              b.has.cytoskeleton === 0
                ? []
                : [
                    open === 0
                      ? rings([net], c.cytoskeleton, 0.011)
                      : strokes(
                          [apart(net, TEAR, open + 0.05)],
                          c.cytoskeleton,
                          0.011,
                        ),
                  ],
            ),
          ]),
      ...(b.whole && molecules.length > 0
        ? part("hemoglobin", [dots(molecules, c.hemoglobin)])
        : []),
    ],
    anchors: {
      front: at(1, 0, 0),
      back: at(1, Math.PI, 0),
      dimple: at(0, 0, 1),
    },
    reach:
      b.osmosis === 0
        ? outline
        : [
            ...outline,
            ...section,
            ...bumps.flatMap((s) => cone(s, false)),
            ...molecules.flatMap(([x, y, r]): Vec[] => [
              [x - r, y - r],
              [x + r, y + r],
            ]),
          ],
  };
}

/** The near edge of a ring cut across: along the top of the section. */
const floor = (
  r: number,
  R: number,
  half: (r: number) => number,
  up: number,
): Vec[] =>
  Array.from({ length: 9 }, (_, i): Vec => {
    const x = lerp(-r, r, (i + 1) / 10);
    return [R * x, half(Math.abs(x)) * up];
  });

// ----- Shrunk, and burst ------------------------------------------------------------

/** Where round it the membrane tears, and how much of its hemoglobin gets out. */
const TEAR = 0.95;
const LET_OUT = 0.7;

/** The opening in it seen from outside: long round the cell, its lips uneven. */
function rent(at: Vec, R: number, open: number): Vec[] {
  return Array.from({ length: 18 }, (_, i): Vec => {
    const a = (i / 18) * TAU;
    const rough = 1 + 0.3 * (hashed(i, 41) - 0.5);
    return add(
      put(
        [
          0.15 * R * open * libm.cos(a) * rough,
          0.32 * R * lerp(0.6, 1, open) * libm.sin(a) * rough,
        ],
        [0, 0],
        TEAR,
      ),
      at,
    );
  });
}

/**
 * Where each thing in a body goes as the body changes shape, so that what
 * was spread evenly through it still is: from a share of the way out to
 * the share with as much of the new body within it.
 */
function spreadOver(
  was: (u: number) => number,
  is: (u: number) => number,
): (u: number) => number {
  const n = 80;
  const sum = (half: (u: number) => number): number[] => {
    const out = [0];
    for (let i = 0; i < n; i++) {
      out.push(out[i]! + Math.max(0, half((i + 0.5) / n)));
    }
    return out.map((v) => v / out.at(-1)!);
  };
  const [a, z] = [sum(was), sum(is)];
  return (u) => {
    const i = Math.min(n - 1, Math.floor(u * n));
    const share = lerp(a[i]!, a[i + 1]!, u * n - i);
    const j = Math.max(0, z.findIndex((v) => v >= share) - 1);
    return Math.min(0.97, (j + (share - z[j]!) / (z[j + 1]! - z[j]! || 1)) / n);
  };
}

/** A cut face whose edge runs out into spikes, evenly spaced. */
function spiked(loop: readonly Vec[], far: number): Vec[] {
  const pts = around(loop, 12 * 14);
  const ns = normals(pts);
  return pts.map(([x, y], i): Vec => {
    const near = 0.5 + 0.5 * libm.cos(((i / 14) * 2 - 1) * Math.PI);
    const d = far * (0.115 * near * near * near - 0.012);
    return [x + ns[i]![0] * d, y + ns[i]![1] * d];
  });
}

interface Spike {
  readonly i: number;
  readonly base: Vec;
  readonly tip: Vec;
  readonly r: number;
  /** Whether it stands on the side toward the viewer. */
  readonly near: boolean;
}

/** Its spikes, spread evenly over what is seen of it. */
function spikesOf(
  R: number,
  half: (r: number) => number,
  far: number,
  whole: boolean,
): Spike[] {
  const up = libm.cos(LEAN);
  const back = libm.sin(LEAN);
  const n = 34;
  return Array.from({ length: n }, (_, i) => {
    const z = 1 - (2 * (i + 0.5)) / n;
    const a = (i * 2.399963) % TAU;
    const r = Math.sqrt(1 - z * z);
    const [x, y] = [r * libm.cos(a), r * libm.sin(a)];
    const top = half(r) * (z > 0 ? 1 : -1);
    // Straight out from a ball this flat, which it nearly is when shrunk.
    const size = Math.hypot(x, y, z / PLUMP);
    const out = [x / size, y / size, z / PLUMP / size] as const;
    const long = 0.125 * far;
    const base: Vec = [R * x - 0.02 * out[0], R * y * back + top * up];
    const toward = out[2] * back - out[1] * up;
    return {
      i,
      keep: whole || y > 0.16,
      base,
      tip: add(base, [long * out[0], long * (out[1] * back + out[2] * up)]),
      r: 0.085 * far,
      near: toward > -0.12,
      toward,
    };
  })
    .filter((s) => s.keep)
    .toSorted((p, q) => p.toward - q.toward);
}

const angleOf = (p: Vec, at: number): number => {
  const d = (libm.atan2(p[1], p[0]) - at) / TAU;
  return (d - Math.round(d)) * TAU;
};

/** A loop's points outside `wide` of an angle, from one side of it round to the other. */
function apart(loop: readonly Vec[], at: number, wide: number): Vec[] {
  return around(loop, 240)
    .map((p) => ({ p, a: angleOf(p, at) }))
    .filter(({ a }) => Math.abs(a) > wide)
    .toSorted(
      (p, q) => (p.a > 0 ? p.a : p.a + TAU) - (q.a > 0 ? q.a : q.a + TAU),
    )
    .map(({ p }) => p);
}

/** A loop with an opening in it at an angle, down to a loop within. */
function notched(
  loop: readonly Vec[],
  deep: readonly Vec[],
  at: number,
  wide: number,
): Vec[] {
  const down = around(deep, 240)
    .map((p) => ({ p, a: angleOf(p, at) }))
    .filter(({ a }) => Math.abs(a) <= wide)
    .toSorted((p, q) => p.a - q.a)
    .map(({ p }) => p);
  return [...apart(loop, at, wide), ...down];
}
