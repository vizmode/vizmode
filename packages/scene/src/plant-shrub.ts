/**
 * A shrub (plant.ts, `form: "shrub"`): woody stems from its crown at
 * the ground and no trunk, each cane carrying side shoots that bear the
 * leaves, the flowers and the fruit, a rose's arching over, a
 * blueberry's standing up in a vase. Its leaves are drawn as a tree's
 * are, in masses, but each the size of a few leaves round its shoot, so
 * the canes show between them. Prickles on the canes are drawn where
 * they read.
 *
 * The canes and their shoots are grown by the shrub's own rule, as a
 * tree's limbs are (plant-tree.ts): each cane rises from the crown and
 * bends over as its shape says, gives off its laterals up its upper
 * part, and is fitted to the measured height and spread with at most
 * an eighth of stretch. Its year is a deciduous tree's (`leafYear`):
 * the leaves turn their autumn color, fall, and come again in spring.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { keptPart } from "./memo.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  TAU,
  band,
  hashed,
  lined,
  lookAt,
  nearOf,
  pageOf,
  seeded,
} from "./plant-geom.ts";
import { drawRoots, filled, SOIL } from "./plant-organs.ts";
import { leafYear } from "./plant-tree.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { Way } from "./plant-water.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3, sub3 } from "./tube.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** The grown shrub's height in the drawing, in units. */
const HEIGHT = 4;

/** The camera's elevation for a shrub, degrees: a little above its middle. */
const ELEVATION = 10;

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** A shoot of wood: a cane (depth 0) or a lateral off it (1). */
interface Shoot {
  readonly line: readonly V3[];
  readonly r0: number;
  readonly r1: number;
  readonly cane: number;
  readonly depth: number;
}

/** Where a shoot ends in flowers or fruit: a cluster at a lateral's tip, or a raceme in an axil. */
interface Bloom {
  readonly at: V3;
  /** Its axis: up out of a rose's cluster, down along a raceme. */
  readonly axis: V3;
  readonly cane: number;
  readonly seed: number;
}

/** A prickle on a cane: where it stands, the way it points. */
interface Prickle {
  readonly at: V3;
  readonly out: V3;
  readonly along: V3;
  readonly cane: number;
}

export interface ShrubSkeleton {
  readonly shoots: readonly Shoot[];
  readonly blooms: readonly Bloom[];
  readonly prickles: readonly Prickle[];
  /** Each cane's foot, about which the wind turns it. */
  readonly bases: readonly V3[];
  readonly height: number;
  readonly width: number;
}

