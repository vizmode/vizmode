/**
 * A columnar cactus (plant.ts, `form: "cactus"`): a ribbed column that
 * stores water in its stem, its leaves become spines in clusters
 * (areoles) along its ribs' crests, its arms rising from the trunk as
 * it ages, its flowers and fruit crowded round the tips. `grow` takes
 * it from its seed (0) to its seedling (1), the small spined globe
 * that follows its seed leaves (2), a young column (3), a column in
 * flower (4), arms (5) and fruit ripe on its tips (6). Short of water
 * (`wilt`), its pleats fold in as the column shrinks; it is too stiff
 * to sway.
 *
 * Up close, `organ: "leaf"` shows what its leaves became: an areole on
 * a rib's crest and its spines. Cut, `organ: "stem"` takes the column
 * across: its ribs, the green skin of chlorenchyma under them, the
 * water-storing parenchyma that fills it, the ring of bundles and the
 * woody rods inside, one to a rib; a frame magnifies its skin, the
 * thick cuticle and the hypodermis under it, a stoma sunk in its pit.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { keptPart } from "./memo.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  hashed,
  lined,
  litness,
  oval,
  pageOf,
  TAU,
  through,
  viewOf,
} from "./plant-geom.ts";
import { groundFor } from "./plant-ground.ts";
import type { Drawn } from "./plant-organs.ts";
import { filled, shadeOf, stroked } from "./plant-organs.ts";
import { cell, many, PHLOEM, walls } from "./plant-sections.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

/** A stage's share of the grown cactus's height: it grows for decades, slowest first. */
export function cactusHeightAt(g: number): number {
  const stops = [0, 0, 0.0005, 0.01, 0.18, 0.65, 1];
  const i = clamp(Math.floor(g), 0, 5);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/** How much a column shrinks across when dry, of its width: judged, until measured. */
export const SHRINK = 0.15;

/** A column's ribs a side as drawn: as many as read apart, the measured count at most. */
const RIB_LEGIBLE = 0.012;

/**
 * A ribbed tube along a centerline on the page, its facets shaded by
 * the light: `line` is its centerline in the world, `radius` its
 * radius at each point, cm, `ribs` how many ribs round it. Returns
 * the facets' polygons by tone, the crests' lines, and its outline.
 */
function ribbedTube(
  w: View,
  line: readonly V3[],
  radius: readonly number[],
  ribs: number,
  depth: number,
  color: string,
  spine: string,
  key: string,
): Drawn {
  const page = line.map((p) => pageOf(w, p));
  const n = line.length;
  // Each point's side direction on the page, and in the world.
  const side: Vec[] = [];
  const side3: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = page[Math.max(0, i - 1)]!;
    const c = page[Math.min(n - 1, i + 1)]!;
    const [dx, dy] = [c[0] - a[0], c[1] - a[1]];
    const l = Math.hypot(dx, dy) || 1;
    side.push([dy / l, -dx / l]);
    const t3 = norm3([
      line[Math.min(n - 1, i + 1)]![0] - line[Math.max(0, i - 1)]![0],
      line[Math.min(n - 1, i + 1)]![1] - line[Math.max(0, i - 1)]![1],
      line[Math.min(n - 1, i + 1)]![2] - line[Math.max(0, i - 1)]![2],
    ]);
    side3.push(norm3(cross3(t3, w.look.v)));
  }
  const toward = scale3(w.look.v, -1);
  // The ribs drawn: as many as read apart across the tube's width.
  const widest = Math.max(...radius) * w.k * 2;
  const shown = Math.max(
    4,
    Math.min(ribs, Math.floor(widest / RIB_LEGIBLE / 2) * 2),
  );
  const facets: { pts: Vec[]; tone: string }[] = [];
  const crests: Vec[][] = [];
  const at = (i: number, th: number, r: number): Vec => {
    const s = libm.sin(th) * r * w.k;
    return [page[i]![0] + side[i]![0] * s, page[i]![1] + side[i]![1] * s];
  };
  for (let j = 0; j < shown; j++) {
    const th0 = -Math.PI / 2 + (j / shown) * TAU;
    const th1 = th0 + TAU / shown;
    // Only the facets facing the viewer.
    if (libm.cos((th0 + th1) / 2) <= 0) {
      continue;
    }
    const mid = (th0 + th1) / 2;
    const fold =
      libm.atan2(depth * 2, (TAU / shown) * Math.max(...radius)) * 0.5;
    const tone = (th: number): string => {
      const nrm = norm3(
        add3(
          scale3(toward, libm.cos(th)),
          scale3(side3[Math.floor(n / 2)]!, libm.sin(th)),
        ),
      );
      return shadeOf(color, litness(nrm));
    };
    // Two half-facets either side of the valley, each turned by the fold.
    for (const [a0, a1, turn] of [
      [th0, mid, fold],
      [mid, th1, -fold],
    ] as const) {
      const lo: Vec[] = [];
      const hi: Vec[] = [];
      for (let i = 0; i < n; i++) {
        const r = radius[i]!;
        const valley = r - depth * Math.min(1, r / Math.max(...radius));
        const r0 = a0 === mid ? valley : r;
        const r1 = a1 === mid ? valley : r;
        lo.push(at(i, Math.max(-Math.PI / 2, a0), r0));
        hi.push(at(i, Math.min(Math.PI / 2, a1), r1));
      }
      facets.push({
        pts: [...lo, ...hi.reverse()],
        tone: tone((a0 + a1) / 2 + turn),
      });
    }
    if (Math.abs(th0) < Math.PI / 2) {
      crests.push(Array.from({ length: n }, (_, i) => at(i, th0, radius[i]!)));
    }
  }
  // The outline: the tube's two edges, closed over its end.
  const left = Array.from({ length: n }, (_, i) =>
    at(i, -Math.PI / 2, radius[i]!),
  );
  const right = Array.from({ length: n }, (_, i) =>
    at(i, Math.PI / 2, radius[i]!),
  );
  const outline = [...left, ...right.reverse()];
  const byTone = new Map<string, Vec[][]>();
  for (const f of facets) {
    byTone.set(f.tone, [...(byTone.get(f.tone) ?? []), f.pts]);
  }
  const els: Element[] = [filled(outline, toned(color, -0.08))];
  for (const [tone, ps] of byTone) {
    els.push(many(ps, tone));
  }
  // The crests, pale with their spines.
  els.push(
    path(
      crests.flatMap((c) => lined(c)),
      {
        fill: null,
        stroke: mix(spine, color, 0.35),
        width: Math.max(0.0035, Math.max(...radius) * w.k * 0.05),
        cap: "round",
      },
    ),
  );
  return { els: [group({ key }, els)], pts: outline, near: 0 };
}

