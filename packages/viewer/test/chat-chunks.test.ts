/**
 * How the in-chat view gets its chunks (chat-chunks.ts): from the site
 * while it serves them whole, and through the host otherwise, in pieces
 * that must fit together.
 */

import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { afterEach, suite, test } from "node:test";
import zlib from "node:zlib";
import type { App } from "@modelcontextprotocol/ext-apps";
import { chatChunks } from "../src/chat-chunks.ts";

/** Bytes, and the chunk file name their digest gives them. */
function chunk(family: string, size: number): { file: string; bytes: Buffer } {
  const bytes = randomBytes(size);
  const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  return { file: `${family}-${digest}.bin`, bytes };
}

/**
 * A host forwarding scene_view_chunk to a server holding `held`, which
 * answers in pieces of `step` bytes, as core's tool does; `spoil`
 * changes a piece's answer.
 */
function host(
  held: Map<string, Buffer>,
  step = 96 * 1024,
  spoil?: (offset: number, a: { size: number; data: string }) => unknown,
) {
  const calls: { file: string; offset: number; encoding: string }[] = [];
  const app = {
    getHostCapabilities: () => undefined,
    callServerTool: (call: {
      name: string;
      arguments: { file: string; offset: number; encoding: string };
    }) => {
      assert.equal(call.name, "scene_view_chunk");
      const a = call.arguments;
      calls.push(a);
      const raw = held.get(a.file);
      if (raw === undefined) {
        return Promise.resolve({
          isError: true,
          content: [{ type: "text", text: `no chunk ${a.file}` }],
        });
      }
      const bytes = a.encoding === "gzip" ? zlib.gzipSync(raw) : raw;
      const answer = {
        size: bytes.length,
        data: bytes.subarray(a.offset, a.offset + step).toString("base64"),
      };
      return Promise.resolve({
        content: [{ type: "text", text: "ok" }],
        structuredContent: spoil?.(a.offset, answer) ?? answer,
      });
    },
  } as unknown as App;
  return { app, calls };
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** A site serving `held` under /viewer/lib/, or failing as `fail` says. */
function site(held: Map<string, Buffer>, fail?: () => Response | never) {
  const asked: string[] = [];
  globalThis.fetch = (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : input.toString();
    asked.push(url);
    if (fail !== undefined) {
      return Promise.resolve().then(fail);
    }
    const file = url.split("/viewer/lib/")[1] ?? "";
    const bytes = held.get(file);
    return Promise.resolve(
      bytes === undefined
        ? new Response("", { status: 404 })
        : new Response(new Uint8Array(bytes)),
    );
  };
  return asked;
}

void suite("the in-chat view's chunks", () => {
  void test("come from the site when it serves them, and the host is never asked", async () => {
    const fonts = chunk("fonts", 300_000);
    const held = new Map([[fonts.file, fonts.bytes]]);
    const asked = site(held);
    const { app, calls } = host(held);
    const notes: string[] = [];
    const get = chatChunks(app, "https://vizmode.example", (l) =>
      notes.push(l),
    );
    const bytes = await get(fonts.file);
    assert.deepEqual(Buffer.from(bytes), fonts.bytes);
    assert.deepEqual(asked, [
      `https://vizmode.example/viewer/lib/${fonts.file}`,
    ]);
    assert.deepEqual(calls, []);
    assert.match(notes[0]!, /from the site in \d+ ms$/);
  });

  void test("come through the host, gzipped and in pieces, once the site fails, and the site is not tried again", async () => {
    const fonts = chunk("fonts", 700_000);
    const math = chunk("math", 250_000);
    const held = new Map([
      [fonts.file, fonts.bytes],
      [math.file, math.bytes],
    ]);
    const asked = site(held, () => {
      throw new TypeError("Failed to fetch");
    });
    const { app, calls } = host(held);
    const notes: string[] = [];
    const get = chatChunks(app, "https://vizmode.example", (l) =>
      notes.push(l),
    );
    assert.deepEqual(Buffer.from(await get(fonts.file)), fonts.bytes);
    assert.deepEqual(Buffer.from(await get(math.file)), math.bytes);
    assert.equal(asked.length, 1);
    // Random bytes do not compress: 700 KB is eight pieces of 96 KB.
    assert.equal(calls.filter((c) => c.file === fonts.file).length, 8);
    assert.ok(calls.every((c) => c.encoding === "gzip"));
    assert.equal(notes.filter((l) => /did not serve it/.test(l)).length, 1);
    assert.match(notes.at(-1)!, /^chunk math-.* through the host in \d+ ms$/);
  });

  void test("a site that serves other bytes than the name's is not believed", async () => {
    const fonts = chunk("fonts", 1000);
    const held = new Map([[fonts.file, fonts.bytes]]);
    site(new Map([[fonts.file, Buffer.from("not the fonts")]]));
    const { app } = host(held);
    const notes: string[] = [];
    const get = chatChunks(app, "https://vizmode.example", (l) =>
      notes.push(l),
    );
    assert.deepEqual(Buffer.from(await get(fonts.file)), fonts.bytes);
    assert.match(notes[0]!, /arrived damaged/);
  });

  void test("with no site, only the host is asked", async () => {
    const fonts = chunk("fonts", 1000);
    const held = new Map([[fonts.file, fonts.bytes]]);
    const asked = site(held);
    const { app } = host(held);
    const get = chatChunks(app, null, () => undefined);
    assert.deepEqual(Buffer.from(await get(fonts.file)), fonts.bytes);
    assert.deepEqual(asked, []);
  });

  void test("a host that reports the origins it allows, without the site, is not tried against it", async () => {
    const fonts = chunk("fonts", 1000);
    const held = new Map([[fonts.file, fonts.bytes]]);
    const asked = site(held);
    const { app } = host(held);
    (
      app as unknown as { getHostCapabilities: () => unknown }
    ).getHostCapabilities = () => ({
      sandbox: { csp: { connectDomains: [] } },
    });
    const get = chatChunks(app, "https://vizmode.example", () => undefined);
    assert.deepEqual(Buffer.from(await get(fonts.file)), fonts.bytes);
    assert.deepEqual(asked, []);
  });

  void test("pieces that do not fit together, or a chunk the server lacks, fail rather than make something", async () => {
    const fonts = chunk("fonts", 300_000);
    const held = new Map([[fonts.file, fonts.bytes]]);
    const short = host(held, 96 * 1024, (offset, a) =>
      offset === 0 ? a : { ...a, data: a.data.slice(0, 100) },
    );
    await assert.rejects(
      chatChunks(short.app, null, () => undefined)(fonts.file),
      /pieces that do not fit/,
    );
    const { app } = host(new Map());
    await assert.rejects(
      chatChunks(app, null, () => undefined)(fonts.file),
      /did not come through the host: no chunk/,
    );
  });
});
