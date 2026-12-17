/**
 * A rosette (plant.ts, `form: "rosette"`), an aloe's or an agave's
 * kind: stemless, its fleshy leaves storing water in a spiral at the
 * ground, each thick, flat or shallowly hollowed above and convex
 * below, its margins toothed; its offsets (pups) round its base; a
 * flowering stalk (scape) from its middle carrying a raceme of tubular
 * flowers that open from the bottom up and ripen into capsules.
 *
 * `grow` takes it from its seed (0, shown in the lens) through its root
 * (1), its seed leaf (2) and its first leaves (3) to a young rosette and
 * the grown one with its offsets (4); the scape rises (4.5), the raceme
 * flowers from its foot up (5) and its capsules ripen (6). Short of
 * water (`wilt`), the water-storage tissue gives its water up: the
 * leaves thin and their margins curl up, their hollow deepening. Its stiff leaves do not
 * sway, and it keeps them the year round.
 *
 * Every leaf is a solid: its cross-section (flat or hollowed above,
 * convex below, from `leaf.channel` and `leaf.thickness`) swept along
 * its length, tapering to its tip, the faces turned to the eye drawn by
 * how the light falls on them.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  hashed,
  litness,
  nearOf,
  oval,
  pageOf,
  viewOf,
} from "./plant-geom.ts";
import { groundFor } from "./plant-ground.ts";
import { filled, shadeOf, stroked } from "./plant-organs.ts";
import { many } from "./plant-sections.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, dot3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/**
 * A stage's share of the grown rosette's height: a seed leaf and first
 * leaves a few centimeters tall by 3, a rosette grown by 4. Its years
 * of growth are drawn as a stage, as a cactus's decades are.
 */
