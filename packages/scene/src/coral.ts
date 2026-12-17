/**
 * Coral: a stony coral (Scleractinia) drawn as what it is, a colony of
 * small polyps joined by a sheet of living tissue over a skeleton of
 * limestone that the colony lays down under itself. Each polyp sits in
 * a cup of that skeleton, its corallite; the tissue holds algae, the
 * zooxanthellae, that color it and feed it. So the drawing is:
 *
 * - the colony's growth form, as the skeleton grows: branching, the
 *   antlers of a staghorn coral, white at the tips where new corallites
 *   form; massive, a mound of round corallites; brain, a dome of
 *   meandering valleys, a row of polyps down each, between ridges; or
 *   plate, a table of fused branches on a stalk (sessile.ts grows them);
 * - `view: "close"`, a patch of its surface at true size: the calices
 *   with their septa, and the polyps, their tentacles out at night and
 *   drawn in by day;
 * - `section`, one polyp cut down its middle in its corallite: its
 *   tentacles, oral disc, mouth and pharynx, its mesenteries with their
 *   filaments, its gut, the cavity; its three layers, epidermis,
 *   mesoglea and gastrodermis full of zooxanthellae; and under it the
 *   calicodermis laying down skeleton: theca, septa, columella and
 *   dissepiments, with the coenosarc joining it to its neighbors;
 * - `extend`, how far the polyps are out, and `bleach`, how much of its
 *   algae the colony has lost, the tissue gone clear over the white
 *   skeleton.
 *
 * Distances are the drawing's: a branching colony is 2 tall, the others
 * 2 across. `size` is the colony's height or width in centimeters; the
 * close view and the section are drawn at the corallite's true size,
 * in millimeters. notebooks/assets.md says where each number comes from.
 */

import { INTERIOR, mirrored, silhouette, toned, tonesOf } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { madeBy, makerOf } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { clipPolyline } from "./plotting.ts";
import type { Pointed } from "./points.ts";
import {
  drivePoint,
  driveSteps,
  keptPoints,
  pointAt,
  pointsOf as pointsAcross,
} from "./points.ts";
import { turning } from "./posing.ts";
import type { Labyrinth, SheetSamples, Surface } from "./sessile.ts";
import {
  UPRIGHT,
  cameraFrom,
  contourLoops,
  discOn,
  drawLimbs,
  frontOf,
  frontWhere,
  grow,
  kept,
  LABYRINTH_WAVE,
  labyrinth,
  lightIn,
  limbStations,
  lookFrom,
  meridianThrough,
  outlinesOf,
  outlinesWithin,
  pointsOf,
  r2,
  resampled,
  revolved,
  ringAt,
  sampledSheet,
  seeded,
  seen,
  shadedEls,
  toneEls,
  where,
} from "./sessile.ts";
import type { Look, Sheet } from "./shell.ts";
import { ccwOf, normalOf, onPage } from "./shell.ts";
import { capsulePts } from "./strand.ts";
import { suggest } from "./suggest.ts";
import type { V3 } from "./tube.ts";
import { add3, dot3, norm3, project, scale3, sub3 } from "./tube.ts";
import * as libm from "./libm.ts";

const TAU = 2 * Math.PI;

export const CORAL_FORMS = ["branching", "massive", "brain", "plate"] as const;
export type CoralForm = (typeof CORAL_FORMS)[number];

export const CORAL_VIEWS = ["side", "above", "close"] as const;
export type CoralView = (typeof CORAL_VIEWS)[number];

export const CORAL_SECTIONS = ["none", "polyp"] as const;
export type CoralSection = (typeof CORAL_SECTIONS)[number];

/** What a form is called in words. */
const CALLED: Readonly<Record<CoralForm, string>> = {
  branching: "a branching coral",
  massive: "a massive coral",
  brain: "a brain coral",
  plate: "a plate coral",
};

/** How high each form is looked at from the side, degrees above level. */
const ELEVATION: Readonly<Record<CoralForm, number>> = {
  branching: 10,
  massive: 18,
  brain: 22,
  plate: 24,
};

/** How a colony holds itself, from 0 to 1. */
export interface CoralState {
  /** How far its polyps are out: 0 drawn into their cups, 1 tentacles spread. */
  readonly extend: number;
  /** How much of its algae it has lost: 1 the tissue clear over white skeleton. */
  readonly bleach: number;
}

export const CORAL_MOODS: Readonly<Record<string, CoralState>> = {
  day: { extend: 0, bleach: 0 },
  night: { extend: 1, bleach: 0 },
  bleached: { extend: 0, bleach: 1 },
};

/** Lengths over the colony's height (branching) or width (the others). */
export interface CoralProportions {
  /** A branch's diameter. */
  readonly branch: number;
  /** The colony's height, over its width. */
  readonly height: number;
  /** A table's stalk, its diameter over the table's width. */
  readonly stalk: number;
}

/** The corallites and polyps, in millimeters. */
export interface CoralPolyps {
  /** A corallite's outer diameter. */
  readonly corallite: number;
  /** From one corallite's middle to the next. */
  readonly spacing: number;
  /** Septa round a corallite, and tentacles round a polyp. */
  readonly septa: number;
  readonly tentacles: number;
  readonly columella: boolean;
  /** A brain coral's valley, its ridge and the groove along the ridge, in millimeters. */
  readonly valley: number;
  readonly ridge: number;
  readonly groove: number;
  /** A branchlet's diameter on a plate, or a branch's white tip's length, in millimeters. */
  readonly branchlet: number;
}

export interface CoralColors {
  /** The living tissue, as its algae color it. */
  readonly body: string;
  /** New growth: a staghorn's tips, a table's margin. */
  readonly tip: string;
  readonly valley: string;
  readonly tentacle: string;
  readonly oral: string;
  readonly skeleton: string;
  readonly algae: string;
}

export interface CoralBuild {
  readonly form: CoralForm;
  /** Height (branching) or width, in centimeters. */
  readonly size: number;
  readonly q: CoralProportions;
  readonly polyps: CoralPolyps;
  /** Forks deep, for a branching colony; lobes round a massive one. */
  readonly forks: number;
  readonly lobes: number;
  readonly seed: number;
  readonly colors: CoralColors;
  readonly outline?: string;
  readonly state: CoralState;
  readonly view: CoralView;
  readonly section: CoralSection;
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

/** The drawing's height of a branching colony, or width of another. */
const H = 2;

/** Whether its skeleton is porous throughout, as an acroporid's is, rather than walled and floored. */
const isPorous = (b: CoralBuild): boolean =>
  b.form === "branching" || b.form === "plate";

interface Drawing {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  /** For a polyp drawn as kept shapes, where `extend` puts them. */
  readonly poseAt?: (extend: number) => Pose;
}

/**
 * Where `extend` puts a polyp drawn as kept shapes: the elements put in
 * place of those at the ends of these key paths (null leaves one out),
 * the props changed on others, and the anchors and frame that move with
 * it. What a pose leaves alone stays the same element, so a frame of
 * `extend` makes only what moves (#240).
 */
interface Pose {
  readonly swap: Readonly<Record<string, Element | null>>;
  readonly set: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly anchors: Readonly<Record<string, Vec>>;
  readonly pts?: Vec[];
}

/** The entry of a pose's table for the element at key path `at`, if any. */
function entryOf<T>(
  table: Readonly<Record<string, T>>,
  key: string | undefined,
  at: string,
): T | undefined {
  if (key === undefined) {
    return undefined;
  }
  for (const k in table) {
    if (at === k || (k.endsWith(key) && at.endsWith(`/${k}`))) {
      return table[k];
    }
  }
  return undefined;
}

/** Elements as a pose puts them, those it leaves alone the same. */
function posedEls(els: readonly Element[], pose: Pose, at = ""): Element[] {
  const out: Element[] = [];
  let changed = false;
  for (const e of els) {
    const next = posedEl(e, pose, e.key === undefined ? at : `${at}/${e.key}`);
    changed ||= next !== e;
    if (next !== null) {
      out.push(next);
    }
  }
  return changed ? out : (els as Element[]);
}

function posedEl(e: Element, pose: Pose, at: string): Element | null {
  const swapped = entryOf(pose.swap, e.key, at);
  if (swapped !== undefined) {
    return swapped;
  }
  const set = entryOf(pose.set, e.key, at);
  const children =
    e.kind === "group" ? posedEls(e.children, pose, at) : undefined;
  if (set === undefined && (e.kind !== "group" || children === e.children)) {
    return e;
  }
  return madeBy(
    { ...e, ...set, ...(children === undefined ? {} : { children }) },
    makerOf(e) ?? e.kind,
  );
}

/** The last pose each rig was put in, for a render and its anchors at one extension. */
const POSES = new WeakMap<Drawing, { extend: number; pose: Pose }>();

/**
 * The anchors of the last few extensions each rig was posed at. A frame
 * whose render is kept, at an extension drawn frames before, still asks
 * its anchors, and they are a pose's few points, not the pose drawn
 * again.
 */
const POSED_ANCHORS = new WeakMap<
  Drawing,
  Map<number, Readonly<Record<string, Vec>>>
>();

function poseOf(rig: Drawing, extend: number): Pose {
  const last = POSES.get(rig);
  if (last?.extend === extend) {
    return last.pose;
  }
  const pose = rig.poseAt!(extend);
  POSES.set(rig, { extend, pose });
  let anchors = POSED_ANCHORS.get(rig);
  if (anchors === undefined) {
    anchors = new Map();
    POSED_ANCHORS.set(rig, anchors);
  }
  anchors.set(extend, pose.anchors);
  if (anchors.size > 64) {
    anchors.delete(anchors.keys().next().value!);
  }
  return pose;
}

/** A pose's anchors, as `poseOf(rig, extend)` gives them. */
const poseAnchorsOf = (
  rig: Drawing,
  extend: number,
): Readonly<Record<string, Vec>> =>
  POSED_ANCHORS.get(rig)?.get(extend) ?? poseOf(rig, extend).anchors;

/** A drawing posed at `extend`, from its rig drawn at full extension; `els` the rig's, as kept. */
function posedDrawing(
  rig: Drawing,
  extend: number,
  els: readonly Element[] = rig.els,
): Drawing {
  const pose = poseOf(rig, extend);
  return {
    ...rig,
    els: posedEls(els, pose),
    pts: pose.pts ?? rig.pts,
    anchors: { ...rig.anchors, ...pose.anchors },
  };
}

const filled =
  (b: CoralBuild) =>
  (key: string, d: P.Path, fill: string): Element =>
    path(d, {
      key,
      fill,
      ...(b.outline === undefined
        ? { stroke: null }
        : { stroke: b.outline, width: 0, pen: INTERIOR }),
    });

/** The tissue's color, as its algae and its bleaching leave it. */
const tissueOf = (b: CoralBuild, c: string): string =>
  mix(c, b.colors.skeleton, 0.88 * b.state.bleach);

/** Corallites, at colony scale: no fewer than `legible` apart on the page, else true. */
function pitchOf(b: CoralBuild, mm: number, legible: number): number {
  const truth = (mm / 10 / b.size) * H;
  return Math.max(truth, legible);
}

/**
 * Where across a brain coral's wave a point lies, `x` and `y` in waves:
 * 0 on a ridge's middle, 1 in a valley's. Read from the smoothed field
 * as from a wave of its own height there, so a low ridge has a middle
 * too.
 */
function phaseAt(lab: Labyrinth, x: number, y: number): number {
  const m = lab.middle(x, y);
  const e = 0.03;
  const gx = (lab.middle(x + e, y) - lab.middle(x - e, y)) / (2 * e);
  const gy = (lab.middle(x, y + e) - lab.middle(x, y - e)) / (2 * e);
  return libm.atan2(Math.hypot(gx, gy) / TAU, m) / Math.PI;
}

/**
 * A brain coral's zones across its wave: the groove up to `grooveTo`,
 * the valley from `valleyFrom`. The phase is not even across a wave,
 * so each bound is where the share of the labyrinth below it is the
 * share of the wave the species' measures give: the valleys, the
 * ridges and their grooves cover the colony as they cover the animal.
 */
function zonesOf(b: CoralBuild): { valleyFrom: number; grooveTo: number } {
  const P = b.polyps.valley + b.polyps.ridge;
  const sorted = kept(`brain phases:${b.seed}`, () => {
    const lab = labyrinth(b.seed);
    const span = 256 / LABYRINTH_WAVE;
    const n = 120;
    const out: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        out.push(phaseAt(lab, ((i + 0.5) / n) * span, ((j + 0.5) / n) * span));
      }
    }
    return out.toSorted((x, y) => x - y);
  });
  const quantile = (q: number): number =>
    sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
  return {
    valleyFrom: quantile(b.polyps.ridge / P),
    grooveTo: quantile(b.polyps.groove / P),
  };
}

// ----- Branching ---------------------------------------------------------------------

