/**
 * Marks: the evaluator's output. A frame is a flat list of keyed paths
 * with paint and a transform. A renderer draws them, and a reconciler
 * matches them between frames by key.
 */

import type { RGBA } from "./color.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  IDENTITY,
  multiply,
  placeMatrix,
  transformBox,
  union,
} from "./geometry.ts";
import type { LineCap, LineJoin } from "./element.ts";
import type { Path } from "./path.ts";
import { pathBounds, transformPath } from "./path.ts";
import type { Control, Sound } from "./component.ts";
import type { Value } from "./expr.ts";
import type { Voice } from "./sound.ts";
import type { Citation } from "./scene.ts";
import type { RenderCost } from "./memo.ts";

export interface Mark {
  /** Unique in the frame: the node id, then element keys, joined by "/". */
  readonly key: string;
  readonly node: string;
  /** Geometry in the mark's own coordinates. */
  readonly path: Path;
  /** From the mark's coordinates to scene space. */
  readonly matrix: Matrix;
  readonly fill: RGBA | null;
  readonly stroke: RGBA | null;
  /** Stroke width in scene units, unaffected by `matrix`. */
  readonly width: number;
  readonly dash: readonly number[] | null;
  /**
   * How opaque the mark is, all told: its own opacity times that of
   * every layer it is drawn in.
   */
  readonly opacity: number;
  /**
   * The layers the mark is drawn in, outermost first: what holds its
   * node, the layout that arranges it or the node it is declared
   * within, and then its node. A renderer draws the marks of a layer
   * together as one picture and lays that over what is beneath at the
   * layer's opacity, so a faded figure looks like the figure made
   * fainter, not a stack of see-through parts. Inside its layers, a
   * mark is drawn at its own opacity, `opacity` with theirs taken out
   * (`opacityWithin`).
   */
  readonly layers?: readonly Layer[];
  readonly cap: LineCap;
  readonly join: LineJoin;
  /** For glyphs, the text they render. Morphs match glyphs by it. */
  readonly glyph?: string;
  /** For text and math glyphs, the em size, for the legibility lint. */
  readonly textSize?: number;
  /**
   * A glyph's halo: its outline stroked in a background color, drawn
   * before the text it belongs to. Its key is the glyph's with "~halo"
   * after it. It is part of the text, not a shape of its own, so the
   * lint reads it only to know which text is haloed.
   */
  readonly halo?: true;
  /**
   * A letter's line, from its descent to its ascent in its own
   * coordinates, its halo's with it: the window it rolls through.
   */
  readonly slot?: readonly [number, number];
  /**
   * A letter's place across its line, from the start of its advance to
   * its end, in its own coordinates: with its slot, its line box.
   */
  readonly cell?: readonly [number, number];
  /** Drawn in screen space, ignoring the camera. */
  readonly fixed: boolean;
  /**
   * How far it is from the viewer, for a 3D drawing: the depth of the
   * nearest element at or above it that gives one. Nodes that share a
   * "space" are drawn together by it, farthest first.
   */
  readonly depth?: number;
  /** Painted as given in every theme; see `Style.trueColor`. */
  readonly trueColor?: boolean;
  /**
   * A true color the library drew, held off the ground of the theme it
   * is painted in (held.ts); see `Style.held`.
   */
  readonly held?: boolean;
  /** Kept clear of while unseen; see `PathElement.keepClear`. */
  readonly keepClear?: true;
  /** Holds no text, whatever lies over it; see `Style.container`. */
  readonly container?: false;
  /** Light that spills past the drawing, no part of its box; see `Style.spill`. */
  readonly spill?: true;
  /**
   * Its stroke widens with the node's scale, as its shape does; see
   * `Style.scaleWidth`. Its width is already scaled by the drawing's own
   * transforms.
   */
  readonly scaleWidth?: true;
  /**
   * How much of its width is a pen's, which no scale widens, though a
   * node drawn smaller thins it; see `Style.pen`. It is part of `width`.
   */
  readonly pen?: number;
  /**
   * A picture drawn in place of the path, by asset key: it fills the
   * path's box, which is the rectangle the image element was given.
   * Where the picture is not to hand, the path draws in its fill.
   */
  readonly image?: string;
  /**
   * A grid of colors drawn in place of the path, which is the
   * rectangle it fills; see `RasterElement`. `fill` holds its mean
   * color, for whatever reads one color.
   */
  readonly raster?: RasterData;
  /**
   * The outlines of the clipping groups the mark sits in, outermost
   * first: only what lies inside every one of them shows.
   */
  readonly clip?: readonly Clip[];
  /**
   * The innermost element that placed the mark, from which `up` leads
   * to the others above it; none when nothing in its drawing moved it.
   * `matrix` is its node's placement times theirs, so a morph can turn
   * each of them about its own pivot, as the drawing between the two
   * ends would, and a door on a hinge stays on it.
   */
  readonly joint?: Joint;
  /**
   * A gradient in place of the fill's flat color. `fill` then holds the
   * gradient's mean color, for whatever reads one color, and its alpha
   * against the mean's scales the gradient, so a fill fading in or out
   * fades the gradient with it. Ignored when `fill` is null.
   */
  readonly fillGradient?: MarkGradient;
  /** The same for the stroke, against `stroke`. */
  readonly strokeGradient?: MarkGradient;
  /** Edges softened over about this many scene units. */
  readonly blur?: number;
  /** A halo of the mark's own light reaching about this many scene units. */
  readonly glow?: number;
  /** Light added to what lies beneath, rather than laid over it. */
  readonly blend?: "screen";
  /**
   * Drawn by a cutaway for its window: "window" the cavity it opens,
   * "rim" its cut edge. The drawing inside is seen through it, so a
   * leader to a part inside crosses it by design, and a dive into the
   * cutaway goes through it.
   */
  readonly opening?: "window" | "rim";
  /**
   * Drawn by a magnifier: another node's mark, enlarged in its lens.
   * The lens's own background, open to the leaders of labels on what
   * it shows.
   */
  readonly enlarged?: true;
}

