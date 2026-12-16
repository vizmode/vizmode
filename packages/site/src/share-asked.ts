/**
 * The player's Share, on a story's page: the page's one Share control.
 * The player plays in a sandboxed frame (StoryPlayer), so its button is
 * out of the page's reach; when it is pressed, the frame asks the page
 * (packages/viewer's relay.ts) and StoryPlayer tells the rest of the
 * page, where the story's share sheet (ShareSheet.tsx for its owner,
 * StoryShare.tsx for anyone else) opens beside that button, or as a
 * sheet from the bottom on a phone. Pressed again, it closes, as a
 * button's popover does; so does a press anywhere in the player.
 *
 * A sheet can't show over a player in fullscreen, which is the frame's
 * own, so StoryPlayer leaves fullscreen first.
 */

import { useEffect, useRef, useState } from "react";
import type { Anchor } from "@vizmode/ui/react";
import type { ShareAt } from "@vizmode/viewer/relay";

const EVENT = "vizmode:share";

/** The player whose bar's Share opens the page's sheet (StoryPlayer). */
const PLAYER = "[data-shares]";

/**
 * How soon after a press in the player closed the sheet a Share from it
 * is taken as that same press, which closes it rather than opening it
 * again, when the player doesn't say when its press began.
 */
const SAME_PRESS_MS = 500;

/** How far apart the player's clock and the page's may read, in ms. */
const CLOCKS_MS = 100;

/** The time now, in ms since the Unix epoch, as ShareAt's `pressedAt`. */
function epochNow(): number {
  return performance.timeOrigin + performance.now();
}

/**
 * Whether a Share from the player, pressed at `pressedAt`, is the press
 * that closed the sheet at `leftAt`, and so leaves it closed rather than
 * opening it again. A press on Share moves the focus into the player,
 * which closes the sheet, before its message reaches the page: on a busy
 * machine, well over half a second before. So the player says when the
 * press began, and a press that began before the sheet closed is that
 * press. Without its word, a Share soon after the close is taken as the
 * same press. All three times are ms since the Unix epoch.
 */
export function samePress(
  pressedAt: number | undefined,
  leftAt: number,
  now: number,
): boolean {
  return pressedAt === undefined
    ? now - leftAt < SAME_PRESS_MS
    : pressedAt <= leftAt + CLOCKS_MS;
}

/** Tells the page the player's Share was pressed, and where it is. */
export function askToShare(at: ShareAt): void {
  window.dispatchEvent(new CustomEvent<ShareAt>(EVENT, { detail: at }));
}

function playerFrame(): HTMLIFrameElement | null {
  return document.querySelector<HTMLIFrameElement>(`${PLAYER} iframe`);
}

/**
 * The player's Share button's box on the page, from where the frame
 * says it is: measured from the frame's right and bottom edges, so it
 * follows the frame as the page scrolls or the frame leaves
 * fullscreen. Before the frame has said, the player's bottom right
 * corner, as when the page opens its sheet as it loads (`?share`).
 */
export function besideShare(at: ShareAt | null): Anchor {
  return {
    getBoundingClientRect() {
      const box = (
        playerFrame() ?? document.querySelector(PLAYER)
      )?.getBoundingClientRect();
      if (box === undefined) {
        return new DOMRect(innerWidth / 2, innerHeight / 2, 0, 0);
      }
      return at === null
        ? new DOMRect(box.right, box.bottom, 0, 0)
        : new DOMRect(
            box.right - at.right - at.width,
            box.bottom - at.bottom - at.height,
            at.width,
            at.height,
          );
    },
    get contextElement() {
      return playerFrame() ?? document.querySelector(PLAYER) ?? undefined;
    },
  };
}

/** Where the focus is, as the page can tell. */
export interface Focus {
  /** The page itself has it, not the player's frame. */
  readonly page: boolean;
  /** The player's frame has it. */
  readonly player: boolean;
}

/** Where the focus is now: in the page itself, or in the player's frame. */
function focusNow(): Focus {
  const frame = playerFrame();
  const player = frame !== null && document.activeElement === frame;
  return { page: document.hasFocus() && !player, player };
}

/**
 * Back into the player, whose Share opened the sheet, unless the focus
 * is in it already. A sheet hands the focus back a task after it has
 * gone (Radix's), and by then a press in the player, the one that
 * closed it or the next, may have put the focus on a control there.
 * Focusing the frame again would take it off that control: the browser
 * clears the frame's own focus when its page focuses the frame, so a
 * key pressed next reaches nothing (notebooks/ci.md, 2026-12-16).
 */
export function backToPlayer(): void {
  if (!focusNow().player) {
    playerFrame()?.focus();
  }
}

/**
 * Keeps the focus in a sheet a press in the player opened. The press
 * moves the focus into the player's frame, and the browser can settle
 * that after the sheet has opened and taken the focus: then the frame
 * holds it, behind the sheet, and Escape and every other key go to the
 * player, not the sheet. The page hears it only as its window's blur,
 * which no sheet's focus trap sees, and by then the page's own focus is
 * already on the frame (notebooks/ci.md, 2026-12-16). Call this as the
 * window blurs, while such a sheet is open, with the control the focus
 * last left in the page (`leaving`); it returns what to do once the
 * browser has settled where the focus went: if it went into the player
 * from a control in a sheet, back to that control.
 */
