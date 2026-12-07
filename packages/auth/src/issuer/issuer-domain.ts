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
   * An assertion, verified, spent once: refused if its issuer needs a
   * registration and has none, if the registration names a tenant the
   * assertion does not carry, or if its jti was spent before. Checked
   * in that order, and the jti is spent only by an assertion that
   * passes the rest.
   */
  async spend(s: Spend): Promise<Issuer.Admission> {
    // Digested before anything is read, so that what follows runs
    // without a pause another request could slip into.
    const jtiHash = await digest(`${s.issuer}\u0000${s.jti}`);
    const sql = this.#sql();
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
