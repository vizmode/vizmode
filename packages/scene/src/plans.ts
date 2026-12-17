/**
 * Body plans: ready skeletons for Rig, each a set of bones with the
 * shapes they wear, named poses, the points a reach moves, and the
 * gaits a stride or a wingbeat counts. A plan is where a body starts,
 * not what it must stay: any bone can be resized, recolored, reshaped
 * or removed, and new ones hung from it (rig.ts).
 *
 * The plans are forms, not species: two legs, four legs, wings, and
 * many legs. The biped is Person's own skeleton (biped.ts), its poses
 * Person's, so a Rig and a Person pose alike.
 */

import type { Facing } from "./biped.ts";
import {
  ADULT,
  BIPED_EFFECTORS,
  FRONT,
  JOINT_BONES,
  bipedSkeleton,
  bipedStride,
  lengthsOf,
  poseFor,
} from "./biped.ts";
import type { Bone, Effector } from "./skeleton.ts";
import { bone, gaitPhase } from "./skeleton.ts";
import { clamp } from "./kit.ts";
import * as libm from "./libm.ts";

/** The shapes a bone can wear, each laid along it from root to end. */
export const SHAPES = [
  "limb",
  "taper",
  "oval",
  "box",
  "ball",
  "eye",
  "spike",
  "leaf",
  "none",
] as const;

export type Shape = (typeof SHAPES)[number];

/** What a bone wears. */
export interface Look {
  readonly shape: Shape;
  /** Its width at the root and at the end; most shapes use the first. */
  readonly width: readonly [number, number];
  /**
   * A color, or "body" for the rig's color, "accent" for its accent,
   * "far" for its color in shadow, as a limb on the far side is, or
   * "farAccent" for the accent in shadow.
   */
  readonly color: string;
  /** Drawn over lower layers; within one, in the order listed. */
  readonly layer: number;
}

export interface RigBone extends Bone {
  readonly look: Look;
}

/** A named pose: offsets by bone, and lengths a pose foreshortens. */
export interface PlanPose {
  readonly joints: Readonly<Record<string, number>>;
  readonly lengths?: Readonly<Record<string, number>>;
}

export type RigFacing = "front" | "right" | "left";

export interface Plan {
  readonly bones: readonly RigBone[];
  /** The first is where `amount` carries a pose from. */
  readonly poses: Readonly<Record<string, PlanPose>>;
  readonly effectors: Readonly<Record<string, Effector>>;
  /** A stride's offsets, a count of 1 being one whole stride. */
  readonly stride?: (count: number) => Record<string, number>;
  /** A wingbeat's offsets, a count of 1 being one beat. */
  readonly flap?: (count: number) => Record<string, number>;
  /** Stands on the ground, feet drawn down to it within `plant`. */
  readonly ground: boolean;
  readonly plant: number;
  readonly color: string;
  readonly accent: string;
  readonly facing: RigFacing;
  /** Named points on its bones, anchors beside each bone's own. */
  readonly points?: Readonly<Record<string, BonePoint>>;
}

/**
 * A point on a bone: `at` of the way along it, then `off` [along,
 * across] in scene units, across to its left; so on a back running
 * from rump to withers, across is up.
 */
export interface BonePoint {
  readonly bone: string;
  readonly at: number;
  readonly off: readonly [number, number];
}

export const PLANS = ["biped", "quadruped", "winged", "legs"] as const;

export type PlanName = (typeof PLANS)[number];

/** A bone with a look. */
function rb(
  b: Bone,
  shape: Shape,
  width: number | readonly [number, number],
  color = "body",
  layer = 0,
): RigBone {
  return {
    ...b,
    look: {
      shape,
      // A spike given one width comes to a point.
      width:
        typeof width === "number"
          ? [width, shape === "spike" ? 0 : width]
          : width,
      color,
      layer,
    },
  };
}

/** Each step of a gait eases in over the first quarter of the first. */
function easeIn(count: number): number {
  return clamp(Math.abs(count) * 4);
}

// ----- Two legs ---------------------------------------------------------------

