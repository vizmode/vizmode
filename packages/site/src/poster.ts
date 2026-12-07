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

/** A poster's light picture: `/x/poster.png` → `/x/poster-light.png`. */
export function lightPoster(src: string): string {
  return src.replace(/\.png$/, "-light.png");
}
