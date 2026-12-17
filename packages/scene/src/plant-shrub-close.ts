/**
 * A shrub's own organs up close (plant-close.ts, `organ`): a raceme of
 * urn flowers, a blueberry's; a rose's hip, whole and opened on its
 * achenes; a cluster of berries crowned by their calyx's lobes, one cut
 * across on its seeds. Drawn flat on the page, about four units across
 * at their largest, as the other organs up close are.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { DEG, hashed, oval, TAU, through } from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import * as libm from "./libm.ts";

/** The organ's largest measure in the drawing, in units. */
const SIZE = 4;

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** Points of `pts` turned by `a` about `o` and moved to `to`. */
function turned(pts: readonly Vec[], a: number, to: Vec): Vec[] {
  const [c, s] = [libm.cos(a), libm.sin(a)];
  return pts.map(([x, y]) => [to[0] + x * c - y * s, to[1] + x * s + y * c]);
}

/**
 * An urn's outline hanging mouth down from its top at the origin, `L`
 * long and `W` wide: swelling to its widest a little below the middle,
 * narrowing to the mouth, whose lobes curl out as it opens.
 */
function urnOutline(L: number, W: number, open: number): Vec[] {
  const mouth = W * lerp(0.18, 0.26, open);
  const curl = W * 0.1 * open;
  const half: Vec[] = [
    [W * 0.22, 0],
    [W * 0.42, -L * 0.2],
    [W * 0.5, -L * 0.55],
    [W * 0.38, -L * 0.85],
    [mouth, -L * 0.96],
    [mouth + curl, -L * (0.98 + 0.04 * open)],
  ];
  return through(
    [
      ...half,
      // The mouth's lobes, five round it; three show from the side.
      [mouth * 0.55, -L * (1 + 0.02 * open)],
      [0, -L * 0.985],
      [-mouth * 0.55, -L * (1 + 0.02 * open)],
      ...half
        .slice()
        .reverse()
        .map(([x, y]) => [-x, y] as Vec),
    ],
    4,
    true,
  );
}

/**
 * A raceme of urn flowers up close, a blueberry's: five on their
 * stalks hanging from the raceme's axis, the youngest at its tip. Each
 * corolla is an urn of fused petals, mouth down, its five lobes curling
 * out as it opens, its style's tip at the mouth; above it the calyx's
 * five small lobes crown the inferior ovary, green.
 */
