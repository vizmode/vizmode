/**
 * The catalog's objects in R2 (catalog.ts): each asset version by its
 * name and digest, and the index's entries. Every call is tried again
 * when R2 fails for a reason that may pass (core's retry.ts); each is a
 * read, or a write of content under its own key.
 */

import { retrying } from "@vizmode/core/hosted";
import { INDEX_KEY, objectKey } from "./catalog.ts";

/** An asset version's bytes, or null where the bucket has none. */
export function getObject(
  media: R2Bucket,
  name: string,
  version: string,
): Promise<ArrayBuffer | null> {
  return retrying(async () => {
    const object = await media.get(objectKey(name, version));
    return object === null ? null : object.arrayBuffer();
  });
}

/** The index's entries, as published, or null before the first publish. */
export function getIndex(media: R2Bucket): Promise<string | null> {
  return retrying(async () => {
    const object = await media.get(INDEX_KEY);
    return object === null ? null : object.text();
  });
}
