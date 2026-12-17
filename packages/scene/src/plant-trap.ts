/**
 * A snap trap (plant.ts, a herb's leaf of kind "trap"): a leaf whose
 * blade is two lobes hinged along its midrib, edged with stiff teeth
 * (cilia), with a few trigger hairs on each lobe's inner face, on a
 * flat, winged stalk. The Venus flytrap's, and the shape a snap trap
 * takes in any plant that has one.
 *
 * `catch` counts what the trap does with its prey, by the plant's own
 * rule: a touch to a trigger hair is remembered but moves nothing; a
 * second touch within the time it remembers snaps it shut, its lobes
 * flipping from bulging toward the prey to cupping round it, its cilia
 * meshing into a loose cage; the prey's struggle, touching the hairs
 * again and again, presses the lobes together and seals them; it
 * digests for days, and opens again.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { Blade, Frame3, View } from "./plant-geom.ts";
import {
  DEG,
  bladeInWorld,
  lined,
  lookAt,
  nearOf,
  oval,
  pageOf,
} from "./plant-geom.ts";
import { hullOf } from "./plant-flowers.ts";
import type { Drawn } from "./plant-organs.ts";
import { drawBlade, filled } from "./plant-organs.ts";
import { cell, many, PHLOEM, WALL, XYLEM } from "./plant-sections.ts";
import type { Leaf, PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3, sub3 } from "./tube.ts";
import * as libm from "./libm.ts";

/** The angle between a trap's lobes when it is set, open, degrees: about 82 in adult traps (Poppinga 2016). */
const OPEN_ANGLE = 82;

/** How far a lobe bulges off flat, over its width: toward the prey while set, round it once shut. */
const BULGE = 0.16;

/**
 * A trap's pose at a count of `catch`, which rests on whole numbers:
 * 0 set; 1 a trigger hair touched once, remembered, nothing moving;
 * 2 a second hair touched; 3 shut; 4 sealed; 5 digesting; 6 open again.
 */
export interface TrapPose {
  /** How far it has shut, 0 set to 1 shut. */
  readonly shut: number;
  /** How far its lobes are pressed together and sealed. */
  readonly sealed: number;
  /** The two touched hairs' bend, each 0 to 1. */
  readonly first: number;
  readonly second: number;
  /** Where the prey is, 0 at the margin to 3 inside, while it lives; null where there is none. */
  readonly prey: number | null;
  /** What is left of it once digested, 0 to 1. */
  readonly husk: number;
}

/** A hair bent by a touch at `at`, springing back after. */
function touched(c: number, at: number): number {
  return c <= at
    ? smoothstep(clamp((c - (at - 0.3)) / 0.3))
    : 1 - smoothstep(clamp((c - at) / 0.3));
}

/**
 * Snap-through buckling: nothing moves for the first third of the count
 * from 2 to 3, the lag between the second touch and the first movement
 * (0.6 s, Burri 2020), then the lobes flip, their curvature reversing
 * (Forterre 2005), fastest midway.
 */
function snapped(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : smoothstep(clamp((t - 0.35) / 0.65));
}

export function trapPose(c: number | null): TrapPose {
  if (c === null) {
    return { shut: 0, sealed: 0, first: 0, second: 0, prey: null, husk: 0 };
  }
  const x = clamp(c, 0, 6);
  const shut =
    x < 2 ? 0 : x < 3 ? snapped(x - 2) : x < 5 ? 1 : 1 - smoothstep(x - 5);
  const sealed =
    x < 3 ? 0 : x < 4 ? smoothstep(x - 3) : x < 5 ? 1 : 1 - smoothstep(x - 5);
  return {
    shut,
    sealed,
    first: touched(x, 1),
    second: touched(x, 2),
    prey: x < 5 ? Math.min(x, 3) : null,
    husk: smoothstep(clamp((x - 5) / 0.6)),
  };
}

