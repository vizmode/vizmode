/**
 * Cetacean: a whale or a dolphin, built from its parts, seen from the
 * side and a little above or from straight above (notebooks/assets.md,
 * "Cetacean and Chelonian").
 *
 * Its body is a tube in 3D (tube.ts), as a snake's is: a whale's body
 * is flexible along its length, and it swims by bending it. But it
 * bends up and down, never side to side as a fish does: its tail beats
 * its horizontal flukes up and down. So the spine here undulates in the
 * vertical plane, and from the side, as a whale is usually drawn, the
 * whole stroke shows: the tail stock rising and falling, the flukes
 * pitching with it. The tube's stations are ellipses round the spine,
 * so a head that is not round (a dolphin's melon over its beak, a sperm
 * whale's block) is drawn by giving the back and the belly profiles of
 * their own, the spine running between them.
 *
 * Fins, flippers and flukes are flat blades on the body (tube.ts's
 * Blade), each drawn where it lies, in front of the body or behind it.
 *
 * Five numbers carry its moods: pitch (head down), arch (the back
 * humped, as a whale arches to dive), gape (the mouth open), throat
 * (the pleated throat filled, as a feeding rorqual's is) and droop (the
 * tail hanging, as a resting whale's does).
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
import { rounded } from "./arthropod.ts";
import { ribbon } from "./growth.ts";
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
import type { WhaleSkeleton } from "./cetacean-bones.ts";
import { drawBones } from "./cetacean-bones.ts";
import { CALL_COLOR, ECHO_COLOR, wavefront } from "./echo.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { suggest } from "./suggest.ts";
import type {
  Blade,
  Camera,
  Piece,
  SegmentStyle,
  Station,
  V3,
} from "./tube.ts";
import {
  VIEWS,
  add3,
  bladeNormal,
  bladeOutline,
  bladePoint,
  cameraOf,
  depthOf,
  dot3,
  drawSegments,
  facingAt,
  framed,
  insidePolygon,
  norm3,
  onRun,
  patchOn,
  project,
  rotate3,
  runOutline,
  scale3,
  shown,
  strip,
  sub3,
  surface,
  toViewer,
  tonerOf,
} from "./tube.ts";
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";

const LENGTH = 4;
/** How far an outline may stray from its sampled points, a thousandth of the length: a third of a pixel on an animal 330 px long (#240). */
const TOL = LENGTH / 1000;

/**
 * A polygon through the points the eye can tell apart: those more than
 * TOL off the chord between the points kept beside them. The body bends
 * with every beat of the flukes, so what is drawn of it is drawn anew
 * each frame (#240).
 */
const polygon = (
  pts: readonly Vec[],
  opts?: Parameters<typeof exactly>[1],
): ReturnType<typeof exactly> => exactly(P.simplifiedLoop(pts, TOL), opts);
const STATIONS = 72;
const SCLERA = "#fbfaf7";
/** The pupil, near black, which its iris is kept a step over. */
const PUPIL = "#120f0d";
const GAPE = "#c98d92";
const TOOTH = "#f1ecdf";
const MIST = "#d3dce2";

// ----- The build ------------------------------------------------------------

export const CETACEAN_HEADS = ["beak", "blunt", "broad", "block"] as const;
export const CETACEAN_MOUTHS = ["teeth", "baleen"] as const;
export const CETACEAN_DORSALS = [
  "falcate",
  "tall",
  "small",
  "hump",
  "none",
] as const;
export const CETACEAN_FLIPPERS = ["pointed", "paddle", "long"] as const;
export const CETACEAN_FLUKES = ["swept", "broad", "scalloped"] as const;
export const CETACEAN_SPOUTS = ["puff", "bushy", "column", "forward"] as const;
const TEETH = ["both", "lower"] as const;
const MARKINGS = ["none", "mottled"] as const;

/** A mood, as the numbers that make it. */
export interface CetaceanFeeling {
  /** The body pitched head down, 1 a diving whale's 20°; below 0 head up. */
  readonly pitch: number;
  /** The back humped, the tail and head lowered round it. */
  readonly arch: number;
  /** The mouth open. */
  readonly gape: number;
  /** The pleated throat filled. */
  readonly throat: number;
  /** The tail hanging below the body. */
  readonly droop: number;
}

export const CETACEAN_MOOD_TABLE: Readonly<Record<string, CetaceanFeeling>> = {
  calm: { pitch: 0, arch: 0, gape: 0, throat: 0, droop: 0 },
  diving: { pitch: 1, arch: 1, gape: 0, throat: 0, droop: 0 },
  feeding: { pitch: -0.35, arch: 0, gape: 1, throat: 1, droop: 0 },
  resting: { pitch: -0.15, arch: 0, gape: 0, throat: 0, droop: 1 },
};
export const CETACEAN_MOODS = Object.keys(CETACEAN_MOOD_TABLE);

interface Proportions {
  readonly length: number;
  readonly girth: number;
  readonly head: number;
  readonly beak: number;
  readonly flippers: number;
  readonly dorsal: number;
  readonly flukes: number;
  readonly eye: number;
  readonly marks: number;
}

export interface CetaceanColors {
  readonly back: string;
  readonly belly: string;
  readonly flanks?: string;
  readonly cape?: string;
  readonly chin: string;
  readonly accent: string;
  readonly saddle: string;
  readonly flipper: string;
  readonly iris: string;
  readonly baleen: string;
}

