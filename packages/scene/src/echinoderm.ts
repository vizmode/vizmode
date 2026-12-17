/**
 * Echinoderm: sea stars, brittle stars and sea urchins, from one plan.
 * Every echinoderm is built on five: five ambulacra run out from the
 * mouth on the underside (the oral face) toward the top (the aboral
 * face), and along each runs a radial canal of the water vascular
 * system, whose tube feet come out through the skeleton in rows. The
 * system opens to the sea through one sieve plate, the madreporite, on
 * the aboral face, from which a stone canal runs down to a ring canal
 * round the mouth, and from that the radial canals run out.
 *
 * - a sea star's ambulacra run out along its arms, the tube feet in a
 *   groove under each, and it creeps on them; it feeds by turning its
 *   stomach out through its mouth;
 * - a brittle star's arms are jointed columns of ossicles, set off from
 *   a small disc, and it walks by rowing them; its tube feet have no
 *   suckers;
 * - a sea urchin is a star whose ambulacra are folded up over a globe,
 *   from the mouth below to the anus on top, so its tube feet come out in
 *   five bands between the spines, and it chews with five teeth.
 *
 * Seen in three dimensions: x forward (where the animal heads), y to
 * its left, z up from the oral face. A star and a brittle star are R = 2
 * from the center to an arm's tip; an urchin's test is 2 across.
 * notebooks/assets.md says where each number comes from.
 */

import { INTERIOR, silhouette, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { madeBy, makerOf } from "./element.ts";
import { RenderError } from "./flatten.ts";
import { keptPart } from "./memo.ts";
import type { Pointed } from "./points.ts";
import {
  drivePoint,
  driveSteps,
  keptPoints,
  pointAt,
  pointsOf,
} from "./points.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import type { Grid, Look, Sheet } from "./shell.ts";
import { ccwOf, litBy, nearness, onPage, regions, sampled } from "./shell.ts";
import { Slots } from "./slots.ts";
import { suggest } from "./suggest.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3, sub3 } from "./tube.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;

/** A star's and a brittle star's reach, center to arm tip. */
export const REACH = 2;
/** An urchin's test, across. */
export const TEST = 2;

export const ECHINODERM_FORMS = ["star", "brittle", "urchin"] as const;
export type EchinodermForm = (typeof ECHINODERM_FORMS)[number];

export const ECHINODERM_VIEWS = ["side", "above", "below"] as const;
export type EchinodermView = (typeof ECHINODERM_VIEWS)[number];

const CALLED: Readonly<Record<EchinodermForm, string>> = {
  star: "a sea star",
  brittle: "a brittle star",
  urchin: "a sea urchin",
};

/** The view each form is drawn from unless told: a star from above, as a field guide shows it; an urchin from the side. */
const DEFAULT_VIEW: Readonly<Record<EchinodermForm, EchinodermView>> = {
  star: "above",
  brittle: "above",
  urchin: "side",
};

/** Degrees above the ground the side view looks from: judged, as each is photographed. */
const ELEVATION: Readonly<Record<EchinodermForm, number>> = {
  star: 28,
  brittle: 30,
  urchin: 14,
};

// ----- Moods and counts -------------------------------------------------------------------

export interface EchinodermState {
  /** How far the tube feet are out. */
  readonly feet: number;
  /** A star's leading arm, its tip raised to feel ahead. */
  readonly lift: number;
  /** A star's disc raised over its food, the arms arched round it. */
  readonly hump: number;
  /** A star's stomach turned out through its mouth. */
  readonly evert: number;
  /** A brittle star's arms raised into the water to feed. */
  readonly raise: number;
  /** An urchin's spines raised and spread. */
  readonly erect: number;
  /** An urchin's teeth parted. */
  readonly bite: number;
}

const REST: EchinodermState = {
  feet: 0,
  lift: 0,
  hump: 0,
  evert: 0,
  raise: 0,
  erect: 0,
  bite: 0,
};

export const ECHINODERM_MOODS: Readonly<
  Record<EchinodermForm, Readonly<Record<string, EchinodermState>>>
> = {
  star: {
    calm: { ...REST, feet: 0.45 },
    alert: { ...REST, feet: 1, lift: 1 },
    feeding: { ...REST, feet: 0.6, hump: 1, evert: 1 },
  },
  brittle: {
    calm: { ...REST, feet: 0.5 },
    feeding: { ...REST, feet: 1, raise: 1 },
  },
  urchin: {
    calm: { ...REST, feet: 0.6, erect: 0.3 },
    alert: { ...REST, feet: 0.2, erect: 1 },
    feeding: { ...REST, feet: 1, erect: 0.2, bite: 1 },
  },
};

export type EchinodermCount = "crawl" | "chew";

export const COUNTS: Readonly<
  Record<EchinodermForm, readonly EchinodermCount[]>
> = {
  star: ["crawl"],
  brittle: ["crawl"],
  urchin: ["crawl", "chew"],
};

// ----- The build --------------------------------------------------------------------------

export interface EchinodermColors {
  readonly body: string;
  readonly oral: string;
  readonly spine: string;
  readonly foot: string;
  readonly madreporite: string;
  readonly eye: string;
  readonly stomach: string;
  readonly band: string;
}

/** What is measured on the animal, each over its reach (a star's R) or its test's width. */
export interface EchinodermShape {
  /** A star's and a brittle star's arms. */
  readonly arms: number;
  /** A star's or brittle star's disc: r over R, center to the margin between two arms. */
  readonly disc: number;
  /** A star's arm, its width where it leaves the disc, over R; a brittle star's, at its base. */
  readonly arm: number;
  /** A star's arm tip, its width over the arm's at its base. */
  readonly tip: number;
  /** A star's thickness at the disc, over R; an urchin's test, its height over its width. */
  readonly height: number;
  /** A star's madreporite, its distance from the center over r. */
  readonly madreporite: number;
  /** A tube foot's length out, over R or the test's width. */
  readonly feet: number;
  /** An urchin's longest spines, a brittle star's arm spines, over the test's width or the arm's. */
  readonly spines: number;
  /** An urchin's peristome, over the test's width. */
  readonly peristome: number;
}

export type Pattern = "row" | "net";
export type Section = "none" | "along";

export interface EchinodermBuild {
  readonly form: EchinodermForm;
  readonly shape: EchinodermShape;
  readonly pattern: Pattern;
  /** Rows of tube feet in each arm's groove: two or four. */
  readonly rows: number;
  readonly colors: EchinodermColors;
  readonly outline?: string;
  readonly state: EchinodermState;
  readonly crawl: number;
  readonly chew: number;
  readonly view: EchinodermView;
  /** Radians the animal is turned about its axis from heading right. */
  readonly heading: number;
  readonly section: Section;
}

// ----- Frames -----------------------------------------------------------------------------

/** The world as a view sees it: page right, page up, toward the viewer. */
function worldLook(b: EchinodermBuild): Look {
  if (b.view === "above") {
    return { r: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] };
  }
  if (b.view === "below") {
    // From underneath: the animal's left falls toward the page's foot.
    return { r: [1, 0, 0], u: [0, -1, 0], v: [0, 0, -1] };
  }
  const e = ELEVATION[b.form] * DEG;
  const [c, s] = [libm.cos(e), libm.sin(e)];
  return { r: [1, 0, 0], u: [0, s, c], v: [0, -c, s] };
}

/**
 * An angle's cosine and sine, the last few kept: a figure turns most
 * of its points through the same few angles, an arm's and its heading.
 */
const TURNS = new Map<number, readonly [number, number]>();

function turnOf(a: number): readonly [number, number] {
  let cs = TURNS.get(a);
  if (cs === undefined) {
    cs = [libm.cos(a), libm.sin(a)];
    if (TURNS.size >= 256) {
      TURNS.clear();
    }
    TURNS.set(a, cs);
  }
  return cs;
}

/** A way `d` long along `heading`, on the ground. */
const aheadBy = (heading: number, d: number): V3 => {
  const [c, s] = turnOf(heading);
  return [d * c, d * s, 0];
};

const aboutZ = (p: V3, a: number): V3 => {
  const [c, s] = turnOf(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
};

interface Drawn {
  /** Its elements, with what its counts move as slots (`slots`). */
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  /** What the counts move, drawn at them; the rest is drawn at rest. */
  readonly slots?: Slots<Counts>;
  /** How far the animal has moved on at a crawl, on the page; none for at rest. */
  readonly carried?: (crawl: number) => Vec;
  /** The anchors the counts move, before it is carried. */
  readonly anchorsAt?: (at: Counts) => Record<string, Vec>;
}

/** Where the counts are: what a frame of a crawl or a chew moves. */
interface Counts {
  readonly crawl: number;
  readonly chew: number;
}

const outlines = (ps: readonly Vec[][]): P.Path =>
  ps.flatMap((p) => P.polyline(ccwOf(p), true));
const lines = (ps: readonly Vec[][]): P.Path =>
  ps.flatMap((p) => P.polyline(p));

/**
 * How far, in the drawing's units, a drawn line may stray from the curve
 * it was sampled from: a third of a pixel on a star 320 px across.
 */
const TOL = 0.004;

/** A polyline through points, with those dropped the eye cannot tell are there. */
const simple = (pts: readonly Vec[], close = false): P.Path =>
  P.polyline(P.simplified(pts, TOL, true), close);

const ovalPts = (c: Vec, rx: number, ry: number, n = 12, turn = 0): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const [x, y] = [rx * libm.cos(t), ry * libm.sin(t)];
    return [
      c[0] + x * libm.cos(turn) - y * libm.sin(turn),
      c[1] + x * libm.sin(turn) + y * libm.cos(turn),
    ];
  });