export function rosetteHeightAt(g: number): number {
  const stops = [0, 0, 0.004, 0.02, 1, 1, 1];
  const i = clamp(Math.floor(g), 0, 5);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/** How far a rosette has grown from its first leaves to its full rosette, 0 to 1. */
const grownOf = (g: number): number => smoothstep(clamp(g - 3));

/**
 * The flowering's stages, each from `grow`: the scape rising from 4.2,
 * full by 4.7; the flowers opening from the raceme's foot up, from 4.5;
 * the capsules setting from 5.2, ripe at 6.
 */
const scapeOf = (g: number): number => smoothstep(clamp((g - 4.2) / 0.5));
const openingOf = (g: number): number => clamp((g - 4.5) / 0.7) * 1.15;
const settingOf = (g: number): number => clamp((g - 5.2) / 0.7) * 1.15;

/**
 * A leaf's rise above level at its foot: the outer, oldest leaves
 * lowest, the inner ones nearly upright, about the species' `rise`
 * (judged: "erect to slightly spreading"); and how far each arches out
 * toward its tip, the outer ones most.
 */
const SPREAD = 22 * DEG;
const ARCH: readonly [number, number] = [30 * DEG, 6 * DEG];

/** The youngest leaves at the middle, shorter as they grow: how many, and the youngest's share of a grown leaf. */
const YOUNG = 4;
const YOUNGEST = 0.45;

/** Leaves in an offset, and their width over a grown leaf's at the offset's size (judged: young leaves are narrower). */
const OFFSET_LEAVES = 7;
const OFFSET_WIDTH = 0.8;

/** A spot's length and width on a leaf, cm (judged: the floras say only "white spots"). */
const SPOT: readonly [number, number] = [0.5, 0.22];

/**
 * How much deeper a drought hollows a leaf's upper face, of its
 * thickness: its margins rise as its water store shrinks most in its
 * middle (judged; the sources measure only the thinning).
 */
export const DROUGHT_HOLLOW = 0.3;

/** The sections a leaf is swept through, foot to tip. */
const RINGS = 9;

/** A leaf of a rosette, in the world. */
export interface LeafSlot {
  readonly base: V3;
  readonly az: number;
  readonly rise: number;
  readonly arch: number;
  readonly L: number;
  readonly W: number;
  /** Its thickness at its middle, cm. */
  readonly T: number;
  /** The hollow of its upper face, of its thickness. */
  readonly channel: number;
  /** How young it is, 0 to 1: its spots show by it. */
  readonly youth: number;
  readonly seed: number;
}

/** A leaf's half width `s` of the way from its foot to its tip: broad at its sheathing foot, tapering to its point. */
export function leafHalfWidth(s: number, W: number): number {
  return (W / 2) * libm.pow(Math.max(0, 1 - s), 0.85);
}

/** A leaf's thickness `s` of the way along, `T` at its middle: thickest at its foot. */
export function leafThickness(s: number, T: number): number {
  return T * libm.pow(Math.max(0, 1 - s) / 0.5, 0.7);
}

/**
 * A leaf's cross-section in its own plane, `x` across and `y` toward
 * its upper face, clockwise: its upper face from margin to margin
 * through its hollow, then its convex lower face back.
 */
export function sectionOutline(hw: number, th: number, channel: number): Vec[] {
  const ch = channel * th;
  const pts: Vec[] = [];
  for (const u of [-1, -0.5, 0, 0.5, 1]) {
    pts.push([u * hw, -ch * (1 - u * u)]);
  }
  for (const u of [0.72, 0.38, 0, -0.38, -0.72]) {
    const f = libm.pow(Math.max(0, 1 - Math.abs(u) * Math.abs(u)), 0.55);
    pts.push([u * hw, -(ch + th) * f]);
  }
  return pts;
}

/** Where a leaf's midline is `s` of the way along, and its frame there. */
function leafFrame(
  f: LeafSlot,
  s: number,
): { at: V3; along: V3; across: V3; up: V3 } {
  const h: V3 = [libm.cos(f.az), libm.sin(f.az), 0];
  const across: V3 = [-libm.sin(f.az), libm.cos(f.az), 0];
  // The midline integrated along its arch.
  const n = 8;
  let at = f.base;
  for (let j = 0; j < n; j++) {
    const a = f.rise - f.arch * ((j + 0.5) / n) * s;
    at = add3(
      at,
      add3(scale3(h, libm.cos(a) * f.L * (s / n)), [
        0,
        0,
        libm.sin(a) * f.L * (s / n),
      ]),
    );
  }
  const a = f.rise - f.arch * s;
  const along = add3(scale3(h, libm.cos(a)), [0, 0, libm.sin(a)]);
  const up = add3(scale3(h, -libm.sin(a)), [0, 0, libm.cos(a)]);
  return { at, along, across, up };
}

/** A point of a leaf's cross-section at `s` in the world. */
function onLeaf(fr: ReturnType<typeof leafFrame>, p: Vec): V3 {
  return add3(fr.at, add3(scale3(fr.across, p[0]), scale3(fr.up, p[1])));
}

/** A leaf's two margins in the world, and the outward way across each. */
export function marginsOf(
  f: LeafSlot,
  s: number,
): { left: V3; right: V3; out: V3; frame: ReturnType<typeof leafFrame> } {
  const fr = leafFrame(f, s);
  const sec = sectionOutline(
    leafHalfWidth(s, f.W),
    leafThickness(s, f.T),
    f.channel,
  );
  return {
    left: onLeaf(fr, sec[0]!),
    right: onLeaf(fr, sec[4]!),
    out: fr.across,
    frame: fr,
  };
}

/** The colors a leaf's faces are drawn in: under its waxy bloom. */
function faceColors(b: PlantBuild): { upper: string; lower: string } {
  const lf = b.leaf;
  return {
    upper: mix(lf.color, lf.bloomColor, lf.bloom),
    lower: mix(lf.under, lf.bloomColor, lf.bloom),
  };
}

/**
 * A leaf drawn: the faces of its swept section turned to the eye, each
 * by its light, over its teeth, its margins lined, its spots on the
 * faces that show. Keyed `key`.
 */
export function drawRosetteLeaf(
  w: View,
  b: PlantBuild,
  f: LeafSlot,
  key: string,
): { els: Element[]; pts: Vec[] } {
  const lf = b.leaf;
  const colors = faceColors(b);
  const eye = w.look.v;
  // The rings of its section along it, its tip a point.
  const rings: V3[][] = [];
  const normals: V3[][] = [];
  const frames: ReturnType<typeof leafFrame>[] = [];
  for (let j = 0; j <= RINGS; j++) {
    const s = j / RINGS;
    const fr = leafFrame(f, s);
    frames.push(fr);
    const sec = sectionOutline(
      leafHalfWidth(s, f.W),
      leafThickness(s, f.T),
      f.channel,
    );
    rings.push(sec.map((p) => onLeaf(fr, p)));
    // Each edge's outward normal, of the clockwise section.
    normals.push(
      sec.map((p, k) => {
        const q = sec[(k + 1) % sec.length]!;
        const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
        return norm3(add3(scale3(fr.across, -dy), scale3(fr.up, dx)));
      }),
    );
  }
  const m = rings[0]!.length;
  // Its faces by tone; only those turned to the eye, as it is convex
  // but for a shallow hollow.
  const byTone = new Map<string, Vec[][]>();
  const pts: Vec[] = [];
  const front: boolean[][] = [];
  for (let j = 0; j < RINGS; j++) {
    const row: boolean[] = [];
    for (let k = 0; k < m; k++) {
      const n = normals[j]![k]!;
      const facing = dot3(n, eye) > 0;
      row.push(facing);
      if (!facing) {
        continue;
      }
      const k1 = (k + 1) % m;
      const quad = [
        rings[j]![k]!,
        rings[j]![k1]!,
        rings[j + 1]![k1]!,
        rings[j + 1]![k]!,
      ].map((p) => pageOf(w, p));
      const fill = shadeOf(k < 4 ? colors.upper : colors.lower, litness(n));
      byTone.set(fill, [...(byTone.get(fill) ?? []), quad]);
      pts.push(...quad);
    }
    front.push(row);
  }
  const els: Element[] = [];
  // Its teeth along both margins, pointing out and a little toward the
  // tip, under its faces so only what stands out of them shows.
  if (lf.tooth > 0 && lf.toothSpacing > 0) {
    const teeth: Vec[][] = [];
    const n = Math.floor(f.L / lf.toothSpacing);
    for (let i = 1; i < n; i++) {
      const s = (i * lf.toothSpacing) / f.L;
      if (s > 0.95) {
        break;
      }
      const mg = marginsOf(f, s);
      const t = lf.tooth * (f.L / Math.max(lf.length, 0.01));
      for (const [edge, side] of [
        [mg.left, -1],
        [mg.right, 1],
      ] as const) {
        const tip = add3(
          edge,
          add3(scale3(mg.out, side * t), scale3(mg.frame.along, t * 0.5)),
        );
        const a = add3(edge, scale3(mg.frame.along, -t * 0.45));
        const c = add3(edge, scale3(mg.frame.along, t * 0.45));
        teeth.push([pageOf(w, a), pageOf(w, tip), pageOf(w, c)]);
      }
    }
    if (teeth.length > 0) {
      els.push(many(teeth, lf.toothColor));
    }
  }
  for (const [tone, quads] of byTone) {
    els.push(many(quads, tone));
  }
  // Its margins, a line a shade darker, where they edge a face.
  const edge = toned(colors.upper, -0.16);
  const width = Math.max(0.003, f.T * w.k * 0.05);
  for (const k of [0, 4]) {
    els.push(
      stroked(
        rings.map((r) => pageOf(w, r[k]!)),
        edge,
        width,
      ),
    );
  }
  // Its spots, on the faces turned to the eye, as many as it is young.
  const spots = Math.round(lf.spots * f.youth);
  if (spots > 0) {
    const marks: Vec[][] = [];
    for (let i = 0; i < spots; i++) {
      const s = 0.12 + 0.72 * hashed(i, f.seed);
      // The section's edge it lies on: one of the upper face's four, or
      // of the lower face's middle four.
      const k = (i % 2 === 0 ? 0 : 5) + Math.floor(hashed(i, f.seed + 7) * 4);
      const j = Math.min(RINGS - 1, Math.floor(s * RINGS));
      if (front[j]?.[k] !== true) {
        continue;
      }
      const fr = leafFrame(f, s);
      const sec = sectionOutline(
        leafHalfWidth(s, f.W),
        leafThickness(s, f.T),
        f.channel,
      );
      const a = sec[k]!;
      const c = sec[k + 1]!;
      const t = 0.15 + 0.7 * hashed(i, f.seed + 11);
      const p = onLeaf(fr, [lerp(a[0], c[0], t), lerp(a[1], c[1], t)]);
      const c0 = pageOf(w, p);
      const c1 = pageOf(w, add3(p, scale3(fr.along, SPOT[0] / 2)));
      const ang = libm.atan2(c1[1] - c0[1], c1[0] - c0[0]);
      const len = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]);
      const across = (SPOT[1] / 2) * w.k;
      marks.push(oval(c0, Math.max(len, across), across, 8, ang));
    }
    if (marks.length > 0) {
      els.push(many(marks, lf.spotColor, "spots"));
    }
  }
  return { els: [group({ key }, els)], pts };
}

