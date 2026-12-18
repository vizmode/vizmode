/**
 * The organelles a cell is drawn with (cell.ts), each cut open where its
 * inside is what tells it: a mitochondrion to its cristae, a chloroplast
 * to its grana, the nucleus to its chromatin through an envelope of two
 * membranes that meet at each pore. Each takes the places it is drawn
 * at and gives a few marks for all of them, so a cell of many stays a
 * small drawing. What a source says of each is in notebooks/assets.md.
 */

import type { Element } from "./draw.ts";
import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, seeded } from "./plant-geom.ts";
import {
  TAU,
  around,
  darker,
  dist,
  dots,
  facets,
  hoops,
  inset,
  lighter,
  mid,
  normals,
  put,
  putAll,
  ribbon,
  rings,
  soft,
  spoke,
  stretch,
  strokes,
  tubes,
} from "./cell-geom.ts";

/** Where an organelle is, how it is turned (radians) and its size. */
export interface Place {
  readonly at: Vec;
  readonly turn: number;
  /** Its length, or its diameter, in the drawing's units. */
  readonly size: number;
  readonly seed: number;
}

/** An organelle's three tones: its membrane, its body, and what is within. */
export interface Hue {
  readonly line: string;
  readonly fill: string;
  readonly core: string;
}

// ----- Mitochondria ---------------------------------------------------------------

/** A mitochondrion's midline, bent a little, and its half width along it. */
function bean(p: Place, half: number): { line: Vec[]; h: number } {
  const bend = (hashed(p.seed, 3) - 0.5) * 0.3;
  const L = p.size / 2 - half;
  const line = Array.from({ length: 9 }, (_, i): Vec => {
    const u = i / 4 - 1;
    return [u * L, bend * p.size * (0.5 - u * u)];
  });
  return { line, h: half };
}

/**
 * A mitochondrion cut along: the outer membrane, the space within it,
 * and the inner membrane round the matrix, folded into cristae from
 * either side by turns, the space running into each fold.
 */
export function mitochondria(
  places: readonly Place[],
  hue: Hue,
  wide = 0.5,
): Element[] {
  const outer: Vec[][] = [];
  const space: Vec[][] = [];
  const matrix: Vec[][] = [];
  for (const p of places) {
    const half = Math.min((p.size * wide) / 2, 0.085);
    const { line } = bean(p, half);
    const set = (pts: readonly Vec[]): Vec[] => putAll(pts, p.at, p.turn);
    const t = half * 0.17;
    outer.push(set(ribbon(line, () => half)));
    space.push(set(ribbon(line, () => half - t)));
    // The inner membrane: along the top, then back along the bottom,
    // a fold in from one side between every two from the other.
    const inner = half - 2 * t;
    const long = p.size - 2 * half + 2 * inner;
    const n = Math.max(2, Math.round(long / (half * 0.62)));
    const fine = stretch(line, 0, 1);
    const point = (x: number, y: number): Vec => {
      // Along the bent midline, its ends run on straight.
      const L = p.size / 2 - half;
      const u = clamp((x / L + 1) / 2);
      const k = u * (fine.length - 1);
      const i = Math.min(fine.length - 2, Math.floor(k));
      const a = fine[i]!;
      const b = fine[i + 1]!;
      const c = mid(a, b, k - i);
      const d = dist(a, b) || 1;
      const over = x - clamp(x, -L, L);
      const tx = (b[0] - a[0]) / d;
      const ty = (b[1] - a[1]) / d;
      return [c[0] + tx * over - ty * y, c[1] + ty * over + tx * y];
    };
    const edge = (x: number): number => {
      const L = p.size / 2 - half;
      const over = Math.max(0, Math.abs(x) - L);
      return Math.sqrt(Math.max(0, inner * inner - over * over));
    };
    const side = (top: boolean): Vec[] => {
      const out: Vec[] = [];
      const s = top ? 1 : -1;
      const step = long / n;
      const w = step * 0.15;
      for (let i = 0; i < n; i++) {
        const x = -long / 2 + step * (i + 0.5);
        const e = edge(x);
        if (i % 2 === (top ? 0 : 1) && e > inner * 0.45) {
          const deep = e * (1.15 + 0.45 * hashed(p.seed * 7 + i, 5));
          const lean = step * 0.22 * (hashed(p.seed + i, 9) - 0.5);
          const tip = s * (e - deep);
          out.push(point(x - w * 2, s * edge(x - w * 2)));
          out.push(point(x - w, s * e * 0.86));
          out.push(point(x - w + lean, tip + s * w));
          out.push(point(x + lean, tip));
          out.push(point(x + w + lean, tip + s * w));
          out.push(point(x + w, s * e * 0.86));
          out.push(point(x + w * 2, s * edge(x + w * 2)));
        } else {
          out.push(point(x, s * e));
        }
      }
      return out;
    };
    matrix.push(
      set([
        point(-long / 2, 0),
        ...side(false),
        point(long / 2, 0),
        ...side(true).reverse(),
      ]),
    );
  }
  return [
    soft(outer, hue.line, { key: "mitochondrialMembrane" }),
    soft(space, hue.fill, { key: "intermembraneSpace" }),
    soft(matrix, hue.core, { key: "mitochondrialMatrix" }),
    strokes(
      matrix.map((m) => [...m, m[0]!]),
      hue.line,
      0.0085,
      { key: "cristae" },
    ),
  ];
}

