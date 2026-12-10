/**
 * Fullscreen for the player outside Claude: the browser's own, of the
 * whole page, where it has one; and where it has none, the player
 * filling the browser's window.
 *
 * The browser's own is offered only where the browser says the page may
 * use it. A frame that was not granted fullscreen (its `allow`
 * attribute, which the site sets to security.ts's STORY_ALLOW) gets
 * `document.fullscreenEnabled` false, and so does a browser with no
 * element fullscreen, as iPhone Safari, where only a `<video>` goes
 * fullscreen.
 *
 * There, the site's page around its framed player fills the window with
 * it when the player asks (relay.ts's `fill`), and an exported page
 * hides all it shows beside the player. An embed on another site gets
 * neither: the page around it is not the site's to take over, so there
 * the button shows only where the browser's own fullscreen is granted.
 */

/**
 * A host that can show the player fullscreen: the browser, Claude
 * Desktop through its display modes (shell.ts), or a page that fills its
 * window with it.
 */
export interface FullscreenHost {
  active(): boolean;
  /**
   * Whether the host offers fullscreen now, and so whether the button
   * shows; without it, always. A host may learn it only later, and
   * says so through `onChange`.
   */
  available?(): boolean;
  toggle(): void;
  /** Calls back when the host's display mode, or what it offers, changes. */
  onChange(callback: () => void): void;
}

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

/**
 * The page around a framed player, which may fill its window with the
 * frame (relay.ts): whether it can, and from then on, through
 * `onChange`, whether it does; and asking it to fill or to leave.
 */
export interface PageFill {
  able(onChange: (filling: boolean) => void): Promise<boolean>;
  fill(on: boolean): void;
}

/**
 * Fullscreen as the page around the frame fills its window with it,
 * where the browser has no fullscreen of its own: offered once the page
 * says it can, and active as the page says it is, never as asked.
 * Escape leaves it, as it leaves the browser's own, unless something in
 * the player took the key first, as an open menu does to close.
 */
export function pageFill(page: PageFill, win: Window = window): FullscreenHost {
  let able = false;
  let filling = false;
  const changed: (() => void)[] = [];
  const tell = () => {
    for (const callback of changed) {
      callback();
    }
  };
  page
    .able((now) => {
      filling = now;
      tell();
    })
    .then(
      (yes) => {
        able = yes;
        tell();
      },
      () => undefined,
    );
  leaveOnEscape(
    win,
    () => filling,
    () => page.fill(false),
  );
  return {
    active: () => filling,
    available: () => able,
    toggle: () => page.fill(!filling),
    onChange: (callback) => changed.push(callback),
  };
}

/**
 * Fullscreen as an exported page has it where the browser has none. The
 * player already fills the window, so filling it hides what else the
 * page shows, as a published story's license notice: what its body
 * holds before the player starts, which is why this is called first.
 * Where the player is all the page shows, there is nothing to fill, and
 * no button.
 */
export function documentFill(doc: Document = document): FullscreenHost {
  const beside = [...doc.body.children].filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement &&
      !child.matches("script, style, noscript, template"),
  );
  const shown = beside.map((el) => el.style.display);
  let filling = false;
  const changed: (() => void)[] = [];
  const set = (on: boolean) => {
    filling = on;
    beside.forEach((el, i) => {
      el.style.display = on ? "none" : (shown[i] ?? "");
    });
    for (const callback of changed) {
      callback();
    }
  };
  leaveOnEscape(
    doc.defaultView ?? window,
    () => filling,
    () => set(false),
  );
  return {
    active: () => filling,
    available: () => beside.length > 0,
    toggle: () => set(!filling),
    onChange: (callback) => changed.push(callback),
  };
}

/**
 * Leaves a filled window on Escape, as the browser leaves its own
 * fullscreen: only a key nothing else took, since an open menu takes
 * Escape to close (Radix prevents its default).
 */
function leaveOnEscape(
  win: Window,
  active: () => boolean,
  leave: () => void,
): void {
  win.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.defaultPrevented && active()) {
      leave();
    }
  });
}
