/**
 * Syngnathid: a seahorse or a seadragon (Syngnathidae) built from its
 * parts, seen from the side (notebooks/assets.md, "Syngnathid").
 *
 * The body is a chain of bony rings, not scales: a long tubular snout
 * with a tiny mouth at its end, a head set at an angle to the body on a
 * flexible neck, a deep trunk and a long tail with no tail fin. A
 * seahorse stands upright, its head nearly at a right angle to its
 * trunk, a coronet of spines on top of its head, its tail curled under
 * it and prehensile: it winds round a stem of seagrass and holds on. A
 * seadragon lies along the water, its tail trailing, and the leafy
 * seadragon's spines carry lobes of skin like seaweed.
 *
 * It swims with its dorsal fin, a fan of rays that flutters too fast to
 * see, a wave running down it from front to back, and steers with the
 * pectoral fins behind its eyes: `swim` counts beats, drawn slowed. It
 * feeds by pivoting: the head flicks up and the snout sucks in a small
 * crustacean, `strike` counting strikes. The male broods: a seahorse
 * takes the female's eggs into the pouch on the front of his tail and
 * gives birth to the young; a seadragon carries them glued under his
 * tail. `brood` runs from 0, through 1 (the eggs passed to him), to 2
 * (the young out).
 */

import { isDark, mirrored, painted, silhouette, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { ellipse, group, line, named, path, polygon } from "./draw.ts";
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
  add3,
  depthOf,
  drawOrder,
  drawSegments,
  framed,
  lerp3,
  norm3,
  project,
  scale3,
  sub3,
  surface,
  tonerOf,
} from "./tube.ts";

/** The body's length along its midline, snout tip to tail tip. */
const LENGTH = 2;
const TOL = LENGTH / 1000;
const DARK = "#14100d";
const RAD = Math.PI / 180;

// ----- The build --------------------------------------------------------------

export const SYNGNATHID_FORMS = ["seahorse", "seadragon"] as const;
export type SyngnathidForm = (typeof SYNGNATHID_FORMS)[number];

export const SYNGNATHID_MARKINGS = ["lines", "dots", "bands"] as const;

export interface SyngnathidState {
  /** The head raised to point up from the body, as a courting seahorse does. */
  readonly point: number;
  /** The colors brightened. */
  readonly bright: number;
  /** The tail wound round a stem of seagrass. */
  readonly grip: number;
}

const REST: SyngnathidState = { point: 0, bright: 0, grip: 0 };

export const SYNGNATHID_MOODS: Readonly<
  Record<SyngnathidForm, Readonly<Record<string, SyngnathidState>>>
> = {
  seahorse: {
    calm: REST,
    holding: { ...REST, grip: 1 },
    courting: { ...REST, point: 1, bright: 1 },
  },
  seadragon: {
    calm: REST,
  },
};

export interface SyngnathidProportions {
  /** The snout's length over the body's. */
  readonly snout: number;
  /** The head behind the snout, to the back of the skull, over the body's length. */
  readonly head: number;
  /** The trunk's length over the body's. */
  readonly trunk: number;
  /** The trunk's greatest depth over the body's length. */
  readonly depth: number;
  /** The dorsal fin's height over the body's length. */
  readonly fin: number;
  /** A seadragon's leafy appendages, 0 none to 1 the leafy seadragon's. */
  readonly leaves: number;
}

export interface SyngnathidColors {
  readonly body: string;
  readonly belly: string;
  readonly fin: string;
  readonly marks: string;
  readonly leaves: string;
  readonly eggs: string;
  readonly iris: string;
}

export interface SyngnathidBuild {
  readonly form: SyngnathidForm;
  readonly sex: "male" | "female";
  readonly trunkRings: number;
  readonly tailRings: number;
  readonly coronet: boolean;
  readonly markings: readonly (typeof SYNGNATHID_MARKINGS)[number][];
  readonly q: SyngnathidProportions;
  /** How tightly a seahorse's free tail curls, 0 to 1. */
  readonly curl: number;
  readonly colors: SyngnathidColors;
  readonly outline?: string;
  readonly state: SyngnathidState;
  readonly swim: number;
  readonly strike: number;
  readonly brood: number;
  readonly facing: "right" | "left";
  readonly turn?: { squash: number; about: number; shift: number };
}

// ----- The plan ------------------------------------------------------------------

type Region = "snout" | "head" | "body" | "tail";

interface Plan {
  /** Where the snout ends and the head, trunk and tail end, 0 the snout's tip to 1 the tail's. */
  readonly snout: number;
  readonly head: number;
  readonly trunk: number;
  /** The rings' ends along the body, trunk then tail. */
  readonly rings: { s0: number; s1: number; region: "body" | "tail" }[];
}

function planOf(b: SyngnathidBuild): Plan {
  const snout = b.q.snout;
  const head = snout + b.q.head;
  const trunk = head + b.q.trunk;
  const rings: Plan["rings"] = [];
  for (let i = 0; i < b.trunkRings; i++) {
    rings.push({
      s0: lerp(head, trunk, i / b.trunkRings),
      s1: lerp(head, trunk, (i + 1) / b.trunkRings),
      region: "body",
    });
  }
  // The tail's rings shorten toward its tip.
  const w = (i: number) => 1 - (0.45 * i) / b.tailRings;
  let total = 0;
  for (let i = 0; i < b.tailRings; i++) {
    total += w(i);
  }
  let s = trunk;
  for (let i = 0; i < b.tailRings; i++) {
    const len = ((1 - trunk) * w(i)) / total;
    rings.push({ s0: s, s1: s + len, region: "tail" });
    s += len;
  }
  return { snout, head, trunk, rings };
}

const regionAt = (pl: Plan, s: number): Region =>
  s < pl.snout
    ? "snout"
    : s < pl.head
      ? "head"
      : s < pl.trunk
        ? "body"
        : "tail";

/** Half the body's depth at s, over its length. */
function depthAt(b: SyngnathidBuild, pl: Plan, s: number): number {
  const D = b.q.depth / 2;
  const seahorse = b.form === "seahorse";
  if (s < pl.snout) {
    const u = s / pl.snout;
    // A thin tube, its mouth a little wider at the tip.
    const r = seahorse ? 0.0115 : 0.0075;
    return r * (1 + 0.3 * smoothstep(1 - u / 0.15));
  }
  if (s < pl.head) {
    const u = (s - pl.snout) / (pl.head - pl.snout);
    const r0 = seahorse ? 0.0115 : 0.0075;
    const r1 = seahorse ? 0.05 : 0.034;
    return lerp(r0, r1, smoothstep(u / 0.75));
  }
  if (s < pl.trunk) {
    const u = (s - pl.head) / (pl.trunk - pl.head);
    const neck = seahorse ? 0.05 : 0.034;
    // The neck narrows a little, the trunk deepens to the belly, then
    // narrows into the tail.
    const dip = neck * (1 - 0.18 * libm.sin(Math.PI * clamp(u / 0.3)));
    const end = D * (seahorse ? 0.6 : 0.55);
    if (u < 0.15) {
      return dip;
    }
    if (u < 0.55) {
      return lerp(dip, D, smoothstep((u - 0.15) / 0.4));
    }
    return lerp(D, end, smoothstep((u - 0.55) / 0.45));
  }
  const u = (s - pl.trunk) / (1 - pl.trunk);
  const r0 = D * (seahorse ? 0.6 : 0.55);
  const r1 = seahorse ? 0.0035 : 0.003;
  return lerp(r1, r0, libm.pow(1 - u, 1.15));
}

/** Its width side to side over its depth: the trunk narrow, the tail nearly square. */
function aspectAt(pl: Plan, s: number): number {
  const r = regionAt(pl, s);
  return r === "snout" ? 1 : r === "head" ? 0.72 : r === "body" ? 0.55 : 0.85;
}

// ----- Motion -------------------------------------------------------------------------

/** How far the head flicks up in a strike, in degrees (Roos and others, about 25 in an adult). */
const STRIKE = 25;
/** How far a courting seahorse points its head up, in degrees (judged; "an oblique angle with her body"). */
const POINT = 32;
/** How far a dorsal fin ray swings to either side in a beat, in degrees (judged from films). */
const FLUTTER = 50;
/** The waves along the dorsal fin at once (judged from films). */
const WAVES = 1.4;

