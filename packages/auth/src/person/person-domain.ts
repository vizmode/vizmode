/**
 * PersonDomain: one per person. It keeps who they are and their
 * signed-in browsers, what they use of VizMode's costly work and the
 * limits on it (usage/), their plan (plan/), and what Stripe's
 * webhooks said of their billing (billing/). Its methods are called by
 * RPC from this Worker alone, never from the network; each that acts
 * on a session is given the secret that proves it, so a caller learns
 * nothing it did not already hold.
 */

import { DurableObject } from "cloudflare:workers";
import type { StripeEventSummary } from "../billing/billing.ts";
import { billingOf } from "../billing/billing.ts";
import * as BillingOps from "../billing/billing-ops.ts";
import * as BillingSql from "../billing/billing-sql.ts";
import { stripeApi } from "../billing/stripe.ts";
import type { Env } from "../cloudflare.ts";
import type * as Plan from "../plan/plan.ts";
import { allowancesOf } from "../plan/plan.ts";
import * as PlanSql from "../plan/plan-sql.ts";
import * as SessionOps from "../session/session-ops.ts";
import type * as Session from "../session/session.ts";
import { personOf } from "../session/session.ts";
import * as SessionSql from "../session/session-sql.ts";
import type { Admission, UsageReport, Work } from "../usage/usage.ts";
import * as UsageOps from "../usage/usage-ops.ts";
import * as UsageSql from "../usage/usage-sql.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Person from "./person.ts";
import { ASSERTED, isWork } from "./person.ts";
import { deletedAt, retentionOf } from "./person-ops.ts";
import * as PersonSql from "./person-sql.ts";

/** How long after a retention deletion that did not finish it is tried again. */
const RETENTION_RETRY_MS = 60 * 60 * 1000;

/** A sign-in link asked for, as PersonDomain answers. */
export type SiteLinkAnswer =
  | { readonly kind: "personal" }
  | { readonly kind: "link"; readonly code: string; readonly expiresAt: number }
  | { readonly kind: "refused"; readonly reason: "unvouched" | "busy" };

/** A sign-in link, read for the page that asks before spending it. */
export type SiteLinkView =
  | {
      readonly state: "ready";
      readonly person: Person.Val;
      readonly destination: string;
      readonly sessionEndsAt: number;
    }
  | { readonly state: "used" | "expired" | "unknown" };