/** A circle of radius `r` lying on a surface at `c` with normal `n`, as the camera sees it. */
function ringOn(k: Look, c: V3, n: V3, r: number, m = 14): Vec[] {
  const a = norm3(cross3(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const bb = cross3(n, a);
  return Array.from({ length: m }, (_, i) => {
    const t = (i / m) * TAU;
    return onPage(
      k,
      add3(c, add3(scale3(a, r * libm.cos(t)), scale3(bb, r * libm.sin(t)))),
    );
  });
}

/**
 * The same circle as `ringOn`, as the camera sees it, as four cubic arcs
 * counterclockwise: an ellipse true to within a part in two thousand of
 * its radius, where a ring of ten points falls inside it by one in
 * twenty, in two fifths of the numbers.
 */
function discOn(k: Look, c: V3, n: V3, r: number): P.Path {
  const a = norm3(cross3(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const [cx, cy] = onPage(k, c);
  const [ax, ay] = onPage(k, scale3(a, r));
  let [bx, by] = onPage(k, scale3(cross3(n, a), r));
  if (ax * by - ay * bx < 0) {
    [bx, by] = [-bx, -by];
  }
  const q = 0.5522847498;
  return new P.PathBuilder()
    .moveTo(cx + ax, cy + ay)
    .cubicTo(
      cx + ax + q * bx,
      cy + ay + q * by,
      cx + bx + q * ax,
      cy + by + q * ay,
      cx + bx,
      cy + by,
    )
    .cubicTo(
      cx + bx - q * ax,
      cy + by - q * ay,
      cx - ax + q * bx,
      cy - ay + q * by,
      cx - ax,
      cy - ay,
    )
    .cubicTo(
      cx - ax - q * bx,
      cy - ay - q * by,
      cx - bx - q * ax,
      cy - by - q * ay,
      cx - bx,
      cy - by,
    )
    .cubicTo(
      cx - bx + q * ax,
      cy - by + q * ay,
      cx + ax - q * bx,
      cy + ay - q * by,
      cx + ax,
      cy + ay,
    )
    .close()
    .build();
}

/** A tapered spike on the page from `a` to `b`, `w0` wide at its base. */
function spikePts(a: Vec, b: Vec, w0: number, w1 = 0): Vec[] {
  const d: Vec = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(d[0], d[1]) || 1;
  const n: Vec = [-d[1] / l, d[0] / l];
  return w1 > 0
    ? [
        [a[0] + n[0] * w0, a[1] + n[1] * w0],
        [b[0] + n[0] * w1, b[1] + n[1] * w1],
        [b[0] - n[0] * w1, b[1] - n[1] * w1],
        [a[0] - n[0] * w0, a[1] - n[1] * w0],
      ]
    : [
        [a[0] + n[0] * w0, a[1] + n[1] * w0],
        b,
        [a[0] - n[0] * w0, a[1] - n[1] * w0],
      ];
}

/** How a part is painted: shade and light laid in steps over its fill, as the shells are. */
const SHADE: readonly number[] = [0.3, 0.18, 0.06, -0.06];
const LIGHT: readonly number[] = [0.55, 0.68, 0.8];

/** How far a face's visible run may move between columns and still be one piece: these faces never fold over themselves. */
const JUMP = 1.2;

/** A surface's visible face as the camera sees it, filled and shaded in steps, under `key`. */
function shadedFace(
  g: Grid,
  key: string,
  fill: string,
  keep: (u: number, v: number) => boolean = () => true,
  over: (outline: Vec[][]) => Element[] = () => [],
): { els: Element[]; outline: Vec[][] } {
  const shows = (at: number, u: number, v: number): number =>
    keep(u, v) ? g.toward[at]! : -1;
  const outline = regions(g, shows, JUMP, "most");
  const els: Element[] = [];
  if (outline.length === 0) {
    return { els, outline };
  }
  els.push(path(outlines(outline), { key, fill, stroke: null }));
  els.push(...over(outline));
  const shade = toned(fill, -0.1, 0.012);
  for (const t of SHADE) {
    const r = regions(
      g,
      (at, u, v) => (g.toward[at]! > 0 && keep(u, v) ? t - g.tone[at]! : -1),
      JUMP,
      "most",
    );
    if (r.length > 0) {
      els.push(path(outlines(r), { fill: shade, stroke: null, opacity: 0.22 }));
    }
  }
  const light = toned(fill, 0.09, -0.006);
  for (const t of LIGHT) {
    const r = regions(
      g,
      (at, u, v) => (g.toward[at]! > 0 && keep(u, v) ? g.tone[at]! - t : -1),
      JUMP,
      "most",
    );
    if (r.length > 0) {
      els.push(path(outlines(r), { fill: light, stroke: null, opacity: 0.3 }));
    }
  }
  return { els, outline };
}

// ----- A sea star --------------------------------------------------------------------------

/** A star's measures in drawing units, and the curves its outline and height follow. */
interface Star {
  readonly n: number;
  readonly R: number;
  /** Center to the margin between two arms. */
  readonly r: number;
  /** Half the sector each arm holds. */
  readonly beta: number;
  /** Half the arm's width where it leaves the disc, and at its tip. */
  readonly wa: number;
  readonly wt: number;
  /** Along the arm, where the margin between it and the next crosses its axis's line. */
  readonly sIr: number;
  readonly wIr: number;
  /** How far the arm tapers, from the disc's edge to its tip's cap; how much and how quickly its margin flares into the interradius. */
  readonly span: number;
  readonly flare: number;
  readonly fillet: number;
  /** The arm's height at its base, and the disc's at its middle. */
  readonly ha: number;
  readonly hd: number;
  /** A tube foot, all the way out. */
  readonly foot: number;
}

function starOf(b: EchinodermBuild): Star {
  const sh = b.shape;
  const R = REACH;
  const n = Math.round(sh.arms);
  const beta = Math.PI / n;
  const r = sh.disc * R;
  const sIr = r * libm.cos(beta);
  const wIr = r * libm.sin(beta);
  const wa = Math.min((sh.arm * R) / 2, wIr * 0.97);
  const wt = Math.max(0.02, wa * sh.tip);
  // The arm is measured where it leaves the disc, and tapers from there.
  const span = Math.max(0.1, R - TIP_CAP * wt - r);
  // The margin leaves the interradius square to the line between the
  // arms, so the two arms' margins meet in one smooth curve.
  const slope = 1 / libm.tan(beta);
  const flare = Math.max(0, wIr - wa);
  const fillet = Math.max(1e-4, flare / slope);
  // The thickness is measured at the disc; an arm at its base is judged
  // a little lower, as photographs from the side show.
  const hd = sh.height * R;
  const ha = 0.8 * hd;
  return {
    n,
    R,
    r,
    beta,
    wa,
    wt,
    sIr,
    wIr,
    span,
    flare,
    fillet,
    ha,
    hd,
    foot: sh.feet * R,
  };
}

/** How long an arm's rounded tip is, over its half width there: judged from photographs. */
const TIP_CAP = 1.6;

/** The arm's half width at `s` from the center along its axis. */
function halfWidth(g: Star, s: number): number {
  const cap = TIP_CAP * g.wt;
  const tipAt = g.R - cap;
  if (s >= tipAt) {
    const d = (s - tipAt) / cap;
    return g.wt * Math.sqrt(Math.max(0, 1 - d * d));
  }
  // Within the disc, the arm keeps the width it has between its
  // neighbors, overlapping them: their union is the disc.
  // An arm keeps most of its width along it and narrows toward its tip,
  // as photographs from above show.
  const x = clamp((s - g.r) / g.span);
  const out =
    g.wt +
    (g.wa - g.wt) * (1 - x * x) +
    g.flare * libm.exp(-(s - g.sIr) / g.fillet);
  return Math.min(g.wIr, out);
}

/** A smooth minimum of `a` and `c` over a band `k` wide. */
function smin(a: number, c: number, k: number): number {
  const h = Math.max(k - Math.abs(a - c), 0) / k;
  return Math.min(a, c) - (h * h * k) / 4;
}

/** The arm's height along its axis at `s`. */
function armHeight(g: Star, s: number): number {
  const w = halfWidth(g, s);
  return g.ha * libm.pow(Math.max(0, smin(1, w / g.wa, 0.25)), 0.75);
}

/** A smooth maximum, rounding the crease where two arms meet. */
function smax(a: number, c: number): number {
  const k = 0.6 * (a + c) * 0.5;
  if (k <= 1e-9) {
    return Math.max(a, c);
  }
  const h = Math.max(k - Math.abs(a - c), 0) / k;
  return Math.max(a, c) + (h * h * k) / 4;
}

/**
 * The aboral surface's height over the flat star at (x, y), in the
 * animal's own frame: across each arm an arch from its margin, the two
 * nearest arms meeting over the disc in a rounded valley that reaches
 * the ground at the margin between them, and the disc's dome over the
 * middle, rounded into them.
 */
function starHeight(g: Star, x: number, y: number): number {
  const rho = Math.hypot(x, y);
  // The disc rises over the arms where they meet as a smooth swell that
  // flattens to nothing at its edge, so the arms run into it without a
  // crease and its edge sits on theirs.
  const u2 = Math.min(1, libm.pow(rho / g.r, 2));
  const swell = libm.pow(1 - u2, 2);
  const k0 = Math.round(libm.atan2(y, x) / (2 * g.beta));
  const arches: number[] = [];
  for (const k of [k0 - 1, k0, k0 + 1]) {
    const [ca, sa] = turnOf(k * 2 * g.beta);
    const s = x * ca + y * sa;
    const t = -x * sa + y * ca;
    const q = s < 0 ? 1 : Math.abs(t) / halfWidth(g, s);
    arches.push(q < 1 ? armHeight(g, s) * Math.sqrt(1 - q * q) : 0);
  }
  arches.sort((p, q) => q - p);
  return smax(arches[0]!, arches[1]!) + (g.hd - smax(g.ha, g.ha)) * swell;
}

/** How an arm bends up along its length: its angle at each share of its axis, and where its centerline goes. */
interface Bend {
  readonly s: Float64Array;
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly a: Float64Array;
}

const BEND_STEPS = 64;

/** The bend of arm `k`: every tip turned up a little, as a star's are, and the leading arm's raised by `lift`. */
function bendOf(g: Star, k: number, st: EchinodermState): Bend {
  const curl = 22 * DEG;
  const curlFrom = g.R - 3 * g.wt;
  const liftFrom = g.sIr + 0.3 * (g.R - g.sIr);
  const lift = k === 0 ? 78 * DEG * st.lift : 0;
  // Over food, a humped star's arms bend down to the ground beyond the disc.
  const s = new Float64Array(BEND_STEPS + 1);
  const x = new Float64Array(BEND_STEPS + 1);
  const zz = new Float64Array(BEND_STEPS + 1);
  const a = new Float64Array(BEND_STEPS + 1);
  const angle = (si: number): number =>
    curl * smoothstep(clamp((si - curlFrom) / (g.R - curlFrom))) +
    lift * libm.pow(clamp((si - liftFrom) / (g.R - liftFrom)), 1.2);
  for (let i = 0; i <= BEND_STEPS; i++) {
    const si = (g.R * 1.02 * i) / BEND_STEPS;
    s[i] = si;
    a[i] = angle(si);
    if (i === 0) {
      continue;
    }
    const ds = si - s[i - 1]!;
    const am = (a[i]! + a[i - 1]!) / 2;
    x[i] = x[i - 1]! + ds * libm.cos(am);
    zz[i] = zz[i - 1]! + ds * libm.sin(am);
  }
  return { s, x, z: zz, a };
}

function bentAt(bend: Bend, s: number): { x: number; z: number; a: number } {
  const f = clamp(s / bend.s[BEND_STEPS]!) * BEND_STEPS;
  const i = Math.min(BEND_STEPS - 1, Math.floor(f));
  const t = f - i;
  return {
    x: lerp(bend.x[i]!, bend.x[i + 1]!, t),
    z: lerp(bend.z[i]!, bend.z[i + 1]!, t),
    a: lerp(bend.a[i]!, bend.a[i + 1]!, t),
  };
}

/** What a star's body does now: its bends, its clearance and its hump. */
interface StarPose {
  readonly g: Star;
  readonly bends: readonly Bend[];
  readonly heading: number;
  /** How high the oral face is held over the ground. */
  readonly clear: number;
  /** How far the disc is raised over food. */
  readonly hump: number;
  /** How far the animal has moved on through the count under way. */
  readonly carried: number;
}

/** How far a step carries a star, over its reach: judged from a foot's swing. */
const STAR_STRIDE = 0.06;

function starPose(b: EchinodermBuild): StarPose {
  const g = starOf(b);
  const st = b.state;
  // A crawl steps on the feet as the mood holds them, so a whole count
  // is the star at rest.
  const crawling = b.crawl !== 0;
  const feet = st.feet;
  return {
    g,
    bends: Array.from({ length: g.n }, (_, k) => bendOf(g, k, st)),
    heading: b.heading,
    clear: 0.8 * g.foot * feet,
    hump: st.hump * 0.55 * g.r,
    carried: crawling ? STAR_STRIDE * g.R * cycle(b.crawl).phase : 0,
  };
}

/** A point of arm `k`'s sector, given in that arm's flat coordinates (s along it, t to its left, z up), in the world. */
function starWorld(
  pose: StarPose,
  k: number,
  s: number,
  t: number,
  zz: number,
): V3 {
  const { g } = pose;
  const ak = k * 2 * g.beta;
  const rho = Math.hypot(s, t);
  const raised =
    pose.hump * libm.pow(1 - smoothstep(clamp(rho / (0.92 * g.R))), 1.4);
  const z0 = zz + raised;
  let p: V3 = [s, t, z0];
  if (s > 0) {
    const c = bentAt(pose.bends[k]!, s);
    if (c.a !== 0 || c.x !== s) {
      p = [c.x - z0 * libm.sin(c.a), t, c.z + z0 * libm.cos(c.a)];
    }
  }
  const w = aboutZ(p, ak + pose.heading);
  const ahead = aheadBy(pose.heading, pose.carried);
  return [w[0] + ahead[0], w[1] + ahead[1], w[2] + pose.clear];
}

/** The way a point of arm `k` at `s` faces down, out of its oral face, in the world. */
function starDown(pose: StarPose, k: number, s: number): V3 {
  const c = bentAt(pose.bends[k]!, Math.max(0, s));
  return norm3(
    aboutZ(
      [libm.sin(c.a), 0, -libm.cos(c.a)],
      k * 2 * pose.g.beta + pose.heading,
    ),
  );
}

/** The sector's lateral reach at `s`: the arm's margin, or past the disc the line midway to the next arm, a little over. */
function sectorHalf(g: Star, s: number): number {
  const over = 1.2 * DEG * (1 - smoothstep(clamp((s / g.sIr - 0.45) / 0.4)));
  return Math.min(halfWidth(g, s), s * libm.tan(g.beta + over));
}

/** Arm `k`'s sector as a surface: u along the arm, v across it; its top (aboral) or its underside. */
function sectorSheet(pose: StarPose, k: number, top: boolean): Sheet {
  const { g } = pose;
  const ak = k * 2 * g.beta;
  // Across the arm, samples crowd toward its margin, where its side turns down.
  const across = (u: number, v: number): readonly [number, number] => {
    const s = u * g.R;
    return [s, (top ? -1 : 1) * libm.sin((v * Math.PI) / 2) * sectorHalf(g, s)];
  };
  const at3 = (s: number, t: number): V3 => {
    if (!top) {
      return starWorld(pose, k, s, t, 0);
    }
    const x = s * libm.cos(ak) - t * libm.sin(ak);
    const y = s * libm.sin(ak) + t * libm.cos(ak);
    return starWorld(pose, k, s, t, starHeight(g, x, y));
  };
  return {
    at: (u, v) => at3(...across(u, v)),
    normal: (u, v) => {
      const [s, t] = across(u, v);
      const d = 2e-4 * g.R;
      const a = sub3(at3(s + d, t), at3(s - d, t));
      const c = sub3(at3(s, t + d), at3(s, t - d));
      const n = cross3(a, c);
      return norm3(top ? n : scale3(n, -1), [0, 0, top ? 1 : -1]);
    },
  };
}

const U0 = 0.004;
const full = (): readonly [number, number] => [-1, 1];

/** Where on an arm's aboral surface a point is, from a share along it and across it. */
function onTop(pose: StarPose, k: number, s: number, q: number): V3 {
  const { g } = pose;
  const ak = k * 2 * g.beta;
  const t = q * sectorHalf(g, s);
  const x = s * libm.cos(ak) - t * libm.sin(ak);
  const y = s * libm.sin(ak) + t * libm.cos(ak);
  return starWorld(pose, k, s, t, starHeight(g, x, y));
}

/** The surface's outward normal there, by differences. */
function topNormal(pose: StarPose, k: number, s: number, q: number): V3 {
  const d = 1e-3;
  const a = sub3(onTop(pose, k, s + d, q), onTop(pose, k, s - d, q));
  const c = sub3(onTop(pose, k, s, q + d), onTop(pose, k, s, q - d));
  return norm3(cross3(a, c), [0, 0, 1]);
}

/**
 * Spines on a star's aboral face, as (s, q) on each arm: q is across
 * the arm's sector, 0 its middle. A "row" is spines scattered thickly
 * with a row of larger ones down each arm's middle; a "net" is spines in
 * lines that join into an irregular mesh over the arms and a star on
 * the disc.
 */
function starSpines(
  g: Star,
  pattern: Pattern,
): { s: number; q: number; big: boolean }[] {
  const out: { s: number; q: number; big: boolean }[] = [];
  const add = (s: number, t: number, big: boolean): void => {
    if (s <= 0.02 * g.R || s > g.R - 0.35 * g.wt) {
      return;
    }
    const half = sectorHalf(g, s);
    if (Math.abs(t) < 0.9 * half) {
      out.push({ s, q: t / half, big });
    }
  };
  if (pattern === "row") {
    const step = 0.034 * g.R;
    for (let s = 0.3 * g.r; s < g.R - 0.6 * g.wt; s += step) {
      add(s, 0, true);
    }
    // Scattered over the rest, a jittered lattice, a little thinner on the disc.
    let i = 0;
    for (let s = 0.12 * g.r; s < g.R; s += 0.024 * g.R) {
      const half = sectorHalf(g, s);
      const n = Math.max(2, Math.round((2 * half) / (0.03 * g.R)));
      for (let j = 0; j < n; j++) {
        i++;
        const t =
          (-1 + (2 * (j + 0.5 + 0.7 * (hashed(i, 11) - 0.5))) / n) * half;
        if (Math.abs(t) < 0.12 * half) {
          continue;
        }
        add(s + 0.012 * g.R * (hashed(i, 12) - 0.5), t, false);
      }
    }
  } else {
    // An irregular diamond mesh along the arm, the spines close along its lines.
    const cell = 0.1 * g.R;
    const dot = 0.019 * g.R;
    const node = (a: number, c: number): readonly [number, number] => [
      g.r * 0.85 +
        (a + 0.5 * c) * cell * 0.8 +
        0.45 * cell * (hashed(a * 17 + c, 13) - 0.5),
      c * cell * 0.5 + 0.36 * cell * (hashed(a * 17 + c, 14) - 0.5),
    ];
    const edge = (
      p: readonly [number, number],
      q: readonly [number, number],
    ): void => {
      const n = Math.max(
        1,
        Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / dot),
      );
      for (let m = 0; m < n; m++) {
        add(lerp(p[0], q[0], m / n), lerp(p[1], q[1], m / n), true);
      }
    };
    for (let a = -2; a < 24; a++) {
      for (let c = -4; c <= 4; c++) {
        // Some lines break off, leaving groups apart, as Fisher has them.
        const p = node(a, c);
        if (hashed(a * 31 + c, 15) > 0.12) {
          edge(p, node(a + 1, c));
        }
        if (hashed(a * 31 + c, 16) > 0.12) {
          edge(p, node(a, c + 1));
        }
      }
    }
    // The disc's star: from the middle out to each arm, and round from arm to arm.
    for (let m = 0; m <= 8; m++) {
      add((m / 8) * 0.85 * g.r, 0, true);
    }
    for (let m = 0; m <= 5; m++) {
      const ang = (m / 5) * g.beta;
      const rr = (0.85 * g.r * libm.cos(g.beta)) / libm.cos(g.beta - ang);
      add(rr * libm.cos(ang), rr * libm.sin(ang), true);
    }
  }
  return out;
}

/** A tube foot on arm `k`: its row's place across the groove, and its share along the arm. */
function footPlaces(
  g: Star,
  rows: number,
): { s: number; t: number; i: number }[] {
  const out: { s: number; t: number; i: number }[] = [];
  const s0 = 0.55 * g.r;
  const s1 = g.R - 1.2 * g.wt;
  const per = Math.round((s1 - s0) / (0.05 * g.R));
  let i = 0;
  for (let j = 0; j < per; j++) {
    const s = lerp(s0, s1, (j + 0.5) / per);
    const half = 0.34 * Math.min(halfWidth(g, s), g.wa * 1.1);
    const cols = rows === 4 ? [-1, -0.36, 0.36, 1] : [-0.6, 0.6];
    for (const [ci, c] of cols.entries()) {
      // Alternate rows sit half a step on, as the pores alternate.
      const ds = ci % 2 === 0 ? 0 : 0.5 * ((s1 - s0) / per);
      out.push({ s: Math.min(s1, s + ds), t: c * half, i: i++ });
    }
  }
  return out;
}

/** A foot's step through a count: 0 at rest; the phase within the count when it steps, by the golden ratio. */
function stepOf(
  i: number,
  p: number,
): { drift: number; up: number; prog: number } {
  const window = 0.35;
  const start = ((i * 0.618034 + 0.13) % 1) * (1 - window);
  const prog = clamp((p - start) / window);
  const stepped = smoothstep(prog);
  return {
    drift: stepped - p,
    up: libm.sin(Math.PI * prog),
    /** How far through its step it is: 0 before, 1 once it has stepped. */
    prog,
  };
}

function drawStar(b: EchinodermBuild): Drawn {
  const k = worldLook(b);
  const pose = starPose(b);
  const { g } = pose;
  const c = b.colors;
  const st = b.state;
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const P2 = (p: V3): Vec => onPage(k, p);
  const COLS = 80;
  const ROWS = 26;
  const stride = STAR_STRIDE * g.R;
  const travel = aheadBy(pose.heading, stride);
  const below = b.view === "below";
  const side = b.view === "side";
  // Each arm's sector, far to near.
  const order = Array.from({ length: g.n }, (_, i) => i).sort(
    (i, j) =>
      nearness(k, starWorld(pose, i, g.R * 0.55, 0, 0)) -
      nearness(k, starWorld(pose, j, g.R * 0.55, 0, 0)),
  );
  const spines = starSpines(g, b.pattern);
  const feet = footPlaces(g, b.rows);
  const madAngle = Math.PI; // the interradius behind the leading arm
  const madSector = order.find(
    (i) =>
      Math.abs(((i * 2 * g.beta - madAngle + 3 * Math.PI) % TAU) - Math.PI) <=
      g.beta + 1e-6,
  );
  const sectors: Element[] = [];
  const moved = new Slots<Counts>();
  const footR = 0.0085 * g.R;
  // The tube feet, beneath arm `i`: those that show under it from the
  // side, those that face the viewer from below, and a raised arm's.
  // The body is drawn where it stands at the start of the count and
  // carried on whole (`carried`); a foot held to the ground, there,
  // falls back as far as the body is carried, until it steps.
  /** A tube foot as drawn: where it stands, and how it moves with a crawl. */
  interface Foot {
    readonly i: number;
    readonly base: Vec;
    /** Its tip and sucker at rest. */
    readonly tip: Vec;
    readonly sucker: P.Subpath;
    readonly stalk: P.Subpath;
    /** Off the ground, it moves with the body; on it, it holds there. */
    readonly raised: number;
    /** Its tip as it steps, in the world, at a phase of the count. */
    readonly at: (phase: number) => V3;
    readonly down: V3;
  }
  // The tube feet, beneath arm `i`: those that show under it from the
  // side, those that face the viewer from below, and a raised arm's.
  // The body is drawn where it stands at the start of the count and
  // carried on whole (`carried`); a foot held to the ground falls back
  // from it as far as the body is carried, until it steps.
  const feetOf = (i: number): Foot[] => {
    const out: Foot[] = [];
    for (const f of feet) {
      const base = starWorld(pose, i, f.s, f.t, 0);
      const down = starDown(pose, i, f.s);
      const raised = smoothstep(clamp((-down[2] - 0.95) / -0.35));
      // Raised off the ground, a foot reaches out along its arm's
      // underside; on it, a foot holds to the ground where it stepped.
      const len = g.foot * st.feet;
      if (len < 0.004) {
        continue;
      }
      const away = scale3(
        norm3(aboutZ([0, f.t, 0], i * 2 * g.beta + pose.heading)),
        1,
      );
      const splay = Math.abs(f.t) / (0.34 * g.wa);
      const free: V3 = add3(
        base,
        scale3(norm3(add3(down, scale3(away, 0.35 * splay))), len),
      );
      const at = (phase: number): V3 => {
        const step = phase < 0 ? { drift: 0, up: 0 } : stepOf(f.i, phase);
        const held: V3 = [
          base[0] +
            away[0] * 0.45 * splay * pose.clear +
            travel[0] * step.drift,
          base[1] +
            away[1] * 0.45 * splay * pose.clear +
            travel[1] * step.drift,
          0.35 * pose.clear * step.up,
        ];
        return raised < 1
          ? [
              lerp(held[0], free[0], raised),
              lerp(held[1], free[1], raised),
              lerp(held[2], free[2], raised),
            ]
          : free;
      };
      if (pose.clear < 0.002 && raised === 0) {
        continue;
      }
      if (below || side || raised > 0.2) {
        const tip = at(-1);
        const t2 = P2(tip);
        out.push({
          i: f.i,
          base: P2(base),
          tip: t2,
          sucker: discOn(k, tip, down, footR * 1.15)[0]!,
          stalk: P.polyline([P2(base), t2])[0]!,
          raised,
          at,
          down,
        });
      }
    }
    return out;
  };
  const footStyle = {
    stalks: {
      fill: null,
      stroke: c.foot,
      width: footR * 1.5,
      cap: "round" as const,
    },
    suckers: { fill: toned(c.foot, -0.12), stroke: null },
  };
  /**
   * Arm `i`'s feet at a crawl: those on the ground that are not stepping
   * are the suckers at rest, carried back as far as the body has gone
   * on, or once they have stepped, a stride less; only the stalks and
   * the feet stepping or half raised are drawn anew.
   */
  const feetAt = (fs: readonly Foot[], crawl: number): Element => {
    const phase = cycle(crawl).phase;
    // At a whole count every foot is where it stood at rest.
    const stepping = phase !== 0;
    const stalks: P.Subpath[] = [];
    const suckers: P.Subpath[] = [];
    const before: P.Subpath[] = [];
    const after: P.Subpath[] = [];
    for (const f of fs) {
      if (!stepping || f.raised >= 1) {
        stalks.push(f.stalk);
        suckers.push(f.sucker);
        continue;
      }
      const tip = f.at(phase);
      stalks.push(P.polyline([f.base, P2(tip)])[0]!);
      const { prog } = stepOf(f.i, phase);
      if (f.raised === 0 && (prog === 0 || prog === 1)) {
        (prog === 0 ? before : after).push(f.sucker);
      } else {
        suckers.push(discOn(k, tip, f.down, footR * 1.15)[0]!);
      }
    }
    const [tx, ty] = P2(travel);
    return group({ key: "tubeFeet" }, [
      path(stalks, footStyle.stalks),
      path(suckers, footStyle.suckers),
      group({ at: [-tx * phase, -ty * phase] }, [
        path(before, footStyle.suckers),
      ]),
      group({ at: [tx * (1 - phase), ty * (1 - phase)] }, [
        path(after, footStyle.suckers),
      ]),
    ]);
  };
  for (const i of order) {
    const els: Element[] = [];
    const fs = feetOf(i);
    pts.push(...fs.map((f) => f.tip));
    const footEls =
      fs.length === 0
        ? []
        : [moved.slot((at) => feetAt(fs, at.crawl), [feetAt(fs, 0)])];
    const sheetTop = sectorSheet(pose, i, true);
    const sheetUnder = sectorSheet(pose, i, false);
    const gTop = sampled(k, sheetTop, U0, 1, COLS, full, ROWS);
    const gUnder = sampled(k, sheetUnder, U0, 1, COLS, full, ROWS);
    // The underside: the oral face and its groove, where it shows.
    const under = shadedFace(gUnder, "oralSurface", c.oral);
    if (side) {
      els.push(...footEls);
    }
    if (under.outline.length > 0) {
      els.push(...under.els);
      for (const o of under.outline) {
        pts.push(...o);
      }
      // The ambulacral groove down the arm's middle, the feet in it.
      const gGroove = sampled(
        k,
        sheetUnder,
        (0.42 * g.r) / g.R,
        1 - (0.4 * g.wt) / g.R,
        COLS,
        () => [-0.28, 0.28],
        6,
      );
      const groove = regions(gGroove, (at) => gGroove.toward[at]!, 0.3, "most");
      if (groove.length > 0) {
        els.push(
          path(outlines(groove), {
            key: "ambulacralGroove",
            fill: toned(c.oral, -0.16, 0.01),
            stroke: null,
          }),
        );
      }
      // Its rims: a row of short spines each side.
      const rims: Vec[][] = [];
      for (let s = 0.5 * g.r; s < g.R - g.wt; s += 0.03 * g.R) {
        for (const side2 of [-1, 1]) {
          const t0 = side2 * 0.44 * sectorHalf(g, s);
          const t1 = side2 * 0.6 * sectorHalf(g, s);
          const a = starWorld(pose, i, s, t0, 0);
          const e2 = starWorld(pose, i, s, t1, 0);
          if (dot3(starDown(pose, i, s), k.v) > 0.05) {
            rims.push([P2(a), P2(e2)]);
          }
        }
      }
      if (rims.length > 0) {
        els.push(
          path(lines(rims), {
            key: "grooveSpines",
            fill: null,
            stroke: toned(c.oral, 0.1),
            width: 0.012 * g.R,
            cap: "round",
          }),
        );
      }
      if (!side) {
        els.push(...footEls);
      }
    }
    // The aboral face, its spines, the madreporite and the eyespot.
    // The disc is the same skin over the middle of the star, a part of
    // its own under the shading.
    const top = shadedFace(gTop, "arms", c.body, undefined, () => {
      const disc = regions(
        gTop,
        (at, u, v) =>
          gTop.toward[at]! > 0
            ? 0.92 * g.r -
              Math.hypot(
                u * g.R,
                libm.sin((v * Math.PI) / 2) * sectorHalf(g, u * g.R),
              )
            : -1,
        0.3,
        "most",
      );
      return disc.length === 0
        ? []
        : [path(outlines(disc), { key: "disc", fill: c.body, stroke: null })];
    });
    for (const o of top.outline) {
      pts.push(...o);
    }
    els.push(...top.els);
    if (top.outline.length > 0) {
      const big: Vec[][] = [];
      const small: Vec[][] = [];
      for (const sp of spines) {
        for (const sideQ of sp.q === 0 ? [1] : [1]) {
          const q = sp.q * sideQ;
          const n = topNormal(pose, i, sp.s, q);
          const facing = dot3(n, k.v);
          if (facing < 0.12) {
            continue;
          }
          const at = onTop(pose, i, sp.s, q);
          const rr =
            (sp.big ? 0.011 : 0.0085) *
            g.R *
            libm.pow(Math.min(1, halfWidth(g, sp.s) / g.wa), 0.4);
          (sp.big ? big : small).push(
            ringOn(k, add3(at, scale3(n, 0.004)), n, rr, 8),
          );
        }
      }
      els.push(
        group({ key: "spines" }, [
          path(outlines(small), {
            fill: toned(c.spine, -0.05),
            stroke: null,
            opacity: 0.85,
          }),
          path(outlines(big), { fill: c.spine, stroke: null }),
        ]),
      );
      if (i === 0) {
        anchors["spines"] = P2(onTop(pose, 0, 0.55 * g.R, 0));
      }
    }
    {
      // The eyespot, red, under the upturned tip: seen from below, and
      // from the side under a tip turned toward the viewer.
      const tipS = g.R - 0.55 * g.wt;
      const eye = starWorld(pose, i, tipS, 0, 0.12 * armHeight(g, tipS));
      const down = starDown(pose, i, tipS);
      if (dot3(down, k.v) > -0.35) {
        els.push(
          path(
            P.polyline(
              ccwOf(ringOn(k, eye, scale3(down, -1), 0.018 * g.R, 12)),
              true,
            ),
            {
              key: "eyespots",
              fill: c.eye,
              stroke: null,
            },
          ),
        );
        if (i === 0) {
          anchors["eyespot"] = P2(eye);
        }
      }
    }
    if (i === madSector && !below) {
      const s = b.shape.madreporite * g.r;
      const off = madAngle - i * 2 * g.beta;
      const ss = s * libm.cos(off);
      const tt = s * libm.sin(off);
      const q = tt / sectorHalf(g, ss);
      const at = onTop(pose, i, ss, -q);
      const n = topNormal(pose, i, ss, -q);
      if (dot3(n, k.v) > 0.1) {
        const rr = 0.115 * g.r;
        const grooves: Vec[][] = [];
        for (let j = -2; j <= 2; j++) {
          const a = add3(at, scale3([libm.cos(1), libm.sin(1), 0], 0));
          const off2 = (j / 2.6) * rr;
          const ax = norm3(cross3(n, [0, 0, 1]));
          const ay = cross3(n, ax);
          const half = Math.sqrt(Math.max(0, rr * rr - off2 * off2)) * 0.8;
          grooves.push([
            onPage(k, add3(a, add3(scale3(ay, off2), scale3(ax, -half)))),
            onPage(k, add3(a, add3(scale3(ay, off2), scale3(ax, half)))),
          ]);
        }
        els.push(
          group({ key: "madreporite" }, [
            path(
              P.polyline(
                ccwOf(ringOn(k, add3(at, scale3(n, 0.006)), n, rr, 16)),
                true,
              ),
              {
                fill: c.madreporite,
                stroke: null,
              },
            ),
            path(lines(grooves), {
              fill: null,
              stroke: toned(c.madreporite, -0.22),
              width: 0,
              pen: 0.0035,
            }),
          ]),
        );
        anchors["madreporite"] = P2(at);
      }
    }
    sectors.push(group({ key: `arm${i}` }, els));
  }
  // The mouth, from below: the peristome's soft membrane, the opening,
  // and the jaws' spines between the arms; and the stomach, turned out.
  const hub = starWorld(pose, 0, 0, 0, 0);
  const mouthEls: Element[] = [];
  if (below) {
    const n: V3 = [0, 0, -1];
    const rim: Vec[] = [];
    for (let j = 0; j < 40; j++) {
      const a = (j / 40) * TAU + pose.heading;
      const rr = 0.34 * g.r * (1 + 0.1 * libm.cos(g.n * (a - pose.heading)));
      rim.push(P2(add3(hub, [rr * libm.cos(a), rr * libm.sin(a), 0])));
    }
    mouthEls.push(
      path(P.smooth(ccwOf(rim), true), {
        key: "peristome",
        fill: toned(c.oral, -0.08, 0.02),
        stroke: null,
      }),
    );
    const jaws: Vec[][] = [];
    for (let j = 0; j < g.n; j++) {
      const a = (2 * j + 1) * g.beta + pose.heading;
      for (let m = -2; m <= 2; m++) {
        const aa = a + m * 0.09;
        const p0 = add3(hub, [
          0.3 * g.r * libm.cos(aa),
          0.3 * g.r * libm.sin(aa),
          0,
        ]);
        const p1 = add3(hub, [
          0.17 * g.r * libm.cos(a + m * 0.05),
          0.17 * g.r * libm.sin(a + m * 0.05),
          0,
        ]);
        jaws.push([P2(p0), P2(p1)]);
      }
    }
    mouthEls.push(
      path(lines(jaws), {
        key: "oralSpines",
        fill: null,
        stroke: toned(c.oral, 0.12),
        width: 0.014 * g.R,
        cap: "round",
      }),
    );
    mouthEls.push(
      path(P.smooth(ccwOf(ringOn(k, hub, n, 0.12 * g.r, 20)), true), {
        key: "mouth",
        fill: toned(c.oral, -0.45, 0.02),
        stroke: null,
      }),
    );
    anchors["mouth"] = P2(hub);
  }
  if (st.evert > 0.02 && (below || side)) {
    // The cardiac stomach out through the mouth: a thin folded sac,
    // spread over the food beneath the star.
    const lobes: Vec[] = [];
    const reach = st.evert * 0.78 * g.r;
    const drop = side ? pose.clear + pose.hump : 0;
    for (let j = 0; j < 60; j++) {
      const a = (j / 60) * TAU;
      const rr =
        reach *
        (0.78 + 0.22 * libm.cos(g.n * a + 0.6) + 0.06 * libm.sin(13 * a));
      const p: V3 = add3(hub, [
        rr * libm.cos(a),
        rr * libm.sin(a),
        -drop * (0.15 + 0.85 * libm.pow(rr / reach, 0.5)) + (side ? 0 : 0),
      ]);
      lobes.push(P2(p));
    }
    const sac = path(P.smooth(ccwOf(lobes), true), {
      key: "stomach",
      fill: c.stomach,
      stroke: null,
      opacity: 0.9,
    });
    const folds: Vec[][] = [];
    for (let j = 0; j < 2 * g.n; j++) {
      const a = (j / (2 * g.n)) * TAU + 0.3;
      folds.push(
        [0.25, 0.5, 0.75].map((f): Vec =>
          P2(
            add3(hub, [
              f * reach * libm.cos(a),
              f * reach * libm.sin(a),
              side ? -drop * (0.15 + 0.85 * libm.pow(f, 0.5)) : 0,
            ]),
          ),
        ),
      );
    }
    const fold = path(lines(folds), {
      fill: null,
      stroke: toned(c.stomach, -0.12),
      width: 0,
      pen: 0.004,
    });
    mouthEls.push(group({ key: "stomach" }, [sac, fold]));
    anchors["stomach"] = P2(
      add3(hub, [0.4 * reach, 0, side ? -drop * 0.7 : 0]),
    );
    for (const p of lobes) {
      pts.push(p);
    }
  }
  anchors["center"] = P2(add3(hub, [0, 0, below ? 0 : starHeight(g, 0, 0)]));
  anchors["disc"] = anchors["center"]!;
  const tip0 = starWorld(
    pose,
    0,
    g.R * 0.97,
    0,
    0.5 * armHeight(g, g.R * 0.97),
  );
  anchors["tip"] = P2(tip0);
  anchors["arm"] = P2(
    starWorld(pose, 0, 0.62 * g.R, 0, armHeight(g, 0.62 * g.R)),
  );
  anchors["tubeFeet"] ??= P2(
    starWorld(pose, 0, 0.6 * g.R, 0, -pose.clear * 0.5),
  );
  // In the side view, the stomach lies under the disc, in front of the
  // far arms and behind the near ones.
  // The sectors' sheets start a hair from the center, where they meet
  // in a point: a cap of the disc's skin behind them fills it.
  const cap: Element[] = [];
  {
    const sheet = sectorSheet(pose, 0, true);
    const n = sheet.normal!(U0, 0);
    if (dot3(n, k.v) > 0) {
      cap.push(
        path(
          P.polyline(
            ccwOf(ringOn(k, sheet.at(0, 0), n, 4 * U0 * g.R, 10)),
            true,
          ),
          {
            key: "disc",
            fill: c.body,
            stroke: null,
          },
        ),
      );
    }
  }
  const els =
    side && mouthEls.length > 0
      ? [
          ...cap,
          ...sectors.slice(0, Math.ceil(sectors.length / 2)),
          ...mouthEls,
          ...sectors.slice(Math.ceil(sectors.length / 2)),
        ]
      : [...cap, ...sectors, ...mouthEls];
  return {
    els: [group({ key: "body" }, els)],
    pts,
    anchors,
    slots: moved,
    carried: (crawl) =>
      crawl === 0
        ? [0, 0]
        : P2(aheadBy(pose.heading, stride * cycle(crawl).phase)),
  };
}

// ----- A sea urchin -------------------------------------------------------------------------

/** An urchin's test and what grows from it, in drawing units. */
interface Urchin {
  /** The test's radius at its widest, the ambitus. */
  readonly a: number;
  /** Below the ambitus and above it. */
  readonly bL: number;
  readonly bU: number;
  /** The peristome's radius, and the apical disc's. */
  readonly peri: number;
  readonly apex: number;
  /** The longest spines, and a tube foot all the way out. */
  readonly spine: number;
  readonly foot: number;
}

/** How square the test's profile is: 1 an ellipse, under 1 squarer. */
const SQUARE = 0.88;
/** Each ambulacrum's half width, over its share of the circumference: judged. */
const AMBULACRUM = 0.34;

function urchinOf(b: EchinodermBuild): Urchin {
  const a = TEST / 2;
  const H = b.shape.height * TEST;
  return {
    a,
    bL: 0.45 * H,
    bU: 0.55 * H,
    peri: (b.shape.peristome * TEST) / 2,
    apex: 0.2 * a,
    spine: b.shape.spines * TEST,
    foot: b.shape.feet * TEST,
  };
}

/** The test's profile at `th` from the oral pole (0) to the aboral (π): its radius out from the axis and its height. */
function profileAt(u: Urchin, th: number): readonly [number, number] {
  const s = libm.pow(Math.abs(libm.sin(th)), SQUARE);
  const c = libm.pow(Math.abs(libm.cos(th)), SQUARE);
  return [u.a * s, th < Math.PI / 2 ? u.bL * (1 - c) : u.bL + u.bU * c];
}

/** Where the peristome's edge and the apical disc's edge fall, from the oral pole. */
function polesOf(u: Urchin): readonly [number, number] {
  const p = libm.asin(libm.pow(clamp(u.peri / u.a), 1 / SQUARE));
  const q = Math.PI - libm.asin(libm.pow(clamp(u.apex / u.a), 1 / SQUARE));
  return [p, q];
}

interface UrchinPose {
  readonly u: Urchin;
  readonly heading: number;
  /** How high the test is held on its oral spines. */
  readonly lift: number;
  readonly carried: number;
}

/** How far a step carries an urchin, over its test's width: judged. */
const URCHIN_STRIDE = 0.06;

/** A point of the test at `th` from the oral pole and azimuth `phi`, in the world. */
function testAt(pose: UrchinPose, th: number, phi: number): V3 {
  const [rho, zz] = profileAt(pose.u, th);
  const a = phi + pose.heading;
  return [
    rho * libm.cos(a) + pose.carried * libm.cos(pose.heading),
    rho * libm.sin(a) + pose.carried * libm.sin(pose.heading),
    zz + pose.lift,
  ];
}

function testNormal(pose: UrchinPose, th: number, phi: number): V3 {
  const d = 1e-4;
  const [r0, z0] = profileAt(pose.u, th - d);
  const [r1, z1] = profileAt(pose.u, th + d);
  const dr = r1 - r0;
  const dz = z1 - z0;
  const a = phi + pose.heading;
  return norm3([dz * libm.cos(a), dz * libm.sin(a), -dr], [0, 0, 1]);
}

/** A fraction of the way round the test from an ambulacrum's middle (0) to the next interambulacrum's (1). */
function offAmbulacrum(phi: number): number {
  const w = TAU / 5;
  const m = (((phi % w) + w) % w) / w;
  return Math.min(m, 1 - m) * 2;
}

/** A small number from a whole one, the same each time: 0 to 1. */
function hashed(i: number, salt = 0): number {
  const x = libm.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

interface Spine {
  readonly th: number;
  readonly phi: number;
  readonly len: number;
  readonly i: number;
}

/**
 * How long a spine is at `th` from the oral pole, over the longest:
 * longest at the ambitus; the aboral spines two thirds as long (Sease
 * and Lane: 0.58-0.77 cm against 0.87-1.24); the oral ones shorter
 * still, judged.
 */
function spineShape(th: number): number {
  const lat = th / Math.PI;
  return lat < 0.45
    ? 0.55 + 0.45 * smoothstep(clamp((lat - 0.1) / 0.35))
    : 1 - 0.35 * smoothstep(clamp((lat - 0.45) / 0.5));
}

/** The primary spines, spread evenly over the test by the golden angle, longest round the ambitus. */
function urchinSpines(u: Urchin): Spine[] {
  const [p, q] = polesOf(u);
  const out: Spine[] = [];
  const N = 640;
  for (let i = 0; i < N; i++) {
    const zz = 1 - (2 * (i + 0.5)) / N;
    const th = libm.acos(-zz);
    if (th < p + 0.06 || th > q - 0.02) {
      continue;
    }
    const phi = i * 2.399963;
    const shape = spineShape(th);
    const lane = offAmbulacrum(phi) < AMBULACRUM ? 0.82 : 1;
    out.push({
      th,
      phi,
      len: u.spine * shape * lane * (0.86 + 0.22 * hashed(i)),
      i,
    });
  }
  return out;
}

/** The tones a spine takes by how its base is lit: from, to, and the lightness it adds. */
const SPINE_TONES: readonly (readonly [number, number, number])[] = [
  [-Infinity, 0.3, -0.08],
  [0.3, 0.6, 0],
  [0.6, Infinity, 0.07],
];

/** The way a spine points: out of the test, tilted a little each its own way, more upright as the spines are raised. */
function spineWay(
  pose: UrchinPose,
  s: Spine,
  erect: number,
  swing: number,
): V3 {
  const n = testNormal(pose, s.th, s.phi);
  const a = s.phi + pose.heading;
  const merid: V3 = norm3([
    -libm.cos(a) * n[2],
    -libm.sin(a) * n[2],
    Math.hypot(n[0], n[1]),
  ]);
  const around: V3 = [-libm.sin(a), libm.cos(a), 0];
  const lean = (1 - erect) * 0.32;
  const j1 = (hashed(s.i, 1) - 0.5) * 2;
  const j2 = (hashed(s.i, 2) - 0.5) * 2;
  let d = add3(
    n,
    add3(
      scale3(merid, lean * j1 + 0.18 * (1 - erect)),
      scale3(around, lean * j2),
    ),
  );
  if (swing !== 0) {
    d = add3(d, aheadBy(pose.heading, swing));
  }
  return norm3(d);
}

function urchinPose(b: EchinodermBuild): UrchinPose {
  const u = urchinOf(b);
  const base: UrchinPose = { u, heading: b.heading, lift: 0, carried: 0 };
  // The test stands on its lowest spines' tips.
  let low = 0;
  for (const s of urchinSpines(u)) {
    if (s.th > 0.5 * Math.PI) {
      continue;
    }
    const tip = add3(
      testAt(base, s.th, s.phi),
      scale3(spineWay(base, s, b.state.erect, 0), s.len),
    );
    low = Math.min(low, tip[2]);
  }
  return {
    u,
    heading: b.heading,
    lift: -low * 0.92,
    carried: b.crawl === 0 ? 0 : URCHIN_STRIDE * TEST * cycle(b.crawl).phase,
  };
}

function drawUrchin(b: EchinodermBuild): Drawn {
  const k = worldLook(b);
  // The test is drawn where it stands at the start of the count, and
  // carried on whole (`carried`); its oral spines and its feet walk.
  const pose: UrchinPose = { ...urchinPose(b), carried: 0 };
  const { u } = pose;
  const c = b.colors;
  const st = b.state;
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const P2 = (p: V3): Vec => onPage(k, p);
  const [thP, thA] = polesOf(u);
  // The test as a surface: u round it from the side turned away, v from
  // the peristome to the apical disc.
  const away = libm.atan2(k.v[1], k.v[0]) + Math.PI - pose.heading;
  const sheet: Sheet = {
    at: (uu, vv) => testAt(pose, vv, away + uu * TAU),
    normal: (uu, vv) => testNormal(pose, vv, away + uu * TAU),
  };
  // Closed over the apex, where the apical disc lies on it.
  const grid = sampled(k, sheet, 0, 1, 96, () => [thP, Math.PI], 40);
  const test = shadedFace(grid, "test", c.body, undefined, () => {
    // The five ambulacra, where the tube feet come through: lanes from
    // the mouth to the apex, a shade darker.
    const lanes = regions(
      grid,
      (at, uu) =>
        grid.toward[at]! > 0 ? AMBULACRUM - offAmbulacrum(away + uu * TAU) : -1,
      JUMP,
      "most",
    );
    return lanes.length === 0
      ? []
      : [
          path(outlines(lanes), {
            key: "ambulacra",
            fill: toned(c.body, -0.07, 0.01),
            stroke: null,
          }),
        ];
  });
  for (const o of test.outline) {
    pts.push(...o);
  }
  const testPts = pts.length;
  const edges: (readonly [Vec, Vec])[] = test.outline.flatMap((o) =>
    o.map((p, i) => [p, o[(i + 1) % o.length]!] as const),
  );
  const clear = 0.5 * 0.022 * u.a;
  /**
   * Whether points lie within the test's outline, half a spine's width
   * in from it at least: a spine behind the test drawn there would be
   * covered whole, its edges' blur with them.
   */
  const covered = (ps: readonly Vec[]): boolean =>
    ps.every(([x, y]) => {
      let inside = false;
      for (const [p, q] of edges) {
        if (p[1] > y !== q[1] > y) {
          const cross = p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]);
          inside = cross > x ? !inside : inside;
        }
        const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
        const t = clamp(
          ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1),
          0,
          1,
        );
        if (Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy) < clear) {
          return false;
        }
      }
      return inside;
    });
  let teethAt0: ((count: number) => Vec) | undefined;
  // Spines and tube feet, each with its depth, the far ones behind the test.
  type Piece = {
    depth: number;
    tone?: number;
    spike?: P.Subpath;
    tipPart?: P.Subpath;
    /** A spine the test covers whole, were it behind it. */
    covered?: boolean;
    /** Where a spine's anchor is: midway across its base. */
    mid?: Vec;
    stalk?: P.Subpath;
    sucker?: P.Subpath;
    tip?: Vec;
  };
  const ring = (ps: Vec[]): P.Subpath => P.polyline(ccwOf(ps), true)[0]!;
  const spineW = 0.022 * u.a;
  /** A spine at a phase of a crawl, or at rest. */
  const spineAt = (s: Spine, phase?: number): Piece => {
    let swing = 0;
    if (phase !== undefined) {
      // The oral spines walk, each its own step: planted, it leans back
      // as the test moves on; lifted, it swings forward.
      const step = stepOf(s.i, phase);
      swing = -(URCHIN_STRIDE * TEST * step.drift) / Math.max(0.2, s.len);
    }
    const base = testAt(pose, s.th, s.phi);
    const way = spineWay(pose, s, st.erect, swing);
    const tip = add3(base, scale3(way, s.len));
    const mid = add3(base, scale3(way, s.len * 0.55));
    const a = P2(base);
    const t = P2(tip);
    const m = P2(mid);
    const w0 = spineW * (0.75 + 0.5 * (s.len / u.spine));
    const spike = spikePts(a, t, w0, w0 * 0.22);
    return {
      depth: nearness(k, base) + 0.3 * nearness(k, way) * s.len,
      // A spine is lit as the surface it stands out of would be.
      tone: litBy(k, testNormal(pose, s.th, s.phi)),
      spike: ring(spike),
      tipPart: ring(spikePts(m, t, w0 * 0.62, w0 * 0.22)),
      covered: covered(spike),
      mid: [
        (spike[0]![0] + spike[2]![0]) / 2,
        (spike[0]![1] + spike[2]![1]) / 2,
      ],
      tip: t,
    };
  };
  const rest: Piece[] = [];
  /** How each piece that walks is drawn at a phase; none for one at rest then. */
  const walks: ((phase: number) => Piece | undefined)[] = [];
  for (const s of urchinSpines(u)) {
    const one = spineAt(s);
    pts.push(one.tip!);
    rest.push(one);
    walks.push((phase) =>
      s.th < 0.42 * Math.PI ? spineAt(s, phase) : undefined,
    );
  }
  // Tube feet in pairs of columns down each ambulacrum.
  const feetOut = st.feet;
  if (feetOut > 0.02) {
    let i = 0;
    for (let amb = 0; amb < 5; amb++) {
      for (const side of [-1, 1]) {
        for (let j = 0; j < 12; j++) {
          i++;
          const th = lerp(
            thP + 0.1,
            thA - 0.12,
            (j + 0.5 + (side > 0 ? 0.5 : 0)) / 12.5,
          );
          const phi = (amb * TAU) / 5 + side * 0.5 * AMBULACRUM * (TAU / 10);
          const base = testAt(pose, th, phi);
          const n = testNormal(pose, th, phi);
          const reach = u.foot * feetOut * (0.7 + 0.4 * hashed(i, 5));
          // A foot on the leading side reaches ahead as it steps.
          const lead = Math.max(0, libm.cos(phi));
          const footAt = (up: number): Piece => {
            const len = up === 0 ? reach : reach * (1 + 0.35 * lead * up);
            let way = norm3(add3(n, [0, 0, -0.15]));
            let tip = add3(base, scale3(way, len));
            if (tip[2] < 0) {
              // A foot that reaches the ground holds to it.
              const f = base[2] / Math.max(1e-6, base[2] - tip[2]);
              tip = add3(base, scale3(way, len * f));
              way = norm3(sub3(tip, base));
            }
            const t = P2(tip);
            return {
              depth: nearness(k, base) + 0.25 * nearness(k, way) * len,
              stalk: P.polyline([P2(base), t])[0]!,
              sucker: discOn(k, tip, way, 0.022 * u.a)[0]!,
              tip: t,
            };
          };
          const one = footAt(0);
          pts.push(one.tip!);
          rest.push(one);
          const at = i;
          walks.push((phase) => {
            const step = stepOf(at, phase);
            return lead > 0 && step.prog > 0 && step.prog < 1
              ? footAt(step.up)
              : undefined;
          });
        }
      }
    }
  }
  const piecesAt = (crawl: number): readonly Piece[] => {
    if (crawl === 0) {
      return rest;
    }
    const { phase } = cycle(crawl);
    return rest.map((p, i) => walks[i]!(phase) ?? p);
  };
  const middle = add3(aheadBy(pose.heading, pose.carried), [
    0,
    0,
    pose.lift + u.bL,
  ]);
  const centerDepth = nearness(k, middle);
  const layer = (ps: Piece[], name: string): Element[] => {
    const els: Element[] = [];
    const spikes = ps.filter((p) => p.spike !== undefined);
    const feet = ps.filter((p) => p.stalk !== undefined);
    if (feet.length > 0) {
      els.push(
        group({ key: "tubeFeet" }, [
          path(
            feet.map((p) => p.stalk!),
            {
              fill: null,
              stroke: c.foot,
              width: 0.016 * u.a,
              cap: "round",
            },
          ),
          path(
            feet.map((p) => p.sucker!),
            {
              fill: toned(c.foot, 0.08),
              stroke: null,
            },
          ),
        ]),
      );
    }
    if (spikes.length > 0) {
      // Drawn far to near in bands, each in three tones by the light.
      const bands = 5;
      const parts: Element[] = [];
      for (let band = 0; band < bands; band++) {
        const inBand = spikes.slice(
          Math.floor((band * spikes.length) / bands),
          Math.floor(((band + 1) * spikes.length) / bands),
        );
        for (const [lo, hi, dL] of SPINE_TONES) {
          // Behind the test, one it covers whole is left out; the bands
          // are taken first, so the rest are drawn in the order they were.
          const these = inBand.filter(
            (p) =>
              p.tone! >= lo &&
              p.tone! < hi &&
              !(name === "far" && p.covered === true),
          );
          if (these.length === 0) {
            continue;
          }
          const fill = toned(c.spine, dL);
          parts.push(
            path(
              these.map((p) => p.spike!),
              { fill, stroke: null },
            ),
            path(
              these.map((p) => p.tipPart!),
              {
                fill: toned(fill, 0.14, -0.01),
                stroke: null,
              },
            ),
          );
        }
      }
      els.push(group({ key: "spines" }, parts));
    }
    return els.length === 0 ? [] : [group({ key: name }, els)];
  };
  /** The spines and feet at a crawl, far and near, and their anchors. */
  const layered = (
    crawl: number,
  ): {
    far: Element[];
    near: Element[];
    anchors: Record<string, Vec>;
  } => {
    const pieces = piecesAt(crawl);
    const far = pieces
      .filter((p) => p.depth < centerDepth)
      .toSorted((p, q) => p.depth - q.depth);
    const near = pieces
      .filter((p) => p.depth >= centerDepth)
      .toSorted((p, q) => p.depth - q.depth);
    // The nearest spine and tube foot, for their anchors.
    const nearSpine = near.findLast((p) => p.spike !== undefined);
    const nearFoot = near.findLast((p) => p.stalk !== undefined);
    return {
      far: layer(far, "far"),
      near: layer(near, "near"),
      anchors: {
        ...(nearSpine === undefined ? {} : { spines: nearSpine.mid! }),
        ...(nearFoot === undefined ? {} : { tubeFeet: nearFoot.tip! }),
      },
    };
  };
  const moved = new Slots<Counts>();
  const still = layered(0);
  Object.assign(anchors, still.anchors);
  const LAYERS = new Map<number, ReturnType<typeof layered>>();
  /** The layers at a crawl, drawn once for the far and the near. */
  const layersAt = (crawl: number): ReturnType<typeof layered> => {
    if (crawl === 0) {
      return still;
    }
    let l = LAYERS.get(crawl);
    if (l === undefined) {
      LAYERS.clear();
      l = layered(crawl);
      LAYERS.set(crawl, l);
    }
    return l;
  };
  const els: Element[] = [
    moved.slot((at) => layersAt(at.crawl).far, still.far),
  ];
  els.push(...test.els);
  // The apical disc, seen from above or the side: the periproct and
  // its anus, the five genital plates (one the madreporite) and the
  // five ocular plates between them.
  const topN: V3 = [0, 0, 1];
  const top = testAt(pose, Math.PI, 0);
  const apicalEls: Element[] = [];
  if (b.view === "above") {
    const genital: Vec[][] = [];
    const ocular: Vec[][] = [];
    let mad: Vec[] = [];
    for (let j = 0; j < 5; j++) {
      const ag = ((2 * j + 1) * Math.PI) / 5 + pose.heading;
      const ao = (2 * j * Math.PI) / 5 + pose.heading;
      const pg = add3(top, [
        0.62 * u.apex * libm.cos(ag),
        0.62 * u.apex * libm.sin(ag),
        -0.01,
      ]);
      const po = add3(top, [
        0.86 * u.apex * libm.cos(ao),
        0.86 * u.apex * libm.sin(ao),
        -0.02,
      ]);
      const ring = ringOn(k, pg, topN, (j === 2 ? 0.36 : 0.3) * u.apex, 12);
      if (j === 2) {
        mad = ring;
      } else {
        genital.push(ring);
      }
      ocular.push(ringOn(k, po, topN, 0.16 * u.apex, 10));
    }
    apicalEls.push(
      group({ key: "apicalDisc" }, [
        path(outlines([...genital, mad]), {
          fill: toned(c.body, 0.1),
          stroke: null,
        }),
        path(outlines(ocular), { fill: toned(c.body, 0.05), stroke: null }),
      ]),
      path(P.polyline(ccwOf(mad), true), {
        key: "madreporite",
        fill: c.madreporite,
        stroke: null,
      }),
      group({ key: "periproct" }, [
        path(
          P.polyline(
            ccwOf(ringOn(k, add3(top, [0, 0, 0.005]), topN, 0.36 * u.apex, 16)),
            true,
          ),
          {
            fill: toned(c.body, -0.12),
            stroke: null,
          },
        ),
        path(
          P.polyline(
            ccwOf(ringOn(k, add3(top, [0, 0, 0.01]), topN, 0.08 * u.apex, 10)),
            true,
          ),
          {
            fill: toned(c.body, -0.4),
            stroke: null,
          },
        ),
      ]),
    );
    const ag = (5 * Math.PI) / 5 + pose.heading;
    anchors["madreporite"] = P2(
      add3(top, [
        0.62 * u.apex * libm.cos(ag),
        0.62 * u.apex * libm.sin(ag),
        0,
      ]),
    );
    anchors["periproct"] = P2(top);
    anchors["apicalDisc"] = genital[0]![0]!;
  }
  // The peristome from below: its soft membrane, the gills at its edge,
  // the buccal tube feet and the five teeth of Aristotle's lantern.
  const bottom = testAt(pose, 0, 0);
  const mouthEls: Element[] = [];
  if (b.view === "below") {
    const downN: V3 = [0, 0, -1];
    const membrane = ringOn(k, bottom, downN, u.peri, 36);
    const gills: Vec[][] = [];
    for (let j = 0; j < 10; j++) {
      const a = ((j + 0.5) * Math.PI) / 5 + pose.heading;
      const at = add3(bottom, [
        u.peri * 0.98 * libm.cos(a),
        u.peri * 0.98 * libm.sin(a),
        0,
      ]);
      for (let m = 0; m < 5; m++) {
        const aa = a + (m - 2) * 0.12;
        gills.push(
          ringOn(
            k,
            add3(at, [
              0.08 * u.peri * libm.cos(aa),
              0.08 * u.peri * libm.sin(aa),
              0,
            ]),
            downN,
            0.045 * u.peri,
            8,
          ),
        );
      }
    }
    const buccal: Vec[][] = [];
    for (let j = 0; j < 10; j++) {
      const a =
        ((j % 5) * 2 * Math.PI) / 5 + (j < 5 ? -0.16 : 0.16) + pose.heading;
      buccal.push(
        ringOn(
          k,
          add3(bottom, [
            0.62 * u.peri * libm.cos(a),
            0.62 * u.peri * libm.sin(a),
            0,
          ]),
          downN,
          0.05 * u.peri,
          10,
        ),
      );
    }
    const teethAt = (count: number): Element[] => {
      const chew =
        count === 0 ? 0 : libm.pow(libm.sin(Math.PI * cycle(count).phase), 2);
      const gape = Math.abs(st.bite - chew);
      const teeth: Vec[][] = [];
      for (let j = 0; j < 5; j++) {
        const a = ((2 * j + 1) * Math.PI) / 5 + pose.heading;
        const out = 0.06 * u.peri + 0.16 * u.peri * gape;
        const o: V3 = [out * libm.cos(a), out * libm.sin(a), 0];
        const tipP = add3(bottom, o);
        const l = add3(
          bottom,
          add3(o, [
            0.3 * u.peri * libm.cos(a - 0.32),
            0.3 * u.peri * libm.sin(a - 0.32),
            0,
          ]),
        );
        const r = add3(
          bottom,
          add3(o, [
            0.3 * u.peri * libm.cos(a + 0.32),
            0.3 * u.peri * libm.sin(a + 0.32),
            0,
          ]),
        );
        teeth.push([P2(tipP), P2(l), P2(r)]);
      }
      return [
        path(
          P.polyline(
            ccwOf(
              ringOn(
                k,
                bottom,
                downN,
                0.17 * u.peri + 0.12 * u.peri * gape,
                16,
              ),
            ),
            true,
          ),
          {
            key: "mouth",
            fill: toned(c.body, -0.45),
            stroke: null,
          },
        ),
        path(outlines(teeth), { key: "teeth", fill: "#f4efe2", stroke: null }),
      ];
    };
    const teeth0 = teethAt(0);
    /** Where the first tooth's tip is at a count of a chew. */
    const teethAnchor = (count: number): Vec => {
      const chew =
        count === 0 ? 0 : libm.pow(libm.sin(Math.PI * cycle(count).phase), 2);
      const gape = Math.abs(st.bite - chew);
      const a = Math.PI / 5 + pose.heading;
      const out = 0.06 * u.peri + 0.16 * u.peri * gape;
      return P2(add3(bottom, [out * libm.cos(a), out * libm.sin(a), 0]));
    };
    mouthEls.push(
      path(P.smooth(ccwOf(membrane), true), {
        key: "peristome",
        fill: toned(c.body, -0.06, 0.01),
        stroke: null,
      }),
      path(outlines(gills), {
        key: "gills",
        fill: toned(c.foot, -0.05),
        stroke: null,
      }),
      path(outlines(buccal), {
        key: "buccalFeet",
        fill: toned(c.foot, 0.08),
        stroke: null,
      }),
      moved.slot((at) => (at.chew === 0 ? teeth0 : teethAt(at.chew)), teeth0),
    );
    anchors["mouth"] = P2(bottom);
    anchors["gills"] = gills[2]![0]!;
    anchors["buccalFeet"] = buccal[0]![0]!;
    anchors["teeth"] = teethAnchor(0);
    teethAt0 = teethAnchor;
    anchors["peristome"] = P2(add3(bottom, [0.7 * u.peri, 0, 0]));
  }
  if (b.view === "below") {
    // From below the peristome lies on the test, under its oral spines.
    els.push(...mouthEls);
  }
  els.push(moved.slot((at) => layersAt(at.crawl).near, still.near));
  // From the side the apical disc lies hidden among the spines on top.
  if (b.view === "above") {
    els.push(...apicalEls);
  }
  anchors["test"] = P2(
    testAt(pose, 0.55 * Math.PI, -Math.PI / 2 - pose.heading + 0.4),
  );
  // The ambulacrum nearest the viewer, at the ambitus.
  const facing = libm.atan2(-k.v[1], -k.v[0]) - pose.heading;
  const lane = Math.round(facing / (TAU / 5)) * (TAU / 5);
  anchors["ambulacra"] = P2(
    testAt(
      pose,
      (b.view === "below" ? 0.3 : b.view === "above" ? 0.75 : 0.5) * Math.PI,
      lane,
    ),
  );
  anchors["center"] = P2(middle);
  const carried = (crawl: number): Vec =>
    crawl === 0
      ? [0, 0]
      : P2(aheadBy(pose.heading, URCHIN_STRIDE * TEST * cycle(crawl).phase));
  // Drawn at a crawl, as the box is taken through one, its points are
  // carried with it.
  const [dx, dy] = carried(b.crawl);
  return {
    els: [group({ key: "body" }, els)],
    pts:
      b.crawl === 0
        ? pts
        : [
            ...pts.slice(0, testPts),
            ...piecesAt(b.crawl).map((p) => p.tip!),
            ...pts.slice(testPts + rest.length),
          ].map(([x, y]): Vec => [x + dx, y + dy]),
    anchors,
    slots: moved,
    carried,
    anchorsAt: (at) => ({
      ...layersAt(at.crawl).anchors,
      ...(teethAt0 === undefined ? {} : { teeth: teethAt0(at.chew) }),
    }),
  };
}