/** A column's centerline from `from`, rising `h` cm, its top a dome. */
function columnRadii(h: number, r: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    const z = (i / (n - 1)) * h;
    const cap = Math.min(r * 1.1, h * 0.5);
    const top = h - z;
    return top >= cap
      ? r
      : r * Math.sqrt(Math.max(0, 1 - libm.pow((cap - top) / cap, 2)));
  });
}

/** What the column and its arms are, to keep them when only flowers change. */
interface BodyKey {
  readonly b: PlantBuild;
  /** What its stage makes of it: its height, cm, and its arms grown. */
  readonly grow: { readonly height: number; readonly arms: number };
  readonly wilt: number;
}

/** Where arm `j` leaves the trunk, round it: alternately to either side, turned toward or away from the viewer. */
function armAzimuth(j: number): number {
  return (j % 2 === 0 ? 0 : Math.PI) + (hashed(j, 11) - 0.5) * 80 * DEG;
}

/** An arm's centerline: out from the trunk, turning up, rising beside it. */
function armLine(
  b: PlantBuild,
  j: number,
  height: number,
  grown: number,
  R: number,
): V3[] {
  const az = armAzimuth(j);
  const d: V3 = [libm.cos(az), libm.sin(az), 0];
  // Where it leaves the trunk: at its own height above the ground, as
  // a grown saguaro's arms start a few meters up, whatever its height.
  const z0 = Math.min(
    b.size * (b.stem.armsAt + 0.06 * j + 0.06 * hashed(j, 3)),
    height * 0.8,
  );
  const out = R * (2.2 + 0.8 * hashed(j, 5));
  const up = (height - z0) * lerp(0.35, 0.75, hashed(j, 7)) * grown;
  const pts: V3[] = [];
  const N = 18;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    // A quarter turn over its first third, then straight up.
    const bendU = 0.32;
    let x: number;
    let z: number;
    if (u < bendU) {
      const a = (u / bendU) * (Math.PI / 2);
      x = out * libm.sin(a);
      z = out * (1 - libm.cos(a));
    } else {
      x = out;
      z = out + ((u - bendU) / (1 - bendU)) * Math.max(0, up - out);
    }
    pts.push(add3(scale3(d, x * Math.min(1, grown * 3)), [0, 0, z0 + z]));
  }
  return pts;
}

function drawBody(w: View, q: BodyKey): Drawn {
  const { b } = q;
  const st = b.stem;
  const R =
    (st.width / 2) *
    (1 - SHRINK * q.wilt) *
    Math.min(1, 0.25 + q.grow.height / (b.size * 0.25));
  const depth = Math.min(st.ribDepth * (1 + q.wilt * 0.6), R * 0.4);
  const n = 28;
  const trunk: V3[] = Array.from({ length: n }, (_, i): V3 => [
    0,
    0,
    (i / (n - 1)) * q.grow.height,
  ]);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const back: Element[] = [];
  const front: Element[] = [];
  for (
    let j = 0;
    j < Math.min(st.arms, Math.ceil(q.grow.arms * st.arms));
    j++
  ) {
    const own = clamp(q.grow.arms * st.arms - j);
    if (own <= 0) {
      continue;
    }
    const line = armLine(b, j, q.grow.height, own, R);
    const len = line.length;
    const r = R * 0.8;
    const radii = line.map((_, i) => {
      const top = (len - 1 - i) / (len - 1);
      const cap = 0.12;
      return top >= cap
        ? r
        : r * Math.sqrt(Math.max(0, 1 - libm.pow((cap - top) / cap, 2)));
    });
    const arm = ribbedTube(
      w,
      line,
      radii,
      st.ribs,
      depth * 0.8,
      st.color,
      st.spineColor,
      `arm${j}`,
    );
    const nearAz = libm.sin(armAzimuth(j));
    (nearAz < 0 ? front : back).push(...arm.els);
    pts.push(...arm.pts);
  }
  const body = ribbedTube(
    w,
    trunk,
    columnRadii(q.grow.height, R, n),
    st.ribs,
    depth,
    st.color,
    st.spineColor,
    "trunk",
  );
  els.push(
    ...(back.length > 0 ? [group({ key: "arms" }, back)] : []),
    ...body.els,
    ...(front.length > 0
      ? [group({ key: back.length > 0 ? "armsNear" : "arms" }, front)]
      : []),
  );
  pts.push(...body.pts);
  return { els, pts, near: 0 };
}

/** The tips a cactus flowers and fruits on: its trunk's and its arms'. */
function tipsOf(b: PlantBuild, height: number, arms: number): V3[] {
  const R = b.stem.width / 2;
  const tips: V3[] = [[0, 0, height]];
  for (let j = 0; j < b.stem.arms; j++) {
    const own = clamp(arms * b.stem.arms - j);
    if (own > 0.6) {
      tips.push(armLine(b, j, height, own, R).at(-1)!);
    }
  }
  return tips;
}

