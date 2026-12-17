/**
 * Bivalve: clams, mussels and scallops, from one plan: a body
 * flattened from side to side between two valves, right and left,
 * joined along the hinge at the back by an elastic ligament that opens
 * them, closed by one or two adductor muscles that pull them shut. The
 * mantle lines each valve and lays it down at its edge; water comes in
 * over the gills, which both breathe and feed.
 *
 * - a clam burrows with its foot, which pushes into the sediment, swells
 *   at its tip to anchor, and pulls the shell down to it; it draws water
 *   through two siphons at its back;
 * - a mussel lives fixed to rock by its byssus, threads from a gland in
 *   its foot; its mantle opens at the back into an incurrent and an
 *   excurrent aperture;
 * - a scallop lies on its right valve with one large adductor; it swims
 *   by clapping its valves, and along the edge of its mantle has
 *   tentacles and rows of eyes.
 *
 * Each valve is its margin swept by the rule it grows by (shell.ts):
 * every earlier edge is the margin smaller and turned about the hinge,
 * so the valve's swell, its beak and its growth lines are one thing.
 * Gaping turns each valve about the hinge; the valves never change
 * shape.
 *
 * Seen in three dimensions: x forward (the animal's front), y to its
 * left, z up, the hinge at the top. Facing right shows the right valve,
 * facing left the left. Distances are the drawing's: the shell is 4
 * long. notebooks/assets.md says where each number comes from.
 */