// ----- Chloroplasts ----------------------------------------------------------------

/**
 * A chloroplast cut along: two membranes round the stroma, and in it
 * the grana, stacks of flat thylakoids, joined by single ones.
 */
export function chloroplasts(places: readonly Place[], hue: Hue): Element[] {
  const outer: Vec[][] = [];
  const gap: Vec[][] = [];
  const stroma: Vec[][] = [];
  const disks: Vec[][] = [];
  const lamellae: Vec[][] = [];
  const starch: Vec[][] = [];
  for (const p of places) {
    const a = p.size / 2;
    const b = a * 0.5;
    const lens = (k: number): Vec[] =>
      putAll(
        Array.from({ length: 20 }, (_, i): Vec => {
          const t = (i / 20) * TAU;
          const c = libm.cos(t);
          return [
            (a - k) * c,
            (b - k) * libm.sin(t) * (1 - 0.16 * c * c) + 0.06 * a * c * c,
          ];
        }),
        p.at,
        p.turn,
      );
    outer.push(lens(0));
    gap.push(lens(a * 0.055));
    stroma.push(lens(a * 0.1));
    // Four or five grana across it, taller at the middle.
    const n = 4;
    const tops: Vec[] = [];
    const w = a * 0.27;
    const d = a * 0.072;
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * 2 - 1;
      const x = u * a * 0.8;
      const room = b * Math.sqrt(1 - u * 0.84 * (u * 0.84)) * 0.78;
      const count = Math.max(2, Math.floor((2 * room) / (d * 1.45)));
      const y0 = 0.06 * a * u * u + (hashed(p.seed + i, 2) - 0.5) * b * 0.1;
      for (let k = 0; k < count; k++) {
        const y = y0 + (k - (count - 1) / 2) * d * 1.45;
        disks.push(
          putAll(
            [
              [x - w / 2, y - d * 0.36],
              [x, y - d / 2],
              [x + w / 2, y - d * 0.36],
              [x + w * 0.58, y],
              [x + w / 2, y + d * 0.36],
              [x, y + d / 2],
              [x - w / 2, y + d * 0.36],
              [x - w * 0.58, y],
            ],
            p.at,
            p.turn,
          ),
        );
      }
      tops.push([x, y0]);
    }
    for (let i = 0; i + 1 < n; i++) {
      for (const s of [-1, 1]) {
        const y = s * d * 0.75;
        lamellae.push(
          putAll(
            [
              [tops[i]![0], tops[i]![1] + y],
              [
                (tops[i]![0] + tops[i + 1]![0]) / 2,
                (tops[i]![1] + tops[i + 1]![1]) / 2 + y * 1.5,
              ],
              [tops[i + 1]![0], tops[i + 1]![1] + y],
            ],
            p.at,
            p.turn,
          ),
        );
      }
    }
    const s = hashed(p.seed, 4) < 0.5 ? -1 : 1;
    const g = put([0, s * b * 0.72], p.at, p.turn);
    starch.push(
      Array.from({ length: 10 }, (_, i) => {
        const t = (i / 10) * TAU;
        return put([a * 0.13 * libm.cos(t), a * 0.07 * libm.sin(t)], g, p.turn);
      }),
    );
  }
  return [
    soft(outer, hue.line, { key: "chloroplastEnvelope" }),
    soft(gap, lighter(hue.line, 0.16)),
    soft(stroma, hue.fill, { key: "stroma" }),
    strokes(lamellae, hue.core, 0.011, { key: "lamellae" }),
    soft(starch, "#f4f1dc", { key: "starchGrains" }),
    soft(disks, hue.core, { key: "grana" }),
  ];
}

