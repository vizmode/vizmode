/**
 * Sponge: a sponge (Porifera) drawn as what it is, a body of cells
 * round a system of water canals. A sponge has no tissues and no
 * organs. Water comes in through pores all over its skin, the ostia,
 * runs through canals to chambers lined with collar cells, the
 * choanocytes, whose flagella drive it and whose collars sieve its food,
 * and leaves by one opening or a few, the oscula. So the drawing is the
 * growth form and the current through it:
 *
 * - a vase, a barrel or a cluster of tubes, each a cup round its
 *   spongocoel and opening at its osculum; a crust over rock with its
 *   oscula on chimneys; or branches, a tree of flattened fingers with
 *   their oscula in rows (sessile.ts grows each form);
 * - `section: "along"` cuts it down its axis to show its canal system,
 *   one of three as sponges are built: asconoid, a thin wall round one
 *   chamber; syconoid, a wall folded into radial canals; leuconoid, a
 *   thick body of canals and small chambers, the only one that grows
 *   large;
 * - `section: "wall"` magnifies a piece of the wall to its cells: the
 *   pinacocytes of the skin and its pores, the mesohyl with its
 *   wandering cells, the spicules and spongin that hold it up, and the
 *   choanocytes in their chambers;
 * - `flow`, a count, carries the water: in slowly through every pore,
 *   out fast through the osculum.
 *
 * Distances are the drawing's: an upright body is 2 tall and a crust 2
 * across. Proportions are over that height or width. `size` is the
 * animal's height (or a crust's width) in centimeters, which sets how
 * large its small parts are drawn. notebooks/assets.md says where each
 * number comes from.
 */

import { mirrored, silhouette, toned, tonesOf } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { keptPart } from "./memo.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import type { Limb } from "./sessile.ts";
import {
  UPRIGHT,
  cameraFrom,
  crust,
  discOn,
  frameAlong,
  grow,
  inFrame,
  kept,
  lookFrom,
  masked,
  clipToBox,
  meridianThrough,
  outlinesWithin,
  pointsOf,
  r2,
  resampled,
  revolved,
  seeded,
  seen,
  specksAlong,
  where,
} from "./sessile.ts";
import type { Frame, Surface } from "./sessile.ts";
import type { Look, Sheet } from "./shell.ts";
import { ccwOf, normalOf, onPage } from "./shell.ts";
import { capsulePts } from "./strand.ts";
import { Slots } from "./slots.ts";
import { suggest } from "./suggest.ts";
import type { Piece, Station, V3 } from "./tube.ts";
import {
  add3,
  depthOf,
  dot3,
  drawOrder,
  drawSegments,
  framed,
  norm3,
  project,
  scale3,
  strip,
  sub3,
  tonerOf,
} from "./tube.ts";
import type { Drawn } from "./tube.ts";

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;

export const SPONGE_FORMS = [
  "vase",
  "barrel",
  "tubes",
  "encrusting",
  "branching",
] as const;
export type SpongeForm = (typeof SPONGE_FORMS)[number];

export const CANAL_SYSTEMS = ["asconoid", "syconoid", "leuconoid"] as const;
export type CanalSystem = (typeof CANAL_SYSTEMS)[number];

export const SPICULE_KINDS = ["calcareous", "siliceous", "none"] as const;
export type SpiculeKind = (typeof SPICULE_KINDS)[number];

export const SPONGE_SURFACES = [
  "smooth",
  "ridged",
  "knobby",
  "conulose",
  "hispid",
] as const;
export type SpongeSurface = (typeof SPONGE_SURFACES)[number];

export const SPONGE_VIEWS = ["side", "above"] as const;
export type SpongeView = (typeof SPONGE_VIEWS)[number];

export const SPONGE_SECTIONS = ["none", "along", "wall"] as const;
export type SpongeSection = (typeof SPONGE_SECTIONS)[number];

/** What a form is called in words. */
const CALLED: Readonly<Record<SpongeForm, string>> = {
  vase: "a vase sponge",
  barrel: "a barrel sponge",
  tubes: "a tube sponge",
  encrusting: "an encrusting sponge",
  branching: "a branching sponge",
};

const isCup = (form: SpongeForm): boolean =>
  form === "vase" || form === "barrel" || form === "tubes";

/** How high each form is looked at from the side, degrees above level. */
const ELEVATION: Readonly<Record<SpongeForm, number>> = {
  vase: 16,
  barrel: 16,
  tubes: 18,
  encrusting: 34,
  branching: 8,
};

/** How a sponge holds itself, from 0 to 1. */
export interface SpongeState {
  /** How hard it pumps: 1 the current at full, 0 stopped. */
  readonly pump: number;
}

export const SPONGE_MOODS: Readonly<Record<string, SpongeState>> = {
  pumping: { pump: 1 },
  resting: { pump: 0 },
};

/** Lengths over the body's height, or a crust's width. */
export interface SpongeProportions {
  /** The widest outer diameter: of the body, of one tube, or of a branch. */
  readonly width: number;
  /** The diameter where it stands on the rock. */
  readonly base: number;
  /** An osculum's diameter. */
  readonly osculum: number;
  /** The wall's thickness at the lip. */
  readonly wall: number;
  /** How deep the spongocoel goes down from the lip. */
  readonly depth: number;
  /** A crust's thickness, or a branch's over its width. */
  readonly thickness: number;
  /** The crown of spicules round a vase's osculum. */
  readonly fringe: number;
  /** How high an osculum's chimney stands on a crust. */
  readonly chimney: number;
}

export interface SpongeColors {
  readonly body: string;
  readonly inside: string;
  readonly mesohyl: string;
  readonly chamber: string;
  readonly spongin: string;
  readonly spicule: string;
  readonly rock: string;
  readonly water: string;
}

export interface SpongeBuild {
  readonly form: SpongeForm;
  /** Height, or a crust's width, in centimeters. */
  readonly size: number;
  readonly q: SpongeProportions;
  readonly canals: CanalSystem;
  readonly spicules: SpiculeKind;
  readonly spongin: boolean;
  readonly surface: SpongeSurface;
  /** Ridges or knobs round the body. */
  readonly ridges: number;
  /** Tubes in a cluster. */
  readonly tubes: number;
  /** Oscula on a crust or along the branches. */
  readonly oscula: number;
  /** Branches' forks deep. */
  readonly forks: number;
  readonly seed: number;
  readonly colors: SpongeColors;
  readonly outline?: string;
  readonly state: SpongeState;
  readonly flow: number;
  readonly view: SpongeView;
  readonly section: SpongeSection;
  readonly facing: "right" | "left";
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

/** The drawing's height of an upright body, or width of a crust. */
const H = 2;

// ----- Cups: vase, barrel, tube ---------------------------------------------------------

/** A cup's meridians, (r, z) from its base: outer up to the lip, over the rim, inner down to the floor. */
export interface Cup {
  readonly outer: Vec[];
  readonly rim: Vec[];
  readonly inner: Vec[];
  /** Its height, its lip's outer radius, its osculum's radius and its floor. */
  readonly h: number;
  readonly lip: number;
  readonly ro: number;
  readonly floor: number;
}

/** Eased from a to b between knots, flat at each. */
function knotted(knots: readonly Vec[], z: number): number {
  for (let i = 0; i + 1 < knots.length; i++) {
    const [z0, r0] = knots[i]!;
    const [z1, r1] = knots[i + 1]!;
    if (z <= z1 || i + 2 === knots.length) {
      const t = clamp((z - z0) / (z1 - z0 || 1));
      return lerp(r0, r1, (1 - Math.cos(Math.PI * t)) / 2);
    }
  }
  return knots.at(-1)![1];
}

/** Where a form's outer radius is at its widest, as a share of its height. */
const WIDEST: Readonly<Record<string, number>> = {
  vase: 0.42,
  barrel: 0.62,
  tubes: 0.55,
};

export function cupOf(form: SpongeForm, q: SpongeProportions, h = H): Cup {
  const rb = (q.base * H) / 2;
  const rm = (q.width * H) / 2;
  const ro = (q.osculum * H) / 2;
  const wall = q.wall * H;
  const lip = Math.max(ro + wall, form === "vase" ? ro + wall : rm * 0.94);
  const zm = (WIDEST[form] ?? 0.5) * h;
  const knots: Vec[] = [
    [0, rb],
    [zm, rm],
    [h, lip],
  ];
  const R = (zz: number): number => knotted(knots, zz);
  const n = 48;
  const outer: Vec[] = Array.from({ length: n + 1 }, (_, i): Vec => {
    const zz = (i / n) * h;
    return [R(zz), zz];
  });
  const half = (lip - ro) / 2;
  const mid = ro + half;
  const rim: Vec[] = Array.from({ length: 13 }, (_, i): Vec => {
    const t = (i / 12) * Math.PI;
    return [mid + half * Math.cos(t), h + half * 0.8 * Math.sin(t)];
  });
  const floor = Math.max(0.06 * h, h - q.depth * H);
  // A vase's wall thickens toward its floor; a barrel's and a tube's
  // keep their thickness down to it.
  const thicken = form === "vase" ? 1.7 : 1;
  const ri = (zz: number): number => {
    const share = clamp((zz - floor) / (h - floor || 1));
    const w = wall * lerp(thicken, 1, share);
    return Math.max(0, R(zz) - w);
  };
  const inner: Vec[] = [];
  const down = 36;
  const bowl = Math.min(ri(floor + 0.25 * (h - floor)), 0.6 * (h - floor));
  for (let i = 0; i <= down; i++) {
    const zz = lerp(h, floor + bowl, i / down);
    inner.push([i === 0 ? ro : ri(zz), zz]);
  }
  // A round floor.
  const r0 = ri(floor + bowl);
  for (let i = 1; i <= 10; i++) {
    const t = (i / 10) * (Math.PI / 2);
    inner.push([r0 * Math.cos(t), floor + bowl * (1 - Math.sin(t))]);
  }
  return { outer, rim, inner, h, lip, ro, floor };
}

/** How a body's radius is moved by its ridges or knobs, round it at angle `a`, a share `v` up it. */
function swellOf(
  b: SpongeBuild,
  seedOf: number,
): (a: number, v: number) => number {
  const n = Math.max(1, b.ridges);
  if (b.surface === "ridged") {
    const rnd = seeded(seedOf);
    const phase = Array.from({ length: 3 }, () => rnd() * TAU);
    return (a, v) => {
      const fade =
        smoothstep(clamp(v / 0.12)) * smoothstep(clamp((1 - v) / 0.1));
      const wob =
        0.35 * Math.sin(3.1 * v + phase[0]!) +
        0.2 * Math.sin(7.3 * v + phase[1]!);
      const c = Math.cos(n * (a + wob / n));
      return 1 + 0.07 * fade * (Math.pow(Math.max(0, c), 2.5) - 0.3);
    };
  }
  if (b.surface === "knobby") {
    const knobs = Array.from({ length: n * 6 }, (_, i) => r2(i + seedOf));
    return (a, v) => {
      const fade =
        smoothstep(clamp(v / 0.1)) * smoothstep(clamp((1 - v) / 0.12));
      let s = 0;
      for (const [ka, kv] of knobs) {
        const da = Math.abs(((a / TAU - ka + 1.5) % 1) - 0.5) * n * 1.1;
        const dv = (v - (0.1 + 0.8 * kv)) * n * 0.55;
        s += Math.exp(-(da * da + dv * dv) * 2.2);
      }
      return 1 + 0.06 * fade * Math.min(1.4, s);
    };
  }
  return () => 1;
}

/** One cup of a body: its frame, height and seed. */
interface Placed {
  readonly f: Frame;
  readonly h: number;
  readonly seed: number;
}

/** The cups a vase, a barrel or a cluster of tubes stands as. */
export function cupsOf(b: SpongeBuild): Placed[] {
  if (b.form !== "tubes") {
    return [{ f: UPRIGHT, h: H, seed: b.seed }];
  }
  const rnd = seeded(b.seed);
  const n = b.tubes;
  const rm = (b.q.width * H) / 2;
  const out: Placed[] = [];
  for (let i = 0; i < n; i++) {
    // Round a small base, each leaning out a little, the middle ones tallest.
    const a = (i / n) * TAU + rnd() * 0.8;
    const ring = n === 1 ? 0 : rm * (0.9 + 0.5 * rnd());
    const o: V3 = [ring * Math.cos(a), ring * Math.sin(a) * 0.8, 0];
    const lean = n === 1 ? 0 : 6 + 10 * rnd();
    const axis = norm3([
      Math.sin(lean * DEG) * Math.cos(a),
      Math.sin(lean * DEG) * Math.sin(a),
      Math.cos(lean * DEG),
    ]);
    const h = H * (i === 0 ? 1 : 0.55 + 0.4 * rnd());
    out.push({ f: frameAlong(o, axis), h, seed: b.seed + 17 * i });
  }
  return out;
}

// ----- Branches -------------------------------------------------------------------------

/** A branching sponge's limbs, its height H. */
function limbsOf(b: SpongeBuild): Limb[] {
  const w = b.q.width;
  const limbs = grow({
    seed: b.seed,
    trunks: 1,
    lean: 0,
    root: 0,
    radius: w / 2,
    tip: 0.75,
    internode: 0.26,
    fork: 70,
    forking: "dichotomous",
    depth: b.forks,
    upturn: 1.2,
    wander: 10,
    flat: 0,
    reach: 0.9,
  });
  return limbs.map((l) => ({
    ...l,
    pts: l.pts.map((p) => scale3(p, H)),
    r: l.r.map((r) => r * H),
  }));
}

// ----- Colors and pens ------------------------------------------------------------------

/** A fill and, if an outline is given, its thin line inside. */
const filled =
  (b: SpongeBuild) =>
  (
    key: string,
    d: P.Path,
    fill: string,
    extra: Record<string, unknown> = {},
  ): Element =>
    path(d, {
      key,
      fill,
      ...(b.outline === undefined
        ? { stroke: null }
        : { stroke: b.outline, width: 0, pen: 0.016 }),
      ...extra,
    });

const outlines = (ps: readonly (readonly Vec[])[]): P.Path =>
  ps.flatMap((p) => P.polyline(ccwOf([...p]), true));

/** A surface's body, shaded and lit in steps, as elements in one color. */
function surfaceEls(
  b: SpongeBuild,
  key: string,
  s: Pick<Surface, "body" | "shade" | "light">,
  color: string,
  at: (p: Vec) => Vec = (p) => p,
): Element[] {
  if (s.body.length === 0) {
    return [];
  }
  const t = tonesOf(color);
  const map = (ps: Vec[][]): Vec[][] => ps.map((p) => p.map(at));
  const els: Element[] = [filled(b)("skin", outlines(map(s.body)), t.base)];
  s.shade.forEach((step, i) => {
    if (step.length > 0) {
      els.push(
        path(outlines(map(step)), {
          key: `shade${i}`,
          fill: t.shade,
          stroke: null,
          opacity: 0.3,
        }),
      );
    }
  });
  s.light.forEach((step, i) => {
    if (step.length > 0) {
      els.push(
        path(outlines(map(step)), {
          key: `light${i}`,
          fill: t.lit,
          stroke: null,
          opacity: 0.35,
        }),
      );
    }
  });
  return [group({ key }, els)];
}

/** Where light comes from on the page, as shell.ts lights a shell. */
const LIGHT_PAGE: V3 = norm3([-0.45, 0.62, 0.64]);

/** The light's direction in the world, for a look. */
const lightIn = (k: Look): V3 =>
  norm3(
    add3(
      add3(scale3(k.r, LIGHT_PAGE[0]), scale3(k.u, LIGHT_PAGE[1])),
      scale3(k.v, LIGHT_PAGE[2]),
    ),
  );

// ----- The animal whole --------------------------------------------------------------------

/** What a drawing holds besides its elements: every point it reaches, and its anchors. */
interface Drawing {
  /** Its elements, with the water as slots (`slots`). */
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  /** The water, drawn at a flow and a pump: what a frame of the flow moves. */
  readonly slots?: Slots<Water>;
}

/** What moves the water: the flow, a count, and how hard it pumps. */
interface Water {
  readonly flow: number;
  readonly pump: number;
}

const lookOf = (b: SpongeBuild): Look =>
  lookFrom(b.view === "above" ? 90 : ELEVATION[b.form]);

/** How far a speck drifts in to the skin, over the height. */
const INFLOW = 0.16;

/** Specks of water drifting in to a surface's front, at a phase of the flow. */
function inflowOn(
  flow: number,
  k: Look,
  sheet: Sheet,
  out: 1 | -1,
  count: number,
  from: number,
  v0: number,
  v1: number,
): Vec[][] {
  const specks: Vec[][] = [];
  const reach = INFLOW * H;
  for (let i = 0; i < count; i++) {
    const [u, w] = r2(i + from);
    const v = lerp(v0, v1, w);
    const p = sheet.at(u, v);
    const n = scale3(normalOf(sheet, u, v), out);
    if (dot3(n, k.v) < 0.25) {
      continue;
    }
    // Each its own phase, so they arrive one by one; a whole count later,
    // each is where it was.
    const ph = (((flow + i * 0.618034) % 1) + 1) % 1;
    const at = add3(p, scale3(n, reach * (1 - ph) + 0.02));
    const c = onPage(k, at);
    const r = 0.016 * (0.55 + 0.45 * (1 - ph));
    specks.push(
      Array.from({ length: 8 }, (_, j): Vec => [
        c[0] + r * Math.cos((j / 8) * TAU),
        c[1] + r * Math.sin((j / 8) * TAU),
      ]),
    );
  }
  return specks;
}

/** How far the plume out of an osculum reaches, whatever the phase, for the layout box. */
function plumeExtent(
  k: Look,
  top: V3,
  axis: V3,
  radius: number,
  reach: number,
  extent: Vec[],
): void {
  const f0 = frameAlong(top, axis);
  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * TAU;
    const w = radius * 0.55 * 1.9 + 0.014;
    extent.push(
      onPage(k, inFrame(f0, [w * Math.cos(a), w * Math.sin(a), reach + 0.02])),
    );
  }
}

