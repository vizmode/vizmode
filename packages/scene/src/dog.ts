/**
 * Dog: a friendly dog in profile whose body says how it feels, for
 * explainers about pets and their body language.
 *
 * Three numbers carry its feelings, so a param can move it between
 * them: unease (relaxed to frightened: it sinks, its rear lowest, its
 * ears pin back, its tail tucks and the whites of its eyes show), alert
 * (head up, ears up, tail high) and pant (mouth open, tongue out). A
 * mood names a mix of the three, and any of them given alone wins over
 * the mood's. Wag and lick count tail wags and tongue flicks, so a
 * param animated from 0 to 3 wags three times.
 *
 * The body is placed by the heights of its shoulders and hips over the
 * ground, and each leg reaches the ground by two-bone inverse
 * kinematics: crouching, sitting and lying bend the legs by themselves
 * rather than each pose spelling every joint out.
 *
 * Like Person, it keeps its true colors in a light theme.
 */

import { component, z } from "./component.ts";
import type { Element, Opts } from "./draw.ts";
import {
  circle,
  curve,
  edgeOf,
  ellipse,
  group,
  line,
  mix,
  named,
  path,
  polygon,
  turn,
} from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";

/** Coats by name; any color is taken as well. */
export const FUR: Readonly<Record<string, string>> = {
  tan: "#d9a066",
  golden: "#e6b45c",
  cream: "#efdcb8",
  brown: "#8a5a36",
  black: "#3a3330",
  gray: "#9a9590",
  white: "#f2eee6",
};

const DARK = "#231a16";
const NOSE = "#2a201c";
const TONGUE = "#e67887";
const SCLERA = "#fbfaf7";
const EDGE = 0.032;

/** Where the paws stand: the bottom of the layout box. */
const GROUND = -0.95;

/** Leg segments: upper and lower, front and hind. */
const FRONT = [0.38, 0.38] as const;
const HIND = [0.37, 0.41] as const;

/** A mood: how uneasy, how alert, how much panting. */
interface Feeling {
  readonly unease: number;
  readonly alert: number;
  readonly pant: number;
}

const MOODS: Readonly<Record<string, Feeling>> = {
  relaxed: { unease: 0, alert: 0, pant: 0.5 },
  happy: { unease: 0, alert: 0.3, pant: 1 },
  alert: { unease: 0, alert: 1, pant: 0 },
  anxious: { unease: 0.6, alert: 0.2, pant: 0 },
  afraid: { unease: 1, alert: 0, pant: 0 },
};

export const DOG_MOODS = Object.keys(MOODS);

/**
 * Each pose as heights of the shoulders and hips over the ground, and
 * where the front and hind paws stand, forward of them.
 */
interface Stance {
  readonly shoulderH: number;
  readonly hipH: number;
  readonly hipX: number;
  readonly front: number;
  readonly hind: number;
  /** The tail's angle when relaxed, degrees from pointing forward. */
  readonly tail: number;
}

const STANCES: Readonly<Record<string, Stance>> = {
  stand: {
    shoulderH: 0.78,
    hipH: 0.8,
    hipX: -0.6,
    front: 0.03,
    hind: -0.06,
    tail: 140,
  },
  sit: {
    shoulderH: 0.8,
    hipH: 0.24,
    hipX: -0.36,
    front: 0.08,
    hind: 0.38,
    tail: 188,
  },
  lie: {
    shoulderH: 0.3,
    hipH: 0.28,
    hipX: -0.6,
    front: 0.66,
    hind: 0.4,
    tail: 182,
  },
  bow: {
    shoulderH: 0.3,
    hipH: 0.82,
    hipX: -0.6,
    front: 0.62,
    hind: -0.06,
    tail: 108,
  },
};

export const DOG_POSES = Object.keys(STANCES);

export const DOG_JOINTS = ["ears", "tail", "head"] as const;

const props = z.object({
  mood: z.string().default("relaxed"),
  /** 0 relaxed to 1 frightened; given, it wins over the mood's. */
  unease: z.number().optional(),
  /** 0 to 1: head, ears and tail up. */
  alert: z.number().optional(),
  /** 0 to 1: mouth open, tongue out. */
  pant: z.number().optional(),
  pose: z.string().default("stand"),
  /** Counts tail wags: each whole number is one wag. */
  wag: z.number().default(0),
  /** Counts tongue flicks over the nose: each whole number is one. */
  lick: z.number().default(0),
  /** Degrees added: ears (positive turns them back), tail (up), head (up). */
  joints: z.record(z.string(), z.number()).default({}),
  ears: z.enum(["floppy", "pointy"]).default("floppy"),
  color: z.string().default("tan"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

function feeling(p: Props): Feeling {
  const mood = MOODS[p.mood];
  if (mood === undefined) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, DOG_MOODS)}; a Dog's moods are ${DOG_MOODS.join(", ")}`,
      "mood",
    );
  }
  return {
    unease: clamp(p.unease ?? mood.unease),
    alert: clamp(p.alert ?? mood.alert),
    pant: clamp(p.pant ?? mood.pant),
  };
}

