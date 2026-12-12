/**
 * Writing a frame as an SVG document, through its camera.
 *
 * Geometry is transformed into screen space before it is written, so
 * stroke widths stay what the scene says, whatever a node's scale.
 */

import { BACKGROUND, formatColor } from "./color.ts";
import type { Box, Matrix } from "./geometry.ts";
import {
  EMPTY_BOX,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  isEmpty,
  multiply,
  rotate,
  scale,
  settle,
  transformBox,
  translate,
  union,
} from "./geometry.ts";
import type { LayerGroup } from "./composite.ts";
import { groupChain, layerGroups, opacityWithin } from "./composite.ts";
import type { Clip, Frame, Mark, View } from "./mark.ts";
import { clippedBox, hasEffects } from "./mark.ts";
import type { Look } from "./effects.ts";
import { DARK, effectReach, effectToSvg, paintFor } from "./effects.ts";
import { isFinitePath, pathBounds, toSvgPath, transformPath } from "./path.ts";
import { rasterHref } from "./png.ts";

export interface SvgOptions {
  /** Output width in pixels. The height follows the 16:9 frame. */
  readonly width?: number;
  readonly background?: string | null;
  /**
   * A picture's address by asset key, a data: URL, for marks that show
   * one. A picture it lacks draws as its mark's fill.
   */
  readonly images?: (key: string) => string | undefined;
  /**
   * Starts the names of the picture's clips and effects, so pictures
   * set side by side in one document, as a film's tiles are, do not
   * take each other's by name.
   */
  readonly ids?: string;
  /**
   * The theme to draw in: the scene as authored on its dark background
   * by default. A light look restates colors as the viewer's light
   * theme does; give it a light background too.
   */
  readonly look?: Look;
  /**
   * Drawn inside another picture with its top-left corner at x, y of
   * it, as a film's tile is in its sheet: written as a group placed
   * there, not a document, and each mark that reaches past its frame
   * clipped to it. A nested picture of its own, clipped whole, would be
   * a layer in resvg the size of all its marks, clip or none, and a
   * layer inside it, a mark's filter or a translucent group, could fall
   * outside the reach resvg measures from that layer's corner, which
   * panics it (#214).
   */
  readonly nested?: { readonly x: number; readonly y: number };
  /**
   * Only this part of the frame, [x0, y0, x1, y1] in its units, 0,0 its
   * middle, y up, enlarged to the picture's width, its height following
   * the part's shape: what a camera close-up would show. What lies
   * wholly outside it is left out, and effects are cut to it, as they
   * are to the whole frame without one: resvg panics on a filter or a
   * layer far outside what it draws (#214).
   */
  readonly region?: readonly [number, number, number, number];
}

/**
 * The part of a frame `width` pixels wide that a region shows, as a box
 * in the frame's pixels, y down: all of it without a region.
 */
export function regionBox(
  region: SvgOptions["region"],
  width: number,
  height: number,
): Box {
  if (region === undefined) {
    return { x0: 0, y0: 0, x1: width, y1: height };
  }
  const [x0, y0, x1, y1] = region;
  const px = width / FRAME_WIDTH;
  const py = height / FRAME_HEIGHT;
  return {
    x0: (x0 + FRAME_WIDTH / 2) * px,
    y0: (FRAME_HEIGHT / 2 - y1) * py,
    x1: (x1 + FRAME_WIDTH / 2) * px,
    y1: (FRAME_HEIGHT / 2 - y0) * py,
  };
}

/** The matrix from scene space to screen pixels for a camera view. */
export function screenMatrix(
  view: View,
  width: number,
  fixed: boolean,
): Matrix {
  const px = width / FRAME_WIDTH;
  const height = (width * FRAME_HEIGHT) / FRAME_WIDTH;
  // Screen is y-down with its origin top-left.
  const toScreen: Matrix = [px, 0, 0, -px, width / 2, height / 2];
  if (fixed) {
    return toScreen;
  }
  return multiply(
    toScreen,
    multiply(
      multiply(scale(view.zoom), rotate((-view.rotate * Math.PI) / 180)),
      translate(-view.center[0], -view.center[1]),
    ),
  );
}