function branchingDrawing(b: CoralBuild): Drawing {
  const elevation = b.view === "above" ? 90 : ELEVATION.branching;
  const k = lookFrom(elevation);
  const cam = cameraFrom(elevation);
  const r = b.q.branch / 2;
  // The skeleton holds while the polyps come and go.
  const { limbs, stations } = kept(
    JSON.stringify(["branching", b.seed, b.q, b.forks]),
    () => {
      const limbs = grow({
        seed: b.seed,
        trunks: 4,
        lean: 42,
        root: 0.08,
        radius: r,
        tip: 0.85,
        internode: 0.36,
        fork: 38,
        forking: "lateral",
        depth: b.forks,
        upturn: 0.28,
        wander: 6,
        flat: 0,
        reach: 1.1,
      }).map((l) => ({
        ...l,
        pts: l.pts.map((p) => scale3(p, H)),
        r: l.r.map((x) => x * H),
      }));
      const stations = limbs.map((l) =>
        limbStations(resampled(l, r * H * 2.4)),
      );
      return { limbs, stations };
    },
  );
  // New growth, white for want of algae: the tip as far as its axial
  // corallite's length.
  const tipLength = (b.polyps.branchlet / 10 / b.size) * H;
  const toTip = stations.map((st) => {
    const out: number[] = new Array<number>(st.length).fill(0);
    let s = 0;
    for (let j = st.length - 1; j >= 0; j--) {
      out[j] = s;
      if (j > 0) {
        s += Math.hypot(
          ...(sub3(st[j]!.p, st[j - 1]!.p) as [number, number, number]),
        );
      }
    }
    return out;
  });
  const isTip = (limb: number, j: number): boolean =>
    toTip[limb]![j]! < tipLength;
  const body = tissueOf(b, b.colors.body);
  const tip = tissueOf(b, b.colors.tip);
  const pitch = pitchOf(b, b.polyps.spacing, 0.032);
  const cr = Math.min(
    pitch * 0.22,
    (b.polyps.corallite / 20 / b.size) * H * 1.6 + 0.004,
  );
  // Each segment's corallites, where they lie: kept too.
  const lying = kept(
    JSON.stringify([
      "branching corallites",
      b.seed,
      b.q,
      b.forks,
      b.polyps,
      b.size,
      k,
    ]),
    () =>
      stations.map((st) =>
        st.slice(0, -1).map((s0, j) => {
          const rnd = seeded(b.seed + 3 + 7919 * j + 104729 * st.length);
          const s1 = st[j + 1]!;
          const len = Math.hypot(
            ...(sub3(s1.p, s0.p) as [number, number, number]),
          );
          const around = (TAU * s0.rx) / pitch;
          const n = Math.max(0, Math.round((len / pitch) * around));
          const out = { calices: [] as Vec[][], rings: [] as Vec[][] };
          for (let i = 0; i < n; i++) {
            const t = rnd();
            const a = rnd() * TAU;
            const nrm = add3(
              scale3(s0.l, libm.cos(a)),
              scale3(s0.u, libm.sin(a)),
            );
            const p = add3(
              add3(s0.p, scale3(sub3(s1.p, s0.p), t)),
              add3(
                scale3(s0.l, s0.rx * libm.cos(a) * 1.02),
                scale3(s0.u, s0.ry * libm.sin(a) * 1.02),
              ),
            );
            const d = discOn(k, p, nrm, cr, 7);
            if (d !== null && d.facing >= 0.3) {
              out.calices.push(d.pts);
              const ring = discOn(k, p, nrm, cr * 1.35, 9);
              if (ring !== null) {
                out.rings.push(ring.pts);
              }
            }
          }
          return out;
        }),
      ),
  );
  const calices: Vec[][] = [];
  const cups = { tip: toned(tip, -0.22), body: toned(body, -0.22) };
  const tentacles = tissueOf(b, b.colors.tentacle);
  const marks = (limb: number, j: number): Element[] => {
    const { calices: here, rings } = lying[limb]![j]!;
    calices.push(...here);
    const els: Element[] = [];
    if (here.length > 0) {
      els.push(
        filled(b)(
          "corallites",
          outlinesOf(here),
          isTip(limb, j) ? cups.tip : cups.body,
        ),
      );
    }
    if (rings.length > 0) {
      // Each polyp's tentacles, out round its corallite's rim to 2.6
      // times its radius at night.
      els.push(polypRings(outlinesOf(rings), tentacles, 2.5 * cr, 0.75));
    }
    return els;
  };
  const drawn = drawLimbs(
    cam,
    k,
    stations,
    limbs.map((l) => l.parent),
    (limb, j) => (isTip(limb, j) ? "axial" : "branches"),
    (limb, j) => (isTip(limb, j) ? tip : body),
    b.outline,
    marks,
  );
  const anchors: Record<string, Vec> = {};
  const trunk = stations[0]!;
  anchors.base = project(cam, trunk[0]!.p);
  let top = trunk.at(-1)!;
  let topLimb = 0;
  stations.forEach((st, i) => {
    if (st.at(-1)!.p[2] > top.p[2]) {
      top = st.at(-1)!;
      topLimb = i;
    }
  });
  anchors.tip = project(cam, top.p);
  const tl = stations[topLimb]!;
  anchors.axial = project(cam, tl[Math.max(0, tl.length - 3)]!.p);
  const mid = stations[Math.min(stations.length - 1, 1)]!;
  anchors.branch = project(cam, mid[Math.floor(mid.length * 0.45)]!.p);
  anchors.colony = anchors.branch;
  anchors.corallite =
    calices.length > 0
      ? centerOf(calices[Math.floor(calices.length / 2)]!)
      : anchors.branch;
  anchors.polyp = anchors.corallite;
  return {
    els: [group({ key: "colony" }, drawn.els)],
    pts: drawn.pts,
    anchors,
  };
}

const centerOf = (ps: readonly Vec[]): Vec => {
  let x = 0;
  let y = 0;
  for (const p of ps) {
    x += p[0] / ps.length;
    y += p[1] / ps.length;
  }
  return [x, y];
};

// ----- Domes: massive and brain -------------------------------------------------------

/** The dome's meridian, from its crown (0) to where it meets the rock (1), over a width of 2. */
function domeMeridian(b: CoralBuild): (s: number) => Vec {
  const h = b.q.height * H;
  // A massive colony spreads in a skirt at its foot; a brain coral is a
  // hemisphere, near enough.
  const knots: Vec[] =
    b.form === "massive"
      ? [
          [0.004, h],
          [0.32, h * 0.97],
          [0.62, h * 0.85],
          [0.84, h * 0.6],
          [0.94, h * 0.32],
          [0.99, h * 0.1],
          [1.0, 0],
        ]
      : [
          [0.004, h],
          [0.38, h * 0.93],
          [0.7, h * 0.72],
          [0.9, h * 0.42],
          [0.98, h * 0.14],
          [1.0, 0],
        ];
  return meridianThrough(rounded(knots, 12));
}

