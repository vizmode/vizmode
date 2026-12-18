/**
 * Dinosaur: an extinct dinosaur drawn in profile from its skeleton
 * (notebooks/assets.md, "Dinosaur").
 *
 * One form draws them all, because one frame does. Every dinosaur stands
 * on erect hind legs, straight down from the hip, with its backbone
 * balanced over them and its tail held off the ground behind. What tells
 * the kinds apart are the lengths of the same bones and what grows on
 * them: a theropod walks on the hind legs alone, its arms free; the
 * others put the hands down too, and how high the shoulder stands follows
 * from the arm's bones against the leg's, so a long-armed sauropod's back
 * slopes up to its shoulders and a short-armed stegosaur's down.
 *
 * So the body hangs on a line, the backbone: the tail, the trunk and the
 * neck, each a share of the whole length, as skeletons are measured. The
 * hips stand as high as the leg's bones hold them; the trunk's slope is
 * solved from the two pairs of legs, or given, for one on two. The flesh
 * is a depth above and below that line. `bones` shows the skeleton in it.
 *
 * What is known is the bones, and from some the skin. Colors, how much
 * flesh, and most of how they moved are inferred; each species says
 * which, in its cites, and so does this one's description.
 */

import {
  INTERIOR,
  add,
  mirrored,
  painted,
  scaled,
  silhouette,
  toned,
  tonesOf,
} from "./anatomy.ts";
import type { Tones } from "./anatomy.ts";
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
  polygon,
  turn,
} from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { bend, ribbon } from "./growth.ts";
import { clamp, lerp, smoothstep, wrap } from "./kit.ts";
import * as libm from "./libm.ts";
import { capsule, tube } from "./limb.ts";
import * as P from "./path.ts";
import { frayed } from "./pile.ts";
import { turning } from "./posing.ts";
import { suggest } from "./suggest.ts";

/** The whole length, from the snout to the tail's tip along the bones. */
const LENGTH = 4;
const RAD = Math.PI / 180;
const DARK = "#1d1714";
const GLINT = "#fbfaf7";
const BONE = "#ded3bb";
const FLESH = "#3d3a37";
const TOOTH = "#f2ead6";
const GUMS = "#8d4a48";

// ----- The build --------------------------------------------------------------

export const DINOSAUR_FORMS = [
  "theropod",
  "sauropod",
  "ceratopsian",
  "stegosaur",
] as const;
export type DinosaurForm = (typeof DINOSAUR_FORMS)[number];

/**
 * A head's shape, in profile: a deep one with a heavy jaw; a slender one,
 * its snout turned up; one with the nose arched high over it; a long low
 * one; a narrow one with a beak; and a horned one, its frill behind it.
 */
export const DINOSAUR_SKULLS = [
  "deep",
  "slender",
  "arched",
  "low",
  "beaked",
  "horned",
] as const;
export type DinosaurSkull = (typeof DINOSAUR_SKULLS)[number];

/** Where it is feathered: nowhere, all over with wings on its arms. */
export const DINOSAUR_FEATHERS = ["none", "wings"] as const;

export const DINOSAUR_MARKINGS = ["none", "bands"] as const;

/** Each a share of the whole length, as bones are measured. */
export interface DinosaurProportions {
  readonly head: number;
  readonly neck: number;
  /** The shoulder joint to the hip joint, along the back. */
  readonly trunk: number;
  readonly tail: number;
  /** The trunk's greatest depth, the spines to the belly. */
  readonly depth: number;
  readonly femur: number;
  readonly tibia: number;
  /** The long bones of the foot, and of the hand with what it stands on. */
  readonly metatarsus: number;
  readonly humerus: number;
  readonly radius: number;
  readonly hand: number;
  /** The thigh's thickness; the rest of each limb goes by it. */
  readonly limbs: number;
  /** How thick the neck is, and the tail's root, from 1. */
  readonly neckDepth: number;
  readonly tailDepth: number;
  /** The brow horns, the frill's reach over the skull, the tallest plate, the tail's spikes. */
  readonly horns: number;
  readonly plates: number;
  readonly spikes: number;
}

/** How it holds itself, in degrees above level. */
export interface DinosaurPosture {
  /** The trunk, hip to shoulder, for one on two legs. */
  readonly trunk: number;
  /** The neck where it leaves the shoulders, and where it meets the head. */
  readonly neck: number;
  readonly nape: number;
  readonly head: number;
  /** The tail at its root and at its tip, up from level. */
  readonly tail: number;
  readonly tailTip: number;
  /** How straight the legs stand, as a share of their full length. */
  readonly legs: number;
}

export interface DinosaurColors {
  readonly skin: string;
  readonly belly: string | null;
  readonly accent: string;
  readonly plate: string;
  readonly horn: string;
  readonly feather: string;
  readonly iris: string;
}

export interface DinosaurBuild {
  readonly form: DinosaurForm;
  readonly skull: DinosaurSkull;
  readonly q: DinosaurProportions;
  readonly posture: DinosaurPosture;
  readonly fingers: number;
  readonly toes: number;
  readonly sickle: boolean;
  readonly feathers: boolean;
  readonly plates: number;
  readonly markings: (typeof DINOSAUR_MARKINGS)[number];
  readonly walks: { readonly lag: number; readonly down: number };
  readonly colors: DinosaurColors;
  readonly outline?: string;
  readonly state: DinosaurState;
  readonly stride: number;
  readonly bones: boolean;
  readonly facing: "right" | "left";
  readonly turn?: { squash: number; about: number; shift: number };
}

/** What a mood does to its posture, in degrees and shares. */
interface DinosaurState {
  readonly trunk: number;
  readonly neck: number;
  readonly head: number;
  readonly tail: number;
  readonly mouth: number;
  /** How far the legs are let down, as a share of their length. */
  readonly crouch: number;
  /** Held in mid-stride. */
  readonly walking: boolean;
  /** The mouth brought to what it eats: the ground, or up in a tree. */
  readonly feeding: number;
  /** The eyes open. */
  readonly eyes: number;
}

const CALM: DinosaurState = {
  trunk: 0,
  neck: 0,
  head: 0,
  tail: 0,
  mouth: 0,
  crouch: 0,
  walking: false,
  feeding: 0,
  eyes: 1,
};

/** What each does: a ceratopsian lowers its horns, a stegosaur lifts its spikes. */
export function dinosaurMoods(
  form: DinosaurForm,
): Readonly<Record<string, DinosaurState>> {
  return {
    calm: CALM,
    alert: { ...CALM, trunk: 5, neck: 12, head: 4, tail: 4 },
    walking: { ...CALM, walking: true },
    feeding: { ...CALM, feeding: 1, mouth: 0.45 },
    defensive:
      form === "ceratopsian"
        ? { ...CALM, neck: -14, head: -30, tail: 6, crouch: 0.06 }
        : form === "stegosaur"
          ? { ...CALM, neck: -6, tail: 14, crouch: 0.08 }
          : form === "sauropod"
            ? { ...CALM, neck: 14, tail: 16 }
            : { ...CALM, trunk: 8, neck: -6, head: 2, tail: 6, mouth: 0.9 },
  };
}

/** A theropod's arms hang free; the rest stand on theirs. */
const onTwo = (b: Pick<DinosaurBuild, "form">): boolean =>
  b.form === "theropod";

// ----- The walk ---------------------------------------------------------------------

const FEET = ["legBack", "legBackFar", "legFront", "legFrontFar"] as const;
type Foot = (typeof FEET)[number];

/** Where in the stride each foot comes down. */
function landing(b: DinosaurBuild, foot: Foot): number {
  const { lag } = b.walks;
  switch (foot) {
    case "legBack":
      return 0;
    case "legBackFar":
      return 0.5;
    case "legFront":
      return lag;
    case "legFrontFar":
      return lag + 0.5;
  }
}

/** The ground a stride covers, over the height of the hips. */
const COVERS: Readonly<Record<DinosaurForm, number>> = {
  // A tyrannosaurid's stride was near 350 cm, its hips 2.3 to 2.9 m up
  // (McCrea and others 2014).
  theropod: 1.3,
  sauropod: 0.95,
  ceratopsian: 0.95,
  stegosaur: 0.8,
};

/**
 * How straight an arm that bears weight stands, over its full length: a
 * sauropod's like a column, a ceratopsian's well bent at the elbow
 * (Thompson and Holmes 2007).
 */
const ARM: Readonly<Record<DinosaurForm, number>> = {
  theropod: 1,
  sauropod: 0.998,
  ceratopsian: 0.93,
  stegosaur: 0.96,
};

interface Step {
  /** Ahead of where it stands, and off the ground, over the hips' height. */
  readonly x: number;
  readonly y: number;
  /** From 1 as it lands ahead to -1 as it leaves behind. */
  readonly swing: number;
  readonly down: boolean;
}

/** How far into its walk it is, and where in the stride: a mood holds it there. */
function pace(b: DinosaurBuild): { t: number; phase: number } {
  return b.state.walking
    ? { t: 1, phase: b.stride + 0.1 }
    : { t: smoothstep(b.stride * 4), phase: b.stride };
}

function stepOf(b: DinosaurBuild, foot: Foot): Step {
  const { phase } = pace(b);
  const duty = b.walks.down;
  const u = wrap(phase - landing(b, foot));
  const half = (COVERS[b.form] * duty) / 2;
  if (u < duty) {
    const s = 1 - (2 * u) / duty;
    return { x: half * s, y: 0, swing: s, down: true };
  }
  const v = (u - duty) / (1 - duty);
  const s = -1 + 2 * smoothstep(v);
  const lift = onTwo(b) ? 0.2 : 0.1;
  return {
    x: half * s,
    y: lift * libm.sin(Math.PI * v),
    swing: s,
    down: false,
  };
}

// ----- The skeleton --------------------------------------------------------------

interface Leg {
  readonly key: Foot;
  readonly root: Vec;
  /** The knee or the elbow, the ankle or the wrist, and the ball of the foot. */
  readonly joint: Vec;
  readonly ankle: Vec;
  readonly ball: Vec;
  readonly down: boolean;
}

/** How many even steps the backbone is drawn in. */
const POINTS = 96;

/** A line's points set evenly along it, `n` steps of them. */
function evenly(line: readonly Vec[], n: number): Vec[] {
  const run = [0];
  for (let i = 1; i < line.length; i++) {
    run.push(
      run[i - 1]! +
        Math.hypot(
          line[i]![0] - line[i - 1]![0],
          line[i]![1] - line[i - 1]![1],
        ),
    );
  }
  let k = 0;
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const s = (i / n) * run.at(-1)!;
    while (k < run.length - 2 && run[k + 1]! < s) {
      k++;
    }
    return lerp2(
      line[k]!,
      line[k + 1]!,
      clamp((s - run[k]!) / (run[k + 1]! - run[k]! || 1)),
    );
  });
}

/** Numbers each drawn toward its neighbors' mean, `times` over, the ends kept. */
function easedNumbers(v: readonly number[], times: number): number[] {
  let out = [...v];
  for (let k = 0; k < times; k++) {
    out = out.map((x, i) =>
      i === 0 || i === out.length - 1
        ? x
        : (out[i - 1]! + 2 * x + out[i + 1]!) / 4,
    );
  }
  return out;
}

/** A line's points eased the same way. */
function eased(line: readonly Vec[], times: number): Vec[] {
  const xs = easedNumbers(
    line.map((p) => p[0]),
    times,
  );
  const ys = easedNumbers(
    line.map((p) => p[1]),
    times,
  );
  return xs.map((x, i): Vec => [x, ys[i]!]);
}

interface Frame {
  readonly hip: Vec;
  readonly glenoid: Vec;
  /** The backbone: from the tail's tip to the neck's end, and where each part ends. */
  readonly line: readonly Vec[];
  readonly hipAt: number;
  readonly shoulderAt: number;
  readonly head: {
    readonly at: Vec;
    readonly look: number;
    readonly k: number;
  };
  readonly legs: readonly Leg[];
  readonly arms: readonly Arm[];
  readonly D: number;
  readonly R: number;
}

/** An arm that bears no weight: folded, the hand hanging. */
interface Arm {
  readonly key: "arm" | "armFar";
  readonly root: Vec;
  readonly elbow: Vec;
  readonly wrist: Vec;
  readonly tip: Vec;
}

/** The middle joint between `a` and `c`, `side` of the way there. */
function between(a: Vec, c: Vec, l1: number, l2: number, side: 1 | -1): Vec {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const d = clamp(
    Math.hypot(dx, dy),
    Math.abs(l1 - l2) + 1e-4,
    (l1 + l2) * 0.9999,
  );
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const y = Math.sqrt(Math.max(0, l1 * l1 - x * x)) * side;
  const l = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / l, dy / l];
  return [a[0] + ux * x - uy * y, a[1] + uy * x + ux * y];
}

/** The foot's long bones, back from the ball: degrees from upright. */
function lean(b: DinosaurBuild, fore: boolean, swing: number): number {
  return onTwo(b) ? 26 + 20 * swing : fore ? 2 + 14 * swing : 8 + 16 * swing;
}