/** A strike's flick: up fast, back slower. */
function flick(b: SyngnathidBuild): number {
  if (b.strike === 0) {
    return 0;
  }
  const { phase } = cycle(b.strike);
  return phase < 0.3
    ? smoothstep(phase / 0.3)
    : 1 - smoothstep((phase - 0.3) / 0.7);
}

/** The heading along the body, snout to tail, in degrees: 180 runs back, 270 down. */
function headingAt(
  b: SyngnathidBuild,
  pl: Plan,
  s: number,
  curl: number,
): number {
  if (b.form === "seahorse") {
    const neck = 82 * smoothstep((s - (pl.head - 0.025)) / 0.085);
    const belly =
      26 * smoothstep((s - (pl.head + 0.06)) / (pl.trunk - pl.head - 0.06));
    const u = clamp((s - pl.trunk) / (1 - pl.trunk));
    const tail = (35 + 470 * curl) * libm.pow(u, 2.4);
    return 180 + neck + belly + tail;
  }
  // The head bent down from the trunk on an arched neck, the trunk
  // lying along the water, the tail trailing down.
  const neck = 45 * smoothstep((s - (pl.head - 0.03)) / 0.1);
  const u = clamp((s - pl.trunk) / (1 - pl.trunk));
  const tail = 12 * u + 45 * libm.pow(u, 3);
  return 140 + neck + tail;
}

interface Body {
  readonly st: Station[];
  readonly s: number[];
  readonly pl: Plan;
  /** The seagrass stem the tail holds: its center line's x and its radius. */
  readonly stem: { x: number; y: number; z0: number; z1: number; r: number };
  /** Where the gripping part of the tail starts, along it. */
  readonly gripFrom: number;
}

function samples(pl: Plan): number[] {
  const s: number[] = [];
  for (let i = 0; i <= 6; i++) {
    s.push((pl.snout * i) / 6);
  }
  for (let i = 1; i <= 8; i++) {
    s.push(lerp(pl.snout, pl.head, i / 8));
  }
  for (const ring of pl.rings) {
    for (const u of [0.12, 0.9, 1]) {
      s.push(lerp(ring.s0, ring.s1, u));
    }
  }
  return s;
}

/** The midline in the plane of the picture, from the back of the head both ways. */
function midline(
  b: SyngnathidBuild,
  pl: Plan,
  s: readonly number[],
  curl: number,
  pitch: number,
): V3[] {
  const n = s.length;
  const pivot = s.findIndex((x) => x >= pl.head);
  const heading = s.map((x) => {
    const h = headingAt(b, pl, x, curl);
    // The head turning up about the back of the skull.
    return x < pl.head ? h + pitch * smoothstep((pl.head - x) / 0.03) : h;
  });
  const out: V3[] = new Array<V3>(n);
  out[pivot] = [0, 0, 0];
  for (let i = pivot + 1; i < n; i++) {
    const a = ((heading[i - 1]! + heading[i]!) / 2) * RAD;
    const ds = (s[i]! - s[i - 1]!) * LENGTH;
    const p = out[i - 1]!;
    out[i] = [p[0] + ds * libm.cos(a), 0, p[2] + ds * libm.sin(a)];
  }
  for (let i = pivot - 1; i >= 0; i--) {
    const a = ((heading[i]! + heading[i + 1]!) / 2) * RAD;
    const ds = (s[i + 1]! - s[i]!) * LENGTH;
    const p = out[i + 1]!;
    out[i] = [p[0] - ds * libm.cos(a), 0, p[2] - ds * libm.sin(a)];
  }
  return out;
}

/** How far along the tail the grip starts, as a share of the tail. */
const GRIP_FROM = 0.22;

function bodyOf(b: SyngnathidBuild): Body {
  const pl = planOf(b);
  const s = samples(pl);
  const n = s.length;
  const pitch = b.state.point * POINT + flick(b) * STRIKE;
  const free = midline(b, pl, s, b.curl, pitch);
  const ry = s.map((x) => depthAt(b, pl, x) * LENGTH);
  const rx = s.map((x, i) => ry[i]! * aspectAt(pl, x));
  const gripFrom = pl.trunk + GRIP_FROM * (1 - pl.trunk);
  const g = s.findIndex((x) => x >= gripFrom);
  const r = 0.022 * LENGTH;
  let pts = free;
  // Holding on: the tail runs down a little straighter, then winds
  // round a stem of seagrass standing upright in front of it.
  const hold = midline(b, pl, s, 0.12, pitch);
  const pg = hold[g]!;
  const R = r + rx[g]!;
  const stemX = pg[0] + R;
  let arc = 0;
  const wound: V3[] = hold.slice(0, g + 1);
  const pitchPerTurn = 4.2 * ry[g]!;
  for (let i = g + 1; i < n; i++) {
    arc += (s[i]! - s[i - 1]!) * LENGTH;
    const Ri = r + rx[i]!;
    const phi = arc / R;
    wound.push([
      stemX - Ri * libm.cos(phi),
      -Ri * libm.sin(phi),
      pg[2] - (pitchPerTurn * phi) / (2 * Math.PI),
    ]);
  }
  if (b.state.grip > 0) {
    pts = free.map((p, i) => lerp3(p, wound[i]!, smoothstep(b.state.grip)));
  }
  const lowest = Math.min(...wound.map((p) => p[2]));
  const st = framed(
    pts,
    rx,
    ry,
    s.findIndex((x) => x >= pl.snout),
  );
  return {
    st,
    s,
    pl,
    stem: {
      x: stemX,
      y: 0,
      z0: lowest - 0.08 * LENGTH,
      z1: pg[2] + 0.06 * LENGTH,
      r,
    },
    gripFrom,
  };
}

/** The station at x along the body, between the two it lies between. */
function stationAt(body: Pick<Body, "s" | "st">, x: number): Station {
  const { s, st } = body;
  let i = 0;
  while (i < s.length - 2 && s[i + 1]! < x) {
    i++;
  }
  const f = clamp((x - s[i]!) / (s[i + 1]! - s[i]! || 1));
  const a = st[i]!;
  const z = st[i + 1]!;
  const u = norm3(lerp3(a.u, z.u, f));
  const t = norm3(lerp3(a.t, z.t, f));
  return {
    p: lerp3(a.p, z.p, f),
    t,
    u,
    l: norm3(lerp3(a.l, z.l, f)),
    rx: lerp(a.rx, z.rx, f),
    ry: lerp(a.ry, z.ry, f),
  };
}

// ----- Drawing ---------------------------------------------------------------------

/** Degrees above the level the side view looks from. */
const SIDE_ELEVATION = 10;

const CAMERA: Camera = {
  cos: libm.cos(SIDE_ELEVATION * RAD),
  sin: libm.sin(SIDE_ELEVATION * RAD),
};

type Tone = (color: string, k: number) => string;

/** Shade by depth: nearer lighter, farther darker. */
function toneAt(p: V3): number {
  return clamp(
    (depthOf(CAMERA, p) - depthOf(CAMERA, [0, 0, 0])) / (0.06 * LENGTH),
    -1,
    1,
  );
}

function bodyColor(b: SyngnathidBuild): string {
  return b.state.bright > 0
    ? toned(b.colors.body, 0.12 * b.state.bright)
    : b.colors.body;
}