/** A curve through knots, Catmull-Rom, `per` points to a span: a profile with no corners. */
function rounded(knots: readonly Vec[], per: number): Vec[] {
  const out: Vec[] = [knots[0]!];
  for (let i = 0; i + 1 < knots.length; i++) {
    const p0 = knots[Math.max(0, i - 1)]!;
    const p1 = knots[i]!;
    const p2 = knots[i + 1]!;
    const p3 = knots[Math.min(knots.length - 1, i + 2)]!;
    for (let j = 1; j <= per; j++) {
      const t = j / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const at = (k: 0 | 1): number =>
        0.5 *
        (2 * p1[k] +
          (p2[k] - p0[k]) * t +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
          (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([at(0), at(1)]);
    }
  }
  return out;
}

interface Dome {
  readonly sheet: Sheet;
  readonly samples: SheetSamples;
  readonly surface: Pick<Surface, "body" | "shade" | "light">;
  readonly k: Look;
  /**
   * Where a point of the sheet lies on a map of the colony laid flat,
   * in drawing units: its distance from the crown over the surface, in
   * its direction round the axis. A pattern read off the map is as wide
   * down the colony's flanks as over its top.
   */
  readonly plan: (u: number, v: number) => Vec;
}

function domeOf(
  b: CoralBuild,
  lab: Labyrinth | undefined,
  pitch: number,
): Dome {
  const k = lookFrom(b.view === "above" ? 90 : ELEVATION[b.form]);
  const m = domeMeridian(b);
  let length = 0;
  for (let i = 1; i <= 64; i++) {
    const [r0, z0] = m((i - 1) / 64);
    const [r1, z1] = m(i / 64);
    length += Math.hypot(r1 - r0, z1 - z0);
  }
  const plan = (u: number, v: number): Vec => [
    v * length * libm.cos(u * TAU),
    v * length * libm.sin(u * TAU),
  ];
  // Lobes, for a massive colony. A brain coral's ridges are drawn in
  // light and shade over a smooth dome, not in its outline.
  const swell = (a: number, v: number): number => {
    if (lab !== undefined) {
      return 1;
    }
    const lobe =
      libm.cos(b.lobes * a + 0.7) * 0.5 +
      libm.cos((b.lobes + 2) * a + 2.1) * 0.25;
    return 1 + 0.06 * lobe * libm.sin(Math.PI * clamp(v * 1.3));
  };
  const sheet = revolved(UPRIGHT, m, swell);
  // A labyrinth wants some eight samples to a wave, round and down.
  const cols =
    lab === undefined
      ? 160
      : Math.min(560, Math.ceil(((TAU * 1.05) / pitch) * 8));
  const rows =
    lab === undefined ? 72 : Math.min(200, Math.ceil((length / pitch) * 8));
  const { samples, surface } = kept(
    `coral-dome:${b.form}:${b.q.height}:${b.lobes}:${pitch}:${JSON.stringify(k)}`,
    () => {
      const samples = sampledSheet(k, sheet, cols, rows);
      return { samples, surface: frontOf(samples) };
    },
  );
  return { sheet, samples, surface, k, plan };
}

/**
 * How the relief of a brain coral's ridges lights each sample: the
 * slope of the labyrinth there, across the surface, against the light.
 * Above 0 on a ridge's flank toward the light, below on its far flank
 * and the valley wall that faces away.
 */
function reliefOf(d: Dome, lab: Labyrinth, pitch: number): Float64Array {
  const { cols, rows } = d.samples;
  const light = lightIn(d.k);
  const out = new Float64Array(cols * (rows + 1));
  const e = 0.03;
  const dd = 1e-3;
  for (let j = 0; j <= rows; j++) {
    const v = clamp(j / rows, 2e-3, 1 - 2e-3);
    for (let i = 0; i < cols; i++) {
      const u = i / cols;
      const a = u * TAU;
      const [x, y] = d.plan(u, v);
      const gx =
        (lab.middle(x / pitch + e, y / pitch) -
          lab.middle(x / pitch - e, y / pitch)) /
        (2 * e);
      const gy =
        (lab.middle(x / pitch, y / pitch + e) -
          lab.middle(x / pitch, y / pitch - e)) /
        (2 * e);
      const down = norm3(sub3(d.sheet.at(u, v + dd), d.sheet.at(u, v - dd)));
      const round = norm3(sub3(d.sheet.at(u + dd, v), d.sheet.at(u - dd, v)));
      const cos = libm.cos(a);
      const sin = libm.sin(a);
      const slope = add3(
        scale3(down, gx * cos + gy * sin),
        scale3(round, -gx * sin + gy * cos),
      );
      out[j * cols + i] = -dot3(slope, light) / Math.PI;
    }
  }
  return out;
}

function domeDrawing(b: CoralBuild): Drawing {
  const brain = b.form === "brain";
  const pitch = brain
    ? pitchOf(b, b.polyps.valley + b.polyps.ridge, H / 18)
    : pitchOf(b, b.polyps.spacing, 0.055);
  const lab = brain ? labyrinth(b.seed) : undefined;
  const dome = domeOf(b, lab, pitch);
  const { sheet, surface, k, plan } = dome;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const body = tissueOf(b, b.colors.body);
  const pts = pointsOf(surface.body);
  if (lab !== undefined) {
    // Across each wave, from a ridge's middle to a valley's: the groove,
    // the ridge's top, then the valley, each as wide as the species'.
    const { valleyFrom, grooveTo } = zonesOf(b);
    const phase = (u: number, v: number): number => {
      const [x, y] = plan(u, v);
      return phaseAt(lab, x / pitch, y / pitch);
    };
    // The zones and the relief hold while the polyps come and go.
    const z = kept(
      JSON.stringify(["brain", b.seed, b.q, b.polyps, b.size, k]),
      () => {
        const { cols, rows } = dome.samples;
        const phases = new Float64Array(cols * (rows + 1));
        for (let j = 0; j <= rows; j++) {
          for (let i = 0; i < cols; i++) {
            phases[j * cols + i] = phase(i / cols, j / rows);
          }
        }
        const relief = reliefOf(dome, lab, pitch);
        const over = (f: (p: number, i: number) => number): Vec[][] =>
          frontWhere(dome.samples, (i) => f(phases[i]!, i), 6);
        return {
          valleys: over((f) => f - valleyFrom),
          tops: over((f) =>
            Math.min(
              f - grooveTo - 0.04,
              grooveTo + 0.55 * (valleyFrom - grooveTo) - f,
            ),
          ),
          grooves: over((f) => grooveTo - f),
          lit: over((f, i) => Math.min(relief[i]! - 0.3, valleyFrom - f)),
          shaded: over((_f, i) => -0.3 - relief[i]!),
          valley: visibleNear(
            k,
            sheet,
            0.72,
            0.36,
            (u, v) => phase(u, v) - (valleyFrom + 1) / 2,
          ),
          ridge: visibleNear(k, sheet, 0.7, 0.34, (u, v) => {
            const f = phase(u, v);
            return Math.min(f - grooveTo - 0.03, valleyFrom - 0.05 - f);
          }),
          groove: visibleNear(
            k,
            sheet,
            0.74,
            0.32,
            (u, v) => grooveTo * 0.6 - phase(u, v),
          ),
        };
      },
    );
    const tones = tonesOf(body);
    els.push(
      ...shadedEls(
        "colony",
        { body: surface.body, shade: [], light: [] },
        body,
        b.outline,
      ),
    );
    if (z.valleys.length > 0) {
      els.push(
        path(outlinesOf(z.valleys), {
          key: "valleys",
          fill: tissueOf(b, b.colors.valley),
          stroke: null,
        }),
      );
    }
    if (z.valleys.length > 0) {
      // At night the tentacles, out from each side of each valley, all
      // but fill it.
      els.push(
        path(outlinesOf(z.valleys), {
          key: "polyps",
          fill: tissueOf(b, b.colors.tentacle),
          stroke: null,
          opacity: 0.75,
        }),
      );
    }
    if (z.tops.length > 0) {
      els.push(
        path(outlinesOf(z.tops), {
          key: "ridges",
          fill: tones.lit,
          stroke: null,
          opacity: 0.4,
        }),
      );
    }
    if (z.grooves.length > 0) {
      els.push(
        path(outlinesOf(z.grooves), {
          key: "grooves",
          fill: toned(body, -0.16),
          stroke: null,
          opacity: 0.5,
        }),
      );
    }
    // The colony's round, shaded away from the light, then each ridge's:
    // its flank toward the light lit, the flank and valley wall away
    // from it in shadow.
    els.push(
      group({ key: "relief" }, [
        ...toneEls({ shade: surface.shade, light: [] }, body),
        ...(z.shaded.length > 0
          ? [
              path(outlinesOf(z.shaded), {
                key: "shadow",
                fill: tones.shade,
                stroke: null,
                opacity: 0.4,
              }),
            ]
          : []),
        ...(z.lit.length > 0
          ? [
              path(outlinesOf(z.lit), {
                key: "sheen",
                fill: tones.lit,
                stroke: null,
                opacity: 0.45,
              }),
            ]
          : []),
      ]),
    );
    anchors.valley = z.valley;
    anchors.ridge = z.ridge;
    anchors.groove = z.groove;
    anchors.polyp = anchors.valley;
    anchors.corallite = anchors.valley;
  } else {
    els.push(...shadedEls("colony", surface, body, b.outline));
    // Round corallites spread evenly over it, as many as are legible.
    const cr = Math.min(
      pitch * 0.3,
      (b.polyps.corallite / 20 / b.size) * H * 1.3 + 0.006,
    );
    const area = 2 * Math.PI * (1 + b.q.height * H);
    const n = Math.min(1400, Math.round(area / (pitch * pitch)));
    // Where they lie holds while the polyps come and go.
    const { calices, rims, rings } = kept(
      JSON.stringify(["massive", b.seed, b.q, b.polyps, b.size, b.lobes, k]),
      () => {
        const out = {
          calices: [] as Vec[][],
          rims: [] as Vec[][],
          rings: [] as Vec[][],
        };
        const rnd = seeded(b.seed + 13);
        for (let i = 0; i < n; i++) {
          // Spread evenly, but not in rows: each nudged off its lattice.
          const [u0, w0] = r2(i + 11);
          const u = u0 + (rnd() - 0.5) * 0.6 * (pitch / TAU);
          const w = clamp(w0 + (rnd() - 0.5) * 0.6 * pitch, 0, 1);
          // Even over the area: v by the share of the area above it.
          const v = Math.sqrt(w) * 0.97;
          const p = sheet.at(u, v);
          const nrm = normalOf(sheet, u, v);
          const d = discOn(k, p, nrm, cr, 8);
          if (d === null || d.facing < 0.18) {
            continue;
          }
          out.rims.push(discOn(k, p, nrm, cr * 1.45, 8)!.pts);
          out.calices.push(d.pts);
          out.rings.push(discOn(k, p, nrm, cr * 1.3, 8)!.pts);
        }
        return out;
      },
    );
    els.push(
      path(outlinesOf(rims), {
        key: "corallites",
        fill: tonesOf(body).lit,
        stroke: null,
        opacity: 0.55,
      }),
    );
    els.push(
      path(outlinesOf(calices), {
        key: "calices",
        fill: toned(body, -0.25),
        stroke: null,
      }),
    );
    if (rings.length > 0) {
      // Each polyp's tentacles, out to 2.5 times its corallite's radius
      // at night.
      els.push(
        polypRings(
          outlinesOf(rings),
          tissueOf(b, b.colors.tentacle),
          2.4 * cr,
          0.7,
        ),
      );
    }
    anchors.corallite =
      calices.length > 0
        ? centerOf(calices[Math.floor(calices.length * 0.4)]!)
        : onPage(k, sheet.at(0.75, 0.3));
    anchors.polyp = anchors.corallite;
  }
  anchors.colony = onPage(k, sheet.at(0.75, 0.25));
  anchors.base = onPage(k, sheet.at(0.75, 1));
  anchors.crown = onPage(k, sheet.at(0, 0));
  return { els, pts, anchors };
}

/** A point of the sheet near (u, v) that faces the viewer and where `f` is positive. */
function visibleNear(
  k: Look,
  sheet: Sheet,
  u0: number,
  v0: number,
  f: (u: number, v: number) => number,
): Vec {
  for (let i = 0; i < 400; i++) {
    const [a, c] = r2(i + 101);
    const u = u0 + (a - 0.5) * 0.06 * (1 + i / 40);
    const v = clamp(v0 + (c - 0.5) * 0.08 * (1 + i / 40), 0.02, 0.95);
    const n = normalOf(sheet, u, v);
    if (dot3(n, k.v) > 0.45 && f(u, v) > 0) {
      return onPage(k, sheet.at(u, v));
    }
  }
  return onPage(k, sheet.at(u0, v0));
}

// ----- Plate ----------------------------------------------------------------------------

function plateDrawing(b: CoralBuild): Drawing {
  const above = b.view === "above";
  const body = tissueOf(b, b.colors.body);
  const tip = tissueOf(b, b.colors.tip);
  // Its shapes hold while it bleaches and its polyps come and go.
  const {
    surface,
    stalk,
    rim,
    ticks,
    margin,
    tips,
    calices,
    br,
    pts,
    anchors,
  } = kept(
    JSON.stringify(["plate", b.q, b.seed, b.polyps, b.size, above]),
    () => plateShapes(b),
  );
  const els: Element[] = [];
  if (stalk !== undefined && rim !== undefined) {
    els.push(
      group({ key: "stalk" }, [filled(b)("skin", stalk, toned(body, -0.18))]),
    );
    els.push(
      group({ key: "margin" }, [
        filled(b)("skin", rim, toned(tip, -0.12)),
        path(outlinesOf(ticks), {
          key: "branchlets",
          fill: toned(tip, -0.3),
          stroke: null,
          opacity: 0.6,
        }),
      ]),
    );
  }
  els.push(...shadedEls("plate", surface, body, b.outline));
  if (margin.length > 0) {
    els.push(
      path(outlinesOf(margin), {
        key: above ? "margin" : "marginTop",
        fill: tip,
        stroke: null,
        opacity: 0.85,
      }),
    );
  }
  els.push(
    path(outlinesOf(tips), {
      key: "branchlets",
      fill: tonesOf(body).lit,
      stroke: null,
      opacity: 0.6,
    }),
  );
  els.push(
    path(outlinesOf(calices), {
      key: "corallites",
      fill: toned(body, -0.25),
      stroke: null,
    }),
  );
  if (tips.length > 0) {
    // Each branchlet's polyp, its tentacles out round the branchlet's
    // end to 1.4 times its radius at night.
    els.push(
      polypRings(
        outlinesOf(tips),
        tissueOf(b, b.colors.tentacle),
        0.8 * br,
        0.65,
      ),
    );
  }
  return { els, pts, anchors };
}

/** A plate coral's shapes, in no paint. */
function plateShapes(b: CoralBuild): {
  surface: Surface;
  stalk?: P.Path;
  rim?: P.Path;
  ticks: Vec[][];
  margin: Vec[][];
  tips: Vec[][];
  calices: Vec[][];
  br: number;
  pts: Vec[];
  anchors: Record<string, Vec>;
} {
  const above = b.view === "above";
  const k = lookFrom(above ? 90 : ELEVATION.plate);
  const height = b.q.height * H;
  const thick = Math.max(0.03, Math.min(0.08, height * 0.14));
  const top = height;
  const reach = (a: number): number =>
    1 +
    0.05 * libm.sin(3 * a + 0.4) +
    0.035 * libm.sin(5 * a + 1.7) +
    0.02 * libm.sin(9 * a + 0.3);
  const sheet: Sheet = {
    at: (u, v) => {
      const a = u * TAU;
      const rho = v * reach(a);
      // Flat, its rim turned a little up, as a table grows out.
      return [rho * libm.cos(a), rho * libm.sin(a), top + 0.05 * v * v * v];
    },
    normal: () => [0, 0, 1],
  };
  const surface = seen(
    `coral-plate:${b.q.height}:${b.seed}`,
    k,
    sheet,
    96,
    24,
    1,
    -0.006,
    1.006,
  );
  const anchors: Record<string, Vec> = {};
  const pts: Vec[] = [];
  let stalkPath: P.Path | undefined;
  let rimPath: P.Path | undefined;
  const ticks: Vec[][] = [];
  if (!above) {
    // The stalk, under the middle, and the colony's underside.
    const sr = (b.q.stalk * H) / 2;
    const stalk: Vec[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + (i / 16) * Math.PI;
      stalk.push(onPage(k, [sr * libm.cos(a) * 1.25, sr * libm.sin(a), 0]));
    }
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI;
      stalk.push(
        onPage(k, [sr * libm.cos(a) * 0.8, sr * libm.sin(a), top - thick]),
      );
    }
    stalkPath = P.polyline(ccwOf(stalk), true);
    pts.push(...stalk);
    // The stalk shows under the table only below the line of sight that
    // grazes the table's near edge: its anchor is halfway down that.
    const slope = libm.tan(ELEVATION.plate * (Math.PI / 180));
    const shows = top - thick - (reach(0.75 * TAU) - sr) * slope;
    anchors.stalk = onPage(k, [0, -sr, Math.max(0.02, shows * 0.45)]);
    // The rim: the edge seen side on, its branchlets standing in a row.
    const edge: Vec[] = [];
    const low: Vec[] = [];
    const n = 160;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (i / n) * Math.PI;
      const rr = reach(a);
      const up: V3 = [rr * libm.cos(a), rr * libm.sin(a), top + 0.05];
      const dn: V3 = [
        rr * 0.97 * libm.cos(a),
        rr * 0.97 * libm.sin(a),
        top + 0.05 - thick,
      ];
      edge.push(onPage(k, up));
      low.push(onPage(k, dn));
      if (i % 2 === 0) {
        ticks.push(
          capsulePts(
            onPage(k, up),
            onPage(k, add3(up, [0, 0, -thick * 0.8])),
            0.004,
            0.004,
            2,
          ),
        );
      }
    }
    const rim = [...edge, ...low.toReversed()];
    rimPath = P.polyline(ccwOf(rim), true);
    pts.push(...rim);
    anchors.margin = onPage(k, [
      reach(-Math.PI / 2 - 0.5) * libm.cos(-Math.PI / 2 - 0.5),
      reach(-Math.PI / 2 - 0.5) * libm.sin(-Math.PI / 2 - 0.5),
      top + 0.05 - thick / 2,
    ]);
  }
  pts.push(...pointsOf(surface.body));
  // Its growing margin, paler or another color.
  const margin = where(surface, (_i, _u, v) => v - 0.9);
  // The branchlets' ends, packed over the top, each with its axial
  // corallite.
  const pitch = pitchOf(b, b.polyps.branchlet * 1.15, 0.06);
  const br = pitch * 0.36;
  const tips: Vec[][] = [];
  const calices: Vec[][] = [];
  const rows = Math.ceil(2.4 / (pitch * 0.866));
  for (let j = -rows; j <= rows; j++) {
    for (let i = -rows; i <= rows; i++) {
      const [jx, jy] = r2(i * 131 + j * 17 + 4000);
      const x = (i + (j % 2 === 0 ? 0 : 0.5) + (jx - 0.5) * 0.3) * pitch;
      const y = (j * 0.866 + (jy - 0.5) * 0.3) * pitch;
      const a = libm.atan2(y, x);
      const v = Math.hypot(x, y) / reach(a);
      if (v > 0.97) {
        continue;
      }
      const c: V3 = [x, y, top + 0.05 * v * v * v + 0.004];
      const d = discOn(k, c, [0, 0, 1], br, 8);
      if (d === null) {
        continue;
      }
      tips.push(d.pts);
      calices.push(discOn(k, c, [0, 0, 1], br * 0.32, 6)!.pts);
    }
  }
  anchors.colony = onPage(k, [0.2, -0.3, top]);
  anchors.plate = onPage(k, [-0.35, -0.15, top]);
  anchors.branchlet =
    tips.length > 0
      ? centerOf(tips[Math.floor(tips.length * 0.35)]!)
      : anchors.plate;
  anchors.corallite =
    calices.length > 0
      ? centerOf(calices[Math.floor(calices.length * 0.35)]!)
      : anchors.plate;
  anchors.polyp = anchors.corallite;
  anchors.margin ??= onPage(k, [0, -reach(-Math.PI / 2) * 0.95, top]);
  anchors.base = onPage(k, [0, 0, 0]);
  return {
    surface,
    ...(stalkPath === undefined ? {} : { stalk: stalkPath }),
    ...(rimPath === undefined ? {} : { rim: rimPath }),
    ticks,
    margin,
    tips,
    calices,
    br,
    pts,
    anchors,
  };
}

// ----- Close: a patch of its surface at true size ---------------------------------------

/** How wide the close patch is, in millimeters. */
const PATCH: Readonly<Record<CoralForm, number>> = {
  branching: 12,
  massive: 16,
  brain: 40,
  plate: 14,
};

/** Where a polyp lies in a close view: its middle, its calice's radius and the turn of its tentacles. */
interface PolypPlace {
  readonly c: Vec;
  readonly r: number;
  readonly n: number;
}

/**
 * How far a polyp seen from above is out at `extend`, in its calice's
 * radius: its oral disc's radius, its tentacles' length and width.
 */
const DISC = (e: number): number => lerp(0.45, 0.75, e);
const REACH = (e: number): number => lerp(0.25, 1.5, e);
const GIRTH = (e: number): number => lerp(0.16, 0.11, e);

/**
 * The extension a tentacle's kept shape is drawn at. A tapered capsule
 * scaled along and across its length keeps its silhouette within 0.034
 * of the calice's radius of the capsule drawn afresh at any extension,
 * the least of any reference.
 */
const SHAPED_AT = 0.3;

/** The same for a brain coral's tentacles, which grow from nothing. */
const BRAIN_SHAPED_AT = 0.5;

/** A tentacle's length over its neighbor's: every other one is shorter. */
const TENTACLE_K = { long: 1, short: 0.78 } as const;

