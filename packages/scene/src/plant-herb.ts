/**
 * A herb, laid out (plant.ts): a soft stem standing from its base, its
 * leaves at nodes up it in their arrangement, its flowers at its top or
 * in its axils, its roots below, at a stage of its life from seed.
 *
 * The layout is cheap and drawn nothing: where each organ is, in the
 * world and on the page, how grown and how near the viewer. The organs
 * are drawn from it, and a sway moves each one rigidly with the point
 * of the stem it hangs from, so the drawn organs can be kept while the
 * stem alone is drawn again.
 */

import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { View } from "./plant-geom.ts";
import { DEG, TAU, hashed, pageOf } from "./plant-geom.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, norm3, scale3, sub3 } from "./tube.ts";
import * as libm from "./libm.ts";

/** A stage's share of the grown stem's height. */
export function heightAt(g: number): number {
  const stops: readonly [number, number][] = [
    [0, 0],
    [1, 0],
    [2, 0.04],
    [3, 0.2],
    [4, 0.82],
    [5, 1],
    [6, 1],
  ];
  const i = clamp(Math.floor(g), 0, 5);
  const f = smoothstep(clamp(g - i));
  return lerp(stops[i]![1], stops[i + 1]![1], f);
}

/** A leaf on the stem: where it hangs, how it is turned, and how grown. */
export interface LeafSlot {
  readonly index: number;
  /** Its node's share of the way up the stem as it stands. */
  readonly s: number;
  /** Its node's share of the way up the stem grown. */
  readonly along: number;
  readonly node: V3;
  /** The azimuth round the stem it points to, and its rise above level, radians. */
  readonly azimuth: number;
  readonly rise: number;
  /** Its size over the grown leaf's, and how far it has opened. */
  readonly size: number;
  readonly grown: number;
}

/** A flower or fruit at the stem's top or in an axil. */
export interface FlowerSlot {
  readonly index: number;
  readonly s: number;
  readonly at: V3;
  /** The flower's axis, pointing out of its face. */
  readonly axis: V3;
  /** Its size over the grown flower's; open; a fruit's share of the way from flower to fruit. */
  readonly size: number;
  readonly open: number;
  readonly fruit: number;
  /** How green a bud is still. */
  readonly green: number;
}

export interface HerbLayout {
  /** The stem's centerline in the world, base first, and its radius along it. */
  readonly stem: readonly V3[];
  readonly radius: readonly number[];
  readonly leaves: readonly LeafSlot[];
  readonly flowers: readonly FlowerSlot[];
  /** The grown stem's height, and as it stands. */
  readonly height: number;
  readonly standing: number;
  /** Cotyledons, while they show: their size, and above or below ground. */
  readonly cotyledons: number;
  /** How far the roots have grown. */
  readonly roots: number;
  /** The seed, while it shows: its swelling, and the radicle's length over the seed's. */
  readonly seed: number;
  readonly radicle: number;
}

/** The divergence between successive leaves, radians. */
function divergence(arr: string): number {
  return arr === "spiral"
    ? 137.5 * DEG
    : arr === "opposite"
      ? 90 * DEG
      : Math.PI;
}

/** The stem's height to the flower's base, for a grown herb. */
export function stemHeight(b: PlantBuild): number {
  if (b.flower.where === "terminal") {
    if (b.flower.type === "head") {
      return b.size - b.flower.disc * 0.15;
    }
    return b.size - b.flower.length * 0.9;
  }
  return b.size;
}

/** Where a node lies up the grown stem, as a share of it. */
function nodeAt(b: PlantBuild, i: number): number {
  const n = b.stem.nodes;
  if (b.leaf.arrangement === "basal") {
    return 0.02 + (i / Math.max(1, n)) * 0.16;
  }
  // Internodes longest in the middle of the stem.
  const u = (i + 0.6) / (n + 0.4);
  const top = b.flower.where === "terminal" ? 0.86 : 0.96;
  return 0.03 + (top - 0.03) * (u + 0.08 * libm.sin(u * Math.PI));
}

