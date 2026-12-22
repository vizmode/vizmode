/**
 * A vine (plant.ts, `form: "vine"`), a tropical pitcher plant's kind
 * (Nepenthes): a rosette of leaves at the ground, then a stem that
 * climbs a support to a few meters. Every leaf is a blade on a stalk
 * whose midrib runs on past its tip as a tendril, and the tendril's
 * end swells into a pitcher (`leaf.kind: "pitcher"`). The pitchers come
 * in two forms: the rosette's lower pitchers, squat and blotched, stand
 * on the ground at the end of a straight tendril, their mouths facing
 * the stem, two fringed wings down their fronts; the climbing stem's
 * upper pitchers are funnels on a tendril that coils, hanging upright,
 * their mouths facing away from the stem, their wings reduced to two
 * ridges. Each pitcher's mouth is rimmed by a ribbed peristome that
 * rises at the rear into a column holding up its lid, with a spur
 * behind the lid's hinge. A plant is male or female (`sex`): at the
 * top of its climbing stem an erect raceme of small flowers of four
 * tepals, opening from its foot up; a female's ripen into capsules
 * that split into four valves.
 *
 * `grow` takes it from its thread-like seed (0, in the lens) through
 * its root (1), its seed leaves (2) and its first tiny pitchers (3) to
 * the rosette grown and its stem climbing (4); the stem reaches the top
 * of its support and its raceme rises and flowers (5); a female's
 * capsules ripen and split, and a male's flowers fall (6). Short of
 * water (`wilt`) its blades droop and yellow; its pitchers stand.
 *
 * Its pitchers are drawn in the page, each from its measures by
 * `pitcherShape`, the same shapes the pitcher up close is drawn from.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  hashed,
  lined,
  oneShape,
  litness,
  nearOf,
  oval,
  pageOf,
  untangled,
  through,
  viewOf,
} from "./plant-geom.ts";
import { groundFor } from "./plant-ground.ts";
import { drawRoots, filled, shadeOf, stroked } from "./plant-organs.ts";
import { many } from "./plant-sections.ts";
import type { PlantBuild, PlantState, Pitcher } from "./plant-types.ts";
import type { Way } from "./plant-water.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  /** The way water takes up it, where it has leaves to take it to. */
  readonly way?: Way;
}

/** The support it climbs: a sapling's bark (judged, a gray-brown), and its width, cm (judged). */
export const SUPPORT = "#7a6a58";
const SUPPORT_WIDTH = 2.5;
/** Where the support stands from the plant's foot, cm (judged: the rosette beside it). */
const SUPPORT_AT: V3 = [9, 7, 0];

/**
 * A stage's share of the grown plant's height: its thread-like seed,
 * its root and its seed leaves a few millimeters tall, a seedling of
 * its first tiny pitchers a centimeter or two by 3, its rosette grown
 * and its stem part way up its support by 4, at the top by 5.
 */
