/**
 * Flattening an element tree into marks.
 *
 * Uses of components are expanded in place, text and math are shaped
 * into glyphs, and paint and transforms are inherited down the tree.
 * Every mark gets a key path built from the element keys above it, so
 * the same thing drawn in two frames carries the same key.
 */

import type { AssetTable } from "./catalog.ts";
import { LEGACY_PINS, pinOf } from "./catalog.ts";
import { INK, parseColor } from "./color.ts";
import type { RGBA } from "./color.ts";
import type {
  CameraView,
  Component,
  ImageTable,
  Ink,
  Library,
  MeasuredBox,
  Peer,
  RenderContext,
} from "./component.ts";
import { describeIssues, random } from "./component.ts";
import type {
  Beside,
  BlendMode,
  ClipShape,
  Element,
  Gradient,
  Halo,
  LineCap,
  LineJoin,
  PathElement,
  Rendered,
  Style,
} from "./element.ts";
import {
  ARGUMENT_KEYS,
  ELEMENT_KEYS,
  LIBRARY_KEYS,
  elementsOf,
  makerOf,
} from "./element.ts";
import { suggest } from "./suggest.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  FRAME,
  besideLine,
  IDENTITY,
  intersects,
  multiply,
  overlapArea,
  placeMatrix,
  scale,
  settle,
  transformBox,
  translate,
  union,
} from "./geometry.ts";
import type { Value } from "./expr.ts";
import type {
  Clip,
  Joint,
  Layer,
  Mark,
  MarkGradient,
  NodeInfo,
} from "./mark.ts";
import { OPAQUE } from "./composite.ts";
import { HALO_SUFFIX, clippedBox, markBox, meanColor } from "./mark.ts";
import { relativeGradient, resolveGradient } from "./gradient.ts";
import { markLines } from "./region.ts";
import type { ParamDef } from "./scene.ts";
import type { Path } from "./path.ts";
import {
  PathBuilder,
  isFinitePath,
  parseSvgPath,
  pathBounds,
  polyline as polylinePath,
  rect as rectPath,
  transformPath,
} from "./path.ts";
import type { Painted } from "./organic.ts";
import { exploded } from "./explode.ts";
import type { Shaped, Shaper } from "./shape.ts";
import { FONT_LOAD_FAILED, PendingError, ShapeError } from "./shape.ts";
import { FONT_RANGES, SCRIPT_FONTS, scriptOf } from "./font-files.ts";
import { memoRender } from "./memo.ts";
import { RenderError } from "./render-error.ts";
import { withSpecies } from "./species.ts";
import { InSteps, atOnce } from "./steps.ts";

/** Default stroke width, in scene units: about 4 px on a 1600 px frame. */
export const DEFAULT_WIDTH = 0.04;

/** What an image's mark is filled with: a dark gray, as a frame waiting for its picture. */
const IMAGE_GROUND: RGBA = parseColor("#2e2e2e");

/** Default text size, in scene units: the frame is 9 units tall. */
export const DEFAULT_TEXT_SIZE = 0.42;

/** The deepest components may nest, which also stops runaway recursion. */
const MAX_DEPTH = 32;

export { RenderError } from "./render-error.ts";

/** What a node's element tree flattened to, in the node's own space. */
export interface Flattened {
  readonly marks: Mark[];
  /** The layout box: text's advance boxes, paths' geometric bounds. */
  readonly box: Box;
  /** TeX term boxes by id, first occurrence wins. */
  readonly parts: Record<string, Box>;
  readonly warnings: string[];
}

/**
 * A gradient an element gave, its points carried to node space by the
 * matrix of the element that gave it, and its mean color.
 */
interface Shade {
  readonly shade: MarkGradient;
  readonly mean: RGBA;
}

/**
 * A paint: a color, a gradient, none, unset, or the inherited `color`
 * ("currentColor").
 */
type Paint = RGBA | Shade | null | undefined | "current";

interface Inherited {
  readonly color: RGBA | null;
  readonly fill: Paint;
  readonly stroke: Paint;
  readonly width: number;
  readonly dash: readonly number[] | null;
  readonly opacity: number;
  readonly cap: LineCap;
  readonly join: LineJoin;
  /** The clips of the groups above, outermost first, in node space. */
  readonly clip: readonly Clip[] | undefined;
  /** The innermost placed element above, for the marks' `joint`. */
  readonly joint: Joint | undefined;
  readonly trueColor: boolean;
  /** True under an element marked `held: true`: the library's drawings. */
  readonly held: boolean;
  /** False under an element marked `container: false`. */
  readonly container: boolean;
  /** True under an element marked `spill: true`. */
  readonly spill: boolean;
  readonly scaleWidth: boolean;
  readonly pen: number;
  readonly blur: number;
  readonly glow: number;
  readonly blend: "screen" | undefined;
  /**
   * The depth of the nearest element above, or the element itself,
   * that gives one: how far its marks are, for nodes that share a 3D
   * space and are drawn by depth together.
   */
  readonly depth: number | undefined;
  /**
   * The translucent elements above, outermost first, each a layer of
   * the node's drawing (`elementLayer`).
   */
  readonly layers: readonly Layer[] | undefined;
}

const ROOT_STYLE: Inherited = {
  color: null,
  fill: undefined,
  stroke: undefined,
  width: DEFAULT_WIDTH,
  dash: null,
  opacity: 1,
  cap: "round",
  join: "round",
  clip: undefined,
  joint: undefined,
  trueColor: false,
  held: false,
  container: true,
  spill: false,
  scaleWidth: false,
  pen: 0,
  blur: 0,
  glow: 0,
  blend: undefined,
  depth: undefined,
  layers: undefined,
};

export interface FlattenEnv {
  readonly library: Library;
  /** The 3D space the node shares with others; see `RenderContext.space`. */
  readonly space?: string;
  readonly shaper: Shaper;
  readonly params: Readonly<Record<string, Value>>;
  readonly paramDefs: Readonly<Record<string, ParamDef>>;
  /** Nodes placed so far, for components that name others. */
  readonly nodes: ReadonlyMap<string, NodeInfo>;
  readonly fixed: boolean;
  /** Where the node's components report warnings; see `RenderContext.warn`. */
  readonly warn?: (message: string, prop?: string) => void;
  /** How magnified the node is shown; see `RenderContext.zoom`. */
  readonly zoom?: () => number;
  /** What the camera shows; see `RenderContext.view`. */
  readonly view?: () => CameraView;
  /** Whether a drawing holds in another view; see `RenderContext.fitsView`. */
  readonly fitsView?: (fits: (view: CameraView) => boolean) => void;
  /** Where the node was placed; see `RenderContext.placement`. */
  readonly placement?: () => Matrix | undefined;
  /** The path the node rides; see `RenderContext.riding`. */
  readonly riding?: () =>
    | { readonly node: string; readonly part: string | undefined }
    | undefined;
  /** The area a placed node paints; see `RenderContext.shapeOf`. */
  readonly shapeOf?: (name: string) => Painted | undefined;
  /** What a placed node draws; see `RenderContext.inkOf`. */
  readonly inkOf?: (name: string) => Ink | undefined;
  /** The other nodes placed so far; see `RenderContext.neighbors`. */
  readonly neighbors?: () => readonly string[];
  /** Others of the node's component; see `RenderContext.peers`. */
  readonly peers?: () => readonly Peer[];
  /** The session's pictures; see `RenderContext.image`. */
  readonly images?: ImageTable;
  /** The story's assets; see `RenderContext.asset`. */
  readonly assets?: AssetTable;
  /** Where a set is moving the node from; see `RenderContext.between`. */
  readonly between?: { readonly from: unknown; readonly t: number };
  /** Choices held while clocks run; see `RenderContext.steady`. */
  readonly steady?: <T>(
    key: string,
    choose: (() => T) | InSteps<T>,
    travel?: (from: T, to: T, t: number) => T,
  ) => T;
}

/** Mean colors by a raster's colors, which are never changed once made. */
const means = new WeakMap<Uint8Array, RGBA>();

