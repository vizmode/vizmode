/**
 * A conifer's parts (plant.ts, a tree whose leaves are of kind
 * "needle" and whose flowers and fruit are cones): its needles in
 * bundles (fascicles) in their sheaths, and a needle cut across; its
 * pollen cones clustered at the base of a new shoot and its seed cones
 * at the tip; a seed cone's two seasons, from the small red cone at
 * pollination through a year when it hardly grows, to its full size,
 * green, and ripe and open; and its winged seed.
 *
 * The crown's needles are drawn by plant-tree.ts, with `tufted` here.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { DEG, lined, oval, seeded, TAU, through } from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import { cell, many, PHLOEM, WALL, walls, XYLEM } from "./plant-sections.ts";
import type { PlantBuild } from "./plant-types.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** The size of an organ up close, in units. */
const SIZE = 4;

/**
 * A mass of needles' outline: a flattened round, its edge bristling
 * with needle tips, flatter underneath, as a pine's tufts of needles
 * stand up off its branches.
 */
export function tufted(c: Vec, r: number, seed: number, n = 44): Vec[] {
  const rand = seeded(seed);
  const ph = rand() * TAU;
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const lump = 1 + 0.1 * libm.sin(3 * t + ph);
    const tip = i % 2 === 0 ? 1 : 0.86;
    const under = libm.sin(t) < 0 ? 0.62 : 0.8;
    return [
      c[0] + r * lump * tip * libm.cos(t),
      c[1] + r * lump * tip * libm.sin(t) * under,
    ];
  });
}

/** A needle on the page: from `a`, `len` long along `ang`, `w` wide, tapering to its point, a little twisted. */
function needle(
  a: Vec,
  ang: number,
  len: number,
  w: number,
  bend: number,
): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  const n = 12;
  for (let j = 0; j <= n; j++) {
    const t = j / n;
    const th = ang + bend * libm.sin(Math.PI * t);
    const c: Vec = [
      a[0] +
        libm.cos(ang) * len * t +
        libm.cos(th + Math.PI / 2) * bend * len * 0.08 * libm.sin(Math.PI * t),
      a[1] +
        libm.sin(ang) * len * t +
        libm.sin(th + Math.PI / 2) * bend * len * 0.08 * libm.sin(Math.PI * t),
    ];
    // Its width as it twists, narrowing to the point.
    const hw =
      (w / 2) *
      (t < 0.85 ? 1 - 0.25 * t : ((1 - t) / 0.15) * 0.79) *
      (0.75 + 0.25 * libm.cos(TAU * t));
    const nx = -libm.sin(ang);
    const ny = libm.cos(ang);
    left.push([c[0] + nx * hw, c[1] + ny * hw]);
    right.push([c[0] - nx * hw, c[1] - ny * hw]);
  }
  return [...left, ...right.reverse()];
}

