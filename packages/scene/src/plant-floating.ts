/**
 * A floating aquatic (plant.ts, `form: "aquatic"` with `root.type:
 * "free"`), a duckweed's kind: no rhizome in the mud and no stalks, but
 * a colony of fronds lying on the surface, each a stem and leaf in one
 * (`leaf.kind: "frond"`), each with one root hanging free in the water,
 * sheathed where it leaves the frond and capped at its tip.
 *
 * It grows by budding, not from seed: `grow` takes it from one frond
 * (0) through daughters budding from the pouch on each side of its base
 * and their own daughters budding in turn, to a colony of
 * `leaf.colony` fronds held together by their stalks (6), the youngest
 * still budding. Its rare flower, a spathe in a pouch round two stamens
 * and a pistil, is drawn only when a story opens it (`open`) or looks
 * at it up close. A wind ripples the water and drifts the colony, its
 * roots trailing; it has no stem to sway.
 *
 * Up close, `organ: "leaf"` is a frond with a daughter budding and its
 * root, `organ: "root"` the root from its sheath to its cap, `organ:
 * "flower"` the spathe and what it holds, `organ: "fruit"` the utricle
 * and its ribbed seed. Cut, the frond shows its stomata in its upper
 * face, its green tissue, one layer of air chambers under it, raphides,
 * and a vascular strand with no tracheids.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { block, top, WATER } from "./plant-aquatic.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  HEIGHT,
  lined,
  lookAt,
  oval,
  pageOf,
  through,
} from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import { CHLOROPLAST, cell, many, WALL, walls } from "./plant-sections.ts";
import type { Organ, PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** Whether a plant floats free at the surface, its roots hanging in the water. */
export function floats(b: PlantBuild): boolean {
  return b.form === "aquatic" && b.root.type === "free";
}

// ----- A frond --------------------------------------------------------------------------

/**
 * Where a frond is widest, along it from its base: elliptic to broadly
 * obovate, its apex rounded (VicFlora), so a little past its middle.
 * Judged from that wording; no flora measures it.
 */
const WIDEST = 0.55;
const BULGE = libm.log(0.5) / libm.log(WIDEST);

/**
 * Its node, along it from its base: where its root and the stalk that
 * held it to its mother leave it, and its two budding pouches open at
 * the margin on either side. Judged from drawings of the frond; the
 * floras place it near the base without a measure.
 */
const NODE = 0.22;

/** Where along it its pouches open, from its base (judged, as the node is). */
const POUCH = 0.1;

/** A frond's half width `s` of the way from its base to its tip. */
function halfWidth(s: number, W: number): number {
  const t = libm.sin(Math.PI * libm.pow(clamp(s), BULGE));
  return (W / 2) * libm.pow(Math.max(0, t), 0.7);
}

/** A frond's outline in its own plane, its base at the origin and its tip along +x. */
function frondOutline(L: number, W: number, n = 14): Vec[] {
  const along = (j: number): number => (1 - libm.cos((Math.PI * j) / n)) / 2;
  const pts: Vec[] = [];
  for (let j = 0; j <= n; j++) {
    const s = along(j);
    pts.push([s * L, halfWidth(s, W)]);
  }
  for (let j = n - 1; j >= 1; j--) {
    const s = along(j);
    pts.push([s * L, -halfWidth(s, W)]);
  }
  return pts;
}

/** A frond on the water: its base, its axis's angle, its length and width. */
interface Placed {
  readonly base: Vec;
  readonly a: number;
  readonly L: number;
  readonly W: number;
}

/** A point of a frond's own plane on the water's. */
function onWater(f: Placed, p: Vec): Vec {
  const [c, s] = [libm.cos(f.a), libm.sin(f.a)];
  return [f.base[0] + p[0] * c - p[1] * s, f.base[1] + p[0] * s + p[1] * c];
}

/** Its pouch on side `side` (1 its left, -1 its right). */
function pouchOf(f: Placed, side: number): Vec {
  return onWater(f, [POUCH * f.L, side * halfWidth(POUCH, f.W) * 0.85]);
}

/** Its node. */
const nodeOf = (f: Placed): Vec => onWater(f, [NODE * f.L, 0]);

// ----- The colony -----------------------------------------------------------------------

/**
 * Each frond's turn off its mother's axis, degrees, and the frond it
 * buds from, in the order they bud. A daughter comes from one pouch and
 * the next from the other (Acosta et al. 2021), each lying at less than
 * 90° to the one it came from (VicFlora), so the colony spreads round
 * the pouches at its middle.
 */
const TURNS = [0, -120, 120, 180, -60, 60, -150, 150];
const PARENTS = [-1, 0, 0, 1, 1, 2, 3, 3];

/** The stalk (stipe) a daughter is held out of its mother's pouch on, of the daughter's length (judged). */
const STIPE = 0.12;

/** How long a frond takes to grow from a bud to its full size, in counts of `grow`. */
const GROWING = 2;

interface FrondSlot extends Placed {
  readonly i: number;
  readonly gen: number;
  readonly parent: number;
  /** Where it buds from on its mother, and the side. */
  readonly pouch: Vec | null;
  /** How far it has grown (0 to 1), and its root. */
  readonly grown: number;
  readonly root: number;
}

/**
 * The colony at stage `g`: the mother grown at 0, each daughter budding
 * in turn so that the last of `colony` is a bud at 6.
 */
function colonyOf(b: PlantBuild, g: number): FrondSlot[] {
  const n = clamp(b.leaf.colony, 1, TURNS.length);
  const L = b.leaf.length;
  const W = b.leaf.width;
  const a0 = 60 * DEG;
  const out: FrondSlot[] = [
    {
      i: 0,
      gen: 0,
      parent: -1,
      pouch: null,
      base: [0, 0],
      a: a0,
      L,
      W,
      grown: 1,
      root: 1,
    },
  ];
  for (let i = 1; i < n; i++) {
    const born = 0.4 + ((i - 1) * 4.8) / Math.max(1, n - 2);
    if (g <= born) {
      break;
    }
    const parent = out[PARENTS[i]!];
    if (parent === undefined) {
      break;
    }
    const grown = smoothstep(clamp((g - born) / GROWING));
    const gen = parent.gen + 1;
    const k = lerp(0.12, 1, grown) * (1 - 0.06 * gen);
    const turn = TURNS[i]! - TURNS[PARENTS[i]!]!;
    const side = libm.sin(turn * DEG) >= 0 ? 1 : -1;
    const a = a0 + TURNS[i]! * DEG;
    const pouch = pouchOf(parent, side);
    const stipe = STIPE * L * k;
    out.push({
      i,
      gen,
      parent: parent.i,
      pouch,
      base: [
        pouch[0] + libm.cos(a) * stipe * 0.4,
        pouch[1] + libm.sin(a) * stipe * 0.4,
      ],
      a,
      L: L * k,
      W: W * k,
      grown,
      root: smoothstep(clamp((g - born - 0.3) / 2.2)),
    });
  }
  return out;
}