function stanceOf(p: Props): Stance {
  const s = STANCES[p.pose];
  if (s === undefined) {
    throw new RenderError(
      `there is no pose "${p.pose}"${suggest(p.pose, DOG_POSES)}; a Dog's poses are ${DOG_POSES.join(", ")}`,
      "pose",
    );
  }
  for (const k of Object.keys(p.joints)) {
    if (!(DOG_JOINTS as readonly string[]).includes(k)) {
      throw new RenderError(
        `a Dog has no joint "${k}"${suggest(k, DOG_JOINTS)}; its joints are ${DOG_JOINTS.join(", ")}`,
        `joints.${k}`,
      );
    }
  }
  return s;
}

function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

/**
 * Two-bone inverse kinematics: the joint between segments `a` and `b`
 * from `root` toward `target`, bending to the side `bend` (1 forward,
 * -1 back). A target out of reach straightens the leg toward it.
 */
export function reach(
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
  const angle = bend * Math.acos(cos);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const joint: Vec = [
    root[0] + a * (ux * c - uy * s),
    root[1] + a * (ux * s + uy * c),
  ];
  const end: Vec = [root[0] + ux * d, root[1] + uy * d];
  return { joint, end };
}

/** The dog's skeleton for its props, facing right. */
export function dogRig(raw: unknown) {
  const p = props.parse(raw);
  return solve(p);
}

function solve(p: Props) {
  const st = stanceOf(p);
  const f = feeling(p);
  const u = f.unease;
  const al = f.alert * (1 - u);
  // Fear lowers the whole dog, its rear most, and shifts it back.
  const shoulderH = st.shoulderH - 0.12 * u * (st.shoulderH > 0.5 ? 1 : 0.3);
  const hipH = st.hipH - 0.22 * u * (st.hipH > 0.5 ? 1 : 0.2);
  const shoulder: Vec = [0.45 - 0.06 * u, GROUND + shoulderH];
  const hip: Vec = [st.hipX - 0.06 * u, GROUND + hipH];
  // The head hangs lower with fear and lifts when alert; joints.head
  // swings it up about the shoulder.
  const head: Vec = add(
    shoulder,
    turn([0.46 - 0.1 * u, 0.66 - 0.36 * u + 0.1 * al], p.joints.head ?? 0),
  );
  const { phase: wagPhase } = cycle(p.wag);
  const wag =
    p.wag === 0 ? 0 : 24 * Math.sin(2 * Math.PI * wagPhase) * (1 - 0.6 * u);
  const tailAngle =
    st.tail + lerp(0, 95, u) - 30 * al + wag - (p.joints.tail ?? 0);
  const earsBack = lerp(-6, 80, u) - 22 * al + (p.joints.ears ?? 0);
  return { st, f, u, al, shoulder, hip, head, tailAngle, earsBack };
}

function filled(fill: string, extra: Opts = {}): Opts {
  return { fill, stroke: edgeOf(fill), width: EDGE, ...extra };
}

/** A leg: a thick stroke from hip or shoulder through its joint to a paw. */
function leg(
  key: string,
  root: Vec,
  paw: Vec,
  upper: number,
  lower: number,
  bend: 1 | -1,
  width: number,
  fur: string,
): Element {
  const { joint, end } = reach(root, paw, upper, lower, bend);
  const pts: Vec[] = [root, joint, end];
  return group({ key }, [
    path(P.polyline(pts), {
      key: `${key}Edge`,
      color: edgeOf(fur),
      width: width + 2 * EDGE,
    }),
    path(P.polyline(pts), { key: `${key}Fill`, color: fur, width }),
    ellipse(0.12, 0.065, {
      key: `${key}Paw`,
      at: [end[0] + 0.06, end[1] - 0.01],
      ...filled(fur),
    }),
  ]);
}