export interface CetaceanBuild {
  readonly head: (typeof CETACEAN_HEADS)[number];
  readonly mouth: (typeof CETACEAN_MOUTHS)[number];
  readonly teeth: (typeof TEETH)[number];
  readonly dorsal: (typeof CETACEAN_DORSALS)[number];
  readonly flippers: (typeof CETACEAN_FLIPPERS)[number];
  readonly flukes: (typeof CETACEAN_FLUKES)[number];
  readonly spout: (typeof CETACEAN_SPOUTS)[number];
  readonly grooves: boolean;
  readonly knobs: boolean;
  readonly wrinkles: boolean;
  readonly eyePatch: boolean;
  readonly saddle: boolean;
  readonly flank: boolean;
  readonly markings: (typeof MARKINGS)[number];
  readonly marks: number;
  readonly q: Proportions;
  readonly colors: CetaceanColors;
  readonly outline?: string;
  readonly feeling: CetaceanFeeling;
  readonly swim: number;
  readonly blow: number;
  /** Trains of clicks, counted, and how far ahead a fish is, in body lengths. */
  readonly call: number;
  readonly prey?: number;
  /** The melon and the jaw's fat drawn through the skin. */
  readonly melon?: boolean;
  /** Its bones drawn inside its outline, counted. */
  readonly bones?: WhaleSkeleton;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

// ----- The shape ----------------------------------------------------------------

type Pts = readonly (readonly [number, number])[];

/**
 * Each head's profile from the tip of the snout (s 0) back, in the
 * body's half depth R: the back's height, the belly's, and the half
 * width, each through the points given; `hl` is where the head ends,
 * `corner` the mouth's corner, as shares of the body's length. The
 * lips run round the head at `lips` degrees from the back; a sperm
 * whale's narrow jaw is a rod of its own under its head (`rod`).
 */
interface HeadShape {
  readonly hl: number;
  readonly corner: number;
  readonly top: Pts;
  readonly bottom: Pts;
  readonly wide: Pts;
  readonly lips: number;
  readonly rod: boolean;
  /** The eye: along the head (s) and round it (degrees from the back). */
  readonly eye: readonly [number, number];
  /** The blowhole: along (s) and round (degrees, toward the left). */
  readonly blowhole: readonly [number, number];
  /** Where the flippers join, along the body. */
  readonly flippers: number;
}

const HEADS: Readonly<Record<(typeof CETACEAN_HEADS)[number], HeadShape>> = {
  // A bottlenose's short beak under a rounded melon.
  beak: {
    hl: 0.15,
    corner: 0.1,
    top: [
      [0, 0.03],
      [0.008, 0.13],
      [0.05, 0.2],
      [0.068, 0.32],
      [0.09, 0.62],
      [0.12, 0.8],
      [0.16, 0.9],
    ],
    bottom: [
      [0, -0.03],
      [0.008, -0.11],
      [0.05, -0.2],
      [0.09, -0.42],
      [0.16, -0.78],
    ],
    wide: [
      [0, 0.03],
      [0.008, 0.12],
      [0.05, 0.2],
      [0.09, 0.44],
      [0.16, 0.76],
    ],
    lips: 112,
    rod: false,
    eye: [0.112, 98],
    blowhole: [0.148, 0],
    flippers: 0.22,
  },
  // An orca's or a pilot whale's rounded cone, the beak barely there.
  blunt: {
    hl: 0.14,
    corner: 0.095,
    top: [
      [0, 0.04],
      [0.01, 0.3],
      [0.05, 0.58],
      [0.1, 0.78],
      [0.15, 0.88],
    ],
    bottom: [
      [0, -0.06],
      [0.01, -0.3],
      [0.05, -0.52],
      [0.15, -0.8],
    ],
    wide: [
      [0, 0.04],
      [0.01, 0.3],
      [0.05, 0.54],
      [0.15, 0.78],
    ],
    lips: 108,
    rod: false,
    eye: [0.108, 96],
    blowhole: [0.135, 0],
    flippers: 0.2,
  },
  // A rorqual's: long, flat on top and U-shaped from above, the jaw deep.
  broad: {
    hl: 0.24,
    corner: 0.21,
    top: [
      [0, 0.02],
      [0.01, 0.12],
      [0.12, 0.28],
      [0.19, 0.46],
      [0.25, 0.72],
      [0.32, 0.9],
    ],
    bottom: [
      [0, -0.05],
      [0.01, -0.24],
      [0.1, -0.6],
      [0.22, -0.92],
      [0.3, -1],
    ],
    wide: [
      [0, 0.05],
      [0.01, 0.3],
      [0.12, 0.6],
      [0.25, 0.8],
    ],
    lips: 104,
    rod: false,
    eye: [0.215, 100],
    blowhole: [0.185, 0],
    flippers: 0.27,
  },
  // A sperm whale's block: a third of its length, square in front, with
  // a narrow jaw set back beneath it.
  block: {
    hl: 0.31,
    corner: 0.27,
    // The block stands above the back behind it.
    top: [
      [0, 0.42],
      [0.004, 0.78],
      [0.018, 0.98],
      [0.15, 1.1],
      [0.3, 1.1],
      [0.36, 1.02],
    ],
    bottom: [
      [0, -0.16],
      [0.004, -0.4],
      [0.02, -0.5],
      [0.26, -0.58],
      [0.34, -0.86],
    ],
    wide: [
      [0, 0.16],
      [0.004, 0.42],
      [0.022, 0.56],
      [0.31, 0.7],
    ],
    lips: 180,
    rod: true,
    eye: [0.29, 108],
    blowhole: [0.03, 28],
    flippers: 0.36,
  },
};

/** The trunk behind any head: deepest a third of the way back, the tail stock narrow and deep. */
const TRUNK = {
  top: [
    [0.4, 1],
    [0.6, 0.86],
    [0.78, 0.48],
    [0.9, 0.25],
    [1, 0.12],
  ],
  bottom: [
    [0.38, -1],
    [0.52, -0.9],
    [0.7, -0.52],
    [0.86, -0.25],
    [1, -0.11],
  ],
  wide: [
    [0.36, 0.92],
    [0.52, 0.78],
    [0.7, 0.4],
    [0.84, 0.15],
    [1, 0.09],
  ],
} as const;

/** A head's points followed by the trunk's behind them. */
function joined(head: Pts, trunk: Pts): Pts {
  const last = head[head.length - 1]![0];
  return [...head, ...trunk.filter(([s]) => s > last + 0.04)];
}

interface Plan {
  readonly L: number;
  readonly R: number;
  readonly h: HeadShape;
  /** Each station's place along the body. */
  readonly s: readonly number[];
  /** The last station of the head. */
  readonly HEAD: number;
  /** The mouth's corner. */
  readonly CORNER: number;
  readonly top: (s: number) => number;
  readonly bottom: (s: number) => number;
  readonly wide: (s: number) => number;
}

/** A head's shape with its length scaled, and a beak's. */
function headOf(b: CetaceanBuild): HeadShape {
  const h = HEADS[b.head];
  const k = b.q.head;
  const beak = b.head === "beak" ? b.q.beak : 1;
  // The beak's points (under 0.07) scale by beak, the rest by head.
  const at = (s: number): number =>
    s <= 0.07 ? s * beak * k : 0.07 * beak * k + (s - 0.07) * k;
  const scaled = (pts: Pts): Pts => pts.map(([s, v]) => [at(s), v] as const);
  return {
    ...h,
    hl: at(h.hl),
    corner: at(h.corner),
    top: scaled(h.top),
    bottom: scaled(h.bottom),
    wide: scaled(h.wide),
    eye: [at(h.eye[0]), h.eye[1]],
    blowhole: [at(h.blowhole[0]), h.blowhole[1]],
    flippers: at(h.flippers),
  };
}

function planOf(b: CetaceanBuild): Plan {
  const L = LENGTH * b.q.length;
  const R = 0.1 * L * b.q.girth;
  const h = headOf(b);
  // Stations close together at the snout, where its shape turns fastest.
  const s = Array.from({ length: STATIONS + 1 }, (_, i) =>
    libm.pow(i / STATIONS, 1.25),
  );
  const HEAD = s.findIndex((x) => x >= h.hl);
  const CORNER = s.findIndex((x) => x >= h.corner);
  return {
    L,
    R,
    h,
    s,
    HEAD,
    CORNER,
    top: rounded(joined(h.top, TRUNK.top)),
    bottom: rounded(joined(h.bottom, TRUNK.bottom)),
    wide: rounded(joined(h.wide, TRUNK.wide)),
  };
}

interface Motion {
  /** The stroke's phase, 0 to 1 a fluke beat. */
  readonly phase: number;
  /** A breath's phase, 0 none. */
  readonly breath: number;
}

function motionOf(b: CetaceanBuild): Motion {
  return {
    phase: cycle(b.swim).phase,
    breath: b.blow === 0 ? 0 : cycle(b.blow).phase,
  };
}

interface Body {
  readonly st: Station[];
  readonly pl: Plan;
}

/**
 * The body in 3D, facing +x, its back up. The spine runs midway between
 * the back's profile and the belly's; the stroke is a wave travelling
 * down the tail in the vertical plane, growing toward the flukes, with
 * the head heaving a little against it. At a whole count the wave is
 * spent, so the swim rests on whole counts.
 */
function bodyOf(b: CetaceanBuild, mo: Motion): Body {
  const pl = planOf(b);
  const f = b.feeling;
  const { L, R, s } = pl;
  const n = s.length;
  const w = 2 * Math.PI * mo.phase;
  const k = 2.2;
  const throatAt = (x: number): number =>
    b.grooves
      ? f.throat *
        0.55 *
        libm.pow(libm.sin(Math.PI * clamp((x - 0.03) / 0.45)), 1.2)
      : 0;
  const pts: V3[] = [];
  const rx: number[] = [];
  const ry: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = s[i]!;
    const top = pl.top(x);
    const bottom = pl.bottom(x) - throatAt(x);
    let zc = ((top + bottom) / 2) * R;
    ry.push(Math.max(0.01 * R, ((top - bottom) / 2) * R));
    rx.push(Math.max(0.01 * R, pl.wide(x) * R * (1 + 0.25 * throatAt(x))));
    // The stroke: a wave down the tail, spent at whole counts.
    const tail = clamp((x - 0.4) / 0.6);
    const amp = 0.06 * L * tail * tail;
    zc += amp * (libm.sin(w - k * (1 - x)) + libm.sin(k * (1 - x)));
    zc -= 0.006 * L * libm.sin(w) * libm.pow(clamp(1 - x / 0.4), 2);
    // The arch, humping the back; the droop, letting the tail hang.
    zc += f.arch * 0.07 * L * libm.sin(Math.PI * x);
    zc -= f.droop * 0.09 * L * libm.pow(clamp((x - 0.55) / 0.45), 2);
    pts.push([(0.42 - x) * L, 0, zc]);
  }
  // Pitched about its middle, head down for a positive pitch.
  const mid = Math.round(n * 0.62);
  const pivot = pts[mid]!;
  const a = 20 * f.pitch;
  const turned = pts.map((p) =>
    add3(pivot, rotate3(sub3(p, pivot), [0, 1, 0], a)),
  );
  const st = framed(turned, rx, ry, mid);
  if (!pl.h.rod) {
    return { st, pl };
  }
  // A blunt snout's spine climbs steeply in its first stations, and cut
  // across that climb they would cross each other and fold the outline.
  // The head is one stiff block, so all of it is cut as at its corner.
  const { t, u, l } = st[pl.CORNER]!;
  return {
    st: st.map((x, i) => (i < pl.CORNER ? { ...x, t, u, l } : x)),
    pl,
  };
}

/** The station nearest s along the body. */
function indexAt(pl: Plan, s: number): number {
  let best = 0;
  for (let i = 1; i < pl.s.length; i++) {
    if (Math.abs(pl.s[i]! - s) < Math.abs(pl.s[best]! - s)) {
      best = i;
    }
  }
  return best;
}

/** The fractional station index at s along the body. */
function kAt(pl: Plan, s: number): number {
  const i = Math.max(
    0,
    Math.min(pl.s.length - 2, pl.s.findIndex((x) => x > s) - 1),
  );
  const a = pl.s[i]!;
  const z = pl.s[i + 1]!;
  return i + clamp((s - a) / (z - a));
}

// ----- Fins, flippers, flukes --------------------------------------------------

const DORSALS: Readonly<
  Record<
    Exclude<(typeof CETACEAN_DORSALS)[number], "none">,
    { readonly at: number; readonly height: number; readonly shape: Pts }
  >
> = {
  falcate: {
    at: 0.47,
    height: 1.05,
    shape: [
      [-0.05, 0],
      [0.3, 0.16],
      [0.6, 0.38],
      [0.85, 0.66],
      [1, 0.98],
      [0.88, 0.94],
      [0.62, 0.86],
      [0.35, 0.94],
      [0.12, 1.15],
      [-0.12, 1.35],
    ],
  },
  tall: {
    at: 0.45,
    height: 2.1,
    shape: [
      [-0.05, 0],
      [0.5, 0.1],
      [1, 0.24],
      [0.96, 0.32],
      [0.5, 0.44],
      [0.15, 0.56],
      [-0.1, 0.66],
    ],
  },
  small: {
    at: 0.68,
    height: 0.5,
    shape: [
      [-0.05, 0],
      [0.5, 0.35],
      [1, 0.85],
      [0.85, 0.85],
      [0.45, 0.95],
      [-0.2, 1.4],
    ],
  },
  hump: {
    at: 0.64,
    height: 0.32,
    shape: [
      [-0.05, 0],
      [0.55, 0.5],
      [0.95, 1.1],
      [1, 1.3],
      [0.7, 1.9],
      [0.3, 2.4],
      [-0.3, 2.8],
    ],
  },
};

const FLIPPERS: Readonly<
  Record<
    (typeof CETACEAN_FLIPPERS)[number],
    { readonly span: number; readonly shape: Pts }
  >
> = {
  pointed: {
    span: 0.13,
    shape: [
      [0, 0],
      [0.35, 0.06],
      [0.7, 0.16],
      [1, 0.34],
      [0.86, 0.38],
      [0.5, 0.4],
      [0.15, 0.46],
      [0, 0.5],
    ],
  },
  paddle: {
    span: 0.13,
    shape: [
      [0, 0],
      [0.45, 0.02],
      [0.8, 0.1],
      [0.98, 0.3],
      [0.95, 0.5],
      [0.75, 0.62],
      [0.4, 0.62],
      [0, 0.58],
    ],
  },
  long: {
    span: 0.3,
    shape: [
      [0, 0],
      [0.25, 0.02],
      [0.55, 0.06],
      [0.85, 0.12],
      [1, 0.18],
      [0.92, 0.22],
      [0.6, 0.24],
      [0.3, 0.24],
      [0.08, 0.26],
      [0, 0.28],
    ],
  },
};

const FLUKES: Readonly<
  Record<
    (typeof CETACEAN_FLUKES)[number],
    { readonly span: number; readonly shape: Pts }
  >
> = {
  // One lobe, from the notch out: s out along the span, c back.
  swept: {
    span: 0.13,
    shape: [
      [0, -0.08],
      [0.45, 0.12],
      [0.8, 0.42],
      [1, 0.7],
      [0.9, 0.7],
      [0.6, 0.55],
      [0.3, 0.42],
      [0.08, 0.36],
      [0, 0.3],
    ],
  },
  broad: {
    span: 0.14,
    shape: [
      [0, -0.08],
      [0.55, 0.1],
      [0.9, 0.3],
      [1, 0.46],
      [0.9, 0.5],
      [0.5, 0.42],
      [0.15, 0.34],
      [0, 0.3],
    ],
  },
  scalloped: {
    span: 0.15,
    shape: [
      [0, -0.08],
      [0.5, 0.08],
      [0.85, 0.28],
      [1, 0.46],
      [0.9, 0.5],
      [0.8, 0.45],
      [0.7, 0.5],
      [0.6, 0.44],
      [0.5, 0.47],
      [0.4, 0.4],
      [0.3, 0.42],
      [0.18, 0.35],
      [0.08, 0.36],
      [0, 0.3],
    ],
  },
};

