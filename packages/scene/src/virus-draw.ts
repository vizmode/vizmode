/**
 * One virus, alone or small among its copies (virus.ts, virus-infect.ts).
 *
 * It is drawn as layers of shapes in a frame of its own, so that one
 * drawing serves large, small, and a dozen at once: the copies' layers
 * are laid together, and a dozen cost what one does. Its capsid's or
 * envelope's radius is 1 there, and a phage's frame is in nanometers with
 * the foot of its baseplate at [0, 0], its head up.
 */

import type { Element } from "./draw.ts";
import { group, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import type { V3 } from "./plant-geom.ts";
import { hashed, seeded } from "./plant-geom.ts";
import {
  TAU,
  boxOf,
  darker,
  dots,
  facets,
  inset,
  inside,
  lighter,
  mid,
  put,
  rings,
  ribbon,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { bullet } from "./virus-bullet.ts";
import { helical } from "./virus-helix.ts";
import type { Spikes, VirusBuild } from "./virus-types.ts";

/** Shapes of one color that lie at one depth, in the part they belong to. */
export interface Layer {
  /** The part's key, under the parts it is in: "capsid/hexons". */
  readonly key: string;
  readonly color: string;
  /** Filled, its corners kept. */
  readonly facets?: readonly (readonly Vec[])[];
  /** Filled, smooth. */
  readonly loops?: readonly (readonly Vec[])[];
  readonly lines?: readonly (readonly Vec[])[];
  /** Closed lines. */
  readonly rings?: readonly (readonly Vec[])[];
  readonly dots?: readonly (readonly [number, number, number])[];
  readonly width?: number;
  /** How much its facets hide, 1 unless given. */
  readonly opacity?: number;
}

/** How one virus stands at a moment of its life. */
export interface State {
  /** Drawn large, with what is too fine to read small. */
  readonly detail: boolean;
  /** How much of its genome is in it. */
  readonly full: number;
  /** How far a phage's sheath has contracted. */
  readonly drawn: number;
  /** Whether a new virus's core has taken its shape yet. */
  readonly mature: boolean;
  /** Whether it is without its fibers or spikes. */
  readonly bare: boolean;
  /** How far a phage's long fibers lie folded up along it. */
  readonly folded: number;
}

export const WHOLE: State = {
  detail: true,
  full: 1,
  drawn: 0,
  mature: true,
  bare: false,
  folded: 0,
};

// ----- Laying layers down ---------------------------------------------------------------

/** Where one virus stands: its place, its turn in radians and its scale. */
export interface Stand {
  readonly at: Vec;
  readonly turn: number;
  readonly k: number;
}

/** Layers moved to where a virus stands. */
export function stood(
  layers: readonly Layer[],
  { at, turn, k }: Stand,
): Layer[] {
  const all = (ls?: readonly (readonly Vec[])[]): Vec[][] | undefined =>
    ls?.map((l) => l.map((p) => put(p, at, turn, k)));
  return layers.map((l) => ({
    key: l.key,
    color: l.color,
    ...(l.facets === undefined ? {} : { facets: all(l.facets)! }),
    ...(l.loops === undefined ? {} : { loops: all(l.loops)! }),
    ...(l.lines === undefined ? {} : { lines: all(l.lines)! }),
    ...(l.rings === undefined ? {} : { rings: all(l.rings)! }),
    ...(l.dots === undefined
      ? {}
      : {
          dots: l.dots.map(([x, y, r]) => {
            const p = put([x, y], at, turn, k);
            return [p[0], p[1], r * k] as const;
          }),
        }),
    ...(l.width === undefined ? {} : { width: l.width * k }),
    ...(l.opacity === undefined ? {} : { opacity: l.opacity }),
  }));
}

/**
 * Several viruses' layers as one's: each layer laid with the others of
 * its part and color. Every one is drawn over the last, so they stand
 * clear of each other.
 */
export function together(all: readonly (readonly Layer[])[]): Layer[] {
  const out: Layer[] = [];
  const at = new Map<string, number>();
  for (const layers of all) {
    const nth = new Map<string, number>();
    for (const l of layers) {
      const kind = `${l.key} ${l.color} ${Math.round((l.width ?? 0) * 1e4)}`;
      const n = nth.get(kind) ?? 0;
      nth.set(kind, n + 1);
      const id = `${kind} ${n}`;
      const i = at.get(id);
      if (i === undefined) {
        at.set(id, out.length);
        out.push(l);
        continue;
      }
      const o = out[i]!;
      const join = <T>(
        a: readonly T[] | undefined,
        b: readonly T[] | undefined,
      ): readonly T[] | undefined =>
        a === undefined ? b : b === undefined ? a : [...a, ...b];
      out[i] = {
        ...o,
        ...Object.fromEntries(
          (["facets", "loops", "lines", "rings", "dots"] as const).flatMap(
            (f) => {
              const v = join(
                o[f] as readonly unknown[] | undefined,
                l[f] as readonly unknown[] | undefined,
              );
              return v === undefined ? [] : [[f, v]];
            },
          ),
        ),
      };
    }
  }
  return out;
}

/** Whether a layer has any of a kind of shape. */
function some<T>(shapes: readonly T[] | undefined): shapes is readonly T[] {
  return shapes !== undefined && shapes.length > 0;
}

/** Layers as elements, each part a group of its own, or unnamed. */
export function laid(layers: readonly Layer[], name = true): Element[] {
  const shapes = (l: Layer, i = 1): Element[] => [
    ...(some(l.facets)
      ? [
          facets(l.facets, l.color, {
            ...outer(l, i),
            ...(l.opacity === undefined ? {} : { opacity: l.opacity }),
          }),
        ]
      : []),
    ...(some(l.loops) ? [soft(l.loops, l.color, outer(l, i))] : []),
    ...(some(l.rings) ? [rings(l.rings, l.color, l.width ?? 0.02)] : []),
    ...(some(l.lines) ? [strokes(l.lines, l.color, l.width ?? 0.02)] : []),
    ...(some(l.dots) ? [dots(l.dots, l.color)] : []),
  ];
  if (!name) {
    return layers.flatMap((l) => shapes(l));
  }
  // A part drawn at two depths is one part, so it stands where it is last,
  // over what its nearer half is over.
  const out: Element[] = [];
  const keys = [
    ...new Set(layers.map((l) => l.key.split("/")[0]!).toReversed()),
  ].toReversed();
  for (const key of keys) {
    const mine = layers.filter((l) => l.key.split("/")[0] === key);
    const inner: Element[] = [];
    const subs = new Set<string>();
    for (const l of mine) {
      const sub = l.key.split("/")[1];
      if (sub === undefined) {
        inner.push(...shapes(l, inner.length));
      } else if (!subs.has(sub)) {
        subs.add(sub);
        inner.push(
          group(
            { key: sub },
            mine
              .filter((m) => m.key.split("/")[1] === sub)
              .flatMap((m) => shapes(m)),
          ),
        );
      }
    }
    if (inner.length > 0) {
      out.push(group({ key }, inner));
    }
  }
  return out;
}

/** The shells a virus is drawn in, whose first shape is their outside. */
const SHELLS = new Set(["capsid", "envelope"]);

/** The key of a shell's outside, which a line round it is drawn on. */
const outer = (l: Layer, i: number): Record<string, unknown> =>
  i === 0 && SHELLS.has(l.key) ? { key: "outside" } : {};

/** Every point of some layers, for the box round them. */
export const pointsOf = (layers: readonly Layer[]): Vec[] =>
  layers.flatMap((l) => [
    ...(l.facets ?? []).flat(),
    ...(l.loops ?? []).flat(),
    ...(l.lines ?? []).flat(),
    ...(l.rings ?? []).flat(),
    ...(l.dots ?? []).flatMap(([x, y, r]): Vec[] => [
      [x - r, y - r],
      [x + r, y + r],
    ]),
  ]);

// ----- An icosahedron ---------------------------------------------------------------------

const PHI = (1 + Math.sqrt(5)) / 2;

/**
 * An icosahedron's corners, out 1 from its middle, seen down one of its
 * edges: so four of them lie in the plane it is cut in, and its outline
 * whole is its outline cut.
 */
const CORNERS: readonly V3[] = (() => {
  const r = Math.sqrt(1 + PHI * PHI);
  const out: V3[] = [];
  for (const a of [1, -1]) {
    for (const b of [PHI, -PHI]) {
      // [across, up, toward the eye]
      out.push([a / r, b / r, 0], [b / r, 0, a / r], [0, a / r, b / r]);
    }
  }
  return out;
})();

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Faces as three corners each, out of any set of corners of a convex body. */
function facesOf(corners: readonly V3[], near: (a: V3, b: V3) => boolean) {
  const out: [number, number, number][] = [];
  for (let i = 0; i < corners.length; i++) {
    for (let j = i + 1; j < corners.length; j++) {
      for (let k = j + 1; k < corners.length; k++) {
        if (
          near(corners[i]!, corners[j]!) &&
          near(corners[j]!, corners[k]!) &&
          near(corners[i]!, corners[k]!)
        ) {
          out.push([i, j, k]);
        }
      }
    }
  }
  return out;
}

const EDGE = 2 / Math.sqrt(1 + PHI * PHI);
const FACES = facesOf(
  CORNERS,
  (a, b) =>
    Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) - EDGE) < 1e-6,
);

