/**
 * A story's side of the asset registry (asset/asset.ts): it holds each
 * key there before it relies on it, and indexes it in its own storage
 * (media-sql.ts) once held. So every key a story's index holds, from
 * the registry on, its shard knows the story holds; a story made
 * before holds its older keys once the backfill or its own deletion
 * says so (holdAll).
 */

import { baseKey } from "../asset/asset.ts";
import * as AssetClient from "../asset/asset-client.ts";
import type * as Story from "../story/story.ts";
import { HttpError } from "../util/http.ts";
import * as MediaR2 from "./media-r2.ts";
import * as MediaSql from "./media-sql.ts";

interface MediaContextAccess {
  readonly context: Story.Context;
}

/** What a story deleted answers anything still asking it to hold. */
export const DELETED = "this explainer was deleted";

/**
 * Holds the keys the story does not hold yet, then, with `index`,
 * indexes them as assets it may serve: what it stores and what its
 * record names, but not what it only reads, such as the timing of
 * speech made already for the same words. Refused once the story is
 * being deleted, so no hold lands after its deletion released what it
 * held; one under way as the deletion begins is waited for
 * (story-domain.ts).
 */
export async function hold(
  access: MediaContextAccess,
  keys: Iterable<string>,
  index = true,
): Promise<void> {
  const { context } = access;
  if (context.deleted) {
    throw new HttpError(410, DELETED);
  }
  const wanted = [...new Set(keys)];
  const unknown = wanted.filter((k) => !held(context, k));
  if (unknown.length > 0) {
    const asked = AssetClient.holdAssets(
      context.env,
      context.entity.storyId,
      unknown,
    );
    context.holding.add(asked);
    try {
      await asked;
    } finally {
      context.holding.delete(asked);
    }
    if (context.deleted) {
      throw new HttpError(410, DELETED);
    }
  }
  if (index) {
    MediaSql.insertAssets(
      context.sql,
      context.entity,
      MediaSql.unheld(context.sql, context.entity, wanted),
    );
  }
}

/**
 * Whether the story holds the key already, as its index says: every
 * key indexed was held first, and the registry holds an asset's timing
 * and audio as one (asset.ts's baseKey).
 */
function held(context: Story.Context, key: string): boolean {
  const base = baseKey(key);
  return [key, base, `${base}.json`].some((k) =>
    MediaSql.holdsAsset(context.sql, context.entity, k),
  );
}

/**
 * Holds what a copy of another story names (a fork, an import), then
 * makes sure every asset is still stored: the story it came from may
 * have been deleted between being read and these holds. Throws, with
 * nothing kept, if one is gone.
 */
export async function holdCopied(
  access: MediaContextAccess,
  keys: Iterable<string>,
): Promise<void> {
  const { context } = access;
  const missing = MediaSql.unheld(context.sql, context.entity, keys);
  await hold(access, missing);
  const present = await Promise.all(
    missing.map((k) => MediaR2.hasAsset(context.env.media, k)),
  );
  if (present.every(Boolean)) {
    return;
  }
  MediaSql.deleteAssets(context.sql, context.entity, missing);
  await AssetClient.releaseAssets(context.env, context.entity.storyId, missing);
  throw new HttpError(409, COPY_GONE);
}

/** What a copy whose original went as it was copied is refused with. */
export const COPY_GONE =
  "the story being copied was deleted while it was copied";

/**
 * Holds every key of the story's index, for a story made before the
 * registry: the maintainer's backfill asks, and so does its deletion,
 * so that what it held is known before it is released.
 */
export async function holdAll(access: MediaContextAccess): Promise<number> {
  const { context } = access;
  if (MediaSql.selectHeld(context.sql, context.entity)) {
    return 0;
  }
  const keys = MediaSql.selectAssets(context.sql, context.entity);
  // In slices, so one call carries a bounded list.
  for (let i = 0; i < keys.length; i += 256) {
    await AssetClient.holdAssets(
      context.env,
      context.entity.storyId,
      keys.slice(i, i + 256),
    );
  }
  MediaSql.insertHeld(context.sql, context.entity);
  return keys.length;
}

export type { MediaContextAccess as ContextAccess };