/** One polyp's skeleton from above, round its corallite at `c`, `r` its calice's radius. */
function polypFromAbove(
  b: CoralBuild,
  c: Vec,
  r: number,
  n: number,
  out: {
    calices: Vec[][];
    rims: Vec[][];
    septa: Vec[][];
    columellae: Vec[][];
    mouths: Vec[][];
    polyps: PolypPlace[];
  },
): void {
  out.rims.push(ringAt(c, r * 1.35, 18));
  out.calices.push(ringAt(c, r, 18));
  const S = b.polyps.septa;
  for (let i = 0; i < S; i++) {
    const a = (i / S) * TAU + n;
    // Septa in cycles: every other one reaches further in.
    const inner = i % 2 === 0 ? 0.28 : 0.62;
    const w = r * 0.07;
    out.septa.push(
      capsulePts(
        [c[0] + r * inner * libm.cos(a), c[1] + r * inner * libm.sin(a)],
        [c[0] + r * 1.3 * libm.cos(a), c[1] + r * 1.3 * libm.sin(a)],
        w,
        w * 0.6,
        2,
      ),
    );
  }
  if (b.polyps.columella) {
    out.columellae.push(ringAt(c, r * 0.2, 10));
  }
  out.mouths.push(
    Array.from({ length: 10 }, (_, i): Vec => {
      const a = (i / 10) * TAU;
      return [
        c[0] + r * 0.16 * libm.cos(a + n),
        c[1] + r * 0.07 * libm.sin(a + n),
      ];
    }),
  );
  out.polyps.push({ c, r, n });
}

/**
 * The polyps of a close view as kept shapes that `extend` moves. Every
 * polyp is the same crown turned, moved and scaled to its corallite: its
 * oral disc a ring that `extend` scales, its tentacles capsules that it
 * slides out and stretches, the knobs of stinging cells at their tips
 * rings that it carries out with them. In the calice's radius, round the
 * polyp's middle. `crowns(e)` makes the crown at `e`, which the pose puts
 * in every polyp, so a frame of `extend` makes one crown and not a crown
 * a polyp (#240). By day the tentacles are a ring of stubs on the disc,
 * by night spread past the rim.
 */
function polypsFromAbove(
  polyps: readonly PolypPlace[],
  T: number,
): {
  tentacles: Element[];
  tips: Element[];
  discs: Element[];
  crowns: (e: number) => { crown: Element; knobs: Element; disc: Element };
} {
  const wr = GIRTH(SHAPED_AT);
  const capsule = (k: number): P.Path => {
    const L = REACH(SHAPED_AT) * k;
    return P.polyline(
      ccwOf(capsulePts([wr, 0], [wr + L, 0], wr, wr * 0.8, 4)),
      true,
    );
  };
  const shapes = {
    long: path(capsule(TENTACLE_K.long), { key: "shape" }),
    short: path(capsule(TENTACLE_K.short), { key: "shape" }),
  };
  const knob = path(P.polyline(ccwOf(ringAt([0, 0], 1, 8)), true), {
    key: "shape",
  });
  const ring = path(P.polyline(ccwOf(ringAt([0, 0], 1, 16)), true), {
    key: "shape",
  });
  const crowns = (e: number) => {
    const f = 0.85 * DISC(e);
    const w = GIRTH(e);
    const crownOf = (kind: "crown" | "knobs"): Element =>
      group(
        { key: kind },
        Array.from({ length: T }, (_, j) => {
          const k = j % 2 === 0 ? "long" : "short";
          const L = REACH(e) * TENTACLE_K[k];
          return group({ key: `t${j}`, rotate: ((j + 0.5) / T) * 360 }, [
            kind === "crown"
              ? group(
                  {
                    key: k,
                    at: [f - w, 0],
                    scale: [
                      (L + 1.8 * w) /
                        (REACH(SHAPED_AT) * TENTACLE_K[k] + 1.8 * wr),
                      w / wr,
                    ],
                  },
                  [shapes[k]],
                )
              : group({ key: k, at: [f + L, 0], scale: w * 1.15 }, [knob]),
          ]);
        }),
      );
    return {
      crown: crownOf("crown"),
      knobs: crownOf("knobs"),
      disc: group({ key: "disc", scale: DISC(e) }, [ring]),
    };
  };
  const at1 = crowns(1);
  const tentacles: Element[] = [];
  const tips: Element[] = [];
  const discs: Element[] = [];
  for (const [i, { c, r, n }] of polyps.entries()) {
    const turned = {
      key: `p${i}`,
      at: c,
      scale: r,
      rotate: (n * 180) / Math.PI,
    };
    tentacles.push(group(turned, [at1.crown]));
    tips.push(group(turned, [at1.knobs]));
    discs.push(group({ key: `p${i}`, at: c, scale: r }, [at1.disc]));
  }
  return { tentacles, tips, discs, crowns };
}

/** A close patch's shapes, in no paint: kept while it bleaches. */
interface CloseShapes {
  readonly clip: P.Path;
  readonly box: Vec[];
  readonly pores?: P.Path;
  readonly brain?: {
    readonly valleys: P.Path;
    readonly grooves: P.Path;
    readonly septa: P.Path;
    readonly mouths?: P.Path;
    readonly tentacles: Element[];
    readonly tips: Element[];
  };
  readonly lattice?: {
    readonly branchlets?: P.Path;
    readonly rims: P.Path;
    readonly calices: P.Path;
    readonly septa: P.Path;
    readonly columellae?: P.Path;
    readonly tentacles: Element[];
    readonly tips: Element[];
    readonly discs: Element[];
    readonly mouths: P.Path;
  };
  readonly anchors: Record<string, Vec>;
  readonly poseAt: (e: number) => Pose;
}

function closeDrawing(b: CoralBuild): Drawing {
  // Its shapes hold while it bleaches and its polyps come and go.
  const { clip, box, pores, brain, lattice, anchors, poseAt } = kept(
    JSON.stringify(["close", b.form, b.seed, b.polyps]),
    () => closeShapes(b),
  );
  const body = tissueOf(b, b.colors.body);
  const inner: Element[] = [filled(b)("coenosteum", clip, body)];
  if (pores !== undefined) {
    inner.push(
      path(pores, {
        key: "pores",
        fill: toned(body, -0.18),
        stroke: null,
        opacity: 0.7,
      }),
    );
  }
  if (brain !== undefined) {
    inner.push(
      path(brain.valleys, {
        key: "valleys",
        fill: tissueOf(b, b.colors.valley),
        stroke: null,
      }),
    );
    inner.push(
      path(brain.grooves, {
        key: "grooves",
        fill: toned(body, -0.12),
        stroke: null,
      }),
    );
    inner.push(
      path(brain.septa, {
        key: "septa",
        fill: mix(b.colors.skeleton, body, 0.62),
        stroke: null,
      }),
    );
    if (brain.mouths !== undefined) {
      inner.push(
        path(brain.mouths, {
          key: "mouths",
          fill: toned(tissueOf(b, b.colors.oral), -0.4),
          stroke: null,
        }),
      );
    }
    inner.push(
      group(
        {
          key: "tentacles",
          fill: tissueOf(b, b.colors.tentacle),
          stroke: null,
          opacity: 0.85,
        },
        brain.tentacles,
      ),
    );
    inner.push(
      group(
        {
          key: "tentacleTips",
          fill: mix(b.colors.tentacle, "#ffffff", 0.5),
          stroke: null,
        },
        brain.tips,
      ),
    );
  }
  if (lattice !== undefined) {
    if (lattice.branchlets !== undefined) {
      inner.push(
        path(lattice.branchlets, {
          key: "branchlets",
          fill: tonesOf(body).lit,
          stroke: null,
        }),
      );
    }
    inner.push(
      path(lattice.rims, {
        key: "corallites",
        fill: tonesOf(body).lit,
        stroke: null,
        opacity: 0.8,
      }),
    );
    inner.push(
      path(lattice.calices, {
        key: "calices",
        fill: toned(body, -0.12),
        stroke: null,
      }),
    );
    inner.push(
      path(lattice.septa, {
        key: "septa",
        fill: mix(b.colors.skeleton, body, 0.4),
        stroke: null,
      }),
    );
    if (lattice.columellae !== undefined) {
      inner.push(
        path(lattice.columellae, {
          key: "columella",
          fill: mix(b.colors.skeleton, body, 0.5),
          stroke: null,
        }),
      );
    }
    inner.push(
      group(
        {
          key: "tentacles",
          fill: tissueOf(b, b.colors.tentacle),
          stroke: null,
        },
        lattice.tentacles,
      ),
    );
    inner.push(
      group(
        {
          key: "tentacleTips",
          fill: mix(b.colors.tentacle, "#ffffff", 0.5),
          stroke: null,
        },
        lattice.tips,
      ),
    );
    inner.push(
      group(
        { key: "oralDiscs", fill: tissueOf(b, b.colors.oral), stroke: null },
        lattice.discs,
      ),
    );
    inner.push(
      path(lattice.mouths, {
        key: "mouths",
        fill: toned(tissueOf(b, b.colors.oral), -0.4),
        stroke: null,
      }),
    );
  }
  return {
    els: [group({ key: "magnified", clip }, inner)],
    pts: box,
    anchors,
    poseAt,
  };
}

