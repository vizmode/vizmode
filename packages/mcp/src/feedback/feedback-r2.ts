/**
 * Feedback in R2: one JSON object per report under `feedback/`, in the
 * media bucket the Worker already binds, so keeping it needs no new
 * resource. Viewers never reach it: the asset routes serve only keys
 * under `assets/` (media-r2.ts). Only the review routes read it, for
 * the maintainer's token (review-api.ts).
 *
 * Each report names its person's opaque id in its custom metadata too,
 * so the reports filed for an account can be found and deleted with it
 * without reading every report (deleteFeedbackOf). A report's object
 * is kept until triage clears it; nothing expires it.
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

/** A report's content, or null when it is not kept. */
async function getFeedback(
  media: R2Bucket,
  ref: Feedback.Ref,
): Promise<Feedback.Val | null> {
  const o = await media.get(Feedback.reportKey(ref.reportId));
  if (o === null) {
    return null;
  }
  try {
    return await o.json<Feedback.Val>();
  } catch {
    return null;
  }
}

/** Deletes a report's content; deleting one already gone succeeds. */
async function deleteReport(media: R2Bucket, ref: Feedback.Ref): Promise<void> {
  await media.delete(Feedback.reportKey(ref.reportId));
}

/** One page of the objects under `prefix`, with their custom metadata. */
async function listPage(
  media: R2Bucket,
  prefix: string,
  cursor: string | undefined,
  limit: number,
): Promise<{ objects: R2Object[]; cursor: string | undefined }> {
  const page = await media.list({
    prefix,
    limit,
    include: ["customMetadata"],
    ...(cursor === undefined ? {} : { cursor }),
  });
  return {
    objects: page.objects,
    cursor: page.truncated ? page.cursor : undefined,
  };
}

/** An object's JSON, or undefined when it is gone or is not JSON. */
async function readJson(media: R2Bucket, key: string): Promise<unknown> {
  const o = await media.get(key);
  if (o === null) {
    return undefined;
  }
  return o.json<unknown>().catch(() => undefined);
}

/**
 * Deletes every report filed for the person, as their account is
 * deleted; answers how many. A report made before reports named their
 * person in metadata is read to see whose it is. The index's rows of
 * them are cleared first (FeedbackOps.forgetPerson); this sweep is what
 * deletes the content, and finds a report the index never had too.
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
      if ((await personOf(media, o)) === personId) {
        await media.delete(o.key);
        deleted += 1;
      }
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
  return deleted;
}

/**
 * The person a report names: in its metadata, or for a report from
 * before that, in the report itself.
 */
async function personOf(
  media: R2Bucket,
  o: R2Object,
): Promise<string | undefined> {
  const named = o.customMetadata?.["person"];
  if (named !== undefined) {
    return named;
  }
  const report = (await readJson(media, o.key).catch(() => undefined)) as
    | { person?: unknown }
    | undefined;
  return typeof report?.person === "string" ? report.person : undefined;
}

export {
  deleteFeedbackOf,
  deleteReport,
  getFeedback,
  listPage,
  personOf,
  putFeedback,
  readJson,
};
