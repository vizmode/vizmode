/**
 * The skeleton under every rig: bones that hang from one another and
 * turn at their joints, solved forward from joint angles, settled onto
 * the ground, and bent by inverse kinematics to reach a point.
 *
 * A bone is named for itself and turns at its root, the joint where it
 * hangs from its parent. Its rest angle is measured from its parent's
 * direction, counter-clockwise, and a pose is a set of offsets from
 * rest, one per joint, in degrees. A mirrored bone, the left one of a
 * symmetric pair, turns the other way, so one offset means the same to
 * both sides: out to its own side, or forward.
 *
 * Person, Quadruped, Avian and Rig all pose through here, so a joint,
 * a pose's amount, a reach and a stride mean the same thing on each.
 * Solving is deterministic and continuous: an offset that moves a
 * little moves the drawing a little, and a reach keeps the bend the
 * pose gave it, so an arm that reaches across the body does not flip
 * its elbow halfway.
 */

import type { Vec } from "./geometry.ts";
import { clamp } from "./kit.ts";
import * as libm from "./libm.ts";

/** A bone as declared. */
export interface Bone {
  readonly name: string;
  /** The bone it hangs from, or null for a root. */
  readonly parent: string | null;
  readonly length: number;
  /**
   * Degrees counter-clockwise from the parent's direction at rest; a
   * root's from +x.
   */
  readonly angle: number;
  /** Where along the parent it hangs: 0 the parent's root, 1 its end. */
  readonly along: number;
  /**
   * An offset from there in the parent's frame: along the parent, then
   * across to its left. A root's is where it starts.
   */
  readonly offset: Vec;
  /** Turns the other way: the left one of a symmetric pair. */
  readonly mirror: boolean;
  /** The range its offset is held to, in degrees, if any. */
  readonly min: number | null;
  readonly max: number | null;
  /** Its end stands on the ground when the rig is settled. */
  readonly foot: boolean;
}

/** A bone with every field at its default but those given. */
export function bone(
  name: string,
  parent: string | null,
  length: number,
  angle: number,
  more: Partial<Omit<Bone, "name" | "parent" | "length" | "angle">> = {},
): Bone {
  return {
    name,
    parent,
    length,
    angle,
    along: 1,
    offset: [0, 0],
    mirror: false,
    min: null,
    max: null,
    foot: false,
    ...more,
  };
}

/** A bone where the solve put it. */
export interface Placed {
  readonly root: Vec;
  readonly end: Vec;
  /** Its direction, degrees counter-clockwise from +x. */
  readonly angle: number;
  readonly length: number;
}

/**
 * A point a reach moves: the end of `bone`, bending the bones of
 * `chain`, from the one nearest the body.
 */
export interface Effector {
  readonly bone: string;
  readonly chain: readonly string[];
}

export interface Skeleton {
  /** Every bone, each after the one it hangs from. */
  readonly bones: readonly Bone[];
  /** Named points a reach moves, besides each bone's own end. */
  readonly effectors?: Readonly<Record<string, Effector>>;
}

/** A reach: where an effector goes, and the way its chain bends. */
export interface Reach {
  readonly to: Vec;
  /** How many bones bend, from the effector's up; 2 unless the plan says. */
  readonly bones?: number;
  /** 1 bends one way, -1 the other; by default the way the pose bends. */
  readonly bend?: 1 | -1;
}

/** How to solve a skeleton beyond its joints' offsets. */
export interface SolveOptions {
  /** Where the root bones start from. */
  readonly origin?: Vec;
  /**
   * Settles the rig so its lowest foot stands this high, the sole's
   * thickness `lift` above it, the root moving up or down to suit.
   */
  readonly ground?: { readonly y: number; readonly lift?: number };
  /**
   * Feet within this distance of the ground are drawn down to it by
   * bending their legs, softly, so a gait's planted feet stay planted
   * and a lifted one stays lifted.
   */
  readonly plant?: number;
  /** Lifts the whole rig after it is settled: a hop, a hover, flight. */
  readonly rise?: number;
  /** Effector or bone names, each moved to its point, in order. */
  readonly reach?: Readonly<Record<string, Reach>>;
}

/** A solved skeleton: every bone placed, and the offsets that placed it. */
export interface Solved {
  readonly bones: ReadonlyMap<string, Placed>;
  readonly offsets: Readonly<Record<string, number>>;
  /** Where the roots started, after settling. */
  readonly origin: Vec;
  /** Each reach whose point its effector could not get to. */
  readonly misses?: readonly Miss[];
}

/**
 * A reach that stops short of its point, in the skeleton's units. A
 * point beyond the chain's length straightens the chain toward it; one
 * nearer than it can fold, or past what its joints' ranges allow,
 * leaves the end as near as they let it come.
 */
