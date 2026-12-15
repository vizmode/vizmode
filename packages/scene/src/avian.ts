/**
 * Avian: a bird composed from its build rather than named by species,
 * perched, pecking or flying, for stories about what birds eat, how
 * they fly, and what an owl does with a mouse. A robin, a crow, an
 * owl, a hawk, a duck or a heron is a choice of parts and proportions.
 *
 * It is drawn as Quadruped is: flat fills in the bird's own colors,
 * its parts told apart by tone (anatomy.ts), each part keyed so a lesson can point at it ("owl.beak",
 * "owl.wing", "owl.eye"), and a few numbers a param can drive: `wings`
 * raises the wings, `flap` counts wingbeats, `mouth` opens the beak,
 * `eyes` shuts them, `head` tips the head and `neck` stretches it. The
 * parts turn about their own joints rather than being drawn where they
 * land, so a change of pose swings a wing round its shoulder instead
 * of morphing it across.
 *
 * `face: "front"` turns the face to the viewer, as an owl's: a facial
 * disc and both eyes look out of the picture whichever way the body
 * faces, the beak points down between them and the feet stand apart.
 * The rest are separate choices any bird may make: ear tufts or a
 * crest, a great eye with a colored iris, a raptor's brow and talons,
 * a notched, square or pointed tail, barred or spotted breast.
 *
 * It keeps its true colors in a light theme, and a dark bird, a crow,
 * is lifted to a tone that shows on the dark ground, its near wing a
 * step lighter still. An invisible path keyed "gullet" runs from prey held before
 * the beak, through the gape, down to the belly, so prey placed
 * {"along": "owl.gullet"} is swallowed head first.
 *
 * The drawing comes from a resolved `AvianBuild`, which the props
 * make; the retired Bird makes one too (aliases.ts).
 */

import type { Tones } from "./anatomy.ts";
import {
  INTERIOR,
  RIM,
  add,
  body,
  isDark,
  litBand,
  mirrored,
  painted,
  scaled,
  silhouette,
  toned,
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
  line,
  mix,
  named,
  path,
  polygon,
  turn,
} from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { ribbon } from "./growth.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp } from "./kit.ts";
import * as P from "./path.ts";
import type { PoseFrom } from "./quadruped.ts";
import { suggest } from "./suggest.ts";

const EDGE = 0.03;
const DARK = "#1d1512";
const SCLERA = "#fbfaf7";

/** Where the feet stand: the bottom of the layout box. */
const GROUND = -0.95;

/** Parts filled, with the thin inside line of an outline if one is given. */
function filledFor(b: AvianBuild) {
  return painted(b.outline);
}

// ----- The build ------------------------------------------------------------

export const BEAKS = ["short", "hook", "long", "flat"] as const;
export const FACES = ["side", "front"] as const;
export const BIRD_TAILS = ["notched", "square", "pointed"] as const;
export const BIRD_MARKINGS = ["none", "bars", "spots"] as const;

/** A bird's colors: its back and wings, its breast, its face, its legs. */
export interface Plumage {
  readonly back: string;
  readonly breast: string;
  readonly face: string;
  readonly legs: string;
  readonly beak: string;
  /** The tail's own color, as an eagle's white one; the back's unless given. */
  readonly tail?: string;
  /**
   * A pale cheek and throat under a dark hood, parted by a dark stripe
   * down from the eye, as a falcon's.
   */
  readonly cheek?: string;
  /** The wings' own color, as a hummingbird's dark ones; the back's unless given. */
  readonly wing?: string;
  /** The chin and throat, as a hummingbird's gorget. */
  readonly throat?: string;
  /** A ring round the neck where the head meets the body, as a drake mallard's. */
  readonly collar?: string;
}

/** Everything the drawing needs, resolved. */
export interface AvianBuild {
  /** The body's half-length and half-depth, and its tilt at rest. */
  readonly along: number;
  readonly across: number;
  readonly tilt: number;
  readonly head: number;
  /** How far the body's middle sits over the ground when perched. */
  readonly rise: number;
  readonly beak: (typeof BEAKS)[number];
  /** The beak's length, from the face. */
  readonly bill: number;
  readonly face: (typeof FACES)[number];
  /** A comb on the crown and wattles under the beak, in this color, as a chicken's. */
  readonly comb?: string;
  /** Degrees the tail is carried up from the body's line, as a hen's. */
  readonly tailUp?: number;
  readonly wing: number;
  readonly tail: number;
  readonly tailTip: (typeof BIRD_TAILS)[number];
  readonly tufts: boolean;
  /** A great round eye with this iris, or a dark bead. */
  readonly iris: string | null;
  readonly brow: boolean;
  readonly talons: boolean;
  readonly markings: (typeof BIRD_MARKINGS)[number];
  readonly plumage: Plumage;
  /** A cartoon's line in this color, heavy round the bird, or none. */
  readonly outline?: string;
  readonly pose: string;
  /** How far from perched into the pose, 0 to 1. */
  readonly amount: number;
  /** While a set changes the pose: the pose it left, and how far it has come. */
  readonly from: PoseFrom | null;
  readonly wings: number | undefined;
  readonly flap: number;
  readonly mouth: number;
  readonly eyes: number;
  readonly headTip: number;
  readonly neck: number;
  readonly perch: boolean;
  readonly facing: "right" | "left";
}

