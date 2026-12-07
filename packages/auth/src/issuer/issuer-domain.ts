/**
 * IssuerDomain: one per issuer of identity assertions, named by its
 * URL. It keeps the issuer's registration by the maintainer, if any
 * (issuer/), the assertions already exchanged (replay/), and the bucket
 * on the accounts its assertions make (member/). Called by RPC from
 * this Worker alone: the token endpoint, once per assertion, and the
 * maintainer's routes. It answers one request at a time, so what it
 * says of a jti or of the bucket is exact.
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import * as MemberSql from "../member/member-sql.ts";
import * as ReplaySql from "../replay/replay-sql.ts";
import { digest } from "../util/crypto.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Issuer from "./issuer.ts";
import { PROOF_TTL_MS } from "./issuer.ts";
import * as IssuerSql from "./issuer-sql.ts";

/** What the token endpoint asks of an assertion's issuer, once it verified. */
export interface Spend {
  readonly issuer: string;
  readonly jti: string;
  /** The assertion's exp, in seconds. */
  readonly exp: number;
  /** Its aud_tenant claim, as sent, if any. */
  readonly tenant: unknown;
  /** Whether a registration is needed: for any issuer but Claude's. */
  readonly registered: boolean;
}

/**
 * How long past its exp a jti is kept: the clock skew an assertion is
 * accepted with (ema/ema-ops.ts), and a margin for this object's clock.
 */
const KEPT_PAST_EXP_MS = 2 * 60 * 1000;

export class IssuerDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    guardNetwork(env);
  }

  #sql(): SqlStorage {
    const sql = this.ctx.storage.sql;
    applyAspectMigrations(sql, [
      ...IssuerSql.migrations,
      ...ReplaySql.migrations,
      ...MemberSql.migrations,
    ]);
    return sql;
  }

  /**
   * The issuer's registration, if any. Only reads: asked of an issuer
   * no one registered, as any assertion's unverified `iss` can make it
   * be, it leaves nothing behind.
   */
  registration(issuer: string): Issuer.Val | null {
    const found = IssuerSql.select(this.ctx.storage.sql) ?? null;
    return found?.issuer === issuer ? found : null;
  }

  register(def: Issuer.Def): Issuer.Val {
    const sql = this.#sql();
    const had = IssuerSql.select(sql);
    if (had !== undefined && had.issuer !== def.issuer) {
      throw new Error("an issuer's object holds another issuer");
    }
    return IssuerSql.upsert(sql, def, Date.now());
  }

  unregister(issuer: string): boolean {
    const sql = this.#sql();
    return IssuerSql.select(sql)?.issuer === issuer && IssuerSql.remove(sql);
  }

  /**
   * What the maintainer has done about the issuer: blocked it, or given
   * a code to prove its administration by. Null if nothing. Only reads.
   */
  standing(issuer: string): Issuer.Standing | null {
    const found = IssuerSql.selectStanding(this.ctx.storage.sql) ?? null;
    return found?.issuer === issuer ? found : null;
  }

  /** Whether the issuer's assertions, and its members' links, are refused. */
  isBlocked(issuer: string): boolean {
    return (this.standing(issuer)?.blockedAt ?? null) !== null;
  }

  /** Blocks the issuer, or with `blocked` false, trusts it again. */
  block(issuer: string, blocked: boolean): Issuer.Standing {
    this.#claim(issuer);
    return IssuerSql.upsertStanding(this.#sql(), issuer, (was) => ({
      ...was,
      blockedAt: blocked ? (was.blockedAt ?? Date.now()) : null,
    }));
  }

  /**
   * A new code for whoever asks to administer the organization's
   * connection to prove it by (issuer.ts's Standing), replacing any
   * code given before and any proof made with one.
   */
  beginProof(issuer: string, contact: string): Issuer.Standing {
    this.#claim(issuer);
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    const code = `vizmode-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    return IssuerSql.upsertStanding(this.#sql(), issuer, (was) => ({
      ...was,
      proofCode: code,
      proofContact: contact,
      proofIssuedAt: Date.now(),
      provenAt: null,
    }));
  }

  /** Refuses to act for an issuer other than the one this object holds. */
  #claim(issuer: string): void {
    const sql = this.#sql();
    const registered = IssuerSql.select(sql)?.issuer;
    const standing = IssuerSql.selectStanding(sql)?.issuer;
    if (
      (registered !== undefined && registered !== issuer) ||
      (standing !== undefined && standing !== issuer)
    ) {
      throw new Error("an issuer's object holds another issuer");
    }
  }

  /**
   * An assertion, verified, spent once: refused if the maintainer
   * blocked its issuer, if its issuer needs a registration and has
   * none, if the registration names a tenant the assertion does not
   * carry, or if its jti was spent before. Checked in that order, and
   * the jti is spent only by an assertion that passes the rest. An
   * assertion carrying an outstanding proof code as its `aud_tenant`
   * proves its organization's admin, whatever follows.
   */
  async spend(s: Spend): Promise<Issuer.Admission> {
    // Digested before anything is read, so that what follows runs
    // without a pause another request could slip into.
    const jtiHash = await digest(`${s.issuer}\u0000${s.jti}`);
    const sql = this.#sql();
    const standing = IssuerSql.selectStanding(sql);
    const stood = standing?.issuer === s.issuer ? standing : undefined;
    if (stood?.blockedAt != null) {
      return { ok: false, reason: "blocked" };
    }
    if (
      stood?.proofCode != null &&
      stood.provenAt === null &&
      typeof s.tenant === "string" &&
      s.tenant === stood.proofCode &&
      Date.now() - (stood.proofIssuedAt ?? 0) <= PROOF_TTL_MS
    ) {
      IssuerSql.upsertStanding(sql, s.issuer, (was) => ({
        ...was,
        provenAt: Date.now(),
      }));
      console.log(
        `vizmode-auth: the admin of ${s.issuer} proved it with their code`,
      );
    }
    const registration = IssuerSql.select(sql);
    const own = registration?.issuer === s.issuer ? registration : undefined;
    if (s.registered && own === undefined) {
      return { ok: false, reason: "unregistered" };
    }
    if (own?.tenant != null && s.tenant !== own.tenant) {
      return { ok: false, reason: "tenant" };
    }
    const now = Date.now();
    const kept = Math.max(s.exp * 1000, now) + KEPT_PAST_EXP_MS;
    return ReplaySql.spend(sql, jtiHash, kept, now)
      ? { ok: true }
      : { ok: false, reason: "replayed" };
  }

  /** One more account made by this issuer's assertions, if its bucket allows. */
  admitAccount(): Issuer.AccountAdmission {
    return MemberSql.admitAccount(this.#sql(), Date.now());
  }
}
