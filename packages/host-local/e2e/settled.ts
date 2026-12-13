/**
 * A page at rest: two frames for what a press or a change set off to
 * begin, then every animation and transition that ends, at its end, and
 * two frames after, so what they leave is drawn; for a page, in each of
 * its frames too. A test that waits for this waits for the page, not
 * for a time it guessed the page needs; an animation that never ends (a
 * spinner) isn't waited for.
 */

import type { Frame, Page } from "playwright-core";

export async function settled(where: Page | Frame): Promise<void> {
  const frames = "frames" in where ? where.frames() : [where];
  for (const frame of frames) {
    await frame
      .evaluate(async () => {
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
      })
      // A frame that went away meanwhile has nothing left to settle.
      .catch((error: unknown) => {
        if (frame !== where && frame.isDetached()) {
          return;
        }
        throw error;
      });
  }
}