/** Each pose: how it tilts and where its wings and legs go. */
interface Pose {
  /** Degrees added to the build's tilt. */
  readonly tilt: number;
  /** Or the tilt itself, whatever the build's. */
  readonly level?: number;
  /** Raised over its perched height. */
  readonly lift: number;
  /** The wings' spread (0 folded, 1 open) and angle above the back. */
  readonly spread: number;
  readonly raise: number;
  /** 0 standing on the ground, 1 tucked up in flight. */
  readonly tuck: number;
  /** How much of its tilt the head follows; 1.3, or 0.3 flying level. */
  readonly look?: number;
}

const POSES: Readonly<Record<string, Pose>> = {
  perch: { tilt: 0, lift: 0, spread: 0, raise: 0, tuck: 0 },
  peck: { tilt: -40, lift: -0.1, spread: 0, raise: 0, tuck: 0 },
  // Every bird flies level, however upright it perches.
  fly: { tilt: 0, level: 6, lift: 0.22, spread: 1, raise: 55, tuck: 1 },
};

export const AVIAN_POSES = Object.keys(POSES);

function poseOf(b: AvianBuild, who: string): Pose {
  const pose = POSES[b.pose];
  if (pose === undefined) {
    throw new RenderError(
      `there is no pose "${b.pose}"${suggest(b.pose, AVIAN_POSES)}; a${who === "Avian" ? "n" : ""} ${who}'s poses are ${AVIAN_POSES.join(", ")}`,
      "pose",
    );
  }
  const perch = POSES.perch!;
  let out = b.amount === 1 ? pose : mixPose(perch, pose, b.amount, b.tilt);
  if (b.from !== null) {
    const was = POSES[b.from.pose] ?? perch;
    const before =
      b.from.amount === 1 ? was : mixPose(perch, was, b.from.amount, b.tilt);
    out = mixPose(before, out, b.from.t, b.tilt);
  }
  return out;
}

/**
 * Between two poses, `t` of the way, for a bird perched at `posture`:
 * the shared reading of pose and amount, so a perched bird tips level
 * and opens its wings as it takes off.
 */
function mixPose(a: Pose, c: Pose, t: number, posture: number): Pose {
  const m = (x: number, y: number): number => x + (y - x) * t;
  const tiltOf = (q: Pose): number => q.level ?? posture + q.tilt;
  const lookOf = (q: Pose): number =>
    q.look ?? (q.level === undefined ? 1.3 : 0.3);
  return {
    tilt: m(tiltOf(a), tiltOf(c)) - posture,
    lift: m(a.lift, c.lift),
    spread: m(a.spread, c.spread),
    raise: m(a.raise, c.raise),
    tuck: m(a.tuck, c.tuck),
    look: m(lookOf(a), lookOf(c)),
  };
}

/**
 * The bird's skeleton for its build, facing right: the body's middle
 * and axes, and where the head, shoulder, rump, gape and hips are.
 */
function solve(b: AvianBuild, who = "Avian") {
  const pose = poseOf(b, who);
  const tilt = pose.level ?? b.tilt + pose.tilt;
  const rad = (tilt * Math.PI) / 180;
  const u: Vec = [Math.cos(rad), Math.sin(rad)];
  const n: Vec = [-Math.sin(rad), Math.cos(rad)];
  const at = (a: number, c: number): Vec =>
    add(body, add(scaled(u, a), scaled(n, c)));
  const body: Vec = [0, GROUND + b.rise + pose.lift];
  // The head sits on the front of the body, a little above its axis;
  // the neck stretches it further along, up and out. A face turned to
  // the viewer sits deep in its shoulders, with no neck to see.
  const stretch = clamp(b.neck) * b.head * 0.9;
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
    (tilt - b.tilt) * (pose.look ?? (pose.level === undefined ? 1.3 : 0.3)) +
    b.headTip;
  // Wings: a pose's spread and lift, and the wings prop over it. Each
  // wingbeat leaves them where it found them, as a wag does, so a flap
  // counted up to a whole number comes to rest: in flight, up and down
  // about the glide; perched, the folded wing opens and lifts and
  // folds again.
  const raised = clamp(b.wings ?? (pose.spread > 0 ? 0.6 : 0));
  const rest = lerp(0, 95, raised);
  let spread = Math.max(pose.spread, clamp(raised * 3));
  let raise = rest;
  if (b.flap !== 0) {
    const { phase } = cycle(b.flap);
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
          {
            key: `bar${i}`,
            color: toned(color, -0.14, 0.012),
            // A pen's line, the same weight on a bird of any size.
            width: 0,
            pen: EDGE,
          },
        ),
      );
    }
  }
  return group({ key, at, rotate: angle - 180 }, [
    path(wingPath(length, r.spread), {
      key: "shape",
      ...filledFor(r.b)(color),
    }),
    ...lines,
  ]);
}

