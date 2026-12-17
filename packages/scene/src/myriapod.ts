/**
 * Myriapod: a centipede or a millipede built from its parts, a long
 * chain of rings on many legs, seen from the side and a little above or
 * from straight above (notebooks/assets.md, "Myriapod").
 *
 * A centipede (Chilopoda) is flat, one pair of legs on each ring of its
 * trunk, each pair a little longer than the one before it so they do
 * not tread on each other; the legs of its first ring are its venom
 * claws, the forcipules, curved under the head, and the legs of its last
 * ring trail behind it, long, never walked on. A millipede (Diplopoda)
 * of the round-bodied orders is a cylinder of rings: the first behind
 * the head, the collum, has no legs; the next three one pair each; the
 * rest two pairs each, fused in pairs as diplosegments; the last few
 * none, and a pointed telson ends it.
 *
 * They walk the two ways many legs can: a centipede's steps run back
 * along its body, from the head to the tail (a retrograde wave), the
 * left legs half a step from the right; a millipede's run forward from
 * the tail to the head (a direct wave), the left and right legs
 * together, each foot on the ground most of the time. `crawl` counts
 * steps. A millipede coils into a flat spiral when threatened, head in
 * the middle, legs inside.
 */

import { isDark, lightnessOf, mirrored, silhouette, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { ellipse, group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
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
  capsule,
  cameraOf,
  depthOf,
  drawOrder,
  drawSegments,
  framed,
  norm3,
  project,
  scale3,
  sub3,
  surface,
  tonerOf,
  twoBone3,
} from "./tube.ts";

/** The body's length, head to tail, antennae and trailing legs aside. */
const LENGTH = 2;
const TOL = LENGTH / 1000;
const DARK = "#15110e";

// ----- The build --------------------------------------------------------------

export const MYRIAPOD_FORMS = ["centipede", "millipede"] as const;
export type MyriapodForm = (typeof MYRIAPOD_FORMS)[number];

export interface MyriapodState {
  /** The front of the body raised off the ground. */
  readonly raise: number;
  /** A centipede's venom claws spread open. */
  readonly open: number;
  /** A millipede coiled into a spiral. */
  readonly coil: number;
}

const REST: MyriapodState = { raise: 0, open: 0, coil: 0 };

export const MYRIAPOD_MOODS: Readonly<
  Record<MyriapodForm, Readonly<Record<string, MyriapodState>>>
> = {
  centipede: {
    calm: REST,
    alert: { ...REST, raise: 0.6, open: 0.3 },
    striking: { ...REST, raise: 0.8, open: 1 },
  },
  millipede: {
    calm: REST,
    alert: { ...REST, raise: 0.4 },
    coiled: { ...REST, coil: 1 },
  },
};

export interface MyriapodProportions {
  /** The body's width over its length. */
  readonly width: number;
  /** Its depth over its width. */
  readonly height: number;
  /** The head's length over the body's. */
  readonly head: number;
  /** An antenna's length over the body's. */
  readonly antennae: number;
  /** A walking leg's length over the body's width. */
  readonly legs: number;
  /** A centipede's trailing last legs, over the body's length. */
  readonly ultimate: number;
}

export interface MyriapodColors {
  readonly body: string;
  readonly legs: string;
  readonly antennae: string;
  readonly claws: string;
}

export interface MyriapodBuild {
  readonly form: MyriapodForm;
  /** A centipede's leg-bearing rings; a millipede's rings, the collum to the last. */
  readonly segments: number;
  /** A centipede's tergites, long and short by turns, or alike. */
  readonly tergites: "alternating" | "even";
  readonly q: MyriapodProportions;
  readonly colors: MyriapodColors;
  readonly outline?: string;
  readonly state: MyriapodState;
  readonly crawl: number;
  readonly view: (typeof VIEWS)[number];
  readonly facing: "right" | "left";
  readonly turn?: { squash: number; about: number; shift: number };
}

// ----- The plan ------------------------------------------------------------------

/** One ring of the body: where it lies along it, 0 the head's tip to 1 the tail's end. */
interface Ring {
  readonly s0: number;
  readonly s1: number;
  /** Its leg pairs: none, one or two. */
  readonly pairs: number;
  readonly part: "head" | "collum" | "body" | "telson";
}

interface Plan {
  readonly rings: Ring[];
  /** Half the body's width and depth at its widest. */
  readonly R: number;
  readonly D: number;
}

/** A millipede's last rings, without legs (judged from photographs). */
const LEGLESS = 2;

function planOf(b: MyriapodBuild): Plan {
  const R = (b.q.width * LENGTH) / 2;
  const D = R * b.q.height;
  const weights: { w: number; pairs: number; part: Ring["part"] }[] = [];
  const head = b.q.head;
  if (b.form === "centipede") {
    // The forcipular ring, short, then the leg-bearing rings, long and
    // short by turns on a stone centipede, the seventh and eighth both
    // long.
    weights.push({ w: 0.5, pairs: 0, part: "body" });
    for (let i = 0; i < b.segments; i++) {
      const n = i + 1;
      const long = n < 8 ? n % 2 === 1 : n % 2 === 0;
      const alt = b.tergites === "alternating" ? (long ? 1.25 : 0.75) : 1;
      weights.push({
        w: alt * (i === b.segments - 1 ? 0.8 : 1),
        pairs: 1,
        part: "body",
      });
    }
  } else {
    weights.push({ w: 1.2, pairs: 0, part: "collum" });
    for (let i = 1; i < b.segments; i++) {
      const pairs = i <= 3 ? 1 : i >= b.segments - LEGLESS ? 0 : 2;
      weights.push({ w: 1, pairs, part: "body" });
    }
    weights.push({ w: 1.1, pairs: 0, part: "telson" });
  }
  const total = weights.reduce((a, x) => a + x.w, 0);
  const rings: Ring[] = [{ s0: 0, s1: head, pairs: 0, part: "head" }];
  let s = head;
  for (const x of weights) {
    const len = ((1 - head) * x.w) / total;
    rings.push({ s0: s, s1: s + len, pairs: x.pairs, part: x.part });
    s += len;
  }
  return { rings, R, D };
}

/** The body's half width at s, over R. */
function widthAt(b: MyriapodBuild, pl: Plan, s: number): number {
  const head = pl.rings[0]!.s1;
  if (s <= head) {
    // A rounded front, the head a little narrower than the trunk.
    const u = s / head;
    const round = Math.sqrt(
      Math.max(0, 1 - libm.pow(1 - Math.min(1, u * 1.6), 2)),
    );
    return (b.form === "centipede" ? 0.92 : 0.86) * Math.max(0.12, round);
  }
  const ring = pl.rings.find((r) => s <= r.s1) ?? pl.rings.at(-1)!;
  const u = (s - ring.s0) / (ring.s1 - ring.s0);
  // Each ring a little narrower at its joint with the one before.
  const joint = 0.9 + 0.1 * smoothstep(u / 0.2);
  const t = (s - head) / (1 - head);
  if (b.form === "centipede") {
    const taper =
      lerp(0.85, 1, smoothstep(t / 0.15)) *
      lerp(1, 0.7, smoothstep((t - 0.8) / 0.2));
    return taper * joint;
  }
  if (ring.part === "telson") {
    // Pointed, projecting.
    return lerp(0.55, 0.06, u);
  }
  const taper = lerp(1, 0.6, smoothstep((t - 0.85) / 0.15));
  return (ring.part === "collum" ? 1.06 : 1) * taper * joint;
}

// ----- Motion -------------------------------------------------------------------------

/** How much of a step each foot is on the ground (judged; 0.8 a millipede's, as Ambe and others model it). */
const DUTY: Readonly<Record<MyriapodForm, number>> = {
  centipede: 0.5,
  millipede: 0.8,
};
/** How far behind (centipede) or ahead (millipede) each leg pair steps of the one in front, in steps (judged from films). */
const WAVE: Readonly<Record<MyriapodForm, number>> = {
  centipede: 0.17,
  millipede: 0.07,
};
/** Half a foot's reach along the body in a step, over the leg's length. */
const REACH: Readonly<Record<MyriapodForm, number>> = {
  centipede: 0.28,
  millipede: 0.14,
};

/** How far the body goes in a step, over a leg's length: what a planted foot slides back. */
const strideOf = (form: MyriapodForm): number => (2 * REACH[form]) / DUTY[form];

interface Leg {
  readonly key: string;
  /** 1 the animal's left, -1 its right. */
  readonly side: 1 | -1;
  readonly root: V3;
  readonly joint: V3;
  readonly foot: V3;
  readonly r: number;
  readonly ultimate: boolean;
  /** Whether the foot is off the ground, swinging forward. */
  readonly swinging: boolean;
}

interface Body {
  readonly st: Station[];
  readonly s: number[];
  readonly pl: Plan;
  readonly legs: Leg[];
  readonly carried: number;
}

/** A walking leg's length, by its pair from the front. */
function legLength(b: MyriapodBuild, pl: Plan, k: number, of: number): number {
  const base = b.q.legs * 2 * pl.R;
  // Each pair of a centipede's a little longer than the one before.
  return b.form === "centipede"
    ? base * lerp(0.85, 1.2, of <= 1 ? 0 : k / (of - 1))
    : base;
}

function bodyOf(b: MyriapodBuild): Body {
  const pl = planOf(b);
  const st0 = b.state;
  const coil = b.form === "millipede" ? st0.coil : 0;
  const s: number[] = [];
  const head = pl.rings[0]!;
  for (let i = 0; i <= 8; i++) {
    s.push((head.s1 * (1 - libm.cos((Math.PI * i) / 8))) / 2);
  }
  for (const ring of pl.rings.slice(1)) {
    for (const u of [0.15, 0.85, 1]) {
      s.push(lerp(ring.s0, ring.s1, u));
    }
  }
  const n = s.length;
  const rx = s.map((x) => widthAt(b, pl, x) * pl.R);
  const ry = rx.map((r) => r * b.q.height);
  const legLen = legLength(b, pl, 0, 1);
  // The body held up by its legs: a centipede's well clear of the
  // ground, a millipede's low between its short legs.
  const H = pl.D + (b.form === "centipede" ? 0.45 : 0.3) * legLen;
  // Coiling: an Archimedean spiral, head in the middle, each turn lying
  // against the last.
  const a = (2 * pl.R * 1.08) / (2 * Math.PI);
  const phi0 = 1.2 * Math.PI;
  const yaw = s.map(
    (x) => coil * (Math.sqrt(phi0 * phi0 + (2 * x * LENGTH) / a) - phi0),
  );
  const xy: [number, number][] = [[0, 0]];
  for (let i = 1; i < n; i++) {
    const ang = (yaw[i - 1]! + yaw[i]!) / 2;
    const ds = (s[i]! - s[i - 1]!) * LENGTH;
    const [px, py] = xy[i - 1]!;
    xy.push([px - ds * libm.cos(ang), py - ds * libm.sin(ang)]);
  }
  const front = 0.28;
  const zAt = (x: number): number =>
    H + st0.raise * (1 - coil) * 0.9 * legLen * smoothstep((front - x) / front);
  const mid = Math.round(n / 2);
  const [cx, cy] = coil > 0 ? centerOf(xy) : xy[mid]!;
  const { phase } = cycle(b.crawl);
  const carried = b.crawl === 0 ? 0 : strideOf(b.form) * legLen * phase;
  const pts: V3[] = xy.map(([x, y], i) => [
    x - cx + carried,
    y - cy,
    zAt(s[i]!),
  ]);
  const st = framed(pts, rx, ry, mid);
  const body = { st, s, pl, legs: [] as Leg[], carried };
  return { ...body, legs: legsOf(b, body, coil) };
}

function centerOf(xy: readonly [number, number][]): [number, number] {
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
}

function stationAt(body: Pick<Body, "s" | "st">, x: number): Station {
  let best = 0;
  for (let i = 1; i < body.s.length; i++) {
    if (Math.abs(body.s[i]! - x) < Math.abs(body.s[best]! - x)) {
      best = i;
    }
  }
  return body.st[best]!;
}

/**
 * The legs, a pair at each place along the body that carries them:
 * out from low on the flank, the knee up, the foot on the ground beside
 * the body. Walking, each foot slides back planted and swings forward
 * lifted, in a wave down the body.
 */
function legsOf(
  b: MyriapodBuild,
  body: Pick<Body, "s" | "st" | "pl">,
  coil: number,
): Leg[] {
  const { pl } = body;
  const places: number[] = [];
  for (const ring of pl.rings) {
    for (let k = 0; k < ring.pairs; k++) {
      places.push(
        lerp(ring.s0, ring.s1, ring.pairs === 1 ? 0.55 : 0.3 + 0.45 * k),
      );
    }
  }
  const out: Leg[] = [];
  const count = places.length;
  const { phase: c } = cycle(b.crawl);
  const duty = DUTY[b.form];
  const centipede = b.form === "centipede";
  for (const [k, at] of places.entries()) {
    const x = stationAt(body, at);
    const len = legLength(b, pl, k, count);
    const ahead = norm3([x.t[0], x.t[1], 0]);
    const r = (centipede ? 0.05 : 0.1) * len;
    for (const side of [1, -1] as const) {
      const root = surface(x, side * 100, 0.9);
      const outward = norm3([x.l[0] * side, x.l[1] * side, 0]);
      // Its place in the step: a centipede's legs step after the pair
      // in front (the wave runs back), the left half a step from the
      // right; a millipede's before it (the wave runs forward), the
      // pair together.
      const lag = centipede
        ? -WAVE.centipede * k + (side === 1 ? 0.5 : 0)
        : WAVE.millipede * k;
      const ph = ((((b.crawl === 0 ? 0 : c) + lag) % 1) + 1) % 1;
      const A = REACH[b.form] * len;
      let along: number;
      let lift = 0;
      if (ph < duty) {
        along = A * (1 - (2 * ph) / duty);
      } else {
        const q = (ph - duty) / (1 - duty);
        along = A * (-1 + 2 * smoothstep(q));
        lift = 0.3 * len * libm.sin(Math.PI * q);
      }
      // Coiled, the legs fold in under the body.
      const spread = (centipede ? 0.8 : 0.35) * len * (1 - coil);
      // A centipede's front legs reach forward and its hind legs back,
      // fanned along the body.
      const fan = centipede
        ? lerp(0.35, -0.45, count <= 1 ? 0 : k / (count - 1)) * len
        : 0;
      const target = add3(
        add3(
          [root[0], root[1], 0],
          scale3(outward, spread + 0.3 * pl.R * (1 - coil)),
        ),
        add3(scale3(ahead, (along + fan) * (1 - coil)), [
          0,
          0,
          lift * (1 - coil) + coil * pl.D,
        ]),
      );
      const pole = add3([0, 0, 0.5], outward);
      const { joint, end } = twoBone3(
        root,
        target,
        0.48 * len,
        0.62 * len,
        pole,
      );
      out.push({
        key: `leg${k}${side === 1 ? "L" : "R"}`,
        side,
        root,
        joint,
        foot: end,
        r,
        ultimate: false,
        swinging: lift > 0,
      });
    }
  }
  if (centipede) {
    // The last legs, long, held out behind and a little apart, off the
    // ground: not walked on.
    const x = stationAt(
      body,
      pl.rings.at(-1)!.s0 + 0.5 * (pl.rings.at(-1)!.s1 - pl.rings.at(-1)!.s0),
    );
    const len = b.q.ultimate * LENGTH;
    for (const side of [1, -1] as const) {
      const root = surface(x, side * 100, 0.9);
      const back = norm3([-x.t[0], -x.t[1], 0]);
      const outward = norm3([x.l[0] * side, x.l[1] * side, 0]);
      const dir = norm3(add3(scale3(back, 0.92), scale3(outward, 0.38)));
      const foot = add3(root, add3(scale3(dir, len), [0, 0, -0.5 * root[2]]));
      const joint = add3(
        root,
        add3(scale3(dir, 0.45 * len), [0, 0, 0.12 * len]),
      );
      out.push({
        key: `last${side === 1 ? "L" : "R"}`,
        side,
        root,
        joint,
        foot,
        r: 0.05 * legLength(b, pl, count - 1, count),
        ultimate: true,
        swinging: false,
      });
    }
  }
  return out;
}

// ----- The head --------------------------------------------------------------------

/** The antennae: from the front of the head, out and forward, a chain of short articles. */
function antennaeOf(b: MyriapodBuild, body: Body): V3[][] {
  const head = body.st[0]!;
  const back = stationAt(body, body.pl.rings[0]!.s1 * 0.3);
  const len = b.q.antennae * LENGTH;
  const coil = b.form === "millipede" ? b.state.coil : 0;
  const articles = b.form === "centipede" ? 18 : 7;
  const out: V3[][] = [];
  for (const side of [1, -1] as const) {
    const base = surface(back, side * 60, 0.85);
    const pts: V3[] = [base];
    const raise = 0.25 + 0.6 * b.state.raise;
    let dir = norm3(
      add3(
        add3(scale3(head.t, 1), scale3(head.l, side * 0.55)),
        scale3(head.u, raise),
      ),
    );
    const bend = norm3(add3(scale3(head.l, side * 0.4), scale3(head.u, -0.7)));
    // Folded back along the body when it coils.
    const fold = norm3(add3(scale3(head.t, -1), scale3(head.l, side * 0.6)));
    for (let i = 1; i <= articles; i++) {
      const d = norm3(add3(scale3(dir, 1 - coil), scale3(fold, coil)));
      pts.push(
        add3(pts[i - 1]!, scale3(d, (len * (1 - 0.6 * coil)) / articles)),
      );
      // Arching out and down toward the tip.
      dir = norm3(add3(dir, scale3(bend, 0.06)));
    }
    out.push(pts);
  }
  return out;
}

// ----- Drawing ---------------------------------------------------------------------

/** Degrees above the ground the side view looks from: low, so the far legs show below the body. */
const SIDE_ELEVATION = 10;

function myriapodCamera(view: (typeof VIEWS)[number]): Camera {
  if (view === "above") {
    return cameraOf(view);
  }
  const e = (SIDE_ELEVATION * Math.PI) / 180;
  return { cos: libm.cos(e), sin: libm.sin(e) };
}

type Tone = (color: string, k: number) => string;

function toneAt(cam: Camera, body: Body, p: V3): number {
  const ground = depthOf(cam, [0, 0, body.pl.D]);
  return clamp((depthOf(cam, p) - ground) / (0.1 * LENGTH), -1, 1);
}

/** A ring's back margin: a band across its rear, darker. */
function ringPieces(b: MyriapodBuild, ring: Ring, k: number): Piece[] {
  if (ring.part === "head" || ring.part === "telson") {
    return [];
  }
  const part = b.form === "centipede" ? "tergites" : "rings";
  const color = toned(b.colors.body, isDark(b.colors.body) ? 0.1 : -0.16);
  return [
    {
      part,
      id: `m${k}a`,
      color,
      at: [
        [0, -125],
        [0, 0],
        [1, 0],
        [1, -125],
      ],
    },
    {
      part,
      id: `m${k}b`,
      color,
      at: [
        [0, 0],
        [0, 125],
        [1, 125],
        [1, 0],
      ],
    },
  ];
}

function drawLeg(
  b: MyriapodBuild,
  cam: Camera,
  leg: Leg,
  tone: Tone,
  k: number,
): Element {
  const c = tone(b.colors.legs, k);
  const root = project(cam, leg.root);
  const joint = project(cam, leg.joint);
  const foot = project(cam, leg.foot);
  const parts: Element[] = [
    capsule(root, joint, leg.r, leg.r * 0.8, "femur", c, b.outline),
    capsule(joint, foot, leg.r * 0.8, leg.r * 0.4, "tibia", c, b.outline),
  ];
  if (lightnessOf(b.colors.legs) > 0.7) {
    // A pale leg's shaded side, a darker line down it, so it shows on a
    // light page as a round leg does.
    const shade = (a: Vec, z: Vec, r: number): Vec[] => {
      const d = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
      const n: Vec = [((z[1] - a[1]) / d) * r, (-(z[0] - a[0]) / d) * r];
      return [
        [a[0] + n[0], a[1] + n[1]],
        [z[0] + n[0], z[1] + n[1]],
      ];
    };
    parts.push(
      path(
        [
          ...P.polyline(shade(root, joint, -0.45 * leg.r)),
          ...P.polyline(shade(joint, foot, -0.35 * leg.r)),
        ],
        {
          key: "shade",
          color: toned(c, -0.3),
          width: 0.45 * leg.r,
          cap: "round",
        },
      ),
    );
  }
  return group({ key: leg.key }, parts);
}

function drawAntennae(
  b: MyriapodBuild,
  cam: Camera,
  ants: V3[][],
  tone: Tone,
  k: number,
  key = "antennae",
): Element {
  const w = (b.form === "centipede" ? 0.05 : 0.09) * 2 * planOf(b).R;
  const els = ants.map((pts, i) => {
    const c = tone(b.colors.antennae, k - (i === 0 && cam.sin < 0.9 ? 0.5 : 0));
    const flat = pts.map((p) => project(cam, p));
    // Beaded, article by article: a millipede's a little clubbed.
    const beads: Element[] = [];
    for (let j = 1; j < flat.length; j++) {
      const t = j / (flat.length - 1);
      const r =
        w * (b.form === "millipede" ? lerp(0.9, 1.25, t) : lerp(1, 0.6, t));
      beads.push(
        capsule(flat[j - 1]!, flat[j]!, r * 0.8, r, `a${j}`, c, b.outline),
      );
    }
    return group({ key: i === 0 ? "left" : "right" }, beads);
  });
  return group({ key }, els);
}

/** The eyes: a cluster of ocelli behind each antenna's base. */
function drawEyes(
  b: MyriapodBuild,
  cam: Camera,
  body: Body,
  side: 1 | -1,
): Element | null {
  const x = stationAt(body, body.pl.rings[0]!.s1 * 0.55);
  const facing = depthOf(cam, surface(x, side * 62)) - depthOf(cam, x.p);
  if (cam.sin < 0.9 && facing < 0) {
    return null;
  }
  const r = 0.07 * body.pl.R;
  const els: Element[] = [];
  for (let i = 0; i < 6; i++) {
    const p = surface(x, side * (52 + 9 * (i % 3)), 1.0);
    const q = add3(p, scale3(x.t, (Math.floor(i / 3) - 0.5) * 2.4 * r));
    const c = project(cam, q);
    els.push(ellipse(r, r, { key: `o${i}`, at: c, fill: DARK, stroke: null }));
  }
  return group({ key: side === 1 ? "eyesL" : "eyesR" }, els);
}

/** A centipede's venom claws, from under the head, curving forward and in to meet in front. */
function drawForcipules(
  b: MyriapodBuild,
  cam: Camera,
  body: Body,
  tone: Tone,
  k: number,
): Element {
  const x = stationAt(body, body.pl.rings[1]!.s1);
  const head = body.st[0]!;
  const len = 1.4 * body.pl.R;
  const open = b.state.open;
  const els: Element[] = [];
  for (const side of [1, -1] as const) {
    const root = surface(x, side * 112, 0.95);
    const pts: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const q = i / 8;
      // Forward, then in toward the midline; spread open, out.
      const a = ((lerp(30, -55, q) + open * 50) * Math.PI) / 180;
      const fwd = scale3(head.t, len * q * libm.cos(a * 0.6));
      const side3 = scale3(head.l, side * len * 0.6 * libm.sin(a) * q);
      pts.push(
        add3(root, add3(fwd, add3(side3, scale3(head.u, -0.15 * len * q)))),
      );
    }
    const flat = pts.map((p) => project(cam, p));
    const w = 0.18 * body.pl.R;
    els.push(
      group({ key: side === 1 ? "left" : "right" }, [
        path(P.smooth(flat.slice(0, 6)), {
          key: "base",
          color: tone(b.colors.legs, k),
          width: 2 * w,
          cap: "round",
        }),
        path(P.smooth(flat.slice(5)), {
          key: "fang",
          color: tone(b.colors.claws, k),
          width: 1.1 * w,
          cap: "round",
        }),
      ]),
    );
  }
  return group({ key: "forcipules" }, els);
}

