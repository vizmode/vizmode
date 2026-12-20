/**
 * Serpent: a snake, composed from its body plan rather than named by
 * species, for stories about how snakes move, hunt, warn and strike: a
 * rattlesnake's rattle, a cobra's hood, a python's coils.
 *
 * A limbless body is one long tube, so it is drawn as one (tube.ts): a
 * spine of stations in space, each with a cross-section, seen from the
 * side and a little above ("side") or straight down ("above"). Its
 * shape is a heading and a pitch along its length: the S it lies in, the
 * coil it gathers into, the forebody it rears. Its head is the tube's
 * front, narrow, triangular (a viper's broad jowls on a slender neck) or
 * hooded (a cobra's, its neck spreading into a hood); its lower jaw drops
 * about its hinge, and its forked tongue flicks.
 *
 * Crawling is counted, as Quadruped counts strides: `crawl` runs waves
 * along the body, lateral undulation, each wave passing from neck to
 * tail while the head holds its line, at rest on whole numbers. The
 * markings (bands, diamonds, blotches, stripes) lie on the tube's
 * surface, so they bend with it and show in either view.
 *
 * Four numbers carry its moods, so a param can move between them: rear
 * (the forebody raised, an S-curved neck or a cobra's upright column),
 * coil (the body gathered under it), strike (the forebody shot forward,
 * mouth agape) and spread (the hood). A mood names a mix of them.
 */

import {
  apart,
  inkOn,
  isDark,
  mirrored,
  painted,
  silhouette,
  toned,
} from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import {
  circle,
  curve,
  ellipse,
  group,
  mix,
  named,
  path,
  polygon as exactly,
} from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { suggest } from "./suggest.ts";
import type {
  Camera,
  Drawn,
  Piece,
  SegmentStyle,
  Station,
  V3,
  View,
} from "./tube.ts";
import { lerp3, piecesBetween, profile, runOutline, strip } from "./tube.ts";
import {
  VIEWS,
  add3,
  cameraOf,
  depthOf,
  drawOrder,
  drawSegments,
  drawsPart,
  facingAngle,
  facingAt,
  framed,
  heading3,
  norm3,
  project,
  rotate3,
  scale3,
  sub3,
  surface,
  tonerOf,
} from "./tube.ts";
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";

const DARK = "#17120f";
const SCLERA = "#fbfaf7";
const GAPE = "#d58a95";
const FANG = "#f4f1e8";
const KERATIN = "#cdbb98";
/** A rattle's segments. */
const PREY = "#8d8378";
const PREY_SKIN = "#d9a3a0";
const VENOM = "#e6c34a";
const RATTLE = 7;
const PEN = 0.016;
/** How far an outline may stray from its sampled points, a thousandth of the length (LENGTH): a third of a pixel on a snake 330 px long (#240). */
const TOL = 0.004;

/**
 * A polygon through the points the eye can tell apart: those more than
 * TOL off the chord between the points kept beside them. A count that
 * moves the body draws what it moves anew each frame (#240).
 */
const polygon = (
  pts: readonly Vec[],
  opts?: Parameters<typeof exactly>[1],
): ReturnType<typeof exactly> => exactly(P.simplifiedLoop(pts, TOL), opts);

// ----- The build ------------------------------------------------------------

export const SERPENT_HEADS = ["narrow", "triangular", "hooded"] as const;
export const PUPILS = ["round", "slit"] as const;
export const PITS = ["none", "loreal", "labial"] as const;
export const SERPENT_MARKINGS = [
  "none",
  "bands",
  "diamonds",
  "blotches",
  "stripes",
] as const;
export const SERPENT_GAITS = ["undulate"] as const;

/** A mood: how far the forebody rears, the body coils, it strikes, the hood spreads. */
export interface SerpentFeeling {
  readonly rear: number;
  readonly coil: number;
  readonly strike: number;
  readonly spread: number;
  /** How far the tongue is out, between flicks. */
  readonly tongue: number;
  /** The tail's end raised, a rattle held up to sound. */
  readonly tail: number;
}

export const SERPENT_MOOD_TABLE: Readonly<Record<string, SerpentFeeling>> = {
  calm: { rear: 0, coil: 0, strike: 0, spread: 0, tongue: 0, tail: 0 },
  alert: { rear: 0.35, coil: 0, strike: 0, spread: 0.45, tongue: 1, tail: 0 },
  defensive: { rear: 1, coil: 1, strike: 0, spread: 1, tongue: 0, tail: 1 },
  striking: { rear: 1, coil: 1, strike: 1, spread: 0.6, tongue: 0, tail: 0.5 },
};

export const SERPENT_MOODS = Object.keys(SERPENT_MOOD_TABLE);

interface Proportions {
  readonly length: number;
  readonly girth: number;
  readonly head: number;
  readonly headWidth: number;
  readonly eye: number;
  readonly tail: number;
  readonly marks: number;
  readonly hood: number;
}

export interface SerpentColors {
  readonly skin: string;
  readonly belly: string;
  readonly accent: string;
  readonly fringe: string | null;
  readonly iris: string;
  readonly tongue: string;
  readonly eyeStripe: string | null;
  readonly tailBands: readonly [string, string] | null;
}