/**
 * A raster's mean color, weighted by its cells' alpha, so a field with
 * clear holes reads as the color it shows; clear when every cell is.
 * Worked out once per raster's colors, which a kept render hands on.
 */
function meanPixel(pixels: Uint8Array): RGBA {
  let mean = means.get(pixels);
  if (mean === undefined) {
    mean = meanOf(pixels);
    means.set(pixels, mean);
  }
  return mean;
}

function meanOf(pixels: Uint8Array): RGBA {
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const w = pixels[i + 3]!;
    r += pixels[i]! * w;
    g += pixels[i + 1]! * w;
    b += pixels[i + 2]! * w;
    a += w;
  }
  const n = pixels.length / 4;
  return a === 0
    ? [0, 0, 0, 0]
    : [r / a / 255, g / a / 255, b / a / 255, a / n / 255];
}

/** Flattens what a node's component rendered. */
export function flatten(
  node: string,
  rendered: Rendered,
  env: FlattenEnv,
): Flattened {
  const out: Flattened = { marks: [], box: EMPTY_BOX, parts: {}, warnings: [] };
  let box = EMPTY_BOX;
  const walkList = (
    elements: readonly Element[],
    prefix: string,
    m: Matrix,
    style: Inherited,
    depth: number,
  ): void => {
    const seen = new Set<string>();
    const kinds = new Map<string, number>();
    const keyed: { el: Element; key: string; i: number }[] = [];
    for (const el of elements) {
      if (
        typeof el !== "object" ||
        el === null ||
        typeof el.kind !== "string"
      ) {
        throw new RenderError(
          `render returned ${JSON.stringify(el)} where an element was expected`,
        );
      }
      // Unkeyed elements are keyed by kind and position among their kind.
      const n = kinds.get(el.kind) ?? 0;
      kinds.set(el.kind, n + 1);
      const key = el.key ?? `${el.kind}${n}`;
      if (seen.has(key)) {
        throw new RenderError(`two sibling elements share the key "${key}"`);
      }
      seen.add(key);
      keyed.push({ el, key, i: keyed.length });
    }
    // Keys come from the order returned; depth changes only the drawing
    // order: farthest first, ties and undepthed elements as returned.
    // Depths are settled first, so two that exact arithmetic makes
    // equal tie on every machine (#168).
    if (keyed.some((k) => typeof k.el.depth === "number")) {
      const rank = (el: Element) =>
        typeof el.depth === "number" ? settle(el.depth) : -Infinity;
      keyed.sort((a, b) => rank(b.el) - rank(a.el) || a.i - b.i);
    }
    for (const { el, key } of keyed) {
      walk(el, `${prefix}/${key}`, m, style, depth);
    }
  };
  // An exploded group's children, moved toward their cells. Each is
  // measured alone, quietly, since walking it again would report its
  // warnings twice.
  const explodedChildren = (
    children: readonly Element[],
    spec: unknown,
    keyPath: string,
  ): Element[] => {
    const kinds = new Map<string, number>();
    const keys = children.map((c) => {
      const n = kinds.get(c.kind) ?? 0;
      kinds.set(c.kind, n + 1);
      return c.key ?? `${c.kind}${n}`;
    });
    const { warn: _, ...quiet } = env;
    const out = exploded(
      children,
      keys,
      spec,
      (c) => flatten(node, c, quiet).box,
    );
    if (typeof out === "string") {
      const where = keyPath.slice(node.length + 1);
      throw new RenderError(where === "" ? out : `group "${where}": ${out}`);
    }
    return out;
  };
  // A cutaway: the cavity its window opens, the drawing inside seen
  // through the window, and the window's cut edge over both. The window
  // grows from its middle as it opens. Its own marks are tagged, so the
  // checks let leaders into it cross them and a dive can go through it.
  const walkCutaway = (
    children: readonly Element[],
    spec: unknown,
    keyPath: string,
    m: Matrix,
    style: Inherited,
    depth: number,
  ): void => {
    const where = keyPath.slice(node.length + 1);
    const cut = cutawayOf(spec, where);
    const taken = children
      .map((c) => c.key)
      .filter((k) => k === "window" || k === "rim");
    if (taken.length > 0) {
      throw new RenderError(
        `cutaway "${where}" draws its own "window" and "rim"; give the part keyed ${taken.map((k) => `"${k}"`).join(" and ")} another key`,
      );
    }
    if (cut.open <= 0) {
      return;
    }
    const b = pathBounds(cut.window);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const window = transformPath(
      cut.window,
      multiply(
        translate(cx, cy),
        multiply(scale(cut.open, cut.open), translate(-cx, -cy)),
      ),
    );
    // A window opening from nothing fades in as it starts to grow, so
    // it never shows as a speck.
    const shown: Inherited = {
      ...style,
      opacity: style.opacity * Math.min(1, cut.open * 4),
    };
    const tagged = (opening: "window" | "rim", from: number) => {
      for (let i = from; i < out.marks.length; i++) {
        out.marks[i] = { ...out.marks[i]!, opening };
      }
    };
    if (cut.ground !== null) {
      const from = out.marks.length;
      walk(
        {
          kind: "path",
          d: window,
          fill: cut.ground,
          stroke: null,
          trueColor: true,
        },
        `${keyPath}/window`,
        m,
        shown,
        depth,
      );
      tagged("window", from);
    }
    walkList(
      children,
      keyPath,
      m,
      {
        ...style,
        clip: [
          ...(style.clip ?? []),
          {
            key: keyPath,
            path: window,
            matrix: m,
            ...(style.joint === undefined ? {} : { joint: style.joint }),
          },
        ],
      },
      depth,
    );
    if (cut.rim !== null) {
      const from = out.marks.length;
      walk(
        {
          kind: "path",
          d: window,
          fill: null,
          stroke: cut.rim,
          width: RIM_WIDTH,
          dash: RIM_DASH,
          trueColor: true,
        },
        `${keyPath}/rim`,
        m,
        shown,
        depth,
      );
      tagged("rim", from);
    }
  };
  const walk = (
    el: Element,
    keyPath: string,
    parent: Matrix,
    inherited: Inherited,
    depth: number,
  ): void => {
    if (env.warn !== undefined) {
      for (const message of unknownOptions(el)) {
        env.warn(message);
      }
    }
    const m = multiply(parent, placement(el));
    // The element's own placement, kept for morphs.
    const joint: Joint | undefined =
      el.at === undefined &&
      (el.rotate === undefined || el.rotate === 0) &&
      el.scale === undefined
        ? inherited.joint
        : {
            up: inherited.joint,
            key: keyPath,
            at: el.at,
            pivot: el.pivot,
            rotate: el.rotate,
            scale: el.scale,
          };
    if (el.kind === "use") {
      if (depth >= MAX_DEPTH) {
        throw new RenderError(`components nest deeper than ${MAX_DEPTH}`);
      }
      const comp = env.library.get(el.component);
      if (comp === undefined) {
        throw new RenderError(`uses unknown component "${el.component}"`);
      }
      const style = elementLayer(
        withDepth(
          el.opacity === undefined && joint === inherited.joint
            ? inherited
            : {
                ...inherited,
                joint,
                opacity: inherited.opacity * (el.opacity ?? 1),
              },
          el.depth,
        ),
        el.opacity,
        keyPath,
      );
      const elements = renderComponent(comp, el.component, el.props, node, env);
      walkList(elements, keyPath, m, style, depth + 1);
      return;
    }
    const style = withDepth(inherit(inherited, el, m, joint), el.depth);
    switch (el.kind) {
      case "group": {
        const held = elementLayer(style, el.opacity, keyPath);
        let children = elementsOf(el.children);
        if (el.explode !== undefined) {
          children = explodedChildren(children, el.explode, keyPath);
        }
        const clipped: Inherited =
          el.clip === undefined
            ? held
            : {
                ...held,
                clip: [
                  ...(held.clip ?? []),
                  {
                    key: keyPath,
                    path: enclosingOutline(
                      clipPath(el.clip, keyPath.slice(node.length + 1)),
                      m,
                    ),
                    matrix: m,
                    ...(held.joint === undefined ? {} : { joint: held.joint }),
                  },
                ],
              };
        if (el.cutaway !== undefined) {
          walkCutaway(children, el.cutaway, keyPath, m, clipped, depth);
          return;
        }
        walkList(children, keyPath, m, clipped, depth);
        return;
      }
      case "path": {
        const path = typeof el.d === "string" ? parsePath(el.d) : el.d;
        if (!isFinitePath(path)) {
          throw new RenderError(
            `path "${keyPath.slice(node.length + 1)}" has a coordinate that is not a finite number`,
          );
        }
        const current = style.color ?? INK;
        const fill = style.fill === "current" ? current : (style.fill ?? null);
        // A stroke of no width draws nothing, so a param can hide a line
        // by its width. With no fill either, there is no mark to draw or
        // to lint; its geometry still holds its place in the layout, so
        // hiding a line moves nothing around it.
        const stroke =
          style.width + style.pen <= 0
            ? null
            : style.stroke === undefined || style.stroke === "current"
              ? current
              : style.stroke;
        // Light that spills past the drawing takes up no room.
        const room = style.spill
          ? EMPTY_BOX
          : clippedBox(transformBox(m, pathBounds(path)), style.clip);
        if (style.width + style.pen <= 0 && fill === null) {
          box = union(box, room);
          return;
        }
        const filled = painted(fill, m, "fill");
        const stroked = painted(stroke, m, "stroke");
        // A stroke that scales with its drawing, by the drawing's own
        // transforms here, and by its node's where the node is placed;
        // a pen's width is added after, and no scale widens it.
        const k = style.scaleWidth
          ? Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
          : 1;
        out.marks.push({
          key: keyPath,
          node,
          path,
          matrix: m,
          fill: filled.color,
          stroke: stroked.color,
          width: style.width * k + style.pen,
          dash:
            k === 1 || style.dash === null
              ? style.dash
              : style.dash.map((d) => d * k),
          opacity: style.opacity,
          cap: style.cap,
          join: style.join,
          fixed: env.fixed,
          ...depthOf(style),
          ...layersOf(style),
          ...(style.trueColor ? { trueColor: true } : {}),
          ...(style.held ? { held: true } : {}),
          ...(style.scaleWidth ? { scaleWidth: true as const } : {}),
          ...(style.pen > 0 ? { pen: style.pen } : {}),
          ...(el.keepClear === true ? { keepClear: true } : {}),
          ...(style.container ? {} : { container: false as const }),
          ...(style.spill ? { spill: true as const } : {}),
          ...(style.clip === undefined ? {} : { clip: style.clip }),
          ...(style.joint === undefined ? {} : { joint: style.joint }),
          ...(filled.gradient === undefined
            ? {}
            : { fillGradient: filled.gradient }),
          ...(stroked.gradient === undefined
            ? {}
            : { strokeGradient: stroked.gradient }),
          ...effects(style),
        });
        // A clipped drawing takes up only the room it shows.
        box = union(box, room);
        return;
      }
      case "image": {
        const { width: w, height: h } = el;
        if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) {
          throw new RenderError(
            `image "${keyPath.slice(node.length + 1)}" needs a positive width and height`,
          );
        }
        const path = rectPath(-w / 2, -h / 2, w, h, 0);
        out.marks.push({
          key: keyPath,
          node,
          path,
          matrix: m,
          // What shows until the picture is to hand, and what the
          // checks see: it covers what lies under it, as the picture will.
          fill: IMAGE_GROUND,
          stroke: null,
          width: 0,
          dash: null,
          opacity: style.opacity,
          cap: style.cap,
          join: style.join,
          fixed: env.fixed,
          ...depthOf(style),
          ...layersOf(style),
          trueColor: true,
          image: el.asset,
          ...(style.clip === undefined ? {} : { clip: style.clip }),
          ...(style.joint === undefined ? {} : { joint: style.joint }),
        });
        box = union(
          box,
          clippedBox(transformBox(m, pathBounds(path)), style.clip),
        );
        return;
      }
      case "raster": {
        const { width: w, height: h, cols, rows, pixels } = el;
        const where = `raster "${keyPath.slice(node.length + 1)}"`;
        if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) {
          throw new RenderError(`${where} needs a positive width and height`);
        }
        if (
          !Number.isInteger(cols) ||
          !Number.isInteger(rows) ||
          cols < 1 ||
          rows < 1 ||
          !(pixels instanceof Uint8Array) ||
          pixels.length !== cols * rows * 4
        ) {
          throw new RenderError(
            `${where} needs cols by rows colors as RGBA bytes, cols * rows * 4 of them; got ${String(cols)} by ${String(rows)} and ${pixels instanceof Uint8Array ? `${pixels.length} bytes` : "no bytes"}`,
          );
        }
        const path = rectPath(-w / 2, -h / 2, w, h, 0);
        out.marks.push({
          key: keyPath,
          node,
          path,
          matrix: m,
          // What the checks and a fade read in its place: the picture
          // covers what lies under it, in about this color.
          fill: meanPixel(pixels),
          stroke: null,
          width: 0,
          dash: null,
          opacity: style.opacity,
          cap: style.cap,
          join: style.join,
          fixed: env.fixed,
          ...layersOf(style),
          trueColor: true,
          raster: { cols, rows, pixels, smooth: el.smooth ?? true },
          ...(style.clip === undefined ? {} : { clip: style.clip }),
          ...(style.joint === undefined ? {} : { joint: style.joint }),
        });
        box = union(
          box,
          clippedBox(transformBox(m, pathBounds(path)), style.clip),
        );
        return;
      }
      case "text":
      case "math": {
        const shaped = shape(el, env.shaper);
        if (shaped.missing !== undefined && el.kind === "text") {
          env.warn?.(missingWarning(String(el.text), shaped.missing));
        }
        if (shaped.unloaded !== undefined && el.kind === "text") {
          // Drawn without them, and said, until a later need loads them.
          env.warn?.(
            `text "${String(el.text).slice(0, 40)}": ${FONT_LOAD_FAILED} (${shaped.unloaded.join(", ")})`,
          );
        }
        const offset = alignOffset(
          shaped.box,
          el.align ?? "left",
          el.valign ?? "baseline",
        );
        // Its marks, drawn where `gm` puts its shaped letters.
        const draw = (gm: Matrix, shift: Vec): void => {
          // Its letters are set off from the element by `shift`.
          const joint: Joint = {
            up: style.joint,
            key: `${keyPath}/`,
            at: shift,
            pivot: undefined,
            rotate: undefined,
            scale: undefined,
          };
          const size = el.size ?? DEFAULT_TEXT_SIZE;
          const current = style.color ?? INK;
          const fill =
            style.fill === undefined || style.fill === "current"
              ? current
              : style.fill;
          const stroke =
            style.stroke === "current" ? current : (style.stroke ?? null);
          const termColors =
            el.kind === "math" && el.colors !== undefined
              ? el.colors
              : undefined;
          const textSize =
            size * Math.sqrt(Math.abs(gm[0] * gm[3] - gm[1] * gm[2]));
          // A backing first, beneath its halo and letters: a patch of
          // the background over the whole text, which knocks out what
          // is drawn under it, as a Sequence's labels break the
          // lifelines they cross. A halo rings only each letter, so a
          // dashed line still shows between them.
          const backing =
            el.kind === "text" ? haloColor(el.backing, "backing") : null;
          if (backing !== null) {
            const b = shaped.box;
            const pad = size * BACKING_PAD;
            out.marks.push({
              key: `${keyPath}/backing${HALO_SUFFIX}`,
              node,
              path: knockout(b.x0, b.y0, b.x1, b.y1, pad).d as Path,
              matrix: gm,
              fill: backing,
              stroke: null,
              // As a halo this wide: it paints out any line beneath it.
              width: textSize * 4,
              dash: null,
              opacity: style.opacity,
              cap: "butt",
              join: "miter",
              fixed: env.fixed,
              ...depthOf(style),
              ...layersOf(style),
              halo: true,
              ...(style.clip === undefined ? {} : { clip: style.clip }),
              joint,
            });
          }
          // Every halo before every letter: a letter's halo reaches past
          // its ink into its neighbor's, and drawn between the two it
          // would cut into the letter before.
          const halo = haloColor(el.halo);
          if (halo !== null) {
            for (const g of shaped.glyphs) {
              out.marks.push({
                key: `${keyPath}/${g.key}${HALO_SUFFIX}`,
                node,
                path: g.path,
                matrix: gm,
                fill: null,
                stroke: halo,
                width: textSize * HALO_WIDTH,
                dash: null,
                opacity: style.opacity,
                cap: "round",
                join: "round",
                fixed: env.fixed,
                ...depthOf(style),
                ...layersOf(style),
                halo: true,
                ...(g.slot === undefined ? {} : { slot: g.slot }),
                ...(style.clip === undefined ? {} : { clip: style.clip }),
                joint,
              });
            }
          }
          // A gradient on text spans the whole text, as one picture its
          // letters cut out, not each letter on its own.
          const filled = painted(fill, gm, "fill");
          const stroked = painted(stroke, gm, "stroke");
          const extra = {
            ...(stroked.gradient === undefined
              ? {}
              : { strokeGradient: stroked.gradient }),
            ...effects(style),
          };
          for (const g of shaped.glyphs) {
            const term =
              termColors === undefined
                ? undefined
                : termColor(g.key, termColors);
            const own =
              term !== undefined
                ? term
                : g.color === undefined
                  ? undefined
                  : texColor(g.color, filled.color);
            out.marks.push({
              key: `${keyPath}/${g.key}`,
              node,
              path: g.path,
              matrix: gm,
              fill: own ?? filled.color,
              stroke: stroked.color,
              width: style.width,
              dash: null,
              opacity: style.opacity,
              cap: style.cap,
              join: style.join,
              glyph: g.text,
              textSize,
              ...(g.slot === undefined ? {} : { slot: g.slot }),
              ...(g.cell === undefined ? {} : { cell: g.cell }),
              fixed: env.fixed,
              ...depthOf(style),
              ...layersOf(style),
              ...(style.trueColor ? { trueColor: true } : {}),
              ...(style.held ? { held: true } : {}),
              ...(style.clip === undefined ? {} : { clip: style.clip }),
              joint,
              ...(own !== undefined || filled.gradient === undefined
                ? {}
                : { fillGradient: filled.gradient }),
              ...extra,
            });
          }
          if (el.kind === "text" && el.strike === true) {
            const struck = strikePath(shaped, size, el.leading ?? 1.3);
            if (struck !== null) {
              out.marks.push({
                key: `${keyPath}/strike`,
                node,
                path: struck,
                matrix: gm,
                fill: null,
                stroke: filled.color,
                width: size * STRIKE_WIDTH,
                dash: null,
                opacity: style.opacity,
                cap: "butt",
                join: style.join,
                fixed: env.fixed,
                ...depthOf(style),
                ...layersOf(style),
                ...(style.trueColor ? { trueColor: true } : {}),
                ...(style.held ? { held: true } : {}),
                ...(style.clip === undefined ? {} : { clip: style.clip }),
                joint,
                ...(filled.gradient === undefined
                  ? {}
                  : { strokeGradient: filled.gradient }),
                ...effects(style),
              });
            }
          }
        };
        if (el.kind === "text" && el.beside !== undefined) {
          setBeside(el.beside, shaped, keyPath, m, style.clip, draw);
          return;
        }
        const gm = multiply(m, translate(offset[0], offset[1]));
        draw(gm, offset);
        for (const [id, b] of Object.entries(shaped.parts)) {
          out.parts[id] ??= transformBox(gm, b);
        }
        box = union(box, clippedBox(transformBox(gm, shaped.box), style.clip));
        return;
      }
      default:
        // A kind of element this build does not draw, as one a newer
        // build's code makes: said, rather than left out without a word.
        throw new RenderError(
          `render returned an element of kind "${(el as { kind: string }).kind}", which is not one this build draws: path, text, math, group, image, raster or use`,
        );
    }
  };
  // Text set beside a line (labelAlong): on the side asked for, or,
  // left to choose, drawn on both sides and kept out of the marks until
  // the whole drawing is flattened and the clearer side is known.
  const setBeside = (
    beside: Beside,
    shaped: Shaped,
    keyPath: string,
    m: Matrix,
    clip: readonly Clip[] | undefined,
    draw: (gm: Matrix, shift: Vec) => void,
  ): void => {
    const where = keyPath.slice(node.length + 1);
    const n = besideNormal(beside, where);
    const ink = shapedInk(shaped);
    const choice = (side: 1 | -1): BesideChoice => {
      const shift = besideOffset(ink, n, side, beside.gap);
      const gm = multiply(m, translate(...shift));
      const from = out.marks.length;
      draw(gm, shift);
      return {
        side,
        marks: out.marks.splice(from),
        box: clippedBox(transformBox(gm, shaped.box), clip),
        ink: transformBox(gm, ink),
        normal: transformVector(m, [n[0] * side, n[1] * side]),
      };
    };
    if (beside.side !== 0) {
      const c = choice(beside.side);
      out.marks.push(...c.marks);
      box = union(box, c.box);
      return;
    }
    pending.push({ index: out.marks.length, choices: [choice(1), choice(-1)] });
  };
  const pending: { index: number; choices: [BesideChoice, BesideChoice] }[] =
    [];
  walkList(elementsOf(rendered), node, IDENTITY, ROOT_STYLE, 0);
  if (pending.length > 0) {
    // Each label against the drawing and the labels placed before it,
    // then put in where it was drawn, the last first so the earlier
    // places stand.
    const placed: Mark[] = [];
    const chosen = pending.map((p) => {
      const c = clearerSide(p.choices, out.marks, placed);
      placed.push(...c.marks);
      box = union(box, c.box);
      return c;
    });
    for (let i = pending.length - 1; i >= 0; i--) {
      out.marks.splice(pending[i]!.index, 0, ...chosen[i]!.marks);
    }
  }
  return { ...out, box };
}