/** A stage's share of the grown shrub's height: a seedling, a young plant, grown. */
export function shrubHeightAt(g: number): number {
  const stops = [0, 0, 0.02, 0.22, 1, 1, 1];
  const i = clamp(Math.floor(g), 0, 5);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/** How a cane rises at its foot and at its tip by the shrub's shape, degrees above level. */
const RISE: Readonly<Record<string, readonly [number, number]>> = {
  // A rose's canes rise and arch over, their tips toward the ground.
  arching: [72, -28],
  // A blueberry's stand up in a vase, leaning out a little.
  upright: [82, 64],
  round: [58, 18],
};

/** The shrub's canes, laterals, leaves, flowers and prickles at a stage of its growth, in the world. */
export function shrubSkeleton(b: PlantBuild, grow: number): ShrubSkeleton {
  const g = clamp(grow, 0, 6);
  const q = shrubHeightAt(g);
  const H = Math.max(b.size * q, 0.5);
  const W = Math.max(b.crown.width * q, H * 0.3);
  const rand = seeded(b.crown.seed + 11);
  // A young plant is one cane; the rest come up from its crown as it grows.
  const canes = Math.max(1, Math.round(lerp(1, b.crown.limbs, clamp(g - 3))));
  const [r0Deg, r1Deg] = RISE[b.crown.shape] ?? RISE["round"]!;
  const arching = b.crown.shape === "arching";
  // An arching cane is longer than the shrub is tall.
  const reach = H * (arching ? 1.45 : 1.05);
  const shoots: Shoot[] = [];
  const bases: V3[] = [];
  // The canes rise from a crown as wide as they stand side by side.
  const crownR = Math.max(b.stem.width * Math.sqrt(canes) * 1.6, H * 0.03);
  for (let i = 0; i < canes; i++) {
    const az = (i / canes) * TAU + rand() * 0.9 + 0.3;
    const out: V3 = [libm.cos(az), libm.sin(az), 0];
    const lean = lerp(0.8, 1.15, rand());
    const base: V3 = scale3(
      out,
      canes === 1 ? 0 : crownR * lerp(0.5, 1, rand()),
    );
    const len = reach * lerp(0.8, 1.05, rand());
    const rise0 = (90 - (90 - r0Deg) * lean) * DEG;
    const rise1 = (90 - (90 - r1Deg) * lean) * DEG;
    const n = 8;
    const line: V3[] = [base];
    let p = base;
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) / n;
      const rise = lerp(rise0, rise1, libm.pow(u, arching ? 1.6 : 1.2));
      const d: V3 = [
        libm.cos(rise) * out[0],
        libm.cos(rise) * out[1],
        libm.sin(rise),
      ];
      p = add3(p, scale3(d, len / n));
      line.push(p);
    }
    bases.push(base);
    const r = (b.stem.width / 2) * lerp(0.6, 1, clamp(g - 3));
    shoots.push({ line, r0: r, r1: r * 0.45, cane: i, depth: 0 });
    // Laterals up its upper part, alternate, rising toward the light.
    const m = Math.max(2, Math.round(len / (b.size * 0.1)));
    for (let k = 0; k < m; k++) {
      const u = lerp(0.3, 0.95, (k + 0.5) / m);
      const at = pointAt(line, u);
      const tan = tangentAt(line, u);
      // Round the cane in turn, a little over a third of a turn apart.
      const az2 = k * 2.4 + rand() * 0.6;
      const [ua, va] = across(tan);
      const out2 = add3(scale3(ua, libm.cos(az2)), scale3(va, libm.sin(az2)));
      // Out from the cane and up toward the light, the more where it
      // arches over.
      const d = norm3(
        add3(add3(scale3(tan, 0.6), out2), [
          0,
          0,
          0.35 + Math.max(0, -tan[2]) * 1.2,
        ]),
      );
      const ll = len * lerp(0.24, 0.12, u) * lerp(0.75, 1.25, rand());
      const lat: V3[] = [
        at,
        add3(at, scale3(d, ll * 0.5)),
        add3(add3(at, scale3(d, ll)), [0, 0, -ll * 0.08]),
      ];
      shoots.push({ line: lat, r0: r * 0.45, r1: r * 0.2, cane: i, depth: 1 });
    }
  }
  // Fitted to the measured spread and height, with at most an eighth
  // of stretch, which would turn every angle.
  let [x0, x1, y0, y1, z1] = [
    Infinity,
    -Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];
  for (const s of shoots) {
    for (const [x, y, z] of s.line) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      z1 = Math.max(z1, z);
    }
  }
  const leafReach = b.leaf.kind === "compound" ? b.leaf.length : b.leaf.length;
  const sz = (H - leafReach * 0.4 * q) / Math.max(z1, 1e-6);
  const sw = (W - leafReach * q) / Math.max(x1 - x0, y1 - y0, 1e-6);
  const s = clamp(sw, sz / 1.125, sz * 1.125);
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const fit = ([x, y, z]: V3): V3 => [(x - cx) * s, (y - cy) * s, z * sz];
  const fitted = shoots.map((sh) => ({ ...sh, line: sh.line.map(fit) }));
  const feet = bases.map(fit);
  const blooms: Bloom[] = [];
  const prickles: Prickle[] = [];
  let seed = 0;
  for (const sh of fitted) {
    const L = lengthOf3(sh.line);
    if (sh.depth === 1) {
      const tip = sh.line.at(-1)!;
      const axis =
        b.flower.where === "axillary"
          ? norm3(add3(tangentAt(sh.line, 1), [0, 0, -1.6]))
          : norm3(add3(tangentAt(sh.line, 1), [0, 0, 0.4]));
      blooms.push({ at: tip, axis, cane: sh.cane, seed: seed++ });
    }
    if (b.stem.prickles > 0 && sh.depth === 0) {
      // Prickles every so often along the cane, round it.
      // As many as stand apart: closer than a few lengths they would
      // read as a fringe, not prickles.
      const n = Math.floor(
        Math.min((L / 10) * b.stem.prickles, L / (b.stem.prickle * 2.5)),
      );
      for (let j = 0; j < n; j++) {
        const u = (j + 0.5) / n;
        const tan = tangentAt(sh.line, u);
        const az = (j * 137.5 + sh.cane * 47) * DEG;
        const out = norm3(cross3(tan, [libm.cos(az), libm.sin(az), 0.2]));
        prickles.push({
          at: pointAt(sh.line, u),
          out,
          along: tan,
          cane: sh.cane,
        });
      }
    }
  }
  let height = 0;
  let width = 0;
  for (const sh of fitted) {
    for (const p of sh.line) {
      height = Math.max(height, p[2]);
      width = Math.max(width, Math.abs(p[0]) * 2, Math.abs(p[1]) * 2);
    }
  }
  return {
    shoots: fitted,
    blooms,
    prickles,
    bases: feet,
    height: height + leafReach * 0.4 * q,
    width: width + leafReach * q,
  };
}