/** A trap's measures, in the drawing's units. */
interface TrapSize {
  /** Along its midrib, and each lobe's width at its widest. */
  readonly length: number;
  readonly lobe: number;
  /** Its cilia's length, and its trigger hairs'. */
  readonly cilium: number;
  readonly hair: number;
}

/** A lobe's half width `x` along a trap `length` long: a half ellipse. */
function halfAt(s: TrapSize, x: number): number {
  const u = (2 * x) / s.length - 1;
  return s.lobe * Math.sqrt(Math.max(0, 1 - u * u));
}

/** Where the trigger hairs stand on a lobe: along it and out from its midrib, as shares. */
function hairsOn(n: number): [number, number][] {
  if (n <= 1) {
    return [[0.5, 0.35]];
  }
  return Array.from({ length: n }, (_, j) => [
    0.3 + (0.4 * j) / (n - 1),
    j % 2 === 0 ? 0.38 : 0.26,
  ]);
}

/** Where on a lobe the prey is at a step of its way in: along, out, and which lobe. */
function preyAt(leaf: Leaf, step: number): [number, number, number] {
  const hairs = hairsOn(leaf.triggers);
  const a = hairs[0]!;
  const b = hairs[Math.min(hairs.length - 1, 2)]!;
  // From the near lobe's margin to its first hair, across to a hair
  // on the far lobe, then into the middle.
  const ways: [number, number, number][] = [
    [0.55, 0.95, -1],
    [a[0], a[1] + 0.08, -1],
    [b[0], b[1] + 0.08, 1],
    [0.5, 0.12, 1],
  ];
  const i = clamp(Math.floor(step), 0, 2);
  const f = smoothstep(clamp(step - i));
  const p = ways[i]!;
  const q = ways[i + 1]!;
  return [lerp(p[0], q[0], f), lerp(p[1], q[1], f), f < 0.5 ? p[2] : q[2]];
}

/** A trap in the world: its lobes' surfaces, by lobe (1 or -1), along and out. */
interface TrapGeom {
  readonly at: (side: number, x: number, u: number) => V3;
  /** A lobe's inner face's normal, toward the other lobe. */
  readonly inner: (side: number) => V3;
  /** A lobe's across: out from the midrib along its face. */
  readonly across: (side: number) => V3;
}

function trapGeom(
  o: V3,
  along: V3,
  side: V3,
  up: V3,
  s: TrapSize,
  pose: TrapPose,
  preyPlace: [number, number] | null,
): TrapGeom {
  const alpha = lerp(90 - OPEN_ANGLE / 2, 90, pose.shut) * DEG;
  const across = (sd: number): V3 =>
    add3(scale3(side, sd * libm.cos(alpha)), scale3(up, libm.sin(alpha)));
  const inner = (sd: number): V3 =>
    add3(scale3(side, -sd * libm.sin(alpha)), scale3(up, libm.cos(alpha)));
  // Set, each lobe bulges toward the other; shut, it cups round the
  // space between them; sealed, they press flat on the prey, which
  // swells them where it lies.
  const k = lerp(1, -1, pose.shut) * (1 - pose.sealed);
  return {
    across,
    inner,
    at: (sd, x, u) => {
      const h = halfAt(s, x);
      const bulge =
        k *
          BULGE *
          s.lobe *
          libm.sin((Math.PI * x) / s.length) *
          libm.sin(Math.PI * u) -
        (preyPlace === null
          ? 0
          : pose.sealed *
            0.22 *
            s.lobe *
            libm.exp(
              -(
                (libm.pow(x / s.length - preyPlace[0], 2) +
                  libm.pow(u - preyPlace[1], 2)) /
                0.035
              ),
            ));
      return add3(
        add3(add3(o, scale3(along, x)), scale3(across(sd), u * h)),
        scale3(inner(sd), bulge),
      );
    },
  };
}

