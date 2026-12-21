/**
 * Cephalopod: an octopus, a squid, a cuttlefish or a nautilus, built
 * from its parts, seen from the side and a little above or from
 * straight above (notebooks/assets.md, "Cephalopod").
 *
 * The mantle and head are one tube in 3D (tube.ts's stations), bent
 * only where the head meets the mantle. The mantle keeps its length
 * when it contracts: a squid's tunic stiffens it, and an octopus holds
 * it with its longitudinal muscles (Wikipedia, "Cephalopod"). So a jet
 * narrows the mantle and never shortens it.
 *
 * The arms are muscular hydrostats: no joints, a constant volume, and a
 * bend "in any plane", "localized" or "over the entire length" (Kier
 * 2016). So an arm is drawn as a curve of fixed length, integrated from
 * its root along its length by a curvature that a pose gives at every
 * point, never as points to reach. Every pose, and every blend between
 * two, keeps each arm exactly as long as it is; a tentacle's strike
 * lengthens it as a hydrostat does, thinning it to keep its volume.
 *
 * A nautilus is its own shell: a logarithmic spiral widening by the
 * ratio its references give every quarter turn, its whorls drawn as
 * rings round the spiral, with the head, hood and tentacles at its
 * aperture.
 */

import { SKIN_BOX, drawSkin, openOf, skinPlaces } from "./cephalopod-skin.ts";
import { isDark, mirrored, painted, silhouette, toned } from "./anatomy.ts";
import { ellipsoid, rounded, stepOf } from "./arthropod.ts";
import { hull } from "./chelonian.ts";
import { SPREAD, squidCut } from "./cephalopod-cut.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, polygon } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { linear } from "./gradient.ts";
import { formatColor, parseColor, withAlpha } from "./color.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import type { Strand } from "./strand.ts";
import {
  STRAND_STEPS,
  blendCurves,
  ccw,
  ringPts,
  softened,
  strand,
  toward,
  tubePath,
} from "./strand.ts";
import { suggest } from "./suggest.ts";
import type { Camera, Station, V3, View } from "./tube.ts";
import {
  facingAngle,
  VIEWS,
  add3,
  cameraOf,
  cross3,
  depthOf,
  dot3,
  framed,
  insidePolygon,
  len3,
  norm3,
  onRun,
  patchOn,
  project,
  scale3,
  sub3,
  surface,
  toViewer,
} from "./tube.ts";
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;
const SCLERA = "#fbfaf7";
const PUPIL = "#0f0c0b";
const MIST = "#cfd9df";

// ----- The build ------------------------------------------------------------

export const CEPHALOPOD_FORMS = [
  "octopus",
  "squid",
  "cuttlefish",
  "nautilus",
] as const;
export type CephalopodForm = (typeof CEPHALOPOD_FORMS)[number];
export const CEPHALOPOD_PUPILS = ["bar", "round", "w", "pinhole"] as const;
const MARKINGS = ["none", "mottled"] as const;

/** A mood, as the numbers that make it, each 0 to 1. */
export interface CephalopodFeeling {
  /** The head and mantle raised, the eyes up. */
  readonly rise: number;
  /** The arms curled and folded close; a nautilus withdrawn. */
  readonly curl: number;
  /** The arms spread and reaching ahead, as to seize. */
  readonly spread: number;
  /** The first arms raised. */
  readonly raise: number;
  /** The skin paled, its chromatophores shut. */
  readonly pale: number;
  /** The skin matched to the bottom: chromatophores open, skin textured. */
  readonly camo: number;
  /** A cloud of ink let out of the siphon. */
  readonly ink: number;
  /** A startle display: dark eye rings, or a cuttlefish's eyespots. */
  readonly display: number;
  /** The body flattened against the bottom. */
  readonly flat: number;
}

export const CEPHALOPOD_MOOD_TABLE: Readonly<
  Record<string, CephalopodFeeling>
> = {
  calm: {
    rise: 0,
    curl: 0,
    spread: 0,
    raise: 0,
    pale: 0,
    camo: 0,
    ink: 0,
    display: 0,
    flat: 0,
  },
  resting: {
    rise: 0,
    curl: 1,
    spread: 0,
    raise: 0,
    pale: 0,
    camo: 0,
    ink: 0,
    display: 0,
    flat: 0,
  },
  alert: {
    rise: 1,
    curl: 0,
    spread: 0,
    raise: 0.6,
    pale: 0.35,
    camo: 0,
    ink: 0,
    display: 0,
    flat: 0,
  },
  camouflaged: {
    rise: 0,
    curl: 0.35,
    spread: 0,
    raise: 0,
    pale: 0,
    camo: 1,
    ink: 0,
    display: 0,
    flat: 1,
  },
  // Blanch, ink and jet: paled, the ink let out as a decoy.
  threatened: {
    rise: 0.4,
    curl: 0,
    spread: 0,
    raise: 0,
    pale: 0.85,
    camo: 0,
    ink: 1,
    display: 0,
    flat: 0,
  },
  // A deimatic display, a bluff held in place: pale, with dark eye
  // rings (an octopus) or a pair of eyespots (a cuttlefish).
  display: {
    rise: 0.3,
    curl: 0,
    spread: 0.2,
    raise: 0.3,
    pale: 0.75,
    camo: 0,
    ink: 0,
    display: 1,
    flat: 0.5,
  },
  hunting: {
    rise: 0.4,
    curl: 0,
    spread: 1,
    raise: 0.4,
    pale: 0,
    camo: 0,
    ink: 0,
    display: 0,
    flat: 0,
  },
};
export const CEPHALOPOD_MOODS = Object.keys(CEPHALOPOD_MOOD_TABLE);

/** Proportions, each a measure references give, over the mantle's length (a nautilus's: over its shell's diameter). */
export interface CephalopodProportions {
  /** The longest arm's length. */
  readonly arms: number;
  /** A tentacle's relaxed length, from the arm crown to the club's tip. */
  readonly tentacles: number;
  /** How much of the mantle's length the fins run along. */
  readonly fin: number;
  /** The fins' width: both across, rhombic fins; one, a skirt. */
  readonly finWidth: number;
  /** The eye's diameter. */
  readonly eye: number;
  /** The web's depth, as a share of an arm's length. */
  readonly web: number;
  /** The mantle's width, the body's girth. */
  readonly girth: number;
  /** A nautilus's coil: how much its shell widens every quarter turn. */
  readonly coil: number;
  /** Mottling's patches, and a sucker's size. */
  readonly marks: number;
}

export interface CephalopodColors {
  readonly skin: string;
  readonly belly: string;
  readonly dark: string;
  readonly accent: string;
  readonly pale: string;
  readonly camo: string;
  readonly sucker: string;
  readonly iris: string;
  readonly ink: string;
  readonly eyespot: string;
  readonly shell: string;
  readonly stripes: string;
  readonly hood: string;
}

export interface CephalopodBuild {
  readonly form: CephalopodForm;
  readonly pupil: (typeof CEPHALOPOD_PUPILS)[number];
  readonly markings: (typeof MARKINGS)[number];
  readonly marks: number;
  readonly eyespots: boolean;
  readonly rows: number;
  readonly cirri: number;
  readonly chambers: number;
  readonly section: boolean;
  /** A patch of the skin up close, its chromatophores. */
  readonly close: boolean;
  readonly q: CephalopodProportions;
  readonly colors: CephalopodColors;
  readonly outline?: string;
  readonly feeling: CephalopodFeeling;
  readonly jet: number;
  readonly crawl: number;
  readonly swim: number;
  readonly strike: number;
  readonly clouds: number;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

// ----- The forms ------------------------------------------------------------

type Profile = readonly (readonly [number, number, number])[];

/**
 * A coleoid's shape, its lengths in mantle lengths: the head from the
 * arm crown to the mantle's opening, the body's half width and half
 * depth by distance from the crown, the eye along the head and round
 * it, each pair of arms' length as a share of the longest (I dorsal to
 * IV ventral), and an arm's radius at its root.
 */
export interface FormShape {
  readonly head: number;
  readonly profile: Profile;
  readonly eye: readonly [number, number];
  readonly pairs: readonly [number, number, number, number];
  readonly armR: number;
  readonly tentacles: boolean;
  readonly fins: "none" | "rhombic" | "skirt";
  readonly funnel: number;
}

const FORMS: Readonly<Record<Exclude<CephalopodForm, "nautilus">, FormShape>> =
  {
    // A round sac of a mantle over a short head, the eyes high on it.
    octopus: {
      head: 0.34,
      profile: [
        [0, 0.15, 0.13],
        [0.08, 0.2, 0.17],
        [0.17, 0.23, 0.2],
        [0.28, 0.18, 0.17],
        [0.34, 0.21, 0.2],
        [0.55, 0.33, 0.3],
        [0.85, 0.36, 0.32],
        [1.1, 0.3, 0.27],
        [1.27, 0.15, 0.14],
        [1.34, 0.012, 0.012],
      ],
      eye: [0.15, 62],
      pairs: [0.9, 1, 1, 1],
      armR: 0.085,
      tentacles: false,
      fins: "none",
      funnel: 0.24,
    },
    // A long, slender, pointed mantle, the fins at its back.
    squid: {
      head: 0.18,
      profile: [
        [0, 0.055, 0.05],
        [0.05, 0.08, 0.075],
        [0.1, 0.1, 0.092],
        [0.16, 0.084, 0.08],
        [0.18, 0.096, 0.09],
        [0.32, 0.098, 0.094],
        [0.68, 0.094, 0.09],
        [0.9, 0.07, 0.066],
        [1.06, 0.032, 0.03],
        [1.18, 0.006, 0.006],
      ],
      eye: [0.1, 92],
      pairs: [0.72, 0.88, 1, 0.94],
      armR: 0.026,
      tentacles: true,
      fins: "rhombic",
      funnel: 0.14,
    },
    // A broad, flattened oval, a fin round its edge.
    cuttlefish: {
      head: 0.19,
      profile: [
        [0, 0.09, 0.075],
        [0.06, 0.15, 0.11],
        [0.12, 0.19, 0.14],
        [0.17, 0.17, 0.12],
        [0.19, 0.22, 0.13],
        [0.36, 0.29, 0.165],
        [0.72, 0.29, 0.165],
        [0.96, 0.22, 0.13],
        [1.12, 0.09, 0.06],
        [1.19, 0.01, 0.01],
      ],
      eye: [0.11, 78],
      pairs: [0.82, 0.92, 1, 0.98],
      armR: 0.045,
      tentacles: true,
      fins: "skirt",
      funnel: 0.15,
    },
  };

/** Each form's proportions where a build gives none. */
const DEFAULT_Q: Readonly<Record<CephalopodForm, CephalopodProportions>> = {
  octopus: {
    arms: 3.4,
    tentacles: 0,
    fin: 0,
    finWidth: 0,
    eye: 0.13,
    web: 0.18,
    girth: 1,
    coil: 1.33,
    marks: 1,
  },
  squid: {
    arms: 0.32,
    tentacles: 0.65,
    fin: 0.6,
    finWidth: 0.47,
    eye: 0.13,
    web: 0,
    girth: 1,
    coil: 1.33,
    marks: 1,
  },
  cuttlefish: {
    arms: 0.3,
    tentacles: 0.69,
    fin: 0.95,
    finWidth: 0.06,
    eye: 0.11,
    web: 0,
    girth: 1,
    coil: 1.33,
    marks: 1,
  },
  nautilus: {
    arms: 0,
    tentacles: 0.3,
    fin: 0,
    finWidth: 0,
    eye: 0.09,
    web: 0,
    girth: 1,
    coil: 1.33,
    marks: 1,
  },
};

const DEFAULT_PUPIL: Readonly<
  Record<CephalopodForm, (typeof CEPHALOPOD_PUPILS)[number]>
> = {
  octopus: "bar",
  squid: "round",
  cuttlefish: "w",
  nautilus: "pinhole",
};

/** A strike lengthens a tentacle's stalk by this much (40–80%, Kier 2016). */
export const STRIKE_STRETCH = 1.6;

/** An escape jet narrows the mantle to this share of its girth (notebooks/assets.md). */
export const JET_SQUEEZE = 0.69;

/** Stations along the body, crown to mantle tip. */
const STATIONS = 40;

// ----- Arms as curves of fixed length --------------------------------------

/** A rotation pitching `T` up toward the vertical at `k` radians per unit length. */
function upward(T: V3, k: number): V3 {
  return toward(T, [0, 0, 1], k);
}

// ----- The pose -----------------------------------------------------------------

export interface Pose {
  readonly crown: V3;
  /** Degrees the head's axis and the mantle's rise behind the crown. */
  readonly headPitch: number;
  readonly mantlePitch: number;
  /** The mantle's girth now, 1 at rest: a jet narrows it. */
  readonly squeeze: number;
  /** How flat the body is pressed, 1 at rest. */
  readonly depth: number;
  /** 0 to 1: the arms drawn together behind in a jet. */
  readonly trail: number;
  /** A crawl's step for each set of arms. */
  readonly steps: readonly [
    { readonly along: number; readonly lift: number },
    { readonly along: number; readonly lift: number },
  ];
  /** 0 to 1 the tentacles' strike, and how far a tentacle is stretched. */
  readonly strike: number;
  readonly stretch: number;
  /** The fins' beat: the angle of a squid's, a cuttlefish skirt's wave phase and size. */
  readonly finBeat: number;
  readonly finWave: number;
  /** The jet's flow from the siphon, 0 to 1. */
  readonly flow: number;
}

/** The mantle's girth through a jet: refilled a little past rest, squeezed, eased back. */
function jetSqueeze(p: number): {
  readonly squeeze: number;
  readonly flow: number;
} {
  if (p < 0.3) {
    return { squeeze: 1 + 0.06 * smoothstep(p / 0.3), flow: 0 };
  }
  if (p < 0.55) {
    const t = smoothstep((p - 0.3) / 0.25);
    return {
      squeeze: lerp(1.06, JET_SQUEEZE, t),
      flow: libm.sin(Math.PI * ((p - 0.3) / 0.25)),
    };
  }
  return {
    squeeze: lerp(JET_SQUEEZE, 1, smoothstep((p - 0.55) / 0.45)),
    flow: 0,
  };
}

function poseOf(b: CephalopodBuild): Pose {
  const f = b.feeling;
  const jp = b.jet === 0 ? 0 : cycle(b.jet).phase;
  const { squeeze, flow } = jetSqueeze(jp);
  // The arms gather behind as the jet drives the body mantle first, and
  // come back by the count's end.
  const trail = jp === 0 ? 0 : libm.pow(libm.sin(Math.PI * jp), 0.7);
  const steps = [stepOf(b.crawl, 0), stepOf(b.crawl, 1)] as const;
  const sp = b.strike === 0 ? 0 : cycle(b.strike).phase;
  // Out in a quarter, held, drawn back by the count's end.
  const strike =
    sp < 0.22
      ? smoothstep(sp / 0.22)
      : sp < 0.4
        ? 1
        : 1 - smoothstep((sp - 0.4) / 0.6);
  const swim = b.swim === 0 ? 0 : cycle(b.swim).phase;
  const finBeat = libm.sin(2 * Math.PI * swim);
  const finWave = swim;
  if (b.form === "octopus") {
    const bob =
      0.035 * Math.max(steps[0].lift, steps[1].lift) * (b.crawl === 0 ? 0 : 1);
    const z0 =
      0.31 +
      0.17 * f.rise -
      0.1 * f.curl -
      0.13 * f.flat +
      0.05 * f.spread +
      bob;
    return {
      crown: [0, 0, lerp(z0, 0.62, trail)],
      headPitch: lerp(
        16 + 14 * f.rise - 8 * f.curl - 12 * f.flat - 6 * f.spread,
        0,
        trail,
      ),
      mantlePitch: lerp(
        48 + 22 * f.rise - 14 * f.curl - 34 * f.flat - 10 * f.spread,
        2,
        trail,
      ),
      squeeze,
      depth: 1 - 0.22 * f.flat,
      trail,
      steps,
      strike: 0,
      stretch: 1,
      finBeat: 0,
      finWave: 0,
      flow,
    };
  }
  const pitch = 3 * f.rise - 7 * f.spread + 4 * f.curl;
  return {
    crown: [0, 0, 0],
    headPitch: lerp(pitch, 0, trail),
    mantlePitch: lerp(pitch, 0, trail),
    squeeze,
    depth:
      1 - 0.18 * f.flat - 0.1 * f.display * (b.form === "cuttlefish" ? 1 : 0),
    trail,
    steps,
    strike,
    stretch: lerp(1, STRIKE_STRETCH, strike),
    finBeat,
    finWave,
    flow,
  };
}

// ----- The body -----------------------------------------------------------------

export interface Body {
  readonly st: Station[];
  /** Each station's distance from the crown, in mantle lengths. */
  readonly d: readonly number[];
  /** The last station of the head. */
  readonly HEAD: number;
  readonly shape: FormShape;
}

function bodyOf(b: CephalopodBuild, pose: Pose): Body {
  const shape = FORMS[b.form as Exclude<CephalopodForm, "nautilus">];
  const prof = shape.profile;
  const total = prof[prof.length - 1]![0];
  const rx = rounded(prof.map(([d, x]) => [d, x] as const));
  const ry = rounded(prof.map(([d, , y]) => [d, y] as const));
  const d = Array.from(
    { length: STATIONS + 1 },
    (_, i) => (total * i) / STATIONS,
  );
  const pts: V3[] = [];
  let p = pose.crown;
  const g = b.q.girth;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= STATIONS; i++) {
    if (i > 0) {
      const mid = (d[i]! + d[i - 1]!) / 2;
      // The head's axis bends into the mantle's about the neck.
      const t = smoothstep((mid - shape.head * 0.55) / 0.45);
      const a = lerp(pose.headPitch, pose.mantlePitch, t) * DEG;
      const step = d[i]! - d[i - 1]!;
      p = add3(p, [-libm.cos(a) * step, 0, libm.sin(a) * step]);
    }
    pts.push(p);
    // The mantle narrows in a jet; the head does not.
    const m = smoothstep((d[i]! - shape.head) / 0.12);
    const k = lerp(1, pose.squeeze, m) * g;
    xs.push(Math.max(0.004, rx(d[i]!) * k));
    ys.push(Math.max(0.004, ry(d[i]!) * k * pose.depth));
  }
  const HEAD = d.findIndex((x) => x >= shape.head);
  return { st: framed(pts, xs, ys, HEAD), d, HEAD, shape };
}