function closeShapes(b: CoralBuild): CloseShapes {
  const mm = H / PATCH[b.form];
  const W = H;
  const Ht = W * 0.62;
  const box: Vec[] = [
    [-W / 2, 0],
    [W / 2, 0],
    [W / 2, Ht],
    [-W / 2, Ht],
  ];
  const clip = P.polyline(ccwOf(box), true);
  const outlines = outlinesWithin(-W / 2, 0, W / 2, Ht);
  const anchors: Record<string, Vec> = {};
  const out = {
    calices: [] as Vec[][],
    rims: [] as Vec[][],
    septa: [] as Vec[][],
    columellae: [] as Vec[][],
    mouths: [] as Vec[][],
    polyps: [] as PolypPlace[],
  };
  let poseAt: (e: number) => Pose = () => ({ swap: {}, set: {}, anchors: {} });
  let brain: CloseShapes["brain"];
  let lattice: CloseShapes["lattice"];
  const pores: Vec[][] = [];
  if (isPorous(b)) {
    // An acroporid's coenosteum is a porous mesh under its tissue.
    for (let i = 0; i < 900; i++) {
      const [u, v] = r2(i + 700);
      pores.push(
        ringAt([lerp(-W / 2, W / 2, u), lerp(0, Ht, v)], 0.06 * mm, 5),
      );
    }
  }
  const porous = pores.length > 0 ? outlines(pores) : undefined;
  if (b.form === "brain") {
    const lab = labyrinth(b.seed);
    const pitch = (b.polyps.valley + b.polyps.ridge) * mm;
    const { valleyFrom, grooveTo } = zonesOf(b);
    const cols = 200;
    const rows = Math.round((cols * Ht) / W);
    const mid = (x: number, y: number): number =>
      lab.middle(x / pitch, y / pitch);
    const grid = sampledPlane(cols, rows, W, Ht, (x, y) =>
      phaseAt(lab, x / pitch, y / pitch),
    );
    const valleys = contour(grid, (f) => f - valleyFrom);
    const grooves = contour(grid, (f) => grooveTo - f);
    // Septa run down each valley's walls, square to it, some fifteen to
    // a centimeter; mouths along its floor; tentacles out from its walls.
    const septa: Vec[][] = [];
    const mouths: Vec[][] = [];
    // Where each tentacle starts on a valley's wall, and its heading.
    const roots: { at: Vec; a: number }[] = [];
    const rnd = seeded(b.seed + 9);
    const step = (10 / 15) * mm;
    for (let y = step / 2; y < Ht; y += step) {
      for (let x = -W / 2 + step / 2; x < W / 2; x += step) {
        const px = x + (rnd() - 0.5) * step * 0.8;
        const py = y + (rnd() - 0.5) * step * 0.8;
        const f = phaseAt(lab, px / pitch, py / pitch);
        const e = 0.01;
        const gx = (mid(px + e, py) - mid(px - e, py)) / (2 * e);
        const gy = (mid(px, py + e) - mid(px, py - e)) / (2 * e);
        const g = Math.hypot(gx, gy);
        if (g < 1e-6) {
          continue;
        }
        // Toward the valley's floor.
        const ux = -gx / g;
        const uy = -gy / g;
        if (f > valleyFrom - 0.06 && f < 0.88) {
          const l = pitch * 0.09;
          const w = 0.06 * mm;
          septa.push(
            capsulePts(
              [px - ux * l, py - uy * l],
              [px + ux * l, py + uy * l],
              w,
              w * 0.6,
              2,
            ),
          );
          // Which walls carry tentacles holds however far they are out.
          if (f < valleyFrom + 0.12 && rnd() < 0.7) {
            roots.push({ at: [px, py], a: libm.atan2(uy, ux) });
          }
        } else if (f > 0.95 && rnd() < 0.12) {
          mouths.push(
            Array.from({ length: 10 }, (_, i): Vec => {
              const a = (i / 10) * TAU;
              return [
                px +
                  0.4 * mm * libm.cos(a) * -uy +
                  0.18 * mm * libm.sin(a) * ux,
                py + 0.4 * mm * libm.cos(a) * ux + 0.18 * mm * libm.sin(a) * uy,
              ];
            }),
          );
        }
      }
    }
    // Each tentacle a kept capsule that `extend` stretches out of its
    // wall, its knob a ring carried to its tip.
    const tw = 0.15 * mm;
    const reach = (e: number): number => b.polyps.valley * mm * 0.42 * e;
    const lr = reach(BRAIN_SHAPED_AT);
    const shape = P.polyline(
      ccwOf(capsulePts([tw, 0], [tw + lr, 0], tw, tw * 0.8, 3)),
      true,
    );
    const knob = path(P.polyline(ccwOf(ringAt([0, 0], tw * 1.2, 7)), true), {
      key: "shape",
    });
    const capsule = path(shape, { key: "shape" });
    // Every tentacle is the same one out of its own root, so a frame of
    // `extend` makes one tentacle and one knob for them all.
    const out = (e: number): { reach: Element; tipAt: Element } => {
      const l = reach(e);
      return {
        reach: group(
          {
            key: "reach",
            at: [-tw, 0],
            scale: [(l + 1.8 * tw) / (lr + 1.8 * tw), 1],
          },
          [capsule],
        ),
        tipAt: group({ key: "tipAt", at: [l, 0] }, [knob]),
      };
    };
    const at1 = out(1);
    const rooted = (kind: "reach" | "tipAt"): Element[] =>
      roots.map(({ at, a }, j) =>
        group({ key: `t${j}`, at, rotate: (a * 180) / Math.PI }, [at1[kind]]),
      );
    brain = {
      valleys: wound(valleys),
      grooves: wound(grooves),
      septa: outlines(septa),
      ...(mouths.length > 0 ? { mouths: outlines(mouths) } : {}),
      tentacles: rooted("reach"),
      tips: rooted("tipAt"),
    };
    anchors.valley = findIn(grid, (f) => f > 0.9, W, Ht, 0.3, 0.5);
    anchors.ridge = findIn(
      grid,
      (f) => f > grooveTo + 0.04 && f < valleyFrom - 0.06,
      W,
      Ht,
      -0.3,
      0.5,
    );
    anchors.groove = findIn(grid, (f) => f < grooveTo * 0.5, W, Ht, 0.1, 0.4);
    anchors.mouth = mouths.length > 0 ? centerOf(mouths[0]!) : anchors.valley;
    anchors.septum =
      septa.length > 0
        ? centerOf(septa[Math.floor(septa.length / 2)]!)
        : anchors.valley;
    anchors.polyp = anchors.mouth;
    const valley = anchors.valley;
    const third = roots[Math.floor(roots.length / 3)];
    poseAt = (e) => {
      const l = reach(e);
      return {
        swap: {
          ...out(e),
          ...(e > 0.05 ? {} : { tentacles: null }),
          ...(e > 0.2 ? {} : { tentacleTips: null }),
        },
        set: {},
        anchors: {
          tentacle:
            e > 0.05 && third !== undefined
              ? centerOf(
                  capsulePts(
                    third.at,
                    [
                      third.at[0] + l * libm.cos(third.a),
                      third.at[1] + l * libm.sin(third.a),
                    ],
                    tw,
                    tw * 0.8,
                    3,
                  ),
                )
              : valley,
        },
      };
    };
  } else {
    // Corallites on a jittered lattice, as far apart as the species'.
    const pitch = b.polyps.spacing * mm;
    const r =
      (b.polyps.corallite / 2) * mm * (b.form === "plate" ? 0.55 : 0.78);
    const rows = Math.ceil(Ht / (pitch * 0.866)) + 1;
    const cols = Math.ceil(W / pitch) + 1;
    let n = 0;
    const centers: Vec[] = [];
    for (let j = 0; j <= rows; j++) {
      for (let i = -cols; i <= cols; i++) {
        const [jx, jy] = r2(n++ + 900);
        const x = (i + (j % 2 === 0 ? 0 : 0.5) + (jx - 0.5) * 0.35) * pitch;
        const y = (j * 0.866 + (jy - 0.5) * 0.35) * pitch;
        if (x < -W / 2 - pitch || x > W / 2 + pitch || y > Ht + pitch) {
          continue;
        }
        centers.push([x, y]);
      }
    }
    let branchlets: P.Path | undefined;
    if (b.form === "plate") {
      // Each branchlet's end, its axial corallite in the middle and its
      // radial corallites round it in a rosette.
      const ends: Vec[][] = [];
      const R = (b.polyps.branchlet / 2) * mm;
      const bp = b.polyps.branchlet * 1.15 * mm;
      const bl: Vec[] = [];
      let m = 0;
      for (let j = 0; j * bp * 0.866 < Ht + bp; j++) {
        for (let x = -W / 2 - bp; x < W / 2 + bp; x += bp) {
          const [jx, jy] = r2(m++ + 1300);
          bl.push([
            x + (j % 2 === 0 ? 0 : bp / 2) + (jx - 0.5) * bp * 0.2,
            j * bp * 0.866 + (jy - 0.5) * bp * 0.2,
          ]);
        }
      }
      for (const [i, c] of bl.entries()) {
        ends.push(ringAt(c, R, 24));
        polypFromAbove(b, c, (b.polyps.corallite / 2) * mm * 0.7, i * 0.7, out);
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU + i;
          polypFromAbove(
            b,
            [c[0] + R * 0.68 * libm.cos(a), c[1] + R * 0.68 * libm.sin(a)],
            (b.polyps.corallite / 2) * mm * 0.38,
            i + k,
            out,
          );
        }
      }
      branchlets = outlines(ends);
      anchors.branchlet = bl.reduce((best, c) =>
        Math.hypot(c[0] + 0.3, c[1] - Ht / 2) <
        Math.hypot(best[0] + 0.3, best[1] - Ht / 2)
          ? c
          : best,
      );
    } else {
      centers.forEach((c, i) => polypFromAbove(b, c, r, i * 0.9, out));
    }
    // Only the polyps whose tentacles reach into the patch.
    const shown = out.polyps.filter(
      ({ c, r }) =>
        Math.abs(c[0]) < W / 2 + 2.3 * r &&
        c[1] > -2.3 * r &&
        c[1] < Ht + 2.3 * r,
    );
    const crowns = polypsFromAbove(shown, b.polyps.tentacles);
    lattice = {
      ...(branchlets === undefined ? {} : { branchlets }),
      rims: outlines(out.rims),
      calices: outlines(out.calices),
      septa: outlines(out.septa),
      ...(out.columellae.length > 0
        ? { columellae: outlines(out.columellae) }
        : {}),
      tentacles: crowns.tentacles,
      tips: crowns.tips,
      discs: crowns.discs,
      mouths: outlines(out.mouths),
    };
    const mid = out.calices.findIndex((p) => {
      const c = centerOf(p);
      return Math.abs(c[0] + 0.25) < pitch && Math.abs(c[1] - Ht / 2) < pitch;
    });
    const at = (list: Vec[][], i: number): Vec =>
      centerOf(list[Math.max(0, i)]!);
    const calice = at(out.calices, mid);
    anchors.corallite = calice;
    anchors.mouth = calice;
    anchors.polyp = calice;
    anchors.septum = [calice[0] + r * 1.1, calice[1]];
    poseAt = (e) => {
      const { crown, knobs, disc } = crowns.crowns(e);
      return {
        swap: {
          crown,
          knobs,
          disc,
          ...(e > 0.2 ? {} : { tentacleTips: null }),
        },
        set: {
          tentacles: { opacity: lerp(0.55, 0.85, e) },
          oralDiscs: { opacity: lerp(0.5, 0.85, e) },
        },
        anchors: {
          tentacle: [calice[0] - r * lerp(0.9, 1.6, e), calice[1] + r * 0.4],
        },
      };
    };
    if (b.polyps.columella) {
      anchors.columella = calice;
    }
  }
  anchors.coenosteum = [W * 0.42, Ht * 0.08];
  anchors.colony = [0, Ht / 2];
  anchors.magnified = [0, Ht / 2];
  return {
    clip,
    box,
    ...(porous === undefined ? {} : { pores: porous }),
    ...(brain === undefined ? {} : { brain }),
    ...(lattice === undefined ? {} : { lattice }),
    anchors,
    poseAt,
  };
}

/** A field sampled over a plane, for its contours. */
interface PlaneGrid {
  readonly cols: number;
  readonly rows: number;
  readonly w: number;
  readonly h: number;
  readonly f: Float64Array;
}

function sampledPlane(
  cols: number,
  rows: number,
  w: number,
  h: number,
  f: (x: number, y: number) => number,
): PlaneGrid {
  const out = new Float64Array((cols + 1) * (rows + 1));
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      out[j * (cols + 1) + i] = f(-w / 2 + (i / cols) * w, (j / rows) * h);
    }
  }
  return { cols, rows, w, h, f: out };
}

/**
 * Where a field over a plane is positive, as closed outlines cut where
 * the plane ends (`contourLoops`), counterclockwise round what is inside.
 */
function contour(g: PlaneGrid, field: (f: number) => number): Vec[][] {
  const { cols, rows, w, h } = g;
  return contourLoops(cols, rows, (i, j) =>
    field(g.f[j * (cols + 1) + i]!),
  ).map((l) =>
    l.map(([i, j]): Vec => [-w / 2 + (i / cols) * w, (j / rows) * h]),
  );
}

/** Outlines as they wind: a hole stays a hole. */
const wound = (loops: readonly Vec[][]): P.Path =>
  loops.flatMap((l) => P.polyline(l, true));

function findIn(
  g: PlaneGrid,
  ok: (f: number) => boolean,
  w: number,
  h: number,
  x0: number,
  y0: number,
): Vec {
  let best: Vec = [x0 * (w / 2), y0 * h];
  let bestD = Infinity;
  for (let j = 0; j <= g.rows; j++) {
    for (let i = 0; i <= g.cols; i++) {
      if (!ok(g.f[j * (g.cols + 1) + i]!)) {
        continue;
      }
      const p: Vec = [-w / 2 + (i / g.cols) * w, (j / g.rows) * h];
      const d = Math.hypot(p[0] - x0 * (w / 2), p[1] - y0 * h);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  return best;
}

// ----- Section: one polyp in its corallite -------------------------------------------

/** Lines offset from a polyline by `d` to its left. */
function offset(line: readonly Vec[], d: number): Vec[] {
  const n = line.length - 1;
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    return [p[0] - ((c[1] - a[1]) / l) * d, p[1] + ((c[0] - a[0]) / l) * d];
  });
}

/**
 * How far an outline drawn again every frame may stray from the one it
 * stands for, in a cut's units (a corallite is 0.8 across): a point is
 * left out where the line between its neighbors passes this close, a
 * fifth of a pixel with the cut a thousand pixels wide.
 */
const FINE = 0.0004;

/** A closed outline without the points it can do without, within `tol` (Douglas-Peucker). */
function fewer(pts: readonly Vec[], tol: number): Vec[] {
  if (tol <= 0 || pts.length < 4) {
    return [...pts];
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const runs: [number, number][] = [[0, pts.length - 1]];
  while (runs.length > 0) {
    const [i, j] = runs.pop()!;
    const a = pts[i]!;
    const dx = pts[j]![0] - a[0];
    const dy = pts[j]![1] - a[1];
    const l2 = dx * dx + dy * dy;
    let far = -1;
    let worst = tol;
    for (let k = i + 1; k < j; k++) {
      const p = pts[k]!;
      const t =
        l2 > 0 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2) : 0;
      const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
      if (d > worst) {
        worst = d;
        far = k;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      runs.push([i, far], [far, j]);
    }
  }
  return pts.filter((_, k) => keep[k] === 1);
}

/** The band between two offsets of a line, `a` and `b` to its left. */
const between = (line: readonly Vec[], a: number, b: number): Vec[] => [
  ...offset(line, a),
  ...offset(line, b).toReversed(),
];

/** How long a line is. */
const lengthOf = (line: readonly Vec[]): number =>
  line.reduce(
    (d, p, i) =>
      i === 0
        ? 0
        : d + Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]),
    0,
  );

/** A polyline through points, smoothed and evenly resampled `n` times. */
function smoothLine(knots: readonly Vec[], n: number): Vec[] {
  const m = meridianThrough(knots);
  return Array.from({ length: n + 1 }, (_, i) => m(i / n));
}

/**
 * A polyp cut down its middle, drawn with it all the way out, and posed
 * at any extension by `poseAt`.
 */