/** A long flipper's leading edge, knobbed with tubercles, as a humpback's is. */
function knobbed(shape: Pts): Pts {
  const out: [number, number][] = [];
  for (let i = 0; i < shape.length; i++) {
    const a = shape[i]!;
    out.push([a[0], a[1]]);
    const z = shape[i + 1];
    if (z === undefined || z[0] <= a[0]) {
      continue;
    }
    for (const t of [0.33, 0.66]) {
      out.push([lerp(a[0], z[0], t), lerp(a[1], z[1], t) - 0.025]);
    }
  }
  return out;
}

interface Fin {
  readonly key: string;
  readonly blade: Blade;
  /** The station it stands on, to order it against the body. */
  readonly on: number;
  /** -1 the animal's right, near from the side; 1 its left; 0 on the midline. */
  readonly side: -1 | 0 | 1;
  /** Which way its colored face looks: a fluke's upper side, a flipper's outer side. */
  readonly out: V3;
  readonly color: string;
  readonly under: string;
}

function finsOf(b: CetaceanBuild, body: Body): Fin[] {
  const { st, pl } = body;
  const out: Fin[] = [];
  const c = b.colors;
  if (b.dorsal !== "none") {
    const d = DORSALS[b.dorsal];
    const i = indexAt(pl, d.at);
    const x = st[i]!;
    out.push({
      key: "dorsalFin",
      blade: {
        root: surface(x, 0, 0.9),
        S: x.u,
        C: scale3(x.t, -1),
        span: d.height * pl.R * b.q.dorsal,
        shape: d.shape,
        thick: 0.2,
      },
      on: i,
      side: 0,
      out: x.l,
      color: c.back,
      under: c.back,
    });
  }
  // The flippers, low on the sides behind the head, out, down and back.
  const fl = FLIPPERS[b.flippers];
  const fi = indexAt(pl, pl.h.flippers);
  const fx = st[fi]!;
  for (const side of [-1, 1] as const) {
    const S = norm3(
      add3(
        add3(scale3(fx.l, side * 0.62), scale3(fx.u, -0.62)),
        scale3(fx.t, -0.48),
      ),
    );
    const C0 = scale3(fx.t, -1);
    const C = norm3(sub3(C0, scale3(S, dot3(C0, S))));
    out.push({
      key: side === -1 ? "flipper" : "flipperFar",
      blade: {
        root: surface(fx, side * 122, 0.92),
        S,
        C,
        span: fl.span * pl.L * b.q.flippers,
        shape: b.knobs && b.flippers === "long" ? knobbed(fl.shape) : fl.shape,
        thick: 0.08,
      },
      on: fi,
      side,
      out: scale3(fx.l, side),
      color: c.flipper,
      under: c.flipper === c.back ? toned(c.back, 0.08) : c.flipper,
    });
  }
  // The flukes, level with the tail stock's end, each lobe out to its side.
  const last = st.length - 1;
  const e = st[last]!;
  const fk = FLUKES[b.flukes];
  for (const side of [-1, 1] as const) {
    out.push({
      key: side === -1 ? "fluke" : "flukeFar",
      blade: {
        root: add3(e.p, scale3(e.t, 0.6 * e.rx)),
        S: scale3(e.l, side),
        C: scale3(e.t, -1),
        span: fk.span * pl.L * b.q.flukes,
        shape: fk.shape,
        thick: 0.06,
      },
      on: last,
      side,
      out: e.u,
      color: c.back,
      under: toned(mix(c.back, c.belly, 0.6), 0),
    });
  }
  return out;
}

// ----- Drawing ------------------------------------------------------------------

type Tone = (color: string, k: number) => string;

function toneAt(cam: Camera, body: Body, p: V3): number {
  const mid = body.st[indexAt(body.pl, 0.38)]!.p;
  return clamp(
    (depthOf(cam, p) - depthOf(cam, mid)) / (0.5 * body.pl.L),
    -1,
    1,
  );
}

function drawFin(
  b: CetaceanBuild,
  cam: Camera,
  fin: Fin,
  tone: Tone,
  k: number,
): Element {
  // The face toward the viewer: the colored one, or the under side.
  const n = bladeNormal(fin.blade);
  const outer = dot3(n, fin.out) >= 0 ? n : scale3(n, -1);
  const fill = tone(dot3(outer, toViewer(cam)) >= 0 ? fin.color : fin.under, k);
  return group({ key: fin.key }, [
    polygon(bladeOutline(cam, fin.blade), {
      key: "blade",
      ...painted(b.outline)(fill),
    }),
  ]);
}

/** The body's strips at a station: its belly, flanks and cape. */
function stripsAt(b: CetaceanBuild, s: number): Piece[] {
  const c = b.colors;
  // The pale belly narrows from the throat to the tail stock.
  const belly = lerp(104, 150, smoothstep((s - 0.3) / 0.7));
  const out: Piece[] = [];
  if (c.cape !== undefined && s > 0.14 && s < 0.62) {
    const w = 46 * libm.sin(Math.PI * clamp((s - 0.14) / 0.48));
    if (w > 4) {
      out.push(strip("pattern", "cape", c.cape, -w, w));
    }
  }
  if (c.flanks !== undefined) {
    out.push(strip("pattern", "flankL", c.flanks, belly - 34, belly));
    out.push(strip("pattern", "flankR", c.flanks, -belly, -belly + 34));
  }
  out.push(strip("belly", "belly", c.belly, belly, 360 - belly));
  return out;
}

/**
 * The body's strips carried onto the head, above its lips: the head is
 * drawn apart from the body so its jaw can open, and its flanks, cape
 * and belly run on from the body's without a seam.
 */
function bandsOn(
  b: CetaceanBuild,
  cam: Camera,
  pl: Plan,
  run: readonly Station[],
  from: number,
  lips: number,
  tone: Tone,
  k: number,
  only?: string,
): Element[] {
  const runs = new Map<
    string,
    { color: string; pts: [number, number, number][] }
  >();
  const windows: readonly (readonly [number, number, string])[] =
    lips >= 180
      ? [[-360, 360, ""]]
      : [
          [-lips, lips, ""],
          [360 - lips, 360 + lips, "'"],
        ];
  for (let i = from; i < run.length; i++) {
    for (const p of stripsAt(b, pl.s[i]!)) {
      if (only !== undefined && p.part !== only) {
        continue;
      }
      const a = p.at[0]![1];
      const z = p.at[1]![1];
      // The strip's angles within the head above the lips, on either
      // side of the belly.
      for (const [lo, hi, part] of windows) {
        const x = Math.max(a, lo);
        const y = Math.min(z, hi);
        if (y - x < 0.5) {
          continue;
        }
        const id = p.id + part;
        const band = runs.get(id) ?? { color: p.color, pts: [] };
        band.pts.push([i, x, y]);
        runs.set(id, band);
      }
    }
  }
  const out: Element[] = [];
  for (const [id, band] of runs) {
    if (band.pts.length < 2) {
      continue;
    }
    const o = patchOn(cam, run, [
      ...band.pts.map(([i, x]) => [i, x] as const),
      ...band.pts
        .slice()
        .reverse()
        .map(([i, , y]) => [i, y] as const),
    ]);
    if (o !== null) {
      out.push(
        polygon(o, {
          key: id.replace("'", "2"),
          fill: tone(band.color, k),
          stroke: null,
        }),
      );
    }
  }
  return out;
}

/** An ellipse of [s, theta] as a patch's outline: its middle, half its length and its half width in degrees. */
function oval(
  pl: Plan,
  s: number,
  theta: number,
  half: number,
  wide: number,
  tilt = 0,
): [number, number][] {
  return Array.from({ length: 18 }, (_, i) => {
    const a = (2 * Math.PI * i) / 18;
    const ds = half * libm.cos(a);
    return [
      kAt(pl, s + ds),
      theta + wide * libm.sin(a) + (tilt * ds) / half,
    ] as [number, number];
  });
}

function drawPatch(
  cam: Camera,
  st: readonly Station[],
  pts: readonly (readonly [number, number])[],
  key: string,
  fill: string,
): Element | null {
  const o = patchOn(cam, st, pts);
  return o === null ? null : polygon(o, { key, fill, stroke: null });
}

/** The orca's patches, a rorqual's mottling: markings over the body. */
function drawMarkings(
  b: CetaceanBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
  k: number,
): Element[] {
  const { st, pl } = body;
  const c = b.colors;
  const out: Element[] = [];
  if (b.saddle) {
    const d = DORSALS[b.dorsal === "none" ? "falcate" : b.dorsal];
    const e = drawPatch(
      cam,
      st,
      oval(pl, d.at + 0.1, 0, 0.055, 40),
      "saddle",
      tone(c.saddle, k),
    );
    if (e !== null) {
      out.push(e);
    }
  }
  if (b.flank) {
    // The pale lobe sweeping up the flank behind the dorsal fin.
    for (const side of [-1, 1] as const) {
      const lobe: [number, number][] = (
        [
          [0.46, 152],
          [0.52, 118],
          [0.57, 86],
          [0.62, 66],
          [0.67, 70],
          [0.71, 92],
          [0.76, 128],
          [0.8, 152],
        ] as const
      ).map(([s, t]) => [kAt(pl, s), side * t]);
      const e = drawPatch(
        cam,
        st,
        lobe,
        side < 0 ? "flank" : "flankFar",
        tone(c.belly, k),
      );
      if (e !== null) {
        out.push(e);
      }
    }
  }
  if (b.eyePatch) {
    const [es, et] = pl.h.eye;
    for (const side of [-1, 1] as const) {
      const e = drawPatch(
        cam,
        st,
        oval(pl, es + 0.05, side * (et - 30), 0.045, 12, -side * 8),
        side < 0 ? "eyePatch" : "eyePatchFar",
        tone(c.accent, k),
      );
      if (e !== null) {
        out.push(e);
      }
    }
  }
  if (b.markings === "mottled") {
    // Pale spots strewn over the back and shoulders.
    const n = Math.max(1, b.marks);
    const g = 0.7548776662466927;
    for (let i = 0; i < n; i++) {
      const s = lerp(pl.h.hl + 0.02, 0.86, (i * g) % 1);
      const t = lerp(-120, 120, (i * 0.5698402909980532 + 0.31) % 1);
      // Blotches drawn out along the body, of uneven sizes.
      const r = 0.0075 * b.q.marks * (0.6 + 0.8 * ((i * 0.37) % 1));
      const e = drawPatch(
        cam,
        st,
        oval(
          pl,
          s,
          t,
          1.7 * r,
          (r * pl.L * 180) / (Math.PI * pl.R * pl.wide(s)),
        ),
        `spot${i}`,
        tone(mix(c.back, "#dfe6ea", 0.22), k),
      );
      if (e !== null) {
        out.push(e);
      }
    }
  }
  return out;
}

/** Where a rod jaw begins, set back from the snout. */
function jawFrom(b: CetaceanBuild, pl: Plan): number {
  return indexAt(pl, 0.035 * b.q.head);
}

