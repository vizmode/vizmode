/**
 * Cnidarian: jellyfish, box jellyfish, sea anemones and hydras, one
 * plan drawn two ways up. A medusa and a polyp are the same animal's
 * plan turned over: a body of revolution about the axis through its
 * mouth, two skins with jelly between, one opening to a stomach, and
 * stinging tentacles in rings round it. So one component draws both by
 * a `form`, from what they share:
 *
 * - the body is a meridian, a curve from the top of the axis to the
 *   bottom, turned round it: a bell's from its crown to its margin, a
 *   column's from its mouth to its foot. Its outline is where its
 *   surface turns from the viewer, solved, so it is round at any size;
 * - the tentacles are threads of fixed length (strand.ts), each given by
 *   the angles it points at along its way.
 *
 * A medusa hangs mouth down and swims: its bell's meridian keeps its
 * length and bends inward toward the margin, so as it narrows it
 * deepens, and what trails from it follows later the farther along it
 * is. A polyp stands mouth up and shortens into itself. The axis is
 * upright in space; the side view looks at a bell from a little above
 * and at a polyp from higher, where its mouth shows, and the view from
 * above looks straight down the axis.
 *
 * A bell is see-through: its body is a veil of its own color, denser
 * toward the edge, as a clear thing's is, and a line of middling
 * lightness runs round it, which shows on a light ground and a dark one.
 *
 * A jellyfish whose build gives its "young" is also drawn before it is
 * one, by "stage" (cnidarian-young.ts), and any of them can be shown as
 * one of its stinging cells, shut and fired (cnidarian-sting.ts).
 *
 * Distances here are the drawing's: a bell is 2 across, and a column 2
 * tall. Proportions are over the bell's diameter or the column's height.
 * notebooks/assets.md says where each number comes from.
 */

import {
  lightnessOf,
  mirrored,
  silhouette,
  toned,
  tonesOf,
} from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { STING_BOUNDS, drawSting } from "./cnidarian-sting.ts";
import type { JellyRoom, JellyYoung } from "./cnidarian-young.ts";
import {
  JELLY_STAGES,
  ROOM_WIDE,
  drawJellyYoung,
  jellyYoungAnchors,
} from "./cnidarian-young.ts";
import { parseColor, formatColor, withAlpha } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import { keptPart } from "./memo.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, turn } from "./draw.ts";
import type { Opts } from "./draw.ts";
import { INTERIOR } from "./anatomy.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, cycle, lerp, smoothstep, wrap } from "./kit.ts";
import { sharesAt, stageIndex } from "./life-stages.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import type { Thread } from "./strand.ts";
import { ccw, ribbonPath, sweptPath, thread } from "./strand.ts";
import { suggest } from "./suggest.ts";
import type { Camera, V3, View } from "./tube.ts";
import { VIEWS, lerp3, project } from "./tube.ts";
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;

export const CNIDARIAN_FORMS = [
  "jellyfish",
  "box",
  "anemone",
  "hydra",
] as const;
export type CnidarianForm = (typeof CNIDARIAN_FORMS)[number];

const isMedusa = (form: CnidarianForm): boolean =>
  form === "jellyfish" || form === "box";

/** What a form is called in words. */
const CALLED: Readonly<Record<CnidarianForm, string>> = {
  jellyfish: "a jellyfish",
  box: "a box jellyfish",
  anemone: "a sea anemone",
  hydra: "a hydra",
};

/** How high each form is looked at from the side, degrees above level. */
const ELEVATION: Readonly<Record<CnidarianForm, number>> = {
  jellyfish: 12,
  box: 12,
  anemone: 26,
  hydra: 20,
};

/** How an animal holds itself, each from 0 to 1. */
export interface CnidarianState {
  /** Tentacles held wide, as a net. */
  readonly spread: number;
  /** A medusa's tentacles and arms streaming straight behind it. */
  readonly trail: number;
  /** A medusa's bell open flat. */
  readonly flat: number;
  /** A medusa tipped the way it swims. */
  readonly lean: number;
  /** A polyp drawn in: its column short, its tentacles pulled in. */
  readonly withdraw: number;
}

const AT_EASE: CnidarianState = {
  spread: 0.25,
  trail: 0,
  flat: 0,
  lean: 0,
  withdraw: 0,
};

/** The moods a medusa takes and the moods a polyp takes. */
export const CNIDARIAN_MOODS: Readonly<
  Record<"medusa" | "polyp", Readonly<Record<string, CnidarianState>>>
> = {
  medusa: {
    calm: AT_EASE,
    swimming: { ...AT_EASE, spread: 0, trail: 1, lean: 1 },
    hunting: { ...AT_EASE, spread: 1, flat: 1 },
  },
  polyp: {
    calm: AT_EASE,
    hunting: { ...AT_EASE, spread: 1 },
    withdrawn: { ...AT_EASE, spread: 0, withdraw: 1 },
  },
};

const moodsOf = (
  form: CnidarianForm,
): Readonly<Record<string, CnidarianState>> =>
  CNIDARIAN_MOODS[isMedusa(form) ? "medusa" : "polyp"];

/** Lengths over a bell's diameter or a column's height. */
export interface CnidarianProportions {
  /** A bell's height, at rest. */
  readonly bell: number;
  /** A bell's height over its diameter as it is then, squeezed. */
  readonly squeezed: number;
  /** The jelly's thickness at the crown of a bell. */
  readonly jelly: number;
  /** How deep the margin's lobes are cut. */
  readonly lobes: number;
  /** A column's diameter. */
  readonly width: number;
  readonly tentacles: number;
  /** A tentacle's thickness at its root. */
  readonly thickness: number;
  readonly arms: number;
  /** The width of the cross the gonads make. */
  readonly gonads: number;
  /** How far the mouth hangs below the roof of the bell, on its stalk. */
  readonly manubrium: number;
}

export interface CnidarianColors {
  readonly body: string;
  readonly margin: string;
  readonly mark: string;
  readonly tentacles: string;
  readonly arms: string;
  readonly gonads: string;
  readonly organs: string;
  readonly disc: string;
  readonly beads: string;
}

