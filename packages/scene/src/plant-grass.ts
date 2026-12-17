/**
 * A grass (plant.ts, `form: "grass"`), as a cereal grows: a jointed
 * stem (culm), its leaves in two ranks, each a sheath wrapping the stem
 * from its node and a long strap of a blade, parallel-veined, from the
 * ligule at its top; its flowers in spikelets, a cereal's male ones in
 * the tassel at its top and its female ones in an ear held in a leaf's
 * axil, wrapped in husks, their silks hanging out of its tip; brace
 * roots from its lowest nodes. `grow` takes it from its grain (0)
 * through germination (1), the seedling's first leaves out of its
 * coleoptile (2), the leafy plant (3), the stem shooting up (4), the
 * tassel shedding pollen and the silks out (5), to the ears ripe, the
 * husks and silks dried (6). Short of water (`wilt`) its blades roll
 * up, their bulliform cells shrinking; `light` turns its blades to face
 * a light and bends its top toward it.
 *
 * Up close: `organ: "leaf"` lays a leaf out, sheath, ligule and blade;
 * `organ: "flower"` a tassel's spikelets shedding pollen beside the
 * ear's silks; `organ: "fruit"` the ear, husks peeled back; `organ:
 * "seed"` the grain, and with `grow` 0 to 3 it germinating. Cut: the
 * blade across, its veins in their wreaths (Kranz anatomy, in a C4
 * grass); the stem across, its bundles scattered through it; the grain
 * down its middle.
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
  band,
  DEG,
  hashed,
  lined,
  litness,
  nearOf,
  oval,
  pageOf,
  TAU,
  through,
  viewOf,
} from "./plant-geom.ts";
import type { Drawn } from "./plant-organs.ts";
import { drawRoots, filled, SOIL, shadeOf, stroked } from "./plant-organs.ts";
import {
  cell,
  CHLOROPLAST,
  many,
  PHLOEM,
  walls,
  WALL,
  XYLEM,
} from "./plant-sections.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";
import { drawCerealHead } from "./plant-cereal.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

/** A stage's share of the grown grass's height. */
export function grassHeightAt(g: number): number {
  const stops = [0, 0, 0.012, 0.18, 0.8, 1, 1];
  const i = clamp(Math.floor(g), 0, 5);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/** The ground band's thickness and color, as a herb's. */
const GROUND_BAND = 0.048;
const GROUND = "#8a6a4a";

/** The stem's share of the plant's height, the tassel above it. */
export const STEM_SHARE = 0.85;

/** Where node `i` of `n` stands, over the stem's height: the lowest internodes short, lengthening upward. */
function nodeAt(i: number, n: number): number {
  return LEAFY * libm.pow((i + 1) / n, 1.25);
}

/** The stem's leafy share; above it the top internode holds the tassel up clear of the leaves. */
const LEAFY = 0.8;

/**
 * A leaf's blade length at node `i` of `n`, over the longest's: longest
 * two thirds of the way up, near the ear (Fan et al. 2021: leaf 14 of
 * 21), the lowest and the topmost about half as long or less.
 */
function bladeShare(i: number, n: number): number {
  const f = (i + 0.5) / n;
  return f < 0.67
    ? lerp(0.3, 1, smoothstep(f / 0.67))
    : lerp(1, 0.45, (f - 0.67) / 0.33);
}

/** Which node holds the ear: the one two thirds of the way up the leaves. */
export function earNode(n: number): number {
  return Math.max(0, Math.round(n * 0.62) - 1);
}

/** A blade as it stands: grown, rolled, turned toward a light. */
interface BladeKey {
  readonly b: PlantBuild;
  readonly i: number;
  /** What its stage makes of it: how grown, the stem's height, cm, how dry. */
  readonly grow: {
    readonly grown: number;
    readonly height: number;
    readonly dry: number;
  };
  readonly wilt: number;
  readonly light: number | null;
}

/** A leaf's azimuth round the stem: two ranks, turned a little off the view's plane. */
function azimuthOf(i: number): number {
  const rank = i % 2 === 0 ? 1 : -1;
  return (rank > 0 ? 0 : Math.PI) + (hashed(i, 3) - 0.5) * 70 * DEG + 20 * DEG;
}

/**
 * Leaf `i`'s blade in the world: from its collar on the stem it rises
 * steeply, arches out and hangs its tip, in its rank's plane; its face
 * turned up and toward the viewer, and toward a light.
 */
function bladeOf(q: BladeKey): {
  line: V3[];
  side: V3[];
  width: number[];
  face: V3;
} {
  const { b, i } = q;
  const n = b.stem.nodes;
  const lf = b.leaf;
  const H = q.grow.height;
  const z = nodeAt(i, n) * H;
  const collar: V3 = [0, 0, Math.min(z + lf.petiole * q.grow.grown, H)];
  const az = azimuthOf(i);
  const out: V3 = [libm.cos(az), libm.sin(az), 0];
  const L =
    lf.length * bladeShare(i, n) * q.grow.grown * (0.9 + 0.2 * hashed(i, 7));
  const N = 18;
  const line: V3[] = [collar];
  const f = (i + 0.5) / n;
  const h0 = (lerp(45, 72, f) + (hashed(i, 5) - 0.5) * 14) * DEG;
  const h1 =
    (lerp(-75, -25, f) + (hashed(i, 6) - 0.5) * 24 - q.wilt * 20) * DEG;
  let p = collar;
  for (let j = 0; j < N; j++) {
    const u = (j + 0.5) / N;
    const h = lerp(h0, h1, libm.pow(u, 1.5));
    const d = add3(scale3(out, libm.cos(h)), [0, 0, libm.sin(h)]);
    p = add3(p, scale3(d, L / N));
    line.push([p[0], p[1], Math.max(p[2], 0.3)]);
  }
  const face0 = norm3([0, -0.55, 0.85]);
  const face =
    q.light === null
      ? face0
      : norm3(
          add3(scale3(face0, 0.3), [
            libm.sin(q.light * 70 * DEG),
            -0.3,
            libm.cos(q.light * 70 * DEG),
          ]),
        );
  const side: V3[] = [];
  const width: number[] = [];
  // A rolled blade is narrower by as much as its bulliform cells let it curl.
  const roll = 1 - 0.65 * q.wilt;
  for (let j = 0; j <= N; j++) {
    const a = line[Math.max(0, j - 1)]!;
    const c = line[Math.min(N, j + 1)]!;
    const t = norm3([c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    side.push(norm3(cross3(t, face)));
    width.push(lf.width * q.grow.grown * strap(j / N) * roll);
  }
  return { line, side, width, face };
}

/** A strap's width along it, over its widest: narrow at the ligule, widest a third of the way, tapering to a point. */
function strap(u: number): number {
  return u < 0.1
    ? lerp(0.6, 0.92, u / 0.1)
    : u < 0.38
      ? lerp(0.92, 1, (u - 0.1) / 0.28)
      : lerp(1, 0, libm.pow((u - 0.38) / 0.62, 1.5));
}

function drawBlade(w: View, q: BladeKey): Drawn {
  const { b } = q;
  const lf = b.leaf;
  const sh = bladeOf(q);
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let j = 0; j < sh.line.length; j++) {
    const h = sh.width[j]! / 2;
    left.push(pageOf(w, add3(sh.line[j]!, scale3(sh.side[j]!, h))));
    right.push(pageOf(w, add3(sh.line[j]!, scale3(sh.side[j]!, -h))));
  }
  const ring = [...left, ...right.reverse()];
  const upper = dot3(sh.face, w.look.v) > 0;
  const color =
    q.grow.dry > 0 ? mix(lf.color, "#c9b27a", q.grow.dry) : lf.color;
  const tone = shadeOf(
    upper ? color : mix(color, lf.under, 0.6),
    litness(sh.face),
  );
  const mid = sh.line.map((p) => pageOf(w, p));
  return {
    els: [
      group({ key: `blade${q.i}` }, [
        filled(ring, tone),
        stroked(
          mid.slice(0, -3),
          toned(tone, 0.12),
          Math.max(0.003, lf.width * w.k * 0.07),
        ),
      ]),
    ],
    pts: ring,
    near: nearOf(w, sh.line[6]!),
  };
}

/** The tassel at the top: a central spike and its branches, anthers hanging from them while it sheds. */
function drawTassel(
  w: View,
  b: PlantBuild,
  top: V3,
  grown: number,
  shed: number,
  dry: number,
): Drawn {
  const fl = b.flower;
  const L = fl.length * grown;
  const color = mix(fl.color, "#c9a86a", dry);
  const spike: Vec[] = [
    pageOf(w, top),
    pageOf(w, [top[0], top[1], top[2] + L]),
  ];
  const branches: Vec[][] = [];
  const n = Math.max(2, fl.parts);
  for (let i = 0; i < n; i++) {
    const z = top[2] + L * lerp(0.02, 0.32, i / (n - 1));
    const az = i * 137.5 * DEG;
    const len = L * lerp(0.7, 0.35, i / (n - 1));
    const a = lerp(35, 55, hashed(i, 3)) * DEG;
    const pts: Vec[] = [];
    for (let j = 0; j <= 5; j++) {
      const u = j / 5;
      pts.push(
        pageOf(w, [
          top[0] + libm.cos(az) * libm.sin(a) * len * u,
          top[1] + libm.sin(az) * libm.sin(a) * len * u,
          z + libm.cos(a) * len * u - u * u * 0.3 * len,
        ]),
      );
    }
    branches.push(pts);
  }
  const width = Math.max(0.004, b.stem.width * w.k * 0.3);
  const els: Element[] = [
    path([...lined(spike), ...branches.flatMap((p) => lined(p))], {
      key: "tassel",
      fill: null,
      stroke: color,
      width,
      cap: "round",
    }),
  ];
  if (shed > 0) {
    const anthers: Vec[][] = [];
    for (const [i, br] of [spike, ...branches].entries()) {
      for (let j = 1; j < br.length; j++) {
        if (hashed(i * 10 + j, 5) > 0.6) {
          continue;
        }
        const p = br[j]!;
        anthers.push([p, [p[0] + 0.001, p[1] - width * 3 * shed]]);
      }
    }
    els.push(
      path(
        anthers.flatMap((a) => lined(a)),
        {
          key: "anthers",
          fill: null,
          stroke: fl.antherColor,
          width: width * 0.9,
          cap: "round",
        },
      ),
    );
  }
  return { els, pts: [...spike, ...branches.flat()], near: 0 };
}

/** An ear in its leaf's axil: its husks round it, its silks out of its tip. */
function drawEar(
  w: View,
  b: PlantBuild,
  at: V3,
  az: number,
  grown: number,
  silk: number,
  dry: number,
): Drawn {
  const fr = b.fruit;
  const L = fr.length * 1.15 * grown;
  const W = fr.width * 1.2 * grown;
  const a = 25 * DEG;
  const d: V3 = [
    libm.cos(az) * libm.sin(a),
    libm.sin(az) * libm.sin(a),
    libm.cos(a),
  ];
  const base = add3(
    at,
    scale3([libm.cos(az), libm.sin(az), 0], b.stem.width * 0.6),
  );
  const p0 = pageOf(w, base);
  const p1 = pageOf(w, add3(base, scale3(d, L)));
  const [dx, dy] = [p1[0] - p0[0], p1[1] - p0[1]];
  const l = Math.hypot(dx, dy) || 1;
  const nrm: Vec = [-dy / l, dx / l];
  const edge = (s: number): Vec[] =>
    Array.from({ length: 9 }, (_, j): Vec => {
      const u = j / 8;
      const h =
        W * w.k * 0.5 * libm.pow(libm.sin(Math.PI * clamp(0.1 + u * 0.9)), 0.6);
      return [p0[0] + dx * u + nrm[0] * h * s, p0[1] + dy * u + nrm[1] * h * s];
    });
  const shape = through([...edge(1), ...edge(-1).reverse()], 2, true);
  const husk = mix(fr.husk, "#cdb68a", dry);
  const els: Element[] = [filled(shape, shadeOf(husk, 0.4), { key: "ear" })];
  if (silk > 0) {
    const silks: Vec[][] = [];
    const sl = Math.min(b.flower.style, fr.length) * 0.6 * silk * w.k;
    const a0 = libm.atan2(dy, dx);
    for (let s = 0; s < 7; s++) {
      const a2 = a0 + (s - 3) * 0.14;
      silks.push(
        through(
          [
            p1,
            [p1[0] + libm.cos(a2) * sl * 0.5, p1[1] + libm.sin(a2) * sl * 0.5],
            [
              p1[0] + libm.cos(a2 - 0.6) * sl,
              p1[1] + libm.sin(a2 - 0.6) * sl - sl * 0.4,
            ],
          ],
          3,
        ),
      );
    }
    els.push(
      path(
        silks.flatMap((s) => lined(s)),
        {
          key: "silks",
          fill: null,
          stroke: mix(b.flower.stigmaColor, "#7a4a2a", dry),
          width: Math.max(0.0025, W * w.k * 0.05),
          cap: "round",
        },
      ),
    );
  }
  return { els: [group({ key: "ears" }, els)], pts: shape, near: 0 };
}

/** How far a gust moves a point at height `z` on a stem `H` tall, sideways, cm. */
function swayAt(z: number, H: number, bend: number): number {
  return bend * H * 0.14 * libm.pow(z / Math.max(H, 1e-6), 2);
}

/**
 * A grass's tillers: shoots from the buds at its base beside the main
 * one, each a culm with its own leaves and head. They are drawn as the
 * main culm is, behind it, a little shorter, leaning out either side
 * and turned so their leaves face another way.
 */
function tillered(
  els: Element[],
  pts: Vec[],
  anchors: Record<string, Vec>,
  ground: number,
  b: PlantBuild,
): void {
  const culm = els.splice(ground);
  const shoots: Element[] = [];
  const main = [...pts];
  const n = b.stem.tillers;
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const step = Math.floor(i / 2) + 1;
    const lean = side * (7 + 6 * (step - 1)) * DEG;
    const s = Math.max(0.7, 0.95 - 0.05 * step);
    // Every other one mirrored, its leaves the other way round.
    const flip = i % 4 < 2 ? -1 : 1;
    shoots.push(
      group({ rotate: -lean / DEG, scale: [flip * s, s] }, [group({}, culm)]),
    );
    const [c, sn] = [libm.cos(-lean), libm.sin(-lean)];
    for (const [x, y] of main) {
      const [px, py] = [flip * s * x, s * y];
      pts.push([px * c - py * sn, px * sn + py * c]);
    }
    if (i === 0) {
      const top = anchors["top"]!;
      const [px, py] = [flip * s * top[0], s * top[1]];
      anchors["tillers"] = [(px * c - py * sn) * 0.6, (px * sn + py * c) * 0.6];
    }
  }
  els.push(group({ key: "tillers" }, shoots), ...culm);
}

/** Water standing over the ground, a paddy's, `root.water` deep: clear, the stems' feet seen through it. */
function flooded(els: Element[], pts: Vec[], b: PlantBuild, w: View): void {
  let [x0, x1] = [Infinity, -Infinity];
  for (const [x] of pts) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
  }
  const side = Math.max(Math.abs(x0), Math.abs(x1), b.size * 0.2 * w.k) * 1.05;
  const d = b.root.water * w.k;
  const sheet: Vec[] = [
    [-side, 0],
    [side, 0],
    [side, d],
    [-side, d],
  ];
  els.push(filled(sheet, "#6f9fc0", { key: "water", opacity: 0.45 }));
  els.push(
    stroked(
      [
        [-side, d],
        [side, d],
      ],
      "#9cc4dc",
      Math.max(d * 0.08, 0.004),
      { key: "waterSurface" },
    ),
  );
  pts.push(...sheet);
}

