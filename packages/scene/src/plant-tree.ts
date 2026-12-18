/**
 * A tree (plant.ts): a woody trunk, its clear bole, dividing into limbs
 * that branch and taper into a crown, the leaves carried in masses at
 * the branches' ends. A deciduous tree's year turns its leaves from the
 * pale green of spring through summer to its autumn colors, drops them
 * and stands bare through winter.
 *
 * The branching is the tree's own rule, not the colonies' (sessile.ts):
 * each limb forks again and again, its children thinner by the pipe
 * model (the area of a branch's cross-section is shared among its
 * children) and shorter, bending as the species is tortuous, the whole
 * fitted into the crown's measured width and the tree's height. The
 * wood is drawn once and kept; the leaves alone change with the year.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import * as P from "./path.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { keptPart } from "./memo.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  TAU,
  about,
  band,
  hashed,
  hueMix,
  lined,
  lookAt,
  nearOf,
  oval,
  pageOf,
  seeded,
  turned,
} from "./plant-geom.ts";
import { tuftPath, tufted } from "./plant-conifer.ts";
import { drawRoots, filled, SOIL, stroked } from "./plant-organs.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { Way } from "./plant-water.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

/** The grown tree's height in the drawing, in units. */
const HEIGHT = 4;

/** The camera's elevation for a tree, degrees: from a little above its foot. */
const ELEVATION = 6;

interface Segment {
  readonly line: readonly V3[];
  readonly r0: number;
  readonly r1: number;
  readonly limb: number;
  readonly depth: number;
  /** The leaf mass it ends in, if it carries leaves, and the smaller one past the next fork. */
  readonly mass?: number;
  readonly sub?: number;
}

interface Mass {
  readonly at: V3;
  readonly r: number;
  readonly limb: number;
  readonly seed: number;
}

export interface Skeleton {
  readonly bole: Segment;
  readonly wood: readonly Segment[];
  readonly masses: readonly Mass[];
  /** Each limb's base, about which the wind turns it. */
  readonly bases: readonly V3[];
  readonly height: number;
  readonly width: number;
}

