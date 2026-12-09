/**
 * Review's pictures drawn on this computer (core's review.ts): the
 * content's own components run in the engine's process (child-engine.ts),
 * resvg in its child process, and assets come from a session's folder.
 * The hosted service draws the same jobs in its isolates; the review
 * eval draws them here. A submission is someone else's code, so it runs
 * where it can reach nothing.
 */

import type { ReviewDrawing, SessionStore, StoryContent } from "@vizmode/core";
import { localEngineProcess } from "./host.ts";
import type { ResvgRasterizer } from "./rasterizer.ts";

/**
 * How review's pictures of `content` are drawn here, its assets read
 * from `store`. The rasterizer is the caller's to stop.
 */
export function localReviewDrawing(
  content: StoryContent,
  rasterizer: ResvgRasterizer,
  store: Pick<SessionStore, "getAsset">,
): ReviewDrawing {
  const versions = Object.fromEntries(
    content.libraries.map((v) => [v.version, v.compiled]),
  );
  const engine = localEngineProcess().transport();
  return {
    draw: (job) => engine.call("draw", versions, job),
    png: (svg) => rasterizer.png(svg),
    asset: (key) => store.getAsset(key),
  };
}
