/**
 * PersonDomain: one per person. It keeps who they are and their
 * signed-in browsers, what they use of VizMode's costly work and the
 * limits on it (usage/), their voice minutes (credits/), what Stripe's
 * webhooks said of their payments (billing/), and their uses of promo
 * codes (redemption/). Its methods are called by
 * RPC from this Worker alone, never from the network; each that acts
 * on a session is given the secret that proves it, so a caller learns
 * nothing it did not already hold.
 */

import { DurableObject } from "cloudflare:workers";
import type * as Audit from "../audit/audit.ts";
import * as AuditOps from "../audit/audit-ops.ts";
import * as AuditSql from "../audit/audit-sql.ts";
import type { StripeEventSummary } from "../billing/billing.ts";
import { billingOf } from "../billing/billing.ts";
import * as BillingOps from "../billing/billing-ops.ts";
import * as BillingSql from "../billing/billing-sql.ts";
import { stripeApi } from "../billing/stripe.ts";
import { Serial, sync, untold } from "../census/census.ts";
import * as CensusOps from "../census/census-ops.ts";
import * as CensusSql from "../census/census-sql.ts";
import type { Env } from "../cloudflare.ts";
import type * as Credits from "../credits/credits.ts";
import { pricingOf } from "../credits/credits.ts";
import * as CreditsOps from "../credits/credits-ops.ts";
import * as CreditsSql from "../credits/credits-sql.ts";
import { directory } from "../directory/directory-client.ts";
import * as SessionOps from "../session/session-ops.ts";
import type * as Session from "../session/session.ts";
import { personOf } from "../session/session.ts";
import * as SessionSql from "../session/session-sql.ts";
import type { Admission, Minutes, UsageReport, Work } from "../usage/usage.ts";
import * as UsageOps from "../usage/usage-ops.ts";
import * as UsageSql from "../usage/usage-sql.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Person from "./person.ts";
import { ASSERTED, isWork } from "./person.ts";
import { deletedAt, retentionOf } from "./person-ops.ts";
import * as PersonSql from "./person-sql.ts";
import { promoPort } from "../promo/promo-client.ts";
import type * as Redemption from "../redemption/redemption.ts";
import { refusal } from "../redemption/redemption.ts";
import * as RedemptionOps from "../redemption/redemption-ops.ts";
import * as RedemptionSql from "../redemption/redemption-sql.ts";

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
  /** Where their voice minutes stand, which the site's header shows. */
  readonly minutes: Minutes;
}

