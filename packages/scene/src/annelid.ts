/**
 * Annelid: the segmented worms, an earthworm, a leech, a ragworm, a
 * lugworm and a fan worm, from one plan: a tube of rings, each a
 * segment, between a lobe in front of the mouth (the prostomium) and a
 * last piece round the anus (the pygidium). What differs is what each
 * ring carries and how the rings move:
 *
 * - an earthworm's rings carry four pairs of setae and, a third of the
 *   way back, the clitellum; it crawls by peristalsis, each ring
 *   keeping its volume, so a ring drawn long is drawn thin;
 * - a leech has a fixed number of segments, each ringed by annuli, a
 *   sucker at either end and no setae; it loops between its suckers;
 * - a ragworm's rings carry a parapodium either side, its head eyes,
 *   palps, antennae and tentacular cirri; it swims with a wave that runs
 *   forward, its parapodia paddling in it;
 * - a lugworm has a thick trunk with gills and a thin tail; it pumps
 *   water through its burrow with waves from tail to head;
 * - a fan worm lives in a tube, a crown of feathery radioles at its
 *   head, which it draws down into the tube.
 *
 * The body is a spine of stations in three dimensions (tube.ts), two to
 * a ring, each with an elliptical cross-section, seen from the side and
 * a little above or straight down. Lengths along it are material: ring k
 * runs from k to k + 1, and a ring's length now is its length at rest
 * times its stretch, so the count of rings never changes and their
 * total length changes only as a mood says.
 *
 * Distances are the drawing's: the body is 4 long at rest. Proportions
 * are over the body's length or its width. notebooks/assets.md says
 * where each number comes from.
 */

import { INTERIOR, mirrored, silhouette, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import type { GroupElement } from "./element.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { formatColor, parseColor, withAlpha } from "./color.ts";
import { linear } from "./gradient.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import type { Thread } from "./strand.ts";
import { ccw, ribbonPath, thread } from "./strand.ts";
import { carry, fitted, restyled } from "./kept-shapes.ts";
import { keepWarm, keptPart } from "./memo.ts";
import { suggest } from "./suggest.ts";
import type { Camera, Station, V3, View } from "./tube.ts";
import {
  VIEWS,
  add3,
  cross3,
  depthOf,
  dot3,
  facingAngle,
  framed,
  heading3,
  norm3,
  project,
  rotate3,
  scale3,
  sub3,
  surface,
  toViewer,
} from "./tube.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;

/**
 * How far an outline drawn again for a pose may stray from the one it
 * stands for, in the drawing's units; 0 at rest, where every point is
 * drawn. Set only while a posed drawing is made (`leanly`).
 */
let fine = 0;

/**
 * What a posed figure strays by, at most, before it is smoothed: a worm
 * 4.4 long fills a frame 800 pixels wide at about 180 to a unit, so
 * about half a pixel.
 */
const FINE = 0.003;

/** Points as an outline keeps them: all at rest, else only those its shape needs. */
const kept = (pts: readonly Vec[], closed: boolean): readonly Vec[] =>
  fine > 0 && pts.length > 3 ? thinned(pts, closed) : pts;

/**
 * How many tolerances across an outline must be to be thinned: one
 * smaller, a leech's eye a pixel across, keeps every point, as the
 * tolerance would take a third of it, and it costs little.
 */
const SMALL = 8;

/**
 * The points an outline needs, to the tolerance. A ring is split at the
 * point farthest from its first and each half thinned apart: thinned
 * whole, from its first point round to its last beside it, a ring's
 * chord is next to nothing, and a small one (an eye, a dot) would keep
 * only its first point and the one opposite, and vanish.
 */
function thinned(pts: readonly Vec[], closed: boolean): Vec[] {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const size = Math.max(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  );
  if (size < SMALL * fine) {
    return [...pts];
  }
  if (!closed) {
    return P.simplified(pts, fine, true);
  }
  const [x, y] = pts[0]!;
  let far = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i]![0] - x, pts[i]![1] - y);
    if (d > Math.hypot(pts[far]![0] - x, pts[far]![1] - y)) {
      far = i;
    }
  }
  return [
    ...P.simplified(pts.slice(0, far + 1), fine, true),
    ...P.simplified(pts.slice(far), fine, true).slice(1),
  ];
}

/**
 * Points as a smooth outline keeps them: those its shape needs, and
 * the neighbor beside each where the curve through them would leave it
 * along another tangent than the full outline's: at a sharp turn, and
 * where a long stretch kept as one meets short ones. A curve through
 * the needed points alone would bow out past either, far past the
 * tolerance; along an even curve they hold it.
 */
function keptSmooth(pts: readonly Vec[], closed: boolean): readonly Vec[] {
  if (fine === 0 || pts.length <= 3) {
    return pts;
  }
  const n = pts.length;
  const need = new Set(thinned(pts, closed));
  const ks = pts.flatMap((p, i) => (need.has(p) ? [i] : []));
  const keep = new Uint8Array(n);
  const len = (i: number, j: number): number =>
    Math.hypot(pts[j]![0] - pts[i]![0], pts[j]![1] - pts[i]![1]);
  const turn = (i: number): number => {
    const a = pts[(i - 1 + n) % n]!;
    const p = pts[i]!;
    const c = pts[(i + 1) % n]!;
    const t =
      libm.atan2(c[1] - p[1], c[0] - p[0]) -
      libm.atan2(p[1] - a[1], p[0] - a[0]);
    return Math.abs(libm.atan2(libm.sin(t), libm.cos(t)));
  };
  for (let m = 0; m < ks.length; m++) {
    const i = ks[m]!;
    keep[i] = 1;
    const end = !closed && (i === 0 || i === n - 1);
    const before = m > 0 ? len(ks[m - 1]!, i) : closed ? len(ks.at(-1)!, i) : 0;
    const after =
      m < ks.length - 1 ? len(i, ks[m + 1]!) : closed ? len(i, ks[0]!) : 0;
    const sharp = !end && turn(i) > SHARP;
    if (sharp || after > UNEVEN * before) {
      keep[(i + 1) % n] = 1;
    }
    if (sharp || before > UNEVEN * after) {
      keep[(i - 1 + n) % n] = 1;
    }
  }
  return pts.filter((_, i) => keep[i] === 1);
}

/** A turn of the outline at a point sharp enough to keep its neighbors: 25 degrees. */
const SHARP = 25 * DEG;

/** How much longer one stretch kept whole may be than the next before the point between keeps its neighbor. */
const UNEVEN = 2.5;

const smoothed = (pts: readonly Vec[], closed = false): P.Path =>
  P.smooth(keptSmooth(pts, closed), closed);

const lined = (pts: readonly Vec[], closed = false): P.Path =>
  P.polyline(kept(pts, closed), closed);

/** A thread's ribbon, as strand.ts draws it, leaner where a pose is drawn. */
function ribboned(
  q: readonly Vec[],
  half: (i: number, side: -1 | 1) => number,
): P.Path {
  if (fine === 0) {
    return ribbonPath(q, half);
  }
  const pts = ribbonPathPts(q, (i) => half(i, 1));
  // As ribbonPath, rounded past its last point.
  const n = q.length - 1;
  const a = q[Math.max(0, n - 1)]!;
  const end = q[n]!;
  const l = Math.hypot(end[0] - a[0], end[1] - a[1]) || 1;
  const tip = half(n, 1);
  const way: Vec = [(end[0] - a[0]) / l, (end[1] - a[1]) / l];
  return smoothed(
    [
      ...pts.slice(0, n + 1),
      [end[0] + way[0] * tip, end[1] + way[1] * tip],
      ...pts.slice(n + 1),
    ],
    true,
  );
}

/** Draws with outlines kept to `tol` (scaled into the drawing's own units). */
function leanly<T>(tol: number, f: () => T): T {
  const was = fine;
  fine = tol;
  try {
    return f();
  } finally {
    fine = was;
  }
}

/** The body's length at rest, in the drawing's units. */
export const LENGTH = 4;

export const ANNELID_FORMS = [
  "earthworm",
  "leech",
  "ragworm",
  "lugworm",
  "fanworm",
] as const;
export type AnnelidForm = (typeof ANNELID_FORMS)[number];

/** What a form is called in words. */
const CALLED: Readonly<Record<AnnelidForm, string>> = {
  earthworm: "an earthworm",
  leech: "a leech",
  ragworm: "a ragworm",
  lugworm: "a lugworm",
  fanworm: "a fan worm",
};

/** How high each form is looked at from the side, degrees above level. */
const ELEVATION: Readonly<Record<AnnelidForm, number>> = {
  earthworm: 16,
  leech: 30,
  ragworm: 24,
  lugworm: 16,
  fanworm: 14,
};

export const cameraFor = (form: AnnelidForm, view: View): Camera => {
  const e = (view === "above" ? 90 : ELEVATION[form]) * DEG;
  return { cos: libm.cos(e), sin: libm.sin(e) };
};

// ----- Moods ----------------------------------------------------------------------

/** How a worm holds itself, each from 0 to 1. */
export interface AnnelidState {
  /** Shortened and thickened at constant volume, as a worm touched draws in. */
  readonly shorten: number;
  /** The fore end raised: an earthworm probing, a leech questing from its hind sucker. */
  readonly raise: number;
  /** A ragworm's pharynx or a lugworm's proboscis turned out of the mouth. */
  readonly evert: number;
  /** A fan worm drawn down into its tube. */
  readonly withdraw: number;
  /** How far a ragworm's body bends in its wave, side to side. */
  readonly wave: number;
}

const STILL: AnnelidState = {
  shorten: 0,
  raise: 0,
  evert: 0,
  withdraw: 0,
  wave: 0,
};

export const ANNELID_MOODS: Readonly<
  Record<AnnelidForm, Readonly<Record<string, AnnelidState>>>
> = {
  earthworm: {
    calm: STILL,
    probing: { ...STILL, raise: 1 },
    contracted: { ...STILL, shorten: 1 },
  },
  leech: {
    calm: STILL,
    questing: { ...STILL, raise: 1 },
    contracted: { ...STILL, shorten: 1 },
  },
  ragworm: {
    calm: { ...STILL, wave: 0.35 },
    swimming: { ...STILL, wave: 1 },
    feeding: { ...STILL, wave: 0.2, evert: 1 },
  },
  lugworm: {
    calm: STILL,
    feeding: { ...STILL, evert: 1 },
    contracted: { ...STILL, shorten: 1 },
  },
  fanworm: {
    calm: STILL,
    withdrawn: { ...STILL, withdraw: 1 },
  },
};

/** The count each form makes, at rest on whole numbers. */
export const COUNTS: Readonly<Record<AnnelidForm, AnnelidCount>> = {
  earthworm: "crawl",
  leech: "loop",
  ragworm: "swim",
  lugworm: "irrigate",
  fanworm: "retract",
};
export type AnnelidCount = "crawl" | "loop" | "swim" | "irrigate" | "retract";

// ----- The build ------------------------------------------------------------------

/** Lengths over the body's length (width, crown, tube) or its width (the rest). */
export interface AnnelidProportions {
  /** The body's widest diameter over its length. */
  readonly width: number;
  /** Depth over width: below 1 a body flattened back to belly. */
  readonly depth: number;
  /** An earthworm's tail: depth over width at its end, flattened. */
  readonly tail: number;
  /** A lugworm's tail, without chaetae or gills, as a share of its length. */
  readonly trunk: number;
  /** A parapodium's reach, over the width. */
  readonly parapodia: number;
  /** The longest tentacular cirrus, over the width. */
  readonly cirri: number;
  /** A leech's hind sucker, its diameter over the width. */
  readonly sucker: number;
  /** A lugworm's gills, their height over the width. */
  readonly gills: number;
  /** A fan worm's radioles, over the body's length. */
  readonly crown: number;
  /** A fan worm's tube above the ground, over the body's length. */
  readonly tube: number;
}

export interface AnnelidColors {
  readonly body: string;
  readonly belly: string;
  readonly head: string;
  readonly tail: string;
  readonly clitellum: string;
  readonly mark: string;
  readonly vessel: string;
  readonly gills: string;
  readonly chaetae: string;
  readonly crown: string;
  readonly crownBand: string;
  readonly tube: string;
}

export type Section = "none" | "across" | "along";

