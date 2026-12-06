/**
 * The whole flow through the Worker itself, in Chrome, as a person
 * meets it: an app's authorization request, sign-in through the
 * stand-in, consent, and Allow, landing on the app's redirect URI with
 * a code, for an app on this computer and for one on the web.
 *
 * Chrome only: sign-in's cookies are __Host- and Secure, which WebKit
 * does not keep on http://localhost. pages.e2e.ts checks the same pages,
 * with the same headers, in WebKit.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { suite, test } from "node:test";
import { chromium } from "playwright-core";
import type { Page } from "playwright-core";
import { createTestHarness } from "wrangler";

const config = new URL("../wrangler.jsonc", import.meta.url);
const CIMD = "https://client.example/oauth/metadata.json";
const LOOPBACK = "http://127.0.0.1:33419/callback";
const WEB = "https://app.client.example/oauth/callback";
const RESOURCE = "http://localhost:8787";

/**
 * The Worker behind a real port, so a browser can reach it at an
 * origin the Worker takes for its issuer.
 */
async function serveWorker() {
  const proxy = http.createServer();
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const issuer = `http://localhost:${(proxy.address() as AddressInfo).port}`;
  const server = createTestHarness({
    workers: [
      {
        configPath: config,
        vars: {
          VIZMODE_ISSUER: issuer,
          VIZMODE_STANDIN: "1",
          VIZMODE_NO_NETWORK: "1",
          VIZMODE_TEST_FIXTURES: JSON.stringify({
            [CIMD]: JSON.stringify({
              client_id: CIMD,
              client_name: "Example Notebook",
              redirect_uris: [LOOPBACK, WEB],
              grant_types: ["authorization_code"],
              response_types: ["code"],
              token_endpoint_auth_method: "none",
            }),
          }),
        },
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
  await server.listen();
  const worker = server.getWorker("vizmode-auth");
  proxy.on("request", (req, res) => {
    void (async () => {
      let body = "";
      for await (const c of req) {
        body += String(c);
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string") {
          headers.set(k, v);
        }
      }
      headers.set("cf-connecting-ip", "198.51.100.7");
      const response = (await worker.fetch(`${issuer}${req.url ?? "/"}`, {
        method: req.method ?? "GET",
        headers: Object.fromEntries(headers),
        redirect: "manual",
        ...(req.method === "GET" || req.method === "HEAD" ? {} : { body }),
      } as never)) as unknown as Response;
      const out: Record<string, string | string[]> = {};
      response.headers.forEach((v, k) => {
        if (k !== "set-cookie") {
          out[k] = v;
        }
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) {
        out["set-cookie"] = cookies;
      }
      res.writeHead(response.status, out);
      res.end(new Uint8Array(await response.arrayBuffer()));
    })();
  });
  return {
    issuer,
    close: async () => {
      proxy.close();
      await server.close();
    },
  };
}

function authorizeUrl(issuer: string, redirect: string): string {
  const url = new URL(`${issuer}/authorize`);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: CIMD,
    redirect_uri: redirect,
    scope: "explainers offline_access",
    state: "st4te",
    resource: RESOURCE,
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

/** Clicks, and answers the first URL the browser asks for off `origin`. */
async function leaves(page: Page, origin: string, click: () => Promise<void>) {
  const away = page.waitForEvent("request", {
    predicate: (r) => !r.url().startsWith(origin),
    timeout: 10_000,
  });
  await click();
  return (await away).url();
}

void suite("the flow through the Worker, in Chrome", () => {
  void test("sign in with the stand-in, approve, and land on the app with a code", async (t) => {
    const browser = await chromium
      .launch({ channel: "chrome" })
      .catch(() => null);
    if (browser === null) {
      t.skip("Chrome is not installed");
      return;
    }
    const { issuer, close } = await serveWorker();
    const seen: string[] = [];
    const app = http.createServer((req, res) => {
      seen.push(req.url ?? "");
      res.end("landed");
    });
    await new Promise<void>((resolve) =>
      app.listen(33419, "127.0.0.1", resolve),
    );
    try {
      const page = await (await browser.newContext()).newPage();
      await page.route(`${new URL(WEB).origin}/**`, (route) =>
        route.fulfill({ body: "landed", contentType: "text/plain" }),
      );
      await page.goto(authorizeUrl(issuer, LOOPBACK));
      // Sign-in names the app, then the stand-in's form, then consent.
      assert.match(
        await page.locator("h1").innerText(),
        /Sign in\s+to connect Example Notebook/,
      );
      await page.click("text=Continue with the stand-in");
      await page.fill("#email", "ada@example.com");
      await page.click('button[value="allow"]');
      await page.waitForSelector('button[value="approve"]');
      assert.match(
        await page.locator("h1").innerText(),
        /Allow Example Notebook/,
      );
      assert.match(
        await page.content(),
        /This sends access to a program on this computer/,
      );
      const landed = await leaves(page, issuer, () =>
        page.click('button[value="approve"]'),
      );
      assert.match(
        landed,
        /^http:\/\/127\.0\.0\.1:33419\/callback\?code=[^&]+&state=st4te/,
      );
      await page.waitForURL(/^http:\/\/127\.0\.0\.1:33419\//);
      assert.ok(
        seen.some((u) => u.startsWith("/callback?code=")),
        seen.join(" "),
      );

      // The same app on the web: a consent of its own, no warning.
      await page.goto(authorizeUrl(issuer, WEB));
      await page.waitForSelector('button[value="approve"]');
      assert.doesNotMatch(await page.content(), /program on this computer/);
      const web = await leaves(page, issuer, () =>
        page.click('button[value="approve"]'),
      );
      assert.match(
        web,
        /^https:\/\/app\.client\.example\/oauth\/callback\?code=[^&]+&state=st4te/,
      );
    } finally {
      app.close();
      await browser.close();
      await close();
    }
  });
});