/** A face's way out, from the middle of the body. */
function outOf(a: V3, b: V3, c: V3): V3 {
  const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: V3 = [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const l = Math.hypot(...n) || 1;
  const s = dot(n, a) < 0 ? -1 / l : 1 / l;
  return [n[0] * s, n[1] * s, n[2] * s];
}

const LIGHT: V3 = [-0.42, 0.62, 0.66];

/** The outline of the icosahedron, and of its cut face. */
const HEX: readonly Vec[] = (() => {
  const r = Math.sqrt(1 + PHI * PHI);
  return [
    [PHI / r, 0],
    [1 / r, PHI / r],
    [-1 / r, PHI / r],
    [-PHI / r, 0],
    [-1 / r, -PHI / r],
    [1 / r, -PHI / r],
  ] as Vec[];
})();

/**
 * How many capsomers a capsid has, by the steps between two of its
 * corners: a pentamer at each of the 12, hexons over the rest.
 */
export const capsomers = (
  edge: number,
): { hexons: number; pentons: number } => ({
  hexons: 10 * (edge * edge - 1),
  pentons: 12,
});

/** The middles of a capsid's hexons, each once, on its surface. */
function hexons(edge: number): V3[] {
  const seen = new Set<string>();
  const out: V3[] = [];
  for (const [i, j, k] of FACES) {
    for (let a = 0; a <= edge; a++) {
      for (let b = 0; a + b <= edge; b++) {
        const c = edge - a - b;
        if (a === edge || b === edge || c === edge) {
          continue;
        }
        const p = [0, 1, 2].map(
          (q) =>
            (CORNERS[i]![q]! * a + CORNERS[j]![q]! * b + CORNERS[k]![q]! * c) /
            edge,
        ) as unknown as V3;
        const id = p.map((v) => Math.round(v * 1e4)).join(" ");
        if (!seen.has(id)) {
          seen.add(id);
          out.push(p);
        }
      }
    }
  }
  return out;
}

/** A tangle of one strand filling a loop, through places of a spiral. */
export function tangle(
  loop: readonly Vec[],
  n: number,
  seed: number,
  wind = 2.4,
): Vec[] {
  const [x0, y0, x1, y1] = boxOf(loop);
  const c: Vec = [(x0 + x1) / 2, (y0 + y1) / 2];
  const out: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const r = 0.94 * Math.sqrt((i + 0.4) / n);
    const a = i * wind + seed + 0.6 * hashed(i, seed + 3);
    let p: Vec = [
      c[0] + ((x1 - x0) / 2) * r * libm.cos(a),
      c[1] + ((y1 - y0) / 2) * r * libm.sin(a),
    ];
    for (let k = 0; k < 8 && !inside(loop, p); k++) {
      p = mid(p, c, 0.12);
    }
    out.push(p);
  }
  return out;
}

