/**
 * What visitors play of a story shared by link, kept in R2 by its
 * StoryDomain as the story changes (story-domain.ts's shared snapshot),
 * so a visitor's page never reaches the story's own object: under the
 * story and the revision, the digest of what it shows (as a
 * submission's, Publication.contentDigest), so what is kept under a
 * revision never changes:
 *
 * - its content (`<revision>.content.json`), as the site's player
 *   plays it, each narration and picture by its key;
 * - its public form (`.fork.json`), which a copy of it starts from;
 * - its poster, dark (`.png`) and light (`.light.png`).
 *
 * The newest few are kept, so a page loaded a moment before the story
 * changed still plays; all of them go when the story is unshared or
 * deleted. Writes are tried again when R2 fails for a reason that may
 * pass (core's retry.ts).
 */

import type { PublicStory, StoryContent } from "@vizmode/core/hosted";
import { retrying } from "@vizmode/core/hosted";
import type { Look } from "../poster/poster-look.ts";
import type * as Story from "../story/story.ts";

/** A part of a snapshot, as its key ends. */
export type Part = "content" | "fork" | "poster" | "poster-light";

/** How many of a story's snapshots are kept while it is shared. */
export const KEPT_SNAPSHOTS = 3;

function prefixOf(ref: Story.Ref): string {
  return `shared/${ref.storyId}/`;
}

export function snapshotKey(
  ref: Story.Ref,
  revision: string,
  part: Part,
): string {
  const ending =
    part === "content"
      ? "content.json"
      : part === "fork"
        ? "fork.json"
        : part === "poster"
          ? "png"
          : "light.png";
  return `${prefixOf(ref)}${revision}.${ending}`;
}

/** Copies an object of the story's (its poster) into the snapshot. */
async function copy(
  media: R2Bucket,
  from: string,
  to: string,
): Promise<boolean> {
  return retrying(async () => {
    const object = await media.get(from);
    if (object === null) {
      return false;
    }
    await media.put(to, object.body, {
      httpMetadata: object.httpMetadata ?? {},
    });
    return true;
  });
}

/**
 * Keeps a snapshot: the posters copied from the story's own (dark and
 * light, poster-r2.ts's keys), or drawn by `draw` where the story has
 * none of a look, then its form, then its content, last, so a snapshot
 * whose content is kept is whole (has), posters and all.
 */
export async function put(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
  snapshot: {
    readonly content: StoryContent;
    readonly form: PublicStory;
    readonly poster: string | null;
    readonly posterLight: string | null;
  },
  draw: (look: Look) => Promise<Uint8Array>,
): Promise<void> {
  for (const [look, from] of [
    ["dark", snapshot.poster],
    ["light", snapshot.posterLight],
  ] as const) {
    const to = snapshotKey(ref, revision, posterPart(look));
    if (from === null || !(await copy(media, from, to))) {
      console.error(
        `${ref.storyId} at ${revision}: the story has no ${look} poster to keep; drawn for the snapshot`,
      );
      await putPoster(media, ref, revision, look, await draw(look));
    }
  }
  const json = { httpMetadata: { contentType: "application/json" } };
  await retrying(() =>
    media.put(
      snapshotKey(ref, revision, "fork"),
      JSON.stringify(snapshot.form),
      json,
    ),
  );
  await retrying(() =>
    media.put(
      snapshotKey(ref, revision, "content"),
      JSON.stringify(snapshot.content),
      json,
    ),
  );
}

function posterPart(look: Look): Part {
  return look === "light" ? "poster-light" : "poster";
}

/**
 * Keeps a poster of the snapshot drawn apart from its story's: by its
 * keeping, of a look the story lacked, or by the maintainer's backfill,
 * of one kept before posters were drawn light.
 */
export async function putPoster(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
  look: Look,
  png: Uint8Array,
): Promise<void> {
  await retrying(() =>
    media.put(snapshotKey(ref, revision, posterPart(look)), png, {
      httpMetadata: { contentType: "image/png" },
    }),
  );
}

/** Which looks of poster a kept snapshot has. */
export async function postersKept(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
): Promise<Record<Look, boolean>> {
  const [dark, light] = await Promise.all(
    (["dark", "light"] as const).map((look) =>
      retrying(() => media.head(snapshotKey(ref, revision, posterPart(look)))),
    ),
  );
  return { dark: dark !== null, light: light !== null };
}

/** Whether a whole snapshot is kept under the revision. */
export async function has(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
): Promise<boolean> {
  return (
    (await retrying(() =>
      media.head(snapshotKey(ref, revision, "content")),
    )) !== null
  );
}

/** A part of a snapshot, or null where it has none. */
export function get(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
  part: Part,
): Promise<R2ObjectBody | null> {
  return media.get(snapshotKey(ref, revision, part));
}

/** A snapshot's content, read whole, or null. */
export async function getContent(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
): Promise<StoryContent | null> {
  const object = await get(media, ref, revision, "content");
  return object === null ? null : object.json<StoryContent>();
}

/** A snapshot's dark poster, as a card is drawn from it, or null. */
export async function getPoster(
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
): Promise<Uint8Array | null> {
  const object = await get(media, ref, revision, "poster");
  return object === null ? null : new Uint8Array(await object.arrayBuffer());
}

/**
 * Deletes the story's snapshots: every one, as it is unshared or
 * deleted, or all but the newest `keep`, newest by when each was kept.
 */
export async function prune(
  media: R2Bucket,
  ref: Story.Ref,
  keep = 0,
): Promise<number> {
  const objects: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const listed = await media.list({
      prefix: prefixOf(ref),
      ...(cursor === undefined ? {} : { cursor }),
    });
    objects.push(...listed.objects);
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor !== undefined);
  const revisionOf = (key: string) =>
    key.slice(prefixOf(ref).length).split(".")[0]!;
  const newest = [
    ...new Map(
      objects
        .filter((o) => o.key.endsWith(".content.json"))
        .sort((a, b) => b.uploaded.getTime() - a.uploaded.getTime())
        .map((o) => [revisionOf(o.key), o]),
    ).keys(),
  ].slice(0, keep);
  const gone = objects
    .filter((o) => !newest.includes(revisionOf(o.key)))
    .map((o) => o.key);
  for (let i = 0; i < gone.length; i += 1000) {
    const some = gone.slice(i, i + 1000);
    await retrying(() => media.delete(some));
  }
  return gone.length;
}