export interface AnnelidBuild {
  readonly form: AnnelidForm;
  readonly q: AnnelidProportions;
  /** Rings from the peristomium to the pygidium, both counted. */
  readonly segments: number;
  readonly clitellum: readonly [number, number] | null;
  readonly tubercles: readonly [number, number] | null;
  readonly prostomium: "tanylobic" | "epilobic";
  readonly annuli: number;
  readonly eyes: number;
  readonly stripes: number;
  readonly bands: boolean;
  readonly spots: boolean;
  readonly chaetigers: number;
  readonly gills: readonly [number, number] | null;
  readonly thorax: number;
  readonly radioles: number;
  readonly tube: boolean;
  readonly section: Section;
  /** The ring a cut across goes through. */
  readonly cut: number;
  readonly colors: AnnelidColors;
  readonly outline?: string;
  readonly state: AnnelidState;
  readonly crawl: number;
  readonly loop: number;
  readonly swim: number;
  readonly irrigate: number;
  readonly retract: number;
  readonly view: View;
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

// ----- Rings ----------------------------------------------------------------------

/**
 * A leech's annuli by segment, from the first: the head's few, five to
 * each segment of the middle of the body (Fox), and fewer toward the
 * hind sucker, which the last seven segments make.
 */
export const LEECH_ANNULI = [
  1, 1, 1, 2, 3, 3, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 2, 2,
] as const;

/** Segments a leech's hind sucker is made of. */
export const LEECH_SUCKER = 7;

/** How many rings the drawn body has: a leech's last seven are its sucker. */
export const bodyRings = (b: AnnelidBuild): number =>
  b.form === "leech" ? b.segments - LEECH_SUCKER : b.segments;

/** Each ring's length at rest, in rings of the middle of the body. */
function restRings(b: AnnelidBuild): number[] {
  const n = bodyRings(b);
  if (b.form === "leech") {
    return Array.from(
      { length: n },
      (_, i) => (LEECH_ANNULI[Math.min(i, LEECH_ANNULI.length - 1)] ?? 5) / 5,
    );
  }
  if (b.form === "lugworm") {
    // The trunk, the achaetous head and the chaetigers, is (1 - tail)
    // of the length; the tail's rings, the rest.
    const head = 2;
    const trunk = head + b.chaetigers;
    const tail = n - trunk;
    const t = b.q.trunk;
    const front = (1 - t) / trunk;
    const back = t / Math.max(1, tail);
    return Array.from({ length: n }, (_, i) =>
      i < head ? 0.6 * front : i < trunk ? front : back,
    ).map((x, _i, all) => x * (n / all.reduce((s, y) => s + y, 0)));
  }
  return Array.from({ length: n }, () => 1);
}

/** How far the prostomium reaches ahead of the first ring, in rings. */
const PROSTOMIUM: Readonly<Record<AnnelidForm, number>> = {
  earthworm: 1.1,
  leech: 0.5,
  ragworm: 1.6,
  lugworm: 0.7,
  fanworm: 0.6,
};

/** The body's radius along it, as a share of its widest, u from head to tail. */
function girth(b: AnnelidBuild, u: number, sigma: number): number {
  const ss = smoothstep;
  switch (b.form) {
    case "earthworm": {
      const head = lerp(0.42, 1, ss(clamp(u / 0.11)));
      const back = lerp(1, 0.82, ss(clamp((u - 0.35) / 0.6)));
      const cl = b.clitellum;
      const swell =
        cl === null
          ? 0
          : 0.07 *
            ss(clamp(sigma - cl[0] + 1.2)) *
            ss(clamp(cl[1] - sigma + 0.2));
      return head * back * (1 + swell);
    }
    case "leech": {
      const head = lerp(0.3, 1, ss(clamp(u / 0.55)));
      const back = lerp(1, 0.78, ss(clamp((u - 0.62) / 0.38)));
      return head * back;
    }
    case "ragworm": {
      const head = lerp(0.6, 1, ss(clamp(u / 0.07)));
      const back = lerp(1, 0.3, ss(clamp((u - 0.4) / 0.6)));
      return head * back;
    }
    case "lugworm": {
      const trunk = 2 + b.chaetigers;
      const head = lerp(0.55, 1, ss(clamp(sigma / 4)));
      const fat = 1 - 0.1 * libm.pow((sigma - 10) / 10, 2);
      const tail = ss(clamp((sigma - trunk + 1.5) / 3));
      return head * lerp(clamp(fat, 0.85, 1), 0.46, tail);
    }
    case "fanworm": {
      const thorax = 1 - 0.15 * ss(clamp((sigma - b.thorax) / 6));
      return thorax * lerp(1, 0.45, ss(clamp((u - 0.5) / 0.5)));
    }
  }
}

// ----- Counts ----------------------------------------------------------------------

/** How many rings a peristaltic wave spans, as a share of the body. */
const WAVE = 0.34;
/** How far a ring stretches and shortens in the wave, as a share of its length. */
const STRAIN = 0.3;
/** How much shorter `shorten` draws a worm, at 1. */
const SHORTEN = 0.42;

/** How strong a stride's wave is at a point of it: rising, then falling off. */
const envelope = (p: number): number =>
  smoothstep(clamp(p / 0.22)) * smoothstep(clamp((1 - p) / 0.22));

/**
 * The stretch a peristaltic wave gives material point `sigma` of a
 * body of `n` rings, `p` of the way through a stride, `ahead` true for
 * a wave that runs from head to tail. The wave is one stretch and one
 * squeeze, so it lengthens the body nowhere: the half toward the head
 * is long and thin, the other short and thick, anchored by its setae.
 */
export function waveAt(
  sigma: number,
  n: number,
  p: number,
  ahead: boolean,
): number {
  const w = WAVE * n;
  const from = w / 2;
  const to = n - w / 2;
  const c = ahead ? lerp(from, to, p) : lerp(to, from, p);
  const x = (sigma - (c - w / 2)) / w;
  if (x <= 0 || x >= 1) {
    return 0;
  }
  // Toward the head short, toward the tail long.
  return -STRAIN * envelope(p) * libm.sin(2 * Math.PI * x);
}

/** Where a peristaltic wave's anchor is, the middle of its squeeze. */
function anchorOf(n: number, p: number, ahead: boolean): number {
  const w = WAVE * n;
  const c = ahead ? lerp(w / 2, n - w / 2, p) : lerp(n - w / 2, w / 2, p);
  return c - w / 4;
}

/** A leech's arch: how far it is drawn up, 0 to 1, and which end is fixed. */
export function loopAt(p: number): {
  readonly arch: number;
  readonly front: boolean;
} {
  if (p < 0.5) {
    return { arch: smoothstep(clamp(p / 0.42)), front: true };
  }
  return { arch: 1 - smoothstep(clamp((p - 0.5) / 0.42)), front: false };
}

/** How far down its tube a fan worm is through a retreat: fast in, slow out. */
export function retreatAt(p: number): number {
  if (p <= 0) {
    return 0;
  }
  if (p < 0.1) {
    return smoothstep(p / 0.1);
  }
  if (p < 0.35) {
    return 1;
  }
  return 1 - smoothstep(clamp((p - 0.35) / 0.65));
}

// ----- The body ------------------------------------------------------------------

/** The body solved: its stations and where each ring begins. */
export interface Body {
  readonly cam: Camera;
  readonly st: readonly Station[];
  /** Each station's material place: ring k runs from k to k + 1, the prostomium below 0. */
  readonly sigma: readonly number[];
  /** Each station's stretch. */
  readonly stretch: readonly number[];
  /** The station at the start of each ring, and at the end of the last. */
  readonly ring: readonly number[];
  /** The station in the middle of each ring. */
  readonly middle: readonly number[];
  /** Its length along the spine, now. */
  readonly length: number;
  /** How far forward a count has carried it, in the drawing's units. */
  readonly carried: number;
  /** The widest radius, at rest. */
  readonly radius: number;
}

/** The stretch everywhere: a mood's shortening and a count's wave. */
function stretchOf(b: AnnelidBuild, sigma: number): number {
  const n = bodyRings(b);
  const base = 1 - SHORTEN * b.state.shorten;
  let e = 0;
  if (b.form === "earthworm" && b.crawl !== 0) {
    e = waveAt(sigma, n, cycle(b.crawl).phase, true);
  }
  if (b.form === "lugworm" && b.irrigate !== 0) {
    e = waveAt(sigma, n, cycle(b.irrigate).phase, false);
  }
  return base * (1 + e);
}

/** The angles the spine turns through, along it: yaw side to side, pitch up. */
interface Pose {
  readonly yaw: (u: number) => number;
  readonly pitch: (u: number) => number;
}

/** A ragworm's wave: how far along its body it has run. */
const SWIM_WAVES = 1.25;

function poseOf(b: AnnelidBuild): Pose {
  const s = b.state;
  switch (b.form) {
    case "earthworm":
    case "lugworm": {
      // Lying in a gentle bend; probing, the fore end lifts and turns.
      const bend = b.form === "earthworm" ? 7 : 5;
      return {
        yaw: (u) =>
          bend * libm.sin(Math.PI * (1.3 * u + 0.1)) +
          18 * s.raise * (1 - smoothstep(clamp(u / 0.2))),
        pitch: (u) => 40 * s.raise * (1 - smoothstep(clamp(u / 0.18))),
      };
    }
    case "leech": {
      const { arch } = loopAt(b.loop === 0 ? 0 : cycle(b.loop).phase);
      const top = ARCH * arch;
      return {
        yaw: () => 0,
        // Going back from the head: up the arch, then down it.
        pitch: (u) =>
          -(top * libm.sin(2 * Math.PI * u)) / DEG +
          // Questing: standing on its hind sucker, the body reaching up
          // and forward, curving over at its head.
          s.raise *
            (62 * smoothstep(clamp((1 - u) / 0.25)) -
              40 * (1 - smoothstep(clamp(u / 0.35)))),
      };
    }
    case "ragworm": {
      const phase = b.swim === 0 ? 0 : cycle(b.swim).phase;
      const amp = 9 + 25 * s.wave;
      return {
        // The wave runs from tail to head, the way it swims.
        yaw: (u) =>
          amp *
          lerp(0.35, 1, smoothstep(clamp(u / 0.3))) *
          libm.sin(2 * Math.PI * (SWIM_WAVES * u + phase)),
        pitch: () => 0,
      };
    }
    case "fanworm":
      return {
        yaw: (u) => 6 * libm.sin(Math.PI * u),
        pitch: () => 0,
      };
  }
}

/** How far a leech stands up off its front sucker, questing. */
const s0Raise = (b: AnnelidBuild): number =>
  b.form === "leech" ? b.state.raise : 0;

/**
 * Over how many rings the tail rounds to its end: about as far as the
 * body is thick there, at rest, and never less than most of a ring. A
 * leech ends in its sucker, square.
 */
function roundOf(
  b: AnnelidBuild,
  n: number,
  unit: number,
  radius: number,
): number {
  if (b.form === "leech") {
    return 0;
  }
  const thick = girth(b, 1, n) * radius;
  return clamp((0.85 * thick) / unit, Math.min(0.7, n / 3), Math.min(3, n / 3));
}

/** The body's stations, posed and placed. */
export function solveBody(b: AnnelidBuild, flat = false): Body {
  const n = bodyRings(b);
  const rest = restRings(b);
  const sum = rest.reduce((a, x) => a + x, 0);
  const pro = PROSTOMIUM[b.form];
  // A ring of the middle of the body, at rest, in the drawing's units.
  const unit = LENGTH / (sum + pro);
  const radius = (b.q.width * LENGTH) / 2;
  // The stations' material places: the prostomium's rounded tip, then
  // each ring's start and middle, then the pygidium's rounded end.
  const sigma: number[] = [];
  for (const f of [1, 0.97, 0.88, 0.74, 0.55, 0.32, 0.12]) {
    sigma.push(-pro * f);
  }
  // The tail rounds over a length near its own thickness, in rings, so
  // a stout worm ends in a dome and not a cut; stations close together
  // there draw the curve.
  const round = roundOf(b, n, unit, radius);
  const tail =
    round === 0 ? [] : [0.5, 0.32, 0.18, 0.08, 0.025].map((g) => n - round * g);
  const ring: number[] = [];
  const middle: number[] = [];
  for (let k = 0; k < n; k++) {
    for (const x of tail) {
      if (x > k - 0.5 && x < k) {
        sigma.push(x);
      }
    }
    ring.push(sigma.length);
    sigma.push(k);
    for (const x of tail) {
      if (x > k && x < k + 0.5) {
        sigma.push(x);
      }
    }
    middle.push(sigma.length);
    sigma.push(k + 0.5);
  }
  for (const x of tail) {
    if (x > n - 0.5) {
      sigma.push(x);
    }
  }
  ring.push(sigma.length);
  sigma.push(n);
  const restLen = (x: number): number =>
    x < 0 ? unit : unit * rest[Math.min(n - 1, Math.floor(x))]!;
  // Stretch at each station, and the arc length to it from the tip.
  const stretch = sigma.map((x) => (x < 0 ? 1 : stretchOf(b, x)));
  const along: number[] = [0];
  for (let i = 1; i < sigma.length; i++) {
    const [x0, x1] = [sigma[i - 1]!, sigma[i]!];
    // Each piece integrated finely, so a wave's stretch and squeeze
    // cancel as they do in the material.
    let d = 0;
    const steps = 8;
    for (let k = 0; k < steps; k++) {
      const x = lerp(x0, x1, (k + 0.5) / steps);
      const s = x < 0 ? 1 - SHORTEN * b.state.shorten : stretchOf(b, x);
      d += ((x1 - x0) / steps) * restLen(x) * (x < 0 ? 1 : s);
    }
    along.push(along[i - 1]! + d);
  }
  // The wave moves no length from one end to the other: what the fine
  // sum leaves over is only the sum's own error, taken out evenly.
  const total = along.at(-1)!;
  const want = LENGTH * (1 - SHORTEN * b.state.shorten);
  const fix = want / total;
  for (let i = 0; i < along.length; i++) {
    along[i] = along[i]! * fix;
  }
  const length = want;
  const pose = poseOf(b);
  const yaw = (u: number): number => (flat ? 0 : pose.yaw(u));
  // Points, from the tip back along -x.
  const pts: V3[] = [[0, 0, 0]];
  for (let i = 1; i < sigma.length; i++) {
    const u = (along[i - 1]! + along[i]!) / 2 / length;
    const dir = heading3(180 + yaw(u), -pose.pitch(u));
    pts.push(add3(pts[i - 1]!, scale3(dir, along[i]! - along[i - 1]!)));
  }
  // Radii: each ring keeps its volume, so it is as much thinner as it
  // is longer.
  const rx: number[] = [];
  const ry: number[] = [];
  sigma.forEach((x, i) => {
    const u = clamp(along[i]! / length);
    let r: number;
    if (x < 0) {
      // The prostomium, rounded to a tip.
      const t = 1 - x / -pro;
      r = girth(b, 0, 0) * Math.sqrt(clamp(1 - libm.pow(1 - t, 2)));
    } else {
      r = girth(b, u, x) / Math.sqrt(stretch[i]!);
      // The last rings rounded to the end.
      const end = n - x;
      if (end < round) {
        r *= Math.sqrt(clamp(1 - libm.pow(1 - end / round, 2), 0.02, 1));
      }
    }
    r = Math.max(r, 0.015) * radius;
    let depth = b.q.depth;
    if (b.form === "earthworm") {
      depth *= lerp(1, b.q.tail, smoothstep(clamp((u - 0.7) / 0.3)));
    }
    const wide = b.form === "earthworm" ? 1 + (1 - depth) * 0.25 : 1;
    rx.push(r * wide);
    ry.push(r * depth);
  });
  // A leech stands on both suckers, the first ring's underside and the
  // last's on the ground together: tipped about its head so they are.
  if (b.form === "leech" && s0Raise(b) === 0) {
    const low = (from: number, to: number): V3 => {
      let best = from;
      for (let i = from; i < to; i++) {
        if (pts[i]![2] - ry[i]! < pts[best]![2] - ry[best]!) {
          best = i;
        }
      }
      return [pts[best]![0], 0, pts[best]![2] - ry[best]!];
    };
    const f = low(0, ring[1]! + 1);
    const h = low(ring.at(-2)!, pts.length);
    const a = -libm.atan((h[2] - f[2]) / (h[0] - f[0]));
    const [c, sn] = [libm.cos(a), libm.sin(a)];
    for (let i = 0; i < pts.length; i++) {
      const [x, y, zz] = pts[i]!;
      pts[i] = [x * c - zz * sn, y, x * sn + zz * c];
    }
  }
  // Placed: a crawling or looping worm carried by what grips the
  // ground, so it stays put; any other with its tip where it rests.
  let shiftX = length / 2 - pts[0]![0];
  let carried = 0;
  if (b.form === "earthworm" && cycle(b.crawl).phase !== 0) {
    // The anchor's material holds still on the ground while the anchor
    // runs back along it: measured from where the rest pose puts that
    // material, the worm has moved on by what the wave passed over less
    // what it squeezed, so it ends a stride exactly a stride ahead.
    const p = cycle(b.crawl).phase;
    const a = anchorOf(n, p, true);
    const rest = solveBody({ ...b, crawl: 0 });
    const { moved, stride } = crawlPlace(b, n, unit, p);
    carried = stride * p;
    const passed =
      (a - anchorOf(n, 0, true)) * unit * (1 - SHORTEN * b.state.shorten);
    shiftX =
      xAt(
        rest.st.map((s) => s.p),
        rest.sigma,
        a,
      ) +
      passed -
      moved -
      carried -
      xAt(pts, sigma, a);
  }
  if (b.form === "leech" && b.loop !== 0) {
    const p = cycle(b.loop).phase;
    const lo = loopReach(b);
    const stride = length - lo;
    carried = stride * p;
    // The front sucker holds while the hind one is brought up to it;
    // then the hind one holds while the front reaches on.
    shiftX = loopAt(p).front
      ? length / 2 - pts[0]![0] - carried
      : length / 2 - lo - pts.at(-1)![0] - carried;
  }
  const placedPts = pts.map((p): V3 => [p[0] + shiftX, p[1], p[2]]);
  // A swimming ragworm keeps its middle; others lie on the ground.
  if (b.form === "ragworm") {
    const my =
      placedPts.reduce((a, p) => a + p[1], 0) / Math.max(1, placedPts.length);
    for (let i = 0; i < placedPts.length; i++) {
      const p = placedPts[i]!;
      placedPts[i] = [p[0], p[1] - my, p[2]];
    }
  }
  const ground = Math.min(...placedPts.map((p, i) => p[2] - ry[i]!));
  const lifted = placedPts.map((p): V3 => [p[0], p[1], p[2] - ground]);
  const st = framed(lifted, rx, ry, middle[Math.floor(n / 2)] ?? 0);
  return {
    cam: cameraFor(b.form, flat ? "side" : b.view),
    st,
    sigma,
    stretch,
    ring,
    middle,
    length,
    carried,
    radius,
  };
}

/** Where along x material point `x` lies, between the stations either side. */
function xAt(pts: readonly V3[], sigma: readonly number[], x: number): number {
  for (let i = 1; i < sigma.length; i++) {
    if (sigma[i]! >= x) {
      const t = (x - sigma[i - 1]!) / (sigma[i]! - sigma[i - 1]!);
      return lerp(pts[i - 1]![0], pts[i]![0], t);
    }
  }
  return pts.at(-1)![0];
}

/**
 * Where a crawling earthworm's anchor is on the ground, `p` through a
 * stride, and how far a whole stride carries it. The anchor's material
 * does not move; the anchor itself runs back along the body with the
 * wave, so its place moves back by the length of what it passes.
 */
function crawlPlace(
  b: AnnelidBuild,
  n: number,
  unit: number,
  p: number,
): { readonly moved: number; readonly stride: number } {
  const run = n - WAVE * n;
  const steps = 96;
  // Along the ground, from the anchor's start: the squeeze at the
  // anchor is 1 - STRAIN * envelope, and it passes `run` rings.
  const base = 1 - SHORTEN * b.state.shorten;
  const moved = (to: number): number => {
    let x = 0;
    for (let k = 0; k < steps; k++) {
      const t = (to * (k + 0.5)) / steps;
      x += (to / steps) * run * unit * base * (1 - STRAIN * envelope(t));
    }
    return x;
  };
  // In a stride every ring moves forward by what the wave passed over
  // less what it took back: its stretch's excess over the squeeze.
  return { moved: moved(p), stride: run * unit * base - moved(1) };
}

/** How high a leech's arch turns, radians, drawn all the way up. */
const ARCH = 1.9;

/** How near a looping leech's suckers come, its arch drawn up. */
function loopReach(b: AnnelidBuild): number {
  const top = ARCH;
  // The chord of an arch whose angle is top * sin(2 pi u) is the
  // length times J0(top).
  let j = 0;
  const steps = 200;
  for (let k = 0; k < steps; k++) {
    const u = (k + 0.5) / steps;
    j += libm.cos(top * libm.sin(2 * Math.PI * u)) / steps;
  }
  return j * LENGTH * (1 - SHORTEN * b.state.shorten);
}

// ----- On the surface ---------------------------------------------------------------

/** An angle moved by whole turns to lie nearest `to`. */
const nearTurn = (theta: number, to: number): number =>
  theta + 360 * Math.round((to - theta) / 360);

/** A station between two, by material place. */
function stationAt(bd: Body, x: number): Station {
  const { sigma, st } = bd;
  let i = 1;
  while (i < sigma.length - 1 && sigma[i]! < x) {
    i++;
  }
  const a = st[i - 1]!;
  const c = st[i]!;
  const t = clamp((x - sigma[i - 1]!) / (sigma[i]! - sigma[i - 1]! || 1));
  return {
    p: [
      lerp(a.p[0], c.p[0], t),
      lerp(a.p[1], c.p[1], t),
      lerp(a.p[2], c.p[2], t),
    ],
    t: norm3([
      lerp(a.t[0], c.t[0], t),
      lerp(a.t[1], c.t[1], t),
      lerp(a.t[2], c.t[2], t),
    ]),
    u: norm3([
      lerp(a.u[0], c.u[0], t),
      lerp(a.u[1], c.u[1], t),
      lerp(a.u[2], c.u[2], t),
    ]),
    l: norm3([
      lerp(a.l[0], c.l[0], t),
      lerp(a.l[1], c.l[1], t),
      lerp(a.l[2], c.l[2], t),
    ]),
    rx: lerp(a.rx, c.rx, t),
    ry: lerp(a.ry, c.ry, t),
  };
}

/** The outward normal of a station's surface at `theta`. */
function normalAt(s: Station, theta: number): V3 {
  const a = theta * DEG;
  return norm3(
    add3(scale3(s.l, libm.sin(a) / s.rx), scale3(s.u, libm.cos(a) / s.ry)),
  );
}

/** How squarely a point of the surface faces the viewer, -1 to 1. */
const facing = (cam: Camera, s: Station, theta: number): number =>
  dot3(normalAt(s, theta), toViewer(cam));

/** The angles round a station that show, nearest-turned to `mid`. */
function shownRange(
  cam: Camera,
  s: Station,
  a: number,
  b: number,
): [number, number] | null {
  const v = facingAngle(cam, s);
  if (b - a >= 360) {
    return [v - 90, v + 90];
  }
  const m = nearTurn((a + b) / 2, v);
  const x = Math.max(v - 90, m - (b - a) / 2);
  const y = Math.min(v + 90, m + (b - a) / 2);
  return y > x ? [x, y] : null;
}

const pt = (cam: Camera, s: Station, theta: number, grow = 1): Vec =>
  project(cam, surface(s, theta, grow));

/** Points round a station's surface from angle a to b, as it shows. */
function arcPts(
  cam: Camera,
  s: Station,
  a: number,
  b: number,
  grow = 1,
): Vec[] {
  const n = Math.max(2, Math.ceil(Math.abs(b - a) / 12));
  return Array.from({ length: n + 1 }, (_, i) =>
    pt(cam, s, lerp(a, b, i / n), grow),
  );
}

/** A closed outline as points, or as a path drawn already. */
type Shape = Vec[] | P.Path;

/**
 * A patch of skin as `patch` draws it lean: its sides through the
 * points they need, its ends the exact arcs round their rings, one
 * outline turning as `ccw` turns its points.
 */
function patchPath(
  cam: Camera,
  lo: readonly Vec[],
  hi: readonly Vec[],
  first: readonly [Station, number, number],
  last: readonly [Station, number, number],
  grow: number,
): P.Path {
  const poly = [
    ...lo,
    ...arcPts(cam, last[0], last[1], last[2], grow).slice(1, -1),
    ...hi.toReversed(),
    ...arcPts(cam, first[0], first[2], first[1], grow).slice(1, -1),
  ];
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  const legs =
    a >= 0
      ? [
          smoothed(lo),
          ringArc(cam, last[0], last[1], last[2], grow),
          smoothed(hi.toReversed()),
          ringArc(cam, first[0], first[2], first[1], grow),
        ]
      : [
          ringArc(cam, first[0], first[1], first[2], grow),
          smoothed(hi),
          ringArc(cam, last[0], last[2], last[1], grow),
          smoothed(lo.toReversed()),
        ];
  const pts = legs.flatMap((leg, i) =>
    i === 0 ? leg[0]!.pts : leg[0]!.pts.slice(2),
  );
  return [{ closed: true, pts }];
}

/**
 * An arc round a station's surface from angle a to b, as it shows, in
 * cubics of at most 120 degrees each: an ellipse's arc, as the surface's
 * ring is, within two thousandths of its radius, a tenth of a pixel on
 * the thickest worm filling a frame 800 wide.
 */
function ringArc(
  cam: Camera,
  s: Station,
  a: number,
  b: number,
  grow = 1,
): P.Path {
  const c = project(cam, s.p);
  const f = (t: number): Vec => pt(cam, s, t, grow);
  // The ring's derivative, a radian on: its point a quarter turn on.
  const df = (t: number): Vec => {
    const q = f(t + 90);
    return [q[0] - c[0], q[1] - c[1]];
  };
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / 120 - 1e-9));
  const h = (b - a) / n;
  const k = (4 / 3) * libm.tan((h * DEG) / 4);
  const out = new P.PathBuilder().moveTo(...f(a));
  for (let i = 0; i < n; i++) {
    const t0 = a + h * i;
    const t1 = t0 + h;
    const [p0, p1, d0, d1] = [f(t0), f(t1), df(t0), df(t1)];
    out.cubicTo(
      p0[0] + k * d0[0],
      p0[1] + k * d0[1],
      p1[0] - k * d1[0],
      p1[1] - k * d1[1],
      p1[0],
      p1[1],
    );
  }
  return out.build();
}

/**
 * The piece of skin between material places x0 and x1 and angles a to
 * b, as much as shows: its edges along the body and, where it ends, the
 * ring's own curve across it, never a straight cut. Several pieces
 * where it goes round the back and comes again.
 */
function patch(
  bd: Body,
  x0: number,
  x1: number,
  a: number,
  b: number,
  grow = 1.02,
): Shape[] {
  const { cam, sigma } = bd;
  const xs = [x0];
  for (const x of sigma) {
    if (x > x0 + 1e-6 && x < x1 - 1e-6) {
      xs.push(x);
    }
  }
  xs.push(x1);
  const out: Shape[] = [];
  let lo: Vec[] = [];
  let hi: Vec[] = [];
  let first: [Station, number, number] | null = null;
  let last: [Station, number, number] | null = null;
  const flush = (): void => {
    if (first !== null && last !== null && lo.length >= 2 && fine > 0) {
      out.push(patchPath(cam, lo, hi, first, last, grow));
    } else if (first !== null && last !== null && lo.length >= 2) {
      out.push([
        ...lo,
        ...arcPts(cam, last[0], last[1], last[2], grow).slice(1, -1),
        ...hi.toReversed(),
        ...arcPts(cam, first[0], first[2], first[1], grow).slice(1, -1),
      ]);
    }
    lo = [];
    hi = [];
    first = null;
    last = null;
  };
  for (const x of xs) {
    const s = stationAt(bd, x);
    const r = shownRange(cam, s, a, b);
    if (r === null) {
      flush();
      continue;
    }
    lo.push(pt(cam, s, r[0], grow));
    hi.push(pt(cam, s, r[1], grow));
    first ??= [s, r[0], r[1]];
    last = [s, r[0], r[1]];
  }
  flush();
  return out;
}

/**
 * Closed outlines as one smooth path, filled as their union; a shape
 * given as a path already (a lean `stroke`) is taken as it is.
 */
const pieces = (polys: readonly Shape[]): P.Path =>
  polys.flatMap((q): P.Path => {
    if (q.length > 0 && !Array.isArray(q[0])) {
      return q as P.Path;
    }
    const pts = q as Vec[];
    return pts.length >= 3 ? smoothed(ccw(pts), true) : [];
  });

/** The body's outline: one smooth shape round its tip and its end. */
function outlineOf(bd: Body, upTo?: number): Vec[] {
  const { cam, st } = bd;
  const last = upTo ?? st.length - 1;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= last; i++) {
    const s = st[i]!;
    const v = facingAngle(cam, s);
    left.push(pt(cam, s, v - 90));
    right.push(pt(cam, s, v + 90));
  }
  // Round the end: the pygidium's dome past the last ring, or, short of
  // the end, that ring's own curve across it, as it shows.
  const s = st[last]!;
  const v = facingAngle(cam, s);
  const end =
    last === st.length - 1
      ? domePts(cam, s, v)
      : arcPts(cam, s, v - 90, v + 90);
  return [...left, ...end.slice(1, -1), ...right.toReversed()];
}

/** How far the pygidium's dome reaches past the last ring. */
const domeOf = (s: Station): number => 0.45 * Math.min(s.rx, s.ry);

/**
 * The dome that ends the body past the last ring, seen from the camera,
 * from the ring's edge at angle v − 90 round to its edge at v + 90.
 */
function domePts(cam: Camera, s: Station, v: number): Vec[] {
  const l = sub3(surface(s, v - 90), s.p);
  const r = sub3(surface(s, v + 90), s.p);
  const back = scale3(s.t, -domeOf(s));
  const out: Vec[] = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const f = (Math.PI * i) / steps;
    const side = add3(
      scale3(l, (1 + libm.cos(f)) / 2),
      scale3(r, (1 - libm.cos(f)) / 2),
    );
    out.push(project(cam, add3(add3(s.p, side), scale3(back, libm.sin(f)))));
  }
  return out;
}

/** A point at material place x on the surface, angle theta. */
const onBody = (bd: Body, x: number, theta: number, grow = 1): V3 =>
  surface(stationAt(bd, x), theta, grow);

/**
 * A short tapered stroke from a to c, as `pieces` takes it: a capsule's
 * outline at rest; drawn lean, two cubics, one either side, through its
 * ends and bulging to its flanks, a lens within a third of its end's
 * radius of the capsule (for parapodia and gill twigs, under a pixel).
 */
function stroke(
  a: Vec,
  c: Vec,
  r0: number,
  r1: number,
  steps = 6,
): Vec[] | P.Path {
  return fine === 0 ? capsule(a, c, r0, r1, steps) : tapered(a, c, r0, r1);
}

