/**
 * Monotreme: a platypus or an echidna built from its parts, the mammals
 * that lay eggs, seen from the side and a little above or from straight
 * above (notebooks/assets.md, "Monotreme").
 *
 * Both are low on short legs held out to the sides, sprawled, and both
 * feel for their prey with electroreceptors in the skin of the snout.
 * The platypus's is a bill: soft skin over a long snout and lower jaw,
 * broad and flat as a duck's, its 40,000 electroreceptors in rows from
 * front to back, its nostrils near the tip, its eyes and ears behind it
 * in a groove that closes underwater. Its forefeet are webbed, the web
 * reaching past the claws; on land the web folds back and it walks on
 * its knuckles, the claws out. Its tail is broad and flat. A male has a
 * venomous spur on the inside of each hind ankle. The female lays two
 * small eggs and, lying on the nest floor, curls sideways round them.
 *
 * The short-beaked echidna's snout is a narrow tube with its mouth and
 * nostrils at the tip, its tongue reaching far out of it after ants and
 * termites. Spines cover its back and sides; threatened, it rolls into
 * a ball. Its claws are heavy for digging, the hind ones curving back.
 * The female lays a single egg into a pouch on her belly.
 */

import { isDark, mirrored, painted, silhouette, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { ellipse, group, line, named, path, polygon } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep, triangle } from "./kit.ts";
import { unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import { suggest } from "./suggest.ts";
import type {
  Camera,
  Drawn,
  Piece,
  SegmentStyle,
  Station,
  V3,
} from "./tube.ts";
import {
  VIEWS,
  add3,
  cameraOf,
  capsule,
  depthOf,
  drawOrder,
  drawSegments,
  drawsPart,
  facingAt,
  framed,
  lerp3,
  norm3,
  project,
  scale3,
  sub3,
  surface,
  tonerOf,
  twoBone3,
} from "./tube.ts";

/** The length along the midline, the snout's tip to the tail's. */
const LENGTH = 2.4;
const TOL = LENGTH / 1000;
const DARK = "#120f0d";
const RAD = Math.PI / 180;

// ----- The build --------------------------------------------------------------

export const MONOTREME_FORMS = ["platypus", "echidna"] as const;
export type MonotremeForm = (typeof MONOTREME_FORMS)[number];

export interface MonotremeState {
  /** The head raised. */
  readonly raise: number;
  /** In the water, swimming: off the ground, the forefeet's webs spread. */
  readonly water: number;
  /**
   * The body curled: a platypus sideways round her eggs, lying on the
   * ground; an echidna down into a ball.
   */
  readonly curl: number;
}

const REST: MonotremeState = { raise: 0, water: 0, curl: 0 };

export const MONOTREME_MOODS: Readonly<
  Record<MonotremeForm, Readonly<Record<string, MonotremeState>>>
> = {
  platypus: {
    calm: REST,
    alert: { ...REST, raise: 1 },
    swimming: { ...REST, water: 1 },
    incubating: { ...REST, curl: 1 },
  },
  echidna: {
    calm: REST,
    alert: { ...REST, raise: 1 },
    defensive: { ...REST, curl: 1 },
  },
};

export interface MonotremeProportions {
  /** The bill's or snout's length over the whole length. */
  readonly snout: number;
  /** The head's, behind it. */
  readonly head: number;
  /** The tail's. */
  readonly tail: number;
  /** The body's width over the whole length. */
  readonly girth: number;
  /** A leg's length over the whole length. */
  readonly legs: number;
  /** An echidna's longest spines over the whole length. */
  readonly spines: number;
}

export interface MonotremeColors {
  readonly fur: string;
  readonly belly: string;
  readonly bill: string;
  readonly spines: string;
  readonly tips: string;
  readonly claws: string;
}

export interface MonotremeBuild {
  readonly form: MonotremeForm;
  readonly sex: "male" | "female";
  readonly q: MonotremeProportions;
  readonly colors: MonotremeColors;
  readonly outline?: string;
  readonly state: MonotremeState;
  readonly stride: number;
  readonly swim: number;
  readonly sweep: number;
  readonly feed: number;
  readonly lay: number;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  readonly turn?: { squash: number; about: number; shift: number };
}

// ----- The plan ------------------------------------------------------------------

interface Plan {
  /** Where the snout ends, the head, the shoulders, the hips and the tail's base, along the body from the snout's tip. */
  readonly snout: number;
  readonly head: number;
  readonly shoulder: number;
  readonly hip: number;
  readonly tail: number;
  /** The trunk's half width and half depth at its widest. */
  readonly R: number;
  readonly D: number;
  readonly s: number[];
}

function planOf(b: MonotremeBuild): Plan {
  const snout = b.q.snout;
  const head = snout + b.q.head;
  const tail = 1 - b.q.tail;
  const shoulder = head + 0.06 * (tail - head);
  const hip = tail - 0.1 * (tail - head);
  const R = (b.q.girth / 2) * LENGTH;
  const D = R * 0.85;
  const s: number[] = [];
  for (let i = 0; i <= 10; i++) {
    // Close together at the tip, where the outline turns.
    s.push(snout * (1 - libm.cos((Math.PI * i) / 20)));
  }
  for (let i = 1; i <= 8; i++) {
    s.push(lerp(snout, head, i / 8));
  }
  for (let i = 1; i <= 34; i++) {
    s.push(lerp(head, tail, i / 34));
  }
  for (let i = 1; i <= 12; i++) {
    s.push(lerp(tail, 1, i / 12));
  }
  return { snout, head, shoulder, hip, tail, R, D, s };
}

/** The half width at s, in R. */
function widthAt(b: MonotremeBuild, pl: Plan, s: number): number {
  const platypus = b.form === "platypus";
  if (s <= pl.snout) {
    const u = s / pl.snout;
    if (platypus) {
      // A duck's bill: a rounded front, broad, the shield at its base.
      const round = Math.sqrt(
        Math.max(0, 1 - libm.pow(1 - Math.min(1, u * 4), 2)),
      );
      const shield = 0.12 * smoothstep((u - 0.82) / 0.18);
      return Math.max(0.12, round) * (0.62 + shield);
    }
    // A narrow tube, widening to the head.
    return (
      lerp(0.13, 0.26, libm.pow(u, 1.6)) * Math.sqrt(clamp(u / 0.03, 0.2, 1))
    );
  }
  if (s <= pl.head) {
    const u = (s - pl.snout) / (pl.head - pl.snout);
    return platypus
      ? lerp(0.58, 0.78, smoothstep(u))
      : lerp(0.3, 0.62, smoothstep(u));
  }
  if (s <= pl.tail) {
    const u = (s - pl.head) / (pl.tail - pl.head);
    return platypus
      ? lerp(0.78, 1, smoothstep(u / 0.45)) *
          lerp(1, 0.82, smoothstep((u - 0.7) / 0.3))
      : lerp(0.62, 1, smoothstep(u / 0.5)) *
          lerp(1, 0.55, smoothstep((u - 0.75) / 0.25));
  }
  const u = (s - pl.tail) / (1 - pl.tail);
  if (platypus) {
    // Broad and flat as a beaver's, its end rounded.
    return (
      0.82 *
      lerp(1, 0.85, u) *
      Math.sqrt(Math.max(0, 1 - libm.pow(Math.max(0, (u - 0.65) / 0.35), 2)))
    );
  }
  return 0.3 * Math.sqrt(Math.max(0, 1 - u * u));
}

/** The half depth at s, over the half width there. */
function depthAt(b: MonotremeBuild, pl: Plan, s: number): number {
  const platypus = b.form === "platypus";
  if (s <= pl.snout) {
    return platypus ? 0.22 : 0.85;
  }
  if (s <= pl.head) {
    return platypus ? 0.8 : 0.9;
  }
  if (s <= pl.tail) {
    return 0.85;
  }
  return platypus ? 0.3 : 0.8;
}

// ----- Motion -------------------------------------------------------------------------

/**
 * How far a curled body turns, end to end, in degrees: a platypus
 * sideways round her eggs, in the ground's plane; an echidna down into
 * a ball, in the body's.
 */
const CURL: Readonly<Record<MonotremeForm, number>> = {
  platypus: 340,
  echidna: 310,
};
/** How far a foraging platypus sweeps its bill to each side, in degrees (judged from films). */
const SWEEP = 28;
/** How far the head is raised when alert, in degrees. */
const RAISE = 22;

interface Leg {
  readonly key: string;
  readonly name: "fore" | "hind";
  /** -1 the animal's right, near the viewer from the side; 1 its left. */
  readonly side: -1 | 1;
  readonly root: V3;
  readonly joint: V3;
  readonly foot: V3;
  readonly ahead: V3;
  readonly out: V3;
  readonly r: number;
}

interface Body {
  readonly st: Station[];
  readonly pl: Plan;
  readonly legs: Leg[];
  /** Whether the legs are tucked in, out of sight. */
  readonly tucked: boolean;
}

/** The body's pitch along it, traveling tailward, in degrees: 0 level, 90 straight down. */
function pitchAt(b: MonotremeBuild, pl: Plan, s: number): number {
  const curl = curlOf(b);
  const mid = (pl.head + pl.tail) / 2;
  // An echidna's curl bends the body round evenly, the head down and the
  // tail under. A platypus's turns it sideways instead (yawAt).
  const curled = b.form === "echidna" ? curl * CURL.echidna * (s - mid) : 0;
  // Alert, the head and neck raised.
  const raise =
    s < pl.shoulder
      ? b.state.raise *
        RAISE *
        smoothstep((pl.shoulder - s) / (pl.shoulder - pl.snout * 0.5))
      : 0;
  // A platypus's tail lies along the ground behind it.
  const tail =
    b.form === "platypus" && b.state.water === 0
      ? 10 * smoothstep((s - pl.tail + 0.04) / 0.08) * (1 - curl)
      : 0;
  // An echidna's snout curves down a little.
  const snout =
    b.form === "echidna" && s < pl.snout ? -12 * (1 - s / pl.snout) : 0;
  return curled + raise + tail + snout;
}

/**
 * How far the body is curled: the mood's, and an echidna's while she
 * lays, curling so her egg goes from her cloaca into her pouch.
 */
function curlOf(b: MonotremeBuild): number {
  const laying =
    b.form === "echidna" && b.lay > 0 && b.lay < 1
      ? LAYING * libm.sin(Math.PI * b.lay)
      : 0;
  return Math.max(b.state.curl, laying);
}

/** How far an echidna curls to lay her egg into her pouch: judged. */
const LAYING = 0.35;

/**
 * The yaw along it, in degrees: a platypus curled sideways round her
 * eggs, her head and tail both turned toward her right, the viewer's
 * side, so the hollow opens toward the viewer; and sweeping its bill
 * from side to side.
 */
function yawAt(b: MonotremeBuild, pl: Plan, s: number): number {
  const curled =
    b.form === "platypus"
      ? curlOf(b) * CURL.platypus * (s - (pl.head + pl.tail) / 2)
      : 0;
  if (b.sweep === 0 || s >= pl.shoulder) {
    return curled;
  }
  const a = SWEEP * libm.sin(2 * Math.PI * cycle(b.sweep).phase);
  return (
    curled + a * smoothstep((pl.shoulder - s) / (pl.shoulder - pl.head * 0.6))
  );
}

function bodyOf(b: MonotremeBuild): Body {
  const pl = planOf(b);
  const { s, R } = pl;
  const n = s.length;
  const rx = s.map((x) => widthAt(b, pl, x) * R);
  const ry = s.map((x, i) => rx[i]! * depthAt(b, pl, x));
  const legLen = b.q.legs * LENGTH;
  const mid = s.findIndex((x) => x >= (pl.head + pl.tail) / 2);
  const pitch = s.map((x) => pitchAt(b, pl, x));
  const yaw = s.map((x) => yawAt(b, pl, x));
  const dir = (i: number, j: number): V3 => {
    const p = ((pitch[i]! + pitch[j]!) / 2) * RAD;
    const y = ((yaw[i]! + yaw[j]!) / 2) * RAD;
    return [
      -libm.cos(p) * libm.cos(y),
      -libm.cos(p) * libm.sin(y),
      -libm.sin(p),
    ];
  };
  const pts: V3[] = new Array<V3>(n);
  pts[mid] = [0, 0, 0];
  for (let i = mid + 1; i < n; i++) {
    pts[i] = add3(
      pts[i - 1]!,
      scale3(dir(i - 1, i), (s[i]! - s[i - 1]!) * LENGTH),
    );
  }
  for (let i = mid - 1; i >= 0; i--) {
    pts[i] = sub3(
      pts[i + 1]!,
      scale3(dir(i, i + 1), (s[i + 1]! - s[i]!) * LENGTH),
    );
  }
  const curl = curlOf(b);
  const water = b.state.water;
  const platypus = b.form === "platypus";
  // Standing, the belly a little off the ground; curled, lying on it;
  // in the water, held at its own depth.
  const stand = pl.D + (platypus ? 0.32 : 0.42) * legLen;
  const lowest = Math.min(...pts.map((p, i) => p[2] - ry[i]!));
  const lift =
    curl > 0 && !platypus
      ? lerp(stand, -lowest, smoothstep(curl))
      : water > 0
        ? stand + water * 0.6 * pl.D
        : stand;
  const placed: V3[] = pts.map((p, i) => {
    const z0 = p[2] + lift;
    if (platypus && curl > 0) {
      // Curled sideways, she lies on the nest floor, bill to tail.
      return [p[0], p[1], lerp(Math.max(ry[i]!, z0), ry[i]!, smoothstep(curl))];
    }
    // The tail's base held up, the rest lying on the ground.
    if (platypus && water === 0 && s[i]! > pl.tail) {
      return [p[0], p[1], Math.max(ry[i]!, z0)];
    }
    return [p[0], p[1], z0];
  });
  const st = framed(placed, rx, ry, mid);
  const tucked = curl >= 0.98;
  return { st, pl, legs: legsOf(b, pl, st, legLen), tucked };
}

function stationAt(pl: Plan, st: readonly Station[], x: number): Station {
  let i = 0;
  while (i < pl.s.length - 2 && pl.s[i + 1]! < x) {
    i++;
  }
  const f = clamp((x - pl.s[i]!) / (pl.s[i + 1]! - pl.s[i]! || 1));
  const a = st[i]!;
  const z = st[i + 1]!;
  return {
    p: lerp3(a.p, z.p, f),
    t: norm3(lerp3(a.t, z.t, f)),
    u: norm3(lerp3(a.u, z.u, f)),
    l: norm3(lerp3(a.l, z.l, f)),
    rx: lerp(a.rx, z.rx, f),
    ry: lerp(a.ry, z.ry, f),
  };
}

/**
 * The four legs, sprawled: from the shoulder or hip out to the side and
 * down to a foot on the ground beside the body. Walking, the near fore
 * steps with the far hind. Swimming, the forefeet row by turns and the
 * hind feet trail; curled, the legs fold in.
 */
function legsOf(
  b: MonotremeBuild,
  pl: Plan,
  st: readonly Station[],
  legLen: number,
): Leg[] {
  const out: Leg[] = [];
  const { phase } = cycle(b.stride);
  const walking = b.stride === 0 ? 0 : 1;
  const swim = cycle(b.swim).phase;
  const water = b.state.water;
  const curl = curlOf(b);
  for (const name of ["fore", "hind"] as const) {
    const len = legLen * (name === "fore" ? 1 : 1.05);
    const at = stationAt(pl, st, name === "fore" ? pl.shoulder : pl.hip);
    for (const side of [-1, 1] as const) {
      const pair = (name === "fore") === (side === -1) ? 0 : 0.5;
      const a = 2 * Math.PI * (phase + pair);
      const step = 0.55 * len;
      const along = 0.5 * step * libm.sin(a) * walking;
      const lift =
        0.3 * len * Math.max(0, libm.sin(a) * libm.cos(a)) * 2 * walking;
      const root = add3(
        at.p,
        add3(scale3(at.l, side * 0.8 * at.rx), scale3(at.u, -0.35 * at.ry)),
      );
      const ahead = norm3([at.t[0], at.t[1], 0]);
      const outward = norm3([at.l[0] * side, at.l[1] * side, 0]);
      let foot: V3;
      if (curl > 0) {
        // Folded in against the belly: an echidna's as it rolls up, a
        // platypus's under her as she lies down.
        const tuck =
          b.form === "platypus"
            ? add3([root[0], root[1], 0.1 * len], scale3(outward, 0.15 * len))
            : add3(
                root,
                add3(scale3(at.u, -0.5 * len), scale3(at.l, side * 0.15 * len)),
              );
        const standing = add3(
          add3(
            [at.p[0], at.p[1], 0],
            scale3(outward, at.rx * 0.3 + len * 0.75),
          ),
          scale3(ahead, (name === "fore" ? 0.15 : -0.2) * len),
        );
        // The legs fold in first, as the body begins to curl.
        foot = lerp3(standing, tuck, smoothstep(Math.min(1, curl * 2)));
      } else if (water > 0 && name === "fore") {
        // Rowing, the two by turns: out and forward, then back along the flank.
        const ph = (swim + (side === -1 ? 0 : 0.5)) % 1;
        const back =
          ph < 0.55
            ? smoothstep(ph / 0.55)
            : 1 - smoothstep((ph - 0.55) / 0.45);
        const stroke = b.swim === 0 ? 0.3 : back;
        foot = add3(
          root,
          add3(
            add3(
              scale3(outward, 0.7 * len),
              scale3(ahead, lerp(0.45, -0.55, stroke) * len),
            ),
            [0, 0, -0.25 * len],
          ),
        );
      } else if (water > 0) {
        // Trailing back beside the tail, a rudder.
        foot = add3(
          root,
          add3(add3(scale3(ahead, -0.85 * len), scale3(outward, 0.35 * len)), [
            0,
            0,
            -0.1 * len,
          ]),
        );
      } else {
        const wide = at.rx * 0.3 + len * 0.75;
        const lead = (name === "fore" ? 0.15 : -0.2) * len;
        foot = add3(
          add3([at.p[0], at.p[1], 0], scale3(outward, wide)),
          add3(scale3(ahead, lead + along), [0, 0, lift]),
        );
      }
      // The elbow out and back, the knee out and forward, both above the
      // foot: a sprawling leg's.
      const pole = add3(
        add3(outward, [0, 0, 0.35]),
        scale3(ahead, name === "fore" ? -0.5 : 0.5),
      );
      const ik = twoBone3(root, foot, 0.52 * len, 0.52 * len, pole);
      const back = water > 0 && name === "hind";
      out.push({
        key: `${name}leg${side === 1 ? "Far" : ""}`,
        name,
        side,
        root,
        joint: ik.joint,
        foot: ik.end,
        ahead: back
          ? scale3(ahead, -1)
          : b.form === "echidna" && name === "hind"
            ? norm3(add3(scale3(ahead, -1), scale3(outward, 0.6)))
            : ahead,
        out: outward,
        r: (name === "fore" ? 0.3 : 0.33) * pl.R,
      });
    }
  }
  return out;
}

// ----- Drawing ---------------------------------------------------------------------

/** Degrees above the ground the side view looks from: low, so the far legs show below the body. */
const SIDE_ELEVATION = 10;

function monotremeCamera(view: (typeof VIEWS)[number]): Camera {
  if (view === "above") {
    return cameraOf(view);
  }
  const e = SIDE_ELEVATION * RAD;
  return { cos: libm.cos(e), sin: libm.sin(e) };
}

type Tone = (color: string, k: number) => string;

function toneAt(cam: Camera, body: Body, p: V3): number {
  const ground = depthOf(cam, [0, 0, body.pl.D]);
  return clamp((depthOf(cam, p) - ground) / (0.12 * LENGTH), -1, 1);
}

/** The pieces on a segment: the bill's rows of electroreceptors, the pale belly. */
function piecesOf(
  b: MonotremeBuild,
  pl: Plan,
  s0: number,
  s1: number,
): Piece[] {
  const mid = (s0 + s1) / 2;
  const out: Piece[] = [];
  if (mid < pl.snout) {
    if (b.form === "platypus" && mid > 0.012 && mid < pl.snout * 0.82) {
      // The rows of electroreceptors, front to back, top and bottom.
      const c = toned(b.colors.bill, isDark(b.colors.bill) ? 0.16 : -0.14);
      for (const th of [-58, -30, 0, 30, 58, 150, 180, 210]) {
        out.push({
          part: "electroreceptors",
          id: `row${th}`,
          color: c,
          at: [
            [0, th - 2.5],
            [0, th + 2.5],
            [1, th + 2.5],
            [1, th - 2.5],
          ],
        });
      }
    }
    return out;
  }
  if (mid > pl.head * 0.95 && mid < pl.tail + 0.02) {
    out.push({
      part: "belly",
      id: "belly",
      color: b.colors.belly,
      at: [
        [0, 132],
        [0, 228],
        [1, 228],
        [1, 132],
      ],
    });
  }
  return out;
}

/** How far a swimming forefoot's web reaches, over its digits: past the claws (cited). */
const WEB = 1.45;

interface Foot {
  /** The digits' tips. */
  readonly tips: V3[];
  /** The claws' tips, past the digits. */
  readonly claws: V3[];
  /** The web's outline, spread or folded; null where there is none. */
  readonly web: V3[] | null;
  /** Whether the web is folded back under the knuckles. */
  readonly folded: boolean;
  /** Which way the foot reaches. */
  readonly ahead: V3;
  readonly len: number;
}

/**
 * A foot: five digits with claws, fanned forward over the ground, and
 * a platypus's web. Swimming, a forefoot's digits reach out and down,
 * the web spread past the claws across the stroke; on land the web
 * folds back and it walks on its knuckles, the digits curled and the
 * claws out. A hind foot's web reaches to the claws' bases.
 */
function footOf(b: MonotremeBuild, leg: Leg): Foot {
  const platypus = b.form === "platypus";
  const spread = platypus && leg.name === "fore" && b.state.water > 0;
  const folded = platypus && leg.name === "fore" && !spread;
  const len = leg.r * (platypus ? 2.6 : 2.2);
  const fan = [-55, -25, 0, 25, 50];
  const ahead = spread
    ? norm3(add3(scale3(leg.out, 0.6), [0, 0, -0.8]))
    : leg.ahead;
  const across: V3 = spread ? leg.ahead : [-ahead[1], ahead[0], 0];
  const clawLen = leg.r * (platypus ? 0.8 : 1.3);
  const tips: V3[] = [];
  const claws: V3[] = [];
  for (const [i, f] of fan.entries()) {
    const a = (leg.side === -1 ? -f : f) * RAD;
    const d = norm3(
      add3(scale3(ahead, libm.cos(a)), scale3(across, libm.sin(a))),
    );
    const l = len * [0.7, 0.95, 1, 0.92, 0.72][i]! * (folded ? 0.55 : 1);
    const tip = add3(leg.foot, scale3(d, l));
    tips.push(tip);
    claws.push(add3(tip, scale3(add3(d, [0, 0, spread ? 0 : -0.3]), clawLen)));
  }
  let web: V3[] | null = null;
  if (spread || (platypus && leg.name === "hind")) {
    const reach = spread ? WEB : 0.85;
    web = [leg.foot, ...tips.map((t) => lerp3(leg.foot, t, reach)), leg.foot];
  }
  return { tips, claws, web, folded, ahead, len };
}

/** How far a foot's web and claws reach from it, in the drawing's units: a test's measure. */
export function monotremeForefoot(b: MonotremeBuild): {
  web: number;
  claws: number;
} {
  const leg = bodyOf(b).legs.find((l) => l.key === "foreleg")!;
  const ft = footOf(b, leg);
  const far = (ps: readonly V3[]) =>
    Math.max(...ps.map((p) => Math.hypot(...sub3(p, leg.foot))));
  return { web: ft.web === null ? 0 : far(ft.web), claws: far(ft.claws) };
}

function drawFoot(
  b: MonotremeBuild,
  cam: Camera,
  leg: Leg,
  tone: Tone,
  k: number,
): Element {
  const platypus = b.form === "platypus";
  const skin = tone(platypus ? b.colors.bill : toned(b.colors.fur, -0.05), k);
  const ft = footOf(b, leg);
  const flat = (p: V3): Vec => project(cam, [p[0], p[1], Math.max(0, p[2])]);
  const els: Element[] = [];
  if (ft.web !== null) {
    els.push(
      polygon(ft.web.map(flat), {
        key: "web",
        ...painted(b.outline)(tone(toned(b.colors.bill, 0.08), k)),
        opacity: 0.92,
      }),
    );
  }
  els.push(
    path(
      ft.tips.flatMap((t) => P.polyline([flat(leg.foot), flat(t)])),
      { key: "digits", color: skin, width: leg.r * 0.55, cap: "round" },
    ),
    path(
      ft.tips.flatMap((t, i) => P.polyline([flat(t), flat(ft.claws[i]!)])),
      {
        key: "claws",
        color: tone(b.colors.claws, k),
        width: leg.r * 0.28,
        cap: "round",
      },
    ),
  );
  if (ft.folded) {
    // The web folded back, a pale rim under the knuckles.
    els.push(
      ellipse(leg.r * 0.9, leg.r * 0.45, {
        key: "web",
        at: flat(add3(leg.foot, scale3(ft.ahead, 0.15 * ft.len))),
        ...painted(b.outline)(tone(toned(b.colors.bill, 0.1), k)),
      }),
    );
  }
  return group({ key: "foot" }, els);
}

function drawLeg(
  b: MonotremeBuild,
  cam: Camera,
  leg: Leg,
  tone: Tone,
  k: number,
): Element {
  const fur = tone(b.colors.fur, k);
  const root = project(cam, leg.root);
  const joint = project(cam, leg.joint);
  const foot = project(cam, leg.foot);
  return group({ key: leg.key }, [
    capsule(root, joint, leg.r, leg.r * 0.85, "upper", fur, b.outline),
    capsule(joint, foot, leg.r * 0.85, leg.r * 0.6, "lower", fur, b.outline),
    drawFoot(b, cam, leg, tone, k),
  ]);
}

/** A male platypus's spur, over the whole length: about 12 mm on 400 to 630 (cited); an echidna's half that (judged). */
const SPUR = 0.025;

/** A male's spur, on the inside of the hind ankle, pointing back. */
function drawSpur(
  b: MonotremeBuild,
  cam: Camera,
  leg: Leg,
  tone: Tone,
  k: number,
): Element {
  const len = (b.form === "platypus" ? SPUR : SPUR / 2) * LENGTH;
  const base = lerp3(leg.joint, leg.foot, 0.82);
  const inward = scale3(leg.out, -1);
  const dir = norm3(
    add3(add3(scale3(leg.ahead, -0.8), scale3(inward, 0.5)), [0, 0, 0.15]),
  );
  const tip = add3(base, scale3(dir, len));
  const w = 0.18 * len;
  const b2 = project(cam, base);
  const t2 = project(cam, tip);
  const d: Vec = [t2[0] - b2[0], t2[1] - b2[1]];
  const dl = Math.hypot(d[0], d[1]) || 1;
  const n: Vec = [(-d[1] / dl) * w, (d[0] / dl) * w];
  return polygon(
    [[b2[0] + n[0], b2[1] + n[1]], t2, [b2[0] - n[0], b2[1] - n[1]]],
    {
      key: leg.side === 1 ? "spurFar" : "spur",
      ...painted(b.outline)(tone(b.colors.claws, k + 0.2)),
    },
  );
}

/** The face: the nostrils, the mouth's line, and the eye in its groove or the echidna's small eye. */
/**
 * The eye on side `sd`: its station, its angle round the head, and how
 * squarely it faces the camera, drawn from 0.1.
 */
function eyeAt(
  b: MonotremeBuild,
  cam: Camera,
  body: Body,
  sd: -1 | 1,
): { readonly x: Station; readonly th: number; readonly fa: number } {
  const { pl, st } = body;
  const platypus = b.form === "platypus";
  const x = stationAt(
    pl,
    st,
    pl.snout + (platypus ? 0.25 : 0.12) * (pl.head - pl.snout),
  );
  const th = sd * (platypus ? 62 : 70);
  return { x, th, fa: facingAt(cam, x, th) };
}

function drawFace(
  b: MonotremeBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
): Element[] {
  const { pl, st } = body;
  const out: Element[] = [];
  const platypus = b.form === "platypus";
  // The nostrils, near the tip on top.
  const nos: Element[] = [];
  for (const sd of [-1, 1] as const) {
    const x = stationAt(pl, st, pl.snout * (platypus ? 0.12 : 0.03));
    const th = sd * (platypus ? 22 : 35);
    if (facingAt(cam, x, th) < 0.1) {
      continue;
    }
    const r = (platypus ? 0.1 : 0.22) * x.rx;
    nos.push(
      ellipse(r, r * 0.7, {
        key: sd === 1 ? "far" : "near",
        at: project(cam, surface(x, th, 1.01)),
        fill: DARK,
        stroke: null,
      }),
    );
  }
  if (nos.length > 0) {
    out.push(group({ key: "nostrils" }, nos));
  }
  // The eye: a platypus's in the groove behind the bill, shut in the water.
  const eyes: Element[] = [];
  for (const sd of [-1, 1] as const) {
    const { x, th, fa } = eyeAt(b, cam, body, sd);
    if (fa < 0.1) {
      continue;
    }
    const at = project(cam, surface(x, th, 1.0));
    const r = (platypus ? 0.2 : 0.17) * x.ry;
    const els: Element[] = [];
    if (platypus) {
      // The groove, the eye and the ear in it.
      const g0 = project(
        cam,
        surface(
          stationAt(pl, st, pl.snout + 0.05 * (pl.head - pl.snout)),
          th,
          1.0,
        ),
      );
      const g1 = project(
        cam,
        surface(
          stationAt(pl, st, pl.snout + 0.7 * (pl.head - pl.snout)),
          th,
          1.0,
        ),
      );
      els.push(
        line(g0, g1, {
          key: "groove",
          color: tone(
            toned(b.colors.fur, isDark(b.colors.fur) ? 0.1 : -0.12),
            0,
          ),
          width: 0.9 * r,
          cap: "round",
        }),
      );
    }
    if (b.state.water > 0 && platypus) {
      els.push(
        line([at[0] - r, at[1]], [at[0] + r, at[1]], {
          key: "lid",
          color: DARK,
          width: 0.35 * r,
          cap: "round",
        }),
      );
    } else {
      els.push(
        ellipse(r, r * Math.max(0.5, Math.sqrt(fa)), {
          key: "ball",
          at,
          fill: DARK,
          stroke: null,
        }),
      );
      els.push(
        ellipse(0.3 * r, 0.3 * r, {
          key: "glint",
          at: [at[0] + 0.3 * r, at[1] + 0.3 * r],
          fill: "#f4efe6",
          stroke: null,
        }),
      );
    }
    eyes.push(group({ key: sd === 1 ? "eyeFar" : "eye" }, els));
  }
  out.push(...eyes);
  if (platypusMouthShows(b, cam)) {
    // The mouth's line along the bill's side.
    const pts: Vec[] = [];
    for (let i = 1; i <= 8; i++) {
      const x = stationAt(pl, st, (pl.snout * 0.92 * i) / 8);
      pts.push(project(cam, surface(x, -100, 1.0)));
    }
    out.push(
      path(P.smooth(pts), {
        key: "mouth",
        color: tone(toned(b.colors.bill, -0.3), 0),
        width: 0.004 * LENGTH,
        cap: "round",
      }),
    );
  }
  if (b.form === "echidna") {
    // The electroreceptors at the snout's tip.
    const x = stationAt(pl, st, 0.012);
    const dots: Element[] = [];
    for (let i = 0; i < 6; i++) {
      const th = -120 + i * 48;
      if (facingAt(cam, x, th) < 0.1) {
        continue;
      }
      const r = 0.12 * x.rx;
      dots.push(
        ellipse(r, r, {
          key: `g${i}`,
          at: project(cam, surface(x, th, 1.01)),
          fill: toned(b.colors.bill, 0.22),
          stroke: null,
        }),
      );
    }
    if (dots.length > 0) {
      out.push(group({ key: "electroreceptors" }, dots));
    }
  }
  return out;
}

interface Spine {
  readonly root: V3;
  readonly tip: V3;
  readonly near: boolean;
  readonly depth: number;
}

/** An echidna's spines: over the back and sides, swept back, the longest along the middle of the back. */
function spinesOf(b: MonotremeBuild, cam: Camera, body: Body): Spine[] {
  if (b.form !== "echidna") {
    return [];
  }
  const { pl, st } = body;
  const out: Spine[] = [];
  const from = pl.head - 0.01;
  const to = pl.tail + 0.6 * (1 - pl.tail);
  let row = 0;
  for (let x = from; x <= to; x += 0.04) {
    const sx = stationAt(pl, st, x);
    const u = (x - from) / (to - from);
    for (let th = -124; th <= 124; th += 22) {
      const t = th + (row % 2 === 0 ? 0 : 11);
      if (Math.abs(t) > 124) {
        continue;
      }
      const n = norm3(
        add3(scale3(sx.u, libm.cos(t * RAD)), scale3(sx.l, libm.sin(t * RAD))),
      );
      // Swept back at rest, raised as it rolls up.
      const dir = norm3(
        add3(scale3(n, 0.65), scale3(sx.t, -lerp(0.75, 0.2, b.state.curl))),
      );
      const len =
        b.q.spines *
        LENGTH *
        (0.5 + 0.5 * libm.sin(Math.PI * clamp(u * 1.1))) *
        (1 - (0.35 * Math.abs(t)) / 124);
      const root = surface(sx, t, 0.9);
      const tip = add3(root, scale3(dir, len));
      out.push({
        root,
        tip,
        near: facingAt(cam, sx, t) > 0,
        depth: depthOf(cam, tip),
      });
    }
    row++;
  }
  return out;
}

function drawSpines(
  b: MonotremeBuild,
  cam: Camera,
  spines: readonly Spine[],
  key: string,
  tone: Tone,
  k: number,
): Element | null {
  if (spines.length === 0) {
    return null;
  }
  const els: Element[] = [];
  const w = 0.0075 * LENGTH;
  const sorted = spines
    .map((sp, i) => ({ sp, i }))
    .sort((a, c) => a.sp.depth - c.sp.depth);
  for (const { sp, i } of sorted) {
    const a = project(cam, sp.root);
    const z = project(cam, sp.tip);
    const d: Vec = [z[0] - a[0], z[1] - a[1]];
    const dl = Math.hypot(d[0], d[1]);
    if (dl < 1e-6) {
      continue;
    }
    const n: Vec = [(-d[1] / dl) * w, (d[0] / dl) * w];
    const m: Vec = [a[0] + d[0] * 0.72, a[1] + d[1] * 0.72];
    const mw: Vec = [n[0] * 0.4, n[1] * 0.4];
    els.push(
      group({ key: `p${i}` }, [
        polygon(
          [
            [a[0] + n[0], a[1] + n[1]],
            [m[0] + mw[0], m[1] + mw[1]],
            [m[0] - mw[0], m[1] - mw[1]],
            [a[0] - n[0], a[1] - n[1]],
          ],
          { key: "shaft", ...painted(b.outline)(tone(b.colors.spines, k)) },
        ),
        polygon(
          [[m[0] + mw[0], m[1] + mw[1]], z, [m[0] - mw[0], m[1] - mw[1]]],
          { key: "tip", ...painted(b.outline)(tone(b.colors.tips, k)) },
        ),
      ]),
    );
  }
  return group({ key }, els);
}

/** How far the tongue reaches out, over the whole length: 180 mm on about 400 (cited). */
const TONGUE = 0.45;

/** The tongue, out of the snout's tip and back with each count, after ants. */
function tongueOf(b: MonotremeBuild, body: Body): V3[] | null {
  if (b.form !== "echidna" || b.feed === 0) {
    return null;
  }
  const out = triangle(cycle(b.feed).phase);
  if (out <= 0.01) {
    return null;
  }
  const tip = body.st[0]!;
  const len = TONGUE * LENGTH * out;
  const dir = norm3(add3(scale3(tip.t, 1), [0, 0, -0.35]));
  const pts: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    const p = add3(tip.p, scale3(dir, (len * i) / 8));
    pts.push([
      p[0],
      p[1],
      Math.max(0.004 * LENGTH, p[2] - 0.15 * len * libm.pow(i / 8, 2)),
    ]);
  }
  return pts;
}

