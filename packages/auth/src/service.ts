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
 *   POST /stripe/webhook                            Stripe's events, signed
 *   any request to www.<issuer host>                 301 to the issuer, same path
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import { handleAuthorize } from "./authorize/authorize-routes.ts";
import type { GrantProps } from "./authorize/authorize-routes.ts";
import type { BillingLink } from "./billing/billing-ops.ts";
import { WEBHOOK_PATH, handleStripeWebhook } from "./billing/billing-routes.ts";
import type { Env } from "./cloudflare.ts";
import type * as Plan from "./plan/plan.ts";
import type { Admission, UsageReport, Work } from "./usage/usage.ts";
import { isPersonId } from "./usage/usage.ts";
import { authorizationServer, validateToken } from "./oauth/oauth.ts";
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
import * as IssuerOps from "./issuer/issuer-ops.ts";
import type { Registering } from "./issuer/issuer-ops.ts";
import { HttpError } from "./util/http.ts";
import { limited, limitedOAuth } from "./util/limits.ts";
import { guardNetwork } from "./util/net.ts";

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
      if (p === "/") {
        return await this.#home(request);
      }
      // The library's own: metadata, token, revocation, registration,
      // each behind a limit on how often one address may call it.
      if (p === "/oauth/token") {
        // Auto-connect's exchanges are limited per issuer instead
        // (ema/ema-ops.ts), once the client is known to be Claude's.
        const refused = (await Ema.isJwtBearer(request))
          ? undefined
          : await limitedOAuth(this.env.TOKEN_LIMIT, request);
        if (refused !== undefined) {
          return refused;
        }
        // Traced, so an auto-connect refusal is answered in its own
        // words rather than the library's generic ones (ema/).
        return await Ema.exchange(request, (r) =>
          authorizationServer(this.env).fetch(r, this.env, this.ctx),
        );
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
  /** The provider they signed in with: "google", "github", or "standin" locally. */
  readonly provider: string;
}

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
    const found = await person(this.env, { personId }).recognize(
      token,
      this.env.VIZMODE_ISSUER,
    );
    return found === null
      ? null
      : {
          personId: found.personId,
          email: found.email,
          name: found.name,
          provider: found.provider,
        };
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
   * The person's object, for usage, plan and billing. The id is the one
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
   * their plan's allowance and its limit, other work by its limit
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

  /** The person's plan and this month's usage, for their account page. */
  async planOf(personId: string): Promise<Plan.View> {
    this.#caller("vizmode-mcp");
    return this.#ledger(personId).planOf(personId);
  }

  /** A Stripe Checkout page for the paid plan, for the signed-in person. */
  async checkout(
    personId: string,
    interval: "month" | "year",
  ): Promise<BillingLink> {
    this.#caller("vizmode-mcp");
    return this.#ledger(personId).checkout(personId, interval);
  }

  /** Stripe's customer portal, for the signed-in person. */
  async portal(personId: string): Promise<BillingLink> {
    this.#caller("vizmode-mcp");
    return this.#ledger(personId).portal(personId);
  }

  /**
   * Cancels the person's subscription and forgets their Stripe
   * customer, for deleting their account: call it before their object
   * is emptied. Throws, changing nothing, if they have a customer and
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

  /** Whether the person is one auto-connect made, before deleting their stories. */
  async isMemberAccount(personId: string): Promise<boolean> {
    this.#caller("vizmode-mcp");
    if (!isPersonId(personId)) {
      throw new HttpError(400, "not a person id");
    }
    return person(this.env, { personId }).isAsserted(personId);
  }

  /**
   * The maintainer's grant of the paid plan (`grant: "paid"`), or its
   * end (`null`), through vizmode-mcp's review routes, which only the
   * maintainer's token opens.
   */
  async grantPlan(
    personId: string,
    grant: Plan.Grant,
    note: string | null,
  ): Promise<Plan.View> {
    this.#caller("vizmode-mcp");
    if (grant !== "paid" && grant !== null) {
      throw new HttpError(400, "grant the paid plan, or null to end a grant");
    }
    return this.#ledger(personId).grantPlan(
      personId,
      grant,
      typeof note === "string" ? note : null,
    );
  }
}

export type { BillingLink } from "./billing/billing-ops.ts";
export type { Val as IssuerVal } from "./issuer/issuer.ts";
export type { Registering } from "./issuer/issuer-ops.ts";
export type { View as PlanView, Grant as PlanGrant } from "./plan/plan.ts";
export type {
  Admission,
  LimitedKind,
  MeteredKind,
  MonthUsage,
  Refusal,
  UsageEntry,
  UsageReport,
  Work,
} from "./usage/usage.ts";
