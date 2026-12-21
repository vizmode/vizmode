/**
 * A coleoid's skin up close: what Cephalopod's `close: "skin"` draws
 * (notebooks/assets.md, "How an octopus changes color"). A small block
 * of skin is cut away, its surface seen from a little above and its cut
 * face from the front. In the dermis under a thin epidermis lie the
 * chromatophores, each an elastic sac of one pigment, yellow, red or
 * brown, ringed by radial muscles anchored in the dermis around it, each
 * muscle with its own nerve. When the muscles contract they pull the sac
 * open into a wide flat disc, and its pigment covers the skin; when they
 * relax the sac springs back to a dot. Beneath them are the iridophores,
 * stacks of thin reflecting plates, and deeper the white leucophores,
 * which reflect whatever light falls on them.
 *
 * How open the sacs are follows the mood's `camouflage` and `paling`.
 * Lengths are millimeters: the patch is 6 across, a sac from 0.1 shut to
 * 1.5 open.
 */

import type { Element } from "./draw.ts";
import { circle, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** The skin's layers and cells, the same in both themes. */
const SKIN = {
  epidermis: "#e9d9cc",
  dermis: "#d8b8a6",
  fiber: "#c49e8a",
  iridophore: "#7fb8b0",
  plate: "#4f9a9f",
  leucophore: "#f6f2ea",
  under: "#efe4d8",
  muscle: "#b5706a",
  yellow: "#e2b33c",
  red: "#b9412e",
  brown: "#4a2a1e",
} as const;

/** Half the patch's width, and how deep the block is cut, front to back. */
const HALF = 3;
const DEPTH = 2.2;
/** How far a step back on the surface goes across and up on the page. */
const OBLIQUE: Vec = [0.42, 0.4];

/** The depth of each layer's lower face, below the surface. */
const EPIDERMIS = 0.1;
const CHROMATOPHORES = 0.42;
const IRIDOPHORES = 0.78;
const LEUCOPHORES = 1.08;
const BOTTOM = 1.55;

/**
 * A sac's radius shut, and open for each pigment, in millimeters: 0.1
 * across shut to 1 across open for the brown, within Messenger's 1.5.
 * Open, neighbors come near but do not cover each other, so the muscles
 * between them still show.
 */
const SHUT = 0.05;
const OPEN = { brown: 0.5, red: 0.42, yellow: 0.32 } as const;
type Pigment = keyof typeof OPEN;
/** Radial muscles round each sac. */
const MUSCLES = 16;

/** The box the block takes on the page. */
export const SKIN_BOX = [
  -HALF - 0.05,
  -BOTTOM - 0.05,
  HALF + DEPTH * OBLIQUE[0] + 0.05,
  DEPTH * OBLIQUE[1] + 0.05,
] as const;

/** A sac on the surface: across, back from the cut face, and its pigment. */
interface Sac {
  readonly x: number;
  readonly d: number;
  readonly pigment: Pigment;
}

/** The sacs, placed once on a jittered grid, the front row on the cut. */
const SACS: readonly Sac[] = (() => {
  const out: Sac[] = [];
  const order: readonly Pigment[] = [
    "brown",
    "yellow",
    "red",
    "yellow",
    "brown",
    "red",
  ];
  let k = 0;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const jx = 0.22 * libm.sin(k * 2.3 + 0.7);
      const jd = row === 0 ? 0 : 0.12 * libm.sin(k * 1.7 + 2.1);
      out.push({
        x: -HALF + 0.5 + col * 1.05 + (row % 2) * 0.52 + jx,
        d: row * 0.72 + jd,
        pigment: order[(col + row * 2) % order.length]!,
      });
      k++;
    }
  }
  return out.filter((s) => Math.abs(s.x) < HALF - 0.3);
})();

/** Where a point on the surface, `x` across and `d` back, falls on the page. */
const onTop = (x: number, d: number): Vec => [
  x + d * OBLIQUE[0],
  d * OBLIQUE[1],
];

/** How open a sac of each pigment is, from how open they all are, 0 to 1. */
export const radiusOf = (pigment: Pigment, open: number): number =>
  lerp(SHUT, OPEN[pigment], clamp(open));

/**
 * How open the sacs are, from the mood's camouflage and paling: half
 * open at rest, wide open in camouflage, shut when it pales.
 */
export const openOf = (camo: number, pale: number): number =>
  clamp(lerp(0.35, 1, clamp(camo)) * (1 - clamp(pale)));

