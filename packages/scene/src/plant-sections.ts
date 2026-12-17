/**
 * A plant's organs cut (plant.ts, `section`): a leaf across, its tissues
 * in their measured thicknesses; a stem across, its vascular bundles in a
 * ring or a trunk's wood in its rings; a flower down its middle; a seed
 * down its middle, its embryo between its seed leaves or in its
 * endosperm.
 *
 * Cells are drawn as cells, packed as they are packed: a palisade's
 * columns, a spongy mesophyll's loose rounds about its air spaces, a
 * bundle's wide xylem vessels over its narrow phloem. Their count and
 * placing is judged from the tissue's measured depth; their sizes are
 * drawn in proportion to it (notebooks/assets.md).
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import {
  acornOutline,
  DEG,
  lined,
  oval,
  seeded,
  TAU,
  through,
} from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import type { Organ, PlantBuild } from "./plant-types.ts";
import * as libm from "./libm.ts";

/** The section's width in the drawing, in units. */
const SIZE = 4.4;

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

export const WALL = "#f3f0dc";
/** A leaf's hairs: the epidermis drawn out, a shade darker so they read on a white page. */
const HAIR = "#d6ccab";
export const CHLOROPLAST = "#2f6a2a";
export const XYLEM = "#b4546a";
export const PHLOEM = "#e6d27a";
export const CAMBIUM = "#c9b45a";
/** The least a trunk's rings are apart on the page, in frame units, for them to read at story size. */
const RING_LEGIBLE = 0.1;

/** A cell: a rounded box, `r` its corner. */
export function cell(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): Vec[] {
  const rr = Math.min(r, w / 2, h / 2);
  const out: Vec[] = [];
  const corners: [number, number, number][] = [
    [x + w - rr, y + h - rr, 0],
    [x + rr, y + h - rr, 90],
    [x + rr, y + rr, 180],
    [x + w - rr, y + rr, 270],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= 3; i++) {
      const a = (a0 + i * 30) * DEG;
      out.push([cx + rr * libm.cos(a), cy + rr * libm.sin(a)]);
    }
  }
  return out;
}

/** Many shapes as one path, filled. */
export function many(
  shapes: readonly Vec[][],
  fill: string,
  key?: string,
): Element {
  return path(
    shapes.flatMap((s) => lined(s, true)),
    { fill, stroke: null, ...(key === undefined ? {} : { key }) },
  );
}

/** Many shapes as one path, outlined. */
export function walls(
  shapes: readonly Vec[][],
  color: string,
  width: number,
): Element {
  return path(
    shapes.flatMap((s) => lined(s, true)),
    { fill: null, stroke: color, width, join: "round" },
  );
}

// ----- The leaf across ------------------------------------------------------------

