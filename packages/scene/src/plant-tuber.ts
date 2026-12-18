/**
 * A tuber plant underground (plant.ts, `root`: {"type": "tuber"}), as a
 * potato is: the tuber it was planted from, its buried stem rising from
 * one of that tuber's eyes, roots from the buried stem, and stolons,
 * stems that run out level through the soil and swell at their tips
 * into new tubers. A tuber is a stem and not a root: its eyes are buds,
 * each over the scar of a leaf, set round it in a spiral, closest
 * together at the end away from its stolon.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type * as P from "./path.ts";
import type { Blade, View } from "./plant-geom.ts";
import {
  bladeOutline,
  DEG,
  hashed,
  lined,
  oval,
  through,
} from "./plant-geom.ts";
import type { Drawn } from "./plant-organs.ts";
import {
  drawRoots,
  filled,
  leafletBlade,
  SOIL,
  stroked,
} from "./plant-organs.ts";
import type { PlantBuild } from "./plant-types.ts";
import * as libm from "./libm.ts";

/** How deep a tuber is planted, to its middle, cm (judged: a hand's breadth). */
export const PLANTED = 11;

/** The young shoots' height at the end of sprouting, over the tuber's length. */
export const sproutHeight = (b: PlantBuild): number => b.root.tuber * 1.7;

/** A stem's color under the soil, out of the light: hardly green. */
const buried = (b: PlantBuild): string => mix(b.stem.color, "#f1e9cd", 0.72);

/** The golden angle, at which a stem sets its leaves, and a tuber its eyes. */
const SPIRAL = 137.5 * DEG;

/** Placed on the page: a tuber's own frame, x toward its bud end, turned and moved. */
function placer(c: Vec, turn: number): (p: Vec) => Vec {
  const [cs, sn] = [libm.cos(turn), libm.sin(turn)];
  return ([x, y]) => [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs];
}

/** The eyes of a tuber that face the viewer: where each is, in halves of its length and width, and how far it is turned away. */
function eyesOf(n: number): { x: number; y: number; face: number }[] {
  const out: { x: number; y: number; face: number }[] = [];
  for (let i = 0; i < n; i++) {
    // Closest together at the bud end, +x.
    const u = (i + 0.6) / n;
    const x = -0.86 + 1.78 * libm.pow(u, 0.72);
    const a = i * SPIRAL + 0.9;
    const face = libm.cos(a);
    if (face <= 0.12) {
      continue;
    }
    const r = Math.sqrt(Math.max(0, 1 - x * x));
    out.push({ x, y: libm.sin(a) * r * 0.92, face });
  }
  return out;
}

/**
 * A tuber about `c`, `L` long and `W` wide in units, its bud end turned
 * `turn` radians from level; `eyes` how many it has, drawn where it is
 * large enough to show them; `withered` as it is spent, 0 to 1.
 */
export function drawTuber(
  c: Vec,
  L: number,
  W: number,
  turn: number,
  color: string,
  eyes: number,
  seed: number,
  withered = 0,
  fine = false,
): Drawn {
  const at = placer(c, turn);
  const t = tonesOf(withered > 0 ? toned(color, -0.14 * withered) : color);
  const j = (i: number) => (hashed(i, seed) - 0.5) * (0.08 + withered * 0.2);
  const outline = through(
    (
      [
        [-1, 0],
        [-0.82, 0.62],
        [-0.3, 0.98],
        [0.35, 0.96],
        [0.86, 0.6],
        [1, 0],
        [0.84, -0.64],
        [0.3, -0.98],
        [-0.36, -0.94],
        [-0.85, -0.58],
      ] as const
    ).map(([x, y], i): Vec =>
      at([(x * (1 + j(i)) * L) / 2, (y * (1 + j(i + 20)) * W) / 2]),
    ),
    4,
    true,
  );
  // Lit from above whichever way it lies.
  const up: Vec = [-libm.sin(turn), libm.cos(turn)];
  const high = up[1] >= 0 ? 1 : -1;
  const shade = through(
    [
      at([-L * 0.46, -high * W * 0.12]),
      at([0, -high * W * 0.24]),
      at([L * 0.46, -high * W * 0.12]),
      at([L * 0.36, -high * W * 0.34]),
      at([0, -high * W * 0.48]),
      at([-L * 0.36, -high * W * 0.34]),
    ],
    3,
    true,
  );
  const shine = oval(
    at([-L * 0.12, high * W * 0.26]),
    L * 0.2,
    W * 0.08,
    10,
    turn,
  );
  const els: Element[] = [
    filled(outline, t.base, { key: "skin" }),
    filled(shade, t.shade, { opacity: 0.6 }),
    filled(shine, t.lit, { opacity: 0.75 }),
  ];
  if (W > 0.12 && withered < 0.8) {
    // Each eye: the bud in its hollow, under the arc of the scar.
    const brows: P.Subpath[] = [];
    const buds: P.Subpath[] = [];
    const s = Math.min(L, W) * (fine ? 0.07 : 0.085);
    for (const e of eyesOf(eyes)) {
      const p = at([(e.x * L) / 2, (e.y * W) / 2]);
      const brow = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map(
        (u): Vec =>
          placer(
            p,
            turn,
          )([-s * (1 - u * u * 0.75), u * s * 1.35 * Math.max(0.5, e.face)]),
      );
      brows.push(...lined(brow));
      buds.push(...lined(oval(p, s * 0.42, s * 0.42, 8), true));
    }
    els.push(
      group({ key: "eyes" }, [
        path(brows, {
          fill: null,
          stroke: toned(t.shade, -0.12),
          width: Math.max(s * 0.3, 0.008),
          cap: "round",
        }),
        path(buds, { fill: toned(t.shade, -0.06), stroke: null }),
      ]),
    );
  }
  return { els, pts: outline, near: 0 };
}