/** The station nearest `x` mantle lengths from the crown. */
function at(body: Body, x: number): number {
  let best = 0;
  for (let i = 1; i < body.d.length; i++) {
    if (Math.abs(body.d[i]! - x) < Math.abs(body.d[best]! - x)) {
      best = i;
    }
  }
  return best;
}

/** The fractional station index `x` mantle lengths from the crown. */
function kAt(body: Body, x: number): number {
  const total = body.d[body.d.length - 1]!;
  return clamp(x / total) * (body.d.length - 1);
}

// ----- Arms ---------------------------------------------------------------------

export interface Arm {
  readonly key: string;
  readonly pair: number;
  readonly side: -1 | 1;
  readonly tentacle: boolean;
  readonly curve: Strand;
  /** Where the club begins, as a share of the curve; 1 for an arm. */
  readonly club: number;
}

/** The angle round the crown of each pair, from the back (0) toward the left. */
const PAIR_ANGLE = [22.5, 67.5, 112.5, 157.5];

function crownRoot(
  body: Body,
  theta: number,
): { readonly p: V3; readonly out: V3 } {
  const x = body.st[0]!;
  const a = theta * DEG;
  const out = add3(scale3(x.l, libm.sin(a)), scale3(x.u, libm.cos(a)));
  return {
    p: add3(
      x.p,
      add3(
        scale3(x.l, 0.8 * x.rx * libm.sin(a)),
        scale3(x.u, 0.8 * x.ry * libm.cos(a)),
      ),
    ),
    out: norm3(out),
  };
}

/** An arm's radius along it: stout at its root, tapering to a fine tip. */
function armRadius(r0: number): (u: number) => number {
  return (u) => r0 * (0.06 + 0.94 * libm.pow(1 - u, 1.15));
}

/**
 * The arm whose suckers are the part "suckers": one on the far side,
 * since suckers face the other arms and so, over there, the viewer. A
 * squid's or cuttlefish's is its far tentacle, whose club stands clear
 * of the arms.
 */
const SUCKERS: Readonly<Record<CephalopodForm, string>> = {
  octopus: "arm2Far",
  squid: "tentacleFar",
  cuttlefish: "tentacleFar",
  nautilus: "",
};

/**
 * How far each arm on the bottom curls, near side then far, over the
 * pose's own curl. All eight curl the same way round the body, by
 * differing amounts: neighbors that curl toward each other meet at their
 * tips, and eight arms read as four closed loops.
 */
const CURL_SHARE = [
  [1, 0.8, 1.1, 0.85],
  [0.8, 1.1, 0.85, 1],
];

/** The angle, up to a right angle, at which a falling `arc` of the angle is `s` long. */
function angleFor(arc: (a: number) => number, s: number): number {
  let lo = 1e-3;
  let hi = Math.PI / 2;
  if (arc(hi) >= s) {
    return hi;
  }
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (arc(mid) > s) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/** An octopus's arm on the ground: down from the crown, then along the bottom. */
function groundArm(
  b: CephalopodBuild,
  body: Body,
  pose: Pose,
  pair: number,
  side: -1 | 1,
): Strand {
  const f = b.feeling;
  const shape = body.shape;
  const L = b.q.arms * shape.pairs[pair]!;
  const r0 = shape.armR * Math.sqrt(b.q.arms / 3.4) * b.q.girth;
  const radius = armRadius(r0);
  const root = crownRoot(body, side * PAIR_ANGLE[pair]!);
  const set = (pair + (side > 0 ? 1 : 0)) % 2;
  const step = pose.steps[set]!;
  const hunt = f.spread * [26, 30, 8, -6][pair]!;
  const yaw =
    [22, 62, 106, 150][pair]! -
    hunt -
    f.curl * [-6, 4, 8, 10][pair]! +
    f.flat * [6, 4, 2, 0][pair]! -
    step.along * 30;
  // Down from the root in one arc that levels where it meets the
  // bottom: an arc of radius rho through angle dip drops rho(1 - cos dip)
  // over rho·dip of the arm. The angle is kept to what an arc of a few
  // steps' length, and at most half the arm, can drop through.
  const ground = radius(0.25);
  const drop = Math.max(0.005, root.p[2] - ground);
  const arcOf = (a: number): number => (drop * a) / (1 - libm.cos(a));
  const wanted =
    (42 + 22 * f.curl - 18 * f.spread - 10 * f.flat - 22 * step.lift) * DEG;
  const dipA = clamp(
    wanted,
    angleFor(arcOf, 0.55 * L),
    angleFor(arcOf, (3 * L) / STRAND_STEPS),
  );
  const dip = dipA / DEG;
  const heading: V3 = [libm.cos(yaw * DEG), side * libm.sin(yaw * DEG), 0];
  const d0 = norm3(
    add3(scale3(heading, libm.cos(dip * DEG)), [0, 0, -libm.sin(dip * DEG)]),
  );
  const rho = drop / (1 - libm.cos(dipA));
  const s1 = rho * dipA;
  const sign = -1;
  const share = CURL_SHARE[side < 0 ? 0 : 1]![pair]!;
  const turns0 = 0.05 + 0.5 * f.curl - 0.04 * f.spread;
  const turns1 = 0.75 + 1.1 * f.curl - 0.35 * f.spread - 0.3 * f.flat;
  // A curl lies on the bottom; a stepping arm's curl lifts off it, the
  // plane it curls in tilted up on the side it curls toward, about an
  // axis fixed for the arm, so it never climbs as it turns.
  const lift = (3 + 9 * step.lift) * DEG;
  const hp = norm3(cross3(heading, [0, 0, 1]), [0, 1, 0]);
  const tilted = (h: V3): V3 =>
    add3(scale3([0, 0, 1], sign * libm.cos(lift)), scale3(h, libm.sin(lift)));
  // The curl turns toward axis × heading: that way must rise.
  const axis =
    cross3(tilted(hp), heading)[2] >= 0 ? tilted(hp) : tilted(scale3(hp, -1));
  // The suckers face the mouth at the root, and the bottom once the arm lies on it.
  const ground2 = strand(root.p, d0, [0, 0, -1], L, radius, (u, T) => {
    // The step the arc ends in turns by the share of it in the arc, so
    // the arm leaves it level, neither into the bottom nor off it.
    const s = u * L;
    const du = L / STRAND_STEPS;
    const inArc = clamp((s1 - s) / du + 0.5);
    if (inArc > 0) {
      return upward(T, inArc / rho);
    }
    const v = (s - s1) / Math.max(1e-6, L - s1);
    const k =
      ((2 * Math.PI) / Math.max(1e-6, L - s1)) *
      share *
      (turns0 + turns1 * 3.5 * libm.pow(v, 2.5));
    // An arm curls toward its suckers, so lying on the bottom it turns
    // them from the bottom to the inside of its curl, a quarter twist
    // over the first third of its run along it.
    const twist = v < 1 / 3 ? (sign * (Math.PI / 2)) / ((L - s1) / 3) : 0;
    return add3(scale3(axis, k), scale3(T, twist));
  });
  if (pose.trail <= 0) {
    return ground2;
  }
  const trailed = trailingArm(body, pair, side, L, radius);
  return blendCurves(ground2, trailed, pose.trail);
}

/** An arm streaming straight ahead of the crown, as in a jet the arms trail. */
function trailingArm(
  body: Body,
  pair: number,
  side: -1 | 1,
  L: number,
  radius: (u: number) => number,
): Strand {
  const root = crownRoot(body, side * PAIR_ANGLE[pair]!);
  const T0 = norm3(add3(body.st[0]!.t, scale3(root.out, 0.12)));
  // Bent gently back toward the axis, so the tips gather.
  return strand(root.p, T0, scale3(root.out, -1), L, radius, (u, T) =>
    toward(T, scale3(root.out, -1), (0.35 * (1 - u)) / L),
  );
}

/** A squid's or cuttlefish's arm in the water: ahead of the crown, gathered, the tip curled. */
function waterArm(
  b: CephalopodBuild,
  body: Body,
  pose: Pose,
  pair: number,
  side: -1 | 1,
): Strand {
  const f = b.feeling;
  const shape = body.shape;
  const L = b.q.arms * shape.pairs[pair]!;
  const radius = armRadius(shape.armR * b.q.girth);
  const root = crownRoot(body, side * PAIR_ANGLE[pair]!);
  const x0 = body.st[0]!;
  // Out from the axis: spread wider to seize, apart for a strike.
  const out = (6 + 26 * f.spread + 10 * pose.strike + 4 * pair) * DEG;
  // Hanging a little below the axis, as a squid holds its arms.
  const sag = (pair - 1.5) * -0.06 - 0.1;
  const T0 = norm3(
    add3(
      add3(scale3(x0.t, libm.cos(out)), scale3(root.out, libm.sin(out))),
      scale3(x0.u, sag * (1 - f.spread)),
    ),
  );
  const raised = pair === 0 ? f.raise : pair === 1 ? 0.35 * f.raise : 0;
  const turns = 0.12 + 0.55 * f.curl - 0.1 * f.spread;
  const own = strand(root.p, T0, scale3(root.out, -1), L, radius, (u, T) => {
    // Gathered toward the axis, the tip curled toward the oral side,
    // a raised arm bent up and back over the head.
    const oralSide = scale3(root.out, -1);
    const gather = toward(
      T,
      oralSide,
      ((2 * Math.PI * turns) / L) * (0.4 + 2.2 * u * u),
    );
    const lift = toward(
      T,
      x0.u,
      ((Math.PI * 0.9 * raised) / L) * (1 - 0.4 * u),
    );
    return add3(gather, lift);
  });
  if (pose.trail <= 0) {
    return own;
  }
  return blendCurves(
    own,
    trailingArm(body, pair, side, L, radius),
    pose.trail,
    "y",
  );
}

/**
 * A tentacle: at rest held among the arms at its measured length, its
 * club past their tips; in a strike shot straight ahead, lengthened by
 * STRIKE_STRETCH, its radius thinned by the root of its lengthening,
 * so its volume holds.
 */
function tentacleOf(
  b: CephalopodBuild,
  body: Body,
  pose: Pose,
  side: -1 | 1,
): Strand {
  const f = b.feeling;
  const shape = body.shape;
  const e = pose.stretch;
  const L = b.q.tentacles * e;
  const r0 = shape.armR * 0.62 * b.q.girth;
  const thin = 1 / Math.sqrt(e);
  const radius = (u: number): number =>
    r0 * thin * (0.75 - 0.25 * u) * (u > 0.72 ? 1.25 : 1);
  const root = crownRoot(body, side * 135);
  const x0 = body.st[0]!;
  const out = (4 + 18 * f.spread) * DEG * (1 - pose.strike);
  const T0 = norm3(
    add3(
      add3(scale3(x0.t, libm.cos(out)), scale3(root.out, libm.sin(out))),
      scale3(x0.u, -0.12 * (1 - pose.strike)),
    ),
  );
  const own = strand(root.p, T0, scale3(root.out, -1), L, radius, (u, T) =>
    toward(
      T,
      scale3(root.out, -1),
      ((1 - pose.strike) * (0.5 + 1.2 * u) * (0.2 + 0.4 * f.curl)) /
        Math.max(0.05, L),
    ),
  );
  if (pose.trail <= 0) {
    return own;
  }
  return blendCurves(
    own,
    strand(root.p, x0.t, scale3(root.out, -1), L, radius, (_u, T) =>
      toward(T, scale3(root.out, -1), 0.3 / Math.max(0.05, L)),
    ),
    pose.trail,
    "y",
  );
}

function armsOf(b: CephalopodBuild, body: Body, pose: Pose): Arm[] {
  const out: Arm[] = [];
  for (const side of [-1, 1] as const) {
    for (let pair = 0; pair < 4; pair++) {
      const curve =
        b.form === "octopus"
          ? groundArm(b, body, pose, pair, side)
          : waterArm(b, body, pose, pair, side);
      out.push({
        key: `arm${pair + 1}${side < 0 ? "" : "Far"}`,
        pair,
        side,
        tentacle: false,
        curve,
        club: 1,
      });
    }
    if (body.shape.tentacles) {
      out.push({
        key: side < 0 ? "tentacle" : "tentacleFar",
        pair: 2.5,
        side,
        tentacle: true,
        curve: tentacleOf(b, body, pose, side),
        club: 0.72,
      });
    }
  }
  return out;
}

// ----- Drawing helpers ---------------------------------------------------------

type Tone = (color: string, k: number) => string;

function toner(): Tone {
  const cache = new Map<string, string>();
  return (color, k) => {
    const q = Math.round(clamp(k, -1, 1) * 32) / 32;
    const key = `${color}|${q}`;
    let v = cache.get(key);
    if (v === undefined) {
      v = toned(color, q >= 0 ? 0.1 * q : 0.16 * q);
      cache.set(key, v);
    }
    return v;
  };
}

/** The outline of a run of stations: the union of the hulls of each two neighboring rings. */
function bodyPath(cam: Camera, st: readonly Station[]): P.Path {
  const rings = st.map((x) =>
    Array.from({ length: 18 }, (_, i) =>
      project(cam, surface(x, (360 * i) / 18)),
    ),
  );
  const out: P.Path[] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    out.push(P.polyline(ccw(hull([...rings[i]!, ...rings[i + 1]!])), true));
  }
  return out.flat();
}

/** Every point a path passes through, for the layout box. */
function pathPoints(d: P.Path): Vec[] {
  const out: Vec[] = [];
  for (const s of d) {
    for (let i = 0; i + 1 < s.pts.length; i += 2) {
      out.push([s.pts[i]!, s.pts[i + 1]!]);
    }
  }
  return out;
}

/** The outline a body's whole run makes, as one polygon to test against. */
function outlineOf(cam: Camera, st: readonly Station[]): Vec[] {
  const all: Vec[] = [];
  for (const x of st) {
    for (let i = 0; i < 12; i++) {
      all.push(project(cam, surface(x, 30 * i)));
    }
  }
  return hull(all);
}