/** Streaks of water leaving an osculum along `axis`, at a phase of the flow. */
function outflowFrom(
  flow: number,
  k: Look,
  top: V3,
  axis: V3,
  radius: number,
  reach: number,
  seed: number,
): Vec[][] {
  const streaks: Vec[][] = [];
  const n = 7;
  const rnd = seeded(seed);
  for (let i = 0; i < n; i++) {
    const ph = (((flow + i / n) % 1) + 1) % 1;
    const a = rnd() * TAU;
    const off = radius * 0.55 * Math.sqrt(rnd());
    const f = frameAlong(top, axis);
    const spread = 1 + 0.9 * ph;
    const at = (t: number): V3 =>
      inFrame(f, [
        off * spread * Math.cos(a),
        off * spread * Math.sin(a),
        reach * t,
      ]);
    // A streak as long as the water runs in a moment: the jet is fast.
    const len = 0.11 * (1 - 0.5 * ph);
    const p0 = onPage(k, at(ph));
    const p1 = onPage(k, at(Math.max(0, ph - len)));
    streaks.push(capsulePts(p0, p1, 0.014, 0.007, 4));
  }
  return streaks;
}

function cupDrawing(b: SpongeBuild): Drawing {
  const k = lookOf(b);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const pump = b.state.pump;
  const placed = cupsOf(b)
    .map((c, i) => ({
      c,
      i,
      depth: dot3(add3(c.f.o, scale3(c.f.z, c.h / 2)), k.v),
    }))
    .toSorted((x, y) => x.depth - y.depth);
  const moved = new Slots<Water>();
  const inflow: ((w: Water) => Vec[][])[] = [];
  const outflow: ((w: Water) => Vec[][])[] = [];
  const fringe: P.Path[] = [];
  for (const { c, i } of placed) {
    const cup = cupOf(b.form, b.q, c.h);
    const swell = swellOf(b, c.seed);
    const outerSheet = revolved(c.f, meridianThrough(cup.outer), swell);
    const rimSheet = revolved(c.f, meridianThrough(cup.rim));
    const innerSheet = revolved(c.f, meridianThrough(cup.inner));
    const id = JSON.stringify([b.form, b.q, b.surface, b.ridges, c]);
    const rows = 40;
    const cols = b.surface === "smooth" ? 72 : Math.max(96, b.ridges * 10);
    const outer = seen(`o${id}`, k, outerSheet, cols, rows, -1);
    const rim = seen(`r${id}`, k, rimSheet, 72, 8, -1);
    const inner = seen(`i${id}`, k, innerSheet, 72, 30, -1);
    const name = (key: string): string => (i === 0 ? key : `${key}${i + 1}`);
    const cupEls: Element[] = [];
    // The spongocoel as it shows through the osculum, darker the deeper.
    if (inner.body.length > 0) {
      const inside = tonesOf(b.colors.inside);
      cupEls.push(
        group({ key: name("spongocoel") }, [
          path(outlines(inner.body), {
            key: "lining",
            fill: inside.base,
            stroke: null,
          }),
          ...[0.12, 0.3, 0.5].map((t, j) =>
            path(outlines(where(inner, (_i, _u, v) => v - t)), {
              key: `deep${j}`,
              fill: toned(inside.shade, -0.08 * j),
              stroke: null,
              opacity: 0.55,
            }),
          ),
          // The floor round the axis, where the sheet's last ring closes:
          // as deep as the lining's darkest.
          path(
            P.polyline(
              Array.from({ length: 33 }, (_, j) => {
                const [r, z] = cup.inner.at(-11)!;
                const a = (j / 32) * TAU;
                return onPage(
                  k,
                  inFrame(c.f, [r * Math.cos(a), r * Math.sin(a), z]),
                );
              }),
              true,
            ),
            {
              key: "floor",
              fill: [0, 1, 2].reduce(
                (acc, j) => mix(acc, toned(inside.shade, -0.08 * j), 0.55),
                inside.base,
              ),
              stroke: null,
            },
          ),
        ]),
      );
    }
    cupEls.push(...surfaceEls(b, name("rim"), rim, toned(b.colors.body, 0.04)));
    cupEls.push(...surfaceEls(b, name("body"), outer, b.colors.body));
    // Texture: conules or bristles over the front.
    if (b.surface === "conulose" || b.surface === "hispid") {
      const dots: Vec[][] = [];
      const many = b.surface === "hispid" ? 520 : 340;
      for (let j = 0; j < many; j++) {
        const [u, v] = r2(j + 7 * i);
        const vv = 0.03 + 0.94 * v;
        const p = outerSheet.at(u, vv);
        const nrm = scale3(normalOf(outerSheet, u, vv), -1);
        const d = discOn(k, p, nrm, b.surface === "hispid" ? 0.007 : 0.011, 5);
        if (d !== null && d.facing > 0.15) {
          dots.push(d.pts);
        }
      }
      if (dots.length > 0) {
        cupEls.push(
          path(outlines(dots), {
            key: name(b.surface === "hispid" ? "spicules" : "conules"),
            fill: toned(b.colors.body, b.surface === "hispid" ? 0.12 : -0.1),
            stroke: null,
          }),
        );
      }
    }
    // The osculum: the rim's inner edge, a ring.
    const ring = Array.from({ length: 49 }, (_, j) =>
      onPage(
        k,
        inFrame(c.f, [
          cup.ro * Math.cos((j / 48) * TAU),
          cup.ro * Math.sin((j / 48) * TAU),
          cup.h,
        ]),
      ),
    );
    cupEls.push(
      path(P.polyline(ring, true), {
        key: name("osculum"),
        fill: null,
        stroke: toned(b.colors.inside, -0.12),
        width: 0.012,
      }),
    );
    if (b.q.fringe > 0) {
      // A crown of long straight spicules round the osculum, leaning out.
      const crown = Math.round(56 * (cup.ro / 0.12));
      for (let j = 0; j < crown; j++) {
        const a = ((j + 0.5 * (j % 2)) / crown) * TAU;
        const len = b.q.fringe * H * (0.8 + 0.4 * ((j * 0.618) % 1));
        const base = inFrame(c.f, [
          cup.ro * 1.05 * Math.cos(a),
          cup.ro * 1.05 * Math.sin(a),
          cup.h,
        ]);
        const tip = add3(
          base,
          inFrame({ ...c.f, o: [0, 0, 0] }, [
            0.22 * len * Math.cos(a),
            0.22 * len * Math.sin(a),
            len,
          ]),
        );
        fringe.push(P.polyline([onPage(k, base), onPage(k, tip)]));
      }
    }
    els.push(group({ key: `cup${i}` }, cupEls));
    pts.push(
      ...pointsOf(outer.body),
      ...pointsOf(rim.body),
      ...pointsOf(inner.body),
    );
    const top = inFrame(c.f, [0, 0, cup.h * 0.98]);
    if (pump > 0) {
      plumeExtent(k, top, c.f.z, cup.ro, (0.22 + 0.16 * pump) * c.h, pts);
    }
    inflow.push((w) =>
      w.pump > 0
        ? inflowOn(w.flow, k, outerSheet, -1, 26, 40 * i, 0.08, 0.92)
        : [],
    );
    outflow.push((w) =>
      w.pump > 0
        ? outflowFrom(
            w.flow,
            k,
            top,
            c.f.z,
            cup.ro,
            (0.22 + 0.16 * w.pump) * c.h,
            c.seed,
          )
        : [],
    );
    if (i === 0) {
      anchors.osculum = onPage(k, inFrame(c.f, [0, 0, cup.h]));
      anchors.lip = onPage(k, inFrame(c.f, [-cup.lip, -0.0, cup.h]));
      anchors.body = onPage(
        k,
        inFrame(c.f, [-0.4 * cup.lip, -cup.lip * 0.9, cup.h * 0.45]),
      );
      anchors.base = onPage(k, inFrame(c.f, [0, -cup.outer[0]![0], 0]));
      anchors.spongocoel = onPage(
        k,
        inFrame(c.f, [
          0,
          cup.ro * 0.5,
          b.view === "above" ? cup.floor : cup.h - 0.15 * (cup.h - cup.floor),
        ]),
      );
      // Where water comes in: the skin, low on the near side.
      anchors.ostia = onPage(
        k,
        inFrame(c.f, [cup.lip * 0.5, -cup.lip * 0.85, cup.h * 0.3]),
      );
    }
  }
  if (fringe.length > 0) {
    els.push(
      path(fringe.flat(), {
        key: "fringe",
        fill: null,
        stroke: mix(b.colors.spicule, b.colors.body, 0.25),
        width: 0.008,
        cap: "round",
      }),
    );
    for (const f of fringe) {
      for (const s of f) {
        pts.push([s.pts[0]!, s.pts[1]!], [s.pts.at(-2)!, s.pts.at(-1)!]);
      }
    }
  }
  for (const [key, of] of [
    ["inflow", inflow],
    ["outflow", outflow],
  ] as const) {
    els.push(
      moved.slot((w) => {
        const specks = of.flatMap((f) => f(w));
        return specks.length === 0
          ? undefined
          : path(outlines(specks), {
              key,
              fill: b.colors.water,
              stroke: null,
              opacity: 0.9,
            });
      }),
    );
  }
  return { els, pts, anchors, slots: moved };
}

/** A crust's outline: its reach round its middle, wandering as it spreads over the rock. */
function reachOf(b: SpongeBuild): (a: number) => number {
  const rnd = seeded(b.seed);
  const waves = Array.from({ length: 5 }, (_, i) => ({
    k: i + 2,
    amp: (0.13 / (i + 1)) * (0.5 + rnd()),
    ph: rnd() * TAU,
  }));
  return (a) =>
    (H / 2) *
    0.86 *
    (1 + waves.reduce((s, w) => s + w.amp * Math.cos(w.k * a + w.ph), 0)) *
    // Wider than deep, as a crust is seen spread on a stone.
    1;
}

/** The chimneys on a crust: where each stands, and its height and osculum. */
function chimneysOf(b: SpongeBuild): { at: Vec; h: number; r: number }[] {
  const reach = reachOf(b);
  const out: { at: Vec; h: number; r: number }[] = [];
  const rnd = seeded(b.seed + 3);
  for (let i = 0; i < b.oscula; i++) {
    const [u, v] = r2(i + 3);
    const a = u * TAU;
    const rho = Math.sqrt(v) * 0.72 * reach(a);
    out.push({
      at: [rho * Math.cos(a), rho * Math.sin(a)],
      h: b.q.chimney * H * (0.6 + 0.7 * rnd()),
      r: ((b.q.osculum * H) / 2) * (0.75 + 0.5 * rnd()),
    });
  }
  return out;
}

/** How much a crust's relief adds to its thickness at a point. */
function reliefOf(b: SpongeBuild): (x: number, y: number) => number {
  const t = b.q.thickness * H;
  const bumps = Array.from({ length: 40 }, (_, i) => r2(i + 101));
  return (x, y) => {
    let s = 0;
    for (const [bx, by] of bumps) {
      const dx = x - (bx - 0.5) * H;
      const dy = y - (by - 0.5) * H;
      s += Math.exp(-(dx * dx + dy * dy) / (0.02 * H * H));
    }
    return t * 0.45 * Math.min(1.3, s);
  };
}

/** How far a crust's thickness falls off at its edge, as a share of its reach. */
const CRUST_EDGE = 0.22;

/** The crust's thickness at a point, its relief included. */
function crustSheet(b: SpongeBuild): Sheet {
  return crust(reachOf(b), b.q.thickness * H, CRUST_EDGE, reliefOf(b));
}

/** A crust's height over a point of the rock, as `crust` lays it: 0 past its edge. */
function heightOver(
  reach: (a: number) => number,
  thick: number,
  edge: number,
  relief: (x: number, y: number) => number,
): (x: number, y: number) => number {
  return (x, y) => {
    const v = Math.hypot(x, y) / reach(Math.atan2(y, x));
    if (v >= 1) {
      return 0;
    }
    const t = clamp((1 - v) / edge);
    return Math.sqrt(1 - (1 - t) * (1 - t)) * (thick + relief(x, y));
  };
}

/** The rock under a crust: a low slab a little wider than it. */
const rockReach =
  (reach: (a: number) => number) =>
  (a: number): number =>
    reach(a) * 1.12 + 0.05;

