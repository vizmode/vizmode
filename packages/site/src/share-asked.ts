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
 * again.
 */
const SAME_PRESS_MS = 500;

/**
 * Whether the page's window losing focus to the player at `blurredAt`
 * closes the sheet, which a word from the player's Share opened at
 * `openedAt`: only a press in the player well after the sheet opened.
 * The press on Share that opened it moved the focus into the frame,
 * which the page hears as a blur, and its word came by the relay's
 * port; the frame is another process, so either may reach the page
 * first, and that press's own blur, heard just before or just after
 * the sheet opened, closed it again as it opened.
 */
export function leaveCloses(blurredAt: number, openedAt: number): boolean {
  return blurredAt > openedAt + SAME_PRESS_MS;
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
    // When a press in the player last closed the sheet.
    let leftAt = -Infinity;
    // When a word from the player's Share last opened it.
    let openedAt = -Infinity;
    const asked = (event: Event) => {
      if (now.current.open || performance.now() - leftAt < SAME_PRESS_MS) {
        now.current.onOpenChange(false);
        return;
      }
      setAnchor(besideShare((event as CustomEvent<ShareAt>).detail));
      openedAt = performance.now();
      now.current.onOpenChange(true);
    };
    // A press in the player moves focus into its frame, which this page
    // hears only as its own window losing focus.
    const left = () => {
      const blurredAt = performance.now();
      setTimeout(() => {
        const frame = playerFrame();
        if (
          now.current.open &&
          leaveCloses(blurredAt, openedAt) &&
          frame !== null &&
          document.activeElement === frame
        ) {
          leftAt = performance.now();
          now.current.onOpenChange(false);
        }
      }, 0);
    };
    window.addEventListener(EVENT, asked);
    window.addEventListener("blur", left);
    return () => {
      window.removeEventListener(EVENT, asked);
      window.removeEventListener("blur", left);
    };
  }, []);
  return anchor;
}