function lengthOf3(line: readonly V3[]): number {
  let L = 0;
  for (let i = 1; i < line.length; i++) {
    const d = sub3(line[i]!, line[i - 1]!);
    L += Math.hypot(d[0], d[1], d[2]);
  }
  return L;
}

/** The point `u` of the way along a line, by its points. */
function pointAt(line: readonly V3[], u: number): V3 {
  const t = clamp(u) * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(t));
  const f = t - i;
  return add3(scale3(line[i]!, 1 - f), scale3(line[i + 1]!, f));
}

function tangentAt(line: readonly V3[], u: number): V3 {
  const t = clamp(u) * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(t));
  return norm3(sub3(line[i + 1]!, line[i]!));
}

export function shrubView(b: PlantBuild): View {
  return { look: lookAt(ELEVATION), k: HEIGHT / b.size };
}

const SKELETONS = new Map<string, ShrubSkeleton>();

/** The points a kept drawing of the ground reaches, by the drawing. */
const GROUND_PTS = new WeakMap<object, readonly Vec[]>();

/** The stage a shrub is grown by: its canes, their shoots and leaves change no more after it. */
const GROWN = 4;

function skeletonAt(b: PlantBuild, grow: number): ShrubSkeleton {
  grow = Math.min(grow, GROWN);
  const key = JSON.stringify([
    b.size,
    b.crown,
    b.stem,
    b.leaf.length,
    b.leaf.kind,
    b.flower.where,
    grow,
  ]);
  let s = SKELETONS.get(key);
  if (s === undefined) {
    s = shrubSkeleton(b, grow);
    if (SKELETONS.size > 32) {
      SKELETONS.clear();
    }
    SKELETONS.set(key, s);
  }
  return s;
}

/** How far the wind turns a cane about its foot, radians at a full gust. */
const SWAY_MOST = 0.07;

/** A frame across a direction: two directions square to it. */
function across(d: V3): [V3, V3] {
  const u = norm3(
    Math.abs(d[2]) > 0.95 ? cross3([0, 1, 0], d) : cross3([0, 0, 1], d),
  );
  return [u, norm3(cross3(d, u))];
}

/** The wood of each cane on the page: the cane tapered, its laterals as lines, its prickles where they read. */
function woodOf(w: View, b: PlantBuild, sk: ShrubSkeleton): Element[][] {
  const out: Element[][] = sk.bases.map(() => []);
  const t = tonesOf(b.stem.color);
  const lats: Shoot[][] = sk.bases.map(() => []);
  for (const s of sk.shoots) {
    if (s.depth === 0) {
      const page = s.line.map((p) => pageOf(w, p));
      out[s.cane]!.push(
        filled(band(page, 2 * s.r0 * w.k, 2 * s.r1 * w.k), t.base),
      );
    } else {
      lats[s.cane]!.push(s);
    }
  }
  lats.forEach((ss, i) => {
    if (ss.length === 0) {
      return;
    }
    out[i]!.push(
      path(
        ss.flatMap((s) => lined(s.line.map((p) => pageOf(w, p)))),
        {
          fill: null,
          stroke: toned(b.stem.color, 0.05),
          width: Math.max(0.004, 2 * ss[0]!.r0 * w.k),
          cap: "round",
          join: "round",
        },
      ),
    );
  });
  // A prickle's hook, as long as it is, leaning back down the cane.
  const len = b.stem.prickle;
  if (len * w.k >= 0.008 && sk.prickles.length > 0) {
    const by: Vec[][][] = sk.bases.map(() => []);
    const r = sk.shoots[0]!.r0;
    for (const pr of sk.prickles) {
      // Those that stand out from the cane's edges as seen, not toward
      // the eye or away from it.
      if (Math.abs(dot3(pr.out, w.look.v)) > 0.55) {
        continue;
      }
      const foot = add3(pr.at, scale3(pr.out, r * 0.8));
      const half = scale3(pr.along, len * 0.4);
      const tip = add3(
        add3(foot, scale3(pr.out, len)),
        scale3(pr.along, -len * (b.stem.hooked ? 0.55 : 0.15)),
      );
      by[pr.cane]!.push([
        pageOf(w, sub3(foot, half)),
        pageOf(w, add3(foot, half)),
        pageOf(w, tip),
      ]);
    }
    by.forEach((tris, i) => {
      if (tris.length > 0) {
        out[i]!.push(
          path(
            tris.flatMap((p) => lined(p, true)),
            {
              key: "prickles",
              fill: b.stem.prickleColor,
              stroke: null,
            },
          ),
        );
      }
    });
  }
  return out;
}