/** Everything the drawing needs, resolved. */
export interface SerpentBuild {
  readonly head: (typeof SERPENT_HEADS)[number];
  readonly pupil: (typeof PUPILS)[number];
  readonly pits: (typeof PITS)[number];
  readonly fangs: boolean;
  readonly rattle: boolean;
  readonly markings: (typeof SERPENT_MARKINGS)[number];
  readonly marks: number;
  readonly q: Proportions;
  readonly colors: SerpentColors;
  readonly outline?: string;
  readonly feeling: SerpentFeeling;
  readonly gait: (typeof SERPENT_GAITS)[number];
  readonly crawl: number;
  readonly flick: number;
  readonly buzz: number;
  readonly open: number | undefined;
  /** How far down a meal has gone, 0 none to 1 in the stomach. */
  readonly swallow?: number;
  /** The venom glands and their ducts drawn through the skin. */
  readonly glands?: boolean;
  readonly view: View;
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

/** The length, snout to tail tip, at proportions 1. */
const LENGTH = 4;
/** Stations along the head, and along the whole. */
const HEAD_STATIONS = 10;
const STATIONS = 92;
/** The angle round the head where the lips meet: below it, the lower jaw. */
const LIPS = 112;
/** The belly's scales, either side of the ventral midline. */
const BELLY = 118;

// ----- The shape ----------------------------------------------------------------

/** The neck reared in an S, head level, the loop of the neck forward under it. */
const S_NECK = profile([
  [0, 0],
  [0.12, 70],
  [0.4, 150],
  [0.68, 70],
  [0.9, 16],
  [1, 0],
]);
/** A cobra's forebody reared upright, head level, leaning back a little. */
const COLUMN = profile([
  [0, 0],
  [0.1, 84],
  [0.25, 97],
  [0.78, 97],
  [0.93, 38],
  [1, 0],
]);

/** Where things are along the body, as shares of its length. */
interface Plan {
  readonly L: number;
  readonly R: number;
  /** The head's share. */
  readonly hl: number;
  /** Where the tail begins (the vent). */
  readonly vent: number;
  /** How much of the forebody rears. */
  readonly raised: number;
  /** Each station's place along the body, 0 at the snout. */
  readonly s: readonly number[];
}

function planOf(b: SerpentBuild): Plan {
  const L = LENGTH * b.q.length;
  const R = 0.032 * L * b.q.girth;
  const hl = clamp(0.07 * b.q.head, 0.03, 0.14);
  const vent = 1 - clamp(0.15 * b.q.tail, 0.04, 0.4);
  const raised = b.head === "hooded" ? 0.38 : 0.3;
  const s: number[] = [];
  for (let k = 0; k <= HEAD_STATIONS; k++) {
    s.push((hl * k) / HEAD_STATIONS);
  }
  const rest = STATIONS - HEAD_STATIONS;
  for (let k = 1; k <= rest; k++) {
    s.push(hl + ((1 - hl) * k) / rest);
  }
  return { L, R, hl, vent, raised, s };
}

/** A rounded snout: the head's width closing to its tip over the first `over` of it. */
function snout(u: number, over: number): number {
  const k = clamp(u / over);
  return 0.18 + 0.82 * Math.sqrt(1 - (1 - k) * (1 - k));
}

/** The cross-section's half width at s, in R, before the hood. */
function widthAt(b: SerpentBuild, pl: Plan, s: number): number {
  const w = b.q.headWidth;
  if (s <= pl.hl) {
    const u = s / pl.hl;
    if (b.head === "triangular") {
      return (
        w *
        snout(u, 0.5) *
        profile([
          [0, 0.62],
          [0.3, 0.82],
          [0.84, 1.32],
          [1, 1.0],
        ])(u)
      );
    }
    return (
      w *
      snout(u, 0.45) *
      profile([
        [0, 0.7],
        [0.35, 0.86],
        [0.75, b.head === "hooded" ? 1.06 : 1.0],
        [1, 0.96],
      ])(u)
    );
  }
  // The neck: a viper's slender behind its jowls.
  const neck = b.head === "triangular" ? 0.56 : 0.84;
  const after = s - pl.hl;
  const into = profile([
    [0, b.head === "triangular" ? 0.95 * w : 0.9 * w],
    [0.025, neck],
    [0.12, 0.86],
    [0.3, 1],
  ])(after);
  if (s < pl.vent) {
    const k = (s - 0.45) / (pl.vent - 0.45);
    return s < 0.45 ? into : 1 - 0.24 * smoothstep(clamp(k));
  }
  const u = (s - pl.vent) / (1 - pl.vent);
  const tip = b.rattle ? 0.46 : 0.05;
  return lerp(0.76, tip, libm.pow(u, b.rattle ? 1.3 : 0.85));
}

/** The hood's spread at s: how much wider than the neck. */
function hoodAt(b: SerpentBuild, pl: Plan, s: number, spread: number): number {
  if (b.head !== "hooded" || spread <= 0) {
    return 0;
  }
  const a = pl.hl + 0.006;
  const z = pl.hl + 0.13 * b.q.hood;
  if (s <= a || s >= z) {
    return 0;
  }
  const u = (s - a) / (z - a);
  return spread * 2.3 * libm.pow(libm.sin(Math.PI * libm.pow(u, 0.75)), 0.9);
}

/** Where a meal is going down, along the body, and how far it has got. */
interface Meal {
  /** Its middle, as a share of the body's length: before the snout, under 0. */
  readonly at: number;
  /** Half its length, as a share of the body's. */
  readonly half: number;
  /** How thick it is, in the body's own radius. */
  readonly thick: number;
}

/** The stomach's place along the body: past the long throat. */
const STOMACH = 0.46;

/**
 * A meal at a share of its way down: head first through the mouth over
 * the first half, then along the throat to the stomach, where it stays,
 * a bulge that lengthens and lowers as it goes.
 */
function mealOf(b: SerpentBuild, pl: Plan): Meal | null {
  const t = clamp(b.swallow ?? 0);
  if (t === 0) {
    return null;
  }
  const thick = lerp(1.35, 1.25, t);
  // About two and a half times as long as it is thick, a rodent's body.
  const half = ((lerp(2.3, 2.9, t) * thick) / pl.L) * pl.R;
  const start = -0.92 * half;
  const inside = pl.hl + half;
  return {
    at:
      t < 0.5
        ? lerp(start, inside, smoothstep(t / 0.5))
        : lerp(inside, STOMACH, smoothstep((t - 0.5) / 0.5)),
    half,
    thick,
  };
}

/** How open the jaws are round a meal: wide as it goes through, then shut. */
function openRound(meal: Meal | null, pl: Plan): number {
  return meal === null
    ? 0
    : 0.8 * smoothstep(clamp((pl.hl * 1.1 + meal.half - meal.at) / pl.hl));
}

/** The meal's half thickness at s, in R, where it is: 0 off its ends. */
function mealAt(meal: Meal | null, s: number): number {
  if (meal === null) {
    return 0;
  }
  const u = (s - meal.at) / meal.half;
  return Math.abs(u) >= 1 ? 0 : meal.thick * Math.sqrt(1 - u * u);
}

/**
 * How much wider a meal stretches the body at s than it is, in R: the
 * skin drawn over its ends, so they slope.
 */
function stretchAt(meal: Meal | null, s: number, own: number): number {
  if (meal === null) {
    return 0;
  }
  const u = Math.abs(s - meal.at) / (meal.half * 1.5);
  return u >= 1
    ? 0
    : Math.max(0, meal.thick - own + 0.12) * smoothstep((1 - u) / 0.9);
}

/** What the moods and counts ask of the body, now. */
interface Motion {
  readonly rear: number;
  readonly coil: number;
  readonly strike: number;
  readonly spread: number;
  readonly tongue: number;
  /** Where the tongue's tines are in their flick, -1 to 1. */
  readonly lash: number;
  readonly tail: number;
  readonly open: number;
  /** The wave's phase. */
  readonly phase: number;
  /** The rattle's shake, -1 to 1. */
  readonly shake: number;
}

function motionOf(b: SerpentBuild): Motion {
  const f = b.feeling;
  const flick = cycle(b.flick).phase;
  const out = b.flick === 0 ? 0 : libm.sin(Math.PI * flick);
  const shake = b.buzz === 0 ? 0 : libm.sin(2 * Math.PI * cycle(b.buzz).phase);
  return {
    rear: f.rear,
    coil: f.coil,
    strike: f.strike,
    spread: f.spread,
    tongue: Math.max(f.tongue, out),
    lash: b.flick === 0 ? 0 : libm.sin(4 * Math.PI * flick),
    tail: f.tail,
    open: clamp(
      b.open ?? Math.max(f.strike, openRound(mealOf(b, planOf(b)), planOf(b))),
    ),
    phase: cycle(b.crawl).phase,
    shake,
  };
}

/** The spine: each station's place, and its cross-section. */
interface Spine {
  readonly pl: Plan;
  readonly st: Station[];
}

function spineOf(b: SerpentBuild, mo: Motion, cam: Camera): Spine {
  const pl = planOf(b);
  const { L, R, hl, s, raised } = pl;
  const n = s.length;
  // Headings and pitches along the body, from the head back.
  const yaw: number[] = [];
  const pitch: number[] = [];
  const d = 2.05 * R;
  const inner = 0.8 * d;
  const coilFrom = raised;
  const outer = Math.sqrt(inner * inner + (d * L * (1 - coilFrom)) / Math.PI);
  const stack = 1.1 * d;
  // The coil's heading at s, turning as a spiral widens outward.
  const coilYaw = (x: number): number => {
    if (x <= coilFrom) {
      return 0;
    }
    // The heading turned through from coilFrom to x: ∫ L / R(s) ds.
    const k = (d * L) / Math.PI;
    const r = Math.sqrt(inner * inner + k * (x - coilFrom));
    return -(((2 * L) / k) * (r - inner) * 180) / Math.PI;
  };
  const coilZ = (x: number): number => {
    if (x <= coilFrom) {
      return stack;
    }
    const r = Math.sqrt(inner * inner + ((d * L) / Math.PI) * (x - coilFrom));
    return stack * (1 - (r - inner) / (outer - inner));
  };
  const reared = b.head === "hooded" ? COLUMN : S_NECK;
  for (let i = 0; i < n; i++) {
    const x = s[i]!;
    // Lateral undulation: a wave from neck to tail, the head holding its
    // line, at rest on whole crawls.
    const amp =
      smoothstep(clamp((x - 0.02) / 0.3)) *
      (1 - 0.35 * smoothstep(clamp((x - 0.82) / 0.18)));
    const wave = 30 * amp * libm.sin(2 * Math.PI * (1.35 * x - mo.phase));
    // The forebody: reared, turned a little toward the viewer from the
    // side, so its S or its hood shows; or shot forward in a strike.
    // The head held level and straight; the neck behind it rears.
    const u = Math.max(0, (x - hl) / (raised - hl));
    // Seen from above, an upright column would show only its edge: it
    // leans forward there, its back and hood toward the viewer, as a
    // cobra seen from above and behind is.
    const lean = b.head === "hooded" && cam.sin > 0.9 ? 0.55 : 1;
    const lift = u < 1 ? mo.rear * lean * reared(u) : 0;
    const lunge = x < raised * 1.5 ? 8 * (1 - x / (raised * 1.5)) : 0;
    // A spread hood faces its threat, so it turns further.
    const toward =
      cam.sin < 0.9 && u < 1
        ? -(12 + 22 * mo.spread) * mo.rear * (1 - mo.strike)
        : 0;
    let y = lerp(wave, x < coilFrom ? 0 : coilYaw(x), mo.coil) + toward;
    let p = lerp(lift, lunge, mo.strike);
    if (x < raised * 1.5) {
      y = lerp(y, 0, mo.strike * clamp(2 - x / raised, 0, 1));
    }
    // A coil is piled, its inner turns on its outer ones.
    if (x > coilFrom && i < n - 1) {
      const dz = coilZ(s[i + 1]!) - coilZ(x);
      const ds = (s[i + 1]! - x) * L;
      p += mo.coil * ((libm.atan2(-dz, ds) * 180) / Math.PI);
    }
    // The tail's end raised, the rattle held up; shaken.
    const end = smoothstep(clamp((x - 0.92) / 0.08));
    p -= 72 * mo.tail * end;
    y += 14 * mo.shake * end;
    yaw.push(y);
    pitch.push(p);
  }
  const pts: V3[] = [[0, 0, 0]];
  for (let i = 1; i < n; i++) {
    const dir = heading3(
      (yaw[i - 1]! + yaw[i]!) / 2,
      (pitch[i - 1]! + pitch[i]!) / 2,
    );
    pts.push(sub3(pts[i - 1]!, scale3(dir, (s[i]! - s[i - 1]!) * L)));
  }
  const rx: number[] = [];
  const ry: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = s[i]!;
    const w = widthAt(b, pl, x) * R;
    const h = hoodAt(b, pl, x, mo.spread);
    const flat = x <= hl ? lerp(0.58, 0.74, x / hl) : 0.86;
    // A meal stretches the skin over it, behind the head.
    const more =
      stretchAt(mealOf(b, pl), x, widthAt(b, pl, x)) *
      R *
      smoothstep(clamp((x - hl) / (0.8 * hl)));
    rx.push(w * (1 + h) + more);
    ry.push(w * flat * (1 - 0.3 * Math.min(1, h)) + more);
  }
  // The body's axis along x, its middle at the origin, its belly on the
  // ground; a coil keeps the head's heading instead.
  const body = pts.filter((_, i) => s[i]! > 0.3);
  const head = pts[0]!;
  const tail = body[body.length - 1]!;
  const axis = libm.atan2(head[1] - tail[1], head[0] - tail[0]);
  const turn = -(1 - mo.coil) * (1 - mo.rear * 0.6) * axis;
  const cx = body.reduce((a, p) => a + p[0], 0) / body.length;
  const cy = body.reduce((a, p) => a + p[1], 0) / body.length;
  const c = libm.cos(turn);
  const sn = libm.sin(turn);
  let placed: V3[] = pts.map((p): V3 => {
    const x = p[0] - cx;
    const y = p[1] - cy;
    return [x * c - y * sn, x * sn + y * c, p[2]];
  });
  const ground = Math.min(...placed.map((p, i) => p[2] - ry[i]!));
  placed = placed.map((p): V3 => [p[0], p[1], p[2] - ground]);
  const rest = s.findIndex((x) => x > 0.55);
  return { pl, st: framed(placed, rx, ry, rest) };
}

