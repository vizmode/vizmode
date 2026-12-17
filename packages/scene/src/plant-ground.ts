/**
 * The ground a fern, a moss or a cactus stands on (plant.ts): a band of
 * earth as wide as the plant reaches, and with `roots` the soil cut
 * away below it, holding the roots grown as far as the plant has grown
 * them. A herb's and a tree's ground are drawn by their own forms.
 */

import type { Element } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import type { View } from "./plant-geom.ts";
import type { Drawn } from "./plant-organs.ts";
import { drawRoots, filled, SOIL } from "./plant-organs.ts";
import type { PlantBuild } from "./plant-types.ts";

/** The ground band's thickness, in units, as a herb's. */
export const GROUND_BAND = 0.048;
export const GROUND = "#8a6a4a";

/**
 * The ground under a plant, `reach` units either side of its base;
 * with `roots`, the soil below it and its roots grown `grown` of the
 * way, from a base `stem` centimeters across, spread out under the
 * ground where `spreading`.
 */
export function groundFor(
  w: View,
  b: PlantBuild,
  reach: number,
  roots: boolean,
  grown: number,
  stem: number,
  spreading = false,
): Drawn {
  const els: Element[] = [];
  const pts: Vec[] = [];
  if (roots) {
    let side = reach;
    let depth = b.root.depth * w.k * 1.08;
    const full = drawRoots(w, [0, 0], b.root, 1, stem, spreading);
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
    els.push(filled(soil, SOIL, { key: "soil" }));
    pts.push(...soil);
    if (grown > 0) {
      const r = drawRoots(w, [0, 0], b.root, grown, stem, spreading);
      els.push(...r.els);
      pts.push(...r.pts);
    }
    reach = Math.max(reach, side);
  }
  const band: Vec[] = [
    [-reach, 0],
    [reach, 0],
    [reach, -GROUND_BAND],
    [-reach, -GROUND_BAND],
  ];
  els.push(filled(band, GROUND, { key: "ground" }));
  pts.push(...band);
  return { els, pts, near: 0 };
}
