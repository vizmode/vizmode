/**
 * Evaluating a scene: library code plus scene data plus params give a
 * frame of keyed marks.
 *
 * Evaluation is pure and synchronous. The same inputs give the same
 * frame in Node, a browser or a Worker. A node that fails is left out
 * of the frame and reported as an issue; the rest of the scene still
 * evaluates.
 */

import type { AssetTable } from "./catalog.ts";
import { formatColor, lerpColor, parseColor } from "./color.ts";
import type {
  CameraView,
  Component,
  Control,
  ImageTable,
  Ink,
  InkMark,
  Lens,
  Library,
  Peer,
  PlayableKey,
  RenderContext,
  Size,
  Sound,
} from "./component.ts";
import {
  arrangedItems,
  arrangedProp,
  describeIssues,
  heldItems,
  makesSteady,
  niceStep,
  offered,
  z,
} from "./component.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  IDENTITY,
  apply,
  boxHeight,
  boxWidth,
  intersects,
  isEmpty,
  lerp,
  multiply,
  rotate as rotateMatrix,
  scale as scaleMatrix,
  transformBox,
  translate,
  union,
} from "./geometry.ts";
import type { Env, Expr, RefIndex, Value } from "./expr.ts";
import {
  ExprError,
  between,
  dependencies,
  describe,
  evaluate as evalExpr,
  formatNumber,
  isExpression,
  mayGiveText,
  parse,
  valueGivesText,
} from "./expr.ts";
import type { Rendered } from "./element.ts";
import type { FlattenEnv, Flattened } from "./flatten.ts";
import { group, text } from "./draw.ts";
import { refillLoopBudget, withLoopBudget } from "./guard.ts";
import type { RenderCost } from "./memo.ts";
import { measureHook, memoRender, withCosts } from "./memo.ts";
import type { ResolvedChord } from "./sound.ts";
import { SoundError, noteFrequency, resolveChord } from "./sound.ts";
import { RenderError, contextFor, flatten, messageOf } from "./flatten.ts";
import { withSpecies } from "./species.ts";
import { heldIn, isHeld } from "./held.ts";
import { compileIntegrand } from "./integral.ts";
import type { Placed } from "./layout.ts";
import type { LayoutItem } from "./layout.ts";
import {
  FILL_MAX_GAP,
  FIT_INSET,
  isSize,
  sizeScale,
  solveLayout,
} from "./layout.ts";
import {
  CAPTION_ROOM,
  COVER_ALPHA,
  EDGE_ROOM,
  MIN_TEXT_SIZE,
  SAMPLES,
  strokeCovers,
  glyphSamples,
  isStandard,
  lint,
  lintBounds,
  viewBox,
} from "./lint.ts";
import { TITLE } from "./beat.ts";
import { citeMarks } from "./cite.ts";
import type {
  Clip,
  Frame,
  Issue,
  Layer,
  Mark,
  NodeInfo,
  ParamHandle,
  PlayKey,
  View,
} from "./mark.ts";
import { exactMarkBox, markBox, moveMark } from "./mark.ts";
import type { Painted } from "./organic.ts";
import type { Path } from "./path.ts";
import {
  circle as circlePath,
  pathBounds,
  pathLength,
  pointAt,
  polyline as polylinePath,
  rect as rectPath,
  transformPath,
} from "./path.ts";
import type { Region } from "./region.ts";
import {
  clipLinesOf,
  markLines,
  outlinePoints,
  pathRegion,
  regionOf,
} from "./region.ts";
import { edgeToward, middleOf, outlineMarks } from "./outline.ts";
import {
  ambiguousPath,
  computedNamesIn,
  describeNames,
  RING_KEY,
  elementKeysOf,
  elementMarks,
  groundOf,
  inElement,
  isPick,
  marksBox,
  marksWithin,
  nodeNamesIn,
  pickElement,
} from "./parts.ts";
import type {
  CameraDef,
  DerivedParam,
  Expression,
  ParamDef,
  Scene,
  SceneNode,
  SolvedPlace,
  Version,
} from "./scene.ts";
import {
  COMPUTED_PLACE_KEYS,
  buttonRefusal,
  citationOf,
  clockRefusal,
  derivedRefusal,
  integrandOf,
  isClock,
  isDerived,
  paramValue,
  placeTargets,
  placesOf,
  splitPart,
} from "./scene.ts";
import type { Shaper } from "./shape.ts";
import { PendingError } from "./shape.ts";
import type { Searches } from "./steps.ts";
import { InSteps, SearchPending, atOnce } from "./steps.ts";
import { OPAQUE } from "./composite.ts";
import { inDrawOrder } from "./space.ts";
import { suggest, suggestProp } from "./suggest.ts";
import * as libm from "./libm.ts";

export { suggest };

export interface EvaluateOptions {
  /** Param values that override the scene's, such as a dragged slider. */
  readonly params?: Readonly<Record<string, number | boolean>>;
  /** Skips the layout lint, for frames evaluated mid-animation. */
  readonly lint?: boolean;
  /**
   * The smallest text the lint accepts, in scene units on screen, when
   * the story's audience needs larger than anyone does (audience.ts).
   */
  readonly minTextSize?: number;
  /**
   * Nodes caught mid-change: their props are resolved at both ends and
   * interpolated at `t`. A node whose props cannot interpolate (a
   * changed string, say) keeps its new props and is listed in the
   * frame's `unblended`, for the caller to morph its marks instead.
   */
  readonly blend?: ReadonlyMap<string, Blend>;
  /** Nodes caught moving to a new place, pinned along the way. */
  readonly move?: ReadonlyMap<string, Move>;
  /**
   * The scene as it stood before the changes that `blend` and `move`
   * carry, so that steady choices (`RenderContext.steady`) are made at
   * rest on both sides of them and travel between, as for `travel`.
   */
  readonly before?: Scene;
  /** The session's pictures, for Image nodes; see `RenderContext.image`. */
  readonly images?: ImageTable;
  /** The story's assets, by name; see `RenderContext.asset`. */
  readonly assets?: AssetTable;
  /**
   * Params caught on their way from one value to another, as an
   * animate moves them: by name, the value each set out from and the
   * value it lands on, the ends of the leg it is on. Steady choices
   * (`RenderContext.steady`) are made in the picture at rest at each
   * end and travel between them as the params do, so a label moves
   * only as far as the motion carries it, and smoothly.
   */
  readonly travel?: Readonly<Record<string, readonly [number, number]>>;
  /**
   * How the choices made in steps (steps.ts) are made. Absent, they are
   * made at once. Given searches, one not made yet throws a
   * SearchPending out of `evaluateScene`, which settles when it is, for
   * a picture drawn whole then. "none" leaves out a node that needs one
   * not made yet, with the frame pending: for a look at where the rest
   * is that no one sees.
   */
  readonly searches?: Searches | "none";
}

/**
 * A node caught moving to a new place: on its way from where it was to
 * where its placement now puts it. Everything placed against it, and
 * whatever it arranges, follows it along the way.
 */
export interface Move {
  /** The center of its box before the change, in scene space. */
  readonly from: Vec;
  /**
   * Its box before the change, in scene space. Given, a node that also
   * changes size travels by the point of its box that holds still
   * between the two, as a box pinned to the top edge keeps that edge
   * on it while it grows, rather than by its center.
   */
  readonly box?: Box;
  /** Its scale before the change. */
  readonly scale: number;
  /** A layout's size before, in its own units, to grow or shrink from. */
  readonly size?: Size;
  /** How far along it is, from 0 to 1. */
  readonly t: number;
  /**
   * It has no way to go: `from` is where it ends, and it is held there
   * at `t` 0 while the layout that takes it in is still on its way. So
   * its `t` says nothing of how far along a change is.
   */
  readonly pinned?: boolean;
  /** Where its center is now, given where it ends; straight by default. */
  at?(to: Vec): Vec;
}

/**
 * Where the center of a node traveling from box `from` to box `to`
 * stands at `t`, drawn `size` large: on each axis it travels by the
 * point of its box that is the same point of both, the edge it is
 * pinned by or a point between, so that point holds still while the
 * box grows or shrinks about it, and moves by that point straight
 * across when it moves too. A point outside the box is held to its
 * nearer edge. When the size along an axis is the same at both ends,
 * every point of it serves, and it travels by its middle. Drawn at
 * the size a straight blend gives, this is where the center would be
 * anyway; it differs where the size follows props blended, which the
 * center alone did not follow.
 */
export function pivotTravel(
  from: Box,
  to: Box,
  size: readonly [number, number],
  t: number,
): Vec {
  const axis = (a0: number, a1: number, b0: number, b1: number, s: number) => {
    const wa = a1 - a0;
    const wb = b1 - b0;
    const u = Math.abs(wa - wb) < 1e-6 ? 0.5 : clamp01((b0 - a0) / (wa - wb));
    return lerp(a0 + u * wa, b0 + u * wb, t) + (0.5 - u) * s;
  };
  return [
    axis(from.x0, from.x1, to.x0, to.x1, size[0]),
    axis(from.y0, from.y1, to.y0, to.y1, size[1]),
  ];
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export interface Blend {
  /** The node's props before the change. */
  readonly from: Readonly<Record<string, unknown>> | undefined;
  /** The node's rotate before the change, when that changes too. */
  readonly rotate?: number | Expression;
  readonly t: number;
}

const exprCache = new Map<string, Expr | ExprError>();

/** Parses an expression once and remembers the result or the error. */
export function compileExpr(src: string): Expr {
  let e = exprCache.get(src);
  if (e === undefined) {
    try {
      e = parse(src);
    } catch (err) {
      e = err instanceof ExprError ? err : new ExprError(messageOf(err));
    }
    exprCache.set(src, e);
  }
  if (e instanceof ExprError) {
    throw e;
  }
  return e;
}

/**
 * Every expression a node is written with, with the path it sits at:
 * its props, its opacity, and the numbers and points of its relations
 * ("place.origin", or "place[1].offset" in a list of them).
 */
export function nodeExpressions(
  node: SceneNode,
): { path: string; src: string }[] {
  const out = expressionsIn(node.props ?? {}, "");
  (node.versions ?? []).forEach((v, i) =>
    expressionsIn(v.params ?? {}, `versions[${i}].params`, out),
  );
  if (isExpression(node.opacity)) {
    out.push({ path: "opacity", src: node.opacity.$ });
  }
  if (isExpression(node.rotate)) {
    out.push({ path: "rotate", src: node.rotate.$ });
  }
  const list = Array.isArray(node.place);
  placesOf(node).forEach((place, j) => {
    if (typeof place !== "object" || place === null) {
      return;
    }
    for (const [key, v] of Object.entries(place)) {
      if (isExpression(v) && COMPUTED_PLACE_KEYS.includes(key)) {
        out.push({ path: placePath(list, j, key), src: v.$ });
      }
    }
  });
  return out;
}

/**
 * Refuses expressions that would hide the names of nodes. The props a
 * component names other nodes through, Callouts' labels, a Connector's
 * ends, a Row's items, are read before any expression is computed: the
 * names in them decide the order nodes are placed in and which of their
 * parts are measured. A name an expression gives is seen by neither, so
 * its node is not placed first and its part not measured, and the
 * component, finding nothing by that name, would draw nothing without a
 * word. So a list whose items name nodes is written out, its other
 * fields free to be computed, and a name is never computed, while a
 * point in its place may be, as a Dot's "at" may follow @plot.peak.
 */
function computedNames(
  node: SceneNode,
  comp: Component | undefined,
  defs: Readonly<Record<string, ParamDef>>,
  params: Readonly<Record<string, Value>>,
): Issue[] {
  if (comp === undefined) {
    return [];
  }
  // A derived param may give text on a branch its inputs do not take
  // now, so its formula is read rather than its value.
  const reading = new Set<string>();
  const paramGivesText = (name: string, key: string | undefined): boolean => {
    const def = defs[name];
    if (def === undefined || !isDerived(def)) {
      return valueGivesText(params[name], key);
    }
    if (reading.has(name)) {
      return false;
    }
    reading.add(name);
    try {
      return mayGiveText(compileExpr(def.$), paramGivesText, key);
    } catch {
      return false;
    } finally {
      reading.delete(name);
    }
  };
  const paths = [
    ...(comp.nodeProps ?? []),
    ...(comp.arranges === undefined ? [] : [comp.arranges]),
  ];
  const out: Issue[] = [];
  const seen = new Set<string>();
  for (const path of paths) {
    for (const { prop, src, rest } of computedNamesIn(node.props ?? {}, path)) {
      if (seen.has(prop)) {
        continue;
      }
      // A list computed whole names nodes only where its items' names
      // go, so a list of Dots whose points are computed is fine.
      const key = rest.length === 0 ? undefined : rest[rest.length - 1];
      let named: boolean;
      try {
        named = mayGiveText(compileExpr(src), paramGivesText, key);
      } catch {
        // A bad expression is reported where expressions are checked.
        continue;
      }
      if (!named) {
        continue;
      }
      seen.add(prop);
      if (rest.length === 0) {
        out.push({
          severity: "error",
          node: node.id,
          prop,
          message: `is computed and may give the name of a node, but ${node.use} reads the nodes it names before anything is computed, to place them first and measure their parts, so a computed name would draw nothing. Write it out; to change it, set it at a word`,
        });
        continue;
      }
      const at = rest.filter((k) => k !== "*").join(".");
      const show = takesShow(comp, path, rest);
      out.push({
        severity: "error",
        node: node.id,
        prop,
        message: `is computed, but it holds names of nodes${at === "" ? "" : ` (its items' "${at}")`}, which ${node.use} reads before anything is computed, to place those nodes first and measure their parts, so the names in a computed one would draw nothing. Write it out as a list; what in it names no node may still be computed${show ? `, and an item given "show": {"$": "…"} appears only while that holds, laid out with the rest` : ""}`,
      });
    }
  }
  return out;
}

/**
 * A magnifier's marks with the enlargement set in after its face: the
 * marks other nodes draw inside the circle it enlarges, scaled about
 * that circle's middle into the lens and cut to the lens. Text is left
 * out, since letters blown up read as a second label, as are other
 * magnifiers and nodes drawn on the screen rather than in the scene.
 */
function magnified(
  id: string,
  lens: Lens,
  own: readonly Mark[],
  nodes: readonly SceneNode[],
  nodeMarks: ReadonlyMap<string, readonly Mark[]>,
  lenses: ReadonlyMap<string, Lens>,
  byId: ReadonlyMap<string, SceneNode>,
): Mark[] {
  if (
    !(lens.zoom > 0 && lens.radius > 0) ||
    ![...lens.from, ...lens.to].every(Number.isFinite)
  ) {
    return [...own];
  }
  const reach = lens.radius / lens.zoom;
  const seen: Box = {
    x0: lens.from[0] - reach,
    y0: lens.from[1] - reach,
    x1: lens.from[0] + reach,
    y1: lens.from[1] + reach,
  };
  const m = multiply(
    translate(lens.to[0], lens.to[1]),
    multiply(scaleMatrix(lens.zoom), translate(-lens.from[0], -lens.from[1])),
  );
  const clip: Clip = {
    key: `${id}/lens`,
    path: circlePath(lens.to[0], lens.to[1], lens.radius),
    matrix: IDENTITY,
  };
  const shown = lens.nodes ?? nodes.map((n) => n.id);
  const copies: Mark[] = [];
  for (const other of shown) {
    if (other === id || lenses.has(other) || byId.get(other)?.fixed === true) {
      continue;
    }
    const moved = new Map<Clip, Clip>();
    for (const mark of nodeMarks.get(other) ?? []) {
      if (
        mark.glyph !== undefined ||
        mark.halo === true ||
        mark.fixed ||
        !intersects(markBox(mark), seen)
      ) {
        continue;
      }
      const at = moveMark(mark, m, moved);
      copies.push({
        ...at,
        key: `${id}/view/${mark.key}`,
        node: id,
        enlarged: true,
        width: mark.width * lens.zoom,
        clip: [...(at.clip ?? []), clip],
        ...(mark.blur === undefined ? {} : { blur: mark.blur * lens.zoom }),
        ...(mark.glow === undefined ? {} : { glow: mark.glow * lens.zoom }),
      });
    }
  }
  const face = own.findLastIndex((mk) => mk.key.startsWith(`${id}/face`));
  return [...own.slice(0, face + 1), ...copies, ...own.slice(face + 1)];
}

/**
 * Whether the items a computed prop holds take "show", so the message
 * refusing it can point there: Callouts' labels and Notes' notes do.
 */
function takesShow(
  comp: Component,
  path: string,
  rest: readonly string[],
): boolean {
  const steps = path.split(".");
  let schema: unknown = comp.props;
  for (const step of steps.slice(0, steps.length - rest.length)) {
    schema = unwrapSchema(schema);
    if (step === "*") {
      schema = schema instanceof z.ZodArray ? schema.element : undefined;
    } else {
      schema =
        schema instanceof z.ZodObject
          ? (schema.shape as Record<string, unknown>)[step]
          : undefined;
    }
  }
  schema = unwrapSchema(schema);
  if (schema instanceof z.ZodArray) {
    schema = unwrapSchema(schema.element);
  }
  return schema instanceof z.ZodObject && "show" in schema.shape;
}

function unwrapSchema(s: unknown): unknown {
  while (
    s instanceof z.ZodOptional ||
    s instanceof z.ZodDefault ||
    s instanceof z.ZodNullable
  ) {
    s = s.unwrap();
  }
  return s;
}

/** Where a relation's value sits, as an issue names it. */
function placePath(list: boolean, j: number, key: string): string {
  return list ? `place[${j}].${key}` : `place.${key}`;
}

/** Every expression in a prop value, with the prop path it sits at. */
export function expressionsIn(
  value: unknown,
  path: string,
  out: { path: string; src: string }[] = [],
): { path: string; src: string }[] {
  if (isExpression(value)) {
    out.push({ path, src: value.$ });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => expressionsIn(v, `${path}[${i}]`, out));
  } else if (typeof value === "object" && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      expressionsIn(v, path === "" ? k : `${path}.${k}`, out);
    }
  }
  return out;
}

/**
 * Evaluates a scene into a frame.
 *
 * A component may read `ctx.zoom`, how magnified its node is on screen,
 * to draw finer detail when close. The magnification depends on the
 * layout, since a camera that focuses on nodes zooms to fit their
 * boxes and a node scaled to a width takes its scale from its box, and
 * the layout depends on what the components drew. So the frame is laid
 * out once with a provisional zoom, the camera's own or 1, and if any
 * component read it, drawn again with each such node's magnification
 * as that first layout measured it.
 *
 * It is one pass more, not a search for a fixed point. Detail that
 * switches on at a threshold can change a box enough to move the
 * camera back across that threshold, and iterating would then flip
 * between the two pictures or stop wherever an iteration limit fell.
 * One measured pass always ends, and its result depends only on the
 * scene. It is exact when the component's box does not change with its
 * detail, which fixed `bounds` guarantee; otherwise the camera frames
 * the second pass's boxes, a little off from the zoom the component was
 * told. Scenes that never read the zoom evaluate once, as before.
 *
 * `ctx.placement()`, where the node itself landed, is measured the same
 * way, for a drawing that depends on where it is, as a planet's lit
 * side faces its sun wherever its orbit has carried it. It is exact
 * when the component's box does not depend on what it reads, which
 * fixed `bounds` guarantee.
 */
export function evaluateScene(
  scene: Scene,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions = {},
): Frame {
  const steady = steadyFor(scene, library, shaper, options);
  const keep =
    steady !== undefined && "keep" in steady ? steady.keep : undefined;
  const frame = evaluateWith(scene, library, shaper, options, steady, keep);
  if (
    steady !== undefined &&
    "made" in steady &&
    keep !== undefined &&
    frame.pending === undefined
  ) {
    keepChoices(library, keep, steady.made);
  }
  return frame;
}

/**
 * `evaluateScene`, with the steady choices made or kept as given.
 * `search` names the picture for the searches it makes in steps, so
 * that one drawn again finds what it has searched for; without it they
 * are made at once.
 */
function evaluateWith(
  scene: Scene,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions,
  steady: Steady | undefined,
  search: string | undefined,
): Frame {
  const first = evaluatePass(
    scene,
    library,
    shaper,
    options,
    undefined,
    steady,
    search,
  );
  if (options.searches !== undefined && first.frame.pending !== undefined) {
    // Measured of a drawing not whole yet, what follows would be
    // searched for in a picture no one will see.
    return first.frame;
  }
  // What the camera frames, measured: a node laid out in the view drawn
  // first is drawn again only where that view leaves its drawing out.
  const view: CameraView = {
    box: viewBox(first.frame.view),
    zoom: first.frame.view.zoom,
  };
  const reviewed = [...first.viewers].some((id) => {
    const holds = first.holds.get(id);
    return holds === undefined || holds.some((fits) => !fits(view));
  });
  if (first.zoomed.size === 0 && first.placements.size === 0 && !reviewed) {
    return first.frame;
  }
  const zooms = new Map<string, number>();
  for (const id of first.zoomed) {
    const info = first.frame.nodes.get(id);
    if (info !== undefined) {
      zooms.set(
        id,
        info.fixed ? info.scale : first.frame.view.zoom * info.scale,
      );
    }
  }
  const second = evaluatePass(
    scene,
    library,
    shaper,
    options,
    { zooms, placements: first.placements, view },
    steady,
    search,
  );
  return {
    ...second.frame,
    paramsRead: new Set([
      ...first.frame.paramsRead,
      ...second.frame.paramsRead,
    ]),
  };
}

/**
 * What a first pass measured for the second: each node's magnification,
 * for the nodes that asked, where they were placed, and what the camera
 * shows.
 */
interface Measured {
  readonly zooms: ReadonlyMap<string, number>;
  readonly placements: ReadonlyMap<string, Matrix>;
  readonly view: CameraView;
}

/**
 * The steady choices of one evaluation (`RenderContext.steady`), by
 * node and key: kept from the picture at rest, or made in it. Made,
 * the marks of `later`, the same picture a moment on, tell what the
 * clocks move, when there are clocks, and `keep` is the key they are
 * kept under once the picture is drawn, when it is the one shown. Kept
 * while params travel or nodes change, they are the choices where those
 * land, with `from`, those where they set out, and `t`, how far along
 * the way they are for a node's choices; `waits` is what the picture
 * at rest still waits for, when it does, such as a font, and then the
 * choices are not all made.
 */
type Steady =
  | {
      readonly kept: ReadonlyMap<string, unknown>;
      readonly waits?: Promise<unknown>;
      readonly from?: ReadonlyMap<string, unknown>;
      readonly t?: (node: SceneNode) => number;
    }
  | {
      readonly made: Map<string, unknown>;
      readonly later?: ReadonlyMap<string, Mark>;
      readonly keep?: string;
    };

/**
 * How long after the still picture the clocks are read again to see
 * what they move: an odd span, so that little a clock turns comes back
 * to where it was.
 */
const LATER = 0.7071;

/** Steady choices kept for scenes drawn again, by library. */
const stills = new WeakMap<
  Library,
  Map<string, ReadonlyMap<string, unknown>>
>();

/** How many scenes' steady choices a library keeps. */
const STILLS_KEPT = 32;

/**
 * The steady choices for a scene drawn with `options`. With clocks,
 * they are made in the picture with every clock at its starting
 * reading, leaving out what the clocks move, so that they depend on
 * everything but the clocks. With params on their way somewhere
 * (`EvaluateOptions.travel`), they are made at rest at both ends of the
 * way, to travel between. With neither, the picture is at rest as it
 * is, as each value a slider is dragged through is: the choices are
 * made in it and kept for the next picture of the same scene and
 * params, as a scene held still draws many, so a costly one, a search
 * for where labels run clear, is made once. Caught mid-change, nodes
 * blending or moving, they are made at rest before the change and after
 * it, and travel between, so the change's frames make them once, not
 * each afresh. None for a scene with no component that makes them.
 */