/** An egg's leathery shell. */
const EGG = "#efe6d2";

/** The eggs: a platypus's two, laid and curled round; an echidna's one, into her pouch. */
function eggsOf(b: MonotremeBuild, body: Body): { at: V3; r: number }[] {
  if (b.sex !== "female") {
    return [];
  }
  const { pl, st } = body;
  const platypus = b.form === "platypus";
  const r = (platypus ? 0.018 : 0.02) * LENGTH;
  const laid = b.lay;
  const vent = stationAt(pl, st, pl.tail - 0.01);
  const ventAt = surface(vent, 180, 1);
  const out: { at: V3; r: number }[] = [];
  if (platypus) {
    // Curled, she holds them on the ground in the hollow her body rings,
    // between her belly and her tail.
    const c = scale3(
      st.reduce<V3>((a, x) => add3(a, x.p), [0, 0, 0]),
      1 / st.length,
    );
    const held: V3 = [c[0], c[1], r];
    for (let i = 0; i < 2; i++) {
      const f = clamp((Math.max(laid, b.state.curl) - i * 0.45) / 0.55);
      if (f <= 0) {
        continue;
      }
      // Out of the cloaca, down to the ground behind the hind legs; or
      // held against her belly as she curls round them.
      const ground: V3 = [
        ventAt[0] - (0.03 + 0.04 * i) * LENGTH,
        ventAt[1] + (i - 0.5) * 2.2 * r,
        r,
      ];
      const laidAt = lerp3(ventAt, ground, smoothstep(f));
      const heldAt = add3(held, [(i - 0.5) * 2.3 * r, 0, 0]);
      out.push({ at: lerp3(laidAt, heldAt, smoothstep(b.state.curl)), r });
    }
    return out;
  }
  if (laid <= 0 || laid >= 1) {
    // None yet, or in her pouch, out of sight.
    return [];
  }
  // Into the pouch on her belly, between the legs.
  const pouch = stationAt(pl, st, lerp(pl.shoulder, pl.hip, 0.55));
  const inPouch = sub3(pouch.p, scale3(pouch.u, pouch.ry * 0.95));
  out.push({ at: lerp3(ventAt, inPouch, smoothstep(laid)), r });
  return out;
}

