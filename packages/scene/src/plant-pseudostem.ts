/**
 * A pseudostem herb (plant.ts, `form: "pseudostem"`), a banana's, a
 * plantain's or an enset's kind: a giant herb with no wood. Its "trunk"
 * is a pseudostem, the sheaths of its leaves rolled round one another,
 * green with dark blotches, over a corm at the ground (botanically a
 * rhizome, its true stem) with fibrous roots and no taproot. At its top
 * the sheaths part into petioles, each running on as the midrib of a
 * broad lamina whose parallel veins let the wind tear it from the
 * margin to the midrib, never across; the newest leaf comes up rolled,
 * a cigar leaf, from the middle. Suckers grow round the corm.
 *
 * `grow` takes it from its planting material (0), a sword sucker on its
 * piece of corm, as it is planted, through its leaves coming out (1 to
 * 3) to the grown plant (4). Then its true stem carries the
 * inflorescence up inside the pseudostem: it comes out at the top
 * center, a purple bud, and bends over to hang (4 to 4.5); its bracts
 * lift and fall one at a time over the female hands nearest the plant
 * (to 5), then the neutral flowers, then the bare rachis lengthens to
 * the male bud (bell) at its end. The fingers turn up, away from the
 * ground, and fill (5 to 6); at 6 the peel turns yellow and the parent,
 * having fruited, declines, its leaves dying, while its follower, the
 * sword sucker that replaces it, grows on.
 *
 * In a wind (`sway`) the leaves flutter and their torn strips most;
 * the pseudostem bends only a little. Short of water (`wilt`) each
 * lamina's two halves fold down along its midrib.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import * as P from "./path.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  hashed,
  LIGHT,
  lined,
  litness,
  nearOf,
  oneShape,
  oval,
  pageOf,
  viewOf,
  TOL,
} from "./plant-geom.ts";
import { GROUND, GROUND_BAND } from "./plant-ground.ts";
import { filled, SOIL, shadeOf, stroked } from "./plant-organs.ts";
import { many } from "./plant-sections.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3, sub3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

const UP: V3 = [0, 0, 1];

/**
 * A column's outline filled with its corners kept: no curve through
 * them, which on a tall, tapering side would bow it out.
 */
