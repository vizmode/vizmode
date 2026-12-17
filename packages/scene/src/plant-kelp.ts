/**
 * A kelp (plant.ts, `form: "kelp"`): a brown alga (Phaeophyceae, a
 * stramenopile), not a plant. Plant draws it because a catalog files
 * the seaweeds with the plants, and nothing of it is named as a plant's
 * part: it has no roots, stem, leaves, flowers, fruit or seeds.
 *
 * Its holdfast, a cone of branching haptera, grips a rocky bottom under
 * water as deep as the kelp's `size`. From it a short primary stipe
 * forks near its base (its dichotomies) into fronds. Each frond is a
 * stipe carrying blades at intervals, each blade joined to the stipe by
 * its gas bladder (pneumatocyst), or, in a kelp whose bladder is one
 * terminal bulb, its blades streaming in clusters from that bulb, the
 * stipe solid below and hollow at its top, widening into the bulb, and
 * the sori on the blades themselves (`bulbFrond`). A frond grows at
 * its tip, where an apical scimitar blade splits off new blades; it
 * rises through the water and, reaching the surface, trails along it,
 * the fronds together a canopy. Sporophylls near the base bear sori.
 *
 * `grow` 0 to 3 is its microscopic life, drawn in the lens: zoospores
 * swimming (0) and settling into male and female gametophytes (1), an
 * egg fertilized on the female (2), and the young sporophyte, a blade
 * on a tiny holdfast (3). Then the sporophyte grows: its first fronds
 * reach the surface at 4 and trail along it as a canopy by 5, the
 * sporophylls grown at its base and their sori ripe by 5; at 6 every
 * frond is up.
 * `sway` is the swell's surge, swinging the fronds and the canopy.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { PondSize } from "./plant-aquatic.ts";
import { block, top, WATER } from "./plant-aquatic.ts";
import type { View } from "./plant-geom.ts";
import { hashed, lined, oval, pageOf, TAU, viewOf } from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import type { PlantBuild, PlantState, Thallus } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, norm3, scale3, sub3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

const UP: V3 = [0, 0, 1];

/** The rock the holdfast grips, its face and its top (judged colors, a dark grey under the water). */
export const ROCK = "#5e564d";
export const ROCK_TOP = "#6e655a";

/**
 * How far the swell's surge swings the fronds at the surface, a share
 * of the depth (judged: some 1.5 m at 15 m, a swell's orbit near the
 * surface; less with depth, none at the rock).
 */
const SURGE = 0.1;

/** The first frond starts at stage 3; the last of a grown kelp's starts by this one (judged). */
const LAST_START = 4.6;

/** How far a frond lengthens a stage: the depth, so the first reaches the surface at 4 (judged, its pace through the stages). */
const PACE = 1;

/** The share of a grown holdfast at a stage: small at the first frond, full by 6 (judged). */
export const holdfastAt = (g: number): number =>
  lerp(0.15, 1, smoothstep(clamp((g - 3) / 3)));

/** A stage's share of the kelp's height (its depth): nothing to see before its first frond. */
export const kelpHeightAt = (g: number): number =>
  g <= 3 ? 0 : clamp((g - 3) * PACE);

// ----- The basal stipes -------------------------------------------------------------------

/** A stretch of stipe near the base: the primary stipe and its forks. */
export interface Fork {
  readonly from: V3;
  readonly to: V3;
  /** Its radius, cm. */
  readonly r: number;
  readonly level: number;
}

/**
 * The primary stipe and its dichotomies: the primary rising from the
 * holdfast's top, then forking `dichotomies` times, each pair spreading
 * in a plane turned a right angle from its parent's, the arms shorter
 * at each fork (Brandt: the primary under 13 cm, its first arms 5 to
 * 10 cm; each later arm 0.85 of the one before, judged). `grown` scales
 * it with the holdfast. The forks' tips are where the fronds rise from.
 */
export function basalForks(
  t: Thallus,
  grown: number,
): { forks: Fork[]; tips: V3[] } {
  const H = t.holdfastHeight * grown;
  const r0 = t.stipe * 0.8;
  const forks: Fork[] = [];
  const start: V3 = [0, 0, H * 0.85];
  const end: V3 = [0, 0, H + t.primary * grown];
  forks.push({ from: start, to: end, r: r0, level: 0 });
  let tips: { at: V3; dir: V3; side: V3 }[] = [
    { at: end, dir: UP, side: [1, 0, 0] },
  ];
  let len = t.primary * 0.6 * grown;
  for (let l = 1; l <= t.dichotomies; l++) {
    const next: typeof tips = [];
    for (const tip of tips) {
      // Each fork's plane is turned a right angle from its parent's.
      const side = norm3(cross3(tip.dir, tip.side));
      for (const s of [-1, 1]) {
        const dir = norm3(
          add3(scale3(tip.dir, 0.82), scale3(side, s * 0.57 * (1 - l * 0.08))),
        );
        const lifted = norm3(add3(dir, scale3(UP, 0.25)));
        const to = add3(tip.at, scale3(lifted, len));
        forks.push({
          from: tip.at,
          to,
          r: r0 * (1 - l * 0.12),
          level: l,
        });
        next.push({ at: to, dir: lifted, side });
      }
    }
    tips = next;
    len *= 0.85;
  }
  return { forks, tips: tips.map((x) => x.at) };
}

// ----- Fronds -----------------------------------------------------------------------------

/** A frond's course, fixed as it grows: it lengthens along it from its base. */
export interface FrondSlot {
  readonly i: number;
  /** The stage it starts growing. */
  readonly start: number;
  /** Its course, rising then trailing along the surface, cm; its length to each point. */
  readonly path: readonly V3[];
  readonly at: readonly number[];
  /** Its length to where it reaches the surface, and grown. */
  readonly rise: number;
  readonly full: number;
  /** Its share of the surge, a little more or less than its neighbors'. */
  readonly sway: number;
  /** Where it is in the surge's cycle, radians: each frond swings in its own. */
  readonly phase: number;
  /** Which way it trails at the surface, radians round the vertical. */
  readonly trail: number;
}

/** A cubic curve's point at `u`. */
function cubic(p0: V3, p1: V3, p2: V3, p3: V3, u: number): V3 {
  const v = 1 - u;
  const a = v * v * v;
  const b = 3 * v * v * u;
  const c = 3 * v * u * u;
  const d = u * u * u;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
    a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2],
  ];
}

/**
 * How far the fronds fan out from the holdfast: where they reach the
 * surface, across the view, a share of the depth either side (judged,
 * unmeasured: a kelp's fronds part at its dichotomies and rise apart).
 * At 0.45 the 16 fronds of a kelp in 15 m of water reach the surface
 * 84 cm apart, and are at least a blade's 60 cm apart across the view
 * from a third of the way up, so each frond and its blades can be told
 * from the next.
 */
const SPREAD = 0.45;

/**
 * The fronds of a grown kelp, each from a tip of the dichotomies: it
 * leans out from the forks, rising apart from the others, buoyed by its
 * bladders, to reach the surface at its own place across the fan
 * (SPREAD), its places shuffled so that fronds starting together rise
 * apart; then it turns to lie along the surface, outward from the fan,
 * for up to `canopy` (judged: 45 to 100% of it, the fronds' lengths
 * differing). Their starts spread from stage 3 to LAST_START; each
 * swings in the surge in its own phase.
 */