/** Height of the ball of the foot over the ground. */
const sole = (b: DinosaurBuild): number =>
  LENGTH * b.q.limbs * (onTwo(b) ? 0.26 : 0.3);

function solve(b: DinosaurBuild): Frame {
  const q = b.q;
  const L = LENGTH;
  const D = q.depth * L;
  const R = q.limbs * L;
  const st = b.state;
  const ps = b.posture;
  const { t } = pace(b);
  const thigh = q.femur * L;
  const shank = q.tibia * L;
  const mt = q.metatarsus * L;
  const upper = q.humerus * L;
  const lower = q.radius * L;
  const mc = q.hand * L;
  const straight = ps.legs * (1 - st.crouch);
  const base = sole(b);
  const standing =
    base + straight * (thigh + shank) + mt * libm.cos(lean(b, false, 0) * RAD);
  // The backbone over the joints: the hips hang just under it, and the
  // shoulder joint low on the ribs.
  const overHip = 0.16 * D;
  const overShoulder =
    (onTwo(b) ? 0.52 : b.form === "stegosaur" ? 0.45 : 0.6) * D;
  const trunk = q.trunk * L;
  // To feed from the ground, the one whose arms are short bends them.
  const arm =
    ARM[b.form] *
    (1 - st.crouch) *
    (b.form === "stegosaur" ? 1 - 0.14 * st.feeding : 1);
  const armed = base + arm * (upper + lower) + mc;
  const rise = armed + overShoulder - (standing + overHip);
  const slope = onTwo(b)
    ? ps.trunk + st.trunk - (b.feathers ? 22 : 34) * st.feeding
    : libm.asin(clamp(rise / trunk, -0.7, 0.7)) / RAD;
  const along = turn([trunk, 0], slope);
  // The hip over the middle of what it carries either side of it.
  const ahead = q.trunk + 0.8 * q.neck * libm.cos(ps.neck * RAD) + q.head;
  const hipX = (L * (0.9 * q.tail - ahead)) / 2;
  const plan = (hipY: number) => {
    const hip: Vec = [hipX, hipY];
    // On two legs the shoulder tips with the trunk; on four it hangs, as
    // the arm it stands on is measured.
    const glenoid = add(
      add(hip, [along[0], overHip + along[1]]),
      turn([0, -overShoulder], onTwo(b) ? slope : 0),
    );
    return { hip, glenoid };
  };
  const H = standing;
  // Feet at rest: the far one a little ahead of the near on four legs; on
  // two, the near one a little ahead.
  const offset: Readonly<Record<Foot, number>> = onTwo(b)
    ? { legBack: 0.1 * H, legBackFar: -0.06 * H, legFront: 0, legFrontFar: 0 }
    : {
        legBack: -0.5 * R,
        legBackFar: 1.1 * R,
        legFront: -0.5 * R,
        legFrontFar: R,
      };
  const feet = onTwo(b) ? FEET.slice(0, 2) : FEET;
  const place = (hipY: number) => {
    const { hip, glenoid } = plan(hipY);
    return feet.map((key) => {
      const fore = key === "legFront" || key === "legFrontFar";
      const far = key.endsWith("Far");
      const s = stepOf(b, key);
      const root = add(fore ? glenoid : hip, [far ? 0.12 * R : 0, 0]);
      const swing = t * s.swing;
      const a = lean(b, fore, swing) * RAD;
      const under = fore ? 0.02 * H : onTwo(b) ? 0.06 * H : 0.04 * H;
      const ball: Vec = [
        root[0] + under + lerp(offset[key], s.x * H, t),
        base + t * s.y * H,
      ];
      const long = fore ? mc : mt;
      const ankle: Vec = [
        ball[0] - long * libm.sin(a),
        ball[1] + long * libm.cos(a),
      ];
      const [l1, l2] = fore ? [upper, lower] : [thigh, shank];
      return { key, fore, root, ball, ankle, l1, l2, down: t === 0 || s.down };
    });
  };
  // The body rides as high as the legs on the ground can hold it.
  let hipY = standing;
  for (const f of place(hipY)) {
    if (f.down) {
      const reach = 0.995 * (f.l1 + f.l2);
      const dx = f.root[0] - f.ankle[0];
      const dy = f.root[1] - f.ankle[1];
      const most = Math.sqrt(Math.max(0, reach * reach - dx * dx));
      hipY = Math.min(hipY, standing - (dy - most));
    }
  }
  const { hip, glenoid } = plan(hipY);
  const legs = place(hipY).map((f): Leg => {
    const joint = between(f.root, f.ankle, f.l1, f.l2, f.fore ? -1 : 1);
    return {
      key: f.key,
      root: f.root,
      joint,
      ankle: f.ankle,
      ball: f.ball,
      down: f.down,
    };
  });

  // The backbone, from the hips both ways.
  const at: Vec = [hip[0], hip[1] + overHip];
  const shoulder = add(at, along);
  // The tail rides up and down once a step (van Bijlert and others 2021).
  const sway = t * 2.5 * libm.cos(4 * Math.PI * pace(b).phase);
  const root = 180 - (ps.tail + st.tail + (onTwo(b) ? -0.5 * st.trunk : 0));
  const tip = 180 - (ps.tailTip + 1.2 * st.tail) + 2 * sway;
  const TAIL = 30;
  const tail = bend(at, lerp(180 + slope, root, 0.5), tip, q.tail * L, {
    n: TAIL,
    curl: 0.35,
  });
  const TRUNK = 16;
  const arch = (b.form === "stegosaur" ? 0.1 : 0.04) * D;
  const back = Array.from({ length: TRUNK + 1 }, (_, i): Vec => {
    const v = i / TRUNK;
    return [
      lerp(at[0], shoulder[0], v),
      lerp(at[1], shoulder[1], v) + arch * 4 * v * (1 - v),
    ];
  });
  const K = q.head * L;
  // Held high, it reaches its neck out to the leaves before it; else its
  // mouth comes to the ground.
  const high = b.form === "sauropod" && ps.nape > 30;
  const NECK = 18;
  const eat = st.feeding;
  // Brought down, the neck swings until the mouth is near the ground.
  const reachDown = (g: number) => {
    const a0 = lerp(
      (high
        ? lerp(ps.neck, 30, g)
        : lerp(ps.neck, Math.max(-62, ps.neck - 70), g)) + st.neck,
      slope,
      onTwo(b) ? 0.1 : 0.2,
    );
    const a1 = high
      ? lerp(ps.nape, 6, g) + st.neck
      : lerp(ps.nape + st.neck, -48, g);
    const pts = bend(shoulder, a0, a1, q.neck * L, {
      n: NECK,
      // Lowered, the turn is nearer the head, so the throat never folds.
      curl: high ? 0 : 0.9 * g,
    });
    const look = high
      ? lerp(ps.head, -4, g) + st.head
      : lerp(ps.head + st.head, -46, g);
    return { pts, look };
  };
  const snout = (n: { pts: Vec[]; look: number }): number =>
    add(n.pts.at(-1)!, turn([K * REACH[b.skull], -0.2 * K], n.look))[1];
  let g = eat;
  while (g > 0 && !high && snout(reachDown(g)) < 0.04) {
    g -= 0.04;
  }
  const neck = reachDown(Math.max(0, g));
  const inside = inHead(
    { head: { at: neck.pts.at(-1)!, look: neck.look, k: K } },
    [0.12, 0],
  );
  // Laid out in even points and eased, so no joint of it kinks.
  const line = eased(
    evenly(
      [...[...tail].reverse(), ...back.slice(1), ...neck.pts.slice(1), inside],
      POINTS,
    ),
    16,
  );
  const whole = (q.tail + q.trunk + q.neck) * L + 0.12 * K;
  const hipAt = Math.round((POINTS * q.tail * L) / whole);
  const shoulderAt = Math.round((POINTS * (q.tail + q.trunk) * L) / whole);
  const arms = onTwo(b)
    ? (["arm", "armFar"] as const).map((key): Arm => {
        const far = key === "armFar";
        const root2 = add(glenoid, [far ? 0.1 * R : 0, 0]);
        const swing = t * 5 * libm.sin(2 * Math.PI * pace(b).phase);
        const a = slope + (far ? swing : -swing);
        // A winged arm is folded closer, the hand back along the forearm.
        const elbow = add(
          root2,
          turn([upper, 0], a + (b.feathers ? -142 : -112)),
        );
        const wrist = add(elbow, turn([lower, 0], a + (b.feathers ? 8 : -22)));
        const tipOf = add(wrist, turn([mc, 0], a + (b.feathers ? -72 : -58)));
        return { key, root: root2, elbow, wrist, tip: tipOf };
      })
    : [];
  return {
    hip,
    glenoid,
    line,
    hipAt,
    shoulderAt,
    head: { at: neck.pts.at(-1)!, look: neck.look, k: K },
    legs,
    arms,
    D,
    R,
  };
}

// ----- The flesh ------------------------------------------------------------------

/** How deep the body is above and below the backbone at a point of it. */
function fleshAt(b: DinosaurBuild, r: Frame, i: number): [number, number] {
  const { D } = r;
  const q = b.q;
  const n = r.line.length - 1;
  if (i <= r.hipAt) {
    const u = 1 - i / r.hipAt;
    // Thick at the root, where the muscle that draws the leg back lies.
    const taper =
      b.form === "sauropod"
        ? libm.pow(1 - u, 1.5) * (1 - 0.25 * u)
        : libm.pow(1 - u, 1.15);
    return [
      Math.max(0.0015 * LENGTH, 0.22 * D * taper),
      Math.max(0.0015 * LENGTH, 0.5 * q.tailDepth * D * taper),
    ];
  }
  if (i <= r.shoulderAt) {
    const v = (i - r.hipAt) / (r.shoulderAt - r.hipAt);
    const low = at5(
      onTwo(b)
        ? [0.5 * q.tailDepth, 0.66, 0.74, 0.78, 0.7]
        : b.form === "sauropod"
          ? [0.5 * q.tailDepth, 0.74, 0.8, 0.8, 0.72]
          : [0.5 * q.tailDepth, 0.76, 0.82, 0.8, 0.7],
      v,
    );
    const top = at5([0.22, 0.22, 0.21, 0.2, 0.19], v);
    return [top * D, low * D];
  }
  // The neck has a thickness of its own, held to the skull; the chest runs
  // out into it over the first part of its length. Eased in one slope from
  // chest to skull it would be a cone, and the head its point.
  const w = (i - r.shoulderAt) / (n - r.shoulderAt);
  const { root, chest } = NECK[b.form];
  const own = q.head * LENGTH * q.neckDepth * lerp(root, 1, w);
  const [up, low] = NECK_END[b.skull];
  const e = smoothstep(w / chest);
  return [lerp(0.19 * D, up * own, e), lerp(0.7 * D, low * own, e)];
}

function at5(v: readonly number[], t: number): number {
  const x = clamp(t) * (v.length - 1);
  const k = Math.min(v.length - 2, Math.floor(x));
  return lerp(v[k]!, v[k + 1]!, smoothstep(x - k) * 0.5 + (x - k) * 0.5);
}

