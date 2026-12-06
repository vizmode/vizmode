/**
 * The service end to end, in workerd with the Worker's own config:
 * Claude's side through the MCP SDK's client over Streamable HTTP, and
 * a viewer's through its page's API and WebSocket.
 *
 * It runs under wrangler's test harness rather than vitest-pool-workers.
 * The latest pool (0.23) pins wrangler 4.124 and a workerd of August,
 * older than the wrangler 4.171 and workerd this package runs and step 1
 * measured under, and it wants vitest, where the workspace runs every
 * test with node:test. The harness runs the real wrangler.jsonc in the
 * same workerd as `pnpm dev`, from node:test, and the requests are the
 * ones a client sends, through the Worker, its Durable Objects and its
 * engine isolates.
 *
 * Nothing may reach the network: VIZMODE_NO_NETWORK makes the Worker's
 * fetch refuse any address but its own and log that it did (net.ts),
 * and every test ends by finding no such line. The isolates have no
 * network at all. Speech is off, with a test that it is refused when on.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, suite, test } from "node:test";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import { NETWORK_REFUSED } from "../src/util/net.ts";

const config = new URL("../wrangler.jsonc", import.meta.url);
const built = fs.existsSync(new URL("../dist/builds.txt", import.meta.url));

interface Content {
  readonly type: string;
  readonly text?: string;
  readonly data?: string;
}

async function harness(
  vars: Record<string, string> = {},
): Promise<{ server: TestHarness; url: URL }> {
  const server = createTestHarness({
    workers: [
      {
        configPath: config,
        vars: { VIZMODE_NO_NETWORK: "1", VIZMODE_TTS: "off", ...vars },
        // Over whatever .dev.vars holds: no key, no speech.
        secrets: { ELEVENLABS_API_KEY: "" },
      },
    ],
  });
  const { url } = await server.listen();
  return { server, url };
}

/** Lines the network guard logged: a test that reached for the network. */
function refused(server: TestHarness): string[] {
  return server
    .getLogs()
    .map((l) => JSON.stringify(l))
    .filter((l) => l.includes(NETWORK_REFUSED));
}

async function connect(url: URL): Promise<Client> {
  const client = new Client({ name: "claude-code", version: "0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", url)));
  return client;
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

/** A viewer's live socket, and the messages it has had. */
async function viewer(
  url: URL,
  id: string,
): Promise<{ socket: WebSocket; messages: { type: string }[] }> {
  const live = new URL(`/api/sessions/${id}/live`, url);
  live.protocol = "ws:";
  const socket = new WebSocket(live);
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

void suite(
  "vizmode-mcp in workerd",
  { skip: !built && "run pnpm build first" },
  () => {
    let server: TestHarness;
    let url: URL;

    before(async () => {
      ({ server, url } = await harness());
    });

    after(async () => {
      await server?.close();
    });

    void test("commits, checks, reads out, frames and films over MCP, and a viewer receives the beat", async () => {
      const client = await connect(url);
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
        const empty = await call(client, "scene_get");
        const id = sessionOf(empty.text);
        assert.match(empty.text, /empty session: no beats yet/);

        const v = await viewer(url, id);
        const checked = await call(client, "scene_check", BEAT);
        assert.equal(checked.isError, false, checked.text);
        pngOf(checked.content);
        assert.equal(v.messages.length, 0, "a check is shown to no viewer");

        const rejected = await call(client, "scene_beat", {
          script: [{ say: "Nothing." }, { add: { id: "x", use: "Nope" } }],
        });
        assert.equal(rejected.isError, true);
        assert.match(rejected.text, /Nope/);

        const committed = await call(client, "scene_beat", BEAT);
        assert.equal(committed.isError, false, committed.text);
        assert.match(committed.text, /committed b1/);
        assert.equal(
          committed.structured?.["viewer"],
          new URL(`/s/${id}?beat=b1`, url).toString(),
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

        // What the viewer page loads first, and the page itself.
        const state = (await (
          await fetch(new URL(`/api/sessions/${id}`, url))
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
        const page = await fetch(new URL(`/s/${id}`, url));
        assert.equal(page.status, 200);
        assert.match(await page.text(), /<script/);
        v.socket.close();
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(server), []);
    });

    void test("each conversation has its explainer, and scene_open moves one to another's", async () => {
      const one = await connect(url);
      const two = await connect(url);
      try {
        const first = sessionOf((await call(one, "scene_get")).text);
        const second = sessionOf((await call(two, "scene_get")).text);
        assert.notEqual(first, second, "two conversations, two explainers");
        await call(one, "scene_beat", BEAT);
        const opened = await call(two, "scene_open", { session: first });
        assert.equal(opened.isError, false, opened.text);
        assert.match(opened.text, /reopened: 1 turns/);
        assert.equal(sessionOf((await call(two, "scene_get")).text), first);
        const none = await call(two, "scene_open", { session: "no-such-one" });
        assert.equal(none.isError, true);
        assert.equal(
          sessionOf((await call(two, "scene_get")).text),
          first,
          "a name that is not the person's moves nothing",
        );
      } finally {
        await one.close();
        await two.close();
      }
      assert.deepEqual(refused(server), []);
    });

    void test("a story with its own components is the same after its object is evicted", async () => {
      const client = await connect(url);
      try {
        const ring = `
import { component, z, circle, group } from "vizmode";
export default component({
  props: z.object({ names: z.array(z.string()) }),
  arrivals: (p) => (Array.isArray(p?.names) ? p.names : undefined),
  render: (p) => group(p.names.map((n, i) =>
    circle(0.3, { key: n, at: [i - (p.names.length - 1) / 2, 0] }))),
});`;
        const committed = await call(client, "scene_beat", {
          library: { Ring: ring },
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
        await server.getWorker().evictDurableObject("StoryDomain", {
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
      assert.deepEqual(refused(server), []);
    });

    void test("a hibernated story wakes to a viewer's event, which Claude then reads", async () => {
      const client = await connect(url);
      try {
        const id = sessionOf((await call(client, "scene_beat", BEAT)).text);
        const v = await viewer(url, id);
        const worker = server.getWorker();
        await worker.evictDurableObject("StoryDomain", {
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
      assert.deepEqual(refused(server), []);
    });
  },
);

void suite(
  "the network guard",
  { skip: !built && "run pnpm build first" },
  () => {
    void test("refuses speech when a key is set, and says so in the log", async () => {
      const { server, url } = await harness({ VIZMODE_TTS: "" });
      try {
        await server.update((o) => ({
          workers: o.workers.map((w) =>
            "configPath" in w
              ? { ...w, secrets: { ELEVENLABS_API_KEY: "not-a-key" } }
              : w,
          ),
        }));
        const client = await connect(url);
        try {
          await call(client, "scene_beat", BEAT);
          await until(() => refused(server).length > 0, "the guard's line");
        } finally {
          await client.close();
        }
      } finally {
        await server.close();
      }
    });
  },
);
