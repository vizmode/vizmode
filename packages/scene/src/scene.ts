/**
 * The scene: data, never code. Nodes name a component and give its
 * props. Placement is a set of relations to the frame and to other
 * nodes, never pixel coordinates unless the author insists.
 */

import { dependencies, parse } from "./expr.ts";
import type { Vec } from "./geometry.ts";

/**
 * A prop value: JSON, or an expression `{"$": "…"}` over params and
 * other nodes' anchors.
 */
export type PropValue = unknown;

/**
 * The nine reference points of a box, and its two center lines:
 * "centerX" centers it across, fixing only x, and "centerY" up and
 * down, fixing only y, as an edge fixes only its own axis.
 */
export type BoxPoint =
  | "center"
  | "centerX"
  | "centerY"
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "topLeft"
  | "topRight"
  | "bottomLeft"
  | "bottomRight";

export type Edge = "left" | "right" | "top" | "bottom" | "centerX" | "centerY";

/** A value written as an expression: `{"$": "…"}`. */
export interface Expression {
  readonly $: string;
}

/**
 * One placement relation. A node may have several, one per axis that
 * each one fixes. An axis no relation fixes stays where the component
 * drew it.
 *
 * As a beat writes it, a relation's numbers and points may be
 * expressions (`E`), so a label can follow a point computed from params
 * and anchors. The nodes it names may not: which nodes a node is placed
 * against decides the order nodes are placed in, which is fixed before
 * anything is evaluated. The evaluator resolves the expressions before
 * the layout solves, which sees `Place<never>`, a {@link SolvedPlace}.
 */
export type Place<E = Expression> =
  /**
   * Pins a point of the node's box to the same point of the frame,
   * inset by the margin and then moved by the offset, `[dx, dy]`.
   */
  | {
      readonly at: BoxPoint;
      readonly margin?: number | E;
      readonly offset?: Vec | E;
    }
  /**
   * Sets the node next to another, with a gap, aligned along the side:
   * with that node, or with another or a part of one named by `with`,
   * such as the body of a pan and not its handle. Like every name in a
   * relation, `with` is never an expression.
   */
  | {
      readonly beside: string;
      readonly side?: "right" | "left" | "above" | "below";
      readonly gap?: number | E;
      readonly align?: "center" | "start" | "end";
      readonly with?: string;
    }
  /** Lines one edge up with the same edge of another node. */
  | {
      readonly align: Edge;
      readonly with: string;
      readonly offset?: number | E;
    }
  /**
   * Pins a point of the node's box to the same point inside another's,
   * inset by the pad and then moved by the offset, `[dx, dy]`.
   */
  | {
      readonly inside: string;
      readonly at?: BoxPoint;
      readonly pad?: number | E;
      readonly offset?: Vec | E;
    }
  /** Puts the box's center at a point. The only explicit coordinate. */
  | { readonly center: Vec | E }
  /**
   * Puts the component's own origin, the 0,0 it draws around, at a
   * point: `[x, y]` or one computed, another node's center ("nucleus"),
   * or the center of a part or an anchor of one ("nucleus.pore"), then
   * moves it by the offset.
   */
  | { readonly origin: Vec | string | E; readonly offset?: Vec | E }
  /**
   * Sits or stands the node on another: its own "seat" anchor, or the
   * middle of its box's bottom, on the other's "saddle" anchor, or the
   * middle of its box's top, or on an anchor or part named
   * ("adult.shoulderR"), then moves it by the offset. A rider on its
   * mount, a child on a shoulder, a cup on a table. It follows the other
   * wherever it goes, and the check takes the two as one.
   */
  | { readonly on: string; readonly offset?: Vec | E }
  /**
   * Puts the component's own origin on a path of another node, as far
   * along it as a param says, from 0 at its start to 1 at its end: the
   * path a keyed element draws ("toilet.scrubPath"), the longest a whole
   * node draws, or a list of anchors and parts whose centers are joined
   * by straight lines. The path is read as drawn, so the node stays on
   * it as the other node moves or turns. A closed path goes round again
   * past 1. With "orient", the node turns to face along the path.
   */
  | {
      readonly along: string | readonly string[];
      readonly param: string;
      readonly orient?: boolean;
    }
  /** Scales the node to a width or a height, keeping its proportions. */
  | { readonly width: number | E }
  | { readonly height: number | E }
  | { readonly scale: number | E }
  /** Uses the same scale as another node. */
  | { readonly sameScale: string }
  /**
   * Shrinks the node, never grows it, to lie within the frame clear of
   * its edges and the captions, wherever its other relations put it.
   * Always `true`, never an expression: it says how the node's other
   * relations are solved, and has no value to compute.
   */
  | { readonly fit: true }
  /**
   * Sizes a Row or a Column to the room the frame has for it, as "fit"
   * does, and when there is room to spare, widens its gaps until it
   * fills it, or until each gap has grown by FILL_MAX_GAP: a list of
   * steps spread down the frame under its title.
   */
  | { readonly fill: true }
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

