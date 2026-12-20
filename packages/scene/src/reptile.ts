/**
 * Reptile: a sprawling four-legged reptile, a lizard or a crocodilian,
 * built from its parts, seen from the side and a little above or from
 * straight above (notebooks/assets.md, "Serpent and Reptile").
 *
 * Its body is a tube in 3D, as Serpent's is (tube.ts): a spine of
 * stations from the snout to the tip of the tail, each an ellipse, with
 * the skin's markings as patches of the surface between them. The legs
 * stick out to the sides, the upper bone of each near level, the elbow
 * or knee out and up, the lower bone down to a foot on the ground: two
 * bones in 3D, each drawn as the capsule it projects to.
 *
 * Its walk is the sprawling walk of lizards and crocodiles: the feet in
 * diagonal pairs, near fore with far hind, the trunk bending from side
 * to side between the shoulders and the hips as a standing wave, so the
 * shoulder and the hip of a stepping side swing forward with the feet,
 * and the tail swinging after it. stride counts steps, at rest on whole
 * counts. A crocodilian has two walks besides (`gait`): the high walk,
 * its usual walk on land, the legs held all but upright under the body
 * and the belly and the tail's base lifted clear, the trunk hardly
 * bending; and the belly run, sliding on its belly with the legs rowing
 * wide at its sides, the body swimming from side to side.
 *
 * Up close (`organ`, reptile-close.ts) it draws a crocodilian's
 * four-chambered heart and its head cut through the secondary palate.
 *
 * Four numbers carry its moods: raise (the belly lifted off the ground
 * on straighter legs), head (the head raised), gape (the mouth open)
 * and display (a dewlap lowered, a frill spread, the body puffed).
 *
 * A lizard whose sources say it drops its tail (`autotomy`) can:
 * `dropTail` breaks it across a fracture plane in its middle part, and
 * the piece falls behind and wriggles (notebooks/assets.md, "A lizard's
 * tail").
 */

import {
  apart,
  inkOn,
  isDark,
  mirrored,
  painted,
  silhouette,
  stepOn,
  toned,
} from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import {
  circle,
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
  Corner,
  Drawn,
  Piece,
  SegmentStyle,
  Station,
  V3,
} from "./tube.ts";
import {
  VIEWS,
  add3,
  cameraOf,
  dot3,
  toViewer,
  capsule,
  depthOf,
  drawOrder,
  drawSegments,
  drawsPart,
  facingAt,
  framed,
  lerp3,
  norm3,
  onRun,
  piecesBetween,
  profile,
  project,
  rotate3,
  runOutline,
  scale3,
  strip,
  sub3,
  surface,
  tonerOf,
  twoBone3,
} from "./tube.ts";
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";
import { closeAnchors, closeBounds, drawClose } from "./reptile-close.ts";

const DARK = "#17120f";
const SCLERA = "#fbfaf7";
const GAPE = "#d9939a";
const TOOTH = "#f4f0e2";
const LENGTH = 4;
/** How far an outline may stray from its sampled points, a thousandth of the length: a third of a pixel on an animal 330 px long (#240). */
const TOL = LENGTH / 1000;

/**
 * A polygon through the points the eye can tell apart: those more than
 * TOL off the chord between the points kept beside them. A count that
 * moves the body draws what it moves anew each frame (#240).
 */
const polygon = (
  pts: readonly Vec[],
  opts?: Parameters<typeof exactly>[1],
): ReturnType<typeof exactly> => exactly(P.simplifiedLoop(pts, TOL), opts);
const STATIONS = 84;
/** The head's stations, from the snout back to the jaw's angle. */
const HEAD = 12;
/** Where the lips run round the head, from the back. */
const LIPS = 104;
/** The belly's scales, either side of the ventral midline. */
const BELLY = 122;
/** How high the high walk holds the shoulder's root, in leg lengths. */
const HIGH = 1;
/**
 * A branch to stand on (notebooks/assets.md, "the veiled chameleon"):
 * its radius in the trunk's half widths, how high the legs hold the
 * body over it in leg lengths, and how far each foot is set ahead or
 * behind its pair along it, in leg lengths, near fore and far hind
 * forward, so the far legs show between the near ones.
 */
const BRANCH = { radius: 0.62, stand: 0.62, stagger: 0.2 } as const;

// ----- The build ------------------------------------------------------------

export const REPTILE_HEADS = [
  "lizard",
  "monitor",
  "crocodile",
  "alligator",
  "gecko",
  "chameleon",
] as const;
/**
 * The feet: clawed toes, a gecko's pads, a crocodilian's webbed hind
 * feet, or a chameleon's grasping feet, the toes bound in two bundles
 * that close on a branch from either side (zygodactyl).
 */
export const REPTILE_FEET = ["claws", "pads", "webbed", "grasping"] as const;
export const REPTILE_MARKINGS = [
  "none",
  "spots",
  "bands",
  "tailBands",
] as const;
/**
 * How it walks: sprawled, as every lizard does; or a crocodilian's two
 * walks besides, the high walk on legs held under the body and the
 * belly run, sliding on the belly with the legs rowing at its sides.
 */
export const REPTILE_GAITS = ["sprawl", "high", "belly"] as const;
/** What a crocodilian shows up close: its heart, or its head cut down the middle. */
export const REPTILE_ORGANS = ["heart", "palate"] as const;
const PUPILS = ["round", "slit"] as const;

/** A mood, as the numbers that make it. */
export interface ReptileFeeling {
  /** The belly lifted off the ground, 0 lying on it to 1 a high walk. */
  readonly raise: number;
  /** The head raised. */
  readonly head: number;
  /** The mouth open. */
  readonly gape: number;
  /** A dewlap lowered, a frill spread, the body puffed up. */
  readonly display: number;
  /** The tongue out. */
  readonly tongue: number;
  /** A prehensile tail coiled, 0 out straight to 1 rolled up. */
  readonly coil: number;
}

export const REPTILE_MOOD_TABLE: Readonly<Record<string, ReptileFeeling>> = {
  calm: { raise: 0.35, head: 0.15, gape: 0, display: 0, tongue: 0, coil: 1 },
  alert: {
    raise: 0.7,
    head: 0.6,
    gape: 0,
    display: 0.25,
    tongue: 1,
    coil: 0.6,
  },
  basking: { raise: 0, head: 0.05, gape: 0, display: 0, tongue: 0, coil: 0.5 },
  threatening: {
    raise: 1,
    head: 0.35,
    gape: 1,
    display: 1,
    tongue: 0,
    coil: 1,
  },
};
export const REPTILE_MOODS = Object.keys(REPTILE_MOOD_TABLE);

interface Proportions {
  readonly length: number;
  readonly girth: number;
  readonly head: number;
  readonly snout: number;
  readonly legs: number;
  readonly tail: number;
  /** A tail thicker at its base, a cone, as one that stores fat is. */
  readonly tailGirth: number;
  readonly eye: number;
  readonly crest: number;
  readonly dewlap: number;
  readonly marks: number;
  /** The trunk's depth, back to belly, over a lizard's. */
  readonly depth: number;
  /** How far the back arches over the trunk, in the trunk's half widths. */
  readonly arch: number;
  /** A casque's height. */
  readonly casque: number;
}

export interface ReptileColors {
  readonly skin: string;
  readonly belly: string;
  readonly accent: string;
  readonly crest: string;
  readonly dewlap: string;
  readonly iris: string;
  readonly tongue: string;
  readonly claws: string;
}

/** The colors a display turns the skin, its marks and its belly to. */
export interface DisplayColors {
  readonly skin?: string;
  readonly accent?: string;
  readonly belly?: string;
}