/** The whole grass at its state. */
export function drawGrass(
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
  const n = b.stem.nodes;
  const H = b.size * STEM_SHARE * grassHeightAt(g);
  // A light bends the top toward it.
  const toward = st.light === null ? 0 : libm.sin(25 * DEG * st.light);
  const shift = (z: number): number =>
    swayAt(z, H, st.bend) +
    toward * H * 0.35 * libm.pow(z / Math.max(H, 1e-6), 2.5);
  // Leaves out in order up the stem, as many as its stage has shown.
  const shown = clamp((g - 1.7) / 3.1) * n;
  const dry = smoothstep(clamp((g - 5.4) / 0.6));
  const els: Element[] = [];
  const reach = Math.max(b.leaf.length * 0.9, b.size * 0.25) * w.k;
  els.push(
    ...keep(
      "grassGround",
      { b, reach, roots, grow: roots ? smoothstep(clamp((g - 0.6) / 4)) : 0 },
      (q) => {
        const out: Element[] = [];
        const ps: Vec[] = [];
        const w = viewOf(q.b);
        let side = q.reach;
        if (q.roots) {
          const full = drawRoots(w, [0, 0], q.b.root, 1, q.b.stem.width, false);
          let depth = q.b.root.depth * w.k * 1.08;
          for (const [x, y] of full.pts) {
            side = Math.max(side, Math.abs(x) * 1.06);
            depth = Math.max(depth, -y * 1.04);
          }
          const soil: Vec[] = [
            [-side, 0],
            [side, 0],
            [side, -depth],
            [-side, -depth],
          ];
          out.push(filled(soil, SOIL, { key: "soil" }));
          ps.push(...soil);
          if (q.grow > 0) {
            const r = drawRoots(
              w,
              [0, 0],
              q.b.root,
              q.grow,
              q.b.stem.width,
              false,
            );
            out.push(...r.els);
            ps.push(...r.pts);
          }
        }
        const strip: Vec[] = [
          [-side, 0],
          [side, 0],
          [side, -GROUND_BAND],
          [-side, -GROUND_BAND],
        ];
        out.push(filled(strip, GROUND, { key: "ground" }));
        ps.push(...strip);
        return { els: out, pts: ps, near: 0 };
      },
    ),
  );
  const ground = els.length;
  const anchors: Record<string, Vec> = { base: [0, 0] };
  if (H * w.k < 0.003) {
    return { els, pts, anchors };
  }
  const stemLine: Vec[] = [];
  for (let j = 0; j <= 16; j++) {
    const z = (j / 16) * H;
    stemLine.push(pageOf(w, [shift(z), 0, z]));
  }
  const stemW = Math.max(
    b.stem.width * w.k * lerp(0.4, 1, grassHeightAt(g)),
    0.004,
  );
  const stemEl = filled(
    band(stemLine, stemW, stemW * 0.55),
    shadeOf(b.stem.color, 0.1),
    { key: "stem" },
  );
  pts.push(...stemLine);
  const back: Element[] = [];
  const front: Element[] = [];
  const sheaths: Vec[][] = [];
  let bladeAnchor: Vec | undefined;
  for (let i = 0; i < n; i++) {
    const grown = smoothstep(clamp(shown - i));
    if (grown <= 0) {
      continue;
    }
    const z = nodeAt(i, n) * H;
    const top = Math.min(z + b.leaf.petiole * grown, H);
    sheaths.push([
      pageOf(w, [shift(z), 0, z]),
      pageOf(w, [shift(top), 0, top]),
    ]);
    const q: BladeKey = {
      b,
      i,
      grow: { grown, height: H, dry: dry * (i < n * 0.5 ? 1 : 0.6) },
      wilt: st.wilt,
      light: st.light,
    };
    const blade = keep(`blade${i}`, q, (x) => drawBlade(w, x));
    // A blade moves with the stem at its collar.
    const dx = shift(top) * w.k;
    const angle =
      -libm.atan(st.bend * 0.28 * (top / Math.max(H, 1e-6))) * (180 / Math.PI);
    const el =
      dx === 0 && angle === 0
        ? group({}, blade)
        : group({ at: [dx, 0] }, [
            group({ pivot: pageOf(w, [0, 0, top]), rotate: angle }, blade),
          ]);
    (libm.sin(azimuthOf(i)) > 0 ? back : front).push(el);
    if (i === Math.floor(n * 0.45)) {
      const p = pageOf(w, bladeOf(q).line[9]!);
      bladeAnchor = [p[0] + dx, p[1]];
    }
  }
  if (back.length > 0) {
    els.push(group({ key: "leaves" }, back));
  }
  els.push(stemEl);
  if (sheaths.length > 0) {
    els.push(
      path(
        sheaths.flatMap((s) => lined(s)),
        {
          key: "sheaths",
          fill: null,
          stroke: shadeOf(b.leaf.color, 0.05),
          width: stemW * 1.25,
          cap: "butt",
        },
      ),
    );
  }
  // Brace roots from the lowest nodes, arching down into the ground.
  const braceGrown = smoothstep(clamp((g - 3.6) / 1));
  if (b.root.brace > 0 && braceGrown > 0) {
    const braces: Vec[][] = [];
    for (let k = 0; k < b.root.brace; k++) {
      const z =
        b.stem.width * (1.2 + k * 1.6) * Math.min(1, H / (b.size * 0.5));
      for (let s = 0; s < 6; s++) {
        const az = (s / 6) * TAU + k;
        const out = (b.stem.width * 1.2 + z * 1.1) * braceGrown;
        const c: V3 = [libm.cos(az), libm.sin(az), 0];
        braces.push(
          through(
            [
              pageOf(w, add3([shift(z), 0, z], scale3(c, b.stem.width * 0.5))),
              pageOf(
                w,
                add3(
                  [0, 0, z * lerp(1, 0.6, braceGrown)],
                  scale3(c, out * 0.6),
                ),
              ),
              pageOf(w, add3([0, 0, z * (1 - braceGrown)], scale3(c, out))),
            ],
            4,
          ),
        );
      }
    }
    els.push(
      path(
        braces.flatMap((r) => lined(r)),
        {
          key: "braceRoots",
          fill: null,
          stroke: mix(b.root.color, "#b4546a", 0.25),
          width: Math.max(0.003, b.stem.width * w.k * 0.22),
          cap: "round",
        },
      ),
    );
    anchors["braceRoots"] = braces[1]!.at(-3)!;
  }
  // The ear, from stage 4, silked by 5, ripe at 6.
  const tasseled = b.flower.inflorescence === "tassel";
  const eg = tasseled ? smoothstep(clamp((g - 4.2) / 1.0)) : 0;
  if (eg > 0) {
    const e = earNode(n);
    const z = nodeAt(e, n) * H;
    const ear = drawEar(
      w,
      b,
      [shift(z), 0, z],
      // Toward the viewer, beside the stem, so its leaves do not hide it.
      -Math.PI / 2 + (azimuthOf(e) > Math.PI / 2 ? -0.5 : 0.5),
      eg,
      smoothstep(clamp((g - 4.6) / 0.4)),
      dry,
    );
    front.push(...ear.els);
    pts.push(...ear.pts);
    anchors["ear"] = ear.pts[Math.floor(ear.pts.length / 4)]!;
    if (g >= 4.6) {
      anchors["silks"] = ear.pts[Math.floor(ear.pts.length / 2)]!;
    }
  }
  if (front.length > 0) {
    els.push(group({ key: back.length > 0 ? "leavesNear" : "leaves" }, front));
  }
  // The tassel, out of the top from 4.3, shedding pollen at 5.
  const tg = smoothstep(clamp((g - 4.3) / 0.6));
  if (tg > 0 && !tasseled) {
    // A small-grain cereal's head instead: out of the flag leaf's sheath
    // (heading) from 4.3, in flower at 5, filling and nodding after,
    // ripe and dry at 6.
    const head = drawCerealHead(w, b, pageOf(w, [shift(H), 0, H]), {
      grown: tg,
      shed:
        smoothstep(clamp((g - 4.8) / 0.3)) *
        (1 - smoothstep(clamp((g - 5.2) / 0.3))),
      fill: smoothstep(clamp((g - 5) / 0.8)),
      dry,
    });
    els.push(...head.els);
    pts.push(...head.pts);
    anchors[b.flower.inflorescence] =
      head.pts[Math.floor(head.pts.length * 0.4)]!;
  } else if (tg > 0) {
    const t = drawTassel(
      w,
      b,
      [shift(H), 0, H],
      tg,
      smoothstep(clamp((g - 4.8) / 0.3)) * (1 - dry),
      dry,
    );
    els.push(...t.els);
    pts.push(...t.pts);
    anchors["tassel"] = pageOf(w, [
      shift(H),
      0,
      H + b.flower.length * tg * 0.7,
    ]);
  }
  anchors["stem"] = pageOf(w, [shift(H * 0.3), 0, H * 0.3]);
  anchors["top"] = pageOf(w, [
    shift(H),
    0,
    H + (tg > 0 ? b.flower.length * tg : 0),
  ]);
  if (b.stem.tillers > 0) {
    tillered(els, pts, anchors, ground, b);
  }
  if (b.root.water > 0) {
    flooded(els, pts, b, w);
  }
  if (bladeAnchor !== undefined) {
    anchors["blade"] = bladeAnchor;
  }
  if (sheaths.length > 1) {
    const s = sheaths[1]!;
    anchors["sheath"] = [(s[0]![0] + s[1]![0]) / 2, (s[0]![1] + s[1]![1]) / 2];
  }
  if (roots) {
    anchors["roots"] = [0, -b.root.depth * w.k * 0.45];
  }
  return { els, pts, anchors };
}

