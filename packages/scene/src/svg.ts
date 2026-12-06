/**
 * Writing a frame as an SVG document, through its camera.
 *
 * Geometry is transformed into screen space before it is written, so
 * stroke widths stay what the scene says, whatever a node's scale.
 */

import { BACKGROUND, formatColor } from "./color.ts";
import type { Box, Matrix } from "./geometry.ts";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  isEmpty,
  multiply,
  rotate,
  scale,
  transformBox,
  translate,
} from "./geometry.ts";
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
  // some combinations of those layers in a nested picture (a film's
  // tiles) panic it, which aborts the process. For a mark with only a
  // fill or only a stroke the result is the same.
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
  const t = m.map((v) => Math.round(v * 1e4) / 1e4).join(" ");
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

  constructor(prefix: string) {
    this.#prefix = prefix;
  }

  /** The id of a mark's innermost clip, or "" when it shows nothing. */
  id(clips: readonly Clip[], screen: Matrix): string {
    let outer: string | undefined;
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
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];
  if (background !== null) {
    parts.push(
      `<rect width="${width}" height="${height}" fill="${background}"/>`,
    );
  }
  const scene = screenMatrix(frame.view, width, false);
  const fixed = screenMatrix(frame.view, width, true);
  const px = width / FRAME_WIDTH;
  const viewport: Box = { x0: 0, y0: 0, x1: width, y1: height };
  const ids = options.ids ?? "";
  const look = options.look ?? DARK;
  const clips = new SvgClips(ids);
  const body: string[] = [];
  let effects = 0;
  for (const mark of frame.marks) {
    if (mark.opacity <= 0) {
      continue;
    }
    const zoom = mark.fixed ? 1 : frame.view.zoom;
    const screen = mark.fixed ? fixed : scene;
    // Marks with effects go through the writer the viewer uses too.
    // Pictures carry none, so they are always drawn as pictures.
    const effect = hasEffects(mark);
    const draw = (): string =>
      effect
        ? effectToSvg(
            mark,
            screen,
            px * zoom,
            `${ids}fx${effects++}`,
            look,
            viewport,
          )
        : markToSvg(mark, screen, px * zoom, viewport, options.images, look);
    if (mark.clip === undefined) {
      body.push(draw());
      continue;
    }
    // A mark its clips hide wholly is left out, like one off the
    // picture, which spares resvg an empty layer for it to paint. Its
    // stroke counts: half of it reaches past the path it follows.
    const half =
      (mark.stroke === null ? 0 : mark.width / 2) + effectReach(mark);
    const drawn = transformBox(mark.matrix, pathBounds(mark.path));
    const shown = clippedBox(
      {
        x0: drawn.x0 - half,
        y0: drawn.y0 - half,
        x1: drawn.x1 + half,
        y1: drawn.y1 + half,
      },
      mark.clip,
    );
    const onScreen = transformBox(screen, shown);
    if (
      isEmpty(shown) ||
      onScreen.x1 < 0 ||
      onScreen.x0 > width ||
      onScreen.y1 < 0 ||
      onScreen.y0 > height
    ) {
      continue;
    }
    const svg = draw();
    const id = svg === "" ? "" : clips.id(mark.clip, screen);
    if (id !== "") {
      // A plain mark or a picture is one element, which takes the clip;
      // a mark with effects may be several, and its defs, so a group
      // around them takes it.
      body.push(
        effect
          ? `<g clip-path="url(#${id})">${svg}</g>`
          : svg.replace(/^<(path|g)([ >])/, `<$1 clip-path="url(#${id})"$2`),
      );
    }
  }
  if (clips.defs.length > 0) {
    parts.push(`<defs>${clips.defs.join("")}</defs>`);
  }
  parts.push(...body, "</svg>");
  return parts.join("");
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}