function steadyFor(
  scene: Scene,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions,
): Steady | undefined {
  if (!scene.nodes.some((n) => makesSteady(library.get(n.use), n.props))) {
    return undefined;
  }
  const clocks = Object.keys(scene.params).filter((name) =>
    isClock(scene.params[name]),
  );
  const travel = travelling(scene, options);
  // How far along each node changing is, or that it is pinned where it
  // ends. A player passes both tables in every frame, empty once its
  // changes are done.
  const changing = new Map<string, number | "pinned">([
    ...[...(options.blend ?? [])].map(([id, b]) => [id, b.t] as const),
    ...[...(options.move ?? [])].map(
      ([id, m]) => [id, m.pinned === true ? "pinned" : m.t] as const,
    ),
  ]);
  if (clocks.length === 0 && travel.length === 0 && changing.size === 0) {
    const key = restKey(scene, options, Object.entries(options.params ?? {}));
    const hit = stills.get(library)?.get(key);
    return hit === undefined ? { made: new Map(), keep: key } : { kept: hit };
  }
  const others = Object.entries(options.params ?? {}).filter(
    ([name]) => !clocks.includes(name) && !travel.some(([t]) => t === name),
  );
  const at = (side: Scene, end: 0 | 1): RestChoices =>
    restChoices(side, library, shaper, options, clocks, [
      ...others,
      ...travel.map(([name, a, b]): [string, number] => [
        name,
        end === 0 ? a : b,
      ]),
    ]);
  const { made: kept, waits } = at(scene, 1);
  const before = changing.size === 0 ? scene : (options.before ?? scene);
  if (travel.length === 0 && before === scene) {
    return { kept, ...(waits === undefined ? {} : { waits }) };
  }
  const carried = progress(scene, options, travel);
  const from = at(before, 0);
  const waiting = waits ?? from.waits;
  return {
    kept,
    from: from.made,
    ...(waiting === undefined ? {} : { waits: waiting }),
    t: (node) =>
      changing.size === 0 || travel.length > 0
        ? carried
        : changeOf(node, changing),
  };
}

/**
 * How far along the changes a node's choices follow are: its own, and
 * those of the nodes its props name, as Callouts name the figure they
 * stand around, whose labels then keep with it as it moves; where it
 * names none that is changing, all of them. The mean, of several. One
 * pinned where it ends counts for nothing beside others, and alone, as
 * there already.
 */
function changeOf(
  node: SceneNode,
  changing: ReadonlyMap<string, number | "pinned">,
): number {
  const named = new Set([node.id]);
  const read = (v: unknown): void => {
    if (typeof v === "string") {
      named.add(v.split(".")[0]!);
    } else if (typeof v === "object" && v !== null) {
      Object.values(v).forEach(read);
    }
  };
  read(node.props);
  const own = [...changing].flatMap(([id, t]) => (named.has(id) ? [t] : []));
  const ts = (own.length > 0 ? own : [...changing.values()]).filter(
    (t) => t !== "pinned",
  );
  return ts.length === 0 ? 1 : ts.reduce((sum, t) => sum + t, 0) / ts.length;
}

/**
 * What the steady choices of a scene at rest with `params` are kept
 * under. The values given hold over the scene's own, which a param
 * caught mid-animate holds at where it has got, so they stand in their
 * place: every frame of one animation keys the same, and where it lands
 * keys as the scene at rest there does.
 */
function restKey(
  scene: Scene,
  options: EvaluateOptions,
  params: readonly (readonly [string, number | boolean])[],
): string {
  const given = new Map(params);
  const holds = (name: string) => {
    const def = scene.params[name];
    return given.has(name) && def !== undefined && !isDerived(def);
  };
  return JSON.stringify([
    {
      ...scene,
      params: Object.fromEntries(
        Object.entries(scene.params).map(([name, def]) => [
          name,
          holds(name) ? { ...def, value: given.get(name) } : def,
        ]),
      ),
    },
    params.filter(([name]) => !holds(name)),
    options.images ?? {},
    options.assets ?? {},
  ]);
}

/**
 * The params of `options.travel` that are on their way: plain number
 * params of the scene, not clocks nor derived, each with the value it
 * set out from and the one it lands on.
 */
function travelling(
  scene: Scene,
  options: EvaluateOptions,
): [string, number, number][] {
  return Object.entries(options.travel ?? {}).flatMap(([name, [a, b]]) => {
    const def = scene.params[name];
    return def === undefined ||
      isClock(def) ||
      isDerived(def) ||
      typeof def.value !== "number" ||
      !Number.isFinite(a) ||
      !Number.isFinite(b)
      ? []
      : [[name, a, b] as [string, number, number]];
  });
}

/**
 * How far travelling params have got, from 0 where they set out to 1
 * where they land: the mean of each one's own share of its way, read
 * from its value now, so a picture of the same values is the same
 * picture however it was reached. 1 when none moves, as a gesture out
 * and home sets out from and lands on one value.
 */
function progress(
  scene: Scene,
  options: EvaluateOptions,
  travel: readonly (readonly [string, number, number])[],
): number {
  const shares = travel.flatMap(([name, a, b]) => {
    if (Math.abs(b - a) < 1e-9) {
      return [];
    }
    const now = options.params?.[name] ?? paramValue(scene.params[name]);
    return typeof now === "number"
      ? [Math.min(1, Math.max(0, (now - a) / (b - a)))]
      : [];
  });
  return shares.length === 0
    ? 1
    : shares.reduce((sum, v) => sum + v, 0) / shares.length;
}

/**
 * The steady choices made in the picture at rest with `params`, every
 * clock at its starting reading and, a moment on, telling what the
 * clocks move. Drawn once for each state of the scene and its params,
 * and kept, so a scene at rest while a clock runs, travelling between
 * the same two values, or caught between the same two states, draws
 * them once.
 */
function restChoices(
  scene: Scene,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions,
  clocks: readonly string[],
  params: readonly (readonly [string, number | boolean])[],
): RestChoices {
  const key = restKey(scene, options, params);
  const hit = stills.get(library)?.get(key);
  if (hit !== undefined) {
    return { made: hit };
  }
  const { travel: _, blend: _b, move: _m, before: _s, ...rest } = options;
  const at = (shift: number): EvaluateOptions => {
    const values: Record<string, number | boolean> = Object.fromEntries(params);
    for (const name of clocks) {
      const def = scene.params[name];
      if (def === undefined) {
        // A clock the change brings in, not there before it.
        continue;
      }
      const start = isDerived(def) ? 0 : def.value;
      values[name] = (typeof start === "number" ? start : 0) + shift;
    }
    return { ...rest, params: values, lint: false };
  };
  const later =
    clocks.length === 0
      ? undefined
      : evaluateWith(
          scene,
          library,
          shaper,
          at(LATER),
          undefined,
          `later ${key}`,
        );
  const made = new Map<string, unknown>();
  const still = evaluateWith(
    scene,
    library,
    shaper,
    later?.pending === undefined || rest.searches === undefined
      ? at(0)
      : { ...at(0), searches: "none" },
    {
      made,
      ...(later === undefined
        ? {}
        : { later: new Map(later.marks.map((m) => [m.key, m])) }),
    },
    key,
  );
  const waits = later?.pending ?? still.pending;
  if (waits !== undefined) {
    return { made, waits };
  }
  keepChoices(library, key, made);
  return { made };
}

/** The choices made in a picture at rest, and what it waits for, if it does. */
interface RestChoices {
  readonly made: ReadonlyMap<string, unknown>;
  readonly waits?: Promise<unknown>;
}

/** Keeps a picture's steady choices for the next picture with its key. */
function keepChoices(
  library: Library,
  key: string,
  made: ReadonlyMap<string, unknown>,
): void {
  let kept = stills.get(library);
  if (kept === undefined) {
    kept = new Map();
    stills.set(library, kept);
  }
  if (kept.size >= STILLS_KEPT) {
    kept.delete(kept.keys().next().value!);
  }
  kept.set(key, made);
}

/** Whether a mark of the still picture stands elsewhere, or is gone, later. */
function movesBy(later: ReadonlyMap<string, Mark>, m: Mark): boolean {
  const then = later.get(m.key);
  if (then === undefined || then.opacity !== m.opacity) {
    return true;
  }
  const a = markBox(m);
  const b = markBox(then);
  const E = 1e-6;
  return (
    Math.abs(a.x0 - b.x0) > E ||
    Math.abs(a.y0 - b.y0) > E ||
    Math.abs(a.x1 - b.x1) > E ||
    Math.abs(a.y1 - b.y1) > E
  );
}

/**
 * One evaluation, with `measured` giving the magnification each node's
 * components see, or the provisional one for a node it leaves out, and
 * where each node that asks was placed. Returns the frame, the nodes
 * whose components read the zoom, and where the nodes whose components
 * asked for their placement were placed.
 */
