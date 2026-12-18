/**
 * Pinniped: a seal, a sea lion or a walrus, built from its parts, from
 * the side, or in the water from above (notebooks/assets.md,
 * "Pinniped").
 *
 * A plan of its own, and not a growth of another: its body is a spindle
 * whose limbs are flippers, so it stands on no leg with a foot, as a
 * Quadruped does, and it keeps its hind limbs and beats them side to
 * side, where a Cetacean has none and beats its flukes up and down. Two
 * choices tell its kinds apart, and any species takes either:
 *
 * - hind: "trailing", a true seal's, which never turn under the body, so
 *   on land it lies on its belly and hitches along, its back arching in a
 *   wave from its hips to its chest; or "turned", a sea lion's and a
 *   walrus's, which turn forward, so it walks on all four;
 * - stroke: "hind", the flippers and the hips sweeping side to side,
 *   or "fore", the foreflippers beating as wings do, then held to the
 *   sides through the glide.
 *
 * The body is a line of stations from the tail to the skull, each a
 * half-thickness and how far its belly is off the ground; a pose is
 * those heights and where each flipper lies, so every pose and the way
 * between two is one reading. Feeling, mouth and eyes ride on it.
 */

import type { Tones } from "./anatomy.ts";
import {
  add,
  inkOn,
  isDark,
  litBand,
  mirrored,
  painted,
  scaled,
  silhouette,
  tonesOf,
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
  turn,
} from "./draw.ts";
import type { Extent } from "./extent.ts";
import { drawnExtent } from "./extent.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import { capsule } from "./limb.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

const DARK = "#1c1715";
const SCLERA = "#fbfaf7";
const MOUTH = "#8e4348";
const IVORY = "#efe6cf";

/** Where it lies: the bottom of the layout box on land. */
const GROUND = -0.9;

export const PINNIPED_HINDS = ["trailing", "turned"] as const;
export const PINNIPED_STROKES = ["hind", "fore"] as const;
export const PINNIPED_WHISKERS = ["few", "mat"] as const;
export const PINNIPED_MARKINGS = ["none", "spots"] as const;
export const PINNIPED_VIEWS = ["side", "above"] as const;
export const PINNIPED_POSES = ["haul", "lie", "swim"] as const;
type PoseName = (typeof PINNIPED_POSES)[number];

interface Feeling {
  /** Degrees the head tips up, the jaw's opening, the eyes', the neck's lift. */
  readonly head: number;
  readonly mouth: number;
  readonly eyes: number;
  readonly lift: number;
}

const MOODS: Readonly<Record<string, Feeling>> = {
  calm: { head: 0, mouth: 0, eyes: 1, lift: 0 },
  alert: { head: 8, mouth: 0, eyes: 1, lift: 1 },
  // A bark or a bellow, the head thrown up.
  calling: { head: 30, mouth: 1, eyes: 0.8, lift: 0.7 },
  resting: { head: -4, mouth: 0, eyes: 0, lift: -0.6 },
};
export const PINNIPED_MOODS = Object.keys(MOODS);

interface Proportions {
  readonly length: number;
  readonly girth: number;
  readonly chest: number;
  readonly neck: number;
  readonly head: number;
  readonly muzzle: number;
  readonly depth: number;
  readonly foreflipper: number;
  readonly hindflipper: number;
  readonly eye: number;
  readonly tusks: number;
  readonly rear: number;
}

interface Colors {
  readonly back: string;
  readonly belly: string;
  readonly flippers: string;
  readonly muzzle: string;
  readonly spots: string;
  readonly crest: string;
}

/** Everything the drawing needs, resolved. */
export interface PinnipedBuild {
  readonly hind: (typeof PINNIPED_HINDS)[number];
  readonly stroke: (typeof PINNIPED_STROKES)[number];
  readonly ears: boolean;
  readonly tusks: boolean;
  readonly whiskers: (typeof PINNIPED_WHISKERS)[number];
  readonly crest: boolean;
  readonly claws: boolean;
  readonly folds: boolean;
  readonly markings: (typeof PINNIPED_MARKINGS)[number];
  readonly q: Proportions;
  readonly colors: Colors;
  readonly outline?: string;
  readonly view: (typeof PINNIPED_VIEWS)[number];
  readonly pose: PoseName;
  readonly amount: number;
  readonly from: { pose: PoseName; amount: number; t: number } | null;
  readonly feeling: Feeling;
  readonly stride: number;
  readonly swim: number;
  readonly facing: "right" | "left";
}

// ----- The body's line ------------------------------------------------------

/** How many stations the body has, the tail's first and the skull's last. */
const N = 29;
const LENGTH = 3.3;

/** A table of [where along, how much], read smoothly between its rows. */
function read(
  table: readonly (readonly [number, number])[],
  s: number,
): number {
  let i = 0;
  while (i < table.length - 2 && s > table[i + 1]![0]) {
    i++;
  }
  const at = (j: number): readonly [number, number] =>
    table[Math.max(0, Math.min(table.length - 1, j))]!;
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const w = c[0] - b[0] || 1;
  const t = clamp((s - b[0]) / w);
  const m0 = i === 0 ? (c[1] - b[1]) / w : (c[1] - a[1]) / (c[0] - a[0] || 1);
  const m1 = c === d ? (c[1] - b[1]) / w : (d[1] - b[1]) / (d[0] - b[0] || 1);
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * b[1] +
    (t3 - 2 * t2 + t) * w * m0 +
    (3 * t2 - 2 * t3) * c[1] +
    (t3 - t2) * w * m1
  );
}

/** A spindle's half-thickness from the tail to the skull. */
function girthAt(b: PinnipedBuild, s: number): number {
  const { q } = b;
  // A sea lion's or a walrus's hips are full, the legs in them.
  const hips = b.hind === "turned" ? 1.2 : 1;
  const g = (r: number): number => r * q.girth;
  return read(
    [
      [0, g(0.08 * hips)],
      [0.06, g(0.155 * hips)],
      [0.18, g(0.255 * hips)],
      [0.38, g(0.37 * lerp(1, q.chest, 0.4))],
      [0.56, g(0.4 * q.chest)],
      [0.7, g(0.365 * lerp(q.chest, q.neck, 0.5))],
      [0.84, g(0.285 * q.neck)],
      [1, 0.185 * q.head],
    ],
    s,
  );
}

/** Where the belly is off the ground on land, as a share of the body. */
const HEIGHTS = {
  // Flat along the ground, the neck and head held up.
  haulTrailing: [
    [0, 0.03],
    [0.1, 0],
    [0.62, 0],
    [0.76, 0.025],
    [0.9, 0.12],
    [1, 0.2],
  ],
  // Up on the foreflippers, the hips down, the neck rising.
  haulTurned: [
    [0, 0.02],
    [0.12, 0],
    [0.3, 0.025],
    [0.5, 0.1],
    [0.66, 0.19],
    [0.8, 0.3],
    [0.92, 0.41],
    [1, 0.48],
  ],
  lie: [
    [0, 0.02],
    [0.1, 0],
    [0.8, 0],
    [1, 0.006],
  ],
} as const;

/** Where a pose lays the flippers: each wrist and tip, from its root. */
interface Limb {
  readonly wrist: Vec;
  readonly tip: Vec;
  /** The blade's breadth, 1 seen flat, less turned edge on. */
  readonly broad: number;
}