function solve(b: MyriapodBuild) {
  const cam = myriapodCamera(b.view);
  const body = bodyOf(b);
  return { cam, body };
}

export function drawMyriapod(b: MyriapodBuild): Element[] {
  const { cam, body } = solve(b);
  const { st, s, pl } = body;
  const tone = tonerOf();
  const n = st.length;
  const items: Drawn[] = [];
  const R = Math.max(...st.map((x) => Math.max(x.rx, x.ry)));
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
      at: s[j]! * LENGTH,
      reach: 2.4 * R + (s[j + 1]! - s[j]!) * LENGTH,
    });
  }
  const { order, over } = drawOrder(items);
  const styles: SegmentStyle[] = [];
  for (let j = 0; j < n - 1; j++) {
    const mid = (s[j]! + s[j + 1]!) / 2;
    const k = pl.rings.findIndex((r) => mid <= r.s1);
    const ring = pl.rings[k]!;
    // The band at a ring's rear: its last segment.
    const rear =
      Math.abs(s[j + 1]! - ring.s1) < 1e-9 && Math.abs(s[j]! - ring.s1) > 1e-9;
    styles.push({
      part: ring.part,
      skin: b.colors.body,
      pieces: rear ? ringPieces(b, ring, k) : [],
      tone: toneAt(cam, body, st[j]!.p),
    });
  }
  const segs = drawSegments(cam, st, styles, order, over, tone, b.outline, {
    tol: TOL,
  });
  const above = cam.sin > 0.9;
  const legK = (leg: Leg) =>
    toneAt(cam, body, leg.root) + (leg.side === 1 && !above ? -0.5 : 0);
  const legsOn = (side: 1 | -1, last: boolean) =>
    body.legs
      .filter((l) => l.side === side && l.ultimate === last)
      .map((l) => drawLeg(b, cam, l, tone, legK(l)));
  const out: Element[] = [];
  const centipede = b.form === "centipede";
  const coiled = b.form === "millipede" && b.state.coil >= 0.98;
  const headK = toneAt(cam, body, st[3]!.p);
  const ants = antennaeOf(b, body);
  // From the side the far legs are drawn first and the near ones over
  // the body; from above, all of them under it.
  const farSide: (1 | -1)[] = above ? [1, -1] : [1];
  const nearSide: (1 | -1)[] = above ? [] : [-1];
  // From above both sides' legs are the legs, drawn under the body.
  const farKey = above ? "" : "Far";
  if (!coiled) {
    out.push(
      group(
        { key: `legs${farKey}` },
        farSide.flatMap((sd) => legsOn(sd, false)),
      ),
    );
  }
  if (centipede) {
    out.push(
      group(
        { key: `ultimateLegs${farKey}` },
        farSide.flatMap((sd) => legsOn(sd, true)),
      ),
    );
  }
  if (!above) {
    out.push(drawAntennae(b, cam, [ants[0]!], tone, headK, "antennaeFar"));
  }
  for (const j of order) {
    out.push(segs.get(j)!);
  }
  const eyes = ([1, -1] as const)
    .map((sd) => drawEyes(b, cam, body, sd))
    .filter((e): e is Element => e !== null);
  if (eyes.length > 0) {
    out.push(group({ key: "eyes" }, eyes));
  }
  if (centipede) {
    out.push(drawForcipules(b, cam, body, tone, headK));
  }
  if (nearSide.length > 0 && !coiled) {
    out.push(
      group(
        { key: "legs" },
        nearSide.flatMap((sd) => legsOn(sd, false)),
      ),
    );
  }
  if (centipede && nearSide.length > 0) {
    out.push(
      group(
        { key: "ultimateLegs" },
        nearSide.flatMap((sd) => legsOn(sd, true)),
      ),
    );
  }
  out.push(drawAntennae(b, cam, above ? ants : [ants[1]!], tone, headK));
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: "myriapod",
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

