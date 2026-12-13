/**
 * A page at rest: two frames for what a press or a change set off to
 * begin, then every animation and transition that ends, at its end, and
 * two frames after, so what they leave is drawn; for a page, in each of
 * its frames in view too. A test that waits for this waits for the page,
 * not for a time it guessed the page needs; an animation that never
 * ends (a spinner) isn't waited for.
 *
 * Only frames in view: the browser runs no animation frames for a frame
 * out of view (Chromium throttles an offscreen cross-origin frame to
 * none), so waiting on one would never end, and nothing in it shows in
 * a screenshot or an audit of what is on screen.
 */

import type { Frame, Page } from "playwright-core";

export async function settled(where: Page | Frame): Promise<void> {
  const frames = "frames" in where ? await inView(where) : [where];
  for (const frame of frames) {
    await atRest(frame, frame !== where);
  }
}

/**
 * One frame at rest. A frame that navigates meanwhile (a player loading
 * its page) is not at rest yet: its new page is waited for and settled
 * in turn. A frame of the page's that went away has nothing to settle.
 */
async function atRest(frame: Frame, child: boolean): Promise<void> {
  for (let tries = 0; ; tries++) {
    try {
      await frame.evaluate(async () => {
        const twoFrames = () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          );
        // Two frames first: what a press or a change set off has begun.
        await twoFrames();
        const ending = () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === "running" &&
                Number.isFinite(
                  Number(a.effect?.getComputedTiming().endTime ?? Infinity),
                ),
            );
        // What ends may start another: a sheet, then its contents.
        for (let round = 0; round < 5 && ending().length > 0; round++) {
          await Promise.all(ending().map((a) => a.finished.catch(() => null)));
        }
        await twoFrames();
      });
      return;
    } catch (error) {
      if (child && frame.isDetached()) {
        return;
      }
      const navigated =
        error instanceof Error &&
        /Execution context was destroyed/.test(error.message);
      if (!navigated || tries >= 3) {
        throw error;
      }
      await frame.waitForLoadState("load");
    }
  }
}

/** The page's main frame, and each of its frames whose box is in view. */
async function inView(page: Page): Promise<Frame[]> {
  const view = page.viewportSize();
  const shown: Frame[] = [page.mainFrame()];
  for (const frame of page.frames()) {
    if (frame === page.mainFrame() || frame.isDetached()) {
      continue;
    }
    const box = await frame
      .frameElement()
      .then((el) => el.boundingBox())
      .catch(() => null);
    if (
      box !== null &&
      box.width > 0 &&
      box.height > 0 &&
      (view === null ||
        (box.x < view.width &&
          box.y < view.height &&
          box.x + box.width > 0 &&
          box.y + box.height > 0))
    ) {
      shown.push(frame);
    }
  }
  return shown;
}
