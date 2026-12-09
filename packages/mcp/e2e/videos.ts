/**
 * Videos made in the browser, as a test looks at one being made. The
 * page makes a story's video in a frame of its own, which loads the
 * player at an address of its own (packages/site's player.ts,
 * `videoPlayer`), and a short story's video can be made in a second or
 * two: on a busy machine, before a test has looked at its progress or
 * pressed its Stop, which then are gone.
 */

import type { BrowserContext } from "playwright-core";

/**
 * Holds every video a page in `context` starts at its first step, the
 * load of the player that draws it, until the function this answers is
 * called. Held, a video is being made: its progress and its Stop show
 * for as long as the test needs them.
 */
export async function holdVideos(context: BrowserContext): Promise<() => void> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await context.route(
    (u) => /^\/viewer\/[^/]+\/frame$/.test(u.pathname) && u.search === "?video",
    async (route) => {
      await released;
      // A video stopped while held has no frame left to load.
      await route.continue().catch(() => undefined);
    },
  );
  return release;
}