function evaluatePass(
  scene: Scene,
  library: Library,
  shaper: Shaper,
  options: EvaluateOptions,
  measured: Measured | undefined,
  steady: Steady | undefined,
  search: string | undefined,
): {
  frame: Frame;
  zoomed: ReadonlySet<string>;
  placements: ReadonlyMap<string, Matrix>;
  /** The nodes that read the view a framing camera has yet to measure. */
  viewers: ReadonlySet<string>;
  /** What each of those told of whether its drawing holds in another view. */
  holds: ReadonlyMap<string, readonly ((view: CameraView) => boolean)[]>;
} {
  const zooms = measured?.zooms;
  const zoomed = new Set<string>();
  // What the camera shows: known now for a camera set by its center and
  // zoom; for one that frames nodes, measured by a first pass.
  const framed = scene.camera.focus !== undefined;
  const viewers = new Set<string>();
  const holds = new Map<string, ((view: CameraView) => boolean)[]>();
  const located = new Set<string>();
  const placements = new Map<string, Matrix>();
  const provisional =
    typeof scene.camera.zoom === "number" &&
    scene.camera.zoom > 0 &&
    Number.isFinite(scene.camera.zoom)
      ? scene.camera.zoom
      : 1;
  const issues: Issue[] = [];
  const pending: Promise<unknown>[] = [];
  const params: Record<string, Value> = {};
  for (const [name, def] of Object.entries(scene.params)) {
    if (!isDerived(def)) {
      params[name] = options.params?.[name] ?? def.value;
    }
  }
  const derived = deriveParams(scene.params, params, issues);
  checkIntegrals(scene.params, params, derived.failed, issues);

  const byId = new Map<string, SceneNode>();
  for (const node of scene.nodes) {
    byId.set(node.id, node);
  }

  // Which nodes each node reads through its props, and which it is placed by.
  const reads = new Map<string, Set<string>>();
  const placedBy = new Map<string, Set<string>>();
  // The nodes each node names through its node props, a Connector's ends.
  const names = new Map<string, Set<string>>();
  // What each node is drawn from: what it reads, and what its own
  // relations place it against, before layouts and their items are
  // linked both ways.
  const drawnFrom = new Map<string, ReadonlySet<string>>();
  const broken = new Set<string>();
  // Names inside other nodes that each node refers to, "nucleus.pore",
  // and the names wanted inside each node, so that a keyed element is
  // measured only when something names it.
  const refs = new Map<string, NameRef[]>();
  const wanted = new Map<string, Set<string>>();
  const want = (from: string, ref: NameRef) => {
    const { node, part } = splitPart(ref.name);
    if (part === undefined) {
      return;
    }
    refs.get(from)!.push(ref);
    let names = wanted.get(node);
    if (names === undefined) {
      names = new Set();
      wanted.set(node, names);
    }
    names.add(part);
  };
  for (const node of scene.nodes) {
    refs.set(node.id, []);
  }
  // Names read inside a layout's items, @mem[pc].label: which items
  // those are is known once layouts are, below.
  const itemReads: { layout: string; part: string }[] = [];
  for (const node of scene.nodes) {
    const r = new Set<string>();
    for (const { path, src } of nodeExpressions(node)) {
      try {
        const deps = dependencies(compileExpr(src));
        for (const p of deps.params) {
          if (derived.failed.has(p)) {
            issues.push({
              severity: "error",
              node: node.id,
              prop: path,
              message: `reads param "${p}", which could not be derived; see its own error`,
            });
            broken.add(node.id);
          } else if (!(p in params)) {
            issues.push({
              severity: "error",
              node: node.id,
              prop: path,
              message: `reads unknown param "${p}"${suggest(p, Object.keys(params))}`,
            });
            broken.add(node.id);
          }
        }
        for (const name of deps.itemNames) {
          const { node: layout, part } = splitPart(name);
          if (part !== undefined && layout !== node.id) {
            itemReads.push({ layout, part });
          }
        }
        for (const n of deps.nodes) {
          if (!byId.has(n)) {
            issues.push({
              severity: "error",
              node: node.id,
              prop: path,
              message: `reads @${n}, but there is no node "${n}"${suggest(n, [...byId.keys()])}`,
            });
            broken.add(node.id);
          } else if (n === node.id) {
            issues.push({
              severity: "error",
              node: node.id,
              prop: path,
              message: "reads its own anchors, which depend on its props",
            });
            broken.add(node.id);
          } else {
            r.add(n);
          }
        }
        for (const name of deps.names) {
          const base = splitPart(name).node;
          if (byId.has(base) && base !== node.id) {
            want(node.id, { name, how: "reads", prop: path });
          }
        }
      } catch (err) {
        issues.push({
          severity: "error",
          node: node.id,
          prop: path,
          message: exprMessage(src, err),
        });
        broken.add(node.id);
      }
    }
    // Props that name other nodes, such as a Connector's ends.
    const nodeProps = library.get(node.use)?.nodeProps ?? [];
    for (const issue of computedNames(
      node,
      library.get(node.use),
      scene.params,
      params,
    )) {
      issues.push(issue);
      broken.add(node.id);
    }
    for (const { prop, value } of nodeProps.flatMap((path) =>
      nodeNamesIn(node.props ?? {}, path),
    )) {
      // "code.l12" names a part of node code.
      const named = splitPart(value).node;
      if (!byId.has(named)) {
        issues.push({
          severity: "error",
          node: node.id,
          prop,
          message: `names node "${named}", but there is no such node${suggest(named, [...byId.keys()])}`,
        });
        broken.add(node.id);
      } else if (named === node.id) {
        issues.push({
          severity: "error",
          node: node.id,
          prop,
          message: "names the node itself",
        });
        broken.add(node.id);
      } else {
        r.add(named);
        let mine = names.get(node.id);
        if (mine === undefined) {
          mine = new Set();
          names.set(node.id, mine);
        }
        mine.add(named);
        want(node.id, { name: value, how: "names", prop });
      }
    }
    reads.set(node.id, r);
    const p = new Set<string>();
    for (const place of placesOf(node)) {
      for (const t of placeTargets(place)) {
        // "eq.lr" names a TeX term of node eq.
        const base = splitPart(t).node;
        const named = splitPart(t).part;
        if (named !== undefined && isPick(named)) {
          issues.push({
            severity: "error",
            node: node.id,
            message: `is placed relative to "${t}", but a "*" picks a part only in a name a node's props give, such as a Callouts label's "to" or a Connector's end; place it against one part by its name, such as "${base}.${named.replace("*", "0")}"`,
          });
          broken.add(node.id);
          continue;
        }
        if (!byId.has(base)) {
          issues.push({
            severity: "error",
            node: node.id,
            message: `is placed relative to "${t}", but there is no such node${suggest(base, [...byId.keys()])}`,
          });
          broken.add(node.id);
        } else if (base === node.id && base !== t) {
          issues.push({
            severity: "error",
            node: node.id,
            message: `is placed relative to "${t}", which is part of the node itself`,
          });
          broken.add(node.id);
        } else if (base !== t || "along" in place || "on" in place) {
          // A part's box is known only once its node is placed, so a
          // node placed against a part comes in a later layer, as does
          // one that rides a path, which is known only once drawn, and
          // one sat on another, on the anchor the other has for it.
          r.add(base);
          if (base !== t) {
            want(node.id, { name: t, how: "place" });
          }
        } else {
          p.add(t);
        }
      }
    }
    placedBy.set(node.id, p);
    drawnFrom.set(node.id, new Set([...r, ...p]));
    // A container only shapes the lint, so naming a wrong one breaks
    // nothing drawn, but it is still a mistake to report.
    if (node.within !== undefined && !byId.has(node.within)) {
      issues.push({
        severity: "error",
        node: node.id,
        message: `is declared "within" "${node.within}", but there is no such node${suggest(node.within, [...byId.keys()])}; name the node whose shape it sits inside, or set "within" to null`,
      });
    } else if (node.within === node.id) {
      issues.push({
        severity: "error",
        node: node.id,
        message: `is declared "within" itself; name the node whose shape it sits inside`,
      });
    } else if (node.within !== undefined) {
      const holder = byId.get(node.within)!;
      const holds = library.get(holder.use)?.holds;
      if (holds !== undefined) {
        issues.push({
          severity: "error",
          node: node.id,
          message: `is declared "within" "${holder.id}", a ${holder.use}, which draws no shape to sit inside; to hold "${node.id}" in it, list "${node.id}" in its "${holds}" instead`,
        });
      }
    }
    if (!library.has(node.use)) {
      issues.push({
        severity: "error",
        node: node.id,
        message: `uses unknown component "${node.use}"${suggest(node.use, offered(library))}`,
      });
      broken.add(node.id);
    }
  }

  // Layouts (Row, Column, Grid) and the nodes they arrange are placed
  // together: each is placed by the other, so they share a layer.
  const arranged = new Map<string, string[]>();
  const arrangedBy = new Map<string, string>();
  for (const node of scene.nodes) {
    const comp = library.get(node.use);
    const prop = comp === undefined ? undefined : arrangedProp(comp);
    const list = arrangedItems(comp, node.props);
    if (prop === undefined || list === undefined) {
      continue;
    }
    const ok: string[] = [];
    for (const item of list) {
      if (typeof item !== "string") {
        continue;
      }
      const target = byId.get(item);
      const message =
        target === undefined
          ? `arranges "${item}", but there is no such node${suggest(item, [...byId.keys()])}`
          : item === node.id
            ? "arranges itself"
            : ok.includes(item)
              ? `lists "${item}" twice`
              : arrangedBy.has(item)
                ? `arranges "${item}", which "${arrangedBy.get(item)}" already arranges; a node belongs to one layout`
                : undefined;
      if (message !== undefined) {
        issues.push({ severity: "error", node: node.id, prop, message });
        broken.add(node.id);
        continue;
      }
      // An item may take a size, which the layout arranges it at, but
      // not a position, which the layout gives it.
      const own = placesOf(target!);
      const sized = own.filter(isSize);
      if (sized.length < own.length || sized.length > 1) {
        issues.push({
          severity: "error",
          node: item,
          message: `is arranged by "${node.id}", so it takes no "place" of its own but one size, {"scale": n}, {"width": n} or {"height": n}, which "${node.id}" makes room for; place "${node.id}" instead, or take "${item}" out of its ${prop}`,
        });
        broken.add(item);
        continue;
      }
      ok.push(item);
      arrangedBy.set(item, node.id);
      placedBy.get(item)!.add(node.id);
      placedBy.get(node.id)!.add(item);
    }
    arranged.set(node.id, ok);
  }
  // Holders (a Bundle) and the nodes they hold, as one layer each. The
  // holder reads what it holds, through its node props, so it is placed
  // after them; what it holds keeps its own places.
  const held = new Map<string, string[]>();
  const heldBy = new Map<string, string>();
  for (const node of scene.nodes) {
    const comp = library.get(node.use);
    const list = heldItems(comp, node.props);
    if (comp?.holds === undefined) {
      continue;
    }
    const refuse = (message: string, prop?: string): void => {
      issues.push({
        severity: "error",
        node: node.id,
        ...(prop === undefined ? {} : { prop }),
        message,
      });
      broken.add(node.id);
    };
    const what = `a ${node.use} holds the nodes in its "${comp.holds}" where their own places put them and draws nothing of its own`;
    if (node.place !== undefined) {
      refuse(
        `takes no "place": ${what}, so there is nothing of it to place; place the nodes it holds, or place others against it`,
      );
    }
    if (node.rotate !== undefined) {
      refuse(`takes no "rotate": ${what}; rotate the nodes it holds instead`);
    }
    if (node.z !== undefined) {
      refuse(
        `takes no "z": ${what}, and they draw together where the first of them does; give the nodes it holds a "z" instead`,
      );
    }
    const layout = arrangedBy.get(node.id);
    if (layout !== undefined) {
      refuse(
        `is arranged by "${layout}", but ${what}, so a layout has nothing of it to move; put the nodes it holds in the layout, or put "${layout}" in the ${node.use}`,
      );
    }
    const ok: string[] = [];
    for (const item of list ?? []) {
      // A name that is no node, or the holder itself, is reported as
      // any node prop naming it is.
      if (!byId.has(item) || item === node.id) {
        continue;
      }
      const other = heldBy.get(item);
      const by = arrangedBy.get(item);
      const message = ok.includes(item)
        ? `lists "${item}" twice`
        : other !== undefined
          ? `holds "${item}", which "${other}" holds already; a node belongs to one ${node.use}, so take it out of one of them, or put "${node.id}" in "${other}" to hold both`
          : by !== undefined
            ? `holds "${item}", which "${by}" arranges, and a layout's items go with it; hold "${by}" instead`
            : undefined;
      if (message !== undefined) {
        refuse(message, comp.holds);
        continue;
      }
      ok.push(item);
      heldBy.set(item, node.id);
    }
    held.set(node.id, ok);
  }
  // Layouts and holders with what each holds, for a focus on one.
  const holding = new Map<string, readonly string[]>([...arranged, ...held]);
  // A name read in whichever item an index picks is measured in every
  // item, since the index may move. It is not required of each, as a
  // name read directly is: an item the index never reaches need not
  // have it, and reading it where it is missing says so then.
  for (const { layout, part } of itemReads) {
    for (const item of arranged.get(layout) ?? []) {
      let names = wanted.get(item);
      if (names === undefined) {
        names = new Set();
        wanted.set(item, names);
      }
      names.add(part);
    }
  }
  // A drag's anchor may be a keyed element of the node's own drawing,
  // as anywhere else a point of it is named: measured, so it is one.
  for (const node of scene.nodes) {
    const anchor = node.drag?.anchor;
    if (anchor !== undefined) {
      let names = wanted.get(node.id);
      if (names === undefined) {
        names = new Set();
        wanted.set(node.id, names);
      }
      names.add(anchor);
    }
  }

  // A node that keeps clear of its neighbors comes after every node
  // that does not depend on it. That orders it only: a neighbor that
  // fails leaves it to draw without that neighbor, rather than failing
  // as a node it reads would make it. Two such nodes cannot each come
  // after the other. Of a component that declares `ownKind`, two sets
  // of Callouts, the later in the scene comes after the earlier and
  // keeps clear of it, as a label keeps clear of those listed before
  // it in its own set: which gives way depends on the scene alone,
  // never on the order the nodes happened to be drawn in. Others, two
  // Bubbles, see neither.
  const after = new Map(reads);
  const neighborsOf = new Map<string, string[]>();
  const keepsClear = (n: SceneNode) => library.get(n.use)?.neighbors === true;
  for (const [at, node] of scene.nodes.entries()) {
    if (!keepsClear(node)) {
      continue;
    }
    const dependents = dependentsOf(node.id, scene.nodes, reads, placedBy);
    // A holder draws nothing to keep clear of.
    const others = scene.nodes
      .filter(
        (n, k) =>
          n.id !== node.id &&
          !held.has(n.id) &&
          (!keepsClear(n) ||
            (k < at &&
              n.use === node.use &&
              library.get(node.use)?.ownKind === true)),
      )
      .map((n) => n.id)
      .filter((id) => !dependents.has(id));
    neighborsOf.set(node.id, others);
    after.set(node.id, new Set([...reads.get(node.id)!, ...others]));
  }
  // Waiting for a neighbor only orders the nodes, so a wait that would
  // close a loop through another node that keeps clear is dropped: a
  // caption placed against each of two sets of Callouts, each set
  // waiting for the other's caption. The two then do not see those.
  for (const [id, others] of neighborsOf) {
    const waiting = dependingOn(id, after, placedBy);
    if (others.some((o) => waiting.has(o))) {
      const kept = others.filter((o) => !waiting.has(o));
      neighborsOf.set(id, kept);
      after.set(id, new Set([...reads.get(id)!, ...kept]));
    }
  }
  // A node that shares with its peers, as Connectors spread along a
  // side they share, comes after every node its peers name, unless that
  // one waits for it: a node placed at a peer's middle.
  const peersOf = new Map<string, Peer[]>();
  for (const node of scene.nodes) {
    const mine = names.get(node.id);
    if (library.get(node.use)?.peers !== true || mine === undefined) {
      continue;
    }
    const peers = scene.nodes.filter(
      (n) =>
        n.id !== node.id &&
        n.use === node.use &&
        [...(names.get(n.id) ?? [])].some((m) => mine.has(m)),
    );
    peersOf.set(
      node.id,
      peers.map((n) => ({ id: n.id, props: n.props ?? {} })),
    );
    const waiting = dependingOn(node.id, after, placedBy);
    const theirs = peers
      .flatMap((n) => [...(names.get(n.id) ?? [])])
      .filter((m) => m !== node.id && !waiting.has(m));
    if (theirs.length > 0) {
      after.set(node.id, new Set([...after.get(node.id)!, ...theirs]));
    }
  }
  const layers = layer(scene.nodes, after, placedBy, issues, broken);

  // Params are read through a proxy that records which ones were read,
  // directly by expressions or inside components through ctx.params.
  // Reading a derived param reads what it is derived from, so that an
  // animation of those is known to move the picture.
  const read = new Set<string>();
  const tracked = new Proxy(params, {
    get(target, key) {
      if (typeof key === "string" && key in target) {
        read.add(key);
        for (const source of derived.sources.get(key) ?? []) {
          read.add(source);
        }
      }
      return target[key as string];
    },
  });
  // Named sets of a layout's items, such as a grid's rows: each is a
  // part of the layout that stands for those nodes.
  const groups = new Map<string, Record<string, string[]>>();
  for (const [id, members] of arranged) {
    const node = byId.get(id)!;
    const comp = library.get(node.use)!;
    const named = comp.itemGroups?.(node.props);
    const listed = arrangedItems(comp, node.props);
    if (named === undefined || !Array.isArray(listed)) {
      continue;
    }
    const own: Record<string, string[]> = {};
    for (const [name, indices] of Object.entries(named)) {
      own[name] = indices
        .map((i) => listed[i])
        .filter(
          (m): m is string => typeof m === "string" && members.includes(m),
        )
        .flatMap((m) => [m, ...membersOf(m, arranged)]);
    }
    groups.set(id, own);
  }
  // A focus dims everything else; a layout or a holder in focus brings
  // what it holds, and what those hold in turn, and so does a set a layout
  // names ("table.row2"); a part in focus ("nucleus.nucleolus") keeps
  // only its own marks of its node lit.
  const focused =
    scene.focus === undefined
      ? null
      : new Set(
          scene.focus.flatMap((name) => {
            const { node, part } = splitPart(name);
            if (part === undefined) {
              return [node, ...membersOf(node, holding)];
            }
            return groups.get(node)?.[part] ?? [];
          }),
        );
  // A set of items a layout names lights what the layout draws for it
  // too, as a tier's band, where it draws anything.
  const focusedParts = new Map<string, string[]>();
  // Nodes with a label a focus lights, since it lights what it names.
  const labeled = new Set<string>();
  // The marks a focus dims, and by how much, for the lint.
  const dimmed = new Map<Mark, number>();
  // Each drawn mark's own opacity, before its node's and a focus's, and
  // what the focus dims it by, for drawing nodes as layers.
  const bare = new Map<Mark, { opacity: number; dim: number }>();
  for (const name of scene.focus ?? []) {
    const { node, part } = splitPart(name);
    if (part !== undefined) {
      focusedParts.set(node, [...(focusedParts.get(node) ?? []), part]);
    }
  }
  const optional = (id: string, part: string): boolean =>
    groups.get(id)?.[part] !== undefined;
  const infos = new Map<string, NodeInfo>();
  // Whether a focus lights all that a label's name draws, so the label
  // too: a node, or a part, a point or a set of one already drawn.
  const inFocus = (name: string): boolean => {
    const { node, part } = splitPart(name);
    if (focused === null || focused.has(node)) {
      return true;
    }
    const marks = nodeMarks.get(node) ?? [];
    const info = infos.get(node);
    let named: readonly Mark[] = marks;
    if (part !== undefined) {
      const set = groups.get(node)?.[part];
      if (
        focusedParts.get(node)?.includes(part) === true ||
        (set !== undefined &&
          set.length > 0 &&
          set.every((item) => focused.has(item)))
      ) {
        return true;
      }
      const found =
        info === undefined ? [] : partMarks(node, part, info, marks);
      named = typeof found === "string" ? [] : found;
    }
    return named.length > 0 && named.every((m) => bare.get(m)?.dim === 1);
  };
  const env: FlattenEnv & { fixed: boolean } = {
    library,
    shaper,
    params: tracked,
    paramDefs: scene.params,
    nodes: infos,
    fixed: false,
    ...(options.images === undefined ? {} : { images: options.images }),
    ...(options.assets === undefined ? {} : { assets: options.assets }),
  };
  const unblended = new Set<string>();
  // What each node's renders cost, while the frame is checked.
  const renders = new Map<string, RenderCost[]>();
  const placed = new Map<string, Placed>();
  // The scene's title, which nodes sized to their room keep under.
  const title = byId.get(TITLE)?.fixed === true ? TITLE : undefined;
  const nodeMarks = new Map<string, Mark[]>();
  const badges = new Map<string, Mark[]>();
  const painted = new Map<string, Painted | undefined>();
  const shapeOf = (name: string): Painted | undefined => {
    if (!painted.has(name)) {
      painted.set(name, paintedBy(name, infos, nodeMarks));
    }
    return painted.get(name);
  };
  // A node's ink is kept once it is placed; asked for before, there is
  // none yet, and none is kept.
  const inks = new Map<string, Ink>();
  // What each picking name, "helix.r*", picked when its node was placed.
  const picked = new Map<string, string>();
  const inkOf = (name: string): Ink | undefined => {
    let ink = inks.get(name);
    if (ink === undefined) {
      ink = inkBy(
        picked.get(name) ?? name,
        infos,
        nodeMarks,
        steady !== undefined && "made" in steady ? steady.later : undefined,
      );
      if (ink !== undefined) {
        inks.set(name, ink);
      }
    }
    return ink;
  };
  // What expressions read: params, and nodes placed in earlier layers.
  const exprEnv: Env = {
    param: (name) => tracked[name],
    ref: (id, path, at) => readRef(id, path, at, infos, arranged, library),
    edge: (id, path, toward) => edgePoint(id, path, toward, infos, inkOf),
  };
  // Each node's relations with their expressions resolved, and its
  // opacity, as the layer it is in finds them.
  const solved = new Map<string, readonly SolvedPlace[]>();
  const opacities = new Map<string, number>();
  // What each magnifier shows, filled in when it is placed, after the
  // nodes it shows.
  const lenses = new Map<string, Lens>();

  for (const ids of layers) {
    const items: { id: string; box: Box; size?: Box; origin: Vec }[] = [];
    // How each node of the layer turns, about the center of its box.
    const turns = new Map<string, Matrix>();
    // Where nodes riding a path of another node are on it.
    const alongs = new Map<string, Along>();
    // Layouts of this layer. Each draws once the nodes it arranges are
    // drawn and arranged, since it may draw around them, as a Group
    // draws its frame.
    const layouts = new Map<string, Deferred>();
    const within = new Map<string, SolvedPlace[]>();
    const drawn = new Map<string, Drawn>();
    // The components already warned of a name both an anchor and a
    // keyed element, so each is told once.
    const warnedNames = new Set<string>();
    const fail = (id: string, err: unknown): void => {
      if (err instanceof SearchPending) {
        // Nothing more is drawn until it settles: the search reads the
        // drawing as it stands now, as it would have, made at once.
        throw err;
      }
      if (err instanceof PendingError) {
        pending.push(err.ready);
        return;
      }
      issues.push({
        severity: "error",
        node: id,
        ...(err instanceof RenderError && err.prop !== undefined
          ? { prop: err.prop }
          : {}),
        message: err instanceof ExprError ? err.message : messageOf(err),
      });
    };
    // Renders a node and measures it for the layer's solve. A layout
    // passes the box its arrangement gives, which neither turns nor
    // depends on what it drew.
    const draw = (
      id: string,
      d: Deferred,
      ctx: RenderContext,
      layoutBox?: Box,
    ): void => {
      const { node, comp, props } = d;
      // For a node drawn as versions: each version's anchors, named
      // under the version, "knee.ext.distal"; its parts come with its
      // drawing.
      let named: VersionNames | undefined;
      const drawing = () => {
        if (d.versions === undefined) {
          return flatten(id, renderNode(node, comp, props, ctx, d.env), d.env);
        }
        const made = flattenVersions(
          id,
          node,
          comp,
          d.versions,
          options.minTextSize ?? MIN_TEXT_SIZE,
        );
        named = made.named;
        return made.flat;
      };
      // What the node's renders and its component's hooks cost, for
      // the check (`Frame.renders`).
      const costs: RenderCost[] | undefined =
        options.lint === false ? undefined : [];
      const tell =
        costs === undefined
          ? undefined
          : (c: RenderCost): void => {
              costs.push(c);
            };
      let flat: Flattened;
      if (tell === undefined) {
        flat = drawing();
      } else {
        flat = withCosts(tell, drawing);
        renders.set(id, costs!);
      }
      /** Runs a hook of the node's component, its cost told with the node's. */
      const hooked = <T>(hook: string, f: () => T): T =>
        tell === undefined
          ? f()
          : withCosts(tell, () => measureHook(node.use, hook, f));
      // Parts a remove took away are not drawn, but the box keeps them,
      // so nothing placed against the node moves when one goes.
      const hidden = node.hidden ?? [];
      const marks =
        hidden.length === 0
          ? flat.marks
          : flat.marks.filter(
              (m) => !hidden.some((name) => inElement(m, name)),
            );
      let anchors: Record<string, Vec> = { ...named?.anchors };
      if (comp.anchors !== undefined && d.versions === undefined) {
        anchors = hooked("anchors", () => anchorsOf(node, comp, props, ctx));
      }
      if (options.lint !== false && !isStandard(node.use, library)) {
        sharedNames(
          id,
          node.use,
          d.versions === undefined ? anchors : (named?.own ?? {}),
          d.versions?.[0]?.version.name,
          flat.marks,
          warnedNames,
          issues,
        );
      }
      // Anchors that do not wholly show, as a place behind a globe.
      let shown: Record<string, number> | undefined = named?.shown;
      if (comp.shown !== undefined && d.versions === undefined) {
        refillLoopBudget();
        const partly = Object.entries(
          hooked("shown", () => comp.shown?.(props, ctx) ?? {}),
        ).filter(([, v]) => v < 1);
        if (partly.length > 0) {
          shown = Object.fromEntries(
            partly.map(([k, v]) => [k, Math.max(0, v)]),
          );
        }
      }
      // Why a part is not drawn is asked only when a name reaches for
      // one: a plant works it out by drawing itself at every stage.
      let absent: ((part: string) => string | undefined) | undefined;
      if (comp.absent !== undefined && d.versions === undefined) {
        let named: Readonly<Record<string, string>> | undefined;
        absent = (part) => {
          if (named === undefined) {
            try {
              named = withLoopBudget(() =>
                hooked("absent", () => comp.absent?.(props, ctx) ?? {}),
              );
            } catch (err) {
              // The component's fault, said as its own; the name that
              // asked is then judged as any other, drawn or not.
              named = {};
              issues.push({
                severity: "error",
                node: id,
                message: `${node.use} threw working out which of its parts it does not draw now (its absent hook), asked because a name reaches into "${id}": ${messageOf(err)}`,
              });
            }
          }
          return Object.hasOwn(named, part) ? named[part] : undefined;
        };
      }
      let control: Control | undefined;
      if (comp.control !== undefined) {
        try {
          refillLoopBudget();
          control = hooked("control", () => comp.control?.(props, ctx));
        } catch (err) {
          if (err instanceof RenderError) {
            throw err;
          }
          throw new RenderError(
            `${node.use} threw describing its control: ${messageOf(err)}`,
          );
        }
        // Slider and Toggle refuse a clock themselves, before their
        // other checks; this catches a session's own control too. A
        // button only restarts its clock, which is what a clock allows,
        // but not a param that integrates a rate, which never restarts.
        if (
          control !== undefined &&
          (control.kind !== "button" ||
            integrandOf(scene.params[control.param]) !== undefined) &&
          isClock(scene.params[control.param])
        ) {
          throw new RenderError(
            clockRefusal(
              control.param,
              `a ${node.use}`,
              scene.params[control.param],
            ),
            "param",
          );
        }
        if (
          control?.kind === "button" &&
          !isClock(scene.params[control.param])
        ) {
          throw new RenderError(buttonRefusal(control.param), "param");
        }
      }
      let sound: Sound | undefined;
      if (comp.sound !== undefined) {
        try {
          refillLoopBudget();
          sound = hooked("sound", () => comp.sound?.(props, ctx));
        } catch (err) {
          if (err instanceof RenderError) {
            throw err;
          }
          throw new RenderError(
            `${node.use} threw describing its sound: ${messageOf(err)}`,
          );
        }
      }
      // A node played key by key names its keys as its parts.
      let keys: readonly PlayableKey[] | undefined;
      if (node.click?.play !== undefined && comp.keys !== undefined) {
        refillLoopBudget();
        keys = hooked("keys", () => comp.keys?.(props, ctx));
      }
      // The node's own link wins over one its component makes, as a
      // Code panel's to the file it shows.
      let link = node.link;
      if (link === undefined && comp.link !== undefined) {
        refillLoopBudget();
        link = hooked("link", () => comp.link?.(props, ctx));
      }
      // A layout's box is the one its arrangement gives; a node drawn
      // as versions is boxed by its versions' layout boxes side by side.
      const laid =
        layoutBox === undefined && d.versions === undefined
          ? hooked("bounds", () =>
              layoutBoxOf(node.use, comp, props, ctx, flat.box),
            )
          : undefined;
      const box = layoutBox ?? laid?.box ?? flat.box;
      if (
        laid?.declared === true &&
        options.lint !== false &&
        !isStandard(node.use, library)
      ) {
        lintBounds(id, marks, laid.box, issues);
      }
      let lens: Lens | undefined;
      if (comp.lens !== undefined && d.versions === undefined) {
        refillLoopBudget();
        lens = hooked("lens", () => comp.lens?.(props, ctx));
      }
      const labels =
        focused === null || comp.labels === undefined
          ? undefined
          : hooked("labels", () => comp.labels?.(props));
      let parts: Record<string, Box> = flat.parts;
      if (comp.parts !== undefined && d.versions === undefined) {
        refillLoopBudget();
        parts = { ...parts };
        for (const [name, b] of Object.entries(
          hooked("parts", () => comp.parts?.(props, ctx) ?? {}),
        )) {
          parts[name] = { x0: b[0], y0: b[1], x1: b[2], y1: b[3] };
        }
      }
      drawn.set(id, {
        marks,
        box,
        parts,
        anchors,
        ...(shown === undefined ? {} : { shown }),
        ...(absent === undefined ? {} : { absent }),
        ...(control === undefined ? {} : { control }),
        ...(sound === undefined ? {} : { sound }),
        ...(link === undefined ? {} : { link }),
        ...(keys === undefined ? {} : { keys }),
        ...(labels === undefined ? {} : { labels }),
      });
      if (lens !== undefined) {
        lenses.set(id, lens);
      }
      if (options.lint !== false) {
        issues.push(...d.warned.values());
      }
      const own = isEmpty(box) ? { x0: 0, y0: 0, x1: 0, y1: 0 } : box;
      // A set swings a node round from where it was turned, computed
      // or written, to where it is turned now.
      const now = resolveRotate(node.rotate, exprEnv);
      const was =
        d.blend?.rotate === undefined
          ? now
          : resolveRotate(d.blend.rotate, exprEnv);
      const angle = was + (now - was) * (d.blend?.t ?? 1);
      if (angle !== 0 && comp.arranges !== undefined) {
        issues.push({
          severity: "warning",
          node: id,
          message: `rotate turns a node's own drawing, but the nodes a ${node.use} arranges are drawn by themselves, so nothing turns; rotate each of them instead`,
        });
      }
      // A turned node is laid out by the box around its turned box,
      // and its origin moves as the box turns about its center. One
      // riding a path and facing along it turns about its origin, the
      // point on the path, so it stays there as it turns.
      const facing = alongs.get(id)?.angle;
      const turn =
        layoutBox !== undefined
          ? IDENTITY
          : facing !== undefined
            ? rotateMatrix(((angle + facing) * Math.PI) / 180)
            : angle === 0
              ? IDENTITY
              : turnAbout(own, angle);
      turns.set(id, turn);
      // A node sat on another is placed by its seat, as one placed by
      // its origin is by its 0,0.
      const seat = placesOf(node).some((p) => "on" in p)
        ? (anchors.seat ?? [(own.x0 + own.x1) / 2, own.y0])
        : ([0, 0] as Vec);
      items.push({
        id,
        box: transformBox(turn, own),
        ...(turn === IDENTITY ? {} : { size: own }),
        origin: apply(turn, seat[0], seat[1]),
      });
    };
    for (const id of ids) {
      const node = byId.get(id)!;
      if (broken.has(id)) {
        continue;
      }
      const failed = [...reads.get(id)!, ...placedBy.get(id)!].find(
        (d) => !infos.has(d) && !ids.includes(d),
      );
      if (failed !== undefined) {
        issues.push({
          severity: "error",
          node: id,
          message: `depends on "${failed}", which failed to evaluate`,
        });
        continue;
      }
      const missing = refs
        .get(id)!
        .map((ref) => unresolved(ref, infos, nodeMarks))
        .find((issue) => issue !== undefined);
      if (missing !== undefined) {
        issues.push({ severity: "error", node: id, ...missing });
        continue;
      }
      const riding = placesOf(node).filter((p) => "along" in p);
      if (riding.length > 0) {
        const at =
          riding.length > 1
            ? `a node rides one path; it has ${riding.length} "along" relations`
            : resolveAlong(riding[0]!, tracked, infos, nodeMarks);
        if (typeof at === "string") {
          issues.push({ severity: "error", node: id, message: at });
          continue;
        }
        alongs.set(id, at);
      }
      try {
        opacities.set(id, resolveOpacity(node, exprEnv));
        solved.set(id, resolvePlaces(node, exprEnv));
        const comp = library.get(node.use)!;
        const blend = options.blend?.get(id);
        // For a component that blends props of its own: where they come
        // from, while a set moves them.
        let between: { from: unknown; t: number } | undefined;
        // The props as the component reads them, with expressions read
        // in `at`: the scene's params, or a version's.
        const propsIn = (at: Env) => {
          // A species' build goes under the node's own props first.
          const read = (given: Readonly<Record<string, unknown>> | undefined) =>
            withSpecies(comp, node.use, resolveProps(given, at), env.assets);
          let props = read(node.props);
          if (blend !== undefined) {
            let from: unknown;
            try {
              from = read(blend.from);
            } catch (err) {
              if (err instanceof PendingError) {
                throw err;
              }
              from = undefined;
            }
            // Both ends as the component reads them, defaults filled in,
            // so a set that gives a prop its first value, such as a
            // Timer's "progress" from its default 0 to 1, blends from the
            // default rather than morphing between two drawings.
            const a = comp.props.safeParse(from);
            const b = comp.props.safeParse(props);
            const [was, now] =
              a.success && b.success ? [a.data, b.data] : [from, props];
            // What a layout holds, and how, changes at once: the layout
            // reflows, and draws where its items are on their way.
            const structure = [
              ...(comp.arranges === undefined ? [] : [arrangedProp(comp)!]),
              ...(comp.structure ?? []),
              ...(comp.blends ?? []),
            ];
            const mixed = lerpValue(settled(was, now, structure), now, blend.t);
            if (mixed.ok) {
              props = mixed.value;
              const own = comp.blends ?? [];
              if (
                a.success &&
                own.some(
                  (k) =>
                    JSON.stringify((was as Record<string, unknown>)[k]) !==
                    JSON.stringify((now as Record<string, unknown>)[k]),
                )
              ) {
                between = { from: was, t: blend.t };
              }
            } else {
              unblended.add(id);
            }
          }
          let parsed = comp.props.safeParse(props);
          // A blend can make a value no end of it has, such as 19.5 dots
          // between 26 and 12 where the count must be whole. The node then
          // morphs to its new props instead, as one that cannot blend does,
          // rather than failing to draw partway through.
          if (!parsed.success && blend !== undefined) {
            const unmixed = read(node.props);
            const plain = comp.props.safeParse(unmixed);
            if (plain.success) {
              parsed = plain;
              unblended.add(id);
            }
          }
          return parsed;
        };
        // A node drawn as versions is never drawn under the scene's own
        // params, so only its versions' props must hold.
        const parsed = propsIn(exprEnv);
        if (!parsed.success && node.versions === undefined) {
          const renamed = misnamed(node.props, comp, parsed.error);
          for (const line of describeIssues(parsed.error)) {
            const given = [...renamed].find(([want]) =>
              line.startsWith(`prop "${want}": `),
            );
            issues.push({
              severity: "error",
              node: id,
              message: `${node.use}: ${line}${given === undefined ? "" : `; it was given "${given[1]}", which ${node.use} calls "${given[0]}"`}`,
            });
          }
          continue;
        }
        // Schemas drop keys they do not know, so a prop the component
        // does not have would vanish without a word: say so.
        if (options.lint !== false && comp.props instanceof z.ZodObject) {
          const known = Object.keys(comp.props.shape);
          for (const key of Object.keys(node.props ?? {})) {
            if (!known.includes(key)) {
              issues.push({
                severity: "warning",
                node: id,
                prop: key,
                message: `${node.use} has no prop "${key}"${suggestProp(key, known)}, so it is ignored; its props are ${known.join(", ")}`,
              });
            }
          }
        }
        // Warnings the component raises about its props, one per prop.
        const warned = new Map<string, Issue>();
        const nodeEnv = {
          ...env,
          ...(node.space === undefined ? {} : { space: node.space }),
          ...(between === undefined ? {} : { between }),
          fixed: node.fixed === true,
          zoom: () => {
            zoomed.add(id);
            return zooms?.get(id) ?? (node.fixed === true ? 1 : provisional);
          },
          view: (): CameraView => {
            if (framed && measured === undefined) {
              viewers.add(id);
            }
            if (measured !== undefined) {
              return measured.view;
            }
            const center = scene.camera.center ?? [0, 0];
            return {
              box: viewBox({ center, zoom: provisional, rotate: 0 }),
              zoom: provisional,
            };
          },
          fitsView: (fits: (view: CameraView) => boolean) => {
            if (framed && measured === undefined) {
              holds.set(id, [...(holds.get(id) ?? []), fits]);
            }
          },
          placement: () => {
            located.add(id);
            return measured?.placements.get(id);
          },
          // One path ridden, by its name; several joined end to end name
          // no one carrier.
          riding: () => {
            const along = riding.length === 1 ? riding[0]!.along : undefined;
            return typeof along === "string" ? splitPart(along) : undefined;
          },
          shapeOf,
          inkOf,
          ...(node.versions !== undefined
            ? {}
            : {
                steady: <T>(
                  key: string,
                  choice: (() => T) | InSteps<T>,
                  travel?: (from: T, to: T, t: number) => T,
                ): T => {
                  const name = `${id}\u0000${key}`;
                  const choose = (): T => {
                    if (!(choice instanceof InSteps)) {
                      return choice();
                    }
                    const { searches } = options;
                    if (searches === undefined) {
                      return atOnce(choice.steps());
                    }
                    // A drawing still waiting on a font or a figure is
                    // not the one to search: the picture waits for that
                    // first, and is drawn again.
                    const waits =
                      steady !== undefined && "kept" in steady
                        ? steady.waits
                        : pending[0];
                    if (searches === "none" || waits !== undefined) {
                      throw new PendingError(
                        waits ?? Promise.resolve(),
                        "a search",
                      );
                    }
                    return search === undefined
                      ? atOnce(choice.steps())
                      : searches.find(
                          library,
                          // All it reads: the picture, and whether what
                          // its camera shows is measured yet.
                          search,
                          `${measured === undefined ? 1 : 2}\u0000${name}`,
                          choice,
                        );
                  };
                  if (steady === undefined || !makesSteady(comp, node.props)) {
                    return choose();
                  }
                  if ("kept" in steady) {
                    if (!steady.kept.has(name)) {
                      return choose();
                    }
                    const to = steady.kept.get(name) as T;
                    // One whose props could not blend is drawn as it lands,
                    // and morphed there, so its choices do not travel too.
                    return steady.from === undefined ||
                      travel === undefined ||
                      unblended.has(id) ||
                      !steady.from.has(name)
                      ? to
                      : travel(
                          steady.from.get(name) as T,
                          to,
                          steady.t?.(node) ?? 1,
                        );
                  }
                  const chosen = choose();
                  steady.made.set(name, chosen);
                  return chosen;
                },
              }),
          peers: () => peersOf.get(id) ?? [],
          neighbors: () =>
            (
              neighborsOf.get(id) ??
              scene.nodes.map((n) => n.id).filter((n) => n !== id)
            ).filter((n) => infos.has(n)),
          warn: (message: string, prop?: string) => {
            const subject = `prop ${prop ?? message}`;
            if (!warned.has(subject)) {
              warned.set(subject, {
                severity: "warning",
                node: id,
                ...(prop === undefined ? {} : { prop }),
                message,
                measure: { subject, excess: 0 },
              });
            }
          },
        };
        let versions: VersionDrawing[] | undefined;
        if (node.versions !== undefined) {
          const made = versionsOf(
            node,
            comp,
            arranged.has(id),
            (over) => {
              // The params as the version sets them, derived ones read
              // again from its values. A param it leaves alone is the
              // scene's, read as the scene reads it.
              const base: Record<string, Value> = {};
              for (const [name, def] of Object.entries(scene.params)) {
                if (!isDerived(def)) {
                  base[name] = name in over ? over[name]! : params[name]!;
                }
              }
              deriveParams(scene.params, base, []);
              const own = new Proxy(base, {
                get(target, key) {
                  if (typeof key !== "string") {
                    return undefined;
                  }
                  // A param read through the scene's counts as read,
                  // for the controls that matter; the version's own
                  // values, and what derives from them, are its own.
                  const scenes = key in over ? undefined : tracked[key];
                  return target[key] ?? scenes;
                },
              });
              const at: Env = { ...exprEnv, param: (name) => own[name] };
              const parsedHere = propsIn(at);
              if (!parsedHere.success) {
                return describeIssues(parsedHere.error)
                  .map((line) => `${node.use}: ${line}`)
                  .join("; ");
              }
              const venv = { ...nodeEnv, params: own };
              return {
                props: parsedHere.data,
                env: venv,
                ctx: contextFor(id, venv),
              };
            },
            exprEnv,
            scene.params,
          );
          if (typeof made === "string") {
            issues.push({
              severity: "error",
              node: id,
              prop: "versions",
              message: made,
            });
            continue;
          }
          versions = made;
        }
        const deferred: Deferred = {
          node,
          comp,
          props: parsed.success ? parsed.data : undefined,
          env: nodeEnv,
          warned,
          blend,
          ...(versions === undefined ? {} : { versions }),
        };
        if (comp.arrange !== undefined && arranged.has(id)) {
          layouts.set(id, deferred);
        } else {
          draw(id, deferred, contextFor(id, nodeEnv));
        }
      } catch (err) {
        fail(id, err);
      }
    }
    // Lays a layout out over its items. `wider` widens each of its
    // gaps, for a Row or Column placed to fill the room it has.
    const arrangeLayout = (lid: string, wider = 0): void => {
      const d = layouts.get(lid)!;
      const members = arranged.get(lid)!;
      // Each item's own scale, from the one size it may take, relative
      // to the layout's: the layout makes room for it at that size.
      const scales = members.map((m) => {
        const b = drawn.get(m)?.box;
        const size = solved.get(m)?.find(isSize);
        if (size === undefined || b === undefined) {
          return 1;
        }
        const k = sizeScale(size, b);
        if (typeof k === "string" || !(k > 0)) {
          issues.push({
            severity: "error",
            node: m,
            message:
              typeof k === "string"
                ? k
                : `place ${JSON.stringify(size)} gives it a scale of ${k}; a node's scale must be positive`,
          });
          return 1;
        }
        return k;
      });
      // An item takes the room its turned drawing takes, as a node
      // placed on its own does; its size, above, is of itself unturned.
      const sizes = members.map((m, k): Size => {
        const d = drawn.get(m);
        if (d === undefined || isEmpty(d.box)) {
          return { width: 0, height: 0 };
        }
        const turn = turns.get(m) ?? IDENTITY;
        const b = transformBox(turn, d.box);
        const s = scales[k]!;
        const cx = (b.x0 + b.x1) / 2;
        const cy = (b.y0 + b.y1) / 2;
        const parts = Object.entries(d.parts).map(
          ([name, q]): [string, Box] => [name, transformBox(turn, q)],
        );
        return {
          width: boxWidth(b) * s,
          height: boxHeight(b) * s,
          ...(parts.length === 0
            ? {}
            : {
                parts: Object.fromEntries(
                  parts.map(([name, q]) => [
                    name,
                    {
                      x0: (q.x0 - cx) * s,
                      y0: (q.y0 - cy) * s,
                      x1: (q.x1 - cx) * s,
                      y1: (q.y1 - cy) * s,
                    },
                  ]),
                ),
              }),
        };
      });
      try {
        const ctx = contextFor(lid, d.env);
        let result;
        try {
          refillLoopBudget();
          const props =
            wider === 0
              ? d.props
              : {
                  ...(d.props as Record<string, unknown>),
                  gap: (d.props as { gap: number }).gap + wider,
                };
          result = d.comp.arrange!(props, sizes, ctx);
        } catch (err) {
          if (err instanceof RenderError) {
            throw err;
          }
          throw new RenderError(
            `${d.node.use} threw arranging its nodes: ${messageOf(err)}`,
          );
        }
        // A layout caught mid-move grows or shrinks to its new size.
        const move = options.move?.get(lid);
        const width =
          move?.size === undefined
            ? result.width
            : lerp(move.size.width, result.width, move.t);
        const height =
          move?.size === undefined
            ? result.height
            : lerp(move.size.height, result.height, move.t);
        // Its items are on their way between where they were and where
        // it puts them, so a layout that draws between its items, as a
        // Cycle draws arrows round its ring, is told where they are now.
        const centers = result.centers.map((c, k): Vec => {
          const item = options.move?.get(members[k]!);
          if (move === undefined || item === undefined) {
            return c;
          }
          const was: Vec = [
            (item.from[0] - move.from[0]) / move.scale,
            (item.from[1] - move.from[1]) / move.scale,
          ];
          return [lerp(was[0], c[0], item.t), lerp(was[1], c[1], item.t)];
        });
        draw(
          lid,
          d,
          {
            ...ctx,
            arrangement: { width, height, centers, sizes },
          },
          { x0: -width / 2, y0: -height / 2, x1: width / 2, y1: height / 2 },
        );
        members.forEach((m, k) => {
          const c = result.centers[k];
          if (drawn.has(m) && c !== undefined) {
            within.set(m, [
              { within: lid, dx: c[0], dy: c[1], scale: scales[k]! },
            ]);
          }
        });
      } catch (err) {
        fail(lid, err);
      }
    };
    // Layouts nest, so the innermost arrange first: a layout's size is
    // what the layout around it arranges.
    for (const lid of insideOut([...layouts.keys()], arranged)) {
      arrangeLayout(lid);
    }
    // An arranged item's own size is in its "within", which sizes it
    // with its layout. A node riding a path has its origin put at its
    // point on the path.
    const entriesOf = () =>
      items.map((it) => ({
        id: it.id,
        box: it.box,
        ...(it.size === undefined ? {} : { size: it.size }),
        origin: it.origin,
        places: (within.get(it.id) ?? solved.get(it.id) ?? []).map(
          (p): SolvedPlace =>
            "along" in p
              ? { origin: alongs.get(it.id)!.point }
              : "on" in p && typeof p.on === "string"
                ? {
                    origin: mountPoint(p.on, infos),
                    ...(p.offset === undefined ? {} : { offset: p.offset }),
                  }
                : p,
        ),
      }));
    let entries = entriesOf();
    // A Row or Column placed to fill the room is solved once free to
    // grow along its axis, which its gaps widening would give it, then
    // laid out again with them that much wider, and the layer solved
    // with its new box. Kiwi sees the growth as one variable, since the
    // gaps grow together: the layout's box grows by the gaps' growth
    // times their number.
    const filling = entries.filter((e) =>
      e.places.some((p) => typeof p === "object" && p !== null && "fill" in p),
    );
    if (filling.length > 0) {
      const free = new Map<string, LayoutItem["spread"]>();
      for (const e of filling) {
        const axis = layouts.get(e.id)?.comp.spreads;
        const gaps = (arranged.get(e.id)?.length ?? 1) - 1;
        if (axis === undefined) {
          issues.push({
            severity: "error",
            node: e.id,
            message: `place {"fill": true} spaces out the items of a Row or a Column until it fills the room the frame has; a ${byId.get(e.id)!.use} has no one line of gaps to widen, so give it {"fit": true}, which shrinks it to the room instead`,
          });
        } else if (gaps > 0) {
          free.set(e.id, { axis, max: gaps * FILL_MAX_GAP });
        }
      }
      const grown = solveLayout(
        entries.map((e) => {
          const spread = free.get(e.id);
          return spread === undefined ? e : { ...e, spread };
        }),
        placed,
        [],
        title,
      );
      let changed = false;
      for (const [id] of free) {
        const t = grown.get(id);
        const gaps = arranged.get(id)!.length - 1;
        // The growth is in scene units; the gaps are in the layout's.
        const wider = (t?.spread ?? 0) / (t?.s ?? 1) / gaps;
        const at = items.findIndex((it) => it.id === id);
        if (wider > 1e-6 && at >= 0) {
          // Laid out again, it is measured and warned of again.
          items.splice(at, 1);
          const warned = new Set<Issue>(layouts.get(id)!.warned.values());
          for (let i = issues.length - 1; i >= 0; i--) {
            if (warned.has(issues[i]!)) {
              issues.splice(i, 1);
            }
          }
          arrangeLayout(id, wider);
          changed = true;
        }
      }
      if (changed) {
        entries = entriesOf();
      }
    }
    let transforms = solveLayout(entries, placed, issues, title);
    // Nodes caught mid-move are pinned where they are along the way,
    // and the layer is solved again around them, so whatever is placed
    // against them, or arranged by them, follows them there.
    if (options.move !== undefined) {
      const pins = new Map<string, SolvedPlace[]>();
      for (const it of items) {
        const move = options.move.get(it.id);
        const t = transforms.get(it.id);
        if (move === undefined || t === undefined) {
          continue;
        }
        const to: Vec = [
          t.tx + t.s * ((it.box.x0 + it.box.x1) / 2),
          t.ty + t.s * ((it.box.y0 + it.box.y1) / 2),
        ];
        const scale = lerp(move.scale, t.s, move.t);
        const at =
          move.at?.(to) ??
          // A node whose props could not blend is drawn at its new size
          // from the start and morphed from its old marks about its
          // center, so it travels by its center, as it always has.
          (move.box === undefined || unblended.has(it.id)
            ? [
                lerp(move.from[0], to[0], move.t),
                lerp(move.from[1], to[1], move.t),
              ]
            : pivotTravel(
                move.box,
                {
                  x0: t.tx + t.s * it.box.x0,
                  y0: t.ty + t.s * it.box.y0,
                  x1: t.tx + t.s * it.box.x1,
                  y1: t.ty + t.s * it.box.y1,
                },
                [
                  scale * (it.box.x1 - it.box.x0),
                  scale * (it.box.y1 - it.box.y0),
                ],
                move.t,
              ));
        pins.set(it.id, [{ center: at }, { scale }]);
      }
      if (pins.size > 0) {
        transforms = solveLayout(
          entries.map((e) => ({ ...e, places: pins.get(e.id) ?? e.places })),
          placed,
          [],
          title,
        );
      }
    }
    for (const id of ids) {
      const d = drawn.get(id);
      const t = transforms.get(id);
      if (d === undefined || t === undefined) {
        continue;
      }
      const node = byId.get(id)!;
      const m = multiply(
        translate(t.tx, t.ty),
        multiply(scaleMatrix(t.s), turns.get(id) ?? IDENTITY),
      );
      const moved = new Map<Clip, Clip>();
      let placedMarks = d.marks.map((mark) => {
        const at = moveMark(mark, m, moved);
        // Text scaled with its node is that much smaller on screen, and
        // so is a stroke that scales with its drawing, but for a pen's
        // width, which keeps its weight however large the node is drawn
        // and thins with it drawn small, so a drawing never wears a
        // heavier line than it was designed with.
        const pen = mark.pen ?? 0;
        return mark.textSize !== undefined
          ? { ...at, textSize: mark.textSize * t.s }
          : mark.scaleWidth === true && t.s !== 1
            ? {
                ...at,
                width: (mark.width - pen) * t.s + pen * Math.min(1, t.s),
                ...(pen > 0 && t.s < 1 ? { pen: pen * t.s } : {}),
                ...(mark.dash === null
                  ? {}
                  : { dash: mark.dash.map((x) => x * t.s) }),
              }
            : at;
      });
      if (located.has(id)) {
        placements.set(id, m);
      }
      // A magnifier comes after the nodes it shows, which its component
      // asks for, so what they draw is to hand, focus and all; its parts
      // are then the parts it shows, for a label to name.
      const lens = lenses.get(id);
      if (lens !== undefined) {
        placedMarks = magnified(
          id,
          lens,
          placedMarks,
          scene.nodes,
          nodeMarks,
          lenses,
          byId,
        );
      }
      let info = place(node, d, m, t.s);
      const own = groups.get(id);
      if (own !== undefined) {
        info = { ...info, groups: own };
      }
      if (held.has(id)) {
        info = { ...info, holds: membersOf(id, holding) };
      }
      // Keyed elements that other nodes name become parts, boxed as
      // drawn, unless a declared part or an anchor has the name. A
      // name that picks, "r*", becomes the one it picks now.
      const elements: Record<string, Box> = {};
      for (const name of wanted.get(id) ?? []) {
        if (
          info.parts[name] === undefined &&
          info.anchors[name] === undefined
        ) {
          const key = isPick(name) ? pickElement(placedMarks, id, name) : name;
          // A path more than one element fits is no part: unresolved
          // says why.
          if (
            key === undefined ||
            ambiguousPath(placedMarks, id, key) !== undefined
          ) {
            continue;
          }
          if (key !== name) {
            picked.set(`${id}.${name}`, `${id}.${key}`);
          }
          const box = elementMarks(placedMarks, id, key).reduce(
            (b, mark) => union(b, exactMarkBox(mark)),
            EMPTY_BOX,
          );
          if (!isEmpty(box)) {
            elements[name] = box;
          }
        }
      }
      if (Object.keys(elements).length > 0) {
        info = {
          ...info,
          parts: { ...info.parts, ...elements },
          elements: Object.keys(elements),
        };
      }
      info = withOrbit(
        node,
        withDrag(node, info, placedMarks, scene.params, tracked, issues),
        scene.params,
        tracked,
        issues,
      );
      info = withClick(node, info, scene.params, tracked, issues);
      info = withPlay(node, info, d.keys, issues);
      infos.set(id, info);
      placed.set(id, { box: info.box, scale: t.s });
      // Anchors are places to put things too, as boxes of no size.
      for (const [name, [x, y]] of Object.entries(info.anchors)) {
        placed.set(`${id}.${name}`, {
          box: { x0: x, y0: y, x1: x, y1: y },
          scale: t.s,
        });
      }
      for (const [name, box] of Object.entries(info.parts)) {
        placed.set(`${id}.${name}`, { box, scale: t.s });
      }
      // A node placed at an anchor that does not wholly show, as a place
      // behind a globe, shows as much as it does.
      const at = shownAt(node, (n) =>
        drawn.has(n) ? drawn.get(n)!.shown : infos.get(n)?.shown,
      );
      if (at < 1) {
        opacities.set(id, (opacities.get(id) ?? 1) * at);
      }
      const opacity = opacities.get(id) ?? 1;
      // A fixed node is the frame's own, a title or a header, not a part of
      // what the focus picks among, so it stays lit.
      const whole = focused === null || focused.has(id) || node.fixed === true;
      const rings: Mark[] = [];
      const told = new Set<Mark>();
      if (!whole) {
        for (const [key, names] of Object.entries(d.labels ?? {})) {
          if (names.some((name) => inFocus(picked.get(name) ?? name))) {
            labeled.add(id);
            for (const m of elementMarks(placedMarks, id, key)) {
              told.add(m);
            }
          }
        }
      }
      const lit = whole
        ? null
        : focusLit(
            id,
            focusedParts.get(id),
            info,
            placedMarks,
            issues,
            (part) => optional(id, part),
            (part) =>
              rings.push(
                anchorRing(
                  id,
                  part,
                  info.anchors[part]!,
                  info.fixed,
                  1,
                  opacity,
                ),
              ),
          );
      // A focus only on points of a node keeps the node lit round them.
      const pointed =
        rings.length > 0 && rings.length === focusedParts.get(id)?.length;
      nodeMarks.set(
        id,
        placedMarks.map((mark) => {
          const dim =
            whole || pointed || lit?.has(mark) === true || told.has(mark)
              ? 1
              : FOCUS_DIM;
          const out = { ...mark, opacity: mark.opacity * opacity * dim };
          if (dim !== 1) {
            dimmed.set(out, dim);
          }
          bare.set(out, { opacity: mark.opacity, dim });
          return out;
        }),
      );
      const badge = [
        ...citeMarks(
          node,
          info.box,
          opacity * (whole || pointed ? 1 : FOCUS_DIM),
        ),
        ...rings,
      ];
      if (badge.length > 0) {
        badges.set(id, badge);
      }
    }
    if (options.move === undefined && options.lint !== false) {
      for (const id of ids) {
        const unmet = unmetSize(id, drawn, infos, solved, arrangedBy);
        if (unmet !== undefined) {
          issues.push({ severity: "warning", node: id, message: unmet });
        }
      }
    }
  }

  // Each node is drawn as one picture at its opacity, and a layout, or
  // a node others are "within", as one picture over all it holds
  // (composite.ts).
  const holders = layerHolders(scene.nodes, arrangedBy, heldBy, byId);
  const translucent = layerMarks(nodeMarks, bare, dimmed, {
    holders,
    opacities,
    focus: focused !== null,
    lit: (id) =>
      focused === null ||
      focused.has(id) ||
      focusedParts.has(id) ||
      labeled.has(id) ||
      byId.get(id)?.fixed === true,
  });

  // Draw order: by z, then by the order nodes were added, except that
  // what holds other nodes draws behind every other node of its z, so
  // a frame or a band never covers a node, not even one passing over it
  // on its way somewhere else. Backdrops, such as bands across a stack,
  // come first, then layouts, the outer before the inner. A translucent
  // holder draws all it holds of its z with it, as one picture, where
  // the holder draws. Nodes that share a 3D space draw as one, by depth
  // (space.ts).
  const depth = (id: string): number => {
    const holder = arrangedBy.get(id);
    return holder === undefined ? 0 : depth(holder) + 1;
  };
  const tier = (n: SceneNode): number =>
    library.get(n.use)?.backdrop === true ? 0 : arranged.has(n.id) ? 1 : 2;
  const order = scene.nodes
    .map((n, i) => {
      const t = tier(n);
      return { n, i, tier: t, depth: t === 1 ? depth(n.id) : 0 };
    })
    .filter(({ n }) => !held.has(n.id))
    .sort(
      (a, b) =>
        (a.n.z ?? 0) - (b.n.z ?? 0) ||
        a.tier - b.tier ||
        a.depth - b.depth ||
        a.i - b.i,
    );
  // A holder, a Bundle, draws nothing, so its layer draws where the
  // first node it holds does, at that node's z.
  const { nodes: ordered, zOf } = withHolders(
    order.map(({ n }) => n),
    held,
    holding,
    heldBy,
    byId,
  );
  const marks = inDrawOrder(
    gathered(ordered, translucent, holders, zOf),
    (id) => nodeMarks.get(id) ?? [],
  );
  // Citation badges draw over their nodes but are not part of them, so
  // the camera and the lint see the scene without them.
  const drawn = badges.size === 0 ? marks : withBadges(marks, badges);
  const view = resolveCamera(scene.camera, infos, marks, issues);
  if (options.lint !== false) {
    // Backgrounds by kind, such as Bands, and by the author's word.
    const backdrops = new Set(
      scene.nodes
        .filter(
          (n) => n.backdrop === true || library.get(n.use)?.backdrop === true,
        )
        .map((n) => n.id),
    );
    lint(
      scene,
      marks,
      infos,
      view,
      arranged,
      backdrops,
      issues,
      dimmed,
      options.minTextSize,
      library,
    );
  }
  const frame: Frame = {
    marks: drawn,
    nodes: infos,
    view,
    issues,
    paramsRead: read,
    ...(unblended.size > 0 ? { unblended } : {}),
    ...(derived.sources.size > 0
      ? {
          derived: Object.fromEntries(
            [...derived.sources.keys()]
              .filter((name) => !derived.failed.has(name))
              .map((name) => [name, params[name]!]),
          ),
        }
      : {}),
    drawnFrom,
    ...(renders.size > 0 ? { renders } : {}),
  };
  return {
    frame:
      pending.length > 0 ? { ...frame, pending: waitingOn(pending) } : frame,
    zoomed,
    placements,
    viewers,
    holds,
  };
}