/**
 * A node drawn as one picture at an opacity: on its own, or over
 * everything it holds. A node that holds others is a layer twice over:
 * once over all it holds, and again, inside that, over its own drawing
 * alone, which a focus can dim while it lights what the node holds.
 */
export interface Layer {
  /** The node's id. */
  readonly id: string;
  readonly opacity: number;
}

/**
 * A raster's colors: `cols` by `rows` RGBA bytes, row by row from the
 * top, and whether neighboring cells blend as it is enlarged. Never
 * written to once made, so a renderer can keep what it made of one by
 * identity.
 */
export interface RasterData {
  readonly cols: number;
  readonly rows: number;
  readonly pixels: Uint8Array;
  readonly smooth: boolean;
}

/** A gradient's color at an offset from 0 to 1. */
export interface Stop {
  readonly offset: number;
  readonly color: RGBA;
}

/**
 * A gradient as a mark carries it. Points are in coordinates that
 * `matrix` takes to the mark's own, so the gradient moves with the
 * mark whatever moves it. "along" follows the mark's path by length
 * and needs no points.
 */
export type MarkGradient =
  | {
      readonly kind: "linear";
      readonly from: Vec;
      readonly to: Vec;
      readonly stops: readonly Stop[];
      readonly matrix: Matrix;
    }
  | {
      readonly kind: "radial";
      readonly center: Vec;
      readonly radius: number;
      readonly focus: Vec;
      readonly stops: readonly Stop[];
      readonly matrix: Matrix;
    }
  | { readonly kind: "along"; readonly stops: readonly Stop[] };

/**
 * True when a mark needs more than one flat path to draw: a gradient,
 * a blur, a glow or a blend. Renderers draw these through
 * `effectToSvg`, the same writer for every renderer.
 */
export function hasEffects(m: Mark): boolean {
  return (
    (m.fillGradient !== undefined && m.fill !== null) ||
    (m.strokeGradient !== undefined && m.stroke !== null) ||
    (m.blur !== undefined && m.blur > 0) ||
    (m.glow !== undefined && m.glow > 0) ||
    m.blend !== undefined
  );
}

/**
 * A gradient's color at `t`, mixed in gamma-encoded sRGB with straight
 * alpha, as SVG renderers mix stops, so a sampled gradient matches a
 * drawn one.
 */
export function stopColor(stops: readonly Stop[], t: number): RGBA {
  const first = stops[0]!;
  if (t <= first.offset) {
    return first.color;
  }
  for (let i = 1; i < stops.length; i++) {
    const b = stops[i]!;
    if (t <= b.offset) {
      const a = stops[i - 1]!;
      const span = b.offset - a.offset;
      const k = span <= 0 ? 1 : (t - a.offset) / span;
      return [
        a.color[0] + (b.color[0] - a.color[0]) * k,
        a.color[1] + (b.color[1] - a.color[1]) * k,
        a.color[2] + (b.color[2] - a.color[2]) * k,
        a.color[3] + (b.color[3] - a.color[3]) * k,
      ];
    }
  }
  return stops[stops.length - 1]!.color;
}