/** An oval patch on the body: its middle along it and round it, its half length and half width in degrees. */
function oval(
  body: Body,
  x: number,
  theta: number,
  half: number,
  wide: number,
  n = 14,
): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [kAt(body, x + half * libm.cos(a)), theta + wide * libm.sin(a)];
  });
}

/**
 * The paler underside's outline, a lens along the belly's midline: it
 * narrows to the midline at both ends, as the skin's countershading
 * fades, where square ends would read as a plate set into the side.
 */
function underside(from: number, to: number): (readonly [number, number])[] {
  const half = (u: number): number => 36 * Math.sqrt(libm.sin(Math.PI * u));
  const us = Array.from({ length: 17 }, (_, i) => i / 16);
  return [
    ...us.map((u) => [lerp(from, to, u), 180 - half(u)] as const),
    ...us
      .slice(1, -1)
      .toReversed()
      .map((u) => [lerp(from, to, u), 180 + half(u)] as const),
  ];
}

function patchEl(
  cam: Camera,
  st: readonly Station[],
  pts: readonly (readonly [number, number])[],
  key: string,
  fill: string,
): Element | null {
  const o = patchOn(cam, st, pts);
  return o === null ? null : polygon(o, { key, fill, stroke: null });
}

// ----- Colors through a mood ----------------------------------------------------

interface Skin {
  readonly skin: string;
  readonly belly: string;
  /** How far the chromatophores are open, 0 shut to 1. */
  readonly open: number;
}

function skinOf(b: CephalopodBuild): Skin {
  const f = b.feeling;
  const c = b.colors;
  const camo = b.form === "nautilus" ? 0 : f.camo;
  const pale = b.form === "nautilus" ? 0 : f.pale;
  const skin = mix(mix(c.skin, c.camo, 0.6 * camo), c.pale, 0.82 * pale);
  const belly = mix(mix(c.belly, c.camo, 0.35 * camo), c.pale, 0.6 * pale);
  const rest = b.markings === "mottled" ? 0.42 : 0;
  const open = clamp(lerp(rest, 1, camo) * (1 - 0.9 * pale));
  return { skin, belly, open };
}

// ----- Eyes, siphon, web, suckers ----------------------------------------------

/** An eye on the head: where, its surface normal, and its axes on the skin. */
function eyeFrame(
  body: Body,
  side: -1 | 1,
): { readonly c: V3; readonly n: V3; readonly a1: V3; readonly a2: V3 } {
  const [ed, et] = body.shape.eye;
  const head = body.st.slice(0, body.HEAD + 2);
  const theta = side * et;
  const c = onRun(head, kAt(body, ed) / (head.length - 1), theta);
  const x = body.st[at(body, ed)]!;
  const a = theta * DEG;
  const n = norm3(
    add3(scale3(x.l, libm.sin(a) / x.rx), scale3(x.u, libm.cos(a) / x.ry)),
  );
  const a1 = norm3(sub3(x.t, scale3(n, dot3(x.t, n))));
  const a2 = cross3(n, a1);
  return { c, n, a1, a2 };
}

function onDisc(c: V3, a: V3, bb: V3, x: number, y: number): V3 {
  return add3(c, add3(scale3(a, x), scale3(bb, y)));
}

/** A pupil's outline on the disc, in its horizontal and vertical. */
function pupilShape(
  kind: (typeof CEPHALOPOD_PUPILS)[number],
  r: number,
  dilate: number,
): [number, number][] {
  const n = 20;
  if (kind === "round" || dilate > 0.5) {
    const k = kind === "round" ? 0.42 + 0.2 * dilate : 0.6;
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n;
      return [k * r * libm.cos(a), k * r * libm.sin(a)];
    });
  }
  if (kind === "pinhole") {
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n;
      return [0.16 * r * libm.cos(a), 0.16 * r * libm.sin(a)];
    });
  }
  if (kind === "bar") {
    // A rounded slot, held level.
    const w = 0.72 * r;
    const h = (0.17 + 0.25 * dilate) * r;
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n;
      const cx = libm.cos(a);
      const sy = libm.sin(a);
      return [w * Math.sign(cx) * libm.pow(Math.abs(cx), 0.45), h * sy];
    });
  }
  // A cuttlefish's W: a band dipping twice, its arms rising at either end.
  const top: [number, number][] = [];
  const bot: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const x = lerp(-0.78, 0.78, i / 12);
    const y = 0.28 * libm.cos((x / 0.78) * 2 * Math.PI) * r + 0.06 * r;
    const thick = (0.16 + 0.06 * Math.abs(x)) * r;
    top.push([x * r, y + thick / 2]);
    bot.push([x * r, y - thick / 2]);
  }
  return [...top, ...bot.reverse()];
}

function drawEye(
  b: CephalopodBuild,
  cam: Camera,
  body: Body,
  side: -1 | 1,
  skin: string,
  tone: Tone,
  k: number,
): Element | null {
  const { c, n, a1, a2 } = eyeFrame(body, side);
  const v = toViewer(cam);
  const face = dot3(n, v);
  // It bulges from the head, so from above both show past its edge.
  if (face < -0.3) {
    return null;
  }
  const f = b.feeling;
  const R = b.q.eye / 2;
  const display = b.form === "octopus" ? f.display : 0;
  const parts: Element[] = [];
  // The lid's ring of skin, the eye bulging from it.
  const lid = ellipsoid(
    cam,
    c,
    [scale3(a1, R * 1.32), scale3(a2, R * 1.22), scale3(n, R * 0.5)],
    22,
  );
  parts.push(
    path(P.smooth(lid, true), {
      key: "lid",
      fill:
        display > 0.02
          ? mix(tone(skin, k), "#191312", 0.85 * display)
          : tone(toned(skin, isDark(skin) ? 0.08 : -0.07), k),
      stroke: null,
    }),
  );
  const ball = ellipsoid(
    cam,
    add3(c, scale3(n, R * 0.12)),
    [scale3(a1, R), scale3(a2, R * 0.92), scale3(n, R * 0.45)],
    22,
  );
  parts.push(
    path(P.smooth(ball, true), {
      key: "iris",
      fill: b.colors.iris,
      stroke: null,
    }),
  );
  if (face < 0.08) {
    return group({ key: side < 0 ? "eye" : "eyeFar" }, parts);
  }
  // The pupil lies level, whichever way the head is turned.
  const top = add3(c, scale3(n, R * 0.48));
  const level = norm3(cross3(n, [0, 0, 1]), a1);
  const h = dot3(level, a1) >= 0 ? level : scale3(level, -1);
  const vv = cross3(n, h);
  const pupil = pupilShape(b.pupil, R, display).map(([x, y]) =>
    project(cam, onDisc(top, h, vv, x, y)),
  );
  parts.push(polygon(pupil, { key: "pupil", fill: PUPIL, stroke: null }));
  const [gx, gy] = project(cam, onDisc(top, h, vv, 0.3 * R, 0.32 * R));
  parts.push(
    path(P.circle(gx, gy, 0.12 * R), {
      key: "glint",
      fill: SCLERA,
      stroke: null,
    }),
  );
  return group({ key: side < 0 ? "eye" : "eyeFar" }, parts);
}

/**
 * The siphon: a short tube from under the mantle's edge, forward along
 * the head. An octopus turns it out to the side it needs, here the near
 * one, below the eye, and down as it jets, clear of the arms trailing
 * ahead. A squid's or cuttlefish's lies on the midline under the head,
 * and hangs below the head's outline, a squid's steeply, its eye being
 * as deep as its head, so it never crosses the eye.
 */
function siphonCurve(b: CephalopodBuild, body: Body, pose: Pose): Strand {
  const shape = body.shape;
  const octopus = b.form === "octopus";
  const base =
    body.st[Math.min(body.st.length - 1, body.HEAD + (octopus ? 1 : 0))]!;
  const root = octopus
    ? surface(base, lerp(-128, -150, pose.trail), 0.86)
    : surface(base, 180, 1);
  const dir = octopus
    ? add3(scale3(base.l, -0.18), scale3(base.u, lerp(-0.1, -0.5, pose.trail)))
    : scale3(base.u, b.form === "squid" ? -0.95 : -0.55);
  const r0 = shape.armR * (octopus ? 0.62 : 0.8) * b.q.girth;
  const mouth = 1 + 0.35 * pose.flow;
  return strand(
    root,
    norm3(add3(base.t, dir)),
    base.u,
    shape.funnel,
    (u) => r0 * lerp(1, 0.72 * mouth, u),
    (_u, T) =>
      octopus
        ? toward(T, base.u, (0.3 * (1 - pose.trail)) / shape.funnel)
        : toward(T, base.t, 0.3 / shape.funnel),
  );
}

// ----- Solving --------------------------------------------------------------------

export interface Solved {
  readonly cam: Camera;
  readonly pose: Pose;
  readonly body: Body;
  readonly arms: Arm[];
  readonly siphon: Strand;
}

/** A coleoid's pose solved: its body's stations, its arms and its siphon. */
export function solve(b: CephalopodBuild): Solved {
  const cam = cameraOf(b.view);
  const pose = poseOf(b);
  const body = bodyOf(b, pose);
  const arms = armsOf(b, body, pose);
  const siphon = siphonCurve(b, body, pose);
  return { cam, pose, body, arms, siphon };
}

/** How near a point is, as a tone from -1 (far) to 1 (near). */
function toneAt(cam: Camera, mid: V3, span: number, p: V3): number {
  return clamp((depthOf(cam, p) - depthOf(cam, mid)) / span, -1, 1);
}

function meanDepth(cam: Camera, pts: readonly V3[]): number {
  let s = 0;
  for (const p of pts) {
    s += depthOf(cam, p);
  }
  return s / pts.length;
}

interface Layer {
  readonly depth: number;
  readonly el: Element;
}

/** An arm drawn: its skin, its suckers on the oral side where it faces the camera, a club's four rows. */
function drawArm(
  b: CephalopodBuild,
  cam: Camera,
  arm: Arm,
  fill: string,
  sk: Skin,
  suckersKey: string,
  clip?: readonly [number, number, number, number],
): Element {
  const { pts, oral, r } = arm.curve;
  const els: Element[] = [];
  const isClub = (i: number): boolean => i / (pts.length - 1) >= arm.club;
  // A cut squid's tentacles may run out of its frame before their clubs.
  const clubOut = clip !== undefined && clubPast(cam, arm, clip);
  const stalk = pts.length;
  els.push(
    path(tubePath(cam, pts, r), {
      key: "skin",
      ...painted(b.outline)(fill),
    }),
  );
  // Patches of the open chromatophores along the arm's top: an
  // octopus's only, since on a short arm they would pass for suckers.
  if (sk.open > 0.05 && b.form === "octopus") {
    const spots: P.Path[] = [];
    for (let j = 0; j < 9; j++) {
      const u = 0.06 + j * 0.1;
      const i = Math.round(u * (stalk - 1));
      const p = pts[i]!;
      const aboral = scale3(oral[i]!, -1);
      if (dot3(aboral, toViewer(cam)) < -0.1) {
        continue;
      }
      const c = project(cam, add3(p, scale3(aboral, 0.45 * r[i]!)));
      spots.push(
        P.polyline(ringPts(c, r[i]! * (0.14 + 0.32 * sk.open), 10), true),
      );
    }
    if (spots.length > 0) {
      els.push(
        path(spots.flat(), {
          key: "spots",
          fill: mix(fill, b.colors.dark, 0.55 + 0.3 * sk.open),
          stroke: null,
        }),
      );
    }
  }
  if (arm.tentacle && !clubOut) {
    // The club: the last of the tentacle, broadened.
    const from = Math.floor(arm.club * (pts.length - 1));
    const cp = pts.slice(from);
    const cr = r.slice(from).map((x) => x * 1.25);
    els.push(
      path(tubePath(cam, cp, cr), {
        key: arm.side < 0 ? "club" : "clubFar",
        fill: toned(fill, -0.04),
        stroke: null,
      }),
    );
  }
  // Suckers: in rows on the oral side, those turned toward the camera.
  const v = toViewer(cam);
  const rims: P.Path[] = [];
  const pits: P.Path[] = [];
  let along = 0;
  const rows = arm.tentacle ? 1 : b.rows;
  for (let i = 1; i < pts.length; i++) {
    along += len3(sub3(pts[i]!, pts[i - 1]!));
    const club = arm.tentacle && isClub(i);
    if (arm.tentacle && (!club || clubOut)) {
      continue;
    }
    const ri = r[i]!;
    const size =
      ri * (club ? 0.34 : rows >= 4 ? 0.26 : rows === 2 ? 0.36 : 0.5);
    // Too fine to see, except on a club, which keeps its row as a strike
    // thins it, so a label on it never loses what it points at.
    if (size < 0.0035 && !club) {
      continue;
    }
    const gap = 2.4 * size;
    if (along < gap) {
      continue;
    }
    along = 0;
    const O = oral[i]!;
    const face = dot3(O, v);
    if (face < -0.05) {
      continue;
    }
    const T = norm3(sub3(pts[i]!, pts[i - 1]!));
    const B = cross3(T, O);
    const n = club ? 4 : rows;
    for (let row = 0; row < n; row++) {
      const off =
        n === 1 ? 0 : lerp(-0.55, 0.55, row / (n - 1)) * ri * (club ? 1.1 : 1);
      const at3 = add3(add3(pts[i]!, scale3(O, 0.78 * ri)), scale3(B, off));
      const c = project(cam, at3);
      const sq = Math.max(0.35, Math.sqrt(Math.max(0, face)));
      const rim = ellipseOn(cam, at3, T, B, size, size * sq);
      rims.push(P.polyline(rim.length > 0 ? rim : ringPts(c, size, 10), true));
      if (size > 0.006) {
        pits.push(P.polyline(ringPts(c, size * 0.38, 8), true));
      }
    }
  }
  if (rims.length > 0) {
    els.push(
      group({ key: suckersKey }, [
        path(rims.flat(), {
          key: "rims",
          fill:
            sk.skin === fill
              ? b.colors.sucker
              : mix(b.colors.sucker, fill, 0.25),
          stroke: null,
        }),
        ...(pits.length > 0
          ? [
              path(pits.flat(), {
                key: "pits",
                fill: toned(b.colors.sucker, -0.22),
                stroke: null,
              }),
            ]
          : []),
      ]),
    );
  }
  if (clip === undefined) {
    return group({ key: arm.key }, els);
  }
  // Run out of a cut squid's frame, an arm fades to nothing over the last
  // two fifths of what is drawn of it from its root under the head, so
  // the eye reads it as going on.
  const root = project(cam, pts[0]!)[0];
  const from: Vec = [lerp(root, clip[2], 0.6), 0];
  const to: Vec = [clip[2], 0];
  return group(
    { key: arm.key, clip },
    els.map((e) => fadeOut(e, from, to)),
  );
}

/** A small disc on a surface: its outline as the camera sees it. */
function ellipseOn(
  cam: Camera,
  c: V3,
  a: V3,
  bb: V3,
  ra: number,
  rb: number,
): Vec[] {
  return Array.from({ length: 10 }, (_, i) => {
    const t = (2 * Math.PI * i) / 10;
    return project(
      cam,
      add3(c, add3(scale3(a, ra * libm.cos(t)), scale3(bb, rb * libm.sin(t)))),
    );
  });
}

/** The octopus's web between neighboring arms, near their roots. */
function webPieces(
  b: CephalopodBuild,
  cam: Camera,
  arms: readonly Arm[],
  crown: V3,
  fill: string,
  tone: Tone,
  mid: V3,
): Layer[] {
  const ring = [
    ...[3, 2, 1, 0].map((p) => arms.find((a) => a.pair === p && a.side < 0)!),
    ...[0, 1, 2, 3].map((p) => arms.find((a) => a.pair === p && a.side > 0)!),
  ];
  const out: Layer[] = [];
  const m = Math.max(2, Math.round(b.q.web * STRAND_STEPS));
  for (let i = 0; i < ring.length; i++) {
    const A = ring[i]!.curve;
    const B = ring[(i + 1) % ring.length]!.curve;
    const ea = A.pts[m]!;
    const eb = B.pts[m]!;
    const midEdge = add3(
      scale3(add3(ea, eb), 0.5),
      scale3(sub3(crown, scale3(add3(ea, eb), 0.5)), 0.38),
    );
    const pts3: V3[] = [
      ...A.pts.slice(0, m + 1),
      midEdge,
      ...B.pts.slice(0, m + 1).reverse(),
    ];
    const depth = meanDepth(cam, pts3);
    out.push({
      depth,
      el: polygon(
        pts3.map((p) => project(cam, p)),
        {
          key: `w${i}`,
          fill: tone(toned(fill, -0.03), toneAt(cam, mid, 0.6, midEdge)),
          stroke: null,
        },
      ),
    });
  }
  return out;
}

