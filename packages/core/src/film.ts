/**
 * A contact sheet: frames of a beat laid out in a grid, each labeled
 * with its moment, so motion can be checked in one picture.
 *
 * Labels are shaped into outlines like every other piece of text in
 * VizMode, rather than left as SVG text for the rasterizer to set. A
 * rasterizer with no system fonts, such as one in a Worker, would
 * otherwise draw the sheet with blank labels.
 */

import type { Frame, PlayFrame, Shaper } from "@vizmode/scene";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  LIGHT,
  LIGHT_BACKGROUND,
  frameToSvg,
  paths,
  wordsOf,
} from "@vizmode/scene";
import type { Region } from "./region.ts";

/** One frame of a sheet and the words printed under it. */
export interface Tile {
  readonly frame: Pick<Frame, "marks" | "view">;
  readonly label: string;
}

export interface SheetOptions {
  /** The sheet's width in pixels; tiles share it. */
  readonly width: number;
  readonly columns: number;
  /** Where each tile's pictures are; see SvgOptions.images. */
  readonly images?: (key: string) => string | undefined;
  /**
   * Only this part of the frame in each tile, enlarged to the tile's
   * width, its height following the region's shape (region.ts).
   */
  readonly region?: Region;
  /**
   * Each frame as the viewer's light theme shows it, on white. The
   * sheet's gutters and labels stay as they are.
   */
  readonly light?: boolean;
}

// Kept beside the jobs that draw sheets, which load without the evaluator.
export { sheetColumns } from "./jobs.ts";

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
  // The whole frame's height at the tile's width, and the part of it
  // each tile shows: all of it, or the region, in the frame's pixels.
  const frameH = Math.round((tileW * FRAME_HEIGHT) / FRAME_WIDTH);
  const region = options.region;
  const shown =
    region === undefined
      ? [0, 0, tileW, frameH]
      : [
          ((region[0] + FRAME_WIDTH / 2) * tileW) / FRAME_WIDTH,
          ((FRAME_HEIGHT / 2 - region[3]) * frameH) / FRAME_HEIGHT,
          ((region[2] - region[0]) * tileW) / FRAME_WIDTH,
          ((region[3] - region[1]) * frameH) / FRAME_HEIGHT,
        ];
  const tileH = Math.round((tileW * shown[3]!) / shown[2]!);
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
    // camera has zoomed in cannot spill into its neighbors. Each tile
    // names its clips and effects apart: ids are the whole document's,
    // and every tile would number its own from 0, so tiles would take
    // one another's clips and filters.
    parts.push(
      frameToSvg(tile.frame, {
        width: tileW,
        ids: `t${i}`,
        nested: true,
        ...(options.images === undefined ? {} : { images: options.images }),
        ...(options.light === true
          ? { look: LIGHT, background: LIGHT_BACKGROUND }
          : {}),
      }).replace(
        /^<svg [^>]*>/,
        `<svg x="${x}" y="${y}" width="${tileW}" height="${tileH}" viewBox="${shown.map((n) => +n.toFixed(3)).join(" ")}">`,
      ),
      // Clipped to its tile, so a long label, with the notes sounding,
      // cannot run into the next one.
      `<svg x="${x}" y="${y + tileH}" width="${tileW}" height="${labelH}">`,
      label(tile.label, size * 0.4, labelH * 0.72, size, shaper),
      "</svg>",
    );
  });
  parts.push("</svg>");
  return parts.join("");
}

/**
 * A film tile's label: its time, the line and word being spoken, and
 * what sounds, since a film is the one place a sound can be checked
 * without listening: the notes played ("notes C4 G4") and each Tone's
 * pitch ("tones 264 396 Hz").
 */
export function tileLabel(
  t: number,
  frame: Pick<PlayFrame, "caption" | "notes" | "tones">,
): string {
  const parts = [`${t.toFixed(2)} s`];
  const caption = frame.caption;
  // The caption counts words as anchors do, so find the word the same
  // way rather than splitting on spaces, which counts a dash as a word.
  const w = caption === null ? undefined : wordsOf(caption.text)[caption.word];
  if (caption !== null && w !== undefined) {
    parts.push(caption.line, caption.text.slice(w.start, w.end));
  }
  if (frame.notes !== undefined) {
    // Frequencies share one unit: "notes 264 396 Hz".
    parts.push(
      `notes ${frame.notes.join(" ").replace(/ Hz(?= [\d.]+ Hz)/g, "")}`,
    );
  }
  const tones = (frame.tones ?? []).map((x) => Math.round(x.freq * 10) / 10);
  if (tones.length > 0) {
    parts.push(
      `${tones.length === 1 ? "tone" : "tones"} ${tones.join(" ")} Hz`,
    );
  }
  return parts.join(" · ");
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
