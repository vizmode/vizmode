/**
 * Marks: the evaluator's output. A frame is a flat list of keyed paths
 * with paint and a transform. A renderer draws them, and a reconciler
 * matches them between frames by key.
 */

import type { RGBA } from "./color.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import { EMPTY_BOX, multiply, transformBox } from "./geometry.ts";
import type { LineCap, LineJoin } from "./element.ts";
import type { Path } from "./path.ts";
import { pathBounds, transformPath } from "./path.ts";
import type { Control, Sound } from "./component.ts";
import type { Value } from "./expr.ts";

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
  readonly opacity: number;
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
  /** Drawn in screen space, ignoring the camera. */
  readonly fixed: boolean;
  /** Painted as given in every theme; see `Style.trueColor`. */
  readonly trueColor?: boolean;
  /**
   * A picture drawn in place of the path, by asset key: it fills the
   * path's box, which is the rectangle the image element was given.
   * Where the picture is not to hand, the path draws in its fill.
   */
  readonly image?: string;
  /**
   * The outlines of the clipping groups the mark sits in, outermost
   * first: only what lies inside every one of them shows.
   */
  readonly clip?: readonly Clip[];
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
 * renderer can make one clip for all of them.
 */
export interface Clip {
  readonly key: string;
  readonly path: Path;
  readonly matrix: Matrix;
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
  /** Present when the user can click the node to change a param. */
  readonly click?: ClickHandle;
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
