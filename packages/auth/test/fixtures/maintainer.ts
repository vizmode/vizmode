/**
 * vizmode-mcp's side of the RPC, as far as the maintainer's routes use
 * it for auto-connect: props naming the caller `vizmode-mcp`. The test
 * registers and removes issuers through it, and finds and deletes the
 * accounts auto-connect made.
 */

import { WorkerEntrypoint } from "cloudflare:workers";

interface Env {
  readonly AUTH: Service & {
    registerIssuer(input: unknown): Promise<unknown>;
    removeIssuer(issuer: string): Promise<boolean>;
    listIssuers(): Promise<unknown>;
    membersByEmail(email: string): Promise<unknown>;
    closeMemberAccount(personId: string): Promise<boolean>;
    validateToken(resource: string, token: string): Promise<unknown>;
  };
}

export default class Maintainer extends WorkerEntrypoint<Env> {
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const body =
      request.method === "POST"
        ? await request.json<Record<string, string>>()
        : {};
    try {
      switch (url.pathname) {
        case "/register":
          return Response.json(await this.env.AUTH.registerIssuer(body));
        case "/remove":
          return Response.json(
            await this.env.AUTH.removeIssuer(body["issuer"]!),
          );
        case "/list":
          return Response.json(await this.env.AUTH.listIssuers());
        case "/members":
          return Response.json(
            await this.env.AUTH.membersByEmail(body["email"]!),
          );
        case "/close":
          return Response.json(
            await this.env.AUTH.closeMemberAccount(body["personId"]!),
          );
        case "/validate":
          return Response.json(
            await this.env.AUTH.validateToken(
              body["resource"]!,
              body["token"]!,
            ),
          );
        default:
          return new Response("no such path", { status: 404 });
      }
    } catch (error) {
      return new Response(`refused: ${String(error)}`, { status: 400 });
    }
  }
}
