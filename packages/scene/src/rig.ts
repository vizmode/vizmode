/**
 * Rig: anything with a body, drawn as bones that turn at their joints,
 * each wearing a shape. A machine arm, a lamp, a creature of the
 * author's own invention, or a ready body plan with two legs, four,
 * wings or many legs (plans.ts), which the author reshapes bone by bone.
 *
 * It is posed as every rig here is (skeleton.ts): named poses carried
 * in by `amount`, degrees added at any joint, a hand or a foot or a tip
 * sent to a point by inverse kinematics, and a stride or a wingbeat
 * counted. While a set changes the pose the joints turn from where
 * they were, so limbs swing about their joints and stay joined.
 *
 * Every bone is keyed by its name, so "arm.elbow" is a part to point
 * at, focus and pulse, and a bone matches itself from pose to pose.
 * Bones are told apart by tone, not outlined: a layer above the body
 * a step into light, one below it a step into shade (anatomy.ts). An
 * outline, given, is a cartoon's line: heavy round the whole rig and
 * thin round each layer over the one below, each keyed as its bone. The layout
 * box is the resting pose's, so a moving rig never moves its neighbors.
 */

import {
  INTERIOR,
  add,
  inkOn,
  isDark,
  litBand,
  mirrored,
  painted,
  silhouette,
  toned,
  tonesOf,
} from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import type {
  Look,
  Plan,
  PlanPose,
  RigBone,
  RigFacing,
  Shape,
} from "./plans.ts";
import { PLANS, SHAPES, planOf } from "./plans.ts";
import {
  chainReachProp,
  chainReaches,
  checkReaches,
  turning,
  warnMisses,
} from "./posing.ts";
import type {
  Bone,
  Effector,
  Miss,
  Placed,
  Reach,
  Skeleton,
  Solved,
} from "./skeleton.ts";
import { between, bone, forward, posed, solve } from "./skeleton.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

const EDGE = 0.03;
const DARK = "#1d1512";
const SCLERA = "#fbfaf7";
/** A rig's color when neither it nor its plan names one. */
const NEUTRAL = "#a9b4bf";
/** A joint offset that lifts the whole rig rather than turning a bone. */
const RISE = "rise";

const NAME = /^[A-Za-z][A-Za-z0-9]*$/;

// ----- Props ------------------------------------------------------------------

const vec = z.tuple([z.number(), z.number()]);

const boneSpec = z.strictObject({
  from: z.string().optional(),
  length: z.number().nonnegative().optional(),
  angle: z.number().optional(),
  at: z.number().optional(),
  offset: vec.optional(),
  mirror: z.boolean().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  foot: z.boolean().optional(),
  shape: z.enum(SHAPES).optional(),
  width: z
    .union([
      z.number().nonnegative(),
      z.tuple([z.number().nonnegative(), z.number().nonnegative()]),
    ])
    .optional(),
  color: z.string().optional(),
  layer: z.number().optional(),
});

type BoneSpec = z.infer<typeof boneSpec>;

const props = z.object({
  plan: z.enum(PLANS).optional(),
  /** Pairs of legs on the "legs" plan. */
  pairs: z.number().int().min(1).max(12).default(3),
  bones: z.record(z.string(), boneSpec.nullable()).default({}),
  poses: z.record(z.string(), z.record(z.string(), z.number())).default({}),
  pose: z.string().optional(),
  amount: z.number().default(1),
  joints: z.record(z.string(), z.number()).default({}),
  reach: chainReachProp,
  stride: z.number().default(0),
  flap: z.number().default(0),
  ground: z.boolean().optional(),
  color: z.string().optional(),
  accent: z.string().optional(),
  /** One color outlining every part. */
  outline: z.string().optional(),
  facing: z.enum(["front", "right", "left"]).optional(),
  pins: z.boolean().default(false),
});

type Props = z.infer<typeof props>;

// ----- Building the rig from its props ----------------------------------------