/** The body's two edges along the backbone, the back's and the belly's. */
function edgesOf(b: DinosaurBuild, r: Frame): { top: Vec[]; low: Vec[] } {
  const { line } = r;
  const deep = line.map((_, i) => fleshAt(b, r, i));
  const ups = easedNumbers(
    deep.map((d) => d[0]),
    10,
  );
  // Where it bends down, its underside is no deeper than the bend is
  // round, or the throat would fold through itself.
  const heading = (i: number): number => {
    const p = line[clamp(i, 0, line.length - 2)]!;
    const c = line[clamp(i, 0, line.length - 2) + 1]!;
    return libm.atan2(c[1] - p[1], c[0] - p[0]);
  };
  const step = Math.hypot(line[1]![0] - line[0]![0], line[1]![1] - line[0]![1]);
  const lows = easedNumbers(
    deep.map((d, i) => {
      const bend = (heading(i - 5) - heading(i + 5)) / (10 * step);
      return bend > 0 ? Math.min(d[1], 0.8 / bend) : d[1];
    }),
    10,
  );
  const top: Vec[] = [];
  const low: Vec[] = [];
  for (const [i, p] of line.entries()) {
    const a = line[Math.max(0, i - 3)]!;
    const c = line[Math.min(line.length - 1, i + 3)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / d;
    const ny = (c[0] - a[0]) / d;
    top.push([p[0] + nx * ups[i]!, p[1] + ny * ups[i]!]);
    low.push([p[0] - nx * lows[i]!, p[1] - ny * lows[i]!]);
  }
  return { top: eased(top, 12), low: eased(low, 12) };
}

// ----- The head -------------------------------------------------------------------

/**
 * How deep the neck is where it meets each skull, above and below the
 * backbone, over the skull's length: less than the skull's own depth, so
 * the back of the head stands out from it.
 */
const NECK_END: Readonly<Record<DinosaurSkull, readonly [number, number]>> = {
  deep: [0.178, 0.25],
  slender: [0.12, 0.14],
  arched: [0.18, 0.22],
  low: [0.18, 0.24],
  beaked: [0.13, 0.16],
  horned: [0.205, 0.27],
};

/**
 * How thick each form's neck is at its root, over what it is at the skull,
 * and the share of its length the chest runs out along.
 */
const NECK: Readonly<
  Record<DinosaurForm, { readonly root: number; readonly chest: number }>
> = {
  theropod: { root: 1.35, chest: 0.8 },
  sauropod: { root: 2.5, chest: 0.66 },
  ceratopsian: { root: 1.2, chest: 1 },
  stegosaur: { root: 1.7, chest: 0.62 },
};

/** How far each skull reaches ahead of the neck's end, over its length. */
const REACH: Readonly<Record<DinosaurSkull, number>> = {
  deep: 1,
  slender: 1,
  arched: 1,
  low: 1,
  beaked: 1,
  // Measured over its frill, which lies back over the neck.
  horned: 0.62,
};

interface Skull {
  readonly cranium: readonly Vec[];
  readonly jaw: readonly Vec[];
  readonly hinge: Vec;
  /** The lips' line, from the corner forward. */
  readonly lips: readonly Vec[];
  readonly eye: Vec;
  readonly eyeSize: number;
  readonly nostril: Vec;
  readonly gape: number;
  /** The skull's openings: the eye's, and those that lighten it. */
  readonly openings: readonly (readonly [Vec, number, number, number])[];
}

const SKULLS: Readonly<Record<DinosaurSkull, Skull>> = {
  deep: {
    cranium: [
      [-0.1, -0.1],
      [-0.07, 0.1],
      [0.05, 0.2],
      [0.2, 0.225],
      [0.33, 0.215],
      [0.5, 0.165],
      [0.74, 0.14],
      [0.92, 0.08],
      [0.995, -0.02],
      [0.985, -0.115],
      [0.8, -0.13],
      [0.5, -0.145],
      [0.2, -0.15],
      [0.0, -0.22],
    ],
    jaw: [
      [0.02, -0.12],
      [0.3, -0.14],
      [0.65, -0.135],
      [0.95, -0.115],
      [0.965, -0.17],
      [0.88, -0.235],
      [0.6, -0.262],
      [0.3, -0.3],
      [0.08, -0.31],
      [-0.06, -0.24],
    ],
    hinge: [0.04, -0.17],
    lips: [
      [0.2, -0.15],
      [0.5, -0.145],
      [0.8, -0.13],
      [0.97, -0.115],
    ],
    eye: [0.28, 0.115],
    eyeSize: 0.034,
    nostril: [0.92, 0.015],
    gape: 34,
    openings: [
      [[0.3, 0.09], 0.05, 0.085, 10],
      [[0.55, 0.02], 0.12, 0.075, -8],
      [[0.12, 0.0], 0.05, 0.1, 0],
      [[0.9, 0.02], 0.045, 0.028, -20],
    ],
  },
  slender: {
    cranium: [
      [-0.09, -0.07],
      [-0.07, 0.09],
      [0.05, 0.18],
      [0.2, 0.19],
      [0.36, 0.135],
      [0.55, 0.075],
      [0.75, 0.06],
      [0.93, 0.062],
      [1, 0.015],
      [0.97, -0.05],
      [0.7, -0.075],
      [0.4, -0.085],
      [0.15, -0.1],
      [0.0, -0.15],
    ],
    jaw: [
      [0.02, -0.08],
      [0.4, -0.08],
      [0.7, -0.07],
      [0.95, -0.045],
      [0.96, -0.08],
      [0.7, -0.13],
      [0.35, -0.16],
      [0.08, -0.185],
      [-0.05, -0.15],
    ],
    hinge: [0.04, -0.11],
    lips: [
      [0.17, -0.1],
      [0.4, -0.085],
      [0.7, -0.075],
      [0.95, -0.05],
    ],
    eye: [0.24, 0.07],
    eyeSize: 0.062,
    nostril: [0.93, 0.02],
    gape: 32,
    openings: [
      [[0.24, 0.055], 0.085, 0.085, 0],
      [[0.5, 0.0], 0.11, 0.05, -6],
      [[0.07, 0.0], 0.035, 0.07, 0],
      [[0.92, 0.015], 0.04, 0.02, 0],
    ],
  },
  arched: {
    cranium: [
      [-0.16, -0.1],
      [-0.12, 0.16],
      [0.02, 0.27],
      [0.14, 0.42],
      [0.28, 0.5],
      [0.42, 0.42],
      [0.5, 0.24],
      [0.68, 0.17],
      [0.9, 0.12],
      [1, 0.0],
      [0.97, -0.12],
      [0.6, -0.16],
      [0.25, -0.17],
      [0.0, -0.24],
    ],
    jaw: [
      [0.02, -0.14],
      [0.4, -0.16],
      [0.94, -0.11],
      [0.95, -0.22],
      [0.8, -0.3],
      [0.4, -0.29],
      [0.05, -0.3],
      [-0.08, -0.24],
    ],
    hinge: [0.04, -0.17],
    lips: [
      [0.3, -0.17],
      [0.6, -0.16],
      [0.95, -0.12],
    ],
    eye: [0.16, 0.13],
    eyeSize: 0.06,
    nostril: [0.72, 0.1],
    gape: 24,
    openings: [
      [[0.15, 0.12], 0.085, 0.11, 0],
      [[0.36, 0.3], 0.07, 0.1, -18],
      [[0.46, 0.03], 0.06, 0.08, 0],
    ],
  },
  low: {
    cranium: [
      [-0.14, -0.1],
      [-0.1, 0.14],
      [0.06, 0.24],
      [0.28, 0.25],
      [0.5, 0.2],
      [0.75, 0.14],
      [0.94, 0.08],
      [1, -0.03],
      [0.97, -0.14],
      [0.6, -0.15],
      [0.25, -0.17],
      [0.0, -0.22],
    ],
    jaw: [
      [0.02, -0.14],
      [0.4, -0.15],
      [0.94, -0.13],
      [0.95, -0.22],
      [0.84, -0.27],
      [0.4, -0.25],
      [0.05, -0.28],
      [-0.08, -0.22],
    ],
    hinge: [0.04, -0.17],
    lips: [
      [0.32, -0.16],
      [0.6, -0.15],
      [0.95, -0.14],
    ],
    eye: [0.2, 0.09],
    eyeSize: 0.055,
    nostril: [0.8, 0.07],
    gape: 22,
    openings: [
      [[0.2, 0.08], 0.085, 0.1, 0],
      [[0.5, 0.02], 0.09, 0.075, -10],
      [[0.3, 0.19], 0.07, 0.03, -8],
    ],
  },
  beaked: {
    cranium: [
      [-0.12, -0.1],
      [-0.08, 0.15],
      [0.06, 0.245],
      [0.3, 0.235],
      [0.58, 0.16],
      [0.84, 0.07],
      [1, -0.03],
      [1, -0.12],
      [0.84, -0.1],
      [0.5, -0.12],
      [0.2, -0.14],
      [0.0, -0.19],
    ],
    jaw: [
      [0.02, -0.11],
      [0.45, -0.115],
      [0.84, -0.1],
      [0.95, -0.11],
      [0.92, -0.17],
      [0.5, -0.235],
      [0.05, -0.28],
      [-0.07, -0.2],
    ],
    hinge: [0.04, -0.14],
    lips: [
      [0.28, -0.13],
      [0.55, -0.115],
      [0.84, -0.1],
      [0.97, -0.11],
    ],
    eye: [0.27, 0.085],
    eyeSize: 0.068,
    nostril: [0.82, 0.02],
    gape: 22,
    openings: [
      [[0.27, 0.08], 0.09, 0.09, 0],
      [[0.07, 0.04], 0.045, 0.07, 0],
      [[0.8, 0.015], 0.06, 0.035, -10],
    ],
  },
  horned: {
    cranium: [
      [-0.12, -0.12],
      [-0.06, 0.08],
      [0.04, 0.17],
      [0.16, 0.18],
      [0.28, 0.115],
      [0.4, 0.085],
      [0.5, 0.05],
      [0.58, -0.02],
      [0.62, -0.12],
      [0.61, -0.21],
      [0.54, -0.155],
      [0.4, -0.15],
      [0.2, -0.17],
      [0.08, -0.25],
      [0.02, -0.3],
      [-0.04, -0.2],
    ],
    jaw: [
      [0.04, -0.15],
      [0.3, -0.155],
      [0.52, -0.15],
      [0.585, -0.185],
      [0.54, -0.25],
      [0.4, -0.27],
      [0.2, -0.28],
      [0.05, -0.27],
    ],
    hinge: [0.05, -0.2],
    lips: [
      [0.2, -0.17],
      [0.4, -0.15],
      [0.54, -0.155],
      [0.6, -0.2],
    ],
    eye: [0.15, 0.055],
    eyeSize: 0.02,
    nostril: [0.47, -0.03],
    gape: 20,
    openings: [
      [[0.15, 0.05], 0.032, 0.036, 0],
      [[0.46, -0.04], 0.055, 0.05, -15],
      [[0.04, -0.06], 0.02, 0.035, 0],
    ],
  },
};

/** The frill, back from the cheeks over the neck: its rim, then its base. */
const FRILL: readonly Vec[] = [
  [0.2, 0.15],
  [0.04, 0.26],
  [-0.14, 0.345],
  [-0.29, 0.375],
  [-0.42, 0.32],
  [-0.485, 0.18],
  [-0.48, 0.02],
  [-0.4, -0.12],
  [-0.26, -0.22],
  [-0.08, -0.26],
];

const inHead = (r: Pick<Frame, "head">, v: Vec): Vec =>
  add(r.head.at, turn(scaled(v, r.head.k), r.head.look));

/** The lower jaw's points, swung open about its hinge. */
function jawAt(b: DinosaurBuild, r: Frame, v: Vec): Vec {
  const s = SKULLS[b.skull];
  const open = s.gape * b.state.mouth;
  return inHead(
    r,
    add(s.hinge, turn([v[0] - s.hinge[0], v[1] - s.hinge[1]], -open)),
  );
}

/** A horn from `from` to its tip, bowed by `bow` of its length. */
function horn(from: Vec, to: Vec, wide: number, bow: number): Vec[] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const line = Array.from({ length: 11 }, (_, i): Vec => {
    const t = i / 10;
    const o = 4 * bow * t * (1 - t);
    return [from[0] + dx * t - dy * o, from[1] + dy * t + dx * o];
  });
  const edge = ribbon(line, (t) => wide * (1 - libm.pow(t, 1.6)) + 0.04 * wide);
  // Rounded where it grows from what it stands on.
  const [a, c] = [edge.at(-1)!, edge[0]!];
  const u: Vec = [line[0]![0] - line[1]![0], line[0]![1] - line[1]![1]];
  const d = Math.hypot(u[0], u[1]) || 1;
  const root = [0.25, 0.5, 0.75].map((t): Vec => {
    const out = (1.2 * t * (1 - t) * wide) / d;
    const p = lerp2(a, c, t);
    return [p[0] + u[0] * out, p[1] + u[1] * out];
  });
  return [...edge, ...root];
}

/** The near and far brow horns and the nose's, over the head. */
function hornsOf(
  b: DinosaurBuild,
  r: Frame,
): { key: string; pts: Vec[]; tip: Vec }[] {
  if (b.skull !== "horned") {
    return [];
  }
  const long = (b.q.horns / b.q.head) * 1;
  const brow = (dx: number): { pts: Vec[]; tip: Vec } => {
    const from = inHead(r, [0.15 + dx, 0.14]);
    const tip = inHead(r, [0.15 + dx + 0.72 * long, 0.14 + 0.7 * long]);
    return { pts: horn(from, tip, 0.085 * r.head.k, 0.1), tip };
  };
  const nose = inHead(r, [0.43, 0.06]);
  const noseTip = inHead(r, [0.475, 0.06 + 0.36 * long]);
  return [
    { key: "browHornFar", ...brow(0.06) },
    { key: "browHorn", ...brow(0) },
    {
      key: "noseHorn",
      pts: horn(nose, noseTip, 0.075 * r.head.k, 0.04),
      tip: noseTip,
    },
  ];
}

