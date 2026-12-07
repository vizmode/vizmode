/**
 * What the review agent was shown and answered, kept in R2 for the
 * maintainer under `reviews/<story>/<revision>/`: the input document,
 * each picture, the list of them, and the outcome. Deleted with the
 * story, and with the person's account, as everything of the story is.
 */

import type { ReviewInput } from "@vizmode/core/review";
import type { ReviewOutcome } from "../reviewer/reviewer.ts";

/** A picture as kept, without its bytes. */
export interface PictureRef {
  readonly n: number;
  readonly kind: "poster" | "end-frame" | "film" | "picture";
  readonly chapter: number | null;
  readonly label: string;
  readonly width: number;
  readonly height: number;
}

function prefix(storyId: string, revision: string): string {
  return `reviews/${storyId}/${revision}/`;
}

async function putInput(
  media: R2Bucket,
  storyId: string,
  revision: string,
  input: ReviewInput,
): Promise<void> {
  await media.put(
    `${prefix(storyId, revision)}input.json`,
    JSON.stringify(input),
    {
      httpMetadata: { contentType: "application/json" },
    },
  );
}

async function getInput(
  media: R2Bucket,
  storyId: string,
  revision: string,
): Promise<ReviewInput | null> {
  const o = await media.get(`${prefix(storyId, revision)}input.json`);
  return o === null ? null : o.json<ReviewInput>();
}

async function putPicture(
  media: R2Bucket,
  storyId: string,
  revision: string,
  n: number,
  png: Uint8Array,
): Promise<void> {
  await media.put(`${prefix(storyId, revision)}${n}.png`, png, {
    httpMetadata: { contentType: "image/png" },
  });
}

async function getPicture(
  media: R2Bucket,
  storyId: string,
  revision: string,
  n: number,
): Promise<Uint8Array | null> {
  const o = await media.get(`${prefix(storyId, revision)}${n}.png`);
  return o === null ? null : new Uint8Array(await o.arrayBuffer());
}

/** A picture as a response, for the maintainer's frame route. */
async function servePicture(
  media: R2Bucket,
  storyId: string,
  revision: string,
  n: number,
): Promise<Response | null> {
  const o = await media.get(`${prefix(storyId, revision)}${n}.png`);
  return o === null
    ? null
    : new Response(o.body, {
        headers: { "content-type": "image/png", "cache-control": "no-store" },
      });
}

async function putPictures(
  media: R2Bucket,
  storyId: string,
  revision: string,
  refs: readonly PictureRef[],
): Promise<void> {
  await media.put(
    `${prefix(storyId, revision)}pictures.json`,
    JSON.stringify(refs),
    {
      httpMetadata: { contentType: "application/json" },
    },
  );
}

async function getPictures(
  media: R2Bucket,
  storyId: string,
  revision: string,
): Promise<PictureRef[] | null> {
  const o = await media.get(`${prefix(storyId, revision)}pictures.json`);
  return o === null ? null : o.json<PictureRef[]>();
}

/** The outcome as the model answered it, for audit. */
async function putOutcome(
  media: R2Bucket,
  storyId: string,
  revision: string,
  outcome: ReviewOutcome,
): Promise<void> {
  await media.put(
    `${prefix(storyId, revision)}outcome-${Date.now()}.json`,
    JSON.stringify(outcome),
    { httpMetadata: { contentType: "application/json" } },
  );
}

/** Deletes everything review kept of the story, as the story is deleted. */
async function deleteReviews(
  media: R2Bucket,
  storyId: string,
): Promise<number> {
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const listed = await media.list({
      prefix: `reviews/${storyId}/`,
      ...(cursor === undefined ? {} : { cursor }),
    });
    const keys = listed.objects.map((o) => o.key);
    if (keys.length > 0) {
      await media.delete(keys);
      deleted += keys.length;
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor !== undefined);
  return deleted;
}

export {
  putInput,
  getInput,
  putPicture,
  getPicture,
  servePicture,
  putPictures,
  getPictures,
  putOutcome,
  deleteReviews,
};
