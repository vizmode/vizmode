/**
 * A rooted aquatic with floating leaves (plant.ts, `form: "aquatic"`),
 * a water lily's kind: a rhizome creeping in the mud under water as
 * deep as the plant's `size`, its leaves rising on long stalks to float
 * flat on the surface, its flowers opening on the water, its fruit
 * drawn back under it to ripen.
 *
 * A perennial, it grows each year from its rhizome: `grow` takes it
 * from the rhizome resting in the mud (0) through its leaves rising
 * rolled toward the light (1) and reaching the surface (2), the pads
 * spread (3), a bud rising (4), the flower open (5), and its stalk
 * coiling to draw the fruit under (6). Its flowers close at night.
 *
 * Up close, `organ: "leaf"` shows a pad from above, its veins and the
 * slit to its stalk; cut, a floating leaf's stomata are in its upper
 * face, its spongy mesophyll a few cells round large air chambers
 * held open by star-shaped sclereids; `organ: "petiole"` cuts its
 * stalk across, through the air canals that carry air down to the
 * rhizome.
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
  lookAt,
  nearOf,
  oval,
  pageOf,
  TAU,
  through,
  viewOf,
} from "./plant-geom.ts";
import type { Drawn } from "./plant-organs.ts";
import { drawCup, filled, SOIL, stroked } from "./plant-organs.ts";
import { cell, many, PHLOEM, WALL, walls, XYLEM } from "./plant-sections.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** Water, drawn clear over what is under it. */
export const WATER = "#5aa6d6";
const MUD = "#4a3a2c";

/** How far its stalk draws a fruit under the surface to ripen, cm (BSBI Fermanagh Flora). */
const DRAWN_UNDER = 30;

/** A leaf's place: where its stalk leaves the rhizome, and its pad floats. */
interface PadSlot {
  readonly i: number;
  /** Its azimuth round the rhizome's tip, radians. */
  readonly az: number;
  /** From the tip to the pad's middle, level, cm. */
  readonly reach: number;
  /** Its size's share of the grown leaf's. */
  readonly size: number;
  /** How far it has risen toward the surface (0 to 1), and spread on it. */
  readonly rise: number;
  readonly spread: number;
}

/** A flower's place, and how far along it is. */
interface BloomSlot {
  readonly i: number;
  readonly az: number;
  readonly reach: number;
  /** Rising as a bud (0 to 1), open, and drawn under as fruit. */
  readonly rise: number;
  readonly open: number;
  readonly fruit: number;
}

/** The stalks' color, between the rhizome's and the leaves'. */
function stalkColor(b: PlantBuild): string {
  return mix(b.stem.color, b.leaf.color, 0.5);
}

/** An aquatic's build with its flowers' stalk for its stem, for its organs up close: its stem is its rhizome. */
export function stalked(b: PlantBuild): PlantBuild {
  return {
    ...b,
    stem: { ...b.stem, width: b.leaf.wing, color: stalkColor(b) },
  };
}

/** The rhizome: from its old end to its growing tip, in the mud. */
function rhizomeOf(b: PlantBuild): { from: V3; tip: V3; r: number } {
  const r = b.stem.width / 2;
  const len = Math.max(b.stem.width * 7, b.size * 0.35);
  return {
    from: [-len * 0.75, 0, -r * 0.45],
    tip: [len * 0.25, 0, -r * 0.45],
    r,
  };
}

/** The leaves' places at stage `g`: one after another from the tip, rising and spreading. */
function padsOf(b: PlantBuild, g: number): PadSlot[] {
  const n = Math.max(1, b.stem.nodes);
  const out: PadSlot[] = [];
  for (let i = 0; i < n; i++) {
    const born = 0.35 + (i / n) * 2.2;
    const rise = smoothstep(clamp((g - born) / 0.9));
    if (rise <= 0) {
      continue;
    }
    const spread = smoothstep(clamp((g - born - 0.9) / 0.7));
    const h = hashed(i * 7 + 3);
    out.push({
      i,
      az: i * 137.5 * DEG + 0.6,
      reach: b.size * (0.22 + 0.4 * h) + b.leaf.length * 0.6,
      size: 1 - 0.25 * h,
      rise,
      spread,
    });
  }
  return out;
}

/** The flowers' places at stage `g`. */
function bloomsOf(b: PlantBuild, g: number, open: number): BloomSlot[] {
  const out: BloomSlot[] = [];
  const n = Math.max(1, b.flower.count);
  for (let i = 0; i < n; i++) {
    const at = 3.6 + i * 0.25;
    const rise = smoothstep(clamp((g - at) / 0.8));
    if (rise <= 0) {
      continue;
    }
    out.push({
      i,
      az: i * 137.5 * DEG + 2.4,
      reach: b.size * 0.12 + b.flower.width * 1.5 + i * b.flower.width * 2,
      rise,
      open: smoothstep(clamp((g - at - 0.9) / 0.5)) * open,
      fruit: smoothstep(clamp(g - 5 - i * 0.1)),
    });
  }
  return out;
}

