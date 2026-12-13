/**
 * vizmode-auth: the authorization server's routes, all on the issuer's
 * origin, and the RPC that vizmode-mcp calls over its service binding.
 *
 *   GET  /.well-known/oauth-authorization-server   RFC 8414 metadata
 *   POST /oauth/token                               codes, refresh, revocation,
 *                                                   and auto-connect's assertions
 *   POST /oauth/register                            dynamic registration
 *   GET  /authorize, POST /authorize                sign-in gate and consent
 *   GET  /signin…, POST /signout                    our own sign-in
 *   /standin/…                                      the local stand-in provider
 *   POST /stripe/webhook                            Stripe's thin events, signed
 *   POST /test/fixtures                             the tests' fake network, only theirs
 *   any request to www.<issuer host>                 301 to the issuer, same path
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import { handleAuthorize } from "./authorize/authorize-routes.ts";
import type { GrantProps } from "./authorize/authorize-routes.ts";
import type * as Audit from "./audit/audit.ts";
import * as AuditOps from "./audit/audit-ops.ts";
import type { BillingLink } from "./billing/billing-ops.ts";
import type { Activity, PeopleCensus, Visited } from "./census/census.ts";
import * as CensusOps from "./census/census-ops.ts";
import { WEBHOOK_PATH, handleStripeWebhook } from "./billing/billing-routes.ts";
import type { Env } from "./cloudflare.ts";
import type * as Credits from "./credits/credits.ts";
import { MAX_GRANT_MINUTES } from "./credits/credits-ops.ts";
import type { Admission, Minutes, UsageReport, Work } from "./usage/usage.ts";
import { isPersonId } from "./usage/usage.ts";
import { authorizationServer, validateToken } from "./oauth/oauth.ts";
import * as Refresh from "./oauth/oauth-refresh.ts";
import { person } from "./person/person-client.ts";
import { signedIn } from "./signin/signin-flow.ts";
import { handleSignin } from "./signin/signin-routes.ts";
import { personOf } from "./session/session.ts";
import { handleStandin } from "./standin/standin.ts";
import { toHttpErrorResponse } from "./page/problem-page.ts";
import { homePage } from "./signin/signin-pages.ts";
import * as AccountClose from "./account/account-close.ts";
import { directory, emailHash } from "./directory/directory-client.ts";
import * as Ema from "./ema/ema-ops.ts";
import type * as Issuer from "./issuer/issuer.ts";
import { issuer } from "./issuer/issuer-client.ts";
import * as IssuerOps from "./issuer/issuer-ops.ts";
import type { Registering } from "./issuer/issuer-ops.ts";
import { isWork, issuerOf } from "./person/person.ts";
import type { Destination } from "./session/session.ts";
import { destinationPath } from "./session/session.ts";
import { WORK_PATH } from "./signin/signin-work.ts";
import { addressHash } from "./guard/guard.ts";
import type * as Promo from "./promo/promo.ts";
import { codeKey, defOf } from "./promo/promo.ts";
import { promo } from "./promo/promo-client.ts";
import type * as Redemption from "./redemption/redemption.ts";
import type * as RedemptionOps from "./redemption/redemption-ops.ts";
import { refusal } from "./redemption/redemption.ts";
import { HttpError } from "./util/http.ts";
import { limited, limitedOAuth } from "./util/limits.ts";
import {
  TEST_FIXTURES_PATH,
  guardNetwork,
  handleTestFixtures,
} from "./util/net.ts";
import { toHttps, withHsts } from "./util/transport.ts";

/**
 * A request to the issuer's www host, sent to the same path and query
 * on the issuer, before this Worker reads anything of it. Production
 * routes all of www.vizmode.ai here (wrangler.jsonc), so the redirect
 * is deployed and tested with the rest, and needs no rule set by hand
 * in the dashboard. Permanent, and 308 for any method but GET and
 * HEAD, so a form posted to www is posted again to the apex.
 */