/** One side text beside a line may take, drawn there. */
interface BesideChoice {
  readonly side: 1 | -1;
  readonly marks: Mark[];
  /** Its layout box, in node space. */
  readonly box: Box;
  /** The box of its letters' ink, in node space. */
  readonly ink: Box;
  /** The way it stands off the line, in node space. */
  readonly normal: Vec;
}

/** A Beside's normal, checked: component code is untyped at run time. */
function besideNormal(beside: Beside, where: string): Vec {
  const n = (beside as { normal?: unknown }).normal;
  if (
    !Array.isArray(n) ||
    n.length !== 2 ||
    !n.every((v) => typeof v === "number" && Number.isFinite(v)) ||
    Math.hypot(Number(n[0]), Number(n[1])) < 1e-9 ||
    ![1, -1, 0].includes(beside.side) ||
    !(typeof beside.gap === "number" && Number.isFinite(beside.gap))
  ) {
    throw new RenderError(
      `text "${where}" is set beside a line it cannot follow; make it with labelAlong(line, t, text)`,
    );
  }
  const [x, y] = n as [number, number];
  const l = Math.hypot(x, y);
  return [x / l, y / l];
}

/** The box of a shaped text's letters, or its layout box when it has none. */
function shapedInk(shaped: Shaped): Box {
  const ink = shaped.glyphs.reduce(
    (b, g) => union(b, pathBounds(g.path)),
    EMPTY_BOX,
  );
  return ink.x0 <= ink.x1 ? ink : shaped.box;
}

