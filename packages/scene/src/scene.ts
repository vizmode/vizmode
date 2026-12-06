/**
 * The scene: data, never code. Nodes name a component and give its
 * props. Placement is a set of relations to the frame and to other
 * nodes, never pixel coordinates unless the author insists.
 */

import type { Vec } from "./geometry.ts";

/**
 * A prop value: JSON, or an expression `{"$": "…"}` over params and
 * other nodes' anchors.
 */
export type PropValue = unknown;

/** The nine reference points of a box. */
export type BoxPoint =
  | "center"
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "topLeft"
  | "topRight"
  | "bottomLeft"
  | "bottomRight";

export type Edge = "left" | "right" | "top" | "bottom" | "centerX" | "centerY";

/**
 * One placement relation. A node may have several, one per axis that
 * each one fixes. An axis no relation fixes stays where the component
 * drew it.
 */
export type Place =
  /**
   * Pins a point of the node's box to the same point of the frame,
   * inset by the margin and then moved by the offset, `[dx, dy]`.
   */
  | { readonly at: BoxPoint; readonly margin?: number; readonly offset?: Vec }
  /** Sets the node next to another, with a gap, aligned along the side. */
  | {
      readonly beside: string;
      readonly side?: "right" | "left" | "above" | "below";
      readonly gap?: number;
      readonly align?: "center" | "start" | "end";
    }
  /** Lines one edge up with the same edge of another node. */
  | { readonly align: Edge; readonly with: string; readonly offset?: number }
  /**
   * Pins a point of the node's box to the same point inside another's,
   * inset by the pad and then moved by the offset, `[dx, dy]`.
   */
  | {
      readonly inside: string;
      readonly at?: BoxPoint;
      readonly pad?: number;
      readonly offset?: Vec;
    }
  /** Puts the box's center at a point. The only explicit coordinate. */
  | { readonly center: Vec }
  /**
   * Puts the component's own origin, the 0,0 it draws around, at a
   * point: `[x, y]`, another node's center ("nucleus"), or the center
   * of a part or an anchor of one ("nucleus.pore"), then moves it by
   * the offset.
   */
  | { readonly origin: Vec | string; readonly offset?: Vec }
  /** Scales the node to a width or a height, keeping its proportions. */
  | { readonly width: number }
  | { readonly height: number }
  | { readonly scale: number }
  /** Uses the same scale as another node. */
  | { readonly sameScale: string }
  /**
   * Puts the node's center at an offset from another's center, in that
   * node's units, and scales it with that node, times `scale` (1 by
   * default). A layout node (Row, Column, Grid) sets it for each node it
   * arranges, so the items of a scaled layout scale with it.
   */
  | {
      readonly within: string;
      readonly dx: number;
      readonly dy: number;
      readonly scale?: number;
    };

export interface SceneNode {
  readonly id: string;
  /** The component's name, from the standard library or the session's. */
  readonly use: string;
  readonly props?: Readonly<Record<string, PropValue>>;
  readonly place?: Place | readonly Place[];
  /** Stays put on screen when the camera moves, like a title. */
  readonly fixed?: boolean;
  /** Draw order. Higher draws later. Ties keep the order nodes were added. */
  readonly z?: number;
  /**
   * Marks the node as background texture rather than content, such as
   * specks in soil or a field of stars: the checks do not count what is
   * drawn over it as crossing it, and its drawing may run off the frame.
   * It keeps its place in the draw order, so content added after it, or
   * given a higher z, stays on top and legible.
   */
  readonly backdrop?: boolean;
  readonly opacity?: number;
  /**
   * Tilts the node about the center of its box, in degrees
   * counter-clockwise. Its anchors and parts turn with it, and layout
   * places the box around the turned box.
   */
  readonly rotate?: number;
  /** Lets the user drag the node itself to set a param. */
  readonly drag?: DragDef;
  /** Lets the user turn a 3D drawing by dragging across it. */
  readonly orbit?: OrbitDef;
  /**
   * The id of the node whose shape this one is drawn inside, such as an
   * organelle's cell. It places nothing; the lint warns when the node's
   * drawing leaves that shape, or overlaps another node within it.
   */
  readonly within?: string;
}