/** The whole cactus at its state. */
export function drawCactus(
  w: View,
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
): Whole {
  const g = st.grow;
  const pts: Vec[] = [];
  const keep = <Q extends object>(
    name: string,
    q: Q,
    draw: (q: Q) => Drawn,
  ): Element[] => {
    if (ctx === undefined) {
      const d = draw(q);
      pts.push(...d.pts);
      return d.els;
    }
    return keptPart(name, q, ctx, (x) => [group({}, draw(x).els)]);
  };
  const height = b.size * cactusHeightAt(g);
  const arms = smoothstep(clamp((g - 4.4) / 1.4));
  const reach = Math.max(b.stem.width * 2.5, b.size * 0.3) * w.k;
  const ground = keep(
    "cactusGround",
    {
      b,
      reach,
      roots,
      grow: roots ? smoothstep(clamp((g - 0.8) / 4.2)) : 0,
    },
    (q) =>
      groundFor(
        viewOf(q.b),
        q.b,
        q.reach,
        q.roots,
        q.grow,
        q.b.stem.width * 0.3,
        true,
      ),
  );
  const body =
    height * w.k > 0.002
      ? keep("body", { b, grow: { height, arms }, wilt: st.wilt }, (q) =>
          drawBody(w, q),
        )
      : [];
  const els: Element[] = [
    ...ground,
    ...(body.length > 0 ? [group({ key: "stem" }, body)] : []),
  ];
  const anchors: Record<string, Vec> = {
    base: [0, 0],
    top: pageOf(w, [0, 0, height]),
    stem: pageOf(w, [0, 0, height * 0.35]),
    ribs: pageOf(w, [b.stem.width * 0.3, 0, height * 0.5]),
  };
  if (arms > 0.3) {
    anchors["arms"] = pageOf(
      w,
      armLine(b, 0, height, arms, b.stem.width / 2)[9]!,
    );
  }
  // Flowers round the tips, from stage 4; fruit as they fade.
  const bloom =
    smoothstep(clamp((g - 3.8) / 0.4)) *
    (1 - smoothstep(clamp((g - 5.4) / 0.4)));
  const fruit = smoothstep(clamp((g - 5.4) / 0.6));
  const fl = b.flower;
  if ((bloom > 0 || fruit > 0) && height * w.k > 0.02) {
    const flowers: Vec[][] = [];
    const hearts: Vec[][] = [];
    const fruits: Vec[][] = [];
    const pulp: Vec[][] = [];
    for (const [t, tip] of tipsOf(b, height, arms).entries()) {
      const count = Math.max(3, Math.round(fl.count / 2));
      for (let m = 0; m < count; m++) {
        const az = (m / count) * TAU + t;
        const r = b.stem.width * 0.32;
        const p: V3 = [
          tip[0] + libm.cos(az) * r,
          tip[1] + libm.sin(az) * r,
          tip[2] - b.stem.width * 0.06,
        ];
        const c = pageOf(w, p);
        if (bloom > 0) {
          const d =
            fl.width * w.k * 0.5 * bloom * lerp(1, st.open, fl.closes ? 1 : 0);
          flowers.push(oval([c[0], c[1] + d * 0.6], d, d * 0.55, 14));
          hearts.push(oval([c[0], c[1] + d * 0.6], d * 0.4, d * 0.22, 10));
        }
        if (fruit > 0) {
          const L = b.fruit.length * w.k * 0.5 * fruit;
          fruits.push(oval([c[0], c[1] + L * 0.7], L * 0.6, L, 12));
          if (g > 5.8) {
            pulp.push(oval([c[0], c[1] + L * 1.1], L * 0.75, L * 0.45, 12));
          }
        }
      }
    }
    if (flowers.length > 0 && bloom > 0) {
      els.push(
        group({ key: "flowers" }, [
          many(flowers, fl.color),
          many(hearts, fl.antherColor),
        ]),
      );
      anchors["flower"] = flowers[0]![0]!;
    }
    if (fruits.length > 0) {
      els.push(many(fruits, b.fruit.color, "fruit"));
      if (pulp.length > 0) {
        els.push(many(pulp, b.fruit.inner, "pulp"));
      }
      anchors["fruit"] = fruits[0]![0]!;
    }
  }
  if (roots) {
    anchors["roots"] = pageOf(w, [b.root.spread * 0.3, 0, -b.root.depth * 0.2]);
  }
  return { els, pts, anchors };
}

// ----- Up close ---------------------------------------------------------------------

const SIZE = 4;

/**
 * An areole on a rib's crest and the spines it bears, what the
 * cactus's leaves became: a felted cushion, its radial spines spread
 * round it, its central spines standing out, the longest down; the
 * crest's neighbors above and below.
 */
export function drawAreole(b: PlantBuild): Whole {
  const st = b.stem;
  const L = st.spine;
  const span = Math.max(st.areoles * 2.4, L * 2.2);
  const k = SIZE / span;
  const els: Element[] = [];
  const t = tonesOf(st.color);
  // The rib, seen square on: its crest down the middle, its flanks.
  const ribW = Math.max(st.ribDepth * 1.6, st.areoles * 1.2) * k;
  const rib: Vec[] = [
    [-ribW, -SIZE / 2],
    [ribW, -SIZE / 2],
    [ribW, SIZE / 2],
    [-ribW, SIZE / 2],
  ];
  els.push(filled(rib, t.shade, { key: "rib" }));
  els.push(
    filled(
      [
        [-ribW * 0.4, -SIZE / 2],
        [ribW * 0.4, -SIZE / 2],
        [ribW * 0.4, SIZE / 2],
        [-ribW * 0.4, SIZE / 2],
      ],
      t.base,
    ),
  );
  els.push(
    stroked(
      [
        [0, -SIZE / 2],
        [0, SIZE / 2],
      ],
      t.lit,
      ribW * 0.12,
      { key: "crest" },
    ),
  );
  const spines: Vec[][] = [];
  const centrals: Vec[][] = [];
  const felts: Vec[][] = [];
  const anchors: Record<string, Vec> = {};
  const gap = st.areoles * k;
  for (let a = -2; a <= 2; a++) {
    const c: Vec = [0, a * gap];
    // Only the areoles whose spines stay on the rib's stretch drawn.
    if (Math.abs(c[1]) + L * k * 0.5 > SIZE / 2 + gap * 0.2 && a !== 0) {
      continue;
    }
    felts.push(oval(c, gap * 0.22, gap * 0.28, 14));
    const radial = Math.max(6, st.spines - 4);
    for (let s = 0; s < radial; s++) {
      const th = (s / radial) * TAU + 0.2;
      const len = L * k * lerp(0.25, 0.45, hashed(s + a * 40, 3));
      spines.push([
        [c[0] + libm.cos(th) * gap * 0.15, c[1] + libm.sin(th) * gap * 0.18],
        [c[0] + libm.cos(th) * len, c[1] + libm.sin(th) * len],
      ]);
    }
    for (let s = 0; s < Math.min(4, st.spines - radial); s++) {
      // The centrals: the longest pointing down, the others out.
      const th = s === 0 ? -Math.PI / 2 - 0.1 : -Math.PI / 2 + (s - 1.5) * 1.1;
      const len = L * k * (s === 0 ? 1 : 0.6);
      centrals.push([
        c,
        [c[0] + libm.cos(th) * len, c[1] + libm.sin(th) * len],
      ]);
    }
    if (a === 0) {
      anchors["areole"] = [c[0] + gap * 0.2, c[1]];
      anchors["spines"] = spines.at(-3)![1]!;
      anchors["centralSpine"] = centrals[0]![1]!;
    }
  }
  els.push(many(felts, "#d8cfb8", "areoles"));
  els.push(
    path(
      spines.flatMap((s) => lined(s)),
      {
        key: "spines",
        fill: null,
        stroke: st.spineColor,
        width: 0.018,
        cap: "round",
      },
    ),
  );
  els.push(
    path(
      centrals.flatMap((s) => lined(s)),
      {
        key: "centralSpines",
        fill: null,
        stroke: toned(st.spineColor, -0.2),
        width: 0.032,
        cap: "round",
      },
    ),
  );
  anchors["rib"] = [ribW * 0.75, SIZE * 0.3];
  anchors["crest"] = [0, gap * 0.5];
  return {
    els: [group({ key: "areole" }, els)],
    pts: [...rib, ...spines.flat(), ...centrals.flat()],
    anchors,
  };
}

