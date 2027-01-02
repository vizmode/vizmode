/**
 * Earth's land and ice for a globe: Natural Earth's coastlines, the
 * Map's own, simplified once, the first time a globe needs them.
 */

import { LAND } from "./earth.ts";
import { decode } from "./map.ts";
import type { Polygon } from "./sphere.ts";
import { ringArea, simplify } from "./sphere.ts";
import type { Layer } from "./surface.ts";

/** Degrees a globe's coastlines are simplified to. */
const COAST_TOLERANCE = 0.45;

/** Land smaller than this, in square degrees, is too small for a globe. */
const SMALLEST_LAND = 1.2;

let earthLayers: readonly Layer[] | undefined;

/**
 * Earth's land and ice, decoded and simplified the first time a globe
 * needs them: Antarctica and Greenland are ice, the rest is land.
 */
export function earth(): readonly Layer[] {
  if (earthLayers !== undefined) {
    return earthLayers;
  }
  const land: Polygon[] = [];
  const ice: Polygon[] = [];
  for (const entry of LAND) {
    const lines = entry.split(" ").map(decode);
    const rings = lines
      .map((l) => simplify(l.pts, COAST_TOLERANCE))
      .filter((r, i) => r.length >= 8 && (i === 0 || ringArea(r) > 0.5));
    const outline = rings[0];
    const line = lines[0]!;
    if (outline === undefined || ringArea(outline) < SMALLEST_LAND) {
      continue;
    }
    const greenland =
      line.west > -75 && line.east < -10 && line.south > 58 && line.north > 75;
    (line.north < -60 || greenland ? ice : land).push(rings);
  }
  earthLayers = [
    { key: "land", color: "#5f9b4c", polygons: land },
    { key: "ice", color: "#e8eef2", polygons: ice },
  ];
  return earthLayers;
}