// ----- Fins -------------------------------------------------------------------

/** A fin's outline: along the mantle's side, from its root out to its edge, beating. */
export function finPts(
  b: CephalopodBuild,
  body: Body,
  pose: Pose,
  side: -1 | 1,
): V3[] {
  const shape = body.shape;
  const total = body.d[body.d.length - 1]!;
  const start = total - b.q.fin;
  const n = 22;
  const inner: V3[] = [];
  const outer: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const x = start + f * b.q.fin * 0.985;
    const k = kAt(body, x);
    const j = Math.min(body.st.length - 2, Math.floor(k));
    const sa = body.st[j]!;
    const sb = body.st[j + 1]!;
    const tf = k - j;
    const root = add3(
      scale3(surface(sa, side * 90, 0.97), 1 - tf),
      scale3(surface(sb, side * 90, 0.97), tf),
    );
    const l = scale3(norm3(add3(scale3(sa.l, 1 - tf), scale3(sb.l, tf))), side);
    const u = norm3(add3(scale3(sa.u, 1 - tf), scale3(sb.u, tf)));
    const rx = lerp(sa.rx, sb.rx, tf);
    let span: number;
    let beat: number;
    if (shape.fins === "rhombic") {
      // The two fins together a rhombus, widest a third of the way back.
      const half = (b.q.finWidth / 2) * (f < 0.42 ? f / 0.42 : (1 - f) / 0.58);
      span = Math.max(0, half - rx);
      beat = 26 * pose.finBeat * DEG;
    } else {
      // A skirt the mantle's length, rippling in waves along it.
      span = b.q.finWidth * libm.pow(libm.sin(Math.PI * clamp(f * 1.02)), 0.35);
      const env = libm.sin(Math.PI * pose.finWave);
      beat =
        38 * DEG * env * libm.sin(2 * Math.PI * (2.5 * f - pose.finWave * 2));
    }
    const dir = add3(scale3(l, libm.cos(beat)), scale3(u, libm.sin(beat)));
    inner.push(root);
    outer.push(add3(root, scale3(dir, span)));
  }
  return [...inner, ...outer.reverse()];
}

// ----- The nautilus ----------------------------------------------------------------

export interface Shell {
  /** Rings round the last whorl, from a turn back to the aperture. */
  readonly st: Station[];
  readonly center: V3;
  /** The spiral's outer radius at angle `a` (radians, the aperture at `end`). */
  readonly rOut: (a: number) => number;
  readonly end: number;
  readonly b: number;
}

/** Rings round the last whorl. */
const SHELL_STEPS = 88;

/**
 * The shell's lip at an angle round the aperture, 0 at the venter and 90
 * on a flank, and from its root, 0, to its edge, 1: the flanks reach
 * forward of the venter, so the lip curves round from the side and
 * leaves the funnel its notch below, and they turn in a little at the
 * edge.
 */
function lipAt(shell: Shell, theta: number, e = 1): V3 {
  const ap = shell.st[shell.st.length - 1]!;
  const s = libm.sin(theta * DEG);
  return add3(
    add3(ap.p, scale3(ap.l, ap.rx * s * Math.sqrt(1 - 0.2 * e * e))),
    add3(
      scale3(ap.u, ap.ry * libm.cos(theta * DEG)),
      scale3(ap.t, 0.12 * e * s * s),
    ),
  );
}

/** The edge of a ring as the camera sees it, on the side `way` of where it faces. */
function rim(cam: Camera, st: Station, way: -1 | 1): Vec {
  return project(cam, surface(st, facingAngle(cam, st) + 90 * way));
}

/** The near edge of the lip, as the camera sees it from the side, from the venter up to the whorl before. */
function lipEdge(cam: Camera, shell: Shell): Vec[] {
  const from = facingAngle(cam, shell.st[shell.st.length - 1]!) - 90;
  return Array.from({ length: 33 }, (_, i) =>
    project(cam, lipAt(shell, from + (180 * i) / 32)),
  );
}

/** Everything the lip reaches, its root to its edge, as the camera sees it. */
function lipPoints(cam: Camera, shell: Shell): Vec[] {
  const out: Vec[] = [];
  for (let a = 0; a < 360; a += 6) {
    for (let e = 0; e <= 8; e++) {
      out.push(project(cam, lipAt(shell, a, e / 8)));
    }
  }
  return out;
}

/**
 * The shell's front edge from above, across from one flank to the
 * other: the lip, or the whorl that rises over it where that reaches
 * further.
 */
function frontEdge(cam: Camera, shell: Shell): Vec[] {
  const ap = shell.st[shell.st.length - 1]!;
  const half = shell.st.slice(0, Math.round(shell.st.length / 2));
  const whorl = hull(
    half.flatMap((x) =>
      Array.from({ length: 60 }, (_, i) => project(cam, surface(x, 6 * i))),
    ),
  );
  return Array.from({ length: 61 }, (_, i): Vec => {
    const s = lerp(-1, 1, i / 60);
    const y = ap.p[1] + s * ap.rx * Math.sqrt(0.8);
    let x = ap.p[0] + 0.12 * s * s;
    whorl.forEach((p, j) => {
      const q = whorl[(j + 1) % whorl.length]!;
      if (p[1] <= y !== q[1] <= y) {
        x = Math.max(x, lerp(p[0], q[0], (y - p[1]) / (q[1] - p[1])));
      }
    });
    return [x, y];
  });
}

/** Points along the coil's outer edge in its middle plane, at a share of its radius. */
function coilArc(
  cam: Camera,
  shell: Shell,
  a0: number,
  a1: number,
  share: number,
  n: number,
): Vec[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = lerp(a0, a1, i / n);
    const r = share * shell.rOut(a);
    return project(cam, [
      shell.center[0] + r * libm.cos(a),
      0,
      shell.center[2] + r * libm.sin(a),
    ]);
  });
}

/**
 * The shell's outline. From the side the coil's outer edge is one curve,
 * the last whorl's, ending in the lip, with the whorl before it filling
 * the middle. From above it is the widest the whorl reaches.
 */
function shellPath(cam: Camera, view: View, shell: Shell): P.Path {
  if (view === "above") {
    const all = lipPoints(cam, shell);
    for (const x of shell.st) {
      for (let a = 0; a < 360; a += 6) {
        all.push(project(cam, surface(x, a)));
      }
    }
    // All round the back, then across the front, where the lip on either
    // side stands back from the whorl that rises between.
    const front = frontEdge(cam, shell);
    const round = ccw(hull(all));
    const behind = round.map(([x]) => x < front[0]![0] - 1e-6);
    const from = behind.findIndex(
      (yes, i) => yes && !behind[(i + behind.length - 1) % behind.length]!,
    );
    const back = round.flatMap((_, i) => {
      const at = (from + i) % round.length;
      return behind[at]! ? [round[at]!] : [];
    });
    return P.polyline(ccw([...back, ...front]), true);
  }
  // Of a ring's two edges, the outer is the one nearer the venter.
  const outer = shell.st.map((x) => rim(cam, x, -1));
  const before = shell.end - 2 * Math.PI;
  return [
    ...P.smooth(ccw(softened([...outer, ...lipEdge(cam, shell)], 0.07)), true),
    ...P.smooth(
      ccw(coilArc(cam, shell, before - Math.PI, before + Math.PI, 0.985, 60)),
      true,
    ),
  ];
}

/** The aperture's angle round the coil: where the whorl's growth runs level, below the center. */
export function shellOf(b: CephalopodBuild): Shell {
  const growth = libm.log(b.q.coil) / (Math.PI / 2);
  const end = -libm.atan(1 / growth);
  const W = libm.exp(2 * Math.PI * growth);
  const center: V3 = [-0.42, 0, 1.0];
  const rOut = (a: number): number => libm.exp(growth * (a - end));
  const n = SHELL_STEPS;
  const pts: V3[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  const ts: V3[] = [];
  const us: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = end - 2 * Math.PI + (2 * Math.PI * i) / n;
    const ro = rOut(a);
    // The whorl's inner wall lies on the whorl before it.
    const ri = (0.6 * ro) / W;
    const rc = (ro + ri) / 2;
    const h = (ro - ri) / 2;
    const p: V3 = [
      center[0] + rc * libm.cos(a),
      0,
      center[2] + rc * libm.sin(a),
    ];
    const t = norm3([
      growth * libm.cos(a) - libm.sin(a),
      0,
      growth * libm.sin(a) + libm.cos(a),
    ]);
    const radial: V3 = [libm.cos(a), 0, libm.sin(a)];
    const u = norm3(sub3(radial, scale3(t, dot3(radial, t))));
    pts.push(p);
    xs.push(h * 0.82);
    ys.push(h);
    ts.push(t);
    us.push(u);
  }
  const st: Station[] = pts.map((p, i) => ({
    p,
    t: ts[i]!,
    u: us[i]!,
    l: cross3(us[i]!, ts[i]!),
    rx: xs[i]!,
    ry: ys[i]!,
  }));
  return { st, center, rOut, end, b: growth };
}

interface Nautilus {
  readonly shell: Shell;
  /** The head's stations, from its front back into the aperture. */
  readonly head: Station[];
  /** The hood's, over it and a little past it in front. */
  readonly hood: Station[];
  /** How far round from its top the hood reaches, in degrees. */
  readonly hoodEdge: number;
  readonly mouth: V3;
  readonly eye: Station;
  readonly cirri: Strand[];
  readonly siphon: Strand;
  readonly withdraw: number;
  readonly flow: number;
}

/** A blunt dome out of the aperture: round at its front, as wide as the aperture behind, sloping down as it comes forward. */
function dome(
  ap: Station,
  front: number,
  round: number,
  rx: number,
  ry: number,
): Station[] {
  const back = -0.3;
  const n = 32;
  const pts: V3[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = lerp(front, back, libm.pow(i / n, 1.8));
    const e = 1 - clamp((front - x) / round);
    const taper = Math.max(0.02, libm.pow(1 - libm.pow(e, 2.2), 1 / 2.2));
    pts.push(add3(ap.p, [x, 0, -0.5 * libm.pow(Math.max(0, x), 1.6)]));
    xs.push(ap.rx * rx * taper);
    ys.push(ap.ry * ry * taper);
  }
  return framed(pts, xs, ys, n);
}

function nautilusOf(b: CephalopodBuild): Nautilus {
  const f = b.feeling;
  const shell = shellOf(b);
  const ap = shell.st[shell.st.length - 1]!;
  const jp = b.jet === 0 ? 0 : cycle(b.jet).phase;
  const pulse = libm.sin(Math.PI * jp);
  const withdraw = clamp(f.curl + 0.2 * pulse);
  const flow =
    jp > 0.2 && jp < 0.75 ? libm.sin(Math.PI * ((jp - 0.2) / 0.55)) : 0;
  // Out of the shell, the head fills the aperture and the hood lies over
  // it. Drawn in, the hood comes down over all the rest and closes it.
  const drawn = clamp(withdraw / 0.9);
  const out = lerp(0.46, 0.2, drawn);
  const round = lerp(0.52, 0.18, drawn);
  const hood = dome(ap, out, round, 0.88, lerp(0.92, 1.02, drawn));
  const head = dome(ap, out - 0.07, round - 0.07, 0.84, 0.84);
  const hoodEdge = lerp(78, 180, smoothstep((drawn - 0.3) / 0.6));
  const eyeX = ap.p[0] + out - 0.235;
  const eye = head.reduce((a, x) =>
    Math.abs(x.p[0] - eyeX) < Math.abs(a.p[0] - eyeX) ? x : a,
  );
  // The mouth, under the hood's front edge, the tentacles round it.
  const mouth = add3(ap.p, [out - 0.16, 0, -0.34 * ap.ry]);
  const count = b.cirri;
  const cirri: Strand[] = [];
  const len = (b.q.tentacles * 1.5 + 0.06) * (1 - drawn);
  const fan = lerp(0.6, 1.1, f.spread) + 0.25 * f.rise;
  for (let i = 0; i < count; i++) {
    // Rings round the mouth, golden-angle spaced.
    const g = i * 137.508 * DEG;
    const rr = Math.sqrt((i + 0.5) / count);
    const outward: V3 = [0, libm.sin(g), libm.cos(g)];
    const root = add3(mouth, [
      0,
      0.6 * ap.rx * rr * libm.sin(g),
      0.42 * ap.ry * rr * libm.cos(g),
    ]);
    const T0 = norm3(add3([1, 0, 0], scale3(outward, fan * rr)));
    const L = Math.max(0.004, len * (0.62 + 0.38 * ((i * 0.618034) % 1)));
    const r0 = 0.013 * (0.8 + 0.4 * ((i * 0.381966) % 1));
    cirri.push(
      strand(
        root,
        T0,
        scale3(outward, -1),
        L,
        (u) => r0 * (1 - 0.65 * u),
        (u, T) =>
          add3(
            toward(
              T,
              [0, 0, -1],
              ((0.35 + 0.5 * (1 - f.rise)) * (0.4 + u)) / Math.max(0.05, L),
            ),
            toward(
              T,
              scale3(outward, -1),
              ((1 - f.spread) * 0.4) / Math.max(0.05, L),
            ),
          ),
      ),
    );
  }
  // The funnel under the head, two lobes rolled into a tube, turned
  // down below the tentacles as it jets.
  const siphon = strand(
    add3(ap.p, [0, 0, -0.76 * ap.ry]),
    norm3([1, 0, -0.16 - 0.75 * flow]),
    [0, 0, 1],
    0.3 * (1 - 0.9 * drawn),
    (u) => 0.15 * ap.ry * lerp(1, 0.8 + 0.35 * flow, u),
    (_u, T) => toward(T, [1, 0, 0.2], 0.9 * (1 - flow)),
  );
  return {
    shell,
    head,
    hood,
    hoodEdge,
    mouth,
    eye,
    cirri,
    siphon,
    withdraw,
    flow,
  };
}

/** How far round the near side the nautilus's eye sits, just below the hood's edge. */
const NAUTILUS_EYE = -102;

/** The nautilus's eye: where it stands out of the head on its short stalk, its normal, and its axes on the skin. */
function nautilusEye(
  nt: Nautilus,
  side: -1 | 1,
  R: number,
): { readonly c: V3; readonly n: V3; readonly a1: V3; readonly a2: V3 } {
  const x = nt.eye;
  const th = -side * NAUTILUS_EYE;
  const n = norm3(
    add3(
      scale3(x.l, libm.sin(th * DEG) / x.rx),
      scale3(x.u, libm.cos(th * DEG) / x.ry),
    ),
  );
  const a1 = norm3(sub3(x.t, scale3(n, dot3(x.t, n))));
  return {
    c: add3(surface(x, th), scale3(n, 0.3 * R)),
    n,
    a1,
    a2: cross3(n, a1),
  };
}

/** Flame stripes across the shell, from the umbilicus over the venter, fading toward the aperture. */
function stripesOf(
  b: CephalopodBuild,
  cam: Camera,
  shell: Shell,
  tone: Tone,
  k: number,
): Element[] {
  const st = shell.st;
  const n = st.length - 1;
  const out: Element[] = [];
  const count = 16;
  // A stripe's width and waves, set where the whorl has 44 rings.
  const per = n / 44;
  const turn = 24;
  // The first two would lie where the aperture opens on the whorl before.
  for (let j = 2; j < count; j++) {
    const k0 = (j + 0.35) * (n / count) * 0.82;
    if (k0 > n * 0.8) {
      break;
    }
    // From above, the coil's underside is out of sight.
    if (b.view === "above" && st[Math.round(k0)]!.u[2] < 0.15) {
      continue;
    }
    const w = per * (0.42 + 0.18 * ((j * 0.618) % 1));
    const pts: [number, number][] = [];
    // Each stripe a flame: waving as it runs from the inner wall out.
    for (let s = 0; s <= turn; s++) {
      const th = lerp(-150, 150, s / turn);
      const wave = per * 0.5 * libm.sin((s / turn) * Math.PI * 3 + j);
      pts.push([k0 + wave + per * 1.2 * libm.pow(th / 150, 2), th]);
    }
    for (let s = turn; s >= 0; s--) {
      const th = lerp(-150, 150, s / turn);
      const wave = per * 0.5 * libm.sin((s / turn) * Math.PI * 3 + j);
      // Each runs out to a point toward the umbilicus.
      const broad = w * Math.sqrt(1 - libm.pow(th / 150, 4));
      pts.push([k0 + broad + wave + per * 1.2 * libm.pow(th / 150, 2), th]);
    }
    const o = patchOn(cam, st, pts);
    if (o !== null) {
      out.push(
        polygon(o, {
          key: `f${j}`,
          fill: tone(b.colors.stripes, k),
          stroke: null,
        }),
      );
    }
  }
  return out;
}