/** A rig resolved: its bones, poses, points to reach, and how it stands. */
interface Built {
  readonly bones: readonly RigBone[];
  readonly poses: Readonly<Record<string, PlanPose>>;
  /** The pose `amount` carries from, or null for the bones at rest. */
  readonly rest: string | null;
  readonly effectors: Readonly<Record<string, Effector>>;
  readonly plan: Plan | null;
  readonly facing: RigFacing;
  readonly ground: boolean;
  readonly color: string;
  readonly accent: string;
  /** A cartoon's line round the rig, in this color, or none. */
  readonly outline: string | null;
}

function boneError(name: string, message: string, prop: string): RenderError {
  return new RenderError(`bone "${name}" ${message}`, `bones.${name}.${prop}`);
}

/** A bone made or reshaped by its spec. */
function specBone(
  name: string,
  spec: BoneSpec,
  was: RigBone | undefined,
): RigBone {
  if (was === undefined && spec.length === undefined) {
    throw new RenderError(
      `bone "${name}" is new, so it needs a "length"`,
      `bones.${name}.length`,
    );
  }
  const base: Bone = was ?? bone(name, null, 0, 0);
  const shape: Shape = spec.shape ?? was?.look.shape ?? "limb";
  const length = spec.length ?? base.length;
  const width =
    spec.width === undefined
      ? was !== undefined && spec.shape === undefined
        ? was.look.width
        : defaultWidth(shape, length)
      : typeof spec.width === "number"
        ? shape === "taper"
          ? ([spec.width, spec.width * 0.4] as const)
          : shape === "spike"
            ? ([spec.width, 0] as const)
            : ([spec.width, spec.width] as const)
        : spec.width;
  const look: Look = {
    shape,
    width,
    color: spec.color ?? was?.look.color ?? "body",
    layer: spec.layer ?? was?.look.layer ?? 0,
  };
  return {
    name,
    parent: spec.from ?? base.parent,
    length,
    angle: spec.angle ?? base.angle,
    along: spec.at ?? base.along,
    offset: spec.offset ?? base.offset,
    mirror: spec.mirror ?? base.mirror,
    min: spec.min ?? base.min,
    max: spec.max ?? base.max,
    foot: spec.foot ?? base.foot,
    look,
  };
}

/** A shape's width when none is given, from its bone's length. */
function defaultWidth(shape: Shape, length: number): readonly [number, number] {
  switch (shape) {
    case "limb":
      return [0.18, 0.18];
    case "taper":
      return [0.2, 0.08];
    case "ball":
    case "eye":
      return [length, length];
    case "oval":
      return [0.5 * length, 0.5 * length];
    case "box":
      return [0.3 * length, 0.3 * length];
    case "spike":
      return [0.4 * length, 0];
    case "leaf":
      return [0.4 * length, 0.4 * length];
    case "none":
      return [0, 0];
  }
}

/** The bones in an order where each follows its parent, checked. */
function ordered(bones: readonly RigBone[]): RigBone[] {
  const byName = new Map(bones.map((b) => [b.name, b]));
  const out: RigBone[] = [];
  const done = new Set<string>();
  const visiting = new Set<string>();
  const visit = (b: RigBone): void => {
    if (done.has(b.name)) {
      return;
    }
    if (visiting.has(b.name)) {
      throw boneError(
        b.name,
        'hangs from itself, through the bones it carries; give it another "from"',
        "from",
      );
    }
    visiting.add(b.name);
    if (b.parent !== null) {
      const parent = byName.get(b.parent);
      if (parent === undefined) {
        const names = [...byName.keys()];
        throw boneError(
          b.name,
          `hangs from "${b.parent}", but there is no such bone${suggest(b.parent, names)}; the bones are ${names.join(", ")}`,
          "from",
        );
      }
      visit(parent);
    }
    visiting.delete(b.name);
    done.add(b.name);
    out.push(b);
  };
  for (const b of bones) {
    visit(b);
  }
  return out;
}

