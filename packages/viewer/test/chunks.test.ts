import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mock, suite, test } from "node:test";
import { packFonts, unpackFonts } from "../src/chunks/fonts.ts";
import { isChunk, loadOnce } from "../src/chunks/parts.ts";
import {
  chunkFile,
  chunkPath,
  chunksArrived,
  fetchChunk,
} from "../src/relay.ts";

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

  void test("and the catalog's assets by their name and version, each from its own place", () => {
    assert.equal(
      chunkFile("knee_side/0123456789abcdef.json"),
      "knee_side/0123456789abcdef.json",
    );
    for (const bad of [
      "../knee/0123456789abcdef.json",
      "knee/0123456789abcdef.bin",
      "Knee/0123456789abcdef.json",
      "knee/0123456789abcde.json",
      "a/b/0123456789abcdef.json",
    ]) {
      assert.throws(() => chunkFile(bad), /not a chunk/, bad);
    }
    assert.equal(
      chunkPath("knee/0123456789abcdef.json"),
      "/catalog/knee/0123456789abcdef.json",
    );
    assert.equal(
      chunkPath("math-0123456789abcdef.js"),
      "/viewer/lib/math-0123456789abcdef.js",
    );
    assert.equal(
      chunkPath("math-0123456789abcdef.js", "/lib/"),
      "/lib/math-0123456789abcdef.js",
    );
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
    // An asset's version is the same digest of its bytes.
    assert.equal(await isChunk(`knee/${digest}.json`, buf), true);
    assert.equal(await isChunk("knee/0000000000000000.json", buf), false);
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

  void test("a load is shared, kept once it succeeds, and once it fails tried again only when asked, at once (#211)", async () => {
    let calls = 0;
    let fail = true;
    const timers = mock.method(globalThis, "setTimeout");
    try {
      const load = loadOnce(() => {
        calls++;
        return fail ? Promise.reject(new Error("no")) : Promise.resolve(calls);
      });
      await Promise.all([
        assert.rejects(load(), /no/),
        assert.rejects(load(), /no/),
      ]);
      assert.equal(calls, 1, "one try for both");
      // Nothing tries again of its own.
      await new Promise<void>((done) => setImmediate(done));
      assert.equal(calls, 1, "no try of its own");
      fail = false;
      assert.equal(await load(), 2, "asked again: tried at once");
      assert.equal(await load(), 2, "kept");
      assert.equal(calls, 2);
      assert.equal(timers.mock.callCount(), 0, "no timer set");
    } finally {
      timers.mock.restore();
    }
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
      const [a, b] = await Promise.all([fetchChunk(url), fetchChunk(url)]);
      assert.deepEqual([...new Uint8Array(a)], [7, 8]);
      assert.equal(a, b, "one fetch for both frames");
      assert.equal(asked.length, 2);
      assert.equal(asked[1]?.cache, "reload", "the retry bypasses the cache");
      await fetchChunk(url);
      assert.equal(asked.length, 2, "kept for the page");
    } finally {
      globalThis.fetch = real;
    }
  });

  void test("a chunk that never arrives fails at once, with no clock, and is tried afresh when next asked for (#211)", async () => {
    const asked: (RequestInit | undefined)[] = [];
    globalThis.fetch = ((_url: string, init?: RequestInit) => {
      asked.push(init);
      return Promise.resolve(new Response("gone", { status: 404 }));
    }) as typeof fetch;
    const timers = mock.method(globalThis, "setTimeout");
    try {
      const url = "https://vizmode.ai/viewer/lib/math-2222222222222222.js";
      await assert.rejects(
        fetchChunk(url),
        /did not load: math-2222222222222222\.js \(404\)/,
      );
      assert.deepEqual(
        asked.map((i) => i?.cache),
        [undefined, "reload"],
        "once, and once more at once past the cache",
      );
      await new Promise<void>((done) => setImmediate(done));
      assert.equal(asked.length, 2, "no try of its own");
      await assert.rejects(fetchChunk(url));
      assert.equal(asked.length, 4, "a failure is not kept");
      assert.equal(timers.mock.callCount(), 0, "no timer set");
    } finally {
      timers.mock.restore();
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