export interface CnidarianBuild {
  readonly form: CnidarianForm;
  readonly q: CnidarianProportions;
  readonly clarity: number;
  readonly lobes: number;
  readonly lappets: number;
  /** Where a jellyfish's sense organs sit: in the clefts, or mid-lobe. */
  readonly senses: "clefts" | "lobes";
  readonly tentacles: number;
  readonly clusters: number;
  readonly rows: number;
  readonly arms: "tapered" | "frilled" | "curtains";
  readonly coil: number;
  readonly gonads: "horseshoes" | "folds";
  readonly canals: "branched" | "pouches";
  readonly rays: number;
  readonly tubercles: boolean;
  readonly beads: boolean;
  readonly buds: number;
  readonly section: boolean;
  /** Drawn as one of its stinging cells, up close. */
  readonly close?: "stingingCell";
  /** That cell shut (0), touched (1), through the skin (2), emptied (3). */
  readonly sting?: number;
  /** What it is before it is a medusa, for one whose young are drawn. */
  readonly young?: JellyYoung;
  /** Its stage before it is grown, from 0, the egg, to 5, the adult. */
  readonly stage?: number;
  readonly colors: CnidarianColors;
  readonly outline?: string;
  readonly state: CnidarianState;
  readonly pulse: number;
  readonly feed: number;
  readonly contract: number;
  readonly view: View;
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

// ----- The counts ----------------------------------------------------------------

/**
 * The shares of one pulse a bell spends squeezing and refilling; it
 * coasts for the rest. A moon jelly squeezes for a fifth of it and
 * coasts for half; a box jellyfish, a jet swimmer, hardly coasts.
 */
export const PULSE: Readonly<
  Record<"jellyfish" | "box", { squeeze: number; refill: number }>
> = {
  jellyfish: { squeeze: 0.2, refill: 0.3 },
  box: { squeeze: 0.34, refill: 0.32 },
};

/** How squeezed a bell is at a phase of its pulse, 0 at rest to 1. */
export function squeezeAt(form: CnidarianForm, phase: number): number {
  const { squeeze, refill } = PULSE[form === "box" ? "box" : "jellyfish"];
  const p = wrap(phase);
  return p < squeeze
    ? smoothstep(p / squeeze)
    : p < squeeze + refill
      ? 1 - smoothstep((p - squeeze) / refill)
      : 0;
}

/**
 * How much later the tip of what trails follows than its root, in
 * pulses. Never more than the bell coasts, so at a whole count the last
 * squeeze has run off every tip and all is at rest.
 */
const LAG = { jellyfish: 0.46, box: 0.3 } as const;

/** How far in a polyp is, at a phase of its flinch: in fast, out slowly. */
export function flinchAt(phase: number): number {
  const p = wrap(phase);
  return p < 0.14
    ? smoothstep(p / 0.14)
    : p < 0.34
      ? 1
      : 1 - smoothstep((p - 0.34) / 0.66);
}

/** One tentacle bringing food to the mouth, at a phase of the meal. */
export function mealAt(phase: number): {
  /** How far the tentacle has bent to the mouth. */
  readonly bend: number;
  /** How open the mouth is. */
  readonly gape: number;
  /** How much of the morsel shows: caught at the tip, then swallowed. */
  readonly food: number;
} {
  const p = wrap(phase);
  return {
    bend: smoothstep((p - 0.16) / 0.4) * (1 - smoothstep((p - 0.72) / 0.28)),
    gape: smoothstep((p - 0.36) / 0.16) * (1 - smoothstep((p - 0.74) / 0.16)),
    food: smoothstep(p / 0.1) * (1 - smoothstep((p - 0.6) / 0.12)),
  };
}

// ----- A body of revolution ---------------------------------------------------------

/**
 * A meridian: points [distance from the axis, height], from the top of
 * the axis down, at even steps.
 */
export type Meridian = readonly Vec[];

/**
 * The shape a body is round the axis, by the angle its surface faces: a
 * circle, or with `corner` a square with round corners, as a box
 * jellyfish's bell is. `yaw` turns it, and all that is set round it.
 */
interface Round {
  readonly corner: number;
  readonly yaw: number;
}

/** How far the surface facing `a` degrees is from the axis, for a radius of 1. */
const support = (o: Round, a: number): number =>
  1 - o.corner * libm.cos(4 * (a - o.yaw) * DEG);

/** Where the surface facing `a` degrees is, for a radius of 1. */
function around(o: Round, a: number): Vec {
  const h = support(o, a);
  const d = 4 * o.corner * libm.sin(4 * (a - o.yaw) * DEG);
  const [c, s] = [libm.cos(a * DEG), libm.sin(a * DEG)];
  return [h * c - d * s, h * s + d * c];
}

/** A meridian's point at a share of its length. */
function along(m: Meridian, s: number): Vec {
  const i = clamp(s) * (m.length - 1);
  const k = Math.min(m.length - 2, Math.floor(i));
  const [a, c] = [m[k]!, m[k + 1]!];
  return [lerp(a[0], c[0], i - k), lerp(a[1], c[1], i - k)];
}

/** The way a meridian runs at a step, down its length. */
function slope(m: Meridian, i: number): Vec {
  const a = m[Math.max(0, i - 1)]!;
  const c = m[Math.min(m.length - 1, i + 1)]!;
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
  return [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
}

/** A point of the surface: a share down the meridian, facing `a`. */
function on(m: Meridian, o: Round, s: number, a: number): V3 {
  const [r, h] = along(m, s);
  const [x, y] = around(o, a);
  return [r * x, r * y, h];
}

/**
 * The outline of a body of revolution, as the camera sees it. On each
 * ring of it the surface turns from the viewer where it faces `sin a =
 * -(dr/dz) tan(elevation)`, its distance from the axis in that direction
 * in place of 1 where it is not round: so the two sides are those
 * points, joined over the top by the ring the meridian starts at, if it
 * starts off the axis, and under the bottom by `hem`, the near half of
 * the last ring.
 */
function outlineOf(
  cam: Camera,
  m: Meridian,
  o: Round,
  hem: (a: number) => V3 = (a) => on(m, o, 1, a),
  fine = 3,
): Vec[] {
  const at = (p: V3): Vec => project(cam, p);
  if (cam.cos < 1e-6) {
    // Straight down: the widest ring, or the hem where that reaches past it.
    let wide = 0;
    m.forEach((p, i) => {
      wide = p[0] > m[wide]![0] ? i : wide;
    });
    return Array.from({ length: 360 / fine }, (_, i) => {
      const a = i * fine;
      const [p, q] = [on(m, o, wide / (m.length - 1), a), hem(a)];
      return at(Math.hypot(p[0], p[1]) > Math.hypot(q[0], q[1]) ? p : q);
    });
  }
  const tan = cam.sin / cam.cos;
  const n = m.length - 1;
  // How steeply the surface at a share leans, as the rule above reads it.
  const steep = (share: number): number => {
    const i = Math.min(n - 1, Math.floor(share * n));
    const [a, c] = [slope(m, i), slope(m, i + 1)];
    const t = share * n - i;
    const [dr, dz] = [lerp(a[0], c[0], t), lerp(a[1], c[1], t)];
    return dz > -1e-9 ? Infinity : (-dr / dz) * tan;
  };
  // Where the ring at a share turns away, on the right (1) or the left.
  const turnAt = (share: number, side: 1 | -1): number => {
    const k = steep(share);
    let [lo, hi] = [-90, 90];
    for (let j = 0; j < 24; j++) {
      const a = (lo + hi) / 2;
      if (libm.sin(a * DEG) < k * support(o, side === 1 ? a : 180 - a)) {
        lo = a;
      } else {
        hi = a;
      }
    }
    return (lo + hi) / 2;
  };
  // Above some ring the whole surface faces the viewer: the outline
  // closes over it there, where the far side just turns away.
  let crest = 0;
  if (steep(0) * support(o, 90) >= 1) {
    let [lo, hi] = [0, 1];
    for (let j = 0; j < 24; j++) {
      const mid = (lo + hi) / 2;
      if (steep(mid) * support(o, 90) >= 1) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    crest = hi;
  }
  const rings = 2 * n;
  const sides = ([1, -1] as const).map((side) =>
    Array.from({ length: rings + 1 }, (_, i) => {
      // Closer together toward the crest, where the outline runs level.
      const t = 1 - i / rings;
      const share = lerp(crest, 1, crest > 0 ? t * t : t);
      const a = turnAt(share, side);
      return at(on(m, o, share, side === 1 ? a : 180 - a));
    }),
  );
  const [right, left] = sides as [Vec[], Vec[]];
  const top: Vec[] = [];
  if (crest === 0 && m[0]![0] > 1e-6) {
    const [ar, al] = [turnAt(0, 1), 180 - turnAt(0, -1)];
    for (let a = ar + fine; a < al; a += fine) {
      top.push(at(on(m, o, 0, a)));
    }
  }
  const bottom: Vec[] = [];
  const [br, bl] = [turnAt(1, 1) + 360, 180 - turnAt(1, -1)];
  for (let a = Math.ceil(bl / fine) * fine; a <= br; a += fine) {
    bottom.push(at(hem(a)));
  }
  return [...right, ...top, ...left.toReversed(), ...bottom];
}

// ----- The medusa's bell -------------------------------------------------------------

const BELL_STEPS = 44;

/** Each bell's profile: how squared off it is, and how far round it runs. */
const BELL: Readonly<
  Record<"jellyfish" | "box", { power: number; reach: number; bend: number }>
> = {
  // An ellipse stopped short of upright: at rest the margin still opens.
  jellyfish: { power: 1, reach: 80, bend: 2.2 },
  // A dome on straight walls that turn in a little at the margin.
  box: { power: 0.62, reach: 92, bend: 2.6 },
};

/** A curve's points set at even steps along it. */
function even(pts: readonly Vec[], n: number): Vec[] {
  const at = [0];
  for (let i = 1; i < pts.length; i++) {
    at.push(
      at[i - 1]! +
        Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]),
    );
  }
  const total = at.at(-1)!;
  let j = 0;
  return Array.from({ length: n + 1 }, (_, i) => {
    const d = (total * i) / n;
    while (j + 2 < pts.length && at[j + 1]! < d) {
      j++;
    }
    const t = clamp((d - at[j]!) / (at[j + 1]! - at[j]! || 1));
    return [
      lerp(pts[j]![0], pts[j + 1]![0], t),
      lerp(pts[j]![1], pts[j + 1]![1], t),
    ];
  });
}

/**
 * A bell's height over its width: its widest, or for a box jellyfish its
 * margin, which is what narrows while its walls stand.
 */
export function fineness(m: Meridian, form: CnidarianForm): number {
  const across = form === "box" ? m.at(-1)![0] : Math.max(...m.map(([r]) => r));
  return (m[0]![1] - m.at(-1)![1]) / (2 * across);
}

/** The bell at rest, 1 in radius, its height `tall` times its diameter. */
function restingBell(form: "jellyfish" | "box", tall: number): Vec[] {
  const { power, reach } = BELL[form];
  const pow = (v: number): number =>
    Math.sign(v) * libm.pow(Math.abs(v), power);
  const raw = Array.from({ length: 241 }, (_, i): Vec => {
    const t = ((reach * i) / 240) * DEG;
    return [pow(libm.sin(t)), pow(libm.cos(t))];
  });
  const wide = Math.max(...raw.map(([r]) => r));
  const deep = raw[0]![1] - raw.at(-1)![1];
  const k = (2 * tall) / deep;
  return even(
    raw.map(([r, h]): Vec => [r / wide, (h - raw.at(-1)![1]) * k]),
    BELL_STEPS,
  );
}

const RESTING = new Map<string, Vec[]>();

/**
 * The bell bent until its height over its width is `tall`: its meridian
 * keeps its length and turns further in, most near the margin, where a
 * medusa's swimming muscle is. Its middle stays where it was.
 */
export function bellOf(b: CnidarianBuild, tall: number): Vec[] {
  const form = b.form === "box" ? "box" : "jellyfish";
  const key = `${form} ${b.q.bell}`;
  let rest = RESTING.get(key);
  if (rest === undefined) {
    rest = restingBell(form, b.q.bell);
    RESTING.set(key, rest);
  }
  if (Math.abs(tall - b.q.bell) < 1e-6) {
    return rest;
  }
  const ways = rest
    .slice(1)
    .map((p, i) => libm.atan2(p[1] - rest[i]![1], p[0] - rest[i]![0]));
  const step = Math.hypot(rest[1]![0] - rest[0]![0], rest[1]![1] - rest[0]![1]);
  const bent = (k: number): Vec[] => {
    const out: Vec[] = [[0, 0]];
    ways.forEach((w, i) => {
      const a = w - k * libm.pow((i + 0.5) / ways.length, BELL[form].bend);
      const p = out[i]!;
      out.push([p[0] + step * libm.cos(a), p[1] + step * libm.sin(a)]);
    });
    return out;
  };
  let [lo, hi] = [-1.2, 2.2];
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (fineness(bent(mid), form) < tall) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const out = bent((lo + hi) / 2);
  const middle = (out[0]![1] + out.at(-1)![1]) / 2;
  return out.map(([r, h]): Vec => [r, h - middle + b.q.bell]);
}

/** The underside of a bell: in from its top by the jelly, thick at the crown and thin at the margin. */
function underside(b: CnidarianBuild, outer: Meridian): Vec[] {
  const thin = b.form === "box" ? 0.085 : 0.03;
  return outer.map((p, i) => {
    const s = i / (outer.length - 1);
    const [dr, dz] = slope(outer, i);
    const t = lerp(thin, 2 * b.q.jelly, libm.pow(1 - s * s, 1.3));
    return [Math.max(0, p[0] + dz * t), p[1] - dr * t];
  });
}

// ----- The pose --------------------------------------------------------------------

interface Hung extends Thread {
  readonly key: string;
  /** The way it faces round the axis. */
  readonly a: number;
  /** Its ring on an anemone's disc, from the innermost, 0. */
  readonly row?: number;
}

export interface Medusa {
  readonly cam: Camera;
  readonly round: Round;
  readonly outer: Meridian;
  readonly inner: Meridian;
  /** How squeezed the bell is now. */
  readonly squeeze: number;
  readonly hem: (a: number) => V3;
  readonly tentacles: readonly Hung[];
  readonly pedalia: readonly Hung[];
  readonly arms: readonly Hung[];
  readonly stalk: Thread;
}

/** A number from 0 to 1 for the nth of many, spread evenly with no pattern. */
const scatter = (n: number, by = 0.618034): number => wrap(n * by + 0.31);

/**
 * A number from 0 to 1 for the nth of many, with no order to the eye,
 * where `scatter`'s even spread would line up into spirals.
 */
function speck(n: number): number {
  let h = Math.imul(n + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The direction that leans `out` degrees from straight down, away from the axis where it faces `a`, and `side` degrees round it. */
function hanging(a: number, out: number, side: number): V3 {
  const [o, s] = [out * DEG, side * DEG];
  const flat = libm.sin(o) * libm.cos(s);
  const round = libm.sin(s);
  const [c, n] = [libm.cos(a * DEG), libm.sin(a * DEG)];
  return [
    flat * c - round * n,
    flat * n + round * c,
    -libm.cos(o) * libm.cos(s),
  ];
}

/** How far the margin reaches past its ring where it faces `a`: round lobes, cut by clefts. */
function marginOf(b: CnidarianBuild, round: Round): (a: number) => number {
  if (b.form === "box") {
    return () => 0;
  }
  const lobe = (count: number, a: number, from: number): number => {
    const v = wrap(((a - round.yaw - from) * count) / 360);
    return Math.sqrt(Math.max(0, 1 - libm.pow(2 * v - 1, 2)));
  };
  const from = b.senses === "lobes" ? 180 / b.lobes : 0;
  const depth = 2 * b.q.lobes;
  return (a) =>
    depth *
    (0.62 * libm.pow(lobe(b.lobes, a, from), 0.7) +
      0.38 * lobe(b.lappets, a, 0));
}

/** A point moved to a share of its distance from the axis. */
const inward = ([x, y, z]: V3, share: number): V3 => [x * share, y * share, z];

/** The four corners a medusa's parts are set by: its mouth arms' at 0, its gonads' between. */
const QUARTERS = [0, 90, 180, 270] as const;

export function solveMedusa(b: CnidarianBuild): Medusa {
  const form = b.form === "box" ? "box" : "jellyfish";
  const above = b.view === "above";
  const e = (above ? 90 : b.section ? 0 : ELEVATION[form]) * DEG;
  const cam: Camera = above
    ? { cos: 0, sin: 1 }
    : { cos: libm.cos(e), sin: libm.sin(e) };
  // From the side its four quarters are turned so none hides another.
  const round: Round = {
    corner: form === "box" ? 0.05 : 0,
    yaw: above ? 0 : b.section ? 45 : form === "box" ? 28 : 22.5,
  };
  const st = b.state;
  const phase = b.pulse === 0 ? 0 : cycle(b.pulse).phase;
  const at = (u: number): number => squeezeAt(form, phase - LAG[form] * u);
  const squeeze = at(0);
  const rest = b.q.bell * (1 - 0.24 * st.flat);
  const outer = bellOf(b, lerp(rest, b.q.squeezed, squeeze));
  const inner = underside(b, outer);
  const n = outer.length - 1;
  const [mr, mz] = slope(outer, n);
  const reach = marginOf(b, round);
  const hem = (a: number): V3 => {
    const l = reach(a);
    const [x, y] = around(round, a);
    const r = outer[n]![0] + mr * l;
    return [r * x, r * y, outer[n]![1] + mz * l];
  };
  /** How far out the margin opens, degrees from straight down. */
  const opens = libm.atan2(mr, -mz) / DEG;
  const trailing = (
    key: string,
    root: V3,
    a: number,
    k: number,
    o: {
      readonly length: number;
      readonly radius: (u: number) => number;
      readonly start: number;
      readonly out: number;
      readonly wide: number;
      readonly wave: number;
      readonly turns: number;
      readonly coil?: number;
      readonly steps: number;
      /** How far it leans round the axis, degrees. */
      readonly fan?: number;
    },
  ): Hung => {
    const [p1, p2] = [scatter(k), scatter(k, 0.7549)];
    // Straight down, a wave along a hanging tentacle is all that shows of
    // it, so it is gentler there.
    const held = (1 - 0.8 * st.trail) * (above ? 0.45 : 1);
    return {
      key,
      a,
      ...thread(
        root,
        (u) => {
          const c = at(u);
          const lead = libm.exp(-7 * u);
          const ease = 1 - libm.exp(-5 * u);
          const spread = lerp(o.out, o.wide * (1 - 0.45 * u), st.spread);
          const set = lerp(spread, -4, st.trail);
          const wave = o.wave * held * ease * (1 - 0.35 * c);
          const coil = (o.coil ?? 0) * (1 - 0.45 * st.trail) * ease;
          const turn = 2 * Math.PI * (o.turns * u + p1);
          const helix = 2 * Math.PI * (b.coil * u + p2);
          return hanging(
            a,
            lerp(set, o.start, lead) -
              30 * c * (1 - 0.5 * u) * (1 - 0.8 * st.trail) +
              wave * libm.sin(turn) +
              coil * libm.cos(helix),
            (o.fan ?? 0) * (1 - 0.6 * st.trail) +
              0.7 * wave * libm.cos(turn * 0.83 + 1) +
              coil * libm.sin(helix),
          );
        },
        o.length,
        o.radius,
        o.steps,
      ),
    };
  };
  // The mouth hangs from the roof of the bell on its stalk.
  const roof = inner[0]![1];
  const stalk = thread(
    [0, 0, roof],
    () => [0, 0, -1],
    2 * b.q.manubrium,
    (u) => (form === "box" ? lerp(0.13, 0.1, u) : lerp(0.19, 0.11, u)),
    10,
  );
  const mouth = stalk.pts.at(-1)!;
  const thick = b.q.thickness;
  const tentacles: Hung[] = [];
  const pedalia: Hung[] = [];
  if (form === "box") {
    const each = Math.max(1, Math.round(b.tentacles / 4));
    QUARTERS.forEach((quarter, i) => {
      const a = round.yaw + 45 + quarter;
      const pad = trailing(
        `pedalium${i + 1}`,
        // Cut in half, it is seen to grow from the wall.
        inward(on(outer, round, 0.985, a), b.section ? 0.95 : 1),
        a,
        i,
        {
          length: 0.36,
          radius: (u) =>
            0.1 * libm.pow(libm.sin(Math.PI * lerp(0.06, 0.88, u)), 0.6),
          start: lerp(34, 50, st.spread) - 14 * st.trail,
          out: 24,
          wide: 60,
          wave: 0,
          turns: 0,
          steps: 12,
        },
      );
      pedalia.push(pad);
      for (let j = 0; j < each; j++) {
        // Rooted along the outer half of the pedalium, side by side.
        const u = each === 1 ? 1 : lerp(0.42, 1, j / (each - 1));
        const f = u * 12;
        const m = Math.min(11, Math.floor(f));
        const [p, q] = [pad.pts[m]!, pad.pts[m + 1]!];
        const t = f - m;
        const across = 0.05 * ((j % 3) - 1);
        const root: V3 = [
          lerp(p[0], q[0], t) - across * libm.sin(a * DEG),
          lerp(p[1], q[1], t) + across * libm.cos(a * DEG),
          lerp(p[2], q[2], t),
        ];
        tentacles.push(
          trailing(`t${i * each + j + 1}`, root, a, i * each + j, {
            length: 2 * b.q.tentacles * lerp(0.86, 1, scatter(j, 0.41)),
            radius: (v) => thick * (1 - 0.45 * v),
            start: 26,
            out: lerp(-3, 17, scatter(j, 0.29)),
            wide: lerp(44, 66, scatter(j, 0.29)),
            wave: 13,
            turns: 1.1,
            fan: lerp(-11, 11, scatter(j)),
            steps: 20,
          }),
        );
      }
    });
  } else {
    const count = b.tentacles;
    for (let i = 0; i < count; i++) {
      let a: number;
      let root: V3;
      let start: number;
      if (b.clusters > 0) {
        // Crescents on the underside, midway between its edge and its
        // center, each bowed outward in its middle.
        const c = i % b.clusters;
        const j = Math.floor(i / b.clusters);
        const x = 2 * wrap(scatter(j) + 0.02 * c) - 1;
        const row = wrap(scatter(j, 0.2361) + 0.1 * c);
        a = round.yaw + (360 * (c + 0.5)) / b.clusters + (x * 132) / b.clusters;
        root = on(inner, round, 0.74 - 0.12 * x * x - 0.1 * row, a);
        start = 4;
      } else {
        a = round.yaw + (360 * (i + 0.5)) / count;
        root = on(outer, round, above ? 1 : 0.985, a);
        start = opens;
      }
      const long = lerp(0.82, 1, scatter(i, 0.4142));
      tentacles.push(
        trailing(`t${i + 1}`, root, a, i, {
          length: 2 * b.q.tentacles * long,
          radius: (u) => thick * (1 - 0.62 * u),
          start,
          out: b.q.tentacles < 0.3 ? 4 : 9,
          wide: b.q.tentacles < 0.3 ? 70 : 58,
          wave: b.q.tentacles < 0.3 ? 10 : 24,
          turns: 0.7 + 0.5 * b.q.tentacles,
          steps: b.q.tentacles < 0.3 ? 7 : 22,
        }),
      );
    }
  }
  const arms =
    form === "box"
      ? []
      : QUARTERS.map((quarter, i) => {
          const a = round.yaw + quarter;
          const [x, y] = around(round, a);
          const wide = { tapered: 0.15, frilled: 0.17, curtains: 0.36 }[b.arms];
          return trailing(
            // The nearest first; cut in half, the two beyond the cut.
            `arm${b.section ? i + 1 : 4 - i}`,
            [0.1 * x, 0.1 * y, mouth[2] + 0.04],
            a,
            i + 40,
            {
              length: 2 * b.q.arms,
              radius: (u) =>
                wide *
                (1 - (b.arms === "curtains" ? 0.68 : 0.8) * libm.pow(u, 1.4)) *
                Math.min(1, 0.5 + 2.4 * u),
              start: 30,
              out: b.q.arms > 0.7 ? 9 : 30,
              wide: b.q.arms > 0.7 ? 30 : 55,
              wave: b.arms === "tapered" ? 7 : 15,
              turns: 0.5 + 0.35 * b.q.arms,
              coil: b.coil > 0 ? 40 : 0,
              steps: b.coil > 0 ? Math.max(40, Math.round(14 * b.coil)) : 30,
            },
          );
        });
  return {
    cam,
    round,
    outer,
    inner,
    squeeze,
    hem,
    tentacles,
    pedalia,
    arms,
    stalk,
  };
}

// ----- Drawing ------------------------------------------------------------------------

/** A color at an opacity. */
const veil = (color: string, alpha: number): string =>
  formatColor(withAlpha(parseColor(color), alpha));

/**
 * The line round a see-through body: its color brought to a middling
 * lightness, so it stands off a white ground and a near-black one alike.
 */
const EDGE_LIGHTNESS = 0.62;
export const edgeOf = (color: string): string =>
  toned(color, EDGE_LIGHTNESS - lightnessOf(color));

/** Fills a shape, with the thin line an outline asks for inside. */
const filler =
  (outline: string | undefined) =>
  (d: P.Path, key: string, fill: Opts["fill"], more: Opts = {}): Element =>
    path(d, {
      key,
      fill: fill ?? null,
      ...(outline === undefined
        ? { stroke: null }
        : { stroke: outline, width: 0, pen: INTERIOR }),
      ...more,
    });

/** A line of the drawing, whose width is part of it. */
const stroked = (
  d: P.Path,
  key: string,
  stroke: string,
  width: number,
  more: Opts = {},
): Element =>
  path(d, {
    key,
    fill: null,
    stroke,
    width,
    cap: "round",
    join: "round",
    ...more,
  });

/**
 * How far, in the drawing's units, a drawn line may stray from the curve
 * it was sampled from: a third of a pixel on a bell 160 px across.
 */
const TOL = 0.004;

/** A polyline through points, with those dropped the eye cannot tell are there. */
const line = (pts: readonly Vec[], close = false): P.Path =>
  P.polyline(P.simplified(pts, TOL, true), close);

/** A smooth curve through points, with those dropped the eye cannot tell are there. */
const curve = (pts: readonly Vec[], close = false): P.Path =>
  P.fitted(pts, TOL, close);

const closed = (pts: readonly Vec[]): P.Path => line(ccw(pts), true);

/**
 * A small ellipse round `c` as two cubics, a half to each: within 2% of
 * its radius, which a bump a few pixels across never shows, for half the
 * drawing of four.
 */
function dot(c: Vec, rx: number, ry: number): P.Path {
  const k = (4 / 3) * ry;
  const [x, y] = c;
  return [
    {
      closed: true,
      pts: [
        ...[x + rx, y],
        ...[x + rx, y + k, x - rx, y + k, x - rx, y],
        ...[x - rx, y - k, x + rx, y - k, x + rx, y],
      ],
    },
  ];
}

/**
 * Shapes many parts share, each drawn once round the origin and set in
 * place: a bead or a sense organ is the same shape wherever it moves.
 */
const SHAPES = new Map<string, P.Path>();

function shape(name: string, draw: () => P.Path): P.Path {
  let d = SHAPES.get(name);
  if (d === undefined) {
    d = draw();
    SHAPES.set(name, d);
  }
  return d;
}

/** A patch of a surface between two edges, each a share down the meridian at a facing. */
function patch(
  cam: Camera,
  m: Meridian,
  o: Round,
  edge: readonly (readonly [number, number])[],
): Vec[] {
  return edge.map(([s, a]) => project(cam, on(m, o, s, a)));
}

/** A wedge down a surface: `half` degrees either side of `a`, from share s0 to s1. */
function wedge(
  a: number,
  s0: number,
  s1: number,
  half: (t: number) => number,
  steps = 12,
): (readonly [number, number])[] {
  const side = (k: 1 | -1): (readonly [number, number])[] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return [lerp(s0, s1, t), a + k * half(t)] as const;
    });
  return [...side(1), ...side(-1).toReversed()];
}

/** A tentacle's outline on the page. */
/**
 * What is drawn from a solved piece, by what it is, drawn once for it: a
 * polyp at a meal solves again only the tentacles that bend, so its
 * column and the rest are the same objects, and what is drawn from them
 * is the same drawing.
 */
const DRAWN = new WeakMap<object, Map<string, unknown>>();

function once<T>(of: object, what: string, draw: () => T): T {
  let own = DRAWN.get(of);
  if (own === undefined) {
    own = new Map();
    DRAWN.set(of, own);
  }
  if (!own.has(what)) {
    own.set(what, draw());
  }
  return own.get(what) as T;
}

/** A thread's outline, drawn once for it from where it is seen. */
const outlined = (
  h: Thread,
  how: string,
  cam: Camera,
  draw: () => P.Path,
): P.Path => once(h, `${how} ${cam.cos} ${cam.sin}`, draw);

const threadPath = (cam: Camera, h: Thread): P.Path =>
  outlined(h, "ribbon", cam, () =>
    ribbonPath(
      h.pts.map((p) => project(cam, p)),
      (i) => h.r[i]!,
      TOL,
    ),
  );

/** A thread's middle on the page. */
const middlePath = (cam: Camera, h: Thread): P.Path =>
  outlined(h, "middle", cam, () => curve(h.pts.map((p) => project(cam, p))));

/**
 * A limb's outline on the page, rounded at every step so that it holds
 * however tightly it bends. With a line drawn round it, its one edge
 * instead, since a line would go round every step.
 */
const limbPath = (b: CnidarianBuild, cam: Camera, h: Thread): P.Path =>
  b.outline === undefined
    ? outlined(h, "swept", cam, () => sweptPath(cam, h.pts, h.r, TOL))
    : threadPath(cam, h);

/**
 * The thickest, from its middle, that a tentacle is a line of its own,
 * as a whisker is: an outline round the animal adds none to it, which
 * would be wider than what it outlines.
 */
const HAIR = 0.025;

const isHair = (b: CnidarianBuild): boolean => b.q.thickness <= HAIR;

/** The steps an anemone's tentacle is drawn in; the one that feeds bends further. */
const PLAIN_STEPS = 8;

/** The most tentacles drawn each as a mark of its own. */
const SINGLY = 24;

/** How many tones tentacles that hang together are told apart by. */
const TONES = 3;

/** A tentacle's tone among those, scattered so neighbors differ. */
const toneOf = (t: Hung): number =>
  Math.floor(TONES * scatter(Number(t.key.slice(1)), 0.4142));

/**
 * The width of the line that draws tentacles within the tolerance of
 * their taper, when they are drawn with no line round them: a line has
 * one edge to a side where a filled thread has two, so it is half the
 * drawing. Otherwise none.
 */
function lineWidth(own: readonly Hung[], bare: boolean): number | undefined {
  if (!bare) {
    return undefined;
  }
  let [lo, hi] = [Infinity, 0];
  for (const t of own) {
    for (const r of t.r) {
      [lo, hi] = [Math.min(lo, r), Math.max(hi, r)];
    }
  }
  return (hi - lo) / 2 <= TOL ? lo + hi : undefined;
}

/**
 * Tentacles as marks: a few each on its own, and many as one mark to a
 * ring and tone. Hundreds of marks would each have to be reckoned with
 * by every label laid out beside them, and one thread of a fringe is
 * told from the next by nothing but its tone. With no line round them
 * (`bare`), threads that taper less than the tolerance are drawn as
 * lines down their middles.
 */
function fringe(
  list: readonly Hung[],
  all: number,
  cam: Camera,
  paint: ReturnType<typeof filler>,
  fill: (t: Hung, tone: number) => string,
  bare = false,
): Element[] {
  const shade = (t: Hung): string =>
    fill(t, 0.07 * ((toneOf(t) + 0.5) / TONES - 0.5));
  const mark = (own: readonly Hung[], key: string): Element => {
    const width = lineWidth(own, bare);
    return width === undefined
      ? paint(
          own.flatMap((t) => threadPath(cam, t)),
          key,
          shade(own[0]!),
        )
      : stroked(
          own.flatMap((t) => middlePath(cam, t)),
          key,
          shade(own[0]!),
          width,
        );
  };
  if (all <= SINGLY) {
    return list.map((t) => mark([t], t.key));
  }
  const tufts = new Map<string, Hung[]>();
  for (const t of list) {
    const key = `ring${(t.row ?? 0) + 1}tone${toneOf(t) + 1}`;
    tufts.set(key, [...(tufts.get(key) ?? []), t]);
  }
  return [...tufts].map(([key, own]) => mark(own, key));
}

/** A curve's points with `per` to each step, rounded through them. */
function finer(q: readonly Vec[], per: number): Vec[] {
  const n = q.length - 1;
  const out: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const [a, p, r, c] = [
      q[Math.max(0, i - 1)]!,
      q[i]!,
      q[i + 1]!,
      q[Math.min(n, i + 2)]!,
    ];
    for (let j = 0; j < per; j++) {
      const t = j / per;
      const way = (k: 0 | 1): number =>
        p[k] +
        0.5 *
          t *
          (r[k] -
            a[k] +
            t *
              (2 * a[k] -
                5 * p[k] +
                4 * r[k] -
                c[k] +
                t * (3 * (p[k] - r[k]) + c[k] - a[k])));
      out.push([way(0), way(1)]);
    }
  }
  out.push(q[n]!);
  return out;
}