function toApex(env: Env, request: Request, url: URL): Response | undefined {
  let issuer: URL;
  try {
    issuer = new URL(env.VIZMODE_ISSUER);
  } catch {
    return undefined;
  }
  if (url.host !== `www.${issuer.host}`) {
    return undefined;
  }
  const read = request.method === "GET" || request.method === "HEAD";
  return new Response(null, {
    status: read ? 301 : 308,
    headers: { location: `${issuer.origin}${url.pathname}${url.search}` },
  });
}

export class AuthService extends WorkerEntrypoint<Env> {
  override async fetch(request: Request): Promise<Response> {
    guardNetwork(this.env);
    const url = new URL(request.url);
    const p = url.pathname;
    const apex = toApex(this.env, request, url);
    if (apex !== undefined) {
      return apex;
    }
    const secure = toHttps(this.env.VIZMODE_ISSUER, url);
    if (secure !== undefined) {
      return withHsts(this.env.VIZMODE_ISSUER, secure);
    }
    return withHsts(this.env.VIZMODE_ISSUER, await this.#route(request, p));
  }

  async #route(request: Request, p: string): Promise<Response> {
    try {
      if (p === WEBHOOK_PATH) {
        return await handleStripeWebhook(request, this.env);
      }
      if (p === "/authorize") {
        // Limited as sign-in is: each request with a new client id can
        // send this Worker to fetch a metadata document.
        await limited(this.env.SIGNIN_LIMIT, request);
        return await handleAuthorize(request, this.env);
      }
      if (p === "/signin" || p.startsWith("/signin/") || p === "/signout") {
        return await handleSignin(request, this.env);
      }
      if (p.startsWith("/standin/")) {
        return await handleStandin(request, this.env);
      }
      if (p === TEST_FIXTURES_PATH) {
        return await handleTestFixtures(request, this.env);
      }
      if (p === "/") {
        return await this.#home(request);
      }
      // The library's own: metadata, token, revocation, registration,
      // each behind a limit on how often one address may call it.
      if (p === "/oauth/token") {
        // Auto-connect's exchanges from Claude's client are limited per
        // issuer instead (ema/ema-ops.ts), once the client is known to
        // be Claude's; the grant naming any other client is not exempt.
        const refused = (await Ema.isClaudeBearer(request))
          ? undefined
          : await limitedOAuth(this.env.TOKEN_LIMIT, request);
        if (refused !== undefined) {
          return refused;
        }
        // A refresh token replaced too long ago to be a retry ends its
        // grant (oauth/oauth-refresh.ts).
        const refresh = await Refresh.inspect(this.env, request);
        if (refresh?.kind === "replayed") {
          const oauth = authorizationServer(this.env).getOAuthApi(this.env);
          return await Refresh.refuseReplay(this.env, refresh, (g, u) =>
            oauth.revokeGrant(g, u),
          );
        }
        // Traced, so an auto-connect refusal is answered in its own
        // words rather than the library's generic ones (ema/).
        const answered = await Ema.exchange(request, (r) =>
          authorizationServer(this.env).fetch(r, this.env, this.ctx),
        );
        if (refresh?.kind === "renewing" && answered.ok) {
          await Refresh.record(this.env, refresh);
        }
        return answered;
      }
      if (p === "/oauth/register") {
        const refused = await limitedOAuth(this.env.REGISTER_LIMIT, request);
        if (refused !== undefined) {
          return refused;
        }
      }
      return await authorizationServer(this.env).fetch(
        request,
        this.env,
        this.ctx,
      );
    } catch (error) {
      return toHttpErrorResponse(error);
    }
  }

  /** Who is signed in here, and a way out. */
  async #home(request: Request): Promise<Response> {
    const me = await signedIn(this.env, request);
    return homePage(me?.person);
  }
}

export type { GrantProps };

