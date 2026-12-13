/**
 * A Radix DropdownMenu that a click on its trigger opens too. The
 * site's menus and the viewer's share it.
 */

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

/** What `useClickToo` gives: the menu's Root and its Trigger take these. */
export interface ClickToo {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Spread on DropdownMenu.Trigger. */
  readonly trigger: {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
    readonly onClick: () => void;
  };
}

/**
 * A DropdownMenu's open state, and its trigger's handlers, so that a
 * click on the trigger opens it too. Radix toggles one on a press of
 * its trigger, the pointerdown or the key, and ignores the click. But
 * Safari on an iPad moves a tap from just beside a small button onto
 * it: the pointerdown lands on what is under the finger, and only the
 * click reaches the button. A screen reader's activation is a click
 * alone too. So a click no press of the trigger already answered
 * toggles it, unless the press began with the menu open: that press
 * closed it.
 *
 * And a pointer's press on the trigger that began with the menu closed
 * ends with it open: nothing in that press closes it, and its click
 * opens it if it is still closed. On a loaded machine, a press on the
 * Chapters trigger 0.1-0.3 s after Escape closed its menu reached the
 * trigger whole (down, up, click) and left the menu closed, 8 times in
 * 24 runs; which of Radix's handlers closed it isn't known, and this
 * holds whichever did (notebooks/ci.md, 2026-12-12).
 */
export function useClickToo(): ClickToo {
  const [open, setOpen] = useState(false);
  const live = useRef({
    open: false,
    // The press under way began with the menu open.
    closing: false,
    // A press of the trigger itself already toggled the menu.
    pressed: false,
    // A pointer's press of the trigger, begun with the menu closed, is
    // under way: it opens the menu, and nothing in it closes it.
    opening: false,
  });
  const change = (next: boolean) => {
    if (!next && live.current.opening) {
      return;
    }
    live.current.open = next;
    setOpen(next);
  };
  useEffect(() => {
    const down = () => {
      live.current.closing = live.current.open;
      live.current.pressed = false;
      live.current.opening = false;
    };
    // After the trigger's click, which comes first: the press is over.
    const done = () => {
      live.current.closing = false;
      live.current.pressed = false;
      live.current.opening = false;
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("click", done);
    // A press the browser took (a scroll) ends with no click.
    document.addEventListener("pointercancel", done);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("click", done);
      document.removeEventListener("pointercancel", done);
    };
  }, []);
  return {
    open,
    onOpenChange: change,
    trigger: {
      // Radix's own conditions for toggling.
      onPointerDown: (event) => {
        if (event.button === 0 && !event.ctrlKey) {
          live.current.pressed = true;
          live.current.opening = !live.current.closing;
        }
      },
      onKeyDown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          live.current.pressed = true;
          // A key's click, if one follows, comes before its keyup's
          // next task.
          document.addEventListener(
            "keyup",
            () =>
              setTimeout(() => {
                live.current.pressed = false;
              }),
            { once: true, capture: true },
          );
        }
      },
      onClick: () => {
        if (live.current.opening && !live.current.open) {
          // A press begun with the menu closed, which it didn't open.
          live.current.opening = false;
          change(true);
          return;
        }
        if (!live.current.pressed) {
          change(live.current.closing ? false : !live.current.open);
        }
      },
    },
  };
}
