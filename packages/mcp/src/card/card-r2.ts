/**
 * Share cards in R2, two at most per story, each replaced when it is
 * drawn again: the card of the story as it stands (its owner's, and
 * anyone's while it is shared by link), and the card of the version the
 * gallery shows. Each carries the stamp it was drawn from (card-ops.ts),
 * which says whether it is still current. Its writes are tried again
 * when R2 fails for a reason that may pass (core's retry.ts).
 */

import { retrying } from "@vizmode/core/hosted";
import type * as Story from "../story/story.ts";

/**
 * Whose card: the story as it stands, or as the gallery shows it; or a
 * series' (its ref then names the series' page, not a story), one per
 * series, as anyone but its owner sees it.
 */
export type CardOf = "live" | "gallery" | "series";

function objectKey(ref: Story.Ref, of: CardOf): string {
  return of === "series"
    ? `cards/series/${ref.storyId}.png`
    : `cards/${ref.storyId}${of === "gallery" ? "-gallery" : ""}.png`;
}

/** Deletes a series' card, as the series is deleted. */
async function deleteSeriesCard(
  media: R2Bucket,
  pageId: string,
): Promise<void> {
  await retrying(() => media.delete(objectKey({ storyId: pageId }, "series")));
}

/** The stamp the stored card was drawn from, or null for none. */
async function stampOf(
  media: R2Bucket,
  ref: Story.Ref,
  of: CardOf,
): Promise<string | null> {
  const head = await media.head(objectKey(ref, of));
  return head?.customMetadata?.["stamp"] ?? null;
}

async function putCard(
  media: R2Bucket,
  ref: Story.Ref,
  of: CardOf,
  png: Uint8Array,
  stamp: string,
): Promise<void> {
  await retrying(() =>
    media.put(objectKey(ref, of), png, {
      httpMetadata: { contentType: "image/png" },
      customMetadata: { stamp },
    }),
  );
}

async function deleteCards(media: R2Bucket, ref: Story.Ref): Promise<void> {
  await retrying(() =>
    media.delete([objectKey(ref, "live"), objectKey(ref, "gallery")]),
  );
}

/**
 * The card as a crawler fetches it, or null if none is stored. Its
 * address stays the same as it is drawn again, so it is asked for
 * each time, and its stamp, as its ETag, answers whether a copy held
 * is still current.
 */
async function serveCard(
  media: R2Bucket,
  ref: Story.Ref,
  of: CardOf,
  ifNoneMatch: string | null,
): Promise<Response | null> {
  const key = objectKey(ref, of);
  const headers = (object: R2Object) => ({
    "content-type": "image/png",
    "cache-control": "private, no-cache",
    etag: `"card-${object.customMetadata?.["stamp"] ?? object.etag}"`,
  });
  if (ifNoneMatch !== null) {
    const head = await media.head(key);
    if (head !== null && headers(head).etag === ifNoneMatch) {
      return new Response(null, { status: 304, headers: headers(head) });
    }
  }
  const object = await media.get(key);
  return object === null
    ? null
    : new Response(object.body, { headers: headers(object) });
}

export {
  deleteSeriesCard,
  objectKey as cardKey,
  stampOf,
  putCard,
  deleteCards,
  serveCard,
};