export function drawUrnFlowers(b: PlantBuild, st: PlantState): Whole {
  const fl = b.flower;
  const n = 5;
  const L = fl.length;
  const W = fl.width;
  const gap = W * 1.05;
  const pedicel = Math.max(fl.pedicel * 0.5, L * 0.3);
  const span = gap * (n - 1) + W;
  const k = SIZE / Math.max(span, L * 2.2 + pedicel);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const stem = tonesOf(b.stem.color).base;
  const tone = tonesOf(fl.color);
  const green = tonesOf(fl.sepalColor);
  // The raceme's axis, arching a little, from the shoot at the left.
  const axisAt = (x: number): Vec => [
    x * k,
    (L * 0.9 +
      pedicel -
      ((x - span / 2) / span) * ((x - span / 2) / span) * L * 0.8) *
      k,
  ];
  const axis = Array.from({ length: 9 }, (_, i) =>
    axisAt(-W * 0.6 + ((span + W * 0.4) * i) / 8),
  );
  els.push(stroked(axis, stem, W * k * 0.09, { key: "raceme" }));
  pts.push(...axis);
  const flowers: Element[] = [];
  for (let i = 0; i < n; i++) {
    // The youngest, at the tip, the least open and smallest.
    const young = i / (n - 1);
    const open = clamp(st.open * (1 - young * 0.6));
    const s = lerp(1, 0.7, young * young);
    const top0 = axisAt(W / 2 + gap * i);
    // Each hangs on its stalk, the older swung a little out.
    const a = (i % 2 === 0 ? -1 : 1) * (6 + 4 * hashed(i, 3)) * DEG;
    const top: Vec = [
      top0[0] + libm.sin(a) * pedicel * k,
      top0[1] - libm.cos(a) * pedicel * k,
    ];
    const stalk: Vec[] = [top0, top];
    const ovary = turned(
      oval([0, -L * 0.05 * s], W * 0.2 * s, L * 0.1 * s, 10),
      a,
      [0, 0],
    ).map(([x, y]) => [top[0] + x * k, top[1] + y * k] as Vec);
    const body = turned(urnOutline(L * s, W * s, open), a, [0, 0]).map(
      ([x, y]) => [top[0] + x * k, top[1] + (y - L * 0.1 * s) * k] as Vec,
    );
    // The calyx's lobes, small points round the top of the corolla.
    const lobes: Vec[][] = [-1, 0, 1].map((j) =>
      turned(
        [
          [j * W * 0.16 * s - W * 0.06 * s, -L * 0.08 * s],
          [j * W * 0.2 * s, -L * 0.2 * s],
          [j * W * 0.16 * s + W * 0.06 * s, -L * 0.08 * s],
        ],
        a,
        [0, 0],
      ).map(([x, y]) => [top[0] + x * k, top[1] + y * k] as Vec),
    );
    // The shaded side and a lit stripe give the urn its round.
    const shade = turned(
      through(
        [
          [W * 0.1 * s, -L * 0.15 * s],
          [W * 0.46 * s, -L * 0.5 * s],
          [W * 0.3 * s, -L * 0.95 * s],
          [W * 0.2 * s, -L * 0.6 * s],
        ],
        4,
        true,
      ),
      a,
      [0, 0],
    ).map(([x, y]) => [top[0] + x * k, top[1] + (y - L * 0.1 * s) * k] as Vec);
    const lit = turned(
      oval([-W * 0.2 * s, -L * 0.45 * s], W * 0.07 * s, L * 0.2 * s, 10),
      a,
      [0, 0],
    ).map(([x, y]) => [top[0] + x * k, top[1] + (y - L * 0.1 * s) * k] as Vec);
    const color = mix(fl.color, fl.sepalColor, (1 - open) * 0.45);
    const mouth = turned([[0, -L * (1.01 + 0.06 * open) * s]], a, [0, 0]).map(
      ([x, y]) => [top[0] + x * k, top[1] + (y - L * 0.1 * s) * k] as Vec,
    )[0]!;
    const style = turned([[0, -L * 0.9 * s]], a, [0, 0]).map(
      ([x, y]) => [top[0] + x * k, top[1] + (y - L * 0.1 * s) * k] as Vec,
    )[0]!;
    flowers.push(
      group({ key: `flower${i}` }, [
        stroked(stalk, stem, W * k * 0.08, { key: "pedicel" }),
        filled(body, mix(color, tone.base, 0.3), { key: "corolla" }),
        filled(shade, toned(color, -0.12), { opacity: 0.6 }),
        filled(lit, toned(color, 0.12), { opacity: 0.7 }),
        ...(open > 0.3
          ? [
              filled(
                oval(mouth, W * 0.05 * s * k, W * 0.05 * s * k, 8),
                toned(fl.stigmaColor, -0.1),
                {
                  key: "style",
                  opacity: smoothstep(clamp((open - 0.3) / 0.4)),
                },
              ),
            ]
          : []),
        filled(ovary, green.base, { key: "ovary" }),
        ...lobes.map((l, j) =>
          filled(l, green.shade, j === 1 ? { key: "calyx" } : {}),
        ),
      ]),
    );
    pts.push(...body, ...stalk);
    if (i === 1) {
      anchors["corolla"] = body[Math.round(body.length * 0.25)]!;
      anchors["calyx"] = lobes[1]![1]!;
      anchors["style"] = style;
      anchors["pedicel"] = [(top0[0] + top[0]) / 2, (top0[1] + top[1]) / 2];
    }
  }
  els.push(...flowers);
  anchors["raceme"] = axis[7]!;
  return { els: [group({ key: "flower" }, els)], pts, anchors };
}

/**
 * A rose's hip up close: whole on its stalk, the scar of its fallen
 * sepals and its styles' tuft at the top, and beside it opened
 * lengthwise. The hip is the flower's cup (its hypanthium) grown fleshy
 * round the fruits themselves, the achenes, hard and pale, packed among
 * stiff hairs inside it.
 */
