/**
 * The two-legged body plan: the skeleton Person is drawn on and Rig's
 * "biped" plan poses, so the two never drift apart.
 *
 * The bones are named for the parts they carry, as Person keys them:
 * hips (the root, turning the whole figure), torso, head, upperArmL,
 * forearmL, thighL, shinL and their right-hand twins. L is the left of
 * the picture. The left bones are mirrored, so an offset means "out to
 * its own side" for either arm or leg facing the viewer, and in profile
 * "forward" for the near one. A pose names offsets from hanging
 * straight down.
 */

import type { Vec } from "./geometry.ts";
import type { Bone, Effector, Skeleton } from "./skeleton.ts";
import { bone, gaitPhase } from "./skeleton.ts";
import { clamp } from "./kit.ts";
import * as libm from "./libm.ts";

/** A biped's proportions, in scene units. */
export interface BipedBuild {
  /** Head radius. */
  readonly r: number;
  readonly neck: number;
  /** From the hips up to the line of the shoulders. */
  readonly shoulders: number;
  /** Half the distance between the shoulders. */
  readonly shoulderX: number;
  readonly torsoW: number;
  /** How far the shirt runs below the hips. */
  readonly torsoLow: number;
  readonly hipX: number;
  /** Upper arm and forearm. */
  readonly upper: number;
  readonly fore: number;
  readonly armW: number;
  readonly hand: number;
  readonly thigh: number;
  readonly shin: number;
  readonly legW: number;
  readonly footX: number;
  readonly footY: number;
  /** Half the layout box's width. */
  readonly half: number;
}

export const ADULT: BipedBuild = {
  r: 0.34,
  neck: 0.07,
  shoulders: 1.0,
  shoulderX: 0.31,
  torsoW: 0.8,
  torsoLow: 0.12,
  hipX: 0.17,
  upper: 0.56,
  fore: 0.5,
  armW: 0.2,
  hand: 0.105,
  thigh: 0.66,
  shin: 0.64,
  legW: 0.26,
  footX: 0.16,
  footY: 0.085,
  half: 0.75,
};

/** A child: shorter limbs and body under a head nearly as large. */
export const CHILD: BipedBuild = {
  r: 0.3,
  neck: 0.05,
  shoulders: 0.64,
  shoulderX: 0.22,
  torsoW: 0.58,
  torsoLow: 0.08,
  hipX: 0.12,
  upper: 0.36,
  fore: 0.32,
  armW: 0.15,
  hand: 0.085,
  thigh: 0.4,
  shin: 0.38,
  legW: 0.19,
  footX: 0.12,
  footY: 0.07,
  half: 0.55,
};

/** Room above the head kept for hair. */
const HAIR_TOP = 0.06;

/** The height of a figure standing, from the ground to the top of its hair. */
export function standingHeight(b: BipedBuild): number {
  return b.thigh + b.shin + b.footY + b.shoulders + b.neck + 2 * b.r + HAIR_TOP;
}

/** How a biped faces, which narrows its shoulders and hips in profile. */
export type Facing = "front" | "left" | "right";

/** Bone lengths a pose may shorten, as a limb turned toward the viewer. */
export interface Foreshortened {
  readonly upperL: number;
  readonly upperR: number;
  readonly thighL: number;
  readonly thighR: number;
  readonly shinL: number;
  readonly shinR: number;
}

/** Every bone at its full length. */
export const FULL_LENGTH: Foreshortened = {
  upperL: 1,
  upperR: 1,
  thighL: 1,
  thighR: 1,
  shinL: 1,
  shinR: 1,
};

// ----- Poses --------------------------------------------------------------

export const JOINTS = [
  "armL",
  "elbowL",
  "armR",
  "elbowR",
  "legL",
  "kneeL",
  "legR",
  "kneeR",
  "head",
  "lean",
  "tilt",
] as const;

export type Joint = (typeof JOINTS)[number];
type Joints = Record<Joint, number>;

/**
 * A pose: joint angles, and how long each segment looks. A limb
 * pointing at the viewer looks shorter, which is the only way a figure
 * drawn flat can bring a hand to its chin, sit facing out or kneel.
 * `thigh` shortens both thighs, and `thighL` or `thighR` one of them.
 */
