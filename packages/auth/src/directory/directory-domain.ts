/**
 * DirectoryDomain: one object for the service, named `directory`
 * (directory.ts). Called by RPC from this Worker alone: when the
 * maintainer registers or removes an issuer, when an assertion makes an
 * account, and when the maintainer looks one up or deletes it. It also
 * lists every promo code the maintainer made, and guards against
 * guessing them, per address (guard/). And it keeps the census's
 * totals (census/): bare numbers of accounts and usage, which each
 * person's object tells it as they change.
 */

import { DurableObject } from "cloudflare:workers";
import type * as Census from "../census/census.ts";
import { isCounts } from "../census/census.ts";
import * as CensusOps from "../census/census-ops.ts";
import * as CensusSql from "../census/census-sql.ts";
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
      ...CensusSql.migrations,
    ]);
    return sql;
  }

  // ---- The census (census/): bare totals, never whose. ----

  /** Adds what a person's object says changed of what it holds. */
  census(changed: readonly Census.Count[]): void {
    if (!isCounts(changed)) {
      throw new Error("not a census's changes");
    }
    const sql = this.#sql();
    this.ctx.storage.transactionSync(() => CensusSql.addCounts(sql, changed));
  }

  /** The totals, for the maintainer. Only reads. */
  peopleCensus(now = Date.now()): Census.PeopleCensus {
    return CensusOps.peopleCensus(this.#sql(), now);
  }

  /** Notes that a backfill reached every person's object. */
  censusBackfilled(at = Date.now()): number {
    CensusSql.upsertBackfilled(this.#sql(), "people", at);
    return at;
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
