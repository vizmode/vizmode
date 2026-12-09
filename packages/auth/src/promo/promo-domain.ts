/**
 * PromoDomain: one per promo code, named by the code as codeKey
 * normalizes it (promo.ts). It keeps the code's definition and every
 * use of it (promo-ops.ts). Called by RPC from this Worker alone: by a
 * person's object to reserve, commit or release a use, and by the
 * maintainer's routes. A code no one made has an object too, as any
 * guess names one; asked anything, it answers that there is no such
 * code and keeps nothing.
 *
 * A reserved use the person's object never decided, as when it failed
 * between reserving and committing, is asked about by this object's
 * alarm once its hold runs out: the person's object answers whether it
 * gave the use, and gives it back if it hadn't yet, so a use is never
 * held forever, and never given back once given.
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import { person } from "../person/person-client.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Promo from "./promo.ts";
import * as PromoOps from "./promo-ops.ts";
import * as PromoSql from "./promo-sql.ts";

/** How soon to try again when the person's object couldn't be asked. */
const RETRY_MS = 5 * 60 * 1000;

export class PromoDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    guardNetwork(env);
  }

  #sql(): SqlStorage {
    const sql = this.ctx.storage.sql;
    applyAspectMigrations(sql, PromoSql.migrations);
    return sql;
  }

  /** Storage, migrated, if a code was made here; otherwise nothing is touched. */
  #made(code: string): SqlStorage | undefined {
    const found = PromoSql.selectCode(this.ctx.storage.sql);
    return found?.code === code ? this.#sql() : undefined;
  }

  /** Makes the code, refusing one made before. */
  define(def: Promo.Def): Promo.Val | "exists" {
    return PromoOps.define(this.#sql(), def, Date.now());
  }

  /** The code and its uses counted, or null. Only reads. */
  summary(code: string): Promo.Summary | null {
    const sql = this.#made(code);
    return sql === undefined ? null : PromoOps.summary(sql);
  }

  /** Its uses, the newest first: for the maintainer. */
  uses(code: string, limit = 500): Promo.Use[] {
    const sql = this.#made(code);
    return sql === undefined
      ? []
      : PromoSql.selectUses(sql, Math.min(Math.max(1, limit), 2000));
  }

  /** Paused, resumed, a new end or a new count of uses. */
  change(c: Promo.Change): Promo.Summary | string {
    const sql = this.#made(c.code);
    return sql === undefined
      ? "no such code"
      : PromoOps.change(sql, c, Date.now());
  }

  /** A use reserved, or what the code gives, or why not (promo-ops.ts). */
  async reserve(ask: Promo.Ask): Promise<Promo.Answer> {
    const sql = this.#made(ask.code);
    if (sql === undefined) {
      return { ok: false, why: "unknown", at: null };
    }
    const answer = PromoOps.reserve(sql, ask, Date.now());
    if (answer.ok && answer.reserved) {
      await this.#alarmFor(sql);
    }
    return answer;
  }

  /**
   * Forgets who used the code, for a person deleting their account
   * (promo-ops.ts's forget): their uses lose their person and still
   * count in the code's total.
   */
  async forget(code: string, personId: string): Promise<number> {
    const sql = this.#made(code);
    if (sql === undefined) {
      return 0;
    }
    const forgotten = PromoOps.forget(sql, personId, Date.now());
    await this.#alarmFor(sql);
    return forgotten;
  }

  commit(code: string, useId: string): Promo.UseState | null {
    const sql = this.#made(code);
    return sql === undefined ? null : PromoOps.commit(sql, useId, Date.now());
  }

  release(code: string, useId: string): Promo.UseState | null {
    const sql = this.#made(code);
    return sql === undefined ? null : PromoOps.release(sql, useId, Date.now());
  }

  /**
   * Asks each person's object about the uses reserved for them whose
   * holds ran out, and decides each as it answers; one still undecided
   * (a checkout whose session hasn't ended in Stripe's eyes) is asked
   * about again in an hour.
   */
  override async alarm(): Promise<void> {
    const code = PromoSql.selectCode(this.ctx.storage.sql);
    if (code === undefined) {
      return;
    }
    const sql = this.#sql();
    const now = Date.now();
    for (const use of PromoSql.selectDue(sql, now)) {
      if (use.personId === "") {
        // Its person deleted their account: no one to ask.
        PromoOps.release(sql, use.useId, now);
        continue;
      }
      let outcome: "committed" | "released" | "pending";
      try {
        outcome = await person(this.env, {
          personId: use.personId,
        }).promoOutcome(use.personId, use.useId);
      } catch (err) {
        console.error("vizmode promo: a person's object wasn't reached", err);
        PromoSql.holdUse(sql, use.useId, now + RETRY_MS);
        continue;
      }
      if (outcome === "committed") {
        PromoOps.commit(sql, use.useId, Date.now());
      } else if (outcome === "released") {
        PromoOps.release(sql, use.useId, Date.now());
      } else {
        PromoSql.holdUse(sql, use.useId, now + PromoOps.ASK_AGAIN_MS);
      }
    }
    await this.#alarmFor(sql);
  }

  /** The alarm set for the next reserved use's hold, if there is one. */
  async #alarmFor(sql: SqlStorage): Promise<void> {
    const next = PromoSql.nextHold(sql);
    if (next === null) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > next) {
      await this.ctx.storage.setAlarm(next);
    }
  }
}