import { INTERIOR, silhouette, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import type { Pointed } from "./points.ts";
import {
  drivePoint,
  driveSteps,
  keptPoints,
  lapPoint,
  lapSteps,
  lapValue,
  MOST_POINTS,
  pointAt,
  pointsOf,
} from "./points.ts";
import { turning } from "./posing.ts";
import type { Look, Valve, ValvePaint, ValveShape } from "./shell.ts";
import { drawValve, lookThrough, valveOf, valvePoint } from "./shell.ts";
import { ccw } from "./strand.ts";
import { suggest } from "./suggest.ts";
import type { V3 } from "./tube.ts";
import { add3, dot3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;

/** The shell's length. */
export const LENGTH = 4;

export const BIVALVE_FORMS = ["clam", "mussel", "scallop"] as const;
export type BivalveForm = (typeof BIVALVE_FORMS)[number];

export const BIVALVE_VIEWS = ["side", "above", "end"] as const;
export type BivalveView = (typeof BIVALVE_VIEWS)[number];

const CALLED: Readonly<Record<BivalveForm, string>> = {
  clam: "a clam",
  mussel: "a mussel",
  scallop: "a scallop",
};

/** How far the valves part at a gape of 1, degrees between them: judged. */
const GAPE: Readonly<Record<BivalveForm, number>> = {
  clam: 10,
  mussel: 11,
  scallop: 24,
};

// ----- Moods and counts -------------------------------------------------------------------

export interface BivalveState {
  /** How far the valves are open, 0 shut. */
  readonly gape: number;
  /** How far a clam's siphons or a mussel's apertures are out. */
  readonly siphons: number;
  /** How far the foot is out. */
  readonly foot: number;
}

export const BIVALVE_MOODS: Readonly<
  Record<BivalveForm, Readonly<Record<string, BivalveState>>>
> = {
  clam: {
    calm: { gape: 0.35, siphons: 0.8, foot: 0 },
    feeding: { gape: 0.5, siphons: 1, foot: 0 },
    digging: { gape: 0.5, siphons: 0.2, foot: 1 },
    closed: { gape: 0, siphons: 0, foot: 0 },
  },
  mussel: {
    calm: { gape: 0.4, siphons: 0.8, foot: 0 },
    feeding: { gape: 0.6, siphons: 1, foot: 0 },
    closed: { gape: 0, siphons: 0, foot: 0 },
  },
  scallop: {
    calm: { gape: 0.6, siphons: 0, foot: 0 },
    closed: { gape: 0, siphons: 0, foot: 0 },
  },
};

export type BivalveCount = "close" | "dig" | "swim";

export const COUNTS: Readonly<Record<BivalveForm, readonly BivalveCount[]>> = {
  clam: ["close", "dig"],
  mussel: ["close"],
  scallop: ["close", "swim"],
};

/** How far a swim's clap carries a scallop, and a dig pulls a clam down, over the length: judged. */
const SWIM_STRIDE = 0.35;
const DIG_STRIDE = 0.12;

/** A snap shut: fast closed, held, slowly open. */
export function snapAt(p: number): number {
  if (p <= 0) {
    return 0;
  }
  if (p < 0.12) {
    return smoothstep(p / 0.12);
  }
  if (p < 0.3) {
    return 1;
  }
  return 1 - smoothstep(clamp((p - 0.3) / 0.7));
}

/** A clap of a swimming scallop: shut in a fifth of the count, open over the rest. */
export function clapAt(p: number): number {
  if (p <= 0) {
    return 0;
  }
  return p < 0.2 ? smoothstep(p / 0.2) : 1 - smoothstep((p - 0.2) / 0.8);
}

/**
 * A dig, through one count: the foot probes down, its tip swells to
 * anchor, the shell is pulled down to it rocking, and the foot draws
 * in. Each 0 to 1: the foot's reach, its tip's swell, how far the
 * shell has been pulled.
 */
export function digAt(p: number): {
  reach: number;
  swell: number;
  pull: number;
} {
  return {
    reach:
      smoothstep(clamp(p / 0.35)) * (1 - smoothstep(clamp((p - 0.8) / 0.2))),
    swell:
      smoothstep(clamp((p - 0.3) / 0.15)) *
      (1 - smoothstep(clamp((p - 0.75) / 0.15))),
    pull: smoothstep(clamp((p - 0.45) / 0.35)),
  };
}

// ----- The build --------------------------------------------------------------------------

export interface BivalveColors {
  readonly shell: string;
  readonly inside: string;
  readonly stain: string;
  readonly body: string;
  readonly mantle: string;
  readonly siphon: string;
  readonly foot: string;
  readonly eye: string;
  readonly byssus: string;
  readonly ligament: string;
  readonly mark: string;
}

export type Section = "none" | "open";

export interface BivalveBuild {
  readonly form: BivalveForm;
  /** The right valve and the left. */
  readonly right: ValveShape;
  readonly left: ValveShape;
  readonly q: { readonly siphons: number; readonly foot: number };
  readonly eyes: number;
  readonly byssus: number;
  readonly rays: boolean;
  readonly colors: BivalveColors;
  readonly outline?: string;
  readonly state: BivalveState;
  readonly close: number;
  readonly dig: number;
  readonly swim: number;
  readonly view: BivalveView;
  readonly facing: "right" | "left";
  readonly section: Section;
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

function liveState(b: BivalveBuild): BivalveState & {
  reach: number;
  swell: number;
  pull: number;
  carried: number;
  lift: number;
} {
  const shut = Math.max(
    snapAt(cycle(b.close).phase),
    b.form === "scallop" ? clapAt(cycle(b.swim).phase) : 0,
  );
  const dig =
    b.form === "clam" && b.dig !== 0
      ? digAt(cycle(b.dig).phase)
      : { reach: 0, swell: 0, pull: 0 };
  const sp = cycle(b.swim).phase;
  const swimming = b.form === "scallop" && b.swim !== 0;
  return {
    gape:
      b.state.gape * (1 - shut) * (dig.reach > 0 ? lerp(1, 0.6, dig.pull) : 1),
    siphons: b.state.siphons * (1 - shut),
    foot: Math.max(b.state.foot, dig.reach),
    reach: dig.reach,
    swell: dig.swell,
    pull: dig.pull,
    carried: swimming
      ? SWIM_STRIDE * LENGTH * sp
      : b.form === "clam"
        ? DIG_STRIDE * LENGTH * dig.pull
        : 0,
    lift: swimming ? 0.25 * LENGTH * libm.sin(Math.PI * sp) : 0,
  };
}

// ----- Frames -----------------------------------------------------------------------------

/** The world as a view sees it: page right, page up, toward the viewer. */
function worldLook(b: BivalveBuild): Look {
  if (b.view === "above") {
    return b.facing === "left"
      ? { r: [-1, 0, 0], u: [0, -1, 0], v: [0, 0, 1] }
      : { r: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] };
  }
  if (b.view === "end") {
    const e = 12 * DEG;
    // From in front: the animal's left on the page's right.
    return {
      r: [0, 1, 0],
      u: [-libm.sin(e), 0, libm.cos(e)],
      v: [libm.cos(e), 0, libm.sin(e)],
    };
  }
  const e = (b.form === "scallop" ? 22 : 8) * DEG;
  const [c, s] = [libm.cos(e), libm.sin(e)];
  return b.facing === "left"
    ? { r: [-1, 0, 0], u: [0, -s, c], v: [0, c, s] }
    : { r: [1, 0, 0], u: [0, s, c], v: [0, -c, s] };
}

const page = (k: Look, p: V3): Vec => [dot3(p, k.r), dot3(p, k.u)];

/** A rotation about x by `a`. */
const aboutX = (p: V3, a: number): V3 => [
  p[0],
  p[1] * libm.cos(a) - p[2] * libm.sin(a),
  p[1] * libm.sin(a) + p[2] * libm.cos(a),
];
/** A rotation about y by `a`, x toward z. */
const aboutY = (p: V3, a: number): V3 => [
  p[0] * libm.cos(a) - p[2] * libm.sin(a),
  p[1],
  p[0] * libm.sin(a) + p[2] * libm.cos(a),
];

/** The shell's frame in the world: the valve frame (x forward, z to the hinge) turned as the animal lies, then placed. */
interface Pose {
  readonly put: (p: V3) => V3;
  /** The same for a direction. */
  readonly turn: (d: V3) => V3;
}

function poseOf(
  b: BivalveBuild,
  v: Valve,
  rock = 0,
  shift: V3 = [0, 0, 0],
): Pose {
  const L = LENGTH;
  // Centered on the margin's middle, its long axis level.
  const xs = v.margin.map((p) => p[0]);
  const zs = v.margin.map((p) => p[1]);
  const c: V3 = [
    ((Math.min(...xs) + Math.max(...xs)) / 2) * L,
    0,
    ((Math.min(...zs) + Math.max(...zs)) / 2) * L,
  ];
  const turn = (d: V3): V3 => {
    // Back from the hinge's level to the animal's long axis, then rocked.
    let q = aboutY(d, -v.tilt + rock);
    if (b.form === "scallop") {
      // A scallop lies on its right valve, its gape forward.
      q = [-q[2], -q[0], q[1]];
    }
    return q;
  };
  const centre = turn(c);
  return {
    put: (p) => add3(sub(turn(p), centre), shift),
    turn,
  };
}

const sub = (a: V3, c: V3): V3 => [a[0] - c[0], a[1] - c[1], a[2] - c[2]];

/** A valve's point in the world, gaped by `gape` radians between the valves. */
function valveWorld(
  pose: Pose,
  v: Valve,
  side: -1 | 1,
  gape: number,
  p: V3,
): V3 {
  return pose.put(scale3(aboutX(p, (side * gape) / 2), LENGTH));
}

function valvePaint(b: BivalveBuild, side: -1 | 1): ValvePaint {
  const s = b.colors.shell;
  return {
    shell: s,
    shade: toned(s, -0.09, 0.01),
    light: toned(s, b.form === "mussel" ? 0.14 : 0.07, -0.006),
    line: toned(s, b.form === "mussel" ? 0.12 : -0.18),
    rib: toned(s, 0.06),
    inside: side === -1 ? b.colors.inside : toned(b.colors.inside, -0.06),
    growth: b.form === "clam" ? 26 : b.form === "mussel" ? 11 : 8,
  };
}

// ----- Drawing ---------------------------------------------------------------------------

interface Drawn {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

const outlines = (ps: readonly Vec[][]): P.Path =>
  ps.flatMap((p) => P.polyline(ccw(p), true));
const lines = (ps: readonly Vec[][]): P.Path =>
  ps.flatMap((p) => P.polyline(p));

const ovalPts = (c: Vec, rx: number, ry: number, n = 18, turn = 0): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const [x, y] = [rx * libm.cos(t), ry * libm.sin(t)];
    return [
      c[0] + x * libm.cos(turn) - y * libm.sin(turn),
      c[1] + x * libm.sin(turn) + y * libm.cos(turn),
    ];
  });

/** A tube on the page along points, `r` wide at each, with a round end. */
function tubePts(q: readonly Vec[], r: readonly number[]): Vec[] {
  const n = q.length - 1;
  const left: Vec[] = [];
  const right: Vec[] = [];
  let way: Vec = [1, 0];
  for (let i = 0; i <= n; i++) {
    const a = q[Math.max(0, i - 1)]!;
    const c = q[Math.min(n, i + 1)]!;
    const d: Vec = [c[0] - a[0], c[1] - a[1]];
    const l = Math.hypot(d[0], d[1]);
    way = l < 1e-6 ? way : [d[0] / l, d[1] / l];
    left.push([q[i]![0] - way[1] * r[i]!, q[i]![1] + way[0] * r[i]!]);
    right.push([q[i]![0] + way[1] * r[i]!, q[i]![1] - way[0] * r[i]!]);
  }
  const end = q[n]!;
  const tip: Vec[] = Array.from({ length: 7 }, (_, j) => {
    const a =
      libm.atan2(way[1], way[0]) + Math.PI / 2 - (Math.PI * (j + 1)) / 8;
    return [end[0] + r[n]! * libm.cos(a), end[1] + r[n]! * libm.sin(a)];
  });
  return [...left, ...tip, ...right.toReversed()];
}

/** Where in the valve's own frame a share of its length and height falls: x from its back (0) to front (1), z from the hinge (0) down (1). */
function inValve(v: Valve, fx: number, fz: number): V3 {
  const xs = v.margin.map((p) => p[0]);
  const zs = v.margin.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const z0 = Math.min(...zs);
  return [lerp(x0, x1, fx), 0, lerp(0, z0, fz)];
}

function drawWhole(b: BivalveBuild): Drawn {
  const k = worldLook(b);
  const st = liveState(b);
  const L = LENGTH;
  const c = b.colors;
  const vr = valveOf(b.right);
  const vl = valveOf(b.left);
  const gape = st.gape * GAPE[b.form] * DEG;
  const rock =
    b.form === "clam"
      ? 8 * DEG * libm.sin(Math.PI * st.pull) * (st.reach > 0 ? 1 : 0)
      : 0;
  const shift: V3 =
    b.form === "clam"
      ? [st.carried * 0.4, 0, -st.carried]
      : [st.carried, 0, st.lift];
  const pose = poseOf(b, vr, rock, shift);
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const P2 = (p: V3): Vec => page(k, p);
  // Each valve as the camera sees it, through its frame in the world.
  const seen = (v: Valve, side: -1 | 1) => {
    const ax = norm3(pose.turn(aboutX([1, 0, 0], (side * gape) / 2)));
    const ay = norm3(pose.turn(aboutX([0, 1, 0], (side * gape) / 2)));
    const az = norm3(pose.turn(aboutX([0, 0, 1], (side * gape) / 2)));
    const lk = lookThrough(k, ax, ay, az);
    const round = (q: V3): V3 => [
      Math.round(q[0] * 1e4) / 1e4,
      Math.round(q[1] * 1e4) / 1e4,
      Math.round(q[2] * 1e4) / 1e4,
    ];
    const d = drawValve(
      v,
      { r: round(lk.r), u: round(lk.u), v: round(lk.v) },
      side,
      valvePaint(b, side),
    );
    const o = P2(pose.put([0, 0, 0]));
    const at = (p: Vec): Vec => [o[0] + p[0] * L, o[1] + p[1] * L];
    return { d, at };
  };
  const valveEls = (
    v: Valve,
    side: -1 | 1,
    name: string,
  ): { inside: Element[]; els: Element[]; depth: number } => {
    const { d, at } = seen(v, side);
    const map = (ps: readonly Vec[][]): Vec[][] => ps.map((p) => p.map(at));
    const paint = valvePaint(b, side);
    const outer = map(d.outer);
    const inner = map(d.inner);
    for (const p of [...outer, ...inner]) {
      pts.push(...p);
    }
    const els: Element[] = [];
    const inside: Element[] = [];
    if (inner.length > 0) {
      inside.push(
        path(outlines(inner), {
          fill: paint.inside,
          stroke: null,
        }),
      );
    }
    if (outer.length > 0) {
      els.push(
        path(outlines(outer), { key: name, fill: paint.shell, stroke: null }),
      );
      for (const step of d.shade) {
        els.push(
          path(outlines(map(step)), {
            fill: paint.shade,
            stroke: null,
            opacity: 0.25,
          }),
        );
      }
      if (b.rays) {
        // A scallop's mottle: rays of darker color out from the beak.
        els.push(
          path(outlines(map(d.ribs)), {
            key: "ribs",
            fill: toned(paint.shell, -0.14),
            stroke: null,
            opacity: 0.55,
          }),
        );
      } else if (d.ribs.length > 0) {
        els.push(
          path(outlines(map(d.ribs)), {
            key: "ribs",
            fill: paint.rib,
            stroke: null,
            opacity: 0.7,
          }),
        );
      }
      for (const step of d.light) {
        els.push(
          path(outlines(map(step)), {
            fill: paint.light,
            stroke: null,
            opacity: b.form === "mussel" ? 0.22 : 0.33,
          }),
        );
      }
      if (d.ears.length > 0) {
        els.push(
          path(outlines(map(d.ears)), {
            key: "ears",
            fill: toned(paint.shell, -0.03),
            stroke: null,
            opacity: 0.6,
          }),
        );
      }
      els.push(
        path(lines(map(d.growth)), {
          key: "growthLines",
          fill: null,
          stroke: paint.line,
          width: 0,
          pen: 0.006,
          opacity: 0.55,
        }),
      );
    }
    const margin = d.margin.map(at);
    els.push(
      path(P.polyline(margin, true), {
        key: "margin",
        fill: null,
        stroke: toned(paint.shell, -0.25),
        width: 0,
        pen: 0.008,
        opacity: 0.7,
      }),
    );
    const umbo = at(d.umbo);
    // The beak, the shell's first growth: the valve as seen within a
    // little of its tip, so it never reaches past the valve's edge.
    const r = 0.06 * L;
    const tip = outer
      .filter((o) =>
        o.some((q) => Math.hypot(q[0] - umbo[0], q[1] - umbo[1]) < r),
      )
      .map((o) =>
        o.map((q): Vec => {
          const dd = Math.hypot(q[0] - umbo[0], q[1] - umbo[1]);
          return dd <= r
            ? q
            : [
                umbo[0] + ((q[0] - umbo[0]) * r) / dd,
                umbo[1] + ((q[1] - umbo[1]) * r) / dd,
              ];
        }),
      );
    if (tip.length > 0) {
      els.push(
        path(outlines(tip), {
          key: "umbo",
          fill: toned(paint.shell, 0.1),
          stroke: null,
          opacity: 0.6,
        }),
      );
    }
    anchors[name] = at(onAt(d.margin, 0.5, d.umbo));
    anchors["umbo"] ??= umbo;
    return { inside, els: [group({ key: name }, els)], depth: d.depth };
  };
  const right = valveEls(vr, -1, "rightValve");
  const left = valveEls(vl, 1, "leftValve");
  const [far, near] = right.depth < left.depth ? [right, left] : [left, right];
  // The gape: the mantle's edges between the valves' margins.
  const gapeEls: Element[] = [];
  const marginW = (v: Valve, side: -1 | 1, u: number): V3 =>
    valveWorld(pose, v, side, gape, valvePoint(v, u, 1, side));
  if (gape > 0.2 * DEG) {
    const ventral: number[] = [];
    for (let i = 0; i <= 80; i++) {
      ventral.push(lerp(0.12, 0.88, i / 80));
    }
    const r = ventral.map((u) => P2(marginW(vr, -1, u)));
    const l = ventral.map((u) => P2(marginW(vl, 1, u)));
    gapeEls.push(
      path(P.polyline(ccw([...r, ...l.toReversed()]), true), {
        key: "mantle",
        fill: c.mantle,
        stroke: null,
      }),
    );
    anchors["mantle"] = [
      (r[40]![0] + l[40]![0]) / 2,
      (r[40]![1] + l[40]![1]) / 2,
    ];
    if (b.form === "scallop") {
      // Tentacles and eyes along both lobes of the mantle's edge.
      const ten: Vec[][] = [];
      const eyes: Vec[][] = [];
      const per = Math.max(1, Math.round(b.eyes / 2));
      for (const [v, side, other] of [
        [vr, -1, vl],
        [vl, 1, vr],
      ] as const) {
        for (let i = 0; i < 46; i++) {
          const u = lerp(0.14, 0.86, (i + 0.5) / 46);
          const a = marginW(v, side, u);
          const o = marginW(other, -side as -1 | 1, u);
          const inward = scale3(add3(o, scale3(a, -1)), 0.28);
          const p0 = P2(add3(a, inward));
          const p1 = P2(
            add3(a, scale3(inward, -0.2 + (0.5 * ((i * 7) % 3)) / 2)),
          );
          ten.push([p0, p1]);
        }
        for (let i = 0; i < per; i++) {
          const u = lerp(0.16, 0.84, (i + 0.5) / per);
          const a = marginW(v, side, u);
          const o = marginW(other, -side as -1 | 1, u);
          const e = P2(add3(a, scale3(add3(o, scale3(a, -1)), 0.32)));
          eyes.push(ovalPts(e, 0.016 * L, 0.016 * L, 10));
        }
      }
      gapeEls.push(
        path(lines(ten), {
          key: "tentacles",
          fill: null,
          stroke: toned(c.mantle, -0.12),
          width: 0,
          pen: 0.008,
          cap: "round",
        }),
      );
      gapeEls.push(
        path(outlines(eyes), { key: "eyes", fill: c.eye, stroke: null }),
      );
      anchors["eyes"] = eyes[Math.floor(eyes.length / 4)]![0]!;
    }
  }
  const soft: Element[] = [];
  const mid = (v: Valve, fx: number, fz: number): V3 =>
    pose.put(scale3(inValve(v, fx, fz), L));
  if (b.form === "clam") {
    // Two siphons at the back, joined at their base.
    const out = st.siphons;
    if (out > 0.02) {
      const root = mid(vr, 0.04, 0.62);
      const dir = norm3(pose.turn([-1, 0, 0.55]));
      const len = b.q.siphons * L * out;
      for (const [key, up, r] of [
        ["incurrentSiphon", -0.06, 0.055],
        ["excurrentSiphon", 0.07, 0.045],
      ] as const) {
        const q: Vec[] = [];
        const rr: number[] = [];
        for (let i = 0; i <= 10; i++) {
          const t = i / 10;
          q.push(
            P2(
              add3(
                add3(root, scale3(pose.turn([0, 0, 1]), up * L)),
                scale3(dir, len * t),
              ),
            ),
          );
          rr.push(r * L * lerp(1, 0.85, t));
        }
        const shape = tubePts(q, rr);
        pts.push(...shape);
        soft.push(
          group({ key }, [
            path(P.smooth(ccw(shape), true), { fill: c.siphon, stroke: null }),
            path(
              P.polyline(
                ovalPts(q.at(-1)!, rr.at(-1)! * 0.7, rr.at(-1)! * 0.5),
                true,
              ),
              { fill: toned(c.siphon, -0.25), stroke: null },
            ),
          ]),
        );
        anchors[key] = q.at(-1)!;
      }
    }
  }
  if ((b.form === "clam" || b.form === "mussel") && st.foot > 0.02) {
    // The foot, out at the front under the beak: a blade that swells at its tip to anchor.
    const root = mid(vr, b.form === "clam" ? 0.78 : 0.75, 0.78);
    const dir = norm3(pose.turn([0.55, 0, -1]));
    const len = b.q.foot * L * st.foot;
    const q: Vec[] = [];
    const rr: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      q.push(P2(add3(root, scale3(dir, len * t))));
      rr.push(
        L *
          (0.07 * (1 - 0.5 * t) +
            0.06 * st.swell * smoothstep(clamp((t - 0.6) / 0.4))),
      );
    }
    const shape = tubePts(q, rr);
    pts.push(...shape);
    soft.push(
      path(P.smooth(ccw(shape), true), {
        key: "foot",
        fill: c.foot,
        stroke: null,
      }),
    );
    anchors["foot"] = q.at(-1)!;
  }
  if (b.form === "mussel") {
    // The byssus: threads from the foot's groove fanned out to the rock.
    const root = mid(vr, 0.62, 0.92);
    const threads: Vec[][] = [];
    const plaques: Vec[][] = [];
    for (let i = 0; i < b.byssus; i++) {
      const t = (i + 0.5) / b.byssus;
      const end = add3(
        root,
        pose.turn([
          lerp(-0.55, 0.45, t) * L * 0.35,
          lerp(-0.1, 0.1, t) * L,
          -0.22 * L - 0.04 * L * libm.sin(i * 2.3),
        ]),
      );
      const q: Vec[] = Array.from({ length: 8 }, (_, j) => {
        const s = j / 7;
        const p = add3(scale3(root, 1 - s), scale3(end, s));
        return P2(add3(p, [0, 0, 0.03 * L * libm.sin(Math.PI * s)]));
      });
      threads.push(q);
      plaques.push(ovalPts(q.at(-1)!, 0.018 * L, 0.009 * L, 10));
      pts.push(...q);
    }
    soft.push(
      group({ key: "byssus" }, [
        path(lines(threads), {
          fill: null,
          stroke: c.byssus,
          width: 0,
          pen: 0.01,
          cap: "round",
        }),
        path(outlines(plaques), { fill: c.byssus, stroke: null }),
      ]),
    );
    anchors["byssus"] = threads[Math.floor(threads.length / 2)]![4]!;
    // At the back, the mantle's two apertures in the gape: the incurrent
    // fringed, the excurrent smooth above it.
    if (gape > 0.2 * DEG && st.siphons > 0.02) {
      const fr: Vec[][] = [];
      const ex: Vec[][] = [];
      for (let i = 0; i < 16; i++) {
        const u = lerp(0.62, 0.8, i / 15);
        const a = marginW(vr, -1, u);
        const o = marginW(vl, 1, u);
        const m = scale3(add3(a, o), 0.5);
        const outward = scale3(
          norm3(sub(m, pose.put([0, 0, -0.3 * L]))),
          0.04 * L * st.siphons,
        );
        fr.push([P2(m), P2(add3(m, outward))]);
      }
      const ex0 = scale3(
        add3(marginW(vr, -1, 0.85), marginW(vl, 1, 0.85)),
        0.5,
      );
      ex.push(ovalPts(P2(ex0), 0.04 * L * st.siphons + 0.01, 0.02 * L, 14));
      soft.push(
        path(lines(fr), {
          key: "incurrentSiphon",
          fill: null,
          stroke: toned(c.mantle, -0.3),
          width: 0,
          pen: 0.012,
          cap: "round",
        }),
      );
      soft.push(
        path(outlines(ex), {
          key: "excurrentSiphon",
          fill: toned(c.mantle, -0.35),
          stroke: null,
        }),
      );
      anchors["incurrentSiphon"] = fr[8]![1]!;
      anchors["excurrentSiphon"] = P2(ex0);
    }
  }
  // The hinge along the top, where the valves' margins meet behind
  // the beak, and the ligament on it.
  const hingeLen = b.form === "mussel" ? 0.4 : b.form === "scallop" ? 0 : 0.3;
  const dorsal = (u: number): Vec => {
    const r = marginW(vr, -1, u);
    const l = marginW(vl, 1, u);
    return P2(scale3(add3(r, l), 0.5));
  };
  const hinge: Vec[] = [];
  if (b.form === "scallop") {
    // A scallop's hinge runs straight across its ears.
    const ends = [0, 1].map((side) => {
      let best = 0;
      vr.margin.forEach((p, i) => {
        if (
          Math.abs(p[1]) < 0.01 &&
          (side === 0 ? p[0] > vr.margin[best]![0] : p[0] < vr.margin[best]![0])
        ) {
          best = i;
        }
      });
      return best / vr.margin.length;
    });
    for (let i = 0; i <= 12; i++) {
      hinge.push(
        P2(
          pose.put([
            lerp(
              vr.margin[Math.round(ends[1]! * vr.margin.length)]![0],
              vr.margin[Math.round(ends[0]! * vr.margin.length)]![0],
              i / 12,
            ) * L,
            0,
            0,
          ]),
        ),
      );
    }
  } else {
    // Back from the beak along the dorsal margin, to `hingeLen` behind it.
    for (let i = 0; i <= 24; i++) {
      const u = 1 - (i / 24) * 0.3;
      if (
        vr.margin[Math.floor(u * vr.margin.length) % vr.margin.length]![0] >=
        -hingeLen
      ) {
        hinge.push(dorsal(u % 1));
      }
    }
  }
  const lig: Vec[] =
    b.form === "scallop"
      ? hinge.slice(5, 8)
      : hinge.slice(0, Math.max(2, hinge.length - 1));
  const top: Element[] = [
    path(P.polyline(hinge), {
      key: "hinge",
      fill: null,
      stroke: toned(c.shell, -0.3),
      width: 0,
      pen: 0.012,
      cap: "round",
    }),
    path(P.polyline(lig), {
      key: "ligament",
      fill: null,
      stroke: c.ligament,
      width: 0,
      pen: b.view === "above" ? 0.05 : 0.025,
      cap: "round",
    }),
  ];
  anchors["hinge"] = hinge[Math.floor(hinge.length / 2)]!;
  anchors["ligament"] = lig[Math.floor(lig.length / 2)]!;
  // Behind the valves what lies behind them, in front what is in front.
  const behind = soft.filter((e) => e.key === "byssus");
  const before = soft.filter((e) => !behind.includes(e));
  // The inside of a valve shows only where the valves part, past the
  // other's margin: closed, there is none to see, and the near valve's
  // lies under the far one.
  const inside =
    gape > 0.2 * DEG
      ? [group({ key: "inside" }, [...near.inside, ...far.inside])]
      : [];
  return {
    els: [
      ...behind,
      ...inside,
      ...far.els,
      ...gapeEls,
      ...(b.view === "end" ? [] : before),
      ...near.els,
      ...(b.view === "end" ? before : []),
      ...top,
    ],
    pts,
    anchors,
  };
}