interface Held {
  /** The belly's height off the ground at each station. */
  readonly rise: readonly number[];
  readonly look: number;
  readonly fore: Limb;
  readonly foreFar: Limb;
  readonly hind: Limb;
  readonly hindFar: Limb;
  /** 1 afloat, its middle held at the middle of the box. */
  readonly afloat: number;
}

const mixVec = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
const mixLimb = (a: Limb, b: Limb, t: number): Limb => ({
  wrist: mixVec(a.wrist, b.wrist, t),
  tip: mixVec(a.tip, b.tip, t),
  broad: lerp(a.broad, b.broad, t),
});
const mixHeld = (a: Held, b: Held, t: number): Held => ({
  rise: a.rise.map((y, i) => lerp(y, b.rise[i]!, t)),
  look: lerp(a.look, b.look, t),
  fore: mixLimb(a.fore, b.fore, t),
  foreFar: mixLimb(a.foreFar, b.foreFar, t),
  hind: mixLimb(a.hind, b.hind, t),
  hindFar: mixLimb(a.hindFar, b.hindFar, t),
  afloat: lerp(a.afloat, b.afloat, t),
});

const along = (s: number): number[] =>
  Array.from({ length: N }, (_, i) => (i / (N - 1)) * s);

/** A flipper straight out from its root at an angle, its wrist part way. */
function blade(length: number, angle: number, broad = 1, bend = 0): Limb {
  const wrist = turn([0.42 * length, 0], angle);
  return {
    wrist,
    tip: add(wrist, turn([0.58 * length, 0], angle + bend)),
    broad,
  };
}

/** Where the fore and the hind flippers leave the body. */
const ROOT = { fore: 0.69, hind: 0.05, hip: 0.14 } as const;

/** A limb's swing through a walk's stride: how far forward, how high. */
function stepOf(stride: number, lead: number): Vec {
  if (stride === 0) {
    return [0, 0];
  }
  const ease = clamp(Math.abs(stride) * 4);
  const x = stride + lead;
  const p = x - Math.floor(x);
  const swing = 0.36;
  if (p < swing) {
    const t = p / swing;
    return [ease * (2 * t - 1), ease * libm.sin(Math.PI * t)];
  }
  return [ease * (1 - (2 * (p - swing)) / (1 - swing)), 0];
}

/** Each pose, for a build, with what its strides and strokes add. */
function heldIn(b: PinnipedBuild, pose: PoseName): Held {
  const { q } = b;
  const L = LENGTH * q.length;
  const fl = 0.95 * q.foreflipper;
  const hl = 0.72 * q.hindflipper;
  const s = along(1);
  const lift = b.feeling.lift;
  if (pose === "swim") {
    return swimming(b, L, fl, hl);
  }
  const turned = b.hind === "turned";
  if (pose === "lie") {
    const fore = blade(fl, -168, 0.8);
    // Tusks keep the chin off the ground, the muzzle tipped up.
    const held = b.tusks ? q.tusks * q.head : 0;
    return {
      rise: s.map(
        (x) =>
          read(HEIGHTS.lie, x) * L +
          (0.07 * q.head + 0.3 * held) * smoothstep((x - 0.3) / 0.7),
      ),
      look: -2 + (b.tusks ? 14 : 0),
      fore: turned ? { ...fore, tip: [-0.72 * fl, -0.1] } : fore,
      foreFar: blade(fl, -152, 0.5),
      hind: blade(hl, 176),
      hindFar: blade(hl, 186),
      afloat: 0,
    };
  }
  if (!turned) {
    const rise = s.map((x) => {
      const up = read(HEIGHTS.haulTrailing, x);
      const neck = smoothstep((x - 0.66) / 0.34);
      return Math.max(0, up * (1 + 0.5 * lift * neck)) * L;
    });
    return hitched(b, rise, fl, hl);
  }
  // Up on all four: the foreflippers straight under the chest, their
  // blades turned back along the ground, the hind ones turned forward.
  const { phase } = cycle(b.stride);
  const bob = b.stride === 0 ? 0 : 0.012 * libm.sin(4 * Math.PI * phase);
  const rise = s.map((x) => {
    const neck = smoothstep((x - 0.66) / 0.34);
    return (
      Math.max(
        0,
        read(HEIGHTS.haulTurned, x) * q.rear +
          0.05 * lift * neck +
          bob * smoothstep((x - 0.2) / 0.4),
      ) * L
    );
  });
  const i = Math.round(ROOT.fore * (N - 1));
  const drop = rise[i]! + 0.62 * girthAt(b, ROOT.fore);
  const arm = (lead: number): Limb => {
    const [dx, dy] = stepOf(b.stride, lead);
    const wrist: Vec = [0.04 + 0.26 * dx, -drop + 0.09 + 0.2 * dy];
    const toe = turn([-0.58 * fl, 0], 50 * dy);
    return {
      wrist,
      tip: [wrist[0] + toe[0], wrist[1] + toe[1] - 0.02],
      broad: 0.5 + 0.3 * dy,
    };
  };
  const h = Math.round(ROOT.hip * (N - 1));
  const hips = 0.75 * girthAt(b, ROOT.hip) + rise[h]!;
  const foot = (lead: number): Limb => {
    const [dx, dy] = stepOf(b.stride, lead);
    const wrist: Vec = [0.1 + 0.14 * dx, -hips + 0.1 + 0.1 * dy];
    return {
      wrist,
      tip: [wrist[0] + 0.74 * hl, wrist[1] - 0.045 + 0.06 * dy],
      broad: 0.42,
    };
  };
  return {
    rise,
    look: 2,
    fore: arm(0.25),
    foreFar: arm(0.75),
    hind: foot(0),
    hindFar: foot(0.5),
    afloat: 0,
  };
}

/**
 * A true seal hitching along on its belly (Garrett & Fish 2015): the
 * back arches from the hips forward, drawing them up under it, and the
 * wave runs on to the chest, which lifts over the foreflippers and
 * lands ahead; the hips never leave the ground, and the hind flippers
 * trail, held up, and do nothing.
 */
function hitched(
  b: PinnipedBuild,
  rise: readonly number[],
  fl: number,
  hl: number,
): Held {
  const L = LENGTH * b.q.length;
  const { phase: p } = cycle(b.stride);
  const going = b.stride !== 0 && p > 0;
  const crest = lerp(0.12, 0.86, clamp(p / 0.75));
  const high = going ? 0.075 * L * libm.sin(Math.PI * clamp(p / 0.8)) : 0;
  const chest = going
    ? 0.05 * L * libm.sin(Math.PI * clamp((p - 0.4) / 0.5))
    : 0;
  const waved = rise.map((y, i) => {
    const s = i / (N - 1);
    const d = (s - crest) / 0.17;
    return y + high * libm.exp(-d * d) + chest * smoothstep((s - 0.55) / 0.3);
  });
  // Reaching forward, planted as the chest passes over, and back.
  const swing = going ? 84 * libm.sin(Math.PI * p) : 0;
  return {
    rise: waved,
    look: 2,
    fore: blade(fl, -158 + swing, 0.9, -8),
    foreFar: blade(fl, -62 + 0.3 * swing, 0.9, 6),
    hind: blade(hl, 170 - (going ? 6 * libm.sin(Math.PI * p) : 0)),
    hindFar: blade(hl, 180),
    afloat: 0,
  };
}