/** A chimney's cup and where it stands, on the crust's skin. */
function chimneyCup(
  b: SpongeBuild,
  c: { at: Vec; h: number; r: number },
  sheet: Sheet,
  reach: (a: number) => number,
): { base: V3; cup: Cup; f: Frame } {
  const a = Math.atan2(c.at[1], c.at[0]);
  const base = sheet.at(
    a / TAU + (c.at[1] < 0 ? 1 : 0),
    Math.hypot(c.at[0], c.at[1]) / reach(a),
  );
  const q: SpongeProportions = {
    ...b.q,
    width: ((c.r * 2 + 0.035 * H) / H) * 1.5,
    base: ((c.r * 2 + 0.035 * H) / H) * 2.4,
    osculum: (c.r * 2) / H,
    wall: 0.02,
    depth: (c.h / H) * 1.4,
  };
  return {
    base,
    cup: cupOf("vase", q, c.h),
    f: { ...UPRIGHT, o: [base[0], base[1], base[2] - 0.01] },
  };
}

/**
 * A chimney drawn whole, or its far half (`half`), as elements; with
 * the points it reaches.
 */
function chimneyEls(
  b: SpongeBuild,
  k: Look,
  id: string,
  i: number,
  ch: { cup: Cup; f: Frame },
  half = false,
): { els: Element[]; pts: Vec[] } {
  const { cup, f } = ch;
  const [u0, u1] = half ? [0, 0.5] : [-0.006, 1.006];
  const tag = `${id}${i}${half ? "h" : ""}`;
  const outer = seen(
    `co${tag}`,
    k,
    revolved(f, meridianThrough(cup.outer)),
    40,
    12,
    -1,
    u0,
    u1,
  );
  const inner = seen(
    `ci${tag}`,
    k,
    revolved(f, meridianThrough(cup.inner)),
    40,
    12,
    -1,
    u0,
    u1,
  );
  const rim = seen(
    `cr${tag}`,
    k,
    revolved(f, meridianThrough(cup.rim)),
    40,
    6,
    -1,
    u0,
    u1,
  );
  const els: Element[] = [];
  if (inner.body.length > 0) {
    els.push(
      path(outlines(inner.body), {
        key: "opening",
        fill: toned(b.colors.inside, -0.2),
        stroke: null,
      }),
    );
  }
  els.push(...surfaceEls(b, "rim", rim, toned(b.colors.body, 0.05)));
  els.push(...surfaceEls(b, "wall", outer, b.colors.body));
  return {
    els,
    pts: [...pointsOf(outer.body), ...pointsOf(rim.body)],
  };
}

/** A crust pitted like breadcrumbs: small dimples over its skin, where `keep` holds. */
function pitsOn(
  b: SpongeBuild,
  k: Look,
  sheet: Sheet,
  keep: (p: V3) => boolean = () => true,
): Vec[][] {
  const pits: Vec[][] = [];
  for (let j = 0; j < 420; j++) {
    const [u, v] = r2(j + 900);
    const vv = 0.02 + 0.9 * Math.sqrt(v);
    const p = sheet.at(u, vv);
    if (!keep(p)) {
      continue;
    }
    const n = normalOf(sheet, u, vv);
    const d = discOn(k, add3(p, scale3(n, 0.002)), n, 0.0085, 5);
    if (d !== null) {
      pits.push(d.pts);
    }
  }
  return pits;
}

function crustDrawing(b: SpongeBuild): Drawing {
  const k = lookOf(b);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const sheet = crustSheet(b);
  const id = JSON.stringify([b.q, b.seed]);
  const reach = reachOf(b);
  // The rock it covers: a low slab a little wider than the crust.
  const rockSurface = seen(
    `rock${id}`,
    k,
    crust(rockReach(reach), b.q.thickness * H * 0.4, 0.5),
    96,
    16,
    1,
  );
  // The rock is drawn sunk a little, so the crust lies on it.
  const sink = (p: Vec): Vec => [p[0], p[1] - b.q.thickness * H * 0.25];
  els.push(
    group(
      { key: "rock" },
      surfaceEls(b, "rock", rockSurface, b.colors.rock, sink),
    ),
  );
  const s = seen(`crust${id}`, k, sheet, 120, 40, 1);
  els.push(group({ key: "crust" }, surfaceEls(b, "body", s, b.colors.body)));
  els.push(
    path(outlines(pitsOn(b, k, sheet)), {
      key: "pores",
      fill: toned(b.colors.body, -0.13),
      stroke: null,
      opacity: 0.8,
    }),
  );
  pts.push(...pointsOf(s.body), ...pointsOf(rockSurface.body).map(sink));
  // Chimneys, far to near.
  const stands = chimneysOf(b)
    .map((c, i) => ({ c, i, ...chimneyCup(b, c, sheet, reach) }))
    .toSorted((x, y) => dot3(x.base, k.v) - dot3(y.base, k.v));
  const chimneys: Element[] = [];
  const outflow: ((w: Water) => Vec[][])[] = [];
  for (const { c, i, base, cup, f } of stands) {
    const one = chimneyEls(b, k, id, i, { cup, f });
    chimneys.push(group({ key: `chimney${i}` }, one.els));
    pts.push(...one.pts);
    if (i === 0) {
      anchors.osculum = onPage(k, [base[0], base[1], base[2] + c.h]);
      anchors.chimney = onPage(k, [
        base[0] - c.r * 1.6,
        base[1],
        base[2] + c.h * 0.4,
      ]);
    }
    const top: V3 = [base[0], base[1], base[2] + c.h];
    if (b.state.pump > 0) {
      plumeExtent(k, top, [0, 0, 1], c.r, 0.32 * H * b.state.pump, pts);
    }
    outflow.push((w) =>
      outflowFrom(
        w.flow,
        k,
        top,
        [0, 0, 1],
        c.r,
        0.32 * H * w.pump,
        b.seed + i,
      ),
    );
  }
  els.push(group({ key: "oscula" }, chimneys));
  const moved = new Slots<Water>();
  els.push(
    moved.slot((w) =>
      w.pump > 0
        ? [
            path(outlines(inflowOn(w.flow, k, sheet, 1, 30, 300, 0.05, 0.85)), {
              key: "inflow",
              fill: b.colors.water,
              stroke: null,
              opacity: 0.9,
            }),
            path(outlines(outflow.flatMap((f) => f(w))), {
              key: "outflow",
              fill: b.colors.water,
              stroke: null,
              opacity: 0.9,
            }),
          ]
        : undefined,
    ),
  );
  anchors.body = onPage(k, sheet.at(0.72, 0.45));
  anchors.rock = onPage(k, [
    reach(-Math.PI / 2) * 0.2,
    -reach(-Math.PI / 2) * 1.1,
    0,
  ]);
  anchors.ostia = onPage(k, sheet.at(0.8, 0.3));
  anchors.base = anchors.rock;
  return { els, pts, anchors, slots: moved };
}

function branchDrawing(b: SpongeBuild): Drawing {
  const cam = cameraFrom(b.view === "above" ? 90 : ELEVATION.branching);
  const k = lookOf(b);
  const limbs = limbsOf(b).map((l) => resampled(l, (b.q.width * H) / 2.2));
  const thin = b.q.thickness;
  const L = lightIn(k);
  const tone = tonerOf();
  const items: Drawn[] = [];
  const all: { limb: number; j: number; st: Station[]; style: Piece[] }[] = [];
  const stations = limbs.map((l) => {
    // A rounded tip: the last stations close over a half disc.
    const pts = [...l.pts];
    const r = [...l.r];
    const last = pts.at(-1)!;
    const d = norm3(sub3(last, pts.at(-2)!));
    const rr = r.at(-1)!;
    for (let i = 1; i <= 4; i++) {
      const t = (i / 4) * (Math.PI / 2);
      pts.push(add3(last, scale3(d, rr * Math.sin(t) * 0.8)));
      r.push(Math.max(0.004, rr * Math.cos(t)));
    }
    return framed(
      pts,
      r.map((x) => x * thin),
      r,
      0,
    );
  });
  const depths: number[] = [];
  stations.forEach((st) => st.forEach((s) => depths.push(depthOf(cam, s.p))));
  const d0 = Math.min(...depths);
  const d1 = Math.max(...depths);
  const styles = stations.map((st) =>
    st.slice(0, -1).map((s0, j) => {
      const s1 = st[j + 1]!;
      const ang = (s: Station): number =>
        Math.atan2(dot3(L, s.l), dot3(L, s.u)) / DEG;
      const a0 = ang(s0);
      const a1 = ang(s1);
      const near = ((depthOf(cam, s0.p) - d0) / (d1 - d0 || 1)) * 2 - 1;
      return {
        part: "branches",
        skin: b.colors.body,
        tone: 0.35 * near,
        pieces: [
          strip(
            "branchesLight",
            "lit",
            tonesOf(b.colors.body).lit,
            a0 - 50,
            a0 + 35,
            a1 - 50,
            a1 + 35,
          ),
          strip(
            "branchesShade",
            "shade",
            tonesOf(b.colors.body).shade,
            a0 + 120,
            a0 + 240,
            a1 + 120,
            a1 + 240,
          ),
        ],
      };
    }),
  );
  stations.forEach((st, limb) => {
    for (let j = 0; j + 1 < st.length; j++) {
      const a = project(cam, st[j]!.p);
      const c = project(cam, st[j + 1]!.p);
      const first = j === 0 && limbs[limb]!.parent >= 0;
      items.push({
        index: items.length,
        a,
        b: c,
        r: Math.max(st[j]!.rx, st[j]!.ry),
        da: depthOf(cam, first ? st[Math.min(st.length - 1, 2)]!.p : st[j]!.p),
        db: depthOf(cam, st[j + 1]!.p),
        at: limb * 1000 + j,
        reach: 1.5,
      });
      all.push({ limb, j, st, style: styles[limb]![j]!.pieces });
    }
  });
  const { order } = drawOrder(items);
  const drawnBy = stations.map((st, limb) =>
    drawSegments(
      cam,
      st,
      styles[limb]!,
      st.slice(0, -1).map((_, j) => j),
      new Map(),
      tone,
      b.outline,
    ),
  );
  const els: Element[] = [];
  const pts: Vec[] = [];
  // Oscula: small dark openings in a row along each limb's face toward the viewer.
  const osc = new Map<string, Vec[][]>();
  const jets: { p: V3; n: V3 }[] = [];
  const rnd = seeded(b.seed + 5);
  const spacing = 2.2 * b.q.osculum * H;
  stations.forEach((st, limb) => {
    let since = spacing * rnd();
    for (let j = 1; j + 5 < st.length; j++) {
      since += Math.hypot(
        ...(sub3(st[j]!.p, st[j - 1]!.p) as [number, number, number]),
      );
      if (since < spacing) {
        continue;
      }
      since = 0;
      const s = st[j]!;
      for (const side of [-1, 1] as const) {
        const off = side * 0.45;
        const n = norm3(
          add3(scale3(s.l, Math.cos(off)), scale3(s.u, Math.sin(off))),
        );
        const p = add3(
          s.p,
          add3(
            scale3(s.l, s.rx * 0.98 * Math.cos(off)),
            scale3(s.u, s.ry * 0.98 * Math.sin(off)),
          ),
        );
        jets.push({ p, n });
        const d = discOn(k, p, n, (b.q.osculum * H) / 2, 8);
        if (d !== null && d.facing > 0.3) {
          const keyOf = `${limb}/${j}`;
          osc.set(keyOf, [...(osc.get(keyOf) ?? []), d.pts]);
        }
      }
    }
  });
  for (const i of order) {
    const it = all[i]!;
    const el = drawnBy[it.limb]!.get(it.j)!;
    const extra = osc.get(`${it.limb}/${it.j}`);
    els.push(
      group({ key: `b${it.limb}s${it.j}` }, [
        el,
        ...(extra === undefined
          ? []
          : [
              filled(b)(
                "oscula",
                outlines(extra),
                toned(b.colors.inside, -0.15),
              ),
            ]),
      ]),
    );
    const s0 = it.st[it.j]!;
    const s1 = it.st[it.j + 1]!;
    for (const s of [s0, s1]) {
      const c = project(cam, s.p);
      const r = Math.max(s.rx, s.ry);
      pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
    }
  }
  const anchors: Record<string, Vec> = {};
  const trunk = stations[0]!;
  anchors.base = project(cam, trunk[0]!.p);
  anchors.stalk = project(cam, trunk[Math.min(trunk.length - 1, 3)]!.p);
  // The highest tip.
  let tip = trunk.at(-1)!.p;
  for (const st of stations) {
    if (st.at(-1)!.p[2] > tip[2]) {
      tip = st.at(-1)!.p;
    }
  }
  anchors.tip = project(cam, tip);
  const mid = stations[Math.min(stations.length - 1, 1)]!;
  anchors.body = project(cam, mid[Math.floor(mid.length / 2)]!.p);
  const [first] = osc.values();
  if (first !== undefined) {
    const p = first[0]!;
    anchors.osculum = [
      p.reduce((s, q) => s + q[0], 0) / p.length,
      p.reduce((s, q) => s + q[1], 0) / p.length,
    ];
  }
  anchors.ostia = anchors.body;
  if (b.state.pump > 0) {
    // How far the jets reach, whatever the phase, for the layout box.
    const len = 0.09 * H * b.state.pump;
    jets.forEach(({ p, n }, i) => {
      if (i % 6 === 0) {
        pts.push(
          project(
            cam,
            add3(p, scale3(norm3(add3(n, [0, 0, 0.6])), len * 1.15)),
          ),
        );
      }
    });
  }
  const moved = new Slots<Water>();
  els.push(
    moved.slot((w) => {
      if (w.pump <= 0 || jets.length === 0) {
        return undefined;
      }
      // Water jets out of every sixth osculum, square to the branch, and
      // rises as it slows.
      const out: Vec[][] = [];
      const len = 0.09 * H * w.pump;
      jets.forEach(({ p, n }, i) => {
        if (i % 6 !== 0) {
          return;
        }
        const ph = (((w.flow + i * 0.37) % 1) + 1) % 1;
        const way = norm3(add3(n, [0, 0, 0.6 * ph]));
        const at = add3(p, scale3(way, len * (0.15 + ph)));
        const back = add3(at, scale3(way, -0.035));
        out.push(
          capsulePts(project(cam, at), project(cam, back), 0.009, 0.005, 4),
        );
      });
      return path(outlines(out), {
        key: "outflow",
        fill: b.colors.water,
        stroke: null,
        opacity: 0.9,
      });
    }),
  );
  return { els, pts, anchors, slots: moved };
}

// ----- Cut down the axis ----------------------------------------------------------------------

/** A sponge cut down its axis, seen square on: its wall and canals, as a section shows them. */
function alongDrawing(b: SpongeBuild): Drawing {
  if (b.form === "encrusting") {
    return crustSection(b);
  }
  if (b.form === "branching") {
    return branchSection(b);
  }
  return cupSection(b);
}

/** A run of points mirrored across the axis, reversed. */
const mirror = (pts: readonly Vec[]): Vec[] =>
  pts.map(([x, y]): Vec => [-x, y]).toReversed();

/** The canal system's parts drawn within a band of wall: from its inner face (w 0) to its outer (w 1), z from z0 to z1. */
interface Band {
  /** A point a share `w` across the wall at height `zz`, on the right. */
  readonly at: (zz: number, w: number) => Vec;
  readonly z0: number;
  readonly z1: number;
  /** The wall's thickness at a height. */
  readonly thick: (zz: number) => number;
}

