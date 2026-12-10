/**
 * A story's player filling the window: its fullscreen where the browser
 * has none of an element, as iPhone Safari, where only a `<video>` goes
 * fullscreen. The player in its frame asks (packages/viewer's
 * fullscreen.ts and relay.ts), and the page lays the player over the
 * whole window and holds still beneath it (site.css): unseen, not
 * scrolling, and laid out as it was, so leaving puts it back exactly,
 * where it was scrolled to. The player's frame keeps the scene at 16:9
 * within it, so turned on its side a phone shows the story as large as
 * its screen allows.
 *
 * Only the site's own pages fill their window. An embed on another
 * site's page is not the site's to take over, so its player has
 * fullscreen only where the browser grants its own.
 */

import type { FillHost } from "@vizmode/viewer/relay";

/** The attribute the root, and the player filling it, carry. */
export const FILLING = "data-filling";

/** The page's side of `player` filling the window. */
export interface WindowFill extends FillHost {
  filling(): boolean;
}

export function windowFill(player: HTMLElement): WindowFill {
  let filling = false;
  let scrolled = { x: 0, y: 0 };
  /** The viewport's settings before, as the page's head gave them. */
  let viewport: string | null = null;
  const watchers = new Set<(filling: boolean) => void>();
  const meta = () =>
    document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  const onKey = (e: KeyboardEvent) => {
    // Unless something on the page took the key first, as a menu does.
    if (e.key === "Escape" && !e.defaultPrevented) {
      set(false);
    }
  };
  const set = (on: boolean) => {
    if (on === filling) {
      return;
    }
    const root = document.documentElement;
    const tag = meta();
    if (on) {
      scrolled = { x: scrollX, y: scrollY };
      // Over the whole screen, the notch's sides and the home bar's
      // strip too, which the player keeps clear of (env(safe-area-*)).
      viewport = tag?.content ?? null;
      if (tag !== null && viewport !== null && !/viewport-fit/.test(viewport)) {
        tag.content = `${viewport}, viewport-fit=cover`;
      }
      root.setAttribute(FILLING, "");
      player.setAttribute(FILLING, "");
      addEventListener("keydown", onKey);
    } else {
      removeEventListener("keydown", onKey);
      player.removeAttribute(FILLING);
      root.removeAttribute(FILLING);
      if (tag !== null && viewport !== null) {
        tag.content = viewport;
      }
      scrollTo(scrolled.x, scrolled.y);
    }
    filling = on;
    for (const watcher of watchers) {
      watcher(on);
    }
  };
  return {
    filling: () => filling,
    set,
    watch: (onChange) => {
      watchers.add(onChange);
      onChange(filling);
      return () => {
        watchers.delete(onChange);
      };
    },
  };
}
