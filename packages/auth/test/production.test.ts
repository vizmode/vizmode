/**
 * vizmode-auth under its production config, `env.production` in
 * wrangler.jsonc, in workerd under wrangler's test harness: the
 * stand-in sign-in cannot be opened there. The config sets no
 * VIZMODE_STANDIN, and these tests set it anyway, as a var a person
 * might add by hand, to show the https issuer alone keeps it closed.
 * vizmode-mcp's production test checks the config itself, as the
 * deploy script does.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { TestHarness } from "wrangler";
import { createTestHarness, unstable_readConfig } from "wrangler";
import type { Env } from "../src/cloudflare.ts";
import { standinOpen } from "../src/standin/standin.ts";

const config = fileURLToPath(import.meta.resolve("../wrangler.jsonc"));

const production = unstable_readConfig(
  { config, env: "production" },
  { hideWarnings: true },
);

void suite("the production config", () => {
  void test("sets no VIZMODE_STANDIN, and an https issuer", () => {
    assert.equal(production.vars["VIZMODE_STANDIN"], undefined);
    assert.equal(
      production.secrets?.required?.includes("VIZMODE_STANDIN"),
      false,
    );
    assert.equal(production.vars["VIZMODE_ISSUER"], "https://vizmode.ai");
  });

  void test("keeps the stand-in closed even with VIZMODE_STANDIN set, for any request", () => {
    const env = {
      ...production.vars,
      VIZMODE_STANDIN: "1",
    } as unknown as Env;
    for (const url of [
      "http://localhost:8788/standin/authorize",
      "http://127.0.0.1/standin/token",
      "https://vizmode.ai/standin/userinfo",
    ]) {
      assert.equal(standinOpen(env, new URL(url)), false, url);
    }
  });
});

void suite("vizmode-auth on the production config", () => {
  let server: TestHarness;
  let fetch: (url: string) => Promise<Response>;

  before(async () => {
    server = createTestHarness({
      workers: [
        {
          configPath: config,
          env: "production",
          vars: { VIZMODE_NO_NETWORK: "1", VIZMODE_STANDIN: "1" },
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
    // Redirects are the answers under test, never followed.
    fetch = (url) =>
      worker.fetch(url, {
        redirect: "manual",
      } as never) as unknown as Promise<Response>;
  });

  after(async () => {
    await server.close();
  });

  void test("answers the stand-in's routes 404, on a loopback host or the issuer's", async () => {
    for (const url of [
      "http://localhost:8788/standin/authorize?client_id=vizmode-auth",
      "http://127.0.0.1/standin/userinfo",
      "https://vizmode.ai/standin/authorize?client_id=vizmode-auth",
    ]) {
      assert.equal((await fetch(url)).status, 404, url);
    }
  });

  void test("does not offer the stand-in at sign-in", async () => {
    const page = await (
      await fetch(
        `https://vizmode.ai/signin?return_to=${encodeURIComponent("https://vizmode.ai/authorize")}`,
      )
    ).text();
    assert.doesNotMatch(page, /standin/);
    assert.match(page, /No way of signing in is configured/);
  });

  void test("sends www to the apex, with its path and query, before anything else", async () => {
    const r = await fetch("https://www.vizmode.ai/signin?return_to=x&y=1");
    assert.equal(r.status, 301);
    assert.equal(
      r.headers.get("location"),
      "https://vizmode.ai/signin?return_to=x&y=1",
    );
    const standin = await fetch("https://www.vizmode.ai/standin/userinfo");
    assert.equal(standin.status, 301);
    assert.equal(
      standin.headers.get("location"),
      "https://vizmode.ai/standin/userinfo",
    );
  });

  void test("sends plain HTTP to HTTPS, and tells browsers to keep to HTTPS", async () => {
    for (const path of [
      "/signin?return_to=https%3A%2F%2Fvizmode.ai%2F",
      "/authorize?client_id=x",
      "/.well-known/oauth-authorization-server",
      "/",
    ]) {
      const r = await fetch(`http://vizmode.ai${path}`);
      assert.equal(r.status, 308, path);
      assert.equal(r.headers.get("location"), `https://vizmode.ai${path}`);
    }
    const www = await fetch("http://www.vizmode.ai/signin");
    assert.equal(www.headers.get("location"), "https://vizmode.ai/signin");
    for (const path of [
      "/signin?return_to=https%3A%2F%2Fvizmode.ai%2F",
      "/.well-known/oauth-authorization-server",
      "/oauth/token",
    ]) {
      const r = await fetch(`https://vizmode.ai${path}`);
      assert.equal(
        r.headers.get("strict-transport-security"),
        "max-age=31536000",
        path,
      );
      await r.body?.cancel();
    }
  });

  void test("publishes the https issuer's metadata", async () => {
    const r = await fetch(
      "https://vizmode.ai/.well-known/oauth-authorization-server",
    );
    assert.equal(r.status, 200);
    const meta = await r.json<{ issuer: string; token_endpoint: string }>();
    assert.equal(meta.issuer, "https://vizmode.ai");
    assert.equal(meta.token_endpoint, "https://vizmode.ai/oauth/token");
  });
});