/** A mass of leaves round a shoot on the page: a scalloped round, flat beneath. */
function massOf(c: Vec, r: number, seed: number, n: number): Vec[] {
  const ph = hashed(seed, 1) * TAU;
  const ph2 = hashed(seed, 2) * TAU;
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const k = 1 + 0.12 * libm.sin(4 * t + ph) + 0.08 * libm.sin(3 * t + ph2);
    const y = libm.sin(t);
    // Flat beneath: a mass hangs from its shoot.
    const v = y > 0 ? y * 0.75 : y;
    return [c[0] + r * k * libm.cos(t), c[1] + r * k * v * 0.82];
  });
}

/** The stage a shrub's leaves begin to unfold. */
const LEAFING = 2.4;

/** How many lots a shrub's leaves fall in, some a little ahead of the rest. */
const FALLS = 4;

/** A mass's tones, drawn in turn: shaded, its body, lit. */
const TONES = 3;

/**
 * The outlines of the masses of leaves along each leafy shoot, as a
 * tree's crown is drawn, but each round a shoot and the size of a few
 * leaves, so the canes show between them: by cane, then by the lot it
 * falls in (`FALLS`), then by tone (`TONES`), one path each. The year
 * colors and fades them (`leavesOf`) and the drawing keeps its shapes.
 */
function leafShapesOf(
  w: View,
  b: PlantBuild,
  sk: ShrubSkeleton,
  grow: number,
): Element[][] {
  const out: Element[][] = sk.bases.map(() => []);
  const leafing = clamp((grow - LEAFING) / 1.6);
  const lf = b.leaf;
  // A mass is a few leaves across, round its shoot.
  const leafReach =
    lf.kind === "compound"
      ? lf.length + lf.leaflet * 0.8
      : lf.length + lf.petiole;
  const r0 = leafReach * 1.5 * w.k;
  const lots = sk.bases.map(() =>
    Array.from({ length: FALLS * TONES }, () => [] as Vec[][]),
  );
  let seed = 0;
  if (leafing > 0) {
    for (const sh of sk.shoots) {
      const grown = smoothstep(
        clamp((leafing - (sh.depth === 0 ? 0 : 0.25)) / 0.6),
      );
      const from = sh.depth === 0 ? 0.45 : 0.3;
      const L = lengthOf3(sh.line) * w.k * (1 - from);
      const n = Math.max(1, Math.round(L / (r0 * 1.4)));
      for (let j = 0; j < n; j++) {
        seed++;
        const r = r0 * grown * lerp(0.85, 1.1, hashed(seed, 3));
        if (r <= 0) {
          continue;
        }
        const u = from + ((1 - from) * (j + (n === 1 ? 0.7 : 0.5))) / n;
        const c = pageOf(w, pointAt(sh.line, u));
        const lot = Math.floor(((seed * 0.618) % 1) * FALLS);
        const into = lots[sh.cane]!;
        into[lot * TONES]!.push(
          massOf([c[0] + r * 0.1, c[1] - r * 0.1], r, seed, 9),
        );
        into[lot * TONES + 1]!.push(
          massOf([c[0] - r * 0.06, c[1] + r * 0.06], r * 0.8, seed + 7, 8),
        );
        into[lot * TONES + 2]!.push(
          massOf([c[0] - r * 0.28, c[1] + r * 0.28], r * 0.42, seed + 13, 6),
        );
      }
    }
  }
  lots.forEach((cane, i) => {
    for (const shapes of cane) {
      out[i]!.push(
        path(
          shapes.flatMap((m) => P.smooth(m, true)),
          { fill: null, stroke: null },
        ),
      );
    }
  });
  return out;
}

/** A cane's leaves at the time of year (`leavesOf`), in a group of their own. */
function leavesIn(
  b: PlantBuild,
  shapes: readonly Element[],
  year: number,
): Element[] {
  const els = leavesOf(b, shapes, year);
  return els.length === 0 ? [] : [group({ key: "leaves" }, els)];
}

/**
 * The leaves of a cane at the time of year: its masses' shapes
 * (`leafShapesOf`), each lot colored and faded as the year has it, the
 * young leaves of spring yellower, some lots tinting and falling a
 * little ahead of the rest in autumn. The shapes are the same objects
 * every frame, so a year turning builds only the paths' colors.
 */
