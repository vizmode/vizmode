/**
 * Who holds each asset: the registry that lets a story be deleted
 * without taking an asset another story plays.
 *
 * R2 keeps narration audio and pictures by content (media-r2.ts), one
 * copy for every story that says the same words or shows the same
 * picture, a fork and its original among them. So an asset is no one
 * story's, and deleting a story may delete an asset only when no other
 * story holds it. The registry knows which stories hold which keys,
 * as AssetDomains, each the registry of one shard of the keys.
 *
 * What makes it exact:
 *
 * - **A story holds a key before it relies on it.** It asks its shard
 *   to hold a key before it stores the asset, before it reads one it
 *   may come to name (speech already made for the same words, a picture
 *   already stored), and before it saves a record naming one, such as a
 *   fork's (media-ops.ts). So no story names a key its shard does not
 *   know it holds.
 * - **A key is deleted only by its shard, and only when no story holds
 *   it.** A shard is one Durable Object, so its checks and writes are
 *   one at a time; while a key is being looked at or deleted, a hold on
 *   it waits (asset-ops.ts), so a story can't come to hold a key the
 *   moment after the shard decided no one did.
 * - **What the registry can't know, it keeps.** Assets stored before
 *   the registry existed may be held by stories made before it, which
 *   never said so. A key first held while R2 already has it is marked
 *   `legacy` and never deleted, until the maintainer's backfill has
 *   every story made before say what it holds, and seals the registry
 *   (review-api.ts); after the seal, every holder is known.
 *
 * Narration's timing is kept beside its audio, as `<key>.json`, read
 * and written with it; the registry treats the two as one asset under
 * the audio's key (baseKey), and deletes both.
 */

import type { Env } from "../cloudflare.ts";

/** How many shards the keys are spread over. Never changed once set. */
export const SHARDS = 16;

/** The registry's key for an asset key: its timing's is its audio's. */
export function baseKey(key: string): string {
  return key.endsWith(".json") ? key.slice(0, -".json".length) : key;
}

/** The objects one registry key stands for: the asset, and its timing. */
export function objectsOf(base: string): string[] {
  return [base, `${base}.json`];
}

/** The shard a registry key belongs to, by FNV-1a of its text. */
export function shardOf(base: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < base.length; i++) {
    h ^= base.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % SHARDS;
}

/** A shard's Durable Object name. */
export function shardName(shard: number): string {
  return `asset-${shard}`;
}

/** A key as its shard keeps it. */
interface AssetKeyVal {
  readonly key: string;
  /**
   * Stored before the registry knew of it, while the registry was not
   * yet sealed: a story made before may hold it unannounced, so it is
   * never deleted until the seal.
   */
  readonly legacy: boolean;
  /**
   * No story held it, and its objects were being deleted. A deletion
   * that failed, or was cut off, leaves this, and the shard's alarm
   * tries again; a story that holds the key again keeps it instead.
   */
  readonly condemned: boolean;
}

interface AssetKeyRow {
  readonly key: string;
  readonly legacy: number;
  readonly condemned: number;
}

function fromKeyRow(row: AssetKeyRow): AssetKeyVal {
  return {
    key: row.key,
    legacy: row.legacy !== 0,
    condemned: row.condemned !== 0,
  };
}

/** What a release did with the keys a story held. */
interface Released {
  /** Keys the story held, now held no longer. */
  readonly released: number;
  /** Of those, deleted with their objects: no story holds them. */
  readonly deleted: number;
  /** Kept: another story holds them, or they are legacy. */
  readonly kept: number;
  /** Whose objects R2 failed to delete; the alarm tries again. */
  readonly failed: number;
}

/** What a shard holds, for the maintainer. */
interface Status {
  readonly keys: number;
  readonly legacy: number;
  readonly condemned: number;
  /** Rows of (key, story). */
  readonly holds: number;
  /** When the shard was sealed, or null. */
  readonly sealedAt: string | null;
}

interface AssetContext {
  readonly env: Env;
  readonly state: DurableObjectState;
  readonly storage: DurableObjectStorage;
  readonly sql: SqlStorage;
  /**
   * The keys being classified or deleted now, each with its work: a
   * hold on one waits until it is done. In memory, as only this object
   * runs work on its keys; the work's durable traces (a key's row, its
   * `condemned` mark) say what an object woken anew must finish.
   */
  readonly busy: Map<string, Promise<unknown>>;
}

export type {
  AssetKeyVal as KeyVal,
  AssetKeyRow as KeyRow,
  AssetContext as Context,
  Released,
  Status,
};
export { fromKeyRow };
