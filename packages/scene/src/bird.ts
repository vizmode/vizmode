/**
 * Bird: a songbird, an owl or a hawk, perched, pecking or flying, for
 * stories about what birds eat, how they fly, and what an owl does
 * with a mouse.
 *
 * It is drawn as Dog is: outlined fills in the cartoon's own colors,
 * each part keyed so a lesson can point at it ("owl.beak", "owl.wing",
 * "owl.eye"), and a few numbers a param can drive: `wings` raises the
 * wings, `flap` counts wingbeats, `beak` opens the beak, `eyes` shuts
 * them, `head` tips the head and `neck` stretches it. The parts turn
 * about their own joints rather than being drawn where they land, so a
 * change of pose swings a wing round its shoulder instead of morphing
 * it across.
 *
 * An owl faces the viewer: its facial disc and both eyes look out of
 * the picture whichever way its body faces, as owls do. A songbird and
 * a hawk are drawn in profile.
 *
 * It keeps its true colors in a light theme, as the figures do. An
 * invisible path keyed "gullet" runs from prey held before the beak,
 * through the gape, down to the belly, so prey placed
 * {"along": "owl.gullet"} is swallowed head first.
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
  path,
  polygon,
  turn,
} from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";

const EDGE = 0.03;
const DARK = "#1d1512";
const SCLERA = "#fbfaf7";

/** Where the feet stand: the bottom of the layout box. */
const GROUND = -0.95;

// ----- Kinds and plumage ----------------------------------------------------

interface Build {
  /** The body's half-length and half-depth, and its tilt at rest. */
  readonly along: number;
  readonly across: number;
  readonly tilt: number;
  readonly head: number;
  /** How far the body's middle sits over the ground when perched. */
  readonly rise: number;
  readonly beak: "short" | "hook";
  /** The beak's length, from the face. */
  readonly bill: number;
  readonly face: "profile" | "front";
  readonly wing: number;
  readonly tail: number;
  readonly leg: number;
  /** The plumage it takes when given none. */
  readonly plumage: string;
  readonly bounds: readonly [number, number, number, number];
}

const KINDS: Readonly<Record<string, Build>> = {
  songbird: {
    along: 0.6,
    across: 0.42,
    tilt: 26,
    head: 0.29,
    rise: 0.84,
    beak: "short",
    bill: 0.26,
    face: "profile",
    wing: 0.86,
    tail: 0.66,
    leg: 0.34,
    plumage: "robin",
    bounds: [-1.15, GROUND, 1.05, 0.8],
  },
  owl: {
    along: 0.78,
    across: 0.56,
    tilt: 82,
    head: 0.47,
    rise: 0.86,
    beak: "hook",
    bill: 0.16,
    face: "front",
    wing: 1.08,
    tail: 0.26,
    leg: 0.12,
    plumage: "tawny",
    bounds: [-0.8, GROUND, 0.85, 1.45],
  },
  hawk: {
    along: 0.74,
    across: 0.46,
    tilt: 58,
    head: 0.3,
    rise: 1.0,
    beak: "hook",
    bill: 0.24,
    face: "profile",
    wing: 1.12,
    tail: 0.78,
    leg: 0.28,
    plumage: "redtail",
    bounds: [-1.0, GROUND, 0.95, 1.15],
  },
};

export const BIRD_KINDS = Object.keys(KINDS);

/** A bird's colors: its back and wings, its breast, its face, its legs. */
interface Plumage {
  readonly back: string;
  readonly breast: string;
  readonly face: string;
  readonly legs: string;
  readonly beak: string;
}