/**
 * The turns of the feet in the poses where the shins leave the upright:
 * facing out, kneeling or lying, each foot lies along its shin; in
 * profile, the kneeling foot lies along the ground behind and the
 * crouching ones stand flat.
 */
const FRONT_FEET: Readonly<Record<string, Record<string, number>>> = {
  kneel: { footL: -80, footR: -80 },
  lie: { footL: -80, footR: -80 },
};
const SIDE_FEET: Readonly<Record<string, Record<string, number>>> = {
  kneel: { footL: 90 },
  crouch: { footL: -48, footR: 48 },
};

/** Person's skeleton, its hands and feet as bones, and its poses. */
function biped(facing: RigFacing): Plan {
  const view: Facing = facing === "front" ? "front" : "right";
  const b = ADULT;
  const looks: Readonly<Record<string, readonly [Shape, number, number]>> = {
    hips: ["none", 0, 0],
    torso: ["box", b.torsoW * 0.9, 0],
    head: ["ball", 2 * b.r, 0],
    upperArmL: ["limb", b.armW, 1],
    forearmL: ["limb", b.armW * 0.9, 1],
    upperArmR: ["limb", b.armW, 1],
    forearmR: ["limb", b.armW * 0.9, 1],
    thighL: ["limb", b.legW, 0],
    shinL: ["limb", b.legW * 0.9, 0],
    thighR: ["limb", b.legW, 0],
    shinR: ["limb", b.legW * 0.9, 0],
  };
  // In profile the right arm and leg are the far ones, as Person draws
  // them: behind the body, a shade darker.
  const front = facing === "front";
  const far = (name: string): boolean => !front && name.endsWith("R");
  const bones: RigBone[] = bipedSkeleton(b, view).bones.map((x) => {
    const [shape, w, layer] = looks[x.name]!;
    return far(x.name)
      ? rb(x, shape, w, "far", -1)
      : rb(x, shape, w, "body", layer);
  });
  // A hand at each wrist and a foot at each ankle, which turn there.
  bones.push(
    rb(
      bone("handL", "forearmL", 2 * b.hand, 0, { mirror: true }),
      "ball",
      2 * b.hand,
      "body",
      1,
    ),
    rb(
      bone("handR", "forearmR", 2 * b.hand, 0),
      "ball",
      2 * b.hand,
      front ? "body" : "far",
      front ? 1 : -1,
    ),
    rb(
      bone("footL", "shinL", 2.2 * b.footX, front ? -80 : 90, { mirror: true }),
      "oval",
      2.2 * b.footY,
      "accent",
    ),
    rb(
      bone("footR", "shinR", 2.2 * b.footX, front ? 80 : 90),
      "oval",
      2.2 * b.footY,
      front ? "accent" : "farAccent",
      front ? 0 : -1,
    ),
  );
  const poses: Record<string, PlanPose> = {};
  for (const name of Object.keys(FRONT)) {
    const p = poseFor(name, view);
    const joints: Record<string, number> = {};
    for (const [j, v] of Object.entries(p.joints)) {
      joints[JOINT_BONES[j as keyof typeof JOINT_BONES]] = v;
    }
    // A foot turns as Person's shoe does: flat on the ground, or along a
    // shin that lies along it.
    Object.assign(joints, (front ? FRONT_FEET : SIDE_FEET)[name] ?? {});
    const l = lengthsOf(p);
    poses[name] = {
      joints,
      lengths: {
        upperArmL: l.upperL,
        upperArmR: l.upperR,
        thighL: l.thighL,
        thighR: l.thighR,
        ...(l.shinL === 1 ? {} : { shinL: l.shinL }),
        ...(l.shinR === 1 ? {} : { shinR: l.shinR }),
      },
    };
  }
  return {
    bones,
    poses,
    effectors: BIPED_EFFECTORS,
    stride: (count) => bipedStride(count, view),
    ground: true,
    plant: 0,
    color: "#9fb4c8",
    accent: "#4a5a78",
    facing,
    // Under the hips, where it sits on something.
    points: { seat: { bone: "hips", at: 0, off: [-b.legW / 2, 0] } },
  };
}