/** The marks of a canal system in a band, and the paths the water takes through it. */
interface Canals {
  readonly incurrent: Vec[][];
  readonly excurrent: Vec[][];
  /** Radial canals or chambers, lined with choanocytes. */
  readonly lined: Vec[][];
  readonly chambers: Vec[][];
  readonly lining: Vec[][];
  readonly ostia: Vec[][];
  /** The water's ways through the wall, outside to the cavity, each with its speeds. */
  readonly ways: { pts: Vec[]; speeds: number[] }[];
  /** Tufts of spicules standing out of the skin. */
  readonly tufts: Vec[][];
}

/** A canal as a band of points `half` wide either side of its centerline. */
function canalOutline(
  line: readonly Vec[],
  half: (t: number) => number,
): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  const n = line.length - 1;
  for (let i = 0; i <= n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / d;
    const ny = (c[0] - a[0]) / d;
    const h = half(i / n);
    left.push([line[i]![0] + nx * h, line[i]![1] + ny * h]);
    right.push([line[i]![0] - nx * h, line[i]![1] - ny * h]);
  }
  return [...left, ...right.toReversed()];
}

const ringAt = (c: Vec, r: number, n = 10): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    c[0] + r * Math.cos((i / n) * TAU),
    c[1] + r * Math.sin((i / n) * TAU),
  ]);

/** The canals of a band of wall, by the system. */
function canalsIn(
  b: SpongeBuild,
  band: Band,
  side: 1 | -1,
  spacing?: number,
): Canals {
  const out: Canals = {
    incurrent: [],
    excurrent: [],
    lined: [],
    chambers: [],
    lining: [],
    ostia: [],
    ways: [],
    tufts: [],
  };
  const flip = (p: Vec): Vec => [side * p[0], p[1]];
  const at = (zz: number, w: number): Vec => flip(band.at(zz, w));
  const span = band.z1 - band.z0;
  const mean = band.thick((band.z0 + band.z1) / 2);
  const rnd = seeded(b.seed + (side > 0 ? 1 : 2));
  if (b.canals === "asconoid") {
    // Pores straight through a thin wall, which choanocytes line inside.
    const gap = Math.max(mean * 2.2, span / 26);
    for (let zz = band.z0 + gap / 2; zz < band.z1; zz += gap) {
      const t = band.thick(zz);
      const line = [at(zz, 1.08), at(zz, -0.05)];
      out.ostia.push(canalOutline(line, () => t * 0.22));
      out.ways.push({
        pts: [
          at(zz + gap * 0.3, 2.6),
          at(zz, 1.2),
          ...line,
          at(zz + gap * 0.2, -0.6),
        ],
        speeds: [1, 1, 1.4, 1.4, 1],
      });
    }
    const lin: Vec[] = [];
    const lout: Vec[] = [];
    for (let i = 0; i <= 40; i++) {
      const zz = lerp(band.z0, band.z1, i / 40);
      lin.push(at(zz, 0));
      lout.push(at(zz, 0.28));
    }
    out.lining.push([...lin, ...lout.toReversed()]);
    return out;
  }
  if (b.canals === "syconoid") {
    // The wall folded: radial canals from the cavity outward, lined with
    // choanocytes; incurrent canals from the skin inward between them.
    const gap = Math.max(mean * 0.55, span / 60);
    let i = 0;
    for (let zz = band.z0 + gap / 2; zz < band.z1 - gap / 4; zz += gap, i++) {
      const radial = [at(zz, -0.02), at(zz + gap * 0.02, 0.5), at(zz, 0.9)];
      out.lined.push(canalOutline(radial, (t) => gap * lerp(0.3, 0.24, t)));
      const z2 = zz + gap / 2;
      if (z2 < band.z1) {
        const inc = [at(z2, 1.02), at(z2, 0.55), at(z2, 0.12)];
        out.incurrent.push(canalOutline(inc, (t) => gap * lerp(0.13, 0.07, t)));
        if (i % 2 === 0) {
          out.ways.push({
            pts: [
              at(z2 + gap, 1.6),
              ...inc.slice(0, 2),
              at(zz + gap * 0.25, 0.5),
              at(zz, 0.1),
              at(zz + gap * 0.4, -0.5),
            ],
            speeds: [1, 1.5, 1.2, 0.5, 0.8, 1.2],
          });
        }
      }
      // A tuft of spicules at each radial canal's outer end.
      const tip = at(zz, 0.98);
      const outw = at(zz, 1.5);
      const d: Vec = [outw[0] - tip[0], outw[1] - tip[1]];
      out.tufts.push([
        tip,
        [tip[0] + d[0] * 0.7 + gap * 0.15, tip[1] + d[1] * 0.7 + gap * 0.15],
      ]);
    }
    return out;
  }
  // Leuconoid: excurrent canals branch out from the cavity, incurrent
  // canals in from the skin, and small chambers lie where they meet.
  const gap = spacing ?? Math.max(mean * 0.9, span / 14);
  for (let zz = band.z0 + gap * 0.5; zz < band.z1 - gap * 0.2; zz += gap) {
    const t = band.thick(zz);
    const wob = (rnd() - 0.5) * 0.3 * gap;
    const trunk = [at(zz, -0.02), at(zz + wob, 0.32), at(zz + wob * 1.5, 0.52)];
    const big = Math.min(gap * 0.18, t * 0.09);
    out.excurrent.push(canalOutline(trunk, (s) => big * lerp(1, 0.55, s)));
    const twigs: Vec[][] = [];
    for (const dz of [-0.28, 0.28]) {
      const twig = [trunk[2]!, at(zz + wob * 1.5 + dz * gap, 0.66)];
      twigs.push(twig);
      out.excurrent.push(canalOutline(twig, (s) => big * lerp(0.55, 0.35, s)));
    }
    // Incurrent canals from the skin, between the trunks.
    const z2 = zz + gap * 0.5;
    if (z2 < band.z1) {
      const inc = [at(z2, 1.02), at(z2 + wob, 0.78), at(z2 + wob, 0.62)];
      out.incurrent.push(canalOutline(inc, (s) => big * lerp(0.6, 0.4, s)));
      out.ostia.push(ringAt(at(z2, 1.0), big * 0.5, 6));
      for (const dz of [-0.22, 0.22]) {
        out.incurrent.push(
          canalOutline([inc[2]!, at(z2 + dz * gap, 0.55)], () => big * 0.3),
        );
      }
    }
    // Chambers clustered where the twigs end.
    for (const twig of twigs) {
      const e = twig[1]!;
      for (let c = 0; c < 6; c++) {
        const a = (c / 6) * TAU + rnd();
        const rr = big * (0.9 + 0.6 * rnd());
        out.chambers.push(
          ringAt(
            [e[0] + rr * Math.cos(a), e[1] + rr * Math.sin(a)],
            Math.max(0.006, big * 0.32),
            8,
          ),
        );
      }
    }
    if (Math.round((zz - band.z0) / gap) % 2 === 0 && z2 < band.z1) {
      out.ways.push({
        pts: [
          at(z2 + gap * 0.3, 1.7),
          at(z2, 1.05),
          at(z2 + wob, 0.78),
          at(z2 + wob, 0.62),
          twigs[1]![1]!,
          trunk[2]!,
          trunk[1]!,
          trunk[0]!,
          at(zz + gap * 0.3, -0.6),
        ],
        speeds: [1, 1, 1.3, 1.1, 0.35, 0.8, 1.6, 2, 2],
      });
    }
  }
  return out;
}

/**
 * A cup cut down its axis, the near half taken away, seen as the side
 * view sees it: the cut face square across the line of sight, and over
 * it the far half's rim, and its inside through the spongocoel.
 */
function cupSection(b: SpongeBuild): Drawing {
  const cup = cupOf(b.form, b.q, H);
  const k = lookFrom(ELEVATION[b.form]);
  // A point (x, z) of the cut face is (x, 0, z) in space.
  const ce = Math.cos(ELEVATION[b.form] * DEG);
  const pg = (p: Vec): Vec => [p[0], p[1] * ce];
  const on = (ps: readonly (readonly Vec[])[]): Vec[][] =>
    ps.map((l) => l.map(pg));
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const swell = swellOf(b, b.seed);
  // Where the cut meets the skin, its ridges or knobs and all: at the
  // turn 0 on the right and a half turn on the left.
  const along: number[] = [0];
  for (let i = 1; i < cup.outer.length; i++) {
    const [r0, z0] = cup.outer[i - 1]!;
    const [r1, z1] = cup.outer[i]!;
    along.push(along[i - 1]! + Math.hypot(r1 - r0, z1 - z0));
  }
  const skinAt = (a: number): Vec[] =>
    cup.outer.map(([r, zz], i): Vec => [
      r * swell(a, along[i]! / along.at(-1)!),
      zz,
    ]);
  const right: Vec[] = [...skinAt(0), ...cup.rim, ...cup.inner];
  const left: Vec[] = [...skinAt(Math.PI), ...cup.rim, ...cup.inner];
  const face = [...right, ...mirror(left)];
  const cavity = [...cup.inner, ...mirror(cup.inner)];
  const paint = filled(b);
  // The far half, as the side view draws the whole.
  const id = JSON.stringify([b.form, b.q, b.surface, b.ridges, b.seed]);
  const outerSheet = revolved(UPRIGHT, meridianThrough(cup.outer), swell);
  const innerSheet = revolved(UPRIGHT, meridianThrough(cup.inner));
  const cols = b.surface === "smooth" ? 36 : Math.max(48, b.ridges * 5);
  const outer = seen(`cut-o${id}`, k, outerSheet, cols, 40, -1, 0, 0.5);
  const rim = seen(
    `cut-r${id}`,
    k,
    revolved(UPRIGHT, meridianThrough(cup.rim)),
    36,
    8,
    -1,
    0,
    0.5,
  );
  const inner = seen(`cut-i${id}`, k, innerSheet, 36, 30, -1, 0, 0.5);
  els.push(...surfaceEls(b, "body", outer, b.colors.body));
  // The spongocoel's far wall, darker the deeper, over the cut's own
  // outline of it.
  const inside = tonesOf(b.colors.inside);
  els.push(
    group({ key: "spongocoel" }, [
      paint("lining", P.polyline(ccwOf(on([cavity])[0]!), true), inside.shade),
      ...(inner.body.length > 0
        ? [
            path(outlines(inner.body), {
              key: "wall",
              fill: inside.base,
              stroke: null,
            }),
            ...[0.3, 0.55, 0.8].map((t, j) =>
              path(outlines(where(inner, (_i, _u, v) => v - t)), {
                key: `deep${j}`,
                fill: toned(inside.shade, -0.06 * j),
                stroke: null,
                opacity: 0.5,
              }),
            ),
          ]
        : []),
    ]),
  );
  // Apopyles, or an asconoid's pores, opening on that far wall.
  const holes: Vec[][] = [];
  for (let i = 0; i < 70; i++) {
    const [u, v] = r2(i + 11);
    const uu = lerp(0.04, 0.46, u);
    const vv = lerp(0.06, 0.8, v);
    const p = innerSheet.at(uu, vv);
    let n = normalOf(innerSheet, uu, vv);
    if (dot3(n, k.v) < 0) {
      n = scale3(n, -1);
    }
    const ri = Math.hypot(p[0], p[1]);
    const r = Math.min(0.022, 0.12 * ri) * (b.canals === "asconoid" ? 0.6 : 1);
    const d = discOn(k, add3(p, scale3(n, 0.002)), n, r, 8);
    if (d !== null && d.facing > 0.2) {
      holes.push(d.pts);
    }
  }
  if (holes.length > 0) {
    els.push(
      path(outlines(holes), {
        key: b.canals === "asconoid" ? "pores" : "apopyles",
        fill: toned(inside.shade, -0.12),
        stroke: null,
      }),
    );
  }
  els.push(...surfaceEls(b, "rim", rim, toned(b.colors.body, 0.04)));
  els.push(
    paint("mesohyl", P.polyline(ccwOf(on([face])[0]!), true), b.colors.mesohyl),
  );
  // The skin: a thin line round the outside.
  els.push(
    path(
      [
        ...P.polyline(on([skinAt(0)])[0]!),
        ...P.polyline(on([mirror(skinAt(Math.PI))])[0]!),
      ],
      {
        key: "pinacoderm",
        fill: null,
        stroke: toned(b.colors.body, -0.05),
        width: 0.016,
        join: "round",
      },
    ),
  );
  // The canals, either side.
  const thick = (zz: number): number =>
    knottedOuter(cup, zz) - knottedInner(cup, zz);
  const band: Band = {
    at: (zz, w) => [lerp(knottedInner(cup, zz), knottedOuter(cup, zz), w), zz],
    z0: cup.floor + 0.04,
    z1: cup.h - 0.03,
    thick,
  };
  const both = [canalsIn(b, band, 1), canalsIn(b, band, -1)];
  // Under the spongocoel, a leuconoid body is canals and chambers too:
  // their excurrent canals gather into one up the axis, which opens in
  // the spongocoel's floor.
  const gather = 0.022;
  const deep = b.canals === "leuconoid" && cup.floor > 0.2;
  if (deep) {
    const mid = (band.z0 + band.z1) / 2;
    const gap = Math.max(thick(mid) * 0.9, (band.z1 - band.z0) / 14);
    const under: Band = {
      at: (zz, w) => [lerp(gather, knottedOuter(cup, zz), w), zz],
      z0: 0.04,
      z1: cup.floor - 0.02,
      thick: (zz) => knottedOuter(cup, zz) - gather,
    };
    for (const side of [1, -1] as const) {
      const c = canalsIn(b, under, side, gap);
      both.push({
        ...c,
        ways: c.ways.map((w) => {
          const last = w.pts.at(-2)!;
          return {
            pts: [...w.pts.slice(0, -1), [0, last[1]], [0, cup.floor + 0.04]],
            speeds: [...w.speeds.slice(0, -1), 2, 2.4],
          };
        }),
      });
    }
  }
  const join = (key: keyof Canals): Vec[][] =>
    on(both.flatMap((c) => c[key] as Vec[][]));
  const water = mix(b.colors.water, b.colors.mesohyl, 0.35);
  if (join("lining").length > 0) {
    els.push(
      path(outlines(join("lining")), {
        key: "choanoderm",
        fill: b.colors.chamber,
        stroke: null,
      }),
    );
  }
  if (join("lined").length > 0) {
    els.push(
      path(outlines(join("lined")), {
        key: "radialCanals",
        fill: b.colors.chamber,
        stroke: null,
      }),
    );
  }
  if (join("incurrent").length > 0) {
    els.push(
      path(outlines(join("incurrent")), {
        key: "incurrentCanals",
        fill: water,
        stroke: null,
      }),
    );
  }
  const excurrent = join("excurrent");
  if (deep) {
    excurrent.push(
      ...on([
        canalOutline(
          [
            [0, 0.06],
            [0, cup.floor + 0.01],
          ],
          (t) => gather * lerp(0.7, 1.2, t),
        ),
      ]),
    );
  }
  if (excurrent.length > 0) {
    els.push(
      path(outlines(excurrent), {
        key: "excurrentCanals",
        fill: toned(water, -0.06),
        stroke: null,
      }),
    );
  }
  if (join("chambers").length > 0) {
    els.push(
      path(outlines(join("chambers")), {
        key: "chambers",
        fill: b.colors.chamber,
        stroke: null,
      }),
    );
  }
  if (join("ostia").length > 0) {
    els.push(
      path(outlines(join("ostia")), {
        key: "ostia",
        fill: water,
        stroke: null,
      }),
    );
  }
  if (join("tufts").length > 0) {
    els.push(
      path(
        join("tufts").flatMap((t) => P.polyline(t)),
        {
          key: "spicules",
          fill: null,
          stroke: b.colors.spicule,
          width: 0.006,
          cap: "round",
        },
      ),
    );
  }
  const pts: Vec[] = [
    ...on([face])[0]!,
    ...pointsOf(rim.body),
    ...pointsOf(inner.body),
    ...pointsOf(outer.body),
  ];
  if (b.q.fringe > 0) {
    // The far half of the crown of spicules round the osculum.
    const crown: P.Path[] = [];
    const many = Math.round(56 * (cup.ro / 0.12));
    for (let j = 0; j < many; j++) {
      const a = ((j + 0.5 * (j % 2)) / many) * TAU;
      if (Math.sin(a) < 0) {
        continue;
      }
      const len = b.q.fringe * H * (0.8 + 0.4 * ((j * 0.618) % 1));
      const base: V3 = [
        cup.ro * 1.05 * Math.cos(a),
        cup.ro * 1.05 * Math.sin(a),
        cup.h,
      ];
      const tip = add3(base, [
        0.22 * len * Math.cos(a),
        0.22 * len * Math.sin(a),
        len,
      ]);
      crown.push(P.polyline([onPage(k, base), onPage(k, tip)]));
      pts.push(onPage(k, tip));
    }
    els.push(
      path(crown.flat(), {
        key: "fringe",
        fill: null,
        stroke: mix(b.colors.spicule, b.colors.body, 0.25),
        width: 0.008,
        cap: "round",
      }),
    );
  }
  // The water's way: in through the wall, up the cavity, out the osculum.
  const plume = cup.h + 0.45 * H;
  const moved = new Slots<Water>();
  els.push(
    moved.slot((at) => {
      if (at.pump <= 0) {
        return undefined;
      }
      const specks: Vec[][] = [];
      const out: Vec[][] = [];
      const rise = (from: Vec): Vec[] => [
        from,
        [from[0] * 0.6, lerp(from[1], cup.h, 0.5)],
        [from[0] * 0.3, cup.h],
        [from[0] * 0.4, plume],
      ];
      for (const c of both) {
        for (const w of c.ways) {
          const last = w.pts.at(-1)!;
          const way = [...w.pts, ...rise(last).slice(1)];
          const speeds = [...w.speeds, 3, 4, 7];
          for (const sp of specksAlong(way, 0.5, at.flow, speeds)) {
            const fast = sp.s > (w.pts.length - 1) / (way.length - 1);
            (fast ? out : specks).push(
              ringAt(pg(sp.p), fast ? 0.011 : 0.009, 6),
            );
          }
        }
      }
      return [
        path(outlines(specks), {
          key: "inflow",
          fill: b.colors.water,
          stroke: null,
        }),
        path(outlines(out), {
          key: "outflow",
          fill: b.colors.water,
          stroke: null,
        }),
      ];
    }),
  );
  pts.push(pg([0, plume]));
  anchors.osculum = pg([0, cup.h]);
  anchors.spongocoel = pg([0, lerp(cup.floor, cup.h, 0.45)]);
  anchors.wall = pg(band.at(lerp(band.z0, band.z1, 0.55), 0.5));
  anchors.pinacoderm = pg([knottedOuter(cup, cup.h * 0.4), cup.h * 0.4]);
  anchors.base = [0, 0];
  anchors.body = anchors.wall;
  return { els, pts, anchors, slots: moved };
}