export interface ReptileBuild {
  readonly head: (typeof REPTILE_HEADS)[number];
  readonly pupil: (typeof PUPILS)[number];
  readonly feet: (typeof REPTILE_FEET)[number];
  readonly crest: boolean;
  readonly scutes: boolean;
  readonly dewlap: boolean;
  readonly frill: boolean;
  readonly teeth: boolean;
  readonly shield: boolean;
  readonly markings: (typeof REPTILE_MARKINGS)[number];
  readonly marks: number;
  readonly q: Proportions;
  readonly colors: ReptileColors;
  readonly outline?: string;
  readonly feeling: ReptileFeeling;
  readonly gait: (typeof REPTILE_GAITS)[number];
  /** Drawn up close, without the body (reptile-close.ts). */
  readonly organ?: (typeof REPTILE_ORGANS)[number];
  /** Up close, how far the heart has shunted its blood past the lungs, 0 to 1. */
  readonly shunt: number;
  readonly stride: number;
  readonly flick: number;
  readonly open: number | undefined;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  /** A chameleon's casque, the helmet of bone over the back of its head. */
  readonly casque: boolean;
  /** A tail that coils and grips. */
  readonly prehensile: boolean;
  /** Standing on a branch, its feet on top. */
  readonly branch: boolean;
  /** Turret eyes turned, each in degrees forward of square to its side. */
  readonly gaze: number;
  readonly gazeFar: number;
  /** Counts of the eyes looking round, each on its own. */
  readonly scan: number;
  /** Counts of a projectile tongue shot out and drawn back. */
  readonly shoot: number;
  /** How far the tongue reaches, in snout-vent lengths. */
  readonly reach: number;
  /** A tail that breaks off across fracture planes, as its sources say. */
  readonly autotomy: boolean;
  /** The tail dropped: 0 whole, then broken, falling and wriggling to 1. */
  readonly drop: number;
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

// ----- The shape ----------------------------------------------------------------

/** Each head's measures: its length and width, how flat, where the eye is. */
const HEADS = {
  lizard: {
    len: 0.085,
    wide: 0.78,
    flat: 0.82,
    neck: 0.055,
    eyeAt: 0.5,
    eyeTheta: 72,
    eye: 0.3,
  },
  monitor: {
    len: 0.085,
    wide: 0.66,
    flat: 0.72,
    neck: 0.075,
    eyeAt: 0.5,
    eyeTheta: 70,
    eye: 0.24,
  },
  crocodile: {
    len: 0.13,
    wide: 0.82,
    flat: 0.5,
    neck: 0.035,
    eyeAt: 0.74,
    eyeTheta: 24,
    eye: 0.2,
  },
  // A crocodile's head with a broad, rounded snout.
  alligator: {
    len: 0.13,
    wide: 0.86,
    flat: 0.5,
    neck: 0.035,
    eyeAt: 0.74,
    eyeTheta: 24,
    eye: 0.2,
  },
  gecko: {
    len: 0.1,
    wide: 0.98,
    flat: 0.62,
    neck: 0.03,
    eyeAt: 0.52,
    eyeTheta: 66,
    eye: 0.4,
  },
  // Narrow and deep, no neck to speak of, the eyes on turrets.
  chameleon: {
    len: 0.085,
    wide: 0.62,
    flat: 1.6,
    neck: 0.015,
    eyeAt: 0.5,
    eyeTheta: 58,
    eye: 0.8,
  },
} as const;

/** Where things are along the body, as shares of its length. */
interface Plan {
  readonly L: number;
  /** The trunk's half width. */
  readonly R: number;
  /** The head's end, the shoulders, the hips. */
  readonly hl: number;
  readonly sh: number;
  readonly hip: number;
  /** Each station's place along the body. */
  readonly s: readonly number[];
  readonly leg: number;
}

function planOf(b: ReptileBuild): Plan {
  const L = LENGTH * b.q.length;
  const h = HEADS[b.head];
  const R = 0.048 * L * b.q.girth;
  const hl = clamp(h.len * b.q.head * b.q.snout, 0.04, 0.22);
  const tail = clamp((b.head === "gecko" ? 0.46 : 0.56) * b.q.tail, 0.25, 0.75);
  const hip = 1 - tail;
  const sh = hl + h.neck;
  const s: number[] = [];
  for (let i = 0; i <= HEAD; i++) {
    s.push((hl * i) / HEAD);
  }
  const rest = STATIONS - HEAD;
  for (let i = 1; i <= rest; i++) {
    s.push(hl + ((1 - hl) * i) / rest);
  }
  // Leg length, hip to foot: a sprawling leg reaches a little past the
  // trunk's depth below the shoulder and out to the side.
  const leg = 2.1 * R * b.q.legs;
  return { L, R, hl, sh, hip, s, leg };
}

/** A crocodile's or an alligator's head: eyes and nostrils on top, a long flat snout. */
function crocodilian(b: {
  readonly head: (typeof REPTILE_HEADS)[number];
}): boolean {
  return b.head === "crocodile" || b.head === "alligator";
}

/** The half width at s, in R. */
function widthAt(b: ReptileBuild, pl: Plan, s: number): number {
  const h = HEADS[b.head];
  if (s <= pl.hl) {
    const u = s / pl.hl;
    const tip =
      b.head === "alligator"
        ? 0.62
        : b.head === "crocodile"
          ? 0.36
          : b.head === "monitor"
            ? 0.3
            : 0.4;
    const round = Math.sqrt(clamp(u / 0.06));
    return (
      h.wide *
      round *
      profile([
        [0, tip],
        [crocodilian(b) ? 0.6 : 0.45, crocodilian(b) ? 0.6 : 0.82],
        [0.9, 1],
        [1, 0.94],
      ])(u)
    );
  }
  if (s <= pl.sh) {
    // A neck a little narrower than the jowls and the shoulders, so the
    // head shows from above.
    const u = (s - pl.hl) / (pl.sh - pl.hl);
    return lerp(
      lerp(0.94 * h.wide, 0.7, smoothstep(u * 2)),
      0.82,
      smoothstep(u * 2 - 1),
    );
  }
  if (s <= pl.hip) {
    const u = (s - pl.sh) / (pl.hip - pl.sh);
    return profile([
      [0, 0.82],
      [0.45, 1],
      [0.8, 0.96],
      [1, 0.82],
    ])(u);
  }
  const u = (s - pl.hip) / (1 - pl.hip);
  const base = crocodilian(b) ? 0.55 : 0.7;
  // A tail that stores fat is a broader cone, as wide as the trunk at
  // its base given enough, and as thin at its tip; its depth stays a
  // lizard's (depthAt), the fat lying at its sides.
  return lerp(base, 0.03, libm.pow(u, 0.85)) * lerp(b.q.tailGirth, 1, u);
}

/** A trunk's depth against its width, before `proportions.depth`. */
function trunkFlat(b: ReptileBuild): number {
  return crocodilian(b) ? 0.62 : b.head === "gecko" ? 0.6 : 0.78;
}

/**
 * The half depth of a deepened trunk (`proportions.depth`) at s, from
 * the back of the head to the hips: it swells out of the head's depth to
 * its own at the middle and draws in to the tail's, so the back runs in
 * one line from the nape to the tail. Deepened evenly end to end, it
 * would stand up behind the head as a step and hide a casque.
 */
function deepAt(b: ReptileBuild, pl: Plan, s: number): number {
  const full = trunkFlat(b) * b.q.depth * pl.R;
  const at = (u: number): number => lerp(pl.sh, pl.hip, u);
  const past = pl.hip + 1e-9;
  return profile([
    [pl.hl, widthAt(b, pl, pl.hl) * HEADS[b.head].flat * pl.R],
    [at(0.4), full],
    [at(0.5), full],
    [pl.hip, depthAt(b, pl, past, widthAt(b, pl, past) * pl.R)],
  ])(s);
}

/** The half depth at s, `w` the half width there. */
function depthAt(b: ReptileBuild, pl: Plan, s: number, w: number): number {
  const h = HEADS[b.head];
  if (b.q.depth !== 1 && s > pl.hl && s <= pl.hip) {
    return deepAt(b, pl, s);
  }
  if (s <= pl.sh) {
    return w * h.flat;
  }
  if (s <= pl.hip) {
    return w * trunkFlat(b);
  }
  // A crocodile's tail is deep and narrow, a paddle; a lizard's round,
  // or broader than deep where it stores fat (widthAt).
  const u = (s - pl.hip) / (1 - pl.hip);
  return (
    (w / lerp(b.q.tailGirth, 1, u)) *
    (crocodilian(b) ? lerp(0.9, 1.6, smoothstep(u / 0.4)) : lerp(0.85, 1, u))
  );
}

interface Motion {
  /** The walk's phase, 0 to 1 a step of each pair. */
  readonly phase: number;
  /** How far into a stride it is, 0 at rest. */
  readonly walking: number;
  readonly open: number;
  readonly tongue: number;
  readonly lash: number;
  /** A projectile tongue's reach now, 0 in to 1 at its full reach. */
  readonly shot: number;
  /** Each turret eye's turn forward of square and up, in degrees: near, then far. */
  readonly eyes: readonly (readonly [number, number])[];
}

/**
 * A shot of the tongue (`shoot`), as a share of a count: out fast to
 * its full reach, held there a moment, and drawn back more slowly,
 * the eyes turned forward together while it flies.
 */
const SHOT = { out: 0.3, hold: 0.4 } as const;

function shotOf(b: ReptileBuild): { ext: number; aim: number } {
  if (b.shoot === 0) {
    return { ext: 0, aim: 0 };
  }
  const p = cycle(b.shoot).phase;
  const ext =
    p < SHOT.out
      ? smoothstep(p / SHOT.out)
      : p < SHOT.hold
        ? 1
        : 1 - smoothstep((p - SHOT.hold) / (1 - SHOT.hold));
  return {
    ext,
    aim: smoothstep(p / 0.1) * (1 - smoothstep((p - 0.8) / 0.2)),
  };
}

function motionOf(b: ReptileBuild): Motion {
  const f = b.feeling;
  const flick = cycle(b.flick).phase;
  const out = b.flick === 0 ? 0 : libm.sin(Math.PI * flick);
  const shot = shotOf(b);
  // Looking round, each eye on its own: the near one forward and back
  // once a count and up and down twice, the far one the other way.
  const q = cycle(b.scan).phase;
  const sweep = (a: number, k: number): number =>
    b.scan === 0 ? 0 : a * libm.sin(2 * Math.PI * k * q);
  const aimed = (yaw: number, pitch: number): [number, number] => [
    lerp(yaw, 80, shot.aim),
    lerp(pitch, 0, shot.aim),
  ];
  return {
    phase: cycle(b.stride).phase,
    walking: b.stride === 0 ? 0 : 1,
    open: Math.max(clamp(b.open ?? f.gape), 0.45 * Math.min(1, 4 * shot.ext)),
    tongue: Math.max(b.head === "monitor" ? f.tongue : 0, out),
    lash: b.flick === 0 ? 0 : libm.sin(4 * Math.PI * flick),
    shot: shot.ext,
    eyes: [
      aimed(b.gaze + sweep(60, 1), sweep(22, 2)),
      aimed(b.gazeFar - sweep(50, 2), sweep(-26, 1)),
    ],
  };
}

interface Leg {
  readonly key: string;
  readonly name: "fore" | "hind";
  /** -1 the animal's right, near the viewer from the side; 1 its left. */
  readonly side: -1 | 1;
  readonly root: V3;
  readonly joint: V3;
  readonly foot: V3;
  /** The foot's forward and outward directions on the ground. */
  readonly ahead: V3;
  readonly out: V3;
  readonly r: number;
}

interface Body {
  readonly st: Station[];
  readonly pl: Plan;
  readonly legs: Leg[];
  /** The segment the tail broke across, by its first station, once dropped. */
  readonly cut?: number;
}

/**
 * A dropped tail (Wikipedia, "Autotomy"): it breaks across a fracture
 * plane in the middle part of the tail, and "in many species the
 * detached tail will continue to wriggle". In a leopard gecko every
 * caudal vertebra but the first and the last few has a plane, and it was
 * made to drop its tail halfway between the vent and the tip (McLean and
 * Vickaryous 2011), so it breaks there. Judged: how far the piece falls
 * behind, how many times and how far it wriggles as `dropTail` goes from
 * 0 to 1, and when it stops.
 */
const DROP = { at: 0.5, gap: 0.05, wriggles: 4, swing: 38 } as const;

/** The first station of the segment a dropped tail breaks across. */
function cutOf(pl: Plan): number {
  const at = lerp(pl.hip, 1, DROP.at);
  const i = pl.s.findIndex((x) => x > at);
  return Math.max(1, i) - 1;
}

/**
 * The stations past the break, fallen to the ground behind it and
 * wriggling from side to side: each segment keeps its length, turned on
 * the ground by a wave that runs down the piece and dies away.
 */
function dropped(
  pts: readonly V3[],
  ry: readonly number[],
  pl: Plan,
  d: number,
): V3[] {
  const k = cutOf(pl);
  const out = pts.slice();
  const n = pts.length;
  const fall = smoothstep(ramp01(d / 0.15));
  const back = DROP.gap * pl.L * smoothstep(ramp01(d / 0.2));
  const amp =
    ((DROP.swing * Math.PI) / 180) *
    smoothstep(ramp01((d - 0.05) / 0.15)) *
    (1 - smoothstep(ramp01((d - 0.75) / 0.25)));
  const [ax, ay] = [pts[k + 1]![0] - pts[k]![0], pts[k + 1]![1] - pts[k]![1]];
  const len = Math.hypot(ax, ay) || 1;
  out[k + 1] = [
    pts[k + 1]![0] + (back * ax) / len,
    pts[k + 1]![1] + (back * ay) / len,
    lerp(pts[k + 1]![2], ry[k + 1]!, fall),
  ];
  for (let i = k + 2; i < n; i++) {
    const v = (i - k - 1) / Math.max(1, n - k - 2);
    const turn =
      amp * libm.sin(2 * Math.PI * DROP.wriggles * d - 2.5 * v) * (0.4 + v);
    const [sx, sy] = [pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]];
    const c = libm.cos(turn);
    const sn = libm.sin(turn);
    const [px, py] = out[i - 1]!;
    out[i] = [
      px + sx * c - sy * sn,
      py + sx * sn + sy * c,
      lerp(pts[i]![2], ry[i]!, fall),
    ];
  }
  return out;
}

const ramp01 = (x: number): number => clamp(x, 0, 1);

/**
 * The body in 3D, facing +x, its back up, the ground at z = 0. Its line
 * on the ground comes from the bend of the walk; its height from the
 * mood: the trunk held at the legs' height, the neck raised to the head,
 * the tail dropping behind the hips to lie along the ground.
 */
function bodyOf(b: ReptileBuild, mo: Motion): Body {
  const pl = planOf(b);
  const f = b.feeling;
  const { L, R, s } = pl;
  const n = s.length;
  const w = s.map((x) => widthAt(b, pl, x) * R);
  const puff = 1 + 0.08 * f.display;
  const rx = w.map((x, i) => x * (s[i]! > pl.sh && s[i]! < pl.hip ? puff : 1));
  const ry = s.map((x, i) => depthAt(b, pl, x, w[i]!));
  const trunkRy = ry[Math.round(n * ((pl.sh + pl.hip) / 2))]!;
  // The high walk stands the trunk on legs all but straight under it,
  // the shoulder's root a quarter of its depth below its middle; the
  // belly run lays it on the ground; a sprawl raises it with the mood.
  // On a branch the legs stand under the body, as in the high walk,
  // the more upright the higher the mood holds it.
  const lift = b.branch
    ? (BRANCH.stand + 0.2 * f.raise) * pl.leg - 0.5 * trunkRy
    : b.gait === "high"
      ? HIGH * pl.leg - 0.75 * trunkRy
      : b.gait === "belly"
        ? 0
        : f.raise * 0.62 * pl.leg;
  const H = trunkRy + lift;
  // The walk: a standing wave across the trunk, its nodes past the
  // girdles, so the trunk bows to one side and then the other, and a
  // wave travelling down the tail a quarter step behind.
  const swing = libm.sin(2 * Math.PI * mo.phase);
  // Standing high, the trunk hardly bends; sliding on its belly, the
  // body swims, as it does in the water.
  const bend =
    b.gait === "high" || b.branch
      ? 3
      : b.gait === "belly"
        ? 14
        : 9 * (1 - 0.4 * f.raise);
  const yaw: number[] = s.map((x) => {
    if (x <= pl.sh) {
      // The head held to its line: the neck turns against the trunk.
      return (
        -bend * swing * 0.6 * smoothstep((x - pl.hl) / (pl.sh - pl.hl + 1e-6))
      );
    }
    if (x <= pl.hip) {
      const u = (x - pl.sh) / (pl.hip - pl.sh);
      return bend * swing * libm.cos(Math.PI * u);
    }
    const u = (x - pl.hip) / (1 - pl.hip);
    // The tail's swing travels down it, so it is never straight.
    return (
      -bend * swing -
      20 * u * libm.sin(2 * Math.PI * (mo.phase - 0.25) - 2.4 * u)
    );
  });
  // The line on the ground, integrated from the snout back.
  const xy: [number, number][] = [[0, 0]];
  for (let i = 1; i < n; i++) {
    const a = (((yaw[i - 1]! + yaw[i]!) / 2) * Math.PI) / 180;
    const ds = (s[i]! - s[i - 1]!) * L;
    const [px, py] = xy[i - 1]!;
    xy.push([px - ds * libm.cos(a), py - ds * libm.sin(a)]);
  }
  const headUp = f.head * 0.9 * R;
  const zAt = (x: number, i: number): number => {
    if (x <= pl.sh) {
      const u = (pl.sh - x) / pl.sh;
      return H + headUp * smoothstep(u * 1.6);
    }
    if (x <= pl.hip) {
      return b.q.arch === 0
        ? H
        : H +
            b.q.arch * R * libm.sin((Math.PI * (x - pl.sh)) / (pl.hip - pl.sh));
    }
    const u = (x - pl.hip) / (1 - pl.hip);
    // The tail's base held off the ground, sloping down to drag along it.
    return lerp(H, ry[i]!, smoothstep(u / 0.6));
  };
  // Centered on the trunk, the snout toward +x.
  const mid = Math.round(n * ((pl.sh + pl.hip) / 2));
  const [cx, cy] = xy[mid]!;
  let pts: V3[] = xy.map(([x, y], i) => [x - cx, y - cy, zAt(s[i]!, i)]);
  const coil = b.prehensile ? f.coil : 0;
  if (coil > 0) {
    pts = coiled(pts, s, pl, coil);
  }
  const cut = b.drop > 0 ? cutOf(pl) : undefined;
  if (cut !== undefined) {
    pts = dropped(pts, ry, pl, b.drop);
  }
  const st = framed(pts, rx, ry, mid);
  return {
    st,
    pl,
    legs: legsOf(b, mo, pl, st),
    ...(cut === undefined ? {} : { cut }),
  };
}