export function frondsOf(b: PlantBuild): FrondSlot[] {
  const t = b.thallus;
  const depth = b.size;
  const { tips } = basalForks(t, 1);
  const n = t.fronds;
  // Each frond's place across the fan, by a shuffled order.
  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, c) => hashed(a, 2) - hashed(c, 2),
  );
  const rank: number[] = [];
  order.forEach((i, r) => {
    rank[i] = r;
  });
  const out: FrondSlot[] = [];
  for (let i = 0; i < n; i++) {
    const x = n > 1 ? ((rank[i]! + 0.5) / n) * 2 - 1 : 0;
    const sx = depth * SPREAD * x;
    const sy = depth * 0.08 * (hashed(i, 1) - 0.5);
    // It lies along the surface away from the fan's middle, turned up
    // to 35° toward or away from the eye (judged), so the canopy spreads
    // over the water and its fronds lie apart on it.
    const out0 = x === 0 ? (hashed(i, 6) < 0.5 ? -1 : 1) : Math.sign(x);
    const turn = (hashed(i, 3) - 0.5) * 1.2;
    const trail = (out0 > 0 ? 0 : Math.PI) + turn;
    const base = nearestTip(tips, sx, sy);
    const s: V3 = [sx, sy, depth];
    const d: V3 = [libm.cos(trail), libm.sin(trail), 0];
    const across: V3 = [-d[1], d[0], 0];
    const p1: V3 = [
      base[0] + (sx - base[0]) * 1.1,
      base[1] + (sy - base[1]) * 1.1,
      base[2] + (depth - base[2]) * 0.12,
    ];
    // It bends over into the surface the less, the nearer the fan's
    // middle, where its neighbor turns the other way, so the two
    // never cross.
    const over = depth * 0.06 * Math.abs(x);
    const p2: V3 = [s[0] - d[0] * over, s[1] - d[1] * over, depth * 0.9];
    const path: V3[] = [];
    for (let q = 0; q <= 28; q++) {
      path.push(cubic(base, p1, p2, s, q / 28));
    }
    const canopy = t.canopy * (0.45 + 0.55 * hashed(i, 4));
    // A kelp whose stipe ends at the surface, in its bulb, trails none.
    const steps =
      canopy > 0 ? Math.max(2, Math.ceil(canopy / (depth * 0.03))) : 0;
    for (let q = 1; q <= steps; q++) {
      const along = (canopy * q) / steps;
      const wave = libm.sin(along / Math.max(1, t.canopy * 0.35) + i) * 0.03;
      path.push(
        add3(add3(s, scale3(d, along)), scale3(across, wave * t.canopy)),
      );
    }
    const at: number[] = [0];
    for (let q = 1; q < path.length; q++) {
      const [a, z] = [path[q - 1]!, path[q]!];
      at.push(at[q - 1]! + Math.hypot(z[0] - a[0], z[1] - a[1], z[2] - a[2]));
    }
    const u = n > 1 ? i / (n - 1) : 0;
    out.push({
      i,
      start: 3 + (LAST_START - 3) * u * Math.sqrt(u),
      path,
      at,
      rise: at[28]!,
      full: at.at(-1)!,
      sway: 0.85 + 0.3 * hashed(i, 5),
      phase: TAU * hashed(i, 8),
      trail,
    });
  }
  return out;
}

/** The dichotomies' tip nearest a frond's place across the fan, that it rises from. */
function nearestTip(tips: readonly V3[], x: number, y: number): V3 {
  let best = tips[0]!;
  let far = Infinity;
  for (const p of tips) {
    const a = libm.atan2(p[1], p[0]);
    const c = libm.atan2(y, x);
    const off = Math.abs(libm.atan2(libm.sin(a - c), libm.cos(a - c)));
    if (off < far) {
      far = off;
      best = p;
    }
  }
  return best;
}

/**
 * A frond's swing in the surge, in its own phase: the sway's swing
 * moved on by the frond's phase, less where that phase stands at rest,
 * so every frond stands at rest where it grew. Halved, it stays within
 * the sway's own reach either way.
 */
export const swingOf = (st: PlantState, f: FrondSlot): number =>
  0.5 * (st.bend * libm.cos(f.phase) + st.swing * libm.sin(f.phase));

/** A frond's grown length at a stage. */
export const frondLength = (b: PlantBuild, f: FrondSlot, g: number): number =>
  clamp((g - f.start) * PACE * b.size, 0, f.full);

/** The point a length `s` along a frond, and its direction there. */
export function along(f: FrondSlot, s: number): { p: V3; d: V3 } {
  const { path: pts, at } = f;
  let lo = 0;
  let hi = at.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (at[mid]! <= s) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const a = pts[lo]!;
  const z = pts[hi]!;
  const span = at[hi]! - at[lo]!;
  const u = span > 0 ? clamp((s - at[lo]!) / span) : 0;
  return {
    p: [lerp(a[0], z[0], u), lerp(a[1], z[1], u), lerp(a[2], z[2], u)],
    d: norm3(sub3(z, a)),
  };
}

/** The surge's swing of a point, along x, by its height. */
function surged(p: V3, depth: number, bend: number, share: number): V3 {
  const h = clamp(p[2] / depth);
  return [p[0] + SURGE * depth * bend * share * h * Math.sqrt(h), p[1], p[2]];
}

// ----- Blades -----------------------------------------------------------------------------

/** A blade's outline across its length: along it, and its half width, a lanceolate blade's. */
const BLADE: readonly (readonly [number, number])[] = [
  [0, 0.15],
  [0.4, 1],
  [1, 0],
  [0.4, -1],
  [0, -0.15],
];

/** A blade's outline on the page: from `o`, along `u`, its width across `w`. */
export function bladeOn(
  w: View,
  o: V3,
  u: V3,
  across: V3,
  length: number,
  half: number,
): Vec[] {
  return BLADE.map(([a, c]) =>
    pageOf(w, add3(add3(o, scale3(u, a * length)), scale3(across, c * half))),
  );
}

/** A bladder on the page, pear-shaped: narrow where it leaves the stipe, round under its blade. */
export function bladderOn(
  w: View,
  o: V3,
  u: V3,
  across: V3,
  length: number,
  half: number,
): Vec[] {
  const pts: (readonly [number, number])[] = [
    [0, 0],
    [0.65, 1],
    [1, 0],
    [0.65, -1],
  ];
  return pts.map(([a, c]) =>
    pageOf(w, add3(add3(o, scale3(u, a * length)), scale3(across, c * half))),
  );
}

/**
 * An apical scimitar blade at a frond's tip: curved to one side like
 * a scimitar, its outer margin whole, its inner margin where the new
 * blades split off.
 */
export function scimitarOn(
  w: View,
  o: V3,
  d: V3,
  side: V3,
  across: V3,
  length: number,
  width: number,
): Vec[] {
  const outer: Vec[] = [];
  const inner: Vec[] = [];
  for (let q = 0; q <= 8; q++) {
    const u = q / 8;
    const c = add3(
      add3(o, scale3(d, length * u)),
      scale3(side, length * 0.3 * u * u),
    );
    const half = width * 0.5 * Math.sqrt(libm.sin(Math.PI * clamp(u, 0, 1)));
    outer.push(pageOf(w, add3(c, scale3(across, half))));
    inner.push(pageOf(w, add3(c, scale3(across, -half))));
  }
  return [...outer, ...inner.reverse()];
}