/** A stage's share of the grown tree's height: a seedling, a sapling, a young tree, grown. */
export function heightAt(g: number): number {
  const stops = [0, 0, 0.006, 0.12, 0.55, 1, 1];
  const i = clamp(Math.floor(g), 0, 5);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/** How a crown's shape sets its limbs' rise above level, degrees. */
const RISE: Readonly<Record<string, readonly [number, number]>> = {
  spreading: [4, 26],
  round: [38, 62],
  oval: [58, 76],
  flat: [12, 34],
};

/** The tree's wood and its leaves' masses at a stage of its growth, in the world. */
export function skeletonOf(b: PlantBuild, grow: number): Skeleton {
  const g = clamp(grow, 0, 5);
  const q = heightAt(g);
  const m = clamp((g - 2) / 3);
  const H = Math.max(b.size * q, 1);
  const trunkR = Math.max(
    (b.trunk.width / 2) * libm.pow(m, 1.4),
    b.stem.width * 0.05,
    0.3,
  );
  // A young tree is narrow, and branches higher and fewer times.
  const W = Math.max(b.crown.width * q * lerp(0.4, 1, m), H * 0.2);
  // An old pine's flat crown sits high on a bole longer than half the
  // tree.
  const clear = Math.min(
    b.trunk.clear * q,
    H * (b.crown.shape === "flat" ? 0.74 : 0.5),
  );
  const levels = g < 2.5 ? 1 : g < 3.5 ? 2 : g < 4.4 ? 3 : 5;
  const limbs = levels <= 1 ? 2 : b.crown.limbs;
  const tort = b.crown.tortuous;
  // A flat crown grows as a spreading one does, high on its bole: its
  // leader lost, its limbs out level.
  const spreading = b.crown.shape === "spreading" || b.crown.shape === "flat";
  const [lo, hi] = RISE[b.crown.shape] ?? RISE["round"]!;
  const top: V3 = [0, 0, clear];
  // The bole leans as little as a grown tree does.
  const bole: Segment = {
    line: [[0, 0, 0], [trunkR * 0.1, 0, clear * 0.5], top],
    r0: trunkR * 1.25,
    r1: trunkR,
    limb: -1,
    depth: 0,
  };
  const crownH = H - clear;
  const massR = W * (levels >= 3 ? 0.13 : 0.2);
  // The wood, grown in the crown's room.
  const grown = () => {
    const rand = seeded(b.crown.seed + 1);
    const wood: Segment[] = [];
    const tips: { at: V3; limb: number; r: number }[] = [];
    const bases: V3[] = [];
    let masses = 0;
    // A grown crown fills its room and stops at its edge: a branch
    // that reaches the edge grows no further, so the wood is the
    // crown's shape and is fitted to it without a stretch.
    const edgeA = W / 2 - massR * 0.7;
    const edgeC = (crownH - massR * 0.6) * 0.8;
    const edgeZ = H - massR * 0.6 - edgeC;
    const toEdge = (p: V3, d: V3): number => {
      if (levels < 3) {
        return Infinity;
      }
      const [x, y, z] = [p[0] / edgeA, p[1] / edgeA, (p[2] - edgeZ) / edgeC];
      const [u, v, w] = [d[0] / edgeA, d[1] / edgeA, d[2] / edgeC];
      const qa = u * u + v * v + w * w;
      const qb = 2 * (x * u + y * v + z * w);
      const qc = x * x + y * y + z * z - 1;
      const disc = qb * qb - 4 * qa * qc;
      return disc < 0 ? 0 : Math.max(0, (-qb + Math.sqrt(disc)) / (2 * qa));
    };
    const branch = (
      from: V3,
      dir: V3,
      len: number,
      r: number,
      depth: number,
      limb: number,
      held?: number,
      heldSub?: number,
    ): void => {
      // The leaves are carried in masses, each round the branches past
      // a fork two ranks short of the last, so a mass holds the twigs
      // that bear its leaves; a sapling's round each of its few shoots.
      const rank = levels >= 4 ? levels - 2 : levels;
      const mass = held ?? (depth >= rank ? masses++ : undefined);
      const sub = heldSub ?? (depth === rank + 1 ? masses++ : undefined);
      const steps = 3;
      const line: V3[] = [from];
      let d = norm3(dir);
      let p = from;
      for (let i = 0; i < steps; i++) {
        // A tortuous branch kinks at each step; all turn toward the
        // light, the finer the more.
        const kink = (rand() - 0.5) * tort * 0.9;
        const axis = norm3(
          cross3(d, [rand() - 0.5, rand() - 0.5, rand() - 0.5]),
        );
        const lift = spreading
          ? 0.05
          : 0.06 + 0.04 * Math.min(Math.max(0, depth - 1), 2);
        d = norm3(add3(about(d, axis, kink), [0, 0, lift]));
        p = add3(
          p,
          scale3(
            d,
            Math.max(Math.min(len / steps, toEdge(p, d)), (len * 0.1) / steps),
          ),
        );
        line.push(p);
      }
      // Wood tapers little along a branch and divides its girth among
      // its forks, as a branch's cross-section is shared by those it
      // carries.
      const r1 = r * 0.84;
      wood.push({
        line,
        r0: r,
        r1,
        limb,
        depth,
        ...(mass === undefined ? {} : { mass }),
        ...(sub === undefined ? {} : { sub }),
      });
      if (depth >= levels) {
        tips.push({ at: p, limb, r: len });
        return;
      }
      const kids = rand() < 0.35 ? 3 : 2;
      for (let j = 0; j < kids; j++) {
        const spread = (spreading ? 34 + rand() * 12 : 28 + rand() * 22) * DEG;
        const around = (j / kids) * TAU + rand() * 1.2;
        const side = norm3(
          cross3(d, [libm.cos(around), libm.sin(around), 0.3]),
        );
        branch(
          p,
          about(d, side, spread),
          len * (spreading ? 0.52 + rand() * 0.1 : 0.62 + rand() * 0.12),
          r1 * (kids === 3 ? 0.62 : 0.74),
          depth + 1,
          limb,
          mass,
          sub,
        );
      }
    };
    // A grown limb runs out from the trunk, kinking as it goes, and
    // gives off a branch at each kink, rising to the light on alternate
    // sides, long enough to reach the crown's dome above it, so the
    // crown it carries is a dome on level limbs; its end forks as a
    // branch does. Each branch takes its share of the limb's girth.
    const domeR = W * 0.5;
    const domeH = crownH * 0.86;
    const domeAt = (p: V3): number => {
      const u = Math.hypot(p[0], p[1]) / domeR;
      return clear + domeH * Math.sqrt(Math.max(0.04, 1 - u * u));
    };
    const limb = (
      from: V3,
      dir: V3,
      len: number,
      r: number,
      i: number,
    ): void => {
      const nodes = 3;
      let d = norm3(dir);
      let p = from;
      let rr = r;
      for (let j = 1; j <= nodes; j++) {
        const kink = (rand() - 0.5) * tort * 0.6;
        const axis = norm3(
          cross3(d, [rand() - 0.5, rand() - 0.5, rand() - 0.5]),
        );
        // The outer part of a long limb levels off under its own weight.
        d = norm3(
          add3(about(d, axis, kink), [0, 0, j === nodes ? -0.12 : 0.02]),
        );
        const q = add3(p, scale3(d, len / nodes));
        const mid = add3(scale3(add3(p, q), 0.5), [
          0,
          0,
          (rand() - 0.5) * len * 0.04,
        ]);
        wood.push({
          line: [p, mid, q],
          r0: rr,
          r1: rr * 0.86,
          limb: i,
          depth: 1,
        });
        rr *= 0.86;
        p = q;
        if (j < nodes) {
          // The branch it gives off: up toward the light, to one side.
          const flat = norm3([d[0], d[1], 0]);
          const swing = (j % 2 === 0 ? 1 : -1) * (25 + rand() * 30) * DEG;
          const up = (50 + rand() * 20) * DEG;
          const out = about(flat, [0, 0, 1], swing);
          const bd: V3 = [
            libm.cos(up) * out[0],
            libm.cos(up) * out[1],
            libm.sin(up),
          ];
          const room = Math.max(domeAt(p) - p[2], crownH * 0.15);
          branch(p, bd, (room / libm.sin(up)) * 0.6, rr * 0.62, 2, i);
          rr *= 0.9;
        }
      }
      const room = Math.max(domeAt(p) - p[2], crownH * 0.12);
      branch(p, add3(d, [0, 0, 0.5]), room * 0.45, rr, 2, i);
    };
    // The trunk carries on into the crown a way, tapering as it gives
    // off its limbs; a spreading crown's is lost in its limbs soon
    // after it forks.
    const carried = levels <= 1 ? 0 : crownH * (spreading ? 0.08 : 0.26);
    if (carried > 0) {
      wood.push({
        line: [
          top,
          add3(top, [0, 0, carried * 0.5]),
          add3(top, [0, 0, carried]),
        ],
        r0: trunkR,
        r1: trunkR * 0.5,
        limb: -1,
        depth: 0,
      });
    }
    for (let i = 0; i < limbs; i++) {
      const az = (i / limbs) * TAU + rand() * 0.8 + 0.4;
      const riseDeg = lerp(lo, hi, rand()) + (levels <= 2 ? 20 : 0);
      const rise = riseDeg * DEG;
      const dir: V3 = [
        libm.cos(rise) * libm.cos(az),
        libm.cos(rise) * libm.sin(az),
        libm.sin(rise),
      ];
      // The limbs leave the trunk one above another as it goes on up
      // into the crown, the lowest the thickest.
      const u = limbs <= 1 ? 0 : i / (limbs - 1);
      const start: V3 = add3(top, [0, 0, carried * u]);
      bases.push(start);
      const r = trunkR * lerp(0.76, 0.56, u);
      if (levels >= 3) {
        limb(start, dir, domeR * 0.55, r, i);
      } else {
        const len = Math.hypot(W * 0.5, crownH * 0.6) * lerp(0.52, 0.4, u);
        branch(start, dir, len, r, 1, i);
      }
    }
    // A leader carries on up the middle of a crown that is not spreading.
    if (!spreading || levels <= 2) {
      const i = limbs;
      bases.push(top);
      branch(
        top,
        [0, 0, 1],
        crownH * 0.42,
        trunkR * 0.6,
        Math.min(2, levels),
        i,
      );
    }
    // How it must be scaled to fit the crown's measured width and the
    // tree's height.
    let [x0, x1, y0, y1, z1] = [
      Infinity,
      -Infinity,
      Infinity,
      -Infinity,
      -Infinity,
    ];
    for (const [x, y, z] of [
      ...wood.flatMap((s) => s.line),
      ...tips.map((t) => t.at),
    ]) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      z1 = Math.max(z1, z);
    }
    const sx = (W - 2 * massR) / Math.max(x1 - x0, 1e-6);
    const sy = (W - 2 * massR) / Math.max(y1 - y0, 1e-6);
    const sz = (H - massR * 0.8 - clear) / Math.max(z1 - clear, 1e-6);
    return { wood, bases, sx, sy, sz, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  };
  // Fitted to the crown's measured width and the tree's height with
  // what stretch is left, at most a tenth: a stretch turns every
  // branch's angle.
  const tree = grown();
  const { wood, bases, cx, cy } = tree;
  const sz = tree.sz;
  const sx = clamp(tree.sx, sz / 1.1, sz * 1.1);
  const sy = clamp(tree.sy, sz / 1.1, sz * 1.1);
  const fit = ([x, y, z]: V3): V3 => [
    (x - cx) * sx * (z > clear ? 1 : 0) + (z > clear ? 0 : x),
    (y - cy) * sy * (z > clear ? 1 : 0) + (z > clear ? 0 : y),
    clear + (z - clear) * sz,
  ];
  // Points at the bole's top stay on it.
  const fitAt = (p: V3): V3 => (p[2] <= clear + 1e-6 ? p : fit(p));
  const fitted = wood.map((s) => ({ ...s, line: s.line.map(fitAt) }));
  // Each mass of leaves is round the branches it holds, its edge a
  // little past their tips, as the leaves are; one that would be much
  // larger than the crown's others is the masses past its next fork
  // instead. Along a grown limb, past its first kink, a mass on each
  // kink, the crown reaching out and down over the limbs that carry it.
  const round = (pts: readonly V3[]): { at: V3; reach: number } => {
    const lo = [0, 1, 2].map((a) => Math.min(...pts.map((p) => p[a]!)));
    const hi = [0, 1, 2].map((a) => Math.max(...pts.map((p) => p[a]!)));
    const at: V3 = [
      (lo[0]! + hi[0]!) / 2,
      (lo[1]! + hi[1]!) / 2,
      (lo[2]! + hi[2]!) / 2,
    ];
    const reach = Math.max(
      ...pts.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2])),
    );
    return { at, reach };
  };
  const held = new Map<number, Segment[]>();
  for (const s of fitted) {
    if (s.mass !== undefined) {
      held.set(s.mass, [...(held.get(s.mass) ?? []), s]);
    }
  }
  const masses: Mass[] = [];
  for (const [id, segs] of held) {
    const whole = round(segs.flatMap((s) => s.line));
    const parts =
      whole.reach + massR * 0.2 <= massR * 1.3
        ? [{ id, pts: segs.flatMap((s) => s.line) }]
        : [
            ...new Set(
              segs.flatMap((s) => (s.sub === undefined ? [] : [s.sub])),
            ),
          ].map((sub) => ({
            id: sub,
            pts: segs.filter((s) => s.sub === sub).flatMap((s) => s.line),
          }));
    for (const part of parts) {
      const { at, reach } = round(part.pts);
      masses.push({
        at,
        r: Math.max(reach + massR * 0.2, massR * 0.85),
        limb: segs[0]!.limb,
        seed: part.id,
      });
    }
  }
  const firsts = new Set(
    [...Array(limbs).keys()].map((i) =>
      fitted.find((f) => f.limb === i && f.depth === 1),
    ),
  );
  for (const s of fitted) {
    if (s.depth === 1 && levels >= 3 && !firsts.has(s)) {
      masses.push({
        at: add3(s.line.at(-1)!, [0, 0, massR * 0.35]),
        r: massR * 0.8,
        limb: s.limb,
        seed: masses.length + 900,
      });
    }
  }
  return { bole, wood: fitted, masses, bases, height: H, width: W };
}

