import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { suite, test } from "node:test";
import { packFonts, unpackFonts } from "../src/chunks/fonts.ts";
import { isChunk, loadOnce } from "../src/chunks/parts.ts";
import { chunkFile, chunksArrived, fetchChunk } from "../src/relay.ts";

void suite("the player's chunks", () => {
  void test("are named only by a family and a digest", () => {
    assert.equal(
      chunkFile("math-0123456789abcdef.js"),
      "math-0123456789abcdef.js",
    );
    assert.equal(
      chunkFile("fonts-0123456789abcdef.bin"),
      "fonts-0123456789abcdef.bin",
    );
    for (const bad of [
      "../math-0123456789abcdef.js",
      "math-0123456789abcdef.js?x",
      "math.js",
      "Math-0123456789abcdef.js",
      "math-0123456789abcde.js",
      "math-0123456789abcdef.html",
      "/viewer/lib/math-0123456789abcdef.js",
      42,
    ]) {
      assert.throws(() => chunkFile(bad), /not a chunk/, String(bad));
    }
  });

  void test("are checked against the digest in their name", async () => {
    const bytes = new TextEncoder().encode("var x = 1;");
    const digest = createHash("sha256")
      .update(bytes)
      .digest("hex")
      .slice(0, 16);
    const buf = bytes.buffer.slice(0);
    assert.equal(await isChunk(`math-${digest}.js`, buf), true);
    assert.equal(await isChunk("math-0000000000000000.js", buf), false);
    assert.equal(await isChunk("math.js", buf), false);
  });

  void test("the fonts pack and unpack, and a cut-short file is refused", () => {
    const faces = {
      "sans-regular": new Uint8Array([1, 2, 3]),
      "mono-bold": new Uint8Array([9]),
      empty: new Uint8Array([]),
    };
    const packed = packFonts(faces);
    const back = unpackFonts(packed.buffer.slice(0));
    assert.deepEqual(
      Object.fromEntries(Object.entries(back).map(([k, v]) => [k, [...v]])),
      { "sans-regular": [1, 2, 3], "mono-bold": [9], empty: [] },
    );
    assert.throws(
      () => unpackFonts(packed.buffer.slice(0, packed.length - 1)),
      /damaged/,
    );
    assert.throws(() => unpackFonts(new ArrayBuffer(2)), /damaged/);
  });

  void test("a load is shared, kept once it succeeds, and tried again after a pause once it fails", async () => {
    let calls = 0;
    let fail = true;
    const load = loadOnce(() => {
      calls++;
      return fail ? Promise.reject(new Error("no")) : Promise.resolve(calls);
    }, 30);
    await Promise.all([
      assert.rejects(load(), /no/),
      assert.rejects(load(), /no/),
    ]);
    assert.equal(calls, 1, "one try for both");
    fail = false;
    const started = Date.now();
    assert.equal(await load(), 2);
    assert.ok(Date.now() - started >= 25, "not at once after a failure");
    assert.equal(await load(), 2, "kept");
    assert.equal(calls, 2);
  });
});

void suite("a page fetching chunks for its frames", () => {
  const real = globalThis.fetch;

  void test("fetches each once for every frame, and tries again, past the cache, when one fails", async () => {
    const asked: (RequestInit | undefined)[] = [];
    let failures = 1;
    globalThis.fetch = ((_url: string, init?: RequestInit) => {
      asked.push(init);
      if (failures-- > 0) {
        return Promise.reject(new TypeError("net::ERR_CACHE_WRITE_FAILURE"));
      }
      return Promise.resolve(new Response(new Uint8Array([7, 8])));
    }) as typeof fetch;
    try {
      const url = "https://vizmode.ai/viewer/lib/math-1111111111111111.js";
      const [a, b] = await Promise.all([
        fetchChunk(url, [1]),
        fetchChunk(url, [1]),
      ]);
      assert.deepEqual([...new Uint8Array(a)], [7, 8]);
      assert.equal(a, b, "one fetch for both frames");
      assert.equal(asked.length, 2);
      assert.equal(asked[1]?.cache, "reload", "the retry bypasses the cache");
      await fetchChunk(url, [1]);
      assert.equal(asked.length, 2, "kept for the page");
    } finally {
      globalThis.fetch = real;
    }
  });

  void test("a chunk that never arrives fails, and is tried afresh next time", async () => {
    let calls = 0;
    globalThis.fetch = () => {
      calls++;
      return Promise.resolve(new Response("gone", { status: 404 }));
    };
    try {
      const url = "https://vizmode.ai/viewer/lib/math-2222222222222222.js";
      await assert.rejects(
        fetchChunk(url, [1, 1]),
        /did not load: math-2222222222222222\.js \(404\)/,
      );
      assert.equal(calls, 3);
      await assert.rejects(fetchChunk(url, []));
      assert.equal(calls, 4, "a failure is not kept");
    } finally {
      globalThis.fetch = real;
    }
  });
  void test("narration waits until no chunk is on its way", async () => {
    let arrive: (r: Response) => void = () => undefined;
    globalThis.fetch = () =>
      new Promise<Response>((resolve) => (arrive = resolve));
    try {
      const chunk = fetchChunk(
        "https://vizmode.ai/viewer/lib/math-3333333333333333.js",
        [],
      );
      let after = false;
      const narration = chunksArrived().then(() => (after = true));
      await new Promise((r) => setTimeout(r, 5));
      assert.equal(after, false, "held while the chunk arrives");
      arrive(new Response(new Uint8Array([1])));
      await chunk;
      await narration;
      assert.equal(after, true);
    } finally {
      globalThis.fetch = real;
    }
  });
});