export const PLUMAGE: Readonly<Record<string, Plumage>> = {
  robin: {
    back: "#7a6858",
    breast: "#e07b3e",
    face: "#5e5046",
    legs: "#a58670",
    beak: "#e2b24a",
  },
  sparrow: {
    back: "#8b6542",
    breast: "#dccbb0",
    face: "#a68866",
    legs: "#b39279",
    beak: "#6b5a4a",
  },
  bluebird: {
    back: "#4f7fc4",
    breast: "#d98b50",
    face: "#4f7fc4",
    legs: "#5a5552",
    beak: "#3a3533",
  },
  cardinal: {
    back: "#c3382f",
    breast: "#d8483c",
    face: "#c3382f",
    legs: "#a27c6c",
    beak: "#ef8a3a",
  },
  canary: {
    back: "#e7c43c",
    breast: "#f2d75a",
    face: "#e7c43c",
    legs: "#c6a689",
    beak: "#e8a874",
  },
  crow: {
    back: "#2f2b2c",
    breast: "#3a3536",
    face: "#2f2b2c",
    legs: "#3a3536",
    beak: "#2a2627",
  },
  tawny: {
    back: "#a5764a",
    breast: "#e3cfa6",
    face: "#efe2c6",
    legs: "#c9a56e",
    beak: "#4f4843",
  },
  barn: {
    back: "#d1a25e",
    breast: "#f6efe2",
    face: "#fbf6ec",
    legs: "#e8dcc4",
    beak: "#d9c8a8",
  },
  snowy: {
    back: "#eeebe4",
    breast: "#f8f6f1",
    face: "#fbfaf6",
    legs: "#eeebe4",
    beak: "#3a3533",
  },
  redtail: {
    back: "#7b5434",
    breast: "#efe3cc",
    face: "#8c6442",
    legs: "#e8c140",
    beak: "#3b3430",
  },
};

/** A plumage by name, or a back of any color over a paler breast. */
function plumageOf(name: string): Plumage {
  return (
    PLUMAGE[name] ?? {
      back: name,
      breast: mix(name, "#fbf7ee", 0.55),
      face: name,
      legs: "#a58670",
      beak: "#e2b24a",
    }
  );
}

/** Each pose: how it tilts and where its wings and legs go. */
interface Pose {
  /** Degrees added to the kind's tilt. */
  readonly tilt: number;
  /** Or the tilt itself, whatever the kind's. */
  readonly level?: number;
  /** Raised over its perched height. */
  readonly lift: number;
  /** The wings' spread (0 folded, 1 open) and angle above the back. */
  readonly spread: number;
  readonly raise: number;
  /** 0 standing on the ground, 1 tucked up in flight. */
  readonly tuck: number;
}

const POSES: Readonly<Record<string, Pose>> = {
  perch: { tilt: 0, lift: 0, spread: 0, raise: 0, tuck: 0 },
  peck: { tilt: -40, lift: -0.1, spread: 0, raise: 0, tuck: 0 },
  // Every kind flies level, however upright it perches.
  fly: { tilt: 0, level: 6, lift: 0.22, spread: 1, raise: 55, tuck: 1 },
};

export const BIRD_POSES = Object.keys(POSES);

