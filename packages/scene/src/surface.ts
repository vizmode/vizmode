/**
 * What is on a world's surface, as shapes of longitude and latitude: a
 * layer of one color, a patch of ground, and a cap about a pole. Planet,
 * moon-face.ts and worlds.ts draw with them.
 */

import * as libm from "./libm.ts";
import type { Polygon } from "./sphere.ts";
import { RAD } from "./sphere.ts";

/** Features of one color on a surface, such as all of Earth's ice. */
export interface Layer {
  readonly key: string;
  readonly color: string;
  readonly polygons: readonly Polygon[];
}

/**
 * A patch on a sphere: an outline round a center at angular radii
 * east-west and north-south, wobbling a little by its seed so it reads
 * as ground, not a stamp. Counterclockwise, as outlines are.
 */
export function patch(
  lon: number,
  lat: number,
  rx: number,
  ry: number,
  seed: number,
  turn = 0,
): Float64Array {
  const out: number[] = [];
  const n = 36;
  const c = libm.cos(turn * RAD);
  const s = libm.sin(turn * RAD);
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    const w =
      1 +
      0.12 * libm.sin(3 * t + seed) +
      0.07 * libm.sin(5 * t + 2.3 * seed) +
      0.04 * libm.sin(9 * t + 0.7 * seed);
    const e = rx * w * libm.cos(t);
    const nn = ry * w * libm.sin(t);
    const east = e * c - nn * s;
    const north = e * s + nn * c;
    // East degrees widen toward the poles; a patch past a pole is not
    // needed by any surface here.
    out.push(lon + east / Math.max(0.2, libm.cos(lat * RAD)), lat + north);
  }
  return Float64Array.from(out);
}

/**
 * Everything from a latitude to the pole beyond it, its edge wavering by
 * `sway` degrees: a belt of cloud is one of these with a smaller one of
 * another color over it.
 */
export function capFrom(lat: number, sway = 0, seed = 1): Float64Array {
  const out: number[] = [];
  const n = 72;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    // Counterclockwise about its own pole, as every outline is.
    const lon = lat >= 0 ? -180 + 360 * t : 180 - 360 * t;
    const a = 2 * Math.PI * t;
    out.push(
      lon,
      lat +
        sway *
          (0.6 * libm.sin(7 * a + seed) + 0.4 * libm.sin(13 * a + 2.1 * seed)),
    );
  }
  return Float64Array.from(out);
}