/** The rig its props describe, every name in them checked. */
function built(p: Props): Built {
  const plan = p.plan === undefined ? null : planOf(p.plan, p.facing, p.pairs);
  let bones: RigBone[] = [...(plan?.bones ?? [])];
  for (const [name, spec] of Object.entries(p.bones)) {
    if (!NAME.test(name) || name === RISE) {
      throw new RenderError(
        `"${name}" cannot name a bone: use letters and digits, starting with a letter${name === RISE ? `, and not "${RISE}", which lifts the whole rig` : ""}`,
        `bones.${name}`,
      );
    }
    const i = bones.findIndex((b) => b.name === name);
    if (spec === null) {
      if (i < 0) {
        throw new RenderError(
          `there is no bone "${name}" to remove${suggest(
            name,
            bones.map((b) => b.name),
          )}`,
          `bones.${name}`,
        );
      }
      // Removing a bone removes what hangs from it.
      const gone = new Set([name]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const b of bones) {
          if (b.parent !== null && gone.has(b.parent) && !gone.has(b.name)) {
            gone.add(b.name);
            grew = true;
          }
        }
      }
      bones = bones.filter((b) => !gone.has(b.name));
      continue;
    }
    const made = specBone(name, spec, i < 0 ? undefined : bones[i]);
    if (i < 0) {
      bones.push(made);
    } else {
      bones[i] = made;
    }
  }
  if (bones.length === 0) {
    throw new RenderError(
      `a Rig needs bones: give it a "plan" (${PLANS.join(", ")}), or "bones" of its own`,
      p.plan === undefined ? "bones" : "plan",
    );
  }
  bones = ordered(bones);
  const names = bones.map((b) => b.name);
  const poses: Record<string, PlanPose> = { ...plan?.poses };
  for (const [pose, joints] of Object.entries(p.poses)) {
    for (const k of Object.keys(joints)) {
      checkJoint(k, names, `poses.${pose}.${k}`);
    }
    poses[pose] = { joints };
  }
  for (const k of Object.keys(p.joints)) {
    checkJoint(k, names, `joints.${k}`);
  }
  const poseNames = Object.keys(poses);
  if (p.pose !== undefined && poses[p.pose] === undefined) {
    throw new RenderError(
      poseNames.length === 0
        ? `there is no pose "${p.pose}": this rig has no poses; name some in "poses", each bone's degrees from rest`
        : `there is no pose "${p.pose}"${suggest(p.pose, poseNames)}; the poses are ${poseNames.join(", ")}`,
      "pose",
    );
  }
  // A bone's own end can be reached, and so can each point a plan names.
  const effectors: Record<string, Effector> = {};
  for (const [k, e] of Object.entries(plan?.effectors ?? {})) {
    if (names.includes(e.bone) && e.chain.every((c) => names.includes(c))) {
      effectors[k] = e;
    }
  }
  checkReaches(
    p.reach,
    [...new Set([...Object.keys(effectors), ...names])],
    "this Rig",
  );
  const facing = p.facing ?? plan?.facing ?? "right";
  return {
    bones,
    poses,
    rest:
      plan === null
        ? (poseNames[0] ?? null)
        : (Object.keys(plan.poses)[0] ?? null),
    effectors,
    plan,
    facing,
    ground: p.ground ?? plan?.ground ?? false,
    color: named(p.color ?? plan?.color ?? NEUTRAL, {}),
    accent: named(p.accent ?? plan?.accent ?? DARK, {}),
    outline: p.outline === undefined ? null : named(p.outline, {}),
  };
}

function checkJoint(k: string, names: readonly string[], prop: string): void {
  if (k !== RISE && !names.includes(k)) {
    throw new RenderError(
      `there is no joint "${k}"${suggest(k, names)}; each bone turns at its own joint, so the joints are ${names.join(", ")}, and "${RISE}" lifts the whole rig`,
      prop,
    );
  }
}

// ----- Posing -------------------------------------------------------------------

/** What a pose asks of the skeleton: offsets, lengths, and a lift. */
interface Asked {
  readonly offsets: Record<string, number>;
  readonly lengths: Record<string, number>;
  readonly rise: number;
}