/**
 * A prehensile tail rolled up under itself (notebooks/assets.md, "the
 * veiled chameleon"): each segment past the hips turned down about
 * the body's side axis, the more the further down the tail, so it
 * curls back, down, forward and up into a spiral that tightens to the
 * tip. Each segment keeps its length.
 */
const COIL = { turn: 720, power: 2.2 } as const;

function coiled(
  pts: readonly V3[],
  s: readonly number[],
  pl: Plan,
  coil: number,
): V3[] {
  const out = pts.slice();
  const axis: V3 = [0, -1, 0];
  for (let i = 1; i < pts.length; i++) {
    if (s[i]! <= pl.hip) {
      continue;
    }
    const u = (s[i]! - pl.hip) / (1 - pl.hip);
    const seg = sub3(pts[i]!, pts[i - 1]!);
    const turned = rotate3(
      seg,
      axis,
      coil * COIL.turn * libm.pow(u, COIL.power),
    );
    out[i] = add3(out[i - 1]!, turned);
  }
  return out;
}

/** The station nearest s along the body. */
function stationAt(pl: Plan, st: readonly Station[], s: number): Station {
  let best = 0;
  for (let i = 1; i < pl.s.length; i++) {
    if (Math.abs(pl.s[i]! - s) < Math.abs(pl.s[best]! - s)) {
      best = i;
    }
  }
  return st[best]!;
}

/** A point on the body's surface at s along it, between its stations, `theta` degrees round from the back. */
function alongBody(
  pl: Plan,
  st: readonly Station[],
  s: number,
  theta: number,
  grow = 1,
): V3 {
  let i = 0;
  while (i < pl.s.length - 2 && pl.s[i + 1]! < s) {
    i++;
  }
  const v = clamp((s - pl.s[i]!) / (pl.s[i + 1]! - pl.s[i]!));
  return onRun([st[i]!, st[i + 1]!], v, theta, grow);
}

/**
 * The four legs: from the shoulder or hip on the body's side, out and
 * down to a foot on the ground. In the walk each foot swings forward
 * lifted and slides back planted, the near fore with the far hind.
 */
function legsOf(
  b: ReptileBuild,
  mo: Motion,
  pl: Plan,
  st: readonly Station[],
): Leg[] {
  const f = b.feeling;
  const out: Leg[] = [];
  const gait = b.gait;
  const step =
    gait === "high" || b.branch
      ? 0.8 * pl.leg
      : gait === "belly"
        ? 1.05 * pl.leg
        : 0.9 * pl.leg * (1 - 0.3 * f.raise);
  for (const name of ["fore", "hind"] as const) {
    const at = stationAt(
      pl,
      st,
      name === "fore" ? pl.sh + 0.012 : pl.hip - 0.012,
    );
    for (const side of [-1, 1] as const) {
      const pair = (name === "fore") === (side === -1) ? 0 : 0.5;
      const a = 2 * Math.PI * (mo.phase + pair);
      const along = 0.5 * step * libm.sin(a);
      const lift =
        (gait === "belly" ? 0.18 : 0.35) *
        pl.leg *
        Math.max(0, libm.sin(a) * libm.cos(a)) *
        2 *
        mo.walking;
      const root = add3(
        at.p,
        add3(scale3(at.l, side * 0.72 * at.rx), scale3(at.u, -0.25 * at.ry)),
      );
      // Sprawled: the foot well out to the side, the more so the lower
      // the belly; ahead of the shoulder, behind the hip.
      // In the high walk the feet are under the body, just outside its
      // edge; in the belly run they row wide of it.
      const wide = b.branch
        ? 0
        : gait === "high"
          ? at.rx * 0.82
          : gait === "belly"
            ? at.rx * 0.3 + pl.leg * 1.15
            : at.rx * 0.3 + pl.leg * (1.05 - 0.38 * f.raise);
      // The forefoot planted ahead and out, the hind foot behind, the
      // more so the lower it lies, as a basking lizard's are; standing
      // high, each foot under its shoulder or hip.
      const low = 1 - f.raise;
      const lead = b.branch
        ? ((name === "fore" ? 0.12 : -0.08) +
            BRANCH.stagger *
              (side === -1 ? 1 : -1) *
              (name === "fore" ? 1 : -1)) *
          pl.leg
        : gait === "high"
          ? (name === "fore" ? 0.12 : -0.08) * pl.leg
          : gait === "belly"
            ? (name === "fore" ? 0.35 : -0.75) * pl.leg
            : (name === "fore" ? 0.5 + 0.2 * low : -0.45 - 0.35 * low) * pl.leg;
      const ahead = norm3([at.t[0], at.t[1], 0]);
      const outward = norm3([at.l[0] * side, at.l[1] * side, 0]);
      const planted = add3(
        add3([at.p[0], at.p[1], 0], scale3(outward, wide)),
        add3(scale3(ahead, lead + along), [0, 0, lift]),
      );
      // On a branch every foot grips its top, on its line.
      const foot: V3 = b.branch ? [planted[0], 0, planted[2]] : planted;
      const upper = 0.52 * pl.leg * 1.12;
      const lower = 0.48 * pl.leg * 1.12;
      // The elbow out and back, the knee out and forward, both up, and
      // on the belly less, so they stay below the back; standing high, the elbow back and the knee forward, as a
      // mammal's are, turned a little out.
      // On a branch the elbow out and back and the knee out and forward,
      // gripping it from above.
      const pole = b.branch
        ? add3(
            add3(scale3(outward, 1), [0, 0, 0.15]),
            scale3(ahead, name === "fore" ? -0.7 : 0.7),
          )
        : gait === "high"
          ? add3(
              add3(scale3(outward, 0.35), [0, 0, 0.1]),
              scale3(ahead, name === "fore" ? -1 : 1),
            )
          : gait === "belly"
            ? add3(
                add3(scale3(outward, 1), [0, 0, 0.25]),
                scale3(ahead, name === "fore" ? -0.5 : 0.5),
              )
            : add3(
                add3(scale3(outward, 1), [0, 0, 0.9]),
                scale3(ahead, name === "fore" ? -0.5 : 0.5),
              );
      const ik = twoBone3(root, foot, upper, lower, pole);
      out.push({
        key: `${name}leg${side === 1 ? "Far" : ""}`,
        name,
        side,
        root,
        joint: ik.joint,
        foot: ik.end,
        ahead,
        out: outward,
        r:
          (name === "fore" ? 0.3 : 0.36) *
          pl.R *
          Math.sqrt(b.q.girth) *
          (b.head === "gecko" ? 0.85 : 1),
      });
    }
  }
  return out;
}

// ----- Markings -----------------------------------------------------------------

/** The skin's strips at a station: the belly and its scutes. */
function stripsAt(b: ReptileBuild, pl: Plan, s: number, mid: number): Piece[] {
  const c = b.colors;
  const out: Piece[] = [strip("belly", "belly", c.belly, BELLY, 360 - BELLY)];
  if (b.scutes && mid > pl.hl + 0.02 && mid < lerp(pl.hip, 1, 0.6)) {
    // The bony plates of the back in rows, each plate a patch, so they
    // show from above as from the side.
    const n = Math.round(((pl.hip - pl.sh) / 0.012) * b.q.marks);
    const g = ((s - pl.hl) / (pl.hip - pl.sh)) * n;
    const k = Math.floor(((mid - pl.hl) / (pl.hip - pl.sh)) * n);
    const f = g - k;
    if (f > 0.12 && f < 0.88) {
      const rows = mid > pl.hip ? [-9, 9] : [-38, -22, -7, 7, 22, 38];
      for (const [i, center] of rows.entries()) {
        out.push(
          strip(
            "scutes",
            `scute${i}_${k}`,
            toned(c.skin, -0.09),
            center - 5.5,
            center + 5.5,
          ),
        );
      }
    }
  }
  return out;
}

/**
 * The spots on the segment from s0 to s1, in rows down the back and
 * sides, each row staggered. Each spot is one piece with its own
 * outline, as long on the skin as it is wide, so it stays round however
 * many stations it spans and wherever the body thins.
 */
function spotsIn(b: ReptileBuild, pl: Plan, s0: number, s1: number): Piece[] {
  const n = Math.max(1, b.marks);
  const from = pl.hl + 0.03;
  const span = 0.92 - from;
  const t = (s: number): number => (s - s0) / (s1 - s0);
  const out: Piece[] = [];
  for (const [row, center, wide] of [
    [0, 0, 16],
    [1, 50, 13],
    [2, -50, 13],
    [3, 92, 11],
    [4, -92, 11],
  ] as const) {
    const shift = row === 1 || row === 2 ? 0.5 : 0;
    for (let k = shift > 0 ? 1 : 0; k < n; k++) {
      const at = from + ((k - shift + 0.5) / n) * span;
      const w = wide * b.q.marks;
      const r = widthAt(b, pl, at) * pl.R;
      const halfLen = (((w * Math.PI) / 180) * r) / pl.L;
      if (at + halfLen < s0 || at - halfLen > s1) {
        continue;
      }
      out.push({
        part: "pattern",
        id: `spot${row}_${k}`,
        color: b.colors.accent,
        at: Array.from({ length: 16 }, (_, i): Corner => {
          const a = (i / 16) * 2 * Math.PI;
          return [t(at + halfLen * libm.cos(a)), center + w * libm.sin(a)];
        }),
      });
    }
  }
  return out;
}

/** The bands that cross the body on the segment from s0 to s1. */
function bandsIn(b: ReptileBuild, pl: Plan, s0: number, s1: number): Piece[] {
  if (b.markings === "spots") {
    return spotsIn(b, pl, s0, s1);
  }
  if (b.markings !== "bands" && b.markings !== "tailBands") {
    return [];
  }
  const from = b.markings === "bands" ? pl.sh : pl.hip + 0.04;
  const to = 0.97;
  const n = Math.max(1, b.marks);
  const period = (to - from) / n;
  const w = 0.42 * period * b.q.marks;
  const t = (s: number): number => (s - s0) / (s1 - s0);
  const out: Piece[] = [];
  for (let k = 0; k < n; k++) {
    const m = from + (k + 0.5) * period;
    if (m + w < s0 || m - w > s1) {
      continue;
    }
    for (const sd of [1, -1] as const) {
      out.push({
        part: "pattern",
        id: `band${k}${sd > 0 ? "L" : "R"}`,
        color: b.colors.accent,
        at: [
          [t(m - w / 2), -sd],
          [t(m - w / 2 + 0.15 * period), sd * BELLY],
          [t(m + w / 2 + 0.15 * period), sd * BELLY],
          [t(m + w / 2), -sd],
        ],
      });
    }
  }
  return out;
}

// ----- The head -----------------------------------------------------------------

/** The head's stations with the lower jaw dropped `gape` degrees about its hinge. */
function jawStations(st: readonly Station[], gape: number): Station[] {
  const corner = Math.round(0.86 * HEAD);
  const hinge = surface(st[corner]!, 180, 0.3);
  const axis = st[corner]!.l;
  return st.slice(0, corner + 1).map((x) => ({
    ...x,
    p: add3(hinge, rotate3(sub3(x.p, hinge), axis, gape)),
    t: rotate3(x.t, axis, gape),
    u: rotate3(x.u, axis, gape),
  }));
}

