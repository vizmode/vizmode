/**
 * What an Image's "src" may be wherever VizMode runs, as the Image
 * description and the evaluator's errors tell the model. A host that
 * also reads pictures from the person's own computer (core's
 * Host.imageFiles) says its own list in place of this one (core's
 * images.ts, PICTURE_SRC_LOCAL).
 */

export const PICTURE_SRC =
  "a PNG, JPEG, GIF or WebP by its https address (one that opens without signing in), as a data: URL if it is small, or by the name scene_picture stored it under";

/** What an error about a picture's "src" ends with. */
export const PICTURE_BY_URL = `give as "src" ${PICTURE_SRC}`;