function drawDog(p: Props): Element[] {
  const r = solve(p);
  const { shoulder, hip, head, u, al } = r;
  const fur = named(p.color, FUR);
  const far = mix(fur, "#140f0c", 0.22);
  const earFur = mix(fur, "#140f0c", 0.3);
  const ground = GROUND + 0.065;
  const out: Element[] = [];

  // The tail, from the rump: a tapering curve that curls a little.
  const tailRoot: Vec = add(hip, [-0.32, 0.2]);
  const ta = r.tailAngle;
  const tailPts: Vec[] = [
    tailRoot,
    add(tailRoot, turn([0.38, 0], ta)),
    add(tailRoot, turn([0.7, 0], ta - 18 + 12 * u)),
  ];
  out.push(
    group({ key: "tail" }, [
      curve(tailPts, {
        key: "tailEdge",
        color: edgeOf(fur),
        width: 0.15 + 2 * EDGE,
      }),
      curve(tailPts, { key: "tailFill", color: fur, width: 0.15 }),
    ]),
  );

  // Far legs, darker, behind the body.
  out.push(
    leg(
      "legBackFar",
      add(hip, [-0.12, 0]),
      [hip[0] + r.st.hind - 0.16, ground],
      HIND[0],
      HIND[1],
      1,
      0.2,
      far,
    ),
    leg(
      "legFrontFar",
      add(shoulder, [0.12, 0]),
      [shoulder[0] + r.st.front + 0.14, ground],
      FRONT[0],
      FRONT[1],
      -1,
      0.16,
      far,
    ),
  );

  // The body: an ellipse through shoulder and hip, a little above both.
  const mid: Vec = [
    (shoulder[0] + hip[0]) / 2,
    (shoulder[1] + hip[1]) / 2 + 0.2,
  ];
  const span = Math.hypot(shoulder[0] - hip[0], shoulder[1] - hip[1]);
  const tilt =
    (Math.atan2(shoulder[1] - hip[1], shoulder[0] - hip[0]) * 180) / Math.PI;
  // The neck: from the chest up to the back of the head.
  out.push(
    polygon(
      [
        add(shoulder, [-0.22, 0.42]),
        add(head, [-0.26, 0.06]),
        add(head, [0.04, -0.27]),
        add(shoulder, [0.3, 0.02]),
      ],
      { key: "neck", ...filled(fur) },
    ),
  );
  out.push(
    ellipse(span / 2 + 0.42, 0.42, {
      key: "body",
      at: mid,
      rotate: tilt,
      ...filled(fur),
    }),
  );
  // Near legs over the body, the hind one with a haunch.
  out.push(
    ellipse(0.32, 0.37, {
      key: "haunch",
      at: add(hip, [0.02, 0.1]),
      rotate: tilt,
      ...filled(fur),
    }),
    leg(
      "legBack",
      hip,
      [hip[0] + r.st.hind, ground],
      HIND[0],
      HIND[1],
      1,
      0.22,
      fur,
    ),
    leg(
      "legFront",
      shoulder,
      [shoulder[0] + r.st.front, ground],
      FRONT[0],
      FRONT[1],
      -1,
      0.18,
      fur,
    ),
  );
  // Cover the neck's seam with the body where they meet.
  out.push(
    polygon(
      [
        add(shoulder, [-0.18, 0.38]),
        add(head, [-0.2, 0.04]),
        add(head, [0.04, -0.2]),
        add(shoulder, [0.24, 0.06]),
      ],
      { key: "neckFill", fill: fur, stroke: null },
    ),
  );

  // The head, its parts placed from its center.
  const h = (v: Vec): Vec => add(head, v);
  const earRoot = h([-0.15, 0.2]);
  const ear =
    p.ears === "floppy"
      ? group({ key: "ear", at: earRoot, rotate: -r.earsBack }, [
          ellipse(0.1, 0.22, {
            key: "flap",
            at: [0, -0.17],
            ...filled(earFur),
          }),
        ])
      : polygon(
          [
            [-0.12, 0],
            [0.02, 0.36],
            [0.13, 0],
          ],
          {
            key: "ear",
            at: h([-0.06, 0.16]),
            rotate: r.earsBack * 0.8,
            ...filled(earFur),
          },
        );
  // A pointy ear stands behind the head; a floppy one hangs over it.
  if (p.ears === "pointy") {
    out.push(ear);
  }
  out.push(circle(0.3, { key: "head", at: head, ...filled(fur) }));
  out.push(
    ellipse(0.27, 0.16, { key: "snout", at: h([0.33, -0.09]), ...filled(fur) }),
  );
  out.push(
    ellipse(0.24, 0.13, {
      key: "snoutFill",
      at: h([0.24, -0.06]),
      fill: fur,
      stroke: null,
    }),
  );

  // The mouth: a line under the snout, opening into a pant.
  const pant = r.f.pant * (1 - u);
  const { phase } = cycle(p.lick);
  const flick =
    p.lick > 0 && phase < 0.4 ? Math.sin((Math.PI * phase) / 0.4) : 0;
  const corner = h([0.14, -0.17]);
  const lip = h([0.54, -0.18]);
  if (pant > 0.05) {
    const jaw = h([0.5, -0.2 - 0.16 * pant]);
    out.push(
      polygon([corner, lip, jaw], {
        key: "mouthOpen",
        fill: "#5e2a2c",
        stroke: edgeOf(fur),
        width: EDGE,
      }),
      curve(
        [
          h([0.28, -0.2]),
          h([0.42, -0.3 - 0.18 * pant]),
          h([0.36, -0.42 - 0.22 * pant]),
        ],
        { key: "tongue", color: TONGUE, width: 0.11 },
      ),
    );
  }
  if (flick > 0.03) {
    out.push(
      curve(
        [
          h([0.42, -0.18]),
          h([0.58 + 0.12 * flick, -0.16 + 0.06 * flick]),
          h([0.56 + 0.18 * flick, -0.1 + 0.26 * flick]),
        ],
        { key: "lickTongue", color: TONGUE, width: 0.09 },
      ),
    );
  }
  out.push(
    curve([lip, h([0.38, -0.2 + 0.03 * u]), corner], {
      key: "mouth",
      color: DARK,
      width: 0.03,
    }),
  );
  out.push(
    ellipse(0.075, 0.058, {
      key: "nose",
      at: h([0.6, -0.02]),
      fill: NOSE,
      stroke: null,
    }),
  );

  // The eye: fear shows its whites as it looks away.
  const eyeAt = h([0.13, 0.07]);
  const white = clamp((u - 0.4) * 2.2);
  if (white > 0.02) {
    out.push(
      ellipse(0.075, 0.058, {
        key: "eyeWhite",
        at: eyeAt,
        fill: SCLERA,
        stroke: edgeOf(fur),
        width: 0.015,
        opacity: white,
      }),
    );
  }
  out.push(
    circle(0.05, {
      key: "eye",
      at: add(eyeAt, [0.015 - 0.035 * white, 0]),
      fill: DARK,
      stroke: null,
    }),
  );
  out.push(
    circle(0.016, {
      key: "glint",
      at: add(eyeAt, [0.03 - 0.035 * white, 0.018]),
      fill: SCLERA,
      stroke: null,
    }),
  );
  const brow = 0.05 * u - 0.03 * al;
  out.push(
    line(
      add(eyeAt, [-0.09, 0.1 + brow]),
      add(eyeAt, [0.07, 0.1 - brow * 0.4]),
      {
        key: "brow",
        color: edgeOf(fur),
        width: 0.03,
      },
    ),
  );
  if (p.ears === "floppy") {
    out.push(ear);
  }
  const body = group(
    {
      key: "dog",
      trueColor: true,
      ...(p.facing === "left" ? { scale: [-1, 1] as Vec } : {}),
    },
    out,
  );
  return [body];
}

