/**
 * A story's poster in the person's theme. A story plays light or dark
 * as their system is set, so its poster, shown until the player has
 * drawn, is drawn both ways too, and the page offers both with
 * `<picture>`: the browser picks, and picks again if the theme changes.
 * Every poster's light picture sits beside its dark one, named
 * `-light`: the story service draws both (`poster-light.png`), and
 * scripts/assets.ts makes one beside every picture it copies.
 */

/** Where a light page asks for the media query `<picture>` chooses by. */
export const LIGHT_MEDIA = "(prefers-color-scheme: light)";

/**
 * What a revision's light poster address carries, so a browser asks for
 * it afresh: revisions kept with no light poster answered with their
 * dark one, kept for good by the browsers that loaded it, until the
 * light ones were drawn (2026-12-10, notebooks/hosting.md). The edge
 * keys a revision's part without its query, so this changes only what a
 * browser has kept. Change it only if light posters kept under
 * revisions are ever drawn again.
 */
export const LIGHT_REVISION = "v=2";

/**
 * A poster's light picture: `/x/poster.png` → `/x/poster-light.png`,
 * and a revision's (/story/<page>/r/<revision>/) with LIGHT_REVISION.
 */
export function lightPoster(src: string): string {
  const light = src.replace(/\.png$/, "-light.png");
  return /\/r\/[\w-]+\/poster-light\.png$/.test(light)
    ? `${light}?${LIGHT_REVISION}`
    : light;
}