/** What a signed-in viewer is, as vizmode-mcp learns it. */
export interface Viewer {
  readonly personId: string;
  readonly email: string;
}

/** Who is signed in on the site, as the `vizmode` Worker learns it. */
export interface SiteVisitor {
  readonly personId: string;
  readonly email: string;
  readonly name: string | null;
  /**
   * How they signed in: "google", "github", or "standin" locally; for a
   * work account, "claude" or "organization" (person.ts's ASSERTED).
   */
  readonly provider: string;
  /**
   * A work account, made by auto-connect and signed in here by a link
   * from Claude, or a personal one, signed in with Google or GitHub.
   */
  readonly account: "personal" | "work";
  /** When this browser's session ends: 8 hours at most for a work account. */
  readonly sessionEndsAt: number;
  /**
   * A work account's organization, by the name the maintainer
   * registered its issuer under; null for a Claude-issued one, whose
   * assertions name no organization, and for a personal account.
   */
  readonly organization: string | null;
  /**
   * Where their voice minutes stand, for the account menu's badge and
   * row while they are low or out.
   */
  readonly minutes: Minutes;
}

/** What vizmode-mcp's scene_view_site_link opens, as vizmode-auth answers. */
export type SiteLink =
  /** A personal account: the view opens the page itself. */
  | { readonly kind: "personal" }
  /** A work account: a sign-in link to the page, once, for 5 minutes. */
  | { readonly kind: "link"; readonly url: string; readonly expiresAt: number }
  /** A work account that gets no link now, in words the member reads. */
  | { readonly kind: "refused"; readonly reason: string };

/** An account auto-connect made, as the maintainer finds it by email. */
export interface MemberFound {
  readonly personId: string;
  readonly issuer: string;
  readonly createdAt: number;
}

/** A viewer's session as issued: its cookie's value, and when it ends. */
export interface ViewerSession {
  readonly token: string;
  readonly personId: string;
  readonly expiresAt: number;
}

/**
 * The calls vizmode-mcp and the site (the `vizmode` Worker) make, over
 * service bindings to this named entrypoint; nothing on the network
 * reaches them. A binding names its caller in `props`, which only a
 * Worker's own configuration can set, and every call checks it: each
 * method serves only the callers it is for.
 */
