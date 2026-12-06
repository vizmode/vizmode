/**
 * Marks: the evaluator's output. A frame is a flat list of keyed paths
 * with paint and a transform. A renderer draws them, and a reconciler
 * matches them between frames by key.
 */

import type { RGBA } from "./color.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import type { LineCap, LineJoin } from "./element.ts";
import type { Path } from "./path.ts";
import type { Control } from "./component.ts";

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
  /** Drawn in screen space, ignoring the camera. */
  readonly fixed: boolean;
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
  /** Present when the user can drag the node itself to set a param. */
  readonly drag?: DragHandle;
  /** Present when the user can orbit the node's 3D drawing. */
  readonly orbit?: OrbitHandle;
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