// ----- Golgi apparatus --------------------------------------------------------------

/** A Golgi apparatus's cisternae, the cis side first, about its middle. */
function cisternae(p: Place, n: number): Vec[][] {
  const step = p.size * 0.118;
  return Array.from({ length: n }, (_, k) => {
    const c = n === 1 ? 0 : k / (n - 1);
    const half =
      (p.size / 2) *
      (0.84 + 0.32 * libm.sin(Math.PI * (c * 0.8 + 0.1)) - 0.16 * c);
    const tilt = (hashed(p.seed + k, 6) - 0.5) * 0.05;
    return Array.from({ length: 9 }, (_, i): Vec => {
      const u = i / 4 - 1;
      const x = u * half + tilt * p.size;
      return put(
        [x, (k - (n - 1) / 2) * step + (0.85 * x * x) / p.size],
        p.at,
        p.turn,
      );
    });
  });
}

/**
 * The Golgi apparatus: a stack of flat sacs swollen at their rims, its
 * cis face toward the ER, vesicles come from the ER at it and budding
 * off at the trans face.
 */
export function golgi(
  places: readonly Place[],
  n: number,
  hue: Hue,
): Element[] {
  const els: Element[] = [];
  for (let k = 0; k < n; k++) {
    const u = n === 1 ? 0 : k / (n - 1);
    const lines = places.map((p) => cisternae(p, n)[k]!);
    const w = places[0]!.size;
    const half = (s: number): number => {
      const e = Math.abs(2 * s - 1);
      return w * (0.034 + 0.03 * libm.pow(e, 5));
    };
    const c = mix(hue.fill, hue.core, u);
    els.push(
      soft(
        lines.map((l) => ribbon(l, half)),
        hue.line,
        { key: `cisterna${k}` },
      ),
      soft(
        lines.map((l) =>
          ribbon(stretch(l, 0.015, 0.985), (s) => half(s) - w * 0.016),
        ),
        c,
        { key: `lumen${k}` },
      ),
    );
  }
  const buds: [number, number, number][] = [];
  for (const p of places) {
    const stack = cisternae(p, n);
    for (let i = 0; i < 9; i++) {
      const r = p.size * (0.034 + 0.016 * hashed(p.seed + i, 8));
      if (i < 4) {
        // At the rims, pinching off.
        const l = stack[(i * 2 + 1) % n]!;
        const end = i % 2 === 0 ? l.at(-1)! : l[0]!;
        const from = i % 2 === 0 ? l.at(-2)! : l[1]!;
        const d = dist(end, from) || 1;
        const g = (w2: number) =>
          [
            end[0] + ((end[0] - from[0]) / d) * w2,
            end[1] + ((end[1] - from[1]) / d) * w2,
          ] as const;
        const c = g(p.size * (0.12 + 0.05 * hashed(i, 7)));
        buds.push([c[0], c[1], r]);
      } else {
        const trans = i < 7;
        const x = (hashed(p.seed + i, 1) - 0.5) * p.size * 0.8;
        const y =
          (trans ? 1 : -1) * ((n / 2) * 0.118 + 0.1) * p.size +
          (0.85 * x * x) / p.size +
          (hashed(p.seed + i, 2) - 0.5) * 0.06 * p.size;
        const c = put([x, y], p.at, p.turn);
        buds.push([c[0], c[1], r]);
      }
    }
  }
  return [
    ...els,
    dots(buds, hue.line, { key: "golgiVesicles" }),
    dots(
      buds.map(([x, y, r]) => [x, y, r * 0.6]),
      hue.core,
    ),
  ];
}