/** A leaf's size by where it is: the grown leaf's measures are the largest. */
function sizeAt(b: PlantBuild, f: number, i: number): number {
  if (b.leaf.arrangement === "basal") {
    // Each smaller inward, the innermost of a large rosette under half
    // the outermost.
    return 1 - 0.18 * i * Math.min(1, 3 / Math.max(1, b.stem.nodes - 1));
  }
  // An upright herb's lower leaves, the first grown, are its largest,
  // the leaves above smaller toward its top; a climber's are as large
  // all the way up as it climbs into the light.
  if (!b.stem.climbs) {
    return f < 0.22
      ? lerp(0.8, 1, f / 0.22)
      : lerp(1, 0.3, libm.pow((f - 0.22) / 0.78, 1.1));
  }
  const bell = libm.pow(
    libm.sin(Math.PI * clamp(0.18 + 0.82 * Math.sqrt(f))),
    0.8,
  );
  return clamp(0.35 + 0.65 * bell, 0.3, 1);
}

/** How far a light from one side bends a herb's growing top toward it, at the most, radians. */
export const PHOTO_BOW = 25 * DEG;

/**
 * How far a young sunflower's apex leans toward the sun at dawn and
 * dusk, from upright, radians: Atamian et al. 2016 measure its angle to
 * the horizon swinging between about 80° and 106° in young plants
 * (read from their Fig. 3A; the text states no range), some 13° either
 * side of upright.
 */
export const TRACK_BOW = 13 * DEG;

/**
 * How a young head that follows the sun leans at the time of day, and
 * how much it follows at its stage. Its apex leans east at dawn, stands
 * upright at midday and leans west at dusk, the stem's east side
 * growing faster by day; by night the west side grows faster and turns
 * it back, through the whole dark, to face east just before dawn
 * (Atamian et al. 2016). It follows less as its stem stops lengthening
 * and not at all once its flower opens, when it faces east for good.
 * `day` is 0 at midday, 0.5 at midnight; `east` is the lean toward the
 * east over the most, -1 west to 1 east.
 */
export function trackOf(
  b: PlantBuild,
  g: number,
  day: number,
): { readonly east: number; readonly share: number } {
  const share = b.flower.tracks ? 1 - smoothstep(clamp((g - 4.4) / 0.6)) : 0;
  if (share === 0) {
    return { east: 0, share: 0 };
  }
  // From dawn (a quarter before midday) on through the day and night.
  const t = (((day - 0.75) % 1) + 1) % 1;
  // How far on its way west: the day's half out, the night's half back.
  const west = t <= 0.5 ? t / 0.5 : 1 - (t - 0.5) / 0.5;
  return { east: libm.cos(Math.PI * west), share };
}

/**
 * The herb's layout at its state: `grow` (0 a seed to 6 in fruit), its
 * flowers' opening, its wilt. The stem stands upright; a sway is put on
 * after (`swayed`).
 */