/** The view of a tree: grown, its height `HEIGHT` units. */
export function treeView(b: PlantBuild): View {
  return { look: lookAt(ELEVATION), k: HEIGHT / b.size };
}

/** A segment of wood on the page, tapered. */
function woodShape(w: View, s: Segment): Vec[] {
  return band(
    s.line.map((p) => pageOf(w, p)),
    2 * s.r0 * w.k,
    2 * s.r1 * w.k,
  );
}

/** A mass of leaves: a scalloped round, drawn smooth through its points. */
function blob(c: Vec, r: number, seed: number, fill: string, n = 7): Element {
  return path(P.smooth(scalloped(c, r, seed, n), true), { fill, stroke: null });
}

/** A mass of needles: a bristling round, flat beneath. */
function tuft(c: Vec, r: number, seed: number, fill: string): Element {
  // Ten points, five spikes.
  return path(tuftPath(tufted(c, r, seed, 10)), { fill, stroke: null });
}

/** A mass of leaves's outline: a round with bumps. */
function scalloped(c: Vec, r: number, seed: number, n = 22): Vec[] {
  const rand = seeded(seed);
  const ph = rand() * TAU;
  const ph2 = rand() * TAU;
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const k = 1 + 0.09 * libm.sin(5 * t + ph) + 0.07 * libm.sin(3 * t + ph2);
    return [c[0] + r * k * libm.cos(t), c[1] + r * k * libm.sin(t) * 0.86];
  });
}