// ----- A brittle star ----------------------------------------------------------------------

/** A brittle star's measures in drawing units. */
interface Brittle {
  readonly R: number;
  /** The disc's radius, and its height. */
  readonly rd: number;
  readonly hd: number;
  /** An arm's half width at its base, and its length from the disc's margin. */
  readonly w0: number;
  readonly len: number;
  /** Its joints: how many, from the disc to the tip. */
  readonly joints: number;
  /** Its spines' length, over its width there. */
  readonly spines: number;
}

function brittleOf(b: EchinodermBuild): Brittle {
  const R = REACH;
  const rd = b.shape.disc * R;
  const w0 = (b.shape.arm * R) / 2;
  const len = R - 0.92 * rd;
  return {
    R,
    rd,
    hd: 0.42 * rd,
    w0,
    len,
    // A joint about as long as the arm is wide near its base, shortening toward the tip.
    joints: Math.max(24, Math.round(len / (1.3 * w0))),
    spines: b.shape.spines,
  };
}

const brittleHalf = (g: Brittle, s: number): number =>
  g.w0 * (1 - 0.78 * libm.pow(clamp(s / g.len), 1.1));

/** Arm `k`'s centerline in the world, and the way each point heads, at `n + 1` points from the disc out. */
interface ArmLine {
  readonly at: V3[];
  readonly way: V3[];
  readonly s: number[];
}

