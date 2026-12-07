/**
 * Feedback in R2: one JSON object per report under `feedback/`, in the
 * media bucket the Worker already binds, so keeping it needs no new
 * resource. Viewers never reach it: the asset routes serve only keys
 * under `assets/` (media-r2.ts).
 *
 * Each report names its person's opaque id in its custom metadata too,
 * so the reports filed for an account can be found and deleted with it
 * without reading every report (deleteFeedbackOf).
 */

import * as Feedback from "./feedback.ts";

async function putFeedback(
  media: R2Bucket,
  report: Feedback.Val,
): Promise<string> {
  const key = Feedback.objectKey(report.at);
  await media.put(key, JSON.stringify(report), {
    httpMetadata: { contentType: "application/json" },
    customMetadata: { person: report.person },
  });
  return key;
}

/**
 * Deletes every report filed for the person, as their account is
 * deleted; answers how many. A report made before reports named their
 * person in metadata is read to see whose it is. What triage kept of a
 * report (`feedback-triage/`) names the report, never its person, and
 * is left.
 */
async function deleteFeedbackOf(
  media: R2Bucket,
  personId: string,
): Promise<number> {
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const page = await media.list({
      prefix: Feedback.PREFIX,
      include: ["customMetadata"],
      ...(cursor === undefined ? {} : { cursor }),
    });
    for (const o of page.objects) {
      const named = o.customMetadata?.["person"];
      const whose =
        named ?? (await personOf(media, o.key).catch(() => undefined));
      if (whose === personId) {
        await media.delete(o.key);
        deleted += 1;
      }
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
  return deleted;
}

/** The person a report names, read from the report itself. */
async function personOf(
  media: R2Bucket,
  key: string,
): Promise<string | undefined> {
  const o = await media.get(key);
  if (o === null) {
    return undefined;
  }
  const report = await o.json<{ person?: unknown }>();
  return typeof report.person === "string" ? report.person : undefined;
}

export { putFeedback, deleteFeedbackOf };
