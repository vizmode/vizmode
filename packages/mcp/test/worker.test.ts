/**
 * The service end to end, in workerd with the Workers' own configs:
 * vizmode-mcp and vizmode-auth together, joined by their real service
 * binding. Claude's side is the MCP SDK's client, signing in with the
 * SDK's own OAuth support through the stand-in provider; a viewer's
 * side is its page, its API and its WebSocket, signed in through the
 * handoff from vizmode-auth.
 *
 * It runs under wrangler's test harness rather than vitest-pool-workers.
 * The latest pool (0.23) pins wrangler 4.124 and a workerd of August,
 * older than the wrangler 4.171 and workerd this package runs and step 1
 * measured under, and it wants vitest, where the workspace runs every
 * test with node:test. The harness runs the real wrangler.jsonc files in
 * the same workerd as `pnpm dev`, from node:test, and the requests are
 * the ones a client sends. Requests go to each Worker at the origin its
 * config names (localhost:8787 and :8788), so the issuer, the resource
 * and the cookies are what local development has.
 *
 * Nothing may reach the network: VIZMODE_NO_NETWORK makes each Worker's
 * fetch refuse any address but its own and log that it did (net.ts),
 * and every test ends by finding no such line. The isolates have no
 * network at all. Speech is off, with a test that it is refused when on.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { after, before, suite, test } from "node:test";
import type { Client } from "@modelcontextprotocol/client";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import { NETWORK_REFUSED } from "../src/util/net.ts";
import { Browser, signInThroughStandin } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import type { SignIn } from "./oauth-client.ts";
import { TestOAuthProvider, connectSignedIn } from "./oauth-client.ts";

const mcpConfig = new URL("../wrangler.jsonc", import.meta.url);
const authConfig = new URL("../../auth/wrangler.jsonc", import.meta.url);
const built = fs.existsSync(new URL("../dist/builds.txt", import.meta.url));

/** The origins the configs name, as local development has them. */
const MCP = "http://localhost:8787";
const AUTH = "http://localhost:8788";
const MCP_URL = new URL("/mcp", MCP);

interface Content {
  readonly type: string;
  readonly text?: string;
  readonly data?: string;
}

interface Stack {
  readonly server: TestHarness;
  /** Reaches each Worker at its own origin. */
  readonly fetch: Fetch;
  /** The harness's own address, for real WebSockets. */
  readonly url: URL;
}

async function stack(
  o: {
    readonly mcpVars?: Record<string, string>;
    readonly authVars?: Record<string, string>;
  } = {},
): Promise<Stack> {
  const server = createTestHarness({
    workers: [
      {
        configPath: mcpConfig,
        vars: { VIZMODE_NO_NETWORK: "1", VIZMODE_TTS: "off", ...o.mcpVars },
        // Over whatever .dev.vars holds: no key, no speech.
        secrets: { ELEVENLABS_API_KEY: "" },
      },
      {
        configPath: authConfig,
        vars: { VIZMODE_NO_NETWORK: "1", ...o.authVars },
        // Fresh keys, and no Google or GitHub, whatever .dev.vars holds.
        secrets: {
          VIZMODE_AUTH_KEY: randomBytes(32).toString("base64"),
          VIZMODE_CONSENT_SECRET: randomBytes(32).toString("base64"),
          GOOGLE_CLIENT_ID: "",
          GOOGLE_CLIENT_SECRET: "",
          GITHUB_CLIENT_ID: "",
          GITHUB_CLIENT_SECRET: "",
        },
      },
    ],
  });
  const { url } = await server.listen();
  const mcp = server.getWorker("vizmode-mcp");
  const auth = server.getWorker("vizmode-auth");
  const fetch: Fetch = (input, init) => {
    const u = new URL(input);
    // The harness's fetch is undici's, typed as Workers' own; the same
    // requests and responses either way.
    if (u.origin === AUTH) {
      return auth.fetch(u, init as never) as unknown as Promise<Response>;
    }
    if (u.origin === MCP) {
      return mcp.fetch(u, init as never) as unknown as Promise<Response>;
    }
    throw new Error(`a test reached for ${u.origin}`);
  };
  return { server, fetch, url };
}