/**
 * A pending frame's wait: settles once everything it waits on has, and
 * fails if any of it failed to load, which whoever draws the frame
 * hears by awaiting it. Many frames are made and dropped while a part
 * loads; a failure no one awaited is no error of the page's.
 */
function waitingOn(pending: readonly Promise<unknown>[]): Promise<unknown> {
  const all = Promise.all(pending);
  all.catch(() => undefined);
  return all;
}

/**
 * The required props a node left out under another name, each with the
 * name it was given: a Code given "code", which it calls "source". The
 * missing prop is the error, and the name given is why.
 */
function misnamed(
  props: SceneNode["props"],
  comp: Component,
  error: z.ZodError,
): Map<string, string> {
  const out = new Map<string, string>();
  if (!(comp.props instanceof z.ZodObject)) {
    return out;
  }
  const known = Object.keys(comp.props.shape);
  const strays = Object.keys(props ?? {}).filter((k) => !known.includes(k));
  for (const issue of error.issues) {
    if (
      issue.path.length !== 1 ||
      issue.code !== "invalid_type" ||
      issue.input !== undefined
    ) {
      continue;
    }
    const want = String(issue.path[0]);
    const given = strays.find((k) => suggestProp(k, [want]) !== "");
    if (given !== undefined) {
      out.set(want, given);
    }
  }
  return out;
}

