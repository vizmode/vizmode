/**
 * A video download rehearsed, for the fixtures: the same stages and
 * progress a real one reports (video.ts), paced so each can be seen and
 * captured, and stopped the same way, without making or saving a file.
 * The fixtures have no story pages to make a real one from.
 *
 * One fixture story's rehearsal fails, so the failure can be seen too.
 */

import type { DownloadOptions } from "../video.ts";
import { VideoError } from "../video.ts";

/** How a fixture story's video rehearses: made, or refused. */
export type Rehearsal = "succeeds" | "fails";

/** The fixture story whose video fails: a draft with no voice. */
const FAILS = "untitled-draft";

export function rehearsalOf(storyId: string): Rehearsal {
  return storyId === FAILS ? "fails" : "succeeds";
}

/** How long each stage takes, in ms: long enough to look at. */
const LOADING_MS = 1500;
const DRAWING_MS = 12_000;
const FINISHING_MS = 1500;
const STEP_MS = 100;

export function rehearseVideo(
  rehearsal: Rehearsal,
  o: DownloadOptions = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const began = performance.now();
    const stop = () => {
      clearInterval(timer);
      reject(new VideoError("Stopped."));
    };
    o.signal?.addEventListener("abort", stop, { once: true });
    const timer = setInterval(() => {
      const t = performance.now() - began;
      if (t < LOADING_MS) {
        o.onProgress?.({ stage: "loading", fraction: 0 });
        return;
      }
      if (rehearsal === "fails") {
        clearInterval(timer);
        reject(
          new VideoError(
            "This story has no voice yet, so its video would be silent. Ask your assistant to voice it, then try again.",
          ),
        );
        return;
      }
      const drawn = (t - LOADING_MS) / DRAWING_MS;
      if (drawn < 1) {
        o.onProgress?.({ stage: "drawing", fraction: 0.92 * drawn });
        return;
      }
      if (t < LOADING_MS + DRAWING_MS + FINISHING_MS) {
        o.onProgress?.({ stage: "finishing", fraction: 0.96 });
        return;
      }
      clearInterval(timer);
      o.signal?.removeEventListener("abort", stop);
      resolve();
    }, STEP_MS);
  });
}
