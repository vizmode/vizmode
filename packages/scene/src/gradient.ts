/**
 * Gradients: a fill or stroke whose color changes across a drawing,
 * from one point to another, out from a center, or along a stroke.
 *
 * An element gives a gradient in its own coordinates. Flattening
 * carries it to each mark relative to the mark's own coordinates, so
 * whatever later moves the mark (placement, a pulse, a scene cut)
 * moves the gradient with it, and a gradient morphs between two
 * frames as the mark's outline does.
 */

import type { RGBA } from "./color.ts";
import { formatColor, parseColor, withAlpha } from "./color.ts";
import type {
  AlongGradient,
  Gradient,
  LinearGradient,
  RadialGradient,
  Stops,
} from "./element.ts";
import type { Matrix, Vec } from "./geometry.ts";
import { invert, lerp, lerpMatrix, multiply } from "./geometry.ts";
import type { Mark, MarkGradient, Stop } from "./mark.ts";
import { meanColor, stopColor } from "./mark.ts";

/**
 * A gradient from `from` to `to`, in the coordinates of the element it
 * paints: `linear([-1, 0], [1, 0], ["blue", "white"])` runs left to
 * right across a shape two units wide.
 */
export function linear(from: Vec, to: Vec, stops: Stops): LinearGradient {
  return { gradient: "linear", from, to, stops };
}

/**
 * A gradient out from `center` to `radius`: `radial([0, 0], 1,
 * ["white", "transparent"])` is a soft spot of light. `focus` moves the
 * first color off center, for a highlight on a bead or a drop.
 */
export function radial(
  center: Vec,
  radius: number,
  stops: Stops,
  options: { focus?: Vec } = {},
): RadialGradient {
  return {
    gradient: "radial",
    center,
    radius,
    stops,
    ...(options.focus === undefined ? {} : { focus: options.focus }),
  };
}

/**
 * A gradient along a stroke, from where its path starts to where it
 * ends, around every bend: `along(["transparent", "white"])` on a trail
 * fades its old end out.
 */
export function along(stops: Stops): AlongGradient {
  return { gradient: "along", stops };
}

/**
 * Light fading to nothing with distance, as a gradient's stops: most of
 * it close by, and no edge where it ends.
 */
export const fading = (
  color: string,
  strength: number,
): readonly (readonly [number, string])[] => {
  const c = parseColor(color);
  return Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    const left = (1 - t) * (1 - t);
    return [t, formatColor(withAlpha(c, strength * left))] as const;
  });
};

/**
 * A gradient as given, checked and resolved, its points carried to
 * node space by `m`, the matrix of the element that gave it. Throws a
 * TypeError written for the author.
 */
export function resolveGradient(value: Gradient, m: Matrix): MarkGradient {
  const g = value as unknown as Record<string, unknown>;
  const kind = g.gradient;
  if (kind === "along") {
    return { kind: "along", stops: parseStops(g.stops) };
  }
  if (kind === "linear") {
    return {
      kind: "linear",
      from: point(g.from, "linear()'s from"),
      to: point(g.to, "linear()'s to"),
      stops: parseStops(g.stops),
      matrix: m,
    };
  }
  if (kind === "radial") {
    const center = point(g.center, "radial()'s center");
    const radius = g.radius;
    if (typeof radius !== "number" || !Number.isFinite(radius) || radius <= 0) {
      throw new TypeError(
        `radial()'s radius is how far the gradient reaches from its center, a number above 0; got ${JSON.stringify(radius)}`,
      );
    }
    return {
      kind: "radial",
      center,
      radius,
      focus:
        g.focus === undefined ? center : point(g.focus, "radial()'s focus"),
      stops: parseStops(g.stops),
      matrix: m,
    };
  }
  throw new TypeError(
    `is ${JSON.stringify(value)}, which is neither a color nor a gradient; give a color such as "blue", or linear(from, to, stops), radial(center, radius, stops) or along(stops)`,
  );
}

function point(v: unknown, what: string): Vec {
  if (
    Array.isArray(v) &&
    v.length === 2 &&
    v.every((x) => typeof x === "number" && Number.isFinite(x))
  ) {
    return v as unknown as Vec;
  }
  throw new TypeError(`${what} must be [x, y]; got ${JSON.stringify(v)}`);
}

/**
 * Stops as given, checked and resolved: colors spaced evenly, or
 * `[offset, color]` pairs. "transparent" is a color here. A stop with
 * no alpha takes the color of the stops beside it, so white fading to
 * clear stays white as it fades rather than passing through gray, as
 * it would on its way to transparent black.
 */
export function parseStops(stops: unknown): Stop[] {
  const shape = `a gradient's stops are a list of colors, such as ["white", "transparent"], or of [offset, color] pairs with offsets from 0 to 1, such as [[0, "white"], [0.3, "blue"], [1, "transparent"]]`;
  if (!Array.isArray(stops) || stops.length === 0) {
    throw new TypeError(`${shape}; got ${JSON.stringify(stops)}`);
  }
  const n = stops.length;
  const out: Stop[] = stops.map((s: unknown, i) => {
    if (typeof s === "string") {
      return { offset: n === 1 ? 0 : i / (n - 1), color: stopColorOf(s) };
    }
    if (
      Array.isArray(s) &&
      s.length === 2 &&
      typeof s[0] === "number" &&
      typeof s[1] === "string"
    ) {
      const offset = s[0];
      if (!(offset >= 0 && offset <= 1)) {
        throw new TypeError(
          `a gradient stop's offset runs from 0 to 1; got ${JSON.stringify(s)}`,
        );
      }
      return { offset, color: stopColorOf(s[1]) };
    }
    throw new TypeError(`${shape}; got ${JSON.stringify(s)} among them`);
  });
  for (let i = 1; i < out.length; i++) {
    if (out[i]!.offset < out[i - 1]!.offset) {
      throw new TypeError(
        `a gradient's stops go in order of offset, from 0 to 1, but ${out[i]!.offset} comes after ${out[i - 1]!.offset}`,
      );
    }
  }
  return clearStops(out);
}