function sectionDrawing(b: CoralBuild): Drawing {
  const bleach = b.state.bleach;
  // The corallite is 0.8 across, the cut wide enough to reach halfway
  // to its neighbors either side.
  const D = 0.8;
  const mm = D / b.polyps.corallite;
  const R = D / 2;
  const ys = 0.85;
  const depth = b.form === "brain" ? 0.32 : 0.36;
  const porous = isPorous(b);
  const brain = b.form === "brain";
  const pitch = brain
    ? (b.polyps.valley + b.polyps.ridge) * mm
    : Math.max(D * 1.3, b.polyps.spacing * mm);
  const X = Math.max(R * 1.55, Math.min(pitch * 0.62, R * 2.6));
  const outlines = outlinesWithin(-X, 0, X, Infinity);
  const wall = Math.max(0.035, 0.3 * mm);
  // The skeleton's top, across: the coenosteum, each corallite's rim
  // standing a little proud, its calice cupped down to the columella.
  const cup = (x: number, c: number): number => {
    const t = Math.abs(x - c) / R;
    if (t >= 1.35) {
      return 0;
    }
    if (t >= 1) {
      return 0.05 * libm.sin(((1.35 - t) / 0.35) * Math.PI * 0.5);
    }
    const floor = -depth * libm.pow(1 - t * t, 0.7);
    const col = b.polyps.columella
      ? 0.15 * depth * libm.exp(-libm.pow(t / 0.18, 2))
      : 0;
    return 0.05 * smoothstep(clamp((t - 0.75) / 0.25)) + floor + col;
  };
  const centers = [-pitch, 0, pitch];
  const skel = (x: number): number => {
    let y = ys;
    for (const c of centers) {
      y += cup(x, c);
    }
    if (brain) {
      // The groove along each ridge, midway between valleys.
      for (const c of [-pitch / 2, pitch / 2]) {
        const g = Math.max(0.02, (b.polyps.groove / 2) * mm);
        y -= 0.06 * libm.exp(-libm.pow((x - c) / g, 2));
      }
    }
    return y;
  };
  const N = 200;
  const S: Vec[] = Array.from({ length: N + 1 }, (_, i): Vec => {
    const x = -X - 0.05 + (i / N) * (2 * X + 0.1);
    return [x, skel(x)];
  });
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const skeleton = b.colors.skeleton;
  const paint = filled(b);
  // The skeleton, with its septa standing behind the cut in the calice.
  const block: Vec[] = [[-X - 0.05, 0], [X + 0.05, 0], ...S.toReversed()];
  const skelEls: Element[] = [
    paint("skin", P.polyline(ccwOf(block), true), skeleton),
  ];
  const septa: Vec[][] = [];
  for (const c of centers) {
    for (const f of [-0.75, -0.45, -0.18, 0.18, 0.45, 0.75]) {
      const x = c + f * R;
      septa.push(
        capsulePts(
          [x, skel(x) + 0.004],
          [
            c + f * R * 0.35,
            ys - depth * 0.9 + (b.polyps.columella ? depth * 0.12 : 0),
          ],
          0.012,
          0.01,
          2,
        ),
      );
    }
  }
  const thecae: Vec[][] = [];
  for (const c of centers) {
    for (const s of [-1, 1]) {
      const x = c + s * (R + wall / 2);
      thecae.push([
        [x - wall / 2, 0],
        [x + wall / 2, 0],
        [x + wall / 2, skel(x + wall / 2) - 0.004],
        [x - wall / 2, skel(x - wall / 2) - 0.004],
      ]);
    }
  }
  const floors: P.Path[] = [];
  const pores: Vec[][] = [];
  if (porous) {
    const rnd = seeded(b.seed + 17);
    for (let i = 0; i < 220; i++) {
      const x = lerp(-X, X, rnd());
      const y = lerp(0.03, ys - 0.02, rnd());
      if (y > skel(x) - 0.03) {
        continue;
      }
      const r = 0.012 + 0.012 * rnd();
      pores.push(
        ringAt([x, y], r, 6).map(([px, py]): Vec => [px, lerp(y, py, 0.7)]),
      );
    }
  } else {
    // Dissepiments: thin floors the polyp laid down as it rose.
    for (const c of centers) {
      for (let y = ys - depth - 0.06; y > 0.04; y -= 0.075) {
        const xs = Array.from({ length: 9 }, (_, i): Vec => [
          c - R * 0.92 + (i / 8) * R * 1.84,
          y + 0.025 * libm.sin((i / 8) * Math.PI),
        ]);
        for (const run of clipPolyline(xs, {
          u0: -X,
          u1: X,
          v0: 0,
          v1: Infinity,
        })) {
          floors.push(P.smooth(run));
        }
      }
      for (const s of [-1, 1]) {
        for (let y = ys - 0.08; y > 0.04; y -= 0.09) {
          const x0 = c + s * (R + wall);
          const x1 = c + s * (pitch / 2);
          const run = Array.from({ length: 5 }, (_, i): Vec => [
            lerp(x0, x1, i / 4),
            y + 0.015 * libm.sin((i / 4) * Math.PI),
          ]);
          for (const part of clipPolyline(run, {
            u0: -X,
            u1: X,
            v0: 0,
            v1: Infinity,
          })) {
            floors.push(P.smooth(part));
          }
        }
      }
    }
  }
  skelEls.push(
    path(outlines(septa), {
      key: "septa",
      fill: toned(skeleton, -0.12),
      stroke: null,
    }),
  );
  skelEls.push(
    path(outlines(thecae), {
      key: "theca",
      fill: toned(skeleton, -0.1),
      stroke: null,
    }),
  );
  if (floors.length > 0) {
    skelEls.push(
      path(floors.flat(), {
        key: "dissepiments",
        fill: null,
        stroke: toned(skeleton, -0.25),
        width: 0.006,
      }),
    );
  }
  if (pores.length > 0) {
    skelEls.push(
      path(outlines(pores), {
        key: "pores",
        fill: toned(skeleton, -0.18),
        stroke: null,
      }),
    );
  }
  if (b.polyps.columella) {
    const col: Vec[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * (i / 12);
      col.push([
        0.1 * R * libm.cos(a),
        ys - depth * 0.85 + 0.12 * depth * libm.sin(a),
      ]);
    }
    col.push([-0.1 * R, 0], [0.1 * R, 0]);
    skelEls.push(
      path(outlines([col]), {
        key: "columella",
        fill: toned(skeleton, -0.08),
        stroke: null,
      }),
    );
    anchors.columella = [0, ys - depth * 0.85];
  }
  els.push(group({ key: "skeleton" }, skelEls));
  // The tissue over it. Next to the skeleton, the calicodermis, mesoglea
  // and gastrodermis; then the cavity; then gastrodermis, mesoglea and
  // epidermis outermost. In the polyp the cavity rises up its column
  // and out along its tentacles.
  const te = 0.022;
  const tm = 0.008;
  const tg = 0.03;
  const tc = 0.012;
  const ta = tc + tm + tg * 0.7;
  const gap = 0.035;
  const algae = tissueOf(b, b.colors.algae);
  const epi = mix(b.colors.tentacle, "#ffffff", 0.35);
  const meso = mix("#e9eef5", b.colors.tentacle, 0.15);
  const gastro = mix(tissueOf(b, b.colors.body), "#ffffff", 0.45);
  const cavity = mix("#d9ebf2", "#ffffff", 0.3);
  const aboral: Element[] = [
    path(outlines([between(S, 0, tc)]), {
      key: "calicodermis",
      fill: toned(epi, -0.1),
      stroke: null,
    }),
    path(outlines([between(S, tc, tc + tm)]), {
      key: "mesoglea",
      fill: meso,
      stroke: null,
    }),
    path(outlines([between(S, tc + tm, ta)]), {
      key: "gastrodermis",
      fill: gastro,
      stroke: null,
    }),
  ];
  // The oral layer: over the coenosteum, up the polyp's column, over its
  // oral disc and down its pharynx. The coenosarc holds still while the
  // polyp comes out of its calice; the polyp bends as it does, its
  // column standing up out of a fold and its tentacles curling, so it is
  // drawn again at each extension, with only the corners its outline
  // needs, while its disc, mouth and pharynx are kept shapes that
  // extension moves (#240).
  const thick = te + tm + tg;
  const mouthR = 0.07;
  const coenY = (x: number): number => skel(x) + ta + gap + thick;
  const coenKnots = (s: -1 | 1): Vec[] =>
    Array.from({ length: 24 }, (_, i): Vec => {
      const x = s * lerp(X + 0.06, R * 1.12, i / 23);
      return [x, coenY(x)];
    });
  // The coenosarc ends at the third knot from the column, on its gentle
  // slope, where the polyp's own drawing takes over.
  const JOIN = 21;
  /** One side's oral layer through its knots, the left from the edge in, at extension `ext`. */
  const sideAt = (s: -1 | 1, ext: number): Vec[] => {
    const colH = lerp(0.06, 0.48, ext);
    const discY = ys + 0.05 + colH;
    const colX = R * lerp(0.92, 0.8, ext);
    return smoothLine(
      [
        ...coenKnots(s),
        [s * colX * 1.04, ys + 0.06 + colH * 0.3],
        [s * colX, discY - 0.06],
        [s * colX * 0.9, discY],
        [s * mouthR * 1.6, discY + 0.005],
        [s * mouthR, discY - 0.02],
        [s * mouthR * 0.9, discY - lerp(0.12, 0.3, ext)],
      ],
      110,
    );
  };
  const zooKept: Vec[][] = [];
  const keep = 1 - 0.92 * bleach;
  // Zooxanthellae through a band of a line's tissue, `every` apart on
  // average, each run of the line its own draw of `rnd` so a dot keeps
  // its place on the run as the line moves.
  const sprinkle = (
    line: readonly Vec[],
    d0: number,
    d1: number,
    every: number,
    seed: number,
    into: Vec[][],
  ): void => {
    for (let i = 1; i < line.length; i++) {
      const rnd = seeded(seed + i * 7919);
      const a = line[i - 1]!;
      const c = line[i]!;
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const n = Math.max(0, Math.round(l / every + rnd() - 0.5));
      for (let k = 0; k < n; k++) {
        const t = rnd();
        const dd = lerp(d0, d1, 0.2 + 0.6 * rnd());
        if (rnd() >= keep) {
          continue;
        }
        const nx = -(c[1] - a[1]) / (l || 1);
        const ny = (c[0] - a[0]) / (l || 1);
        into.push(
          ringAt(
            [lerp(a[0], c[0], t) + nx * dd, lerp(a[1], c[1], t) + ny * dd],
            0.0075,
            6,
          ),
        );
      }
    }
  };
  const layers = (seg: readonly Vec[], fine = 0): Element[] =>
    (
      [
        ["epidermis", 0, -te, epi],
        ["mesoglea", -te, -te - tm, meso],
        ["gastrodermis", -te - tm, -thick, gastro],
      ] as const
    ).map(([key, a, c, fill]) =>
      path(outlines([fewer(between(seg, a, c), fine)]), {
        key,
        fill,
        stroke: null,
      }),
    );
  /** How far along a side's coenosarc it gives way to the polyp. */
  const joinAt = ((): number => {
    const k = coenKnots(-1);
    let d = 0;
    for (let i = 1; i <= JOIN; i++) {
      d += Math.hypot(k[i]![0] - k[i - 1]![0], k[i]![1] - k[i - 1]![1]);
    }
    return d;
  })();
  // Each side run so its outside lies to its left: the left from the
  // edge in, the right from the pharynx out. The coenosarc as the side
  // runs with the polyp all the way out, to the join.
  const out = sideAt(-1, 1);
  const coenLeft = [
    ...out.slice(0, Math.floor(joinAt / (lengthOf(out) / 110)) + 1),
    coenKnots(-1)[JOIN]!,
  ];
  const coenLines = [
    coenLeft,
    coenLeft.map(([x, y]): Vec => [-x, y]).toReversed(),
  ];
  const coenEls = coenLines.map((line, i) =>
    group({ key: `s${i}` }, layers(line)),
  );
  coenLines.forEach((line, i) =>
    sprinkle(line, -te - tm, -thick, 0.022, b.seed + 29 + i * 101, zooKept),
  );
  sprinkle(S, tc + tm, ta, 0.06, b.seed + 31, zooKept);
  const floor = offset(S, ta - 0.002);
  const unit = (pts: Vec[]): P.Path => P.polyline(ccwOf(pts), true);
  const discShape = path(
    unit([
      [-1, -0.004],
      [1, -0.004],
      [1, 0.012],
      [-1, 0.012],
    ]),
    {
      key: "shape",
      fill: tissueOf(b, b.colors.oral),
      stroke: null,
      opacity: 0.55,
    },
  );
  const mouthShape = path(
    unit(
      ringAt([0, 0.002], mouthR * 0.9, 12).map(([x, y]): Vec => [x, y * 0.35]),
    ),
    {
      key: "shape",
      fill: toned(tissueOf(b, b.colors.oral), -0.35),
      stroke: null,
    },
  );
  // The pharynx from 0.02 under the disc down, a unit deep.
  const pharynxShape = path(
    unit([
      [-mouthR, 0],
      [-mouthR * 0.9, -1],
      [mouthR * 0.9, -1],
      [mouthR, 0],
    ]),
    { key: "shape", fill: mix(cavity, gastro, 0.35), stroke: null },
  );
  /** The polyp at extension `ext`. */
  const polypAt = (ext: number) => {
    const colH = lerp(0.06, 0.48, ext);
    const discY = ys + 0.05 + colH;
    const pharynx = lerp(0.12, 0.3, ext);
    const colX = R * lerp(0.92, 0.8, ext);
    const left = sideAt(-1, ext);
    const right = sideAt(1, ext).toReversed();
    // Where along each the coenosarc gives way: the last point before
    // its join, so the two overlap.
    const k = Math.floor(joinAt / (lengthOf(left) / 110));
    const cols = [left.slice(k), right.slice(0, right.length - k)];
    const zoo: Vec[][] = [];
    cols.forEach((line, i) =>
      // The column's runs, counted from its tip, keep their dots.
      sprinkle(
        i === 0 ? line.toReversed() : line,
        i === 0 ? te + tm : -te - tm,
        i === 0 ? thick : -thick,
        0.022,
        b.seed + 37 + i * 101,
        zoo,
      ),
    );
    // The coenosarc's last stretch up to the column, and the column,
    // overlapping by a point at the fold between them, as the coenosarc
    // and the polyp always met.
    const fold = [
      left.findIndex((p) => Math.abs(p[0]) < R * 1.12),
      right.findIndex((p) => Math.abs(p[0]) > R * 1.12),
    ] as const;
    const polypEls = [
      group({ key: "c0" }, layers(left.slice(k, fold[0] + 1), FINE)),
      group(
        { key: "c1" },
        layers(right.slice(fold[1] - 1, right.length - k), FINE),
      ),
      group({ key: "s0" }, layers(left.slice(fold[0] - 1), FINE)),
      group({ key: "s1" }, layers(right.slice(0, fold[1] + 1), FINE)),
    ];
    // The cavity, between the two layers everywhere.
    const cavityOutline: Vec[] = [
      ...offset(left, -thick + 0.002),
      ...offset(right, -thick + 0.002),
      ...floor.toReversed(),
    ];
    // Mesenteries: sheets from the column wall to the pharynx, hanging
    // behind the cut, their free edges thick with filaments down into the
    // calice.
    const mesenteries: Vec[][] = [];
    const filaments: P.Path[] = [];
    for (const s of [-1, 1] as const) {
      const top0: Vec = [s * colX * 0.92, discY - thick];
      const top1: Vec = [s * mouthR * 1.3, discY - thick];
      const bot: Vec = [s * mouthR * 1.2, discY - pharynx];
      const free: Vec[] = Array.from({ length: 16 }, (_, i): Vec => {
        const t = i / 15;
        return [
          s * lerp(mouthR * 1.4, colX * 0.55, libm.sin(t * Math.PI * 0.5)),
          lerp(discY - pharynx, ys - depth * 0.6, t),
        ];
      });
      mesenteries.push(
        ccwOf([top0, top1, bot, ...free, [s * R * 0.95, ys - depth * 0.3]]),
      );
      const wig: Vec[] = free.flatMap((p, i) => {
        if (i === free.length - 1) {
          return [p];
        }
        const q = free[i + 1]!;
        return [
          p,
          [
            (p[0] + q[0]) / 2 + s * 0.018 * (i % 2 === 0 ? 1 : -1),
            (p[1] + q[1]) / 2,
          ] as Vec,
        ];
      });
      filaments.push(P.smooth(wig));
    }
    // Tentacles round the oral disc's edge: one each side in the cut,
    // hollow, the rest behind it.
    const cut: Vec[][] = [];
    const cutGastro: Vec[][] = [];
    const cutCavity: Vec[][] = [];
    const knobs: Vec[][] = [];
    const behind: Vec[][] = [];
    const len = lerp(0.07, 0.4, ext);
    const tw = lerp(0.05, 0.042, ext);
    const tentacle = (base: Vec, a: number, l: number, s: number): Vec[] =>
      Array.from({ length: 10 }, (_, i): Vec => {
        const t = i / 9;
        const curl = s * 0.3 * t * t * ext;
        return [
          base[0] + libm.cos(a - curl) * l * t,
          base[1] + libm.sin(a - curl) * l * t,
        ];
      });
    for (const s of [-1, 1] as const) {
      // Behind: fanned between upright and the cut's own.
      for (const [j, f] of [0.15, 0.4, 0.68].entries()) {
        const base: Vec = [s * colX * lerp(0.35, 0.8, f), discY + 0.006];
        const a = Math.PI / 2 - s * lerp(0.15, 1.2, f) * lerp(1.9, 1, ext);
        const line = tentacle(
          base,
          a,
          len * lerp(0.75, 0.95, (j % 2) * 0.5 + f * 0.5),
          s,
        );
        behind.push([
          ...offset(line, tw * 0.42),
          ...offset(line, -tw * 0.42).toReversed(),
        ]);
        if (ext > 0.15) {
          knobs.push(ringAt(line.at(-1)!, tw * 0.55, 10));
        }
      }
      const base: Vec = [s * colX * 0.88, discY + 0.005];
      const a = Math.PI / 2 - s * 1.35 * lerp(1.6, 1, ext);
      const line = tentacle(base, a, len, s);
      cut.push([
        ...offset(line, tw / 2),
        ...offset(line, -tw / 2).toReversed(),
      ]);
      cutGastro.push(between(line, tw / 2 - te * 0.8, -(tw / 2 - te * 0.8)));
      cutCavity.push(between(line.slice(0, -1), tw * 0.15, -tw * 0.15));
      sprinkle(
        line.slice(0, -1),
        tw / 2 - te,
        tw * 0.18,
        0.03,
        b.seed + 41 + (s + 1) * 101,
        zoo,
      );
      if (ext > 0.15) {
        knobs.push(ringAt(line.at(-1)!, tw * 0.62, 10));
      }
    }
    const tentEls: Element[] = [
      path(outlines(behind.map((p) => fewer(p, FINE))), {
        key: "behind",
        fill: toned(epi, -0.06),
        stroke: null,
      }),
      path(outlines(cut.map((p) => fewer(p, FINE))), {
        key: "epidermis",
        fill: epi,
        stroke: null,
      }),
      path(outlines(cutGastro.map((p) => fewer(p, FINE))), {
        key: "gastrodermis",
        fill: gastro,
        stroke: null,
      }),
      path(outlines(cutCavity.map((p) => fewer(p, FINE))), {
        key: "cavity",
        fill: cavity,
        stroke: null,
      }),
    ];
    if (knobs.length > 0) {
      tentEls.push(
        path(outlines(knobs), {
          key: "nematocysts",
          fill: mix(epi, "#ffffff", 0.4),
          stroke: null,
        }),
      );
    }
    const top = Math.max(discY + len + 0.06, coenY(X) + 0.1);
    const box: Vec[] = [
      [-X, 0],
      [X, 0],
      [X, top],
      [-X, top],
    ];
    const swap: Record<string, Element> = {
      "cut/tentacles": group({ key: "tentacles" }, tentEls),
      "cut/cavity": path(outlines([fewer(ccwOf(cavityOutline), FINE)]), {
        key: "cavity",
        fill: cavity,
        stroke: null,
      }),
      "cut/mesenteries": path(outlines(mesenteries), {
        key: "mesenteries",
        fill: mix(gastro, cavity, 0.45),
        stroke: null,
        opacity: 0.9,
      }),
      "cut/filaments": path(filaments.flat(), {
        key: "filaments",
        fill: null,
        stroke: toned(gastro, -0.22),
        width: 0.016,
        cap: "round",
      }),
      "cut/polyp": group({ key: "polyp" }, polypEls),
      "cut/pharynx": group(
        { key: "pharynx", at: [0, discY - 0.02], scale: [1, pharynx - 0.02] },
        [pharynxShape],
      ),
      "cut/mouth": group({ key: "mouth", at: [0, discY] }, [mouthShape]),
      "cut/oralDisc": group(
        { key: "oralDisc", at: [0, discY], scale: [colX * 0.9, 1] },
        [discShape],
      ),
      "zooxanthellae/polyp": path(outlines(zoo), {
        key: "polyp",
        fill: algae,
        stroke: null,
      }),
    };
    const anchors: Record<string, Vec> = {
      tentacle: [colX * 0.88 + len * 0.3, discY + len * 0.5],
      mouth: [0, discY],
      oralDisc: [-colX * 0.6, discY],
      pharynx: [mouthR * 0.9, discY - pharynx * 0.6],
      mesentery: [-colX * 0.55, discY - pharynx * 0.8],
      epidermis: [-colX - 0.01, ys + colH * 0.55],
      mesoglea: [-colX + te + 0.005, ys + colH * 0.4],
      gastrodermis: [colX - te - tm - 0.012, ys + colH * 0.45],
      polyp: [0, discY - 0.1],
      filament: [colX * 0.45, ys - depth * 0.4],
    };
    return { swap, box, anchors };
  };
  const at1 = polypAt(1);
  const inner: Element[] = [
    group({ key: "skeleton" }, skelEls),
    at1.swap["cut/tentacles"]!,
    group({ key: "aboral" }, aboral),
    at1.swap["cut/cavity"]!,
    at1.swap["cut/mesenteries"]!,
    at1.swap["cut/filaments"]!,
    group({ key: "coenosarc" }, coenEls),
    at1.swap["cut/polyp"]!,
    at1.swap["cut/pharynx"]!,
    at1.swap["cut/mouth"]!,
    at1.swap["cut/oralDisc"]!,
    group({ key: "zooxanthellae", fill: algae, stroke: null }, [
      path(outlines(zooKept), { key: "tissue" }),
      at1.swap["zooxanthellae/polyp"]!,
    ]),
  ];
  anchors.cavity = [-R * 0.2, ys - depth * 0.55];
  anchors.zooxanthellae =
    zooKept.length > 0
      ? centerOf(zooKept[Math.floor(zooKept.length / 3)]!)
      : [-R * 1.3, coenY(-R * 1.3) - te - tm - tg / 2];
  anchors.calicodermis = [-R * 1.2, skel(-R * 1.2) + tc / 2];
  anchors.skeleton = [R * 1.3, ys * 0.45];
  anchors.septum = [R * 0.5, ys - depth * 0.45];
  anchors.theca = [-(R + wall / 2), ys * 0.55];
  anchors.coenosarc = [-(R * 1.25 + X) / 2, coenY(-(R * 1.25 + X) / 2)];
  anchors.calice = [R * 0.3, ys - depth * 0.7];
  if (!porous) {
    anchors.dissepiment = [-R * 0.4, ys - depth - 0.1];
  }
  anchors.colony = anchors.skeleton;
  const clipOf = (box: Vec[]): P.Path => P.polyline(ccwOf(box), true);
  return {
    els: [group({ key: "cut", clip: clipOf(at1.box) }, inner)],
    pts: at1.box,
    anchors: { ...anchors, ...at1.anchors },
    poseAt: (e) => {
      const at = polypAt(e);
      return {
        swap: at.swap,
        set: { cut: { clip: clipOf(at.box) } },
        anchors: at.anchors,
        pts: at.box,
      };
    },
  };
}