type Tone = (color: string, k: number) => string;

function drawHead(
  b: ReptileBuild,
  cam: Camera,
  body: Body,
  mo: Motion,
  k: number,
  tone: Tone,
): Element {
  const st = body.st.slice(0, HEAD + 1);
  const h = HEADS[b.head];
  const c = b.colors;
  const skin = tone(c.skin, k);
  const gape = (crocodilian(b) ? 34 : 26) * mo.open;
  const jaw = jawStations(st, gape);
  const side = nearSide(cam, st);
  const out: Element[] = [];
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
  // The lower jaw.
  const jawEls: Element[] = [
    polygon(runOutline(cam, jaw, LIPS - 14, 360 - LIPS + 14), {
      key: "shape",
      fill: tone(mix(c.skin, c.belly, 0.55), k),
      stroke: null,
    }),
  ];
  out.push(group({ key: "jaw" }, jawEls));
  // The head above the lips, reaching a station into the neck.
  const headEls: Element[] = [
    polygon(runOutline(cam, body.st.slice(0, HEAD + 2), -LIPS, LIPS), {
      key: "shape",
      ...painted(b.outline)(skin),
    }),
  ];
  const throat = runOutline(
    cam,
    body.st.slice(Math.round(0.86 * HEAD), HEAD + 2),
    LIPS - 14,
    360 - LIPS + 14,
  );
  if (throat.length > 2) {
    headEls.push(
      polygon(throat, {
        key: "throat",
        fill: tone(mix(c.skin, c.belly, 0.55), k),
        stroke: null,
      }),
    );
  }
  // The line of the lips, upper over lower.
  const lips = lipsLine(cam, st);
  if (lips.length > 1) {
    headEls.push(
      path(P.smooth(lips), {
        key: "lips",
        color: inkOn(skin),
        width: 0.016,
        cap: "round",
        opacity: 0.5,
      }),
    );
  }
  // Teeth along the lips: a crocodile's show with its mouth shut, the
  // lower fourth tooth over the upper lip.
  if (b.teeth) {
    const teeth: Element[] = [];
    const count = crocodilian(b) ? 13 : 9;
    const size = 0.5 * st[3]!.ry * (crocodilian(b) ? 1 : 0.6);
    for (let i = 0; i < count; i++) {
      const u = lerp(0.06, 0.78, i / (count - 1));
      const k2 = Math.min(HEAD - 1, Math.floor(u * HEAD));
      if (facingAt(cam, st[k2]!, side * LIPS) < 0) {
        continue;
      }
      // A lizard's lips cover its teeth until it opens its mouth.
      if (mo.open < 0.1 && !crocodilian(b)) {
        continue;
      }
      const down = i % 2 === 0;
      // An alligator's upper jaw covers its lower teeth when shut.
      if (mo.open < 0.1 && b.head === "alligator" && !down) {
        continue;
      }
      const base = down
        ? onRun(st, u, side * LIPS)
        : onRun(jaw, u, side * LIPS);
      const run = down ? st : jaw;
      const tu = run[k2]!.u;
      const tt = run[k2]!.t;
      const tip = add3(
        base,
        scale3(
          tu,
          (down ? -1 : 1) * size * (crocodilian(b) && i === 2 ? 1.5 : 1),
        ),
      );
      const w = 0.32 * size;
      teeth.push(
        polygon(
          [
            project(cam, add3(base, scale3(tt, w))),
            project(cam, add3(base, scale3(tt, -w))),
            project(cam, tip),
          ],
          {
            key: `tooth${i}`,
            fill: TOOTH,
            stroke: null,
          },
        ),
      );
    }
    out.push(group({ key: "teeth" }, teeth));
  }
  // The ear opening behind the jaw's angle; a crocodile's is a slit under
  // a lid. A chameleon has none.
  const earAt = 0.97;
  const earTheta = side * (crocodilian(b) ? 58 : 90);
  if (b.head !== "chameleon" && facingAt(cam, st[HEAD]!, earTheta) > 0.15) {
    const p = project(cam, onRun(st, earAt, earTheta));
    const r = 0.2 * st[HEAD]!.rx;
    headEls.push(
      group({ key: "ear", at: p }, [
        ellipse(r * 0.7, r, {
          key: "opening",
          fill: toned(skin, -0.2),
          stroke: null,
        }),
        ...(b.shield
          ? [
              circle(r * 1.7, {
                key: "shield",
                at: [r * 0.3, -r * 2.4],
                fill: tone(mix(c.skin, c.belly, 0.6), k),
                stroke: null,
              }),
            ]
          : []),
      ]),
    );
  }
  // Nostrils at the tip; a crocodile's on a raised disc.
  {
    const theta = crocodilian(b) ? 0 : side * 42;
    const p = onRun(st, 0.04, theta);
    if (facingAt(cam, st[1]!, theta) > 0) {
      const r = 0.12 * st[2]!.rx;
      headEls.push(
        group({ key: "nostrils", at: project(cam, p) }, [
          ...(crocodilian(b)
            ? [
                circle(r * 2.2, {
                  key: "disc",
                  fill: toned(skin, 0.06),
                  stroke: null,
                }),
              ]
            : []),
          circle(r, { key: "nostril", fill: toned(skin, -0.35), stroke: null }),
        ]),
      );
    }
  }
  out.push(group({ key: "head" }, headEls));
  if (b.casque) {
    out.push(drawCasque(b, cam, body, skin));
  }
  // The eyes, on top of a crocodile's head, on a lizard's sides.
  const eyes: Element[] = [];
  for (const sd of [-1, 1] as const) {
    const th = sd * h.eyeTheta;
    const i = Math.round(h.eyeAt * HEAD);
    const fa = facingAt(cam, st[i]!, th);
    if (fa < 0.08) {
      continue;
    }
    const at = project(cam, onRun(st, h.eyeAt, th, crocodilian(b) ? 1.12 : 1));
    const R = h.eye * st[i]!.rx * b.q.eye;
    const squash = Math.max(0.4, Math.sqrt(fa));
    const c0 = project(cam, st[i]!.p);
    const up = project(cam, add3(st[i]!.p, st[i]!.u));
    const upAng = (libm.atan2(up[1] - c0[1], up[0] - c0[0]) * 180) / Math.PI;
    if (b.head === "chameleon") {
      const [yaw, pitch] = mo.eyes[sd < 0 ? 0 : 1]!;
      eyes.push(
        group(
          { key: sd > 0 ? "eyeFar" : "eye", at },
          turretEye(b, cam, st[i]!, th, R, squash, upAng, yaw, pitch, skin),
        ),
      );
      continue;
    }
    const parts: Element[] = [];
    if (crocodilian(b)) {
      // The raised bony orbit it looks out from.
      parts.push(
        ellipse(R * 1.5, R * 1.25, {
          key: "orbit",
          rotate: upAng - 90,
          fill: toned(skin, 0.05),
          stroke: null,
        }),
      );
    }
    if (isDark(c.iris) === isDark(skin)) {
      parts.push(
        ellipse(R * 1.25 * squash, R * 1.25, {
          key: "ring",
          rotate: upAng - 90,
          fill: toned(skin, isDark(skin) ? 0.16 : -0.14),
          stroke: null,
        }),
      );
    }
    parts.push(
      ellipse(R * squash, R, {
        key: "iris",
        rotate: upAng - 90,
        fill: c.iris,
        stroke: inkOn(c.iris),
        width: 0,
        pen: 0.012,
      }),
      b.pupil === "slit"
        ? ellipse(R * 0.86, R * 0.18, {
            key: "pupil",
            rotate: upAng,
            fill: DARK,
            stroke: null,
          })
        : circle(R * 0.5, { key: "pupil", fill: DARK, stroke: null }),
      circle(R * 0.2, {
        key: "glint",
        at: [R * 0.3, R * 0.32],
        fill: SCLERA,
        stroke: null,
      }),
    );
    eyes.push(group({ key: sd > 0 ? "eyeFar" : "eye", at }, parts));
  }
  out.push(...eyes);
  if (mo.tongue > 0.02) {
    out.push(drawTongue(b, cam, st, mo));
  }
  if (mo.shot > 0.005) {
    out.push(drawShot(b, cam, body, mo));
  }
  return group({ key: "skull" }, out);
}

/**
 * A chameleon's casque, the helmet of bone rising over the back of its
 * head (notebooks/assets.md, "the veiled chameleon"): a blade on the
 * midline, its front edge sweeping up from over the snout to a peak
 * above the jaw's joint, its back edge falling in a hollow curve to the
 * nape. Along the body in head lengths; its height, in head lengths, is
 * the casque's own, from the top of the skull under it, not from the
 * mouth.
 */
const CASQUE = {
  from: 0.12,
  peak: 1,
  nape: 1.5,
  height: 0.85,
  /** Its root just inside the skull's top, so the head under it is the head's. */
  root: 0.94,
} as const;

/** The casque's edge from the snout over its peak to the nape, its peak, and its root along the top of the head and neck. */
function casqueEdge(
  b: ReptileBuild,
  body: Body,
): { top: V3[]; root: V3[]; peak: V3 } {
  const { st, pl } = body;
  // Rigid with the skull, whichever way the head is held.
  const back = st[HEAD]!;
  const ahead = norm3(sub3(st[0]!.p, back.p));
  const up = norm3(sub3(back.u, scale3(ahead, dot3(back.u, ahead))));
  const unit = pl.hl * pl.L;
  const height = CASQUE.height * b.q.casque * unit;
  const top: V3[] = [];
  const root: V3[] = [];
  for (let i = 0; i <= 20; i++) {
    const v = i / 20;
    const s = lerp(CASQUE.from, CASQUE.peak, v) * pl.hl;
    // Along the snout at first, then steeply, easing over at the peak.
    const rise = v * v * (2.5 - 1.5 * v);
    top.push(add3(alongBody(pl, st, s, 0), scale3(up, height * rise)));
    root.push(alongBody(pl, st, s, 0, CASQUE.root));
  }
  const peak = top[20]!;
  const nape = alongBody(pl, st, CASQUE.nape * pl.hl, 0);
  const before = alongBody(pl, st, (CASQUE.nape - 0.1) * pl.hl, 0);
  const line = norm3(sub3(before, nape));
  const bend = [
    peak,
    add3(peak, scale3(ahead, -0.12 * unit)),
    add3(nape, scale3(line, 0.4 * unit)),
    nape,
  ] as const;
  for (let i = 1; i <= 16; i++) {
    const v = i / 16;
    const w = 1 - v;
    const k = [w * w * w, 3 * w * w * v, 3 * w * v * v, v * v * v];
    top.push(
      bend.reduce<V3>((p, q, j) => add3(p, scale3(q, k[j]!)), [0, 0, 0]),
    );
    const s = lerp(CASQUE.peak, CASQUE.nape, v) * pl.hl;
    root.push(alongBody(pl, st, s, 0, CASQUE.root));
  }
  return { top, root, peak };
}

function drawCasque(
  b: ReptileBuild,
  cam: Camera,
  body: Body,
  skin: string,
): Element {
  const { top, root, peak } = casqueEdge(b, body);
  const side = body.st[HEAD]!.l;
  const half = 0.16 * body.st[HEAD]!.rx;
  const n = top.length - 1;
  // The ridge narrows to nothing at either end.
  const edge = (sd: number): Vec[] =>
    top.map((p, i) =>
      project(
        cam,
        add3(p, scale3(side, sd * half * Math.min(1, i / 5, (n - i) / 5))),
      ),
    );
  // The bony ridge up the near side, from behind the eye to the peak,
  // where the temple's arch meets the blade.
  const near = nearSide(cam, body.st);
  const foot = onRun(body.st.slice(0, HEAD + 1), 0.74, near * 62);
  const high = lerp3(root[20]!, peak, 0.9);
  const mid = add3(
    lerp3(foot, high, 0.5),
    scale3(
      norm3(sub3(body.st[HEAD]!.p, body.st[0]!.p)),
      0.1 * body.pl.hl * body.pl.L,
    ),
  );
  const temple = Array.from({ length: 9 }, (_, i): Vec => {
    const v = i / 8;
    return project(cam, lerp3(lerp3(foot, mid, v), lerp3(mid, high, v), v));
  });
  return group({ key: "casque" }, [
    polygon(
      [...top, ...root.slice().reverse()].map((p) => project(cam, p)),
      { key: "blade", fill: skin, stroke: null },
    ),
    polygon([...edge(1), ...edge(-1).reverse()], {
      key: "ridge",
      fill: toned(skin, 0.1),
      stroke: null,
    }),
    ...(facingAt(cam, body.st[HEAD]!, near * 90) > 0.5
      ? [
          path(P.polyline(temple), {
            key: "temple",
            color: toned(skin, -0.1),
            width: 0.014,
            cap: "round",
            join: "round",
          }),
        ]
      : []),
  ]);
}