/** Which arm does what in the rowing gait: the leading arm, the pair that row, the pair that trail. */
const ROLE = ["lead", "row", "trail", "trail", "row"] as const;

/** How far a stroke carries a brittle star, over its reach: judged. */
const BRITTLE_STRIDE = 0.12;

/**
 * Arm `k` at the build's crawl: carried on with the disc, or with
 * `carry` false where the stroke has left it, for a drawing carried on
 * whole.
 */
function armLine(
  b: EchinodermBuild,
  g: Brittle,
  k: number,
  n = 80,
  carry = true,
): ArmLine {
  const st = b.state;
  const phase = cycle(b.crawl).phase;
  const rowing = b.crawl !== 0;
  const a0 = (k * TAU) / 5;
  // At rest each arm bends gently, each its own way, as a resting
  // brittle star's do.
  const bendAmp = (0.35 + 0.3 * hashed(k, 3)) * (hashed(k, 4) < 0.5 ? -1 : 1);
  // Rowing: the pair beside the leading arm sweep back together, pressed
  // to the ground, and swing forward raised; the trailing pair drag.
  // Each stroke starts and ends at rest, so a whole count is the star at rest.
  let base = 0;
  let lift = 0;
  let stroke = 0;
  if (rowing) {
    const power = phase < 0.5;
    const p = power
      ? smoothstep(phase / 0.5)
      : 1 - smoothstep((phase - 0.5) / 0.5);
    stroke = p;
    const role = ROLE[k]!;
    if (role === "row") {
      const side = k === 1 ? 1 : -1;
      base = side * 0.55 * p;
      lift = power ? 0 : libm.sin(Math.PI * ((phase - 0.5) / 0.5)) * 0.35;
    } else if (role === "trail") {
      base = (k === 2 ? -1 : 1) * 0.1 * p;
    }
  }
  const raised = st.raise * (k === 0 || k === 2 ? 1 : 0);
  const carried =
    rowing && carry ? BRITTLE_STRIDE * g.R * smoothstep(clamp(phase / 0.5)) : 0;
  const at: V3[] = [];
  const way: V3[] = [];
  const ss: number[] = [];
  let heading = a0 + base;
  let climb = 0.08 + raised * 0.9 + lift;
  const start: V3 = [0.86 * g.rd * libm.cos(a0), 0.86 * g.rd * libm.sin(a0), 0];
  let p: V3 = start;
  const ds = g.len / n;
  for (let i = 0; i <= n; i++) {
    const s = i * ds;
    const f = s / g.len;
    const r = brittleHalf(g, s);
    ss.push(s);
    // The arm bends side to side less as it lifts, and a raised arm
    // curls back at its tip.
    const bend = ROLE[k] === "trail" ? 1 - 0.4 * stroke : 1;
    // Toward its tip an arm curls, as a resting brittle star's do.
    const turn =
      (bendAmp *
        bend *
        (libm.cos(Math.PI * f * 1.2 + k) +
          2.2 * smoothstep(clamp((f - 0.72) / 0.28)))) /
      g.len;
    const d: V3 = [
      libm.cos(heading) * libm.cos(climb),
      libm.sin(heading) * libm.cos(climb),
      libm.sin(climb),
    ];
    const ground = r;
    const q: V3 = [p[0], p[1], Math.max(ground, p[2])];
    const w = aboutZ(q, b.heading);
    const ahead = aheadBy(b.heading, carried);
    at.push([w[0] + ahead[0], w[1] + ahead[1], w[2]]);
    way.push(aboutZ(d, b.heading));
    p = add3(p, scale3(d, ds));
    heading += turn * ds * 1.4;
    // Down to the ground from the disc's margin; up, if raised, and curling.
    const want =
      raised > 0
        ? raised * (1.2 - 2.2 * f)
        : -0.25 * smoothstep(clamp(f / 0.1)) + lift * (1 - f);
    climb = lerp(climb, want, 0.12);
  }
  return { at, way, s: ss };
}

/** The disc's margin at azimuth `a`, from the leading arm: round, a little fuller between the arms. */
const discEdge = (g: Brittle, a: number): number =>
  g.rd * (1 + (0.05 * (1 - libm.cos(5 * a))) / 2);