/** The point of a page outline at share `t` of its points, toward `toward` by a third: a place inside it. */
function onAt(margin: readonly Vec[], t: number, toward: Vec): Vec {
  const m = margin[Math.floor(t * margin.length) % margin.length]!;
  return [lerp(m[0], toward[0], 0.45), lerp(m[1], toward[1], 0.45)];
}

// ----- Opened ------------------------------------------------------------------------------

/**
 * The animal in its left valve, the right valve and the right lobe of
 * the mantle lifted away, seen from its right: the inside of the valve,
 * its muscle scars under the muscles, the gills, palps, foot and
 * visceral mass, the heart under the hinge.
 */
function drawOpen(b: BivalveBuild): Drawn {
  const vl = valveOf(b.left);
  const L = LENGTH;
  const c = b.colors;
  const flip = b.facing === "left" ? -1 : 1;
  const tilt = vl.tilt;
  const xs = vl.margin.map((p) => p[0]);
  const zs = vl.margin.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  // A scallop opened lies hinge up, as a clam is drawn.
  const at = (p: Vec): Vec => {
    const [x, zz] = [p[0] - cx, p[1] - cz];
    const [x2, z2] = [
      x * libm.cos(tilt) + zz * libm.sin(tilt),
      -x * libm.sin(tilt) + zz * libm.cos(tilt),
    ];
    return [flip * x2 * L, z2 * L];
  };
  // Places in the valve as drawn: across it from its back (0) to its
  // front (1), down it from its top (0) to its bottom (1).
  const shown = vl.margin.map(at);
  const sx = shown.map((p) => p[0] * flip);
  const sz = shown.map((p) => p[1]);
  const [bx0, bx1, bz0, bz1] = [
    Math.min(...sx),
    Math.max(...sx),
    Math.min(...sz),
    Math.max(...sz),
  ];
  const H = -Math.min(...zs);
  // The valve's width and height as drawn, for sizes given as shares of them.
  const [BW, BH] = [bx1 - bx0, bz1 - bz0];
  // A place that falls outside the valve, or within a margin's width of
  // its edge, as a narrow beak's corner does, is drawn in toward the
  // middle until it is inside.
  const mid: Vec = [flip * lerp(bx0, bx1, 0.5), lerp(bz1, bz0, 0.5)];
  const pad = 0.1 * H * L;
  const within = (q: Vec): boolean => {
    let inside = false;
    let near = Infinity;
    for (let i = 0, j = shown.length - 1; i < shown.length; j = i++) {
      const [a, bb] = [shown[i]!, shown[j]!];
      if (
        a[1] > q[1] !== bb[1] > q[1] &&
        q[0] < ((bb[0] - a[0]) * (q[1] - a[1])) / (bb[1] - a[1]) + a[0]
      ) {
        inside = !inside;
      }
      const [ex, ez] = [bb[0] - a[0], bb[1] - a[1]];
      const t = clamp(
        ((q[0] - a[0]) * ex + (q[1] - a[1]) * ez) / (ex * ex + ez * ez || 1),
      );
      near = Math.min(
        near,
        Math.hypot(q[0] - a[0] - t * ex, q[1] - a[1] - t * ez),
      );
    }
    return inside && near >= pad;
  };
  const V = (fx: number, fz: number): Vec => {
    const q: Vec = [flip * lerp(bx0, bx1, fx), lerp(bz1, bz0, fz)];
    for (let i = 0; i <= 20; i++) {
      const r: Vec = [lerp(q[0], mid[0], i / 20), lerp(q[1], mid[1], i / 20)];
      if (within(r)) {
        return r;
      }
    }
    return mid;
  };
  const pts: Vec[] = [];
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const margin = vl.margin.map(at);
  pts.push(...margin);
  const centre: Vec = V(0.5, 0.5);
  const shrink = (ps: readonly Vec[], f: number, o: Vec = centre): Vec[] =>
    ps.map((p) => [lerp(o[0], p[0], f), lerp(o[1], p[1], f)]);
  els.push(
    path(P.polyline(ccw(margin), true), {
      key: "leftValve",
      fill: c.shell,
      stroke: null,
    }),
  );
  els.push(
    path(P.polyline(ccw(shrink(margin, 0.975)), true), {
      key: "inside",
      fill: c.inside,
      stroke: null,
    }),
  );
  anchors["leftValve"] = margin[Math.floor(margin.length / 2)]!;
  anchors["inside"] = V(0.3, 0.75);
  if (c.stain !== c.inside) {
    // A stain inside near the beak, as a quahog's violet.
    const at2 = V(0.46, 0.2);
    els.push(
      path(
        P.smooth(
          ccw(ovalPts(at2, 0.08 * BW, 0.05 * BH, 28, flip * -0.3)),
          true,
        ),
        { key: "stain", fill: c.stain, stroke: null, opacity: 0.75 },
      ),
    );
    anchors["stain"] = at2;
  }
  // The mantle's edge, laid along the margin, and its pallial line.
  const mantle = shrink(margin, 0.9);
  const lobe: Vec[] = [];
  for (let i = 0; i < margin.length; i++) {
    const u = i / margin.length;
    if (u > 0.1 && u < 0.9) {
      lobe.push(mantle[i]!);
    }
  }
  els.push(
    path(P.smooth(lobe), {
      key: "mantle",
      fill: null,
      stroke: c.mantle,
      width: 0,
      pen: 0.05 * L * (b.form === "scallop" ? 1.2 : 1),
      cap: "round",
      opacity: 0.9,
    }),
  );
  anchors["mantle"] = lobe[Math.floor(lobe.length / 2)]!;
  if (b.form !== "scallop") {
    // The pallial line, where the mantle holds to the valve, a sinus at
    // the back where a clam's siphons draw in.
    const line: Vec[] = [];
    for (let i = 0; i < margin.length; i++) {
      const u = i / margin.length;
      if (u > 0.14 && u < 0.86) {
        let f = 0.84;
        if (b.form === "clam") {
          f -= 0.12 * libm.exp(-libm.pow((u - 0.72) / 0.05, 2));
        }
        line.push([
          lerp(centre[0], margin[i]![0], f),
          lerp(centre[1], margin[i]![1], f),
        ]);
      }
    }
    els.push(
      path(P.smooth(line), {
        key: "pallialLine",
        fill: null,
        stroke: toned(c.inside, -0.18),
        width: 0,
        pen: 0.012,
      }),
    );
    anchors["pallialLine"] = line[Math.floor(line.length * 0.4)]!;
  }
  const blob = (
    key: string,
    pts2: Vec[],
    fill: string,
    extra: Record<string, unknown> = {},
  ): void => {
    els.push(
      path(P.smooth(ccw(pts2), true), { key, fill, stroke: null, ...extra }),
    );
  };
  const s = L;
  // The visceral mass with the gonad and digestive gland, and the foot below it.
  if (b.form === "scallop") {
    const add = V(0.42, 0.5);
    blob(
      "gills",
      [...ovalPts(V(0.45, 0.58), 0.34 * s, 0.3 * H * s, 36)]
        .filter((p, i) => i > 4 && i < 32)
        .concat([V(0.45, 0.58)]),
      "#c8a888",
    );
    blob(
      "gonad",
      ovalPts(V(0.62, 0.42), 0.12 * s, 0.16 * H * s, 24, 0.5),
      "#e07a3a",
    );
    blob("adductor", ovalPts(add, 0.15 * s, 0.17 * H * s, 28), "#efe6d6");
    blob(
      "catchMuscle",
      ovalPts([add[0] - flip * 0.12 * s, add[1]], 0.05 * s, 0.13 * H * s, 18),
      "#d9cdb8",
    );
    blob(
      "digestiveGland",
      ovalPts(V(0.66, 0.2), 0.08 * s, 0.07 * s, 18),
      "#5a4030",
    );
    blob("foot", ovalPts(V(0.7, 0.3), 0.05 * s, 0.02 * s, 14, 0.6), c.foot);
    blob(
      "labialPalps",
      ovalPts(V(0.72, 0.2), 0.05 * s, 0.025 * s, 14, -0.3),
      toned(c.body, -0.05),
    );
    blob("heart", ovalPts(V(0.4, 0.16), 0.04 * s, 0.03 * s, 14), "#c0303a");
    anchors["adductor"] = add;
    anchors["catchMuscle"] = [add[0] - flip * 0.12 * s, add[1]];
    anchors["gills"] = V(0.25, 0.75);
    anchors["gonad"] = V(0.62, 0.42);
    anchors["digestiveGland"] = V(0.66, 0.2);
    anchors["foot"] = V(0.7, 0.3);
    anchors["labialPalps"] = V(0.72, 0.2);
    anchors["heart"] = V(0.4, 0.16);
    // The eyes along the mantle's edge.
    const eyes: Vec[][] = [];
    const n = b.eyes;
    for (let i = 0; i < Math.round(n / 2); i++) {
      const p =
        lobe[Math.floor(((i + 0.5) / Math.round(n / 2)) * lobe.length)]!;
      eyes.push(ovalPts(p, 0.016 * s, 0.016 * s, 10));
    }
    els.push(path(outlines(eyes), { key: "eyes", fill: c.eye, stroke: null }));
    anchors["eyes"] = eyes[Math.floor(eyes.length / 3)]![0]!;
  } else {
    const mussel = b.form === "mussel";
    const front = mussel ? 0.86 : 0.85;
    const back = mussel ? 0.16 : 0.16;
    // Gills: two curtains of filaments along the back and under the body.
    const gill: Vec[] = [];
    // A clam's is a long leaf over the lower body, nearest the viewer,
    // from the palps at its front back to the siphons; a mussel's run
    // its length under the body.
    const g0 = mussel ? 0.12 : 0.2;
    const g1 = mussel ? 0.62 : 0.72;
    const gz = mussel ? 0 : 0.06;
    // How far the curtain's upper edge sags with the lower: a clam's is
    // a broad leaf, its top edge nearly straight under the body.
    const sag = mussel ? 0.12 : 0.04;
    for (let i = 0; i <= 20; i++) {
      gill.push(
        V(
          lerp(g0, g1, i / 20),
          gz + lerp(0.5, 0.66, libm.sin((Math.PI * i) / 20)),
        ),
      );
    }
    for (let i = 20; i >= 0; i--) {
      gill.push(
        V(
          lerp(g0 + 0.06, g1 - 0.02, i / 20),
          gz + lerp(0.38, 0.38 + sag, libm.sin((Math.PI * i) / 20)),
        ),
      );
    }
    const fil: Vec[][] = [];
    for (let i = 0; i <= 26; i++) {
      const f = lerp(g0 + 0.03, g1 - 0.02, i / 26);
      const arc = libm.sin(Math.PI * ((f - g0) / (g1 - g0)));
      fil.push([
        V(f, gz + lerp(0.4, 0.4 + (sag * 5) / 6, arc)),
        V(f - 0.01, gz + lerp(0.5, 0.65, arc)),
      ]);
    }
    const gills = group({ key: "gills" }, [
      path(P.smooth(ccw(gill), true), { fill: "#c79a7a", stroke: null }),
      path(lines(fil), {
        fill: null,
        stroke: "#9a6a50",
        width: 0,
        pen: 0.006,
      }),
    ]);
    if (mussel) {
      els.push(gills);
    }
    anchors["gills"] = mussel ? V(0.4, 0.55) : V(0.4, 0.6);
    // The visceral mass, and the foot below it.
    const vm = V(mussel ? 0.62 : 0.58, mussel ? 0.3 : 0.4);
    blob(
      "visceralMass",
      ovalPts(
        vm,
        mussel ? 0.2 * s : 0.15 * BW,
        mussel ? 0.12 * H * s : 0.15 * BH,
        28,
        mussel ? -0.25 : 0,
      ),
      mussel ? "#d98a40" : "#d9b48a",
    );
    anchors["visceralMass"] = vm;
    // A clam's foot below and ahead of it, a hatchet down to the margin.
    const footAt = V(mussel ? 0.7 : 0.72, mussel ? 0.62 : 0.74);
    blob(
      "foot",
      ovalPts(
        footAt,
        mussel ? 0.1 * s : 0.13 * BW,
        mussel ? 0.035 * s : 0.07 * BH,
        24,
        flip * (mussel ? 0.5 : 0.35),
      ),
      c.foot,
    );
    anchors["foot"] = mussel ? footAt : V(0.76, 0.78);
    if (!mussel) {
      els.push(gills);
    }
    if (mussel) {
      const by = V(0.62, 0.7);
      // From the gland in the foot out past the ventral margin.
      const end = bz0 - 0.08 * L;
      const th: Vec[][] = Array.from({ length: 6 }, (_, i) => [
        by,
        [by[0] + flip * lerp(-0.3, 0.2, i / 5) * s * 0.4, end],
      ]);
      els.push(
        path(lines(th), {
          key: "byssus",
          fill: null,
          stroke: c.byssus,
          width: 0,
          pen: 0.01,
          cap: "round",
        }),
      );
      pts.push(...th.map((t) => t[1]!));
      anchors["byssus"] = [by[0], lerp(by[1], end, 0.5)];
    }
    // The adductors, front and back: a mussel's front one small.
    // A clam's in the corners under the hinge, each near its end.
    const fa = V(front, mussel ? 0.12 : 0.32);
    const pa = V(back + (mussel ? 0.04 : -0.01), mussel ? 0.3 : 0.3);
    blob(
      "anteriorAdductor",
      ovalPts(
        fa,
        mussel ? 0.035 * s : 0.075 * BW,
        mussel ? 0.03 * H * s : 0.09 * BH,
        20,
      ),
      "#efe6d6",
    );
    blob(
      "posteriorAdductor",
      ovalPts(
        pa,
        mussel ? 0.11 * s : 0.08 * BW,
        mussel ? 0.1 * H * s : 0.1 * BH,
        24,
      ),
      "#efe6d6",
    );
    anchors["anteriorAdductor"] = fa;
    anchors["posteriorAdductor"] = pa;
    // The palps either side of the mouth, behind the front adductor.
    const pp = V(front - (mussel ? 0.1 : 0.06), mussel ? 0.3 : 0.5);
    blob(
      "labialPalps",
      ovalPts(
        pp,
        mussel ? 0.07 * s : 0.05 * BW,
        mussel ? 0.03 * s : 0.03 * BH,
        16,
        flip * -0.6,
      ),
      toned(c.body, -0.06),
    );
    anchors["labialPalps"] = pp;
    const ht = V(0.38, 0.12);
    blob("heart", ovalPts(ht, 0.05 * s, 0.035 * s, 16), "#c0303a");
    anchors["heart"] = ht;
    if (b.form === "clam") {
      // The siphons at the back, drawn in.
      const si: Vec = V(0.03, 0.55);
      blob(
        "incurrentSiphon",
        ovalPts([si[0], si[1] - 0.04 * s], 0.06 * s, 0.035 * s, 16),
        c.siphon,
      );
      blob(
        "excurrentSiphon",
        ovalPts([si[0], si[1] + 0.05 * s], 0.05 * s, 0.03 * s, 16),
        toned(c.siphon, 0.05),
      );
      anchors["incurrentSiphon"] = [si[0], si[1] - 0.04 * s];
      anchors["excurrentSiphon"] = [si[0], si[1] + 0.05 * s];
      // The hinge teeth under the beak.
      const u = V(0.62, 0.04);
      const teeth = [0, 1, 2].map((i) =>
        ovalPts(
          [u[0] + flip * (i - 1) * 0.06 * s, u[1] - 0.04 * s],
          0.018 * s,
          0.05 * s,
          12,
          flip * (i - 1) * 0.4,
        ),
      );
      els.push(
        path(outlines(teeth), {
          key: "teeth",
          fill: toned(c.inside, -0.08),
          stroke: null,
        }),
      );
      anchors["teeth"] = u;
    }
  }
  // The hinge and ligament along the top.
  const umbo = at(vl.margin[0]!);
  // The ligament runs back from the beak along the dorsal margin.
  const lig: Vec[] = [umbo];
  if (b.form === "scallop") {
    lig.splice(
      0,
      1,
      [umbo[0] - 0.05 * s, umbo[1] - 0.03 * s],
      [umbo[0] + 0.05 * s, umbo[1] - 0.03 * s],
    );
  } else {
    let run = 0;
    let perimeter = 0;
    margin.forEach(
      (p, i) =>
        (perimeter += Math.hypot(
          p[0] - margin[(i + 1) % margin.length]![0],
          p[1] - margin[(i + 1) % margin.length]![1],
        )),
    );
    for (
      let i = margin.length - 1;
      i > 0 && run < (b.form === "mussel" ? 0.14 : 0.1) * perimeter;
      i--
    ) {
      const [a, q] = [lig[lig.length - 1]!, margin[i]!];
      run += Math.hypot(q[0] - a[0], q[1] - a[1]);
      lig.push(shrink([q], 0.985)[0]!);
    }
  }
  els.push(
    path(P.smooth(lig), {
      key: "ligament",
      fill: null,
      stroke: c.ligament,
      width: 0,
      pen: 0.035,
      cap: "round",
    }),
  );
  anchors["ligament"] = lig[Math.floor(lig.length / 2)]!;
  anchors["umbo"] = umbo;
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

function drawn(b: BivalveBuild): Drawn {
  return b.section === "open" ? drawOpen(b) : drawWhole(b);
}

/**
 * Drawings by their build, the least recently used let go: as many as
 * a bivalve keeps points (points.ts), so a frame's anchors are read off
 * the point its drawing is taken from.
 */
const DRAWN = new Map<string, Drawn>();

function drawnOf(b: BivalveBuild): Drawn {
  const { turn: _turn, ...rest } = b;
  const key = JSON.stringify(rest);
  let d = DRAWN.get(key);
  if (d === undefined) {
    d = drawn(rest);
    if (DRAWN.size >= MOST_POINTS) {
      DRAWN.delete(DRAWN.keys().next().value!);
    }
  } else {
    DRAWN.delete(key);
  }
  DRAWN.set(key, d);
  return d;
}

function inked(els: readonly Element[], color: string): Element[] {
  return els.map((e): Element => {
    if (e.kind === "group") {
      return { ...e, children: inked(e.children, color) };
    }
    if (
      e.kind === "path" &&
      e.fill !== null &&
      e.fill !== undefined &&
      e.opacity === undefined &&
      e.key !== undefined
    ) {
      return { ...e, stroke: color, width: 0, pen: INTERIOR };
    }
    return e;
  });
}

export function drawBivalve(
  b: BivalveBuild,
  rootKey = "bivalve",
  els: readonly Element[] = drawnOf(b).els,
): Element[] {
  const all =
    b.outline === undefined
      ? els
      : [
          silhouette(
            els.filter((e) => e.kind !== "path" || e.fill !== null),
            b.outline,
          ),
          ...inked(els, b.outline),
        ];
  const squash = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(squash === 1 ? {} : { scale: [squash, 1] as Vec }),
        ...(b.turn === undefined
          ? {}
          : {
              at: [
                b.turn.about * (1 - squash) + b.turn.shift * squash,
                0,
              ] as Vec,
            }),
      },
      all,
    ),
  ];
}

