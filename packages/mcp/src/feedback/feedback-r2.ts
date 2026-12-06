/**
 * Feedback in R2: one JSON object per report under `feedback/`, in the
 * media bucket the Worker already binds, so keeping it needs no new
 * resource. Viewers never reach it: the asset routes serve only keys
 * under `assets/` (media-r2.ts).
 */

import * as Feedback from "./feedback.ts";

async function putFeedback(
  media: R2Bucket,
  report: Feedback.Val,
): Promise<string> {
  const key = Feedback.objectKey(report.at);
  await media.put(key, JSON.stringify(report), {
    httpMetadata: { contentType: "application/json" },
  });
  return key;
}

export { putFeedback };