/** The beak, in the head's frame facing +x, opened by `open`. */
/** Points along a cubic Bézier, its end included and its start not. */
function cubicPoints(a: Vec, c1: Vec, c2: Vec, z: Vec, n = 8): Vec[] {
  const out: Vec[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * a[0] +
        3 * u * u * t * c1[0] +
        3 * u * t * t * c2[0] +
        t * t * t * z[0],
      u * u * u * a[1] +
        3 * u * u * t * c1[1] +
        3 * u * t * t * c2[1] +
        t * t * t * z[1],
    ]);
  }
  return out;
}

/** A hooked beak's depth at its base, for its length. */
function hookDepth(len: number): number {
  return 0.45 * len + 0.04;
}

/**
 * A raptor's upper mandible in profile, its base at the origin and its
 * length along +x: deep at the base, the culmen curving down from it to
 * a tip that hooks below the lower mandible, the tip kept sharp, and its
 * back rounded where it meets the face.
 */
function hookProfile(len: number): Vec[] {
  const d = hookDepth(len);
  const base: Vec = [-0.06 * len, 0.5 * d];
  const bend: Vec = [len, 0];
  const tip: Vec = [0.84 * len, -0.82 * d];
  const notch: Vec = [0.7 * len, -0.3 * d];
  return [
    base,
    ...cubicPoints(base, [0.45 * len, 0.74 * d], [0.95 * len, 0.6 * d], bend),
    ...cubicPoints(bend, [1.06 * len, -0.36 * d], [0.98 * len, -0.66 * d], tip),
    ...cubicPoints(
      tip,
      [0.8 * len, -0.62 * d],
      [0.74 * len, -0.42 * d],
      notch,
      4,
    ),
    [0.3 * len, -0.24 * d],
    [-0.04 * len, -0.2 * d],
    // The cere, rounded where the bill meets the face.
    [-0.12 * len, 0.02 * d],
    [-0.13 * len, 0.28 * d],
    [-0.1 * len, 0.44 * d],
  ];
}

/**
 * A hooked beak from the front: narrow, pointing down its length, its
 * sides curving in to the tip.
 */
function hookFront(len: number): Vec[] {
  const w = 0.5 * hookDepth(len);
  return [
    [-0.1 * len, w],
    ...cubicPoints(
      [-0.1 * len, w],
      [0.35 * len, w * 1.05],
      [0.8 * len, w * 0.5],
      [len, 0],
    ),
    ...cubicPoints(
      [len, 0],
      [0.8 * len, -w * 0.5],
      [0.35 * len, -w * 1.05],
      [-0.1 * len, -w],
    ),
  ];
}