/** A tapered stroke as a pose draws it: two cubics, out along one flank and back along the other. */
function tapered(a: Vec, c: Vec, r0: number, r1: number): P.Path {
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
  const d: Vec = [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
  const n: Vec = [-d[1], d[0]];
  const k = 4 / 3;
  const at = (p: Vec, along: number, across: number): Vec => [
    p[0] + d[0] * along + n[0] * across,
    p[1] + d[1] * along + n[1] * across,
  ];
  const A = at(a, -r0, 0);
  const C = at(c, r1, 0);
  // Counterclockwise: out along the right flank, back along the left.
  return new P.PathBuilder()
    .moveTo(...A)
    .cubicTo(...at(a, 0, -k * r0), ...at(c, 0, -k * r1), ...C)
    .cubicTo(...at(c, 0, k * r1), ...at(a, 0, k * r0), ...A)
    .close()
    .build();
}

/** A short tapered stroke as an outline: a capsule from a to b. */
function capsule(a: Vec, c: Vec, r0: number, r1: number, steps = 6): Vec[] {
  const ang = libm.atan2(c[1] - a[1], c[0] - a[0]);
  const out: Vec[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = ang + Math.PI / 2 + (Math.PI * i) / steps;
    out.push([a[0] + r0 * libm.cos(t), a[1] + r0 * libm.sin(t)]);
  }
  for (let i = 0; i <= steps; i++) {
    const t = ang - Math.PI / 2 + (Math.PI * i) / steps;
    out.push([c[0] + r1 * libm.cos(t), c[1] + r1 * libm.sin(t)]);
  }
  return out;
}

/** A thread drawn as a smooth tapered ribbon. */
function threadPath(cam: Camera, t: Thread): P.Path {
  const q = t.pts.map((p) => project(cam, p));
  return ribboned(q, (i) => t.r[i]!);
}

/** A disc in space, by its center, its normal and radius, as it shows. */
function discPts(cam: Camera, c: V3, nrm: V3, r: number, n = 28): Vec[] {
  const a = norm3(cross3(nrm, Math.abs(nrm[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
  const b2 = cross3(nrm, a);
  return Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    return project(
      cam,
      add3(c, add3(scale3(a, r * libm.cos(t)), scale3(b2, r * libm.sin(t)))),
    );
  });
}

/** A small round mark on the surface, as it shows: an eye, a spot. */
function dotPts(bd: Body, x: number, theta: number, r: number): Vec[] {
  const s = stationAt(bd, x);
  const c = surface(s, theta, 1.01);
  return discPts(bd.cam, c, normalAt(s, theta), r, 12);
}

// ----- The outside -------------------------------------------------------------------

/** A color made see-through, for a gradient to fade into. */
const clear = (c: string): string => formatColor(withAlpha(parseColor(c), 0));

function grooves(
  bd: Body,
  places: readonly number[],
  key: string,
  color: string,
  width: number,
): Element | null {
  const { cam } = bd;
  const d: P.Path = places.flatMap((x) => {
    const s = stationAt(bd, x);
    const v = facingAngle(cam, s);
    return fine > 0
      ? ringArc(cam, s, v - 84, v + 84)
      : smoothed(arcPts(cam, s, v - 84, v + 84), false);
  });
  return d.length === 0
    ? null
    : path(d, {
        key,
        fill: null,
        stroke: color,
        width,
        cap: "round",
        opacity: 0.75,
      });
}

/** The parapodia, setae, gills and chaetae on the far side, and the near. */
interface Sides {
  readonly far: Element[];
  readonly near: Element[];
}

/** An earthworm's setae: four pairs to a ring, out as far as it grips. */
function setaeEl(b: AnnelidBuild, bd: Body): Element | null {
  const { cam } = bd;
  const n = bodyRings(b);
  const d: P.Path[] = [];
  for (let k = 1; k < n - 1; k++) {
    const x = k + 0.5;
    const s = stationAt(bd, x);
    const i = bd.middle[k]!;
    const grip = clamp(
      0.4 + 2.4 * (1 - bd.stretch[i]! / (1 - SHORTEN * b.state.shorten)),
    );
    // Setae are short: they show as a row of points along the belly,
    // out farther where the ring is short and gripping.
    const len = (0.07 + 0.16 * grip) * Math.min(s.rx, s.ry);
    for (const theta of [158, 148, 112, 102, -158, -148, -112, -102]) {
      if (facing(cam, s, theta) < -0.05) {
        continue;
      }
      const base = surface(s, theta, 0.98);
      const out = norm3(add3(normalAt(s, theta), scale3(s.t, -0.6)));
      d.push(
        lined([project(cam, base), project(cam, add3(base, scale3(out, len)))]),
      );
    }
  }
  return d.length === 0
    ? null
    : path(d.flat(), {
        key: "setae",
        fill: null,
        stroke: mix(b.colors.body, "#1a120c", 0.6),
        width: 0.0032,
        cap: "round",
      });
}

/** A lobe of a parapodium on the page: a tapered stroke, and the chaetae fanning from it. */
export interface Lobe {
  readonly root: Vec;
  readonly tip: Vec;
  readonly r0: number;
  readonly r1: number;
  readonly chaetae: readonly (readonly [Vec, Vec])[];
}

/** A ragworm's parapodium on the page: its ring, its side, and its two lobes. */
export interface Parapodium {
  readonly ring: number;
  readonly side: 1 | -1;
  readonly near: boolean;
  /** The notopodium above, the neuropodium below. */
  readonly lobes: readonly [Lobe, Lobe];
}

/** A ragworm's parapodia either side of every ring but the first and last, paddling in its wave. */
export function parapodiaOf(b: AnnelidBuild, bd: Body): Parapodium[] {
  const { cam } = bd;
  const n = bodyRings(b);
  const phase = b.swim === 0 ? 0 : cycle(b.swim).phase;
  const reach = b.q.parapodia * b.q.width * LENGTH;
  const out: Parapodium[] = [];
  for (let k = 1; k < n - 1; k++) {
    const x = k + 0.5;
    const s = stationAt(bd, x);
    const u = (x + PROSTOMIUM[b.form]) / (n + PROSTOMIUM[b.form]);
    const r = Math.min(s.rx, s.ry / b.q.depth);
    const size = clamp(s.rx / bd.radius / 0.8, 0.3, 1);
    // The stroke: swept back on the convex side of a bend, the power
    // stroke, and forward on the other, so a wave of them runs with the
    // body's.
    const wave = libm.cos(2 * Math.PI * (SWIM_WAVES * u + phase));
    for (const side of [1, -1] as const) {
      const theta = side * 90;
      const out0 = normalAt(s, theta);
      const sweep = (8 + 22 * b.state.wave) * side * wave - 12;
      const dirOut = norm3(rotate3(out0, s.u, sweep * side));
      const len = reach * size;
      // The notopodium above, the neuropodium below, each a lobe with
      // its fan of chaetae.
      const lobe = (lift: number, grow: number): Lobe => {
        const root = add3(surface(s, theta, 0.8), scale3(s.u, lift * s.ry));
        const dir = norm3(add3(dirOut, scale3(s.u, lift * 0.35)));
        const tip = add3(root, scale3(dir, len * grow));
        const from = add3(root, scale3(dir, len * grow * 0.8));
        return {
          root: project(cam, root),
          tip: project(cam, tip),
          r0: LOBE_ROOT * r,
          r1: LOBE_TIP * LOBE_ROOT * r,
          chaetae: FAN.map((fan) => [
            project(cam, from),
            project(
              cam,
              add3(from, scale3(rotate3(dir, s.u, fan), len * 0.55)),
            ),
          ]),
        };
      };
      out.push({
        ring: k,
        side,
        near: dot3(out0, toViewer(cam)) > 0,
        lobes: [lobe(0.34, 0.85), lobe(-0.3, 1)],
      });
    }
  }
  return out;
}

/** A lobe's root radius, over the body's at its ring. */
const LOBE_ROOT = 0.19;

/** A lobe's tip radius over its root's. */
const LOBE_TIP = 0.08 / 0.19;

/** A chaeta's width, as the drawing at rest strokes it. */
const CHAETA = 0.0028;

/** The turns of a fan's chaetae from its middle one, as `parapodiaOf` spreads them, in degrees. */
const FAN = [-16, 0, 16] as const;

/** How far apart the turns of the fans drawn once are, in degrees. */
const FAN_STEP = 1;

/**
 * Fans of chaetae as a pose draws them, each drawn once when first
 * asked, by turn: the chaetae of unit length from the origin, spread as
 * `FAN`, turned by a whole number of `FAN_STEP`s under 180 degrees.
 */
const FANS = new Map<number, P.Path>();

/**
 * A posed fan of chaetae, all from one root: a fan drawn once, placed
 * at the root, turned, and scaled along its own axes, which together
 * make any linear map. The map is the one that takes the unit fan to
 * this one's chaetae; a fan seen at a slant is that fan sheared, as its
 * chaetae lie in a plane, near enough (a fortieth of a pixel). Its turn
 * before the scale is the nearest of the fans drawn once, a half step
 * at most, which moves a chaeta's end by under a hundredth of its length.
 * Its width undoes the scale's, as the drawing strokes a chaeta.
 */
function placedFan(chaetae: Lobe["chaetae"]): {
  readonly d: P.Path;
  readonly at: Vec;
  readonly rotate: number;
  readonly scale: Vec;
  readonly width: number;
} {
  const at = chaetae[0]![0];
  // The 2x2 map M nearest the unit fan's ends to these, by least squares.
  let [a, b, c, d, e, f, g] = [0, 0, 0, 0, 0, 0, 0];
  chaetae.forEach(([, end], i) => {
    const [u, v] = [libm.cos(FAN[i]! * DEG), libm.sin(FAN[i]! * DEG)];
    const [x, y] = [end[0] - at[0], end[1] - at[1]];
    [a, b, c] = [a + u * u, b + u * v, c + v * v];
    [d, e, f, g] = [d + x * u, e + x * v, f + y * u, g + y * v];
  });
  const det = a * c - b * b;
  const m = [
    (d * c - e * b) / det,
    (e * a - d * b) / det,
    (f * c - g * b) / det,
    (g * a - f * b) / det,
  ] as const;
  // M = R(phi) diag(s1, s2) R(theta).
  const E = (m[0] + m[3]) / 2;
  const F = (m[0] - m[3]) / 2;
  const G = (m[2] + m[1]) / 2;
  const H = (m[2] - m[1]) / 2;
  const [Q, R] = [Math.hypot(E, H), Math.hypot(F, G)];
  const [a1, a2] = [libm.atan2(G, F), libm.atan2(H, E)];
  const theta = (a2 - a1) / 2 / DEG;
  const phi = (a2 + a1) / 2 / DEG;
  let [s1, s2] = [Q + R, Q - R];
  // A fan turned half round is the one drawn once negated.
  let k = Math.round(theta / FAN_STEP);
  const half = Math.round(180 / FAN_STEP);
  const turns = Math.floor(k / half);
  k -= turns * half;
  if (turns % 2 !== 0) {
    [s1, s2] = [-s1, -s2];
  }
  // Seen edge on, a fan is a line; kept a hair open, so its width holds.
  const least = 1e-3 * Math.max(Math.abs(s1), 1e-9);
  s2 = Math.sign(s2 || 1) * Math.max(Math.abs(s2), least);
  let shape = FANS.get(k);
  if (shape === undefined) {
    const t = k * FAN_STEP * DEG;
    shape = FAN.flatMap((turn) =>
      P.polyline(
        [
          [0, 0],
          [libm.cos(turn * DEG + t), libm.sin(turn * DEG + t)],
        ],
        false,
      ),
    );
    FANS.set(k, shape);
  }
  return {
    d: shape,
    at,
    rotate: phi,
    scale: [s1, s2],
    width: CHAETA / Math.sqrt(Math.abs(s1 * s2)),
  };
}

/** How far apart the aspects of the lobes drawn once are, as a ratio. */
const ASPECT_STEP = 1.1;

/**
 * Lobes as a pose draws them, each drawn once when first asked, by
 * aspect: a tapered stroke from a root of radius 1 at the origin along
 * +x, as long as a whole power of `ASPECT_STEP`, its tip as much
 * narrower as a parapodium's is.
 */
const LOBES = new Map<number, P.Path>();

/**
 * A posed lobe from root to tip, tapering from radius r0: the lobe drawn
 * once nearest its length over r0, placed at its root, turned along its
 * axis, scaled to r0 and stretched along the axis to its length. The
 * stretch, under a twentieth, moves each end by under a twentieth of r0.
 */
function placedLobe(
  root: Vec,
  tip: Vec,
  r0: number,
): { readonly d: P.Path; readonly rotate: number; readonly scale: Vec } {
  const len = Math.hypot(tip[0] - root[0], tip[1] - root[1]);
  const k = Math.round(
    libm.log(Math.max(len / r0, 1e-3)) / libm.log(ASPECT_STEP),
  );
  const aspect = libm.pow(ASPECT_STEP, k);
  let d = LOBES.get(k);
  if (d === undefined) {
    d = tapered([0, 0], [aspect, 0], 1, LOBE_TIP);
    LOBES.set(k, d);
  }
  return {
    d,
    rotate: (libm.atan2(tip[1] - root[1], tip[0] - root[0]) * 180) / Math.PI,
    scale: [len / aspect, r0],
  };
}

/**
 * A ragworm's parapodia either side, paddling in its wave: each lobe an
 * element of its own, under parapodia, and its fan of chaetae under
 * chaetae, keyed by its side, ring and lobe ("r12n" is the right
 * notopodium of ring 12, "l12v" the left neuropodium). Posed, each is
 * one drawn once and placed (`placedLobe`, `placedFan`), so a frame
 * makes only where each goes.
 */
function parapodiaEls(b: AnnelidBuild, bd: Body): Sides {
  const lobes: Record<"far" | "near", Element[]> = { far: [], near: [] };
  const fans: Record<"far" | "near", Element[]> = { far: [], near: [] };
  const fill = toned(b.colors.body, 0.06);
  const fills = { near: fill, far: toned(fill, -0.12) };
  for (const pp of parapodiaOf(b, bd)) {
    const side = pp.near ? "near" : "far";
    pp.lobes.forEach((l, j) => {
      const key = `${pp.side > 0 ? "r" : "l"}${pp.ring}${j === 0 ? "n" : "v"}`;
      // At rest, as the drawing always was: a lobe a few hundredths of
      // the worm across, four steps to each round end draw it smooth and
      // keep the hundreds of them light for what lays labels out against
      // them. Posed, a lobe and a fan drawn once, placed.
      if (fine === 0) {
        lobes[side].push(
          path(pieces([stroke(l.root, l.tip, l.r0, l.r1, 4)]), {
            key,
            fill: fills[side],
            stroke: null,
          }),
        );
        fans[side].push(
          path(
            l.chaetae.flatMap(([a, c]) => lined([a, c])),
            { key },
          ),
        );
        return;
      }
      const shape = placedLobe(l.root, l.tip, l.r0);
      lobes[side].push(
        path(shape.d, {
          key,
          fill: fills[side],
          stroke: null,
          at: l.root,
          rotate: shape.rotate,
          scale: shape.scale,
        }),
      );
      const { d, ...placed } = placedFan(l.chaetae);
      fans[side].push(path(d, { key, ...placed }));
    });
  }
  const make = (side: "far" | "near"): Element[] => [
    group({ key: side === "far" ? "parapodiaFar" : "parapodia" }, [
      group({ key: side }, lobes[side]),
    ]),
    group({ key: side === "far" ? "chaetaeFar" : "chaetae" }, [
      group(
        {
          key: side,
          fill: null,
          stroke:
            side === "far" ? toned(b.colors.chaetae, -0.15) : b.colors.chaetae,
          width: CHAETA,
          cap: "round",
          opacity: 0.85,
        },
        fans[side],
      ),
    ]),
  ];
  return { far: make("far"), near: make("near") };
}

/** A lugworm's gills and its bristles, on its trunk. */
function lugEls(b: AnnelidBuild, bd: Body): Sides {
  const { cam } = bd;
  const gills: Record<"far" | "near", (Vec[] | P.Path)[]> = {
    far: [],
    near: [],
  };
  const bristles: Record<"far" | "near", P.Path[]> = { far: [], near: [] };
  const first = 2;
  for (let c = 1; c <= b.chaetigers; c++) {
    const k = first + c - 1;
    const x = k + 0.3;
    const s = stationAt(bd, x);
    const r = Math.min(s.rx, s.ry);
    for (const side of [1, -1] as const) {
      // The notopodium's tuft of bristles high on the side, the gill
      // just behind and above it.
      const theta = side * 70;
      const near = facing(cam, s, theta) > -0.1 ? "near" : "far";
      const base = surface(s, theta, 0.98);
      const out = normalAt(s, theta);
      for (const fan of [-14, -4, 6, 16]) {
        const dir = rotate3(out, s.l, fan);
        bristles[near].push(
          lined([
            project(cam, base),
            project(cam, add3(base, scale3(dir, 0.32 * r))),
          ]),
        );
      }
      const g = b.gills;
      if (g === null || c < g[0] || c > g[1]) {
        continue;
      }
      // A bushy gill: a short stem branching, and branching again, into
      // a rounded tuft.
      const gs = stationAt(bd, x + 0.25);
      const gb = surface(gs, side * 48, 0.97);
      const up = normalAt(gs, side * 48);
      const h = b.q.gills * 2 * r;
      const stem = add3(gb, scale3(up, 0.3 * h));
      const twig = (a: V3, c2: V3, r0: number, r1: number): void => {
        gills[near].push(stroke(project(cam, a), project(cam, c2), r0, r1));
      };
      twig(gb, stem, 0.14 * h, 0.12 * h);
      for (const lean of [-50, -18, 18, 50]) {
        const d1 = norm3(rotate3(up, gs.l, lean));
        const mid = add3(stem, scale3(d1, 0.38 * h));
        twig(stem, mid, 0.1 * h, 0.08 * h);
        for (const turn2 of [-28, 28]) {
          const d2 = norm3(rotate3(d1, gs.l, turn2));
          const tip = add3(mid, scale3(d2, 0.3 * h));
          twig(mid, tip, 0.07 * h, 0.06 * h);
        }
      }
    }
  }
  const make = (side: "far" | "near"): Element[] => [
    group({ key: side === "far" ? "chaetaeFar" : "chaetae" }, [
      path(bristles[side].flat(), {
        key: side,
        fill: null,
        stroke:
          side === "far" ? toned(b.colors.chaetae, -0.15) : b.colors.chaetae,
        width: 0.0035,
        cap: "round",
      }),
    ]),
    group({ key: side === "far" ? "gillsFar" : "gills" }, [
      path(pieces(gills[side]), {
        key: side,
        fill: side === "far" ? toned(b.colors.gills, -0.14) : b.colors.gills,
        stroke: null,
      }),
    ]),
  ];
  return { far: make("far"), near: make("near") };
}

/** Material places of the grooves between rings, and between annuli. */
function groovePlaces(b: AnnelidBuild): {
  readonly rings: number[];
  readonly annuli: number[];
} {
  const n = bodyRings(b);
  const rings: number[] = [];
  const annuli: number[] = [];
  for (let k = 1; k < n; k++) {
    rings.push(k);
  }
  if (b.form === "leech") {
    // A leech's segments show only as annuli, five to a segment of its
    // middle; every groove is an annulus's.
    for (let k = 0; k < n; k++) {
      const a = LEECH_ANNULI[Math.min(k, LEECH_ANNULI.length - 1)] ?? 5;
      for (let j = k === 0 ? 1 : 0; j < a; j++) {
        annuli.push(k + j / a);
      }
    }
    return { rings: [], annuli };
  }
  if (b.annuli > 1) {
    const last = b.form === "lugworm" ? 2 + b.chaetigers : n;
    for (let k = 1; k < last; k++) {
      for (let j = 1; j < b.annuli; j++) {
        annuli.push(k + j / b.annuli);
      }
    }
  }
  return { rings, annuli };
}

/** The threads on a ragworm's head and tail: antennae, palps, cirri. */
interface HeadThreads {
  readonly antennae: Thread[];
  readonly palps: Thread[];
  readonly cirri: Thread[];
  readonly anal: Thread[];
}

function ragwormThreads(b: AnnelidBuild, bd: Body): HeadThreads {
  const w = b.q.width * LENGTH;
  const pro = PROSTOMIUM[b.form];
  const n = bodyRings(b);
  const make = (
    x: number,
    theta: number,
    dir: (s: Station, u: number) => V3,
    length: number,
    r0: number,
    r1: number,
  ): Thread => {
    const s = stationAt(bd, x);
    return thread(
      surface(s, theta, 0.85),
      (u) => dir(s, u),
      length,
      (u) => lerp(r0, r1, u),
      14,
    );
  };
  const antennae = [1, -1].map((side) =>
    make(
      -pro * 0.92,
      side * 30,
      (s, u) =>
        norm3(
          add3(
            add3(s.t, scale3(s.l, side * 0.28)),
            scale3(s.u, 0.25 - 0.3 * u),
          ),
        ),
      0.45 * w,
      0.05 * w,
      0.018 * w,
    ),
  );
  const palps = [1, -1].map((side) =>
    make(
      -pro * 0.62,
      side * 118,
      (s, u) =>
        norm3(
          add3(
            add3(s.t, scale3(s.l, side * (0.45 - 0.2 * u))),
            scale3(s.u, -0.35),
          ),
        ),
      0.62 * w,
      0.17 * w,
      0.1 * w,
    ),
  );
  // Four pairs from the peristomium, the dorsal ones longer: they
  // reach forward and out, then sweep back.
  const cirri: Thread[] = [];
  for (const side of [1, -1]) {
    for (const [theta, share, lift] of [
      [52, 1, 0.14],
      [70, 0.8, 0.06],
      [112, 0.55, -0.06],
      [128, 0.45, -0.14],
    ] as const) {
      cirri.push(
        make(
          0.45,
          side * theta,
          (s, u) =>
            norm3(
              add3(
                add3(
                  scale3(s.t, libm.cos(lerp(0.35, 1.25, u))),
                  scale3(s.l, side * libm.sin(lerp(0.35, 1.25, u))),
                ),
                scale3(s.u, lift),
              ),
            ),
          b.q.cirri * w * share,
          0.035 * w,
          0.012 * w,
        ),
      );
    }
  }
  const anal = [1, -1].map((side) =>
    make(
      n - 0.15,
      side * 150,
      (s, u) =>
        norm3(
          add3(
            add3(scale3(s.t, -1), scale3(s.l, side * (0.3 + 0.2 * u))),
            scale3(s.u, -0.15),
          ),
        ),
      0.7 * b.q.cirri * w,
      0.03 * w,
      0.01 * w,
    ),
  );
  return { antennae, palps, cirri, anal };
}

/** A ragworm's pharynx turned out of its mouth, its jaws at the end. */
function pharynxEls(b: AnnelidBuild, bd: Body, evert: number): Element[] {
  if (evert <= 0.01) {
    return [];
  }
  const { cam } = bd;
  const w = b.q.width * LENGTH;
  const s = stationAt(bd, -PROSTOMIUM[b.form] * 0.2);
  const root = surface(s, 180, 0.4);
  const out = norm3(add3(s.t, scale3(s.u, -0.25)));
  const len = (b.form === "ragworm" ? 1.1 : 0.7) * w * evert;
  const tip = add3(root, scale3(out, len));
  const r = (b.form === "ragworm" ? 0.3 : 0.32) * w;
  const body = path(
    smoothed(
      ccw(capsule(project(cam, root), project(cam, tip), r * 0.8, r)),
      true,
    ),
    {
      key: b.form === "ragworm" ? "pharynx" : "proboscis",
      fill: toned(b.colors.body, b.form === "ragworm" ? 0.1 : -0.04),
      stroke: null,
    },
  );
  if (b.form !== "ragworm") {
    // A lugworm's proboscis is a rough bulb, its papillae as specks.
    const specks: Vec[][] = [];
    for (let i = 0; i < 48; i++) {
      // The R2 sequence, which fills a square evenly, along and round.
      const t = 0.2 + 0.75 * ((0.5 + i * 0.7548777) % 1);
      const a = ((0.5 + i * 0.5698403) % 1) * 2 * Math.PI;
      const c = add3(
        lerp3v(root, tip, t),
        add3(
          scale3(s.l, libm.cos(a) * r * 0.75),
          scale3(s.u, libm.sin(a) * r * 0.75),
        ),
      );
      if (dot3(sub3(c, lerp3v(root, tip, t)), toViewer(cam)) < 0) {
        continue;
      }
      specks.push(discPts(cam, c, toViewer(cam), 0.06 * r, 8));
    }
    return [
      group({ key: "proboscis" }, [
        body,
        path(pieces(specks), {
          key: "papillae",
          fill: toned(b.colors.body, -0.18),
          stroke: null,
        }),
      ]),
    ];
  }
  // Two jaws, a pincer that opens as the pharynx turns out.
  const open = 28 * evert;
  const jaws: Vec[][] = [];
  for (const side of [1, -1]) {
    const dir = rotate3(out, s.u, side * open);
    // Each a curved hook from inside the pharynx's end, its point
    // turned in toward the other's.
    const from = add3(
      add3(tip, scale3(out, 0.6 * r)),
      scale3(s.l, side * 0.3 * r),
    );
    const pts: V3[] = [from];
    let at = from;
    for (let i = 1; i <= 6; i++) {
      const bend = rotate3(dir, s.u, -side * 95 * libm.pow(i / 6, 1.5));
      at = add3(at, scale3(bend, (1.3 * r) / 6));
      pts.push(at);
    }
    const flat = pts.map((p) => project(cam, p));
    jaws.push(ribbonPathPts(flat, (i) => lerp(0.2 * r, 0.03 * r, i / 6)));
  }
  return [
    body,
    path(pieces(jaws), { key: "jaws", fill: "#1d140e", stroke: null }),
  ];
}

const lerp3v = (a: V3, c: V3, t: number): V3 => [
  lerp(a[0], c[0], t),
  lerp(a[1], c[1], t),
  lerp(a[2], c[2], t),
];

/** A ribbon's outline as points. */
function ribbonPathPts(q: readonly Vec[], half: (i: number) => number): Vec[] {
  const n = q.length - 1;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const a = q[Math.max(0, i - 1)]!;
    const c = q[Math.min(n, i + 1)]!;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const way: Vec = [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
    const h = half(i);
    left.push([q[i]![0] - way[1] * h, q[i]![1] + way[0] * h]);
    right.push([q[i]![0] + way[1] * h, q[i]![1] - way[0] * h]);
  }
  return [...left, ...right.toReversed()];
}

/** A leech's two suckers: the hind one a disc on the ground, the front a cup round its mouth. */
function suckerEls(b: AnnelidBuild, bd: Body): Element[] {
  const { cam } = bd;
  const n = bodyRings(b);
  // The hind sucker: a disc under the last ring, the seven segments
  // fused into it, flat on the ground.
  const last = stationAt(bd, n - 0.55);
  const r = (b.q.sucker * b.q.width * LENGTH) / 2;
  const down = scale3(last.u, -1);
  const c = add3(last.p, scale3(down, last.ry * 0.8));
  const hind = discPts(cam, c, last.u, r);
  const rim = discPts(cam, add3(c, scale3(down, 0.1 * r)), last.u, r);
  // The front sucker: a cup round the mouth, under the head.
  const front = stationAt(bd, 0.4);
  const cupR = 0.95 * Math.max(front.rx, front.ry);
  const cupN = norm3(add3(front.u, scale3(front.t, -0.35)));
  const fc = add3(front.p, scale3(front.u, -0.7 * front.ry));
  return [
    group({ key: "posteriorSucker" }, [
      path(smoothed(ccw(rim), true), {
        key: "rim",
        fill: toned(b.colors.body, -0.12),
        stroke: null,
      }),
      path(smoothed(ccw(hind), true), {
        key: "disc",
        fill: toned(b.colors.belly, -0.05),
        stroke: null,
      }),
    ]),
    path(smoothed(ccw(discPts(cam, fc, cupN, cupR)), true), {
      key: "anteriorSucker",
      fill: toned(b.colors.belly, -0.08),
      stroke: null,
    }),
  ];
}

/** The outside of any worm but a fan worm in its tube. */
function drawBody(b: AnnelidBuild, bd: Body): Element[] {
  const { cam } = bd;
  const n = bodyRings(b);
  const pro = PROSTOMIUM[b.form];
  const c = b.colors;
  const far: Element[] = [];
  const near: Element[] = [];
  const under: Element[] = [];
  const above: Element[] = [];
  const outline = outlineOf(bd);
  const edge = smoothed(ccw(outline), true);
  // What the skin carries, clipped to its outline.
  const skin: Element[] = [];
  const fill = (key: string, polys: Shape[], color: string): void => {
    if (polys.length > 0) {
      skin.push(path(pieces(polys), { key, fill: color, stroke: null }));
    }
  };
  // The belly's color, shading into the back's over the flanks.
  skin.push(
    group({ key: "belly" }, [
      path(pieces(patch(bd, -pro, n, 112, 248)), {
        key: "flank",
        fill: c.belly,
        stroke: null,
        opacity: 0.45,
      }),
      path(pieces(patch(bd, -pro, n, 132, 228)), {
        key: "below",
        fill: c.belly,
        stroke: null,
      }),
    ]),
  );
  if (b.form === "earthworm") {
    // The head darker above, fading back.
    const h0 = project(cam, onBody(bd, -pro, 0));
    const h1 = project(cam, onBody(bd, n * 0.16, 0));
    skin.push(
      path(pieces(patch(bd, -pro, n * 0.16, -115, 115)), {
        key: "dorsum",
        fill: linear(h0, h1, [c.head, clear(c.head)]),
        stroke: null,
      }),
    );
    // The tail paler, fading in over its first few rings.
    const t0 = project(cam, onBody(bd, n * 0.8, 0));
    const t1 = project(cam, onBody(bd, n * 0.9, 0));
    skin.push(
      path(pieces(patch(bd, n * 0.8, n, -360, 360)), {
        key: "tail",
        fill: linear(t0, t1, [clear(c.tail), c.tail]),
        stroke: null,
      }),
    );
  }
  if (b.bands) {
    const polys: Shape[] = [];
    for (let k = 1; k < n - 1; k++) {
      polys.push(...patch(bd, k + 0.06, k + 0.7, -112, 112));
    }
    fill("bands", polys, c.mark);
  }
  if (b.form === "lugworm") {
    // Its colors by region, each shading into the next over a ring.
    const trunk = 2 + b.chaetigers;
    const h0 = project(cam, onBody(bd, 1.4, 0));
    const h1 = project(cam, onBody(bd, 2.4, 0));
    const t0 = project(cam, onBody(bd, trunk - 0.4, 0));
    const t1 = project(cam, onBody(bd, trunk + 1.2, 0));
    skin.push(
      path(pieces(patch(bd, -pro, 2.4, -360, 360)), {
        key: "head",
        fill: linear(h0, h1, [c.head, clear(c.head)]),
        stroke: null,
      }),
      path(pieces(patch(bd, trunk - 0.4, n, -360, 360)), {
        key: "tail",
        fill: linear(t0, t1, [clear(c.tail), c.tail]),
        stroke: null,
      }),
    );
  }
  if (b.stripes > 0) {
    const polys: Shape[] = [];
    const at = [10, 28, 48].slice(0, Math.ceil(b.stripes / 2));
    for (const a of at) {
      for (const side of [1, -1]) {
        polys.push(
          ...patch(bd, 0.6, n - 0.2, side * a - 2.6, side * a + 2.6, 1.005),
        );
      }
    }
    // A narrow stripe along each margin, low on the side.
    for (const side of [1, -1]) {
      polys.push(...patch(bd, 1, n - 0.3, side * 96 - 4, side * 96 + 4, 1.01));
    }
    fill("stripes", polys, c.mark);
  }
  if (b.spots) {
    const polys: Vec[][] = [];
    for (let i = 0; i < 4 * n; i++) {
      const x = 1 + (n - 2) * ((i * 0.6180339) % 1);
      // Speckled below and low on the sides, where it shows.
      const theta = (i % 2 === 0 ? 1 : -1) * (100 + 80 * ((i * 0.7548776) % 1));
      const s = stationAt(bd, x);
      if (facing(cam, s, theta) < 0.05) {
        continue;
      }
      polys.push(dotPts(bd, x, theta, 0.07 * Math.min(s.rx, s.ry)));
    }
    fill("spots", polys, "#17140c");
  }
  if (b.clitellum !== null) {
    const [a, z] = b.clitellum;
    fill("clitellum", patch(bd, a - 1, z, -125, 125, 1.03), c.clitellum);
  }
  if (b.tubercles !== null) {
    const [a, z] = b.tubercles;
    const polys = [
      ...patch(bd, a - 1 + 0.15, z - 0.15, 114, 128, 1.05),
      ...patch(bd, a - 1 + 0.15, z - 0.15, -128, -114, 1.05),
    ];
    fill("tubercles", polys, toned(c.clitellum, 0.12));
  }
  fill("peristomium", patch(bd, 0, 1, -360, 360, 1.0), toned(c.head, 0.06));
  // An earthworm's prostomium runs back in a tongue over the
  // peristomium: all the way across it (tanylobic) or partway (epilobic).
  const tongue =
    b.form === "earthworm"
      ? patch(bd, -0.05, b.prostomium === "tanylobic" ? 1 : 0.5, -15, 15, 1.035)
      : [];
  fill(
    "prostomium",
    [...patch(bd, -pro, 0, -360, 360, 1.03), ...tongue],
    toned(c.head, 0.03),
  );
  if (b.form !== "leech") {
    fill("pygidium", patch(bd, n - 1, n, -360, 360, 1.0), toned(c.tail, -0.03));
  }
  const { rings, annuli } = groovePlaces(b);
  const groove = mix(c.body, "#140c08", 0.45);
  const ringLines = grooves(
    bd,
    rings,
    "segments",
    groove,
    Math.min(0.012, (0.32 * bd.radius * (LENGTH / n)) / bd.radius / 2),
  );
  if (ringLines !== null) {
    skin.push(ringLines);
  }
  const annulusLines = grooves(
    bd,
    annuli,
    "annuli",
    mix(c.body, "#140c08", b.form === "leech" ? 0.32 : 0.22),
    0.0045,
  );
  if (annulusLines !== null) {
    skin.push(annulusLines);
  }
  if (b.form === "ragworm") {
    // The dorsal blood vessel, red through the skin along the back.
    const pts: Vec[] = [];
    for (let i = bd.ring[0]!; i <= bd.ring[n - 1]!; i++) {
      const s = bd.st[i]!;
      if (facing(cam, s, 0) > 0.05) {
        pts.push(pt(cam, s, 0, 1.0));
      }
    }
    if (pts.length > 2) {
      skin.push(
        path(smoothed(pts, false), {
          key: "dorsalVessel",
          fill: null,
          stroke: c.vessel,
          width: 0.09 * bd.radius,
          opacity: 0.9,
          cap: "round",
        }),
      );
    }
  }
  // The mouth: the dark gap under the prostomium, at the front of the
  // peristomium; the anus at the end, or above the hind sucker.
  const mouthS = stationAt(bd, 0.08);
  const mr = shownRange(cam, mouthS, -205, -125);
  if (mr !== null && b.form !== "fanworm") {
    skin.push(
      path(smoothed(arcPts(cam, mouthS, mr[0], mr[1]), false), {
        key: "mouth",
        fill: null,
        stroke: "#1a0f0a",
        width: 0.16 * bd.radius,
        cap: "round",
      }),
    );
  }
  if (b.form !== "leech" && b.form !== "fanworm") {
    // The anus, at the end of the pygidium, seen as a dark opening.
    const s = bd.st.at(-1)!;
    const r = Math.max(0.3 * Math.min(s.rx, s.ry), 0.12 * bd.radius);
    // Clipped to the body, so its edge-on opening ends at the outline.
    skin.push(
      path(smoothed(ccw(discPts(cam, s.p, toViewer(cam), r, 12)), true), {
        key: "anus",
        fill: "#1a0f0a",
        stroke: null,
      }),
    );
  }
  if (b.form === "leech") {
    // The anus, on the back just before the hind sucker.
    const s = stationAt(bd, n - 0.35);
    if (facing(cam, s, 0) > 0) {
      above.push(
        path(smoothed(ccw(dotPts(bd, n - 0.35, 0, 0.12 * s.ry)), true), {
          key: "anus",
          fill: "#1a0f0a",
          stroke: null,
        }),
      );
    }
  }
  // Eyes on the head's back: a leech's five pairs in an arc, a
  // ragworm's four on its prostomium.
  const eyes: Vec[][] = [];
  if (b.form === "leech") {
    for (let j = 0; j < b.eyes; j++) {
      for (const side of [1, -1]) {
        const x = 0.5 + j;
        const theta = side * (9 + 10 * j);
        const s = stationAt(bd, x);
        if (facing(cam, s, theta) > 0.1) {
          eyes.push(dotPts(bd, x, theta, 0.11 * Math.min(s.rx, s.ry * 1.6)));
        }
      }
    }
  }
  if (b.form === "ragworm") {
    for (const [x, a] of [
      [-pro * 0.45, 24],
      [-pro * 0.2, 30],
    ] as const) {
      for (const side of [1, -1]) {
        const s = stationAt(bd, x);
        if (facing(cam, s, side * a) > 0.1) {
          eyes.push(dotPts(bd, x, side * a, 0.1 * Math.min(s.rx, s.ry * 1.4)));
        }
      }
    }
  }
  if (eyes.length > 0) {
    above.push(
      path(pieces(eyes), { key: "eyes", fill: "#120c08", stroke: null }),
    );
  }
  // What grows from the body, far side behind it and near side over it.
  if (b.form === "earthworm") {
    const s = setaeEl(b, bd);
    if (s !== null) {
      above.push(s);
    }
  }
  if (b.form === "ragworm") {
    const sides = parapodiaEls(b, bd);
    far.push(...sides.far);
    near.push(...sides.near);
    const th = ragwormThreads(b, bd);
    const thin = (key: string, list: Thread[], color: string): void => {
      const byDepth = { far: [] as P.Path[], near: [] as P.Path[] };
      for (const t of list) {
        const d = depthOf(cam, t.pts.at(-1)!) - depthOf(cam, t.pts[0]!);
        const side =
          dot3(sub3(t.pts[1]!, bd.st[bd.ring[0]!]!.p), toViewer(cam)) > 0 ||
          d > 0
            ? "near"
            : "far";
        byDepth[side].push(threadPath(cam, t));
      }
      if (byDepth.far.length > 0) {
        far.push(
          path(byDepth.far.flat(), {
            key: `${key}Far`,
            fill: toned(color, -0.1),
            stroke: null,
          }),
        );
      }
      if (byDepth.near.length > 0) {
        near.push(
          path(byDepth.near.flat(), { key, fill: color, stroke: null }),
        );
      }
    };
    thin("palps", th.palps, toned(c.head, 0.08));
    thin("antennae", th.antennae, toned(c.head, 0.1));
    thin("cirri", th.cirri, toned(c.head, 0.12));
    thin("analCirri", th.anal, toned(c.tail, 0.08));
  }
  if (b.form === "lugworm") {
    const sides = lugEls(b, bd);
    far.push(...sides.far);
    near.push(...sides.near);
  }
  if (b.form === "leech") {
    under.push(...suckerEls(b, bd));
  }
  if (b.form === "ragworm" || b.form === "lugworm") {
    under.push(...pharynxEls(b, bd, b.state.evert));
  }
  return [
    ...under,
    ...far,
    group({ key: "skin" }, [
      path(edge, { key: "body", fill: c.body, stroke: null }),
      group({ key: "marks", clip: edge, container: false }, skin),
    ]),
    ...near,
    ...above,
  ];
}

// ----- A fan worm's crown and tube ----------------------------------------------------

/** A fan worm's radioles, in two fans round its mouth. */
export interface Crown {
  readonly radioles: { readonly t: Thread; readonly a: number }[];
  readonly base: V3;
  readonly axis: V3;
  readonly open: number;
}

/** How far a fan worm is drawn into its tube now, 0 to 1. */
const retreatOf = (b: AnnelidBuild): number =>
  Math.max(
    b.state.withdraw,
    b.retract === 0 ? 0 : retreatAt(cycle(b.retract).phase),
  );

/** The radioles from `base`, opening round `axis`, the fans either side of `back`. */
export function crownOf(
  b: AnnelidBuild,
  base: V3,
  axis: V3,
  back: V3,
  open: number,
): Crown {
  const len = b.q.crown * LENGTH;
  const side = norm3(cross3(axis, back));
  const m = b.radioles;
  // Round the collar, as wide as the worm in its tube.
  const rb = 0.7 * tubeOf(b).r;
  const radioles: { t: Thread; a: number }[] = [];
  for (const fan of [1, -1]) {
    for (let j = 0; j < m; j++) {
      // Each fan a half circle, the gaps at the back and the front.
      const a = fan * lerp(16, 164, m === 1 ? 0.5 : j / (m - 1));
      const rho = norm3(
        add3(scale3(back, libm.cos(a * DEG)), scale3(side, libm.sin(a * DEG))),
      );
      const root = add3(base, scale3(rho, rb));
      const tilt = (u: number): number =>
        lerp(4 + 3 * u, 30 + 34 * u, open) * DEG;
      radioles.push({
        a,
        t: thread(
          root,
          (u) =>
            norm3(
              add3(
                scale3(axis, libm.cos(tilt(u))),
                scale3(rho, libm.sin(tilt(u))),
              ),
            ),
          len,
          (u) => lerp(0.022, 0.009, u) * len,
          18,
        ),
      });
    }
  }
  return { radioles, base, axis, open };
}

/** A radiole's key under its part: its fan, right or left, and its place in it. */
const radioleKey = (i: number, m: number): string =>
  `${i < m ? "r" : "l"}${i % m}`;

/** A pinnule's width, as the drawing at rest strokes it. */
const PINNULE = 0.0035;

/** A radiole's three parts on the page: its pinnules, its shaft and its bands. */
function radioleParts(
  b: AnnelidBuild,
  cam: Camera,
  t: Thread,
  open: number,
): {
  readonly pinnules: P.Path;
  readonly shaft: P.Path;
  readonly bands: P.Path;
} {
  const len = b.q.crown * LENGTH;
  const q = t.pts.map((p) => project(cam, p));
  const steps = q.length - 1;
  // Bands of the darker color, every other eighth of its length.
  const bands: Vec[][] = [];
  for (let band = 1; band < 8; band += 2) {
    const i0 = Math.round((band / 8) * steps);
    const i1 = Math.round(((band + 0.7) / 8) * steps);
    bands.push(ribbonPathPts(q.slice(i0, i1 + 1), (i) => t.r[i0 + i]! * 1.08));
  }
  // Pinnules in two rows along it, folded in as the crown closes.
  const pinnules: P.Path[] = [];
  const spread = 0.12 + 0.88 * open;
  for (let i = 2; i < steps; i++) {
    const a = q[i - 1]!;
    const c = q[i + 1]!;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const way: Vec = [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
    const u = i / steps;
    const reach = 0.075 * len * (1 - 0.55 * u) * spread;
    for (const sd of [1, -1]) {
      const nrm: Vec = [-way[1] * sd, way[0] * sd];
      const tip: Vec = [
        q[i]![0] + (nrm[0] * 0.85 + way[0] * 0.5) * reach,
        q[i]![1] + (nrm[1] * 0.85 + way[1] * 0.5) * reach,
      ];
      pinnules.push(lined([q[i]!, tip]));
    }
  }
  return {
    pinnules: pinnules.flat(),
    shaft: threadPath(cam, t),
    bands: pieces(bands),
  };
}

/** A radiole as a crown drawn once keeps it: its parts, and the points of its shaft on the page. */
interface KeptRadiole {
  readonly pinnules: Element;
  readonly shaft: Element;
  readonly bands: Element;
  readonly marks: readonly Vec[];
}

/**
 * How many steps a crown's opening is kept at between shut and open:
 * a posed crown carries each radiole from the crown drawn once at the
 * opening nearest its own.
 */
const CROWN_STEPS = 8;

/** The crowns drawn once a drawing under way carries its radioles from, by step. */
let crownsFrom: ((step: number) => readonly KeptRadiole[]) | undefined;

/** Draws `f` with every posed crown's radioles carried from `crowns`. */
function carryingCrowns<T>(
  crowns: ((step: number) => readonly KeptRadiole[]) | undefined,
  f: () => T,
): T {
  const was = crownsFrom;
  crownsFrom = crowns;
  try {
    return f();
  } finally {
    crownsFrom = was;
  }
}

/**
 * The points a radiole is fitted by: its shaft's edges either side of
 * each point along it, on the page, so its breadth is fitted as well as
 * its length, as along a radiole seen end on its points nearly line up.
 */
function radioleMarks(cam: Camera, t: Thread): Vec[] {
  const q = t.pts.map((p) => project(cam, p));
  return q.flatMap((p, i): Vec[] => {
    const a = q[Math.max(0, i - 1)]!;
    const c = q[Math.min(q.length - 1, i + 1)]!;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const [nx, ny] = [(a[1] - c[1]) / l, (c[0] - a[0]) / l];
    const r = t.r[i]!;
    return [
      [p[0] + nx * r, p[1] + ny * r],
      [p[0] - nx * r, p[1] - ny * r],
    ];
  });
}

/** A crown drawn once, at an opening: each radiole's parts, as `crownEls` draws them, with its marks. */
function keptCrown(b: AnnelidBuild, cam: Camera, cr: Crown): KeptRadiole[] {
  return cr.radioles.map(({ t }) => {
    const parts = radioleParts(b, cam, t, cr.open);
    return {
      pinnules: path(parts.pinnules, {}),
      shaft: path(parts.shaft, {}),
      bands: path(parts.bands, {}),
      marks: radioleMarks(cam, t),
    };
  });
}

/**
 * The crown drawn, far radioles and near, with pinnules and bands, each
 * radiole's own under each: posed, as carried from the crown drawn once
 * at the nearest opening by the turn and scale nearest taking its shaft
 * there.
 */
function crownEls(b: AnnelidBuild, cam: Camera, cr: Crown): Sides {
  const m = b.radioles;
  const kept =
    fine > 0 && crownsFrom !== undefined
      ? crownsFrom(Math.round(cr.open * CROWN_STEPS))
      : undefined;
  const sorted = cr.radioles
    .map((r, i) => ({
      ...r,
      i,
      d: depthOf(cam, r.t.pts.at(-1)!) - depthOf(cam, cr.base),
    }))
    .toSorted((p, q) => p.d - q.d);
  const make = (list: typeof sorted, side: "far" | "near"): Element[] => {
    if (list.length === 0) {
      return [];
    }
    const dim = side === "far" ? -0.12 : 0;
    const paint = {
      pinnules: toned(b.colors.crown, 0.12 + dim),
      shaft: toned(b.colors.crown, dim),
      bands: toned(b.colors.crownBand, dim),
    };
    const pinnules: Element[] = [];
    const shafts: Element[] = [];
    const bands: Element[] = [];
    for (const { t, i } of list) {
      const key = radioleKey(i, m);
      const was = kept?.[i];
      if (was !== undefined) {
        const f = fitted(was.marks, radioleMarks(cam, t));
        const det = Math.abs(f.scale[0] * f.scale[1]);
        pinnules.push(
          restyled(was.pinnules, {
            ...f,
            key,
            ...(det > 1e-9 && Math.abs(det - 1) > 1e-6
              ? { width: PINNULE / Math.sqrt(det) }
              : {}),
          }),
        );
        shafts.push(restyled(was.shaft, { ...f, key, fill: paint.shaft }));
        bands.push(restyled(was.bands, { ...f, key, fill: paint.bands }));
        continue;
      }
      const parts = radioleParts(b, cam, t, cr.open);
      pinnules.push(path(parts.pinnules, { key }));
      shafts.push(path(parts.shaft, { key, fill: paint.shaft }));
      bands.push(path(parts.bands, { key, fill: paint.bands }));
    }
    const far = side === "far" ? "Far" : "";
    return [
      group({ key: `radioles${far}` }, [
        group(
          {
            key: `pinnules${far}`,
            fill: null,
            stroke: paint.pinnules,
            width: PINNULE,
            cap: "round",
          },
          pinnules,
        ),
        group({ key: side, stroke: null }, shafts),
        group({ key: `${side}Bands`, stroke: null }, bands),
      ]),
    ];
  };
  const half = sorted.findIndex((r) => r.d >= 0);
  const cut = half < 0 ? sorted.length : half;
  return {
    far: make(sorted.slice(0, cut), "far"),
    near: make(sorted.slice(cut), "near"),
  };
}

/** The tube's radius and height above the ground. */
export function tubeOf(b: AnnelidBuild): {
  readonly r: number;
  readonly h: number;
} {
  return { r: (1.45 * (b.q.width * LENGTH)) / 2, h: b.q.tube * LENGTH };
}

/** Where a fan worm's crown rises from, in its tube: at the rim, or down in it. */
export function fanwormCrown(b: AnnelidBuild, open = openOf(b)): Crown {
  const { h } = tubeOf(b);
  const w = retreatOf(b);
  const len = b.q.crown * LENGTH;
  const base: V3 = [0, 0, h + 0.03 - w * (len + 0.12)];
  return crownOf(b, base, [0, 0, 1], [1, 0, 0], open);
}

/**
 * A fan worm in its tube. `keep` gives parts already drawn that hold
 * still, by key: the tube's, as the crown moves; `crown`, its crown
 * drawn already.
 */
function drawFanworm(
  b: AnnelidBuild,
  keep: ReadonlyMap<string, Element> = new Map(),
  crown?: Sides,
): Element[] {
  const cam = cameraFor(b.form, b.view);
  const { r, h } = tubeOf(b);
  const cr = fanwormCrown(b);
  const sides = crown ?? crownEls(b, cam, cr);
  const ring = (z: number, from: number, to: number, n = 24, rr = r): Vec[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = lerp(from, to, i / n) * DEG;
      return project(cam, [rr * libm.cos(a), rr * libm.sin(a), z]);
    });
  const tube = b.colors.tube;
  const mouth = ring(h, 0, 360, 36).slice(0, -1);
  const inner = ring(h, 0, 360, 36, r * 0.72).slice(0, -1);
  const els: Element[] = [];
  // The opening: the tube's wall round a dark inside.
  els.push(
    keep.get("tubeTop") ??
      group({ key: "tubeTop" }, [
        path(smoothed(ccw(mouth), true), {
          key: "rim",
          fill: toned(tube, 0.06),
          stroke: null,
        }),
        path(smoothed(ccw(inner), true), {
          key: "opening",
          fill: mix(tube, "#0c0806", 0.72),
          stroke: null,
        }),
      ]),
  );
  // The worm's neck, from inside the tube up to its collar, where the
  // crown grows from: the radioles' roots stand round its top.
  const rn = 0.7 * r;
  if (cr.base[2] > h - 0.01) {
    const neck =
      b.view === "side"
        ? [
            ...ring(h - 0.01, 180, 360, 16, rn),
            ...ring(cr.base[2], 0, 180, 16, rn),
          ]
        : ring(cr.base[2], 0, 360, 28, rn).slice(0, -1);
    els.push(
      path(smoothed(ccw(neck), true), {
        key: "collar",
        fill: toned(b.colors.body, 0.04),
        stroke: null,
      }),
    );
  }
  const tips = Math.max(...cr.radioles.map((q) => q.t.pts.at(-1)![2]));
  if (b.view === "side" && tips < h) {
    // Wholly in the tube: nothing of the crown shows.
  } else if (b.view === "side" && cr.base[2] < h) {
    // Drawn down into the tube, the crown shows only above its rim: the
    // wall hides what is in front, and the inside what is behind.
    const top = h + b.q.crown * LENGTH + 1;
    // The rim's far half, from left to right.
    const far = ring(h, 180, 0, 24);
    const wide = 4 * r + b.q.crown * LENGTH;
    els.push(
      group(
        {
          key: "crown",
          clip: [
            [-wide, far[0]![1]],
            ...far,
            [wide, far.at(-1)![1]],
            [wide, top],
            [-wide, top],
          ],
          container: false,
        },
        [...sides.far, ...sides.near],
      ),
    );
  } else {
    els.push(...sides.far, ...sides.near);
  }
  const keptTube = keep.get("tube");
  if (keptTube !== undefined) {
    els.push(keptTube);
  } else if (b.view === "side") {
    // The tube's front: from the rim's near half down to the ground's.
    const front = [...ring(h, 180, 360, 24), ...ring(0, 360, 180, 24)];
    const x0 = -r;
    const x1 = r;
    const shade = linear(
      [x0, 0],
      [x1, 0],
      [toned(tube, 0.08), tube, toned(tube, -0.14)],
    );
    // A few growth lines, the edges where mud was added.
    const lines: P.Path[] = [];
    for (const f of [0.18, 0.37, 0.55, 0.71, 0.86]) {
      lines.push(smoothed(ring(h * f, 196, 344, 16), false));
    }
    els.push(
      group({ key: "tube" }, [
        path(smoothed(front, true), { key: "wall", fill: shade, stroke: null }),
        path(lines.flat(), {
          key: "growth",
          fill: null,
          stroke: toned(tube, -0.1),
          width: 0.008,
          cap: "round",
        }),
      ]),
    );
  }
  return els;
}

/** A fan worm out of its tube, lying, its crown ahead of it. */
function drawFanwormBare(b: AnnelidBuild, bd: Body): Element[] {
  const sides = crownEls(b, bd.cam, bareCrownOf(b, bd));
  const body = drawBody(b, bd);
  const n = bodyRings(b);
  const thorax = patch(bd, 0, b.thorax, -360, 360, 1.0);
  return [
    ...sides.far,
    ...body,
    path(pieces(thorax), {
      key: "thorax",
      fill: toned(b.colors.body, 0.05),
      stroke: null,
      opacity: 0.55,
    }),
    path(pieces(patch(bd, b.thorax, n, -40, 40, 1.0)), {
      key: "abdomen",
      fill: toned(b.colors.body, -0.04),
      stroke: null,
      opacity: 0.35,
    }),
    path(smoothed(ccw(arcPts(bd.cam, stationAt(bd, 0.6), -170, 170)), false), {
      key: "collar",
      fill: null,
      stroke: toned(b.colors.body, -0.12),
      width: 0.05 * bd.radius,
    }),
    ...sides.near,
  ];
}

// ----- Cut across one segment --------------------------------------------------------

/** Tissue colors in a section, as a stained slide is not: as the living tissue reads. */
const TISSUE = {
  cuticle: "#e9dcc6",
  circular: "#c9806e",
  longitudinal: "#e0a894",
  coelom: "#f3e3d0",
  coelomDark: "#2a1d18",
  gut: "#d9b38a",
  lumen: "#5b3a24",
  chloragogen: "#d9a83a",
  blood: "#b3202c",
  nerve: "#f2ead8",
  nephridia: "#8e5a7a",
  setae: "#3a2a1c",
  botryoidal: "#7a3d2c",
  muscle: "#c07a63",
} as const;

const ellipsePts = (c: Vec, rx: number, ry: number, n = 48): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [c[0] + rx * libm.cos(a), c[1] + ry * libm.sin(a)] as Vec;
  });

const blob = (pts: readonly Vec[]): P.Path => smoothed(ccw(pts), true);

/** A ring between two ellipses, as one shape. */
function annulus(
  c: Vec,
  rx0: number,
  ry0: number,
  rx1: number,
  ry1: number,
): P.Path {
  const outer = lined(ccw(ellipsePts(c, rx0, ry0, 72)), true);
  const inner = lined(ccw(ellipsePts(c, rx1, ry1, 72)).toReversed(), true);
  return [...outer, ...inner];
}

/** How a ring is now, for a cut: its stretch, and how far its setae grip. */
export function cutState(b: AnnelidBuild): {
  readonly scale: number;
  readonly grip: number;
} {
  const x = clamp(b.cut - 0.5, 0, bodyRings(b) - 0.5);
  const base = 1 - SHORTEN * b.state.shorten;
  const s = stretchOf(b, x);
  return {
    scale: 1 / Math.sqrt(s),
    grip: clamp(0.4 + 2.4 * (1 - s / base)),
  };
}

/** A tube coiled into loops, a nephridium as a section shows it. */
function coil(c: Vec, r: number, turns = 3): Vec[] {
  const pts: Vec[] = [];
  const n = 18 * turns;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * turns * 2 * Math.PI;
    pts.push([
      c[0] + r * (0.55 * libm.cos(t) + (i / n - 0.5) * 1.4),
      c[1] + r * 0.55 * libm.sin(t) + r * 0.2 * libm.sin(t * 0.5),
    ]);
  }
  return pts;
}