/**
 * The marks in their draw order with each node's citation badge just
 * after the last of its own, so the badge draws over its node and
 * under whatever is drawn after it.
 */
function withBadges(
  marks: readonly Mark[],
  badges: ReadonlyMap<string, readonly Mark[]>,
): Mark[] {
  const last = new Map<string, number>();
  marks.forEach((m, i) => last.set(m.node, i));
  const out: Mark[] = [];
  marks.forEach((m, i) => {
    out.push(m);
    if (last.get(m.node) === i) {
      out.push(...(badges.get(m.node) ?? []));
    }
  });
  return out;
}

/**
 * The area a placed node paints, or the part of it a name inside it
 * picks ("cell.nucleus"): the filled and closed shapes of its keyed
 * element, or a declared part's box. Undefined when the node is not
 * placed yet, or has no such name.
 */
function paintedBy(
  name: string,
  infos: ReadonlyMap<string, NodeInfo>,
  nodeMarks: ReadonlyMap<string, readonly Mark[]>,
): Painted | undefined {
  const { node, part } = splitPart(name);
  const marks = nodeMarks.get(node);
  const info = infos.get(node);
  if (marks === undefined || info === undefined) {
    return undefined;
  }
  const chosen = part === undefined ? marks : elementMarks(marks, node, part);
  const regions: Region[] = [];
  for (const m of chosen) {
    const r = regionOf(m, markBox(m));
    if (r !== null) {
      regions.push(r);
    }
  }
  const box = part === undefined ? undefined : info.parts[part];
  if (regions.length === 0 && box !== undefined) {
    const r = pathRegion(
      rectPath(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0),
      IDENTITY,
    );
    if (r !== null) {
      regions.push(r);
    }
  }
  return regions.length === 0 && part !== undefined
    ? undefined
    : { kind: "painted", regions };
}

/**
 * What a placed node draws, or the keyed element of it a name inside
 * it picks, mark by mark in scene space. Marks that paint nothing are
 * left out. Undefined when the node is not placed yet, or draws nothing
 * by that name: a declared part, such as a line of code, is a box laid
 * over the drawing rather than a piece of it. `later`, the marks of the
 * same picture a moment on, when a steady choice is made in it, tells
 * which marks the clocks move and where they reach.
 */
function inkBy(
  name: string,
  infos: ReadonlyMap<string, NodeInfo>,
  nodeMarks: ReadonlyMap<string, readonly Mark[]>,
  later?: ReadonlyMap<string, Mark>,
): Ink | undefined {
  const { node, part } = splitPart(name);
  const marks = nodeMarks.get(node);
  const info = infos.get(node);
  if (marks === undefined || info === undefined) {
    return undefined;
  }
  const chosen = part === undefined ? marks : elementMarks(marks, node, part);
  const paints = (m: Mark) =>
    ((m.fill !== null && m.fill[3] > 0) ||
      (m.stroke !== null && m.stroke[3] > 0 && m.width > 0)) &&
    (m.opacity > 0 || m.keepClear === true);
  // What is unseen is not there to meet, unless it is to be kept clear
  // of all the same. But a part named for itself, as a Connector's
  // "engine.halo" or edge(@engine.halo, …), is meant: a shape drawn
  // unseen, at opacity 0 or with neither fill nor stroke, so that lines
  // can meet it, gives its outline when nothing of the part shows.
  const unseen = part !== undefined && !chosen.some(paints);
  const out: InkMark[] = [];
  let box = EMPTY_BOX;
  let swept: Box | undefined;
  for (const m of chosen) {
    // A halo is part of its text, the color of the ground beneath: no
    // outline of its own to meet or keep clear of. Nor is light that
    // spills past a drawing, a sun's corona, unless named for itself.
    if (
      (!unseen && !paints(m)) ||
      m.halo === true ||
      (m.spill === true && part === undefined)
    ) {
      continue;
    }
    const b = exactMarkBox(m);
    const moving = later !== undefined && movesBy(later, m);
    if (moving) {
      const then = later.get(m.key);
      swept = union(
        swept ?? EMPTY_BOX,
        then === undefined || then.opacity <= 0 ? b : union(b, markBox(then)),
      );
    }
    const filled = m.fill !== null && m.fill[3] > 0;
    // Flattened only when something asks, as most of a busy drawing
    // lies nowhere near the line in question.
    let lines: readonly Float64Array[] | undefined;
    let samples: readonly Vec[] | undefined;
    out.push({
      key: m.key.slice(node.length + 1),
      box: b,
      get lines() {
        lines ??= markLines(m);
        return lines;
      },
      ...(m.clip === undefined
        ? {}
        : {
            get clip() {
              return clipLinesOf(m)!;
            },
          }),
      area: filled || m.path.some((sub) => sub.closed),
      filled,
      width: m.stroke !== null && m.stroke[3] > 0 ? m.width : 0,
      text: m.glyph !== undefined,
      ...(m.glyph === undefined || m.slot === undefined
        ? {}
        : { line: letterLine(m, m.slot, m.cell) }),
      ...(m.opening === undefined ? {} : { opening: true }),
      ...(moving ? { moving: true } : {}),
      ...(m.enlarged === true ? { enlarged: true } : {}),
      ...(m.opacity < FAINT && m.keepClear !== true ? { faint: true } : {}),
      ...(m.glyph === undefined &&
      m.fill !== null &&
      m.fill[3] * m.opacity >= COVER_ALPHA
        ? { cover: true }
        : {}),
      ...(strokeCovers(m) ? { strokeCover: true } : {}),
      ...(m.fill === null || m.fill[3] === 0
        ? {}
        : {
            paint: {
              color: [m.fill[0], m.fill[1], m.fill[2], m.fill[3] * m.opacity],
              trueColor: m.trueColor === true,
            },
          }),
      get samples() {
        samples ??=
          m.glyph === undefined ? outlinePoints(m, SAMPLES) : glyphSamples(b);
        return samples;
      },
    });
    box = union(box, b);
  }
  return out.length === 0
    ? undefined
    : { box, marks: out, ...(swept === undefined ? {} : { swept }) };
}

/**
 * A letter's line box in scene space: across its advance (`Mark.cell`),
 * or failing that its outline, and from its line's descent to its
 * ascent (`Mark.slot`).
 */
function letterLine(
  m: Mark,
  slot: readonly [number, number],
  cell: readonly [number, number] | undefined,
): Box {
  const [x0, x1] = cell ?? [pathBounds(m.path).x0, pathBounds(m.path).x1];
  return transformBox(m.matrix, { x0, y0: slot[0], x1, y1: slot[1] });
}

/**
 * The opacity under which a mark is too faint to be seen, as the lint
 * counts what shows: nothing a leader need keep clear of.
 */
const FAINT = 0.05;

/**
 * `edge(@id.path, toward)`: where the outline of the node, or of its
 * part, meets the line from its middle toward a point, or a direction
 * in degrees counterclockwise from the right. A drawing that encloses
 * no area, such as text, has its box for an outline.
 */
function edgePoint(
  id: string,
  path: readonly string[],
  toward: Value,
  infos: ReadonlyMap<string, NodeInfo>,
  inkOf: (name: string) => Ink | undefined,
): Value {
  const info = infos.get(id);
  if (info === undefined) {
    throw new ExprError(`reads @${id}, which failed to evaluate`);
  }
  const part = path[0];
  const box = part === undefined ? info.box : info.parts[part];
  if (box === undefined) {
    throw new ExprError(
      `edge(@${id}.${part}, …): "${part}" is ${info.anchors[part!] === undefined ? `not a part of "${id}"` : "an anchor, a point with no outline"}; name a part or keyed element, or the whole node, @${id}`,
    );
  }
  const center = middleOf(box);
  let target: Vec;
  if (typeof toward === "number") {
    const a = (toward * Math.PI) / 180;
    target = [center[0] + libm.cos(a), center[1] + libm.sin(a)];
  } else if (
    Array.isArray(toward) &&
    toward.length === 2 &&
    toward.every((v) => typeof v === "number")
  ) {
    target = toward as unknown as Vec;
  } else {
    throw new ExprError(
      `edge() takes a point such as @label.left, or a direction in degrees, after the node; got ${JSON.stringify(toward)}`,
    );
  }
  const ink = inkOf(part === undefined ? id : `${id}.${part}`);
  const outline =
    ink === undefined ? [] : outlineMarks(ink, part === undefined);
  const on =
    edgeToward(outline, center, target) ??
    edgeToward([boxInk(box)], center, target);
  if (on === undefined) {
    throw new ExprError(
      `edge(@${[id, ...path].join(".")}, …) asks for the edge toward its own middle; give a point away from it`,
    );
  }
  return [on[0], on[1]];
}

/** A box as a closed outline, for a drawing that encloses no area. */
function boxInk(b: Box): InkMark {
  return {
    key: "box",
    box: b,
    lines: [
      Float64Array.of(
        b.x0,
        b.y0,
        b.x1,
        b.y0,
        b.x1,
        b.y1,
        b.x0,
        b.y1,
        b.x0,
        b.y0,
      ),
    ],
    area: true,
    filled: false,
    width: 0,
    text: false,
  };
}

/**
 * The nodes that depend on a node, directly or through others: those
 * that read it or are placed against it, and so come in its layer or
 * after it.
 */
function dependentsOf(
  id: string,
  nodes: readonly SceneNode[],
  reads: ReadonlyMap<string, ReadonlySet<string>>,
  placedBy: ReadonlyMap<string, ReadonlySet<string>>,
): Set<string> {
  const out = new Set<string>();
  const todo = [id];
  while (todo.length > 0) {
    const at = todo.pop()!;
    for (const n of nodes) {
      if (out.has(n.id) || n.id === id) {
        continue;
      }
      if (
        reads.get(n.id)?.has(at) === true ||
        placedBy.get(n.id)?.has(at) === true
      ) {
        out.add(n.id);
        todo.push(n.id);
      }
    }
  }
  return out;
}

/**
 * The nodes that come after a node, directly or through others, by what
 * each waits for (`after`) or is placed by.
 */
function dependingOn(
  id: string,
  after: ReadonlyMap<string, ReadonlySet<string>>,
  placedBy: ReadonlyMap<string, ReadonlySet<string>>,
): Set<string> {
  const waits = new Map<string, string[]>();
  for (const edges of [after, placedBy]) {
    for (const [n, deps] of edges) {
      for (const d of deps) {
        let list = waits.get(d);
        if (list === undefined) {
          list = [];
          waits.set(d, list);
        }
        list.push(n);
      }
    }
  }
  const out = new Set<string>();
  const todo = [id];
  while (todo.length > 0) {
    for (const n of waits.get(todo.pop()!) ?? []) {
      if (!out.has(n) && n !== id) {
        out.add(n);
        todo.push(n);
      }
    }
  }
  return out;
}

/** A node rendered, before the layer it is in is solved. */
interface Drawn {
  readonly marks: Mark[];
  readonly box: Box;
  readonly parts: Record<string, Box>;
  readonly anchors: Record<string, Vec>;
  /** Anchors that do not wholly show, and how much of each does. */
  readonly shown?: Record<string, number>;
  /** Why a part is not drawn now, and when it is, asked when a name reaches for it. */
  readonly absent?: (part: string) => string | undefined;
  readonly control?: Control;
  readonly sound?: Sound;
  readonly link?: string;
  /** For a node the user plays: the keys its component offers. */
  readonly keys?: readonly PlayableKey[];
  /** While a focus is set: what each of the node's labels names. */
  readonly labels?: Readonly<Record<string, readonly string[]>>;
}

/** A node ready to draw: a layout waits until its nodes are drawn. */
interface Deferred {
  readonly node: SceneNode;
  readonly comp: Component;
  readonly props: unknown;
  readonly env: FlattenEnv;
  readonly warned: ReadonlyMap<string, Issue>;
  readonly blend: Blend | undefined;
  /** For a node drawn as versions: each, ready to draw. */
  readonly versions?: readonly VersionDrawing[];
}

/** One version of a node, with its props and params as it draws. */
interface VersionDrawing {
  readonly version: Version;
  readonly props: unknown;
  readonly env: FlattenEnv;
  readonly ctx: RenderContext;
}

/** The room between two versions of a node, in the node's units. */
export const VERSION_GAP = 0.8;

/** How far above the drawings their labels sit, and how large. */
const VERSION_LABEL_GAP = 0.25;
const VERSION_LABEL_SIZE = 0.3;

/**
 * A component's drawing, or a RenderError naming the component when
 * its code throws.
 */
function renderNode(
  node: SceneNode,
  comp: Component,
  props: unknown,
  ctx: RenderContext,
  env: FlattenEnv,
): Rendered {
  try {
    refillLoopBudget();
    const drawn = memoRender(
      env.shaper,
      comp,
      node.use,
      node.id,
      props,
      ctx,
      true,
    );
    // A body plan's true colors are held off each theme's ground.
    return isHeld(comp) ? heldIn(drawn) : drawn;
  } catch (err) {
    if (err instanceof PendingError || err instanceof RenderError) {
      throw err;
    }
    throw new RenderError(
      `${node.use} threw while rendering: ${messageOf(err)}`,
    );
  }
}

/**
 * The versions of a node, ready to draw, or why they cannot be.
 * `prepare` gives a version's props and contexts from the values it sets, or a
 * message when its props fail; a value given as an expression is read
 * in `env`, the scene's.
 */
function versionsOf(
  node: SceneNode,
  comp: Component,
  arranges: boolean,
  prepare: (
    over: Readonly<Record<string, Value>>,
  ) => Omit<VersionDrawing, "version"> | string,
  env: Env,
  defs: Readonly<Record<string, ParamDef>>,
): VersionDrawing[] | string {
  if (arranges) {
    return `a ${node.use} arranges other nodes, which draw themselves, so it has no drawing of its own to repeat; give the versions to a node it holds`;
  }
  if (comp.control !== undefined || comp.sound !== undefined) {
    return `a ${node.use} is ${comp.control !== undefined ? "a control" : "a sound"}, and one is enough; draw versions of what it changes`;
  }
  const list = node.versions ?? [];
  if (list.length < 2) {
    return `versions draws a node two or more times, one per version; give at least two, such as [{"name": "low", "params": {"heat": 0.2}}, {"name": "high", "params": {"heat": 0.9}}]`;
  }
  const out: VersionDrawing[] = [];
  const names = new Set<string>();
  for (const [i, version] of list.entries()) {
    const where = `versions[${i}]`;
    if (names.has(version.name)) {
      return `${where}: "${version.name}" names two versions; give each its own name`;
    }
    names.add(version.name);
    const over: Record<string, Value> = {};
    for (const [name, value] of Object.entries(version.params ?? {})) {
      const def = defs[name];
      if (def === undefined) {
        return `${where}.params: "${name}" is not a param${suggest(name, Object.keys(defs))}; declare it in "params" first`;
      }
      if (isDerived(def)) {
        return `${where}.params: "${name}" is derived from other params, so a version sets those instead`;
      }
      over[name] = isExpression(value)
        ? evaluateAt(value.$, env, `${where}.params.${name}`)
        : (value as Value);
    }
    const made = prepare(over);
    if (typeof made === "string") {
      return `${where} ("${version.name}"): ${made}`;
    }
    out.push({ version, ...made });
  }
  return out;
}

/**
 * A component's anchors for a node, or a RenderError naming the
 * component when its code throws.
 */
function anchorsOf(
  node: SceneNode,
  comp: Component,
  props: unknown,
  ctx: RenderContext,
): Record<string, Vec> {
  try {
    refillLoopBudget();
    return { ...comp.anchors?.(props, ctx) };
  } catch (err) {
    throw new RenderError(
      `${node.use} threw computing its anchors: ${messageOf(err)}`,
    );
  }
}

/**
 * Warns of names a component gives both an anchor and a keyed element
 * of its drawing, once per component. Each wins where it is the kind of
 * thing wanted: the anchor where a point is, a place, @node.name and a
 * Bubble's tail; the element where a drawing is, a label's leader, a
 * Connector's end, focus, pulse and a remove.
 */
function sharedNames(
  id: string,
  use: string,
  anchors: Readonly<Record<string, Vec>>,
  version: string | undefined,
  marks: readonly Mark[],
  warned: Set<string>,
  issues: Issue[],
): void {
  if (warned.has(use)) {
    return;
  }
  const names = Object.keys(anchors);
  if (names.length === 0) {
    return;
  }
  const keyed = new Set(elementKeysOf(marks, id));
  const both = names.filter((n) => keyed.has(n));
  if (both.length === 0) {
    return;
  }
  warned.add(use);
  const list = both.map((n) => `"${n}"`).join(", ");
  // Named as written for this node: under a version, "knee.ext.tip".
  const one = version === undefined ? both[0]! : `${version}.${both[0]!}`;
  const own = both[0]!;
  issues.push({
    severity: "warning",
    node: id,
    message: `${use} names ${both.length === 1 ? `${list} both an anchor and a keyed element` : `${list} both anchors and keyed elements`} of its drawing, so "${id}.${one}" means two things: a place, @${id}.${one} and a Bubble take the anchor, a point; a Callouts label, a Connector, focus, pulse and a remove take the element, a drawing. Rename one in ${use}, the anchor "${own}Point" or the element "${own}Shape", so each name means one thing`,
  });
}

/**
 * What a node drawn as versions names inside each version, under the
 * version's name, "knee.ext.distal": the anchors and anchors partly
 * shown its component gives for that version, where the version
 * stands; its parts are the drawing's (`flattenVersions`). `own` is the first version's anchors under their own
 * names, for the check of names both an anchor and an element.
 */
interface VersionNames {
  readonly anchors: Readonly<Record<string, Vec>>;
  readonly shown?: Readonly<Record<string, number>>;
  readonly own: Readonly<Record<string, Vec>>;
}

/**
 * Draws each version of a node side by side, in the component's own
 * coordinates, each keyed under its name, so "pan/low/…" matches
 * itself from frame to frame while the others move.
 *
 * The versions stand at equal steps, as wide apart as the widest is
 * wide, measured from the component's own origin rather than from each
 * drawing's box. So their axes, pans and lines of code line up with
 * each other, and a version whose drawing grows or shrinks with a
 * param stays where it is instead of jostling the rest. Each label
 * sits centered over its drawing, at one height for all, and never
 * smaller on screen than `minText`, the smallest text the check takes:
 * on a node scaled down, it is drawn larger in the node's units, as
 * the first pass measured the node's scale (`ctx.placement()`).
 *
 * What the component names inside a version, its anchors, declared
 * parts and anchors partly shown, are named under the version, where
 * it stands: "knee.ext.distal", as its keyed elements are.
 */
function flattenVersions(
  id: string,
  node: SceneNode,
  comp: Component,
  versions: readonly VersionDrawing[],
  minText: number,
): { flat: Flattened; named: VersionNames } {
  const drawings = versions.map((v) => {
    const flat = flatten(
      id,
      group({ key: v.version.name }, [
        renderNode(node, comp, v.props, v.ctx, v.env),
      ]),
      v.env,
    );
    const { box } = measureHook(node.use, "bounds", () =>
      layoutBoxOf(node.use, comp, v.props, v.ctx, flat.box),
    );
    // The label, written about the origin and moved over the drawing
    // once the drawings are spaced.
    const said = v.version.label;
    const label =
      said === undefined || said === ""
        ? undefined
        : flatten(
            id,
            group({ key: v.version.name }, [
              text(said, {
                key: "versionLabel",
                size: versionLabelSize(v.ctx, minText),
                align: "center",
                valign: "bottom",
              }),
            ]),
            v.env,
          );
    const anchors =
      comp.anchors === undefined
        ? {}
        : measureHook(node.use, "anchors", () =>
            anchorsOf(node, comp, v.props, v.ctx),
          );
    let parts: Record<string, Box> = { ...flat.parts };
    if (comp.parts !== undefined) {
      refillLoopBudget();
      for (const [name, b] of Object.entries(
        measureHook(
          node.use,
          "parts",
          () => comp.parts?.(v.props, v.ctx) ?? {},
        ),
      )) {
        parts[name] = { x0: b[0], y0: b[1], x1: b[2], y1: b[3] };
      }
    }
    let shown: Record<string, number> = {};
    if (comp.shown !== undefined) {
      refillLoopBudget();
      shown = Object.fromEntries(
        Object.entries(
          measureHook(
            node.use,
            "shown",
            () => comp.shown?.(v.props, v.ctx) ?? {},
          ),
        )
          .filter(([, k]) => k < 1)
          .map(([k, n]) => [k, Math.max(0, n)]),
      );
    }
    // The parts flatten found are keyed under the version already.
    const prefix = `${v.version.name}.`;
    parts = Object.fromEntries(
      Object.entries(parts).map(([k, b]) => [
        k.startsWith(prefix) ? k : `${prefix}${k}`,
        b,
      ]),
    );
    return {
      v,
      flat,
      label,
      anchors,
      parts,
      shown,
      box: isEmpty(box) ? { x0: 0, y0: 0, x1: 0, y1: 0 } : box,
    };
  });
  // A step wide enough for the widest drawing or label, so labels never
  // run into each other.
  const step =
    Math.max(
      ...drawings.map((d) =>
        Math.max(
          boxWidth(d.box),
          d.label === undefined ? 0 : boxWidth(d.label.box),
        ),
      ),
    ) + VERSION_GAP;
  const top = Math.max(...drawings.map((d) => d.box.y1));
  const middle = (drawings.length - 1) / 2;
  const out: Flattened = {
    marks: [],
    box: EMPTY_BOX,
    parts: {},
    warnings: [],
  };
  const anchors: Record<string, Vec> = {};
  const shown: Record<string, number> = {};
  let box = EMPTY_BOX;
  drawings.forEach((d, i) => {
    const dx = (i - middle) * step;
    const shift = translate(dx, 0);
    const moved = new Map<Clip, Clip>();
    out.marks.push(...d.flat.marks.map((m) => moveMark(m, shift, moved)));
    out.warnings.push(...d.flat.warnings);
    let own = transformBox(shift, d.box);
    if (d.label !== undefined) {
      const over = translate((own.x0 + own.x1) / 2, top + VERSION_LABEL_GAP);
      out.marks.push(...d.label.marks.map((m) => moveMark(m, over)));
      own = union(own, transformBox(over, d.label.box));
    }
    const name = d.v.version.name;
    out.parts[name] = own;
    for (const [k, b] of Object.entries(d.parts)) {
      out.parts[k] = transformBox(shift, b);
    }
    for (const [k, [x, y]] of Object.entries(d.anchors)) {
      anchors[`${name}.${k}`] = [x + dx, y];
    }
    for (const [k, n] of Object.entries(d.shown)) {
      shown[`${name}.${k}`] = n;
    }
    box = union(box, own);
  });
  return {
    flat: { ...out, box },
    named: {
      anchors,
      ...(Object.keys(shown).length === 0 ? {} : { shown }),
      own: drawings[0]?.anchors ?? {},
    },
  };
}