/** The offsets and lengths the props ask for, before any reach. */
function asked(r: Built, p: Props): Asked {
  const rest = r.rest === null ? { joints: {} } : r.poses[r.rest]!;
  const pose = p.pose === undefined ? rest : r.poses[p.pose]!;
  const gait = {
    ...(p.stride === 0 ? {} : (r.plan?.stride?.(p.stride) ?? {})),
  };
  for (const [k, v] of Object.entries(
    p.flap === 0 ? {} : (r.plan?.flap?.(p.flap) ?? {}),
  )) {
    gait[k] = (gait[k] ?? 0) + v;
  }
  const offsets = posed(rest.joints, pose.joints, p.amount, p.joints);
  for (const [k, v] of Object.entries(gait)) {
    offsets[k] = (offsets[k] ?? 0) + v;
  }
  const lengths: Record<string, number> = {};
  for (const k of new Set([
    ...Object.keys(rest.lengths ?? {}),
    ...Object.keys(pose.lengths ?? {}),
  ])) {
    const a = rest.lengths?.[k] ?? 1;
    lengths[k] = a + p.amount * ((pose.lengths?.[k] ?? 1) - a);
  }
  const rise = offsets[RISE] ?? 0;
  delete offsets[RISE];
  return { offsets, lengths, rise };
}

/** The skeleton, each bone at the length a pose gives it. */
function skeletonOf(
  r: Built,
  lengths: Readonly<Record<string, number>>,
): Skeleton {
  return {
    bones: r.bones.map((b) => {
      const k = lengths[b.name];
      return k === undefined || k === 1 ? b : { ...b, length: b.length * k };
    }),
    effectors: r.effectors,
  };
}

/** Where the ground is: under the lowest foot of the resting pose. */
function groundOf(r: Built): number | undefined {
  if (!r.ground) {
    return undefined;
  }
  const rest = r.rest === null ? { joints: {} } : r.poses[r.rest]!;
  const placed = forward(skeletonOf(r, rest.lengths ?? {}).bones, rest.joints);
  const feet = r.bones.some((b) => b.foot)
    ? r.bones.filter((b) => b.foot)
    : r.bones;
  return Math.min(...feet.map((b) => placed.get(b.name)!.end[1]));
}

/** A rig's skeleton solved for its props, its reaches at their points. */
function solved(
  r: Built,
  p: Props,
  reach: Readonly<Record<string, Reach>>,
): {
  readonly skeleton: Skeleton;
  readonly solved: Solved;
  readonly lengths: Record<string, number>;
} {
  const a = asked(r, p);
  const skeleton = skeletonOf(r, a.lengths);
  const groundY = groundOf(r);
  // A rig with no feet marked stands on every bone's end.
  const feet: Skeleton =
    groundY !== undefined && !skeleton.bones.some((b) => b.foot)
      ? {
          ...skeleton,
          bones: skeleton.bones.map((b) => ({ ...b, foot: true })),
        }
      : skeleton;
  const s = solve(feet, a.offsets, {
    ...(groundY === undefined ? {} : { ground: { y: groundY } }),
    plant: r.plan?.plant ?? 0,
    rise: a.rise,
    reach,
  });
  return { skeleton, solved: s, lengths: a.lengths };
}

/**
 * The rig as the context finds it: reaches read in its frame, and while
 * a set moves its pose, joints or reach, its joints part way from
 * where they were.
 */
function posedIn(
  p: Props,
  ctx: RenderContext | undefined,
  was: RenderContext["between"] = ctx?.between,
): {
  r: Built;
  placed: ReadonlyMap<string, Placed>;
  misses: readonly Miss[] | undefined;
} {
  const r = built(p);
  const flip = r.facing === "left";
  const now = solved(r, p, chainReaches(p.reach, ctx, flip));
  if (was === undefined) {
    return { r, placed: now.solved.bones, misses: now.solved.misses };
  }
  const from = was.from as Props;
  let before: ReturnType<typeof solved>;
  let rb: Built;
  try {
    rb = built(from);
    before = solved(
      rb,
      from,
      chainReaches(from.reach, ctx, rb.facing === "left"),
    );
  } catch {
    return { r, placed: now.solved.bones, misses: now.solved.misses };
  }
  const same =
    rb.facing === r.facing &&
    rb.bones.length === r.bones.length &&
    rb.bones.every((b, i) => b.name === r.bones[i]!.name);
  if (!same) {
    return { r, placed: now.solved.bones, misses: now.solved.misses };
  }
  const lengths: Record<string, number> = {};
  for (const k of new Set([
    ...Object.keys(before.lengths),
    ...Object.keys(now.lengths),
  ])) {
    const x = before.lengths[k] ?? 1;
    lengths[k] = x + ((now.lengths[k] ?? 1) - x) * was.t;
  }
  const mixed = between(
    skeletonOf(r, lengths),
    before.solved,
    now.solved,
    was.t,
  );
  return { r, placed: mixed.bones, misses: now.solved.misses };
}

