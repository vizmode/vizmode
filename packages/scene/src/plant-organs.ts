/**
 * Plant's organs as the whole plant shows them (plant.ts): a leaf laid
 * in the world and projected, a tulip's cup of tepals, a sunflower's
 * head, a pea's flower and pod, roots, a bulb. Each returns its
 * elements in the component's units, already on the page, and the
 * points it covers, so the plant can sort them far to near and measure
 * its box.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import * as P from "./path.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { Blade, Frame3, View } from "./plant-geom.ts";
import {
  DEG,
  TAU,
  about,
  band,
  bladeInWorld,
  bladeOutline,
  bladePath,
  halfWidth,
  hueMix,
  hashed,
  levelFrame,
  litness,
  lobeTips,
  palmateTips,
  shownBlade,
  untangled,
  nearOf,
  oval,
  pageOf,
  lined,
  through,
} from "./plant-geom.ts";
import type { Flower, Leaf, Root } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3, sub3 } from "./tube.ts";
import * as libm from "./libm.ts";

/** A drawn organ: its elements, the points it covers and how near it is. */
export interface Drawn {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly near: number;
  /** A root system's way for water: from well out along one root to its base. */
  readonly way?: readonly Vec[];
}

export const filled = (
  pts: readonly Vec[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(lined(pts, true), {
    fill,
    stroke: null,
    ...extra,
  });

export const stroked = (
  pts: readonly Vec[],
  color: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(lined(pts), {
    fill: null,
    stroke: color,
    width,
    cap: "round",
    join: "round",
    ...extra,
  });

/** A fill's tone for a surface lit by `lit` (-1 to 1). */
export function shadeOf(fill: string, lit: number): string {
  const t = tonesOf(fill);
  return lit > 0.45 ? t.lit : lit < -0.05 ? t.shade : t.base;
}

// ----- Leaves ------------------------------------------------------------------

/** A leaf's blade at a scale: its outline's measures times `k`. */
export function scaledBlade(b: Blade, k: number): Blade {
  return { ...b, length: b.length * k, width: b.width * k };
}

/** The veins of a blade in its own frame, as lines. */
export function veinLines(leaf: Leaf, b: Blade): Vec[][] {
  const L = b.length;
  const out: Vec[][] = [];
  if (leaf.venation === "parallel") {
    const n = Math.max(2, leaf.veins);
    for (let i = 1; i <= n; i++) {
      const c = (i / (n + 1)) * 0.92;
      for (const side of [1, -1]) {
        const line: Vec[] = [];
        for (let j = 0; j <= 20; j++) {
          const s = 0.02 + (0.96 * j) / 20;
          line.push([s * L, side * c * halfWidth(b, s)]);
        }
        out.push(line);
      }
    }
    return out;
  }
  if (b.margin === "palmate" && b.lobes > 0) {
    // Palmately veined: a vein from the base to each lobe's tip, bowed a
    // little, the middle one the midrib.
    for (const [x, y] of palmateTips(b).slice(1)) {
      for (const side of [1, -1]) {
        out.push(
          through(
            [
              [0, 0],
              [x * 0.48 - y * 0.04, side * (y * 0.48 + x * 0.04)],
              [x * 0.93, side * y * 0.93],
            ],
            5,
          ),
        );
      }
    }
    return out;
  }
  if (b.margin === "runcinate") {
    // Its teeth are narrow: the midrib alone shows.
    return out;
  }
  const tips = lobeTips(b);
  const n = tips.length > 0 ? tips.length : Math.max(2, leaf.veins);
  for (let i = 0; i < n; i++) {
    // Where each secondary vein leaves the midrib, and where it ends: in
    // a lobe's tip, or curving up toward the margin.
    const end = tips[i] ?? 0.14 + ((i + 0.8) / (n + 0.6)) * 0.8;
    const start =
      leaf.venation === "triple" && i === 0
        ? 0.005
        : Math.max(0.02, end - (tips.length > 0 ? 0.12 : 0.16));
    for (const side of [1, -1]) {
      const sw =
        halfWidth(b, end) *
        (tips.length > 0 ? 0.97 : 0.86) *
        // Short of the notches of deep teeth.
        (1 - (b.toothDepth ?? 0) * 0.8);
      const line: Vec[] = through(
        [
          [start * L, 0],
          [lerp(start, end, 0.45) * L, side * sw * 0.55],
          [end * L, side * sw],
        ],
        5,
      );
      out.push(line);
    }
  }
  return out;
}

/**
 * A leaf blade in the world: its frame at the blade's base, its
 * measures, curving down `droop` radians and folded `fold` off flat.
 */
export function drawBlade(
  w: View,
  f: Frame3,
  leaf: Leaf,
  b: Blade,
  droop: number,
  fold: number,
  key: string,
  color = leaf.color,
  veins = true,
  ground = 0,
  veinColor?: string,
): Drawn {
  // Bent and folded only as far as it can be seen as one shape, and
  // bent no further than to meet the ground: a blade pressed flat
  // where it bent below it would fold over on the page.
  const as = shownBlade(w.look, f, droop, fold);
  const lowest = (d: number): number => {
    const on = bladeInWorld(f, b.length, d, as.fold);
    let z = Infinity;
    for (let i = 0; i <= 12; i++) {
      z = Math.min(z, on.at((b.length * i) / 12, 0)[2]);
    }
    return z;
  };
  let bend = as.droop;
  if (Number.isFinite(ground) && lowest(bend) < ground) {
    let [lo, hi] = [0, bend];
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      [lo, hi] = lowest(mid) < ground ? [lo, mid] : [mid, hi];
    }
    bend = lo;
  }
  const bent = bladeInWorld(f, b.length, bend, as.fold);
  // A blade that hangs lower than the ground (at height `ground` in the
  // frame it is drawn in) lies on it.
  const on = {
    ...bent,
    at: (x: number, y: number): V3 => {
      const p = bent.at(x, y);
      return p[2] < ground ? [p[0], p[1], ground] : p;
    },
  };
  // Sampled as finely as the blade's size on the page shows: a small
  // one's outline needs fewer points than a large one's, and a toothed
  // margin a point either side of each tooth it can show.
  const shown = b.length * w.k;
  const toothed = b.margin === "serrate" ? b.teeth * 2 : 0;
  const n = Math.round(
    clamp(Math.max(shown * 60, Math.min(toothed, shown * 200)), 12, 40),
  );
  const outline = untangled(
    bladeOutline(b, n).map(([x, y]) => pageOf(w, on.at(x, y))),
  );
  const mid = on.normal(b.length * 0.45);
  // Which face shows: the upper toward the viewer, or the paler lower.
  const upper = dot3(mid, w.look.v) >= 0;
  const face = upper ? color : leaf.under === leaf.color ? color : leaf.under;
  const lit = litness(upper ? mid : scale3(mid, -1));
  const fill = shadeOf(face, lit);
  const els: Element[] = [
    path(bladePath(b, outline), { key: "lamina", fill, stroke: null }),
  ];
  // Veins only where the eye can find them: the midrib on a blade a
  // few pixels long, the secondaries on one of half a unit or more.
  const seen = b.length * w.k;
  if (veins && seen > 0.25) {
    // Veins that keep their green on a blade yellowed between them are
    // drawn in it, and broader, to be seen against it.
    const vein =
      veinColor === undefined
        ? toned(fill, upper ? 0.07 : 0.05, -0.004)
        : shadeOf(veinColor, lit);
    const wd =
      Math.max(0.003, b.width * w.k * 0.018) *
      (veinColor === undefined ? 1 : 1.6);
    const lines = veinLines(leaf, b).map((l) =>
      l.map(([x, y]) => pageOf(w, on.at(x, y))),
    );
    const midrib: Vec[] = Array.from({ length: 13 }, (_, i) =>
      pageOf(w, on.at((i / 12) * b.length * 0.97, 0)),
    );
    els.push(
      path(
        [
          ...lined(midrib),
          ...(leaf.venation === "parallel" ||
          seen < (veinColor === undefined ? 0.5 : 0.3)
            ? []
            : lines.flatMap((l) => lined(l))),
        ],
        {
          key: "veins",
          fill: null,
          stroke: vein,
          width: wd,
          cap: "round",
          join: "round",
        },
      ),
    );
    if (leaf.venation === "parallel" && seen >= 0.5) {
      els.push(
        path(
          lines.flatMap((l) => lined(l)),
          {
            fill: null,
            stroke: vein,
            width: wd * 0.6,
            cap: "round",
            opacity: 0.7,
          },
        ),
      );
    }
  }
  return {
    els: [group({ key }, els)],
    pts: outline,
    near: nearOf(w, on.at(b.length * 0.4, 0)),
  };
}

/** A leaflet's blade: an ovate, entire blade of its own measures. */
export function leafletBlade(leaf: Leaf, k: number): Blade {
  // A leaflet has the leaf's margin: a compound leaf's teeth are its
  // leaflets', `teeth` of them a side.
  const toothed = leaf.margin === "serrate";
  return {
    length: leaf.leaflet * k,
    width: leaf.leafletWidth * k,
    // Where the leaf ends in a leaflet of its own, its leaflets have the
    // leaf's shape.
    widest: leaf.terminal ? leaf.widest : 0.42,
    base: leaf.terminal ? leaf.base : "rounded",
    apex: leaf.terminal ? leaf.apex : toothed ? "acute" : "obtuse",
    margin: toothed ? "serrate" : "entire",
    teeth: toothed ? leaf.teeth : 0,
    ...(toothed && leaf.toothDepth > 0 ? { toothDepth: leaf.toothDepth } : {}),
    lobes: 0,
    sinus: 0,
    ears: 0,
  };
}

/** A stipule: a broad leafy ear clasping the stem at a pea's node. */
export function stipuleBlade(leaf: Leaf, k: number): Blade {
  return {
    length: leaf.stipules * k,
    width: leaf.stipules * k * 0.62,
    widest: 0.38,
    base: "auriculate",
    apex: "acute",
    margin: "serrate",
    teeth: 4,
    lobes: 0,
    sinus: 0,
    ears: 0.12,
  };
}

/**
 * A tendril on the page: from `from`, heading `a` radians, `length`
 * long, curling tighter toward its tip, as a free tendril coils.
 */
export function tendrilLine(
  from: Vec,
  a: number,
  length: number,
  curl: number,
  side: number,
): Vec[] {
  const n = 28;
  const out: Vec[] = [from];
  let [x, y] = from;
  let h = a;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    h += side * curl * t * t * (TAU / n) * 2.2;
    x += (length / n) * libm.cos(h);
    y += (length / n) * libm.sin(h);
    out.push([x, y]);
  }
  return out;
}

// ----- A cup of tepals ---------------------------------------------------------

/** One tepal's side profile: its angle from the axis at its base and tip, degrees. */
function tepalAngles(
  open: number,
  inner: boolean,
  spread = 0,
): readonly [number, number] {
  if (spread > 0) {
    // A flower that opens flat, its tips `spread` degrees off its axis.
    return [
      lerp(14, spread * 0.6, open),
      lerp(-10, spread, libm.pow(open, 1.2)),
    ];
  }
  // Closed, a goblet: out at the base, in at the tip. Open, spread.
  const base = lerp(14, 34, open) - (inner ? 3 : 0);
  const tip = lerp(-10, 52, libm.pow(open, 1.2)) - (inner ? 6 : 0);
  return [base, tip];
}

/** A tepal's or petal's outline in its own measures: obovate, rounded at the tip. */
export function tepalBlade(fl: Flower, k: number, inner: boolean): Blade {
  return {
    length: fl.length * k * (inner ? 0.97 : 1),
    width: fl.width * k * (inner ? 1.04 : 1),
    widest: 0.62,
    base: "cuneate",
    apex: inner ? "rounded" : "obtuse",
    margin: "entire",
    teeth: 0,
    lobes: 0,
    sinus: 0,
    ears: 0,
  };
}

interface TepalSurface {
  readonly at: (s: number, y: number) => V3;
  readonly normal: (s: number) => V3;
  readonly blade: Blade;
}

/**
 * A tepal of a cup in the world: its base on the receptacle at `o`, the
 * flower's axis `a`, its azimuth `psi` round it from `ref`. It runs out
 * along its meridian and wraps round the axis across its width, so a
 * closed cup is a goblet and an open one a star.
 */
function tepalSurface(
  o: V3,
  a: V3,
  ref: V3,
  psi: number,
  fl: Flower,
  k: number,
  open: number,
  inner: boolean,
  whorl = -1,
): TepalSurface {
  // A flat-opening flower's petals in whorls, each within the one
  // outside it a little shorter and more upright.
  const b0b = tepalBlade(fl, k, inner);
  const b =
    whorl > 0 ? { ...b0b, length: b0b.length * (1 - 0.08 * whorl) } : b0b;
  const [b0, b1] = tepalAngles(
    open,
    inner,
    whorl < 0 ? 0 : fl.spread - 8 * whorl,
  );
  const n = 16;
  const rz: [number, number][] = [[0.12 * fl.ovaryWidth * k, 0]];
  for (let i = 0; i < n; i++) {
    const beta = lerp(b0, b1, (i + 0.5) / n) * DEG;
    const [r, z] = rz[i]!;
    rz.push([
      r + (b.length / n) * libm.sin(beta),
      z + (b.length / n) * libm.cos(beta),
    ]);
  }
  const side = norm3(cross3(a, ref));
  const radial = (ang: number): V3 =>
    add3(scale3(ref, libm.cos(ang)), scale3(side, libm.sin(ang)));
  const at = (s: number, y: number): V3 => {
    const t = clamp(s) * n;
    const i = Math.min(n - 1, Math.floor(t));
    const f = t - i;
    const r = lerp(rz[i]![0], rz[i + 1]![0], f);
    const z = lerp(rz[i]![1], rz[i + 1]![1], f);
    // Wrapped round the axis on a circle no tighter than the tepal's
    // own cupping, centered so its midline lies at r.
    const rc = Math.max(r, 0.42 * b.width);
    const ang = psi + y / rc;
    const c = add3(o, add3(scale3(a, z), scale3(radial(psi), r - rc)));
    return add3(c, scale3(radial(ang), rc));
  };
  const normal = (s: number): V3 => {
    const d1 = sub3(at(Math.min(1, s + 0.02), 0), at(Math.max(0, s - 0.02), 0));
    const d2 = sub3(at(s, 0.1 * b.width), at(s, -0.1 * b.width));
    return norm3(cross3(d2, d1));
  };
  return { at, normal, blade: b };
}

/** The cup's frame: a direction square to its axis to measure azimuths from. */
export function refOf(a: V3): V3 {
  return norm3(cross3(a, Math.abs(a[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
}

/** A flower bud's green. */
const BUD = "#6f9a3c";

/**
 * A cup flower: tepals in two whorls of three round a pistil and its
 * stamens, its base at `o`, its axis `a`, open from 0 (a closed goblet)
 * to 1, drawn `k` units a centimeter of the flower's own.
 */
export function drawCup(
  w: View,
  o: V3,
  a: V3,
  fl: Flower,
  open: number,
  k: number,
  green = 0,
): Drawn {
  const axis = norm3(a);
  const ref = refOf(axis);
  const els: { near: number; els: Element[] }[] = [];
  const pts: Vec[] = [];
  const n = Math.max(3, fl.parts);
  const tint = (c: string) => (green > 0 ? hueMix(c, BUD, green) : c);
  // A flower that opens flat shows its sepals, outside its petals.
  const flat = fl.spread > 0;
  const sepals = flat ? fl.sepals : 0;
  // Petals stand in one ring of up to eight; more stand in rings inside
  // one another, each a little more upright (judged).
  const rings = Math.min(3, Math.ceil(n / 8));
  for (let i = 0; i < n + sepals; i++) {
    const sepal = i < sepals;
    const j = i - sepals;
    const inner = !flat && n === 6 && i % 2 === 1;
    const whorl = !flat ? -1 : sepal ? 0 : 1 + (j % rings);
    const psi = sepal
      ? (i / sepals) * TAU + 0.35 + Math.PI / sepals
      : (j / n) * TAU + 0.35;
    const t = tepalSurface(o, axis, ref, psi, fl, k, open, inner, whorl);
    const hw = (s: number) => halfWidth(t.blade, s);
    const steps = 18;
    const left: Vec[] = [];
    const right: Vec[] = [];
    for (let j = 0; j <= steps; j++) {
      const s = j / steps;
      left.push(pageOf(w, t.at(s, -hw(s))));
      right.push(pageOf(w, t.at(s, hw(s))));
    }
    const outline = [...left, ...right.reverse()];
    const nm = t.normal(0.55);
    // The tepal's outside faces away from the axis.
    const outward =
      dot3(
        nm,
        sub3(
          t.at(0.55, 0),
          add3(o, scale3(axis, dot3(sub3(t.at(0.55, 0), o), axis))),
        ),
      ) > 0;
    const outsideN = outward ? nm : scale3(nm, -1);
    const seesOutside = dot3(outsideN, w.look.v) > 0;
    const faceN = seesOutside ? outsideN : scale3(outsideN, -1);
    const base = seesOutside ? (sepal ? fl.sepalColor : fl.color) : fl.inner;
    const lit = litness(faceN) * 0.8;
    // A bud is green, its color flushing down from its tip as it opens.
    const fill = shadeOf(green > 0 ? BUD : base, lit);
    const parts: Element[] = [
      filled(outline, fill, {
        key: flat
          ? sepal
            ? "sepal"
            : "petal"
          : inner
            ? "innerTepal"
            : "outerTepal",
      }),
    ];
    if (green > 0 && green < 1) {
      const from = Math.round(green * steps);
      parts.push(
        filled(
          [...left.slice(from), ...right.slice(0, steps + 1 - from)],
          shadeOf(base, lit),
        ),
      );
    }
    // A blotch at the base inside, and a lighter midline outside.
    if (!seesOutside && fl.blotch !== fl.inner) {
      const bl: Vec[] = [];
      const br: Vec[] = [];
      for (let j = 0; j <= 6; j++) {
        const s = (j / 6) * 0.22;
        bl.push(pageOf(w, t.at(s, -hw(s) * 0.92)));
        br.push(pageOf(w, t.at(s, hw(s) * 0.92)));
      }
      parts.push(
        filled([...bl, ...br.reverse()], tint(fl.blotch), { key: "blotch" }),
      );
    } else if (seesOutside) {
      const ml: Vec[] = Array.from({ length: 10 }, (_, j) =>
        pageOf(w, t.at(0.05 + (j / 9) * 0.85, 0)),
      );
      parts.push(
        stroked(ml, toned(fill, 0.06), fl.width * k * w.k * 0.06, {
          opacity: 0.6,
        }),
      );
    }
    els.push({
      near: nearOf(w, t.at(0.5, 0)),
      els: [group({ key: `tepal${i}` }, parts)],
    });
    pts.push(...outline);
  }
  // The pistil and stamens, at the axis: shown between the far tepals and the near.
  const mid: Element[] = [];
  const top = add3(o, scale3(axis, fl.ovary * k));
  const ow = fl.ovaryWidth * k;
  const ovary = [
    pageOf(w, add3(o, scale3(ref, ow * 0.4))),
    pageOf(w, add3(top, scale3(ref, ow * 0.5))),
    pageOf(w, add3(top, scale3(ref, -ow * 0.5))),
    pageOf(w, add3(o, scale3(ref, -ow * 0.4))),
  ];
  const stamens: Element[] = [];
  for (let i = 0; i < fl.stamens; i++) {
    const psi = (i / fl.stamens) * TAU + 0.35;
    const side = norm3(cross3(axis, ref));
    const rad = add3(scale3(ref, libm.cos(psi)), scale3(side, libm.sin(psi)));
    const lean = lerp(6, 16, open) * DEG;
    const dir = add3(scale3(axis, libm.cos(lean)), scale3(rad, libm.sin(lean)));
    const f0 = add3(o, scale3(rad, ow * 0.55));
    const f1 = add3(f0, scale3(dir, fl.filament * k));
    const a1 = add3(f1, scale3(dir, fl.anther * k));
    // Past the petals of a flower opened flat, the stamens bound it too.
    if (flat) {
      const r = fl.anther * k * w.k * 0.14;
      const [x, y] = pageOf(w, a1);
      pts.push([x - r, y - r], [x + r, y + r]);
    }
    stamens.push(
      group({ key: `stamen${i}` }, [
        stroked(
          [pageOf(w, f0), pageOf(w, f1)],
          toned(fl.pistilColor, 0.05),
          fl.anther * k * w.k * 0.12,
          { key: "filament" },
        ),
        stroked(
          [pageOf(w, f1), pageOf(w, a1)],
          fl.antherColor,
          fl.anther * k * w.k * 0.28,
          { key: "anther" },
        ),
      ]),
    );
  }
  mid.push(group({ key: "stamens" }, stamens));
  const lobes: Element[] = [];
  for (let i = 0; i < 3; i++) {
    const psi = (i / 3) * TAU;
    const side = norm3(cross3(axis, ref));
    const rad = add3(scale3(ref, libm.cos(psi)), scale3(side, libm.sin(psi)));
    const c = add3(top, scale3(rad, ow * 0.3));
    const pc = pageOf(w, c);
    lobes.push(
      filled(
        oval(
          pc,
          fl.stigma * k * 0.5 * w.k,
          fl.stigma * k * 0.28 * w.k,
          10,
          libm.atan2(pc[1] - pageOf(w, top)[1], pc[0] - pageOf(w, top)[0]),
        ),
        fl.stigmaColor,
      ),
    );
  }
  mid.push(
    group({ key: "pistil" }, [
      filled(ovary, fl.pistilColor, { key: "ovary" }),
      group({ key: "stigma" }, lobes),
    ]),
  );
  els.push({
    near: nearOf(w, add3(o, scale3(axis, fl.ovary * k * 0.5))),
    els: mid,
  });
  els.sort((p, q) => p.near - q.near);
  return {
    els: els.flatMap((e) => e.els),
    pts,
    near: nearOf(w, o),
  };
}

// ----- Roots and bulbs ------------------------------------------------------------

/**
 * The soil cut away to show roots: a loam, opaque, so it reads the
 * same in either theme and roots pale or brown both show on it.
 */
export const SOIL = "#5f4631";

/**
 * A root system on the page below `base`, in units; `spreading`, a
 * grown tree's, its roots run out wide under the ground rather than
 * down.
 */
export function drawRoots(
  w: View,
  base: Vec,
  root: Root,
  grownBy: number,
  stem: number,
  spreading = false,
): Drawn {
  const k = w.k;
  const depth = root.depth * k * grownBy;
  const spread = root.spread * k * grownBy;
  const color = root.color;
  const els: Element[] = [];
  const pts: Vec[] = [base];
  const lines: { line: Vec[]; w0: number; w1: number }[] = [];
  let way: Vec[] = [];
  const meander = (
    from: Vec,
    a: number,
    len: number,
    wav: number,
    seed: number,
  ): Vec[] => {
    const out: Vec[] = [from];
    let [x, y] = from;
    let h = a;
    const n = 14;
    for (let i = 0; i < n; i++) {
      h += (hashed(i, seed) - 0.5) * wav;
      // Roots turn down as they go.
      h = lerp(h, -Math.PI / 2, 0.06);
      x += (len / n) * libm.cos(h);
      y += (len / n) * libm.sin(h);
      out.push([x, y]);
    }
    return out;
  };
  if (spreading) {
    // A few great laterals from the flare of the trunk, running out
    // just under the ground as far as the crown spreads and sagging
    // deeper as they go, sinkers dropping from them; the taproot of
    // its youth stays short.
    const n = 10;
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const f = Math.floor(i / 2) / (n / 2 - 1);
      const len =
        (spread / 2) * (0.5 + 0.5 * (1 - f)) * (0.85 + 0.15 * hashed(i, 3));
      const drop = depth * (0.1 + 0.45 * f);
      const line: Vec[] = [];
      for (let j = 0; j <= 16; j++) {
        const t = j / 16;
        line.push([
          base[0] + side * (stem * k * 0.4 + len * t),
          base[1] - drop * Math.sqrt(t) - depth * 0.04 * libm.sin(t * 9 + i),
        ]);
      }
      lines.push({
        line,
        w0: stem * k * 0.3 * (1 - f * 0.5),
        w1: stem * k * 0.015,
      });
      for (let j = 0; j < 3; j++) {
        const p = line[3 + j * 4 + (i % 3)]!;
        const sink = meander(
          p,
          -Math.PI / 2 + side * 0.25,
          Math.max(depth - drop, depth * 0.2) * (0.5 + 0.4 * hashed(i, j + 20)),
          0.4,
          70 + i * 3 + j,
        );
        lines.push({ line: sink, w0: stem * k * 0.06, w1: stem * k * 0.01 });
      }
      if (i === 4) {
        way = line.slice(0, 12);
      }
    }
    lines.push({
      line: meander(base, -Math.PI / 2, depth * 0.6, 0.3, 2),
      w0: stem * k * 0.45,
      w1: stem * k * 0.04,
    });
  } else if (root.type === "taproot") {
    const tap = meander(base, -Math.PI / 2, depth, 0.35, 1);
    lines.push({ line: tap, w0: stem * k * 0.9, w1: stem * k * 0.08 });
    const laterals = 9;
    for (let i = 0; i < laterals; i++) {
      const t = 0.08 + (i / laterals) * 0.75;
      const at = tap[Math.round(t * (tap.length - 1))]!;
      const side = i % 2 === 0 ? 1 : -1;
      const len = (spread / 2) * (1 - t * 0.55) * (0.7 + 0.5 * hashed(i, 3));
      const a =
        side > 0
          ? -0.35 - 0.3 * hashed(i, 5)
          : -Math.PI + 0.35 + 0.3 * hashed(i, 5);
      const lat = meander(at, a, len, 0.5, 10 + i);
      lines.push({
        line: lat,
        w0: stem * k * 0.32 * (1 - t * 0.6),
        w1: stem * k * 0.03,
      });
      for (let j = 0; j < 3; j++) {
        const u = 0.3 + j * 0.22;
        const p = lat[Math.round(u * (lat.length - 1))]!;
        const sub = meander(
          p,
          a + side * 0.5 - 0.4,
          len * 0.35,
          0.7,
          40 + i * 3 + j,
        );
        lines.push({ line: sub, w0: stem * k * 0.08, w1: stem * k * 0.015 });
      }
      if (i === 2) {
        way = [...tap.slice(0, tap.indexOf(at)), ...lat.slice(0, 9)];
      }
    }
  } else {
    // Fibrous: many slender roots of one rank from the stem's base or
    // a bulb's basal plate, spreading and turning down.
    const n = root.type === "bulb" ? 14 : 18;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const a = -Math.PI / 2 + (f - 0.5) * 2.4;
      const len =
        depth * (0.55 + 0.45 * hashed(i, 7)) * (1 - Math.abs(f - 0.5) * 0.6);
      const line = meander(
        [base[0] + (f - 0.5) * stem * k * 2, base[1]],
        a,
        len,
        0.45,
        60 + i,
      );
      lines.push({
        line,
        w0: stem * k * (root.type === "bulb" ? 0.12 : 0.22),
        w1: stem * k * 0.03,
      });
      for (let j = 0; j < 2; j++) {
        const p = line[Math.round((0.35 + j * 0.3) * (line.length - 1))]!;
        const sub = meander(
          p,
          a + (j === 0 ? 0.7 : -0.7),
          len * 0.3,
          0.8,
          90 + i * 2 + j,
        );
        lines.push({ line: sub, w0: stem * k * 0.05, w1: stem * k * 0.012 });
      }
      if (i === n - 5) {
        way = line.slice(0, 10);
      }
    }
  }
  const tones = tonesOf(color);
  // A root that tapers visibly is a band; one no wider than a hairline
  // at story size is a line that hairline wide, or it reads as nothing.
  const HAIRLINE = 0.012;
  const thick = lines.filter((l) => l.w0 > HAIRLINE * 1.5);
  const fine = lines.filter((l) => l.w0 <= HAIRLINE * 1.5);
  const shapes = thick.map(({ line, w0, w1 }) =>
    band(line, w0, Math.max(w1, HAIRLINE * 0.4)),
  );
  els.push(
    group({ key: "roots" }, [
      path(
        shapes.flatMap((s) => lined(s, true)),
        { fill: tones.base, stroke: null },
      ),
      path(
        fine.flatMap((l) => lined(l.line)),
        { fill: null, stroke: tones.base, width: HAIRLINE, cap: "round" },
      ),
    ]),
  );
  if (root.nodules) {
    // Each a round dot: a stroke as long as it is wide, its caps round.
    const dots: P.Subpath[] = [];
    lines.slice(1, 12).forEach(({ line }, i) => {
      for (let j = 0; j < 3; j++) {
        const p =
          line[
            Math.round(
              (0.25 + j * 0.25 + 0.05 * hashed(i, j)) * (line.length - 1),
            )
          ]!;
        dots.push(...P.polyline([p, [p[0] + stem * k * 0.04, p[1]]]));
      }
    });
    els.push(
      path(dots, {
        key: "nodules",
        fill: null,
        stroke: "#d9a7a0",
        width: Math.max(stem * k * 0.3, 0.02),
        cap: "round",
      }),
    );
  }
  for (const s of shapes) {
    pts.push(...s);
  }
  for (const l of fine) {
    pts.push(...l.line);
  }
  return { els, pts, near: 0, way: way.reverse() };
}

/**
 * A bulb on the page: its center `c`, its diameter in units: scales
 * wrapped in a papery tunic, a basal plate below, the shoot's base at
 * its neck.
 */
export function drawBulb(c: Vec, d: number, root: Root): Drawn {
  const h = d * 1.05;
  const outline: Vec[] = through(
    [
      [c[0], c[1] + h * 0.62],
      [c[0] + d * 0.18, c[1] + h * 0.4],
      [c[0] + d * 0.5, c[1] - h * 0.02],
      [c[0] + d * 0.36, c[1] - h * 0.36],
      [c[0], c[1] - h * 0.42],
      [c[0] - d * 0.36, c[1] - h * 0.36],
      [c[0] - d * 0.5, c[1] - h * 0.02],
      [c[0] - d * 0.18, c[1] + h * 0.4],
    ],
    5,
    true,
  );
  const t = tonesOf(root.tunic);
  const lit: Vec[] = through(
    [
      [c[0] - d * 0.05, c[1] + h * 0.5],
      [c[0] - d * 0.32, c[1] + h * 0.05],
      [c[0] - d * 0.3, c[1] - h * 0.25],
      [c[0] - d * 0.12, c[1] - h * 0.1],
      [c[0] - d * 0.08, c[1] + h * 0.3],
    ],
    4,
    true,
  );
  const plate = oval([c[0], c[1] - h * 0.4], d * 0.3, h * 0.07, 14);
  const lines: Vec[][] = [-0.22, 0, 0.22].map((x) =>
    through(
      [
        [c[0] + x * d * 0.4, c[1] + h * 0.55],
        [c[0] + x * d * 1.6, c[1] + h * 0.05],
        [c[0] + x * d * 1.1, c[1] - h * 0.35],
      ],
      5,
    ),
  );
  return {
    els: [
      group({ key: "bulb" }, [
        filled(outline, t.base, { key: "tunic" }),
        filled(lit, t.lit, { opacity: 0.55 }),
        path(
          lines.flatMap((l) => lined(l)),
          {
            fill: null,
            stroke: t.shade,
            width: d * 0.02,
            cap: "round",
            opacity: 0.8,
          },
        ),
        filled(plate, toned(root.color, -0.08), { key: "basalPlate" }),
      ]),
    ],
    pts: outline,
    near: 0,
  };
}

/** The frame a leaf's blade starts in, from where its petiole ends, heading `d`. */
export const bladeFrame = (o: V3, d: V3, roll: number): Frame3 => {
  const f = levelFrame(o, d);
  return roll === 0
    ? f
    : {
        ...f,
        across: norm3(about(f.across, f.along, roll)),
        out: norm3(about(f.out, f.along, roll)),
      };
};

export { smoothstep };