/** The blades a frond carries: where along it, and how grown. */
export function bladesOf(
  t: Thallus,
  length: number,
): { s: number; j: number; grown: number; bladder: number }[] {
  const out: { s: number; j: number; grown: number; bladder: number }[] = [];
  const first = t.stipe * 40;
  for (let j = 0; ; j++) {
    const s = first + j * t.spacing;
    if (s > length - t.apex * 0.5) {
      break;
    }
    // The blades nearest the tip are young; the last metre or so of a
    // frond has no working bladders (Brandt: 0.6 to 1.2 m); the lowest
    // two have none (North).
    const grown = smoothstep(clamp((length - s) / (t.apex * 4)));
    const bladder =
      j < 2 ? 0 : smoothstep(clamp((length - s - 60) / 100)) * 0.85 + 0.15;
    out.push({ s, j, grown, bladder });
  }
  return out;
}

// ----- The whole kelp ---------------------------------------------------------------------

/** The water's measures, cm: half its width and depth front to back, and the rock under it. */
export function seaOf(b: PlantBuild): PondSize {
  const t = b.thallus;
  let x = t.holdfast;
  let y = t.holdfast;
  for (const f of frondsOf(b)) {
    for (const p of f.path) {
      x = Math.max(x, Math.abs(p[0]));
      y = Math.max(y, Math.abs(p[1]));
    }
  }
  const reach = t.blade * 0.8 + SURGE * b.size * 1.15;
  return {
    x: (x + reach) * 1.04,
    y: (y + t.blade * 0.8) * 1.04,
    mud: Math.max(t.holdfastHeight * 0.9, b.size * 0.025),
  };
}

/** The holdfast: a cone of haptera on the rock, its outline and its haptera's lines. */
function holdfastOn(
  w: View,
  t: Thallus,
  grown: number,
): { body: Vec[]; haptera: Vec[][] } {
  const R = (t.holdfast / 2) * grown;
  const H = t.holdfastHeight * grown;
  const r = (z: number): number => R * Math.sqrt(clamp(1 - z / H)) * 0.96;
  const right: Vec[] = [];
  const left: Vec[] = [];
  for (let q = 0; q <= 8; q++) {
    const z = (H * q) / 8;
    right.push(pageOf(w, [r(z), 0, z]));
    left.push(pageOf(w, [-r(z), 0, z]));
  }
  const front: Vec[] = [];
  for (let q = 0; q <= 16; q++) {
    const a = Math.PI + (Math.PI * q) / 16;
    front.push(pageOf(w, [libm.cos(a) * R, libm.sin(a) * R, 0]));
  }
  const body = [...front, ...right.slice(1), ...left.reverse().slice(1)];
  // Haptera on its front face, each running down from near the top and
  // out onto the rock, forking once.
  const haptera: Vec[][] = [];
  for (let h = 0; h < 11; h++) {
    const a = Math.PI * (1.08 + (0.84 * h) / 10);
    const z0 = H * (0.55 + 0.35 * hashed(h, 7));
    const line: Vec[] = [];
    for (let q = 0; q <= 6; q++) {
      const z = z0 * (1 - q / 6);
      const rr = r(z) * 1.01;
      line.push(pageOf(w, [libm.cos(a) * rr, libm.sin(a) * rr, z]));
    }
    const out = R * (0.18 + 0.12 * hashed(h, 8));
    const foot = pageOf(w, [
      libm.cos(a) * (R + out),
      libm.sin(a) * (R + out),
      0,
    ]);
    line.push(foot);
    haptera.push(line);
    const a2 = a + (hashed(h, 9) - 0.5) * 0.5;
    haptera.push([
      line[5]!,
      pageOf(w, [
        libm.cos(a2) * (R + out * 0.8),
        libm.sin(a2) * (R + out * 0.8),
        0,
      ]),
    ]);
  }
  return { body, haptera };
}

/** A sporophyll's place at the base: from a low fork, outward and up. */
export function sporophyllsOf(
  t: Thallus,
  grown: number,
): { from: V3; u: V3; across: V3 }[] {
  const { forks } = basalForks(t, grown);
  const low = forks.filter((f) => f.level === 1 || f.level === 2);
  const out: { from: V3; u: V3; across: V3 }[] = [];
  for (let j = 0; j < t.sporophylls; j++) {
    const f = low[j % low.length]!;
    const a = j * 2.39996 + 0.7;
    const o: V3 = [libm.cos(a), libm.sin(a), 0];
    const u = norm3(add3(scale3(o, 0.75), scale3(UP, 0.66)));
    out.push({
      from: f.to,
      u,
      across: norm3(cross3(u, UP)),
    });
  }
  return out;
}

/**
 * The whole kelp: the rock and its holdfast, the water and its fronds
 * through it, the canopy on the surface.
 */