/**
 * The size of a version's label in its node's units: VERSION_LABEL_SIZE,
 * or larger on a node drawn smaller, so it is never under `minText` in
 * the scene, as Callouts labels never are, whatever the node's scale.
 */
function versionLabelSize(ctx: RenderContext, minText: number): number {
  const m = ctx.placement();
  if (m === undefined) {
    return VERSION_LABEL_SIZE;
  }
  const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  return scale > 0
    ? Math.max(VERSION_LABEL_SIZE, minText / scale)
    : VERSION_LABEL_SIZE;
}

/**
 * What holds each node as a layer: the layout that arranges it, or else
 * the node it is declared "within". A loop of "within" is broken where
 * it is found, as it holds nothing.
 */
function layerHolders(
  nodes: readonly SceneNode[],
  arrangedBy: ReadonlyMap<string, string>,
  heldBy: ReadonlyMap<string, string>,
  byId: ReadonlyMap<string, SceneNode>,
): Map<string, string> {
  const holders = new Map<string, string>();
  const within = (n: SceneNode): string | undefined =>
    n.within !== undefined && n.within !== n.id && byId.has(n.within)
      ? n.within
      : undefined;
  // Whether a node is in a holder's layer already, by what holds it.
  const inside = (id: string, holder: string): boolean => {
    const seen = new Set<string>();
    for (let at: string | undefined = id; at !== undefined;) {
      if (at === holder) {
        return true;
      }
      if (seen.has(at)) {
        return false;
      }
      seen.add(at);
      const n = byId.get(at);
      at =
        arrangedBy.get(at) ??
        heldBy.get(at) ??
        (n === undefined ? undefined : within(n));
    }
    return false;
  };
  for (const n of nodes) {
    const box = within(n);
    const bundle = heldBy.get(n.id);
    // A part declared within a shape that the same holder holds stays
    // in that shape's layer, inside the holder's.
    const holder =
      arrangedBy.get(n.id) ??
      (bundle !== undefined && (box === undefined || !inside(box, bundle))
        ? bundle
        : box);
    if (holder !== undefined) {
      holders.set(n.id, holder);
    }
  }
  for (const id of [...holders.keys()]) {
    const seen = new Set([id]);
    for (let h = holders.get(id); h !== undefined; h = holders.get(h)) {
      if (h === id) {
        holders.delete(id);
        break;
      }
      if (seen.has(h)) {
        break;
      }
      seen.add(h);
    }
  }
  return holders;
}

/** What `layerMarks` reads of the scene. */
interface Layering {
  /** What holds each node as a layer (`layerHolders`). */
  readonly holders: ReadonlyMap<string, string>;
  readonly opacities: ReadonlyMap<string, number>;
  /** Whether a focus is set. */
  readonly focus: boolean;
  /** Whether a focus lights a node, in whole or in part. */
  readonly lit: (id: string) => boolean;
}

/**
 * Gives each node's marks the layers they are drawn in (`Mark.layers`):
 * the nodes that hold it (`layerHolders`), outermost first, then the
 * node. A node that holds others is a layer over everything it holds,
 * so its opacity reaches them, and then a layer over its own drawing
 * alone. A focus that leaves such a node and all it holds unlit dims
 * it there, once, as one picture; otherwise it dims each node it
 * leaves unlit, as one picture, and the unlit parts of a node lit in
 * part. Each mark's opacity becomes its own times its layers'. Returns
 * the holders that are translucent layers, whose nodes draw together
 * (`gathered`).
 */
function layerMarks(
  nodeMarks: Map<string, Mark[]>,
  bare: ReadonlyMap<Mark, { readonly opacity: number; readonly dim: number }>,
  dimmed: Map<Mark, number>,
  scene: Layering,
): Set<string> {
  const { holders, opacities } = scene;
  const opacity = (id: string) => opacities.get(id) ?? 1;
  const held = new Map<string, string[]>();
  for (const [id, holder] of holders) {
    held.set(holder, [...(held.get(holder) ?? []), id]);
  }
  // Whether a focus leaves a node and everything it holds unlit.
  const darkness = new Map<string, boolean>();
  const dark = (id: string): boolean => {
    let d = darkness.get(id);
    if (d === undefined) {
      d =
        scene.focus &&
        !scene.lit(id) &&
        (held.get(id) ?? []).every((item) => dark(item));
      darkness.set(id, d);
    }
    return d;
  };
  // Whether a holder around the node is dark, which dims it already.
  const inDark = (id: string): boolean => {
    const holder = holders.get(id);
    return holder !== undefined && (dark(holder) || inDark(holder));
  };
  // A holder's layer over all it holds, and the layers around it.
  const over = new Map<string, Layer>();
  const layerOver = (id: string): Layer => {
    let l = over.get(id);
    if (l === undefined) {
      const dims = dark(id) && !inDark(id);
      l = { id, opacity: opacity(id) * (dims ? FOCUS_DIM : 1) };
      over.set(id, l);
    }
    return l;
  };
  const chains = new Map<string, readonly Layer[]>();
  const around = (id: string): readonly Layer[] => {
    let c = chains.get(id);
    if (c === undefined) {
      const holder = holders.get(id);
      c = holder === undefined ? [] : [...around(holder), layerOver(holder)];
      chains.set(id, c);
    }
    return c;
  };
  const translucent = new Set<string>();
  for (const [id, marks] of nodeMarks) {
    const outer = around(id);
    const holds = held.has(id);
    const shaded = inDark(id);
    if (holds && layerOver(id).opacity < OPAQUE) {
      translucent.add(id);
    }
    // The layers by how much a focus dims the mark itself, shared by
    // the marks that share it.
    const stacks = new Map<number, readonly Layer[]>();
    // A stack and the element layers inside it, one list for the marks
    // that share both, so they draw as one run (`layerGroups`).
    const joined = new Map<readonly Layer[], Map<readonly Layer[], Layer[]>>();
    const withinStack = (
      stack: readonly Layer[],
      inner: readonly Layer[],
    ): readonly Layer[] => {
      let byInner = joined.get(stack);
      if (byInner === undefined) {
        byInner = new Map();
        joined.set(stack, byInner);
      }
      let l = byInner.get(inner);
      if (l === undefined) {
        l = [...stack, ...inner];
        byInner.set(inner, l);
      }
      return l;
    };
    const stackFor = (dim: number): readonly Layer[] => {
      let s = stacks.get(dim);
      if (s === undefined) {
        s = holds
          ? [
              ...outer,
              layerOver(id),
              { id, opacity: shaded || dark(id) ? 1 : dim },
            ]
          : [...outer, { id, opacity: opacity(id) * (shaded ? 1 : dim) }];
        stacks.set(dim, s);
      }
      return s;
    };
    nodeMarks.set(
      id,
      marks.map((m) => {
        const b = bare.get(m);
        if (b === undefined) {
          return m;
        }
        const stack = stackFor(b.dim);
        let all = b.opacity;
        for (const l of stack) {
          all *= l.opacity;
        }
        // The translucent elements of the node's own drawing are layers
        // inside its own, their opacity already in the mark's.
        const layers =
          m.layers === undefined ? stack : withinStack(stack, m.layers);
        const out: Mark = { ...m, opacity: all, layers };
        if (dimmed.delete(m) || shaded) {
          dimmed.set(out, FOCUS_DIM);
        }
        return out;
      }),
    );
  }
  return translucent;
}

/**
 * Nodes in draw order, with each translucent holder followed at once by
 * everything it holds of its z, so its layer is one run of marks and
 * draws as one picture. The rest keep their places.
 */
function gathered(
  nodes: readonly SceneNode[],
  translucent: ReadonlySet<string>,
  holders: ReadonlyMap<string, string>,
  zOf: (n: SceneNode) => number,
): SceneNode[] {
  if (translucent.size === 0) {
    return [...nodes];
  }
  const held = new Map<string, SceneNode[]>();
  for (const n of nodes) {
    const holder = holders.get(n.id);
    if (holder !== undefined) {
      held.set(holder, [...(held.get(holder) ?? []), n]);
    }
  }
  const out: SceneNode[] = [];
  const placed = new Set<string>();
  const pull = (n: SceneNode, z: number): void => {
    out.push(n);
    placed.add(n.id);
    for (const item of held.get(n.id) ?? []) {
      if (zOf(item) === z && !placed.has(item.id)) {
        pull(item, z);
      }
    }
  };
  for (const n of nodes) {
    if (placed.has(n.id)) {
      continue;
    }
    if (translucent.has(n.id)) {
      pull(n, zOf(n));
    } else {
      out.push(n);
      placed.add(n.id);
    }
  }
  return out;
}

/**
 * Nodes in draw order with each holder put in just before the first
 * node it holds, directly or through what it holds, outer holders
 * first, so its layer can be drawn as one run from there; and the z
 * each node draws at, a holder's being that first node's. A holder
 * that holds nothing drawn goes last.
 */
function withHolders(
  nodes: readonly SceneNode[],
  held: ReadonlyMap<string, readonly string[]>,
  holding: ReadonlyMap<string, readonly string[]>,
  heldBy: ReadonlyMap<string, string>,
  byId: ReadonlyMap<string, SceneNode>,
): { nodes: SceneNode[]; zOf: (n: SceneNode) => number } {
  if (held.size === 0) {
    return { nodes: [...nodes], zOf: (n) => n.z ?? 0 };
  }
  const at = new Map(nodes.map((n, i) => [n.id, i]));
  const nesting = (id: string): number => {
    let d = 0;
    const seen = new Set([id]);
    for (let h = heldBy.get(id); h !== undefined && !seen.has(h);) {
      seen.add(h);
      d++;
      h = heldBy.get(h);
    }
    return d;
  };
  const first = new Map<string, number>();
  for (const id of held.keys()) {
    const firsts = membersOf(id, holding)
      .map((m) => at.get(m))
      .filter((i): i is number => i !== undefined);
    first.set(id, firsts.length === 0 ? nodes.length : Math.min(...firsts));
  }
  const holders = [...held.keys()].sort(
    (a, b) => first.get(a)! - first.get(b)! || nesting(a) - nesting(b),
  );
  const out: SceneNode[] = [];
  const zs = new Map<string, number>();
  let k = 0;
  for (let i = 0; i <= nodes.length; i++) {
    while (k < holders.length && first.get(holders[k]!)! === i) {
      const id = holders[k++]!;
      out.push(byId.get(id)!);
      zs.set(id, nodes[i]?.z ?? 0);
    }
    if (i < nodes.length) {
      out.push(nodes[i]!);
    }
  }
  return { nodes: out, zOf: (n) => zs.get(n.id) ?? n.z ?? 0 };
}

/**
 * Every node a layout or a holder holds: the nodes it arranges or holds,
 * and theirs in turn when they are layouts or holders too.
 */
export function membersOf(
  id: string,
  arranged: ReadonlyMap<string, readonly string[]>,
  seen: Set<string> = new Set([id]),
): string[] {
  // A loop, each holding the other, is reported where it is found; it
  // is followed round once here.
  return (arranged.get(id) ?? []).flatMap((m) => {
    if (seen.has(m)) {
      return [];
    }
    seen.add(m);
    return [m, ...membersOf(m, arranged, seen)];
  });
}

/**
 * Layouts ordered so that each comes after every layout among the nodes
 * it arranges. A node belongs to one layout, so there is no cycle.
 */
function insideOut(
  layouts: readonly string[],
  arranged: ReadonlyMap<string, readonly string[]>,
): string[] {
  const todo = new Set(layouts);
  const out: string[] = [];
  const visit = (id: string): void => {
    if (!todo.delete(id)) {
      return;
    }
    for (const m of arranged.get(id) ?? []) {
      visit(m);
    }
    out.push(id);
  };
  for (const id of layouts) {
    visit(id);
  }
  return out;
}

/**
 * How a node refers to a name inside another, "nucleus.pore": placed
 * against it, naming it in a prop such as a Connector's end, or reading
 * it in an expression.
 */
interface NameRef {
  readonly name: string;
  readonly how: "place" | "names" | "reads";
  readonly prop?: string;
}

/**
 * Why a name inside a node does not resolve, as an issue's prop and
 * message, or undefined when it does. A node that failed to evaluate
 * is reported elsewhere, as a failed dependency.
 */
function unresolved(
  ref: NameRef,
  infos: ReadonlyMap<string, NodeInfo>,
  marks: ReadonlyMap<string, readonly Mark[]>,
): { prop?: string; message: string } | undefined {
  const { node, part } = splitPart(ref.name);
  const info = infos.get(node);
  if (info === undefined || part === undefined) {
    return undefined;
  }
  const away = info.absent?.(part);
  if (
    away === undefined &&
    (info.parts[part] !== undefined || info.anchors[part] !== undefined)
  ) {
    return undefined;
  }
  // Expressions also read a node's size and one coordinate of a point.
  if (ref.how === "reads" && ["x", "y", "width", "height"].includes(part)) {
    return undefined;
  }
  const what =
    ref.how === "place"
      ? `is placed relative to "${ref.name}"`
      : ref.how === "names"
        ? `names "${ref.name}"`
        : `reads @${ref.name}`;
  const own = marks.get(node) ?? [];
  if (away !== undefined) {
    return {
      ...(ref.prop === undefined ? {} : { prop: ref.prop }),
      message: `${what}, but ${absentPart(node, part, away)}; ${describeNames(info, own)}`,
    };
  }
  const ambiguous = ambiguousPath(own, node, part);
  if (ambiguous !== undefined) {
    return {
      ...(ref.prop === undefined ? {} : { prop: ref.prop }),
      message: `${what}, but ${ambiguous}`,
    };
  }
  // A keyed element named becomes a part only where it draws: one
  // clipped away wholly is there by name but has nowhere to be.
  if (!isPick(part) && elementMarks(own, node, part).length > 0) {
    return {
      ...(ref.prop === undefined ? {} : { prop: ref.prop }),
      message: `${what}, but "${node}.${part}" draws nothing here: all of it is clipped away, or it has no size, so there is nothing to point at; name a part that shows, or bring this one into view first; ${describeNames(info, own)}`,
    };
  }
  // Every key, not the runs a message shortens them to, so "S0" finds "s0".
  const names = [
    ...Object.keys(info.parts),
    ...Object.keys(info.anchors),
    ...elementKeysOf(own, node),
  ];
  const tex =
    info.component === "Math"
      ? `; to name a term, key it in the TeX with \\cssId{${part}}{…}`
      : "";
  if (isPick(part)) {
    return {
      ...(ref.prop === undefined ? {} : { prop: ref.prop }),
      message: `${what}, but no keyed element of "${node}" fits "${part}" and shows now ("*" stands for a number: "r*" picks among r0, r1, …); ${describeNames(info, own)}`,
    };
  }
  return {
    ...(ref.prop === undefined ? {} : { prop: ref.prop }),
    message: `${what}, but "${node}" has no part, anchor or keyed element "${part}"${suggest(part, names)}; ${describeNames(info, own)}${tex}`,
  };
}

/**
 * The marks a focus on parts of a node keeps lit: each part's keyed
 * element, or for a declared part such as a line of code, the marks
 * drawn inside its box, and for a part that is a hole, the shape it is
 * cut from (see groundOf). A name that is neither is an error, since a
 * focus that silently dims a whole node reads as a broken scene.
 */
function focusLit(
  id: string,
  parts: readonly string[] | undefined,
  info: NodeInfo,
  marks: readonly Mark[],
  issues: Issue[],
  optional: (part: string) => boolean = () => false,
  ringed: (part: string) => void = () => {},
): Set<Mark> | null {
  if (parts === undefined) {
    return null;
  }
  const lit = new Set<Mark>();
  for (const part of parts) {
    const found = partMarks(id, part, info, marks);
    if (typeof found === "string" && isBareAnchor(id, part, info, marks)) {
      // A point has no drawing to keep lit: a ring there shows it.
      ringed(part);
      continue;
    }
    if (typeof found === "string") {
      // A set of a layout's items lights the items, whether or not
      // the layout draws anything of its own for it.
      if (!optional(part)) {
        issues.push({ severity: "error", message: `focus: ${found}` });
      }
      continue;
    }
    for (const m of [...found, ...groundOf(found, marks)]) {
      lit.add(m);
    }
  }
  return lit;
}

/**
 * Whether a name inside a node is only an anchor, a point, with no part
 * or keyed element of the same name to draw it: what a focus or a pulse
 * marks with a ring.
 */
export function isBareAnchor(
  id: string,
  part: string,
  info: NodeInfo,
  marks: readonly Mark[],
): boolean {
  return (
    info.anchors[part] !== undefined &&
    info.parts[part] === undefined &&
    elementMarks(marks, id, part).length === 0
  );
}

/** The radius of the ring round an anchor, in scene units. */
export const ANCHOR_RING = 0.26;

/**
 * The ring a focus or a pulse draws round an anchor, a point with no
 * drawing of its own to light or swell: an outline in the emphasis
 * color, `scale` times its size, at `opacity`. It is the node's, keyed
 * by the anchor, but drawn over it and not part of it, so the camera
 * and the lint see the scene without it, as they do citation badges.
 */
export function anchorRing(
  id: string,
  part: string,
  at: Vec,
  fixed: boolean,
  scale = 1,
  opacity = 1,
): Mark {
  return {
    key: `${id}/${RING_KEY}/${part}`,
    node: id,
    path: circlePath(at[0], at[1], ANCHOR_RING * scale),
    matrix: IDENTITY,
    fill: null,
    stroke: RING_COLOR,
    width: 0.05,
    dash: null,
    opacity,
    cap: "round",
    join: "round",
    fixed,
  };
}

const RING_COLOR = parseColor("yellow");

/**
 * The marks of a part of a node, for emphasis: its keyed element's, or
 * those drawn inside a declared part's box. Or why there are none.
 */
export function partMarks(
  id: string,
  part: string,
  info: NodeInfo,
  marks: readonly Mark[],
): Mark[] | string {
  const away = info.absent?.(part);
  if (away !== undefined) {
    return `${absentPart(id, part, away)}; ${describeNames(info, marks)}`;
  }
  const ambiguous = ambiguousPath(marks, id, part);
  if (ambiguous !== undefined) {
    return ambiguous;
  }
  const element = elementMarks(marks, id, part);
  if (element.length > 0) {
    return element;
  }
  const box = info.parts[part];
  if (box !== undefined) {
    const inside = marksWithin(marks, id, box);
    if (inside.length > 0) {
      return inside;
    }
    return `"${id}.${part}" is a part with nothing drawn in it`;
  }
  if (info.anchors[part] !== undefined) {
    return `"${id}.${part}" is an anchor, a point with no drawing of its own: a focus or a pulse rings it, but this needs a part or a keyed element of "${id}"; ${describeNames(info, marks)}`;
  }
  const names = [...Object.keys(info.parts), ...elementKeysOf(marks, id)];
  return `"${id}" has no part or keyed element "${part}"${suggest(part, names)}; ${describeNames(info, marks)}`;
}

/** Why a part a name reaches for is not there now, and when it shows. */
function absentPart(id: string, part: string, why: string): string {
  return `"${id}.${part}" is not drawn now: ${why}`;
}

/**
 * Why a remove cannot take a part out of a node's drawing, or undefined
 * when it can. Only a keyed element of the drawing goes: a declared
 * part is a box laid over the drawing, and an anchor a point, so
 * neither has marks of its own to take away.
 */
export function unremovable(
  id: string,
  part: string,
  info: NodeInfo,
  marks: readonly Mark[],
): string | undefined {
  if (elementMarks(marks, id, part).length > 0) {
    return undefined;
  }
  const kind =
    info.parts[part] !== undefined
      ? "a part, a box laid over the drawing rather than a piece of it"
      : info.anchors[part] !== undefined
        ? "an anchor, a point with no drawing of its own"
        : undefined;
  return kind !== undefined
    ? `"${id}.${part}" is ${kind}; a remove takes away a keyed element of the drawing; ${describeNames(info, marks)}`
    : `"${id}" draws no keyed element "${part}"${suggest(part, elementKeysOf(marks, id))}; ${describeNames(info, marks)}`;
}

/**
 * Orders nodes into layers. A node comes in a later layer than every
 * node its props read, and in the same or a later layer than the nodes
 * it is placed against. Relations within a layer are solved together.
 */
function layer(
  nodes: readonly SceneNode[],
  reads: ReadonlyMap<string, ReadonlySet<string>>,
  placedBy: ReadonlyMap<string, ReadonlySet<string>>,
  issues: Issue[],
  broken: Set<string>,
): string[][] {
  const level = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const limit = nodes.length + 1;
  let changed = true;
  for (let round = 0; changed && round <= limit; round++) {
    changed = false;
    for (const n of nodes) {
      let l = level.get(n.id)!;
      for (const d of reads.get(n.id) ?? []) {
        l = Math.max(l, level.get(d)! + 1);
      }
      for (const d of placedBy.get(n.id) ?? []) {
        l = Math.max(l, level.get(d)!);
      }
      if (l !== level.get(n.id)) {
        level.set(n.id, Math.min(l, limit + 1));
        changed = true;
      }
    }
  }
  for (const n of nodes) {
    if (level.get(n.id)! > limit) {
      const cycle = [n.id, ...(reads.get(n.id) ?? [])].join(", ");
      issues.push({
        severity: "error",
        node: n.id,
        message: `its props read anchors in a cycle (${cycle}); some node must not depend on the others`,
      });
      broken.add(n.id);
    }
  }
  const layers: string[][] = [];
  for (const n of nodes) {
    const l = level.get(n.id)!;
    if (l <= limit) {
      (layers[l] ??= []).push(n.id);
    }
  }
  return layers.filter((l) => l !== undefined);
}

/**
 * Evaluates one expression a node is written with, failing with a
 * RenderError that names where it sits and what went wrong in it.
 */
function evaluateAt(src: string, env: Env, path: string): Value {
  try {
    const v = evalExpr(compileExpr(src), env);
    if (typeof v === "number" && !Number.isFinite(v)) {
      throw new ExprError(`evaluates to ${v}`);
    }
    return v;
  } catch (err) {
    throw new RenderError(exprMessage(src, err), path);
  }
}

/** Replaces every expression in a node's props with its value. */
function resolveProps(
  props: Readonly<Record<string, unknown>> | undefined,
  env: Env,
): unknown {
  const resolve = (value: unknown, path: string): unknown => {
    if (isExpression(value)) {
      return evaluateAt(value.$, env, path);
    }
    if (Array.isArray(value)) {
      return value.map((v, i) => resolve(v, `${path}[${i}]`));
    }
    if (typeof value === "object" && value !== null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        out[k] = resolve(v, path === "" ? k : `${path}.${k}`);
      }
      return out;
    }
    return value;
  };
  return resolve(props ?? {}, "");
}

/**
 * A node's opacity, from 0 to 1. Computed, it is clamped into that
 * range, since it often follows a param that runs past it, and a
 * comparison may give it, true showing the node and false hiding it.
 */
function resolveOpacity(node: SceneNode, env: Env): number {
  const o = node.opacity;
  if (!isExpression(o)) {
    return o ?? 1;
  }
  const v = evaluateAt(o.$, env, "opacity");
  if (typeof v === "boolean") {
    return v ? 1 : 0;
  }
  if (typeof v !== "number") {
    throw new RenderError(
      exprMessage(
        o.$,
        new ExprError(
          `gives ${describe(v)}, but opacity is a number from 0 (hidden) to 1, or a comparison such as "depth >= 3"`,
        ),
      ),
      "opacity",
    );
  }
  return Math.min(1, Math.max(0, v));
}

