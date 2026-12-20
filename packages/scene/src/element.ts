/**
 * Elements: what a component's `render` returns.
 *
 * An element tree mixes primitives (paths, text, math, groups) with
 * uses of other components. The evaluator expands uses, shapes text and
 * math into glyph paths, and flattens the tree into keyed marks.
 */

import type { Explode } from "./explode.ts";
import type { Vec } from "./geometry.ts";
import type { Path } from "./path.ts";

export type LineCap = "butt" | "round" | "square";
export type LineJoin = "miter" | "round" | "bevel";

/**
 * A gradient's colors, from its start to its end: colors spaced evenly,
 * or `[offset, color]` pairs with offsets from 0 to 1 in order.
 */
export type Stops = readonly (string | readonly [number, string])[];

/**
 * A gradient from one point to another, in the coordinates of the
 * element that gives it, so it moves, turns and scales with it. The end
 * colors hold before `from` and past `to`.
 */
export interface LinearGradient {
  readonly gradient: "linear";
  readonly from: Vec;
  readonly to: Vec;
  readonly stops: Stops;
}

/**
 * A gradient out from a center to a radius, in the coordinates of the
 * element that gives it. `focus` moves where the first color sits, for
 * a highlight off center, as on a glass bead.
 */
export interface RadialGradient {
  readonly gradient: "radial";
  readonly center: Vec;
  readonly radius: number;
  readonly focus?: Vec;
  readonly stops: Stops;
}

/**
 * A gradient that follows a stroke along its length, from where the
 * path starts to where it ends, however it bends: a ribbon fading from
 * white to clear. Strokes only, since a fill has no length to follow.
 */
export interface AlongGradient {
  readonly gradient: "along";
  readonly stops: Stops;
}

export type Gradient = LinearGradient | RadialGradient | AlongGradient;

/**
 * How a drawing's light meets what is beneath it. "screen" adds light
 * the way two projectors do, so overlapping glows brighten toward white
 * and never darken what they cover.
 */
export type BlendMode = "normal" | "screen";

/**
 * Paint, inherited from enclosing groups. Colors are palette names or
 * CSS hex. `null` turns a fill or stroke off.
 */
export interface Style {
  /**
   * The default paint of everything inside: the stroke of paths and the
   * fill of text and math. `fill` and `stroke` override it. `null`, or
   * left out, inherits it.
   */
  readonly color?: string | null;
  readonly fill?: string | Gradient | null;
  readonly stroke?: string | Gradient | null;
  /**
   * Stroke width in scene units. It does not grow when the node is
   * scaled, unless `scaleWidth` says so.
   */
  readonly width?: number;
  readonly dash?: readonly number[];
  readonly opacity?: number;
  readonly cap?: LineCap;
  readonly join?: LineJoin;
  /**
   * Keeps the colors as written on a light background too. Scenes are
   * authored against the dark one, and the viewer restates every color
   * for a light one, which suits palette colors that carry meaning but
   * not the colors a thing has of its own: restated, a light skin tone
   * turned tan, and a dark eye turned white. Skin, fur, hair and a
   * photograph's frame keep theirs.
   */
  readonly trueColor?: boolean;
  /**
   * Holds the drawing's true colors off the ground of the theme they
   * are painted in (held.ts): raised to the palette's floor on the dark
   * ground, pressed under its ceiling on white. The library gives it to
   * the drawings of its body plans, whose palettes were written once
   * and must read on both grounds; an author's `trueColor` alone is
   * painted as written.
   */
  readonly held?: boolean;
  /**
   * Widens and narrows strokes with the drawing, as its shapes do, where
   * they would otherwise keep their width at any scale: for a drawing
   * whose strokes are its substance, a figure's limbs and outlines,
   * which would swell into blobs on a figure scaled small.
   */
  readonly scaleWidth?: boolean;
  /**
   * A pen's width, in the frame's units, added to the stroke's own: a
   * line that keeps one weight however large its node is drawn, as a
   * cartoonist's pen does, and thins with it drawn smaller than its
   * own size, so it is never heavier than designed. `width` widens
   * with `scaleWidth`; the pen never does. A figure's outline and its
   * whiskers are drawn with one.
   */
  readonly pen?: number;
  /** Softens the drawing's edges over about this many scene units. */
  readonly blur?: number;
  /**
   * A soft halo of the drawing's own light around it, reaching about
   * this many scene units, with the drawing sharp on top.
   */
  readonly glow?: number;
  readonly blend?: BlendMode;
  /**
   * False for a shape that holds no text, however text lies over it: a
   * shadow offset behind a card, a cursor's outline, a chip passing
   * over a label. The check judges text by the shapes it sits in, and
   * leaves these out of that.
   */
  readonly container?: boolean;
  /**
   * True for light or shade that spills past the thing drawn, a star's
   * corona or a lamp's pool of light: drawn, but not part of the node's
   * box, so placing and fitting leave it out, and the checks let it run
   * off the frame or past bounds(). Shapes only; words never spill.
   */
  readonly spill?: boolean;
}

