/**
 * The site's side of the RPC, as the `vizmode` Worker binds it: props
 * naming the caller `vizmode`. The test asks it whose a session cookie
 * is, and asks it to call a method that is vizmode-mcp's alone.
 */

import { WorkerEntrypoint } from "cloudflare:workers";

interface Env {
  readonly AUTH: Service & {
    siteVisitor(token: string): Promise<unknown>;
    viewer(token: string): Promise<unknown>;
  };
}

export default class Site extends WorkerEntrypoint<Env> {
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const token = url.searchParams.get("token") ?? "";
    try {
      const answer =
        url.pathname === "/viewer"
          ? await this.env.AUTH.viewer(token)
          : await this.env.AUTH.siteVisitor(token);
      return Response.json(answer);
    } catch (error) {
      return new Response(`refused: ${String(error)}`, { status: 403 });
    }
  }
}