/** How each kind of mouth arm is gathered: folds to a bell's width of its length, and how deep they are cut. */
const FOLDS = {
  tapered: { many: 15, deep: 0.15 },
  frilled: { many: 11, deep: 0.34 },
  curtains: { many: 9, deep: 0.2 },
} as const;

/**
 * A mouth arm: a ribbon whose two edges are gathered into folds, deeper
 * for a frilled arm than a stiff one. A stiff or a frilled one has a
 * trough down its middle; a curtain hangs in pleats along its length.
 */
function armEl(
  b: CnidarianBuild,
  cam: Camera,
  arm: Hung,
  k: number,
  fill: string,
): Element {
  const paint = filler(b.outline);
  const bare = b.outline === undefined ? {} : { stroke: null };
  const { many: each, deep } = FOLDS[b.arms];
  const many = Math.max(5, each * b.q.arms);
  const steps = arm.pts.length - 1;
  const per = Math.max(1, Math.ceil((many * 8) / steps));
  const fine = finer(
    arm.pts.map((p) => project(cam, p)),
    per,
  );
  const last = fine.length - 1;
  const width = (u: number): number => {
    const f = u * steps;
    const m = Math.min(steps - 1, Math.floor(f));
    return lerp(arm.r[m]!, arm.r[m + 1]!, f - m);
  };
  const edge = (i: number, side: -1 | 1): number => {
    const u = i / last;
    const fold = libm.sin(
      2 * Math.PI * (many * u + k * 0.37 + (side === 1 ? 0.4 : 0)),
    );
    return width(u) * 0.8 * (1 + deep * fold * Math.min(1, 5 * u));
  };
  const light = lightnessOf(fill) > 0.5 ? -1 : 1;
  /** A line down the arm, a share of its half width to one side. */
  const down = (share: number, to: number): P.Path => {
    const pts: Vec[] = [];
    for (let i = Math.round(0.03 * last); i <= to * last; i += 2) {
      const [a, c] = [fine[Math.max(0, i - 2)]!, fine[Math.min(last, i + 2)]!];
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      const u = i / last;
      const w =
        width(u) *
        0.8 *
        (share + 0.1 * libm.sin(2 * Math.PI * (2.4 * u + share * 2 + k)));
      const p = fine[i]!;
      pts.push([
        p[0] - ((c[1] - a[1]) / l) * w,
        p[1] + ((c[0] - a[0]) / l) * w,
      ]);
    }
    return curve(pts);
  };
  return group({ key: arm.key }, [
    paint(ribbonPath(fine, edge, TOL), "frill", fill),
    ...(b.arms === "curtains"
      ? [
          stroked(
            [-0.56, -0.2, 0.18, 0.55].flatMap((x, i) =>
              down(x, [0.82, 0.93, 0.9, 0.78][i]!),
            ),
            "pleats",
            toned(fill, 0.1 * light),
            0.026,
          ),
        ]
      : [
          paint(
            ribbonPath(fine, (i, side) => edge(i, side) * 0.46, TOL),
            "trough",
            toned(fill, 0.08 * light),
            bare,
          ),
          stroked(down(0, 0.86), "groove", toned(fill, 0.15 * light), 0.014),
        ]),
  ]);
}

/** A closed loop on the floor of a medusa's stomach, as a gonad lies. */
function gonadRing(
  b: CnidarianBuild,
  md: Medusa,
  a: number,
): { pts: V3[]; width: number } {
  const span = 2 * b.q.gonads;
  // Its cross reaches half its width from the axis; each lies within a
  // quarter of it, open toward the axis where it is a horseshoe.
  const r = span * 0.235;
  const c = span * 0.5 - r;
  const n = md.inner.length - 1;
  const open = b.gonads === "horseshoes" ? 52 : 0;
  const pts: V3[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = a + 180 + open + ((360 - 2 * open) * i) / 24;
    const x = c * libm.cos(a * DEG) + r * libm.cos(t * DEG);
    const y = c * libm.sin(a * DEG) + r * libm.sin(t * DEG);
    const away = Math.hypot(x, y);
    // On the underside's surface, as far from the axis as it is.
    let k = 0;
    while (k < n && md.inner[k]![0] < away) {
      k++;
    }
    pts.push([x, y, md.inner[k]![1] + 0.05]);
  }
  return { pts, width: r * 0.62 };
}

interface Depthed {
  readonly el: Element;
  readonly y: number;
}

/** Elements farthest first. */
const farFirst = (els: readonly Depthed[]): Element[] =>
  els.toSorted((p, q) => q.y - p.y).map(({ el }) => el);

const middleY = (pts: readonly V3[]): number =>
  pts.reduce((t, p) => t + p[1], 0) / pts.length;

function drawMedusa(b: CnidarianBuild, md: Medusa): Element[] {
  const { cam, round, outer, inner } = md;
  const c = b.colors;
  const paint = filler(b.outline);
  const above = b.view === "above";
  const solid = 1 - b.clarity;
  const edge = b.outline ?? edgeOf(c.body);
  const top = project(cam, [0, 0, outer[0]![1]])[1];
  const low = project(cam, [0, 0, outer.at(-1)![1]])[1];
  /** A veil over the bell: thin in the middle, dense at its edge. */
  const veiled = (color: string, a0: number, a1: number, rim = color) =>
    above
      ? radial([0, 0], 1.04, [
          [0, veil(color, a0)],
          [0.6, veil(color, a0)],
          [1, veil(rim, a1)],
        ])
      : linear(
          [0, top],
          [0, low - 0.12],
          [
            [0, veil(color, lerp(a0, a1, 0.55))],
            [0.4, veil(color, a0)],
            [0.72, veil(color, lerp(a0, a1, 0.4))],
            [1, veil(rim, a1)],
          ],
        );
  const near = (a: number): boolean => above || libm.sin(a * DEG) < 0.02;

  // Tentacles, the far ones behind the bell and the near ones before it.
  const tone = tonesOf(c.tentacles);
  const pads = (want: boolean): Element[] =>
    md.pedalia
      .filter((t) => near(t.a) === want)
      .map((t) =>
        paint(
          threadPath(cam, t),
          t.key,
          want
            ? mix(c.body, c.organs, 0.25)
            : toned(mix(c.body, c.organs, 0.25), -0.08),
        ),
      );
  const hung = (want: boolean): Element[] =>
    fringe(
      md.tentacles.filter((t) => near(t.a) === want),
      md.tentacles.length,
      cam,
      isHair(b) ? filler(undefined) : paint,
      (t, by) => toned(near(t.a) ? tone.base : tone.shade, by),
      isHair(b) || b.outline === undefined,
    );

  // Within: the stomach and what it holds, seen through the bell.
  const floor = (s: number, a: number): Vec =>
    project(cam, on(inner, round, s, a));
  const loop = (s: number, n = 48): Vec[] =>
    Array.from({ length: n }, (_, i) => floor(s, (360 * i) / n));
  const organs: Element[] = [];
  const within = clamp(0.3 + 0.6 * b.clarity);
  if (b.form === "box") {
    // Four pockets run down the walls from the stomach, parted at the
    // corners; a leaf-shaped gonad hangs on each side of each partition.
    const pockets: Depthed[] = QUARTERS.map((quarter, i) => {
      const a = round.yaw + quarter;
      const pts = patch(
        cam,
        inner,
        round,
        wedge(
          a,
          0.2,
          0.9,
          (t) => 30 * libm.pow(libm.sin(Math.PI * clamp(0.12 + 0.84 * t)), 0.5),
        ),
      );
      return {
        y: libm.sin(a * DEG),
        el: paint(curve(ccw(pts), true), `pouch${i + 1}`, veil(c.organs, 0.26)),
      };
    });
    organs.push(group({ key: "pouches" }, farFirst(pockets)));
    const leaves: Depthed[] = QUARTERS.flatMap((quarter, i) =>
      ([-1, 1] as const).map((side, j) => {
        const a = round.yaw + 45 + quarter + side * 11;
        const pts = patch(
          cam,
          inner,
          round,
          wedge(
            a,
            0.34,
            0.84,
            (t) => 6.5 * libm.pow(libm.sin(Math.PI * t), 0.6),
          ),
        );
        return {
          y: libm.sin(a * DEG),
          el: paint(
            curve(ccw(pts), true),
            `gonad${2 * i + j + 1}`,
            veil(c.gonads, 0.8),
          ),
        };
      }),
    );
    organs.push(group({ key: "gonads" }, farFirst(leaves)));
    organs.push(
      paint(curve(ccw(loop(0.2)), true), "stomach", veil(c.organs, 0.55)),
    );
  } else {
    organs.push(
      paint(
        curve(ccw(loop(clamp(b.q.gonads * 1.12, 0.2, 0.5))), true),
        "stomach",
        veil(c.organs, 0.2 + 0.25 * within),
      ),
    );
    const s0 = clamp(b.q.gonads * 1.0, 0.18, 0.45);
    if (b.canals === "branched") {
      organs.push(canalsEl(b, md, s0, veil(c.organs, 0.75)));
    } else {
      const pouches: Depthed[] = Array.from({ length: 16 }, (_, i) => {
        const a = round.yaw + 22.5 * i;
        const pts = patch(
          cam,
          inner,
          round,
          wedge(a, s0 * 0.96, 0.86, () => 9.2),
        );
        return {
          y: libm.sin(a * DEG),
          el: paint(
            closed(pts),
            `pouch${i + 1}`,
            veil(c.organs, i % 2 === 0 ? 0.3 : 0.2),
          ),
        };
      });
      organs.push(group({ key: "pouches" }, farFirst(pouches)));
    }
    const rings: Depthed[] = QUARTERS.map((quarter, i) => {
      const a = round.yaw + 45 + quarter;
      const { pts, width } = gonadRing(b, md, a);
      const q = pts.map((p) => project(cam, p));
      return {
        y: middleY(pts),
        el: stroked(
          curve(q),
          `gonad${i + 1}`,
          near(a) ? c.gonads : toned(c.gonads, -0.05),
          width * (above ? 1 : 0.7),
        ),
      };
    });
    organs.push(
      group(
        { key: "gonads", opacity: clamp(0.55 + 0.45 * b.clarity) },
        farFirst(rings),
      ),
    );
  }

  // The mouth on its stalk, and the arms round it.
  // A pale arm's shade as tones have it is gray beside its own warm light.
  const armTone = { base: tonesOf(c.arms).base, shade: toned(c.arms, -0.07) };
  const arms = md.arms.map((arm, k): Depthed => ({
    y: middleY(arm.pts),
    el: armEl(b, cam, arm, k, near(arm.a) ? armTone.base : armTone.shade),
  }));
  const mouthAt = project(cam, md.stalk.pts.at(-1)!);
  const mr = md.stalk.r.at(-1)!;
  const stalk = [
    paint(
      threadPath(cam, md.stalk),
      "manubrium",
      b.form === "box" ? veil(c.organs, 0.8) : armTone.shade,
    ),
  ];
  const lips =
    b.form === "box"
      ? QUARTERS.map((quarter, i) => {
          const a = (round.yaw + quarter) * DEG;
          const e = md.stalk.pts.at(-1)!;
          const lip = thread(
            [e[0] + 0.05 * libm.cos(a), e[1] + 0.05 * libm.sin(a), e[2] + 0.06],
            (u) => hanging(round.yaw + quarter, 10 + 40 * u, 0),
            0.2,
            (u) => 0.055 * (1 - 0.6 * u),
            8,
          );
          return {
            y: libm.sin(a),
            el: paint(
              threadPath(cam, lip),
              `lip${i + 1}`,
              toned(c.organs, -0.03),
            ),
          };
        })
      : [];
  const mouth = [
    ...(lips.length === 0 ? [] : [group({ key: "lips" }, farFirst(lips))]),
    paint(
      P.ellipse(mouthAt[0], mouthAt[1], mr * 0.62, mr * (above ? 0.62 : 0.3)),
      "mouth",
      toned(b.form === "box" ? c.organs : c.arms, -0.26),
      b.outline === undefined ? {} : { stroke: null },
    ),
  ];
  const center = above
    ? // Straight down the axis the arms lie below the mouth, which the
      // stalk and the stomach's floor cover.
      [...farFirst(arms), ...mouth]
    : [
        ...farFirst(arms.filter((x) => x.y >= 0)),
        ...stalk,
        ...mouth,
        ...farFirst(arms.filter((x) => x.y < 0)),
      ];

  // The bell over it all, its clefts drawn round.
  const step = 360 / (b.form === "box" ? 96 : Math.max(320, b.lappets * 12));
  const bell = line(ccw(outlineOf(cam, outer, round, md.hem, step)), true);
  const cavity = line(ccw(outlineOf(cam, inner, round)), true);
  const lobes: Element[] = [];
  const arcs = (from: number, to: number): number[] =>
    Array.from(
      { length: Math.round((to - from) / step) + 1 },
      (_, i) => from + i * step,
    );
  const [a0, a1] = above ? [0, 360] : [180, 360];
  if (b.form === "jellyfish") {
    const ring = arcs(a0, a1);
    lobes.push(
      paint(
        line(
          [
            ...ring.map((a) => project(cam, md.hem(a))),
            ...ring
              .toReversed()
              .map((a) => project(cam, on(outer, round, 0.95, a))),
          ],
          true,
        ),
        "lappets",
        veil(c.margin, 0.35 + 0.35 * solid),
        b.outline === undefined ? {} : { stroke: null },
      ),
    );
  } else {
    // The velarium, a shelf turned in from the margin, seen through it.
    const shelf = (k: number): Vec[] =>
      Array.from({ length: 72 }, (_, i) => {
        const p = on(outer, round, 1, i * 5);
        return project(cam, [p[0] * k, p[1] * k, p[2] + 0.05 * (1 - k)]);
      });
    lobes.push(
      paint(
        [...closed(shelf(1)), ...P.reversePath(closed(shelf(0.66)))],
        "velarium",
        veil(c.margin, 0.3),
        b.outline === undefined ? {} : { stroke: null },
      ),
    );
  }
  const marks: Element[] = [];
  if (b.rays > 0) {
    const half = (360 / b.rays) * 0.25;
    const rays: Depthed[] = Array.from({ length: b.rays }, (_, i) => {
      const a = round.yaw + (360 * (i + 0.5)) / b.rays;
      const pts = patch(
        cam,
        outer,
        round,
        wedge(a, 0.2, 0.93, (t) => half * lerp(0.75, 1, t)),
      );
      return {
        y: libm.sin(a * DEG),
        el: paint(
          closed(pts),
          `ray${i + 1}`,
          veil(c.mark, 0.55),
          b.outline === undefined ? {} : { stroke: null },
        ),
      };
    });
    marks.push(
      group(
        { key: "rays" },
        farFirst(rays.filter(({ y }) => above || y < 0.2)),
      ),
    );
  }
  // The sense organs, each in its niche.
  const many = b.form === "box" ? 4 : b.lobes;
  const senses: Depthed[] = Array.from({ length: many }, (_, i) => {
    const a = round.yaw + (360 * i) / many;
    const s = b.form === "box" ? 0.86 : 0.985;
    const p = project(cam, on(outer, round, s, a));
    const tilt = above ? 1 : 0.8;
    return {
      y: libm.sin(a * DEG),
      el: group({ key: `rhopalium${i + 1}` }, [
        ...(b.form === "box"
          ? [
              paint(
                shape(`niche ${tilt}`, () =>
                  P.ellipse(0, 0, 0.055, 0.075 * tilt),
                ),
                "niche",
                veil(edge, 0.55),
                {
                  ...(b.outline === undefined ? {} : { stroke: null }),
                  at: [p[0], p[1] + 0.01],
                },
              ),
              path(
                shape("eyes", () => P.ellipse(0, 0, 0.024, 0.032)),
                {
                  key: "eyes",
                  fill: "#2b1c18",
                  stroke: null,
                  at: [p[0], p[1] - 0.012],
                },
              ),
            ]
          : [
              path(
                shape(`club ${tilt}`, () =>
                  P.ellipse(0, 0, 0.026, 0.026 * tilt),
                ),
                {
                  key: "club",
                  fill: toned(edgeOf(c.margin), -0.14),
                  stroke: null,
                  at: p,
                },
              ),
            ]),
      ]),
    };
  });
  const seen = senses.filter(({ y }) => above || y < 0.1 || b.form === "box");
  const gleam = above
    ? []
    : [
        path(
          curve(
            ccw(
              patch(
                cam,
                outer,
                round,
                wedge(212, 0.24, 0.66, (t) => 7 * libm.sin(Math.PI * t)),
              ),
            ),
            true,
          ),
          {
            key: "gleam",
            fill: veil("#ffffff", 0.2 + 0.14 * b.clarity),
            stroke: null,
          },
        ),
      ];
  const rimWidth = 0.021;
  const tentacleLayers = (want: boolean): Element[] => {
    const own = hung(want);
    const p = pads(want);
    return [
      ...(own.length === 0
        ? []
        : [group({ key: want ? "tentacles" : "tentaclesFar" }, own)]),
      ...(p.length === 0
        ? []
        : [group({ key: want ? "pedalia" : "pedaliaFar" }, p)]),
    ];
  };
  const back = path(cavity, {
    key: "subumbrella",
    fill: veiled(toned(c.body, -0.1), 0.1 + 0.34 * solid, 0.16 + 0.42 * solid),
    stroke: null,
  });
  return [
    ...tentacleLayers(false),
    back,
    ...(b.form === "box" ? lobes : []),
    ...(above
      ? b.form === "box"
        ? [...tentacleLayers(true), ...organs, ...center]
        : [...tentacleLayers(true), ...center, ...organs]
      : [...center, ...organs, ...tentacleLayers(true)]),
    path(bell, {
      key: "exumbrella",
      fill: veiled(c.body, 0.1 + 0.5 * solid, 0.34 + 0.56 * solid, c.margin),
      stroke: null,
    }),
    ...marks,
    ...gleam,
    ...(b.form === "box" ? [] : lobes),
    stroked(
      bell,
      "margin",
      edge,
      b.outline === undefined ? rimWidth : 0,
      b.outline === undefined ? {} : { pen: INTERIOR * 1.5 },
    ),
    group({ key: "rhopalia" }, farFirst(seen)),
  ];
}