/**
 * One mark as an SVG element in screen space. With a viewport, a mark
 * drawn wholly outside it is left out: it shows nothing, and resvg
 * panics on a translucent shape that misses the canvas, which takes the
 * whole process down. A mark with a coordinate that is not finite is
 * left out too, rather than written as "NaN".
 */
export function markToSvg(
  mark: Mark,
  screen: Matrix,
  pxPerUnit: number,
  viewport?: Box,
  images?: SvgOptions["images"],
  look: Look = DARK,
): string {
  if (mark.raster !== undefined) {
    return imageToSvg(mark, screen, rasterHref(mark.raster));
  }
  const href = mark.image === undefined ? undefined : images?.(mark.image);
  if (href !== undefined) {
    return imageToSvg(mark, screen, href);
  }
  const color = paintFor(mark, look);
  const path = transformPath(mark.path, multiply(screen, mark.matrix));
  if (!isFinitePath(path)) {
    return "";
  }
  if (viewport !== undefined) {
    const b = pathBounds(path);
    const reach = mark.stroke === null ? 0 : (mark.width * pxPerUnit) / 2;
    if (
      isEmpty(b) ||
      b.x1 + reach < viewport.x0 ||
      b.x0 - reach > viewport.x1 ||
      b.y1 + reach < viewport.y0 ||
      b.y0 - reach > viewport.y1
    ) {
      return "";
    }
  }
  const d = toSvgPath(path, 2);
  if (d === "") {
    return "";
  }
  const attrs: string[] = [`d="${d}"`];
  attrs.push(
    `fill="${mark.fill === null ? "none" : formatColor(color(mark.fill))}"`,
  );
  if (mark.stroke !== null && mark.width > 0) {
    attrs.push(
      `stroke="${formatColor(color(mark.stroke))}"`,
      `stroke-width="${round(mark.width * pxPerUnit)}"`,
      `stroke-linecap="${mark.cap}"`,
      `stroke-linejoin="${mark.join}"`,
    );
    if (mark.dash !== null && mark.dash.length > 0) {
      attrs.push(
        `stroke-dasharray="${mark.dash.map((v) => round(v * pxPerUnit)).join(" ")}"`,
      );
    }
  }
  // Translucency is written on the paint, not as the element's opacity:
  // resvg composites an element's opacity in a layer of its own, and
  // layers placed far apart inside one another panic it (`safeGroups`),
  // which aborts the process. For a mark with only a fill or only a
  // stroke the result is the same. A translucent node is a group.
  if (mark.opacity < 1) {
    const o = round(Math.max(0, mark.opacity));
    if (mark.fill !== null) {
      attrs.push(`fill-opacity="${o}"`);
    }
    if (mark.stroke !== null && mark.width > 0) {
      attrs.push(`stroke-opacity="${o}"`);
    }
  }
  return `<path ${attrs.join(" ")}/>`;
}

/**
 * A picture mark as an SVG image: the unit square, y down as pictures
 * are, carried onto the mark's rectangle and on to the screen. It sits
 * in a group, which takes the mark's clip: a clip on the image itself
 * would be read in the image's own transformed space, where the clip,
 * written in screen space like every path here, misses it.
 */
function imageToSvg(mark: Mark, screen: Matrix, href: string): string {
  const b = pathBounds(mark.path);
  if (isEmpty(b)) {
    return "";
  }
  const unit: Matrix = [b.x1 - b.x0, 0, 0, -(b.y1 - b.y0), b.x0, b.y1];
  const m = multiply(screen, multiply(mark.matrix, unit));
  if (!m.every(Number.isFinite)) {
    return "";
  }
  const t = m.map((v) => Math.round(settle(v) * 1e4) / 1e4).join(" ");
  const opacity =
    mark.opacity < 1 ? ` opacity="${round(Math.max(0, mark.opacity))}"` : "";
  return `<g${opacity}><image href="${href}" x="0" y="0" width="1" height="1" preserveAspectRatio="none"${cellsAttr(mark)} transform="matrix(${t})"/></g>`;
}