// ----- Four legs --------------------------------------------------------------

/**
 * Four legs in profile, facing right: a back from rump to withers that
 * carries the legs, a neck, a head with a muzzle, an ear and an eye, and
 * a tail. The near legs are drawn over the body and the far ones, a
 * shade darker, behind it.
 */
function quadruped(): Plan {
  const bones: RigBone[] = [
    rb(bone("back", null, 1.5, 4, { offset: [-0.85, 0] }), "oval", 0.78),
    rb(
      bone("neck", "back", 0.5, 52, { along: 0.86, offset: [0, 0.08] }),
      "taper",
      [0.42, 0.3],
    ),
    rb(bone("head", "neck", 0.42, -48), "ball", 0.48),
    rb(
      bone("muzzle", "head", 0.34, -22, { along: 0.55, offset: [0, -0.04] }),
      "oval",
      0.24,
    ),
    rb(
      bone("nose", "muzzle", 0.08, 0, { along: 0.92 }),
      "ball",
      0.09,
      "#2a201c",
    ),
    rb(
      bone("ear", "head", 0.3, 118, { along: 0.35, offset: [0, 0.12] }),
      "leaf",
      0.16,
      "far",
      1,
    ),
    rb(
      bone("eye", "head", 0.08, 0, { along: 0.66, offset: [0.02, 0.08] }),
      "eye",
      0.09,
      "body",
      1,
    ),
    rb(
      bone("tail", "back", 0.34, 150, { along: 0.02, offset: [0, 0.18] }),
      "taper",
      [0.14, 0.11],
    ),
    rb(bone("tailTip", "tail", 0.32, -24), "taper", [0.11, 0.05]),
  ];
  // Legs: hind ones hang from the hips, fore ones from the withers.
  const leg = (end: "Back" | "Front", far: boolean): RigBone[] => {
    const tag = end + (far ? "Far" : "");
    const hind = end === "Back";
    const along = hind ? 0.2 : 0.83;
    const color = far ? "far" : "body";
    const layer = far ? -1 : 1;
    const offset: [number, number] = [far ? (hind ? -0.1 : 0.1) : 0, -0.12];
    return [
      rb(
        bone(`leg${tag}`, "back", hind ? 0.37 : 0.38, hind ? -64 : -94, {
          along,
          offset,
        }),
        "taper",
        hind ? [0.3, 0.18] : [0.22, 0.16],
        color,
        layer,
      ),
      rb(
        bone(`shin${tag}`, `leg${tag}`, hind ? 0.41 : 0.38, hind ? -52 : 0, {
          foot: true,
        }),
        "taper",
        [0.17, 0.13],
        color,
        layer,
      ),
      rb(
        bone(`paw${tag}`, `shin${tag}`, 0.17, hind ? 108 : 86),
        "oval",
        0.1,
        color,
        layer,
      ),
    ];
  };
  bones.push(
    ...leg("Back", true),
    ...leg("Front", true),
    ...leg("Back", false),
    ...leg("Front", false),
  );
  const effectors: Record<string, Effector> = {};
  for (const tag of ["Back", "Front", "BackFar", "FrontFar"]) {
    effectors[`paw${tag}`] = {
      bone: `shin${tag}`,
      chain: [`leg${tag}`, `shin${tag}`],
    };
  }
  const allLegs = (
    thigh: number,
    shin: number,
    hindThigh: number,
    hindShin: number,
  ) => ({
    legFront: thigh,
    shinFront: shin,
    legFrontFar: thigh,
    shinFrontFar: shin,
    legBack: hindThigh,
    shinBack: hindShin,
    legBackFar: hindThigh,
    shinBackFar: hindShin,
  });
  return {
    bones,
    poses: {
      stand: { joints: {} },
      sit: {
        joints: {
          back: 32,
          neck: -26,
          head: -6,
          tail: 40,
          tailTip: 20,
          ...allLegs(-34, 4, -36, 112),
          pawBack: -60,
          pawBackFar: -60,
        },
      },
      lie: {
        joints: {
          neck: -4,
          ...allLegs(30, 62, 45, -108),
          pawFront: -80,
          pawFrontFar: -80,
          tail: 30,
          tailTip: 10,
        },
      },
      bow: {
        joints: {
          back: -16,
          neck: 10,
          head: 6,
          tail: -30,
          ...allLegs(61, 45, 10, 0),
          pawFront: -45,
          pawFrontFar: -45,
        },
      },
      run: {
        joints: {
          back: 8,
          tail: -20,
          legFront: 70,
          shinFront: -60,
          legFrontFar: 60,
          shinFrontFar: -80,
          legBack: -50,
          shinBack: 10,
          legBackFar: -40,
          shinBackFar: 0,
          rise: 0.5,
        },
      },
    },
    effectors,
    stride: (count) => {
      if (count === 0) {
        return {};
      }
      const ease = easeIn(count);
      const out: Record<string, number> = {};
      // A walk: hind, fore, far hind, far fore, a quarter apart, each
      // lifting its foot as it swings forward.
      const leads: Readonly<Record<string, number>> = {
        Back: 0,
        Front: 0.25,
        BackFar: 0.5,
        FrontFar: 0.75,
      };
      for (const [tag, lead] of Object.entries(leads)) {
        const a = 2 * Math.PI * gaitPhase(count + lead);
        const swing = Math.max(0, libm.sin(a));
        out[`leg${tag}`] = 20 * libm.cos(a) * ease;
        out[`shin${tag}`] = (tag.startsWith("Back") ? 36 : -40) * swing * ease;
      }
      out.tail = 8 * libm.sin(2 * Math.PI * gaitPhase(count)) * ease;
      out.neck = 3 * libm.sin(4 * Math.PI * gaitPhase(count)) * ease;
      return out;
    },
    ground: true,
    plant: 0.12,
    color: "#d9a066",
    accent: "#2a201c",
    facing: "right",
    // On top of the back, behind the withers, where a rider sits.
    points: { saddle: { bone: "back", at: 0.62, off: [0, 0.39] } },
  };
}