function drawHead(b: DinosaurBuild, r: Frame): Element {
  const s = SKULLS[b.skull];
  const c = b.colors;
  const skin = tonesOf(c.skin);
  const filled = painted(b.outline);
  const k = r.head.k;
  const st = b.state;
  const hp = (v: Vec): Vec => inHead(r, v);
  const jp = (v: Vec): Vec => jawAt(b, r, v);
  const out: Element[] = [];
  const horns = hornsOf(b, r);
  const hornTones = tonesOf(c.horn);
  const far = horns.find((h) => h.key === "browHornFar");
  if (far !== undefined) {
    out.push(
      polygon(far.pts, { key: "browHornFar", ...filled(hornTones.shade) }),
    );
  }
  if (b.skull === "horned") {
    out.push(...drawFrill(b, r));
  }
  if (st.mouth > 0.04) {
    // The inside of the mouth, between the lips and the jaw.
    const inner = [...s.lips.map(hp), ...[...s.lips].reverse().map(jp)];
    out.push(
      polygon([hp([s.lips[0]![0] - 0.06, s.lips[0]![1]]), ...inner], {
        key: "mouthInside",
        fill: GUMS,
        stroke: null,
      }),
    );
  }
  out.push(
    path(P.smooth(s.jaw.map(jp), true), {
      key: "lowerJaw",
      ...filled(toned(skin.base, -0.035)),
    }),
  );
  if (st.mouth > 0.04) {
    out.push(...teethOf(b, r));
  }
  out.push(
    path(P.smooth(s.cranium.map(hp), true), {
      key: "cranium",
      ...filled(skin.base),
    }),
  );
  if (b.skull === "horned" || b.skull === "beaked") {
    // The horn over the end of the jaws: a beak, with no teeth in it.
    const from = b.skull === "horned" ? 0.5 : 0.78;
    const beak = (pts: readonly Vec[], at: (v: Vec) => Vec, key: string) => {
      const shape = pts.filter((v) => v[0] >= from - 0.01);
      const ys = shape.map((v) => v[1]);
      const edge: Vec[] = [
        [from, Math.max(...ys) + 0.0],
        ...shape,
        [from, Math.min(...ys.slice(-2)) + 0.0],
      ];
      return polygon(edge.map(at), { key, ...filled(hornTones.shade) });
    };
    out.push(
      group({ key: "beak" }, [
        beak(s.jaw, jp, "lower"),
        beak(s.cranium, hp, "upper"),
      ]),
    );
  }
  const lip = toned(skin.base, -0.2);
  out.push(
    curve(s.lips.map(hp), {
      key: "mouth",
      color: lip,
      width: 0.012 * k,
      cap: "round",
    }),
    ellipse(0.018 * k, 0.011 * k, {
      key: "nostril",
      at: hp(s.nostril),
      rotate: r.head.look,
      fill: lip,
      stroke: null,
    }),
  );
  const e = s.eyeSize * k;
  const open = Math.max(0.08, st.eyes);
  if (!b.bones) {
    out.push(
      group({ key: "eye", at: hp(s.eye), rotate: r.head.look }, [
        ellipse(1.35 * e, 1.35 * e, {
          key: "socket",
          fill: toned(skin.base, -0.12),
          stroke: null,
        }),
        ellipse(e, e * open, { key: "iris", fill: c.iris, stroke: null }),
        ellipse(b.form === "theropod" ? 0.45 * e : 0.5 * e, 0.5 * e * open, {
          key: "pupil",
          fill: DARK,
          stroke: null,
        }),
        circle(0.16 * e, {
          key: "glint",
          at: [0.25 * e, 0.28 * e * open],
          fill: GLINT,
          stroke: null,
        }),
      ]),
    );
  }
  if (b.skull === "deep") {
    // The ridge of bone over the eye.
    out.push(
      curve([hp([0.2, 0.19]), hp([0.3, 0.185]), hp([0.39, 0.14])], {
        key: "brow",
        color: toned(skin.base, -0.12),
        width: 0.028 * k,
        cap: "round",
      }),
    );
  }
  const near = horns.filter((h) => h.key !== "browHornFar");
  if (near.length > 0) {
    out.push(
      group(
        { key: "horns" },
        near.map((h) =>
          polygon(h.pts, { key: h.key, ...filled(hornTones.base) }),
        ),
      ),
    );
  }
  return group({ key: "head" }, out);
}

function drawFrill(b: DinosaurBuild, r: Frame): Element[] {
  const filled = painted(b.outline);
  const tones = tonesOf(b.colors.skin);
  const rim = FRILL.map((v) => inHead(r, v));
  const out: Element[] = [];
  // The small bones round its edge, which made it scalloped.
  const bumps: Element[] = [];
  for (let i = 1; i < FRILL.length - 1; i++) {
    for (const t of [0.0, 0.5]) {
      const p = [
        lerp(FRILL[i]![0], FRILL[i + 1]![0], t),
        lerp(FRILL[i]![1], FRILL[i + 1]![1], t),
      ] as Vec;
      bumps.push(
        circle(0.032 * r.head.k, {
          key: `epoccipital${2 * i + 2 * t}`,
          at: inHead(r, p),
          fill: tones.lit,
          stroke: null,
        }),
      );
    }
  }
  const inner = FRILL.slice(1, -1).map((v): Vec =>
    inHead(r, [lerp(v[0], -0.16, 0.24), lerp(v[1], 0.12, 0.24)]),
  );
  out.push(
    group({ key: "frill" }, [
      ...bumps,
      path(P.smooth(rim, true), { key: "shield", ...filled(tones.base) }),
      path(P.smooth(inner, true), {
        key: "face",
        fill: mix(tones.base, b.colors.accent, 0.45),
        stroke: null,
      }),
    ]),
  );
  return out;
}

/** The teeth an open mouth shows: long ones, pegs at the front, or a bank at the back. */
function teethOf(b: DinosaurBuild, r: Frame): Element[] {
  const s = SKULLS[b.skull];
  const hp = (v: Vec): Vec => inHead(r, v);
  const jp = (v: Vec): Vec => jawAt(b, r, v);
  const lipAt = (x: number): number => {
    const l = s.lips;
    let i = 0;
    while (i < l.length - 2 && l[i + 1]![0] < x) {
      i++;
    }
    const t = clamp((x - l[i]![0]) / (l[i + 1]![0] - l[i]![0]));
    return lerp(l[i]![1], l[i + 1]![1], t);
  };
  const hunts = b.form === "theropod";
  const [from, to, n, long] = hunts
    ? b.skull === "deep"
      ? [0.36, 0.95, 11, 0.07]
      : [0.36, 0.94, 14, 0.032]
    : b.form === "sauropod"
      ? [0.66, 0.95, 9, 0.045]
      : b.form === "ceratopsian"
        ? [0.2, 0.42, 9, 0.018]
        : [0.34, 0.74, 10, 0.02];
  const teeth: Element[] = [];
  for (let i = 0; i < n; i++) {
    const x = lerp(from, to, i / (n - 1));
    const w = ((to - from) / n) * (hunts ? 0.62 : 0.72);
    // The longest a third of the way back, as a tyrannosaur's are.
    const l =
      long *
      (hunts ? 0.6 + 0.5 * libm.sin(Math.PI * clamp(i / (n - 1) + 0.1)) : 1);
    const tooth = (dir: number): Vec[] => {
      const y = lipAt(x) + 0.012 * -dir * -1;
      return hunts
        ? [
            [x - w / 2, y],
            [x + w / 2, y],
            [x - 0.1 * w, y + dir * l],
          ]
        : [
            [x - w / 2, y],
            [x + w / 2, y],
            [x + 0.3 * w, y + dir * l],
            [x - 0.3 * w, y + dir * l],
          ];
    };
    teeth.push(
      polygon(tooth(-1).map(hp), {
        key: `upper${i}`,
        fill: TOOTH,
        stroke: null,
      }),
      polygon(tooth(0.8).map(jp), {
        key: `lower${i}`,
        fill: TOOTH,
        stroke: null,
      }),
    );
  }
  return [group({ key: "teeth" }, teeth)];
}

// ----- The limbs --------------------------------------------------------------------

interface LegLook {
  readonly skin: string;
  readonly claw: string;
}

/**
 * A limb with the keys of its pieces its own: the far one's end in "Far",
 * as the limb's does, so a part named "shin" is the near one's.
 */
function limbGroup(key: string, pieces: readonly Element[]): Element {
  const apart = (els: readonly Element[]): Element[] =>
    els.map((e) => ({
      ...e,
      ...(e.key === undefined ? {} : { key: `${e.key}Far` }),
      ...(e.kind === "group" ? { children: apart(e.children) } : {}),
    })) as Element[];
  return group({ key }, key.endsWith("Far") ? apart(pieces) : pieces);
}

function drawLeg(b: DinosaurBuild, r: Frame, l: Leg, look: LegLook): Element {
  const fore = l.key === "legFront" || l.key === "legFrontFar";
  const two = onTwo(b);
  const w = r.R * (fore ? 0.76 : 1);
  const near = !l.key.endsWith("Far");
  const part = (
    key: string,
    a: Vec,
    c: Vec,
    widths: readonly number[],
    bow = 0,
  ): Element[] => {
    const d: Vec = [c[0] - a[0], c[1] - a[1]];
    const line = Array.from({ length: 10 }, (_, i): Vec => {
      const t = i / 9;
      const o = 4 * bow * t * (1 - t);
      return [a[0] + d[0] * t - d[1] * o, a[1] + d[1] * t + d[0] * o];
    });
    const flesh = tube(
      line,
      widths.map((v) => v * w),
    );
    // A tube is many pieces, so its line is drawn under it: over it, the
    // line would ring every piece.
    return [
      ...(b.outline === undefined
        ? []
        : [
            path(flesh, {
              key: `${key}Line`,
              ...painted(b.outline)(look.skin, { pen: 2 * INTERIOR }),
            }),
          ]),
      path(flesh, { key, fill: look.skin, stroke: null }),
    ];
  };
  // The haunch, and the calf behind the shin, are where the muscle lies.
  const thigh = two
    ? [2.5, 3.1, 3, 2.4, 1.75, 1.35]
    : fore
      ? [2, 2.5, 2.4, 2, 1.65, 1.5]
      : [2.4, 3, 2.9, 2.45, 2, 1.75];
  const shank = two
    ? [1.35, 1.6, 1.4, 1, 0.72, 0.62]
    : [1.65, 1.65, 1.55, 1.4, 1.32, 1.3];
  const foot = two ? [0.66, 0.6, 0.6, 0.52] : [1.3, 1.24, 1.2];
  const top = fore ? add(l.root, [-0.08 * r.R, 0.45 * r.R]) : l.root;
  const fold = (): Element => {
    const d = Math.hypot(l.joint[0] - top[0], l.joint[1] - top[1]) || 1;
    const u: Vec = [(l.joint[0] - top[0]) / d, (l.joint[1] - top[1]) / d];
    const pts = [0.02, 0.3, 0.6, 0.9].map((t, i): Vec => {
      const h = [1.3, 1.5, 1.3, 0.86][i]! * w * (fore ? 0.8 : 1);
      return [
        top[0] + u[0] * d * t - u[1] * h,
        top[1] + u[1] * d * t + u[0] * h,
      ];
    });
    return path(
      P.smooth(ribbon(pts, [0.02 * w, 0.15 * w, 0.14 * w, 0.02 * w]), true),
      {
        key: "fold",
        fill: toned(look.skin, -0.08),
        stroke: null,
      },
    );
  };
  return limbGroup(l.key, [
    ...part(
      fore ? "metacarpus" : "metatarsus",
      l.ankle,
      two ? l.ball : add(l.ball, [0, 0.34 * r.R]),
      foot,
    ),
    two ? birdFoot(b, r, l, look) : columnFoot(b, r, l, look, fore),
    ...part(
      fore ? "forearm" : "shin",
      l.joint,
      l.ankle,
      shank,
      two ? -0.05 : 0,
    ),
    ...part(fore ? "upperArm" : "thigh", top, l.joint, thigh, fore ? 0 : 0.03),
    ...(near ? [fold()] : []),
  ]);
}

const lerp2 = (a: Vec, c: Vec, t: number): Vec => [
  lerp(a[0], c[0], t),
  lerp(a[1], c[1], t),
];

/** A theropod's foot: toes spread ahead on the ground, each with its claw. */
function birdFoot(b: DinosaurBuild, r: Frame, l: Leg, look: LegLook): Element {
  const R = r.R;
  const filled = painted(b.outline);
  const flat = l.down ? 0 : -24;
  const long = 1.15 * b.q.metatarsus * LENGTH;
  const g = (v: Vec): Vec => add(l.ball, turn(v, flat));
  const out: Element[] = [];
  const toe = (key: string, len: number, up: number, w: number): void => {
    const y = -l.ball[1] * (l.down ? 1 : 0) + w;
    const line: Vec[] = [
      g([0, 0]),
      g([0.35 * len, lerp(0.2 * len, y, 0.5) + up]),
      g([0.7 * len, y + 0.4 * up]),
      g([len, y + up]),
    ];
    const end = line[3]!;
    out.push(
      group({ key }, [
        path(
          P.smooth(ribbon(line, [2.1 * w, 1.9 * w, 1.6 * w, 1.1 * w]), true),
          {
            key: "toe",
            ...filled(look.skin),
          },
        ),
        polygon(
          horn(
            add(end, turn([-0.2 * w, 0.1 * w], flat)),
            add(end, turn([1.5 * w, -0.75 * w], flat)),
            1.1 * w,
            0.16,
          ),
          { key: "claw", fill: look.claw, stroke: null },
        ),
      ]),
    );
  };
  const w = 0.2 * R;
  if (!b.sickle) {
    toe("toe4", 0.72 * long, 0.1 * w, w);
    toe("toe3", long, 0, 1.1 * w);
    toe("toe2", 0.6 * long, 0.35 * w, w);
  } else {
    toe("toe4", 0.86 * long, 0.1 * w, w);
    toe("toe3", long, 0, 1.1 * w);
    // The second toe, held up off the ground, and its great claw.
    const knuckle = g([0.26 * long, 0.3 * long]);
    out.push(
      group({ key: "sickleToe" }, [
        path(capsule(g([0, 0.1 * R]), knuckle, 1.2 * w, 1.05 * w), {
          key: "toe",
          ...filled(look.skin),
        }),
        polygon(
          horn(
            knuckle,
            add(knuckle, turn([0.36 * long, -0.1 * long], flat)),
            2 * w,
            0.42,
          ),
          { key: "sickleClaw", fill: look.claw, stroke: null },
        ),
      ]),
    );
  }
  return group({ key: "foot" }, out);
}