/**
 * The shell cut down its middle: the chambered whorls, walled by septa
 * with the siphuncle through them all, and the body chamber, whose
 * animal lies against the last septum. In this plane a whorl's inner
 * wall is the outer wall of the whorl before it. The body is drawn
 * under the head it runs into, and the whorls over both.
 */
function sectionOf(
  b: CephalopodBuild,
  cam: Camera,
  nt: Nautilus,
  tone: Tone,
  k: number,
): { readonly body: Element; readonly shell: Element[] } {
  const { center, rOut, end } = nt.shell;
  const W = libm.exp(2 * Math.PI * nt.shell.b);
  const arc = (a0: number, a1: number, share: number, n: number): Vec[] =>
    coilArc(cam, nt.shell, a0, a1, share, n);
  // A septum from the inner wall out, bowed back from the aperture.
  const bow = (a: number, s: number): Vec => {
    const ro = rOut(a);
    const r = lerp(ro / W, ro, s);
    const back = 0.16 * libm.sin(Math.PI * s) * (ro - ro / W);
    const at = a - back / Math.max(0.05, r);
    return project(cam, [
      center[0] + r * libm.cos(at),
      0,
      center[2] + r * libm.sin(at),
    ]);
  };
  const septum = (a: number): Vec[] =>
    Array.from({ length: 17 }, (_, i) => bow(a, i / 16));
  const turns = 3;
  const from = end - 2 * Math.PI * turns;
  // The body chamber: the last 130 degrees, holding the animal.
  const last = end - 130 * DEG;
  const low = nt.head.reduce((a, x) =>
    Math.abs(x.p[0] - nt.eye.p[0]) < Math.abs(a.p[0] - nt.eye.p[0]) ? x : a,
  );
  const flesh = tone(b.colors.skin, k);
  const body = polygon(
    [
      ...arc(last, end, 0.99, 40),
      rim(cam, low, -1),
      project(cam, low.p),
      ...arc(end, last, 0.9 / W, 40),
      ...septum(last),
    ],
    { key: "bodyChamber", fill: flesh, stroke: null },
  );
  const wall = tone(b.colors.shell, k);
  const line = { color: wall, width: 0.02, cap: "round" as const };
  const shell: Element[] = [
    polygon(
      [...arc(last - 2 * Math.PI, last, 1, 120), ...septum(last).toReversed()],
      {
        key: "whorls",
        fill: tone(mix(b.colors.shell, "#d9c9ad", 0.5), k - 0.3),
        stroke: null,
      },
    ),
    // The wall between the whorls, which is the outside's, coiled in.
    path(P.smooth(arc(from, end, 1, 150)), { key: "wall", ...line }),
  ];
  // Septa, evenly round the coil, the last one against the body.
  const span = last - from;
  const septa: P.Path[] = [];
  const holes: Vec[] = [];
  for (let j = 0; j < b.chambers; j++) {
    const a = last - (span * j) / b.chambers;
    if (a < from + 0.4) {
      break;
    }
    septa.push(P.smooth(septum(a)));
    holes.push(bow(a, 0.5));
  }
  shell.push(path(septa.flat(), { key: "septa", ...line }));
  // The siphuncle, a cord of the body's own, out of its back and
  // through every septum.
  shell.push(
    path(P.smooth([bow(last + 0.05, 0.5), ...holes]), {
      key: "siphuncle",
      color: tone(toned(b.colors.hood, -0.1), k),
      width: 0.018,
      cap: "round",
    }),
  );
  return { body, shell };
}

// ----- Drawing ------------------------------------------------------------------

function drawNautilus(b: CephalopodBuild): Element[] {
  const cam = cameraOf(b.view);
  const tone = toner();
  const nt = nautilusOf(b);
  const { shell, head, hood, cirri, siphon } = nt;
  const ap = shell.st[shell.st.length - 1]!;
  const mid = shell.center;
  const k = 0;
  // What shows of the animal is what lies ahead of the lip's near edge.
  // Cut a little within it, so no gap shows between the two.
  const lip = (
    b.view === "above" ? frontEdge(cam, shell) : lipEdge(cam, shell)
  ).map(([x, y]): Vec => [x - 0.02, y]);
  const first = lip[0]!;
  const top = lip[lip.length - 1]!;
  const ahead: Vec[] = [
    [40, -20],
    [first[0], -20],
    ...lip,
    [top[0], 20],
    [40, 20],
  ];
  // Once the hood has closed over the head, the rest is out of sight.
  const open = nt.withdraw < 0.9;
  const flesh: Element[] = [];
  let funnel: Element[] = [];
  const eyes: Element[] = [];
  // The head, round the mouth the tentacles grow from.
  const headEl = (): Element =>
    group({ key: "head" }, [
      // The crown the tentacles grow from, round the mouth.
      path(
        P.smooth(
          ellipsoid(
            cam,
            add3(nt.mouth, [-0.05, 0, -0.03]),
            [
              [0.15, 0, 0],
              [0, 0.6 * ap.rx, 0],
              [0, 0, 0.46 * ap.ry],
            ],
            24,
          ),
          true,
        ),
        { key: "crown", ...painted(b.outline)(tone(b.colors.skin, k)) },
      ),
      path(
        P.smooth(
          [
            ...head.map((h) => rim(cam, h, 1)).toReversed(),
            ...head.map((h) => rim(cam, h, -1)),
          ],
          true,
        ),
        { key: "face", ...painted(b.outline)(tone(b.colors.skin, k)) },
      ),
    ]);
  if (open) {
    // The tentacles come from round the mouth, so the head's own front,
    // and the hood over it, hide where they start.
    flesh.push(
      group(
        { key: "tentacles" },
        cirri
          .map((c, i) => ({
            depth: meanDepth(cam, c.pts),
            el: path(tubePath(cam, c.pts, c.r), {
              key: `t${i}`,
              fill: tone(
                mix(b.colors.skin, "#f2e8dc", 0.45),
                toneAt(cam, mid, 1.2, c.pts[c.pts.length - 1]!),
              ),
              stroke: null,
            }),
          }))
          .sort((a, c) => a.depth - c.depth)
          .map((c) => c.el),
      ),
      headEl(),
    );
    // The funnel, under the head, hidden from above.
    if (nautilusSideShows(b)) {
      funnel = [
        path(tubePath(cam, siphon.pts, siphon.r, 14), {
          key: "siphon",
          fill: tone(toned(b.colors.skin, -0.06), k),
          stroke: null,
        }),
      ];
    }
    for (const side of [1, -1] as const) {
      const e = nautilusEyeEl(b, cam, nt, side, tone, k);
      if (e !== null) {
        eyes.push(e);
      }
    }
  }
  const E = nt.hoodEdge;

  const hoodEl = path(
    P.smooth(
      softened(
        [
          ...hood
            .map((h) =>
              project(cam, surface(h, Math.min(E, facingAngle(cam, h) + 90))),
            )
            .toReversed(),
          ...hood.map((h) =>
            project(cam, surface(h, Math.max(-E, facingAngle(cam, h) - 90))),
          ),
        ],
        0.07,
      ),
      true,
    ),
    { key: "hood", ...painted(b.outline)(tone(b.colors.hood, k)) },
  );
  const jet = nt.flow > 0.02 ? [jetEl(cam, siphon, nt.flow, 0.5)] : [];
  if (b.section && b.view === "side") {
    const cut = sectionOf(b, cam, nt, tone, k);
    // The head runs back into the body chamber, inside the shell's wall.
    const floor = coilArc(cam, shell, shell.end, shell.end - 0.9, 0.99, 20);
    const inside: Vec[] = [
      [40, -20],
      [floor[0]![0], -20],
      ...floor,
      [floor[20]![0], 20],
      [40, 20],
    ];
    // Cut open, the head drawn in behind the closed hood still shows in
    // the body chamber, and fills it up to the hood.
    return [
      cut.body,
      ...jet,
      group({ key: "body", clip: inside }, [
        ...(open ? flesh : [headEl()]),
        group({ key: "over", clip: ahead }, [...funnel, ...eyes, hoodEl]),
      ]),
      group({ key: "shell" }, cut.shell),
    ];
  }
  const shellEls: Element[] = [
    path(shellPath(cam, b.view, shell), {
      key: "shape",
      ...painted(b.outline)(tone(b.colors.shell, k)),
    }),
  ];
  const stripes = stripesOf(b, cam, shell, tone, k);
  if (stripes.length > 0) {
    shellEls.push(group({ key: "stripes" }, stripes));
  }
  // The umbilicus, filled with a callus.
  if (nautilusSideShows(b)) {
    const [x, y] = project(cam, add3(shell.center, [0, -0.02, 0]));
    shellEls.push(
      path(P.circle(x, y, 0.06), {
        key: "umbilicus",
        fill: tone(toned(b.colors.shell, -0.12), k),
        stroke: null,
      }),
    );
  }
  return [
    ...(b.view === "above" ? jet : []),
    group({ key: "shell" }, shellEls),
    ...(b.view === "above" ? [] : jet),
    group({ key: "body", clip: ahead }, [...flesh, ...funnel, ...eyes, hoodEl]),
  ];
}

/**
 * A nautilus's eye: a cup with no lens, open to the water by a pinhole,
 * from which a groove runs down to its rim. The cup is drawn paler than
 * the head, so the pinhole shows.
 */
function nautilusEyeEl(
  b: CephalopodBuild,
  cam: Camera,
  nt: Nautilus,
  side: -1 | 1,
  tone: Tone,
  k: number,
): Element | null {
  const R = (b.q.eye * 1.56) / 2;
  const { c, n, a1, a2 } = nautilusEye(nt, side, R);
  const face = dot3(n, toViewer(cam));
  if (face < -0.3) {
    return null;
  }
  const disc = (r: number, up: number): Element =>
    path(
      P.smooth(
        ellipsoid(
          cam,
          add3(c, scale3(n, R * up)),
          [scale3(a1, R * r), scale3(a2, R * r), scale3(n, R * 0.4)],
          24,
        ),
        true,
      ),
      {
        key: r > 1 ? "rim" : "iris",
        fill: tone(r > 1 ? toned(b.colors.skin, -0.16) : b.colors.iris, k),
        stroke: null,
      },
    );
  const parts = [disc(1.16, 0), disc(0.94, 0.08)];
  // Edge on, from above, the pinhole faces away from the viewer.
  if (face > 0.3) {
    const at = (x: number, y: number): Vec =>
      project(
        cam,
        add3(
          add3(c, scale3(n, R * 0.46)),
          add3(scale3(a1, R * x), scale3([0, 0, 1], R * y)),
        ),
      );
    const [x, y] = at(0, 0.08);
    parts.push(
      path(P.polyline([at(0, 0.08), at(0, -0.7)]), {
        key: "groove",
        color: PUPIL,
        width: R * 0.1,
        cap: "round",
      }),
      path(P.circle(x, y, R * 0.24), {
        key: "pupil",
        fill: PUPIL,
        stroke: null,
      }),
    );
  }
  return group({ key: side < 0 ? "eye" : "eyeFar" }, parts);
}

/** Streaks of water out of the siphon's mouth, as long as the flow is strong. */
function jetEl(
  cam: Camera,
  siphon: Strand,
  flow: number,
  scale: number,
): Element {
  const n = siphon.pts.length;
  const tip = siphon.pts[n - 1]!;
  const dir = norm3(sub3(tip, siphon.pts[n - 3]!));
  const side = norm3(cross3(dir, [0, 0, 1]), [0, 1, 0]);
  const up = cross3(side, dir);
  const lines: P.Path[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i - 1.5) * 0.08;
    const from = add3(tip, scale3(dir, 0.03 * scale + 0.02 * (i % 2)));
    const d = norm3(add3(dir, add3(scale3(up, a), scale3(side, a * 0.5))));
    const len = scale * (0.35 + 0.12 * (i % 3)) * flow;
    lines.push(
      P.polyline([
        project(cam, from),
        project(cam, add3(from, scale3(d, len))),
      ]),
    );
  }
  return path(lines.flat(), {
    key: "jet",
    color: MIST,
    width: 0.012 * scale,
    cap: "round",
    opacity: 0.85,
  });
}

/** Puffs round an ink cloud's edge. */
const PUFFS = 11;

/** Where each form's ink gathers, from the funnel's mouth, and its half width and height. */
const INK_CLOUD: Readonly<
  Record<
    Exclude<CephalopodForm, "nautilus">,
    { readonly at: V3; readonly half: Vec }
  >
> = {
  // An octopus on the bottom lets it go ahead, over the bottom; one that
  // swims lets it fall below the arms.
  octopus: { at: [1.55, 0, 0.16], half: [0.78, 0.44] },
  squid: { at: [0.66, 0, -0.3], half: [0.36, 0.2] },
  cuttlefish: { at: [0.66, 0, -0.36], half: [0.38, 0.23] },
};

/**
 * The ink: a thin stream from the funnel's mouth that billows into a
 * cloud about the size of the mantle, well ahead of the head, as the
 * animal leaves it there and jets away. It is drawn behind the animal.
 */
function inkEl(
  b: CephalopodBuild,
  cam: Camera,
  siphon: Strand,
  amount: number,
): Element {
  const { at: off, half } =
    INK_CLOUD[b.form as Exclude<CephalopodForm, "nautilus">];
  const n = siphon.pts.length;
  const tip = siphon.pts[n - 1]!;
  const dir = norm3(sub3(tip, siphon.pts[n - 3]!));
  const c = project(cam, add3(tip, scale3(off, amount)));
  const from = project(cam, tip);
  const bend = project(cam, add3(tip, scale3(dir, 0.45 * off[0] * amount)));
  const [A, B] = [half[0] * amount, half[1] * amount];
  // Billows: puffs round the cloud's edge, no two neighbors alike, over
  // a middle that fills it. Their outlines are curves, so they stay
  // round however large the cloud is drawn.
  const billow = (share: number, turn: number): P.Path => {
    const out = [P.ellipse(c[0], c[1], 0.72 * share * A, 0.7 * share * B)];
    for (let i = 0; i < PUFFS; i++) {
      const a = (2 * Math.PI * i) / PUFFS + turn;
      const r = B * share * (0.34 + 0.14 * ((i * 0.618034 + turn) % 1));
      out.push(
        P.ellipse(
          c[0] + (share * A - r * 1.15) * libm.cos(a),
          c[1] + (share * B - r) * libm.sin(a),
          r * 1.15,
          r,
        ),
      );
    }
    return out.flat();
  };
  const stream = (share: number): P.Path => {
    const left: Vec[] = [];
    const right: Vec[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const on = (d: 0 | 1): number =>
        (1 - t) * (1 - t) * from[d] + 2 * t * (1 - t) * bend[d] + t * t * c[d];
      const slope = (d: 0 | 1): number =>
        (1 - t) * (bend[d] - from[d]) + t * (c[d] - bend[d]);
      const l = Math.hypot(slope(0), slope(1)) || 1;
      const w = share * lerp(0.75 * siphon.r[n - 1]!, 0.5 * B, t * t);
      left.push([on(0) - (slope(1) / l) * w, on(1) + (slope(0) / l) * w]);
      right.push([on(0) + (slope(1) / l) * w, on(1) - (slope(0) / l) * w]);
    }
    return P.smooth(ccw([...right, ...left.toReversed()]), true);
  };
  // Ink in water is thinner than in the sac, and paler than a dark ground.
  const thin = mix(b.colors.ink, "#8c7f78", 0.55);
  const dense = mix(b.colors.ink, "#8c7f78", 0.22);
  const ink = (key: string, d: P.Path, fill: string): Element =>
    path(d, { key, fill, stroke: null });
  return group({ key: "ink" }, [
    ink("stream", stream(1), thin),
    ink("cloud", billow(1, 0.3), thin),
    ink("thick", stream(0.5), dense),
    ink("core", billow(0.72, 0.7), dense),
  ]);
}