export class AuthRpc extends WorkerEntrypoint<Env, { caller?: string }> {
  #caller(...allowed: readonly ("vizmode-mcp" | "vizmode")[]): void {
    const caller = this.ctx.props.caller;
    if (!allowed.some((a) => a === caller)) {
      throw new HttpError(403, "not a caller of vizmode-auth");
    }
  }

  /**
   * The person the session cookie of this origin's host belongs to, for
   * the site, which is served on that host and so receives the cookie
   * sign-in set. Null for a cookie that is ended, expired or not one.
   */
  async siteVisitor(token: string): Promise<SiteVisitor | null> {
    this.#caller("vizmode");
    const personId = personOf(token);
    if (personId === undefined) {
      return null;
    }
    const found = await person(this.env, { personId }).visit(
      token,
      this.env.VIZMODE_ISSUER,
    );
    if (found === null) {
      return null;
    }
    const who = found.person;
    const iss = issuerOf(who);
    return {
      personId: who.personId,
      email: who.email,
      name: who.name,
      provider: who.provider,
      account: isWork(who) ? "work" : "personal",
      sessionEndsAt: found.expiresAt,
      minutes: found.minutes,
      organization:
        iss === null
          ? null
          : ((await issuer(this.env, { issuer: iss }).registration(iss))
              ?.name ?? null),
    };
  }

  /**
   * What the in-chat view of the person's opens for a page of theirs
   * on the site (vizmode-mcp's scene_view_site_link, which only the
   * view, never the model, can call): for a work account, a sign-in
   * link (signin/signin-work.ts), made only while an assertion vouched
   * for them within an access token's hour, so only for a request
   * carrying a live auto-connect token; for anyone else, nothing, and
   * the view opens the page itself.
   */
  async siteLink(
    personId: string,
    destination: Destination,
  ): Promise<SiteLink> {
    this.#caller("vizmode-mcp");
    if (!isPersonId(personId)) {
      throw new HttpError(400, "not a person id");
    }
    const path = destinationPath(destination);
    if (path === null) {
      throw new HttpError(400, "destination: a story, My stories or Account");
    }
    const stub = person(this.env, { personId });
    const who = await stub.member(personId);
    if (who === null) {
      return { kind: "personal" };
    }
    const iss = issuerOf(who);
    if (
      iss !== null &&
      (await issuer(this.env, { issuer: iss }).isBlocked(iss))
    ) {
      return {
        kind: "refused",
        reason: "VizMode isn’t open to your organization’s work accounts.",
      };
    }
    const made = await stub.siteLink(personId, path);
    switch (made.kind) {
      case "personal":
        return made;
      case "link": {
        const url = new URL(WORK_PATH, this.env.VIZMODE_ISSUER);
        url.searchParams.set("code", made.code);
        return { kind: "link", url: url.toString(), expiresAt: made.expiresAt };
      }
      case "refused":
        return {
          kind: "refused",
          reason:
            made.reason === "busy"
              ? "You’ve opened VizMode from Claude many times this hour. Try again in a little while."
              : "VizMode couldn’t confirm your work account just now. Send Claude a message, then try again.",
        };
    }
  }

  /**
   * Deletes the account of the person whose session this is, the site's
   * cookie on the issuer's host, as they asked on the site's Account
   * page: every grant their clients hold, so no assistant reaches
   * VizMode as them again, and then who they are and every signed-in
   * browser of theirs. Taking the session itself, not a person's id,
   * means only a live session can delete its own account, whoever
   * calls. False, deleting nothing, for a token that is no live session.
   * The site deletes their stories first (vizmode-mcp's SiteRpc).
   */
  async closeAccount(token: string): Promise<boolean> {
    this.#caller("vizmode");
    return AccountClose.close(this.env, token);
  }

  /**
   * A token's check, for the one resource this server issues for, and
   * only while the person it was granted by is still here (oauth.ts).
   */
  async validateToken(resource: string, token: string) {
    this.#caller("vizmode-mcp");
    return validateToken(this.env, resource, token);
  }

  /** The person a viewer's cookie on vizmode-mcp's origin belongs to. */
  async viewer(token: string): Promise<Viewer | null> {
    this.#caller("vizmode-mcp");
    const personId = personOf(token);
    if (personId === undefined) {
      return null;
    }
    const found = await person(this.env, { personId }).recognize(
      token,
      this.env.VIZMODE_MCP_ORIGIN,
    );
    return found === null
      ? null
      : { personId: found.personId, email: found.email };
  }

  /**
   * A session on vizmode-mcp's origin, for the browser that holds the
   * verifier of the code's challenge; null for anything else.
   */
  async redeem(code: string, verifier: string): Promise<ViewerSession | null> {
    this.#caller("vizmode-mcp");
    const personId = personOf(code);
    if (personId === undefined) {
      return null;
    }
    return person(this.env, { personId }).redeem(
      code,
      verifier,
      this.env.VIZMODE_MCP_ORIGIN,
    );
  }

  async endViewer(token: string): Promise<void> {
    this.#caller("vizmode-mcp");
    const personId = personOf(token);
    if (personId !== undefined) {
      await person(this.env, { personId }).endSession(token);
    }
  }

  /** Where a viewer's browser goes to sign in: this issuer's /signin. */
  issuer(): string {
    this.#caller("vizmode-mcp");
    return this.env.VIZMODE_ISSUER;
  }

  /**
   * The person's object, for usage, minutes and billing. The id is the one
   * vizmode-mcp holds for the person (a story's own studio, or the
   * signed-in visitor the site named), never one a request carries.
   */
  #ledger(personId: string) {
    if (!isPersonId(personId)) {
      throw new HttpError(400, "not a person id");
    }
    return person(this.env, { personId });
  }

  /**
   * How much of some costly work the person may do now: voice by
   * their minutes and its limit, other work by its limit
   * (usage/usage-ops.ts). Asked by vizmode-mcp once, before the work.
   */
  async admitWork(personId: string, work: Work): Promise<Admission> {
    this.#caller("vizmode-mcp");
    return this.#ledger(personId).admitWork(personId, work);
  }

  /**
   * What a story did, reported after the work, in batches; answers the
   * last entry applied, which the story may forget up to.
   */
  async reportUsage(personId: string, report: UsageReport): Promise<number> {
    this.#caller("vizmode-mcp");
    return this.#ledger(personId).reportUsage(personId, report);
  }

  /**
   * Where the person's voice minutes stand, for the player of their own
   * stories, which says so while they are low or out.
   */
  async minutesOf(personId: string): Promise<Minutes> {
    this.#caller("vizmode-mcp");
    return this.#ledger(personId).minutesOf(personId);
  }

  /** The person's voice minutes and purchases, for their account. */
  async creditsOf(personId: string): Promise<Credits.View> {
    this.#caller("vizmode-mcp");
    return this.#ledger(personId).creditsOf(personId);
  }

  /**
   * A Stripe Checkout page for a pack of minutes, for the signed-in
   * person; with a discount code, priced with it. A code is guarded per
   * address (`address`, as the site saw the request) as "Have a code?"
   * is.
   */
  async buyMinutes(
    personId: string,
    pack: string,
    code?: string | null,
    address?: string,
  ): Promise<BillingLink> {
    this.#caller("vizmode-mcp");
    const ledger = this.#ledger(personId);
    if (typeof code !== "string" || code.trim() === "") {
      return words(await ledger.buyMinutes(personId, pack));
    }
    return words(
      await this.#guarded<RedemptionOps.Opened>(
        address,
        async () => await ledger.buyMinutes(personId, pack, code),
      ),
    );
  }

  /**
   * A promo code the signed-in person typed in "Have a code?": free
   * minutes granted, or a discount code's prices for the pack choice,
   * or why not, in words for them (redemption/). Tries are limited per
   * person, and per address (`address`, as the site saw the request),
   * where only those that named no code count. `attempt` is the page's
   * name for the try, so a try sent again is answered again.
   */
  async redeemCode(
    personId: string,
    code: string,
    attempt: string | null,
    address: string,
  ): Promise<CodeOutcome> {
    this.#caller("vizmode-mcp");
    const ledger = this.#ledger(personId);
    const out = await this.#guarded<Redemption.Redeemed<Credits.View>>(
      address,
      async () =>
        await ledger.redeemCode(
          personId,
          typeof code === "string" ? code : "",
          typeof attempt === "string" ? attempt : null,
        ),
    );
    return out.ok ? out : words(out);
  }

  /**
   * Runs a try of a promo code if its address has tries left, and
   * gives the try back unless it named no code at all.
   */
  async #guarded<T extends { readonly ok: boolean; readonly why?: string }>(
    address: unknown,
    run: () => Promise<T>,
  ): Promise<T | Redemption.Refused> {
    const hash = await addressHash(
      typeof address === "string" && address !== "" ? address : "unknown",
    );
    const guard = directory(this.env);
    if (!(await guard.takePromoAttempt(hash))) {
      return refusal("guard");
    }
    const out = await run();
    if (out.ok || out.why !== "unknown") {
      await guard.givePromoAttempt(hash);
    }
    return out;
  }

  /** "Narrate new beats", as the signed-in person set it. */
  async setNarrateNew(personId: string, on: boolean): Promise<Credits.View> {
    this.#caller("vizmode-mcp");
    return this.#ledger(personId).setNarrateNew(
      personId,
      (on as unknown) === true,
    );
  }

  /**
   * Deletes the person's Stripe customer, for deleting their account:
   * call it before their object is
   * emptied. Throws, changing nothing, if they have a customer and
   * Stripe cannot be asked.
   */
  async forgetBilling(personId: string): Promise<{ customer: boolean }> {
    this.#caller("vizmode", "vizmode-mcp");
    return this.#ledger(personId).forgetBilling(personId);
  }

  /**
   * The maintainer's registry of issuers whose identity assertions
   * auto-connect an organization's members (issuer/issuer-ops.ts),
   * through vizmode-mcp's review routes, which only the maintainer's
   * token opens. Claude's issuers need no registration.
   */
  async registerIssuer(input: Registering): Promise<Issuer.Val> {
    this.#caller("vizmode-mcp");
    return IssuerOps.register(this.env, input);
  }

  async removeIssuer(issuer: string): Promise<boolean> {
    this.#caller("vizmode-mcp");
    return IssuerOps.remove(this.env, { issuer });
  }

  async listIssuers(): Promise<Issuer.Val[]> {
    this.#caller("vizmode-mcp");
    return IssuerOps.list(this.env);
  }

  /**
   * The accounts auto-connect made for an email, for the maintainer to
   * find the one a member asks about: their ids, issuers and when each
   * was made. The directory keeps only a digest of each email.
   */
  async membersByEmail(email: string): Promise<MemberFound[]> {
    this.#caller("vizmode-mcp");
    if (typeof email !== "string" || !email.includes("@")) {
      throw new HttpError(400, "an email address");
    }
    const found = await directory(this.env).members(await emailHash(email));
    return found.map((m) => ({
      personId: m.personId,
      issuer: m.issuer,
      createdAt: m.createdAt,
    }));
  }

  /**
   * Deletes an account auto-connect made, at the maintainer's hand, as
   * the member asked (account/account-close.ts's closeAsserted); their
   * stories first, by vizmode-mcp. False for any other account.
   */
  async closeMemberAccount(personId: string): Promise<boolean> {
    this.#caller("vizmode-mcp");
    if (!isPersonId(personId)) {
      throw new HttpError(400, "not a person id");
    }
    return AccountClose.closeAsserted(this.env, personId);
  }

  /**
   * What the maintainer has done about an issuer (issuer/issuer-ops.ts):
   * its registration, block and proof of administration.
   */
  async issuerStanding(iss: string): Promise<IssuerOps.Standing> {
    this.#caller("vizmode-mcp");
    return IssuerOps.standing(this.env, iss);
  }

  /** Blocks an issuer and ends its members' sessions, or trusts it again. */
  async blockIssuer(
    iss: string,
    blocked: unknown,
  ): Promise<{ readonly standing: Issuer.Standing; readonly ended: number }> {
    this.#caller("vizmode-mcp");
    return IssuerOps.block(this.env, iss, blocked === true);
  }

  /** A code for an organization's admin to prove their administration by. */
  async proveIssuer(iss: string, contact: string): Promise<Issuer.Standing> {
    this.#caller("vizmode-mcp");
    return IssuerOps.prove(this.env, iss, contact);
  }

  /** An issuer's accounts, for its proven admin, through the maintainer. */
  async issuerMembers(iss: string): Promise<IssuerOps.MemberAccount[]> {
    this.#caller("vizmode-mcp");
    return IssuerOps.members(this.env, iss);
  }

  /**
   * Sets the retention alarm of every work account made before there
   * was one (account/account-close.ts's keepAll): how many were set.
   */
  async keepMembers(): Promise<number> {
    this.#caller("vizmode-mcp");
    return AccountClose.keepAll(this.env);
  }

  /** Whether the person is one auto-connect made, before deleting their stories. */
  async isMemberAccount(personId: string): Promise<boolean> {
    this.#caller("vizmode-mcp");
    if (!isPersonId(personId)) {
      throw new HttpError(400, "not a person id");
    }
    return person(this.env, { personId }).isAsserted(personId);
  }

  /**
   * The census (census/census.ts), through vizmode-mcp's review routes,
   * which only the maintainer's token opens: bare totals of accounts
   * and usage, never whose.
   */
  async census(): Promise<PeopleCensus> {
    this.#caller("vizmode-mcp");
    return directory(this.env).peopleCensus();
  }

  /** One batch of the census's backfill over people's objects, by their ids. */
  async censusPeople(objects: string[]): Promise<Visited> {
    this.#caller("vizmode-mcp");
    try {
      return await CensusOps.visitPeople(this.env, objects);
    } catch (err) {
      throw new HttpError(
        400,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  /** Notes that the backfill reached every person's object; answers when. */
  async censusBackfilled(): Promise<number> {
    this.#caller("vizmode-mcp");
    return directory(this.env).censusBackfilled();
  }

  /** How many of these people's objects were active since a time. */
  async activePeople(objects: string[], since: number): Promise<Activity> {
    this.#caller("vizmode-mcp");
    if (typeof since !== "number" || !Number.isFinite(since)) {
      throw new HttpError(400, "since: a time in ms");
    }
    try {
      return await CensusOps.activity(this.env, objects, since);
    } catch (err) {
      throw new HttpError(
        400,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  /**
   * The billing audit (audit/audit.ts), through vizmode-mcp's review
   * routes, which only the maintainer's token opens: the log verified,
   * the anchors checked, and what reconciliation found.
   */
  async audit(): Promise<Audit.Report> {
    this.#caller("vizmode-mcp");
    return directory(this.env).auditReport();
  }

  /** One batch of `review audit`'s visit to people's objects, by their ids. */
  async auditPeople(objects: string[]): Promise<Audit.Visited> {
    this.#caller("vizmode-mcp");
    try {
      return await AuditOps.visitPeople(this.env, objects);
    } catch (err) {
      throw new HttpError(
        400,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  /** One batch of `review audit tell`: the log told what it lacks. */
  async auditTellPeople(objects: string[]): Promise<Audit.Told> {
    this.#caller("vizmode-mcp");
    try {
      return await AuditOps.tellPeople(this.env, objects);
    } catch (err) {
      throw new HttpError(
        400,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  /**
   * The audit's daily run, from vizmode-mcp's schedule (or `review audit
   * run`): today's anchor, and the day two days back reconciled with
   * Stripe and with what ElevenLabs billed, which vizmode-mcp, holding
   * the ElevenLabs key, reads and passes here.
   */
  async auditDaily(voice: Audit.VoiceBilled | null): Promise<Audit.Run[]> {
    this.#caller("vizmode-mcp");
    return directory(this.env).auditDaily(voice);
  }

  /**
   * The maintainer's grant of minutes, which never expire, through
   * vizmode-mcp's review routes, which only the maintainer's token
   * opens.
   */
  async grantMinutes(
    personId: string,
    minutes: number,
    note: string | null,
  ): Promise<Credits.View> {
    this.#caller("vizmode-mcp");
    if (
      typeof minutes !== "number" ||
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > MAX_GRANT_MINUTES
    ) {
      throw new HttpError(
        400,
        `grant a whole number of minutes, 1 to ${MAX_GRANT_MINUTES}`,
      );
    }
    return this.#ledger(personId).grantMinutes(
      personId,
      minutes,
      typeof note === "string" ? note : null,
    );
  }

  /**
   * Promo codes, for the maintainer, through vizmode-mcp's review
   * routes, which only the maintainer's token opens (`review promo`):
   * made, listed with their uses, one shown with each use, and paused,
   * resumed, or given a new end or count of uses. No code is ever
   * logged; each is named by RPC and kept in its own object.
   */
  async createPromo(making: Promo.Making): Promise<Promo.Summary> {
    this.#caller("vizmode-mcp");
    return createPromo(this.env, making);
  }

  async listPromos(): Promise<Promo.Summary[]> {
    this.#caller("vizmode-mcp");
    const codes = await directory(this.env).promoCodes();
    const all = await Promise.all(
      codes.map((code) => promo(this.env, { code }).summary(code)),
    );
    return all.filter((s) => s !== null);
  }

  async promoUses(
    code: string,
  ): Promise<{ readonly promo: Promo.Summary; readonly uses: Promo.Use[] }> {
    this.#caller("vizmode-mcp");
    const { key, stub } = promoNamed(this.env, code);
    const summary = await stub.summary(key);
    if (summary === null) {
      throw new HttpError(404, "no such code");
    }
    return { promo: summary, uses: await stub.uses(key) };
  }

  async changePromo(change: Promo.Change): Promise<Promo.Summary> {
    this.#caller("vizmode-mcp");
    const { key, stub } = promoNamed(this.env, change?.code);
    const changed = await stub.change({
      code: key,
      ...(typeof change.paused === "boolean" ? { paused: change.paused } : {}),
      ...(change.endsAt === undefined ? {} : { endsAt: change.endsAt }),
      ...(change.maxUses === undefined ? {} : { maxUses: change.maxUses }),
    });
    if (typeof changed === "string") {
      throw new HttpError(changed === "no such code" ? 404 : 400, changed);
    }
    return changed;
  }
}

/**
 * Makes a promo code, for the maintainer, through vizmode-mcp's review
 * routes: refused if one by the same name exists. The code is kept in
 * its own object and listed in the directory, and nowhere else.
 */
async function createPromo(
  env: Env,
  making: Promo.Making,
): Promise<Promo.Summary> {
  const def = defOf(making ?? ({} as Promo.Making));
  if (typeof def === "string") {
    throw new HttpError(400, def);
  }
  const made = await promo(env, def).define(def);
  // Listed either way, so a code whose listing failed once is listed now.
  await directory(env).listPromoCode(
    def.code,
    made === "exists" ? Date.now() : made.createdAt,
  );
  if (made === "exists") {
    throw new HttpError(409, "a code by that name exists already");
  }
  return (await promo(env, def).summary(def.code))!;
}

/** The code's object, by the code as the maintainer typed it. */
function promoNamed(env: Env, code: unknown) {
  const key = codeKey(code);
  if (key === null) {
    throw new HttpError(400, "a code: letters, digits and single hyphens");
  }
  return { key, stub: promo(env, { code: key }) };
}

/** A refusal without its `why`, which is this Worker's own. */
function words<T extends { readonly ok: boolean }>(
  out: T,
): T | { readonly ok: false; readonly reason: string } {
  if (out.ok || !("reason" in out)) {
    return out;
  }
  return { ok: false, reason: (out as { reason: string }).reason };
}

/** What "Have a code?" answers the site (redemption/redemption.ts). */
export type CodeOutcome =
  | Exclude<Redemption.Redeemed<Credits.View>, Redemption.Refused>
  | { readonly ok: false; readonly reason: string };

export type { BillingLink } from "./billing/billing-ops.ts";
export type {
  Summary as PromoSummary,
  Use as PromoUse,
  Making as PromoMaking,
  Change as PromoChange,
} from "./promo/promo.ts";
export type {
  Val as IssuerVal,
  Standing as IssuerStandingVal,
} from "./issuer/issuer.ts";
export type {
  MemberAccount,
  Registering,
  Standing as IssuerStanding,
} from "./issuer/issuer-ops.ts";
export type { Destination } from "./session/session.ts";
export type {
  View as CreditsView,
  Pack,
  HistoryItem,
} from "./credits/credits.ts";
export type {
  Admission,
  LimitedKind,
  MeteredKind,
  Minutes,
  MonthUsage,
  Refusal,
  UsageEntry,
  UsageReport,
  Work,
} from "./usage/usage.ts";