export function vineHeightAt(g: number): number {
  const stops = [0, 0.0004, 0.002, 0.008, 0.38, 1, 1];
  const i = clamp(Math.floor(g), 0, 5);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/** How grown its rosette is: a seedling's at 3, grown at 4. */
const rosetteOf = (g: number): number => smoothstep(clamp(g - 3));
/** How far up its support the stem has climbed: from 3.6, to the top by 4.9. */
const climbOf = (g: number): number => smoothstep(clamp((g - 3.6) / 1.3));
/** How far its raceme has risen: from 4.55 to 4.9. */
const riseOf = (g: number): number => smoothstep(clamp((g - 4.55) / 0.35));

/**
 * Where along its raceme its flowers have opened to, its foot 0 and its
 * tip 1: from its foot up (acropetally, as the flora says), the last
 * few in bud at 5 (judged), all open by 5.3.
 */
const openFront = (g: number): number =>
  g < 5 ? lerp(-0.2, 0.8, clamp((g - 4.8) / 0.2)) : 0.8 + (g - 5) * 0.8;

// ----- A pitcher in the page ------------------------------------------------------------

/** A pitcher's shapes in the page, each part's outline, in drawing order. */
export interface PitcherShape {
  readonly body: Vec[];
  /** The far wing and the near, each a band; their fringe's elements; an upper pitcher's two ridges. */
  readonly farWing: Vec[];
  readonly wing: Vec[];
  readonly fringe: Vec[][];
  readonly ridges: Vec[][];
  readonly blotches: Vec[][];
  /** The mouth's rim seen a little from above: the peristome's ring, the opening inside it, the ribs across it. */
  readonly peristome: Vec[];
  readonly mouth: Vec[];
  readonly ribs: Vec[][];
  readonly stripes: Vec[][];
  readonly column: Vec[];
  readonly lid: Vec[];
  readonly spur: Vec[][];
  /** Where the tendril joins it; the mouth's front and rear; the lid's hinge. */
  readonly attach: Vec;
  readonly front: Vec;
  readonly rear: Vec;
  readonly hinge: Vec;
  /** How its outline runs: the half-width at a height, cm in the page, and the mouth's front height. */
  readonly half: (y: number) => number;
  readonly mouthAt: number;
  readonly pts: Vec[];
  readonly at: Record<string, Vec>;
}

/** A lower pitcher's half-width over its height to its mouth's front, 0 to 1, of its width: broadly ovoid, waisted under the mouth (judged, from the flora's words and photographs). */
const LOWER_HALF: readonly (readonly [number, number])[] = [
  [0, 0.12],
  [0.06, 0.62],
  [0.36, 1],
  [0.72, 0.86],
  [0.88, 0.74],
  [1, 0.8],
];
/** An upper pitcher's: a funnel, narrow at its foot and widest at its mouth, with a hip low down (judged). */
const UPPER_HALF: readonly (readonly [number, number])[] = [
  [0, 0.1],
  [0.12, 0.3],
  [0.3, 0.46],
  [0.6, 0.7],
  [0.88, 0.9],
  [1, 1],
];

function halfOf(
  table: readonly (readonly [number, number])[],
  t: number,
): number {
  const u = clamp(t);
  for (let i = 1; i < table.length; i++) {
    const [t1, v1] = table[i]!;
    if (u <= t1) {
      const [t0, v0] = table[i - 1]!;
      return lerp(v0, v1, smoothstep((u - t0) / (t1 - t0)));
    }
  }
  return table.at(-1)![1];
}

/** Its measures, for an upper or a lower pitcher, cm: length, width, column, tendril. */
export function pitcherMeasures(
  pt: Pitcher,
  upper: boolean,
): { L: number; W: number; column: number; tendril: number } {
  return upper
    ? {
        L: pt.upper,
        W: pt.upperWidth,
        column: pt.upperColumn,
        tendril: pt.upperTendril,
      }
    : { L: pt.lower, W: pt.lowerWidth, column: pt.column, tendril: pt.tendril };
}

/**
 * A pitcher standing upright, its foot at `foot`, `k` units a
 * centimeter, `size` of its grown length, its front (where its wings
 * are) toward `face` (1 right, -1 left), seen from the side and a
 * little above, as the whole plant sees it. Its length runs from its
 * foot to the lid's hinge on the column; the mouth is oblique, its
 * front lowest, rising at the rear into the column (the flora's).
 */
export function pitcherShape(
  pt: Pitcher,
  upper: boolean,
  foot: Vec,
  k: number,
  face: number,
  size = 1,
  look = 0.3,
): PitcherShape {
  const m = pitcherMeasures(pt, upper);
  const s = k * size;
  const L = m.L * s;
  const W = m.W * s;
  const col = Math.min(m.column, m.L * 0.4) * s;
  const yF = L - col;
  const yR = L - col * 0.55;
  const table = upper ? UPPER_HALF : LOWER_HALF;
  const half = (y: number): number => (W / 2) * halfOf(table, y / yF);
  const at = (x: number, y: number): Vec => [foot[0] + face * x, foot[1] + y];
  const n = 24;
  const frontEdge: Vec[] = [];
  const backEdge: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    frontEdge.push(at(half(t * yF), t * yF));
    backEdge.push(at(-half(t * yR) * (t * yR > yF ? 1 : 1), t * yR));
  }
  // The foot rounded under it.
  const bottom: Vec[] = [];
  for (let i = 1; i < 8; i++) {
    const a = Math.PI * (i / 8);
    bottom.push(
      at(-libm.cos(a) * half(0) * 1.2, -libm.sin(a) * Math.min(W, L) * 0.04),
    );
  }
  const body = [...bottom, ...frontEdge, ...[...backEdge].reverse()];
  const F = frontEdge.at(-1)!;
  const R = backEdge.at(-1)!;
  // The mouth: an ellipse from its front to its rear, seen a little
  // from above (`look`, its narrow axis over its long).
  const mid: Vec = [(F[0] + R[0]) / 2, (F[1] + R[1]) / 2];
  const ang = libm.atan2(R[1] - F[1], R[0] - F[0]);
  const ax = Math.hypot(R[0] - F[0], R[1] - F[1]) / 2;
  const per = Math.max(pt.peristome * s, ax * 0.06);
  const ring = (a: number, b: number, nn = 40): Vec[] =>
    oval(mid, a, b, nn, ang);
  const peristome = ring(ax + per * 0.5, (ax + per * 0.5) * look + per * 0.6);
  const mouth = ring(
    ax - per * 0.5,
    Math.max((ax - per * 0.5) * look, per * 0.3),
  );
  // The ribs across the ring, where they are far enough apart to read.
  const ribs: Vec[][] = [];
  const perimeter = Math.PI * ax * 2;
  const count = Math.round(perimeter / (pt.ribs * s));
  if (pt.ribs * s >= 0.006 && count > 0) {
    const step = Math.max(1, Math.round(count / 260));
    for (let i = 0; i < count; i += step) {
      const a = (i / count) * 2 * Math.PI;
      const o = (r: number, q: number): Vec => {
        const x = libm.cos(a) * r;
        const y = libm.sin(a) * q;
        return [
          mid[0] + x * libm.cos(ang) - y * libm.sin(ang),
          mid[1] + x * libm.sin(ang) + y * libm.cos(ang),
        ];
      };
      ribs.push([
        o(ax - per * 0.45, (ax - per * 0.45) * look),
        o(ax + per * 0.45, (ax + per * 0.45) * look + per * 0.5),
      ]);
    }
  }
  // An upper pitcher's peristome striped: red bands across it here and there (judged, "striped yellow, green and red").
  const stripes: Vec[][] = [];
  if (upper) {
    for (let i = 0; i < 9; i++) {
      const a0 = (i / 9) * 2 * Math.PI + hashed(i, 81) * 0.3;
      const arc: Vec[] = [];
      for (let j = 0; j <= 4; j++) {
        const a = a0 + j * 0.06;
        const r = ax + per * 0.05;
        const x = libm.cos(a) * r;
        const y = libm.sin(a) * (r * look + per * 0.3);
        arc.push([
          mid[0] + x * libm.cos(ang) - y * libm.sin(ang),
          mid[1] + x * libm.sin(ang) + y * libm.cos(ang),
        ]);
      }
      stripes.push(arc);
    }
  }
  // The column: the peristome rising at the rear to the lid's hinge, swollen at its top.
  const hinge = at(-half(yF) * 0.55, L);
  const cw = Math.max(per * 1.3, W * 0.06);
  const column: Vec[] = through(
    [
      [R[0] - face * cw * 0.2, R[1] - per * 0.6],
      [lerp(R[0], hinge[0], 0.5) - face * cw * 0.45, lerp(R[1], hinge[1], 0.5)],
      [hinge[0] - face * cw * 0.7, hinge[1] + cw * 0.1],
      [hinge[0] + face * cw * 0.4, hinge[1] + cw * 0.35],
      [hinge[0] + face * cw * 0.8, hinge[1] - cw * 0.1],
      [lerp(R[0], hinge[0], 0.5) + face * cw * 0.5, lerp(R[1], hinge[1], 0.5)],
      [R[0] + face * cw * 0.9, R[1] - per * 0.2],
    ],
    4,
    true,
  );
  // The lid, over the mouth from its hinge, raised a little: seen near
  // edge on from the side, a little of its top showing.
  const lidL = pt.lid * s;
  const lidW = pt.lidWidth * s;
  const la = 14 * DEG;
  const ld: Vec = [face * libm.cos(la), libm.sin(la)];
  const lc: Vec = [
    hinge[0] + ld[0] * lidL * 0.46,
    hinge[1] + ld[1] * lidL * 0.46 + cw * 0.15,
  ];
  const lid = oval(
    lc,
    lidL / 2,
    Math.max(lidW * 0.16, cw * 0.35),
    28,
    face > 0 ? la : -la,
  );
  // The spur behind the hinge, forked at its tip.
  const sp = pt.spur * s;
  const sFoot: Vec = [hinge[0] - face * cw * 0.3, hinge[1] + cw * 0.3];
  const sTip: Vec = [sFoot[0] - face * sp * 0.55, sFoot[1] + sp * 0.82];
  const spur: Vec[][] = [
    [sFoot, sTip],
    [sTip, [sTip[0] - face * sp * 0.08, sTip[1] + sp * 0.06]],
    [sTip, [sTip[0] + face * sp * 0.02, sTip[1] + sp * 0.1]],
  ];
  // The wings down its front: a lower pitcher's fringed, widest at its
  // foot; an upper's reduced to two ridges.
  const wing: Vec[] = [];
  const farWing: Vec[] = [];
  const fringe: Vec[][] = [];
  const ridges: Vec[][] = [];
  if (!upper) {
    const wd = (t: number): number => pt.wing * s * lerp(1, 0.35, t);
    const inner: Vec[] = [];
    const outer: Vec[] = [];
    const farOuter: Vec[] = [];
    const m2 = 20;
    for (let i = 0; i <= m2; i++) {
      const t = lerp(0.04, 0.97, i / m2);
      const y = t * yF;
      const x = half(y) * 0.92;
      inner.push(at(x, y));
      outer.push(at(x + wd(t), y + wd(t) * 0.15));
      farOuter.push(at(x + wd(t) * 0.8, y + wd(t) * 0.5));
    }
    wing.push(...inner, ...[...outer].reverse());
    farWing.push(...inner, ...[...farOuter].reverse());
    // Its fringe: elements along the wing's edge, `fringeSpacing`
    // apart, each `fringe` long, pointing out and up.
    const fl = pt.fringe * s;
    let run = 0;
    for (let i = 1; i < outer.length; i++) {
      const a = outer[i - 1]!;
      const c = outer[i]!;
      const d = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const gap = Math.max(pt.fringeSpacing * s, fl * 0.15);
      while (run <= d) {
        const t = run / Math.max(d, 1e-9);
        const p: Vec = [lerp(a[0], c[0], t), lerp(a[1], c[1], t)];
        const tilt = 40 * DEG + (hashed(fringe.length, 83) - 0.5) * 0.35;
        fringe.push([
          p,
          [p[0] + face * fl * libm.cos(tilt), p[1] + fl * libm.sin(tilt)],
        ]);
        run += gap;
      }
      run -= d;
    }
  } else {
    for (const off of [0.84, 0.66]) {
      const q: Vec[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = lerp(0.08, 0.96, i / 16);
        q.push(at(half(t * yF) * off, t * yF));
      }
      ridges.push(q);
    }
  }
  // Its blotches: a lower pitcher strongly mottled, an upper speckled sparsely (the flora's, NParks').
  const blotches: Vec[][] = [];
  const many2 = upper ? 14 : 46;
  for (let i = 0; i < many2; i++) {
    const t = lerp(0.06, 0.92, hashed(i, upper ? 91 : 92));
    const y = t * yF;
    const u = lerp(-0.75, 0.75, hashed(i, upper ? 93 : 94));
    // Each kept inside the outline.
    const r = Math.min(
      (upper ? 0.012 : lerp(0.018, 0.045, hashed(i, 95))) * L,
      (1 - Math.abs(u)) * half(y) * 0.6,
    );
    blotches.push(
      oval(
        at(u * half(y), y),
        r * lerp(0.7, 1.4, hashed(i, 96)),
        r,
        8,
        hashed(i, 97) * 3,
      ),
    );
  }
  const attach = upper
    ? at(-half(yF * 0.12) * 0.95, yF * 0.12)
    : at(-half(0) * 0.6, 0);
  const pts = [
    ...body,
    ...peristome,
    ...column,
    ...lid,
    ...spur.flat(),
    ...wing,
    ...farWing,
    ...fringe.flat(),
  ];
  return {
    body,
    farWing,
    wing,
    fringe,
    ridges,
    blotches,
    peristome,
    mouth,
    ribs,
    stripes,
    column,
    lid,
    spur,
    attach,
    front: F,
    rear: R,
    hinge,
    half,
    mouthAt: yF,
    pts,
    at: {
      pitcher: at(0, yF * 0.42),
      lid: lc,
      peristome: [lerp(F[0], R[0], 0.25), lerp(F[1], R[1], 0.25) - per * 0.3],
      column: [lerp(R[0], hinge[0], 0.5), lerp(R[1], hinge[1], 0.5)],
      spur: sTip,
      wings: upper
        ? at(half(yF * 0.5) * 0.84, yF * 0.5)
        : at(half(yF * 0.4) + pt.wing * s * 0.5, yF * 0.4),
      mouth: mid,
    },
  };
}