const TRANSPARENT: RGBA = [0, 0, 0, 0];

function stopColorOf(s: string): RGBA {
  return s === "transparent" || s === "none" ? TRANSPARENT : parseColor(s);
}

/**
 * Gives each stop with no alpha the color of the visible stops beside
 * it. Between two visible stops of different colors it becomes two
 * stops at one offset, each side keeping its neighbor's color, so the
 * fade out of one and into the other are both clean.
 */
function clearStops(stops: Stop[]): Stop[] {
  if (stops.every((s) => s.color[3] > 0)) {
    return stops;
  }
  const visible = (from: number, step: number): RGBA | undefined => {
    for (let i = from; i >= 0 && i < stops.length; i += step) {
      if (stops[i]!.color[3] > 0) {
        return stops[i]!.color;
      }
    }
    return undefined;
  };
  const out: Stop[] = [];
  stops.forEach((s, i) => {
    if (s.color[3] > 0) {
      out.push(s);
      return;
    }
    const before = visible(i - 1, -1);
    const after = visible(i + 1, 1);
    const clear = (c: RGBA | undefined): Stop => ({
      offset: s.offset,
      color: c === undefined ? s.color : [c[0], c[1], c[2], 0],
    });
    if (
      before !== undefined &&
      after !== undefined &&
      before.slice(0, 3).some((v, k) => v !== after[k])
    ) {
      out.push(clear(before), clear(after));
    } else {
      out.push(clear(before ?? after));
    }
  });
  return out;
}

/**
 * A gradient given in node space as one relative to a mark whose own
 * coordinates `m` takes to node space. Null when `m` collapses the mark
 * to nothing, which then draws nothing to paint.
 */
export function relativeGradient(
  g: MarkGradient,
  m: Matrix,
): MarkGradient | null {
  if (g.kind === "along") {
    return g;
  }
  if (g.matrix.every((v, i) => v === m[i])) {
    return { ...g, matrix: IDENTITY };
  }
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) {
    return null;
  }
  return { ...g, matrix: multiply(invert(m), g.matrix) };
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/**
 * A stroke with a gradient along it, cut to its first `t`: the colors
 * the part drawn so far shows when it draws on, rather than the whole
 * gradient squeezed into that part. The stroke's flat color becomes the
 * mean of what is left, keeping its share of the gradient's alpha.
 */
export function cropAlong(
  m: Mark,
  t: number,
): Pick<Mark, "stroke" | "strokeGradient"> {
  const g = m.strokeGradient;
  if (g?.kind !== "along" || m.stroke === null || t >= 1) {
    return {
      stroke: m.stroke,
      ...(g === undefined ? {} : { strokeGradient: g }),
    };
  }
  const stops: Stop[] = g.stops
    .filter((s) => s.offset < t)
    .map((s) => ({ offset: s.offset / t, color: s.color }));
  stops.push({ offset: 1, color: stopColor(g.stops, Math.max(0, t)) });
  const before = meanColor(g.stops)[3];
  const k = before <= 1e-6 ? 0 : m.stroke[3] / before;
  const mean = meanColor(stops);
  return {
    stroke: [mean[0], mean[1], mean[2], mean[3] * k],
    strokeGradient: { ...g, stops },
  };
}

/**
 * A paint between two frames: gradients blend their points and stops;
 * a flat color on one side blends as a gradient of that one color. The
 * kind and points are the later side's when the kinds differ.
 */
export function lerpGradient(
  a: MarkGradient | undefined,
  aColor: RGBA | null,
  b: MarkGradient | undefined,
  bColor: RGBA | null,
  t: number,
): MarkGradient | undefined {
  if (a === undefined && b === undefined) {
    return undefined;
  }
  if (a === b) {
    return b;
  }
  const to = b ?? flat(a!, bColor);
  const from = a ?? flat(b!, aColor);
  const offsets = [
    ...new Set([...from.stops, ...to.stops].map((s) => s.offset)),
  ].sort((x, y) => x - y);
  const stops = offsets.map((offset) => {
    const p = stopColor(from.stops, offset);
    const q = stopColor(to.stops, offset);
    return {
      offset,
      color: [0, 1, 2, 3].map((k) => lerp(p[k]!, q[k]!, t)) as unknown as RGBA,
    };
  });
  if (to.kind === "along" || from.kind !== to.kind) {
    return { ...to, stops };
  }
  const matrix = lerpMatrix(from.matrix, to.matrix, t);
  if (to.kind === "linear" && from.kind === "linear") {
    return {
      ...to,
      from: lerpVec(from.from, to.from, t),
      to: lerpVec(from.to, to.to, t),
      stops,
      matrix,
    };
  }
  if (to.kind === "radial" && from.kind === "radial") {
    return {
      ...to,
      center: lerpVec(from.center, to.center, t),
      focus: lerpVec(from.focus, to.focus, t),
      radius: lerp(from.radius, to.radius, t),
      stops,
      matrix,
    };
  }
  return { ...to, stops };
}

/** A gradient of one color, shaped like `like`; clear when there is none. */
function flat(like: MarkGradient, color: RGBA | null): MarkGradient {
  if (color === null) {
    return like;
  }
  return { ...like, stops: like.stops.map((s) => ({ ...s, color })) };
}

function lerpVec(a: Vec, b: Vec, t: number): Vec {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}