/**
 * The camera for the whole plant: well above the water, higher than a
 * rooted plant's, so the colony on the surface reads over its roots,
 * which hang a dozen fronds' lengths under it.
 */
const FLOAT_LOOK = lookAt(60);

/** The view of the whole floating plant: its height, frond to root tip, `HEIGHT` units. */
function floatView(b: PlantBuild): View {
  return { look: FLOAT_LOOK, k: HEIGHT / b.size };
}

/**
 * How far a full gust drifts the colony, of a frond's length, and turns
 * it, radians: a drawing's judgment, enough to see it move.
 */
const DRIFT = 0.8;
const TURN = 12 * DEG;

/** The colony moved by the wind's push `bend` (-1 to 1). */
function drifted(f: FrondSlot, bend: number, L: number): FrondSlot {
  if (bend === 0) {
    return f;
  }
  const t = bend * TURN;
  const [c, s] = [libm.cos(t), libm.sin(t)];
  const at = (p: Vec): Vec => [
    p[0] * c - p[1] * s + bend * DRIFT * L,
    p[0] * s + p[1] * c,
  ];
  return {
    ...f,
    base: at(f.base),
    a: f.a + t,
    pouch: f.pouch === null ? null : at(f.pouch),
  };
}

/** The water's measures round the colony grown, and the depth its roots hang to. */
function pondOf(b: PlantBuild): {
  x: number;
  y: number;
  mud: number;
  deep: number;
} {
  let reach = b.leaf.length;
  for (const f of colonyOf(b, 6)) {
    for (const p of frondOutline(f.L, f.W, 6)) {
      const q = onWater(f, p);
      reach = Math.max(reach, Math.hypot(q[0], q[1]));
    }
  }
  return {
    x: (reach + DRIFT * b.leaf.length) * 1.35,
    y: reach * 1.25,
    mud: 0,
    deep: b.root.depth * 1.12 + b.leaf.length,
  };
}

/** The root's width, of its frond's (judged: the floras give its length, not its girth). */
const ROOT_WIDTH = 0.08;

/** The root cap's length, of the frond's: obtuse and well marked (Burren; Sánchez Anta 1984), unmeasured, so judged. */
const CAP = 0.2;

/** The root cap's color, a little darker than the root so it reads: a drawing's choice. */
const CAP_COLOR = "#c9c2a0";

/** A frond's root hanging from its node, trailing behind a drift. */
function rootLine(f: FrondSlot, b: PlantBuild, bend: number): V3[] {
  const [x, y] = nodeOf(f);
  const len = b.root.depth * f.root * (1 - 0.06 * f.gen);
  const lag = -bend * DRIFT * b.leaf.length;
  const T = thicknessOf(b);
  return [
    [x, y, -T],
    [x + lag * 0.25, y, -T - len * 0.5],
    [x + lag * 0.55, y, -T - len],
  ];
}

/** A frond's thickness, cm. */
function thicknessOf(b: PlantBuild): number {
  return (b.leaf.anatomy?.thickness ?? 300) / 10000;
}

/** A frond on the water: its rim of underside where it shows, and its face. */
function frondOnWater(w: View, b: PlantBuild, f: Placed, key: string): Element {
  const rim = frondOutline(f.L, f.W).map((p) => {
    const [x, y] = onWater(f, p);
    return pageOf(w, [x, y, 0]);
  });
  const drop = thicknessOf(b) * w.look.u[2] * w.k;
  return group({ key }, [
    filled(
      rim.map(([x, y]) => [x, y - drop] as Vec),
      b.leaf.under,
    ),
    filled(rim, b.leaf.color),
  ]);
}

/** The rare flower in a pouch of the mother, open `open`: a spathe, its stamens and stigma pushed out. */
function flowerOnWater(
  w: View,
  b: PlantBuild,
  f: Placed,
  open: number,
): Element[] {
  const [x, y] = pouchOf(f, 1);
  const fl = b.flower;
  const foot = pageOf(w, [x, y, 0]);
  const sac = oval(
    [foot[0], foot[1] + (fl.length / 2) * w.k * 0.6],
    (fl.width / 2) * w.k,
    (fl.length / 2) * w.k * 0.6,
    12,
  );
  const up = (fl.filament + fl.anther) * w.k * lerp(0.3, 1, open);
  const stamens: Vec[][] = [-1, 1].map((s) => [
    [foot[0] + s * fl.width * 0.2 * w.k, foot[1] + fl.length * 0.3 * w.k],
    [foot[0] + s * fl.width * 0.45 * w.k, foot[1] + up],
  ]);
  return [
    group({ key: "flower" }, [
      ...stamens.map((l) => stroked(l, fl.antherColor, fl.anther * w.k * 0.6)),
      filled(sac, fl.color, { opacity: 0.85 }),
    ]),
  ];
}