/**
 * A moon jelly's canals, from its stomach to the ring canal at its edge:
 * a straight one on each adradius, and on each of the eight radii
 * between a straight one with a branching one either side, as a
 * pitchfork.
 */
function canalsEl(
  b: CnidarianBuild,
  md: Medusa,
  s0: number,
  color: string,
): Element {
  const { cam, round, inner } = md;
  const above = b.view === "above";
  const run = (pts: readonly (readonly [number, number])[]): P.Path =>
    P.smooth(patch(cam, inner, round, pts));
  const end = 0.93;
  const lines: P.Path[] = [];
  for (let i = 0; i < 8; i++) {
    const a = round.yaw + 45 * i;
    lines.push(
      run([
        [s0, a],
        [lerp(s0, end, 0.5), a],
        [end, a],
      ]),
    );
    lines.push(
      run([
        [s0, a + 22.5],
        [lerp(s0, end, 0.5), a + 22.5],
        [end, a + 22.5],
      ]),
    );
    for (const side of [-1, 1] as const) {
      const fork = lerp(s0, end, 0.42);
      lines.push(
        run([
          [s0 * 1.04, a + side * 2],
          [lerp(s0, end, 0.2), a + side * 6],
          [fork, a + side * 8.5],
          [end, a + side * 7],
        ]),
      );
      lines.push(
        run([
          [fork, a + side * 8.5],
          [lerp(s0, end, 0.68), a + side * 12.5],
          [end, a + side * 14],
        ]),
      );
    }
  }
  const ring = curve(
    ccw(
      Array.from({ length: 60 }, (_, i) =>
        project(cam, on(inner, round, end, i * 6)),
      ),
    ),
    true,
  );
  return group({ key: "canals", opacity: above ? 0.9 : 0.6 }, [
    stroked(lines.flat(), "radial", color, 0.012),
    stroked(ring, "ringCanal", color, 0.016),
  ]);
}

// ----- The medusa cut in half ------------------------------------------------------------

/** A run along the bell's wall, a share `deep` of the way through it. */
function within(md: Medusa, s: number, deep: number, side: 1 | -1): Vec {
  const o = along(md.outer, s);
  const i = along(md.inner, s);
  return [side * lerp(o[0], i[0], deep), lerp(o[1], i[1], deep)];
}

/** The tentacles a medusa cut in half shows: those in its plane and beyond it. */
function beyondCut(b: CnidarianBuild, md: Medusa): Hung[] {
  const box = b.form === "box";
  const shown = md.tentacles.filter((_, i) =>
    box
      ? true
      : b.clusters > 0
        ? i % 6 === 0
        : i % Math.max(1, Math.round(b.tentacles / 24)) === 0,
  );
  return shown.filter((t) => libm.sin(t.a * DEG) >= -0.05);
}

function cutMedusa(b: CnidarianBuild, md: Medusa): Element[] {
  const { outer, inner } = md;
  const c = b.colors;
  const paint = filler(b.outline);
  const box = b.form === "box";
  const jelly = mix(c.body, "#dfe9ee", 0.35);
  const skin = edgeOf(c.body);
  const shares = (from: number, to: number, n = 30): number[] =>
    Array.from({ length: n + 1 }, (_, i) => lerp(from, to, i / n));
  const across = (m: Meridian): Vec[] => [
    ...m.toReversed().map(([r, h]): Vec => [-r, h]),
    ...m.slice(1).map(([r, h]): Vec => [r, h]),
  ];
  const wall = line([...across(outer), ...across(inner).toReversed()], true);
  // The stomach, a room in the floor of the jelly, drawn out to the edge.
  const wide = clamp(box ? 0.24 : b.q.gonads * 1.15, 0.2, 0.46);
  const deepOf = (s: number): readonly [number, number] => {
    const room = 1 - smoothstep((s - wide * 0.6) / (wide * 0.75));
    const thin = box
      ? [0.3, 0.76]
      : b.canals === "pouches"
        ? [0.42, 0.78]
        : [0.55, 0.75];
    return [lerp(thin[0]!, 0.5, room), lerp(thin[1]!, 0.93, room)];
  };
  const end = 0.95;
  const room = (from: number, to: number, side: 1 | -1): Vec[] => [
    ...shares(from, to).map((s) => within(md, s, deepOf(s)[0], side)),
    ...shares(from, to)
      .toReversed()
      .map((s) => within(md, s, deepOf(s)[1], side)),
  ];
  // The stomach's lining, a clear step darker than the jelly round it.
  const hollow = toned(
    c.organs,
    Math.min(0, lightnessOf(jelly) - 0.2 - lightnessOf(c.organs)),
  );
  const sides = [1, -1] as const;
  const stomach = line(
    ccw([
      ...shares(0, wide)
        .toReversed()
        .map((s) => within(md, s, deepOf(s)[0], -1)),
      ...shares(0, wide).map((s) => within(md, s, deepOf(s)[0], 1)),
      ...shares(0, wide)
        .toReversed()
        .map((s) => within(md, s, deepOf(s)[1], 1)),
      ...shares(0, wide).map((s) => within(md, s, deepOf(s)[1], -1)),
    ]),
    true,
  );
  const branches = sides.map((side, i) =>
    paint(
      closed(room(wide * 0.98, end, side)),
      `${b.canals === "pouches" || box ? "pouch" : "canal"}${i + 1}`,
      hollow,
      b.outline === undefined ? {} : { stroke: null },
    ),
  );
  // The stalk's two walls, with the throat between them.
  const roof = within(md, 0, 0.9, 1)[1];
  const e = md.stalk.pts.at(-1)![2];
  const throat = box ? 0.05 : 0.055;
  const lip = box ? 0.14 : 0.16;
  const from = inner[0]![1] + 0.015;
  const wallSide = (side: 1 | -1): Vec[] => [
    [side * (lip + 0.08), from],
    [side * (lip + 0.01), lerp(from, e, 0.22)],
    [side * lip * 0.94, lerp(from, e, 0.6)],
    [side * lip, lerp(from, e, 0.9)],
    [side * lerp(throat, lip, 0.55), e - 0.02],
  ];
  const stalkWall = curve(
    ccw([...wallSide(1), ...wallSide(-1).toReversed()]),
    true,
  );
  const gullet = line(
    ccw([
      [-throat * 1.3, roof + 0.03],
      [throat * 1.3, roof + 0.03],
      [throat, lerp(roof, e, 0.4)],
      [throat * 1.05, e - 0.022],
      [-throat * 1.05, e - 0.022],
      [-throat, lerp(roof, e, 0.4)],
    ]),
    true,
  );
  // A gonad either side, folded, on the stomach's floor; a box
  // jellyfish's hang in the pockets down its walls.
  const gonads = sides.map((side, i) => {
    const [s0, s1] = box ? [0.36, 0.8] : [wide * 0.3, wide * 0.92];
    const ridge = shares(s0, s1, 28).map((s, j) => {
      const [lo, hi] = deepOf(s);
      const t = j / 28;
      const swell = libm.pow(libm.sin(Math.PI * t), 0.6);
      return within(
        md,
        s,
        lerp(
          hi,
          lo,
          swell * (box ? 0.8 : 0.6 + 0.16 * libm.cos(t * Math.PI * 6)),
        ),
        side,
      );
    });
    const base = shares(s0, s1, 14)
      .toReversed()
      .map((s) => within(md, s, deepOf(s)[1], side));
    return paint(
      curve(ccw([...ridge, ...base]), true),
      `gonad${i + 1}`,
      c.gonads,
    );
  });
  const ends: Element[] = sides.flatMap((side, i) => {
    const p = within(md, end, 0.62, side);
    if (box) {
      const q = outer.at(-1)!;
      const shelf: Vec[] = [
        [side * q[0], q[1] + 0.05],
        [side * (q[0] - 0.16), q[1] + 0.055],
        [side * (q[0] - 0.36), q[1] + 0.1],
        [side * (q[0] - 0.17), q[1] + 0.008],
        [side * q[0], q[1] - 0.012],
      ];
      return [
        paint(
          curve(ccw(shelf), true),
          `velarium${i + 1}`,
          mix(jelly, c.margin, 0.5),
        ),
      ];
    }
    return b.canals === "pouches"
      ? []
      : [
          paint(
            P.circle(p[0], p[1], 0.026),
            `ring${i + 1}`,
            toned(c.organs, -0.06),
          ),
        ];
  });
  const cam: Camera = { cos: 1, sin: 0 };
  // What hangs, on the plane of the cut: one tentacle at each edge, and
  // the two arms beyond the cut.
  const tone = tonesOf(c.tentacles);
  const hair = isHair(b) ? filler(undefined) : paint;
  const beyond = beyondCut(b, md);
  const armTone = tonesOf(c.arms);
  const senses = sides.map((side, i) => {
    const at = box
      ? within(md, 0.86, 0.02, side)
      : ([side * outer.at(-1)![0], outer.at(-1)![1]] as Vec);
    return path(
      P.ellipse(at[0], at[1], box ? 0.035 : 0.03, box ? 0.05 : 0.03),
      {
        key: `rhopalium${i + 1}`,
        fill: box ? "#2b1c18" : toned(edgeOf(c.margin), -0.14),
        stroke: null,
      },
    );
  });
  return [
    group(
      { key: "tentacles" },
      fringe(
        beyond,
        beyond.length,
        cam,
        hair,
        (_t, by) => toned(tone.base, by),
        isHair(b) || b.outline === undefined,
      ),
    ),
    ...(md.pedalia.length === 0
      ? []
      : [
          group(
            { key: "pedalia" },
            md.pedalia
              .filter((t) => libm.sin(t.a * DEG) >= -0.05)
              .map((t) =>
                paint(threadPath(cam, t), t.key, mix(c.body, c.organs, 0.25)),
              ),
          ),
        ]),
    // The far wall of the hollow under the bell.
    path(line(across(inner), true), {
      key: "subumbrella",
      fill: veil(toned(c.body, -0.12), 0.42),
      stroke: null,
    }),
    ...farFirst(
      md.arms
        .filter((arm) => libm.sin(arm.a * DEG) > 0)
        .map((arm, k) => ({
          y: middleY(arm.pts),
          el: armEl(b, cam, arm, k, armTone.base),
        })),
    ),
    paint(wall, "mesoglea", jelly),
    stroked(line(across(outer)), "exumbrella", skin, 0.034),
    stroked(line(across(inner)), "lining", toned(skin, -0.1), 0.02),
    group(
      { key: b.canals === "pouches" || box ? "pouches" : "canals" },
      branches,
    ),
    paint(
      stalkWall,
      "manubrium",
      box ? mix(jelly, c.organs, 0.6) : armTone.shade,
    ),
    paint(
      stomach,
      "stomach",
      hollow,
      b.outline === undefined ? {} : { stroke: null },
    ),
    paint(
      gullet,
      "mouth",
      toned(hollow, -0.12),
      b.outline === undefined ? {} : { stroke: null },
    ),
    group({ key: "gonads" }, gonads),
    ...(ends.length === 0
      ? []
      : [group({ key: box ? "velarium" : "ringCanal" }, ends)]),
    group({ key: "rhopalia" }, senses),
  ];
}

// ----- The polyp -------------------------------------------------------------------------

export interface Polyp {
  readonly cam: Camera;
  readonly round: Round;
  /** The column, from the edge of its disc (a hydra's, its mouth) to its foot. */
  readonly column: Meridian;
  readonly radius: number;
  readonly height: number;
  /** How far in it is drawn. */
  readonly withdrawn: number;
  readonly gape: number;
  readonly tentacles: readonly Hung[];
  readonly food?: { readonly at: V3; readonly size: number };
  readonly mouth: V3;
  readonly buds: readonly {
    readonly stem: Thread;
    readonly tentacles: readonly Hung[];
    readonly side: 1 | -1;
  }[];
}

/** The direction that leans `out` degrees from straight up, away from the axis where it faces `a`, and `side` degrees round it. */
function reaching(a: number, out: number, side: number): V3 {
  const [x, y, h] = hanging(a, out, side);
  return [x, y, -h];
}

/** A hydra's mouth cone, as tall over the column's radius. */
const HYPOSTOME = 1.15;