// ----- Up close ---------------------------------------------------------------------

const SIZE = 4;

/** A leaf laid out: its sheath below, the ligule and auricles at the collar, the strap of its blade above, parallel-veined. */
export function drawGrassLeaf(b: PlantBuild): Whole {
  const lf = b.leaf;
  const k = SIZE / (lf.petiole + lf.length);
  const y0 = -SIZE / 2;
  const els: Element[] = [];
  const t = tonesOf(lf.color);
  const sw = lf.width * 0.55 * k;
  const ys = y0 + lf.petiole * k;
  const sheath: Vec[] = [
    [-sw * 0.5, y0],
    [sw * 0.5, y0],
    [sw * 0.55, ys],
    [-sw * 0.55, ys],
  ];
  els.push(filled(sheath, t.shade, { key: "sheath" }));
  const n = 48;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let j = 0; j <= n; j++) {
    const u = j / n;
    const h = lf.width * k * 0.5 * strap(u);
    // Its margins ripple where they are wavy, as a maize blade's are.
    const wave =
      lf.margin === "wavy" && u > 0.1 && u < 0.85
        ? libm.sin(u * 70) * h * 0.05
        : 0;
    const y = ys + u * lf.length * k;
    left.push([-h - wave, y]);
    right.push([h + wave, y]);
  }
  const blade = [...left, ...right.reverse()];
  els.push(filled(blade, t.base, { key: "blade" }));
  const veins: Vec[][] = [];
  const count = Math.min(lf.veins, Math.floor((lf.width * k) / 0.045));
  for (let v = 1; v < count; v++) {
    const f = v / count - 0.5;
    if (Math.abs(f) < 0.04) {
      continue;
    }
    veins.push(
      Array.from({ length: 13 }, (_, j): Vec => {
        const u = j / 12;
        return [
          f * lf.width * k * strap(u) * 0.9,
          ys + u * lf.length * k * 0.98,
        ];
      }),
    );
  }
  els.push(
    path(
      veins.flatMap((l) => lined(l)),
      { key: "veins", fill: null, stroke: t.shade, width: 0.008, cap: "round" },
    ),
  );
  els.push(
    stroked(
      [
        [0, y0],
        [0, ys + lf.length * k * 0.88],
      ],
      mix(lf.color, "#f2f0d8", 0.55),
      Math.max(0.02, lf.width * k * 0.06),
      { key: "midrib" },
    ),
  );
  els.push(
    filled(
      [
        [-sw * 0.5, ys - 0.01],
        [sw * 0.5, ys - 0.01],
        [sw * 0.42, ys + 0.05],
        [-sw * 0.42, ys + 0.05],
      ],
      "#efe9cf",
      { key: "ligule" },
    ),
  );
  els.push(
    group({ key: "auricles" }, [
      filled(
        oval([-lf.width * k * 0.4, ys + 0.02], 0.06, 0.035, 10),
        mix(lf.color, "#efe9cf", 0.6),
      ),
      filled(
        oval([lf.width * k * 0.4, ys + 0.02], 0.06, 0.035, 10),
        mix(lf.color, "#efe9cf", 0.6),
      ),
    ]),
  );
  return {
    els: [group({ key: "leaf" }, els)],
    pts: [...blade, ...sheath],
    anchors: {
      sheath: [sw * 0.3, (y0 + ys) / 2],
      ligule: [0, ys + 0.02],
      auricles: [lf.width * k * 0.42, ys + 0.02],
      blade: [lf.width * k * 0.3, ys + lf.length * k * 0.35],
      veins: [lf.width * k * 0.2, ys + lf.length * k * 0.55],
      midrib: [0, ys + lf.length * k * 0.7],
      tip: [0, ys + lf.length * k],
    },
  };
}

