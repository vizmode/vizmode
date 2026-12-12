/**
 * DirectoryDomain: one object for the service, named `directory`
 * (directory.ts). Called by RPC from this Worker alone: when the
 * maintainer registers or removes an issuer, when an assertion makes an
 * account, and when the maintainer looks one up or deletes it. It also
 * lists every promo code the maintainer made, and guards against
 * guessing them, per address (guard/). And it keeps the census's
 * totals (census/): bare numbers of accounts and usage, which each
 * person's object tells it as they change; and the billing audit's
 * log (audit/): every ledger entry each person's object tells it, by
 * the ledger's pseudonym, hash-chained, anchored daily and reconciled.
 */

import { DurableObject } from "cloudflare:workers";
import type * as Audit from "../audit/audit.ts";
import { isDay, isEntries, isLedger } from "../audit/audit.ts";
import * as AuditOps from "../audit/audit-ops.ts";
import * as AuditSql from "../audit/audit-sql.ts";
import { billingOf } from "../billing/billing.ts";
import { stripeApi } from "../billing/stripe.ts";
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
      ...AuditSql.migrations,
    ]);
    return sql;
  }

  // ---- The billing audit (audit/): ledgers by pseudonym, never whose. ----

  /** What a ledger's object tells of its entries, appended to the log. */
  auditRecord(ledger: string, entries: Audit.Entry[]): Audit.Recorded {
    if (!isLedger(ledger) || !isEntries(entries)) {
      throw new Error("not a ledger's entries");
    }
    const sql = this.#sql();
    return this.ctx.storage.transactionSync(() =>
      AuditOps.record(sql, ledger, entries, Date.now()),
    );
  }

  /** A ledger closed, as its account is deleted. */
  auditClose(ledger: string): boolean {
    if (!isLedger(ledger)) {
      throw new Error("not a ledger");
    }
    const sql = this.#sql();
    return this.ctx.storage.transactionSync(() =>
      AuditOps.close(sql, ledger, Date.now()),
    );
  }

  /** The last entry the log holds of a ledger. Only reads. */
  auditLedgerHead(ledger: string): { seq: number; hash: string } | null {
    if (!isLedger(ledger)) {
      throw new Error("not a ledger");
    }
    return AuditSql.selectLedgerHead(this.#sql(), ledger) ?? null;
  }

  /**
   * The daily run (vizmode-mcp's schedule, or `review audit run`):
   * today's anchor and the reconciliation of the day two days back.
   */
  async auditDaily(voice: Audit.VoiceBilled | null): Promise<Audit.Run[]> {
    const config = billingOf(this.env);
    return AuditOps.daily(
      this.#sql(),
      this.env.AUDIT_ANCHORS,
      config === null ? null : stripeApi(config.secretKey),
      voice !== null && isDay(voice.day) ? voice : null,
      Date.now(),
    );
  }

  /** What `review audit` shows. */
  auditReport(): Promise<Audit.Report> {
    return AuditOps.report(this.#sql(), this.env.AUDIT_ANCHORS, Date.now());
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