/** A heavy animal's foot: a pad, with blunt hooves or claws along its front. */
function columnFoot(
  b: DinosaurBuild,
  r: Frame,
  l: Leg,
  look: LegLook,
  fore: boolean,
): Element {
  const R = r.R * (fore ? 0.72 : 1);
  const filled = painted(b.outline);
  const flat = l.down ? 0 : -18;
  const g = (v: Vec): Vec => add(l.ball, turn(v, flat));
  const y = -sole(b);
  const wide = fore ? 0.62 * R : 0.78 * R;
  const heel = fore ? 0.6 * R : 0.72 * R;
  const pad: Vec[] = [
    [-heel, y + 0.14 * R],
    [-0.62 * R, 0.4 * R],
    [0.5 * R, 0.4 * R],
    [wide, y + 0.28 * R],
    [wide + 0.08 * R, y + 0.07 * R],
    [0.8 * wide, y],
    [0, y],
    [-0.8 * heel, y],
  ];
  // A sauropod's hand bears one claw, on the thumb.
  const n = fore ? b.fingers : b.toes;
  const sauropod = b.form === "sauropod";
  const nails: Element[] = [];
  const count = sauropod && fore ? 1 : n;
  for (let i = 0; i < count; i++) {
    const x = wide + 0.04 * R - i * 0.34 * R;
    const size = (sauropod ? 0.2 : 0.18) * R;
    nails.push(
      ellipse(0.8 * size, size, {
        key: `${sauropod ? "claw" : "hoof"}${i}`,
        at: g([x - 0.02 * R, y + 0.14 * R]),
        rotate: flat - 14,
        fill: look.claw,
        stroke: null,
      }),
    );
  }
  return group({ key: fore ? "hand" : "foot" }, [
    path(P.smooth(pad.map(g), true), { key: "pad", ...filled(look.skin) }),
    ...nails.reverse(),
  ]);
}

/** A theropod's arm, its hand's claws, and a winged one's feathers. */
function drawArm(b: DinosaurBuild, r: Frame, a: Arm, look: LegLook): Element {
  const filled = painted(b.outline);
  const w = 0.5 * Math.max(0.2 * b.q.humerus, 0.1 * b.q.limbs) * LENGTH;
  const out: Element[] = [];
  const far = a.key === "armFar";
  const dir = (p: Vec, c: Vec): number =>
    libm.atan2(c[1] - p[1], c[0] - p[0]) / RAD;
  const hand = dir(a.wrist, a.tip);
  const len = Math.hypot(a.tip[0] - a.wrist[0], a.tip[1] - a.wrist[1]);
  for (let i = b.fingers - 1; i >= 0; i--) {
    const spread = (i - (b.fingers - 1) / 2) * (b.feathers ? 9 : 16);
    const l = len * [0.86, 1, 0.8][i]!;
    const end = add(a.wrist, turn([0.74 * l, 0], hand + spread));
    out.push(
      group({ key: `finger${i}` }, [
        path(capsule(a.wrist, end, 0.8 * w, 0.42 * w), {
          key: "finger",
          ...filled(look.skin),
        }),
        polygon(
          horn(
            end,
            add(end, turn([0.34 * l, -0.12 * l], hand + spread)),
            0.8 * w,
            0.22,
          ),
          { key: "claw", fill: look.claw, stroke: null },
        ),
      ]),
    );
  }
  const body = [
    path(capsule(a.elbow, a.wrist, 1.15 * w, 0.8 * w), {
      key: "forearm",
      ...filled(look.skin),
    }),
    path(capsule(a.root, a.elbow, 1.9 * w, 1.15 * w), {
      key: "upperArm",
      ...filled(look.skin),
    }),
  ];
  return limbGroup(a.key, [
    group({ key: "hand" }, out),
    ...body,
    ...(b.feathers ? [wingFeathers(b, a, far)] : []),
  ]);
}

/** The vanes along the hand and the ulna: a wing too small to fly on. */
function wingFeathers(b: DinosaurBuild, a: Arm, far: boolean): Element {
  const tones = tonesOf(b.colors.feather);
  const fill = far ? tones.shade : tones.base;
  const alt = far ? toned(tones.shade, -0.03) : tones.shade;
  const along =
    libm.atan2(a.wrist[1] - a.elbow[1], a.wrist[0] - a.elbow[0]) / RAD;
  const n = 14;
  const long = 1.7 * b.q.radius * LENGTH;
  const out: Element[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // From the second finger back along the ulna, as quill knobs show.
    const from =
      t < 0.35
        ? lerp2(a.tip, a.wrist, 0.3 + 2 * t)
        : lerp2(a.wrist, a.elbow, (t - 0.35) / 0.65);
    const angle = along - lerp(98, 158, t);
    const l = long * lerp(0.95, 0.62, t);
    const line = bend(from, angle, angle - 16, l, { n: 6 });
    out.push(
      path(
        P.smooth(
          ribbon(line, [0.07 * long, 0.17 * long, 0.18 * long, 0.05 * long]),
          true,
        ),
        { key: `vane${i}`, fill: i % 2 === 0 ? fill : alt, stroke: null },
      ),
    );
  }
  // The coverts, over the vanes' roots.
  const cover = bend(a.elbow, along - 4, along + 4, b.q.radius * LENGTH, {
    n: 8,
  });
  out.push(
    polygon(
      frayed(cover, -1, {
        long: 0.34 * long,
        every: 0.09 * long,
        lean: -0.9,
        seed: 3,
      }),
      {
        key: "coverts",
        fill: far ? tones.shade : tones.lit,
        stroke: null,
      },
    ),
  );
  return group({ key: far ? "wingFar" : "wing" }, out);
}

// ----- The back's plates and the tail's spikes ------------------------------------

interface Plate {
  readonly i: number;
  readonly far: boolean;
  readonly base: Vec;
  readonly up: number;
  readonly high: number;
  readonly wide: number;
}

/**
 * Each plate's height and width over the tallest's height, from the neck
 * to the tail, as Maidment and others measured them on one skeleton. Those
 * lost or broken are set between their neighbors: the heights of the 2nd,
 * 14th, 17th and 19th, and the widths of the 13th, 14th, 16th, 17th and
 * 19th, the 13th's near the 60 cm others give it.
 */
const PLATE_HIGH = [
  103, 108, 112, 126, 107, 127, 258, 352, 463, 490, 445, 535, 785, 660, 536,
  382, 280, 175, 110,
].map((v) => v / 785);
const PLATE_WIDE = [
  45, 48, 54, 57, 167, 181, 200, 280, 368, 465, 447, 460, 620, 540, 440, 340,
  260, 193, 110,
].map((v) => v / 785);

/** The value at a share of the way along a list. */
function along(v: readonly number[], t: number): number {
  const x = clamp(t) * (v.length - 1);
  const k = Math.min(v.length - 2, Math.floor(x));
  return lerp(v[k]!, v[k + 1]!, x - k);
}

/** Plates in two staggered rows, the greatest over the hips. */
function platesOf(b: DinosaurBuild, r: Frame): Plate[] {
  if (b.plates === 0) {
    return [];
  }
  const { top } = edgesOf(b, r);
  const n = b.plates;
  const from = r.line.length - 3;
  const to = Math.round(0.42 * r.hipAt);
  const out: Plate[] = [];
  // Set by their own widths along the back, so each row nearly touches.
  const sizes = Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0.65 : i / (n - 1);
    return { high: along(PLATE_HIGH, t), wide: along(PLATE_WIDE, t) };
  });
  const spans = sizes.map((v) => v.wide + 0.08);
  const total = spans.reduce((s, v) => s + v, 0);
  let run = 0;
  for (let i = 0; i < n; i++) {
    const t = (run + spans[i]! / 2) / total;
    run += spans[i]!;
    const x = lerp(from, to, t);
    const k = Math.min(r.line.length - 2, Math.floor(x));
    const base = lerp2(top[k]!, top[k + 1]!, x - k);
    const a = top[Math.max(0, k - 2)]!;
    const c = top[Math.min(top.length - 1, k + 3)]!;
    const slope = libm.atan2(c[1] - a[1], c[0] - a[0]) / RAD;
    const tall = b.q.plates * LENGTH;
    out.push({
      i,
      far: i % 2 === 1,
      base,
      // Square to the back, but never leaning far from upright.
      up: 90 + clamp(slope, -60, 60) * 0.7 + 6,
      high: tall * sizes[i]!.high,
      wide: tall * sizes[i]!.wide,
    });
  }
  return out;
}

function plateShape(p: Plate): Vec[] {
  const g = (x: number, y: number): Vec =>
    add(p.base, turn([y * p.high, -x * p.wide], p.up));
  return [
    g(-0.26, -0.1),
    g(-0.5, 0.3),
    g(-0.36, 0.66),
    g(-0.06, 1),
    g(0.3, 0.68),
    g(0.5, 0.34),
    g(0.28, -0.1),
  ];
}

/** The bone inside a plate or a spike: its color, and its share of the whole. */
interface Core {
  readonly color?: string;
  readonly core?: number;
}

function drawPlates(
  b: DinosaurBuild,
  r: Frame,
  far: boolean,
  { color = b.colors.plate, core = 1 }: Core = {},
): Element[] {
  const tones = tonesOf(color);
  const filled = painted(b.outline);
  const fill = far ? tones.shade : tones.base;
  const els = platesOf(b, r)
    .filter((p) => p.far === far)
    .map((p) => ({ ...p, high: core * p.high, wide: core * p.wide }))
    .map((p) => {
      const pts = plateShape(p);
      const g = (x: number, y: number): Vec =>
        add(p.base, turn([y * p.high, -x * p.wide], p.up));
      return group({ key: `plate${p.i}` }, [
        path(P.smooth(pts, true), { key: "face", ...filled(fill) }),
        // Grooves where blood vessels ran over the bone.
        ...(p.high < 0.04 * LENGTH
          ? []
          : [-0.2, 0.02, 0.22].map((x, j) =>
              curve([g(0.5 * x, 0.12), g(x, 0.42), g(0.8 * x, 0.68)], {
                key: `groove${j}`,
                color: toned(fill, -0.08),
                width: 0.02 * p.high,
                cap: "round",
              }),
            )),
      ]);
    });
  return els.length === 0
    ? []
    : [group({ key: far ? "platesFar" : "plates" }, els)];
}

/** Two pairs of spikes near the tail's end, held out to the sides and back. */
function spikesOf(
  b: DinosaurBuild,
  r: Frame,
): { far: boolean; from: Vec; tip: Vec; i: number }[] {
  if (b.q.spikes === 0) {
    return [];
  }
  const long = b.q.spikes * LENGTH;
  return [0.06, 0.17].flatMap((t, i) => {
    const x = t * r.hipAt;
    const k = Math.floor(x);
    const at = lerp2(r.line[k]!, r.line[k + 1]!, x - k);
    const a = r.line[k]!;
    const c = r.line[k + 2]!;
    const back = libm.atan2(a[1] - c[1], a[0] - c[0]) / RAD;
    return [true, false].map((far) => ({
      far,
      i,
      from: at,
      tip: add(
        at,
        turn([long * (far ? 0.92 : 1), 0], back - (far ? 48 : 30) + 6 * i),
      ),
    }));
  });
}

function drawSpikes(
  b: DinosaurBuild,
  r: Frame,
  far: boolean,
  { color = b.colors.horn, core = 1 }: Core = {},
): Element[] {
  const tones = tonesOf(color);
  const els = spikesOf(b, r)
    .filter((s) => s.far === far)
    .map((s) =>
      polygon(
        horn(
          s.from,
          lerp2(s.from, s.tip, core),
          0.17 * b.q.spikes * LENGTH * (core < 1 ? 0.8 : 1),
          0.03,
        ),
        {
          key: `spike${s.i}`,
          ...painted(b.outline)(far ? tones.shade : tones.base),
        },
      ),
    );
  return els.length === 0
    ? []
    : [group({ key: far ? "spikesFar" : "spikes" }, els)];
}