export function drawKelp(b: PlantBuild, st: PlantState): Whole {
  const w = viewOf(b);
  const t = b.thallus;
  const k = w.k;
  const g = st.grow;
  const depth = b.size;
  const sea = seaOf(b);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The rock.
  const rock = block(w, sea, -sea.mud, 0);
  els.push(
    group({ key: "rock" }, [
      filled(rock, ROCK),
      filled(top(w, sea, 0), ROCK_TOP),
    ]),
  );
  anchors["rock"] = pageOf(w, [sea.x * 0.7, -sea.y, -sea.mud * 0.5]);
  const shown = g > 3;
  const hold = holdfastAt(g);
  const thin = 0.004;
  const tones = tonesOf(t.holdfastColor);
  const under: Element[] = [];
  const on: Element[] = [];
  if (shown) {
    const hf = holdfastOn(w, t, hold);
    under.push(filled(hf.body, t.holdfastColor, { key: "holdfast" }));
    under.push(
      path(
        hf.haptera.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: tones.lit,
          width: Math.max(t.haptera * k, thin * 0.6),
          cap: "round",
          join: "round",
          key: "haptera",
        },
      ),
    );
    anchors["holdfast"] = pageOf(w, [
      0,
      -t.holdfast * 0.25 * hold,
      t.holdfastHeight * 0.35 * hold,
    ]);
    anchors["haptera"] = pageOf(w, [
      -t.holdfast * 0.45 * hold,
      -t.holdfast * 0.3 * hold,
      t.holdfastHeight * 0.08 * hold,
    ]);
    // The primary stipe and its forks, stubby at this scale.
    const { forks } = basalForks(t, hold);
    under.push(
      path(
        forks.flatMap((f) => lined([pageOf(w, f.from), pageOf(w, f.to)])),
        {
          fill: null,
          stroke: t.stipeColor,
          width: Math.max(t.stipe * 1.4 * k, thin),
          cap: "round",
        },
      ),
    );
  }
  // The sporophylls, grown from 4.4 to 5, their sori darkening from
  // 4.7 to ripe at 5 (judged: fertile once grown).
  const fertile = smoothstep(clamp((g - 4.4) / 0.6));
  if (fertile > 0 && t.sporophylls > 0) {
    const leaves: Vec[][] = [];
    const sori: Vec[][] = [];
    for (const s of sporophyllsOf(t, hold)) {
      const len = t.sporophyll * fertile;
      leaves.push(
        bladeOn(w, s.from, s.u, s.across, len, t.sporophyllWidth * 0.5),
      );
      const ripe = smoothstep(clamp((g - 4.7) / 0.3));
      if (ripe > 0) {
        sori.push(
          bladeOn(
            w,
            add3(s.from, scale3(s.u, len * 0.25)),
            s.u,
            s.across,
            len * 0.55 * ripe,
            t.sporophyllWidth * 0.3,
          ),
        );
      }
    }
    under.push(
      path(
        leaves.flatMap((l) => lined(l, true)),
        { fill: mix(t.color, t.shade, 0.35), stroke: null, key: "sporophylls" },
      ),
    );
    if (sori.length > 0) {
      under.push(
        path(
          sori.flatMap((l) => lined(l, true)),
          { fill: t.soriColor, stroke: null, key: "sori" },
        ),
      );
    }
    const s0 = sporophyllsOf(t, hold)[0]!;
    anchors["sporophylls"] = pageOf(
      w,
      add3(s0.from, scale3(s0.u, t.sporophyll * fertile * 0.7)),
    );
  }
  // The fronds: under the water, then on its surface.
  const stipesUnder: Vec[][] = [];
  const stipesOn: Vec[][] = [];
  const lit: Vec[][] = [];
  const shade: Vec[][] = [];
  const litOn: Vec[][] = [];
  const shadeOn: Vec[][] = [];
  const bladders: Vec[][] = [];
  const bladdersOn: Vec[][] = [];
  const apices: Vec[][] = [];
  const apicesOn: Vec[][] = [];
  const term: BulbParts = {
    stipes: [],
    hollows: [],
    bulbs: [],
    lights: [],
    lit: [],
    shade: [],
    sori: [],
    surfaced: false,
    anchors: {},
  };
  const fronds = frondsOf(b);
  const canopyColor = mix(t.color, t.stipeColor, 0.3);
  let longest: { f: FrondSlot; L: number } | undefined;
  let growing: { f: FrondSlot; L: number } | undefined;
  for (const f of fronds) {
    const L = frondLength(b, f, g);
    if (L <= 0) {
      continue;
    }
    if (longest === undefined || L > longest.L) {
      longest = { f, L };
    }
    if (L < f.full && (growing === undefined || L > growing.L)) {
      growing = { f, L };
    }
    if (t.bladder === "terminal") {
      bulbFrond(w, b, st, f, L, term);
      continue;
    }
    const moved = (p: V3): V3 => surged(p, depth, swingOf(st, f), f.sway);
    // Its stipe, split where it reaches the surface.
    const below: Vec[] = [];
    const above: Vec[] = [];
    for (let q = 0; q < f.path.length && f.at[q]! < L; q++) {
      (f.at[q]! <= f.rise ? below : above).push(pageOf(w, moved(f.path[q]!)));
    }
    const end = along(f, L);
    const tip = pageOf(w, moved(end.p));
    if (L <= f.rise) {
      below.push(tip);
    } else {
      if (below.length > 0) {
        above.unshift(below.at(-1)!);
      }
      above.push(tip);
    }
    if (below.length > 1) {
      stipesUnder.push(below);
    }
    if (above.length > 1) {
      stipesOn.push(above);
    }
    // Its blades.
    const blades = bladesOf(t, L).map((x) => ({ ...x, at: x.s }));
    for (const bl of blades) {
      const here = along(f, bl.at);
      const p = moved(here.p);
      const surface = bl.at > f.rise;
      const side = bl.j % 2 === 0 ? 1 : -1;
      let u: V3;
      let across: V3;
      if (surface) {
        const q = norm3(cross3(UP, here.d));
        // Trailing with the frond from its floating stipe, hanging a
        // little into the water under it, so a canopy frond reads as a
        // ribbon of blades along the surface, not a hairline (judged).
        u = norm3([
          here.d[0] * 0.8 + q[0] * side * 0.2,
          here.d[1] * 0.8 + q[1] * side * 0.2,
          -0.55,
        ]);
        across = norm3(cross3(u, q));
      } else {
        const phi = bl.j * 2.39996 + f.i;
        const o: V3 = [libm.cos(phi), libm.sin(phi), 0];
        u = norm3(
          add3(
            add3(scale3(o, 0.55), scale3(UP, 0.8)),
            add3(scale3(here.d, 0.25), [swingOf(st, f) * 0.25 * f.sway, 0, 0]),
          ),
        );
        const flat = cross3(u, UP);
        const n = Math.hypot(flat[0], flat[1], flat[2]);
        across = n < 1e-6 ? [1, 0, 0] : scale3(flat, 1 / n);
        // Turned about its own length, some blades are seen narrower.
        across = scale3(across, 0.35 + 0.65 * Math.abs(libm.cos(phi * 1.7)));
      }
      const lift: V3 = surface ? [p[0], p[1], depth + 0.5] : p;
      const bl0 = t.bladder === "each" ? t.bladderLength * bl.bladder : 1;
      if (t.bladder === "each" && bl.bladder > 0) {
        (surface ? bladdersOn : bladders).push(
          bladderOn(w, lift, u, across, bl0, (t.bladderWidth / 2) * bl.bladder),
        );
      }
      const len = t.blade * lerp(0.25, 1, bl.grown);
      const outline = bladeOn(
        w,
        add3(lift, scale3(u, bl0)),
        u,
        across,
        len,
        (t.bladeWidth / 2) * lerp(0.3, 1, bl.grown),
      );
      const isLit = hashed(bl.j, f.i + 11) < 0.55;
      (surface ? (isLit ? litOn : shadeOn) : isLit ? lit : shade).push(outline);
    }
    // The apical scimitar blade, on a frond still growing.
    if (L < f.full) {
      const grownA = smoothstep(clamp(L / (t.apex * 2)));
      const d = end.d;
      const flatSide = cross3(d, UP);
      const n = Math.hypot(flatSide[0], flatSide[1], flatSide[2]);
      const side: V3 = n < 1e-6 ? [1, 0, 0] : scale3(flatSide, 1 / n);
      const across = L > f.rise ? norm3(cross3(UP, d)) : side;
      const lift = L > f.rise ? add3(end.p, [0, 0, 0.5]) : end.p;
      (L > f.rise ? apicesOn : apices).push(
        scimitarOn(
          w,
          surged(lift, depth, swingOf(st, f), f.sway),
          d,
          side,
          across,
          t.apex * grownA,
          t.bladeWidth * 0.8 * grownA,
        ),
      );
    }
  }
  const stipeWidth = Math.max(t.stipe * k, thin);
  const lines = (ls: Vec[][]): ReturnType<typeof lined>[] =>
    ls.map((l) => lined(l));
  const shapes = (ls: Vec[][]) => ls.flatMap((l) => lined(l, true));
  if (stipesUnder.length > 0) {
    under.push(
      path(lines(stipesUnder).flat(), {
        fill: null,
        stroke: t.stipeColor,
        width: stipeWidth,
        cap: "round",
        join: "round",
        key: "stipes",
      }),
    );
  }
  if (lit.length + shade.length > 0) {
    under.push(
      group({ key: "blades" }, [
        path(shapes(shade), { fill: t.shade, stroke: null }),
        path(shapes(lit), { fill: t.color, stroke: null }),
      ]),
    );
  }
  if (bladders.length > 0) {
    under.push(
      path(shapes(bladders), {
        fill: t.stipeColor,
        stroke: null,
        key: "pneumatocysts",
      }),
    );
  }
  if (apices.length + apicesOn.length > 0) {
    // Drawn with the canopy where any is on it, as one part.
    const where = apicesOn.length > 0 ? on : under;
    where.push(
      path(shapes([...apices, ...apicesOn]), {
        fill: mix(t.color, t.stipeColor, 0.45),
        stroke: null,
        key: "apicalBlade",
      }),
    );
  }
  if (stipesOn.length + litOn.length + shadeOn.length > 0) {
    on.unshift(
      group({ key: "canopy" }, [
        path(lines(stipesOn).flat(), {
          fill: null,
          stroke: t.stipeColor,
          width: stipeWidth,
          cap: "round",
          join: "round",
        }),
        path(shapes(shadeOn), {
          fill: toned(canopyColor, -0.08),
          stroke: null,
        }),
        path(shapes(litOn), { fill: canopyColor, stroke: null }),
        path(shapes(bladdersOn), { fill: t.stipeColor, stroke: null }),
      ]),
    );
  }
  if (t.bladder === "terminal") {
    emitBulbFronds(t, k, term, under, on);
    Object.assign(anchors, term.anchors);
  }
  // The water over the rock, clear; its surface the canopy lies on.
  const water = block(w, sea, 0, depth);
  const surface = top(w, sea, depth);
  els.push(...under);
  els.push(
    filled(water, WATER, { key: "water", opacity: 0.12 }),
    filled(surface, toned(WATER, 0.1), { key: "waterSurface", opacity: 0.14 }),
    stroked([surface[0]!, surface[1]!], toned(WATER, 0.1), depth * k * 0.004, {
      opacity: 0.8,
    }),
  );
  els.push(...on);
  anchors["water"] = pageOf(w, [sea.x * 0.8, -sea.y, depth * 0.6]);
  anchors["surface"] = pageOf(w, [-sea.x * 0.85, 0, depth]);
  if (longest !== undefined) {
    const { f, L } = longest;
    const moved = (p: V3): V3 => surged(p, depth, swingOf(st, f), f.sway);
    anchors["stipe"] = pageOf(w, moved(along(f, Math.min(L, f.rise) * 0.4).p));
    if (t.bladder === "each") {
      anchors["fronds"] = pageOf(
        w,
        moved(along(f, Math.min(L, f.rise) * 0.62).p),
      );
    }
    const mid = bladesOf(t, L).find((x) => x.s > Math.min(L, f.rise) * 0.5);
    if (mid !== undefined && t.bladder === "each") {
      const p = moved(along(f, mid.s).p);
      anchors["pneumatocyst"] = pageOf(w, p);
      anchors["blade"] = pageOf(w, add3(p, [0, 0, t.blade * 0.5]));
    }
    if (L > f.rise) {
      anchors["canopy"] = pageOf(
        w,
        moved(add3(along(f, (f.rise + L) / 2).p, [0, 0, 0.5])),
      );
    }
  }
  if (growing !== undefined && t.bladder === "each") {
    const { f, L } = growing;
    const end = along(f, L);
    anchors["apicalBlade"] = pageOf(
      w,
      surged(
        add3(end.p, scale3(end.d, t.apex * 0.4)),
        depth,
        swingOf(st, f),
        f.sway,
      ),
    );
  }
  const pts: Vec[] = [...rock, ...water, ...surface];
  return { els, pts, anchors };
}

