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

/** What the page heard, by openStoryShare's count. */
interface Heard {
  /** The player's words that Share was pressed. */
  asked: number;
  /** Presses on the page itself, its frame among what it holds. */
  pressed: number;
}

/** What the player's page took, by openStoryShare's count. */
interface Pressed {
  /** Presses and clicks on Share. */
  down: number;
  click: number;
  /** Presses anywhere else in the player. */
  elsewhere: number;
  /** The button, as it was before the press. */
  readonly button: Element;
}

/**
 * Opens a story page's share sheet from the player's Share, and waits
 * until `opened` (by default the sheet, by its role) shows. The player
 * loads once in view; a press before the sheet's island has woken does
 * nothing, so it presses once the page's islands are awake, and once
 * the player shows. It used to press again when the page never heard
 * the first press, which hid a press made as the player's frame began
 * taking presses, and lost there (notebooks/ci.md, 2026-12-16). It
 * presses once, and fails saying where the press went and whether the page
 * heard it.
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
  // them (share-asked.ts's event), and where the press itself went: to
  // the button, or, as Chromium gives a press the frame misses, to the
  // page, on the frame (notebooks/ci.md, 2026-12-16).
  const key = `shares${Math.random().toString(36).slice(2)}`;
  await page.evaluate((k) => {
    const w = window as unknown as Record<string, Heard>;
    const heard: Heard = { asked: 0, pressed: 0 };
    w[k] = heard;
    addEventListener("vizmode:share", () => heard.asked++);
    addEventListener("pointerdown", () => heard.pressed++, true);
  }, key);
  await share.evaluate((button, k) => {
    const w = window as unknown as Record<string, Pressed>;
    const pressed: Pressed = { down: 0, click: 0, elsewhere: 0, button };
    w[k] = pressed;
    addEventListener(
      "pointerdown",
      (e) =>
        button.contains(e.target as Node)
          ? pressed.down++
          : pressed.elsewhere++,
      true,
    );
    button.addEventListener("click", () => pressed.click++, true);
  }, key);
  await share.click();
  try {
    await opened.waitFor({ state: "visible", timeout: 20_000 });
  } catch (error) {
    const { asked, pressed } = await page.evaluate(
      (k) => (window as unknown as Record<string, Heard>)[k]!,
      key,
    );
    const player = await playerShare(page)
      .evaluate((button, k) => {
        const p = (window as unknown as Record<string, Pressed>)[k];
        return p === undefined
          ? "loaded again since"
          : `its Share took ${p.down} press(es) and ${p.click} click(s), and the rest of it ${p.elsewhere}${p.button === button ? "" : "; the button was drawn anew"}`;
      }, key)
      .catch((e: unknown) => `can't say: ${String(e)}`);
    throw new Error(
      `${
        asked === 0
          ? "the page never heard the player's Share"
          : `the page heard the player's Share ${asked} time(s), and its sheet isn't open`
      } (the page itself took ${pressed} press(es); the player: ${player})`,
      { cause: error },
    );
  }
}
