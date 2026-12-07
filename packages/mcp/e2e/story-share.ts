/**
 * A story page's one Share: the player's own, in its bar inside the
 * page's sandboxed frame, which opens the page's share sheet beside it
 * (packages/site's share-asked.ts). The page has no Share button of its
 * own while it has a player.
 */

import type { Locator, Page } from "playwright-core";

/** The player's Share on a story's page, once there is a turn to share. */
export function playerShare(page: Page): Locator {
  return page
    .frameLocator("[data-shares] iframe")
    .locator('.transport button[aria-label="Share"]:not([disabled])');
}

/**
 * Opens a story page's share sheet from the player's Share, and waits
 * until `opened` (by default the sheet, by its role) shows. The player
 * loads once in view, and a press before the sheet's island has
 * hydrated does nothing, so it presses again until the sheet shows;
 * never while it shows, since a second press closes it.
 */
export async function openStoryShare(
  page: Page,
  opened: Locator = page.getByRole("dialog"),
): Promise<void> {
  const share = playerShare(page);
  await share.waitFor({ timeout: 60_000 });
  for (let tries = 0; tries < 20; tries++) {
    if (await opened.isVisible()) {
      return;
    }
    await share.click();
    try {
      await opened.waitFor({ state: "visible", timeout: 2000 });
      return;
    } catch {
      // Not hydrated yet.
    }
  }
  throw new Error("the Share sheet never opened from the player's Share");
}