function icosahedral(b: VirusBuild, s: State, cut: boolean): Layer[] {
  const c = b.colors;
  const nm = 2 / b.size;
  const long = b.fiber * nm;
  const thick = 11 * nm;
  const fiber = (v: V3): Vec[] =>
    [0.97, 1 + long * 0.5, 1 + long].map((r): Vec => [v[0] * r, v[1] * r]);
  const fibers = (at: readonly V3[]): Layer[] =>
    s.bare
      ? []
      : [
          {
            key: "fibers",
            color: c.fibers,
            width: (s.detail ? 4 : 7) * nm,
            lines: at.map(fiber),
            dots: at.map((v): [number, number, number] => [
              v[0] * (1 + long),
              v[1] * (1 + long),
              (s.detail ? 4.6 : 6) * nm,
            ]),
          },
          ...(s.detail
            ? [
                {
                  key: "fibers",
                  color: lighter(c.fibers, 0.14),
                  dots: at.map((v): [number, number, number] => [
                    v[0] * (1 + long) - 1.2 * nm,
                    v[1] * (1 + long) + 1.2 * nm,
                    2 * nm,
                  ]),
                },
              ]
            : []),
        ];
  if (!cut) {
    const front = FACES.filter(([i, j, k]) => {
      const n = outOf(CORNERS[i]!, CORNERS[j]!, CORNERS[k]!);
      return n[2] > 1e-6;
    });
    const seen = hexons(b.edge).filter((p) => p[2] > 0.02);
    const size = (0.88 * EDGE) / b.edge / 2;
    return [
      ...fibers(CORNERS.filter((v) => v[2] < 0.1 && v[2] > -0.1)),
      ...front.map(([i, j, k]): Layer => {
        const n = outOf(CORNERS[i]!, CORNERS[j]!, CORNERS[k]!);
        const lit = clamp(dot(n, LIGHT), 0, 1);
        return {
          key: "capsid",
          color: mix(darker(c.capsid, 0.12), lighter(c.capsid, 0.1), lit),
          facets: [[i, j, k].map((q): Vec => [CORNERS[q]![0], CORNERS[q]![1]])],
        };
      }),
      {
        key: "capsid/hexons",
        color: darker(c.hexons, 0.1),
        dots: seen.map((p) => [p[0], p[1] - size * 0.14, size] as const),
      },
      {
        key: "capsid/hexons",
        color: c.hexons,
        dots: seen.map((p) => [p[0], p[1] + size * 0.06, size * 0.8] as const),
      },
      {
        key: "capsid/pentonBases",
        color: c.pentonBases,
        dots: CORNERS.filter((v) => v[2] > -0.1).map(
          (v) => [v[0] * 0.985, v[1] * 0.985, size * 1.06] as const,
        ),
      },
      ...fibers(CORNERS.filter((v) => v[2] >= 0.1)),
    ];
  }
  const inner = inset6(thick);
  // The capsomers its cut goes through: four hexons along each of the two
  // edges in its plane, and those each slanting face is crossed by.
  const block = (
    from: Vec,
    to: Vec,
    u0: number,
    u1: number,
    d0: number,
    d1: number,
  ): Vec[] => {
    const way: Vec = [to[0] - from[0], to[1] - from[1]];
    const l = Math.hypot(...way);
    const n: Vec = [-way[1] / l, way[0] / l];
    const at = (u: number, d: number): Vec => [
      lerp(from[0], to[0], u) + n[0] * d,
      lerp(from[1], to[1], u) + n[1] * d,
    ];
    return [at(u0, d0), at(u1, d0), at(u1 - 0.012, d1), at(u0 + 0.012, d1)];
  };
  const cutHexons: Vec[][] = [];
  for (const [i, j] of [
    [1, 2],
    [4, 5],
  ] as const) {
    for (let q = 1; q < b.edge; q++) {
      cutHexons.push(
        block(
          HEX[i]!,
          HEX[j]!,
          (q - 0.45) / b.edge,
          (q + 0.45) / b.edge,
          0.012,
          thick - 0.012,
        ),
      );
    }
  }
  for (const [i, j] of [
    [0, 1],
    [2, 3],
    [3, 4],
    [5, 0],
  ] as const) {
    const down = i === 0 || i === 3;
    for (let q = 1; q <= b.edge; q++) {
      const u = (q - 0.05) / b.edge;
      const [u0, u1] = [
        u - 0.43 / b.edge,
        q === b.edge ? 0.995 : u + 0.43 / b.edge,
      ];
      cutHexons.push(
        block(
          HEX[i]!,
          HEX[j]!,
          down ? 1 - u1 : u0,
          down ? 1 - u0 : u1,
          0.012,
          thick - 0.012,
        ),
      );
    }
  }
  const strand = tangle(inset6(thick + 0.035), s.detail ? 110 : 26, 3);
  return [
    ...fibers(CORNERS.filter((v) => Math.abs(v[2]) < 0.1)),
    { key: "capsid", color: c.capsid, facets: [HEX] },
    { key: "capsid", color: c.interior, facets: [inner] },
    ...(s.detail
      ? [
          { key: "capsid/hexons", color: c.hexons, facets: cutHexons },
          {
            key: "capsid/pentonBases",
            color: c.pentonBases,
            dots: CORNERS.filter((v) => Math.abs(v[2]) < 0.1).map(
              (v) => [v[0] * 0.9, v[1] * 0.9, 5.6 * nm] as const,
            ),
          },
        ]
      : []),
    ...(s.full <= 0.02
      ? []
      : [
          {
            key: "dna",
            color: c.genome,
            width: s.detail ? 0.022 : 0.06,
            lines: [stretch(strand, 0, s.full)],
          },
          ...(s.detail
            ? [
                {
                  key: "coreProteins",
                  color: c.coreProteins,
                  dots: strand
                    .filter((_, i) => i % 3 === 1)
                    .map((p) => [p[0], p[1], 0.03] as const),
                },
              ]
            : []),
        ]),
  ];
}

/** The icosahedron's outline drawn in by `d`, its corners sharp. */
function inset6(d: number): Vec[] {
  // Every side is out about as far from the middle as the next.
  const far = HEX.map((p, i): number => {
    const q = HEX[(i + 1) % 6]!;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return (p[0] * q[1] - p[1] * q[0]) / l;
  });
  return HEX.map((_, i): Vec => {
    // Where the two sides that meet here, each drawn in, cross.
    const side = (k: number): [Vec, Vec] => {
      const p = HEX[k % 6]!;
      const q = HEX[(k + 1) % 6]!;
      const f = (far[k % 6]! - d) / far[k % 6]!;
      return [
        [p[0] * f, p[1] * f],
        [q[0] * f, q[1] * f],
      ];
    };
    const [a, b] = side(i + 5);
    const [e, f] = side(i);
    const r: Vec = [b[0] - a[0], b[1] - a[1]];
    const t: Vec = [f[0] - e[0], f[1] - e[1]];
    const den = r[0] * t[1] - r[1] * t[0];
    const u = ((e[0] - a[0]) * t[1] - (e[1] - a[1]) * t[0]) / den;
    return [a[0] + r[0] * u, a[1] + r[1] * u];
  });
}

// ----- An enveloped virus ------------------------------------------------------------------

/** How thick a membrane is, in nanometers. */
export const BILAYER = 4.5;

/** How many of `n` spread over a ball lie along a cut through its middle. */
export const along = (n: number): number => Math.round(Math.sqrt(Math.PI * n));

/** One spike, standing up from [0, 0]: its stalk's lines and its head. */
function spike(
  t: Spikes,
  nm: number,
  fine: boolean,
): { stalk: Vec[][]; head: Vec[]; width: number; glint: Vec } {
  const l = t.length * nm;
  const w = nm * (fine ? 1 : 1.35);
  switch (t.shape) {
    case "club":
      return {
        stalk: [
          [
            [0, -0.01],
            [0, l * 0.28],
            [0, l * 0.5],
          ],
        ],
        head: [
          [-1.7 * w, l * 0.42],
          [1.7 * w, l * 0.42],
          [4.4 * w, l * 0.72],
          [5.6 * w, l * 0.9],
          [3.4 * w, l * 1],
          [0, l * 0.94],
          [-3.4 * w, l * 1],
          [-5.6 * w, l * 0.9],
          [-4.4 * w, l * 0.72],
        ],
        width: 2.4 * w,
        glint: [-1.6 * w, l * 0.8],
      };
    case "rod":
      return {
        stalk: [],
        head: [
          [-1.6 * w, -0.01],
          [1.6 * w, -0.01],
          [1.5 * w, l * 0.42],
          [2.5 * w, l * 0.66],
          [2.4 * w, l * 0.94],
          [0, l],
          [-2.4 * w, l * 0.94],
          [-2.5 * w, l * 0.66],
          [-1.5 * w, l * 0.42],
        ],
        width: 0,
        glint: [-0.8 * w, l * 0.78],
      };
    case "mushroom":
      return {
        stalk: [
          [
            [0, -0.01],
            [0, l * 0.35],
            [0, l * 0.72],
          ],
        ],
        head: [
          [-3.6 * w, l * 0.66],
          [0, l * 0.62],
          [3.6 * w, l * 0.66],
          [4.4 * w, l * 0.84],
          [3 * w, l],
          [0, l * 1.02],
          [-3 * w, l],
          [-4.4 * w, l * 0.84],
        ],
        width: 1.5 * w,
        glint: [-1.6 * w, l * 0.88],
      };
    case "knob":
      return {
        stalk: [-1.7, 0, 1.7].map((x): Vec[] => [
          [x * 1.3 * w, -0.01],
          [x * w, l * 0.25],
          [x * 0.8 * w, l * 0.5],
        ]),
        head: [
          [-3.4 * w, l * 0.4],
          [0, l * 0.36],
          [3.4 * w, l * 0.4],
          [5.2 * w, l * 0.68],
          [3.6 * w, l * 0.97],
          [0, l * 0.88],
          [-3.6 * w, l * 0.97],
          [-5.2 * w, l * 0.68],
        ],
        width: 1.2 * w,
        glint: [-2 * w, l * 0.72],
      };
  }
}