function drawAcross(b: AnnelidBuild): Element[] {
  const { scale, grip } = cutState(b);
  const R = scale;
  const ry = b.q.depth * R;
  const c: Vec = [0, 0];
  const els: Element[] = [];
  const fillEl = (key: string, d: P.Path, fill: string): Element =>
    path(d, { key, fill, stroke: null });
  const line = (
    key: string,
    d: P.Path,
    stroke: string,
    width: number,
  ): Element =>
    path(d, { key, fill: null, stroke, width, cap: "round", join: "round" });
  const vessel = (key: string, at: Vec, r: number): Element =>
    fillEl(key, blob(ellipsePts(at, r, r, 20)), TISSUE.blood);

  if (b.form === "ragworm") {
    // Parapodia first, each ramus with its acicula and its chaetae.
    const phase = b.swim === 0 ? 0 : cycle(b.swim).phase;
    const sweep = 30 * libm.cos(2 * Math.PI * (SWIM_WAVES * 0.5 + phase));
    const reach = b.q.parapodia * 2 * R * libm.cos(sweep * DEG);
    const lobes: Vec[][] = [];
    const cirri: Vec[][] = [];
    const aciculae: P.Path[] = [];
    const chaetae: P.Path[] = [];
    for (const side of [1, -1]) {
      for (const [y, down, grow] of [
        [0.3, 0.12, 0.85],
        [-0.25, -0.1, 1],
      ] as const) {
        const root: Vec = [side * 0.8 * R, y * ry];
        const tip: Vec = [side * (0.8 * R + reach * grow), (y + down) * ry];
        lobes.push(capsule(root, tip, 0.2 * ry, 0.11 * ry));
        aciculae.push(
          lined([
            [side * 0.55 * R, (y - 0.02) * ry],
            [tip[0] - side * 0.1 * reach, tip[1]],
          ]),
        );
        for (const fan of [-24, -12, 0, 12, 24]) {
          const a = (fan + (y > 0 ? 8 : -8)) * DEG;
          const len = 0.9 * reach;
          chaetae.push(
            lined([
              [tip[0] - side * 0.05 * reach, tip[1]],
              [tip[0] + side * len * libm.cos(a), tip[1] + len * libm.sin(a)],
            ]),
          );
        }
      }
      // The dorsal cirrus on the notopodium, the ventral under the neuropodium.
      cirri.push(
        capsule(
          [side * (0.85 * R + 0.3 * reach), 0.42 * ry],
          [side * (0.85 * R + 0.55 * reach), 0.72 * ry],
          0.06 * ry,
          0.025 * ry,
        ),
        capsule(
          [side * (0.85 * R + 0.25 * reach), -0.4 * ry],
          [side * (0.85 * R + 0.45 * reach), -0.62 * ry],
          0.05 * ry,
          0.02 * ry,
        ),
      );
    }
    els.push(
      path(chaetae.flat(), {
        key: "chaetae",
        fill: null,
        stroke: b.colors.chaetae,
        width: 0.012,
        cap: "round",
      }),
      group({ key: "parapodia" }, [
        fillEl("lobes", pieces(lobes), toned(b.colors.body, 0.06)),
        fillEl("cirri", pieces(cirri), toned(b.colors.body, 0.12)),
      ]),
      line("aciculae", aciculae.flat(), "#1a120c", 0.028),
    );
  }

  // The body wall, outside in.
  els.push(fillEl("cuticle", blob(ellipsePts(c, R, ry, 72)), TISSUE.cuticle));
  els.push(
    fillEl(
      "epidermis",
      annulus(c, R * 0.985, ry * 0.985, R * 0.94, ry - 0.045 * R),
      toned(b.colors.body, 0.05),
    ),
  );
  if (b.form === "leech") {
    // Pigment cells in the dermis, under the epidermis of the back.
    const dots: Vec[][] = [];
    for (let i = 0; i < 26; i++) {
      const a = (20 + (140 * i) / 25) * DEG;
      dots.push(
        ellipsePts(
          [R * 0.915 * libm.cos(a), (ry - 0.065 * R) * libm.sin(a)],
          0.018,
          0.012,
          8,
        ),
      );
    }
    els.push(fillEl("dermis", pieces(dots), "#1d1a12"));
  }
  const circ: [number, number] = [0.94, b.form === "ragworm" ? 0.915 : 0.905];
  els.push(
    fillEl(
      "circularMuscle",
      annulus(
        c,
        R * circ[0],
        ry - (1 - circ[0]) * R,
        R * circ[1],
        ry - (1 - circ[1]) * R,
      ),
      TISSUE.circular,
    ),
  );
  let inner = circ[1];
  if (b.form === "leech") {
    els.push(
      fillEl(
        "obliqueMuscle",
        annulus(c, R * 0.905, ry - 0.095 * R, R * 0.885, ry - 0.115 * R),
        toned(TISSUE.circular, 0.08),
      ),
    );
    inner = 0.885;
  }
  if (b.form === "ragworm") {
    // Four bundles of longitudinal muscle, two above and two below.
    const bundles: Vec[][] = [];
    for (const sx of [1, -1]) {
      for (const sy of [1, -1]) {
        const pts: Vec[] = [];
        const a0 = sy > 0 ? 18 : 202;
        const a1 = sy > 0 ? 84 : 262;
        const from = sx > 0 ? a0 : 180 - a1 + (sy > 0 ? 0 : 360);
        const to = sx > 0 ? a1 : 180 - a0 + (sy > 0 ? 0 : 360);
        for (let i = 0; i <= 12; i++) {
          const a = lerp(from, to, i / 12) * DEG;
          pts.push([0.905 * R * libm.cos(a), (ry - 0.095 * R) * libm.sin(a)]);
        }
        for (let i = 12; i >= 0; i--) {
          const a = lerp(from, to, i / 12) * DEG;
          const t = libm.sin((Math.PI * i) / 12);
          pts.push([
            (0.905 - 0.25 * t) * R * libm.cos(a),
            (ry - (0.095 + 0.25 * t) * R) * libm.sin(a),
          ]);
        }
        bundles.push(pts);
      }
    }
    els.push(
      fillEl(
        "coelom",
        blob(ellipsePts(c, R * 0.9, ry - 0.1 * R, 72)),
        TISSUE.coelom,
      ),
      fillEl("longitudinalMuscle", pieces(bundles), TISSUE.longitudinal),
    );
    // Oblique muscles from the floor's midline up over the lower bundles.
    els.push(
      line(
        "obliqueMuscle",
        [1, -1].flatMap((sx) =>
          smoothed(
            [
              [sx * 0.12 * R, -(ry - 0.12 * R)],
              [sx * 0.45 * R, -0.55 * ry],
              [sx * 0.78 * R, -0.2 * ry],
            ],
            false,
          ),
        ),
        toned(TISSUE.circular, -0.05),
        0.035,
      ),
    );
  } else {
    const lo = b.form === "leech" ? 0.72 : 0.79;
    els.push(
      fillEl(
        "longitudinalMuscle",
        annulus(c, R * inner, ry - (1 - inner) * R, R * lo, ry - (1 - lo) * R),
        TISSUE.longitudinal,
      ),
    );
    // Its fibers in bundles, seen end on, as fine radial lines.
    const fibers: P.Path[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (2 * Math.PI * i) / 64;
      fibers.push(
        lined([
          [
            R * (inner - 0.01) * libm.cos(a),
            (ry - (1 - inner + 0.01) * R) * libm.sin(a),
          ],
          [
            R * (lo + 0.01) * libm.cos(a),
            (ry - (1 - lo - 0.01) * R) * libm.sin(a),
          ],
        ]),
      );
    }
    els.push(
      line("fibers", fibers.flat(), toned(TISSUE.longitudinal, -0.1), 0.006),
    );
    inner = lo;
    els.push(
      fillEl(
        b.form === "leech" ? "botryoidal" : "coelom",
        blob(ellipsePts(c, R * inner, ry - (1 - inner) * R, 72)),
        b.form === "leech" ? TISSUE.botryoidal : TISSUE.coelom,
      ),
    );
    if (b.form !== "leech") {
      els.push(
        line(
          "peritoneum",
          blob(ellipsePts(c, R * inner, ry - (1 - inner) * R, 72)),
          toned(TISSUE.coelom, -0.2),
          0.008,
        ),
      );
    }
  }
  const iy = (f: number): number => ry - (1 - f) * R;

  if (b.form === "leech") {
    // Botryoidal tissue packs it: a texture of its clusters.
    const cells: Vec[][] = [];
    for (let i = 0; i < 90; i++) {
      const x = (((i * 0.618034) % 1) * 2 - 1) * 0.66 * R;
      const y = (((i * 0.754878) % 1) * 2 - 1) * iy(0.68);
      if (libm.pow(x / (0.68 * R), 2) + libm.pow(y / iy(0.68), 2) > 0.9) {
        continue;
      }
      cells.push(ellipsePts([x, y], 0.03, 0.03, 8));
    }
    els.push(fillEl("clusters", pieces(cells), toned(TISSUE.botryoidal, 0.12)));
    // Dorsoventral muscles span it, keeping the body flat.
    const dv: P.Path[] = [];
    for (const x of [-0.62, -0.5, -0.38, 0.38, 0.5, 0.62]) {
      const h = iy(0.72) * Math.sqrt(1 - libm.pow(x / 0.72, 2));
      dv.push(
        lined([
          [x * R, h],
          [x * R, -h],
        ]),
      );
    }
    els.push(line("dorsoventralMuscle", dv.flat(), TISSUE.muscle, 0.016));
    // The crop, wide, with its caeca to either side.
    const crop: Vec[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (2 * Math.PI * i) / 64;
      const lobe = 1 + 0.32 * libm.pow(Math.abs(libm.cos(a)), 3);
      crop.push([0.42 * R * lobe * libm.cos(a), 0.2 * ry * 1.6 * libm.sin(a)]);
    }
    els.push(
      group({ key: "crop" }, [
        fillEl("wall", blob(crop), TISSUE.gut),
        fillEl(
          "lumen",
          blob(crop.map(([x, y]): Vec => [x * 0.82, y * 0.7])),
          TISSUE.lumen,
        ),
      ]),
    );
    // Four coelomic channels: on the gut, round the nerve cord, and in
    // each side of the body wall below.
    const ch = toned(TISSUE.coelom, -0.05);
    els.push(
      group({ key: "channels" }, [
        fillEl("dorsal", blob(ellipsePts([0, 0.47 * ry], 0.07, 0.06)), ch),
        fillEl("ventral", blob(ellipsePts([0, -0.52 * ry], 0.12, 0.085)), ch),
        fillEl("left", blob(ellipsePts([0.7 * R, -0.34 * ry], 0.06, 0.05)), ch),
        fillEl(
          "right",
          blob(ellipsePts([-0.7 * R, -0.34 * ry], 0.06, 0.05)),
          ch,
        ),
      ]),
      vessel("dorsalVessel", [0, 0.47 * ry], 0.035),
      fillEl(
        "nerveCord",
        blob(ellipsePts([0, -0.53 * ry], 0.075, 0.05)),
        TISSUE.nerve,
      ),
      line(
        "nephridia",
        [1, -1].flatMap((sx) =>
          smoothed(coil([sx * 0.5 * R, -0.3 * ry], 0.08), false),
        ),
        TISSUE.nephridia,
        0.018,
      ),
    );
    return els;
  }

  // The gut in its coelom, the vessels above and below it, the cord
  // on the floor.
  const g: Vec = [0, 0.04 * ry];
  const gr = 0.34 * R;
  const gy = 0.34 * Math.min(R, ry * 1.25);
  if (b.form === "earthworm") {
    els.push(
      fillEl(
        "chloragogen",
        blob(ellipsePts(g, gr * 1.1, gy * 1.1)),
        TISSUE.chloragogen,
      ),
    );
  }
  els.push(
    group({ key: "intestine" }, [
      fillEl("wall", blob(ellipsePts(g, gr, gy)), TISSUE.gut),
      fillEl("lumen", blob(ellipsePts(g, gr * 0.78, gy * 0.78)), TISSUE.lumen),
    ]),
  );
  if (b.form === "earthworm") {
    // The typhlosole: the intestine's roof folded down into it.
    const fold: Vec[] = [
      [g[0] - 0.16 * gr, g[1] + 0.82 * gy],
      [g[0] - 0.2 * gr, g[1] + 0.2 * gy],
      [g[0] - 0.12 * gr, g[1] - 0.12 * gy],
      [g[0], g[1] - 0.2 * gy],
      [g[0] + 0.12 * gr, g[1] - 0.12 * gy],
      [g[0] + 0.2 * gr, g[1] + 0.2 * gy],
      [g[0] + 0.16 * gr, g[1] + 0.82 * gy],
    ];
    els.push(
      group({ key: "typhlosole" }, [
        fillEl("fold", smoothed(fold, true), TISSUE.gut),
        fillEl(
          "core",
          smoothed(
            fold.map(([x, y]): Vec => [
              x * 0.55,
              lerp(g[1] + 0.7 * gy, y, 0.75),
            ]),
            true,
          ),
          TISSUE.chloragogen,
        ),
      ]),
    );
  }
  els.push(
    vessel("dorsalVessel", [0, g[1] + gy + 0.1 * R], 0.055 * R),
    vessel("ventralVessel", [0, g[1] - gy - 0.08 * R], 0.045 * R),
  );
  const cordY = -(iy(inner) - 0.09 * R);
  els.push(
    fillEl(
      "nerveCord",
      blob(ellipsePts([0, cordY], 0.11 * R, 0.065 * R)),
      TISSUE.nerve,
    ),
  );
  if (b.form === "earthworm") {
    els.push(vessel("subneuralVessel", [0, cordY - 0.085 * R], 0.024 * R));
  }
  els.push(
    line(
      "nephridia",
      [1, -1].flatMap((sx) =>
        smoothed(coil([sx * 0.52 * R, -0.36 * ry], 0.09 * R), false),
      ),
      TISSUE.nephridia,
      0.022,
    ),
  );
  if (b.form === "earthworm") {
    // Four pairs of setae, two below and two at the sides, closely
    // paired, out as far as the ring grips.
    const out = 0.04 + 0.1 * grip;
    const d: P.Path[] = [];
    const sacs: Vec[][] = [];
    for (const a of [158, 147, 112, 101]) {
      for (const side of [1, -1]) {
        const t = (90 - side * a) * DEG;
        const dir: Vec = [libm.cos(t), libm.sin(t)];
        const from: Vec = [0.8 * R * dir[0], iy(0.8) * dir[1]];
        const to: Vec = [(1 + out) * R * dir[0], (ry + out * R) * dir[1]];
        d.push(
          smoothed(
            [
              from,
              [lerp(from[0], to[0], 0.5) + 0.01, lerp(from[1], to[1], 0.5)],
              to,
            ],
            false,
          ),
        );
        sacs.push(ellipsePts(from, 0.025, 0.025, 10));
      }
    }
    els.push(
      group({ key: "setae" }, [
        fillEl("sacs", pieces(sacs), toned(TISSUE.longitudinal, -0.15)),
        line("shafts", d.flat(), TISSUE.setae, 0.014),
      ]),
    );
  }
  return els;
}