function leafSection(b: PlantBuild): Whole {
  const a = b.leaf.anatomy;
  if (a?.thickness === undefined) {
    throw new RenderError(
      `this species' leaf has no measured section (its thickness and tissues); leave "section" out to draw the leaf whole`,
      "section",
    );
  }
  const T = a.thickness;
  const W = T * 2.4;
  const k = SIZE / W;
  const x0 = -SIZE / 2;
  const rand = seeded(7);
  const eu = a.epidermis ?? T * 0.08;
  const el = eu * 0.8;
  const cut = Math.max(a.cuticle ?? 0, T * 0.008);
  // A hypodermis under either epidermis, its rows of large clear cells
  // `hypodermis` µm deep in all; none where no rows are given.
  const hRowsUp = a.upperHypodermis ?? 0;
  const hRowsDown = a.lowerHypodermis ?? 0;
  const hu = hRowsUp > 0 ? (a.hypodermis ?? 0) : 0;
  const hl = hRowsDown > 0 ? (a.hypodermis ?? 0) : 0;
  const meso = T - eu - el - hu - hl;
  const pal = (a.palisade ?? 1) > 0 ? meso * (a.palisadeShare ?? 0.45) : 0;
  const yTop = T / 2;
  const y = (v: number) => v * k;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const green = tonesOf(b.leaf.color);
  // The mesophyll's air, under the cells.
  els.push(
    filled(
      [
        [x0, y(yTop - eu)],
        [x0 + SIZE, y(yTop - eu)],
        [x0 + SIZE, y(-yTop + el)],
        [x0, y(-yTop + el)],
      ],
      mix(b.leaf.color, "#f4f7ee", 0.82),
      { key: "airSpaces" },
    ),
  );
  // The epidermis above: a row of flat cells under the cuticle.
  const epi = (top: number, h: number, key: string): Element => {
    const cells: Vec[][] = [];
    let x = 0;
    while (x < W - 1) {
      const w = Math.min(h * (1.3 + rand() * 0.8), W - x);
      cells.push(cell(x0 + x * k, y(top - h), w * k, h * k, h * k * 0.25));
      x += w;
    }
    return group({ key }, [
      many(cells, WALL),
      walls(cells, toned(b.leaf.color, -0.1), 0.012),
    ]);
  };
  els.push(epi(yTop, eu, "upperEpidermis"));
  els.push(epi(-yTop + el, el, "lowerEpidermis"));
  els.push(
    filled(
      [
        [x0, y(yTop + cut)],
        [x0 + SIZE, y(yTop + cut)],
        [x0 + SIZE, y(yTop)],
        [x0, y(yTop)],
      ],
      "#e9d98c",
      { key: "cuticle" },
    ),
  );
  els.push(
    filled(
      [
        [x0, y(-yTop)],
        [x0 + SIZE, y(-yTop)],
        [x0 + SIZE, y(-yTop - cut * 0.7)],
        [x0, y(-yTop - cut * 0.7)],
      ],
      "#e9d98c",
    ),
  );
  anchors["cuticle"] = [x0 + SIZE * 0.12, y(yTop + cut / 2)];
  anchors["upperEpidermis"] = [x0 + SIZE * 0.2, y(yTop - eu / 2)];
  anchors["lowerEpidermis"] = [x0 + SIZE * 0.85, y(-yTop + el / 2)];
  const dots: Vec[][] = [];
  // The palisade: columns of cells, packed with chloroplasts along their walls.
  const vein = {
    x: W * 0.5,
    y: yTop - eu - hu - pal,
    r: Math.min(meso * 0.32, T * 0.2),
  };
  if (pal > 0) {
    const rows = Math.max(1, a.palisade ?? 1);
    const h = pal / rows;
    const cw = Math.max(h / 3.2, T * 0.035);
    const cells: Vec[][] = [];
    for (let r = 0; r < rows; r++) {
      let x = cw * 0.15 * (r % 2);
      while (x < W - cw * 0.5) {
        const w = cw * (0.85 + rand() * 0.2);
        const top = yTop - eu - hu - r * h - h * 0.03;
        const cx = x + w / 2;
        if (Math.abs(cx - vein.x) > vein.r * 1.15 || r < rows - 1) {
          cells.push(
            cell(
              x0 + (x + w * 0.06) * k,
              y(top - h * 0.94),
              w * 0.88 * k,
              h * 0.92 * k,
              w * 0.4 * k,
            ),
          );
          for (let j = 0; j < 5; j++) {
            const yy = top - h * (0.15 + j * 0.17);
            dots.push(
              oval(
                [x0 + (x + w * 0.2) * k, y(yy)],
                w * 0.11 * k,
                w * 0.16 * k,
                6,
              ),
            );
            dots.push(
              oval(
                [x0 + (x + w * 0.8) * k, y(yy - h * 0.08)],
                w * 0.11 * k,
                w * 0.16 * k,
                6,
              ),
            );
          }
        }
        x += w;
      }
    }
    els.push(
      group({ key: "palisade" }, [
        many(cells, green.lit),
        walls(cells, green.base, 0.01),
      ]),
    );
    anchors["palisade"] = [x0 + SIZE * 0.25, y(yTop - eu - hu - pal / 2)];
  }
  // The spongy mesophyll: loose, rounded cells about air spaces, and
  // the chambers inside the stomata kept clear.
  const sp = meso - pal;
  // As many stomata as a cut this wide meets: those within a guard
  // cell's length (about 25 um) of its plane.
  const stomataBelow = Math.max(
    1,
    Math.round((W / 1000) * (a.lowerDensity ?? 150) * 0.025),
  );
  const pores: number[] = Array.from(
    { length: stomataBelow },
    (_, i) =>
      W * ((i + 0.5) / stomataBelow) * 0.9 +
      W * 0.05 +
      (i === 0 ? -W * 0.12 : 0),
  );
  const spongy: Vec[][] = [];
  const size = Math.max(T * 0.07, Math.min(sp / 3, T * 0.11));
  const bottom = -yTop + el + hl;
  const top = yTop - eu - hu - pal;
  for (let yy = bottom + size * 0.7; yy < top - size * 0.4; yy += size * 1.05) {
    for (
      let x = size * 0.6 * rand();
      x < W;
      x += size * (1.15 + rand() * 0.35)
    ) {
      const cy = yy + (rand() - 0.5) * size * 0.3;
      if (Math.hypot(x - vein.x, (cy - vein.y) * 1.2) < vein.r * 1.25) {
        continue;
      }
      if (
        pores.some(
          (p) => Math.abs(p - x) < size * 0.9 && cy < bottom + size * 1.4,
        )
      ) {
        continue;
      }
      const r = size * (0.4 + rand() * 0.14);
      spongy.push(
        oval(
          [x0 + x * k, y(cy)],
          r * k * (1 + rand() * 0.3),
          r * k,
          12,
          rand() * 3,
        ),
      );
      dots.push(
        oval(
          [x0 + (x - r * 0.5) * k, y(cy + r * 0.3)],
          r * 0.16 * k,
          r * 0.12 * k,
          6,
        ),
      );
      dots.push(
        oval(
          [x0 + (x + r * 0.45) * k, y(cy - r * 0.2)],
          r * 0.16 * k,
          r * 0.12 * k,
          6,
        ),
      );
    }
  }
  els.push(
    group({ key: "spongy" }, [
      many(spongy, toned(b.leaf.color, 0.16)),
      walls(spongy, green.base, 0.01),
    ]),
  );
  anchors["spongy"] = [x0 + SIZE * 0.7, y(bottom + sp * 0.45)];
  anchors["airSpaces"] = [x0 + SIZE * 0.66, y(bottom + sp * 0.2)];
  els.push(many(dots, CHLOROPLAST, "chloroplasts"));
  anchors["chloroplasts"] = [x0 + SIZE * 0.1, y(yTop - eu - hu - pal * 0.3)];
  // The hypodermis: its clear cells, parted where a stoma's chamber
  // opens through them.
  const hypo = (
    top: number,
    h: number,
    rows: number,
    gaps: readonly number[],
    key: string,
  ): Element => {
    const cells: Vec[][] = [];
    const ch = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = (r % 2) * ch * 0.6;
      while (x < W - ch * 0.3) {
        const w = Math.min(ch * (1.1 + rand() * 0.5), W - x);
        const mid = x + w / 2;
        if (!gaps.some((g) => Math.abs(g - mid) < el * 1.4)) {
          cells.push(
            cell(
              x0 + (x + w * 0.04) * k,
              y(top - (r + 1) * ch + ch * 0.04),
              w * 0.92 * k,
              ch * 0.92 * k,
              ch * 0.3 * k,
            ),
          );
        }
        x += w;
      }
    }
    return group({ key }, [
      many(cells, mix(b.leaf.color, "#f6f8ee", 0.9)),
      walls(cells, toned(b.leaf.color, 0.05), 0.01),
    ]);
  };
  if (hu > 0) {
    els.push(hypo(yTop - eu, hu, hRowsUp, [W * 0.78], "upperHypodermis"));
    anchors["upperHypodermis"] = [x0 + SIZE * 0.4, y(yTop - eu - hu / 2)];
  }
  if (hl > 0) {
    els.push(hypo(-yTop + el + hl, hl, hRowsDown, pores, "lowerHypodermis"));
    anchors["lowerHypodermis"] = [x0 + SIZE * 0.3, y(-yTop + el + hl / 2)];
  }
  // The stomata: two guard cells about the pore through the lower
  // epidermis (and the upper, where it has them).
  const stoma = (x: number, yy: number, up: boolean): Element => {
    const g = el * 0.85;
    const cx = x0 + x * k;
    const cy = y(yy);
    const lips: Vec[][] = [-1, 1].map((s) =>
      oval([cx + s * g * 0.62 * k, cy], g * 0.5 * k, g * 0.62 * k, 14),
    );
    const gap: Vec[] = [
      [cx - g * 0.14 * k, cy + (up ? -1 : 1) * g * 0.9 * k],
      [cx + g * 0.14 * k, cy + (up ? -1 : 1) * g * 0.9 * k],
      [cx + g * 0.1 * k, cy - (up ? -1 : 1) * g * 0.9 * k],
      [cx - g * 0.1 * k, cy - (up ? -1 : 1) * g * 0.9 * k],
    ];
    return group({}, [
      filled(gap, mix(b.leaf.color, "#f4f7ee", 0.82)),
      many(lips, green.lit, "guardCells"),
      walls(lips, green.shade, 0.012),
    ]);
  };
  const stomata: Element[] = pores.map((x) => stoma(x, -yTop + el / 2, false));
  if (a.stomata === "both") {
    stomata.push(stoma(W * 0.78, yTop - eu / 2, true));
  }
  els.push(group({ key: "stomata" }, stomata));
  anchors["stoma"] = [x0 + pores[0]! * k, y(-yTop + el / 2)];
  // The vein: a bundle in its sheath, xylem above (toward the upper
  // face), phloem below.
  const vx = x0 + vein.x * k;
  const vy = y(vein.y);
  const R = vein.r * k;
  const sheath: Vec[][] = [];
  const ns = 14;
  for (let i = 0; i < ns; i++) {
    const t = (i / ns) * TAU;
    sheath.push(
      oval(
        [vx + libm.cos(t) * R * 0.86, vy + libm.sin(t) * R * 0.86],
        R * 0.2,
        R * 0.17,
        10,
        t,
      ),
    );
  }
  const xylem: Vec[][] = [];
  const phloem: Vec[][] = [];
  for (let i = 0; i < 7; i++) {
    const t = (i / 6 - 0.5) * 1.6;
    xylem.push(
      oval(
        [vx + t * R * 0.36, vy + R * (0.18 + 0.2 * libm.cos(t))],
        R * 0.12 * (1.1 - Math.abs(t) * 0.3),
        R * 0.12 * (1.1 - Math.abs(t) * 0.3),
        10,
      ),
    );
  }
  for (let i = 0; i < 9; i++) {
    const t = (i / 8 - 0.5) * 1.7;
    phloem.push(
      oval(
        [vx + t * R * 0.34, vy - R * (0.32 + 0.1 * libm.cos(t * 2))],
        R * 0.06,
        R * 0.06,
        8,
      ),
    );
  }
  els.push(
    group({ key: "vein" }, [
      filled(oval([vx, vy], R, R, 24), toned(b.leaf.color, 0.3), {
        key: "bundleSheath",
      }),
      many(sheath, toned(b.leaf.color, 0.08)),
      filled(oval([vx, vy - R * 0.32], R * 0.42, R * 0.2, 16), PHLOEM, {
        key: "phloem",
      }),
      many(phloem, toned(PHLOEM, -0.15)),
      group({ key: "xylem" }, [
        many(xylem, "#f6e9ec"),
        walls(xylem, XYLEM, 0.022),
      ]),
    ]),
  );
  anchors["vein"] = [vx, vy];
  anchors["xylem"] = [vx, vy + R * 0.3];
  anchors["phloem"] = [vx, vy - R * 0.32];
  if (a.hairs === true || b.stem.hairs) {
    const hairs: Element[] = [];
    for (const [i, [x, up]] of (
      [
        [0.12, true],
        [0.62, true],
        [0.35, false],
      ] as const
    ).entries()) {
      const bx = x0 + W * x * k;
      const by = y(up ? yTop + cut : -yTop - cut);
      const line: Vec[] = through(
        [
          [bx, by],
          [bx + T * 0.05 * k, by + (up ? 1 : -1) * T * 0.18 * k],
          [bx + T * 0.16 * k, by + (up ? 1 : -1) * T * 0.3 * k],
        ],
        5,
      );
      hairs.push(stroked(line, HAIR, T * 0.035 * k, { key: `hair${i}` }));
    }
    els.push(group({ key: "hairs" }, hairs));
  }
  const pts: Vec[] = [
    [x0, y(yTop + T * 0.35)],
    [x0 + SIZE, y(-yTop - T * 0.35)],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

// ----- The stem across ------------------------------------------------------------

function stemSection(b: PlantBuild): Whole {
  if (b.form === "tree") {
    return woodSection(b);
  }
  const a = b.stem.anatomy;
  if (
    a === undefined ||
    (a.bundles ?? "ring") !== "ring" ||
    a.count === undefined
  ) {
    throw new RenderError(
      `this species' stem has no measured section (its bundles counted in a ring)`,
      "section",
    );
  }
  const R = SIZE / 2;
  const rand = seeded(3);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const stemT = tonesOf(b.stem.color);
  const n = a.count;
  const ring = R * 0.72;
  const coll = Math.max(1, a.collenchyma ?? 3);
  const hollow = a.hollow === true;
  // The hollow where the pith was torn away as the stem grew: open, so
  // what lies behind the cut shows through it, as through every hollow
  // a section draws.
  const pithR = ring * 0.82;
  const torn: Vec[] | undefined = hollow
    ? Array.from({ length: 40 }, (_, i) => {
        const t = (i / 40) * TAU;
        const r = pithR * (0.7 + 0.06 * libm.sin(t * 7) + 0.04 * rand());
        return [r * libm.cos(t), r * libm.sin(t)];
      })
    : undefined;
  // A disc of tissue, round the hollow where there is one.
  const disc = (r: number, fill: string, key: string): Element =>
    torn === undefined
      ? filled(oval([0, 0], r, r, 72), fill, { key })
      : path(
          [
            ...lined(oval([0, 0], r, r, 72), true),
            ...lined([...torn].reverse(), true),
          ],
          {
            fill,
            stroke: null,
            key,
          },
        );
  // The epidermis and its hairs.
  els.push(disc(R, stemT.base, "epidermis"));
  els.push(disc(R * 0.975, stemT.lit, "collenchyma"));
  // The cortex: parenchyma cells, pale.
  const cortexR = R * (0.975 - 0.025 * coll);
  els.push(disc(cortexR, "#eef0de", "cortex"));
  const cells: Vec[][] = [];
  for (let r = ring * 1.08; r < cortexR * 0.98; r += R * 0.05) {
    const m = Math.floor((TAU * r) / (R * 0.055));
    for (let i = 0; i < m; i++) {
      const t = (i + rand() * 0.3) * (TAU / m);
      cells.push(
        oval([r * libm.cos(t), r * libm.sin(t)], R * 0.024, R * 0.022, 8, t),
      );
    }
  }
  els.push(walls(cells, "#cfd6b8", 0.008));
  // The pith, or what is left of it round the hollow.
  if (torn !== undefined) {
    els.push(
      path(
        [
          ...lined(oval([0, 0], pithR, pithR, 48), true),
          ...lined([...torn].reverse(), true),
        ],
        {
          fill: "#f2f1e6",
          stroke: null,
          key: "pith",
        },
      ),
    );
    // The torn edge of the hollow: crushed cells.
    els.push(
      stroked([...torn, torn[0]!], "#c9c6b0", R * 0.018, { key: "hollow" }),
    );
    anchors["hollow"] = [0, 0];
  } else {
    els.push(
      filled(oval([0, 0], pithR, pithR, 48), "#f5f3e8", { key: "pith" }),
    );
    const pc: Vec[][] = [];
    for (let r = R * 0.06; r < pithR * 0.95; r += R * 0.08) {
      const m = Math.max(1, Math.floor((TAU * r) / (R * 0.085)));
      for (let i = 0; i < m; i++) {
        const t = (i + rand() * 0.4) * (TAU / m);
        pc.push(
          oval([r * libm.cos(t), r * libm.sin(t)], R * 0.04, R * 0.036, 8, t),
        );
      }
    }
    els.push(walls(pc, "#dcdcc8", 0.008));
  }
  anchors["pith"] =
    torn === undefined
      ? [pithR * 0.3, -pithR * 0.35]
      : [pithR * 0.9 * Math.SQRT1_2, -pithR * 0.9 * Math.SQRT1_2];
  // The bundles: each a wedge, phloem outward under a cap of fibers,
  // the cambium between, xylem inward; their sizes alternate as the
  // stem's bundles do.
  const bundles: Element[] = [];
  const bw = Math.min(((TAU * ring) / n) * 0.62, R * 0.2);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU + 0.1;
    const big = i % 2 === 0 ? 1 : 0.7;
    const h = R * 0.28 * big;
    const w = bw * big;
    const at = (u: number, v: number): Vec => {
      const r = ring + u;
      return [
        r * libm.cos(t) - v * libm.sin(t),
        r * libm.sin(t) + v * libm.cos(t),
      ];
    };
    const wedge = (u0: number, u1: number, w0: number, w1: number): Vec[] =>
      through(
        [
          at(u0, -w0),
          at((u0 + u1) / 2, (-(w0 + w1) / 2) * 1.08),
          at(u1, -w1),
          at(u1, w1),
          at((u0 + u1) / 2, ((w0 + w1) / 2) * 1.08),
          at(u0, w0),
        ],
        3,
        true,
      );
    const vessels: Vec[][] = [];
    for (let j = 0; j < 5; j++) {
      const u = -h * (0.1 + j * 0.14);
      const v = (j % 2 === 0 ? -1 : 1) * w * 0.18 * (j > 0 ? 1 : 0);
      vessels.push(
        oval(at(u, v), w * 0.14 * (1 - j * 0.1), w * 0.14 * (1 - j * 0.1), 8),
      );
    }
    bundles.push(
      group({ key: `bundle${i}` }, [
        filled(wedge(h * 0.42, h * 0.62, w * 0.42, w * 0.28), "#e8d9a6", {
          key: "fibers",
        }),
        filled(wedge(h * 0.08, h * 0.44, w * 0.5, w * 0.44), PHLOEM, {
          key: "phloem",
        }),
        filled(wedge(0, h * 0.1, w * 0.52, w * 0.52), CAMBIUM, {
          key: "cambium",
        }),
        filled(wedge(-h * 0.72, 0, w * 0.3, w * 0.5), "#f1dfe2", {
          key: "xylem",
        }),
        walls(vessels, XYLEM, 0.016),
      ]),
    );
    if (i === 0) {
      anchors["xylem"] = at(-h * 0.35, 0);
      anchors["phloem"] = at(h * 0.25, 0);
      anchors["cambium"] = at(h * 0.05, 0);
      anchors["bundle"] = at(0, 0);
    }
  }
  els.push(group({ key: "bundles" }, bundles));
  if (b.stem.hairs) {
    const hairs: Vec[][] = [];
    for (let i = 0; i < 18; i++) {
      const t = (i / 18) * TAU + rand() * 0.2;
      hairs.push([
        [R * libm.cos(t), R * libm.sin(t)],
        [R * 1.08 * libm.cos(t + 0.03), R * 1.08 * libm.sin(t + 0.03)],
        [R * 1.12 * libm.cos(t + 0.09), R * 1.12 * libm.sin(t + 0.09)],
      ]);
    }
    els.push(
      path(
        hairs.flatMap((h) => lined(h)),
        {
          key: "hairs",
          fill: null,
          stroke: stemT.lit,
          width: 0.022,
          cap: "round",
        },
      ),
    );
  }
  anchors["epidermis"] = [R * 0.7, R * 0.7];
  anchors["cortex"] = [
    (-(ring + cortexR) / 2) * 0.7,
    ((ring + cortexR) / 2) * 0.7,
  ];
  return {
    els: [group({ key: "section" }, els)],
    pts: [
      [-R * 1.14, -R * 1.14],
      [R * 1.14, R * 1.14],
    ],
    anchors,
  };
}