export function drawFloating(
  b: PlantBuild,
  st: PlantState,
  flowering: boolean,
): Whole {
  const w = floatView(b);
  const s = pondOf(b);
  const L = b.leaf.length;
  const bend = st.bend;
  const fronds = colonyOf(b, st.grow).map((f) => drifted(f, bend, L));
  const els: Element[] = [];
  const pts: Vec[] = [];
  // The roots, under the water.
  const roots: Element[] = [];
  const caps: Element[] = [];
  const rootTone = toned(b.root.color, -0.22);
  for (const f of fronds) {
    if (f.root <= 0) {
      continue;
    }
    const line = through(
      rootLine(f, b, bend).map((p) => pageOf(w, p)),
      6,
    );
    const width = Math.max(0.012, f.W * ROOT_WIDTH * w.k);
    roots.push(stroked(line, rootTone, width * 1.5));
    roots.push(stroked(line, b.root.color, width));
    // The cap over its last stretch.
    const capLen = f.L * CAP * w.k;
    const tip = line.at(-1)!;
    const before = line.at(-2)!;
    const d = Math.hypot(tip[0] - before[0], tip[1] - before[1]) || 1;
    const back: Vec = [
      tip[0] + ((before[0] - tip[0]) / d) * capLen,
      tip[1] + ((before[1] - tip[1]) / d) * capLen,
    ];
    caps.push(stroked([back, tip], CAP_COLOR, width * 1.3));
    pts.push(...line);
  }
  els.push(group({ key: "roots" }, roots));
  if (caps.length > 0) {
    els.push(group({ key: "rootCap" }, caps));
  }
  // The water over them, clear, and its surface.
  const face = block(w, s, -s.deep, 0);
  const surface = top(w, s, 0);
  els.push(filled(face, WATER, { key: "water", opacity: 0.12 }));
  els.push(
    filled(surface, toned(WATER, 0.1), { key: "waterSurface", opacity: 0.14 }),
  );
  els.push(
    stroked(
      [surface[0]!, surface[1]!],
      toned(WATER, 0.1),
      s.deep * w.k * 0.004,
      {
        opacity: 0.8,
      },
    ),
  );
  pts.push(...face);
  // A wind's ripples across the surface, gone when it drops.
  if (bend !== 0) {
    const lines: Vec[][] = [];
    for (let j = 0; j < 6; j++) {
      const y0 = -s.y + ((j + 0.5) / 6) * 2 * s.y;
      const line: Vec[] = [];
      for (let m = 0; m <= 16; m++) {
        const x = -s.x * 0.92 + (m / 16) * 1.84 * s.x;
        const y = y0 + libm.sin(m * 1.3 + j * 2.1 + bend * 3) * s.y * 0.04;
        line.push(pageOf(w, [x, clamp(y, -s.y, s.y), 0]));
      }
      lines.push(line);
    }
    els.push(
      path(
        lines.flatMap((l) => lined(l)),
        {
          key: "ripples",
          fill: null,
          stroke: toned(WATER, -0.1),
          width: s.y * w.k * 0.012,
          opacity: Math.abs(bend) * 0.7,
          cap: "round",
        },
      ),
    );
  }
  // The fronds on it, the youngest under the pouch it buds from.
  const daughters: Element[] = [];
  for (const f of [...fronds].reverse()) {
    if (f.i === 0) {
      continue;
    }
    daughters.push(frondOnWater(w, b, f, `daughter${f.i}`));
  }
  if (daughters.length > 0) {
    els.push(group({ key: "daughters" }, daughters));
  }
  const mother = fronds[0]!;
  els.push(frondOnWater(w, b, mother, "frond"));
  if (flowering) {
    els.push(...flowerOnWater(w, b, mother, st.open));
  }
  for (const f of fronds) {
    for (const p of frondOutline(f.L, f.W, 6)) {
      const [x, y] = onWater(f, p);
      pts.push(pageOf(w, [x, y, 0]));
    }
  }
  const [mx, my] = onWater(mother, [mother.L * 0.55, 0]);
  const motherRoot = rootLine(mother, b, bend);
  // Its frond is no leaf and it has no stem: no "leaf" or "base" to
  // point at, but its parts by name.
  const anchors: Record<string, Vec> = {
    frond: pageOf(w, [mx, my, 0]),
    water: pageOf(w, [s.x * 0.8, -s.y, -s.deep * 0.6]),
    surface: pageOf(w, [-s.x * 0.85, 0, 0]),
    roots: pageOf(w, [motherRoot[1]![0], motherRoot[1]![1], motherRoot[1]![2]]),
  };
  if (flowering) {
    anchors["flower"] = pageOf(w, [...pouchOf(mother, 1), 0]);
  }
  return { els, pts, anchors };
}

/** The box's points of the floating plant: grown, in a gust either way, flowering. */
export function floatingPoints(b: PlantBuild, wind: number): Vec[] {
  const pts: Vec[] = [];
  for (const bend of wind === 0 ? [0] : [-wind, 0, wind]) {
    for (const grow of [5, 6]) {
      const st: PlantState = {
        grow,
        open: 1,
        wilt: 0,
        bend,
        swing: 0,
        day: 0,
        year: 0,
        light: null,
        catch: null,
      };
      pts.push(...drawFloating(b, st, true).pts);
    }
  }
  return pts;
}

// ----- Up close -------------------------------------------------------------------------

/** The close views' camera on a frond: from above and in front. */
const FROND_LOOK = lookAt(50);

/** A zigzag across a line at `at` going `dir` (unit), `r` either side: where a drawing breaks a long thing off. */
function breakMark(at: Vec, dir: Vec, r: number): Vec[] {
  const n: Vec = [-dir[1], dir[0]];
  return [-1, -0.33, 0.33, 1].map((t, j): Vec => [
    at[0] + n[0] * t * r + dir[0] * (j % 2 === 0 ? -1 : 1) * r * 0.25,
    at[1] + n[1] * t * r + dir[1] * (j % 2 === 0 ? -1 : 1) * r * 0.25,
  ]);
}

/**
 * A frond up close from above, a daughter budding from one pouch on a
 * short stalk and a younger bud in the other, its three faint veins
 * from the node, and its root hanging from the node under it, broken
 * off: it hangs many times the frond's length. Its sheath, under the
 * frond, is the root's own view's (`organ: "root"`).
 */
