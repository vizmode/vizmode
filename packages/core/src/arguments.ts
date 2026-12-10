/**
 * How much one tool call may carry: what tools.ts's boundArguments
 * refuses past, and what the guides tell the model.
 */

import { MAX_IMAGE_BYTES } from "./images.ts";

/**
 * The most one tool call's arguments may be, as JSON, in bytes: 256 KB,
 * about fourteen times the largest beat any session had committed by
 * 2026-12-08 (18 KB, components and all; notebooks/security.md). Work
 * on a beat grows with its size, and a hosted check of megabytes took
 * minutes of CPU.
 */
export const MAX_ARGUMENTS = 256 * 1024;

/**
 * The most scene_picture's arguments may be: the largest picture
 * (MAX_IMAGE_BYTES) in base64, about 11 MB, and room for the rest.
 * Only that tool carries a picture's data whole; every other keeps
 * MAX_ARGUMENTS.
 */
export const MAX_PICTURE_ARGUMENTS =
  Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + MAX_ARGUMENTS;