// ----- Cut along the midline ---------------------------------------------------------

/** The gut along an earthworm, a leech or a ragworm: each region's rings and girth. */
interface GutRegion {
  readonly key: string;
  readonly from: number;
  readonly to: number;
  /** Its radius, over the body's depth there. */
  readonly r: number;
  /** Its wall's thickness, over its radius. */
  readonly wall: number;
}

function gutOf(b: AnnelidBuild): GutRegion[] {
  const n = bodyRings(b);
  switch (b.form) {
    case "earthworm":
      // Fox: buccal cavity 1-3, pharynx 3-5, esophagus 6-12, crop from
      // about 12; the gizzard behind it, then the intestine.
      return [
        { key: "buccalCavity", from: -0.2, to: 2, r: 0.22, wall: 0.3 },
        { key: "pharynx", from: 2, to: 5, r: 0.42, wall: 0.55 },
        { key: "esophagus", from: 5, to: 11, r: 0.2, wall: 0.4 },
        { key: "crop", from: 11, to: 15, r: 0.46, wall: 0.18 },
        { key: "gizzard", from: 15, to: 17, r: 0.44, wall: 0.6 },
        { key: "intestine", from: 17, to: n - 0.15, r: 0.42, wall: 0.25 },
      ];
    case "ragworm":
      // Fox: the foregut, from the mouth to about segment 10.
      return [
        { key: "pharynx", from: -0.3, to: 4, r: 0.5, wall: 0.55 },
        { key: "esophagus", from: 4, to: 9.5, r: 0.24, wall: 0.4 },
        { key: "intestine", from: 9.5, to: n - 0.15, r: 0.36, wall: 0.25 },
      ];
    default:
      return [];
  }
}