/** The colors a pitcher is drawn in: its body's, its peristome's, inside it. */
export function pitcherColors(
  pt: Pitcher,
  upper: boolean,
): { body: string; peristome: string; inner: string; blotch: string } {
  return upper
    ? {
        body: pt.upperColor,
        peristome: pt.upperPeristomeColor,
        inner: mix(pt.innerColor, pt.upperColor, 0.4),
        blotch: pt.blotchColor,
      }
    : {
        body: pt.color,
        peristome: pt.peristomeColor,
        inner: pt.innerColor,
        blotch: pt.blotchColor,
      };
}

/** A pitcher's shapes as elements, `line` the width of its edges; keyed when `keyed`, as up close. */
export function pitcherElements(
  pt: Pitcher,
  upper: boolean,
  f: PitcherShape,
  line: number,
  keyed: boolean,
  young = 0,
): Element[] {
  const c = pitcherColors(pt, upper);
  const body = mix(c.body, "#4f5a2c", young * 0.5);
  const edge = toned(body, -0.22);
  const key = (k: string): Record<string, unknown> => (keyed ? { key: k } : {});
  const out: Element[] = [];
  if (f.farWing.length > 0) {
    out.push(filled(f.farWing, toned(body, -0.1)));
  }
  out.push(
    group(key("pitcher"), [
      filled(f.body, body),
      ...(f.blotches.length > 0
        ? [many(f.blotches, mix(c.blotch, body, 0.15))]
        : []),
      stroked([...f.body, f.body[0]!], edge, line),
    ]),
  );
  if (f.wing.length > 0) {
    out.push(
      group(key("wings"), [
        filled(f.wing, toned(body, 0.03)),
        stroked([...f.wing, f.wing[0]!], edge, line * 0.8),
      ]),
    );
  }
  if (f.fringe.length > 0) {
    out.push(
      segments(f.fringe, edge, line * 0.7, keyed ? "fringe" : undefined),
    );
  }
  if (f.ridges.length > 0) {
    out.push(
      group(
        key("wings"),
        f.ridges.map((r) => stroked(r, edge, line * 1.2)),
      ),
    );
  }
  // The column behind the mouth, then the rim and the mouth.
  out.push(
    group(key("column"), [
      filled(f.column, toned(c.peristome, -0.06)),
      stroked(
        [...f.column, f.column[0]!],
        toned(c.peristome, -0.3),
        line * 0.7,
      ),
    ]),
  );
  out.push(
    group(key("peristome"), [
      filled(f.peristome, c.peristome),
      ...(f.ribs.length > 0
        ? [stroked(f.ribs.flat(), toned(c.peristome, -0.18), line * 0.35)]
        : []),
      ...(f.stripes.length > 0
        ? f.stripes.map((s) => stroked(s, pt.stripeColor, line * 2.2))
        : []),
      stroked(
        [...f.peristome, f.peristome[0]!],
        toned(c.peristome, -0.3),
        line * 0.7,
      ),
    ]),
  );
  out.push(
    filled(f.mouth, toned(c.inner, -0.25), keyed ? { key: "mouth" } : {}),
  );
  out.push(
    group(
      key("spur"),
      f.spur.map((s) => stroked(s, edge, line * 1.4)),
    ),
  );
  out.push(
    group(key("lid"), [
      filled(f.lid, toned(body, 0.04)),
      stroked([...f.lid, f.lid[0]!], edge, line),
    ]),
  );
  return out;
}

