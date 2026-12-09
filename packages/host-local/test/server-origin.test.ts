/**
 * The local server answers only its own pages. Another website open in
 * the same browser must not read a session's story, download its
 * export, or write into the live session over its WebSocket; nor may a
 * name that resolves to this computer (DNS rebinding) pass for it.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { WebSocket } from "ws";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { LocalServer } from "../src/server.ts";

const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-origin-"));

interface Answer {
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

/** A request with exactly the headers given, as a browser might send them. */
function get(
  url: string,
  headers: Record<string, string>,
  method = "GET",
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (body += c));
      res.on("end", () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body }),
      );
    });
    req.on("error", reject);
    req.end();
  });
}

/** Whether a WebSocket with these headers opens. */
function opens(url: string, headers: Record<string, string>): Promise<boolean> {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers });
    ws.on("open", () => {
      ws.close();
      resolve(true);
    });
    ws.on("error", () => resolve(false));
    ws.on("unexpected-response", () => resolve(false));
  });
}

void suite("the local server and other origins", () => {
  let server: LocalServer;
  let url: string;
  let port: string;
  const secret = "A pendulum swings, said privately.";

  before(async () => {
    const s = await Session.open(
      "private",
      localHost({
        session: "private",
        shaper: await loadShaper(),
        tts: null,
        root,
      }),
    );
    const done = await s.submit({
      story: { title: "Pendulum notes" },
      script: [{ say: secret }],
    });
    assert.ok(done.ok, JSON.stringify(done));
    server = new LocalServer({ port: 0, root });
    url = await server.start();
    port = new URL(url).port;
  });

  after(async () => {
    await server.stop();
  });

  void test("its own pages read a session", async () => {
    const own = await get(`${url}/api/sessions/private`, {
      host: `127.0.0.1:${port}`,
      origin: url,
    });
    assert.equal(own.status, 200);
    assert.ok(own.body.includes(secret));
    // A request with no Origin, such as a navigation or a script on
    // this computer, is the window's or the user's own.
    const plain = await get(`${url}/api/sessions/private`, {
      host: `localhost:${port}`,
    });
    assert.equal(plain.status, 200);
  });

  void test("another website can't read a session or its export", async () => {
    for (const origin of ["https://attacker.example", "null"]) {
      for (const p of [
        "/api/sessions/private",
        "/api/sessions/private/export.html",
      ]) {
        const res = await get(`${url}${p}`, {
          host: `127.0.0.1:${port}`,
          origin,
        });
        assert.equal(res.status, 403, `${origin} ${p}`);
        assert.ok(!res.body.includes(secret), `${origin} ${p}`);
        assert.equal(res.headers["access-control-allow-origin"], undefined);
      }
    }
    const preflight = await get(
      `${url}/api/sessions/private`,
      {
        host: `127.0.0.1:${port}`,
        origin: "https://attacker.example",
        "access-control-request-method": "GET",
        "access-control-request-private-network": "true",
      },
      "OPTIONS",
    );
    assert.equal(preflight.headers["access-control-allow-origin"], undefined);
    assert.equal(
      preflight.headers["access-control-allow-private-network"],
      undefined,
    );
  });

  void test("a name that only resolves here is refused (DNS rebinding)", async () => {
    const res = await get(`${url}/api/sessions/private`, {
      host: `rebind.attacker.example:${port}`,
    });
    assert.equal(res.status, 403);
    assert.ok(!res.body.includes(secret));
  });

  void test("only its own pages open the live WebSocket", async () => {
    const ws = url.replace(/^http/, "ws") + "/api/sessions/private/live";
    assert.equal(await opens(ws, { origin: url }), true);
    assert.equal(await opens(ws, { origin: `http://localhost:${port}` }), true);
    assert.equal(
      await opens(ws, { origin: "https://attacker.example" }),
      false,
    );
    assert.equal(await opens(ws, { origin: "null" }), false);
    assert.equal(
      await opens(ws, {
        origin: `http://rebind.attacker.example:${port}`,
        host: `rebind.attacker.example:${port}`,
      }),
      false,
    );
  });
});