/**
 * How far the leaves spread toward and away from the viewer, of how
 * far they spread across: the plant laid out across the view, so the
 * pond's floor and surface stay shallow bands.
 */
const DEPTH = 0.5;

/** A point on the water, `reach` out from the tip at azimuth `az`, at height `z`. */
function out(tip: V3, az: number, reach: number, z: number): V3 {
  return [
    tip[0] + libm.cos(az) * reach,
    tip[1] + libm.sin(az) * reach * DEPTH,
    z,
  ];
}

/** A stalk from the rhizome up through the water to `top`: rising steeply, slack, then bending to lie under it. */
function stalkTo(from: V3, top: V3, slack: number): V3[] {
  const dz = top[2] - from[2];
  const p1: V3 = [from[0], from[1], from[2] + dz * 0.45];
  const p2: V3 = [
    lerp(from[0], top[0], 0.9),
    lerp(from[1], top[1], 0.9),
    top[2] - dz * (0.25 + slack),
  ];
  return Array.from({ length: 13 }, (_, j) => {
    const t = j / 12;
    const u = 1 - t;
    return add3(
      add3(scale3(from, u * u * u), scale3(p1, 3 * u * u * t)),
      add3(scale3(p2, 3 * u * t * t), scale3(top, t * t * t)),
    );
  });
}

/**
 * The slit from a floating leaf's middle to its margin, the angle
 * between its lobes' edges, degrees: judged from the gap between a
 * white water lily's lobe tips, 25 to 131 mm on blades 180 to 340 mm
 * across (Muntendam et al. 1996).
 */
const SLIT = 16;

/** A floating leaf's outline in its own plane: round, the slit from its middle to its margin along -x. */
function padOutline(length: number, width: number): Vec[] {
  const pts: Vec[] = [[0, 0]];
  const half = (SLIT / 2) * DEG;
  const n = 28;
  for (let j = 0; j <= n; j++) {
    const a = half + (j / n) * (TAU - 2 * half);
    pts.push([(libm.cos(a) * length) / 2, (libm.sin(a) * width) / 2]);
  }
  return pts;
}

/** A pad on the water: its outline in the world, its slit toward `toward` (radians). */
function padOnWater(b: PlantBuild, c: V3, toward: number, k: number): V3[] {
  const leaf = b.leaf;
  const [ca, sa] = [libm.cos(toward), libm.sin(toward)];
  return padOutline(leaf.length * k, leaf.width * k).map(([x, y]): V3 => [
    c[0] + x * ca - y * sa,
    c[1] + x * sa + y * ca,
    c[2],
  ]);
}

/** The pond's measures, cm: half its width, half its depth front to back, and the mud's depth. */
export interface PondSize {
  readonly x: number;
  readonly y: number;
  readonly mud: number;
}

/** A block of the pond seen from in front and above: its front face and its top, as one outline. */
export function block(w: View, s: PondSize, z0: number, z1: number): Vec[] {
  return (
    [
      [-s.x, -s.y, z0],
      [s.x, -s.y, z0],
      [s.x, -s.y, z1],
      [s.x, s.y, z1],
      [-s.x, s.y, z1],
      [-s.x, -s.y, z1],
    ] as V3[]
  ).map((p) => pageOf(w, p));
}

/** The pond's top, at height `z`. */
export function top(w: View, s: PondSize, z: number): Vec[] {
  return (
    [
      [-s.x, -s.y, z],
      [s.x, -s.y, z],
      [s.x, s.y, z],
      [-s.x, s.y, z],
    ] as V3[]
  ).map((p) => pageOf(w, p));
}

/** The mud, a block under the water, cut away in front where it holds roots. */
function drawMud(w: View, s: PondSize): Drawn {
  const out = block(w, s, -s.mud, 0);
  const face = mix(MUD, SOIL, 0.5);
  return {
    els: [
      filled(out, face, { key: "mud" }),
      filled(top(w, s, 0), mix(face, "#6e5640", 0.5)),
    ],
    pts: out,
    near: 0,
  };
}

/** The water over the mud, clear: its front face, and its surface, on which the leaves float. */
function drawWater(w: View, b: PlantBuild, s: PondSize): Drawn {
  const out = block(w, s, 0, b.size);
  const surface = top(w, s, b.size);
  return {
    els: [
      filled(out, WATER, { key: "water", opacity: 0.12 }),
      filled(surface, toned(WATER, 0.1), {
        key: "waterSurface",
        opacity: 0.14,
      }),
      stroked(
        [surface[0]!, surface[1]!],
        toned(WATER, 0.1),
        b.size * w.k * 0.004,
        { opacity: 0.8 },
      ),
    ],
    pts: out,
    near: 0,
  };
}