/** The year's hold on the leaves: how many there are, and their color's way to autumn and from spring. */
export function leafYear(y: number): {
  amount: number;
  autumn: number;
  young: number;
} {
  // From midsummer (0): tinting from late August, full in late
  // October, falling through October and November, bare from early
  // December to the budburst of late April, the young leaves out by
  // late May (notebooks/assets.md, the oak's year).
  const amount =
    y < 0.3
      ? 1
      : y < 0.46
        ? 1 - smoothstep((y - 0.3) / 0.16)
        : y < 0.83
          ? 0
          : y < 0.94
            ? smoothstep((y - 0.83) / 0.11)
            : 1;
  const autumn = y < 0.5 ? smoothstep(clamp((y - 0.18) / 0.2)) : 0;
  const young = y >= 0.8 ? 1 - smoothstep(clamp((y - 0.9) / 0.1)) : 0;
  return { amount, autumn, young };
}

/** The leaves of the crown at a time of year, with each limb's masses in its own group. */
function foliage(
  w: View,
  b: PlantBuild,
  sk: Skeleton,
  year: number,
  limbs: number,
): Element[][] {
  const { amount, autumn, young } = leafYear(b.deciduous ? year : 0);
  const out: Element[][] = Array.from({ length: limbs + 1 }, () => []);
  // The finest branches and the twigs are hidden in the leaves of a
  // crown in full leaf, and show as the leaves thin and while they are
  // out of leaf.
  if (amount < 0.97) {
    out.forEach((els, i) =>
      els.push(...twigsOf(w, b, sk, out.length, i, 4, 5)),
    );
  }
  if (amount <= 0) {
    return out;
  }
  const leafColor = mix(
    mix(b.leaf.color, "#a9c45a", young * 0.7),
    b.leaf.autumn,
    autumn,
  );
  const t = tonesOf(leafColor);
  const order = sk.masses
    .map((m, i) => ({ m, i, near: nearOf(w, m.at) }))
    .sort((p, q) => p.near - q.near);
  for (const { m } of order) {
    // A mass thins as its leaves fall and fills as they come, the whole
    // crown together, some a little ahead: in early leaf a tree is a
    // green haze over its twigs. It keeps its size, round the twigs
    // that bear its leaves.
    const own = clamp((amount - ((m.seed * 0.618) % 1) * 0.3) / 0.7);
    if (own <= 0) {
      continue;
    }
    const c = pageOf(w, m.at);
    const r = m.r * w.k * lerp(0.9, 1, own);
    const els: Element[] =
      b.leaf.kind === "needle"
        ? [
            // A conifer's needles in tufts, bristling, apart enough to
            // show the sky and the branches between them.
            tuft([c[0] + r * 0.1, c[1] - r * 0.1], r * 0.82, m.seed, t.shade),
            tuft(
              [c[0] - r * 0.06, c[1] + r * 0.06],
              r * 0.66,
              m.seed + 7,
              t.base,
            ),
            blob(
              [c[0] - r * 0.24, c[1] + r * 0.2],
              r * 0.3,
              m.seed + 13,
              t.lit,
              5,
            ),
          ]
        : [
            blob([c[0] + r * 0.12, c[1] - r * 0.14], r, m.seed, t.shade),
            blob(
              [c[0] - r * 0.05, c[1] + r * 0.05],
              r * 0.84,
              m.seed + 7,
              t.base,
            ),
            blob(
              [c[0] - r * 0.3, c[1] + r * 0.3],
              r * 0.48,
              m.seed + 13,
              t.lit,
              6,
            ),
          ];
    out[slotOf(m.limb, out.length)]!.push(
      group(own < 1 ? { opacity: smoothstep(own) } : {}, els),
    );
  }
  return out;
}

