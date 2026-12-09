/**
 * The site's islands, as a test waits on them. A page arrives as the
 * server drew it, and each island wakes (hydrates) once its script has
 * run: until then a control in it does nothing, and a link in it is a
 * plain link, as the page is without script.
 */

import type { Locator, Page } from "playwright-core";

/**
 * Resolves once every island of `page` that wakes as the page loads
 * (`client:load`, `client:idle` and `client:only`; not
 * `client:visible`, which waits to be seen: use `awake` for one of
 * those) has woken. A control in one is then live, and a
 * press of it is answered once, so a test presses once and waits:
 * pressed again in case the first came too soon, a toggle such as a
 * Share or a menu's button closes what the first press opened, its
 * answer still on its way on a busy machine.
 */
export async function pageAwake(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document.querySelector(
        'astro-island[ssr]:is([client="load"], [client="idle"], [client="only"])',
      ) === null,
    undefined,
    { timeout: 60_000, polling: 100 },
  );
}

/**
 * Scrolls `l` into view and resolves once the island holding it has
 * woken: Astro takes the island's `ssr` mark away then. Waking, an
 * island may put new elements in place of the server's, so an element
 * found gone midway is looked for again.
 */
export async function awake(l: Locator): Promise<void> {
  for (let tries = 0; ; tries++) {
    try {
      await wakes(l);
      return;
    } catch (error) {
      if (tries >= 5 || !/not attached|detached/i.test(String(error))) {
        throw error;
      }
    }
  }
}

async function wakes(l: Locator): Promise<void> {
  await l.scrollIntoViewIfNeeded();
  await l.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const island = el.closest("astro-island");
        const up = () => island === null || !island.hasAttribute("ssr");
        if (up()) {
          resolve();
          return;
        }
        new MutationObserver((_, watch) => {
          if (up()) {
            watch.disconnect();
            resolve();
          }
        }).observe(island!, { attributes: true });
      }),
  );
}
