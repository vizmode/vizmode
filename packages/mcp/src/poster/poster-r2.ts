/**
 * Posters in R2, two per explainer, replaced when they are drawn again:
 * one on the scene's dark ground, and one as a light theme shows the
 * scene, on white, for a light page. Unlike narration and pictures, a
 * poster is the explainer's own, not content shared across explainers,
 * so it is keyed by the explainer. Its writes are tried again when R2
 * fails for a reason that may pass (core's retry.ts).
 */

import { retrying } from "@vizmode/core/hosted";
import type * as Story from "../story/story.ts";
import type { Look } from "./poster-look.ts";
import { SUBSTITUTED } from "./poster-look.ts";

export type { Look } from "./poster-look.ts";
export { SUBSTITUTED } from "./poster-look.ts";

function objectKey(ref: Story.Ref, look: Look = "dark"): string {
  return `posters/${ref.storyId}${look === "light" ? "-light" : ""}.png`;
}

async function putPoster(
  media: R2Bucket,
  ref: Story.Ref,
  png: Uint8Array,
  stamp: string,
  look: Look = "dark",
): Promise<void> {
  await retrying(() =>
    media.put(objectKey(ref, look), png, {
      httpMetadata: { contentType: "image/png" },
      customMetadata: { stamp },
    }),
  );
}

async function deletePoster(media: R2Bucket, ref: Story.Ref): Promise<void> {
  await retrying(() =>
    media.delete([objectKey(ref, "dark"), objectKey(ref, "light")]),
  );
}

/**
 * The poster as a page fetches it. Its address stays the same as it is
 * drawn again, so a browser asks each time, and its stamp answers
 * whether what it has is still current. A light poster not drawn yet
 * (a story last drawn before there were any) is answered with the dark
 * one, marked SUBSTITUTED.
 */
async function servePoster(
  media: R2Bucket,
  ref: Story.Ref,
  ifNoneMatch: string | null,
  look: Look = "dark",
): Promise<Response> {
  const substituted =
    look === "light" && (await media.head(objectKey(ref, "light"))) === null;
  const key = objectKey(ref, substituted ? "dark" : look);
  const headers = (object: R2Object) => ({
    "content-type": "image/png",
    "cache-control": "private, no-cache",
    etag: etagOf(object, key),
    ...(substituted ? { [SUBSTITUTED]: "dark" } : {}),
  });
  if (ifNoneMatch !== null) {
    const head = await media.head(key);
    if (head !== null && etagOf(head, key) === ifNoneMatch) {
      return new Response(null, { status: 304, headers: headers(head) });
    }
  }
  const object = await media.get(key);
  if (object === null) {
    return new Response("no poster yet", { status: 404 });
  }
  return new Response(object.body, { headers: headers(object) });
}

/** The dark poster's bytes, as a share card shows it, or null for none. */
async function getPoster(
  media: R2Bucket,
  ref: Story.Ref,
): Promise<Uint8Array | null> {
  const object = await media.get(objectKey(ref, "dark"));
  return object === null ? null : new Uint8Array(await object.arrayBuffer());
}

/**
 * A poster's ETag: its stamp, which the dark and light pictures share,
 * so the light one's is marked apart and never taken for the dark.
 */
function etagOf(object: R2Object, key: string): string {
  const stamp = object.customMetadata?.["stamp"] ?? object.etag;
  return `"${stamp}${key.endsWith("-light.png") ? "-light" : ""}"`;
}

export {
  objectKey as posterKey,
  putPoster,
  getPoster,
  deletePoster,
  servePoster,
};