// ----- Small round organelles ----------------------------------------------------------

const seededDots = (
  p: Place,
  n: number,
  reach: number,
  r: number,
): [number, number, number][] => {
  const rnd = seeded(p.seed * 31 + n);
  return Array.from({ length: n }, () => {
    const c = spoke(p.at, reach * Math.sqrt(rnd()), rnd() * TAU);
    return [c[0], c[1], r * (0.7 + 0.6 * rnd())];
  });
};

/** Lysosomes: one membrane round enzymes, and what they are breaking down. */
export function lysosomes(places: readonly Place[], hue: Hue): Element[] {
  const at = places.map((p) => [p.at[0], p.at[1], p.size / 2] as const);
  const bits = places.map((p) => {
    const r = p.size * 0.17;
    const c = put([p.size * 0.12, -p.size * 0.08], p.at, p.seed);
    return Array.from({ length: 7 }, (_, i) =>
      spoke(c, r * (0.75 + 0.5 * hashed(p.seed + i, 2)), (i / 7) * TAU),
    );
  });
  return [
    dots(at, hue.line, { key: "lysosomeMembrane" }),
    dots(
      at.map(([x, y, r]) => [x, y, r - 0.011]),
      hue.fill,
    ),
    soft(bits, hue.core),
    dots(
      places.flatMap((p) => seededDots(p, 9, p.size * 0.36, p.size * 0.035)),
      darker(hue.core, 0.1),
    ),
  ];
}

/** Peroxisomes: one membrane round a fine matrix and a crystalline core. */
export function peroxisomes(places: readonly Place[], hue: Hue): Element[] {
  const at = places.map((p) => [p.at[0], p.at[1], p.size / 2] as const);
  const cores = places.map((p) => {
    const r = p.size * 0.2;
    return putAll(
      [
        [-r, -r * 0.55],
        [0, -r * 0.95],
        [r, -r * 0.55],
        [r, r * 0.55],
        [0, r * 0.95],
        [-r, r * 0.55],
      ],
      p.at,
      p.seed,
    );
  });
  return [
    dots(at, hue.line, { key: "peroxisomeMembrane" }),
    dots(
      at.map(([x, y, r]) => [x, y, r - 0.01]),
      hue.fill,
    ),
    facets(cores, hue.core, { key: "crystal" }),
    strokes(
      cores.flatMap((c) => [
        [mid(c[0]!, c[1]!), mid(c[4]!, c[5]!)],
        [mid(c[1]!, c[2]!), mid(c[3]!, c[4]!)],
      ]),
      hue.fill,
      0.005,
    ),
  ];
}

/** Vesicles: a membrane round its cargo. */
export function vesicles(places: readonly Place[], hue: Hue): Element[] {
  const at = places.map((p) => [p.at[0], p.at[1], p.size / 2] as const);
  return [
    dots(at, hue.line, { key: "vesicleMembrane" }),
    dots(
      at.map(([x, y, r]) => [x, y, r * 0.66]),
      hue.fill,
    ),
  ];
}

/** Lipid droplets: no bilayer round them, only their fat. */
export function droplets(places: readonly Place[], hue: Hue): Element[] {
  const at = places.map((p) => [p.at[0], p.at[1], p.size / 2] as const);
  return [
    dots(at, hue.fill),
    dots(
      at.map(([x, y, r]) => [x - r * 0.3, y + r * 0.32, r * 0.28]),
      hue.core,
    ),
  ];
}

