/**
 * What review saw of a submission, kept in R2 apart from the story,
 * under the story and its revision: the digest of what it shows
 * (Publication.contentDigest), so what is kept under a revision never
 * changes, and a submission of other content is kept apart from the
 * one the gallery shows while review decides on it. (A row from before
 * there were digests is kept under its exported page's revision.) The
 * gallery shows these, never the story as it stands, so nothing
 * reaches the gallery, or a fork of it, unreviewed:
 *
 * - its content (`<revision>.content.json`, core's StoryContent): the
 *   beats, components, name and poster the gallery plays, each
 *   narration and picture by its key. The site's one player, at its
 *   current build, plays it (packages/viewer's content-source.ts), so
 *   a fix to the player reaches every published story, while the story
 *   stays the revision review approved;
 * - its public form (`.fork.json`), which a fork of the gallery's story
 *   copies (core's fork.ts), kept without its category, which is the
 *   row's as it stands;
 * - its exported page (`.html`) and poster (`.png`) as they were when
 *   submitted. The page is the file review downloads and is never
 *   played on the site; the poster is the gallery's picture of it.
 *
 * The story's own export and poster (export-r2.ts, poster-r2.ts) are
 * copied here by its StoryDomain as it submits, and it writes the
 * content and the form beside them. A submission kept before contents
 * were has its content made from its form, or from its page where it
 * kept no form, the first time it is asked for, and kept from then on.
 */

import type { PublicStory, StoryContent } from "@vizmode/core/hosted";
import {
  contentOfPage,
  dataKeys,
  publicContent,
  retrying,
} from "@vizmode/core/hosted";
import * as MediaR2 from "../media/media-r2.ts";
import type { Look } from "../poster/poster-look.ts";
import { SUBSTITUTED } from "../poster/poster-look.ts";
import type * as Publication from "./publication.ts";
import { keptForm } from "./publication.ts";

/** The page, and the poster dark and light (poster-r2.ts). */
export type Part = "play" | "poster" | "poster-light";

function objectKey(ref: Publication.Ref, revision: string, part: Part): string {
  const ending =
    part === "play" ? "html" : part === "poster" ? "png" : "light.png";
  return `publications/${ref.storyId}/${revision}.${ending}`;
}

/**
 * Copies an object of the story's to its submission's place: read and
 * written again whole when R2 fails for a reason that may pass (core's
 * retry.ts), since a body streamed into a put that failed is spent.
 * False where the story has no such object, or `check` refuses it.
 */
function keep(
  media: R2Bucket,
  from: string,
  ref: Publication.Ref,
  revision: string,
  part: Part,
  check?: (object: R2Object) => boolean,
): Promise<boolean> {
  return retrying(async () => {
    const object = await media.get(from);
    if (object === null || (check !== undefined && !check(object))) {
      await object?.body.cancel();
      return false;
    }
    await media.put(objectKey(ref, revision, part), object.body, {
      httpMetadata: object.httpMetadata ?? {},
    });
    return true;
  });
}

/**
 * Keeps the story's page, which must be its export at `pageRevision`
 * (export-r2.ts), and its poster, dark and light, under `revision`.
 * Answers the looks of poster the story had none of, which its caller
 * draws (putPoster) before the snapshot is whole, so no revision is
 * kept without either. False if the page is another export by now: the
 * story changed as it was submitted.
 */
async function putSnapshot(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
  sources: {
    readonly page: string;
    readonly pageRevision: string;
    readonly poster: string;
    readonly posterLight: string;
  },
): Promise<{ readonly missing: readonly Look[] } | false> {
  const page = await keep(
    media,
    sources.page,
    ref,
    revision,
    "play",
    (o) => o.customMetadata?.["revision"] === sources.pageRevision,
  );
  if (!page) {
    return false;
  }
  const missing: Look[] = [];
  if (!(await keep(media, sources.poster, ref, revision, "poster"))) {
    missing.push("dark");
  }
  if (
    !(await keep(media, sources.posterLight, ref, revision, "poster-light"))
  ) {
    missing.push("light");
  }
  return { missing };
}

function posterPart(look: Look): Part {
  return look === "light" ? "poster-light" : "poster";
}

/**
 * Keeps a poster of the submission drawn apart from its story's: by the
 * freeze, of a look its story lacked, or by the maintainer's backfill,
 * of one kept before posters were drawn light.
 */
async function putPoster(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
  look: Look,
  png: Uint8Array,
): Promise<void> {
  await retrying(() =>
    media.put(objectKey(ref, revision, posterPart(look)), png, {
      httpMetadata: { contentType: "image/png" },
    }),
  );
}

/** Which looks of poster a kept revision has. */
async function postersKept(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
): Promise<Record<Look, boolean>> {
  const [dark, light] = await Promise.all(
    (["dark", "light"] as const).map((look) =>
      retrying(() => media.head(objectKey(ref, revision, posterPart(look)))),
    ),
  );
  return { dark: dark !== null, light: light !== null };
}

/** Where a submission's public form is kept. */
function formKey(ref: Publication.Ref, revision: string): string {
  return `publications/${ref.storyId}/${revision}.fork.json`;
}

/**
 * Keeps the public form of the story as submitted, beside its page,
 * without its category (Publication.keptForm).
 */
async function putPublicStory(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
  form: PublicStory,
): Promise<void> {
  const body = JSON.stringify(keptForm(form));
  await retrying(() =>
    media.put(formKey(ref, revision), body, {
      httpMetadata: { contentType: "application/json" },
    }),
  );
}

/**
 * A submission's public form, or null where none was kept: a story
 * submitted before forks were, which can't be forked until its author
 * publishes it again.
 */