/** Needles up close: a shoot with its bundles, each its needles from a sheath at the base. */
export function drawNeedles(b: PlantBuild): Whole {
  const leaf = b.leaf;
  const len = leaf.length;
  const shoot = len * 1.5;
  const k = SIZE / shoot;
  const x0 = -shoot * k * 0.5;
  const t = tonesOf(leaf.color);
  const bark = b.trunk.upper !== "" ? b.trunk.upper : b.trunk.color;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const stem: Vec[] = [
    [x0, -0.02],
    [x0 + shoot * k, 0.02],
  ];
  els.push(
    stroked(stem, toned(bark, 0.05), leaf.width * k * 1.6, { key: "twig" }),
  );
  pts.push(...stem);
  const n = 4;
  const fascicles: Element[] = [];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const side = i % 2 === 0 ? 1 : -1;
    const base: Vec = [x0 + u * shoot * k * 0.9, 0];
    const ang = (side > 0 ? 55 : -55) * DEG + 0.15;
    const sh = Math.max(leaf.sheath, 0.2) * k;
    const shw = leaf.width * k * 1.5;
    const top: Vec = [
      base[0] + libm.cos(ang) * sh,
      base[1] + libm.sin(ang) * sh,
    ];
    const sheath: Vec[] = [
      [
        base[0] - libm.sin(ang) * shw * 0.5,
        base[1] + libm.cos(ang) * shw * 0.5,
      ],
      [
        top[0] - libm.sin(ang) * shw * 0.45,
        top[1] + libm.cos(ang) * shw * 0.45,
      ],
      [
        top[0] + libm.sin(ang) * shw * 0.45,
        top[1] - libm.cos(ang) * shw * 0.45,
      ],
      [
        base[0] + libm.sin(ang) * shw * 0.5,
        base[1] - libm.cos(ang) * shw * 0.5,
      ],
    ];
    const blades: Element[] = [];
    const m = Math.max(1, leaf.fascicle);
    for (let j = 0; j < m; j++) {
      const spread = m === 1 ? 0 : ((j / (m - 1)) * 2 - 1) * 9 * DEG;
      const nd = needle(
        top,
        ang + spread,
        len * k * (1 - 0.04 * j),
        leaf.width * k,
        (j % 2 === 0 ? 1 : -1) * 0.12,
      );
      blades.push(filled(nd, j % 2 === 0 ? t.base : t.shade));
      // Its lines of stomata, pale.
      const mid: Vec[] = [];
      for (let q = 1; q < 10; q++) {
        const s = q / 10;
        mid.push([
          top[0] + libm.cos(ang + spread) * len * k * s * 0.97,
          top[1] + libm.sin(ang + spread) * len * k * s * 0.97,
        ]);
      }
      blades.push(
        stroked(mid, toned(leaf.color, 0.22), leaf.width * k * 0.18, {
          opacity: 0.7,
        }),
      );
      pts.push(...nd);
    }
    fascicles.push(
      group({ key: `fascicle${i}` }, [
        group({ key: "needles" }, blades),
        filled(sheath, mix(bark, "#b8b0a0", 0.6), { key: "sheath" }),
      ]),
    );
    if (i === 1) {
      anchors["sheath"] = [(base[0] + top[0]) / 2, (base[1] + top[1]) / 2];
      anchors["needles"] = [
        top[0] + libm.cos(ang) * len * k * 0.6,
        top[1] + libm.sin(ang) * len * k * 0.6,
      ];
      anchors["fascicle"] = top;
    }
  }
  els.push(group({ key: "fascicles" }, fascicles));
  anchors["shoot"] = [x0 + shoot * k * 0.97, 0];
  return { els, pts, anchors };
}

/**
 * A needle cut across, magnified: flat on its face to its bundle's
 * other needle, rounded on its back, under a thick-walled epidermis and
 * a hypodermis, its stomata sunk in rows on both faces; its mesophyll's
 * walls folded in; resin canals round its edge against the hypodermis;
 * inside the endodermis, transfusion tissue round its two bundles,
 * their xylem toward the flat face.
 */
