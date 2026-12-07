/**
 * The browser's own fullscreen, of the whole page: the player in a
 * browser window, an exported story, and the site's framed player.
 *
 * Only where the browser says the page may use it. A frame that was
 * not granted fullscreen (its `allow` attribute, which the site sets
 * to security.ts's STORY_ALLOW) gets `document.fullscreenEnabled`
 * false, and so does a browser with no element fullscreen; there the
 * button would do nothing, so it is not shown.
 */

import type { FullscreenHost } from "./viewer.ts";

export function pageFullscreen(
  doc: Document = document,
): FullscreenHost | undefined {
  if (!doc.fullscreenEnabled) {
    return undefined;
  }
  return {
    active: () => doc.fullscreenElement != null,
    toggle: () => {
      // A refusal leaves the player as it was; the button stays as it reads.
      const asked =
        doc.fullscreenElement == null
          ? doc.documentElement.requestFullscreen()
          : doc.exitFullscreen();
      void asked.catch(() => undefined);
    },
    onChange: (callback) => doc.addEventListener("fullscreenchange", callback),
  };
}
