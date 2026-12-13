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

/** The Fullscreen button as the host stands: null where it offers none. */
export function fullscreenButton(
  host: FullscreenHost | undefined,
): { readonly active: boolean } | null {
  return host === undefined || host.available?.() === false
    ? null
    : { active: host.active() };
}

/**
 * Whether a host offers its own fullscreen (shell.ts), from what it
 * says: fullscreen now; fullscreen among the display modes it lists; or,
 * from a host that lists none, until it answers a request for fullscreen
 * with another mode. Microsoft 365 Copilot shows a view fullscreen when
 * asked but lists no display modes (its MCP Apps support table, which
 * marks `availableDisplayModes` unsupported), so a host that says
 * nothing is taken at its first answer rather than assumed to have none.
 */
export function hostOffersFullscreen(o: {
  /** The mode the host shows the view in now, as it last said. */
  readonly mode: string | undefined;
  /** The display modes the host listed; undefined where it listed none. */
  readonly modes: readonly string[] | undefined;
  /** Whether it answered a request for fullscreen with another mode. */
  readonly refused: boolean;
}): boolean {
  if (o.mode === "fullscreen") {
    return true;
  }
  return o.modes === undefined ? !o.refused : o.modes.includes("fullscreen");
}

/**
 * Fullscreen for the in-chat view (shell.ts): the host's own display
 * mode wherever the host offers it (`host.available()`), as Claude's
 * fullscreen, which keeps the conversation's message box, the native
 * way; only where it offers none, the browser's own, where the host's
 * frame grants it; and where neither is, no button. The browser is asked
 * only then: WebKit logs a permission-policy error to the console when a
 * frame not granted fullscreen asks whether it may.
 */
export function inChatFullscreen(
  host: FullscreenHost,
  doc: Document = document,
): FullscreenHost {
  return host.available?.() !== false ? host : (pageFullscreen(doc) ?? host);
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
  able(
    onChange: (filling: boolean, insets: SafeInsets) => void,
  ): Promise<boolean>;
  fill(on: boolean): void;
}

/**
 * The device's safe area, in CSS pixels from each edge of the screen:
 * what the notch, the rounded corners and the home bar cover.
 */
export interface SafeInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export const NO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** SafeInsets from what a page sent, each side 0 to 200 pixels; else none. */
export function safeInsetsOf(value: unknown): SafeInsets {
  if (value === null || typeof value !== "object") {
    return NO_INSETS;
  }
  const side = (n: unknown) =>
    typeof n === "number" && Number.isFinite(n)
      ? Math.min(200, Math.max(0, n))
      : 0;
  const { top, right, bottom, left } = value as Record<string, unknown>;
  return {
    top: side(top),
    right: side(right),
    bottom: side(bottom),
    left: side(left),
  };
}

/**
 * Fullscreen as the page around the frame fills its window with it,
 * where the browser has no fullscreen of its own: offered once the page
 * says it can, and active as the page says it is, never as asked.
 * Escape leaves it, as it leaves the browser's own, unless something in
 * the player took the key first, as an open menu does to close.
 *
 * Filled, the frame covers the whole screen, and the player keeps its
 * scene and its controls clear of the device's safe area inside itself,
 * as a native fullscreen player does: its ground and its bar run to the
 * edges, under the notch and the home bar. A frame can't read the safe
 * area (iOS gives a frame every `env(safe-area-inset-*)` as 0), so the
 * page measures it and says it, and the player sets it as `--vm-safe-*`
 * on its root (style.css), and back to nothing when it leaves.
 */
export function pageFill(
  page: PageFill,
  win: Window = window,
  root: HTMLElement | null = win.document?.documentElement ?? null,
): FullscreenHost {
  let able = false;
  let filling = false;
  const changed: (() => void)[] = [];
  const tell = () => {
    for (const callback of changed) {
      callback();
    }
  };
  const place = (insets: SafeInsets) => {
    root?.toggleAttribute("data-filled", filling);
    for (const [side, px] of Object.entries(insets)) {
      if (filling) {
        root?.style.setProperty(`--vm-safe-${side}`, `${px}px`);
      } else {
        root?.style.removeProperty(`--vm-safe-${side}`);
      }
    }
  };
  page
    .able((now, insets) => {
      filling = now;
      place(insets);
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