export interface BipedPose {
  readonly joints: Partial<Joints>;
  readonly upperL?: number;
  readonly upperR?: number;
  readonly thigh?: number;
  readonly thighL?: number;
  readonly thighR?: number;
  readonly shinL?: number;
  readonly shinR?: number;
}

/** How long a pose has each segment look, every one given. */
export function lengthsOf(p: BipedPose): Foreshortened {
  return {
    upperL: p.upperL ?? 1,
    upperR: p.upperR ?? 1,
    thighL: p.thighL ?? p.thigh ?? 1,
    thighR: p.thighR ?? p.thigh ?? 1,
    shinL: p.shinL ?? 1,
    shinR: p.shinR ?? 1,
  };
}

/**
 * Poses facing the viewer. Arms and legs are measured from hanging
 * straight down, positive swinging out to their own side of the
 * picture; elbows and knees bend further the same way.
 */
export const FRONT: Readonly<Record<string, BipedPose>> = {
  stand: { joints: { armL: 9, armR: 9, legL: 3, legR: 3 } },
  wave: { joints: { armL: 9, armR: 105, elbowR: 60, legL: 3, legR: 3 } },
  point: { joints: { armL: 9, armR: 84, elbowR: 2, legL: 3, legR: 3 } },
  cheer: {
    joints: { armL: 148, elbowL: 14, armR: 148, elbowR: 14, legL: 6, legR: 6 },
  },
  shrug: {
    joints: { armL: 26, elbowL: 98, armR: 26, elbowR: 98, legL: 3, legR: 3 },
    upperL: 0.8,
    upperR: 0.8,
  },
  hug: {
    joints: {
      armL: 30,
      elbowL: -118,
      armR: 30,
      elbowR: -118,
      legL: 3,
      legR: 3,
    },
  },
  crossed: {
    joints: {
      armL: 18,
      elbowL: -122,
      armR: 18,
      elbowR: -126,
      legL: 4,
      legR: 4,
    },
  },
  hips: {
    joints: { armL: 50, elbowL: -88, armR: 50, elbowR: -88, legL: 6, legR: 6 },
  },
  walk: {
    joints: { armL: 12, elbowL: -8, armR: 4, elbowR: 6, legL: 4, kneeL: 12 },
  },
  sit: {
    joints: {
      armL: 14,
      elbowL: -30,
      armR: 14,
      elbowR: -30,
      legL: 30,
      kneeL: -30,
      legR: 30,
      kneeR: -30,
    },
    upperL: 0.85,
    upperR: 0.85,
    thigh: 0.45,
  },
  think: {
    joints: {
      armL: 20,
      elbowL: -112,
      armR: -20,
      elbowR: -128,
      legL: 3,
      legR: 3,
    },
    upperR: 0.45,
  },
  // On both knees: the thighs down, the shins along the ground behind
  // and splayed out, away from the viewer, so they look short.
  kneel: {
    joints: {
      armL: 12,
      elbowL: -16,
      armR: 12,
      elbowR: -16,
      legL: 6,
      kneeL: 72,
      legR: 6,
      kneeR: 72,
    },
    shinL: 0.5,
    shinR: 0.5,
  },
  // Squatting on the heels, the knees spread and toward the viewer, the
  // forearms resting on them.
  crouch: {
    joints: {
      armL: 30,
      elbowL: -52,
      armR: 30,
      elbowR: -52,
      legL: 56,
      kneeL: -64,
      legR: 56,
      kneeR: -64,
    },
    upperL: 0.8,
    upperR: 0.8,
    thigh: 0.62,
  },
  // Stretched out on the ground, the head to the left of the picture.
  lie: {
    joints: {
      tilt: 90,
      armL: 6,
      armR: 6,
      legL: 7,
      legR: -1,
    },
  },
  // Astride: the legs either side of what it sits on, the knees bent.
  ride: {
    joints: {
      armL: 24,
      elbowL: -60,
      armR: 24,
      elbowR: -60,
      legL: 42,
      kneeL: -40,
      legR: 42,
      kneeR: -40,
    },
    upperL: 0.85,
    upperR: 0.85,
    thigh: 0.7,
  },
};