/** A trunk across: bark, the cambium under it, sapwood, heartwood, the year's rings and the rays. */
function woodSection(b: PlantBuild): Whole {
  const a = b.trunk.anatomy;
  if (a?.rings === undefined) {
    throw new RenderError(
      `this tree's wood has no measured section (its rings)`,
      "section",
    );
  }
  const R = SIZE / 2;
  // The trunk cut is one young enough that its rings, at their measured
  // width, are each at least `RING_LEGIBLE` apart on the page: a grown
  // trunk's sixty or more would merge at story size. Its bark is as
  // deep as the species gives, or a judged sixteenth of the radius.
  const grown = b.trunk.width / 2;
  const most = Math.floor((R * 0.94) / RING_LEGIBLE);
  const years = Math.min(Math.floor(grown / a.rings), most);
  const barkCm = Math.min(
    a.bark ?? Math.max(years * a.rings * 0.06, 1.5),
    grown * 0.1,
  );
  const radius = years * a.rings + barkCm;
  const k = R / radius;
  const inner = (radius - barkCm) * k;
  const rings = years;
  const sapRings = Math.min(rings, a.sapwood ?? 15);
  const heartR = inner - sapRings * a.rings * k;
  const rand = seeded(9);
  const els: Element[] = [];
  const wobbly = (r: number, amp: number, n = 72): Vec[] =>
    Array.from({ length: n }, (_, i) => {
      const t = (i / n) * TAU;
      const q =
        r * (1 + amp * (libm.sin(t * 3 + 1) * 0.6 + libm.sin(t * 7) * 0.4));
      return [q * libm.cos(t), q * libm.sin(t)];
    });
  const bark: Vec[] = Array.from({ length: 96 }, (_, i) => {
    const t = (i / 96) * TAU;
    const q =
      R * (1 + 0.012 * libm.sin(t * 3 + 1)) -
      (b.trunk.furrowed && i % 4 === 0 ? barkCm * k * 0.6 : 0);
    return [q * libm.cos(t), q * libm.sin(t)];
  });
  const barkT = tonesOf(b.trunk.color);
  els.push(filled(bark, barkT.base, { key: "bark" }));
  els.push(
    filled(
      wobbly(inner + barkCm * k * 0.3, 0.012),
      toned(b.trunk.color, 0.12),
      { key: "phloem" },
    ),
  );
  els.push(filled(wobbly(inner, 0.012), CAMBIUM, { key: "cambium" }));
  els.push(
    filled(wobbly(inner * 0.995, 0.012), a.sapwoodColor ?? "#d6bc8e", {
      key: "sapwood",
    }),
  );
  els.push(
    filled(wobbly(heartR, 0.014), a.heartwood ?? "#8a6440", {
      key: "heartwood",
    }),
  );
  // The year's rings: each a line where the dense latewood of one year
  // meets the next spring's wood, darker than the wood it is in; a
  // ring-porous wood's spring vessels a row of pores just outside it.
  const step = a.rings * k;
  const sap = a.sapwoodColor ?? "#d6bc8e";
  const heart = a.heartwood ?? "#8a6440";
  const outer: Vec[][] = [];
  const core: Vec[][] = [];
  const ringR: number[] = [];
  for (let i = 1; i <= rings; i++) {
    const r = inner - i * step + (rand() - 0.5) * step * 0.12;
    if (r < step * 0.6) {
      break;
    }
    ringR.push(r);
    (r < heartR ? core : outer).push(wobbly(r, 0.014 * (r / inner)));
  }
  els.push(
    group({ key: "rings" }, [
      walls(outer, mix(sap, "#3a2410", 0.55), step * 0.14),
      walls(core, mix(heart, "#1e120a", 0.55), step * 0.14),
    ]),
  );
  if (a.porous === "ring") {
    const pores: Vec[][] = [];
    for (const r of ringR) {
      const n = Math.max(12, Math.round((TAU * r) / (step * 0.55)));
      for (let j = 0; j < n; j++) {
        const t = ((j + rand() * 0.5) / n) * TAU;
        const q = r + step * 0.2;
        pores.push(
          oval([q * libm.cos(t), q * libm.sin(t)], step * 0.1, step * 0.1, 6),
        );
      }
    }
    els.push(many(pores, mix(heart, "#1e120a", 0.4), "pores"));
  }
  // The rays: pale lines out through the rings to the bark, each from
  // where it began, new ones beginning as the trunk grows so that they
  // stay as close together all the way out; the broad ones wide and
  // the fine ones many between them.
  const broad = a.rays === "broad";
  const rays: Vec[][] = [];
  const fine: Vec[][] = [];
  const nr = Math.round((TAU * inner) / (broad ? step * 3.2 : step * 1.6));
  for (let i = 0; i < nr; i++) {
    const t = (i / nr) * TAU + (rand() - 0.5) * 0.04;
    const r0 = inner * Math.max(0.04, Math.sqrt(rand()));
    rays.push([
      [r0 * libm.cos(t), r0 * libm.sin(t)],
      [inner * libm.cos(t), inner * libm.sin(t)],
    ]);
    if (broad) {
      const tf = t + (TAU / nr) * (0.35 + rand() * 0.3);
      const f0 = inner * Math.max(0.04, Math.sqrt(rand()));
      fine.push([
        [f0 * libm.cos(tf), f0 * libm.sin(tf)],
        [inner * libm.cos(tf), inner * libm.sin(tf)],
      ]);
    }
  }
  const pale = mix(sap, "#fbf3df", 0.7);
  if (fine.length > 0) {
    els.push(
      path(
        fine.flatMap((r) => lined(r)),
        { fill: null, stroke: pale, width: step * 0.08, opacity: 0.6 },
      ),
    );
  }
  els.push(
    path(
      rays.flatMap((r) => lined(r)),
      {
        key: "rays",
        fill: null,
        stroke: pale,
        width: broad ? step * 0.3 : step * 0.12,
        cap: "round",
      },
    ),
  );
  els.push(filled(oval([0, 0], 0.03, 0.03, 10), "#3a2a1a", { key: "pith" }));
  return {
    els: [group({ key: "section" }, els)],
    pts: [
      [-R * 1.04, -R * 1.04],
      [R * 1.04, R * 1.04],
    ],
    anchors: {
      bark: [R * 0.98 * libm.cos(0.6), R * 0.98 * libm.sin(0.6)],
      cambium: [inner * libm.cos(1.2), inner * libm.sin(1.2)],
      sapwood: [
        (inner * 0.5 + heartR * 0.5) * libm.cos(2.2),
        (inner * 0.5 + heartR * 0.5) * libm.sin(2.2),
      ],
      heartwood: [heartR * 0.5, -heartR * 0.4],
      rings: [heartR * 0.75 * libm.cos(-2.4), heartR * 0.75 * libm.sin(-2.4)],
      rays: [inner * 0.62 * libm.cos(-0.7), inner * 0.62 * libm.sin(-0.7)],
      pith: [0, 0],
    },
  };
}

