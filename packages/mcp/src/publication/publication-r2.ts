/**
 * What review saw of a submission, kept in R2 apart from the story:
 * its exported page and its poster as they were when submitted, under
 * the story and the revision they show, and its public form, which a
 * fork of the gallery's story copies (core's fork.ts). The gallery
 * plays these, never the story as it stands, so nothing reaches the
 * gallery, or a fork of it, unreviewed. The story's own export and
 * poster (export-r2.ts, poster-r2.ts) are copied here by its
 * StoryDomain as it submits, and it writes its public form beside them.
 */

import type { PublicStory } from "@vizmode/core/hosted";
import type * as Story from "../story/story.ts";

/** The page, and the poster dark and light (poster-r2.ts). */
export type Part = "play" | "poster" | "poster-light";

function objectKey(ref: Story.Ref, revision: string, part: Part): string {
  const ending =
    part === "play" ? "html" : part === "poster" ? "png" : "light.png";
  return `publications/${ref.storyId}/${revision}.${ending}`;
}

/** Copies an object of the story's to its submission's place. */
async function keep(
  media: R2Bucket,
  from: string,
  ref: Story.Ref,
  revision: string,
  part: Part,
  check?: (object: R2Object) => boolean,
): Promise<boolean> {
  const object = await media.get(from);
  if (object === null || (check !== undefined && !check(object))) {
    await object?.body.cancel();
    return false;
  }
  await media.put(objectKey(ref, revision, part), object.body, {
    httpMetadata: object.httpMetadata ?? {},
  });
  return true;
}

/**
 * Keeps the story's page, which must show `revision`, and its poster,
 * dark and light. False if the page shows another revision by now: the
 * story changed as it was submitted.
 */
async function putSnapshot(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
  sources: {
    readonly page: string;
    readonly poster: string;
    readonly posterLight: string;
  },
): Promise<boolean> {
  const page = await keep(
    media,
    sources.page,
    ref,
    revision,
    "play",
    (o) => o.customMetadata?.["revision"] === revision,
  );
  if (!page) {
    return false;
  }
  await keep(media, sources.poster, ref, revision, "poster");
  await keep(media, sources.posterLight, ref, revision, "poster-light");
  return true;
}

/** Where a submission's public form is kept. */
function formKey(ref: Story.Ref, revision: string): string {
  return `publications/${ref.storyId}/${revision}.fork.json`;
}

/** Keeps the public form of the story as submitted, beside its page. */
async function putPublicStory(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
  form: PublicStory,
): Promise<void> {
  await media.put(formKey(ref, revision), JSON.stringify(form), {
    httpMetadata: { contentType: "application/json" },
  });
}

/**
 * A submission's public form, or null where none was kept: a story
 * submitted before forks were, which can't be forked until its author
 * publishes it again.
 */
async function getPublicStory(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
): Promise<PublicStory | null> {
  const object = await media.get(formKey(ref, revision));
  return object === null ? null : await object.json<PublicStory>();
}

async function deleteSnapshot(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
): Promise<void> {
  await media.delete([
    objectKey(ref, revision, "play"),
    objectKey(ref, revision, "poster"),
    objectKey(ref, revision, "poster-light"),
    formKey(ref, revision),
  ]);
}

/**
 * Deletes everything kept of every submission of the story, as the
 * story is deleted: all its revisions' pages, posters and forms.
 */
async function deleteAllSnapshots(
  media: R2Bucket,
  ref: Story.Ref,
): Promise<number> {
  const prefix = `publications/${ref.storyId}/`;
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const listed = await media.list({
      prefix,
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

/**
 * A submission's page or poster, to be played or shown inline: never
 * cached by anyone, since a story taken out of the gallery must stop
 * playing at once; a poster asks again each time, with its ETag. A
 * submission kept before posters were drawn light answers for its light
 * poster with its dark one, so a light page never shows a broken image.
 */
async function serveSnapshot(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
  part: Part,
  ifNoneMatch: string | null = null,
): Promise<Response | null> {
  const key =
    part === "poster-light" &&
    (await media.head(objectKey(ref, revision, part))) === null
      ? objectKey(ref, revision, "poster")
      : objectKey(ref, revision, part);
  if (part !== "play" && ifNoneMatch !== null) {
    const head = await media.head(key);
    if (head !== null && `"${head.etag}"` === ifNoneMatch) {
      return new Response(null, {
        status: 304,
        headers: { etag: `"${head.etag}"`, "cache-control": "no-cache" },
      });
    }
  }
  const object = await media.get(key);
  if (object === null) {
    return null;
  }
  return new Response(object.body, {
    headers:
      part === "play"
        ? {
            "content-type": "text/html; charset=utf-8",
            "content-length": String(object.size),
            "cache-control": "no-store",
          }
        : {
            "content-type": "image/png",
            "cache-control": "no-cache",
            etag: `"${object.etag}"`,
          },
  });
}

export {
  putSnapshot,
  deleteSnapshot,
  deleteAllSnapshots,
  serveSnapshot,
  putPublicStory,
  getPublicStory,
};
