/**
 * Flattening an element tree into marks.
 *
 * Uses of components are expanded in place, text and math are shaped
 * into glyphs, and paint and transforms are inherited down the tree.
 * Every mark gets a key path built from the element keys above it, so
 * the same thing drawn in two frames carries the same key.
 */

import { INK, parseColor } from "./color.ts";
import type { RGBA } from "./color.ts";
import type {
  Component,
  ImageTable,
  Ink,
  Library,
  RenderContext,
} from "./component.ts";
import { describeIssues, random } from "./component.ts";
import type {
  ClipShape,
  Element,
  Halo,
  LineCap,
  LineJoin,
  Rendered,
  Style,
} from "./element.ts";
import { ARGUMENT_KEYS, ELEMENT_KEYS, elementsOf, makerOf } from "./element.ts";
import { suggest } from "./suggest.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  IDENTITY,
  multiply,
  rotate,
  scale,
  transformBox,
  translate,
  union,
} from "./geometry.ts";
import type { Value } from "./expr.ts";
import type { Clip, Mark, NodeInfo } from "./mark.ts";
import { HALO_SUFFIX, clippedBox, markBox } from "./mark.ts";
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
import type { Shaped, Shaper } from "./shape.ts";
import { PendingError, ShapeError } from "./shape.ts";

/** Default stroke width, in scene units: about 4 px on a 1600 px frame. */
export const DEFAULT_WIDTH = 0.04;

/** What an image's mark is filled with: a dark gray, as a frame waiting for its picture. */
const IMAGE_GROUND: RGBA = parseColor("#2e2e2e");

/** Default text size, in scene units: the frame is 9 units tall. */
export const DEFAULT_TEXT_SIZE = 0.42;

/** The deepest components may nest, which also stops runaway recursion. */
const MAX_DEPTH = 32;

/** A failure inside one node's render, with the prop it concerns if any. */
export class RenderError extends Error {
  readonly prop: string | undefined;

  constructor(message: string, prop?: string) {
    super(message);
    this.name = "RenderError";
    this.prop = prop;
  }
}

/** What a node's element tree flattened to, in the node's own space. */
export interface Flattened {
  readonly marks: Mark[];
  /** The layout box: text's advance boxes, paths' geometric bounds. */
  readonly box: Box;
  /** TeX term boxes by id, first occurrence wins. */
  readonly parts: Record<string, Box>;
  readonly warnings: string[];
}

/** A paint: a color, none, unset, or the inherited `color` ("currentColor"). */
type Paint = RGBA | null | undefined | "current";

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
  readonly trueColor: boolean;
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
  trueColor: false,
};