/** The lower jaw's stations, dropped `gape` degrees about the mouth's corner. */
function jawStations(b: CetaceanBuild, body: Body, gape: number): Station[] {
  const { st, pl } = body;
  const corner = st[pl.CORNER]!;
  if (pl.h.rod) {
    // A sperm whale's narrow jaw, a rod under the head, from a little
    // behind the snout to the corner.
    const from = jawFrom(b, pl);
    const r = 0.17 * pl.R;
    const hinge = surface(corner, 180, 1);
    return st.slice(from, pl.CORNER + 1).map((x, i, all) => {
      const u = i / (all.length - 1);
      const p = add3(surface(x, 180, 1), scale3(x.u, -0.35 * r));
      const turned = add3(hinge, rotate3(sub3(p, hinge), corner.l, gape));
      return {
        ...x,
        p: turned,
        t: rotate3(x.t, corner.l, gape),
        u: rotate3(x.u, corner.l, gape),
        rx: r * (0.7 + 0.5 * smoothstep(u * 3)),
        ry: r * (0.6 + 0.4 * smoothstep(u * 3)),
      };
    });
  }
  const hinge = surface(corner, 180, 0.4);
  const axis = corner.l;
  return st.slice(0, pl.CORNER + 1).map((x) => ({
    ...x,
    p: add3(hinge, rotate3(sub3(x.p, hinge), axis, gape)),
    t: rotate3(x.t, axis, gape),
    u: rotate3(x.u, axis, gape),
  }));
}

function nearSide(cam: Camera, x: Station): -1 | 1 {
  return facingAt(cam, x, -90) >= facingAt(cam, x, 90) ? -1 : 1;
}

/**
 * The jaw's and the head's outlines, whether the jaw shows past the
 * head, and the mouth's line, upper lip over lower, as far as it faces
 * the camera: from above a rod jaw lies under the head, and the lips
 * of the rest along its sides.
 */
function lipsOf(
  b: CetaceanBuild,
  cam: Camera,
  body: Body,
  jaw: readonly Station[],
): {
  readonly jawShape: Vec[];
  readonly headShape: Vec[];
  readonly jawShows: boolean;
  readonly line: Vec[];
} {
  const { st, pl } = body;
  const h = pl.h;
  const lips = h.lips;
  const head = st.slice(0, pl.HEAD + 2);
  const up = head.slice(0, pl.CORNER + 1);
  const side = nearSide(cam, st[pl.CORNER]!);
  const lipLine = (run: readonly Station[], theta: number): Vec[] =>
    run.map((x) => project(cam, surface(x, theta)));
  const jawShape = h.rod
    ? runOutline(cam, jaw, -180, 180)
    : runOutline(cam, jaw, lips - 14, 360 - lips + 14);
  const headShape = h.rod
    ? runOutline(cam, head, -180, 180)
    : runOutline(cam, head, -lips, lips);
  const jawShows =
    jawShape.length > 2 && !jawShape.every((q) => insidePolygon(headShape, q));
  const line = h.rod
    ? jawShows
      ? lipLine(jaw.slice(0, -1), 0)
      : []
    : lipLine(up.slice(1), side * lips).filter(
        (_, i) => facingAt(cam, up[i + 1]!, side * lips) > -0.25,
      );
  return { jawShape, headShape, jawShows, line };
}

/** The jaw's stations at the build's gape, as drawHead opens them. */
function gapedJaw(b: CetaceanBuild, body: Body): Station[] {
  const open = b.feeling.gape;
  const gape = (body.pl.h.rod ? 40 : b.mouth === "baleen" ? 30 : 24) * open;
  return jawStations(b, body, gape);
}

function drawHead(
  b: CetaceanBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
  k: number,
): Element[] {
  const { st, pl } = body;
  const h = pl.h;
  const c = b.colors;
  const open = b.feeling.gape;
  const jaw = gapedJaw(b, body);
  const head = st.slice(0, pl.HEAD + 2);
  const side = nearSide(cam, st[pl.CORNER]!);
  const lips = h.lips;
  const out: Element[] = [];
  const up = head.slice(0, pl.CORNER + 1);
  // Where the lips meet: along the head and along the jaw. A rod jaw
  // meets the head's underside.
  const upperRun = h.rod ? st.slice(jawFrom(b, pl), pl.CORNER + 1) : up;
  const upperTheta = h.rod ? 180 : side * lips;
  const lowerTheta = h.rod ? 0 : side * lips;
  const lipLine = (run: readonly Station[], theta: number): Vec[] =>
    run.map((x) => project(cam, surface(x, theta)));
  if (open > 0.02) {
    const upper = lipLine(upperRun, upperTheta);
    const lower = lipLine(jaw, lowerTheta);
    out.push(
      polygon([...upper, ...lower.slice().reverse()], {
        key: "gape",
        fill: GAPE,
        stroke: null,
      }),
    );
    if (b.mouth === "baleen") {
      // The baleen: a comb of dark plates hanging from the upper jaw,
      // three quarters of the way down to the lower lip.
      const hang = upper.map((p, i): Vec => {
        const q = lower[Math.min(lower.length - 1, i)]!;
        return [lerp(p[0], q[0], 0.72), lerp(p[1], q[1], 0.72)];
      });
      const plates: Vec[][] = upper
        .map((p, i): Vec[] => [p, hang[i]!])
        .filter((_, i) => i > 0 && i < upper.length - 1);
      out.push(
        group({ key: "baleen" }, [
          polygon([...upper, ...hang.slice().reverse()], {
            key: "comb",
            fill: tone(c.baleen, k),
            stroke: null,
          }),
          path(
            plates.flatMap((l) => P.polyline(l)),
            {
              key: "plates",
              color: tone(toned(c.baleen, isDark(c.baleen) ? 0.14 : -0.14), k),
              width: 0.006 * pl.L,
              cap: "round",
            },
          ),
        ]),
      );
    } else {
      const teeth: Element[] = [];
      const count = h.rod ? 12 : b.head === "blunt" ? 9 : 14;
      const size = (h.rod ? 0.1 : b.head === "blunt" ? 0.09 : 0.05) * pl.R;
      const jaws: readonly boolean[] =
        b.teeth === "lower" || h.rod ? [true] : [true, false];
      for (let i = 0; i < count; i++) {
        const u = lerp(0.08, 0.85, i / (count - 1));
        for (const lowerJaw of jaws) {
          const run = lowerJaw ? jaw : upperRun;
          const theta = lowerJaw ? lowerTheta : upperTheta;
          const kk = Math.min(run.length - 1, Math.round(u * (run.length - 1)));
          const base = onRun(run, u, theta);
          const x = run[kk]!;
          const tip = add3(base, scale3(x.u, (lowerJaw ? 1 : -1) * size));
          const w = 0.4 * size;
          teeth.push(
            polygon(
              [
                project(cam, add3(base, scale3(x.t, w))),
                project(cam, add3(base, scale3(x.t, -w))),
                project(cam, tip),
              ],
              {
                key: `tooth${lowerJaw ? "" : "Up"}${i}`,
                fill: TOOTH,
                stroke: null,
              },
            ),
          );
        }
      }
      out.push(group({ key: "teeth" }, teeth));
    }
  }
  const chin = tone(c.chin, k);
  const { jawShape, headShape, jawShows, line } = lipsOf(b, cam, body, jaw);
  // From above the jaw lies under the head, and nothing of it shows.
  const jawEl = jawShows
    ? group({ key: "jaw" }, [
        polygon(jawShape, { key: "shape", ...painted(b.outline)(chin) }),
      ])
    : null;
  const headEls: Element[] = [
    polygon(headShape, {
      key: "shape",
      ...painted(b.outline)(tone(c.back, k)),
    }),
  ];
  // A tube's outline runs along its sides, and a blunt front tipped
  // toward the camera bulges past it: each ring's face that does is
  // drawn in, so the front of the head is whole.
  const faces = h.rod
    ? frontFaces(cam, head, 180, headShape)
    : frontFaces(cam, up, lips, headShape);
  if (faces.length > 0) {
    headEls.unshift(
      path(
        faces.flatMap((f) => P.polyline(f, true)),
        { key: "front", fill: tone(c.back, k), stroke: null },
      ),
    );
  }
  // The throat between the mouth's corner and the body, under the lips.
  const throat = h.rod
    ? []
    : runOutline(
        cam,
        st.slice(pl.CORNER, pl.HEAD + 2),
        lips - 14,
        360 - lips + 14,
      );
  if (throat.length > 2) {
    headEls.unshift(
      polygon(throat, { key: "throat", fill: tone(c.belly, k), stroke: null }),
    );
  }
  const bands = bandsOn(b, cam, pl, head, 0, h.rod ? 179 : lips, tone, k);
  const isBelly = (e: Element): boolean => e.key?.startsWith("belly") === true;
  if (bands.some(isBelly)) {
    headEls.push(group({ key: "belly" }, bands.filter(isBelly)));
  }
  const pattern = bands.filter((e) => !isBelly(e));
  if (c.cape !== undefined) {
    // The cape's dark saddle over the melon.
    const e = drawPatch(
      cam,
      head,
      [
        [kAt(pl, h.hl * 0.55), -6],
        [kAt(pl, h.hl * 0.55), 6],
        [pl.HEAD + 1, 40],
        [pl.HEAD + 1, -40],
      ],
      "cape",
      tone(c.cape, k),
    );
    if (e !== null) {
      pattern.push(e);
    }
  }
  if (pattern.length > 0) {
    headEls.push(group({ key: "pattern" }, pattern));
  }
  // The mouth's line, upper lip over lower.
  const mouthEl =
    line.length > 1
      ? path(P.smooth(line), {
          key: "mouth",
          color: inkOn(tone(c.back, k)),
          width: 0.0035 * pl.L,
          cap: "round",
          opacity: 0.7,
        })
      : null;
  // The jaw under the head: the head's lips, or a sperm whale's
  // overhanging block, lie over it.
  if (jawEl !== null) {
    out.push(jawEl);
  }
  out.push(group({ key: "head" }, headEls));
  if (mouthEl !== null) {
    out.push(mouthEl);
  }
  return out;
}

/** How squarely the eye on `side` faces the camera: it is drawn from 0.1. */
function eyeFacing(cam: Camera, body: Body, side: -1 | 1): number {
  const { st, pl } = body;
  const [es, et] = pl.h.eye;
  return facingAt(cam, st[indexAt(pl, es)]!, side * et);
}