function drawBrittle(b: EchinodermBuild): Drawn {
  const k = worldLook(b);
  const g = brittleOf(b);
  const c = b.colors;
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const P2 = (p: V3): Vec => onPage(k, p);
  const below = b.view === "below";
  // The body is drawn where it stands at the start of the count, and
  // carried on whole (`carried`): the disc and the leading arm move with
  // it and no more, and the other arms row and drag.
  /** How far a crawl has carried it, in the world. */
  const carriedAt = (crawl: number): V3 =>
    aheadBy(
      b.heading,
      crawl === 0
        ? 0
        : BRITTLE_STRIDE * g.R * smoothstep(clamp(cycle(crawl).phase / 0.5)),
    );
  const origin = P2([0, 0, 0]);
  const onPageBy = (d: V3): Vec => {
    const [x, y] = P2(d);
    return [x - origin[0], y - origin[1]];
  };
  const lift = g.w0 * 1.6;
  const discAt = (a: number, f: number, under = false): V3 => {
    const rr = discEdge(g, a) * f;
    const h = under
      ? lift * 0.7
      : lift * 0.7 + g.hd * libm.pow(Math.sqrt(Math.max(0, 1 - f * f)), 1.2);
    return aboutZ([rr * libm.cos(a), rr * libm.sin(a), h], b.heading);
  };
  const toLight: Vec = [-0.55, 0.83];
  /** An arm on its line, with the points it reaches and its anchors. */
  const armOf = (
    i: number,
    line: ArmLine,
  ): {
    el: Element;
    q: Vec[];
    feet?: Vec;
    anchors: Record<string, Vec>;
  } => {
    const own: Record<string, Vec> = {};
    let footAnchor: Vec | undefined;
    const els: Element[] = [];
    const q = line.at.map(P2);
    const rr = line.s.map((s) => brittleHalf(g, s));
    // Spines first, under the arm: each joint's pair, out to either side
    // and toward the tip.
    const spines: Vec[][] = [];
    const feet: Vec[][] = [];
    const joints: Vec[][] = [];
    const bands: Vec[][] = [];
    const n = line.at.length - 1;
    for (let j = 1; j < g.joints; j++) {
      const s = (j / g.joints) * g.len;
      const f = (s / g.len) * n;
      const m = Math.min(n - 1, Math.floor(f));
      const t = f - m;
      const at: V3 = [
        lerp(line.at[m]![0], line.at[m + 1]![0], t),
        lerp(line.at[m]![1], line.at[m + 1]![1], t),
        lerp(line.at[m]![2], line.at[m + 1]![2], t),
      ];
      const way = line.way[m]!;
      const across = norm3(cross3([0, 0, 1], way), [0, 1, 0]);
      const r = brittleHalf(g, s);
      const L = g.spines * 2 * r * (0.85 + 0.3 * hashed(j + 31 * i, 7));
      for (const side of [-1, 1]) {
        const root = add3(at, scale3(across, side * r * 0.85));
        // Seven a side, longest in the middle of the joint's row: those
        // that show past the arm, fanned toward the tip.
        for (const [tilt, f] of [
          [0.1, 0.75],
          [0.35, 1],
          [0.65, 0.85],
        ] as const) {
          const d = norm3(
            add3(
              scale3(across, side),
              add3(scale3(way, tilt), [0, 0, 0.15 - 0.3 * tilt]),
            ),
          );
          spines.push([P2(root), P2(add3(root, scale3(d, L * f)))]);
        }
        if (below) {
          const fr = add3(
            at,
            add3(scale3(across, side * r * 0.55), [0, 0, -r]),
          );
          const fd = norm3(add3(scale3(across, side * 0.7), [0, 0, -1]));
          feet.push([
            P2(fr),
            P2(add3(fr, scale3(fd, r * 1.3 * Math.max(0.2, b.state.feet)))),
          ]);
        }
      }
      // The joint: a line across the arm where one plate meets the next.
      const l = P2(add3(at, scale3(across, r * 0.92)));
      const rt = P2(add3(at, scale3(across, -r * 0.92)));
      joints.push([l, rt]);
      if (j % 8 < 3) {
        const s2 = Math.min(g.len, s + (3 / g.joints) * g.len);
        const f2 = (s2 / g.len) * n;
        const a2 = line.at[Math.min(n, Math.round(f2))]!;
        const r2 = brittleHalf(g, s2);
        const w2 = norm3(
          cross3([0, 0, 1], line.way[Math.min(n, Math.round(f2))]!),
          [0, 1, 0],
        );
        if (j % 8 === 0) {
          bands.push([
            P2(add3(at, scale3(across, r))),
            P2(add3(a2, scale3(w2, r2))),
            P2(add3(a2, scale3(w2, -r2))),
            P2(add3(at, scale3(across, -r))),
          ]);
        }
      }
    }
    els.push(
      path(lines(spines), {
        key: "armSpines",
        fill: null,
        stroke: c.spine,
        width: 0.2 * g.w0,
        cap: "round",
      }),
    );
    if (feet.length > 0) {
      footAnchor = feet[Math.floor(feet.length / 3)]![1]!;
      els.push(
        path(lines(feet), {
          key: "tubeFeet",
          fill: null,
          stroke: c.foot,
          width: 0.22 * g.w0,
          cap: "round",
        }),
      );
    }
    // The arm: a tube along its centerline, lit along its upper side.
    const body: Vec[] = tubeOutline(q, rr);
    els.push(
      path(simple(ccwOf(body), true), {
        key: "arms",
        fill: c.body,
        stroke: null,
      }),
    );
    if (bands.length > 0) {
      els.push(
        path(outlines(bands), { key: "bands", fill: c.band, stroke: null }),
      );
    }
    const lit = tubeOutline(
      q.map((p, j): Vec => [
        p[0] + toLight[0] * rr[j]! * 0.35,
        p[1] + toLight[1] * rr[j]! * 0.35,
      ]),
      rr.map((r) => r * 0.38),
    );
    els.push(
      path(simple(ccwOf(lit), true), {
        fill: toned(c.body, below ? 0.04 : 0.1),
        stroke: null,
        opacity: 0.45,
      }),
    );
    els.push(
      path(lines(joints), {
        key: below ? "ventralPlates" : "armPlates",
        fill: null,
        stroke: toned(c.body, -0.22),
        width: 0,
        pen: 0.0035,
      }),
    );
    if (i === 0) {
      own["arm"] = q[Math.round(n * 0.45)]!;
      own["tip"] = q[n]!;
      own["armSpines"] = spines[Math.min(spines.length - 1, 40)]![1]!;
    }
    return {
      el: group({ key: `arm${i}` }, els),
      q,
      ...(footAnchor === undefined ? {} : { feet: footAnchor }),
      anchors: own,
    };
  };
  // The leading arm holds its shape through a stroke: drawn once.
  const leadLine = armLine({ ...b, crawl: 0 }, g, 0, 80, false);
  const lead = armOf(0, leadLine);
  /** The arms at a crawl, far to near. */
  const armsAt = (crawl: number): ReturnType<typeof armOf>[] => {
    const at = { ...b, crawl };
    const lines = Array.from({ length: 5 }, (_, i) => ({
      i,
      line: i === 0 ? leadLine : armLine(at, g, i, 80, false),
    }));
    lines.sort(
      (p, q) => nearness(k, p.line.at[30]!) - nearness(k, q.line.at[30]!),
    );
    return lines.map(({ i, line }) => (i === 0 ? lead : armOf(i, line)));
  };
  const still = armsAt(0);
  const ARMS = new Map<number, ReturnType<typeof armOf>[]>();
  /** The arms at a crawl, drawn once for its frame. */
  const rowed = (crawl: number): ReturnType<typeof armOf>[] => {
    if (crawl === 0) {
      return still;
    }
    let a = ARMS.get(crawl);
    if (a === undefined) {
      ARMS.clear();
      a = armsAt(crawl);
      ARMS.set(crawl, a);
    }
    return a;
  };
  /** The first tube foot's anchor among the arms, far to near. */
  const footOf = (arms: readonly ReturnType<typeof armOf>[]): Vec | undefined =>
    arms.find((a) => a.feet !== undefined)?.feet;
  Object.assign(anchors, lead.anchors);
  const shift = onPageBy(carriedAt(b.crawl));
  for (const a of rowed(b.crawl)) {
    for (const [x, y] of a.q) {
      pts.push([x + shift[0], y + shift[1]]);
    }
  }
  const moved = new Slots<Counts>();
  const armEls = [
    moved.slot(
      (at) => rowed(at.crawl).map((a) => a.el),
      still.map((a) => a.el),
    ),
  ];
  // The disc: a low dome, its top set with spinelets and, at each arm's
  // base, a pair of bare radial shields.
  const ring = (f: number, under = false): Vec[] =>
    Array.from({ length: 60 }, (_, j) => P2(discAt((j / 60) * TAU, f, under)));
  const discEls: Element[] = [];
  const sheet: Sheet = {
    at: (uu, vv) => discAt(uu * TAU, vv),
  };
  const grid = sampled(k, sheet, 0, 1, 72, () => [0.02, 1], 16);
  const face = below
    ? {
        els: [
          path(P.polyline(ccwOf(ring(1, true)), true), {
            key: "disc",
            fill: c.oral,
            stroke: null,
          }),
        ],
        outline: [ring(1, true)],
      }
    : shadedFace(grid, "disc", c.body);
  for (const o of face.outline) {
    for (const [x, y] of o) {
      pts.push([x + shift[0], y + shift[1]]);
    }
  }
  discEls.push(...face.els);
  if (!below) {
    const shields: Vec[][] = [];
    for (let j = 0; j < 5; j++) {
      for (const side of [-1, 1]) {
        const a = (j * TAU) / 5 + side * 0.2;
        const pts2: Vec[] = [];
        for (let m = 0; m <= 8; m++) {
          const f = lerp(0.5, 0.94, m / 8);
          pts2.push(P2(discAt(a + side * 0.07 * (m / 8), f)));
        }
        for (let m = 8; m >= 0; m--) {
          const f = lerp(0.5, 0.94, m / 8);
          pts2.push(
            P2(
              discAt(
                a +
                  side *
                    (0.07 * (m / 8) +
                      0.16 * libm.sin((Math.PI * m) / 8) +
                      0.05),
                f,
              ),
            ),
          );
        }
        shields.push(pts2);
      }
    }
    discEls.push(
      path(outlines(shields), {
        key: "radialShields",
        fill: toned(c.body, 0.12, -0.01),
        stroke: null,
      }),
    );
    const dots: Vec[][] = [];
    for (let j = 0; j < 140; j++) {
      const f = Math.sqrt((j + 0.5) / 140) * 0.95;
      const a = j * 2.399963;
      const off = (((a % (TAU / 5)) + TAU / 5) % (TAU / 5)) / (TAU / 5);
      if (
        f > 0.48 &&
        (Math.abs(off - 0.04) < 0.07 ||
          Math.abs(off - 0.96) < 0.07 ||
          off < 0.11 ||
          off > 0.89)
      ) {
        continue;
      }
      const p = discAt(a, f);
      dots.push(ringOn(k, p, [0, 0, 1], 0.03 * g.rd, 6));
    }
    discEls.push(
      path(outlines(dots), {
        key: "spinelets",
        fill: c.spine,
        stroke: null,
        opacity: 0.9,
      }),
    );
    anchors["radialShields"] = P2(discAt(0.2, 0.75));
  } else {
    // From below: the five jaws meeting at the mouth, an oral shield
    // outside each (one the madreporite), and the bursal slits beside
    // each arm's base.
    const jaws: Vec[][] = [];
    const shields: Vec[][] = [];
    const slits: Vec[][] = [];
    for (let j = 0; j < 5; j++) {
      const a = ((2 * j + 1) * Math.PI) / 5;
      jaws.push([
        P2(discAt(a, 0.06, true)),
        P2(discAt(a - 0.28, 0.42, true)),
        P2(discAt(a, 0.5, true)),
        P2(discAt(a + 0.28, 0.42, true)),
      ]);
      const sh: Vec[] = [];
      for (let m = 0; m < 12; m++) {
        const t = (m / 12) * TAU;
        sh.push(
          P2(discAt(a + 0.16 * libm.cos(t), 0.64 + 0.09 * libm.sin(t), true)),
        );
      }
      shields.push(sh);
      if (j === 4) {
        anchors["madreporite"] = P2(discAt(a, 0.64, true));
      }
      for (const side of [-1, 1]) {
        const aa = a + side * 0.36;
        slits.push([
          P2(discAt(aa, 0.48, true)),
          P2(discAt(aa + side * 0.04, 0.95, true)),
        ]);
      }
    }
    discEls.push(
      path(outlines(jaws), {
        key: "jaws",
        fill: toned(c.oral, 0.08),
        stroke: null,
      }),
      // One oral shield is the madreporite: the last, nearest the arm behind.
      path(outlines(shields.slice(0, 4)), {
        key: "oralShields",
        fill: toned(c.oral, -0.06),
        stroke: null,
      }),
      path(outlines(shields.slice(4)), {
        key: "madreporite",
        fill: c.madreporite,
        stroke: null,
      }),
      path(lines(slits), {
        key: "bursalSlits",
        fill: null,
        stroke: toned(c.oral, -0.4),
        width: 0.05 * g.rd,
        cap: "round",
      }),
      path(P.polyline(ccwOf(ring(0.07, true)), true), {
        key: "mouth",
        fill: toned(c.oral, -0.5),
        stroke: null,
      }),
    );
    anchors["mouth"] = P2(discAt(0, 0, true));
    anchors["jaws"] = P2(discAt(Math.PI / 5, 0.3, true));
    anchors["bursalSlits"] = P2(discAt(Math.PI / 5 + 0.36, 0.75, true));
  }
  anchors["disc"] = P2(discAt(0, 0, below));
  anchors["center"] = anchors["disc"]!;
  const foot = footOf(still);
  if (foot !== undefined) {
    anchors["tubeFeet"] = foot;
  }
  return {
    els: [
      group({ key: "body" }, [...armEls, group({ key: "discParts" }, discEls)]),
    ],
    pts,
    anchors,
    slots: moved,
    carried: (crawl) => onPageBy(carriedAt(crawl)),
    anchorsAt: (at) => {
      const f = footOf(rowed(at.crawl));
      return f === undefined ? {} : { tubeFeet: f };
    },
  };
}

/** A tube's outline on the page along points `q`, `r` wide at each, rounded at its tip. */
function tubeOutline(q: readonly Vec[], r: readonly number[]): Vec[] {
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

// ----- Sections ----------------------------------------------------------------------------

/** The colors inside, where the plan does not take them from the animal: judged from dissections and plates. */
const INSIDE = {
  coelom: "#43302c",
  calcite: "#efe4cf",
  pyloricStomach: "#d6b089",
  pyloricCeca: "#a8893a",
  lumen: "#2a1c1a",
  gonad: "#e39a44",
  intestine: "#c9937a",
  rectalCeca: "#6f7434",
  axialGland: "#8a5a48",
  nerve: "#f6eee4",
  lantern: "#efe7d6",
  tooth: "#fbf7ee",
  muscle: "#c98a7a",
} as const;

/** A closed, smoothed outline through `pts`, counterclockwise. */
const blob = (pts: readonly Vec[]): P.Path => P.smooth(ccwOf([...pts]), true);

/** A tube on the page along `line`, `w` across, as a stroked line. */
const tubeLine = (
  line: readonly Vec[],
  w: number,
  color: string,
  key?: string,
): Element =>
  path(P.smooth([...line]), {
    ...(key === undefined ? {} : { key }),
    fill: null,
    stroke: color,
    width: w,
    cap: "round",
  });

/** Short marks across a line every `step`, as the rings of a stone canal. */
function ringsAlong(line: readonly Vec[], step: number, half: number): Vec[][] {
  const out: Vec[][] = [];
  let carry = step / 2;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const d: Vec = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(d[0], d[1]);
    if (l < 1e-9) {
      continue;
    }
    const n: Vec = [-d[1] / l, d[0] / l];
    let at = carry;
    while (at < l) {
      const p: Vec = [a[0] + (d[0] * at) / l, a[1] + (d[1] * at) / l];
      out.push([
        [p[0] + n[0] * half, p[1] + n[1] * half],
        [p[0] - n[0] * half, p[1] - n[1] * half],
      ]);
      at += step;
    }
    carry = at - l;
  }
  return out;
}

/** Points along a smooth curve through `ctl`, `n` of them, for marks and anchors. */
function alongCurve(ctl: readonly Vec[], n: number): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * (ctl.length - 1);
    const j = Math.min(ctl.length - 2, Math.floor(t));
    const f = t - j;
    // Catmull-Rom through the control points.
    const p0 = ctl[Math.max(0, j - 1)]!;
    const p1 = ctl[j]!;
    const p2 = ctl[j + 1]!;
    const p3 = ctl[Math.min(ctl.length - 1, j + 2)]!;
    const cr = (a: number, b: number, c: number, d: number): number =>
      0.5 *
      (2 * b +
        (-a + c) * f +
        (2 * a - 5 * b + 4 * c - d) * f * f +
        (-a + 3 * b - 3 * c + d) * f * f * f);
    out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
  }
  return out;
}

/** The cut's parts from the back to the front: the gut over the water vascular system in the arm, the canals by the mouth over the gut. */
const STAR_CUT_LAYERS = [
  "bodyWall",
  "coelom",
  "ossicles",
  "spines",
  "madreporite",
  "gonad",
  "ampullae",
  "radialCanal",
  "radialNerve",
  "tubeFeet",
  "cardiacStomach",
  "pyloricStomach",
  "pyloricCeca",
  "intestine",
  "rectalCeca",
  "mouth",
  "peristome",
  "anus",
  "axialGland",
  "stoneCanal",
  "ringCanal",
  "tiedemannBodies",
  "eyespots",
];

/** Elements put in the order of their keys in `layers`, stably; unkeyed ones keep their place after the one before. */
function inLayers(
  els: readonly Element[],
  layers: readonly string[],
): Element[] {
  let last = 0;
  const ranked = els.map((e, i) => {
    const at = e.key === undefined ? -1 : layers.indexOf(e.key);
    last = at < 0 ? last : at;
    return { e, rank: last, i };
  });
  ranked.sort((x, y) => x.rank - y.rank || x.i - y.i);
  return ranked.map((r) => r.e);
}

/**
 * A sea star cut down the middle of one arm and on through the disc to
 * the interradius opposite, where the madreporite lies, seen square on:
 * the plate the textbooks draw. The cut face is drawn as the animal is
 * measured, not stretched; the arm runs to the right (to the left when
 * facing left).
 */