/** The casque's peak, for its anchor and the box. */
function casqueTop(b: ReptileBuild, body: Body): V3 {
  return casqueEdge(b, body).top.reduce((a, c) => (c[2] > a[2] ? c : a));
}

/**
 * A chameleon's turret eye: a cone of scaly lid round a small opening,
 * turned `yaw` degrees forward of square to its side and `pitch` up, so
 * each eye looks its own way. Drawn about the eye's place.
 */
function turretEye(
  b: ReptileBuild,
  cam: Camera,
  x: Station,
  theta: number,
  R: number,
  squash: number,
  upAng: number,
  yaw: number,
  pitch: number,
  skin: string,
): Element[] {
  const center = surface(x, theta);
  const out = norm3(sub3(surface(x, theta, 1.2), center));
  const sd = theta < 0 ? -1 : 1;
  let g = rotate3(out, x.u, -sd * yaw);
  g = norm3(
    add3(
      scale3(g, libm.cos((pitch * Math.PI) / 180)),
      scale3(x.u, libm.sin((pitch * Math.PI) / 180)),
    ),
  );
  const c = project(cam, center);
  const along = (k: number): Vec => {
    const q = project(cam, add3(center, scale3(g, k * TURRET.reach * R)));
    return [q[0] - c[0], q[1] - c[1]];
  };
  const facing = dot3(g, toViewer(cam));
  const lid = toned(skin, 0.05);
  const scales = toned(skin, -0.16);
  const parts: Element[] = [
    ellipse(R * squash, R, {
      key: "turret",
      rotate: upAng - 90,
      fill: lid,
      stroke: null,
    }),
  ];
  for (const [n, k] of [0.4, 0.75].entries()) {
    parts.push(
      ellipse(R * lerp(1, TURRET.tip, k) * squash, R * lerp(1, TURRET.tip, k), {
        key: `ring${n}`,
        at: along(k),
        rotate: upAng - 90,
        fill: null,
        stroke: scales,
        width: 0.012,
      }),
    );
  }
  const tip = along(1);
  const show = Math.max(0.3, facing);
  parts.push(
    ellipse(R * TURRET.tip * show, R * TURRET.tip, {
      key: "tip",
      at: tip,
      rotate: upAng - 90,
      fill: toned(lid, 0.06),
      stroke: null,
    }),
  );
  if (facing > 0.05) {
    parts.push(
      ellipse(R * 0.24 * show, R * 0.24, {
        key: "iris",
        at: tip,
        rotate: upAng - 90,
        fill: b.colors.iris,
        stroke: null,
      }),
      ellipse(R * 0.14 * show, R * 0.14, {
        key: "pupil",
        at: tip,
        rotate: upAng - 90,
        fill: DARK,
        stroke: null,
      }),
    );
  }
  return parts;
}

/** How far a turret's opening stands out, and its size, in the eye's radius. */
const TURRET = { reach: 0.55, tip: 0.42 } as const;

/** The snout-vent length: from the snout to the hips, where the vent is. */
function svlOf(pl: Plan): number {
  return pl.hip * pl.L;
}

/** Where a shot tongue reaches from and to, and its club's radius. */
function shotOf3(
  b: ReptileBuild,
  body: Body,
  ext: number,
): { root: V3; tip: V3; r: number } {
  const st = body.st;
  const root = onRun(st.slice(0, HEAD + 1), 0.03, 180, 0.4);
  const dir = norm3(add3(st[1]!.t, scale3(st[1]!.u, -0.08)));
  return {
    root,
    tip: add3(root, scale3(dir, ext * b.reach * svlOf(body.pl))),
    r: 0.4 * st[HEAD]!.ry,
  };
}

/**
 * A chameleon's tongue shot out of its mouth (notebooks/assets.md, "the
 * veiled chameleon"): a long shaft, its sticky club at the end, out to
 * `reach` snout-vent lengths and back over each count of `shoot`.
 */
function drawShot(
  b: ReptileBuild,
  cam: Camera,
  body: Body,
  mo: Motion,
): Element {
  const { root, tip, r } = shotOf3(b, body, mo.shot);
  const a = project(cam, root);
  const z = project(cam, tip);
  const color = b.colors.tongue;
  return group({ key: "tongue" }, [
    path(P.polyline([a, z]), {
      key: "shaft",
      color,
      width: 0.6 * r,
      cap: "round",
    }),
    circle(r, { key: "club", at: z, fill: toned(color, -0.1), stroke: null }),
  ]);
}

/** The tongue: a monitor's long and forked, flicked; a lizard's short. */
function drawTongue(
  b: ReptileBuild,
  cam: Camera,
  st: readonly Station[],
  mo: Motion,
): Element {
  const root = onRun(st, 0.03, 180, 0.4);
  const t = st[1]!.t;
  const u = st[1]!.u;
  const l = st[1]!.l;
  const forked = b.head === "monitor";
  const len =
    mo.tongue * (forked ? 0.9 : 0.25) * HEADS[b.head].len * LENGTH * b.q.length;
  const dir = norm3(add3(t, scale3(u, -0.15 + 0.25 * mo.lash)));
  const fork = add3(root, scale3(dir, len * (forked ? 0.7 : 1)));
  const w = 0.14 * st[4]!.rx;
  const color = b.colors.tongue;
  const els: Element[] = [
    path(P.polyline([project(cam, root), project(cam, fork)]), {
      key: "stem",
      color,
      width: w,
      cap: "round",
    }),
  ];
  if (forked) {
    const tine = (sd: number): V3 =>
      add3(
        fork,
        scale3(
          norm3(add3(add3(dir, scale3(l, 0.5 * sd)), scale3(u, 0.3 * sd))),
          len * 0.34,
        ),
      );
    els.push(
      path(
        P.polyline([
          project(cam, tine(1)),
          project(cam, fork),
          project(cam, tine(-1)),
        ]),
        { key: "fork", color, width: w * 0.7, cap: "round", join: "round" },
      ),
    );
  }
  return group({ key: "tongue" }, els);
}

// ----- Crest, scutes, dewlap, frill --------------------------------------------------

/** Spines or scutes standing up off the back along a run of the body. */
/** Whether a place along the body is in the gap a dropped tail broke across. */
function inGap(body: Body, s: number): boolean {
  const k = body.cut;
  return k !== undefined && s >= body.pl.s[k]! && s <= body.pl.s[k + 1]!;
}

function drawRidge(
  cam: Camera,
  body: Body,
  key: string,
  color: string,
  from: number,
  to: number,
  count: number,
  height: (u: number) => number,
  theta: number,
  lean: number,
): Element | null {
  const { st, pl } = body;
  const els: Element[] = [];
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    const s = lerp(from, to, u);
    if (inGap(body, s)) {
      continue;
    }
    const x = stationAt(pl, st, s);
    if (facingAt(cam, x, theta) < -0.3) {
      continue;
    }
    const hgt = height(u);
    if (hgt <= 0) {
      continue;
    }
    const base = surface(x, theta, 0.94);
    const half = (0.5 * (to - from) * pl.L) / count;
    const up = norm3(
      add3(
        scale3(x.u, libm.cos((theta * Math.PI) / 180)),
        scale3(x.l, libm.sin((theta * Math.PI) / 180)),
      ),
    );
    const a = add3(base, scale3(x.t, half));
    const z = add3(base, scale3(x.t, -half));
    const tip = add3(base, add3(scale3(up, hgt), scale3(x.t, -lean * hgt)));
    els.push(
      polygon([project(cam, a), project(cam, tip), project(cam, z)], {
        key: `${key}${i}`,
        fill: color,
        stroke: null,
      }),
    );
  }
  return els.length === 0 ? null : group({ key, container: false }, els);
}

/**
 * A chameleon's crest: a row of cone scales edge to edge along the back
 * from the nape to the middle of the tail, each cone's foot on the
 * back's own line at both its corners, dwindling down the tail.
 */
function drawCones(
  b: ReptileBuild,
  cam: Camera,
  body: Body,
  color: string,
): Element | null {
  const { st, pl } = body;
  const from = CASQUE.nape * pl.hl;
  const to = lerp(pl.hip, 1, 0.5);
  const count = 44;
  const els: Element[] = [];
  for (let i = 0; i < count; i++) {
    const s = (k: number): number => lerp(from, to, (i + k) / count);
    if (inGap(body, s(0.5))) {
      continue;
    }
    const x = stationAt(pl, st, s(0.5));
    if (facingAt(cam, x, 0) < -0.3) {
      continue;
    }
    const u = (i + 0.5) / count;
    const tall =
      0.62 *
      pl.R *
      b.q.crest *
      lerp(0.5, 1, smoothstep(u / 0.1)) *
      (1 - 0.8 * u * u);
    // Square to the back where it stands, which rises and falls against
    // the spine as the trunk deepens, leaning a little toward the tail.
    const a = alongBody(pl, st, s(0), 0, 0.985);
    const z = alongBody(pl, st, s(1), 0, 0.985);
    const ahead = norm3(sub3(a, z));
    const up = norm3(sub3(x.u, scale3(ahead, dot3(x.u, ahead))));
    const tip = add3(
      alongBody(pl, st, s(0.5), 0),
      add3(scale3(up, tall), scale3(ahead, -0.3 * tall)),
    );
    els.push(
      polygon([project(cam, a), project(cam, tip), project(cam, z)], {
        key: `crest${i}`,
        fill: color,
        stroke: null,
      }),
    );
  }
  return els.length === 0
    ? null
    : group({ key: "crest", container: false }, els);
}

function drawDewlap(
  b: ReptileBuild,
  cam: Camera,
  body: Body,
  display: number,
  color: string,
): Element | null {
  const { st, pl } = body;
  const size = b.q.dewlap * pl.R * (0.55 + 1.1 * display);
  const top: Vec[] = [];
  const bottom: Vec[] = [];
  const from = 0.35 * pl.hl;
  const to = pl.sh + 0.02;
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    const x = stationAt(pl, st, lerp(from, to, u));
    const p = surface(x, 180, 0.9);
    // A rounded flap, deepest a little ahead of its middle.
    const hang = size * libm.pow(libm.sin(Math.PI * libm.pow(u, 1.3)), 1.4);
    top.push(project(cam, p));
    bottom.push(project(cam, add3(p, scale3(x.u, -hang))));
  }
  return group({ key: "dewlap" }, [
    polygon([...top, ...bottom.reverse()], {
      key: "flap",
      fill: color,
      stroke: null,
    }),
  ]);
}

function drawFrill(
  b: ReptileBuild,
  cam: Camera,
  body: Body,
  display: number,
  color: string,
): Element | null {
  if (display < 0.04) {
    return null;
  }
  const { st, pl } = body;
  const x = stationAt(pl, st, pl.hl + 0.012);
  const r = pl.R * (0.9 + 2.2 * display) * b.q.crest;
  const rim: Vec[] = [];
  const ribs: Element[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = (Math.PI * 2 * i) / 24;
    const p = add3(
      x.p,
      add3(scale3(x.u, r * libm.cos(a)), scale3(x.l, r * libm.sin(a))),
    );
    rim.push(project(cam, add3(p, scale3(x.t, -0.15 * r * (1 - libm.cos(a))))));
    if (i % 3 === 0 && i < 24) {
      ribs.push(
        path(P.polyline([project(cam, x.p), rim[i]!]), {
          key: `rib${i / 3}`,
          color: toned(color, -0.18),
          width: 0.012,
          cap: "round",
        }),
      );
    }
  }
  return group({ key: "frill" }, [
    polygon(rim, { key: "ruff", fill: color, stroke: null }),
    ...ribs,
  ]);
}

// ----- The legs -----------------------------------------------------------------

