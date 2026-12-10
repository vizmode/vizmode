/**
 * A poster's two looks, and the mark of one answered for the other:
 * what the story's poster (poster-r2.ts) and every revision's kept copy
 * of it (publication-r2.ts, share-r2.ts) share. No imports, so the R2
 * modules that keep revisions read it without the story's own.
 */

/** Which of the two: the scene as authored, or as a light page shows it. */
export type Look = "dark" | "light";

/**
 * The header that marks a dark poster answered in place of a light one
 * the story or revision lacks, so a light page shows it rather than a
 * broken image. Whatever answers with it is never kept for good, by the
 * browser or the edge, so the light poster shows once it is drawn.
 */
export const SUBSTITUTED = "x-vizmode-poster-substituted";