// ----- The skeleton drawn ---------------------------------------------------------

/** A long bone: a shaft with a knob at each end. */
function longBone(
  key: string,
  a: Vec,
  c: Vec,
  w: number,
  fill: string,
): Element {
  const line = Array.from({ length: 9 }, (_, i) => lerp2(a, c, i / 8));
  return path(
    P.smooth(
      ribbon(line, [
        0.9 * w,
        1.9 * w,
        1.25 * w,
        w,
        0.95 * w,
        w,
        1.2 * w,
        1.8 * w,
        0.9 * w,
      ]),
      true,
    ),
    { key, fill, stroke: null },
  );
}

/**
 * How many bones are drawn in the neck, the back and the tail: those
 * counted in Brachiosaurus's kin's neck, in Stegosaurus's neck and back,
 * and near those in Triceratops's tail; the rest are judged.
 */
const VERTEBRAE: Readonly<
  Record<DinosaurForm, { neck: number; back: number; tail: number }>
> = {
  theropod: { neck: 10, back: 13, tail: 38 },
  sauropod: { neck: 13, back: 12, tail: 45 },
  ceratopsian: { neck: 9, back: 12, tail: 45 },
  stegosaur: { neck: 13, back: 14, tail: 45 },
};

/** The point at a step, or part of one, of the backbone. */
function onLine(line: readonly Vec[], x: number): Vec {
  const k = clamp(Math.floor(x), 0, line.length - 2);
  return lerp2(line[k]!, line[k + 1]!, x - k);
}

/**
 * How long each vertebra is, in mm, back from the skull, where they were
 * measured: Stegosaurus's, by Maidment and others. The first of the neck
 * and the last of the back, which they give no length for, are judged.
 */
const VERTEBRA_LENGTHS: Readonly<
  Partial<
    Record<
      DinosaurForm,
      { readonly neck: readonly number[]; readonly back: readonly number[] }
    >
  >
> = {
  stegosaur: {
    neck: [40, 68, 66, 71, 77, 80, 80, 76, 86, 84, 72, 100, 93],
    back: [68, 80, 90, 90, 87, 93, 93, 92, 87, 81, 80, 82, 68, 68],
  },
};

/** Where each of `count` bones ends, from 0 to 1: by its length, or evenly. */
function ends(count: number, lengths?: readonly number[]): number[] {
  const each = lengths ?? Array.from({ length: count }, () => 1);
  const total = each.reduce((s, v) => s + v, 0);
  let run = 0;
  return [0, ...each.map((v) => (run += v) / total)];
}

function drawBones(b: DinosaurBuild, solved: Frame): Element {
  // The skull lies inside the head, and its horns inside their sheaths.
  const r: Frame = {
    ...solved,
    head: {
      ...solved.head,
      at: inHead(solved, [0.035, 0.0]),
      k: 0.92 * solved.head.k,
    },
  };
  const near = tonesOf(BONE);
  const R = r.R;
  const n = r.line.length;
  const limb = (l: Leg): Element => {
    const fore = l.key.startsWith("legFront");
    const fill = l.key.endsWith("Far") ? near.shade : near.base;
    const w = (onTwo(b) ? 0.3 : 0.34) * R * (fore ? 0.8 : 1);
    const long = b.q.metatarsus * LENGTH;
    const at = (x: number, y: number): Vec => [
      l.ball[0] + x,
      l.ball[1] + (l.down ? y - l.ball[1] : 0.3 * y - 0.35 * x),
    ];
    const toes = onTwo(b)
      ? [
          longBone("toe", l.ball, at(0.95 * long, 0.12 * R), 0.4 * w, fill),
          ...(b.sickle
            ? [
                polygon(
                  horn(
                    at(0.26 * long, l.ball[1] + 0.3 * long),
                    at(0.64 * long, l.ball[1] + 0.2 * long),
                    0.26 * R,
                    0.42,
                  ),
                  { key: "sickleClaw", fill, stroke: null },
                ),
              ]
            : []),
        ]
      : [longBone("toe", l.ball, at(0.5 * R, 0.1 * R), 0.5 * w, fill)];
    return limbGroup(l.key, [
      ...toes,
      longBone(
        fore ? "metacarpals" : "metatarsals",
        l.ankle,
        l.ball,
        0.75 * w,
        fill,
      ),
      longBone(fore ? "radius" : "tibia", l.joint, l.ankle, 0.8 * w, fill),
      longBone(fore ? "humerus" : "femur", l.root, l.joint, w, fill),
    ]);
  };
  const arm = (a: Arm): Element => {
    const fill = a.key === "armFar" ? near.shade : near.base;
    const w = 0.16 * b.q.humerus * LENGTH;
    return limbGroup(a.key, [
      longBone("metacarpals", a.wrist, a.tip, 0.6 * w, fill),
      longBone("radius", a.elbow, a.wrist, 0.75 * w, fill),
      longBone("humerus", a.root, a.elbow, w, fill),
    ]);
  };
  // The vertebrae, one to each, shorter to the tail's end.
  const beads: Element[] = [];
  const count = VERTEBRAE[b.form];
  const bead = (key: string, from: number, to: number): void => {
    const mid = (from + to) / 2;
    const p = onLine(r.line, mid);
    const [p0, p1] = [onLine(r.line, from), onLine(r.line, to)];
    const a = libm.atan2(p1[1] - p0[1], p1[0] - p0[0]) / RAD;
    const d = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const [up] = fleshAt(b, r, mid);
    const h = clamp(0.42 * up, 0.003 * LENGTH, 0.085 * r.D);
    beads.push(
      group({ key, at: p, rotate: a }, [
        polygon(
          [
            [-0.22 * d, 0.5 * h],
            [0.3 * d, 0.5 * h],
            [0.06 * d, 0.84 * up],
            [-0.3 * d, 0.84 * up],
          ],
          { key: "spine", fill: near.shade, stroke: null },
        ),
        ellipse(0.46 * d, h, { key: "centrum", fill: near.base, stroke: null }),
      ]),
    );
  };
  const tailAt = (i: number): number =>
    r.hipAt * libm.pow(1 - i / count.tail, 1.35);
  for (let i = count.tail - 1; i >= 0; i--) {
    bead(`tail${i}`, tailAt(i + 1), tailAt(i));
  }
  // The lists run back from the skull, and the line up to it.
  const { neck, back } = VERTEBRA_LENGTHS[b.form] ?? {};
  const row = (
    key: string,
    from: number,
    to: number,
    at: readonly number[],
  ): void => {
    for (let i = at.length - 2; i >= 0; i--) {
      bead(`${key}${i}`, lerp(to, from, at[i + 1]!), lerp(to, from, at[i]!));
    }
  };
  row("back", r.hipAt, r.shoulderAt, ends(count.back, back));
  row("neck", r.shoulderAt, n - 1, ends(count.neck, neck));
  const ribs: Element[] = [];
  const COUNT = 11;
  for (let i = 0; i < COUNT; i++) {
    const x = lerp(r.hipAt + 3, r.shoulderAt - 0.5, i / (COUNT - 1));
    const k = Math.floor(x);
    const p = lerp2(r.line[k]!, r.line[k + 1]!, x - k);
    const [, low] = fleshAt(b, r, x);
    const long =
      low * lerp(0.6, 0.86, libm.sin((Math.PI * (i + 1)) / (COUNT + 1)));
    ribs.push(
      curve(
        [
          p,
          add(p, [-0.1 * long, -0.35 * long]),
          add(p, [-0.16 * long, -0.75 * long]),
          add(p, [-0.1 * long, -long]),
        ],
        { key: `rib${i}`, color: near.lit, width: 0.028 * r.D, cap: "round" },
      ),
    );
  }
  const s = SKULLS[b.skull];
  // The pubis points forward in a saurischian's hips, and back along the
  // ischium in an ornithischian's, and in a bird's and its nearest kin.
  const backward = !onTwo(b) && b.form !== "sauropod" ? true : b.feathers;
  const H = r.D * 0.5;
  const hips = group({ key: "pelvis" }, [
    longBone(
      "ischium",
      r.hip,
      add(r.hip, turn([0.95 * H, 0], 205)),
      0.1 * H,
      near.shade,
    ),
    longBone(
      "pubis",
      r.hip,
      add(r.hip, turn([(backward ? 0.8 : 1.1) * H, 0], backward ? 219 : 292)),
      0.13 * H,
      near.base,
    ),
    path(
      P.smooth(
        [
          add(r.hip, [-0.95 * H, 0.3 * H]),
          add(r.hip, [-0.4 * H, 0.52 * H]),
          add(r.hip, [0.4 * H, 0.52 * H]),
          add(r.hip, [0.95 * H, 0.24 * H]),
          add(r.hip, [0.5 * H, 0.06 * H]),
          add(r.hip, [0, -0.06 * H]),
          add(r.hip, [-0.5 * H, 0.06 * H]),
        ],
        true,
      ),
      { key: "ilium", fill: near.base, stroke: null },
    ),
  ]);
  const blade = longBone(
    "scapula",
    r.glenoid,
    add(r.glenoid, [-0.5 * r.D, 0.46 * r.D]),
    0.1 * r.D,
    near.base,
  );
  const hp = (v: Vec): Vec => inHead(r, v);
  const hollow = mix(BONE, DARK, 0.72);
  const skull = group({ key: "skull" }, [
    ...(b.skull === "horned"
      ? [
          path(P.smooth(FRILL.map(hp), true), {
            key: "frill",
            fill: near.shade,
            stroke: null,
          }),
        ]
      : []),
    path(
      P.smooth(
        s.jaw.map((v) => jawAt(b, r, v)),
        true,
      ),
      {
        key: "dentary",
        fill: near.shade,
        stroke: null,
      },
    ),
    ...teethOf(b, r),
    path(P.smooth(s.cranium.map(hp), true), {
      key: "cranium",
      fill: near.base,
      stroke: null,
    }),
    ...s.openings.map(([c, rx, ry, a], i) =>
      ellipse(rx * r.head.k * 0.9, ry * r.head.k * 0.9, {
        key: i === 0 ? "orbit" : `opening${i}`,
        at: hp(c),
        rotate: r.head.look + a,
        fill: hollow,
        stroke: null,
      }),
    ),
    ...hornsOf(b, r).map((h) =>
      polygon(h.pts, { key: h.key, fill: near.lit, stroke: null }),
    ),
  ]);
  const isFar = (k: string): boolean => k.endsWith("Far");
  // The plates and spikes are bone too, set in the skin.
  const set = (far: boolean): Element[] => [
    ...drawPlates(b, r, far, { color: BONE, core: 0.86 }),
    ...drawSpikes(b, r, far, { color: BONE, core: 0.66 }),
  ];
  return group({ key: "bones" }, [
    ...set(true),
    ...set(false),
    ...r.legs.filter((l) => isFar(l.key)).map(limb),
    ...r.arms.filter((a) => isFar(a.key)).map(arm),
    group({ key: "ribs" }, ribs),
    group({ key: "vertebrae" }, beads),
    hips,
    blade,
    ...r.legs.filter((l) => !isFar(l.key)).map(limb),
    ...r.arms.filter((a) => !isFar(a.key)).map(arm),
    skull,
  ]);
}

// ----- The drawing -------------------------------------------------------------------

/** The edge of the body, its feathers standing off it where it has them. */
function coated(
  b: DinosaurBuild,
  r: Frame,
  pts: readonly Vec[],
  side: 1 | -1,
  seed: number,
): Vec[] {
  return b.feathers
    ? frayed(pts, side, {
        long: 0.05 * r.D,
        every: 0.07 * r.D,
        lean: -3,
        seed,
      })
    : [...pts];
}

