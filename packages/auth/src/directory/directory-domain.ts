/**
 * DirectoryDomain: one object for the service, named `directory`
 * (directory.ts). Called by RPC from this Worker alone: when the
 * maintainer registers or removes an issuer, when an assertion makes an
 * account, and when the maintainer looks one up or deletes it.
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import type * as Issuer from "../issuer/issuer.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Directory from "./directory.ts";
import * as DirectorySql from "./directory-sql.ts";

export class DirectoryDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    guardNetwork(env);
  }

  #sql(): SqlStorage {
    const sql = this.ctx.storage.sql;
    applyAspectMigrations(sql, DirectorySql.migrations);
    return sql;
  }

  listings(): Issuer.Val[] {
    return DirectorySql.selectListings(this.#sql());
  }

  list(val: Issuer.Val): void {
    DirectorySql.upsertListing(this.#sql(), val);
  }

  unlist(ref: Issuer.Ref): boolean {
    return DirectorySql.deleteListing(this.#sql(), ref);
  }

  recordMember(member: Directory.Member): void {
    DirectorySql.insertMember(this.#sql(), member);
  }

  members(emailHash: string): Directory.Member[] {
    return DirectorySql.selectMembers(this.#sql(), emailHash);
  }

  /** An issuer's members, a page of `limit` after the person id `after`. */
  membersOf(issuer: string, after = "", limit = 200): Directory.Member[] {
    return DirectorySql.selectMembersOfIssuer(
      this.#sql(),
      issuer,
      after,
      Math.min(Math.max(limit, 1), 500),
    );
  }

  /** Every issuer's members, a page of `limit` after the person id `after`. */
  allMembers(after = "", limit = 200): Directory.Member[] {
    return DirectorySql.selectAllMembers(
      this.#sql(),
      after,
      Math.min(Math.max(limit, 1), 500),
    );
  }

  forgetMember(personId: string): boolean {
    return DirectorySql.deleteMember(this.#sql(), personId);
  }
}
