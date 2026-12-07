/**
 * What a shard of the asset registry does (asset.ts): hold keys for a
 * story, release a story's keys and delete the assets no story holds
 * any more, and seal itself once every story has said what it holds.
 *
 * Work on one key is one at a time (exclusive): a hold that must look
 * at R2 for a key the shard does not know, and the deletion of a key,
 * each run alone on their key, and any hold on the key waits for them.
 * Everything else is synchronous SQL, which a Durable Object runs
 * without interleaving. So, for any key:
 *
 * - a deletion decides no story holds the key and marks it condemned
 *   in one step, before it awaits anything, and a hold that arrives
 *   while the objects are being deleted waits, then finds the key
 *   unknown and starts it afresh, as a story that is about to store it;
 * - a hold that lands first is seen by the deletion, which keeps the key.
 */

import * as MediaR2 from "../media/media-r2.ts";
import * as Asset from "./asset.ts";
import * as AssetSql from "./asset-sql.ts";

interface AssetContextAccess {
  readonly context: Asset.Context;
}

/** How long the alarm waits to try a failed deletion again. */
const RETRY_MS = 5 * 60 * 1000;

/** Holds each key for the story: known to the shard from now until released. */
export async function hold(
  access: AssetContextAccess,
  storyId: string,
  keys: readonly string[],
): Promise<void> {
  const bases = [...new Set(keys.map(Asset.baseKey))];
  await Promise.all(bases.map((key) => holdOne(access, storyId, key)));
}

async function holdOne(
  access: AssetContextAccess,
  storyId: string,
  key: string,
): Promise<void> {
  const { context } = access;
  for (;;) {
    const busy = context.busy.get(key);
    if (busy !== undefined) {
      await busy.catch(() => undefined);
      continue;
    }
    const row = AssetSql.selectKey(context.sql, key);
    if (row !== undefined) {
      // A deletion that failed or was cut off, with no work on the key
      // now: whatever of the asset is left is kept, for this story.
      if (row.condemned) {
        AssetSql.setCondemned(context.sql, key, false);
      }
      AssetSql.insertHold(context.sql, key, storyId);
      return;
    }
    // A key the shard has not known: R2 says whether it was stored
    // already, by a story made before the registry, while unsealed.
    await exclusive(context, key, async () => {
      const stored = await MediaR2.hasAsset(context.env.media, key);
      const sealed = AssetSql.selectSealedAt(context.sql) !== null;
      AssetSql.insertKey(context.sql, key, stored && !sealed);
      AssetSql.insertHold(context.sql, key, storyId);
    });
    return;
  }
}

/**
 * Releases what the story holds here (all of it, or only `keys`), and
 * deletes each released asset no story holds and that is not legacy.
 */
export async function release(
  access: AssetContextAccess,
  storyId: string,
  keys?: readonly string[],
): Promise<Asset.Released> {
  const { context } = access;
  const held = AssetSql.selectHeldBy(
    context.sql,
    storyId,
    keys === undefined ? undefined : [...new Set(keys.map(Asset.baseKey))],
  );
  AssetSql.deleteHolds(context.sql, storyId, held);
  let deleted = 0;
  let failed = 0;
  for (const key of held) {
    try {
      if (await purge(access, key)) {
        deleted++;
      }
    } catch (err) {
      console.error(err);
      failed++;
    }
  }
  if (failed > 0) {
    await retryLater(context);
  }
  return {
    released: held.length,
    deleted,
    kept: held.length - deleted - failed,
    failed,
  };
}

/**
 * Deletes the key's objects if no story holds it and it is not legacy;
 * true if it did. Throws if R2 fails, leaving the key condemned.
 */
async function purge(
  access: AssetContextAccess,
  key: string,
): Promise<boolean> {
  const { context } = access;
  return exclusive(context, key, async () => {
    const row = AssetSql.selectKey(context.sql, key);
    if (row === undefined) {
      return false;
    }
    if (row.legacy || AssetSql.isHeld(context.sql, key)) {
      if (row.condemned) {
        AssetSql.setCondemned(context.sql, key, false);
      }
      return false;
    }
    AssetSql.setCondemned(context.sql, key, true);
    await MediaR2.deleteAssets(context.env.media, Asset.objectsOf(key));
    AssetSql.deleteKey(context.sql, key);
    return true;
  });
}

/**
 * Seals the shard: every story has said what it holds (the
 * maintainer's backfill, run first), so no key is legacy any more, and
 * every key no story holds is deleted.
 */
export async function seal(
  access: AssetContextAccess,
): Promise<{ readonly deleted: number; readonly failed: number }> {
  const { context } = access;
  AssetSql.seal(context.storage, Date.now());
  let deleted = 0;
  let failed = 0;
  for (const key of AssetSql.listUnheld(context.sql)) {
    try {
      if (await purge(access, key)) {
        deleted++;
      }
    } catch (err) {
      console.error(err);
      failed++;
    }
  }
  if (failed > 0) {
    await retryLater(context);
  }
  return { deleted, failed };
}

/** Tries again each deletion that failed; on the shard's alarm. */
export async function retry(access: AssetContextAccess): Promise<void> {
  let failed = 0;
  for (const key of AssetSql.listCondemned(access.context.sql)) {
    try {
      await purge(access, key);
    } catch (err) {
      console.error(err);
      failed++;
    }
  }
  if (failed > 0) {
    await retryLater(access.context);
  }
}

export function status(access: AssetContextAccess): Asset.Status {
  return AssetSql.selectStatus(access.context.sql);
}

async function retryLater(context: Asset.Context): Promise<void> {
  if ((await context.storage.getAlarm()) === null) {
    await context.storage.setAlarm(Date.now() + RETRY_MS);
  }
}

/**
 * Runs `work` on the key once no other work on it runs, and makes
 * every hold on the key wait for it. Its synchronous start runs in the
 * same turn as the key is marked busy, so its first checks see the
 * key as every later hold will.
 */
async function exclusive<T>(
  context: Asset.Context,
  key: string,
  work: () => Promise<T>,
): Promise<T> {
  for (
    let busy = context.busy.get(key);
    busy !== undefined;
    busy = context.busy.get(key)
  ) {
    await busy.catch(() => undefined);
  }
  const running = work();
  context.busy.set(key, running);
  try {
    return await running;
  } finally {
    if (context.busy.get(key) === running) {
      context.busy.delete(key);
    }
  }
}

export type { AssetContextAccess as ContextAccess };
