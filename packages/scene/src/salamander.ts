/**
 * Salamander: a salamander or a newt (Caudata), built from its parts,
 * seen from the side and a little above or from straight above
 * (notebooks/assets.md, "Salamander").
 *
 * A salamander keeps the tetrapod's first body plan: a long trunk on
 * four short legs sprawled to the sides, a long tail, a broad flat head.
 * Its body is a tube in 3D, as Reptile's is (tube.ts): a spine of
 * stations from the snout to the tip of the tail, each an ellipse. The
 * legs are two bones each, from the shoulder or hip out and down to a
 * foot, four fingers on the hand and five toes on the foot, none
 * clawed. Lengths are measured over the snout-vent length.
 *
 * It moves by bending its body from side to side. Walking (`stride`),
 * the trunk bends as a standing wave, its nodes at the girdles, so the
 * shoulder and hip of a stepping side swing forward with its feet, the
 * feet in diagonal pairs. Swimming (`swim`), the legs fold back along
 * the body and a wave travels from the head down the tail, growing as
 * it goes.
 *
 * An axolotl never metamorphoses: it breeds with the larva's external
 * gills, three stalks either side of its head fringed with filaments,
 * and its fin, running from behind the head down the back and round the
 * tail (neoteny). `metamorphose` takes such an animal through the
 * change it can be brought to: the gills and the fin shrink away.
 *
 * `stage` takes a newt through its life, and `regrow` grows an axolotl's
 * foreleg back after it is cut (salamander-life.ts).
 */

import {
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
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import type { Life, SalamanderYoung } from "./salamander-life.ts";
import {
  CLOSE_AT,
  CLOSE_BOX,
  REGROW,
  SALAMANDER_ADULT,
  SALAMANDER_STAGES,
  drawCloseLeg,
  drawEgg,
  drawRegrowth,
  lifeAt,
} from "./salamander-life.ts";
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
  cross3,
  capsule,
  depthOf,
  drawOrder,
  drawSegments,
  facingAt,
  framed,
  norm3,
  onRun,
  piecesBetween,
  profile,
  project,
  scale3,
  strip,
  surface,
  tonerOf,
  twoBone3,
} from "./tube.ts";

const DARK = "#17120f";
const SCLERA = "#fbfaf7";
/** The snout-vent length, in the drawing's units. */
const SVL = 2.4;
/** An egg's size and height on the page, its leaf's half height. */
const EGG_R = 0.62;
const EGG_AT = 0.62;
/** How far an outline may stray from its sampled points. */
const TOL = SVL / 1000;

const polygon = (
  pts: readonly Vec[],
  opts?: Parameters<typeof exactly>[1],
): ReturnType<typeof exactly> => exactly(P.simplifiedLoop(pts, TOL), opts);

const STATIONS = 90;
/** The head's stations, from the snout back to the gular fold. */
const HEAD = 14;
/** The belly's edge either side of the ventral midline, in degrees round the body. */
const BELLY = 118;

// ----- The build ------------------------------------------------------------

export const SALAMANDER_FINS = ["none", "tail", "back"] as const;
export const SALAMANDER_MARKINGS = [
  "none",
  "spots",
  "blotches",
  "speckles",
] as const;

/** A mood, as the numbers that make it. */
export interface SalamanderFeeling {
  /** The belly lifted off the ground, 0 lying on it to 1 high. */
  readonly raise: number;
  /** The head raised. */
  readonly head: number;
  /** In the water, the legs folded back along the body. */
  readonly water: number;
}

export const SALAMANDER_MOOD_TABLE: Readonly<
  Record<string, SalamanderFeeling>
> = {
  calm: { raise: 0.25, head: 0.1, water: 0 },
  alert: { raise: 0.65, head: 0.7, water: 0 },
  swimming: { raise: 0, head: 0, water: 1 },
};
export const SALAMANDER_MOODS = Object.keys(SALAMANDER_MOOD_TABLE);

/** What is measured on the animal, each over its snout-vent length. */
export interface SalamanderProportions {
  /** The head, from the snout to the gular fold. */
  readonly head: number;
  /** The head's width. */
  readonly width: number;
  /** The trunk's width. */
  readonly girth: number;
  /** From the armpit to the groin. */
  readonly interlimb: number;
  readonly tail: number;
  readonly foreleg: number;
  readonly hindleg: number;
  readonly eye: number;
  /** The fin's greatest height, over the tail. */
  readonly fin: number;
  /** A fin's height over the trunk, from behind the head: a crest. */
  readonly crest: number;
  /** The gills' reach, the longest stalk. */
  readonly gills: number;
  /** A parotoid gland's length. */
  readonly parotoid: number;
  readonly marks: number;
}

export interface SalamanderColors {
  readonly skin: string;
  readonly belly: string;
  readonly accent: string;
  readonly gills: string;
  readonly fin: string;
  readonly iris: string;
}