export function needleSection(b: PlantBuild): Whole {
  const a = b.leaf.anatomy;
  if (a?.thickness === undefined) {
    throw new RenderError(
      `this species' needle has no measured section (its thickness and tissues); leave "section" out to draw the needles whole`,
      "section",
    );
  }
  const T = a.thickness;
  const W = Math.max(b.leaf.width * 1e4, T * 1.4);
  const k = (SIZE * 1.05) / W;
  const y0 = T * 0.5 * k;
  // The outline: flat on top, a half-ellipse below, a point a cell in.
  const edge = (inset: number, n = 64): Vec[] => {
    const out: Vec[] = [];
    const hw = (W / 2 - inset) * k;
    const ht = (T - inset * 2) * k;
    for (let i = 0; i <= n; i++) {
      const th = Math.PI + (i / n) * Math.PI;
      out.push([hw * libm.cos(th), y0 - inset * k + ht * libm.sin(th)]);
    }
    return out;
  };
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const green = tonesOf(b.leaf.color);
  const ep = a.epidermis ?? 18;
  const hy = a.hypodermis ?? 8;
  const outline = edge(0);
  els.push(filled(outline, mix(WALL, "#d8c68a", 0.4), { key: "epidermis" }));
  // The epidermis's cells, thick-walled, small, round the edge.
  const ring = (inset: number, size: number): Vec[] => {
    const e = edge(inset, 160);
    const out: Vec[] = [];
    let acc = 0;
    for (let i = 1; i < e.length; i++) {
      acc += Math.hypot(e[i]![0] - e[i - 1]![0], e[i]![1] - e[i - 1]![1]);
      if (acc >= size * k) {
        out.push(e[i]!);
        acc = 0;
      }
    }
    return out;
  };
  const epiCells = ring(ep * 0.5, ep * 1.1).map((c) =>
    oval(c, ep * 0.45 * k, ep * 0.42 * k, 8),
  );
  els.push(walls(epiCells, toned("#d8c68a", -0.2), ep * k * 0.18));
  els.push(filled(edge(ep), mix(WALL, "#c9b98a", 0.3), { key: "hypodermis" }));
  els.push(filled(edge(ep + hy), green.lit, { key: "mesophyll" }));
  anchors["epidermis"] = [
    W * 0.45 * k * libm.cos(-0.5),
    y0 - T * k * 0.98 * libm.sin(0.5) + 0.0,
  ];
  anchors["epidermis"] = edge(ep * 0.5)[40]!;
  anchors["hypodermis"] = edge(ep + hy * 0.5)[52]!;
  // The mesophyll's cells, their walls folded in (plicate).
  const rand = seeded(11);
  const meso: Vec[][] = [];
  const folds: Vec[][] = [];
  const cellS = Math.max(T * 0.06, 30);
  const cyl = {
    cx: 0,
    cy: y0 - T * k * 0.45,
    rx: W * 0.29 * k,
    ry: T * 0.25 * k,
  };
  for (
    let y = y0 - (ep + hy + cellS * 0.6) * k;
    y > y0 - T * k;
    y -= cellS * k
  ) {
    for (let x = -W * 0.5 * k; x < W * 0.5 * k; x += cellS * k * 1.05) {
      const xx = x + (rand() - 0.5) * cellS * k * 0.2;
      // Inside the outline, outside the endodermis.
      const u = xx / ((W / 2 - ep - hy - cellS * 0.5) * k);
      const depth = (y0 - y) / ((T - 2 * (ep + hy) - cellS) * k);
      if (
        Math.abs(u) > 1 ||
        depth > Math.sqrt(Math.max(0, 1 - u * u)) ||
        depth < 0
      ) {
        continue;
      }
      if (
        libm.pow((xx - cyl.cx) / (cyl.rx * 1.12), 2) +
          libm.pow((y - cyl.cy) / (cyl.ry * 1.18), 2) <
        1
      ) {
        continue;
      }
      const r = cellS * k * 0.46;
      meso.push(oval([xx, y], r, r * 0.92, 10, rand()));
      const fa = rand() * TAU;
      folds.push([
        [xx + libm.cos(fa) * r, y + libm.sin(fa) * r],
        [xx + libm.cos(fa) * r * 0.35, y + libm.sin(fa) * r * 0.35],
      ]);
    }
  }
  els.push(
    group({ key: "mesophyllCells" }, [
      many(meso, toned(b.leaf.color, 0.2)),
      walls(meso, green.base, 0.008),
    ]),
  );
  els.push(
    path(
      folds.flatMap((f) => lined(f)),
      { key: "folds", fill: null, stroke: green.base, width: 0.008 },
    ),
  );
  anchors["mesophyll"] = [-W * 0.3 * k, y0 - T * 0.25 * k];
  // The resin canals, round the edge against the hypodermis, each in a
  // ring of epithelial cells.
  const canals = Math.max(0, a.resin ?? 0);
  const canalR = Math.max(T * 0.04, 25) * k;
  const canalAt = edge(ep + hy + (canalR / k) * 1.2, canals * 8);
  const holes: Vec[][] = [];
  const lining: Vec[][] = [];
  for (let i = 0; i < canals; i++) {
    const c = canalAt[Math.round(((i + 0.5) / canals) * (canalAt.length - 1))]!;
    holes.push(oval(c, canalR, canalR, 16));
    for (let j = 0; j < 10; j++) {
      const th = (j / 10) * TAU;
      lining.push(
        oval(
          [
            c[0] + libm.cos(th) * canalR * 1.25,
            c[1] + libm.sin(th) * canalR * 1.25,
          ],
          canalR * 0.32,
          canalR * 0.28,
          8,
          th,
        ),
      );
    }
  }
  if (canals > 0) {
    els.push(many(lining, mix(WALL, "#e6d6a0", 0.5), "epithelium"));
    els.push(many(holes, "#f0d77a", "resinCanals"));
    anchors["resinCanals"] = holes[Math.floor(canals * 0.7)]![0]!;
  }
  // Sunken stomata in rows on both faces: each a pit through the
  // epidermis, its two guard cells at the bottom.
  const rows = Math.max(1, a.rows ?? 6);
  const pits: Vec[][] = [];
  const guards: Vec[][] = [];
  const back = edge(0, rows * 2 + 2);
  const sites: [Vec, number][] = [];
  for (let i = 1; i <= rows; i++) {
    const x = (-0.5 + (i - 0.5) / rows) * W * k * 0.85;
    sites.push([[x, y0], -Math.PI / 2]);
  }
  for (let i = 1; i < back.length - 1; i += 2) {
    const p = back[i]!;
    const q = back[i + 1]!;
    sites.push([p, libm.atan2(q[1] - p[1], q[0] - p[0]) + Math.PI / 2]);
  }
  for (const [p, n] of sites.slice(0, rows * 2)) {
    // `n` points inward.
    const d: Vec = [libm.cos(n), libm.sin(n)];
    const s: Vec = [-d[1], d[0]];
    const g = ep * k * 0.55;
    const bottom: Vec = [
      p[0] + d[0] * ep * k * 1.1,
      p[1] + d[1] * ep * k * 1.1,
    ];
    pits.push([
      [p[0] + s[0] * g, p[1] + s[1] * g],
      [bottom[0] + s[0] * g * 0.5, bottom[1] + s[1] * g * 0.5],
      [bottom[0] - s[0] * g * 0.5, bottom[1] - s[1] * g * 0.5],
      [p[0] - s[0] * g, p[1] - s[1] * g],
    ]);
    for (const sd of [1, -1]) {
      guards.push(
        oval(
          [bottom[0] + s[0] * g * 0.45 * sd, bottom[1] + s[1] * g * 0.45 * sd],
          g * 0.42,
          g * 0.55,
          8,
          n,
        ),
      );
    }
  }
  els.push(many(pits, "#f6f2e4", "stomatalPits"));
  els.push(many(guards, green.base, "stomata"));
  anchors["stomata"] = guards[2]![0]!;
  // The endodermis, a ring of cells round the vascular cylinder, and
  // the transfusion tissue inside it.
  const endo: Vec[][] = [];
  const ne = 40;
  for (let i = 0; i < ne; i++) {
    const th = (i / ne) * TAU;
    endo.push(
      oval(
        [cyl.cx + libm.cos(th) * cyl.rx, cyl.cy + libm.sin(th) * cyl.ry],
        cyl.rx * 0.075,
        cyl.ry * 0.12,
        8,
        th,
      ),
    );
  }
  els.push(
    filled(
      oval([cyl.cx, cyl.cy], cyl.rx * 1.06, cyl.ry * 1.1, 48),
      mix(WALL, "#e8dfb8", 0.3),
      { key: "transfusion" },
    ),
  );
  const trans: Vec[][] = [];
  for (
    let y = cyl.cy - cyl.ry * 0.8;
    y < cyl.cy + cyl.ry * 0.85;
    y += cyl.ry * 0.28
  ) {
    for (
      let x = cyl.cx - cyl.rx * 0.9;
      x < cyl.cx + cyl.rx * 0.9;
      x += cyl.rx * 0.16
    ) {
      if (
        libm.pow((x - cyl.cx) / cyl.rx, 2) +
          libm.pow((y - cyl.cy) / cyl.ry, 2) <
        0.78
      ) {
        trans.push(cell(x, y, cyl.rx * 0.13, cyl.ry * 0.22, cyl.rx * 0.03));
      }
    }
  }
  els.push(walls(trans, toned("#e8dfb8", -0.25), 0.006));
  els.push(
    group({ key: "endodermis" }, [
      many(endo, "#e0c890"),
      walls(endo, toned("#e0c890", -0.3), 0.008),
    ]),
  );
  anchors["endodermis"] = [cyl.cx + cyl.rx, cyl.cy];
  anchors["transfusion"] = [cyl.cx - cyl.rx * 0.75, cyl.cy - cyl.ry * 0.2];
  // The two bundles, side by side, xylem toward the flat face.
  for (const s of [-1, 1]) {
    const bx = cyl.cx + s * cyl.rx * 0.32;
    els.push(
      filled(
        oval([bx, cyl.cy + cyl.ry * 0.25], cyl.rx * 0.22, cyl.ry * 0.3, 16),
        XYLEM,
        { key: s < 0 ? "xylem" : "xylem2" },
      ),
    );
    els.push(
      filled(
        oval([bx, cyl.cy - cyl.ry * 0.3], cyl.rx * 0.2, cyl.ry * 0.26, 16),
        PHLOEM,
        { key: s < 0 ? "phloem" : "phloem2" },
      ),
    );
  }
  anchors["xylem"] = [cyl.cx - cyl.rx * 0.32, cyl.cy + cyl.ry * 0.25];
  anchors["phloem"] = [cyl.cx - cyl.rx * 0.32, cyl.cy - cyl.ry * 0.3];
  return { els: [group({ key: "section" }, els)], pts: outline, anchors };
}