// ----- A stipe ending in one bulb ---------------------------------------------------------

/** A terminal bulb's fronds as drawn: their stipes, bulbs and blades, gathered to be drawn as parts. */
interface BulbParts {
  /** The solid lower stipes, lines; the hollow upper stipes widening to their bulbs, outlines. */
  readonly stipes: Vec[][];
  readonly hollows: Vec[][];
  readonly bulbs: Vec[][];
  readonly lights: Vec[][];
  readonly lit: Vec[][];
  readonly shade: Vec[][];
  readonly sori: Vec[][];
  /** Whether a bulb has reached the surface, its blades drawn over the water's. */
  surfaced: boolean;
  readonly anchors: Record<string, Vec>;
}

/**
 * How small a bulb is at depth, a share of its grown width: a young
 * bulb holds some 3 cm³ of gas and a grown one at the surface up to
 * 1,200 (Liggan 2016), so its width grows from (3/1200)^(1/3), 0.14.
 */
const BULB_YOUNG = 0.14;

/** A blade's full width is reached this share along it from its narrow foot (judged: within 10 to 20 cm of a 2 m blade). */
const STRAP_FOOT = 0.075;

/**
 * A frond whose stipe ends in one bulb (`bladder: "terminal"`): its
 * stipe rising from the holdfast, solid and slim below, hollow over its
 * top `hollow` share and widening there to `apophysis` under the bulb;
 * the bulb (its pneumatocyst) floating with its top at the surface once
 * the stipe reaches it, small at depth and growing as it rises; its
 * blades in `clusters` on opposite sides of the bulb's top, each a long
 * strap streaming in the water with the swell, narrow at its foot, full
 * width within some 15 cm, tapering at its tip (judged), its outer part
 * sinking a little under the surface. Sori lie on the blades (`sorus`
 * cm long), two on each fertile blade over its middle and outer part,
 * the ripest outermost (judged from "maturity increases toward the
 * distal edge", Springer 2010).
 */