/**
 * The flowers: left, a tassel branch's spikelets in pairs, their
 * glumes, their anthers hanging out on their filaments as it sheds;
 * right, the young ear's tip in its husks, the silks streaming out.
 */
export function drawGrassFlower(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // A spikelet's length sets the scale: four pairs to the branch.
  const sp = 0.8;
  const k = sp / fl.width;
  const x0 = -1.1;
  els.push(
    stroked(
      [
        [x0, -2],
        [x0, 2],
      ],
      toned(fl.color, -0.1),
      0.05,
      { key: "branch" },
    ),
  );
  const glumes: Vec[][] = [];
  const anthers: Vec[][] = [];
  const filaments: Vec[][] = [];
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const c: Vec = [x0 + side * 0.3, -1.5 + i * 1.0 + (side > 0 ? 0.35 : 0)];
      glumes.push(oval(c, sp * 0.2, sp * 0.5, 14, side * 0.25));
      if (open > 0) {
        for (let a = 0; a < 3; a++) {
          const from: Vec = [c[0] + (a - 1) * 0.06, c[1] - sp * 0.2];
          const to: Vec = [
            from[0] + side * 0.12 + (a - 1) * 0.08,
            from[1] - 0.45 * open,
          ];
          filaments.push([from, to]);
          const al = fl.anther * k * 0.5;
          anthers.push(oval([to[0], to[1] - al], al * 0.3, al, 8));
        }
      }
    }
  }
  els.push(many(glumes, mix(fl.color, b.leaf.color, 0.35), "glumes"));
  if (open > 0) {
    els.push(
      path(
        filaments.flatMap((f) => lined(f)),
        {
          key: "filaments",
          fill: null,
          stroke: "#e8e0c0",
          width: 0.012,
          cap: "round",
        },
      ),
    );
    els.push(many(anthers, fl.antherColor, "anthers"));
    anchors["anthers"] = anthers[4]![0]!;
  }
  anchors["spikelet"] = glumes[2]![3]!;
  anchors["glumes"] = glumes[5]![10]!;
  const ex = 1.0;
  const husk: Vec[] = through(
    [
      [ex - 0.45, -2],
      [ex - 0.5, -0.6],
      [ex - 0.28, 0.6],
      [ex, 1.0],
      [ex + 0.28, 0.6],
      [ex + 0.5, -0.6],
      [ex + 0.45, -2],
    ],
    5,
  );
  els.push(filled(husk, b.fruit.husk, { key: "husk" }));
  const silks: Vec[][] = [];
  for (let s = 0; s < 14; s++) {
    const a = (90 + (s - 6.5) * 6) * DEG;
    const len = (0.9 + 0.35 * hashed(s, 3)) * (0.3 + 0.7 * open);
    silks.push(
      through(
        [
          [ex, 0.95],
          [ex + libm.cos(a) * len * 0.5, 0.95 + libm.sin(a) * len * 0.5],
          [
            ex + libm.cos(a) * len + (s - 6.5) * 0.03,
            0.95 + libm.sin(a) * len * 0.7 - 0.25,
          ],
        ],
        4,
      ),
    );
  }
  els.push(
    path(
      silks.flatMap((s) => lined(s)),
      {
        key: "silks",
        fill: null,
        stroke: fl.stigmaColor,
        width: 0.016,
        cap: "round",
      },
    ),
  );
  anchors["husk"] = [ex + 0.3, -1];
  anchors["silks"] = silks[10]!.at(-1)!;
  return {
    els: [group({ key: "spikelets" }, els)],
    pts: [
      ...glumes.flat(),
      ...anthers.flat(),
      ...husk,
      ...silks.flat(),
      [-1.8, -2],
    ],
    anchors,
  };
}