/**
 * How a raster that shows its cells asks to be enlarged: each cell a
 * square of one color, not blended into its neighbors. resvg reads the
 * attribute's "optimizeSpeed" as nearest-neighbor and knows no other
 * value for it; browsers ignore it, so the viewer's renderer asks them
 * for CSS's "pixelated" instead.
 */
function cellsAttr(mark: Mark): string {
  return mark.raster !== undefined && !mark.raster.smooth
    ? ' image-rendering="optimizeSpeed"'
    : "";
}

/**
 * The clips of a frame as SVG clipPath elements, made as marks ask for
 * them. Marks of one clipped group share one, and a clip inside
 * another clips its outline by the outer one, so a mark refers only to
 * its innermost clip. A clip is matched by its key and its outline on
 * screen, since mid-morph the marks of one group can carry different
 * outlines of it.
 */
class SvgClips {
  readonly defs: string[] = [];
  readonly #ids = new Map<string, string>();
  readonly #prefix: string;
  readonly #frame: Box;

  /** `frame` is what the picture shows, for marks kept inside it. */
  constructor(prefix: string, frame: Box) {
    this.#prefix = prefix;
    this.#frame = frame;
  }

  /**
   * The id of a mark's innermost clip, or "" when it shows nothing.
   * `framed` keeps the mark inside the picture's frame too, outermost.
   */
  id(clips: readonly Clip[], screen: Matrix, framed = false): string {
    let outer: string | undefined;
    if (framed) {
      outer = `${this.#prefix}frame`;
      if (!this.#ids.has(">frame")) {
        this.#ids.set(">frame", outer);
        const { x0, y0, x1, y1 } = this.#frame;
        const d = [x0, y0, x1 - x0, y1 - y0].map((n) => +settle(n).toFixed(3));
        this.defs.push(
          `<clipPath id="${outer}" clipPathUnits="userSpaceOnUse"><rect x="${d[0]}" y="${d[1]}" width="${d[2]}" height="${d[3]}"/></clipPath>`,
        );
      }
    }
    for (const c of clips) {
      const d = toSvgPath(transformPath(c.path, multiply(screen, c.matrix)), 2);
      if (d === "") {
        return "";
      }
      const name = `${outer ?? ""}>${c.key}>${d}`;
      let id = this.#ids.get(name);
      if (id === undefined) {
        id = `${this.#prefix}clip${this.#ids.size}`;
        this.#ids.set(name, id);
        const within = outer === undefined ? "" : ` clip-path="url(#${outer})"`;
        this.defs.push(
          `<clipPath id="${id}" clipPathUnits="userSpaceOnUse"${within}><path d="${d}"/></clipPath>`,
        );
      }
      outer = id;
    }
    return outer ?? "";
  }
}