/** The small dark eye, ringed where the skin round it is as dark. */
function drawEye(
  b: CetaceanBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
  k: number,
): Element[] {
  const { st, pl } = body;
  const [es, et] = pl.h.eye;
  const out: Element[] = [];
  for (const side of [-1, 1] as const) {
    const fa = eyeFacing(cam, body, side);
    if (fa < 0.1) {
      continue;
    }
    const at = project(
      cam,
      onRun(st.slice(0, pl.HEAD + 2), kAt(pl, es) / (pl.HEAD + 1), side * et),
    );
    const R = 0.075 * pl.R * b.q.eye * (pl.h.rod ? 0.9 : 1);
    const squash = Math.max(0.45, Math.sqrt(fa));
    const skin = tone(b.colors.back, k);
    const parts: Element[] = [];
    if (isDark(b.colors.iris) === isDark(skin) || b.eyePatch) {
      parts.push(
        ellipse(R * 1.45 * squash, R * 1.3, {
          key: "ring",
          fill: toned(skin, isDark(skin) ? 0.2 : -0.16),
          stroke: null,
        }),
      );
    }
    parts.push(
      ellipse(R * squash, R * 0.8, {
        key: "iris",
        fill: apart(b.colors.iris, PUPIL),
        stroke: null,
      }),
      circle(R * 0.42, { key: "pupil", fill: PUPIL, stroke: null }),
      circle(R * 0.2, {
        key: "glint",
        at: [R * 0.28, R * 0.25],
        fill: SCLERA,
        stroke: null,
      }),
    );
    out.push(group({ key: side < 0 ? "eye" : "eyeFar", at }, parts));
  }
  return out;
}

/**
 * The faces of a run's rings that reach past its outline: each the
 * ring's visible arc within ±lips, closed across.
 */
function frontFaces(
  cam: Camera,
  run: readonly Station[],
  lips: number,
  outline: readonly Vec[],
): Vec[][] {
  const out: Vec[][] = [];
  for (const x of run) {
    const r = shown(cam, x, -lips, lips);
    if (r === null) {
      continue;
    }
    const face = Array.from({ length: 13 }, (_, i) =>
      project(cam, surface(x, lerp(r[0], r[1], i / 12))),
    );
    if (face.some((q) => !insidePolygon(outline, q))) {
      out.push(face);
    }
  }
  return out;
}

/** The blowhole, one crescent or a pair in a V, where the camera can see it. */
function blowholeAt(body: Body): {
  readonly p: V3;
  readonly x: Station;
  readonly theta: number;
} {
  const { st, pl } = body;
  const [bs, bt] = pl.h.blowhole;
  const i = indexAt(pl, bs);
  const x = st[i]!;
  return { p: surface(x, bt), x, theta: bt };
}

/** Whether the blowhole faces the camera enough to be drawn. */
function blowholeShows(cam: Camera, body: Body): boolean {
  const { x, theta } = blowholeAt(body);
  return facingAt(cam, x, theta) >= 0.05;
}

/** The parts the view may hide. */
const VIEWED = ["mouth", "eye", "blowhole", "belly"];

/**
 * Which of the parts the view may hide the drawing draws, by its own
 * tests: the mouth's line (drawHead), the near eye (drawEye), the
 * blowhole (drawBlowhole), and the belly's pale strip, on the body or
 * the head (bandsOn).
 */
function drawnIn(b: CetaceanBuild): Set<string> {
  const { cam, body } = solve(b);
  const { st, pl } = body;
  const out = new Set<string>();
  if (lipsOf(b, cam, body, gapedJaw(b, body)).line.length > 1) {
    out.add("mouth");
  }
  if (eyeFacing(cam, body, nearSide(cam, st[pl.CORNER]!)) >= 0.1) {
    out.add("eye");
  }
  if (blowholeShows(cam, body)) {
    out.add("blowhole");
  }
  const tone = tonerOf();
  const head = st.slice(0, pl.HEAD + 2);
  const lips = pl.h.rod ? 179 : pl.h.lips;
  if (
    bandsOn(b, cam, pl, st, pl.HEAD, 360, tone, 0, "belly").length > 0 ||
    bandsOn(b, cam, pl, head, 0, lips, tone, 0, "belly").length > 0
  ) {
    out.add("belly");
  }
  return out;
}

function drawBlowhole(
  b: CetaceanBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
  k: number,
): Element | null {
  const { x, theta } = blowholeAt(body);
  if (!blowholeShows(cam, body)) {
    return null;
  }
  const w = 0.13 * body.pl.R;
  const dark = tone(
    toned(b.colors.back, isDark(b.colors.back) ? 0.22 : -0.35),
    k,
  );
  const slit = (off: number, lean: number): Vec[] =>
    Array.from({ length: 5 }, (_, i) => {
      const a = -1 + i / 2;
      const p = add3(
        surface(x, theta + off + (a * w * 180) / (Math.PI * x.rx)),
        scale3(x.t, (lean * a + 0.35 * a * a) * w * 0.6),
      );
      return project(cam, p);
    });
  const lines =
    b.mouth === "baleen"
      ? [slit(-9, 0.7), slit(9, -0.7)]
      : [slit(0, b.head === "block" ? 0.9 : 0)];
  return path(
    lines.flatMap((l) => P.smooth(l)),
    {
      key: "blowhole",
      color: dark,
      width: 0.018 * body.pl.R * 2.2,
      cap: "round",
    },
  );
}

/**
 * The spout's height, as a share of the body's length, and its width;
 * a spray bursts from a narrow jet into a crown thrown off as drops.
 */
const SPOUTS: Readonly<
  Record<
    (typeof CETACEAN_SPOUTS)[number],
    {
      readonly h: number;
      readonly w: number;
      readonly top: number;
      readonly spray?: boolean;
    }
  >
> = {
  puff: { h: 0.07, w: 0.02, top: 0.035 },
  bushy: { h: 0.2, w: 0.008, top: 0.06, spray: true },
  column: { h: 0.3, w: 0.016, top: 0.045 },
  forward: { h: 0.15, w: 0.016, top: 0.04 },
};

/** The spout: misty breath rising from the blowhole, spreading and fading. */
function spoutOf(
  b: CetaceanBuild,
  body: Body,
  breath: number,
): {
  readonly base: V3;
  readonly dir: V3;
  readonly h: number;
  readonly w0: number;
  readonly w1: number;
  readonly fade: number;
  readonly spray: boolean;
} | null {
  if (breath <= 0) {
    return null;
  }
  const { p, x } = blowholeAt(body);
  const sp = SPOUTS[b.spout];
  const L = body.pl.L;
  const rise = smoothstep(breath / 0.3);
  const fade = 1 - smoothstep((breath - 0.4) / 0.6);
  // A sperm whale's points forward and to its left, at 45°.
  const dir =
    b.spout === "forward"
      ? norm3(add3(add3(x.u, scale3(x.t, 0.85)), scale3(x.l, 0.45)))
      : x.u;
  return {
    base: p,
    dir,
    h: sp.h * L * rise,
    w0: sp.w * L,
    w1: sp.top * L * (1 + 0.5 * breath),
    fade,
    spray: sp.spray === true,
  };
}

function spoutOutline(
  cam: Camera,
  sp: NonNullable<ReturnType<typeof spoutOf>>,
): Vec[] {
  const a = project(cam, sp.base);
  const z = project(cam, add3(sp.base, scale3(sp.dir, sp.h)));
  const dx = z[0] - a[0];
  const dy = z[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // Puffs of mist along the plume, [lateral, along, radius], each wider
  // than the one below and set a little to one side or the other, so the
  // plume widens as it rises and billows at its edges: its outline is
  // their envelope either side.
  const puffs: [number, number, number][] = [];
  const n0 = 9;
  for (let i = 0; i < n0; i++) {
    const t = i / (n0 - 1);
    const r = lerp(sp.w0, sp.w1, libm.pow(t, 0.7));
    puffs.push([
      (i % 2 === 0 ? 0.32 : -0.32) * r * t,
      len * (0.06 + 0.8 * t),
      r * (i % 3 === 1 ? 0.85 : 1),
    ]);
  }
  const top = Math.max(...puffs.map(([, y, r]) => y + r));
  const n = 28;
  const left: Vec[] = [];
  const right: Vec[] = [];
  const to = (x: number, y: number): Vec => [
    a[0] + ux * y - uy * x,
    a[1] + uy * y + ux * x,
  ];
  for (let i = 0; i <= n; i++) {
    const y = (top * i) / n;
    let lo = 0;
    let hi = 0;
    for (const [x, py, r] of puffs) {
      const d = r * r - (y - py) * (y - py);
      if (d > 0) {
        const c = Math.sqrt(d);
        lo = Math.min(lo, x - c);
        hi = Math.max(hi, x + c);
      }
    }
    lo = Math.min(lo, -sp.w0 * 0.5 * (1 - y / top));
    hi = Math.max(hi, sp.w0 * 0.5 * (1 - y / top));
    left.push(to(lo, y));
    right.push(to(hi, y));
  }
  return [...left, ...right.reverse()];
}

/**
 * A spray: a jet rising from the blowhole that breaks at its top and
 * falls away either side in arcs, thrown off as drops at their ends,
 * the column first, the arcs and drops after.
 */
function sprayOf(
  cam: Camera,
  sp: NonNullable<ReturnType<typeof spoutOf>>,
): { readonly jet: Vec[]; readonly spray: Vec[][] } | null {
  if (!sp.spray) {
    return null;
  }
  const a = project(cam, sp.base);
  const z = project(cam, add3(sp.base, scale3(sp.dir, sp.h)));
  const dx = z[0] - a[0];
  const dy = z[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const at = (x: number, y: number): Vec => [
    a[0] + ux * y - uy * x,
    a[1] + uy * y + ux * x,
  ];
  const w = sp.w1;
  const top = len * 0.8;
  const jet = [
    at(-sp.w0 * 0.5, 0),
    at(-w * 0.2, top),
    at(0, top + w * 0.25),
    at(w * 0.2, top),
    at(sp.w0 * 0.5, 0),
  ];
  const spray: Vec[][] = [];
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      // Each arc goes up and out from the top of the jet, then down.
      const c: Vec = [side * w * (0.8 + 0.5 * k), top + len * (0.2 - 0.05 * k)];
      const e: Vec = [
        side * w * (1.5 + 0.7 * k),
        top - len * (0.22 + 0.12 * k),
      ];
      const pts: Vec[] = [];
      for (let m = 0; m <= 10; m++) {
        const t = m / 10;
        const x = 2 * (1 - t) * t * c[0] + t * t * e[0];
        const y =
          (1 - t) * (1 - t) * top + 2 * (1 - t) * t * c[1] + t * t * e[1];
        pts.push(at(x, y));
      }
      spray.push(ribbon(pts, [w * 0.45, w * 0.36, w * 0.1]));
      // Drops beyond the arc's end, falling.
      for (let d = 1; d <= 2; d++) {
        const r = w * (0.13 - 0.03 * d);
        const cx = e[0] + side * w * 0.12 * d;
        const cy = e[1] - len * 0.07 * d;
        const ring: Vec[] = [];
        for (let m = 0; m < 10; m++) {
          const q = (m / 10) * Math.PI * 2;
          ring.push(at(cx + r * libm.cos(q), cy + r * libm.sin(q)));
        }
        spray.push(ring);
      }
    }
  }
  return { jet, spray };
}