// ----- Markings -----------------------------------------------------------------

/** Where the markings run: from behind the head to the tail's tip, or its rings. */
function markedSpan(b: SerpentBuild, pl: Plan): readonly [number, number] {
  return [pl.hl + 0.04, b.colors.tailBands === null ? 0.985 : pl.vent];
}

/**
 * The skin's strips at a station, the pieces that run along the body:
 * the belly's scales, a dark skin's sheen, diamonds, blotches, stripes.
 * Which marking a strip belongs to goes by the segment's middle, `mid`,
 * so both ends of a segment name the same one.
 */
function stripsAt(b: SerpentBuild, pl: Plan, s: number, mid: number): Piece[] {
  const c = b.colors;
  const out: Piece[] = [strip("belly", "belly", c.belly, BELLY, 360 - BELLY)];
  if (isDark(c.skin)) {
    out.push(strip("sheen", "sheen", toned(c.skin, 0.07, -0.006), -34, 34));
  }
  const n = Math.max(1, b.marks);
  const [from, to] = markedSpan(b, pl);
  const u = (s - from) / (to - from);
  const um = (mid - from) / (to - from);
  const size = b.q.marks;
  const fringe = c.fringe;
  const pattern = (id: string, color: string, a: number, bb: number) =>
    out.push(strip("pattern", id, color, a, bb));
  if (um < 0 || um > 1) {
    return out;
  }
  const k = Math.floor(um * n);
  const f = u * n - k;
  if (b.markings === "diamonds") {
    // A chain of diamonds down the back, edged, touching tip to tip.
    const half = 62 * size * (1 - Math.abs(2 * f - 1));
    if (fringe !== null) {
      pattern(`edge${k}`, fringe, -half - 13, half + 13);
    }
    if (half > 1) {
      pattern(`diamond${k}`, c.accent, -half, half);
    }
  } else if (b.markings === "blotches") {
    // Blotches on the back and, between them, on each side.
    const blot = (g: number, center: number, wide: number, id: string) => {
      const e = 1 - libm.pow((g - 0.5) / (0.36 * size), 2);
      if (e <= 0) {
        return;
      }
      const half = wide * Math.sqrt(e);
      if (fringe !== null) {
        pattern(`${id}e`, fringe, center - half - 10, center + half + 10);
      }
      pattern(id, c.accent, center - half, center + half);
    };
    blot(f, 0, 48 * size, `back${k}`);
    const first = um * n - k < 0.5;
    const g = first ? f + 0.5 : f - 0.5;
    const kk = first ? k : k + 1;
    blot(g, 92, 26 * size, `left${kk}`);
    blot(g, -92, 26 * size, `right${kk}`);
  } else if (b.markings === "stripes") {
    // A stripe down the back and one low on each side, tapering in
    // behind the head.
    const w = 9 * size * smoothstep(clamp((s - from) / 0.05));
    pattern("stripe", c.accent, -w, w);
    pattern("stripeL", c.accent, 86 - w, 86 + w);
    pattern("stripeR", c.accent, -86 - w, -86 + w);
  }
  return out;
}

/**
 * The pieces that cross the body on the segment from s0 to s1: bands,
 * each a chevron pointing to the head, and a tail's rings. Each is drawn
 * where it lies along the body, past the segment's ends where it runs
 * on, so the segment drawn clips it and the one behind carries on.
 */