/**
 * Where text whose letters cover `ink` goes beside a line through its
 * origin with left normal `n`: out on `side` until its ink is `gap`
 * clear of the line. How far the box reaches toward the line depends
 * on which way the line runs: half its height beside a level line,
 * half its width beside an upright one. Beside a diagonal it moves
 * straight across or straight up, level with the point or over it
 * (besideLine), so a long label reads at the point, not at an end.
 */
function besideOffset(ink: Box, n: Vec, side: 1 | -1, gap: number): Vec {
  const [dx, dy] = besideLine(
    ink.x1 - ink.x0,
    ink.y1 - ink.y0,
    [n[0] * side, n[1] * side],
    Math.max(0, gap),
  );
  return [dx - (ink.x0 + ink.x1) / 2, dy - (ink.y0 + ink.y1) / 2];
}

function transformVector(m: Matrix, v: Vec): Vec {
  return [m[0] * v[0] + m[2] * v[1], m[1] * v[0] + m[3] * v[1]];
}

/**
 * The side of a line that leaves its text clearer of what else is
 * drawn: letters crossed, strokes run through it, and fills under it
 * all count against a side. Marks at opacity 0 count as well, so a
 * part fading in does not push the label across mid-fade. On a tie,
 * the side above the line, or right of an upright one.
 */
