/**
 * Diving through a cutaway. A drill-down into a part that a cutaway
 * shows, an owl's gut through the window in its feathers, goes in
 * through the window: the scene inside is seen only through the window
 * as the camera nears it, and the window widens past the frame's edges
 * as the camera passes through, so the inside never spills over the
 * outside's drawing. A part inside that the new scene has as a node of
 * the same name, the gut drawn small in the owl and the gut the inside
 * scene draws large, is one thing seen closer, so it grows into it.
 */

import type { Box, Matrix, Vec } from "./geometry.ts";
import { multiply, scale, translate } from "./geometry.ts";
import type { Clip, Mark } from "./mark.ts";
import { pathBounds, pointAt, transformPath } from "./path.ts";
import type { Path } from "./path.ts";
import { AUTO_KEY, elementKeys } from "./parts.ts";

/** A cutaway's window in scene space, and the key its marks share. */
export interface Window {
  /** The cutaway's key path, "owl/inside". */
  readonly prefix: string;
  /** Its outline, in scene space. */
  readonly path: Path;
}

/**
 * The window a dive into `part` of `node` passes through: that of the
 * cutaway the part is, or the one that holds it. Undefined when no
 * cutaway shows it.
 */
export function windowOf(
  marks: readonly Mark[],
  node: string,
  part: string | undefined,
): Window | undefined {
  if (part === undefined) {
    return undefined;
  }
  for (const m of marks) {
    if (m.node !== node || m.opening !== "window") {
      continue;
    }
    const prefix = m.key.slice(0, -"/window".length);
    const own = elementKeys(m);
    const held =
      own.includes(part) ||
      marks.some(
        (x) =>
          x.node === node &&
          x.key.startsWith(`${prefix}/`) &&
          elementKeys(x).includes(part),
      );
    if (held) {
      return { prefix, path: transformPath(m.path, m.matrix) };
    }
  }
  return undefined;
}

/**
 * How many times its size the window must grow, about its middle, to
 * hold `view`, a box in scene space: the farthest corner over the
 * distance to the outline that way, so even a narrow window ends wide
 * enough that nothing outside it shows.
 */
export function windowGrowth(window: Path, view: Box): number {
  const b = pathBounds(window);
  const c: Vec = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const ring: Vec[] = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const p = pointAt(window, i / n);
    if (p !== null) {
      ring.push(p);
    }
  }
  if (ring.length < 3) {
    return 1;
  }
  let most = 1;
  const corners: Vec[] = [
    [view.x0, view.y0],
    [view.x1, view.y0],
    [view.x1, view.y1],
    [view.x0, view.y1],
  ];
  for (const q of corners) {
    const dx = q[0] - c[0];
    const dy = q[1] - c[1];
    const far = Math.hypot(dx, dy);
    if (far < 1e-9) {
      continue;
    }
    const reach = rayReach(c, [dx / far, dy / far], ring);
    // A ray that meets no outline leaves the window open that way.
    if (reach !== undefined && reach > 1e-9) {
      most = Math.max(most, far / reach);
    }
  }
  return most * 1.05;
}

/** How far a ray from `c` along `d` goes before it meets the ring. */
function rayReach(c: Vec, d: Vec, ring: readonly Vec[]): number | undefined {
  let best: number | undefined;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const den = d[0] * ey - d[1] * ex;
    if (Math.abs(den) < 1e-12) {
      continue;
    }
    const ax = a[0] - c[0];
    const ay = a[1] - c[1];
    const s = (ax * ey - ay * ex) / den;
    const u = (ax * d[1] - ay * d[0]) / den;
    if (s > 0 && u >= 0 && u <= 1 && (best === undefined || s < best)) {
      best = s;
    }
  }
  return best;
}

/** The window grown `k` times about its middle, as a clip in scene space. */
export function windowClip(window: Window, k: number): Clip {
  const b = pathBounds(window.path);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const m: Matrix = multiply(
    translate(cx, cy),
    multiply(scale(k, k), translate(-cx, -cy)),
  );
  return { key: `${window.prefix}/dive`, path: window.path, matrix: m };
}

/**
 * Marks keyed as one drawing under `name`, whatever led to them: the
 * part's marks by the keys below the part ("owl/inside/gut/use0/wall"
 * becomes "gut/wall"), a node's by the keys below the node, with the
 * keys made up for unkeyed elements left out. So a part and the node
 * that draws the same thing larger match key for key.
 */
export function keyedAs(
  marks: readonly Mark[],
  name: string,
  below: (m: Mark) => readonly string[],
): Mark[] {
  return marks.map((m) => ({
    ...m,
    key: [name, ...below(m).filter((k) => !AUTO_KEY.test(k))].join("/"),
  }));
}

/** The keys of a mark below the element keyed `part`. */
export function keysBelow(m: Mark, part: string): string[] {
  const all = m.key.split("/").slice(1);
  const at = all.indexOf(part);
  return at < 0 ? all : all.slice(at + 1);
}