/**
 * An orchard tree's year (an apple's): in blossom as its first leaves
 * open, in the first days of May, its petals down by the end of the
 * month; its fruit green and half grown at midsummer, ripe from late
 * September, and dropped by the end of November.
 */
export function orchardYear(y: number): {
  bloom: number;
  grown: number;
  ripe: number;
  dropped: number;
} {
  const bloom =
    y < 0.8
      ? 0
      : smoothstep(clamp((y - 0.835) / 0.035)) *
        (1 - smoothstep(clamp((y - 0.9) / 0.035)));
  // From a fruit just set to full size; none from the last's drop on.
  const since = y >= 0.92 ? y - 0.92 : y < 0.5 ? y + 0.08 : 0;
  return {
    bloom,
    grown: libm.pow(clamp(since / 0.32), 0.6),
    ripe: y < 0.5 ? smoothstep(clamp((y - 0.1) / 0.14)) : 0,
    dropped: y < 0.5 ? clamp((y - 0.29) / 0.14) : 0,
  };
}

/** Whether a tree at this size bears: an apple's kind, grown. */
const bears = (b: PlantBuild, grow: number): boolean =>
  b.fruit.type === "pome" && grow >= 4.5;

/** An orchard tree's blossom or its fruit at the time of year, each limb's apart, and what has dropped. */
function orchard(
  w: View,
  b: PlantBuild,
  sk: Skeleton,
  year: number,
  limbs: number,
): { bloom: Element[][]; fruit: Element[][]; down: Element[] } {
  const { bloom, grown, ripe, dropped } = orchardYear(year);
  const slots = limbs + 1;
  const blooms: Element[][] = Array.from({ length: slots }, () => []);
  const fruits: Element[][] = Array.from({ length: slots }, () => []);
  const down: Element[] = [];
  const order = sk.masses
    .map((m, i) => ({ m, i, near: nearOf(w, m.at) }))
    .sort((p, q) => p.near - q.near);
  if (bloom > 0) {
    const t = tonesOf(b.flower.color);
    const pink = tonesOf(mix(b.flower.color, "#e58aa4", 0.45)).base;
    // A cluster is its flowers, each as wide open as it is.
    const r = b.flower.length * w.k * 0.95;
    const back: P.Subpath[][] = Array.from({ length: slots }, () => []);
    const front: P.Subpath[][] = Array.from({ length: slots }, () => []);
    const eyes: P.Subpath[][] = Array.from({ length: slots }, () => []);
    for (const { m, i } of order) {
      const c = pageOf(w, m.at);
      const slot = slotOf(m.limb, slots);
      const R = m.r * w.k;
      const n = Math.round(clamp((R * R) / (r * r * 9), 3, 16));
      for (let j = 0; j < n; j++) {
        if (hashed(j, i + 3) > bloom * 1.05) {
          continue;
        }
        const a = j * 137.508 * DEG + i;
        const d = R * 0.96 * Math.sqrt((j + 0.5) / n);
        const p: Vec = [c[0] + d * libm.cos(a), c[1] + d * libm.sin(a) * 0.86];
        for (let f = 0; f < 5; f++) {
          const b5 = (f / 5) * TAU + j;
          const q: Vec =
            f === 0
              ? p
              : [p[0] + r * 1.15 * libm.cos(b5), p[1] + r * 1.0 * libm.sin(b5)];
          (f % 2 === 0 ? front : back)[slot]!.push(
            ...lined(oval(q, r, r * 0.86, 7), true),
          );
          if (f === 0) {
            eyes[slot]!.push(...lined(oval(q, r * 0.3, r * 0.3, 5), true));
          }
        }
      }
    }
    for (let s = 0; s < slots; s++) {
      if (front[s]!.length > 0) {
        blooms[s]!.push(
          path(back[s]!, { fill: pink, stroke: null }),
          path(front[s]!, { fill: t.lit, stroke: null }),
          path(eyes[s]!, { fill: b.flower.antherColor, stroke: null }),
        );
      }
    }
  }
  if (grown > 0) {
    const color = hueMix(b.fruit.unripe, b.fruit.color, ripe);
    const t = tonesOf(color);
    const r = (b.fruit.width / 2) * lerp(0.12, 1, grown) * w.k;
    const on: P.Subpath[][] = Array.from({ length: slots }, () => []);
    const lit: P.Subpath[][] = Array.from({ length: slots }, () => []);
    const fallen: P.Subpath[] = [];
    let id = 0;
    for (const { m, i } of order) {
      const c = pageOf(w, m.at);
      const slot = slotOf(m.limb, slots);
      const R = m.r * w.k;
      const n = 3 + Math.floor(hashed(i, 41) * 3);
      for (let j = 0; j < n; j++, id++) {
        const a = j * 137.508 * DEG + i * 1.7;
        const d = R * 0.88 * Math.sqrt((j + 0.6) / n);
        const p: Vec = [
          c[0] + d * libm.cos(a),
          c[1] + d * libm.sin(a) * 0.8 - R * 0.12,
        ];
        const u = hashed(id, 23);
        if (u < dropped) {
          // Under the tree, where it fell; gone in time.
          if (hashed(id, 24) < 0.32 && dropped < 1) {
            fallen.push(
              ...lined(
                oval(
                  [p[0] * 0.95, r * 0.8 - hashed(id, 25) * 0.02],
                  r,
                  r * 0.92,
                  9,
                ),
                true,
              ),
            );
          }
          continue;
        }
        on[slot]!.push(...lined(oval(p, r, r * 0.94, 9), true));
        lit[slot]!.push(
          ...lined(
            oval([p[0] - r * 0.32, p[1] + r * 0.34], r * 0.32, r * 0.26, 6),
            true,
          ),
        );
      }
    }
    for (let s = 0; s < slots; s++) {
      if (on[s]!.length > 0) {
        fruits[s]!.push(
          path(on[s]!, { fill: t.base, stroke: null }),
          path(lit[s]!, { fill: t.lit, stroke: null }),
        );
      }
    }
    if (fallen.length > 0) {
      down.push(path(fallen, { fill: t.shade, stroke: null }));
    }
  }
  return { bloom: blooms, fruit: fruits, down };
}

