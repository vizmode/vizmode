/**
 * A tool that changes what it passes over: a roller painting a wall, a
 * mower cutting lanes, a spatula icing a cake. Where the tool is and
 * what it has done must come from one function of one number, or the
 * blade drifts off the edge it cuts. `sweep` gives both: the tool's
 * position and heading along a route, and the area its blade has
 * covered so far, ending exactly under the blade.
 */

import type { PathElement } from "./element.ts";
import { madeBy } from "./element.ts";
import type { Vec } from "./geometry.ts";
import type { Path, Subpath } from "./path.ts";
import { parseSvgPath } from "./path.ts";
import * as libm from "./libm.ts";

/** Where a sweeping tool is, and what it has covered. */
export interface Swept {
  /** The middle of the blade, on the route. */
  readonly at: Vec;
  /** The heading, in degrees counterclockwise from +x: a rotate for the tool. */
  readonly angle: number;
  /**
   * The area the blade has passed over, `width` wide along the route
   * up to `at`, its front edge straight across the blade: a clip for
   * the changed drawing, or a shape to fill.
   */
  readonly passed: PathElement;
  /** How far along the route the blade is, in scene units. */
  readonly distance: number;
}

/** Steps a curved route is flattened into, per cubic segment. */
const CURVE_STEPS = 16;

/**
 * A tool `t` of the way along `route` (0 at its start, 1 at its end, by
 * length), with a blade `width` across: its position, its heading, and
 * the area it has covered. The route is a list of points, or a path
 * element such as line(), polyline() or curve().
 *
 *     const s = sweep(p.t, [[-3, 1], [3, 1], [3, 0], [-3, 0]], 1);
 *     [lawn, group({ clip: s.passed }, [mown]), group({ at: s.at, rotate: s.angle }, [mower])]
 */
export function sweep(t: number, route: unknown, width: number): Swept {
  if (typeof t !== "number" || !Number.isFinite(t)) {
    throw new TypeError(
      `sweep(t, route, width): t is how far along the route the tool is, 0 to 1; got ${JSON.stringify(t)}`,
    );
  }
  if (typeof width !== "number" || !(width > 0) || !Number.isFinite(width)) {
    throw new TypeError(
      `sweep(t, route, width): width is how wide the blade is, a number above 0; got ${JSON.stringify(width)}`,
    );
  }
  const points = routePoints(route);
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!;
    const [x1, y1] = points[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(x1 - x0, y1 - y0));
  }
  const total = lengths[lengths.length - 1]!;
  if (!(total > 0)) {
    throw new TypeError(
      "sweep(t, route, width): the route has no length; give at least two points apart",
    );
  }
  const distance = total * Math.min(1, Math.max(0, t));
  // The segment the blade is on: the last that starts before it.
  let k = 1;
  while (k < points.length - 1 && lengths[k]! <= distance) {
    k++;
  }
  const a = points[k - 1]!;
  const b = points[k]!;
  const seg = lengths[k]! - lengths[k - 1]!;
  const u = seg > 0 ? (distance - lengths[k - 1]!) / seg : 0;
  const at: Vec = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const angle = (libm.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const half = width / 2;
  const subpaths: Subpath[] = [];
  // A band over each stretch passed, and a wedge at each corner turned,
  // where the bands leave a notch on the outside of the turn. Every
  // piece runs counterclockwise, so where they overlap the area is
  // still covered by the nonzero rule that fills and clips it.
  for (let i = 1; i <= k; i++) {
    const p = points[i - 1]!;
    const q = i === k ? at : points[i]!;
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-12) {
      continue;
    }
    const n = leftNormal(points[i - 1]!, points[i]!);
    subpaths.push(
      ring([
        [p[0] - n[0] * half, p[1] - n[1] * half],
        [q[0] - n[0] * half, q[1] - n[1] * half],
        [q[0] + n[0] * half, q[1] + n[1] * half],
        [p[0] + n[0] * half, p[1] + n[1] * half],
      ]),
    );
    if (i < k) {
      const v = points[i]!;
      const m = leftNormal(points[i]!, points[i + 1]!);
      // The outside of the turn: right of travel on a left turn.
      const cross = n[0] * m[1] - n[1] * m[0];
      const s = cross > 0 ? -1 : 1;
      if (Math.abs(cross) > 1e-9) {
        // Mitered, as a lane's corner is square, unless the turn is so
        // sharp that the miter would run far out; then beveled. Either
        // lies behind the line the blade starts the next stretch on.
        const dot = n[0] * m[0] + n[1] * m[1];
        const a: Vec = [v[0] + n[0] * half * s, v[1] + n[1] * half * s];
        const b: Vec = [v[0] + m[0] * half * s, v[1] + m[1] * half * s];
        const k = (half * s) / (1 + dot);
        const miter: Vec = [v[0] + (n[0] + m[0]) * k, v[1] + (n[1] + m[1]) * k];
        subpaths.push(ring(dot > -0.5 ? [v, a, miter, b] : [v, a, b]));
      }
    }
  }
  const passed = madeBy<PathElement>({ kind: "path", d: subpaths }, "path");
  return { at, angle, passed, distance };
}