/** A relation with every expression in it resolved, as layout takes it. */
export type SolvedPlace = Place<never>;

/** The relation keys whose values an expression may compute. */
export const COMPUTED_PLACE_KEYS: readonly string[] = [
  "origin",
  "center",
  "offset",
  "gap",
  "margin",
  "pad",
  "width",
  "height",
  "scale",
];

/**
 * Each kind of relation, named by the key that makes a relation one,
 * with every key it takes, in the order the layout tells them apart: a
 * relation with "along" rides a path whatever else it has, and one with
 * both "inside" and "at" is an "inside". The layout passes over any
 * other key a relation has, so a beat is warned of it (beat.ts).
 */
export const RELATION_KINDS: readonly {
  readonly kind: string;
  readonly keys: readonly string[];
}[] = [
  { kind: "along", keys: ["along", "param", "orient"] },
  { kind: "on", keys: ["on", "offset"] },
  { kind: "fit", keys: ["fit"] },
  { kind: "fill", keys: ["fill"] },
  { kind: "inside", keys: ["inside", "at", "pad", "offset"] },
  { kind: "at", keys: ["at", "margin", "offset"] },
  { kind: "beside", keys: ["beside", "side", "gap", "align", "with"] },
  { kind: "align", keys: ["align", "with", "offset"] },
  { kind: "within", keys: ["within", "dx", "dy", "scale"] },
  { kind: "center", keys: ["center"] },
  { kind: "origin", keys: ["origin", "offset"] },
  { kind: "width", keys: ["width"] },
  { kind: "height", keys: ["height"] },
  { kind: "scale", keys: ["scale"] },
  { kind: "sameScale", keys: ["sameScale"] },
];

/** The points of a box a relation's "at" names. */
export const BOX_POINTS: readonly BoxPoint[] = [
  "center",
  "centerX",
  "centerY",
  "top",
  "bottom",
  "left",
  "right",
  "topLeft",
  "topRight",
  "bottomLeft",
  "bottomRight",
];

/**
 * The edges a relation's "at" is read as, across and up: the middle of
 * an axis it names no edge of, as a word that names no point at all.
 */
export function pointEdges(point: string): { x: Edge; y: Edge } {
  return {
    x: /Left|^left$/.test(point)
      ? "left"
      : /Right|^right$/.test(point)
        ? "right"
        : "centerX",
    y: /^top/.test(point)
      ? "top"
      : /^bottom/.test(point)
        ? "bottom"
        : "centerY",
  };
}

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
  /**
   * The name of a 3D world the node draws in with others, such as a
   * Surface and the Points that lie on it. Nodes of one space are drawn
   * together, every mark by its depth, farthest first, so a near part
   * of one covers a far part of another; what has no depth, such as a
   * label, goes on top. The space draws where its last node in the
   * draw order would.
   */
  readonly space?: string;
  /**
   * From 0, hidden, to 1. An expression may compute it, so a node can
   * fade in as a slider crosses a threshold.
   */
  readonly opacity?: number | Expression;
  /**
   * Tilts the node about the center of its box, in degrees
   * counter-clockwise. Its anchors and parts turn with it, and layout
   * places the box around the turned box. An expression may compute
   * it, so an egg can spin as a param carries it along.
   */
  readonly rotate?: number | Expression;
  /** Lets the user drag the node itself to set a param. */
  readonly drag?: DragDef;
  /** Lets the user turn a 3D drawing by dragging across it. */
  readonly orbit?: OrbitDef;
  /** Lets the user click the node to change a param, or to play it. */
  readonly click?: ClickDef;
  /**
   * The id of the node whose shape this one is drawn inside, such as an
   * organelle's cell. It places nothing; the lint warns when the node's
   * drawing leaves that shape, or overlaps another node within it.
   */
  readonly within?: string;
  /**
   * The nodes it is meant to pass over or lie in, by id, as an add's
   * or a set's "overlap" declares them: a bill added inside its hopper
   * or dropped into it, a copy flown onto the one it merges with. The
   * lint says nothing of the two overlapping, from that step until a
   * set gives the node a new place.
   */
  readonly overlap?: readonly string[];
  /**
   * Keyed parts of the node's drawing that a remove took away,
   * "toilet.brush" leaving "brush" here. They are not drawn, but the
   * node keeps its layout box, so nothing placed against it moves.
   */
  readonly hidden?: readonly string[];
  /**
   * The story's sources the node's claim comes from, by id, and how
   * sure it is; see `Citation`. The node wears a small mark saying so.
   */
  readonly cite?: string | readonly string[];
  readonly confidence?: Confidence;
  /**
   * An http or https address the node leads to when clicked in the
   * viewer: a source, a page, a file and line in a repository.
   */
  readonly link?: string;
  /**
   * Draws the node once per version, side by side, each reading the
   * params as its version sets them: a counterfactual, the same pan
   * on low heat and on high, laid out alike and moving together as
   * every other param moves.
   */
  readonly versions?: readonly Version[];
}