const column = (
  pts: readonly Vec[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(P.polyline(P.simplified(pts, TOL), true), {
    fill,
    stroke: null,
    ...extra,
  });

/** A value at a stage, eased between its values at whole stages 0 to 6. */
function staged(g: number, stops: readonly number[]): number {
  const i = clamp(Math.floor(g), 0, stops.length - 2);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/**
 * Its growth from a sucker, by stage (judged, from the planting material
 * to the grown plant; no source gives the stages' shares): the
 * pseudostem's height of its full height, its girth of its full girth,
 * its leaves' size and their width for their size (a sword sucker's
 * leaves are narrow), and how many leaves it holds.
 */
const STEM_AT = [0.14, 0.25, 0.45, 0.72, 1, 1, 1];
const GIRTH_AT = [0.35, 0.5, 0.7, 0.9, 1, 1, 1];
const LEAF_AT = [0.25, 0.4, 0.6, 0.85, 1, 1, 1];
const NARROW_AT = [0.3, 0.5, 0.75, 0.95, 1, 1, 1];
const COUNT_AT = [0.3, 0.5, 0.7, 0.9, 1, 1, 1];

/** The pseudostem's top over its foot's width (judged: it tapers). */
const TAPER = 0.62;

/**
 * The leaves' rise and droop (judged from photographs: the sources give
 * none): the youngest rises at the species' `rise`, an older one less,
 * and each bends down along its length, the oldest most.
 */
const RISE_DROP = 25 * DEG;
const DROOP: readonly [number, number] = [55 * DEG, 110 * DEG];

/** A lamina's halves held below level along the midrib, young to old, and folded down in a wilt (judged). */
const FOLD: readonly [number, number] = [10 * DEG, 22 * DEG];
const WILT_FOLD = 78 * DEG;

/** How far a tear's line runs toward the apex from the midrib to the margin, of the lamina's length: the veins' slant (judged). */
const SLANT = 0.05;

/** The bunch hangs to this side of the plant, to its right and a little toward the eye, where it reads beside the pseudostem. */
const BUNCH_AZ = -20 * DEG;

/** The azimuth that points at the eye (the view looks along +y), and how far a leaf is kept from it (judged). */
const TOWARD_EYE = -90 * DEG;
const EDGE_ON = 30 * DEG;

/** The colors a leaf turns as the plant declines after fruiting (judged). */
const YELLOWING = "#c3ad4a";
const DEAD = "#8b6b3d";

/** The cigar leaf's color: rolled, whitish and fragile (judged from "whitish"). */
const CIGAR = "#c9d6a2";

/** A leaf of the crown, or of a sucker, in the world. */
export interface LeafSlot {
  readonly base: V3;
  readonly az: number;
  /** Its petiole's rise above level, and how far it bends down to its apex. */
  readonly rise: number;
  readonly droop: number;
  /** Its petiole's and its lamina's lengths, and the lamina's width, cm. */
  readonly P: number;
  readonly L: number;
  readonly W: number;
  /** How far its halves hang below level along the midrib. */
  readonly fold: number;
  /** Its tears, by where each meets the midrib, 0 to 1 along the lamina, and which half. */
  readonly tears: readonly (readonly [number, number])[];
  /** Its color, upper face and lower, as it ages. */
  readonly color: string;
  readonly under: string;
  /** Its torn strips' flutter in a wind. */
  readonly flutter: number;
  /** How far it has died back as the plant declines, 0 to 1. */
  readonly dying: number;
  readonly seed: number;
}

/** A lamina's half width `s` of the way along it: rounded at its base, oblong, rounded at its apex. */
export function laminaHalfWidth(s: number, W: number): number {
  const base = Math.sqrt(clamp(s / 0.07));
  const tip =
    s > 0.8 ? Math.sqrt(clamp(1 - ((s - 0.8) / 0.2) * ((s - 0.8) / 0.2))) : 1;
  return (W / 2) * Math.min(base, tip) * (0.92 + 0.08 * libm.sin(Math.PI * s));
}

/** A leaf's midline from its base, `u` of the way along petiole and lamina, and its frame there. */
function midline(
  f: LeafSlot,
  u: number,
): { at: V3; along: V3; up: V3; across: V3 } {
  const h: V3 = [libm.cos(f.az), libm.sin(f.az), 0];
  const across: V3 = [-libm.sin(f.az), libm.cos(f.az), 0];
  const total = f.P + f.L;
  // The petiole stays nearly straight; the bend is in the lamina.
  const angle = (v: number): number => f.rise - f.droop * v * v;
  const n = 12;
  let at = f.base;
  for (let j = 0; j < n; j++) {
    const a = angle(((j + 0.5) / n) * u);
    at = add3(
      at,
      add3(scale3(h, (libm.cos(a) * total * u) / n), [
        0,
        0,
        (libm.sin(a) * total * u) / n,
      ]),
    );
  }
  const a = angle(u);
  return {
    at,
    along: add3(scale3(h, libm.cos(a)), [0, 0, libm.sin(a)]),
    up: add3(scale3(h, -libm.sin(a)), [0, 0, libm.cos(a)]),
    across,
  };
}

/** Where `s` of the way along the lamina falls along the whole midline. */
const onLamina = (f: LeafSlot, s: number): number =>
  (f.P + s * f.L) / Math.max(f.P + f.L, 1e-6);

/** A point of a lamina's half: `s` along it, `v` from midrib (0) to margin (1), folded `fold`. */
function laminaPoint(
  f: LeafSlot,
  s: number,
  v: number,
  side: number,
  fold: number,
): V3 {
  const m = midline(f, onLamina(f, s));
  const out = add3(
    scale3(m.across, side * libm.cos(fold)),
    scale3(m.up, -libm.sin(fold)),
  );
  return add3(m.at, scale3(out, v * laminaHalfWidth(s, f.W)));
}

/** The upper face's normal of a half folded `fold`, at `s`. */
function halfNormal(f: LeafSlot, s: number, side: number, fold: number): V3 {
  const m = midline(f, onLamina(f, s));
  return norm3(
    add3(scale3(m.up, libm.cos(fold)), scale3(m.across, side * libm.sin(fold))),
  );
}

/**
 * A leaf bent down no further than each half of its lamina is seen from
 * one face all along it. Bent further, a half would turn edge-on to the
 * eye and then show its back, and its outline would twist through
 * itself; so its bend, and if need be its fold, are eased until neither
 * half does.
 */
function untwisted(w: View, f: LeafSlot): LeafSlot {
  const page = (v: V3): Vec => [dot3(v, w.look.r), dot3(v, w.look.u)];
  // A strip folds a little further than the leaf, and flutters (as drawLeaf).
  const twists = (g: LeafSlot): boolean => {
    const fold = g.fold + 6 * DEG + Math.abs(g.flutter) * 0.5;
    for (const side of [-1, 1]) {
      let sign = 0;
      for (let j = 0; j <= 16; j++) {
        const m = midline(g, onLamina(g, j / 16));
        const off = add3(
          scale3(m.across, side * libm.cos(fold)),
          scale3(m.up, -libm.sin(fold)),
        );
        const [a, o] = [page(m.along), page(off)];
        const c = a[0] * o[1] - a[1] * o[0];
        // Seen this nearly edge-on, a half is drawn as a sliver and has
        // no side to turn; past it, it turns.
        const least = 0.02 * Math.hypot(a[0], a[1]) * Math.hypot(o[0], o[1]);
        if (Math.abs(c) < least) {
          continue;
        }
        if (sign !== 0 && Math.sign(c) !== sign) {
          return true;
        }
        sign = Math.sign(c);
      }
    }
    return false;
  };
  if (!twists(f)) {
    return f;
  }
  const eased = (droop: number, fold: number): LeafSlot => ({
    ...f,
    droop,
    fold,
  });
  let fold = f.fold;
  if (twists(eased(0, fold))) {
    let [lo, hi] = [0, fold];
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      [lo, hi] = twists(eased(0, mid)) ? [lo, mid] : [mid, hi];
    }
    fold = lo;
  }
  let [lo, hi] = [0, f.droop];
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    [lo, hi] = twists(eased(mid, fold)) ? [lo, mid] : [mid, hi];
  }
  return eased(lo, fold);
}

/**
 * A leaf drawn: its petiole, its lamina's two halves cut into strips at
 * its tears, each strip by the face it turns to the eye, and its midrib.
 * Keyed `key`; its parts `petiole`, `lamina` and `midrib`.
 */
export function drawLeaf(
  w: View,
  f: LeafSlot,
  key: string,
  ripple = 0,
): { els: Element[]; pts: Vec[]; mid: Vec; rib: Vec; stalk: Vec } {
  f = untwisted(w, f);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const eye = w.look.v;
  // The petiole: a band from the pseudostem's top to the lamina, a
  // little narrower than the midrib is broad at its foot.
  const stalkWidth = Math.max(f.W * 0.05, 0.6);
  const stalkLine: V3[] = [];
  const u0 = onLamina(f, 0);
  for (let j = 0; j <= 6; j++) {
    stalkLine.push(midline(f, (u0 * j) / 6).at);
  }
  const stalkPage = stalkLine.map((p) => pageOf(w, p));
  els.push(
    stroked(
      stalkPage,
      toned(f.color, 0.12),
      Math.max(stalkWidth * w.k, 0.004),
      {
        key: "petiole",
      },
    ),
  );
  pts.push(...stalkPage);
  // The halves, the one farther from the eye first.
  const halves = [-1, 1].sort((a, c) => {
    const pa = laminaPoint(f, 0.5, 0.6, a, f.fold);
    const pc = laminaPoint(f, 0.5, 0.6, c, f.fold);
    return nearOf(w, pa) - nearOf(w, pc);
  });
  const strips: Element[] = [];
  for (const side of halves) {
    const cuts = [
      0,
      ...f.tears
        .filter(([, sd]) => sd === side)
        .map(([s]) => s)
        .sort((a, c) => a - c),
      1,
    ];
    for (let j = 0; j + 1 < cuts.length; j++) {
      const a = cuts[j]!;
      const c = cuts[j + 1]!;
      // A torn strip hangs and flutters on its own (judged).
      const own =
        f.fold +
        (j > 0 ? 6 * DEG * hashed(j, f.seed + side) : 0) +
        (cuts.length > 2
          ? ripple * f.flutter * (hashed(j, f.seed + 3 * side) - 0.5)
          : 0);
      const outline = stripOutline(
        f,
        a,
        c,
        side,
        own,
        j > 0,
        j + 2 < cuts.length,
      );
      const page = outline.map((p) => pageOf(w, p));
      const n = halfNormal(f, (a + c) / 2, side, own);
      const facing = dot3(n, eye) > 0;
      const fill = facing
        ? shadeOf(f.color, litness(n))
        : shadeOf(f.under, litness(scale3(n, -1)));
      strips.push(path(oneShape(lined(page, true)), { fill, stroke: null }));
      pts.push(...page);
    }
  }
  els.push(group({ key: "lamina" }, strips));
  // The midrib along the lamina, pale.
  const rib: Vec[] = [];
  for (let j = 0; j <= 12; j++) {
    rib.push(pageOf(w, midline(f, onLamina(f, j / 12)).at));
  }
  els.push(
    stroked(
      rib,
      mix(f.color, "#e8e4b0", 0.55),
      Math.max(f.W * 0.025 * w.k, 0.003),
      {
        key: "midrib",
      },
    ),
  );
  return {
    els: [group({ key }, els)],
    pts,
    mid: pageOf(w, laminaPoint(f, 0.45, 0.55, halves[1]!, f.fold)),
    rib: rib[5]!,
    stalk: stalkPage[3]!,
  };
}

/**
 * A strip of a half between two tears (or its base or apex): its edge
 * along the midrib, then a tear's line out to the margin, slanting
 * toward the apex as the veins do and opening as it nears the margin,
 * along the margin back, and the other tear's line in.
 */
function stripOutline(
  f: LeafSlot,
  a: number,
  c: number,
  side: number,
  fold: number,
  tornBelow: boolean,
  tornAbove: boolean,
): V3[] {
  const gap = 0.008;
  const out: V3[] = [];
  const at = (s: number, v: number): V3 =>
    laminaPoint(f, clamp(s), v, side, fold);
  const n = Math.max(2, Math.ceil((c - a) * 24));
  for (let i = 0; i <= n; i++) {
    out.push(at(lerp(a, c, i / n), 0));
  }
  const edge = (s: number, torn: boolean, sign: number, up: boolean): V3[] => {
    const line: V3[] = [];
    for (let i = 1; i <= 4; i++) {
      const v = up ? i / 4 : 1 - (i - 1) / 4;
      line.push(at(torn ? s + (SLANT - sign * gap) * v : s, v));
    }
    return line;
  };
  out.push(...edge(c, tornAbove, 1, true));
  const s1 = tornAbove ? c + SLANT - gap : c;
  const s0 = tornBelow ? a + SLANT + gap : a;
  for (let i = 1; i < n; i++) {
    out.push(at(lerp(s1, s0, i / n), 1));
  }
  out.push(...edge(a, tornBelow, -1, false));
  return out;
}

/** A slender body on the page along a line of the world, `widths` (cm) along it. */
function body(w: View, line: readonly V3[], widths: readonly number[]): Vec[] {
  const page = line.map((p) => pageOf(w, p));
  const n = page.length - 1;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const a = page[Math.max(0, i - 1)]!;
    const c = page[Math.min(n, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / d;
    const ny = (c[0] - a[0]) / d;
    const t = (i / n) * (widths.length - 1);
    const k = Math.min(widths.length - 2, Math.floor(t));
    const hw = (lerp(widths[k]!, widths[k + 1]!, t - k) / 2) * w.k;
    left.push([page[i]![0] + nx * hw, page[i]![1] + ny * hw]);
    right.push([page[i]![0] - nx * hw, page[i]![1] - ny * hw]);
  }
  return [...left, ...right.reverse()];
}

/** The pseudostem's height at a stage, cm. */
export const stemHeight = (b: PlantBuild, g: number): number =>
  b.stem.height * staged(g, STEM_AT);

/** The pseudostem's radius `z` up it, at a stage: flared at its foot, tapering up. */
function radiusAt(b: PlantBuild, g: number, z: number): number {
  const H = Math.max(stemHeight(b, g), 1);
  const r0 = (b.stem.width / 2) * staged(g, GIRTH_AT);
  const t = clamp(z / H);
  return r0 * lerp(1, TAPER, t) * (1 + 0.16 * libm.exp(-t / 0.05));
}

/** The crown's leaves at a stage, oldest first. */
export function crownLeaves(
  b: PlantBuild,
  st: PlantState,
  lean: (z: number) => number,
): LeafSlot[] {
  const g = st.grow;
  const lf = b.leaf;
  const n = Math.max(
    2,
    Math.round(Math.max(3, lf.count) * staged(g, COUNT_AT)),
  );
  const H = stemHeight(b, g);
  const r = radiusAt(b, g, H);
  const size = staged(g, LEAF_AT);
  const narrow = staged(g, NARROW_AT);
  // After fruiting, the parent declines: its oldest leaves yellow, die
  // and hang down against the pseudostem (judged: about two in five by
  // grow 6).
  const decline = smoothstep(clamp(g - 5));
  const out: LeafSlot[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (n - 1 - i) / (n - 1);
    let az = i * 137.508 * DEG + 20 * DEG;
    // The bunch hangs between leaves.
    const off = libm.atan2(libm.sin(az - BUNCH_AZ), libm.cos(az - BUNCH_AZ));
    if (Math.abs(off) < 30 * DEG) {
      az = BUNCH_AZ + (off < 0 ? -30 : 30) * DEG;
    }
    // No leaf points straight at the eye: one that did would show only
    // the underside of its rising foot, foreshortened to a flat panel,
    // its blade hidden behind it. It turns aside to three-quarters.
    const facing = libm.atan2(
      libm.sin(az - TOWARD_EYE),
      libm.cos(az - TOWARD_EYE),
    );
    if (Math.abs(facing) < EDGE_ON) {
      az = TOWARD_EYE + (facing < 0 ? -EDGE_ON : EDGE_ON);
    }
    const dying = clamp((t - (1 - 0.45 * decline)) / 0.2);
    // A dying leaf's petiole breaks near the pseudostem and the leaf
    // hangs, folded, against it, a skirt of dead leaves (judged: it has
    // fallen by the time it is half yellow).
    const hang = smoothstep(clamp(dying * 2.5));
    const young = t < 0.15 ? lerp(0.8, 1, t / 0.15) : 1;
    const bend = st.bend;
    const flutter = 20 * DEG * (hashed(i, 5) - 0.5) * 2;
    const zTop = H * (1 - 0.05 * t);
    const nTears = Math.round(lf.tears * t * 1.6 * staged(g, LEAF_AT));
    const tears: [number, number][] = [];
    for (let j = 0; j < nTears; j++) {
      tears.push([
        0.12 + 0.72 * hashed(j, i * 7 + 1),
        hashed(j, i * 7 + 2) < 0.5 ? -1 : 1,
      ]);
    }
    const color = mix(
      mix(lf.color, YELLOWING, clamp(dying * 2)),
      DEAD,
      clamp(dying * 2 - 1),
    );
    const under = mix(
      mix(lf.under, YELLOWING, clamp(dying * 2)),
      DEAD,
      clamp(dying * 2 - 1),
    );
    out.push({
      base: [libm.cos(az) * r * 0.6 + lean(zTop), libm.sin(az) * r * 0.6, zTop],
      az: az + bend * 8 * DEG * (hashed(i, 6) - 0.5),
      rise: lerp(lf.rise * DEG - RISE_DROP * t, -82 * DEG, hang),
      droop:
        lerp(lerp(DROOP[0], DROOP[1], t), 8 * DEG, hang) +
        bend * flutter * 0.6 * (1 - hang),
      P: lf.petiole * size * young,
      L: lf.length * size * young,
      W: lf.width * size * narrow * young,
      fold: lerp(
        lerp(lerp(FOLD[0], FOLD[1], t), WILT_FOLD, st.wilt) +
          Math.abs(bend) * 15 * DEG * hashed(i, 7),
        85 * DEG,
        hang,
      ),
      tears,
      color,
      under,
      flutter: bend * 50 * DEG,
      dying,
      seed: i * 13 + 1,
    });
  }
  return out;
}

/** A sucker round the corm: where it stands, how tall, and its leaves' shape. */
interface Sucker {
  readonly at: V3;
  readonly tall: number;
  /** Its leaves' width over their length: a sword sucker's narrow, a water sucker's broad. */
  readonly broad: number;
  readonly follower: boolean;
}

/**
 * Where suckers come up round the corm, and each one's height and kind
 * over the tallest's (`stem.sucker`): the first a sword sucker, the
 * follower, at its side; then a water sucker, broad-leaved and smaller;
 * then a peeper, a shoot barely up (judged, as EDIS's classes: sword
 * and water suckers 12-48 inches, peepers 1-12).
 */
const SUCKERS: readonly (readonly [number, number, number])[] = [
  [205, 1, 0.12],
  [-20, 0.55, 0.38],
  [125, 0.18, 0.1],
  [60, 0.4, 0.14],
  [-120, 0.3, 0.3],
  [165, 0.16, 0.1],
  [20, 0.25, 0.12],
  [-160, 0.2, 0.3],
];

function suckersOf(b: PlantBuild, g: number): Sucker[] {
  const out: Sucker[] = [];
  const up = smoothstep(clamp((g - 2) / 2));
  if (up <= 0) {
    return out;
  }
  // The follower grows on once its parent has fruited (judged: to 1.6
  // times a sword sucker's height by grow 6).
  const after = smoothstep(clamp(g - 5));
  const d = (b.stem.corm / 2) * 1.4;
  SUCKERS.slice(0, b.stem.suckers).forEach(([deg, share, broad], j) => {
    const az = deg * DEG;
    const follower = j === 0;
    out.push({
      at: [
        libm.cos(az) * d * (1 + 0.6 * share),
        libm.sin(az) * d * (1 + 0.6 * share),
        0,
      ],
      tall: b.stem.sucker * share * up * (follower ? lerp(1, 1.6, after) : 1),
      broad,
      follower,
    });
  });
  return out;
}

/** A sucker's own small pseudostem and leaves. */
function drawSucker(
  w: View,
  b: PlantBuild,
  s: Sucker,
  key: string,
  wilt: number,
): { els: Element[]; pts: Vec[]; mid: Vec } {
  const H = s.tall * 0.42;
  const r = Math.max(s.tall * 0.05, 0.8);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const tones = tonesOf(b.stem.color);
  const outline: Vec[] = [];
  for (let i = 0; i <= 6; i++) {
    const z = (H * i) / 6;
    outline.push(pageOf(w, add3(s.at, [-r * lerp(1, 0.6, i / 6), 0, z])));
  }
  for (let i = 6; i >= 0; i--) {
    const z = (H * i) / 6;
    outline.push(pageOf(w, add3(s.at, [r * lerp(1, 0.6, i / 6), 0, z])));
  }
  els.push(column(outline, tones.base));
  pts.push(...outline);
  const n = s.broad > 0.2 ? 4 : 5;
  const leaves: Element[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const L = s.tall * 0.6 * lerp(1, 0.7, t);
    const f: LeafSlot = {
      base: add3(s.at, [0, 0, H]),
      az: i * 137.508 * DEG + 40 * DEG,
      rise: lerp(80, 55, t) * DEG,
      droop: lerp(15, 45, t) * DEG,
      P: L * 0.12,
      L,
      W: L * s.broad,
      fold: lerp(FOLD[0], WILT_FOLD, wilt),
      tears: [],
      color: b.leaf.color,
      under: b.leaf.under,
      flutter: 0,
      dying: 0,
      seed: i * 5 + 77,
    };
    const d = drawLeaf(w, f, `leaf${i}`);
    leaves.push(...d.els);
    pts.push(...d.pts);
  }
  els.push(...leaves);
  return {
    els: [group({ key }, els)],
    pts,
    mid: pageOf(w, add3(s.at, [0, 0, H * 0.5])),
  };
}

/** The flowering's stages from `grow`. */
interface Flowering {
  /** The bud coming out of the top, 0 to 1; its stalk bending over to hang. */
  readonly out: number;
  readonly bend: number;
  /** Nodes whose bracts have lifted: the female hands, then the neutral flowers. */
  readonly opened: number;
  /** The bare male rachis grown, 0 to 1. */
  readonly male: number;
  /** The fingers filled, turned up, ripe. */
  readonly fill: number;
  readonly upturn: number;
  readonly ripe: number;
}

/** The neutral (hermaphrodite) flowers' nodes between the hands and the bare rachis (judged). */
const NEUTRAL = 2;

/** Its flowering at a stage (judged, with the sources' order: emerging, hanging, the bracts lifting over the female hands first). */
function floweringOf(b: PlantBuild, g: number): Flowering {
  const nodes = b.fruit.hands + NEUTRAL;
  return {
    out: smoothstep(clamp((g - 4) / 0.25)),
    bend: smoothstep(clamp((g - 4.15) / 0.3)),
    opened: clamp((g - 4.45) / 0.4) * nodes,
    male: smoothstep(clamp((g - 4.85) / 0.75)),
    fill: smoothstep(clamp((g - 4.45) / 0.6)),
    upturn: smoothstep(clamp((g - 4.55) / 0.45)),
    ripe: smoothstep(clamp((g - 5.6) / 0.4)),
  };
}

/** The axis of the inflorescence, from the pseudostem's top: its stalk up, arching over and hanging, then the hanging rachis. */
function axisOf(
  b: PlantBuild,
  fl: Flowering,
  top: V3,
): { at: (d: number) => V3; dir: (d: number) => V3; stalk: number } {
  const Lp = b.flower.peduncle * lerp(0.35, 1, fl.out);
  // Its stalk rises a quarter of its length, then arches over (judged).
  const a = b.flower.peduncle * 0.25;
  const R = b.flower.peduncle * 0.35;
  const turn = Math.PI * fl.bend;
  const h: V3 = [libm.cos(BUNCH_AZ), libm.sin(BUNCH_AZ), 0];
  // Below the stalk the rachis hangs on, a little out from the plant.
  const dirAt = (d: number): V3 => {
    if (d <= a) {
      return UP;
    }
    const th = Math.min((d - a) / R, turn);
    return add3(scale3(UP, libm.cos(th)), scale3(h, libm.sin(th)));
  };
  const at = (d: number): V3 => {
    if (d <= a) {
      return add3(top, scale3(UP, d));
    }
    const arc = Math.min(d - a, R * turn);
    const th = arc / R;
    const p = add3(
      add3(top, scale3(UP, a + R * libm.sin(th))),
      scale3(h, R * (1 - libm.cos(th))),
    );
    return add3(p, scale3(dirAt(d), Math.max(0, d - a - R * turn)));
  };
  return { at, dir: dirAt, stalk: Lp };
}

/** The whole plant at its state. */
export function drawPseudostem(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
): Whole {
  const w = viewOf(b);
  const g = st.grow;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = { base: [0, 0] };
  const H = stemHeight(b, g);
  // A gust bends the pseudostem only a little (judged: its top 2% of
  // its height).
  const lean = (z: number): number =>
    st.bend * 0.02 * H * (z / Math.max(H, 1)) * (z / Math.max(H, 1));
  const leaves = crownLeaves(b, st, lean);
  const suckers = suckersOf(b, g);
  // How far it reaches, for the ground.
  let reach = b.stem.width;
  for (const f of leaves) {
    const tip = midline(f, 1).at;
    reach = Math.max(reach, Math.abs(tip[0]) * 0.9);
  }
  // The ground, and with `roots` the soil cut away to the corm and roots.
  const grownRoots = staged(g, [0.25, 0.4, 0.6, 0.85, 1, 1, 1]);
  if (roots) {
    const under = drawUnder(w, b, g, grownRoots, suckers);
    els.push(...under.els);
    pts.push(...under.pts);
    Object.assign(anchors, under.anchors);
    reach = Math.max(reach, under.side / w.k);
  }
  const band: Vec[] = [
    [-reach * w.k, 0],
    [reach * w.k, 0],
    [reach * w.k, -GROUND_BAND],
    [-reach * w.k, -GROUND_BAND],
  ];
  els.push(filled(band, GROUND, { key: "ground" }));
  pts.push(...band);
  // The suckers behind it.
  const pups = suckers.map((s, j) => ({
    s,
    near: nearOf(w, s.at),
    d: drawSucker(w, b, s, s.follower ? "follower" : `sucker${j}`, st.wilt),
  }));
  const back = pups.filter((p) => p.near <= 0);
  const front = pups.filter((p) => p.near > 0);
  for (const p of pups) {
    pts.push(...p.d.pts);
  }
  if (back.length > 0) {
    els.push(
      group(
        { key: "suckers" },
        back.flatMap((p) => p.d.els),
      ),
    );
  }
  const follower = pups.find((p) => p.s.follower);
  if (follower !== undefined && follower.s.tall > 0) {
    anchors["follower"] = follower.d.mid;
  }
  const other = pups.find((p) => !p.s.follower);
  if (other !== undefined) {
    anchors["suckers"] = other.d.mid;
  }
  // The crown's leaves: those behind the pseudostem, it, then the rest
  // and the bunch, far to near.
  const order = leaves
    .map((f, i) => ({ f, i, near: nearOf(w, midline(f, onLamina(f, 0.4)).at) }))
    .sort((a, c) => a.near - c.near);
  const drawn = order.map((o) => ({
    ...o,
    d: drawLeaf(w, o.f, `leaf${o.i}`, 1),
  }));
  for (const o of drawn) {
    pts.push(...o.d.pts);
  }
  const far = drawn.filter((o) => o.near <= 0);
  const near = drawn.filter((o) => o.near > 0);
  if (far.length > 0) {
    els.push(
      group(
        { key: "leaves" },
        far.flatMap((o) => o.d.els),
      ),
    );
  }
  const stem = drawStem(w, b, g, lean);
  els.push(stem.el);
  pts.push(...stem.pts);
  anchors["pseudostem"] = stem.mid;
  if (front.length > 0) {
    els.push(
      group(
        { key: back.length > 0 ? "suckersNear" : "suckers" },
        front.flatMap((p) => p.d.els),
      ),
    );
  }
  // The cigar leaf, rolled, at the middle until the bunch comes out in
  // its place (judged: as the last leaf unrolls).
  const cigarShown = 1 - smoothstep(clamp((g - 4) / 0.15));
  if (cigarShown > 0) {
    const L = b.leaf.length * staged(g, LEAF_AT) * 0.4;
    const foot: V3 = [lean(H), 0, H * 0.96];
    const line: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      line.push(add3(foot, [L * 0.04 * (i / 8) * (i / 8), 0, (L * i) / 8]));
    }
    const wd = Math.max(radiusAt(b, g, H) * 0.7, 0.5);
    const shape = body(w, line, [
      wd * 2,
      wd * 1.8,
      wd * 1.4,
      wd * 0.8,
      wd * 0.15,
    ]);
    els.push(
      filled(shape, CIGAR, {
        key: "cigarLeaf",
        ...(cigarShown < 1 ? { opacity: cigarShown } : {}),
      }),
    );
    pts.push(...shape);
    anchors["cigarLeaf"] = pageOf(w, line[5]!);
  }
  // The bunch, among the leaves by its depth: the leaves behind it,
  // it, and those in front of it.
  const fl = floweringOf(b, g);
  const bunch =
    g >= 4 ? drawBunch(w, b, fl, [lean(H), 0, H * 0.97]) : undefined;
  const before = near.filter(
    (o) => bunch === undefined || o.near <= bunch.near,
  );
  const after =
    bunch === undefined ? [] : near.filter((o) => o.near > bunch.near);
  if (before.length > 0) {
    els.push(
      group(
        { key: far.length > 0 ? "leavesNear" : "leaves" },
        before.flatMap((o) => o.d.els),
      ),
    );
  }
  if (bunch !== undefined) {
    els.push(...bunch.els);
    pts.push(...bunch.pts);
    Object.assign(anchors, bunch.anchors);
  }
  if (after.length > 0) {
    els.push(
      group(
        { key: "leavesFront" },
        after.flatMap((o) => o.d.els),
      ),
    );
  }
  // A leaf to point at: a grown, living one turned to the eye.
  const shown =
    drawn
      .filter((o) => o.f.dying === 0 && o.f.L > 0)
      .sort((a, c) => Math.abs(libm.cos(a.f.az)) - Math.abs(libm.cos(c.f.az)))
      .at(-1) ?? drawn.at(-1);
  if (shown !== undefined) {
    anchors["leaf"] = shown.d.mid;
    anchors["lamina"] = shown.d.mid;
    anchors["midrib"] = shown.d.rib;
    anchors["petiole"] = shown.d.stalk;
  }
  let topY = 0;
  for (const p of pts) {
    topY = Math.max(topY, p[1]);
  }
  anchors["top"] = [lean(H) * w.k, topY];
  return { els, pts, anchors };
}

/** The pseudostem: its sheaths rolled into a column, flared at its foot, blotched, their margins showing as they wind up it. */
function drawStem(
  w: View,
  b: PlantBuild,
  g: number,
  lean: (z: number) => number,
): { el: Element; pts: Vec[]; mid: Vec } {
  const H = stemHeight(b, g);
  const n = 16;
  const tones = tonesOf(b.stem.color);
  const at = (z: number, u: number): Vec =>
    pageOf(w, [lean(z) + u * radiusAt(b, g, z), 0, z]);
  const outline: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    outline.push(at((H * i) / n, -1));
  }
  for (let i = n; i >= 0; i--) {
    outline.push(at((H * i) / n, 1));
  }
  const bandOf = (u0: number, u1: number): Vec[] => {
    const out: Vec[] = [];
    for (let i = 0; i <= n; i++) {
      out.push(at((H * i) / n, u0));
    }
    for (let i = n; i >= 0; i--) {
      out.push(at((H * i) / n, u1));
    }
    return out;
  };
  const els: Element[] = [column(outline, tones.base)];
  els.push(column(bandOf(-0.95, -0.45), tones.lit, { opacity: 0.7 }));
  els.push(column(bandOf(0.5, 1), tones.shade, { opacity: 0.8 }));
  // The outer sheaths' margins, winding up it (judged: four in sight).
  const margins: Vec[][] = [];
  for (let m = 0; m < 4; m++) {
    const line: Vec[] = [];
    const z0 = H * (0.02 + 0.2 * m);
    const z1 = Math.min(H, z0 + H * 0.55);
    for (let i = 0; i <= 8; i++) {
      const z = lerp(z0, z1, i / 8);
      const th = lerp(-70, 60, i / 8) * DEG + m * 0.6;
      line.push(at(z, libm.sin(th) * 0.98));
    }
    margins.push(line);
  }
  els.push(
    path(
      margins.flatMap((l) => lined(l)),
      {
        fill: null,
        stroke: toned(b.stem.color, -0.14),
        width: Math.max(0.003, b.stem.width * w.k * 0.012),
      },
    ),
  );
  // Its blotches, dark, on the side turned to the eye.
  const blotches: Vec[][] = [];
  const count = Math.round(b.stem.blotches * staged(g, GIRTH_AT));
  for (let i = 0; i < count; i++) {
    const z = H * (0.04 + 0.8 * hashed(i, 31));
    const u = (hashed(i, 32) - 0.5) * 1.5;
    const r = radiusAt(b, g, z);
    const c = at(z, u);
    const tall = (2 + 4 * hashed(i, 33)) * w.k;
    const wide =
      (1.2 + 2 * hashed(i, 34)) *
      w.k *
      Math.sqrt(Math.max(0.1, 1 - u * u * 0.4));
    if (Math.abs(u) * r + wide / w.k > r) {
      continue;
    }
    blotches.push(oval(c, wide, tall, 10, (hashed(i, 35) - 0.5) * 0.6));
  }
  if (blotches.length > 0) {
    els.push(
      group({ opacity: 0.85 }, [
        many(blotches, b.stem.blotchColor, "blotches"),
      ]),
    );
  }
  return {
    el: group({ key: "pseudostem" }, els),
    pts: outline,
    mid: at(H * 0.45, -0.2),
  };
}