/** Short lines drawn as one stroked path. */
export function segments(
  lines: readonly Vec[][],
  color: string,
  width: number,
  key?: string,
): Element {
  return path(
    lines.flatMap((l) => lined(l)),
    {
      fill: null,
      stroke: color,
      width,
      cap: "round",
      ...(key === undefined ? {} : { key }),
    },
  );
}

// ----- The leaves -----------------------------------------------------------------------

/** A ribbon in the world on the page: its midline, its half-widths, the way its face looks. */
function ribbon(
  w: View,
  line: readonly V3[],
  halves: readonly number[],
  face: V3,
): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  const n = line.length - 1;
  for (let i = 0; i <= n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const t = norm3([c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    const across = norm3(cross3(t, face));
    left.push(pageOf(w, add3(line[i]!, scale3(across, halves[i]!))));
    right.push(pageOf(w, add3(line[i]!, scale3(across, -halves[i]!))));
  }
  return [...left, ...right.reverse()];
}

/**
 * A blade's half-width at t of its length: narrowly oblong, its base
 * tapering into the stalk, its apex acute (the flora's), `W` wide.
 */
export function bladeHalf(t: number, W: number): number {
  const base = smoothstep(clamp(t / 0.28));
  const tip = Math.sqrt(
    Math.max(0, 1 - libm.pow(clamp((t - 0.62) / 0.38), 2.2)),
  );
  return (W / 2) * lerp(0.12, 1, base) * tip;
}

/** A leaf of the plant: where it leaves the stem, which way it heads, how long its stalk and blade, how far it droops. */
interface LeafSlot {
  readonly foot: V3;
  readonly dir: V3;
  readonly petiole: number;
  readonly L: number;
  readonly W: number;
  readonly rise: number;
  readonly droop: number;
}

/** A leaf's midline from its foot: the stalk rising, the blade arching over and down. */
function leafLine(f: LeafSlot): V3[] {
  const n = 18;
  const total = f.petiole + f.L;
  const out: V3[] = [f.foot];
  let p = f.foot;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const a = lerp(f.rise, -f.droop, libm.pow(t, 1.3));
    const d = norm3([
      f.dir[0] * libm.cos(a),
      f.dir[1] * libm.cos(a),
      libm.sin(a),
    ]);
    p = add3(p, scale3(d, total / n));
    out.push(p);
  }
  return out;
}

