/**
 * Drawing part of a picture larger: a region of the frame, enlarged to
 * the picture's width, so text too small to judge at the whole frame's
 * size can be read. The scene's SVG writer draws it (`frameToSvg`'s
 * `region`), culling against the region rather than the whole frame.
 */

/** A part of the frame, [x0, y0, x1, y1] in its units, 0,0 its middle, y up. */
export type Region = readonly [number, number, number, number];

/** Why a region cannot be drawn, or undefined when it can. */
export function regionProblem(region: Region): string | undefined {
  const [x0, y0, x1, y1] = region;
  if (!region.every(Number.isFinite) || !(x1 > x0) || !(y1 > y0)) {
    return `region: [x0, y0, x1, y1], the left, bottom, right and top of the part of the frame to enlarge, each right of and above the one before; got ${JSON.stringify(region)}`;
  }
  if (x0 < -8 || x1 > 8 || y0 < -4.5 || y1 > 4.5) {
    return `region: within the frame, x from -8 to 8 and y from -4.5 to 4.5; got ${JSON.stringify(region)}`;
  }
  return undefined;
}