export function frameToSvg(
  frame: Pick<Frame, "marks" | "view">,
  options: SvgOptions = {},
): string {
  const width = options.width ?? 1600;
  const height = Math.round((width * FRAME_HEIGHT) / FRAME_WIDTH);
  const background =
    options.background === undefined ? BACKGROUND : options.background;
  // What the picture shows, in the whole frame's pixels: everything
  // below is culled and cut against it, so a region is drawn as if the
  // frame were only that part (#214), never the whole frame narrowed.
  const viewport = regionBox(options.region, width, height);
  const vw = viewport.x1 - viewport.x0;
  const vh = viewport.y1 - viewport.y0;
  // At least a pixel tall: resvg refuses a picture of no size.
  const tall =
    options.region === undefined
      ? height
      : Math.max(1, Math.round((width * vh) / vw));
  const fit = (n: number) => +settle(n).toFixed(3);
  const nested = options.nested;
  // A nested picture is its frame scaled to its width and placed.
  const scale = width / vw;
  const parts: string[] = [
    nested === undefined
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${tall}" viewBox="${[viewport.x0, viewport.y0, vw, vh].map(fit).join(" ")}">`
      : `<g transform="matrix(${[scale, 0, 0, scale, nested.x - viewport.x0 * scale, nested.y - viewport.y0 * scale].map(fit).join(" ")})">`,
  ];
  // The background covers the whole frame, which a picture's own canvas
  // cuts to what shows; nested, it covers its tile alone, to the tile's
  // last whole pixel.
  if (background !== null) {
    parts.push(
      nested === undefined || options.region === undefined
        ? `<rect width="${width}" height="${height}" fill="${background}"/>`
        : `<rect x="${fit(viewport.x0)}" y="${fit(viewport.y0)}" width="${fit(vw)}" height="${fit(tall / scale)}" fill="${background}"/>`,
    );
  }
  const scene = screenMatrix(frame.view, width, false);
  const fixed = screenMatrix(frame.view, width, true);
  const px = width / FRAME_WIDTH;
  const ids = options.ids ?? "";
  const look = options.look ?? DARK;
  const clips = new SvgClips(ids, viewport);
  const body: string[] = [];
  let effects = 0;
  // Where each mark may show on the picture, found before any is
  // written: whether a translucent layer is drawn as a group turns on
  // the room its marks take (`safeGroups`).
  const shown: {
    mark: Mark;
    screen: Matrix;
    zoom: number;
    box: Box;
    room: Box;
  }[] = [];
  for (const mark of frame.marks) {
    if (mark.opacity <= 0) {
      continue;
    }
    const zoom = mark.fixed ? 1 : frame.view.zoom;
    const screen = mark.fixed ? fixed : scene;
    // A mark wholly off the picture, or wholly hidden by its clips, is
    // left out, which spares resvg an empty layer for it to paint. Its
    // stroke counts: half of it reaches past the path it follows.
    const half =
      (mark.stroke === null ? 0 : mark.width / 2) + effectReach(mark);
    const drawn = transformBox(mark.matrix, pathBounds(mark.path));
    const whole = {
      x0: drawn.x0 - half,
      y0: drawn.y0 - half,
      x1: drawn.x1 + half,
      y1: drawn.y1 + half,
    };
    const inScene = clippedBox(whole, mark.clip);
    const box = transformBox(screen, inScene);
    if (
      isEmpty(inScene) ||
      !(
        box.x1 >= viewport.x0 &&
        box.x0 <= viewport.x1 &&
        box.y1 >= viewport.y0 &&
        box.y0 <= viewport.y1
      )
    ) {
      continue;
    }
    // resvg sizes a clipped mark's layer by all of it, clip or none.
    shown.push({
      mark,
      screen,
      zoom,
      box,
      room: transformBox(screen, whole),
    });
  }
  const groups = layerGroups(shown.map((s) => s.mark));
  const safe = safeGroups(
    groups,
    shown.map((s) => s.room),
    viewport,
  );
  // The groups open where the last mark was written, outermost first.
  let open: readonly LayerGroup[] = [];
  shown.forEach(({ mark: whole, screen, zoom, box }, i) => {
    const chain = groupChain(groups[i]!, (g) => safe.has(g));
    const within = opacityWithin(whole, chain);
    const mark =
      within === whole.opacity ? whole : { ...whole, opacity: within };
    // Inside another picture, a mark reaching past this one's frame is
    // kept inside it by a clip of its own, as the canvas keeps a
    // picture's own (`nested`). A filter's region pads a mark's reach
    // by 2 pixels, which count.
    const framed =
      nested !== undefined &&
      !(
        box.x0 - 2 >= viewport.x0 &&
        box.y0 - 2 >= viewport.y0 &&
        box.x1 + 2 <= viewport.x1 &&
        box.y1 + 2 <= viewport.y1
      );
    // Marks with effects go through the writer the viewer uses too.
    // Pictures carry none, so they are always drawn as pictures.
    const effect = hasEffects(mark);
    const svg = effect
      ? effectToSvg(
          mark,
          screen,
          px * zoom,
          `${ids}fx${effects++}`,
          look,
          viewport,
        )
      : markToSvg(mark, screen, px * zoom, viewport, options.images, look);
    const clip =
      svg === "" || (mark.clip === undefined && !framed)
        ? ""
        : clips.id(mark.clip ?? [], screen, framed);
    if (svg === "" || (mark.clip !== undefined && clip === "")) {
      return;
    }
    // A group opens only around a mark that draws, so none is empty.
    let k = 0;
    while (k < open.length && k < chain.length && open[k] === chain[k]) {
      k++;
    }
    body.push("</g>".repeat(open.length - k));
    for (const g of chain.slice(k)) {
      body.push(`<g opacity="${round(g.opacity)}">`);
    }
    open = chain;
    body.push(clip === "" ? svg : clipped(svg, clip));
  });
  body.push("</g>".repeat(open.length));
  if (clips.defs.length > 0) {
    parts.push(`<defs>${clips.defs.join("")}</defs>`);
  }
  parts.push(...body, nested === undefined ? "</svg>" : "</g>");
  return parts.join("");
}

