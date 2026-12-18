/**
 * The sound an animal finds its way by, as it is drawn: a call's
 * wavefronts spreading from where it leaves the animal, and its echo
 * coming back from what it meets. Shared by the animals that echolocate
 * (bat.ts, cetacean.ts).
 */

import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/**
 * A wavefront: an arc about `c`, `r` out, centered on the way `dir`
 * points, wider by `faint`; a whole circle where `dir` is no direction.
 */
export function wavefront(c: Vec, r: number, dir: Vec, faint: number): P.Path {
  if (r <= 0) {
    return [];
  }
  const whole = dir[0] === 0 && dir[1] === 0;
  const a0 = whole ? 0 : libm.atan2(dir[1], dir[0]);
  const half = whole ? Math.PI : ((38 + 10 * faint) * Math.PI) / 180;
  const pts = Array.from({ length: 17 }, (_, i): Vec => {
    const a = a0 - half + (2 * half * i) / 16;
    return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)];
  });
  return P.polyline(pts, whole);
}

/** The colors of a call and of its echo, alike for every animal. */
export const CALL_COLOR = "#4f8fd8";
export const ECHO_COLOR = "#e08a3c";