function leavesOf(
  b: PlantBuild,
  shapes: readonly Element[],
  year: number,
): Element[] {
  const { amount, autumn, young } = leafYear(b.deciduous ? year : 0);
  if (amount <= 0) {
    return [];
  }
  const lf = b.leaf;
  const spring = mix(lf.color, "#a9c45a", young * 0.7);
  const out: Element[] = [];
  for (let lot = 0; lot < FALLS; lot++) {
    const ahead = lot / (FALLS - 1);
    const own = clamp((amount - ahead * 0.3) / 0.7);
    if (own <= 0.02) {
      continue;
    }
    const t = tonesOf(
      mix(spring, lf.autumn, clamp(autumn * lerp(0.85, 1.3, ahead))),
    );
    const fills = [t.shade, t.base, t.lit];
    for (let tone = 0; tone < TONES; tone++) {
      const shape = shapes[lot * TONES + tone] as { d: P.Path } | undefined;
      if (shape === undefined || shape.d.length === 0) {
        continue;
      }
      out.push(
        path(shape.d, {
          fill: fills[tone]!,
          stroke: null,
          ...(own < 1 ? { opacity: smoothstep(own) } : {}),
        }),
      );
    }
  }
  return out;
}

/**
 * The flowers or fruit at each bloom, by stage: buds from 3.9, open
 * through 4.6 to 5, the petals falling and the fruit swelling and
 * ripening from 5.2 to 6. A rose's cluster of open cups at a shoot's
 * tip, its hips after; a blueberry's raceme of urns hanging from an
 * axil, its berries after.
 */
function bloomsOf(
  w: View,
  b: PlantBuild,
  sk: ShrubSkeleton,
  grow: number,
  open: number,
): Element[][] {
  const out: Element[][] = sk.bases.map(() => []);
  const bud = smoothstep(clamp((grow - 3.9) / 0.7));
  const fruit = smoothstep(clamp((grow - 5.2) / 0.5));
  if (bud <= 0 && fruit < 0.5) {
    return out;
  }
  const fl = b.flower;
  const fr = b.fruit;
  const opening = smoothstep(clamp((grow - 4.5) / 0.5)) * open;
  const petals: Vec[][][] = sk.bases.map(() => []);
  const hearts: Vec[][][] = sk.bases.map(() => []);
  const fruits: Vec[][][] = sk.bases.map(() => []);
  const crowns: Vec[][][] = sk.bases.map(() => []);
  const stalks: Vec[][][] = sk.bases.map(() => []);
  const n = Math.max(1, fl.count);
  for (const bl of sk.blooms) {
    const [u, v] = across(bl.axis);
    for (let i = 0; i < n; i++) {
      // Each on its stalk, fanned about the cluster's axis, or down the raceme.
      const urn = fl.type === "urn";
      const a = (i / n) * TAU + bl.seed;
      const spread = urn ? 0.25 : 0.55;
      const d = norm3(
        add3(
          bl.axis,
          add3(
            scale3(u, libm.cos(a) * spread),
            scale3(v, libm.sin(a) * spread),
          ),
        ),
      );
      const stalk = Math.max(fl.pedicel, fl.length * 0.6);
      const at = urn
        ? add3(
            add3(bl.at, scale3(bl.axis, fl.length * 1.1 * i)),
            scale3(d, stalk),
          )
        : add3(bl.at, scale3(d, stalk * (n === 1 ? 0.2 : 1)));
      stalks[bl.cane]!.push([
        pageOf(
          w,
          urn ? add3(bl.at, scale3(bl.axis, fl.length * 1.1 * i)) : bl.at,
        ),
        pageOf(w, at),
      ]);
      if (fruit < 0.5) {
        if (urn) {
          // An urn hangs mouth down: a round body narrowing to its mouth.
          const L = fl.length * lerp(0.5, 1, bud);
          const c = add3(at, [0, 0, -L * 0.5]);
          petals[bl.cane]!.push(
            ovalIn(
              w,
              c,
              [0, 0, 1],
              L * 0.5,
              fl.width * 0.5 * lerp(0.6, 1, bud),
              6,
            ),
          );
        } else {
          const R = fl.length * lerp(0.25, 1, opening) * lerp(0.6, 1, bud);
          petals[bl.cane]!.push(cupIn(w, at, d, R, fl.parts, opening));
          if (opening > 0.3) {
            hearts[bl.cane]!.push(
              ovalIn(w, add3(at, scale3(d, R * 0.05)), d, R * 0.3, R * 0.3, 7),
            );
          }
        }
      } else {
        const L = fr.length * lerp(0.4, 1, fruit);
        const W = fr.width * lerp(0.4, 1, fruit);
        const axis = urn ? ([0, 0, -1] as V3) : d;
        const c = add3(at, scale3(axis, L * 0.5));
        fruits[bl.cane]!.push(ovalIn(w, c, axis, L * 0.5, W * 0.5, 8));
        if (fr.calyx) {
          crowns[bl.cane]!.push(
            ovalIn(
              w,
              add3(c, scale3(axis, L * 0.48)),
              axis,
              W * 0.12,
              W * 0.22,
              5,
            ),
          );
        }
      }
    }
  }
  const petal = fl.type === "urn" ? fl.color : fl.color;
  sk.bases.forEach((_, i) => {
    // A cane's flowers, or its fruit's stalks and its fruit, the fruit
    // colored as it ripens (`fruitRipe`), the flowers hidden out of
    // leaf (`drawShrub`).
    const els: Element[] = [];
    const fruitStalks: Element[] = [];
    const bodies: Element[] = [];
    if (stalks[i]!.length > 0) {
      (fruit < 0.5 ? els : fruitStalks).push(
        path(
          stalks[i]!.flatMap((s) => lined(s)),
          {
            fill: null,
            stroke: toned(b.stem.color, 0.05),
            width: Math.max(0.003, b.stem.width * w.k * 0.15),
            cap: "round",
          },
        ),
      );
    }
    if (petals[i]!.length > 0) {
      const green = 1 - smoothstep(clamp((grow - 4.1) / 0.5));
      els.push(
        path(
          petals[i]!.flatMap((p) => lined(p, true)),
          {
            key: "flowers",
            fill: mix(petal, b.leaf.color, green * 0.7),
            stroke: null,
          },
        ),
      );
    }
    if (hearts[i]!.length > 0) {
      els.push(
        path(
          hearts[i]!.flatMap((p) => lined(p, true)),
          { fill: fl.antherColor, stroke: null },
        ),
      );
    }
    if (fruits[i]!.length > 0) {
      bodies.push(
        path(
          fruits[i]!.flatMap((p) => lined(p, true)),
          {
            key: fr.type === "hip" ? "hips" : "berries",
            fill: fr.unripe,
            stroke: null,
          },
        ),
      );
    }
    if (crowns[i]!.length > 0) {
      bodies.push(
        path(
          crowns[i]!.flatMap((p) => lined(p, true)),
          { fill: toned(fr.unripe, -0.25), stroke: null },
        ),
      );
    }
    out[i]!.push(group({}, els), group({}, fruitStalks), group({}, bodies));
  });
  return out;
}

