/**
 * A smoke test of production that needs no account and no secrets: the
 * site's pages answer, the authorization server's metadata offers the
 * jwt-bearer grant, the MCP endpoint turns away a request with no token
 * and says where its metadata is, and a story from the gallery has a
 * share card of the size link previews ask for. It only reads.
 *
 *   node packages/mcp/scripts/smoke.ts [--site https://vizmode.ai]
 *     [--mcp https://mcp.vizmode.ai] [--story <a story page's URL>]
 *
 * Without --story it takes the first story the gallery lists. Exits 1
 * if any check fails, after running them all. The nightly workflow
 * runs it.
 */

import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    site: { type: "string", default: "https://vizmode.ai" },
    mcp: { type: "string", default: "https://mcp.vizmode.ai" },
    story: { type: "string" },
  },
});
const site = args.site.replace(/\/$/, "");
const mcp = args.mcp.replace(/\/$/, "");

const JWT_BEARER = "urn:ietf:params:oauth:grant-type:jwt-bearer";

let failed = 0;

/** Runs one check, printing its result; a throw is its failure. */
async function check(name: string, body: () => Promise<string>): Promise<void> {
  try {
    console.log(`ok    ${name}: ${await body()}`);
  } catch (error) {
    failed += 1;
    console.log(
      `FAIL  ${name}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function fetchOnce(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
    headers: { "user-agent": "vizmode-smoke" },
    ...init,
  });
}

for (const p of ["/", "/gallery", "/standards", "/terms", "/privacy"]) {
  await check(`GET ${site}${p}`, async () => {
    const r = await fetchOnce(`${site}${p}`);
    if (r.status !== 200) {
      throw new Error(`${r.status}, not 200`);
    }
    return "200";
  });
}

await check("the authorization server's metadata", async () => {
  const r = await fetchOnce(`${site}/.well-known/oauth-authorization-server`);
  if (r.status !== 200) {
    throw new Error(`${r.status}, not 200`);
  }
  const meta = (await r.json()) as { grant_types_supported?: unknown };
  const grants = meta.grant_types_supported;
  if (!Array.isArray(grants) || !grants.includes(JWT_BEARER)) {
    throw new Error(
      `grant_types_supported lacks the jwt-bearer grant: ${JSON.stringify(grants)}`,
    );
  }
  return `parses, and offers ${grants.join(", ")}`;
});

await check(`${mcp} with no token`, async () => {
  // An MCP client's first request: initialize, posted.
  const r = await fetchOnce(`${mcp}/`, {
    method: "POST",
    headers: {
      "user-agent": "vizmode-smoke",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "vizmode-smoke", version: "1" },
      },
    }),
  });
  if (r.status !== 401) {
    throw new Error(`${r.status}, not 401`);
  }
  const www = r.headers.get("www-authenticate") ?? "";
  const metadata = /resource_metadata="([^"]+)"/.exec(www)?.[1];
  if (metadata === undefined) {
    throw new Error(`WWW-Authenticate names no resource_metadata: "${www}"`);
  }
  const m = await fetchOnce(metadata);
  const resource =
    m.status === 200
      ? ((await m.json()) as { resource?: unknown }).resource
      : undefined;
  if (typeof resource !== "string") {
    throw new Error(`${metadata} answers ${m.status} with no resource`);
  }
  return `401, pointing at ${metadata} (resource ${resource})`;
});

await check("a story's share card", async () => {
  let story = args.story;
  if (story === undefined) {
    const gallery = await (await fetchOnce(`${site}/gallery`)).text();
    const href = /href="(\/story\/[^"/?#]+)"/.exec(gallery)?.[1];
    if (href === undefined) {
      throw new Error("the gallery lists no story");
    }
    story = `${site}${href}`;
  }
  const r = await fetchOnce(story);
  if (r.status !== 200) {
    throw new Error(`${story} answers ${r.status}`);
  }
  const page = await r.text();
  const image =
    /<meta property="og:image" content="([^"]+)"/.exec(page)?.[1] ?? null;
  if (image === null) {
    throw new Error(`${story} has no og:image`);
  }
  const card = await fetchOnce(image);
  const bytes = new Uint8Array(await card.arrayBuffer());
  // A PNG's signature, then its IHDR chunk: width and height, big-endian.
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (card.status !== 200 || !signature.every((b, i) => bytes[i] === b)) {
    throw new Error(`${image} answers ${card.status}, not a PNG`);
  }
  const view = new DataView(bytes.buffer);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (width !== 1200 || height !== 630) {
    throw new Error(`${image} is ${width}×${height}, not 1200×630`);
  }
  return `${story} has og:image ${image}, a 1200×630 PNG`;
});

if (failed > 0) {
  console.log(
    `\nvizmode smoke: ${failed} check${failed === 1 ? "" : "s"} failed`,
  );
  process.exit(1);
}
console.log("\nvizmode smoke: every check passed");