function bulbFrond(
  w: View,
  b: PlantBuild,
  st: PlantState,
  f: FrondSlot,
  L: number,
  out: BulbParts,
): void {
  const t = b.thallus;
  const k = w.k;
  const g = st.grow;
  const depth = b.size;
  const swing = swingOf(st, f);
  const moved = (p: V3): V3 => surged(p, depth, swing, f.sway);
  // The bulb, its size grown with the stipe's length toward the surface.
  const grown = smoothstep(clamp(L / f.full));
  const bf = lerp(BULB_YOUNG, 1, grown);
  const R = (t.bladderWidth / 2) * bf;
  const Lb = t.bladderLength * bf;
  const end = along(f, L);
  const center = along(f, Math.max(0, L - Lb * 0.5)).p;
  // The stipe, to inside the bulb: solid below, widening over its hollow top.
  const stop = Math.max(0, L - Lb * 0.6);
  const s0 = stop * (1 - t.hollow);
  const wide = lerp(t.stipe, Math.max(t.stipe, t.apophysis), bf);
  const radius = (s: number): number =>
    t.hollow > 0 && s > s0
      ? lerp(t.stipe, wide, libm.pow(clamp((s - s0) / (stop - s0)), 1.4)) / 2
      : t.stipe / 2;
  const at: number[] = [];
  for (let q = 0; q < f.at.length && f.at[q]! < stop; q++) {
    at.push(f.at[q]!);
  }
  at.push(stop);
  // Close enough along its hollow top that its widening reads.
  const s1 = t.hollow > 0 ? s0 : stop;
  const fine: number[] = [];
  for (const s of at) {
    if (s < s1) {
      fine.push(s);
    }
  }
  if (t.hollow > 0) {
    for (let q = 0; q <= 12; q++) {
      fine.push(lerp(s0, stop, q / 12));
    }
  }
  const mids = fine.map((s) => pageOf(w, moved(along(f, s).p)));
  const lower = mids.filter((_, i) => fine[i]! <= s1);
  if (lower.length > 1) {
    out.stipes.push(lower);
  }
  if (t.hollow > 0) {
    const left: Vec[] = [];
    const right: Vec[] = [];
    fine.forEach((s, i) => {
      if (s < s0) {
        return;
      }
      const a = mids[Math.max(0, i - 1)]!;
      const z = mids[Math.min(mids.length - 1, i + 1)]!;
      const dx = z[0] - a[0];
      const dy = z[1] - a[1];
      const n = Math.hypot(dx, dy) || 1;
      const r = radius(s) * k;
      const c = mids[i]!;
      left.push([c[0] - (dy / n) * r, c[1] + (dx / n) * r]);
      right.push([c[0] + (dy / n) * r, c[1] - (dx / n) * r]);
    });
    if (left.length > 1) {
      out.hollows.push([...left, ...right.reverse()]);
      out.anchors["apophysis"] = pageOf(
        w,
        moved(along(f, lerp(s0, stop, 0.55)).p),
      );
    }
  }
  // The bulb: round, a little longer along the stipe, lit from above.
  const pc = pageOf(w, moved(center));
  const up = pageOf(w, moved(add3(center, end.d)));
  const turn = libm.atan2(up[1] - pc[1], up[0] - pc[0]);
  out.bulbs.push(oval(pc, (Lb / 2) * k, R * k, 20, turn));
  out.lights.push(
    oval(
      [pc[0] - R * k * 0.3, pc[1] + R * k * 0.3],
      R * k * 0.35,
      R * k * 0.25,
      12,
      0.6,
    ),
  );
  out.anchors["pneumatocyst"] = [pc[0] + R * k * 0.4, pc[1] - R * k * 0.2];
  if (L >= f.full * 0.98) {
    out.surfaced = true;
  }
  // The blades: one at first, splitting lengthwise into more as it
  // grows (Breitkreutz 2022), all of them grown by stage 5.
  const bg = smoothstep(clamp((g - 3) / 2));
  const count = Math.max(1, Math.round(t.blades * bg));
  const len = t.blade * lerp(0.1, 1, bg);
  const half = (t.bladeWidth / 2) * lerp(0.4, 1, bg);
  const apex = end.p;
  const fertile = smoothstep(clamp((g - 4.4) / 0.6));
  const ripe = smoothstep(clamp((g - 4.7) / 0.3));
  const nc = Math.min(t.clusters, count);
  let shown = false;
  for (let j = 0; j < count; j++) {
    const c = j % nc;
    const inC = Math.floor(j / nc);
    const per = Math.ceil(count / nc);
    // Clusters round the bulb's top, two on opposite sides, each
    // streaming out from its own side and fanning half a radian either
    // way of its course (judged: the blades spread from the bulb in
    // slack water, in a current all trail down it).
    const course = f.trail + (TAU * c) / nc;
    const side: V3 = [libm.cos(course), libm.sin(course), 0];
    const foot = add3(apex, scale3(side, R * 0.3));
    const fan = lerp(-0.5, 0.5, (inC + 0.5) / per);
    const a = course + fan + (hashed(j, 21) - 0.5) * 0.2;
    const dir: V3 = [libm.cos(a), libm.sin(a), 0];
    const flat: V3 = [-dir[1], dir[0], 0];
    // Its outer part hangs into the water (judged: by 15 to 40% of its length).
    const dip = lerp(0.15, 0.4, hashed(j, 30));
    const twist = 0.35 + 0.8 * hashed(j, 40);
    const curl = (hashed(j, 50) - 0.5) * 1.2;
    const left: Vec[] = [];
    const right: Vec[] = [];
    const mid: V3[] = [];
    const n = 14;
    const pointAt = (u: number): { p: V3; x: V3 } => {
      const s = len * u;
      const sway = libm.sin(u * 4 + j * 1.7 + swing * 2) * len * 0.03 * u;
      const p = add3(
        add3(foot, scale3(dir, s * (1 - 0.25 * dip * u))),
        add3(scale3(flat, sway), [0, 0, -len * dip * libm.pow(u, 1.6)]),
      );
      const tw = twist + curl * u;
      const x = add3(scale3(flat, libm.cos(tw)), scale3(UP, libm.sin(tw)));
      return { p: moved(p), x };
    };
    const width = (u: number): number =>
      half *
      lerp(0.15, 1, smoothstep(clamp(u / STRAP_FOOT))) *
      (1 - 0.9 * smoothstep(clamp((u - 0.86) / 0.14)));
    for (let q = 0; q <= n; q++) {
      const u = q / n;
      const { p, x } = pointAt(u);
      mid.push(p);
      const h = width(u);
      left.push(pageOf(w, add3(p, scale3(x, h))));
      right.push(pageOf(w, add3(p, scale3(x, -h))));
    }
    const outline = [...left, ...right.reverse()];
    (hashed(j, 11) < 0.55 ? out.lit : out.shade).push(outline);
    if (j === 0) {
      out.anchors["blades"] = pageOf(w, mid[Math.round(n * 0.55)]!);
    }
    // Its sori, on a fertile blade.
    if (t.sorus > 0 && fertile > 0 && hashed(j, 60) < 0.4) {
      const span = Math.min(0.2, (t.sorus * lerp(0.4, 1, ripe)) / len);
      for (const uc of [0.55, 0.75]) {
        const l2: Vec[] = [];
        const r2: Vec[] = [];
        for (let q = 0; q <= 4; q++) {
          const u = uc + (q / 4 - 0.5) * span;
          const { p, x } = pointAt(u);
          const h = width(u) * 0.8 * fertile;
          l2.push(pageOf(w, add3(p, scale3(x, h))));
          r2.push(pageOf(w, add3(p, scale3(x, -h))));
        }
        out.sori.push([...l2, ...r2.reverse()]);
        if (!shown) {
          out.anchors["sori"] = pageOf(w, pointAt(uc).p);
          shown = true;
        }
      }
    }
  }
}

/** A terminal bulb's fronds drawn: the stipes under the water, the bulbs and their blades on it once surfaced. */
function emitBulbFronds(
  t: Thallus,
  k: number,
  parts: BulbParts,
  under: Element[],
  on: Element[],
): void {
  const thin = 0.004;
  // The solid lower stipe a little darker toward the holdfast, as it
  // is seen (judged: not so dark that it is lost in deep water).
  const lower = mix(t.stipeColor, t.holdfastColor, 0.15);
  const stipe: Element[] = [];
  if (parts.stipes.length > 0) {
    stipe.push(
      path(
        parts.stipes.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: lower,
          width: Math.max(t.stipe * k, thin),
          cap: "round",
          join: "round",
        },
      ),
    );
  }
  if (parts.hollows.length > 0) {
    stipe.push(
      path(
        parts.hollows.flatMap((l) => lined(l, true)),
        { fill: t.stipeColor, stroke: null, key: "apophysis" },
      ),
    );
  }
  if (stipe.length > 0) {
    under.push(group({ key: "stipe" }, stipe));
  }
  const top: Element[] = [];
  if (parts.lit.length + parts.shade.length > 0) {
    top.push(
      group({ key: "blades" }, [
        path(
          parts.shade.flatMap((l) => lined(l, true)),
          { fill: t.shade, stroke: null },
        ),
        path(
          parts.lit.flatMap((l) => lined(l, true)),
          { fill: t.color, stroke: null },
        ),
      ]),
    );
  }
  if (parts.sori.length > 0) {
    top.push(
      path(
        parts.sori.flatMap((l) => lined(l, true)),
        { fill: t.soriColor, stroke: null, key: "sori" },
      ),
    );
  }
  if (parts.bulbs.length > 0) {
    top.push(
      group({ key: "pneumatocyst" }, [
        path(
          parts.bulbs.flatMap((l) => lined(l, true)),
          { fill: t.stipeColor, stroke: null },
        ),
        path(
          parts.lights.flatMap((l) => lined(l, true)),
          { fill: tonesOf(t.stipeColor).lit, stroke: null, opacity: 0.6 },
        ),
      ]),
    );
  }
  (parts.surfaced ? on : under).push(...top);
}