function drawFrondClose(b: PlantBuild): Whole {
  const L = b.leaf.length;
  const W = b.leaf.width;
  const k = 2.4 / L;
  const w: View = { look: FROND_LOOK, k };
  const at = (p: Vec, z = 0): Vec => pageOf(w, [p[0], p[1], z]);
  const mother: Placed = { base: [-L * 0.4, 0], a: -10 * DEG, L, W };
  const bud = (
    side: number,
    share: number,
    turn: number,
  ): Placed & { pouch: Vec } => {
    const pouch = pouchOf(mother, side);
    const a = mother.a + turn * DEG;
    const stipe = STIPE * L * Math.max(share, 0.3);
    return {
      pouch,
      base: [pouch[0] + libm.cos(a) * stipe, pouch[1] + libm.sin(a) * stipe],
      a,
      L: L * share,
      W: W * share,
    };
  };
  const daughter = bud(1, 0.55, 120);
  const young = bud(-1, 0.16, -120);
  const fronds = [mother, daughter, young];
  const els: Element[] = [];
  const pts: Vec[] = [];
  // The water's surface round them.
  const flat = fronds.flatMap((f) =>
    frondOutline(f.L, f.W, 6).map((p) => onWater(f, p)),
  );
  const pad = L * 0.3;
  const [x0, x1] = [
    Math.min(...flat.map((p) => p[0])) - pad,
    Math.max(...flat.map((p) => p[0])) + pad,
  ];
  const [y0, y1] = [
    Math.min(...flat.map((p) => p[1])) - pad,
    Math.max(...flat.map((p) => p[1])) + pad,
  ];
  const sea: Vec[] = [at([x0, y0]), at([x1, y0]), at([x1, y1]), at([x0, y1])];
  els.push(filled(sea, WATER, { key: "waterSurface", opacity: 0.14 }));
  pts.push(...sea);
  // The root under the node.
  const T = thicknessOf(b);
  const node = nodeOf(mother);
  const rw = W * ROOT_WIDTH * k * 1.3;
  const drop = L * 1.6;
  const rootTop = at(node, -T);
  const rootEnd = at(node, -T - drop);
  const tone = toned(b.root.color, -0.22);
  const broken = breakMark(rootEnd, [0, -1], rw * 1.1);
  els.push(
    group({ key: "freeRoot" }, [
      stroked([rootTop, rootEnd], tone, rw * 1.35, { cap: "butt" }),
      stroked([rootTop, rootEnd], b.root.color, rw, { cap: "butt" }),
    ]),
    stroked(broken, tone, rw * 0.25),
  );
  pts.push(rootTop, rootEnd, ...broken);
  // The young bud, the daughter on its stalk, then the mother over both.
  const stalk = (d: Placed & { pouch: Vec }): Element =>
    stroked([at(d.pouch), at(d.base)], toned(b.leaf.color, 0.08), W * 0.09 * k);
  els.push(stalk(young), frondOnWater(w, b, young, "bud"));
  els.push(
    group({ key: "stipe" }, [stalk(daughter)]),
    frondOnWater(w, b, daughter, "daughter"),
  );
  const rim = frondOutline(L, W).map((p) => at(onWater(mother, p)));
  const under = rim.map(([x, y]) => [x, y - T * w.look.u[2] * k] as Vec);
  els.push(filled(under, b.leaf.under, { key: "underside" }));
  els.push(filled(rim, b.leaf.color, { key: "frond" }));
  pts.push(...rim, ...under);
  for (const d of [daughter, young]) {
    pts.push(...frondOutline(d.L, d.W).map((p) => at(onWater(d, p))));
  }
  // Its veins from the node: one to near its tip, the others beside it.
  const n = Math.max(1, b.leaf.veins);
  const veins: Vec[][] = [];
  for (let j = 0; j < n; j++) {
    const off = n === 1 ? 0 : (j / (n - 1)) * 2 - 1;
    const line: Vec[] = [];
    for (let m = 0; m <= 8; m++) {
      const s = lerp(NODE, off === 0 ? 0.88 : 0.74, m / 8);
      const y = off * halfWidth(s, W) * 0.55 * Math.min(1, (s - NODE) * 3.2);
      line.push(at(onWater(mother, [s * L, y])));
    }
    veins.push(line);
  }
  els.push(
    path(
      veins.flatMap((v) => lined(v)),
      {
        key: "veins",
        fill: null,
        stroke: toned(b.leaf.color, 0.1),
        width: W * 0.025 * k,
        cap: "round",
      },
    ),
  );
  // The node, and the two pouches opening at the base's margin.
  const nodeAt = at(node);
  els.push(
    filled(
      oval(nodeAt, W * 0.05 * k, W * 0.04 * k, 10),
      toned(b.leaf.color, -0.12),
      { key: "node" },
    ),
  );
  const slit = (side: number): Vec[] =>
    [0.03, POUCH, 0.19].map((s) =>
      at(onWater(mother, [s * L, side * halfWidth(s, W) * 0.9])),
    );
  els.push(
    group({ key: "pouch" }, [
      stroked(slit(-1), toned(b.leaf.color, -0.18), W * 0.04 * k),
      stroked(slit(1), toned(b.leaf.color, -0.18), W * 0.04 * k),
    ]),
  );
  const anchors: Record<string, Vec> = {
    frond: at(onWater(mother, [L * 0.62, -W * 0.18])),
    veins: at(onWater(mother, [L * 0.6, halfWidth(0.6, W) * 0.3])),
    node: nodeAt,
    pouch: slit(-1)[1]!,
    daughter: at(onWater(daughter, [daughter.L * 0.6, 0])),
    stipe: at([
      (daughter.pouch[0] + daughter.base[0]) / 2,
      (daughter.pouch[1] + daughter.base[1]) / 2,
    ]),
    freeRoot: at(node, -T - drop * 0.75),
    underside: under[Math.floor(under.length * 0.7)]!,
    waterSurface: sea[1]!,
  };
  return { els, pts, anchors };
}

/**
 * The root alone, from the side: its top in its sheath under the
 * frond's edge, its length broken off, its tip in its cap. The sheath
 * and the cap are two parts, one at each end.
 */