function bandsIn(b: SerpentBuild, pl: Plan, s0: number, s1: number): Piece[] {
  const c = b.colors;
  const out: Piece[] = [];
  const t = (s: number): number => (s - s0) / (s1 - s0);
  const cross = (
    id: string,
    color: string,
    lo: number,
    hi: number,
    slant: number,
    reach: number,
  ) => {
    // Each side its own piece, a degree over the back so no seam shows.
    for (const sd of [1, -1] as const) {
      const a = -1;
      const z = reach;
      out.push({
        part: "pattern",
        id: `${id}${sd > 0 ? "L" : "R"}`,
        color,
        at: [
          [t(lo), sd * a],
          [t(lo + slant), sd * z],
          [t(hi + slant), sd * z],
          [t(hi), sd * a],
        ],
      });
    }
  };
  const n = Math.max(1, b.marks);
  const [from, to] = markedSpan(b, pl);
  const period = (to - from) / n;
  if (b.markings === "bands") {
    const w = 0.17 * period * b.q.marks;
    const slant = 0.3 * period;
    for (let k = 0; k < n; k++) {
      const m = from + (k + 0.5) * period;
      if (m + w + slant + 0.06 * period < s0 || m - w - 0.06 * period > s1) {
        continue;
      }
      if (c.fringe !== null) {
        const e = 0.06 * period;
        cross(`edge${k}`, c.fringe, m - w / 2 - e, m + w / 2 + e, slant, BELLY);
      }
      cross(`band${k}`, c.accent, m - w / 2, m + w / 2, slant, BELLY - 4);
    }
  }
  if (c.tailBands !== null) {
    // The tail ringed in two colors, as a diamondback's is.
    const rings = 9;
    const len = (1 - pl.vent) / rings;
    for (let k = 0; k < rings; k++) {
      const lo = pl.vent + k * len;
      if (lo > s1 || lo + len < s0) {
        continue;
      }
      cross(`ring${k}`, c.tailBands[k % 2]!, lo, lo + len, 0, 181);
    }
  }
  return out;
}

// ----- The head -----------------------------------------------------------------

/** Where a point on the head is: `u` from the snout back, `theta` round it. */
function headPoint(
  st: readonly Station[],
  u: number,
  theta: number,
  grow = 1,
): V3 {
  const k = clamp(u, 0, 1) * HEAD_STATIONS;
  const i = Math.min(HEAD_STATIONS - 1, Math.floor(k));
  const f = k - i;
  const a = surface(st[i]!, theta, grow);
  const z = surface(st[i + 1]!, theta, grow);
  return [lerp(a[0], z[0], f), lerp(a[1], z[1], f), lerp(a[2], z[2], f)];
}

/** The head's stations with the lower jaw dropped `gape` degrees about its hinge. */
function jawStations(st: readonly Station[], gape: number): Station[] {
  const corner = Math.round(0.78 * HEAD_STATIONS);
  const hinge = surface(st[corner]!, 180, 0.2);
  const axis = st[corner]!.l;
  return st.slice(0, corner + 1).map((x) => ({
    ...x,
    p: add3(hinge, rotate3(sub3(x.p, hinge), axis, gape)),
    t: rotate3(x.t, axis, gape),
    u: rotate3(x.u, axis, gape),
    l: x.l,
  }));
}

/**
 * A rodent going down head first: what is outside the mouth, and between
 * the lips as far as the corner of the jaw, behind which it is hidden.
 */
function preyAt(
  b: SerpentBuild,
  sp: Spine,
  jaw: readonly Station[],
  side: -1 | 1,
  cam: Camera,
  t: Toner,
  k: number,
): Element | null {
  const { L, R } = sp.pl;
  const meal = mealOf(b, sp.pl);
  if (meal === null || meal.at - meal.half > 0) {
    return null;
  }
  const st = sp.st;
  const front = st[0]!;
  const lip = surface(front, side * LIPS);
  const chin = surface(jaw[0]!, side * LIPS);
  const between = lerp3(lip, chin, 0.5);
  const room = 0.5 * Math.hypot(...sub3(lip, chin));
  const ahead = (s: number): V3 => add3(between, scale3(front.t, -s * L));
  const top: Vec[] = [];
  const bottom: Vec[] = [];
  const last = Math.min(meal.at + meal.half, 0);
  for (let i = 0; i <= 14; i++) {
    const s = lerp(meal.at - meal.half, last, i / 14);
    // It is squeezed between the lips where it goes in.
    const free = mealAt(meal, s) * R * 0.9;
    const h = lerp(Math.min(free, room), free, smoothstep((-s * L) / (2 * R)));
    top.push(project(cam, add3(ahead(s), scale3(front.u, h))));
    bottom.push(project(cam, add3(ahead(s), scale3(front.u, -h))));
  }
  if (last === 0) {
    for (let i = 0; i < jaw.length; i++) {
      top.push(project(cam, surface(st[i]!, side * LIPS)));
      bottom.push(project(cam, surface(jaw[i]!, side * LIPS)));
    }
  }
  const fur = t.tone(PREY, k);
  const rump = meal.at - 0.93 * meal.half;
  const tail = [0, 0.3, 0.62, 1].map((u) =>
    project(
      cam,
      add3(
        ahead(rump - 1.5 * meal.half * u),
        scale3(front.u, R * (0.25 - 1.5 * u * u)),
      ),
    ),
  );
  const foot = (s: number): Element => {
    const at = add3(ahead(s), scale3(front.u, -0.7 * mealAt(meal, s) * R));
    return path(
      P.polyline([
        project(cam, at),
        project(
          cam,
          add3(at, add3(scale3(front.t, 0.9 * R), scale3(front.u, -0.5 * R))),
        ),
      ]),
      {
        key: "preyFoot",
        color: t.tone(PREY_SKIN, k),
        width: 0.24 * R,
        cap: "round",
      },
    );
  };
  const seen = clamp((b.swallow ?? 0) / 0.04);
  return group({ key: "prey", ...(seen < 1 ? { opacity: seen } : {}) }, [
    path(P.smooth(tail), {
      key: "preyTail",
      color: t.tone(PREY_SKIN, k),
      width: 0.2 * R,
      cap: "round",
    }),
    ...(meal.at - 0.55 * meal.half < -0.01
      ? [foot(meal.at - 0.55 * meal.half)]
      : []),
    polygon([...top, ...bottom.reverse()], {
      key: "preyBody",
      fill: fur,
      stroke: null,
    }),
  ]);
}

/**
 * The venom gland behind the eye on the side that shows, and its duct
 * to the root of the fang, as if the skin were clear.
 */
function drawGlands(
  st: readonly Station[],
  cam: Camera,
  side: -1 | 1,
): Element[] {
  const at = (u: number, th: number): Vec =>
    project(cam, headPoint(st, u, side * th, 1.002));
  const bag: Vec[] = [
    at(0.5, 88),
    at(0.62, 74),
    at(0.82, 72),
    at(0.96, 84),
    at(0.9, 100),
    at(0.7, 103),
  ];
  return [
    path(P.smooth([at(0.54, 90), at(0.4, 97), at(0.26, 96), at(0.17, 104)]), {
      key: "venomDuct",
      color: VENOM,
      width: 0.13 * st[5]!.rx,
      cap: "round",
    }),
    path(P.smooth(bag, true), {
      key: "venomGland",
      fill: VENOM,
      stroke: toned(VENOM, -0.2),
      width: 0.05 * st[5]!.rx,
    }),
  ];
}

interface Toner {
  readonly tone: (color: string, k: number) => string;
}

