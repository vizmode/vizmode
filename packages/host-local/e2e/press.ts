/**
 * Presses a button from the keyboard: a trusted gesture that ends in
 * the button's click, as a mouse click does, but with no coordinates.
 * Playwright's WebKit on macOS (build 2388) maps a mouse event's point
 * through the screen, and in some display setups (seen with the only
 * display asleep, in a mirror set) the mapping is scaled by 10/9 about
 * the screen's center: a click lands hundreds of pixels away, on the
 * page's root, and never reaches the button, though nothing covers
 * it. In a frame, Playwright does not even notice: the click reports
 * success and the button never hears it. That nothing covers the
 * button, which the click's hit test guarded, is checked in its own
 * document instead.
 */

import assert from "node:assert/strict";
import type { Locator } from "playwright-core";

export async function press(button: Locator): Promise<void> {
  const covered = await button.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      box.x + box.width / 2,
      box.y + box.height / 2,
    );
    return hit !== null && el.contains(hit)
      ? null
      : (hit?.outerHTML.slice(0, 200) ?? "nothing");
  });
  assert.equal(covered, null, `${String(button)} is covered`);
  await button.press("Enter");
}