/** The skin up close, its sacs `open` from 0, shut, to 1, wide. */
export function drawSkin(open: number): Element[] {
  const top: Element[] = [];
  const muscles: Vec[][] = [];
  const sacs: Element[] = [];
  const anchorAt = (s: Sac): number => OPEN[s.pigment] + 0.1;
  for (const [i, s] of SACS.entries()) {
    const r = radiusOf(s.pigment, open);
    const ring = (rad: number): Vec[] =>
      Array.from({ length: 28 }, (_, k) => {
        const t = (2 * Math.PI * k) / 28;
        return onTop(s.x + rad * libm.cos(t), s.d + rad * libm.sin(t));
      });
    sacs.push(
      polygon(ring(r), {
        key: `s${i}`,
        fill: SKIN[s.pigment],
        stroke: null,
      }),
    );
    for (let m = 0; m < MUSCLES; m++) {
      const t = (2 * Math.PI * (m + 0.5)) / MUSCLES;
      const [c, sn] = [libm.cos(t), libm.sin(t)];
      muscles.push([
        onTop(s.x + r * c, s.d + r * sn),
        onTop(s.x + anchorAt(s) * c, s.d + anchorAt(s) * sn),
      ]);
    }
  }
  const face: Vec[] = [
    onTop(-HALF, 0),
    onTop(HALF, 0),
    onTop(HALF, DEPTH),
    onTop(-HALF, DEPTH),
  ];
  // Contracted, a muscle is short and thick; relaxed, long and thin.
  const width = lerp(0.007, 0.016, clamp(open));
  top.push(
    polygon(face, { key: "surface", fill: SKIN.under, stroke: null }),
    // The muscles ring each sac from outside it, so they are drawn
    // beside the sacs, under them, never within them.
    group({ key: "muscleRings", clip: face }, [
      path(muscles.map((m) => P.polyline(m)).flat(), {
        key: "radialMuscles",
        color: mix(SKIN.muscle, SKIN.under, 0.35),
        width,
        cap: "round",
        fill: null,
      }),
    ]),
    group({ key: "chromatophores", clip: face }, sacs),
  );
  return [group({ key: "skin" }, [...top, drawCut(open, width), drawSide()])];
}

/** The block's right side, going back: its layers seen edge on. */
function drawSide(): Element {
  const at = (d: number, y: number): Vec => [
    HALF + d * OBLIQUE[0],
    -y + d * OBLIQUE[1],
  ];
  const band = (y0: number, y1: number, fill: string, key: string) =>
    polygon([at(0, y0), at(DEPTH, y0), at(DEPTH, y1), at(0, y1)], {
      key,
      fill: mix(fill, "#000000", 0.12),
      stroke: null,
    });
  return group({ key: "side" }, [
    band(0, EPIDERMIS, SKIN.epidermis, "e"),
    band(EPIDERMIS, CHROMATOPHORES, SKIN.dermis, "c"),
    band(CHROMATOPHORES, IRIDOPHORES, SKIN.iridophore, "i"),
    band(IRIDOPHORES, LEUCOPHORES, SKIN.leucophore, "l"),
    band(LEUCOPHORES, BOTTOM, SKIN.dermis, "d"),
  ]);
}