/** The pieces on a segment: the ring's rear line, the pale front, the markings. */
function piecesOf(
  b: SyngnathidBuild,
  pl: Plan,
  s0: number,
  s1: number,
  j: number,
): Piece[] {
  const out: Piece[] = [];
  const body = bodyColor(b);
  const ring = pl.rings.find((r) => s1 <= r.s1 + 1e-9 && s0 >= r.s0 - 1e-9);
  const rear =
    ring !== undefined &&
    Math.abs(s1 - ring.s1) < 1e-9 &&
    s1 - s0 < 0.5 * (ring.s1 - ring.s0);
  if (rear) {
    const color = toned(body, isDark(body) ? 0.12 : -0.14);
    out.push(
      {
        part: "rings",
        id: `r${j}a`,
        color,
        at: [
          [0, -150],
          [0, 0],
          [1, 0],
          [1, -150],
        ],
      },
      {
        part: "rings",
        id: `r${j}b`,
        color,
        at: [
          [0, 0],
          [0, 150],
          [1, 150],
          [1, 0],
        ],
      },
    );
  }
  const mid = (s0 + s1) / 2;
  if (mid > pl.snout * 0.6 && mid < pl.trunk + 0.15 * (1 - pl.trunk)) {
    // The front of the head, the throat and the belly, paler.
    const belly =
      b.state.bright > 0
        ? toned(b.colors.belly, 0.1 * b.state.bright)
        : b.colors.belly;
    out.push({
      part: "belly",
      id: "belly",
      color: belly,
      at: [
        [0, -185],
        [0, -145],
        [1, -145],
        [1, -185],
      ],
    });
  }
  if (
    b.markings.includes("lines") &&
    mid > pl.snout &&
    mid < pl.head + 0.3 * (pl.trunk - pl.head)
  ) {
    // Pale lines along the head and neck.
    for (const [k, th] of [-62, -98, -132].entries()) {
      out.push({
        part: "lines",
        id: `line${k}`,
        color: b.colors.marks,
        at: [
          [0, th - 3],
          [0, th + 3],
          [1, th + 3],
          [1, th - 3],
        ],
      });
    }
  }
  if (
    b.markings.includes("bands") &&
    ring?.region === "body" &&
    !rear &&
    s1 - s0 > 0.5 * (ring.s1 - ring.s0)
  ) {
    // A thin pale line across each ring, edged dark.
    const edge = toned(body, -0.25);
    const band = (
      id: string,
      color: string,
      a0: number,
      a1: number,
    ): Piece => ({
      part: "bands",
      id: `${id}${j}`,
      color,
      at: [
        [a0, -170],
        [a0, -10],
        [a1, -10],
        [a1, -170],
      ],
    });
    out.push(
      band("e", edge, 0.36, 0.42),
      band("p", b.colors.marks, 0.42, 0.58),
      band("f", edge, 0.58, 0.64),
    );
  }
  return out;
}

/** The pale dots on the tail, on the side toward the viewer. */
function drawDots(b: SyngnathidBuild, body: Body): Element | null {
  if (!b.markings.includes("dots")) {
    return null;
  }
  const els: Element[] = [];
  const tail = body.pl.rings.filter((r) => r.region === "tail");
  for (let i = 1; i < tail.length - 4; i += 2) {
    const ring = tail[i]!;
    const x = stationAt(body, (ring.s0 + ring.s1) / 2);
    const th = i % 4 === 1 ? -55 : -115;
    const p = surface(x, th);
    if (depthOf(CAMERA, p) < depthOf(CAMERA, x.p)) {
      continue;
    }
    const r = 0.13 * x.ry;
    els.push(
      ellipse(r, r, {
        key: `d${i}`,
        at: project(CAMERA, p),
        fill: b.colors.marks,
        stroke: null,
      }),
    );
  }
  return els.length === 0 ? null : group({ key: "dots" }, els);
}

/** A fan of rays with a membrane between, each ray's tip given. */
function drawFan(
  key: string,
  bases: readonly V3[],
  tips: readonly V3[],
  side: readonly number[],
  color: string,
  tone: Tone,
  k: number,
  outline?: string,
): Element {
  const els: Element[] = [];
  const b2 = bases.map((p) => project(CAMERA, p));
  const t2 = tips.map((p) => project(CAMERA, p));
  for (let i = 0; i + 1 < bases.length; i++) {
    // A panel tilted toward the viewer catches the light.
    const lit = (side[i]! + side[i + 1]!) / 2;
    els.push(
      polygon([b2[i]!, t2[i]!, t2[i + 1]!, b2[i + 1]!], {
        key: `m${i}`,
        fill: tone(color, k + 0.5 * lit),
        stroke: null,
        opacity: 0.72,
      }),
    );
  }
  const ray = toned(color, isDark(color) ? 0.15 : -0.22);
  for (let i = 0; i < bases.length; i++) {
    els.push(
      line(b2[i]!, t2[i]!, {
        key: `r${i}`,
        color: ray,
        width: 0.0035 * LENGTH,
        cap: "round",
      }),
    );
  }
  if (outline !== undefined) {
    els.push(
      path(P.polyline([b2[0]!, ...t2, b2.at(-1)!]), {
        key: "edge",
        color: outline,
        width: 0.004 * LENGTH,
      }),
    );
  }
  return group({ key }, els);
}

interface Fin {
  readonly bases: V3[];
  readonly tips: V3[];
  readonly side: number[];
}

/** The dorsal fin along the back, its rays swinging side to side in a wave running back down it. */
function dorsalFin(b: SyngnathidBuild, body: Body): Fin {
  const { pl } = body;
  const seahorse = b.form === "seahorse";
  const tr = b.trunkRings;
  // A seahorse's over the last trunk rings and the first of the tail;
  // a seadragon's farther back, over the first dozen of the tail.
  const from = seahorse
    ? pl.rings[tr - 3]!.s0
    : pl.rings[tr - 1]!.s0 +
      0.5 * (pl.rings[tr - 1]!.s1 - pl.rings[tr - 1]!.s0);
  const to = seahorse ? pl.rings[tr + 1]!.s1 : pl.rings[tr + 11]!.s1;
  const n = seahorse ? 18 : 36;
  const h = b.q.fin * LENGTH;
  const { phase } = cycle(b.swim);
  const A = b.swim === 0 ? 0 : FLUTTER;
  const bases: V3[] = [];
  const tips: V3[] = [];
  const side: number[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const x = stationAt(body, lerp(from, to, u));
    const base = surface(x, 0, 0.9);
    const out = norm3(add3(x.u, scale3(x.t, -0.3)));
    const a = A * libm.sin(2 * Math.PI * (phase - u * WAVES)) * RAD;
    const len =
      h *
      (0.55 + 0.45 * libm.pow(libm.sin(Math.PI * lerp(0.08, 0.92, u)), 0.7));
    bases.push(base);
    tips.push(
      add3(
        base,
        scale3(add3(scale3(out, libm.cos(a)), scale3(x.l, libm.sin(a))), len),
      ),
    );
    side.push(-libm.sin(a));
  }
  return { bases, tips, side };
}

/** A pectoral fin behind the eye, on the side of the neck, fluttering as it swims. */
function pectoralFin(b: SyngnathidBuild, body: Body, sideOf: 1 | -1): Fin {
  const { pl } = body;
  const x = stationAt(body, pl.head + 0.012);
  const n = 12;
  const len = (b.form === "seahorse" ? 0.055 : 0.04) * LENGTH;
  const { phase } = cycle(b.swim);
  const A = b.swim === 0 ? 0 : 30;
  const bases: V3[] = [];
  const tips: V3[] = [];
  const side: number[] = [];
  const out = norm3(add3(scale3(x.l, sideOf * 0.8), scale3(x.u, 0.35)));
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const base = add3(
      surface(x, sideOf * lerp(70, 120, u), 0.92),
      scale3(x.t, lerp(0.4, -0.4, u) * x.ry * 0.5),
    );
    // Fanned back from the root, from up the neck to down it.
    const spread = lerp(55, -10, u) * RAD;
    const a = A * libm.sin(2 * Math.PI * (phase - u * 0.8)) * RAD;
    const dir = norm3(
      add3(
        add3(
          scale3(x.u, libm.cos(spread) * 0.9),
          scale3(x.t, libm.sin(spread) * 0.9),
        ),
        scale3(out, 0.5 + 0.5 * libm.cos(a)),
      ),
    );
    const l = len * (0.7 + 0.3 * libm.sin(Math.PI * u));
    bases.push(base);
    tips.push(add3(base, scale3(dir, l)));
    side.push(sideOf * libm.sin(a));
  }
  return { bases, tips, side };
}

/** The tiny anal fin under the trunk's end. */
function analFin(b: SyngnathidBuild, body: Body): Fin {
  const { pl } = body;
  const tr = b.trunkRings;
  const at = b.form === "seahorse" ? pl.trunk : pl.rings[tr + 1]!.s0;
  const bases: V3[] = [];
  const tips: V3[] = [];
  const side: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = stationAt(body, at + (i - 1.5) * 0.004);
    const base = surface(x, 180, 0.9);
    bases.push(base);
    tips.push(
      add3(
        base,
        scale3(norm3(add3(scale3(x.u, -1), scale3(x.t, -0.4))), 0.016 * LENGTH),
      ),
    );
    side.push(0);
  }
  return { bases, tips, side };
}