/**
 * A node's rotate in degrees, computed when it is an expression, so a
 * node can turn as a param moves it, as an egg spins on its way.
 */
function resolveRotate(r: number | Expression | undefined, env: Env): number {
  const v = isExpression(r) ? evaluateAt(r.$, env, "rotate") : (r ?? 0);
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new RenderError(
      isExpression(r)
        ? exprMessage(
            r.$,
            new ExprError(
              `gives ${describe(v)}, but rotate is a number of degrees, counter-clockwise`,
            ),
          )
        : `rotate must be a number of degrees, got ${JSON.stringify(r)}`,
      "rotate",
    );
  }
  return v;
}

/**
 * A node's relations with the expressions in them resolved: each
 * computed point must be [x, y] numbers and each computed number a
 * number. An expression where none may go, such as in a node's name,
 * is left for the layout to refuse, saying why.
 */
/**
 * Where a node sat "on" another goes: the anchor or part named, or the
 * other's "saddle", where a rider sits, or the middle of its top.
 */
function mountPoint(
  name: string,
  infos: ReadonlyMap<string, NodeInfo>,
): string {
  if (name.includes(".")) {
    return name;
  }
  return infos.get(name)?.anchors.saddle === undefined
    ? `${name}.top`
    : `${name}.saddle`;
}

/**
 * How much shows of the anchors a node is placed at, the least of
 * them, from 0 to 1: those its "origin" or "on" names, and those an
 * "origin" or "center" it computes reads (`@map.lima`). A node is where
 * such a point is, so a point that does not show, a place behind a
 * globe, takes the node with it. `shownOf` gives a node's anchors that
 * do not wholly show.
 */
function shownAt(
  node: SceneNode,
  shownOf: (id: string) => Readonly<Record<string, number>> | undefined,
): number {
  let least = 1;
  const at = (name: string) => {
    const dot = name.indexOf(".");
    if (dot > 0) {
      const v = shownOf(name.slice(0, dot))?.[name.slice(dot + 1)];
      if (v !== undefined) {
        least = Math.min(least, v);
      }
    }
  };
  for (const place of placesOf(node)) {
    if (typeof place !== "object" || place === null) {
      continue;
    }
    for (const key of ["origin", "on", "center"] as const) {
      const v = (place as Readonly<Record<string, unknown>>)[key];
      if (typeof v === "string" && key !== "center") {
        at(v);
      } else if (isExpression(v)) {
        try {
          for (const name of dependencies(parse(v.$)).names) {
            at(name);
          }
        } catch {
          // Resolving the place says what is wrong with it.
        }
      }
    }
  }
  return least;
}

function resolvePlaces(node: SceneNode, env: Env): SolvedPlace[] {
  const list = Array.isArray(node.place);
  return placesOf(node).map((place, j) => {
    // A beat is JSON: what is not a relation, the layout refuses.
    if (typeof place !== "object" || place === null) {
      return place;
    }
    let out: Record<string, unknown> | undefined;
    for (const [key, v] of Object.entries(place)) {
      if (!isExpression(v) || !COMPUTED_PLACE_KEYS.includes(key)) {
        continue;
      }
      const path = placePath(list, j, key);
      const value = evaluateAt(v.$, env, path);
      // An offset is a point beside "at", "inside" and "origin", and a
      // distance beside "align".
      const point =
        key === "origin" ||
        key === "center" ||
        (key === "offset" && !("with" in place));
      const ok = point
        ? Array.isArray(value) &&
          value.length === 2 &&
          value.every((n) => typeof n === "number")
        : typeof value === "number";
      if (!ok) {
        const want = point
          ? `a point [x, y]${key === "origin" ? `; to put the origin at a node's point, name it instead, "origin": "nucleus.pore"` : ""}`
          : "a number";
        throw new RenderError(
          exprMessage(
            v.$,
            new ExprError(`gives ${describe(value)}, but "${key}" is ${want}`),
          ),
          path,
        );
      }
      out ??= { ...place };
      out[key] = value;
    }
    return (out ?? place) as SolvedPlace;
  });
}

/**
 * Checks the rate each param that integrates one reads: that it names
 * params that exist, reads no node and no other integral, and gives a
 * number at the params as they stand. The player counts a rate it
 * cannot read as 0, so this is what tells the author.
 */
function checkIntegrals(
  defs: Readonly<Record<string, ParamDef>>,
  params: Readonly<Record<string, Value>>,
  failed: ReadonlySet<string>,
  issues: Issue[],
): void {
  for (const [name, def] of Object.entries(defs)) {
    const rate = integrandOf(def);
    if (rate === undefined) {
      continue;
    }
    try {
      const integrand = compileIntegrand(name, defs);
      // A derived param that failed has its own error already.
      if (failed.size === 0) {
        integrand.strict((p) => params[p]);
      }
    } catch (err) {
      issues.push({
        severity: "error",
        message: `param "${name}", integrating ${JSON.stringify(rate)}: ${messageOf(err)}`,
      });
    }
  }
}

/**
 * Computes the derived params into `params`, each after the derived
 * params it reads. A derived param that cannot be computed, because its
 * expression is wrong, reads a node or an unknown param, or is derived
 * from itself, is an error, and so is every node that reads it.
 *
 * Returns the ones that failed, and for each derived param every param
 * it reads, directly or through another, so reading it can count as
 * reading those.
 */
function deriveParams(
  defs: Readonly<Record<string, ParamDef>>,
  params: Record<string, Value>,
  issues: Issue[],
): {
  readonly failed: ReadonlySet<string>;
  readonly sources: ReadonlyMap<string, ReadonlySet<string>>;
} {
  const derived = new Map<string, DerivedParam>();
  for (const [name, def] of Object.entries(defs)) {
    if (isDerived(def)) {
      derived.set(name, def);
    }
  }
  const failed = new Set<string>();
  const sources = new Map<string, Set<string>>();
  if (derived.size === 0) {
    return { failed, sources };
  }
  const fail = (name: string, message: string): void => {
    failed.add(name);
    issues.push({
      severity: "error",
      message: `param "${name}", derived as ${JSON.stringify(derived.get(name)!.$)}: ${message}`,
    });
  };
  const exprs = new Map<string, Expr>();
  const reads = new Map<string, readonly string[]>();
  const known = Object.keys(defs);
  for (const [name, def] of derived) {
    let e: Expr;
    try {
      e = compileExpr(def.$);
    } catch (err) {
      fail(name, exprMessage(def.$, err));
      continue;
    }
    const deps = dependencies(e);
    const node = [...deps.nodes][0];
    if (node !== undefined) {
      fail(
        name,
        `reads @${node}, but a derived param reads only other params, which are known before any node is drawn; compute the point in the prop that needs it`,
      );
      continue;
    }
    const unknown = [...deps.params].find((p) => !known.includes(p));
    if (unknown !== undefined) {
      fail(name, `reads unknown param "${unknown}"${suggest(unknown, known)}`);
      continue;
    }
    exprs.set(name, e);
    reads.set(name, [...deps.params]);
  }
  // Depth first, so each is computed after those it reads; a derived
  // param met again while its own reads are still being visited is in
  // a cycle.
  const state = new Map<string, "visiting" | "done">();
  const visit = (name: string, trail: readonly string[]): void => {
    if (state.get(name) === "done") {
      return;
    }
    if (state.get(name) === "visiting") {
      const cycle = [...trail.slice(trail.indexOf(name)), name];
      for (const p of cycle) {
        if (!failed.has(p)) {
          fail(
            p,
            `is derived from itself, through ${cycle.map((c) => `"${c}"`).join(" → ")}; one of them must be an ordinary param`,
          );
        }
      }
      return;
    }
    if (failed.has(name)) {
      return;
    }
    state.set(name, "visiting");
    const own = new Set<string>();
    for (const p of reads.get(name) ?? []) {
      own.add(p);
      if (derived.has(p)) {
        visit(p, [...trail, name]);
        for (const q of sources.get(p) ?? []) {
          own.add(q);
        }
      }
    }
    state.set(name, "done");
    sources.set(name, own);
    if (failed.has(name)) {
      return;
    }
    const broken = (reads.get(name) ?? []).find((p) => failed.has(p));
    if (broken !== undefined) {
      fail(name, `reads "${broken}", which could not be derived`);
      return;
    }
    try {
      const v = evalExpr(exprs.get(name)!, {
        param: (p) => params[p],
        ref: () => {
          throw new ExprError("a derived param cannot read nodes");
        },
      });
      if (typeof v === "number" && !Number.isFinite(v)) {
        throw new ExprError(`evaluates to ${v}`);
      }
      params[name] = v;
    } catch (err) {
      fail(name, exprMessage(derived.get(name)!.$, err));
    }
  };
  for (const name of derived.keys()) {
    visit(name, []);
  }
  return { failed, sources };
}

/**
 * Reads `@id.path`, `@id[k].path` (the item at index `k` of a layout,
 * from 0), or `@id.name(k).path` (a numbered name the component
 * declares, such as a Code node's line k). An index between two whole
 * numbers reads between their neighbors.
 */
function readRef(
  id: string,
  path: readonly string[],
  at: RefIndex | undefined,
  infos: ReadonlyMap<string, NodeInfo>,
  arranged: ReadonlyMap<string, readonly string[]>,
  library: Library,
): Value {
  if (at?.item !== undefined) {
    const k = at.item;
    const items = arranged.get(id);
    const component = infos.get(id)?.component ?? "node";
    if (items === undefined) {
      throw new ExprError(
        `@${id}[…] reads an item of a layout, but "${id}" is a ${component}, which arranges none; index a Row, Column, Grid or another layout by its items`,
      );
    }
    const shown = `@${id}[${formatNumber(k)}]`;
    if (k < -1e-9 || k > items.length - 1 + 1e-9) {
      throw new ExprError(
        items.length === 0
          ? `${shown}: "${id}" arranges no items`
          : `${shown}: "${id}" arranges ${items.length} item${items.length === 1 ? "" : "s"}, so its index runs from 0 to ${items.length - 1}`,
      );
    }
    const rest = at.call === undefined ? undefined : { call: at.call };
    return between(
      k,
      (n) => readRef(items[n]!, path, rest, infos, arranged, library),
      shown,
    );
  }
  if (at?.call !== undefined) {
    const { name, arg } = at.call;
    const info = infos.get(id);
    if (info === undefined) {
      throw new ExprError(`reads @${id}, which failed to evaluate`);
    }
    const families = library.get(info.component)?.indexed ?? {};
    const family = families[name];
    if (family === undefined) {
      const own = Object.keys(families);
      throw new ExprError(
        own.length === 0
          ? `@${id}.${name}(…): a ${info.component} has no numbered names to read by number; Code's line(n) does, and a layout's items by @id[n]`
          : `@${id}.${name}(…): a ${info.component} reads ${own.map((f) => `${f}(n)`).join(" and ")} by number${suggest(name, own)}`,
      );
    }
    const {
      prefix,
      per = 1,
      hold = false,
    } = typeof family === "string" ? { prefix: family } : family;
    const shown = `@${id}.${name}(${formatNumber(arg)})`;
    const pattern = new RegExp(`^${prefix}(\\d+)$`);
    const numbers = [...Object.keys(info.anchors), ...Object.keys(info.parts)]
      .map((n) => pattern.exec(n)?.[1])
      .filter((n) => n !== undefined)
      .map(Number);
    const index =
      hold && numbers.length > 0
        ? Math.min(
            Math.max(...numbers),
            Math.max(Math.min(...numbers), arg * per),
          )
        : arg * per;
    // Said in the numbers the author reads by, not the names'.
    const read = (n: number) => formatNumber(n / per);
    return between(
      index,
      (n) => {
        const named = `${prefix}${n}`;
        if (
          info.anchors[named] === undefined &&
          info.parts[named] === undefined
        ) {
          throw new ExprError(
            numbers.length === 0
              ? `${shown}: "${id}" has no ${name} ${read(n)}, nor any ${name}`
              : `${shown}: "${id}" has no ${name} ${read(n)}; it has ${name} ${read(Math.min(...numbers))} to ${read(Math.max(...numbers))}`,
          );
        }
        return readAnchor(id, [named, ...path], infos);
      },
      shown,
    );
  }
  return readAnchor(id, path, infos);
}

/**
 * A blend's starting props with the given keys already at their end:
 * what a layout holds, and how, which change at once rather than
 * interpolating, so the rest of its props still blend.
 */
function settled(from: unknown, to: unknown, keys: readonly string[]): unknown {
  if (
    keys.length === 0 ||
    typeof from !== "object" ||
    from === null ||
    typeof to !== "object" ||
    to === null
  ) {
    return from;
  }
  const now = to as Record<string, unknown>;
  const was: Record<string, unknown> = { ...from };
  for (const key of keys) {
    if (key in now) {
      was[key] = now[key];
    } else {
      delete was[key];
    }
  }
  return was;
}

/**
 * Interpolates two resolved prop values: numbers, lists of the same
 * length, colors, and objects with the same keys. Anything else that
 * differs cannot interpolate, and `ok` is false.
 */
export function lerpValue(
  a: unknown,
  b: unknown,
  t: number,
): { ok: true; value: unknown } | { ok: false } {
  if (a === b) {
    return { ok: true, value: b };
  }
  if (typeof a === "number" && typeof b === "number") {
    return { ok: true, value: a + (b - a) * t };
  }
  if (typeof a === "string" && typeof b === "string") {
    try {
      return {
        ok: true,
        value: formatColor(lerpColor(parseColor(a), parseColor(b), t)),
      };
    } catch {
      return { ok: false };
    }
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { ok: false };
    }
    const out: unknown[] = [];
    for (let i = 0; i < a.length; i++) {
      const r = lerpValue(a[i], b[i], t);
      if (!r.ok) {
        return r;
      }
      out.push(r.value);
    }
    return { ok: true, value: out };
  }
  if (
    typeof a === "object" &&
    a !== null &&
    typeof b === "object" &&
    b !== null
  ) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length || ka.some((k) => !(k in b))) {
      return { ok: false };
    }
    const out: Record<string, unknown> = {};
    for (const k of kb) {
      const r = lerpValue(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        t,
      );
      if (!r.ok) {
        return r;
      }
      out[k] = r.value;
    }
    return { ok: true, value: out };
  }
  return { ok: false };
}

const BOX_POINTS = [
  "center",
  "top",
  "bottom",
  "left",
  "right",
  "topLeft",
  "topRight",
  "bottomLeft",
  "bottomRight",
] as const;

export function boxPoint(box: Box, name: string): Vec | undefined {
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  switch (name) {
    case "center":
      return [cx, cy];
    case "top":
      return [cx, box.y1];
    case "bottom":
      return [cx, box.y0];
    case "left":
      return [box.x0, cy];
    case "right":
      return [box.x1, cy];
    case "topLeft":
      return [box.x0, box.y1];
    case "topRight":
      return [box.x1, box.y1];
    case "bottomLeft":
      return [box.x0, box.y0];
    case "bottomRight":
      return [box.x1, box.y0];
    default:
      return undefined;
  }
}

/**
 * Reads `@id.path`: a box point, a component anchor (one with a dot in
 * its name too, `@c.R1.a`), a TeX term (its center, or a point of its
 * box), `width` or `height`, and optionally a trailing `.x` or `.y`.
 */
function readAnchor(
  id: string,
  path: readonly string[],
  infos: ReadonlyMap<string, NodeInfo>,
): Value {
  const info = infos.get(id);
  if (info === undefined) {
    throw new ExprError(`reads @${id}, which failed to evaluate`);
  }
  let rest = [...path];
  const last = rest[rest.length - 1];
  const component = last === "x" ? 0 : last === "y" ? 1 : -1;
  if (component >= 0) {
    rest = rest.slice(0, -1);
  }
  let v: Value | undefined;
  const [first, second, ...more] = rest;
  // An anchor whose name has a dot of its own, as a circuit's terminal
  // "R1.a" does, read whole.
  const dotted = rest.length > 1 ? info.anchors[rest.join(".")] : undefined;
  if (dotted !== undefined) {
    v = dotted;
  } else if (first === undefined) {
    v = info.anchors.center;
  } else if (more.length > 0) {
    v = undefined;
  } else if (first === "width" && second === undefined) {
    v = boxWidth(info.box);
  } else if (first === "height" && second === undefined) {
    v = boxHeight(info.box);
  } else if (second === undefined) {
    v =
      info.anchors[first] ??
      (info.parts[first] && boxPoint(info.parts[first], "center"));
  } else if (info.parts[first] !== undefined) {
    v = boxPoint(info.parts[first], second);
  }
  if (v === undefined) {
    const names = [
      ...Object.keys(info.anchors),
      ...Object.keys(info.parts),
      "width",
      "height",
    ];
    throw new ExprError(
      `@${id} has no anchor "${rest.join(".")}"; it has ${names.join(", ")}`,
    );
  }
  if (component >= 0) {
    if (!Array.isArray(v)) {
      throw new ExprError(
        `@${[id, ...path].join(".")}: "${rest.join(".")}" is a number, not a point`,
      );
    }
    return (v as readonly Value[])[component]!;
  }
  return v;
}

/**
 * Turns a box about its center by `degrees`, counter-clockwise: how a
 * node with "rotate" turns before it is scaled and placed.
 */
/**
 * Where a node riding a path is on it: the point, and with "orient" the
 * direction the path runs there, in degrees counter-clockwise.
 */
interface Along {
  readonly point: Vec;
  readonly angle?: number;
}

/**
 * Resolves an "along" relation against the frame drawn so far: the path
 * it names, as the other node draws it now, and the point the param
 * puts the rider at, or why it cannot be found, for the author.
 */