/** The leaves falling, while they fall: flecks under the crown. */
function falling(
  w: View,
  b: PlantBuild,
  sk: Skeleton,
  year: number,
): Element[] {
  if (!b.deciduous || year < 0.28 || year > 0.48) {
    return [];
  }
  const f = (year - 0.28) / 0.2;
  const color = tonesOf(b.leaf.autumn).base;
  const els: Element[] = [];
  const rand = seeded(5);
  for (let i = 0; i < 18; i++) {
    const x0 = (rand() - 0.5) * sk.width;
    const z0 = sk.height * (0.35 + 0.5 * rand());
    const phase = (f * 3 + rand()) % 1;
    const at: V3 = [
      x0 + libm.sin(phase * 9 + i) * sk.width * 0.03,
      -sk.width * 0.3,
      z0 * (1 - phase),
    ];
    const c = pageOf(w, at);
    const s = b.leaf.length * w.k * 1.6;
    els.push(
      filled(
        [
          [c[0] - s, c[1]],
          [c[0], c[1] + s * 0.5],
          [c[0] + s, c[1]],
          [c[0], c[1] - s * 0.5],
        ],
        color,
      ),
    );
  }
  return [group({ key: "falling", opacity: libm.sin(Math.PI * f) }, els)];
}

/**
 * The branches of one limb from rank `from` to rank `to`, each too thin
 * to show a taper, as lines: one path a rank, the thicker first, so
 * the drawing a growing tree carries each frame stays small.
 */
function twigsOf(
  w: View,
  b: PlantBuild,
  sk: Skeleton,
  slots: number,
  at: number,
  from: number,
  to: number,
): Element[] {
  const els: Element[] = [];
  for (let depth = from; depth <= to; depth++) {
    const subs: P.Subpath[] = [];
    let r = 0;
    for (const s of sk.wood) {
      if (s.depth !== depth || slotOf(s.limb, slots) !== at) {
        continue;
      }
      const page = s.line.map((p) => pageOf(w, p));
      subs.push(
        ...(depth <= 3
          ? P.smooth([page[0]!, page[2]!, page.at(-1)!])
          : P.polyline([page[0]!, page.at(-1)!])),
      );
      r += s.r0 + s.r1;
    }
    if (subs.length > 0) {
      els.push(
        path(subs, {
          fill: null,
          stroke: toned(b.trunk.color, 0.04),
          width: Math.max(0.004, (r * w.k) / subs.length),
          cap: "round",
          join: "round",
        }),
      );
    }
  }
  return els;
}

/** The group a limb's wood and leaves are drawn in: its own, or the trunk's. */
function slotOf(limb: number, slots: number): number {
  return limb + 1 < slots ? limb + 1 : 0;
}

/** The wood of a tree on the page: the bole and each limb in a group of its own. */
function woodOf(
  w: View,
  b: PlantBuild,
  sk: Skeleton,
  limbs: number,
): { bole: Element[]; limbs: Element[][] } {
  const t = tonesOf(b.trunk.color);
  const out: Element[][] = Array.from({ length: limbs + 1 }, () => []);
  const order = [...sk.wood].sort(
    (p, q) => nearOf(w, p.line[1]!) - nearOf(w, q.line[1]!),
  );
  // The limbs and their first forks are drawn tapered, nearest last;
  // the branches past them and the twigs, each too thin to show a
  // taper, as lines, one path a limb and a rank, so the drawing a
  // growing tree carries each frame stays small.
  // A pine's bark is orange up into its crown.
  const upper = b.trunk.upper !== "" ? tonesOf(b.trunk.upper) : t;
  for (const s of order) {
    if (s.depth <= 2) {
      out[slotOf(s.limb, out.length)]!.push(
        filled(woodShape(w, s), upper.base),
      );
    }
  }
  out.forEach((els, i) => els.push(...twigsOf(w, b, sk, out.length, i, 3, 3)));

  const boleShape = woodShape(w, sk.bole);
  const bole: Element[] = [filled(boleShape, t.base, { key: "trunk" })];
  if (b.trunk.upper !== "") {
    // The upper bole thin and flaking, orange, the lower thick and
    // plated, grey-brown: the change two fifths of the way up (judged).
    const [p0, p1] = [sk.bole.line[0]!, sk.bole.line.at(-1)!];
    const from = add3(p0, scale3(add3(p1, scale3(p0, -1)), 0.4));
    bole.push(
      filled(
        woodShape(w, {
          ...sk.bole,
          line: [from, add3(scale3(from, 0.5), scale3(p1, 0.5)), p1],
          r0: lerp(sk.bole.r0, sk.bole.r1, 0.4),
        }),
        upper.base,
        { key: "upperBark" },
      ),
    );
  }
  // The bark: a shaded side away from the light, and furrows up it.
  const [a, c] = [pageOf(w, sk.bole.line[0]!), pageOf(w, sk.bole.line.at(-1)!)];
  const r0 = sk.bole.r0 * w.k;
  const r1 = sk.bole.r1 * w.k;
  bole.push(
    filled(
      [
        [a[0] + r0 * 0.25, a[1]],
        [a[0] + r0, a[1]],
        [c[0] + r1, c[1]],
        [c[0] + r1 * 0.25, c[1]],
      ],
      t.shade,
      { opacity: 0.8 },
    ),
  );
  if (b.trunk.furrowed) {
    const lines: Vec[][] = [];
    for (let i = 0; i < 7; i++) {
      const u = -0.8 + (i / 6) * 1.6;
      lines.push([
        [a[0] + u * r0, a[1]],
        [
          lerp(a[0], c[0], 0.5) + u * lerp(r0, r1, 0.5) * 1.02,
          lerp(a[1], c[1], 0.5),
        ],
        [c[0] + u * r1, c[1]],
      ]);
    }
    for (const l of lines) {
      bole.push(stroked(l, t.shade, r0 * 0.08, { opacity: 0.7 }));
    }
  }
  return { bole, limbs: out };
}

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** How far the wind turns a limb, radians at a full gust. */
const SWAY_MOST = 0.035;