/**
 * Poses facing right, in the same terms: forward is out to the right
 * for the arm and leg on the right of the picture, and in for those on
 * the left. Facing left mirrors them.
 */
const SIDE: Readonly<Record<string, BipedPose>> = {
  stand: { joints: { armL: 5, armR: 5, legL: 2, legR: 2 } },
  wave: { joints: { armL: 5, armR: 105, elbowR: 60, legL: 2, legR: 2 } },
  point: { joints: { armL: 5, armR: 82, elbowR: 2, legL: 2, legR: 2 } },
  cheer: FRONT.cheer!,
  shrug: FRONT.shrug!,
  hug: {
    joints: { armL: -55, elbowL: -78, armR: 52, elbowR: 80, legL: 2, legR: 2 },
  },
  crossed: FRONT.crossed!,
  hips: FRONT.hips!,
  walk: {
    joints: {
      armL: -18,
      elbowL: -12,
      armR: -16,
      elbowR: 8,
      legL: 16,
      kneeL: 18,
      legR: 20,
    },
  },
  sit: {
    joints: {
      armL: -24,
      elbowL: -46,
      armR: 24,
      elbowR: 46,
      legL: -88,
      kneeL: 88,
      legR: 88,
      kneeR: -88,
    },
  },
  think: {
    joints: {
      armL: -4,
      elbowL: -100,
      armR: -14,
      elbowR: -136,
      legL: 2,
      legR: 2,
    },
    upperR: 0.5,
  },
  // On the near knee, its shin along the ground behind; the far foot
  // planted ahead, a hand on that knee.
  kneel: {
    joints: {
      armL: 6,
      elbowL: -10,
      armR: 40,
      elbowR: 30,
      legL: 0,
      kneeL: 90,
      legR: 84,
      kneeR: -84,
    },
  },
  // Squatting on the heels, leaning over the knees.
  crouch: {
    joints: {
      lean: -18,
      head: 6,
      armL: -62,
      elbowL: -18,
      armR: 50,
      elbowR: 30,
      legL: -104,
      kneeL: 152,
      legR: 104,
      kneeR: -152,
    },
  },
  // On the back, face up, the head behind it.
  lie: {
    joints: {
      tilt: 90,
      armL: 4,
      armR: 4,
      legL: 10,
      legR: -10,
    },
  },
  // Astride, the near leg down the side of what it sits on, the hands
  // forward as if on reins.
  ride: {
    joints: {
      lean: -4,
      armL: -36,
      elbowL: -58,
      armR: 34,
      elbowR: 58,
      legL: -52,
      kneeL: 70,
      legR: 52,
      kneeR: -70,
    },
  },
};

export const POSES = Object.keys(FRONT);

/** A pose for a facing, mirrored for the left. */
export function poseFor(name: string, facing: Facing): BipedPose {
  if (facing === "front") {
    return FRONT[name]!;
  }
  const right = SIDE[name]!;
  if (facing === "right") {
    return right;
  }
  const j = right.joints;
  const mirrored: Partial<Joints> = {};
  for (const [k, v] of Object.entries(j) as [Joint, number][]) {
    const swapped = k.endsWith("L")
      ? (`${k.slice(0, -1)}R` as Joint)
      : k.endsWith("R")
        ? (`${k.slice(0, -1)}L` as Joint)
        : k;
    mirrored[swapped] = k === "head" || k === "lean" || k === "tilt" ? -v : v;
  }
  // Each side's lengths go to the other side.
  const l = lengthsOf(right);
  return {
    joints: mirrored,
    upperL: l.upperR,
    upperR: l.upperL,
    thighL: l.thighR,
    thighR: l.thighL,
    shinL: l.shinR,
    shinR: l.shinL,
  };
}

/** Each of Person's joints, by the biped bone it turns. */
export const JOINT_BONES: Readonly<Record<Joint, string>> = {
  armL: "upperArmL",
  elbowL: "forearmL",
  armR: "upperArmR",
  elbowR: "forearmR",
  legL: "thighL",
  kneeL: "shinL",
  legR: "thighR",
  kneeR: "shinR",
  head: "head",
  lean: "torso",
  tilt: "hips",
};

