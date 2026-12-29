/**
 * Element constructors for the standard components that live outside
 * std.ts. std.ts registers those components, so they cannot import its
 * constructors back without a cycle that breaks whichever module loads
 * first; these are the few they need, made the same way.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type {
  ClipShape,
  Element,
  GroupElement,
  MathElement,
  PathElement,
  Placement,
  Rendered,
  Style,
  TextElement,
} from "./element.ts";
import { elementsOf, madeBy } from "./element.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

export type Opts = Style & Placement;

export function path(d: P.Path | string, opts: Opts = {}): PathElement {
  return madeBy({ kind: "path", d, ...opts }, "path");
}

export function line(from: Vec, to: Vec, opts: Opts = {}): PathElement {
  return madeBy(path(P.polyline([from, to]), opts), "line");
}

export function polygon(points: readonly Vec[], opts: Opts = {}): PathElement {
  return madeBy(path(P.polyline(points, true), opts), "polygon");
}

export function curve(
  points: readonly Vec[],
  opts: Opts & { closed?: boolean } = {},
): PathElement {
  const { closed, ...rest } = opts;
  return madeBy(path(P.smooth(points, closed ?? false), rest), "curve");
}

export function rect(
  width: number,
  height: number,
  opts: Opts & { radius?: number } = {},
): PathElement {
  const { radius, ...rest } = opts;
  return madeBy(
    path(P.rect(-width / 2, -height / 2, width, height, radius ?? 0), rest),
    "rect",
  );
}

export function circle(r: number, opts: Opts = {}): PathElement {
  return madeBy(path(P.circle(0, 0, r), opts), "circle");
}

export function ellipse(rx: number, ry: number, opts: Opts = {}): PathElement {
  return madeBy(path(P.ellipse(0, 0, rx, ry), opts), "ellipse");
}

export function text(
  value: string,
  opts: Omit<TextElement, "kind" | "text"> = {},
): TextElement {
  return madeBy({ kind: "text", text: value, ...opts }, "text");
}

export function math(
  tex: string,
  opts: Omit<MathElement, "kind" | "tex"> = {},
): MathElement {
  return madeBy({ kind: "math", tex, ...opts }, "math");
}

export function group(
  opts: Opts & { clip?: ClipShape },
  children: readonly Rendered[],
): GroupElement {
  return madeBy(
    { kind: "group", ...opts, children: elementsOf(children) },
    "group",
  );
}

/** Two colors mixed in Oklab, as `mix` in "vizmode" mixes them. */
export function mix(a: string, b: string, t: number): string {
  return formatColor(lerpColor(parseColor(a), parseColor(b), t));
}

/** What a figure's outlines are mixed toward: a warm near-black. */
const INKLINE = "#140f0c";

/**
 * A fill's outline, as a cartoon draws it: the same hue, much darker.
 * It reads against the fills it separates on either background, where
 * a light outline would vanish on white and a palette one would clash.
 */
export function edgeOf(fill: string): string {
  return mix(fill, INKLINE, 0.55);
}

/**
 * A color named in a table of a component's own (skin tones, fur), or
 * any color the palette or "#rrggbb" gives. A bad one is reported by
 * the flattener, which parses every paint, in the author's words.
 */
export function named(
  value: string,
  table: Readonly<Record<string, string>>,
): string {
  return table[value] ?? PALETTE[value] ?? value;
}

/** A point turned about the origin by degrees, counter-clockwise. */
export function turn(v: Vec, degrees: number): Vec {
  const a = (degrees * Math.PI) / 180;
  const c = libm.cos(a);
  const s = libm.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
}

export type { Element };