function drawRootClose(b: PlantBuild): Whole {
  const L = b.leaf.length;
  const k = 3.2 / L;
  const T = Math.max(thicknessOf(b) * k, 0.12);
  const rw = b.leaf.width * ROOT_WIDTH * k;
  const x0 = -1.6;
  const x = x0 + NODE * L * k;
  const y0 = 2;
  const els: Element[] = [];
  // The frond, edge on, floating: its top in the air.
  const frond: Vec[] = through(
    [
      [x0, y0 + T * 0.5],
      [x0 + 0.4, y0 + T],
      [x0 + 3.0, y0 + T],
      [x0 + 3.2, y0 + T * 0.5],
      [x0 + 3.0, y0],
      [x0 + 0.4, y0],
    ],
    5,
    true,
  );
  const water: Vec[] = [
    [x0 - 0.2, y0 + T * 0.35],
    [x0 + 3.4, y0 + T * 0.35],
    [x0 + 3.4, -2.25],
    [x0 - 0.2, -2.25],
  ];
  els.push(filled(water, WATER, { key: "water", opacity: 0.12 }));
  els.push(filled(frond, b.leaf.color, { key: "frond" }));
  els.push(
    filled(
      [
        [x0 + 0.1, y0 + T * 0.3],
        [x0 + 3.1, y0 + T * 0.3],
        [x0 + 3.0, y0],
        [x0 + 0.4, y0],
      ],
      b.leaf.under,
    ),
  );
  const tone = toned(b.root.color, -0.22);
  const gapTop = 0.45;
  const gapBottom = 0.2;
  const tipY = -2.0;
  const root = (from: number, to: number): Element[] => [
    stroked(
      [
        [x, from],
        [x, to],
      ],
      tone,
      rw * 1.25,
      { cap: "butt" },
    ),
    stroked(
      [
        [x, from],
        [x, to],
      ],
      b.root.color,
      rw,
      { cap: "butt" },
    ),
  ];
  const capLen = rw * 2.8;
  els.push(
    group({ key: "freeRoot" }, [
      ...root(y0, gapTop),
      ...root(gapBottom, tipY + capLen * 0.6),
    ]),
  );
  for (const yy of [gapTop, gapBottom]) {
    els.push(stroked(breakMark([x, yy], [0, -1], rw * 1.2), tone, rw * 0.18));
  }
  // The sheath: a sleeve round its top, its lower rim free.
  const sheathLen = rw * 4.2;
  const sw = rw * 0.85;
  const sheath: Vec[] = [
    [x - sw, y0],
    [x + sw, y0],
    [x + sw * 0.92, y0 - sheathLen],
    [x + sw * 0.7, y0 - sheathLen - rw * 0.2],
    [x - sw * 0.7, y0 - sheathLen - rw * 0.2],
    [x - sw * 0.92, y0 - sheathLen],
  ];
  els.push(
    group({ key: "rootSheath" }, [
      filled(sheath, mix(b.root.color, "#ffffff", 0.35), { opacity: 0.9 }),
      stroked([...sheath, sheath[0]!], tone, rw * 0.12),
    ]),
  );
  // The cap: a thimble over the tip, obtuse.
  const cw = rw * 0.62;
  const cap: Vec[] = through(
    [
      [x - cw, tipY + capLen],
      [x - cw * 1.02, tipY + capLen * 0.4],
      [x - cw * 0.7, tipY + capLen * 0.08],
      [x, tipY],
      [x + cw * 0.7, tipY + capLen * 0.08],
      [x + cw * 1.02, tipY + capLen * 0.4],
      [x + cw, tipY + capLen],
    ],
    4,
  );
  els.push(
    group({ key: "rootCap" }, [
      filled(cap, CAP_COLOR),
      stroked(cap, toned(CAP_COLOR, -0.2), rw * 0.12),
    ]),
  );
  const pts: Vec[] = [...frond, ...water, ...cap, ...sheath];
  const anchors: Record<string, Vec> = {
    frond: [x0 + 2.2, y0 + T * 0.7],
    rootSheath: [x + sw, y0 - sheathLen * 0.55],
    freeRoot: [x + rw * 0.5, (gapBottom + tipY) / 2],
    rootCap: [x + cw, tipY + capLen * 0.4],
    water: [x0 + 2.8, -1.2],
  };
  return { els, pts, anchors };
}

/**
 * The flower up close, from the side: a spathe, a membranous sac open
 * at its top, in a budding pouch at the frond's edge, round a pistil
 * and two stamens, with no petals or sepals. Opening, the stigma comes
 * out first, then one stamen and the other.
 */