/**
 * A gradient's mean color over its offsets, the one color a lint or a
 * fade reads in its place.
 */
export function meanColor(stops: readonly Stop[]): RGBA {
  const sum = [0, 0, 0, 0];
  const n = 16;
  for (let i = 0; i < n; i++) {
    const c = stopColor(stops, (i + 0.5) / n);
    for (let j = 0; j < 4; j++) {
      sum[j]! += c[j]! / n;
    }
  }
  return [sum[0]!, sum[1]!, sum[2]!, sum[3]!];
}

/** What a halo mark's key adds to its glyph's. */
export const HALO_SUFFIX = "~halo";

/** The key of the glyph a halo mark surrounds. */
export function haloOf(key: string): string {
  return key.slice(0, -HALO_SUFFIX.length);
}

/**
 * A group's clip: its outline in the group's coordinates and the matrix
 * from there to scene space, like a mark's own path and matrix. The key
 * is the group's key path, which every mark inside it shares, so a
 * renderer can make one clip for all of them. A clip with no outline
 * encloses nothing, and the marks inside it show nothing.
 */
export interface Clip {
  readonly key: string;
  readonly path: Path;
  readonly matrix: Matrix;
  /** The innermost element that placed the group, as for a mark. */
  readonly joint?: Joint;
}

/**
 * An element's placement, as a mark keeps it for morphs: `at`, `rotate`
 * and `scale` about `pivot`, as the element gave them. `key` is the
 * element's key path, which begins the key of every mark it places (a
 * text's, with a slash, stands for the letters it sets off), so two
 * ends of a morph pair the same elements even where one end leaves an
 * element unplaced.
 */
export interface Joint {
  readonly up: Joint | undefined;
  readonly key: string;
  readonly at: Vec | undefined;
  readonly pivot: Vec | undefined;
  readonly rotate: number | undefined;
  readonly scale: number | Vec | undefined;
}

/** A joint and those above it, outermost first. */
export function jointsOf(j: Joint | undefined): Joint[] {
  const out: Joint[] = [];
  for (let k = j; k !== undefined; k = k.up) {
    out.push(k);
  }
  return out.reverse();
}

/**
 * What a joint and those above it place their marks by: the matrix
 * that takes a mark from its own coordinates to its node's.
 */
export function jointMatrix(j: Joint | undefined): Matrix {
  let m = IDENTITY;
  for (const k of jointsOf(j)) {
    m = multiply(m, placeMatrix(k.at, k.pivot, k.rotate, k.scale));
  }
  return m;
}

/**
 * Moves a mark by a matrix applied after its own, as placing its node,
 * pulsing it or sliding it out of a scene does. Its clips move with it,
 * since they belong to the same drawing. `moved` shares the moved clip
 * between the marks of one group, so they keep one clip object.
 */
export function moveMark(mark: Mark, m: Matrix, moved?: Map<Clip, Clip>): Mark {
  const matrix = multiply(m, mark.matrix);
  if (mark.clip === undefined) {
    return { ...mark, matrix };
  }
  const clip = mark.clip.map((c) => {
    let out = moved?.get(c);
    if (out === undefined) {
      out = { ...c, matrix: multiply(m, c.matrix) };
      moved?.set(c, out);
    }
    return out;
  });
  return { ...mark, matrix, clip };
}

/** A clip's box in scene space. */
export function clipBox(clip: Clip): Box {
  return transformBox(clip.matrix, pathBounds(clip.path));
}

/**
 * What of a box in scene space a mark's clips let show: the box cut to
 * each clip's box, empty when a clip hides it all.
 */
export function clippedBox(box: Box, clip: readonly Clip[] | undefined): Box {
  if (clip === undefined) {
    return box;
  }
  let out = box;
  for (const c of clip) {
    const b = clipBox(c);
    out = {
      x0: Math.max(out.x0, b.x0),
      y0: Math.max(out.y0, b.y0),
      x1: Math.min(out.x1, b.x1),
      y1: Math.min(out.y1, b.y1),
    };
  }
  return out.x0 > out.x1 || out.y0 > out.y1 ? EMPTY_BOX : out;
}

/** The box in scene space of what a mark shows, its clips applied. */
export function markBox(m: Mark): Box {
  return clippedBox(transformBox(m.matrix, pathBounds(m.path)), m.clip);
}