// ----- Cut ----------------------------------------------------------------------------

/**
 * The column cut across: ribs round its edge, the green chlorenchyma
 * under its skin, the pale water-storing parenchyma filling it, the
 * ring of vascular bundles, the woody rods inside them, one under each
 * rib, and the pith at its middle. Dry (`wilt`), it is smaller across
 * and its pleats deeper. A frame magnifies its skin.
 */
export function cactusStemSection(
  b: PlantBuild,
  wilt: number,
  ctx?: RenderContext,
): Whole {
  const a = b.stem.anatomy;
  if (
    a?.diameter === undefined ||
    a.chlorenchyma === undefined ||
    a.cuticle === undefined ||
    a.hypodermis === undefined ||
    a.pit === undefined
  ) {
    throw new RenderError(
      `this cactus's stem has no measured section (its diameter, chlorenchyma, cuticle, hypodermis and stomatal pits)`,
      "section",
    );
  }
  const st = b.stem;
  const D = a.diameter / 10;
  const R0 = 1.25;
  const k = R0 / (D / 2);
  const shrink = 1 - SHRINK * wilt;
  const ribs = st.ribs;
  const depth = st.ribDepth * (1 + wilt * 0.6) * k;
  const R = R0 * shrink;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const c: Vec = [-0.95, 0];
  // The pleated outline: each rib a rounded crest, each valley a fold.
  const outline = (r: number, d: number): Vec[] => {
    const out: Vec[] = [];
    const n = ribs * 12;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * TAU;
      const f = Math.abs(libm.cos((th * ribs) / 2));
      const rr = r - d * (1 - libm.pow(f, 0.6));
      out.push([c[0] + rr * libm.cos(th), c[1] + rr * libm.sin(th)]);
    }
    return out;
  };
  const t = tonesOf(st.color);
  const skin = outline(R, depth);
  const chl = Math.max((a.chlorenchyma / 10) * k, 0.05);
  // Each layer under the skin follows it, its thickness measured along
  // the surface's normal, into the folds as on the crests.
  const under = (pts: readonly Vec[], d: number): Vec[] =>
    pts.map((p, i) => {
      const prev = pts[(i - 1 + pts.length) % pts.length]!;
      const next = pts[(i + 1) % pts.length]!;
      const tx = next[0] - prev[0];
      const ty = next[1] - prev[1];
      const l = Math.hypot(tx, ty) || 1;
      // The polygon runs counterclockwise: inward is to the left.
      return [p[0] - (ty / l) * d, p[1] + (tx / l) * d];
    });
  // The skin, epidermis and hypodermis, too thin at this scale to tell
  // apart: the magnified frame names them.
  els.push(filled(skin, t.base, { key: "surface" }));
  els.push(
    filled(under(skin, 0.012), mix(st.color, "#6aa04a", 0.4), {
      key: "chlorenchyma",
    }),
  );
  els.push(filled(under(skin, chl), "#eef0d8", { key: "parenchyma" }));
  // Inside: the large water-storing cells, the ring of bundles, the
  // woody rods within it, one to a rib, and the pith; drawn once at the
  // column's full width, and shrunk with it as it dries, as its
  // tissues shrink with the water they lose.
  const chl0 = Math.max((a.chlorenchyma / 10) * k, 0.05);
  const ringR0 = (R0 - chl0) * 0.42;
  const deepest = st.ribDepth * 1.6 * k;
  const interior = (q: { b: PlantBuild }): Element[] => {
    const cells: Vec[][] = [];
    for (let r = 0.25; r < R0 - chl0 - deepest; r += 0.075) {
      const m = Math.floor((TAU * r) / 0.08);
      for (let i = 0; i < m; i++) {
        const th = (i + hashed(i, Math.round(r * 100)) * 0.4) * (TAU / m);
        cells.push(
          oval([r * libm.cos(th), r * libm.sin(th)], 0.034, 0.03, 8, th),
        );
      }
    }
    const n = q.b.stem.ribs;
    const bundles: Vec[][] = [];
    for (let i = 0; i < n * 2; i++) {
      const th = (i / (n * 2)) * TAU;
      bundles.push(
        oval(
          [ringR0 * libm.cos(th), ringR0 * libm.sin(th)],
          0.022,
          0.016,
          8,
          th,
        ),
      );
    }
    const out: Element[] = [
      walls(cells, "#d6dcc0", 0.006),
      many(bundles, PHLOEM, "bundles"),
    ];
    if (q.b.stem.anatomy?.rods === true) {
      const rods: Vec[][] = [];
      for (let i = 0; i < n; i++) {
        const th = (i / n) * TAU;
        const rr = ringR0 * 0.86;
        rods.push(
          oval([rr * libm.cos(th), rr * libm.sin(th)], 0.045, 0.03, 10, th),
        );
      }
      out.push(many(rods, "#c9a86a", "woodyRods"));
    }
    out.push(
      filled(oval([0, 0], ringR0 * 0.62, ringR0 * 0.62, 32), "#f5f3e6", {
        key: "pith",
      }),
    );
    return out;
  };
  const kept =
    ctx === undefined
      ? interior({ b })
      : keptPart("cactusInterior", { b }, ctx, (q) => [group({}, interior(q))]);
  els.push(group({ at: c, scale: shrink }, kept));
  const inside = (p: Vec): Vec => [c[0] + p[0] * shrink, c[1] + p[1] * shrink];
  if (a.rods === true) {
    anchors["woodyRods"] = inside([ringR0 * 0.86, 0]);
  }
  const ringR = ringR0 * shrink;
  anchors["pith"] = c;
  anchors["bundles"] = inside([
    ringR0 * libm.cos(TAU / (ribs * 2)),
    ringR0 * libm.sin(TAU / (ribs * 2)),
  ]);
  anchors["parenchyma"] = [
    c[0] - ((ringR + R - chl) / 2) * 0.75,
    c[1] + ((ringR + R - chl) / 2) * 0.6,
  ];
  anchors["chlorenchyma"] = [c[0], c[1] - R + chl * 0.5];
  // Spines at each crest, short at this scale.
  const spines: Vec[][] = [];
  for (let i = 0; i < ribs; i++) {
    const th = (i / ribs) * TAU;
    const p: Vec = [c[0] + R * libm.cos(th), c[1] + R * libm.sin(th)];
    spines.push([p, [p[0] + libm.cos(th) * 0.12, p[1] + libm.sin(th) * 0.12]]);
  }
  els.push(
    path(
      spines.flatMap((s) => lined(s)),
      {
        key: "spines",
        fill: null,
        stroke: st.spineColor,
        width: 0.014,
        cap: "round",
      },
    ),
  );
  // The magnified skin, from a rib's flank, in a frame to the right.
  const flank = (TAU / ribs) * 0.5 + 0.02;
  const from: Vec = [
    c[0] + (R - depth * 0.5) * libm.cos(flank),
    c[1] + (R - depth * 0.5) * libm.sin(flank),
  ];
  const fx0 = 0.55;
  const fx1 = 2.15;
  const fy0 = -1.1;
  const fy1 = 1.1;
  const skinT = a.cuticle + 20 + a.hypodermis;
  // The frame shows the skin and the chlorenchyma under it, a few times its thickness deep.
  const um = (fy1 - fy0) / (skinT * 2.6);
  const surf = fy1 - 0.12;
  const inner: Element[] = [];
  inner.push(
    filled(
      [
        [fx0, fy0],
        [fx1, fy0],
        [fx1, surf],
        [fx0, surf],
      ],
      mix(st.color, "#6aa04a", 0.4),
      { key: "chlorenchymaCells" },
    ),
  );
  const chlCells: Vec[][] = [];
  // Its palisade: columns of long cells standing under the skin.
  const cw = 60 * um;
  for (let x = fx0; x < fx1; x += cw) {
    for (
      let y = surf - (a.cuticle + 20 + a.hypodermis) * um - cw * 3.1;
      y > fy0 - cw * 3;
      y -= cw * 3.1
    ) {
      chlCells.push(cell(x + cw * 0.06, y, cw * 0.88, cw * 3, cw * 0.35));
    }
  }
  inner.push(walls(chlCells, "#e4ecc8", 0.006));
  const hypT = a.hypodermis * um;
  const cutT = Math.max(a.cuticle * um, 0.02);
  const epT = 20 * um;
  const pitW = Math.max(a.pit * um * 0.5, 0.08);
  const mid = (fx0 + fx1) / 2;
  const yEp = surf - cutT - epT;
  const yHyp = yEp - hypT;
  // Hypodermis, epidermis and cuticle as bands, cut through by the pit
  // and the channel under the stoma.
  const bandCut = (y0: number, y1: number, half: number): Vec[][] => [
    [
      [fx0, y0],
      [mid - half, y0],
      [mid - half, y1],
      [fx0, y1],
    ],
    [
      [mid + half, y0],
      [fx1, y0],
      [fx1, y1],
      [mid + half, y1],
    ],
  ];
  const hyp = bandCut(yHyp, yEp, pitW * 0.25);
  inner.push(many(hyp, "#e8e3c4", "hypodermis"));
  const hypCells: Vec[][] = [];
  const hc = Math.max(hypT / 4, 0.04);
  for (let x = fx0; x < fx1; x += hc * 1.6) {
    if (Math.abs(x + hc * 0.8 - mid) < pitW * 0.25 + hc) {
      continue;
    }
    for (let y = yHyp; y < yEp - hc * 0.5; y += hc) {
      hypCells.push(cell(x, y, hc * 1.5, hc * 0.9, hc * 0.25));
    }
  }
  inner.push(walls(hypCells, "#c8c0a0", 0.005));
  // The stoma at the bottom of its pit: the epidermis and cuticle dip
  // to it, its guard cells closing the channel.
  const ep: Vec[] = [
    [fx0, yEp],
    [fx0, yEp + epT],
    [mid - pitW, yEp + epT],
    [mid - pitW * 0.45, yEp - epT * 0.6],
    [mid + pitW * 0.45, yEp - epT * 0.6],
    [mid + pitW, yEp + epT],
    [fx1, yEp + epT],
    [fx1, yEp],
    [mid + pitW * 0.8, yEp],
    [mid + pitW * 0.3, yEp - epT * 1.6],
    [mid - pitW * 0.3, yEp - epT * 1.6],
    [mid - pitW * 0.8, yEp],
  ];
  inner.push(filled(ep, t.lit, { key: "epidermis" }));
  const cut: Vec[] = [
    [fx0, yEp + epT],
    [fx0, surf],
    [mid - pitW * 1.15, surf],
    [mid - pitW * 0.5, yEp - epT * 0.5 + cutT],
    [mid + pitW * 0.5, yEp - epT * 0.5 + cutT],
    [mid + pitW * 1.15, surf],
    [fx1, surf],
    [fx1, yEp + epT],
    [mid + pitW, yEp + epT],
    [mid + pitW * 0.45, yEp - epT * 0.6],
    [mid - pitW * 0.45, yEp - epT * 0.6],
    [mid - pitW, yEp + epT],
  ];
  inner.push(filled(cut, "#e9d98a", { key: "cuticle" }));
  const guardR = Math.max(epT * 0.7, 0.035);
  inner.push(
    group({ key: "stoma" }, [
      filled(
        oval([mid - guardR * 1.05, yEp - epT * 0.8], guardR, guardR * 0.8, 12),
        "#7aa04a",
      ),
      filled(
        oval([mid + guardR * 1.05, yEp - epT * 0.8], guardR, guardR * 0.8, 12),
        "#7aa04a",
      ),
    ]),
  );
  // The air space under it, through the hypodermis, into the green.
  inner.push(
    filled(
      [
        [mid - pitW * 0.22, yEp - epT * 1.2],
        [mid + pitW * 0.22, yEp - epT * 1.2],
        [mid + pitW * 0.4, yHyp - cw * 0.6],
        [mid - pitW * 0.4, yHyp - cw * 0.6],
      ],
      "#f6f4ea",
      { key: "airChannel" },
    ),
  );
  els.push(
    group({ key: "skin" }, [
      path(
        lined(
          [
            [fx0, fy0],
            [fx1, fy0],
            [fx1, fy1],
            [fx0, fy1],
          ],
          true,
        ),
        {
          fill: "background",
          stroke: null,
          trueColor: false,
        },
      ),
      ...(ctx === undefined
        ? [group({ clip: [fx0, fy0, fx1, fy1] }, inner)]
        : keptPart("cactusSkin", { b }, ctx, () => [
            group({ clip: [fx0, fy0, fx1, fy1] }, inner),
          ])),
      path(
        lined(
          [
            [fx0, fy0],
            [fx1, fy0],
            [fx1, fy1],
            [fx0, fy1],
          ],
          true,
        ),
        {
          fill: null,
          stroke: "#8c8c8c",
          width: 0.012,
        },
      ),
      path([...lined([from, [fx0, fy1]]), ...lined([from, [fx0, fy0]])], {
        fill: null,
        stroke: "#8c8c8c",
        width: 0.008,
      }),
      filled(oval(from, 0.04, 0.04, 12), "#8c8c8c"),
    ]),
  );
  anchors["cuticle"] = [fx0 + 0.25, surf - cutT * 0.5];
  anchors["epidermis"] = [fx1 - 0.25, yEp + epT * 0.5];
  anchors["hypodermis"] = [fx0 + 0.3, (yHyp + yEp) / 2];
  anchors["stoma"] = [mid + guardR * 1.05, yEp - epT * 0.8];
  anchors["pit"] = [mid + pitW * 0.6, (surf + yEp) / 2];
  anchors["airChannel"] = [mid, (yEp + yHyp) / 2];
  anchors["chlorenchymaCells"] = [fx1 - 0.3, fy0 + 0.2];
  const pts: Vec[] = [
    [c[0] - R0 - 0.15, -R0 - 0.15],
    [fx1 + 0.05, R0 + 0.15],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/**
 * A flower, seen from a little above and the side: its long tube,
 * green and scaled with its outer tepals, the ovary sunk in its base;
 * the bowl of waxy white inner tepals at its top, the ring of its many
 * cream stamens filling the throat, the stigma's lobes at the middle.
 */
export function drawCactusFlower(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const k = SIZE / (fl.length * 1.08);
  const L = fl.length * k;
  const W = fl.width * k;
  const y0 = -L / 2;
  const els: Element[] = [];
  const green = tonesOf(b.stem.color);
  // The tube: narrow at the ovary, widening to the bowl.
  const rim = y0 + L * 0.66;
  const tube: Vec[] = through(
    [
      [-W * 0.16, y0],
      [-W * 0.2, y0 + L * 0.12],
      [-W * 0.15, y0 + L * 0.3],
      [-W * 0.24, rim],
      [W * 0.24, rim],
      [W * 0.15, y0 + L * 0.3],
      [W * 0.2, y0 + L * 0.12],
      [W * 0.16, y0],
    ],
    5,
    true,
  );
  els.push(filled(tube, green.base, { key: "floralTube" }));
  els.push(
    filled(oval([0, y0 + L * 0.1], W * 0.17, L * 0.08, 16), green.shade, {
      key: "ovary",
    }),
  );
  // Its scales: the outer tepals, small and green with pale edges, up
  // the tube and larger toward the bowl.
  const scales: Vec[][] = [];
  for (let i = 0; i < 14; i++) {
    const u = (i + 0.5) / 14;
    const y = y0 + L * 0.06 + u * (rim - y0 - L * 0.06);
    const side = i % 2 === 0 ? -1 : 1;
    const half = lerp(0.16, 0.24, libm.pow(u, 2)) * W;
    const s = lerp(0.04, 0.09, u) * W;
    scales.push([
      [side * half * 0.4, y - s],
      [side * (half + s * 0.4), y + s * 0.4],
      [side * half * 0.2, y + s * 0.2],
    ]);
  }
  els.push(
    group({ key: "outerTepal" }, [
      many(scales, green.shade),
      walls(scales, mix(b.stem.color, "#f0f0d8", 0.6), 0.01),
    ]),
  );
  // The bowl of inner tepals, waxy white, spreading as it opens.
  const top = y0 + L;
  const spread = lerp(0.28, 0.5, open) * W;
  const petals: Vec[][] = [];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const th = (i / n) * TAU + 0.1;
    const s = libm.cos(th);
    const front = libm.sin(th) < 0;
    if (!front && i % 2 === 1) {
      continue;
    }
    const tip: Vec = [
      s * spread,
      top - (1 - Math.abs(libm.sin(th))) * 0.05 + libm.sin(th) * spread * 0.3,
    ];
    const base: Vec = [s * W * 0.22, rim + L * 0.02];
    const nx = -(tip[1] - base[1]);
    const ny = tip[0] - base[0];
    const l = Math.hypot(nx, ny) || 1;
    const wdt = W * 0.13;
    petals.push(
      through(
        [
          base,
          [
            (base[0] + tip[0]) / 2 + (nx / l) * wdt,
            (base[1] + tip[1]) / 2 + (ny / l) * wdt,
          ],
          tip,
          [
            (base[0] + tip[0]) / 2 - (nx / l) * wdt,
            (base[1] + tip[1]) / 2 - (ny / l) * wdt,
          ],
        ],
        4,
        true,
      ),
    );
  }
  els.push(
    group({ key: "innerTepal" }, [
      many(petals, fl.color),
      walls(petals, toned(fl.color, -0.12), 0.01),
    ]),
  );
  // The throat full of stamens, a cream ring round the stigma.
  const throat = oval(
    [0, top - spread * 0.05],
    spread * 0.62,
    spread * 0.24,
    32,
  );
  els.push(
    filled(throat, mix(fl.antherColor, "#f8f2d8", 0.45), { key: "stamens" }),
  );
  const dots: Vec[][] = [];
  for (let i = 0; i < 70; i++) {
    const rr = Math.sqrt(hashed(i, 3)) * 0.92;
    const th = hashed(i, 5) * TAU;
    dots.push(
      oval(
        [
          libm.cos(th) * rr * spread * 0.6,
          top - spread * 0.05 + libm.sin(th) * rr * spread * 0.22,
        ],
        W * 0.018,
        W * 0.018,
        6,
      ),
    );
  }
  els.push(many(dots, fl.antherColor, "anthers"));
  const stigma: Vec[][] = [];
  for (let i = 0; i < 8; i++) {
    const th = (i / 8) * TAU;
    stigma.push(
      oval(
        [
          libm.cos(th) * W * 0.045,
          top + spread * 0.08 + libm.sin(th) * W * 0.02,
        ],
        W * 0.03,
        W * 0.012,
        8,
        th,
      ),
    );
  }
  els.push(many(stigma, "#f2eecb", "stigma"));
  return {
    els: [group({ key: "flower" }, els)],
    pts: [...tube, ...petals.flat(), ...throat],
    anchors: {
      floralTube: [W * 0.17, y0 + L * 0.42],
      ovary: [-W * 0.17, y0 + L * 0.1],
      outerTepal: scales[9]![1]!,
      innerTepal: petals[0]![6]!,
      stamens: [spread * 0.45, top - spread * 0.05],
      anthers: dots[5]![0]!,
      stigma: [0, top + spread * 0.08],
    },
  };
}