/** The rhizome in the mud: a stout stem, ringed with the scars of old stalks, roots along its underside. */
function drawRhizome(w: View, b: PlantBuild, roots: number): Drawn {
  const { from, tip, r } = rhizomeOf(b);
  const a = pageOf(w, from);
  const z = pageOf(w, tip);
  const R = r * w.k;
  const body: Vec[] = [
    [a[0], a[1] + R * 0.9],
    [z[0] - R * 0.3, z[1] + R],
    [z[0] + R * 0.8, z[1] + R * 0.4],
    [z[0] + R * 0.8, z[1] - R * 0.4],
    [z[0] - R * 0.3, z[1] - R],
    [a[0], a[1] - R * 0.9],
    [a[0] - R * 0.4, a[1]],
  ];
  const t = tonesOf(b.stem.color);
  const els: Element[] = [];
  const pts: Vec[] = [...body];
  if (roots > 0) {
    // Roots along its whole length, down into the mud.
    const lines: Vec[][] = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const x = lerp(a[0] + R, z[0], (i + 0.5) / n);
      const len = b.root.depth * w.k * roots * (0.6 + 0.4 * hashed(i + 11));
      const sway = (hashed(i + 5) - 0.5) * len * 0.6;
      const line = through(
        [
          [x, a[1] - R * 0.7],
          [x + sway * 0.4, a[1] - R - len * 0.5],
          [x + sway, a[1] - R - len],
        ],
        6,
      );
      lines.push(line);
      pts.push(line.at(-1)!);
    }
    els.push(
      group({ key: "roots" }, [
        ...lines.map((l) => stroked(l, b.root.color, R * 0.12)),
      ]),
    );
  }
  els.push(filled(body, b.stem.color, { key: "rhizome" }));
  const scars: Vec[][] = [];
  for (let i = 1; i < 8; i++) {
    const x = lerp(a[0], z[0], i / 8);
    scars.push([
      [x, a[1] + R * 0.85],
      [x + R * 0.15, a[1]],
      [x, a[1] - R * 0.85],
    ]);
  }
  els.push(
    group(
      { key: "scars" },
      scars.map((s) => stroked(s, t.shade, R * 0.08)),
    ),
  );
  return { els, pts, near: 0 };
}

/** A leaf rising rolled, or floating spread: its stalk and its pad. */
function drawPad(
  w: View,
  b: PlantBuild,
  p: PadSlot,
): Drawn & { under: Element[] } {
  const { tip } = rhizomeOf(b);
  const D = b.size;
  const base = add3(tip, [libm.cos(p.az) * 0.5, libm.sin(p.az) * 0.5, 0]);
  const c = out(
    tip,
    p.az,
    p.reach * lerp(0.35, 1, p.rise),
    lerp(D * 0.08, D, p.rise),
  );
  const k = p.size * lerp(0.35, 1, p.spread);
  const stalk = stalkTo(base, c, 0.15 * p.rise).map((q) => pageOf(w, q));
  const under: Element[] = [
    stroked(stalk, stalkColor(b), b.leaf.wing * w.k, { key: "petiole" }),
  ];
  const pts: Vec[] = [...stalk];
  const els: Element[] = [];
  if (p.rise < 1 || p.spread <= 0) {
    // Still under the water: the young blade rolled in from its two
    // edges, reddish, rising to the light.
    const top = stalk.at(-1)!;
    const len = b.leaf.length * k * w.k * 0.6;
    const roll: Vec[] = oval(
      [top[0], top[1] + len * 0.45],
      len * 0.12,
      len * 0.5,
      12,
    );
    under.push(
      filled(roll, mix(b.leaf.color, b.leaf.under, 0.6), { key: "rolledLeaf" }),
    );
    pts.push(...roll);
  } else {
    const rim = padOnWater(b, c, p.az + Math.PI, k).map((q) => pageOf(w, q));
    // A thin rim of its underside where it lifts at the margin.
    els.push(
      filled(
        rim.map(([x, y]) => [x, y - b.leaf.length * k * w.k * 0.012] as Vec),
        b.leaf.under,
        { key: "underside" },
      ),
    );
    els.push(filled(rim, b.leaf.color, { key: "blade" }));
    pts.push(...rim);
  }
  return {
    els: [group({ key: `pad${p.i}` }, els)],
    under: [group({ key: `stalk${p.i}` }, under)],
    pts,
    near: nearOf(w, c),
  };
}