const props = z.object({
  kind: z.string().default("songbird"),
  pose: z.string().default("perch"),
  /** 0 folded to 1 raised high; given, it wins over the pose's. */
  wings: z.number().optional(),
  /** Counts wingbeats: each whole number is one beat, up and down. */
  flap: z.number().default(0),
  /** 0 closed to 1 open wide. */
  beak: z.number().default(0),
  /** 1 open to 0 shut. */
  eyes: z.number().default(1),
  /** Degrees the head tips up (negative, down). */
  head: z.number().default(0),
  /** 0 to 1: the neck stretched up, as in a gulp. */
  neck: z.number().default(0),
  /** A plumage by name, or any color for its back. */
  color: z.string().optional(),
  /** Draws a branch under its feet. */
  perch: z.boolean().default(false),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

function buildOf(p: Props): Build {
  const b = KINDS[p.kind];
  if (b === undefined) {
    throw new RenderError(
      `there is no bird "${p.kind}"${suggest(p.kind, BIRD_KINDS)}; a Bird's kinds are ${BIRD_KINDS.join(", ")}`,
      "kind",
    );
  }
  return b;
}

function poseOf(p: Props): Pose {
  const pose = POSES[p.pose];
  if (pose === undefined) {
    throw new RenderError(
      `there is no pose "${p.pose}"${suggest(p.pose, BIRD_POSES)}; a Bird's poses are ${BIRD_POSES.join(", ")}`,
      "pose",
    );
  }
  return pose;
}

function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

function scaled(v: Vec, k: number): Vec {
  return [v[0] * k, v[1] * k];
}

/**
 * The bird's skeleton for its props, facing right: the body's middle
 * and axes, and where the head, shoulder, rump, gape and hips are.
 */
function solve(p: Props) {
  const b = buildOf(p);
  const pose = poseOf(p);
  const tilt = pose.level ?? b.tilt + pose.tilt;
  const rad = (tilt * Math.PI) / 180;
  const u: Vec = [Math.cos(rad), Math.sin(rad)];
  const n: Vec = [-Math.sin(rad), Math.cos(rad)];
  const at = (a: number, c: number): Vec =>
    add(body, add(scaled(u, a), scaled(n, c)));
  const body: Vec = [0, GROUND + b.rise + pose.lift];
  // The head sits on the front of the body, a little above its axis;
  // the neck stretches it further along, up and out. An owl's sits
  // deep in its shoulders, with no neck to see.
  const stretch = clamp(p.neck) * b.head * 0.9;
  const front = b.face === "front";
  const headBase = front
    ? add(at(b.along * 0.7, 0), [0, -b.head * 0.05])
    : at(b.along * 0.78, b.across * 0.78);
  const neckDir: Vec = front ? [0, 1] : turn([0.6, 0.8], (tilt - b.tilt) * 0.8);
  const head = add(
    headBase,
    scaled(neckDir, (front ? 0 : b.head * 0.35) + stretch),
  );
  // The beak faces forward, turning down with a peck and up with head.
  const look =
    (tilt - b.tilt) * (pose.level === undefined ? 1.3 : 0.3) + p.head;
  // Wings: a pose's spread and lift, and the wings prop over it. Each
  // wingbeat leaves them where it found them, as a wag does, so a flap
  // counted up to a whole number comes to rest: in flight, up and down
  // about the glide; perched, the folded wing opens and lifts and
  // folds again.
  const raised = clamp(p.wings ?? (pose.spread > 0 ? 0.6 : 0));
  const rest = lerp(0, 95, raised);
  let spread = Math.max(pose.spread, clamp(raised * 3));
  let raise = rest;
  if (p.flap !== 0) {
    const { phase } = cycle(p.flap);
    if (spread > 0.5) {
      raise = rest + 50 * Math.sin(2 * Math.PI * phase);
    } else {
      raise = rest + 40 * (1 - Math.cos(2 * Math.PI * phase));
      spread = Math.max(spread, Math.sin(Math.PI * phase));
    }
  }
  const shoulder = at(b.along * 0.3, b.across * 0.42);
  const rump = at(-b.along * 0.86, -b.across * 0.1);
  // The legs come from the lowest point of the body, set back a little
  // under its weight, whichever way the body tilts.
  const low = Math.atan2(-b.across * n[1], -b.along * u[1]);
  const hips: Vec = add(
    at(b.along * Math.cos(low) - 0.08, b.across * Math.sin(low)),
    [0, 0.06],
  );
  return {
    b,
    pose,
    tilt,
    u,
    n,
    at,
    body,
    head,
    look,
    spread,
    raise,
    shoulder,
    rump,
    hips,
  };
}

type Rig = ReturnType<typeof solve>;

function filled(fill: string, extra: Opts = {}): Opts {
  return { fill, stroke: edgeOf(fill), width: EDGE, ...extra };
}

/**
 * A wing in its own frame: the shoulder at the origin, the tip along
 * -x, its leading edge on top. Spread, it is broader and its flight
 * feathers fan into scallops along the trailing edge.
 */
function wingPath(length: number, spread: number): P.Path {
  const w = length * lerp(0.3, 0.5, spread);
  const tip: Vec = [-length, -w * 0.15];
  const feathers = 5;
  const pts: Vec[] = [
    [0.04 * length, 0],
    [-0.35 * length, w * 0.45],
    [-0.75 * length, w * 0.25],
    tip,
  ];
  // Back along the trailing edge, feather by feather.
  for (let i = 1; i <= feathers; i++) {
    const t = i / feathers;
    const x = lerp(tip[0], -0.1 * length, t);
    const y = lerp(tip[1], -w * 0.7, Math.sin((t * Math.PI) / 2));
    const dip = (0.06 + 0.1 * spread) * w;
    pts.push([x + 0.05 * length, y - dip]);
    pts.push([x, y]);
  }
  pts.push([0.02 * length, -w * 0.5]);
  return P.smooth(pts, true);
}

function drawWing(r: Rig, key: string, color: string, far: boolean): Element {
  const { b } = r;
  // Folded, it lies along the body pointing back and a little down;
  // raised, it swings up about the shoulder.
  const rest = r.tilt + 182;
  const angle = rest - r.raise + (far ? 8 : 0);
  const length = b.wing * lerp(1, 1.25, r.spread) * (far ? 0.92 : 1);
  const at = far ? add(r.shoulder, scaled(r.n, 0.05)) : r.shoulder;
  const lines: Element[] = [];
  if (!far) {
    // A bar across the coverts, and the primaries' line.
    for (const [i, t] of [0.4, 0.62].entries()) {
      const w = length * lerp(0.3, 0.5, r.spread);
      lines.push(
        curve(
          [
            [-t * length, w * 0.35],
            [-(t + 0.05) * length, 0],
            [-(t + 0.12) * length, -w * 0.4],
          ],
          { key: `bar${i}`, color: edgeOf(color), width: EDGE },
        ),
      );
    }
  }
  return group({ key, at, rotate: angle - 180 }, [
    path(wingPath(length, r.spread), {
      key: "shape",
      ...filled(color),
    }),
    ...lines,
  ]);
}

/** The beak, in the head's frame facing +x, opened by `open`. */
function drawBeak(r: Rig, plumage: Plumage, open: number): Element {
  const { b } = r;
  const len = b.bill;
  const base = 0.16 * len + 0.06;
  const hinge: Vec = [0, 0];
  const gape = 28 * clamp(open);
  const color = plumage.beak;
  const upper =
    b.beak === "hook"
      ? path(
          P.smooth(
            [
              [0, base * 0.55],
              [len * 0.55, base * 0.5],
              [len, base * 0.05],
              [len * 0.92, -base * 0.6],
              [len * 0.6, -base * 0.05],
              [0, -base * 0.15],
            ],
            true,
          ),
          { key: "upper", ...filled(color) },
        )
      : polygon(
          [
            [0, base * 0.5],
            [len, base * 0.02],
            [0, -base * 0.12],
          ],
          { key: "upper", ...filled(color), join: "round" },
        );
  const lower = polygon(
    [
      [0, -base * 0.1],
      [len * (b.beak === "hook" ? 0.7 : 0.9), -base * 0.06],
      [0, -base * 0.6],
    ],
    {
      key: "lower",
      ...filled(mix(color, DARK, 0.15)),
      rotate: -gape,
      pivot: hinge,
    },
  );
  const out: Element[] = [];
  if (open > 0.02) {
    out.push(
      polygon(
        [
          [0, -base * 0.1],
          turn([len * 0.75, -base * 0.06], -gape * 0.5),
          turn([len * 0.6, -base * 0.06], -gape),
        ],
        { key: "gape", fill: "#5a2226", stroke: null },
      ),
    );
  }
  out.push(lower, upper);
  return group({ key: "beak" }, out);
}

/** An eye: dark, with a glint, shut to a line as `eyes` falls. */
function eye(key: string, at: Vec, radius: number, open: number): Element {
  const k = Math.max(0.08, clamp(open));
  return group({ key, at }, [
    ellipse(radius, radius * k, { key: "ball", fill: DARK, stroke: null }),
    ...(k > 0.4
      ? [
          circle(radius * 0.32, {
            key: "glint",
            at: [radius * 0.3, radius * 0.35 * k],
            fill: SCLERA,
            stroke: null,
          }),
        ]
      : []),
  ]);
}

/** An owl's eye: a great round iris, the pupil, the lid coming down. */
function owlEye(key: string, at: Vec, radius: number, open: number): Element {
  const k = Math.max(0.06, clamp(open));
  return group({ key, at }, [
    ellipse(radius, radius * k, {
      key: "iris",
      fill: "#f2b52a",
      stroke: "#3a2a18",
      width: EDGE * 1.2,
    }),
    ellipse(radius * 0.55, radius * 0.55 * k, {
      key: "pupil",
      fill: DARK,
      stroke: null,
    }),
    ...(k > 0.4
      ? [
          circle(radius * 0.17, {
            key: "glint",
            at: [radius * 0.22, radius * 0.24 * k],
            fill: SCLERA,
            stroke: null,
          }),
        ]
      : []),
  ]);
}

function drawHead(r: Rig, plumage: Plumage, p: Props): Element {
  const { b } = r;
  const R = b.head;
  const out: Element[] = [];
  if (b.face === "front") {
    // Ear tufts behind the crown, then the head, then the disc.
    out.push(
      polygon(
        [
          [-0.42 * R, 0.62 * R],
          [-0.62 * R, 1.22 * R],
          [-0.08 * R, 0.86 * R],
        ],
        { key: "tuftL", ...filled(plumage.back) },
      ),
      polygon(
        [
          [0.42 * R, 0.62 * R],
          [0.62 * R, 1.22 * R],
          [0.08 * R, 0.86 * R],
        ],
        { key: "tuftR", ...filled(plumage.back) },
      ),
    );
    out.push(
      path(
        P.smooth(
          [
            [-R, -0.1 * R],
            [-0.85 * R, 0.62 * R],
            [0, 0.9 * R],
            [0.85 * R, 0.62 * R],
            [R, -0.1 * R],
            [0.6 * R, -0.75 * R],
            [-0.6 * R, -0.75 * R],
          ],
          true,
        ),
        { key: "skull", ...filled(plumage.back) },
      ),
    );
    // The facial disc: two rounded halves meeting over the beak.
    const disc = (sx: 1 | -1): Vec[] => [
      [0, 0.52 * R],
      [sx * 0.48 * R, 0.62 * R],
      [sx * 0.86 * R, 0.1 * R],
      [sx * 0.6 * R, -0.58 * R],
      [0, -0.72 * R],
    ];
    out.push(
      path(P.smooth([...disc(1), ...disc(-1).reverse().slice(1, -1)], true), {
        key: "disc",
        fill: plumage.face,
        stroke: mix(plumage.back, DARK, 0.25),
        width: EDGE * 1.6,
      }),
    );
    out.push(
      owlEye("eyeL", [-0.36 * R, 0.08 * R], 0.25 * R, p.eyes),
      owlEye("eye", [0.36 * R, 0.08 * R], 0.25 * R, p.eyes),
    );
    // The beak points down between the eyes.
    out.push(
      group({ key: "bill", at: [0, -0.12 * R], rotate: -90 }, [
        drawBeak(r, plumage, p.beak),
      ]),
    );
    return group({ key: "head", at: r.head, rotate: p.head * 0.5 }, out);
  }
  // In profile: the crown and face, an eye forward of center, the beak
  // at the front, turned together by `head`.
  out.push(circle(R, { key: "skull", ...filled(plumage.face) }));
  if (b.beak === "hook") {
    // A raptor's brow shades its eye.
    out.push(
      path(
        P.smooth(
          [
            [0.05 * R, 0.42 * R],
            [0.5 * R, 0.5 * R],
            [0.82 * R, 0.3 * R],
          ],
          false,
        ),
        { key: "brow", color: edgeOf(plumage.face), width: EDGE * 2.2 },
      ),
    );
  }
  out.push(eye("eye", [0.36 * R, 0.18 * R], 0.17 * R, p.eyes));
  out.push(
    group({ key: "bill", at: [0.88 * R, -0.08 * R] }, [
      drawBeak(r, plumage, p.beak),
    ]),
  );
  return group({ key: "head", at: r.head, rotate: r.look }, out);
}

function drawLegs(r: Rig, plumage: Plumage): Element[] {
  const { b } = r;
  const color = plumage.legs;
  const tuck = r.pose.tuck;
  const front = b.face === "front";
  const out: Element[] = [];
  // An owl's feet stand apart, facing out of the picture; a profile
  // bird's are one behind the other.
  const apart = front ? 0.16 : 0.07;
  for (const [i, dx] of [-apart, apart].entries()) {
    const hip = add(r.hips, [dx, 0]);
    // Standing, the foot is under the hip on the ground; tucked, it
    // trails back under the tail. Toes that fan down over the perch
    // from the front end on the ground.
    const foot: Vec = [
      lerp(hip[0] + (front ? 0 : 0.02), hip[0] - 0.3, tuck),
      lerp(GROUND + (front ? 0.13 : 0.02), hip[1] - 0.06, tuck),
    ];
    const key = i === 0 ? "legFar" : "leg";
    const toes: Element[] = [];
    // Toes: forward and one back in profile, fanned down over the perch
    // facing out; tucked, they trail back.
    const spread = front
      ? [-62, -90, -118]
      : tuck > 0.5
        ? [190, 200, 170]
        : [-14, 8, 160];
    for (const [k, a] of spread.entries()) {
      const len = front ? 0.11 : k === 2 ? 0.1 : 0.15;
      const tip = add(foot, turn([len, 0], a));
      toes.push(
        line(foot, tip, {
          key: `toe${k}`,
          color,
          width: front ? 0.05 : 0.035,
        }),
      );
      if (b.beak === "hook") {
        // A raptor's talon: a dark hook curling on from the toe.
        toes.push(
          curve(
            [
              tip,
              add(tip, turn([0.035, 0], a)),
              add(tip, turn([0.045, -0.035], a)),
            ],
            { key: `claw${k}`, color: DARK, width: 0.024 },
          ),
        );
      }
    }
    out.push(
      group({ key }, [
        line(hip, foot, {
          key: "shank",
          color: i === 0 && !front ? mix(color, DARK, 0.2) : color,
          width: front ? 0.1 : 0.045,
        }),
        ...toes,
      ]),
    );
  }
  return out;
}

function drawBird(p: Props): Element[] {
  const r = solve(p);
  const { b } = r;
  const plumage = plumageOf(p.color ?? b.plumage);
  const out: Element[] = [];
  const back = plumage.back;
  const farBack = mix(back, DARK, 0.25);
  if (p.perch) {
    out.push(
      line([-1.1, GROUND + 0.02], [1.0, GROUND - 0.03], {
        key: "perch",
        color: "#6b4a2c",
        width: 0.12,
      }),
    );
  }
  // The far wing, and the far leg, behind the body; tucked up in
  // flight, both legs are, and an owl's stand before it.
  const legs = drawLegs(r, plumage);
  const tucked = r.pose.tuck > 0.5;
  const front = b.face === "front";
  out.push(drawWing(r, "wingFar", farBack, true));
  out.push(...(tucked ? legs : front ? [] : legs.slice(0, 1)));
  // The tail: a wedge from the rump, back and down, its end notched
  // for a songbird and square for a raptor and an owl.
  const tailDir = r.tilt + 180 + (b.face === "front" ? 6 : 14);
  const tl = b.tail;
  const t0 = add(r.rump, turn([0, 0.13], tailDir - 90));
  const t1 = add(r.rump, turn([0, -0.13], tailDir - 90));
  const tip = (side: number, w: number): Vec =>
    add(r.rump, add(turn([tl, 0], tailDir), turn([0, side * w], tailDir)));
  const notch = b.beak === "short" ? 0.08 : 0;
  out.push(
    path(
      P.polyline(
        [
          t0,
          tip(1, 0.18),
          add(r.rump, turn([tl - notch, 0], tailDir)),
          tip(-1, 0.18),
          t1,
        ],
        true,
      ),
      { key: "tail", ...filled(back), join: "round" },
    ),
  );
  // The body, its breast paler, kept inside its outline.
  const bodyPath = P.ellipse(0, 0, b.along, b.across);
  const bodyAt = r.body;
  const breast: Element[] = [
    ellipse(b.along * 0.85, b.across * 0.8, {
      key: "patch",
      at: [b.along * 0.18, -b.across * 0.32],
      fill: plumage.breast,
      stroke: null,
    }),
  ];
  if (b.face === "front") {
    // An owl's breast is barred with little chevrons, upright however
    // the body leans.
    for (let i = 0; i < 8; i++) {
      const x = -0.45 * b.along + (i % 4) * 0.27 * b.along;
      const y =
        -0.62 * b.across + (Math.floor(i / 4) + (i % 2) * 0.5) * 0.3 * b.across;
      breast.push(
        group({ key: `bar${i}`, at: [x, y], rotate: -r.tilt }, [
          path(
            P.polyline([
              [-0.055, 0.035],
              [0, 0],
              [0.055, 0.035],
            ]),
            { key: "v", color: mix(back, DARK, 0.3), width: 0.03 },
          ),
        ]),
      );
    }
  }
  out.push(
    group({ key: "bodyGroup", at: bodyAt, rotate: r.tilt }, [
      path(bodyPath, { key: "body", ...filled(back) }),
      group(
        {
          key: "breast",
          clip: P.ellipse(0, 0, b.along - EDGE / 2, b.across - EDGE / 2),
        },
        breast,
      ),
    ]),
  );
  out.push(...(tucked ? [] : front ? legs : legs.slice(1)));
  out.push(drawWing(r, "wing", back, false));
  // A stretched neck, from the shoulders up into the head, fading in
  // as it starts to stretch rather than appearing at once.
  if (p.neck > 0.001) {
    const neckColor = b.face === "front" ? back : plumage.face;
    const from = r.at(b.along * 0.55, b.across * 0.35);
    out.push(
      line(from, r.head, {
        key: "neck",
        color: neckColor,
        width: b.head * 1.3,
        cap: "round",
        opacity: clamp(p.neck * 8),
      }),
    );
  }
  out.push(drawHead(r, plumage, p));
  // The way down: from prey held out before the beak, into the gape,
  // through the throat, to the belly. The first stretch is outside,
  // so a rider at 0 is in full view, and goes in head first.
  const gape = gapeOf(r);
  const throat = add(r.head, [0, -b.head * 0.9]);
  out.push(
    path(
      P.smooth(
        [leadOf(r), gape, throat, r.at(b.along * 0.15, 0), r.body],
        false,
      ),
      {
        key: "gullet",
        fill: null,
        stroke: DARK,
        width: 0.02,
        opacity: 0,
      },
    ),
  );
  return [
    group(
      {
        key: "bird",
        trueColor: true,
        ...(p.facing === "left" ? { scale: [-1, 1] as Vec } : {}),
      },
      out,
    ),
  ];
}

/** Where the beak opens, in the figure's frame facing right. */
function gapeOf(r: Rig): Vec {
  const R = r.b.head;
  if (r.b.face === "front") {
    return add(r.head, [0, -0.2 * R]);
  }
  return add(r.head, turn([0.88 * R, -0.08 * R], r.look));
}

/**
 * Where prey is held before it is swallowed: out past the beak, and
 * for an owl, which faces the viewer, off to the side it faces.
 */
function leadOf(r: Rig): Vec {
  const R = r.b.head;
  if (r.b.face === "front") {
    return add(r.head, [1.5 * R, -0.45 * R]);
  }
  return add(beakTip(r), turn([0.9 * R, -0.2 * R], r.look));
}

/** The beak's tip, in the figure's frame facing right. */
function beakTip(r: Rig): Vec {
  const R = r.b.head;
  if (r.b.face === "front") {
    return add(r.head, [0, -0.12 * R - r.b.bill]);
  }
  return add(r.head, turn([0.88 * R + r.b.bill, -0.08 * R], r.look));
}

export const Bird = component({
  describe:
    'A bird: kind songbird (the default), owl or hawk, in the cartoon style of Person and Dog. pose: perch, peck, fly. wings (0 folded to 1 raised) and flap (count wingbeats: animate a param from 0 to 3 for three) move the wings; beak (0 to 1) opens it; eyes (1 open, 0 shut); head tips the head up by degrees; neck (0 to 1) stretches it, as in a gulp. color: robin, sparrow, bluebird, cardinal, canary, crow, tawny, barn, snowy, redtail, or any color for its back. perch: true draws a branch under its feet. facing: right or left. An owl faces you whichever way its body faces. Anchors: beak (its tip), mouth, eye, head (its top), wing, tail (its tip), feet, belly. Keyed parts include head, beak, eye, wing, tail, body, breast, leg. An invisible path keyed "gullet" runs from the mouth to the belly, so {"along": "owl.gullet", "param": "s", "orient": true} swallows prey head first.',
  props,
  render: (p: Props) => drawBird(p),
  anchors: (p: Props) => {
    const r = solve(p);
    const b = r.b;
    const flip = (v: Vec): Vec => (p.facing === "left" ? [-v[0], v[1]] : v);
    const tailDir = r.tilt + 180 + (b.face === "front" ? 6 : 14);
    const wingAngle = r.tilt + 182 - r.raise;
    const out: Record<string, Vec> = {
      beak: beakTip(r),
      mouth: gapeOf(r),
      eye:
        b.face === "front"
          ? add(r.head, [0.36 * b.head, 0.08 * b.head])
          : add(r.head, turn([0.36 * b.head, 0.18 * b.head], r.look)),
      head: add(r.head, [0, b.head * (b.face === "front" ? 0.9 : 1)]),
      wing: add(r.shoulder, turn([b.wing * 0.5, 0], wingAngle)),
      tail: add(r.rump, turn([b.tail, 0], tailDir)),
      feet: [r.hips[0], GROUND + 0.02],
      belly: r.body,
    };
    return Object.fromEntries(
      Object.entries(out).map(([k, v]) => [k, flip(v)]),
    );
  },
  bounds: (p: Props) => {
    const b = buildOf(p).bounds;
    return p.facing === "left" ? [-b[2], b[1], -b[0], b[3]] : b;
  },
});