/** The cut face: the layers, and the front row of sacs cut through. */
function drawCut(open: number, width: number): Element {
  const band = (y0: number, y1: number, fill: string, key: string) =>
    polygon(
      [
        [-HALF, -y0],
        [HALF, -y0],
        [HALF, -y1],
        [-HALF, -y1],
      ],
      { key, fill, stroke: null },
    );
  // The epidermis, one layer of tall cells.
  const cells: Vec[][] = [];
  for (let x = -HALF + 0.16; x < HALF; x += 0.16) {
    cells.push([
      [x, -0.01],
      [x, -EPIDERMIS + 0.01],
    ]);
  }
  // The dermis's fibers, wavy, below the cells.
  const fibers: Vec[][] = [];
  for (let k = 0; k < 3; k++) {
    const y = -LEUCOPHORES - 0.12 - k * 0.14;
    fibers.push(
      Array.from({ length: 49 }, (_, i): Vec => {
        const x = lerp(-HALF, HALF, i / 48);
        return [x, y + 0.03 * libm.sin(x * 5 + k * 1.9)];
      }),
    );
  }
  // Iridophores: stacks of thin plates, set at a slant.
  const plates: Vec[][] = [];
  for (let x = -HALF + 0.3; x < HALF - 0.2; x += 0.55) {
    const y = -(CHROMATOPHORES + IRIDOPHORES) / 2 + 0.04 * libm.sin(x * 3.1);
    for (let k = 0; k < 6; k++) {
      const dy = (k - 2.5) * 0.045;
      plates.push([
        [x - 0.2, y + dy - 0.05],
        [x + 0.2, y + dy + 0.05],
      ]);
    }
  }
  // Leucophores: round white cells packed in a row.
  const leucs: Element[] = [];
  for (let x = -HALF + 0.12, i = 0; x < HALF - 0.1; x += 0.2, i++) {
    leucs.push(
      circle(0.085, {
        key: `w${i}`,
        at: [x, -(IRIDOPHORES + LEUCOPHORES) / 2 + 0.02 * libm.sin(i * 2.7)],
        fill: SKIN.leucophore,
        stroke: mix(SKIN.leucophore, "#8a7a70", 0.35),
        width: 0.01,
      }),
    );
  }
  // The front row of sacs cut through: a flat lens, thin when open, a
  // ball when shut, its muscles reaching out to either side.
  const mid = -(EPIDERMIS + CHROMATOPHORES) / 2 + 0.02;
  const lenses: Element[] = [];
  const pulls: Vec[][] = [];
  for (const [i, s] of SACS.filter((s) => s.d === 0).entries()) {
    const r = radiusOf(s.pigment, open);
    const h = Math.max(0.03, SHUT * Math.sqrt(SHUT / r));
    lenses.push(
      polygon(
        Array.from({ length: 24 }, (_, k): Vec => {
          const t = (2 * Math.PI * k) / 24;
          return [s.x + r * libm.cos(t), mid + h * libm.sin(t)];
        }),
        { key: `f${i}`, fill: SKIN[s.pigment], stroke: null },
      ),
    );
    const reach = OPEN[s.pigment] + 0.1;
    for (const side of [-1, 1]) {
      for (const dy of [-0.03, 0.03]) {
        pulls.push([
          [s.x + side * r, mid + dy * 0.5],
          [s.x + side * reach, mid + dy * 1.6],
        ]);
      }
    }
  }
  const front: Vec[] = [
    [-HALF, 0],
    [HALF, 0],
    [HALF, -BOTTOM],
    [-HALF, -BOTTOM],
  ];
  return group({ key: "cut", clip: front }, [
    band(0, EPIDERMIS, SKIN.epidermis, "epidermis"),
    group({ key: "dermis" }, [
      band(EPIDERMIS, BOTTOM, SKIN.dermis, "body"),
      path(fibers.map((f) => P.polyline(f)).flat(), {
        key: "fibers",
        color: SKIN.fiber,
        width: 0.02,
        fill: null,
        cap: "round",
      }),
    ]),
    path(cells.map((c) => P.polyline(c)).flat(), {
      key: "cells",
      color: mix(SKIN.epidermis, "#7a6050", 0.35),
      width: 0.008,
      fill: null,
    }),
    group({ key: "iridophores" }, [
      band(
        CHROMATOPHORES,
        IRIDOPHORES,
        mix(SKIN.dermis, SKIN.iridophore, 0.45),
        "layer",
      ),
      path(plates.map((p) => P.polyline(p)).flat(), {
        key: "plates",
        color: SKIN.plate,
        width: 0.018,
        fill: null,
        cap: "round",
      }),
    ]),
    group({ key: "leucophores" }, leucs),
    group({ key: "chromatophoresCut" }, [
      path(pulls.map((p) => P.polyline(p)).flat(), {
        key: "muscles",
        color: SKIN.muscle,
        width,
        cap: "round",
        fill: null,
      }),
      ...lenses,
    ]),
  ]);
}

/**
 * Where each part's anchor is, on the page, each on what it names: the
 * chromatophores on the widest sac well back on the surface; the radial
 * muscles halfway along the one of its muscles farthest from any other
 * sac; the iridophores on a stack of plates and the leucophores on a cell
 * near the middle of the cut.
 */
export function skinPlaces(open: number): Record<string, Vec> {
  const big = SACS.filter((s) => s.d > 1).reduce((a, s) =>
    OPEN[s.pigment] > OPEN[a.pigment] ||
    (OPEN[s.pigment] === OPEN[a.pigment] && Math.abs(s.x) < Math.abs(a.x))
      ? s
      : a,
  );
  const r = radiusOf(big.pigment, open);
  const mid = (r + OPEN[big.pigment] + 0.1) / 2;
  const clear = (t: number): number => {
    const [x, d] = [big.x + mid * libm.cos(t), big.d + mid * libm.sin(t)];
    return Math.min(
      ...SACS.filter((o) => o !== big).map(
        (o) => Math.hypot(x - o.x, d - o.d) - radiusOf(o.pigment, open),
      ),
    );
  };
  const muscle = Array.from(
    { length: MUSCLES },
    (_, m) => (2 * Math.PI * (m + 0.5)) / MUSCLES,
  ).reduce((a, t) => (clear(t) > clear(a) ? t : a));
  const stack = -HALF + 0.3 + 0.55 * Math.round((HALF + 0.3 - 0.3) / 0.55);
  const cell = Math.round((HALF - 0.12 + 0.3) / 0.2);
  return {
    chromatophores: onTop(big.x, big.d),
    radialMuscles: onTop(
      big.x + mid * libm.cos(muscle),
      big.d + mid * libm.sin(muscle),
    ),
    epidermis: [0.3, -EPIDERMIS / 2],
    iridophores: [
      stack,
      // On the middle of its plates, which lie either side of its middle.
      -(CHROMATOPHORES + IRIDOPHORES) / 2 +
        0.04 * libm.sin(stack * 3.1) -
        0.0225,
    ],
    leucophores: [
      -HALF + 0.12 + 0.2 * cell,
      -(IRIDOPHORES + LEUCOPHORES) / 2 + 0.02 * libm.sin(cell * 2.7),
    ],
    dermis: [0.3, -(LEUCOPHORES + BOTTOM) / 2],
  };
}