/** A tree's ground and, if asked, its roots in the soil cut away. */
/**
 * The ground, and with `roots` the soil cut away round the roots at
 * `grow`: they spread as the crown does, the seedling's taproot first.
 */
function groundOf(
  w: View,
  b: PlantBuild,
  grow: number,
  roots: boolean,
): { els: Element[]; pts: Vec[] } {
  const grown = skeletonAt(b, 5);
  let reach = Math.max(grown.width * 0.62, b.root.spread * 0.5) * w.k;
  const els: Element[] = [];
  const pts: Vec[] = [];
  if (roots) {
    const stem = grown.bole.r0 * 1.6;
    // The soil holds the roots grown full, whatever their stage.
    let depth = b.root.depth * w.k * 1.15;
    for (const [x, y] of drawRoots(w, [0, 0], b.root, 1, stem, true).pts) {
      reach = Math.max(reach, Math.abs(x) * 1.03);
      depth = Math.max(depth, -y * 1.06);
    }
    const share = heightAt(grow);
    const young = {
      ...b.root,
      spread: b.root.spread * share,
      depth: b.root.depth * Math.max(share, 0.3 * smoothstep(clamp(grow / 2))),
    };
    const r = drawRoots(
      w,
      [0, 0],
      young,
      1,
      Math.max(skeletonAt(b, grow).bole.r0 * 1.6, stem * 0.02),
      true,
    );
    const soil: Vec[] = [
      [-reach, 0],
      [reach, 0],
      [reach, -depth],
      [-reach, -depth],
    ];
    els.push(filled(soil, SOIL, { key: "soil" }));
    pts.push(...soil);
    els.push(...r.els);
    pts.push(...r.pts);
  }
  const t = 0.012 * HEIGHT;
  const ground: Vec[] = [
    [-reach, 0],
    [reach, 0],
    [reach, -t],
    [-reach, -t],
  ];
  els.push(filled(ground, "#8a6a4a", { key: "ground" }));
  pts.push(...ground);
  return { els, pts };
}

const SKELETONS = new Map<string, Skeleton>();

function skeletonAt(b: PlantBuild, grow: number): Skeleton {
  const key = JSON.stringify([b.size, b.trunk, b.crown, b.stem.width, grow]);
  let s = SKELETONS.get(key);
  if (s === undefined) {
    s = skeletonOf(b, grow);
    if (SKELETONS.size > 32) {
      SKELETONS.clear();
    }
    SKELETONS.set(key, s);
  }
  return s;
}