/**
 * A body of revolution in the world, a berry, a hip or an urn, about
 * `c`, its long axis along `axis`, as it shows on the page: its axis
 * foreshortened, never shorter than it is wide.
 */
function ovalIn(
  w: View,
  c: V3,
  axis: V3,
  a: number,
  r: number,
  n: number,
): Vec[] {
  const p = pageOf(w, c);
  const q = pageOf(w, add3(c, scale3(axis, a)));
  let [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  const along = Math.hypot(dx, dy);
  const R = r * w.k;
  if (along < 1e-9) {
    [dx, dy] = [0, 1];
  } else {
    [dx, dy] = [dx / along, dy / along];
  }
  const A = Math.max(along, R);
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const x = A * libm.cos(t);
    const y = R * libm.sin(t);
    return [p[0] + dx * x - dy * y, p[1] + dy * x + dx * y];
  });
}

/** An open cup flower seen in the world: its petals' scalloped round square to `axis`, `parts` of them. */
function cupIn(
  w: View,
  c: V3,
  axis: V3,
  R: number,
  parts: number,
  open: number,
): Vec[] {
  const [u, v] = across(axis);
  const m = Math.max(3, parts) * 3;
  // A bud is a closed point; open, the petals' rounded ends.
  return Array.from({ length: m }, (_, i) => {
    const t = (i / m) * TAU;
    const lobe = 0.78 + 0.22 * Math.abs(libm.cos((t * Math.max(3, parts)) / 2));
    const r = R * lerp(0.45, lobe, open);
    return pageOf(
      w,
      add3(c, add3(scale3(u, r * libm.cos(t)), scale3(v, r * libm.sin(t)))),
    );
  });
}