export interface SalamanderBuild {
  readonly fin: (typeof SALAMANDER_FINS)[number];
  /** A crest's edge notched and wavy, as a breeding male newt's. */
  readonly wavy: boolean;
  readonly gills: boolean;
  readonly parotoids: boolean;
  /** Costal grooves down each flank. */
  readonly grooves: number;
  readonly markings: (typeof SALAMANDER_MARKINGS)[number];
  readonly marks: number;
  readonly q: SalamanderProportions;
  readonly colors: SalamanderColors;
  readonly outline?: string;
  readonly feeling: SalamanderFeeling;
  readonly stride: number;
  readonly swim: number;
  /** How far through metamorphosis, 0 to 1. */
  readonly change: number;
  /** A foreleg growing back, 0 cut to 1 whole; left out, never cut. */
  readonly regrow?: number;
  /** The leg growing back, drawn alone and large. */
  readonly close: boolean;
  /** What its young look like, for a species that has them. */
  readonly young?: SalamanderYoung;
  /** Where it is in its life; left out, grown. */
  readonly life?: Life;
  /** The adult it grows into, whose box every stage keeps. */
  readonly grown?: SalamanderBuild;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

// ----- The shape ----------------------------------------------------------------

/** Where things are along the body, as shares of its length. */
interface Plan {
  /** The whole length, snout to tail tip. */
  readonly L: number;
  /** The trunk's half width. */
  readonly R: number;
  /** The head's end (the gular fold), the armpit, the groin, the vent. */
  readonly hl: number;
  readonly sh: number;
  readonly hip: number;
  readonly vent: number;
  readonly s: readonly number[];
}

/** The neck, from the gular fold to the armpit, over the snout-vent length: judged. */
const NECK = 0.035;

function planOf(b: SalamanderBuild): Plan {
  const L = SVL * (1 + b.q.tail);
  const R = (b.q.girth / 2) * SVL;
  const hl = (b.q.head * SVL) / L;
  const sh = hl + (NECK * SVL) / L;
  const vent = SVL / L;
  const hip = Math.min(vent - 0.01, sh + (b.q.interlimb * SVL) / L);
  const s: number[] = [];
  for (let i = 0; i <= HEAD; i++) {
    s.push((hl * i) / HEAD);
  }
  const rest = STATIONS - HEAD;
  for (let i = 1; i <= rest; i++) {
    s.push(hl + ((1 - hl) * i) / rest);
  }
  return { L, R, hl, sh, hip, vent, s };
}

/** The half width at s, in R. */
function widthAt(b: SalamanderBuild, pl: Plan, s: number): number {
  const head = b.q.width / b.q.girth;
  if (s <= pl.hl) {
    // A broad head, its snout rounded, widest at the jaws' angle.
    const u = s / pl.hl;
    return (
      head *
      Math.sqrt(clamp(u / 0.05)) *
      profile([
        [0, 0.5],
        [0.35, 0.82],
        [0.75, 1],
        [1, 0.92],
      ])(u)
    );
  }
  if (s <= pl.sh) {
    const u = (s - pl.hl) / (pl.sh - pl.hl);
    return lerp(0.92 * head, 0.9, smoothstep(u));
  }
  if (s <= pl.vent) {
    const u = (s - pl.sh) / (pl.vent - pl.sh);
    return profile([
      [0, 0.9],
      [0.4, 1],
      [0.85, 0.95],
      [1, 0.72],
    ])(u);
  }
  const u = (s - pl.vent) / (1 - pl.vent);
  return lerp(0.72, 0.04, libm.pow(u, b.fin === "none" ? 0.9 : 0.7));
}

/** The half depth at s, in R: a flat head, and a finned tail flattened side to side. */
function depthAt(b: SalamanderBuild, pl: Plan, s: number, w: number): number {
  if (s <= pl.sh) {
    return w * 0.55;
  }
  if (s <= pl.vent) {
    return w * 0.74;
  }
  const u = (s - pl.vent) / (1 - pl.vent);
  return (
    w *
    (b.fin === "none" ? lerp(0.85, 1, u) : lerp(1.05, 1.7, smoothstep(u / 0.4)))
  );
}

interface Motion {
  /** The walk's phase, 0 to 1 a step of each pair. */
  readonly phase: number;
  readonly walking: number;
  /** The swim's phase, 0 to 1 a tail beat. */
  readonly beat: number;
  readonly swimming: number;
}

function motionOf(b: SalamanderBuild): Motion {
  return {
    phase: cycle(b.stride).phase,
    walking: b.stride === 0 ? 0 : 1,
    beat: cycle(b.swim).phase,
    swimming: b.swim === 0 ? 0 : 1,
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
  readonly ahead: V3;
  readonly out: V3;
  readonly r: number;
}

interface Body {
  readonly st: Station[];
  readonly pl: Plan;
  readonly legs: Leg[];
}

/** The standing wave's bend at the middle of the trunk, in degrees: judged from films of walking salamanders. */
const BEND = 14;
/** A swimming wave's sideways reach at the tail's tip, in degrees of the tail's heading. */
const LASH = 34;

/**
 * The body in 3D, facing +x, its back up, the ground at z = 0. Its line
 * comes from the bend of the walk or the swim, its height from the mood.
 */
function bodyOf(b: SalamanderBuild, mo: Motion): Body {
  const pl = planOf(b);
  const f = b.feeling;
  const { L, R, s } = pl;
  const n = s.length;
  const rx = s.map((x) => widthAt(b, pl, x) * R);
  const ry = s.map((x, i) => depthAt(b, pl, x, rx[i]!));
  const legLen = b.q.foreleg * SVL;
  const trunkRy = ry[Math.round(n * ((pl.sh + pl.vent) / 2))]!;
  // Swimming, the animal is held off the bottom by its own depth.
  const H = trunkRy + f.raise * 0.5 * legLen + f.water * 2.2 * trunkRy;
  const swing = libm.sin(2 * Math.PI * mo.phase);
  const yaw: number[] = s.map((x) => {
    if (mo.swimming > 0) {
      // A travelling wave, from the head back, growing down the body:
      // a wavelength about the animal's length, as a swimming
      // salamander's is.
      const amp = LASH * libm.pow(x, 1.4) + 3;
      return amp * libm.sin(2 * Math.PI * (mo.beat - x));
    }
    if (x <= pl.sh) {
      return (
        -BEND * swing * 0.6 * smoothstep((x - pl.hl) / (pl.sh - pl.hl + 1e-6))
      );
    }
    if (x <= pl.hip) {
      const u = (x - pl.sh) / (pl.hip - pl.sh);
      return BEND * swing * libm.cos(Math.PI * u);
    }
    const u = (x - pl.hip) / (1 - pl.hip);
    // The tail swings after the hips, a wave running down it.
    return (
      -BEND * swing -
      18 * u * libm.sin(2 * Math.PI * (mo.phase - 0.25) - 2.4 * u)
    );
  });
  const xy: [number, number][] = [[0, 0]];
  for (let i = 1; i < n; i++) {
    const a = (((yaw[i - 1]! + yaw[i]!) / 2) * Math.PI) / 180;
    const ds = (s[i]! - s[i - 1]!) * L;
    const [px, py] = xy[i - 1]!;
    xy.push([px - ds * libm.cos(a), py - ds * libm.sin(a)]);
  }
  const headUp = f.head * 0.8 * R;
  const zAt = (x: number, i: number): number => {
    if (x <= pl.sh) {
      const u = (pl.sh - x) / pl.sh;
      return H + headUp * smoothstep(u * 1.6);
    }
    if (x <= pl.vent || f.water > 0) {
      return H;
    }
    const u = (x - pl.vent) / (1 - pl.vent);
    // The tail's base held up, the rest lying along the ground.
    return lerp(H, ry[i]!, smoothstep(u / 0.5));
  };
  const mid = Math.round(n * ((pl.sh + pl.hip) / 2));
  const [cx, cy] = xy[mid]!;
  const pts: V3[] = xy.map(([x, y], i) => [x - cx, y - cy, zAt(s[i]!, i)]);
  const st = framed(pts, rx, ry, mid);
  return { st, pl, legs: legsOf(b, mo, pl, st) };
}

function stationAt(pl: Plan, st: readonly Station[], s: number): Station {
  let best = 0;
  for (let i = 1; i < pl.s.length; i++) {
    if (Math.abs(pl.s[i]! - s) < Math.abs(pl.s[best]! - s)) {
      best = i;
    }
  }
  return st[best]!;
}

/**
 * The four legs: from the shoulder or hip out and down to a foot on the
 * ground. Walking, each foot swings forward lifted and slides back
 * planted, the near fore with the far hind. Swimming, they fold back
 * along the flanks.
 */
function legsOf(
  b: SalamanderBuild,
  mo: Motion,
  pl: Plan,
  st: readonly Station[],
): Leg[] {
  const f = b.feeling;
  const out: Leg[] = [];
  for (const name of ["fore", "hind"] as const) {
    // A larva's forelegs grow before its hind legs.
    const grown = b.life?.[name] ?? 1;
    if (grown < 0.02) {
      continue;
    }
    const len = (name === "fore" ? b.q.foreleg : b.q.hindleg) * SVL * grown;
    const step = 0.6 * len * (1 - 0.3 * f.raise);
    const at = stationAt(
      pl,
      st,
      name === "fore" ? pl.sh + 0.006 : pl.hip - 0.004,
    );
    for (const side of [-1, 1] as const) {
      const pair = (name === "fore") === (side === -1) ? 0 : 0.5;
      const a = 2 * Math.PI * (mo.phase + pair);
      const along = 0.5 * step * libm.sin(a);
      const lift =
        0.3 * len * Math.max(0, libm.sin(a) * libm.cos(a)) * 2 * mo.walking;
      const root = add3(
        at.p,
        add3(scale3(at.l, side * 0.78 * at.rx), scale3(at.u, -0.3 * at.ry)),
      );
      const ahead = norm3([at.t[0], at.t[1], 0]);
      const outward = norm3([at.l[0] * side, at.l[1] * side, 0]);
      let foot: V3;
      if (f.water > 0) {
        // Folded back against the flank, the foot by the body.
        foot = add3(
          add3(root, scale3(ahead, -0.92 * len)),
          add3(scale3(outward, 0.18 * len), [0, 0, -0.1 * len]),
        );
      } else {
        const wide = at.rx * 0.25 + len * (0.86 - 0.3 * f.raise);
        const lead = (name === "fore" ? 0.1 : -0.3) * len;
        foot = add3(
          add3([at.p[0], at.p[1], 0], scale3(outward, wide)),
          add3(scale3(ahead, lead + along), [0, 0, lift]),
        );
      }
      // The elbow points back and out, the knee forward and out, each
      // a little above the foot: a sprawling leg's.
      const pole = add3(
        add3(outward, [0, 0, -0.15]),
        scale3(ahead, name === "fore" ? -0.5 : 0.5),
      );
      const ik = twoBone3(root, foot, 0.5 * len, 0.5 * len, pole);
      out.push({
        key: `${name}leg${side === 1 ? "Far" : ""}`,
        name,
        side,
        root,
        joint: ik.joint,
        foot: ik.end,
        ahead: f.water > 0 ? scale3(ahead, -1) : ahead,
        out: outward,
        r: (name === "fore" ? 0.27 : 0.31) * pl.R * Math.sqrt(grown),
      });
    }
  }
  return out;
}

// ----- Markings -----------------------------------------------------------------

function stripsAt(b: SalamanderBuild): Piece[] {
  const out = [strip("belly", "belly", b.colors.belly, BELLY, 360 - BELLY)];
  const keep = b.life?.stripes ?? 0;
  if (keep > 0.02 && b.young !== undefined) {
    // A hatchling's two stripes, down either side of the back.
    const color = mix(b.colors.skin, b.young.stripes, keep);
    out.push(
      strip("pattern", "stripe", color, 22, 48),
      strip("pattern", "stripeFar", color, 312, 338),
    );
  }
  return out;
}

/**
 * The marks on the segment from s0 to s1, in rows down the back and
 * sides, each row staggered, each mark a piece with its own outline, as
 * long on the skin as it is wide. Spots are round, blotches large and
 * uneven in two rows down the back (a fire salamander's), speckles
 * small and many.
 */
function marksIn(
  b: SalamanderBuild,
  pl: Plan,
  s0: number,
  s1: number,
): Piece[] {
  if (b.markings === "none") {
    return [];
  }
  const n = Math.max(1, b.marks);
  const from = b.markings === "blotches" ? pl.hl * 0.45 : pl.hl + 0.02;
  const to = b.markings === "blotches" ? 0.97 : 0.9;
  const span = to - from;
  const t = (s: number): number => (s - s0) / (s1 - s0);
  const rows: readonly (readonly [number, number, number])[] =
    b.markings === "blotches"
      ? [
          [1, 34, 24],
          [2, -34, 24],
          [3, 98, 15],
          [4, -98, 15],
        ]
      : b.markings === "speckles"
        ? [
            [0, 0, 6],
            [1, 40, 6],
            [2, -40, 6],
            [3, 80, 5],
            [4, -80, 5],
            [5, 112, 4],
            [6, -112, 4],
          ]
        : [
            [0, 0, 13],
            [1, 52, 11],
            [2, -52, 11],
            [3, 96, 9],
            [4, -96, 9],
          ];
  const out: Piece[] = [];
  for (const [row, center, wide] of rows) {
    const shift = row % 2 === 0 ? 0 : 0.5;
    for (let k = 0; k < n; k++) {
      // A blotch's place and size vary a little, by a fixed rule.
      const jitter =
        b.markings === "blotches" ? 0.3 * libm.sin(k * 2.3 + row * 1.7) : 0;
      const at = from + ((k + shift + 0.5 + jitter * 0.5) / (n + 0.5)) * span;
      if (at > to) {
        continue;
      }
      const w = wide * b.q.marks * (1 + 0.35 * jitter);
      const r = widthAt(b, pl, at) * pl.R;
      const halfLen =
        (((w * Math.PI) / 180) * r * (b.markings === "blotches" ? 1.5 : 1)) /
        pl.L;
      if (at + halfLen < s0 || at - halfLen > s1) {
        continue;
      }
      out.push({
        part: "pattern",
        id: `mark${row}_${k}`,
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

// ----- The head, gills and fin ---------------------------------------------------

type Tone = (color: string, k: number) => string;

/** The side of the head facing the camera: -1 its right, 1 its left. */
const sideOf = (cam: Camera, st: readonly Station[]): -1 | 1 =>
  facingAt(cam, st[6]!, -90) >= facingAt(cam, st[6]!, 90) ? -1 : 1;

/**
 * The mouth's line on the near side, round the snout to the jaws'
 * angle, as far as it faces the camera; `st` the head's stations.
 */
function lipsLine(cam: Camera, st: readonly Station[]): Vec[] {
  const side = sideOf(cam, st);
  const lips: Vec[] = [];
  for (let i = 1; i <= HEAD - 2; i++) {
    const u = i / HEAD;
    if (facingAt(cam, st[i]!, side * 104) > -0.2) {
      lips.push(project(cam, onRun(st, u, side * 104)));
    }
  }
  return lips;
}

/** The eyes, nostrils, mouth and parotoids, over the head's skin. */
function drawFace(
  b: SalamanderBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
  k: number,
): Element[] {
  const st = body.st.slice(0, HEAD + 1);
  const skin = tone(b.colors.skin, k);
  const out: Element[] = [];
  // The mouth's line, round the snout to the jaws' angle.
  const lips = lipsLine(cam, st);
  if (lips.length > 1) {
    out.push(
      path(P.smooth(lips), {
        key: "mouth",
        color: inkOn(skin),
        width: 0.014,
        cap: "round",
        opacity: 0.55,
      }),
    );
  }
  for (const sd of [-1, 1] as const) {
    const theta = sd * 40;
    if (facingAt(cam, st[1]!, theta) > 0) {
      out.push(
        circle(0.09 * st[2]!.rx, {
          key: sd > 0 ? "nostrilFar" : "nostril",
          at: project(cam, onRun(st, 0.035, theta)),
          fill: toned(skin, -0.3),
          stroke: null,
        }),
      );
    }
  }
  if (b.parotoids) {
    // A swollen gland behind each eye, on the back of the head.
    const glands: Element[] = [];
    const len = b.q.parotoid * SVL;
    for (const sd of [-1, 1] as const) {
      const th = sd * 52;
      const x = stationAt(body.pl, body.st, body.pl.hl * 0.92);
      if (facingAt(cam, x, th) < 0.05) {
        continue;
      }
      const c = onRun(body.st, (body.pl.hl * 0.9) / 1, th, 1.04);
      const front = project(cam, add3(c, scale3(x.t, len / 2)));
      const back = project(cam, add3(c, scale3(x.t, -len / 2)));
      const rr = 0.26 * x.rx;
      glands.push(
        capsule(
          front,
          back,
          rr,
          rr * 0.9,
          sd > 0 ? "far" : "near",
          toned(skin, 0.06),
          b.outline,
        ),
      );
    }
    if (glands.length > 0) {
      out.push(group({ key: "parotoids" }, glands));
    }
  }
  // The eyes, high on the head's sides, lidless in a larva or an axolotl.
  const eyes: Element[] = [];
  const iAt = Math.round(0.36 * HEAD);
  for (const sd of [-1, 1] as const) {
    const th = sd * 62;
    const fa = facingAt(cam, st[iAt]!, th);
    if (fa < 0.08) {
      continue;
    }
    const at = project(cam, onRun(st, 0.36, th, 1.02));
    const R = (b.q.eye * SVL) / 2;
    const squash = Math.max(0.4, Math.sqrt(fa));
    const c0 = project(cam, st[iAt]!.p);
    const up = project(cam, add3(st[iAt]!.p, st[iAt]!.u));
    const upAng = (libm.atan2(up[1] - c0[1], up[0] - c0[0]) * 180) / Math.PI;
    const parts: Element[] = [];
    if (isDark(b.colors.iris) === isDark(skin)) {
      parts.push(
        ellipse(R * 1.2 * squash, R * 1.2, {
          key: "ring",
          rotate: upAng - 90,
          fill: toned(skin, isDark(skin) ? 0.18 : -0.14),
          stroke: null,
        }),
      );
    }
    parts.push(
      ellipse(R * squash, R, {
        key: "iris",
        rotate: upAng - 90,
        fill: b.colors.iris,
        stroke: inkOn(b.colors.iris),
        width: 0,
        pen: 0.01,
      }),
      circle(R * 0.55, { key: "pupil", fill: DARK, stroke: null }),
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
  return out;
}

/** How much of the larval gills and fin is left: all of it until metamorphosis, none after. */
const larval = (b: SalamanderBuild): number =>
  b.life?.gills ?? 1 - smoothstep(b.change);

/** How much of the fin stands: a larva's shrinks with its gills, and a breeding newt's rises as a crest. */
const finned = (b: SalamanderBuild): number =>
  b.life?.fin ?? (b.gills ? larval(b) : 1);

/** The three gill stalks of one side, each a tapering stalk fringed with filaments. */
function drawGills(
  b: SalamanderBuild,
  cam: Camera,
  body: Body,
  sd: -1 | 1,
  tone: Tone,
  k: number,
): Element | null {
  const keep = larval(b);
  if (!b.gills || keep < 0.02) {
    return null;
  }
  const x = stationAt(body.pl, body.st, body.pl.hl * 0.97);
  const reach = b.q.gills * SVL * keep;
  const color = tone(b.colors.gills, k);
  const fringe = toned(color, 0.1);
  const stalks: Element[] = [];
  // Upper, middle and lower: fanned up and back from the head's side,
  // the upper the longest.
  for (const [i, rise, len] of [
    [0, 62, 1],
    [1, 34, 0.9],
    [2, 8, 0.8],
  ] as const) {
    const base = surface(x, sd * (55 + 22 * i), 1.0);
    const dir = norm3(
      add3(
        add3(scale3(x.t, -0.75), scale3(x.l, sd * 0.45)),
        scale3(x.u, libm.sin((rise * Math.PI) / 180)),
      ),
    );
    const L = reach * len;
    const pts: V3[] = [0, 0.33, 0.66, 1].map((u) =>
      add3(add3(base, scale3(dir, L * u)), scale3(x.u, -0.12 * L * u * u)),
    );
    const flat = pts.map((p) => project(cam, p));
    const r0 = 0.12 * x.rx * Math.max(0.3, keep);
    const filaments: Vec[][] = [];
    // The fimbriae, in pairs along the stalk's back.
    const fn = Math.max(3, Math.round(9 * keep));
    for (let j = 1; j <= fn; j++) {
      const u = j / (fn + 1);
      const at3 = add3(
        add3(base, scale3(dir, L * u)),
        scale3(x.u, -0.12 * L * u * u),
      );
      // Fringed all round the stalk, so it reads as a plume from the
      // side and from above.
      const across = norm3(cross3(dir, x.u));
      for (const [du, dl] of [
        [1, 0],
        [-1, 0],
        [0.55, 0.85],
        [0.55, -0.85],
      ] as const) {
        const tip3 = add3(
          at3,
          add3(
            scale3(
              add3(scale3(x.u, du), scale3(across, dl)),
              0.17 * L * (1 - 0.4 * u),
            ),
            scale3(dir, -0.05 * L),
          ),
        );
        filaments.push([project(cam, at3), project(cam, tip3)]);
      }
    }
    stalks.push(
      group({ key: `stalk${i}` }, [
        path(
          filaments.flatMap((f) => P.polyline(f)),
          {
            key: "filaments",
            color: fringe,
            width: 0.055 * x.rx * Math.max(0.4, keep),
            cap: "round",
          },
        ),
        path(P.smooth(flat), {
          key: "ramus",
          color,
          width: r0 * 2,
          cap: "round",
        }),
      ]),
    );
  }
  return group({ key: sd > 0 ? "gillsFar" : "gills" }, stalks);
}

/** The two short rods under a hatchling's cheeks that it clings to plants by, gone in days. */
function drawBalancers(
  b: SalamanderBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
  k: number,
): Element[] {
  const keep = b.life?.balancers ?? 0;
  if (keep < 0.05) {
    return [];
  }
  const x = stationAt(body.pl, body.st, body.pl.hl * 0.62);
  const rods = ([1, -1] as const).map((sd) => {
    const root = surface(x, sd * 128, 0.9);
    const tip = add3(
      root,
      add3(
        scale3(x.u, -0.95 * x.rx * keep),
        add3(scale3(x.l, sd * 0.5 * x.rx * keep), scale3(x.t, 0.25 * x.rx)),
      ),
    );
    return capsule(
      project(cam, root),
      project(cam, tip),
      0.1 * x.rx,
      0.07 * x.rx,
      sd > 0 ? "far" : "near",
      tone(toned(b.colors.skin, 0.08), k),
      b.outline,
    );
  });
  return [group({ key: "balancers" }, rods)];
}

/** Whether the fin is drawn: not shrunk away, and not edge on from above. */
function finShows(b: SalamanderBuild, cam: Camera): boolean {
  return b.fin !== "none" && finned(b) >= 0.02 && cam.sin <= 0.9;
}

/** The fin or crest: a sheet standing on the back and under the tail, edge on from above. */
function drawFin(
  b: SalamanderBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
): Element | null {
  const keep = finned(b);
  if (!finShows(b, cam)) {
    return null;
  }
  const { st, pl } = body;
  const top = b.q.fin * SVL * keep;
  const from = b.fin === "back" ? pl.sh + 0.01 : pl.vent;
  const color = tone(b.colors.fin, 0.1);
  const sheet = (
    key: string,
    a: number,
    z: number,
    theta: number,
    height: (u: number) => number,
  ): Element | null => {
    const base: Vec[] = [];
    const edge: Vec[] = [];
    for (let i = 0; i <= 60; i++) {
      const u = i / 60;
      const x = stationAt(pl, st, lerp(a, z, u));
      const p = surface(x, theta, 0.9);
      const h = height(u);
      // A breeding newt's crest is notched along the back.
      const notch =
        b.wavy && b.fin === "back"
          ? 0.75 + 0.25 * Math.abs(libm.sin(u * 46))
          : 1;
      base.push(project(cam, p));
      const up = theta === 0 ? x.u : scale3(x.u, -1);
      edge.push(project(cam, add3(p, scale3(up, h * notch))));
    }
    if (base.length < 2) {
      return null;
    }
    return polygon([...base, ...edge.toReversed()], {
      key,
      ...painted(b.outline)(color),
      opacity: 0.92,
    });
  };
  // Low over the trunk, as high as the crest is; deepening down the
  // tail to its full height, then narrowing to the tip.
  const crest = Math.min(top, b.q.crest * SVL * keep);
  const rise = (u: number): number => {
    const s = lerp(from, 0.995, u);
    const q = (s - pl.vent) / (1 - pl.vent);
    const h =
      s < pl.vent
        ? crest
        : lerp(crest, top, smoothstep(q / 0.35)) *
          (1 - smoothstep((q - 0.6) / 0.4) * 0.97);
    return h * smoothstep((s - from) / 0.04);
  };
  const dorsal = sheet("dorsal", from, 0.995, 0, rise);
  // Under the tail from just behind the vent, a little lower than above.
  const ventral = sheet(
    "ventral",
    pl.vent + 0.02,
    0.995,
    180,
    (u) =>
      0.6 *
      top *
      smoothstep(u / 0.2) *
      (1 - smoothstep((u - 0.5) / 0.5) * 0.97),
  );
  const els = [dorsal, ventral].filter((e): e is Element => e !== null);
  return els.length === 0 ? null : group({ key: "fin" }, els);
}

/** Costal grooves down the near flank, between the legs. */
function drawGrooves(
  b: SalamanderBuild,
  cam: Camera,
  body: Body,
  side: -1 | 1,
  tone: Tone,
): Element | null {
  const lines = grooveLines(b, cam, body, side);
  if (lines.length === 0) {
    return null;
  }
  return path(
    lines.flatMap((l) => P.polyline(l)),
    {
      key: "grooves",
      color: tone(toned(b.colors.skin, -0.16), 0),
      width: 0.012,
      cap: "round",
      opacity: 0.7,
    },
  );
}

/** The costal grooves' lines down the near flank, as far as each faces the camera. */
function grooveLines(
  b: SalamanderBuild,
  cam: Camera,
  body: Body,
  side: -1 | 1,
): Vec[][] {
  const { st, pl } = body;
  const lines: Vec[][] = [];
  for (let i = 0; i < b.grooves; i++) {
    const s = lerp(pl.sh + 0.02, pl.hip - 0.01, (i + 0.5) / b.grooves);
    const x = stationAt(pl, st, s);
    const run: Vec[] = [];
    for (let th = 40; th <= 150; th += 10) {
      if (facingAt(cam, x, side * th) > 0.05) {
        run.push(project(cam, surface(x, side * th, 1.002)));
      }
    }
    if (run.length > 1) {
      lines.push(run);
    }
  }
  return lines;
}

// ----- The legs -----------------------------------------------------------------

function drawLeg(
  b: SalamanderBuild,
  cam: Camera,
  leg: Leg,
  tone: Tone,
  k: number,
): Element {
  const skin = tone(b.colors.skin, k);
  const root = project(cam, leg.root);
  const joint = project(cam, leg.joint);
  const foot = project(cam, leg.foot);
  const toes: Vec[][] = [];
  // Four fingers, five toes, short and round tipped, fanned forward and
  // out; a newt's and an axolotl's long and thin.
  const count = leg.name === "fore" ? 4 : 5;
  const fan = leg.name === "fore" ? [-50, -16, 16, 50] : [-60, -30, 0, 30, 60];
  const lens =
    leg.name === "fore" ? [0.6, 1, 0.9, 0.6] : [0.55, 0.85, 1, 0.9, 0.6];
  const toeLen = leg.r * 2.2;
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
    toes.push([foot, project(cam, [tip3[0], tip3[1], Math.max(0, tip3[2])])]);
  }
  if (b.regrow !== undefined && b.regrow < 1 && leg.key === "foreleg") {
    return group(
      { key: leg.key },
      drawRegrowth(
        { root, joint, foot, toes: toes.map(([, tip]) => tip!), r: leg.r },
        b.regrow,
        skin,
        b.outline,
      ),
    );
  }
  return group({ key: leg.key }, [
    capsule(root, joint, leg.r, leg.r * 0.8, "upper", skin, b.outline),
    capsule(joint, foot, leg.r * 0.8, leg.r * 0.6, "lower", skin, b.outline),
    path(
      toes.flatMap((t) => P.polyline(t)),
      { key: "toes", color: skin, width: leg.r * 0.5, cap: "round" },
    ),
  ]);
}

// ----- Drawing ------------------------------------------------------------------

/**
 * Degrees above the ground the side view looks from: low, as a
 * salamander is photographed, so the far legs show below its belly.
 */
const SIDE_ELEVATION = 10;

function salamanderCamera(view: (typeof VIEWS)[number]): Camera {
  if (view === "above") {
    return cameraOf(view);
  }
  const e = (SIDE_ELEVATION * Math.PI) / 180;
  return { cos: libm.cos(e), sin: libm.sin(e) };
}

function solve(b: SalamanderBuild) {
  const cam = salamanderCamera(b.view);
  const mo = motionOf(b);
  const body = bodyOf(b, mo);
  return { cam, mo, body };
}

function toneAt(cam: Camera, body: Body, p: V3): number {
  const ground = depthOf(cam, [0, 0, body.pl.R]);
  return clamp((depthOf(cam, p) - ground) / (0.16 * body.pl.L), -1, 1);
}

export function drawSalamander(
  b: SalamanderBuild,
  rootKey = "salamander",
): Element[] {
  if (b.close) {
    return rooted(
      b,
      drawCloseLeg(b.regrow ?? 1, b.colors.skin, b.outline),
      rootKey,
    );
  }
  if (b.life !== undefined && b.life.stage < 1) {
    return rooted(
      b,
      drawEgg([0, EGG_AT], EGG_R, b.life.stage, b.young!.egg),
      rootKey,
    );
  }
  const { cam, body } = solve(b);
  const { st, pl } = body;
  const tone = tonerOf();
  const n = st.length;
  const items: Drawn[] = [];
  for (let j = 0; j < n - 1; j++) {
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
  const styles: SegmentStyle[] = [];
  for (let j = 0; j < n - 1; j++) {
    const s = (pl.s[j]! + pl.s[j + 1]!) / 2;
    styles.push({
      part: s < pl.hl ? "head" : s >= pl.vent ? "tail" : "body",
      skin: b.colors.skin,
      pieces: [
        ...piecesBetween(stripsAt(b), stripsAt(b)),
        ...marksIn(b, pl, pl.s[j]!, pl.s[j + 1]!),
      ],
      tone: toneAt(cam, body, st[j]!.p),
    });
  }
  const segs = drawSegments(cam, st, styles, order, over, tone, b.outline, {
    tol: TOL,
  });
  const above = cam.sin > 0.9;
  const side = sideOf(cam, st);
  const legEl = (leg: Leg) =>
    drawLeg(
      b,
      cam,
      leg,
      tone,
      toneAt(cam, body, leg.root) + (leg.side === 1 && !above ? -0.6 : 0),
    );
  const far = body.legs.filter((l) => above || l.side === 1);
  const near = body.legs.filter((l) => !above && l.side === -1);
  const headK = toneAt(cam, body, st[6]!.p);
  const out: Element[] = [];
  const farGills = drawGills(b, cam, body, above ? -1 : 1, tone, headK - 0.5);
  const fin = drawFin(b, cam, body, tone);
  if (fin !== null) {
    out.push(fin);
  }
  if (farGills !== null) {
    out.push(farGills);
  }
  out.push(...far.map(legEl));
  for (const j of order) {
    out.push(segs.get(j)!);
  }
  const grooves = drawGrooves(b, cam, body, side, tone);
  if (grooves !== null && !above) {
    out.push(grooves);
  }
  out.push(...drawFace(b, cam, body, tone, headK));
  out.push(...near.map(legEl));
  out.push(...drawBalancers(b, cam, body, tone, headK));
  const nearGills = drawGills(b, cam, body, above ? 1 : -1, tone, headK);
  if (nearGills !== null) {
    out.push(nearGills);
  }
  return rooted(b, out, rootKey);
}

/** The drawing under its one root, turned the way it faces. */
function rooted(
  b: SalamanderBuild,
  out: Element[],
  rootKey: string,
): Element[] {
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

function turnedX(
  turn: NonNullable<SalamanderBuild["turn"]>,
  x: number,
): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

/**
 * What the drawing measures at rest: along its spine, the snout-vent
 * length and the tail, and from above, the head's greatest width.
 */
export function salamanderMeasures(b: SalamanderBuild): {
  readonly svl: number;
  readonly tail: number;
  readonly headWidth: number;
} {
  const { cam, body } = solve({ ...b, view: "above", stride: 0, swim: 0 });
  const { st, pl } = body;
  // The length along the spine to each station, and to the vent
  // between two of them.
  const run: number[] = [0];
  for (let i = 1; i < st.length; i++) {
    const [a, z] = [st[i - 1]!.p, st[i]!.p];
    run.push(run[i - 1]! + Math.hypot(z[0] - a[0], z[1] - a[1], z[2] - a[2]));
  }
  const k = pl.s.findIndex((x) => x >= pl.vent);
  const u = (pl.vent - pl.s[k - 1]!) / (pl.s[k]! - pl.s[k - 1]!);
  const svl = lerp(run[k - 1]!, run[k]!, u);
  let headWidth = 0;
  for (const x of st.slice(0, HEAD + 1)) {
    const l = project(cam, surface(x, 90));
    const r = project(cam, surface(x, -90));
    headWidth = Math.max(headWidth, Math.hypot(l[0] - r[0], l[1] - r[1]));
  }
  return { svl, tail: run.at(-1)! - svl, headWidth };
}

export function salamanderAnchors(b: SalamanderBuild): Record<string, Vec> {
  // An egg has none of a newt's parts yet (absentOf).
  if (b.life !== undefined && b.life.stage < 1) {
    return {};
  }
  if (b.close) {
    const { foreleg, foot } = CLOSE_AT;
    const way = (v: Vec): Vec => [b.facing === "left" ? -v[0] : v[0], v[1]];
    return {
      foreleg: way(foreleg),
      ...(b.regrow === 1 ? { foot: way(foot) } : {}),
    };
  }
  const { cam, body } = solve(b);
  const { st, pl } = body;
  const head = st.slice(0, HEAD + 1);
  const side = sideOf(cam, head);
  const mid = stationAt(pl, st, (pl.sh + pl.hip) / 2);
  const fore = body.legs.find((l) => l.key === "foreleg");
  const hind = body.legs.find((l) => l.key === "hindleg");
  // A leg cut and growing back is named where it was cut, and has no foot.
  const cutLeg = b.regrow !== undefined && b.regrow < 1;
  const out: Record<string, Vec> = {
    nose: project(cam, st[0]!.p),
    mouth: project(cam, onRun(head, 0.45, side * 104)),
    eye: project(cam, onRun(head, 0.36, side * 62)),
    head: project(cam, onRun(head, 0.6, 0)),
    back: project(cam, surface(mid, 0)),
    belly: project(cam, surface(mid, 180)),
    flank: project(cam, surface(mid, side * 90)),
    ...(fore === undefined
      ? {}
      : {
          foreleg: project(
            cam,
            cutLeg
              ? add3(scale3(fore.root, 0.5), scale3(fore.joint, 0.5))
              : fore.joint,
          ),
        }),
    ...(hind === undefined ? {} : { hindleg: project(cam, hind.joint) }),
    ...(fore === undefined || cutLeg ? {} : { foot: project(cam, fore.foot) }),
    vent: project(cam, surface(stationAt(pl, st, pl.vent), 180)),
    tail: project(cam, st[st.length - 1]!.p),
  };
  if (b.gills && larval(b) >= 0.02) {
    const x = stationAt(pl, st, pl.hl * 0.97);
    out["gills"] = project(
      cam,
      add3(
        surface(x, side * 70),
        scale3(x.t, -0.4 * b.q.gills * SVL * larval(b)),
      ),
    );
  }
  if (finShows(b, cam)) {
    const x = stationAt(pl, st, lerp(pl.vent, 1, 0.3));
    out["fin"] = project(
      cam,
      add3(surface(x, 0), scale3(x.u, 0.5 * b.q.fin * SVL)),
    );
  }
  if (b.parotoids) {
    out["parotoid"] = project(cam, onRun(head, 0.9, side * 52, 1.04));
  }
  // A part the view hides has no anchor (absentOf says where it shows).
  const drawn = drawnIn(b);
  for (const away of viewedOf(b).filter((p) => !drawn.has(p))) {
    delete out[away];
  }
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return Object.fromEntries(
    Object.entries(out).map(([key, v]) => {
      const fx = flip * v[0] * q;
      return [
        key,
        [b.turn === undefined ? fx : fx + turnedX(b.turn, 0), v[1]] as Vec,
      ];
    }),
  );
}

/** Every point the drawing reaches, for its box. */
function reach(b: SalamanderBuild): Vec[] {
  const { cam, body } = solve(b);
  const pts: Vec[] = [];
  for (const x of body.st) {
    const c = project(cam, x.p);
    const R = Math.max(x.rx, x.ry);
    pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
  }
  for (const leg of body.legs) {
    const c = project(cam, leg.foot);
    const R = 2.4 * leg.r;
    pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
  }
  if (b.fin !== "none") {
    const top = b.q.fin * SVL;
    for (const x of body.st) {
      pts.push(project(cam, add3(x.p, scale3(x.u, x.ry + top))));
      pts.push(project(cam, add3(x.p, scale3(x.u, -(x.ry + 0.6 * top)))));
    }
  }
  if (b.gills) {
    const x = stationAt(body.pl, body.st, body.pl.hl * 0.97);
    const r = b.q.gills * SVL * 1.15;
    const c = project(cam, x.p);
    pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
  }
  return pts;
}

/**
 * The layout box: the animal low and raised, through a step and a tail
 * beat, so it holds still in any mood or motion.
 */
export function salamanderBounds(
  b: SalamanderBuild,
): readonly [number, number, number, number] {
  if (b.close) {
    return CLOSE_BOX;
  }
  const pts: Vec[] = [];
  const { life: _life, regrow: _regrow, ...whole } = b.grown ?? b;
  const base: SalamanderBuild = {
    ...whole,
    change: 0,
    facing: "right" as const,
  };
  // Its larva, whose head and gills are the larger, and the leaf its egg
  // lies in.
  const forms = [base];
  if (b.young !== undefined) {
    forms.push(atStage(base, 1), atStage(base, LEGGED));
    pts.push([-2.6 * EGG_R, EGG_AT - EGG_R], [1.5 * EGG_R, EGG_AT + EGG_R]);
  }
  for (const form of forms) {
    for (const feeling of Object.values(SALAMANDER_MOOD_TABLE)) {
      if (feeling.water > 0) {
        for (const swim of [0, 0.25, 0.5, 0.75]) {
          pts.push(...reach({ ...form, feeling, stride: 0, swim }));
        }
      } else {
        for (const stride of [0, 0.25, 0.75]) {
          pts.push(...reach({ ...form, feeling, stride, swim: 0 }));
        }
      }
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

/** The parts of the build the view may hide. */
function viewedOf(b: SalamanderBuild): string[] {
  return [
    "mouth",
    ...(b.fin === "none" ? [] : ["fin"]),
    ...(b.grooves === 0 ? [] : ["grooves"]),
  ];
}

/**
 * Which of the parts the view may hide the drawing draws, by its own
 * tests: the mouth's line (drawFace), the fin standing on the back
 * (drawFin), and the costal grooves down the near flank, which a body
 * seen from above shows edge on (drawSalamander).
 */
function drawnIn(b: SalamanderBuild): Set<string> {
  const { cam, body } = solve(b);
  const head = body.st.slice(0, HEAD + 1);
  const out = new Set<string>();
  if (lipsLine(cam, head).length > 1) {
    out.add("mouth");
  }
  if (finShows(b, cam)) {
    out.add("fin");
  }
  if (
    cam.sin <= 0.9 &&
    grooveLines(b, cam, body, sideOf(cam, head)).length > 0
  ) {
    out.add("grooves");
  }
  return out;
}

/**
 * The parts not drawn now, each with when it shows: those the view
 * hides, and those drawn at other moments.
 */
function absentOf(b: SalamanderBuild): Record<string, string> {
  const moment = momentAbsent(b);
  if (b.close) {
    const away = ["head", "eye", "gills", "tail", "fin", "hindleg", "belly"];
    return {
      ...moment,
      ...Object.fromEntries(
        [...away, "nose", "mouth", "back", "flank", "vent"].map((k) => [
          k,
          `up close is one leg and the flank it grows from, and not the ${k}: leave "close" out to draw the whole animal`,
        ]),
      ),
    };
  }
  return b.life !== undefined && b.life.stage < 1
    ? moment
    : unseenIn(
        viewedOf(b),
        b.view,
        VIEWS,
        (view) => drawnIn({ ...b, view }),
        moment,
      );
}

/** The parts drawn at other moments but not now, each with when it shows. */
function momentAbsent(b: SalamanderBuild): Record<string, string> {
  const out: Record<string, string> = {};
  const { life } = b;
  const at = life === undefined ? SALAMANDER_ADULT : hundredths(life.stage);
  if (b.young !== undefined) {
    for (const k of ["egg", "embryo", "leaf"]) {
      if (at >= 1) {
        out[k] =
          `the egg in its leaf is drawn before the larva hatches at "stage" 1, and stage is ${at} here`;
      }
    }
    if (life === undefined || life.gills < 0.02) {
      out["gills"] =
        at < 1
          ? `an egg has no gills yet: the larva hatches with them at "stage" 1, and stage is ${at} here`
          : `a newt's gills are a larva's, gone by "stage" 2, and stage is ${at} here`;
    }
    if (life === undefined || life.balancers < 0.05) {
      out["balancers"] =
        `a hatchling's balancers are drawn at "stage" 1 and absorbed within days, and stage is ${at} here`;
    }
  }
  if (life !== undefined && life.stage < 1) {
    for (const [k, what] of Object.entries({
      nose: "snout",
      mouth: "mouth",
      eye: "eyes",
      head: "head",
      back: "back",
      belly: "belly",
      flank: "flanks",
      vent: "vent",
      tail: "tail",
      fin: "fin",
      foreleg: "legs",
      hindleg: "legs",
      foot: "feet",
    })) {
      out[k] =
        `an egg has no ${what} yet: the larva hatches at "stage" 1, and stage is ${at} here`;
    }
    return out;
  }
  if (life !== undefined) {
    for (const [k, grown] of [
      ["foreleg", life.fore],
      ["foot", life.fore],
      ["hindleg", life.hind],
    ] as const) {
      if (grown < 0.02) {
        out[k] =
          `a larva hatches with no legs: its forelegs bud first and its hind legs after, all four grown by "stage" ${LEGGED}, and stage is ${at} here`;
      }
    }
    if (life.fin < 0.02) {
      out["fin"] =
        `an eft on land has no fin: a larva's shrinks away by "stage" 2 and a breeding male's crest rises near 3, and stage is ${at} here`;
    }
  }
  if (b.gills && b.young === undefined) {
    const g = b.regrow ?? 1;
    const here =
      b.regrow === undefined
        ? `give "regrow" from 0, cut, to 1, whole`
        : `"regrow" is ${hundredths(g)} here`;
    if (g >= REGROW.closed) {
      out["wound"] =
        `the wound, the cut still open, shows only at the start of a leg's regrowth, "regrow" 0: ${here}`;
    }
    if (g < REGROW.closed || g >= REGROW.bud) {
      out["woundEpidermis"] =
        `the skin that closes over a cut leg shows until the bud grows, at "regrow" 0.1: ${here}`;
    }
    if (g < REGROW.bud || g >= REGROW.digits) {
      out["blastema"] =
        `the blastema is the bud a cut leg regrows from, drawn from "regrow" 0.3 to 0.8: ${here}`;
    }
    if (g < REGROW.digits || g >= 1) {
      out["newArm"] =
        `the small new arm is drawn from "regrow" 0.8, when its fingers part, until it is full size at 1: ${here}`;
    }
    if (g < 1) {
      out["foot"] =
        `this leg is cut and growing back, and its foot is whole again at "regrow" 1: ${here}`;
    }
  }
  if (b.young === undefined && b.gills && larval(b) < 0.02) {
    out["gills"] =
      `the gills are drawn until metamorphosis ends: they shrink away as "metamorphose" goes from 0 to 1, and it is 1 here`;
  }
  if (
    b.young === undefined &&
    b.fin !== "none" &&
    b.gills &&
    larval(b) < 0.02
  ) {
    out["fin"] =
      `the fin is drawn until metamorphosis ends: it shrinks away with the gills as "metamorphose" goes from 0 to 1, and it is 1 here`;
  }
  return out;
}

// ----- Props ----------------------------------------------------------------

const proportions = z
  .object({
    head: z.number().positive().max(0.6).default(0.22),
    width: z.number().positive().max(0.6).default(0.17),
    girth: z.number().positive().max(0.6).default(0.17),
    interlimb: z.number().positive().max(0.8).default(0.54),
    tail: z.number().positive().max(2).default(0.8),
    foreleg: z.number().positive().max(0.8).default(0.3),
    hindleg: z.number().positive().max(0.8).default(0.32),
    eye: z.number().positive().max(0.2).default(0.04),
    fin: z.number().positive().max(0.5).default(0.12),
    crest: z.number().positive().max(0.5).default(0.03),
    gills: z.number().positive().max(0.6).default(0.2),
    parotoid: z.number().positive().max(0.3).default(0.11),
    marks: z.number().positive().max(3).default(1),
  })
  .prefault({});

/** What a species' young look like, drawn at its `stage`s. */
const young = z.strictObject({
  egg: z.string(),
  larva: z.string(),
  stripes: z.string(),
  eft: z.string(),
});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  fin: z.enum(SALAMANDER_FINS).default("none"),
  wavy: z.boolean().default(false),
  gills: z.boolean().default(false),
  parotoids: z.boolean().default(false),
  grooves: z.number().int().min(0).max(16).default(12),
  markings: z.enum(SALAMANDER_MARKINGS).default("none"),
  marks: z.number().int().min(1).max(60).optional(),
  proportions,
  color: z.string().default("#5a4a3a"),
  belly: z.string().optional(),
  accent: z.string().optional(),
  gillColor: z.string().optional(),
  finColor: z.string().optional(),
  iris: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  raise: z.number().optional(),
  lift: z.number().optional(),
  stride: z.number().default(0),
  swim: z.number().default(0),
  metamorphose: z.number().min(0).max(1).default(0),
  /** A foreleg cut, 0, and growing back, to 1; left out, whole. */
  regrow: z.number().min(0).max(1).optional(),
  /** The leg growing back, up close. */
  close: z.enum(["leg"]).optional(),
  young: young.optional(),
  stage: z
    .union([z.number().min(0).max(SALAMANDER_ADULT), z.enum(SALAMANDER_STAGES)])
    .default("adult"),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const MARKS = { spots: 7, blotches: 6, speckles: 16 } as const;

function feelingOf(p: Props): SalamanderFeeling {
  const m = SALAMANDER_MOOD_TABLE[p.mood];
  if (m === undefined || !SALAMANDER_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, SALAMANDER_MOODS)}; a Salamander's moods are ${SALAMANDER_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    raise: clamp(p.raise ?? m.raise),
    head: clamp(p.lift ?? m.head),
    water: m.water,
  };
}

const hundredths = (x: number): number => Math.round(x * 100) / 100;

function stageNumber(v: number | string): number {
  return typeof v === "number"
    ? v
    : SALAMANDER_STAGES.indexOf(v as (typeof SALAMANDER_STAGES)[number]);
}

/** Why a stage, or a leg growing back, can't be drawn as asked. */
function refuseLife(p: Props, stage: number): void {
  if (p.close !== undefined && p.regrow === undefined) {
    throw new RenderError(
      `"close": "leg" draws a leg as it grows back: give "regrow" from 0, cut, to 1, whole, or leave "close" out`,
      "close",
    );
  }
  if (p.regrow !== undefined) {
    if (!p.gills || p.metamorphose > 0) {
      throw new RenderError(
        p.gills
          ? `a leg's regrowth is drawn for an axolotl still a larva, and one through metamorphosis regrows far less well: leave "metamorphose" out with "regrow"`
          : `"regrow" draws an axolotl's leg growing back, by its days, and this one has no gills: name a gilled one (scene_library {"assets": "axolotl"}), or leave "regrow" out`,
        p.gills ? "metamorphose" : "regrow",
      );
    }
    if (p.stride !== 0 && p.regrow < 1) {
      throw new RenderError(
        `"stride" counts steps on four legs, and one is growing back: count "stride" before it is cut or after, or leave "regrow" out`,
        "stride",
      );
    }
  }
  if (stage === SALAMANDER_ADULT) {
    return;
  }
  if (p.young === undefined) {
    throw new RenderError(
      `a salamander is drawn through its life only where its build gives its "young": leave "stage" out, or name a species that has them (scene_library {"assets": "newt life cycle"})`,
      "stage",
    );
  }
  if (p.metamorphose !== 0) {
    throw new RenderError(
      `"stage" from larva to eft is this newt's metamorphosis: leave "metamorphose" out`,
      "metamorphose",
    );
  }
  if (stage < 1 && (p.mood !== "calm" || p.swim !== 0 || p.stride !== 0)) {
    const prop = p.swim !== 0 ? "swim" : p.stride !== 0 ? "stride" : "mood";
    throw new RenderError(
      `an egg lies still in its leaf until it hatches at "stage" 1: leave "${prop}" out`,
      prop,
    );
  }
  if (stage < LEGGED && p.stride !== 0) {
    throw new RenderError(
      `"stride" counts steps, and a larva's legs are still growing until "stage" ${LEGGED}: count "swim" instead, with "mood": "swimming"`,
      "stride",
    );
  }
}

/** When a larva's four legs are grown. */
const LEGGED = 1.6;

/** A grown build as it is at a stage of its life. */
function atStage(b: SalamanderBuild, stage: number): SalamanderBuild {
  const y = b.young;
  if (y === undefined || stage >= SALAMANDER_ADULT) {
    return b;
  }
  const life = lifeAt(stage);
  const larva = stage < 2;
  const { q, colors: c } = b;
  const young = (a: string, e: string, grown: string): string =>
    mix(mix(a, e, life.eft), grown, life.adult);
  const skin = young(y.larva, y.eft, c.skin);
  return {
    ...b,
    life,
    grown: b,
    // A larva's fin runs from behind its head, smooth; the notched crest
    // is a breeding male's alone.
    fin: larva ? "back" : b.fin,
    wavy: b.wavy && !larva,
    gills: larva,
    markings: life.marks < 0.02 ? "none" : b.markings,
    q: {
      ...q,
      // A larva is mostly head and tail.
      head: lerp(q.head * 1.35, q.head, life.eft),
      width: lerp(q.width * 1.25, q.width, life.eft),
      eye: lerp(q.eye * 1.15, q.eye, life.eft),
      gills: 0.17,
      crest: larva ? 0.045 : q.crest,
      marks: q.marks * life.marks,
    },
    colors: {
      ...c,
      skin,
      belly: young(
        mix(y.larva, "#efe6c8", 0.5),
        mix(y.eft, c.belly, 0.6),
        c.belly,
      ),
      accent: larva ? mix(skin, c.accent, life.marks) : c.accent,
      gills: mix(y.larva, "#c8506a", 0.55),
      fin: larva ? mix(y.larva, "#f1ead2", 0.45) : c.fin,
    },
  };
}

function buildOf(p: Props, stageOver?: number): SalamanderBuild {
  const stage = stageOver ?? stageNumber(p.stage);
  const feeling = feelingOf(p);
  refuseLife(p, stage);
  if (p.marks !== undefined && p.markings === "none") {
    throw new RenderError(
      `"marks" counts spots or blotches, and this salamander has none: give "markings" too, such as {"markings": "spots", "marks": ${p.marks}}`,
      "marks",
    );
  }
  if (p.swim !== 0 && feeling.water === 0) {
    throw new RenderError(
      `"swim" counts tail beats of a salamander swimming, its legs folded back: give "mood": "swimming" with it`,
      "swim",
    );
  }
  if (p.stride !== 0 && feeling.water > 0) {
    throw new RenderError(
      `"stride" counts steps on the ground, and a swimming salamander folds its legs and beats its tail: count "swim" instead, or give another mood`,
      "stride",
    );
  }
  if (p.metamorphose !== 0 && !p.gills) {
    throw new RenderError(
      `"metamorphose" takes a gilled salamander, an axolotl or a larva, through metamorphosis, and this one has no gills: give "gills": true, or leave "metamorphose" out`,
      "metamorphose",
    );
  }
  if (p.wavy && p.fin === "none") {
    throw new RenderError(
      `"wavy" notches a crest's edge, and this salamander has no crest or fin: give "fin": "back", or leave "wavy" out`,
      "wavy",
    );
  }
  const skin = named(p.color, {});
  const grown: SalamanderBuild = {
    fin: p.fin,
    wavy: p.wavy,
    gills: p.gills,
    parotoids: p.parotoids,
    grooves: p.grooves,
    markings: p.markings,
    marks: p.marks ?? (p.markings === "none" ? 0 : MARKS[p.markings]),
    q: p.proportions,
    colors: {
      skin,
      belly:
        p.belly === undefined ? mix(skin, "#e8d8b0", 0.45) : named(p.belly, {}),
      accent: p.accent === undefined ? toned(skin, -0.22) : named(p.accent, {}),
      gills:
        p.gillColor === undefined
          ? mix(skin, "#c8506a", 0.5)
          : named(p.gillColor, {}),
      fin: p.finColor === undefined ? toned(skin, 0.08) : named(p.finColor, {}),
      iris: p.iris === undefined ? "#c9a64a" : named(p.iris, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling,
    stride: p.stride,
    swim: p.swim,
    change: p.metamorphose,
    ...(p.regrow === undefined ? {} : { regrow: p.regrow }),
    close: p.close !== undefined,
    ...(p.young === undefined
      ? {}
      : {
          young: {
            egg: named(p.young.egg, {}),
            larva: named(p.young.larva, {}),
            stripes: named(p.young.stripes, {}),
            eft: named(p.young.eft, {}),
          },
        }),
    view: p.view,
    facing: p.facing,
  };
  return atStage(grown, stage);
}

function buildIn(p: Props, ctx: RenderContext | undefined): SalamanderBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  // A stage moved is its life between them, in order.
  const s0 = stageNumber(from.stage);
  const s1 = stageNumber(p.stage);
  const stage = s0 === s1 ? undefined : lerp(s0, s1, was.t);
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  if (squash === 1) {
    return buildOf(p, stage);
  }
  const b = buildOf({ ...p, facing }, stage);
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(salamanderBounds(buildOf(p, stage)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(salamanderBounds(b)) },
  };
}

/** The build a species' props make, for its measures and tests. */
export function salamanderBuild(
  given: Record<string, unknown>,
): SalamanderBuild {
  return buildOf(props.parse(given));
}

export const Salamander = component({
  describe:
    "A salamander or newt. Built from its parts, a long body on four short sprawled legs, four fingers and five toes: asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. view: side (the default) or above. fin: none, tail (a fin above and below the tail) or back (from behind the head down the back and round the tail); wavy: true notches a crest, as a breeding male newt's; gills: true (three stalks either side of the head, fringed with filaments: a larva's, or an axolotl's, which keeps them as an adult); parotoids: true (a gland behind each eye); grooves (costal grooves down each flank, 0 to 16). markings: none, spots, blotches or speckles, with marks (how many along) in accent. proportions, over the snout-vent length: head, width (the head's), girth, interlimb (armpit to groin), tail, foreleg, hindleg, eye, fin (its height over the tail), crest (a back fin's height over the trunk), gills, parotoid, and marks from 1. color, belly, accent, gillColor, finColor, iris. mood: calm, alert (raised, head up) or swimming (off the bottom, the legs folded back); or drive raise and lift (the head). stride counts steps, the trunk bending side to side as a standing wave, the feet in diagonal pairs; swim (with mood swimming) counts tail beats, a wave travelling down the body: animate a param from 0 to 3 for three. metamorphose (0 to 1, a gilled animal) shrinks the gills and fin away. facing: right or left. Anchors: nose, mouth, eye, head, back, belly, flank, foreleg, hindleg, foot, vent, tail, gills, fin, parotoid. Keyed parts: head, eye, mouth, nostril, parotoids, gills, gillsFar, fin, body, belly, pattern, grooves, tail, foreleg, hindleg, forelegFar, hindlegFar, toes.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing", "stage"],
  render: (p: Props, ctx) => drawSalamander(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => salamanderAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => salamanderBounds(buildOf(p)),
});