// ----- Its microscopic life ----------------------------------------------------------------

/** Units a micrometer in the lens: a field some 300 µm across. */
const MICRO = 0.01;

/** A cell, an oval, at `c`, `l` long and `h` high, turned `a`. */
const blob = (c: Vec, l: number, h: number, a = 0, n = 14): Vec[] =>
  oval(c, l / 2, h / 2, n, a);

/**
 * A zoospore: pear-shaped, its two flagella from its side, a longer one
 * leading and a shorter trailing (a stramenopile's), at `c` heading `a`.
 */
function zoosporeAt(
  c: Vec,
  len: number,
  a: number,
  wave: number,
): { body: Vec[]; flagella: Vec[][] } {
  const [ca, sa] = [libm.cos(a), libm.sin(a)];
  const at = (x: number, y: number): Vec => [
    c[0] + x * ca - y * sa,
    c[1] + x * sa + y * ca,
  ];
  const body: Vec[] = [];
  for (let q = 0; q < 14; q++) {
    const th = (q / 14) * TAU;
    const x = libm.cos(th) * len * 0.5;
    const y = libm.sin(th) * len * 0.3 * (1 - libm.cos(th) * 0.35);
    body.push(at(x, y));
  }
  const lead: Vec[] = [];
  const trail: Vec[] = [];
  for (let q = 0; q <= 6; q++) {
    const u = q / 6;
    lead.push(
      at(len * (0.05 + 1.4 * u), len * (0.28 + 0.12 * libm.sin(u * 7 + wave))),
    );
    trail.push(
      at(
        len * (0.05 - 0.9 * u),
        len * (0.28 + 0.1 * libm.sin(u * 6 + wave + 1)),
      ),
    );
  }
  return { body, flagella: [lead, trail] };
}

/**
 * The kelp's microscopic life up close, `grow` 0 to 3, each stage whole
 * on its whole number and eased between: zoospores swimming over the
 * rock (0), settled and grown into male and female gametophytes (1),
 * an egg out of the female's oogonium and antherozoids (sperm) swimming
 * to it, one fertilizing it (2), and the young sporophyte grown from
 * the egg on the female, a blade on a tiny holdfast (3). Its sizes:
 * zoospores 6 to 8 µm; at 20 days a male gametophyte's cells 17 × 2.5
 * µm and a female's 10.5 × 7.5 µm, the sporophyte 133 µm at 24 days
 * (Celis Plá and Alveal 2012); the egg's and the antherozoids' sizes,
 * and every place and shape, judged.
 */
