/**
 * Review's pictures drawn on this computer (core's review.ts): the
 * engine in this process with the content's own libraries, resvg in its
 * child process, and assets from a session's folder. The hosted service
 * draws the same jobs in its isolates; the review eval draws them here.
 */

import type {
  Libraries,
  ReviewDrawing,
  SessionStore,
  StoryContent,
} from "@vizmode/core";
import { inProcessEngine } from "@vizmode/core";
import type { Library, Shaper } from "@vizmode/scene";
import { VmLoader } from "./loader.ts";
import type { ResvgRasterizer } from "./rasterizer.ts";

/**
 * How review's pictures of `content` are drawn here, its assets read
 * from `store`. The rasterizer is the caller's to stop.
 */
export function localReviewDrawing(
  content: StoryContent,
  shaper: Shaper,
  rasterizer: ResvgRasterizer,
  store: Pick<SessionStore, "getAsset">,
): ReviewDrawing {
  const engine = inProcessEngine(shaper, new VmLoader());
  const loaded = new Map<number, Library>();
  const libraries: Libraries = {
    library(version) {
      let lib = loaded.get(version);
      if (lib === undefined) {
        lib = engine.libraryNow!(version, libraries);
        loaded.set(version, lib);
      }
      return lib;
    },
    compiled(version) {
      return (
        content.libraries.find((v) => v.version === version)?.compiled ?? {}
      );
    },
  };
  return {
    draw: (job) => engine.draw(job, libraries),
    png: (svg) => rasterizer.png(svg),
    asset: (key) => store.getAsset(key),
  };
}