// ----- The flower cut down its middle --------------------------------------------

function flowerSection(b: PlantBuild): Whole {
  const fl = b.flower;
  if (fl.type === "catkin") {
    throw new RenderError(
      `a catkin's flowers are too small to cut here; leave "section" out to draw them whole`,
      "section",
    );
  }
  if (fl.type === "head") {
    return headSection(b);
  }
  if (fl.type === "pea") {
    return peaSection(b);
  }
  // A cup: tepals cut either side of a superior ovary of its locules,
  // its ovules on the axis, the stigma sitting on it; stamens round it.
  const k = SIZE / (fl.length * 1.9);
  const L = fl.length * k;
  const els: Element[] = [];
  const t = tonesOf(fl.color);
  const anchors: Record<string, Vec> = {};
  const ow = fl.ovaryWidth * k;
  const oh = fl.ovary * k;
  const rec = L * 0.08;
  // The cut tepals either side, and between them the far tepals'
  // insides seen in the cut cup, up to their tips.
  const cut: Element[] = [];
  const edges: Vec[][] = [];
  for (const s of [-1, 1]) {
    const outer: Vec[] = [];
    const inner: Vec[] = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const x =
        s * (ow * 0.55 + libm.sin(u * 1.35) * L * 0.5 + u * u * L * 0.06);
      const yy = rec + u * L * 0.95;
      const th = L * 0.035 * (1 - u * 0.6);
      outer.push([x + s * th, yy]);
      inner.push([x, yy + th * 0.2]);
    }
    edges.push([...inner]);
    cut.push(
      filled([...outer, ...inner.reverse()], t.base, {
        key: s < 0 ? "tepal" : "tepalRight",
      }),
    );
  }
  const [left, right] = edges as [Vec[], Vec[]];
  const tip = left.at(-1)![1];
  const back = [
    ...left,
    ...through(
      [
        left.at(-1)!,
        [-L * 0.2, tip - L * 0.03],
        [0, tip - L * 0.1],
        [L * 0.2, tip - L * 0.03],
        right.at(-1)!,
      ],
      4,
    ).slice(1, -1),
    ...right.reverse(),
  ];
  els.push(filled(back, toned(fl.inner, -0.12), { key: "innerFace" }), ...cut);
  anchors["tepal"] = [
    -(ow * 0.55 + libm.sin(0.6 * 1.35) * L * 0.5),
    rec + 0.6 * L * 0.95,
  ];
  // The blotch at the tepals' bases inside.
  els.push(
    filled(
      through(
        [
          [-ow * 0.9, rec],
          [-L * 0.22, L * 0.18],
          [0, L * 0.2],
          [L * 0.22, L * 0.18],
          [ow * 0.9, rec],
        ],
        5,
      ),
      fl.blotch,
      { key: "blotch" },
    ),
  );
  // The receptacle and stalk.
  const stalk: Vec[] = [
    [-ow * 0.32, -L * 0.6],
    [ow * 0.32, -L * 0.6],
    [ow * 0.75, rec],
    [-ow * 0.75, rec],
  ];
  els.push(filled(stalk, tonesOf(b.stem.color).base, { key: "receptacle" }));
  anchors["receptacle"] = [0, -rec];
  // Stamens.
  for (const s of [-1, 1]) {
    const f0: Vec = [s * ow * 0.62, rec];
    const f1: Vec = [s * ow * 0.9, rec + fl.filament * k];
    els.push(
      stroked(
        [f0, f1],
        toned(fl.pistilColor, 0.1),
        Math.max(0.03, fl.anther * k * 0.14),
        { key: s < 0 ? "filament" : "filamentRight" },
      ),
    );
    els.push(
      filled(
        oval(
          [f1[0], f1[1] + fl.anther * k * 0.5],
          fl.anther * k * 0.16,
          fl.anther * k * 0.5,
          14,
        ),
        fl.antherColor,
        { key: s < 0 ? "anther" : "antherRight" },
      ),
    );
    if (s < 0) {
      anchors["filament"] = [(f0[0] + f1[0]) / 2, (f0[1] + f1[1]) / 2];
      anchors["anther"] = [f1[0], f1[1] + fl.anther * k * 0.5];
    }
  }
  // The ovary: its wall, its locules either side of the axis, the
  // ovules stacked on the axis in two rows a locule.
  const ovary = through(
    [
      [-ow * 0.3, rec],
      [-ow * 0.5, rec + oh * 0.3],
      [-ow * 0.48, rec + oh * 0.85],
      [-ow * 0.22, rec + oh],
      [ow * 0.22, rec + oh],
      [ow * 0.48, rec + oh * 0.85],
      [ow * 0.5, rec + oh * 0.3],
      [ow * 0.3, rec],
    ],
    5,
    true,
  );
  els.push(filled(ovary, fl.pistilColor, { key: "ovary" }));
  const ovules: Vec[][] = [];
  for (const s of [-1, 1]) {
    const loc = through(
      [
        [s * ow * 0.06, rec + oh * 0.08],
        [s * ow * 0.36, rec + oh * 0.2],
        [s * ow * 0.36, rec + oh * 0.85],
        [s * ow * 0.06, rec + oh * 0.92],
      ],
      5,
      true,
    );
    els.push(
      filled(loc, toned(fl.pistilColor, 0.22), {
        key: s < 0 ? "locule" : "loculeRight",
      }),
    );
    const m = Math.max(3, Math.round(fl.ovules / (2 * fl.locules)) + 2);
    for (let i = 0; i < m; i++) {
      const yy = rec + oh * (0.15 + (0.7 * (i + 0.5)) / m);
      ovules.push(
        oval([s * ow * 0.14, yy], ow * 0.08, ((oh * 0.7) / m) * 0.42, 10),
      );
    }
  }
  els.push(many(ovules, "#f4efd2", "ovules"));
  anchors["ovary"] = [ow * 0.42, rec + oh * 0.5];
  anchors["locule"] = [-ow * 0.25, rec + oh * 0.55];
  anchors["ovules"] = [ow * 0.14, rec + oh * 0.5];
  // The stigma: sitting on the ovary, its lobes spread.
  const stig = fl.stigma * k;
  els.push(
    filled(
      through(
        [
          [-ow * 0.25, rec + oh],
          [-stig * 0.9, rec + oh + stig * 0.5],
          [-stig * 0.3, rec + oh + stig * 0.4],
          [0, rec + oh + stig * 0.7],
          [stig * 0.3, rec + oh + stig * 0.4],
          [stig * 0.9, rec + oh + stig * 0.5],
          [ow * 0.25, rec + oh],
        ],
        4,
        true,
      ),
      fl.stigmaColor,
      { key: "stigma" },
    ),
  );
  anchors["stigma"] = [0, rec + oh + stig * 0.5];
  return {
    els: [group({ key: "section" }, els)],
    pts: [
      [-L * 0.62, -L * 0.62],
      [L * 0.62, L * 1.02],
    ],
    anchors,
  };
}

