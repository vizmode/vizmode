/**
 * What the web app at vizmode.ai calls to show a person their stories,
 * over a service binding to this named entrypoint; nothing on the
 * network reaches it. The app signs the person in (vizmode-auth's
 * session on the apex) and names them by their person id, which this
 * entrypoint takes on trust: only a Worker whose binding says it is
 * the app may call, since only a Worker's own configuration can set a
 * binding's props:
 *
 *   "services": [{ "binding": "VIEWER", "service": "vizmode-mcp",
 *                  "entrypoint": "ViewerRpc",
 *                  "props": { "caller": "vizmode" } }]
 *
 * The typed methods answer what a page needs to render. `fetch` serves
 * the viewer API's paths exactly as they were served on this Worker's
 * own origin, `/api/explainers` and `/api/sessions/:id/...` (the state,
 * the live socket's upgrade, assets by the explainer's index of the
 * keys it holds (#77), the exported page and the poster), for the
 * person named in the `x-vizmode-person` header, so the app forwards
 * those requests as they come once it knows who sent them. A socket
 * opens only from a page on VIZMODE_APP_ORIGIN.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import * as StoryClient from "../story/story-client.ts";
import { HttpError, toHttpErrorResponse } from "../util/http.ts";
import type { ExplainerSummary, ExplainerSummaryPage } from "./viewer-api.ts";
import * as ViewerApi from "./viewer-api.ts";

/** The header naming the signed-in person on a request to `fetch`. */
export const PERSON_HEADER = "x-vizmode-person";

/** The one Worker allowed to call, as its binding's props name it. */
const CALLER = "vizmode";

/** A person id, as vizmode-auth makes them: 32 hex digits. */
const PERSON = /^[0-9a-f]{32}$/;

export type { ExplainerSummary };

export class ViewerRpc extends WorkerEntrypoint<Env, { caller?: string }> {
  #person(personId: string): { readonly studioId: string } {
    if (this.ctx.props.caller !== CALLER) {
      throw new HttpError(403, "not a caller of vizmode-mcp's viewer");
    }
    if (!PERSON.test(personId)) {
      throw new HttpError(400, "not a person id");
    }
    return { studioId: personId };
  }

  /**
   * One page of the person's explainers, newest first: the first page,
   * or the one after the page whose `next` is `cursor`.
   */
  async explainers(
    personId: string,
    cursor?: string,
  ): Promise<ExplainerSummaryPage> {
    return ViewerApi.explainers(
      this.env,
      this.#person(personId),
      typeof cursor === "string" ? { cursor } : {},
    );
  }

  /** One of the person's explainers, as their list shows it, or null. */
  async explainer(
    personId: string,
    storyId: string,
  ): Promise<ExplainerSummary | null> {
    return ViewerApi.explainer(this.env, this.#person(personId), storyId);
  }

  /** Whether the explainer by this name is the person's. */
  async has(personId: string, storyId: string): Promise<boolean> {
    return ViewerApi.has(this.env, this.#person(personId), storyId);
  }

  /** The person's latest explainer with a beat to show, or null. */
  async latest(personId: string): Promise<string | null> {
    return (await ViewerApi.latest(this.env, this.#person(personId))) ?? null;
  }

  /**
   * What a viewer page loads first, as `/api/sessions/:id` answers it;
   * null for an explainer that is not the person's.
   */
  async viewerState(
    personId: string,
    storyId: string,
  ): Promise<Record<string, unknown> | null> {
    const person = this.#person(personId);
    if (!(await ViewerApi.has(this.env, person, storyId))) {
      return null;
    }
    return StoryClient.viewerState(this.env, { storyId }, person);
  }

  /** The viewer API for the person in the `x-vizmode-person` header. */
  override async fetch(request: Request): Promise<Response> {
    try {
      const person = this.#person(request.headers.get(PERSON_HEADER) ?? "");
      return await ViewerApi.serve(
        this.env,
        person,
        request,
        this.env.VIZMODE_APP_ORIGIN,
      );
    } catch (error) {
      if (!(error instanceof HttpError)) {
        console.error(error);
      }
      return toHttpErrorResponse(error);
    }
  }
}