/**
 * The ripe fruit split open on its tip: its rind peeled back in three
 * or four flaps, red inside like a flower, the red pulp in the middle
 * full of black seeds.
 */
export function drawCactusFruit(b: PlantBuild): Whole {
  const fr = b.fruit;
  const k = SIZE / (fr.length * 1.35);
  const L = fr.length * k;
  const R = (fr.width / 2) * k;
  const y0 = -L * 0.55;
  const els: Element[] = [];
  const body: Vec[] = through(
    [
      [-R * 0.45, y0],
      [-R, y0 + L * 0.35],
      [-R * 0.95, y0 + L * 0.6],
      [R * 0.95, y0 + L * 0.6],
      [R, y0 + L * 0.35],
      [R * 0.45, y0],
    ],
    5,
    true,
  );
  els.push(filled(body, fr.color, { key: "fruit" }));
  // Its scales, small, where the flower's were.
  const scales: Vec[][] = [];
  for (let i = 0; i < 7; i++) {
    const x = (i / 6 - 0.5) * R * 1.4;
    const y = y0 + L * (0.15 + 0.06 * (i % 3));
    scales.push(oval([x, y], R * 0.07, R * 0.04, 8));
  }
  els.push(many(scales, toned(fr.color, -0.2), "scales"));
  // The flaps, peeled back and out, red inside.
  const flaps: Vec[][] = [];
  const mouth = y0 + L * 0.6;
  // Each flap from the mouth's rim, curled back and out, as long as
  // the fruit is wide.
  for (const a of [-1.15, -0.4, 0.4, 1.15]) {
    const base: Vec = [libm.sin(a) * R * 0.8, mouth + libm.cos(a) * R * 0.08];
    const dir: Vec = [libm.sin(a * 1.25), libm.cos(a * 1.25)];
    const len = R * 1.5;
    const tip: Vec = [base[0] + dir[0] * len, base[1] + dir[1] * len];
    const nrm: Vec = [-dir[1], dir[0]];
    const half = R * 0.42;
    const mid: Vec = [
      base[0] + dir[0] * len * 0.5,
      base[1] + dir[1] * len * 0.5,
    ];
    flaps.push(
      through(
        [
          [base[0] - nrm[0] * half * 0.8, base[1] - nrm[1] * half * 0.8],
          [mid[0] - nrm[0] * half, mid[1] - nrm[1] * half],
          tip,
          [mid[0] + nrm[0] * half, mid[1] + nrm[1] * half],
          [base[0] + nrm[0] * half * 0.8, base[1] + nrm[1] * half * 0.8],
        ],
        4,
        true,
      ),
    );
  }
  els.push(many(flaps, mix(fr.inner, "#ffffff", 0.08), "rind"));
  const pulp = oval([0, mouth + L * 0.06], R * 0.85, L * 0.12, 24);
  els.push(filled(pulp, fr.inner, { key: "pulp" }));
  const seeds: Vec[][] = [];
  for (let i = 0; i < 40; i++) {
    const rr = Math.sqrt(hashed(i, 7)) * 0.9;
    const th = hashed(i, 9) * TAU;
    seeds.push(
      oval(
        [
          libm.cos(th) * rr * R * 0.8,
          mouth + L * 0.06 + libm.sin(th) * rr * L * 0.11,
        ],
        R * 0.05,
        R * 0.035,
        6,
        th,
      ),
    );
  }
  els.push(many(seeds, b.seed.color, "seeds"));
  return {
    els: [group({ key: "fruit" }, els)],
    pts: [...body, ...flaps.flat()],
    anchors: {
      fruit: [R * 0.9, y0 + L * 0.3],
      rind: flaps[3]![6]!,
      pulp: [R * 0.5, mouth + L * 0.06],
      seeds: seeds[3]![0]!,
    },
  };
}

