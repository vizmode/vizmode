import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { WebSocket } from "ws";
import { LocalServer, refused } from "../src/server.ts";
import { FileStore } from "../src/store.ts";

/** A GET with exactly these headers, as a browser would send them. */
function get(
  port: number,
  pathname: string,
  headers: Record<string, string>,
): Promise<{
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: pathname, headers, setHost: false },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => (body += c));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

void suite("the local server answers only its own pages", () => {
  let root: string;
  let server: LocalServer;
  let port: number;
  before(async () => {
    root = path.join(
      await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-server-")),
      "sessions",
    );
    await new FileStore("private", root).save({
      id: "private",
      beats: [],
      libraries: [],
    } as never);
    // What a fork of a hostile public form could store: a page as an asset.
    await new FileStore("private", root).putAsset(
      "page",
      new TextEncoder().encode("<script>parent.x = 1</script>"),
      "text/html",
    );
    server = new LocalServer({ port: 0, root });
    port = Number(new URL(await server.start()).port);
  });
  after(() => server.stop());

  void test("its own window reads a session", async () => {
    const own = await get(port, "/api/sessions/private", {
      host: `127.0.0.1:${port}`,
      "sec-fetch-site": "same-origin",
      "sec-fetch-mode": "cors",
    });
    assert.equal(own.status, 200);
    assert.equal((JSON.parse(own.body) as { id: string }).id, "private");
    const plain = await get(port, "/api/sessions/private", {
      host: `localhost:${port}`,
    });
    assert.equal(plain.status, 200);
  });

  void test("another site's page can neither read a session nor learn which is live", async () => {
    for (const p of ["/api/sessions/private", "/", "/s/private"]) {
      const r = await get(port, p, {
        host: `127.0.0.1:${port}`,
        origin: "https://attacker.example",
        "sec-fetch-site": "cross-site",
        "sec-fetch-mode": "cors",
      });
      assert.equal(r.status, 403, p);
      assert.equal(r.headers["access-control-allow-origin"], undefined, p);
      assert.doesNotMatch(r.body, /private"/, p);
    }
    // Nor send a request the browser makes without asking, as an image would.
    const image = await get(port, "/api/sessions/private/export.mp4", {
      host: `127.0.0.1:${port}`,
      "sec-fetch-site": "cross-site",
      "sec-fetch-mode": "no-cors",
      "sec-fetch-dest": "image",
    });
    assert.equal(image.status, 403);
  });

  void test("a name rebound to this address reaches nothing", async () => {
    const r = await get(port, "/api/sessions/private", {
      host: `attacker.example:${port}`,
    });
    assert.equal(r.status, 403);
  });

  void test("a link from elsewhere still opens a session's window", async () => {
    const r = await get(port, "/s/private", {
      host: `127.0.0.1:${port}`,
      "sec-fetch-site": "cross-site",
      "sec-fetch-mode": "navigate",
    });
    assert.notEqual(r.status, 403);
  });

  void test("another origin's page opens no socket", async () => {
    const opened = (origin?: string) =>
      new Promise<boolean>((resolve) => {
        const ws = new WebSocket(
          `ws://127.0.0.1:${port}/api/sessions/private/live`,
          origin === undefined ? {} : { origin },
        );
        ws.on("open", () => {
          ws.close();
          resolve(true);
        });
        ws.on("error", () => resolve(false));
      });
    assert.equal(await opened(`http://127.0.0.1:${port}`), true);
    assert.equal(await opened("https://attacker.example"), false);
    assert.equal(await opened("null"), false);
  });

  void test("an asset is never a page, whatever type it was stored with", async () => {
    const r = await get(port, "/api/sessions/private/assets/page", {
      host: `127.0.0.1:${port}`,
    });
    assert.equal(r.status, 200);
    assert.equal(r.headers["x-content-type-options"], "nosniff");
    assert.match(String(r.headers["content-security-policy"]), /sandbox/);
  });

  void test("refused says why, for the log", () => {
    assert.equal(refused({ headers: { host: "127.0.0.1:4777" } }, 4777), null);
    assert.match(
      refused({ headers: { host: "127.0.0.1:4777", origin: "null" } }, 4777)!,
      /a page of null/,
    );
  });
});