function drawPouch(
  b: MonotremeBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
): Element | null {
  if (b.form !== "echidna" || b.sex !== "female" || b.lay <= 0 || body.tucked) {
    return null;
  }
  const { pl, st } = body;
  const pts: Vec[] = [];
  for (let i = 0; i <= 10; i++) {
    const x = stationAt(
      pl,
      st,
      lerp(
        lerp(pl.shoulder, pl.hip, 0.3),
        lerp(pl.shoulder, pl.hip, 0.8),
        i / 10,
      ),
    );
    pts.push(project(cam, surface(x, -150, 1.02)));
  }
  for (let i = 10; i >= 0; i--) {
    const x = stationAt(
      pl,
      st,
      lerp(
        lerp(pl.shoulder, pl.hip, 0.3),
        lerp(pl.shoulder, pl.hip, 0.8),
        i / 10,
      ),
    );
    const bulge = 0.25 * libm.sin((Math.PI * i) / 10) * smoothstep(b.lay * 2);
    pts.push(project(cam, sub3(x.p, scale3(x.u, x.ry * (1 + bulge)))));
  }
  return polygon(pts, {
    key: "pouch",
    ...painted(b.outline)(tone(b.colors.belly, 0.1)),
  });
}

function solve(b: MonotremeBuild) {
  const cam = monotremeCamera(b.view);
  const body = bodyOf(b);
  return { cam, body };
}