/** A cup's outer radius at a height, read off its meridian. */
function knottedOuter(cup: Cup, zz: number): number {
  return readR(cup.outer, zz);
}
function knottedInner(cup: Cup, zz: number): number {
  return readR(cup.inner, zz);
}
function readR(m: readonly Vec[], zz: number): number {
  for (let i = 0; i + 1 < m.length; i++) {
    const [r0, z0] = m[i]!;
    const [r1, z1] = m[i + 1]!;
    if ((zz - z0) * (zz - z1) <= 0 && z0 !== z1) {
      return lerp(r0, r1, (zz - z0) / (z1 - z0));
    }
  }
  return 0;
}

/**
 * A crust cut through its first chimney, square across the line of
 * sight, the near part taken away: seen as the side view sees it, the
 * cut face, and beyond it the rest of the crust, its rock and the
 * chimneys behind.
 */
function crustSection(b: SpongeBuild): Drawing {
  const k = lookFrom(ELEVATION.encrusting);
  const t = b.q.thickness * H;
  const reach = reachOf(b);
  const sheet = crustSheet(b);
  const id = JSON.stringify([b.q, b.seed]);
  const all = chimneysOf(b);
  const first = all[0]!;
  const y0 = first.at[1];
  // A point (x, z) of the cut face is (x, y0, z) in space.
  const fp = (p: Vec): Vec => onPage(k, [p[0], y0, p[1]]);
  const on = (ps: readonly (readonly Vec[])[]): Vec[][] =>
    ps.map((l) => l.map(fp));
  const sunk = t * 0.25;
  const down = (p: Vec): Vec => [p[0], p[1] - sunk];
  const top = heightOver(reach, t, CRUST_EDGE, reliefOf(b));
  const rockTop = heightOver(rockReach(reach), t * 0.4, 0.5, () => 0);
  // Where the cut leaves the crust, and the rock, either side.
  const edge = (
    inside: (x: number) => boolean,
    x: number,
    side: 1 | -1,
  ): number => {
    let lo = x;
    let hi = x + side * 2 * H;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (inside(m)) {
        lo = m;
      } else {
        hi = m;
      }
    }
    return lo;
  };
  const within = (r: (a: number) => number) => (x: number) =>
    Math.hypot(x, y0) < r(Math.atan2(y0, x));
  const [xl, xr] = [-1, 1].map((sd) =>
    edge(within(reach), first.at[0], sd as 1 | -1),
  ) as [number, number];
  const [rl, rr] = [-1, 1].map((sd) =>
    edge(within(rockReach(reach)), first.at[0], sd as 1 | -1),
  ) as [number, number];
  const els: Element[] = [];
  const pts: Vec[] = [];
  // What is beyond the cut, kept while the water moves.
  const far = kept(`crust-cut:${id}:${b.colors.body}:${b.colors.rock}`, () => {
    const behind = (sh: Sheet) => (_i: number, u: number, v: number) =>
      sh.at(u, v)[1] - y0;
    const part = (s: Surface, sh: Sheet) => masked(s, behind(sh));
    const rockSheet = crust(rockReach(reach), t * 0.4, 0.5);
    const rock = seen(`rock${id}`, k, rockSheet, 96, 16, 1);
    const skin = seen(`crust${id}`, k, sheet, 120, 40, 1);
    return {
      rock: part(rock, rockSheet),
      skin: part(skin, sheet),
      pits: pitsOn(b, k, sheet, (p) => p[1] > y0 + 0.01),
    };
  });
  const paint = filled(b);
  const mapDown = (ps: Vec[][]): Vec[][] => ps.map((l) => l.map(down));
  els.push(
    group({ key: "rock" }, [
      ...(far.rock.body.length > 0
        ? surfaceEls(b, "slab", far.rock, b.colors.rock, down)
        : []),
      paint(
        "cut",
        P.polyline(
          ccwOf(
            mapDown(
              on([
                [
                  [rl, 0],
                  ...Array.from({ length: 41 }, (_, i): Vec => {
                    const x = lerp(rl, rr, i / 40);
                    return [x, rockTop(x, y0)];
                  }),
                  [rr, 0],
                ],
              ]),
            )[0]!,
          ),
          true,
        ),
        toned(b.colors.rock, -0.08),
      ),
    ]),
  );
  pts.push(
    ...pointsOf(mapDown(far.rock.body)),
    down(fp([rl, 0])),
    down(fp([rr, 0])),
  );
  if (far.skin.body.length > 0) {
    els.push(
      group({ key: "crust" }, surfaceEls(b, "body", far.skin, b.colors.body)),
    );
    pts.push(...pointsOf(far.skin.body));
  }
  if (far.pits.length > 0) {
    els.push(
      path(outlines(far.pits), {
        key: "pores",
        fill: toned(b.colors.body, -0.13),
        stroke: null,
        opacity: 0.8,
      }),
    );
  }
  // The chimneys beyond the cut, far to near, and the far half of the
  // one it goes through.
  const stands = all
    .map((c, i) => ({ c, i, ...chimneyCup(b, c, sheet, reach) }))
    .filter(({ c, i }) => i === 0 || c.at[1] - y0 > c.r * 3)
    .toSorted((x, y) => dot3(x.base, k.v) - dot3(y.base, k.v));
  const chimneys: Element[] = [];
  const outflow: ((w: Water) => Vec[][])[] = [];
  for (const { c, i, base, cup, f } of stands) {
    const one = chimneyEls(b, k, id, i, { cup, f }, i === 0);
    chimneys.push(group({ key: `chimney${i}` }, one.els));
    pts.push(...one.pts);
    if (i !== 0) {
      const top: V3 = [base[0], base[1], base[2] + c.h];
      if (b.state.pump > 0) {
        plumeExtent(k, top, [0, 0, 1], c.r, 0.32 * H * b.state.pump, pts);
      }
      outflow.push((w) =>
        outflowFrom(
          w.flow,
          k,
          top,
          [0, 0, 1],
          c.r,
          0.32 * H * w.pump,
          b.seed + i,
        ),
      );
    }
  }
  els.push(group({ key: "oscula" }, chimneys));
  // The cut face: the crust's thickness along the cut, and the chimney
  // standing on it, hollow down its axis.
  const ch = chimneyCup(b, first, sheet, reach);
  const cx = first.at[0];
  const cz = ch.f.o[2];
  const n = 120;
  const profile: Vec[] = Array.from({ length: n + 1 }, (_, i) => {
    const x = lerp(xl, xr, i / n);
    return [x, top(x, y0)];
  });
  const crustFace: Vec[] = [[xl, 0], ...profile, [xr, 0]];
  const local = (p: Vec): Vec => [cx + p[0], cz + p[1]];
  const side: Vec[] = [...ch.cup.outer, ...ch.cup.rim, ...ch.cup.inner];
  const chimneyFace = [...side, ...mirror(side)].map(local);
  const hole = [...ch.cup.inner, ...mirror(ch.cup.inner)].map(local);
  els.push(
    paint(
      "mesohyl",
      [
        ...P.polyline(ccwOf(on([crustFace])[0]!), true),
        ...P.polyline(ccwOf(on([chimneyFace])[0]!), true),
      ],
      b.colors.mesohyl,
    ),
  );
  els.push(
    path(P.polyline(ccwOf(on([hole])[0]!), true), {
      key: "osculum",
      fill: toned(b.colors.inside, -0.2),
      stroke: null,
    }),
  );
  els.push(
    path(
      [
        ...P.polyline(on([profile])[0]!),
        ...P.polyline(on([ch.cup.outer.map(local)])[0]!),
        ...P.polyline(on([mirror(ch.cup.outer).map(local)])[0]!),
      ],
      {
        key: "pinacoderm",
        fill: null,
        stroke: toned(b.colors.body, -0.05),
        width: 0.012,
      },
    ),
  );
  // Canals either side of the chimney, laid out from its axis.
  const r = first.r;
  const band = (sd: 1 | -1): Band => {
    const end = Math.abs((sd > 0 ? xr : xl) - cx) - 0.04;
    return {
      at: (zz, w) => {
        const x = sd * lerp(r * 1.2, end, zz / end);
        return [x, lerp(t * 0.15, top(cx + x, y0) * 0.95, w)];
      },
      z0: 0.02,
      z1: end,
      thick: () => t * 0.8,
    };
  };
  const cs = ([1, -1] as const).map((sd) => canalsAcross(b, band(sd), r, t));
  const shift = (ps: readonly Vec[]): Vec[] =>
    ps.map(([x, z]): Vec => [cx + x, z]);
  const join = (key: keyof Canals): Vec[][] =>
    on(cs.flatMap((c) => (c[key] as Vec[][]).map(shift)));
  const water = mix(b.colors.water, b.colors.mesohyl, 0.35);
  els.push(
    path(
      outlines([
        ...on([
          shift(
            canalOutline(
              [
                [0, t * 0.3],
                [0, cz - 0.004 + ch.cup.floor],
              ],
              () => r * 0.6,
            ),
          ),
        ]),
        ...join("excurrent"),
      ]),
      { key: "excurrentCanals", fill: toned(water, -0.06), stroke: null },
    ),
  );
  if (join("incurrent").length > 0) {
    els.push(
      path(outlines(join("incurrent")), {
        key: "incurrentCanals",
        fill: water,
        stroke: null,
      }),
    );
  }
  if (join("chambers").length > 0) {
    els.push(
      path(outlines(join("chambers")), {
        key: "chambers",
        fill: b.colors.chamber,
        stroke: null,
      }),
    );
  }
  const plume = cz + first.h + 0.35 * H;
  const moved = new Slots<Water>();
  els.push(
    moved.slot((at) => {
      if (at.pump <= 0) {
        return undefined;
      }
      const specks: Vec[][] = [];
      const out: Vec[][] = [];
      for (const c of cs) {
        for (const w of c.ways) {
          const way: Vec[] = [
            ...shift(w.pts),
            [cx, cz + ch.cup.floor],
            [cx, plume],
          ];
          const speeds = [...w.speeds, 4, 7];
          for (const sp of specksAlong(way, 0.5, at.flow, speeds)) {
            const fast = sp.s > (w.pts.length - 1) / (way.length - 1);
            (fast ? out : specks).push(ringAt(fp(sp.p), 0.009, 6));
          }
        }
      }
      return [
        path(outlines(specks), {
          key: "inflow",
          fill: b.colors.water,
          stroke: null,
        }),
        path(outlines([...out, ...outflow.flatMap((f) => f(at))]), {
          key: "outflow",
          fill: b.colors.water,
          stroke: null,
        }),
      ];
    }),
  );
  pts.push(...on([crustFace, chimneyFace])[0]!, fp([cx, plume]));
  const at = lerp(cx, xr, 0.45);
  const anchors: Record<string, Vec> = {
    osculum: fp([cx, cz + first.h]),
    chimney: fp([cx + r * 1.6, cz + first.h * 0.4]),
    wall: fp([at, top(at, y0) * 0.5]),
    body: fp([at, top(at, y0) * 0.5]),
    pinacoderm: fp([lerp(cx, xl, 0.5), top(lerp(cx, xl, 0.5), y0)]),
    rock: down(fp([lerp(cx, rr, 0.6), 0])),
    base: down(fp([lerp(cx, rr, 0.6), 0])),
  };
  return { els, pts, anchors, slots: moved };
}