/**
 * A node the user can orbit: dragging across it turns the yaw param
 * (degrees, left and right) and the pitch param (up and down); the wheel
 * or a pinch scales the zoom param. The node's props read them.
 */
export interface OrbitDef {
  readonly yaw: string;
  readonly pitch?: string;
  readonly zoom?: string;
}

/**
 * A node the user can drag. Dragging moves the param along its range, and
 * the node goes wherever its props put it for each value: along a curve,
 * a line, an arc. The viewer traces that path and follows the pointer.
 */
export interface DragDef {
  /** A number param, with "min" and "max". */
  readonly param: string;
  /** The point of the node that follows the pointer. Default: center. */
  readonly anchor?: string;
}

export interface ParamDef {
  readonly value: number | boolean;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  /**
   * No longer shows anything: controls are scene nodes (Slider, Toggle).
   * Kept so beats committed before that still read.
   */
  readonly control?: "slider" | "toggle";
  readonly label?: string;
  /**
   * Counts playback time by itself, in seconds from `value`, for ambient
   * motion that outlasts the narration: an orbit that keeps turning, a
   * ring that keeps breathing. The player sets it, so nothing else can:
   * no animate, no control, no drag, no orbit.
   */
  readonly clock?: true;
}

/** Whether a param counts playback time by itself. */
export function isClock(def: ParamDef | undefined): boolean {
  return def?.clock === true;
}

/**
 * Why a clock param cannot be set, and what to do instead, for the
 * errors that refuse to set one.
 */
export function clockRefusal(name: string, what: string): string {
  return `param "${name}" is a clock: it counts playback seconds by itself, so ${what} cannot set it. Give ${what} an ordinary param of its own and combine the two in the expression, such as {"$": "sin(3 * ${name} + phase)"}, where the 3 sets the speed`;
}

export interface CameraDef {
  /** Looks at the box around these nodes, with padding. */
  readonly focus?: string | readonly string[];
  readonly center?: Vec;
  /** 1 shows the whole frame. 2 shows half of it, twice as large. */
  readonly zoom?: number;
  /** Degrees. */
  readonly rotate?: number;
  readonly pad?: number;
}

export interface Scene {
  /** The scene's name. A beat that opens a new scene changes it. */
  readonly name: string;
  readonly nodes: readonly SceneNode[];
  readonly params: Readonly<Record<string, ParamDef>>;
  readonly camera: CameraDef;
  /** The nodes in focus; every other node is dimmed. None: all shown. */
  readonly focus?: readonly string[];
}

export const EMPTY_SCENE: Scene = {
  name: "main",
  nodes: [],
  params: {},
  camera: {},
};

export function placesOf(node: SceneNode): readonly Place[] {
  if (node.place === undefined) {
    return [];
  }
  const place: Place | readonly Place[] = node.place;
  return isPlaceList(place) ? place : [place];
}

function isPlaceList(p: Place | readonly Place[]): p is readonly Place[] {
  return Array.isArray(p);
}

/**
 * The ids of the other nodes a relation refers to. One may point into
 * a node, "nucleus.pore", at a part, an anchor or a keyed element.
 */
export function placeTargets(place: Place): string[] {
  if ("origin" in place) {
    return typeof place.origin === "string" ? [place.origin] : [];
  }
  if ("beside" in place) {
    return [place.beside];
  }
  if ("with" in place) {
    return [place.with];
  }
  if ("inside" in place) {
    return [place.inside];
  }
  if ("sameScale" in place) {
    return [place.sameScale];
  }
  if ("within" in place) {
    return [place.within];
  }
  return [];
}

/**
 * Splits a name that may point into a node, "nucleus.pore", into the
 * node's id and the name within it, which is undefined for the whole
 * node.
 */
export function splitPart(name: string): {
  readonly node: string;
  readonly part: string | undefined;
} {
  const dot = name.indexOf(".");
  return dot < 0
    ? { node: name, part: undefined }
    : { node: name.slice(0, dot), part: name.slice(dot + 1) };
}

/** Ids are names a person would say: letters, digits, `_` and `-`. */
export const ID_PATTERN = /^[A-Za-z_][\w-]*$/;