function drawSpatheClose(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const tall = Math.max(
    fl.filament + fl.anther,
    fl.ovary + fl.style,
    fl.length,
  );
  const k = 3.3 / tall;
  const y0 = -1.75;
  const els: Element[] = [];
  // The frond's edge across the foot, the pouch open in it.
  const frond: Vec[] = [
    [-2, y0 - 0.35],
    [2, y0 - 0.35],
    [2, y0 + 0.05],
    [-2, y0 + 0.05],
  ];
  els.push(filled(frond, b.leaf.color, { key: "frond" }));
  const pouch = oval([0, y0], fl.width * k * 0.75, 0.14, 18);
  els.push(filled(pouch, toned(b.leaf.color, -0.2), { key: "pouch" }));
  // The spathe's far wall behind what it holds; its near wall is drawn
  // as its edge alone, so the pistil and stamens show inside it.
  const sh = fl.length * k;
  const sw = fl.width * k * 0.5;
  const spathe: Vec[] = through(
    [
      [-sw * 0.85, y0 + sh],
      [-sw * 1.05, y0 + sh * 0.5],
      [-sw * 0.75, y0 + sh * 0.08],
      [0, y0 - 0.02],
      [sw * 0.75, y0 + sh * 0.08],
      [sw * 1.05, y0 + sh * 0.5],
      [sw * 0.85, y0 + sh],
    ],
    5,
  );
  const mouth = oval([0, y0 + sh], sw * 0.85, sw * 0.22, 16);
  els.push(filled(spathe, fl.color, { key: "spathe", opacity: 0.8 }));
  // The pistil: a flask, its ovary at the foot, its style up, a stigma
  // like a funnel; the stigma out first.
  const pistilOut = smoothstep(clamp(open / 0.4));
  const ovH = fl.ovary * k;
  const ovW = fl.ovaryWidth * k;
  const styleH = fl.style * k * lerp(0.55, 1, pistilOut);
  const ovary = oval([0, y0 + ovH / 2], ovW / 2, ovH / 2, 20);
  const styleTop: Vec = [0, y0 + ovH + styleH];
  const stigma: Vec[] = [
    [-ovW * 0.32, styleTop[1] + ovW * 0.18],
    [ovW * 0.32, styleTop[1] + ovW * 0.18],
    [ovW * 0.08, styleTop[1] - ovW * 0.05],
    [-ovW * 0.08, styleTop[1] - ovW * 0.05],
  ];
  const ovule = oval([0, y0 + ovH * 0.45], ovW * 0.22, ovH * 0.24, 12);
  els.push(
    group({ key: "pistil" }, [
      stroked([[0, y0 + ovH * 0.9], styleTop], fl.pistilColor, ovW * 0.14, {
        key: "style",
      }),
      filled(ovary, fl.pistilColor, { key: "ovary" }),
      filled(ovule, toned(fl.pistilColor, 0.18), { key: "ovule" }),
      filled(stigma, fl.stigmaColor, { key: "stigma" }),
    ]),
  );
  // The two stamens, each a filament and an anther of two halves.
  const filaments: Vec[][] = [];
  const anthers: Vec[][] = [];
  const tips: Vec[] = [];
  [-1, 1].forEach((s, j) => {
    const out = smoothstep(clamp((open - 0.3 - j * 0.3) / 0.4));
    const h = fl.filament * k * lerp(0.45, 1, out);
    const foot: Vec = [s * ovW * 0.75, y0 + ovH * 0.15];
    const tip: Vec = [s * (ovW * 0.75 + fl.width * k * 0.12 * out), y0 + h];
    filaments.push([
      foot,
      [foot[0] + (tip[0] - foot[0]) * 0.5, y0 + h * 0.55],
      tip,
    ]);
    const r = fl.anther * k * 0.5;
    anthers.push(oval([tip[0] - r * 0.45, tip[1] + r * 0.8], r * 0.5, r, 12));
    anthers.push(oval([tip[0] + r * 0.45, tip[1] + r * 0.8], r * 0.5, r, 12));
    tips.push([tip[0], tip[1] + r * 1.8]);
  });
  els.push(
    group({ key: "stamens" }, [
      path(
        filaments.flatMap((f) => lined(f)),
        {
          key: "filaments",
          fill: null,
          stroke: mix(fl.antherColor, "#f4f1ea", 0.6),
          width: fl.anther * k * 0.22,
          cap: "round",
        },
      ),
      many(anthers, fl.antherColor, "anthers"),
    ]),
  );
  // The near wall's edge and its open mouth.
  els.push(
    group({}, [
      stroked(spathe, toned(fl.color, -0.3), sw * 0.05),
      stroked([...mouth, mouth[0]!], toned(fl.color, -0.3), sw * 0.04),
    ]),
  );
  const pts: Vec[] = [
    ...frond,
    ...spathe,
    ...anthers.flat(),
    ...stigma,
    ...tips,
  ];
  const anchors: Record<string, Vec> = {
    spathe: [sw * 0.95, y0 + sh * 0.55],
    stigma: [0, styleTop[1] + ovW * 0.1],
    style: [0, y0 + ovH + styleH * 0.6],
    ovary: [ovW * 0.4, y0 + ovH * 0.5],
    filaments: filaments[1]![1]!,
    anthers: tips[0]!,
    stamens: tips[1]!,
    pouch: [-fl.width * k * 0.6, y0],
    frond: [1.4, y0 - 0.15],
  };
  return { els, pts, anchors };
}

/** A seed, its ribs from end to end and the lid at its top, at `c`, `k` units a centimeter. */
function seedAt(
  b: PlantBuild,
  c: Vec,
  k: number,
  keyed: boolean,
): { els: Element[]; pts: Vec[] } {
  const sd = b.seed;
  const rx = (sd.width / 2) * k;
  const ry = (sd.length / 2) * k;
  // Obovate: widest toward its top (NZ Flora).
  const halfAt = (t: number): number =>
    rx * libm.pow(Math.max(0, 1 - t * t), 0.5) * (1 + 0.12 * t);
  const outline: Vec[] = [];
  for (let j = 0; j <= 24; j++) {
    const t = -1 + (2 * j) / 24;
    outline.push([c[0] + halfAt(t), c[1] + t * ry]);
  }
  for (let j = 23; j >= 1; j--) {
    const t = -1 + (2 * j) / 24;
    outline.push([c[0] - halfAt(t), c[1] + t * ry]);
  }
  const tones = tonesOf(sd.color);
  const els: Element[] = [
    filled(outline, tones.base, keyed ? { key: "seed" } : {}),
  ];
  // The ribs on the near face, as many as half of them show.
  const shown = Math.max(1, Math.round(sd.ribs / 2));
  const ribs: Vec[][] = [];
  for (let j = 0; j < shown; j++) {
    const u = -1 + (2 * (j + 0.5)) / shown;
    const line: Vec[] = [];
    for (let m = 0; m <= 10; m++) {
      const t = -0.92 + (m / 10) * 1.7;
      line.push([c[0] + u * halfAt(t) * 0.95, c[1] + t * ry]);
    }
    ribs.push(line);
  }
  if (sd.ribs > 0) {
    els.push(
      path(
        ribs.flatMap((r) => lined(r)),
        {
          ...(keyed ? { key: "ribs" } : {}),
          fill: null,
          stroke: tones.shade,
          width: rx * 0.05,
          cap: "round",
        },
      ),
    );
  }
  if (sd.operculum) {
    // The lid: a cap at its top, ringed where it comes away.
    const at = 0.8;
    const lid: Vec[] = outline.filter(([, y]) => y >= c[1] + at * ry);
    const ring = oval([c[0], c[1] + at * ry], halfAt(at), ry * 0.06, 18);
    els.push(
      group(keyed ? { key: "operculum" } : {}, [
        filled(lid, tones.lit),
        stroked([...ring.slice(0, 10)], tones.shade, rx * 0.06),
      ]),
    );
  }
  return { els, pts: outline };
}