// ----- Drawing ----------------------------------------------------------------------------

const DRAWINGS = new Map<string, Drawing>();

/** The rig each kept polyp's elements were drawn from, to pose them by. */
const RIGS = new WeakMap<readonly Element[], Drawing>();

/**
 * A coral's points to the whole of bleach. Off a point, its tissue is
 * at most 0.88 / 80 of the way off toward its skeleton's color, about
 * 2/255 from a deep brown to white; a cut polyp's algae, a fortieth.
 */
const BLEACH_PER = 40;

/** A coral built with its polyps out, kept at points of bleach: a colony whole, a polyp close or cut as the rig it is posed from. */
function bleachedAt(
  b: CoralBuild,
  colony: boolean,
): Pointed<readonly Element[]> {
  const held = b.state.bleach;
  const at = (k: number): CoralBuild => ({
    ...b,
    state: { ...b.state, bleach: k / BLEACH_PER },
  });
  return {
    draw: ([k]) => {
      if (colony) {
        return drawCoral(at(k!));
      }
      const d = drawingOf(at(k!));
      RIGS.set(d.els, d);
      return d.els;
    },
    elements: (els) => els,
    steps: (range) => {
      const [a, z] = range("bleach") ?? [held, held];
      return pointsAcross([driveSteps(clamp(a), clamp(z), BLEACH_PER)]);
    },
  };
}

/**
 * A colony's polyps: a ring round each corallite, its tentacles. `reach`
 * is its width and `opacity` theirs, at full extension, where the ring
 * all but closes over the corallite's middle, its mouth; `polypsOut`
 * narrows and fades them with `extend`, so the rest of the drawing holds
 * while the polyps come out. A ring never passes its own middle, where a
 * stroke turns inside out.
 */
function polypRings(
  rims: P.Path,
  color: string,
  reach: number,
  opacity: number,
): Element {
  return path(rims, {
    key: "polyps",
    fill: null,
    stroke: color,
    width: reach,
    join: "round",
    opacity,
  });
}

/**
 * A colony's drawing with its polyps out as far as `extend` says: each
 * "polyps" mark, drawn at full extension, narrowed and faded, and gone
 * when they are in. The rest is the same drawing, element for element,
 * so a colony whose polyps come and go is drawn once (#240).
 */
function polypsOut(els: readonly Element[], extend: number): Element[] {
  const out: Element[] = [];
  for (const e of els) {
    if (e.key === "polyps" && e.kind === "path") {
      if (extend > 0) {
        out.push(
          madeBy(
            {
              ...e,
              opacity: (e.opacity ?? 1) * clamp(extend * 1.5),
              ...(e.width === undefined ? {} : { width: e.width * extend }),
            },
            makerOf(e) ?? "path",
          ),
        );
      }
    } else if (e.kind === "group") {
      const children = polypsOut(e.children, extend);
      out.push(
        children.length === e.children.length &&
          children.every((c, i) => c === e.children[i])
          ? e
          : madeBy({ ...e, children }, makerOf(e) ?? "group"),
      );
    } else {
      out.push(e);
    }
  }
  return out;
}

/** Whether a build is a colony, whose polyps alone move with extend. */
function isColony(b: Pick<CoralBuild, "section" | "view">): boolean {
  return b.section === "none" && b.view !== "close";
}

function drawingOf(b: CoralBuild): Drawing {
  if (b.state.extend !== 1) {
    const d = drawingOf({ ...b, state: { ...b.state, extend: 1 } });
    return isColony(b)
      ? { ...d, els: polypsOut(d.els, b.state.extend) }
      : posedDrawing(d, b.state.extend);
  }
  const { turn: _t, facing: _f, ...rest } = b;
  const key = JSON.stringify(rest);
  const hit = DRAWINGS.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const d =
    b.section === "polyp"
      ? posedDrawing(sectionDrawing(b), 1)
      : b.view === "close"
        ? posedDrawing(closeDrawing(b), 1)
        : b.form === "branching"
          ? branchingDrawing(b)
          : b.form === "plate"
            ? plateDrawing(b)
            : domeDrawing(b);
  if (DRAWINGS.size > 48) {
    DRAWINGS.clear();
  }
  DRAWINGS.set(key, d);
  return d;
}

function turnedX(turnNow: NonNullable<CoralBuild["turn"]>, x: number): number {
  const { squash, about, shift } = turnNow;
  return about + squash * (x + shift - about);
}

function placed(b: CoralBuild, p: Vec): Vec {
  const x = b.facing === "left" ? -p[0] : p[0];
  return [b.turn === undefined ? x : turnedX(b.turn, x), p[1]];
}

export function drawCoral(b: CoralBuild, rootKey = "coral"): Element[] {
  return framed(b, drawingOf(b), rootKey);
}

/** A coral's drawing as it is placed: outlined, turned and facing. */
function framed(b: CoralBuild, d: Drawing, rootKey = "coral"): Element[] {
  const all =
    b.outline === undefined
      ? d.els
      : [
          silhouette(
            // A magnified patch or a cut is outlined round its frame.
            b.section !== "none" || b.view === "close"
              ? [
                  path(P.polyline(ccwOf(d.pts), true), {
                    key: "frame",
                    fill: "#000000",
                    stroke: null,
                  }),
                ]
              : d.els.filter((e) => e.key !== "polyps"),
            b.outline,
          ),
          ...d.els,
        ];
  const flip = b.facing === "left" ? -1 : 1;
  const squash = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(flip === 1 && squash === 1
          ? {}
          : { scale: [flip * squash, 1] as Vec }),
        ...(b.turn === undefined ? {} : { at: [turnedX(b.turn, 0), 0] as Vec }),
      },
      all,
    ),
  ];
}