/** An insect on the page, `len` long, its head toward `dir`: a fly's body, wings and legs. */
function insect(c: Vec, dir: Vec, len: number, husk: number): Element[] {
  const l = Math.hypot(dir[0], dir[1]) || 1;
  const [dx, dy] = [dir[0] / l, dir[1] / l];
  const at = (x: number, y: number): Vec => [
    c[0] + dx * x - dy * y,
    c[1] + dy * x + dx * y,
  ];
  const turn = libm.atan2(dy, dx);
  const body = husk > 0 ? mix("#2b2622", "#6b5a48", husk) : "#2b2622";
  const els: Element[] = [];
  const legs: Vec[][] = [];
  for (const sd of [1, -1]) {
    for (const [x, a] of [
      [0.12, 0.55],
      [0, 0.75],
      [-0.12, 0.95],
    ] as const) {
      legs.push([
        at(x * len, 0),
        at((x - 0.2 * libm.cos(a)) * len, sd * 0.32 * len),
      ]);
    }
  }
  els.push(
    path(
      legs.flatMap((g) => lined(g)),
      { fill: null, stroke: body, width: len * 0.04, cap: "round" },
    ),
  );
  if (husk < 1) {
    for (const sd of [1, -1]) {
      els.push(
        filled(
          oval(
            at(-0.2 * len, sd * 0.16 * len),
            len * 0.32,
            len * 0.12,
            10,
            turn + sd * 0.35,
          ),
          "#dfe6ea",
          { opacity: 0.55 * (1 - husk) },
        ),
      );
    }
  }
  els.push(
    filled(oval(at(-0.18 * len, 0), len * 0.26, len * 0.14, 10, turn), body),
  );
  els.push(
    filled(oval(at(0.12 * len, 0), len * 0.13, len * 0.12, 8, turn), body),
  );
  els.push(
    filled(oval(at(0.3 * len, 0), len * 0.08, len * 0.09, 8, turn), body),
  );
  return [group({ key: husk > 0.5 ? "remains" : "prey" }, els)];
}

/**
 * A snap trap and its winged stalk, from the frame's origin out along
 * it: the stalk lying as `frame` lays it, the trap at its end, in its
 * pose. `k` scales the leaf's measures to the drawing; up close
 * (`close`), only the stalk's end shows, as long as the trap, with its
 * veins and the trap's glands.
 */