/** A flower on the water, or its fruit drawn under on a coiling stalk. */
function drawBloom(
  w: View,
  b: PlantBuild,
  f: BloomSlot,
): Drawn & { under: Element[] } {
  const { tip } = rhizomeOf(b);
  const D = b.size;
  const base = add3(tip, [libm.cos(f.az) * 0.5, libm.sin(f.az) * 0.5, 0]);
  const sunk = Math.min(DRAWN_UNDER, D * 0.4) * f.fruit;
  const c = out(tip, f.az, f.reach, lerp(D * 0.1, D, f.rise) - sunk);
  const stalk = stalkTo(base, c, 0).map((q) => pageOf(w, q));
  const color = stalkColor(b);
  const width = b.leaf.wing * w.k;
  const under: Element[] = [stroked(stalk, color, width, { key: "peduncle" })];
  const pts: Vec[] = [...stalk];
  const els: Element[] = [];
  if (f.fruit > 0) {
    // The stalk coils as it draws the fruit down.
    const top = stalk.at(-1)!;
    const coil: Vec[] = [];
    const turns = 3 * f.fruit;
    const r = b.flower.ovaryWidth * w.k * 0.6;
    for (let j = 0; j <= 30; j++) {
      const t = j / 30;
      const a = t * turns * TAU;
      coil.push([
        top[0] + libm.sin(a) * r,
        top[1] - (1 - t) * sunk * w.k * 0.5 - libm.cos(a) * r * 0.3,
      ]);
    }
    under.push(stroked(coil, color, width, { key: "coil" }));
    const fr = b.fruit;
    const body = oval(
      [top[0], top[1] + fr.length * w.k * 0.4],
      (fr.width * w.k) / 2,
      (fr.length * w.k) / 2,
      16,
    );
    under.push(filled(body, fr.color, { key: "fruit" }));
    pts.push(...body);
  }
  if (f.fruit < 1) {
    const open = f.open * (1 - f.fruit);
    const d = drawCup(
      w,
      c,
      [0, 0, 1],
      b.flower,
      open,
      lerp(0.45, 1, f.rise),
      1 - smoothstep(clamp(f.rise * 1.4 - 0.4)),
    );
    const shown =
      f.fruit > 0 ? [group({ opacity: 1 - f.fruit }, d.els)] : d.els;
    els.push(...shown);
    pts.push(...d.pts);
  }
  return {
    els: els.length > 0 ? [group({ key: `flower${f.i}` }, els)] : [],
    under: [group({ key: `bloomStalk${f.i}` }, under)],
    pts,
    near: nearOf(w, c),
  };
}

/** The pond's measures: room for every pad, flower and the rhizome, and the mud for its roots. */
function pondOf(b: PlantBuild, roots: boolean): PondSize {
  const { from } = rhizomeOf(b);
  let x = Math.abs(from[0]) + b.stem.width;
  let y = b.stem.width * 3;
  const reach = [
    ...padsOf(b, 6).map((p) => [p.az, p.reach + b.leaf.length * 0.55]),
    ...bloomsOf(b, 6, 1).map((f) => [f.az, f.reach + b.flower.length * 1.2]),
  ];
  for (const [az, r] of reach) {
    x = Math.max(x, Math.abs(libm.cos(az!)) * r!);
    y = Math.max(y, Math.abs(libm.sin(az!)) * r! * DEPTH + b.leaf.width * 0.5);
  }
  return {
    x: x * 1.08,
    y: y * 1.08,
    mud: roots ? b.root.depth * 1.15 + b.stem.width : b.stem.width * 2.2,
  };
}