/** A point along a line, `u` of its length (by its points, evenly spaced). */
const along = (line: readonly V3[], u: number): V3 => {
  const f = clamp(u) * (line.length - 1);
  const i = Math.min(Math.floor(f), line.length - 2);
  const t = f - i;
  const a = line[i]!;
  const c = line[i + 1]!;
  return [lerp(a[0], c[0], t), lerp(a[1], c[1], t), lerp(a[2], c[2], t)];
};

/** A leaf drawn: its stalk, its blade, its midrib; how near it is. */
function drawLeaf(
  w: View,
  b: PlantBuild,
  f: LeafSlot,
  wilt: number,
  key: string,
): { el: Element; near: number; pts: Vec[]; tip: V3; mid: Vec } {
  const line = leafLine(f);
  const total = f.petiole + f.L;
  const p0 = f.petiole / total;
  const n = line.length - 1;
  const halves = line.map((_, i) => {
    const t = i / n;
    return t <= p0 ? 0 : bladeHalf((t - p0) / (1 - p0), f.W);
  });
  // Its upper face turned up and a little toward us (judged, as a photograph sees it).
  const face: V3 = norm3([0, -0.6, 1]);
  // A ribbon round a tight bend loops on its inner side: cut away, the
  // blade stays one shape.
  const outline = untangled(ribbon(w, line, halves, face));
  const color = mix(b.leaf.color, "#a59a42", wilt * 0.35);
  const lit = litness([f.dir[0] * 0.3, -0.4, 0.9]);
  const fill = shadeOf(color, lit + (hashed(key.length, 7) - 0.5) * 0.2);
  const stalk = line
    .slice(0, Math.max(2, Math.round(p0 * n) + 1))
    .map((p) => pageOf(w, p));
  const rib = line.slice(Math.round(p0 * n), n).map((p) => pageOf(w, p));
  const k = w.k;
  const el = group({ key }, [
    stroked(stalk, toned(color, -0.08), Math.max(0.003, 0.45 * k)),
    path(oneShape(lined(outline, true)), { fill, stroke: null }),
    stroked(
      [...outline, outline[0]!],
      toned(color, -0.2),
      Math.max(0.0025, 0.05 * k),
    ),
    stroked(rib, toned(fill, -0.12), Math.max(0.0025, 0.12 * k)),
  ]);
  return {
    el,
    near: nearOf(w, along(line, 0.6)),
    pts: [...outline, ...stalk],
    tip: line.at(-1)!,
    mid: pageOf(w, along(line, lerp(p0, 1, 0.5))),
  };
}

// ----- The plant --------------------------------------------------------------------------

/** The support's axis at a height, cm: a sapling leaning a little (judged). */
const supportAt = (z: number): V3 => [
  SUPPORT_AT[0] + z * 0.025,
  SUPPORT_AT[1],
  z,
];

/**
 * The climbing stem's line, from the rosette's middle up beside its
 * support to `top`, cm. It does not twine: it leans on the support,
 * held to it by its tendrils (the flora's "climber"), a few
 * centimeters in front of it and to its left, wavering a little
 * (judged), and comes in to it from the rosette over its first 30 cm.
 */
function stemLine(top: number): V3[] {
  const out: V3[] = [];
  const n = Math.max(8, Math.round(top / 6));
  const start = 6;
  for (let i = 0; i <= n; i++) {
    const z = lerp(start, top, i / n);
    const s = supportAt(z);
    const waver = libm.sin(z / 23) * 1.2;
    const on: V3 = [s[0] - SUPPORT_WIDTH * 1.3 + waver, s[1] - 3, z];
    const t = smoothstep(clamp((z - start) / 30));
    out.push([lerp(0, on[0], t), lerp(0, on[1], t), z]);
  }
  return out;
}