// ----- Wings ------------------------------------------------------------------

/**
 * A winged body in profile, facing right: an upright body, a head with
 * a beak and an eye, two wings of two bones each folded along the back,
 * a tail, and two legs with feet.
 */
function winged(): Plan {
  const wing = (far: boolean): RigBone[] => {
    const tag = far ? "Far" : "";
    const color = far ? "far" : "body";
    const layer = far ? -1 : 1;
    return [
      rb(
        bone(`wing${tag}`, "body", 0.56, 178, {
          along: 0.8,
          offset: [0, far ? 0.24 : 0.14],
        }),
        "leaf",
        0.44,
        color,
        layer,
      ),
      rb(
        bone(`wingTip${tag}`, `wing${tag}`, 0.52, 4, { along: 0.88 }),
        "leaf",
        0.3,
        color,
        layer,
      ),
    ];
  };
  const leg = (far: boolean): RigBone[] => {
    const tag = far ? "Far" : "";
    const color = far ? "farAccent" : "accent";
    const layer = far ? -1 : 1;
    return [
      rb(
        bone(`leg${tag}`, "body", 0.44, -122, {
          along: 0.46,
          offset: [far ? 0.08 : 0, -0.3],
          foot: true,
        }),
        "limb",
        0.055,
        color,
        layer,
      ),
      rb(bone(`foot${tag}`, `leg${tag}`, 0.2, 98), "limb", 0.05, color, layer),
    ];
  };
  const bones: RigBone[] = [
    ...wing(true),
    ...leg(true),
    rb(bone("tail", "body", 0.7, 176, { along: 0.08 }), "leaf", 0.3),
    rb(bone("body", null, 1.2, 28, { offset: [-0.6, -0.12] }), "oval", 0.82),
    rb(
      bone("neck", "body", 0.14, 40, { along: 0.86, offset: [0, 0.16] }),
      "taper",
      [0.44, 0.4],
    ),
    // The beak grows from the front of the face at the eye's height,
    // its base under the head's outline, never out of the cheek.
    rb(
      bone("beak", "head", 0.46, -4, { along: 0.86, offset: [0, 0.01] }),
      "spike",
      0.16,
      "accent",
    ),
    rb(bone("head", "neck", 0.58, -68), "ball", 0.58),
    rb(
      bone("eye", "head", 0.13, 8, { along: 0.56, offset: [0.02, 0.07] }),
      "eye",
      0.12,
    ),
    ...leg(false),
    ...wing(false),
  ];
  return {
    bones,
    poses: {
      perch: { joints: {} },
      fly: {
        joints: {
          body: -24,
          tail: 20,
          neck: -14,
          head: 38,
          wing: -72,
          wingTip: 16,
          wingFar: -62,
          wingTipFar: 12,
          leg: -40,
          foot: -100,
          legFar: -40,
          footFar: -100,
          rise: 1.1,
        },
        lengths: { wing: 1.2, wingTip: 1.3, wingFar: 1.2, wingTipFar: 1.3 },
      },
      glide: {
        joints: {
          body: -24,
          tail: 20,
          neck: -14,
          head: 38,
          wing: -34,
          wingTip: 8,
          wingFar: -26,
          wingTipFar: 6,
          leg: -40,
          foot: -100,
          legFar: -40,
          footFar: -100,
          rise: 1.1,
        },
        lengths: { wing: 1.2, wingTip: 1.3, wingFar: 1.2, wingTipFar: 1.3 },
      },
      peck: {
        joints: { body: -48, tail: 40, leg: 48, legFar: 48 },
      },
    },
    effectors: {
      foot: { bone: "leg", chain: ["leg"] },
      footFar: { bone: "legFar", chain: ["legFar"] },
    },
    stride: (count) => {
      if (count === 0) {
        return {};
      }
      const a = 2 * Math.PI * gaitPhase(count);
      const ease = easeIn(count);
      return {
        leg: 18 * libm.sin(a) * ease,
        legFar: -18 * libm.sin(a) * ease,
        foot: -24 * Math.max(0, libm.cos(a)) * ease,
        footFar: -24 * Math.max(0, -libm.cos(a)) * ease,
        neck: 8 * libm.sin(2 * a) * ease,
      };
    },
    flap: (count) => {
      if (count === 0) {
        return {};
      }
      // Down and up again each beat, the tip trailing the stroke.
      const a = 2 * Math.PI * gaitPhase(count);
      const ease = easeIn(count);
      const down = 50 * libm.sin(a) * ease;
      const lag = 26 * libm.sin(a - 0.9) * ease;
      return {
        wing: down,
        wingTip: lag,
        wingFar: down,
        wingTipFar: lag,
      };
    },
    ground: true,
    plant: 0,
    color: "#7a6858",
    accent: "#e2b24a",
    facing: "right",
  };
}