/**
 * A head cut down its middle: the receptacle's dome, its bracts under
 * it, its florets standing in rows on it, each an inferior ovary under
 * its corolla's tube, the anthers' cylinder round the style; a sterile
 * ray at each edge.
 */
function headSection(b: PlantBuild): Whole {
  const fl = b.flower;
  const D = fl.disc;
  const k = SIZE / (D + fl.length * 1.2);
  const R = (D / 2) * k;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const dome = (x: number): number => R * 0.16 * (1 - libm.pow(x / R, 2));
  const depth = R * 0.22;
  const rec: Vec[] = [];
  for (let i = 0; i <= 30; i++) {
    const x = -R + (2 * R * i) / 30;
    rec.push([x, dome(x)]);
  }
  rec.push(
    [R * 0.98, -depth * 0.6],
    [R * 0.5, -depth],
    [R * 0.12, -depth * 1.1],
    [R * 0.12, -depth * 2.4],
    [-R * 0.12, -depth * 2.4],
    [-R * 0.12, -depth * 1.1],
    [-R * 0.5, -depth],
    [-R * 0.98, -depth * 0.6],
  );
  els.push(filled(rec, "#efeccf", { key: "receptacle" }));
  anchors["receptacle"] = [R * 0.3, -depth * 0.4];
  // The bracts, overlapping under the rim.
  const bracts: Vec[][] = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = s * R * (0.45 + i * 0.16);
      const yy = -depth * (0.95 - i * 0.12);
      bracts.push(
        through(
          [
            [x, yy],
            [x + s * R * 0.12, yy - R * 0.06],
            [x + s * R * 0.34, yy + R * 0.02],
            [x + s * R * 0.14, yy + R * 0.05],
          ],
          4,
          true,
        ),
      );
    }
  }
  els.push(many(bracts, tonesOf(fl.bractColor).base, "bracts"));
  anchors["bracts"] = [R * 0.85, -depth * 0.75];
  // Florets in a row along the dome, the oldest (outermost) open.
  const n = 22;
  const fh = R * 0.42;
  const fw = (2 * R) / n;
  const ov: Vec[][] = [];
  const cor: Vec[][] = [];
  const anth: Vec[][] = [];
  const styles: Vec[][] = [];
  const chaff: Vec[][] = [];
  for (let i = 0; i < n; i++) {
    const x = -R + fw * (i + 0.5);
    const y0 = dome(x);
    const open = Math.abs(x) / R > 0.55;
    ov.push(cell(x - fw * 0.32, y0, fw * 0.64, fh * 0.28, fw * 0.2));
    cor.push(
      through(
        [
          [x - fw * 0.16, y0 + fh * 0.28],
          [x - fw * 0.18, y0 + fh * 0.5],
          [x - fw * 0.38, y0 + fh * 0.8],
          [x - fw * 0.3, y0 + fh * 0.9],
          [x + fw * 0.3, y0 + fh * 0.9],
          [x + fw * 0.38, y0 + fh * 0.8],
          [x + fw * 0.18, y0 + fh * 0.5],
          [x + fw * 0.16, y0 + fh * 0.28],
        ],
        3,
        true,
      ),
    );
    if (open) {
      anth.push(
        cell(x - fw * 0.15, y0 + fh * 0.75, fw * 0.3, fh * 0.35, fw * 0.08),
      );
      styles.push([
        [x, y0 + fh * 0.3],
        [x, y0 + fh * 1.2],
        [x - fw * 0.2, y0 + fh * 1.32],
        [x, y0 + fh * 1.2],
        [x + fw * 0.2, y0 + fh * 1.32],
      ]);
    }
    chaff.push(
      through(
        [
          [x + fw * 0.46, y0],
          [x + fw * 0.52, y0 + fh * 0.6],
          [x + fw * 0.5, y0 + fh * 0.75],
          [x + fw * 0.44, y0 + fh * 0.4],
        ],
        3,
        true,
      ),
    );
  }
  els.push(many(chaff, "#d9c98e", "chaff"));
  els.push(many(ov, "#f1edd6", "ovaries"));
  els.push(walls(ov, "#a8a07a", 0.01));
  els.push(many(cor, toned(fl.discColor, 0.05), "discFlorets"));
  els.push(many(anth, "#3a1f3a", "anthers"));
  els.push(
    path(
      styles.flatMap((s) => lined(s)),
      {
        key: "styles",
        fill: null,
        stroke: "#c9a44a",
        width: 0.018,
        cap: "round",
      },
    ),
  );
  anchors["discFlorets"] = [-fw * 1.5, dome(0) + fh * 0.7];
  anchors["ovaries"] = [fw * 2.5, dome(0) + fh * 0.12];
  anchors["anthers"] = [R * 0.75, dome(R * 0.75) + fh * 0.95];
  anchors["chaff"] = [fw * 0.5, dome(0) + fh * 0.5];
  // The rays, sterile, at each edge.
  for (const s of [-1, 1]) {
    const x = s * R;
    const ray = through(
      [
        [x, R * 0.02],
        [x + s * fl.length * k * 0.3, R * 0.06],
        [x + s * fl.length * k, R * 0.03],
        [x + s * fl.length * k * 0.95, -R * 0.01],
        [x + s * fl.length * k * 0.3, 0],
      ],
      4,
      true,
    );
    els.push(filled(ray, fl.color, { key: s < 0 ? "ray" : "rayRight" }));
  }
  anchors["ray"] = [-R - fl.length * k * 0.5, R * 0.03];
  return {
    els: [group({ key: "section" }, els)],
    pts: [
      [-R - fl.length * k * 1.02, -depth * 2.5],
      [R + fl.length * k * 1.02, fh * 1.4],
    ],
    anchors,
  };
}