function drawStarCut(b: EchinodermBuild): Drawn {
  const pose = starPose(b);
  const { g } = pose;
  const c = b.colors;
  const flip = libm.cos(b.heading) >= 0 ? 1 : -1;
  const y0 = pose.clear;
  const pt = (s: number, y: number): Vec => [flip * s, y];
  const H = (s: number): number => starHeight(g, s, 0);
  const tw = 0.085 * g.hd;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  // Where the cut ends: the margin at the interradius, and the arm's tip.
  let sL = 0;
  while (H(sL - 0.002) > 1e-4 && sL > -g.R) {
    sL -= 0.002;
  }
  const sR = g.R;
  const N = 260;
  const at = (i: number): number => lerp(sL, sR, i / N);
  // The body wall, cut: the whole section's outline.
  const outer: Vec[] = [];
  for (let i = 0; i <= N; i++) {
    outer.push(pt(at(i), y0));
  }
  for (let i = N; i >= 0; i--) {
    outer.push(pt(at(i), y0 + H(at(i))));
  }
  pts.push(...outer);
  els.push(
    path(P.polyline(ccwOf(outer), true), {
      key: "bodyWall",
      fill: c.body,
      stroke: null,
    }),
  );
  // The coelom inside it, where the cavity is taller than the walls.
  const inside = (s: number): number => H(s) - 2 * tw;
  let sa = sL;
  while (inside(sa) <= 0 && sa < 0) {
    sa += 0.002;
  }
  let sb = sR;
  while (inside(sb) <= 0 && sb > 0) {
    sb -= 0.002;
  }
  const lo = (s: number): number => y0 + tw;
  const hi = (s: number): number => y0 + H(s) - tw;
  const cavity: Vec[] = [];
  for (let i = 0; i <= 160; i++) {
    const s = lerp(sa, sb, i / 160);
    cavity.push(pt(s, lo(s)));
  }
  for (let i = 160; i >= 0; i--) {
    const s = lerp(sa, sb, i / 160);
    cavity.push(pt(s, Math.max(lo(s), hi(s))));
  }
  els.push(
    path(P.polyline(ccwOf(cavity), true), {
      key: "coelom",
      fill: INSIDE.coelom,
      stroke: null,
    }),
  );
  anchors["coelom"] = pt(0.62 * g.R, y0 + 0.5 * H(0.62 * g.R));
  anchors["bodyWall"] = pt(0.45 * g.R, y0 + H(0.45 * g.R) - 0.5 * tw);
  // The ossicles of the aboral wall, a mesh of small plates in the skin.
  const oss: Vec[][] = [];
  for (
    let s = sL + 0.03 * g.R, i = 0;
    s < sR - 0.03 * g.R;
    s += 0.021 * g.R, i++
  ) {
    if (H(s) < 2.4 * tw) {
      continue;
    }
    const y = y0 + H(s) - tw * (0.45 + 0.2 * (hashed(i, 21) - 0.5));
    oss.push(
      ovalPts(
        pt(s, y),
        0.0075 * g.R,
        0.28 * tw,
        8,
        0.4 * (hashed(i, 22) - 0.5),
      ),
    );
  }
  // The ambulacral ossicles along the arm's floor, the groove's roof.
  const feetAt: number[] = [];
  for (let s = 0.5 * g.r; s < g.R - 1.4 * g.wt; s += 0.05 * g.R) {
    feetAt.push(s);
  }
  for (let i = 0; i + 1 < feetAt.length; i++) {
    const s = (feetAt[i]! + feetAt[i + 1]!) / 2;
    oss.push(ovalPts(pt(s, y0 + 0.5 * tw), 0.008 * g.R, 0.42 * tw, 8));
  }
  els.push(
    path(outlines(oss), {
      key: "ossicles",
      fill: toned(c.body, 0.3),
      stroke: null,
    }),
  );
  anchors["ossicles"] = pt(0.5 * (feetAt[3]! + feetAt[4]!), y0 + 0.5 * tw);
  // Spines on the aboral face, the larger in the row along the midline.
  const spines: Vec[][] = [];
  for (let s = sL + 0.02 * g.R; s < sR - 0.5 * g.wt; s += 0.034 * g.R) {
    const y = y0 + H(s);
    const d = 0.004;
    const slope = (H(s + d) - H(s - d)) / (2 * d);
    const n0 = [-slope * flip, 1];
    const nl = Math.hypot(n0[0]!, n0[1]!);
    const n: Vec = [n0[0]! / nl, n0[1]! / nl];
    const base = pt(s, y);
    const rS = 0.011 * g.R;
    spines.push(
      Array.from({ length: 9 }, (_, j): Vec => {
        const a = (Math.PI * j) / 8;
        const along: Vec = [n[1], -n[0]];
        return [
          base[0] + along[0] * rS * libm.cos(a) + n[0] * rS * 1.1 * libm.sin(a),
          base[1] + along[1] * rS * libm.cos(a) + n[1] * rS * 1.1 * libm.sin(a),
        ];
      }),
    );
  }
  els.push(
    path(outlines(spines), { key: "spines", fill: c.spine, stroke: null }),
  );
  anchors["spines"] = pt(0.7 * g.R, y0 + H(0.7 * g.R) + 0.01 * g.R);
  for (const sp of spines) {
    pts.push(...sp);
  }
  const H0 = H(0);
  // The madreporite on the aboral face, its pores running down into
  // the stone canal, which falls to the ring canal round the mouth.
  const sM = -b.shape.madreporite * g.r;
  const yM = y0 + H(sM);
  const madW = 0.03 * g.R;
  const mad: Vec[] = [];
  for (let j = 0; j <= 12; j++) {
    const f = j / 12;
    const sx = sM + madW * (2 * f - 1);
    mad.push(pt(sx, y0 + H(sx) + 0.35 * tw * libm.sin(Math.PI * f)));
  }
  for (let j = 12; j >= 0; j--) {
    const sx = sM + madW * ((2 * j) / 12 - 1);
    mad.push(pt(sx, y0 + H(sx) - 0.9 * tw));
  }
  const pores: Vec[][] = [];
  for (let j = -2; j <= 2; j++) {
    const sx = sM + j * 0.32 * madW;
    pores.push([
      pt(sx, y0 + H(sx) + 0.1 * tw),
      pt(sM + j * 0.2 * madW, y0 + H(sx) - 0.85 * tw),
    ]);
  }
  els.push(
    group({ key: "madreporite" }, [
      path(P.polyline(ccwOf(mad), true), { fill: c.madreporite, stroke: null }),
      path(lines(pores), {
        fill: null,
        stroke: toned(c.madreporite, -0.3),
        width: 0.0025 * g.R,
        cap: "round",
      }),
    ]),
  );
  anchors["madreporite"] = pt(sM, yM + 0.2 * tw);
  const ringY = y0 + tw + 0.022 * g.R;
  const ringS = 0.19 * g.r;
  const stone = alongCurve(
    [
      pt(sM, yM - 0.9 * tw),
      pt(sM + 0.12 * g.r, y0 + 0.62 * H(sM + 0.12 * g.r)),
      pt(-ringS - 0.12 * g.r, ringY + 0.4 * (H0 * 0.3)),
      pt(-ringS, ringY + 0.012 * g.R),
    ],
    40,
  );
  // The axial gland beside it, and the stone canal with its rings.
  els.push(
    tubeLine(
      stone.map(([x, y]): Vec => [x + flip * 0.016 * g.R, y]),
      0.02 * g.R,
      INSIDE.axialGland,
      "axialGland",
    ),
  );
  els.push(
    group({ key: "stoneCanal" }, [
      tubeLine(stone, 0.014 * g.R, INSIDE.calcite),
      path(lines(ringsAlong(stone, 0.012 * g.R, 0.007 * g.R)), {
        fill: null,
        stroke: toned(INSIDE.calcite, -0.25),
        width: 0.003 * g.R,
      }),
    ]),
  );
  anchors["stoneCanal"] = stone[20]!;
  anchors["axialGland"] = [stone[12]![0] + flip * 0.02 * g.R, stone[12]![1]];
  // The cardiac stomach fills the disc's floor, folded, a pouch reaching
  // into the arm's base; the pyloric stomach lies flat over it, its
  // ducts running out into the arm to the pyloric ceca.
  const card: Vec[] = [];
  const cx = 0.06 * g.r;
  const cw = 0.78 * g.r;
  const cBot = y0 + tw + 0.03 * g.R;
  const cTop = y0 + 0.52 * H0;
  for (let j = 0; j < 40; j++) {
    const a = (j / 40) * TAU;
    const lobe = 1 + 0.06 * libm.sin(7 * a);
    const rx = cw * lobe * (libm.cos(a) > 0 ? 1.12 : 1);
    const ry = ((cTop - cBot) / 2) * lobe;
    card.push(pt(cx + rx * libm.cos(a), (cTop + cBot) / 2 + ry * libm.sin(a)));
  }
  const folds: Vec[][] = [];
  for (let j = 0; j < 5; j++) {
    const s0 = cx + (j - 2) * 0.28 * cw;
    folds.push(
      alongCurve(
        [
          pt(s0, cBot + 0.2 * (cTop - cBot)),
          pt(s0 + 0.06 * cw, (cTop + cBot) / 2),
          pt(s0 - 0.02 * cw, cTop - 0.15 * (cTop - cBot)),
        ],
        10,
      ),
    );
  }
  els.push(
    group({ key: "cardiacStomach" }, [
      path(blob(card), { fill: c.stomach, stroke: null }),
      path(lines(folds), {
        fill: null,
        stroke: toned(c.stomach, -0.2),
        width: 0.003 * g.R,
        cap: "round",
      }),
    ]),
  );
  anchors["cardiacStomach"] = pt(cx - 0.3 * cw, (cTop + cBot) / 2);
  // The mouth below it, through the peristome, and the short esophagus.
  const mw = 0.11 * g.r;
  els.push(
    path(
      P.polyline(
        ccwOf([
          pt(-mw, y0 - 0.002),
          pt(mw, y0 - 0.002),
          pt(0.7 * mw, cBot + 0.01),
          pt(-0.7 * mw, cBot + 0.01),
        ]),
        true,
      ),
      {
        key: "mouth",
        fill: INSIDE.lumen,
        stroke: null,
      },
    ),
  );
  const peri: Vec[] = [
    pt(-mw - 0.09 * g.r, y0),
    pt(-mw, y0),
    pt(-mw, y0 + 0.5 * tw),
    pt(-mw - 0.09 * g.r, y0 + 0.6 * tw),
  ];
  const periR = peri.map(([x, y]): Vec => [-x, y]);
  els.push(
    path(
      [...P.polyline(ccwOf(peri), true), ...P.polyline(ccwOf(periR), true)],
      {
        key: "peristome",
        fill: toned(c.oral, 0.06),
        stroke: null,
      },
    ),
  );
  anchors["mouth"] = pt(0, y0 + 0.5 * tw);
  anchors["peristome"] = pt(mw + 0.05 * g.r, y0 + 0.3 * tw);
  const pyl: Vec[] = [];
  const pTop = y0 + 0.74 * H0;
  const pBot = cTop - 0.02 * g.R;
  for (let j = 0; j < 40; j++) {
    const a = (j / 40) * TAU;
    // Sacculated, five pouches round it, flatter below.
    const lobe = 1 + 0.08 * libm.cos(5 * a) + 0.05 * libm.sin(9 * a);
    const sq = libm.sin(a) < 0 ? 0.8 : 1;
    pyl.push(
      pt(
        0.04 * g.r + 0.48 * g.r * lobe * libm.cos(a),
        (pTop + pBot) / 2 + ((pTop - pBot) / 2) * lobe * sq * libm.sin(a),
      ),
    );
  }
  els.push(
    path(blob(pyl), {
      key: "pyloricStomach",
      fill: INSIDE.pyloricStomach,
      stroke: null,
    }),
  );
  anchors["pyloricStomach"] = pt(-0.2 * g.r, (pTop + pBot) / 2);
  // The pyloric ceca hang from the arm's roof, lobed, nearly to its tip.
  const ceca: Vec[] = [];
  const c0 = 0.62 * g.r;
  const c1 = 0.8 * g.R;
  const lobes = Math.round((c1 - c0) / (0.03 * g.R));
  const down = (s: number): number =>
    0.5 * inside(s) * (1 - 0.25 * smoothstep(clamp((s - c0) / (c1 - c0))));
  for (let i = 0; i <= 120; i++) {
    const s = lerp(c0, c1, i / 120);
    ceca.push(pt(s, hi(s) - 0.004 * g.R));
  }
  for (let i = 120; i >= 0; i--) {
    const s = lerp(c0, c1, i / 120);
    const scallop =
      0.25 * Math.abs(libm.sin((Math.PI * lobes * (s - c0)) / (c1 - c0)));
    const end =
      smoothstep(clamp((c1 - s) / (0.06 * g.R))) *
      smoothstep(clamp((s - c0) / (0.06 * g.R)));
    ceca.push(pt(s, hi(s) - 0.004 * g.R - down(s) * (0.75 + scallop) * end));
  }
  const duct = [
    pt(0.45 * g.r, (pTop + pBot) / 2),
    pt(0.6 * g.r, pTop - 0.01 * g.R),
    pt(c0 + 0.03 * g.R, hi(c0 + 0.03 * g.R) - 0.02 * g.R),
  ];
  els.push(
    group({ key: "pyloricCeca" }, [
      tubeLine(duct, 0.022 * g.R, toned(INSIDE.pyloricCeca, 0.08)),
      path(P.polyline(ccwOf(ceca), true), {
        fill: INSIDE.pyloricCeca,
        stroke: null,
      }),
    ]),
  );
  anchors["pyloricCeca"] = pt(
    0.45 * g.R,
    hi(0.45 * g.R) - 0.4 * down(0.45 * g.R),
  );
  // The intestine, short, from the pyloric stomach up to the anus near
  // the disc's middle, the rectal ceca beside it.
  const sA = 0.16 * g.r;
  const gut = [
    pt(0.02 * g.r, pTop - 0.01 * g.R),
    pt(0.1 * g.r, pTop + 0.25 * (hi(sA) - pTop)),
    pt(sA, hi(sA) + 0.3 * tw),
  ];
  els.push(tubeLine(gut, 0.022 * g.R, INSIDE.intestine, "intestine"));
  anchors["intestine"] = gut[1]!;
  const rect: Vec[] = [];
  for (let j = 0; j < 18; j++) {
    const a = (j / 18) * TAU;
    const lobe = 1 + 0.18 * libm.sin(4 * a);
    rect.push(
      pt(
        -0.05 * g.r + 0.1 * g.r * lobe * libm.cos(a),
        pTop +
          0.45 * (hi(0) - pTop) +
          0.3 * (hi(0) - pTop) * lobe * libm.sin(a),
      ),
    );
  }
  els.push(
    path(blob(rect), {
      key: "rectalCeca",
      fill: INSIDE.rectalCeca,
      stroke: null,
    }),
  );
  anchors["rectalCeca"] = pt(-0.05 * g.r, pTop + 0.45 * (hi(0) - pTop));
  const yA = y0 + H(sA);
  els.push(
    path(
      P.polyline(
        ccwOf([
          pt(sA - 0.006 * g.R, yA + 0.002),
          pt(sA + 0.006 * g.R, yA + 0.002),
          pt(sA + 0.007 * g.R, yA - tw - 0.002),
          pt(sA - 0.007 * g.R, yA - tw - 0.002),
        ]),
        true,
      ),
      {
        key: "anus",
        fill: INSIDE.coelom,
        stroke: null,
      },
    ),
  );
  anchors["anus"] = pt(sA, yA);
  // The water vascular system along the arm: the ring canal cut either
  // side of the mouth, Tiedemann's bodies on it, and the radial canal
  // running out under the ambulacral ossicles; over each pair of
  // ossicles an ampulla, under them its tube foot.
  const footFluid = c.foot;
  const rings = [
    ovalPts(pt(-ringS, ringY), 0.012 * g.R, 0.01 * g.R, 12),
    ovalPts(pt(ringS, ringY), 0.012 * g.R, 0.01 * g.R, 12),
  ];
  els.push(
    path(outlines(rings), { key: "ringCanal", fill: footFluid, stroke: null }),
  );
  anchors["ringCanal"] = pt(ringS, ringY);
  const tied = [
    ovalPts(
      pt(-ringS - 0.03 * g.R, ringY + 0.006 * g.R),
      0.012 * g.R,
      0.009 * g.R,
      10,
      0.4,
    ),
    ovalPts(
      pt(-ringS - 0.02 * g.R, ringY + 0.022 * g.R),
      0.01 * g.R,
      0.008 * g.R,
      10,
      -0.3,
    ),
  ];
  els.push(
    path(outlines(tied), {
      key: "tiedemannBodies",
      fill: toned(footFluid, -0.12),
      stroke: null,
    }),
  );
  anchors["tiedemannBodies"] = pt(-ringS - 0.03 * g.R, ringY + 0.006 * g.R);
  const radial = [
    pt(ringS, ringY),
    pt(ringS + 0.04 * g.R, y0 + 0.2 * tw),
    pt(g.R - 1.2 * g.wt, y0 + 0.2 * tw),
  ];
  els.push(
    tubeLine(radial, 0.008 * g.R, toned(footFluid, -0.05), "radialCanal"),
  );
  anchors["radialCanal"] = pt(0.55 * g.R, y0 + 0.2 * tw);
  els.push(
    tubeLine(
      [pt(0.25 * g.r, y0 - 0.002), pt(g.R - 1.2 * g.wt, y0 - 0.002)],
      0.004 * g.R,
      INSIDE.nerve,
      "radialNerve",
    ),
  );
  anchors["radialNerve"] = pt(0.75 * g.R, y0);
  // Gonads at the arm's base, lying over the ampullae.
  const gon: Vec[][] = [];
  const g0 = 0.95 * g.r;
  const g1 = 2.3 * g.r;
  for (let i = 0; i < 26; i++) {
    const s = lerp(g0, g1, hashed(i, 31));
    const room = Math.max(0.01 * g.R, 0.34 * inside(s));
    const y = lo(s) + 0.3 * inside(s) + room * (0.3 + 0.5 * hashed(i, 32));
    const rr =
      Math.min(0.022 * g.R, 0.35 * room) *
      (0.7 + 0.5 * hashed(i, 33)) *
      (1 - 0.5 * ((s - g0) / (g1 - g0)));
    gon.push(ovalPts(pt(s, y), rr, rr * 0.9, 10));
  }
  els.push(
    path(outlines(gon), { key: "gonad", fill: INSIDE.gonad, stroke: null }),
  );
  anchors["gonad"] = pt(1.4 * g.r, lo(1.4 * g.r) + 0.55 * inside(1.4 * g.r));
  const amp: Vec[][] = [];
  const stalks: Vec[][] = [];
  const suckers: Vec[][] = [];
  for (const s of feetAt) {
    const room = inside(s);
    if (room < 0.02 * g.R) {
      continue;
    }
    const ah = Math.min(0.3 * room, 0.07 * g.R);
    amp.push(
      ovalPts(
        pt(s, lo(s) + 0.5 * ah),
        0.013 * g.R * Math.min(1, room / (0.12 * g.R)) + 0.004 * g.R,
        0.5 * ah,
        12,
      ),
    );
    stalks.push([pt(s, y0 + 0.2 * tw), pt(s, 0.012 * g.R)]);
    suckers.push(ovalPts(pt(s, 0.008 * g.R), 0.012 * g.R, 0.0065 * g.R, 10));
  }
  els.push(
    path(outlines(amp), {
      key: "ampullae",
      fill: toned(footFluid, 0.06),
      stroke: null,
    }),
  );
  anchors["ampullae"] = amp[6]![0]!;
  els.push(
    group({ key: "tubeFeet" }, [
      path(lines(stalks), {
        fill: null,
        stroke: footFluid,
        width: 0.013 * g.R,
        cap: "round",
      }),
      path(outlines(suckers), { fill: toned(footFluid, -0.12), stroke: null }),
    ]),
  );
  anchors["tubeFeet"] = stalks[8]![1]!;
  for (const s of suckers) {
    pts.push(...s);
  }
  // The eyespot under the tip.
  const eye = ovalPts(
    pt(g.R - 0.7 * g.wt, y0 + 0.08 * H(g.R - 0.7 * g.wt)),
    0.011 * g.R,
    0.008 * g.R,
    10,
  );
  els.push(
    path(P.polyline(ccwOf(eye), true), {
      key: "eyespots",
      fill: c.eye,
      stroke: null,
    }),
  );
  anchors["eyespot"] = pt(g.R - 0.7 * g.wt, y0);
  anchors["center"] = pt(0, y0 + 0.5 * H0);
  anchors["disc"] = anchors["center"]!;
  anchors["tip"] = pt(g.R, y0);
  anchors["arm"] = pt(0.6 * g.R, y0 + H(0.6 * g.R));
  return {
    els: [group({ key: "section" }, inLayers(els, STAR_CUT_LAYERS))],
    pts,
    anchors,
  };
}

/**
 * A sea urchin cut down its axis, through one ambulacrum (to the right,
 * or the left when facing left) and the interambulacrum opposite, where
 * the madreporite lies, seen square on.
 */