export interface Miss {
  /** The reach's name: an effector ("handR") or a bone. */
  readonly name: string;
  /** The bone whose end reaches. */
  readonly bone: string;
  /** The bone the chain bends from, nearest the body. */
  readonly root: string;
  /** How far the end stops from the point. */
  readonly by: number;
  /** From the chain's root to the point. */
  readonly distance: number;
  /** The chain laid straight, from its root to the end. */
  readonly span: number;
  /** The fewest bones that would reach, when bending more would. */
  readonly more?: number;
}

/**
 * How far an end may stop from its point and still be on it: far below
 * a pixel, and above what the solvers leave (1e-6 for two bones, 1e-4
 * for a longer chain).
 */
const MISS_TOLERANCE = 1e-3;

// ----- Vectors ----------------------------------------------------------------

function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

function rotated(v: Vec, degrees: number): Vec {
  const a = (degrees * Math.PI) / 180;
  const c = libm.cos(a);
  const s = libm.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
}

function heading(from: Vec, to: Vec): number {
  return (libm.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
}

/** Degrees brought into (-180, 180]. */
export function wrapDegrees(a: number): number {
  let r = a % 360;
  if (r > 180) {
    r -= 360;
  } else if (r <= -180) {
    r += 360;
  }
  return r;
}

// ----- Solving forward --------------------------------------------------------

/** A bone's offset held to its range. */
function held(b: Bone, offset: number): number {
  return clamp(offset, b.min ?? -Infinity, b.max ?? Infinity);
}

/** Places every bone from its joints' offsets. */
export function forward(
  bones: readonly Bone[],
  offsets: Readonly<Record<string, number>>,
  origin: Vec = [0, 0],
): Map<string, Placed> {
  const out = new Map<string, Placed>();
  for (const b of bones) {
    const off = held(b, offsets[b.name] ?? 0);
    const local = b.angle + (b.mirror ? -off : off);
    let root: Vec;
    let angle: number;
    const p = b.parent === null ? undefined : out.get(b.parent);
    if (p === undefined) {
      root = add(origin, b.offset);
      angle = local;
    } else {
      const base: Vec = [
        p.root[0] + (p.end[0] - p.root[0]) * b.along,
        p.root[1] + (p.end[1] - p.root[1]) * b.along,
      ];
      root = add(base, rotated(b.offset, p.angle));
      angle = p.angle + local;
    }
    const end = add(root, rotated([b.length, 0], angle));
    out.set(b.name, { root, end, angle, length: b.length });
  }
  return out;
}

/** The offset that gives a bone this direction, its parent placed. */
function offsetFor(
  b: Bone,
  angle: number,
  placed: ReadonlyMap<string, Placed>,
): number {
  const parent = b.parent === null ? 0 : (placed.get(b.parent)?.angle ?? 0);
  const local = wrapDegrees(angle - parent - b.angle);
  return held(b, b.mirror ? -local : local);
}

// ----- Settling ---------------------------------------------------------------

/** How far the roots must move up for the lowest foot to meet the ground. */
function settleBy(
  bones: readonly Bone[],
  placed: ReadonlyMap<string, Placed>,
  ground: { readonly y: number; readonly lift?: number },
): number {
  let low = Infinity;
  for (const b of bones) {
    if (b.foot) {
      low = Math.min(low, placed.get(b.name)!.end[1]);
    }
  }
  return low === Infinity ? 0 : ground.y + (ground.lift ?? 0) - low;
}

// ----- Reaching ---------------------------------------------------------------

/**
 * Two-bone inverse kinematics: the joint between segments `a` and `b`
 * from `root` toward `target`, bending to the side `bend` (1 turning
 * the joint counter-clockwise of the line to the target, -1 the other
 * way). A target out of reach straightens the limb toward it.
 */
export function twoBone(
  root: Vec,
  target: Vec,
  a: number,
  b: number,
  bend: 1 | -1,
): { joint: Vec; end: Vec } {
  const dx = target[0] - root[0];
  const dy = target[1] - root[1];
  const far = Math.hypot(dx, dy);
  const d = Math.min(Math.max(far, Math.abs(a - b) + 1e-6), a + b - 1e-6);
  const ux = far < 1e-9 ? 0 : dx / far;
  const uy = far < 1e-9 ? -1 : dy / far;
  const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const angle = bend * libm.acos(cos);
  const c = libm.cos(angle);
  const s = libm.sin(angle);
  const joint: Vec = [
    root[0] + a * (ux * c - uy * s),
    root[1] + a * (ux * s + uy * c),
  ];
  const end: Vec = [root[0] + ux * d, root[1] + uy * d];
  return { joint, end };
}

/** The bones a reach bends: the named chain, or the bone and those above. */
function chainOf(
  skeleton: Skeleton,
  byName: ReadonlyMap<string, Bone>,
  name: string,
  count: number | undefined,
): { bone: string; chain: string[] } {
  const effector = skeleton.effectors?.[name];
  if (effector !== undefined && count === undefined) {
    return { bone: effector.bone, chain: [...effector.chain] };
  }
  const tip = effector?.bone ?? name;
  const chain: string[] = [];
  let at: Bone | undefined = byName.get(tip);
  const want = count ?? 2;
  while (at !== undefined && chain.length < want) {
    // A bone with no length is a decoration, a hand or an eye: it
    // rides along but bends nothing.
    if (at.length > 0) {
      chain.unshift(at.name);
    }
    at = at.parent === null ? undefined : byName.get(at.parent);
  }
  return { bone: tip, chain };
}

/**
 * The offsets that bring an effector to its point: two bones solved
 * exactly, keeping the side they bend to; one aimed; more by cyclic
 * coordinate descent, each joint turned in turn toward the point and
 * held to its range.
 */
function reachOne(
  skeleton: Skeleton,
  byName: ReadonlyMap<string, Bone>,
  offsets: Record<string, number>,
  origin: Vec,
  name: string,
  r: Reach,
): void {
  const { bone: tipName, chain } = chainOf(skeleton, byName, name, r.bones);
  if (chain.length === 0) {
    return;
  }
  let placed = forward(skeleton.bones, offsets, origin);
  const tipOf = (m: ReadonlyMap<string, Placed>): Vec => m.get(tipName)!.end;
  if (chain.length === 2 && tipName === chain[1]) {
    const [a, b] = [byName.get(chain[0]!)!, byName.get(tipName)!];
    const pa = placed.get(a.name)!;
    const pb = placed.get(b.name)!;
    // The first segment runs from a's root to b's, which need not be
    // a's end; the second is b itself.
    const lenA = Math.hypot(pb.root[0] - pa.root[0], pb.root[1] - pa.root[1]);
    const skew = lenA < 1e-9 ? 0 : heading(pa.root, pb.root) - pa.angle;
    const cross =
      (pb.end[0] - pa.root[0]) * (pb.root[1] - pa.root[1]) -
      (pb.end[1] - pa.root[1]) * (pb.root[0] - pa.root[0]);
    const bend: 1 | -1 =
      r.bend ??
      (Math.abs(cross) > 1e-9 ? (cross > 0 ? 1 : -1) : a.mirror ? -1 : 1);
    const { joint, end } = twoBone(pa.root, r.to, lenA, b.length, bend);
    offsets[a.name] = offsetFor(a, heading(pa.root, joint) - skew, placed);
    placed = forward(skeleton.bones, offsets, origin);
    offsets[b.name] = offsetFor(b, heading(joint, end), placed);
    return;
  }
  for (let pass = 0; pass < 24; pass++) {
    for (let i = chain.length - 1; i >= 0; i--) {
      const b = byName.get(chain[i]!)!;
      const at = placed.get(b.name)!.root;
      const tip = tipOf(placed);
      const turnBy = wrapDegrees(heading(at, r.to) - heading(at, tip));
      const p = placed.get(b.name)!;
      offsets[b.name] = offsetFor(b, p.angle + turnBy, placed);
      placed = forward(skeleton.bones, offsets, origin);
    }
    const tip = tipOf(placed);
    if (Math.hypot(tip[0] - r.to[0], tip[1] - r.to[1]) < 1e-4) {
      break;
    }
  }
}

// ----- The whole solve --------------------------------------------------------

/**
 * Places a skeleton: forward from its offsets, settled on the ground,
 * planted feet drawn down to it, then each reach in order.
 */
export function solve(
  skeleton: Skeleton,
  given: Readonly<Record<string, number>>,
  o: SolveOptions = {},
): Solved {
  const byName = new Map(skeleton.bones.map((b) => [b.name, b]));
  const offsets: Record<string, number> = { ...given };
  let origin: Vec = o.origin ?? [0, 0];
  let placed = forward(skeleton.bones, offsets, origin);
  if (o.ground !== undefined) {
    const dy = settleBy(skeleton.bones, placed, o.ground);
    origin = [origin[0], origin[1] + dy];
    placed = forward(skeleton.bones, offsets, origin);
    if (o.plant !== undefined && o.plant > 0) {
      const floor = o.ground.y + (o.ground.lift ?? 0);
      for (const b of skeleton.bones) {
        if (!b.foot || o.reach?.[b.name] !== undefined) {
          continue;
        }
        const end = placed.get(b.name)!.end;
        const gap = end[1] - floor;
        // Drawn all the way down when near, not at all when well up,
        // and smoothly between, so a foot never pops to the ground.
        const pull = 1 - clamp(gap / o.plant);
        const w = pull * pull * (3 - 2 * pull);
        if (w <= 1e-6) {
          continue;
        }
        const to: Vec = [end[0], end[1] + (floor - end[1]) * w];
        reachOne(skeleton, byName, offsets, origin, b.name, { to });
        placed = forward(skeleton.bones, offsets, origin);
      }
    }
  }
  if (o.rise !== undefined && o.rise !== 0) {
    origin = [origin[0], origin[1] + o.rise];
  }
  for (const [name, r] of Object.entries(o.reach ?? {})) {
    reachOne(skeleton, byName, offsets, origin, name, r);
  }
  placed = forward(skeleton.bones, offsets, origin);
  const misses = missed(skeleton, byName, placed, o.reach ?? {});
  return {
    bones: placed,
    offsets,
    origin,
    ...(misses.length === 0 ? {} : { misses }),
  };
}

/**
 * The reaches whose ends stop short of their points, measured once all
 * are solved, since a later reach can move a bone an earlier one bent.
 */
function missed(
  skeleton: Skeleton,
  byName: ReadonlyMap<string, Bone>,
  placed: ReadonlyMap<string, Placed>,
  reach: Readonly<Record<string, Reach>>,
): Miss[] {
  const out: Miss[] = [];
  for (const [name, r] of Object.entries(reach)) {
    const { bone, chain } = chainOf(skeleton, byName, name, r.bones);
    const tip = placed.get(bone)?.end;
    if (tip === undefined || chain.length === 0) {
      continue;
    }
    const by = Math.hypot(tip[0] - r.to[0], tip[1] - r.to[1]);
    if (by <= MISS_TOLERANCE) {
      continue;
    }
    const { span, distance } = laidStraight(placed, chain, tip, r.to);
    // The fewest bones that would reach, bending more of those above.
    let more: number | undefined;
    if (distance > span) {
      const all = chainOf(skeleton, byName, name, Infinity).chain;
      for (let k = chain.length + 1; k <= all.length; k++) {
        const m = laidStraight(placed, all.slice(-k), tip, r.to);
        if (m.distance <= m.span) {
          more = k;
          break;
        }
      }
    }
    out.push({
      name,
      bone,
      root: chain[0]!,
      by,
      distance,
      span,
      ...(more === undefined ? {} : { more }),
    });
  }
  return out;
}

/**
 * A chain laid straight, joint to joint to its end as a reach measures
 * it, and how far its first joint is from the point.
 */
function laidStraight(
  placed: ReadonlyMap<string, Placed>,
  chain: readonly string[],
  end: Vec,
  to: Vec,
): { span: number; distance: number } {
  const joints = chain.map((k) => placed.get(k)!.root);
  const points = [...joints, end];
  let span = 0;
  for (let i = 1; i < points.length; i++) {
    span += Math.hypot(
      points[i]![0] - points[i - 1]![0],
      points[i]![1] - points[i - 1]![1],
    );
  }
  const [x, y] = joints[0]!;
  return { span, distance: Math.hypot(to[0] - x, to[1] - y) };
}

/**
 * Between two solves of one skeleton, `t` of the way: every joint's
 * offset and the roots' start mixed, so limbs swing about their joints
 * and stay joined however far they turn.
 */
export function between(
  skeleton: Skeleton,
  a: Solved,
  b: Solved,
  t: number,
): Solved {
  const offsets: Record<string, number> = {};
  for (const bone of skeleton.bones) {
    const x = a.offsets[bone.name] ?? 0;
    const y = b.offsets[bone.name] ?? 0;
    offsets[bone.name] = x + (y - x) * t;
  }
  const origin: Vec = [
    a.origin[0] + (b.origin[0] - a.origin[0]) * t,
    a.origin[1] + (b.origin[1] - a.origin[1]) * t,
  ];
  return { bones: forward(skeleton.bones, offsets, origin), offsets, origin };
}

// ----- Poses ------------------------------------------------------------------

/**
 * The offsets of a pose carried `amount` of the way from a resting
 * pose, with `extra` degrees added on top: the shared reading of
 * "pose", "amount" and "joints".
 */
export function posed(
  rest: Readonly<Record<string, number>>,
  pose: Readonly<Record<string, number>>,
  amount: number,
  extra: Readonly<Record<string, number>> = {},
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of new Set([
    ...Object.keys(rest),
    ...Object.keys(pose),
    ...Object.keys(extra),
  ])) {
    const r = rest[k] ?? 0;
    out[k] = r + amount * ((pose[k] ?? 0) - r) + (extra[k] ?? 0);
  }
  return out;
}

/**
 * The phase of a counted motion: a stride or a wingbeat each whole
 * count, at rest on whole numbers. Its sine and cosine drive a gait.
 */
export function gaitPhase(count: number): number {
  return count - Math.floor(count);
}