/** Where one spike stands, its foot, its way out, and how foreshortened. */
export interface Foot {
  readonly at: Vec;
  readonly turn: number;
  readonly k: number;
}

/** One kind of spike at each of these feet, as layers. */
export function spikesAt(
  t: Spikes,
  feet: readonly Foot[],
  nm: number,
  fine: boolean,
): Layer[] {
  if (feet.length === 0) {
    return [];
  }
  const one = spike(t, nm, fine);
  const at = (p: Vec, f: Foot): Vec => {
    const q: Vec = [p[0], p[1] * f.k];
    return put(q, f.at, f.turn - Math.PI / 2);
  };
  return [
    ...(one.stalk.length === 0
      ? []
      : [
          {
            key: t.part,
            color: darker(t.color, 0.12),
            width: one.width,
            lines: feet.flatMap((f) =>
              one.stalk.map((l) => l.map((p) => at(p, f))),
            ),
          },
        ]),
    {
      key: t.part,
      color: t.color,
      loops: feet.map((f) => one.head.map((p) => at(p, f))),
    },
    ...(fine
      ? [
          {
            key: t.part,
            color: lighter(t.color, 0.16),
            dots: feet.map((f) => {
              const p = at(one.glint, f);
              return [p[0], p[1], 1.3 * nm] as const;
            }),
          },
        ]
      : []),
  ];
}

/** Which kind each of `n` spikes in a row is, each kind spread evenly. */
function kinds(spikes: readonly Spikes[], n: number): number[] {
  const all = spikes.reduce((s, t) => s + t.count, 0);
  const owed = spikes.map(() => 0.35);
  return Array.from({ length: n }, () => {
    spikes.forEach((t, i) => {
      owed[i] = owed[i]! + t.count / all;
    });
    const i = owed.indexOf(Math.max(...owed));
    owed[i] = owed[i]! - 1;
    return i;
  });
}

const ringOf = (r: number, n = 40): Vec[] =>
  Array.from({ length: n }, (_, i) => spoke([0, 0], r, (i / n) * TAU));

/** The feet of every spike along the cut, by kind. */
export function rim(b: VirusBuild, fine: boolean): Foot[][] {
  const all = b.spikes.reduce((s, t) => s + t.count, 0);
  if (all === 0) {
    return b.spikes.map(() => []);
  }
  const n = fine ? along(all) : Math.min(15, along(all));
  const which = kinds(b.spikes, n);
  return b.spikes.map((t, k) =>
    which.flatMap((w, i): Foot[] => {
      if (w !== k) {
        return [];
      }
      const loose = t.shape === "club" ? 0.5 : t.shape === "knob" ? 0.2 : 0.06;
      const a =
        ((i + 0.3 * (hashed(i, b.seed + 2) - 0.5)) / n) * TAU + Math.PI / 2;
      return [
        {
          at: spoke([0, 0], 1, a),
          turn: a + loose * (hashed(i, b.seed + 5) - 0.5),
          k: 1,
        },
      ];
    }),
  );
}

/** A virus's envelope as a ring: a bilayer, its leaflets' heads in rows. */
function envelopeLayers(b: VirusBuild, nm: number, fine: boolean): Layer[] {
  const c = b.colors;
  const t = BILAYER * nm * (fine ? 1 : 1.7);
  const r = 1 - t / 2;
  const heads = (at: number): [number, number, number][] => {
    const h = t * 0.2;
    const n = Math.floor((TAU * at) / (h * 2.1));
    return Array.from({ length: n }, (_, i) => {
      const p = spoke([0, 0], at, (i / n) * TAU);
      return [p[0], p[1], h];
    });
  };
  return [
    { key: "envelope", color: c.interior, loops: [ringOf(r)] },
    {
      key: "envelope",
      color: fine ? mix(c.envelope, "#ffffff", 0.62) : c.envelope,
      width: t,
      rings: [ringOf(r)],
    },
    ...(fine
      ? [
          {
            key: "envelope",
            color: c.envelope,
            dots: [...heads(1 - t * 0.2), ...heads(1 - t * 0.8)],
          },
        ]
      : []),
  ];
}

/** Proteins through the envelope, each kind spread round it. */
function studLayers(b: VirusBuild, nm: number): Layer[] {
  return b.studs.map((t, k): Layer => {
    const n = along(t.count);
    return {
      key: t.part,
      color: t.color,
      width: 3.4 * nm,
      lines: Array.from({ length: n }, (_, i) => {
        const a = ((i + 0.35 + 0.23 * k) / n) * TAU + Math.PI / 2;
        return [1.012, 1 - (BILAYER * nm) / 2, 1 - (BILAYER + 1.6) * nm].map(
          (r) => spoke([0, 0], r, a),
        );
      }),
    };
  });
}

/** Beads of protein with the strand wound through them, to fill a ball. */
export function beads(
  r: number,
  bead: number,
  n: number,
): { beads: Vec[]; strand: Vec[] } {
  // Placed as seeds are in a sunflower, and strung round the outside and
  // then round within.
  const placed = Array.from({ length: n }, (_, i) =>
    spoke([0, 0], (r - bead) * Math.sqrt((i + 0.5) / n), i * 2.39996 + 0.5),
  );
  const round = (p: Vec): number => libm.atan2(p[1], p[0]);
  const ringed = (from: number, to: number): Vec[] =>
    placed.slice(from, to).sort((a, b) => round(a) - round(b));
  const core = Math.round(n * 0.4);
  const order = [
    ...ringed(core, n),
    ...ringed(Math.min(3, core), core).reverse(),
    ...ringed(0, Math.min(3, core)),
  ];
  const strand = order.flatMap((p, i) =>
    Array.from({ length: 7 }, (_, j) =>
      spoke(p, bead * 0.66, i * 1.3 + (j / 6) * TAU * 0.86),
    ),
  );
  return { beads: order, strand };
}

/**
 * The rods of a genome in segments, side by side in two rows, the back
 * one seen between those of the front, so every one can be counted; the
 * longest in the middle, where there is room for them.
 */