interface Leaf {
  readonly s: number;
  readonly theta: number;
  readonly len: number;
  readonly lobes: number;
}

/**
 * The leafy seadragon's appendages: lobes of skin on its spines, on
 * the head, along the back and belly of the trunk and down the tail,
 * paired left and right (judged from photographs).
 */
function leavesOf(b: SyngnathidBuild, pl: Plan): Leaf[] {
  if (b.form !== "seadragon" || b.q.leaves === 0) {
    return [];
  }
  const H = (u: number) => lerp(pl.snout, pl.head, u);
  const T = (u: number) => lerp(pl.head, pl.trunk, u);
  const L = (u: number) => lerp(pl.trunk, 1, u);
  const spec: [number, number, number, number][] = [
    [H(0.85), 30, 0.08, 2],
    [H(0.2), 160, 0.045, 1],
    [T(0.15), 28, 0.15, 3],
    [T(0.6), 28, 0.17, 3],
    [T(0.3), 152, 0.14, 3],
    [T(0.8), 152, 0.12, 2],
    [L(0.25), 30, 0.11, 2],
    [L(0.45), 30, 0.09, 2],
    [L(0.65), 30, 0.07, 2],
    [L(0.35), 150, 0.08, 2],
    [L(0.55), 150, 0.065, 1],
    [L(0.78), 150, 0.05, 1],
  ];
  const out: Leaf[] = [];
  for (const [s, th, len, lobes] of spec) {
    for (const side of [1, -1]) {
      out.push({ s, theta: side * th, len: len * b.q.leaves * LENGTH, lobes });
    }
  }
  return out;
}

/** A leaf blade from `a` along `d`, pointed, its edge lobed. */
function blade(
  a: Vec,
  d: Vec,
  len: number,
  key: string,
  color: string,
  vein: string,
  outline?: string,
): Element {
  const dl = Math.hypot(d[0], d[1]) || 1;
  const ux: Vec = [d[0] / dl, d[1] / dl];
  const nx: Vec = [-ux[1], ux[0]];
  const w = 0.3 * len;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const half =
      w *
      libm.pow(libm.sin(Math.PI * t), 0.8) *
      (1 + 0.22 * libm.sin(5 * Math.PI * t));
    const c: Vec = [a[0] + ux[0] * len * t, a[1] + ux[1] * len * t];
    left.push([c[0] + nx[0] * half, c[1] + nx[1] * half]);
    right.push([c[0] - nx[0] * half, c[1] - nx[1] * half]);
  }
  return group({ key }, [
    polygon([...left, ...right.reverse()], {
      key: "blade",
      ...painted(outline)(color),
    }),
    line(a, [a[0] + ux[0] * len * 0.9, a[1] + ux[1] * len * 0.9], {
      key: "vein",
      color: vein,
      width: 0.0025 * LENGTH,
      cap: "round",
    }),
  ]);
}

function drawLeaf(
  b: SyngnathidBuild,
  body: Body,
  leaf: Leaf,
  i: number,
  tone: Tone,
  k: number,
): Element {
  const x = stationAt(body, leaf.s);
  const a = leaf.theta * RAD;
  const nrm = norm3(add3(scale3(x.u, libm.cos(a)), scale3(x.l, libm.sin(a))));
  // Out from its spine and swept back along the body.
  const dir = norm3(add3(nrm, scale3(x.t, -0.55)));
  const root = surface(x, leaf.theta, 0.9);
  const stalk = add3(root, scale3(dir, leaf.len * 0.5));
  const r2 = project(CAMERA, root);
  const s2 = project(CAMERA, stalk);
  const d2: Vec = [s2[0] - r2[0], s2[1] - r2[1]];
  const color = tone(b.colors.leaves, k);
  const vein = toned(color, -0.18);
  const els: Element[] = [
    line(r2, s2, { key: "stalk", color, width: 0.005 * LENGTH, cap: "round" }),
    blade(s2, d2, leaf.len * 0.55, "tip", color, vein, b.outline),
  ];
  // Side lobes branching off the stalk.
  for (let j = 1; j < leaf.lobes; j++) {
    const at: Vec = [
      lerp(r2[0], s2[0], 0.35 + 0.3 * j),
      lerp(r2[1], s2[1], 0.35 + 0.3 * j),
    ];
    const turn = (j % 2 === 1 ? 1 : -1) * 0.75;
    const c = libm.cos(turn);
    const sn = libm.sin(turn);
    const dj: Vec = [d2[0] * c - d2[1] * sn, d2[0] * sn + d2[1] * c];
    els.push(
      blade(at, dj, leaf.len * 0.38, `lobe${j}`, color, vein, b.outline),
    );
  }
  return group({ key: `f${i}` }, els);
}

/** The eye on the side of the head toward the viewer. */
function drawEye(b: SyngnathidBuild, body: Body): Element {
  const { pl } = body;
  const x = stationAt(body, lerp(pl.snout, pl.head, 0.62));
  const c = project(CAMERA, surface(x, -78, 0.95));
  const r = 0.36 * x.ry;
  return group({ key: "eye" }, [
    ellipse(r, r, {
      key: "ring",
      at: c,
      ...painted(b.outline)(toned(bodyColor(b), -0.2)),
    }),
    ellipse(0.78 * r, 0.78 * r, {
      key: "iris",
      at: c,
      fill: b.colors.iris,
      stroke: null,
    }),
    ellipse(0.42 * r, 0.42 * r, {
      key: "pupil",
      at: c,
      fill: DARK,
      stroke: null,
    }),
  ]);
}

/** A seahorse's coronet: a low crown of spines on top of the head. */
function drawCoronet(b: SyngnathidBuild, body: Body, tone: Tone): Element {
  const { pl } = body;
  const x = stationAt(body, pl.head - 0.004);
  const h = 0.032 * LENGTH;
  const pts: Vec[] = [];
  const spikes = 5;
  for (let i = 0; i <= 2 * spikes; i++) {
    const u = i / (2 * spikes);
    const along = lerp(-1.1, 1.1, u) * x.ry * 0.5;
    const up = i % 2 === 1 ? h * (1 - 0.35 * Math.abs(u - 0.5) * 2) : h * 0.55;
    pts.push(
      project(
        CAMERA,
        add3(
          add3(x.p, scale3(x.t, along)),
          scale3(x.u, x.ry * 0.85 + (i === 0 || i === 2 * spikes ? 0 : up)),
        ),
      ),
    );
  }
  // A shade darker than the head, so its spines show against it.
  return polygon(pts, {
    key: "coronet",
    ...painted(b.outline)(tone(toned(bodyColor(b), -0.1), 0)),
  });
}

/** The male seahorse's brood pouch, on the front of the tail below the trunk. */
interface Pouch {
  readonly inner: V3[];
  readonly outer: V3[];
  /** Its opening, at the top, and the way out of it. */
  readonly mouth: V3;
  readonly out: V3;
}

function pouchSwell(b: SyngnathidBuild): number {
  const d = clamp(b.brood, 0, 2);
  // Swelling as the eggs go in, then emptying as the young are born.
  return d <= 1 ? smoothstep(d) : 1 - smoothstep(d - 1);
}

function pouchOf(b: SyngnathidBuild, body: Body): Pouch | null {
  if (b.form !== "seahorse" || b.sex !== "male") {
    return null;
  }
  const { pl } = body;
  const tr = b.trunkRings;
  const s0 = pl.trunk + 0.004;
  const s1 = pl.rings[tr + 7]!.s1;
  const bulge = lerp(0.35, 1.5, pouchSwell(b));
  const inner: V3[] = [];
  const outer: V3[] = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14;
    const x = stationAt(body, lerp(s0, s1, u));
    inner.push(surface(x, -140, 0.98));
    const swell =
      libm.pow(libm.sin(Math.PI * lerp(0.08, 1, u)), 0.8) * (1 - 0.35 * u);
    outer.push(sub3(x.p, scale3(x.u, x.ry * (1 + bulge * swell))));
  }
  const x0 = stationAt(body, s0 + 0.01);
  return {
    inner,
    outer,
    mouth: sub3(x0.p, scale3(x0.u, x0.ry * 1.05)),
    out: norm3(add3(scale3(x0.u, -1), scale3(x0.t, 0.6))),
  };
}