function drawLeg(
  b: ReptileBuild,
  cam: Camera,
  leg: Leg,
  tone: Tone,
  k: number,
): Element {
  const c = b.colors;
  const skin = tone(c.skin, k);
  const root = project(cam, leg.root);
  const joint = project(cam, leg.joint);
  const foot = project(cam, leg.foot);
  const toes: Element[] = [];
  const toeLen =
    leg.r * (b.head === "gecko" ? 1.6 : crocodilian(b) ? 1.5 : 2.1);
  const fan =
    leg.name === "fore" ? [-62, -32, -4, 24, 52] : [-50, -22, 4, 30, 62];
  const lens =
    leg.name === "fore" ? [0.55, 0.8, 1, 1, 0.75] : [0.5, 0.75, 0.95, 1.2, 0.7];
  const tips: Vec[] = [];
  if (b.feet === "grasping") {
    // Two bundles: on a branch the one on its near side, the other
    // drawn behind it (gripBehind); on the ground both.
    return group({ key: leg.key }, [
      capsule(root, joint, leg.r, leg.r * 0.78, "upper", skin, b.outline),
      capsule(
        joint,
        foot,
        leg.r * 0.78,
        leg.r * 0.55,
        "lower",
        skin,
        b.outline,
      ),
      group(
        { key: "foot" },
        grips(b, cam, leg, skin)
          .filter((g) => !g.behind)
          .map((g) => g.el),
      ),
    ]);
  }
  // The toes on the ground, fanned forward and out; a hind foot's
  // fourth toe the longest, as a lizard's is.
  const count = crocodilian(b) && leg.name === "hind" ? 4 : 5;
  for (let i = 0; i < count; i++) {
    const a = ((leg.side === -1 ? -fan[i]! : fan[i]!) * Math.PI) / 180;
    const ahead = leg.ahead;
    const dir = norm3(
      add3(
        scale3(ahead, libm.cos(a)),
        scale3([-ahead[1], ahead[0], 0], libm.sin(a)),
      ),
    );
    const tip3 = add3(leg.foot, scale3(dir, toeLen * lens[i]!));
    const tip = project(cam, [
      tip3[0],
      tip3[1],
      Math.max(0, leg.foot[2] - 0.01),
    ]);
    tips.push(tip);
    toes.push(
      path(P.polyline([foot, tip]), {
        key: `toe${i}`,
        color: skin,
        width: leg.r * 0.42,
        cap: "round",
      }),
    );
    if (b.feet === "pads") {
      toes.push(
        circle(leg.r * 0.34, {
          key: `pad${i}`,
          at: tip,
          fill: toned(skin, 0.06),
          stroke: null,
        }),
      );
    } else {
      const d = Math.hypot(tip[0] - foot[0], tip[1] - foot[1]) || 1;
      const claw: Vec = [
        tip[0] + ((tip[0] - foot[0]) / d) * leg.r * 0.35,
        tip[1] + ((tip[1] - foot[1]) / d) * leg.r * 0.35,
      ];
      toes.push(
        path(P.polyline([tip, claw]), {
          key: `claw${i}`,
          color: apart(c.claws, skin),
          width: leg.r * 0.18,
          cap: "round",
        }),
      );
    }
  }
  const footEls: Element[] = [];
  if (b.feet === "webbed" && leg.name === "hind") {
    footEls.push(
      polygon([foot, ...tips], {
        key: "web",
        fill: stepOn(skin, 0.06),
        stroke: null,
      }),
    );
  }
  footEls.push(...toes);
  return group({ key: leg.key }, [
    capsule(root, joint, leg.r, leg.r * 0.78, "upper", skin, b.outline),
    capsule(joint, foot, leg.r * 0.78, leg.r * 0.55, "lower", skin, b.outline),
    group({ key: "foot" }, footEls),
  ]);
}

/**
 * A grasping foot's two bundles of toes (zygodactyl): on a forefoot
 * three toes bound together on the inner side and two on the outer, on
 * a hind foot two inner and three outer. On a branch each closes round
 * it from its side, the bundle on the far side behind it; on the
 * ground they part forward and back.
 */
function grips(
  b: ReptileBuild,
  cam: Camera,
  leg: Leg,
  skin: string,
): { el: Element; behind: boolean }[] {
  const out: { el: Element; behind: boolean }[] = [];
  const rb = branchRadius(b);
  const above = cam.sin > 0.9;
  for (const inner of [true, false]) {
    const toes = (leg.name === "fore") === inner ? 3 : 2;
    const width = leg.r * (0.5 + 0.2 * toes);
    // The inner bundle reaches across to the side away from its leg.
    const sd = inner ? -leg.side : leg.side;
    const pts: V3[] = [];
    if (b.branch) {
      const r = rb + width / 2;
      for (let i = 0; i <= 8; i++) {
        const a = ((GRIP.wrap * i) / 8) * (Math.PI / 180);
        pts.push([
          leg.foot[0] + (inner ? 1 : -1) * 0.25 * width * (i / 8),
          sd * r * libm.sin(a),
          -rb + r * libm.cos(a),
        ]);
      }
    } else {
      const dir = inner ? leg.ahead : scale3(leg.ahead, -1);
      for (let i = 0; i <= 4; i++) {
        const k = (GRIP.ground * leg.r * i) / 4;
        pts.push(
          add3(
            add3(leg.foot, scale3(dir, k)),
            scale3(leg.out, sd * leg.side * 0.25 * k),
          ),
        );
      }
    }
    const flat = pts.map((p) => project(cam, p));
    const tip = flat[flat.length - 1]!;
    const prev = flat[flat.length - 2]!;
    const d = Math.hypot(tip[0] - prev[0], tip[1] - prev[1]) || 1;
    const claw: Vec = [
      tip[0] + ((tip[0] - prev[0]) / d) * width * 0.6,
      tip[1] + ((tip[1] - prev[1]) / d) * width * 0.6,
    ];
    out.push({
      el: group({ key: inner ? "inner" : "outer" }, [
        path(P.polyline(flat), {
          key: "toes",
          color: skin,
          width,
          cap: "round",
          join: "round",
        }),
        path(P.polyline([tip, claw]), {
          key: "claws",
          color: b.colors.claws,
          width: width * 0.4,
          cap: "round",
        }),
      ]),
      behind: b.branch && !above && sd === 1,
    });
  }
  return out;
}

/**
 * How far a grasping foot's bundles close round the branch, in degrees
 * from its top, and how long they reach on the ground, in the leg's
 * thicknesses.
 */
const GRIP = { wrap: 80, ground: 1.9 } as const;

/** The bundles a grasping foot closes round the far side of its branch. */
function gripBehind(
  b: ReptileBuild,
  cam: Camera,
  leg: Leg,
  tone: Tone,
  k: number,
): Element | null {
  const els = grips(b, cam, leg, tone(b.colors.skin, k))
    .filter((g) => g.behind)
    .map((g) => g.el);
  return els.length === 0 ? null : group({ key: `${leg.key}Grip` }, els);
}

/** The branch's radius. */
function branchRadius(b: ReptileBuild): number {
  return BRANCH.radius * 0.048 * LENGTH * b.q.length * b.q.girth;
}

/**
 * The branch it stands on, along its line under the feet, its top at
 * the ground's height: as long as the animal lying out straight, and a
 * little more, so it never changes as the animal walks or coils.
 */
function branchSpan(b: ReptileBuild): [number, number] {
  const rest = solve({
    ...b,
    stride: 0,
    shoot: 0,
    feeling: { ...b.feeling, coil: 0 },
  });
  const xs = rest.body.st.map((x) => x.p[0]);
  const pad = 0.08 * rest.body.pl.L;
  return [Math.min(...xs) - pad, Math.max(...xs) + pad];
}

function drawBranch(b: ReptileBuild, cam: Camera): Element {
  const rb = branchRadius(b);
  const [x0, x1] = branchSpan(b);
  const cy = project(cam, [0, 0, -rb])[1];
  const band = (key: string, y0: number, y1: number, fill: string): Element =>
    polygon(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      { key, fill, stroke: null },
    );
  const bark = BARK;
  return group({ key: "branch" }, [
    band("wood", cy - rb, cy + rb, bark),
    band("lit", cy + 0.35 * rb, cy + rb, toned(bark, 0.12)),
    band("shade", cy - rb, cy - 0.45 * rb, toned(bark, -0.14)),
  ]);
}

const BARK = "#6e5138";

// ----- Drawing ------------------------------------------------------------------

function solve(b: ReptileBuild) {
  const cam = cameraOf(b.view);
  const mo = motionOf(b);
  const body = bodyOf(b, mo);
  return { cam, mo, body };
}

function toneAt(cam: Camera, body: Body, p: V3): number {
  const ground = depthOf(cam, [0, 0, body.pl.R]);
  return clamp((depthOf(cam, p) - ground) / (0.16 * body.pl.L), -1, 1);
}

/** Each segment's part, skin and pieces, segment j from station j to j + 1. */
function stylesOf(b: ReptileBuild, cam: Camera, body: Body): SegmentStyle[] {
  const { st, pl } = body;
  const styles: SegmentStyle[] = [];
  for (let j = 0; j < st.length - 1; j++) {
    const s = (pl.s[j]! + pl.s[j + 1]!) / 2;
    styles.push({
      part:
        body.cut !== undefined && j > body.cut
          ? "droppedTail"
          : s >= pl.hip
            ? "tail"
            : "body",
      skin: b.colors.skin,
      pieces: [
        ...piecesBetween(
          stripsAt(b, pl, pl.s[j]!, s),
          stripsAt(b, pl, pl.s[j + 1]!, s),
        ),
        ...bandsIn(b, pl, pl.s[j]!, pl.s[j + 1]!),
      ],
      tone: toneAt(cam, body, st[j]!.p),
    });
  }
  return styles;
}

/** The side of the head the camera sees, -1 or 1. */
function nearSide(cam: Camera, st: readonly Station[]): -1 | 1 {
  return facingAt(cam, st[6]!, -90) >= facingAt(cam, st[6]!, 90) ? -1 : 1;
}

/**
 * The line of the lips on the near side, as far as it faces the camera;
 * `st` the head's stations. From above the lips lie under the head.
 */
function lipsLine(cam: Camera, st: readonly Station[]): Vec[] {
  const side = nearSide(cam, st);
  const lips: Vec[] = [];
  for (let i = 0; i <= HEAD - 1; i++) {
    const u = i / HEAD;
    if (facingAt(cam, st[i]!, side * LIPS) > -0.2) {
      lips.push(project(cam, onRun(st, u, side * LIPS)));
    }
  }
  return lips;
}

/** The parts the view may hide: the mouth is the lips' line. */
const VIEWED = ["mouth", "belly"];

/**
 * Which of the parts the view may hide the whole animal's drawing draws,
 * by its own tests: the lips' line, and the belly's scales on the body
 * behind the head, as drawReptile draws them.
 */
function drawnIn(b: ReptileBuild): Set<string> {
  const { cam, body } = solve(b);
  const { st } = body;
  const out = new Set<string>();
  if (lipsLine(cam, st.slice(0, HEAD + 1)).length > 1) {
    out.add("mouth");
  }
  const segments: number[] = [];
  for (let j = HEAD; j < st.length - 1; j++) {
    if (j !== body.cut) {
      segments.push(j);
    }
  }
  if (drawsPart(cam, st, stylesOf(b, cam, body), segments, "belly")) {
    out.add("belly");
  }
  return out;
}