function rods(b: VirusBuild, nm: number): { line: Vec[]; back: boolean }[] {
  const wide = 14 * nm;
  const n = b.segments.length;
  const most = Math.max(...b.segments);
  const slots = Array.from({ length: n }, (_, j) => j).sort(
    (i, j) => Math.abs(i - (n - 1) / 2) - Math.abs(j - (n - 1) / 2),
  );
  return b.segments
    .toSorted((p, q) => q - p)
    .map((bases, i) => {
      const slot = slots[i]!;
      const back = slot % 2 === 1;
      const x = (slot - (n - 1) / 2) * wide * 0.8;
      const half = Math.min(
        55 * nm * (bases / most),
        Math.sqrt(Math.max(0.02, 0.64 - x * x)) - wide / 2 - 0.04,
      );
      const y = back ? 0.06 : -0.04;
      return {
        line: [-1, -0.5, 0, 0.5, 1].map((t): Vec => [
          x + 0.012 * libm.sin(3 * t + i),
          y + t * half,
        ]),
        back,
      };
    });
}

/** A line winding up a rod, as a strand does round it. */
const winding = (line: readonly Vec[], half: number, pitch: number): Vec[] => {
  const a = line[0]!;
  const z = line.at(-1)!;
  const long = Math.hypot(z[0] - a[0], z[1] - a[1]);
  const n = Math.max(2, Math.round(long / pitch)) * 4;
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const p = mid(a, z, i / n);
    return [p[0] + half * libm.sin((i / 4) * TAU), p[1]];
  });
};

/** A cone's outline, its wide end up, closed round at both. */
export function cone(b: VirusBuild, nm: number): Vec[] {
  const [long, broad] = b.cone;
  const w = (broad / 2) * nm;
  const tip = w * 0.36;
  const y1 = (long / 2) * nm;
  const top = Array.from({ length: 9 }, (_, i): Vec => {
    const a = (i / 8) * Math.PI;
    return [w * libm.cos(a), y1 - w + w * 0.98 * libm.sin(a)];
  });
  const foot = Array.from({ length: 6 }, (_, i): Vec => {
    const a = Math.PI + (i / 5) * Math.PI;
    return [tip * libm.cos(a), -y1 + tip + tip * libm.sin(a)];
  });
  return [...top, ...foot];
}

/** What an envelope holds, without it: what a cell is given. */
export function coreLayers(b: VirusBuild, s: State): Layer[] {
  const c = b.colors;
  const nm = 2 / b.size;
  switch (b.core) {
    case "beads": {
      const r = 7.5 * nm;
      const { beads: at, strand } = beads(0.88, r, 17);
      return [
        {
          key: "nucleocapsid",
          color: c.coreProteins,
          dots: at.map((p) => [p[0], p[1], r] as const),
        },
        {
          key: "nucleocapsid",
          color: lighter(c.coreProteins, 0.08),
          dots: at.map((p) => [p[0], p[1], r * 0.8] as const),
        },
        {
          key: "rna",
          color: c.genome,
          width: (s.detail ? 2 : 4) * nm,
          lines: [strand],
        },
      ];
    }
    case "segments": {
      const all = rods(b, nm);
      const half = 7 * nm;
      const front = all
        .filter((r) => !r.back)
        .map((r) => ribbon(r.line, () => half * 1.1));
      const hidden = (p: Vec): boolean => front.some((l) => inside(l, p));
      /** What shows of a strand on a rod that others stand before. */
      const shown = (line: readonly Vec[]): Vec[][] => {
        const runs: Vec[][] = [[]];
        for (const p of line) {
          if (hidden(p)) {
            runs.push([]);
          } else {
            runs.at(-1)!.push(p);
          }
        }
        return runs.filter((q) => q.length > 2);
      };
      const layers = (behind: boolean): Layer[] => {
        const mine = all.filter((r) => r.back === behind);
        const color = behind ? darker(c.coreProteins, 0.07) : c.coreProteins;
        return [
          {
            key: "nucleocapsid",
            color,
            loops: mine.map((r) => ribbon(r.line, () => half)),
          },
          ...(s.detail
            ? [
                {
                  key: "nucleocapsid",
                  color: lighter(color, 0.09),
                  loops: mine.map((r) => ribbon(r.line, () => half * 0.72)),
                },
              ]
            : []),
          {
            key: "rna",
            color: behind ? darker(c.genome, 0.05) : c.genome,
            width: (s.detail ? 2 : 3.6) * nm,
            lines: mine.flatMap((r) => {
              const line = winding(r.line, half * 0.72, 9 * nm);
              return behind ? shown(line) : [line];
            }),
          },
          ...(s.detail
            ? [
                {
                  key: "polymerase",
                  color: c.enzymes,
                  dots: mine
                    .map((r) => {
                      const p = r.line.at(-1)!;
                      return [p[0], p[1] + half * 0.5, half * 0.62] as const;
                    })
                    .filter((p) => !behind || !hidden([p[0], p[1]])),
                },
              ]
            : []),
        ];
      };
      return [...layers(true), ...layers(false)];
    }
    case "cone": {
      const loop = cone(b, nm);
      const wide = (b.cone[1] / 2) * nm;
      const y = (b.cone[0] / 2) * nm - wide;
      const strands = [0, 1].map((i) =>
        tangle(
          // Two strands, side by side down the cone, so both can be told.
          inset(loop, 0.15).map(([x, v]): Vec => [
            x,
            clamp(v, y - wide * (0.1 + 1.5 * i), y + wide * (1.2 - 1.3 * i)),
          ]),
          s.detail ? 15 : 8,
          2 + 4 * i,
          2.2 + 0.4 * i,
        ),
      );
      const lattice = s.detail
        ? hexCells(loop, 10 * nm).map((p) => [p[0], p[1], 3.4 * nm] as const)
        : [];
      return [
        { key: "capsid", color: c.capsid, loops: [loop] },
        ...(lattice.length === 0
          ? []
          : [
              {
                key: "capsid",
                color: lighter(c.capsid, 0.1),
                dots: lattice,
              },
            ]),
        {
          key: "capsid",
          color: mix(c.capsid, c.interior, 0.82),
          loops: [inset(loop, 6.5 * nm)],
        },
        {
          key: "rna",
          color: c.genome,
          width: (s.detail ? 2 : 4.2) * nm,
          lines: strands,
        },
        ...(s.detail
          ? [
              {
                key: "reverseTranscriptase",
                color: c.enzymes,
                dots: (
                  [
                    [-0.1, y - 0.12],
                    [0.13, y + 0.1],
                  ] as const
                ).map(([x, v]) => [x, v, 4.4 * nm] as const),
              },
              {
                key: "integrase",
                color: c.pentonBases,
                dots: (
                  [
                    [0.06, y - 0.28],
                    [-0.06, y + 0.22],
                  ] as const
                ).map(([x, v]) => [x, v, 3.2 * nm] as const),
              },
            ]
          : []),
      ];
    }
  }
}

/** Places of a hexagonal lattice along the inside of a loop's edge. */
function hexCells(loop: readonly Vec[], step: number): Vec[] {
  const line = inset(loop, step * 0.36);
  let long = 0;
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length]!;
    long += Math.hypot(p[0] - q[0], p[1] - q[1]);
  });
  const n = Math.round(long / step);
  return Array.from(
    { length: n },
    (_, i) => stretch([...line, line[0]!], i / n, 1)[0]!,
  );
}