// ----- Endoplasmic reticulum --------------------------------------------------------------

/** Ribosomes in rows along both faces of some lines of ER. */
export function studs(
  lines: readonly (readonly Vec[])[],
  off: number,
  every: number,
  r: number,
): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const l of lines) {
    let s = every / 2;
    let run = 0;
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1]!;
      const b = l[i]!;
      const d = dist(a, b);
      if (d === 0) {
        continue;
      }
      while (s <= run + d) {
        const c = mid(a, b, (s - run) / d);
        const nx = -(b[1] - a[1]) / d;
        const ny = (b[0] - a[0]) / d;
        out.push(
          [c[0] + nx * off, c[1] + ny * off, r],
          [c[0] - nx * off, c[1] - ny * off, r],
        );
        s += every;
      }
      run += d;
    }
  }
  return out;
}

/** The width of a sheet of ER across, and of a tube, and its membrane. */
export const ER_SHEET = 0.046;
export const ER_TUBE = 0.035;
export const ER_MEMBRANE = 0.0105;

/** Rough ER: sheets folded back on themselves, studded with ribosomes. */
export function roughER(
  lines: readonly (readonly Vec[])[],
  hue: Hue,
  ribosome: string,
  r: number,
): Element[] {
  return [
    ...tubes(lines, ER_SHEET, ER_MEMBRANE, {
      membrane: hue.line,
      lumen: hue.fill,
    }),
    dots(studs(lines, ER_SHEET / 2 + r * 0.6, r * 3.6, r), ribosome, {
      key: "boundRibosomes",
    }),
  ];
}

/** Smooth ER: a network of tubes with no ribosomes on it. */
export const smoothER = (
  lines: readonly (readonly Vec[])[],
  hue: Hue,
): Element[] =>
  tubes(lines, ER_TUBE, ER_MEMBRANE, { membrane: hue.line, lumen: hue.fill });

// ----- The nucleus ----------------------------------------------------------------------------

/** The thickness of the nuclear envelope, both its membranes and the space between. */
export const ENVELOPE = 0.042;

/**
 * The envelope's pieces between its pores: each a loop, since the inner
 * membrane runs into the outer round every pore. `shrink` draws each
 * piece in about its middle, 0 whole to 1 a vesicle, and `drift` moves
 * them out, as the envelope breaks down.
 */
export function envelopePieces(
  outline: readonly Vec[],
  pores: number,
  shrink = 0,
  drift = 0,
): { readonly pieces: Vec[][]; readonly pores: { at: Vec; n: Vec }[] } {
  const total = outline.reduce(
    (s, p, i) => s + dist(p, outline[(i + 1) % outline.length]!),
    0,
  );
  const per = 8;
  const pts = around(outline, pores * per);
  const ns = normals(pts);
  const pieces: Vec[][] = [];
  const at: { at: Vec; n: Vec }[] = [];
  const gap = Math.min(0.3, 0.052 / (total / pores));
  for (let k = 0; k < pores; k++) {
    const line = Array.from({ length: per + 1 }, (_, i) => {
      const j = (k * per + i) % pts.length;
      const n = ns[j]!;
      return [
        pts[j]![0] - n[0] * (ENVELOPE / 2 - drift),
        pts[j]![1] - n[1] * (ENVELOPE / 2 - drift),
      ] as Vec;
    });
    const g = lerp(gap / 2, 0.36, shrink);
    pieces.push(ribbon(stretch(line, g, 1 - g), () => ENVELOPE / 2));
    const j = k * per;
    const n = ns[j]!;
    at.push({
      at: [
        pts[j]![0] - (n[0] * ENVELOPE) / 2,
        pts[j]![1] - (n[1] * ENVELOPE) / 2,
      ],
      n,
    });
  }
  return { pieces, pores: at };
}