function columnOf(
  b: CnidarianBuild,
  w: number,
): {
  column: Vec[];
  radius: number;
  height: number;
} {
  const n = 40;
  if (b.form === "hydra") {
    const height = 2 * lerp(1, 0.26, w);
    const radius = b.q.width * lerp(1, 2.1, w);
    const cone = radius * HYPOSTOME * lerp(1, 0.6, w);
    const pts: Vec[] = [];
    // The mouth cone, a dome on the ring the tentacles stand on.
    for (let i = 0; i <= 10; i++) {
      const t = (i / 10) * 90 * DEG;
      pts.push([
        0.9 * radius * libm.sin(t),
        height + cone * (libm.pow(libm.cos(t), 0.85) || 0),
      ]);
    }
    for (let i = 1; i <= n; i++) {
      const v = 1 - i / n;
      // Fullest where it digests; below, a narrow stalk to the foot.
      const belly = smoothstep((v - 0.2) / 0.2);
      const slim =
        lerp(0.6, 1, belly) *
        (1 + 0.1 * libm.sin(Math.PI * clamp((v - 0.3) / 0.7)));
      const foot = 0.42 * libm.exp(-libm.pow(v / 0.045, 2));
      const round = Math.sqrt(1 - libm.pow(clamp((0.12 - v) / 0.12), 2) * w);
      pts.push([
        radius *
          lerp(slim + foot, (1.12 - 0.2 * libm.pow(2 * v - 1, 2)) * round, w) *
          lerp(0.9, 1, clamp((1 - v) * 14)),
        height * v,
      ]);
    }
    return { column: even(pts, 60), radius, height };
  }
  const height = 2 * lerp(1, 0.46, w);
  const radius = b.q.width * lerp(1, 1.12, w);
  const pts: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const v = 1 - i / n;
    const open =
      1 +
      0.14 * libm.pow(1 - v, 5) -
      0.07 * libm.sin(Math.PI * v) +
      0.05 * libm.pow(v, 10);
    // Drawn in, the rim closes over the disc like a purse.
    const shut =
      v < 0.35
        ? 1 + 0.16 * libm.pow(1 - v / 0.35, 2.2)
        : Math.sqrt(Math.max(0.02, 1 - libm.pow((v - 0.35) / 0.652, 2.3)));
    pts.push([radius * lerp(open, shut, w), height * v]);
  }
  return { column: even(pts, 48), radius, height };
}

/**
 * The two angles, where it sets out and how far it bends over, that end
 * a thread nearest a point: its length is its own, so it needs both to
 * reach a mouth beside its root.
 */
function bendTo(
  draw: (out: number, bend: number) => Thread,
  target: V3,
): readonly [number, number] {
  const miss = (out: number, bend: number): number => {
    const p = draw(out, bend).pts.at(-1)!;
    return Math.hypot(p[0] - target[0], p[1] - target[1], p[2] - target[2]);
  };
  let best: readonly [number, number] = [40, 180];
  let least = Infinity;
  const tryOne = (out: number, bend: number): void => {
    const d = miss(out, bend);
    if (d < least - 1e-9) {
      least = d;
      best = [out, bend];
    }
  };
  for (let out = -20; out <= 100; out += 15) {
    for (let bend = 30; bend <= 400; bend += 15) {
      tryOne(out, bend);
    }
  }
  for (let step = 8; step > 0.04; step *= 0.6) {
    const [o, k] = best;
    for (const [x, y] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ] as const) {
      tryOne(o + x * step, k + y * step);
    }
  }
  return best;
}

/** Which way the feeding tentacle faces: toward the viewer, on the side the animal faces. */
const FEEDER = -38;

/**
 * A tentacle that bends over to the mouth at a meal: its share of the
 * feeder's bend, and how it is drawn at any angles it points at.
 */
interface Feeder {
  readonly i: number;
  readonly share: number;
  readonly make: (
    way: (u: number) => number,
    beside: (u: number) => number,
  ) => Thread;
  readonly open: (u: number) => number;
  readonly side: (u: number) => number;
  /** The angles it points at bent right over the mouth. */
  readonly over: () => (u: number) => number;
}

/** A polyp with no meal under way, and what a meal moves. */
interface Fasting {
  readonly polyp: Polyp;
  /** The tentacle that feeds. */
  readonly feeder: number;
  /** Those that bend, the feeder among them; none when it is drawn in. */
  readonly bending: readonly Feeder[];
}

export function solvePolyp(b: CnidarianBuild): Polyp {
  return fed(b, fasting(b));
}

/**
 * A polyp at its meal's phase: from it fasting, only the tentacles that
 * bend solved again, the mouth opened and the morsel carried. All else
 * is the same object it was, so what draws it is drawn once.
 */
function fed(b: CnidarianBuild, f: Fasting): Polyp {
  const meal = mealAt(b.feed === 0 ? 0 : cycle(b.feed).phase);
  const rest = f.polyp;
  const tentacles = [...rest.tentacles];
  if (meal.bend > 0) {
    for (const t of f.bending) {
      const share = meal.bend * t.share;
      const to = t.over();
      const was = rest.tentacles[t.i]!;
      tentacles[t.i] = {
        key: was.key,
        a: was.a,
        ...(was.row === undefined ? {} : { row: was.row }),
        ...t.make(
          (u) => lerp(t.open(u), to(u), share),
          (u) => t.side(u) * (1 - share),
        ),
      };
    }
  }
  const tip = tentacles[f.feeder]?.pts.at(-1);
  const food =
    tip === undefined || meal.food <= 0.02
      ? undefined
      : {
          // At the tip until it reaches the mouth, then taken in.
          at: lerp3(tip, rest.mouth, meal.bend > 0.99 ? 1 - meal.food : 0),
          size: (b.form === "hydra" ? 0.075 : 0.06) * meal.food,
        };
  if (meal.bend <= 0 && meal.gape === rest.gape && food === undefined) {
    return rest;
  }
  return {
    ...rest,
    gape: meal.gape,
    tentacles,
    ...(food === undefined ? {} : { food }),
  };
}

function fasting(b: CnidarianBuild): Fasting {
  const above = b.view === "above";
  const e = (above ? 90 : b.section ? 0 : ELEVATION[b.form]) * DEG;
  const cam: Camera = above
    ? { cos: 0, sin: 1 }
    : { cos: libm.cos(e), sin: libm.sin(e) };
  const round: Round = { corner: 0, yaw: 0 };
  const st = b.state;
  const flinch = b.contract === 0 ? 0 : flinchAt(cycle(b.contract).phase);
  const w = Math.max(st.withdraw, flinch);
  const { column, radius, height } = columnOf(b, w);
  const hydra = b.form === "hydra";
  const mouth: V3 = hydra
    ? [0, 0, column[0]![1]]
    : [0, 0, height + 0.03 * (1 - w)];
  const full = 2 * b.q.tentacles * lerp(1, hydra ? 0.07 : 0.22, w);
  const thick = b.q.thickness * lerp(1, hydra ? 1.5 : 0.8, w);
  const tentacles: Hung[] = [];
  const bending: Feeder[] = [];
  const spread = st.spread;

  interface Root {
    readonly a: number;
    readonly root: V3;
    readonly row: number;
    readonly length: number;
  }
  const roots: Root[] = [];
  if (hydra) {
    for (let i = 0; i < b.tentacles; i++) {
      const a = b.section
        ? (360 * i) / b.tentacles
        : (360 * (i + 0.13)) / b.tentacles;
      const r = 0.82 * radius;
      roots.push({
        a,
        root: [
          r * libm.cos(a * DEG),
          r * libm.sin(a * DEG),
          height + 0.1 * radius,
        ],
        row: 0,
        length: full * lerp(0.84, 1, scatter(i)),
      });
    }
  } else {
    const per = Math.max(3, Math.round(b.tentacles / b.rows));
    const rim = column[0]![0];
    for (let j = 0; j < b.rows; j++) {
      const t = b.rows === 1 ? 0 : j / (b.rows - 1);
      const r = rim * lerp(0.95, 0.42, t);
      for (let i = 0; i < per; i++) {
        const a = (360 * (i + (j % 2) / 2 + (b.section ? 0 : 0.13 * j))) / per;
        roots.push({
          a,
          root: [r * libm.cos(a * DEG), r * libm.sin(a * DEG), height],
          row: t,
          length:
            full * lerp(1, 0.86, t) * lerp(0.92, 1.04, scatter(j * per + i)),
        });
      }
    }
  }
  // The one that feeds is the innermost nearest the front.
  const inner = Math.max(...roots.map((r) => r.row));
  const apart = (a: number): number =>
    Math.abs(wrap(a - (b.section ? 0 : FEEDER) + 180, 360) - 180);
  let feeder = 0;
  roots.forEach((r, i) => {
    if (
      r.row === inner &&
      (roots[feeder]!.row !== inner || apart(r.a) < apart(roots[feeder]!.a))
    ) {
      feeder = i;
    }
  });
  roots.forEach(({ a, root, row, length }, i) => {
    const p1 = scatter(i);
    const steps = hydra ? 34 : i === feeder ? 16 : PLAIN_STEPS;
    const radiusAt = (u: number): number =>
      hydra
        ? // Drawn in, it is a round bud.
          thick * lerp(1 - 0.5 * u, 1.1, w)
        : thick * (1 - 0.62 * libm.pow(u, 1.5));
    // Degrees from upright, at each share of its way.
    const open = (u: number): number =>
      hydra
        ? lerp(
            lerp(62, 78, spread) + lerp(92, 22, spread) * libm.pow(u, 0.8),
            38,
            w,
          ) +
          (1 - w) *
            lerp(15, 9, spread) *
            libm.sin(2 * Math.PI * (1.1 * u + p1)) *
            Math.min(1, 3 * u)
        : lerp(
            lerp(lerp(58, 84, spread), lerp(16, 36, spread), row) +
              lerp(26, 20, spread) * u,
            -34 * u,
            w,
          ) +
          (1 - w) * 8 * libm.sin(2 * Math.PI * (0.6 * u + p1));
    const side = (u: number): number =>
      (1 - w) *
      (hydra ? 16 : 12) *
      libm.sin(2 * Math.PI * (0.8 * u + p1 * 3.1)) *
      Math.min(1, 2 * u + 0.2);
    const make = (
      way: (u: number) => number,
      beside: (u: number) => number,
    ): Thread =>
      thread(
        root,
        (u) => reaching(a, way(u), beside(u)),
        length,
        radiusAt,
        steps,
      );
    const shape = make(open, side);
    if (
      w < 0.5 &&
      (i === feeder || (!hydra && row === inner && apart(a) < 70))
    ) {
      // Bent over to the mouth, most in its outer half: the angles it
      // points at move from one pose to the other, so it stays as long.
      const over =
        (out: number, bend: number) =>
        (u: number): number =>
          lerp(open(0), out, Math.min(1, 4 * u)) -
          bend * smoothstep((u - 0.04) / 0.92);
      bending.push({
        i,
        share: i === feeder ? 1 : 0.5 * (1 - apart(a) / 70),
        make,
        open,
        side,
        over: () => {
          const lip: V3 = [mouth[0], mouth[1], mouth[2] + 0.02];
          const [out, bend] = bendTo((x, y) => make(over(x, y), () => 0), lip);
          return over(out, bend);
        },
      });
    }
    tentacles.push({
      key: `t${i + 1}`,
      a,
      ...(hydra ? {} : { row: Math.round((1 - row) * (b.rows - 1)) }),
      ...shape,
    });
  });
  // A bud stands out from the column where its stalk begins, its own
  // tentacles small.
  const buds = Array.from({ length: hydra ? b.buds : 0 }, (_, i) => {
    const side: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const v = i % 2 === 0 ? 0.36 : 0.46;
    const at: V3 = [side * radius * 0.8, 0, height * v];
    const k = lerp(1, 0.42, w);
    const stem = thread(
      at,
      (u) => reaching(side === 1 ? 0 : 180, lerp(74, 30, u), 0),
      0.5 * k,
      (u) =>
        radius *
        lerp(0.66, 0.74, libm.sin(Math.PI * u)) *
        lerp(1, 0.62, u) *
        lerp(1, 0.7, w),
      14,
    );
    const end = stem.pts.at(-1)!;
    const small = Array.from({ length: 5 }, (_unused, j): Hung => ({
      key: `b${j + 1}`,
      a: (360 * (j + 0.4)) / 5,
      ...thread(
        [end[0], end[1], end[2] + 0.01],
        (u) =>
          reaching(
            (360 * (j + 0.4)) / 5,
            48 + 46 * u,
            14 * libm.sin(5 * u + j),
          ),
        0.3 * lerp(1, 0.16, w),
        (u) => thick * 0.72 * (1 - 0.5 * u),
        12,
      ),
    }));
    return { stem, tentacles: small, side };
  });
  return {
    polyp: {
      cam,
      round,
      column,
      radius,
      height,
      withdrawn: w,
      gape: 0,
      tentacles,
      mouth,
      buds,
    },
    feeder,
    bending,
  };
}

/** The morsel a tentacle carries, a small water flea of a shape. */
function foodEl(cam: Camera, food: NonNullable<Polyp["food"]>): Element {
  const [x, y] = project(cam, food.at);
  const r = food.size;
  return group({ key: "food" }, [
    path(P.ellipse(x, y, r, r * 0.78), {
      key: "morsel",
      fill: "#d9854a",
      stroke: null,
    }),
    path(P.ellipse(x - r * 0.3, y + r * 0.22, r * 0.22, r * 0.22), {
      key: "spot",
      fill: "#7a3f22",
      stroke: null,
    }),
  ]);
}

/**
 * What of a polyp holds still at a meal, kept by its column, which a meal
 * leaves as it was: all but its tentacles, its mouth and the morsel. A
 * hydra's mouth cone stands apart, drawn over its far tentacles.
 */
interface Body {
  readonly out: readonly Element[];
  readonly cone?: Element;
}

/**
 * Whether a polyp's foot, the disc it stands on, is drawn: from the
 * side, not from above, where the column hides it (drawBody).
 */
function footShows(b: CnidarianBuild): boolean {
  return b.view !== "above";
}

/** The parts the view may hide: a polyp's foot, whole. */
function viewedOf(b: CnidarianBuild): string[] {
  return isMedusa(b.form) || b.section ? [] : ["foot"];
}

/** The parts the view hides now, each with the view that draws it. */
function absentOf(b: CnidarianBuild): Record<string, string> {
  if (b.close !== undefined || isYoung(b)) {
    const has = anchorsOf(b);
    const { close: _close, stage: _stage, young: _young, ...adult } = b;
    const why =
      b.close === undefined
        ? (k: string) =>
            `${stageSaid(b.stage!)} has no "${k}" to name: give "stage": "adult" (5), and stage is ${Math.round(b.stage! * 100) / 100} here`
        : (k: string) =>
            `a stinging cell up close has no "${k}": leave "close" out to draw the animal`;
    return Object.fromEntries(
      Object.keys(cnidarianAnchors(adult))
        .filter((k) => !(k in has))
        .map((k) => [k, why(k)]),
    );
  }
  return unseenIn(viewedOf(b), b.view, VIEWS, (view) =>
    footShows({ ...b, view }) ? new Set(["foot"]) : new Set<string>(),
  );
}

const bodyOf = (b: CnidarianBuild, y: Polyp): Body =>
  once(y.column, "body", () => drawBody(b, y));