// ----- Drawing ------------------------------------------------------------------

/**
 * A bone's color, its look's names resolved against the rig's, in the
 * tone its layer takes: a step into light above the body, a step into
 * shade below it or named "far", as it is in each plan's far limbs.
 */
function colorOf(r: Built, look: Look): string {
  const tones = tonesOf(givenOf(r, look));
  return farOf(look) ? tones.shade : look.layer > 0 ? tones.lit : tones.base;
}

/** The color a bone's look names, before its tone. */
function givenOf(r: Built, look: Look): string {
  return look.color === "body" || look.color === "far"
    ? r.color
    : look.color === "accent" || look.color === "farAccent"
      ? r.accent
      : named(look.color, {});
}

/** Whether a bone is on the far side: named so, or under the body. */
function farOf(look: Look): boolean {
  return look.color === "far" || look.color === "farAccent" || look.layer < 0;
}

/** A dark bone at least this wide, a body rather than a limb, is lit along its top. */
const BROAD = 0.25;

/** A shape in its bone's frame: the root at 0,0, the end at length,0. */
function shapePath(
  shape: Shape,
  length: number,
  w: readonly [number, number],
): P.Path | null {
  const [w0, w1] = w;
  switch (shape) {
    case "limb":
    case "taper":
      return capsule(length, w0 / 2, (shape === "limb" ? w0 : w1) / 2);
    case "oval":
      return P.ellipse(length / 2, 0, Math.max(length / 2, 1e-3), w0 / 2);
    case "box": {
      const r = 0.25 * Math.min(w0, length);
      return P.rect(0, -w0 / 2, Math.max(length, 1e-3), w0, r);
    }
    case "ball":
    case "eye":
      return P.circle(length - w0 / 2, 0, w0 / 2);
    case "spike":
      // To a point, or with an end width, a cone or a fin's edge.
      return P.polyline(
        w1 > 0
          ? [
              [0, w0 / 2],
              [length, w1 / 2],
              [length, -w1 / 2],
              [0, -w0 / 2],
            ]
          : [
              [0, w0 / 2],
              [length, 0],
              [0, -w0 / 2],
            ],
        true,
      );
    case "leaf":
      return P.smooth(
        [
          [0, 0],
          [length * 0.38, w0 / 2],
          [length, 0],
          [length * 0.38, -w0 / 2],
        ],
        true,
      );
    case "none":
      return null;
  }
}

/** Two circles on a line, joined by their outer tangents. */
function capsule(length: number, r0: number, r1: number): P.Path {
  if (length <= Math.abs(r0 - r1) + 1e-6) {
    return P.circle(r0 >= r1 ? 0 : length, 0, Math.max(r0, r1));
  }
  // The tangents touch each circle where its normal makes this angle
  // with the line between them.
  const beta = libm.acos((r0 - r1) / length);
  const pts: Vec[] = [];
  const n = 10;
  for (let i = 0; i <= n; i++) {
    const a = -beta + (2 * beta * i) / n;
    pts.push([length + r1 * libm.cos(a), r1 * libm.sin(a)]);
  }
  for (let i = 0; i <= n; i++) {
    const a = beta + ((2 * Math.PI - 2 * beta) * i) / n;
    pts.push([r0 * libm.cos(a), r0 * libm.sin(a)]);
  }
  return P.smooth(pts, true);
}