/**
 * A mark's SVG, its defs first, clipped by the clipPath `clip`. One
 * element takes the clip itself: a picture's group, a plain mark's path,
 * or the path or group that carries a mark's filter. A filtered mark is
 * then one layer in resvg, filter and clip together, rather than a
 * clip's layer the size of all the mark draws holding the filter's,
 * which resvg can place out of its reach and panic (#214). A mark with
 * effects drawn as several elements and no filter goes in a group that
 * takes the clip.
 */
function clipped(svg: string, clip: string): string {
  const defs = /^<defs>.*?<\/defs>/.exec(svg)?.[0] ?? "";
  const rest = svg.slice(defs.length);
  const attr = ` clip-path="url(#${clip})"`;
  return oneElement(rest)
    ? `${defs}${rest.replace(/^<(path|g)([ >/])/, `<$1${attr}$2`)}`
    : `${defs}<g${attr}>${rest}</g>`;
}

/** Whether SVG text is a single path or a single group, whole. */
function oneElement(svg: string): boolean {
  if (svg.startsWith("<path")) {
    return svg.indexOf("<", 1) < 0;
  }
  if (!svg.startsWith("<g")) {
    return false;
  }
  // The first group closes at the very end: no element follows it.
  let depth = 0;
  for (const tag of svg.matchAll(/<(\/?)g\b[^>]*?(\/?)>/g)) {
    if (tag[1] === "/") {
      depth--;
    } else if (tag[2] !== "/") {
      depth++;
    }
    if (depth === 0) {
      return tag.index + tag[0].length === svg.length;
    }
  }
  return false;
}

/**
 * The groups resvg can be given safely. resvg 2.6 draws a group that
 * has an opacity, a clip or a filter into a picture of its own, the
 * size of what it holds, placed against the group around it, and it
 * panics (geom.rs's fit_to_rect) when such a picture inside another
 * starts more than twice the canvas's width right of the other's
 * corner, or twice its height below it. What is drawn starts on the
 * picture, so a group whose marks start no further than three quarters
 * of the picture above or left of it keeps every picture inside it in
 * reach. One whose marks reach further, as a figure seen close up
 * may, is drawn without its group, each mark at its whole opacity.
 *
 * A picture nested in another, as a film's tile is in its sheet, is no
 * group of its own (`nested`), so the same holds of its groups: placed
 * within the sheet, a group starts no further from the sheet's corner,
 * and what it holds no further past it.
 */
function safeGroups(
  groups: readonly (LayerGroup | null)[],
  rooms: readonly Box[],
  viewport: Box,
): Set<LayerGroup> {
  const near = (b: Box) =>
    b.x0 >= viewport.x0 - 0.75 * (viewport.x1 - viewport.x0) &&
    b.y0 >= viewport.y0 - 0.75 * (viewport.y1 - viewport.y0);
  const room = new Map<LayerGroup, Box>();
  groups.forEach((group, i) => {
    const b = rooms[i]!;
    for (let g = group; g !== null; g = g.parent) {
      room.set(g, union(room.get(g) ?? EMPTY_BOX, b));
    }
  });
  const safe = new Set<LayerGroup>();
  for (const [g, b] of room) {
    if (near(b)) {
      safe.add(g);
    }
  }
  return safe;
}

function round(v: number): number {
  return Math.round(settle(v) * 100) / 100;
}