/** A crust's canals: incurrent from its skin down, excurrent along under them to the chimney. */
function canalsAcross(
  b: SpongeBuild,
  band: Band,
  r: number,
  t: number,
): Canals {
  const c: Canals = {
    incurrent: [],
    excurrent: [],
    lined: [],
    chambers: [],
    lining: [],
    ostia: [],
    ways: [],
    tufts: [],
  };
  const rnd = seeded(b.seed + 9);
  // The main excurrent canal runs low along the crust to the chimney.
  const main: Vec[] = Array.from({ length: 12 }, (_, i) =>
    band.at(lerp(band.z1, band.z0, i / 11), 0.22),
  );
  main.push([band.at(band.z0, 0.22)[0] * 0.4, t * 0.32]);
  const big = t * 0.09;
  c.excurrent.push(canalOutline(main, (s) => big * lerp(0.6, 1, s)));
  const gap = (band.z1 - band.z0) / 9;
  for (let zz = band.z0 + gap * 0.6; zz < band.z1; zz += gap) {
    const inc = [
      band.at(zz, 1.02),
      band.at(zz + (rnd() - 0.5) * gap * 0.3, 0.62),
    ];
    c.incurrent.push(canalOutline(inc, (s) => big * lerp(0.55, 0.35, s)));
    const up = [band.at(zz + gap * 0.5, 0.22), band.at(zz + gap * 0.45, 0.5)];
    c.excurrent.push(canalOutline(up, (s) => big * lerp(0.6, 0.4, s)));
    const e = up[1]!;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + rnd();
      const rr = big * (0.8 + 0.6 * rnd());
      c.chambers.push(
        ringAt(
          [e[0] + rr * Math.cos(a), e[1] + rr * Math.sin(a)],
          Math.max(0.006, big * 0.3),
          8,
        ),
      );
    }
    c.ways.push({
      pts: [
        band.at(zz, 1.6),
        ...inc,
        e,
        up[0]!,
        ...main.filter((p) => Math.abs(p[0]) <= Math.abs(up[0]![0]) + 1e-9),
      ],
      speeds: [
        1,
        1,
        1.2,
        0.4,
        1.4,
        ...main
          .filter((p) => Math.abs(p[0]) <= Math.abs(up[0]![0]) + 1e-9)
          .map(() => 2.2),
      ],
    });
  }
  return c;
}

function branchSection(b: SpongeBuild): Drawing {
  // The end of a finger cut along its length, seven times as long as
  // it is wide, so its canals read at the size a story draws it:
  // canals from the skin in, and excurrent canals running along it to
  // its oscula.
  const w = b.q.width * H;
  const len = Math.min(H * 0.9, w * 7);
  const half = w / 2;
  const els: Element[] = [];
  const n = 40;
  const right: Vec[] = Array.from({ length: n + 1 }, (_, i) => {
    const y = (i / n) * len;
    return [half * (1 - 0.15 * (i / n)), y];
  });
  // A rounded tip.
  const tip: Vec[] = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 8) * Math.PI;
    return [half * 0.85 * Math.cos(a), len + half * 0.85 * Math.sin(a) * 0.9];
  });
  const face = [...right, ...tip.slice(1, -1), ...mirror(right)];
  const paint = filled(b);
  els.push(paint("mesohyl", P.polyline(ccwOf(face), true), b.colors.mesohyl));
  els.push(
    path(
      [
        ...P.polyline(right),
        ...P.polyline(tip),
        ...P.polyline(mirror(right).toReversed()),
      ],
      {
        key: "pinacoderm",
        fill: null,
        stroke: toned(b.colors.body, -0.05),
        width: 0.012,
      },
    ),
  );
  const water = mix(b.colors.water, b.colors.mesohyl, 0.35);
  // An excurrent canal up the middle, opening at oscula on the near face's edge.
  const axis: Vec[] = Array.from({ length: 12 }, (_, i): Vec => [
    0,
    lerp(0.05, len * 0.95, i / 11),
  ]);
  const ex: Vec[][] = [canalOutline(axis, () => half * 0.16)];
  const osc: Vec[] = [];
  const oscula: Vec[][] = [];
  const spacing = 2.2 * b.q.osculum * H;
  let side = 1;
  for (let y = spacing; y < len * 0.9; y += spacing) {
    const r0 = half * (1 - 0.15 * (y / len));
    ex.push(
      canalOutline(
        [
          [0, y],
          [side * r0 * 1.02, y + spacing * 0.15],
        ],
        () => ((b.q.osculum * H) / 2) * 0.8,
      ),
    );
    osc.push([side * r0, y + spacing * 0.15]);
    side = -side;
  }
  els.push(
    path(outlines(ex), {
      key: "excurrentCanals",
      fill: toned(water, -0.06),
      stroke: null,
    }),
  );
  const band = (sd: 1 | -1): Band => ({
    at: (zz, ww) => [
      sd * lerp(half * 0.2, half * (1 - 0.15 * (zz / len)), ww),
      zz,
    ],
    z0: 0.05,
    z1: len * 0.92,
    thick: () => half * 0.8,
  });
  const cs = [
    canalsIn({ ...b, canals: "leuconoid" }, band(1), 1),
    canalsIn({ ...b, canals: "leuconoid" }, band(1), -1),
  ];
  const join = (key: keyof Canals): Vec[][] =>
    cs.flatMap((c) => c[key] as Vec[][]);
  els.push(
    path(outlines(join("incurrent")), {
      key: "incurrentCanals",
      fill: water,
      stroke: null,
    }),
  );
  els.push(
    path(outlines(join("chambers")), {
      key: "chambers",
      fill: b.colors.chamber,
      stroke: null,
    }),
  );
  for (const p of osc) {
    oscula.push(ringAt(p, (b.q.osculum * H) / 2, 8));
  }
  els.push(
    path(outlines(oscula), {
      key: "oscula",
      fill: toned(b.colors.inside, -0.15),
      stroke: null,
    }),
  );
  const moved = new Slots<Water>();
  els.push(
    moved.slot((at) => {
      if (at.pump <= 0) {
        return undefined;
      }
      // A finger's canals are short: two specks on each way at every
      // moment, each running it once a count.
      const lengthOf = (pts: readonly Vec[]): number =>
        pts
          .slice(1)
          .reduce(
            (sum, p, i) =>
              sum + Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]),
            0,
          );
      const dot = half * 0.14;
      const specks: Vec[][] = [];
      for (const c of cs) {
        for (const way of c.ways) {
          const pts = way.pts.slice(0, -1);
          const speeds = way.speeds.slice(0, -1);
          const time = pts
            .slice(1)
            .reduce(
              (sum, p, i) =>
                sum +
                Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]) /
                  ((speeds[i]! + speeds[i + 1]!) / 2),
              0,
            );
          for (const s of specksAlong(pts, time / 2, at.flow, speeds)) {
            specks.push(ringAt(s.p, dot, 6));
          }
        }
      }
      const inflow = path(outlines(specks), {
        key: "inflow",
        fill: b.colors.water,
        stroke: null,
      });
      // Out of each osculum, fast, off the finger's edge.
      const out: Vec[][] = [];
      for (const [x, y] of osc) {
        const jet: Vec[] = [
          [x, y],
          [x + Math.sign(x) * w * 0.6, y + w * 0.15],
          [x + Math.sign(x) * w * 1.3, y + w * 0.4],
        ];
        for (const s of specksAlong(jet, lengthOf(jet) / 2, at.flow)) {
          out.push(ringAt(s.p, dot * 1.2, 6));
        }
      }
      return [
        inflow,
        path(outlines(out), {
          key: "outflow",
          fill: b.colors.water,
          stroke: null,
        }),
      ];
    }),
  );
  const anchors: Record<string, Vec> = {
    osculum: osc[0] ?? [half, len / 2],
    wall: [half * 0.6, len * 0.4],
    body: [half * 0.6, len * 0.4],
    pinacoderm: [-half, len * 0.3],
    base: [0, 0],
    tip: [0, len + half * 0.8],
  };
  return {
    els,
    pts: [
      ...face,
      ...osc.map(([x, y]): Vec => [x + Math.sign(x) * w * 1.4, y + w * 0.45]),
    ],
    anchors,
    slots: moved,
  };
}

// ----- The wall, cell by cell -----------------------------------------------------------

/** How wide the piece of wall drawn is, in micrometers, by the canal system. */
export const WALL_WIDTH: Readonly<Record<CanalSystem, number>> = {
  asconoid: 120,
  syconoid: 320,
  leuconoid: 300,
};

/** Cells and fibers, in micrometers (notebooks/assets.md). */
export const CELLS = {
  /** A choanocyte's body, its collar and its flagellum. */
  choanocyte: 6,
  collar: 5,
  flagellum: 14,
  /** A choanocyte chamber's diameter, in a demosponge. */
  chamber: 30,
  /** A pinacocyte's thickness and its width. */
  pinacocyte: 2.5,
  pinacocyteWidth: 22,
  /** An ostium's width. */
  ostium: 8,
  /** An amoebocyte. */
  amoebocyte: 11,
  /** An oxea's length and thickness. */
  oxea: 240,
  oxeaWidth: 7,
  /** A calcareous triactine's ray. */
  triactine: 70,
  /** A spongin fiber's thickness. */
  spongin: 28,
} as const;