/**
 * A pea's flower cut down its middle, as a legume's is drawn: the
 * calyx at its base, the standard rising behind, the far wing beside
 * the keel, and the keel cut open on what it holds: the staminal tube,
 * nine filaments fused into a sheath slit along its top, round the
 * ovary with its row of ovules, the tenth stamen free along the slit,
 * the filaments' tips free and curving up, their anthers round the
 * style, which bends up, bearded on its inner side, to the stigma.
 */
function peaSection(b: PlantBuild): Whole {
  const fl = b.flower;
  const k = SIZE / (fl.length * 1.3);
  const L = fl.length * k;
  const els: Element[] = [];
  const at = (x: number, y: number): Vec => [(x - 0.5) * L, (y - 0.25) * L];
  const shape = (pts: readonly (readonly [number, number])[], n = 6): Vec[] =>
    through(
      pts.map(([x, y]) => at(x, y)),
      n,
      true,
    );
  const edge = (c: string): string => mix(c, "#5f6e55", 0.6);
  const pale = (c: string, pts: Vec[], key: string): Element =>
    group({ key }, [
      filled(pts, c),
      path(lined(pts, true), {
        fill: null,
        stroke: edge(c),
        width: L * 0.006,
        join: "round",
      }),
    ]);
  // The standard, from its claw at the calyx's mouth, folded back.
  els.push(
    pale(
      fl.color,
      shape([
        [0.3, 0.04],
        [0.16, 0.4],
        [0.28, 0.86],
        [0.55, 0.84],
        [0.62, 0.46],
        [0.42, 0.08],
      ]),
      "standard",
    ),
  );
  // The far wing, beside the keel and above it.
  els.push(
    pale(
      toned(fl.wingColor, -0.04),
      shape([
        [0.36, 0.08],
        [0.5, 0.28],
        [0.8, 0.31],
        [0.97, 0.18],
        [0.86, 0.04],
        [0.55, 0.06],
      ]),
      "wings",
    ),
  );
  // The calyx, round the base of the keel.
  els.push(
    filled(
      shape(
        [
          [-0.02, 0.0],
          [0.12, 0.15],
          [0.36, 0.16],
          [0.48, 0.22],
          [0.38, 0.07],
          [0.42, -0.13],
          [0.12, -0.12],
        ],
        4,
      ),
      fl.sepalColor,
      { key: "calyx" },
    ),
  );
  // The keel's far half, cut, its inside paler.
  const keel = shape([
    [0.3, 0.0],
    [0.55, -0.22],
    [0.88, -0.2],
    [1.03, 0.1],
    [0.93, 0.1],
    [0.62, 0.08],
  ]);
  els.push(pale(toned(fl.keelColor, -0.04), keel, "keel"));
  els.push(
    filled(
      shape([
        [0.36, 0.0],
        [0.58, -0.17],
        [0.86, -0.15],
        [0.97, 0.07],
        [0.62, 0.05],
      ]),
      mix(fl.keelColor, "#ffffff", 0.5),
    ),
  );
  // The staminal tube: nine filaments fused into a sheath round the
  // ovary, its far half seen through the cut, its seams between them.
  const tube = shape(
    [
      [0.33, -0.06],
      [0.6, -0.14],
      [0.8, -0.1],
      [0.83, 0.0],
      [0.6, -0.01],
      [0.35, 0.03],
    ],
    5,
  );
  const STAMEN = "#ece8c6";
  const seams: Vec[][] = [0.25, 0.5, 0.75].map((f) => [
    at(0.35, -0.055 + 0.08 * f),
    at(0.6, -0.135 + 0.12 * f),
    at(0.8, -0.095 + 0.09 * f),
  ]);
  els.push(
    group({ key: "staminalTube" }, [
      filled(tube, STAMEN),
      path(
        seams.flatMap((l) => lined(l)),
        { fill: null, stroke: toned(STAMEN, -0.12), width: L * 0.003 },
      ),
    ]),
  );
  // The ovary inside it, its ovules in a row.
  const ovary = shape(
    [
      [0.36, -0.03],
      [0.6, -0.1],
      [0.8, -0.065],
      [0.82, -0.025],
      [0.6, -0.04],
      [0.37, 0.0],
    ],
    5,
  );
  els.push(filled(ovary, "#a9c07a", { key: "ovary" }));
  const ovules: Vec[][] = [];
  const n = Math.max(2, fl.ovules);
  let ovule: Vec = at(0.6, -0.06);
  for (let i = 0; i < n; i++) {
    const u = 0.4 + (0.36 * (i + 0.5)) / n;
    const y = -0.03 - 0.04 * libm.sin(((u - 0.4) / 0.36) * Math.PI * 0.8);
    if (i === n - 2) {
      ovule = at(u, y);
    }
    ovules.push(oval(at(u, y), L * 0.016, L * 0.012, 8));
  }
  els.push(many(ovules, "#f6f1d4", "ovules"));
  // The style, bent up and bearded on its inner side, and the stigma.
  const style: Vec[] = [at(0.81, -0.045), at(0.89, -0.01), at(0.94, 0.1)];
  els.push(stroked(style, "#a9c07a", L * 0.012, { key: "style" }));
  const beard: Vec[][] = [0, 1, 2, 3].map((i) => {
    const p = at(0.895 + i * 0.012, 0.0 + i * 0.024);
    return [p, [p[0] - L * 0.016, p[1] + L * 0.006]];
  });
  els.push(
    path(
      beard.flatMap((l) => lined(l)),
      { fill: null, stroke: "#e0dcc0", width: L * 0.004, cap: "round" },
    ),
  );
  els.push(
    filled(oval(at(0.945, 0.11), L * 0.014, L * 0.014, 8), fl.stigmaColor, {
      key: "stigma",
    }),
  );
  // The free stamen along the slit, above the ovary; the filaments'
  // free tips curving up round the style, their anthers.
  els.push(
    stroked(
      [at(0.35, 0.045), at(0.6, 0.02), at(0.8, 0.015), at(0.87, 0.06)],
      toned(STAMEN, -0.06),
      L * 0.008,
      { key: "freeStamen" },
    ),
  );
  const tips: Vec[][] = [0, 1, 2, 3].map((i) => [
    at(0.8, -0.09 + i * 0.02),
    at(0.85 + i * 0.006, -0.05 + i * 0.02),
    at(0.87 + i * 0.012, 0.03 + i * 0.02),
  ]);
  els.push(
    path(
      tips.flatMap((l) => lined(l)),
      { fill: null, stroke: STAMEN, width: L * 0.006, cap: "round" },
    ),
  );
  const anthers = [...tips.map((l) => l.at(-1)!), at(0.875, 0.07)].map((c) =>
    oval(c, L * 0.016, L * 0.011, 8),
  );
  els.push(many(anthers, "#e2c25a", "anthers"));
  return {
    els: [group({ key: "section" }, els)],
    pts: [at(-0.04, -0.2), at(1.06, 0.9)],
    anchors: {
      standard: at(0.3, 0.6),
      wings: at(0.72, 0.26),
      keel: at(0.75, -0.18),
      calyx: at(0.15, 0.0),
      staminalTube: at(0.6, -0.12),
      freeStamen: at(0.66, 0.018),
      anthers: at(0.906, 0.09),
      ovary: at(0.72, -0.06),
      ovules: ovule,
      style: at(0.91, 0.03),
      stigma: at(0.945, 0.11),
    },
  };
}