export function coralAnchors(b: CoralBuild): Record<string, Vec> {
  return Object.fromEntries(
    Object.entries(anchorsAt(b)).map(([k, p]) => [k, placed(b, p)]),
  );
}

/**
 * The anchors `drawingOf(b)` gives, without drawing what moves: a
 * colony's polyps coming out move none, and a posed polyp's pose says
 * its own. Anchors drew a colony's polyps again every frame extend
 * moved, as many numbers as the render (notebooks/authoring.md).
 */
function anchorsAt(b: CoralBuild): Readonly<Record<string, Vec>> {
  // Bleaching moves no shape but a cut's algae, so the anchors are the
  // unbleached coral's, or a cut's at the point of bleach it is drawn at
  // (`bleachedAt`): a frame of bleach asks for a drawing already made.
  const bleach =
    b.section === "none"
      ? 0
      : drivePoint(b.state.bleach, BLEACH_PER) / BLEACH_PER;
  const rig = drawingOf({ ...b, state: { extend: 1, bleach } });
  return b.state.extend === 1 || isColony(b)
    ? rig.anchors
    : { ...rig.anchors, ...poseAnchorsOf(rig, b.state.extend) };
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/** The layout box: every mood, so the drawing never moves. */
export function coralBounds(
  b: CoralBuild,
): readonly [number, number, number, number] {
  const { turn: _turn, ...rest } = b;
  const base: CoralBuild = {
    ...rest,
    facing: "right",
    state: CORAL_MOODS.day!,
  };
  const key = JSON.stringify(base);
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    for (const state of [CORAL_MOODS.day!, CORAL_MOODS.night!]) {
      pts.push(...drawingOf({ ...base, state }).pts);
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

// ----- Props ----------------------------------------------------------------------------

const DEFAULT_Q: Readonly<Record<CoralForm, CoralProportions>> = {
  branching: { branch: 0.05, height: 0, stalk: 0 },
  massive: { branch: 0, height: 0.55, stalk: 0 },
  brain: { branch: 0, height: 0.42, stalk: 0 },
  plate: { branch: 0, height: 0.28, stalk: 0.14 },
};

/** The proportions each form has. */
const HAS: Readonly<Record<CoralForm, readonly (keyof CoralProportions)[]>> = {
  branching: ["branch"],
  massive: ["height"],
  brain: ["height"],
  plate: ["height", "stalk"],
};

const DEFAULT_SIZE: Readonly<Record<CoralForm, number>> = {
  branching: 50,
  massive: 100,
  brain: 40,
  plate: 100,
};

const DEFAULT_POLYPS: Readonly<Record<CoralForm, CoralPolyps>> = {
  branching: {
    corallite: 1,
    spacing: 2.5,
    septa: 12,
    tentacles: 12,
    columella: false,
    valley: 0,
    ridge: 0,
    groove: 0,
    branchlet: 20,
  },
  massive: {
    corallite: 2.5,
    spacing: 3.3,
    septa: 24,
    tentacles: 24,
    columella: true,
    valley: 0,
    ridge: 0,
    groove: 0,
    branchlet: 0,
  },
  brain: {
    corallite: 6,
    spacing: 0,
    septa: 0,
    tentacles: 0,
    columella: true,
    valley: 6,
    ridge: 10,
    groove: 3,
    branchlet: 0,
  },
  plate: {
    corallite: 1.5,
    spacing: 2.5,
    septa: 12,
    tentacles: 12,
    columella: false,
    valley: 0,
    ridge: 0,
    groove: 0,
    branchlet: 3.5,
  },
};

const proportions = z
  .object({
    branch: z.number().min(0.005).max(0.2).optional(),
    height: z.number().min(0.08).max(1.2).optional(),
    stalk: z.number().min(0.03).max(0.6).optional(),
  })
  .prefault({});

const polyps = z
  .object({
    corallite: z.number().min(0.3).max(30).optional(),
    spacing: z.number().min(0.3).max(40).optional(),
    septa: z.number().int().min(6).max(96).optional(),
    tentacles: z.number().int().min(6).max(96).optional(),
    columella: z.boolean().optional(),
    valley: z.number().min(1).max(30).optional(),
    ridge: z.number().min(1).max(40).optional(),
    groove: z.number().min(0).max(20).optional(),
    branchlet: z.number().min(0.5).max(60).optional(),
  })
  .prefault({});

/** The measures of the polyps each form has. */
const POLYPS_HAS: Readonly<Record<CoralForm, readonly (keyof CoralPolyps)[]>> =
  {
    branching: [
      "corallite",
      "spacing",
      "septa",
      "tentacles",
      "columella",
      "branchlet",
    ],
    massive: ["corallite", "spacing", "septa", "tentacles", "columella"],
    brain: ["corallite", "columella", "valley", "ridge", "groove"],
    plate: [
      "corallite",
      "spacing",
      "septa",
      "tentacles",
      "columella",
      "branchlet",
    ],
  };

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(CORAL_FORMS).default("massive"),
  size: z.number().positive().max(800).optional(),
  proportions,
  polyps,
  forks: z.number().int().min(1).max(5).optional(),
  lobes: z.number().int().min(0).max(9).optional(),
  seed: z.number().int().min(0).max(9999).optional(),
  section: z.union([z.enum(CORAL_SECTIONS), z.boolean()]).default("none"),
  color: z.string().default("#b08a55"),
  tipColor: z.string().optional(),
  valleyColor: z.string().optional(),
  tentacleColor: z.string().optional(),
  oralColor: z.string().optional(),
  skeletonColor: z.string().optional(),
  algaeColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("day"),
  extend: z.number().optional(),
  bleach: z.number().optional(),
  view: z.enum(CORAL_VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const sectionOf = (p: Props): CoralSection =>
  p.section === true ? "polyp" : p.section === false ? "none" : p.section;

function refuse(p: Props): void {
  const { form } = p;
  for (const key of Object.keys(p.proportions) as (keyof CoralProportions)[]) {
    if (p.proportions[key] !== undefined && !HAS[form].includes(key)) {
      throw new RenderError(
        `${CALLED[form]} has no "${key}" proportion; it has ${HAS[form].join(", ")}, each over its ${form === "branching" ? "height" : "width"}`,
        `proportions.${key}`,
      );
    }
  }
  for (const key of Object.keys(p.polyps) as (keyof CoralPolyps)[]) {
    if (p.polyps[key] !== undefined && !POLYPS_HAS[form].includes(key)) {
      throw new RenderError(
        `${CALLED[form]}'s polyps have no "${key}": theirs are ${POLYPS_HAS[form].join(", ")}`,
        `polyps.${key}`,
      );
    }
  }
  const owned: readonly [keyof Props, CoralForm, string][] = [
    [
      "forks",
      "branching",
      "counts how many times a branching colony's branches fork",
    ],
    ["lobes", "massive", "counts the lobes round a massive colony"],
  ];
  for (const [key, owner, why] of owned) {
    if (p[key] !== undefined && form !== owner) {
      throw new RenderError(
        `"${key}" ${why}, and ${CALLED[form]} has none; leave "${key}" out, or give "form": "${owner}"`,
        key,
      );
    }
  }
  if (sectionOf(p) !== "none" && p.view !== "side") {
    throw new RenderError(
      `"section" cuts one polyp down its middle and draws the cut square on, magnified: leave "view" out`,
      "section",
    );
  }
}

function stateOf(p: Props, extend?: number): CoralState {
  const m = Object.hasOwn(CORAL_MOODS, p.mood)
    ? CORAL_MOODS[p.mood]
    : undefined;
  if (m === undefined) {
    const names = Object.keys(CORAL_MOODS);
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, names)}; a coral's moods are ${names.join(", ")}`,
      "mood",
    );
  }
  return {
    extend: extend ?? clamp(p.extend ?? m.extend),
    bleach: clamp(p.bleach ?? m.bleach),
  };
}

/**
 * A coral's build from its props; `extend`, when given, in place of the
 * props' own, which are then not read.
 */
function buildOf(p: Props, extend?: number): CoralBuild {
  refuse(p);
  const { form } = p;
  const given = Object.fromEntries(
    Object.entries(p.proportions).filter(([, v]) => v !== undefined),
  );
  const q: CoralProportions = { ...DEFAULT_Q[form], ...given };
  const givenPolyps = Object.fromEntries(
    Object.entries(p.polyps).filter(([, v]) => v !== undefined),
  );
  const body = named(p.color, {});
  const pick = (v: string | undefined, or: string): string =>
    v === undefined ? or : named(v, {});
  return {
    form,
    size: p.size ?? DEFAULT_SIZE[form],
    q,
    polyps: { ...DEFAULT_POLYPS[form], ...givenPolyps },
    forks: p.forks ?? 3,
    lobes: p.lobes ?? 4,
    seed: p.seed ?? 5,
    colors: {
      body,
      tip: pick(
        p.tipColor,
        form === "branching" ? "#efe8d8" : mix(body, "#f4efe2", 0.5),
      ),
      valley: pick(p.valleyColor, toned(body, -0.2)),
      tentacle: pick(p.tentacleColor, mix(body, "#f1ead8", 0.55)),
      oral: pick(p.oralColor, mix(body, "#f1ead8", 0.3)),
      skeleton: pick(p.skeletonColor, "#f3efe6"),
      algae: pick(p.algaeColor, "#8a5a22"),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: stateOf(p, extend),
    view: p.view,
    section: sectionOf(p),
    facing: p.facing,
  };
}

export function coralBuild(given: Record<string, unknown>): CoralBuild {
  return buildOf(props.parse(given));
}

function buildIn(
  p: Props,
  ctx: RenderContext | undefined,
  extend?: number,
): CoralBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p, extend);
  }
  const from = was.from as Props;
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  if (squash === 1) {
    return buildOf(p, extend);
  }
  const b = buildOf({ ...p, facing }, extend);
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(coralBounds(buildOf(p, extend)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(coralBounds(b)) },
  };
}

export const Coral = component({
  describe:
    'A stony coral: a colony of small polyps joined by a sheet of living tissue over the limestone skeleton it lays down, each polyp in a cup of it, its corallite, the tissue colored by the algae living in it (zooxanthellae). Built from its growth form, from the side or above ("view": "above"): asset names a species, as scene_library {"assets": "…"} finds them; props beside it change its build. form: branching (antlers, white at their growing tips; "forks" deep), massive (a mound of round corallites; "lobes" round), brain (a dome of meandering valleys, a row of polyps down each, between grooved ridges) or plate (a table of fused branches on a stalk). size: its height (branching) or width, in centimeters. proportions: branch (its diameter over the height), height (over the width), stalk (over the width). polyps, in millimeters: corallite, spacing, septa, tentacles, columella (true or false), valley, ridge and groove (a brain coral\'s), branchlet (a plate\'s, or the white tip of a branch). At colony scale corallites are drawn no closer than the eye can tell apart, so fewer and larger than life; "view": "close" draws a patch of the surface at true size, calices with their septa and the polyps in them. section: true cuts one polyp down its middle in its corallite, magnified: tentacles, oral disc, mouth, pharynx, mesenteries and their filaments, the cavity, its layers (epidermis, mesoglea, gastrodermis full of zooxanthellae, calicodermis next to the skeleton), the coenosarc joining it to its neighbors, and the skeleton: theca, septa, columella, dissepiments, or the pores of a porous one. color, tipColor, valleyColor, tentacleColor, oralColor, skeletonColor, algaeColor. mood: day (the polyps drawn in), night (tentacles out to feed) or bleached (its algae lost, the tissue clear over white skeleton), or drive extend and bleach (0 to 1). Anchors: colony, base, crown, branch, tip, axial, plate, stalk, margin, branchlet, corallite, polyp, valley, ridge, groove; close: coenosteum, septum, columella, mouth, tentacle; cut: tentacle, mouth, oralDisc, pharynx, mesentery, filament, cavity, epidermis, mesoglea, gastrodermis, zooxanthellae, calicodermis, skeleton, septum, columella, theca, dissepiment, coenosarc, calice. Keyed parts: colony, branches, axial, corallites, calices, polyps, valleys, ridges, grooves, plate, stalk, margin, branchlets; close, under magnified: coenosteum, pores, septa, columella, tentacles, oralDiscs, mouths; cut, under cut: skeleton, theca, dissepiments, calicodermis, cavity, mesenteries, filaments, pharynx, mouth, oralDisc, epidermis, mesoglea, gastrodermis, zooxanthellae, nematocysts, coenosarc, polyp.',
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => {
    // A coral is drawn with its polyps out, kept apart from extend: a
    // colony's polyps it only narrows and fades, and a polyp close or cut
    // is kept shapes that it moves. Polyps coming out at dusk draw the
    // coral once.
    //
    // Bleaching only clears the tissue over the skeleton, so a coral is
    // kept apart from bleach too, at points of it (points.ts): each a
    // drawing of its own whose shapes are the coral's, kept once
    // (`keptShapes`), and whose paints are worked out at that point, as
    // the coral drawn there paints them. A polyp cut loses its algae as
    // it bleaches, so each of its points is drawn whole.
    const { extend: _e, bleach: _b, ...apart } = p;
    const { bleach, extend } = stateOf(p);
    const colony = isColony({ section: sectionOf(p), view: p.view });
    const set = keptPoints(colony ? "colony" : "polyp", apart, ctx, (q, c) =>
      bleachedAt(buildIn(q as Props, c, 1), colony),
    );
    const els = pointAt(set, [drivePoint(bleach, BLEACH_PER)]);
    if (colony) {
      return polypsOut(els, extend);
    }
    const b = buildIn(p, ctx);
    const rig =
      RIGS.get(els) ?? drawingOf({ ...b, state: { ...b.state, extend: 1 } });
    return framed(b, posedDrawing(rig, extend, els));
  },
  anchors: (p: Props, ctx) => coralAnchors(buildIn(p, ctx)),
  bounds: (p: Props) => coralBounds(buildOf(p)),
});