/**
 * A seed germinating on the soil, `g` from 0 to 3: its root down; its
 * two plump triangular seed leaves lifted out of the coat on a stout
 * green hypocotyl; between them the young stem, a small green globe,
 * its first areoles and spines.
 */
export function drawCactusEarly(b: PlantBuild, g: number): Whole {
  const sd = b.seed;
  // The frame: the seedling a few millimeters tall at 3, a little soil.
  const tall = Math.max(sd.length * 4, 0.6);
  const k = SIZE / (tall * 1.6);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const soilW = SIZE * 0.45;
  const depth = tall * 0.5 * k;
  const soil: Vec[] = [
    [-soilW, 0],
    [soilW, 0],
    [soilW, -depth],
    [-soilW, -depth],
  ];
  els.push(filled(soil, "#5f4631", { key: "soil" }));
  const L = sd.length * k;
  const W = sd.width * k;
  const green = tonesOf(b.stem.color);
  const root = smoothstep(clamp(g / 0.7));
  const lift = smoothstep(clamp((g - 0.7) / 0.9));
  const globe = smoothstep(clamp((g - 1.8) / 1.2));
  // The seed: on the soil, then left behind as the seed leaves rise.
  // The coat left on the soil beside the seedling as it rises.
  const seedAt: Vec = [lift * L * 1.6, W * 0.45];
  if (root > 0) {
    const len = depth * 0.85 * root;
    const r: Vec[] = through(
      [
        [0, W * 0.2],
        [L * 0.1, -len * 0.5],
        [-L * 0.05, -len],
      ],
      4,
    );
    els.push(
      stroked(r, "#e9dcc0", Math.max(W * 0.25, 0.02), { key: "radicle" }),
    );
    anchors["radicle"] = r.at(-1)!;
    pts.push(...r);
  }
  if (lift > 0) {
    const h = L * 1.6 * lift;
    const hyp: Vec[] = [
      [0, 0],
      [0, h],
    ];
    els.push(
      stroked(hyp, mix(b.stem.color, "#d8e8b0", 0.5), W * 0.9, {
        key: "hypocotyl",
      }),
    );
    anchors["hypocotyl"] = [W * 0.45, h * 0.4];
    const cot: Vec[][] = [];
    for (const s of [-1, 1]) {
      // Nearly triangular, plump, spreading.
      // Nearly triangular, plump, spreading upward in a V.
      const c = L * 1.5 * lift;
      cot.push(
        through(
          [
            [s * W * 0.15, h],
            [s * c * 0.35, h + c * 0.95],
            [s * c * 0.9, h + c * 0.8],
            [s * W * 0.45, h - c * 0.05],
          ],
          3,
          true,
        ),
      );
    }
    els.push(many(cot, green.lit, "cotyledons"));
    anchors["cotyledons"] = cot[1]![4]!;
    pts.push(...cot.flat(), ...hyp);
    if (globe > 0) {
      const r = L * 0.6 * globe;
      const c: Vec = [0, h + r * 0.75];
      const ball = oval(c, r, r * 0.95, 24);
      els.push(filled(ball, green.base, { key: "stem" }));
      const spines: Vec[][] = [];
      const areoles: Vec[][] = [];
      for (let i = 0; i < 9; i++) {
        const th = Math.PI * (0.05 + (0.9 * i) / 8);
        const p: Vec = [
          c[0] + libm.cos(th) * r * 0.85,
          c[1] + libm.sin(th) * r * 0.85,
        ];
        areoles.push(oval(p, r * 0.08, r * 0.08, 8));
        for (let j = 0; j < 5; j++) {
          const a = th + (j - 2) * 0.35;
          spines.push([
            p,
            [
              p[0] + libm.cos(a) * r * 0.45 * globe,
              p[1] + libm.sin(a) * r * 0.45 * globe,
            ],
          ]);
        }
      }
      els.push(many(areoles, "#efe8d2", "areoles"));
      els.push(
        path(
          spines.flatMap((s) => lined(s)),
          {
            key: "spines",
            fill: null,
            stroke: "#f2eee2",
            width: Math.max(0.008, r * 0.03),
            cap: "round",
          },
        ),
      );
      anchors["stem"] = [c[0] - r * 0.7, c[1] - r * 0.2];
      anchors["spines"] = spines[22]![1]!;
      pts.push(...ball, ...spines.flat());
    }
  }
  const seed = oval(seedAt, L * 0.5, W * 0.5, 16, 0.3);
  // Black and glossy: its shine shows it on a dark page too.
  els.push(
    group({ key: "seed" }, [
      filled(seed, sd.color),
      filled(
        oval(
          [seedAt[0] - L * 0.12, seedAt[1] + W * 0.15],
          L * 0.22,
          W * 0.12,
          10,
          0.3,
        ),
        toned(sd.color, 0.45),
      ),
    ]),
  );
  anchors["seed"] = seedAt;
  pts.push(...seed);
  els.push(
    filled(
      [
        [-soilW, 0],
        [soilW, 0],
        [soilW, -0.04],
        [-soilW, -0.04],
      ],
      "#8a6a4a",
      { key: "ground" },
    ),
  );
  const frame: Vec[] = [...soil, [-soilW, tall * k], [soilW, tall * k]];
  return {
    els: [group({ key: "seedling" }, els)],
    pts: [...pts, ...frame],
    anchors,
    ink: pts,
  };
}