// ----- The seed cut down its middle ----------------------------------------------

/** The part of a closed outline on one side of the line y = `at`: above it with `up`. */
function halfOf(pts: readonly Vec[], at: number, up: boolean): Vec[] {
  const inside = (p: Vec): boolean => (up ? p[1] >= at : p[1] <= at);
  const out: Vec[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    if (inside(p)) {
      out.push(p);
    }
    if (inside(p) !== inside(q)) {
      const t = (at - p[1]) / (q[1] - p[1]);
      out.push([p[0] + (q[0] - p[0]) * t, at]);
    }
  }
  return out;
}

/** The outline `d` inside a closed outline about the origin, each point moved in along its radius. */
function inset(pts: readonly Vec[], d: number): Vec[] {
  return pts.map(([x, y]) => {
    const r = Math.hypot(x, y) || 1;
    const f = Math.max(0, 1 - d / r);
    return [x * f, y * f];
  });
}

/**
 * A seed cut down its length through its embryo's axis, across the
 * cotyledons: the fruit's wall where the seed is a fruit's (an achene,
 * an acorn), the seed coat at its measured thickness, and inside it
 * what the seed stores its food in. A seed without endosperm (a pea, a
 * sunflower, an acorn) is filled by its two cotyledons, the line
 * between them down its length, the axis of the embryo (radicle,
 * hypocotyl, plumule) between them at one end. A seed with endosperm
 * is filled by the endosperm, its embryo lying in it: a monocot's
 * slender, a dicot's with thin leafy cotyledons.
 */