function drawHead(
  b: SerpentBuild,
  cam: Camera,
  sp: Spine,
  mo: Motion,
  k: number,
  t: Toner,
): Element {
  const st = sp.st.slice(0, HEAD_STATIONS + 1);
  const c = b.colors;
  const skin = t.tone(c.skin, k);
  const ink = inkOn(skin);
  const gape = 62 * mo.open * (b.fangs ? 1.25 : 1);
  const jaw = jawStations(st, gape);
  const out: Element[] = [];
  // Which side of the head faces the viewer.
  const side = nearSide(cam, st);
  // Inside the mouth, behind the jaw and the head.
  if (mo.open > 0.02) {
    const upper = jaw.map((_, i) => project(cam, surface(st[i]!, side * LIPS)));
    const lower = jaw.map((x) => project(cam, surface(x, side * LIPS)));
    out.push(
      polygon([...upper, ...lower.slice().reverse()], {
        key: "gape",
        fill: GAPE,
        stroke: null,
      }),
    );
  }
  const prey = preyAt(b, sp, jaw, side, cam, t, k);
  if (prey !== null) {
    out.push(prey);
  }
  // The lower jaw, its underside the belly's color.
  out.push(
    group({ key: "jaw" }, [
      polygon(runOutline(cam, jaw, LIPS, 360 - LIPS), {
        key: "shape",
        fill: t.tone(c.belly, k),
        stroke: null,
      }),
    ]),
  );
  if (b.fangs && mo.open > 0.25) {
    // Fangs at the front of the upper jaw, swung down as it opens.
    const erect = clamp((mo.open - 0.25) / 0.5);
    const fangs: Element[] = [];
    for (const sd of [side]) {
      const root = headPoint(st, 0.16, sd * (LIPS - 4));
      const hu = st[2]!.u;
      const ht = st[2]!.t;
      const len = 0.85 * st[5]!.ry * erect;
      const tip = add3(root, add3(scale3(hu, -len), scale3(ht, -0.25 * len)));
      const r0 = project(cam, root);
      const r1 = project(cam, add3(root, scale3(ht, -0.22 * st[5]!.ry)));
      fangs.push(
        polygon([r0, r1, project(cam, tip)], {
          key: "fang",
          fill: FANG,
          stroke: null,
        }),
      );
    }
    out.push(group({ key: "fangs" }, fangs));
  }
  // The head above the lips, reaching a station into the neck so no
  // seam shows where they meet.
  const shape = runOutline(cam, sp.st.slice(0, HEAD_STATIONS + 2), -LIPS, LIPS);
  const headEls: Element[] = [
    polygon(shape, { key: "shape", ...painted(b.outline)(skin) }),
  ];
  // Its throat and chin below the lips, behind the jaw's hinge.
  const throat = runOutline(
    cam,
    st.slice(Math.round(0.78 * HEAD_STATIONS)),
    LIPS,
    360 - LIPS,
  );
  if (throat.length > 2) {
    headEls.push(
      polygon(throat, {
        key: "throat",
        fill: t.tone(c.belly, k),
        stroke: null,
      }),
    );
  }
  if (c.eyeStripe !== null) {
    // A stripe from the eye back to the angle of the jaw.
    const band = (w: number, color: string, key: string) => {
      const top: Vec[] = [];
      const bottom: Vec[] = [];
      for (let i = 0; i <= 10; i++) {
        const u = lerp(0.3, 1.0, i / 10);
        const center = side * lerp(74, 104, i / 10);
        if (
          facingAt(
            cam,
            st[Math.min(HEAD_STATIONS, Math.round(u * HEAD_STATIONS))]!,
            center,
          ) < 0.02
        ) {
          continue;
        }
        top.push(project(cam, headPoint(st, u, center - side * w)));
        bottom.push(project(cam, headPoint(st, u, center + side * w)));
      }
      if (top.length > 1) {
        headEls.push(
          polygon([...top, ...bottom.reverse()], {
            key,
            fill: t.tone(color, k),
            stroke: null,
          }),
        );
      }
    };
    if (c.fringe !== null) {
      band(17, c.fringe, "stripeEdge");
    }
    band(10, c.eyeStripe, "eyeStripe");
  }
  out.push(group({ key: "head" }, headEls));
  // The mouth's line, where the lips meet.
  const lips: Vec[] = [];
  for (let i = 0; i <= 8; i++) {
    lips.push(
      project(cam, headPoint(st, lerp(0.03, 0.78, i / 8), side * LIPS)),
    );
  }
  if (mouthShows(cam, st)) {
    out.push(
      group({ key: "mouth" }, [
        path(P.smooth(lips), {
          key: "lips",
          color: ink,
          width: 0,
          pen: PEN * 1.4,
          cap: "round",
        }),
      ]),
    );
  }
  // Nostril and pits.
  const dots: Element[] = [];
  for (const sd of [-1, 1] as const) {
    const at = (u: number, th: number, r: number, key: string) => {
      const f = facingAt(cam, st[Math.round(u * HEAD_STATIONS)]!, sd * th);
      if (f > 0.08) {
        dots.push(
          circle(r * Math.sqrt(f), {
            key: `${key}${sd > 0 ? "L" : "R"}`,
            at: project(cam, headPoint(st, u, sd * th)),
            fill: DARK,
            stroke: null,
          }),
        );
      }
    };
    const W = st[6]!.rx;
    at(0.07, 52, 0.07 * W, "nostril");
    if (b.pits === "loreal") {
      at(0.19, 86, 0.09 * W, "pit");
    } else if (b.pits === "labial") {
      for (let i = 0; i < 4; i++) {
        at(0.08 + 0.1 * i, LIPS - 8, 0.055 * W, `pit${i}`);
      }
    }
  }
  if (dots.length > 0) {
    out.push(group({ key: "nostrils" }, dots));
  }
  // The eyes.
  const eyes: Element[] = [];
  for (const sd of [-1, 1] as const) {
    const th = sd * 66;
    const i = Math.round(0.3 * HEAD_STATIONS);
    const f = facingAt(cam, st[i]!, th);
    if (f < 0.1) {
      continue;
    }
    const at = project(cam, headPoint(st, 0.3, th));
    const R = 0.27 * st[i]!.rx * b.q.eye;
    // The eye's short axis along the direction the surface turns away.
    const nrm = project(
      cam,
      add3(
        st[i]!.p,
        scale3(
          norm3(
            add3(
              scale3(st[i]!.l, libm.sin((th * Math.PI) / 180)),
              scale3(st[i]!.u, libm.cos((th * Math.PI) / 180)),
            ),
          ),
          1,
        ),
      ),
    );
    const c0 = project(cam, st[i]!.p);
    const ang = (libm.atan2(nrm[1] - c0[1], nrm[0] - c0[0]) * 180) / Math.PI;
    const squash = Math.max(0.35, Math.sqrt(f));
    const up = project(cam, add3(st[i]!.p, st[i]!.u));
    const upAng = (libm.atan2(up[1] - c0[1], up[0] - c0[0]) * 180) / Math.PI;
    // An iris as dark or as light as the head around it is ringed by
    // the scales round the eye in a tone apart, so the eye shows.
    const ring =
      isDark(c.iris) === isDark(skin)
        ? [
            ellipse(R * squash * 1.3, R * 1.3, {
              key: "ring",
              rotate: ang,
              fill: toned(skin, isDark(skin) ? 0.16 : -0.14),
              stroke: null,
            }),
          ]
        : [];
    const parts: Element[] = [
      ...ring,
      ellipse(R * squash, R, {
        key: "iris",
        rotate: ang,
        fill: apart(c.iris, DARK),
        stroke: inkOn(c.iris),
        width: 0,
        pen: PEN * 0.8,
      }),
      b.pupil === "slit"
        ? ellipse(R * 0.86, R * 0.2, {
            key: "pupil",
            rotate: upAng,
            fill: DARK,
            stroke: null,
          })
        : circle(R * 0.55, { key: "pupil", fill: DARK, stroke: null }),
      circle(R * 0.2, {
        key: "glint",
        at: [R * 0.28, R * 0.32],
        fill: SCLERA,
        stroke: null,
      }),
    ];
    if (b.head === "triangular") {
      // The scale over a viper's eye, a brow it looks out from under.
      const brow: Vec[] = [];
      for (let j = 0; j <= 6; j++) {
        brow.push(
          project(
            cam,
            headPoint(
              st,
              lerp(0.16, 0.46, j / 6),
              sd * lerp(48, 44, Math.abs(j / 3 - 1)),
            ),
          ),
        );
      }
      parts.push(
        path(P.smooth(brow), {
          key: "brow",
          at: [-at[0], -at[1]],
          color: toned(skin, -0.12),
          width: 0.32 * R,
          cap: "round",
        }),
      );
    }
    eyes.push(group({ key: sd > 0 ? "eyeFar" : "eye", at }, parts));
  }
  out.push(...eyes);
  if (b.glands === true) {
    out.push(...drawGlands(st, cam, side));
  }
  // The forked tongue, out of the notch at the front of the lips.
  if (mo.tongue > 0.02) {
    const root = headPoint(st, 0.02, 180, 0.4);
    const ht = st[1]!.t;
    const hu = st[1]!.u;
    const hl2 = st[1]!.l;
    const len = mo.tongue * 1.15 * (sp.pl.hl * sp.pl.L);
    const dir = norm3(add3(ht, scale3(hu, -0.12 + 0.25 * mo.lash)));
    const fork = add3(root, scale3(dir, len * 0.72));
    const tine = (sd: number): V3 =>
      add3(
        fork,
        scale3(
          norm3(
            add3(
              add3(dir, scale3(hl2, 0.5 * sd)),
              scale3(hu, 0.35 * sd + 0.3 * mo.lash),
            ),
          ),
          len * 0.34,
        ),
      );
    const w = 0.12 * st[5]!.rx;
    const stem = P.polyline([project(cam, root), project(cam, fork)]);
    const forked = P.polyline([
      project(cam, tine(1)),
      project(cam, fork),
      project(cam, tine(-1)),
    ]);
    const lines = (color: string, k: number, tag: string): Element[] => [
      path(stem, { key: `stem${tag}`, color, width: w * k, cap: "round" }),
      path(forked, {
        key: `fork${tag}`,
        color,
        width: w * 0.7 * k,
        cap: "round",
        join: "round",
      }),
    ];
    // A black tongue, a king cobra's, edged lighter so it shows on a dark
    // ground as on a light one.
    const edge = isDark(c.tongue)
      ? lines(toned(c.tongue, 0.3), 2.2, "Edge")
      : [];
    out.push(group({ key: "tongue" }, [...edge, ...lines(c.tongue, 1, "")]));
  }
  return group({ key: "skull" }, out);
}