export function layoutHerb(b: PlantBuild, st: PlantState): HerbLayout {
  const g = clamp(st.grow, 0, 6);
  const H = stemHeight(b);
  const q = heightAt(g);
  const standing = Math.max(H * q, 0);
  const wilt = st.wilt;
  // The stem: upright, a little lean, and its top bowed by a wilt or a
  // heavy head's nod.
  // A young head that tracks the sun bows its tip toward it.
  const track = trackOf(b, g, st.day);
  const nod =
    (b.flower.type === "head"
      ? 70 * smoothstep(clamp((g - 4.3) / 0.7)) + 30 * smoothstep(clamp(g - 5))
      : 0) +
    // A climber held to its support only bows its tip.
    wilt * (b.stem.climbs ? 12 : 75);
  // The tracking lean, toward the east or (negative) the west.
  const tracking =
    TRACK_BOW * track.east * track.share * smoothstep(clamp((g - 2.5) / 1));
  const n = 24;
  const stem: V3[] = [[0, 0, 0]];
  const radius: number[] = [];
  let p: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const bow = nod * DEG * libm.pow(smoothstep(clamp((t - 0.55) / 0.45)), 1.5);
    // A head bows toward the morning sun, which the view puts in front
    // and to the right; anything else leans to the right.
    const lean =
      2.5 * DEG +
      bow +
      (tracking === 0 ? 0 : tracking * smoothstep(clamp((t - 0.4) / 0.6)));
    const [hx, hy] = b.flower.type !== "head" ? [1, -0.08] : [0.55, -0.84];
    // A light from one side bends the growing top toward it.
    const toward =
      st.light === null
        ? 0
        : PHOTO_BOW * st.light * smoothstep(clamp((t - 0.35) / 0.65));
    const d: V3 =
      toward === 0
        ? [hx * libm.sin(lean), hy * libm.sin(lean), libm.cos(lean)]
        : norm3([
            hx * libm.sin(lean) + libm.sin(toward),
            hy * libm.sin(lean),
            libm.cos(lean) * libm.cos(toward),
          ]);
    p = add3(p, scale3(d, standing / n));
    stem.push(p);
  }
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    radius.push((b.stem.width / 2) * (0.35 + 0.65 * q) * lerp(1, 0.45, t));
  }
  const at = (s: number): V3 => {
    const t = clamp(s) * n;
    const i = Math.min(n - 1, Math.floor(t));
    const f = t - i;
    return add3(scale3(stem[i]!, 1 - f), scale3(stem[i + 1]!, f));
  };
  // Leaves: born in order from the base as the stem grows; each opens
  // over a quarter of the plant's growth after it is born.
  const leaves: LeafSlot[] = [];
  const nodes = b.stem.nodes;
  const div = divergence(b.leaf.arrangement);
  const growth = clamp((g - 2) / 2.4);
  for (let i = 0; i < nodes; i++) {
    const born =
      b.leaf.arrangement === "basal"
        ? 0.02 + i * 0.08
        : (i + 0.5) / (nodes + 1);
    if (growth <= born) {
      continue;
    }
    const grown = smoothstep(clamp((growth - born) / 0.28));
    const f = nodeAt(b, i);
    // A node keeps its share of the grown stem's height, measured on the
    // stem as it stands, so the youngest sits just under the tip.
    const s =
      b.leaf.arrangement === "basal"
        ? clamp((f * H) / Math.max(standing, 1e-6))
        : clamp(f / Math.max(growth, f + 0.02));
    const pairs = b.leaf.arrangement === "opposite" ? 2 : 1;
    for (let j = 0; j < pairs; j++) {
      const az =
        0.35 + Math.floor(i) * div + j * Math.PI + (hashed(i, 3) - 0.5) * 0.25;
      // A leaf from the base, or from a bush's short stem, rises at its
      // own angle; one up a stem stands more steeply the higher it is.
      const up =
        b.leaf.arrangement === "basal" || b.stem.bush
          ? b.leaf.rise
          : lerp(8, 42, f);
      leaves.push({
        index: leaves.length,
        s,
        along: f,
        node: at(s),
        azimuth: az,
        rise: (up - wilt * 55) * DEG,
        size: sizeAt(b, f, i) * lerp(0.25, 1, grown),
        grown,
      });
    }
  }
  // Flowers: at the top, or in the upper axils. A bud shows from stage
  // 3.8, opens through 4.6 to 5, and from 5 turns to fruit.
  const flowers: FlowerSlot[] = [];
  const bud = smoothstep(clamp((g - 3.8) / 1));
  if (bud > 0) {
    const opening = smoothstep(clamp((g - 4.5) / 0.5)) * st.open;
    const fruit = smoothstep(clamp(g - 5));
    if (b.flower.where === "terminal" && b.flower.count > 1) {
      // An umbel-like cyme: its flowers on stalks from the stem's top,
      // opening one after another.
      const top = stem[n]!;
      const m = b.flower.count;
      const stalk = Math.max(b.flower.pedicel, b.flower.length * 1.6);
      for (let i = 0; i < m; i++) {
        const own = clamp(bud * 1.6 - (i / m) * 0.6);
        if (own <= 0) {
          continue;
        }
        const az = i * 137.5 * DEG + 0.4;
        const tilt = (25 + 30 * ((i * 0.618) % 1)) * DEG;
        const axis: V3 = [
          libm.cos(az) * libm.sin(tilt),
          libm.sin(az) * libm.sin(tilt),
          libm.cos(tilt),
        ];
        flowers.push({
          index: i,
          s: 1,
          at: add3(top, scale3(axis, stalk * lerp(0.5, 1, own))),
          axis,
          size: lerp(0.4, 1, own),
          open: opening * clamp(own * 1.5 - 0.3),
          fruit: clamp(fruit * 1.4 - (i / m) * 0.4),
          green: 1 - own,
        });
      }
    } else if (b.flower.where === "terminal") {
      const top = stem[n]!;
      const tan = norm3(sub3(stem[n]!, stem[n - 2]!));
      flowers.push({
        index: 0,
        s: 1,
        at: top,
        axis: tan,
        size: lerp(0.45, 1, bud),
        open: opening,
        fruit,
        green: 1 - smoothstep(clamp((g - 4.2) / 0.6)),
      });
    } else if (b.flower.truss > 0) {
      // A truss at every third node, as a tomato sets them, from a third
      // of the way up: the lowest the first to flower and to ripen.
      const from = Math.floor(nodes * 0.3);
      const m = Math.max(1, Math.ceil((nodes - from) / 3));
      for (let i = from, j = 0; i < nodes; i += 3, j++) {
        const late = j / m;
        const own = smoothstep(clamp((g - 3.7 - late * 0.75) / 0.6));
        if (own <= 0) {
          continue;
        }
        const s = nodeAt(b, i);
        const side = j % 2 === 0 ? 1 : -1;
        flowers.push({
          index: j,
          s,
          at: at(s),
          axis: norm3([side * 0.86, -0.5, 0.1]),
          size: lerp(0.45, 1, own),
          open: smoothstep(clamp((g - 4.2 - late * 0.75) / 0.5)) * st.open,
          fruit: clamp((g - 4.85 - late * 0.75) / 1),
          green: 1 - own,
        });
      }
    } else {
      const first = Math.floor(nodes * 0.45);
      for (let i = first; i < nodes; i++) {
        const born = (i - first) / Math.max(1, nodes - first);
        const own = clamp(bud * 1.6 - born * 0.6);
        if (own <= 0) {
          continue;
        }
        const s = nodeAt(b, i);
        const az = 0.35 + i * div + 0.5;
        flowers.push({
          index: flowers.length,
          s,
          at: at(s),
          axis: norm3([libm.cos(az) * 0.8, libm.sin(az) * 0.8, 0.5]),
          size: lerp(0.4, 1, own),
          open: opening * clamp(own * 1.5 - 0.3),
          fruit: clamp(fruit * 1.4 - born * 0.4),
          green: 1 - own,
        });
      }
    }
  }
  return {
    stem,
    radius,
    leaves,
    flowers,
    height: H,
    standing,
    cotyledons:
      g < 1.4
        ? 0
        : g < 3.6
          ? smoothstep(clamp((g - 1.4) / 0.6))
          : 1 - smoothstep(clamp((g - 3.6) / 0.6)),
    roots: g < 0.8 ? 0 : lerp(0.02, 1, smoothstep(clamp((g - 0.8) / 3.6))),
    seed:
      b.seed.germination === "bulb" ||
      b.root.type === "bulb" ||
      b.root.type === "tuber"
        ? 0
        : g < (b.seed.germination === "hypogeal" ? 3.8 : 1.9)
          ? 1
          : 0,
    radicle: clamp(g - 0.8),
  };
}

