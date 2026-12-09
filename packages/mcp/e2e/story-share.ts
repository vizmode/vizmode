/**
 * A story page's one Share: the player's own, in its bar inside the
 * page's sandboxed frame, which opens the page's share sheet beside it
 * (packages/site's share-asked.ts). The page has no Share button of its
 * own while it has a player.
 */

import type { Locator, Page } from "playwright-core";
import { pageAwake } from "./island.ts";

/** The player's Share on a story's page, once there is a turn to share. */
export function playerShare(page: Page): Locator {
  return page
    .frameLocator("[data-shares] iframe")
    .locator('.transport button[aria-label="Share"]:not([disabled])');
}

/**
 * Opens a story page's share sheet from the player's Share, and waits
 * until `opened` (by default the sheet, by its role) shows. The player
 * loads once in view; a press before the sheet's island has woken does
 * nothing, so it presses once the page's islands are awake, and only
 * once. It used to press again after 2 s without the sheet: on a busy
 * machine the first press's word was still on its way, opened the sheet,
 * and the second press closed it.
 */
export async function openStoryShare(
  page: Page,
  opened: Locator = page.getByRole("dialog"),
): Promise<void> {
  const share = playerShare(page);
  await share.waitFor({ timeout: 60_000 });
  await pageAwake(page);
  if (!(await opened.isVisible())) {
    await share.click();
  }
  await opened.waitFor({ state: "visible", timeout: 30_000 });
}
