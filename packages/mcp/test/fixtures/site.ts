/**
 * The web app, as far as the tests need one: a Worker bound to
 * vizmode-mcp's ViewerRpc as the app's binding names itself, and once
 * more without the name, as any other Worker of the account could be.
 * The tests play the app's sign-in by naming the person themselves.
 *
 *   GET /rpc/:method?person=&story=   a typed method's answer, as JSON
 *   GET /stranger                     a call over the binding with no name
 *   GET /live?person=&story=&origin=  a socket opened through `fetch`,
 *                                     and whether it opened
 *   GET /auth/visitor?token=          vizmode-auth's siteVisitor: whose
 *                                     session cookie this is
 *   GET /auth/close?token=            vizmode-auth's closeAccount, as the
 *                                     app asks it after deleteAccount
 *   GET /auth/census                  vizmode-auth's census, which only
 *                                     vizmode-mcp may ask
 *   anything else                     passed to ViewerRpc's `fetch`
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { SiteRpc } from "../../src/site/site-rpc.ts";
import type { ViewerRpc } from "../../src/viewer/viewer-rpc.ts";

/** The methods of vizmode-auth's AuthRpc these tests ask of it. */
interface AuthRpc {
  closeAccount(token: string): Promise<boolean>;
  siteVisitor(token: string): Promise<unknown>;
  /** vizmode-mcp's alone: the site is refused (census.test.ts). */
  census(): Promise<unknown>;
}

interface Env {
  readonly VIEWER: Service<ViewerRpc>;
  readonly STRANGER: Service<ViewerRpc>;
  readonly STORIES: Service<SiteRpc>;
  readonly STRANGER_STORIES: Service<SiteRpc>;
  readonly AUTH: Service & AuthRpc;
}

/** SiteRpc's methods, as the tests may call them by name. */
const STORY_METHODS = new Set([
  "listGallery",
  "galleryStory",
  "sharedStory",
  "story",
  "media",
  "asset",
  "revision",
  "revisionAsset",
  // The calls into Durable Objects counted (VIZMODE_COUNT_DO), for the
  // tests that show a visitor's reads reach none.
  "doCalls",
  "myStories",
  "myStory",
  "share",
  "unshare",
  "setCategory",
  "rename",
  "publish",
  "unpublish",
  "deleteStory",
  "vote",
  "view",
  // Series (@vizmode/site/series).
  "series",
  "seriesCard",
  "mySeries",
  "createSeries",
  "updateSeries",
  "placeStory",
  "orderSeries",
  "deleteSeries",
  "shareSeries",
  "seriesPublishing",
  "publishSeries",
  "unpublishSeries",
  // Voice minutes and billing (@vizmode/site/billing).
  "credits",
  "buyMinutes",
  "setAutoTopUp",
  "setNarrateNew",
  "forgetBilling",
  "redeemCode",
  // The account (account/).
  "handleOf",
  "account",
  "checkHandle",
  "changeHandle",
  "setCredit",
  "profile",
  "deleteAccount",
]);

export default class Site extends WorkerEntrypoint<Env> {
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const person = url.searchParams.get("person") ?? "";
    const storyId = url.searchParams.get("story") ?? "";
    try {
      // POST /stories/:method with a JSON array of its arguments: the
      // story service as the app binds it, or (/stranger-stories/) as a
      // Worker whose binding does not name the app. A method's Response
      // is passed on as it comes; anything else is answered as JSON.
      const m = /^\/(stories|stranger-stories)\/(\w+)$/.exec(url.pathname);
      if (m !== null && STORY_METHODS.has(m[2]!)) {
        const service =
          m[1] === "stories" ? this.env.STORIES : this.env.STRANGER_STORIES;
        const args = await request.json<unknown[]>();
        const method = (
          service as unknown as Record<
            string,
            (...a: unknown[]) => Promise<unknown>
          >
        )[m[2]!]!;
        const answer = await method(...args);
        return answer instanceof Response
          ? answer
          : Response.json(answer ?? null);
      }
      if (url.pathname === "/rpc/explainers") {
        return Response.json(await this.env.VIEWER.explainers(person));
      }
      if (url.pathname === "/rpc/has") {
        return Response.json(await this.env.VIEWER.has(person, storyId));
      }
      if (url.pathname === "/rpc/latest") {
        return Response.json(await this.env.VIEWER.latest(person));
      }
      if (url.pathname === "/rpc/viewerState") {
        return Response.json(
          await this.env.VIEWER.viewerState(person, storyId),
        );
      }
      if (url.pathname === "/auth/visitor") {
        return Response.json(
          await this.env.AUTH.siteVisitor(url.searchParams.get("token") ?? ""),
        );
      }
      if (url.pathname === "/auth/close") {
        return Response.json(
          await this.env.AUTH.closeAccount(url.searchParams.get("token") ?? ""),
        );
      }
      if (url.pathname === "/auth/census") {
        return Response.json(await this.env.AUTH.census());
      }
      if (url.pathname === "/stranger") {
        return Response.json(await this.env.STRANGER.explainers(person));
      }
      if (url.pathname === "/live") {
        return await this.#live(url, person, storyId);
      }
      return await this.env.VIEWER.fetch(request);
    } catch (error) {
      return new Response(`refused: ${String(error)}`, { status: 403 });
    }
  }

  /** Opens a viewer's socket through the binding, as the app would. */
  async #live(url: URL, person: string, storyId: string): Promise<Response> {
    const r = await this.env.VIEWER.fetch(
      `http://app/api/sessions/${storyId}/live`,
      {
        headers: {
          upgrade: "websocket",
          origin: url.searchParams.get("origin") ?? "",
          "x-vizmode-person": person,
        },
      },
    );
    const socket = r.webSocket;
    socket?.accept();
    socket?.close();
    return Response.json({ status: r.status, opened: socket !== null });
  }
}
