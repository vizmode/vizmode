/**
 * A fern (plant.ts, `form: "fern"`): a crown of fronds from a stout
 * rhizome at the ground, each a stalk (stipe) and a blade cut into
 * pinnae, standing in a shuttlecock and arching out. A frond grows
 * coiled, a fiddlehead (crozier) with its blade rolled up inside its
 * tip, and unrolls from its base to its tip as it grows (circinate
 * vernation): `grow` takes the fern from its spore (0) to its
 * prothallus (1), the young fern's first frond from it (2), its first
 * fronds (3), the season's fiddleheads unrolling (4), fronds spread
 * (5) and its sori ripe under them (6).
 *
 * Up close, `organ: "leaf"` lays a frond out flat, a plate's
 * pressed specimen; `organ: "spores"` turns a pinna's tip over to show
 * the sori on its segments under their kidney-shaped covers, and with
 * `grow` 0 to 3 a spore growing into a prothallus that raises a young
 * fern. Cut, `section` takes a sorus through its middle: the cover on
 * its stalk, the sporangia on theirs, each with its annulus of
 * thick-walled cells and its spores.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { keptPart } from "./memo.ts";
import type { Blade, View } from "./plant-geom.ts";
import {
  bladeOutline,
  DEG,
  hashed,
  lined,
  litness,
  nearOf,
  oval,
  pageOf,
  TAU,
  through,
  TOL,
  viewOf,
} from "./plant-geom.ts";
import { groundFor } from "./plant-ground.ts";
import * as P from "./path.ts";
import type { Drawn } from "./plant-organs.ts";
import { filled, SOIL, shadeOf, stroked } from "./plant-organs.ts";
import { cell, many, walls } from "./plant-sections.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

/** A stage's share of the grown fern's height. */
export function fernHeightAt(g: number): number {
  const stops = [0, 0, 0.01, 0.12, 0.6, 1, 1];
  const i = clamp(Math.floor(g), 0, 5);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/** How a frond stands at a stage: how far unrolled and how grown. */
interface FrondAt {
  readonly shown: boolean;
  readonly unroll: number;
  readonly ext: number;
}

/**
 * Frond `i` of `n` at stage `g`: the first few, the young fern's, rise
 * and unroll first; the season's rise as fiddleheads from 3.3 and
 * unroll through 4 and 5, the inner ones, younger, last.
 */
function frondAt(i: number, n: number, g: number): FrondAt {
  const f = n > 1 ? i / (n - 1) : 0;
  const early = i < 3;
  const appear = early ? 2 + 0.25 * i : 3.3 + 0.5 * f;
  const unroll = early
    ? smoothstep(clamp((g - 2.3 - 0.3 * i) / 0.6))
    : smoothstep(clamp((g - 3.6 - 0.6 * f) / 0.8));
  const ext = Math.max(fernHeightAt(g), 0.02) * lerp(0.55, 1, unroll);
  return { shown: g >= appear, unroll, ext };
}

/** A frond in the world: its centerline, its pinnae, which face shows. */
interface FrondShape {
  readonly line: V3[];
  /** Where along the line the blade starts, and where it is still coiled. */
  readonly bladeFrom: number;
  readonly coilFrom: number;
  /** Each pinna's base, tip, and its half width along the rachis. */
  readonly pinnae: { base: V3; tip: V3; half: V3; side: number }[];
  readonly normal: V3;
}

/**
 * Frond `i`'s shape: it leaves the crown at its own azimuth round the
 * spiral, steep, and arches out and down, the inner fronds the more
 * upright; the part not yet unrolled curls in toward the crown, the
 * tighter toward its tip; the pinnae spread from the rachis forward,
 * the lowest a little shorter, the blade widest a third of the way up.
 */
function frondShape(
  b: PlantBuild,
  i: number,
  at: FrondAt,
  wilt: number,
): FrondShape {
  const fr = b.frond;
  const n = fr.count;
  const f = n > 1 ? i / (n - 1) : 0;
  const az = (i * 137.5 + 20) * DEG;
  const a: V3 = [libm.cos(az), libm.sin(az), 0];
  const c: V3 = [-libm.sin(az), libm.cos(az), 0];
  const L = fr.length * at.ext;
  const s0 = fr.stipe;
  const U = lerp(s0 * 0.8, 1, at.unroll);
  const th0 = (lerp(66, 84, f) - wilt * 16 + (hashed(i, 4) - 0.5) * 6) * DEG;
  const th1 = lerp(
    th0 - 12 * DEG,
    (lerp(-6, 22, f) - wilt * 50) * DEG,
    at.unroll,
  );
  const coilTurn = TAU * 1.4 * libm.pow(1 - at.unroll, 0.6);
  const N = 24;
  const line: V3[] = [];
  let p: V3 = add3(scale3(a, 2 + 1.5 * (1 - f)), [0, 0, 1]);
  line.push(p);
  let h = th0;
  const hU = th0 - (th0 - th1) * libm.pow(U, 1.4);
  for (let j = 0; j < N; j++) {
    const u = (j + 0.5) / N;
    h =
      u < U
        ? th0 - (th0 - th1) * libm.pow(u, 1.4)
        : hU + coilTurn * libm.pow((u - U) / Math.max(1 - U, 1e-6), 1.7);
    const d = add3(scale3(a, libm.cos(h)), [0, 0, libm.sin(h)]);
    p = add3(p, scale3(d, L / N));
    // A frond that hangs to the ground lies along it.
    p = [p[0], p[1], Math.max(p[2], 0.5)];
    line.push(p);
  }
  const tangentAt = (u: number): V3 => {
    const j = clamp(Math.round(u * N), 1, N);
    return norm3([
      line[j]![0] - line[j - 1]![0],
      line[j]![1] - line[j - 1]![1],
      line[j]![2] - line[j - 1]![2],
    ]);
  };
  const pointAt = (u: number): V3 => {
    const t = clamp(u) * N;
    const j = Math.min(N - 1, Math.floor(t));
    const r = t - j;
    return add3(scale3(line[j]!, 1 - r), scale3(line[j + 1]!, r));
  };
  const pinnae: FrondShape["pinnae"] = [];
  const P = fr.pinnae;
  const spacing = ((1 - s0) * L) / P;
  for (let j = 0; j < P; j++) {
    const v = (j + 0.5) / P;
    const u = s0 + (1 - s0) * v;
    if (u > U) {
      break;
    }
    // Behind the unrolling front a pinna is still opening.
    const open = smoothstep(clamp((U - u) / 0.12 + 0.15));
    const shape = libm.pow(libm.sin(Math.PI * libm.pow(v, 0.75)), 0.85);
    const len = (fr.width / 2) * at.ext * shape * open;
    if (len <= 0) {
      continue;
    }
    const t = tangentAt(u);
    const base = pointAt(u);
    for (const side of [1, -1]) {
      const along = 62 * DEG;
      const dir = norm3(
        add3(
          add3(scale3(t, libm.cos(along)), scale3(c, side * libm.sin(along))),
          [0, 0, -0.12 - wilt * 0.5],
        ),
      );
      const half = scale3(t, Math.min(len * 0.17, spacing * 0.46));
      const tip = add3(base, scale3(dir, len));
      pinnae.push({
        base: add3(base, scale3(t, side * spacing * 0.12)),
        tip: [tip[0], tip[1], Math.max(tip[2], 0.3)],
        half,
        side,
      });
    }
  }
  const mid = tangentAt(lerp(s0, Math.min(U, 1), 0.5));
  return {
    line,
    bladeFrom: s0,
    coilFrom: U,
    pinnae,
    normal: norm3(cross3(mid, c)),
  };
}

/** What a frond is, for keeping it while the fern sways. */
interface FrondKey {
  readonly b: PlantBuild;
  readonly i: number;
  /** What its stage makes of it: how far unrolled and grown. */
  readonly grow: { readonly unroll: number; readonly ext: number };
  readonly wilt: number;
}

/** A frond drawn on the page. */
function drawFrond(w: View, q: FrondKey): Drawn {
  const { b, i } = q;
  const fr = b.frond;
  const sh = frondShape(
    b,
    i,
    { shown: true, unroll: q.grow.unroll, ext: q.grow.ext },
    q.wilt,
  );
  const N = sh.line.length - 1;
  const page = sh.line.map((p) => pageOf(w, p));
  const at = (u: number): number => Math.round(clamp(u) * N);
  const els: Element[] = [];
  const pts: Vec[] = [];
  // The blade: its pinnae, one outline round them both sides of the
  // rachis, as narrow lanceolate teeth.
  const right = sh.pinnae.filter((p) => p.side > 0);
  const left = sh.pinnae.filter((p) => p.side < 0).reverse();
  const ring: Vec[] = [];
  const pinna = (p: FrondShape["pinnae"][number], up: boolean): Vec[] => {
    const back = scale3(p.half, -1);
    // Three points a pinna: its base either side and its tip, the next
    // pinna's base closing the notch between them.
    const pts3: V3[] = [
      add3(p.base, scale3(back, 1.1)),
      p.tip,
      add3(add3(scale3(p.base, 0.6), scale3(p.tip, 0.4)), scale3(p.half, 0.9)),
    ];
    const out = pts3.map((x) => pageOf(w, x));
    return up ? out : out.reverse();
  };
  for (const p of right) {
    ring.push(...pinna(p, true));
  }
  ring.push(page[at(sh.coilFrom)]!);
  for (const p of left) {
    ring.push(...pinna(p, true));
  }
  const upper = dot3(sh.normal, w.look.v) >= 0;
  const face = upper ? fr.color : fr.under;
  const tone = shadeOf(
    face,
    litness(upper ? sh.normal : scale3(sh.normal, -1)),
  );
  if (ring.length > 3) {
    // Its teeth straight-edged, as a plate draws a frond's outline at
    // this scale; a smoothed curve would round them off.
    els.push(
      path(P.polyline(P.simplified(ring, TOL), true), {
        key: "pinnae",
        fill: tone,
        stroke: null,
      }),
    );
    pts.push(...ring);
  }
  // The stipe, scaly below, the rachis green up the blade, and the
  // coil of what is not yet unrolled, thick with its scales.
  const width = Math.max(b.stem.width * w.k * 0.9, 0.006);
  const stipe = page.slice(0, at(Math.min(sh.bladeFrom, sh.coilFrom)) + 1);
  els.push(
    stroked(stipe, mix(fr.scales, fr.color, 0.35), width, { key: "stipe" }),
  );
  const rachis = page.slice(
    at(Math.min(sh.bladeFrom, sh.coilFrom)),
    at(sh.coilFrom) + 1,
  );
  if (rachis.length > 1) {
    els.push(
      stroked(rachis, toned(fr.color, -0.05), width * 0.7, { key: "rachis" }),
    );
  }
  if (sh.coilFrom < 1) {
    const coil = page.slice(at(sh.coilFrom));
    els.push(
      stroked(coil, mix(fr.scales, fr.color, 0.45), width * 2.4, {
        key: "crozier",
      }),
    );
    pts.push(...coil);
  }
  pts.push(...page);
  return {
    els: [group({ key: `frond${i}` }, els)],
    pts,
    near: nearOf(w, sh.line[Math.round(N * 0.5)]!),
  };
}

/** How far a gust turns a frond about its base on the page, radians at the most. */
const SWAY_FROND = 7 * DEG;

/** The whole fern at its state. */
export function drawFern(
  w: View,
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
): Whole {
  const fr = b.frond;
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
  const reach = (fr.length * 0.75 + fr.width * 0.5) * w.k;
  const ground = keep(
    "fernGround",
    {
      b,
      reach,
      roots,
      grow: roots ? smoothstep(clamp((g - 0.8) / 3.6)) : 0,
    },
    (q) =>
      groundFor(
        viewOf(q.b),
        q.b,
        q.reach,
        q.roots,
        q.grow,
        Math.max(q.b.stem.width, 0.6),
      ),
  );
  const fronds: { el: Element; near: number }[] = [];
  let top: Vec = [0, 0];
  let crozier: Vec | undefined;
  let frondAnchor: Vec | undefined;
  for (let i = 0; i < fr.count; i++) {
    const at = frondAt(i, fr.count, g);
    if (!at.shown) {
      continue;
    }
    const q: FrondKey = {
      b,
      i,
      grow: { unroll: at.unroll, ext: at.ext },
      wilt: st.wilt,
    };
    const sh = frondShape(b, i, at, st.wilt);
    const near = nearOf(w, sh.line[Math.round(sh.line.length / 2)]!);
    const els = keep(`frond${i}`, q, (x) => drawFrond(w, x));
    const base = pageOf(w, sh.line[0]!);
    const angle =
      -st.bend * SWAY_FROND * (0.6 + 0.4 * hashed(i, 9)) * (180 / Math.PI);
    fronds.push({
      el:
        st.bend === 0
          ? group({}, els)
          : group({ pivot: base, rotate: angle }, els),
      near,
    });
    for (const p of sh.line) {
      const y = pageOf(w, p)[1];
      if (y > top[1]) {
        top = pageOf(w, p);
      }
    }
    if (sh.coilFrom < 1 && crozier === undefined) {
      crozier = pageOf(w, sh.line.at(-1)!);
    }
    if (near >= 0 && frondAnchor === undefined && sh.pinnae.length > 4) {
      frondAnchor = pageOf(w, sh.pinnae[Math.floor(sh.pinnae.length / 2)]!.tip);
    }
  }
  fronds.sort((x, y) => x.near - y.near);
  const back = fronds.filter((f) => f.near < 0).map((f) => f.el);
  const front = fronds.filter((f) => f.near >= 0).map((f) => f.el);
  // The rhizome's crown at the ground, dark with the scaly bases of old
  // fronds, once the fern has grown one.
  const crownR = Math.max(b.stem.width * 2.2, 3) * w.k * fernHeightAt(g);
  const crown: Element[] =
    crownR > 0.004
      ? [
          filled(
            oval([0, crownR * 0.2], crownR, crownR * 0.6, 18),
            toned(fr.scales, -0.25),
            { key: "rhizome" },
          ),
        ]
      : [];
  const els: Element[] = [
    ...ground,
    ...(back.length > 0 ? [group({ key: "fronds" }, back)] : []),
    ...crown,
    ...(front.length > 0
      ? [group({ key: back.length > 0 ? "frondsNear" : "fronds" }, front)]
      : []),
  ];
  const anchors: Record<string, Vec> = { base: [0, 0], top };
  if (crownR > 0.004) {
    anchors["rhizome"] = [0, crownR * 0.2];
  }
  if (crozier !== undefined) {
    anchors["crozier"] = crozier;
  }
  if (frondAnchor !== undefined) {
    anchors["frond"] = frondAnchor;
  }
  if (roots) {
    anchors["roots"] = [0, -b.root.depth * w.k * 0.45];
  }
  return { els, pts, anchors };
}

// ----- Up close ---------------------------------------------------------------------

/** The organ's largest measure in a close view, in units. */
const SIZE = 4;

/** A pinna's segment, as a blade: oblong, blunt, its margin finely toothed. */
function segmentBlade(len: number, wide: number): Blade {
  return {
    length: len,
    width: wide,
    widest: 0.45,
    base: "rounded",
    apex: "obtuse",
    margin: "serrate",
    teeth: 5,
    lobes: 0,
    sinus: 0,
    ears: 0,
  };
}

/** A blade laid flat on the page: base at `o`, pointing `a` radians. */
function laid(o: Vec, a: number, k: number): (p: Vec) => Vec {
  const [c, s] = [libm.cos(a), libm.sin(a)];
  return ([x, y]) => [o[0] + (x * c - y * s) * k, o[1] + (x * s + y * c) * k];
}

/** A frond laid out flat, its stipe below with its scales. */
export function drawFrondFlat(b: PlantBuild): Whole {
  const fr = b.frond;
  const k = SIZE / fr.length;
  const s0 = fr.stipe;
  const L = fr.length;
  const y0 = -SIZE / 2;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const t = tonesOf(fr.color);
  const P = fr.pinnae;
  const spacing = ((1 - s0) * L) / P;
  const pinnae: Vec[][] = [];
  const costae: Vec[][] = [];
  for (let j = 0; j < P; j++) {
    const v = (j + 0.5) / P;
    const y = y0 + (s0 + (1 - s0) * v) * L * k;
    const len =
      (fr.width / 2) * libm.pow(libm.sin(Math.PI * libm.pow(v, 0.75)), 0.85);
    if (len * k < 0.02) {
      continue;
    }
    for (const side of [1, -1]) {
      const a = (90 - side * 62) * DEG;
      const seg = Math.max(2, Math.round(fr.segments * (len / (fr.width / 2))));
      // A pinna: its segments as lobes cut near to its midrib.
      const blade: Blade = {
        length: len,
        width: Math.min(len * 0.3, spacing * 0.95),
        widest: 0.3,
        base: "rounded",
        apex: "acute",
        margin: "lobed",
        teeth: 0,
        lobes: seg,
        sinus: 0.62,
        ears: 0,
      };
      const on = laid([0, y], a, k);
      pinnae.push(bladeOutline(blade, Math.max(24, seg * 6)).map(on));
      costae.push([on([0, 0]), on([len * 0.95, 0])]);
    }
  }
  els.push(
    group({ key: "pinnae" }, [
      many(pinnae, t.base),
      path(
        costae.flatMap((c) => lined(c)),
        { fill: null, stroke: t.lit, width: 0.008, cap: "round" },
      ),
    ]),
  );
  for (const p of pinnae) {
    pts.push(...p);
  }
  const stipeTop = y0 + s0 * L * k;
  const w = Math.max(b.stem.width * k, 0.025);
  els.push(
    stroked(
      [
        [0, y0],
        [0, stipeTop],
      ],
      mix(fr.scales, fr.color, 0.3),
      w,
      { key: "stipe" },
    ),
  );
  els.push(
    stroked(
      [
        [0, stipeTop],
        [0, y0 + L * k],
      ],
      t.shade,
      w * 0.6,
      { key: "rachis" },
    ),
  );
  // The scales along the stipe, pale brown, thickest at its base.
  const scales: Vec[][] = [];
  for (let i = 0; i < 16; i++) {
    const u = libm.pow(i / 16, 1.4);
    const y = y0 + u * s0 * L * k;
    const s = i % 2 === 0 ? 1 : -1;
    const len = w * (2.2 - u * 1.4);
    scales.push(oval([s * w * 0.8, y], len * 0.5, len * 0.18, 8, s * 0.6));
  }
  els.push(many(scales, fr.scales, "scales"));
  pts.push([0, y0], [0, y0 + L * k]);
  return {
    els: [group({ key: "frond" }, els)],
    pts,
    anchors: {
      stipe: [0, y0 + s0 * L * k * 0.4],
      rachis: [0, y0 + (s0 + (1 - s0) * 0.6) * L * k],
      pinnae: pinnae[Math.floor(pinnae.length * 0.4)]?.[12] ?? [0, 0],
      scales: [w * 1.2, y0 + s0 * L * k * 0.15],
      tip: [0, y0 + L * k],
    },
  };
}

/**
 * A pinna's tip turned over: its segments, each with its sori in two
 * rows either side of its midvein, under their kidney-shaped covers,
 * brown sporangia showing past their edges as they ripen.
 */
export function drawSoriClose(b: PlantBuild): Whole {
  const fr = b.frond;
  const sp = b.spores;
  // A segment's length and width, from the pinna's width and its
  // segments: as long as half the pinna is wide, a third as wide.
  const pinnaLen = fr.width / 2;
  const segW = (pinnaLen / Math.max(fr.segments, 1)) * 0.9;
  const segL = segW * 2.4;
  const shown = 5;
  const span = segW * shown * 1.1;
  const k = SIZE / Math.max(span, segL * 2.4);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const under = tonesOf(fr.under);
  const segs: Vec[][] = [];
  const veins: Vec[][] = [];
  const sori: Vec[][] = [];
  const indusia: Vec[][] = [];
  const sporangia: Vec[][] = [];
  const x0 = -span * k * 0.5;
  for (let j = 0; j < shown; j++) {
    const x = x0 + (j + 0.5) * segW * 1.1 * k;
    // The tip's segments shorter toward the end.
    const len = segL * lerp(1, 0.55, j / (shown - 1));
    for (const side of [1, -1]) {
      const on = laid([x, 0], side * (90 - 12) * DEG, k);
      segs.push(bladeOutline(segmentBlade(len, segW), 28).map(on));
      veins.push([on([0, 0]), on([len * 0.92, 0])]);
      const n = Math.max(1, sp.sori);
      for (let m = 0; m < n; m++) {
        const u = 0.22 + (0.62 * m) / Math.max(1, n - 1);
        for (const s of [1, -1]) {
          const c = on([len * u, s * segW * 0.22]);
          const r = (sp.sorus / 10 / 2) * k;
          sporangia.push(oval(c, r * 1.12, r * 1.12, 14));
          if (sp.indusium === "reniform") {
            // A kidney: a disc with a notch where its stalk holds it.
            const kidney: Vec[] = [];
            for (let q = 0; q <= 20; q++) {
              const th = (q / 20) * TAU;
              const notch =
                1 - 0.35 * libm.exp(-libm.pow((th - Math.PI) / 0.45, 2));
              kidney.push([
                c[0] + r * 0.92 * notch * libm.cos(th + side * 0.3),
                c[1] + r * 0.92 * notch * libm.sin(th + side * 0.3),
              ]);
            }
            indusia.push(kidney);
          } else {
            sori.push(oval(c, r, r, 12));
          }
        }
      }
    }
  }
  const costa: Vec[] = [
    [x0 - segW * k * 0.4, 0],
    [-x0 + segW * k * 0.2, 0],
  ];
  els.push(
    group({ key: "segments" }, [
      many(segs, under.base),
      path(
        veins.flatMap((v) => lined(v)),
        { fill: null, stroke: under.lit, width: 0.012, cap: "round" },
      ),
    ]),
  );
  els.push(stroked(costa, under.shade, 0.05, { key: "costa" }));
  els.push(many(sporangia, toned(sp.color, 0.05), "sporangia"));
  if (indusia.length > 0) {
    els.push(
      group({ key: "indusium" }, [
        many(indusia, sp.indusiumColor),
        walls(indusia, toned(sp.indusiumColor, -0.25), 0.008),
      ]),
    );
  }
  if (sori.length > 0) {
    els.push(many(sori, sp.color, "sori"));
  }
  for (const s of segs) {
    pts.push(...s);
  }
  pts.push(...costa);
  const first = (indusia[0] ?? sori[0] ?? sporangia[0])!;
  const centerOf = (ring: readonly Vec[]): Vec => [
    ring.reduce((n, p) => n + p[0], 0) / ring.length,
    ring.reduce((n, p) => n + p[1], 0) / ring.length,
  ];
  return {
    els: [group({ key: "pinna" }, els)],
    pts,
    anchors: {
      segments: segs[2]?.[8] ?? [0, 0],
      costa: [0, 0],
      sori: centerOf(first),
      indusium: centerOf(first),
      sporangia: centerOf(sporangia[Math.min(5, sporangia.length - 1)]!),
    },
  };
}

/**
 * A spore growing on the soil, `g` from 0 to 3: the spore, magnified in
 * a lens while it is too small to see; its green prothallus, heart
 * shaped, its rhizoids into the soil; the young fern's first frond and
 * root from the notch of the heart; its first fronds as the prothallus
 * withers.
 */
export function drawFernEarly(b: PlantBuild, g: number): Whole {
  const sp = b.spores;
  const fr = b.frond;
  // The frame holds the young fern at 3, its first fronds a few
  // centimeters, seen from a little above the soil.
  const tall = Math.max(fr.length * 0.06, 3);
  const k = SIZE / (tall * 1.5);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const soilW = SIZE * 0.55;
  const depth = tall * 0.4 * k;
  const soil: Vec[] = [
    [-soilW, 0],
    [soilW, 0],
    [soilW, -depth],
    [-soilW, -depth],
  ];
  els.push(filled(soil, SOIL, { key: "soil" }));
  const frame: Vec[] = [...soil, [-soilW, tall * k], [soilW, tall * k]];
  // The soil is named from within it, clear of the plant at its middle.
  const anchors: Record<string, Vec> = { soil: [soilW * 0.7, -depth * 0.5] };
  const green = tonesOf(fr.color);
  // The prothallus: a heart lying on the soil, seen from a little above.
  const pr = (sp.prothallus / 10) * k * smoothstep(clamp((g - 0.4) / 0.8));
  const wither = smoothstep(clamp((g - 2.4) / 0.6));
  if (pr > 0.002) {
    const heart: Vec[] = [];
    for (let q = 0; q <= 32; q++) {
      const th = (q / 32) * TAU;
      const notch =
        1 - 0.45 * libm.exp(-libm.pow((th - Math.PI / 2) / 0.35, 2));
      heart.push([
        pr * 0.55 * notch * libm.cos(th),
        pr * 0.22 * notch * libm.sin(th) + pr * 0.05,
      ]);
    }
    const rh: Vec[][] = [];
    for (let q = 0; q < 9; q++) {
      const x = (q / 8 - 0.5) * pr * 0.5;
      rh.push([
        [x, 0],
        [
          x + (hashed(q, 2) - 0.5) * pr * 0.2,
          -pr * (0.2 + 0.25 * hashed(q, 5)),
        ],
      ]);
    }
    els.push(
      path(
        rh.flatMap((r) => lined(r)),
        {
          key: "rhizoids",
          fill: null,
          stroke: "#d8c9a6",
          width: Math.max(0.006, pr * 0.02),
          cap: "round",
        },
      ),
    );
    els.push(
      filled(heart, mix(green.lit, "#b9a66a", wither * 0.6), {
        key: "prothallus",
        ...(wither > 0 ? { opacity: 1 - wither * 0.6 } : {}),
      }),
    );
    anchors["prothallus"] = [pr * 0.3, pr * 0.05];
    anchors["rhizoids"] = [0, -pr * 0.25];
    pts.push(...heart);
  }
  // The young fern, from the notch: its first root down, its first
  // fronds up, small and fan-shaped, then lobed.
  const young = smoothstep(clamp(g - 1.6));
  if (young > 0) {
    const notch: Vec = [0, pr * 0.2];
    const rootLen = depth * 0.8 * young;
    els.push(
      stroked(
        [
          notch,
          [notch[0] + rootLen * 0.1, notch[1] - rootLen * 0.6],
          [notch[0] - rootLen * 0.05, notch[1] - rootLen],
        ],
        b.root.color,
        0.012,
        { key: "root" },
      ),
    );
    const fronds: Element[] = [];
    const count = g < 2.6 ? 1 : 3;
    for (let q = 0; q < count; q++) {
      const own =
        q === 0 ? young : smoothstep(clamp((g - 2.4 - q * 0.15) / 0.5));
      if (own <= 0) {
        continue;
      }
      const h = tall * k * (q === 0 ? 0.45 : 0.75 - q * 0.1) * own;
      const a = (90 + (q === 0 ? 8 : q === 1 ? -22 : 26)) * DEG;
      const tip: Vec = [notch[0] + libm.cos(a) * h, notch[1] + libm.sin(a) * h];
      fronds.push(stroked([notch, tip], mix(fr.scales, fr.color, 0.4), 0.012));
      // A first frond's blade: a little fan, lobed once grown.
      const r = h * 0.32;
      const blade: Blade = {
        length: r * 1.4,
        width: r * 1.6,
        widest: 0.6,
        base: "cuneate",
        apex: "rounded",
        margin: q === 0 ? "wavy" : "lobed",
        teeth: 0,
        lobes: q === 0 ? 0 : 3,
        sinus: 0.35,
        ears: 0,
      };
      const on = laid(tip, a - 0.1, 1);
      const outline = bladeOutline(blade, 24).map(on);
      fronds.push(filled(outline, green.base));
      pts.push(...outline, tip);
    }
    els.push(group({ key: "youngFern" }, fronds));
    anchors["youngFern"] = [0, tall * k * 0.4 * young];
    anchors["root"] = [0, -rootLen * 0.6];
  }
  // The spore, a speck on the soil at this scale, ringed and shown in
  // a lens above it; then the prothallus it grows into, in the same
  // lens, until the young fern is big enough to see.
  const lens = 1 - smoothstep(clamp((g - 1.8) / 0.4));
  if (lens > 0) {
    const ring: Vec = [0, 0.02];
    const R = SIZE * 0.16;
    const c: Vec = [0, tall * k * 0.55];
    const lensEls: Element[] = [
      path(lined(oval(c, R, R, 48), true), {
        // The lens's ground is the page's, in either theme.
        fill: "background",
        trueColor: false,
        stroke: "#8c8c8c",
        width: 0.012,
      }),
    ];
    const spore = 1 - smoothstep(clamp((g - 0.5) / 0.3));
    if (spore > 0) {
      const sporeR = R * 0.55;
      const tube = smoothstep(clamp(g / 0.5));
      lensEls.push(
        filled(oval(c, sporeR, sporeR * 0.66, 24), sp.color, {
          key: "spore",
          ...(spore < 1 ? { opacity: spore } : {}),
        }),
      );
      if (tube > 0) {
        lensEls.push(
          stroked(
            [
              [c[0] + sporeR * 0.3, c[1] - sporeR * 0.4],
              [c[0] + sporeR * 0.5, c[1] - sporeR * (0.6 + 0.4 * tube)],
            ],
            green.lit,
            sporeR * 0.3,
          ),
        );
      }
      anchors["spore"] = c;
    }
    const heart = smoothstep(clamp((g - 0.5) / 0.5));
    if (heart > 0) {
      // The prothallus magnified, seen from above: a heart, notched,
      // its cushion thicker down its middle, its rhizoids at its foot.
      const h = R * 0.8 * lerp(0.25, 1, smoothstep(clamp((g - 0.5) / 1)));
      const shape: Vec[] = [];
      for (let q = 0; q <= 40; q++) {
        const th = (q / 40) * TAU;
        const notch =
          1 - 0.5 * libm.exp(-libm.pow((th - Math.PI / 2) / 0.32, 2));
        shape.push([
          c[0] + h * 0.62 * notch * libm.cos(th),
          c[1] + h * 0.5 * notch * libm.sin(th) + h * 0.05,
        ]);
      }
      const roots: Vec[][] = [];
      for (let q = 0; q < 7; q++) {
        const x = c[0] + (q / 6 - 0.5) * h * 0.35;
        roots.push([
          [x, c[1] - h * 0.4],
          [
            x + (hashed(q, 4) - 0.5) * h * 0.2,
            c[1] - h * (0.6 + 0.2 * hashed(q, 6)),
          ],
        ]);
      }
      lensEls.push(
        group(
          {
            key: "prothallusMagnified",
            ...(heart < 1 ? { opacity: heart } : {}),
          },
          [
            path(
              roots.flatMap((r) => lined(r)),
              { fill: null, stroke: "#c9b58a", width: 0.01, cap: "round" },
            ),
            filled(shape, green.lit),
            filled(
              oval([c[0], c[1] - h * 0.05], h * 0.12, h * 0.3, 16),
              green.base,
            ),
          ],
        ),
      );
    }
    els.push(
      group({ key: "lens", ...(lens < 1 ? { opacity: lens } : {}) }, [
        path(lined(oval(ring, 0.06, 0.03, 16), true), {
          fill: null,
          stroke: "#8c8c8c",
          width: 0.01,
        }),
        stroked([ring, [c[0], c[1] - R]], "#8c8c8c", 0.008),
        ...lensEls,
      ]),
    );
    pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
  }
  const groundBand: Vec[] = [
    [-soilW, 0],
    [soilW, 0],
    [soilW, -0.04],
    [-soilW, -0.04],
  ];
  els.push(filled(groundBand, "#8a6a4a", { key: "ground" }));
  return {
    els: [group({ key: "gametophyte" }, els)],
    pts: [...pts, ...frame],
    anchors,
    ink: pts,
  };
}

// ----- A sorus cut ------------------------------------------------------------------

/**
 * A sorus cut through its middle, magnified: the segment's blade below
 * with its vein, the receptacle raised over the vein, the sporangia on
 * long stalks from it, each a lens-shaped capsule ringed two-thirds
 * round by its annulus of thick-walled cells, its spores inside; the
 * cover (indusium) over them on a stalk from the receptacle; one ripe
 * sporangium torn open at its lip, its annulus thrown back, its spores
 * flung out.
 */
export function sorusSection(b: PlantBuild): Whole {
  const sp = b.spores;
  if (b.form !== "fern") {
    throw new RenderError(
      `only a fern's spores are made in sori to cut; leave "section" out`,
      "section",
    );
  }
  const W = sp.sorus * 1000 * 1.5;
  const k = 4.4 / W;
  const um = (v: number): number => v * k;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const rand = (i: number, s: number): number => hashed(i, s);
  const lamina = 160;
  const leafT = tonesOf(b.frond.color);
  const yLeaf = -um(W * 0.3);
  // The segment's blade, cut across: its cells in a band.
  const leaf: Vec[] = [
    [-2.2, yLeaf],
    [2.2, yLeaf],
    [2.2, yLeaf - um(lamina)],
    [-2.2, yLeaf - um(lamina)],
  ];
  els.push(filled(leaf, leafT.lit, { key: "blade" }));
  const cells: Vec[][] = [];
  for (let x = -2.2; x < 2.2; x += um(38)) {
    for (let r = 0; r < 4; r++) {
      cells.push(
        cell(x, yLeaf - um(lamina) + um(r * 40), um(36), um(38), um(10)),
      );
    }
  }
  els.push(walls(cells, leafT.base, 0.008));
  anchors["blade"] = [1.6, yLeaf - um(lamina / 2)];
  // The receptacle over the vein, a low mound the sporangia rise from.
  const recW = um(sp.sorus * 1000 * 0.32);
  const mound: Vec[] = through(
    [
      [-recW, yLeaf],
      [-recW * 0.5, yLeaf + um(60)],
      [0, yLeaf + um(80)],
      [recW * 0.5, yLeaf + um(60)],
      [recW, yLeaf],
    ],
    5,
  );
  els.push(filled(mound, leafT.base, { key: "receptacle" }));
  anchors["receptacle"] = [0, yLeaf + um(40)];
  // The sporangia, fanned out from the receptacle on their stalks.
  const S = sp.sporangium;
  const n = 9;
  const stalks: Vec[][] = [];
  const capsules: Element[] = [];
  const annulusCells: Vec[][] = [];
  const spores: Vec[][] = [];
  const sporeR = um(sp.size / 2);
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1) - 0.5;
    const a = (90 - f * 140) * DEG;
    const stalkLen = um(S * (1.1 + 0.35 * rand(i, 3)));
    const from: Vec = [f * recW * 1.3, yLeaf + um(70) * (1 - Math.abs(f))];
    const c: Vec = [
      from[0] + libm.cos(a) * (stalkLen + um(S / 2)),
      from[1] + libm.sin(a) * (stalkLen + um(S / 2)),
    ];
    stalks.push([
      from,
      [from[0] + libm.cos(a) * stalkLen, from[1] + libm.sin(a) * stalkLen],
    ]);
    const torn = i === n - 2;
    const rx = um(S / 2);
    const ry = um(S * 0.42);
    const body = oval(c, ry, rx, 28, a);
    capsules.push(
      filled(body, mix(sp.color, "#f3e7c2", 0.55), {
        ...(torn ? { opacity: 0.55 } : {}),
      }),
    );
    // The annulus: a row of thick-walled cells round two thirds of the
    // rim, from the stalk over the top, ending at the lip (stomium).
    const cellsN = Math.max(6, sp.annulus);
    for (let m = 0; m < cellsN; m++) {
      const t0 = a + Math.PI + 0.55 + (m / cellsN) * (TAU * 0.66);
      const t1 = t0 + (TAU * 0.66) / cellsN;
      const flip = torn ? 0.9 : 0;
      const at = (t: number, rr: number): Vec => {
        const tt = t - flip * (t - (a + Math.PI));
        return [
          c[0] + libm.cos(tt) * rr * (1 + flip * 0.2),
          c[1] + libm.sin(tt) * rr * (1 + flip * 0.2),
        ];
      };
      annulusCells.push([
        at(t0, rx * 1.02),
        at(t1, rx * 1.02),
        at(t1, rx * 0.8),
        at(t0, rx * 0.8),
      ]);
    }
    if (!torn) {
      // The spores inside, as many as the cut meets, packed.
      for (let m = 0; m < 14; m++) {
        const rr = rx * 0.62 * Math.sqrt(rand(i * 20 + m, 7));
        const th = rand(i * 20 + m, 11) * TAU;
        spores.push(
          oval(
            [c[0] + libm.cos(th) * rr, c[1] + libm.sin(th) * rr],
            sporeR,
            sporeR * 0.68,
            10,
            th,
          ),
        );
      }
    } else {
      for (let m = 0; m < 10; m++) {
        const d = rx * (1.3 + 1.6 * rand(m, 13));
        const th = a + (rand(m, 17) - 0.3) * 1.6;
        spores.push(
          oval(
            [c[0] + libm.cos(th) * d, c[1] + libm.sin(th) * d],
            sporeR,
            sporeR * 0.68,
            10,
            th,
          ),
        );
      }
      anchors["stomium"] = [c[0] + libm.cos(a) * rx, c[1] + libm.sin(a) * rx];
    }
    if (i === 2) {
      anchors["sporangium"] = c;
      anchors["annulus"] = [
        c[0] + libm.cos(a + Math.PI / 2) * rx * 0.9,
        c[1] + libm.sin(a + Math.PI / 2) * rx * 0.9,
      ];
    }
  }
  els.push(
    path(
      stalks.flatMap((s) => lined(s)),
      {
        key: "stalks",
        fill: null,
        stroke: mix(sp.color, "#e8dcb0", 0.4),
        width: um(S * 0.09),
        cap: "round",
      },
    ),
  );
  els.push(group({ key: "sporangia" }, capsules));
  els.push(
    group({ key: "annulus" }, [
      many(annulusCells, toned(sp.color, -0.25)),
      walls(annulusCells, toned(sp.color, -0.45), 0.008),
    ]),
  );
  els.push(many(spores, toned(sp.color, -0.1), "spores"));
  anchors["spores"] = spores[3] !== undefined ? spores[3][0]! : [0, 0];
  // The cover over them, on its stalk from the receptacle: an umbrella
  // in this cut, thick at the middle and thin at its rim.
  if (sp.indusium === "reniform") {
    const top = yLeaf + um(S * 3.4);
    const span = um(sp.sorus * 1000 * 0.62);
    const shield: Vec[] = through(
      [
        [-span, top - um(S * 0.9)],
        [-span * 0.6, top - um(S * 0.15)],
        [0, top + um(30)],
        [span * 0.6, top - um(S * 0.15)],
        [span, top - um(S * 0.9)],
        [span * 0.6, top - um(S * 0.3)],
        [0, top - um(40)],
        [-span * 0.6, top - um(S * 0.3)],
      ],
      5,
      true,
    );
    els.push(
      group({ key: "indusium" }, [
        stroked(
          [
            [0, yLeaf + um(80)],
            [0, top - um(40)],
          ],
          sp.indusiumColor,
          um(40),
        ),
        filled(shield, sp.indusiumColor),
      ]),
    );
    anchors["indusium"] = [span * 0.7, top - um(S * 0.4)];
  }
  const pts: Vec[] = [
    [-2.2, yLeaf - um(lamina) - 0.1],
    [2.2, yLeaf + um(S * 3.8)],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}
