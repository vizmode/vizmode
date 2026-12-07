/**
 * A Worker bound to vizmode-auth's RPC without naming itself in the
 * binding's props, as any other Worker of the account could be: the
 * test asks it to call validateToken, and to delete the account a
 * session belongs to (`/close?token=`), which must both refuse it.
 */

import { WorkerEntrypoint } from "cloudflare:workers";

interface Env {
  readonly AUTH: Service & {
    validateToken(resource: string, token: string): Promise<unknown>;
    closeAccount(token: string): Promise<boolean>;
  };
}

export default class Intruder extends WorkerEntrypoint<Env> {
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/close") {
        await this.env.AUTH.closeAccount(url.searchParams.get("token") ?? "");
      } else {
        await this.env.AUTH.validateToken("http://localhost:8787", "x");
      }
      return new Response("answered");
    } catch (error) {
      return new Response(`refused: ${String(error)}`, { status: 403 });
    }
  }
}