/** Where a test's time for the hourly limits is kept (setLimitClock). */
const LIMIT_CLOCK = "test-limit-clock";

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
    await this.#tellCensus();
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
    await this.#forgetPromos(personId);
    await this.#tellCensus(true);
    await this.#tellAudit(true);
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
      : {
          person: context.entity,
          expiresAt: session.expiresAt,
          minutes: this.minutesOf(context.entity.personId),
        };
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
    await this.#forgetPromos(context.entity.personId);
    await this.#tellCensus(true);
    await this.#tellAudit(true);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.context = undefined;
    return true;
  }

  /**
   * Every promo code the person used forgets them, before their object
   * is emptied (redemption/redemption-ops.ts's forget); throws, deleting
   * nothing here, if a code's object can't be reached.
   */
  async #forgetPromos(personId: string): Promise<void> {
    await RedemptionOps.forget(
      { context: this.#billing(personId) },
      promoPort(this.env),
    );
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
   * Sets the clock the person's hourly limits run on (usage-limit.ts)
   * to `at`, where it stays until set again; null gives them the wall
   * clock back. For the tests alone, which reach this object through
   * their harness's bindings so that a limit they spend does not refill
   * while a loaded computer runs them slowly (notebooks/ci.md,
   * 2026-12-15). No route or caller of this Worker reaches it, and it
   * refuses unless the network guard is on (VIZMODE_NO_NETWORK), which
   * only the tests set.
   */
  setLimitClock(at: number | null): void {
    if (this.env.VIZMODE_NO_NETWORK === undefined) {
      throw new Error("the limits' clock is set only by the tests");
    }
    if (at === null) {
      this.ctx.storage.kv.delete(LIMIT_CLOCK);
    } else if (Number.isFinite(at)) {
      this.ctx.storage.kv.put(LIMIT_CLOCK, at);
    } else {
      throw new Error("not a time");
    }
  }

  /** Now, as the person's hourly limits read it: the wall clock's, unless a test set theirs. */
  #limitNow(): number {
    if (this.env.VIZMODE_NO_NETWORK !== undefined) {
      const set = this.ctx.storage.kv.get<number>(LIMIT_CLOCK);
      if (set !== undefined) {
        return set;
      }
    }
    return Date.now();
  }

  /**
   * How much of some costly work may be done now, asked once before
   * it (usage-ops.ts): exact, since this object answers one request at
   * a time. Nothing is ever bought here: voice past what is left is
   * refused, and the surfaces that show the minutes say so.
   */
  admitWork(personId: string, work: Work): Admission {
    const admitted = UsageOps.admit(
      { context: this.#usage(personId) },
      work,
      this.#limitNow(),
    );
    if (work?.kind === "voice") {
      // Where the minutes then stand, which the story's player shows.
      return { ...admitted, minutes: this.minutesOf(personId) };
    }
    return admitted;
  }

  /**
   * Counts what a story reports it did, each entry once; answers the
   * number of the last entry applied.
   */
  async reportUsage(personId: string, report: UsageReport): Promise<number> {
    const applied = UsageOps.report(
      { context: this.#usage(personId) },
      report,
      this.#limitNow(),
    );
    await this.#tellCensus();
    await this.#tellAudit();
    return applied;
  }

  // ---- The billing audit (audit/): the ledger told, by its pseudonym. ----

  /** One telling at a time, since each reads what the last told. */
  readonly #audit = new Serial();

  /**
   * Tells the directory's audit log every entry of the ledger it
   * doesn't hold yet (audit.ts), in batches; with `closing`, as the
   * account is deleted, then that the ledger ends. Never stops the
   * change that wrote them: a telling that fails is told with the next
   * one, and `review audit` counts what is untold.
   */
  async #tellAudit(closing = false): Promise<void> {
    try {
      await this.#tellNow(closing);
    } catch (err) {
      console.error("vizmode-auth: the audit log was not told", err);
    }
  }

  /** The telling itself; answers how many entries the log took. */
  #tellNow(closing = false): Promise<number> {
    return this.#audit.run(async () => {
      const sql = this.ctx.storage.sql;
      applyAspectMigrations(sql, migrations());
      const log = directory(this.env);
      const taken = await AuditOps.tellLedger(sql, (ledger, entries) =>
        log.auditRecord(ledger, entries),
      );
      const ledger = CreditsSql.selectLedger(sql);
      if (closing && ledger !== undefined) {
        await log.auditClose(ledger);
      }
      return taken;
    });
  }

  /**
   * `review audit tell`'s visit: the log told every entry it doesn't
   * hold, now rather than with the next change; answers how many it
   * took. An object that holds no ledger tells nothing. A failure is
   * the caller's to count, unlike a telling with a change.
   */
  async auditTell(): Promise<number> {
    if (
      initPersonDomain(this) === undefined &&
      !CreditsSql.hasEntries(this.ctx.storage.sql)
    ) {
      return 0;
    }
    return this.#tellNow();
  }

  /**
   * `review audit`'s visit: this object's own chain verified, and set
   * against the last entry the log holds of it; null for an object that
   * holds no ledger and of which the log holds nothing. Only reads.
   */
  async auditCheck(): Promise<Audit.PersonChecked | null> {
    const sql = this.ctx.storage.sql;
    if (initPersonDomain(this) === undefined && !CreditsSql.hasEntries(sql)) {
      return null;
    }
    applyAspectMigrations(sql, migrations());
    const ledger =
      CreditsSql.selectLedger(sql) ?? AuditSql.selectTold(sql)?.ledger;
    const logged =
      ledger === undefined
        ? null
        : await directory(this.env).auditLedgerHead(ledger);
    return AuditOps.checkPerson(sql, logged);
  }

  // ---- The census (census/): bare totals, never whose. ----

  /** One sync at a time, since each reads what the last told. */
  readonly #census = new Serial();

  /**
   * Tells the census what changed of what this object holds (census.ts):
   * its usage, and its account while here and personal; `gone`, as it
   * is deleted, withdraws the account and leaves the usage counted.
   * Answers how many totals changed. Touches nothing in an object that
   * holds nothing.
   */
  #syncCensus(gone = false): Promise<number> {
    return this.#census.run(async () => {
      const sql = this.ctx.storage.sql;
      const person = initPersonDomain(this)?.entity;
      if (person === undefined && CensusSql.isEmpty(sql)) {
        return 0;
      }
      applyAspectMigrations(sql, migrations());
      return sync(
        CensusSql.toldOf(sql),
        CensusOps.personCounts(sql, person, gone),
        (changed) => directory(this.env).census(changed),
      );
    });
  }

  /**
   * The census told as a change happens, which never stops the change:
   * a telling that fails is told with the next, or by the backfill.
   */
  async #tellCensus(gone = false): Promise<void> {
    if (untold(this.env)) {
      return;
    }
    try {
      await this.#syncCensus(gone);
    } catch (err) {
      console.error("vizmode-auth: the census was not told", err);
    }
  }

  /**
   * The backfill's visit (`review stats backfill`): tells the census
   * whatever it lacks of this object. Throws when it could not, for the
   * maintainer to run it again.
   */
  async census(): Promise<{ readonly changed: number }> {
    return { changed: await this.#syncCensus() };
  }

  /**
   * Whether the person here signed in, or did costly work (made a
   * story, voiced narration, exported, published, voted), at `since` or
   * after; null with no one here. From what the object already keeps:
   * nothing is stored for it. Only reads.
   */
  activeSince(since: number): boolean | null {
    const person = initPersonDomain(this)?.entity;
    if (person === undefined) {
      return null;
    }
    const worked = UsageSql.lastWorkAt(this.ctx.storage.sql);
    return person.signedInAt >= since || (worked !== null && worked >= since);
  }

  /**
   * Where the person's voice minutes stand, for what reminds them: the
   * player of their own stories, and the site's account menu.
   */
  minutesOf(personId: string): Minutes {
    return CreditsOps.minutes({ context: this.#usage(personId) }, Date.now());
  }

  /** The person's minutes and purchases, for their account. */
  creditsOf(personId: string): Credits.View {
    const context = this.#usage(personId);
    return CreditsOps.view(
      { context },
      UsageOps.monthUsage({ context }, Date.now()),
      Date.now(),
    );
  }

  /**
   * A Stripe Checkout page for a pack, limited like costly work; with a
   * discount code, priced with it, holding one of the code's uses until
   * the session is paid for or ends (redemption/redemption-ops.ts).
   * Answers `why` with a code's refusal, which AuthRpc drops.
   */
  async buyMinutes(
    personId: string,
    pack: string,
    code: string | null = null,
  ): Promise<RedemptionOps.Opened> {
    const config = billingOf(this.env);
    if (config === null) {
      return { ok: false, reason: BillingOps.BILLING_OFF };
    }
    // No minutes bought by a work account: its member could lose the
    // account a card pays for the day they leave their organization.
    const context = this.#billing(personId);
    if (!context.canBuy) {
      return { ok: false, reason: BillingOps.WORK_ACCOUNT };
    }
    const limited = this.#limitBilling(personId);
    if (limited !== undefined) {
      return { ok: false, reason: limited };
    }
    const api = stripeApi(config.secretKey);
    const packId = typeof pack === "string" ? pack : "";
    const returns = BillingOps.returnsOf(this.env.VIZMODE_SITE_ORIGIN);
    if (code === null || code === "") {
      const opened = await BillingOps.checkout(
        { context },
        api,
        packId,
        returns,
        () => Date.now(),
      );
      return opened.ok ? { ok: true, url: opened.url } : opened;
    }
    return RedemptionOps.checkoutWith(
      { context },
      promoPort(this.env),
      api,
      { pack: packId, code },
      (discount) =>
        BillingOps.checkout(
          { context },
          api,
          packId,
          returns,
          () => Date.now(),
          discount,
        ),
      () => Date.now(),
    );
  }

  /**
   * A promo code typed in "Have a code?": free minutes granted, or a
   * discount code's prices for the pack choice, or why not
   * (redemption/redemption-ops.ts). Only for the person signed in, as
   * the site names them.
   */
  async redeemCode(
    personId: string,
    code: string,
    attempt: string | null,
  ): Promise<Redemption.Redeemed<Credits.View>> {
    if (initPersonDomain(this) === undefined) {
      return refusal("signin");
    }
    const redeemed = await RedemptionOps.redeem(
      { context: this.#billing(personId) },
      promoPort(this.env),
      { code, attempt },
      () => Date.now(),
    );
    await this.#tellAudit();
    return redeemed;
  }

  /**
   * What this object decided of a use of a promo code, for the code's
   * object whose hold on it ran out (promo/promo-domain.ts): read
   * without writing for someone not here, since their account may be
   * gone, and then it was never given.
   */
  promoOutcome(personId: string, useId: string): Redemption.State {
    if (initPersonDomain(this) === undefined) {
      return "released";
    }
    return RedemptionOps.outcome(
      { context: this.#billing(personId) },
      typeof useId === "string" ? useId : "",
      Date.now(),
    );
  }

  /**
   * "Narrate new beats" turned on or off, as the person set it on their
   * account; answers their minutes and the rest of Account as they then
   * stand. Not limited as buying is: it spends nothing.
   */
  setNarrateNew(personId: string, on: boolean): Credits.View {
    const context = this.#usage(personId);
    CreditsOps.setNarrateNew({ context }, (on as unknown) === true, Date.now());
    return this.creditsOf(personId);
  }

  /**
   * A Stripe event whose signature verified and which Stripe's API
   * confirmed, applied once (billing-ops.ts); a discount code's use it
   * decided is then told to the code's object. An early fraud warning
   * refunds what is left unspent of its payment, which asks Stripe.
   */
  async applyStripeEvent(
    personId: string,
    event: StripeEventSummary,
  ): Promise<BillingOps.Applied> {
    // Read before anything is written: an event for someone who never
    // signed in, or whose account is gone, leaves no storage behind.
    if (initPersonDomain(this) === undefined) {
      return "unknown person";
    }
    const context = this.#billing(personId);
    if (event.warning !== null) {
      const config = billingOf(this.env);
      if (config === null) {
        return "ignored";
      }
      const warned = await BillingOps.earlyFraudWarning(
        { context },
        stripeApi(config.secretKey),
        event,
        () => crypto.randomUUID(),
        () => Date.now(),
      );
      await this.#tellAudit();
      return warned;
    }
    const applied = BillingOps.applyEvent({ context }, event, Date.now());
    const useId = event.ended?.promo ?? event.payment?.promo ?? null;
    if (useId !== null) {
      await RedemptionOps.tell({ context }, promoPort(this.env), useId);
    }
    await this.#tellAudit();
    return applied;
  }

  /**
   * Deletes the person's Stripe customer, as deleting their account
   * must first (billing-ops.ts).
   */
  async forgetBilling(personId: string): Promise<{ customer: boolean }> {
    const config = billingOf(this.env);
    return BillingOps.forget(
      { context: this.#billing(personId) },
      config === null ? null : stripeApi(config.secretKey),
      () => Date.now(),
    );
  }

  /** The maintainer's grant of minutes, which never expire. */
  async grantMinutes(
    personId: string,
    minutes: number,
    note: string | null,
  ): Promise<Credits.View> {
    CreditsOps.grant(
      { context: this.#usage(personId) },
      minutes,
      note,
      Date.now(),
    );
    await this.#tellAudit();
    return this.creditsOf(personId);
  }

  /** Refuses buying past its limit, saying so. */
  #limitBilling(personId: string): string | undefined {
    const admitted = UsageOps.admit(
      { context: this.#usage(personId) },
      { kind: "checkout", amount: 1 },
      this.#limitNow(),
    );
    return admitted.refusal === null
      ? undefined
      : "Too many tries just now. Try again in a few minutes.";
  }

  /**
   * The person's ledger, for usage, minutes and billing, which exist
   * for an id whether or not anyone signed in by it yet. The id must be
   * the one this object holds: the signed-in person's, or the one its
   * minutes were first kept for.
   */
  #ledger(personId: string): Person.Val | undefined {
    if (typeof personId !== "string" || !/^[0-9a-f]{32}$/.test(personId)) {
      throw new Error("not a person id");
    }
    const sql = this.ctx.storage.sql;
    applyAspectMigrations(sql, migrations());
    const person = initPersonDomain(this)?.entity;
    const held = person?.personId ?? CreditsSql.selectAnyPerson(sql);
    if (held !== undefined && held !== personId) {
      throw new Error("a person's object holds someone else");
    }
    return person;
  }

  #usage(personId: string): UsageOps.UsageContext {
    return this.#billing(personId);
  }

  #billing(personId: string): BillingOps.BillingContext {
    const person = this.#ledger(personId);
    const billing = billingOf(this.env) !== null;
    return {
      sql: this.ctx.storage.sql,
      personId,
      person,
      pricing: pricingOf(this.env),
      billing,
      canBuy: billing && !(person !== undefined && isWork(person)),
    };
  }
}

function migrations() {
  return [
    ...PersonSql.migrations,
    ...SessionSql.migrations,
    ...UsageSql.migrations,
    ...CreditsSql.migrations,
    ...BillingSql.migrations,
    ...RedemptionSql.migrations,
    ...CensusSql.sentMigrations,
    ...AuditSql.toldMigrations,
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