/** The nuclear envelope and the complexes that line its pores. */
export function envelope(
  outlines: readonly (readonly Vec[])[],
  pores: number,
  hue: Hue,
  shrink = 0,
  drift = 0,
): { readonly envelope: Element[]; readonly pores: Element[] } {
  const all = outlines.map((o) => envelopePieces(o, pores, shrink, drift));
  const loops = all.flatMap((a) => a.pieces);
  const plugs = all.flatMap((a) => a.pores);
  const k = 1 - shrink;
  return {
    envelope: [soft(loops, hue.fill), rings(loops, hue.line, 0.0115)],
    pores:
      k <= 0
        ? []
        : [
            strokes(
              plugs.map(({ at, n }) => [
                [at[0] + n[0] * 0.015, at[1] + n[1] * 0.015],
                [at[0] - n[0] * 0.015, at[1] - n[1] * 0.015],
              ]),
              hue.core,
              0.021 * k,
            ),
          ],
  };
}

// ----- Centrosome --------------------------------------------------------------------------------

/**
 * A centrosome: two centrioles at right angles in their cloud, one seen
 * end on, nine triplets of microtubules round it, one from the side.
 */
export function centrosomes(
  places: readonly Place[],
  hue: Hue,
  apart = 0,
): Element[] {
  const cloud: [number, number, number][] = [];
  const ringsOf: [number, number, number][] = [];
  const rounds: [number, number, number][] = [];
  const barrels: Vec[][] = [];
  const staves: Vec[][] = [];
  for (const p of places) {
    const s = p.size;
    cloud.push([p.at[0], p.at[1], s * 0.66]);
    const c = put([-s * (0.24 + apart), 0], p.at, p.turn);
    rounds.push([c[0], c[1], s * 0.27]);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU;
      for (let j = 0; j < 3; j++) {
        const q = spoke(c, s * (0.165 + 0.044 * j), a + j * 0.24);
        ringsOf.push([q[0], q[1], s * 0.026]);
      }
    }
    const w = s * 0.16;
    const h = s * 0.3;
    const box: Vec[] = [
      [s * 0.27 - w, -h],
      [s * 0.27 + w, -h],
      [s * 0.27 + w, h],
      [s * 0.27 - w, h],
    ];
    barrels.push(putAll(box, p.at, p.turn));
    for (let j = 0; j < 4; j++) {
      const x = s * 0.27 + w * (j / 1.5 - 1) * 0.96;
      staves.push(
        putAll(
          [
            [x, -h],
            [x, h],
          ],
          p.at,
          p.turn,
        ),
      );
    }
  }
  return [
    dots(cloud, hue.fill, { opacity: 0.75, key: "pericentriolarMaterial" }),
    dots(rounds, lighter(hue.line, 0.3)),
    facets(barrels, lighter(hue.line, 0.22)),
    strokes(staves, hue.line, 0.012),
    dots(ringsOf, hue.line, { key: "centrioles" }),
  ];
}

// ----- Vacuoles -------------------------------------------------------------------------------------

/** A vacuole of any outline: its membrane, and its sap, paler where it is deep. */
export function sacs(
  outlines: readonly (readonly Vec[])[],
  hue: Hue,
  membrane = 0.014,
): Element[] {
  return [
    soft(outlines, hue.line, { key: "tonoplast" }),
    soft(
      outlines.map((o) => inset(o, membrane)),
      hue.fill,
    ),
  ];
}