/** The fruit up close: a utricle, its thin wall loose round its one seed, and the seed beside it. */
function drawUtricleClose(b: PlantBuild): Whole {
  const fr = b.fruit;
  const k = 2.6 / fr.length;
  const c: Vec = [-1.05, 0];
  const rx = (fr.width / 2) * k;
  const ry = (fr.length / 2) * k;
  const wall = oval(c, rx, ry, 32);
  const inside = seedAt(b, [c[0], c[1] - ry * 0.05], k, false);
  const beak: Vec[] = [
    [c[0], c[1] + ry * 0.98],
    [c[0] + rx * 0.08, c[1] + ry * 1.18],
  ];
  const wallEls = group({ key: "utricle" }, [
    filled(wall, fr.color, { opacity: 0.45 }),
    stroked([...wall, wall[0]!], toned(fr.color, -0.25), rx * 0.04),
    stroked(beak, toned(fr.color, -0.2), rx * 0.06),
  ]);
  const seed = seedAt(b, [1.15, -0.05], k, true);
  const sr = (b.seed.length / 2) * k;
  const anchors: Record<string, Vec> = {
    utricle: [c[0] + rx * 0.95, c[1] - ry * 0.2],
    seed: [1.15 - (b.seed.width / 2) * k * 0.9, -0.05 - sr * 0.3],
    ribs: [1.15 + (b.seed.width / 2) * k * 0.3, -0.05],
    operculum: [1.15, -0.05 + sr * 0.92],
  };
  return {
    els: [...inside.els, wallEls, ...seed.els],
    pts: [...wall, ...beak, ...seed.pts],
    anchors,
  };
}

/** The seed alone up close: ribbed, its lid at the top. */
function drawSeedClose(b: PlantBuild): Whole {
  const k = 3.2 / b.seed.length;
  const seed = seedAt(b, [0, 0], k, true);
  const r = (b.seed.length / 2) * k;
  return {
    els: seed.els,
    pts: seed.pts,
    anchors: {
      seed: [-(b.seed.width / 2) * k * 0.9, -r * 0.3],
      ribs: [(b.seed.width / 2) * k * 0.3, 0],
      operculum: [0, r * 0.92],
    },
  };
}

/** An organ of a floating plant up close. */
export function drawFloatingOrgan(
  organ: Organ,
  b: PlantBuild,
  st: PlantState,
): Whole {
  switch (organ) {
    case "leaf":
      return drawFrondClose(b);
    case "root":
      return drawRootClose(b);
    case "flower":
      return drawSpatheClose(b, st.open);
    case "fruit":
      return drawUtricleClose(b);
    case "seed":
      return drawSeedClose(b);
    default:
      return { els: [], pts: [], anchors: {} };
  }
}

// ----- Cut --------------------------------------------------------------------------------

/**
 * Rows of small green cells over the air chambers, read off Sánchez
 * Anta et al. 1984 (Fig. 3A), a schematic: judged.
 */
const GREEN_ROWS = 3;

/** The green tissue's share of the frond between its two skins; the air chambers take the rest (judged, as above). */
const GREEN_SHARE = 0.42;

/**
 * A frond cut across, magnified: its upper skin with stomata, the only
 * ones it has, over a few rows of small green cells; a thin strand of
 * conducting cells through its middle with no tracheids (no xylem); one
 * layer of large air chambers that float it; cells of raphides; and its
 * lower skin on the water, with no stomata.
 */