/** The ear, its husks peeled back: its kernels in rows round the cob, its silks' dry remains at the tip. */
export function drawEarClose(b: PlantBuild): Whole {
  const fr = b.fruit;
  const k = SIZE / (fr.length * 1.3);
  const L = fr.length * k;
  const R = (fr.width / 2) * k;
  const y0 = -L * 0.5;
  const els: Element[] = [];
  const husks: Vec[][] = [];
  for (const s of [-1, 1]) {
    husks.push(
      through(
        [
          [0, y0 - 0.05],
          [s * R * 1.5, y0 - L * 0.08],
          [s * R * 2.4, y0 - L * 0.3],
          [s * R * 2.0, y0 - L * 0.34],
          [s * R * 0.6, y0 - L * 0.05],
        ],
        4,
        true,
      ),
    );
  }
  els.push(many(husks, mix(fr.husk, "#cdb68a", 0.5), "husks"));
  const rows = Math.max(4, fr.rows);
  const kernelL = b.seed.width * k;
  const down = Math.max(4, Math.floor(L / kernelL));
  const near: Vec[][] = [];
  const side: Vec[][] = [];
  for (let r = 0; r < rows; r++) {
    const th = -Math.PI / 2 + ((r + 0.5) / rows) * TAU;
    if (libm.cos(th) <= 0.1) {
      continue;
    }
    for (let j = 0; j < down; j++) {
      const u = (j + 0.5) / down;
      const taper =
        u > 0.78
          ? Math.sqrt(Math.max(0, 1 - libm.pow((u - 0.78) / 0.24, 2)))
          : 1;
      const rr = R * taper;
      const wd = ((TAU * rr) / rows) * libm.cos(th) * 0.88;
      if (wd < 0.01) {
        continue;
      }
      const y = y0 + u * L;
      (Math.abs(th) < 0.75 ? near : side).push(
        cell(
          libm.sin(th) * rr - wd / 2,
          y - kernelL * 0.44,
          wd,
          kernelL * 0.88,
          Math.min(wd, kernelL) * 0.35,
        ),
      );
    }
  }
  els.push(many(side, toned(fr.color, -0.12), "kernelsSide"));
  els.push(many(near, fr.color, "kernels"));
  const silks: Vec[][] = [];
  for (let s = 0; s < 8; s++) {
    silks.push([
      [0, y0 + L],
      [(s - 3.5) * 0.06, y0 + L + 0.22 + hashed(s, 2) * 0.12],
    ]);
  }
  els.push(
    path(
      silks.flatMap((s) => lined(s)),
      {
        key: "silks",
        fill: null,
        stroke: "#7a4a2a",
        width: 0.012,
        cap: "round",
      },
    ),
  );
  return {
    els: [group({ key: "ear" }, els)],
    pts: [...husks.flat(), [-R, y0 + L + 0.4], [R, y0]],
    anchors: {
      kernels: [R * 0.2, y0 + L * 0.5],
      husks: husks[1]![4]!,
      silks: [0, y0 + L + 0.2],
    },
  };
}

/** A grain whole, its germ face to the viewer: a flattened wedge dented at its crown, the embryo a pale oval up its face from the tip. */
export function drawGrain(b: PlantBuild): Whole {
  const sd = b.seed;
  const k = SIZE / Math.max(sd.length, sd.width) / 1.2;
  const L = sd.length * k;
  const W = sd.width * k;
  const y0 = -L / 2;
  const outline = through(
    [
      [0, y0],
      [W * 0.3, y0 + L * 0.15],
      [W * 0.5, y0 + L * 0.8],
      [W * 0.42, y0 + L],
      [W * 0.15, y0 + L * 0.97],
      [0, y0 + L * 0.94],
      [-W * 0.15, y0 + L * 0.97],
      [-W * 0.42, y0 + L],
      [-W * 0.5, y0 + L * 0.8],
      [-W * 0.3, y0 + L * 0.15],
    ],
    5,
    true,
  );
  const t = tonesOf(sd.color);
  const ey = y0 + L * sd.embryo * 0.55;
  return {
    els: [
      group({ key: "grain" }, [
        filled(outline, t.base, { key: "pericarp" }),
        filled(oval([W * 0.1, y0 + L * 0.72], W * 0.25, L * 0.16, 18), t.lit),
        filled(
          oval([0, ey], W * 0.22, L * sd.embryo * 0.5, 24),
          mix(sd.color, "#f4ecc8", 0.55),
          { key: "embryo" },
        ),
        filled(
          oval([0, y0 + 0.03], W * 0.08, 0.04, 10),
          toned(sd.color, -0.3),
          {
            key: "tipCap",
          },
        ),
      ]),
    ],
    pts: outline,
    anchors: {
      pericarp: [W * 0.45, y0 + L * 0.6],
      embryo: [0, ey],
      tipCap: [0, y0],
      crown: [0, y0 + L * 0.95],
    },
  };
}

/**
 * The grain germinating, `g` from 0 to 3: its radicle out through the
 * coleorhiza and down, the seminal roots after it, the coleoptile up
 * through the soil, the first leaves out of its tip; the grain stays
 * where it was sown (hypogeal). `depth` is its sowing depth, cm.
 */