/**
 * A mark's box measured on its path in scene space rather than boxed
 * in its own coordinates and turned: the same for a mark that is only
 * moved and scaled, and tight for one that is turned, whose own box
 * turned stands out past its corners. A part named by its key is read
 * as a point (`@kernel.plumule.top`), and a leaf turned inside its
 * component must give the top of the leaf, not of that larger box.
 */
export function exactMarkBox(m: Mark): Box {
  const [, b, c] = m.matrix;
  if (Math.abs(b) < 1e-12 && Math.abs(c) < 1e-12) {
    return markBox(m);
  }
  return clippedBox(pathBounds(transformPath(m.path, m.matrix)), m.clip);
}

/** Where a node ended up, and the points others may refer to. */
export interface NodeInfo {
  readonly id: string;
  readonly component: string;
  /** The layout box in scene space. */
  readonly box: Box;
  /** Named points in scene space: box points, the component's anchors, TeX terms. */
  readonly anchors: Readonly<Record<string, Vec>>;
  /** Boxes in scene space of TeX terms keyed with `\cssId`. */
  readonly parts: Readonly<Record<string, Box>>;
  /**
   * Its anchors that do not wholly show, and how much of each does, from
   * 0 to 1, as a place behind a globe; see `Component.shown`.
   */
  readonly shown?: Readonly<Record<string, number>>;
  /**
   * Why it does not draw a part now, and when it does, or undefined
   * when it does not say; see `Component.absent`. Asked only when a
   * name reaches for a part, so what the component works out for it is
   * worked out then, not with every frame.
   */
  readonly absent?: (part: string) => string | undefined;
  /**
   * Which parts are keyed elements of its drawing that other nodes name,
   * boxed as drawn; the rest are boxes laid over the drawing, as a Code
   * panel's lines, or TeX terms.
   */
  readonly elements?: readonly string[];
  readonly scale: number;
  readonly fixed: boolean;
  /** Present when the node is a control the user can move. */
  readonly control?: Control;
  /** Present when the node sounds, as a Tone does. */
  readonly sound?: Sound;
  /** Present when the user can drag the node itself to set a param. */
  readonly drag?: DragHandle;
  /** Present when the user can orbit the node's 3D drawing. */
  readonly orbit?: OrbitHandle;
  /**
   * For a layout with named sets of its items, such as a grid's rows:
   * the nodes each stands for, with what layouts among them hold.
   */
  readonly groups?: Readonly<Record<string, readonly string[]>>;
  /**
   * For a holder, a Bundle: the nodes it holds, with what those hold,
   * which a pulse, shake or flash of it takes with it.
   */
  readonly holds?: readonly string[];
  /** Present when the user can click the node to change a param. */
  readonly click?: ClickHandle;
  /** Present when the user can click the node, or its keys, to sound them. */
  readonly play?: PlayHandle;
  /**
   * Where the node leads when clicked: a page, or a file and line in a
   * repository. Opened beside the scene, never in its place.
   */
  readonly link?: string;
  /**
   * Where the node's claim comes from, when it says: its badge then
   * opens the first of its sources that is online (cite.ts).
   */
  readonly cite?: Citation;
}

/**
 * A clickable node's param, resolved: what a click does to it, its
 * value now, and its range.
 */
export interface ClickHandle {
  readonly param: string;
  /**
   * "add" adds `amount` within the range, "set" sets `to`, "toggle"
   * flips a true/false param, and "restart" sets a clock back to 0.
   */
  readonly does: "add" | "set" | "toggle" | "restart";
  readonly amount?: number;
  readonly to?: number | boolean;
  readonly value: number | boolean;
  readonly min?: number;
  readonly max?: number;
  /** What a click does, in a few words. */
  readonly label: string;
}

/**
 * A node the user plays, resolved: each key it can sound, where it is,
 * and the voice they all sound in.
 */
export interface PlayHandle {
  /**
   * In the order they are drawn, so a key drawn over another, as a
   * black key over a white one, comes after it and takes the pointer
   * where they overlap.
   */
  readonly keys: readonly PlayKey[];
  readonly voice: Voice;
}

export interface PlayKey {
  /** The part pressed, "kb.E4" being "E4"; empty for the whole node. */
  readonly part: string;
  /**
   * Its box in scene space. The whole node's is its layout box, which
   * the viewer widens to what the node draws, as for any clicked node.
   */
  readonly box: Box;
  /** Round, as a PitchClock's classes are, rather than square. */
  readonly round: boolean;
  /** What it sounds, at once. */
  readonly freqs: readonly number[];
  /** Its notes as written, "E4" or "C4+E4+G4", for the user and Claude. */
  readonly label: string;
  /** Where it falls in pitch among the keys, for arrow keys to walk. */
  readonly pitch: number;
}