export function drawTrapLeaf(
  w: View,
  b: PlantBuild,
  frame: Frame3,
  k: number,
  pose: TrapPose,
  ground: number,
  close = false,
): Drawn & { anchors: Record<string, Vec> } {
  const leaf = b.leaf;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  // The stalk: flat and winged, widening to the trap, as a blade is;
  // never shorter or narrower than a tenth of the trap, which always
  // stands on one.
  const stalkLength = Math.max(
    close ? Math.min(leaf.petiole, leaf.length) : leaf.petiole,
    leaf.length * 0.1,
  );
  const wing: Blade = {
    length: stalkLength * k,
    width: Math.max(leaf.wing, leaf.length * 0.1) * k,
    widest: 0.78,
    base: "cuneate",
    apex: "rounded",
    margin: "entire",
    teeth: 0,
    lobes: 0,
    sinus: 0,
    ears: 0,
  };
  const droop = 10 * DEG;
  const stalk = drawBlade(
    w,
    frame,
    leaf,
    wing,
    droop,
    0.08,
    "petiole",
    leaf.color,
    close,
    ground,
  );
  els.push(...stalk.els);
  pts.push(...stalk.pts);
  const bent = bladeInWorld(frame, wing.length, droop, 0);
  const o = bent.at(wing.length * 0.97, 0);
  const along = norm3(sub3(o, bent.at(wing.length * 0.85, 0)));
  const up = norm3(bent.normal(wing.length));
  const side = norm3(cross3(up, along));
  const s: TrapSize = {
    length: leaf.length * k,
    lobe: (leaf.width / 2) * k,
    cilium: leaf.cilia * k,
    hair: leaf.hair * k,
  };
  const place = pose.prey === null ? null : preyAt(leaf, pose.prey);
  const g = trapGeom(
    o,
    along,
    side,
    up,
    s,
    pose,
    place === null ? [0.5, 0.3] : [place[0], place[1]],
  );
  const t = tonesOf(leaf.color);
  const N = close ? 16 : 8;
  // Each lobe: its face toward the viewer, the far lobe first.
  const lobes = [1, -1]
    .map((sd) => ({
      sd,
      near: nearOf(w, g.at(sd, s.length / 2, 0.6)),
    }))
    .sort((p, q) => p.near - q.near);
  const lobeEls = lobes.map(({ sd }) => {
    const grid: Vec[] = [];
    for (let i = 0; i <= N; i++) {
      const x = (i / N) * s.length;
      for (const u of [0, 0.5, 1]) {
        grid.push(pageOf(w, g.at(sd, x, u)));
      }
    }
    const shape = hullOf(grid);
    const inside = dot3(g.inner(sd), w.look.v) > 0;
    const out: Element[] = [
      filled(shape, inside ? t.base : t.shade, { key: "lobeSurface" }),
    ];
    pts.push(...shape);
    if (inside) {
      // The inner face red, rimmed green.
      const red: Vec[] = [];
      for (let i = 1; i < N; i++) {
        const x = (i / N) * s.length;
        for (const u of [0.05, 0.45, 0.8]) {
          red.push(pageOf(w, g.at(sd, x, u)));
        }
      }
      out.push(filled(hullOf(red), leaf.inner, { key: "trapFace" }));
      // Its trigger hairs, standing off the face, a touched one bent.
      const hairs: Vec[][] = [];
      hairsOn(leaf.triggers).forEach(([fx, fu], j) => {
        const base = g.at(sd, fx * s.length, fu);
        const bend =
          sd === -1 && j === 0
            ? pose.first
            : sd === 1 && j === Math.min(leaf.triggers - 1, 2)
              ? pose.second
              : 0;
        const a = bend * 50 * DEG;
        const d = add3(
          scale3(g.inner(sd), libm.cos(a)),
          scale3(along, libm.sin(a)),
        );
        hairs.push([pageOf(w, base), pageOf(w, add3(base, scale3(d, s.hair)))]);
      });
      out.push(
        path(
          hairs.flatMap((h) => lined(h)),
          {
            key: "triggerHairs",
            fill: null,
            stroke: toned(leaf.inner, 0.25),
            width: Math.max(0.004, s.hair * 0.12),
            cap: "round",
          },
        ),
      );
      if (close) {
        // The digestive glands, red dots over the inner face.
        const glands: Vec[][] = [];
        for (let i = 1; i < 9; i++) {
          for (let j = 1; j < 5; j++) {
            const p = pageOf(
              w,
              g.at(sd, ((i + (j % 2) * 0.5) / 9.5) * s.length, j / 5.5),
            );
            glands.push(oval(p, s.lobe * 0.025, s.lobe * 0.025, 6));
          }
        }
        out.push(many(glands, toned(leaf.inner, -0.12), "glands"));
        anchors["glands"] = pageOf(w, g.at(sd, s.length * 0.62, 0.55));
        anchors["triggerHairs"] = hairs[0]![1]!;
      }
    }
    // The cilia along its margin: out in the lobe's plane while set,
    // bent across the gap to mesh with the other lobe's once shut,
    // splayed out once sealed.
    const n = Math.max(0, leaf.teeth);
    const mesh = pose.shut * (1 - pose.sealed);
    const bend = (mesh * 55 - pose.sealed * 25) * DEG;
    const dir = add3(
      scale3(g.across(sd), libm.cos(bend)),
      scale3(g.inner(sd), libm.sin(bend)),
    );
    const cilia: Vec[][] = [];
    for (let i = 0; i < n; i++) {
      const x = ((i + (sd > 0 ? 0.35 : 0.85)) / (n + 0.2)) * s.length;
      const base = g.at(sd, x, 1);
      // Longest in the middle of the margin.
      const l = s.cilium * (0.55 + 0.45 * libm.sin((Math.PI * x) / s.length));
      cilia.push([pageOf(w, base), pageOf(w, add3(base, scale3(dir, l)))]);
    }
    const fringe = path(
      cilia.flatMap((c) => lined(c)),
      {
        key: sd > 0 ? "cilia" : "otherCilia",
        fill: null,
        stroke: t.lit,
        width: Math.max(0.004, s.cilium * 0.07),
        cap: "round",
      },
    );
    pts.push(...cilia.flat());
    if (close && sd === lobes[1]!.sd) {
      anchors["cilia"] = cilia[Math.floor(n / 2)]?.[1] ?? pageOf(w, o);
    }
    // Each lobe keeps its side's key, whichever is nearer.
    return {
      sd,
      els: [group({ key: sd > 0 ? "lobe" : "otherLobe" }, out)],
      fringe,
    };
  });
  // The prey: on the trap while it is set, inside once shut, a husk
  // left when it opens again.
  const preyEls: Element[] = [];
  // Shut, the lobes hide it.
  const seen = 1 - smoothstep(clamp((pose.shut - 0.6) / 0.35));
  if ((place !== null || pose.husk > 0) && seen > 0) {
    const [fx, fu, sd] = place ?? [0.5, 0.12, 1];
    const c = g.at(sd, fx * s.length, fu);
    const ahead =
      place === null ? along : sub3(g.at(sd, (fx + 0.05) * s.length, fu), c);
    const lift = add3(c, scale3(g.inner(sd), s.lobe * 0.08));
    const pc = pageOf(w, lift);
    const pa = pageOf(w, add3(lift, ahead));
    const bug = insect(
      pc,
      [pa[0] - pc[0], pa[1] - pc[1]],
      s.length * 0.3,
      pose.husk,
    );
    preyEls.push(...(seen < 1 ? [group({ opacity: seen }, bug)] : bug));
    anchors["prey"] = pc;
  }
  const [far, near] = lobeEls;
  // Each lobe's cilia over both lobes: they reach past the margins, and
  // shut, the far lobe's reach over the near.
  els.push(
    group({ key: "trap" }, [
      ...far!.els,
      // While it is open the prey walks on the lobes; once shut it is
      // between them.
      ...(pose.shut < 0.5 ? [] : preyEls),
      ...near!.els,
      ...(pose.shut < 0.5 ? preyEls : []),
      ...[lobeEls[0]!, lobeEls[1]!]
        .sort((p, q) => q.sd - p.sd)
        .map((l) => l.fringe),
    ]),
  );
  anchors["trap"] = pageOf(w, g.at(1, s.length * 0.5, 0.4));
  anchors["petiole"] = pageOf(w, bent.at(wing.length * 0.5, 0));
  return { els, pts, near: nearOf(w, o), anchors };
}