function enveloped(b: VirusBuild, s: State, cut: boolean): Layer[] {
  const c = b.colors;
  const nm = 2 / b.size;
  const feet = s.bare ? b.spikes.map(() => []) : rim(b, s.detail);
  const round = b.spikes.flatMap((t, i) => spikesAt(t, feet[i]!, nm, s.detail));
  if (!cut) {
    const all = b.spikes.reduce((n, t) => n + t.count, 0);
    // Each kind as many as there are of it, dealt out at random.
    const which = b.spikes
      .flatMap((t, k) => Array.from({ length: t.count }, () => k))
      .map((k, i) => ({ k, at: hashed(i, b.seed + 11) }))
      .sort((p, q) => p.at - q.at)
      .map(({ k }) => k);
    // Spread over the ball as evenly as seeds in a sunflower.
    const ball = which.map((kind, i) => {
      const z = 1 - (2 * (i + 0.5)) / all;
      const a = i * 2.39996;
      const r = Math.sqrt(1 - z * z);
      return { kind, p: [r * libm.cos(a), z, r * libm.sin(a)] as V3 };
    });
    // One that would stand before a spike drawn from the side, at the edge,
    // is left out: each is seen once.
    const edge = feet.flat().map((f) => f.at);
    const apart = all > 100 ? 0 : 0.3;
    const near = ball.filter(
      ({ p }) =>
        p[2] > 0.2 &&
        edge.every((q) => {
          const r = Math.hypot(p[0], p[1]);
          return Math.hypot(p[0] / r - q[0], p[1] / r - q[1]) > apart * r;
        }),
    );
    const studs = b.studs.map((t, k): Layer => ({
      key: t.part,
      color: t.color,
      dots: Array.from({ length: Math.min(t.count, 160) }, (_, i) => {
        const m = Math.min(t.count, 160);
        const z = 1 - (2 * (i + 0.5)) / m;
        const a = i * 2.39996 + 0.9 + k;
        const r = Math.sqrt(1 - z * z);
        return [r * libm.cos(a), z, r * libm.sin(a)] as V3;
      })
        .filter((p) => p[2] > 0.15)
        .map((p) => [p[0] * 0.97, p[1] * 0.97, 1.9 * nm] as const),
    }));
    return [
      ...round,
      { key: "envelope", color: darker(c.envelope, 0.06), loops: [ringOf(1)] },
      {
        key: "envelope",
        color: c.envelope,
        loops: [ringOf(0.9).map(([x, y]): Vec => [x - 0.05, y + 0.07])],
      },
      {
        key: "envelope",
        color: lighter(c.envelope, 0.035),
        loops: [ringOf(0.55).map(([x, y]): Vec => [x - 0.2, y + 0.26])],
      },
      ...studs,
      ...b.spikes.flatMap((t, i) => {
        const mine = near.filter((q) => q.kind === i);
        const r = (t.shape === "rod" ? 2.9 : 5.4) * nm;
        const tip = 1 + t.length * nm * 0.9;
        // Seen from above its head, with its side toward the edge.
        return [
          {
            key: t.part,
            color: mix(t.color, "#23202b", 0.32),
            width: r * (t.shape === "rod" ? 1.4 : 0.75),
            lines: mine.map(({ p }): Vec[] => [
              [p[0], p[1]],
              [p[0] * (1 + tip) * 0.5, p[1] * (1 + tip) * 0.5],
              [p[0] * tip, p[1] * tip],
            ]),
          },
          {
            key: t.part,
            color: t.color,
            dots: mine.map(({ p }) => [p[0] * tip, p[1] * tip, r] as const),
          },
          {
            key: t.part,
            color: lighter(t.color, 0.14),
            dots: mine.map(
              ({ p }) =>
                [
                  p[0] * tip - r * 0.25,
                  p[1] * tip + r * 0.28,
                  r * 0.4,
                ] as const,
            ),
          },
        ];
      }),
    ];
  }
  const within = 1 - (BILAYER + 4) * nm;
  const protease: Layer[] =
    b.core === "cone" && s.detail && s.mature
      ? [
          {
            key: "protease",
            color: c.fibers,
            dots: [0.5, 2.9, 4.1].map((a) => {
              const p = spoke([0, 0], 0.72, a);
              return [p[0], p[1], 3 * nm] as const;
            }),
          },
        ]
      : [];
  return [
    ...round,
    ...envelopeLayers(b, nm, s.detail),
    ...(s.detail ? studLayers(b, nm) : []),
    ...(b.matrix && s.detail
      ? [
          {
            key: "matrix",
            color: c.matrix,
            dots: Array.from({
              length: Math.round((TAU * within) / (5 * nm)),
            }).map((_, i, l) => {
              const p = spoke([0, 0], within, (i / l.length) * TAU);
              return [p[0], p[1], 2.1 * nm] as const;
            }),
          },
        ]
      : []),
    ...protease,
    ...(s.full <= 0.02
      ? []
      : s.mature
        ? coreLayers(b, s)
        : [
            // Before its core has taken shape, its proteins line it.
            {
              key: "capsid",
              color: c.capsid,
              width: 13 * nm,
              rings: [ringOf(0.72)],
            },
            {
              key: "rna",
              color: c.genome,
              width: 4.5 * nm,
              lines: [tangle(ringOf(0.5), 9, 2)],
            },
          ]),
  ];
}

// ----- A tailed phage -----------------------------------------------------------------------

/** A prolate head's corners, its foot at [0, 0], and its faces. */
function headOf(b: VirusBuild): {
  corners: V3[];
  faces: [number, number, number][];
} {
  const long = b.tailed.head;
  const r = b.size / 2 / libm.sin((2 * Math.PI) / 5);
  const cap = (r * (1 - 1 / Math.sqrt(5))) / (2 / Math.sqrt(5));
  const ringAt = (y: number, half: number): V3[] =>
    [0, 1, 2, 3, 4].map((k): V3 => {
      const a = ((k + half) / 5) * TAU;
      return [r * libm.sin(a), y, r * libm.cos(a)];
    });
  const corners: V3[] = [
    [0, long, 0],
    ...ringAt(long - cap, 0),
    ...ringAt(cap, 0.5),
    [0, 0, 0],
  ];
  const faces: [number, number, number][] = [];
  for (let k = 0; k < 5; k++) {
    const up = (i: number): number => 1 + (i % 5);
    const low = (i: number): number => 6 + (i % 5);
    faces.push(
      [0, up(k), up(k + 1)],
      [up(k), up(k + 1), low(k)],
      [low(k), low(k + 1), up(k + 1)],
      [11, low(k), low(k + 1)],
    );
  }
  return { corners, faces };
}

/** A head's outline from the side, its foot at [0, 0]. */
export function headOutline(b: VirusBuild): Vec[] {
  const { corners } = headOf(b);
  const w = b.size / 2;
  const y1 = corners[1]![1];
  const y0 = corners[6]![1];
  return [
    [0, 0],
    [w, y0],
    [w, y1],
    [0, b.tailed.head],
    [-w, y1],
    [-w, y0],
  ];
}