async function getPublicStory(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
): Promise<PublicStory | null> {
  const object = await media.get(formKey(ref, revision));
  return object === null ? null : await object.json<PublicStory>();
}

async function deleteSnapshot(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
): Promise<void> {
  await retrying(() =>
    media.delete([
      objectKey(ref, revision, "play"),
      objectKey(ref, revision, "poster"),
      objectKey(ref, revision, "poster-light"),
      formKey(ref, revision),
      contentKey(ref, revision),
    ]),
  );
}

/** Where a submission's content is kept. */
function contentKey(ref: Publication.Ref, revision: string): string {
  return `publications/${ref.storyId}/${revision}.content.json`;
}

/**
 * Whether a submission's content and form are kept under `revision`
 * already: then all of it is, as they are kept last, and since the
 * revision is the digest of what they hold, they are what would be
 * kept again.
 */
async function hasSnapshot(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
): Promise<boolean> {
  const [content, form] = await Promise.all([
    retrying(() => media.head(contentKey(ref, revision))),
    retrying(() => media.head(formKey(ref, revision))),
  ]);
  return content !== null && form !== null;
}

/** Keeps the content of the story as submitted, beside its form. */
async function putContent(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
  content: StoryContent,
): Promise<void> {
  const body = JSON.stringify(content);
  await retrying(() =>
    media.put(contentKey(ref, revision), body, {
      httpMetadata: { contentType: "application/json" },
    }),
  );
}

/**
 * Deletes everything kept of every submission of the story, as the
 * story is deleted: all its revisions' contents, pages, posters and
 * forms.
 */
async function deleteAllSnapshots(
  media: R2Bucket,
  ref: Publication.Ref,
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
 * The submission's content as kept, made and kept first for one
 * submitted before contents were: from its public form, or else from
 * the page it kept, which carries the same story. Each is what review
 * saw, so the content is too, and making it twice makes it the same.
 * Null for a revision that kept neither.
 */
async function keptContent(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
): Promise<R2ObjectBody | null> {
  const kept = await media.get(contentKey(ref, revision));
  if (kept !== null) {
    return kept;
  }
  let content: StoryContent | null = null;
  const form = await getPublicStory(media, ref, revision);
  if (form !== null) {
    // The data its components import, by the keys its form names, which
    // the content carries as JSON (core's data.ts).
    const json = new Map<string, string>();
    for (const key of dataKeys(form.libraries)) {
      const asset = await MediaR2.getAsset(media, key);
      if (asset !== null) {
        json.set(key, new TextDecoder().decode(asset.bytes));
      }
    }
    content = publicContent(form, (key) => json.get(key));
  } else {
    const page = await media.get(objectKey(ref, revision, "play"));
    content = page === null ? null : contentOfPage(await page.text());
  }
  if (content === null) {
    return null;
  }
  await putContent(media, ref, revision, content);
  return media.get(contentKey(ref, revision));
}

/** The submission's content, as review saw it, or null. */
async function getContent(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
): Promise<StoryContent | null> {
  const kept = await keptContent(media, ref, revision);
  return kept === null ? null : kept.json<StoryContent>();
}

/**
 * The submission's content as the site's player loads it: asked again
 * each time, with its ETag, since a story taken out of the gallery
 * must stop playing at once, and answered unchanged while it is not.
 */
async function serveContent(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
  ifNoneMatch: string | null = null,
): Promise<Response | null> {
  const kept = await keptContent(media, ref, revision);
  if (kept === null) {
    return null;
  }
  const etag = `"${kept.etag}"`;
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-cache",
    etag,
  };
  if (ifNoneMatch === etag) {
    await kept.body.cancel();
    return new Response(null, { status: 304, headers });
  }
  return new Response(kept.body, { headers });
}

/**
 * A submission's poster, shown inline, or its page, which only review
 * downloads: never cached by anyone, since a story taken out of the
 * gallery must stop showing at once; a poster asks again each time,
 * with its ETag. A submission kept with no light poster (one kept
 * before posters were drawn light, until the maintainer's backfill
 * draws it) answers for it with its dark one, so a light page never
 * shows a broken image, marked as standing in (PosterR2.SUBSTITUTED),
 * so no one keeps it for good.
 */
async function serveSnapshot(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
  part: Part,
  ifNoneMatch: string | null = null,
): Promise<Response | null> {
  const substituted =
    part === "poster-light" &&
    (await media.head(objectKey(ref, revision, part))) === null;
  const key = objectKey(ref, revision, substituted ? "poster" : part);
  const marked: Record<string, string> = substituted
    ? { [SUBSTITUTED]: "dark" }
    : {};
  if (part !== "play" && ifNoneMatch !== null) {
    const head = await media.head(key);
    if (head !== null && `"${head.etag}"` === ifNoneMatch) {
      return new Response(null, {
        status: 304,
        headers: {
          etag: `"${head.etag}"`,
          "cache-control": "no-cache",
          ...marked,
        },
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
            ...marked,
          },
  });
}

/** The poster a submission froze (dark), as the gallery shows it, or null. */
async function getPoster(
  media: R2Bucket,
  ref: Publication.Ref,
  revision: string,
): Promise<Uint8Array | null> {
  const object = await media.get(objectKey(ref, revision, "poster"));
  return object === null ? null : new Uint8Array(await object.arrayBuffer());
}

export {
  getPoster,
  putPoster,
  postersKept,
  hasSnapshot,
  putSnapshot,
  deleteSnapshot,
  deleteAllSnapshots,
  serveSnapshot,
  putPublicStory,
  getPublicStory,
  putContent,
  getContent,
  serveContent,
};