function placed(b: BivalveBuild, p: Vec): Vec {
  if (b.turn === undefined) {
    return p;
  }
  const t = b.turn;
  return [
    t.about * (1 - t.squash) + t.shift * t.squash + t.squash * p[0],
    p[1],
  ];
}

export function bivalveAnchors(b: BivalveBuild): Record<string, Vec> {
  const { anchors } = drawnOf(pointed(b));
  return Object.fromEntries(
    Object.entries(anchors).map(([k, v]) => [k, placed(b, v)]),
  );
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

export function bivalveBounds(
  b: BivalveBuild,
): readonly [number, number, number, number] {
  const { turn: _turn, ...rest } = b;
  const base: BivalveBuild = { ...rest, close: 0, dig: 0, swim: 0 };
  const key = JSON.stringify({ ...base, state: null });
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    const whole = b.section === "none";
    const moods = whole ? Object.values(BIVALVE_MOODS[b.form]) : [b.state];
    for (const state of [...moods, b.state]) {
      pts.push(...drawn({ ...base, state }).pts);
      if (whole) {
        for (const count of COUNTS[b.form]) {
          for (let i = 1; i < 12; i++) {
            pts.push(...drawn({ ...base, state, [count]: i / 12 }).pts);
          }
        }
      }
    }
    const pad = 0.06;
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
  return box;
}

// ----- Props ------------------------------------------------------------------------------

const DEFAULT_SHELL: Readonly<
  Record<
    BivalveForm,
    {
      height: number;
      width: number;
      umbo: number;
      ribs: number;
      ears: readonly [number, number];
      cup: number;
    }
  >
> = {
  clam: {
    height: 0.845,
    width: 0.529,
    umbo: 0.32,
    ribs: 0,
    ears: [0, 0],
    cup: 0.5,
  },
  mussel: {
    height: 0.556,
    width: 0.435,
    umbo: 0,
    ribs: 0,
    ears: [0, 0],
    cup: 0.5,
  },
  scallop: {
    height: 0.943,
    width: 0.424,
    umbo: 0.5,
    ribs: 17,
    ears: [0.24, 0.2],
    cup: 0.533,
  },
};

const OUTLINE: Readonly<Record<BivalveForm, ValveShape["outline"]>> = {
  clam: "ovate",
  mussel: "mytiloid",
  scallop: "pectinate",
};

const shellProp = z
  .object({
    height: z.number().min(0.25).max(1.4).optional(),
    width: z.number().min(0.1).max(1.2).optional(),
    umbo: z.number().min(0.1).max(0.5).optional(),
    ribs: z.number().int().min(0).max(40).optional(),
    ears: z
      .tuple([z.number().min(0.05).max(0.45), z.number().min(0.05).max(0.45)])
      .optional(),
    cup: z.number().min(0.3).max(0.8).optional(),
  })
  .optional();

const props = z.object({
  asset: z.string().optional(),
  form: z.enum(BIVALVE_FORMS).default("clam"),
  shell: shellProp,
  proportions: z
    .object({
      siphons: z.number().min(0.05).max(1.5).optional(),
      foot: z.number().min(0.1).max(1).optional(),
    })
    .prefault({}),
  eyes: z.number().int().min(4).max(120).optional(),
  byssus: z.number().int().min(2).max(30).optional(),
  rays: z.boolean().default(false),
  section: z.enum(["none", "open"]).default("none"),
  color: z.string().default("#b8a890"),
  insideColor: z.string().optional(),
  stainColor: z.string().optional(),
  bodyColor: z.string().optional(),
  mantleColor: z.string().optional(),
  siphonColor: z.string().optional(),
  footColor: z.string().optional(),
  eyeColor: z.string().optional(),
  byssusColor: z.string().optional(),
  ligamentColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().optional(),
  gape: z.number().optional(),
  siphons: z.number().optional(),
  foot: z.number().optional(),
  close: z.number().default(0),
  dig: z.number().default(0),
  swim: z.number().default(0),
  view: z.enum(BIVALVE_VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const OWNED: readonly (readonly [
  keyof Props,
  readonly BivalveForm[],
  string,
])[] = [
  ["dig", ["clam"], "counts a clam digging with its foot, and {a} {dig}"],
  ["swim", ["scallop"], "counts a scallop's claps as it swims, and {a} {swim}"],
  [
    "eyes",
    ["scallop"],
    "counts the eyes along a scallop's mantle, and {a} has none",
  ],
  [
    "byssus",
    ["mussel"],
    "counts the threads a mussel holds to rock by, and {a} {byssus}",
  ],
  [
    "rays",
    ["scallop"],
    "rays a scallop's valves with color, and {a}'s is one color",
  ],
  [
    "siphons",
    ["clam", "mussel"],
    "draws out a clam's siphons or a mussel's apertures, and {a} has neither: its mantle is open all round",
  ],
  [
    "foot",
    ["clam", "mussel"],
    "puts out a clam's or a mussel's foot, and {a}'s is too small to see",
  ],
];

const WORDS: Readonly<Record<BivalveForm, Readonly<Record<string, string>>>> = {
  clam: {
    dig: "",
    swim: 'stays buried: count its digging with "dig"',
    byssus: "has none: it burrows",
  },
  mussel: {
    dig: "lives fixed by its byssus",
    swim: "lives fixed by its byssus",
    byssus: "",
  },
  scallop: {
    dig: 'swims: count that with "swim"',
    swim: "",
    byssus: "has none drawn",
  },
};

function refuse(p: Props): void {
  const { form } = p;
  for (const [key, forms, why] of OWNED) {
    const v = p[key];
    if (forms.includes(form) || v === undefined || v === 0 || v === false) {
      continue;
    }
    throw new RenderError(
      `"${key}" ${why.replace("{a}", CALLED[form]).replace(/\{(\w+)\}/g, (_m, w: string) => WORDS[form][w] ?? "")}; leave "${key}" out${forms.length === 1 ? `, or give "form": "${forms[0]}"` : ""}`,
      key,
    );
  }
  if (p.proportions.siphons !== undefined && form !== "clam") {
    throw new RenderError(
      `${CALLED[form]} has no "siphons" proportion: only a clam's siphons are drawn out`,
      "proportions.siphons",
    );
  }
  if (p.proportions.foot !== undefined && form === "scallop") {
    throw new RenderError(
      `a scallop has no "foot" proportion: its foot is too small to see`,
      "proportions.foot",
    );
  }
  const s = p.shell ?? {};
  if (s.ears !== undefined && form !== "scallop") {
    throw new RenderError(
      `"shell.ears" are a scallop's, and ${CALLED[form]}'s valves have none`,
      "shell.ears",
    );
  }
  if (s.umbo !== undefined && form !== "clam") {
    throw new RenderError(
      `"shell.umbo" moves a clam's beak along its length, and ${form === "mussel" ? "a mussel's is at its front tip" : "a scallop's is at the middle of its hinge"}`,
      "shell.umbo",
    );
  }
  if (s.cup !== undefined && form !== "scallop") {
    throw new RenderError(
      `"shell.cup" makes one of a scallop's valves deeper than the other, and ${CALLED[form]}'s are alike`,
      "shell.cup",
    );
  }
  const counts = (["close", "dig", "swim"] as const).filter((c) => p[c] !== 0);
  if (p.section === "open") {
    if (p.view !== "side") {
      throw new RenderError(
        `"section": "open" lays the animal in its left valve, seen from its right: leave "view" out`,
        "view",
      );
    }
    const moving = counts[0] ?? (p.mood !== undefined ? "mood" : undefined);
    if (moving !== undefined) {
      throw new RenderError(
        `"section": "open" draws the animal in its valve, still, and it takes no mood or count: leave "${moving}" out`,
        moving,
      );
    }
  }
}

function stateOf(p: Props): BivalveState {
  const table = BIVALVE_MOODS[p.form];
  const mood = p.mood ?? "calm";
  const m = Object.hasOwn(table, mood) ? table[mood] : undefined;
  if (m === undefined) {
    const names = Object.keys(table);
    const owner = BIVALVE_FORMS.find(
      (f) => f !== p.form && Object.hasOwn(BIVALVE_MOODS[f], mood),
    );
    const why =
      owner !== undefined
        ? `"${mood}" is ${CALLED[owner]}'s, not ${CALLED[p.form]}'s`
        : `there is no mood "${mood}"${suggest(mood, names)}`;
    throw new RenderError(
      `${why}; ${CALLED[p.form]}'s moods are ${names.join(", ")}`,
      "mood",
    );
  }
  return {
    gape: clamp(p.gape ?? m.gape),
    siphons: clamp(p.siphons ?? m.siphons),
    foot: clamp(p.foot ?? m.foot),
  };
}

function buildOf(p: Props): BivalveBuild {
  refuse(p);
  const { form } = p;
  const d = DEFAULT_SHELL[form];
  const g = p.shell ?? {};
  const sh = {
    ...d,
    ...Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined)),
  };
  const valve = (cup: number, notch: boolean): ValveShape => ({
    outline: OUTLINE[form],
    height: sh.height,
    depth: sh.width * cup,
    umbo: sh.umbo,
    ribs: sh.ribs,
    ears: sh.ears,
    notch,
  });
  const pick = (v: string | undefined, or: string): string =>
    v === undefined ? or : named(v, {});
  const shell = named(p.color, {});
  const body = pick(p.bodyColor, "#e6cdb0");
  const inside = pick(p.insideColor, toned(shell, 0.25));
  return {
    form,
    right: valve(sh.cup, form === "scallop"),
    left: valve(1 - sh.cup, false),
    q: {
      siphons: p.proportions.siphons ?? 0.35,
      foot: p.proportions.foot ?? (form === "mussel" ? 0.25 : 0.4),
    },
    eyes: form === "scallop" ? (p.eyes ?? 36) : 0,
    byssus: form === "mussel" ? (p.byssus ?? 9) : 0,
    rays: p.rays,
    colors: {
      shell,
      inside,
      stain: pick(p.stainColor, inside),
      body,
      mantle: pick(p.mantleColor, toned(body, -0.05)),
      siphon: pick(p.siphonColor, toned(body, -0.04)),
      foot: pick(p.footColor, toned(body, 0.03)),
      eye: pick(p.eyeColor, "#2a4a8a"),
      byssus: pick(p.byssusColor, "#7a5a32"),
      ligament: pick(p.ligamentColor, "#3a2a1a"),
      mark: toned(shell, -0.2),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: stateOf(p),
    close: p.close,
    dig: p.dig,
    swim: p.swim,
    view: p.view,
    facing: p.facing,
    section: p.section,
  };
}

export function bivalveBuild(given: Record<string, unknown>): BivalveBuild {
  return buildOf(props.parse(given));
}

function buildIn(p: Props, ctx: RenderContext | undefined): BivalveBuild {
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
  const about = middle(bivalveBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(bivalveBounds(b)) },
  };
}

/**
 * The points a bivalve is kept at (points.ts): 80 to the whole of each
 * drive (gape, siphons, foot), so every mood's, a multiple of 0.05, is
 * one, and 64 to a lap of each count (close, swim, dig). Its valves
 * turn on their hinge and its foot and siphons reach out, so all of it
 * moves.
 */
const PER = 80;
const LAP = 64;

/** A build's point: each drive's step, then each count's round its lap. */
const posePoint = (b: BivalveBuild): number[] => [
  drivePoint(b.state.gape, PER),
  drivePoint(b.state.siphons, PER),
  drivePoint(b.state.foot, PER),
  lapPoint(b.close, LAP),
  lapPoint(b.swim, LAP),
  lapPoint(b.dig, LAP),
];

/** The build at a point (`posePoint`). */
const atPoint = (
  b: BivalveBuild,
  [gape, siphons, foot, close, swim, dig]: readonly number[],
): BivalveBuild => ({
  ...b,
  state: { gape: gape! / PER, siphons: siphons! / PER, foot: foot! / PER },
  close: lapValue(close!, LAP),
  swim: lapValue(swim!, LAP),
  dig: lapValue(dig!, LAP),
});

/** A build at the point nearest it, as a frame draws it. */
const pointed = (b: BivalveBuild): BivalveBuild => atPoint(b, posePoint(b));

/** A bivalve drawn at points of its drives and counts, kept apart from them. */
function poses(q: Partial<Props>): Pointed<readonly Element[]> {
  const rest = buildOf({ ...q, close: 0, swim: 0, dig: 0 } as Props);
  const held = rest.state;
  return {
    draw: (point) => drawnOf(atPoint(rest, point)).els,
    elements: (els) => els,
    steps: (range) => {
      const drive = (name: keyof BivalveState): number[] => {
        const [a, z] = range(name) ?? [held[name], held[name]];
        return driveSteps(clamp(a), clamp(z), PER);
      };
      const count = (name: BivalveCount): number[] => {
        const [a, z] = range(name) ?? [0, 0];
        return lapSteps(a, z, LAP);
      };
      return pointsOf([
        drive("gape"),
        drive("siphons"),
        drive("foot"),
        count("close"),
        count("swim"),
        count("dig"),
      ]);
    },
  };
}

function renderBivalve(p: Props, ctx: RenderContext): Element[] {
  const b = buildIn(p, ctx);
  const {
    gape: _gape,
    siphons: _siphons,
    foot: _foot,
    close: _close,
    swim: _swim,
    dig: _dig,
    ...still
  } = p;
  const set = keptPoints("bivalve", still, ctx, poses);
  return drawBivalve(b, "bivalve", pointAt(set, posePoint(b)));
}

export const Bivalve = component({
  describe:
    "A clam, a mussel or a scallop: a body between two valves, right and left, joined at the hinge by an elastic ligament that opens them and closed by adductor muscles. Each valve is drawn from the rule it grows by, its margin swept smaller and turned about the hinge, so its swell, beak (umbo) and growth lines are one. From the side (the right valve; facing left shows the left), from above (the hinge between the beaks) or end on (\"view\": \"end\", from in front). asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: clam (an oval shell, two siphons at its back, a foot it digs with), mussel (beaked at its front, held to rock by its byssus, a fringed incurrent aperture at its back) or scallop (a fan with ears and ribs, lying on its deeper right valve, tentacles and a row of eyes along its mantle). shell: height and width (over its length; width across both valves), umbo (a clam's beak along its length from the front), ribs, ears (a scallop's, front and back along the hinge), cup (a scallop's right valve's share of the width). eyes (a scallop's, all told), byssus (a mussel's threads), rays (a scallop's colored rays). proportions: siphons (a clam's, over the length), foot. section: \"open\" lays the animal in its left valve, the right lifted away, seen from its right: the inside, the mantle and pallial line, the adductors (a scallop's one, with its catch muscle), the gills, labial palps, foot, visceral mass or gonad, heart, siphons, hinge teeth and ligament. color, insideColor, stainColor (a stain inside near the beak), bodyColor, mantleColor, siphonColor, footColor, eyeColor, byssusColor, ligamentColor. mood: a clam's calm, feeding, digging or closed; a mussel's calm, feeding or closed; a scallop's calm or closed; or drive gape, siphons and foot (0 to 1), each winning over the mood. Counts, each at rest on whole numbers, animated from 0 to 3 for three: close (the valves snap shut and slowly open), dig (a clam: the foot probes down, swells to anchor and pulls the shell down to it, rocking), swim (a scallop claps its valves shut and moves off gape first). The valves never change shape. Anchors: rightValve, leftValve, umbo, hinge, ligament, mantle, eyes, foot, incurrentSiphon, excurrentSiphon, byssus; opened, inside, stain, pallialLine, anteriorAdductor, posteriorAdductor, adductor, catchMuscle, gills, labialPalps, visceralMass, gonad, digestiveGland, heart, teeth. Keyed parts: rightValve, leftValve, inside, umbo, hinge, ligament, growthLines, ribs, ears, margin, mantle, tentacles, eyes, foot, incurrentSiphon, excurrentSiphon, byssus; opened, section, stain, pallialLine, anteriorAdductor, posteriorAdductor, adductor, catchMuscle, gills, labialPalps, visceralMass, gonad, digestiveGland, heart, teeth.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: renderBivalve,
  anchors: (p: Props, ctx) => bivalveAnchors(buildIn(p, ctx)),
  bounds: (p: Props) => bivalveBounds(buildOf(p)),
});
