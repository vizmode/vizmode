/**
 * An explainer's exported page in R2: the latest one made, with the
 * revision of the story it was made from, so that asking again for an
 * unchanged story serves it rather than making it again, and so that
 * the page streams to a download from R2 instead of through a Durable
 * Object's memory. Its head and put are tried again when R2 fails for a
 * reason that may pass (core's retry.ts); a page put twice is the same
 * page.
 */

import { retrying } from "@vizmode/core/hosted";
import type * as Story from "../story/story.ts";

function objectKey(ref: Story.Ref): string {
  return `exports/${ref.storyId}.html`;
}

/** A page as stored: its file name, size, and the revision it shows. */
interface StoredPage {
  readonly name: string;
  readonly bytes: number;
  readonly revision: string;
}

async function headPage(
  media: R2Bucket,
  ref: Story.Ref,
): Promise<StoredPage | undefined> {
  const head = await retrying(() => media.head(objectKey(ref)));
  const name = head?.customMetadata?.["name"];
  const revision = head?.customMetadata?.["revision"];
  if (head === null || name === undefined || revision === undefined) {
    return undefined;
  }
  return { name, bytes: head.size, revision };
}

async function putPage(
  media: R2Bucket,
  ref: Story.Ref,
  html: Uint8Array,
  page: Omit<StoredPage, "bytes">,
): Promise<StoredPage> {
  const object = await retrying(() =>
    media.put(objectKey(ref), html, {
      httpMetadata: { contentType: "text/html; charset=utf-8" },
      customMetadata: { name: page.name, revision: page.revision },
    }),
  );
  return { ...page, bytes: object.size };
}

/**
 * The page as a download, under the name the story gives it: the one
 * use of an exported page on the hosted service, which plays every
 * story in the site's own player.
 */
async function servePage(media: R2Bucket, ref: Story.Ref): Promise<Response> {
  const object = await media.get(objectKey(ref));
  if (object === null) {
    return new Response("no export yet", { status: 404 });
  }
  // The name is a slug of letters, digits and dashes (core's
  // storyFileName), so it needs no quoting beyond the quotes.
  const name = object.customMetadata?.["name"] ?? `${ref.storyId}.html`;
  return new Response(object.body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "content-length": String(object.size),
      "cache-control": "no-store",
    },
  });
}

/** Deletes the story's page, as the story is deleted. */
async function deletePage(media: R2Bucket, ref: Story.Ref): Promise<void> {
  await media.delete(objectKey(ref));
}

export type { StoredPage };
export { objectKey as pageKey, headPage, putPage, servePage, deletePage };