// ----- Many legs --------------------------------------------------------------

/**
 * A body on many legs in profile, facing right: a thorax carrying
 * `pairs` pairs of legs, each a thigh rising from the body and a shin
 * reaching down to the ground, a head with feelers before it and a
 * rounded abdomen behind. One pair or six; three is an insect's count,
 * four a spider's, more a crawling chain.
 */
function legs(pairs: number): Plan {
  const n = Math.max(1, Math.min(12, Math.round(pairs)));
  const span = Math.max(0.7, 0.3 * n);
  const bones: RigBone[] = [];
  const near: RigBone[] = [];
  const far: RigBone[] = [];
  for (let i = 1; i <= n; i++) {
    const along = n === 1 ? 0.5 : 0.85 - (0.7 * (i - 1)) / (n - 1);
    // Front legs arch forward, hind ones back, middle ones up and over:
    // each thigh rises from the body and its shin comes down outside it.
    const spread = n === 1 ? 0 : 1 - (2 * (i - 1)) / (n - 1);
    const thigh = spread >= 0 ? 60 - 25 * spread : 60 - 85 * spread;
    const knee = spread >= 0 ? -150 + 55 * spread : -150 + 115 * spread;
    for (const isFar of [true, false]) {
      const tag = `${i}${isFar ? "Far" : ""}`;
      const color = isFar ? "far" : "body";
      const out = isFar ? far : near;
      out.push(
        rb(
          bone(`leg${tag}`, "body", 0.42, thigh + (isFar ? -6 : 0), {
            along,
            offset: [isFar ? 0.04 : 0, isFar ? 0.02 : -0.06],
          }),
          "taper",
          [0.11, 0.08],
          color,
          isFar ? -1 : 1,
        ),
        rb(
          bone(`shin${tag}`, `leg${tag}`, 0.8, knee, { foot: true }),
          "taper",
          [0.08, 0.03],
          color,
          isFar ? -1 : 1,
        ),
      );
    }
  }
  bones.push(
    ...far,
    rb(bone("body", null, span, 0, { offset: [-span / 2, 0] }), "oval", 0.42),
    rb(bone("tail", "body", 0.75, 186, { along: 0.02 }), "oval", 0.56),
    rb(bone("head", "body", 0.34, -6, { along: 1 }), "ball", 0.34),
    rb(
      bone("eye", "head", 0.1, 10, { along: 0.6, offset: [0.03, 0.06] }),
      "eye",
      0.12,
      "body",
      1,
    ),
    rb(
      bone("feeler", "head", 0.5, 62, { along: 0.7, offset: [0, 0.12] }),
      "taper",
      [0.04, 0.015],
      "body",
      1,
    ),
    rb(
      bone("feelerTip", "feeler", 0.3, -40),
      "taper",
      [0.03, 0.012],
      "body",
      1,
    ),
    ...near,
  );
  const effectors: Record<string, Effector> = {};
  for (let i = 1; i <= n; i++) {
    for (const t of ["", "Far"]) {
      effectors[`foot${i}${t}`] = {
        bone: `shin${i}${t}`,
        chain: [`leg${i}${t}`, `shin${i}${t}`],
      };
    }
  }
  // Every leg drawn in, the body lowered toward the ground.
  const crouch: Record<string, number> = {};
  for (let i = 1; i <= n; i++) {
    for (const t of ["", "Far"]) {
      crouch[`leg${i}${t}`] = 18;
      crouch[`shin${i}${t}`] = -14;
    }
  }
  return {
    bones,
    poses: {
      stand: { joints: {} },
      crouch: {
        joints: crouch,
      },
      rear: {
        joints: { body: 22, head: -12, feeler: 20, tail: -16 },
      },
    },
    effectors,
    stride: (count) => {
      if (count === 0) {
        return {};
      }
      // Alternating sets: odd legs on the near side with even ones on
      // the far side step together, then the others, as six legs walk
      // in tripods and a chain of them ripples.
      const ease = easeIn(count);
      const out: Record<string, number> = {};
      for (let i = 1; i <= n; i++) {
        for (const isFar of [false, true]) {
          const set = (i + (isFar ? 1 : 0)) % 2;
          const a = 2 * Math.PI * gaitPhase(count + set / 2);
          const tag = `${i}${isFar ? "Far" : ""}`;
          out[`leg${tag}`] =
            -16 * libm.cos(a) * ease + 14 * Math.max(0, libm.sin(a)) * ease;
          out[`shin${tag}`] = 10 * Math.max(0, libm.sin(a)) * ease;
        }
      }
      out.feeler = 6 * libm.sin(4 * Math.PI * gaitPhase(count)) * ease;
      return out;
    },
    ground: true,
    plant: 0.1,
    color: "#5f7d52",
    accent: "#2c2a26",
    facing: "right",
  };
}

/** A plan by name, for a facing; `pairs` counts the many-legged plan's legs. */
export function planOf(
  name: PlanName,
  facing: RigFacing | undefined,
  pairs: number,
): Plan {
  switch (name) {
    case "biped":
      return biped(facing ?? "front");
    case "quadruped":
      return quadruped();
    case "winged":
      return winged();
    case "legs":
      return legs(pairs);
  }
}
