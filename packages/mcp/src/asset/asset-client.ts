/** Reaching the asset registry's shards (asset.ts) from this Worker. */

import { retrying } from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import * as Asset from "./asset.ts";
import type { AssetDomain } from "./asset-domain.ts";

function shard(
  env: Pick<Env, "AssetDomain">,
  n: number,
): DurableObjectStub<AssetDomain> {
  return env.AssetDomain.get(env.AssetDomain.idFromName(Asset.shardName(n)));
}

/** The keys by the shard that keeps them. */
function byShard(keys: Iterable<string>): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const key of new Set([...keys].map(Asset.baseKey))) {
    const n = Asset.shardOf(key);
    const list = out.get(n) ?? [];
    list.push(key);
    out.set(n, list);
  }
  return out;
}

function allShards(): number[] {
  return Array.from({ length: Asset.SHARDS }, (_, n) => n);
}

/**
 * Holds the keys for the story, each in its shard, before it relies on
 * them. A shard's answer that failed for a reason that may pass (core's
 * retry.ts: a reset, R2 failing as the shard looks a key up) is asked
 * again, through a stub made afresh, as one that threw may be broken:
 * holding twice holds once.
 */
export async function holdAssets(
  env: Pick<Env, "AssetDomain">,
  storyId: string,
  keys: Iterable<string>,
): Promise<void> {
  await Promise.all(
    [...byShard(keys)].map(([n, ks]) =>
      retrying(() => shard(env, n).hold(storyId, ks)),
    ),
  );
}

/**
 * Releases what the story holds, everywhere, or only `keys`; each asset
 * no story holds any more is deleted by its shard. Asked again, as a
 * hold is, when a shard fails for a reason that may pass: what was
 * released already is not released twice.
 */
export async function releaseAssets(
  env: Pick<Env, "AssetDomain">,
  storyId: string,
  keys?: Iterable<string>,
): Promise<Asset.Released> {
  const asks =
    keys === undefined
      ? allShards().map((n) => retrying(() => shard(env, n).release(storyId)))
      : [...byShard(keys)].map(([n, ks]) =>
          retrying(() => shard(env, n).release(storyId, ks)),
        );
  const answers = (await Promise.all(asks)) as Asset.Released[];
  return answers.reduce(
    (sum, r) => ({
      released: sum.released + r.released,
      deleted: sum.deleted + r.deleted,
      kept: sum.kept + r.kept,
      failed: sum.failed + r.failed,
    }),
    { released: 0, deleted: 0, kept: 0, failed: 0 },
  );
}

/** Seals every shard (asset-ops.ts's seal); only after the backfill. */
export async function sealAssets(
  env: Pick<Env, "AssetDomain">,
): Promise<{ readonly deleted: number; readonly failed: number }> {
  const answers = await Promise.all(
    allShards().map((n) => shard(env, n).seal()),
  );
  return answers.reduce(
    (sum, r) => ({
      deleted: sum.deleted + r.deleted,
      failed: sum.failed + r.failed,
    }),
    { deleted: 0, failed: 0 },
  );
}

/** Every shard's counts, for the maintainer. */
export async function assetStatus(
  env: Pick<Env, "AssetDomain">,
): Promise<Asset.Status[]> {
  const answers: unknown = await Promise.all(
    allShards().map((n) => shard(env, n).status()),
  );
  return answers as Asset.Status[];
}