/**
 * Where a sway carries a point of the stem `s` of the way up: the stem
 * bends as a cantilever, its angle growing with the square of the way
 * up, `bend` (-1 to 1) times `most` radians at its top.
 */
export function swayAt(
  w: View,
  lay: HerbLayout,
  s: number,
  bend: number,
  most: number,
): { readonly from: Vec; readonly to: Vec; readonly angle: number } {
  const n = lay.stem.length - 1;
  const t = clamp(s) * n;
  const i = Math.min(n - 1, Math.floor(t));
  const f = t - i;
  const from = pageOf(
    w,
    add3(scale3(lay.stem[i]!, 1 - f), scale3(lay.stem[i + 1]!, f)),
  );
  if (bend === 0) {
    return { from, to: from, angle: 0 };
  }
  // Walk the page's stem, each step turned by the bend's angle there.
  let [x, y] = pageOf(w, lay.stem[0]!);
  let angle = 0;
  for (let j = 0; j < n && j <= i; j++) {
    const a = pageOf(w, lay.stem[j]!);
    const c = pageOf(w, lay.stem[j + 1]!);
    const share = j < i ? 1 : f;
    angle = -bend * most * libm.pow((j + 0.5 * share) / n, 2);
    const dx = (c[0] - a[0]) * share;
    const dy = (c[1] - a[1]) * share;
    x += dx * libm.cos(angle) - dy * libm.sin(angle);
    y += dx * libm.sin(angle) + dy * libm.cos(angle);
  }
  angle = -bend * most * libm.pow(clamp(s), 2);
  return { from, to: [x, y], angle };
}

export { TAU };