/** The whole vine at its state, by its support. */
export function drawVine(b: PlantBuild, st: PlantState, roots: boolean): Whole {
  const w = viewOf(b);
  const k = w.k;
  const g = st.grow;
  const pt = b.pitcher;
  const S = b.size;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = { base: [0, 0] };
  const wilt = st.wilt;
  const rs = rosetteOf(g);
  const climb = climbOf(g);
  const reach =
    b.leaf.petiole + b.leaf.length + pt.tendril * 0.6 + pt.lowerWidth;
  const ground = groundFor(
    w,
    b,
    Math.max(reach * 1.12, b.root.spread * 0.6) * k,
    roots,
    smoothstep(clamp((g - 0.8) / 3.6)),
    b.stem.width,
  );
  els.push(...ground.els);
  pts.push(...ground.pts);
  // The support: a sapling's trunk from the ground past the top.
  const top = S * 1.04;
  const sw = SUPPORT_WIDTH * k;
  const supportLine = [0, top].map((z) => pageOf(w, supportAt(z)));
  const supportEls: Element[] = [stroked(supportLine, SUPPORT, sw)];
  pts.push(
    ...supportLine.map((p): Vec => [p[0] + sw, p[1]]),
    ...supportLine.map((p): Vec => [p[0] - sw, p[1]]),
  );
  // The climbing stem's leaves, alternate either side, each with its
  // tendril and upper pitcher (or a young one still growing).
  const stemTop = lerp(18, S * 0.86, climb);
  const line = climb > 0 ? stemLine(stemTop) : [];
  const nodes = Math.round(b.stem.nodes * climb);
  const leafEls: { near: number; el: Element }[] = [];
  const pitchersFar: Element[] = [];
  const pitchersNear: Element[] = [];
  const tendrils: Vec[][] = [];
  const coils: Vec[][] = [];
  let upperAt: Vec | undefined;
  let lowerAt: Vec | undefined;
  let tendrilAt: Vec | undefined;
  let leafAt: Vec | undefined;
  let way: Way | undefined;
  const wd = Math.max(0.0025, 0.045 * k);
  for (let i = 0; i < nodes; i++) {
    const u = (i + 0.5) / Math.max(nodes, 1);
    const z = lerp(stemTop * 0.24, stemTop * 0.97, u);
    const foot = along(line, (z - 6) / Math.max(stemTop - 6, 1));
    const side = i % 2 === 0 ? -1 : 1;
    // The newest leaves at the stem's tip still growing.
    const young = clamp((nodes - i - 0.5) / 1.6);
    const size = lerp(0.35, 1, young) * lerp(0.6, 1, climb);
    const dir = norm3([side, (hashed(i, 11) - 0.5) * 0.7 - 0.15, 0]);
    const slot: LeafSlot = {
      foot,
      dir,
      petiole: b.leaf.petiole * 0.8 * size,
      L: b.leaf.climbing * size,
      W: b.leaf.climbingWidth * size,
      rise: 24 * DEG,
      droop: (22 + 18 * hashed(i, 12)) * DEG + wilt * 40 * DEG,
    };
    const d = drawLeaf(w, b, slot, wilt, `leaf${i}`);
    if (side > 0 && u < 0.7) {
      // Water is followed to the last leaf on the right under the top third.
      const at = (z - 6) / Math.max(stemTop - 6, 1);
      way = {
        root: drawRoots(w, [0, 0], b.root, 1, b.stem.width).way!,
        stem: Array.from({ length: 13 }, (_, j) =>
          pageOf(w, along(line, (at * j) / 12)),
        ),
        leaf: [pageOf(w, foot), d.mid],
      };
    }
    leafEls.push({ near: d.near, el: d.el });
    pts.push(...d.pts);
    // Its tendril: out and down from the blade's tip, a coil, then on
    // down into the hind wall of its pitcher, which hangs upright.
    const tip = d.tip;
    const T = pt.upperTendril * size;
    // Each its own reach and lean (judged), so the pitchers do not hang in rows.
    const reachOut = lerp(0.1, 0.26, hashed(i, 13));
    const coilAt: V3 = add3(tip, [
      side * T * reachOut,
      0,
      -T * lerp(0.3, 0.42, hashed(i, 14)),
    ]);
    const end: V3 = add3(coilAt, [
      side * T * lerp(0.04, 0.16, hashed(i, 15)),
      0,
      -T * lerp(0.26, 0.4, hashed(i, 16)),
    ]);
    const pTip = pageOf(w, tip);
    const pCoil = pageOf(w, coilAt);
    const pEnd = pageOf(w, end);
    const r = pt.coil * 0.5 * k * size;
    // The coil: a turn and a half of the tendril, drawn out along it.
    const loop: Vec[] = [];
    for (let j = 0; j <= 24; j++) {
      const a = (j / 24) * 3 * Math.PI;
      loop.push([
        pCoil[0] + side * (libm.sin(a) * r + (j / 24) * r * 1.2),
        pCoil[1] + r - libm.cos(a) * r,
      ]);
    }
    const tl = through(
      [
        pTip,
        [lerp(pTip[0], pCoil[0], 0.6), lerp(pTip[1], pCoil[1], 0.4)],
        loop[0]!,
      ],
      5,
    );
    const tl2 = through(
      [
        loop.at(-1)!,
        [lerp(pCoil[0], pEnd[0], 0.7), lerp(pCoil[1], pEnd[1], 0.4)],
        pEnd,
      ],
      5,
    );
    tendrils.push(tl, tl2);
    coils.push(loop);
    pts.push(...tl, ...tl2, ...loop);
    tendrilAt ??= tl[Math.round(tl.length / 2)];
    // The pitcher: its hind wall toward the stem, its mouth away.
    const face = side;
    const psize = size * (young < 1 ? lerp(0.25, 1, young) : 1);
    const probe = pitcherShape(pt, true, [0, 0], k, face, psize);
    const pFoot: Vec = [pEnd[0] - probe.attach[0], pEnd[1] - probe.attach[1]];
    const shape = pitcherShape(pt, true, pFoot, k, face, psize);
    const pel = group(
      { key: `pitcher${i}` },
      pitcherElements(pt, true, shape, wd, false, 1 - young),
    );
    (nearOf(w, end) > 0 ? pitchersNear : pitchersFar).push(pel);
    pts.push(...shape.pts);
    if (young >= 1) {
      upperAt ??= shape.at["pitcher"];
    }
  }
  // The rosette at the ground: its leaves round its foot, each with its
  // tendril straight to a lower pitcher standing on the ground, its
  // mouth toward the stem.
  const rn = Math.max(2, Math.round(lerp(2, b.leaf.count, rs)));
  const lowersFar: Element[] = [];
  const lowersNear: Element[] = [];
  const rosetteLeaves: { near: number; el: Element }[] = [];
  for (let i = 0; i < rn; i++) {
    const az = (200 + (360 * (i + 0.5)) / rn + 23 * (i % 2)) * DEG;
    const dir = norm3([libm.cos(az), libm.sin(az), 0]);
    const age = rn === 1 ? 1 : 1 - i / (rn - 1);
    const size = lerp(0.18, 1, rs) * lerp(0.75, 1, age);
    const slot: LeafSlot = {
      foot: [0, 0, 2 * size],
      dir,
      petiole: b.leaf.petiole * size,
      L: b.leaf.length * size,
      W: b.leaf.width * size,
      rise: 28 * DEG,
      droop: (18 + 12 * age) * DEG + wilt * 30 * DEG,
    };
    const d = drawLeaf(w, b, slot, wilt, `rosetteLeaf${i}`);
    rosetteLeaves.push({ near: d.near, el: d.el });
    leafAt ??= d.mid;
    pts.push(...d.pts);
    const tip = d.tip;
    const T = pt.tendril * size;
    const end: V3 = [tip[0] + dir[0] * T * 0.75, tip[1] + dir[1] * T * 0.75, 0];
    const pTip = pageOf(w, tip);
    const pEnd = pageOf(w, end);
    const tl = through(
      [
        pTip,
        [lerp(pTip[0], pEnd[0], 0.55), lerp(pTip[1], pEnd[1], 0.75)],
        pEnd,
      ],
      5,
    );
    tendrils.push(tl);
    pts.push(...tl);
    const face = pEnd[0] > 0 ? -1 : 1;
    // It sits on the ground at the tendril's end, its foot a little toward the stem.
    const probe = pitcherShape(pt, false, [0, 0], k, face, size);
    const shape = pitcherShape(
      pt,
      false,
      [pEnd[0] + face * probe.half(0) * 0.6, pEnd[1]],
      k,
      face,
      size,
    );
    const pel = group(
      { key: `lowerPitcher${i}` },
      pitcherElements(pt, false, shape, wd, false),
    );
    const near = nearOf(w, end) > 0;
    (near ? lowersNear : lowersFar).push(pel);
    pts.push(...shape.pts);
    lowerAt = near || lowerAt === undefined ? shape.at["pitcher"] : lowerAt;
  }
  // Far to near: the lower pitchers behind, the rosette's leaves, the
  // support and the stem, the climbing leaves and their pitchers, the
  // lower pitchers in front.
  // The lower pitchers in front are the ones a label points to; those
  // behind are named only when none stand in front.
  const frontKey = lowersNear.length > 0 ? "lowerPitchers" : undefined;
  if (lowersFar.length > 0) {
    els.push(
      group(frontKey === undefined ? { key: "lowerPitchers" } : {}, lowersFar),
    );
  }
  const tendrilColor = toned(b.leaf.color, -0.05);
  els.push(group({ key: "support" }, supportEls));
  anchors["support"] = pageOf(w, supportAt(S * 0.15));
  if (line.length > 1) {
    const page = line.map((p) => pageOf(w, p));
    els.push(
      stroked(page, b.stem.color, Math.max(0.004, b.stem.width * k), {
        key: "stem",
      }),
    );
    pts.push(...page);
    anchors["stem"] = pageOf(w, along(line, 0.45));
  } else {
    anchors["stem"] = pageOf(w, [0, 0, 2]);
  }
  els.push(
    group(
      { key: "leaves" },
      [...rosetteLeaves, ...leafEls]
        .sort((a, c) => a.near - c.near)
        .map((x) => x.el),
    ),
  );
  if (leafAt !== undefined) {
    anchors["leaf"] = leafAt;
  }
  els.push(
    group({ key: "tendrils" }, [
      ...tendrils.map((t) =>
        stroked(t, tendrilColor, Math.max(0.0025, 0.25 * k)),
      ),
      ...coils.map((t) => stroked(t, tendrilColor, Math.max(0.0025, 0.25 * k))),
    ]),
  );
  if (tendrilAt !== undefined) {
    anchors["tendrils"] = tendrilAt;
  }
  if (pitchersFar.length + pitchersNear.length > 0) {
    els.push(
      group({ key: "upperPitchers" }, [...pitchersFar, ...pitchersNear]),
    );
    if (upperAt !== undefined) {
      anchors["upperPitchers"] = upperAt;
    }
  }
  if (lowersNear.length > 0) {
    els.push(group({ key: "lowerPitchers" }, lowersNear));
  }
  if (lowerAt !== undefined) {
    anchors["lowerPitchers"] = lowerAt;
  }
  // The raceme at the top of the climbing stem.
  const rise = riseOf(g);
  if (rise > 0 && line.length > 1) {
    const r = drawRaceme(w, b, st, line.at(-1)!, rise);
    els.push(...r.els);
    pts.push(...r.pts);
    Object.assign(anchors, r.anchors);
  } else {
    anchors["top"] =
      line.length > 1 ? pageOf(w, line.at(-1)!) : pageOf(w, [0, 0, 10]);
  }
  return { els, pts, anchors, ...(way === undefined ? {} : { way }) };
}