/**
 * A cone on the page, from its base at `o` along `ang`, `len` long and
 * `wid` wide: ovoid, widest a third of the way up, tiled with its
 * scales' rhombic ends (apophyses), each with its boss (umbo), in rows
 * that alternate round it. Open, each scale stands off the axis, the
 * dark between them showing.
 */
function coneBody(
  o: Vec,
  ang: number,
  len: number,
  wid: number,
  n: number,
  color: string,
  open: number,
): { els: Element[]; pts: Vec[]; tip: Vec } {
  const d: Vec = [libm.cos(ang), libm.sin(ang)];
  const s: Vec = [-d[1], d[0]];
  const at = (u: number, v: number): Vec => [
    o[0] + d[0] * u + s[0] * v,
    o[1] + d[1] * u + s[1] * v,
  ];
  const swell = 1 + 0.45 * open;
  const half = (t: number): number =>
    (wid / 2) *
    swell *
    (t < 0.35
      ? 0.35 + 0.65 * libm.sin((Math.PI / 2) * (t / 0.35))
      : libm.pow(libm.cos((Math.PI / 2) * ((t - 0.35) / 0.65)), 0.7));
  const side: Vec[] = [];
  const back: Vec[] = [];
  for (let j = 0; j <= 20; j++) {
    const t = j / 20;
    side.push(at(t * len, half(t)));
    back.push(at(t * len, -half(t)));
  }
  const shape = [...side, ...back.reverse()];
  const tn = tonesOf(color);
  const els: Element[] = [filled(shape, toned(color, -0.45), { key: "axis" })];
  // Rows of scales along it, a ring of them round it in each, the rows
  // offset by half a scale.
  const around = 8;
  const rows = Math.max(3, Math.round(Math.max(8, n) / around));
  const scales: Vec[][] = [];
  const umbos: Vec[][] = [];
  const shown: { t: number; a: number }[] = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < around; j++) {
      const a = ((j + 0.5 * (i % 2)) / around) * TAU;
      if (libm.cos(a) > -0.05) {
        shown.push({ t: (i + 0.5) / rows, a });
      }
    }
  }
  shown.sort((p, q) => libm.cos(p.a) - libm.cos(q.a));
  const gap = lerp(1, 0.72, open);
  for (const { t, a } of shown) {
    const r = half(t);
    const v = libm.sin(a);
    const f = libm.cos(a);
    const c = at(t * len, v * r);
    // Its height along the cone, and its width round it, foreshortened.
    const h = (len / rows) * 0.62 * gap;
    const w = r * (TAU / around) * 0.55 * Math.max(0.15, f) * gap;
    const pa = (q: number, x: number): Vec => [
      c[0] + d[0] * q + s[0] * x,
      c[1] + d[1] * q + s[1] * x,
    ];
    scales.push([pa(-h, 0), pa(0, -w), pa(h, 0), pa(0, w)]);
    umbos.push(
      oval(pa(h * 0.1, 0), Math.min(h, w) * 0.18, Math.min(h, w) * 0.18, 6),
    );
  }
  els.push(
    group({ key: "scales" }, [
      many(scales, tn.base),
      walls(scales, toned(color, -0.3), Math.max(0.006, len * 0.01)),
    ]),
  );
  els.push(many(umbos, toned(color, -0.25), "umbo"));
  return { els, pts: shape, tip: at(len, 0) };
}