/** In the water: stretched out level, the flippers back along the body. */
function swimming(b: PinnipedBuild, L: number, fl: number, hl: number): Held {
  const { phase: p } = cycle(b.swim);
  const beat = libm.sin(2 * Math.PI * p);
  const rise = along(1).map((s) => 0.012 * L * smoothstep((s - 0.6) / 0.4) * 2);
  if (b.stroke === "fore") {
    // Forward edge on, then down and back broad, and held to the sides.
    const reach =
      p < 0.4 ? smoothstep(p / 0.4) : 1 - smoothstep(clamp((p - 0.4) / 0.45));
    const broad = p < 0.4 ? 1 - 0.5 * libm.sin((Math.PI * p) / 0.4) : 1;
    return {
      rise,
      look: 0,
      fore: blade(fl, -166 + 112 * reach, broad, -10 * (1 - reach)),
      foreFar: blade(fl, -158 + 112 * reach, 0.9 * broad, -8),
      hind: blade(hl, 178),
      hindFar: blade(hl, 187),
      afloat: 1,
    };
  }
  // The hips and hind flippers swing toward the viewer and away: one
  // spreads as it pushes while the other closes.
  return {
    rise,
    look: 0,
    fore: blade(fl, -158 - 4 * beat, 0.85),
    foreFar: blade(fl, -148, 0.6),
    hind: blade(hl * (1 - 0.1 * Math.abs(beat)), 176, 1 + 0.35 * beat),
    hindFar: blade(hl * (1 - 0.1 * Math.abs(beat)), 188, 1 - 0.35 * beat),
    afloat: 1,
  };
}

function heldOf(b: PinnipedBuild): Held {
  const to = (pose: PoseName, amount: number): Held =>
    amount === 1 || pose === "haul"
      ? heldIn(b, pose)
      : mixHeld(heldIn(b, "haul"), heldIn(b, pose), amount);
  const now = to(b.pose, b.amount);
  return b.from === null
    ? now
    : mixHeld(to(b.from.pose, b.from.amount), now, b.from.t);
}

/** The body solved: its stations' middles, half-thicknesses and normals. */
interface Body {
  readonly held: Held;
  readonly mid: readonly Vec[];
  readonly r: readonly number[];
  readonly n: readonly Vec[];
  readonly head: {
    readonly at: Vec;
    readonly look: number;
    readonly k: number;
  };
}