/** A rosette's leaves at a stage: `n` of them, their foot at `at`, scaled by `size`. */
function rosetteLeaves(
  b: PlantBuild,
  at: V3,
  n: number,
  size: number,
  width: number,
  wilt: number,
  youth: (t: number) => number,
  seed: number,
): LeafSlot[] {
  const lf = b.leaf;
  const out: LeafSlot[] = [];
  const count = Math.ceil(n - 1e-9);
  const T = lerp(lf.thickness, lf.dry > 0 ? lf.dry : lf.thickness, wilt);
  const channel = lf.channel + DROUGHT_HOLLOW * wilt;
  for (let i = 0; i < count; i++) {
    const emerged = clamp(n - i);
    const t = count === 1 ? 1 : i / (count - 1);
    const young = clamp((i - (count - 1 - YOUNG)) / YOUNG);
    const grown = lerp(1, YOUNGEST, young) * lerp(0.3, 1, emerged);
    const ring = lf.width * width * 0.22 * Math.sqrt(1 - t);
    const az = i * 137.508 * DEG + seed;
    out.push({
      base: add3(at, [libm.cos(az) * ring, libm.sin(az) * ring, 0]),
      az,
      rise: clamp(lf.rise * DEG - SPREAD + 2 * SPREAD * t, 0, 88 * DEG),
      arch: lerp(ARCH[0], ARCH[1], t),
      L: lf.length * size * grown,
      W: lf.width * width * grown,
      T: T * size * grown,
      channel,
      youth: youth(t),
      seed: seed * 100 + i,
    });
  }
  return out;
}

