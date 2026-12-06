/**
 * PersonDomain: one per person. It keeps who they are and their
 * signed-in browsers. Its methods are called by RPC from this Worker
 * alone, never from the network; each that acts on a session is given
 * the secret that proves it, so a caller learns nothing it did not
 * already hold.
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import * as SessionOps from "../session/session-ops.ts";
import type * as Session from "../session/session.ts";
import { personOf } from "../session/session.ts";
import * as SessionSql from "../session/session-sql.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Person from "./person.ts";
import * as PersonSql from "./person-sql.ts";

export class PersonDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Person.Context | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
  }

  /**
   * The person has signed in through their provider: record them as it
   * describes them, and issue a session for the browser, on `audience`.
   */
  async signIn(def: Person.Def, audience: string): Promise<Session.Issued> {
    applyAspectMigrations(this.ctx.storage.sql, migrations());
    const had = initPersonDomain(this);
    if (had !== undefined && had.entity.personId !== def.personId) {
      throw new Error("a person's object holds someone else");
    }
    const context = initPersonContext(
      this,
      PersonSql.upsert(this.ctx.storage.sql, def),
    );
    return SessionOps.issue({ context }, audience);
  }

  /** Who a session's cookie belongs to, if it is live on `audience`. */
  async recognize(token: string, audience: string): Promise<Person.Val | null> {
    const context = this.#own(token);
    if (context === undefined) {
      return null;
    }
    const session = await SessionOps.recognize({ context }, token, audience);
    return session === undefined ? null : context.entity;
  }

  async endSession(token: string): Promise<void> {
    const context = this.#own(token);
    if (context !== undefined) {
      await SessionOps.end({ context }, token);
    }
  }

  /**
   * A code handing sign-in to `audience`, for a browser signed in here
   * with `token`; null if that session is not live.
   */
  async handoff(
    token: string,
    audience: string,
    issuer: string,
    challenge: string,
  ): Promise<string | null> {
    const context = this.#own(token);
    if (
      context === undefined ||
      (await SessionOps.recognize({ context }, token, issuer)) === undefined
    ) {
      return null;
    }
    return SessionOps.handoff({ context }, audience, challenge);
  }

  async redeem(
    code: string,
    verifier: string,
    audience: string,
  ): Promise<Session.Issued | null> {
    const context = this.#own(code);
    if (context === undefined) {
      return null;
    }
    return (
      (await SessionOps.redeem({ context }, code, verifier, audience)) ?? null
    );
  }

  /** This person's context, if the token or code is theirs by its prefix. */
  #own(token: string): Person.Context | undefined {
    const context = initPersonDomain(this);
    return context !== undefined && personOf(token) === context.entity.personId
      ? context
      : undefined;
  }
}

function migrations() {
  return [...PersonSql.migrations, ...SessionSql.migrations];
}

function initPersonDomain(domain: PersonDomain): Person.Context | undefined {
  if (domain.context !== undefined) {
    return domain.context;
  }
  const entity = PersonSql.select(domain.ctx.storage.sql);
  return entity === undefined ? undefined : initPersonContext(domain, entity);
}

function initPersonContext(
  domain: PersonDomain,
  entity: Person.Val,
): Person.Context {
  applyAspectMigrations(domain.ctx.storage.sql, migrations());
  domain.context = {
    env: domain.env,
    state: domain.ctx,
    storage: domain.ctx.storage,
    sql: domain.ctx.storage.sql,
    entity,
  };
  return domain.context;
}