/** The ground, and with `roots` the soil cut away round the roots at `grow`. */
function groundOf(
  w: View,
  b: PlantBuild,
  grow: number,
  roots: boolean,
): { els: Element[]; pts: Vec[] } {
  const grown = skeletonAt(b, 5);
  let reach = Math.max(grown.width * 0.6, b.root.spread * 0.5) * w.k;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const stem = b.stem.width * Math.sqrt(b.crown.limbs);
  if (roots) {
    let depth = b.root.depth * w.k * 1.12;
    for (const [x, y] of drawRoots(w, [0, 0], b.root, 1, stem, true).pts) {
      reach = Math.max(reach, Math.abs(x) * 1.04);
      depth = Math.max(depth, -y * 1.06);
    }
    const soil: Vec[] = [
      [-reach, 0],
      [reach, 0],
      [reach, -depth],
      [-reach, -depth],
    ];
    els.push(filled(soil, SOIL, { key: "soil" }));
    pts.push(...soil);
    const share = shrubHeightAt(grow);
    if (grow > 0.8) {
      const young = {
        ...b.root,
        spread: b.root.spread * share,
        depth:
          b.root.depth * Math.max(share, 0.3 * smoothstep(clamp(grow / 2))),
      };
      const r = drawRoots(
        w,
        [0, 0],
        young,
        1,
        Math.max(stem * share, stem * 0.05),
        true,
      );
      els.push(...r.els);
      pts.push(...r.pts);
    }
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

/** The whole shrub at its state. */
export function drawShrub(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
): Whole {
  const w = shrubView(b);
  const grow = st.grow;
  // The canes and leaves are grown at GROWN, and drawn the same after.
  const grown = Math.min(grow, GROWN);
  const sk = skeletonAt(b, grown);
  const keep = <Q extends object>(
    name: string,
    q: Q,
    draw: (q: Q) => Element[],
  ): Element[] => (ctx === undefined ? draw(q) : keptPart(name, q, ctx, draw));
  // Each cane's drawing in a group of its own, so a gust turns it whole.
  const byCane = <Q extends object>(
    name: string,
    q: Q,
    draw: (q: Q) => Element[][],
  ): (readonly Element[])[] => {
    const make = (x: Q) => draw(x).map((l) => group({}, l));
    return (ctx === undefined ? make(q) : keptPart(name, q, ctx, make)).map(
      (e) => e.children,
    );
  };
  const soil = { b, grow: roots ? grown : GROWN, roots };
  const ground = keep("shrubGround", soil, (q) => {
    const g = groundOf(w, q.b, q.grow, q.roots);
    GROUND_PTS.set(g.els, g.pts);
    return g.els;
  });
  const wood = byCane("shrubWood", { b, grow: grown }, (q) =>
    woodOf(shrubView(q.b), q.b, skeletonAt(q.b, q.grow)),
  );
  // The leaves' shapes: the year colors and fades them (`leavesOf`).
  const shapes = byCane("shrubLeaves", { b, grow: grown }, (q) =>
    leafShapesOf(shrubView(q.b), q.b, skeletonAt(q.b, q.grow), q.grow),
  );
  // The blooms change shape no more once the fruit is full size, only
  // color as it ripens (`fruitRipe`).
  const blooms = byCane(
    "shrubBlooms",
    { b, grow: Math.min(grow, SET), open: st.open },
    (q) =>
      bloomsOf(shrubView(q.b), q.b, skeletonAt(q.b, q.grow), q.grow, q.open),
  );
  // A deciduous shrub flowers in leaf: out of leaf it shows no buds or
  // flowers, only the fruit it keeps.
  const inLeaf = smoothstep(
    clamp(leafYear(b.deciduous ? st.year : 0).amount * 2),
  );
  const ripe = fruitRipe(b, grow);
  const bloomOf = (i: number): Element[] => {
    const [flowers, stalks, bodies] = blooms[i] ?? [];
    return [
      ...(flowers === undefined || inLeaf <= 0
        ? []
        : [inLeaf < 1 ? group({ opacity: inLeaf }, [flowers]) : flowers]),
      ...(stalks === undefined ? [] : [stalks]),
      ...(bodies === undefined ? [] : [ripened(bodies, ripe)]),
    ];
  };
  // Far canes first; each turned about its foot by the wind in its own time.
  const order = sk.bases
    .map((_, i) => i)
    .sort((a, c) => nearOf(w, caneMid(sk, a)) - nearOf(w, caneMid(sk, c)));
  const canes: Element[] = [];
  const pts: Vec[] = [];
  for (const i of order) {
    const turn = caneTurn(w, sk, i, st.bend, st.wilt);
    const els = [
      ...(wood[i] ?? []),
      ...leavesIn(b, shapes[i] ?? [], st.year),
      ...bloomOf(i),
    ];
    const foot = pageOf(w, sk.bases[i]!);
    canes.push(
      turn === 0 ? group({}, els) : group({ pivot: foot, rotate: turn }, els),
    );
    pts.push(...caneReach(w, b, sk, i).map((p) => turned(p, foot, turn)));
  }
  const els: Element[] = [...ground, group({ key: "canes" }, canes)];
  pts.push(...(GROUND_PTS.get(ground) ?? groundOf(w, b, soil.grow, roots).pts));
  const top = Math.max(...pts.map((p) => p[1])) + b.leaf.length * w.k * 0.4;
  const anchors: Record<string, Vec> = {
    base: [0, 0],
    canes: pageOf(w, caneMid(sk, order.at(-1)!)),
    top: [0, top],
  };
  if (roots) {
    anchors["roots"] = [0, -b.root.depth * w.k * 0.4];
  }
  return { els, pts: [...pts, [0, top]], anchors };
}

/** The way water takes up a shrub: along a root, up a cane and out along one of its side shoots, on the right. */
export function shrubWay(b: PlantBuild, st: PlantState): Way {
  const w = shrubView(b);
  const sk = skeletonAt(b, st.grow);
  const tall = sk.height * w.k;
  const score = (s: Shoot): number => {
    const [x, y] = pageOf(w, s.line.at(-1)!);
    // One that runs on outward, as its cane does.
    const out = x - pageOf(w, s.line[0]!)[0];
    return x + 2 * Math.min(0, out) - 0.8 * Math.abs(y - tall * 0.65);
  };
  const side = sk.shoots
    .filter((s) => s.depth === 1)
    .reduce((a, z) => (score(z) > score(a) ? z : a));
  const cane = sk.shoots.find((s) => s.depth === 0 && s.cane === side.cane)!;
  const foot = pageOf(w, sk.bases[side.cane]!);
  const turn = caneTurn(w, sk, side.cane, st.bend, st.wilt);
  const page = (line: readonly V3[]): Vec[] =>
    line.map((p) => turned(pageOf(w, p), foot, turn));
  // As far up the cane as the shoot leaves it.
  const [from] = page(side.line);
  const along = page(cane.line);
  const off = along.map((p) => Math.hypot(p[0] - from![0], p[1] - from![1]));
  const up = along.slice(0, off.indexOf(Math.min(...off)));
  return {
    root: drawRoots(
      w,
      [0, 0],
      b.root,
      1,
      b.stem.width * Math.sqrt(b.crown.limbs),
      true,
    ).way!,
    stem: [[0, 0], ...up],
    leaf: page(side.line),
  };
}

/** The color of a shrub's fruit as it ripens, from 5.5 to 6. */
function fruitRipe(b: PlantBuild, grow: number): string {
  return mix(
    b.fruit.unripe,
    b.fruit.color,
    smoothstep(clamp((grow - 5.5) / 0.5)),
  );
}

/** A cane's fruit (`bloomsOf`), its bodies and their calyx crowns in the color it has ripened to. */
function ripened(bodies: Element, color: string): Element {
  if (bodies.kind !== "group" || bodies.children.length === 0) {
    return bodies;
  }
  const [fruit, ...crowns] = bodies.children;
  return group({}, [
    { ...fruit!, fill: color } as Element,
    ...crowns.map((c) => ({ ...c, fill: toned(color, -0.25) }) as Element),
  ]);
}

/**
 * The stage a shrub's blooms are drawn at: they change shape no more
 * after the fruit is full size, only color as it ripens (`fruitRipe`).
 */
const SET = 5.7;

/**
 * How far cane `i` turns about its foot, degrees counterclockwise: in a
 * gust, each in its own time; and wilting, out from the middle, the
 * shoots' weight no longer held up.
 */
function caneTurn(
  w: View,
  sk: ShrubSkeleton,
  i: number,
  bend: number,
  wilt: number,
): number {
  const own = bend * (0.75 + 0.25 * libm.sin(i * 1.7));
  const out = pageOf(w, caneMid(sk, i))[0] - pageOf(w, sk.bases[i]!)[0];
  const side = out > 0 ? 1 : out < 0 ? -1 : 0;
  return (-own * SWAY_MOST * 180) / Math.PI - side * wilt * WILT_MOST;
}

/** The most a wilting cane leans out, degrees. */
const WILT_MOST = 9;

/** Where cane `i`'s drawing reaches on the page: its shoots, and its leaves round them. */
function caneReach(
  w: View,
  b: PlantBuild,
  sk: ShrubSkeleton,
  i: number,
): Vec[] {
  const lf = b.leaf;
  const r =
    (lf.kind === "compound"
      ? lf.length + lf.leaflet * 0.8
      : lf.length + lf.petiole) *
    1.5 *
    1.25 *
    w.k;
  const out: Vec[] = [];
  for (const s of sk.shoots) {
    if (s.cane !== i) {
      continue;
    }
    for (const p of s.line) {
      const [x, y] = pageOf(w, p);
      out.push([x - r, y - r], [x + r, y + r]);
    }
  }
  return out;
}

/** `p` turned `deg` degrees counterclockwise about `o`. */
function turned(p: Vec, o: Vec, deg: number): Vec {
  if (deg === 0) {
    return p;
  }
  const a = (deg * Math.PI) / 180;
  const [c, s] = [libm.cos(a), libm.sin(a)];
  const [x, y] = [p[0] - o[0], p[1] - o[1]];
  return [o[0] + x * c - y * s, o[1] + x * s + y * c];
}

function caneMid(sk: ShrubSkeleton, i: number): V3 {
  const cane = sk.shoots.find((s) => s.cane === i && s.depth === 0)!;
  return pointAt(cane.line, 0.45);
}