function drawUrchinCut(b: EchinodermBuild): Drawn {
  const u = urchinOf(b);
  const c = b.colors;
  const flip = libm.cos(b.heading) >= 0 ? 1 : -1;
  const [thP] = polesOf(u);
  const tw = 0.045 * u.a;
  // The profile's outward normal at `th`, on the right side.
  const normalAt = (th: number): Vec => {
    const d = 1e-4;
    const [r0, z0] = profileAt(u, th - d);
    const [r1, z1] = profileAt(u, th + d);
    const n: Vec = [z1 - z0, -(r1 - r0)];
    const l = Math.hypot(n[0], n[1]) || 1;
    return [n[0] / l, n[1] / l];
  };
  // Spines in the cut, each side, and the lift that stands the test on them.
  type CutSpine = { side: number; th: number; len: number };
  const cutSpines: CutSpine[] = [];
  for (const side of [1, -1]) {
    for (
      let th = thP + 0.05 + (side < 0 ? 0.045 : 0);
      th < Math.PI - 0.12;
      th += 0.09
    ) {
      cutSpines.push({
        side,
        th,
        len:
          u.spine *
          spineShape(th) *
          (0.9 + 0.15 * hashed(Math.round(th * 100) + side, 3)),
      });
    }
  }
  const way = (s: CutSpine): Vec => {
    const n = normalAt(s.th);
    // Leaning a little toward the apex, as they lie at rest.
    const t: Vec = [-n[1], n[0]];
    const d: Vec = [n[0] + 0.18 * t[0], n[1] + 0.18 * t[1]];
    const l = Math.hypot(d[0], d[1]);
    return [d[0] / l, d[1] / l];
  };
  let low = 0;
  for (const s of cutSpines) {
    const [, zz] = profileAt(u, s.th);
    low = Math.min(low, zz + way(s)[1] * s.len);
  }
  const lift = -low;
  const P2 = (side: number, x: number, y: number): Vec => [
    flip * side * x,
    y + lift,
  ];
  const outerAt = (side: number, th: number): Vec => {
    const [rho, zz] = profileAt(u, th);
    return P2(side, rho, zz);
  };
  const innerAt = (side: number, th: number, depth = tw): Vec => {
    const [rho, zz] = profileAt(u, th);
    const n = normalAt(th);
    return P2(side, rho - depth * n[0], zz - depth * n[1]);
  };
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const M = 90;
  const thAt = (i: number): number => lerp(thP, Math.PI, i / M);
  // Spines and tube feet first, their bases tucked under the wall.
  const spikes: Vec[][] = [];
  const tips: Vec[][] = [];
  for (const s of cutSpines) {
    const [rho, zz] = profileAt(u, s.th);
    const w = way(s);
    const a = P2(s.side, rho, zz);
    const e = P2(s.side, rho + w[0] * s.len, zz + w[1] * s.len);
    const m = P2(s.side, rho + w[0] * s.len * 0.55, zz + w[1] * s.len * 0.55);
    const w0 = 0.024 * u.a * (0.75 + 0.5 * (s.len / u.spine));
    spikes.push(spikePts(a, e, w0, w0 * 0.22));
    tips.push(spikePts(m, e, w0 * 0.62, w0 * 0.22));
    pts.push(e);
  }
  els.push(
    group({ key: "spines" }, [
      path(outlines(spikes), { fill: c.spine, stroke: null }),
      path(outlines(tips), { fill: toned(c.spine, 0.14, -0.01), stroke: null }),
    ]),
  );
  anchors["spines"] = pts[Math.floor(pts.length * 0.3)]!;
  const footFluid = c.foot;
  const feetTh: number[] = [];
  for (let th = thP + 0.1; th < Math.PI - 0.16; th += 0.105) {
    feetTh.push(th);
  }
  const stalks: Vec[][] = [];
  const suckers: Vec[][] = [];
  for (const [i, th] of feetTh.entries()) {
    const [rho, zz] = profileAt(u, th);
    const n = normalAt(th);
    let d: Vec = [n[0], n[1] - 0.15];
    const l = Math.hypot(d[0], d[1]);
    d = [d[0] / l, d[1] / l];
    let len = u.foot * b.state.feet * (0.85 + 0.3 * hashed(i, 5));
    const yEnd = zz + lift + d[1] * len;
    if (yEnd < 0) {
      // A foot that reaches the ground holds to it.
      len *= (zz + lift) / Math.max(1e-6, zz + lift - yEnd);
    }
    const a = P2(1, rho, zz);
    const e = P2(1, rho + d[0] * len, zz + d[1] * len);
    stalks.push([a, e]);
    const turn = libm.atan2(d[1], flip * d[0]) + Math.PI / 2;
    suckers.push(ovalPts(e, 0.03 * u.a, 0.013 * u.a, 10, turn));
    pts.push(e);
  }
  els.push(
    group({ key: "tubeFeet" }, [
      path(lines(stalks), {
        fill: null,
        stroke: footFluid,
        width: 0.026 * u.a,
        cap: "round",
      }),
      path(outlines(suckers), { fill: toned(footFluid, 0.08), stroke: null }),
    ]),
  );
  anchors["tubeFeet"] = stalks[Math.floor(stalks.length / 2)]![1]!;
  // The coelom, closed below by the peristome, and the test round it.
  const yP = profileAt(u, thP)[1];
  const [rP] = profileAt(u, thP);
  const sag = (side: number): Vec[] =>
    alongCurve(
      [
        P2(side, rP - 0.01 * u.a, yP + 0.005 * u.a),
        P2(side, 0.5 * (rP + 0.08 * u.a), yP - 0.03 * u.a),
        P2(side, 0.08 * u.a, yP - 0.005 * u.a),
      ],
      16,
    );
  const inner: Vec[] = [];
  for (let i = 0; i <= M; i++) {
    inner.push(innerAt(1, thAt(i)));
  }
  for (let i = M; i >= 0; i--) {
    inner.push(innerAt(-1, thAt(i)));
  }
  inner.push(...sag(-1), ...sag(1).toReversed());
  els.push(
    path(P.polyline(ccwOf(inner), true), {
      key: "coelom",
      fill: INSIDE.coelom,
      stroke: null,
    }),
  );
  const wall: Vec[] = [];
  for (let i = 0; i <= M; i++) {
    wall.push(outerAt(1, thAt(i)));
  }
  for (let i = M; i >= 0; i--) {
    wall.push(outerAt(-1, thAt(i)));
  }
  for (let i = 0; i <= M; i++) {
    wall.push(innerAt(-1, thAt(i)));
  }
  for (let i = M; i >= 0; i--) {
    wall.push(innerAt(1, thAt(i)));
  }
  pts.push(...wall);
  // Sutures between the plates, tubercles where the spines stand, and
  // the pore pairs the tube feet come through.
  const sutures: Vec[][] = [];
  for (const side of [1, -1]) {
    for (let th = thP + 0.06; th < Math.PI - 0.2; th += 0.13) {
      sutures.push([outerAt(side, th), innerAt(side, th)]);
    }
  }
  const tubercles: Vec[][] = [];
  for (const s of cutSpines) {
    tubercles.push(
      ovalPts(outerAt(s.side, s.th), 0.022 * u.a, 0.022 * u.a, 10),
    );
  }
  const poresL: Vec[][] = feetTh.map((th) => [outerAt(1, th), innerAt(1, th)]);
  els.push(
    group({ key: "test" }, [
      path(P.polyline(ccwOf(wall), true), {
        fill: toned(c.body, 0.3),
        stroke: null,
      }),
      path(outlines(tubercles), { fill: toned(c.body, 0.18), stroke: null }),
      path(lines(sutures), {
        fill: null,
        stroke: toned(c.body, 0.12),
        width: 0.006 * u.a,
      }),
      path(lines(poresL), { fill: null, stroke: footFluid, width: 0.01 * u.a }),
    ]),
  );
  anchors["test"] = innerAt(-1, 0.55 * Math.PI, 0.5 * tw);
  // The apical disc on top: the periproct in its middle with the anus,
  // the genital plates (one the madreporite) and ocular plates round it.
  const top = profileAt(u, Math.PI)[1];
  const rimTh = (rho: number): number => {
    let lo = Math.PI / 2;
    let hi = Math.PI;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      if (profileAt(u, m)[0] > rho) {
        lo = m;
      } else {
        hi = m;
      }
    }
    return (lo + hi) / 2;
  };
  const plate = (side: number, r0: number, r1: number): Vec[] => {
    const out: Vec[] = [];
    for (let j = 0; j <= 8; j++) {
      out.push(outerAt(side, rimTh(lerp(r0, r1, j / 8))));
    }
    for (let j = 8; j >= 0; j--) {
      out.push(innerAt(side, rimTh(lerp(r0, r1, j / 8))));
    }
    return out;
  };
  els.push(
    path(
      outlines([
        plate(-1, 0.36 * u.apex, u.apex),
        plate(1, 0.36 * u.apex, u.apex),
      ]),
      {
        key: "apicalDisc",
        fill: toned(c.body, 0.4),
        stroke: null,
      },
    ),
  );
  anchors["apicalDisc"] = outerAt(1, rimTh(0.7 * u.apex));
  const pp: Vec[] = [];
  for (let j = 0; j <= 12; j++) {
    const x = lerp(-0.36, 0.36, j / 12) * u.apex;
    pp.push(
      P2(
        1,
        x,
        top + 0.012 * u.a * libm.cos((x / (0.36 * u.apex)) * (Math.PI / 2)),
      ),
    );
  }
  for (let j = 12; j >= 0; j--) {
    const x = lerp(-0.36, 0.36, j / 12) * u.apex;
    pp.push(P2(1, x, top - 0.5 * tw));
  }
  els.push(
    path(P.polyline(ccwOf(pp), true), {
      key: "periproct",
      fill: toned(c.body, -0.08),
      stroke: null,
    }),
  );
  anchors["periproct"] = P2(1, 0.2 * u.apex, top);
  // The anus, an opening through the periproct, within it.
  els.push(
    path(
      P.polyline(
        ccwOf([
          P2(1, -0.03 * u.apex, top + 0.008 * u.a),
          P2(1, 0.03 * u.apex, top + 0.008 * u.a),
          P2(1, 0.04 * u.apex, top - 0.45 * tw),
          P2(1, -0.04 * u.apex, top - 0.45 * tw),
        ]),
        true,
      ),
      {
        key: "anus",
        fill: INSIDE.coelom,
        stroke: null,
      },
    ),
  );
  anchors["anus"] = P2(1, 0, top);
  // The madreporite, the genital plate on this interambulacrum, its pores
  // running into the stone canal; a gonopore beside them.
  const madTh = rimTh(0.66 * u.apex);
  const madOut = outerAt(-1, madTh);
  const madN = normalAt(madTh);
  const madC: Vec = [
    madOut[0] - flip * madN[0] * 0.004,
    madOut[1] + madN[1] * 0.004,
  ];
  const mad = ovalPts(madC, 0.2 * u.apex, 0.028 * u.a, 14);
  const madPores: Vec[][] = [];
  for (let j = -2; j <= 2; j++) {
    const x = madC[0] + j * 0.06 * u.apex;
    madPores.push([
      [x, madC[1] + 0.02 * u.a],
      [x, madC[1] - tw * 0.9],
    ]);
  }
  els.push(
    group({ key: "madreporite" }, [
      path(P.smooth(ccwOf(mad), true), { fill: c.madreporite, stroke: null }),
      path(lines(madPores), {
        fill: null,
        stroke: toned(c.madreporite, -0.3),
        width: 0.005 * u.a,
        cap: "round",
      }),
    ]),
  );
  anchors["madreporite"] = madC;
  // Aristotle's lantern on the peristome: two of its five jaws in the
  // cut, a tooth down the inside of each to the mouth, its soft growing
  // end curled over the top; the compasses across it.
  const hl = 0.237 * TEST;
  const jawTop = yP + hl;
  const jaws: Vec[][] = [];
  const teeth: Vec[][] = [];
  const plumes: Vec[][] = [];
  const compasses: Vec[][] = [];
  for (const side of [1, -1]) {
    jaws.push([
      P2(side, 0.035 * u.a, yP + 0.01 * u.a),
      P2(side, 0.08 * u.a, yP),
      P2(side, 0.25 * u.a, jawTop - 0.03 * u.a),
      P2(side, 0.24 * u.a, jawTop),
      P2(side, 0.06 * u.a, jawTop),
    ]);
    teeth.push([
      P2(side, 0.0, yP - 0.07 * u.a),
      P2(side, 0.03 * u.a, yP - 0.06 * u.a),
      P2(side, 0.085 * u.a, jawTop - 0.02 * u.a),
      P2(side, 0.05 * u.a, jawTop - 0.02 * u.a),
      P2(side, 0.02 * u.a, yP + 0.02 * u.a),
    ]);
    plumes.push(
      alongCurve(
        [
          P2(side, 0.07 * u.a, jawTop - 0.02 * u.a),
          P2(side, 0.08 * u.a, jawTop + 0.06 * u.a),
          P2(side, 0.14 * u.a, jawTop + 0.09 * u.a),
          P2(side, 0.18 * u.a, jawTop + 0.06 * u.a),
        ],
        12,
      ),
    );
    compasses.push(
      spikePts(
        P2(side, 0.03 * u.a, jawTop + 0.025 * u.a),
        P2(side, 0.27 * u.a, jawTop + 0.015 * u.a),
        0.012 * u.a,
        0.008 * u.a,
      ),
    );
  }
  // The muscles that work it, from the jaws to the auricles on the test.
  const muscles: Vec[][] = [];
  const muscleW: number[] = [];
  for (const side of [1, -1]) {
    const aur = innerAt(side, thP + 0.16, tw);
    muscles.push([P2(side, 0.14 * u.a, yP + 0.3 * hl), aur]);
    muscles.push([
      P2(side, 0.22 * u.a, jawTop - 0.06 * u.a),
      innerAt(side, thP + 0.3, tw),
    ]);
    muscleW.push(0.06 * u.a, 0.045 * u.a);
  }
  els.push(
    group(
      { key: "lanternMuscles" },
      muscles.map((m, i) =>
        path(P.polyline(m), {
          fill: null,
          stroke: INSIDE.muscle,
          width: muscleW[i]!,
          cap: "round",
        }),
      ),
    ),
  );
  anchors["lanternMuscles"] = [
    (muscles[0]![0]![0] + muscles[0]![1]![0]) / 2,
    (muscles[0]![0]![1] + muscles[0]![1]![1]) / 2,
  ];
  els.push(
    group({ key: "lantern" }, [
      path(outlines(jaws), { fill: INSIDE.lantern, stroke: null }),
      path(outlines(compasses), {
        fill: toned(INSIDE.lantern, -0.08),
        stroke: null,
      }),
    ]),
  );
  anchors["lantern"] = P2(1, 0.17 * u.a, yP + 0.55 * hl);
  els.push(
    group({ key: "teeth" }, [
      path(outlines(teeth), { fill: INSIDE.tooth, stroke: null }),
      path(lines(plumes), {
        fill: null,
        stroke: toned(INSIDE.tooth, -0.1),
        width: 0.022 * u.a,
        cap: "round",
      }),
    ]),
  );
  anchors["teeth"] = P2(1, 0.01 * u.a, yP - 0.06 * u.a);
  // The peristome from the test's edge to the lantern, the buccal feet
  // on it and the gills at its edge; the mouth between the teeth.
  const membrane: Vec[][] = [];
  const buccal: Vec[][] = [];
  const gills: Vec[][] = [];
  for (const side of [1, -1]) {
    const m = sag(side);
    membrane.push(m);
    for (const f of [0.35, 0.65]) {
      const at = m[Math.round(f * 16)]!;
      buccal.push([at, [at[0], at[1] - 0.05 * u.a]]);
    }
    for (let j = 0; j < 7; j++) {
      const a = -0.4 - (j / 6) * 2.2;
      const rr = 0.035 * u.a + 0.02 * u.a * hashed(j, 7 + side);
      const c0: Vec = P2(side, rP + 0.02 * u.a, yP - 0.02 * u.a);
      gills.push(
        ovalPts(
          [
            c0[0] + flip * side * rr * libm.cos(a) * 1.2,
            c0[1] + rr * libm.sin(a),
          ],
          0.02 * u.a,
          0.016 * u.a,
          8,
        ),
      );
    }
  }
  els.push(
    group(
      { key: "peristome" },
      membrane.map((m) =>
        path(P.polyline(m), {
          fill: null,
          stroke: toned(c.body, -0.06),
          width: 0.02 * u.a,
          cap: "round",
        }),
      ),
    ),
  );
  anchors["peristome"] = membrane[0]![6]!;
  els.push(
    group({ key: "buccalFeet" }, [
      path(lines(buccal), {
        fill: null,
        stroke: footFluid,
        width: 0.018 * u.a,
        cap: "round",
      }),
      path(
        outlines(buccal.map((l) => ovalPts(l[1]!, 0.022 * u.a, 0.01 * u.a, 8))),
        { fill: toned(footFluid, 0.08), stroke: null },
      ),
    ]),
  );
  anchors["buccalFeet"] = buccal[0]![1]!;
  els.push(
    path(outlines(gills), {
      key: "gills",
      fill: toned(footFluid, -0.05),
      stroke: null,
    }),
  );
  anchors["gills"] = P2(1, rP + 0.05 * u.a, yP - 0.04 * u.a);
  for (const gl of gills) {
    pts.push(...gl);
  }
  els.push(
    path(
      P.polyline(
        ccwOf([
          P2(1, -0.025 * u.a, yP - 0.075 * u.a),
          P2(1, 0.025 * u.a, yP - 0.075 * u.a),
          P2(1, 0.012 * u.a, yP - 0.02 * u.a),
          P2(1, -0.012 * u.a, yP - 0.02 * u.a),
        ]),
        true,
      ),
      {
        key: "mouth",
        fill: INSIDE.coelom,
        stroke: null,
      },
    ),
  );
  anchors["mouth"] = P2(1, 0, yP - 0.06 * u.a);
  // The water vascular system: the ring canal on the lantern round the
  // esophagus, a Tiedemann's body on it, the stone canal falling to it
  // from the madreporite beside the axial gland, and the radial canal
  // down the lantern and up the ambulacrum's inside, an ampulla at each
  // pore pair.
  const yRing = jawTop + 0.05 * u.a;
  const stone = alongCurve(
    [
      [madC[0], madC[1] - tw],
      P2(-1, 0.3 * u.a, u.bL + 0.35 * u.bU),
      P2(-1, 0.12 * u.a, yRing + 0.18 * u.a),
      P2(-1, 0.06 * u.a, yRing + 0.01 * u.a),
    ],
    40,
  );
  const gland = alongCurve(
    [
      P2(-1, 0.27 * u.a, u.bL + 0.5 * u.bU),
      P2(-1, 0.2 * u.a, u.bL + 0.25 * u.bU),
      P2(-1, 0.09 * u.a, yRing + 0.1 * u.a),
    ],
    20,
  ).map(([x, y]): Vec => [x - flip * 0.035 * u.a, y]);
  els.push(tubeLine(gland, 0.06 * u.a, INSIDE.axialGland, "axialGland"));
  anchors["axialGland"] = gland[10]!;
  els.push(
    group({ key: "stoneCanal" }, [
      tubeLine(stone, 0.022 * u.a, INSIDE.calcite),
      path(lines(ringsAlong(stone, 0.02 * u.a, 0.011 * u.a)), {
        fill: null,
        stroke: toned(INSIDE.calcite, -0.25),
        width: 0.005 * u.a,
      }),
    ]),
  );
  anchors["stoneCanal"] = stone[16]!;
  els.push(
    path(
      outlines([
        ovalPts(P2(1, 0.06 * u.a, yRing), 0.025 * u.a, 0.02 * u.a, 12),
        ovalPts(P2(-1, 0.06 * u.a, yRing), 0.025 * u.a, 0.02 * u.a, 12),
      ]),
      {
        key: "ringCanal",
        fill: footFluid,
        stroke: null,
      },
    ),
  );
  anchors["ringCanal"] = P2(1, 0.06 * u.a, yRing);
  els.push(
    path(
      P.smooth(
        ccwOf(
          ovalPts(
            P2(-1, 0.105 * u.a, yRing + 0.012 * u.a),
            0.024 * u.a,
            0.016 * u.a,
            12,
            0.3,
          ),
        ),
        true,
      ),
      { key: "tiedemannBodies", fill: toned(footFluid, -0.12), stroke: null },
    ),
  );
  anchors["tiedemannBodies"] = P2(-1, 0.105 * u.a, yRing + 0.012 * u.a);
  const radial: Vec[] = [
    P2(1, 0.07 * u.a, yRing - 0.015 * u.a),
    P2(1, 0.27 * u.a, jawTop - 0.04 * u.a),
    P2(1, 0.1 * u.a, yP + 0.03 * u.a),
    P2(1, rP - 0.05 * u.a, yP + 0.035 * u.a),
  ];
  for (let th = thP + 0.04; th <= Math.PI - 0.15; th += 0.04) {
    radial.push(innerAt(1, th, tw + 0.012 * u.a));
  }
  els.push(
    tubeLine(radial, 0.016 * u.a, toned(footFluid, -0.05), "radialCanal"),
  );
  anchors["radialCanal"] = innerAt(1, 0.62 * Math.PI, tw + 0.012 * u.a);
  const amp: Vec[][] = [];
  for (const th of feetTh) {
    const a = innerAt(1, th, tw + 0.01 * u.a);
    const n = normalAt(th);
    const e: Vec = [
      a[0] - flip * n[0] * 0.075 * u.a,
      a[1] - n[1] * 0.075 * u.a,
    ];
    const cen: Vec = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2];
    amp.push(
      ovalPts(
        cen,
        0.042 * u.a,
        0.016 * u.a,
        12,
        libm.atan2(e[1] - a[1], e[0] - a[0]),
      ),
    );
  }
  els.push(
    path(outlines(amp), {
      key: "ampullae",
      fill: toned(footFluid, 0.06),
      stroke: null,
    }),
  );
  anchors["ampullae"] = amp[Math.floor(amp.length / 2)]![0]!;
  // The radial nerve runs beside the canal, between it and the test.
  const nerve: Vec[] = [P2(1, rP - 0.05 * u.a, yP + 0.02 * u.a)];
  for (let th = thP + 0.04; th <= Math.PI - 0.15; th += 0.04) {
    nerve.push(innerAt(1, th, tw + 0.002 * u.a));
  }
  els.push(tubeLine(nerve, 0.006 * u.a, INSIDE.nerve, "radialNerve"));
  anchors["radialNerve"] = innerAt(1, 0.45 * Math.PI, tw + 0.002 * u.a);
  // The gut: the esophagus up out of the lantern, the stomach and then
  // the intestine looping round the inside of the test, cut where they
  // pass each side; the rectum up to the anus.
  // How far out the test's inside is at height `yy`: the profile
  // rises all the way from the peristome to the apex.
  const rhoIn = (yy: number): number => {
    let lo = thP;
    let hi = Math.PI;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      if (profileAt(u, m)[1] < yy) {
        lo = m;
      } else {
        hi = m;
      }
    }
    return profileAt(u, (lo + hi) / 2)[0] - tw;
  };
  const gutAt = (
    side: number,
    yy: number,
    inset: number,
    rx: number,
    ry: number,
  ): Vec[] => ovalPts(P2(side, rhoIn(yy) - inset, yy), rx, ry, 18);
  const stomachR = gutAt(
    1,
    u.bL + 0.02 * u.a,
    0.24 * u.a,
    0.13 * u.a,
    0.1 * u.a,
  );
  const stomachL = gutAt(
    -1,
    u.bL - 0.06 * u.a,
    0.16 * u.a,
    0.12 * u.a,
    0.1 * u.a,
  );
  const intR = gutAt(
    1,
    u.bL + 0.38 * u.bU,
    0.22 * u.a,
    0.08 * u.a,
    0.075 * u.a,
  );
  const intL = gutAt(
    -1,
    u.bL + 0.18 * u.bU,
    0.12 * u.a,
    0.075 * u.a,
    0.07 * u.a,
  );
  const eso = alongCurve(
    [
      P2(1, 0, jawTop),
      P2(1, 0.02 * u.a, yRing + 0.12 * u.a),
      P2(1, 0.2 * u.a, u.bL - 0.05 * u.a),
      P2(1, rhoIn(u.bL + 0.02 * u.a) - 0.3 * u.a, u.bL + 0.02 * u.a),
    ],
    24,
  );
  els.push(tubeLine(eso, 0.05 * u.a, toned(c.stomach, -0.06), "esophagus"));
  anchors["esophagus"] = eso[8]!;
  els.push(
    path(outlines([stomachR, stomachL]), {
      key: "stomach",
      fill: c.stomach,
      stroke: null,
    }),
  );
  anchors["stomach"] = P2(
    -1,
    rhoIn(u.bL - 0.06 * u.a) - 0.16 * u.a,
    u.bL - 0.06 * u.a,
  );
  els.push(
    path(outlines([intR, intL]), {
      key: "intestine",
      fill: INSIDE.intestine,
      stroke: null,
    }),
  );
  anchors["intestine"] = P2(
    1,
    rhoIn(u.bL + 0.38 * u.bU) - 0.22 * u.a,
    u.bL + 0.38 * u.bU,
  );
  const rectum = alongCurve(
    [
      P2(1, rhoIn(u.bL + 0.38 * u.bU) - 0.26 * u.a, u.bL + 0.42 * u.bU),
      P2(1, 0.25 * u.a, u.bL + 0.7 * u.bU),
      P2(1, 0.03 * u.a, top - 0.5 * tw),
    ],
    20,
  );
  els.push(
    tubeLine(rectum, 0.045 * u.a, toned(INSIDE.intestine, -0.08), "rectum"),
  );
  anchors["rectum"] = rectum[12]!;
  // Mesenteries hold the gut to the test.
  const mes: Vec[][] = [
    [
      P2(1, rhoIn(u.bL + 0.02 * u.a) - 0.12 * u.a, u.bL + 0.02 * u.a),
      P2(1, rhoIn(u.bL + 0.02 * u.a) - 0.01 * u.a, u.bL + 0.03 * u.a),
    ],
    [
      P2(-1, rhoIn(u.bL - 0.06 * u.a) - 0.05 * u.a, u.bL - 0.06 * u.a),
      P2(-1, rhoIn(u.bL - 0.06 * u.a), u.bL - 0.05 * u.a),
    ],
  ];
  els.push(
    path(lines(mes), {
      fill: null,
      stroke: toned(INSIDE.coelom, 0.25),
      width: 0.006 * u.a,
    }),
  );
  // A gonad fills the interambulacrum's upper half, its duct out to the
  // gonopore in the genital plate.
  const gon: Vec[] = [];
  const t0 = Math.PI / 2 + 0.3;
  const t1 = rimTh(0.85 * u.apex);
  for (let i = 0; i <= 30; i++) {
    gon.push(innerAt(-1, lerp(t0, t1, i / 30), tw + 0.006 * u.a));
  }
  for (let i = 30; i >= 0; i--) {
    const th = lerp(t0, t1, i / 30);
    const f = i / 30;
    const depth =
      0.3 *
      u.a *
      libm.sin(Math.PI * clamp(0.08 + 0.9 * f)) *
      (1 + 0.12 * libm.sin(f * 40));
    gon.push(innerAt(-1, th, tw + 0.006 * u.a + depth));
  }
  els.push(path(blob(gon), { key: "gonad", fill: INSIDE.gonad, stroke: null }));
  anchors["gonad"] = innerAt(-1, lerp(t0, t1, 0.5), tw + 0.15 * u.a);
  const poreTh = rimTh(0.95 * u.apex);
  els.push(
    group({ key: "gonopore" }, [
      tubeLine(
        [
          innerAt(-1, lerp(t0, t1, 0.97), tw + 0.03 * u.a),
          innerAt(-1, poreTh, tw * 0.6),
          outerAt(-1, poreTh),
        ],
        0.02 * u.a,
        toned(INSIDE.gonad, -0.15),
      ),
    ]),
  );
  anchors["gonopore"] = outerAt(-1, poreTh);
  anchors["center"] = P2(1, 0, u.bL);
  anchors["coelom"] = P2(1, 0.45 * u.a, u.bL + 0.2 * u.bU);
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/**
 * A build's measures as drawn, over its reach (a star's center to tip)
 * or its test's width (an urchin's): what the species cite.
 */