export function drawHip(b: PlantBuild): Whole {
  const fr = b.fruit;
  const L = fr.length;
  const W = fr.width;
  const gap = W * 0.45;
  const stalk = Math.max(b.flower.pedicel * 0.6, L * 0.3);
  const k = SIZE / Math.max(W * 2 + gap, L + stalk);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const tone = tonesOf(fr.color);
  const stem = tonesOf(b.stem.color).base;
  // A hip's side, from its stalk (y 0) to its top (y L): an oval,
  // narrowing to a neck under the scar.
  const side = (cx: number): Vec[] =>
    through(
      [
        [0, 0],
        [W * 0.32, L * 0.08],
        [W * 0.5, L * 0.42],
        [W * 0.4, L * 0.78],
        [W * 0.16, L * 0.96],
        [-W * 0.16, L * 0.96],
        [-W * 0.4, L * 0.78],
        [-W * 0.5, L * 0.42],
        [-W * 0.32, L * 0.08],
      ].map(([x, y]) => [(cx + x!) * k, (y! + stalk) * k] as Vec),
      5,
      true,
    );
  const x0 = -(W + gap) / 2;
  const x1 = (W + gap) / 2;
  for (const cx of [x0, x1]) {
    const st: Vec[] = [
      [cx * k, 0],
      [cx * k, stalk * k * 1.05],
    ];
    els.push(
      stroked(st, stem, W * k * 0.09, {
        ...(cx === x0 ? { key: "stalk" } : {}),
      }),
    );
    pts.push(...st);
  }
  // Whole.
  const whole = side(x0);
  const lit = oval(
    [(x0 - W * 0.2) * k, (stalk + L * 0.5) * k],
    W * 0.08 * k,
    L * 0.22 * k,
    12,
  );
  const scar = oval(
    [x0 * k, (stalk + L * 0.97) * k],
    W * 0.17 * k,
    W * 0.05 * k,
    12,
  );
  const tuft: Vec[][] = [-1, -0.5, 0, 0.5, 1].map((j) => [
    [(x0 + j * W * 0.04) * k, (stalk + L * 0.97) * k],
    [(x0 + j * W * 0.07) * k, (stalk + L * 1.04) * k],
  ]);
  els.push(
    group({ key: "hip" }, [
      filled(whole, tone.base, { key: "skin" }),
      filled(
        through(
          [
            [(x0 + W * 0.15) * k, (stalk + L * 0.1) * k],
            [(x0 + W * 0.5) * k, (stalk + L * 0.42) * k],
            [(x0 + W * 0.3) * k, (stalk + L * 0.85) * k],
            [(x0 + W * 0.25) * k, (stalk + L * 0.45) * k],
          ],
          4,
          true,
        ),
        tone.shade,
        { opacity: 0.55 },
      ),
      filled(lit, tone.lit, { opacity: 0.7 }),
      filled(scar, toned(fr.color, -0.3), { key: "scar" }),
      ...tuft.map((l) => stroked(l, "#e6d9a8", W * k * 0.025)),
    ]),
  );
  pts.push(...whole, ...tuft.flat());
  anchors["hip"] = [(x0 - W * 0.3) * k, (stalk + L * 0.35) * k];
  // Opened lengthwise: the wall, then the cavity of achenes and hairs.
  const cut = side(x1);
  const wall = W * 0.16;
  const cavity = through(
    [
      [0, L * 0.12],
      [W * 0.5 - wall, L * 0.42],
      [W * 0.4 - wall, L * 0.78],
      [W * 0.06, L * 0.9],
      [-W * 0.06, L * 0.9],
      [-W * 0.4 + wall, L * 0.78],
      [-W * 0.5 + wall, L * 0.42],
    ].map(([x, y]) => [(x1 + x!) * k, (y! + stalk) * k] as Vec),
    5,
    true,
  );
  const flesh = mix(fr.color, "#f2a060", 0.35);
  const hairs: Vec[][] = [];
  const achenes: Element[] = [];
  const count = Math.max(4, Math.min(24, fr.seeds));
  const sd = b.seed;
  const aL = Math.min(sd.length, L * 0.35);
  const aW = Math.min(sd.width, W * 0.22);
  // Packed in rows up the cavity, from its floor.
  const rows = Math.max(2, Math.round(Math.sqrt(count * 1.4)));
  let placed = 0;
  for (let r = 0; r < rows && placed < count; r++) {
    const v = (r + 0.5) / rows;
    const y = L * lerp(0.2, 0.8, v);
    const halfW =
      (W * 0.5 - wall) * libm.sin(Math.PI * lerp(0.18, 0.92, v)) * 0.85;
    const inRow = Math.max(1, Math.round((2 * halfW) / (aW * 1.15)));
    for (let j = 0; j < inRow && placed < count; j++) {
      const x = inRow === 1 ? 0 : -halfW + (2 * halfW * j) / (inRow - 1);
      const tilt =
        (hashed(placed, 5) - 0.5) * 50 * DEG +
        (x / Math.max(halfW, 1e-6)) * 20 * DEG;
      const at: Vec = [(x1 + x) * k, (stalk + y) * k];
      const shape = turned(
        oval([0, 0], aW * 0.5 * k, aL * 0.5 * k, 10),
        tilt,
        at,
      );
      achenes.push(
        filled(shape, sd.color, placed === 0 ? { key: "achene" } : {}),
      );
      pts.push(...shape);
      if (r === 1 && j === 0) {
        anchors["achenes"] = at;
      }
      placed++;
    }
  }
  // The hairs among them, fine and pale.
  for (let i = 0; i < 26; i++) {
    const u = hashed(i, 11);
    const v = lerp(0.18, 0.86, hashed(i, 12));
    const halfW =
      (W * 0.5 - wall) * libm.sin(Math.PI * lerp(0.18, 0.92, v)) * 0.9;
    const x = (u * 2 - 1) * halfW;
    const a = hashed(i, 13) * TAU;
    const len = aL * 0.45;
    hairs.push([
      [(x1 + x) * k, (stalk + L * v) * k],
      [
        (x1 + x + libm.cos(a) * len) * k,
        (stalk + L * v + libm.sin(a) * len) * k,
      ],
    ]);
  }
  els.push(
    group({ key: "opened" }, [
      filled(cut, tone.base, { key: "wall" }),
      filled(cavity, flesh, {}),
      filled(cavity, "#f6efd8", { key: "cavity", opacity: 0.55 }),
      group({ key: "achenes" }, achenes),
      group(
        { key: "hairs" },
        hairs.map((h) =>
          stroked(h, "#fbf6e6", W * k * 0.012, { opacity: 0.9 }),
        ),
      ),
    ]),
  );
  pts.push(...cut);
  anchors["wall"] = [(x1 + W * 0.45) * k, (stalk + L * 0.42) * k];
  anchors["hairs"] = hairs[3]![0]!;
  return { els: [group({ key: "fruit" }, els)], pts, anchors };
}