/**
 * The close view's camera: from above, steeper than an open lobe
 * leans, so that both its inner faces show.
 */
const CLOSE_LOOK = lookAt(76);

/** The organ's largest measure up close, in units. */
const SIZE = 4;

/** A trap up close, from above and in front, in its pose at `catch`. */
export function drawTrapClose(
  b: PlantBuild,
  st: PlantState,
): { els: Element[]; pts: Vec[]; anchors: Record<string, Vec> } {
  const leaf = b.leaf;
  const reach = Math.min(leaf.petiole, leaf.length) + leaf.length;
  const k = SIZE / reach;
  const w: View = { look: CLOSE_LOOK, k: 1 };
  // The stalk's end from the left, the trap opening to the right.
  const d = norm3([1, 0, 0.12]);
  const f: Frame3 = {
    o: [-reach * k * 0.5, 0, 0],
    along: d,
    across: norm3(cross3([0, 0, 1], d)),
    out: norm3(cross3(d, norm3(cross3([0, 0, 1], d)))),
  };
  const r = drawTrapLeaf(w, b, f, k, trapPose(st.catch), -10, true);
  return { els: r.els, pts: r.pts, anchors: r.anchors };
}

/**
 * A trap cut across its midrib, open, magnified: a piece of each lobe
 * rising from the hinge, each a few cells thick between its outer
 * epidermis, with stomata, and its inner, set with digestive glands; a
 * trigger hair standing off one inner face on its ring of sensory
 * cells; the midrib's vein at the hinge, its xylem toward the inner
 * faces.
 */