function drawBody(b: CnidarianBuild, y: Polyp): Body {
  const { cam, round, column } = y;
  const c = b.colors;
  const paint = filler(b.outline);
  const above = b.view === "above";
  const hydra = b.form === "hydra";
  const body = tonesOf(c.body);
  const out: Element[] = [];
  const fullEdge = line(ccw(outlineOf(cam, column, round)), true);
  // The column, with light down one side and its foot.
  const last = column.length - 1;
  const foot = column[last]![0];
  const sole = P.ellipse(
    0,
    project(cam, [0, 0, 0])[1],
    foot * 1.02,
    foot * 1.02 * cam.sin,
  );
  out.push(paint(sole, "sole", body.shade));
  /** A band down one side, between a facing at its edge and one `half` further round. */
  const side = (
    key: string,
    from: number,
    half: number,
    ends: readonly [number, number],
    fill: string,
  ): Element => {
    const n = 16;
    const run = (way: (t: number) => number): (readonly [number, number])[] =>
      Array.from({ length: n + 1 }, (_, i) => [
        lerp(ends[0], ends[1], i / n),
        way(i / n),
      ]);
    const belly = (t: number): number =>
      half * libm.pow(libm.sin(Math.PI * lerp(0.1, 0.9, t)), 0.5);
    return path(
      curve(
        ccw(
          patch(cam, column, round, [
            ...run(() => from),
            ...run((t) => from + belly(t)).toReversed(),
          ]),
        ),
        true,
      ),
      { key, fill, stroke: null },
    );
  };
  const columnEls: Element[] = [
    paint(
      fullEdge,
      "wall",
      above
        ? // Straight down, its shoulder turns away toward its edge.
          radial([0, 0], Math.max(...column.map(([r]) => r)), [
            [0, body.lit],
            [0.6, body.base],
            [1, body.shade],
          ])
        : body.base,
    ),
  ];
  if (!above) {
    const ends = [
      hydra ? 0.2 : 0.02,
      lerp(0.99, 0.9, hydra ? y.withdrawn : 0),
    ] as const;
    columnEls.push(
      side("shade", -1, -38, ends, body.shade),
      side("light", -152, 24, [ends[0] + 0.05, 0.9], body.lit),
    );
  }
  out.push(group({ key: "column" }, columnEls));
  if (footShows(b)) {
    // The disc it stands on, its color gathering toward the ground.
    const [from, to] = hydra ? [0.93, 0.97] : [0.84, 0.97];
    const level = (u: number): Vec => project(cam, on(column, round, u, -90));
    const across = Array.from({ length: 25 }, (_, i) => -186 + (192 * i) / 24);
    const down = Array.from({ length: 9 }, (_, i) => lerp(from, 1, i / 8));
    out.push(
      path(
        line(
          ccw(
            patch(cam, column, round, [
              ...across.map((a) => [from, a] as const),
              ...down.map((u) => [u, 6] as const),
              ...across.toReversed().map((a) => [1, a] as const),
              ...down.toReversed().map((u) => [u, -186] as const),
            ]),
          ),
          true,
        ),
        {
          key: hydra ? "basalDisc" : "pedalDisc",
          fill: linear(level(from), level(to), [
            veil(body.shade, 0),
            veil(body.shade, 0.8 * (hydra ? 1 - y.withdrawn : 1)),
          ]),
          stroke: null,
        },
      ),
    );
  }
  if (hydra && !above) {
    // The stalk below the buds is paler than the stomach above it.
    const share = (v: number): number =>
      clamp(column.findIndex((p) => p[1] <= v * y.height) / last);
    const pale = mix(c.body, "#f3ead8", 0.5);
    const level = (v: number): Vec => project(cam, [0, 0, v * y.height]);
    out.push(
      path(
        line(
          ccw(
            outlineOf(cam, column.slice(Math.round(share(0.36) * last)), round),
          ),
          true,
        ),
        {
          key: "stalk",
          fill: linear(level(0.37), level(0.22), [
            veil(pale, 0),
            veil(pale, 0.5 * (1 - 0.6 * y.withdrawn)),
          ]),
          stroke: null,
        },
      ),
    );
    // What it has eaten shows through the column as a darker core.
    const core = Array.from({ length: 21 }, (_, i): Vec => {
      const t = i / 20;
      const [r, h] = along(column, lerp(share(0.95), share(0.36), t));
      return [
        r * 0.5 * libm.pow(libm.sin(Math.PI * lerp(0.04, 0.96, t)), 0.4),
        h,
      ];
    });
    out.push(
      path(
        curve(
          ccw([
            ...core.map(([r, h]) => project(cam, [r, 0, h])),
            ...core.toReversed().map(([r, h]) => project(cam, [-r, 0, h])),
          ]),
          true,
        ),
        { key: "gut", fill: veil(c.organs, 0.5), stroke: null },
      ),
    );
  }
  if (b.tubercles && (!above || y.withdrawn > 0.3)) {
    // Sticky bumps, scattered over the column in no rows.
    const bumps: P.Path[] = [];
    for (let i = 0; i < 44; i++) {
      for (let j = 0; j < 13; j++) {
        const k = i * 13 + j;
        const a = (360 * (i + 0.9 * speck(k) + 0.5 * (j % 2))) / 44;
        const s = 0.07 + 0.066 * (j + 0.9 * (speck(k + 997) - 0.5));
        const facing = above ? 0.9 - 0.8 * s : -libm.sin(a * DEG);
        if (facing < 0.2) {
          continue;
        }
        const p = project(cam, on(column, round, s, a));
        const r = 0.018 * lerp(0.6, 1.15, speck(k + 1999));
        bumps.push(dot(p, r * lerp(0.45, 1, facing), r));
      }
    }
    out.push(
      path(bumps.flat(), {
        key: "tubercles",
        fill: toned(c.body, lightnessOf(c.body) > 0.45 ? -0.11 : 0.1),
        stroke: null,
      }),
    );
  }
  for (const [i, bud] of y.buds.entries()) {
    const far = bud.tentacles.filter((t) => libm.sin(t.a * DEG) >= 0);
    const near = bud.tentacles.filter((t) => libm.sin(t.a * DEG) < 0);
    const arm = (t: Hung): Element =>
      paint(limbPath(b, cam, t), t.key, toned(c.tentacles, -0.02));
    out.unshift(
      group({ key: `bud${i + 1}` }, [
        ...far.map(arm),
        paint(limbPath(b, cam, bud.stem), "body", body.base),
        ...near.map(arm),
      ]),
    );
  }
  if (hydra) {
    const cone = column.findIndex((p) => p[1] <= y.height + 1e-6);
    const dome = column.slice(0, Math.max(3, cone + 1));
    return {
      out,
      cone: paint(
        line(ccw(outlineOf(cam, dome, round)), true),
        "hypostome",
        mix(c.body, c.disc, 0.6),
      ),
    };
  }
  const open = 1 - y.withdrawn;
  const rim = column[0]![0];
  const level = project(cam, [0, 0, y.height])[1];
  const disc = P.ellipse(0, level, rim, rim * cam.sin);
  out.push(
    paint(disc, "crown", c.disc),
    // Where no tentacle stands, round the mouth.
    path(P.ellipse(0, level, rim * 0.44, rim * 0.44 * cam.sin), {
      key: "oralDisc",
      fill: toned(c.disc, 0.035),
      stroke: null,
    }),
  );
  if (b.beads) {
    // A ring of bright beads just under the tentacles.
    const beads: Depthed[] = Array.from({ length: 44 }, (_, i) => {
      const a = (360 * i) / 44;
      const p = project(cam, on(column, round, 0.02, a));
      return {
        y: libm.sin(a * DEG),
        el: path(
          shape("bead", () => P.circle(0, 0, 0.026)),
          {
            key: `bead${i + 1}`,
            fill: c.beads,
            stroke: null,
            at: [p[0] * 1.005, p[1]],
          },
        ),
      };
    });
    const shown = beads.filter(({ y: d }) => above || d < 0.15);
    if (open > 0.35) {
      out.push(group({ key: "beads" }, farFirst(shown)));
    }
  }
  return { out };
}

function drawPolyp(b: CnidarianBuild, y: Polyp): Element[] {
  const { cam, column } = y;
  const c = b.colors;
  const paint = filler(b.outline);
  const bare = b.outline === undefined ? {} : { stroke: null };
  const above = b.view === "above";
  const hydra = b.form === "hydra";
  const { out, cone } = bodyOf(b, y);
  // The disc, its mouth and its tentacles, far ones first.
  const tone = tonesOf(c.tentacles);
  const farOff = (t: Hung): boolean => libm.sin(t.a * DEG) > 0.1 && !above;
  const strandEl = (t: Hung): Depthed => ({
    y: t.pts[0]![1],
    el: paint(limbPath(b, cam, t), t.key, farOff(t) ? tone.shade : tone.base),
  });
  const center = project(cam, y.mouth);
  if (hydra) {
    const strands = y.tentacles.map(strandEl);
    const coneEl = [
      ...(cone === undefined ? [] : [cone]),
      paint(
        P.ellipse(
          center[0],
          center[1] - 0.012 * cam.cos,
          y.radius * lerp(0.16, 0.5, y.gape),
          y.radius * lerp(0.16, 0.5, y.gape) * Math.max(0.5, cam.sin),
        ),
        "mouth",
        toned(c.body, -0.24),
        bare,
      ),
    ];
    const far = strands.filter((x) => x.y > 0);
    const near = strands.filter((x) => x.y <= 0);
    if (above) {
      return [
        ...out,
        group({ key: "tentacles" }, farFirst(strands)),
        ...coneEl,
        ...(y.food === undefined ? [] : [foodEl(cam, y.food)]),
      ];
    }
    return [
      ...(far.length === 0
        ? []
        : [group({ key: "tentaclesFar" }, farFirst(far))]),
      ...out,
      ...coneEl,
      group({ key: "tentacles" }, farFirst(near)),
      ...(y.food === undefined ? [] : [foodEl(cam, y.food)]),
    ];
  }
  const rim = column[0]![0];
  const slit: Element[] = [
    paint(
      P.ellipse(
        center[0],
        center[1],
        rim * 0.2,
        rim * lerp(0.085, 0.17, y.gape) * Math.max(0.5, cam.sin),
      ),
      "fold",
      toned(c.disc, 0.07),
      bare,
    ),
    path(
      P.ellipse(
        center[0],
        center[1],
        rim * 0.15,
        rim * lerp(0.03, 0.12, y.gape) * Math.max(0.5, cam.sin),
      ),
      { key: "slit", fill: toned(c.disc, -0.26), stroke: null },
    ),
  ];
  const mouth = group({ key: "mouth" }, slit);
  // Ring by ring, the one that feeds over the rest.
  const crown = (list: readonly Hung[]): Element[] => [
    ...fringe(
      list.filter((t) => t.pts.length <= PLAIN_STEPS + 1),
      y.tentacles.length,
      cam,
      paint,
      (t, by) => toned(farOff(t) ? tone.shade : tone.base, 1.4 * by),
    ),
    ...list
      .filter((t) => t.pts.length > PLAIN_STEPS + 1)
      .map((t) => strandEl(t).el),
  ];
  const rings = (way: 1 | -1): Hung[] =>
    y.tentacles.toSorted((p, q) => way * (p.row! - q.row!));
  const meal = y.food === undefined ? [] : [foodEl(cam, y.food)];
  if (above) {
    // Straight down, the inner rings stand over the outer.
    return [
      ...out,
      mouth,
      group({ key: "tentacles" }, crown(rings(-1))),
      ...meal,
    ];
  }
  const back = (t: Hung): boolean => t.pts[0]![1] > 0;
  return [
    ...out,
    group({ key: "tentaclesFar" }, crown(rings(-1).filter(back))),
    mouth,
    group({ key: "tentacles" }, crown(rings(1).filter((t) => !back(t)))),
    ...meal,
  ];
}

// ----- The polyp cut in half ---------------------------------------------------------------

function cutPolyp(b: CnidarianBuild, y: Polyp): Element[] {
  const { column } = y;
  const c = b.colors;
  const paint = filler(b.outline);
  const bare = b.outline === undefined ? {} : { stroke: null };
  const hydra = b.form === "hydra";
  const cam: Camera = { cos: 1, sin: 0 };
  const body = tonesOf(c.body);
  const jelly = "#d9dfd2";
  const lining = mix(c.organs, c.body, 0.25);
  const inset = (t: number): Vec[] =>
    column.map((p, i) => {
      const [dr, dz] = slope(column, i);
      return [Math.max(0, p[0] + dz * t), p[1] - dr * t];
    });
  const ring = (m: Meridian): Vec[] => [
    ...m.map(([r, h]): Vec => [-r, h]).toReversed(),
    ...m.map(([r, h]): Vec => [r, h]),
  ];
  // Outer skin, jelly, inner skin, each as thick as it is: an anemone's
  // jelly is a wall of its own, a hydra's hardly a line.
  const skin = hydra ? 0.26 * y.radius : 0.035;
  const gel = hydra ? 0.07 * y.radius : 0.055;
  const gut = hydra ? 0.34 * y.radius : 0.035;
  const floor = (m: Vec[], up: number): Vec[] =>
    m.map(([r, h]): Vec => [r, Math.max(h, up)]);
  const roof = (m: Vec[], down: number): Vec[] =>
    m.map(([r, h]): Vec => [r, Math.min(h, down)]);
  const layer = (t: number): Vec[] =>
    hydra ? floor(inset(t), t * 0.8) : roof(floor(inset(t), t), y.height - t);
  const l1 = layer(skin);
  const l2 = layer(skin + gel);
  const l3 = layer(skin + gel + gut);
  const far = y.tentacles.filter((t) => libm.sin(t.a * DEG) > 0.05);
  const cut = y.tentacles.filter((t) => Math.abs(libm.sin(t.a * DEG)) <= 0.05);
  const tone = tonesOf(c.tentacles);
  const els: Element[] = [];
  const slim = (t: Thread, k: number): Thread => ({
    pts: t.pts,
    r: t.r.map((r) => r * k),
  });
  els.push(
    group(
      { key: "tentaclesFar" },
      hydra
        ? farFirst(
            far.map((t) => ({
              y: t.pts[0]![1],
              el: paint(limbPath(b, cam, t), t.key, tone.shade),
            })),
          )
        : fringe(
            far.toSorted((p, q) => q.row! - p.row!),
            y.tentacles.length,
            cam,
            paint,
            (_t, by) => toned(tone.shade, by),
          ),
    ),
  );
  // The tentacles on the plane are hollow, opening to the stomach.
  els.push(
    group(
      { key: "tentacles" },
      cut.map((t) => paint(limbPath(b, cam, t), t.key, tone.base)),
    ),
  );
  const hollow = toned(lining, lightnessOf(lining) > 0.5 ? -0.2 : 0.16);
  // Each layer is drawn as the wall it is, open within, so that what
  // points at it meets it; the next one in covers the seam.
  const wall = (out: Meridian, inner: Vec[]): P.Path => {
    const seam = 0.006;
    const hole = ccw(
      ring(inner.map(([r, h]): Vec => [Math.max(0, r - seam), h])),
    );
    return [...line(ccw(ring(out)), true), ...line(hole.toReversed(), true)];
  };
  els.push(
    ...once(column, "walls", () => [
      paint(wall(column, l1), "ectoderm", body.base),
      paint(wall(l1, l2), "mesoglea", jelly, bare),
      paint(wall(l2, l3), "endoderm", lining, bare),
      paint(
        line(ccw(ring(l3)), true),
        hydra ? "cavity" : "inside",
        hollow,
        bare,
      ),
    ]),
  );
  els.push(
    group(
      { key: "hollows" },
      cut.map((t) => {
        const base = t.pts[0]!;
        const into: V3 = [
          base[0] * (hydra ? 0.55 : 0.97),
          0,
          base[2] - (hydra ? 0.05 : skin + gel + gut + 0.02),
        ];
        return path(
          outlined(t, "hollow", cam, () =>
            sweptPath(
              cam,
              [into, ...slim(t, 0.42).pts.slice(0, -1)],
              [t.r[0]! * 0.42, ...slim(t, 0.42).r.slice(0, -1)],
              TOL,
            ),
          ),
          { key: t.key, fill: hollow, stroke: null },
        );
      }),
    ),
  );
  if (hydra) {
    const top = column[0]![1];
    const r = y.radius * lerp(0.1, 0.34, y.gape);
    els.push(
      path(
        line(
          ccw([
            [-r * 1.15, top - 0.004],
            [r * 1.15, top - 0.004],
            [r, top - (skin + gel + gut) * 1.3],
            [-r, top - (skin + gel + gut) * 1.3],
          ]),
          true,
        ),
        { key: "mouth", fill: hollow, stroke: null },
      ),
    );
    for (const [i, bud] of y.buds.entries()) {
      els.unshift(
        group({ key: `bud${i + 1}` }, [
          ...bud.tentacles.map((t) =>
            paint(limbPath(b, cam, t), t.key, tone.base),
          ),
          paint(limbPath(b, cam, bud.stem), "body", body.base),
        ]),
      );
      els.push(
        path(
          outlined(bud.stem, "cavity", cam, () =>
            sweptPath(
              cam,
              [
                [bud.side * y.radius * 0.1, 0, bud.stem.pts[0]![2] - 0.02],
                ...bud.stem.pts.slice(0, -2),
              ],
              [0.05, ...bud.stem.r.slice(0, -2)].map((v) => v * 0.45),
              TOL,
            ),
          ),
          { key: `budCavity${i + 1}`, fill: hollow, stroke: null },
        ),
      );
    }
  } else {
    // The throat hangs from the mouth; walls run in from the column to
    // it, and others only part way, with the gonads in them.
    const R = l3[Math.floor(l3.length / 2)]![0];
    const t0 = y.height;
    const deep = t0 * 0.46;
    const thr = y.radius * 0.2;
    const open = thr * lerp(0.34, 0.75, y.gape);
    els.push(
      ...once(column, "inside", () => {
        const sheet = mix(lining, "#ffffff", 0.3);
        const panels: Element[] = [];
        for (const side of [-1, 1] as const) {
          const x0 = side * (R + 0.03);
          panels.push(
            // A whole one, joined to the throat above and free below it.
            paint(
              curve(
                ccw([
                  [x0, t0 - 0.13],
                  [side * thr * 1.2, t0 - 0.13],
                  [side * thr * 1.25, t0 - deep],
                  [side * (thr * 1.25 + 0.12 * R), t0 * 0.36],
                  [side * R * 0.62, t0 * 0.16],
                  [x0, t0 * 0.09],
                  [x0, t0 * 0.3],
                  [x0, t0 * 0.6],
                ]),
                true,
              ),
              side === 1 ? "mesentery1" : "mesentery2",
              sheet,
            ),
            // One that stops short, nearer the viewer.
            paint(
              curve(
                ccw([
                  [x0, t0 * 0.78],
                  [side * R * 0.74, t0 * 0.68],
                  [side * R * 0.66, t0 * 0.45],
                  [side * R * 0.76, t0 * 0.22],
                  [x0, t0 * 0.12],
                  [x0, t0 * 0.4],
                ]),
                true,
              ),
              side === 1 ? "mesentery3" : "mesentery4",
              toned(sheet, -0.06),
            ),
          );
        }
        const still: Element[] = [group({ key: "mesenteries" }, panels)];
        // The room they leave in the middle, below the throat.
        const room = [
          [thr * 1.2, t0 - deep - 0.01],
          [thr * 1.2 + 0.1 * R, t0 * 0.36],
          [R * 0.58, t0 * 0.16],
          [R * 0.8, t0 * 0.085],
        ] as const;
        still.push(
          path(
            line(
              ccw([
                ...room.map(([x, h]): Vec => [x, h]),
                ...room.toReversed().map(([x, h]): Vec => [-x, h]),
              ]),
              true,
            ),
            { key: "cavity", fill: hollow, stroke: null },
          ),
        );
        still.push(
          group(
            { key: "gonads" },
            ([-1, 1] as const).map((side, i) => {
              const pts: Vec[] = [];
              for (let k = 0; k <= 20; k++) {
                const t = k / 20;
                pts.push([
                  side *
                    (R * 0.8 -
                      0.035 * libm.pow(libm.sin(t * Math.PI * 7), 2) -
                      0.05 * libm.sin(Math.PI * t)),
                  lerp(t0 * 0.6, t0 * 0.24, t),
                ]);
              }
              for (let k = 20; k >= 0; k--) {
                const t = k / 20;
                pts.push([
                  side * (R * 0.82 + 0.06 * libm.sin(Math.PI * t)),
                  lerp(t0 * 0.6, t0 * 0.24, t),
                ]);
              }
              return paint(curve(ccw(pts), true), `gonad${i + 1}`, c.gonads);
            }),
          ),
        );
        return still;
      }),
    );
    const wallOf = (side: 1 | -1): P.Path =>
      curve(
        ccw([
          [side * open, t0 + 0.02],
          [side * (thr + 0.1), t0 + 0.012],
          [side * (thr + 0.03), t0 - 0.14],
          [side * thr * 1.22, t0 - deep * 0.6],
          [side * thr * 1.18, t0 - deep],
          [side * open * 1.1, t0 - deep - 0.02],
          [side * open * 0.9, t0 - deep * 0.5],
        ]),
        true,
      );
    els.push(
      path(
        line(
          ccw([
            [-open * 1.05, t0 + 0.005],
            [open * 1.05, t0 + 0.005],
            [open * 1.1, t0 - deep],
            [-open * 1.1, t0 - deep],
          ]),
          true,
        ),
        { key: "mouth", fill: hollow, stroke: null },
      ),
      group({ key: "pharynx" }, [
        paint(wallOf(-1), "left", c.disc),
        paint(wallOf(1), "right", c.disc),
      ]),
    );
  }
  if (y.food !== undefined) {
    els.push(foodEl(cam, y.food));
  }
  return els;
}