/** How far a tuber has swelled at a stage, the first set the first to: 0 a stolon's hooked tip, 1 full. */
function swollen(g: number, i: number, n: number): number {
  const late = (i / Math.max(1, n)) * 0.9;
  return smoothstep(clamp((g - 3.7 - late) / (2.3 - late)));
}

/** One stolon: from the buried stem out through the soil, level, its tip hooked up until it swells. */
interface Stolon {
  readonly line: Vec[];
  readonly end: Vec;
  readonly turn: number;
  readonly size: number;
}

function stolonsOf(b: PlantBuild, g: number): Stolon[] {
  const r = b.root;
  const out: Stolon[] = [];
  const n = r.tubers;
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const rank = Math.floor(i / 2);
    const ranks = Math.ceil(n / 2);
    // Out from the nodes of the buried stem, between the tuber it grew
    // from and the surface.
    const from = -lerp(2.5, PLANTED * 0.86, (rank + 0.35) / ranks);
    const grown = smoothstep(clamp((g - 2.8 - rank * 0.18) / 1.4));
    if (grown <= 0) {
      continue;
    }
    const size = lerp(0.62, 1, hashed(i, 9));
    // Set at different lengths and depths, so the tubers lie clear.
    const reach =
      r.stolon *
      lerp(0.55, 1.25, ((rank * 0.62 + (side > 0 ? 0 : 0.3)) % 1) * 1) *
      grown;
    const drop = (1.5 + rank * r.tuberWidth * 0.95) * grown;
    const pts: Vec[] = [];
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      pts.push([
        side * reach * t,
        from - drop * smoothstep(t) + libm.sin(t * 7 + i) * 0.25 * t,
      ]);
    }
    const end = pts.at(-1)!;
    out.push({
      line: pts,
      end,
      turn: side > 0 ? -14 * DEG : Math.PI + 14 * DEG,
      size,
    });
  }
  return out;
}

/**
 * Everything of a tuber plant underground at a stage `g` of its life,
 * on the page of the whole plant, the soil's surface at 0: `grown` the
 * share its roots have grown.
 */