/** A contractile vacuole, `full` from 0 to 1, with its collecting canals. */
export function contractile(
  places: readonly (Place & { readonly full: number })[],
  canals: number,
  hue: Hue,
): Element[] {
  const arms: Vec[][] = [];
  const sacsAt: [number, number, number][] = [];
  for (const p of places) {
    const r = (p.size / 2) * lerp(0.28, 1, p.full);
    sacsAt.push([p.at[0], p.at[1], r]);
    for (let k = 0; k < canals; k++) {
      const a = p.turn + (k / canals) * TAU;
      // A canal swells as it fills and empties into the vacuole.
      const w = p.size * lerp(0.1, 0.035, p.full);
      const reach = p.size * (0.92 + 0.16 * hashed(p.seed + k, 1));
      const line = [0, 0.2, 0.45, 0.75, 1].map((u) =>
        spoke(
          p.at,
          lerp(r * 0.8, reach, u),
          a + 0.22 * u * (hashed(p.seed + k, 2) - 0.5),
        ),
      );
      arms.push(
        ribbon(line, (u) =>
          Math.max(0.004, w * libm.sin(Math.PI * (0.12 + 0.8 * u))),
        ),
      );
    }
  }
  return [
    ...(arms.length === 0
      ? []
      : [
          soft(arms, hue.line, { key: "canals" }),
          strokes(
            arms.map((l) => {
              const n = l.length;
              // Down the canal's middle.
              return [l[1]!, l[2]!, l[3]!].map((q, i) => mid(q, l[n - 5 - i]!));
            }),
            hue.fill,
            0.009,
          ),
        ]),
    dots(sacsAt, hue.line, { key: "contractileMembrane" }),
    dots(
      sacsAt.map(([x, y, r]) => [x, y, Math.max(0.004, r - 0.013)]),
      hue.fill,
    ),
    dots(
      sacsAt.map(([x, y, r]) => [x - r * 0.3, y + r * 0.34, r * 0.2]),
      lighter(hue.fill, 0.07),
    ),
  ];
}

/** Food vacuoles: a meal in a membrane, `age` 0 new to 1 digested. */
export function foodVacuoles(
  places: readonly (Place & { readonly age: number })[],
  hue: Hue,
): Element[] {
  const at = places.map((p) => [p.at[0], p.at[1], p.size / 2] as const);
  const meals: Vec[][] = [];
  for (const p of places) {
    const n = 5;
    const r = p.size * 0.13 * (1 - 0.75 * p.age);
    for (let i = 0; i < n; i++) {
      const c =
        i === 0
          ? p.at
          : spoke(p.at, p.size * 0.25, (i / (n - 1)) * TAU + p.seed);
      const t = hashed(p.seed + i, 3) * 3;
      meals.push(
        ribbon([put([-r, 0], c, t), c, put([r, 0], c, t)], () => r * 0.62),
      );
    }
  }
  return [
    dots(at, hue.line, { key: "foodMembrane" }),
    dots(
      at.map(([x, y, r]) => [x, y, Math.max(0.004, r - 0.012)]),
      hue.fill,
    ),
    soft(meals, hue.core, { key: "food" }),
  ];
}

// ----- DNA ----------------------------------------------------------------------------------------------

/** A circular chromosome folded up in its nucleoid, within half axes `a` and `b`. */
export function nucleoidLoop(a: number, b: number, seed: number): Vec[] {
  const n = 150;
  const rnd = seeded(seed);
  const ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
  return Array.from({ length: n }, (_, i): Vec => {
    const t = (i / n) * TAU;
    return [
      a *
        (0.66 * libm.cos(t) +
          0.2 * libm.cos(9 * t + ph[0]!) +
          0.14 * libm.sin(14 * t + ph[1]!)),
      b *
        (0.5 * libm.sin(t) +
          0.34 * libm.sin(10 * t + ph[2]!) +
          0.16 * libm.cos(15 * t + ph[0]!)),
    ];
  });
}

/** Circles of double-stranded DNA: plasmids. */
export function plasmids(places: readonly Place[], hue: Hue): Element[] {
  const loops = places.map((p) =>
    Array.from({ length: 24 }, (_, i) => {
      const t = (i / 24) * TAU;
      return spoke(
        p.at,
        (p.size / 2) * (1 + 0.09 * libm.sin(5 * t + p.seed)),
        t,
      );
    }),
  );
  return [rings(loops, hue.line, 0.02), rings(loops, hue.fill, 0.006)];
}

export { hoops };