/** A flower at the whole plant's scale: its four tepals spread in a cross, the anther head or ovary at its middle. */
function tinyFlower(c: Vec, r: number, turn: number): Vec[][] {
  return [0, 1, 2, 3].map((i) => {
    const a = turn + (i * Math.PI) / 2;
    const tip: Vec = [c[0] + libm.cos(a) * r, c[1] + libm.sin(a) * r];
    return oval(
      [(c[0] + tip[0]) / 2, (c[1] + tip[1]) / 2],
      r * 0.55,
      r * 0.32,
      8,
      a,
    );
  });
}

/**
 * The raceme: its stalk (peduncle) from the top of the stem, then its
 * axis with its flowers, each on its pedicel round it, opening from the
 * foot up; a female's ovaries swelling into capsules that ripen brown
 * and split, a male's flowers withering and falling.
 */
function drawRaceme(
  w: View,
  b: PlantBuild,
  st: PlantState,
  top: V3,
  rise: number,
): Whole {
  const fl = b.flower;
  const k = w.k;
  const g = st.grow;
  const male = b.sex === "male";
  const P = fl.peduncle * rise;
  const R = fl.raceme * rise;
  const lean = 0.06;
  const at = (z: number): V3 => [top[0] + z * lean, top[1], top[2] + z];
  const stalk = [at(0), at(P)].map((p) => pageOf(w, p));
  const axis = [at(P), at(P + R)].map((p) => pageOf(w, p));
  const els: Element[] = [];
  const pts: Vec[] = [...stalk, ...axis];
  const anchors: Record<string, Vec> = {};
  const sw = Math.max(0.003, 0.35 * k);
  els.push(stroked(stalk, b.stem.color, sw, { key: "peduncle" }));
  els.push(stroked(axis, b.stem.color, sw * 0.8, { key: "axis" }));
  anchors["raceme"] = pageOf(w, at(P + R * 0.5));
  anchors["top"] = axis[1]!;
  const n = fl.count;
  const front = openFront(g);
  const pedicels: Vec[][] = [];
  const buds: Vec[][] = [];
  const flowers: Vec[][] = [];
  const centers: Vec[][] = [];
  const spent: Vec[][] = [];
  const capsules: Element[] = [];
  let fruitAt: Vec | undefined;
  const fr = b.fruit;
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0.5 : i / (n - 1);
    const node = at(P + R * u);
    const az = i * 137.5 * DEG;
    const dir = norm3([libm.cos(az), libm.sin(az), 0.55]);
    const end = add3(node, scale3(dir, fl.pedicel));
    const a = pageOf(w, node);
    const c = pageOf(w, end);
    pedicels.push([a, c]);
    pts.push(c);
    const open = smoothstep(clamp((front - u) / 0.15));
    const r = fl.length * k * lerp(0.5, 1, open);
    if (!male && g > 5.2) {
      // The ovary swells into a capsule, held up on its pedicel.
      const swell = smoothstep(clamp((g - 5.2 - u * 0.15) / 0.5));
      const ripe = smoothstep(clamp((g - 5.75) / 0.25));
      const L = lerp(fl.ovary, fr.length, swell) * k;
      const Wd = lerp(fl.ovaryWidth, fr.width, swell) * k;
      const ang = libm.atan2(c[0] - a[0], c[1] - a[1]);
      const mid: Vec = [
        c[0] + libm.sin(ang) * L * 0.5,
        c[1] + libm.cos(ang) * L * 0.5,
      ];
      const tone = mix(fr.unripe, fr.color, ripe);
      const split = smoothstep(clamp((g - 5.9) / 0.1));
      if (split > 0) {
        // Split into its four valves, spreading from its foot.
        const valves: Vec[][] = [-1.5, -0.5, 0.5, 1.5].map((v) => {
          const va = -ang + Math.PI / 2 - v * 0.22 * split;
          return oval(
            [c[0] + libm.cos(va) * L * 0.5, c[1] + libm.sin(va) * L * 0.5],
            L * 0.5,
            Wd * 0.22,
            10,
            va,
          );
        });
        capsules.push(group({ key: `capsule${i}` }, [many(valves, tone)]));
        pts.push(...valves.flat());
      } else {
        const body = oval(mid, Wd / 2, L / 2, 12, -ang);
        capsules.push(group({ key: `capsule${i}` }, [filled(body, tone)]));
        pts.push(...body);
      }
      fruitAt ??= mid;
      continue;
    }
    if (male && g > 5.4) {
      // Spent: withered, then fallen, from the foot up.
      const gone = smoothstep(clamp((g - 5.4 - u * 0.3) / 0.25));
      if (gone < 1) {
        spent.push(...tinyFlower(c, r * lerp(0.8, 0.4, gone), az));
      }
      continue;
    }
    if (open < 0.3) {
      buds.push(oval(c, fl.length * k * 0.3, fl.length * k * 0.4, 8));
      continue;
    }
    const petals = tinyFlower(c, r, az * 0.3);
    flowers.push(...petals);
    centers.push(oval(c, r * 0.22, r * 0.22, 8));
    pts.push(...petals.flat());
  }
  els.push(segments(pedicels, b.stem.color, sw * 0.4, "pedicel"));
  if (spent.length > 0) {
    els.push(many(spent, mix(fl.color, "#8a6a45", 0.7), "spentFlowers"));
  }
  if (capsules.length > 0) {
    els.push(group({ key: "capsules" }, capsules));
    anchors["fruit"] = fruitAt!;
  }
  if (buds.length > 0) {
    els.push(many(buds, mix(fl.color, "#7f8f4a", 0.55), "buds"));
  }
  if (flowers.length > 0) {
    els.push(
      group({ key: "flowers" }, [
        many(flowers, fl.color),
        many(centers, male ? fl.antherColor : fl.pistilColor),
      ]),
    );
    anchors["flower"] = flowers[Math.floor(flowers.length / 2)]![0]!;
  }
  return { els, pts, anchors };
}