// ----- The rattle ---------------------------------------------------------------

function rattleStations(sp: Spine): Station[] {
  const end = sp.st[sp.st.length - 1]!;
  // Seven segments of keratin, each a little narrower, flattened side to
  // side: shorter than the body is thick.
  const len = 1.3 * sp.pl.R;
  const out: Station[] = [];
  const n = 28;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const lobe =
      0.8 + 0.2 * Math.abs(libm.sin(Math.PI * RATTLE * u + Math.PI / 2));
    const taper = 1 - 0.3 * u;
    const close = i === n ? 0.45 : 1;
    out.push({
      ...end,
      p: sub3(end.p, scale3(end.t, len * u)),
      rx: end.rx * 0.62 * lobe * taper * close,
      ry: end.ry * 1.05 * lobe * taper * close,
    });
  }
  return out;
}

function drawRattle(
  cam: Camera,
  sp: Spine,
  tone: (c: string, k: number) => string,
  k: number,
): Element {
  const rs = rattleStations(sp);
  const fill = tone(KERATIN, k);
  const els: Element[] = [
    polygon(runOutline(cam, rs, -180, 180), {
      key: "shape",
      fill,
      stroke: null,
    }),
  ];
  for (let i = 1; i < RATTLE; i++) {
    const at = rs[Math.round((i / RATTLE) * (rs.length - 1))]!;
    const v = facingAngle(cam, at);
    els.push(
      path(
        P.polyline([
          project(cam, surface(at, v - 88)),
          project(cam, surface(at, v + 88)),
        ]),
        {
          key: `ring${i}`,
          color: toned(fill, -0.2),
          width: 0,
          pen: PEN,
          cap: "round",
        },
      ),
    );
  }
  return group({ key: "rattle" }, els);
}

/** Lines either side of a rattle sounding, as a still shows a buzz. */
function drawBuzz(cam: Camera, sp: Spine, amount: number): Element {
  const rs = rattleStations(sp);
  const tip = project(cam, rs[rs.length - 1]!.p);
  const base = project(cam, rs[0]!.p);
  const dx = tip[0] - base[0];
  const dy = tip[1] - base[1];
  const l = Math.hypot(dx, dy) || 1;
  const along: Vec = [dx / l, dy / l];
  const across: Vec = [-along[1], along[0]];
  const out: Element[] = [];
  // Short arcs either side of its end, which shakes fastest.
  const end: Vec = [base[0] + dx * 0.8, base[1] + dy * 0.8];
  for (const sd of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const r = (0.42 + 0.22 * i) * l;
      const mid: Vec = [
        end[0] + across[0] * sd * r,
        end[1] + across[1] * sd * r,
      ];
      const half = 0.3 * l * (1 - 0.15 * i);
      out.push(
        curve(
          [
            [
              mid[0] - along[0] * half - across[0] * sd * 0.1 * l,
              mid[1] - along[1] * half - across[1] * sd * 0.1 * l,
            ],
            mid,
            [
              mid[0] + along[0] * half - across[0] * sd * 0.1 * l,
              mid[1] + along[1] * half - across[1] * sd * 0.1 * l,
            ],
          ],
          {
            key: `${sd > 0 ? "L" : "R"}${i}`,
            color: "#b9ad97",
            width: 0,
            pen: PEN * 2,
            cap: "round",
            opacity: 0.8 * amount,
          },
        ),
      );
    }
  }
  return group({ key: "buzz" }, out);
}

// ----- Drawing ------------------------------------------------------------------

function solve(b: SerpentBuild) {
  const cam = cameraOf(b.view);
  const mo = motionOf(b);
  const sp = spineOf(b, mo, cam);
  return { cam, mo, sp };
}

/** How near a point is, as a tone step: -1 a step into shade, 1 into light. */
function toneAt(cam: Camera, sp: Spine, p: V3): number {
  const ground = depthOf(cam, [0, 0, sp.pl.R]);
  return clamp((depthOf(cam, p) - ground) / (0.16 * sp.pl.L), -1, 1);
}

/** Each segment's part, skin and pieces, segment j from station j to j + 1. */
function stylesOf(b: SerpentBuild, cam: Camera, sp: Spine): SegmentStyle[] {
  const { st, pl } = sp;
  const styles: SegmentStyle[] = [];
  for (let j = 0; j < st.length - 1; j++) {
    const s = (pl.s[j]! + pl.s[j + 1]!) / 2;
    const hood =
      b.head === "hooded" && s > pl.hl && s < pl.hl + 0.13 * b.q.hood;
    styles.push({
      part: hood ? "hood" : s >= pl.vent ? "tail" : "body",
      skin: b.colors.skin,
      pieces: [
        ...piecesBetween(
          stripsAt(b, pl, pl.s[j]!, s),
          stripsAt(b, pl, pl.s[j + 1]!, s),
        ),
        ...bandsIn(b, pl, pl.s[j]!, pl.s[j + 1]!),
      ],
      tone: toneAt(cam, sp, st[j]!.p),
    });
  }
  return styles;
}

/** The side of the head the camera sees, -1 or 1. */
function nearSide(cam: Camera, st: readonly Station[]): -1 | 1 {
  return facingAt(cam, st[4]!, -90) >= facingAt(cam, st[4]!, 90) ? -1 : 1;
}

/** Whether the mouth's line is drawn: the lips on the near side face the camera. */
function mouthShows(cam: Camera, st: readonly Station[]): boolean {
  return facingAt(cam, st[4]!, nearSide(cam, st) * LIPS) > -0.2;
}

/** The parts the view may hide. */
const VIEWED = ["mouth", "belly"];

/**
 * Which of the parts the view may hide the drawing draws, by its own
 * tests: the mouth's line, and the belly's scales on the body behind
 * the head, as drawSerpent draws them.
 */
function drawnIn(b: SerpentBuild): Set<string> {
  const { cam, sp } = solve(b);
  const out = new Set<string>();
  if (mouthShows(cam, sp.st)) {
    out.add("mouth");
  }
  const body: number[] = [];
  for (let j = HEAD_STATIONS; j < sp.st.length - 1; j++) {
    body.push(j);
  }
  if (drawsPart(cam, sp.st, stylesOf(b, cam, sp), body, "belly")) {
    out.add("belly");
  }
  return out;
}