/** An eye: its white, a pupil looking along its bone, and a glint. */
function eyeOf(key: string, at: Placed, w: number, rim: string): Element {
  const r = w / 2;
  const center = add(at.root, [
    (at.length - r) * libm.cos((at.angle * Math.PI) / 180),
    (at.length - r) * libm.sin((at.angle * Math.PI) / 180),
  ]);
  return group({ key, at: center, rotate: at.angle }, [
    circle(r, { key: "white", fill: SCLERA, stroke: rim, width: EDGE }),
    circle(r * 0.55, {
      key: "pupil",
      at: [r * 0.32, 0],
      fill: DARK,
      stroke: null,
    }),
    circle(r * 0.18, {
      key: "glint",
      at: [r * 0.5, r * 0.22],
      fill: SCLERA,
      stroke: null,
    }),
  ]);
}

/** The edges group of a layer, keyed for the layer, not its place in order. */
function edgesKey(layer: number): string {
  return layer === 0
    ? "edges"
    : layer < 0
      ? `edgesBack${String(-layer).replace(".", "_")}`
      : `edgesFront${String(layer).replace(".", "_")}`;
}

/**
 * While a rig turns round: how wide it is drawn, and the x it narrows
 * to, the middle of the box it is laid out by, which its drawing's
 * middle is moved onto.
 */
interface Turn {
  readonly squash: number;
  readonly about: number;
  readonly shift: number;
}

