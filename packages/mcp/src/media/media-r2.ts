/**
 * Narration audio and pictures in R2, by the content key core gives
 * each (`audio/<digest>`, an image's digest), so that one line spoken
 * in two explainers, or a fork of one, is stored once.
 */

/** Where an asset lives in the bucket. */
function objectKey(key: string): string {
  return `assets/${key}`;
}

async function getAsset(
  media: R2Bucket,
  key: string,
): Promise<{ bytes: Uint8Array; type: string } | null> {
  const object = await media.get(objectKey(key));
  if (object === null) {
    return null;
  }
  return {
    bytes: new Uint8Array(await object.arrayBuffer()),
    type: object.httpMetadata?.contentType ?? "application/octet-stream",
  };
}

/** Whether the bucket holds an asset by this key. */
async function hasAsset(media: R2Bucket, key: string): Promise<boolean> {
  return (await media.head(objectKey(key))) !== null;
}

async function putAsset(
  media: R2Bucket,
  key: string,
  bytes: Uint8Array,
  type: string,
): Promise<void> {
  await media.put(objectKey(key), bytes, {
    httpMetadata: { contentType: type },
  });
}

/**
 * Deletes the assets by these keys, those there are. Only the asset
 * registry calls this (asset-ops.ts), for keys no story holds: an asset
 * is every story's that names it, never one story's to delete.
 */
async function deleteAssets(
  media: R2Bucket,
  keys: readonly string[],
): Promise<void> {
  if (keys.length > 0) {
    await media.delete(keys.map(objectKey));
  }
}

/** An asset as a viewer fetches it: immutable, since its key is its content. */
async function serveAsset(media: R2Bucket, key: string): Promise<Response> {
  const object = await media.get(objectKey(key));
  if (object === null) {
    return new Response("not found", { status: 404 });
  }
  return new Response(object.body, {
    headers: {
      "content-type":
        object.httpMetadata?.contentType ?? "application/octet-stream",
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}

export { getAsset, hasAsset, putAsset, deleteAssets, serveAsset };