export function frondSection(b: PlantBuild): Whole {
  const a = b.leaf.anatomy;
  if (a?.thickness === undefined) {
    throw new RenderError(
      `this species' frond has no measured section (its thickness); leave "section" out to draw the frond whole`,
      "section",
    );
  }
  const T = a.thickness;
  // A chamber's width: the frond's width over its chambers across.
  const pitch =
    a.chambers === undefined ? T * 0.45 : (b.leaf.width * 10000) / a.chambers;
  const W = pitch * 5;
  const SIZE = 4.4;
  const k = SIZE / W;
  const x0 = -SIZE / 2;
  const X = (v: number) => x0 + v * k;
  const Y = (v: number) => v * k;
  const green = tonesOf(b.leaf.color);
  const eu = a.epidermis ?? T * 0.05;
  const el = eu * 0.85;
  const top = T / 2;
  const meso = T - eu - el;
  const gh = meso * GREEN_SHARE;
  const gTop = top - eu;
  const gBottom = gTop - gh;
  const lowTop = -top + el;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The air: the chambers, and the spaces between the green cells.
  const air = mix(b.leaf.color, "#f4f7ee", 0.82);
  els.push(
    filled(
      [
        [X(0), Y(gTop)],
        [X(W), Y(gTop)],
        [X(W), Y(lowTop)],
        [X(0), Y(lowTop)],
      ],
      air,
      { key: "airChambers" },
    ),
  );
  // The skins: flat cells, one layer each.
  const skin = (
    yTop: number,
    h: number,
    skip: (x: number) => boolean,
  ): Vec[][] => {
    const cells: Vec[][] = [];
    for (let x = 0; x < W - h * 0.5; x += h * 1.6) {
      if (skip(x + h * 0.75)) {
        continue;
      }
      cells.push(
        cell(
          X(x + h * 0.05),
          Y(yTop - h),
          Math.min(h * 1.5, W - x) * k,
          h * k * 0.94,
          h * k * 0.25,
        ),
      );
    }
    return cells;
  };
  // Stomata in the upper skin, one over every other chamber (judged: the floras say only "numerous").
  const pores = [0.5, 2.5, 4.5].map((c) => c * pitch);
  const upper = skin(top, eu, (x) =>
    pores.some((p) => Math.abs(x - p) < eu * 1.3),
  );
  els.push(
    group({ key: "upperEpidermis" }, [
      many(upper, WALL),
      walls(upper, toned(b.leaf.color, -0.1), 0.012),
    ]),
  );
  const lower = skin(lowTop, el, () => false);
  els.push(
    group({ key: "lowerEpidermis" }, [
      many(lower, WALL),
      walls(lower, toned(b.leaf.color, -0.1), 0.012),
    ]),
  );
  // The green tissue: small rounded cells in rows, a space kept under each pore.
  const h = gh / GREEN_ROWS;
  const cw = h * 1.05;
  const cells: Vec[][] = [];
  const dots: Vec[][] = [];
  const strandX = W * 0.5;
  const strandW = pitch * 0.5;
  const raphideAt = [1.5 * pitch, 3.5 * pitch + cw];
  const idioblasts: Vec[][] = [];
  for (let r = 0; r < GREEN_ROWS; r++) {
    for (let x = (r % 2) * cw * 0.5; x < W - cw * 0.6; x += cw) {
      const xc = x + cw / 2;
      if (r === 0 && pores.some((p) => Math.abs(p - xc) < cw * 0.55)) {
        continue;
      }
      if (r === GREEN_ROWS - 1 && Math.abs(xc - strandX) < strandW * 0.8) {
        continue;
      }
      const yt = gTop - r * h;
      const shape = oval(
        [X(xc), Y(yt - h / 2)],
        cw * 0.46 * k,
        h * 0.45 * k,
        12,
      );
      if (r === 1 && raphideAt.some((p) => Math.abs(p - xc) < cw * 0.5)) {
        idioblasts.push(shape);
        continue;
      }
      cells.push(shape);
      for (let j = 0; j < 3; j++) {
        const ang = (j / 3) * 2 * Math.PI + r;
        dots.push(
          oval(
            [
              X(xc) + libm.cos(ang) * cw * 0.22 * k,
              Y(yt - h / 2) + libm.sin(ang) * h * 0.2 * k,
            ],
            cw * 0.09 * k,
            h * 0.07 * k,
            6,
          ),
        );
      }
    }
  }
  els.push(
    group({ key: "chlorenchyma" }, [
      many(cells, green.lit),
      walls(cells, green.base, 0.01),
    ]),
  );
  els.push(many(dots, CHLOROPLAST, "chloroplasts"));
  anchors["chlorenchyma"] = [X(W * 0.9), Y(gTop - h * 1.5)];
  anchors["chloroplasts"] = [X(W * 0.15), Y(gTop - h * 1.5)];
  // Raphides: cells each holding a bundle of crystal needles.
  if (a.raphides === true && idioblasts.length > 0) {
    const needles: Vec[][] = [];
    for (const shape of idioblasts) {
      const cx = shape.reduce((s, p) => s + p[0], 0) / shape.length;
      const cy = shape.reduce((s, p) => s + p[1], 0) / shape.length;
      for (let j = -2; j <= 2; j++) {
        needles.push([
          [cx - cw * 0.34 * k, cy + j * h * 0.05 * k - h * 0.06 * k],
          [cx + cw * 0.34 * k, cy + j * h * 0.05 * k + h * 0.06 * k],
        ]);
      }
    }
    els.push(
      group({ key: "raphides" }, [
        many(idioblasts, mix(WALL, b.leaf.color, 0.15)),
        walls(idioblasts, green.base, 0.01),
        path(
          needles.flatMap((l) => lined(l)),
          { fill: null, stroke: "#8a8f9a", width: 0.012, cap: "round" },
        ),
      ]),
    );
    const first = idioblasts[0]!;
    anchors["raphides"] = [
      first.reduce((s, p) => s + p[0], 0) / first.length,
      first.reduce((s, p) => s + p[1], 0) / first.length,
    ];
  }
  // The air chambers: one layer, walled by single cells.
  const chamberTop = gBottom;
  const plates: Vec[][] = [];
  const wallW = Math.max(T * 0.025, pitch * 0.06);
  for (let c = 0; c <= 5; c++) {
    const x = c * pitch;
    plates.push([
      [X(x - wallW / 2), Y(chamberTop)],
      [X(x + wallW / 2), Y(chamberTop)],
      [X(x + wallW / 2), Y(lowTop)],
      [X(x - wallW / 2), Y(lowTop)],
    ]);
  }
  // A thin floor of green cells under the green tissue, over the chambers.
  const floor: Vec[] = [
    [X(0), Y(chamberTop + wallW * 0.5)],
    [X(W), Y(chamberTop + wallW * 0.5)],
    [X(W), Y(chamberTop - wallW * 0.5)],
    [X(0), Y(chamberTop - wallW * 0.5)],
  ];
  els.push(
    group({}, [
      many([...plates, floor], toned(b.leaf.color, 0.16)),
      walls([...plates, floor], green.base, 0.008),
    ]),
  );
  anchors["airChambers"] = [X(3.5 * pitch), Y((chamberTop + lowTop) / 2)];
  // The strand: a few narrow cells like phloem's, no tracheids.
  const sy = gBottom + h * 0.45;
  const strandCells: Vec[][] = [];
  for (let j = -2; j <= 2; j++) {
    strandCells.push(
      oval(
        [X(strandX + j * strandW * 0.18), Y(sy + (j % 2) * h * 0.08)],
        strandW * 0.09 * k,
        h * 0.3 * k,
        10,
      ),
    );
  }
  els.push(
    group({ key: "strand" }, [
      many(strandCells, mix("#e6d27a", WALL, 0.5)),
      walls(strandCells, toned("#e6d27a", -0.2), 0.008),
    ]),
  );
  anchors["strand"] = [X(strandX), Y(sy)];
  // The stomata: two guard cells about each pore, over a space.
  const guards: Vec[][] = [];
  for (const p of pores) {
    for (const s of [-1, 1]) {
      guards.push(
        oval(
          [X(p + s * eu * 0.5), Y(top - eu * 0.5)],
          eu * 0.42 * k,
          eu * 0.5 * k,
          12,
        ),
      );
    }
  }
  els.push(
    group({ key: "stomata" }, [
      many(guards, green.lit, "guardCells"),
      walls(guards, green.shade, 0.012),
    ]),
  );
  anchors["stomata"] = [X(pores[1]!), Y(top - eu * 0.5)];
  anchors["guardCells"] = [X(pores[2]! + eu * 0.5), Y(top - eu * 0.5)];
  anchors["upperEpidermis"] = [X(W * 0.3), Y(top - eu / 2)];
  anchors["lowerEpidermis"] = [X(W * 0.7), Y(lowTop - el / 2)];
  // The air above it, and the water under it.
  const pts: Vec[] = [
    [x0, Y(top + T * 0.3)],
    [x0 + SIZE, Y(-top - T * 0.3)],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/** Why a floating plant is not cut through `organ`, or its frond cut. */
export function floatingCut(organ: Organ, b: PlantBuild): Whole {
  switch (organ) {
    case "leaf":
      return frondSection(b);
    case "stem":
      throw new RenderError(
        `a floating plant's stem and leaf are one frond, so it has no stem apart from it to cut`,
        "section",
      );
    case "flower":
      throw new RenderError(
        `a floating plant's flower, two stamens and a pistil in a spathe, is not cut here: its tissues are unmeasured; leave "section" out to draw the flower whole`,
        "section",
      );
    case "seed":
      throw new RenderError(
        `a floating plant's seed is not cut here: its inside is unmeasured; leave "section" out to draw the seed whole`,
        "section",
      );
    default:
      throw new RenderError(
        `a floating plant's ${organ} is not cut here`,
        "section",
      );
  }
}