function clearerSide(
  choices: readonly [BesideChoice, BesideChoice],
  marks: readonly Mark[],
  placed: readonly Mark[],
): BesideChoice {
  const [a, b] = choices;
  const ca = clutter(a.ink, marks, placed);
  const cb = clutter(b.ink, marks, placed);
  if (Math.abs(ca - cb) > 1e-6) {
    return ca < cb ? a : b;
  }
  const lean = (c: BesideChoice) =>
    Math.abs(c.normal[1]) > 0.05 ? c.normal[1] : c.normal[0];
  return lean(a) >= lean(b) ? a : b;
}

/** How much of what is drawn lies in a label's room. */
function clutter(
  ink: Box,
  marks: readonly Mark[],
  placed: readonly Mark[],
): number {
  const pad = 0.12 * Math.max(ink.x1 - ink.x0, ink.y1 - ink.y0, 0.1);
  const room: Box = {
    x0: ink.x0 - pad,
    y0: ink.y0 - pad,
    x1: ink.x1 + pad,
    y1: ink.y1 + pad,
  };
  const area = (room.x1 - room.x0) * (room.y1 - room.y0);
  const diagonal = Math.hypot(room.x1 - room.x0, room.y1 - room.y0);
  let cost = 0;
  for (const mk of [...marks, ...placed]) {
    const paints =
      (mk.fill !== null && mk.fill[3] > 0) ||
      (mk.stroke !== null && mk.stroke[3] > 0 && mk.width > 0);
    if (!paints || mk.halo === true) {
      continue;
    }
    const mb = markBox(mk);
    if (!intersects(mb, room)) {
      continue;
    }
    if (mk.glyph !== undefined) {
      cost += (4 * overlapArea(mb, room)) / area;
      continue;
    }
    const lines = markLines(mk);
    if (mk.stroke !== null && mk.stroke[3] > 0 && mk.width > 0) {
      let run = 0;
      for (const l of lines) {
        for (let i = 2; i + 1 < l.length; i += 2) {
          run += clippedLength(l[i - 2]!, l[i - 1]!, l[i]!, l[i + 1]!, room);
        }
      }
      cost += run / diagonal;
    }
    if (mk.fill !== null && mk.fill[3] > 0) {
      // The share of the room the fill covers, sampled on a grid.
      let covered = 0;
      for (let i = 0; i < 5; i++) {
        for (let j = 0; j < 3; j++) {
          const x = room.x0 + ((i + 0.5) / 5) * (room.x1 - room.x0);
          const y = room.y0 + ((j + 0.5) / 3) * (room.y1 - room.y0);
          let w = 0;
          for (const l of lines) {
            w += windingAt(l, x, y);
          }
          if (w !== 0) {
            covered++;
          }
        }
      }
      cost += (2 * covered) / 15;
    }
  }
  return cost;
}

/** The length of the segment from (x0, y0) to (x1, y1) inside a box. */
function clippedLength(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  b: Box,
): number {
  // Liang–Barsky: the segment's parameter range inside each slab.
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dy = y1 - y0;
  for (const [p, q] of [
    [-dx, x0 - b.x0],
    [dx, b.x1 - x0],
    [-dy, y0 - b.y0],
    [dy, b.y1 - y0],
  ] as const) {
    if (p === 0) {
      if (q < 0) {
        return 0;
      }
      continue;
    }
    const r = q / p;
    if (p < 0) {
      t0 = Math.max(t0, r);
    } else {
      t1 = Math.min(t1, r);
    }
  }
  return t1 > t0 ? (t1 - t0) * Math.hypot(dx, dy) : 0;
}

/** The winding number of a closed polyline around a point. */
function windingAt(r: Float64Array, x: number, y: number): number {
  let w = 0;
  for (let i = 2; i + 1 < r.length; i += 2) {
    const ax = r[i - 2]!;
    const ay = r[i - 1]!;
    const bx = r[i]!;
    const by = r[i + 1]!;
    if (ay <= y) {
      if (by > y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) > 0) {
        w++;
      }
    } else if (by <= y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) < 0) {
      w--;
    }
  }
  return w;
}

/**
 * Options of each constructor that it uses up rather than passing on
 * to the element it makes, so they are never on the element itself.
 */
const MAKER_OPTIONS: Readonly<Record<string, readonly string[]>> = {
  rect: ["radius"],
  curve: ["closed"],
  arrow: ["head", "bend", "double", "label", "labelSide", "labelSize"],
  blob: ["seed", "wobble", "points"],
};

/**
 * What an element was given that nothing reads: `polygon(points,
 * {smooth: true})` draws a polygon, and without a word the author
 * believes it smooth. Each message names the constructor, the option,
 * and the option or constructor probably meant.
 */
function unknownOptions(el: Element): string[] {
  const known = ELEMENT_KEYS[el.kind] as readonly string[] | undefined;
  if (known === undefined) {
    return [];
  }
  const maker = makerOf(el);
  const unknown = Object.keys(el).filter(
    (k) =>
      !known.includes(k) &&
      (el as unknown as Record<string, unknown>)[k] !== undefined,
  );
  if (unknown.length === 0) {
    return [];
  }
  const name = maker === undefined ? `a ${el.kind} element` : `${maker}()`;
  const options = [
    ...known.filter((k) => !ARGUMENT_KEYS.has(k) && !LIBRARY_KEYS.has(k)),
    ...(maker === undefined ? [] : (MAKER_OPTIONS[maker] ?? [])),
  ];
  return unknown.map((key) => {
    const near = suggest(key, options);
    const elsewhere = Object.entries(MAKER_OPTIONS)
      .filter(([m, opts]) => m !== maker && opts.includes(key))
      .map(([m]) => `${m}()`);
    const instead =
      key === "smooth" && el.kind === "path"
        ? `; for a smooth line through points, use curve(points)${maker === "polygon" ? ", with {closed: true} for an outline" : ""}`
        : near === "" && elsewhere.length > 0
          ? `; ${elsewhere.join(" and ")} take${elsewhere.length === 1 ? "s" : ""} "${key}"`
          : "";
    return `${name} has no option "${key}"${near}, so it is ignored${instead}; its options are ${options.join(", ")}`;
  });
}

/**
 * How wide a halo's stroke is, in ems of its text: half of it lies
 * under the letter, so it clears an eighth of an em around the ink,
 * about what a map's labels keep from the lines beneath them.
 */
export const HALO_WIDTH = 0.25;

/**
 * How far a text's backing reaches past its words, in ems: about the
 * room a halo keeps around the ink.
 */
const BACKING_PAD = 0.15;

/**
 * How far a knockout reaches past its words across, by default: a
 * Sequence label's, in its own units.
 */
export const KNOCKOUT_PAD = 0.05;

/**
 * A patch of the background behind words, x0 to x1 across and y0 to y1
 * up, padded across, so the lines it lies over break behind the words
 * rather than running through them, as a Magnifier's face paints out
 * what lies under it: a Sequence's labels over its lifelines, and text
 * given a "backing".
 */