/** Wrinkles on the skin behind the head, as a sperm whale's back is creased. */
function drawWrinkles(
  b: CetaceanBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
  k: number,
): Element | null {
  const { st, pl } = body;
  const lines: Vec[][] = [];
  for (let r = 0; r < 7; r++) {
    const theta = -108 + r * 22;
    const from = pl.h.hl + 0.04 + 0.03 * (r % 3);
    for (let s = from; s < 0.84; s += 0.13) {
      const pts: Vec[] = [];
      for (let m = 0; m <= 6; m++) {
        const ss = s + (m / 6) * 0.085;
        const kk = kAt(pl, ss);
        const i = Math.floor(kk);
        const th = theta + 2 * libm.sin(m * 1.3 + r);
        if (facingAt(cam, st[i]!, th) < 0.15) {
          pts.length = 0;
          break;
        }
        pts.push(project(cam, onRun(st, kk / (st.length - 1), th)));
      }
      if (pts.length > 1) {
        lines.push(pts);
      }
    }
  }
  if (lines.length === 0) {
    return null;
  }
  return path(
    lines.flatMap((l) => P.smooth(l)),
    {
      key: "wrinkles",
      color: tone(
        toned(b.colors.back, isDark(b.colors.back) ? 0.07 : -0.08),
        k,
      ),
      width: 0.003 * pl.L,
      cap: "round",
    },
  );
}

/** Tubercles on the head, as a humpback's are knobbed. */
function drawKnobs(
  b: CetaceanBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
  k: number,
): Element | null {
  const { st, pl } = body;
  const head = st.slice(0, pl.HEAD + 1);
  const out: Element[] = [];
  let n = 0;
  for (const theta of [-34, -14, 14, 34, -78, 78]) {
    for (let i = 0; i < 6; i++) {
      const u = 0.06 + 0.12 * i + (Math.abs(theta) > 50 ? 0.05 : 0);
      if (u > (Math.abs(theta) > 50 ? 0.8 : 0.75)) {
        continue;
      }
      const kk = Math.round(u * (head.length - 1));
      if (facingAt(cam, head[kk]!, theta) < 0.15) {
        continue;
      }
      out.push(
        circle(0.045 * pl.R, {
          key: `knob${n++}`,
          at: project(cam, onRun(head, u, theta, 1.02)),
          fill: tone(
            toned(b.colors.back, isDark(b.colors.back) ? 0.12 : -0.1),
            k,
          ),
          stroke: null,
        }),
      );
    }
  }
  return out.length === 0 ? null : group({ key: "knobs" }, out);
}

/** Throat grooves: pleats from the chin back along the belly, spread when the throat fills. */
function drawGrooves(
  b: CetaceanBuild,
  cam: Camera,
  body: Body,
  jaw: readonly Station[],
  tone: Tone,
  k: number,
): Element | null {
  const { st, pl } = body;
  const lines: Vec[][] = [];
  const end = 0.47;
  const color = tone(
    toned(b.colors.belly, isDark(b.colors.belly) ? 0.16 : -0.2),
    k,
  );
  for (let g = -5; g <= 5; g++) {
    const theta = 180 + g * 11;
    const pts: Vec[] = [];
    for (let m = 0; m <= 24; m++) {
      const s = lerp(0.015, end - 0.02 * Math.abs(g), m / 24);
      let p: V3;
      let x: Station;
      if (s <= pl.h.corner && !pl.h.rod) {
        const u = s / pl.h.corner;
        const kk = Math.min(jaw.length - 1, Math.round(u * (jaw.length - 1)));
        x = jaw[kk]!;
        p = onRun(jaw, u, theta, 1.005);
      } else if (s > pl.h.corner) {
        const kk = kAt(pl, s);
        x = st[Math.round(kk)]!;
        p = onRun(st, kk / (st.length - 1), theta, 1.005);
      } else {
        continue;
      }
      if (facingAt(cam, x, theta) < 0.08) {
        if (pts.length > 1) {
          lines.push(pts.slice());
        }
        pts.length = 0;
        continue;
      }
      pts.push(project(cam, p));
    }
    if (pts.length > 1) {
      lines.push(pts);
    }
  }
  if (lines.length === 0) {
    return null;
  }
  return path(
    lines.flatMap((l) => P.smooth(l)),
    {
      key: "grooves",
      color,
      width: 0.005 * pl.L,
      cap: "round",
    },
  );
}

/** The melon's place and the jaw's, on the near side, for its sonar. */
function sonarOf(b: CetaceanBuild, cam: Camera, body: Body) {
  const { st, pl } = body;
  const h = pl.h;
  const side = nearSide(cam, st[pl.CORNER]!);
  const head = st.slice(0, pl.HEAD + 2);
  const at = (s: number, theta: number, inward = 1): Vec =>
    project(
      cam,
      onRun(head, kAt(pl, s) / (head.length - 1), side * theta, inward),
    );
  // From over the beak back to the blowhole, at the front of the head.
  const front = h.corner * 0.62;
  const back = h.blowhole[0] * 0.92;
  const melon: Vec[] = [
    at(front, 8, 0.96),
    at(lerp(front, back, 0.35), 4, 0.96),
    at(lerp(front, back, 0.8), 4, 0.94),
    at(back, 30, 0.8),
    at(lerp(front, back, 0.75), 58, 0.8),
    at(lerp(front, back, 0.3), 62, 0.9),
  ];
  // The jaw's fat, from near its tip back to the ear behind the eye.
  const jaw: Vec[] = [
    at(h.corner * 0.45, h.lips + 22, 0.9),
    at(h.corner * 0.9, h.lips + 18, 0.9),
    at(Math.min(h.hl * 0.9, h.eye[0] * 1.25), h.lips + 4, 0.85),
    at(Math.min(h.hl * 0.85, h.eye[0] * 1.15), h.lips + 24, 0.9),
    at(h.corner * 0.6, h.lips + 40, 0.96),
  ];
  return { melon, jaw, out: melon[0]!, back: jaw[0]! };
}

/** How far a train of clicks is drawn to reach with no fish ahead. */
const CALL_REACH = 0.7;

/** The melon, the clicks it sends ahead, the fish they meet and the echo. */
function drawSonar(b: CetaceanBuild, cam: Camera, body: Body): Element[] {
  const { melon, jaw, out: from, back: to } = sonarOf(b, cam, body);
  const L = body.pl.L;
  const p = b.call === 0 ? 0 : cycle(b.call).phase;
  const out: Element[] = [];
  if (b.melon === true) {
    const fat = (pts: readonly Vec[], key: string): Element =>
      path(P.smooth(pts, true), {
        key,
        fill: FAT,
        stroke: toned(FAT, -0.16),
        width: 0.004 * L,
        opacity: 0.92,
      });
    out.push(fat(melon, "melon"), fat(jaw, "jawFat"));
  }
  const D = (b.prey ?? CALL_REACH) * L;
  const fish: Vec = [from[0] + D, from[1]];
  if (b.prey !== undefined) {
    const s = 0.035 * L;
    out.push(
      group({ key: "prey", at: fish }, [
        path(
          P.polyline(
            [
              [0.8 * s, 0],
              [2 * s, 0.75 * s],
              [2 * s, -0.75 * s],
            ],
            true,
          ),
          { key: "preyTail", fill: FISH, stroke: null },
        ),
        path(P.ellipse(0, 0, 1.3 * s, 0.6 * s), {
          key: "preyBody",
          fill: FISH,
          stroke: null,
        }),
      ]),
    );
  }
  if (p === 0) {
    return out;
  }
  const gap = 0.07 * D;
  const fronts = [0, 1, 2, 3];
  const sound = (
    c: Vec,
    reach: number,
    dir: Vec,
    most: number,
    key: string,
    color: string,
  ): void => {
    const waves = fronts.flatMap((i) => {
      const r = reach - i * gap;
      return r < most ? wavefront(c, r, dir, -2) : [];
    });
    if (waves.length > 0) {
      out.push(
        path(waves, {
          key,
          fill: null,
          stroke: color,
          width: 0.009 * L,
          cap: "round",
          opacity: 0.9,
        }),
      );
    }
  };
  const whole = D + fronts.length * gap;
  sound(from, Math.min(1, p / 0.5) * whole, [1, 0], D, "call", CALL_COLOR);
  if (b.prey !== undefined && p > 0.5) {
    const way: Vec = [to[0] - fish[0], to[1] - fish[1]];
    const d = Math.hypot(way[0], way[1]);
    sound(
      fish,
      ((p - 0.5) / 0.5) * (d + fronts.length * gap),
      way,
      d,
      "echo",
      ECHO_COLOR,
    );
  }
  return out;
}

const FAT = "#e9c46a";
const FISH = "#8fa3ad";

function solve(b: CetaceanBuild) {
  const cam = cameraOf(b.view);
  const mo = motionOf(b);
  const body = bodyOf(b, mo);
  const fins = finsOf(b, body);
  return { cam, mo, body, fins };
}

export function drawCetacean(
  b: CetaceanBuild,
  rootKey = "cetacean",
): Element[] {
  return placedBody(
    b,
    rootKey,
    b.bones === undefined ? drawOutside(b) : drawSkeleton(b, b.bones),
  );
}