/** The whole tree at its state. */
export function drawTree(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
): Whole {
  const w = treeView(b);
  const grow = Math.min(st.grow, 5);
  const sk = skeletonAt(b, grow);
  const limbs = sk.bases.length;
  // The ground and the roots kept apart from the wood: a gust moves
  // neither, and the roots alone redraw as the tree grows.
  const soil = { b, grow: roots ? grow : 5, roots };
  const drawSoil = (q: typeof soil) => [
    group({}, groundOf(w, q.b, q.grow, q.roots).els),
  ];
  const ground = (
    ctx === undefined ? drawSoil(soil) : keptPart("ground", soil, ctx, drawSoil)
  )[0]!.children;
  const still = { b, grow };
  const drawStill = (q: typeof still) => {
    const s = skeletonAt(q.b, q.grow);
    const wd = woodOf(w, q.b, s, s.bases.length);
    return [group({}, wd.bole), ...wd.limbs.map((l) => group({}, l))];
  };
  const kept =
    ctx === undefined
      ? drawStill(still)
      : keptPart("wood", still, ctx, drawStill);
  const parts = [ground, ...kept.map((e) => e.children)];
  const leafProps = { b, grow, year: st.year };
  const drawLeaves = (q: typeof leafProps) => {
    const s = skeletonAt(q.b, q.grow);
    return foliage(w, q.b, s, q.year, s.bases.length).map((l) => group({}, l));
  };
  const leaves = (
    ctx === undefined
      ? drawLeaves(leafProps)
      : keptPart("leaves", leafProps, ctx, drawLeaves)
  ).map((e) => e.children);
  const bend = st.bend;
  const swung = (i: number, els: readonly Element[]): Element => {
    if (bend === 0 || i === 0) {
      return group({}, els);
    }
    const base = pageOf(w, sk.bases[i - 1]!);
    // Each limb in its own time, so the crown does not move as one.
    const own = bend * (0.7 + 0.3 * libm.sin(i * 1.7));
    return group(
      { pivot: base, rotate: (-own * SWAY_MOST * 180) / Math.PI },
      els,
    );
  };
  const els: Element[] = [...parts[0]!, ...parts[1]!];
  const wood: Element[] = [];
  const crown: Element[] = [];
  for (let i = 0; i <= limbs; i++) {
    wood.push(swung(i, parts[2 + i] ?? []));
    crown.push(swung(i, leaves[i] ?? []));
  }
  els.push(group({ key: "limbs" }, wood), group({ key: "crown" }, crown));
  if (bears(b, st.grow)) {
    const q = { b, grow, year: st.year };
    const drawOrchard = (p: typeof q) => {
      const s = skeletonAt(p.b, p.grow);
      const o = orchard(w, p.b, s, p.year, s.bases.length);
      return [
        ...o.bloom.map((e) => group({}, e)),
        ...o.fruit.map((e) => group({}, e)),
        group({}, o.down),
      ];
    };
    const made =
      ctx === undefined
        ? drawOrchard(q)
        : keptPart("orchard", q, ctx, drawOrchard);
    const limbed = (from: number): Element[] =>
      made
        .slice(from, from + limbs + 1)
        .flatMap((e, i) =>
          e.children.length > 0 ? [swung(i, e.children)] : [],
        );
    for (const [key, list] of [
      ["flowers", limbed(0)],
      ["fruit", limbed(limbs + 1)],
      ["windfalls", made.at(-1)!.children],
    ] as const) {
      if (list.length > 0) {
        els.push(group({ key }, list));
      }
    }
  }
  els.push(...falling(w, b, sk, b.deciduous ? st.year : 0));
  const pts: Vec[] = [];
  for (const s of [sk.bole, ...sk.wood]) {
    pts.push(...woodShape(w, s));
  }
  for (const m of sk.masses) {
    const c = pageOf(w, m.at);
    const r = m.r * w.k * 1.18;
    pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
  }
  const g = groundOf(w, b, grow, roots);
  pts.push(...g.pts);
  const anchors: Record<string, Vec> = {
    base: [0, 0],
    trunk: pageOf(w, [0, 0, sk.bole.line.at(-1)![2] * 0.5]),
    crown: pageOf(w, [0, 0, (sk.bole.line.at(-1)![2] + sk.height) / 2]),
    // The top of the crown as drawn, its leaf masses round the height.
    top: [
      0,
      Math.min(
        pageOf(w, [0, 0, sk.height])[1],
        Math.max(...pts.map((p) => p[1])),
      ),
    ],
  };
  if (roots) {
    anchors["roots"] = [0, -b.root.depth * w.k * 0.4];
  }
  return { els, pts, anchors };
}

/**
 * The way water takes up a tree: along a root, up its trunk and out
 * along one branch, on the right of its crown, to the leaves at its end.
 */
export function treeWay(b: PlantBuild, st: PlantState): Way {
  const w = treeView(b);
  const grow = Math.min(st.grow, 5);
  const sk = skeletonAt(b, grow);
  const tall = sk.height * w.k;
  const score = (s: Segment): number => {
    const [x, y] = pageOf(w, s.line.at(-1)!);
    return x - Math.abs(y - tall * 0.72);
  };
  let s = sk.wood
    .filter((g) => g.limb >= 0)
    .reduce((a, z) => (score(z) > score(a) ? z : a));
  const limb = s.limb;
  const out: V3[] = [...s.line];
  for (;;) {
    const [x, y, z] = s.line[0]!;
    const from = sk.wood.find((g) => {
      const e = g.line.at(-1)!;
      return g.limb === limb && e[0] === x && e[1] === y && e[2] === z;
    });
    if (from === undefined) {
      break;
    }
    out.unshift(...from.line.slice(0, -1));
    s = from;
  }
  const base = pageOf(w, sk.bases[limb]!);
  const own = st.bend * (0.7 + 0.3 * libm.sin((limb + 1) * 1.7));
  const stem = skeletonAt(b, 5).bole.r0 * 1.6;
  return {
    root: drawRoots(
      w,
      [0, 0],
      b.root,
      1,
      Math.max(sk.bole.r0 * 1.6, stem * 0.02),
      true,
    ).way!,
    stem: [...sk.bole.line.map((p) => pageOf(w, p)), base],
    leaf: out.map((p) => turned(pageOf(w, p), -own * SWAY_MOST, base)),
  };
}

/** The box of a grown tree, swaying either way: it holds still through its year and its growth. */
export function treeBounds(
  b: PlantBuild,
  roots: boolean,
  wind: number,
): [number, number, number, number] {
  const w = treeView(b);
  const sk = skeletonAt(b, 5);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = ([x, y]: Vec) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  const st: PlantState = {
    grow: 5,
    open: 1,
    wilt: 0,
    bend: 0,
    swing: 0,
    day: 0,
    year: 0,
    light: null,
    catch: null,
  };
  drawTree(b, st, roots, undefined).pts.forEach(add);
  // A gust turns the crown about its limbs' bases by at most this much.
  const reach = sk.height * w.k * SWAY_MOST * Math.max(wind, 0.2) * 1.2;
  return [
    x0 - reach - 0.05,
    y0 - 0.05,
    x1 + reach + 0.05,
    y1 + reach * 0.3 + 0.05,
  ];
}
