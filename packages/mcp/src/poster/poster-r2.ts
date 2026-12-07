/**
 * Posters in R2, one per explainer, replaced when it is drawn again.
 * Unlike narration and pictures, a poster is the explainer's own, not
 * content shared across explainers, so it is keyed by the explainer.
 */

import type * as Story from "../story/story.ts";

function objectKey(ref: Story.Ref): string {
  return `posters/${ref.storyId}.png`;
}

async function putPoster(
  media: R2Bucket,
  ref: Story.Ref,
  png: Uint8Array,
  stamp: string,
): Promise<void> {
  await media.put(objectKey(ref), png, {
    httpMetadata: { contentType: "image/png" },
    customMetadata: { stamp },
  });
}

async function deletePoster(media: R2Bucket, ref: Story.Ref): Promise<void> {
  await media.delete(objectKey(ref));
}

/**
 * The poster as a page fetches it. Its address stays the same as it is
 * drawn again, so a browser asks each time, and its stamp answers
 * whether what it has is still current.
 */
async function servePoster(
  media: R2Bucket,
  ref: Story.Ref,
  ifNoneMatch: string | null,
): Promise<Response> {
  const headers = (object: R2Object) => ({
    "content-type": "image/png",
    "cache-control": "private, no-cache",
    etag: etagOf(object),
  });
  if (ifNoneMatch !== null) {
    const head = await media.head(objectKey(ref));
    if (head !== null && etagOf(head) === ifNoneMatch) {
      return new Response(null, { status: 304, headers: headers(head) });
    }
  }
  const object = await media.get(objectKey(ref));
  if (object === null) {
    return new Response("no poster yet", { status: 404 });
  }
  return new Response(object.body, { headers: headers(object) });
}

function etagOf(object: R2Object): string {
  return `"${object.customMetadata?.["stamp"] ?? object.etag}"`;
}

export { objectKey as posterKey, putPoster, deletePoster, servePoster };
