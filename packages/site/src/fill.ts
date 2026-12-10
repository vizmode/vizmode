/**
 * A story's player filling the window: its fullscreen where the browser
 * has none of an element, as iPhone Safari, where only a `<video>` goes
 * fullscreen. The player in its frame asks (packages/viewer's
 * fullscreen.ts and relay.ts), and the page lays the frame over the
 * whole screen, edge to edge, and holds still beneath it (site.css):
 * unseen, not scrolling, and laid out as it was, so leaving puts it
 * back exactly, where it was scrolled to.
 *
 * The player keeps its scene and its controls clear of the device's
 * safe area inside itself, its ground and its bar running under the
 * notch and the home bar, as a native fullscreen player does. Only this
 * document can read the safe area: iOS gives a frame every
 * `env(safe-area-inset-*)` as 0, and gives this page the real ones only
 * with `viewport-fit=cover`, which it sets while it fills. So the page
 * measures them, through a probe padded by them (site.css's
 * `--fill-safe-*`), as it fills and again as the screen turns or
 * resizes, and says them to the player with whether it fills.
 *
 * Only the site's own pages fill their window. An embed on another
 * site's page is not the site's to take over, so its player has
 * fullscreen only where the browser grants its own.
 */

import type { FillHost, SafeInsets } from "@vizmode/viewer/relay";

/** The attribute the root, and the player filling it, carry. */
export const FILLING = "data-filling";

const NO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** The page's side of `player` filling the window. */
export interface WindowFill extends FillHost {
  filling(): boolean;
}

export function windowFill(player: HTMLElement): WindowFill {
  let filling = false;
  let insets = NO_INSETS;
  let scrolled = { x: 0, y: 0 };
  /** The viewport's settings before, as the page's head gave them. */
  let viewport: string | null = null;
  /** Padded by the safe area while the page fills (site.css). */
  let probe: HTMLElement | null = null;
  const watchers = new Set<(filling: boolean, insets: SafeInsets) => void>();
  const tell = () => {
    for (const watcher of watchers) {
      watcher(filling, insets);
    }
  };
  const meta = () =>
    document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  const measure = () => {
    if (probe === null) {
      return;
    }
    const style = getComputedStyle(probe);
    const px = (side: string) =>
      Number.parseFloat(style.getPropertyValue(`padding-${side}`)) || 0;
    const now = {
      top: px("top"),
      right: px("right"),
      bottom: px("bottom"),
      left: px("left"),
    };
    if (
      now.top !== insets.top ||
      now.right !== insets.right ||
      now.bottom !== insets.bottom ||
      now.left !== insets.left
    ) {
      insets = now;
      tell();
    }
  };
  // The safe area changes as the screen turns, and settles a frame after
  // the viewport takes `viewport-fit=cover`.
  const remeasure = () => requestAnimationFrame(measure);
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
      // Over the whole screen, and only so are the insets real.
      viewport = tag?.content ?? null;
      if (tag !== null && viewport !== null && !/viewport-fit/.test(viewport)) {
        tag.content = `${viewport}, viewport-fit=cover`;
      }
      root.setAttribute(FILLING, "");
      player.setAttribute(FILLING, "");
      probe = document.createElement("div");
      probe.className = "fill-safe-probe";
      probe.setAttribute("aria-hidden", "true");
      document.body.append(probe);
      addEventListener("keydown", onKey);
      addEventListener("resize", remeasure);
      addEventListener("orientationchange", remeasure);
      filling = true;
      measure();
      tell();
      remeasure();
    } else {
      removeEventListener("keydown", onKey);
      removeEventListener("resize", remeasure);
      removeEventListener("orientationchange", remeasure);
      probe?.remove();
      probe = null;
      player.removeAttribute(FILLING);
      root.removeAttribute(FILLING);
      if (tag !== null && viewport !== null) {
        tag.content = viewport;
      }
      scrollTo(scrolled.x, scrolled.y);
      filling = false;
      insets = NO_INSETS;
      tell();
    }
  };
  return {
    filling: () => filling,
    set,
    watch: (onChange) => {
      watchers.add(onChange);
      onChange(filling, insets);
      return () => {
        watchers.delete(onChange);
      };
    },
  };
}
