/**
 * Drawing part of a picture larger: a region of the frame, cropped from
 * a single picture's SVG and enlarged to its width, so text too small
 * to judge at the whole frame's size can be read.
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

/**
 * A single picture's SVG showing only `region` of the frame, enlarged to
 * the picture's width, its height following the region's shape: what a
 * camera close-up would show, without changing the scene.
 */
export function cropSvg(svg: string, region: Region): string {
  const problem = regionProblem(region);
  if (problem !== undefined) {
    throw new Error(problem);
  }
  const head = /<svg\b[^>]*>/.exec(svg);
  const width = Number(/\bwidth="([\d.]+)"/.exec(head?.[0] ?? "")?.[1]);
  const height = Number(/\bheight="([\d.]+)"/.exec(head?.[0] ?? "")?.[1]);
  if (head === null || !(width > 0) || !(height > 0)) {
    return svg;
  }
  const [x0, y0, x1, y1] = region;
  const px = width / 16;
  const py = height / 9;
  const box = [(x0 + 8) * px, (4.5 - y1) * py, (x1 - x0) * px, (y1 - y0) * py];
  const tall = Math.round((width * box[3]!) / box[2]!);
  const opened = head[0]
    .replace(/\bheight="[\d.]+"/, `height="${tall}"`)
    .replace(
      /\bviewBox="[^"]*"/,
      `viewBox="${box.map((n) => +n.toFixed(3)).join(" ")}"`,
    );
  return svg.replace(head[0], opened);
}