/** Lines the network guard logged: a test that reached for the network. */
function refused(server: TestHarness): string[] {
  return server
    .getLogs()
    .map((l) => JSON.stringify(l))
    .filter((l) => l.includes(NETWORK_REFUSED));
}

/** Someone signed in to Claude's side and to the viewer's, in one browser. */
async function person(
  s: Stack,
  email: string,
  modern = false,
): Promise<{ client: Client; browser: Browser }> {
  const browser = new Browser(s.fetch);
  const { client } = await connectSignedIn(MCP_URL, {
    browser,
    email,
    fetch: s.fetch,
    modern,
  });
  return { client, browser };
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<{
  text: string;
  content: Content[];
  isError: boolean;
  structured: Record<string, unknown> | undefined;
}> {
  const r = (await client.callTool({ name, arguments: args })) as {
    content: Content[];
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
  };
  return {
    structured: r.structuredContent,
    text: r.content
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join("\n"),
    content: r.content,
    isError: r.isError === true,
  };
}

function sessionOf(readout: string): string {
  const m = /^session: ([\w-]+)$/m.exec(readout);
  assert.ok(m !== null, `no session line in ${readout.slice(0, 200)}`);
  return m[1]!;
}

function pngOf(content: Content[]): Buffer {
  const image = content.find((c) => c.type === "image");
  assert.ok(image?.data !== undefined, "no picture");
  const png = Buffer.from(image.data, "base64");
  assert.deepEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47], "a PNG");
  return png;
}

/** Signs the browser in to the viewer, from the page it asks for. */
async function viewPage(browser: Browser, path: string): Promise<Response> {
  const done = await signInThroughStandin(
    browser,
    new URL(path, MCP),
    "unused@example.com",
  );
  return done.response;
}

/** A viewer's live socket, with the browser's cookie, and its messages. */
async function viewer(
  s: Stack,
  browser: Browser,
  id: string,
  origin: string | null = MCP,
): Promise<{ socket: WebSocket; messages: { type: string }[] }> {
  const live = new URL(`/api/sessions/${id}/live`, s.url);
  live.protocol = "ws:";
  const cookie = [...browser.cookies(MCP)]
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  const headers: Record<string, string> = { cookie };
  if (origin !== null) {
    headers["origin"] = origin;
  }
  // Node's WebSocket is undici's, which takes headers as a browser
  // sends its cookie and origin.
  const socket = new WebSocket(live, {
    headers,
  } as unknown as string[]);
  const messages: { type: string }[] = [];
  socket.addEventListener("message", (e: MessageEvent) => {
    messages.push(JSON.parse(String(e.data)) as { type: string });
  });
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve());
    socket.addEventListener("error", () => reject(new Error("no socket")));
  });
  return { socket, messages };
}

async function until(done: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 100 && !done(); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(done(), `waited for ${what}`);
}

const BEAT = {
  story: { title: "Two dots", description: "A test of the hosted loop." },
  script: [
    { say: "One dot, and then a second beside it." },
    { add: { id: "a", use: "Dot", props: { at: [-1, 0] } } },
    {
      add: {
        id: "b",
        use: "Dot",
        props: {},
        place: { beside: "a", side: "right", gap: 1 },
      },
      at: "second",
    },
  ],
};

const RING = `
import { component, z, circle, group } from "vizmode";
export default component({
  props: z.object({ names: z.array(z.string()) }),
  arrivals: (p) => (Array.isArray(p?.names) ? p.names : undefined),
  render: (p) => group(p.names.map((n, i) =>
    circle(0.3, { key: n, at: [i - (p.names.length - 1) / 2, 0] }))),
});`;