/** A param an orbit turns: its value now, and its range if declared. */
export interface ParamHandle {
  readonly param: string;
  readonly value: number;
  readonly min?: number;
  readonly max?: number;
}

export interface OrbitHandle {
  readonly yaw: ParamHandle;
  readonly pitch?: ParamHandle;
  readonly zoom?: ParamHandle;
}

/** A draggable node's param, resolved: its value now, range and step. */
export interface DragHandle {
  readonly param: string;
  /** The anchor that follows the pointer. */
  readonly anchor: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly label: string;
}

/** The camera, resolved to a center, a zoom and a rotation. */
export interface View {
  readonly center: Vec;
  readonly zoom: number;
  /** Degrees. */
  readonly rotate: number;
}

export type Severity = "error" | "warning";

/**
 * A problem found while evaluating, written for the scene's author:
 * which node, which prop, what is wrong. Never a stack trace.
 */
export interface Issue {
  readonly severity: Severity;
  readonly node?: string;
  readonly prop?: string;
  readonly message: string;
  /**
   * For a warning that measures something: what it is about, named the
   * same in every frame, and how far past the limit it is. A check over
   * many frames reports one warning per node and subject, from the frame
   * where it is worst.
   */
  readonly measure?: { readonly subject: string; readonly excess: number };
}

export interface Frame {
  readonly marks: readonly Mark[];
  readonly nodes: ReadonlyMap<string, NodeInfo>;
  readonly view: View;
  readonly issues: readonly Issue[];
  /**
   * Settles when fonts this frame waited for have loaded. Nodes that
   * waited are absent until then. Undefined when nothing waited.
   */
  readonly pending?: Promise<unknown>;
  /** The params something in the scene read while evaluating. */
  readonly paramsRead: ReadonlySet<string>;
  /** Blended nodes whose props could not interpolate; see `EvaluateOptions.blend`. */
  readonly unblended?: ReadonlySet<string>;
  /** The values derived params took, for the readout; absent when none. */
  readonly derived?: Readonly<Record<string, Value>>;
  /**
   * The nodes each node is drawn from: those its props read or name,
   * and those it is placed against. A layout and its items are not
   * listed as each other's.
   */
  readonly drawnFrom?: ReadonlyMap<string, ReadonlySet<string>>;
  /**
   * What each node's renders cost and the params they read, its own and
   * those of the components its drawing uses, run or kept (`memo.ts`).
   * Only in a frame drawn for the check, not one drawn to show.
   */
  readonly renders?: ReadonlyMap<string, readonly RenderCost[]>;
}

/** Formats an issue as one line: `node "gap": prop "frames": …`. */
export function formatIssue(issue: Issue): string {
  const parts: string[] = [];
  if (issue.node !== undefined) {
    parts.push(`node "${issue.node}"`);
  }
  if (issue.prop !== undefined) {
    parts.push(`prop "${issue.prop}"`);
  }
  parts.push(issue.message);
  return parts.join(": ");
}

/** Whether a mark puts any paint on screen. */
export function shows(m: Mark): boolean {
  return (
    m.opacity > 0.05 &&
    ((m.fill !== null && m.fill[3] > 0) ||
      (m.stroke !== null && m.stroke[3] > 0 && m.width > 0))
  );
}

/**
 * Where each node is drawn: the box of its marks that show, as clipped,
 * which is what the checks hold to the frame's edges and the captions;
 * light that spills past the drawing (`Mark.spill`) is left out.
 * A node's layout box may reach past its ink, as a table's room below
 * its last row does, or fall short of it, as a 3D drawing turned does;
 * a readout of where a node is gives this box, so that the numbers it
 * shows are the ones the checks measure.
 */
export function inkBoxes(
  marks: readonly Mark[],
  keep: (m: Mark) => boolean = () => true,
  bounds: readonly Box[] = marks.map(markBox),
): Map<string, Box> {
  const drawn = new Map<string, Box>();
  marks.forEach((m, i) => {
    if (m.halo !== true && m.spill !== true && shows(m) && keep(m)) {
      drawn.set(m.node, union(drawn.get(m.node) ?? EMPTY_BOX, bounds[i]!));
    }
  });
  return drawn;
}