export function drawAquatic(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
): Whole {
  const w = viewOf(b);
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
  const pond = pondOf(b, roots);
  const mud = keep("mud", { b, pond }, (q) => drawMud(viewOf(q.b), q.pond));
  const water = keep("water", { b, pond }, (q) =>
    drawWater(viewOf(q.b), q.b, q.pond),
  );
  const rootsGrown = roots ? smoothstep(clamp(g / 2)) : 0;
  const rhizome = keep("rhizome", { b, roots: rootsGrown }, (q) =>
    drawRhizome(viewOf(q.b), q.b, q.roots),
  );
  // Under the water: the stalks, the rolled leaves, the fruit; on it,
  // the pads and flowers, farthest first.
  const under: Element[] = [];
  const on: { near: number; els: Element[] }[] = [];
  for (const p of padsOf(b, g)) {
    const d = ctx === undefined ? drawPad(w, b, p) : null;
    if (d !== null) {
      pts.push(...d.pts);
      under.push(...d.under);
      on.push({ near: d.near, els: d.els });
    } else {
      under.push(
        ...keep(`stalk${p.i}`, { b, p }, (q) => {
          const r = drawPad(viewOf(q.b), q.b, q.p);
          return { els: r.under, pts: r.pts, near: r.near };
        }),
      );
      const near = nearOf(w, out(rhizomeOf(b).tip, p.az, p.reach, b.size));
      on.push({
        near,
        els: keep(`pad${p.i}`, { b, p }, (q) => drawPad(viewOf(q.b), q.b, q.p)),
      });
    }
  }
  for (const f of bloomsOf(b, g, st.open)) {
    const d = drawBloom(w, b, f);
    pts.push(...d.pts);
    under.push(...d.under);
    on.push({ near: d.near, els: d.els });
  }
  on.sort((p, q) => p.near - q.near);
  const els: Element[] = [
    ...mud,
    ...rhizome,
    ...(ctx === undefined ? under : [group({ key: "underWater" }, under)]),
    ...water,
    ...on.flatMap((o) => o.els),
  ];
  const { tip, from } = rhizomeOf(b);
  const anchors: Record<string, Vec> = {
    base: [0, 0],
    water: pageOf(w, [pond.x * 0.8, -pond.y, b.size * 0.6]),
    surface: pageOf(w, [-pond.x * 0.85, 0, b.size]),
    mud: pageOf(w, [pond.x * 0.7, -pond.y, -pond.mud * 0.5]),
    rhizome: pageOf(w, add3(from, scale3(add3(tip, scale3(from, -1)), 0.4))),
  };
  const pads = padsOf(b, g);
  const grown = pads.find((p) => p.spread > 0.5);
  if (grown !== undefined) {
    const c = out(tip, grown.az, grown.reach, b.size);
    anchors["leaf"] = pageOf(w, c);
    anchors["petiole"] = pageOf(w, stalkTo(add3(tip, [0, 0, 0]), c, 0.15)[7]!);
  }
  const bloom = bloomsOf(b, g, st.open)[0];
  if (bloom !== undefined) {
    anchors[bloom.fruit > 0.5 ? "fruit" : "flower"] = pageOf(
      w,
      out(
        tip,
        bloom.az,
        bloom.reach,
        b.size - Math.min(DRAWN_UNDER, b.size * 0.4) * bloom.fruit,
      ),
    );
  }
  if (roots) {
    anchors["roots"] = pageOf(w, [
      tip[0] - b.stem.width * 3,
      0,
      -pond.mud * 0.6,
    ]);
  }
  return { els, pts, anchors };
}

// ----- Up close ---------------------------------------------------------------------

/** The close view's camera: from well above the water. */
const PAD_LOOK = lookAt(62);

/** A pad up close from above: its veins from the stalk, branching to the margin, the slit to its stalk. */
export function drawPadClose(b: PlantBuild): Whole {
  const leaf = b.leaf;
  const k = 4 / Math.max(leaf.length, leaf.width);
  const w: View = { look: PAD_LOOK, k: 1 };
  const flat = (p: Vec): V3 => [p[0], p[1], 0];
  const outline = padOutline(leaf.length * k, leaf.width * k);
  const page = outline.map((p) => pageOf(w, flat(p)));
  const els: Element[] = [];
  // Its underside, red, where its margin lifts off the water.
  els.push(
    filled(
      page.map(([x, y]) => [x, y - 0.04] as Vec),
      leaf.under,
      { key: "underside" },
    ),
  );
  els.push(filled(page, leaf.color, { key: "blade" }));
  // Palmate veins from the stalk's end, forking toward the margin.
  const veins: Vec[][] = [];
  const n = Math.max(5, leaf.veins);
  const half = (SLIT / 2) * DEG;
  for (let i = 0; i < n; i++) {
    const a = half + ((i + 0.5) / n) * (TAU - 2 * half);
    const end: Vec = [
      (libm.cos(a) * leaf.length * k) / 2,
      (libm.sin(a) * leaf.width * k) / 2,
    ];
    const mid: Vec = [end[0] * 0.6, end[1] * 0.6];
    veins.push([pageOf(w, [0, 0, 0]), pageOf(w, flat(mid))]);
    for (const s of [-1, 1]) {
      const b2 = a + s * (Math.PI / n) * 0.6;
      veins.push([
        pageOf(w, flat(mid)),
        pageOf(
          w,
          flat([
            ((libm.cos(b2) * leaf.length * k) / 2) * 0.95,
            ((libm.sin(b2) * leaf.width * k) / 2) * 0.95,
          ]),
        ),
      ]);
    }
  }
  els.push(
    path(
      veins.flatMap((v) => lined(v)),
      {
        key: "veins",
        fill: null,
        stroke: toned(leaf.color, 0.14),
        width: 0.018,
        cap: "round",
      },
    ),
  );
  // The stalk, down into the water under the pad's middle.
  const stalk: Vec[] = [pageOf(w, [0, 0, 0]), pageOf(w, [0.05, 0, -1.6])];
  els.unshift(stroked(stalk, stalkColor(b), leaf.wing * k, { key: "petiole" }));
  const anchors: Record<string, Vec> = {
    blade: pageOf(w, flat([-leaf.length * k * 0.25, leaf.width * k * 0.2])),
    veins: pageOf(w, flat([-leaf.length * k * 0.3, -leaf.width * k * 0.05])),
    underside: page[Math.floor(page.length * 0.75)]!,
    petiole: stalk[1]!,
  };
  return { els, pts: [...page, ...stalk], anchors };
}