function solve(b: PinnipedBuild): Body {
  const held = heldOf(b);
  const L = LENGTH * b.q.length;
  const step = L / (N - 1);
  const r = along(1).map((s) => girthAt(b, s));
  const base = r.reduce((m, x) => Math.max(m, x), 0);
  // Afloat the spine is level through the middles; on land the belly is
  // what lies along the ground.
  const y = r.map((x, i) =>
    lerp(
      GROUND + x * 0.94 + held.rise[i]!,
      GROUND + base + 0.1 + held.rise[i]!,
      held.afloat,
    ),
  );
  const x = [0];
  for (let i = 1; i < N; i++) {
    const dy = y[i]! - y[i - 1]!;
    x.push(
      x[i - 1]! +
        Math.sqrt(Math.max(0.08 * step * step, step * step - dy * dy)),
    );
  }
  const off = -(x[N - 1]! + 0.1) / 2;
  const mid = x.map((v, i): Vec => [v + off, y[i]!]);
  const n = mid.map((_, i): Vec => {
    const a = mid[Math.max(0, i - 1)]!;
    const c = mid[Math.min(N - 1, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    return [-(c[1] - a[1]) / d, (c[0] - a[0]) / d];
  });
  const k = b.q.head;
  const last = mid[N - 1]!;
  const t: Vec = [n[N - 1]![1], -n[N - 1]![0]];
  return {
    held,
    mid,
    r,
    n,
    head: {
      at: add(last, [0.07 * k * t[0] + 0.03 * k, 0.09 * k * t[1] + 0.02 * k]),
      look: held.look + b.feeling.head,
      k,
    },
  };
}

/** A limb kept out of the ground under it, for a root at `at`. */
function grounded(limb: Limb, at: Vec, afloat: number): Limb {
  const hold = (v: Vec, up: number): Vec => [
    v[0],
    lerp(Math.max(v[1], GROUND + up - at[1]), v[1], afloat),
  ];
  return { ...limb, wrist: hold(limb.wrist, 0.07), tip: hold(limb.tip, 0.05) };
}

/** A station's point at `v` of its half-thickness up (1 the back). */
function onBody(body: Body, s: number, v: number): Vec {
  const x = clamp(s) * (N - 1);
  const i = Math.min(N - 2, Math.floor(x));
  const t = x - i;
  const at = (j: number): Vec =>
    add(body.mid[j]!, scaled(body.n[j]!, v * body.r[j]!));
  return mixVec(at(i), at(i + 1), t);
}

// ----- Drawing, from the side -----------------------------------------------

type Filled = (fill: string) => Record<string, unknown>;

/** The tones it is drawn in. */
interface Paint {
  readonly filled: Filled;
  readonly coat: Tones;
  readonly flip: Tones;
}

/** A flipper's blade: broad past the wrist, its end scalloped by its digits. */
function flipperPath(
  limb: Limb,
  root: number,
  broad: number,
  digits: number,
  trailing: boolean,
  flip: 1 | -1,
): P.Path {
  const { wrist, tip } = limb;
  const w = broad * limb.broad;
  const line: Vec[] = [[0, 0], wrist, tip];
  const d = Math.hypot(tip[0] - wrist[0], tip[1] - wrist[1]) || 1;
  const u: Vec = [(tip[0] - wrist[0]) / d, (tip[1] - wrist[1]) / d];
  const n: Vec = [-u[1], u[0]];
  const out = (c: Vec, a: number, v: number): Vec => [
    c[0] + u[0] * a + n[0] * v,
    c[1] + u[1] * a + n[1] * v,
  ];
  const first = Math.hypot(wrist[0], wrist[1]) || 1;
  const m: Vec = [-wrist[1] / first, wrist[0] / first];
  // The digits' ends: even across a hind flipper, longest at the leading
  // edge of a fore one.
  const ends: Vec[] = [];
  for (let i = 0; i < digits; i++) {
    const t = i / (digits - 1);
    const v = lerp(0.5, -0.5, t) * w * flip;
    const back = trailing
      ? -0.16 * d * libm.sin(Math.PI * t)
      : -0.42 * d * t * t;
    ends.push(out(tip, back, v));
    if (i < digits - 1) {
      ends.push(out(tip, back - 0.05 * d, v - (0.5 * w * flip) / (digits - 1)));
    }
  }
  return P.smooth(
    [
      add(line[0]!, scaled(m, root * flip)),
      out(wrist, 0, 0.4 * w * flip),
      ...ends,
      out(wrist, 0, -0.42 * w * flip),
      add(line[0]!, scaled(m, -root * flip)),
      // Rounded into the shoulder.
      add(line[0]!, scaled([-m[1], m[0]] as Vec, 0.75 * root)),
    ],
    true,
  );
}

function drawFlipper(
  key: string,
  at: Vec,
  limb: Limb,
  root: number,
  broad: number,
  kind: "fore" | "hind",
  paint: Paint,
  fill: string,
  arm: string,
  claws: boolean,
  /** -1 on the animal's other side, seen from above. */
  flip: 1 | -1 = 1,
): Element {
  const trails = kind === "hind";
  const shape = flipperPath(limb, root, broad, trails ? 5 : 4, trails, flip);
  const { wrist, tip } = limb;
  const d = Math.hypot(tip[0] - wrist[0], tip[1] - wrist[1]) || 1;
  const u: Vec = [(tip[0] - wrist[0]) / d, (tip[1] - wrist[1]) / d];
  const n: Vec = [-u[1], u[0]];
  const w = broad * limb.broad * flip;
  const ink = isDark(fill) ? mix(fill, "#ffffff", 0.22) : mix(fill, DARK, 0.28);
  const rays = [-0.3, -0.1, 0.1, 0.3].map((v, i) => {
    const a = add(wrist, scaled(n, 0.7 * v * w));
    const z = add(
      add(
        tip,
        scaled(u, -(kind === "hind" ? 0.2 : 0.24 + 0.4 * (0.3 - v)) * d),
      ),
      scaled(n, v * w),
    );
    return curve([a, mixVec(a, z, 0.5), z], {
      key: `digit${i}`,
      color: ink,
      width: 0.014,
    });
  });
  const nails = claws
    ? [-0.36, -0.18, 0, 0.18, 0.36].map((v, i) =>
        ellipse(0.035, 0.013, {
          key: `claw${i}`,
          at: add(
            add(
              tip,
              scaled(
                u,
                (kind === "hind" ? -0.12 : -0.16 - 0.3 * (0.36 - v)) * d,
              ),
            ),
            scaled(n, v * w),
          ),
          rotate: (libm.atan2(u[1], u[0]) * 180) / Math.PI,
          fill: DARK,
          stroke: null,
        }),
      )
    : [];
  return group({ key, at }, [
    // Furred like the body to the wrist, the blade bare past it.
    path(shape, { key: "arm", ...paint.filled(arm) }),
    group({ key: "blade", clip: shape }, [
      path(
        capsule(
          add(wrist, scaled(u, 0.45 * broad * limb.broad)),
          add(tip, scaled(u, 0.2 * d)),
          0.52 * broad * limb.broad,
          0.9 * broad,
        ),
        {
          key: "skin",
          fill,
          stroke: null,
        },
      ),
    ]),
    group({ key: "digits" }, rays),
    ...(nails.length > 0 ? [group({ key: "claws" }, nails)] : []),
  ]);
}

/** The trunk and neck, one outline, closed over the skull. */
function bodyPath(body: Body): P.Path {
  const top: Vec[] = [];
  const low: Vec[] = [];
  for (let i = 0; i < N; i += i < 2 || i > N - 4 ? 1 : 2) {
    top.push(add(body.mid[i]!, scaled(body.n[i]!, body.r[i]!)));
    low.push(add(body.mid[i]!, scaled(body.n[i]!, -body.r[i]!)));
  }
  const a = body.mid[0]!;
  const t: Vec = [body.n[0]![1], -body.n[0]![0]];
  return P.smooth(
    [add(a, scaled(t, -0.6 * body.r[0]!)), ...top, ...low.reverse()],
    true,
  );
}

/** Scattered spots, darker and paler, thinning toward the belly. */
function spotsOn(
  b: PinnipedBuild,
  place: (s: number, v: number) => Vec,
): Element[] {
  const dark = tonesOf(b.colors.spots).base;
  const out: Element[] = [];
  for (let i = 0; i < 74; i++) {
    // A low-discrepancy scatter: even, and never in rows.
    const s = 0.07 + 0.9 * ((i * 0.754877666 + 0.31) % 1);
    const v = 0.96 - 1.5 * ((i * 0.569840291 + 0.17) % 1);
    const size = 0.026 + 0.03 * ((i * 0.3819660113) % 1);
    const low = smoothstep((-0.1 - v) / 0.4);
    out.push(
      ellipse(size * 1.25, size * 0.85, {
        key: `spot${i}`,
        at: place(s, v),
        rotate: 40 * ((i * 0.618) % 1) - 20,
        fill: i % 4 === 3 ? mix(b.colors.belly, b.colors.back, 0.35) : dark,
        stroke: null,
        opacity: (i % 4 === 3 ? 0.5 : 0.72) * (1 - 0.6 * low),
      }),
    );
  }
  return out;
}

/** The head's measures: its muzzle's end, and how deep it is there. */
function faceOf(b: PinnipedBuild): { F: number; deep: number } {
  return { F: 0.3 + 0.24 * b.q.muzzle, deep: 0.105 * b.q.depth };
}

function headPoint(body: Body, v: Vec): Vec {
  return add(body.head.at, turn(scaled(v, body.head.k), body.head.look));
}

function drawHead(b: PinnipedBuild, body: Body, paint: Paint): Element {
  const { F, deep: d } = faceOf(b);
  const { feeling } = b;
  const { k, at, look } = body.head;
  const coat = paint.coat;
  const ink = inkOn(coat.base);
  const open = 32 * clamp(feeling.mouth);
  const mat = b.whiskers === "mat";
  const sc = (v: Vec): Vec => scaled(v, k);
  const pts = (v: readonly Vec[]): Vec[] => v.map(sc);
  const crown = b.crest ? 0.285 : 0.235;
  const skull = P.smooth(
    pts([
      [-0.24, -0.02],
      [-0.2, 0.14],
      [-0.06, crown],
      [0.08, b.crest ? 0.22 : 0.205],
      [0.2, 0.12 + 0.75 * (d - 0.1)],
      [F - 0.07, 0.35 * d + 0.03],
      [F + 0.005, 0.3 * d],
      [F + 0.02, -0.25 * d],
      [F - 0.04, -0.72 * d],
      [0.5 * F, -0.085 - 0.2 * d],
      [0.06, -0.15],
      [-0.14, -0.17],
    ]),
    true,
  );
  const hinge: Vec = [0.0, -0.09];
  const own = (v: Vec): Vec => sc([v[0] - hinge[0], v[1] - hinge[1]]);
  const jaw = P.smooth(
    (
      [
        [-0.12, -0.03],
        [0.3 * F, -0.07],
        [0.7 * F, -0.08],
        [F - 0.06, -0.62 * d],
        [F - 0.05, -1.05 * d],
        [0.7 * F, -0.125 - 0.5 * d],
        [0.25 * F, -0.185],
        [-0.06, -0.2],
      ] as Vec[]
    ).map(own),
    true,
  );
  const tongue = P.smooth(
    ribbon(
      (
        [
          [0.06, -0.09],
          [0.45 * F, -0.07],
          [0.82 * F, -0.085],
        ] as Vec[]
      ).map(own),
      [0.05 * k, 0.08 * k, 0.04 * k],
    ),
    true,
  );
  const out: Element[] = [];
  if (open > 2) {
    const corner = sc([0.24 * F, -0.1]);
    const upper = sc([0.9 * F, -0.1]);
    const lower = add(sc(hinge), turn(own([0.86 * F, -0.1]), -open));
    out.push(
      path(
        P.polyline(
          [
            sc([0, -0.07]),
            corner,
            upper,
            mixVec(mixVec(upper, lower, 0.5), corner, 0.5),
            lower,
          ],
          true,
        ),
        { key: "mouthOpen", fill: MOUTH, stroke: null },
      ),
    );
  }
  out.push(
    group({ key: "lowerJaw", at: sc(hinge), rotate: -open }, [
      ...(open > 2
        ? [path(tongue, { key: "tongue", fill: "#cf7f86", stroke: null })]
        : []),
      path(jaw, { key: "jaw", ...paint.filled(coat.base) }),
    ]),
  );
  if (b.tusks) {
    out.push(...tusksOf(b, F, d, k, paint));
  }
  out.push(path(skull, { key: "skull", ...paint.filled(coat.base) }));
  if (b.crest) {
    // The crown's tuft, pale over the bony crest of an old male.
    out.push(
      group({ key: "crest", clip: skull }, [
        ellipse(0.2 * k, 0.085 * k, {
          key: "tuft",
          at: sc([-0.03, 0.275]),
          rotate: -14,
          fill: tonesOf(b.colors.crest).base,
          stroke: null,
        }),
      ]),
    );
  }
  // The muzzle's pad, in its own color, where the whiskers root.
  const pad: Vec = mat ? [F - 0.07, -0.28 * d] : [F - 0.075, -0.16 * d];
  out.push(
    mat
      ? path(
          P.smooth(
            pts([
              [F - 0.2, 0.2 * d],
              [F - 0.07, 0.62 * d],
              [F + 0.06, 0.3 * d],
              [F + 0.09, -0.5 * d],
              [F + 0.02, -1.15 * d],
              [F - 0.14, -1.1 * d],
              [F - 0.22, -0.5 * d],
            ]),
            true,
          ),
          { key: "muzzle", ...paint.filled(tonesOf(b.colors.muzzle).base) },
        )
      : group({ key: "muzzle", clip: skull }, [
          ellipse(0.115 * k, 0.085 * k, {
            key: "pad",
            at: sc(pad),
            rotate: -8,
            fill: tonesOf(b.colors.muzzle).base,
            stroke: null,
          }),
        ]),
  );
  // Nostrils, slits that close under water.
  out.push(
    ellipse(0.026 * k, 0.012 * k, {
      key: "nose",
      at: sc(mat ? [F + 0.035, 0.34 * d] : [F - 0.004, 0.1 * d]),
      rotate: 48,
      fill: DARK,
      stroke: null,
    }),
  );
  if (open <= 2 && !mat) {
    const soft = feeling.eyes < 0.3 ? 0.012 : 0;
    out.push(
      curve(
        pts([
          [F - 0.01, -0.5 * d],
          [0.74 * F, -0.085 - 0.22 * d],
          [0.4 * F, -0.1 + soft],
        ]),
        { key: "mouth", color: ink, width: 0.014 * k },
      ),
    );
  }
  out.push(whiskersOf(b, pad, k, coat));
  const e = 0.052 * b.q.eye * k;
  const lid = clamp(feeling.eyes);
  const eyeAt = sc([0.145, 0.07]);
  out.push(
    group({ key: "eye", at: eyeAt }, [
      ...(lid > 0.15
        ? [
            ellipse(e, e * lid, {
              key: "ball",
              fill: DARK,
              stroke: isDark(coat.base) ? mix(coat.base, "#ffffff", 0.3) : null,
              width: isDark(coat.base) ? 0.012 * k : 0,
            }),
            circle(e * 0.28, {
              key: "glint",
              at: [e * 0.3, e * 0.36 * lid],
              fill: SCLERA,
              stroke: null,
            }),
          ]
        : [
            curve(
              [
                [-e, 0],
                [0, -0.5 * e],
                [e, 0],
              ],
              { key: "lid", color: ink, width: 0.02 * k },
            ),
          ]),
    ]),
  );
  out.push(
    b.ears
      ? path(
          P.smooth(
            pts([
              [-0.075, 0.035],
              [-0.06, 0.075],
              [-0.14, 0.05],
              [-0.205, -0.01],
              [-0.14, 0.005],
            ]),
            true,
          ),
          { key: "ear", ...paint.filled(coat.shade) },
        )
      : ellipse(0.016 * k, 0.011 * k, {
          key: "earOpening",
          at: sc([-0.05, 0.02]),
          fill: mix(coat.base, DARK, 0.6),
          stroke: null,
        }),
  );
  return group({ key: "head", at, rotate: look }, out);
}

/** A pair of tusks from under the upper lip, long and a little curved. */
function tusksOf(
  b: PinnipedBuild,
  F: number,
  d: number,
  k: number,
  paint: Paint,
): Element[] {
  const l = 0.52 * b.q.tusks;
  const one = (dx: number, fill: string, key: string): Element =>
    path(
      P.smooth(
        ribbon(
          (
            [
              [F - 0.06 + dx, -0.7 * d],
              [F - 0.035 + dx, -0.7 * d - 0.5 * l],
              [F - 0.08 + dx, -0.7 * d - l],
            ] as Vec[]
          ).map((v) => scaled(v, k)),
          [0.062 * k, 0.052 * k, 0.018 * k],
        ),
        true,
      ),
      { key, ...paint.filled(fill) },
    );
  const ivory = tonesOf(IVORY);
  return [
    group({ key: "tusks" }, [
      one(0.055, ivory.shade, "tuskFar"),
      one(0, ivory.base, "tusk"),
    ]),
  ];
}

/** A few long whiskers, or a walrus's mat of short quills. */
function whiskersOf(
  b: PinnipedBuild,
  pad: Vec,
  k: number,
  coat: Tones,
): Element {
  const pale = mix(coat.base, "#f4efe4", 0.75);
  if (b.whiskers === "mat") {
    const { deep: d } = faceOf(b);
    const quills: Element[] = [];
    for (let i = 0; i < 18; i++) {
      const col = i % 6;
      const row = Math.floor(i / 6);
      const root: Vec = [
        pad[0] - 0.1 + 0.043 * col,
        pad[1] - 0.02 * row - 0.1 * d * row - 0.02,
      ];
      quills.push(
        curve(
          [
            scaled(root, k),
            scaled([root[0] + 0.012, root[1] - 0.05], k),
            scaled([root[0] + 0.004 + 0.004 * col, root[1] - 0.1], k),
          ],
          { key: `quill${i}`, color: pale, width: 0.012 * k },
        ),
      );
    }
    return group({ key: "whiskers" }, quills);
  }
  return group(
    { key: "whiskers" },
    [-10, -26, -42, -58].map((a, i) => {
      const root: Vec = [pad[0] - 0.02 + 0.012 * i, pad[1] - 0.012 * i];
      const l = 0.27 - 0.02 * i;
      return curve(
        [
          scaled(root, k),
          scaled(add(root, turn([0.5 * l, 0.01], a)), k),
          scaled(add(root, turn([l, -0.03], a)), k),
        ],
        { key: `w${i}`, color: pale, width: 0, pen: 0.013 },
      );
    }),
  );
}

/** Creases of a thick hide, round the neck and behind the shoulder. */
function foldsOn(body: Body, coat: Tones): Element {
  const color = mix(coat.base, coat.shade, 0.95);
  const at = (s: number, from: number, to: number, key: string): Element =>
    curve(
      [0, 0.5, 1].map((t) =>
        onBody(body, s - 0.02 * libm.sin(Math.PI * t), lerp(from, to, t)),
      ),
      { key, color, width: 0.022 },
    );
  return group({ key: "folds" }, [
    at(0.94, 0.5, -0.8, "neck0"),
    at(0.87, 0.75, -0.9, "neck1"),
    at(0.8, 0.8, -0.55, "neck2"),
    at(0.58, 0.55, -0.35, "chest"),
    at(0.32, 0.5, -0.4, "flank"),
    at(0.2, 0.45, -0.5, "hip"),
  ]);
}

function fromSide(b: PinnipedBuild, body: Body, paint: Paint): Element[] {
  const { q, colors } = b;
  const { held } = body;
  const coat = paint.coat;
  const out: Element[] = [];
  const shoulder = onBody(body, ROOT.fore, -0.3);
  const planted = b.hind === "turned" ? 1 - held.afloat : 0;
  const hip = mixVec(
    onBody(body, ROOT.hind, 0),
    onBody(body, ROOT.hip, -0.25),
    planted,
  );
  const fw = (b.stroke === "fore" ? 0.3 : 0.27) * q.foreflipper;
  const hw = 0.34 * q.hindflipper;
  const root = lerp(0.13, 0.2, planted) * Math.sqrt(q.girth);
  out.push(
    drawFlipper(
      "foreflipperFar",
      add(shoulder, [b.hind === "trailing" ? 0.3 : 0.16, 0.02]),
      grounded(held.foreFar, shoulder, held.afloat),
      root * 0.9,
      fw,
      "fore",
      paint,
      paint.flip.shade,
      coat.shade,
      false,
    ),
    drawFlipper(
      "hindflipperFar",
      add(hip, [0.03 + 0.17 * planted, -0.02]),
      held.hindFar,
      0.09 * q.girth,
      hw,
      "hind",
      paint,
      paint.flip.shade,
      coat.shade,
      false,
    ),
  );
  const near = drawFlipper(
    "hindflipper",
    hip,
    held.hind,
    0.1 * q.girth,
    hw,
    "hind",
    paint,
    paint.flip.base,
    coat.base,
    b.claws,
  );
  const trunk = bodyPath(body);
  // The short tail, on the back's side of the hind flippers.
  const tip = onBody(body, 0, 0.75);
  const tail = path(
    P.smooth(
      ribbon(
        [
          add(tip, [0.14, -0.01]),
          add(tip, [-0.06, 0.03]),
          add(tip, [-0.2, 0.03]),
        ],
        [0.1, 0.09, 0.025],
      ),
      true,
    ),
    { key: "tail", ...paint.filled(coat.shade) },
  );
  // Trailing, the hind flippers run out from inside the body; turned
  // forward, the near one stands beside it.
  const standing = planted > 0.5 && b.pose !== "lie";
  out.push(
    ...(standing ? [] : [near]),
    tail,
    path(trunk, { key: "body", ...paint.filled(coat.base) }),
  );
  if (b.outline === undefined && isDark(colors.back)) {
    out.push(litBand("bodyLight", "body", trunk, {}, coat, 0.07));
  }
  const marks: Element[] = [];
  const under: Vec[] = [];
  const over: Vec[] = [];
  for (let i = 0; i <= 12; i++) {
    const s = i / 12;
    under.push(onBody(body, s, -1.4));
    over.push(onBody(body, s, -0.5 - 0.08 * libm.sin(Math.PI * s)));
  }
  marks.push(
    path(P.smooth([...under, ...over.reverse()], true), {
      key: "underside",
      fill: tonesOf(colors.belly).base,
      stroke: null,
    }),
  );
  if (b.markings === "spots") {
    marks.push(
      group(
        { key: "spots" },
        spotsOn(b, (s, v) => onBody(body, s, v)),
      ),
    );
  }
  out.push(group({ key: "markings", clip: trunk }, marks));
  if (b.folds) {
    out.push(foldsOn(body, coat));
  }
  if (standing) {
    out.push(near);
  }
  out.push(drawHead(b, body, paint));
  out.push(
    drawFlipper(
      "foreflipper",
      shoulder,
      grounded(held.fore, shoulder, held.afloat),
      root,
      fw,
      "fore",
      paint,
      paint.flip.base,
      planted > 0.5 ? mix(coat.base, coat.lit, 0.25) : coat.base,
      b.claws,
    ),
  );
  return out;
}

// ----- Drawing, from above ----------------------------------------------------

/** How far the spine swings aside at `s`, in the water: most at the tail. */
function swayAt(b: PinnipedBuild, s: number): number {
  if (b.stroke !== "hind") {
    return 0;
  }
  const { phase } = cycle(b.swim);
  const back = libm.pow(1 - s, 2.2);
  // A wave running back along it, straight again at each whole count.
  const lag = 2 * Math.PI * 0.28 * s;
  const still = libm.cos(Math.PI * phase);
  return (
    0.42 *
    back *
    (libm.sin(2 * Math.PI * phase + lag) - libm.sin(lag) * still * still)
  );
}

function solveAbove(b: PinnipedBuild): Body {
  const L = LENGTH * b.q.length;
  const r = along(1).map((s) => girthAt(b, s));
  const mid = along(1).map((s): Vec => [(s - 0.5) * L - 0.1, swayAt(b, s)]);
  const n = mid.map((_, i): Vec => {
    const a = mid[Math.max(0, i - 1)]!;
    const c = mid[Math.min(N - 1, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    return [-(c[1] - a[1]) / d, (c[0] - a[0]) / d];
  });
  return {
    held: heldIn(b, "swim"),
    mid,
    r,
    n,
    head: {
      at: add(mid[N - 1]!, [0.06 * b.q.head, 0]),
      look: (libm.atan2(-n[N - 1]![0], n[N - 1]![1]) * 180) / Math.PI,
      k: b.q.head,
    },
  };
}

function fromAbove(b: PinnipedBuild, body: Body, paint: Paint): Element[] {
  const { q } = b;
  const coat = paint.coat;
  const out: Element[] = [];
  const fl = 0.95 * q.foreflipper;
  const hl = 0.72 * q.hindflipper;
  const lying = b.pose === "lie";
  const { phase: p } = cycle(lying ? 0 : b.swim);
  const reach =
    b.stroke === "fore"
      ? p < 0.4
        ? smoothstep(p / 0.4)
        : 1 - smoothstep(clamp((p - 0.4) / 0.45))
      : 0;
  const tail = (libm.atan2(-body.n[1]![0], body.n[1]![1]) * 180) / Math.PI;
  const beat = libm.sin(2 * Math.PI * p);
  for (const side of [1, -1] as const) {
    const near = side < 0;
    const shoulder = onBody(body, ROOT.fore, 0.8 * side);
    const hip = onBody(body, ROOT.hind, 0.5 * side);
    const open = side * (lying ? 46 : lerp(24, 112, reach));
    out.push(
      drawFlipper(
        near ? "foreflipper" : "foreflipperFar",
        shoulder,
        mirroredLimb(blade(fl, 180 - Math.abs(open), 1, 8), side),
        0.12 * Math.sqrt(q.girth),
        (b.stroke === "fore" ? 0.3 : 0.27) * q.foreflipper,
        "fore",
        paint,
        paint.flip.base,
        coat.base,
        b.claws,
        near ? 1 : -1,
      ),
      drawFlipper(
        near ? "hindflipper" : "hindflipperFar",
        hip,
        // The sweeping flipper spreads as the other closes; the sole of
        // each is turned to the other, so from above they are narrow.
        blade(
          hl,
          180 +
            tail -
            side * (lying ? 16 : 9) +
            (b.stroke === "hind" ? 16 * beat : 0),
          (lying ? 0.9 : 0.62) + (b.stroke === "hind" ? 0.25 * beat * side : 0),
        ),
        0.08 * q.girth,
        0.34 * q.hindflipper,
        "hind",
        paint,
        paint.flip.base,
        coat.base,
        b.claws,
      ),
    );
  }
  const t0 = body.mid[0]!;
  const dir = turn([-1, 0], tail);
  out.push(
    path(
      P.smooth(
        ribbon(
          [
            add(t0, scaled(dir, -0.1)),
            add(t0, scaled(dir, 0.08)),
            add(t0, scaled(dir, 0.2)),
          ],
          [0.13, 0.09, 0.025],
        ),
        true,
      ),
      { key: "tail", ...paint.filled(coat.shade) },
    ),
  );
  const trunk = bodyPath(body);
  out.push(path(trunk, { key: "body", ...paint.filled(coat.base) }));
  if (b.outline === undefined && isDark(b.colors.back)) {
    out.push(litBand("bodyLight", "body", trunk, {}, coat, 0.1));
  }
  if (b.markings === "spots") {
    out.push(
      group({ key: "markings", clip: trunk }, [
        group(
          { key: "spots" },
          spotsOn(b, (s, v) => onBody(body, s, (v - 0.2) * 1.25)),
        ),
      ]),
    );
  }
  out.push(headAbove(b, body, paint));
  return out;
}

/** A limb as the other side has it. */
function mirroredLimb(l: Limb, side: 1 | -1): Limb {
  const f = (v: Vec): Vec => [v[0], side * v[1]];
  return { wrist: f(l.wrist), tip: f(l.tip), broad: l.broad };
}

/** The head from above: the skull, the muzzle before it, both eyes. */
function headAbove(b: PinnipedBuild, body: Body, paint: Paint): Element {
  const { F } = faceOf(b);
  const { k, at, look } = body.head;
  const coat = paint.coat;
  const wide = b.whiskers === "mat" ? 1.5 : 1;
  const half: Vec[] = [
    [-0.24, 0.13],
    [-0.06, 0.2],
    [0.1, 0.165],
    [F - 0.16, 0.1 * wide],
    [F - 0.05, 0.092 * wide],
    [F + 0.015, 0.045 * wide],
  ];
  const shape = P.smooth(
    [
      ...half.map((v) => scaled(v, k)),
      ...half
        .slice()
        .reverse()
        .map((v) => scaled([v[0], -v[1]] as Vec, k)),
    ],
    true,
  );
  const e = 0.045 * b.q.eye * k;
  const pale = mix(coat.base, "#f4efe4", 0.75);
  const both = [1, -1] as const;
  return group({ key: "head", at, rotate: look }, [
    ...(b.ears
      ? both.map((s) =>
          path(
            P.smooth(
              (
                [
                  [-0.02, 0.17],
                  [-0.1, 0.18],
                  [-0.18, 0.25],
                  [-0.08, 0.23],
                ] as Vec[]
              ).map((v) => scaled([v[0], s * v[1]] as Vec, k)),
              true,
            ),
            { key: s > 0 ? "earFar" : "ear", ...paint.filled(coat.shade) },
          ),
        )
      : []),
    group(
      { key: "whiskers" },
      both.flatMap((s) =>
        [40, 62, 84].map((a, i) =>
          curve(
            [0, 0.5, 1].map((t) =>
              scaled(
                add(
                  [F - 0.07, 0.07 * wide * s],
                  turn([0.22 * t, 0], s * (a + 12 * t)),
                ),
                k,
              ),
            ),
            {
              key: `w${s > 0 ? "L" : "R"}${i}`,
              color: pale,
              width: 0,
              pen: 0.013,
            },
          ),
        ),
      ),
    ),
    path(shape, { key: "skull", ...paint.filled(coat.base) }),
    ...(b.crest
      ? [
          ellipse(0.13 * k, 0.075 * k, {
            key: "crest",
            at: scaled([-0.02, 0], k),
            fill: tonesOf(b.colors.crest).base,
            stroke: null,
          }),
        ]
      : []),
    group({ key: "muzzle", clip: shape }, [
      ellipse(0.1 * k, 0.16 * k, {
        key: "pad",
        at: [F * k, 0],
        fill: tonesOf(b.colors.muzzle).base,
        stroke: null,
      }),
    ]),
    group(
      { key: "nose" },
      both.map((s) =>
        ellipse(0.024 * k, 0.011 * k, {
          key: s > 0 ? "nostrilL" : "nostrilR",
          at: scaled([F - 0.025, 0.026 * s], k),
          // A V, the slits meeting toward the front.
          rotate: -34 * s,
          fill: DARK,
          stroke: null,
        }),
      ),
    ),
    ...both.map((s) =>
      ellipse(e, e * 0.75, {
        key: s > 0 ? "eyeFar" : "eye",
        at: scaled([0.15, 0.128 * s], k),
        rotate: -24 * s,
        fill: DARK,
        stroke: isDark(coat.base) ? mix(coat.base, "#ffffff", 0.3) : null,
        width: isDark(coat.base) ? 0.012 * k : 0,
      }),
    ),
  ]);
}

export function drawPinniped(b: PinnipedBuild): Element[] {
  const paint: Paint = {
    filled: painted(b.outline) as Filled,
    coat: tonesOf(b.colors.back),
    flip: tonesOf(b.colors.flippers),
  };
  const parts =
    b.view === "above"
      ? fromAbove(b, solveAbove(b), paint)
      : fromSide(b, solve(b), paint);
  return [
    group(
      {
        key: "animal",
        trueColor: true,
        scaleWidth: true,
        ...(b.facing === "left" ? { scale: [-1, 1] as Vec } : {}),
      },
      b.outline === undefined
        ? parts
        : [silhouette(parts, b.outline), ...parts],
    ),
  ];
}

/** The points a lesson points at. */
export function pinnipedAnchors(b: PinnipedBuild): Record<string, Vec> {
  const above = b.view === "above";
  const body = above ? solveAbove(b) : solve(b);
  const { F, deep } = faceOf(b);
  const hp = (v: Vec): Vec => headPoint(body, v);
  const out: Record<string, Vec> = {
    nose: hp([F + 0.015, above ? 0 : 0.1 * deep]),
    mouth: hp([0.78 * F, above ? 0 : -0.1 - 0.1 * deep]),
    eye: hp(above ? [0.15, -0.128] : [0.145, 0.07]),
    head: hp(above ? [0, 0] : [-0.04, 0.23]),
    back: onBody(body, 0.5, above ? 0 : 1),
    tail: above
      ? add(body.mid[0]!, [-0.18, 0])
      : add(onBody(body, 0, 0.75), [-0.18, 0.03]),
    ...(above ? {} : { belly: onBody(body, 0.45, -0.75) }),
  };
  if (!above) {
    const { held } = body;
    const shoulder = onBody(body, ROOT.fore, -0.3);
    const planted = b.hind === "turned" ? 1 - held.afloat : 0;
    const hip = mixVec(
      onBody(body, ROOT.hind, 0),
      onBody(body, ROOT.hip, -0.25),
      planted,
    );
    out.foreflipper = add(
      shoulder,
      mixVec(held.fore.wrist, held.fore.tip, 0.35),
    );
    out.hindflipper = add(hip, mixVec(held.hind.wrist, held.hind.tip, 0.5));
    if (b.tusks) {
      out.tusks = hp([F - 0.04, -0.7 * deep - 0.3 * b.q.tusks]);
    }
  }
  return b.facing === "left"
    ? Object.fromEntries(
        Object.entries(out).map(([k, v]) => [k, [-v[0], v[1]] as Vec]),
      )
    : out;
}

/** The box of its pose, at rest, calm or alert, so a mood never moves it. */
export function pinnipedBounds(b: PinnipedBuild): Extent {
  const boxes = [MOODS.calm!, MOODS.alert!].map((feeling) =>
    drawnExtent(
      drawPinniped({
        ...b,
        from: null,
        amount: 1,
        stride: 0,
        swim: 0,
        feeling,
        facing: "right",
      }),
    ),
  );
  const [a, c] = [boxes[0]!, boxes[1]!];
  const box: [number, number, number, number] = [
    Math.min(a[0], c[0]),
    Math.min(a[1], c[1]),
    Math.max(a[2], c[2]),
    Math.max(a[3], c[3]),
  ];
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props ------------------------------------------------------------------

const share = (max: number) => z.number().positive().max(max).default(1);

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  hind: z.enum(PINNIPED_HINDS).default("trailing"),
  stroke: z.enum(PINNIPED_STROKES).default("hind"),
  ears: z.boolean().default(false),
  tusks: z.boolean().default(false),
  whiskers: z.enum(PINNIPED_WHISKERS).default("few"),
  crest: z.boolean().default(false),
  claws: z.boolean().default(false),
  folds: z.boolean().default(false),
  markings: z.enum(PINNIPED_MARKINGS).default("none"),
  proportions: z
    .object({
      length: share(2),
      girth: share(2.5),
      chest: share(2),
      neck: share(2.5),
      head: share(2),
      muzzle: share(2.5),
      depth: share(2.5),
      foreflipper: share(2),
      hindflipper: share(2),
      eye: share(2),
      tusks: share(2),
      rear: share(1.5),
    })
    .prefault({}),
  color: z.string().default("#7f7b74"),
  belly: z.string().optional(),
  flippers: z.string().optional(),
  muzzleColor: z.string().optional(),
  spotColor: z.string().optional(),
  crestColor: z.string().optional(),
  outline: z.string().optional(),
  view: z.enum(PINNIPED_VIEWS).default("side"),
  pose: z.string().default("haul"),
  amount: z.number().default(1),
  mood: z.string().default("calm"),
  mouth: z.number().min(0).max(1).optional(),
  eyes: z.number().min(0).max(1).optional(),
  head: z.number().min(-60).max(90).optional(),
  stride: z.number().default(0),
  swim: z.number().default(0),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

function isPose(p: string): p is PoseName {
  return (PINNIPED_POSES as readonly string[]).includes(p);
}

/** What a pinniped cannot do, refused in words naming the prop. */
function poseOf(p: Props): PoseName {
  const { pose } = p;
  if (!isPose(pose)) {
    throw new RenderError(
      `there is no pose "${pose}"${suggest(pose, PINNIPED_POSES)}; a Pinniped's poses are ${PINNIPED_POSES.join(", ")}`,
      "pose",
    );
  }
  if (p.stride !== 0 && pose !== "haul") {
    throw new RenderError(
      `"stride" counts moves over the ground: give "pose": "haul"${pose === "swim" ? `, or count strokes with "swim"` : ""}`,
      "stride",
    );
  }
  if (p.swim !== 0 && pose !== "swim") {
    throw new RenderError(
      `"swim" counts strokes in the water: give "pose": "swim", or count moves over the ground with "stride"`,
      "swim",
    );
  }
  if (p.view === "above" && pose === "haul") {
    throw new RenderError(
      `from above it is drawn level, swimming or lying: give "pose": "swim" or "lie", or "view": "side"`,
      "view",
    );
  }
  return pose;
}

function buildOf(p: Props): PinnipedBuild {
  const mood = MOODS[p.mood];
  if (mood === undefined) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, PINNIPED_MOODS)}; a Pinniped's moods are ${PINNIPED_MOODS.join(", ")}`,
      "mood",
    );
  }
  const back = named(p.color, {});
  return {
    hind: p.hind,
    stroke: p.stroke,
    ears: p.ears,
    tusks: p.tusks,
    whiskers: p.whiskers,
    crest: p.crest,
    claws: p.claws,
    folds: p.folds,
    markings: p.markings,
    q: p.proportions,
    colors: {
      back,
      belly: named(p.belly ?? mix(back, "#f3eee2", 0.35), {}),
      flippers: named(p.flippers ?? mix(back, DARK, 0.2), {}),
      muzzle: named(p.muzzleColor ?? mix(back, "#f3eee2", 0.25), {}),
      spots: named(p.spotColor ?? mix(back, DARK, 0.55), {}),
      crest: named(p.crestColor ?? mix(back, "#f3eee2", 0.5), {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    view: p.view,
    pose: poseOf(p),
    amount: p.amount,
    from: null,
    feeling: {
      head: p.head ?? mood.head,
      mouth: p.mouth ?? mood.mouth,
      eyes: p.eyes ?? mood.eyes,
      lift: mood.lift,
    },
    stride: p.stride,
    swim: p.swim,
    facing: p.facing,
  };
}

/** The build, and while a set moves its pose, the pose it left. */
function buildIn(p: Props, ctx: RenderContext | undefined): PinnipedBuild {
  const b = buildOf(p);
  const was = ctx?.between;
  if (was === undefined) {
    return b;
  }
  const from = was.from as Props;
  return {
    ...b,
    from: { pose: poseOf(from), amount: from.amount, t: was.t },
  };
}

export const Pinniped = component({
  describe:
    "A seal, sea lion or walrus. Built from its parts, a spindle of a body on flippers: asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. hind: trailing (a true seal's, which never turn under it, so it hitches along on its belly) or turned (a sea lion's and a walrus's, which turn forward, so it walks on all four). stroke: hind (it swims by sweeping its hind flippers side to side) or fore (by beating its foreflippers). ears (small outer ones; without, an opening), tusks, crest (an old male sea lion's raised crown), claws, folds (in a thick hide): true; whiskers: few, or mat (a walrus's quills); markings: none, spots. proportions scales length, girth, chest, neck (thickness), head, muzzle, depth (the muzzle's), foreflipper, hindflipper, eye, tusks and rear (how far it rears up on land) from 1. color (the back), belly, flippers, muzzleColor, spotColor, crestColor. pose: haul (on land, its head up), lie, swim; amount (0 to 1) carries it in from haul. stride counts moves over the ground, hitches or steps; swim counts strokes: animate a param from 0 to 3 for three. view: side, or above (swimming or lying), where a true seal's side-to-side stroke shows. mood: calm, alert, calling (head up, mouth open), resting (eyes shut); mouth, eyes (0 to 1) and head (degrees up) each win over it. facing: right or left. Anchors: nose, mouth, eye, head, back, belly, tail, foreflipper, hindflipper, tusks. Keyed parts: head, eye, ear, earOpening, nose, mouth, muzzle, whiskers, tusks, crest, lowerJaw, body, underside, spots, folds, foreflipper, hindflipper, tail.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["pose", "amount"],
  render: (p: Props, ctx) => drawPinniped(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => pinnipedAnchors(buildIn(p, ctx)),
  bounds: (p: Props) => pinnipedBounds(buildOf(p)),
});