/** The rosette's own leaves at stage `g`, wilted `wilt`. */
export function motherLeaves(
  b: PlantBuild,
  g: number,
  wilt: number,
): LeafSlot[] {
  if (g < 3) {
    // A seedling under the lens: its first two leaves, as tall as it is.
    const tall = rosetteHeightAt(g) * b.size;
    const k = tall / Math.max(b.leaf.length * 0.8, 0.01);
    return rosetteLeaves(b, [0, 0, 0], 2, k, 0.6, wilt, () => 1, 0.3);
  }
  const grown = grownOf(g);
  const n = lerp(3, Math.max(3, b.leaf.count), grown);
  // Young leaves are narrower and spotted; the spots fade as a leaf
  // ages, so a grown rosette's outer leaves have none.
  const youth = (t: number): number => lerp(1, 0.6 * t * t, grown);
  return rosetteLeaves(
    b,
    [0, 0, 0],
    n,
    lerp(0.3, 1, grown),
    lerp(0.7, 1, grown),
    wilt,
    youth,
    0,
  );
}

/** Where offsets stand round the rosette, about it: to its sides and behind it, so it hides none. */
const OFFSET_AZ = [165, 15, 100, 135, 45, 180, 0, 75].map((a) => a * DEG);

/** The offsets round the base at stage `g`: each a small rosette. */
export function offsetsOf(
  b: PlantBuild,
  g: number,
  wilt: number,
): { at: V3; leaves: LeafSlot[] }[] {
  const grown = smoothstep(clamp((g - 3.6) / 0.6));
  if (grown <= 0 || b.stem.offsets <= 0) {
    return [];
  }
  const reach = reachOf(b);
  const k = (b.stem.offset / Math.max(b.leaf.length, 0.01)) * grown;
  return OFFSET_AZ.slice(0, b.stem.offsets).map((az, j) => {
    const d = reach * (0.72 + 0.12 * hashed(j, 3));
    const at: V3 = [libm.cos(az) * d, libm.sin(az) * d, 0];
    return {
      at,
      leaves: rosetteLeaves(
        b,
        at,
        Math.min(OFFSET_LEAVES, Math.max(3, b.leaf.count)),
        k,
        k * OFFSET_WIDTH,
        wilt,
        () => 1,
        j * 1.7 + 0.9,
      ),
    };
  });
}