function drawBeak(r: Rig, plumage: Plumage, open: number): Element {
  const { b } = r;
  const len = b.bill;
  const base = 0.16 * len + 0.06;
  const hinge: Vec = [0, 0];
  const gape = 28 * clamp(open);
  const tones = tonesOf(plumage.beak);
  const color = tones.base;
  const hook = b.beak === "hook";
  const front = b.face === "front";
  const d = hookDepth(len);
  const upper = hook
    ? polygon(front ? hookFront(len) : hookProfile(len), {
        key: "upper",
        ...filledFor(r.b)(color),
        join: "round",
      })
    : b.beak === "flat"
      ? path(
          P.smooth(
            [
              [0, base * 0.6],
              [len * 0.6, base * 0.42],
              [len, base * 0.2],
              [len * 0.98, -base * 0.1],
              [len * 0.5, -base * 0.12],
              [0, -base * 0.15],
            ],
            true,
          ),
          { key: "upper", ...filledFor(r.b)(color) },
        )
      : polygon(
          [
            [0, base * 0.5],
            [len, base * 0.02],
            [0, -base * 0.12],
          ],
          { key: "upper", ...filledFor(r.b)(color), join: "round" },
        );
  // A hook's lower mandible ends under the hook, deep at its base.
  const lower = polygon(
    hook && front
      ? [
          [-0.05 * len, 0.25 * d],
          [0.55 * len, 0],
          [-0.05 * len, -0.25 * d],
        ]
      : hook
        ? [
            [-0.06 * len, -0.18 * d],
            [0.7 * len, -0.3 * d],
            [0.6 * len, -0.44 * d],
            [0.2 * len, -0.54 * d],
            [-0.04 * len, -0.5 * d],
            [-0.1 * len, -0.36 * d],
          ]
        : [
            [0, -base * 0.1],
            [len * 0.9, -base * 0.06],
            [0, -base * (b.beak === "flat" ? 0.4 : 0.6)],
          ],
    {
      key: "lower",
      ...filledFor(r.b)(tones.shade),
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
function eye(
  key: string,
  at: Vec,
  radius: number,
  open: number,
  plumage: Plumage,
): Element {
  const k = Math.max(0.08, clamp(open));
  // A dark bird's eye is ringed paler, or only its glint shows.
  const ring =
    isDark(plumage.back) && isDark(plumage.face)
      ? { stroke: mix(plumage.face, RIM, 0.5), width: EDGE * 0.8 }
      : { stroke: null };
  return group({ key, at }, [
    ellipse(radius, radius * k, { key: "ball", fill: DARK, ...ring }),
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

/** A great round eye: the iris, the pupil, the lid coming down. */
function roundEye(
  key: string,
  at: Vec,
  radius: number,
  open: number,
  iris: string,
): Element {
  const k = Math.max(0.06, clamp(open));
  return group({ key, at }, [
    ellipse(radius, radius * k, {
      key: "iris",
      fill: iris,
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

function drawHead(r: Rig, plumage: Plumage, back: Tones): Element {
  const { b } = r;
  const R = b.head;
  const out: Element[] = [];
  if (b.face === "front") {
    // Ear tufts behind the crown, then the head, then the disc.
    if (b.tufts) {
      out.push(
        polygon(
          [
            [-0.42 * R, 0.62 * R],
            [-0.62 * R, 1.22 * R],
            [-0.08 * R, 0.86 * R],
          ],
          { key: "tuftL", ...filledFor(r.b)(back.shade) },
        ),
        polygon(
          [
            [0.42 * R, 0.62 * R],
            [0.62 * R, 1.22 * R],
            [0.08 * R, 0.86 * R],
          ],
          { key: "tuftR", ...filledFor(r.b)(back.shade) },
        ),
      );
    }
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
        { key: "skull", ...filledFor(r.b)(plumage.back) },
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
      ...(["eyeL", "eye"] as const).map((key, i) => {
        const at: Vec = [(i === 0 ? -0.36 : 0.36) * R, 0.08 * R];
        return b.iris !== null
          ? roundEye(key, at, 0.25 * R, b.eyes, b.iris)
          : eye(key, at, 0.17 * R, b.eyes, plumage);
      }),
    );
    // The beak points down between the eyes.
    out.push(
      group({ key: "bill", at: [0, -0.12 * R], rotate: -90 }, [
        drawBeak(r, plumage, b.mouth),
      ]),
    );
    return group({ key: "head", at: r.head, rotate: b.headTip * 0.5 }, out);
  }
  // In profile: the crown and face, an eye forward of center, the beak
  // at the front, turned together by `head`.
  if (b.tufts) {
    // A crest swept back from the crown.
    out.push(
      polygon(
        [
          [-0.1 * R, 0.85 * R],
          [-0.95 * R, 1.25 * R],
          [-0.55 * R, 0.62 * R],
        ],
        { key: "crest", ...filledFor(r.b)(plumage.face), join: "round" },
      ),
    );
  }
  if (b.comb !== undefined) {
    // A comb of rounded points along the crown, its base behind the
    // skull.
    const points: Vec[] = [[-0.6 * R, 0.6 * R]];
    for (let i = 0; i < 4; i++) {
      const x = -0.52 * R + i * 0.32 * R;
      points.push([x, (1.36 - 0.08 * Math.abs(i - 1.5)) * R]);
      points.push([x + 0.12 * R, (1.48 - 0.08 * Math.abs(i - 1.5)) * R]);
      points.push([x + 0.24 * R, 1.12 * R]);
    }
    points.push([0.55 * R, 0.62 * R]);
    out.push(
      path(P.smooth(points, true), {
        key: "comb",
        ...filledFor(r.b)(b.comb),
      }),
    );
  }
  out.push(circle(R, { key: "skull", ...filledFor(r.b)(plumage.face) }));
  if (
    plumage.cheek !== undefined ||
    plumage.throat !== undefined ||
    plumage.collar !== undefined
  ) {
    const inner = P.circle(0, 0, R - (b.outline === undefined ? 0 : EDGE));
    const marks: Element[] = [];
    if (plumage.cheek !== undefined) {
      // The cheek and throat below the eye, then the stripe down from
      // the eye in the hood's color, between cheek and throat.
      marks.push(
        path(
          P.smooth(
            [
              [-0.78 * R, 0.02 * R],
              [-0.2 * R, -0.08 * R],
              [0.5 * R, 0.02 * R],
              [1.1 * R, -0.1 * R],
              [1.1 * R, -1.1 * R],
              [-1.1 * R, -1.1 * R],
            ],
            true,
          ),
          { key: "cheek", fill: plumage.cheek, stroke: null },
        ),
        path(
          P.smooth(
            ribbon(
              [
                [0.3 * R, 0.1 * R],
                [0.26 * R, -0.35 * R],
                [0.14 * R, -0.85 * R],
              ],
              [0.3 * R, 0.26 * R, 0.18 * R],
            ),
            true,
          ),
          { key: "malar", fill: plumage.face, stroke: null },
        ),
      );
    }
    if (plumage.throat !== undefined) {
      // From under the beak back below the eye.
      marks.push(
        path(
          P.smooth(
            [
              [1.1 * R, -0.04 * R],
              [0.5 * R, -0.12 * R],
              [0.02 * R, -0.36 * R],
              [-0.3 * R, -1.1 * R],
              [1.1 * R, -1.1 * R],
            ],
            true,
          ),
          { key: "throat", fill: plumage.throat, stroke: null },
        ),
      );
    }
    if (plumage.collar !== undefined) {
      // Under the head, tipped with it, so it stays where the neck is.
      marks.push(
        path(
          P.polyline(
            [
              [-0.95 * R, -0.62 * R],
              [0.95 * R, -0.62 * R],
              [0.95 * R, -0.8 * R],
              [-0.95 * R, -0.8 * R],
            ],
            true,
          ),
          { key: "collar", fill: plumage.collar, stroke: null },
        ),
      );
    }
    out.push(group({ key: "face", clip: inner }, marks));
  }
  if (b.comb !== undefined) {
    // Wattles hanging under the beak.
    out.push(
      path(
        P.smooth(
          [
            [0.5 * R, -0.45 * R],
            [0.82 * R, -0.42 * R],
            [0.8 * R, -0.95 * R],
            [0.62 * R, -1.08 * R],
            [0.48 * R, -0.8 * R],
          ],
          true,
        ),
        { key: "wattles", ...filledFor(r.b)(b.comb) },
      ),
    );
  }
  out.push(
    b.iris !== null
      ? roundEye("eye", [0.36 * R, 0.18 * R], 0.22 * R, b.eyes, b.iris)
      : eye("eye", [0.36 * R, 0.18 * R], 0.17 * R, b.eyes, plumage),
  );
  if (b.brow) {
    // A raptor's brow: a ridge over the eye, lower toward the beak,
    // covering the eye's top, so it looks out from under it.
    const under: Vec[] = [
      [0.04 * R, 0.36 * R],
      [0.36 * R, 0.3 * R],
      [0.64 * R, 0.26 * R],
    ];
    out.push(
      path(
        P.smooth(
          [
            [0, 0.44 * R],
            [0.4 * R, 0.52 * R],
            [0.7 * R, 0.36 * R],
            ...[...under].reverse(),
          ],
          true,
        ),
        { key: "brow", ...filledFor(r.b)(toned(plumage.face, -0.07)) },
      ),
      path(P.smooth(under, false), {
        key: "browLine",
        color: toned(plumage.face, -0.3, 0.012),
        width: EDGE * 1.6,
      }),
    );
  }
  out.push(
    group({ key: "bill", at: [0.88 * R, -0.08 * R] }, [
      drawBeak(r, plumage, b.mouth),
    ]),
  );
  return group({ key: "head", at: r.head, rotate: r.look }, out);
}

function drawLegs(r: Rig, plumage: Plumage): Element[] {
  const { b } = r;
  // A dark bird's dark legs are lightened a little, or they vanish on
  // the dark ground.
  const color =
    isDark(plumage.back) && isDark(plumage.legs)
      ? mix(plumage.legs, RIM, 0.3)
      : plumage.legs;
  const tuck = r.pose.tuck;
  const front = b.face === "front";
  const out: Element[] = [];
  // Feet facing out of the picture stand apart; in profile one is
  // behind the other.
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
      if (b.talons) {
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

/** Barred or spotted breast marks, upright however the body leans. */
function breastMarks(r: Rig, plumage: Plumage): Element[] {
  const { b } = r;
  const out: Element[] = [];
  const ink = mix(plumage.back, DARK, 0.3);
  for (let i = 0; i < 8; i++) {
    const x = -0.45 * b.along + (i % 4) * 0.27 * b.along;
    const y =
      -0.62 * b.across + (Math.floor(i / 4) + (i % 2) * 0.5) * 0.3 * b.across;
    out.push(
      group({ key: `bar${i}`, at: [x, y], rotate: -r.tilt }, [
        b.markings === "bars"
          ? path(
              P.polyline([
                [-0.055, 0.035],
                [0, 0],
                [0.055, 0.035],
              ]),
              { key: "v", color: ink, width: 0.03 },
            )
          : circle(0.03, { key: "v", fill: ink, stroke: null }),
      ]),
    );
  }
  return out;
}

/** The drawing of a build, its outermost group keyed `rootKey`. */
export function drawAvian(
  b: AvianBuild,
  rootKey = "bird",
  who = "Avian",
  /** Its strokes scale with it; the retired name keeps those it drew. */
  scaleWidth = false,
): Element[] {
  const r = solve(b, who);
  // The bird's tones: the body as its back is colored, the near wing a
  // step into light and the far one a step into shade, so the wings
  // show against the body without an outline; a dark bird lifted so it
  // shows on the dark ground.
  const tones = tonesOf(b.plumage.back);
  const plumage: Plumage = {
    ...b.plumage,
    back: tones.base,
    breast: body(b.plumage.breast),
    face: body(b.plumage.face),
  };
  const out: Element[] = [];
  const back = plumage.back;
  if (b.perch) {
    out.push(
      line([-1.1, GROUND + 0.02], [1.0, GROUND - 0.03], {
        key: "perch",
        color: "#6b4a2c",
        width: 0.12,
      }),
    );
  }
  // The far wing, and the far leg, behind the body; tucked up in
  // flight, both legs are, and feet facing out stand before it.
  const legs = drawLegs(r, plumage);
  const tucked = r.pose.tuck > 0.5;
  const front = b.face === "front";
  const wingTones =
    b.plumage.wing === undefined ? tones : tonesOf(b.plumage.wing);
  out.push(drawWing(r, "wingFar", wingTones.shade, true));
  out.push(...(tucked ? legs : front ? [] : legs.slice(0, 1)));
  // The tail: a wedge from the rump, back and down, its end notched,
  // square or drawn to a point.
  const tailDir = r.tilt + 180 + (front ? 6 : 14) - (b.tailUp ?? 0);
  const tl = b.tail;
  const t0 = add(r.rump, turn([0, 0.13], tailDir - 90));
  const t1 = add(r.rump, turn([0, -0.13], tailDir - 90));
  const tip = (side: number, w: number): Vec =>
    add(r.rump, add(turn([tl, 0], tailDir), turn([0, side * w], tailDir)));
  const notch =
    b.tailTip === "notched" ? 0.08 : b.tailTip === "pointed" ? -0.16 : 0;
  out.push(
    path(
      P.polyline(
        [
          t0,
          tip(1, b.tailTip === "pointed" ? 0.1 : 0.18),
          add(r.rump, turn([tl - notch, 0], tailDir)),
          tip(-1, b.tailTip === "pointed" ? 0.1 : 0.18),
          t1,
        ],
        true,
      ),
      {
        key: "tail",
        ...filledFor(r.b)(
          plumage.tail === undefined ? back : body(plumage.tail),
        ),
        join: "round",
      },
    ),
  );
  // The body, its breast paler, kept inside its outline if it has one.
  const inset = b.outline === undefined ? 0 : INTERIOR / 2;
  const bodyPath = P.ellipse(0, 0, b.along, b.across);
  const breast: Element[] = [
    ellipse(b.along * 0.85, b.across * 0.8, {
      key: "patch",
      at: [b.along * 0.18, -b.across * 0.32],
      fill: plumage.breast,
      stroke: null,
    }),
  ];
  if (b.markings !== "none") {
    breast.push(...breastMarks(r, plumage));
  }
  out.push(
    group({ key: "bodyGroup", at: r.body, rotate: r.tilt }, [
      path(bodyPath, { key: "body", ...filledFor(r.b)(back) }),
      // A dark bird's back is lit, so its top shows on the dark ground;
      // an outline, given, shows it instead.
      ...(b.outline === undefined && isDark(b.plumage.back)
        ? [litBand("bodyLight", "body", bodyPath, {}, tones, 0.4 * b.across)]
        : []),
      group(
        {
          key: "breast",
          clip: P.ellipse(0, 0, b.along - inset, b.across - inset),
        },
        breast,
      ),
    ]),
  );
  out.push(...(tucked ? [] : front ? legs : legs.slice(1)));
  out.push(drawWing(r, "wing", wingTones.lit, false));
  // A stretched neck, from the shoulders up into the head, fading in
  // as it starts to stretch rather than appearing at once.
  if (b.neck > 0.001) {
    const neckColor = front ? back : plumage.face;
    const from = r.at(b.along * 0.55, b.across * 0.35);
    out.push(
      line(from, r.head, {
        key: "neck",
        color: neckColor,
        width: b.head * 1.3,
        cap: "round",
        opacity: clamp(b.neck * 8),
      }),
    );
  }
  out.push(drawHead(r, plumage, tones));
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
        key: rootKey,
        trueColor: true,
        ...(scaleWidth ? { scaleWidth: true } : {}),
        ...(b.facing === "left" ? { scale: [-1, 1] as Vec } : {}),
      },
      // Given an outline, a cartoon's line: heavy round the whole bird,
      // under it, and thin where one part crosses another.
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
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
 * for a face turned to the viewer, off to the side it faces.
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
  // A hook's tip is below its bend.
  const tip: Vec =
    r.b.beak === "hook"
      ? [0.84 * r.b.bill, -0.82 * hookDepth(r.b.bill)]
      : [r.b.bill, 0];
  return add(r.head, turn([0.88 * R + tip[0], -0.08 * R + tip[1]], r.look));
}

/** The points a lesson points at, facing as the build faces. */
export function avianAnchors(
  b: AvianBuild,
  who = "Avian",
): Record<string, Vec> {
  const r = solve(b, who);
  const front = b.face === "front";
  const tailDir = r.tilt + 180 + (front ? 6 : 14) - (b.tailUp ?? 0);
  const wingAngle = r.tilt + 182 - r.raise;
  const out: Record<string, Vec> = {
    beak: beakTip(r),
    mouth: gapeOf(r),
    eye: front
      ? add(r.head, [0.36 * b.head, 0.08 * b.head])
      : add(r.head, turn([0.36 * b.head, 0.18 * b.head], r.look)),
    head: add(r.head, [0, b.head * (front ? 0.9 : 1)]),
    wing: add(r.shoulder, turn([b.wing * 0.5, 0], wingAngle)),
    tail: add(r.rump, turn([b.tail, 0], tailDir)),
    feet: [r.hips[0], GROUND + 0.02],
    belly: r.body,
  };
  return b.facing === "left"
    ? Object.fromEntries(
        Object.entries(out).map(([k, v]) => [k, [-v[0], v[1]] as Vec]),
      )
    : out;
}

/**
 * The layout box: the perched bird's for its build, with room for its
 * tail behind and its beak before, the same in every pose.
 */
export function avianBounds(
  b: AvianBuild,
): readonly [number, number, number, number] {
  const r = solve({
    ...b,
    pose: "perch",
    amount: 1,
    from: null,
    neck: 0,
    headTip: 0,
  });
  const rad = (r.tilt * Math.PI) / 180;
  const ext = (a: number) => Math.abs(b.along * a) + 0.04;
  const bodyX = ext(Math.cos(rad)) + Math.abs(b.across * Math.sin(rad));
  const tailEnd = add(
    r.rump,
    turn([b.tail, 0], r.tilt + 194 - (b.tailUp ?? 0)),
  );
  const front = b.face === "front";
  const tip = beakTip(r);
  const x0 = Math.min(-bodyX, tailEnd[0] - 0.1, r.head[0] - b.head) - 0.05;
  const x1 =
    Math.max(bodyX, tip[0] + 0.05, r.head[0] + b.head * (front ? 1 : 1.1)) +
    0.05;
  const y1 = r.head[1] + b.head * (b.tufts ? 1.3 : 1.05) + 0.05;
  const box: [number, number, number, number] = [x0, GROUND, x1, y1];
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props ----------------------------------------------------------------

/** The build a bird takes with nothing given: a small songbird's. */
const BASE = {
  along: 0.6,
  across: 0.42,
  tilt: 26,
  head: 0.29,
  rise: 0.84,
  bill: 0.26,
  wing: 0.86,
  tail: 0.66,
} as const;

const proportions = z
  .object({
    length: z.number().positive().max(3).default(1),
    girth: z.number().positive().max(3).default(1),
    head: z.number().positive().max(3).default(1),
    beak: z.number().positive().max(5).default(1),
    wing: z.number().positive().max(3).default(1),
    tail: z.number().min(0).max(4).default(1),
    height: z.number().positive().max(4).default(1),
  })
  .prefault({});

const colors = z
  .object({
    back: z.string().optional(),
    breast: z.string().optional(),
    face: z.string().optional(),
    legs: z.string().optional(),
    beak: z.string().optional(),
    tail: z.string().optional(),
    wing: z.string().optional(),
    cheek: z.string().optional(),
    throat: z.string().optional(),
    collar: z.string().optional(),
  })
  .default({});

const props = z.object({
  /**
   * A species by name (species.ts): its build, under the props given
   * here.
   */
  asset: z.string().optional(),
  face: z.enum(FACES).default("side"),
  beak: z.enum(BEAKS).default("short"),
  tail: z.enum(BIRD_TAILS).default("notched"),
  tufts: z.boolean().default(false),
  /** A comb and wattles, in this color. */
  comb: z.string().optional(),
  /** Degrees the tail is carried up. */
  tailUp: z.number().min(-30).max(90).optional(),
  iris: z.string().optional(),
  brow: z.boolean().default(false),
  talons: z.boolean().default(false),
  markings: z.enum(BIRD_MARKINGS).default("none"),
  /** Degrees the body leans up from level when perched. */
  posture: z.number().min(-10).max(95).default(BASE.tilt),
  proportions,
  /** The back and wings; the rest follow from it unless given. */
  color: z.string().default("#7a6858"),
  plumage: colors,
  /** One color outlining every part. */
  outline: z.string().optional(),
  pose: z.string().default("perch"),
  /** How far from perched into the pose, 0 to 1. */
  amount: z.number().default(1),
  wings: z.number().optional(),
  flap: z.number().default(0),
  mouth: z.number().default(0),
  eyes: z.number().default(1),
  head: z.number().default(0),
  neck: z.number().default(0),
  perch: z.boolean().default(false),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

/** A plumage from a back color, each other color given or taken from it. */
export function plumageFrom(
  back: string,
  given: { readonly [K in keyof Plumage]?: string | undefined } = {},
): Plumage {
  return {
    back,
    breast: given.breast ?? mix(back, "#fbf7ee", 0.55),
    face: given.face ?? back,
    legs: given.legs ?? "#a58670",
    beak: given.beak ?? "#e2b24a",
    ...(given.tail === undefined ? {} : { tail: given.tail }),
    ...(given.cheek === undefined ? {} : { cheek: given.cheek }),
    ...(given.wing === undefined ? {} : { wing: given.wing }),
    ...(given.throat === undefined ? {} : { throat: given.throat }),
    ...(given.collar === undefined ? {} : { collar: given.collar }),
  };
}

/** The build, and while a set moves its pose, the pose it left. */
function buildIn(p: Props, ctx: RenderContext | undefined): AvianBuild {
  const b = buildOf(p);
  const was = ctx?.between;
  if (was === undefined) {
    return b;
  }
  const from = was.from as Props;
  return { ...b, from: { pose: from.pose, amount: from.amount, t: was.t } };
}

function buildOf(p: Props): AvianBuild {
  const q = p.proportions;
  return {
    along: BASE.along * q.length,
    across: BASE.across * q.girth,
    tilt: p.posture,
    head: BASE.head * q.head,
    rise: BASE.rise * q.height,
    beak: p.beak,
    bill: BASE.bill * q.beak,
    face: p.face,
    ...(p.comb === undefined ? {} : { comb: named(p.comb, {}) }),
    ...(p.tailUp === undefined ? {} : { tailUp: p.tailUp }),
    wing: BASE.wing * q.wing,
    tail: BASE.tail * q.tail,
    tailTip: p.tail,
    tufts: p.tufts,
    iris: p.iris ?? null,
    brow: p.brow,
    talons: p.talons,
    markings: p.markings,
    plumage: plumageFrom(p.plumage.back ?? p.color, p.plumage),
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    pose: p.pose,
    amount: p.amount,
    from: null,
    wings: p.wings,
    flap: p.flap,
    mouth: p.mouth,
    eyes: p.eyes,
    headTip: p.head,
    neck: p.neck,
    perch: p.perch,
    facing: p.facing,
  };
}

export const Avian = component({
  describe:
    'A bird. Built from its parts, in profile: asset names a species, a ready build, as scene_library {"assets": "…"} finds them; the props given beside it change its build. face: side, or front (a facial disc and both eyes turned to you, the beak pointing down, feet apart, whichever way its body faces); beak: short, hook, long, flat; tail: notched, square, pointed; tufts: true (ear tufts on a front face, a crest on a side one); comb: a color for a comb and wattles; tailUp: degrees the tail is carried up; iris: a color, for a great round eye; brow (shading the eye) and talons (hooked claws): true; markings: none, bars, spots on the breast. posture: degrees the body leans up when perched (26, to 80 nearly upright). proportions scales length, girth, head, beak, wing, tail and height (legs) from 1. color is its back and wings; plumage gives breast, face, legs, beak, tail and wing colors, each taken from the back unless given, and cheek (pale under a dark hood, parted by a dark stripe from the eye, a falcon\'s), throat (a hummingbird\'s gorget) and collar (a ring at the neck, a drake mallard\'s); outline: a color for a cartoon line, heavy round the bird and thin inside; without one, figures are flat, parts told apart by tone: use it sparingly, to stand a figure off a busy picture. pose: perch, peck, fly; amount (0 to 1) carries it in. wings (0 folded to 1 raised) and flap (count wingbeats: animate a param from 0 to 3 for three) move the wings; mouth (0 to 1) opens the beak; eyes (1 open, 0 shut); head tips the head up by degrees; neck (0 to 1) stretches it, as in a gulp. perch: true draws a branch under its feet. facing: right or left. Anchors: beak (its tip), mouth, eye, head (its top), wing, tail (its tip), feet, belly. Keyed parts include head, beak, eye, wing, tail, body, breast, leg. An invisible path keyed "gullet" runs from the mouth to the belly, so {"along": "bird.gullet", "param": "s", "orient": true} swallows prey head first.',
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["pose", "amount"],
  render: (p: Props, ctx) => drawAvian(buildIn(p, ctx), "bird", "Avian", true),
  anchors: (p: Props, ctx) => avianAnchors(buildIn(p, ctx)),
  bounds: (p: Props) => avianBounds(buildOf(p)),
});