export function drawCephalopod(
  b: CephalopodBuild,
  rootKey = "cephalopod",
): Element[] {
  if (b.close) {
    return [
      group(
        { key: rootKey, trueColor: true, scaleWidth: true },
        drawSkin(openOf(b.feeling.camo, b.feeling.pale)),
      ),
    ];
  }
  const out =
    b.form === "nautilus"
      ? drawNautilus(b)
      : b.section
        ? drawOpened(b)
        : drawColeoid(b);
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

/** Whether a coleoid's siphon shows past the body's outline, where it is drawn. */
function siphonPastBody(
  cam: Camera,
  st: readonly Station[],
  siphonPath: P.Path,
): boolean {
  const outline = outlineOf(cam, st);
  return pathPoints(siphonPath).some((p) => !insidePolygon(outline, p));
}

/** Whether a nautilus's funnel and umbilicus are drawn: under the head and on the shell's side, from the side. */
const nautilusSideShows = (b: CephalopodBuild): boolean => b.view === "side";

/** The parts of the build the view may hide. */
function viewedOf(b: CephalopodBuild): string[] {
  return b.form === "nautilus" ? ["siphon", "umbilicus"] : ["siphon"];
}

/**
 * Which of the parts the view may hide the drawing draws, by its own
 * tests: a coleoid's siphon where it shows past the body (drawColeoid),
 * a nautilus's funnel under its head, open, and its umbilicus on the
 * shell whole (drawNautilus).
 */
function drawnIn(b: CephalopodBuild): Set<string> {
  const out = new Set<string>();
  if (b.form === "nautilus") {
    if (nautilusSideShows(b)) {
      // A section cuts the shell down its middle, through the umbilicus.
      if (!b.section) {
        out.add("umbilicus");
      }
      if (nautilusOf(b).withdraw < 0.9) {
        out.add("siphon");
      }
    }
    return out;
  }
  const { cam, body, siphon } = solve(b);
  if (siphonPastBody(cam, body.st, tubePath(cam, siphon.pts, siphon.r, 14))) {
    out.add("siphon");
  }
  return out;
}

/** The mantle's middle, opening and tip on the page, and its half width. */
function mantleOf(
  cam: Camera,
  body: Body,
): { readonly front: Vec; readonly back: Vec; readonly half: number } {
  const { st, HEAD } = body;
  return {
    front: project(cam, st[HEAD]!.p),
    back: project(cam, st[st.length - 1]!.p),
    half: Math.max(...st.slice(HEAD).map((s) => s.rx)),
  };
}

/**
 * A squid on its back, its mantle opened (cephalopod-cut.ts). It is the
 * same either side of its middle, so its outline from below is its
 * outline from above.
 */
function drawOpened(b: CephalopodBuild): Element[] {
  const solved = solve(b);
  const { cam, pose, body, arms } = solved;
  const frame = openedBox(b, solved);
  const tone = toner();
  const sk = skinOf(b);
  const skin = mix(sk.skin, sk.belly, 0.5);
  const { front, back, half } = mantleOf(cam, body);
  const at = (a: number, c: number): Vec => [
    lerp(back[0], front[0], (a + 1) / 2),
    lerp(back[1], front[1], (a + 1) / 2) + c * half,
  ];
  const eyes = ([-1, 1] as const)
    .map((side) => drawEye(b, cam, body, side, skin, tone, 0))
    .filter((e): e is Element => e !== null);
  return [
    ...arms.map((arm) =>
      drawArm(
        b,
        cam,
        arm,
        tone(skin, 0),
        sk,
        arm.key === SUCKERS[b.form] ? "suckers" : "row",
        frame,
      ),
    ),
    ...([-1, 1] as const).map((side) =>
      group({ key: side < 0 ? "fin" : "finFar" }, [
        polygon(
          finPts(b, body, pose, side).map((p) => project(cam, p)),
          { key: "blade", ...painted(b.outline)(tone(sk.belly, 0)) },
        ),
      ]),
    ),
    group(
      { key: "cut" },
      squidCut({ at, size: 2 * half, skin: tone(skin, 0) }),
    ),
    group({ key: "head" }, [
      path(bodyPath(cam, body.st.slice(0, body.HEAD + 2)), {
        key: "shape",
        ...painted(b.outline)(tone(skin, 0)),
      }),
    ]),
    ...eyes,
    // The funnel, under the head on its middle, its mouth forward.
    polygon(
      [
        at(0.9, 0.6),
        at(1.02, 0.5),
        at(1.2, 0.2),
        at(1.2, -0.2),
        at(1.02, -0.5),
        at(0.9, -0.6),
      ],
      { key: "siphon", ...painted(b.outline)(tone(toned(skin, 0.08), 0)) },
    ),
  ];
}

function drawColeoid(b: CephalopodBuild): Element[] {
  const { cam, pose, body, arms, siphon } = solve(b);
  const { st } = body;
  const tone = toner();
  const f = b.feeling;
  const sk = skinOf(b);
  const mid = st[at(body, body.shape.head + 0.3)]!.p;
  // How deep a full step of tone is. From above the arms all lie at one
  // depth, so shading them by it only sinks them into a dark ground.
  const span = b.view === "above" ? 2.4 : 0.7;
  const k = 0;
  const skin = sk.skin;
  const v = toViewer(cam);
  const bodyDepth = depthOf(cam, mid);
  const layers: Layer[] = [];
  // Arms, each toned by how near it is.
  for (const arm of arms) {
    const depth = meanDepth(
      cam,
      arm.curve.pts.slice(0, Math.round(arm.curve.pts.length * 0.6)),
    );
    const kk = toneAt(
      cam,
      mid,
      span,
      arm.curve.pts[Math.round(arm.curve.pts.length * 0.3)]!,
    );
    const fill = tone(arm.tentacle ? toned(skin, -0.02) : skin, kk * 0.9);
    layers.push({
      depth,
      el: drawArm(
        b,
        cam,
        arm,
        fill,
        sk,
        arm.key === SUCKERS[b.form] ? "suckers" : "row",
      ),
    });
  }
  const webs =
    b.form === "octopus" && b.q.web > 0
      ? webPieces(b, cam, arms, pose.crown, skin, tone, mid)
      : [];
  // The fins, beside the mantle.
  const finEls: Layer[] = [];
  if (body.shape.fins !== "none") {
    for (const side of [-1, 1] as const) {
      const pts = finPts(b, body, pose, side);
      const depth = meanDepth(cam, pts);
      const fp = pts.map((p) => project(cam, p));
      const kids: Element[] = [
        polygon(fp, {
          key: "blade",
          ...painted(b.outline)(
            tone(
              mix(skin, sk.belly, 0.2),
              toneAt(cam, mid, span, pts[Math.floor(pts.length / 4)]!) * 0.8,
            ),
          ),
        }),
      ];
      if (b.form === "cuttlefish" && f.display > 0.02) {
        // The deimatic display's dark line along the fin.
        const half = pts.length / 2;
        const line = pts.slice(0, half).map((p, i) => {
          const o = pts[pts.length - 1 - i]!;
          return project(cam, add3(scale3(p, 0.45), scale3(o, 0.55)));
        });
        kids.push(
          path(P.polyline(line), {
            key: "line",
            color: "#16110f",
            width: 0.022,
            cap: "round",
            opacity: f.display,
          }),
        );
      }
      finEls.push({
        depth,
        el: group({ key: side < 0 ? "fin" : "finFar" }, kids),
      });
    }
  }
  // The body: the head, then the mantle over its neck, then the skin's patterns.
  const headSt = st.slice(0, body.HEAD + 2);
  const mantleSt = st.slice(body.HEAD);
  const fillBody = tone(skin, k);
  const bodyEls: Element[] = [];
  bodyEls.push(
    group({ key: "head" }, [
      path(bodyPath(cam, headSt), {
        key: "shape",
        ...painted(b.outline)(fillBody),
      }),
    ]),
  );
  const mantleKids: Element[] = [
    path(bodyPath(cam, mantleSt), {
      key: "shape",
      ...painted(b.outline)(fillBody),
    }),
  ];
  bodyEls.push(group({ key: "mantle" }, mantleKids));
  // The paler underside, the length of the body.
  const n = st.length - 1;
  const belly = patchEl(
    cam,
    st,
    underside(0.5, n - 0.6),
    "belly",
    tone(sk.belly, k),
  );
  if (belly !== null) {
    bodyEls.push(belly);
  }
  if (isDark(skin)) {
    const lit = patchEl(
      cam,
      st,
      [
        [1, -30],
        [n - 2, -30],
        [n - 2, 30],
        [1, 30],
      ],
      "lit",
      tone(toned(skin, 0.1), k),
    );
    if (lit !== null) {
      bodyEls.push(lit);
    }
  }
  // Chromatophore patches, open as far as the mood opens them.
  const pattern: Element[] = [];
  if (sk.open > 0.03) {
    const count = b.marks;
    const total = body.d[n]!;
    for (let i = 0; i < count; i++) {
      const x = lerp(0.06, total - 0.08, (i * 0.7548776662466927 + 0.1) % 1);
      const th = lerp(-150, 150, (i * 0.5698402909980532 + 0.27) % 1);
      const s = st[at(body, x)]!;
      const r =
        0.045 *
        b.q.marks *
        (0.55 + 0.9 * ((i * 0.37) % 1)) *
        (0.25 + 0.75 * sk.open);
      const wide = (r * 180) / (Math.PI * Math.max(0.02, (s.rx + s.ry) / 2));
      const color =
        i % 3 === 2 && b.colors.accent !== b.colors.dark
          ? b.colors.accent
          : b.colors.dark;
      const e = patchEl(
        cam,
        st,
        oval(body, x, th, r, Math.min(70, wide)),
        `p${i}`,
        tone(mix(skin, color, 0.35 + 0.6 * sk.open), k),
      );
      if (e !== null) {
        pattern.push(e);
      }
    }
  }
  // The passing cloud: dark bands running down the body, back to front.
  const cloud = cycle(b.clouds).phase;
  if (cloud > 0) {
    const p = cloud;
    const env = libm.sin(Math.PI * p);
    const total = body.d[n]!;
    for (const [j, off] of [0, 0.5].entries()) {
      const x = lerp(total + 0.15, -0.1, (p + off) % 1);
      const e = patchEl(
        cam,
        st,
        oval(body, x, 0, 0.1, 125, 28),
        `cloud${j}`,
        tone(mix(skin, b.colors.dark, 0.75 * env), k),
      );
      if (e !== null) {
        pattern.push(e);
      }
    }
  }
  if (pattern.length > 0) {
    bodyEls.push(group({ key: "pattern" }, pattern));
  }
  // Texture: papillae raised as it matches the bottom. A squid has none.
  if (f.camo > 0.25 && b.form !== "squid") {
    const bumps: P.Path[] = [];
    const total = body.d[n]!;
    for (let i = 0; i < 22; i++) {
      const x = lerp(0.1, total - 0.12, (i * 0.618034 + 0.2) % 1);
      const th = lerp(-110, 110, (i * 0.4142 + 0.1) % 1);
      const s = st[at(body, x)]!;
      const pnt = surface(s, th);
      const a = th * DEG;
      const nrm = norm3(
        add3(scale3(s.l, libm.sin(a) / s.rx), scale3(s.u, libm.cos(a) / s.ry)),
      );
      if (dot3(nrm, v) < 0.15) {
        continue;
      }
      bumps.push(
        P.polyline(ringPts(project(cam, pnt), 0.018 * (f.camo - 0.2), 8), true),
      );
    }
    if (bumps.length > 0) {
      bodyEls.push(
        path(bumps.flat(), {
          key: "papillae",
          fill: tone(mix(skin, b.colors.pale, 0.4), k),
          stroke: null,
        }),
      );
    }
  }
  // A cuttlefish's startle display: a pair of eyespots on the mantle.
  if (b.form === "cuttlefish" && f.display > 0.02) {
    const x = body.shape.head + 0.42;
    const spots: Element[] = [];
    for (const side of [-1, 1] as const) {
      const e = patchEl(
        cam,
        st,
        oval(body, x, side * 34, 0.075, 16),
        side < 0 ? "spot" : "spotFar",
        mix(skin, "#120d0b", f.display),
      );
      if (e !== null) {
        spots.push(e);
      }
    }
    if (spots.length > 0) {
      bodyEls.push(group({ key: "display" }, spots));
    }
  }
  // Ocelli: a false eye under each real one.
  if (b.eyespots) {
    const [ed, et] = body.shape.eye;
    for (const side of [-1, 1] as const) {
      const x = ed + 0.02;
      const th = side * (et + 44);
      const ring = (
        r: number,
        w: number,
        key: string,
        color: string,
      ): Element | null =>
        patchEl(cam, st, oval(body, x, th, r, w, 16), key, color);
      const outer = ring(0.06, 26, "rim", "#121010");
      if (outer === null) {
        continue;
      }
      const kids = [
        outer,
        ring(0.043, 19, "ring", b.colors.eyespot),
        ring(0.028, 12, "middle", "#121010"),
      ].filter((e): e is Element => e !== null);
      bodyEls.push(group({ key: side < 0 ? "eyespot" : "eyespotFar" }, kids));
    }
  }
  for (const side of [-1, 1] as const) {
    const e = drawEye(b, cam, body, side, skin, tone, k);
    if (e !== null) {
      bodyEls.push(e);
    }
  }
  // The siphon: drawn where it shows past the body's outline.
  const siphonPath = tubePath(cam, siphon.pts, siphon.r, 14);
  const siphonShows = siphonPastBody(cam, st, siphonPath);
  // An octopus's funnel is on the near side of its head. A squid's and a
  // cuttlefish's are under theirs, so the head and its eye hide it.
  const siphonNear = b.form === "octopus" && b.view === "side";
  const siphonEl = path(siphonPath, {
    key: "siphon",
    ...painted(b.outline)(tone(toned(skin, -0.05), 0.2)),
  });
  const ink =
    f.ink > 0.01 && b.form !== "nautilus" ? inkEl(b, cam, siphon, f.ink) : null;
  // Back to front: what lies behind the body, the body, what lies before it.
  const behind = [...layers, ...finEls]
    .filter((l) => l.depth < bodyDepth)
    .sort((a, c) => a.depth - c.depth);
  const before = [...layers, ...finEls]
    .filter((l) => l.depth >= bodyDepth)
    .sort((a, c) => a.depth - c.depth);
  // The web: its far half behind every arm, its near half before the
  // body, under the near arms, each one part.
  const farWeb = webs.filter((w) => w.depth < bodyDepth).map((w) => w.el);
  const nearWeb = webs.filter((w) => w.depth >= bodyDepth).map((w) => w.el);
  const out: Element[] = [];
  // Ink is left behind all of the animal, the far arms too.
  if (ink !== null) {
    out.push(ink);
  }
  // Water leaves the funnel under every arm that trails ahead of it.
  if (pose.flow > 0.02) {
    out.push(jetEl(cam, siphon, pose.flow, 1));
  }
  if (farWeb.length > 0) {
    out.push(group({ key: "web" }, farWeb));
  }
  out.push(...behind.map((l) => l.el));
  if (siphonShows && !siphonNear) {
    out.push(siphonEl);
  }
  out.push(...bodyEls);
  if (siphonShows && siphonNear) {
    out.push(siphonEl);
  }
  if (nearWeb.length > 0) {
    out.push(group({ key: "near" }, [group({ key: "web" }, nearWeb)]));
  }
  out.push(...before.map((l) => l.el));
  return out;
}

function turnedX(
  turn: NonNullable<CephalopodBuild["turn"]>,
  x: number,
): number {
  return turn.squash * (x + turn.shift) + (1 - turn.squash) * turn.about;
}

// ----- Anchors and the box ---------------------------------------------------------

export function cephalopodAnchors(b: CephalopodBuild): Record<string, Vec> {
  if (b.close) {
    return skinPlaces(openOf(b.feeling.camo, b.feeling.pale));
  }
  const out: Record<string, Vec> = {};
  const cam = cameraOf(b.view);
  if (b.form === "nautilus") {
    const nt = nautilusOf(b);
    const { shell, head } = nt;
    const topSt = shell.st.reduce((a, x) =>
      surface(x, 0)[2] > surface(a, 0)[2] ? x : a,
    );
    out.shell = project(cam, surface(topSt, 0));
    out.umbilicus = project(cam, shell.center);
    const above = b.view === "above";
    const eye = nautilusEye(nt, -1, (b.q.eye * 1.56) / 2);
    // From above the hood covers all of the eye but its outer side.
    out.eye = project(cam, above ? add3(eye.c, scale3(eye.n, 0.03)) : eye.c);
    // On the hood where it shows ahead of the lip, drawn in or not, and
    // from above beside the whorl that rises over its middle.
    const ahead = (run: readonly Station[], x: number): Station =>
      run.reduce((a, h) =>
        Math.abs(h.p[0] - x) < Math.abs(a.p[0] - x) ? h : a,
      );
    const lip = shell.st[shell.st.length - 1]!.p[0];
    out.hood = project(
      cam,
      above
        ? surface(ahead(nt.hood, lip + 0.1), -48)
        : surface(ahead(nt.hood, Math.max(lip + 0.13, nt.eye.p[0])), -25),
    );
    out.head = project(
      cam,
      above
        ? surface(nt.eye, 60)
        : surface(ahead(head, nt.eye.p[0] + 0.12), -96),
    );
    if (b.section && !above) {
      const { center, rOut, end } = shell;
      const a = end - 70 * DEG;
      const r = 0.72 * rOut(a);
      out.bodyChamber = project(cam, [
        center[0] + r * libm.cos(a),
        0,
        center[2] + r * libm.sin(a),
      ]);
    }
    out.siphon = project(cam, nt.siphon.pts[nt.siphon.pts.length - 1]!);
    // The beak, at the front of the crown, where the tentacles part.
    out.beak = project(cam, add3(nt.mouth, [0.09, 0, -0.02]));
    const c = nt.cirri[0]!;
    out.tentacles = project(cam, c.pts[c.pts.length - 1]!);
    // Withdrawn, what the hood closes over has no anchor (absentOf).
    for (const away of Object.keys(withdrawnOf(b, nt))) {
      delete out[away];
    }
  } else {
    const { pose, body, arms, siphon } = solve(b);
    const { st } = body;
    const near = -1;
    const [ed] = body.shape.eye;
    const ef = eyeFrame(body, near);
    out.eye = project(cam, ef.c);
    out.head = project(
      cam,
      surface(st[at(body, ed)]!, b.view === "above" ? 0 : -25),
    );
    const mm = st[at(body, body.shape.head + 0.5)]!;
    out.mantle = project(cam, surface(mm, b.view === "above" ? 0 : -20));
    out.apex = project(cam, st[st.length - 1]!.p);
    out.siphon = project(cam, siphon.pts[siphon.pts.length - 1]!);
    out.beak = project(cam, add3(pose.crown, scale3(st[0]!.t, 0.01)));
    const arm2 = arms.find((a) => a.key === "arm2")!;
    out.arm = project(
      cam,
      arm2.curve.pts[Math.round(arm2.curve.pts.length * 0.82)]!,
    );
    const ten = arms.find((a) => a.key === "tentacle");
    if (ten !== undefined) {
      const i = Math.round(lerp(ten.club, 1, 0.5) * (ten.curve.pts.length - 1));
      out.tentacle = project(cam, ten.curve.pts[i]!);
    }
    if (b.section) {
      // Cut open, the arms run out of the frame: each is named where it
      // shows between the head and the frame's edge, an arm nearer the
      // head and a tentacle, the longer, nearer the edge.
      const head = project(cam, st[0]!.p)[0];
      const x1 = openedBox(b)[2];
      const shown = (pts: readonly V3[], u: number): Vec => {
        const x = lerp(head, x1, u);
        return pts
          .map((p) => project(cam, p))
          .reduce((a, c) => (Math.abs(c[0] - x) < Math.abs(a[0] - x) ? c : a));
      };
      out.arm = shown(arm2.curve.pts, 0.35);
      if (ten !== undefined) {
        out.tentacle = shown(ten.curve.pts, 0.8);
      }
    }
    if (body.shape.fins !== "none") {
      const pts = finPts(b, body, pose, near);
      const half = pts.length / 2;
      let best = half;
      for (let i = half; i < pts.length; i++) {
        if (
          dot3(sub3(pts[i]!, surface(st[at(body, 0.6)]!, -90)), [0, -1, 0]) >
          dot3(sub3(pts[best]!, surface(st[at(body, 0.6)]!, -90)), [0, -1, 0])
        ) {
          best = i;
        }
      }
      out.fin = project(cam, pts[best]!);
    }
  }
  // A part the view hides has no anchor (absentOf says where it shows).
  const drawn = drawnIn(b);
  for (const away of viewedOf(b).filter((p) => !drawn.has(p))) {
    delete out[away];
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

/**
 * What a nautilus withdrawn into its shell does not draw, each with
 * when it shows: once the hood closes over the aperture, the head, its
 * eyes, the funnel and the tentacles are out of sight, but for the
 * head drawn in, which a section shows in the body chamber.
 */
function withdrawnOf(b: CephalopodBuild, nt: Nautilus): Record<string, string> {
  if (nt.withdraw < 0.9) {
    return {};
  }
  const out: Record<string, string> = {};
  const parts: Record<string, string> = {
    eye: "eyes are",
    siphon: "funnel is",
    tentacles: "tentacles are",
    ...(b.section && b.view === "side" ? {} : { head: "head is" }),
  };
  // Drawn in by its mood, or by a jet's pulse between whole counts.
  const comesOut =
    b.feeling.curl >= 0.9
      ? `give a mood other than "resting" or "threatened", or "curl" under 0.9`
      : `a jet draws it in, and it is out again on whole counts of "jet"`;
  for (const [key, what] of Object.entries(parts)) {
    out[key] =
      `the nautilus has drawn into its shell and closed its hood over the aperture, so its ${what} out of sight until it comes out: ${comesOut}`;
  }
  return out;
}

/** What only a squid's cut shows. */
const INSIDE = [
  "mantleCavity",
  "gills",
  "gill",
  "gill2",
  "branchialHeart",
  "branchialHeart2",
  "systemicHeart",
  "inkSac",
  "digestiveGland",
  "stomach",
  "cecum",
  "rectum",
  "anus",
  "renalSac",
  "renalSac2",
  "testis",
  "funnelRetractor",
  "pen",
];

/**
 * The parts the animal does not draw now, each with when it shows:
 * those the view hides, and those a nautilus's hood closes over.
 */
function absentOf(b: CephalopodBuild): Record<string, string> {
  if (b.close) {
    return Object.fromEntries(
      [
        "head",
        "mantle",
        "eye",
        "siphon",
        "arm",
        "suckers",
        "web",
        "tentacle",
        "fin",
        "pattern",
        "papillae",
        "beak",
      ].map((k) => [
        k,
        `up close is a patch of its skin, and not its ${k}: leave "close" out to draw the whole animal`,
      ]),
    );
  }
  const skin: Record<string, string> =
    b.form === "nautilus"
      ? {}
      : Object.fromEntries(
          SKIN_PARTS.map((k) => [
            k,
            `it lies in the skin, too small to see on the whole animal: give "close": "skin" to draw a patch of it up close`,
          ]),
        );
  if (b.form === "squid") {
    if (b.section) {
      // Framed on the cut, the tentacles may run out of the frame before
      // their clubs, which bear the suckers named (SUCKERS).
      const { cam, arms } = solve(b);
      const frame = openedBox(b);
      const out: Record<string, string> = {};
      for (const arm of arms.filter((a) => clubPast(cam, a, frame))) {
        out[arm.key === SUCKERS.squid ? "suckers" : "club"] =
          `the cut is framed on the opened mantle, and the tentacles run out of the frame before their clubs: leave "section" out to draw them`;
      }
      return out;
    }
    const inside = {
      ...skin,
      ...Object.fromEntries(
        INSIDE.map((k) => [
          k,
          `it is inside the squid's mantle, so it is drawn only in the cut: give "section": true`,
        ]),
      ),
    };
    return unseenIn(
      viewedOf(b),
      b.view,
      VIEWS,
      (view) => drawnIn({ ...b, view }),
      inside,
    );
  }
  return unseenIn(
    viewedOf(b),
    b.view,
    VIEWS,
    (view) => drawnIn({ ...b, view }),
    {
      ...skin,
      ...(b.form === "nautilus" ? withdrawnOf(b, nautilusOf(b)) : {}),
      ...(b.section
        ? {
            umbilicus: `the section cuts the shell down its middle, through the umbilicus, which shows on the shell whole: leave "section" out`,
          }
        : {}),
    },
  );
}

/** Every point a drawing reaches. */
function reach(els: readonly Element[], out: Vec[]): Vec[] {
  for (const e of els) {
    if (e.kind === "group") {
      reach(e.children, out);
    } else if (e.kind === "path" && typeof e.d !== "string") {
      const box = P.pathBounds(e.d);
      const w = (e.width ?? 0) / 2;
      out.push([box.x0 - w, box.y0 - w], [box.x1 + w, box.y1 + w]);
    }
  }
  return out;
}

/** The counts a build can take, each sampled through one whole count. */
function samples(b: CephalopodBuild): Partial<CephalopodBuild>[] {
  const through = (
    count: "jet" | "crawl" | "swim" | "strike",
    n: number,
  ): Partial<CephalopodBuild>[] =>
    Array.from({ length: n - 1 }, (_, i) => ({ [count]: (i + 1) / n }));
  return b.form === "nautilus"
    ? [{}, ...through("jet", 2)]
    : b.form === "octopus"
      ? [{}, ...through("jet", 24), ...through("crawl", 24)]
      : [
          {},
          ...through("jet", 8),
          ...through("swim", 4),
          ...through("strike", 4),
        ];
}

/**
 * Every point a build reaches, from its solved curves and stations,
 * never drawn: an octopus's arms sweep wide between their poses, so its
 * box is measured through the whole of each count.
 */
function extent(b: CephalopodBuild, out: Vec[]): void {
  if (b.form === "nautilus") {
    reach(drawNautilus(b), out);
    return;
  }
  const { cam, pose, body, arms, siphon } = solve(b);
  const round = (p: V3, r: number): void => {
    const [x, y] = project(cam, p);
    out.push([x - r, y - r], [x + r, y + r]);
  };
  for (const { curve, tentacle } of [
    ...arms,
    { curve: siphon, tentacle: false },
  ]) {
    // A club is broader than its stalk (drawArm).
    curve.pts.forEach((p, i) => round(p, curve.r[i]! * (tentacle ? 1.25 : 1)));
  }
  for (const st of body.st) {
    for (let a = 0; a < 360; a += 20) {
      out.push(project(cam, surface(st, a)));
    }
  }
  for (const side of [-1, 1] as const) {
    round(eyeFrame(body, side).c, 0.66 * b.q.eye);
    if (body.shape.fins !== "none") {
      out.push(...finPts(b, body, pose, side).map((p) => project(cam, p)));
    }
  }
  if (b.section) {
    const { front, back, half } = mantleOf(cam, body);
    for (const [x, y] of [front, back]) {
      out.push([x, y - SPREAD * half], [x, y + SPREAD * half]);
    }
  }
  if (b.feeling.ink > 0.01) {
    reach([inkEl(b, cam, siphon, b.feeling.ink)], out);
  }
  if (pose.flow > 0.02) {
    reach([jetEl(cam, siphon, pose.flow, 1)], out);
  }
}

/** A color made see-through, for a gradient to fade into. */
const clear = (c: string): string => formatColor(withAlpha(parseColor(c), 0));

/** An element whose fills fade from `from` to nothing at `to`. */
function fadeOut(e: Element, from: Vec, to: Vec): Element {
  if (e.kind === "group") {
    return { ...e, children: e.children.map((c) => fadeOut(c, from, to)) };
  }
  return "fill" in e && typeof e.fill === "string"
    ? { ...e, fill: linear(from, to, [e.fill, clear(e.fill)]) }
    : e;
}

/** Whether a tentacle's club begins past the frame's front edge. */
function clubPast(
  cam: Camera,
  arm: Arm,
  frame: readonly [number, number, number, number],
): boolean {
  const { pts } = arm.curve;
  return (
    arm.tentacle &&
    project(cam, pts[Math.floor(arm.club * (pts.length - 1))]!)[0] > frame[2]
  );
}

/** How far a cut squid's arms run past its head, by its mantle's length. */
const STUB = 0.35;

/**
 * The frame of a squid cut open, which lies still: what the cut shows,
 * its mantle opened out, its head, fins, eyes and funnel, with its arms
 * running a little way past its head and out of the frame (drawOpened
 * clips them to it), so that its organs are drawn as large as the frame
 * allows.
 */
function openedBox(
  b: CephalopodBuild,
  { cam, pose, body } = solve(b),
): readonly [number, number, number, number] {
  const out: Vec[] = [];
  for (const st of body.st) {
    for (let a = 0; a < 360; a += 20) {
      out.push(project(cam, surface(st, a)));
    }
  }
  for (const side of [-1, 1] as const) {
    const [x, y] = project(cam, eyeFrame(body, side).c);
    const r = 0.66 * b.q.eye;
    out.push([x - r, y - r], [x + r, y + r]);
    if (body.shape.fins !== "none") {
      out.push(...finPts(b, body, pose, side).map((p) => project(cam, p)));
    }
  }
  const { front, back, half } = mantleOf(cam, body);
  const length = front[0] - back[0];
  for (const [x, y] of [front, back]) {
    out.push([x, y - SPREAD * half], [x, y + SPREAD * half]);
  }
  // The funnel's mouth (drawOpened).
  out.push([front[0] + 0.1 * length, front[1]]);
  const pad = 0.04;
  const xs = out.map((p) => p[0]);
  const ys = out.map((p) => p[1]);
  return [
    Math.min(...xs) - pad,
    Math.min(...ys) - pad,
    Math.max(...xs) + STUB * length,
    Math.max(...ys) + pad,
  ];
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/**
 * The layout box: every mood the build can take, through every count it
 * can make, so it holds the animal whatever it does and never moves.
 */
export function cephalopodBounds(
  b: CephalopodBuild,
): readonly [number, number, number, number] {
  if (b.close) {
    return SKIN_BOX;
  }
  const { turn: _turn, ...rest } = b;
  const base: CephalopodBuild = {
    ...rest,
    facing: "right",
    feeling: CEPHALOPOD_MOOD_TABLE.calm!,
    jet: 0,
    crawl: 0,
    swim: 0,
    strike: 0,
    clouds: 0,
  };
  const key = JSON.stringify(base);
  let box = BOUNDS.get(key);
  if (box === undefined && b.form === "squid" && b.section) {
    box = openedBox(base);
    BOUNDS.set(key, box);
  }
  if (box === undefined) {
    const pts: Vec[] = [];
    for (const mood of CEPHALOPOD_MOODS) {
      if (
        (b.form === "nautilus" &&
          (mood === "camouflaged" || mood === "display")) ||
        (b.form === "squid" && mood === "display")
      ) {
        continue;
      }
      const feeling = CEPHALOPOD_MOOD_TABLE[mood]!;
      for (const s of samples(b)) {
        extent({ ...base, feeling, ...s }, pts);
      }
    }
    const pad = 0.04;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    if (BOUNDS.size > 64) {
      BOUNDS.clear();
    }
    BOUNDS.set(key, box);
  }
  return b.facing === "left" ? mirrored(box) : box;
}

// ----- Props ----------------------------------------------------------------

const proportions = z
  .object({
    arms: z.number().positive().max(8).optional(),
    tentacles: z.number().positive().max(4).optional(),
    fin: z.number().positive().max(1).optional(),
    finWidth: z.number().positive().max(1.5).optional(),
    eye: z.number().positive().max(0.5).optional(),
    web: z.number().min(0).max(0.5).optional(),
    girth: z.number().positive().max(2).optional(),
    coil: z.number().min(1.05).max(2).optional(),
    marks: z.number().positive().max(3).optional(),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(CEPHALOPOD_FORMS).default("octopus"),
  pupil: z.enum(CEPHALOPOD_PUPILS).optional(),
  markings: z.enum(MARKINGS).default("none"),
  marks: z.number().int().min(1).max(80).optional(),
  eyespots: z.boolean().default(false),
  rows: z.number().int().min(1).max(4).default(2),
  cirri: z.number().int().min(8).max(120).optional(),
  chambers: z.number().int().min(4).max(40).optional(),
  section: z.boolean().default(false),
  close: z.enum(["skin"]).optional(),
  proportions,
  color: z.string().default("#a4553f"),
  belly: z.string().optional(),
  dark: z.string().optional(),
  accent: z.string().optional(),
  pale: z.string().optional(),
  camo: z.string().optional(),
  sucker: z.string().optional(),
  iris: z.string().optional(),
  inkColor: z.string().optional(),
  eyespot: z.string().optional(),
  shell: z.string().optional(),
  stripes: z.string().optional(),
  hood: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  rise: z.number().optional(),
  curl: z.number().optional(),
  spread: z.number().optional(),
  raise: z.number().optional(),
  paling: z.number().optional(),
  camouflage: z.number().optional(),
  ink: z.number().optional(),
  display: z.number().optional(),
  flat: z.number().optional(),
  jet: z.number().default(0),
  crawl: z.number().default(0),
  swim: z.number().default(0),
  strike: z.number().default(0),
  clouds: z.number().default(0),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

function feelingOf(p: Props): CephalopodFeeling {
  const m = CEPHALOPOD_MOOD_TABLE[p.mood];
  if (m === undefined || !CEPHALOPOD_MOODS.includes(p.mood)) {
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, CEPHALOPOD_MOODS)}; a Cephalopod's moods are ${CEPHALOPOD_MOODS.join(", ")}`,
      "mood",
    );
  }
  const n = p.form === "nautilus";
  if (n && p.mood === "camouflaged") {
    throw new RenderError(
      `a nautilus has no chromatophores: its shell's stripes are fixed, and only an octopus's, squid's or cuttlefish's skin changes to match the bottom; give "mood": "calm", "resting", "alert", "threatened" or "hunting"`,
      "mood",
    );
  }
  if (p.mood === "display" && (n || p.form === "squid")) {
    throw new RenderError(
      `"display" is a startle display drawn for an octopus (pale skin, dark rings round the eyes) and a cuttlefish (a pair of eyespots on the mantle, a dark line along the fin), and ${n ? "a nautilus has none: it withdraws into its shell" : "a squid's is not drawn"}; give "mood": "threatened"${n ? ", which closes the hood over the aperture" : ", which pales it and lets out ink"}`,
      "mood",
    );
  }
  return {
    rise: clamp(p.rise ?? m.rise),
    // A nautilus has no ink: threatened, it withdraws into its shell.
    curl: clamp(p.curl ?? (n ? Math.max(m.curl, m.ink) : m.curl)),
    spread: clamp(p.spread ?? m.spread),
    raise: clamp(p.raise ?? m.raise),
    pale: n ? 0 : clamp(p.paling ?? m.pale),
    camo: n ? 0 : clamp(p.camouflage ?? m.camo),
    ink: n ? 0 : clamp(p.ink ?? m.ink),
    display: clamp(p.display ?? m.display),
    flat: n ? 0 : clamp(p.flat ?? m.flat),
  };
}

function refuse(p: Props): void {
  const form = p.form;
  const finned = form === "squid" || form === "cuttlefish";
  if (form === "nautilus") {
    for (const [k, what] of [
      ["camouflage", "matches the bottom by opening its chromatophores"],
      ["paling", "pales by shutting its chromatophores"],
      ["ink", "inks from an ink sac"],
      ["clouds", "runs dark clouds down its skin"],
    ] as const) {
      const v = p[k];
      if (v !== undefined && v !== 0) {
        throw new RenderError(
          `a nautilus has no ${k === "ink" ? "ink sac" : "chromatophores"}: ${k === "clouds" ? "only an octopus or cuttlefish" : "only an octopus, squid or cuttlefish"} ${what}; leave "${k}" out, or give another "form"`,
          k,
        );
      }
    }
    if (p.flat !== undefined && p.flat !== 0) {
      throw new RenderError(
        `a nautilus's shell does not flatten: leave "flat" out`,
        "flat",
      );
    }
    if (p.eyespots) {
      throw new RenderError(
        `a nautilus has no eyespots: its shell's stripes are its only markings; leave "eyespots" out`,
        "eyespots",
      );
    }
  }
  if (p.clouds !== 0 && form === "squid") {
    throw new RenderError(
      `"clouds" counts the dark bands an octopus or a cuttlefish passes down its skin, and a squid's are not drawn: pale or darken it with "paling" or "camouflage", or leave "clouds" out`,
      "clouds",
    );
  }
  if (
    p.display !== undefined &&
    p.display !== 0 &&
    (form === "squid" || form === "nautilus")
  ) {
    throw new RenderError(
      `"display" drives a startle display drawn for an octopus (pale skin, dark rings round the eyes) and a cuttlefish (a pair of eyespots on the mantle, a dark line along the fin), and ${form === "nautilus" ? "a nautilus has none" : "a squid's is not drawn"}: leave "display" out`,
      "display",
    );
  }
  if (p.crawl !== 0 && form !== "octopus") {
    throw new RenderError(
      `"crawl" counts an octopus's steps on its arms, and ${form === "nautilus" ? "a nautilus" : `a ${form}`} ${finned ? 'swims with its fins and its jet: count fin beats with "swim", or jets with "jet"' : 'jets: count jets with "jet"'}`,
      "crawl",
    );
  }
  if (p.swim !== 0 && !finned) {
    throw new RenderError(
      `"swim" counts beats of a squid's or cuttlefish's fins, and ${form === "nautilus" ? "a nautilus" : "an octopus"} has none: count jets with "jet"${form === "octopus" ? ', or steps with "crawl"' : ""}`,
      "swim",
    );
  }
  if (p.strike !== 0 && !finned) {
    throw new RenderError(
      `"strike" counts the two long tentacles shooting out to seize, and ${form === "nautilus" ? "a nautilus's many tentacles have no clubs" : "an octopus has eight arms and no tentacles"}: give "form": "squid" or "cuttlefish", or leave "strike" out`,
      "strike",
    );
  }
  if (p.close !== undefined) {
    if (form === "nautilus") {
      throw new RenderError(
        `"close": "skin" draws the chromatophores in a coleoid's skin, and a nautilus has none: its shell's stripes are fixed; leave "close" out, or give "form": "octopus", "squid" or "cuttlefish"`,
        "close",
      );
    }
    const other = p.section
      ? "section"
      : p.view === "above"
        ? "view"
        : ((["jet", "crawl", "swim", "strike", "clouds"] as const).find(
            (k) => p[k] !== 0,
          ) ??
          (
            [
              "rise",
              "curl",
              "spread",
              "raise",
              "ink",
              "display",
              "flat",
            ] as const
          ).find((k) => p[k] !== undefined && p[k] !== 0));
    if (other !== undefined) {
      throw new RenderError(
        `"close": "skin" draws a patch of the skin and nothing else, its chromatophores opened by "camouflage" and shut by "paling": leave "${other}" out`,
        other,
      );
    }
  }
  if (p.section && form !== "nautilus" && form !== "squid") {
    throw new RenderError(
      `"section" cuts a nautilus's shell open to show its chambers, or a squid's mantle to show its organs, and ${form === "octopus" ? "an octopus's" : "a cuttlefish's"} insides are not drawn: give "form": "nautilus" or "squid", or leave "section" out`,
      "section",
    );
  }
  if (p.section && form === "squid") {
    if (p.view === "above") {
      throw new RenderError(
        `a squid is opened from below, lying on its back, so the cut has one view: leave "view" out with "section"`,
        "view",
      );
    }
    const moved = (["jet", "swim", "strike"] as const).find((m) => p[m] !== 0);
    if (moved !== undefined || p.mood !== "calm") {
      const prop = moved ?? "mood";
      throw new RenderError(
        `a squid cut open lies still: leave "${prop}" out, or "section"`,
        prop,
      );
    }
  }
  if (p.section && p.view === "above") {
    throw new RenderError(
      `"section" shows the shell cut down its middle, which faces the side: give "view": "side"`,
      "section",
    );
  }
  if (p.cirri !== undefined && form !== "nautilus") {
    throw new RenderError(
      `"cirri" counts a nautilus's small tentacles, and ${form === "octopus" ? "an octopus has eight arms" : `a ${form} has eight arms and two tentacles`}: leave "cirri" out, or give "form": "nautilus"`,
      "cirri",
    );
  }
  if (p.chambers !== undefined && p.section && form === "squid") {
    throw new RenderError(
      `"chambers" counts a nautilus shell's chambers, and a squid has a pen in place of a shell: leave "chambers" out`,
      "chambers",
    );
  }
  if (p.chambers !== undefined && !p.section) {
    throw new RenderError(
      `"chambers" counts the chambers a cut shell shows: give "section": true too`,
      "chambers",
    );
  }
  if (p.marks !== undefined && p.markings === "none") {
    throw new RenderError(
      `"marks" counts a mottled skin's patches, and this one has no markings: give "markings": "mottled" too, such as {"markings": "mottled", "marks": ${p.marks}}`,
      "marks",
    );
  }
}

function buildOf(p: Props): CephalopodBuild {
  refuse(p);
  const form = p.form;
  const dq = DEFAULT_Q[form];
  const given = p.proportions;
  const q: CephalopodProportions = {
    arms: given.arms ?? dq.arms,
    tentacles: given.tentacles ?? dq.tentacles,
    fin: given.fin ?? dq.fin,
    finWidth: given.finWidth ?? dq.finWidth,
    eye: given.eye ?? dq.eye,
    web: given.web ?? dq.web,
    girth: given.girth ?? dq.girth,
    coil: given.coil ?? dq.coil,
    marks: given.marks ?? dq.marks,
  };
  const skin = named(p.color, {});
  const belly =
    p.belly === undefined ? mix(skin, "#f1e6dc", 0.3) : named(p.belly, {});
  const dark = p.dark === undefined ? toned(skin, -0.3) : named(p.dark, {});
  return {
    form,
    pupil: p.pupil ?? DEFAULT_PUPIL[form],
    markings: p.markings,
    marks: p.marks ?? 30,
    eyespots: p.eyespots,
    rows: p.rows,
    cirri: p.cirri ?? 90,
    chambers: p.chambers ?? 30,
    section: p.section,
    close: p.close !== undefined,
    q,
    colors: {
      skin,
      belly,
      dark,
      accent: p.accent === undefined ? dark : named(p.accent, {}),
      pale: p.pale === undefined ? "#efe7df" : named(p.pale, {}),
      camo: p.camo === undefined ? "#8a7b5e" : named(p.camo, {}),
      sucker:
        p.sucker === undefined
          ? mix(skin, "#f4e4da", 0.62)
          : named(p.sucker, {}),
      iris: p.iris === undefined ? "#c9a24a" : named(p.iris, {}),
      ink: p.inkColor === undefined ? "#1d1513" : named(p.inkColor, {}),
      eyespot: p.eyespot === undefined ? "#3d8fd6" : named(p.eyespot, {}),
      shell: p.shell === undefined ? "#efe6d6" : named(p.shell, {}),
      stripes: p.stripes === undefined ? "#9a5a33" : named(p.stripes, {}),
      hood: p.hood === undefined ? "#8a5a44" : named(p.hood, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    feeling: feelingOf(p),
    jet: p.jet,
    crawl: p.crawl,
    swim: p.swim,
    strike: p.strike,
    clouds: p.clouds,
    // A squid is opened from below, whose outline is the one from above.
    view: p.section && p.form === "squid" ? "above" : p.view,
    facing: p.facing,
  };
}

/** A Cephalopod node's props, parsed, as its build. */
export function cephalopodBuild(
  props: Record<string, unknown>,
): CephalopodBuild {
  return buildOf(props_.parse(props));
}

const props_ = props;

function buildIn(p: Props, ctx: RenderContext | undefined): CephalopodBuild {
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
  const about = middle(cephalopodBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(cephalopodBounds(b)) },
  };
}

/** The skin's parts, drawn only up close. */
const SKIN_PARTS = [
  "chromatophores",
  "radialMuscles",
  "iridophores",
  "leucophores",
  "epidermis",
  "dermis",
] as const;

export const Cephalopod = component({
  describe:
    "An octopus, squid, cuttlefish or nautilus. Built from its parts, from the side or straight above (\"view\": \"above\"): asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: octopus (eight arms on the bottom, webbed at their roots), squid (a slender mantle, rhombic fins at its back, two long tentacles with clubs), cuttlefish (a broad flat mantle, a fin round its edge, tentacles) or nautilus (a coiled, chambered shell, about 90 small tentacles, a hood). Arms bend anywhere along their length and keep their length; rows counts their suckers across. section: true cuts a nautilus's shell open, chambers walled by septa and the siphuncle through them; or lays a squid on its back and opens its mantle from below, still and with no view to give: two gills with a heart at the base of each and a third between them, the ink sac beside the rectum, digestive gland, stomach, cecum, renal sacs, testis and pen. close: \"skin\" draws a patch of an octopus's, squid's or cuttlefish's skin up close, a block cut away, its surface from a little above and its cut face from the front: under a thin epidermis the chromatophores, elastic sacs of yellow, red or brown pigment, each ringed by radial muscles that contract to pull it open into a wide disc and relax to let it spring shut, over the iridophores' stacked reflecting plates and the white leucophores, in the dermis; animate camouflage 0 to 1 to open them and paling to shut them. pupil: bar, round, w or pinhole. markings: mottled (marks counts the patches); eyespots: true puts a ringed false eye under each eye. proportions, over the mantle's length (a nautilus's shell): arms (the longest), tentacles, fin (the share of the mantle the fins run), finWidth, eye (its diameter), web, girth, coil (how much the shell widens each quarter turn), marks. color, belly, dark, accent, pale, camo (the bottom it matches), sucker, iris, inkColor, eyespot, shell, stripes, hood. mood: calm, resting (arms curled and folded; a nautilus withdrawn), alert, camouflaged (chromatophores open, skin textured, body flat: animate the param camouflage 0 to 1 to watch the skin change), threatened (paled, ink let out as a cloud; a nautilus closed behind its hood), display (a startle display: an octopus pale with dark rings round its eyes, a cuttlefish with false eyes on its mantle) or hunting (arms spread to seize); or drive rise, curl, spread, raise, paling, camouflage, ink, display and flat (0 to 1), each winning over the mood. Counts, each at rest on whole numbers, animated from 0 to 3 for three: jet (the mantle fills and squeezes, water jets from the siphon, the body goes mantle first, arms trailing), crawl (an octopus walking on its arms), swim (fin beats), strike (the tentacles shooting out, stretched, and back), clouds (dark bands passing down an octopus's or cuttlefish's skin). Anchors: eye, head, mantle, apex, siphon, beak (hidden at the center of the arms), arm, tentacle, fin, shell, umbilicus, hood, tentacles; up close, chromatophores, radialMuscles, iridophores, leucophores, epidermis, dermis; a nautilus drawn in names none of what its hood hides. Keyed parts: head, mantle, eye, eyeFar, siphon, arm1-arm4 and arm1Far-arm4Far (I dorsal to IV ventral), suckers, web, tentacle, tentacleFar, club, clubFar, fin, finFar, belly, pattern, papillae, eyespot, display, ink, jet, shell, stripes, umbilicus, whorls, wall, septa, siphuncle, bodyChamber, hood, tentacles; and in a squid's cut, where each pair's right one has the plain name and its left a 2: mantleCavity, gills (gill, gill2), branchialHeart, systemicHeart, inkSac, digestiveGland, stomach, cecum, rectum, anus, renalSac, testis, funnelRetractor, pen; up close, chromatophores, radialMuscles, iridophores, leucophores, epidermis, dermis.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawCephalopod(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => cephalopodAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => cephalopodBounds(buildOf(p)),
});
