/** The site's player, sent already compressed (player-serve.ts). */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { servePlayer, takesBrotli } from "../src/player-serve.ts";
import { STORY_CSP } from "../src/security.ts";

const PATH = "/viewer/0123456789abcdef/frame";
const url = new URL(PATH, "https://vizmode.ai");

/** The static files, saying which was asked for. */
const files = (held: readonly string[]) => {
  const asked: string[] = [];
  return {
    asked,
    fetch: (r: Request) => {
      const { pathname } = new URL(r.url);
      asked.push(pathname);
      return Promise.resolve(
        held.includes(pathname)
          ? new Response(`bytes of ${pathname}`)
          : new Response("none", { status: 404 }),
      );
    },
  };
};
const BOTH = [
  "/viewer/0123456789abcdef/player",
  "/viewer/0123456789abcdef/player.br",
];
const asks = (accepts: string | null, cf?: string, method = "GET"): Request =>
  Object.assign(
    new Request(url, {
      method,
      headers: accepts === null ? {} : { "accept-encoding": accepts },
    }),
    cf === undefined ? {} : { cf: { clientAcceptEncoding: cf } },
  );

void suite("the player, sent compressed", () => {
  void test("a browser that takes Brotli is sent the Brotli copy, and any other the whole file", async () => {
    for (const [accepts, cf, file] of [
      ["gzip, deflate, br, zstd", undefined, "player.br"],
      // The edge says `gzip, br` for every browser, and in `cf` what
      // this one sent.
      ["gzip, br", "gzip, deflate, br, zstd", "player.br"],
      ["gzip, br", "gzip", "player"],
      ["gzip, br", "", "player"],
      ["gzip", undefined, "player"],
      [null, undefined, "player"],
    ] as const) {
      const assets = files(BOTH);
      const r = await servePlayer(assets, asks(accepts, cf), url, PATH);
      const said = `${accepts}, ${cf}`;
      assert.equal(r.status, 200, said);
      assert.deepEqual(
        assets.asked,
        [`/viewer/0123456789abcdef/${file}`],
        said,
      );
      assert.equal(
        r.headers.get("content-encoding"),
        file === "player.br" ? "br" : null,
        said,
      );
      assert.equal(r.headers.get("vary"), "accept-encoding", said);
    }
  });

  void test("Brotli refused by its weight is refused", () => {
    assert.equal(takesBrotli(asks("gzip, br;q=0")), false);
    assert.equal(takesBrotli(asks("gzip, br;q=0.0")), false);
    assert.equal(takesBrotli(asks("gzip, br;q=0.5")), true);
    assert.equal(takesBrotli(asks("gzip, brx")), false);
  });

  void test("it is sandboxed, kept for good, and nothing at the edge may add to it", async () => {
    const r = await servePlayer(files(BOTH), asks("br"), url, PATH);
    assert.equal(r.headers.get("content-security-policy"), STORY_CSP);
    assert.equal(
      r.headers.get("cache-control"),
      "public, max-age=31536000, immutable, no-transform",
    );
    assert.equal(r.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(
      r.headers.get("strict-transport-security"),
      "max-age=31536000",
    );
  });

  void test("a HEAD has the headers and no body, and a missing file is not found and not kept", async () => {
    const head = await servePlayer(
      files(BOTH),
      asks("br", undefined, "HEAD"),
      url,
      PATH,
    );
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    const none = await servePlayer(files([]), asks("br"), url, PATH);
    assert.equal(none.status, 404);
    assert.equal(none.headers.get("cache-control"), "no-store");
    assert.equal(none.headers.get("content-encoding"), null);
  });
});