export function drawReptile(b: ReptileBuild, rootKey = "reptile"): Element[] {
  if (b.organ !== undefined) {
    return placed(b, rootKey, drawClose(b));
  }
  const { cam, mo, body } = solve(b);
  const { st, pl } = body;
  const tone = tonerOf();
  const n = st.length;
  const f = b.feeling;
  const items: Drawn[] = [];
  const drawn: number[] = [];
  for (let j = HEAD; j < n - 1; j++) {
    // The segment a dropped tail broke across is the gap between the two.
    if (j === body.cut) {
      continue;
    }
    drawn.push(j);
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
      reach: 3 * pl.R + (pl.s[j + 1]! - pl.s[j]!) * pl.L,
    });
  }
  const { order, over } = drawOrder(items);
  const which = (i: number): number => drawn[i]!;
  const styles = stylesOf(b, cam, body);
  const under = new Map<number, number[]>();
  for (const [i, list] of over) {
    under.set(which(i), list.map(which));
  }
  const segOrder = order.map(which);
  const segs = drawSegments(cam, st, styles, segOrder, under, tone, b.outline, {
    tol: TOL,
    ...(body.cut === undefined ? {} : { ends: new Set([body.cut - 1]) }),
  });
  const above = cam.sin > 0.9;
  const legEl = (leg: Leg) =>
    drawLeg(
      b,
      cam,
      leg,
      tone,
      toneAt(cam, body, leg.root) + (leg.side === 1 && !above ? -0.6 : 0),
    );
  // From the side the far legs are behind the body and the near ones in
  // front of it; from above every leg is under the body's edge.
  const far = body.legs.filter((l) => above || l.side === 1);
  const near = body.legs.filter((l) => !above && l.side === -1);
  const out: Element[] = [];
  if (b.branch) {
    // The bundles closing round the branch's far side, behind it.
    if (b.feet === "grasping") {
      for (const leg of body.legs) {
        const g = gripBehind(
          b,
          cam,
          leg,
          tone,
          toneAt(cam, body, leg.root) + (leg.side === 1 ? -0.6 : 0),
        );
        if (g !== null) {
          out.push(g);
        }
      }
    }
    out.push(drawBranch(b, cam));
  }
  out.push(...far.map(legEl));
  const ridgeColor = tone(b.colors.crest, 0.2);
  if (b.frill) {
    const fr = drawFrill(b, cam, body, f.display, b.colors.crest);
    if (fr !== null && !above) {
      out.push(fr);
    }
  }
  for (const j of segOrder) {
    out.push(segs.get(j)!);
  }
  if (b.scutes) {
    // Rows of bony scutes down the back, and two crests down the tail
    // that join near its end, as a crocodile's do.
    const scutes: Element[] = [];
    for (const sd of [-1, 1] as const) {
      const ridge = drawRidge(
        cam,
        body,
        sd > 0 ? "scutesL" : "scutesR",
        ridgeColor,
        pl.sh + 0.02,
        pl.hip,
        12,
        () => 0.12 * pl.R,
        sd * 22,
        0,
      );
      if (ridge !== null) {
        scutes.push(ridge);
      }
      const tailRidge = drawRidge(
        cam,
        body,
        sd > 0 ? "tailCrestL" : "tailCrestR",
        ridgeColor,
        pl.hip,
        lerp(pl.hip, 1, 0.55),
        12,
        (u) => 0.32 * pl.R * (1 - 0.5 * u),
        sd * 14,
        0.25,
      );
      if (tailRidge !== null) {
        scutes.push(tailRidge);
      }
    }
    const end = drawRidge(
      cam,
      body,
      "tailCrest",
      ridgeColor,
      lerp(pl.hip, 1, 0.55),
      0.96,
      9,
      (u) => 0.2 * pl.R * (1 - 0.8 * u),
      0,
      0.25,
    );
    if (end !== null) {
      scutes.push(end);
    }
    out.push(group({ key: "scutes" }, scutes));
  }
  if (b.crest && b.head === "chameleon") {
    const cones = drawCones(b, cam, body, ridgeColor);
    if (cones !== null) {
      out.push(group({ key: "crest" }, [cones]));
    }
  } else if (b.crest) {
    // A row of spines from the nape down the back and the tail.
    const ridge = drawRidge(
      cam,
      body,
      "crest",
      ridgeColor,
      pl.hl + 0.01,
      lerp(pl.hip, 1, 0.5),
      30,
      (u) =>
        pl.R *
        0.62 *
        b.q.crest *
        (u < 0.18 ? 0.5 + (0.5 * u) / 0.18 : 1 - (0.85 * (u - 0.18)) / 0.82),
      0,
      0.35,
    );
    if (ridge !== null) {
      out.push(group({ key: "crest" }, [ridge]));
    }
  }
  if (b.frill && above) {
    const fr = drawFrill(b, cam, body, f.display, b.colors.crest);
    if (fr !== null) {
      out.push(fr);
    }
  }
  out.push(drawHead(b, cam, body, mo, toneAt(cam, body, st[6]!.p), tone));
  if (b.dewlap && !above) {
    const d = drawDewlap(b, cam, body, f.display, tone(b.colors.dewlap, 0));
    if (d !== null) {
      out.push(d);
    }
  }
  out.push(...near.map(legEl));
  return placed(b, rootKey, out);
}