// ----- The whole drawing --------------------------------------------------------------------

/** How far a medusa tips the way it swims, in degrees, at `lean` 1. */
const LEAN = 28;

/** The middle a medusa tips about: partway down its bell. */
const pivotOf = (b: CnidarianBuild): Vec => [0, b.q.bell];

/**
 * A drawing's elements, before it is tipped or turned; a polyp's from it
 * fasting, as kept, when that is given.
 */
function drawn(b: CnidarianBuild, rest?: Fasting): Element[] {
  if (isMedusa(b.form)) {
    const md = solveMedusa(b);
    return b.section ? cutMedusa(b, md) : drawMedusa(b, md);
  }
  const y = fed(b, rest ?? fasting(b));
  return b.section ? cutPolyp(b, y) : drawPolyp(b, y);
}

/** Seen straight down its axis, an animal shows no lean. */
const leanOf = (b: CnidarianBuild): number =>
  b.view === "above" ? 0 : -LEAN * b.state.lean;

/**
 * What an outline is drawn round: a see-through bell adds only its
 * line, or the silhouette's color would fill it from behind.
 */
function ringed(
  b: CnidarianBuild,
  els: readonly Element[],
  color: string,
): Element {
  const clear = new Set([
    "exumbrella",
    "subumbrella",
    "velarium",
    "lappets",
    "pouches",
    "stomach",
    "gonads",
    "canals",
    "rays",
    "rhopalia",
    "gleam",
  ]);
  const solid =
    isMedusa(b.form) && !b.section
      ? els.filter((e) => !clear.has(e.key ?? ""))
      : els;
  const hair = isMedusa(b.form) && isHair(b);
  const under = silhouette(
    solid.filter(
      (e) =>
        e.key !== "margin" &&
        !(hair && (e.key === "tentacles" || e.key === "tentaclesFar")),
    ),
    color,
  );
  const line =
    isMedusa(b.form) && !b.section ? els.filter((e) => e.key === "margin") : [];
  return under.kind !== "group"
    ? under
    : group({ key: "silhouette" }, [
        ...under.children,
        ...line.flatMap((e) =>
          e.kind === "path"
            ? [
                path(e.d, {
                  key: "margin",
                  fill: null,
                  stroke: color,
                  width: 0,
                  pen: 0.084,
                  join: "round" as const,
                }),
              ]
            : [],
        ),
      ]);
}

export function drawCnidarian(
  b: CnidarianBuild,
  rootKey = "cnidarian",
  rest?: Fasting,
): Element[] {
  const els = drawn(b, rest);
  const all =
    b.outline === undefined ? els : [ringed(b, els, b.outline), ...els];
  const flip = b.facing === "left" ? -1 : 1;
  const squash = b.turn?.squash ?? 1;
  const lean = leanOf(b);
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && squash === 1
          ? {}
          : { scale: [flip * squash, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      lean === 0
        ? all
        : [group({ key: "tipped", rotate: lean, pivot: pivotOf(b) }, all)],
    ),
  ];
}

/** Where a point at `x` goes while the animal turns to face the other way. */
function turnedX(
  turnNow: NonNullable<CnidarianBuild["turn"]>,
  x: number,
): number {
  const { squash, about, shift } = turnNow;
  return about + squash * (x + shift - about);
}

/** A point of the drawing as it stands, tipped and faced. */
function placed(b: CnidarianBuild, p: Vec): Vec {
  const lean = leanOf(b);
  const c = pivotOf(b);
  const t = lean === 0 ? p : turn([p[0] - c[0], p[1] - c[1]], lean);
  const q: Vec = lean === 0 ? p : [t[0] + c[0], t[1] + c[1]];
  const x = b.facing === "left" ? -q[0] : q[0];
  return [b.turn === undefined ? x : turnedX(b.turn, x), q[1]];
}

/** A jellyfish at a stage before the medusa's. */
type YoungOne = CnidarianBuild & {
  readonly young: JellyYoung;
  readonly stage: number;
};

function isYoung(b: CnidarianBuild): b is YoungOne {
  return b.stage !== undefined && b.young !== undefined;
}

/** The room a jellyfish's young are drawn in: the middle of the adult's box. */
function roomOf(b: CnidarianBuild): JellyRoom {
  const { turn: _turn, stage: _stage, ...adult } = b;
  const [x0, y0, x1, y1] = cnidarianBounds({ ...adult, facing: "right" });
  const size = Math.min(y1 - y0, (x1 - x0) / ROOM_WIDE);
  return {
    floor: (y0 + y1 - size) / 2,
    middle: (x0 + x1) / 2,
    size,
  };
}

/** The shapes an asked-for outline draws thinly round, in a drawing not the animal whole. */
const INKED = [
  "cell",
  "cells",
  "outer",
  "coat",
  "outerSkin",
  "wall",
  "bowl",
  "body",
  "rock",
];

/** A drawing that is not the animal whole, faced and outlined as it is. */
function framed(b: CnidarianBuild, els: readonly Element[]): Element[] {
  const flip = b.facing === "left" ? -1 : 1;
  const squash = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: "cnidarian",
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && squash === 1
          ? {}
          : { scale: [flip * squash, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      lined(
        els,
        b.outline,
        els.flatMap((e) => e.key ?? []),
        INKED,
      ),
    ),
  ];
}

/** A jellyfish at a stage, each giving way to the next between two. */
function drawGrowing(b: YoungOne): Element[] {
  const { young: y, stage, turn: _turn, outline: _outline, ...rest } = b;
  const room = roomOf(b);
  const shares = sharesAt(stage, JELLY_STAGES.length);
  const squeeze =
    b.pulse === 0 ? 0 : squeezeAt("jellyfish", cycle(b.pulse).phase);
  return framed(
    b,
    JELLY_STAGES.flatMap((at, i) => {
      const share = shares[i]!;
      if (share === 0) {
        return [];
      }
      const faded = share === 1 ? {} : { opacity: share };
      return [
        at === "adult"
          ? group(
              { key: "adultStage", ...faded },
              drawn({ ...rest, facing: "right", pulse: 0 }),
            )
          : group(
              { key: `${at}Stage`, at: [room.middle, room.floor], ...faded },
              drawJellyYoung(y, room.size, at, squeeze),
            ),
      ];
    }),
  );
}

/** The anchors of a drawing that is not the animal whole. */
const facedAnchors = (
  b: CnidarianBuild,
  has: Readonly<Record<string, Vec>>,
): Record<string, Vec> =>
  Object.fromEntries(
    Object.entries(has).map(([k, [x0, y]]) => {
      const x = b.facing === "left" ? -x0 : x0;
      return [k, [b.turn === undefined ? x : turnedX(b.turn, x), y]];
    }),
  );

function youngAnchors(b: YoungOne): Record<string, Vec> {
  const room = roomOf(b);
  return facedAnchors(
    b,
    Object.fromEntries(
      Object.entries(
        jellyYoungAnchors(room.size, JELLY_STAGES[Math.round(b.stage)]!),
      ).map(([k, p]) => [k, [room.middle + p[0], room.floor + p[1]] as Vec]),
    ),
  );
}

/** Every anchor of a build as it is drawn. */
const anchorsOf = (b: CnidarianBuild): Record<string, Vec> =>
  b.close !== undefined
    ? {}
    : isYoung(b)
      ? youngAnchors(b)
      : cnidarianAnchors(b);

export function cnidarianAnchors(b: CnidarianBuild): Record<string, Vec> {
  const out: Record<string, Vec> = {};
  const put = (key: string, p: Vec): void => {
    out[key] = placed(b, p);
  };
  // Of several, the one nearest the viewer to the right.
  const nearest = (list: readonly Hung[], want: number): Hung | undefined =>
    list.toSorted(
      (p, q) =>
        Math.abs(wrap(p.a - want + 180, 360) - 180) -
        Math.abs(wrap(q.a - want + 180, 360) - 180),
    )[0];
  if (isMedusa(b.form)) {
    const md = solveMedusa(b);
    const { cam, round, outer } = md;
    put("bell", project(cam, on(outer, round, 0, 0)));
    put(
      "margin",
      project(
        cam,
        on(outer, round, 1, b.section || b.view === "above" ? 0 : -20),
      ),
    );
    put("mouth", project(cam, md.stalk.pts.at(-1)!));
    const t = nearest(
      b.section ? beyondCut(b, md) : md.tentacles,
      b.section ? 0 : -30,
    );
    if (t !== undefined) {
      put("tentacle", project(cam, t.pts.at(-1)!));
    }
    const arm = nearest(
      md.arms,
      b.section ? 45 : b.view === "above" ? -90 : -45,
    );
    if (arm !== undefined) {
      put("arm", project(cam, arm.pts.at(-1)!));
    }
    const pad = nearest(md.pedalia, b.section ? 45 : -40);
    if (pad !== undefined) {
      put("pedalium", project(cam, pad.pts[6]!));
    }
    return out;
  }
  const y = solvePolyp(b);
  const { cam, round, column } = y;
  put("mouth", project(cam, y.mouth));
  put(
    "column",
    project(
      cam,
      b.section ? [y.radius, 0, y.height * 0.5] : on(column, round, 0.55, -90),
    ),
  );
  if (b.section || footShows(b)) {
    put("foot", project(cam, on(column, round, 1, b.section ? 0 : -90)));
  }
  const t = nearest(y.tentacles, b.section ? 0 : -50);
  if (t !== undefined) {
    put("tentacle", project(cam, t.pts.at(-1)!));
  }
  const bud = y.buds[0];
  if (bud !== undefined) {
    put("bud", project(cam, bud.stem.pts.at(-1)!));
  }
  return out;
}