/** Where an x of the rig's frame is drawn while it turns round. */
function turnedX(turn: Turn | undefined, x: number): number {
  return turn === undefined
    ? x
    : turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

/**
 * The rig as the context finds it, and while a set turns it round, as
 * it is drawn facing one way or the other, narrowed.
 */
function turnedIn(
  p: Props,
  ctx: RenderContext | undefined,
): ReturnType<typeof posedIn> & { turn?: Turn } {
  const was = ctx?.between;
  if (was === undefined) {
    return posedIn(p, ctx);
  }
  const from = was.from as Props;
  let before: RigFacing;
  let after: RigFacing;
  try {
    before = built(from).facing;
    after = built(p).facing;
  } catch {
    return posedIn(p, ctx);
  }
  const { facing, squash } = turning(before, after, was.t);
  if (squash === 1) {
    return posedIn(p, ctx);
  }
  const drawn = { ...p, facing };
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(rigBounds(p));
  return {
    ...posedIn(drawn, ctx, { from: { ...from, facing }, t: was.t }),
    turn: { squash, about, shift: about - middle(rigBounds(drawn)) },
  };
}

function drawRig(
  r: Built,
  placed: ReadonlyMap<string, Placed>,
  pins: boolean,
  turn?: Turn,
): Element[] {
  const outline = r.outline ?? undefined;
  const layers = [...new Set(r.bones.map((b) => b.look.layer))].sort(
    (a, b) => a - b,
  );
  const out: Element[] = [];
  for (const layer of layers) {
    const here = r.bones.filter((b) => b.look.layer === layer);
    const edges: Element[] = [];
    const fills: Element[] = [];
    const eyes: Element[] = [];
    for (const b of here) {
      const at = placed.get(b.name)!;
      const color = colorOf(r, b.look);
      if (b.look.shape === "eye") {
        eyes.push(eyeOf(b.name, at, b.look.width[0], outline ?? inkOn(color)));
        continue;
      }
      const d = shapePath(b.look.shape, at.length, b.look.width);
      if (d === null) {
        continue;
      }
      const place = { at: at.root, rotate: at.angle };
      if (outline !== undefined) {
        // The thin line a layer's bones draw over what lies under them.
        edges.push(
          path(d, {
            key: b.name,
            ...place,
            fill: outline,
            stroke: outline,
            width: 0,
            pen: 2 * INTERIOR,
          }),
        );
      }
      fills.push(path(d, { key: b.name, ...place, fill: color, stroke: null }));
      // A dark body's top is lit, so it shows on the dark ground; an
      // outline, given, shows it instead.
      const given = givenOf(r, b.look);
      const broad = Math.max(...b.look.width);
      if (
        outline === undefined &&
        !farOf(b.look) &&
        isDark(given) &&
        broad >= BROAD
      ) {
        const tones = tonesOf(given);
        fills.push(
          litBand(
            `${b.name}Light`,
            b.name,
            d,
            place,
            b.look.layer > 0
              ? { ...tones, base: tones.lit, lit: toned(tones.lit, 0.07) }
              : tones,
            0.35 * broad,
            at.angle,
          ),
        );
      }
    }
    if (edges.length > 0) {
      out.push(group({ key: edgesKey(layer) }, edges));
    }
    out.push(...fills, ...eyes);
    if (pins) {
      for (const b of here) {
        if (
          b.parent === null ||
          b.look.shape === "none" ||
          b.look.shape === "eye"
        ) {
          continue;
        }
        const at = placed.get(b.name)!;
        const color = colorOf(r, b.look);
        // As wide as the thinner of the two parts the joint holds.
        const parent = r.bones.find((x) => x.name === b.parent);
        const held = Math.min(
          b.look.width[0],
          parent?.look.width[1] ?? b.look.width[0],
        );
        const radius = Math.min(0.12, Math.max(0.03, held * 0.28));
        out.push(
          circle(radius, {
            key: `${b.name}Pin`,
            at: at.root,
            ...painted(outline)(
              isDark(color)
                ? mix(color, "#ffffff", 0.45)
                : mix(color, DARK, 0.45),
            ),
          }),
        );
      }
    }
  }
  return [
    group(
      {
        key: "rig",
        trueColor: true,
        scaleWidth: true,
        ...(r.facing === "left" || turn !== undefined
          ? {
              scale: [
                (r.facing === "left" ? -1 : 1) * (turn?.squash ?? 1),
                1,
              ] as Vec,
            }
          : {}),
        ...(turn === undefined ? {} : { at: [turnedX(turn, 0), 0] as Vec }),
      },
      // Given an outline, its heavy line round the whole rig, under it.
      outline === undefined ? out : [silhouette(out, outline), ...out],
    ),
  ];
}

/** Points along a shape's outline, in the rig's frame, for its box. */
function extentOf(b: RigBone, at: Placed): Vec[] {
  const [w0, w1] = b.look.width;
  const a = (at.angle * Math.PI) / 180;
  const u: Vec = [libm.cos(a), libm.sin(a)];
  const n: Vec = [-u[1], u[0]];
  const pt = (x: number, y: number): Vec => [
    at.root[0] + u[0] * x + n[0] * y,
    at.root[1] + u[1] * x + n[1] * y,
  ];
  const L = at.length;
  switch (b.look.shape) {
    case "none":
      return [];
    case "ball":
    case "eye": {
      const c = pt(L - w0 / 2, 0);
      return [
        [c[0] - w0 / 2, c[1] - w0 / 2],
        [c[0] + w0 / 2, c[1] + w0 / 2],
      ];
    }
    default: {
      const h0 = w0 / 2;
      const h1 =
        (b.look.shape === "taper" || b.look.shape === "spike" ? w1 : w0) / 2;
      const round = b.look.shape === "limb" || b.look.shape === "taper";
      return [
        pt(round ? -h0 : 0, h0),
        pt(round ? -h0 : 0, -h0),
        pt(round ? L + h1 : L, h1),
        pt(round ? L + h1 : L, -h1),
      ];
    }
  }
}

/** The layout box: the resting pose's drawing, the same in every pose. */
function rigBounds(p: Props): readonly [number, number, number, number] {
  const r = built(p);
  const rest = r.rest === null ? { joints: {} } : r.poses[r.rest]!;
  const placed = forward(skeletonOf(r, rest.lengths ?? {}).bones, rest.joints);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of r.bones) {
    for (const [x, y] of extentOf(b, placed.get(b.name)!)) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  if (x0 === Infinity) {
    return [-0.5, -0.5, 0.5, 0.5];
  }
  const pad = EDGE * 2;
  const groundY = groundOf(r);
  const box: [number, number, number, number] = [
    x0 - pad,
    groundY === undefined ? y0 - pad : Math.min(y0, groundY),
    x1 + pad,
    y1 + pad,
  ];
  return r.facing === "left" ? mirrored(box) : box;
}

/**
 * Named points: each bone's middle, each point a reach moves, and the
 * points a plan names on its bones, such as where a rider sits.
 */
function rigAnchors(
  r: Built,
  placed: ReadonlyMap<string, Placed>,
  turn?: Turn,
): Record<string, Vec> {
  const out: Record<string, Vec> = {};
  for (const [k, e] of Object.entries(r.effectors)) {
    out[k] = placed.get(e.bone)!.end;
  }
  for (const [k, pt] of Object.entries(r.plan?.points ?? {})) {
    const at = placed.get(pt.bone);
    if (at === undefined) {
      continue;
    }
    const a = (at.angle * Math.PI) / 180;
    const [along, across] = pt.off;
    out[k] = [
      at.root[0] +
        (at.end[0] - at.root[0]) * pt.at +
        along * libm.cos(a) -
        across * libm.sin(a),
      at.root[1] +
        (at.end[1] - at.root[1]) * pt.at +
        along * libm.sin(a) +
        across * libm.cos(a),
    ];
  }
  for (const b of r.bones) {
    const at = placed.get(b.name)!;
    const ball = b.look.shape === "ball" || b.look.shape === "eye";
    const t = ball
      ? Math.max(0, 1 - b.look.width[0] / 2 / Math.max(at.length, 1e-9))
      : 0.5;
    out[b.name] = [
      at.root[0] + (at.end[0] - at.root[0]) * t,
      at.root[1] + (at.end[1] - at.root[1]) * t,
    ];
  }
  const flip = r.facing === "left" ? -1 : 1;
  return flip === 1 && turn === undefined
    ? out
    : Object.fromEntries(
        Object.entries(out).map(([k, v]) => [
          k,
          [turnedX(turn, flip * v[0]), v[1]] as Vec,
        ]),
      );
}

export const Rig = component({
  describe:
    'Anything with a body, drawn as bones that turn at their joints, each wearing a shape: a machine arm, a lamp, a creature of your own, or a ready body plan reshaped. plan: biped, quadruped, winged or legs (pairs: how many pairs of legs, 3 by default) gives a skeleton with named bones, poses and shapes. bones: {name: {from, length, angle, at, offset, shape, width, color, layer, mirror, min, max, foot}} adds bones or reshapes a plan\'s; null removes one and what hangs from it. A bone hangs from the end of "from" ("at" 0 to 1 moves it along; "offset" [along, across] shifts it), "angle" is its degrees from its parent\'s direction (a root\'s from +x), and with no "from" it is a root starting at its offset. shape: limb, taper, oval, box, ball, eye, spike, leaf, none; width a number or [root, end]; layer orders drawing (below 0 behind). poses: {name: {bone: degrees}}; pose names one and amount (0 to 1) carries it in from the first. joints adds degrees at any bone\'s joint; "rise" lifts the whole rig. reach puts a bone\'s end, or a plan\'s handL, footR, pawFront…, on a point, [x, y] in its own frame or a named one ("cup.top"), bending it and the bone above. stride counts a plan\'s walking steps and flap its wingbeats: animate a param 0 to 3 for three. ground: true stands it on its lowest feet ("foot": true marks them). color, accent; outline: a color for a cartoon line, heavy round the body and thin inside; figures are drawn flat without one, parts told apart by tone, so use it sparingly, for a body that must stand off a busy picture; facing: right, left, or front (biped); pins: true draws each joint\'s pin. Anchors and keyed parts: every bone by name; the quadruped plan\'s saddle and the biped plan\'s seat, which {"on": "mount"} sets on it.',
  props,
  fixes: { outline: "outline" },
  nodeProps: ["reach.*", "reach.*.to"],
  blends: ["pose", "amount", "joints", "reach", "poses", "facing"],
  render: (p: Props, ctx) => {
    const { r, placed, misses, turn } = turnedIn(p, ctx);
    warnMisses(misses, p.reach, ctx, true);
    return drawRig(r, placed, p.pins, turn);
  },
  anchors: (p: Props, ctx) => {
    const { r, placed, turn } = turnedIn(p, ctx);
    return rigAnchors(r, placed, turn);
  },
  bounds: (p: Props) => rigBounds(p),
});

/** For tests: a rig's bones placed for its props, its defaults applied. */
export function rigPlaced(raw: unknown): ReadonlyMap<string, Placed> {
  return posedIn(props.parse(raw), undefined).placed;
}