/** A conifer's cones in flower: its pollen cones clustered at the base of a new shoot, its seed cones at the tip. */
export function drawConeFlowers(b: PlantBuild): Whole {
  const fl = b.flower;
  const shoot = Math.max(fl.male * 5, fl.length * 6);
  const k = SIZE / (shoot * 1.15);
  const base: Vec = [0, -SIZE * 0.45];
  const top: Vec = [0, base[1] + shoot * k];
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const t = tonesOf(b.leaf.color);
  const shootLine: Vec[] = [base, [0.02, (base[1] + top[1]) / 2], top];
  // The young needles, short, still close to the shoot above the cones.
  const needles: Vec[][] = [];
  for (let i = 0; i < 14; i++) {
    const u = 0.45 + (i / 14) * 0.45;
    const p: Vec = [0, base[1] + u * shoot * k];
    const sd = i % 2 === 0 ? 1 : -1;
    const l = b.leaf.length * k * 0.35;
    needles.push([p, [p[0] + sd * l * 0.5, p[1] + l * 0.85]]);
  }
  els.push(
    path(
      needles.flatMap((n) => lined(n)),
      {
        key: "needles",
        fill: null,
        stroke: t.base,
        width: b.leaf.width * k,
        cap: "round",
      },
    ),
  );
  els.push(
    stroked(shootLine, mix(b.leaf.color, "#c8b48a", 0.5), fl.male * k * 0.25, {
      key: "twig",
    }),
  );
  pts.push(...shootLine, ...needles.flat());
  // The pollen cones, round the shoot's base, the far ones first.
  const males: { near: number; el: Vec[] }[] = [];
  const n = Math.max(1, fl.count);
  for (let i = 0; i < n; i++) {
    const a = i * 137.5 * DEG;
    const u = 0.05 + (i / n) * 0.3;
    const p: Vec = [libm.sin(a) * fl.male * k * 0.35, base[1] + u * shoot * k];
    const ang = Math.PI / 2 - libm.sin(a) * 0.7;
    const L = fl.male * k;
    const c: Vec = [
      p[0] + libm.cos(ang) * L * 0.5,
      p[1] + libm.sin(ang) * L * 0.5,
    ];
    males.push({ near: libm.cos(a), el: oval(c, L * 0.5, L * 0.2, 14, ang) });
  }
  males.sort((p, q) => p.near - q.near);
  const mt = tonesOf(fl.maleColor);
  els.push(
    group({ key: "pollenCones" }, [
      many(
        males.map((m) => m.el),
        mt.base,
      ),
      walls(
        males.map((m) => m.el),
        mt.shade,
        0.012,
      ),
    ]),
  );
  pts.push(...males.flatMap((m) => m.el));
  anchors["pollenCones"] = males.at(-1)!.el[0]!;
  // The seed cones at the tip, on short stalks.
  const seedCones: Element[] = [];
  for (const sd of [-1, 1]) {
    const ang = Math.PI / 2 + sd * 0.3;
    const o: Vec = [
      top[0] + libm.cos(ang) * fl.length * k * 0.3,
      top[1] + libm.sin(ang) * fl.length * k * 0.3,
    ];
    const c = coneBody(o, ang, fl.length * k, fl.width * k, 14, fl.color, 0);
    seedCones.push(group({ key: sd < 0 ? "seedCone" : "seedCone2" }, c.els));
    pts.push(...c.pts);
    if (sd > 0) {
      anchors["seedCones"] = c.tip;
    }
  }
  els.push(group({ key: "seedCones" }, seedCones));
  anchors["shoot"] = shootLine[1]!;
  anchors["needles"] = needles[12]![1]!;
  return { els, pts, anchors };
}

