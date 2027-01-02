/**
 * A planet drawn flat: one of worlds.ts's, as flat as it is from pole to
 * pole, with its night side and its rings.
 */

import type { Element } from "./draw.ts";
import { group } from "./draw.ts";
import { globe } from "./earth-sun.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import { RAD } from "./sphere.ts";
import type { World, WorldName } from "./worlds.ts";
import { WORLDS, ringsOf } from "./worlds.ts";

export interface WorldSeen {
  readonly key: string;
  readonly name: WorldName;
  readonly at: Vec;
  /** Its radius at the equator. */
  readonly r: number;
  readonly tilt?: number;
  readonly latitude?: number;
  readonly longitude?: number;
  /** The way to the Sun: right, up, and toward you. */
  readonly sun?: readonly [number, number, number];
  readonly night?: number;
  readonly rings?: boolean;
}
/** A planet drawn flat, as flat as it is and with its rings. */
export function world(w: WorldSeen): Element {
  const d: World = WORLDS[w.name];
  const tilt = w.tilt ?? d.tilt;
  const latitude = w.latitude ?? d.latitude;
  const [s, c] = [libm.sin(tilt * RAD), libm.cos(tilt * RAD)];
  const [x, y, z] = w.sun ?? [-0.62, 0.3, 0.725];
  const { behind, front } =
    d.rings === undefined || w.rings === false
      ? { behind: [], front: [] }
      : ringsOf(d.rings, w.r, latitude);
  return group({ key: w.key, at: [...w.at], rotate: tilt }, [
    ...behind,
    group({ key: "ball", scale: [1, 1 - d.flat] }, [
      globe({
        key: "world",
        at: [0, 0],
        r: w.r,
        tilt: 0,
        latitude,
        longitude: w.longitude ?? d.longitude,
        surface: { ground: d.ground, layers: d.layers() },
        night: w.night ?? 0.6,
        // The light, in the frame that leans with the axis.
        sun: [x * c + y * s, -x * s + y * c, z],
      }),
    ]),
    ...front,
  ]);
}
