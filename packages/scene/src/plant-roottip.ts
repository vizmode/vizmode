/**
 * A root's tip cut along its length (plant.ts, `organ: "root"` with
 * `section`), the tip down, as a plate draws it: the cap over the tip,
 * its central column of cells holding the grains that sense gravity
 * and its flanks shedding cells into a film of slime; the quiescent
 * center at the cap's top; the meristem's small cells, each with its
 * nucleus; the elongation zone, where those cells lengthen; and the
 * maturation zone, where the epidermis puts out its hairs and the
 * stele's xylem and phloem are laid down. Down the root's length run
 * its tissues: epidermis, cortex, endodermis and the stele.
 *
 * Each zone is drawn at its measured length over the root's measured
 * diameter. Where the elongation zone is longer than the frame can hold
 * beside the others, it is broken, as a plate breaks a long part: the
 * frame shows its start and its end, two wavy lines across between.
 * A cortex is drawn with as many layers of cells as can be told apart
 * at story size, up to its measured count (notebooks/assets.md).
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { lined, oval, seeded, through } from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import { cell, many, PHLOEM, walls, WALL, XYLEM } from "./plant-sections.ts";
import type { PlantBuild } from "./plant-types.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** The frame's height, in units. */
const TALL = 4.6;

/** The narrowest a file of cells is drawn, in units: about four pixels of a story's frame. */
const FILE_LEGIBLE = 0.055;

/** The root's colors: pale tissue, the meristem's dense cytoplasm, the cap. */
const CORTEX = "#f2ecd8";
const DENSE = "#e7dcc0";
const CAP = "#eadfbf";
const NUCLEUS = "#a9825a";
const GRAIN = "#c9a64a";
const SLIME = "#d9e4d2";
const STELE = "#efe4c8";
const ENDODERMIS = "#d9c58e";

/** A stretch of the root, from and to, mm from its tip. */
interface Piece {
  readonly from: number;
  readonly to: number;
}