/**
 * A seed cone over its two seasons, `g` from 0 to 3: small and red at
 * pollination, pointing out from its shoot (0); turned back on its
 * stalk, a year on, hardly grown (1); grown to its full size, green, in
 * its second summer (2); ripe, its scales open to let its seeds go (3).
 */
export function drawConeClose(b: PlantBuild, g: number): Whole {
  const fl = b.flower;
  const fr = b.fruit;
  // A cone at the end of its first season: from an eighth to a fifth of
  // its grown length (Krugman and Jenkinson 2008).
  const year1 = fr.length * 0.17;
  const len =
    g < 1
      ? lerp(fl.length, year1, smoothstep(g))
      : g < 2
        ? lerp(year1, fr.length, smoothstep(g - 1))
        : fr.length;
  const wid =
    len *
    lerp(fl.width / fl.length, fr.width / fr.length, smoothstep(clamp(g - 1)));
  const color =
    g < 1
      ? mix(fl.color, mix(fr.unripe, fr.color, 0.5), smoothstep(g))
      : g < 2
        ? mix(mix(fr.unripe, fr.color, 0.5), fr.unripe, smoothstep(g - 1))
        : mix(fr.unripe, fr.color, smoothstep(clamp((g - 2) / 0.6)));
  const open = smoothstep(clamp((g - 2.5) / 0.5));
  const k = SIZE / (fr.length * 1.6);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const bark = b.trunk.upper !== "" ? b.trunk.upper : b.trunk.color;
  // The shoot it is borne on, across the top.
  const twig: Vec[] = [
    [-SIZE * 0.5, SIZE * 0.42],
    [SIZE * 0.5, SIZE * 0.38],
  ];
  els.push(
    stroked(twig, toned(bark, 0.05), fr.length * k * 0.08, { key: "twig" }),
  );
  pts.push(...twig);
  // Pointing out at first; turned back on its stalk once pollinated.
  const ang = lerp(40, -100, smoothstep(clamp(g))) * DEG;
  const o: Vec = [0, SIZE * 0.4];
  const stalk = fr.length * k * 0.12;
  const so: Vec = [o[0] + libm.cos(ang) * stalk, o[1] + libm.sin(ang) * stalk];
  els.push(
    stroked([o, so], toned(bark, 0.1), fr.length * k * 0.05, { key: "stalk" }),
  );
  const c = coneBody(so, ang, len * k, wid * k, fr.scales, color, open);
  els.push(group({ key: "seedCone" }, c.els));
  pts.push(...c.pts);
  anchors["seedCone"] = [(so[0] + c.tip[0]) / 2, (so[1] + c.tip[1]) / 2];
  anchors["scales"] = [
    so[0] + (c.tip[0] - so[0]) * 0.6 + wid * k * 0.2,
    so[1] + (c.tip[1] - so[1]) * 0.6,
  ];
  anchors["stalk"] = so;
  // Ripe and open, its winged seeds spinning away.
  if (open > 0.3) {
    const seeds: Element[] = [];
    const rand = seeded(3);
    for (let i = 0; i < 4; i++) {
      const p: Vec = [
        c.tip[0] + (rand() - 0.2) * SIZE * 0.4,
        c.tip[1] + (rand() - 0.6) * SIZE * 0.3,
      ];
      const w = wingedSeed(b, p, rand() * TAU, k * 0.9);
      seeds.push(group({ key: `seed${i}` }, w.els));
      pts.push(...w.pts);
    }
    els.push(
      group(
        { key: "seeds", opacity: smoothstep(clamp((open - 0.3) / 0.7)) },
        seeds,
      ),
    );
  }
  return { els, pts, anchors };
}

