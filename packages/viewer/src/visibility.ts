/**
 * Whether the story can be seen, which decides whether it does any
 * work. A picture depends only on its moment (playback.ts), so a story
 * no one can see need not work anything out: when it can be seen
 * again, it draws the moment it is at then, once, and goes on, with
 * nothing to catch up.
 *
 * A story can't be seen when any of these holds:
 * - it is outside the viewport. An IntersectionObserver says so, and
 *   inside a frame, cross-origin too, it measures against the top
 *   page's viewport, so a view scrolled away in Claude's conversation
 *   or on a page of the site is out of view;
 * - its document is hidden: another tab, the window minimized or
 *   covered;
 * - it has no size: its frame is 0 by 0, or not shown at all.
 *
 * It is near when it would be in view within a screen's scrolling, its
 * page shown and itself sized: then a story never seen yet prepares
 * (its fonts, its scene, its narration), so it is ready when it comes
 * into view. A browser applies that margin only within one origin, so
 * inside a cross-origin frame, near is in view.
 *
 * One implementation serves every host: the local window, the view in
 * Claude, the site's pages and embeds, and an exported page.
 */

/** What the browser says of the story, each signal on its own. */
export interface Signals {
  /** Within the viewport. */
  readonly inView: boolean;
  /** Within a screen of the viewport. */
  readonly nearView: boolean;
  /** Its document is shown. */
  readonly shown: boolean;
  /** It has width and height. */
  readonly sized: boolean;
}

/** Whether a story with these signals can be seen. */
export function seen(s: Signals): boolean {
  return s.inView && s.shown && s.sized;
}

/** Whether a story with these signals is near enough to prepare. */
export function near(s: Signals): boolean {
  return (s.inView || s.nearView) && s.shown && s.sized;
}

/**
 * The story's visibility as its signals change: whether it can be seen
 * now, and whether it has ever been near.
 */
export class Sight {
  #signals: Signals;
  #visible: boolean;
  #neared: boolean;
  readonly #onChange: ((visible: boolean) => void)[] = [];
  readonly #onNear: (() => void)[] = [];

  constructor(signals: Signals) {
    this.#signals = signals;
    this.#visible = seen(signals);
    this.#neared = near(signals);
  }

  /** Whether the story can be seen now. */
  get visible(): boolean {
    return this.#visible;
  }

  /** Whether the story has been near the viewport, shown, at any time. */
  get neared(): boolean {
    return this.#neared;
  }

  /** Takes a signal's new value, and tells whoever listens what changed. */
  update(changed: Partial<Signals>): void {
    this.#signals = { ...this.#signals, ...changed };
    if (!this.#neared && near(this.#signals)) {
      this.#neared = true;
      for (const f of this.#onNear.splice(0)) {
        f();
      }
    }
    const visible = seen(this.#signals);
    if (visible !== this.#visible) {
      this.#visible = visible;
      for (const f of this.#onChange) {
        f(visible);
      }
    }
  }

  /** Calls back each time the story comes into sight or goes out of it. */
  onChange(callback: (visible: boolean) => void): void {
    this.#onChange.push(callback);
  }

  /** Resolves once the story has been near, at once if it has. */
  nearing(): Promise<void> {
    return this.#neared
      ? Promise.resolve()
      : new Promise((resolve) => this.#onNear.push(resolve));
  }
}

/** The browser's observers, as `watch` uses them: real ones by default. */
export interface Observers {
  /**
   * Calls back whenever `target` comes within `margin` of the viewport
   * or leaves it. False when nothing can tell, as in a browser without
   * IntersectionObserver.
   */
  intersection(
    target: Element,
    margin: string,
    callback: (inView: boolean) => void,
  ): boolean;
  /** Whether `target` has size now, and each time that changes. */
  size(target: Element, callback: (sized: boolean) => void): boolean;
  /** Whether the document is shown now, and each time that changes. */
  page(callback: (shown: boolean) => void): boolean;
}

/**
 * How far out of view a story is near, as a root margin: a screen above
 * and below.
 */
export const NEAR_MARGIN = "100% 0px";

/**
 * Watches `target`, the story's stage, for whether it can be seen.
 *
 * Until an observer first says, the story is taken as out of view: an
 * IntersectionObserver says, for every target, within a frame of being
 * asked. Where nothing can tell, the story is taken as in view.
 */
export function watch(
  target: Element,
  observers: Observers = browserObservers(),
): Sight {
  const sight = new Sight({
    inView: false,
    nearView: false,
    shown: false,
    sized: false,
  });
  sight.update({
    shown: observers.page((shown) => sight.update({ shown })),
    sized: observers.size(target, (sized) => sight.update({ sized })),
  });
  const told = observers.intersection(target, "0px", (inView) =>
    sight.update({ inView }),
  );
  const toldNear = observers.intersection(target, NEAR_MARGIN, (nearView) =>
    sight.update({ nearView }),
  );
  if (!told || !toldNear) {
    sight.update({
      ...(told ? {} : { inView: true }),
      ...(toldNear ? {} : { nearView: true }),
    });
  }
  return sight;
}

function browserObservers(): Observers {
  return {
    intersection: (target, margin, callback) => {
      if (typeof IntersectionObserver === "undefined") {
        return false;
      }
      new IntersectionObserver(
        (entries) => {
          const last = entries.at(-1);
          if (last !== undefined) {
            callback(last.isIntersecting);
          }
        },
        { rootMargin: margin },
      ).observe(target);
      return true;
    },
    size: (target, callback) => {
      if (typeof ResizeObserver !== "undefined") {
        new ResizeObserver((entries) => {
          const last = entries.at(-1);
          if (last !== undefined) {
            const { width, height } = last.contentRect;
            callback(width > 0 && height > 0);
          }
        }).observe(target);
      }
      const box = target.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    },
    page: (callback) => {
      document.addEventListener("visibilitychange", () =>
        callback(document.visibilityState === "visible"),
      );
      return document.visibilityState === "visible";
    },
  };
}
