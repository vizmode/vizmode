/**
 * The site's islands, as a test waits on them. A page arrives as the
 * server drew it, and each island wakes (hydrates) once its script has
 * run: until then a control in it does nothing, and a link in it is a
 * plain link, as the page is without script.
 */

import type { Locator } from "playwright-core";

/**
 * Scrolls `l` into view and resolves once the island holding it has
 * woken: Astro takes the island's `ssr` mark away then.
 */
export async function awake(l: Locator): Promise<void> {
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