/** How far the grown rosette's leaves reach out from its middle, cm. */
function reachOf(b: PlantBuild): number {
  let r = 0;
  for (const f of motherLeaves(b, 4, 0)) {
    const tip = leafFrame(f, 1).at;
    r = Math.max(r, Math.hypot(tip[0], tip[1]));
  }
  return r;
}

/** A flower of the raceme: where it hangs from the axis and how far it has gone. */
interface Bloom {
  readonly u: number;
  readonly axis: V3;
  readonly h: V3;
  readonly open: number;
  readonly fruit: number;
}

/** The scape's line from the rosette's middle, `rise` of its height grown. */
function scapeLine(b: PlantBuild, rise: number): V3[] {
  const H = b.flower.scape * rise;
  const n = 12;
  return Array.from({ length: n + 1 }, (_, i): V3 => {
    const t = i / n;
    // A slight lean, judged, as a stalk this tall stands.
    return [H * 0.05 * t * t, 0, H * t];
  });
}

/** The raceme's flowers, spaced up its top `raceme` centimeters a flower's width apart, densely (judged; the floras give no count). */
function bloomsOf(b: PlantBuild, g: number, open: number): Bloom[] {
  const fl = b.flower;
  const rise = scapeOf(g);
  if (rise <= 0 || fl.raceme <= 0) {
    return [];
  }
  const line = scapeLine(b, rise);
  const H = line.at(-1)![2];
  const R = Math.min(fl.raceme, b.flower.scape) * rise;
  const step = Math.max(fl.width * 0.8, 0.05);
  const n = Math.max(2, Math.floor(fl.raceme / step));
  const opening = openingOf(g);
  const setting = settingOf(g);
  const out: Bloom[] = [];
  for (let j = 0; j < n; j++) {
    const u = j / (n - 1);
    const z = H - R + R * u;
    const t = z / Math.max(H, 1e-6);
    const az = j * 137.508 * DEG;
    out.push({
      u,
      axis: [H * 0.05 * t * t, 0, z],
      h: [libm.cos(az), libm.sin(az), 0],
      open: smoothstep(clamp((opening - u) / 0.15)) * open,
      fruit: smoothstep(clamp((setting - u) / 0.15)),
    });
  }
  return out;
}

/** A tube flower's angle from straight up: a bud stands out, an open flower hangs. */
const BUD_ANGLE = 40 * DEG;
const HANG_ANGLE = 150 * DEG;
/** A capsule's angle from straight up: it stands up as it ripens (judged). */
const CAPSULE_ANGLE = 35 * DEG;

/** A slender body along `dir` from `foot` on the page: a tube, a bud or a capsule, `widths` along it. */
function body(
  w: View,
  foot: V3,
  dir: V3,
  length: number,
  widths: readonly number[],
): Vec[] {
  const n = widths.length - 1;
  const line = widths.map((_, i) =>
    pageOf(w, add3(foot, scale3(dir, (length * i) / n))),
  );
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / d;
    const ny = (c[0] - a[0]) / d;
    const hw = (widths[i]! / 2) * w.k;
    left.push([line[i]![0] + nx * hw, line[i]![1] + ny * hw]);
    right.push([line[i]![0] - nx * hw, line[i]![1] - ny * hw]);
  }
  return [...left, ...right.reverse()];
}

/** The way a flower points, `angle` from straight up, out along `h`. */
const pointing = (h: V3, angle: number): V3 =>
  add3(scale3(h, libm.sin(angle)), [0, 0, libm.cos(angle)]);