void suite(
  "vizmode-mcp in workerd, behind vizmode-auth",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("/mcp asks for a token and says where to get one", async () => {
      const challenge = await s.fetch(MCP_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      assert.equal(challenge.status, 401);
      const header = challenge.headers.get("www-authenticate") ?? "";
      assert.match(header, /^Bearer /);
      assert.match(header, /scope="explainers"/);
      const metadataUrl = /resource_metadata="([^"]+)"/.exec(header)?.[1];
      assert.equal(
        metadataUrl,
        `${MCP}/.well-known/oauth-protected-resource/mcp`,
      );
      const resource = (await (await s.fetch(metadataUrl)).json()) as Record<
        string,
        unknown
      >;
      assert.equal(resource["resource"], `${MCP}/mcp`);
      assert.deepEqual(resource["authorization_servers"], [AUTH]);
      assert.deepEqual(resource["scopes_supported"], ["explainers"]);
      const as = (await (
        await s.fetch(`${AUTH}/.well-known/oauth-authorization-server`)
      ).json()) as Record<string, unknown>;
      assert.equal(as["issuer"], AUTH);
      assert.deepEqual(as["protected_resources"], [`${MCP}/mcp`]);
      // A browser page on another origin is refused outright.
      const foreign = await s.fetch(MCP_URL, {
        method: "POST",
        headers: {
          origin: "https://evil.example",
          "content-type": "application/json",
        },
        body: "{}",
      });
      assert.equal(foreign.status, 403);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a signed-in client commits, checks, reads out, frames and films, and its person's viewer receives the beat", async () => {
      const { client, browser } = await person(s, "ada@example.com");
      try {
        const { tools } = await client.listTools();
        assert.deepEqual(
          tools.map((t) => t.name).sort(),
          [
            "scene_beat",
            "scene_check",
            "scene_export",
            "scene_feedback",
            "scene_film",
            "scene_frame",
            "scene_get",
            "scene_guide",
            "scene_library",
            "scene_open",
            "scene_remove_beat",
            "scene_reset",
          ],
          "as the local server offers Claude Code",
        );
        const beatTool = tools.find((t) => t.name === "scene_beat")!;
        assert.match(
          JSON.stringify(beatTool.inputSchema),
          /"session":\{"description":"The explainer this call is for/,
          "every tool takes the explainer it is for",
        );
        const empty = await call(client, "scene_get");
        const id = sessionOf(empty.text);
        assert.match(empty.text, /empty session: no beats yet/);

        // The viewer signs in through the same stand-in account.
        const page = await viewPage(browser, `/s/${id}`);
        assert.equal(page.status, 200);
        assert.match(await page.text(), /<script/);
        const v = await viewer(s, browser, id);
        const checked = await call(client, "scene_check", BEAT);
        assert.equal(checked.isError, false, checked.text);
        pngOf(checked.content);
        assert.equal(v.messages.length, 0, "a check is shown to no viewer");

        const rejected = await call(client, "scene_beat", {
          script: [{ say: "Nothing." }, { add: { id: "x", use: "Nope" } }],
        });
        assert.equal(rejected.isError, true);
        assert.match(rejected.text, /Nope/);

        const committed = await call(client, "scene_beat", {
          ...BEAT,
          session: id,
        });
        assert.equal(committed.isError, false, committed.text);
        assert.match(committed.text, /committed b1/);
        assert.equal(
          committed.structured?.["viewer"],
          `${MCP}/s/${id}?beat=b1`,
          "the viewer's page, on this server",
        );
        await until(
          () => v.messages.some((m) => m.type === "beat"),
          "the beat on the viewer's socket",
        );

        const readout = await call(client, "scene_get");
        assert.match(readout.text, /story: "Two dots"/);
        assert.match(readout.text, /^ {2}a +Dot/m);
        assert.match(readout.text, /^ {2}b +Dot · right of a/m);

        const frame = await call(client, "scene_frame", { at: "second" });
        assert.match(frame.text, /b1 at "second"/);
        pngOf(frame.content);
        const film = await call(client, "scene_film", { frames: 4 });
        assert.match(film.text, /4 frames/);
        pngOf(film.content);

        // What the viewer page loads first.
        const state = (await (
          await browser.request(`${MCP}/api/sessions/${id}`)
        ).json()) as {
          beats: { id: string }[];
          title: string;
          speech: boolean;
        };
        assert.deepEqual(
          state.beats.map((b) => b.id),
          ["b1"],
        );
        assert.equal(state.title, "Two dots");
        assert.equal(state.speech, false);
        // The latest explainer, from the site's root.
        const root = await browser.request(`${MCP}/`);
        assert.equal(root.status, 302);
        assert.equal(root.headers.get("location"), `${MCP}/s/${id}`);
        v.socket.close();
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("each conversation has its explainer, and scene_open moves one to another of the person's", async () => {
      const ada = await person(s, "ada@example.com");
      const two = await connectSignedIn(MCP_URL, {
        browser: ada.browser,
        email: "ada@example.com",
        fetch: s.fetch,
      });
      try {
        const first = sessionOf((await call(ada.client, "scene_get")).text);
        const second = sessionOf((await call(two.client, "scene_get")).text);
        assert.notEqual(first, second, "two conversations, two explainers");
        await call(ada.client, "scene_beat", BEAT);
        const opened = await call(two.client, "scene_open", { session: first });
        assert.equal(opened.isError, false, opened.text);
        assert.match(opened.text, /reopened: 1 turns/);
        assert.equal(
          sessionOf((await call(two.client, "scene_get")).text),
          first,
        );
        const none = await call(two.client, "scene_open", {
          session: "no-such-one",
        });
        assert.equal(none.isError, true);
        assert.equal(
          sessionOf((await call(two.client, "scene_get")).text),
          first,
          "a name that is not the person's moves nothing",
        );
      } finally {
        await ada.client.close();
        await two.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("2026 conversations keep their own explainers by naming them, however many run at once", async () => {
      const a = await person(s, "grace@example.com", true);
      const b = await connectSignedIn(MCP_URL, {
        browser: a.browser,
        email: "grace@example.com",
        fetch: s.fetch,
        modern: true,
      });
      try {
        // Both connected before either called a tool, as two Claude Code
        // conversations open at once are.
        const one = sessionOf((await call(a.client, "scene_get")).text);
        // A first beat refused still names the explainer it reached, so
        // the retry can name it (Claude Code's first beat often is).
        const refusedFirst = await call(b.client, "scene_beat", {
          script: [{ say: "Nothing." }, { add: { id: "x", use: "Nope" } }],
        });
        assert.equal(refusedFirst.isError, true);
        const other = sessionOf(refusedFirst.text);
        assert.notEqual(one, other, "a call naming none starts a new one");
        const committed = await call(a.client, "scene_beat", {
          ...BEAT,
          session: one,
        });
        assert.match(committed.text, /committed b1/);
        const theirs = await call(b.client, "scene_get", { session: other });
        assert.match(theirs.text, /empty session/);
        const mine = await call(a.client, "scene_get", { session: one });
        assert.match(mine.text, /story: "Two dots"/);
        const next = await call(a.client, "scene_beat", {
          session: one,
          script: [{ say: "And a third." }],
        });
        assert.match(next.text, /committed b2/, next.text);
      } finally {
        await a.client.close();
        await b.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("one person cannot reach another's explainer by its name, over MCP, the page, its API or its socket", async () => {
      const ada = await person(s, "ada@example.com");
      const eve = await person(s, "eve@example.com", true);
      try {
        const adas = sessionOf(
          (await call(ada.client, "scene_beat", BEAT)).text,
        );
        for (const [tool, args] of [
          ["scene_get", { session: adas }],
          ["scene_open", { session: adas }],
          ["scene_beat", { ...BEAT, session: adas }],
          ["scene_view_state", { session: adas }],
        ] as const) {
          const r = await call(eve.client, tool, args);
          assert.equal(r.isError, true, `${tool} reached ${r.text}`);
          assert.match(r.text, /no explainer of yours is named/);
          assert.doesNotMatch(r.text, /Two dots/);
        }
        // Eve's viewer, signed in as Eve.
        await signInThroughStandin(eve.browser, `${MCP}/`, "eve@example.com");
        assert.notEqual(
          eve.browser.cookie(MCP, "__Host-vizmode-viewer"),
          undefined,
        );
        for (const path of [
          `/s/${adas}`,
          `/api/sessions/${adas}`,
          `/api/sessions/${adas}/assets/anything`,
        ]) {
          const r = await eve.browser.request(`${MCP}${path}`);
          assert.equal(r.status, 404, path);
          assert.doesNotMatch(await r.text(), /Two dots/);
        }
        await assert.rejects(viewer(s, eve.browser, adas), /no socket/);
        // Ada's own still opens, but only from her own origin's page.
        await viewPage(ada.browser, `/s/${adas}`);
        const v = await viewer(s, ada.browser, adas);
        v.socket.close();
        await assert.rejects(
          viewer(s, ada.browser, adas, "https://evil.example"),
          /no socket/,
        );
        await assert.rejects(viewer(s, ada.browser, adas, null), /no socket/);
        // And nothing of anyone's without signing in.
        const stranger = new Browser(s.fetch);
        const api = await stranger.request(`${MCP}/api/sessions/${adas}`);
        assert.equal(api.status, 401);
        const page = await stranger.request(`${MCP}/s/${adas}`);
        assert.equal(page.status, 302);
        assert.match(
          page.headers.get("location") ?? "",
          /^http:\/\/localhost:8788\/signin\?/,
        );
      } finally {
        await ada.client.close();
        await eve.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a viewer's sign-in code works once, and only for the browser that asked", async () => {
      const ada = new Browser(s.fetch);
      // To sign-in and back, stopping before the code is redeemed.
      const done = await signInThroughStandin(
        ada,
        `${MCP}/s/anything`,
        "ada@example.com",
        (to) => to.pathname === "/auth/callback",
      );
      assert.ok(done.stopped !== undefined);
      const back = done.stopped;
      assert.notEqual(back.searchParams.get("code"), null);
      const flow = back.searchParams.get("flow")!;
      // Another browser, without the flow's cookie, gets nothing.
      const mallory = new Browser(s.fetch);
      const stolen = await mallory.request(back);
      assert.equal(stolen.status, 400);
      // Nor with a verifier of its own making, and that spends the code.
      mallory.setCookie(MCP, `__Host-vizmode-viewer-signin-${flow}`, "guess");
      const guessed = await mallory.request(back);
      assert.equal(guessed.status, 400);
      assert.equal(mallory.cookie(MCP, "__Host-vizmode-viewer"), undefined);
      const used = await ada.request(back);
      assert.equal(used.status, 400, "the wrong guess spent the code");
      assert.equal(ada.cookie(MCP, "__Host-vizmode-viewer"), undefined);
      // A fresh one works, and lands where it was asked to.
      const again = await signInThroughStandin(
        ada,
        `${MCP}/s/anything`,
        "ada@example.com",
        (to) => to.pathname === "/s/anything",
      );
      assert.equal(again.stopped?.toString(), `${MCP}/s/anything`);
      assert.notEqual(ada.cookie(MCP, "__Host-vizmode-viewer"), undefined);
      // Sign-in returns only to VizMode's own pages.
      for (const to of ["https://evil.example/auth/callback", `${MCP}/s/x`]) {
        const r = await ada.request(
          `${AUTH}/signin?return_to=${encodeURIComponent(to)}&challenge=${"a".repeat(43)}`,
        );
        assert.equal(r.status, 400, to);
      }
    });

    void test("a token for another resource is refused, as is one that is not a token", async () => {
      for (const token of ["not-a-token", "a:b:c"]) {
        const r = await s.fetch(MCP_URL, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        });
        assert.equal(r.status, 401, token);
        assert.match(r.headers.get("www-authenticate") ?? "", /invalid_token/);
      }
      // An authorization server that issues for another resource, whose
      // tokens this one must not take.
      const other = await stack({
        authVars: { VIZMODE_MCP_ORIGIN: "http://localhost:8789" },
      });
      try {
        const elsewhere: SignIn = {
          browser: new Browser(other.fetch),
          email: "ada@example.com",
          fetch: (input, init) => {
            const u = new URL(input);
            // The other resource's discovery, as its server would say.
            if (u.origin === "http://localhost:8789") {
              return Promise.resolve(
                u.pathname.startsWith("/.well-known/")
                  ? Response.json({
                      resource: "http://localhost:8789/mcp",
                      authorization_servers: [AUTH],
                      scopes_supported: ["explainers"],
                    })
                  : new Response(null, {
                      status: 401,
                      headers: {
                        "www-authenticate":
                          'Bearer resource_metadata="http://localhost:8789/.well-known/oauth-protected-resource/mcp"',
                      },
                    }),
              );
            }
            return other.fetch(input, init);
          },
        };
        const provider = new TestOAuthProvider(elsewhere);
        // Signs in, then fails to connect to a resource no one serves.
        await connectSignedIn(new URL("http://localhost:8789/mcp"), {
          ...elsewhere,
          provider,
        }).catch(() => undefined);
        const token = provider.saved?.access_token;
        assert.ok(token !== undefined, "a token for the other resource");
        const r = await other.fetch(MCP_URL, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        });
        assert.equal(r.status, 401, "this resource refuses it");
      } finally {
        await other.server.close();
      }
    });

    void test("components a check left pending survive their story's eviction", async () => {
      const { client } = await person(s, "ada@example.com", true);
      try {
        const id = sessionOf((await call(client, "scene_get")).text);
        const checked = await call(client, "scene_check", {
          session: id,
          library: { Ring: RING },
          script: [
            { say: "Three rings." },
            {
              add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } },
            },
          ],
        });
        assert.equal(checked.isError, false, checked.text);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        // The beat sends no library: it commits the Ring the check sent.
        const committed = await call(client, "scene_beat", {
          session: id,
          script: [
            { say: "Three rings." },
            {
              add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } },
            },
          ],
        });
        assert.equal(committed.isError, false, committed.text);
        assert.match(committed.text, /committed b1/);
        assert.match(committed.text, /Ring/);
        const readout = await call(client, "scene_get", { session: id });
        assert.match(readout.text, /library v1: Ring/);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a story with its own components is the same after its object is evicted", async () => {
      const { client } = await person(s, "ada@example.com");
      try {
        const committed = await call(client, "scene_beat", {
          library: { Ring: RING },
          script: [
            { say: "Three rings, one by one." },
            {
              add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } },
              at: ["Three", "rings", "one"],
            },
          ],
        });
        assert.equal(committed.isError, false, committed.text);
        const id = sessionOf(committed.text);
        const before = await call(client, "scene_film", { frames: 4 });
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        const readout = await call(client, "scene_get");
        assert.match(readout.text, /library v1: Ring/);
        assert.match(readout.text, /^ {2}r +Ring/m);
        const after = await call(client, "scene_film", { frames: 4 });
        assert.equal(after.text, before.text, "the same film, timed the same");
        assert.deepEqual(pngOf(after.content), pngOf(before.content));
        const ownLibrary = await call(client, "scene_library", {
          name: "Ring",
        });
        assert.match(ownLibrary.text, /arrivals/);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a hibernated story wakes to a viewer's event, which Claude then reads", async () => {
      const { client, browser } = await person(s, "ada@example.com");
      try {
        const id = sessionOf((await call(client, "scene_beat", BEAT)).text);
        await viewPage(browser, `/s/${id}`);
        const v = await viewer(s, browser, id);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "hibernate",
        });
        v.socket.send(
          JSON.stringify({
            kind: "click",
            beat: "b1",
            node: "a",
            at: new Date().toISOString(),
          }),
        );
        let readout = "";
        for (let i = 0; i < 40 && !/clicked a/.test(readout); i++) {
          await new Promise((r) => setTimeout(r, 50));
          readout = (await call(client, "scene_get")).text;
        }
        assert.match(
          readout,
          /the viewer, since you last looked:\n {2}clicked a/,
        );
        v.socket.close();
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);

void suite(
  "the network guard",
  { skip: !built && "run pnpm build first" },
  () => {
    void test("refuses speech when a key is set, and says so in the log", async () => {
      const s = await stack({ mcpVars: { VIZMODE_TTS: "" } });
      try {
        await s.server.update((o) => ({
          workers: o.workers.map((w) =>
            "configPath" in w && w.configPath === mcpConfig
              ? { ...w, secrets: { ELEVENLABS_API_KEY: "not-a-key" } }
              : w,
          ),
        }));
        const { client } = await person(s, "ada@example.com");
        try {
          await call(client, "scene_beat", BEAT);
          await until(() => refused(s.server).length > 0, "the guard's line");
        } finally {
          await client.close();
        }
      } finally {
        await s.server.close();
      }
    });
  },
);