/** A piece of wall magnified to its cells: outside at the top, the canals down to the side the water leaves by. */
function wallDrawing(b: SpongeBuild): Drawing {
  const um = H / WALL_WIDTH[b.canals];
  const W = H;
  const top = b.canals === "asconoid" ? 0.9 : 1.25;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const water = b.colors.water;
  const meso = b.colors.mesohyl;
  const ch = b.colors.chamber;
  const cellColor = toned(meso, -0.12);
  const ink = toned(b.colors.chamber, -0.3);
  const paint = filled(b);
  const moved = new Slots<Water>();
  const ostia: Vec[][] = [];
  const pinacocytes: Vec[][] = [];
  const choanocytes: Vec[][] = [];
  const collars: P.Path[] = [];
  const flagella: ((w: Water) => P.Path)[] = [];
  const canalsIn: Vec[][] = [];
  const canalsOut: Vec[][] = [];
  const chambers: Vec[][] = [];
  const amoebocytes: Vec[][] = [];
  const porocytes: Vec[][] = [];
  const nuclei: Vec[][] = [];
  const spicules: Vec[][] = [];
  const spongin: Vec[][] = [];
  const ways: { pts: Vec[]; speeds: number[] }[] = [];
  /** A choanocyte at `p`, its collar toward `to`. */
  const choanocyte = (p: Vec, to: Vec, n: number): void => {
    const d = Math.hypot(to[0] - p[0], to[1] - p[1]) || 1;
    const ux = (to[0] - p[0]) / d;
    const uy = (to[1] - p[1]) / d;
    const r = (CELLS.choanocyte / 2) * um;
    choanocytes.push(
      Array.from({ length: 10 }, (_, i): Vec => {
        const a = (i / 10) * TAU;
        return [
          p[0] + r * 1.15 * Math.cos(a) * uy + r * 0.9 * Math.sin(a) * ux,
          p[1] - r * 1.15 * Math.cos(a) * ux + r * 0.9 * Math.sin(a) * uy,
        ];
      }),
    );
    // The collar: a ring of microvilli, a funnel opening toward the lumen.
    const c0: Vec = [p[0] + ux * r * 0.8, p[1] + uy * r * 0.8];
    const cl = CELLS.collar * um;
    const w0 = r * 0.45;
    const w1 = r * 0.75;
    collars.push(
      P.polyline([
        [c0[0] - uy * w0, c0[1] + ux * w0],
        [c0[0] + ux * cl - uy * w1, c0[1] + uy * cl + ux * w1],
      ]),
      P.polyline([
        [c0[0] + uy * w0, c0[1] - ux * w0],
        [c0[0] + ux * cl + uy * w1, c0[1] + uy * cl - ux * w1],
      ]),
    );
    // The flagellum, beating as a wave that runs out along it.
    const fl = CELLS.flagellum * um;
    flagella.push((w) =>
      P.smooth(
        Array.from({ length: 14 }, (_, i): Vec => {
          const s = i / 13;
          const amp = r * 0.55 * s * w.pump;
          const off = amp * Math.sin(TAU * (1.2 * s - w.flow * 3) + n);
          return [
            c0[0] + ux * fl * s - uy * off,
            c0[1] + uy * fl * s + ux * off,
          ];
        }),
      ),
    );
  };
  /** A chamber of choanocytes round `c`, opening by its apopyle toward `out`. */
  const chamber = (c: Vec, out: Vec, n: number): void => {
    const R = (CELLS.chamber / 2) * um;
    chambers.push(ringAt(c, R * 1.05, 24));
    const a0 = Math.atan2(out[1] - c[1], out[0] - c[0]);
    const count = 16;
    for (let i = 0; i < count; i++) {
      const a = a0 + ((i + 1) / (count + 1)) * TAU;
      // The apopyle: a gap in the ring facing the excurrent canal.
      if (Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0))) < 0.45) {
        continue;
      }
      const p: Vec = [
        c[0] + R * 0.82 * Math.cos(a),
        c[1] + R * 0.82 * Math.sin(a),
      ];
      choanocyte(p, c, n + i);
    }
  };
  /** A layer of flat cells along a line, with gaps at the ostia. */
  const pinacoderm = (
    y: number,
    x0: number,
    x1: number,
    gaps: readonly number[],
  ): void => {
    const t = CELLS.pinacocyte * um;
    const w = CELLS.pinacocyteWidth * um;
    for (let x = x0; x < x1 - w * 0.3; x += w) {
      const m = x + w / 2;
      if (gaps.some((g) => Math.abs(g - m) < w * 0.55)) {
        continue;
      }
      // Flat on the outside, the skin's surface; bulging inward over
      // its nucleus.
      pinacocytes.push(
        Array.from({ length: 16 }, (_, i): Vec => {
          const a = (i / 16) * TAU;
          const deep = Math.abs(Math.cos(a)) < 0.3 ? 1.6 : 1;
          return [
            m + (w / 2) * 0.96 * Math.cos(a),
            Math.sin(a) > 0
              ? y - t * 0.1 * (1 - Math.sin(a))
              : y - t * 0.1 + 2 * t * deep * Math.sin(a),
          ];
        }),
      );
    }
  };
  const amoeba = (c: Vec, s: number): void => {
    const r = (CELLS.amoebocyte / 2) * um;
    amoebocytes.push(
      Array.from({ length: 14 }, (_, i): Vec => {
        const a = (i / 14) * TAU;
        const k =
          1 + 0.35 * Math.sin(3 * a + s) + 0.2 * Math.sin(5 * a + 2 * s);
        return [c[0] + r * k * Math.cos(a), c[1] + r * k * 0.8 * Math.sin(a)];
      }),
    );
    nuclei.push(ringAt(c, r * 0.35, 8));
  };
  const oxea = (c: Vec, ang: number, len: number): void => {
    const L = len * um;
    const w = (CELLS.oxeaWidth / 2) * um;
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    spicules.push(
      Array.from({ length: 14 }, (_, i): Vec => {
        const t = i < 7 ? i / 6 : (13 - i) / 6;
        const s = (t - 0.5) * L;
        const ww =
          w *
          Math.sqrt(Math.max(0, 1 - Math.pow(2 * t - 1, 6))) *
          (i < 7 ? 1 : -1);
        return [c[0] + ux * s - uy * ww, c[1] + uy * s + ux * ww];
      }),
    );
  };
  const triactine = (c: Vec, ang: number): void => {
    const L = CELLS.triactine * um;
    const w = 2.6 * um;
    for (let k = 0; k < 3; k++) {
      const a = ang + (k * TAU) / 3;
      spicules.push(
        capsulePts(
          c,
          [c[0] + L * Math.cos(a), c[1] + L * Math.sin(a)],
          w,
          w * 0.2,
          4,
        ),
      );
    }
  };
  const background: Vec[] = [
    [-W / 2, 0],
    [W / 2, 0],
    [W / 2, top],
    [-W / 2, top],
  ];
  els.push(paint("mesohyl", P.polyline(ccwOf(background), true), meso));
  if (b.canals === "leuconoid") {
    // Outside at the top. Two incurrent canals run down from ostia and
    // end blind; chambers lie between them and the excurrent canal down
    // the middle, each taking water in through a prosopyle from the
    // incurrent canal and letting it out through its apopyle.
    const yTop = top;
    const xs = [-0.55, 0.55];
    pinacoderm(yTop, -W / 2, W / 2, xs);
    const R = (CELLS.chamber / 2) * um;
    canalsOut.push(
      canalOutline(
        [
          [0, yTop - 0.18],
          [0, 0.5],
          [0, -0.02],
        ],
        (s) => lerp(7, 24, s) * um,
      ),
    );
    for (const [i, x] of xs.entries()) {
      const side = Math.sign(x);
      const w = 18 * um;
      canalsIn.push(
        canalOutline(
          [
            [x, yTop + 0.01],
            [x + side * 0.02, 0.6],
            [x, 0.2],
          ],
          (s) => w * (1 - 0.35 * s),
        ),
      );
      ostia.push(
        canalOutline(
          [
            [x, yTop + 0.02],
            [x, yTop - 0.02],
          ],
          () => (CELLS.ostium / 2) * um * 1.6,
        ),
      );
      for (const [j, y] of [0.98, 0.68, 0.38].entries()) {
        const c: Vec = [side * 0.27, y];
        const outTo: Vec = [0, y - 0.06];
        chamber(c, outTo, 10 * i + 3 * j);
        // A prosopyle from the incurrent canal into the chamber.
        canalsIn.push(
          canalOutline(
            [
              [x, y],
              [c[0] + side * R * 0.9, y],
            ],
            () => 3.5 * um,
          ),
        );
        // The apopyle's short way into the excurrent canal.
        canalsOut.push(
          canalOutline(
            [[c[0] - side * R * 0.9, y - 0.02], outTo],
            () => 6 * um,
          ),
        );
        ways.push({
          pts: [
            [x, yTop + 0.2],
            [x, yTop],
            [x, y],
            c,
            outTo,
            [0, 0.02],
            [0, -0.14],
          ],
          speeds: [1, 1, 1.3, 0.25, 0.8, 1.7, 2],
        });
      }
    }
    anchors.ostium = [xs[0]!, yTop];
    anchors.pinacoderm = [-0.25, yTop];
    anchors.incurrentCanal = [xs[0]!, 0.5];
    anchors.chamber = [-0.27, 0.68];
    anchors.excurrentCanal = [0, 0.2];
  } else if (b.canals === "syconoid") {
    // A radial canal lined with choanocytes, between incurrent canals;
    // prosopyles through the thin walls between.
    const yTop = top;
    pinacoderm(yTop, -W / 2, W / 2, [-0.55, 0.55]);
    const rad = [0];
    const rw = 0.42;
    for (const x of rad) {
      const box: Vec[] = [
        [x - rw / 2, 0],
        [x + rw / 2, 0],
        [x + rw / 2, yTop - 0.14],
        [x - rw / 2, yTop - 0.14],
      ];
      chambers.push(box);
      // Choanocytes lining it, facing in.
      const step = CELLS.choanocyte * um * 1.25;
      let n = 0;
      for (let y = 0.14; y < yTop - 0.2; y += step) {
        choanocyte([x - rw / 2 + 0.03, y], [x, y], n++);
        choanocyte([x + rw / 2 - 0.03, y + step / 2], [x, y + step / 2], n++);
      }
      for (let xx = x - rw / 2 + 0.06; xx < x + rw / 2 - 0.04; xx += step) {
        choanocyte([xx, yTop - 0.17], [xx, 0.6], n++);
      }
    }
    for (const x of [-0.55, 0.55]) {
      canalsIn.push(
        canalOutline(
          [
            [x, yTop],
            [x, 0.1],
          ],
          (s) => lerp(0.13, 0.09, s),
        ),
      );
      ostia.push(
        canalOutline(
          [
            [x, yTop + 0.02],
            [x, yTop - 0.02],
          ],
          () => 0.06,
        ),
      );
      // Prosopyles through to the radial canal.
      for (const y of [0.35, 0.65, 0.95]) {
        canalsIn.push(
          canalOutline(
            [
              [x, y],
              [Math.sign(x) * (rw / 2 - 0.01), y],
            ],
            () => 4 * um,
          ),
        );
        ways.push({
          pts: [
            [x, yTop + 0.2],
            [x, yTop],
            [x, y],
            [Math.sign(x) * (rw / 2), y],
            [Math.sign(x) * 0.08, y - 0.1],
            [0, 0],
            [0, -0.12],
          ],
          speeds: [1, 1.2, 1.1, 0.6, 0.4, 1, 1.4],
        });
      }
    }
    // Tufts of spicules where the radial canal ends under the skin.
    for (let k = -2; k <= 2; k++) {
      oxea([k * 0.03, yTop + 0.1], Math.PI / 2 + k * 0.12, 160);
    }
    anchors.ostium = [-0.55, yTop];
    anchors.pinacoderm = [-0.85, yTop];
    anchors.incurrentCanal = [-0.55, 0.6];
    anchors.chamber = [0, 0.6];
    anchors.excurrentCanal = [0, 0.05];
  } else {
    // Asconoid: a thin wall, porocytes through it, choanocytes inside.
    const yTop = top;
    const inner = 0.25;
    const poros = [-0.6, 0.05, 0.7];
    pinacoderm(yTop, -W / 2, W / 2, poros);
    for (const x of poros) {
      // A porocyte: a tube-shaped cell round its pore.
      const r = 6 * um;
      porocytes.push(
        canalOutline(
          [
            [x, yTop],
            [x, inner + 0.03],
          ],
          () => r * 1.9,
        ),
      );
      ostia.push(
        canalOutline(
          [
            [x, yTop],
            [x, inner],
          ],
          () => r * 0.75,
        ),
      );
      ways.push({
        pts: [
          [x, yTop + 0.25],
          [x, yTop],
          [x, inner],
          [x + 0.1, 0.05],
          [x + 0.15, -0.15],
        ],
        speeds: [1, 1.2, 1.2, 0.8, 1],
      });
    }
    const step = CELLS.choanocyte * um * 1.25;
    let n = 0;
    for (let x = -W / 2 + step / 2; x < W / 2; x += step) {
      if (poros.some((p) => Math.abs(p - x) < step)) {
        continue;
      }
      choanocyte([x, inner], [x, -1], n++);
    }
    chambers.push([
      [-W / 2, 0],
      [W / 2, 0],
      [W / 2, inner - 0.02],
      [-W / 2, inner - 0.02],
    ]);
    anchors.ostium = [poros[1]!, yTop];
    anchors.porocyte = [poros[0]!, (yTop + inner) / 2];
    anchors.pinacoderm = [-0.25, yTop];
    anchors.spongocoel = [0.4, 0.1];
  }
  // The mesohyl's own cells, where no canal is.
  const free: Vec[] =
    b.canals === "asconoid"
      ? [
          [-0.35, 0.62],
          [0.38, 0.55],
          [-0.85, 0.5],
          [0.85, 0.66],
        ]
      : b.canals === "syconoid"
        ? [
            [-0.85, 0.3],
            [-0.33, 0.5],
            [0.33, 0.85],
            [0.86, 0.6],
            [-0.33, 1.05],
            [0.33, 0.25],
          ]
        : [
            [-0.82, 0.92],
            [0.84, 0.45],
            [-0.12, 0.82],
            [0.13, 0.52],
            [-0.84, 0.25],
            [0.8, 1.05],
            [-0.4, 0.12],
          ];
  free.forEach((c, i) => {
    amoeba(c, i * 1.7);
  });
  anchors.amoebocyte = free[0]!;
  // What holds it up, in tracts at the edges of this piece, where they
  // run through the mesohyl and not across its canals.
  const tracts = [-0.86, 0.86];
  if (b.spongin) {
    const w = (CELLS.spongin / 2) * um;
    for (const x of tracts) {
      spongin.push(
        canalOutline(
          [
            [x, -0.05],
            [x + 0.03, top * 0.55],
            [x - 0.02, top + 0.02],
          ],
          () => w,
        ),
      );
    }
    // A cross fiber at the bottom, under the chambers.
    spongin.push(
      canalOutline(
        [
          [-W / 2, 0.1],
          [-0.3, 0.16],
          [0.3, 0.12],
          [W / 2, 0.18],
        ],
        () => w * 0.8,
      ),
    );
    anchors.spongin = [tracts[0]!, top * 0.4];
  }
  if (b.spicules === "siliceous") {
    // Oxeas along each tract, cored in the spongin where there is one.
    for (const x of tracts) {
      for (let k = 0; k < 3; k++) {
        oxea(
          [x + (k - 1) * 0.035, top * (0.3 + 0.22 * k)],
          Math.PI / 2 + (k - 1) * 0.06,
          CELLS.oxea * (0.85 + 0.15 * k),
        );
      }
    }
  } else if (b.spicules === "calcareous") {
    const at: Vec[] =
      b.canals === "asconoid"
        ? [
            [-0.3, 0.6],
            [0.4, 0.65],
          ]
        : [
            [-0.85, 0.7],
            [0.85, 0.45],
            [-0.3, 0.3],
          ];
    at.forEach((c, i) => triactine(c, Math.PI / 2 + i * 0.4));
  }
  // Everything inside the wall is cut to it, so nothing points past it.
  const bx = background.map((p) => p[0]);
  const by = background.map((p) => p[1]);
  const box = [
    Math.min(...bx),
    Math.min(...by),
    Math.max(...bx),
    Math.max(...by),
  ] as const;
  const within = outlinesWithin(...box);
  const shown = spicules
    .map((s) => clipToBox(s, ...box))
    .filter((s) => s.length >= 3);
  if (shown.length > 0) {
    anchors.spicule = shown[0]!.reduce(
      (s, p): Vec => [
        s[0] + p[0] / shown[0]!.length,
        s[1] + p[1] / shown[0]!.length,
      ],
      [0, 0] as Vec,
    );
  }
  const clip = P.polyline(ccwOf(background), true);
  const inner: Element[] = [];
  if (spongin.length > 0) {
    inner.push(
      path(within(spongin), {
        key: "spongin",
        fill: b.colors.spongin,
        stroke: null,
      }),
    );
  }
  if (spicules.length > 0) {
    inner.push(
      path(within(spicules), {
        key: "spicules",
        fill: b.colors.spicule,
        stroke: null,
      }),
    );
  }
  if (canalsOut.length > 0) {
    inner.push(
      path(within(canalsOut), {
        key: "excurrentCanals",
        fill: mix(water, meso, 0.45),
        stroke: null,
      }),
    );
  }
  inner.push(
    path(within(chambers), {
      // An asconoid wall has no chambers: its collar cells line the
      // spongocoel itself.
      key: b.canals === "asconoid" ? "spongocoel" : "chambers",
      fill: mix(water, meso, 0.55),
      stroke: null,
    }),
  );
  if (canalsIn.length > 0) {
    inner.push(
      path(within(canalsIn), {
        key: "incurrentCanals",
        fill: mix(water, meso, 0.45),
        stroke: null,
      }),
    );
  }
  if (porocytes.length > 0) {
    inner.push(
      path(within(porocytes), {
        key: "porocytes",
        fill: cellColor,
        stroke: null,
      }),
    );
  }
  inner.push(
    path(within(amoebocytes), {
      key: "amoebocytes",
      fill: cellColor,
      stroke: null,
    }),
  );
  inner.push(
    path(within(nuclei), {
      key: "nuclei",
      fill: toned(cellColor, -0.25),
      stroke: null,
    }),
  );
  inner.push(
    path(within(choanocytes), { key: "choanocytes", fill: ch, stroke: null }),
  );
  inner.push(
    path(collars.flat(), {
      key: "collars",
      fill: null,
      stroke: toned(ch, -0.28),
      width: 0.005,
      cap: "round",
    }),
  );
  inner.push(
    moved.slot((w) =>
      path(
        flagella.flatMap((f) => f(w)),
        {
          key: "flagella",
          fill: null,
          stroke: ink,
          width: 0.004,
          cap: "round",
        },
      ),
    ),
  );
  els.push(group({ key: "cells", clip }, inner));
  els.push(
    path(within(pinacocytes), {
      key: "pinacocytes",
      fill: toned(b.colors.body, 0.02),
      stroke: null,
    }),
  );
  els.push(
    path(within(ostia), {
      key: "ostia",
      fill: mix(water, meso, 0.3),
      stroke: null,
    }),
  );
  els.push(
    moved.slot((at) => {
      if (at.pump <= 0) {
        return undefined;
      }
      const specks: Vec[][] = [];
      for (const w of ways) {
        for (const s of specksAlong(w.pts, 0.42, at.flow, w.speeds)) {
          specks.push(ringAt(s.p, 0.008, 6));
        }
      }
      return path(outlines(specks), {
        key: "water",
        fill: b.colors.water,
        stroke: null,
      });
    }),
  );
  anchors.choanocyte =
    choanocytes[0] === undefined
      ? [0, 0]
      : choanocytes[0].reduce(
          (s, p): Vec => [s[0] + p[0] / 10, s[1] + p[1] / 10],
          [0, 0] as Vec,
        );
  anchors.mesohyl = [W * 0.38, top * 0.55];
  anchors.body = anchors.mesohyl;
  return {
    els,
    pts: [...background, [0, top + 0.25], [0, -0.15]],
    anchors,
    slots: moved,
  };
}

// ----- Drawing ----------------------------------------------------------------------------

const DRAWINGS = new Map<string, Drawing>();

/**
 * The drawing, its water as slots. The flow and the pump move only the
 * water, so one drawing serves every flow and pump: drawn pumping, its
 * points reach as far as the water does, which is what the layout box,
 * taken over every mood, holds.
 */
function drawingOf(given: SpongeBuild): Drawing {
  const { turn: _t, facing: _f, flow: _flow, state: _state, ...rest } = given;
  const key = JSON.stringify(rest);
  const hit = DRAWINGS.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const b: SpongeBuild = { ...given, flow: 0, state: SPONGE_MOODS.pumping! };
  const d =
    b.section === "along"
      ? alongDrawing(b)
      : b.section === "wall"
        ? wallDrawing(b)
        : isCup(b.form)
          ? cupDrawing(b)
          : b.form === "encrusting"
            ? crustDrawing(b)
            : branchDrawing(b);
  if (DRAWINGS.size > 48) {
    DRAWINGS.clear();
  }
  DRAWINGS.set(key, d);
  return d;
}

function turnedX(turnNow: NonNullable<SpongeBuild["turn"]>, x: number): number {
  const { squash, about, shift } = turnNow;
  return about + squash * (x + shift - about);
}

function placed(b: SpongeBuild, p: Vec): Vec {
  const x = b.facing === "left" ? -p[0] : p[0];
  return [b.turn === undefined ? x : turnedX(b.turn, x), p[1]];
}

/** A sponge as kept: its elements, the water as slots, and how to pose them. */
interface Rig {
  readonly els: Element[];
  readonly pose: (w: Water) => Element[];
}

