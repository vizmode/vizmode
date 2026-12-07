/**
 * AssetDomain: one shard of the asset registry (asset.ts), by name
 * (shardName). Its methods are called by RPC from this Worker's
 * StoryDomains, which hold and release their keys, and from the
 * maintainer's routes (review-api.ts), never from the network.
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Asset from "./asset.ts";
import * as AssetOps from "./asset-ops.ts";
import * as AssetSql from "./asset-sql.ts";

export class AssetDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Asset.Context | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
  }

  /** Holds the keys, each of this shard, for the story. */
  async hold(storyId: string, keys: readonly string[]): Promise<void> {
    await AssetOps.hold({ context: contextOf(this) }, storyId, keys);
  }

  /** Releases the story's keys here (all, or those given). */
  release(storyId: string, keys?: readonly string[]): Promise<Asset.Released> {
    return AssetOps.release({ context: contextOf(this) }, storyId, keys);
  }

  seal(): Promise<{ readonly deleted: number; readonly failed: number }> {
    return AssetOps.seal({ context: contextOf(this) });
  }

  status(): Asset.Status {
    return AssetOps.status({ context: contextOf(this) });
  }

  /** Deletions R2 failed, tried again. */
  override async alarm(): Promise<void> {
    await AssetOps.retry({ context: contextOf(this) });
  }
}

/** The context, made on first use: a shard has no row of its own. */
function contextOf(domain: AssetDomain): Asset.Context {
  if (domain.context === undefined) {
    applyAspectMigrations(domain.ctx.storage.sql, AssetSql.migrations);
    domain.context = {
      env: domain.env,
      state: domain.ctx,
      storage: domain.ctx.storage,
      sql: domain.ctx.storage.sql,
      busy: new Map(),
    };
  }
  return domain.context;
}
