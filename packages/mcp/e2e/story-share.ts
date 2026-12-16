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
 * Waits until the page's player shows, drawn and faded in, as a person
 * sees it before pressing in it. Until it has drawn, it is all but
 * transparent over its poster, and it starts taking presses as its page
 * loads: Chromium can drop a press on a cross-origin frame in that
 * moment (notebooks/ci.md, 2026-12-16).
 */
export async function playerShown(page: Page): Promise<void> {
  const player = page.locator("[data-shares]");
  await player.scrollIntoViewIfNeeded({ timeout: 60_000 });
  await page.locator("[data-shares].loaded").waitFor({ timeout: 60_000 });
  await player
    .locator("iframe")
    .evaluate((frame) =>
      Promise.all(frame.getAnimations().map((a) => a.finished)),
    );
}

/**
 * Opens a story page's share sheet from the player's Share, and waits
 * until `opened` (by default the sheet, by its role) shows. The player
 * loads once in view; a press before the sheet's island has woken does
 * nothing, so it presses once the page's islands are awake, and once
 * the player shows. It used to press again when the page never heard
 * the first press, which hid a press made as the player's frame began
 * taking presses, and lost there (notebooks/ci.md, 2026-12-16). It
 * presses once, and fails saying whether the page heard the press.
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
  await playerShown(page);
  // Counts the player's words that Share was pressed, as the page hears
  // them (share-asked.ts's event).
  const key = `shares${Math.random().toString(36).slice(2)}`;
  await page.evaluate((k) => {
    const w = window as unknown as Record<string, number>;
    w[k] = 0;
    addEventListener("vizmode:share", () => w[k]!++);
  }, key);
  await share.click();
  try {
    await opened.waitFor({ state: "visible", timeout: 20_000 });
  } catch (error) {
    const n = await page.evaluate(
      (k) => (window as unknown as Record<string, number>)[k],
      key,
    );
    throw new Error(
      n === 0
        ? "the page never heard the player's Share"
        : `the page heard the player's Share ${n} time(s), and its sheet isn't open`,
      { cause: error },
    );
  }
}
