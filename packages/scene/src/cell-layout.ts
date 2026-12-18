/**
 * Where a cell's organelles lie (cell.ts). The nucleus has its place and
 * the ER is laid round it; the others are packed into the room left,
 * each clear of the rest, from the cell's seed, so a cell given more
 * mitochondria finds places for them. Every place is in the cell at
 * rest, 2 long.
 */

import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { seeded } from "./plant-geom.ts";
import {
  TAU,
  boxOutline,
  dist,
  distanceTo,
  inset,
  inside,
  mid,
  normals,
  put,
  roundOutline,
  spoke,
} from "./cell-geom.ts";
import { ENVELOPE, ER_SHEET } from "./cell-organelles.ts";
import type { Place } from "./cell-organelles.ts";
import type { CellBuild } from "./cell-types.ts";

/** A round thing in the way of a place: its middle and reach. */
export interface Bar {
  readonly c: Vec;
  readonly r: number;
}

/** Room to place organelles in: a loop, and what is in it already. */
export class Room {
  readonly #loop: readonly Vec[];
  readonly #bars: Bar[] = [];
  readonly #holes: (readonly Vec[])[] = [];
  readonly #rnd: () => number;
  readonly #box: readonly [number, number, number, number];
  #count = 0;

  constructor(loop: readonly Vec[], seed: number) {
    this.#loop = loop;
    this.#rnd = seeded(seed);
    const xs = loop.map((p) => p[0]);
    const ys = loop.map((p) => p[1]);
    this.#box = [
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs),
      Math.max(...ys),
    ];
  }

  bar(c: Vec, r: number): void {
    this.#bars.push({ c, r });
  }

  /** Keeps out of a loop in the room: a vacuole. */
  hole(loop: readonly Vec[]): void {
    this.#holes.push(loop);
  }

  /** Keeps clear of a line, `r` to either side. */
  along(line: readonly Vec[], r: number): void {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const n = Math.max(1, Math.ceil(dist(a, b) / r));
      for (let k = 0; k < n; k++) {
        this.bar(mid(a, b, k / n), r);
      }
    }
  }

  /**
   * How far a point is from everything in the room and its walls; once
   * something is nearer than `least`, -1, the rest not looked at.
   */
  clear(p: Vec, least = -1): number {
    let d = Infinity;
    for (const { c, r } of this.#bars) {
      const dx = p[0] - c[0];
      const dy = p[1] - c[1];
      const near = d + r;
      if (near > 0 && dx * dx + dy * dy < near * near) {
        d = Math.sqrt(dx * dx + dy * dy) - r;
        if (d < least) {
          return -1;
        }
      }
    }
    if (!inside(this.#loop, p) || this.#holes.some((h) => inside(h, p))) {
      return -1;
    }
    for (const h of this.#holes) {
      d = Math.min(d, distanceTo(h, p));
    }
    return Math.min(d, distanceTo(this.#loop, p));
  }

  /**
   * Places `n` things `size` long and `wide` of it across, spread out,
   * each where the most room is left round it, and bars them. `edge`
   * lays each along the room's wall. Where they do not all fit they are
   * drawn smaller, never fewer.
   */
  place(n: number, size: number, wide: number, edge = false): Place[] {
    const bars = this.#bars.length;
    for (let k = 1; ; k *= 0.92) {
      const out = this.#fit(n, size * k, wide, edge);
      if (out.length === n || k < 0.3) {
        return out;
      }
      this.#bars.length = bars;
    }
  }

  #fit(n: number, size: number, wide: number, edge: boolean): Place[] {
    const out: Place[] = [];
    const r = (size * wide) / 2;
    const reach = size / 2 - r;
    const need = edge ? -0.008 : 0.008;
    const [x0, y0, x1, y1] = this.#box;
    const rim = edge ? inset(this.#loop, r + 0.012) : [];
    const ns = edge ? normals(this.#loop) : [];
    for (let i = 0; i < n; i++) {
      let best: { at: Vec; turn: number; score: number } | undefined;
      for (let k = 0; k < 160; k++) {
        let at: Vec;
        let turn: number;
        if (edge) {
          const j = Math.floor(this.#rnd() * rim.length);
          at = rim[j]!;
          turn = libm.atan2(ns[j]![1], ns[j]![0]) - Math.PI / 2;
        } else {
          at = [lerp(x0, x1, this.#rnd()), lerp(y0, y1, this.#rnd())];
          turn = this.#rnd() * Math.PI;
        }
        let room = Infinity;
        const steps = reach <= 0 ? [0] : [-1, 0, 1];
        for (const s of steps) {
          const p = put([s * reach, 0], at, turn);
          room = Math.min(room, this.clear(p, r + need) - r);
          if (room < need) {
            break;
          }
        }
        if (room < need) {
          continue;
        }
        const apart = out.reduce((d, o) => Math.min(d, dist(o.at, at)), 1.2);
        const score = Math.min(room, 0.05) * 4 + apart * 0.5;
        if (best === undefined || score > best.score) {
          best = { at, turn, score };
        }
      }
      if (best === undefined) {
        break;
      }
      this.#count += 1;
      const big = 0.92 + 0.16 * this.#rnd();
      out.push({
        at: best.at,
        turn: best.turn,
        size: size * big,
        seed: this.#count,
      });
      // Those along a wall may touch it, never each other.
      const gap = edge ? 0.02 : 0;
      for (const s of [-1, 0, 1]) {
        this.bar(put([s * reach * big, 0], best.at, best.turn), r * big + gap);
      }
    }
    return out;
  }
}

/** Where everything of a cell with a nucleus lies. */
export interface Layout {
  readonly nucleus: { readonly at: Vec; readonly r: number };
  readonly nucleolus: { readonly at: Vec; readonly r: number };
  readonly roughER: Vec[][];
  readonly smoothER: Vec[][];
  readonly golgi: Place[];
  readonly centrosome: Place[];
  readonly mitochondria: Place[];
  readonly chloroplasts: Place[];
  readonly lysosomes: Place[];
  readonly peroxisomes: Place[];
  readonly vesicles: Place[];
  readonly droplets: Place[];
  readonly ribosomes: Place[];
  readonly vacuole: Vec[] | undefined;
}

/**
 * Sheets of rough ER round a nucleus, from angle `a0` to `a1`, folded
 * back on themselves: one line, its first end in the nuclear envelope.
 */
function sheets(
  c: Vec,
  r: number,
  n: number,
  a0: number,
  a1: number,
  seed: number,
): Vec[][] {
  if (n <= 0) {
    return [];
  }
  const step = ER_SHEET * 1.72;
  const line: Vec[] = [
    spoke(c, r - ENVELOPE / 2, a0 + 0.1),
    spoke(c, r + step * 0.55, a0 + 0.06),
  ];
  const radius = (k: number, a: number): number =>
    r + step * (k + 1) + 0.012 * libm.sin(4 * a + seed + k * 0.6);
  for (let k = 0; k < n; k++) {
    const cut = 0.1 * k;
    const from = k % 2 === 0 ? a0 + cut * 0.4 : a1 - cut;
    const to = k % 2 === 0 ? a1 - cut : a0 + cut * 0.4;
    const m = 12;
    for (let i = 0; i <= m; i++) {
      const a = lerp(from, to, i / m);
      line.push(spoke(c, radius(k, a), a));
    }
    if (k + 1 < n) {
      // Round the fold, out to the next sheet.
      line.push(
        spoke(
          c,
          (radius(k, to) + radius(k + 1, to)) / 2,
          to + (Math.sign(to - from) * step * 0.5) / r,
        ),
      );
    }
  }
  return [line];
}

/** A network of smooth ER filling the ellipse about `c`, opening into the nearest of `from`. */
function network(
  from: readonly Vec[],
  c: Vec,
  rx: number,
  ry: number,
  turn: number,
  room: Room,
  seed: number,
): Vec[][] {
  const rnd = seeded(seed * 13 + 5);
  // Tubules meet three at a time, as the cells of a honeycomb do.
  const side = 0.078;
  const nodes: Vec[] = [];
  for (let j = -7; j <= 7; j++) {
    for (let i = -7; i <= 7; i++) {
      for (const k of [0, 1]) {
        const x = side * Math.sqrt(3) * (i + (j % 2 === 0 ? 0 : 0.5));
        const y = side * (1.5 * j + k);
        if ((x * x) / (rx * rx) + (y * y) / (ry * ry) > 1) {
          continue;
        }
        const p = put(
          [x + (rnd() - 0.5) * side * 0.34, y + (rnd() - 0.5) * side * 0.34],
          c,
          turn,
        );
        if (room.clear(p) > 0.02) {
          nodes.push(p);
        }
      }
    }
  }
  const joined: [number, number][] = [];
  const bow = (a: Vec, b: Vec): Vec[] => {
    const k = (rnd() - 0.5) * 0.3;
    return [
      a,
      [
        (a[0] + b[0]) / 2 - (b[1] - a[1]) * k,
        (a[1] + b[1]) / 2 + (b[0] - a[0]) * k,
      ],
      b,
    ];
  };
  nodes.forEach((a, i) => {
    nodes.forEach((b, j) => {
      if (j > i && dist(a, b) < side * 1.36) {
        joined.push([i, j]);
      }
    });
  });
  // A net, its every tube opening into others at both ends.
  for (let k = 0; k < 3; k++) {
    for (let i = joined.length - 1; i >= 0; i--) {
      const ends = joined[i]!.map(
        (n) => joined.filter((l) => l.includes(n)).length,
      );
      if (Math.min(...ends) < 2) {
        joined.splice(i, 1);
      }
    }
  }
  if (joined.length === 0) {
    return [];
  }
  const net = [...new Set(joined.flat())].map((i) => nodes[i]!);
  let way: [Vec, Vec] = [from[0]!, net[0]!];
  for (const a of from) {
    for (const b of net) {
      if (dist(a, b) < dist(...way)) {
        way = [a, b];
      }
    }
  }
  return [...joined.map(([i, j]) => bow(nodes[i]!, nodes[j]!)), bow(...way)];
}

const none: Place[] = [];

/** Ribosomes free in the cytosol, each in a clear spot. */
function freely(
  room: Room,
  n: number,
  r: number,
  loop: readonly Vec[],
): Place[] {
  const rnd = seeded(n * 7 + 3);
  const xs = loop.map((p) => p[0]);
  const ys = loop.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const out: Place[] = [];
  for (let k = 0; k < n * 30 && out.length < n; k++) {
    const at: Vec = [lerp(x0, x1, rnd()), lerp(y0, y1, rnd())];
    if (
      room.clear(at, r * 1.8) > r * 1.8 &&
      out.every((o) => dist(o.at, at) > r * 4.2)
    ) {
      out.push({ at, turn: 0, size: r * 2, seed: k });
    }
  }
  return out;
}

/**
 * The outline a round, walled or budding cell's inside is laid in, at
 * rest, and a neuron's cell body's, 2 long.
 */
export function restLoop(b: CellBuild): Vec[] {
  return b.form === "walled"
    ? boxOutline(1, b.width)
    : roundOutline(1, b.width, 1);
}

const LAYOUTS = new Map<string, Layout>();

/**
 * The places of a cell with a nucleus. `share` is how much of each
 * organelle it has, a half in a cell just divided.
 */
export function layoutOf(b: CellBuild, share = 1): Layout {
  const key = JSON.stringify([
    b.form,
    b.width,
    b.has,
    b.sizes,
    b.seed,
    b.envelope.wall,
    share,
  ]);
  const hit = LAYOUTS.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const made =
    b.form === "walled"
      ? walled(b)
      : b.form === "neuron"
        ? nervously(b)
        : roundly(b, share);
  if (LAYOUTS.size > 32) {
    LAYOUTS.clear();
  }
  LAYOUTS.set(key, made);
  return made;
}

/** The way a bud grows from its mother, radians from level. */
export const TILT = 0.36;

const count = (n: number, share: number): number => Math.round(n * share);

/** The layout of a round cell, or a budding one's mother. */
function roundly(b: CellBuild, share: number): Layout {
  const h = b.has;
  const z = b.sizes;
  const loop = restLoop(b);
  const skin = 0.05 + b.envelope.wall * 2;
  const room = new Room(inset(loop, skin), b.seed + (share < 1 ? 17 : 0));
  const budding = b.form === "budding";
  const r = h.nucleus > 0 ? z.nucleus : 0;
  // The nucleus right of the middle, the ER round its left.
  // One that nearly fills the cell lies to the left, so the rest has a
  // side of it.
  const full = clamp((r - 0.45) / 0.25);
  const at: Vec = budding
    ? [0.34, 0.06]
    : [lerp(0.06, -0.13, full), lerp(0.1, 0.06, full)];
  const vr = h.vacuole > 0 ? Math.sqrt(h.vacuole) * 0.82 * b.width : 0;
  const vacuole =
    vr > 0
      ? roundOutline(vr, vr * 0.95, 0.7, 28).map(([x, y]): Vec => [
          x - 0.4,
          y - 0.08,
        ])
      : undefined;
  if (vacuole !== undefined) {
    room.bar([-0.4, -0.08], vr + 0.02);
  }
  const a0 = budding ? 0.75 * Math.PI : 0.62 * Math.PI;
  const a1 = budding ? 0.18 * Math.PI : 1.38 * Math.PI;
  const rough = r > 0 ? sheets(at, r, h.roughER, a0, a1, b.seed) : [];
  if (r > 0) {
    room.bar(at, r + 0.03);
  }
  if (budding) {
    // The way to its bud, left clear for its nucleus.
    room.bar(
      [0.74 * libm.cos(TILT), 0.74 * libm.sin(TILT) * b.width],
      r + 0.02,
    );
  }
  for (const l of rough) {
    room.along(l, ER_SHEET * 0.9);
  }
  // The Golgi, its cis face to the nucleus, beyond the ER's end.
  const gSize = z.golgi * 2;
  const gAngle = budding ? -0.42 * Math.PI : -0.17 * Math.PI;
  const gAt = spoke(at, r + gSize * (budding ? 0.36 : 0.62) + 0.05, gAngle);
  const golgi: Place[] =
    h.golgi > 0
      ? [{ at: gAt, turn: gAngle - Math.PI / 2, size: gSize, seed: 3 }]
      : none;
  if (h.golgi > 0) {
    const half = h.golgi * 0.059 * gSize + 0.05;
    for (const u of [-1, -0.5, 0, 0.5, 1]) {
      room.bar(
        put([(u * gSize) / 2, 0.18 * u * u * gSize], gAt, gAngle - Math.PI / 2),
        half + 0.02,
      );
    }
  }
  const cAngle = 0.23 * Math.PI;
  const centrosome: Place[] =
    h.centrosome > 0 && !budding
      ? [
          {
            at: spoke(at, r + z.centrosome * 1.25 + 0.03, cAngle),
            turn: 0.5,
            size: z.centrosome * 2,
            seed: 1,
          },
        ]
      : none;
  for (const c of centrosome) {
    room.bar(c.at, c.size * 0.66);
    // And where its two go as it divides.
    for (const a of [0.15, 0.36, 0.5]) {
      room.bar(spoke(at, dist(at, c.at), a * Math.PI), c.size * 0.5);
    }
  }
  const end = rough[0] ?? [spoke(at, r, 1.2 * Math.PI)];
  const smooth =
    h.smoothER > 0
      ? network(
          end,
          [at[0] - 0.36, at[1] - r - 0.34],
          0.46,
          0.22,
          -0.12,
          room,
          b.seed,
        )
      : [];
  for (const l of smooth) {
    room.along(l, 0.035);
  }
  const mitochondria = room.place(
    count(h.mitochondria, share),
    z.mitochondria * 2,
    budding ? 0.24 : 0.46,
  );
  const lysosomes = room.place(count(h.lysosomes, share), z.lysosomes * 2, 1);
  const peroxisomes = room.place(
    Math.max(count(h.peroxisomes, share), h.peroxisomes > 0 ? 1 : 0),
    z.peroxisomes * 2,
    1,
  );
  const drops = room.place(count(h.lipidDroplets, share), 0.1, 1);
  const vesicles = room.place(count(h.vesicles, share), z.vesicles * 2, 1);
  return {
    nucleus: { at, r },
    nucleolus: { at: put([0.1, -0.08], at, 0, r / 0.37), r: z.nucleolus },
    roughER: rough,
    smoothER: smooth,
    golgi,
    centrosome,
    mitochondria,
    chloroplasts: none,
    lysosomes,
    peroxisomes,
    vesicles,
    droplets: drops,
    ribosomes: freely(room, count(h.ribosomes, share), z.ribosomes, loop),
    vacuole,
  };
}

/**
 * The layout of a neuron's cell body: its nucleus in the middle, and its
 * rough ER round it in clumps of stacked sheets, the Nissl bodies, none
 * of it toward the axon, which is level to the right.
 */
function nervously(b: CellBuild): Layout {
  const h = b.has;
  const z = b.sizes;
  const loop = restLoop(b);
  const room = new Room(inset(loop, 0.13), b.seed);
  const at: Vec = [0.02, 0.02];
  const r = h.nucleus > 0 ? z.nucleus : 0;
  if (r > 0) {
    room.bar(at, r + 0.04);
  }
  // The axon hillock is clear of them.
  room.bar([0.95, 0], 0.42);
  const gAngle = -0.3 * Math.PI;
  const gSize = z.golgi * 2;
  const gAt = spoke(at, (r + 0.94) / 2, gAngle);
  const golgi: Place[] =
    h.golgi > 0
      ? [{ at: gAt, turn: gAngle - Math.PI / 2, size: gSize, seed: 3 }]
      : none;
  for (const g of golgi) {
    for (const u of [-0.4, 0, 0.4]) {
      room.bar(put([u * gSize, 0], g.at, g.turn), 0.15);
    }
  }
  const nissl = room.place(h.roughER, 0.36, 0.56);
  const mitochondria = room.place(h.mitochondria, z.mitochondria * 2, 0.46);
  const lysosomes = room.place(h.lysosomes, z.lysosomes * 2, 1);
  return {
    nucleus: { at, r },
    nucleolus: { at: put([0.1, -0.08], at, 0, r / 0.4), r: z.nucleolus },
    roughER: nissl.map((p) => stack(p)),
    smoothER: [],
    golgi,
    centrosome: none,
    mitochondria,
    chloroplasts: none,
    lysosomes,
    peroxisomes: none,
    vesicles: none,
    droplets: none,
    ribosomes: freely(room, h.ribosomes, z.ribosomes, loop),
    vacuole: undefined,
  };
}

/** One sheet of rough ER folded back on itself twice, filling a place. */
function stack(p: Place): Vec[] {
  const w = p.size / 2 - 0.05;
  const step = ER_SHEET * 1.5;
  const line: Vec[] = [];
  for (const k of [-1, 0, 1]) {
    const way = k === 0 ? -1 : 1;
    for (const u of [-1, -0.33, 0.33, 1]) {
      line.push([u * way * w * (k === 0 ? 1 : 0.86), k * step + 0.012 * u]);
    }
    if (k < 1) {
      line.push([way * (w + step * 0.42), (k + 0.5) * step]);
    }
  }
  return line.map((q) => put(q, p.at, p.turn));
}

/**
 * Rough ER along a wall, `n` sheets folded back on themselves: from the
 * nucleus at `at` down beside the wall whose inner face is `wall(y)`, to
 * the height `to`, the sheets lying outward one by one.
 */
function wallSheets(
  wall: (y: number) => number,
  at: Vec,
  r: number,
  n: number,
  to: number,
): Vec[][] {
  if (n <= 0) {
    return [];
  }
  const step = ER_SHEET * 1.72;
  const top = at[1] - r - step * 0.8;
  const x = (k: number, y: number): number =>
    wall(y) + step * (n - k - 0.35) + 0.004 * libm.sin(9 * y + k);
  // Out of the envelope over the first sheet.
  const over = libm.asin(clamp((x(0, top) - at[0]) / r, -0.8, 0.8));
  const line: Vec[] = [spoke(at, r - ENVELOPE / 2, 1.5 * Math.PI + over)];
  for (let k = 0; k < n; k++) {
    const [from, end] = k % 2 === 0 ? [top, to] : [to, top];
    for (let i = 0; i <= 8; i++) {
      const y = lerp(from, end, i / 8);
      line.push([x(k, y), y]);
    }
    if (k + 1 < n) {
      // Round the fold, out to the next sheet.
      const y = end + Math.sign(end - from) * step * 0.5;
      line.push([(x(k, end) + x(k + 1, end)) / 2, y]);
    }
  }
  return [line];
}

/** A chloroplast's thickness over its length: a lens laid flat along the wall. */
const CHLOROPLAST = 0.44;

/** How far a walled cell's organelles stand in from its wall, where its vacuole begins. */
const PRESSED = 0.028;

/**
 * The layout of a walled cell: its vacuole fills it, as a grown cell's
 * does, and everything else is pressed against its walls in a thin
 * cytoplasm, the nucleus in a corner, its ER and Golgi flat along the
 * sides.
 */
function walled(b: CellBuild): Layout {
  const h = b.has;
  const z = b.sizes;
  const loop = inset(restLoop(b), b.envelope.wall * 2 + 0.035);
  const room = new Room(loop, b.seed);
  const r = z.nucleus;
  // The wall's inner face on the left, at a height.
  const left = (y: number): number =>
    loop.reduce((x, p, i) => {
      const q = loop[(i + 1) % loop.length]!;
      return (p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]
        ? Math.min(x, lerp(p[0], q[0], (y - p[1]) / (q[1] - p[1])))
        : x;
    }, 0);
  const floor = loop.reduce((y, p) => Math.min(y, p[1]), 0);
  const roof = loop.reduce((y, p) => Math.max(y, p[1]), 0);
  const high = roof - r - 0.075;
  const at: Vec = [left(high) + r + 0.085, high];
  const gSize = z.golgi * 2;
  // Its smooth ER on from the rough, in the corner below it, and its
  // Golgi flat on the floor beside that.
  const sAt: Vec = [left(floor + 0.2) + 0.125, floor + 0.215];
  const gAt: Vec = [sAt[0] + gSize * 0.5 + 0.24, floor + gSize * 0.36];
  const rough = wallSheets(left, at, r, h.roughER, sAt[1] + 0.12);
  // The vacuole fills the middle, its membrane drawn in round the
  // nucleus, its ER and whatever lies at the walls.
  const core: Vec = [0.12, -0.02];
  const big = Math.sqrt(clamp(h.vacuole, 0, 0.8) / 0.8);
  const band = Math.max(
    z.chloroplasts * CHLOROPLAST * 2,
    z.mitochondria * 0.92,
  );
  const vacuole: Vec[] | undefined =
    h.vacuole > 0
      ? Array.from({ length: 96 }, (_, i) => {
          const a = (i / 96) * TAU;
          let d = 0;
          while (d < 1.6) {
            const p = spoke(core, d, a);
            const edge = inside(loop, p) ? distanceTo(loop, p) : -1;
            const bars = Math.min(
              dist(p, at) - r - 0.05,
              ...rough.map((l) => distanceTo(l, p, false) - 0.06),
              h.golgi > 0
                ? Math.hypot((p[0] - gAt[0]) * 0.62, p[1] - gAt[1] - 0.03) -
                    gSize * 0.42
                : 9,
              h.smoothER > 0
                ? Math.hypot(p[0] - sAt[0], (p[1] - sAt[1]) * 0.62) - 0.12
                : 9,
            );
            if (Math.min(edge - band - PRESSED, bars) < 0) {
              break;
            }
            d += 0.008;
          }
          return spoke(core, d * lerp(0.45, 1, big), a);
        }).map((_, i, all): Vec => {
          // Turgid: no sharp corner in it.
          let x = 0;
          let y = 0;
          for (let k = -4; k <= 4; k++) {
            const q = all[(i + k + all.length) % all.length]!;
            x += q[0] / 9;
            y += q[1] / 9;
          }
          return [x, y];
        })
      : undefined;
  room.bar(at, r + 0.03);
  for (const l of rough) {
    room.along(l, ER_SHEET * 0.9);
  }
  if (vacuole !== undefined) {
    room.hole(vacuole);
  }
  const golgi: Place[] =
    h.golgi > 0 ? [{ at: gAt, turn: -0.05, size: gSize, seed: 3 }] : none;
  if (h.golgi > 0) {
    for (const u of [-1, -0.5, 0, 0.5, 1]) {
      room.bar([gAt[0] + (u * gSize) / 2, gAt[1] + 0.05], 0.12);
    }
  }
  const end = rough[0] ?? [at];
  const smooth =
    h.smoothER > 0 ? network(end, sAt, 0.12, 0.17, 0, room, b.seed) : [];
  for (const l of smooth) {
    room.along(l, 0.035);
  }
  const chloroplasts = room.place(
    h.chloroplasts,
    z.chloroplasts * 2,
    CHLOROPLAST,
    true,
  );
  const mitochondria = room.place(
    h.mitochondria,
    z.mitochondria * 2,
    0.46,
    true,
  );
  const peroxisomes = room.place(h.peroxisomes, z.peroxisomes * 2, 1);
  const vesicles = room.place(h.vesicles, z.vesicles * 2, 1);
  return {
    nucleus: { at, r },
    nucleolus: { at: [at[0] + 0.05, at[1] - 0.04], r: z.nucleolus },
    roughER: rough,
    smoothER: smooth,
    golgi,
    centrosome: none,
    mitochondria,
    chloroplasts,
    lysosomes: none,
    peroxisomes,
    vesicles,
    droplets: none,
    ribosomes: freely(room, h.ribosomes, z.ribosomes, loop),
    vacuole,
  };
}

/**
 * Pairs each place with one of `to`, the nearest first, so organelles
 * going to new places take short ways.
 */
export function paired(
  from: readonly Vec[],
  to: readonly Vec[],
): Map<number, number> {
  const all: [number, number, number][] = [];
  from.forEach((a, i) =>
    to.forEach((b, j) => {
      all.push([dist(a, b), i, j]);
    }),
  );
  all.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  const out = new Map<number, number>();
  const taken = new Set<number>();
  for (const [, i, j] of all) {
    if (!out.has(i) && !taken.has(j)) {
      out.set(i, j);
      taken.add(j);
    }
  }
  return out;
}
