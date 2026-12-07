/**
 * What a press outside an open menu or popover does. By default, as on
 * a page, it closes the surface and does what it pressed. Over something
 * a press acts on, as the player's scene, which a press pauses, it only
 * closes it ("closes"): the click that follows the press is swallowed.
 */

export type OutsidePress = "acts" | "closes";

/**
 * Swallows the click that follows a press outside a surface. A press
 * that never becomes a click (a drag) leaves nothing behind.
 */
function swallowNextClick(): void {
  const swallow = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  document.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(
    () => document.removeEventListener("click", swallow, { capture: true }),
    1000,
  );
}

/** The surface's handler for a press outside it, if it needs one. */
export function onOutsidePress(press: OutsidePress | undefined): {
  onPointerDownOutside?: () => void;
} {
  return press === "closes" ? { onPointerDownOutside: swallowNextClick } : {};
}