function drawPouch(b: SyngnathidBuild, pouch: Pouch, tone: Tone): Element {
  const pts = [...pouch.inner, ...pouch.outer.slice().reverse()].map((p) =>
    project(CAMERA, p),
  );
  const fill = tone(
    b.state.bright > 0
      ? toned(b.colors.belly, 0.1 * b.state.bright)
      : b.colors.belly,
    0.1,
  );
  const m = project(CAMERA, pouch.mouth);
  return group({ key: "pouch" }, [
    polygon(pts, { key: "sac", ...painted(b.outline)(fill) }),
    // Its edge, where it stands out from the tail.
    path(P.smooth(pouch.outer.map((p) => project(CAMERA, p))), {
      key: "edge",
      color: b.outline ?? toned(fill, -0.18),
      width: 0.003 * LENGTH,
      cap: "round",
    }),
    ellipse(0.012 * LENGTH, 0.005 * LENGTH, {
      key: "opening",
      at: m,
      fill: toned(fill, -0.45),
      stroke: null,
    }),
  ]);
}

/** How many eggs and young are drawn: a few for the many. */
const EGGS = 9;
const YOUNG = 9;

/** The eggs going into a seahorse's pouch, or glued under a seadragon's tail. */
function drawEggs(
  b: SyngnathidBuild,
  body: Body,
  pouch: Pouch | null,
): Element | null {
  const d = b.brood;
  const r = 0.0085 * LENGTH;
  const els: Element[] = [];
  if (pouch !== null) {
    if (d <= 0 || d >= 1) {
      return null;
    }
    // A string of eggs passing into the pouch's opening, from in front.
    for (let i = 0; i < EGGS; i++) {
      const f = d * 1.8 - (i / EGGS) * 0.8;
      if (f <= 0 || f >= 1) {
        continue;
      }
      const p = add3(pouch.mouth, scale3(pouch.out, (1 - f) * 0.14 * LENGTH));
      els.push(
        ellipse(r, r, {
          key: `e${i}`,
          at: project(CAMERA, p),
          ...painted(b.outline)(b.colors.eggs),
        }),
      );
    }
    return els.length === 0 ? null : group({ key: "eggs" }, els);
  }
  if (b.form !== "seadragon" || b.sex !== "male" || d <= 0) {
    return null;
  }
  // Glued in rows to the underside of the tail behind the anal fin,
  // placed front to back; hatching, front to back too.
  const { pl } = body;
  const tr = b.trunkRings;
  const from = pl.rings[tr + 2]!.s0;
  const to = pl.rings[tr + 12]!.s1;
  const n = 2 * EGGS;
  for (let i = 0; i < n; i++) {
    const u = Math.floor(i / 2) / (EGGS - 1);
    const placed = d >= 1 || u <= d * 1.05;
    const hatched = d > 1 && u < (d - 1) * 1.05;
    if (!placed || hatched) {
      continue;
    }
    const x = stationAt(body, lerp(from, to, u));
    const p = surface(x, i % 2 === 0 ? 168 : -168, 1.12);
    if (i % 2 === 0) {
      // The far row, behind the near one.
      els.unshift(
        ellipse(r, r, {
          key: `e${i}`,
          at: project(CAMERA, p),
          fill: toned(b.colors.eggs, -0.12),
          stroke: null,
        }),
      );
    } else {
      els.push(
        ellipse(r, r, {
          key: `e${i}`,
          at: project(CAMERA, p),
          ...painted(b.outline)(b.colors.eggs),
        }),
      );
    }
  }
  return els.length === 0 ? null : group({ key: "eggs" }, els);
}

/** Where the young are, born: out of the pouch, or hatched from under the tail, drifting off. */
function youngAt(
  b: SyngnathidBuild,
  body: Body,
  pouch: Pouch | null,
): { p: V3; tilt: number }[] {
  const d = b.brood - 1;
  if (d <= 0 || b.sex !== "male") {
    return [];
  }
  const out: { p: V3; tilt: number }[] = [];
  if (pouch !== null) {
    for (let i = 0; i < YOUNG; i++) {
      const t0 = (i / YOUNG) * 0.75;
      const f = clamp((d - t0) / 0.25);
      if (f <= 0) {
        continue;
      }
      const a = lerp(-55, 55, (i * 0.618) % 1) * RAD;
      const dir: V3 = [
        pouch.out[0] * libm.cos(a) - pouch.out[2] * libm.sin(a),
        0,
        pouch.out[0] * libm.sin(a) + pouch.out[2] * libm.cos(a),
      ];
      const dist = (0.05 + 0.2 * ((i * 0.381) % 1)) * LENGTH * smoothstep(f);
      out.push({
        p: add3(pouch.mouth, scale3(dir, dist)),
        tilt: lerp(-25, 25, (i * 0.7) % 1),
      });
    }
    return out;
  }
  const { pl } = body;
  const tr = b.trunkRings;
  const from = pl.rings[tr + 2]!.s0;
  const to = pl.rings[tr + 12]!.s1;
  for (let i = 0; i < YOUNG; i++) {
    const u = i / (YOUNG - 1);
    const f = clamp((d - u) / 0.3 + 0.2);
    if (d < u * 0.95) {
      continue;
    }
    const x = stationAt(body, lerp(from, to, u));
    const base = surface(x, 180, 1.2);
    const away = norm3(
      add3(scale3(x.u, -1), scale3(x.t, lerp(-0.5, 0.5, (i * 0.618) % 1))),
    );
    out.push({
      p: add3(base, scale3(away, (0.03 + 0.12 * smoothstep(f)) * LENGTH)),
      tilt: lerp(-20, 20, (i * 0.7) % 1),
    });
  }
  return out;
}

/** A newborn, a tiny one of its kind. */
function drawYoung(
  b: SyngnathidBuild,
  at: { p: V3; tilt: number },
  i: number,
): Element {
  const c = project(CAMERA, at.p);
  const size = (b.form === "seahorse" ? 0.085 : 0.1) * LENGTH;
  const a = at.tilt * RAD;
  const rot = (v: Vec): Vec => [
    c[0] + (v[0] * libm.cos(a) - v[1] * libm.sin(a)) * size,
    c[1] + (v[0] * libm.sin(a) + v[1] * libm.cos(a)) * size,
  ];
  const color = toned(b.colors.body, -0.05);
  const w = 0.11 * size;
  if (b.form === "seahorse") {
    const spine = (
      [
        [0.08, 0.36],
        [-0.06, 0.3],
        [-0.1, 0.12],
        [-0.05, -0.1],
        [-0.04, -0.3],
        [0.06, -0.42],
        [0.12, -0.34],
        [0.06, -0.28],
      ] as Vec[]
    ).map(rot);
    return group({ key: `y${i}` }, [
      path(P.smooth(spine), {
        key: "body",
        color,
        width: w,
        cap: "round",
        join: "round",
      }),
      line(rot([0.06, 0.36]), rot([0.28, 0.34]), {
        key: "snout",
        color,
        width: 0.45 * w,
        cap: "round",
      }),
      ellipse(0.85 * w, 0.85 * w, {
        key: "head",
        at: rot([0.04, 0.36]),
        fill: color,
        stroke: null,
      }),
    ]);
  }
  const spine = (
    [
      [0.12, 0.02],
      [-0.1, 0],
      [-0.4, -0.06],
      [-0.6, -0.16],
    ] as Vec[]
  ).map(rot);
  return group({ key: `y${i}` }, [
    path(P.smooth(spine), {
      key: "body",
      color,
      width: 0.8 * w,
      cap: "round",
      join: "round",
    }),
    line(rot([0.1, 0.03]), rot([0.42, -0.06]), {
      key: "snout",
      color,
      width: 0.4 * w,
      cap: "round",
    }),
    ellipse(0.75 * w, 0.75 * w, {
      key: "head",
      at: rot([0.1, 0.03]),
      fill: color,
      stroke: null,
    }),
  ]);
}

/** The small crustacean a strike takes, drawn in to the mouth at the top of the flick. */
function preyAt(b: SyngnathidBuild): V3 | null {
  if (b.strike === 0) {
    return null;
  }
  const { phase } = cycle(b.strike);
  if (phase >= 0.3) {
    return null;
  }
  const up = solveTip({ ...b, strike: 0.3 });
  const start = add3(up, [0.035 * LENGTH, 0, 0.012 * LENGTH]);
  return lerp3(start, up, libm.pow(smoothstep(phase / 0.3), 2));
}

