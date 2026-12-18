/**
 * A coat of spines over a short, low body, and the ball it draws itself
 * into (quadruped.ts, `spines: true` and `curl`): a hedgehog's. A ring
 * of muscle round the skirt of the spiny skin pulls tight like the
 * string of a purse, over the head, the legs and the belly, and every
 * spine stands up (notebooks/assets.md, "Five mammals").
 */

import type { Element } from "./draw.ts";
import { group, mix, path, turn } from "./draw.ts";
import { painted, tonesOf } from "./anatomy.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

export interface SpineCoat {
  /** The coat's outline at rest, round the body's back and sides. */
  readonly rest: readonly Vec[];
  /** The ball's middle and its skin's radius. */
  readonly ball: Vec;
  readonly radius: number;
  /** How long a spine is. */
  readonly spine: number;
  /** The ground it stands and rolls on. */
  readonly ground: number;
  /** 0 standing to 1 a ball. */
  readonly curl: number;
  readonly skin: string;
  /** A spine's dark middle and its pale tip. */
  readonly shaft: string;
  readonly tip: string;
  readonly outline: string | undefined;
}

const middle = (pts: readonly Vec[]): Vec => {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
};

/** How far from its middle an outline is, toward `a`: a ray cast at it. */
function reachOf(pts: readonly Vec[], c: Vec, a: number): number {
  const [dx, dy] = [libm.cos(a), libm.sin(a)];
  let far = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const det = dx * -ey + ex * dy;
    if (Math.abs(det) < 1e-12) {
      continue;
    }
    const [wx, wy] = [p[0] - c[0], p[1] - c[1]];
    const r = (wx * -ey + ex * wy) / det;
    const s = (dx * wy - dy * wx) / det;
    if (s >= -1e-9 && s <= 1 + 1e-9 && r > far) {
      far = r;
    }
  }
  return far;
}

const STEPS = 72;

/** The coat's edge as it is now: from its rest to the ball. */
export function coatEdge(c: SpineCoat): (a: number) => Vec {
  const m = middle(c.rest);
  // The skin comes down over the head and legs first, then draws round.
  const t = smoothstep(c.curl);
  const at: Vec = [lerp(m[0], c.ball[0], t), lerp(m[1], c.ball[1], t)];
  return (a) => {
    const r = lerp(reachOf(c.rest, m, a), c.radius, t);
    return [at[0] + r * libm.cos(a), at[1] + r * libm.sin(a)];
  };
}

/** The coat: its skin, and its spines over it, those behind first. */
export function drawSpines(c: SpineCoat): Element[] {
  const filled = painted(c.outline);
  const edge = coatEdge(c);
  const m = middle(c.rest);
  const t = smoothstep(c.curl);
  const at: Vec = [lerp(m[0], c.ball[0], t), lerp(m[1], c.ball[1], t)];
  const skin = Array.from({ length: STEPS }, (_, i) =>
    edge((2 * Math.PI * i) / STEPS),
  );
  const shafts: P.Path[number][] = [];
  const tips: P.Path[number][] = [];
  const RINGS = 9;
  // From the edge inward, so each ring's points lie over the next one's
  // roots: the outer ones stand out round it.
  for (let ring = 0; ring < RINGS; ring++) {
    const rho = 1 - ring / RINGS;
    const n = Math.max(6, Math.round(52 * rho));
    for (let i = 0; i < n; i++) {
      const wobble = libm.sin(12.9898 * (i + 1) + 78.233 * (ring + 1));
      const a = (2 * Math.PI * (i + (ring % 2) / 2 + 0.22 * wobble)) / n;
      const e = edge(a);
      const base: Vec = [
        lerp(at[0], e[0], rho * 0.99),
        lerp(at[1], e[1], rho * 0.99),
      ];
      const out: Vec = [libm.cos(a), libm.sin(a)];
      // Lying, they sweep back and a little up; standing, every way out.
      const lie = 0.34 + 0.12 * wobble;
      const dx = lerp(-0.94, out[0], lerp(lie, 1, t));
      const dy = lerp(0.3, out[1], lerp(lie, 1, t));
      const d = Math.hypot(dx, dy) || 1;
      // Standing toward you, one in the middle shows only its point.
      const seen = lerp(1, Math.sqrt(clamp(rho)) * 0.9 + 0.1, t);
      // Raised, they cross one another every way.
      const u = turn(
        [dx / d, dy / d],
        26 * t * libm.sin(7.7 * (i + 1) + 31.4 * ring),
      );
      // One over the ground goes no farther than to it.
      const long = Math.min(
        c.spine * seen * (1 + 0.14 * wobble),
        u[1] < 0 ? (base[1] - c.ground) / -u[1] : Infinity,
      );
      if (long <= 0) {
        continue;
      }
      const w = 0.085 * c.spine;
      const point = (s: number, side: number): Vec => [
        base[0] + u[0] * long * s - u[1] * w * side,
        base[1] + u[1] * long * s + u[0] * w * side,
      ];
      // Under the skirt none shows below the skin as it stands at rest.
      if (out[1] < -0.35 && ring === 0 && t < 0.5) {
        continue;
      }
      shafts.push(
        ...P.polyline(
          [point(0, 1), point(0.72, 0.72), point(0.72, -0.72), point(0, -1)],
          true,
        ),
      );
      tips.push(
        ...P.polyline([point(0.7, 0.74), point(1, 0), point(0.7, -0.74)], true),
      );
    }
  }
  return [
    path(P.smooth(skin, true), { key: "coat", ...filled(c.skin) }),
    path(shafts, { key: "shafts", fill: c.shaft, stroke: null }),
    path(tips, { key: "tips", fill: c.tip, stroke: null }),
  ];
}

/** The coat's colors from the animal's own and a spine's pale one. */
export function spineColors(coat: string, pale: string) {
  return {
    skin: tonesOf(mix(coat, "#241a14", 0.35)).base,
    shaft: mix(coat, "#3a2a20", 0.3),
    tip: pale,
  };
}

/** The spiny skin alone, grouped and keyed as a part. */
export const spineGroup = (c: SpineCoat): Element =>
  group({ key: "spines" }, drawSpines(c));
