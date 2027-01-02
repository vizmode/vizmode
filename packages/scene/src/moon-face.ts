/**
 * The Moon's surface for a flat drawing of it: its dark plains, the maria,
 * and the bright young craters that bare eyes can find. Each plain is an
 * oval as wide and as tall as the International Astronomical Union's
 * Gazetteer of Planetary Nomenclature bounds it, its edge wobbling a
 * little. So they lie where they do, and only their coasts are made up.
 */

import * as libm from "./libm.ts";
import type { Layer } from "./surface.ts";
import { patch } from "./surface.ts";
import { RAD } from "./sphere.ts";

/** West, east, south and north, in degrees, east and north above 0. */
type Bounds = readonly [number, number, number, number];
export const PLAINS: Readonly<Record<string, Bounds>> = {
  procellarum: [-81.08, -26.85, -16.27, 57.43],
  imbrium: [-38.36, 8.56, 15.23, 51.46],
  serenitatis: [6.59, 29.92, 16.13, 37.81],
  tranquillitatis: [16.92, 45.49, -4.05, 19.37],
  crisium: [49.51, 68.53, 9.69, 24.53],
  fecunditatis: [40.77, 63.34, -21.7, 6.11],
  nectaris: [28.75, 39.68, -21.06, -9.9],
  nubium: [-29.27, -5.45, -30.48, -11.85],
  humorum: [-45.83, -30.61, -31.06, -18.44],
  cognitum: [-28.1, -16.45, -13.92, -5.9],
  insularum: [-39.2, -22.15, -0.6, 16.35],
  vaporum: [-0.41, 8.73, 9.39, 16.91],
  frigoris: [-43.14, 38.03, 49.08, 64.38],
  marginis: [81.15, 93.35, 9.81, 18.59],
  smythii: [80.94, 92.72, -7.46, 4.5],
  // The far side's few.
  moscoviense: [143.41, 153.26, 22.95, 31.5],
  ingenii: [158.55, 169.85, -37.42, -28.54],
  orientale: [-99.96, -89.74, -24.39, -15.23],
  tsiolkovskiy: [125.73, 132.22, -23.42, -17.34],
};
/** Craters with bright rays: where they are, and how wide the brightness is drawn, in degrees. */
export const BRIGHT = {
  tycho: [-11.22, -43.3, 4],
  copernicus: [-20.08, 9.62, 3.2],
  kepler: [-38.01, 8.12, 2],
  aristarchus: [-47.49, 23.73, 1.8],
} as const;

export const MOON_GROUND = "#d3cec3";
export const MOON_LAYERS: readonly Layer[] = [
  {
    key: "plains",
    color: "#98938a",
    polygons: Object.values(PLAINS).map(([west, east, south, north], i) => {
      const lat = (south + north) / 2;
      return [
        patch(
          (west + east) / 2,
          lat,
          0.46 * (east - west) * Math.max(0.2, libm.cos(lat * RAD)),
          0.46 * (north - south),
          i + 1,
        ),
      ];
    }),
  },
  {
    key: "bright",
    color: "#ece8de",
    polygons: Object.values(BRIGHT).map(([lon, lat, r], i) => [
      patch(lon, lat, r, r, 20 + i),
    ]),
  },
];