/**
 * Under the ground, the soil cut away: the corm, half again as wide as
 * the pseudostem, its fibrous roots running out mostly level under the
 * surface and some down, as far and as deep as they have grown, and the
 * suckers' necks from it.
 */
function drawUnder(
  w: View,
  b: PlantBuild,
  g: number,
  grown: number,
  suckers: readonly Sucker[],
): { els: Element[]; pts: Vec[]; anchors: Record<string, Vec>; side: number } {
  const k = w.k;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const cw = b.stem.corm * staged(g, GIRTH_AT);
  const ch = cw * 0.75;
  // The corm's middle a little under the ground, its top at it (judged).
  const cc: Vec = [0, -ch * 0.5 * k];
  const side = Math.max((b.root.spread / 2) * 1.04, b.stem.corm) * k;
  const depth = b.root.depth * 1.06 * k;
  const soil: Vec[] = [
    [-side, 0],
    [side, 0],
    [side, -depth],
    [-side, -depth],
  ];
  els.push(filled(soil, SOIL, { key: "soil" }));
  pts.push(...soil);
  // Its roots: cords from the corm, most level and shallow, some deep.
  const lines: Vec[][] = [];
  const n = 22;
  for (let i = 0; i < n; i++) {
    const s = i % 2 === 0 ? 1 : -1;
    const deep = i % 4 === 3;
    const a0 = deep
      ? -Math.PI / 2 + s * (0.25 + 0.3 * hashed(i, 3))
      : s > 0
        ? -0.15 - 0.5 * hashed(i, 4)
        : -Math.PI + 0.15 + 0.5 * hashed(i, 4);
    const len =
      (deep
        ? b.root.depth
        : (b.root.spread / 2) * (0.45 + 0.55 * hashed(i, 5))) * grown;
    const start: Vec = [
      cc[0] + libm.cos(a0) * cw * 0.45 * k,
      cc[1] + libm.sin(a0) * ch * 0.45 * k,
    ];
    const line: Vec[] = [start];
    let [x, y] = start;
    let h = a0;
    for (let j = 0; j < 14; j++) {
      h += (hashed(j, 40 + i) - 0.5) * 0.35;
      // A level root sags as it goes; a deep one goes down.
      h = lerp(h, -Math.PI / 2, deep ? 0.08 : 0.025);
      x += (len / 14) * libm.cos(h) * k;
      y += (len / 14) * libm.sin(h) * k;
      y = Math.max(y, -depth * 0.97);
      x = clamp(x, -side * 0.98, side * 0.98);
      line.push([x, y]);
    }
    lines.push(line);
  }
  const roots = path(
    lines.flatMap((l) => lined(l)),
    {
      fill: null,
      stroke: b.root.color,
      width: Math.max(0.006, 0.8 * k),
      cap: "round",
      join: "round",
    },
  );
  els.push(group({ key: "roots" }, [roots]));
  for (const l of lines) {
    pts.push(...l);
  }
  anchors["roots"] = lines[2]![9]!;
  // The suckers' necks from the corm.
  const necks: Vec[][] = suckers
    .filter((s) => s.tall > 0)
    .map((s) => {
      const to = pageOf(w, s.at);
      return [cc, [lerp(cc[0], to[0], 0.6), cc[1] * 0.5], to];
    });
  if (necks.length > 0) {
    els.push(
      path(
        necks.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: "#c8b285",
          width: Math.max(0.008, b.stem.corm * 0.15 * k),
          cap: "round",
        },
      ),
    );
  }
  // The corm, its old leaves' scars ringing it.
  const corm = oval(cc, (cw / 2) * k, (ch / 2) * k, 24);
  const tones = tonesOf("#c8b285");
  const scars: Vec[][] = [];
  for (let i = 1; i <= 3; i++) {
    const y = cc[1] + (ch / 2) * k * (0.6 - i * 0.35);
    const half =
      (cw / 2) *
      k *
      Math.sqrt(
        Math.max(
          0,
          1 - ((y - cc[1]) / ((ch / 2) * k)) * ((y - cc[1]) / ((ch / 2) * k)),
        ),
      ) *
      0.92;
    scars.push([
      [cc[0] - half, y],
      [cc[0], y - ch * 0.06 * k],
      [cc[0] + half, y],
    ]);
  }
  els.push(
    group({ key: "corm" }, [
      filled(corm, tones.base),
      filled(
        oval(
          [cc[0] - cw * 0.15 * k, cc[1] + ch * 0.12 * k],
          cw * 0.2 * k,
          ch * 0.18 * k,
          12,
        ),
        tones.lit,
        { opacity: 0.6 },
      ),
      path(
        scars.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: toned("#c8b285", -0.2),
          width: Math.max(0.003, 0.4 * k),
        },
      ),
    ]),
  );
  pts.push(...corm);
  anchors["corm"] = [cc[0] + cw * 0.15 * k, cc[1] - ch * 0.1 * k];
  return { els, pts, anchors, side };
}