/**
 * One drawing of a node with versions. Its name keys its marks and
 * names it as a part, "pan.low"; its params stand in for the scene's
 * while it draws, each a value or an expression read in the scene.
 */
export interface Version {
  readonly name: string;
  /** Written over the version: "low heat". */
  readonly label?: string;
  readonly params?: Readonly<Record<string, PropValue>>;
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

/**
 * A param: one the beat sets, which controls, drags and animations may
 * move, or one derived from others by an expression.
 */
export type ParamDef = ValueParam | DerivedParam;

/**
 * A param computed from other params, `{"$": "max(0, day * (temp -
 * 50))"}`, so a model written once drives everything that reads it.
 * Nothing sets it: it follows the params it reads, whoever moves them.
 * It reads params only, not nodes, because params are known before any
 * node is drawn.
 */
export interface DerivedParam {
  readonly $: string;
}

/** Whether a param is derived from others rather than set. */
export function isDerived(def: ParamDef | undefined): def is DerivedParam {
  return def !== undefined && "$" in def;
}

/** The value a param is set to, or undefined when it is derived or absent. */
export function paramValue(
  def: ParamDef | undefined,
): number | boolean | undefined {
  return def === undefined || isDerived(def) ? undefined : def.value;
}

/**
 * Why a derived param cannot be set, and what to do instead, for the
 * errors that refuse to set one.
 */
export function derivedRefusal(
  name: string,
  def: DerivedParam,
  what: string,
): string {
  let reads: string[] = [];
  try {
    reads = [...dependencies(parse(def.$)).params];
  } catch {
    // Its own error says what is wrong with it; this one need not.
  }
  const which =
    reads.length === 0
      ? "one of the params it reads"
      : reads.length === 1
        ? `"${reads[0]!}", the param it reads,`
        : `one of the params it reads (${reads.map((r) => `"${r}"`).join(", ")})`;
  return `param "${name}" is derived, {"$": ${JSON.stringify(def.$)}}: it follows the params it reads, so ${what} cannot set it. Give ${what} ${which} instead`;
}

/**
 * How sure a claim is: "verified" when checked first-hand, by running
 * the code or reading the record; "reported" when a source says so and
 * it was not checked; "contested" when sources disagree or the evidence
 * is thin.
 */
export type Confidence = "verified" | "reported" | "contested";

export const CONFIDENCES: readonly Confidence[] = [
  "verified",
  "reported",
  "contested",
];

/**
 * Where a claim comes from and how sure it is: the story's sources it
 * cites, by id, and its confidence. A claim checked first-hand may cite
 * nothing.
 */
export interface Citation {
  readonly sources: readonly string[];
  readonly confidence: Confidence;
}

/**
 * A citation as a beat writes it, on a line or a node: "cite" names
 * one source or several, "confidence" says how sure, "reported" when
 * a source is named and nothing is said; undefined when neither is
 * given.
 */
export function citationOf(
  cite: string | readonly string[] | undefined,
  confidence: Confidence | undefined,
): Citation | undefined {
  if (cite === undefined && confidence === undefined) {
    return undefined;
  }
  return {
    sources: cite === undefined ? [] : typeof cite === "string" ? [cite] : cite,
    confidence: confidence ?? "reported",
  };
}

/**
 * A node the user clicks to change a param: "praise" tops up
 * admiration. Exactly one of `add`, `set` and `toggle` says what a
 * click does to an ordinary param. A clock takes none of them: a click
 * restarts it, so it reads the seconds since the click.
 *
 * Or a node the user plays: a click sounds a note. `play` on a
 * Keyboard, a PitchClock or a Staff plays the key, class or note
 * clicked; on any other node it gives the notes, which sound together.
 */
export interface ClickDef {
  readonly param?: string;
  /** Added to a number param, kept within its range. */
  readonly add?: number;
  /** The value a click sets, of the param's type. */
  readonly set?: number | boolean;
  /** Flips a true/false param. */
  readonly toggle?: true;
  /** What a click does, in a few words, for assistive technology. */
  readonly label?: string;
  /**
   * Sounds a note as the node is pressed: `true` for the part pressed,
   * in its component's own voice, or the notes and voice to play.
   */
  readonly play?: true | ClickPlay;
}

/**
 * What a click plays, written as a play step's sound is: the notes
 * (sounding together, as one chord), and the voice. Without notes, the
 * key or note pressed plays, in this voice.
 */
export interface ClickPlay {
  readonly notes?: string | number | readonly (string | number)[];
  readonly wave?: "sine" | "harmonic" | "pluck" | "square";
  readonly partials?: number | readonly number[];
  readonly gain?: number;
  readonly tuning?: "equal" | "just";
  readonly root?: string | number;
}

/**
 * How a number param relaxes by itself: toward `to`, at `rate` units a
 * second of playback, stopping there. Admiration leaks away until the
 * user tops it up.
 */
export interface Relax {
  readonly to: number;
  /** Units a second, above 0. */
  readonly rate: number;
}

export interface ValueParam {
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
   * no animate, no Slider, no drag, no orbit. The user may only restart
   * it, with a Button or a click, so that it reads the time since.
   */
  readonly clock?: true;
  /**
   * How fast a clock counts, in seconds of its own a second: 1 is real
   * time, 0.1 slow motion, 0 a freeze. An animate of "t.rate" changes
   * it, so time slows down on a word, continuously.
   */
  readonly rate?: number;
  /**
   * Drains by itself toward a value, from wherever its declaration, an
   * animate or the user last left it.
   */
  readonly relax?: Relax;
  /**
   * Counts a rate over playback, from `value` (0 unless given): an
   * expression of params, in units a second, such as "speed" or
   * "2 * on". The param is the rate's integral, so when the rate
   * changes, or eases from one speed to another, it keeps its place and
   * only how fast it moves changes: electrons that speed up when a
   * switch closes. It is a clock whose rate is the expression, so
   * nothing sets it.
   */
  readonly integrate?: string;
  /**
   * The story's own measure, such as the hours since an event or a
   * year: the script moves it through the story, only ever upward, so
   * each value it holds names one moment. A control on it moves the
   * story to the moment the param first holds the value asked for,
   * across scenes, rather than setting it: every picture the user can
   * reach is one the story already shows.
   */
  readonly scrub?: true;
}

/**
 * Whether a param scrubs the story: a number that only rises as the
 * story goes on, which a control moves the story by.
 */
export function isScrub(def: ParamDef | undefined): boolean {
  return (
    def !== undefined &&
    !isDerived(def) &&
    def.scrub === true &&
    typeof def.value === "number"
  );
}

/** How fast a param counts, if it is a clock: its rate, 1 by default. */
export function clockRate(def: ParamDef | undefined): number | undefined {
  return isClock(def) && integrandOf(def) === undefined
    ? ((def as ValueParam).rate ?? 1)
    : undefined;
}

/**
 * Whether a param counts playback time by itself: a clock, or a param
 * that integrates a rate, a clock whose rate is an expression.
 */
export function isClock(def: ParamDef | undefined): boolean {
  return (
    def !== undefined &&
    !isDerived(def) &&
    (def.clock === true || typeof def.integrate === "string")
  );
}

/** The rate a param integrates, when it is one that does. */
export function integrandOf(def: ParamDef | undefined): string | undefined {
  return def !== undefined &&
    !isDerived(def) &&
    typeof def.integrate === "string"
    ? def.integrate
    : undefined;
}

/** How a param relaxes, when it is a number param that does. */
export function relaxOf(def: ParamDef | undefined): Relax | undefined {
  return def !== undefined &&
    !isDerived(def) &&
    def.relax !== undefined &&
    typeof def.value === "number"
    ? def.relax
    : undefined;
}

/**
 * Where a relaxing param stands `seconds` after it was left at `value`:
 * moved toward its resting value at its rate, and stopped there.
 */
export function relaxed(value: number, relax: Relax, seconds: number): number {
  const moved = relax.rate * Math.max(0, seconds);
  return value > relax.to
    ? Math.max(relax.to, value - moved)
    : Math.min(relax.to, value + moved);
}

/**
 * Why a clock param cannot be set, and what to do instead, for the
 * errors that refuse to set one.
 */
export function clockRefusal(
  name: string,
  what: string,
  def?: ParamDef,
): string {
  const integrand = integrandOf(def);
  if (integrand !== undefined) {
    return integralRefusal(name, integrand, what);
  }
  const rate =
    what === "animate"
      ? `. To slow it down or freeze it, animate its rate instead: {"animate": "${name}.rate", "to": 0.1}`
      : "";
  return `param "${name}" is a clock: it counts playback seconds by itself, so ${what} cannot set it. Give ${what} an ordinary param of its own and combine the two in the expression, such as {"$": "sin(3 * ${name} + phase)"}, where the 3 sets the speed${rate}`;
}

/**
 * Why a param that integrates a rate cannot be set, and what to do
 * instead: move what the rate reads.
 */
export function integralRefusal(
  name: string,
  rate: string,
  what: string,
): string {
  let reads: string[] = [];
  try {
    reads = [...dependencies(parse(rate)).params];
  } catch {
    // Its own error says what is wrong with it; this one need not.
  }
  const which =
    reads.length === 0
      ? "a param of its own, and read that in the rate"
      : reads.length === 1
        ? `"${reads[0]!}", the param its rate reads`
        : `one of the params its rate reads (${reads.map((r) => `"${r}"`).join(", ")})`;
  return `param "${name}" integrates ${JSON.stringify(rate)} over playback by itself, so ${what} cannot set it. To change how fast it moves, give ${what} ${which}`;
}

/**
 * Why a param that is not a clock cannot be a Button's or a restarting
 * click's, and how to declare one.
 */
export function buttonRefusal(name: string): string {
  return `a press restarts a clock, which then reads the seconds since: declare "${name}" as {"value": 99, "clock": true}, where 99 reads as long ago, so nothing plays before the first press`;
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
  /**
   * The params this scene dropped as it opened, since nothing in it read
   * them (#178): out of its readout, so a long story's params do not
   * pile up, and declared afresh by a beat that names them. Each keeps
   * its value in `params`, so a beat committed before scenes dropped
   * params, which reads one again without declaring it, still draws as
   * it did; reading or declaring one takes it off this list. Absent
   * when none are dropped.
   */
  readonly dropped?: readonly string[];
  readonly camera: CameraDef;
  /** The nodes in focus; every other node is dimmed. None: all shown. */
  readonly focus?: readonly string[];
  /**
   * The scenes before this one, oldest first, each as it ended, so a
   * new scene can carry back a node no longer on screen. Absent before
   * the first scene change.
   */
  readonly past?: readonly PastScene[];
  /**
   * Whether the node "title" is the title a scene's "title" made, which
   * the next scene carries as it is unless that scene gives its own
   * "title", or null. A node an author named "title" carries only when
   * a "carry" names it.
   */
  readonly titled?: true;
  /**
   * Whether the title is still the one carried in unchanged from an
   * earlier scene, for want of a "title" of this scene's own, with no
   * step of this scene having set or removed it. A beat that adds a
   * node "title" then drops it as the beat starts: a story committed
   * before titles carried added its own there, and must still play as
   * it was committed.
   */
  readonly titleCarried?: true;
}

/** A scene that has ended, as it ended. */
export interface PastScene {
  readonly name: string;
  readonly nodes: readonly SceneNode[];
  /**
   * Its params as it ended, which a node called back from it brings
   * back (#226).
   */
  readonly params: Readonly<Record<string, ParamDef>>;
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
  // A beat is JSON, so a name may not be a string; layout says so.
  const named = (v: unknown): string[] => (typeof v === "string" ? [v] : []);
  if ("origin" in place) {
    return named(place.origin);
  }
  if ("on" in place) {
    return named(place.on);
  }
  if ("along" in place) {
    return typeof place.along === "string"
      ? [place.along]
      : Array.isArray(place.along)
        ? place.along.filter((x): x is string => typeof x === "string")
        : [];
  }
  if ("beside" in place) {
    return [...named(place.beside), ...named(place.with)];
  }
  if ("with" in place) {
    return named(place.with);
  }
  if ("inside" in place) {
    return named(place.inside);
  }
  if ("sameScale" in place) {
    return named(place.sameScale);
  }
  if ("within" in place) {
    return named(place.within);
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