export function knockout(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  pad: number = KNOCKOUT_PAD,
): PathElement {
  return {
    kind: "path",
    key: "knockout",
    d: rectPath(x0 - pad, y0, x1 - x0 + 2 * pad, y1 - y0, 0),
    fill: "background",
    stroke: null,
  };
}

/**
 * A halo's or a backing's paint: the background for true, or the color
 * it names; none for false, null or "none".
 */
function haloColor(value: Halo | null | undefined, what = "halo"): RGBA | null {
  if (
    value === undefined ||
    value === null ||
    value === false ||
    value === "none"
  ) {
    return null;
  }
  // Component code is untyped at run time: a number here must fail with
  // the same message, not inside the color parser.
  const given: unknown = value;
  const c =
    typeof given === "string" || given === true
      ? flatColor(value === true ? "background" : value, what)
      : "current";
  if (c === "current") {
    throw new RenderError(
      `${what} is true, for the background's color, or a color such as "green-dark"`,
    );
  }
  return c;
}

/** A strike line's weight, and its height above the baseline, in ems. */
const STRIKE_WIDTH = 0.07;
const STRIKE_HEIGHT = 0.3;

/**
 * A line through each line of shaped text, from its first letter's ink
 * to its last, at the middle of the lower-case letters: part of the
 * text's own drawing, so it moves, fades and is placed with the words,
 * and no lint reads it as a line drawn through someone else's text.
 */
function strikePath(
  shaped: Shaped,
  size: number,
  leading: number,
): Path | null {
  const step = size * leading;
  const rows = new Map<number, { x0: number; x1: number }>();
  for (const g of shaped.glyphs) {
    const b = pathBounds(g.path);
    // A glyph's baseline is a whole number of line steps down.
    const row = Math.round(-(b.y0 + b.y1) / 2 / step + 0.3 / leading);
    const r = rows.get(row);
    rows.set(row, {
      x0: Math.min(r?.x0 ?? Infinity, b.x0),
      x1: Math.max(r?.x1 ?? -Infinity, b.x1),
    });
  }
  if (rows.size === 0) {
    return null;
  }
  const b = new PathBuilder();
  for (const [row, { x0, x1 }] of rows) {
    const y = -row * step + size * STRIKE_HEIGHT;
    b.moveTo(x0, y).lineTo(x1, y);
  }
  return b.build();
}

/**
 * The layout box an element tree would occupy, for `ctx.measure`, and
 * for one text element, the lines it wraps to and their height.
 */
export function measure(
  node: string,
  r: Rendered,
  env: FlattenEnv,
): MeasuredBox {
  const box = flatten(node, r, env).box;
  const el = Array.isArray(r) ? undefined : (r as Element | null | undefined);
  if (el?.kind !== "text") {
    return box;
  }
  const lines = shape(el, env.shaper).lines ?? [];
  return { ...box, lines, height: box.y1 - box.y0 };
}

/** The box an element tree's paint covers, for `ctx.ink`. */
export function ink(node: string, r: Rendered, env: FlattenEnv): Box {
  // A halo is paint, but the color of what lies beneath: the text's
  // ink is its letters.
  return flatten(node, r, env).marks.reduce(
    (box, m) => (m.halo === true ? box : union(box, markBox(m))),
    EMPTY_BOX,
  );
}

/**
 * Validates props against a component's schema and renders it. Throws a
 * {@link RenderError} written for the author on bad props or a throw.
 */
export function renderComponent(
  comp: Component,
  name: string,
  props: unknown,
  node: string,
  env: FlattenEnv,
): Element[] {
  const parsed = comp.props.safeParse(
    withSpecies(comp, name, props ?? {}, env.assets),
  );
  if (!parsed.success) {
    const lines = describeIssues(parsed.error);
    throw new RenderError(`${name}: ${lines.join("; ")}`);
  }
  const ctx = contextFor(node, env);
  try {
    return elementsOf(
      memoRender(env.shaper, comp, name, node, parsed.data, ctx, false),
    );
  } catch (err) {
    if (err instanceof RenderError || err instanceof PendingError) {
      throw err;
    }
    if (err instanceof ShapeError) {
      throw new RenderError(`${name}: ${err.message}`);
    }
    throw new RenderError(`${name} threw while rendering: ${messageOf(err)}`);
  }
}

export function contextFor(node: string, env: FlattenEnv): RenderContext {
  return {
    node,
    params: env.params,
    get zoom() {
      return env.zoom?.() ?? 1;
    },
    view: () => env.view?.() ?? { box: FRAME, zoom: 1 },
    fitsView: (fits) => env.fitsView?.(fits),
    ...(env.space === undefined ? {} : { space: env.space }),
    ...(env.between === undefined ? {} : { between: env.between }),
    paramDef: (name: string) => env.paramDefs[name],
    placement: () => env.placement?.(),
    riding: () => env.riding?.(),
    nodeInfo: (id: string) => env.nodes.get(id),
    shapeOf: (name: string) => env.shapeOf?.(name),
    inkOf: (name: string) => env.inkOf?.(name),
    neighbors: () => env.neighbors?.() ?? [],
    peers: () => env.peers?.() ?? [],
    image: (src: string) =>
      Object.hasOwn(env.images ?? {}, src) ? env.images![src] : undefined,
    imageNames: () => Object.keys(env.images ?? {}),
    asset: (name: string) => pinOf(env.assets, name),
    assetNames: () => [
      ...new Set([
        ...Object.keys(env.assets ?? {}),
        ...Object.keys(LEGACY_PINS),
      ]),
    ],
    measure: (r: Rendered) => measure(node, r, env),
    ink: (r: Rendered) => ink(node, r, env),
    steady: <T>(
      key: string,
      choose: (() => T) | InSteps<T>,
      travel?: (from: T, to: T, t: number) => T,
    ): T =>
      env.steady !== undefined
        ? env.steady(key, choose, travel)
        : choose instanceof InSteps
          ? atOnce(choose.steps())
          : choose(),
    random,
    warn: (message: string, prop?: string) => env.warn?.(message, prop),
  };
}

export function messageOf(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : String(err);
}

function parsePath(d: string) {
  try {
    return parseSvgPath(d);
  } catch (err) {
    throw new RenderError(messageOf(err));
  }
}

/**
 * The matrix an element's `at`, `rotate` and `scale` make, turning and
 * sizing it about its `pivot`.
 */
export function placement(el: Element): Matrix {
  const pivot: unknown = el.pivot;
  if (
    pivot !== undefined &&
    !(
      Array.isArray(pivot) &&
      pivot.length === 2 &&
      pivot.every((v) => typeof v === "number" && Number.isFinite(v))
    )
  ) {
    throw new RenderError(
      `pivot must be [x, y], the point in the element's own coordinates that rotate and scale turn it about; got ${JSON.stringify(pivot)}`,
    );
  }
  return placeMatrix(el.at, el.pivot, el.rotate, el.scale);
}

/**
 * A fill or stroke as given: a color, a gradient (whose points are in
 * the coordinates `m` takes to node space), none (null, or "none" as
 * SVG writes it), or currentColor.
 */
function color(
  value: string | Gradient | null | undefined,
  what: string,
  m: Matrix,
): Paint {
  if (value === undefined || value === null) {
    return value;
  }
  if (value === "none") {
    return null;
  }
  if (value === "currentColor") {
    return "current";
  }
  try {
    if (typeof value === "object") {
      const shade = resolveGradient(value, m);
      return { shade, mean: meanColor(shade.stops) };
    }
    return parseColor(value);
  } catch (err) {
    throw new RenderError(`${what}: ${messageOf(err)}`);
  }
}

/** A color that cannot be a gradient: `color` itself, a term's color. */
function flatColor(value: string, what: string): RGBA | "current" {
  // Component code is untyped at run time: anything but a string fails
  // with words, not inside the color parser.
  const given: unknown = value;
  if (typeof given !== "string") {
    throw new RenderError(
      `${what}: ${JSON.stringify(given) ?? String(given)} is not a color; give a palette name such as "teal", "#rrggbb", or leave it out`,
    );
  }
  if (value === "currentColor") {
    return "current";
  }
  try {
    return parseColor(value);
  } catch (err) {
    throw new RenderError(`${what}: ${messageOf(err)}`);
  }
}