function leftNormal(a: Vec, b: Vec): Vec {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  return [-dy / l, dx / l];
}

/** A closed polygon, turned counterclockwise if it was given clockwise. */
function ring(points: readonly Vec[]): Subpath {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[(i + 1) % points.length]!;
    area += x0 * y1 - x1 * y0;
  }
  const ordered = area < 0 ? [...points].reverse() : points;
  const pts: number[] = [ordered[0]![0], ordered[0]![1]];
  for (let i = 1; i <= ordered.length; i++) {
    const p = ordered[i - 1]!;
    const q = ordered[i % ordered.length]!;
    pts.push(
      p[0] + (q[0] - p[0]) / 3,
      p[1] + (q[1] - p[1]) / 3,
      p[0] + (2 * (q[0] - p[0])) / 3,
      p[1] + (2 * (q[1] - p[1])) / 3,
      q[0],
      q[1],
    );
  }
  return { closed: true, pts };
}

/** A route as points: given as points, or flattened from a path element's first subpath. */
function routePoints(route: unknown): Vec[] {
  const shape =
    "sweep(t, route, width): the route is a list of [x, y] points, or a path element such as line(a, b), polyline(points) or curve(points)";
  if (Array.isArray(route) && route.every(isVec)) {
    if (route.length < 2) {
      throw new TypeError(`${shape}; it has fewer than 2 points`);
    }
    return route;
  }
  if (
    typeof route === "object" &&
    route !== null &&
    (route as { kind?: unknown }).kind === "path"
  ) {
    const el = route as PathElement;
    const d: Path = typeof el.d === "string" ? parseSvgPath(el.d) : el.d;
    const sub = d[0];
    if (sub === undefined || sub.pts.length < 8) {
      throw new TypeError(`${shape}; the path given draws nothing`);
    }
    if (
      el.at !== undefined ||
      el.rotate !== undefined ||
      el.scale !== undefined
    ) {
      throw new TypeError(
        `${shape}; give the route without at, rotate or scale, or move the tool and what it covers together in a group`,
      );
    }
    const p = sub.pts;
    const out: Vec[] = [[p[0]!, p[1]!]];
    for (let i = 2; i + 5 < p.length; i += 6) {
      const x0 = p[i - 2]!;
      const y0 = p[i - 1]!;
      const straight =
        onChord(x0, y0, p[i]!, p[i + 1]!, p[i + 4]!, p[i + 5]!) &&
        onChord(x0, y0, p[i + 2]!, p[i + 3]!, p[i + 4]!, p[i + 5]!);
      const steps = straight ? 1 : CURVE_STEPS;
      for (let s = 1; s <= steps; s++) {
        const u = s / steps;
        const w = 1 - u;
        out.push([
          w * w * w * x0 +
            3 * w * w * u * p[i]! +
            3 * w * u * u * p[i + 2]! +
            u * u * u * p[i + 4]!,
          w * w * w * y0 +
            3 * w * w * u * p[i + 1]! +
            3 * w * u * u * p[i + 3]! +
            u * u * u * p[i + 5]!,
        ]);
      }
    }
    return out;
  }
  throw new TypeError(`${shape}; got ${JSON.stringify(route)}`);
}

function isVec(v: unknown): v is Vec {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    typeof v[0] === "number" &&
    typeof v[1] === "number" &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1])
  );
}

/** Whether a control point lies on the chord from (x0, y0) to (x1, y1). */
function onChord(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy);
  if (l < 1e-12) {
    return Math.hypot(cx - x0, cy - y0) < 1e-9;
  }
  return Math.abs((cx - x0) * dy - (cy - y0) * dx) / l < 1e-9;
}