/** How far up a phage's head stands on its tail, by how far it is contracted. */
export const neckOf = (b: VirusBuild, drawn: number): number =>
  b.tail === "flexible"
    ? b.tailed.plate + spanOf(b.tailed.tail)
    : lerp(b.tailed.plate, b.tailed.plate * 0.45, drawn) +
      lerp(b.tailed.tail, b.tailed.contracted, drawn);

/** How far a flexible tail bends to either side, as a share of its length. */
const BEND = 0.08;

/** How far apart the ends of a flexible tail are: it bends once each way. */
const spanOf = (tail: number): number =>
  tail * (1 - Math.PI * Math.PI * BEND * BEND);

/** How far its tube stands out below its baseplate, contracted. */
export const reachOf = (b: VirusBuild, drawn: number): number =>
  b.tail === "flexible"
    ? 0
    : Math.max(0, b.tailed.tail + b.tailed.plate - neckOf(b, drawn));

/** The turns its fibers stand at round it, so that none hides another. */
const FIBER_TURN = 0.26;

/** A long tail fiber from the baseplate out to its knee and down to its foot. */
function legs(b: VirusBuild, folded: number): Vec[][] {
  const { fibers, fiber, baseplate, plate, tail } = b.tailed;
  // Folded, they lie up along the sheath and the side of the head, or a
  // shorter one along the tail alone.
  const up: readonly Vec[] =
    b.tail === "flexible"
      ? [0, 0.25, 0.5, 0.75, 1].map((k): Vec => [
          lerp(baseplate / 2, 9 + b.tailed.sheath / 2, Math.min(1, 4 * k)),
          plate * 0.75 + fiber * k,
        ])
      : [
          [baseplate / 2, plate * 0.75],
          [baseplate * 0.4, plate + tail * 0.4],
          [baseplate * 0.4, plate + tail * 0.8],
          [b.size * 0.5, plate + tail + 18],
          [b.size * 0.54, plate + tail + fiber * 0.42],
        ];
  return Array.from({ length: fibers }, (_, i): Vec[] => {
    const turn = libm.cos((i / fibers) * TAU + FIBER_TURN);
    const hip: Vec = [baseplate / 2, plate * 0.75];
    const foot: Vec = [baseplate / 2 + fiber * 0.5, 2];
    // Its two halves are as long as each other, jointed at the knee.
    const half = fiber / 2;
    const m = mid(hip, foot);
    const d = Math.hypot(foot[0] - hip[0], foot[1] - hip[1]);
    const bend = Math.sqrt(Math.max(0, half * half - (d * d) / 4));
    const knee: Vec = [
      m[0] - ((foot[1] - hip[1]) / d) * bend,
      m[1] + ((foot[0] - hip[0]) / d) * bend,
    ];
    return [hip, mid(hip, knee), knee, mid(knee, foot), foot].map(
      (p, k): Vec => {
        const [x, y] = mid(p, up[k]!, folded);
        return [x * turn, y];
      },
    );
  });
}

/** A head's DNA: one strand wound back and forth in layers, its end by the tail. */
export function wound(b: VirusBuild, rows: number): Vec[] {
  const loop = inset(headOutline(b), 8.5);
  const [, y0, , y1] = boxOf(loop);
  const at = (y: number): number => {
    const w = b.size / 2 - 8.5;
    const { corners } = headOf(b);
    const lo = corners[6]![1];
    const hi = corners[1]![1];
    const k =
      y < lo
        ? (y - 6) / (lo - 6)
        : y > hi
          ? (b.tailed.head - 6 - y) / (b.tailed.head - 6 - hi)
          : 1;
    return w * clamp(k, 0.05, 1);
  };
  const out: Vec[] = [];
  for (let i = 0; i < rows; i++) {
    const y = lerp(y0 + 5, y1 - 5, i / (rows - 1));
    const w = at(y);
    const way = i % 2 === 0 ? 1 : -1;
    for (const t of [-0.94, -0.4, 0.4, 0.94]) {
      out.push([way * t * w, y + 1.6 * t * way]);
    }
  }
  return out;
}

/** A flexible tail: a bare tube of rings, and the tip it ends in. */
function bentTail(b: VirusBuild, s: State): Layer[] {
  const c = b.colors;
  const t = b.tailed;
  const neck = neckOf(b, 0);
  const heavy = s.detail ? 1 : 1.5;
  const at = (u: number): Vec => [
    t.tail * BEND * libm.sin(u * TAU),
    lerp(t.plate - 2, neck + 1, u),
  ];
  const line = Array.from({ length: 33 }, (_, i) => at(i / 32));
  const legsOf = s.bare ? [] : legs(b, s.folded);
  const ring = t.sheath / 2 - 0.6;
  return [
    ...(legsOf.length === 0
      ? []
      : [
          {
            key: "tailFibers",
            color: c.fibers,
            width: 2.4 * heavy,
            lines: legsOf,
          },
        ]),
    {
      key: "tail",
      color: c.sheath,
      width: t.sheath * heavy,
      lines: [line],
    },
    ...(s.detail
      ? [
          {
            key: "tail",
            color: lighter(c.sheath, 0.1),
            width: 1.5,
            lines: Array.from({ length: RINGS }, (_, i): Vec[] => {
              const u = (i + 0.5) / RINGS;
              const [a, z] = [
                at(Math.max(0, u - 0.01)),
                at(Math.min(1, u + 0.01)),
              ];
              const d = Math.hypot(z[0] - a[0], z[1] - a[1]);
              const n: Vec = [(z[1] - a[1]) / d, (a[0] - z[0]) / d];
              const p = at(u);
              return [
                [p[0] - n[0] * ring, p[1] - n[1] * ring],
                [p[0] + n[0] * ring, p[1] + n[1] * ring],
              ];
            }),
          },
        ]
      : []),
    {
      key: "tailTip",
      color: c.fibers,
      width: 3 * heavy,
      lines: [
        [
          [0, t.short + 1],
          [0, 0],
        ],
      ],
    },
    {
      key: "tailTip",
      color: c.baseplate,
      facets: [
        [
          [-t.sheath * 0.3 * heavy, t.short],
          [t.sheath * 0.3 * heavy, t.short],
          [(t.baseplate / 2) * heavy, t.plate - 3],
          [(t.sheath / 2) * heavy, t.plate + 2],
          [(-t.sheath / 2) * heavy, t.plate + 2],
          [(-t.baseplate / 2) * heavy, t.plate - 3],
        ],
      ],
    },
  ];
}

/** The rings of protein a flexible tail's tube is a stack of. */
const RINGS = 32;

function phage(b: VirusBuild, s: State, cut: boolean): Layer[] {
  const tail = b.tail === "flexible" ? bentTail(b, s) : sheathed(b, s);
  return [...tail, ...headLayers(b, s, cut)];
}