function seedSection(b: PlantBuild): Whole {
  const sd = b.seed;
  const fr = b.fruit;
  const big = Math.max(sd.length, sd.width);
  const k = SIZE / (big * 1.25);
  const rx = (sd.length / 2) * k;
  const ry = (sd.width / 2) * k;
  const um = k / 10000;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const outline =
    fr.type === "achenes"
      ? through(
          [
            [-rx, 0],
            [-rx * 0.55, ry * 0.95],
            [rx * 0.2, ry * 0.8],
            [rx, 0],
            [rx * 0.2, -ry * 0.8],
            [-rx * 0.55, -ry * 0.95],
          ],
          8,
          true,
        )
      : fr.type === "acorn"
        ? acornOutline([0, 0], rx, ry, 8)
        : oval([0, 0], rx, ry, 48);
  // The fruit's wall, where the seed is a fruit's.
  const hull = sd.hull * um;
  let inner: Vec[] = outline;
  if (hull > 0) {
    els.push(filled(outline, tonesOf(sd.color).base, { key: "pericarp" }));
    anchors["pericarp"] = [rx * 0.1, ry * 0.8 + hull * 0.5];
    inner = inset(outline, hull);
  }
  // The seed coat.
  const testa = Math.max(sd.testa * um, 0.012);
  const coat =
    hull > 0 ? mix(sd.inner, "#8a6a3a", 0.45) : tonesOf(sd.color).base;
  els.push(filled(inner, coat, { key: "seedCoat" }));
  const inside = inset(inner, testa);
  anchors["seedCoat"] = [
    0,
    -Math.max(...inner.map((p) => -p[1])) + testa * 0.5,
  ];
  // Where the radicle points: an acorn's to its tip, away from the scar
  // of its cup; an achene's to its narrow base; another seed's to the
  // hilum it was borne by.
  const end = fr.type === "acorn" || fr.type === "achenes" ? 1 : -1;
  const reach = Math.max(...inside.map((p) => p[0] * end));
  const gap = Math.max(testa * 0.6, 0.012);
  if (!sd.endosperm) {
    // Two cotyledons fill the seed, a seam between them; the embryo's
    // axis lies between them at the radicle's end, its radicle's tip at
    // the seed coat.
    const top = halfOf(inside, gap / 2, true);
    const bottom = halfOf(inside, -gap / 2, false);
    const L = Math.max(sd.length * k * 0.3, ry * 0.7);
    const w = Math.max(ry * 0.4, 0.06);
    const tip = reach;
    const xs = inside.map((p) => p[0]);
    els.push(
      group({ key: "cotyledons" }, [
        filled(top, sd.inner),
        filled(bottom, toned(sd.inner, -0.08)),
        stroked(
          [
            [end > 0 ? Math.min(...xs) : (tip - L * 1.2) * end, 0],
            [end > 0 ? (tip - L * 1.2) * end : Math.max(...xs), 0],
          ],
          toned(sd.inner, -0.3),
          gap,
        ),
      ]),
    );
    anchors["cotyledons"] = [-end * rx * 0.15, ry * 0.45];
    const axis: Vec[] = through(
      [
        [tip * end, 0],
        [(tip - L * 0.12) * end, w * 0.5],
        [(tip - L * 0.75) * end, w * 0.52],
        [(tip - L) * end, w * 0.3],
        [(tip - L) * end, -w * 0.3],
        [(tip - L * 0.75) * end, -w * 0.52],
        [(tip - L * 0.12) * end, -w * 0.5],
      ],
      4,
      true,
    ).map(([x, y]): Vec => [end > 0 ? Math.min(x, tip) : Math.max(x, -tip), y]);
    els.push(
      filled(axis, mix(sd.inner, "#c9a640", 0.45), { key: "embryoAxis" }),
    );
    // The plumule: the shoot's first leaves, folded between the
    // cotyledons just beyond the axis.
    const p0 = (tip - L) * end;
    const plumule: Vec[] = through(
      [
        [p0, w * 0.18],
        [p0 - end * L * 0.25, w * 0.32],
        [p0 - end * L * 0.42, 0],
        [p0 - end * L * 0.25, -w * 0.32],
        [p0, -w * 0.18],
      ],
      3,
      true,
    );
    els.push(filled(plumule, "#9bb35a", { key: "plumule" }));
    anchors["embryoAxis"] = [(tip - L * 0.4) * end, w * 0.3];
    anchors["radicle"] = [(tip - L * 0.1) * end, 0];
    anchors["hypocotyl"] = [(tip - L * 0.6) * end, 0];
    anchors["plumule"] = [p0 - end * L * 0.22, w * 0.18];
  } else {
    // Food stored in the endosperm round the embryo.
    els.push(filled(inside, "#f4ecd2", { key: "endosperm" }));
    anchors["endosperm"] = [rx * 0.2, ry * 0.45];
    if (sd.cotyledons === 1) {
      const emb = through(
        [
          [-rx * 0.8, -ry * 0.05],
          [-rx * 0.2, ry * 0.08],
          [rx * 0.4, ry * 0.02],
          [rx * 0.45, -ry * 0.06],
          [-rx * 0.2, -ry * 0.08],
        ],
        5,
        true,
      );
      els.push(filled(emb, "#e6d48a", { key: "embryo" }));
      anchors["embryo"] = [-rx * 0.1, 0];
    } else {
      // A dicot's thin leafy cotyledons, pressed together down the middle.
      const leaf = (sgn: number): Vec[] =>
        through(
          [
            [-rx * 0.55, 0],
            [-rx * 0.1, sgn * ry * 0.1],
            [rx * 0.6, sgn * ry * 0.07],
            [rx * 0.7, sgn * ry * 0.01],
            [-rx * 0.1, sgn * ry * 0.02],
          ],
          4,
          true,
        );
      els.push(
        group({ key: "embryo" }, [
          filled(leaf(1), "#e6d48a", { key: "cotyledon" }),
          filled(leaf(-1), "#ddc97c"),
          filled(oval([-rx * 0.65, 0], rx * 0.14, ry * 0.05, 12), "#d6bd6a", {
            key: "embryoAxis",
          }),
        ]),
      );
      anchors["embryo"] = [-rx * 0.6, 0];
    }
  }
  if (fr.type === "acorn") {
    // The scar where the cup held it.
    els.push(
      filled(
        oval([-rx * 0.985, 0], rx * 0.04, ry * 0.5, 12),
        toned(sd.inner, -0.1),
        {
          key: "hilum",
        },
      ),
    );
    anchors["hilum"] = [-rx, 0];
  } else if (sd.hilum > 0 && fr.type !== "achenes") {
    // The hilum, where the seed's stalk held it, at the radicle's end.
    els.push(
      filled(
        oval([-rx * 0.985, 0], Math.max(testa, 0.03), sd.hilum * k * 0.5, 10),
        toned(sd.color, -0.25),
        {
          key: "hilum",
        },
      ),
    );
    anchors["hilum"] = [-rx, 0];
  }
  const pts = [...outline];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/** An organ cut. */
export function drawSection(organ: Organ, b: PlantBuild): Whole {
  switch (organ) {
    case "leaf":
      return leafSection(b);
    case "stem":
      return stemSection(b);
    case "flower":
      return flowerSection(b);
    case "seed":
      return seedSection(b);
    default:
      return { els: [], pts: [], anchors: {} };
  }
}

/** The box of a section, from the points it covers. */
export function sectionBounds(
  organ: Organ,
  b: PlantBuild,
): [number, number, number, number] {
  const pts = drawSection(organ, b).pts;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05];
}