/** Rigs by drawing, then by how they are turned and keyed. */
const RIGS = new WeakMap<Drawing, Map<string, Rig>>();

/** The rig a sponge's render keeps apart, by its kept elements. */
const KEPT = new WeakMap<readonly Element[], Rig>();

function rigOf(b: SpongeBuild, rootKey: string): Rig {
  const d = drawingOf(b);
  const how = JSON.stringify([rootKey, b.facing, b.turn]);
  const rigs = RIGS.get(d) ?? new Map<string, Rig>();
  RIGS.set(d, rigs);
  let rig = rigs.get(how);
  if (rig !== undefined) {
    return rig;
  }
  const slots = d.slots ?? new Slots<Water>();
  const flip = b.facing === "left" ? -1 : 1;
  const squash = b.turn?.squash ?? 1;
  const root = (all: readonly Element[]): Element =>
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
    );
  // The silhouette takes in what the outer water does not: in the
  // wall's magnified cells, the flagella and the water in the canals,
  // which move, so it is drawn with them there.
  const outer = (els: readonly Element[]): Element[] =>
    els.filter(
      (e) => e.key !== "inflow" && e.key !== "outflow" && e.key !== "fringe",
    );
  const { outline } = b;
  if (outline !== undefined && b.section === "wall") {
    rig = {
      els: d.els,
      pose: (w) => {
        const all = slots.posed(d.els, w);
        return [root([silhouette(outer(all), outline), ...all])];
      },
    };
  } else {
    const els = [
      root(
        outline === undefined
          ? d.els
          : [
              silhouette(
                outer(d.els).filter((e) => !slots.has(e)),
                outline,
              ),
              ...d.els,
            ],
      ),
    ];
    rig = { els, pose: (w) => slots.posed(els, w) };
  }
  rigs.set(how, rig);
  return rig;
}

export function drawSponge(b: SpongeBuild, rootKey = "sponge"): Element[] {
  return rigOf(b, rootKey).pose({ flow: b.flow, pump: b.state.pump });
}

/**
 * A sponge's render: the drawing kept apart from the flow and the pump,
 * which move only its water, and the water drawn at them.
 */
function renderSponge(p: Props, ctx: RenderContext): Element[] {
  const { flow: _flow, pump: _pump, ...still } = p;
  const kept = keptPart("sponge", still, ctx, (q, c) => {
    // Read through `q`, never spread: a prop it lacks is still read, and
    // so is weighed when a later frame gives it.
    const rig = rigOf(buildIn(q as Props, c), "sponge");
    KEPT.set(rig.els, rig);
    return rig.els;
  });
  const b = buildIn(p, ctx);
  return (KEPT.get(kept) ?? rigOf(b, "sponge")).pose({
    flow: b.flow,
    pump: b.state.pump,
  });
}

export function spongeAnchors(b: SpongeBuild): Record<string, Vec> {
  const d = drawingOf(b);
  return Object.fromEntries(
    Object.entries(d.anchors).map(([k, p]) => [k, placed(b, p)]),
  );
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/** The layout box: every mood, through the flow, so the drawing never moves. */
export function spongeBounds(
  b: SpongeBuild,
): readonly [number, number, number, number] {
  const { turn: _turn, ...rest } = b;
  const base: SpongeBuild = {
    ...rest,
    facing: "right",
    flow: 0,
    state: SPONGE_MOODS.pumping!,
  };
  const key = JSON.stringify(base);
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    for (const state of Object.values(SPONGE_MOODS)) {
      pts.push(...drawingOf({ ...base, state }).pts);
    }
    const pad = 0.05;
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

const DEFAULT_Q: Readonly<Record<SpongeForm, SpongeProportions>> = {
  vase: {
    width: 0.36,
    base: 0.18,
    osculum: 0.12,
    wall: 0.04,
    depth: 0.88,
    thickness: 0,
    fringe: 0.12,
    chimney: 0,
  },
  barrel: {
    width: 0.9,
    base: 0.6,
    osculum: 0.55,
    wall: 0.1,
    depth: 0.85,
    thickness: 0,
    fringe: 0,
    chimney: 0,
  },
  tubes: {
    width: 0.22,
    base: 0.18,
    osculum: 0.15,
    wall: 0.025,
    depth: 0.85,
    thickness: 0,
    fringe: 0,
    chimney: 0,
  },
  encrusting: {
    width: 0,
    base: 0,
    osculum: 0.03,
    wall: 0,
    depth: 0,
    thickness: 0.05,
    fringe: 0,
    chimney: 0.04,
  },
  branching: {
    width: 0.07,
    base: 0,
    osculum: 0.012,
    wall: 0,
    depth: 0,
    thickness: 0.45,
    fringe: 0,
    chimney: 0,
  },
};

/** The proportions each form has. */
const HAS: Readonly<Record<SpongeForm, readonly (keyof SpongeProportions)[]>> =
  {
    vase: ["width", "base", "osculum", "wall", "depth", "fringe"],
    barrel: ["width", "base", "osculum", "wall", "depth"],
    tubes: ["width", "base", "osculum", "wall", "depth"],
    encrusting: ["osculum", "thickness", "chimney"],
    branching: ["width", "osculum", "thickness"],
  };

const DEFAULT_SIZE: Readonly<Record<SpongeForm, number>> = {
  vase: 3,
  barrel: 100,
  tubes: 40,
  encrusting: 20,
  branching: 20,
};

const proportions = z
  .object({
    width: z.number().min(0.02).max(1.6).optional(),
    base: z.number().min(0.02).max(1.6).optional(),
    osculum: z.number().min(0.004).max(1.2).optional(),
    wall: z.number().min(0.005).max(0.4).optional(),
    depth: z.number().min(0.1).max(0.95).optional(),
    thickness: z.number().min(0.01).max(1).optional(),
    fringe: z.number().min(0).max(0.5).optional(),
    chimney: z.number().min(0).max(0.3).optional(),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(SPONGE_FORMS).default("vase"),
  size: z.number().positive().max(400).optional(),
  proportions,
  canals: z.enum(CANAL_SYSTEMS).optional(),
  spicules: z.enum(SPICULE_KINDS).optional(),
  spongin: z.boolean().optional(),
  surface: z.enum(SPONGE_SURFACES).optional(),
  ridges: z.number().int().min(3).max(40).optional(),
  tubes: z.number().int().min(1).max(9).optional(),
  oscula: z.number().int().min(1).max(24).optional(),
  forks: z.number().int().min(1).max(5).optional(),
  seed: z.number().int().min(0).max(9999).optional(),
  section: z.union([z.enum(SPONGE_SECTIONS), z.boolean()]).default("none"),
  color: z.string().default("#d9c49a"),
  insideColor: z.string().optional(),
  mesohylColor: z.string().optional(),
  chamberColor: z.string().optional(),
  sponginColor: z.string().optional(),
  spiculeColor: z.string().optional(),
  rockColor: z.string().optional(),
  waterColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().default("pumping"),
  pump: z.number().optional(),
  flow: z.number().default(0),
  view: z.enum(SPONGE_VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

const sectionOf = (p: Props): SpongeSection =>
  p.section === true ? "along" : p.section === false ? "none" : p.section;

/** The canal system a form has unless one is given. */
const DEFAULT_CANALS: Readonly<Record<SpongeForm, CanalSystem>> = {
  vase: "syconoid",
  barrel: "leuconoid",
  tubes: "leuconoid",
  encrusting: "leuconoid",
  branching: "leuconoid",
};

function refuse(p: Props): void {
  const { form } = p;
  for (const key of Object.keys(p.proportions) as (keyof SpongeProportions)[]) {
    if (p.proportions[key] !== undefined && !HAS[form].includes(key)) {
      throw new RenderError(
        `${CALLED[form]} has no "${key}" proportion; it has ${HAS[form].join(", ")}, each over its ${form === "encrusting" ? "width" : "height"}`,
        `proportions.${key}`,
      );
    }
  }
  const canals = p.canals ?? DEFAULT_CANALS[form];
  if (canals !== "leuconoid" && !isCup(form)) {
    throw new RenderError(
      `"canals": "${canals}" is the system of a small sponge, a thin cup round one cavity, and ${CALLED[form]} is not one: give "form": "vase" or "tubes", or leave "canals" out (a crust and branches are leuconoid)`,
      "canals",
    );
  }
  if (canals !== "leuconoid" && form === "barrel") {
    throw new RenderError(
      `"canals": "${canals}" is the system of a sponge a few centimeters tall at most: a body as thick as a barrel's is fed only by the leuconoid's many small chambers; leave "canals" out, or give "form": "vase"`,
      "canals",
    );
  }
  const owned: readonly [keyof Props, readonly SpongeForm[], string][] = [
    ["tubes", ["tubes"], "counts the tubes of a cluster"],
    [
      "oscula",
      ["encrusting", "branching"],
      "counts the oscula on a crust or along branches",
    ],
    ["forks", ["branching"], "counts how many times branches fork"],
    [
      "ridges",
      ["vase", "barrel", "tubes"],
      "counts the ridges or knobs round a cup",
    ],
  ];
  for (const [key, forms, why] of owned) {
    if (p[key] !== undefined && !forms.includes(form)) {
      throw new RenderError(
        `"${key}" ${why}, and ${CALLED[form]} has none; leave "${key}" out${forms.length === 1 ? `, or give "form": "${forms[0]}"` : ""}`,
        key,
      );
    }
  }
  if ((p.surface === "ridged" || p.surface === "knobby") && !isCup(form)) {
    throw new RenderError(
      `"surface": "${p.surface}" raises ridges or knobs round a cup, and ${CALLED[form]} is not one; leave "surface" out`,
      "surface",
    );
  }
  const section = sectionOf(p);
  if (section !== "none" && p.view === "above") {
    throw new RenderError(
      `"section" cuts the sponge and draws the cut from the side: leave "view" out`,
      "section",
    );
  }
  if (p.spicules === "calcareous" && p.spongin === true) {
    throw new RenderError(
      `calcareous sponges hold themselves up by spicules of calcite alone, with no spongin: leave "spongin" out, or give "spicules": "siliceous" or "none"`,
      "spongin",
    );
  }
}

function stateOf(p: Props): SpongeState {
  const m = Object.hasOwn(SPONGE_MOODS, p.mood)
    ? SPONGE_MOODS[p.mood]
    : undefined;
  if (m === undefined) {
    const names = Object.keys(SPONGE_MOODS);
    throw new RenderError(
      `there is no mood "${p.mood}"${suggest(p.mood, names)}; a sponge's moods are ${names.join(", ")}`,
      "mood",
    );
  }
  return { pump: clamp(p.pump ?? m.pump) };
}

function buildOf(p: Props): SpongeBuild {
  refuse(p);
  const { form } = p;
  const given = Object.fromEntries(
    Object.entries(p.proportions).filter(([, v]) => v !== undefined),
  );
  const q: SpongeProportions = { ...DEFAULT_Q[form], ...given };
  const body = named(p.color, {});
  const pick = (v: string | undefined, or: string): string =>
    v === undefined ? or : named(v, {});
  const canals = p.canals ?? DEFAULT_CANALS[form];
  const spicules =
    p.spicules ?? (canals === "leuconoid" ? "siliceous" : "calcareous");
  return {
    form,
    size: p.size ?? DEFAULT_SIZE[form],
    q,
    canals,
    spicules,
    spongin: p.spongin ?? spicules !== "calcareous",
    surface: p.surface ?? (form === "vase" ? "hispid" : "smooth"),
    ridges: p.ridges ?? (form === "barrel" ? 16 : 10),
    tubes: p.tubes ?? (form === "tubes" ? 4 : 1),
    oscula: p.oscula ?? (form === "encrusting" ? 7 : 6),
    forks: p.forks ?? 3,
    seed: p.seed ?? 7,
    colors: {
      body,
      inside: pick(p.insideColor, toned(body, -0.16)),
      mesohyl: pick(p.mesohylColor, mix(body, "#f3ead8", 0.55)),
      chamber: pick(p.chamberColor, "#d79a62"),
      spongin: pick(p.sponginColor, "#b8863a"),
      spicule: pick(p.spiculeColor, "#eef3f6"),
      rock: pick(p.rockColor, "#8a8580"),
      water: pick(p.waterColor, "#5aa9d6"),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: stateOf(p),
    flow: p.flow,
    view: p.view,
    section: sectionOf(p),
    facing: p.facing,
  };
}

export function spongeBuild(given: Record<string, unknown>): SpongeBuild {
  return buildOf(props.parse(given));
}

function buildIn(p: Props, ctx: RenderContext | undefined): SpongeBuild {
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
  const about = middle(spongeBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(spongeBounds(b)) },
  };
}

export const Sponge = component({
  describe:
    'A sponge: a body of cells round a system of water canals, with no tissues or organs. Water comes in through pores all over its skin (ostia), runs through canals to chambers of collar cells (choanocytes) that drive it and sieve its food, and leaves by an osculum. Built from its growth form, from the side or above ("view": "above"): asset names a species, as scene_library {"assets": "…"} finds them; props beside it change its build. form: vase (a cup round its spongocoel, an osculum at the top), barrel (a great thick-walled cup), tubes (a cluster of tubes, "tubes" of them), encrusting (a crust over rock, its oscula on chimneys, "oscula" of them) or branching (flattened fingers that fork "forks" times, up and every way, oscula in rows). size: its height, or a crust\'s width, in centimeters. canals: asconoid, syconoid or leuconoid (only a vase or tubes may be other than leuconoid). spicules: calcareous, siliceous or none; spongin: true or false. surface: smooth, ridged, knobby (ridges, how many round), conulose or hispid. proportions, over the height (a crust\'s over its width): width, base, osculum, wall, depth (the spongocoel\'s), thickness (a crust\'s, or a branch\'s over its width), fringe (the crown of spicules round a vase\'s osculum), chimney. section: "along" cuts it down its axis to its canal system, as the side view sees it (a cluster through its tallest tube, a crust through a chimney, branches along the end of one finger); "wall" magnifies a piece of its wall to its cells: pinacocytes, ostia (porocytes in an asconoid), mesohyl and amoebocytes, spicules and spongin, choanocytes with their collars and flagella in chambers or radial canals. color, insideColor, mesohylColor, chamberColor, sponginColor, spiculeColor, rockColor, waterColor. mood: pumping or resting (the current stopped), or drive pump (0 to 1). Counts, at rest on whole numbers, animated from 0 to 3 for three: flow carries the water, in slowly through the skin and out fast through the osculum, and beats the flagella. Anchors: body, base, osculum, lip, spongocoel, ostia, chimney, rock, stalk, tip; cut along: wall, pinacoderm; magnified: ostium, porocyte, incurrentCanal, chamber, excurrentCanal, choanocyte, amoebocyte, spicule, spongin, mesohyl. Keyed parts: body, rim, osculum, spongocoel, conules, spicules, fringe, crust, rock, pores, oscula, branches, inflow, outflow; cut along: mesohyl, pinacoderm, choanoderm, radialCanals, incurrentCanals, excurrentCanals, chambers, apopyles, ostia; magnified: pinacocytes, ostia, porocytes, choanocytes, collars, flagella, amoebocytes, nuclei, spongin, water.',
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: renderSponge,
  anchors: (p: Props, ctx) => spongeAnchors(buildIn(p, ctx)),
  bounds: (p: Props) => spongeBounds(buildOf(p)),
});