export function drawTubers(
  w: View,
  b: PlantBuild,
  g: number,
  grown: number,
): Drawn {
  const r = b.root;
  const k = w.k;
  const at = ([x, y]: Vec): Vec => [x * k, y * k];
  const els: Element[] = [];
  const pts: Vec[] = [];
  const stem = tonesOf(buried(b));
  const up = clamp(g - 1);
  let way: readonly Vec[] = [];
  if (grown > 0) {
    const d = drawRoots(
      w,
      at([0, -PLANTED * 0.5]),
      { ...r, depth: Math.max(r.depth - PLANTED * 0.5, 1) },
      grown,
      Math.max(b.stem.width * 0.5, 0.3),
    );
    els.push(...d.els);
    pts.push(...d.pts);
    way = d.way!;
  }
  // The tuber it was planted from, spent as the plant grows.
  const spent = smoothstep(clamp((g - 2.5) / 3));
  const mother = drawTuber(
    at([r.tuber * 0.1, -PLANTED - r.tuberWidth * 0.2]),
    r.tuber * k * lerp(1, 0.78, spent),
    r.tuberWidth * k * lerp(0.95, 0.62, spent),
    8 * DEG,
    r.tuberColor,
    r.eyes,
    3,
    spent,
  );
  // Its sprouts, white underground, one of them the stem.
  const shoots: Element[] = [];
  const base = -PLANTED + r.tuberWidth * 0.18;
  for (const [i, x] of [0, 1.7, -1.9].entries()) {
    const own =
      i === 0 ? clamp((g - 0.3) / 1.2) : clamp((g - 0.6) / 1.1) * 0.42;
    if (own <= 0 || (i > 0 && g > 4.5)) {
      continue;
    }
    const top = lerp(base, i === 0 ? 0 : base * 0.2, own);
    const line = through(
      [
        at([x, base]),
        at([x * 1.25, lerp(base, top, 0.5)]),
        at([i === 0 ? 0 : x * 1.35, top]),
      ],
      5,
    );
    shoots.push(
      stroked(
        line,
        i === 0 ? stem.lit : toned(r.tuberColor, 0.12),
        (i === 0 ? lerp(0.6, b.stem.width, up) : 0.5) * k,
      ),
    );
    pts.push(...line);
  }
  els.push(
    group({ key: "seedTuber" }, mother.els),
    group({ key: g < 2 ? "sprouts" : "buriedStem" }, shoots),
  );
  pts.push(...mother.pts);
  const stolons = stolonsOf(b, g);
  if (stolons.length > 0) {
    const lines: Element[] = [];
    const tubers: Element[] = [];
    stolons.forEach((s, i) => {
      const swell = swollen(g, i, r.tubers);
      const side = s.end[0] >= 0 ? 1 : -1;
      const page = s.line.map(at);
      // The tip hooks up before it swells.
      const hook: Vec[] =
        swell < 0.05
          ? [
              at([s.end[0] + side * 0.9, s.end[1] + 0.25]),
              at([s.end[0] + side * 0.8, s.end[1] + 1.2]),
            ]
          : [];
      lines.push(stroked([...page, ...hook], stem.lit, 0.42 * k));
      pts.push(...page, ...hook);
      if (swell < 0.05) {
        return;
      }
      const L = r.tuber * s.size * lerp(0.12, 1, swell);
      const W = r.tuberWidth * s.size * lerp(0.14, 1, swell);
      const c = at([
        s.end[0] + side * (L / 2) * 0.94,
        s.end[1] - (L / 2) * 0.2,
      ]);
      const d = drawTuber(
        c,
        L * k,
        W * k,
        s.turn,
        r.tuberColor,
        r.eyes,
        30 + i,
      );
      tubers.push(group({ key: `tuber${i}` }, d.els));
      pts.push(...d.pts);
    });
    els.push(group({ key: "stolons" }, lines));
    if (tubers.length > 0) {
      els.push(group({ key: "tubers" }, tubers));
    }
  }
  return { els, pts, near: 0, way };
}

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

/** The largest measure of a close view, in units. */
const SIZE = 4;

/**
 * The first stages of a tuber plant up close, from 0 (the planted
 * tuber) through 1 (its eyes sprouting), 2 (a shoot out of the soil,
 * roots from the buried stem) to 3 (its first leaves).
 */