/** Its parts under the root, facing its way and turned as it turns. */
function placed(b: ReptileBuild, rootKey: string, out: Element[]): Element[] {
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

function turnedX(turn: NonNullable<ReptileBuild["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

export function reptileAnchors(b: ReptileBuild): Record<string, Vec> {
  if (b.organ !== undefined) {
    return placedAnchors(b, closeAnchors(b));
  }
  const { cam, mo, body } = solve(b);
  const { st, pl } = body;
  const h = HEADS[b.head];
  const head = st.slice(0, HEAD + 1);
  const mid = stationAt(pl, st, (pl.sh + pl.hip) / 2);
  const fore = body.legs.find((l) => l.key === "foreleg")!;
  const tongueLen =
    mo.tongue * (b.head === "monitor" ? 0.9 : 0.25) * h.len * pl.L;
  // The mouth is on the lips' line on the side the camera sees, as
  // drawn: the far side's lips project onto the top of the head.
  const side = nearSide(cam, st);
  const out: Record<string, Vec> = {
    nose: project(cam, st[0]!.p),
    mouth: project(cam, onRun(head, 0.45, side * LIPS)),
    eye: project(cam, onRun(head, h.eyeAt, -h.eyeTheta)),
    // The top of the head; under a casque, which is a part of its own,
    // the face before the eye.
    head: project(
      cam,
      b.casque ? onRun(head, 0.26, side * 60) : onRun(head, 0.6, 0),
    ),
    tongue:
      mo.shot > 0.005
        ? project(cam, shotOf3(b, body, mo.shot).tip)
        : project(cam, add3(st[0]!.p, scale3(st[1]!.t, tongueLen))),
    back: project(cam, surface(mid, 0)),
    belly: project(cam, surface(mid, 180)),
    foot: project(cam, fore.foot),
    tail: project(cam, st[st.length - 1]!.p),
    ...(b.casque ? { casque: project(cam, casqueTop(b, body)) } : {}),
    ...(body.cut === undefined
      ? {}
      : {
          // The stump's end, and the middle of the piece that fell.
          breakPoint: project(cam, st[body.cut]!.p),
          droppedTail: project(
            cam,
            st[Math.round((body.cut + 1 + st.length - 1) / 2)]!.p,
          ),
        }),
  };
  // A part not drawn now has no anchor (absentOf says when it shows).
  const drawn = drawnIn(b);
  for (const away of [
    ...Object.keys(momentAbsent(b)),
    ...VIEWED.filter((p) => !drawn.has(p)),
  ]) {
    delete out[away];
  }
  return placedAnchors(b, out);
}

/** Anchors drawn facing right, placed as the drawing is. */
function placedAnchors(
  b: ReptileBuild,
  out: Record<string, Vec>,
): Record<string, Vec> {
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
 * The layout box: the body lying and raised high, and mid-stride both
 * ways, so it holds the animal in any mood or step and never moves.
 */
export function reptileBounds(
  b: ReptileBuild,
): readonly [number, number, number, number] {
  if (b.organ !== undefined) {
    const box = closeBounds(b);
    return b.facing === "left" ? mirrored(box) : box;
  }
  const pts: Vec[] = [];
  // A prehensile tail held out, rolled up and between, however its
  // mood or coil holds it now, so the box stays put as it coils; others
  // as they lie.
  const coils = b.prehensile ? [0, 0.25, 0.5, 0.75, 1] : [0];
  // A tail that can drop, through its fall and wriggling.
  const drops = b.autotomy ? Array.from({ length: 25 }, (_, i) => i / 24) : [0];
  for (const feeling of [
    REPTILE_MOOD_TABLE.basking!,
    REPTILE_MOOD_TABLE.threatening!,
  ]) {
    for (const [coil, drop] of coils.flatMap((c) =>
      drops.map((d) => [c, d] as const),
    )) {
      for (const stride of [0, 0.25, 0.75]) {
        const r = solve({
          ...b,
          feeling: b.prehensile ? { ...feeling, coil } : feeling,
          drop,
          stride,
          flick: 0,
          shoot: 0,
          open: 0,
        });
        for (const x of r.body.st) {
          const c = project(r.cam, x.p);
          const R = Math.max(x.rx, x.ry);
          pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
        }
        for (const leg of r.body.legs) {
          const c = project(r.cam, leg.foot);
          const R = 2.4 * leg.r;
          pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
        }
        if (b.casque) {
          pts.push(project(r.cam, casqueTop(b, r.body)));
        }
        if (b.shoot !== 0) {
          // A tongue shooting is held in whole, at its full reach.
          const { tip, r: club } = shotOf3(b, r.body, 1);
          const c = project(r.cam, tip);
          pts.push([c[0] - club, c[1] - club], [c[0] + club, c[1] + club]);
        }
      }
    }
  }
  if (b.branch) {
    const rb = branchRadius(b);
    const [x0, x1] = branchSpan(b);
    const cam = cameraOf(b.view);
    const cy = project(cam, [0, 0, -rb])[1];
    pts.push([x0, cy - rb], [x1, cy + rb]);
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
    snout: z.number().positive().max(3).default(1),
    legs: z.number().positive().max(3).default(1),
    tail: z.number().positive().max(3).default(1),
    tailGirth: z.number().positive().max(3).default(1),
    eye: z.number().positive().max(3).default(1),
    crest: z.number().positive().max(3).default(1),
    dewlap: z.number().positive().max(3).default(1),
    marks: z.number().positive().max(3).default(1),
    depth: z.number().positive().max(3).default(1),
    arch: z.number().min(0).max(3).default(0),
    casque: z.number().positive().max(3).default(1),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  head: z.enum(REPTILE_HEADS).default("lizard"),
  pupil: z.enum(PUPILS).default("round"),
  feet: z.enum(REPTILE_FEET).default("claws"),
  crest: z.boolean().default(false),
  scutes: z.boolean().default(false),
  dewlap: z.boolean().default(false),
  frill: z.boolean().default(false),
  teeth: z.boolean().default(false),
  shield: z.boolean().default(false),
  casque: z.boolean().default(false),
  prehensile: z.boolean().default(false),
  /** A tail that breaks off across fracture planes, as its sources say. */
  autotomy: z.boolean().default(false),
  dropTail: z.number().optional(),
  /** How far a chameleon's tongue reaches, in snout-vent lengths. */
  reach: z.number().positive().max(3).default(1.4),
  markings: z.enum(REPTILE_MARKINGS).default("none"),
  marks: z.number().int().min(1).max(60).optional(),
  proportions,
  color: z.string().default("#6f7a48"),
  belly: z.string().optional(),
  accent: z.string().optional(),
  crestColor: z.string().optional(),
  dewlapColor: z.string().optional(),
  iris: z.string().optional(),
  tongue: z.string().optional(),
  claws: z.string().optional(),
  /** The skin, marks and belly a display turns to. */
  displayColor: z.string().optional(),
  displayAccent: z.string().optional(),
  displayBelly: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  raise: z.number().optional(),
  lift: z.number().optional(),
  gape: z.number().optional(),
  display: z.number().optional(),
  gait: z.enum(REPTILE_GAITS).default("sprawl"),
  organ: z.enum(REPTILE_ORGANS).optional(),
  shunt: z.number().optional(),
  stride: z.number().default(0),
  flick: z.number().default(0),
  coil: z.number().optional(),
  branch: z.boolean().default(false),
  gaze: z.number().min(-90).max(90).optional(),
  gazeFar: z.number().min(-90).max(90).optional(),
  scan: z.number().default(0),
  shoot: z.number().default(0),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const MARKS = { spots: 9, bands: 10, tailBands: 7 } as const;

function reptileFeeling(p: Props): ReptileFeeling {
  const m = REPTILE_MOOD_TABLE[p.mood];
  if (m === undefined || !REPTILE_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, REPTILE_MOODS)}; a Reptile's moods are ${REPTILE_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    raise: clamp(p.raise ?? m.raise),
    head: clamp(p.lift ?? m.head),
    gape: clamp(p.gape ?? m.gape),
    display: clamp(p.display ?? m.display),
    tongue: m.tongue,
    coil: clamp(p.coil ?? m.coil),
  };
}

function buildOf(p: Props): ReptileBuild {
  if (p.marks !== undefined && p.markings === "none") {
    throw new RenderError(
      `"marks" counts spots or bands, and this reptile has none: give "markings" too, such as {"markings": "bands", "marks": ${p.marks}}`,
      "marks",
    );
  }
  const shows =
    p.displayColor !== undefined ||
    p.displayAccent !== undefined ||
    p.displayBelly !== undefined;
  if (p.display !== undefined && !p.dewlap && !p.frill && !shows) {
    throw new RenderError(
      `"display" lowers a dewlap, spreads a frill or turns the skin to its display colors, and this reptile has none of them: give "dewlap": true, "frill": true or "displayColor", or leave "display" out`,
      "display",
    );
  }
  for (const [key, given] of [
    ["gaze", p.gaze !== undefined],
    ["gazeFar", p.gazeFar !== undefined],
    ["scan", p.scan !== 0],
    ["shoot", p.shoot !== 0],
    ["casque", p.casque],
  ] as const) {
    if (given && p.head !== "chameleon") {
      throw new RenderError(
        key === "shoot"
          ? `"shoot" counts shots of a chameleon's tongue, and a ${p.head}'s tongue does not shoot: give "head": "chameleon", or leave "shoot" out`
          : key === "casque"
            ? `"casque" is the helmet over a chameleon's head, which a ${p.head}'s head has not: give "head": "chameleon", or leave "casque" out`
            : `"${key}" turns a chameleon's turret eyes, each its own way, and a ${p.head}'s eyes do not turn so: give "head": "chameleon", or leave "${key}" out`,
        key,
      );
    }
  }
  if (p.dropTail !== undefined && !p.autotomy) {
    throw new RenderError(
      `"dropTail" breaks a tail off across its fracture planes, and this reptile is not given them: give "autotomy": true for a lizard whose sources say it drops its tail, or leave "dropTail" out`,
      "dropTail",
    );
  }
  if (p.dropTail !== undefined && (p.dropTail < 0 || p.dropTail > 1)) {
    throw new RenderError(
      `"dropTail" goes from a whole tail, 0, through its breaking off to the piece lying still, 1, not ${p.dropTail}`,
      "dropTail",
    );
  }
  if (p.dropTail !== undefined && p.coil !== undefined) {
    throw new RenderError(
      `"dropTail" breaks off a tail held out, and "coil" rolls one up: leave one of them out`,
      "dropTail",
    );
  }
  if (p.coil !== undefined && !p.prehensile) {
    throw new RenderError(
      `"coil" rolls up a prehensile tail, and this reptile's tail is not one: give "prehensile": true, or leave "coil" out`,
      "coil",
    );
  }
  if (p.branch && p.gait !== "sprawl") {
    throw new RenderError(
      `"branch" stands it on a branch, and "gait": "${p.gait}" is a crocodilian's walk on the ground: leave "gait" out, or leave "branch" out`,
      "branch",
    );
  }
  if (p.flick !== 0 && p.head !== "monitor") {
    throw new RenderError(
      `"flick" counts flicks of a forked tongue, which a monitor's head has and a ${p.head}'s does not: give "head": "monitor", or leave "flick" out`,
      "flick",
    );
  }
  if (p.gait !== "sprawl" && !crocodilian(p)) {
    throw new RenderError(
      `"gait": "${p.gait}" is a crocodilian's walk, and a ${p.head}'s legs sprawl: give "head": "crocodile" or "alligator", or leave "gait" out`,
      "gait",
    );
  }
  if (p.gait !== "sprawl" && p.raise !== undefined) {
    throw new RenderError(
      `"raise" lifts a sprawling reptile's belly, and "gait": "${p.gait}" holds it ${p.gait === "high" ? "high on straight legs" : "on the ground"}: leave "raise" out, or leave "gait" out`,
      "raise",
    );
  }
  if (p.organ !== undefined) {
    if (!crocodilian(p)) {
      throw new RenderError(
        p.organ === "heart"
          ? `"organ": "heart" draws a crocodilian's heart, four-chambered with two aortas, and a ${p.head}'s has one ventricle, not drawn here: give "head": "crocodile" or "alligator"`
          : `"organ": "palate" cuts a crocodilian's head down its middle through its secondary palate, which a ${p.head} lacks: give "head": "crocodile" or "alligator"`,
        "organ",
      );
    }
    for (const [key, given] of [
      ["stride", p.stride !== 0],
      ["gait", p.gait !== "sprawl"],
      ["view", p.view !== "side"],
      ["branch", p.branch],
    ] as const) {
      if (given) {
        throw new RenderError(
          `"${key}" poses the whole animal, and "organ": "${p.organ}" draws ${p.organ === "heart" ? "its heart" : "its head cut open"} up close: leave "${key}" out, or leave "organ" out`,
          key,
        );
      }
    }
    if (p.organ === "palate" && p.shunt !== undefined) {
      throw new RenderError(
        `"shunt" turns the heart's blood past the lungs, drawn with "organ": "heart": leave "shunt" out of the palate`,
        "shunt",
      );
    }
  } else if (p.shunt !== undefined) {
    throw new RenderError(
      `"shunt" turns a crocodilian's blood past its lungs, which its heart shows up close: give "organ": "heart" with it`,
      "shunt",
    );
  }
  const feeling = reptileFeeling(p);
  // A display turns the colors toward its own as far as it shows.
  const shown = (rest: string, to: string | undefined): string =>
    to === undefined || feeling.display === 0
      ? rest
      : mix(rest, named(to, {}), feeling.display);
  const skin = shown(named(p.color, {}), p.displayColor);
  const restSkin = named(p.color, {});
  return {
    head: p.head,
    pupil: p.pupil,
    feet: p.feet,
    crest: p.crest,
    scutes: p.scutes,
    dewlap: p.dewlap,
    frill: p.frill,
    teeth: p.teeth,
    shield: p.shield,
    markings: p.markings,
    marks: p.marks ?? (p.markings === "none" ? 0 : MARKS[p.markings]),
    q: p.proportions,
    colors: {
      skin,
      belly: shown(
        p.belly === undefined
          ? mix(restSkin, "#ece4c8", 0.5)
          : named(p.belly, {}),
        p.displayBelly,
      ),
      accent: shown(
        p.accent === undefined ? toned(restSkin, -0.22) : named(p.accent, {}),
        p.displayAccent,
      ),
      crest:
        p.crestColor === undefined
          ? toned(skin, 0.04)
          : named(p.crestColor, {}),
      dewlap:
        p.dewlapColor === undefined
          ? toned(skin, 0.06)
          : named(p.dewlapColor, {}),
      iris: p.iris === undefined ? "#c9a64a" : named(p.iris, {}),
      tongue:
        p.tongue === undefined
          ? p.head === "monitor"
            ? "#e2c54a"
            : "#d8707a"
          : named(p.tongue, {}),
      claws: p.claws === undefined ? toned(skin, -0.3) : named(p.claws, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling,
    gait: p.gait,
    ...(p.organ === undefined ? {} : { organ: p.organ }),
    shunt: clamp(p.shunt ?? 0),
    stride: p.stride,
    flick: p.flick,
    open: p.gape,
    view: p.view,
    facing: p.facing,
    casque: p.casque,
    prehensile: p.prehensile,
    branch: p.branch,
    gaze: p.gaze ?? 0,
    gazeFar: p.gazeFar ?? 0,
    scan: p.scan,
    shoot: p.shoot,
    reach: p.reach,
    autotomy: p.autotomy,
    drop: p.organ === undefined ? (p.dropTail ?? 0) : 0,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): ReptileBuild {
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
  const about = middle(reptileBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(reptileBounds(b)) },
  };
}

/**
 * The parts the whole animal does not draw now, each with when it
 * shows: those the view hides, and those drawn at other moments.
 */
function absentOf(b: ReptileBuild): Record<string, string> {
  if (b.organ !== undefined) {
    return {};
  }
  return unseenIn(
    VIEWED,
    b.view,
    VIEWS,
    (view) => drawnIn({ ...b, view }),
    momentAbsent(b),
  );
}

/**
 * The parts drawn only at other moments, each with when it shows. The
 * tongue is drawn only while it is out, a monitor's flicked; a gaping
 * mouth shows its lining, not a tongue.
 */
function momentAbsent(b: ReptileBuild): Record<string, string> {
  if (b.organ !== undefined) {
    return {};
  }
  const out: Record<string, string> = {};
  const mo = motionOf(b);
  if (mo.tongue <= 0.02 && mo.shot <= 0.005) {
    out["tongue"] = crocodilian(b)
      ? `a crocodilian's tongue lies on the floor of its mouth, so it is not drawn from outside, even with the jaws open; the head cut open shows it: give "organ": "palate"`
      : b.head === "chameleon"
        ? b.shoot === 0
          ? `a chameleon's tongue is drawn while it shoots: count shots with "shoot", each out to "reach" snout-vent lengths and back`
          : `a chameleon's tongue is out over each count of "shoot" and in on whole counts, and shoot is ${Math.round(b.shoot * 100) / 100} here`
        : b.head !== "monitor"
          ? `a ${b.head}'s tongue is not drawn from outside; only a monitor's forked tongue flicks out and a chameleon's shoots: give "head": "monitor" or "chameleon"`
          : b.flick !== 0
            ? `a monitor's tongue is out over each count of "flick" and in on whole counts, and flick is ${Math.round(b.flick * 100) / 100} here`
            : `a monitor's tongue is drawn while it is out: count flicks with "flick", or give "mood": "alert"`;
  }
  if (b.head === "chameleon") {
    out["ear"] = `a chameleon has no ear opening, so none is drawn`;
  }
  if (b.drop === 0) {
    out["droppedTail"] = b.autotomy
      ? `its tail is whole: give "dropTail" above 0 to break it off`
      : `this reptile's sources do not say it drops its tail, so it is not given "autotomy" and its tail stays whole`;
  }
  return out;
}

export const Reptile = component({
  describe:
    "A lizard or crocodilian. Built from its parts, its legs sprawled: asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. view: side (the default) or above. head: lizard, monitor (long, a forked tongue), crocodile (a long flat snout, eyes on top), alligator (a crocodile's, its snout broad and rounded, its lower teeth hidden when shut) gecko (broad, big-eyed) or chameleon (gaze, gazeFar -90 to 90 turn each eye; scan counts looks); pupil: round or slit; feet: claws, pads, webbed or grasping; crest, scutes, dewlap, frill, teeth, shield (the cheek scale under an iguana's ear), casque, prehensile (coil 0 to 1), branch: true; autotomy: true for a lizard whose sources say it drops its tail, and dropTail 0 to 1 breaks it off across a fracture plane in its middle part, the piece falling behind and wriggling, still by 1. shoot counts a chameleon's tongue shots, to reach snout-vent lengths. markings: none, spots, bands, tailBands, with marks (how many) in accent. proportions scales length, girth, head, snout, legs, tail, tailGirth (a tail thick at its base, as one that stores fat), eye, crest, dewlap, marks, depth, casque from 1, arch from 0. color, belly, crestColor, dewlapColor, iris, tongue, claws; displayColor, displayAccent, displayBelly to display. mood: calm, alert (raised, head up), basking (belly down, legs out), threatening (high, mouth open, dewlap or frill out); or drive raise, lift (the head), gape and display (0 to 1), each winning over the mood. stride counts steps of the walk, the trunk bending side to side: animate a param from 0 to 3 for three. gait: sprawl (the default), or a crocodilian's high (the high walk, legs under the body, belly and tail's base off the ground) or belly (the belly run, sliding on the belly, legs rowing at its sides). organ draws a crocodilian up close instead: heart (from below and cut open, the animal's right on the left: four chambers; the pulmonary artery and the left aorta leave the right ventricle, the right aorta the left ventricle; where the aortas cross, the foramen of Panizza; the cog-tooth valve in the pulmonary artery's mouth; drive shunt 0 to 1 to close it and send the right ventricle's blood past the lungs, out the left aorta to the gut) or palate (the head cut down its middle: the nasal passage from the nostrils over the secondary palate to the internal nostrils behind the palatal valve, which stays shut however far gape opens the jaws). flick counts a monitor's tongue flicks. facing: right or left. Anchors: nose, mouth, eye, head, tongue, back, belly, foot, tail, casque, and once a tail is dropped breakPoint (the stump's end) and droppedTail; the tongue is named only while it is out (flicked, alert or shot), the mouth only from the side. Keyed parts: head, eye, jaw, teeth, tongue, ear, nostrils, body, belly, pattern, tail, droppedTail, foreleg, hindleg, forelegFar, hindlegFar, foot, crest, scutes, dewlap, frill, casque, branch. Up close, the heart's anchors are heart, lungs, head, gut, body, foramen and valve, its parts heart (the ventricles), rightAtrium, leftAtrium, rightVentricle, leftVentricle, septum, venaCava, pulmonaryVeins, pulmonaryArtery, cogToothValve, leftAorta, rightAorta, foramenOfPanizza, carotid, celiacArtery, dorsalAorta; the palate's anchors nose, mouth, eye, head, palate, throat and lungs, its parts head, jaw, skullBone, brain, eye, nostrils, nasalPassage, secondaryPalate, choana, mouth, teeth, tongue, palatalValve (velumPalati, gularValve), pharynx, glottis, trachea, esophagus, dentary, vertebrae, spinalCord.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawReptile(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => reptileAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => reptileBounds(buildOf(p)),
});