/** A live session and its person, as the site asks of its cookie. */
export interface Visit {
  readonly person: Person.Val;
  readonly expiresAt: number;
}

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

  /**
   * A member of an organization, vouched for by an identity assertion
   * its issuer signed (ema/): recorded as the assertion describes them
   * now, with no session, since no browser signed in. Someone not here
   * yet is made only with `create`, once the issuer's bucket allowed a
   * new account; otherwise null.
   */
  async assert(def: Person.Def, create: boolean): Promise<Person.Val | null> {
    if (!ASSERTED.has(def.provider)) {
      throw new Error("not an assertion's provider");
    }
    applyAspectMigrations(this.ctx.storage.sql, migrations());
    const had = initPersonDomain(this);
    if (had !== undefined && had.entity.personId !== def.personId) {
      throw new Error("a person's object holds someone else");
    }
    if (had === undefined && !create) {
      return null;
    }
    const before = had?.entity.assertedSubject ?? null;
    const now = initPersonContext(
      this,
      PersonSql.upsert(this.ctx.storage.sql, def),
    ).entity;
    // Counted, to learn whether a Claude account's `sub` is stable for
    // one address (PLAN.md, "Checks that would change this"); nothing
    // of either is logged.
    if (
      before !== null &&
      now.assertedSubject !== null &&
      now.assertedSubject !== before
    ) {
      console.log(
        `vizmode-auth: a Claude member's sub changed for the same address (${def.provider})`,
      );
    }
    // The account is deleted once it goes unused this long; each
    // assertion pushes that back (alarm).
    await this.ctx.storage.setAlarm(now.signedInAt + retentionOf(this.env));
    return now;
  }

  /**
   * A work account's retention: deleted, with its stories and their
   * links, once no assertion has vouched for it in 180 days, through
   * vizmode-mcp (MemberRpc), which deletes the stories and then asks
   * for the sign-in, as `review member delete` does. An assertion since
   * the alarm was set moved it on; a deletion that did not finish is
   * tried again in an hour. No one else's object has an alarm.
   */
  override async alarm(): Promise<void> {
    const entity = initPersonDomain(this)?.entity;
    const due =
      entity === undefined ? null : deletedAt(entity, retentionOf(this.env));
    if (entity === undefined || due === null) {
      return;
    }
    if (due > Date.now()) {
      await this.ctx.storage.setAlarm(due);
      return;
    }
    console.log(
      "vizmode-auth: deleting a work account unused for its retention",
    );
    let deleted = false;
    try {
      deleted = (await this.env.MEMBERS?.expire(entity.personId)) === true;
    } catch (error) {
      console.error("vizmode-auth: a work account's deletion failed", error);
    }
    // Deleted, the object is empty, and nothing more is written to it.
    if (!deleted && initPersonDomain(this) !== undefined) {
      await this.ctx.storage.setAlarm(Date.now() + RETENTION_RETRY_MS);
    }
  }

  /**
   * Sets a work account's retention alarm if it has none, for accounts
   * made before retention existed: true if one was set.
   */
  async keep(personId: string): Promise<boolean> {
    const entity = initPersonDomain(this)?.entity;
    if (entity?.personId !== personId || !isWork(entity)) {
      return false;
    }
    if ((await this.ctx.storage.getAlarm()) !== null) {
      return false;
    }
    await this.ctx.storage.setAlarm(entity.signedInAt + retentionOf(this.env));
    return true;
  }

  /**
   * A sign-in link for a work account's view to open the site's
   * `destination` with (session-ops.ts): "personal" for anyone else,
   * whose view opens the page itself, and for no one.
   */
  async siteLink(
    personId: string,
    destination: string,
  ): Promise<SiteLinkAnswer> {
    const context = initPersonDomain(this);
    if (context?.entity.personId !== personId || !isWork(context.entity)) {
      return { kind: "personal" };
    }
    const now = Date.now();
    const minted = await SessionOps.mintSiteLink(
      { context },
      destination,
      context.entity.signedInAt,
      now,
    );
    return minted.ok
      ? { kind: "link", code: minted.code, expiresAt: minted.expiresAt }
      : { kind: "refused", reason: minted.reason };
  }

  /** A sign-in link of this person's, read without spending it. */
  async siteLinkView(code: string): Promise<SiteLinkView> {
    const context = this.#own(code);
    if (context === undefined || !isWork(context.entity)) {
      return { state: "unknown" };
    }
    const read = await SessionOps.siteLinkOf({ context }, code, Date.now());
    return read.state === "ready"
      ? { ...read, person: context.entity }
      : { state: read.state };
  }

  /**
   * Spends a sign-in link of this person's: a session on `audience`,
   * the issuer's, for the browser that presented it (session-ops.ts).
   */
  async redeemSiteLink(
    code: string,
    audience: string,
  ): Promise<SessionOps.Redeemed> {
    const context = this.#own(code);
    if (context === undefined || !isWork(context.entity)) {
      return { ok: false, reason: "unknown" };
    }
    return SessionOps.redeemSiteLink({ context }, code, audience, Date.now());
  }

  /** Ends every session of the person's, as blocking their issuer does. */
  endSessions(personId: string): number {
    const context = initPersonDomain(this);
    return context?.entity.personId === personId
      ? SessionOps.endAll({ context })
      : 0;
  }

  /**
   * A work account's facts for its organization's proven admin: when
   * it was made and last vouched for, and its email. Null for anyone
   * else. Only reads.
   */
  member(personId: string): Person.Val | null {
    const entity = initPersonDomain(this)?.entity;
    return entity?.personId === personId && isWork(entity) ? entity : null;
  }

  /** Whether anyone is here: false once their account was deleted. Only reads. */
  exists(): boolean {
    return initPersonDomain(this) !== undefined;
  }

  /** Whether `personId` is here, and an assertion made them. */
  isAsserted(personId: string): boolean {
    const entity = initPersonDomain(this)?.entity;
    return entity?.personId === personId && ASSERTED.has(entity.provider);
  }

  /**
   * Deletes a person an assertion made, at the maintainer's hand, when
   * they ask by email, since they never signed in to a browser and so
   * cannot reach the Account page: as close does, without a session.
   * False, deleting nothing, for anyone else, or no one.
   */
  async erase(personId: string): Promise<boolean> {
    if (!this.isAsserted(personId)) {
      return false;
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.context = undefined;
    return true;
  }

  /** Who a session's cookie belongs to, if it is live on `audience`. */
  async recognize(token: string, audience: string): Promise<Person.Val | null> {
    return (await this.visit(token, audience))?.person ?? null;
  }

  /** A live session on `audience` and whose it is, with when it ends. */
  async visit(token: string, audience: string): Promise<Visit | null> {
    const context = this.#own(token);
    if (context === undefined) {
      return null;
    }
    const session = await SessionOps.recognize({ context }, token, audience);
    return session === undefined
      ? null
      : { person: context.entity, expiresAt: session.expiresAt };
  }

  /**
   * Deletes the person: who they are, every signed-in browser of theirs
   * on every origin, and every handoff code, so the object is as if they
   * had never signed in. Only for a token of a session live on
   * `audience`, the issuer's, so only the person, signed in, deletes
   * themselves; false, deleting nothing, for any other. Their clients'
   * grants are the authorization server's, revoked by the caller first
   * (account/account-close.ts).
   */
  async close(token: string, audience: string): Promise<boolean> {
    const context = this.#own(token);
    if (
      context === undefined ||
      (await SessionOps.recognize({ context }, token, audience)) === undefined
    ) {
      return false;
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.context = undefined;
    return true;
  }

  /** Whether the token is a session live on `audience`. */
  async live(token: string, audience: string): Promise<boolean> {
    const context = this.#own(token);
    return (
      context !== undefined &&
      (await SessionOps.recognize({ context }, token, audience)) !== undefined
    );
  }

  /**
   * Whether a grant made for `personId` still stands: they are here,
   * and as the account made at `since`, not one made again by signing
   * in after that one was deleted. A grant that carries no `since`,
   * made before grants did, stands while they are here. It only reads,
   * so asking of someone who is not here leaves nothing behind.
   */
  grantStands(personId: string, since: number | undefined): boolean {
    const entity = initPersonDomain(this)?.entity;
    return (
      entity?.personId === personId &&
      (since === undefined || entity.createdAt === since)
    );
  }

  async endSession(token: string): Promise<void> {
    const context = this.#own(token);
    if (context !== undefined) {
      await SessionOps.end({ context }, token);
    }
  }

  /**
   * A code handing sign-in to `audience`, for a browser signed in here
   * with `token`; null if that session is not live, and always for a
   * work account, whose sessions are the site's alone.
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
      isWork(context.entity) ||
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

  /**
   * How much of some costly work may be done now, asked once before
   * it (usage-ops.ts): exact, since this object answers one request at
   * a time.
   */
  admitWork(personId: string, work: Work): Admission {
    return UsageOps.admit({ context: this.#usage(personId) }, work, Date.now());
  }

  /**
   * Counts what a story reports it did, each entry once; answers the
   * number of the last entry applied.
   */
  reportUsage(personId: string, report: UsageReport): number {
    return UsageOps.report(
      { context: this.#usage(personId) },
      report,
      Date.now(),
    );
  }

  /** The person's plan and this month's usage. */
  planOf(personId: string): Plan.View {
    const usage = this.#usage(personId);
    return BillingOps.view(
      { context: this.#billing(personId) },
      UsageOps.monthUsage({ context: usage }, Date.now()),
      usage.billing,
      (billingOf(this.env)?.prices.year ?? null) !== null,
    );
  }

  /** A Stripe Checkout page for the paid plan, limited like costly work. */
  async checkout(
    personId: string,
    interval: "month" | "year",
  ): Promise<BillingOps.BillingLink> {
    const config = billingOf(this.env);
    if (config === null) {
      return { ok: false, reason: BillingOps.BILLING_OFF };
    }
    // No paid plan for a work account: its member could lose the
    // account a card pays for, and its portal, the day they leave.
    const who = initPersonDomain(this)?.entity;
    if (who !== undefined && isWork(who)) {
      return { ok: false, reason: "Work accounts have no paid plan." };
    }
    const limited = this.#limitCheckout(personId);
    if (limited !== undefined) {
      return limited;
    }
    return BillingOps.checkout(
      { context: this.#billing(personId) },
      stripeApi(config.secretKey),
      config,
      interval === "year" ? "year" : "month",
      BillingOps.returnsOf(this.env.VIZMODE_SITE_ORIGIN),
      () => Date.now(),
    );
  }

  /** Stripe's customer portal for the person, limited as checkout is. */
  async portal(personId: string): Promise<BillingOps.BillingLink> {
    const config = billingOf(this.env);
    if (config === null) {
      return { ok: false, reason: BillingOps.BILLING_OFF };
    }
    const limited = this.#limitCheckout(personId);
    if (limited !== undefined) {
      return limited;
    }
    return BillingOps.portal(
      { context: this.#billing(personId) },
      stripeApi(config.secretKey),
      BillingOps.returnsOf(this.env.VIZMODE_SITE_ORIGIN),
    );
  }

  /** A Stripe event whose signature verified, applied once (billing-ops.ts). */
  applyStripeEvent(
    personId: string,
    event: StripeEventSummary,
  ): BillingOps.Applied {
    // Read before anything is written: an event for someone who never
    // signed in, or whose account is gone, leaves no storage behind.
    if (initPersonDomain(this) === undefined) {
      return "unknown person";
    }
    return BillingOps.applyEvent(
      { context: this.#billing(personId) },
      event,
      Date.now(),
    );
  }

  /**
   * Cancels the person's subscription and forgets their Stripe
   * customer, as deleting their account must first (billing-ops.ts).
   */
  async forgetBilling(personId: string): Promise<{ customer: boolean }> {
    const config = billingOf(this.env);
    return BillingOps.forget(
      { context: this.#billing(personId) },
      config === null ? null : stripeApi(config.secretKey),
      () => Date.now(),
    );
  }

  /** The maintainer's grant of the paid plan, or its end. */
  grantPlan(
    personId: string,
    grant: Plan.Grant,
    note: string | null,
  ): Plan.View {
    BillingOps.grant(
      { context: this.#billing(personId) },
      grant,
      note,
      Date.now(),
    );
    return this.planOf(personId);
  }

  /** Refuses another checkout or portal past its limit, as a reason. */
  #limitCheckout(personId: string): BillingOps.BillingLink | undefined {
    const admitted = UsageOps.admit(
      { context: this.#usage(personId) },
      { kind: "checkout", amount: 1 },
      Date.now(),
    );
    return admitted.refusal === null
      ? undefined
      : {
          ok: false,
          reason: "Too many tries just now. Try again in a few minutes.",
        };
  }

  /**
   * The person's ledger, for usage, plan and billing, which exist for
   * an id whether or not anyone signed in by it yet. The id must be the
   * one this object holds: the signed-in person's, or the one its plan
   * was first kept for.
   */
  #ledger(personId: string): Person.Val | undefined {
    if (typeof personId !== "string" || !/^[0-9a-f]{32}$/.test(personId)) {
      throw new Error("not a person id");
    }
    const sql = this.ctx.storage.sql;
    applyAspectMigrations(sql, migrations());
    const person = initPersonDomain(this)?.entity;
    const held = person?.personId ?? PlanSql.selectAny(sql)?.personId;
    if (held !== undefined && held !== personId) {
      throw new Error("a person's object holds someone else");
    }
    return person;
  }

  #usage(personId: string): UsageOps.UsageContext {
    this.#ledger(personId);
    return {
      sql: this.ctx.storage.sql,
      personId,
      allowances: allowancesOf(this.env),
      billing: billingOf(this.env) !== null,
    };
  }

  #billing(personId: string): BillingOps.BillingContext {
    const person = this.#ledger(personId);
    return { sql: this.ctx.storage.sql, personId, person };
  }
}

function migrations() {
  return [
    ...PersonSql.migrations,
    ...SessionSql.migrations,
    ...UsageSql.migrations,
    ...PlanSql.migrations,
    ...BillingSql.migrations,
  ];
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