/** The snout's tip. */
function solveTip(b: SyngnathidBuild): V3 {
  return bodyOf(b).st[0]!.p;
}

function drawPrey(p: V3): Element {
  const c = project(CAMERA, p);
  const r = 0.007 * LENGTH;
  const color = "#d8cba8";
  return group({ key: "prey" }, [
    ellipse(r * 1.5, r, { key: "body", at: c, fill: color, stroke: null }),
    line([c[0] + r, c[1] + 0.3 * r], [c[0] + 3 * r, c[1] + 1.6 * r], {
      key: "a1",
      color,
      width: 0.0018 * LENGTH,
    }),
    line([c[0] + r, c[1] + 0.3 * r], [c[0] + 3.2 * r, c[1] - 0.6 * r], {
      key: "a2",
      color,
      width: 0.0018 * LENGTH,
    }),
  ]);
}

function drawStem(body: Body): Element {
  const { stem } = body;
  const a = project(CAMERA, [stem.x, stem.y, stem.z0]);
  const z = project(CAMERA, [stem.x, stem.y, stem.z1]);
  const color = "#6d8a3c";
  return group({ key: "holdfast" }, [
    path(P.polyline([a, z]), {
      key: "stem",
      color,
      width: 2 * stem.r,
      cap: "round",
    }),
    line([a[0] - 0.3 * stem.r, a[1]], [z[0] - 0.3 * stem.r, z[1]], {
      key: "vein",
      color: toned(color, -0.15),
      width: 0.3 * stem.r,
    }),
  ]);
}

export function drawSyngnathid(b: SyngnathidBuild): Element[] {
  const body = bodyOf(b);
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
      a: project(CAMERA, a.p),
      b: project(CAMERA, z.p),
      r: Math.max(a.rx, a.ry, z.rx, z.ry),
      da: depthOf(CAMERA, a.p),
      db: depthOf(CAMERA, z.p),
      at: s[j]! * LENGTH,
      reach: 2.4 * R + (s[j + 1]! - s[j]!) * LENGTH,
    });
  }
  const { order, over } = drawOrder(items);
  const color = bodyColor(b);
  const styles: SegmentStyle[] = [];
  for (let j = 0; j < n - 1; j++) {
    styles.push({
      part: regionAt(pl, (s[j]! + s[j + 1]!) / 2),
      skin: color,
      pieces: piecesOf(b, pl, s[j]!, s[j + 1]!, j),
      tone: toneAt(st[j]!.p),
    });
  }
  const segs = drawSegments(CAMERA, st, styles, order, over, tone, b.outline, {
    tol: TOL,
  });
  const out: Element[] = [];
  const leaves = leavesOf(b, pl);
  const leafK = (l: Leaf) => toneAt(surface(stationAt(body, l.s), l.theta));
  const far = leaves.map((l, i) => ({ l, i })).filter(({ l }) => l.theta > 0);
  const near = leaves.map((l, i) => ({ l, i })).filter(({ l }) => l.theta < 0);
  if (far.length > 0) {
    out.push(
      group(
        { key: "leavesFar" },
        far.map(({ l, i }) => drawLeaf(b, body, l, i, tone, leafK(l) - 0.4)),
      ),
    );
  }
  const fins = b.colors.fin;
  const pf = pectoralFin(b, body, 1);
  out.push(
    drawFan(
      "pectoralFinFar",
      pf.bases,
      pf.tips,
      pf.side,
      fins,
      tone,
      -0.5,
      b.outline,
    ),
  );
  const df = dorsalFin(b, body);
  out.push(
    drawFan("dorsalFin", df.bases, df.tips, df.side, fins, tone, 0, b.outline),
  );
  const af = analFin(b, body);
  out.push(
    drawFan("analFin", af.bases, af.tips, af.side, fins, tone, 0, b.outline),
  );
  // Wound round the stem, the tail passes behind it and in front by turns.
  const gripping = b.state.grip > 0;
  const behind = (j: number) =>
    gripping &&
    s[j]! > body.gripFrom &&
    (st[j]!.p[1] + st[j + 1]!.p[1]) / 2 > 0;
  for (const j of order) {
    if (behind(j)) {
      out.push(segs.get(j)!);
    }
  }
  if (gripping) {
    out.push(drawStem(body));
  }
  for (const j of order) {
    if (!behind(j)) {
      out.push(segs.get(j)!);
    }
  }
  const dots = drawDots(b, body);
  if (dots !== null) {
    out.push(dots);
  }
  if (b.coronet) {
    out.push(drawCoronet(b, body, tone));
  }
  out.push(drawEye(b, body));
  const pouch = pouchOf(b, body);
  if (pouch !== null) {
    out.push(drawPouch(b, pouch, tone));
  }
  const pn = pectoralFin(b, body, -1);
  out.push(
    drawFan(
      "pectoralFin",
      pn.bases,
      pn.tips,
      pn.side,
      fins,
      tone,
      0.2,
      b.outline,
    ),
  );
  if (near.length > 0) {
    out.push(
      group(
        { key: "leaves" },
        near.map(({ l, i }) => drawLeaf(b, body, l, i, tone, leafK(l))),
      ),
    );
  }
  const eggs = drawEggs(b, body, pouch);
  if (eggs !== null) {
    out.push(eggs);
  }
  const young = youngAt(b, body, pouch);
  if (young.length > 0) {
    out.push(
      group(
        { key: "young" },
        young.map((y, i) => drawYoung(b, y, i)),
      ),
    );
  }
  const prey = preyAt(b);
  if (prey !== null) {
    out.push(drawPrey(prey));
  }
  const flip = b.facing === "left" ? -1 : 1;
  const q = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: "syngnathid",
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && q === 1 ? {} : { scale: [flip * q, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      b.outline === undefined ? out : [silhouette(out, b.outline), ...out],
    ),
  ];
}

function turnedX(
  turn: NonNullable<SyngnathidBuild["turn"]>,
  x: number,
): number {
  return (x - turn.about) * turn.squash + turn.about + turn.shift * turn.squash;
}

// ----- Anchors, measures and the box ---------------------------------------------------

