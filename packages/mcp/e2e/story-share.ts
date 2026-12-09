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
 * nothing, so it presses once the page's islands are awake. It used to
 * press again after 2 s without the sheet: on a busy machine the first
 * press's word was still on its way, opened the sheet, and the second
 * press closed it. Now it presses again only if the page never heard
 * the first, and fails, saying so, if the page heard it and the sheet
 * still isn't open.
 */
export async function openStoryShare(
  page: Page,
  opened: Locator = page.getByRole("dialog"),
): Promise<void> {
  const share = playerShare(page);
  await share.waitFor({ timeout: 60_000 });
  await pageAwake(page);
  if (await opened.isVisible()) {
    return;
  }
  // Counts the player's words that Share was pressed, as the page hears
  // them (share-asked.ts's event): a press the page never heard, and
  // only such a press, is pressed again.
  const key = `shares${Math.random().toString(36).slice(2)}`;
  await page.evaluate((k) => {
    const w = window as unknown as Record<string, number>;
    w[k] = 0;
    addEventListener("vizmode:share", () => w[k]!++);
  }, key);
  const heard = () =>
    page.evaluate((k) => (window as unknown as Record<string, number>)[k], key);
  for (let tries = 0; tries < 3; tries++) {
    await share.click();
    try {
      await opened.waitFor({ state: "visible", timeout: 20_000 });
      return;
    } catch (error) {
      const n = await heard();
      if (n !== 0) {
        throw new Error(
          `the page heard the player's Share ${n} time(s), and its sheet isn't open`,
          { cause: error },
        );
      }
    }
  }
  throw new Error("the page never heard the player's Share, pressed 3 times");
}