/**
 * A cluster of berries up close, a blueberry's: round on short stalks
 * from the cluster's axis, the waxy bloom pale over their color, each
 * crowned at its end by the lobes of its calyx, as a fruit from an
 * inferior ovary is; beside them one cut across, its flesh round the
 * locules and their small seeds.
 */
export function drawBerries(b: PlantBuild): Whole {
  const fr = b.fruit;
  const R = fr.width / 2;
  const n = 5;
  const k = SIZE / (R * 2 * 3.4);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const tone = tonesOf(fr.color);
  const stem = tonesOf(b.stem.color).base;
  const bloom = mix(fr.color, "#dfe6f0", 0.45);
  // Where each berry hangs, about the cluster's stalk at the top.
  const spots: Vec[] = [
    [-R * 1.9, R * 0.3],
    [-R * 0.1, R * 0.9],
    [R * 1.7, R * 0.4],
    [-R * 1.0, -R * 1.5],
    [R * 0.9, -R * 1.3],
  ];
  const hub: Vec = [-R * 0.2, R * 3.2];
  const crown = (c: Vec, r: number, face: number): Vec[] => {
    // The calyx's five lobes, a small star with a hollow, seen at `face`
    // (1, end on; 0, edge on).
    const m = 10;
    return Array.from({ length: m }, (_, i) => {
      const t = (i / m) * TAU + 0.3;
      const rr = i % 2 === 0 ? r : r * 0.5;
      return [
        c[0] + rr * libm.cos(t),
        c[1] + rr * libm.sin(t) * lerp(0.4, 1, face),
      ];
    });
  };
  const berries: Element[] = [];
  for (let i = 0; i < n; i++) {
    const c: Vec = [spots[i]![0] * k, spots[i]![1] * k];
    const r = R * k * lerp(0.92, 1.05, hashed(i, 2));
    const stalk: Vec[] = [
      [hub[0] * k, hub[1] * k],
      [c[0] * 0.6 + hub[0] * k * 0.4, c[1] + r * 1.1],
      [c[0], c[1] + r * 0.9],
    ];
    const ball = oval(c, r, r * 0.94, 20);
    const face = i === 1 ? 1 : 0.55;
    const cc: Vec =
      i === 1
        ? [c[0] + r * 0.05, c[1] - r * 0.05]
        : [c[0] + r * 0.3, c[1] - r * 0.55];
    berries.push(
      group({ key: `berry${i}` }, [
        stroked(stalk, stem, R * k * 0.12, { key: "stalk" }),
        filled(ball, tone.base, { key: "skin" }),
        filled(
          oval([c[0] + r * 0.18, c[1] - r * 0.2], r * 0.78, r * 0.7, 16),
          tone.shade,
          {
            opacity: 0.45,
          },
        ),
        filled(ball, bloom, { key: "bloom", opacity: 0.55 }),
        filled(crown(cc, r * 0.34, face), toned(fr.color, -0.3), {
          key: "calyx",
        }),
        filled(
          oval(cc, r * 0.12, r * 0.12 * lerp(0.4, 1, face), 8),
          toned(fr.color, -0.45),
          {},
        ),
      ]),
    );
    pts.push(...ball, ...stalk);
    if (i === 1) {
      anchors["calyx"] = cc;
      anchors["berry"] = [c[0] - r * 0.6, c[1] - r * 0.3];
    }
  }
  els.push(group({ key: "berries" }, berries));
  // One cut across beside them.
  const cx: Vec = [R * 4.2 * k, -R * 0.2 * k];
  const r = R * k;
  const skin = oval(cx, r, r, 24);
  const flesh = oval(cx, r * 0.9, r * 0.9, 24);
  const loc = Math.max(3, Math.min(10, b.flower.locules));
  const seeds: Element[] = [];
  const perLoc = Math.max(1, Math.min(8, Math.round(fr.seeds / loc)));
  const sr = Math.max(Math.min(b.seed.length, R * 0.18) * k * 0.5, r * 0.035);
  for (let j = 0; j < loc; j++) {
    const a = (j / loc) * TAU + 0.2;
    for (let q = 0; q < Math.min(perLoc, 3); q++) {
      const d = r * (0.22 + q * 0.12);
      const off = (q - 1) * 0.12;
      const at: Vec = [
        cx[0] + d * libm.cos(a + off),
        cx[1] + d * libm.sin(a + off),
      ];
      seeds.push(
        filled(
          oval(at, sr, sr * 0.7, 8),
          b.seed.color,
          j === 0 && q === 0 ? { key: "seed" } : {},
        ),
      );
      if (j === 0 && q === 1) {
        anchors["seeds"] = at;
      }
    }
  }
  els.push(
    group({ key: "cut" }, [
      filled(skin, tone.shade, { key: "skin" }),
      filled(flesh, fr.inner, { key: "flesh" }),
      filled(oval(cx, r * 0.14, r * 0.14, 10), toned(fr.inner, -0.12), {}),
      group({ key: "seeds" }, seeds),
    ]),
  );
  pts.push(...skin);
  anchors["flesh"] = [cx[0] + r * 0.62, cx[1] - r * 0.3];
  return { els: [group({ key: "fruit" }, els)], pts, anchors };
}