function drawOutside(b: CetaceanBuild): Element[] {
  const { cam, mo, body, fins } = solve(b);
  const { st, pl } = body;
  const tone = tonerOf();
  const n = st.length;
  const order: number[] = [];
  for (let j = n - 2; j >= pl.HEAD; j--) {
    order.push(j);
  }
  // One tone for the body: a whale's long flank, stepped by depth along
  // it, would band.
  const kBody = toneAt(cam, body, st[indexAt(pl, 0.4)]!.p);
  const styles: SegmentStyle[] = [];
  for (let j = 0; j < n - 1; j++) {
    const s = (pl.s[j]! + pl.s[j + 1]!) / 2;
    styles.push({
      part: s >= 0.78 ? "tail" : "body",
      skin: b.colors.back,
      pieces: [],
      tone: kBody,
    });
  }
  const segs = drawSegments(
    cam,
    st,
    styles,
    order,
    new Map(),
    tone,
    b.outline,
    {
      tol: TOL,
    },
  );
  const behind: Element[] = [];
  const over: Element[] = [];
  // A fin behind the body is drawn only where some of it shows past the
  // body's outline: a part that draws, wholly hidden, would be named and
  // never seen.
  const shape = runOutline(cam, st, -180, 180);
  for (const fin of fins) {
    const mid = bladePoint(fin.blade, 0.5, 0.3);
    const root = st[fin.on]!.p;
    const front = depthOf(cam, mid) > depthOf(cam, root) + 1e-9;
    if (
      !front &&
      bladeOutline(cam, fin.blade).every((q) => insidePolygon(shape, q))
    ) {
      continue;
    }
    const k =
      toneAt(cam, body, mid) + (fin.side === 1 && cam.sin < 0.9 ? -0.45 : 0);
    const el = drawFin(b, cam, fin, tone, k);
    (front ? over : behind).push(el);
  }
  const k = kBody;
  const jaw = jawStations(b, body, 0);
  // The body's whole outline under its segments, so no hairline of the
  // background shows where two short segments meet.
  const under = polygon(runOutline(cam, st.slice(pl.HEAD), -180, 180), {
    key: "under",
    fill: tone(b.colors.back, kBody),
    stroke: null,
  });
  // The body's strips, its belly, flanks and cape, each one patch along
  // the whole body: a whale never passes over itself, and a strip cut
  // per segment shows its seams.
  const bands = bandsOn(b, cam, pl, st, pl.HEAD, 360, tone, kBody);
  const out: Element[] = [
    ...behind,
    under,
    ...order.map((j) => segs.get(j)!),
    group({ key: "bands" }, [
      ...bands.filter((e) => e.key === "belly"),
      ...(bands.some((e) => e.key !== "belly")
        ? [
            group(
              { key: "pattern" },
              bands.filter((e) => e.key !== "belly"),
            ),
          ]
        : []),
    ]),
    ...drawHead(b, cam, body, tone, k),
  ];
  const marks = drawMarkings(b, cam, body, tone, k);
  if (marks.length > 0) {
    out.push(group({ key: "pattern" }, marks));
  }
  for (const e of [
    b.wrinkles ? drawWrinkles(b, cam, body, tone, k) : null,
    b.knobs ? drawKnobs(b, cam, body, tone, k) : null,
    b.grooves && b.feeling.gape < 0.02
      ? drawGrooves(b, cam, body, jaw, tone, k)
      : null,
    b.grooves && b.feeling.gape >= 0.02
      ? drawGrooves(
          b,
          cam,
          body,
          jawStations(
            b,
            body,
            (b.mouth === "baleen" ? 30 : 24) * b.feeling.gape,
          ),
          tone,
          k,
        )
      : null,
    drawBlowhole(b, cam, body, tone, k),
  ]) {
    if (e !== null) {
      out.push(e);
    }
  }
  out.push(...drawEye(b, cam, body, tone, k));
  out.push(...over);
  const sp = spoutOf(b, body, mo.breath);
  if (sp !== null && sp.h > 1e-6) {
    const spray = sprayOf(cam, sp);
    out.push(
      polygon(spray?.jet ?? spoutOutline(cam, sp), {
        key: "spout",
        fill: MIST,
        stroke: null,
        opacity: 0.9 * sp.fade,
      }),
    );
    if (spray !== null) {
      out.push(
        group(
          { key: "spray", opacity: 0.9 * sp.fade },
          spray.spray.map((d, i) =>
            polygon(d, { key: `spray${i}`, fill: MIST, stroke: null }),
          ),
        ),
      );
    }
  }
  if (b.call !== 0 || b.prey !== undefined || b.melon === true) {
    out.push(...drawSonar(b, cam, body));
  }
  return out;
}