export function syngnathidAnchors(b: SyngnathidBuild): Record<string, Vec> {
  const body = bodyOf(b);
  const { st, pl } = body;
  const trunk = stationAt(body, lerp(pl.head, pl.trunk, 0.55));
  const headSt = stationAt(body, lerp(pl.snout, pl.head, 0.8));
  const df = dorsalFin(b, body);
  const pf = pectoralFin(b, body, -1);
  const out: Record<string, Vec> = {
    mouth: project(CAMERA, st[0]!.p),
    snout: project(CAMERA, stationAt(body, pl.snout * 0.5).p),
    eye: project(
      CAMERA,
      surface(stationAt(body, lerp(pl.snout, pl.head, 0.62)), -78, 0.95),
    ),
    head: project(CAMERA, surface(headSt, -40)),
    body: project(CAMERA, surface(trunk, -90)),
    tail: project(CAMERA, st.at(-1)!.p),
    dorsalFin: project(CAMERA, df.tips[Math.floor(df.tips.length / 2)]!),
    pectoralFin: project(CAMERA, pf.tips[Math.floor(pf.tips.length / 2)]!),
  };
  if (b.coronet) {
    out["coronet"] = project(
      CAMERA,
      add3(
        stationAt(body, pl.head - 0.004).p,
        scale3(
          stationAt(body, pl.head - 0.004).u,
          stationAt(body, pl.head - 0.004).ry + 0.02 * LENGTH,
        ),
      ),
    );
  }
  const pouch = pouchOf(b, body);
  if (pouch !== null) {
    out["pouch"] = project(CAMERA, pouch.outer[6]!);
  }
  const leaves = leavesOf(b, pl).filter((l) => l.theta < 0);
  if (leaves.length > 0) {
    const l = leaves[3]!;
    out["leaves"] = project(
      CAMERA,
      surface(stationAt(body, l.s), l.theta, 1.6),
    );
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

/** How far each dorsal fin ray leans toward the viewer, front to back. */
export function syngnathidFinTilts(b: SyngnathidBuild): number[] {
  return dorsalFin(b, bodyOf(b)).side;
}

/** What the drawing measures, as a species' counts and proportions give them. */
export function syngnathidMeasures(b: SyngnathidBuild): Record<string, number> {
  const pl = planOf(b);
  return {
    // The snout over the head's whole length, snout tip to the back of the skull.
    snoutOverHead: pl.snout / pl.head,
    trunkRings: pl.rings.filter((r) => r.region === "body").length,
    tailRings: pl.rings.filter((r) => r.region === "tail").length,
    trunk: pl.trunk - pl.head,
    tail: 1 - pl.trunk,
  };
}

function reach(b: SyngnathidBuild): Vec[] {
  const body = bodyOf(b);
  const pts: Vec[] = [];
  for (const x of body.st) {
    const c = project(CAMERA, x.p);
    const R = Math.max(x.rx, x.ry);
    pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
  }
  for (const f of [
    dorsalFin(b, body),
    pectoralFin(b, body, 1),
    pectoralFin(b, body, -1),
  ]) {
    for (const p of f.tips) {
      pts.push(project(CAMERA, p));
    }
  }
  if (b.coronet) {
    const x = stationAt(body, body.pl.head);
    pts.push(project(CAMERA, add3(x.p, scale3(x.u, x.ry + 0.035 * LENGTH))));
  }
  for (const l of leavesOf(b, body.pl)) {
    const x = stationAt(body, l.s);
    const a = l.theta * RAD;
    const nrm = norm3(add3(scale3(x.u, libm.cos(a)), scale3(x.l, libm.sin(a))));
    const dir = norm3(add3(nrm, scale3(x.t, -0.55)));
    const c = project(
      CAMERA,
      add3(surface(x, l.theta, 0.9), scale3(dir, l.len * 1.05)),
    );
    const r = 0.35 * l.len;
    pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
  }
  const pouch = pouchOf(b, body);
  if (pouch !== null) {
    pts.push(...pouch.outer.map((p) => project(CAMERA, p)));
  }
  if (b.state.grip > 0) {
    const { stem } = body;
    pts.push(
      project(CAMERA, [stem.x - stem.r, 0, stem.z0 - stem.r]),
      project(CAMERA, [stem.x + stem.r, 0, stem.z1 + stem.r]),
    );
  }
  const r = 0.01 * LENGTH;
  for (const y of youngAt(b, body, pouch)) {
    const c = project(CAMERA, y.p);
    const h = 0.6 * (b.form === "seahorse" ? 0.07 : 0.09) * LENGTH;
    pts.push([c[0] - h, c[1] - h], [c[0] + h, c[1] + h]);
  }
  if (pouch !== null && b.brood > 0 && b.brood < 1) {
    const p = project(
      CAMERA,
      add3(pouch.mouth, scale3(pouch.out, 0.14 * LENGTH)),
    );
    pts.push([p[0] - r, p[1] - r], [p[0] + r, p[1] + r]);
  }
  const prey = preyAt(b);
  if (prey !== null) {
    const c = project(CAMERA, prey);
    pts.push([c[0] - 4 * r, c[1] - 2 * r], [c[0] + 4 * r, c[1] + 2 * r]);
  }
  return pts;
}

/**
 * The layout box: what it draws, held still through a beat of its fins,
 * a strike, and every mood; the stem, the eggs and the young only while
 * they are drawn.
 */
export function syngnathidBounds(
  b: SyngnathidBuild,
): readonly [number, number, number, number] {
  const pts: Vec[] = [];
  const base = { ...b, facing: "right" as const };
  const phases = [0, 0.25, 0.5, 0.75];
  for (const state of [...Object.values(SYNGNATHID_MOODS[b.form]), b.state]) {
    // The stem only while the tail holds it.
    const kept = { ...state, grip: b.state.grip > 0 ? state.grip : 0 };
    for (const ph of phases) {
      pts.push(
        ...reach({
          ...base,
          state: kept,
          swim: b.swim === 0 ? 0 : 1 + ph,
          strike: b.strike === 0 ? 0 : 1 + ph * 0.4,
        }),
      );
    }
  }
  pts.push(...reach(base));
  const pad = 0.03;
  const box: [number, number, number, number] = [
    Math.min(...pts.map((p) => p[0])) - pad,
    Math.min(...pts.map((p) => p[1])) - pad,
    Math.max(...pts.map((p) => p[0])) + pad,
    Math.max(...pts.map((p) => p[1])) + pad,
  ];
  return b.facing === "left" ? mirrored(box) : box;
}

function absentOf(b: SyngnathidBuild): Record<string, string> {
  const out: Record<string, string> = {};
  const seahorse = b.form === "seahorse";
  if (!seahorse) {
    out["pouch"] =
      `a seadragon has no brood pouch: the male carries the eggs glued under his tail, "eggs", as "brood" runs from 0 to 1`;
    out["coronet"] =
      `a seadragon has no coronet: it is a seahorse's crown of spines, "form": "seahorse"`;
  } else {
    out["leaves"] =
      `a seahorse has no leafy appendages: they are a seadragon's, "form": "seadragon"`;
    out["leavesFar"] = out["leaves"];
    if (b.sex === "female") {
      out["pouch"] =
        `a female seahorse has no brood pouch: the male carries the eggs, "sex": "male"`;
    }
  }
  if (!seahorse && b.q.leaves === 0) {
    out["leaves"] =
      `this seadragon is drawn without leafy appendages: give "proportions": {"leaves": 1}`;
    out["leavesFar"] = out["leaves"];
  }
  if (!b.coronet && seahorse) {
    out["coronet"] = `drawn without a coronet: give "coronet": true`;
  }
  const d = b.brood;
  if (b.sex === "female") {
    out["eggs"] =
      `a female passes her eggs to the male, and carries none: give "sex": "male" and "brood"`;
    out["young"] =
      `the male gives birth: give "sex": "male" and "brood" from 1 to 2`;
  } else {
    if (seahorse && (d <= 0 || d >= 1)) {
      out["eggs"] =
        d >= 1
          ? `the eggs are inside the pouch, out of sight: they show going in as "brood" runs from 0 to 1`
          : `no eggs yet: they pass into the pouch as "brood" runs from 0 to 1`;
    }
    if (!seahorse && d <= 0) {
      out["eggs"] =
        `no eggs yet: they are placed under the tail as "brood" runs from 0 to 1`;
    }
    if (!seahorse && d >= 2) {
      out["eggs"] =
        `the eggs have all hatched: they show as "brood" runs from 0 to 2`;
    }
    if (d <= 1) {
      out["young"] = `no young yet: they are born as "brood" runs from 1 to 2`;
    }
  }
  if (b.strike === 0 || cycle(b.strike).phase >= 0.3) {
    out["prey"] =
      `the prey shows as a strike begins: "strike" counts strikes, each taking one in, so give it a fraction past a whole number, as 0.1`;
  }
  if (b.state.grip === 0) {
    out["holdfast"] = seahorse
      ? `the seagrass the tail holds shows with mood "holding", or "grip" above 0`
      : `a seadragon's tail does not wind round a stem as a seahorse's does`;
  }
  return out;
}

// ----- Props -------------------------------------------------------------------------

const DEFAULTS: Readonly<Record<SyngnathidForm, SyngnathidProportions>> = {
  seahorse: {
    snout: 0.085,
    head: 0.085,
    trunk: 0.25,
    depth: 0.15,
    fin: 0.07,
    leaves: 0,
  },
  seadragon: {
    snout: 0.13,
    head: 0.07,
    trunk: 0.22,
    depth: 0.11,
    fin: 0.05,
    leaves: 1,
  },
};

const proportions = z
  .object({
    snout: z.number().min(0.03).max(0.25).optional(),
    head: z.number().min(0.03).max(0.2).optional(),
    trunk: z.number().min(0.12).max(0.45).optional(),
    depth: z.number().min(0.04).max(0.3).optional(),
    fin: z.number().min(0.02).max(0.15).optional(),
    leaves: z.number().min(0).max(1.5).optional(),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(SYNGNATHID_FORMS).default("seahorse"),
  sex: z.enum(["male", "female"]).default("male"),
  trunkRings: z.number().int().optional(),
  tailRings: z.number().int().optional(),
  coronet: z.boolean().optional(),
  markings: z.array(z.enum(SYNGNATHID_MARKINGS)).optional(),
  proportions,
  curl: z.number().optional(),
  color: z.string().optional(),
  belly: z.string().optional(),
  finColor: z.string().optional(),
  markColor: z.string().optional(),
  leafColor: z.string().optional(),
  eggColor: z.string().optional(),
  iris: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("calm"),
  point: z.number().optional(),
  bright: z.number().optional(),
  grip: z.number().optional(),
  swim: z.number().default(0),
  strike: z.number().default(0),
  brood: z.number().default(0),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const COLOR: Readonly<Record<SyngnathidForm, string>> = {
  seahorse: "#c98a3e",
  seadragon: "#c4a043",
};

function refuse(p: Props): void {
  const moods = SYNGNATHID_MOODS[p.form];
  if (moods[p.mood] === undefined) {
    const all = Object.keys(moods);
    throw new RenderError(
      p.form === "seadragon" && SYNGNATHID_MOODS.seahorse[p.mood] !== undefined
        ? `a seadragon has no mood "${p.mood}": ${p.mood === "holding" ? "its tail does not wind round a stem as a seahorse's does" : "no source describes its courtship to draw"}; its moods are ${all.join(", ")}`
        : `there is no mood "${p.mood}"${suggest(p.mood, all)}; a ${p.form}'s moods are ${all.join(", ")}`,
      "mood",
    );
  }
  if (p.form === "seadragon") {
    if (p.grip !== undefined && p.grip !== 0) {
      throw new RenderError(
        `"grip" winds a seahorse's tail round a stem, and a seadragon's tail does not wind round one: give "form": "seahorse", or leave "grip" out`,
        "grip",
      );
    }
    if (p.curl !== undefined) {
      throw new RenderError(
        `"curl" coils a seahorse's tail under it, and a seadragon's trails: give "form": "seahorse", or leave "curl" out`,
        "curl",
      );
    }
    if (p.coronet === true) {
      throw new RenderError(
        `"coronet" is a seahorse's crown of spines, and a seadragon has none: give "form": "seahorse", or leave "coronet" out`,
        "coronet",
      );
    }
  } else if (p.proportions.leaves !== undefined && p.proportions.leaves !== 0) {
    throw new RenderError(
      `"leaves" sizes a seadragon's leafy appendages, and a seahorse has none: give "form": "seadragon", or leave "leaves" out`,
      "proportions",
    );
  }
  if (p.brood !== 0 && p.sex === "female") {
    throw new RenderError(
      `"brood" shows a male taking the eggs and giving birth, and a female passes her eggs to him: give "sex": "male", or leave "brood" out`,
      "brood",
    );
  }
  if (p.brood < 0 || p.brood > 2) {
    throw new RenderError(
      `"brood" runs from 0 (no eggs) through 1 (the eggs passed to the male) to 2 (the young born), not ${p.brood}`,
      "brood",
    );
  }
  if (p.trunkRings !== undefined && (p.trunkRings < 8 || p.trunkRings > 24)) {
    throw new RenderError(
      `"trunkRings" is drawn from 8 to 24, not ${p.trunkRings}`,
      "trunkRings",
    );
  }
  if (p.tailRings !== undefined && (p.tailRings < 20 || p.tailRings > 70)) {
    throw new RenderError(
      `"tailRings" is drawn from 20 to 70, not ${p.tailRings}`,
      "tailRings",
    );
  }
  for (const k of ["swim", "strike"] as const) {
    if (p[k] < 0) {
      throw new RenderError(`"${k}" counts from 0, not ${p[k]}`, k);
    }
  }
  const d = DEFAULTS[p.form];
  const q = {
    snout: p.proportions.snout ?? d.snout,
    head: p.proportions.head ?? d.head,
    trunk: p.proportions.trunk ?? d.trunk,
  };
  if (q.snout + q.head + q.trunk > 0.7) {
    throw new RenderError(
      `the snout, head and trunk together leave the tail too short: they come to ${(q.snout + q.head + q.trunk).toFixed(2)} of the length, and are drawn up to 0.7`,
      "proportions",
    );
  }
}

function buildOf(p: Props): SyngnathidBuild {
  refuse(p);
  const m = SYNGNATHID_MOODS[p.form][p.mood]!;
  const d = DEFAULTS[p.form];
  const q = Object.fromEntries(
    Object.entries(d).map(([k, v]) => [
      k,
      (p.proportions as Record<string, number | undefined>)[k] ?? v,
    ]),
  ) as unknown as SyngnathidProportions;
  const body = named(p.color ?? COLOR[p.form], {});
  const seahorse = p.form === "seahorse";
  return {
    form: p.form,
    sex: p.sex,
    trunkRings: p.trunkRings ?? (seahorse ? 11 : 18),
    tailRings: p.tailRings ?? (seahorse ? 36 : 43),
    coronet: p.coronet ?? seahorse,
    markings: p.markings ?? [],
    q,
    curl: seahorse ? clamp(p.curl ?? 0.8) : 0,
    colors: {
      body,
      belly: p.belly === undefined ? toned(body, 0.1) : named(p.belly, {}),
      fin: p.finColor === undefined ? toned(body, 0.3) : named(p.finColor, {}),
      marks: p.markColor === undefined ? "#f2ece0" : named(p.markColor, {}),
      leaves:
        p.leafColor === undefined ? toned(body, -0.05) : named(p.leafColor, {}),
      eggs:
        p.eggColor === undefined
          ? seahorse
            ? "#e8913f"
            : "#e58aa0"
          : named(p.eggColor, {}),
      iris: p.iris === undefined ? toned(body, 0.15) : named(p.iris, {}),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: {
      point: clamp(p.point ?? m.point),
      bright: clamp(p.bright ?? m.bright),
      grip: clamp(p.grip ?? m.grip),
    },
    swim: p.swim,
    strike: p.strike,
    brood: p.brood,
    facing: p.facing,
  };
}

function buildIn(p: Props, ctx: RenderContext | undefined): SyngnathidBuild {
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
  const about = middle(syngnathidBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(syngnathidBounds(b)) },
  };
}

/** The build a species' props make, for its measures and tests. */
export function syngnathidBuild(
  given: Record<string, unknown>,
): SyngnathidBuild {
  return buildOf(props.parse(given));
}

export const Syngnathid = component({
  describe:
    "A seahorse or a seadragon, built from its parts, from the side: a body of bony rings, not scales, a long tubular snout with a tiny mouth at its end, and no tail fin. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: seahorse (upright, the head at an angle to the trunk, a coronet of spines on top of the head, the tail curled under it, prehensile) or seadragon (lying along the water, the tail trailing; proportions.leaves hangs leaf-like lobes of skin from its spines). sex: male (the default; a seahorse's brood pouch on the front of his tail) or female. trunkRings, tailRings. coronet: true or false. markings: lines (pale, along the head and neck), dots (pale, on the tail), bands (thin pale lines across the trunk). proportions: snout, head (the head behind the snout), trunk, depth, fin (the dorsal fin's height), all over the length, and leaves. curl: how tightly a seahorse's tail curls, 0 to 1. color, belly (the paler front), finColor, markColor, leafColor, eggColor, iris. mood: a seahorse's calm, holding (its tail wound round a stem of seagrass) or courting (the head pointed up, the colors brightened); a seadragon's calm; or drive point, bright and grip (a seahorse's), 0 to 1, each winning over the mood. swim counts beats of the dorsal fin, a wave running down it from front to back, the pectoral fins behind the eyes fluttering too: it hovers, so move the node to travel. strike counts pivot-feeding strikes: the head flicks up and the snout takes in a small crustacean. brood (a male's) runs from 0 through 1, the eggs passed to him (into a seahorse's pouch; glued under a seadragon's tail), to 2, the young born and drifting off. facing: right or left. Anchors: mouth, snout, eye, head, coronet, body, tail, dorsalFin, pectoralFin, pouch, leaves. Keyed parts: snout, head, eye, coronet, body, tail, rings, belly, lines, dots, bands, dorsalFin, pectoralFin, pectoralFinFar, analFin, pouch, eggs, young, leaves, leavesFar, holdfast, prey.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawSyngnathid(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => syngnathidAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => syngnathidBounds(buildOf(p)),
});