export function keepInSheet(leaving: Element | null): () => void {
  const active = document.activeElement;
  const was = (
    active !== null && active === playerFrame() ? leaving : active
  ) as HTMLElement | null;
  return () => {
    if (
      was !== null &&
      was.closest('[role="dialog"]') !== null &&
      focusNow().player
    ) {
      was.focus();
    }
  };
}

/**
 * Follows the page's focus for keepInSheet: calls `blurred`, as the
 * page's window blurs, with the control the focus last left in the page.
 * Returns what stops it.
 */
export function onBlurFrom(
  blurred: (leaving: Element | null) => void,
): () => void {
  let leaving: Element | null = null;
  const out = (event: FocusEvent) => {
    leaving = event.target instanceof Element ? event.target : null;
  };
  const blur = (event: FocusEvent) => {
    if (event.target === window) {
      blurred(leaving);
    }
  };
  window.addEventListener("focusout", out, true);
  window.addEventListener("blur", blur);
  return () => {
    window.removeEventListener("focusout", out, true);
    window.removeEventListener("blur", blur);
  };
}

/** The share sheet's open state, as PlayerSheet reads and sets it. */
export interface Sheet {
  /** Whether it is open, as last drawn. */
  open(): boolean;
  /** Opens or closes it. */
  set(open: boolean): void;
}

/**
 * When the page's share sheet opens and closes, from the player's Share
 * and from the focus going into the player, in whatever order the
 * browser delivers them (useAskedToShare).
 *
 * A press in the player moves the focus into its frame, which the page
 * hears only as its own window's blur, and the press that closes the
 * sheet is the one that was in the player while the sheet was open. The
 * press on Share is a press in the player too, and its blur must not
 * close the sheet its Share opens. On a busy machine that blur can come
 * at any point around the Share's word:
 *
 * - heard before it, and settled before it: the sheet was closed, and
 *   stays so until the Share opens it;
 * - heard before it, and settled after it, once the sheet is open:
 *   the sheet it would close was opened since the focus left, by the
 *   very press that moved it (`#opened`);
 * - heard after it: the page itself still had the focus as the sheet
 *   opened, not the player's frame, so the next blur is that press's
 *   (`#blurOwed`). `document.hasFocus()` can't tell: it is true while
 *   the frame has the focus too.
 */
export class PlayerSheet {
  readonly #sheet: Sheet;
  readonly #now: () => number;
  /** When a press in the player last closed the sheet (samePress). */
  #leftAt = -Infinity;
  /** Whether the press that opened the sheet still owes its blur. */
  #blurOwed = false;
  /** How many times the player's Share has opened the sheet. */
  #opened = 0;

  constructor(sheet: Sheet, now: () => number = epochNow) {
    this.#sheet = sheet;
    this.#now = now;
  }

  /**
   * The player's Share, pressed at `pressedAt`, heard with the focus
   * where it is now: true if it opens the sheet, false if it closes it
   * or leaves it closed.
   */
  asked(pressedAt: number | undefined, focus: Focus): boolean {
    if (this.#sheet.open() || samePress(pressedAt, this.#leftAt, this.#now())) {
      this.#sheet.set(false);
      return false;
    }
    this.#blurOwed = focus.page;
    this.#opened++;
    this.#sheet.set(true);
    return true;
  }

  /**
   * The page's window lost the focus. Where it went is known only once
   * the browser has settled it, so this returns what to do then, given
   * the focus as it is then: if it went into the player, close the
   * sheet that was open when it left. That returns true if the sheet
   * stays open, the focus having gone into the player by the press that
   * opened it, which the focus should be taken back from (keepInSheet).
   */
  left(): (focus: Focus) => boolean {
    const opened = this.#opened;
    return (focus) => {
      if (this.#blurOwed) {
        this.#blurOwed = false;
        return focus.player && this.#sheet.open();
      }
      if (this.#opened !== opened) {
        return focus.player && this.#sheet.open();
      }
      if (this.#sheet.open() && focus.player) {
        this.#leftAt = this.#now();
        this.#sheet.set(false);
      }
      return false;
    };
  }
}

/**
 * Opens and closes a story page's share sheet from the player's Share,
 * through `onOpenChange`, the sheet's own; returns where the sheet
 * opens beside.
 */
export function useAskedToShare(
  open: boolean,
  onOpenChange: (open: boolean) => void,
): Anchor {
  const [anchor, setAnchor] = useState<Anchor>(() => besideShare(null));
  const now = useRef({ open, onOpenChange });
  now.current = { open, onOpenChange };
  useEffect(() => {
    const sheet = new PlayerSheet({
      open: () => now.current.open,
      set: (to) => now.current.onOpenChange(to),
    });
    const asked = (event: Event) => {
      const at = (event as CustomEvent<ShareAt>).detail;
      if (sheet.asked(at.pressedAt, focusNow())) {
        setAnchor(besideShare(at));
      }
    };
    // Where the focus went is read in a task after the blur, once the
    // browser has settled it.
    const left = (leaving: Element | null) => {
      const settled = sheet.left();
      const back = keepInSheet(leaving);
      setTimeout(() => {
        if (settled(focusNow())) {
          back();
        }
      }, 0);
    };
    window.addEventListener(EVENT, asked);
    const stop = onBlurFrom(left);
    return () => {
      window.removeEventListener(EVENT, asked);
      stop();
    };
  }, []);
  return anchor;
}