export function trapSection(b: PlantBuild): {
  els: Element[];
  pts: Vec[];
  anchors: Record<string, Vec>;
} {
  const leaf = b.leaf;
  const an = leaf.anatomy ?? {};
  const thick = an.thickness ?? 600;
  const cellUm = an.epidermis ?? 40;
  const hairUm = leaf.hair * 1e4;
  // A piece of each lobe three and a half times as long as it is thick, at the
  // open trap's lean, and the drawing about four units high.
  const arm = 3.5 * thick;
  const lean = (OPEN_ANGLE / 2) * DEG;
  const k = 4 / (arm * libm.cos(lean) + thick);
  const T = thick * k;
  const e = cellUm * k;
  const A = arm * k;
  const t = tonesOf(leaf.color);
  const outerCells: Vec[][] = [];
  const innerCells: Vec[][] = [];
  const meso: Vec[][] = [];
  const glands: Vec[][] = [];
  const glandHeads: Vec[][] = [];
  const guards: Vec[][] = [];
  const bands: Vec[][] = [];
  let ring: Vec[] = [];
  let lever: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  // The hinge at the origin; a lobe's point `s` out along it, `q` across
  // it from its middle toward its inner face.
  const s0 = T * 0.55;
  for (const sd of [1, -1]) {
    const d: Vec = [sd * libm.sin(lean), libm.cos(lean)];
    const n: Vec = [-sd * libm.cos(lean), libm.sin(lean)];
    const at = (u: number, q: number): Vec => [
      u * d[0] + q * n[0],
      T * 0.35 + u * d[1] + q * n[1],
    ];
    const box = (u: number, q: number, w: number, h: number, r: number) =>
      cell(u, q, w, h, r).map(([x, y]) => at(x, y));
    bands.push([at(s0, -T / 2), at(A, -T / 2), at(A, T / 2), at(s0, T / 2)]);
    const cells = Math.floor((A - s0) / e);
    const rows = Math.max(2, Math.round((T - 2 * e) / (e * 1.25)));
    const rowH = (T - 2 * e) / rows;
    for (let i = 0; i < cells; i++) {
      const u = s0 + i * e;
      outerCells.push(box(u + e * 0.04, -T / 2, e * 0.92, e * 0.9, e * 0.2));
      innerCells.push(
        box(u + e * 0.04, T / 2 - e * 0.9, e * 0.92, e * 0.9, e * 0.2),
      );
      if (i % 5 === 3) {
        // A stoma in the outer epidermis: its two guard cells.
        guards.push(
          oval(at(u + e * 0.3, -T / 2 + e * 0.45), e * 0.22, e * 0.38, 8),
        );
        guards.push(
          oval(at(u + e * 0.7, -T / 2 + e * 0.45), e * 0.22, e * 0.38, 8),
        );
      }
    }
    // The mesophyll, its cells rounder and a little larger.
    const mc = e * 1.3;
    for (let r = 0; r < rows; r++) {
      const q = -T / 2 + e + r * rowH;
      const off = (r % 2) * mc * 0.5;
      for (let u = s0 + off; u + mc <= A; u += mc) {
        meso.push(
          box(u + mc * 0.05, q + rowH * 0.06, mc * 0.9, rowH * 0.88, mc * 0.35),
        );
      }
    }
    // The digestive glands: domes of a few cells on the inner face,
    // a few cells apart.
    for (let i = 1; i < cells - 1; i += 3) {
      if (sd === 1 && Math.abs(i - Math.round(cells * 0.5)) < 2) {
        continue;
      }
      const u = s0 + (i + 0.5) * e;
      glands.push(
        box(u - e * 0.75, T / 2 - e * 0.05, e * 1.5, e * 0.95, e * 0.47),
      );
      glandHeads.push(
        box(u - e * 0.25, T / 2 + e * 0.2, e * 0.5, e * 0.55, e * 0.25),
      );
    }
    if (sd === 1) {
      anchors["outerEpidermis"] = at(A * 0.82, -T / 2 + e * 0.45);
      anchors["mesophyll"] = at(A * 0.72, 0);
      anchors["innerEpidermis"] = at(A * 0.9, T / 2 - e * 0.45);
      anchors["stomata"] = at(s0 + 3.5 * e, -T / 2 + e * 0.45);
      // A trigger hair, standing off the inner face on its podium, in
      // its measured profile (Saikia 2021, as fractions of its height):
      // the podium, the notch where its ring of sensory cells sits and
      // it bends when touched, a bulge, and the lever tapering to a point.
      const u = s0 + Math.round(cells * 0.5) * e;
      const H = Math.min(hairUm * k, A * 0.8);
      const profile: [number, number][] = [
        [0, 0.045],
        [0.029, 0.045],
        [0.049, 0.041],
        [0.079, 0.05],
        [0.174, 0.032],
        [1, 0.004],
      ];
      const side = (sg: number) =>
        profile.map(([z, r]) => at(u + sg * r * H, T / 2 + z * H));
      lever = [...side(-1), ...side(1).reverse()];
      ring = [
        at(u - 0.045 * H, T / 2 + 0.034 * H),
        at(u + 0.045 * H, T / 2 + 0.034 * H),
        at(u + 0.047 * H, T / 2 + 0.064 * H),
        at(u - 0.047 * H, T / 2 + 0.064 * H),
      ];
      const podium = 0.049 * H;
      anchors["sensoryCells"] = at(u, T / 2 + podium);
      anchors["triggerHair"] = at(u, T / 2 + H * 0.65);
      anchors["glands"] = at(s0 + 4.5 * e, T / 2 + e * 0.6);
    }
  }
  const els: Element[] = [];
  els.push(many(bands, t.base, "lobes"));
  els.push(many(meso, mix(t.base, "#a8d07a", 0.35), "mesophyll"));
  els.push(many(outerCells, WALL, "outerEpidermis"));
  els.push(many(innerCells, mix(WALL, leaf.inner, 0.2), "innerEpidermis"));
  els.push(many(guards, t.shade, "stomata"));
  els.push(many(glands, mix(leaf.inner, "#e88a6a", 0.25), "glands"));
  els.push(many(glandHeads, toned(leaf.inner, -0.1), "glandCells"));
  els.push(filled(lever, mix(WALL, leaf.inner, 0.35), { key: "triggerHair" }));
  els.push(filled(ring, toned(leaf.inner, 0.1), { key: "sensoryCells" }));
  // The hinge: the midrib, and its vein, the xylem toward the inner faces.
  const hinge = hullOf([
    ...bands.flatMap((band) => [band[0]!, band[3]!]),
    ...oval([0, T * 0.2], T * 0.5, T * 0.45, 18),
  ]);
  els.push(filled(hinge, t.base, { key: "midrib" }));
  els.push(
    filled(
      oval([0, T * 0.15], T * 0.42, T * 0.38, 14),
      mix(t.base, WALL, 0.45),
      { key: "vein" },
    ),
  );
  els.push(
    filled(oval([0, T * 0.3], T * 0.3, T * 0.14, 12), XYLEM, { key: "xylem" }),
  );
  els.push(
    filled(oval([0, T * 0.02], T * 0.28, T * 0.13, 12), PHLOEM, {
      key: "phloem",
    }),
  );
  anchors["midrib"] = [T * 0.55, 0];
  anchors["xylem"] = [0, T * 0.3];
  anchors["phloem"] = [0, T * 0.02];
  anchors["vein"] = [0, T * 0.15];
  const pts = [...bands.flat(), ...lever, ...hinge];
  return { els, pts, anchors };
}