export function drawTuberEarly(b: PlantBuild, grow: number): Whole {
  const r = b.root;
  const g = clamp(grow, 0, 3);
  const top = sproutHeight(b);
  const deep = PLANTED + r.tuberWidth * 1.5;
  const k = SIZE / (top + deep);
  const half = SIZE * 0.46;
  const soil: Vec[] = [
    [-half, 0],
    [half, 0],
    [half, -deep * k],
    [-half, -deep * k],
  ];
  const els: Element[] = [filled(soil, SOIL, { key: "soil" })];
  const ink: Vec[] = [];
  const c: Vec = [0, -PLANTED * k];
  const anchors: Record<string, Vec> = { seedTuber: c };
  const roots = smoothstep(clamp((g - 0.9) / 2));
  if (roots > 0) {
    for (let i = 0; i < 8; i++) {
      const s = i % 2 === 0 ? 1 : -1;
      const y = -PLANTED * lerp(0.25, 0.72, Math.floor(i / 2) / 3);
      const len = r.tuber * 0.95 * roots * lerp(0.7, 1, hashed(i, 4));
      const line = through(
        [
          [0, y],
          [s * len * 0.55, y - len * 0.14],
          [s * len, y - len * 0.5],
        ].map(([x, v]): Vec => [x! * k, v! * k]),
        5,
      );
      els.push(
        stroked(line, r.color, 0.22 * k, i === 0 ? { key: "roots" } : {}),
      );
      ink.push(...line);
    }
    anchors["roots"] = [r.tuber * 0.5 * roots * k, -PLANTED * 0.36 * k];
  }
  const mother = drawTuber(
    c,
    r.tuber * k,
    r.tuberWidth * k,
    6 * DEG,
    r.tuberColor,
    r.eyes,
    3,
    0.25 * clamp(g - 2),
    true,
  );
  const tip = PLANTED * clamp(g / 1.8) + top * 0.55 * clamp((g - 1.6) / 1.4);
  const from = -PLANTED + r.tuberWidth * 0.4;
  const pale = toned(r.tuberColor, 0.13);
  const sprouts: Element[] = [];
  const y = Math.max(from, -PLANTED + tip);
  if (g > 0.05) {
    for (const [i, x] of [0, 2.2, -2.3].entries()) {
      const to = i === 0 ? y : lerp(from, from + PLANTED * 0.34, clamp(g / 2));
      const line = through(
        [
          [x * k, from * k],
          [x * 1.15 * k, lerp(from, to, 0.5) * k],
          [x * (i === 0 ? 0 : 1.2) * k, to * k],
        ],
        5,
      );
      const green = i === 0 && to > 0;
      sprouts.push(
        stroked(line, pale, (i === 0 ? 0.85 : 0.6) * k),
        ...(green
          ? [
              stroked(
                [
                  [0, 0],
                  [0, to * k],
                ],
                tonesOf(b.stem.color).base,
                0.85 * k,
              ),
            ]
          : []),
      );
      ink.push(...line);
    }
    anchors["sprouts"] = [0, lerp(from, Math.min(y, 0), 0.6) * k];
  }
  els.push(group({ key: "seedTuber" }, mother.els));
  ink.push(...mother.pts);
  if (sprouts.length > 0) {
    els.push(group({ key: "sprouts" }, sprouts));
  }
  const leaves = smoothstep(clamp((g - 2) / 1));
  if (leaves > 0 && y > 0) {
    const first: Element[] = [];
    const lb: Blade = leafletBlade(b.leaf, leaves * 0.75);
    for (const a of [32, 62, 90, 118, 148]) {
      const turn = a * DEG;
      const [cs, sn] = [libm.cos(turn), libm.sin(turn)];
      const line = bladeOutline(lb, 24).map(([u, v]): Vec => [
        (u * cs - v * sn) * k,
        y * k + (u * sn + v * cs) * k,
      ]);
      first.push(
        filled(
          line,
          a < 90
            ? tonesOf(b.leaf.color).shade
            : a === 90
              ? tonesOf(b.leaf.color).lit
              : tonesOf(b.leaf.color).base,
        ),
      );
      ink.push(...line);
    }
    els.push(group({ key: "firstLeaves" }, first));
    anchors["firstLeaves"] = [0, (y + lb.length * 0.5) * k];
  }
  els.push(
    filled(
      [
        [-half, 0],
        [half, 0],
        [half, -0.04],
        [-half, -0.04],
      ],
      "#8a6a4a",
      { key: "ground" },
    ),
  );
  return {
    els: [group({ key: "seedling" }, els)],
    pts: [...soil, ...ink, [-half, top * k], [half, top * k]],
    anchors,
    ink,
  };
}

/**
 * One tuber up close, lying on its side: its eyes in their spiral,
 * closest at the bud end, each a bud over the scar of a leaf; the rough
 * stub of the stolon it swelled on at the other; its skin's pores.
 */
export function drawTuberClose(b: PlantBuild): Whole {
  const r = b.root;
  const k = SIZE / (r.tuber * 1.3);
  const [L, W] = [r.tuber * k, r.tuberWidth * k];
  const els: Element[] = [];
  // The stolon it grew at the end of.
  const stub = through(
    [
      [-L * 0.47, 0],
      [-L * 0.56, W * 0.02],
      [-L * 0.66, W * 0.07],
    ],
    5,
  );
  els.push(
    stroked(stub, tonesOf(buried(b)).base, 0.5 * k, {
      key: "stolon",
    }),
  );
  const d = drawTuber([0, 0], L, W, 0, r.tuberColor, r.eyes, 3, 0, true);
  const pores: P.Subpath[] = [];
  for (let i = 0; i < 70; i++) {
    const x = (hashed(i, 1) * 2 - 1) * 0.9;
    const y = (hashed(i, 2) * 2 - 1) * Math.sqrt(1 - x * x) * 0.9;
    pores.push(
      ...lined(
        oval([(x * L) / 2, (y * W) / 2], W * 0.0065, W * 0.0065, 5),
        true,
      ),
    );
  }
  els.push(
    group({ key: "tuber" }, [
      ...d.els.slice(0, 3),
      path(pores, {
        key: "lenticels",
        fill: toned(r.tuberColor, -0.16),
        stroke: null,
      }),
      ...d.els.slice(3),
    ]),
  );
  const eye = eyesOf(r.eyes).reduce((p, q) => (q.face > p.face ? q : p));
  return {
    els,
    pts: [...d.pts, ...stub],
    anchors: {
      budEnd: [L * 0.47, 0],
      stolonEnd: [-L * 0.47, 0],
      eye: [(eye.x * L) / 2, (eye.y * W) / 2],
    },
  };
}