/** Every point a build reaches, from its threads and its body. */
function extent(b: CnidarianBuild, out: Vec[]): void {
  const blob = (cam: Camera, t: Thread, grow = 1): void => {
    t.pts.forEach((p, i) => {
      const [x, y] = project(cam, p);
      const r = t.r[i]! * grow;
      out.push(
        placed(b, [x - r, y - r]),
        placed(b, [x + r, y + r]),
        placed(b, [x - r, y + r]),
        placed(b, [x + r, y - r]),
      );
    });
  };
  if (isMedusa(b.form)) {
    const md = solveMedusa(b);
    for (const p of outlineOf(md.cam, md.outer, md.round, md.hem)) {
      out.push(placed(b, p));
    }
    [...md.tentacles, ...md.pedalia, md.stalk].forEach((t) => blob(md.cam, t));
    md.arms.forEach((t) => blob(md.cam, t, 1.2));
    return;
  }
  const y = solvePolyp(b);
  for (const p of outlineOf(y.cam, y.column, y.round)) {
    out.push(placed(b, p));
  }
  y.tentacles.forEach((t) => blob(y.cam, t, b.form === "hydra" ? 1 : 1.1));
  for (const bud of y.buds) {
    blob(y.cam, bud.stem);
    bud.tentacles.forEach((t) => blob(y.cam, t));
  }
  if (y.food !== undefined) {
    blob(y.cam, { pts: [y.food.at], r: [y.food.size] });
  }
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/** The counts a form takes. */
const countsOf = (
  b: CnidarianBuild,
): readonly ("pulse" | "feed" | "contract")[] =>
  isMedusa(b.form) ? ["pulse"] : b.section ? ["feed"] : ["feed", "contract"];

/**
 * The layout box: every mood the build can take, through every count it
 * can make, so it holds the animal whatever it does and never moves.
 */
export function cnidarianBounds(
  b: CnidarianBuild,
): readonly [number, number, number, number] {
  if (b.close !== undefined) {
    return STING_BOUNDS;
  }
  const { turn: _turn, stage: _stage, young: _young, ...rest } = b;
  const base: CnidarianBuild = {
    ...rest,
    facing: "right",
    state: AT_EASE,
    pulse: 0,
    feed: 0,
    contract: 0,
  };
  const key = JSON.stringify(base);
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    for (const [mood, state] of Object.entries(moodsOf(b.form))) {
      if (b.section && mood === "withdrawn") {
        continue;
      }
      extent({ ...base, state }, pts);
      for (const count of countsOf(b)) {
        const n = count === "pulse" ? 10 : 6;
        for (let i = 1; i < n; i++) {
          extent({ ...base, state, [count]: i / n }, pts);
        }
      }
    }
    const pad = 0.05;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    if (BOUNDS.size > 64) {
      BOUNDS.clear();
    }
    BOUNDS.set(key, box);
  }
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props ----------------------------------------------------------------------------------

const DEFAULT_Q: Readonly<Record<CnidarianForm, CnidarianProportions>> = {
  jellyfish: {
    bell: 0.42,
    squeezed: 0.56,
    jelly: 0.11,
    lobes: 0.03,
    width: 1,
    tentacles: 1,
    thickness: 0.014,
    arms: 0.7,
    gonads: 0.36,
    manubrium: 0.07,
  },
  box: {
    bell: 0.96,
    squeezed: 1.28,
    jelly: 0.07,
    lobes: 0,
    width: 1,
    tentacles: 0.94,
    thickness: 0.03,
    arms: 0,
    gonads: 0,
    manubrium: 0.55,
  },
  anemone: {
    bell: 0,
    squeezed: 0,
    jelly: 0,
    lobes: 0,
    width: 0.58,
    tentacles: 0.17,
    thickness: 0.032,
    arms: 0,
    gonads: 0,
    manubrium: 0,
  },
  hydra: {
    bell: 0,
    squeezed: 0,
    jelly: 0,
    lobes: 0,
    width: 0.1,
    tentacles: 0.8,
    thickness: 0.03,
    arms: 0,
    gonads: 0,
    manubrium: 0,
  },
};

const DEFAULT_COUNT: Readonly<Record<CnidarianForm, number>> = {
  jellyfish: 32,
  box: 40,
  anemone: 120,
  hydra: 6,
};

/** The proportions a form has. */
const HAS: Readonly<
  Record<CnidarianForm, readonly (keyof CnidarianProportions)[]>
> = {
  jellyfish: [
    "bell",
    "squeezed",
    "jelly",
    "lobes",
    "tentacles",
    "thickness",
    "arms",
    "gonads",
    "manubrium",
  ],
  box: ["bell", "squeezed", "jelly", "tentacles", "thickness", "manubrium"],
  anemone: ["width", "tentacles", "thickness"],
  hydra: ["width", "tentacles", "thickness"],
};

const proportions = z
  .object({
    bell: z.number().min(0.15).max(1.6).optional(),
    squeezed: z.number().min(0.2).max(2).optional(),
    jelly: z.number().min(0.02).max(0.3).optional(),
    lobes: z.number().min(0).max(0.15).optional(),
    width: z.number().min(0.05).max(1.6).optional(),
    tentacles: z.number().positive().max(6).optional(),
    thickness: z.number().min(0.004).max(0.12).optional(),
    arms: z.number().positive().max(6).optional(),
    gonads: z.number().min(0.15).max(0.7).optional(),
    manubrium: z.number().min(0.02).max(1).optional(),
  })
  .prefault({});

/** What a jellyfish is before it is a medusa (cnidarian-young.ts). */
const young = z.strictObject({
  tentacles: z.number().int().min(8).max(32),
  discs: z.number().int().min(3).max(14),
  eggColor: z.string(),
  larvaColor: z.string(),
  polypColor: z.string(),
  ephyraColor: z.string(),
});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(CNIDARIAN_FORMS).default("jellyfish"),
  proportions,
  clarity: z.number().min(0).max(1).optional(),
  lobes: z.number().int().min(4).max(16).optional(),
  lappets: z.number().int().min(8).max(64).optional(),
  senses: z.enum(["clefts", "lobes"]).optional(),
  tentacles: z.number().int().min(3).max(240).optional(),
  clusters: z.number().int().min(4).max(16).optional(),
  rows: z.number().int().min(1).max(8).optional(),
  arms: z.enum(["tapered", "frilled", "curtains"]).optional(),
  coil: z.number().min(0).max(12).optional(),
  gonads: z.enum(["horseshoes", "folds"]).optional(),
  canals: z.enum(["branched", "pouches"]).optional(),
  rays: z.number().int().min(4).max(48).optional(),
  tubercles: z.boolean().default(false),
  beads: z.boolean().default(false),
  buds: z.number().int().min(0).max(2).default(0),
  /** What its young are, for one that is a polyp first. */
  young: young.optional(),
  /** Its stage by name, or as a number from 0, the egg, to 5, the adult. */
  stage: z
    .union([z.enum(JELLY_STAGES), z.number().min(0).max(5)])
    .default("adult"),
  /** One of its stinging cells drawn up close, in place of the animal. */
  close: z.enum(["stingingCell"]).optional(),
  /** That cell shut (0), touched (1), through the skin (2), emptied (3). */
  sting: z.number().min(0).max(3).default(0),
  section: z.boolean().default(false),
  color: z.string().default("#a9bfd3"),
  marginColor: z.string().optional(),
  markColor: z.string().optional(),
  tentacleColor: z.string().optional(),
  armColor: z.string().optional(),
  gonadColor: z.string().optional(),
  organColor: z.string().optional(),
  discColor: z.string().optional(),
  beadColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  spread: z.number().optional(),
  trail: z.number().optional(),
  flat: z.number().optional(),
  lean: z.number().optional(),
  withdraw: z.number().optional(),
  pulse: z.number().default(0),
  feed: z.number().default(0),
  contract: z.number().default(0),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const ONLY = {
  medusa: ["jellyfish", "box"],
  polyp: ["anemone", "hydra"],
} as const;

/** What each prop belongs to, and what an animal without it has instead. */
const OWNED: readonly (readonly [
  keyof Props,
  readonly CnidarianForm[],
  string,
])[] = [
  [
    "pulse",
    ONLY.medusa,
    'counts beats of a swimming bell, and {a} has none: count a flinch with "contract", or a meal with "feed"',
  ],
  [
    "trail",
    ONLY.medusa,
    'streams tentacles out behind a bell as it swims, and {a} is fixed by its foot: hold its tentacles with "spread"',
  ],
  ["flat", ["jellyfish"], "opens a jellyfish's bell out flat, and {a} {wall}"],
  [
    "lean",
    ONLY.medusa,
    'tips a bell the way it swims, and {a} is fixed by its foot: turn the node with "rotate" in its place',
  ],
  [
    "withdraw",
    ONLY.polyp,
    'draws a polyp into its own column, and {a} has no column: close its bell with "pulse", or stream its tentacles with "trail"',
  ],
  [
    "contract",
    ONLY.polyp,
    'counts a polyp pulling in and opening again, and {a} has no column: count its bell\'s beats with "pulse"',
  ],
  [
    "feed",
    ONLY.polyp,
    'counts a polyp\'s tentacle bringing food to its mouth, and {a}\'s is not drawn: hold its tentacles wide with "mood": "hunting"',
  ],
  [
    "clarity",
    ONLY.medusa,
    'is how clear a bell is, and {a} has none: give its column a "color"',
  ],
  [
    "lobes",
    ["jellyfish"],
    "counts the lobes of a jellyfish's margin, and {a} has none",
  ],
  [
    "lappets",
    ["jellyfish"],
    "counts the lappets of a jellyfish's margin, and {a} has none",
  ],
  [
    "senses",
    ["jellyfish"],
    "says where a jellyfish's sense organs sit, and {a} {sense}",
  ],
  [
    "clusters",
    ["jellyfish"],
    "gathers a jellyfish's tentacles in bunches under its bell, and {a}'s {grow}",
  ],
  [
    "arms",
    ["jellyfish"],
    "shapes a jellyfish's four mouth arms, and {a} has none: its mouth opens at the end of {mouth}",
  ],
  [
    "coil",
    ["jellyfish"],
    "counts the turns of a jellyfish's mouth arms, and {a} has none",
  ],
  [
    "gonads",
    ["jellyfish"],
    "shapes the gonads on a jellyfish's stomach, and {a}'s {gonads}",
  ],
  [
    "canals",
    ["jellyfish"],
    "says how a jellyfish's stomach reaches its margin, and {a}'s {stomach}",
  ],
  [
    "rays",
    ["jellyfish"],
    "counts the stripes down a jellyfish's bell, which {a} does not have",
  ],
  [
    "rows",
    ["anemone"],
    "counts the rings of a sea anemone's tentacles, and {a}'s {grow}",
  ],
  [
    "tubercles",
    ["anemone"],
    "puts sticky bumps on a sea anemone's column, and {a} has none",
  ],
  [
    "beads",
    ["anemone"],
    "puts a ring of stinging beads under a sea anemone's tentacles, and {a} has none",
  ],
  [
    "buds",
    ["hydra"],
    "counts young growing from a hydra's column, and {a}'s are not drawn",
  ],
];

const WORDS: Readonly<Record<CnidarianForm, Readonly<Record<string, string>>>> =
  {
    jellyfish: {
      sense: "",
      grow: "stand round its margin or in bunches",
      mouth: "its arms",
      gonads: "",
      stomach: "",
    },
    box: {
      wall: "keeps its walls upright",
      sense: "has four, one on each flat side of its bell",
      grow: "grow from the four corners of its bell",
      mouth: "its manubrium",
      gonads: "hang beside the partitions down its walls",
      stomach: "reaches it by four pockets down the walls",
    },
    anemone: {
      wall: 'has none: draw its column in with "withdraw"',
      sense: "has none",
      grow: 'stand in rings on its disc: count those with "rows"',
      mouth: "its pharynx",
      gonads: "are in its mesenteries, which a section shows",
      stomach: "fills its column",
    },
    hydra: {
      wall: 'has none: draw its column in with "withdraw"',
      sense: "has none",
      grow: "stand in one ring round its mouth",
      mouth: "its hypostome",
      gonads: "are not drawn",
      stomach: "fills its column",
    },
  };

/** What each stage is called in words. */
const STAGE_SAID = [
  "an egg",
  "a larva",
  "a polyp",
  "a stack of young",
  "a young jellyfish just let go",
  "an adult",
] as const;

const stageSaid = (stage: number): string => STAGE_SAID[Math.round(stage)]!;

/** What a stinging cell up close, and a jellyfish not yet grown, can't take. */
function refuseAct(p: Props, stage: number): void {
  if (p.sting !== 0 && p.close === undefined) {
    throw new RenderError(
      `"sting" counts a stinging cell firing, which is drawn up close: give "close": "stingingCell" too`,
      "sting",
    );
  }
  const whole = ["pulse", "feed", "contract"] as const;
  const given =
    whole.find((k) => p[k] !== 0) ??
    (p.mood !== "calm" ? "mood" : undefined) ??
    (p.section ? "section" : undefined) ??
    (p.view === "above" ? "view" : undefined);
  if (p.close !== undefined) {
    const key = given ?? (stage < 5 ? "stage" : undefined);
    if (key !== undefined) {
      throw new RenderError(
        `"close": "stingingCell" draws one of its cells and not the animal: leave "${key}" out, and count the cell's firing with "sting", 0 to 3`,
        key,
      );
    }
  }
  if (stage >= 5) {
    return;
  }
  if (p.young === undefined) {
    throw new RenderError(
      `the young of ${CALLED[p.form]} are drawn only where its build gives its "young": leave "stage" out, or name a species that has them (scene_library {"assets": "jellyfish life cycle"})`,
      "stage",
    );
  }
  if (given !== undefined && !(given === "pulse" && Math.round(stage) === 4)) {
    throw new RenderError(
      `"${given}" is the grown jellyfish's, and this is ${stageSaid(stage)}: leave "${given}" out, or give "stage": "adult"${given === "pulse" ? ' or "ephyra"' : ""}`,
      given,
    );
  }
}

function refuse(p: Props): void {
  const { form } = p;
  for (const [key, forms, why] of OWNED) {
    const v = p[key];
    if (forms.includes(form) || v === undefined || v === 0 || v === false) {
      continue;
    }
    const words = WORDS[form];
    throw new RenderError(
      `"${key}" ${why.replace("{a}", CALLED[form]).replace(/\{(\w+)\}/g, (_m, w: string) => words[w] ?? "")}; leave "${key}" out${forms.length === 1 ? `, or give "form": "${forms[0]}"` : ""}`,
      key,
    );
  }
  for (const key of Object.keys(
    p.proportions,
  ) as (keyof CnidarianProportions)[]) {
    if (p.proportions[key] !== undefined && !HAS[form].includes(key)) {
      throw new RenderError(
        `${CALLED[form]} has no "${key}" proportion: its are ${HAS[form].join(", ")}, over its ${isMedusa(form) ? "bell's diameter" : "column's height"}`,
        `proportions.${key}`,
      );
    }
  }
  if (p.section && p.view === "above") {
    throw new RenderError(
      `"section" cuts the animal in half down its axis, which faces the side: give "view": "side"`,
      "section",
    );
  }
  if (p.view === "above" && p.lean !== undefined && p.lean !== 0) {
    throw new RenderError(
      `"lean" tips the bell in the picture from the side, and "view": "above" looks straight down its axis: give "view": "side", or leave "lean" out`,
      "lean",
    );
  }
  if (p.section && !isMedusa(form)) {
    const key =
      (["withdraw", "contract"] as const).find(
        (k) => p[k] !== undefined && p[k] !== 0,
      ) ?? (p.mood === "withdrawn" ? "mood" : undefined);
    if (key !== undefined) {
      throw new RenderError(
        `"section" shows a polyp open, its throat and stomach at their full length, and "${key}" draws it in: leave one of them out`,
        key,
      );
    }
  }
  if (
    p.arms === undefined &&
    p.coil !== undefined &&
    p.coil !== 0 &&
    form === "jellyfish"
  ) {
    throw new RenderError(
      `"coil" winds frilled mouth arms into a spiral: give "arms": "frilled" too`,
      "coil",
    );
  }
}

function stateOf(p: Props): CnidarianState {
  const table = moodsOf(p.form);
  const m = Object.hasOwn(table, p.mood) ? table[p.mood] : undefined;
  if (m === undefined) {
    const names = Object.keys(table);
    const other = CNIDARIAN_MOODS[isMedusa(p.form) ? "polyp" : "medusa"];
    const why =
      p.mood === "withdrawn"
        ? `${CALLED[p.form]} has no column to draw into`
        : Object.hasOwn(other, p.mood)
          ? `${CALLED[p.form]} is fixed by its foot and does not swim`
          : `there is no mood "${p.mood}"${suggest(p.mood, names)}`;
    throw new RenderError(
      `${why}; ${CALLED[p.form]}'s moods are ${names.join(", ")}`,
      "mood",
    );
  }
  return {
    spread: clamp(p.spread ?? m.spread),
    trail: clamp(p.trail ?? m.trail),
    flat: p.form === "jellyfish" ? clamp(p.flat ?? m.flat) : 0,
    lean: clamp(p.lean ?? m.lean),
    withdraw: clamp(p.withdraw ?? m.withdraw),
  };
}

function buildOf(p: Props, stageOver?: number): CnidarianBuild {
  const stage = stageOver ?? stageIndex(p.stage, JELLY_STAGES);
  refuseAct(p, stage);
  refuse(p);
  const { form } = p;
  const given = Object.fromEntries(
    Object.entries(p.proportions).filter(([, v]) => v !== undefined),
  );
  const q: CnidarianProportions = { ...DEFAULT_Q[form], ...given };
  const body = named(p.color, {});
  const pick = (v: string | undefined, or: string): string =>
    v === undefined ? or : named(v, {});
  const lobes = p.lobes ?? 8;
  return {
    form,
    q,
    clarity: p.clarity ?? (form === "box" ? 0.85 : 0.6),
    lobes,
    lappets: p.lappets ?? 4 * lobes,
    senses: p.senses ?? "clefts",
    tentacles: p.tentacles ?? DEFAULT_COUNT[form],
    clusters: p.clusters ?? 0,
    rows: p.rows ?? 5,
    arms: p.arms ?? "tapered",
    coil: p.coil ?? 0,
    gonads: p.gonads ?? "folds",
    canals: p.canals ?? "pouches",
    rays: p.rays ?? 0,
    tubercles: p.tubercles,
    beads: p.beads,
    buds: p.buds,
    section: p.section,
    ...(p.close === undefined ? {} : { close: p.close, sting: p.sting }),
    ...(stage < 5 && p.young !== undefined
      ? {
          stage,
          young: {
            tentacles: p.young.tentacles,
            discs: p.young.discs,
            eggColor: named(p.young.eggColor, {}),
            larvaColor: named(p.young.larvaColor, {}),
            polypColor: named(p.young.polypColor, {}),
            ephyraColor: named(p.young.ephyraColor, {}),
          },
        }
      : {}),
    colors: {
      body,
      margin: pick(p.marginColor, toned(body, -0.08)),
      mark: pick(p.markColor, toned(body, 0.12)),
      tentacles: pick(p.tentacleColor, toned(body, -0.05)),
      arms: pick(p.armColor, toned(body, 0.04)),
      gonads: pick(p.gonadColor, "#c98fa0"),
      organs: pick(p.organColor, toned(body, -0.1)),
      disc: pick(p.discColor, toned(body, 0.06)),
      beads: pick(p.beadColor, "#3f8fd2"),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: stateOf(p),
    pulse: p.pulse,
    feed: p.feed,
    contract: p.contract,
    view: p.view,
    facing: p.facing,
  };
}

const schema = props;

/** A Cnidarian node's props, parsed, as its build. */
export function cnidarianBuild(given: Record<string, unknown>): CnidarianBuild {
  return buildOf(schema.parse(given));
}

function buildIn(p: Props, ctx: RenderContext | undefined): CnidarianBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  // A stage moved goes by the stages between, in order; what the grown
  // jellyfish is asked to do waits until it is one.
  const s0 = stageIndex(from.stage, JELLY_STAGES);
  const s1 = stageIndex(p.stage, JELLY_STAGES);
  const stage = s0 === s1 ? undefined : lerp(s0, s1, was.t);
  const q: Props =
    stage === undefined
      ? p
      : { ...p, mood: "calm", view: "side", section: false, pulse: 0 };
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  if (squash === 1) {
    return buildOf(q, stage);
  }
  const b = buildOf({ ...q, facing }, stage);
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(cnidarianBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(cnidarianBounds(b)) },
  };
}

/** Each polyp's drawing as kept, fasting, by the elements kept. */
const FASTING = new WeakMap<readonly Element[], Fasting>();

/**
 * A polyp is drawn from itself fasting, kept apart while every prop but
 * `feed` holds: a frame of a meal solves and draws again only the
 * tentacles that bend, the mouth and the morsel. A medusa's pulse moves
 * all of it, so it is drawn whole.
 */
function renderCnidarian(p: Props, ctx: RenderContext): Element[] {
  const b = buildIn(p, ctx);
  if (b.close !== undefined) {
    return framed(b, drawSting(b.sting ?? 0, b.colors.tentacles));
  }
  if (isYoung(b)) {
    return drawGrowing(b);
  }
  if (isMedusa(b.form)) {
    return drawCnidarian(b);
  }
  const { feed: _feed, ...still } = p;
  const kept = keptPart("cnidarian", still, ctx, (q, c) => {
    // It has no meal.
    const at = { ...buildIn(q as Props, c), feed: 0 };
    const rest = fasting(at);
    const els = drawCnidarian(at, "cnidarian", rest);
    FASTING.set(els, rest);
    return els;
  });
  return drawCnidarian(b, "cnidarian", FASTING.get(kept) ?? fasting(b));
}

export const Cnidarian = component({
  describe:
    'A jellyfish, box jellyfish, sea anemone or hydra: a mouth ringed by stinging tentacles, hanging from a bell that swims or standing on a column. Built from its parts, from the side or straight above ("view": "above"): asset names a species, as scene_library {"assets": "…"} finds them; props beside it change its build. form: jellyfish (a see-through bell, four oral arms), box (a square bell, tentacles at its four corners), anemone (a broad column, rings of tentacles) or hydra (a thin column, a few long tentacles). section: true cuts it in half down its axis, showing its layers, stomach and mouth. Tentacles keep their length however they bend. A bell takes clarity (0 to 1, how see-through), lobes and lappets (its margin\'s), senses (clefts or lobes, where its sense organs sit), tentacles (how many to draw), clusters (gathers them in bunches under the bell), arms (tapered, frilled or curtains), coil (their turns), gonads (horseshoes or folds), canals (branched or pouches) and rays (stripes down it); an anemone tentacles, rows, tubercles and beads; a hydra tentacles and buds. proportions, over the bell\'s diameter: bell (its height), squeezed (that at the height of a pulse), jelly, lobes, tentacles, thickness, arms, gonads, manubrium; or over the column\'s height: width, tentacles, thickness. color, marginColor, markColor, tentacleColor, armColor, gonadColor, organColor, discColor, beadColor. mood: a bell\'s calm, swimming (tipped the way it faces, all streaming behind) or hunting (tentacles spread); a column\'s calm, hunting or withdrawn; or drive spread, trail, flat and lean, or spread and withdraw (0 to 1), each winning over the mood. Counts, each at rest on whole numbers, animated from 0 to 3 for three: pulse (the bell squeezes fast, refills slowly and coasts, its tentacles and arms trailing it); feed (a column\'s tentacle brings food to its mouth), contract (it pulls in fast and opens slowly). close: "stingingCell" draws one of its stinging cells large in place of the animal, under the skin of what touches it, and sting counts it firing: 0 shut, 1 its hair touched, 2 its thread through the skin, 3 turned inside out, its venom out. stage: egg, larva, polyp, strobila (a stack of young), ephyra (one let go) or adult (the default), or a number 0 to 5, for a jellyfish whose young are drawn: animate it, or set a stage name over a few seconds, and each gives way to the next; none is to scale, and pulse beats an ephyra too. young, which a species that has it gives, says what they are: tentacles (its polyp\'s), discs (young in the stack), eggColor, larvaColor, polypColor, ephyraColor. Anchors: bell, margin, mouth, arm, tentacle, pedalium, column, foot, bud (tips, for an arm or a tentacle); a polyp has mouth, column and foot, a strobila column and foot, an ephyra mouth, an egg, a larva and a stinging cell none. Keyed parts: exumbrella, subumbrella, margin, lappets, velarium, rhopalia, rays, arm1-arm4, manubrium, lips, pedalia, stomach, pouches, canals, gonads, column, tubercles, beads, stalk, pedalDisc, basalDisc, oralDisc, hypostome, mouth, tentacles, bud1, food; cut open, mesoglea, ringCanal, pharynx, mesenteries, ectoderm, endoderm, cavity; of the young, egg, planula, cilia, polyp, strobila, discs, ephyra, stone; up close, stingingCells, nematocysts, lid, trigger, thread, barbs, venom, victim.',
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing", "stage"],
  render: renderCnidarian,
  anchors: (p: Props, ctx) => anchorsOf(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => cnidarianBounds(buildOf(p)),
});