/**
 * A floating leaf cut across, magnified: its stomata in its upper face,
 * where the air is, the palisade under them with a chamber below each
 * pore, its spongy mesophyll a few cells round large air chambers held
 * open by star-shaped sclereids, and no stomata in its lower face, on
 * the water.
 */
export function floatingLeafSection(b: PlantBuild): Whole {
  const a = b.leaf.anatomy;
  if (a?.thickness === undefined) {
    throw new RenderError(
      `this species' leaf has no measured section (its thickness and tissues); leave "section" out to draw the leaf whole`,
      "section",
    );
  }
  const T = a.thickness;
  const W = T * 2.4;
  const SIZE = 4.4;
  const k = SIZE / W;
  const x0 = -SIZE / 2;
  const y = (v: number) => v * k;
  const X = (v: number) => x0 + v * k;
  const green = tonesOf(b.leaf.color);
  const eu = a.epidermis ?? T * 0.05;
  const el = eu * 0.85;
  const meso = T - eu - el;
  const rows = Math.max(1, a.palisade ?? 2);
  const pal = meso * (a.palisadeShare ?? 0.4);
  const top = T / 2;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const air = mix(b.leaf.color, "#f4f7ee", 0.82);
  els.push(
    filled(
      [
        [X(0), y(top - eu)],
        [X(W), y(top - eu)],
        [X(W), y(-top + el)],
        [X(0), y(-top + el)],
      ],
      air,
      { key: "airSpaces" },
    ),
  );
  // The epidermis: flat cells; the upper under its cuticle.
  const epi = (yTop: number, h: number): Vec[][] => {
    const cells: Vec[][] = [];
    for (let x = 0; x < W - h * 0.5; x += h * 1.5) {
      cells.push(
        cell(
          X(x + h * 0.05),
          y(yTop - h),
          Math.min(h * 1.4, W - x) * k,
          h * k * 0.94,
          h * k * 0.25,
        ),
      );
    }
    return cells;
  };
  // Pores in the upper face, as many as a cut this wide meets.
  const count = Math.max(
    1,
    Math.round((W / 1000) * (a.upperDensity ?? 300) * 0.025),
  );
  const pores = Array.from(
    { length: count },
    (_, i) => W * ((i + 0.5) / count),
  );
  const upper = epi(top, eu).filter((c) =>
    pores.every((p) => Math.abs((c[0]![0] - x0) / k + eu * 0.7 - p) > eu * 1.2),
  );
  els.push(
    group({ key: "upperEpidermis" }, [
      many(upper, WALL),
      walls(upper, toned(b.leaf.color, -0.1), 0.012),
    ]),
  );
  const lower = epi(-top + el, el);
  els.push(
    group({ key: "lowerEpidermis" }, [
      many(lower, WALL),
      walls(lower, toned(b.leaf.color, -0.1), 0.012),
    ]),
  );
  els.push(
    filled(
      [
        [X(0), y(top + T * 0.012)],
        [X(W), y(top + T * 0.012)],
        [X(W), y(top)],
        [X(0), y(top)],
      ],
      "#e9d98c",
      { key: "cuticle" },
    ),
  );
  anchors["cuticle"] = [X(W * 0.95), y(top + T * 0.006)];
  anchors["upperEpidermis"] = [X(W * 0.12), y(top - eu / 2)];
  anchors["lowerEpidermis"] = [X(W * 0.8), y(-top + el / 2)];
  // The palisade, in rows, a chamber kept clear below each pore.
  const palCells: Vec[][] = [];
  const dots: Vec[][] = [];
  const h = pal / rows;
  const cw = Math.max(h / 3, T * 0.03);
  for (let r = 0; r < rows; r++) {
    for (let x = cw * 0.2 * (r % 2); x < W - cw * 0.6; x += cw) {
      if (pores.some((p) => Math.abs(p - (x + cw / 2)) < cw * 1.3)) {
        continue;
      }
      const yt = top - eu - r * h;
      palCells.push(
        cell(
          X(x + cw * 0.06),
          y(yt - h * 0.95),
          cw * 0.88 * k,
          h * 0.92 * k,
          cw * 0.4 * k,
        ),
      );
      for (let j = 0; j < 4; j++) {
        dots.push(
          oval(
            [X(x + cw * 0.22), y(yt - h * (0.18 + j * 0.2))],
            cw * 0.1 * k,
            cw * 0.14 * k,
            6,
          ),
        );
        dots.push(
          oval(
            [X(x + cw * 0.78), y(yt - h * (0.26 + j * 0.2))],
            cw * 0.1 * k,
            cw * 0.14 * k,
            6,
          ),
        );
      }
    }
  }
  els.push(
    group({ key: "palisade" }, [
      many(palCells, green.lit),
      walls(palCells, green.base, 0.01),
    ]),
  );
  anchors["palisade"] = [X(W * 0.3), y(top - eu - pal * 0.5)];
  // The spongy mesophyll: columns and bridges of cells, one or two
  // wide, round large air chambers.
  const sp = meso - pal;
  const spTop = top - eu - pal;
  const spBottom = -top + el;
  const chamber = sp * 0.75;
  const cols = Math.max(2, Math.round(W / (chamber * 1.25)));
  const pitch = W / cols;
  const spongy: Vec[][] = [];
  const cs = Math.max(T * 0.035, sp * 0.1);
  for (let c = 0; c <= cols; c++) {
    const xc = c * pitch;
    for (let yy = spBottom + cs * 0.5; yy < spTop - cs * 0.3; yy += cs * 0.95) {
      spongy.push(oval([X(xc), y(yy)], cs * 0.55 * k, cs * 0.48 * k, 10));
    }
  }
  // A row of cells along the lower epidermis, and under the palisade.
  for (let x = cs * 0.5; x < W; x += cs * 1.05) {
    spongy.push(
      oval([X(x), y(spBottom + cs * 0.5)], cs * 0.52 * k, cs * 0.45 * k, 10),
    );
    spongy.push(
      oval([X(x), y(spTop - cs * 0.45)], cs * 0.52 * k, cs * 0.42 * k, 10),
    );
  }
  els.push(
    group({ key: "spongy" }, [
      many(spongy, toned(b.leaf.color, 0.16)),
      walls(spongy, green.base, 0.01),
    ]),
  );
  anchors["spongy"] = [X(pitch * 2), y((spTop + spBottom) / 2)];
  anchors["airSpaces"] = [X(pitch * 1.5), y((spTop + spBottom) / 2)];
  // Star-shaped sclereids reaching into the chambers.
  const stars: Vec[][] = [];
  for (let c = 0; c < cols; c += 2) {
    const cx = X((c + 0.5) * pitch);
    const cy = y(spBottom + sp * 0.45);
    for (let j = 0; j < 6; j++) {
      const ang = (j / 6) * TAU + 0.3;
      const len = (j % 2 === 0 ? 0.42 : 0.3) * chamber * k;
      stars.push([
        [
          cx + libm.cos(ang + 1.4) * cs * 0.12 * k,
          cy + libm.sin(ang + 1.4) * cs * 0.12 * k,
        ],
        [cx + libm.cos(ang) * len, cy + libm.sin(ang) * len],
        [
          cx + libm.cos(ang - 1.4) * cs * 0.12 * k,
          cy + libm.sin(ang - 1.4) * cs * 0.12 * k,
        ],
      ]);
    }
  }
  if (stars.length > 0) {
    els.push(many(stars, "#efe2c4", "sclereids"));
    anchors["sclereids"] = [X(0.5 * pitch), y(spBottom + sp * 0.45)];
  }
  els.push(many(dots, "#2f6a2a", "chloroplasts"));
  // The stomata: two guard cells about each pore in the upper face.
  const guards: Vec[][] = [];
  for (const p of pores) {
    for (const s of [-1, 1]) {
      guards.push(
        oval(
          [X(p + s * eu * 0.5), y(top - eu * 0.5)],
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
  anchors["stoma"] = [X(pores[0]!), y(top - eu * 0.5)];
  // A vein, low in the spongy, xylem above.
  const R = Math.min(sp * 0.3, T * 0.12) * k;
  const vx = X(W * 0.5 + pitch * 0.5);
  const vy = y(spTop - sp * 0.3);
  els.push(
    group({ key: "vein" }, [
      filled(oval([vx, vy], R, R, 20), toned(b.leaf.color, 0.3), {
        key: "bundleSheath",
      }),
      filled(oval([vx, vy + R * 0.3], R * 0.45, R * 0.25, 14), XYLEM, {
        key: "xylem",
      }),
      filled(oval([vx, vy - R * 0.32], R * 0.42, R * 0.22, 14), PHLOEM, {
        key: "phloem",
      }),
    ]),
  );
  anchors["vein"] = [vx, vy];
  // The water under it, and the air above.
  const pts: Vec[] = [
    [x0, y(top + T * 0.35)],
    [x0 + SIZE, y(-top - T * 0.35)],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/**
 * A leaf's stalk cut across, magnified: round, its ground tissue an
 * aerenchyma of air canals, the largest in the middle, smaller toward
 * the rim; star-shaped sclereids at the canals' edges; small bundles
 * scattered between them, under a skin of collenchyma.
 */
export function petioleSection(b: PlantBuild): Whole {
  const leaf = b.leaf;
  const canals = leaf.canals;
  if (canals <= 0) {
    throw new RenderError(
      `this species' leaf stalk has no measured section (its air canals)`,
      "section",
    );
  }
  const R = 2;
  const t = tonesOf(stalkColor(b));
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const rim = oval([0, 0], R, R, 48);
  els.push(filled(rim, t.base, { key: "epidermis" }));
  els.push(
    filled(oval([0, 0], R * 0.93, R * 0.93, 48), mix(t.base, WALL, 0.35), {
      key: "collenchyma",
    }),
  );
  els.push(
    filled(oval([0, 0], R * 0.86, R * 0.86, 48), mix(t.lit, WALL, 0.55), {
      key: "groundTissue",
    }),
  );
  // The air canals: the large ones round the middle, a ring of smaller
  // ones between them and the rim.
  const big: Vec[][] = [];
  const small: Vec[][] = [];
  const centers: Vec[] = [];
  const rb = R * (canals <= 2 ? 0.26 : 0.19);
  for (let i = 0; i < canals; i++) {
    const a = (i / canals) * TAU + Math.PI / 4;
    const c: Vec =
      canals === 1 ? [0, 0] : [libm.cos(a) * R * 0.3, libm.sin(a) * R * 0.3];
    centers.push(c);
    big.push(oval(c, rb, rb * 0.92, 24, a));
  }
  const ring = Math.max(6, canals * 3);
  for (let i = 0; i < ring; i++) {
    const a = ((i + 0.5) / ring) * TAU + Math.PI / 4;
    const rr = R * (i % 2 === 0 ? 0.09 : 0.065);
    small.push(
      oval(
        [libm.cos(a) * R * 0.66, libm.sin(a) * R * 0.66],
        rr,
        rr * 0.9,
        14,
        a,
      ),
    );
  }
  els.push(many(big, mix(WATER, "#f4f7fb", 0.75), "airCanals"));
  els.push(many(small, mix(WATER, "#f4f7fb", 0.75), "smallCanals"));
  anchors["airCanals"] = centers[0]!;
  anchors["smallCanals"] = [
    libm.cos(Math.PI / 4 + TAU / ring / 2) * R * 0.66,
    libm.sin(Math.PI / 4 + TAU / ring / 2) * R * 0.66,
  ];
  // Sclereids, star-shaped, at the canals' edges, their arms reaching in.
  const stars: Vec[][] = [];
  centers.forEach((c, i) => {
    const a = (i / canals) * TAU + Math.PI / 4 + 0.9;
    const s: Vec = [c[0] + libm.cos(a) * rb, c[1] + libm.sin(a) * rb];
    for (let j = 0; j < 5; j++) {
      const b2 = (j / 5) * TAU;
      stars.push([
        [s[0] + libm.cos(b2 + 1.3) * 0.02, s[1] + libm.sin(b2 + 1.3) * 0.02],
        [s[0] + libm.cos(b2) * rb * 0.45, s[1] + libm.sin(b2) * rb * 0.45],
        [s[0] + libm.cos(b2 - 1.3) * 0.02, s[1] + libm.sin(b2 - 1.3) * 0.02],
      ]);
    }
    if (i === 0) {
      anchors["sclereids"] = s;
    }
  });
  els.push(many(stars, "#d9c49a", "sclereids"));
  // Small bundles between the canals.
  const xy: Vec[][] = [];
  const ph: Vec[][] = [];
  for (let i = 0; i < ring; i++) {
    if (i % 2 === 1) {
      continue;
    }
    const a = ((i + 1) / ring) * TAU + Math.PI / 4;
    const c: Vec = [libm.cos(a) * R * 0.52, libm.sin(a) * R * 0.52];
    xy.push(oval([c[0] * 0.97, c[1] * 0.97], R * 0.035, R * 0.03, 10));
    ph.push(
      oval(
        [c[0] * 1.05, c[1] * 1.05],
        R * 0.04,
        R * 0.025,
        10,
        a + Math.PI / 2,
      ),
    );
  }
  els.push(many(xy, XYLEM, "xylem"));
  els.push(many(ph, PHLOEM, "phloem"));
  const b0 = (1 / ring) * TAU + Math.PI / 4;
  anchors["xylem"] = [libm.cos(b0) * R * 0.5, libm.sin(b0) * R * 0.5];
  anchors["phloem"] = [libm.cos(b0) * R * 0.55, libm.sin(b0) * R * 0.55];
  anchors["epidermis"] = [R * 0.97, -R * 0.2];
  anchors["collenchyma"] = [-R * 0.9, R * 0.3];
  anchors["groundTissue"] = [0, 0];
  return { els: [group({ key: "section" }, els)], pts: rim, anchors };
}
