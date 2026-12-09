/**
 * DirectoryDomain: one object for the service, named `directory`
 * (directory.ts). Called by RPC from this Worker alone: when the
 * maintainer registers or removes an issuer, when an assertion makes an
 * account, and when the maintainer looks one up or deletes it. It also
 * lists every promo code the maintainer made, and guards against
 * guessing them, per address (guard/).
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import * as GuardSql from "../guard/guard-sql.ts";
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
    applyAspectMigrations(sql, [
      ...DirectorySql.migrations,
      ...GuardSql.migrations,
    ]);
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

  /** Every promo code the maintainer made, oldest first (promo/). */
  promoCodes(): string[] {
    return DirectorySql.selectPromoCodes(this.#sql());
  }

  listPromoCode(code: string, at: number): void {
    DirectorySql.insertPromoCode(this.#sql(), code, at);
  }

  /** A promo code tried from an address, by its digest (guard/guard.ts). */
  takePromoAttempt(addressHash: string): boolean {
    return GuardSql.takeAttempt(this.#sql(), addressHash, Date.now());
  }

  /** The try named a real code: given back. */
  givePromoAttempt(addressHash: string): void {
    GuardSql.giveAttempt(this.#sql(), addressHash, Date.now());
  }
}