/** Placement shared by every element: an offset, a rotation, a scale. */
export interface Placement {
  readonly key?: string;
  readonly at?: Vec;
  /** Degrees, counter-clockwise. */
  readonly rotate?: number;
  readonly scale?: number | Vec;
  /**
   * The point that `rotate` and `scale` turn and size the element about,
   * in its own coordinates: a leg's hip, an ear's root. 0,0 by default.
   */
  readonly pivot?: Vec;
  /**
   * Distance from the viewer, for 3D drawings: siblings that have one
   * are drawn farthest first, so nearer things cover farther ones.
   */
  readonly depth?: number;
}

export type HAlign = "left" | "center" | "right";
export type VAlign = "baseline" | "middle" | "top" | "bottom";
export type FontFamily = "sans" | "serif" | "mono";
export type FontWeight = "regular" | "semibold" | "bold";

export interface PathElement extends Style, Placement {
  readonly kind: "path";
  /** Cubic subpaths, or SVG path data in scene coordinates (y-up). */
  readonly d: Path | string;
  /**
   * Kept clear of while unseen: at opacity 0 it paints nothing, but
   * labels placed around the drawing keep off it as if it were drawn.
   * A route still to be drawn on is one, so the names along it are set
   * where the whole route leaves room, and none jumps aside as the line
   * reaches it.
   */
  readonly keepClear?: boolean;
}

export interface TextElement extends Style, Placement {
  readonly kind: "text";
  readonly text: string;
  /** Em size in scene units. The frame is 9 units tall. */
  readonly size?: number;
  readonly font?: FontFamily;
  readonly weight?: FontWeight;
  readonly italic?: boolean;
  readonly align?: HAlign;
  readonly valign?: VAlign;
  /** Wraps lines at this width, in scene units. */
  readonly maxWidth?: number;
  /** Line spacing as a multiple of the size. */
  readonly leading?: number;
  /** A line struck through each line of the text, in its color. */
  readonly strike?: boolean;
  readonly halo?: Halo;
  /**
   * A box of paint behind the whole text, drawn beneath it, that hides
   * the lines and dashes under it where a halo, ringing each letter,
   * leaves them showing between letters: true for the background's
   * color, or a color.
   */
  readonly backing?: Halo;
  /** Sets the text beside a line through `at`; made by labelAlong(). */
  readonly beside?: Beside;
}

/**
 * Where text beside a line goes, as labelAlong() and arrow()'s label
 * give it: the line runs through the text's `at`, square to `normal`,
 * and the text's ink keeps `gap` clear of it, on the side `normal`
 * points to (side 1), the other (-1), or whichever the rest of the
 * node's drawing leaves clearer (0), chosen once all of it is drawn.
 */
export interface Beside {
  /** The line's left normal: a unit vector in the text's parent coordinates. */
  readonly normal: Vec;
  readonly side: 1 | -1 | 0;
  readonly gap: number;
}

/**
 * A band of paint around each letter, drawn beneath the text, so words
 * read over the lines that cross them, as a map's town names read over
 * its rivers and borders: true for the scene's background color, or a
 * color, to match what the text sits on instead.
 */
export type Halo = boolean | string;

export interface MathElement extends Style, Placement {
  readonly kind: "math";
  /**
   * TeX. `\cssId{key}{…}` gives a term a key, so it can be morphed,
   * colored or pointed at on its own.
   */
  readonly tex: string;
  readonly size?: number;
  readonly align?: HAlign;
  readonly valign?: VAlign;
  /** Display style (large operators, stacked limits). On by default. */
  readonly display?: boolean;
  /** Colors for terms keyed with `\cssId`, by key. */
  readonly colors?: Readonly<Record<string, string>>;
  readonly halo?: Halo;
}

/**
 * What a group may clip its children to, in the group's coordinates:
 * a box `[x0, y0, x1, y1]`, a polygon's points, or a closed outline, as
 * a path element (rect, circle, ellipse, blob, polygon; its own `at`, `rotate`
 * and `scale` apply), cubic subpaths or SVG path data.
 */
export type ClipShape =
  | readonly [number, number, number, number]
  | readonly Vec[]
  | PathElement
  | Path
  | string;

export interface GroupElement extends Style, Placement {
  readonly kind: "group";
  readonly children: readonly Element[];
  /** Shows only what of the children lies inside this outline. */
  readonly clip?: ClipShape;
  /**
   * Takes the children apart into a grid, an exploded view: 0 leaves
   * them where they sit, 1 lays each flat in a cell of its own, and in
   * between each is on its way. A number, or `{t, columns?, gap?, at?,
   * order?}`; see `Explode`.
   */
  readonly explode?: number | Explode;
  /**
   * Makes the group a cutaway: a window cut into what is drawn before
   * it, through which its children show, clipped to the window. The
   * window grows from its middle as `open` goes from 0 to 1.
   */
  readonly cutaway?: Cutaway;
}

/** A cutaway's window; see `GroupElement.cutaway`. */
export interface Cutaway {
  /** The outline cut open, in the group's coordinates: a closed shape, points or a box. */
  readonly window: ClipShape;
  /** 0 shut, 1 fully open; 1 by default. */
  readonly open?: number;
  /** The cavity's color, behind the drawing inside, or null for none. */
  readonly ground?: string | null;
  /** The cut edge's color, a dashed line round the window, or null for none. */
  readonly rim?: string | null;
}