/** A winged seed at `c`, its wing along `ang`. */
function wingedSeed(
  b: PlantBuild,
  c: Vec,
  ang: number,
  k: number,
): { els: Element[]; pts: Vec[] } {
  const sd = b.seed;
  const d: Vec = [libm.cos(ang), libm.sin(ang)];
  const s: Vec = [-d[1], d[0]];
  const at = (u: number, v: number): Vec => [
    c[0] + d[0] * u * k + s[0] * v * k,
    c[1] + d[1] * u * k + s[1] * v * k,
  ];
  const W = sd.wing;
  const ww = W * 0.32;
  // The wing: an oblong blade, its far edge curved, the seed at its base.
  const wing = through(
    [
      at(0, -sd.width * 0.5),
      at(W * 0.6, -ww * 0.55),
      at(W, -ww * 0.2),
      at(W * 0.95, ww * 0.25),
      at(W * 0.5, ww * 0.5),
      at(0, sd.width * 0.5),
    ],
    5,
  );
  const body = oval(at(0, 0), (sd.length * k) / 2, (sd.width * k) / 2, 14, ang);
  const veins: Vec[][] = [0.2, 0.45, 0.7].map((f) => [
    at(sd.length * 0.4, (f - 0.45) * ww * 0.6),
    at(W * 0.9, (f - 0.45) * ww),
  ]);
  return {
    els: [
      filled(wing, sd.wingColor, { key: "wing", opacity: 0.9 }),
      path(
        veins.flatMap((v) => lined(v)),
        {
          fill: null,
          stroke: toned(sd.wingColor, -0.15),
          width: Math.max(0.004, sd.length * k * 0.04),
          opacity: 0.6,
        },
      ),
      filled(body, sd.color, { key: "seed" }),
    ],
    pts: [...wing, ...body],
  };
}

/** A winged seed up close. */
export function drawWingedSeed(b: PlantBuild): Whole {
  const sd = b.seed;
  const k = SIZE / (sd.length * 0.5 + sd.wing) / 1.05;
  const c: Vec = [-SIZE * 0.45, 0];
  const w = wingedSeed(b, c, 0.08, k);
  return {
    els: w.els,
    pts: w.pts,
    anchors: { seed: c, wing: [c[0] + sd.wing * k * 0.6, 0.03] },
  };
}

/** A tuft's outline as a path, its needle tips kept sharp. */
export function tuftPath(pts: readonly Vec[]): P.Path {
  return P.polyline(pts, true);
}
