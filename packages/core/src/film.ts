/**
 * A contact sheet: frames of a beat laid out in a grid, each labeled
 * with its moment, so motion can be checked in one picture.
 *
 * Labels are shaped into outlines like every other piece of text in
 * VizMode, rather than left as SVG text for the rasterizer to set. A
 * rasterizer with no system fonts, such as one in a Worker, would
 * otherwise draw the sheet with blank labels.
 */

import type { Frame, Shaper } from "@vizmode/scene";
import { FRAME_HEIGHT, FRAME_WIDTH, frameToSvg, paths } from "@vizmode/scene";

/** One frame of a sheet and the words printed under it. */
export interface Tile {
  readonly frame: Pick<Frame, "marks" | "view">;
  readonly label: string;
}

export interface SheetOptions {
  /** The sheet's width in pixels; tiles share it. */
  readonly width: number;
  readonly columns: number;
}

/** How many columns a sheet of `count` tiles reads best in. */
export function sheetColumns(count: number): number {
  return count <= 4 ? count : count <= 12 ? 4 : 6;
}

/** The space between tiles, in pixels, drawn as the sheet's black. */
const GUTTER = 6;

const LABEL_COLOR = "#a8adb3";

/** Lays tiles out left to right, top to bottom, as one SVG document. */
export function contactSheet(
  tiles: readonly Tile[],
  options: SheetOptions,
  shaper: Shaper,
): string {
  const columns = Math.max(1, Math.min(options.columns, tiles.length));
  const tileW = Math.floor((options.width - (columns - 1) * GUTTER) / columns);
  const tileH = Math.round((tileW * FRAME_HEIGHT) / FRAME_WIDTH);
  const labelH = Math.max(18, Math.round(tileW * 0.07));
  const size = Math.round(labelH * 0.62);
  const rows = Math.ceil(tiles.length / columns);
  const width = columns * tileW + (columns - 1) * GUTTER;
  const height = rows * (tileH + labelH) + (rows - 1) * GUTTER;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="#000"/>`,
  ];
  tiles.forEach((tile, i) => {
    const x = (i % columns) * (tileW + GUTTER);
    const y = Math.floor(i / columns) * (tileH + labelH + GUTTER);
    // A nested svg clips its content to its own box, so a frame whose
    // camera has zoomed in cannot spill into its neighbors.
    parts.push(
      frameToSvg(tile.frame, { width: tileW }).replace(
        /^<svg [^>]*>/,
        `<svg x="${x}" y="${y}" width="${tileW}" height="${tileH}" viewBox="0 0 ${tileW} ${tileH}">`,
      ),
      label(
        tile.label,
        x + size * 0.4,
        y + tileH + labelH * 0.72,
        size,
        shaper,
      ),
    );
  });
  parts.push("</svg>");
  return parts.join("");
}

/** A line of text as outlines, its baseline starting at `x`, `y`. */
function label(
  text: string,
  x: number,
  y: number,
  size: number,
  shaper: Shaper,
): string {
  const shaped = shaper.text(text, {
    size,
    font: "mono",
    weight: "regular",
    italic: false,
    leading: 1.2,
    align: "left",
  });
  // Shaped glyphs are y-up from the baseline; the sheet is y-down.
  const d = shaped.glyphs
    .map((g) =>
      paths.toSvgPath(paths.transformPath(g.path, [1, 0, 0, -1, x, y]), 2),
    )
    .join("");
  return d === "" ? "" : `<path d="${d}" fill="${LABEL_COLOR}"/>`;
}