function resolveAlong(
  place: Extract<SolvedPlace, { along: unknown }>,
  params: Readonly<Record<string, Value>>,
  infos: ReadonlyMap<string, NodeInfo>,
  nodeMarks: ReadonlyMap<string, readonly Mark[]>,
): Along | string {
  const example = `{"along": "track.groove", "param": "s", "orient"?: true}`;
  const names = typeof place.along === "string" ? [place.along] : place.along;
  if (
    !Array.isArray(names) ||
    names.length === 0 ||
    !names.every((n) => typeof n === "string")
  ) {
    return `place "along" names a path to ride, a keyed element of another node ("track.groove") or a list of its points ("track.a", "track.b", …): ${example}`;
  }
  if (typeof place.param !== "string") {
    return `place "along" needs "param", a number param saying how far along: 0 at the path's start, 1 at its end: ${example}`;
  }
  if (place.orient !== undefined && typeof place.orient !== "boolean") {
    return `place "along": "orient" is true, to turn the node to face along the path, or false`;
  }
  if (!(place.param in params)) {
    return `place "along" reads unknown param "${place.param}"${suggest(place.param, Object.keys(params))}`;
  }
  const s = params[place.param];
  if (typeof s !== "number" || !Number.isFinite(s)) {
    return `place "along" reads param "${place.param}", which is ${JSON.stringify(s)}; it needs a number, 0 at the path's start and 1 at its end`;
  }
  let path: Path;
  if (names.length === 1) {
    const found = drawnPath(names[0]!, infos, nodeMarks);
    if (typeof found === "string") {
      return found;
    }
    path = found;
  } else {
    const points: Vec[] = [];
    for (const name of names) {
      const at = pointOf(name, infos, nodeMarks);
      if (at === undefined) {
        return `place "along" lists "${name}", which is no point of the drawing: name anchors, parts or keyed elements, whose centers it joins`;
      }
      points.push(at);
    }
    path = polylinePath(points);
  }
  // A closed path goes round again past 1; an open one stops at its ends.
  const closed = path.every((sub) => sub.closed);
  const f = closed ? s - Math.floor(s) : Math.max(0, Math.min(1, s));
  const point = pointAt(path, f);
  if (point === null) {
    return `place "along": "${names.join('", "')}" has no length to ride`;
  }
  if (place.orient !== true) {
    return { point };
  }
  const h = 1e-3;
  const a = pointAt(
    path,
    closed ? f - h - Math.floor(f - h) : Math.max(0, f - h),
  );
  const b = pointAt(path, closed ? (f + h) % 1 : Math.min(1, f + h));
  if (a === null || b === null || (a[0] === b[0] && a[1] === b[1])) {
    return { point, angle: 0 };
  }
  return {
    point,
    angle: (libm.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
  };
}

/**
 * What the picking names the given nodes give in their node props pick
 * in `frame`, the scene as it stands once the step naming them has
 * happened: "helix.r*" to "helix.r7", the rung of r0, r1, … that shows
 * most then (see pickElement). A session stores the picked name in the
 * beat, so a label keeps to that part as it turns afterward, rather
 * than leaping to another. A name that picks nothing is left out, for
 * the evaluator to report as it reports any name it cannot find.
 */
export function picksIn(
  scene: Scene,
  frame: Frame,
  library: Library,
  ids: readonly string[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const node of scene.nodes) {
    if (!ids.includes(node.id)) {
      continue;
    }
    for (const path of library.get(node.use)?.nodeProps ?? []) {
      for (const { value } of nodeNamesIn(node.props ?? {}, path)) {
        const { node: target, part } = splitPart(value);
        if (part === undefined || !isPick(part) || value in out) {
          continue;
        }
        const key = pickElement(frame.marks, target, part);
        if (key !== undefined) {
          out[value] = `${target}.${key}`;
        }
      }
    }
  }
  return out;
}

/**
 * Where a param that moves a rider along a path must stand for the rider
 * to stop nearest a named point: the pellet stopping in the glandular
 * stomach, "to": "@owl.prov", without working out 0.75 by hand. Read
 * from `frame`, the scene as it stands when the animation starts, with
 * the nodes that ride by `param`, which must share one path. The value
 * keeps the rider where it is on a closed path's lap. A string is why
 * there is no such value, for the author.
 */
export function nearestAlong(
  scene: Scene,
  frame: Frame,
  param: string,
  name: string,
): { value: number; distance: number } | string {
  const target = `"to": "@${name}"`;
  const riders = scene.nodes.flatMap((n) =>
    placesOf(n).flatMap((p) =>
      "along" in p && p.param === param ? [{ id: n.id, along: p.along }] : [],
    ),
  );
  if (riders.length === 0) {
    return `${target} stops "${param}" where the node riding a path by it comes nearest "${name}", but no node rides one by "${param}"; give "to" a number, or place a node {"along": "track.groove", "param": "${param}"}`;
  }
  const ways = [...new Set(riders.map((r) => JSON.stringify(r.along)))];
  if (ways.length > 1) {
    return `${target}: ${riders.map((r) => `"${r.id}"`).join(" and ")} ride different paths by "${param}", so no one value stops them all nearest "${name}"; give "to" a number`;
  }
  const nodeMarks = new Map<string, Mark[]>();
  for (const m of frame.marks) {
    const list = nodeMarks.get(m.node);
    if (list === undefined) {
      nodeMarks.set(m.node, [m]);
    } else {
      list.push(m);
    }
  }
  const at = pointOf(name, frame.nodes, nodeMarks);
  if (at === undefined) {
    return `${target} names no point of the drawing; name an anchor, a part or a keyed element, such as "owl.prov"`;
  }
  const along = riders[0]!.along;
  const names = typeof along === "string" ? [along] : along;
  let path: Path;
  if (names.length === 1) {
    const found = drawnPath(names[0]!, frame.nodes, nodeMarks);
    if (typeof found === "string") {
      return found;
    }
    path = found;
  } else {
    const points: Vec[] = [];
    for (const n of names) {
      const p = pointOf(n, frame.nodes, nodeMarks);
      if (p === undefined) {
        return `${target}: the path "${param}" moves along lists "${n}", which is no point of the drawing`;
      }
      points.push(p);
    }
    path = polylinePath(points);
  }
  // The fraction of the way along the path nearest the point: a fine
  // sweep, then a closer look about the best of it.
  const gap = (f: number): number => {
    const p = pointAt(path, f);
    return p === null ? Infinity : Math.hypot(p[0] - at[0], p[1] - at[1]);
  };
  const n = 400;
  let best = 0;
  for (let k = 1; k <= n; k++) {
    if (gap(k / n) < gap(best)) {
      best = k / n;
    }
  }
  let lo = Math.max(0, best - 1 / n);
  let hi = Math.min(1, best + 1 / n);
  for (let k = 0; k < 40; k++) {
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    if (gap(a) <= gap(b)) {
      hi = b;
    } else {
      lo = a;
    }
  }
  const f = (lo + hi) / 2;
  if (!Number.isFinite(gap(f))) {
    return `${target}: the path "${param}" moves along has no length to stop on`;
  }
  // On a closed path the param counts laps; stop on the lap it is on.
  const closed = path.every((sub) => sub.closed);
  const now = paramValue(scene.params[param]);
  const lap = closed && typeof now === "number" ? Math.floor(now) : 0;
  return { value: Math.round((lap + f) * 1e4) / 1e4, distance: gap(f) };
}

/**
 * The path a name stands for, in scene space: the longest path a keyed
 * element draws ("track.groove"), or a whole node's longest. Drawn or
 * not, so a guide path drawn at opacity 0 serves.
 */
function drawnPath(
  name: string,
  infos: ReadonlyMap<string, NodeInfo>,
  nodeMarks: ReadonlyMap<string, readonly Mark[]>,
): Path | string {
  const { node, part } = splitPart(name);
  const info = infos.get(node);
  const own = nodeMarks.get(node) ?? [];
  if (info === undefined) {
    return `place "along" names "${name}", but "${node}" is not drawn`;
  }
  const chosen = (part === undefined ? own : elementMarks(own, node, part))
    .filter((m) => m.glyph === undefined)
    .map((m) => transformPath(m.path, m.matrix))
    .filter((p) => pathLength(p) > 0);
  if (chosen.length > 0) {
    return chosen.reduce((a, b) => (pathLength(b) > pathLength(a) ? b : a));
  }
  const what =
    part === undefined
      ? `"${node}" draws no path`
      : info.anchors[part] !== undefined
        ? `"${name}" is an anchor, a single point`
        : info.parts[part] !== undefined
          ? `"${name}" is a part, a box with no path of its own`
          : `"${name}" draws no path`;
  return `place "along" follows a drawn path, but ${what}; name a keyed element that draws the path, as a line or curve keyed "groove", or a list of points to join, such as ["${node}.a", "${node}.b"]`;
}

/** A name's point: an anchor, or the center of a part, element or node. */
function pointOf(
  name: string,
  infos: ReadonlyMap<string, NodeInfo>,
  nodeMarks: ReadonlyMap<string, readonly Mark[]>,
): Vec | undefined {
  const { node, part } = splitPart(name);
  const info = infos.get(node);
  if (info === undefined) {
    return undefined;
  }
  const center = (b: Box): Vec => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  if (part === undefined) {
    return center(info.box);
  }
  const anchor = info.anchors[part];
  if (anchor !== undefined) {
    return anchor;
  }
  const box =
    info.parts[part] ??
    marksBox(elementMarks(nodeMarks.get(node) ?? [], node, part));
  return box === undefined ? undefined : center(box);
}

/**
 * A node's layout box, in its component's own coordinates: the bounds()
 * its component declares, else the box of what it draws (`drawn`, the
 * flattened drawing's box, which keeps parts at opacity 0 and text's
 * line boxes). Everything that places or sizes a node goes by this box,
 * turned where the node is turned: its relations, its size, a fit, the
 * layout that arranges it, and the readout's "box".
 */
function layoutBoxOf(
  use: string,
  comp: Component,
  props: unknown,
  ctx: RenderContext,
  drawn: Box,
): { box: Box; declared: boolean } {
  if (comp.bounds === undefined) {
    return { box: drawn, declared: false };
  }
  let b: readonly number[];
  try {
    refillLoopBudget();
    b = comp.bounds(props, ctx);
  } catch (err) {
    throw new RenderError(
      `${use} threw computing its bounds: ${messageOf(err)}`,
    );
  }
  if (
    b.length !== 4 ||
    !b.every(Number.isFinite) ||
    b[0]! > b[2]! ||
    b[1]! > b[3]!
  ) {
    throw new RenderError(
      `${use}: bounds must be [x0, y0, x1, y1] with x0 <= x1 and y0 <= y1`,
    );
  }
  return {
    box: { x0: b[0]!, y0: b[1]!, x1: b[2]!, y1: b[3]! },
    declared: true,
  };
}

/**
 * Why a node arranged by a layout is not the width or height it asks
 * for, when a fit or a fill on a layout around it shrank it to clear
 * the frame: a node placed on its own always is, but an item is sized
 * in its layout's units, which a fit shrinks with everything it holds.
 * A size the author gave the layout itself ({"scale": 0.5}) shrinks
 * its items as the guide says, and is not warned of.
 */
function unmetSize(
  id: string,
  drawn: ReadonlyMap<string, Drawn>,
  infos: ReadonlyMap<string, NodeInfo>,
  solved: ReadonlyMap<string, readonly SolvedPlace[]>,
  arrangedBy: ReadonlyMap<string, string>,
): string | undefined {
  const size = solved.get(id)?.find(isSize);
  const own = drawn.get(id)?.box;
  const info = infos.get(id);
  if (
    size === undefined ||
    "scale" in size ||
    own === undefined ||
    info === undefined ||
    !arrangedBy.has(id)
  ) {
    return undefined;
  }
  const [key, asked, span] =
    "width" in size
      ? (["width", size.width, boxWidth(own)] as const)
      : (["height", size.height, boxHeight(own)] as const);
  const got = span * info.scale;
  if (!(asked > 0) || Math.abs(got - asked) <= 1e-3 * asked) {
    return undefined;
  }
  for (let at = arrangedBy.get(id); at !== undefined; at = arrangedBy.get(at)) {
    const bound = solved
      .get(at)
      ?.find((p) => typeof p === "object" && ("fit" in p || "fill" in p));
    const scale = infos.get(at)?.scale ?? 1;
    if (bound !== undefined && scale < 1 - 1e-6) {
      const how = "fit" in bound ? "fit" : "fill";
      return `its {"${key}": ${formatNumber(asked)}} comes out ${formatNumber(Number(got.toFixed(2)))} ${key === "width" ? "wide" : "tall"}: {"${how}": true} on "${at}", which arranges it, shrinks "${at}" and all it holds to ${formatNumber(Number(scale.toFixed(2)))} of its size to clear the frame's edges and the captions; to keep it ${formatNumber(asked)}, give "${at}" more room or less to hold`;
    }
  }
  return undefined;
}

function turnAbout(box: Box, degrees: number): Matrix {
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  return multiply(
    translate(cx, cy),
    multiply(rotateMatrix((degrees * Math.PI) / 180), translate(-cx, -cy)),
  );
}

/** A node's info in scene space, given the matrix that places it. */
function place(
  node: SceneNode,
  d: {
    box: Box;
    parts: Record<string, Box>;
    anchors: Record<string, Vec>;
    shown?: Record<string, number>;
    absent?: (part: string) => string | undefined;
    control?: Control;
    sound?: Sound;
    link?: string;
  },
  m: Matrix,
  scale: number,
): NodeInfo {
  const box = transformBox(m, d.box);
  const cite = citationOf(node.cite, node.confidence);
  const anchors: Record<string, Vec> = {};
  for (const name of BOX_POINTS) {
    anchors[name] = boxPoint(box, name)!;
  }
  for (const [name, p] of Object.entries(d.anchors)) {
    anchors[name] = apply(m, p[0], p[1]);
  }
  const parts: Record<string, Box> = {};
  for (const [name, b] of Object.entries(d.parts)) {
    parts[name] = transformBox(m, b);
  }
  return {
    id: node.id,
    component: node.use,
    box,
    anchors,
    parts,
    scale,
    fixed: node.fixed === true,
    ...(d.shown === undefined ? {} : { shown: d.shown }),
    ...(d.absent === undefined ? {} : { absent: d.absent }),
    ...(d.control === undefined ? {} : { control: d.control }),
    ...(d.sound === undefined ? {} : { sound: d.sound }),
    ...(d.link === undefined ? {} : { link: d.link }),
    ...(cite === undefined ? {} : { cite }),
  };
}

/** Resolves a node's orbit against its params. */
function withOrbit(
  node: SceneNode,
  info: NodeInfo,
  defs: Readonly<Record<string, ParamDef>>,
  params: Readonly<Record<string, Value>>,
  issues: Issue[],
): NodeInfo {
  const orbit = node.orbit;
  if (orbit === undefined) {
    return info;
  }
  const handle = (
    role: string,
    name: string | undefined,
  ): ParamHandle | undefined | null => {
    if (name === undefined) {
      return undefined;
    }
    const def = defs[name];
    if (isDerived(def)) {
      issues.push({
        severity: "error",
        node: node.id,
        message: `orbit: ${derivedRefusal(name, def, "orbit")}`,
      });
      return null;
    }
    if (def === undefined || typeof def.value !== "number") {
      issues.push({
        severity: "error",
        node: node.id,
        message: `orbit: ${role} "${name}" must be a number param declared in the beat's "params"`,
      });
      return null;
    }
    if (isClock(def)) {
      issues.push({
        severity: "error",
        node: node.id,
        message: `orbit: ${clockRefusal(name, "orbit", def)}`,
      });
      return null;
    }
    const value = params[name];
    return {
      param: name,
      value: typeof value === "number" ? value : def.value,
      ...(def.min === undefined ? {} : { min: def.min }),
      ...(def.max === undefined ? {} : { max: def.max }),
    };
  };
  const yaw = handle("yaw", orbit.yaw);
  const pitch = handle("pitch", orbit.pitch);
  const zoom = handle("zoom", orbit.zoom);
  if (yaw == null || pitch === null || zoom === null) {
    return info;
  }
  return {
    ...info,
    orbit: {
      yaw,
      ...(pitch === undefined ? {} : { pitch }),
      ...(zoom === undefined ? {} : { zoom }),
    },
  };
}

/**
 * Resolves a node's drag against its param and its anchors. The anchor
 * may be a keyed element of its drawing, or a declared part, which the
 * pointer then holds by its middle as drawn: it becomes an anchor.
 */
function withDrag(
  node: SceneNode,
  info: NodeInfo,
  marks: readonly Mark[],
  defs: Readonly<Record<string, ParamDef>>,
  params: Readonly<Record<string, Value>>,
  issues: Issue[],
): NodeInfo {
  const drag = node.drag;
  if (drag === undefined) {
    return info;
  }
  const def = defs[drag.param];
  if (isDerived(def)) {
    issues.push({
      severity: "error",
      node: node.id,
      message: `drag: ${derivedRefusal(drag.param, def, "drag")}`,
    });
    return info;
  }
  if (isClock(def)) {
    issues.push({
      severity: "error",
      node: node.id,
      message: `drag: ${clockRefusal(drag.param, "drag", def)}`,
    });
    return info;
  }
  if (
    def === undefined ||
    typeof def.value !== "number" ||
    typeof def.min !== "number" ||
    typeof def.max !== "number" ||
    !(def.max > def.min)
  ) {
    issues.push({
      severity: "error",
      node: node.id,
      message: `drag: "${drag.param}" must be a number param with "min" and "max" (min < max)`,
    });
    return info;
  }
  const anchor = drag.anchor ?? "center";
  let anchors = info.anchors;
  if (anchors[anchor] === undefined) {
    const part = info.parts[anchor];
    if (part === undefined) {
      const drawn = elementMarks(marks, node.id, anchor).length > 0;
      issues.push({
        severity: "error",
        node: node.id,
        prop: "drag.anchor",
        message: drawn
          ? `drag: "${node.id}.${anchor}" draws nothing here (all of it is clipped away), so there is no point to hold; name a point or part that shows`
          : `drag: "${node.id}" has no anchor, part or keyed element "${anchor}"${suggest(anchor, [...Object.keys(anchors), ...Object.keys(info.parts), ...elementKeysOf(marks, node.id)])}; give a point of the box (center, top, …), or ${describeNames(info, marks)}`,
      });
      return info;
    }
    anchors = {
      ...anchors,
      [anchor]: [(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2],
    };
  }
  const value = params[drag.param];
  return {
    ...info,
    anchors,
    drag: {
      param: drag.param,
      anchor,
      value: typeof value === "number" ? value : def.value,
      min: def.min,
      max: def.max,
      step: def.step ?? niceStep(def.max - def.min),
      label: def.label ?? drag.param,
    },
  };
}

/**
 * Resolves a node's click against its param: what a click does, the
 * value it does it to, and the range it keeps within.
 */
function withClick(
  node: SceneNode,
  info: NodeInfo,
  defs: Readonly<Record<string, ParamDef>>,
  params: Readonly<Record<string, Value>>,
  issues: Issue[],
): NodeInfo {
  const click = node.click;
  if (click === undefined) {
    return info;
  }
  const fail = (message: string): NodeInfo => {
    issues.push({ severity: "error", node: node.id, message });
    return info;
  };
  const name = click.param;
  if (name === undefined) {
    // A click that only plays changes no param.
    return click.play === undefined
      ? fail(
          `click: say which param a click changes, {"param": "a", "add": 0.1}, or what it plays, {"play": true}`,
        )
      : info;
  }
  const def = defs[name];
  if (def === undefined) {
    return fail(
      `click: there is no param "${name}"; declare it in the beat's "params"`,
    );
  }
  if (isDerived(def)) {
    return fail(`click: ${derivedRefusal(name, def, "a click")}`);
  }
  const current = params[name];
  const value =
    typeof current === typeof def.value
      ? (current as number | boolean)
      : def.value;
  const shown = def.label ?? name;
  const said = (does: string): string => click.label ?? `${node.id}: ${does}`;
  const verbs = (["add", "set", "toggle"] as const).filter(
    (k) => click[k] !== undefined,
  );
  if (integrandOf(def) !== undefined) {
    return fail(`click: ${clockRefusal(name, "a click", def)}`);
  }
  if (isClock(def)) {
    if (verbs.length > 0) {
      return fail(
        `click: param "${name}" is a clock, which a click can only restart, so it reads the seconds since: write {"param": "${name}"} without "${verbs[0]}"`,
      );
    }
    return {
      ...info,
      click: {
        param: name,
        does: "restart",
        value,
        label: said(`restarts ${shown}`),
      },
    };
  }
  if (verbs.length !== 1) {
    return fail(
      `click: say what a click does to "${name}", with one of "add": an amount (a number param), "set": a value, or "toggle": true (a true/false param)`,
    );
  }
  const range = {
    ...(def.min === undefined ? {} : { min: def.min }),
    ...(def.max === undefined ? {} : { max: def.max }),
  };
  if (click.toggle !== undefined) {
    if (typeof def.value !== "boolean") {
      return fail(
        `click: "toggle" flips a true/false param, and "${name}" is a number; use "add" or "set"`,
      );
    }
    return {
      ...info,
      click: {
        param: name,
        does: "toggle",
        value,
        label: said(`turns ${shown} on or off`),
      },
    };
  }
  if (click.add !== undefined) {
    if (typeof def.value !== "number") {
      return fail(
        `click: "add" takes a number param, and "${name}" is true/false; use "toggle" or "set"`,
      );
    }
    if (def.min === undefined || def.max === undefined) {
      return fail(
        `click: "add" keeps "${name}" within its range, so declare its "min" and "max"`,
      );
    }
    return {
      ...info,
      click: {
        param: name,
        does: "add",
        amount: click.add,
        value,
        ...range,
        label: said(
          `${click.add < 0 ? "takes" : "adds"} ${Math.abs(click.add)} ${click.add < 0 ? "from" : "to"} ${shown}`,
        ),
      },
    };
  }
  const to = click.set!;
  if (typeof to !== typeof def.value) {
    return fail(
      `click: "${name}" is a ${typeof def.value === "boolean" ? "true/false" : "number"} param, so "set" cannot be ${JSON.stringify(to)}`,
    );
  }
  if (
    typeof to === "number" &&
    ((def.min !== undefined && to < def.min) ||
      (def.max !== undefined && to > def.max))
  ) {
    return fail(
      `click: "set" ${to} is outside "${name}"'s range, ${def.min ?? "-∞"} to ${def.max ?? "∞"}`,
    );
  }
  return {
    ...info,
    click: {
      param: name,
      does: "set",
      to,
      value,
      ...range,
      label: said(`sets ${shown} to ${String(to)}`),
    },
  };
}

/**
 * Resolves what a click plays: the notes it gives, or each key of a
 * component that offers keys, as parts placed in scene space, and the
 * voice they sound in.
 */
function withPlay(
  node: SceneNode,
  info: NodeInfo,
  keys: readonly PlayableKey[] | undefined,
  issues: Issue[],
): NodeInfo {
  const play = node.click?.play;
  if (play === undefined) {
    return info;
  }
  const fail = (message: string): NodeInfo => {
    issues.push({ severity: "error", node: node.id, message });
    return info;
  };
  let chord: ResolvedChord;
  try {
    chord = resolveChord(play === true ? {} : play);
  } catch (err) {
    if (err instanceof SoundError) {
      return fail(`click.play: ${err.message}`);
    }
    throw err;
  }
  const { voice } = chord;
  if (chord.freqs.length > 0) {
    return {
      ...info,
      play: {
        voice,
        keys: [
          {
            part: "",
            box: info.box,
            round: false,
            freqs: chord.freqs,
            label: chord.label,
            pitch: Math.min(...chord.freqs),
          },
        ],
      },
    };
  }
  if (keys === undefined) {
    return fail(
      `click: "play": true plays the key or note pressed, and a ${node.use} has none of its own; give the notes it plays, "play": {"notes": ["C4", "E4", "G4"]}`,
    );
  }
  if (node.click?.param !== undefined) {
    return fail(
      `click: a ${node.use} played key by key sounds each key pressed, and changes no param; leave "param" out, or give "play" its own "notes" for the node to sound as one`,
    );
  }
  const placed: PlayKey[] = [];
  for (const k of keys) {
    const box = info.parts[k.part];
    if (box === undefined) {
      continue;
    }
    let freqs: number[];
    try {
      freqs = k.notes.map((n) => noteFrequency(n));
    } catch (err) {
      // A key too low or too high for a speaker, as C0 is.
      if (err instanceof SoundError) {
        return fail(`click.play: ${node.id}.${k.part}: ${err.message}`);
      }
      throw err;
    }
    placed.push({
      part: k.part,
      box,
      round: k.round === true,
      freqs,
      label: k.notes.join("+"),
      pitch: Math.min(...freqs),
    });
  }
  return { ...info, play: { voice, keys: placed } };
}

/**
 * The box in scene space of what a name stands for in a drawn frame:
 * a node's layout box, or, for "node.part", the part's box, its
 * keyed element's ink, or an anchor's point as an empty box. Or why
 * there is none, to follow the name in a message.
 */
export function nameBox(
  id: string,
  infos: ReadonlyMap<string, NodeInfo>,
  marks: readonly Mark[],
): Box | string {
  const dot = id.indexOf(".");
  const base = dot < 0 ? id : id.slice(0, dot);
  const info = infos.get(base);
  if (info === undefined) {
    return "which is not in the scene";
  }
  if (dot < 0) {
    return info.box;
  }
  const name = id.slice(dot + 1);
  const away = info.absent?.(name);
  if (away !== undefined) {
    return `but ${absentPart(base, name, away)}; ${describeNames(info, marks)}`;
  }
  const point = info.anchors[name];
  const part =
    info.parts[name] ??
    (point === undefined
      ? marksBox(elementMarks(marks, base, name))
      : { x0: point[0], y0: point[1], x1: point[0], y1: point[1] });
  return (
    part ??
    `but "${base}" has no part, anchor or element "${name}"; it has ${describeNames(info, marks)}`
  );
}

function resolveCamera(
  camera: CameraDef,
  infos: ReadonlyMap<string, NodeInfo>,
  marks: readonly Mark[],
  issues: Issue[],
): View {
  let center: Vec = camera.center ?? [0, 0];
  let zoom = camera.zoom ?? 1;
  if (camera.focus !== undefined) {
    const ids =
      typeof camera.focus === "string" ? [camera.focus] : camera.focus;
    let box = EMPTY_BOX;
    for (const id of ids) {
      const found = nameBox(id, infos, marks);
      if (typeof found === "string") {
        // A message about a part belongs to the node that lacks it.
        const base = id.split(".")[0]!;
        issues.push({
          severity: "error",
          ...(infos.has(base) ? { node: base } : {}),
          message: `camera: focus names "${id}", ${found}`,
        });
      } else {
        box = union(box, found);
      }
    }
    if (!isEmpty(box)) {
      ({ center, zoom } = framing(box, camera));
    }
  }
  if (!(zoom > 0) || !Number.isFinite(zoom)) {
    issues.push({
      severity: "error",
      message: `camera: zoom must be a positive number, got ${zoom}`,
    });
    zoom = 1;
  }
  return { center, zoom, rotate: camera.rotate ?? 0 };
}

/**
 * Where a camera that frames `box` stands, and how close. The subject
 * and its "pad" keep to the room `fit` leaves a Column: clear of the
 * captions band at the bottom and of the frame's edge margins
 * elsewhere, and a little short of them (`FIT_INSET`), as strokes
 * reach past a layout box. That holds whatever the pad: the pad is
 * room for the subject to breathe, and the captions band is never room
 * for the subject. A center or a zoom the camera gives is kept, and
 * the other is found to keep the subject in that room.
 */
function framing(box: Box, camera: CameraDef): { center: Vec; zoom: number } {
  const pad = camera.pad ?? 0.6;
  const [x0, y0, x1, y1] = [
    box.x0 - pad,
    box.y0 - pad,
    box.x1 + pad,
    box.y1 + pad,
  ];
  // The room on screen, from the frame's middle to each of its sides.
  const side = FRAME_WIDTH / 2 - EDGE_ROOM - FIT_INSET;
  const top = FRAME_HEIGHT / 2 - EDGE_ROOM - FIT_INSET;
  const bottom = FRAME_HEIGHT / 2 - CAPTION_ROOM - FIT_INSET;
  if (camera.center === undefined) {
    const zoom =
      camera.zoom ??
      Math.min((2 * side) / (x1 - x0), (top + bottom) / (y1 - y0));
    // The room's middle stands above the frame's, by half of what the
    // captions take past the top margin.
    return {
      center: [(x0 + x1) / 2, (y0 + y1) / 2 - (top - bottom) / 2 / zoom],
      zoom,
    };
  }
  const [cx, cy] = camera.center;
  // Each side's room over how far the subject reaches that way; a side
  // the subject does not reach past the center sets no limit.
  const fits = (room: number, reach: number) =>
    reach > 0 ? room / reach : Infinity;
  const zoom =
    camera.zoom ??
    Math.min(
      fits(side, cx - x0),
      fits(side, x1 - cx),
      fits(top, y1 - cy),
      fits(bottom, cy - y0),
    );
  return { center: camera.center, zoom: Number.isFinite(zoom) ? zoom : 1 };
}

/** How bright a node out of focus stays. */
export const FOCUS_DIM = 0.22;

function exprMessage(src: string, err: unknown): string {
  const col =
    err instanceof ExprError && err.column !== undefined
      ? ` at column ${err.column}`
      : "";
  return `expression "${src}"${col}: ${messageOf(err)}`;
}