/** Each segment's part, skin and pieces, segment j from station j to j + 1. */
function stylesOf(b: MonotremeBuild, cam: Camera, body: Body): SegmentStyle[] {
  const { st, pl } = body;
  const styles: SegmentStyle[] = [];
  for (let j = 0; j < st.length - 1; j++) {
    const s = (pl.s[j]! + pl.s[j + 1]!) / 2;
    const part =
      s < pl.snout
        ? b.form === "platypus"
          ? "bill"
          : "snout"
        : s < pl.head
          ? "head"
          : s >= pl.tail
            ? "tail"
            : "body";
    styles.push({
      part,
      skin: s < pl.snout ? b.colors.bill : b.colors.fur,
      pieces: piecesOf(b, pl, pl.s[j]!, pl.s[j + 1]!),
      tone: toneAt(cam, body, st[j]!.p),
    });
  }
  return styles;
}

/** Whether a platypus's mouth, its line along the bill's side, is drawn: not from above (drawFace). */
function platypusMouthShows(b: MonotremeBuild, cam: Camera): boolean {
  return b.form === "platypus" && cam.sin <= 0.9;
}

/** The parts the view may hide: the eye and belly, and a platypus's mouth, a keyed part. */
const VIEWED = ["eye", "belly", "mouth"];