/** A tail in its sheath, on its baseplate and its fibers. */
function sheathed(b: VirusBuild, s: State): Layer[] {
  const c = b.colors;
  const t = b.tailed;
  const neck = neckOf(b, s.drawn);
  const plate = lerp(t.plate, t.plate * 0.45, s.drawn);
  const thick = lerp(t.sheath, t.swollen, s.drawn);
  const wide = lerp(t.baseplate, t.baseplate * 1.17, s.drawn);
  const out = reachOf(b, s.drawn);
  const box = (x: number, y0: number, y1: number, x1 = x): Vec[] => [
    [-x, y0],
    [x, y0],
    [x1, y1],
    [-x1, y1],
  ];
  const all = legs(b, s.folded);
  const heavy = s.detail ? 1 : 1.8;
  const legLayers: Layer[] = s.bare
    ? []
    : [
        {
          key: "tailFibers",
          color: c.fibers,
          width: 3.2 * heavy,
          lines: all.map((l) => l.slice(0, 3)),
        },
        {
          key: "tailFibers",
          color: c.fibers,
          width: 2.6 * heavy,
          lines: all.map((l) => l.slice(2)),
        },
        ...(s.detail
          ? [
              {
                key: "tailFibers",
                color: darker(c.fibers, 0.1),
                dots: all.flatMap((l) =>
                  [l[0]!, l[2]!, l[4]!].map(([x, y]) => [x, y, 3.2] as const),
                ),
              },
            ]
          : []),
      ];
  const bands = s.detail ? 12 : 0;
  return [
    ...legLayers,
    ...(out < 0.5
      ? []
      : [
          {
            key: "tail/tube",
            color: c.tube,
            facets: [
              [...box(t.tube / 2, -out + 4, neck)],
              [
                [-t.tube / 2, -out + 4.01],
                [0, -out - 3],
                [t.tube / 2, -out + 4.01],
              ],
            ] as Vec[][],
          },
        ]),
    ...(s.detail && !s.bare
      ? [
          {
            key: "shortFibers",
            color: mix(c.fibers, c.baseplate, 0.4),
            width: 2.6,
            lines: [-0.8, -0.45, 0.45, 0.8].map((x): Vec[] => {
              // Folded under the baseplate, until it opens.
              const hip: Vec = [x * wide * 0.42, plate * 0.35];
              const foot: Vec = [
                x * lerp(t.baseplate * 0.2, wide * 0.62, s.drawn),
                lerp(-1, 1, s.drawn),
              ];
              return [hip, mid(hip, foot), foot];
            }),
          },
        ]
      : []),
    {
      key: "tail/sheath",
      color: s.detail ? darker(c.sheath, 0.08) : c.sheath,
      facets: [box(thick / 2, plate * 0.8, neck)],
    },
    ...(bands === 0
      ? []
      : [
          {
            key: "tail/sheath",
            color: lighter(c.sheath, 0.06),
            loops: Array.from({ length: bands }, (_, i) => {
              const h = (neck - plate - 4) / bands;
              const y = plate + 1 + (i + 0.5) * h;
              return ribbon(
                [
                  [-thick / 2 + h * 0.36, y - h * 0.1],
                  [0, y + h * 0.1],
                  [thick / 2 - h * 0.36, y - h * 0.1],
                ],
                () => h * 0.36,
              );
            }),
          },
        ]),
    {
      key: "tail/baseplate",
      color: c.baseplate,
      facets: [
        [
          [-wide * 0.5, plate * 0.45],
          [-wide * 0.36, 0],
          [wide * 0.36, 0],
          [wide * 0.5, plate * 0.45],
          [thick * 0.62, plate],
          [-thick * 0.62, plate],
        ],
      ],
    },
    ...(s.detail
      ? [
          {
            key: "tail/baseplate",
            color: lighter(c.baseplate, 0.1),
            facets: [
              [
                [-wide * 0.4, plate * 0.46],
                [wide * 0.4, plate * 0.46],
                [thick * 0.5, plate * 0.86],
                [-thick * 0.5, plate * 0.86],
              ] as Vec[],
            ],
          },
          {
            key: "whiskers",
            color: lighter(c.fibers, 0.12),
            width: 1.6,
            lines: [-1, -0.55, 0.55, 1].map((x): Vec[] => [
              [x * 12, neck - 1],
              [x * 30, neck - 3 + 4 * Math.abs(x)],
              [x * 46, neck + 7],
            ]),
          },
          {
            key: "collar",
            color: darker(c.baseplate, 0.04),
            facets: [box(15, neck - 5, neck + 3, 12)],
          },
        ]
      : []),
  ];
}

/** A phage's head on its tail, cut open to its DNA or whole. */
function headLayers(b: VirusBuild, s: State, cut: boolean): Layer[] {
  const c = b.colors;
  const neck = neckOf(b, s.drawn);
  const up = ([x, y]: Vec): Vec => [x, y + neck];
  const head = headOutline(b).map(up);
  const inner = inset(headOutline(b), 6).map(up);
  const rows = s.detail ? 12 : 6;
  const strand = wound(b, rows).map(up);
  const { corners, faces } = headOf(b);
  return [
    ...(cut
      ? [
          { key: "capsid", color: c.capsid, facets: [head] },
          { key: "capsid", color: c.interior, facets: [inner] },
          ...(s.full <= 0.02
            ? []
            : [
                {
                  key: "dna",
                  color: c.genome,
                  width: s.detail ? 3 : 5.5,
                  lines: [stretch(strand, 0, s.full)],
                },
              ]),
        ]
      : faces
          .filter(
            ([i, j, k]) =>
              outFrom(corners, b.tailed.head / 2, i, j, k)[2] > 1e-6,
          )
          .map(([i, j, k]): Layer => {
            const n = outFrom(corners, b.tailed.head / 2, i, j, k);
            return {
              key: "capsid",
              color: mix(
                darker(c.capsid, 0.1),
                lighter(c.capsid, 0.14),
                clamp(dot(n, LIGHT), 0, 1),
              ),
              facets: [
                [i, j, k].map((q) => up([corners[q]![0], corners[q]![1]])),
              ],
            };
          })),
  ];
}

/** A face's way out of a head whose middle is `y` up. */
function outFrom(
  corners: readonly V3[],
  y: number,
  i: number,
  j: number,
  k: number,
): V3 {
  const at = (q: number): V3 => [
    corners[q]![0],
    corners[q]![1] - y,
    corners[q]![2],
  ];
  return outOf(at(i), at(j), at(k));
}

/** A virus's layers in its own frame, cut open or whole. */
export function layersOf(b: VirusBuild, s: State, cut = true): Layer[] {
  switch (b.form) {
    case "icosahedral":
      return icosahedral(b, s, cut);
    case "enveloped":
      return enveloped(b, s, cut);
    case "phage":
      return phage(b, s, cut);
    case "helical":
      return helical(b, cut);
    case "bullet":
      return bullet(b, s, cut);
  }
}

/** Dots scattered in a loop, no two touching. */
export function scattered(
  loop: readonly Vec[],
  n: number,
  r: number,
  seed: number,
  clear: (p: Vec) => boolean = () => true,
): [number, number, number][] {
  const [x0, y0, x1, y1] = boxOf(loop);
  const rnd = seeded(seed);
  const out: [number, number, number][] = [];
  for (let i = 0; i < n * 40 && out.length < n; i++) {
    const p: Vec = [lerp(x0, x1, rnd()), lerp(y0, y1, rnd())];
    if (
      inside(loop, p) &&
      clear(p) &&
      out.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > r * 4.5)
    ) {
      out.push([p[0], p[1], r]);
    }
  }
  return out;
}