/** The whole rosette at its state. */
export function drawRosette(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
): Whole {
  const w = viewOf(b);
  const g = st.grow;
  const fl = b.flower;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = { base: [0, 0] };
  const reach = reachOf(b);
  const offsets = offsetsOf(b, g, st.wilt);
  // The ground, its roots grown as the rosette has.
  const extent = Math.max(
    reach * 1.15,
    ...offsets.map((o) => Math.hypot(o.at[0], o.at[1]) + reach * 0.4),
    b.root.spread * 0.5,
  );
  const ground = groundFor(
    w,
    b,
    extent * w.k,
    roots,
    smoothstep(clamp((g - 0.8) / 3.4)),
    b.leaf.width * 0.5,
  );
  els.push(...ground.els);
  pts.push(...ground.pts);
  // The offsets, behind and beside it.
  if (offsets.length > 0) {
    const pups: Element[] = [];
    offsets.forEach((o, j) => {
      const leaves = [...o.leaves].sort(
        (a, c) =>
          nearOf(w, leafFrame(a, 0.5).at) - nearOf(w, leafFrame(c, 0.5).at),
      );
      const own: Element[] = [];
      leaves.forEach((f, i) => {
        const d = drawRosetteLeaf(w, b, f, `leaf${i}`);
        own.push(...d.els);
        pts.push(...d.pts);
      });
      pups.push(group({ key: `offset${j}` }, own));
    });
    els.push(group({ key: "offsets" }, pups));
    const first = offsets[0]!;
    anchors["offsets"] = pageOf(w, [
      first.at[0],
      first.at[1],
      b.stem.offset * 0.35,
    ]);
  }
  // Its own leaves, far to near, those in front of the scape after it.
  const leaves = motherLeaves(b, g, st.wilt);
  const order = leaves
    .map((f, i) => ({ f, i, near: nearOf(w, leafFrame(f, 0.5).at) }))
    .sort((a, c) => a.near - c.near);
  const far: Element[] = [];
  const nearer: Element[] = [];
  for (const { f, i, near } of order) {
    const d = drawRosetteLeaf(w, b, f, `leaf${i}`);
    (near > 0 ? nearer : far).push(...d.els);
    pts.push(...d.pts);
  }
  if (far.length > 0) {
    els.push(group({ key: "leaves" }, far));
  }
  // The scape and its raceme.
  const rise = scapeOf(g);
  if (rise > 0) {
    const line = scapeLine(b, rise);
    const H = line.at(-1)![2];
    const R = Math.min(fl.raceme, fl.scape) * rise;
    const stalk = mix(b.stem.color, b.leaf.bloomColor, b.leaf.bloom);
    const lower = line.filter((p) => p[2] <= H - R + 1e-6);
    const upper = line.filter((p) => p[2] >= H - R - 1e-6);
    const wd = Math.max(0.004, b.stem.width * w.k * 0.7);
    if (lower.length > 1) {
      els.push(
        stroked(
          lower.map((p) => pageOf(w, p)),
          toned(stalk, -0.04),
          wd,
          { key: "scape" },
        ),
      );
    }
    if (upper.length > 1) {
      els.push(
        stroked(
          upper.map((p) => pageOf(w, p)),
          toned(stalk, -0.04),
          wd * 0.6,
          { key: "raceme" },
        ),
      );
    }
    pts.push(...line.map((p) => pageOf(w, p)));
    anchors["scape"] = pageOf(w, line[Math.round(line.length * 0.3)]!);
    const blooms = bloomsOf(b, g, st.open);
    const buds: Vec[][] = [];
    const flowers: Element[] = [];
    const capsules: Vec[][] = [];
    const bracts: Vec[][] = [];
    const sorted = [...blooms].sort(
      (a, c) => nearOf(w, add3(a.axis, a.h)) - nearOf(w, add3(c.axis, c.h)),
    );
    const budTone = mix(fl.color, b.leaf.color, 0.45);
    const stamens: Vec[][] = [];
    for (const bl of sorted) {
      const foot = add3(
        bl.axis,
        scale3(norm3(add3(bl.h, [0, 0, 0.3])), fl.pedicel),
      );
      // Its bract at its pedicel's foot, as long as the pedicel (judged).
      const bt = pageOf(w, bl.axis);
      const bd = pageOf(
        w,
        add3(
          bl.axis,
          add3(scale3(bl.h, fl.pedicel * 0.5), [0, 0, -fl.pedicel]),
        ),
      );
      bracts.push([[bt[0] - 0.002, bt[1]], bd, [bt[0] + 0.002, bt[1]]]);
      if (bl.fruit > 0) {
        const L = b.fruit.length * lerp(0.4, 1, bl.fruit);
        const Wd = b.fruit.width * lerp(0.4, 1, bl.fruit);
        capsules.push(
          body(w, foot, pointing(bl.h, CAPSULE_ANGLE), L, [
            Wd * 0.4,
            Wd * 0.9,
            Wd,
            Wd * 0.85,
            Wd * 0.3,
          ]),
        );
      }
      if (bl.fruit >= 1) {
        continue;
      }
      const open = bl.open;
      const dir = pointing(bl.h, lerp(BUD_ANGLE, HANG_ANGLE, open));
      const len = fl.length * lerp(0.62, 1, open) * lerp(0.5, 1, rise);
      const Wd = fl.width;
      const shape = body(w, foot, dir, len, [
        Wd * 0.5,
        Wd * 0.75,
        Wd * 0.9,
        Wd,
        Wd * 0.95,
        Wd * lerp(0.7, 1.05, open),
      ]);
      if (open < 0.5) {
        buds.push(shape);
      } else {
        flowers.push(
          ...(bl.fruit > 0
            ? [group({ opacity: 1 - bl.fruit }, [filled(shape, fl.color)])]
            : [filled(shape, fl.color)]),
        );
        if (bl.fruit === 0) {
          // Its stamens and style out of its mouth.
          const mouth = add3(foot, scale3(dir, len));
          const out = (fl.filament - fl.length) * open;
          if (out > 0) {
            for (const s of [-1, 0, 1]) {
              const tip = add3(
                mouth,
                add3(scale3(dir, out), scale3(bl.h, s * Wd * 0.25)),
              );
              stamens.push([pageOf(w, mouth), pageOf(w, tip)]);
            }
          }
        }
      }
      pts.push(...shape);
    }
    if (bracts.length > 0) {
      els.push(many(bracts, fl.bractColor, "floralBracts"));
    }
    if (capsules.length > 0) {
      const ripe = clamp((g - 5.6) / 0.4);
      els.push(
        many(capsules, mix(b.fruit.unripe, b.fruit.color, ripe), "capsules"),
      );
      anchors["fruit"] = capsules[Math.floor(capsules.length / 2)]![2]!;
      pts.push(...capsules.flat());
    }
    if (flowers.length > 0) {
      els.push(group({ key: "flowers" }, flowers));
      if (stamens.length > 0) {
        els.push(
          stroked(stamens.flat(), fl.antherColor, Math.max(0.002, 0.06 * w.k), {
            key: "stamens",
            opacity: 0.9,
          }),
        );
      }
      const mid = blooms.find((x) => x.open >= 0.5 && x.fruit === 0);
      if (mid !== undefined) {
        anchors["flower"] = pageOf(
          w,
          add3(mid.axis, scale3(mid.h, fl.length * 0.4)),
        );
      }
    }
    if (buds.length > 0) {
      els.push(many(buds, budTone, "buds"));
    }
    anchors["top"] = pageOf(w, line.at(-1)!);
  }
  if (nearer.length > 0) {
    els.push(group({ key: far.length > 0 ? "leavesNear" : "leaves" }, nearer));
  }
  // A leaf to point at: the grown one nearest the eye.
  const shown = order.filter((x) => x.f.L > 0).at(-1);
  if (shown !== undefined) {
    const fr = leafFrame(shown.f, 0.55);
    anchors["leaf"] = pageOf(w, fr.at);
    anchors["top"] ??= pageOf(w, [0, 0, rosetteHeightAt(g) * b.size]);
  } else {
    anchors["top"] ??= [0, 0];
  }
  if (roots) {
    anchors["roots"] = pageOf(w, [
      b.root.spread * 0.15,
      0,
      -b.root.depth * 0.4,
    ]);
  }
  return { els, pts, anchors };
}
