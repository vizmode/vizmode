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
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { formatColor, parseColor, withAlpha } from "./color.ts";
import { linear } from "./gradient.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import {
  BURROW_BOX,
  burrowPitch,
  burrowPlaces,
  drawCastings,
  drawLeaf,
  drawSoil,
  outAt,
} from "./earthworm-burrow.ts";
import type { Bite, CropStation } from "./leech-feed.ts";
import {
  MOUTH_BOX,
  SKIN_BOX,
  drawCrop,
  drawHost,
  drawMouth,
  swelling,
} from "./leech-feed.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import type { Thread } from "./strand.ts";
import { ccw, ribbonPath, thread } from "./strand.ts";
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
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;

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

/**
 * Where an earthworm lives: "burrow", a deep one of its own, as the
 * common earthworm does, or "litter", the rotting leaves, compost and
 * manure at the surface, as the red wiggler does.
 */
export const EARTHWORM_LIVES = ["burrow", "litter"] as const;
export type Lives = (typeof EARTHWORM_LIVES)[number];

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
  /** A leech's meal, 0 bitten to 1 full; left out, not feeding. */
  readonly feed?: number;
  /** A leech's mouth, drawn alone and large. */
  readonly close: boolean;
  /**
   * An earthworm in its burrow, 0 out over the ground holding a leaf to
   * 1 drawn down with it; left out, no burrow.
   */
  readonly burrow?: number;
  /** Where an earthworm lives: in a deep burrow, or in the litter at the surface. */
  readonly lives: Lives;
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
      // Feeding, it arches over its swollen middle, a sucker down at
      // either end.
      const top =
        ARCH * arch + (b.feed === undefined ? 0 : 0.16 + 0.5 * b.feed);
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
  const out = b.burrow === undefined ? 0 : outAt(b.burrow);
  const pose: Pose =
    b.burrow === undefined
      ? poseOf(b)
      : // Out over the ground, then down its burrow.
        { yaw: () => 0, pitch: (u) => burrowPitch(u * length, out) };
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
    const swell =
      b.feed === undefined
        ? { wide: 1, deep: 1 }
        : swelling(b.feed, x < 0 ? 0 : u, depth);
    rx.push(r * wide * swell.wide);
    ry.push(r * depth * swell.deep);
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
  if (b.burrow !== undefined) {
    // Its tail straight down the burrow, which runs down from x = 0; its
    // head on the ground, or as far down the burrow as it has gone.
    const tail = pts.at(-1)!;
    const z = 0.85 * radius + Math.min(out, 0) - pts[0]![2];
    const st = framed(
      pts.map((p): V3 => [p[0] - tail[0], p[1], p[2] + z]),
      rx,
      ry,
      middle[Math.floor(n / 2)] ?? 0,
    );
    return {
      cam: cameraFor(b.form, "side"),
      st,
      sigma,
      stretch,
      ring,
      middle,
      length,
      carried: 0,
      radius,
    };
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
  // A feeding leech's front sucker is on the skin, and its arch holds the
  // rest clear.
  const under = placedPts.map((p, i) => p[2] - ry[i]!);
  const ground = Math.min(
    ...(b.feed === undefined ? under : under.slice(0, ring[1]! + 1)),
  );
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
): Vec[][] {
  const { cam, sigma } = bd;
  const xs = [x0];
  for (const x of sigma) {
    if (x > x0 + 1e-6 && x < x1 - 1e-6) {
      xs.push(x);
    }
  }
  xs.push(x1);
  const out: Vec[][] = [];
  let lo: Vec[] = [];
  let hi: Vec[] = [];
  let first: [Station, number, number] | null = null;
  let last: [Station, number, number] | null = null;
  const flush = (): void => {
    if (first !== null && last !== null && lo.length >= 2) {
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

const pieces = (polys: readonly Vec[][]): P.Path =>
  polys.flatMap((q) => (q.length >= 3 ? P.smooth(ccw(q), true) : []));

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
  return ribbonPath(q, (i) => t.r[i]!);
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
    return P.smooth(arcPts(cam, s, v - 84, v + 84), false);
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
        P.polyline([
          project(cam, base),
          project(cam, add3(base, scale3(out, len))),
        ]),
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

/**
 * A ragworm's parapodia either side, paddling in its wave: each lobe an
 * element of its own, under parapodia, and its fan of chaetae under
 * chaetae, keyed by its side, ring and lobe ("r12n" is the right
 * notopodium of ring 12, "l12v" the left neuropodium).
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
      // A lobe a few hundredths of the worm across: four steps to each
      // round end draw it smooth and keep the hundreds of them light for
      // what lays labels out against them.
      lobes[side].push(
        path(pieces([capsule(l.root, l.tip, l.r0, l.r1, 4)]), {
          key,
          fill: fills[side],
          stroke: null,
        }),
      );
      fans[side].push(
        path(
          l.chaetae.flatMap(([a, c]) => P.polyline([a, c])),
          { key },
        ),
      );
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
  const gills: Record<"far" | "near", Vec[][]> = { far: [], near: [] };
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
          P.polyline([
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
        gills[near].push(capsule(project(cam, a), project(cam, c2), r0, r1));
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
    P.smooth(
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
      path(P.smooth(ccw(rim), true), {
        key: "rim",
        fill: toned(b.colors.body, -0.12),
        stroke: null,
      }),
      path(P.smooth(ccw(hind), true), {
        key: "disc",
        fill: toned(b.colors.belly, -0.05),
        stroke: null,
      }),
    ]),
    path(P.smooth(ccw(discPts(cam, fc, cupN, cupR)), true), {
      key: "anteriorSucker",
      fill: toned(b.colors.belly, -0.08),
      stroke: null,
    }),
  ];
}

/** The outside of any worm but a fan worm in its tube. */
/**
 * How much of the mouth, the dark gap under the prostomium, faces the
 * camera: null where none does, as from above.
 */
function mouthRange(bd: Body): [number, number] | null {
  return shownRange(bd.cam, stationAt(bd, 0.08), -205, -125);
}

/** The parts of the build the view may hide: a worm's mouth, under its head. */
function viewedOf(b: AnnelidBuild): string[] {
  return b.section === "none" && b.form !== "fanworm" ? ["mouth"] : [];
}

/** Which of the parts the view may hide the drawing draws, by its own test (drawBody). */
function drawnIn(b: AnnelidBuild): Set<string> {
  return new Set(
    viewedOf(b).length > 0 && mouthRange(solveBody(b)) !== null
      ? ["mouth"]
      : [],
  );
}

/**
 * The parts not drawn now, each with when it shows: those the view
 * hides, and what a fan worm's tube hides.
 */
function absentOf(b: AnnelidBuild): Record<string, string> {
  if (b.close) {
    return Object.fromEntries(
      ["head", "tail", "sucker", "body", "eyes", "crop", "host", "wound"].map(
        (k) => [
          k,
          `up close is the leech's mouth, and not its ${k}: leave "close" out to draw the whole animal`,
        ],
      ),
    );
  }
  return unseenIn(
    viewedOf(b),
    b.view,
    VIEWS,
    (view) => drawnIn({ ...b, view }),
    { ...inTubeOf(b), ...mealOf(b), ...burrowOf(b) },
  );
}

/** What a leech shows only at a meal, or up close. */
function mealOf(b: AnnelidBuild): Record<string, string> {
  if (b.form !== "leech" || b.section !== "none") {
    return {};
  }
  return {
    jaws: `the leech's three jaws are inside its front sucker: give "close": "mouth" to see them`,
    ...(b.feed === undefined
      ? Object.fromEntries(
          ["crop", "host", "wound", "saliva"].map((k) => [
            k,
            `it is drawn while the leech feeds: give "feed" from 0, just bitten, to 1, full`,
          ]),
        )
      : {}),
  };
}

/** Where a feeding leech's skin runs to either side of it, and where it bites. */
function mealPlace(
  b: AnnelidBuild,
  bd: Body,
): { readonly x0: number; readonly x1: number; readonly bite: Bite } {
  const front = stationAt(bd, 0.4);
  return {
    x0: -LENGTH / 2 - SKIN_BOX.past,
    x1: LENGTH / 2 + SKIN_BOX.past,
    bite: {
      at: project(bd.cam, front.p)[0],
      r: 1.5 * Math.max(front.rx, front.ry),
    },
  };
}

/**
 * Where an earthworm in its burrow holds its leaf: at the tip of its
 * head, on the ground while it is out over it, else in the burrow.
 */
function burrowMouth(b: AnnelidBuild, bd: Body): Vec {
  const out = outAt(b.burrow ?? 0);
  const tip = project(bd.cam, stationAt(bd, -PROSTOMIUM[b.form]).p);
  const lift = 0.85 * bd.radius * (1 - smoothstep(clamp(-out / 0.3)));
  return [tip[0], tip[1] - lift];
}

/** What an earthworm shows only in its burrow. */
function burrowOf(b: AnnelidBuild): Record<string, string> {
  if (
    b.form !== "earthworm" ||
    b.burrow !== undefined ||
    b.section !== "none"
  ) {
    return {};
  }
  return Object.fromEntries(
    ["soil", "burrow", "castings", "leaf"].map((k) => [
      k,
      b.lives === "litter"
        ? `this earthworm lives in the leaf litter and compost at the surface and digs no deep burrow, so it has no ${k} drawn`
        : `it is drawn with the earthworm in its burrow: give "burrow" from 0, out over the ground holding a leaf, to 1, drawn down with it`,
    ]),
  );
}

/** The crop's course down a leech, from behind its head to before its hind sucker. */
function cropStations(bd: Body): CropStation[] {
  return Array.from({ length: 33 }, (_, i) => {
    const s = stationAt(bd, lerp(5, 21.5, i / 32));
    const at = project(bd.cam, s.p);
    const top = project(bd.cam, surface(s, 0));
    const half = Math.hypot(top[0] - at[0], top[1] - at[1]) || 1;
    return {
      at,
      up: [(top[0] - at[0]) / half, (top[1] - at[1]) / half],
      half,
    };
  });
}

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
  const edge = P.smooth(ccw(outline), true);
  // What the skin carries, clipped to its outline.
  const skin: Element[] = [];
  const fill = (key: string, polys: Vec[][], color: string): void => {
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
    const polys: Vec[][] = [];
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
    const polys: Vec[][] = [];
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
        path(P.smooth(pts, false), {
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
  const mr = mouthRange(bd);
  if (mr !== null && b.form !== "fanworm") {
    skin.push(
      path(P.smooth(arcPts(cam, mouthS, mr[0], mr[1]), false), {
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
      path(P.smooth(ccw(discPts(cam, s.p, toViewer(cam), r, 12)), true), {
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
        path(P.smooth(ccw(dotPts(bd, n - 0.35, 0, 0.12 * s.ry)), true), {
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
  if (b.burrow !== undefined) {
    under.unshift(
      drawSoil(bd.radius),
      drawLeaf(burrowMouth(b, bd), outAt(b.burrow), bd.radius),
    );
    above.push(drawCastings());
  }
  if (b.feed !== undefined) {
    const { x0, x1, bite } = mealPlace(b, bd);
    under.unshift(drawHost(x0, x1, bite));
    near.push(drawCrop(cropStations(bd), b.feed));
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
      pinnules.push(P.polyline([q[i]!, tip]));
    }
  }
  return {
    pinnules: pinnules.flat(),
    shaft: threadPath(cam, t),
    bands: pieces(bands),
  };
}

/**
 * The crown drawn, far radioles and near, with pinnules and bands, each
 * radiole's own under each.
 */
function crownEls(b: AnnelidBuild, cam: Camera, cr: Crown): Sides {
  const m = b.radioles;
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
 * What a fan worm drawn down into its tube does not draw, each with
 * when it shows: its collar, the head, once below the rim, and from the
 * side its crown, once wholly inside (drawFanworm).
 */
function inTubeOf(b: AnnelidBuild): Record<string, string> {
  if (b.form !== "fanworm" || !b.tube || b.section !== "none") {
    return {};
  }
  const { h } = tubeOf(b);
  const cr = fanwormCrown(b);
  const up =
    b.state.withdraw > 0
      ? `give "mood": "calm", or "withdraw" lower`
      : `it is up again on whole counts of "retract"`;
  const out: Record<string, string> = {};
  if (cr.base[2] <= h - 0.01) {
    out["head"] =
      `the fan worm's head is down in its tube, below the rim, until it comes up: ${up}`;
  }
  const tips = Math.max(...cr.radioles.map((q) => q.t.pts.at(-1)![2]));
  if (b.view === "side" && tips < h) {
    out["crown"] =
      `the fan worm's crown is drawn down inside its tube, out of sight from the side, until it comes up: ${up}`;
  }
  return out;
}

function drawFanworm(b: AnnelidBuild): Element[] {
  const cam = cameraFor(b.form, b.view);
  const { r, h } = tubeOf(b);
  const cr = fanwormCrown(b);
  const sides = crownEls(b, cam, cr);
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
    group({ key: "tubeTop" }, [
      path(P.smooth(ccw(mouth), true), {
        key: "rim",
        fill: toned(tube, 0.06),
        stroke: null,
      }),
      path(P.smooth(ccw(inner), true), {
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
      path(P.smooth(ccw(neck), true), {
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
  if (b.view === "side") {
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
      lines.push(P.smooth(ring(h * f, 196, 344, 16), false));
    }
    els.push(
      group({ key: "tube" }, [
        path(P.smooth(front, true), { key: "wall", fill: shade, stroke: null }),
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
    path(P.smooth(ccw(arcPts(bd.cam, stationAt(bd, 0.6), -170, 170)), false), {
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

const blob = (pts: readonly Vec[]): P.Path => P.smooth(ccw(pts), true);

/** A ring between two ellipses, as one shape. */
function annulus(
  c: Vec,
  rx0: number,
  ry0: number,
  rx1: number,
  ry1: number,
): P.Path {
  const outer = P.polyline(ccw(ellipsePts(c, rx0, ry0, 72)), true);
  const inner = P.polyline(ccw(ellipsePts(c, rx1, ry1, 72)).toReversed(), true);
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
          P.polyline([
            [side * 0.55 * R, (y - 0.02) * ry],
            [tip[0] - side * 0.1 * reach, tip[1]],
          ]),
        );
        for (const fan of [-24, -12, 0, 12, 24]) {
          const a = (fan + (y > 0 ? 8 : -8)) * DEG;
          const len = 0.9 * reach;
          chaetae.push(
            P.polyline([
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
          P.smooth(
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
        P.polyline([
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
        P.polyline([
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
          P.smooth(coil([sx * 0.5 * R, -0.3 * ry], 0.08), false),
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
        fillEl("fold", P.smooth(fold, true), TISSUE.gut),
        fillEl(
          "core",
          P.smooth(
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
        P.smooth(coil([sx * 0.52 * R, -0.36 * ry], 0.09 * R), false),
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
          P.smooth(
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
  const outline = P.smooth(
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
      d.push(P.polyline([at(k, top), at(k, gutY(k) + g)]));
      d.push(P.polyline([at(k, gutY(k) - g), at(k, -top)]));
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
      P.smooth(run(above, 0.6, Math.min(n, all - 0.8)), false),
      TISSUE.blood,
      0.075 * r,
    ),
    lineEl(
      "ventralVessel",
      P.smooth(run(below, 0.8, Math.min(n, all - 0.8)), false),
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
        P.smooth(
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
        P.smooth(run(cordF, 1, Math.min(n, all - 0.6)), false),
        TISSUE.nerve,
        0.05 * r,
      ),
      fillEl("ganglia", gang, TISSUE.nerve),
      lineEl(
        "connectives",
        P.smooth(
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
      P.smooth(coil(at(x, -0.52), 0.13 * (LENGTH / (all + pro)), 2), false),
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
  const plain = b.close ? drawMouth(b.colors.belly, b.feed ?? 0) : drawn(b);
  const els = b.outline === undefined ? plain : inked(plain, b.outline);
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
  if (b.close) {
    put("mouth", [0, 0]);
    return out;
  }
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
    // Drawn down into its tube, what the tube hides has no anchor.
    for (const away of Object.keys(inTubeOf(b))) {
      delete out[away];
    }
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
  if (b.burrow !== undefined) {
    const places = burrowPlaces(
      burrowMouth(b, bd),
      outAt(b.burrow),
      bd.radius,
      project(bd.cam, stationAt(bd, n).p)[1],
    );
    put("burrow", places.burrow);
    put("castings", places.castings);
    put("leaf", places.leaf);
  }
  // A part the view hides has no anchor (absentOf says where it shows).
  const drawn = drawnIn(b);
  for (const away of viewedOf(b).filter((p) => !drawn.has(p))) {
    delete out[away];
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
  if (b.close) {
    return MOUTH_BOX;
  }
  if (b.burrow !== undefined) {
    const box = BURROW_BOX as unknown as readonly [
      number,
      number,
      number,
      number,
    ];
    return b.facing === "left" ? mirrored(box) : box;
  }
  const { turn: _turn, ...rest } = b;
  const base: AnnelidBuild = {
    ...rest,
    // Any part of a meal has the box of the whole of it.
    ...(b.feed === undefined ? {} : { feed: 1 }),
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
    for (const state of b.feed === undefined ? moods : [STILL]) {
      extent({ ...base, state }, pts);
      if (b.feed !== undefined) {
        extent({ ...base, state, feed: 0 }, pts);
        const x = LENGTH / 2 + SKIN_BOX.past;
        pts.push([-x, -SKIN_BOX.deep], [x, 0]);
        break;
      }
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
  /** A leech's meal, from bitten, 0, to full, 1; left out, not feeding. */
  feed: z.number().min(0).max(1).optional(),
  /** A leech's mouth up close. */
  close: z.enum(["mouth"]).optional(),
  /** An earthworm in its burrow, 0 out over the ground to 1 drawn down; left out, none. */
  burrow: z.number().min(0).max(1).optional(),
  lives: z.enum(EARTHWORM_LIVES).optional(),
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
  [
    "feed",
    ["leech"],
    "fills a leech with blood as it drinks, and {a} drinks none",
  ],
  [
    "close",
    ["leech"],
    "draws a leech's three jaws in its front sucker, and {a} has none like them",
  ],
  [
    "burrow",
    ["earthworm"],
    "draws an earthworm in its burrow, drawing a leaf down from the ground, and {a} {burrow}",
  ],
  [
    "lives",
    ["earthworm"],
    "says whether an earthworm digs a deep burrow or lives in the litter at the surface, and {a} {burrow}",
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
    burrow: "",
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
    burrow: "lives in water and digs no burrow",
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
    burrow: "lives in a burrow in the mud, which is not drawn",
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
    burrow: "lies in a U-shaped burrow in the sand, which is not drawn",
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
    burrow: 'lives in a tube instead: give "tube"',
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
  if (p.close !== undefined || p.feed !== undefined) {
    const meal = p.feed === undefined ? "close" : "feed";
    const other =
      p.section !== "none"
        ? "section"
        : p.loop !== 0
          ? "loop"
          : p.mood !== "calm"
            ? "mood"
            : (p.raise ?? 0) !== 0
              ? "raise"
              : (p.shorten ?? 0) !== 0
                ? "shorten"
                : p.view === "above"
                  ? "view"
                  : undefined;
    if (other !== undefined) {
      throw new RenderError(
        meal === "close"
          ? `"close": "mouth" draws a leech's mouth from the skin's side and nothing else: leave "${other}" out`
          : `a leech feeds with both suckers holding the skin, seen from the side: leave "${other}" out with "feed"`,
        other,
      );
    }
  }
  if (p.burrow !== undefined) {
    if (form !== "earthworm") {
      throw new RenderError(
        `"burrow" draws an earthworm in its burrow, drawing a leaf down from the ground, and ${CALLED[form]} ${words.burrow}; leave "burrow" out, or give "form": "earthworm"`,
        "burrow",
      );
    }
    if (p.lives === "litter") {
      throw new RenderError(
        `"burrow" draws an earthworm that digs a deep burrow of its own, and this one lives in the leaf litter, compost and manure at the surface, as its "lives": "litter" says: leave "burrow" out`,
        "burrow",
      );
    }
    const other =
      p.section !== "none"
        ? "section"
        : p.crawl !== 0
          ? "crawl"
          : p.mood !== "calm"
            ? "mood"
            : (p.raise ?? 0) !== 0
              ? "raise"
              : (p.shorten ?? 0) !== 0
                ? "shorten"
                : p.view === "above"
                  ? "view"
                  : undefined;
    if (other !== undefined) {
      throw new RenderError(
        `an earthworm in its burrow is drawn from the side with the soil cut away, its tail down the burrow and its head out over the ground or drawn in after it, as "burrow" says: leave "${other}" out with "burrow"`,
        other,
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
    ...(p.feed === undefined ? {} : { feed: p.feed }),
    close: p.close !== undefined,
    ...(p.burrow === undefined ? {} : { burrow: p.burrow }),
    lives: p.lives ?? "burrow",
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

/** How open a fan worm's crown is, 0 drawn all the way in. */
const openOf = (b: AnnelidBuild): number =>
  1 - smoothstep(clamp(retreatOf(b) * 2.2));

export const Annelid = component({
  describe:
    'A segmented worm: an earthworm, a leech, a ragworm, a lugworm or a fan worm, a tube of segments between the lobe over its mouth (the prostomium) and the last round its anus (the pygidium). Built from its parts, from the side or straight above ("view": "above"): asset names a species, as scene_library {"assets": "…"} finds them; props beside it change its build. form: earthworm (four pairs of setae to a segment, a saddle a third of the way back), leech (33 segments ringed by annuli, a sucker at each end), ragworm (a parapodium either side of every segment, a head with eyes, palps and cirri), lugworm (a thick trunk with bristles and gills, a thin tail) or fanworm (a crown of feathery radioles; in its tube unless "tube": false). segments counts them; an earthworm takes clitellum and tubercles (first and last segment, [32, 37]), prostomium (tanylobic or epilobic) and bands; a leech eyes (pairs), stripes and spots; a lugworm chaetigers, gills (which of them carry gills) and annuli; a fan worm thorax, radioles (in each of two fans) and tube. feed: 0 to 1, a leech\'s meal, from the bite to full, its crop filling and its body swelling; close: "mouth" draws its three jaws. burrow: 0 to 1, an earthworm in its deep burrow with the soil cut away, from its front end stretched out over the ground seizing a fallen leaf by the tip, its tail held in the burrow, to drawn down with the leaf after it, the leaf\'s stalk left standing from the mouth among its castings; lives: "litter" for one that lives in leaf litter and compost at the surface and digs no such burrow. section: "across" cuts through one segment ("cut" picks it), its wall\'s muscles, its coelom, gut, vessels, nerve cord and nephridia, drawn large, for an earthworm, a leech or a ragworm; "along" cuts the front of an earthworm or a ragworm down its midline, to segment "cut", showing its septa, its gut by region, its hearts, brain and nerve cord. The number of segments and the body\'s length never change as it moves; a segment drawn longer is drawn thinner. proportions: width (its widest diameter over its length), depth (back to belly over width), tail (an earthworm\'s, flattened), trunk (a lugworm\'s tail\'s share of its length), parapodia, cirri, sucker and gills (over the width), crown and tube (a fan worm\'s, over its length). color, bellyColor, headColor, tailColor, clitellumColor, markColor, vesselColor, gillColor, chaetaeColor, crownColor, bandColor, tubeColor. mood: an earthworm\'s calm, probing or contracted; a leech\'s calm, questing or contracted; a ragworm\'s calm, swimming or feeding; a lugworm\'s calm, feeding or contracted; a fan worm\'s calm or withdrawn; or drive shorten, raise, evert, withdraw and wave (0 to 1), each winning over the mood. Counts, each at rest on whole numbers, animated from 0 to 3 for three: crawl (an earthworm: a wave of contraction runs back, each segment drawn long and thin, then short and thick and anchored by its setae, and the worm moves on), loop (a leech arches, bringing its hind sucker up to its front, then reaches on), swim (a ragworm: a wave runs forward along it, its parapodia paddling), irrigate (a lugworm pumps water with waves from tail to head), retract (a fan worm snaps its crown into its tube and slowly opens it again). Anchors: head, mouth, tail, clitellum, sucker, gills, parapodium, crown, tube (the head and crown of a fan worm only while out of it); in its burrow, burrow, castings, leaf; cut across, wall, gut, nerveCord. Keyed parts: body, prostomium, peristomium, pygidium, mouth, anus, segments, annuli, belly, dorsum, tail, bands, stripes, spots, clitellum, tubercles, setae, parapodia, chaetae, palps, antennae, cirri, analCirri, eyes, dorsalVessel, pharynx, jaws, proboscis, gills, head, anteriorSucker, posteriorSucker, radioles, collar, thorax, abdomen, tube; in its burrow, soil, burrow, castings, leaf; cut open, cuticle, epidermis, circularMuscle, longitudinalMuscle, obliqueMuscle, coelom, peritoneum, septa, intestine, typhlosole, chloragogen, crop, gizzard, esophagus, buccalCavity, calciferousGlands, ventralVessel, subneuralVessel, hearts, nerveCord, brain, nephridia, botryoidal, channels, dorsoventralMuscle, aciculae.',
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawAnnelid(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => annelidAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => annelidBounds(buildOf(p)),
});