function turnedX(turn: NonNullable<MyriapodBuild["turn"]>, x: number): number {
  return (x - turn.about) * turn.squash + turn.about + turn.shift * turn.squash;
}

// ----- Anchors, measures and the box ---------------------------------------------------

export function myriapodAnchors(b: MyriapodBuild): Record<string, Vec> {
  const { cam, body } = solve(b);
  const { st, pl } = body;
  const mid = stationAt(body, 0.5);
  const headSt = stationAt(body, pl.rings[0]!.s1 * 0.5);
  const near = body.legs.filter(
    (l) => !l.ultimate && l.side === (cam.sin > 0.9 ? 1 : -1),
  );
  const leg = near[Math.floor(near.length / 2)];
  const ants = antennaeOf(b, body);
  const out: Record<string, Vec> = {
    head: project(cam, surface(headSt, 0)),
    eyes: project(cam, surface(stationAt(body, pl.rings[0]!.s1 * 0.55), -58)),
    antennae: project(cam, ants[1]!.at(-1)!),
    body: project(cam, surface(mid, 0)),
    tail: project(cam, st.at(-1)!.p),
  };
  if (leg !== undefined && !(b.form === "millipede" && b.state.coil >= 0.98)) {
    out["legs"] = project(cam, leg.joint);
  }
  if (b.form === "centipede") {
    out["forcipules"] = project(
      cam,
      surface(stationAt(body, pl.rings[0]!.s1 * 0.2), -150),
    );
    const last = body.legs.find((l) => l.ultimate && l.side === -1)!;
    out["ultimateLegs"] = project(cam, last.foot);
  } else {
    const collum = pl.rings[1]!;
    out["collum"] = project(
      cam,
      surface(stationAt(body, (collum.s0 + collum.s1) / 2), 0),
    );
    out["telson"] = project(cam, st.at(-1)!.p);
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

/** Which of the walking legs on a side (1 the left) are swinging, front to back. */
export function myriapodSwinging(
  b: MyriapodBuild,
  side: 1 | -1 = 1,
): boolean[] {
  return bodyOf(b)
    .legs.filter((l) => !l.ultimate && l.side === side)
    .map((l) => l.swinging);
}

/** What the drawing measures, as a species' proportions give them. */
export function myriapodMeasures(b: MyriapodBuild): Record<string, number> {
  const body = bodyOf({ ...b, crawl: 0, state: REST, view: "above" });
  const { st } = body;
  let length = 0;
  for (let i = 1; i < st.length; i++) {
    length += Math.hypot(...sub3(st[i]!.p, st[i - 1]!.p));
  }
  const width = 2 * Math.max(...st.map((x) => x.rx));
  const legs = body.legs.filter((l) => !l.ultimate).length;
  return { length, width: width / length, legs };
}

function reach(b: MyriapodBuild): Vec[] {
  const { cam, body } = solve(b);
  const pts: Vec[] = [];
  for (const x of body.st) {
    const c = project(cam, x.p);
    const R = Math.max(x.rx, x.ry);
    pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
  }
  for (const leg of body.legs) {
    for (const p of [leg.foot, leg.joint]) {
      const c = project(cam, p);
      pts.push([c[0] - leg.r, c[1] - leg.r], [c[0] + leg.r, c[1] + leg.r]);
    }
  }
  for (const a of antennaeOf(b, body)) {
    for (const p of a) {
      pts.push(project(cam, p));
    }
  }
  return pts;
}

/** The layout box: through a step and every mood, so it holds still as it walks or coils. */
export function myriapodBounds(
  b: MyriapodBuild,
): readonly [number, number, number, number] {
  const pts: Vec[] = [];
  const base = { ...b, facing: "right" as const };
  for (const state of [...Object.values(MYRIAPOD_MOODS[b.form]), b.state]) {
    for (const crawl of [0, 0.25, 0.5, 0.75, 0.97]) {
      pts.push(...reach({ ...base, state, crawl }));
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

function absentOf(b: MyriapodBuild): Record<string, string> {
  const out: Record<string, string> = {};
  if (b.form === "millipede" && b.state.coil >= 0.98) {
    out["legs"] =
      `the legs are inside the coil, out of sight: they show as "coil" goes below 1, or with mood "calm"`;
    out["legsFar"] = out["legs"];
  }
  if (myriapodCamera(b.view).sin > 0.9) {
    const near = (part: string) =>
      `from above there is no near or far: both sides' ${part} are "${part === "last legs" ? "ultimateLegs" : part}"; give "view": "side" to tell them apart`;
    out["legsFar"] = near("legs");
    out["ultimateLegsFar"] = near("last legs");
    out["antennaeFar"] = near("antennae");
  }
  return out;
}

// ----- Props -------------------------------------------------------------------------

const DEFAULTS: Readonly<Record<MyriapodForm, MyriapodProportions>> = {
  centipede: {
    width: 0.13,
    height: 0.35,
    head: 0.07,
    antennae: 0.4,
    legs: 1.6,
    ultimate: 0.3,
  },
  millipede: {
    width: 0.09,
    height: 1,
    head: 0.035,
    antennae: 0.12,
    legs: 0.85,
    ultimate: 0,
  },
};

const proportions = z
  .object({
    width: z.number().min(0.03).max(0.4).optional(),
    height: z.number().min(0.2).max(1.2).optional(),
    head: z.number().min(0.02).max(0.2).optional(),
    antennae: z.number().min(0.03).max(1.2).optional(),
    legs: z.number().min(0.3).max(4).optional(),
    ultimate: z.number().min(0.05).max(1).optional(),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(MYRIAPOD_FORMS).default("centipede"),
  segments: z.number().int().optional(),
  tergites: z.enum(["alternating", "even"]).optional(),
  proportions,
  color: z.string().optional(),
  legColor: z.string().optional(),
  antennaColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  raise: z.number().optional(),
  open: z.number().optional(),
  coil: z.number().optional(),
  crawl: z.number().default(0),
  view: z.enum(VIEWS).default("above"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const COLOR: Readonly<Record<MyriapodForm, string>> = {
  centipede: "#7a4a24",
  millipede: "#4a3c30",
};

function refuse(p: Props): void {
  const moods = MYRIAPOD_MOODS[p.form];
  if (moods[p.mood] === undefined) {
    const all = Object.keys(moods);
    const other =
      MYRIAPOD_MOODS[p.form === "centipede" ? "millipede" : "centipede"];
    throw new RenderError(
      other[p.mood] !== undefined
        ? `a ${p.form} has no mood "${p.mood}", a ${p.form === "centipede" ? "millipede" : "centipede"}'s: its moods are ${all.join(", ")}`
        : `there is no mood "${p.mood}"${suggest(p.mood, all)}; a ${p.form}'s moods are ${all.join(", ")}`,
      "mood",
    );
  }
  if (p.form === "millipede") {
    if (p.open !== undefined && p.open !== 0) {
      throw new RenderError(
        `"open" spreads a centipede's venom claws, and a millipede has none: give "form": "centipede", or leave "open" out`,
        "open",
      );
    }
    if (p.tergites !== undefined) {
      throw new RenderError(
        `"tergites" sets a centipede's back plates long and short by turns, and a millipede's rings are alike: give "form": "centipede", or leave "tergites" out`,
        "tergites",
      );
    }
    if (p.segments !== undefined && (p.segments < 20 || p.segments > 90)) {
      throw new RenderError(
        `"segments" counts a millipede's rings, from the collum to the last, and is drawn from 20 to 90, not ${p.segments}`,
        "segments",
      );
    }
    const coil = p.coil ?? moods[p.mood]!.coil;
    if (p.crawl !== 0 && coil > 0) {
      throw new RenderError(
        `"crawl" counts steps, and a coiling millipede does not walk: leave "crawl" out while it coils, or give "coil": 0`,
        "crawl",
      );
    }
  } else {
    if (p.coil !== undefined && p.coil !== 0) {
      throw new RenderError(
        `"coil" rolls a millipede into a spiral, and a centipede runs instead: give "form": "millipede", or leave "coil" out`,
        "coil",
      );
    }
    if (
      p.segments !== undefined &&
      (p.segments % 2 === 0 || p.segments < 15 || p.segments > 61)
    ) {
      throw new RenderError(
        `"segments" counts a centipede's leg pairs, always an odd number, drawn from 15 to 61, not ${p.segments}`,
        "segments",
      );
    }
  }
}

function buildOf(p: Props): MyriapodBuild {
  refuse(p);
  const m = MYRIAPOD_MOODS[p.form][p.mood]!;
  const d = DEFAULTS[p.form];
  const q = Object.fromEntries(
    Object.entries(d).map(([k, v]) => [
      k,
      (p.proportions as Record<string, number | undefined>)[k] ?? v,
    ]),
  ) as unknown as MyriapodProportions;
  const body = named(p.color ?? COLOR[p.form], {});
  const legs =
    p.legColor === undefined ? toned(body, 0.12) : named(p.legColor, {});
  return {
    form: p.form,
    segments: p.segments ?? (p.form === "centipede" ? 15 : 48),
    tergites: p.tergites ?? (p.form === "centipede" ? "alternating" : "even"),
    q,
    colors: {
      body,
      legs,
      antennae: p.antennaColor === undefined ? legs : named(p.antennaColor, {}),
      claws: mix(body, DARK, 0.55),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: {
      raise: clamp(p.raise ?? m.raise),
      open: clamp(p.open ?? m.open),
      coil: clamp(p.coil ?? m.coil),
    },
    crawl: p.crawl,
    view: p.view,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): MyriapodBuild {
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
  const about = middle(myriapodBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(myriapodBounds(b)) },
  };
}

/** The build a species' props make, for its measures and tests. */
export function myriapodBuild(given: Record<string, unknown>): MyriapodBuild {
  return buildOf(props.parse(given));
}

export const Myriapod = component({
  describe:
    "A centipede or a millipede, built from its parts: a long chain of rings on many legs. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: centipede (flat, one pair of legs a ring, each pair a little longer than the one before, the venom claws, the forcipules, curved under the head, the last legs trailing long behind) or millipede (a cylinder of rings: the collum behind the head without legs, the next three with one pair, the rest with two, the last few none, a pointed telson). segments: a centipede's leg pairs (odd, 15 to 61) or a millipede's rings (20 to 90). tergites (a centipede's): alternating (long and short by turns) or even. proportions: width (over the length), height (over the width), head and antennae (over the length), legs (over the width), ultimate (a centipede's last legs, over the length). color, legColor, antennaColor. view: above (the default) or side. mood: a centipede's calm, alert (the front raised, the claws a little open) or striking (raised, the claws spread); a millipede's calm, alert or coiled (a flat spiral, head in the middle, legs inside); or drive raise, open (a centipede's) and coil (a millipede's), 0 to 1, each winning over the mood. crawl counts steps: a centipede's wave of steps runs back along the body, the left legs half a step from the right; a millipede's runs forward from the tail, left and right together; animate it from 0 to 3 for three, moving the node as it goes. facing: right or left. Anchors: head, eyes, antennae, body, legs, tail, forcipules, ultimateLegs, collum, telson. Keyed parts: head, eyes, antennae, antennaeFar, body, tergites, rings, collum, telson, forcipules, legs, legsFar, ultimateLegs, ultimateLegsFar.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawMyriapod(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => myriapodAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => myriapodBounds(buildOf(p)),
});