export interface FlattenEnv {
  readonly library: Library;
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
  /** The area a placed node paints; see `RenderContext.shapeOf`. */
  readonly shapeOf?: (name: string) => Painted | undefined;
  /** What a placed node draws; see `RenderContext.inkOf`. */
  readonly inkOf?: (name: string) => Ink | undefined;
  /** The other nodes placed so far; see `RenderContext.neighbors`. */
  readonly neighbors?: () => readonly string[];
  /** The session's pictures; see `RenderContext.image`. */
  readonly images?: ImageTable;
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
    if (keyed.some((k) => typeof k.el.depth === "number")) {
      keyed.sort(
        (a, b) =>
          (b.el.depth ?? -Infinity) - (a.el.depth ?? -Infinity) || a.i - b.i,
      );
    }
    for (const { el, key } of keyed) {
      walk(el, `${prefix}/${key}`, m, style, depth);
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
    if (el.kind === "use") {
      if (depth >= MAX_DEPTH) {
        throw new RenderError(`components nest deeper than ${MAX_DEPTH}`);
      }
      const comp = env.library.get(el.component);
      if (comp === undefined) {
        throw new RenderError(`uses unknown component "${el.component}"`);
      }
      const style =
        el.opacity === undefined
          ? inherited
          : { ...inherited, opacity: inherited.opacity * el.opacity };
      const elements = renderComponent(comp, el.component, el.props, node, env);
      walkList(elements, keyPath, m, style, depth + 1);
      return;
    }
    const style = inherit(inherited, el);
    switch (el.kind) {
      case "group": {
        if (el.clip === undefined) {
          walkList(elementsOf(el.children), keyPath, m, style, depth);
          return;
        }
        const clip: Clip = {
          key: keyPath,
          path: clipPath(el.clip, keyPath.slice(node.length + 1)),
          matrix: m,
        };
        walkList(
          elementsOf(el.children),
          keyPath,
          m,
          { ...style, clip: [...(style.clip ?? []), clip] },
          depth,
        );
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
          style.width <= 0
            ? null
            : style.stroke === undefined || style.stroke === "current"
              ? current
              : style.stroke;
        if (style.width <= 0 && fill === null) {
          box = union(
            box,
            clippedBox(transformBox(m, pathBounds(path)), style.clip),
          );
          return;
        }
        out.marks.push({
          key: keyPath,
          node,
          path,
          matrix: m,
          fill,
          stroke,
          width: style.width,
          dash: style.dash,
          opacity: style.opacity,
          cap: style.cap,
          join: style.join,
          fixed: env.fixed,
          ...(style.trueColor ? { trueColor: true } : {}),
          ...(style.clip === undefined ? {} : { clip: style.clip }),
        });
        // A clipped drawing takes up only the room it shows.
        box = union(
          box,
          clippedBox(transformBox(m, pathBounds(path)), style.clip),
        );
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
          trueColor: true,
          image: el.asset,
          ...(style.clip === undefined ? {} : { clip: style.clip }),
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
          const chars = shaped.missing
            .map(
              (c) =>
                `"${c}" (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")})`,
            )
            .join(", ");
          const text = String(el.text);
          env.warn?.(
            `text "${text.length > 40 ? `${text.slice(0, 39)}…` : text}" has ${shaped.missing.length === 1 ? "a character" : "characters"} no bundled font draws, ${chars}, so ${shaped.missing.length === 1 ? "it is" : "they are"} left out; write ${shaped.missing.length === 1 ? "it" : "them"} another way, or as TeX in a Math node`,
          );
        }
        const offset = alignOffset(
          shaped.box,
          el.align ?? "left",
          el.valign ?? "baseline",
        );
        const gm = multiply(m, translate(offset[0], offset[1]));
        const size = el.size ?? DEFAULT_TEXT_SIZE;
        const current = style.color ?? INK;
        const fill =
          style.fill === undefined || style.fill === "current"
            ? current
            : style.fill;
        const stroke =
          style.stroke === "current" ? current : (style.stroke ?? null);
        const termColors =
          el.kind === "math" && el.colors !== undefined ? el.colors : undefined;
        const textSize =
          size * Math.sqrt(Math.abs(gm[0] * gm[3] - gm[1] * gm[2]));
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
              halo: true,
              ...(style.clip === undefined ? {} : { clip: style.clip }),
            });
          }
        }
        for (const g of shaped.glyphs) {
          const term =
            termColors === undefined ? undefined : termColor(g.key, termColors);
          out.marks.push({
            key: `${keyPath}/${g.key}`,
            node,
            path: g.path,
            matrix: gm,
            fill:
              term !== undefined
                ? term
                : g.color === undefined
                  ? fill
                  : texColor(g.color, fill),
            stroke,
            width: style.width,
            dash: null,
            opacity: style.opacity,
            cap: style.cap,
            join: style.join,
            glyph: g.text,
            textSize,
            fixed: env.fixed,
            ...(style.trueColor ? { trueColor: true } : {}),
            ...(style.clip === undefined ? {} : { clip: style.clip }),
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
              stroke: fill,
              width: size * STRIKE_WIDTH,
              dash: null,
              opacity: style.opacity,
              cap: "butt",
              join: style.join,
              fixed: env.fixed,
              ...(style.trueColor ? { trueColor: true } : {}),
              ...(style.clip === undefined ? {} : { clip: style.clip }),
            });
          }
        }
        for (const [id, b] of Object.entries(shaped.parts)) {
          out.parts[id] ??= transformBox(gm, b);
        }
        box = union(box, clippedBox(transformBox(gm, shaped.box), style.clip));
        return;
      }
    }
  };
  walkList(elementsOf(rendered), node, IDENTITY, ROOT_STYLE, 0);
  return { ...out, box };
}