/** The drawing faced, and turned as it goes about. */
function placedBody(
  b: CetaceanBuild,
  rootKey: string,
  out: Element[],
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

/** The flesh round the bones, dim, in either theme. */
const FLESH = "#33414b";

/** The whale's outline, dim, with its skeleton in it. */
function drawSkeleton(b: CetaceanBuild, bones: WhaleSkeleton): Element[] {
  const { cam, body, fins } = solve(b);
  const { st, pl } = body;
  const flesh = mix(FLESH, b.colors.back, 0.25);
  const fin = (f: Fin, fill: string): Element =>
    polygon(bladeOutline(cam, f.blade), { key: f.key, fill, stroke: null });
  const near = fins.find((f) => f.key === "flipper")!;
  const jaw = jawStations(b, body, 0);
  const dim = mix(flesh, "#000000", 0.22);
  const inJaw = jaw.map((x) => project(cam, x.p));
  const row = Array.from({ length: 22 }, (_, i) => {
    const x = lerp(0.05, 0.72, i / 21) * (jaw.length - 1);
    const j = Math.floor(x);
    const [p, q] = [inJaw[j]!, inJaw[Math.min(j + 1, inJaw.length - 1)]!];
    const c: Vec = [lerp(p[0], q[0], x - j), lerp(p[1], q[1], x - j)];
    const r = 0.025 * pl.R;
    return polygon(
      [
        [c[0] - r, c[1]],
        [c[0], c[1] + 0.13 * pl.R],
        [c[0] + r, c[1]],
      ],
      { key: `tooth${i}`, fill: TOOTH, stroke: null },
    );
  });
  const onto = (s: number, h: number): Vec => {
    const k = kAt(pl, s);
    const j = Math.min(st.length - 2, Math.floor(k));
    const [a, z] = [st[j]!, st[j + 1]!];
    const t = k - j;
    const p = add3(scale3(a.p, 1 - t), scale3(z.p, t));
    const u = norm3(add3(scale3(a.u, 1 - t), scale3(z.u, t)));
    return project(cam, add3(p, scale3(u, h * pl.R)));
  };
  return [
    ...fins.filter((f) => f.key === "dorsalFin").map((f) => fin(f, flesh)),
    ...fins.filter((f) => f.key === "flukeFar").map((f) => fin(f, dim)),
    polygon(
      [
        ...st.map((x) => project(cam, add3(x.p, scale3(x.u, x.ry)))),
        ...st
          .toReversed()
          .map((x) => project(cam, add3(x.p, scale3(x.u, -x.ry)))),
      ],
      { key: "body", fill: flesh, stroke: null },
    ),
    ...fins.filter((f) => f.key === "fluke").map((f) => fin(f, flesh)),
    fin(near, mix(flesh, "#ffffff", 0.12)),
    group({ key: "teeth" }, row),
    path(
      P.smooth(
        [
          ...jaw
            .slice(0, -2)
            .map((x) => project(cam, add3(x.p, scale3(x.u, 0.45 * x.ry)))),
          // Up to its joint with the skull, under the eye's socket.
          onto(0.262, -0.56),
          onto(0.272, -0.3),
          onto(0.29, -0.28),
          onto(0.292, -0.55),
          ...jaw
            .toReversed()
            .map((x) => project(cam, add3(x.p, scale3(x.u, -0.75 * x.ry)))),
        ],
        true,
      ),
      { key: "jaw", fill: "#d5cab2", stroke: null },
    ),
    drawBones(bones, {
      at: onto,
      flipper: (along, across) =>
        project(cam, bladePoint(near.blade, along, across)),
      R: pl.R,
    }),
  ];
}

function turnedX(turn: NonNullable<CetaceanBuild["turn"]>, x: number): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

export function cetaceanAnchors(b: CetaceanBuild): Record<string, Vec> {
  const { cam, body, fins } = solve(b);
  const { st, pl } = body;
  const h = pl.h;
  const head = st.slice(0, pl.HEAD + 2);
  const side = nearSide(cam, st[pl.CORNER]!);
  const corner = pl.CORNER;
  const jaw = jawStations(
    b,
    body,
    (h.rod ? 40 : b.mouth === "baleen" ? 30 : 24) * b.feeling.gape,
  );
  // The eye and the mouth on the side the camera sees, as drawn.
  const [es, et] = h.eye;
  const finTip = (key: string): Vec | undefined => {
    const f = fins.find((x) => x.key === key);
    if (f === undefined) {
      return undefined;
    }
    let tip = f.blade.shape[0]!;
    for (const p of f.blade.shape) {
      if (p[0] > tip[0]) {
        tip = p;
      }
    }
    return project(cam, bladePoint(f.blade, tip[0], tip[1]));
  };
  const mid = st[indexAt(pl, 0.4)]!;
  const out: Record<string, Vec> = {
    nose: project(cam, st[0]!.p),
    mouth: h.rod
      ? project(cam, onRun(jaw, 0.4, side * 60))
      : project(cam, onRun(st.slice(0, corner + 1), 0.6, side * h.lips)),
    eye: project(cam, onRun(head, kAt(pl, es) / (head.length - 1), side * et)),
    head: project(
      cam,
      onRun(
        head,
        kAt(pl, Math.min(h.hl * 0.7, h.blowhole[0] * 0.9 + h.hl * 0.1)) /
          (head.length - 1),
        0,
      ),
    ),
    blowhole: project(cam, blowholeAt(body).p),
    dorsal:
      finTip("dorsalFin") ?? project(cam, surface(st[indexAt(pl, 0.55)]!, 0)),
    flipper: finTip("flipper")!,
    fluke: finTip("fluke")!,
    belly: project(cam, surface(mid, 180)),
  };
  // A part the view hides has no anchor (absentOf says where it shows).
  const drawn = drawnIn(b);
  for (const away of VIEWED.filter(
    (p) => !drawn.has(p) || b.bones !== undefined,
  )) {
    delete out[away];
  }
  if (b.bones === undefined && b.mouth === "teeth" && b.view === "side") {
    const { melon, out: from } = sonarOf(b, cam, body);
    out["melon"] = [
      (melon[1]![0] + melon[4]![0]) / 2,
      (melon[1]![1] + melon[4]![1]) / 2,
    ];
    if (b.prey !== undefined) {
      out["prey"] = [from[0] + b.prey * pl.L, from[1]];
    }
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

/** Every point a drawing of the build reaches. */
function reach(b: CetaceanBuild): Vec[] {
  const { cam, mo, body, fins } = solve(b);
  const pts: Vec[] = [];
  for (const x of body.st) {
    const c = project(cam, x.p);
    const R = Math.max(x.rx, x.ry);
    pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
  }
  for (const f of fins) {
    pts.push(...bladeOutline(cam, f.blade));
  }
  const jaw = jawStations(
    b,
    body,
    (body.pl.h.rod ? 40 : b.mouth === "baleen" ? 30 : 24) * b.feeling.gape,
  );
  for (const x of jaw) {
    const c = project(cam, x.p);
    const R = Math.max(x.rx, x.ry);
    pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
  }
  const sp = spoutOf(b, body, mo.breath);
  if (sp !== null) {
    const spray = sprayOf(cam, sp);
    pts.push(
      ...(spray === null
        ? spoutOutline(cam, sp)
        : [...spray.jet, ...spray.spray.flat()]),
    );
  }
  return pts;
}

/**
 * The layout box: every mood, mid-stroke both ways, and the spout at
 * its height, so it holds the animal whatever it does and never moves.
 */
export function cetaceanBounds(
  b: CetaceanBuild,
): readonly [number, number, number, number] {
  const pts: Vec[] = [];
  for (const feeling of Object.values(CETACEAN_MOOD_TABLE)) {
    for (const [swim, blow] of [
      [0, 0.45],
      [0.25, 0],
      [0.75, 0],
    ] as const) {
      pts.push(...reach({ ...b, feeling, swim, blow }));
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
    beak: z.number().positive().max(3).default(1),
    flippers: z.number().positive().max(3).default(1),
    dorsal: z.number().positive().max(3).default(1),
    flukes: z.number().positive().max(3).default(1),
    eye: z.number().positive().max(3).default(1),
    marks: z.number().positive().max(3).default(1),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  head: z.enum(CETACEAN_HEADS).default("beak"),
  mouth: z.enum(CETACEAN_MOUTHS).default("teeth"),
  teeth: z.enum(TEETH).optional(),
  dorsal: z.enum(CETACEAN_DORSALS).default("falcate"),
  flippers: z.enum(CETACEAN_FLIPPERS).default("pointed"),
  flukes: z.enum(CETACEAN_FLUKES).default("swept"),
  spout: z.enum(CETACEAN_SPOUTS).optional(),
  grooves: z.boolean().default(false),
  knobs: z.boolean().default(false),
  wrinkles: z.boolean().default(false),
  eyePatch: z.boolean().default(false),
  saddle: z.boolean().default(false),
  flank: z.boolean().default(false),
  markings: z.enum(MARKINGS).default("none"),
  marks: z.number().int().min(1).max(80).optional(),
  proportions,
  color: z.string().default("#5f6b75"),
  belly: z.string().optional(),
  flanks: z.string().optional(),
  cape: z.string().optional(),
  chin: z.string().optional(),
  accent: z.string().optional(),
  saddleColor: z.string().optional(),
  flipper: z.string().optional(),
  iris: z.string().optional(),
  baleen: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  pitch: z.number().optional(),
  arch: z.number().optional(),
  gape: z.number().optional(),
  throat: z.number().optional(),
  droop: z.number().optional(),
  swim: z.number().default(0),
  blow: z.number().default(0),
  /** Trains of clicks sent ahead, and how many body lengths off a fish is. */
  call: z.number().default(0),
  prey: z.number().min(0.2).max(2).optional(),
  /** The melon and the lower jaw's fat, drawn through the skin. */
  melon: z.boolean().default(false),
  /** The skeleton, drawn inside the outline, and its count (a species' build gives it). */
  bones: z.boolean().default(false),
  skeleton: z
    .object({
      thoracic: z.number().int().min(9).max(18),
      lumbar: z.number().int().min(2).max(29),
      caudal: z.number().int().min(13).max(49),
      ribs: z.number().int().min(8).max(18),
      chevrons: z.number().int().min(4).max(30),
    })
    .optional(),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

function cetaceanFeeling(p: Props): CetaceanFeeling {
  const m = CETACEAN_MOOD_TABLE[p.mood];
  if (m === undefined || !CETACEAN_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, CETACEAN_MOODS)}; a Cetacean's moods are ${CETACEAN_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    pitch: clamp(p.pitch ?? m.pitch, -1, 1),
    arch: clamp(p.arch ?? m.arch),
    gape: clamp(p.gape ?? m.gape),
    throat: clamp(p.throat ?? m.throat),
    droop: clamp(p.droop ?? m.droop),
  };
}

/** What the skeleton needs, and what is drawn on the skin and not with it. */
function refuseBones(p: Props): void {
  if (p.skeleton === undefined || p.head !== "block") {
    throw new RenderError(
      `"bones" draws a sperm whale's skeleton, the one whose bones are counted here, and this whale's are not: give "asset": "sperm_whale", or leave "bones" out`,
      "bones",
    );
  }
  const s = p.skeleton;
  if (s.ribs > s.thoracic || s.chevrons > s.caudal - 3) {
    throw new RenderError(
      `"skeleton" gives ${s.ribs} pairs of ribs to ${s.thoracic} chest vertebrae and ${s.chevrons} chevrons to ${s.caudal} of the tail: a rib stands on a vertebra, and a chevron between two past the third`,
      "skeleton",
    );
  }
  const other =
    p.view !== "side"
      ? "view"
      : p.blow !== 0
        ? "blow"
        : p.mood === "feeding"
          ? "mood"
          : (p.gape ?? 0) !== 0
            ? "gape"
            : (["call", "prey", "melon"] as const).find(
                (k) => p[k] !== undefined && p[k] !== 0 && p[k] !== false,
              );
  if (other !== undefined) {
    throw new RenderError(
      `"bones" draws the skeleton from the side, its mouth shut and nothing of the living head: leave "${other}" out, or "bones"`,
      other,
    );
  }
}

function buildOf(p: Props): CetaceanBuild {
  if (p.teeth !== undefined && p.mouth === "baleen") {
    throw new RenderError(
      `"teeth" says which jaws hold teeth, and this whale has baleen: give "mouth": "teeth", or leave "teeth" out`,
      "teeth",
    );
  }
  if (p.throat !== undefined && !p.grooves) {
    throw new RenderError(
      `"throat" fills a pleated throat, and this whale has no throat grooves: give "grooves": true, or leave "throat" out`,
      "throat",
    );
  }
  if (p.marks !== undefined && p.markings === "none") {
    throw new RenderError(
      `"marks" counts a mottled whale's pale spots, and this one has no markings: give "markings": "mottled" too, such as {"markings": "mottled", "marks": ${p.marks}}`,
      "marks",
    );
  }
  for (const k of ["call", "prey", "melon"] as const) {
    if (p[k] === undefined || p[k] === 0 || p[k] === false) {
      continue;
    }
    if (p.mouth === "baleen") {
      throw new RenderError(
        `"${k}" is of a toothed whale's echolocation, its clicks sent out through its melon, and a baleen whale has neither: name a toothed whale, or leave "${k}" out`,
        k,
      );
    }
    if (p.view !== "side") {
      throw new RenderError(
        `"${k}" is drawn from the side: leave "view" out, or "${k}"`,
        k,
      );
    }
  }
  if (p.bones) {
    refuseBones(p);
  }
  const back = named(p.color, {});
  const belly =
    p.belly === undefined ? mix(back, "#eef0ee", 0.75) : named(p.belly, {});
  return {
    head: p.head,
    mouth: p.mouth,
    teeth: p.teeth ?? "both",
    dorsal: p.dorsal,
    flippers: p.flippers,
    flukes: p.flukes,
    spout: p.spout ?? (p.mouth === "baleen" ? "bushy" : "puff"),
    grooves: p.grooves,
    knobs: p.knobs,
    wrinkles: p.wrinkles,
    eyePatch: p.eyePatch,
    saddle: p.saddle,
    flank: p.flank,
    markings: p.markings,
    marks: p.marks ?? (p.markings === "none" ? 0 : 36),
    q: p.proportions,
    colors: {
      back,
      belly,
      ...(p.flanks === undefined ? {} : { flanks: named(p.flanks, {}) }),
      ...(p.cape === undefined ? {} : { cape: named(p.cape, {}) }),
      chin: p.chin === undefined ? belly : named(p.chin, {}),
      accent: p.accent === undefined ? belly : named(p.accent, {}),
      saddle:
        p.saddleColor === undefined
          ? mix(back, belly, 0.45)
          : named(p.saddleColor, {}),
      flipper: p.flipper === undefined ? back : named(p.flipper, {}),
      iris: p.iris === undefined ? "#2b2420" : named(p.iris, {}),
      baleen: p.baleen === undefined ? "#2a2724" : named(p.baleen, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling: cetaceanFeeling(p),
    swim: p.swim,
    blow: p.blow,
    call: p.call,
    ...(p.prey === undefined ? {} : { prey: p.prey }),
    ...(p.melon ? { melon: true } : {}),
    ...(p.bones && p.skeleton !== undefined ? { bones: p.skeleton } : {}),
    view: p.view,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): CetaceanBuild {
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
  const about = middle(cetaceanBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(cetaceanBounds(b)) },
  };
}

const BONES = [
  "bones",
  "skull",
  "vertebrae",
  "ribs",
  "pelvis",
  "chevrons",
  "scapula",
  "humerus",
  "radius",
  "ulna",
  "fingers",
];

/** The parts the view hides now, each with the views that draw it. */
function absentOf(b: CetaceanBuild): Record<string, string> {
  if (b.bones !== undefined) {
    return Object.fromEntries(
      [...VIEWED, "wrinkles", "pattern", "melon", "jawFat", "spout"].map(
        (k) => [
          k,
          `it is of the living animal, not its bones: leave "bones" out to draw it`,
        ],
      ),
    );
  }
  return {
    ...(b.head === "block"
      ? Object.fromEntries(
          BONES.map((k) => [
            k,
            `the skeleton is inside: "bones": true shows it`,
          ]),
        )
      : {}),
    ...unseenIn(VIEWED, b.view, VIEWS, (view) => drawnIn({ ...b, view })),
    ...(b.mouth === "baleen"
      ? { melon: "a baleen whale has no melon: it does not echolocate" }
      : b.view === "side"
        ? {}
        : { melon: `the melon is named from the side: leave "view" out` }),
    ...(b.prey === undefined
      ? {
          prey: `there is no fish ahead: give "prey", how many body lengths off, and count clicks with "call"`,
        }
      : {}),
  };
}

export const Cetacean = component({
  describe:
    "A whale or dolphin. Built from its parts, a streamlined body whose horizontal flukes beat up and down, never side to side as a fish's tail does: asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. head: beak (a dolphin's, under its melon), blunt, broad (a rorqual's, flat and U-shaped) or block (a sperm whale's, a third of its length over a narrow jaw); mouth: teeth (one blowhole) or baleen (two). dorsal hump: a low hump and ridges. spout: puff, bushy (a spray in arcs), column or forward (angled forward and left), by mouth if left out. grooves (throat pleats), knobs (tubercles on the head and a long flipper's edge), wrinkles, eyePatch, saddle (a pale patch behind the dorsal fin), flank (a pale lobe up the flank): true. marks counts a mottled whale's pale spots. proportions scales length, girth, head, beak, flippers, dorsal, flukes, eye and marks from 1. color (the back), belly, flanks, cape (a dark band down the back), chin (the lower jaw), accent (the eye patch), saddleColor, flipper, iris, baleen. mood: calm, diving (head down, back arched), feeding (mouth open, a pleated throat filled) or resting (still, the tail hanging); or drive pitch (-1 to 1), arch, gape, throat and droop (0 to 1), each winning over the mood. swim counts fluke beats: animate a param from 0 to 3 for three; blow counts breaths, each a spout that rises and fades. A toothed whale's sonar, from the side: call counts trains of clicks sent ahead out of its melon, and with prey (a fish that many body lengths ahead) their echo comes back to its lower jaw; melon: true draws the melon and the jaw's fat through the skin. bones: true draws a sperm whale's skeleton inside its outline, from the side. Anchors: nose, mouth, eye, head, blowhole, dorsal, flipper, fluke, belly, melon, prey. Keyed parts: head, eye, mouth, jaw, teeth, baleen, blowhole, spout, spray, grooves, knobs, wrinkles, body, belly, pattern, eyePatch, saddle, flank, dorsalFin, flipper, flipperFar, tail, fluke, flukeFar, melon, jawFat, call, echo, prey; with bones, skull, vertebrae, cervical, thoracic, lumbar, caudal, ribs, chevrons, pelvis, scapula, humerus, radius, ulna, fingers.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawCetacean(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => cetaceanAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => cetaceanBounds(buildOf(p)),
});