/**
 * Which of the parts the view may hide the drawing draws, by its own
 * tests: the near eye (drawFace), and the belly's fur on the body's
 * segments (drawMonotreme).
 */
function drawnIn(b: MonotremeBuild): Set<string> {
  const { cam, body } = solve(b);
  const out = new Set<string>();
  if (eyeAt(b, cam, body, -1).fa >= 0.1) {
    out.add("eye");
  }
  const segments = body.st.slice(1).map((_, j) => j);
  if (drawsPart(cam, body.st, stylesOf(b, cam, body), segments, "belly")) {
    out.add("belly");
  }
  if (platypusMouthShows(b, cam)) {
    out.add("mouth");
  }
  return out;
}

export function drawMonotreme(b: MonotremeBuild): Element[] {
  const { cam, body } = solve(b);
  const { st, pl } = body;
  const tone = tonerOf();
  const n = st.length;
  const items: Drawn[] = [];
  for (let j = 0; j < n - 1; j++) {
    const a = st[j]!;
    const z = st[j + 1]!;
    items.push({
      index: n - j,
      a: project(cam, a.p),
      b: project(cam, z.p),
      r: Math.max(a.rx, a.ry, z.rx, z.ry),
      da: depthOf(cam, a.p),
      db: depthOf(cam, z.p),
      at: pl.s[j]! * LENGTH,
      reach: 3 * pl.R + (pl.s[j + 1]! - pl.s[j]!) * LENGTH,
    });
  }
  const { order, over } = drawOrder(items);
  const styles = stylesOf(b, cam, body);
  const segs = drawSegments(cam, st, styles, order, over, tone, b.outline, {
    tol: TOL,
  });
  const above = cam.sin > 0.9;
  const legK = (leg: Leg) =>
    toneAt(cam, body, leg.root) + (leg.side === 1 && !above ? -0.6 : 0);
  const legEl = (leg: Leg) => drawLeg(b, cam, leg, tone, legK(leg));
  const far = body.legs.filter((l) => above || l.side === 1);
  const near = body.legs.filter((l) => !above && l.side === -1);
  const out: Element[] = [];
  const spines = spinesOf(b, cam, body);
  const k = toneAt(cam, body, stationAt(pl, st, (pl.head + pl.tail) / 2).p);
  const farSpines = drawSpines(
    b,
    cam,
    spines.filter((s) => !s.near),
    "spinesFar",
    tone,
    k - 0.4,
  );
  if (farSpines !== null) {
    out.push(farSpines);
  }
  const eggs = eggsOf(b, body);
  // Each egg its shell, toned down at the edge so a pale egg reads on a
  // pale ground, and its lit face within, up toward the light.
  const egg = (e: { at: V3; r: number }, i: number) => {
    const at = project(cam, e.at);
    return [
      ellipse(e.r, e.r * 0.8, {
        key: `e${i}`,
        at,
        ...painted(b.outline)(tone(toned(EGG, -0.3), 0)),
      }),
      ellipse(e.r * 0.8, e.r * 0.62, {
        key: `lit${i}`,
        at: [at[0] - 0.12 * e.r, at[1] + 0.1 * e.r],
        fill: tone(EGG, 0),
        stroke: null,
      }),
    ];
  };
  const incubating = b.form === "platypus" && b.state.curl > 0;
  // Held inside the curl, in front of the body's far side and behind
  // its near side: after the last segment behind them.
  const held =
    incubating && eggs.length > 0
      ? eggs.reduce((a, e) => a + depthOf(cam, e.at), 0) / eggs.length
      : null;
  const behind =
    held === null
      ? -1
      : order.findLastIndex((j) => items[j]!.da + items[j]!.db < 2 * held);
  if (held !== null && behind < 0) {
    out.push(group({ key: "eggs" }, eggs.flatMap(egg)));
  }
  if (!body.tucked) {
    out.push(group({ key: above ? "legs" : "legsFar" }, far.map(legEl)));
  }
  const spursFar =
    b.sex === "male" && !body.tucked
      ? far
          .filter((l) => l.name === "hind")
          .map((l) => drawSpur(b, cam, l, tone, legK(l)))
      : [];
  out.push(...spursFar);
  order.forEach((j, i) => {
    out.push(segs.get(j)!);
    if (held !== null && i === behind) {
      out.push(group({ key: "eggs" }, eggs.flatMap(egg)));
    }
  });
  const pouch = drawPouch(b, cam, body, tone);
  if (pouch !== null) {
    out.push(pouch);
  }
  out.push(...drawFace(b, cam, body, tone));
  const nearSpines = drawSpines(
    b,
    cam,
    spines.filter((s) => s.near),
    "spines",
    tone,
    k,
  );
  if (nearSpines !== null) {
    out.push(nearSpines);
  }
  if (!body.tucked && near.length > 0) {
    out.push(group({ key: "legs" }, near.map(legEl)));
    if (b.sex === "male") {
      out.push(
        ...near
          .filter((l) => l.name === "hind")
          .map((l) => drawSpur(b, cam, l, tone, legK(l))),
      );
    }
  }
  if (!incubating && eggs.length > 0) {
    out.push(group({ key: "eggs" }, eggs.flatMap(egg)));
  }
  const tongue = tongueOf(b, body);
  if (tongue !== null) {
    out.push(
      path(P.smooth(tongue.map((p) => project(cam, p))), {
        key: "tongue",
        color: "#c9727e",
        width: 0.008 * LENGTH,
        cap: "round",
      }),
    );
  }
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: "monotreme",
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

function turnedX(turn: NonNullable<MonotremeBuild["turn"]>, x: number): number {
  return (x - turn.about) * turn.squash + turn.about + turn.shift * turn.squash;
}

// ----- Anchors, measures and the box ---------------------------------------------------

export function monotremeAnchors(b: MonotremeBuild): Record<string, Vec> {
  const { cam, body } = solve(b);
  const { st, pl } = body;
  const mid = stationAt(pl, st, (pl.head + pl.tail) / 2);
  const out: Record<string, Vec> = {
    nose: project(cam, st[0]!.p),
    snout: project(cam, surface(stationAt(pl, st, pl.snout * 0.5), 0)),
    eye: project(
      cam,
      surface(stationAt(pl, st, pl.snout + 0.25 * (pl.head - pl.snout)), -62),
    ),
    head: project(cam, surface(stationAt(pl, st, (pl.snout + pl.head) / 2), 0)),
    back: project(cam, surface(mid, 0)),
    belly: project(cam, surface(mid, 180)),
    tail: project(cam, st.at(-1)!.p),
  };
  if (!body.tucked) {
    const fore = body.legs.find(
      (l) => l.name === "fore" && l.side === (cam.sin > 0.9 ? 1 : -1),
    )!;
    const hind = body.legs.find(
      (l) => l.name === "hind" && l.side === (cam.sin > 0.9 ? 1 : -1),
    )!;
    out["forefoot"] = project(cam, fore.foot);
    out["hindfoot"] = project(cam, hind.foot);
    if (b.sex === "male") {
      out["spur"] = project(cam, lerp3(hind.joint, hind.foot, 0.82));
    }
  }
  // A part the view hides has no anchor (absentOf says where it shows).
  const drawn = drawnIn(b);
  for (const away of VIEWED.filter((p) => !drawn.has(p))) {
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

/** What the drawing measures, as a species' proportions give them. */
export function monotremeMeasures(b: MonotremeBuild): Record<string, number> {
  const pl = planOf(b);
  return {
    snout: pl.snout,
    tail: 1 - pl.tail,
    girth: (2 * pl.R) / LENGTH,
  };
}

function reach(b: MonotremeBuild): Vec[] {
  const { cam, body } = solve(b);
  const pts: Vec[] = [];
  for (const x of body.st) {
    for (let th = 0; th < 360; th += 20) {
      pts.push(project(cam, surface(x, th)));
    }
  }
  if (!body.tucked) {
    for (const leg of body.legs) {
      const ft = footOf(b, leg);
      // The leg's capsules, and the claws' and the web's ends.
      const ends: [V3, number][] = [
        [leg.joint, 0.85 * leg.r],
        [leg.foot, 0.6 * leg.r],
        ...[...ft.tips, ...ft.claws, ...(ft.web ?? [])].map(
          (p): [V3, number] => [p, 0.3 * leg.r],
        ),
      ];
      for (const [p, r] of ends) {
        const c = project(cam, [p[0], p[1], Math.max(0, p[2])]);
        pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
      }
    }
  }
  for (const sp of spinesOf(b, cam, body)) {
    pts.push(project(cam, sp.tip));
  }
  for (const e of eggsOf(b, body)) {
    const c = project(cam, e.at);
    pts.push([c[0] - e.r, c[1] - e.r], [c[0] + e.r, c[1] + e.r]);
  }
  const tongue = tongueOf(b, body);
  if (tongue !== null) {
    pts.push(...tongue.map((p) => project(cam, p)));
  }
  return pts;
}

/**
 * The layout box: what it draws, held still through a step, a stroke, a
 * sweep and a lick; the eggs and the tongue only while they are drawn.
 * A mood is the pose it is in, so its box is that pose's.
 */
export function monotremeBounds(
  b: MonotremeBuild,
): readonly [number, number, number, number] {
  const pts: Vec[] = [];
  const base = { ...b, facing: "right" as const };
  for (const ph of [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
    pts.push(
      ...reach({
        ...base,
        stride: b.stride === 0 ? 0 : 1 + ph,
        swim: b.swim === 0 ? 0 : 1 + ph,
        sweep: b.sweep === 0 ? 0 : 1 + ph,
        feed: b.feed === 0 ? 0 : 1.5,
      }),
    );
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

/**
 * The parts not drawn now, each with when it shows: those the view
 * hides, and those drawn at other moments or not on this animal.
 */
function absentOf(b: MonotremeBuild): Record<string, string> {
  return unseenIn(
    VIEWED,
    b.view,
    VIEWS,
    (view) => drawnIn({ ...b, view }),
    momentAbsent(b),
  );
}

/** The parts drawn at other moments, or not on this animal, each with when it shows. */
function momentAbsent(b: MonotremeBuild): Record<string, string> {
  const out: Record<string, string> = {};
  const platypus = b.form === "platypus";
  const tucked = b.state.curl >= 0.98;
  if (tucked) {
    const why = platypus
      ? `curled round her eggs, the legs are tucked in under her, out of sight`
      : `rolled into a ball, the legs are tucked in under the spines`;
    for (const k of ["legs", "legsFar", "spur", "spurFar"]) {
      out[k] = `${why}: they show with mood "calm", or as "curl" goes below 1`;
    }
  }
  if (b.sex === "female") {
    out["spur"] =
      `a female ${b.form} has no spur: the male's is on the inside of each hind ankle, "sex": "male"`;
    out["spurFar"] = out["spur"];
  } else {
    out["eggs"] = `a male lays no eggs: give "sex": "female" and "lay"`;
    out["pouch"] = platypus
      ? `a platypus has no pouch`
      : `a male has no pouch: give "sex": "female" and "lay"`;
  }
  if (b.sex === "female") {
    if (b.lay <= 0 && !(platypus && b.state.curl > 0)) {
      out["eggs"] = platypus
        ? `no eggs yet: "lay" from 0 to 1 lays her two, or mood "incubating" curls her round them`
        : `no egg yet: "lay" from 0 to 1 lays it into her pouch`;
    } else if (!platypus && b.lay >= 1) {
      out["eggs"] =
        `her egg is in her pouch, out of sight: it shows as "lay" runs from 0 to 1`;
    }
    if (platypus) {
      out["pouch"] =
        `a platypus has no pouch: she curls round her eggs, mood "incubating"`;
    } else if (b.lay <= 0) {
      out["pouch"] =
        `the pouch shows when she lays her egg into it, "lay" from 0 to 1`;
    } else if (tucked) {
      out["pouch"] =
        `rolled into a ball, her belly and pouch are hidden: they show with mood "calm"`;
    }
  }
  if (cameraOfView(b) > 0.9) {
    const why = (part: string) =>
      `from above there is no near or far: both sides' ${part} are "${part}"; give "view": "side" to tell them apart`;
    out["legsFar"] = why("legs");
    out["spurFar"] = why("spur");
  }
  if (platypus) {
    out["spines"] = `a platypus has no spines: an echidna's, "form": "echidna"`;
    out["spinesFar"] = out["spines"];
    out["tongue"] =
      `the platypus's tongue stays in its bill: an echidna's reaches out, "form": "echidna" and "feed"`;
    out["snout"] = `a platypus's snout is its bill, "bill"`;
  } else {
    out["bill"] = `an echidna's snout is a narrow tube, "snout", not a bill`;
    out["web"] = `an echidna's feet are not webbed: its claws are for digging`;
    out["mouth"] =
      `an echidna's mouth is a small opening at the snout's tip, too small to draw: its tongue shows with "feed"`;
    if (b.feed === 0 || triangle(cycle(b.feed).phase) <= 0.01) {
      out["tongue"] =
        `the tongue shows as "feed" counts licks: give it a fraction past a whole number, as 0.3`;
    }
  }
  return out;
}

const cameraOfView = (b: MonotremeBuild): number => monotremeCamera(b.view).sin;

// ----- Props -------------------------------------------------------------------------

const DEFAULTS: Readonly<Record<MonotremeForm, MonotremeProportions>> = {
  platypus: {
    snout: 0.13,
    head: 0.08,
    tail: 0.25,
    girth: 0.17,
    legs: 0.13,
    spines: 0,
  },
  echidna: {
    snout: 0.17,
    head: 0.1,
    tail: 0.05,
    girth: 0.3,
    legs: 0.13,
    spines: 0.13,
  },
};

const proportions = z
  .object({
    snout: z.number().min(0.05).max(0.3).optional(),
    head: z.number().min(0.04).max(0.2).optional(),
    tail: z.number().min(0.02).max(0.4).optional(),
    girth: z.number().min(0.08).max(0.45).optional(),
    legs: z.number().min(0.06).max(0.3).optional(),
    spines: z.number().min(0.04).max(0.25).optional(),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(MONOTREME_FORMS).default("platypus"),
  sex: z.enum(["male", "female"]).default("male"),
  proportions,
  color: z.string().optional(),
  belly: z.string().optional(),
  billColor: z.string().optional(),
  spineColor: z.string().optional(),
  tipColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  raise: z.number().optional(),
  curl: z.number().optional(),
  stride: z.number().default(0),
  swim: z.number().default(0),
  sweep: z.number().default(0),
  feed: z.number().default(0),
  lay: z.number().default(0),
  view: z.enum(VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const COLOR: Readonly<Record<MonotremeForm, string>> = {
  platypus: "#6a4a33",
  echidna: "#4a3424",
};

function refuse(p: Props): void {
  const moods = MONOTREME_MOODS[p.form];
  const other = p.form === "platypus" ? "echidna" : "platypus";
  if (moods[p.mood] === undefined) {
    const all = Object.keys(moods);
    throw new RenderError(
      MONOTREME_MOODS[other][p.mood] !== undefined
        ? `${p.form === "platypus" ? "a platypus" : "an echidna"} has no mood "${p.mood}", ${other === "platypus" ? "a platypus" : "an echidna"}'s: its moods are ${all.join(", ")}`
        : `there is no mood "${p.mood}"${suggest(p.mood, all)}; ${p.form === "platypus" ? "a platypus" : "an echidna"}'s moods are ${all.join(", ")}`,
      "mood",
    );
  }
  const m = moods[p.mood]!;
  const water = m.water;
  if (p.mood === "incubating" && p.sex !== "female") {
    throw new RenderError(
      `"incubating" curls a female round her eggs, and a male lays none: give "sex": "female"`,
      "mood",
    );
  }
  if (p.lay !== 0 && p.sex !== "female") {
    throw new RenderError(
      `"lay" lays a female's eggs, and a male lays none: give "sex": "female", or leave "lay" out`,
      "lay",
    );
  }
  if (p.lay < 0 || p.lay > 1) {
    throw new RenderError(
      `"lay" runs from 0 (none laid) to 1 (laid), not ${p.lay}`,
      "lay",
    );
  }
  if (p.form === "echidna") {
    for (const k of ["swim", "sweep"] as const) {
      if (p[k] !== 0) {
        throw new RenderError(
          k === "swim"
            ? `"swim" rows a platypus's webbed forefeet, and an echidna's are not webbed: give "form": "platypus", or leave "swim" out`
            : `"sweep" swings a platypus's bill from side to side as it hunts underwater: give "form": "platypus", or leave "sweep" out`,
          k,
        );
      }
    }
  } else {
    if (p.feed !== 0) {
      throw new RenderError(
        `"feed" reaches an echidna's long tongue out after ants, and a platypus's stays in its bill: give "form": "echidna", or leave "feed" out`,
        "feed",
      );
    }
    if (p.proportions.spines !== undefined) {
      throw new RenderError(
        `"spines" sizes an echidna's spines, and a platypus has none: give "form": "echidna", or leave "spines" out`,
        "proportions",
      );
    }
    for (const k of ["swim", "sweep"] as const) {
      if (p[k] !== 0 && water === 0) {
        throw new RenderError(
          k === "swim"
            ? `"swim" counts strokes in the water: give "mood": "swimming"`
            : `"sweep" swings the bill from side to side as a platypus hunts underwater: give "mood": "swimming"`,
          k,
        );
      }
    }
  }
  const curl = p.curl ?? m.curl;
  if (p.stride !== 0 && (water > 0 || curl > 0)) {
    throw new RenderError(
      water > 0
        ? `"stride" counts steps on land, and it is swimming: give "swim" instead, or "mood": "calm"`
        : `"stride" counts steps, and a curled body does not walk: leave "stride" out, or give "curl": 0`,
      "stride",
    );
  }
  for (const k of ["stride", "swim", "sweep", "feed"] as const) {
    if (p[k] < 0) {
      throw new RenderError(`"${k}" counts from 0, not ${p[k]}`, k);
    }
  }
}

function buildOf(p: Props): MonotremeBuild {
  refuse(p);
  const m = MONOTREME_MOODS[p.form][p.mood]!;
  const d = DEFAULTS[p.form];
  const q = Object.fromEntries(
    Object.entries(d).map(([k, v]) => [
      k,
      (p.proportions as Record<string, number | undefined>)[k] ?? v,
    ]),
  ) as unknown as MonotremeProportions;
  const fur = named(p.color ?? COLOR[p.form], {});
  const platypus = p.form === "platypus";
  return {
    form: p.form,
    sex: p.sex,
    q,
    colors: {
      fur,
      belly: p.belly === undefined ? toned(fur, 0.18) : named(p.belly, {}),
      bill:
        p.billColor === undefined
          ? platypus
            ? "#6f6a6b"
            : "#8d929b"
          : named(p.billColor, {}),
      spines: p.spineColor === undefined ? "#e6dcc2" : named(p.spineColor, {}),
      tips: p.tipColor === undefined ? "#2a2420" : named(p.tipColor, {}),
      claws: platypus ? "#d8cdb6" : "#3a332d",
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: {
      raise: clamp(p.raise ?? m.raise),
      water: m.water,
      curl: clamp(p.curl ?? m.curl),
    },
    stride: p.stride,
    swim: p.swim,
    sweep: p.sweep,
    feed: p.feed,
    lay: p.lay,
    view: p.view,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): MonotremeBuild {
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
  const about = middle(monotremeBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(monotremeBounds(b)) },
  };
}

/** The build a species' props make, for its measures and tests. */
export function monotremeBuild(given: Record<string, unknown>): MonotremeBuild {
  return buildOf(props.parse(given));
}

export const Monotreme = component({
  describe:
    "A platypus or an echidna, the mammals that lay eggs, built from its parts, low on short sprawled legs. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: platypus (a broad flat bill of soft skin with rows of electroreceptors, nostrils near its tip, the eyes and ears in a groove behind it; webbed forefeet, the web reaching past the claws in the water and folded back on land, where it walks on its knuckles; a broad flat tail) or echidna (a narrow tube of a snout with electroreceptors at its tip, a long tongue, spines over its back and sides, heavy digging claws). sex: male (the default; a spur on the inside of each hind ankle, a platypus's venomous) or female. proportions, over the whole length: snout, head, tail, girth, legs, spines. color, belly, billColor, spineColor, tipColor. view: side (the default) or above. mood: a platypus's calm, alert, swimming (off the ground, the webs spread, the eyes shut) or incubating (a female curled round her eggs); an echidna's calm, alert or defensive (rolled into a ball); or drive raise and curl, 0 to 1. stride counts steps of its sprawling walk; swim counts strokes of a swimming platypus's forefeet, rowing by turns; sweep counts the side-to-side sweeps of a platypus's bill as it hunts; feed counts an echidna's licks, its tongue reaching far out; animate each from 0 to 3 for three. lay (a female's) runs from 0 to 1: a platypus lays her two eggs, an echidna hers into her pouch. facing: right or left. Anchors: nose, snout, eye, head, back, belly, tail, forefoot, hindfoot, spur. Keyed parts: bill, snout, head, body, tail, belly, electroreceptors, nostrils, eye, mouth, legs, legsFar, foot, web, claws, spur, spurFar, spines, spinesFar, tongue, pouch, eggs.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawMonotreme(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => monotremeAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => monotremeBounds(buildOf(p)),
});