/**
 * The outline of a cut along: the body's, ending where the cut stops
 * in a wavy line, the edge of a piece drawn from a longer whole.
 */
function alongOutline(bd: Body, cam: Camera, upTo: number | undefined): Vec[] {
  if (upTo === undefined) {
    return outlineOf({ ...bd, cam });
  }
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= upTo; i++) {
    const s = bd.st[i]!;
    const v = facingAngle(cam, s);
    left.push(pt(cam, s, v - 90));
    right.push(pt(cam, s, v + 90));
  }
  const a = left[upTo]!;
  const c = right[upTo]!;
  const reach = 0.12 * Math.hypot(c[0] - a[0], c[1] - a[1]);
  const wave: Vec[] = [];
  for (let k = 1; k < 12; k++) {
    const t = k / 12;
    const off = reach * libm.sin(2 * Math.PI * 1.5 * t);
    wave.push([lerp(a[0], c[0], t) + off, lerp(a[1], c[1], t)]);
  }
  return [...left, ...wave, ...right.toReversed()];
}

function drawAlong(b: AnnelidBuild): Element[] {
  const bd = solveBody(b, true);
  const cam: Camera = { cos: 1, sin: 0 };
  const all = bodyRings(b);
  // The front of the body, to the ring the cut ends at, drawn as long
  // as the whole worm: a cut along shows the organs of the front, and
  // the whole of a long thin worm would show none.
  const n = Math.min(all, b.cut);
  const pro = PROSTOMIUM[b.form];
  const els: Element[] = [];
  // A point at material place x, f of the way from the midline to the
  // back (1) or the belly (-1).
  const at = (x: number, f: number): Vec => {
    const s = stationAt(bd, x);
    return project(cam, add3(s.p, scale3(s.u, f * s.ry)));
  };
  const xs = (x0: number, x1: number): number[] => {
    const k = Math.max(2, Math.ceil((x1 - x0) * 4));
    return Array.from({ length: k + 1 }, (_, i) => lerp(x0, x1, i / k));
  };
  const strip = (
    x0: number,
    x1: number,
    lo: (x: number) => number,
    hi: (x: number) => number,
  ): Vec[] => {
    const run = xs(x0, x1);
    return [
      ...run.map((x) => at(x, hi(x))),
      ...run.toReversed().map((x) => at(x, lo(x))),
    ];
  };
  const fillEl = (key: string, polys: Vec[][], fill: string): Element =>
    path(pieces(polys), { key, fill, stroke: null });
  const lineEl = (
    key: string,
    d: P.Path,
    stroke: string,
    width: number,
  ): Element =>
    path(d, { key, fill: null, stroke, width, cap: "round", join: "round" });
  const outline = smoothed(
    ccw(alongOutline(bd, cam, n < all ? bd.ring[n] : undefined)),
    true,
  );
  const wallF = 0.78;
  const inside = (x: number): number =>
    wallF * libm.pow(clamp(Math.min(x + 0.15, all - x) / 0.5, 0, 1), 0.4);
  const depth = (x: number): number => stationAt(bd, x).ry;
  const r = bd.radius;

  // The wall, the whole body, then what is inside it.
  els.push(
    group({ key: "bodyWall" }, [
      path(outline, {
        key: "outer",
        fill: toned(b.colors.body, 0.02),
        stroke: null,
      }),
    ]),
  );
  els.push(
    fillEl(
      "longitudinalMuscle",
      [
        strip(
          0.15,
          Math.min(n, all - 0.25),
          (x) => -inside(x) - 0.12,
          (x) => inside(x) + 0.12,
        ),
      ],
      TISSUE.longitudinal,
    ),
  );
  els.push(
    fillEl(
      "coelom",
      [
        strip(
          0.2,
          Math.min(n, all - 0.3),
          (x) => -inside(x),
          (x) => inside(x),
        ),
      ],
      TISSUE.coelom,
    ),
  );
  els.push(
    fillEl(
      "prostomium",
      [
        strip(
          -pro,
          0.25,
          () => -0.9,
          () => 0.9,
        ),
      ],
      toned(b.colors.head, 0.04),
    ),
  );
  // The clitellum, where the cut reaches it.
  if (b.clitellum !== null && b.clitellum[0] - 1 < n) {
    const [a, z] = [b.clitellum[0], Math.min(b.clitellum[1], n)];
    els.push(
      fillEl(
        "clitellum",
        [
          strip(
            a - 1,
            z,
            (x) =>
              ((b.form === "earthworm" ? 0.55 : 0.85) * inside(x)) / wallF +
              0.08,
            () => 1.06,
          ),
        ],
        b.colors.clitellum,
      ),
    );
  }
  const regions = gutOf(b);
  const gutR = (x: number): number => {
    const g = regions.find((q) => x >= q.from && x <= q.to);
    if (g === undefined) {
      return 0.2;
    }
    // Rounded where one region gives way to the next.
    const ease = libm.pow(
      clamp(Math.min(x - g.from, g.to - x) / 0.6, 0.25, 1),
      0.5,
    );
    return g.r * ease;
  };
  const gutY = (x: number): number =>
    b.form === "earthworm" && x < 2.5 ? -0.25 : 0;
  // Septa between the rings, across the coelom from wall to gut.
  {
    const d: P.Path[] = [];
    for (let k = 1; k < Math.min(n, all - 1); k++) {
      const top = inside(k);
      const g = gutR(k);
      d.push(lined([at(k, top), at(k, gutY(k) + g)]));
      d.push(lined([at(k, gutY(k) - g), at(k, -top)]));
    }
    els.push(lineEl("septa", d.flat(), toned(TISSUE.coelom, -0.28), 0.0065));
  }
  if (b.form === "earthworm") {
    els.push(
      fillEl(
        "chloragogen",
        [
          strip(
            17.2,
            Math.min(n, all - 0.6),
            (x) => gutY(x) - gutR(x) - 0.08,
            (x) => gutY(x) + gutR(x) + 0.08,
          ),
        ],
        TISSUE.chloragogen,
      ),
    );
  }
  const gutEls: Element[] = [];
  for (const g0 of regions) {
    if (g0.from >= n) {
      continue;
    }
    const g = { ...g0, to: Math.min(g0.to, n) };
    const lumen = (x: number): number => gutR(x) * (1 - g.wall);
    gutEls.push(
      group({ key: g.key }, [
        fillEl(
          "wall",
          [
            strip(
              g.from,
              g.to,
              (x) => gutY(x) - gutR(x),
              (x) => gutY(x) + gutR(x),
            ),
          ],
          g.wall > 0.5 ? TISSUE.muscle : TISSUE.gut,
        ),
        fillEl(
          "lumen",
          [
            strip(
              g.from,
              g.to,
              (x) => gutY(x) - lumen(x),
              (x) => gutY(x) + lumen(x),
            ),
          ],
          TISSUE.lumen,
        ),
      ]),
    );
  }
  // The mouth and the anus: the gut open to the outside.
  gutEls.push(
    fillEl(
      "mouth",
      [
        strip(
          -pro * 0.35,
          0.6,
          () => -1.05,
          (x) => gutY(x) - 0.02,
        ),
      ],
      TISSUE.lumen,
    ),
  );
  if (n === all) {
    gutEls.push(
      fillEl(
        "anus",
        [
          strip(
            n - 0.45,
            n + 0.05,
            () => -0.12,
            () => 0.12,
          ),
        ],
        TISSUE.lumen,
      ),
    );
  }
  els.push(...gutEls);
  if (b.form === "earthworm") {
    els.push(
      fillEl(
        "typhlosole",
        [
          strip(
            18,
            Math.min(n, all - 1),
            (x) => gutY(x) + 0.05,
            (x) => gutY(x) + gutR(x) * 0.72,
          ),
        ],
        TISSUE.gut,
      ),
    );
    // Calciferous glands beside the esophagus.
    els.push(
      fillEl(
        "calciferousGlands",
        [9.5, 10.5].map((x) => {
          const cc = at(x, -0.32);
          return ellipsePts(
            cc,
            0.45 * (LENGTH / (all + pro)),
            0.16 * depth(x),
            16,
          );
        }),
        "#e7d7b2",
      ),
    );
  }
  if (b.form === "ragworm") {
    // The jaws, folded inside the pharynx until it turns out.
    const jaws: Vec[][] = [];
    for (const f of [0.18, -0.18]) {
      const p0 = at(0.6, f);
      const p1 = at(1.8, f * 0.3);
      jaws.push(capsule(p0, p1, 0.09 * depth(1), 0.02 * depth(1)));
    }
    els.push(fillEl("jaws", jaws, "#1d140e"));
  }
  // Vessels: the dorsal above the gut, the ventral under it.
  const above = (x: number): number => gutY(x) + gutR(x) + 0.13;
  const below = (x: number): number => gutY(x) - gutR(x) - 0.12;
  const run = (f: (x: number) => number, x0: number, x1: number): Vec[] =>
    xs(x0, x1).map((x) => at(x, f(x)));
  els.push(
    lineEl(
      "dorsalVessel",
      smoothed(run(above, 0.6, Math.min(n, all - 0.8)), false),
      TISSUE.blood,
      0.075 * r,
    ),
    lineEl(
      "ventralVessel",
      smoothed(run(below, 0.8, Math.min(n, all - 0.8)), false),
      TISSUE.blood,
      0.06 * r,
    ),
  );

  if (b.form === "earthworm") {
    // Five pairs of hearts in segments 7 to 11, round the esophagus.
    const d: P.Path[] = [];
    for (let k = 6; k <= 10; k++) {
      const x = k + 0.5;
      d.push(
        smoothed(
          [at(x, above(x)), at(x + 0.28, gutY(x)), at(x, below(x))],
          false,
        ),
      );
    }
    els.push(lineEl("hearts", d.flat(), TISSUE.blood, 0.09 * r));
  }
  // The nerve cord on the floor, a ganglion in each segment, and the
  // brain above the pharynx, joined to the cord round it.
  const cordF = (x: number): number => -inside(x) * 0.86;
  const gang: Vec[][] = [];
  const g0 = 1;
  const g1 = Math.min(n, all - 1);
  for (let k = g0; k < g1; k++) {
    const x = k + 0.5;
    gang.push(
      ellipsePts(
        at(x, cordF(x)),
        0.28 * (LENGTH / (all + pro)) * stretchOf(b, x),
        0.09 * depth(x),
        12,
      ),
    );
  }
  // An earthworm's brain over its pharynx in segment 3 (Fox); a
  // ragworm's in its prostomium.
  const brainX = b.form === "earthworm" ? 2.5 : -pro * 0.4;
  const brainF = b.form === "earthworm" ? 0.42 : 0.5;
  els.push(
    group({ key: "nerveCord" }, [
      lineEl(
        "cord",
        smoothed(run(cordF, 1, Math.min(n, all - 0.6)), false),
        TISSUE.nerve,
        0.05 * r,
      ),
      fillEl("ganglia", gang, TISSUE.nerve),
      lineEl(
        "connectives",
        smoothed(
          [
            at(brainX, brainF),
            at(brainX + 0.6, gutY(brainX) + 0.05),
            at(brainX + 1, cordF(brainX + 1)),
          ],
          false,
        ),
        TISSUE.nerve,
        0.035 * r,
      ),
    ]),
    fillEl(
      "brain",
      [
        ellipsePts(
          at(brainX, brainF),
          0.7 * (LENGTH / (all + pro)),
          0.17 * depth(brainX),
          16,
        ),
      ],
      TISSUE.nerve,
    ),
  );
  // A nephridium in each segment, a coiled tube low in the coelom.
  const neph: P.Path[] = [];
  // In every segment but the first three and the last of an
  // earthworm; the first and the last of a ragworm.
  const n0 = b.form === "earthworm" ? 3 : 1;
  const n1 = Math.min(n, all - 1);
  for (let k = n0; k < n1; k++) {
    const x = k + 0.5;
    neph.push(
      smoothed(coil(at(x, -0.52), 0.13 * (LENGTH / (all + pro)), 2), false),
    );
  }
  els.push(lineEl("nephridia", neph.flat(), TISSUE.nephridia, 0.022 * r));
  // Drawn as long as the whole worm, from its tip.
  const k = (all + pro) / (n + pro);
  return [
    group(
      {
        key: "cut",
        scale: k,
        pivot: [bd.length / 2, 0],
        at: [(LENGTH - bd.length) / 2, 0],
      },
      [group({ key: "inside", clip: outline, container: false }, els)],
    ),
  ];
}

// ----- The drawing ----------------------------------------------------------------------

function drawn(b: AnnelidBuild): Element[] {
  if (b.section === "across") {
    return drawAcross(b);
  }
  if (b.section === "along") {
    return drawAlong(b);
  }
  if (b.form === "fanworm" && b.tube) {
    return drawFanworm(b);
  }
  const bd = solveBody(b);
  return b.form === "fanworm" ? drawFanwormBare(b, bd) : drawBody(b, bd);
}

