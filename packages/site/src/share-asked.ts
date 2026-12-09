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

/** Back into the player, whose Share opened the sheet. */
export function backToPlayer(): void {
  playerFrame()?.focus();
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
    // When a press in the player last closed the sheet (samePress).
    let leftAt = -Infinity;
    /**
     * Whether the press that opened the sheet still owes this page its
     * blur. A press on Share moves the focus into the player, and this
     * page hears of that as its window's blur, which comes before the
     * player's word as a rule; but on a busy machine it can come after,
     * once the sheet is open, and it is no press that closes the sheet.
     * The page itself still has the focus as it opens the sheet then,
     * not the player's frame. (`document.hasFocus()` can't tell: it is
     * true while the frame has the focus too.)
     */
    let blurOwed = false;
    const asked = (event: Event) => {
      const at = (event as CustomEvent<ShareAt>).detail;
      if (now.current.open || samePress(at.pressedAt, leftAt, epochNow())) {
        now.current.onOpenChange(false);
        return;
      }
      blurOwed =
        document.hasFocus() && document.activeElement !== playerFrame();
      setAnchor(besideShare(at));
      now.current.onOpenChange(true);
    };
    // A press in the player moves focus into its frame, which this page
    // hears only as its own window losing focus.
    const left = () =>
      setTimeout(() => {
        if (blurOwed) {
          blurOwed = false;
          return;
        }
        const frame = playerFrame();
        if (
          now.current.open &&
          frame !== null &&
          document.activeElement === frame
        ) {
          leftAt = epochNow();
          now.current.onOpenChange(false);
        }
      }, 0);
    window.addEventListener(EVENT, asked);
    window.addEventListener("blur", left);
    return () => {
      window.removeEventListener(EVENT, asked);
      window.removeEventListener("blur", left);
    };
  }, []);
  return anchor;
}