export function rootTipSection(b: PlantBuild): Whole {
  const a = b.root.anatomy;
  if (
    a?.diameter === undefined ||
    a.cap === undefined ||
    a.meristem === undefined ||
    a.elongation === undefined ||
    a.hairs === undefined
  ) {
    throw new RenderError(
      `this species' root tip has no measured section (its diameter, cap, meristem, elongation zone and where its hairs start); leave "section" out, or cut its leaf, stem or seed`,
      "section",
    );
  }
  const D = a.diameter;
  const r = D / 2;
  const C = a.cap / 1000;
  const M = a.meristem;
  const E = a.elongation;
  const H = Math.max(a.hairs, C + M + E);
  const hairLen = a.hairLength ?? 0;
  // The stretches drawn: the tip, through the cap and meristem into
  // the elongation zone; and where the root's hairs start, the end of
  // the elongation zone and the maturation zone above it.
  const bottomTo = C + M + Math.min(E, D * 1.2);
  const topFrom = H - D * 0.9;
  const topTo = H + D * 2.6;
  const broken = topFrom > bottomTo + D * 0.3;
  const pieces: Piece[] = broken
    ? [
        { from: 0, to: bottomTo },
        { from: topFrom, to: topTo },
      ]
    : [{ from: 0, to: topTo }];
  const gap = broken ? D * 0.45 : 0;
  const shown = pieces.reduce((n, p) => n + p.to - p.from, 0) + gap;
  const k = TALL / shown;
  // Where a point of the root, mm from its tip, lies on the page.
  const yOf = (mm: number): number => {
    let y = 0;
    for (const [i, p] of pieces.entries()) {
      if (mm <= p.to || i === pieces.length - 1) {
        return (y + Math.max(0, mm - p.from)) * k - TALL / 2;
      }
      y += p.to - p.from + gap;
    }
    return y * k - TALL / 2;
  };
  const shownAt = (mm: number): boolean =>
    pieces.some((p) => mm >= p.from - 1e-9 && mm <= p.to + 1e-9);
  // The root's half width at a point: a blunt dome over its cap.
  const dome = C + r * 0.9;
  const rad = (mm: number): number =>
    mm >= dome ? r : r * Math.sqrt(Math.max(0, mm / dome)) ** 0.85;
  const rand = seeded(11);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The tissues across: the epidermis, the cortex's layers, the
  // endodermis, the stele. The cortex keeps as many layers as read.
  const epiW = r * 0.1;
  const steleR = r * 0.34;
  const endoW = r * 0.06;
  const cortexW = r - epiW - steleR - endoW;
  const most = Math.max(1, Math.floor((cortexW * k) / FILE_LEGIBLE));
  const layers = Math.min(a.cortex ?? most, most);
  const files: { x0: number; x1: number; tissue: string }[] = [];
  const steleFiles = Math.max(3, Math.floor((steleR * 2 * k) / FILE_LEGIBLE));
  for (let i = 0; i < steleFiles; i++) {
    const x0 = -steleR + (2 * steleR * i) / steleFiles;
    files.push({ x0, x1: x0 + (2 * steleR) / steleFiles, tissue: "stele" });
  }
  for (const s of [1, -1]) {
    const edge = (x: number): number => s * x;
    files.push({
      x0: Math.min(edge(steleR), edge(steleR + endoW)),
      x1: Math.max(edge(steleR), edge(steleR + endoW)),
      tissue: "endodermis",
    });
    for (let i = 0; i < layers; i++) {
      const u0 = steleR + endoW + (cortexW * i) / layers;
      const u1 = steleR + endoW + (cortexW * (i + 1)) / layers;
      files.push({
        x0: Math.min(edge(u0), edge(u1)),
        x1: Math.max(edge(u0), edge(u1)),
        tissue: "cortex",
      });
    }
    files.push({
      x0: Math.min(edge(r - epiW), edge(r)),
      x1: Math.max(edge(r - epiW), edge(r)),
      tissue: "epidermis",
    });
  }
  // A cell's length along the root, over its width: square in the
  // meristem, lengthening through the elongation zone to some ten times
  // its width, as long thereafter.
  const zoneOf = (mm: number): number =>
    mm < C + M
      ? 1
      : lerp(1, 9, smoothstep(clamp((mm - C - M) / Math.max(E, 1e-6))));
  // The cap's boundary with the root body: at the center just over the
  // tip's dome, rising up the flanks as the lateral cap covers them.
  const capTop = (x: number): number => C + (x / r) ** 2 * M * 0.45;
  // The outline of each piece, filled, and the film of slime round the
  // cap.
  const outline = (p: Piece, grow = 0): Vec[] => {
    const right: Vec[] = [];
    const n = 28;
    for (let i = 0; i <= n; i++) {
      const mm = p.from + ((p.to - p.from) * i) / n;
      right.push([(rad(mm) + grow) * k, yOf(mm)]);
    }
    if (p.from === 0) {
      right.unshift([0, yOf(0) - grow * k]);
    }
    const left = right.map(([x, y]): Vec => [-x, y]).reverse();
    return [...right, ...left];
  };
  els.push(
    filled(outline(pieces[0]!, D * 0.06), SLIME, {
      key: "mucilage",
      opacity: 0.55,
    }),
  );
  anchors["mucilage"] = [r * 0.9 * k, yOf(C * 0.3)];
  for (const p of pieces) {
    els.push(filled(outline(p), CORTEX));
  }
  // The cells of each tissue, file by file, from the cap's top up.
  const tissueCells: Record<string, Vec[][]> = {
    epidermis: [],
    cortex: [],
    endodermis: [],
    stele: [],
  };
  const meristemCells: Vec[][] = [];
  const nuclei: Vec[][] = [];
  const xylem: Vec[][] = [];
  const phloem: Vec[][] = [];
  const hairs: Vec[][] = [];
  for (const [fi, f] of files.entries()) {
    const w = f.x1 - f.x0;
    const cx = (f.x0 + f.x1) / 2;
    let mm = capTop(cx) + rand() * w * 0.5;
    while (mm < topTo) {
      const len = w * zoneOf(mm) * (0.85 + rand() * 0.3);
      const top = mm + len;
      const inside = Math.abs(cx) + w * 0.3 < rad(mm + len * 0.5);
      if (inside && shownAt(mm) && shownAt(top)) {
        const y0 = yOf(mm);
        const y1 = yOf(top);
        const shape = cell(
          f.x0 * k + w * k * 0.04,
          y0 + (y1 - y0) * 0.03,
          w * k * 0.92,
          (y1 - y0) * 0.94,
          Math.min(w, len) * k * 0.3,
        );
        const dense = mm < C + M * 1.08;
        (dense ? meristemCells : tissueCells[f.tissue]!).push(shape);
        if (dense || mm < C + M + E * 0.4) {
          // A nucleus in every young cell, large in the meristem.
          const nr = w * k * (dense ? 0.26 : 0.2);
          nuclei.push(
            oval([cx * k, (y0 + y1) / 2], nr, nr * 0.9, 8, rand() * 3),
          );
        }
        const mature = mm > H - D * 0.4;
        if (f.tissue === "stele" && mature) {
          const central = Math.abs(cx) < steleR * 0.45;
          (central ? xylem : phloem).push(shape);
        }
        if (
          f.tissue === "epidermis" &&
          mm >= H &&
          hairLen > 0 &&
          Math.round(mm / w) % 2 === fi % 2
        ) {
          // A hair from every other epidermal cell, the youngest near
          // where they start the shortest.
          const s = Math.sign(cx);
          const grown = smoothstep(clamp((mm - H) / (D * 1.4)));
          const L = hairLen * lerp(0.08, 1, grown);
          const bx = s * rad(mm) * k;
          const by = (y0 + y1) / 2;
          hairs.push(
            through(
              [
                [bx, by],
                [bx + s * L * 0.5 * k, by + L * 0.12 * k],
                [bx + s * L * 0.95 * k, by + L * 0.32 * k],
              ],
              4,
            ),
          );
        }
      }
      mm = top;
    }
  }
  const wall = toned(CORTEX, -0.22);
  const thin = 0.008;
  els.push(
    group({ key: "cortex" }, [
      many(tissueCells.cortex!, CORTEX),
      walls(tissueCells.cortex!, wall, thin),
    ]),
  );
  els.push(
    group({ key: "endodermis" }, [
      many(tissueCells.endodermis!, ENDODERMIS),
      walls(tissueCells.endodermis!, toned(ENDODERMIS, -0.2), thin),
    ]),
  );
  els.push(
    group({ key: "stele" }, [
      many(tissueCells.stele!, STELE),
      walls(tissueCells.stele!, toned(STELE, -0.2), thin),
      ...(xylem.length > 0
        ? [
            group({ key: "xylem" }, [
              many(xylem, "#f4e2e6"),
              walls(xylem, XYLEM, thin * 2),
            ]),
          ]
        : []),
      ...(phloem.length > 0
        ? [group({ key: "phloem" }, [many(phloem, PHLOEM)])]
        : []),
    ]),
  );
  els.push(
    group({ key: "epidermis" }, [
      many(tissueCells.epidermis!, WALL),
      walls(tissueCells.epidermis!, wall, thin),
    ]),
  );
  els.push(
    group({ key: "meristem" }, [
      many(meristemCells, DENSE),
      walls(meristemCells, toned(DENSE, -0.25), thin),
    ]),
  );
  els.push(many(nuclei, NUCLEUS, "nuclei"));
  // The quiescent center: a few slow cells at the meristem's foot, over
  // the cap's central column.
  const qc: Vec[][] = [];
  const qw = r * 0.16;
  for (let i = -1; i <= 1; i++) {
    qc.push(
      cell(
        (i * qw - qw / 2) * k,
        yOf(C + qw * 0.05),
        qw * k * 0.94,
        qw * k * 0.94,
        qw * k * 0.3,
      ),
    );
  }
  els.push(
    group({ key: "quiescentCenter" }, [
      many(qc, mix(DENSE, "#ffffff", 0.45)),
      walls(qc, toned(DENSE, -0.3), thin * 1.5),
    ]),
  );
  anchors["quiescentCenter"] = [0, yOf(C + qw * 0.5)];
  // The cap: its central column in tiers, each cell with its grains of
  // starch settled to its floor, and its flanks, two layers up the
  // root's sides, cells loosening off its surface.
  const colW = r * 0.32;
  const tiers = Math.max(3, Math.floor((C * k) / (FILE_LEGIBLE * 1.1)));
  const columella: Vec[][] = [];
  const grains: Vec[][] = [];
  for (let t = 0; t < tiers; t++) {
    const m0 = C * (t / tiers) + C * 0.08;
    const m1 = C * ((t + 1) / tiers);
    const half = Math.min(colW, rad(m0) - r * 0.18);
    if (half <= 0) {
      continue;
    }
    const n = Math.max(1, Math.round((2 * half * k) / (FILE_LEGIBLE * 1.2)));
    for (let i = 0; i < n; i++) {
      const x0 = -half + (2 * half * i) / n;
      const cw = (2 * half) / n;
      const y0 = yOf(m0);
      const y1 = yOf(m1);
      columella.push(
        cell(
          x0 * k + cw * k * 0.05,
          y0,
          cw * k * 0.9,
          (y1 - y0) * 0.92,
          cw * k * 0.25,
        ),
      );
      for (let j = 0; j < 3; j++) {
        grains.push(
          oval(
            [(x0 + cw * (0.25 + j * 0.25)) * k, y0 + (y1 - y0) * 0.18],
            cw * k * 0.09,
            cw * k * 0.07,
            6,
          ),
        );
      }
    }
  }
  const lateral: Vec[][] = [];
  const capEnd = C + M * 0.45;
  for (const s of [1, -1]) {
    for (let layer = 0; layer < 2; layer++) {
      const u0 = r * (0.18 * layer);
      const u1 = r * (0.18 * (layer + 1));
      let mm = layer * C * 0.12;
      while (mm < capEnd) {
        const len = r * 0.22 * (1 + mm / capEnd);
        const m1 = Math.min(mm + len, capEnd);
        const quad: Vec[] = [
          [s * (rad(mm) - u0) * k, yOf(mm)],
          [s * (rad(m1) - u0) * k, yOf(m1)],
          [s * Math.max(0, rad(m1) - u1) * k, yOf(m1)],
          [s * Math.max(0, rad(mm) - u1) * k, yOf(mm)],
        ];
        lateral.push(quad);
        mm = m1;
      }
    }
  }
  const border: Vec[][] = [];
  for (let i = 0; i < 4; i++) {
    const mm = C * (0.15 + i * 0.22);
    const s = i % 2 === 0 ? 1 : -1;
    const cr = r * 0.11;
    border.push(
      oval(
        [s * (rad(mm) + cr * 1.4) * k, yOf(mm)],
        cr * k,
        cr * k * 0.8,
        10,
        i,
      ),
    );
  }
  els.push(
    group({ key: "rootCap" }, [
      many(lateral, CAP),
      walls(lateral, toned(CAP, -0.25), thin),
      group({ key: "columella" }, [
        many(columella, mix(CAP, "#ffffff", 0.25)),
        walls(columella, toned(CAP, -0.25), thin),
        many(grains, GRAIN, "statoliths"),
      ]),
      group({ key: "borderCells" }, [
        many(border, CAP),
        walls(border, toned(CAP, -0.25), thin),
      ]),
    ]),
  );
  anchors["rootCap"] = [-rad(C * 0.5) * 0.7 * k, yOf(C * 0.5)];
  anchors["columella"] = [0, yOf(C * 0.45)];
  anchors["borderCells"] = [(rad(C * 0.37) + r * 0.15) * k, yOf(C * 0.37)];
  // The root hairs, pale tubes drawn a shade darker than the epidermis
  // so they read on a white page.
  if (hairs.length > 0) {
    els.push(
      path(
        hairs.flatMap((h) => lined(h)),
        {
          key: "rootHairs",
          fill: null,
          stroke: "#d6ccab",
          width: Math.max(0.012, 0.012 * k),
          cap: "round",
        },
      ),
    );
    anchors["rootHairs"] = [(r + hairLen * 0.6) * k, yOf(H + D * 1.6)];
  }
  // The break across the elongation zone.
  if (broken) {
    const y0 = yOf(bottomTo) + gap * k * 0.25;
    const y1 = yOf(topFrom) - gap * k * 0.25;
    const wavy = (y: number): Vec[] =>
      Array.from({ length: 13 }, (_, i): Vec => {
        const x = (-r * 1.25 + (r * 2.5 * i) / 12) * k;
        return [x, y + Math.sin(i * 1.3) * gap * k * 0.08];
      });
    els.push(
      group({ key: "break" }, [
        stroked(wavy(y0), "#8c8c8c", 0.012),
        stroked(wavy(y1), "#8c8c8c", 0.012),
      ]),
    );
  }
  // The zones, bracketed beside the root as a plate marks them.
  const zones: [string, number, number][] = [
    ["meristem", C, C + M],
    ["elongationZone", C + M, C + M + E],
    ["maturationZone", H, topTo],
  ];
  const bx = -(r + Math.max(hairLen, r * 0.4) + r * 0.25) * k;
  const brackets: Element[] = [];
  for (const [key, m0, m1] of zones) {
    const lo = yOf(Math.max(m0, 0));
    const hi = yOf(Math.min(m1, topTo));
    const line: Vec[] = [
      [bx + 0.06, lo + 0.015],
      [bx, lo + 0.015],
      [bx, hi - 0.015],
      [bx + 0.06, hi - 0.015],
    ];
    brackets.push(stroked(line, "#8c8c8c", 0.014, { key }));
    anchors[key] = [bx, (lo + hi) / 2];
  }
  els.push(group({ key: "zones" }, brackets));
  anchors["meristemCells"] = [0, yOf(C + M * 0.6)];
  anchors["epidermis"] = [
    (r - epiW / 2) * k,
    yOf(C + M + Math.min(E, D) * 0.6),
  ];
  anchors["cortex"] = [
    (steleR + endoW + cortexW / 2) * k,
    yOf(C + M + Math.min(E, D) * 0.5),
  ];
  anchors["endodermis"] = [-(steleR + endoW / 2) * k, yOf(H + D * 0.8)];
  anchors["stele"] = [0, yOf(H + D * 1.2)];
  const reach = (r + Math.max(hairLen, r * 0.4) + r * 0.3) * k;
  const pts: Vec[] = [
    [-reach, -TALL / 2 - D * 0.1 * k],
    [reach, TALL / 2 + D * 0.05 * k],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}
