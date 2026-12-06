/**
 * A Worker bound to vizmode-auth's RPC without naming itself in the
 * binding's props, as any other Worker of the account could be: the
 * test asks it to call validateToken, which must refuse it.
 */

import { WorkerEntrypoint } from "cloudflare:workers";

interface Env {
  readonly AUTH: Service & {
    validateToken(resource: string, token: string): Promise<unknown>;
  };
}

export default class Intruder extends WorkerEntrypoint<Env> {
  override async fetch(): Promise<Response> {
    try {
      await this.env.AUTH.validateToken("http://localhost:8787/mcp", "x");
      return new Response("answered");
    } catch (error) {
      return new Response(`refused: ${String(error)}`, { status: 403 });
    }
  }
}
