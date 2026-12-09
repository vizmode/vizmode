/**
 * The grant store, reached as vizmode-auth's own OAUTH_KV, for tests
 * that must see or age what workers-oauth-provider keeps there: a
 * grant's record, read and written back whole.
 *
 *   GET  /?key=…   the value, as JSON, or null
 *   PUT  /?key=…   the body, kept as the value
 *   GET  /list?prefix=…   the keys under a prefix
 */

interface Env {
  readonly OAUTH_KV: KVNamespace;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/list") {
      const listed = await env.OAUTH_KV.list({
        prefix: url.searchParams.get("prefix") ?? "",
      });
      return Response.json(listed.keys.map((k) => k.name));
    }
    const key = url.searchParams.get("key") ?? "";
    if (request.method === "PUT") {
      await env.OAUTH_KV.put(key, await request.text());
      return new Response(null, { status: 204 });
    }
    return Response.json(await env.OAUTH_KV.get(key, { type: "json" }));
  },
};