export function drawGrassEarly(b: PlantBuild, g: number, depth: number): Whole {
  const sd = b.seed;
  const tall = Math.max(depth * 3, 10);
  const k = SIZE / (tall + depth * 2.2);
  const D = depth * k;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const soilW = SIZE * 0.32;
  const soil: Vec[] = [
    [-soilW, 0],
    [soilW, 0],
    [soilW, -D * 2.2],
    [-soilW, -D * 2.2],
  ];
  els.push(filled(soil, SOIL, { key: "soil" }));
  const c: Vec = [0, -D];
  const L = sd.length * k;
  const W = sd.width * k;
  const grain = oval(c, W * 0.5, L * 0.5, 20, 0.3);
  const root = smoothstep(clamp(g / 0.8));
  if (root > 0) {
    const roots: Vec[][] = [];
    const len = D * 1.1 * root;
    roots.push(
      through(
        [
          [c[0], c[1] - L * 0.3],
          [c[0] + len * 0.08, c[1] - len * 0.6],
          [c[0] - len * 0.05, c[1] - len],
        ],
        4,
      ),
    );
    const seminal = smoothstep(clamp((g - 0.8) / 0.8));
    if (seminal > 0) {
      for (const s of [-1, 1, -0.5]) {
        const l2 = D * 0.8 * seminal;
        roots.push(
          through(
            [
              [c[0], c[1] - L * 0.2],
              [c[0] + s * l2 * 0.5, c[1] - l2 * 0.4],
              [c[0] + s * l2 * 0.7, c[1] - l2],
            ],
            4,
          ),
        );
      }
    }
    els.push(
      path(
        roots.flatMap((r) => lined(r)),
        {
          key: "radicle",
          fill: null,
          stroke: b.root.color,
          width: Math.max(0.012, W * 0.12),
          cap: "round",
        },
      ),
    );
    anchors["radicle"] = roots[0]!.at(-1)!;
    pts.push(...roots.flat());
  }
  els.push(filled(grain, sd.color, { key: "grain" }));
  anchors["grain"] = [c[0] + W * 0.4, c[1]];
  pts.push(...grain);
  const shoot = smoothstep(clamp((g - 0.6) / 1));
  if (shoot > 0) {
    const tipY = lerp(c[1] + L * 0.4, 0.03 + D * 0.15, shoot);
    const col: Vec[] = [
      [c[0], c[1] + L * 0.3],
      [c[0], tipY],
    ];
    els.push(
      stroked(col, "#e6e2c0", Math.max(0.03, W * 0.3), { key: "coleoptile" }),
    );
    anchors["coleoptile"] = [c[0], (c[1] + tipY) / 2];
    pts.push(...col);
    const leaves = clamp((g - 1.6) / 1.4);
    if (leaves > 0) {
      const ls: Vec[][] = [];
      for (let i = 0; i < 3; i++) {
        const own = smoothstep(clamp(leaves * 3 - i));
        if (own <= 0) {
          continue;
        }
        const len = tall * k * (0.35 + i * 0.18) * own;
        const s = i % 2 === 0 ? 1 : -1;
        ls.push(
          through(
            [
              [0, tipY],
              [s * len * 0.15, tipY + len * 0.5],
              [s * len * 0.45, tipY + len * 0.85],
              [s * len * 0.7, tipY + len * 0.8],
            ],
            4,
          ),
        );
      }
      els.push(
        group(
          { key: "firstLeaves" },
          ls.map((l, i) =>
            filled(
              band(l, Math.min(b.leaf.width * 0.12, 1.2) * k, 0.004),
              shadeOf(b.leaf.color, 0.2 - i * 0.1),
            ),
          ),
        ),
      );
      anchors["firstLeaves"] = ls[0]![Math.floor(ls[0]!.length / 2)]!;
      pts.push(...ls.flat());
    }
  }
  els.push(
    filled(
      [
        [-soilW, 0],
        [soilW, 0],
        [soilW, -0.04],
        [-soilW, -0.04],
      ],
      GROUND,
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

// ----- Cut ----------------------------------------------------------------------------

/**
 * A grass blade cut across, magnified: its veins side by side, large
 * and small; in a C4 blade (Kranz anatomy) each ringed by its bundle
 * sheath, large cells holding their chloroplasts to the outside, and
 * those by a wreath of mesophyll, two mesophyll cells between one
 * sheath and the next; xylem toward the upper face, phloem toward the
 * lower; bulliform cells, large and clear, in strips in the upper
 * epidermis between the veins; stomata in both faces.
 */
export function grassLeafSection(b: PlantBuild): Whole {
  const a = b.leaf.anatomy;
  if (a?.thickness === undefined || a.veinSpacing === undefined) {
    throw new RenderError(
      `this grass's leaf has no measured section (its thickness and the spacing of its veins); leave "section" out`,
      "section",
    );
  }
  const T = a.thickness;
  const S = a.veinSpacing;
  const k = 4.4 / (S * 4);
  const X = (v: number): number => v * k;
  const x0 = -2.2;
  const top = X(T) / 2;
  const bot = -top;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const t = tonesOf(b.leaf.color);
  // A C3 grass's mesophyll is cells, lobed, with air between them; a C4
  // grass's is drawn as the tissue its wreaths sit in.
  const c3 = a.kranz !== true && (a.mesophyll ?? 0) > 0;
  els.push(
    filled(
      [
        [x0, bot],
        [-x0, bot],
        [-x0, top],
        [x0, top],
      ],
      mix(b.leaf.color, "#ffffff", c3 ? 0.78 : 0.55),
      { key: c3 ? "airSpaces" : "mesophyll" },
    ),
  );
  const epi = a.epidermis ?? 15;
  const ep = X(epi);
  const cw = X(14);
  const cells: Vec[][] = [];
  for (let x = x0; x < -x0 - cw * 0.5; x += cw) {
    cells.push(cell(x, top - ep, cw * 0.95, ep, cw * 0.25));
    cells.push(cell(x, bot, cw * 0.95, ep, cw * 0.25));
  }
  els.push(
    group({ key: "epidermis" }, [
      many(cells, WALL),
      walls(cells, t.shade, 0.006),
    ]),
  );
  anchors["epidermis"] = [x0 + 0.3, top - ep / 2];
  const sheath: Vec[][] = [];
  const wreath: Vec[][] = [];
  const chloro: Vec[][] = [];
  const xylem: Vec[][] = [];
  const phloem: Vec[][] = [];
  const bulliform: Vec[][] = [];
  const mestome: Vec[][] = [];
  const half = (T - 2 * epi) / 2;
  for (let v = 0; v < 4; v++) {
    const x = x0 + X(S * (v + 0.5));
    const big = v % 2 === 0;
    // A sheath's radius: the large veins fill the blade's thickness;
    // the small leave two mesophyll cells to the next sheath.
    const r = X(big ? half * 0.95 : Math.min(half * 0.7, S * 0.28));
    const vr = r * 0.6;
    if (big) {
      xylem.push(oval([x - vr * 0.42, vr * 0.25], vr * 0.24, vr * 0.24, 10));
      xylem.push(oval([x + vr * 0.42, vr * 0.25], vr * 0.24, vr * 0.24, 10));
      xylem.push(oval([x, vr * 0.5], vr * 0.15, vr * 0.15, 8));
    } else {
      xylem.push(oval([x, vr * 0.3], vr * 0.3, vr * 0.3, 10));
    }
    phloem.push(oval([x, -vr * 0.45], vr * 0.42, vr * 0.3, 12));
    const ring = big ? 12 : 8;
    for (let i = 0; i < ring; i++) {
      const th = (i / ring) * TAU;
      sheath.push(
        oval(
          [x + libm.cos(th) * r * 0.8, libm.sin(th) * r * 0.8],
          r * 0.26,
          r * 0.2,
          10,
          th,
        ),
      );
      if (a.kranz === true) {
        for (let m = 0; m < 3; m++) {
          const tt = th + (m - 1) * 0.13;
          chloro.push(
            oval(
              [x + libm.cos(tt) * r * 0.92, libm.sin(tt) * r * 0.92],
              r * 0.045,
              r * 0.032,
              6,
              tt,
            ),
          );
        }
        const wc: Vec = [x + libm.cos(th) * r * 1.22, libm.sin(th) * r * 1.22];
        if (Math.abs(wc[1]) < top - ep - r * 0.12) {
          wreath.push(oval(wc, r * 0.2, r * 0.12, 8, th));
        }
      }
    }
    if (a.mestome === true) {
      // The mestome sheath: small thick-walled cells, no chloroplasts,
      // inside the outer sheath round the vein.
      const m = big ? 16 : 11;
      for (let i = 0; i < m; i++) {
        const th = (i / m) * TAU;
        mestome.push(
          oval(
            [x + libm.cos(th) * r * 0.56, libm.sin(th) * r * 0.56],
            r * 0.1,
            r * 0.08,
            8,
            th,
          ),
        );
      }
      if (v === 1) {
        anchors["mestome"] = [x, -r * 0.56];
      }
    }
    if (v === 1) {
      anchors["bundleSheath"] = [x + r * 0.8, 0];
      anchors["xylem"] = [x - vr * 0.42, vr * 0.25];
      anchors["phloem"] = [x, -vr * 0.45];
      anchors["vein"] = [x, 0];
    }
    if (a.bulliform === true && v < 3) {
      const bx = x + X(S / 2);
      for (let m = -1; m <= 1; m++) {
        const h = ep * (m === 0 ? 2.6 : 2);
        bulliform.push(
          cell(bx + m * cw * 1.05 - cw * 0.5, top - h, cw, h, cw * 0.3),
        );
      }
      if (v === 0) {
        anchors["bulliform"] = [bx, top - ep * 1.3];
      }
    }
  }
  if (c3) {
    const arms = c3Mesophyll(b, x0, top - ep, bot + ep, X, S, half);
    els.push(...arms.els);
    Object.assign(anchors, arms.anchors);
  }
  if (wreath.length > 0) {
    els.push(
      group({ key: "wreath" }, [
        many(wreath, mix(b.leaf.color, "#ffffff", 0.25)),
        walls(wreath, t.shade, 0.005),
      ]),
    );
    anchors["wreath"] = wreath[Math.floor(wreath.length / 2)]![0]!;
  }
  els.push(
    group({ key: "bundleSheath" }, [
      // A C4 sheath green with its chloroplasts; a C3 one pale, few.
      many(sheath, mix(b.leaf.color, "#ffffff", c3 ? 0.62 : 0.15)),
      walls(sheath, t.shade, 0.006),
    ]),
  );
  if (chloro.length > 0) {
    els.push(many(chloro, CHLOROPLAST, "chloroplasts"));
  }
  if (mestome.length > 0) {
    els.push(
      group({ key: "mestome" }, [
        many(mestome, "#efe6c4"),
        walls(mestome, "#b8a66a", 0.012),
      ]),
    );
  }
  els.push(many(xylem, XYLEM, "xylem"));
  els.push(many(phloem, PHLOEM, "phloem"));
  if (bulliform.length > 0) {
    els.push(
      group({ key: "bulliform" }, [
        many(bulliform, "#f4f7f4"),
        walls(bulliform, t.shade, 0.006),
      ]),
    );
  }
  const stomata: Vec[][] = [];
  for (const [x, y] of [
    [x0 + X(S * 1.0) + cw * 2, top - ep * 0.5],
    [x0 + X(S * 2.0), bot + ep * 0.5],
  ] as const) {
    stomata.push(oval([x - cw * 0.35, y], cw * 0.3, ep * 0.42, 8));
    stomata.push(oval([x + cw * 0.35, y], cw * 0.3, ep * 0.42, 8));
  }
  els.push(many(stomata, "#7aa04a", "stomata"));
  anchors["stomata"] = [x0 + X(S * 2.0) + cw * 0.35, bot + ep * 0.5];
  anchors["mesophyll"] ??= [x0 + X(S * 3.0), 0];
  return {
    els: [group({ key: "section" }, els)],
    pts: [
      [x0, bot - 0.1],
      [-x0, top + 0.1],
    ],
    anchors,
  };
}

/**
 * A C3 grass's mesophyll between its veins: `a.mesophyll` lobed cells
 * across from one vein's sheath to the next's, stacked through the
 * blade's thickness, each with its chloroplasts round its edge and air
 * between them; the cells the veins' sheaths take are left out.
 */
function c3Mesophyll(
  b: PlantBuild,
  x0: number,
  top: number,
  bot: number,
  X: (v: number) => number,
  S: number,
  half: number,
): { els: Element[]; anchors: Record<string, Vec> } {
  const a = b.leaf.anatomy!;
  const across = Math.max(1, a.mesophyll ?? 1);
  const pitch = X(S) / (across + 1.6);
  const rc = pitch * 0.46;
  const rows = Math.max(1, Math.round((top - bot) / (pitch * 0.92)));
  const dy = (top - bot) / rows;
  const cells: Vec[][] = [];
  const chloro: Vec[][] = [];
  const anchors: Record<string, Vec> = {};
  for (let v = -1; v <= 4; v++) {
    const xv = x0 + X(S * (v + 0.5));
    const big = ((v % 2) + 2) % 2 === 0;
    const r = X(big ? half * 0.95 : Math.min(half * 0.7, S * 0.28));
    for (let j = 0; j < across; j++) {
      const x = xv + X(S) * ((j + 0.8) / (across + 1.6));
      if (x < x0 + rc * 0.6 || x > -x0 - rc * 0.6) {
        continue;
      }
      for (let i = 0; i < rows; i++) {
        const y = bot + dy * (i + 0.5);
        const dl = Math.hypot(x - xv, y);
        const dr = Math.hypot(x - (xv + X(S)), y);
        if (Math.min(dl, dr) < r + rc * 0.55) {
          continue;
        }
        const seed = v * 97 + j * 13 + i;
        const ph = hashed(seed, 4) * TAU;
        const ry = Math.min(rc, dy * 0.48);
        cells.push(
          Array.from({ length: 14 }, (_, q) => {
            const th = (q / 14) * TAU;
            const lobe = 1 + 0.16 * libm.cos(4 * th + ph);
            return [
              x + libm.cos(th) * rc * lobe,
              y + libm.sin(th) * ry * lobe,
            ] as Vec;
          }),
        );
        for (let m = 0; m < 5; m++) {
          const th = (m / 5) * TAU + ph;
          chloro.push(
            oval(
              [x + libm.cos(th) * rc * 0.72, y + libm.sin(th) * ry * 0.72],
              rc * 0.16,
              rc * 0.1,
              6,
              th + Math.PI / 2,
            ),
          );
        }
        if (
          v === 1 &&
          j === Math.floor(across / 2) &&
          anchors["mesophyll"] === undefined
        ) {
          anchors["mesophyll"] = [x, y];
        }
      }
    }
  }
  const t = tonesOf(b.leaf.color);
  return {
    els: [
      group({ key: "mesophyll" }, [
        many(cells, mix(b.leaf.color, "#ffffff", 0.42)),
        walls(cells, t.shade, 0.006),
      ]),
      many(chloro, CHLOROPLAST, "chloroplasts"),
    ],
    anchors,
  };
}

/**
 * A grass stem cut across: under its epidermis a rind of fibers, then
 * its bundles scattered through the pale ground tissue, smaller and
 * crowded toward the rind, larger and sparser toward the middle; each
 * a face of two large vessels either side, the protoxylem's air space
 * inward, its phloem outward, in a sheath of fibers. No cambium and no
 * ring: a grass stem never thickens with wood.
 */
export function grassStemSection(b: PlantBuild): Whole {
  const a = b.stem.anatomy;
  if (
    a?.count === undefined ||
    a.diameter === undefined ||
    a.rind === undefined
  ) {
    throw new RenderError(
      `this grass's stem has no measured section (its bundles counted, its diameter and its rind)`,
      "section",
    );
  }
  const R = 2.0;
  const k = R / (a.diameter / 2);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const t = tonesOf(b.stem.color);
  els.push(filled(oval([0, 0], R, R, 80), t.base, { key: "epidermis" }));
  const rind = Math.max((a.rind / 1000) * k, 0.06);
  els.push(
    filled(oval([0, 0], R * 0.985, R * 0.985, 80), "#e2dcb4", { key: "rind" }),
  );
  els.push(
    filled(oval([0, 0], R - rind, R - rind, 80), "#f3f1e2", {
      key: "groundTissue",
    }),
  );
  const cells: Vec[][] = [];
  for (let r = 0.08; r < R - rind; r += 0.085) {
    const m = Math.max(1, Math.floor((TAU * r) / 0.09));
    for (let i = 0; i < m; i++) {
      const th = (i + hashed(i, Math.round(r * 100)) * 0.5) * (TAU / m);
      cells.push(
        oval([r * libm.cos(th), r * libm.sin(th)], 0.038, 0.034, 8, th),
      );
    }
  }
  els.push(walls(cells, "#dcdac4", 0.006));
  const shown = a.count;
  const sheaths: Vec[][] = [];
  const vessels: Vec[][] = [];
  const lacunae: Vec[][] = [];
  const phloem: Vec[][] = [];
  for (let i = 0; i < shown; i++) {
    // A spiral scatter, pushed toward the rind.
    const f = (i + 0.5) / shown;
    const r = (R - rind * 0.6) * libm.pow(f, 0.4);
    const th = i * 137.508 * DEG;
    const size = lerp(0.1, 0.05, libm.pow(f, 1.5));
    const c: Vec = [r * libm.cos(th), r * libm.sin(th)];
    const out: Vec = [libm.cos(th), libm.sin(th)];
    const at = (u: number, v: number): Vec => [
      c[0] + out[0] * u - out[1] * v,
      c[1] + out[1] * u + out[0] * v,
    ];
    sheaths.push(oval(c, size * 1.15, size, 12, th + Math.PI / 2));
    phloem.push(
      oval(at(size * 0.45, 0), size * 0.38, size * 0.3, 10, th + Math.PI / 2),
    );
    vessels.push(
      oval(at(-size * 0.05, size * 0.48), size * 0.24, size * 0.24, 8),
    );
    vessels.push(
      oval(at(-size * 0.05, -size * 0.48), size * 0.24, size * 0.24, 8),
    );
    lacunae.push(oval(at(-size * 0.55, 0), size * 0.17, size * 0.17, 8));
    if (i === Math.floor(shown * 0.2)) {
      anchors["bundle"] = c;
      anchors["xylem"] = at(-size * 0.05, size * 0.48);
      anchors["phloem"] = at(size * 0.45, 0);
      anchors["bundleSheath"] = at(0, -size * 1.1);
    }
  }
  els.push(
    group({ key: "bundles" }, [
      many(sheaths, "#d9c98e", "bundleSheath"),
      many(phloem, PHLOEM, "phloem"),
      many(vessels, XYLEM, "xylem"),
      many(lacunae, "#f6f4ea", "lacuna"),
    ]),
  );
  anchors["epidermis"] = [R * 0.71, R * 0.71];
  anchors["rind"] = [-R * 0.97 * 0.71, -R * 0.97 * 0.71];
  anchors["groundTissue"] = [R * 0.05, R * 0.1];
  return {
    els: [group({ key: "section" }, els)],
    pts: [
      [-R - 0.1, -R - 0.1],
      [R + 0.1, R + 0.1],
    ],
    anchors,
  };
}

/**
 * A grain cut down its middle through the embryo: the pericarp round
 * it, the aleurone layer under that, the starchy endosperm filling it,
 * horny at its sides and floury at its middle; the embryo at the tip
 * against its face, the scutellum (its one cotyledon) pressed to the
 * endosperm, the axis inside it, the plumule's leaves in the coleoptile
 * above and the radicle in the coleorhiza below.
 */
export function grainSection(b: PlantBuild): Whole {
  const sd = b.seed;
  if (sd.aleurone <= 0 || sd.testa <= 0) {
    throw new RenderError(
      `this grain has no measured section (its aleurone and its pericarp); leave "section" out`,
      "section",
    );
  }
  // Seed measures are in centimeters, its layers in micrometers.
  const k = 4.2 / (sd.length * 1e4);
  const um = (v: number): number => v * k;
  const L = 4.2;
  const W = sd.width * 1e4 * k * 0.95;
  const y0 = -L / 2;
  // A dent grain, maize's, dented at its crown as its soft middle
  // shrank; a wheat or rice grain rounded at both ends, its endosperm
  // one starchy store.
  const dent = !sd.crease && !sd.hulled;
  const outline = through(
    dent
      ? [
          [0, y0],
          [W * 0.32, y0 + L * 0.12],
          [W * 0.5, y0 + L * 0.72],
          [W * 0.4, y0 + L],
          [0, y0 + L * 0.96],
          [-W * 0.4, y0 + L],
          [-W * 0.5, y0 + L * 0.72],
          [-W * 0.32, y0 + L * 0.12],
        ]
      : [
          [0, y0],
          [W * 0.36, y0 + L * 0.1],
          [W * 0.5, y0 + L * 0.5],
          [W * 0.38, y0 + L * 0.9],
          [0, y0 + L],
          [-W * 0.38, y0 + L * 0.9],
          [-W * 0.5, y0 + L * 0.5],
          [-W * 0.36, y0 + L * 0.1],
        ],
    6,
    true,
  );
  const cy = y0 + L * 0.55;
  const shrink = (pts: readonly Vec[], d: number): Vec[] =>
    pts.map(([x, y]) => {
      const l = Math.hypot(x, y - cy) || 1;
      return [x - (x / l) * d, y - ((y - cy) / l) * d];
    });
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const peri = Math.max(um(sd.testa), 0.025);
  const aleu = Math.max(um(sd.aleurone), 0.025);
  els.push(filled(outline, toned(sd.color, -0.05), { key: "pericarp" }));
  els.push(filled(shrink(outline, peri), "#e8c25a", { key: "aleurone" }));
  els.push(
    filled(shrink(outline, peri + aleu), mix(sd.color, "#fff3c8", 0.45), {
      key: "endosperm",
    }),
  );
  if (dent) {
    els.push(
      filled(oval([0, y0 + L * 0.66], W * 0.22, L * 0.22, 24), "#fbf6e6", {
        key: "flouryEndosperm",
      }),
    );
  }
  const eL = L * sd.embryo;
  els.push(
    filled(
      through(
        [
          [-W * 0.05, y0 + L * 0.06],
          [W * 0.22, y0 + L * 0.1],
          [W * 0.3, y0 + eL * 0.6],
          [W * 0.18, y0 + eL],
          [W * 0.02, y0 + eL * 0.92],
          [-W * 0.1, y0 + eL * 0.5],
        ],
        5,
        true,
      ),
      "#f1e6b8",
      { key: "scutellum" },
    ),
  );
  const ax = W * 0.2;
  const colTop = y0 + eL * 0.85;
  const colBot = y0 + eL * 0.48;
  els.push(
    filled(
      through(
        [
          [ax - W * 0.07, colBot],
          [ax - W * 0.06, colTop - W * 0.05],
          [ax, colTop],
          [ax + W * 0.06, colTop - W * 0.05],
          [ax + W * 0.07, colBot],
        ],
        4,
      ),
      "#e9edc2",
      { key: "coleoptile" },
    ),
  );
  els.push(
    filled(
      oval(
        [ax, (colTop + colBot) / 2],
        W * 0.035,
        (colTop - colBot) * 0.36,
        14,
      ),
      "#c9d68a",
      {
        key: "plumule",
      },
    ),
  );
  const radTop = y0 + eL * 0.4;
  const radBot = y0 + L * 0.1;
  els.push(
    filled(
      oval([ax, (radTop + radBot) / 2], W * 0.075, (radTop - radBot) / 2, 16),
      "#efe2b4",
      {
        key: "coleorhiza",
      },
    ),
  );
  els.push(
    filled(
      oval([ax, (radTop + radBot) / 2], W * 0.04, (radTop - radBot) * 0.36, 14),
      "#e2cf8e",
      {
        key: "radicle",
      },
    ),
  );
  // A maize kernel keeps the tip cap, its pedicel's end, where it was
  // borne on the cob; a wheat or rice grain has none.
  if (dent) {
    els.push(
      filled(
        oval([0, y0 + um(150)], W * 0.1, um(220), 12),
        toned(sd.color, -0.3),
        {
          key: "tipCap",
        },
      ),
    );
  }
  anchors["pericarp"] = [-W * 0.5, y0 + L * 0.7];
  anchors["aleurone"] = [-W * 0.42, y0 + L * 0.9];
  anchors["endosperm"] = [-W * 0.25, y0 + L * 0.45];
  if (dent) {
    anchors["flouryEndosperm"] = [0, y0 + L * 0.66];
  }
  anchors["scutellum"] = [W * 0.27, y0 + eL * 0.55];
  anchors["coleoptile"] = [ax + W * 0.06, colTop - W * 0.08];
  anchors["plumule"] = [ax, (colTop + colBot) / 2];
  anchors["coleorhiza"] = [ax + W * 0.07, radBot + (radTop - radBot) * 0.3];
  anchors["radicle"] = [ax, (radTop + radBot) / 2];
  if (dent) {
    anchors["tipCap"] = [0, y0];
  }
  return { els: [group({ key: "section" }, els)], pts: outline, anchors };
}