/** The keys that make the outline's silhouette: what has a skin, not a line. */
function ringed(els: readonly Element[], color: string): Element {
  // A cut along is ringed round its body wall, the outline it is
  // clipped to.
  const whole = (e: Element): Element =>
    e.kind !== "group"
      ? e
      : e.key === "inside"
        ? group(
            { key: "inside" },
            e.children.filter((c) => c.key === "bodyWall"),
          )
        : { ...e, children: e.children.map(whole) };
  const solid = els
    .filter((e) => e.kind !== "path" || e.fill !== null || e.key === "chaetae")
    .map(whole);
  return silhouette(solid, color);
}

/**
 * An outline's line inside the figure: every part with a skin of its
 * own drawn round in the outline's color, thin, where it lies over
 * another. What the skin carries, its colors and grooves, is not a part
 * and keeps no line.
 */
function inked(els: readonly Element[], color: string): Element[] {
  return els.map((e): Element => {
    if (e.kind === "group") {
      return e.key === "marks"
        ? e
        : { ...e, children: inked(e.children, color) };
    }
    if (
      e.kind === "path" &&
      e.fill !== null &&
      e.fill !== undefined &&
      e.opacity === undefined
    ) {
      return { ...e, stroke: color, width: 0, pen: INTERIOR };
    }
    return e;
  });
}

export function drawAnnelid(b: AnnelidBuild, rootKey = "annelid"): Element[] {
  const els = drawn(b);
  return rooted(
    b,
    b.outline === undefined ? els : inked(els, b.outline),
    rootKey,
  );
}

/** Parts drawn and inked, under the root that faces and turns them, with the silhouette an outline rings. */
function rooted(
  b: AnnelidBuild,
  els: readonly Element[],
  rootKey = "annelid",
): Element[] {
  const flip = b.facing === "left" ? -1 : 1;
  const squash = b.turn?.squash ?? 1;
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
      b.outline === undefined ? els : [ringed(els, b.outline), ...els],
    ),
  ];
}

function turnedX(t: NonNullable<AnnelidBuild["turn"]>, x: number): number {
  return t.about + t.squash * (x + t.shift - t.about);
}

function placed(b: AnnelidBuild, p: Vec): Vec {
  const x = b.facing === "left" ? -p[0] : p[0];
  return [b.turn === undefined ? x : turnedX(b.turn, x), p[1]];
}

/** The ring a cut along ends at, and how much larger it draws the front. */
function alongScale(b: AnnelidBuild): number {
  const all = bodyRings(b);
  const pro = PROSTOMIUM[b.form];
  return (all + pro) / (Math.min(all, b.cut) + pro);
}

export function annelidAnchors(b: AnnelidBuild): Record<string, Vec> {
  const out: Record<string, Vec> = {};
  const put = (key: string, p: Vec): void => {
    out[key] = placed(b, p);
  };
  if (b.section === "across") {
    const { scale } = cutState(b);
    const ry = b.q.depth * scale;
    put("wall", [0, ry]);
    put("gut", [0, 0.04 * ry]);
    put("nerveCord", [0, -0.8 * ry]);
    if (b.form === "ragworm") {
      put("parapodium", [scale * (0.8 + b.q.parapodia * 2), -0.15 * ry]);
    }
    return out;
  }
  if (b.form === "fanworm" && b.tube && b.section === "none") {
    const cam = cameraFor(b.form, b.view);
    const { r, h } = tubeOf(b);
    const cr = fanwormCrown(b);
    put("tube", project(cam, [r, 0, h * 0.5]));
    const near = cr.radioles.toSorted(
      (p, q) => depthOf(cam, q.t.pts.at(-1)!) - depthOf(cam, p.t.pts.at(-1)!),
    );
    const top = near[Math.floor(near.length / 2)]!;
    put("crown", project(cam, top.t.pts.at(-1)!));
    put("head", project(cam, cr.base));
    return out;
  }
  const along = b.section === "along";
  const bd = solveBody(b, along);
  const k = along ? alongScale(b) : 1;
  const lens = (p: Vec): Vec =>
    along ? [LENGTH / 2 + (p[0] - bd.length / 2) * k, p[1] * k] : p;
  const n = bodyRings(b);
  const at = (key: string, x: number, theta?: number): void => {
    const s = stationAt(bd, x);
    const a = theta ?? facingAngle(bd.cam, s);
    put(key, lens(project(bd.cam, along ? s.p : surface(s, a))));
  };
  at("head", -PROSTOMIUM[b.form]);
  at("mouth", 0.1, 180);
  if (!along) {
    at("tail", n);
  }
  if (b.clitellum !== null) {
    at("clitellum", (b.clitellum[0] - 1 + b.clitellum[1]) / 2);
  }
  if (b.form === "leech") {
    at("sucker", n - 0.2, 180);
  }
  if (b.form === "lugworm" && b.gills !== null) {
    at("gills", 2 + (b.gills[0] + b.gills[1]) / 2, 40);
  }
  if (b.form === "ragworm" && !along) {
    at("parapodium", n * 0.3, 100);
  }
  if (b.form === "fanworm") {
    at("crown", -PROSTOMIUM[b.form] - 0.3);
  }
  return out;
}