function drawFlesh(b: DinosaurBuild, r: Frame): Element[] {
  const c = b.colors;
  const skin = tonesOf(c.skin);
  const { top, low } = edgesOf(b, r);
  const n = r.line.length - 1;
  const cut = (from: number, to: number, seed: number): Vec[] => [
    ...coated(b, r, top.slice(from, to + 1), 1, seed),
    ...coated(b, r, low.slice(from, to + 1), -1, seed + 4).reverse(),
  ];
  const part = (key: string, from: number, to: number, seed: number): Element =>
    path(
      b.feathers
        ? P.polyline(cut(from, to, seed), true)
        : P.polyline(cut(from, to, seed), true),
      { key, fill: skin.base, stroke: null },
    );
  const whole = P.polyline([...top, ...[...low].reverse()], true);
  const marks: Element[] = [];
  if (c.belly !== null) {
    // A paler underside, deepest under the trunk and run out to nothing
    // along the tail and up the throat.
    const fill = tonesOf(c.belly).base;
    const from = Math.round(0.35 * r.hipAt);
    // A frill lies over the throat, so the pale runs no farther than it.
    const rows = low.slice(
      from,
      b.skull === "horned" ? r.shoulderAt + 2 : undefined,
    );
    const edge = rows.map((p, i): Vec => {
      const j = from + i;
      const t = i / (rows.length - 1);
      const k = 0.36 * libm.sin(Math.PI * clamp(t * 0.94 + 0.03));
      return lerp2(p, r.line[j]!, k * (1 + 0));
    });
    marks.push(
      polygon([...rows, ...edge.reverse()], {
        key: "belly",
        fill,
        stroke: null,
      }),
    );
  }
  if (b.markings === "bands") {
    const bands: Element[] = [];
    const every = 4;
    for (let i = 5; i < n - 4; i += every) {
      const t = i / n;
      const reach =
        lerp(0.9, 0.5, t) * (i % (2 * every) === 5 % (2 * every) ? 1 : 0.72);
      const tip = lerp2(top[i]!, low[i]!, 0.62 * reach);
      const w = 1.15;
      bands.push(
        path(
          P.smooth(
            [
              lerp2(top[i]!, top[i - 1]!, w),
              lerp2(top[i]!, r.line[i]!, -0.2),
              lerp2(top[i]!, top[i + 1]!, w),
              lerp2(
                lerp2(top[i]!, tip, 0.55),
                lerp2(top[i + 1]!, low[i + 1]!, 0.3),
                0.4,
              ),
              tip,
              lerp2(
                lerp2(top[i]!, tip, 0.55),
                lerp2(top[i - 1]!, low[i - 1]!, 0.3),
                0.4,
              ),
            ],
            true,
          ),
          { key: `band${i}`, fill: c.accent, stroke: null },
        ),
      );
    }
    marks.push(group({ key: "pattern" }, bands));
  }
  return [
    part("tail", 0, r.hipAt + 1, 1),
    part("neck", r.shoulderAt - 1, n, 2),
    part("body", r.hipAt - 1, r.shoulderAt + 1, 3),
    ...(marks.length === 0 ? [] : [group({ key: "coat", clip: whole }, marks)]),
    ...(b.outline === undefined
      ? []
      : [
          curve(top, {
            key: "backEdge",
            color: b.outline,
            width: 0,
            pen: 0.016,
          }),
          curve(low, {
            key: "bellyEdge",
            color: b.outline,
            width: 0,
            pen: 0.016,
          }),
        ]),
  ];
}

/** A fan of feathers at the tail's end, as the raptors' kin had. */
function tailFan(b: DinosaurBuild, r: Frame): Element[] {
  if (!b.feathers) {
    return [];
  }
  const tones = tonesOf(b.colors.feather);
  const els: Element[] = [];
  const long = 0.085 * LENGTH;
  for (const [j, side] of ([-1, 1] as const).entries()) {
    for (let i = 0; i < 9; i++) {
      const at = r.line[Math.round(i * 1.5)]!;
      const next = r.line[Math.round(i * 1.5) + 1]!;
      const back = libm.atan2(at[1] - next[1], at[0] - next[0]) / RAD;
      const a = back + side * lerp(3, 26, i / 8);
      const line = bend(at, a, a - side * 10, long * lerp(1, 0.7, i / 8), {
        n: 5,
      });
      els.push(
        path(
          P.smooth(
            ribbon(line, [0.07 * long, 0.16 * long, 0.14 * long, 0.03 * long]),
            true,
          ),
          {
            key: `vane${j}${i}`,
            fill: i % 2 === 0 ? tones.base : tones.shade,
            stroke: null,
          },
        ),
      );
    }
  }
  return [group({ key: "tailFan" }, els.reverse())];
}

/**
 * The colors of the flesh the skeleton is seen in: its own, dark, so the
 * bone stands out of it on any page, and near one another, so its marks
 * stay behind the bones.
 */
function dimmed(c: DinosaurBuild["colors"]): DinosaurBuild["colors"] {
  const flesh = mix(c.skin, FLESH, 0.62);
  const near = (v: string): string => mix(flesh, v, 0.1);
  return {
    ...c,
    skin: flesh,
    belly: c.belly === null ? null : near(c.belly),
    accent: near(c.accent),
    plate: near(c.plate),
    horn: near(c.horn),
    feather: near(c.feather),
    iris: flesh,
  };
}

export function drawDinosaur(
  given: DinosaurBuild,
  rootKey = "dinosaur",
): Element[] {
  const b = given.bones ? { ...given, colors: dimmed(given.colors) } : given;
  const r = solve(b);
  const skin: Tones = tonesOf(b.colors.skin);
  const claw = tonesOf(b.colors.horn);
  const isFar = (k: string): boolean => k.endsWith("Far");
  const far: LegLook = { skin: skin.shade, claw: claw.shade };
  const near: LegLook = { skin: skin.base, claw: claw.base };
  const flesh: Element[] = [
    ...drawPlates(b, r, true),
    ...drawSpikes(b, r, true),
    ...r.legs.filter((l) => isFar(l.key)).map((l) => drawLeg(b, r, l, far)),
    ...r.arms.filter((a) => isFar(a.key)).map((a) => drawArm(b, r, a, far)),
    ...tailFan(b, r),
    ...drawPlates(b, r, false),
    ...drawFlesh(b, r),
    ...drawSpikes(b, r, false),
    ...r.legs.filter((l) => !isFar(l.key)).map((l) => drawLeg(b, r, l, near)),
    ...r.arms.filter((a) => !isFar(a.key)).map((a) => drawArm(b, r, a, near)),
    drawHead(b, r),
  ];
  const out: Element[] = b.bones
    ? [group({ key: "flesh" }, flesh), drawBones(b, r)]
    : flesh;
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
  turned: NonNullable<DinosaurBuild["turn"]>,
  x: number,
): number {
  return (
    (x - turned.about) * turned.squash +
    turned.about +
    turned.shift * turned.squash
  );
}

// ----- Anchors, measures and the box ----------------------------------------------

