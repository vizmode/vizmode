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
  translate,
} from "./geometry.ts";
import type { Frame, Mark, View } from "./mark.ts";
import { isFinitePath, pathBounds, toSvgPath, transformPath } from "./path.ts";

export interface SvgOptions {
  /** Output width in pixels. The height follows the 16:9 frame. */
  readonly width?: number;
  readonly background?: string | null;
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
): string {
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
  attrs.push(`fill="${mark.fill === null ? "none" : formatColor(mark.fill)}"`);
  if (mark.stroke !== null && mark.width > 0) {
    attrs.push(
      `stroke="${formatColor(mark.stroke)}"`,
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
  for (const mark of frame.marks) {
    if (mark.opacity <= 0) {
      continue;
    }
    const zoom = mark.fixed ? 1 : frame.view.zoom;
    parts.push(
      markToSvg(mark, mark.fixed ? fixed : scene, px * zoom, viewport),
    );
  }
  parts.push("</svg>");
  return parts.join("");
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}