/**
 * A picture the session holds, by its asset key, `width` by `height`
 * scene units centered on its origin. Only the Image component makes
 * one, from what `ctx.image` says of a source.
 */
export interface ImageElement extends Placement {
  readonly kind: "image";
  readonly asset: string;
  readonly width: number;
  readonly height: number;
  readonly opacity?: number;
}

/**
 * A grid of colored cells, `width` by `height` scene units centered on
 * its origin: a field sampled to a grid, or an image of values, drawn
 * as one picture rather than a path per cell. `pixels` holds `cols` by
 * `rows` colors as RGBA bytes, row by row from the top. Smooth blends
 * neighboring cells as the picture is enlarged; otherwise each cell is
 * a square of one color. Its colors are its own in every theme.
 */
export interface RasterElement extends Placement {
  readonly kind: "raster";
  readonly cols: number;
  readonly rows: number;
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly smooth?: boolean;
  readonly opacity?: number;
}

export interface UseElement extends Placement {
  readonly kind: "use";
  readonly component: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly opacity?: number;
}

export type Element =
  | PathElement
  | TextElement
  | MathElement
  | GroupElement
  | ImageElement
  | RasterElement
  | UseElement;

/** What `render` may return: one element, a list, or nothing. */
export type Rendered = Element | null | undefined | false | readonly Rendered[];

/** The keys each kind of element has, its paint and placement included. */
const STYLE_KEYS = [
  "color",
  "fill",
  "stroke",
  "width",
  "dash",
  "opacity",
  "cap",
  "join",
  "trueColor",
  "held",
  "scaleWidth",
  "pen",
  "blur",
  "glow",
  "blend",
];
const PLACEMENT_KEYS = ["key", "at", "rotate", "scale", "pivot", "depth"];
export const ELEMENT_KEYS: Readonly<
  Record<Element["kind"], readonly string[]>
> = {
  path: [
    "kind",
    "d",
    ...STYLE_KEYS,
    ...PLACEMENT_KEYS,
    "keepClear",
    "container",
    "spill",
  ],
  text: [
    "kind",
    "text",
    "size",
    "font",
    "weight",
    "italic",
    "align",
    "valign",
    "maxWidth",
    "leading",
    "strike",
    "halo",
    "backing",
    "beside",
    ...STYLE_KEYS,
    ...PLACEMENT_KEYS,
  ],
  math: [
    "kind",
    "tex",
    "size",
    "align",
    "valign",
    "display",
    "colors",
    "halo",
    ...STYLE_KEYS,
    ...PLACEMENT_KEYS,
  ],
  group: [
    "kind",
    "children",
    "clip",
    "explode",
    "cutaway",
    "container",
    "spill",
    ...STYLE_KEYS,
    ...PLACEMENT_KEYS,
  ],
  image: ["kind", "asset", "width", "height", "opacity", ...PLACEMENT_KEYS],
  raster: [
    "kind",
    "cols",
    "rows",
    "pixels",
    "width",
    "height",
    "smooth",
    "opacity",
    ...PLACEMENT_KEYS,
  ],
  use: ["kind", "component", "props", "opacity", ...PLACEMENT_KEYS],
};

/**
 * The keys the library sets on its own drawings, read but not offered
 * to authors as options: `held` (held.ts).
 */
export const LIBRARY_KEYS: ReadonlySet<string> = new Set(["held"]);

/** The keys an element's constructor takes as arguments, not options. */
export const ARGUMENT_KEYS: ReadonlySet<string> = new Set([
  "kind",
  "d",
  "text",
  "tex",
  "children",
  "asset",
  "cols",
  "rows",
  "pixels",
  "component",
  "props",
  "beside",
]);

/**
 * Which constructor made an element, such as "polygon", so a message
 * about it can use the name the author wrote. Kept off the element
 * itself, which stays plain data.
 */
const makers = new WeakMap<object, string>();

export function madeBy<T extends Element>(el: T, maker: string): T {
  makers.set(el, maker);
  making?.push(el);
  return el;
}

/** The elements made while `recordMade` runs, or undefined. */
let making: object[] | undefined;

/**
 * Runs `f`, and gives the elements the drawing functions made while it
 * ran (`path`, `group`, `text` and the rest): what code that draws, and
 * returns no drawing, built. For the frame-cost check, of a hook such
 * as `anchors` that draws a node again to find its points.
 */
export function recordMade<T>(f: () => T): { value: T; made: object[] } {
  const outer = making;
  const made: object[] = [];
  making = made;
  try {
    return { value: f(), made };
  } finally {
    making = outer;
    outer?.push(...made);
  }
}

export function makerOf(el: Element): string | undefined {
  return makers.get(el);
}

/** Flattens a rendered value into elements, dropping empties. */
export function elementsOf(r: Rendered): Element[] {
  if (r === null || r === undefined || r === false) {
    return [];
  }
  if (Array.isArray(r)) {
    return (r as readonly Rendered[]).flatMap(elementsOf);
  }
  return [r as Element];
}