export function drawKelpEarly(b: PlantBuild, g: number): Whole {
  const t = b.thallus;
  const u = MICRO;
  const els: Element[] = [];
  const ink: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const W = 160 * u;
  // The rock's top, at 0, and the water over it.
  els.push(
    filled(
      [
        [-W, -0.35],
        [W, -0.35],
        [W, 0],
        [-W, 0],
      ],
      ROCK,
      { key: "rock" },
    ),
    filled(
      [
        [-W, 0],
        [W, 0],
        [W, -0.025],
        [-W, -0.025],
      ],
      ROCK_TOP,
    ),
  );
  const cellColor = mix(t.color, t.stipeColor, 0.35);
  const edge = toned(t.shade, -0.05);
  const thin = 0.006;
  // Where four zoospores swim, and where each settles: half become
  // females, half males (judged).
  const spores: { swim: Vec; settle: Vec; a: number; female: boolean }[] = [
    { swim: [-0.7, 0.95], settle: [-0.35, 0], a: -0.5, female: true },
    { swim: [0.45, 1.2], settle: [0.15, 0], a: 0.7, female: false },
    { swim: [-1.1, 0.5], settle: [-1.5, 0], a: 2.6, female: false },
    { swim: [0.9, 0.6], settle: [1.15, 0], a: -2.2, female: true },
  ];
  const zs = t.zoospore * u;
  // 0 to 1: swimming, then settling and growing.
  const settle = smoothstep(clamp(g / 0.55));
  const growG = smoothstep(clamp((g - 0.4) / 0.6));
  const sporeEls: Vec[][] = [];
  const flagella: Vec[][] = [];
  const female: Vec[][] = [];
  const male: Vec[][] = [];
  for (const [i, s] of spores.entries()) {
    const c: Vec = [
      lerp(s.swim[0], s.settle[0], settle),
      lerp(s.swim[1], s.settle[1] + zs * 0.35, settle),
    ];
    if (growG < 1) {
      const z = zoosporeAt(c, zs, lerp(s.a, 0, settle), i * 1.3 + g * 9);
      sporeEls.push(z.body);
      if (settle < 1) {
        flagella.push(...z.flagella);
      }
    }
    if (growG <= 0) {
      continue;
    }
    if (s.female) {
      // A few large cells in a short chain along the rock.
      const n = 3;
      for (let q = 0; q < n; q++) {
        const show = clamp(growG * n - q);
        if (show <= 0) {
          continue;
        }
        const cx = s.settle[0] + (q - 1) * 10.5 * u * 0.95;
        const cy = 7.5 * u * 0.5 + (q === 1 ? 2 * u : 0);
        female.push(blob([cx, cy], 10.5 * u * show, 7.5 * u * show, 0.1 * q));
      }
    } else {
      // A branched filament of narrow cells, creeping over the rock,
      // a side branch rising from its third cell.
      const n = 4;
      let at: Vec = [s.settle[0], 2.5 * u * 0.5];
      for (let q = 0; q < n; q++) {
        const show = clamp(growG * n - q);
        if (show <= 0) {
          break;
        }
        const a = 0.04 + 0.12 * hashed(q, i);
        const len = 17 * u * show;
        male.push(
          blob(
            [at[0] + (libm.cos(a) * len) / 2, at[1] + (libm.sin(a) * len) / 2],
            len,
            2.5 * u,
            a,
            10,
          ),
        );
        if (q === 2) {
          const ba = 0.75;
          male.push(
            blob(
              [
                at[0] + (libm.cos(a) * len) / 2 + libm.cos(ba) * len * 0.5,
                at[1] + (libm.sin(a) * len) / 2 + libm.sin(ba) * len * 0.5,
              ],
              len * 0.9,
              2.5 * u,
              ba,
              10,
            ),
          );
        }
        at = [at[0] + libm.cos(a) * len, at[1] + libm.sin(a) * len];
      }
    }
  }
  if (sporeEls.length > 0) {
    els.push(
      group({ key: "spores" }, [
        path(
          sporeEls.flatMap((s) => lined(s, true)),
          { fill: cellColor, stroke: edge, width: thin * 0.6 },
        ),
        ...(flagella.length > 0
          ? [
              path(
                flagella.flatMap((f) => lined(f)),
                {
                  fill: null,
                  stroke: edge,
                  width: thin * 0.5,
                  cap: "round",
                  opacity: 1 - settle,
                },
              ),
            ]
          : []),
      ]),
    );
    for (const s of sporeEls) {
      ink.push(...s);
    }
    for (const f of flagella) {
      ink.push(...f);
    }
    anchors["spores"] = blobCenter(sporeEls[1]!);
  }
  const femaleColor = mix(t.shade, t.color, 0.55);
  const maleColor = mix(t.color, t.stipeColor, 0.55);
  if (female.length > 0) {
    els.push(
      path(
        female.flatMap((s) => lined(s, true)),
        {
          fill: femaleColor,
          stroke: edge,
          width: thin * 0.6,
          key: "femaleGametophyte",
        },
      ),
    );
    female.forEach((s) => ink.push(...s));
    anchors["femaleGametophyte"] = blobCenter(female[0]!);
  }
  if (male.length > 0) {
    els.push(
      path(
        male.flatMap((s) => lined(s, true)),
        {
          fill: maleColor,
          stroke: edge,
          width: thin * 0.5,
          key: "maleGametophyte",
        },
      ),
    );
    male.forEach((s) => ink.push(...s));
    anchors["maleGametophyte"] = blobCenter(male[2] ?? male[0]!);
  }
  // 1 to 2: the oogonium on the first female's middle cell puts out its
  // egg, held at its mouth; antherozoids swim to it from the nearest
  // male, one reaching it by 2 (egg 12 µm and antherozoids 4 µm,
  // judged; no source measured them).
  const f0 = spores[0]!;
  const og: Vec = [f0.settle[0], 7.5 * u + 2 * u];
  const eggAt: Vec = [og[0] + 2 * u, og[1] + 9 * u];
  const out = smoothstep(clamp((g - 1.1) / 0.5));
  if (out > 0 && g < 3.05) {
    els.push(
      filled(blob([og[0], og[1] + 2 * u], 7 * u, 9 * u, 1.4), femaleColor, {
        key: "oogonium",
      }),
    );
    anchors["oogonium"] = [og[0] - 3 * u, og[1] + 1 * u];
  }
  const fert = smoothstep(clamp((g - 1.7) / 0.3));
  if (out > 0 && g < 2.2) {
    const r = 12 * u * 0.5 * out;
    const egg = blob(
      [lerp(og[0], eggAt[0], out), lerp(og[1], eggAt[1], out)],
      r * 2,
      r * 2,
      0,
      18,
    );
    els.push(
      path(lined(egg, true), {
        fill: "#c9a24a",
        stroke: fert > 0 ? toned(t.shade, -0.1) : edge,
        width: thin * lerp(0.6, 1.4, fert),
        key: "egg",
      }),
    );
    ink.push(...egg);
    anchors["egg"] = [eggAt[0] + r * 0.6, eggAt[1] + r * 0.6];
  }
  const swim = clamp((g - 1.3) / 0.7);
  if (swim > 0 && g < 2.15) {
    const sperm: Vec[][] = [];
    const tails: Vec[][] = [];
    const from = spores[2]!.settle;
    for (let q = 0; q < 5; q++) {
      const lag = q * 0.12;
      const s = clamp((swim - lag) / (1 - lag));
      const start: Vec = [from[0] + q * 0.08, 0.08 + q * 0.06];
      const end: Vec =
        q === 0
          ? [eggAt[0] - 6 * u, eggAt[1] + 1 * u]
          : [eggAt[0] - 0.12 - q * 0.05, eggAt[1] + 0.1 * (q - 2)];
      const c: Vec = [lerp(start[0], end[0], s), lerp(start[1], end[1], s)];
      const z = zoosporeAt(c, 4 * u, 0.3, q + g * 12);
      sperm.push(z.body);
      tails.push(...z.flagella);
    }
    els.push(
      group({ key: "antherozoids" }, [
        path(
          sperm.flatMap((s) => lined(s, true)),
          { fill: maleColor, stroke: edge, width: thin * 0.4 },
        ),
        path(
          tails.flatMap((s) => lined(s)),
          { fill: null, stroke: edge, width: thin * 0.35, cap: "round" },
        ),
      ]),
    );
    sperm.forEach((s) => ink.push(...s));
    anchors["antherozoids"] = blobCenter(sperm[2]!);
  }
  // 2 to 3: the fertilized egg grows into the young sporophyte, a blade
  // rising on a short stipe from a tiny holdfast of rhizoids, still on
  // the female; 133 µm tall at 3, its blade a fifth as wide (judged).
  const young = smoothstep(clamp((g - 2) / 1));
  if (g >= 2.05) {
    const H = lerp(14, 133, young) * u;
    const foot: Vec = [eggAt[0], eggAt[1] - 6 * u * (1 - young)];
    const bladeW = H * 0.2;
    const stipeH = H * 0.16;
    const blade: Vec[] = [];
    for (let q = 0; q <= 10; q++) {
      const s = q / 10;
      const half =
        bladeW * 0.5 * Math.sqrt(libm.sin(Math.PI * clamp(s * 0.95 + 0.05)));
      blade.push([
        foot[0] + half + s * H * 0.06,
        foot[1] + stipeH + s * (H - stipeH),
      ]);
    }
    for (let q = 10; q >= 0; q--) {
      const s = q / 10;
      const half =
        bladeW * 0.5 * Math.sqrt(libm.sin(Math.PI * clamp(s * 0.95 + 0.05)));
      blade.push([
        foot[0] - half + s * H * 0.06,
        foot[1] + stipeH + s * (H - stipeH),
      ]);
    }
    const stipe: Vec[] = [
      [foot[0] - bladeW * 0.08, foot[1]],
      [foot[0] + bladeW * 0.08, foot[1]],
      [foot[0] + bladeW * 0.1, foot[1] + stipeH * 1.1],
      [foot[0] - bladeW * 0.1, foot[1] + stipeH * 1.1],
    ];
    const rhizoids: Vec[][] = [];
    for (let q = 0; q < 4; q++) {
      const a = Math.PI * (1.15 + 0.7 * (q / 3));
      const reach = (8 + 10 * young) * u;
      rhizoids.push([
        foot,
        [
          foot[0] + libm.cos(a) * reach * 0.6,
          foot[1] + libm.sin(a) * reach * 0.4,
        ],
        [
          foot[0] + libm.cos(a) * reach,
          Math.max(0, foot[1] + libm.sin(a) * reach),
        ],
      ]);
    }
    els.push(
      group({ key: "youngSporophyte" }, [
        path(
          rhizoids.flatMap((r) => lined(r)),
          {
            fill: null,
            stroke: t.holdfastColor,
            width: Math.max(2.5 * u, thin),
            cap: "round",
            key: "holdfast",
          },
        ),
        filled(stipe, t.stipeColor),
        path(lined(blade, true), {
          fill: t.color,
          stroke: edge,
          width: thin * 0.6,
          key: "blade",
        }),
      ]),
    );
    ink.push(...blade, ...rhizoids.flat());
    anchors["youngSporophyte"] = [foot[0] + bladeW * 0.4, foot[1] + H * 0.55];
    anchors["blade"] = [foot[0], foot[1] + H * 0.7];
    anchors["holdfast"] = foot;
  }
  return { els, pts: [[-W, -0.35], [W, -0.35], ...ink], anchors, ink };
}

function blobCenter(pts: readonly Vec[]): Vec {
  let [x, y] = [0, 0];
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return [x / pts.length, y / pts.length];
}