/** The layout box: the standing dog, the same in every pose and mood. */
const BOUNDS = [-1.6, GROUND, 1.6, 1.0] as const;

export const Dog = component({
  describe:
    "A friendly dog in profile whose body says how it feels. mood: relaxed, happy, alert, anxious, afraid; or drive it directly: unease (0 relaxed to 1 frightened: it sinks, ears pin back, tail tucks, the whites of its eyes show), alert (0 to 1: head, ears and tail up) and pant (0 to 1: mouth open, tongue out), each winning over the mood. wag and lick count tail wags and tongue flicks: animate a param from 0 to 3 for three. pose: stand, sit, lie, bow (a play bow). joints adds degrees to ears (back), tail (up) and head (up). ears: floppy or pointy; color: tan, golden, cream, brown, black, gray, white or a color; facing: right or left. Anchors: mouth, nose, eye, ear, head (its top), tail (its tip), paw; keyed parts include head, ear, eye, mouth, snout, nose, body, tail, legFront, legBack.",
  props,
  render: (p: Props) => drawDog(p),
  anchors: (p: Props) => {
    const r = solve(p);
    const h = (v: Vec): Vec => add(r.head, v);
    const tailRoot = add(r.hip, [-0.32, 0.2]);
    const flip = (v: Vec): Vec => (p.facing === "left" ? [-v[0], v[1]] : v);
    const out: Record<string, Vec> = {
      mouth: h([0.52, -0.19]),
      nose: h([0.62, -0.02]),
      eye: h([0.13, 0.07]),
      // The middle of the ear, wherever it has turned.
      ear:
        p.ears === "floppy"
          ? add(h([-0.15, 0.2]), turn([0, -0.17], -r.earsBack))
          : add(h([-0.06, 0.16]), turn([0.01, 0.12], r.earsBack * 0.8)),
      head: h([0, 0.3]),
      tail: add(tailRoot, turn([0.7, 0], r.tailAngle - 18 + 12 * r.u)),
      paw: [r.shoulder[0] + r.st.front + 0.06, GROUND + 0.05],
    };
    return Object.fromEntries(
      Object.entries(out).map(([k, v]) => [k, flip(v)]),
    );
  },
  bounds: () => BOUNDS,
});