/**
 * The bunch: its stalk out of the pseudostem's top, the hands of
 * fingers in two rows each, the neutral flowers, the bare rachis and
 * the male bud at its end; the bract over the next node lifting, and
 * the last ones falling. Its parts drawn far to near.
 */
function drawBunch(
  w: View,
  b: PlantBuild,
  fl: Flowering,
  top: V3,
): { els: Element[]; pts: Vec[]; anchors: Record<string, Vec>; near: number } {
  const fr = b.fruit;
  const flower = b.flower;
  const ax = axisOf(b, fl, top);
  const anchors: Record<string, Vec> = {};
  const pts: Vec[] = [];
  const spacing = fr.width * 2.1;
  const N = fr.hands;
  const opened = fl.opened;
  // Where each node is along the axis, from the stalk's end.
  const female = (j: number): number => ax.stalk + j * spacing;
  const neutralAt = (j: number): number =>
    female(N - 1) + spacing * 0.9 + j * spacing * 0.5;
  const maleFrom = neutralAt(NEUTRAL - 1) + spacing * 0.4;
  const maleLength = flower.rachis * fl.male;
  // The bud's top: the next node to open, or the end of the bare rachis.
  const shownNodes = Math.min(opened, N + NEUTRAL);
  const budAt =
    shownNodes >= N + NEUTRAL
      ? maleFrom + maleLength
      : shownNodes > N
        ? neutralAt(shownNodes - N)
        : fl.bend < 1
          ? ax.stalk
          : female(shownNodes);
  const items: { near: number; el: Element }[] = [];
  // The stalk (peduncle), from inside the crown to the first hand.
  const stalkLine: Vec[] = [];
  for (let i = 0; i <= 16; i++) {
    stalkLine.push(pageOf(w, ax.at((ax.stalk * i) / 16)));
  }
  const stalkW = Math.max(0.004, 3.5 * w.k);
  const stalkColor = mix(b.stem.color, "#6b7a3a", 0.4);
  const behind: Element[] = [
    stroked(stalkLine, stalkColor, stalkW, { key: "peduncle" }),
  ];
  pts.push(...stalkLine);
  anchors["peduncle"] = stalkLine[Math.min(10, stalkLine.length - 1)]!;
  // The axis among the hands, hidden in them.
  if (budAt > ax.stalk) {
    const among: Vec[] = [];
    const end = Math.min(budAt, maleFrom);
    for (let i = 0; i <= 8; i++) {
      among.push(pageOf(w, ax.at(lerp(ax.stalk, end, i / 8))));
    }
    behind.push(stroked(among, stalkColor, stalkW * 0.8));
    pts.push(...among);
  }
  // The bare male rachis, its bract scars along it.
  if (maleLength > 0.5) {
    const line: Vec[] = [];
    for (let i = 0; i <= 10; i++) {
      line.push(pageOf(w, ax.at(maleFrom + (maleLength * i) / 10)));
    }
    const scars: Vec[][] = [];
    const step = 2.5;
    for (let d = 2; d < maleLength - 1; d += step) {
      const p = ax.at(maleFrom + d);
      const s = Math.floor(d / step) % 2 === 0 ? 1 : -1;
      const c = pageOf(w, p);
      scars.push([
        [c[0] + s * 0.4 * w.k, c[1]],
        [c[0] + s * 1.3 * w.k, c[1] + 0.6 * w.k],
      ]);
    }
    behind.push(
      group({ key: "rachis" }, [
        stroked(line, toned(stalkColor, -0.05), stalkW * 0.55),
        path(
          scars.flatMap((l) => lined(l)),
          { fill: null, stroke: "#6b4e3a", width: Math.max(0.002, 0.5 * w.k) },
        ),
      ]),
    );
    pts.push(...line);
    anchors["rachis"] = line[5]!;
  }
  // The hands: two rows of fingers each round one side of the axis, the
  // hands spiraling down it; the fingers turning up and filling.
  const peel = mix(fr.unripe, fr.color, fl.ripe);
  const tones = tonesOf(peel);
  const edge = toned(peel, -0.22);
  const handsShown = Math.min(N, Math.floor(opened + 1e-9));
  let handMid: Vec | undefined;
  let fingerMid: Vec | undefined;
  let flowerAt: Vec | undefined;
  for (let j = 0; j < handsShown; j++) {
    const center = ax.at(female(j));
    const down = ax.dir(female(j));
    const phi = j * 137.508 * DEG + 10 * DEG;
    // The hands below the second, the trade's reference, smaller: the
    // last 0.65 as many fingers, 0.85 as long (judged).
    const lower = Math.max(0, j - 1) / Math.max(1, N - 2);
    const m = Math.max(4, Math.round(fr.fingers * lerp(1, 0.65, lower)));
    const L = fr.length * lerp(1, 0.85, lower) * lerp(0.28, 1, fl.fill);
    const Wd = fr.width * lerp(0.3, 1, fl.fill);
    const own: {
      near: number;
      shape: Vec[];
      fill: string;
      tip: Vec[];
      mid: Vec;
      flower?: Vec[];
    }[] = [];
    for (let row = 0; row < 2; row++) {
      const k = row === 0 ? Math.ceil(m / 2) : Math.floor(m / 2);
      for (let i = 0; i < k; i++) {
        const spread =
          (i / Math.max(1, k - 1) - 0.5) * (row === 0 ? 180 : 160) * DEG;
        const a = phi + spread + (row === 1 ? 8 * DEG : 0);
        const radial: V3 = norm3(
          sub3(
            [libm.cos(a), libm.sin(a), 0],
            scale3(down, dot3([libm.cos(a), libm.sin(a), 0], down)),
          ),
        );
        const foot = add3(
          add3(center, scale3(down, (row - 0.5) * spacing * 0.45)),
          scale3(radial, 3.5 + row * 1),
        );
        const line = fingerLine(
          foot,
          radial,
          fr.stalk,
          L * (row === 0 ? 1 : 0.94),
          fl.upturn,
        );
        const shape = body(w, line, [
          Wd * 0.35,
          Wd * 0.4,
          Wd * 0.85,
          Wd,
          Wd,
          Wd * 0.92,
          Wd * 0.6,
          Wd * 0.3,
        ]);
        const lit = dot3(radial, LIGHT);
        const fill =
          lit > 0.25 ? tones.lit : lit < -0.25 ? tones.shade : tones.base;
        const tipDir = sub3(line.at(-1)!, line.at(-2)!);
        const tipEnd = add3(line.at(-1)!, scale3(norm3(tipDir), 1));
        const tip = [pageOf(w, line.at(-1)!), pageOf(w, tipEnd)];
        // The flower on its tip while it is in flower: the tepals and
        // style over the inferior ovary, the young finger.
        const blooming = 1 - smoothstep(clamp((fl.fill - 0.25) / 0.2));
        const flowerShape =
          blooming > 0
            ? body(
                w,
                [
                  line.at(-1)!,
                  add3(
                    line.at(-1)!,
                    scale3(norm3(tipDir), flower.length * 0.45),
                  ),
                ],
                [Wd * 0.5, Wd * 0.4, Wd * 0.15],
              )
            : undefined;
        own.push({
          near: nearOf(w, line[4]!),
          shape,
          fill,
          tip,
          mid: pageOf(w, line[4]!),
          ...(flowerShape === undefined ? {} : { flower: flowerShape }),
        });
        pts.push(...shape);
        if (flowerShape !== undefined) {
          pts.push(...flowerShape);
        }
      }
    }
    own.sort((a, c) => a.near - c.near);
    const els: Element[] = [];
    const tips: Vec[][] = [];
    const flowers: Vec[][] = [];
    own.forEach((f, i) => {
      const keyed = j === 1 && i === own.length - 2;
      els.push(
        path(lined(f.shape, true), {
          fill: f.fill,
          stroke: edge,
          width: Math.max(0.0015, 0.25 * w.k),
          ...(keyed ? { key: "finger" } : {}),
        }),
      );
      tips.push(f.tip);
      if (f.flower !== undefined) {
        flowers.push(f.flower);
      }
      if (keyed) {
        fingerMid = f.mid;
      }
    });
    els.push(
      path(
        tips.flatMap((t) => lined(t)),
        {
          fill: null,
          stroke: "#4a3424",
          width: Math.max(0.002, 0.9 * w.k),
          cap: "round",
        },
      ),
    );
    if (flowers.length > 0) {
      const blooming = 1 - smoothstep(clamp((fl.fill - 0.25) / 0.2));
      els.push(
        group({ ...(blooming < 1 ? { opacity: blooming } : {}) }, [
          many(flowers, flower.color, "flowers"),
        ]),
      );
      flowerAt ??= flowers[0]![1]!;
    }
    const mid = own.reduce<Vec>(
      (s, f) => [s[0] + f.mid[0] / own.length, s[1] + f.mid[1] / own.length],
      [0, 0],
    );
    if (j === 1) {
      handMid = mid;
    }
    items.push({
      near: nearOf(w, center) + j * 1e-3,
      el: group({ key: j === 1 ? "hand" : `hand${j}` }, els),
    });
  }
  // The neutral flowers: no fruit forms from them; they wither.
  const neutralShown = clamp(opened - N, 0, NEUTRAL);
  if (neutralShown > 0) {
    const shapes: Vec[][] = [];
    for (let j = 0; j < Math.floor(neutralShown + 1e-9); j++) {
      const center = ax.at(neutralAt(j));
      const down = ax.dir(neutralAt(j));
      for (let i = 0; i < 7; i++) {
        const a = (j * 137.508 + (i - 3) * 22) * DEG + 30 * DEG;
        const radial = norm3(
          sub3(
            [libm.cos(a), libm.sin(a), 0],
            scale3(down, dot3([libm.cos(a), libm.sin(a), 0], down)),
          ),
        );
        const foot = add3(center, scale3(radial, 1.8));
        const tipEnd = add3(
          foot,
          add3(
            scale3(radial, flower.length * 0.55),
            scale3(down, flower.length * 0.5),
          ),
        );
        shapes.push(body(w, [foot, tipEnd], [1.0, 0.7, 0.3]));
      }
    }
    if (shapes.length > 0) {
      items.push({
        near: nearOf(w, ax.at(neutralAt(0))),
        el: many(shapes, mix(flower.color, "#9b7b52", 0.55), "neutralFlowers"),
      });
      for (const s of shapes) {
        pts.push(...s);
      }
      anchors["neutralFlowers"] =
        shapes[shapes.length - 4]?.[1] ?? shapes[0]![1]!;
    }
  }
  // The bud at the end: the whole inflorescence while it comes out, the
  // male bud once the female hands are open (judged: half again as long
  // before, holding the hands).
  const budScale = lerp(1.5, 1, clamp(shownNodes / N));
  const Lb = flower.bud * budScale * lerp(0.6, 1, fl.out);
  const Wb = flower.budWidth * budScale * lerp(0.6, 1, fl.out);
  const budTop = ax.at(budAt);
  const budDir = ax.dir(budAt);
  const budLine: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    budLine.push(add3(budTop, scale3(budDir, (Lb * i) / 8)));
  }
  const budShape = body(w, budLine, [
    Wb * 0.5,
    Wb * 0.85,
    Wb,
    Wb * 0.95,
    Wb * 0.8,
    Wb * 0.55,
    Wb * 0.3,
    0.05,
  ]);
  const bt = tonesOf(flower.bractColor);
  const budEls: Element[] = [filled(budShape, bt.base)];
  // Its bracts' edges, imbricate down it, and its lit side.
  const edges: Vec[][] = [];
  for (let i = 1; i <= 3; i++) {
    const s = 0.18 + i * 0.18;
    const c = budLine[Math.round(s * 8)]!;
    const hw = Wb * 0.45;
    edges.push(
      body(
        w,
        [
          add3(c, [-hw, 0, 0]),
          add3(c, [0, 0, -Wb * 0.18]),
          add3(c, [hw, 0, 0]),
        ],
        [0.1, 0.1, 0.1],
      ),
    );
  }
  budEls.push(many(edges, bt.shade));
  budEls.push(
    filled(
      body(
        w,
        budLine.slice(1, 6).map((p) => add3(p, [-Wb * 0.2, 0, 0])),
        [Wb * 0.15, Wb * 0.25, Wb * 0.2],
      ),
      bt.lit,
      { opacity: 0.55 },
    ),
  );
  items.push({
    near: nearOf(w, budLine[4]!),
    el: group({ key: "maleBud" }, budEls),
  });
  pts.push(...budShape);
  anchors["maleBud"] = pageOf(w, budLine[5]!);
  // The bracts: the one over the next node lifting, those just lifted
  // falling (judged: each lifts over a node's opening and falls over
  // the next's).
  const bracts: { near: number; el: Element; at: Vec }[] = [];
  const lifting: number[] = [];
  for (
    let j = Math.max(0, Math.floor(opened) - 1);
    j <= Math.floor(opened);
    j++
  ) {
    if (j < N + NEUTRAL && fl.bend >= 1) {
      lifting.push(j);
    }
  }
  if (fl.male > 0.02 && fl.male < 0.98) {
    lifting.push(N + NEUTRAL);
  }
  for (const j of lifting) {
    const lift = j >= N + NEUTRAL ? 0.7 : clamp(opened - j + 0.6);
    const fall = j >= N + NEUTRAL ? 0 : clamp(opened - j - 0.6);
    if (lift <= 0 || fall >= 1) {
      continue;
    }
    const d = j >= N + NEUTRAL ? budAt : j >= N ? neutralAt(j - N) : female(j);
    const node = ax.at(d);
    const down = ax.dir(d);
    const a = (j * 137.508 + 10) * DEG;
    const radial = norm3(
      sub3(
        [libm.cos(a), libm.sin(a), 0],
        scale3(down, dot3([libm.cos(a), libm.sin(a), 0], down)),
      ),
    );
    const around = norm3(cross3(down, radial));
    const ang = lift * 115 * DEG;
    const dir = norm3(
      add3(scale3(down, libm.cos(ang)), scale3(radial, libm.sin(ang))),
    );
    const Lr = spacing * 3 * (j >= N ? 0.8 : 1);
    const foot = add3(add3(node, scale3(radial, Wb * 0.3)), [0, 0, -fall * 30]);
    const outline: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const s = i / 8;
      const hw =
        Lr *
        0.3 *
        libm.pow(Math.max(0, libm.sin(Math.PI * Math.min(1, s * 1.15))), 0.7);
      outline.push(add3(add3(foot, scale3(dir, Lr * s)), scale3(around, hw)));
    }
    for (let i = 8; i >= 0; i--) {
      const s = i / 8;
      const hw =
        Lr *
        0.3 *
        libm.pow(Math.max(0, libm.sin(Math.PI * Math.min(1, s * 1.15))), 0.7);
      outline.push(add3(add3(foot, scale3(dir, Lr * s)), scale3(around, -hw)));
    }
    // Its inner face, red, turned to the axis while it is closed.
    const inner = norm3(cross3(around, dir));
    const shows = dot3(inner, w.look.v) > 0;
    const page = outline.map((p) => pageOf(w, p));
    const color = shows ? flower.bractInnerColor : flower.bractColor;
    bracts.push({
      near: nearOf(w, add3(foot, scale3(dir, Lr * 0.5))),
      el: filled(page, color, fall > 0 ? { opacity: 1 - fall } : {}),
      at: pageOf(w, add3(foot, scale3(dir, Lr * 0.5))),
    });
    pts.push(...page);
  }
  if (bracts.length > 0) {
    const shown = bracts[0]!;
    items.push({
      near: Math.max(...bracts.map((x) => x.near)),
      el: group(
        { key: "bracts" },
        bracts.sort((a, c) => a.near - c.near).map((x) => x.el),
      ),
    });
    anchors["bracts"] = shown.at;
  }
  items.sort((a, c) => a.near - c.near);
  const els: Element[] = [
    group({ key: "bunch" }, [...behind, ...items.map((x) => x.el)]),
  ];
  if (handMid !== undefined) {
    anchors["hand"] = handMid;
    anchors["bunch"] = pageOf(w, ax.at(female(Math.floor(handsShown / 2))));
    anchors["fruit"] = handMid;
  }
  if (fingerMid !== undefined) {
    anchors["finger"] = fingerMid;
  }
  if (flowerAt !== undefined) {
    anchors["flower"] = flowerAt;
  }
  return {
    els,
    pts,
    anchors,
    near: nearOf(w, ax.at(female(Math.floor(N / 2)))),
  };
}

/**
 * A finger's midline: from its foot on the hand's cushion, out along its
 * stalk (pedicel), then its body, pointing down and out while young and
 * turning up, away from the ground, as it grows (negatively geotropic),
 * its tip curving up most.
 */
function fingerLine(
  foot: V3,
  radial: V3,
  stalk: number,
  L: number,
  upturn: number,
): V3[] {
  const th0 = lerp(135, 112, upturn) * DEG;
  const bend = lerp(10, 50, upturn) * DEG;
  const dirAt = (th: number): V3 =>
    add3(scale3(radial, libm.sin(th)), scale3(UP, libm.cos(th)));
  const out: V3[] = [foot];
  let at = add3(foot, scale3(dirAt(th0), stalk));
  out.push(at);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const th = th0 - bend * ((i + 0.5) / n);
    at = add3(at, scale3(dirAt(th), L / n));
    out.push(at);
  }
  return out;
}