export function echinodermMeasures(b: EchinodermBuild): Record<string, number> {
  if (b.form === "star") {
    const g = starOf(b);
    let widest = 0;
    for (let s = g.r; s < g.R; s += 0.002) {
      widest = Math.max(widest, 2 * halfWidth(g, s));
    }
    return {
      disc: g.r / g.R,
      arm: widest / g.R,
      height: starHeight(g, 0, 0) / g.R,
    };
  }
  if (b.form === "urchin") {
    const u = urchinOf(b);
    const spines = urchinSpines(u);
    const longest = Math.max(...spines.map((s) => s.len));
    // Mean lengths, of the primaries off the ambulacra, as measured.
    const at = (lo: number, hi: number): number => {
      const some = spines.filter(
        (s) =>
          s.th / Math.PI >= lo &&
          s.th / Math.PI <= hi &&
          offAmbulacrum(s.phi) >= AMBULACRUM,
      );
      return some.reduce((t, s) => t + s.len, 0) / some.length;
    };
    return {
      height: (u.bL + u.bU) / (2 * u.a),
      spines: at(0.4, 0.55) / TEST,
      longest: longest / TEST,
      aboral: at(0.85, 1) / at(0.4, 0.55),
      peristome: (2 * u.peri) / TEST,
    };
  }
  const g = brittleOf(b);
  return { disc: g.rd / g.R, arms: g.len / (2 * g.rd) };
}

// ----- Drawing ---------------------------------------------------------------------------

function drawn(b: EchinodermBuild): Drawn {
  if (b.section === "along") {
    return b.form === "urchin" ? drawUrchinCut(b) : drawStarCut(b);
  }
  if (b.form === "star") {
    return drawStar(b);
  }
  return b.form === "urchin" ? drawUrchin(b) : drawBrittle(b);
}

const DRAWN = new Map<string, Drawn>();

/**
 * Whether a drawing is drawn at rest, with what its counts move as
 * slots, so that one drawing serves every frame of a count.
 */
const rigged = (b: EchinodermBuild): boolean => b.section === "none";

/** A build's drawing, the least recently used of 48 let go, so a frame's anchors are read off the point its drawing is taken from. */
function drawnOf(given: EchinodermBuild): Drawn {
  const b = rigged(given) ? { ...given, crawl: 0, chew: 0 } : given;
  const key = JSON.stringify(b);
  let d = DRAWN.get(key);
  if (d === undefined) {
    d = drawn(b);
    if (DRAWN.size >= 48) {
      DRAWN.delete(DRAWN.keys().next().value!);
    }
  } else {
    DRAWN.delete(key);
  }
  DRAWN.set(key, d);
  return d;
}

/** A drawing's elements at the build's counts: its slots drawn, the body carried on. */
function posedEls(b: EchinodermBuild, d: Drawn): Element[] {
  const at = { crawl: b.crawl, chew: b.chew };
  const els = d.slots === undefined ? d.els : d.slots.posed(d.els, at);
  const [dx, dy] = d.carried?.(b.crawl) ?? [0, 0];
  return dx === 0 && dy === 0
    ? els
    : els.map((e) =>
        e.key === "body"
          ? madeBy({ ...e, at: [dx, dy] as Vec }, makerOf(e) ?? e.kind)
          : e,
      );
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

export function drawEchinoderm(
  b: EchinodermBuild,
  rootKey = "echinoderm",
): Element[] {
  return drawPosed(b, drawnOf(b), rootKey);
}

/** The drawings a render keeps apart from the counts, by their elements. */
const KEPT = new WeakMap<readonly Element[], Drawn>();

/**
 * An echinoderm's render. A crawl carries a star on whole and steps
 * only its feet, so the star is drawn at rest, kept apart from the
 * counts, and posed at them.
 */
/** Points to the whole of each drive: every mood's value, each a multiple of 0.05, is one. */
const PER = 40;

const DRIVES = [
  "feet",
  "lift",
  "hump",
  "evert",
  "raise",
  "erect",
  "bite",
] as const satisfies readonly (keyof EchinodermState)[];

/** The drives' state at a point. */
const stateAt = (point: readonly number[]): EchinodermState =>
  Object.fromEntries(
    DRIVES.map((k, i) => [k, point[i]! / PER]),
  ) as unknown as EchinodermState;

/** The point nearest a build's drives. */
const posePoint = (b: EchinodermBuild): number[] =>
  DRIVES.map((k) => drivePoint(b.state[k], PER));

/** The build at the point nearest its drives, as a frame draws it. */
const pointed = (b: EchinodermBuild): EchinodermBuild =>
  rigged(b) ? { ...b, state: stateAt(posePoint(b)) } : b;

/** An animal drawn at points of its drives, apart from them and from its counts, which its slots pose. */
function poses(q: Partial<Props>): Pointed<Drawn> {
  const rest = buildOf(q as Props);
  return {
    draw: (point) => drawnOf({ ...rest, state: stateAt(point) }),
    elements: (d) => d.els,
    steps: (range) =>
      pointsOf(
        DRIVES.map((k) => {
          const [a, z] = range(k) ?? [rest.state[k], rest.state[k]];
          return driveSteps(clamp(a), clamp(z), PER);
        }),
      ),
  };
}

function renderEchinoderm(p: Props, ctx: RenderContext): Element[] {
  const b = buildIn(p, ctx);
  if (!rigged(b)) {
    return drawEchinoderm(b);
  }
  const turning =
    ctx.between !== undefined &&
    (ctx.between.from as Props).facing !== p.facing;
  if (turning) {
    // Turned through a facing between beats: drawn at its heading.
    const { crawl: _crawl, chew: _chew, ...still } = p;
    const kept = keptPart("echinoderm", still, ctx, (q, c) => {
      // It has no counts.
      const d = drawnOf(buildIn(q as Props, c));
      KEPT.set(d.els, d);
      return d.els;
    });
    return drawPosed(b, KEPT.get(kept) ?? drawnOf(b));
  }
  const {
    crawl: _crawl,
    chew: _chew,
    feet: _feet,
    lift: _lift,
    hump: _hump,
    evert: _evert,
    raise: _raise,
    erect: _erect,
    bite: _bite,
    ...still
  } = p;
  const set = keptPoints("echinoderm", still, ctx, poses);
  return drawPosed(b, pointAt(set, posePoint(b)));
}

function drawPosed(
  b: EchinodermBuild,
  d: Drawn,
  rootKey = "echinoderm",
): Element[] {
  const els = posedEls(b, d);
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
  return [group({ key: rootKey, trueColor: true, scaleWidth: true }, all)];
}

export function echinodermAnchors(b: EchinodermBuild): Record<string, Vec> {
  const d = drawnOf(pointed(b));
  const [dx, dy] = d.carried?.(b.crawl) ?? [0, 0];
  const moved = d.anchorsAt?.({ crawl: b.crawl, chew: b.chew }) ?? {};
  return Object.fromEntries(
    Object.entries({ ...d.anchors, ...moved }).map(([k, [x, y]]) => [
      k,
      [x + dx, y + dy],
    ]),
  );
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/** The box of the animal at rest in every mood and through its counts, so it holds still whatever it does. */
export function echinodermBounds(
  b: EchinodermBuild,
): readonly [number, number, number, number] {
  const base: EchinodermBuild = { ...b, crawl: 0, chew: 0 };
  const key = JSON.stringify({ ...base, state: null });
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    const whole = b.section === "none";
    const moods = whole ? Object.values(ECHINODERM_MOODS[b.form]) : [b.state];
    for (const state of [...moods, b.state]) {
      const rest = drawn({ ...base, state }).pts;
      pts.push(...rest);
      if (!whole) {
        continue;
      }
      if (b.form === "star") {
        // A crawling star keeps its shape and is carried at most a
        // stride; its feet step within it.
        const [dx, dy] = onPage(
          worldLook(base),
          aheadBy(b.heading, STAR_STRIDE * starOf(base).R),
        );
        pts.push(...rest.map(([x, y]): Vec => [x + dx, y + dy]));
        continue;
      }
      // A brittle star's rowing arms change its outline all through the
      // stroke, so it is sampled finely; an urchin's moves are small.
      const at =
        b.form === "brittle"
          ? Array.from({ length: 20 }, (_, i) => (i + 0.5) / 20)
          : [0.25, 0.5, 0.75, 0.97];
      for (const count of COUNTS[b.form]) {
        for (const f of at) {
          pts.push(...drawn({ ...base, state, [count]: f }).pts);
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

const DEFAULT_SHAPE: Readonly<Record<EchinodermForm, EchinodermShape>> = {
  star: {
    arms: 5,
    disc: 0.222,
    arm: 0.23,
    tip: 0.45,
    height: 0.2,
    feet: 0.06,
    spines: 0,
    peristome: 0,
    madreporite: 0.5,
  },
  brittle: {
    arms: 5,
    disc: 0.091,
    arm: 0.055,
    tip: 0.25,
    height: 0.4,
    feet: 0.02,
    spines: 1.1,
    peristome: 0,
    madreporite: 0,
  },
  urchin: {
    arms: 5,
    disc: 0,
    arm: 0,
    tip: 0,
    height: 0.52,
    feet: 0.3,
    spines: 0.17,
    peristome: 0.34,
    madreporite: 0,
  },
};

const DEFAULT_COLOR: Readonly<Record<EchinodermForm, string>> = {
  star: "#d6782e",
  brittle: "#a0605a",
  urchin: "#5a2e6a",
};

const props = z.object({
  asset: z.string().optional(),
  form: z.enum(ECHINODERM_FORMS).default("star"),
  arms: z.number().int().min(5).max(24).optional(),
  pattern: z.enum(["row", "net"]).optional(),
  rows: z.union([z.literal(2), z.literal(4)]).optional(),
  proportions: z
    .object({
      disc: z.number().min(0.05).max(0.6).optional(),
      arm: z.number().min(0.02).max(0.5).optional(),
      tip: z.number().min(0.05).max(0.8).optional(),
      height: z.number().min(0.05).max(1.2).optional(),
      feet: z.number().min(0.005).max(0.8).optional(),
      spines: z.number().min(0.05).max(2.5).optional(),
      peristome: z.number().min(0.1).max(0.6).optional(),
      madreporite: z.number().min(0.1).max(0.9).optional(),
    })
    .prefault({}),
  section: z.enum(["none", "along"]).default("none"),
  color: z.string().optional(),
  oralColor: z.string().optional(),
  spineColor: z.string().optional(),
  footColor: z.string().optional(),
  madreporiteColor: z.string().optional(),
  eyeColor: z.string().optional(),
  stomachColor: z.string().optional(),
  bandColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().optional(),
  feet: z.number().optional(),
  lift: z.number().optional(),
  hump: z.number().optional(),
  evert: z.number().optional(),
  raise: z.number().optional(),
  erect: z.number().optional(),
  bite: z.number().optional(),
  crawl: z.number().default(0),
  chew: z.number().default(0),
  view: z.enum(ECHINODERM_VIEWS).optional(),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

/** Props only some forms take, and what each says to the others. */
const OWNED: readonly (readonly [
  keyof Props,
  readonly EchinodermForm[],
  string,
])[] = [
  ["arms", ["star"], "counts a sea star's arms, and {a} has five"],
  ["pattern", ["star"], "sets out the spines on a sea star's back"],
  ["rows", ["star"], "counts the rows of tube feet in a sea star's grooves"],
  ["lift", ["star"], "raises a sea star's leading arm to feel ahead"],
  ["hump", ["star"], "humps a sea star over its food"],
  ["evert", ["star"], "turns a sea star's stomach out through its mouth"],
  ["raise", ["brittle"], "raises a brittle star's arms into the water to feed"],
  ["erect", ["urchin"], "raises a sea urchin's spines"],
  ["bite", ["urchin"], "parts a sea urchin's teeth"],
  ["chew", ["urchin"], "counts a sea urchin's bites"],
  ["bandColor", ["brittle"], "bands a brittle star's arms"],
  ["eyeColor", ["star"], "colors the eyespots under a sea star's arm tips"],
  ["stomachColor", ["star", "urchin"], "colors the stomach"],
];

function refuse(p: Props): void {
  const { form } = p;
  for (const [key, forms, why] of OWNED) {
    const v = p[key];
    if (forms.includes(form) || v === undefined || v === 0) {
      continue;
    }
    throw new RenderError(
      `"${key}" ${why.replace("{a}", CALLED[form])}, and ${CALLED[form]} has no such thing; leave "${key}" out${forms.length === 1 ? `, or give "form": "${forms[0]}"` : ""}`,
      key,
    );
  }
  const owns: Readonly<Record<EchinodermForm, readonly string[]>> = {
    star: ["disc", "arm", "tip", "height", "feet", "madreporite"],
    brittle: ["disc", "arm", "feet", "spines"],
    urchin: ["height", "feet", "spines", "peristome"],
  };
  for (const [key, v] of Object.entries(p.proportions)) {
    if (v !== undefined && !owns[form].includes(key)) {
      throw new RenderError(
        `${CALLED[form]} has no "${key}" proportion; its proportions are ${owns[form].join(", ")}`,
        `proportions.${key}`,
      );
    }
  }
  if (p.section === "along") {
    if (form === "brittle") {
      throw new RenderError(
        `"section" cuts a sea star or a sea urchin open to its water vascular system, and a brittle star is not cut here; give "form": "star" or "urchin", or leave "section" out`,
        "section",
      );
    }
    if (p.view !== undefined && p.view !== "side") {
      throw new RenderError(
        `"section": "along" is cut down the middle and seen from the side: leave "view" out`,
        "view",
      );
    }
    if (form === "star" && p.arms !== undefined && p.arms % 2 === 0) {
      throw new RenderError(
        `"section": "along" cuts down one arm and on through the interradius opposite it, where the madreporite lies, and a star of ${p.arms} arms has an arm there; give an odd number of "arms", or leave "section" out`,
        "arms",
      );
    }
    const moving =
      (["crawl", "chew"] as const).find((c) => p[c] !== 0) ??
      (p.mood !== undefined ? "mood" : undefined) ??
      (
        ["feet", "lift", "hump", "evert", "raise", "erect", "bite"] as const
      ).find((c) => p[c] !== undefined);
    if (moving !== undefined) {
      throw new RenderError(
        `"section": "along" draws the animal cut open, still, and it takes no mood, count or pose: leave "${moving}" out`,
        moving,
      );
    }
  }
}

function stateOf(p: Props): EchinodermState {
  const table = ECHINODERM_MOODS[p.form];
  const mood = p.mood ?? "calm";
  const m = Object.hasOwn(table, mood) ? table[mood] : undefined;
  if (m === undefined) {
    const names = Object.keys(table);
    const owner = ECHINODERM_FORMS.find(
      (f) => f !== p.form && Object.hasOwn(ECHINODERM_MOODS[f], mood),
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
    feet: clamp(p.feet ?? m.feet),
    lift: clamp(p.lift ?? m.lift),
    hump: clamp(p.hump ?? m.hump),
    evert: clamp(p.evert ?? m.evert),
    raise: clamp(p.raise ?? m.raise),
    erect: clamp(p.erect ?? m.erect),
    bite: clamp(p.bite ?? m.bite),
  };
}

function buildOf(p: Props, heading?: number): EchinodermBuild {
  refuse(p);
  const { form } = p;
  const d = DEFAULT_SHAPE[form];
  const given = Object.fromEntries(
    Object.entries(p.proportions).filter(([, v]) => v !== undefined),
  );
  const pick = (v: string | undefined, or: string): string =>
    v === undefined ? or : named(v, {});
  const body = pick(p.color, DEFAULT_COLOR[form]);
  return {
    form,
    shape: { ...d, ...given, arms: p.arms ?? d.arms },
    pattern: p.pattern ?? "row",
    rows: p.rows ?? (form === "star" ? 4 : 2),
    colors: {
      body,
      oral: pick(p.oralColor, toned(body, 0.2)),
      spine: pick(p.spineColor, toned(body, 0.3)),
      foot: pick(p.footColor, "#ecd3a0"),
      madreporite: pick(p.madreporiteColor, toned(body, 0.28)),
      eye: pick(p.eyeColor, "#c42a2a"),
      stomach: pick(p.stomachColor, "#efd6c2"),
      band: pick(p.bandColor, toned(body, 0.25)),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: p.section === "along" ? { ...REST, feet: 0.7 } : stateOf(p),
    crawl: p.crawl,
    chew: p.chew,
    view: p.section === "along" ? "side" : (p.view ?? DEFAULT_VIEW[form]),
    heading: heading ?? (p.facing === "left" ? Math.PI : 0),
    section: p.section,
  };
}

export function echinodermBuild(
  given: Record<string, unknown>,
): EchinodermBuild {
  return buildOf(props.parse(given));
}

/** Mid-turn, the animal turns on its axis, as a star does, from one heading to the other. */
function buildIn(p: Props, ctx: RenderContext | undefined): EchinodermBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  if (from.facing === p.facing) {
    return buildOf(p);
  }
  const to = p.facing === "left" ? Math.PI : 0;
  const start = from.facing === "left" ? Math.PI : 0;
  return buildOf(p, lerp(start, to, clamp(was.t)));
}

export const Echinoderm = component({
  describe:
    "A sea star, a brittle star or a sea urchin: an animal built on five, five ambulacra running from the mouth on its underside (the oral face) toward its top (the aboral face), along each a radial canal of the water vascular system whose tube feet come out in rows; the system opens through one sieve plate on top, the madreporite. From above (a star's and a brittle star's view), from the side (an urchin's) or from below. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: star (tapering arms off a disc, spines over its back, the tube feet in a groove under each arm, an eyespot under each tip), brittle (slender jointed arms off a small disc, spines along their sides) or urchin (a globe of plates, the test, under spines, the tube feet in five bands, five teeth). arms (a star's, 5 to 24), pattern (a star's spines: row, scattered with a row down each arm, or net, in lines that join into a mesh), rows (a star's rows of tube feet: 2 or 4). proportions: a star's disc (its radius), arm (its width at the widest) and height (its thickness at the disc), each over its reach, tip (over the arm's width), feet, madreporite (from the center toward the disc's edge); a brittle star's disc, arm, feet, spines; an urchin's height, spines (their length round its widest) and peristome (its width), each over the test's width, and feet. section: \"along\" cuts a star down one arm and on through the disc to the madreporite, or an urchin down its axis through an ambulacrum and the interambulacrum opposite, seen from the side: the body wall and its ossicles, the coelom, madreporite, stone canal, axial gland, ring canal and Tiedemann's bodies, the radial canal and nerve, ampullae and tube feet; a star's cardiac and pyloric stomachs, pyloric ceca, intestine, rectal ceca, anus and gonad; an urchin's lantern, its teeth and muscles, esophagus, stomach, intestine, rectum, anus in the periproct, gonad and gonopore, gills and buccal feet. color, oralColor, spineColor, footColor, madreporiteColor, eyeColor, stomachColor, bandColor (a brittle star's arm bands). mood: a star's calm, alert (its leading arm raised, feeling ahead) or feeding (humped, its stomach turned out through its mouth); a brittle star's calm or feeding (two arms raised into the water); an urchin's calm, alert (spines raised) or feeding (teeth parted); or drive feet, lift, hump, evert, raise, erect and bite (0 to 1), each winning over the mood. Counts, each at rest on whole numbers, animated from 0 to 3 for three: crawl (a star creeps on its tube feet, each stepping in its own time; a brittle star rows on the two arms beside the one leading; an urchin walks on its tube feet and oral spines; each moves on within its node and is set back at each whole count), chew (an urchin's teeth close and part). Arms and test never change shape. Anchors: center, disc, arm, tip, eyespot, madreporite, spines, tubeFeet, mouth, stomach, test, ambulacra, periproct, apicalDisc, peristome, teeth, gills, buccalFeet, armSpines, radialShields, jaws, bursalSlits; cut, every part of the cut. Keyed parts: arms, disc, test, ambulacra, madreporite, spines, armSpines, eyespots, tubeFeet, ambulacralGroove, grooveSpines, oralSurface, mouth, peristome, oralSpines, stomach, apicalDisc, periproct, teeth, gills, buccalFeet, armPlates, ventralPlates, bands, radialShields, spinelets, jaws, oralShields, bursalSlits; cut, section, bodyWall, ossicles, coelom, stoneCanal, axialGland, ringCanal, tiedemannBodies, radialCanal, radialNerve, ampullae, cardiacStomach, pyloricStomach, pyloricCeca, intestine, rectalCeca, rectum, anus, gonad, gonopore, lantern, lanternMuscles, esophagus.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: renderEchinoderm,
  anchors: (p: Props, ctx) => echinodermAnchors(buildIn(p, ctx)),
  bounds: (p: Props) => echinodermBounds(buildOf(p)),
});