export function dinosaurAnchors(b: DinosaurBuild): Record<string, Vec> {
  const r = solve(b);
  const s = SKULLS[b.skull];
  const { top, low } = edgesOf(b, r);
  const mid = Math.round((r.hipAt + r.shoulderAt) / 2);
  const under = Math.round(lerp(r.hipAt, r.shoulderAt, onTwo(b) ? 0.46 : 0.4));
  // Where plates stand over the neck, on the slim part ahead of the chest.
  const plated = b.plates > 0;
  const neckMid = Math.round(
    lerp(r.shoulderAt, r.line.length - 1, plated ? 0.82 : 0.5),
  );
  const leg = (k: Foot): Leg | undefined => r.legs.find((l) => l.key === k);
  const back = leg("legBack")!;
  const front = leg("legFront");
  const lips = s.lips;
  const out: Record<string, Vec> = {
    head: inHead(r, s.cranium[3]!),
    eye: inHead(r, s.eye),
    mouth: inHead(r, lerp2(lips.at(-1)!, lips.at(-2)!, 0.25)),
    nose: inHead(r, s.nostril),
    neck: lerp2(top[neckMid]!, low[neckMid]!, plated ? 0.6 : 0.5),
    back: top[mid]!,
    // Between the legs, or the leg and the arm, where it is seen.
    belly: lerp2(low[under]!, top[under]!, 0.08),
    hip: back.root,
    tail: r.line[Math.round(0.5 * r.hipAt)]!,
    tailTip: r.line[0]!,
    foot: [back.ball[0], back.ball[1]],
  };
  if (front !== undefined) {
    out.hand = front.ball;
  }
  const arm = r.arms.find((a) => a.key === "arm");
  if (arm !== undefined) {
    out.hand = arm.tip;
    out.arm = arm.elbow;
  }
  const brow = hornsOf(b, r).find((h) => h.key === "browHorn");
  if (brow !== undefined) {
    out.horn = brow.tip;
    out.frill = inHead(r, [-0.28, 0.3]);
  }
  const plates = platesOf(b, r);
  if (plates.length > 0) {
    const great = plates.reduce((a, c) => (!c.far && c.high > a.high ? c : a));
    out.plate = add(great.base, turn([0.6 * great.high, 0], great.up));
  }
  const spike = spikesOf(b, r).find((x) => !x.far);
  if (spike !== undefined) {
    out.spikes = lerp2(spike.from, spike.tip, 0.7);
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

/** How deep the neck is at its root, its middle and the skull, and the head's back. */
export function dinosaurNeck(b: DinosaurBuild): {
  neck: readonly number[];
  nape: number;
  skull: number;
} {
  const r = solve(b);
  const last = r.line.length - 1;
  const deep = (i: number): number => {
    const [up, low] = fleshAt(b, r, i);
    return up + low;
  };
  const s = SKULLS[b.skull];
  const back = [
    ...s.cranium,
    ...s.jaw,
    ...(b.skull === "horned" ? FRILL : []),
  ].filter((v) => v[0] < 0.4);
  const ys = back.map((v) => v[1]);
  return {
    neck: [deep(r.shoulderAt), deep(Math.round((r.shoulderAt + last) / 2))],
    nape: deep(last),
    skull: (Math.max(...ys) - Math.min(...ys)) * r.head.k,
  };
}

/** What the drawing measures, as a species' skeleton gives them. */
export function dinosaurMeasures(b: DinosaurBuild): Record<string, number> {
  const r = solve(b);
  const { top } = edgesOf(b, r);
  return {
    hip: r.hip[1] / LENGTH,
    shoulder: r.glenoid[1] / LENGTH,
    head: r.head.at[1] / LENGTH,
    back:
      Math.max(...top.slice(r.hipAt, r.shoulderAt).map((p) => p[1])) / LENGTH,
    tailTip: r.line[0]![1] / LENGTH,
    feet: Math.min(
      ...r.legs.filter((l) => l.down).map((l) => l.ball[1] - sole(b)),
    ),
  };
}

/** Each foot of a stride: whether it is down, and where, for tests. */
export function dinosaurFeet(
  b: DinosaurBuild,
): Record<string, { x: number; y: number; down: boolean }> {
  const r = solve(b);
  return Object.fromEntries(
    r.legs.map((l) => [
      l.key,
      {
        x: l.ball[0] - r.hip[0],
        y: l.ball[1] - sole(b),
        down: l.down,
      },
    ]),
  );
}

function reach(b: DinosaurBuild): Vec[] {
  const r = solve(b);
  const { top, low } = edgesOf(b, r);
  const pts: Vec[] = [...top, ...low];
  const s = SKULLS[b.skull];
  pts.push(
    ...s.cranium.map((v) => inHead(r, v)),
    ...s.jaw.map((v) => jawAt(b, r, v)),
  );
  if (b.skull === "horned") {
    pts.push(...FRILL.map((v) => inHead(r, scaled(v, 1.1))));
  }
  for (const h of hornsOf(b, r)) {
    pts.push(...h.pts);
  }
  for (const l of r.legs) {
    const w = 0.9 * r.R;
    pts.push([l.ball[0] - w, 0], [l.ball[0] + w, l.ball[1]]);
    if (onTwo(b)) {
      pts.push([l.ball[0] + 1.3 * b.q.metatarsus * LENGTH, l.ball[1]]);
    }
    pts.push(
      add(l.joint, [w, 0]),
      add(l.joint, [-w, 0]),
      add(l.ankle, [-0.5 * w, 0]),
    );
  }
  for (const a of r.arms) {
    const w = b.feathers ? 1.8 * b.q.radius * LENGTH : 0.35 * b.q.hand * LENGTH;
    pts.push(
      add(a.tip, [w * 0.6, 0]),
      add(a.tip, [0, -w * 0.6]),
      add(a.elbow, [-w * 0.6, -w * 0.6]),
    );
  }
  for (const p of platesOf(b, r)) {
    pts.push(...plateShape(p));
  }
  for (const k of spikesOf(b, r)) {
    pts.push(k.tip);
  }
  if (b.feathers) {
    const t = r.line[0]!;
    pts.push(
      add(t, [-0.09 * LENGTH, 0.04 * LENGTH]),
      add(t, [-0.09 * LENGTH, -0.04 * LENGTH]),
    );
  }
  return pts;
}

/** The layout box: what it draws, held still through a stride and a bite. */
export function dinosaurBounds(
  b: DinosaurBuild,
): readonly [number, number, number, number] {
  const pts: Vec[] = [];
  const base = { ...b, facing: "right" as const };
  for (const ph of b.stride === 0 && !b.state.walking
    ? [0]
    : [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
    pts.push(...reach({ ...base, stride: b.stride === 0 ? 0 : 1 + ph }));
    if (b.state.walking) {
      pts.push(...reach({ ...base, stride: 1 + ph }));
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

/** The parts not on this animal, or drawn at other moments, each with why. */
function absentOf(b: DinosaurBuild): Record<string, string> {
  const out: Record<string, string> = {};
  if (b.state.mouth <= 0.04) {
    out["teeth"] =
      `its mouth is shut over its teeth: they show as "mouth" opens, from 0 to 1`;
  }
  if (!b.bones) {
    for (const k of [
      "bones",
      "skull",
      "vertebrae",
      "ribs",
      "pelvis",
      "femur",
      "tibia",
      "humerus",
      "scapula",
    ]) {
      out[k] = `the skeleton is inside: "bones": true shows it`;
    }
  } else {
    out["eye"] =
      `"bones": true shows the skull, and the opening the eye lay in`;
  }
  if (onTwo(b)) {
    out["legFront"] =
      `a theropod walks on two legs, its arms free: name "arm" or "hand"`;
  } else {
    out["arm"] = `this one walks on its arms: name "legFront"`;
  }
  if (b.skull !== "horned") {
    for (const k of ["frill", "horns", "browHorn", "noseHorn"]) {
      out[k] = `only a horned skull has one: "skull": "horned"`;
    }
  }
  if (b.plates === 0) {
    out["plates"] = `this one has no plates: give "plates", how many`;
  }
  if (b.q.spikes === 0) {
    out["spikes"] = `this one has no spikes: give "spikes" in proportions`;
  }
  if (!b.feathers) {
    out["wing"] = `this one has no feathers: "feathers": "wings"`;
    out["tailFan"] = out["wing"];
  }
  if (!b.sickle) {
    out["sickleClaw"] = `this one has no sickle claw: "sickle": true`;
  }
  return out;
}

// ----- Props ------------------------------------------------------------------------

interface Defaults {
  readonly q: DinosaurProportions;
  readonly posture: DinosaurPosture;
  readonly skull: DinosaurSkull;
  readonly fingers: number;
  readonly toes: number;
  readonly walks: { lag: number; down: number };
  readonly color: string;
}

const DEFAULTS: Readonly<Record<DinosaurForm, Defaults>> = {
  theropod: {
    q: {
      head: 0.114,
      neck: 0.1,
      trunk: 0.226,
      tail: 0.56,
      depth: 0.15,
      femur: 0.107,
      tibia: 0.095,
      metatarsus: 0.056,
      humerus: 0.032,
      radius: 0.018,
      hand: 0.03,
      limbs: 0.032,
      neckDepth: 1,
      tailDepth: 1,
      horns: 0,
      plates: 0,
      spikes: 0,
    },
    posture: {
      trunk: 8,
      neck: 46,
      nape: 12,
      head: -6,
      tail: 4,
      tailTip: 2,
      legs: 0.92,
    },
    skull: "deep",
    fingers: 2,
    toes: 3,
    walks: { lag: 0, down: 0.64 },
    color: "#7c6a4e",
  },
  sauropod: {
    q: {
      head: 0.032,
      neck: 0.35,
      trunk: 0.24,
      tail: 0.35,
      depth: 0.17,
      femur: 0.092,
      tibia: 0.055,
      metatarsus: 0.012,
      humerus: 0.098,
      radius: 0.062,
      hand: 0.03,
      limbs: 0.026,
      neckDepth: 1,
      tailDepth: 1,
      horns: 0,
      plates: 0,
      spikes: 0,
    },
    posture: {
      trunk: 0,
      neck: 58,
      nape: 52,
      head: -14,
      tail: -6,
      tailTip: 4,
      legs: 0.985,
    },
    skull: "arched",
    fingers: 5,
    toes: 3,
    walks: { lag: 0.27, down: 0.79 },
    color: "#8a8471",
  },
  ceratopsian: {
    q: {
      head: 0.29,
      neck: 0.07,
      trunk: 0.32,
      tail: 0.38,
      depth: 0.21,
      femur: 0.129,
      tibia: 0.085,
      metatarsus: 0.024,
      humerus: 0.09,
      radius: 0.058,
      hand: 0.026,
      limbs: 0.043,
      neckDepth: 1,
      tailDepth: 1,
      horns: 0.12,
      plates: 0,
      spikes: 0,
    },
    posture: {
      trunk: 0,
      neck: 0,
      nape: -8,
      head: -22,
      tail: -10,
      tailTip: 2,
      legs: 0.95,
    },
    skull: "horned",
    fingers: 3,
    toes: 4,
    walks: { lag: 0.3, down: 0.66 },
    color: "#8b7257",
  },
  stegosaur: {
    q: {
      head: 0.07,
      neck: 0.164,
      trunk: 0.235,
      tail: 0.531,
      depth: 0.2,
      femur: 0.15,
      tibia: 0.086,
      metatarsus: 0.017,
      humerus: 0.078,
      radius: 0.054,
      hand: 0.022,
      limbs: 0.038,
      neckDepth: 1,
      tailDepth: 1,
      horns: 0,
      plates: 0.135,
      spikes: 0.1,
    },
    posture: {
      trunk: 0,
      neck: -60,
      nape: 12,
      head: -8,
      tail: 4,
      tailTip: 2,
      legs: 0.97,
    },
    skull: "beaked",
    fingers: 2,
    toes: 3,
    walks: { lag: 0.3, down: 0.68 },
    color: "#6f7350",
  },
};

const share = (lo: number, hi: number) => z.number().min(lo).max(hi).optional();
const angle = (lo: number, hi: number) => z.number().min(lo).max(hi).optional();

const proportions = z
  .object({
    head: share(0.01, 0.4),
    neck: share(0.02, 0.6),
    trunk: share(0.08, 0.5),
    tail: share(0.1, 0.75),
    depth: share(0.04, 0.35),
    femur: share(0.03, 0.3),
    tibia: share(0.02, 0.3),
    metatarsus: share(0.005, 0.15),
    humerus: share(0.01, 0.25),
    radius: share(0.008, 0.25),
    hand: share(0.008, 0.2),
    limbs: share(0.006, 0.08),
    neckDepth: share(0.3, 2.5),
    tailDepth: share(0.3, 2),
    horns: share(0, 0.3),
    plates: share(0, 0.3),
    spikes: share(0, 0.3),
  })
  .prefault({});

const posture = z
  .object({
    trunk: angle(-20, 60),
    neck: angle(-60, 100),
    nape: angle(-60, 100),
    head: angle(-80, 60),
    tail: angle(-40, 50),
    tailTip: angle(-60, 70),
    legs: angle(0.6, 1),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(DINOSAUR_FORMS).default("theropod"),
  skull: z.enum(DINOSAUR_SKULLS).optional(),
  proportions,
  posture,
  fingers: z.number().int().min(1).max(5).optional(),
  toes: z.number().int().min(2).max(5).optional(),
  /** The second toe held up, with a great curved claw. */
  sickle: z.boolean().default(false),
  feathers: z.enum(DINOSAUR_FEATHERS).default("none"),
  /** How many plates stand along the back. */
  plates: z.number().int().min(0).max(24).optional(),
  markings: z.enum(DINOSAUR_MARKINGS).default("none"),
  walks: z
    .object({
      lag: z.number().min(0).max(0.5),
      down: z.number().min(0.5).max(0.85),
    })
    .optional(),
  color: z.string().optional(),
  belly: z.union([z.string(), z.boolean()]).default(true),
  accent: z.string().optional(),
  plateColor: z.string().optional(),
  hornColor: z.string().optional(),
  featherColor: z.string().optional(),
  iris: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  stride: z.number().default(0),
  mouth: z.number().min(0).max(1).optional(),
  eyes: z.number().min(0).max(1).default(1),
  bones: z.boolean().default(false),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

function refuse(p: Props): void {
  const moods = Object.keys(dinosaurMoods(p.form));
  if (!moods.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, moods)}; a Dinosaur's moods are ${moods.join(", ")}`,
      "mood",
    );
  }
  if (p.stride < 0) {
    throw new RenderError(`"stride" counts from 0, not ${p.stride}`, "stride");
  }
  if (p.form !== "theropod") {
    for (const [k, given] of [
      ["sickle", p.sickle],
      ["feathers", p.feathers !== "none"],
    ] as const) {
      if (given) {
        throw new RenderError(
          `"${k}" is drawn on a theropod, whose hands are off the ground, and this is a ${p.form}: give "form": "theropod", or leave "${k}" out`,
          k,
        );
      }
    }
  } else if (p.fingers !== undefined && p.fingers > 3) {
    throw new RenderError(
      `a theropod's hand is drawn with 1 to 3 fingers, not ${p.fingers}`,
      "fingers",
    );
  }
  const skull = p.skull ?? DEFAULTS[p.form].skull;
  if (p.proportions.horns !== undefined && skull !== "horned") {
    throw new RenderError(
      `"horns" are the brow horns of a horned skull, and this one is ${skull}: give "skull": "horned", or leave them out`,
      "proportions",
    );
  }
}

function buildOf(p: Props): DinosaurBuild {
  refuse(p);
  const d = DEFAULTS[p.form];
  const pick = <T extends object>(base: T, given: object): T =>
    Object.fromEntries(
      Object.entries(base).map(([k, v]) => [
        k,
        (given as Record<string, unknown>)[k] ?? v,
      ]),
    ) as T;
  const raw = pick(d.q, p.proportions);
  // The four lengths along the back make up the whole.
  const skull = p.skull ?? d.skull;
  const lies = raw.head * REACH[skull] + raw.neck + raw.trunk + raw.tail;
  const q: DinosaurProportions = {
    ...raw,
    head: raw.head / lies,
    neck: raw.neck / lies,
    trunk: raw.trunk / lies,
    tail: raw.tail / lies,
  };
  const skin = named(p.color ?? d.color, {});
  const mood = dinosaurMoods(p.form)[p.mood]!;
  return {
    form: p.form,
    skull,
    q,
    posture: pick(d.posture, p.posture),
    fingers: p.fingers ?? d.fingers,
    toes: p.toes ?? d.toes,
    sickle: p.sickle,
    feathers: p.feathers !== "none",
    plates: p.plates ?? (p.form === "stegosaur" ? 17 : 0),
    markings: p.markings,
    walks: p.walks ?? d.walks,
    colors: {
      skin,
      belly:
        p.belly === true
          ? mix(skin, "#f4ead6", 0.5)
          : p.belly === false
            ? null
            : named(p.belly, {}),
      accent:
        p.accent === undefined ? mix(skin, DARK, 0.4) : named(p.accent, {}),
      plate:
        p.plateColor === undefined
          ? mix(skin, "#b0653a", 0.55)
          : named(p.plateColor, {}),
      horn: p.hornColor === undefined ? "#cdbd9c" : named(p.hornColor, {}),
      feather:
        p.featherColor === undefined
          ? mix(skin, DARK, 0.45)
          : named(p.featherColor, {}),
      iris: p.iris === undefined ? "#c98f2e" : named(p.iris, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: { ...mood, mouth: p.mouth ?? mood.mouth, eyes: p.eyes },
    stride: p.stride,
    bones: p.bones,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): DinosaurBuild {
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
  const about = middle(dinosaurBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(dinosaurBounds(b)) },
  };
}

/** The build a species' props make, for its measures and tests. */
export function dinosaurBuild(given: Record<string, unknown>): DinosaurBuild {
  return buildOf(props.parse(given));
}

export const Dinosaur = component({
  describe:
    "A dinosaur in profile, built on its skeleton's lengths. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: theropod (on two legs, the tail held out to balance it, the arms free), sauropod (long neck and tail, on four columns), ceratopsian (horns, a frill and a beak) or stegosaur (plates along the back, spikes on the tail). Bones, and what skin and tracks were found, say its shape; its color, its flesh and much of how it moved are inferred, so say which. bones: true shows the skeleton inside it. mood: calm, alert, walking (held in mid-step), feeding (its mouth brought down toward the ground, or a sauropod's neck reached out to the leaves before it, lower than it stands) or defensive (a theropod's jaws open, a ceratopsian's horns lowered, a stegosaur's or sauropod's tail raised). stride counts strides of its walk: animate it from 0 to 3 for three. mouth opens the jaws and eyes the eyes, 0 to 1. skull: deep, slender, arched, low, beaked or horned. proportions, over the whole length: head, neck, trunk, tail, depth, femur, tibia, metatarsus, humerus, radius, hand, limbs, horns, plates (the tallest), spikes; neckDepth and tailDepth from 1. posture, in degrees above level: trunk (on two legs; on four the legs set it), neck, nape, head, tail, tailTip, and legs, how straight. fingers, toes; plates, how many; a theropod's sickle (a great claw held up) and feathers: wings; markings: bands; walks: {lag, down}, when a forefoot lands after the hind and how long a foot is down, shares of a stride. color, belly (false for none), accent, plateColor, hornColor, featherColor, iris. facing: right or left. Anchors: head, eye, mouth, nose, neck, back, belly, hip, tail, tailTip, foot, hand, arm, horn, frill, plate, spikes. Keyed parts: head, eye, nostril, mouth, teeth, beak, lowerJaw, horns, browHorn, noseHorn, frill, neck, body, belly, pattern, plates, spikes, tail, tailFan, arm, wing, hand, legFront, legBack (each with Far), thigh, shin, foot, sickleClaw; in bones, skull, vertebrae, ribs, scapula, pelvis, ilium, pubis, ischium, humerus, radius, femur, tibia, metatarsals.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawDinosaur(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => dinosaurAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => dinosaurBounds(buildOf(p)),
});