/**
 * A resolved paint as a mark carries it: a flat color, or a gradient
 * relative to the mark's own coordinates `m` with its mean color.
 */
function painted(
  paint: RGBA | Shade | null,
  m: Matrix,
  what: "fill" | "stroke",
): { readonly color: RGBA | null; readonly gradient?: MarkGradient } {
  if (paint === null || Array.isArray(paint)) {
    return { color: paint as RGBA | null };
  }
  const { shade, mean } = paint as Shade;
  if (shade.kind === "along") {
    if (what === "fill") {
      throw new RenderError(
        "fill: along() follows a stroke along its length, and a fill has no length to follow; give the fill linear() or radial(), or give along() to the stroke",
      );
    }
    return { color: mean, gradient: shade };
  }
  const gradient = relativeGradient(shade, m);
  return gradient === null ? { color: mean } : { color: mean, gradient };
}

/** A mark's blur, glow and blend, present only when they do something. */
function effects(style: Inherited): {
  blur?: number;
  glow?: number;
  blend?: "screen";
} {
  if (style.blur === 0 && style.glow === 0 && style.blend === undefined) {
    return {};
  }
  return {
    ...(style.blur > 0 ? { blur: style.blur } : {}),
    ...(style.glow > 0 ? { glow: style.glow } : {}),
    ...(style.blend === undefined ? {} : { blend: style.blend }),
  };
}

/** The style with the element's depth, if it gives one. */
function withDepth(style: Inherited, depth: unknown): Inherited {
  return typeof depth === "number" && Number.isFinite(depth)
    ? { ...style, depth }
    : style;
}

/** A mark's depth, for the marks that have one. */
function depthOf(style: Inherited): { depth?: number } {
  return style.depth === undefined ? {} : { depth: style.depth };
}

function layersOf(style: Inherited): { layers?: readonly Layer[] } {
  return style.layers === undefined ? {} : { layers: style.layers };
}

/**
 * The style inside an element that holds others, a group or a nested
 * component, with the element a layer of its own when its opacity makes
 * it translucent: what it holds is drawn together, as one picture, and
 * laid over what is beneath at its opacity. So a group drawn as an
 * outline under a fill fades as one solid, and the outline never shows
 * through the fill. The layer is named by the element's key path, which
 * no node's id can be, so it never takes a node's layer for its own.
 */
function elementLayer(
  style: Inherited,
  opacity: number | undefined,
  keyPath: string,
): Inherited {
  if (opacity === undefined || !(opacity < OPAQUE)) {
    return style;
  }
  const layer: Layer = { id: keyPath, opacity: Math.max(0, opacity) };
  return {
    ...style,
    layers: style.layers === undefined ? [layer] : [...style.layers, layer],
  };
}

function inherit(
  parent: Inherited,
  s: Style,
  m: Matrix,
  joint: Joint | undefined,
): Inherited {
  const blend = blendOf(s.blend);
  return {
    color: paintColor(s.color) ?? parent.color,
    fill: s.fill === undefined ? parent.fill : color(s.fill, "fill", m),
    stroke:
      s.stroke === undefined ? parent.stroke : color(s.stroke, "stroke", m),
    width: s.width ?? parent.width,
    dash: s.dash ?? parent.dash,
    opacity: parent.opacity * (s.opacity ?? 1),
    cap:
      oneOf(s.cap, CAPS, "cap", "how a stroke's open ends are drawn") ??
      parent.cap,
    join:
      oneOf(s.join, JOINS, "join", "how a stroke turns its corners") ??
      parent.join,
    clip: parent.clip,
    joint,
    depth: parent.depth,
    layers: parent.layers,
    trueColor: s.trueColor ?? parent.trueColor,
    held: s.held ?? parent.held,
    container: s.container ?? parent.container,
    spill: s.spill ?? parent.spill,
    scaleWidth: s.scaleWidth ?? parent.scaleWidth,
    pen: s.pen ?? parent.pen,
    blur:
      s.blur === undefined
        ? parent.blur
        : reach(s.blur, "blur", "softens the drawing's edges over"),
    glow:
      s.glow === undefined
        ? parent.glow
        : reach(s.glow, "glow", "spreads a halo of the drawing's light over"),
    blend:
      blend === undefined
        ? parent.blend
        : blend === "normal"
          ? undefined
          : blend,
  };
}

/** A blur's or glow's reach, checked: a distance in scene units. */
function reach(value: unknown, name: string, what: string): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  throw new RenderError(
    `${name} ${what} about that many scene units, so it is a number from 0, such as 0.15; got ${JSON.stringify(value)}`,
  );
}

function blendOf(value: unknown): BlendMode | undefined {
  if (value === undefined || value === "normal" || value === "screen") {
    return value;
  }
  const add =
    value === "add" || value === "plus" || value === "lighter"
      ? `; "${String(value)}" is not offered, since not every renderer can draw it alike: "screen" adds light the same way short of white, which is what makes a glow read as light`
      : "";
  throw new RenderError(
    `blend is how the drawing's light meets what is beneath it: "screen" adds its light, so overlapping glows brighten, and "normal" (the default) covers; got ${JSON.stringify(value)}${add}`,
  );
}

const CAPS: readonly LineCap[] = ["round", "butt", "square"];
const JOINS: readonly LineJoin[] = ["round", "miter", "bevel"];

/**
 * A stroke option checked against the values it may take, since a
 * misspelled one would reach the renderers, which ignore it silently.
 */
function oneOf<T extends string>(
  value: T | undefined,
  allowed: readonly T[],
  name: string,
  what: string,
): T | undefined {
  if (value === undefined || allowed.includes(value)) {
    return value;
  }
  throw new RenderError(
    `${name} is ${what}: ${allowed.map((a) => `"${a}"`).join(", ")}; got ${JSON.stringify(value)}`,
  );
}

/**
 * A group's clip as a path in its own coordinates. A path element's
 * own placement applies, so `rect(4, 2, { at: [1, 0] })` clips where
 * it would draw. Paint on it means nothing and is ignored.
 */
function clipPath(shape: ClipShape, where: string): Path {
  const fail = (why: string): never => {
    throw new RenderError(
      `group "${where}": clip ${why}; give [x0, y0, x1, y1], a polygon's points, or a closed shape such as rect(w, h), circle(r), ellipse(rx, ry) or blob(rx, ry)`,
    );
  };
  let path: Path;
  if (typeof shape === "string") {
    path = parsePath(shape);
  } else if (isBox(shape)) {
    const [x0, y0, x1, y1] = shape;
    if (!(x0 <= x1 && y0 <= y1)) {
      fail(`[${shape.join(", ")}] has x0 > x1 or y0 > y1`);
    }
    path = rectPath(x0, y0, x1 - x0, y1 - y0);
  } else if (isPathElement(shape)) {
    const d = typeof shape.d === "string" ? parsePath(shape.d) : shape.d;
    path = transformPath(d, placement(shape));
  } else if (isPoints(shape)) {
    if (shape.length < 3) {
      fail("has fewer than 3 points, which enclose nothing");
    }
    path = polylinePath(shape, true);
  } else if (
    Array.isArray(shape) &&
    shape.every((s) => Array.isArray((s as { pts?: unknown }).pts))
  ) {
    path = shape as Path;
  } else {
    return fail(`is ${JSON.stringify(shape)}`);
  }
  if (!isFinitePath(path)) {
    fail("has a coordinate that is not a finite number");
  }
  return path;
}

/** A cutaway's cut edge: a dashed line, as a drawn section marks one. */
const RIM_WIDTH = 0.035;
const RIM_DASH: readonly number[] = [0.12, 0.08];

/** The cavity a cutaway opens, unless told: a dark, warm inside. */
const CUTAWAY_GROUND = "#2e2220";