/** The points a reach moves on a biped, each the end of a limb. */
export const BIPED_EFFECTORS: Readonly<Record<string, Effector>> = {
  handL: { bone: "forearmL", chain: ["upperArmL", "forearmL"] },
  handR: { bone: "forearmR", chain: ["upperArmR", "forearmR"] },
  footL: { bone: "shinL", chain: ["thighL", "shinL"] },
  footR: { bone: "shinR", chain: ["thighR", "shinR"] },
};

/** A biped's skeleton for its build, facing, and foreshortening. */
export function bipedSkeleton(
  b: BipedBuild,
  facing: Facing,
  short: Foreshortened = FULL_LENGTH,
): Skeleton {
  const side = facing !== "front";
  const shoulderX = b.shoulderX * (side ? 0.75 : 1);
  const hipX = b.hipX * (side ? 0.6 : 1);
  // The shoulder joint sits a little below the line of the shoulders.
  const armDrop = -b.armW * 0.45;
  const bones: Bone[] = [
    bone("hips", null, 0, 90),
    bone("torso", "hips", b.shoulders, 0),
    bone("head", "torso", b.neck + 2 * b.r, 0),
    bone("upperArmL", "torso", b.upper * short.upperL, 180, {
      offset: [armDrop, shoulderX],
      mirror: true,
    }),
    bone("forearmL", "upperArmL", b.fore, 0, { mirror: true }),
    bone("upperArmR", "torso", b.upper * short.upperR, 180, {
      offset: [armDrop, -shoulderX],
    }),
    bone("forearmR", "upperArmR", b.fore, 0),
    bone("thighL", "hips", b.thigh * short.thighL, 180, {
      along: 0,
      offset: [0, hipX],
      mirror: true,
      foot: true,
    }),
    bone("shinL", "thighL", b.shin * short.shinL, 0, {
      mirror: true,
      foot: true,
    }),
    bone("thighR", "hips", b.thigh * short.thighR, 180, {
      along: 0,
      offset: [0, -hipX],
      foot: true,
    }),
    bone("shinR", "thighR", b.shin * short.shinR, 0, { foot: true }),
  ];
  return { bones, effectors: BIPED_EFFECTORS };
}

/** Where a biped's feet stand: the bottom of its standing box. */
export function bipedGround(b: BipedBuild): { y: number; lift: number } {
  return { y: -standingHeight(b) / 2, lift: b.footY };
}

/** Where the head's middle is along the head bone, from the neck. */
export function headCenter(b: BipedBuild, root: Vec, angle: number): Vec {
  const a = (angle * Math.PI) / 180;
  const d = b.neck + b.r;
  return [root[0] + d * libm.cos(a), root[1] + d * libm.sin(a)];
}

/**
 * A walk, as offsets on a biped facing right: the legs swing in turn,
 * the knee of the leg coming forward bent, the arms swinging against
 * the legs. Facing the viewer, the knees lift in turn instead. A count
 * of 1 is one stride, both legs; it eases in over the first quarter.
 */
export function bipedStride(
  count: number,
  facing: Facing,
): Record<string, number> {
  if (count === 0) {
    return {};
  }
  const a = 2 * Math.PI * gaitPhase(count);
  const ease = clamp(Math.abs(count) * 4);
  const s = libm.sin(a) * ease;
  if (facing === "front") {
    const liftR = Math.max(0, libm.sin(a)) * ease;
    const liftL = Math.max(0, -libm.sin(a)) * ease;
    return {
      thighR: 6 * liftR,
      shinR: -16 * liftR,
      thighL: 6 * liftL,
      shinL: -16 * liftL,
      upperArmR: 4 * liftL,
      upperArmL: 4 * liftR,
    };
  }
  // The near (right) leg swings forward as the far one swings back; the
  // left bones are mirrored, so one number moves both that way.
  const swingR = Math.max(0, libm.cos(a)) * ease;
  const swingL = Math.max(0, -libm.cos(a)) * ease;
  return {
    thighR: 24 * s,
    thighL: 24 * s,
    shinR: -38 * swingR - 6 * ease,
    shinL: 38 * swingL + 6 * ease,
    upperArmR: -20 * s,
    upperArmL: -20 * s,
    forearmR: 14 * ease,
    forearmL: -14 * ease,
    torso: -3 * ease,
  };
}