/**
 * Options of each constructor that it uses up rather than passing on
 * to the element it makes, so they are never on the element itself.
 */
const MAKER_OPTIONS: Readonly<Record<string, readonly string[]>> = {
  rect: ["radius"],
  curve: ["closed"],
  arrow: ["head", "bend", "double"],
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
    ...known.filter((k) => !ARGUMENT_KEYS.has(k)),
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

/** A halo's paint: the background for true, or the color it names. */
function haloColor(value: Halo | undefined): RGBA | null {
  if (value === undefined || value === false) {
    return null;
  }
  const c = color(value === true ? "background" : value, "halo");
  if (c === "current" || c === null || c === undefined) {
    throw new RenderError(
      'halo is true, for the background\'s color, or a color such as "green-dark"',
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

/** The layout box an element tree would occupy, for `ctx.measure`. */
export function measure(node: string, r: Rendered, env: FlattenEnv): Box {
  return flatten(node, r, env).box;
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
  const parsed = comp.props.safeParse(props ?? {});
  if (!parsed.success) {
    const lines = describeIssues(parsed.error);
    throw new RenderError(`${name}: ${lines.join("; ")}`);
  }
  const ctx = contextFor(node, env);
  try {
    return elementsOf(comp.render(parsed.data, ctx));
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
    paramDef: (name: string) => env.paramDefs[name],
    nodeInfo: (id: string) => env.nodes.get(id),
    shapeOf: (name: string) => env.shapeOf?.(name),
    inkOf: (name: string) => env.inkOf?.(name),
    neighbors: () => env.neighbors?.() ?? [],
    image: (src: string) =>
      Object.hasOwn(env.images ?? {}, src) ? env.images![src] : undefined,
    imageNames: () => Object.keys(env.images ?? {}),
    measure: (r: Rendered) => measure(node, r, env),
    ink: (r: Rendered) => ink(node, r, env),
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
  let m = IDENTITY;
  if (el.at !== undefined) {
    m = translate(el.at[0], el.at[1]);
  }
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
  const [px, py] = el.pivot ?? [0, 0];
  m = multiply(m, translate(px, py));
  if (el.rotate !== undefined && el.rotate !== 0) {
    m = multiply(m, rotate((el.rotate * Math.PI) / 180));
  }
  if (el.scale !== undefined) {
    const s: Vec =
      typeof el.scale === "number" ? [el.scale, el.scale] : el.scale;
    m = multiply(m, scale(s[0], s[1]));
  }
  return multiply(m, translate(-px, -py));
}

function color(value: string | null | undefined, what: string): Paint {
  if (value === undefined || value === null) {
    return value;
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

function inherit(parent: Inherited, s: Style): Inherited {
  return {
    color: paintColor(s.color) ?? parent.color,
    fill: s.fill === undefined ? parent.fill : color(s.fill, "fill"),
    stroke: s.stroke === undefined ? parent.stroke : color(s.stroke, "stroke"),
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
    trueColor: s.trueColor ?? parent.trueColor,
  };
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

function paintColor(value: string | undefined): RGBA | null {
  const c = color(value, "color");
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
    const c = colors[scopes[i]!];
    if (c !== undefined) {
      const rgba = color(c, `colors.${scopes[i]!}`);
      return rgba === "current" || rgba === null || rgba === undefined
        ? undefined
        : rgba;
    }
  }
  return undefined;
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