/** The cut edge's color, unless told: pale, as a cut edge catches light. */
const CUTAWAY_RIM = "#e3cfb0";

/** A cutaway's spec, checked; see `GroupElement.cutaway`. */
function cutawayOf(
  spec: unknown,
  where: string,
): { window: Path; open: number; ground: string | null; rim: string | null } {
  const example =
    "{window: curve(points, {closed: true}), open?: 0 to 1, ground?: color or null, rim?: color or null}";
  if (typeof spec !== "object" || spec === null || Array.isArray(spec)) {
    throw new RenderError(
      `cutaway "${where}" takes ${example}; got ${JSON.stringify(spec)}`,
    );
  }
  const o = spec as Record<string, unknown>;
  if (o.window === undefined) {
    throw new RenderError(
      `cutaway "${where}" needs a "window", the outline it opens: ${example}`,
    );
  }
  const open = o.open ?? 1;
  if (typeof open !== "number" || !Number.isFinite(open)) {
    throw new RenderError(
      `cutaway "${where}": "open" is how far the window is open, 0 shut to 1 fully open; got ${JSON.stringify(o.open)}`,
    );
  }
  const paint = (name: "ground" | "rim", fallback: string): string | null => {
    const v = o[name] === undefined ? fallback : o[name];
    if (v !== null && typeof v !== "string") {
      throw new RenderError(
        `cutaway "${where}": "${name}" is a color, or null for none; got ${JSON.stringify(v)}`,
      );
    }
    return v;
  };
  const window = clipPath(o.window as ClipShape, where).map((sub) => ({
    ...sub,
    closed: true,
  }));
  return {
    window,
    open: Math.min(1, Math.max(0, open)),
    ground: paint("ground", CUTAWAY_GROUND),
    rim: paint("rim", CUTAWAY_RIM),
  };
}

/**
 * The size, in node units, of a speck: half a pixel on a 1600 px frame.
 * A clip that fits in one encloses nothing anyone could see.
 */
const CLIP_SPECK = 0.005;

/**
 * A clip's outline, or none when, mapped into node space by `m`, it
 * encloses no area: it fits in a speck or lies flat. A clip shrunk
 * toward nothing, as a circle whose radius a param takes down to 0.001,
 * would still let through a dot of every stroke that crosses it, so a
 * clip that encloses none is given no outline at all, and what it clips
 * draws nothing.
 */
function enclosingOutline(path: Path, m: Matrix): Path {
  const box = pathBounds(transformPath(path, m));
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  return (w >= CLIP_SPECK || h >= CLIP_SPECK) && Math.min(w, h) > 1e-9
    ? path
    : [];
}

function isPoints(v: unknown): v is readonly Vec[] {
  return (
    Array.isArray(v) &&
    v.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        typeof p[0] === "number" &&
        typeof p[1] === "number",
    )
  );
}

function isBox(v: unknown): v is readonly [number, number, number, number] {
  return (
    Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number")
  );
}

function isPathElement(
  v: unknown,
): v is { readonly kind: "path"; readonly d: Path | string } & Element {
  return (
    typeof v === "object" &&
    v !== null &&
    (v as { kind?: unknown }).kind === "path"
  );
}

/**
 * The `color` an element gives what it and its children draw in: none
 * given, `null` or "none", as component code writes `color: p.color ??
 * null`, inherits it, as an unset fill or stroke does.
 */
function paintColor(value: string | null | undefined): RGBA | null {
  const c =
    value === undefined || value === null || value === "none"
      ? undefined
      : flatColor(value, "color");
  if (c === "current") {
    throw new RenderError(
      `color cannot be "currentColor"; it is what currentColor refers to`,
    );
  }
  return c ?? null;
}

/** The color of the innermost keyed term a glyph sits in, if one is given. */
function termColor(
  glyphKey: string,
  colors: Readonly<Record<string, string>>,
): RGBA | undefined {
  const scopes = glyphKey.split("/").slice(0, -1);
  for (let i = scopes.length - 1; i >= 0; i--) {
    const c: string | null | undefined = colors[scopes[i]!];
    if (c !== undefined && c !== null && c !== "none") {
      const rgba = flatColor(c, `colors.${scopes[i]!}`);
      return rgba === "current" ? undefined : rgba;
    }
  }
  return undefined;
}

/** The scripts the bundled fonts draw some of, made on first asking. */
let drawnScripts: Set<string> | undefined;

/**
 * What the check says of characters of a text no bundled font draws:
 * each script none of whose letters are drawn, by name, as a whole;
 * and the characters themselves where the rest of their script is
 * drawn, or they belong to none, as symbols do.
 */
function missingWarning(text: string, missing: readonly string[]): string {
  if (drawnScripts === undefined) {
    drawnScripts = new Set();
    const ranges = [...FONT_RANGES, ...SCRIPT_FONTS.flatMap((s) => s.ranges)];
    for (const [a, b] of ranges) {
      for (let cp = a; cp <= b; cp += 64) {
        const s = scriptOf(cp);
        if (s !== null) {
          drawnScripts.add(s);
        }
      }
    }
  }
  const whole: string[] = [];
  const chars: string[] = [];
  for (const ch of missing) {
    const s = scriptOf(ch.codePointAt(0)!);
    if (s !== null && !drawnScripts.has(s)) {
      if (!whole.includes(s)) {
        whole.push(s);
      }
    } else {
      chars.push(ch);
    }
  }
  const listed = (names: readonly string[]) =>
    names.length === 1
      ? names[0]!
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`;
  const said = text.length > 40 ? `${text.slice(0, 39)}…` : text;
  const parts: string[] = [];
  if (whole.length > 0) {
    parts.push(
      `is written partly or wholly in ${listed(whole)}, ${whole.length === 1 ? "a script" : "scripts"} no bundled font draws, so ${whole.length === 1 ? "that script is" : "those scripts are"} left out (the manual lists the scripts Text draws, under Text)`,
    );
  }
  if (chars.length > 0) {
    const shown = chars
      .slice(0, 8)
      .map(
        (c) =>
          `"${c}" (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")})`,
      )
      .join(", ");
    const more = chars.length > 8 ? ` and ${chars.length - 8} more` : "";
    parts.push(
      `has ${chars.length === 1 ? "a character" : "characters"} no bundled font draws, ${shown}${more}, so ${chars.length === 1 ? "it is" : "they are"} left out; write ${chars.length === 1 ? "it" : "them"} another way, or as TeX in a Math node`,
    );
  }
  return `text "${said}" ${parts.join("; and ")}`;
}

function texColor(value: string, fallback: RGBA | null): RGBA | null {
  try {
    return parseColor(value);
  } catch {
    return fallback;
  }
}

function shape(
  el: Element & { kind: "text" | "math" },
  shaper: Shaper,
): Shaped {
  const size = el.size ?? DEFAULT_TEXT_SIZE;
  if (!(size > 0) || !Number.isFinite(size)) {
    throw new RenderError(`text size must be a positive number, got ${size}`);
  }
  if (el.kind === "math") {
    return shaper.math(el.tex, size, el.display ?? true);
  }
  return shaper.text(String(el.text), {
    size,
    font: el.font ?? "sans",
    weight: el.weight ?? "regular",
    italic: el.italic ?? false,
    leading: el.leading ?? 1.3,
    align: el.align ?? "left",
    ...(el.maxWidth === undefined ? {} : { maxWidth: el.maxWidth }),
  });
}

/** Shifts a shaped box so its alignment point sits at the origin. */
function alignOffset(
  box: Box,
  align: "left" | "center" | "right",
  valign: "baseline" | "middle" | "top" | "bottom",
): Vec {
  const x =
    align === "left"
      ? -box.x0
      : align === "center"
        ? -(box.x0 + box.x1) / 2
        : -box.x1;
  const y =
    valign === "baseline"
      ? 0
      : valign === "middle"
        ? -(box.y0 + box.y1) / 2
        : valign === "top"
          ? -box.y1
          : -box.y0;
  return [x, y];
}