export function drawSerpent(b: SerpentBuild, rootKey = "serpent"): Element[] {
  const { cam, mo, sp } = solve(b);
  const { st, pl } = sp;
  const tone = tonerOf();
  const n = st.length;
  const items: Drawn[] = [];
  const which: (number | "head" | "rattle")[] = [];
  for (let j = HEAD_STATIONS; j < n - 1; j++) {
    const a = st[j]!;
    const z = st[j + 1]!;
    items.push({
      index: n - j,
      a: project(cam, a.p),
      b: project(cam, z.p),
      r: Math.max(a.rx, a.ry, z.rx, z.ry),
      da: depthOf(cam, a.p),
      db: depthOf(cam, z.p),
      at: pl.s[j]! * pl.L,
      reach:
        3 * pl.R +
        (pl.s[j + 1]! - pl.s[j]!) * pl.L +
        Math.max(a.rx, a.ry) * 1.5,
    });
    which.push(j);
  }
  const front = st[0]!;
  const back = st[HEAD_STATIONS]!;
  items.push({
    index: n + 1,
    a: project(cam, front.p),
    b: project(cam, back.p),
    r: Math.max(
      ...st.slice(0, HEAD_STATIONS + 1).map((x) => Math.max(x.rx, x.ry)),
    ),
    da: depthOf(cam, front.p),
    db: depthOf(cam, back.p),
    at: 0,
    reach: pl.hl * pl.L + 4 * pl.R + pl.R * 2.4 * b.q.hood,
  });
  which.push("head");
  if (b.rattle) {
    const rs = rattleStations(sp);
    items.push({
      index: 0,
      a: project(cam, rs[0]!.p),
      b: project(cam, rs[rs.length - 1]!.p),
      r: rs[0]!.rx,
      da: depthOf(cam, rs[0]!.p),
      db: depthOf(cam, rs[rs.length - 1]!.p),
      at: pl.L * 1.02,
      reach: 4 * pl.R,
    });
    which.push("rattle");
  }
  const { order, over } = drawOrder(items);
  const styles = stylesOf(b, cam, sp);
  const segOrder = order
    .map((i) => which[i])
    .filter((w): w is number => typeof w === "number");
  const under = new Map<number, number[]>();
  for (const [i, list] of over) {
    const w = which[i];
    if (typeof w === "number") {
      under.set(
        w,
        list
          .map((x) => which[x])
          .filter((x): x is number => typeof x === "number"),
      );
    }
  }
  const segs = drawSegments(cam, st, styles, segOrder, under, tone, b.outline, {
    tol: TOL,
  });
  const out: Element[] = [];
  for (const i of order) {
    const w = which[i]!;
    if (w === "head") {
      out.push(drawHead(b, cam, sp, mo, toneAt(cam, sp, st[4]!.p), { tone }));
    } else if (w === "rattle") {
      out.push(drawRattle(cam, sp, tone, toneAt(cam, sp, st[n - 1]!.p)));
    } else {
      out.push(segs.get(w)!);
    }
  }
  if (b.rattle && (mo.tail > 0.5 || mo.shake !== 0)) {
    out.push(drawBuzz(cam, sp, Math.max(mo.tail, Math.abs(mo.shake))));
  }
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

function turnedX(turn: NonNullable<SerpentBuild["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

/** The body's middle at a share of its length, on ahead of the snout under 0. */
function alongBody(sp: Spine, s: number): V3 {
  const { pl, st } = sp;
  if (s <= 0) {
    return add3(st[0]!.p, scale3(st[0]!.t, -s * pl.L));
  }
  const i = Math.max(
    1,
    pl.s.findIndex((x) => x >= s),
  );
  const a = st[i - 1]!.p;
  const z = st[i]!.p;
  const k = clamp((s - pl.s[i - 1]!) / (pl.s[i]! - pl.s[i - 1]!));
  return [lerp(a[0], z[0], k), lerp(a[1], z[1], k), lerp(a[2], z[2], k)];
}

/** The points a lesson points at, facing as the build faces. */
export function serpentAnchors(b: SerpentBuild): Record<string, Vec> {
  const { cam, mo, sp } = solve(b);
  const { st, pl } = sp;
  const head = st.slice(0, HEAD_STATIONS + 1);
  const mid = st[Math.round(STATIONS * 0.5)]!;
  const last = b.rattle ? rattleStations(sp).at(-1)! : st[st.length - 1]!;
  const tongueLen = mo.tongue * 1.15 * pl.hl * pl.L;
  // The mouth is on the lips' line on the side the camera sees, as
  // drawn: the far side's lips project onto the top of the head.
  const side = nearSide(cam, st);
  const out: Record<string, Vec> = {
    nose: project(cam, st[0]!.p),
    mouth: project(cam, headPoint(head, 0.35, side * LIPS)),
    eye: project(cam, headPoint(head, 0.3, -66)),
    head: project(cam, headPoint(head, 0.5, 0)),
    tongue: project(cam, add3(st[0]!.p, scale3(st[1]!.t, tongueLen))),
    neck: project(cam, st[HEAD_STATIONS + 4]!.p),
    belly: project(cam, surface(mid, 180)),
    tail: project(cam, last.p),
    meal: project(cam, alongBody(sp, mealOf(b, pl)?.at ?? 0)),
  };
  // A part not drawn now has no anchor (absentOf says when it shows).
  const drawn = drawnIn(b);
  for (const away of [
    ...Object.keys(momentAbsent(b)),
    ...VIEWED.filter((p) => !drawn.has(p)),
  ]) {
    delete out[away];
  }
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return Object.fromEntries(
    Object.entries(out).map(([k, v]) => {
      const fx = flip * v[0] * q;
      return [
        k,
        [b.turn === undefined ? fx : fx + turnedX(b.turn, 0), v[1]] as Vec,
      ];
    }),
  );
}

/**
 * The layout box: the body calm and at rest, and reared, so it holds
 * the animal in any mood and never moves when the mood changes.
 */
export function serpentBounds(
  b: SerpentBuild,
): readonly [number, number, number, number] {
  const pts: Vec[] = [];
  for (const feeling of [
    SERPENT_MOOD_TABLE.calm!,
    SERPENT_MOOD_TABLE.defensive!,
  ]) {
    const r = solve({ ...b, feeling, crawl: 0, flick: 0, buzz: 0, open: 0 });
    for (const x of r.sp.st) {
      const c = project(r.cam, x.p);
      const R = Math.max(x.rx, x.ry);
      pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
    }
  }
  const pad = 0.04;
  const box: [number, number, number, number] = [
    Math.min(...pts.map((p) => p[0])) - pad,
    Math.min(...pts.map((p) => p[1])) - pad,
    Math.max(...pts.map((p) => p[0])) + pad,
    Math.max(...pts.map((p) => p[1])) + pad,
  ];
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props ----------------------------------------------------------------

const proportions = z
  .object({
    length: z.number().positive().max(3).default(1),
    girth: z.number().positive().max(3).default(1),
    head: z.number().positive().max(3).default(1),
    headWidth: z.number().positive().max(3).default(1),
    eye: z.number().positive().max(3).default(1),
    tail: z.number().positive().max(3).default(1),
    marks: z.number().positive().max(3).default(1),
    hood: z.number().positive().max(2).default(1),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  head: z.enum(SERPENT_HEADS).default("narrow"),
  pupil: z.enum(PUPILS).default("round"),
  pits: z.enum(PITS).default("none"),
  fangs: z.boolean().default(false),
  rattle: z.boolean().default(false),
  markings: z.enum(SERPENT_MARKINGS).default("none"),
  marks: z.number().int().min(1).max(60).optional(),
  proportions,
  color: z.string().default("#7d7a4e"),
  belly: z.string().optional(),
  accent: z.string().optional(),
  fringe: z.string().optional(),
  iris: z.string().optional(),
  tongue: z.union([z.string(), z.number()]).optional(),
  eyeStripe: z.string().optional(),
  tailBands: z.tuple([z.string(), z.string()]).optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  rear: z.number().optional(),
  coil: z.number().optional(),
  strike: z.number().optional(),
  spread: z.number().optional(),
  gait: z.enum(SERPENT_GAITS).default("undulate"),
  crawl: z.number().default(0),
  flick: z.number().default(0),
  buzz: z.number().default(0),
  mouth: z.number().optional(),
  /** How far down a meal has gone, 0 none to 1 in the stomach. */
  swallow: z.number().min(0).max(1).default(0),
  /** The venom glands and their ducts, drawn through the skin. */
  glands: z.boolean().default(false),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const MARKS = { bands: 12, diamonds: 13, blotches: 9, stripes: 1 } as const;

function serpentFeeling(p: Props): SerpentFeeling {
  const m = SERPENT_MOOD_TABLE[p.mood];
  if (m === undefined || !SERPENT_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, SERPENT_MOODS)}; a Serpent's moods are ${SERPENT_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    rear: clamp(p.rear ?? m.rear),
    coil: clamp(p.coil ?? m.coil),
    strike: clamp(p.strike ?? m.strike),
    spread: clamp(p.spread ?? m.spread),
    tongue: clamp(typeof p.tongue === "number" ? p.tongue : m.tongue),
    tail: m.tail,
  };
}

function buildOf(p: Props): SerpentBuild {
  if (p.marks !== undefined && p.markings === "none") {
    throw new RenderError(
      `"marks" counts bands, diamonds or blotches, and this snake has none: give "markings" too, such as {"markings": "bands", "marks": ${p.marks}}`,
      "marks",
    );
  }
  if (p.spread !== undefined && p.head !== "hooded") {
    throw new RenderError(
      `"spread" opens a cobra's hood, and this snake's head is "${p.head}": give "head": "hooded", or leave "spread" out`,
      "spread",
    );
  }
  if (p.buzz !== 0 && !p.rattle) {
    throw new RenderError(
      `"buzz" counts shakes of a rattle, and this snake has none: give "rattle": true, or leave "buzz" out`,
      "buzz",
    );
  }
  if (p.glands && !p.fangs) {
    throw new RenderError(
      `"glands" shows the venom glands behind the fangs, and this snake has no fangs: name a venomous species, give "fangs": true, or leave "glands" out`,
      "glands",
    );
  }
  if (p.swallow !== 0 && (p.mood === "defensive" || p.mood === "striking")) {
    throw new RenderError(
      `a snake swallows stretched out, not ${p.mood === "striking" ? "in a strike" : "coiled"}: leave "mood" out while "swallow" is over 0`,
      "swallow",
    );
  }
  const skin = named(p.color, {});
  return {
    head: p.head,
    pupil: p.pupil,
    pits: p.pits,
    fangs: p.fangs,
    rattle: p.rattle,
    markings: p.markings,
    marks: p.marks ?? (p.markings === "none" ? 0 : MARKS[p.markings]),
    q: p.proportions,
    colors: {
      skin,
      belly:
        p.belly === undefined ? mix(skin, "#efe8d2", 0.55) : named(p.belly, {}),
      accent: p.accent === undefined ? toned(skin, -0.25) : named(p.accent, {}),
      fringe: p.fringe === undefined ? null : named(p.fringe, {}),
      iris: p.iris === undefined ? "#c9a64a" : named(p.iris, {}),
      tongue: typeof p.tongue === "string" ? named(p.tongue, {}) : "#c8323c",
      eyeStripe: p.eyeStripe === undefined ? null : named(p.eyeStripe, {}),
      tailBands:
        p.tailBands === undefined
          ? null
          : [named(p.tailBands[0], {}), named(p.tailBands[1], {})],
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling: serpentFeeling(p),
    gait: p.gait,
    crawl: p.crawl,
    flick: p.flick,
    buzz: p.buzz,
    open: p.mouth,
    ...(p.swallow === 0 ? {} : { swallow: p.swallow }),
    ...(p.glands ? { glands: true } : {}),
    view: p.view,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): SerpentBuild {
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
  const about = middle(serpentBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(serpentBounds(b)) },
  };
}

/**
 * The parts the snake draws at other moments but not now, each with
 * when it shows. The tongue is drawn only while it is out, alert or
 * flicked; the fangs, folded back against the roof of the mouth, only
 * once the mouth opens past a quarter, swinging down as it opens.
 */
function absentOf(b: SerpentBuild): Record<string, string> {
  return unseenIn(
    VIEWED,
    b.view,
    VIEWS,
    (view) => drawnIn({ ...b, view }),
    momentAbsent(b),
  );
}

/** The parts drawn only at other moments, each with when it shows. */
function momentAbsent(b: SerpentBuild): Record<string, string> {
  const mo = motionOf(b);
  const out: Record<string, string> = {};
  if (mo.tongue <= 0.02) {
    out["tongue"] =
      b.flick !== 0
        ? `a snake's tongue is out over each count of "flick" and in on whole counts, and flick is ${Math.round(b.flick * 100) / 100} here`
        : `a snake's tongue is drawn while it is out: count flicks with "flick", or give "mood": "alert"`;
  }
  if (b.swallow === undefined) {
    out["meal"] =
      `a meal is in the snake while "swallow" is over 0: 0.25 has it half in the mouth, 1 in the stomach`;
  }
  if (!b.fangs) {
    out["fangs"] =
      `this snake is drawn without fangs; a viper's or a cobra's are drawn with "fangs": true`;
  } else if (mo.open <= 0.25) {
    out["fangs"] =
      `the fangs fold back against the roof of the mouth and swing down once it opens past a quarter: give "mood": "striking", or "mouth" over 0.25`;
  }
  return out;
}

export const Serpent = component({
  describe:
    "A snake. Built from its parts: asset names a species, a ready build, as scene_library {\"assets\": \"…\"} finds them; the props given beside it change its build. view: side (from the side and a little above, the default) or above (straight down, its pattern whole). head: narrow, triangular (a viper's broad jowls on a slender neck) or hooded (a cobra's; spread opens the hood); pupil: round or slit; pits: none, loreal (a pit viper's, between eye and nostril) or labial (a python's, along the lip); fangs, rattle: true. markings: none, bands, diamonds, blotches, stripes, with marks (how many) in accent, fringe a color edging them; eyeStripe a color from the eye to the jaw; tailBands: two colors ringing the tail. proportions scales length, girth, head, headWidth, eye, tail (its share of the length), hood and marks from 1. color is its skin, belly its belly scales; iris; tongue (a color). mood: calm (stretched in an S), alert (head raised, tongue out, hood half open), defensive (coiled, forebody reared in an S or a cobra's column, hood spread, a rattle raised and buzzing), striking (forebody shot forward, mouth agape, fangs out); or drive rear, coil, strike and spread (0 to 1), each winning over the mood. crawl counts waves of lateral undulation along the body: animate a param from 0 to 3 for three, as stride counts steps. flick counts tongue flicks, buzz shakes of the rattle; mouth (0 to 1) opens the jaw. swallow (0 to 1) takes a rodent head first, through the jaws by 0.5 and down to the stomach by 1, a bulge in the body: animate it. glands: true draws a venomous snake's venom gland and its duct to the fang through the skin. facing: right or left. Anchors: nose, mouth, eye, head (its top), tongue (its tip), neck, belly, tail (its tip, or the rattle's), meal (while it swallows). Keyed parts: head, eye, jaw, mouth, tongue, fangs, nostrils, hood, body, belly (its scales), pattern, tail, rattle, prey, venomGland, venomDuct. The tongue is named only while it is out (alert or flicking), the fangs only while the mouth is open past a quarter.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawSerpent(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => serpentAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => serpentBounds(buildOf(p)),
});