/** Every point a build reaches: its outline, and what grows from it. */
function extent(b: AnnelidBuild, out: Vec[]): void {
  const add = (p: Vec, r = 0): void => {
    out.push(placed(b, [p[0] - r, p[1] - r]), placed(b, [p[0] + r, p[1] + r]));
  };
  if (b.section === "across") {
    const { scale } = cutState(b);
    const ry = b.q.depth * scale;
    const reach =
      b.form === "ragworm"
        ? scale * (0.8 + 2 * b.q.parapodia * 1.9)
        : scale * 1.15;
    add([reach, ry * 1.2]);
    add([-reach, -ry * 1.2]);
    return;
  }
  if (b.form === "fanworm" && b.tube) {
    const cam = cameraFor(b.form, b.view);
    const { r, h } = tubeOf(b);
    for (let i = 0; i < 16; i++) {
      const a = (2 * Math.PI * i) / 16;
      add(project(cam, [r * libm.cos(a), r * libm.sin(a), 0]));
      add(project(cam, [r * libm.cos(a), r * libm.sin(a), h]));
    }
    for (const { t } of fanwormCrown(b).radioles) {
      t.pts.forEach((p, i) =>
        add(project(cam, p), t.r[i]! + 0.08 * b.q.crown * LENGTH),
      );
    }
    return;
  }
  const along = b.section === "along";
  const bd = solveBody(b, along);
  const k = along ? alongScale(b) : 1;
  const shown = along ? Math.min(bodyRings(b), b.cut) : bodyRings(b);
  const edge = along
    ? alongOutline(
        bd,
        bd.cam,
        shown < bodyRings(b) ? bd.ring[shown] : undefined,
      )
    : outlineOf(bd);
  for (const p of edge) {
    add(along ? [LENGTH / 2 + (p[0] - bd.length / 2) * k, p[1] * k] : p);
  }
  if (along) {
    return;
  }
  // What reaches past the body: chaetae, parapodia, cirri, gills, a
  // pharynx, a sucker, a crown, each to its farthest.
  const w = b.q.width * LENGTH;
  const reach =
    b.form === "ragworm"
      ? w * (b.q.parapodia * 2.2 + 0.1)
      : b.form === "lugworm"
        ? w * (b.q.gills + 0.2)
        : b.form === "earthworm"
          ? 0.45 * w
          : 0.6 * w;
  for (const s of bd.st) {
    add(project(bd.cam, s.p), Math.max(s.rx, s.ry) + reach);
  }
  if (b.form === "ragworm") {
    const th = ragwormThreads(b, bd);
    for (const t of [...th.antennae, ...th.palps, ...th.cirri, ...th.anal]) {
      t.pts.forEach((p, i) => add(project(bd.cam, p), t.r[i]));
    }
  }
  if (b.form === "ragworm" || b.form === "lugworm") {
    const s = stationAt(bd, -PROSTOMIUM[b.form] * 0.2);
    const len = (b.form === "ragworm" ? 1.1 : 0.7) * w;
    add(project(bd.cam, add3(s.p, scale3(s.t, len))), 0.5 * w);
  }
  if (b.form === "fanworm") {
    const head = bd.st[0]!;
    const axis = norm3(add3(head.t, scale3(head.u, 0.35)));
    for (const { t } of crownOf(b, head.p, axis, head.u, 1).radioles) {
      t.pts.forEach((p) => add(project(bd.cam, p), 0.08 * b.q.crown * LENGTH));
    }
  }
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/** The counts a build takes. */
const countsOf = (b: AnnelidBuild): readonly AnnelidCount[] =>
  b.section === "none" || b.form !== "ragworm" ? [COUNTS[b.form]] : [];

/**
 * The layout box: every mood the build can take, through every count it
 * can make, so it holds the animal in each and never moves. It is the
 * same for every pose of a build: a pose prop driven past every mood (a
 * ragworm's wave at 0) may reach a little past it, as a box measured
 * from that pose would move as the prop does. Measured from the moods
 * alone, and kept by everything else it reads, it is one box however
 * the build was first drawn.
 */
export function annelidBounds(
  b: AnnelidBuild,
): readonly [number, number, number, number] {
  const { turn: _turn, ...rest } = b;
  const base: AnnelidBuild = {
    ...rest,
    facing: "right",
    state: STILL,
    crawl: 0,
    loop: 0,
    swim: 0,
    irrigate: 0,
    retract: 0,
  };
  const key = JSON.stringify(base);
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    const moods = Object.values(ANNELID_MOODS[b.form]);
    for (const state of moods) {
      extent({ ...base, state }, pts);
      for (const count of countsOf(b)) {
        for (let i = 1; i < 12; i++) {
          extent({ ...base, state, [count]: i / 12 }, pts);
        }
      }
    }
    const pad = 0.04;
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

// ----- Props ----------------------------------------------------------------------------

const DEFAULT_Q: AnnelidProportions = {
  width: 0.042,
  depth: 1,
  tail: 0.6,
  trunk: 0.35,
  parapodia: 0.5,
  cirri: 1,
  sucker: 0.9,
  gills: 0.35,
  crown: 0.14,
  tube: 0.33,
};

/** The proportions a form has. */
const HAS: Readonly<
  Record<AnnelidForm, readonly (keyof AnnelidProportions)[]>
> = {
  earthworm: ["width", "depth", "tail"],
  leech: ["width", "depth", "sucker"],
  ragworm: ["width", "depth", "parapodia", "cirri"],
  lugworm: ["width", "depth", "trunk", "gills"],
  fanworm: ["width", "crown", "tube"],
};

const DEFAULT_SEGMENTS: Readonly<Record<AnnelidForm, number>> = {
  earthworm: 140,
  leech: 33,
  ragworm: 100,
  lugworm: 60,
  fanworm: 160,
};

const DEFAULT_CUT: Readonly<Record<AnnelidForm, number>> = {
  earthworm: 24,
  leech: 13,
  ragworm: 16,
  lugworm: 10,
  fanworm: 10,
};

const range = z.tuple([z.number().int().min(1), z.number().int().min(1)]);

const proportions = z
  .object({
    width: z.number().min(0.005).max(0.3).optional(),
    depth: z.number().min(0.2).max(1.2).optional(),
    tail: z.number().min(0.2).max(1).optional(),
    trunk: z.number().min(0.1).max(0.8).optional(),
    parapodia: z.number().min(0.1).max(2).optional(),
    cirri: z.number().min(0.2).max(5).optional(),
    sucker: z.number().min(0.3).max(2).optional(),
    gills: z.number().min(0.2).max(2).optional(),
    crown: z.number().min(0.03).max(0.6).optional(),
    tube: z.number().min(0.05).max(1).optional(),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(ANNELID_FORMS).default("earthworm"),
  proportions,
  segments: z.number().int().min(12).max(240).optional(),
  clitellum: range.optional(),
  tubercles: range.optional(),
  prostomium: z.enum(["tanylobic", "epilobic"]).optional(),
  annuli: z.number().int().min(1).max(6).optional(),
  eyes: z.number().int().min(0).max(5).optional(),
  stripes: z.number().int().min(0).max(6).optional(),
  bands: z.boolean().default(false),
  spots: z.boolean().default(false),
  chaetigers: z.number().int().min(6).max(40).optional(),
  gills: range.optional(),
  thorax: z.number().int().min(3).max(16).optional(),
  radioles: z.number().int().min(4).max(45).optional(),
  tube: z.boolean().optional(),
  section: z.enum(["none", "across", "along"]).default("none"),
  cut: z.number().int().min(1).optional(),
  color: z.string().default("#b9706a"),
  bellyColor: z.string().optional(),
  headColor: z.string().optional(),
  tailColor: z.string().optional(),
  clitellumColor: z.string().optional(),
  markColor: z.string().optional(),
  vesselColor: z.string().optional(),
  gillColor: z.string().optional(),
  chaetaeColor: z.string().optional(),
  crownColor: z.string().optional(),
  bandColor: z.string().optional(),
  tubeColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  shorten: z.number().optional(),
  raise: z.number().optional(),
  evert: z.number().optional(),
  withdraw: z.number().optional(),
  wave: z.number().optional(),
  crawl: z.number().default(0),
  loop: z.number().default(0),
  swim: z.number().default(0),
  irrigate: z.number().default(0),
  retract: z.number().default(0),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

/** What each prop belongs to, and what a worm without it has instead. */
const OWNED: readonly (readonly [
  keyof Props,
  readonly AnnelidForm[],
  string,
])[] = [
  [
    "crawl",
    ["earthworm"],
    "counts an earthworm's strides, waves of contraction running back along it, and {a} {moves}",
  ],
  [
    "loop",
    ["leech"],
    "counts a leech's loops between its suckers, and {a} {moves}",
  ],
  ["swim", ["ragworm"], "counts a ragworm's swimming waves, and {a} {moves}"],
  [
    "irrigate",
    ["lugworm"],
    "counts the waves a lugworm pumps water through its burrow with, and {a} {moves}",
  ],
  [
    "retract",
    ["fanworm"],
    "counts a fan worm drawing its crown into its tube, and {a} {moves}",
  ],
  [
    "clitellum",
    ["earthworm"],
    "says which segments an earthworm's saddle spans, and {a}'s is not drawn",
  ],
  [
    "tubercles",
    ["earthworm"],
    "says which segments the ridges under an earthworm's saddle span, and {a} has none",
  ],
  [
    "prostomium",
    ["earthworm"],
    "says how far an earthworm's prostomium cuts into the ring behind it, and {a}'s is drawn as it is",
  ],
  [
    "bands",
    ["earthworm"],
    "draws stripes across an earthworm's back, one to a segment, and {a} {marks}",
  ],
  ["eyes", ["leech"], "counts a leech's pairs of eyes, and {a} {eyes}"],
  [
    "stripes",
    ["leech"],
    "counts the stripes along a leech's back, and {a} {marks}",
  ],
  ["spots", ["leech"], "spots a leech's belly, and {a} {marks}"],
  [
    "annuli",
    ["lugworm"],
    "counts the rings each of a lugworm's segments is creased into, and {a} {annuli}",
  ],
  [
    "chaetigers",
    ["lugworm"],
    "counts the bristled segments of a lugworm's trunk, and {a} {chaetae}",
  ],
  [
    "gills",
    ["lugworm"],
    "says which of a lugworm's bristled segments carry gills, and {a} {gills}",
  ],
  [
    "thorax",
    ["fanworm"],
    "counts a fan worm's thoracic segments, and {a} has no thorax",
  ],
  [
    "radioles",
    ["fanworm"],
    "counts the radioles in each fan of a fan worm's crown, and {a} has no crown",
  ],
  ["tube", ["fanworm"], "puts a fan worm in its tube, and {a} has none"],
  [
    "raise",
    ["earthworm", "leech"],
    "lifts an earthworm's or a leech's fore end, and {a} {raise}",
  ],
  [
    "shorten",
    ["earthworm", "leech", "lugworm"],
    "draws a worm in short and thick, and {a} {shorten}",
  ],
  [
    "evert",
    ["ragworm", "lugworm"],
    "turns a ragworm's pharynx or a lugworm's proboscis out of its mouth, and {a} {evert}",
  ],
  [
    "withdraw",
    ["fanworm"],
    "draws a fan worm down into its tube, and {a} has none",
  ],
  ["wave", ["ragworm"], "bends a ragworm side to side, and {a} {moves}"],
];

const WORDS: Readonly<Record<AnnelidForm, Readonly<Record<string, string>>>> = {
  earthworm: {
    moves: 'crawls: count its strides with "crawl"',
    marks: 'may have "bands" across its back',
    eyes: "has none",
    annuli: "has one to a segment",
    chaetae: "has four pairs of setae on every segment",
    gills: "breathes through its skin",
    raise: "",
    shorten: "",
    evert: "has no eversible pharynx",
  },
  leech: {
    moves: 'loops between its suckers: count that with "loop"',
    marks: 'has "stripes" and "spots"',
    eyes: "",
    annuli: "has a fixed number, five to a segment of its middle",
    chaetae: "has none",
    gills: "breathes through its skin",
    raise: "",
    shorten: "",
    evert: "has no eversible pharynx",
  },
  ragworm: {
    moves: 'swims: count its waves with "swim"',
    marks: "has a red vessel along its back, which is drawn",
    eyes: "has four, which are drawn",
    annuli: "has one to a segment",
    chaetae: "has parapodia on every segment",
    gills: "has none",
    raise: 'swims and crawls level: bend it with "wave"',
    shorten: 'is drawn at its length: bend it with "wave"',
    evert: "",
  },
  lugworm: {
    moves: 'pumps water through its burrow: count that with "irrigate"',
    marks: "is one color by region",
    eyes: "has none",
    annuli: "",
    chaetae: "",
    gills: "",
    raise: "lies in its burrow",
    shorten: "",
    evert: "",
  },
  fanworm: {
    moves: 'draws its crown into its tube: count that with "retract"',
    marks: "has a banded crown, which is drawn",
    eyes: "has none drawn",
    annuli: "has one to a segment",
    chaetae: "has bristles too small to draw",
    gills: "breathes through its crown",
    raise: 'lives in its tube: draw it down with "withdraw"',
    shorten: 'lives in its tube: draw it down with "withdraw"',
    evert: "has a crown round its mouth instead",
  },
};

/** The forms whose inside is drawn, cut across or along. */
const CUT: Readonly<Record<Exclude<Section, "none">, readonly AnnelidForm[]>> =
  {
    across: ["earthworm", "leech", "ragworm"],
    along: ["earthworm", "ragworm"],
  };

function refuse(p: Props): void {
  const { form } = p;
  const words = WORDS[form];
  for (const [key, forms, why] of OWNED) {
    const v = p[key];
    if (forms.includes(form) || v === undefined || v === 0 || v === false) {
      continue;
    }
    throw new RenderError(
      `"${key}" ${why.replace("{a}", CALLED[form]).replace(/\{(\w+)\}/g, (_m, w: string) => words[w] ?? "")}; leave "${key}" out${forms.length === 1 ? `, or give "form": "${forms[0]}"` : ""}`,
      key,
    );
  }
  for (const key of Object.keys(
    p.proportions,
  ) as (keyof AnnelidProportions)[]) {
    if (p.proportions[key] !== undefined && !HAS[form].includes(key)) {
      throw new RenderError(
        `${CALLED[form]} has no "${key}" proportion: its are ${HAS[form].join(", ")}`,
        `proportions.${key}`,
      );
    }
  }
  if (form === "leech" && p.segments !== undefined && p.segments !== 33) {
    throw new RenderError(
      `a leech has 33 segments, the last seven making its hind sucker, and none adds or loses any: leave "segments" out`,
      "segments",
    );
  }
  const n = p.segments ?? DEFAULT_SEGMENTS[form];
  for (const key of ["clitellum", "tubercles"] as const) {
    const r = p[key];
    if (r !== undefined && (r[0] > r[1] || r[1] > n)) {
      throw new RenderError(
        `"${key}" [${r[0]}, ${r[1]}] runs from a segment to one no nearer the head, within the worm's ${n}`,
        key,
      );
    }
  }
  if (form === "lugworm") {
    const c = p.chaetigers ?? 19;
    if (c + 6 > n) {
      throw new RenderError(
        `a lugworm of ${n} segments has no room for ${c} bristled ones, its head's two and a tail: give "segments" of at least ${c + 6}`,
        "chaetigers",
      );
    }
    const g = p.gills;
    if (g !== undefined && (g[0] > g[1] || g[1] > c)) {
      throw new RenderError(
        `"gills" [${g[0]}, ${g[1]}] counts the bristled segments that carry them, from the first of ${c}`,
        "gills",
      );
    }
  }
  if (p.section !== "none") {
    if (!CUT[p.section].includes(form)) {
      const others = CUT[p.section].map((f) => CALLED[f]).join(", ");
      const why =
        form === "leech"
          ? "a leech's flat body, which has lost its septa, cut along its midline is a thin strip that shows nothing well: cut it across"
          : `the inside of ${CALLED[form]} is not drawn`;
      throw new RenderError(
        `"section": "${p.section}" is drawn for ${others}, and ${why}`,
        "section",
      );
    }
    if (p.view === "above") {
      throw new RenderError(
        `"section" is seen face on, a cut across from in front and one along from the side, never from above: leave "view" out`,
        "view",
      );
    }
    if (
      p.section === "along" &&
      (p.swim !== 0 || (p.wave ?? 0) !== 0 || p.mood === "swimming")
    ) {
      const key =
        p.swim !== 0 ? "swim" : p.mood === "swimming" ? "mood" : "wave";
      throw new RenderError(
        `"section": "along" cuts down the midline, and a swimming ragworm bends out of that plane: cut it "across", or leave "${key}" out`,
        key,
      );
    }
    const cut = p.cut;
    const rings = form === "leech" ? 26 : n;
    if (cut !== undefined && cut > rings) {
      throw new RenderError(
        `"cut" ${cut} is past the last of ${CALLED[form]}'s ${rings} segments`,
        "cut",
      );
    }
  } else if (p.cut !== undefined) {
    throw new RenderError(
      `"cut" says where a section goes: give "section": "across" or "along", or leave "cut" out`,
      "cut",
    );
  }
  if (form === "fanworm" && p.view === "above" && p.tube === false) {
    throw new RenderError(
      `a fan worm out of its tube is drawn from the side, its crown ahead of it: leave "view" out, or put it in its tube`,
      "view",
    );
  }
}

function stateOf(p: Props): AnnelidState {
  const table = ANNELID_MOODS[p.form];
  const m = Object.hasOwn(table, p.mood) ? table[p.mood] : undefined;
  if (m === undefined) {
    const names = Object.keys(table);
    const owner = ANNELID_FORMS.find(
      (f) => f !== p.form && Object.hasOwn(ANNELID_MOODS[f], p.mood),
    );
    const why =
      owner !== undefined
        ? `"${p.mood}" is ${CALLED[owner]}'s, not ${CALLED[p.form]}'s`
        : `there is no mood "${p.mood}"${suggest(p.mood, names)}`;
    throw new RenderError(
      `${why}; ${CALLED[p.form]}'s moods are ${names.join(", ")}`,
      "mood",
    );
  }
  return {
    shorten: clamp(p.shorten ?? m.shorten),
    raise: clamp(p.raise ?? m.raise),
    evert: clamp(p.evert ?? m.evert),
    withdraw: clamp(p.withdraw ?? m.withdraw),
    wave: clamp(p.wave ?? m.wave),
  };
}

function buildOf(p: Props): AnnelidBuild {
  refuse(p);
  const { form } = p;
  const given = Object.fromEntries(
    Object.entries(p.proportions).filter(([, v]) => v !== undefined),
  );
  const q: AnnelidProportions = {
    ...DEFAULT_Q,
    ...(form === "leech" ? { width: 0.083, depth: 0.5 } : {}),
    ...(form === "ragworm" ? { width: 0.05, depth: 0.7 } : {}),
    ...(form === "lugworm" ? { width: 0.077 } : {}),
    ...(form === "fanworm" ? { width: 0.02 } : {}),
    ...given,
  };
  const body = named(p.color, {});
  const pick = (v: string | undefined, or: string): string =>
    v === undefined ? or : named(v, {});
  const segments = p.segments ?? DEFAULT_SEGMENTS[form];
  const chaetigers = p.chaetigers ?? 19;
  return {
    form,
    q,
    segments,
    clitellum: form === "earthworm" ? (p.clitellum ?? [32, 37]) : null,
    tubercles: form === "earthworm" ? (p.tubercles ?? null) : null,
    prostomium: p.prostomium ?? "tanylobic",
    annuli: form === "lugworm" ? (p.annuli ?? 5) : 1,
    eyes: form === "leech" ? (p.eyes ?? 5) : 0,
    stripes: form === "leech" ? (p.stripes ?? 6) : 0,
    bands: p.bands,
    spots: p.spots,
    chaetigers,
    gills: form === "lugworm" ? (p.gills ?? [7, chaetigers]) : null,
    thorax: p.thorax ?? 8,
    radioles: p.radioles ?? 24,
    tube: form === "fanworm" && (p.tube ?? true),
    section: p.section,
    cut: p.cut ?? DEFAULT_CUT[form],
    colors: {
      body,
      belly: pick(p.bellyColor, toned(body, 0.1)),
      head: pick(p.headColor, toned(body, -0.06)),
      tail: pick(p.tailColor, toned(body, 0.05)),
      clitellum: pick(p.clitellumColor, toned(body, 0.12)),
      mark: pick(p.markColor, toned(body, -0.14)),
      vessel: pick(p.vesselColor, "#b3202c"),
      gills: pick(p.gillColor, "#b8202a"),
      chaetae: pick(p.chaetaeColor, "#d8c9a6"),
      crown: pick(p.crownColor, "#9a4a3a"),
      crownBand: pick(p.bandColor, "#5a2a3a"),
      tube: pick(p.tubeColor, "#8a7560"),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: stateOf(p),
    crawl: p.crawl,
    loop: p.loop,
    swim: p.swim,
    irrigate: p.irrigate,
    retract: p.retract,
    view: p.view,
    facing: p.facing,
  };
}

/** An Annelid node's props, parsed, as its build. */
export function annelidBuild(given: Record<string, unknown>): AnnelidBuild {
  return buildOf(props.parse(given));
}

function buildIn(p: Props, ctx: RenderContext | undefined): AnnelidBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  if (squash === 1) {
    return buildOf(p);
  }
  const b = buildOf({ ...p, facing });
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(annelidBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(annelidBounds(b)) },
  };
}

// ----- Posed from the drawing at rest -----------------------------------------------

/**
 * The pose props as a kept drawing is drawn: its counts at rest and its
 * state the mood's own.
 */
const AT_REST = {
  shorten: undefined,
  raise: undefined,
  evert: undefined,
  withdraw: undefined,
  wave: undefined,
  crawl: 0,
  loop: 0,
  swim: 0,
  irrigate: 0,
  retract: 0,
};

/** Props without a pose, as AT_REST has it. */
const atRestProps = (q: Omit<Props, keyof typeof AT_REST>): Props => ({
  ...q,
  ...AT_REST,
});

/** The build each kept drawing was drawn from. */
const RESTS = new WeakMap<readonly Element[], AnnelidBuild>();

/** How many of a kept shut crown's parts are on its far side. */
const FARS = new WeakMap<readonly Element[], number>();

/** Each build's body, solved once while its drawing is kept. */
const BODIES = new WeakMap<AnnelidBuild, Body>();

function restBody(rest: AnnelidBuild, flat: boolean): Body {
  let bd = BODIES.get(rest);
  if (bd === undefined) {
    bd = solveBody(rest, flat);
    BODIES.set(rest, bd);
  }
  return bd;
}

/** Whether two bodies are solved alike, station for station. */
function sameBody(a: Body, c: Body): boolean {
  if (a.st.length !== c.st.length || a.cam.sin !== c.cam.sin) {
    return false;
  }
  for (let i = 0; i < a.st.length; i++) {
    const s = a.st[i]!;
    const t = c.st[i]!;
    if (
      s.p[0] !== t.p[0] ||
      s.p[1] !== t.p[1] ||
      s.p[2] !== t.p[2] ||
      s.rx !== t.rx ||
      s.ry !== t.ry
    ) {
      return false;
    }
  }
  return true;
}

const phaseOf = (n: number): number => (n === 0 ? 0 : cycle(n).phase);

/** Whether a build is posed as its rest is: its mood's state, its counts at whole numbers. */
function atRest(b: AnnelidBuild, rest: AnnelidBuild): boolean {
  const s = b.state;
  const r = rest.state;
  return (
    s.shorten === r.shorten &&
    s.raise === r.raise &&
    s.evert === r.evert &&
    s.withdraw === r.withdraw &&
    s.wave === r.wave &&
    phaseOf(b.crawl) === 0 &&
    phaseOf(b.loop) === 0 &&
    phaseOf(b.swim) === 0 &&
    phaseOf(b.irrigate) === 0 &&
    phaseOf(b.retract) === 0
  );
}

/** How far a lean outline may stray, in the units of the drawing it is drawn in. */
const fineFor = (b: AnnelidBuild): number =>
  b.section === "along" ? FINE / alongScale(b) : FINE;

/**
 * The kept drawing at rest, `els`, posed as `b` is: the same drawing
 * where the pose is its rest's; where the body holds still, the rest of
 * it the kept shapes, and only a pharynx turned out or a crown drawn in
 * drawn again; and where the body moves, all of it drawn again, lean.
 */
function posedAnnelid(
  b: AnnelidBuild,
  rest: AnnelidBuild,
  els: readonly Element[],
  closed: () => Sides,
): Element[] {
  if (atRest(b, rest)) {
    return els as Element[];
  }
  const tol = fineFor(b);
  const lean = (): Element[] => leanly(tol, () => drawAnnelid(b));
  if (b.section === "across") {
    const [x, y] = [cutState(b), cutState(rest)];
    const still =
      x.scale === y.scale &&
      x.grip === y.grip &&
      (b.form !== "ragworm" || phaseOf(b.swim) === phaseOf(rest.swim));
    return still ? (els as Element[]) : lean();
  }
  if (b.section === "along") {
    return sameBody(solveBody(b, true), restBody(rest, true))
      ? (els as Element[])
      : lean();
  }
  const root = els[0] as GroupElement;
  // A crown drawn all the way in is one shape wherever it is: kept.
  const shut =
    b.form === "fanworm" && b.section === "none" && openOf(b) === 0
      ? closed()
      : undefined;
  if (b.form === "fanworm" && b.tube) {
    if (retreatOf(b) === retreatOf(rest)) {
      return els as Element[];
    }
    // The tube holds still; the crown and the neck under it move.
    const keep = new Map(
      shown(b, root)
        .filter((e) => e.key === "tube" || e.key === "tubeTop")
        .map((e) => [e.key!, e]),
    );
    const crown =
      shut === undefined
        ? undefined
        : carriedCrown(shut, sunk(b) - sunk(shutOf(b)));
    return rooted(
      b,
      inkedIf(
        b,
        leanly(tol, () => drawFanworm(b, keep, crown)),
      ),
    );
  }
  const bd = solveBody(b);
  if (!sameBody(bd, restBody(rest, false))) {
    return lean();
  }
  // The body holds still: only what turns out of the mouth or opens
  // round it is drawn again.
  const held = shown(b, root);
  if (b.form === "fanworm") {
    const sides = shut ?? leanly(tol, () => bareCrown(b, bd));
    const crown = new Set(["radiolesFar", "radioles"]);
    return rooted(b, [
      ...inkedIf(b, sides.far),
      ...held.filter((e) => !crown.has(e.key ?? "")),
      ...inkedIf(b, sides.near),
    ]);
  }
  const mouth = new Set(["pharynx", "jaws", "proboscis"]);
  return rooted(b, [
    ...inkedIf(
      b,
      leanly(tol, () => pharynxEls(b, bd, b.state.evert)),
    ),
    ...held.filter((e) => !mouth.has(e.key ?? "")),
  ]);
}

/** How open a fan worm's crown is, 0 drawn all the way in. */
const openOf = (b: AnnelidBuild): number => openAt(retreatOf(b));

/** How open a crown is, drawn back as far as `retreat`. */
const openAt = (retreat: number): number =>
  1 - smoothstep(clamp(retreat * 2.2));

/** A fan worm as it is drawn shut: far enough in that its crown is closed, and no further. */
const shutOf = (b: AnnelidBuild): AnnelidBuild => ({
  ...b,
  state: { ...b.state, withdraw: 0.5 },
  retract: 0,
});

/** A bare fan worm's crown, ahead of its head, as open as `open`. */
function bareCrownOf(b: AnnelidBuild, bd: Body, open = openOf(b)): Crown {
  const head = bd.st[0]!;
  return crownOf(
    b,
    add3(head.p, scale3(head.t, -0.02)),
    norm3(add3(head.t, scale3(head.u, 0.35))),
    head.u,
    open,
  );
}

/** A bare fan worm's crown drawn, ahead of its head. */
function bareCrown(b: AnnelidBuild, bd: Body): Sides {
  return crownEls(b, bd.cam, bareCrownOf(b, bd));
}

/** A fan worm's crown drawn once at a step of its opening, where it is at rest. */
function crownAt(b: AnnelidBuild, step: number): KeptRadiole[] {
  const open = step / CROWN_STEPS;
  if (b.tube) {
    return keptCrown(b, cameraFor(b.form, b.view), fanwormCrown(b, open));
  }
  const bd = solveBody(b);
  return keptCrown(b, bd.cam, bareCrownOf(b, bd, open));
}

/**
 * A fan worm's crowns drawn once at steps of their opening, as frames
 * ask for them, for one build at rest: kept apart while it holds, and
 * growing as a beat plays, or drawn before it plays (`crownSteps`).
 */
interface Crowns {
  readonly at: AnnelidBuild;
  readonly drawn: Map<number, readonly KeptRadiole[]>;
  /** Every crown's parts drawn so far, what the kept part holds. */
  readonly els: Element[];
}

/** Each build's crowns, by the elements its kept part returned. */
const CROWNS = new WeakMap<readonly Element[], Crowns>();

/** The crown at a step of its opening, drawn the first time it is asked for. */
function crownStep(set: Crowns, step: number): readonly KeptRadiole[] {
  let radioles = set.drawn.get(step);
  if (radioles === undefined) {
    radioles = leanly(fineFor(set.at), () => crownAt(set.at, step));
    set.drawn.set(step, radioles);
    set.els.push(...radioles.flatMap((r) => [r.pinnules, r.shaft, r.bands]));
  }
  return radioles;
}

/**
 * The steps of opening a fan worm's crown passes through while its
 * withdraw and its retract run over their ranges in a beat: every step
 * between the most open and the least, as the crown closes and opens
 * through each. A withdraw not given holds the mood's, and a retract
 * not given holds still at 0.
 */
function crownSteps(
  at: AnnelidBuild,
  range: (prop: string) => readonly [number, number] | undefined,
): number[] {
  if (at.form !== "fanworm") {
    return [];
  }
  const [w0, w1] = range("withdraw")?.map((w) => clamp(w)) ?? [
    at.state.withdraw,
    at.state.withdraw,
  ];
  const [r0, r1] = range("retract") ?? [0, 0];
  // A retract snaps the crown back and opens it again each cycle.
  const backs: number[] = [];
  const n = Math.min(256, Math.ceil((r1 - r0) * 64));
  for (let k = 0; k <= n; k++) {
    const r = n === 0 ? r0 : r0 + ((r1 - r0) * k) / n;
    backs.push(r === 0 ? 0 : retreatAt(cycle(r).phase));
  }
  const stepAt = (retreat: number) => Math.round(openAt(retreat) * CROWN_STEPS);
  const most = stepAt(Math.max(w0!, Math.min(...backs)));
  const least = stepAt(Math.max(w1!, Math.max(...backs)));
  return Array.from({ length: most - least + 1 }, (_, k) => most - k);
}

/** A fan worm's crown drawn shut: in its tube, or ahead of its head. */
function shutCrown(rest: AnnelidBuild): Sides {
  const b = shutOf(rest);
  return b.tube
    ? crownEls(b, cameraFor(b.form, b.view), fanwormCrown(b))
    : bareCrown(b, solveBody(b));
}

/** How far down its tube a fan worm's crown is, on the page. */
const sunk = (b: AnnelidBuild): number =>
  project(cameraFor(b.form, b.view), fanwormCrown(b).base)[1];

/** A shut crown carried down its tube by `dy` on the page. */
function carriedCrown(shut: Sides, dy: number): Sides {
  const c = { pivot: [0, 0] as Vec, to: [0, dy] as Vec, rotate: 0, scale: 1 };
  const move = (els: readonly Element[]): Element[] =>
    els.map((e) => carry(e, c));
  return { far: move(shut.far), near: move(shut.near) };
}

/** A drawing's parts as the root holds them, its outline's silhouette aside. */
const shown = (b: AnnelidBuild, root: GroupElement): readonly Element[] =>
  b.outline === undefined ? root.children : root.children.slice(1);

/** Parts drawn anew as an outline draws them. */
const inkedIf = (b: AnnelidBuild, els: readonly Element[]): Element[] =>
  b.outline === undefined
    ? [...els]
    : els.map((e) => (INKED.has(e) ? e : inked([e], b.outline!)[0]!));

/** Parts kept as an outline inked them already. */
const INKED = new WeakSet<Element>();

export const Annelid = component({
  describe:
    'A segmented worm: an earthworm, a leech, a ragworm, a lugworm or a fan worm, a tube of segments between the lobe over its mouth (the prostomium) and the last round its anus (the pygidium). Built from its parts, from the side or straight above ("view": "above"): asset names a species, as scene_library {"assets": "…"} finds them; props beside it change its build. form: earthworm (four pairs of setae to a segment, a saddle a third of the way back), leech (33 segments ringed by annuli, a sucker at each end), ragworm (a parapodium either side of every segment, a head with eyes, palps and cirri), lugworm (a thick trunk with bristles and gills, a thin tail) or fanworm (a crown of feathery radioles; in its tube unless "tube": false). segments counts them; an earthworm takes clitellum and tubercles (first and last segment, [32, 37]), prostomium (tanylobic or epilobic) and bands; a leech eyes (pairs), stripes and spots; a lugworm chaetigers, gills (which of them carry gills) and annuli; a fan worm thorax, radioles (in each of two fans) and tube. section: "across" cuts through one segment ("cut" picks it), its wall\'s muscles, its coelom, gut, vessels, nerve cord and nephridia, drawn large, for an earthworm, a leech or a ragworm; "along" cuts the front of an earthworm or a ragworm down its midline, to segment "cut", showing its septa, its gut by region, its hearts, brain and nerve cord. The number of segments and the body\'s length never change as it moves; a segment drawn longer is drawn thinner. proportions: width (its widest diameter over its length), depth (back to belly over width), tail (an earthworm\'s, flattened), trunk (a lugworm\'s tail\'s share of its length), parapodia, cirri, sucker and gills (over the width), crown and tube (a fan worm\'s, over its length). color, bellyColor, headColor, tailColor, clitellumColor, markColor, vesselColor, gillColor, chaetaeColor, crownColor, bandColor, tubeColor. mood: an earthworm\'s calm, probing or contracted; a leech\'s calm, questing or contracted; a ragworm\'s calm, swimming or feeding; a lugworm\'s calm, feeding or contracted; a fan worm\'s calm or withdrawn; or drive shorten, raise, evert, withdraw and wave (0 to 1), each winning over the mood. Counts, each at rest on whole numbers, animated from 0 to 3 for three: crawl (an earthworm: a wave of contraction runs back, each segment drawn long and thin, then short and thick and anchored by its setae, and the worm moves on), loop (a leech arches, bringing its hind sucker up to its front, then reaches on), swim (a ragworm: a wave runs forward along it, its parapodia paddling), irrigate (a lugworm pumps water with waves from tail to head), retract (a fan worm snaps its crown into its tube and slowly opens it again). Anchors: head, mouth, tail, clitellum, sucker, gills, parapodium, crown, tube; cut across, wall, gut, nerveCord. Keyed parts: body, prostomium, peristomium, pygidium, mouth, anus, segments, annuli, belly, dorsum, tail, bands, stripes, spots, clitellum, tubercles, setae, parapodia, chaetae, palps, antennae, cirri, analCirri, eyes, dorsalVessel, pharynx, jaws, proboscis, gills, head, anteriorSucker, posteriorSucker, radioles, collar, thorax, abdomen, tube; cut open, cuticle, epidermis, circularMuscle, longitudinalMuscle, obliqueMuscle, coelom, peritoneum, septa, intestine, typhlosole, chloragogen, crop, gizzard, esophagus, buccalCavity, calciferousGlands, ventralVessel, subneuralVessel, hearts, nerveCord, brain, nephridia, botryoidal, channels, dorsoventralMuscle, aciculae.',
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => {
    // Drawn whole at its mood's own pose, in a part kept apart from the
    // pose props, and posed from it: only what a pose moves is drawn
    // again, and lean (#240).
    const b = buildIn(p, ctx);
    const {
      shorten: _shorten,
      raise: _raise,
      evert: _evert,
      withdraw: _withdraw,
      wave: _wave,
      crawl: _crawl,
      loop: _loop,
      swim: _swim,
      irrigate: _irrigate,
      retract: _retract,
      ...still
    } = p;
    const els = keptPart("worm", still, ctx, (q, c) => {
      const rest = buildIn(atRestProps(q), c);
      const drawing = drawAnnelid(rest);
      RESTS.set(drawing, rest);
      for (const e of (drawing[0] as GroupElement).children) {
        INKED.add(e);
      }
      return drawing;
    });
    const rest = RESTS.get(els) ?? buildIn(atRestProps(still), ctx);
    // A fan worm's crown drawn shut, kept too, for as long as it is shut.
    const closed = (): Sides => {
      const shut = keptPart("shut", still, ctx, (q, c) => {
        const shut = buildIn(atRestProps(q), c);
        const sides = shutCrown(shut);
        const drawing = inkedIf(shut, [...sides.far, ...sides.near]);
        for (const e of drawing) {
          INKED.add(e);
        }
        FARS.set(drawing, sides.far.length);
        return drawing;
      });
      const far = FARS.get(shut) ?? 0;
      return { far: shut.slice(0, far), near: shut.slice(far) };
    };
    // A posed crown's radioles, carried from crowns drawn once at steps
    // of its opening, kept apart too: each drawn as a frame first asks
    // for it, or before the beat plays, each step it passes through.
    const crowns = (step: number): readonly KeptRadiole[] => {
      const drawn = keptPart("crowns", still, ctx, (q, c) => {
        const set: Crowns = {
          at: buildIn(atRestProps(q), c),
          drawn: new Map(),
          els: [],
        };
        CROWNS.set(set.els, set);
        return keepWarm(set.els, (range) =>
          crownSteps(set.at, range).map((k) => () => {
            crownStep(set, k);
          }),
        );
      });
      const set = CROWNS.get(drawn);
      return set === undefined ? [] : crownStep(set, step);
    };
    return carryingCrowns(crowns, () => posedAnnelid(b, rest, els, closed));
  },
  anchors: (p: Props, ctx) => annelidAnchors(buildIn(p, ctx)),
  bounds: (p: Props) => annelidBounds(buildOf(p)),
});
