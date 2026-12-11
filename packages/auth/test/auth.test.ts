/**
 * vizmode-auth in workerd, with its own wrangler.jsonc, under wrangler's
 * test harness (as vizmode-mcp's tests run, and for the same reasons):
 * the authorization server as an MCP client meets it, by hand, step by
 * step, and our sign-in through the stand-in provider.
 *
 * Nothing may reach the network: the Worker's fetch serves the tests'
 * fixtures (a client's metadata document) and refuses everything else,
 * logging a line every test looks for.
 */

import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, before, suite, test } from "node:test";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import { NETWORK_REFUSED } from "../src/util/net.ts";
import type { Fetch } from "./browser.ts";
import { Browser, formOf, signInThroughStandin } from "./browser.ts";
import { inOneWindow } from "./limit-window.ts";

const config = new URL("../wrangler.jsonc", import.meta.url);
const intruder = new URL("./fixtures/intruder.ts", import.meta.url);
const site = new URL("./fixtures/site.ts", import.meta.url);
const store = new URL("./fixtures/store.ts", import.meta.url);
/** The site's origin in local development (wrangler.jsonc). */
const SITE = "http://localhost:4321";

const AUTH = "http://localhost:8788";
/** vizmode-mcp's endpoint is its whole origin, written without a slash. */
const RESOURCE = "http://localhost:8787";
const REDIRECT = "http://127.0.0.1:33418/callback";
const CIMD = "https://client.example/oauth/metadata.json";

const CIMD_DOCUMENT = JSON.stringify({
  client_id: CIMD,
  client_name: "Example Client",
  redirect_uris: [REDIRECT],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
});

interface Harness {
  readonly server: TestHarness;
  readonly fetch: Fetch;
}

async function harness(vars: Record<string, string> = {}): Promise<Harness> {
  const server = createTestHarness({
    workers: [
      {
        configPath: config,
        vars: {
          VIZMODE_NO_NETWORK: "1",
          // The stand-in, opened as `pnpm dev` opens it: no config does.
          VIZMODE_STANDIN: "1",
          VIZMODE_TEST_FIXTURES: JSON.stringify({ [CIMD]: CIMD_DOCUMENT }),
          ...vars,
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
      {
        // The site, bound as its wrangler.jsonc binds it (fixtures/).
        config: {
          name: "vizmode",
          main: site.pathname,
          compatibility_date: "2026-11-20",
          services: [
            {
              binding: "AUTH",
              service: "vizmode-auth",
              entrypoint: "AuthRpc",
              props: { caller: "vizmode" },
            },
          ],
        },
      },
      {
        // A Worker bound to the RPC without naming itself (fixtures/).
        config: {
          name: "intruder",
          main: intruder.pathname,
          compatibility_date: "2026-11-20",
          services: [
            { binding: "AUTH", service: "vizmode-auth", entrypoint: "AuthRpc" },
          ],
        },
      },
      {
        // The grant store, as vizmode-auth's own (fixtures/).
        config: {
          name: "store",
          main: store.pathname,
          compatibility_date: "2026-11-20",
          kv_namespaces: [{ binding: "OAUTH_KV", id: "OAUTH_KV" }],
        },
      },
    ],
  });
  await server.listen();
  const worker = server.getWorker("vizmode-auth");
  return {
    server,
    fetch: (input, init) =>
      worker.fetch(
        input.toString(),
        init as never,
      ) as unknown as Promise<Response>,
  };
}

function refused(server: TestHarness): string[] {
  return server
    .getLogs()
    .map((l) => JSON.stringify(l))
    .filter((l) => l.includes(NETWORK_REFUSED));
}

function b64url(bytes: Buffer): string {
  return bytes.toString("base64url");
}

function pkce(): { verifier: string; challenge: string } {
  const verifier = b64url(randomBytes(32));
  return {
    verifier,
    challenge: b64url(createHash("sha256").update(verifier).digest()),
  };
}

async function register(h: Harness): Promise<string> {
  const r = await h.fetch(`${AUTH}/oauth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Registered Client",
      redirect_uris: [REDIRECT],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      application_type: "native",
    }),
  });
  assert.equal(r.status, 201, await r.clone().text());
  return (await r.json<{ client_id: string }>()).client_id;
}

function authorizeUrl(
  clientId: string,
  challenge: string | undefined,
  extra: Record<string, string> = {},
): URL {
  const url = new URL(`${AUTH}/authorize`);
  for (const [k, v] of Object.entries({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    scope: "explainers offline_access",
    state: "s-123",
    resource: RESOURCE,
    ...(challenge === undefined
      ? {}
      : { code_challenge: challenge, code_challenge_method: "S256" }),
    ...extra,
  })) {
    url.searchParams.set(k, v);
  }
  return url;
}

/** Through sign-in and consent to the code at the client's redirect URI. */
async function codeFor(
  browser: Browser,
  url: URL,
  email = "ada@example.com",
): Promise<URL> {
  const done = await signInThroughStandin(browser, url, email, (to) =>
    to.toString().startsWith(REDIRECT),
  );
  assert.ok(
    done.stopped !== undefined,
    `no redirect to the client: ${done.response.status} at ${done.url.toString()}`,
  );
  return done.stopped;
}

/** Signs the browser in here, as if an authorization had sent it. */
async function signedIn(browser: Browser, email = "ada@example.com") {
  const done = await signInThroughStandin(
    browser,
    `${AUTH}/signin?return_to=${encodeURIComponent(`${AUTH}/authorize`)}`,
    email,
    (to) => to.pathname === "/authorize",
  );
  assert.ok(done.stopped !== undefined, "signed in");
}

async function token(
  h: Harness,
  params: Record<string, string>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const r = await h.fetch(`${AUTH}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  return {
    status: r.status,
    body: await r.json<Record<string, unknown>>(),
  };
}

void suite("vizmode-auth in workerd", () => {
  let h: Harness;

  before(async () => {
    h = await harness();
  });

  after(async () => {
    await h?.server.close();
  });

  void test("publishes RFC 8414 metadata for MCP's authorization", async () => {
    const m = await (
      await h.fetch(`${AUTH}/.well-known/oauth-authorization-server`)
    ).json<Record<string, unknown>>();
    assert.equal(m["issuer"], AUTH);
    assert.equal(m["authorization_endpoint"], `${AUTH}/authorize`);
    assert.equal(m["token_endpoint"], `${AUTH}/oauth/token`);
    assert.equal(m["registration_endpoint"], `${AUTH}/oauth/register`);
    assert.deepEqual(m["code_challenge_methods_supported"], ["S256"]);
    assert.equal(m["client_id_metadata_document_supported"], true);
    assert.equal(m["authorization_response_iss_parameter_supported"], true);
    // The root, and the sandbox, a resource of its own.
    assert.deepEqual(m["protected_resources"], [
      RESOURCE,
      `${RESOURCE}/sandbox`,
    ]);
    assert.deepEqual(m["scopes_supported"], ["explainers", "offline_access"]);
    assert.deepEqual(refused(h.server), []);
  });

  void test("a registered client: sign-in, consent, PKCE, the resource, and refresh tokens that rotate", async () => {
    const clientId = await register(h);
    const browser = new Browser(h.fetch);
    const { challenge } = pkce();

    // No PKCE: refused, back to the client, since it and its redirect
    // URI are known.
    const bare = await browser.request(authorizeUrl(clientId, undefined));
    assert.equal(bare.status, 302);
    const bareTo = new URL(bare.headers.get("location")!);
    assert.equal(bareTo.origin + bareTo.pathname, REDIRECT);
    assert.equal(bareTo.searchParams.get("error"), "invalid_request");

    // Another resource: refused, and so is the endpoint's old path,
    // which is no longer the resource.
    for (const resource of [
      "http://localhost:9999",
      "http://localhost:8787/mcp",
    ]) {
      const elsewhere = await browser.request(
        authorizeUrl(clientId, challenge, { resource }),
      );
      assert.equal(
        new URL(elsewhere.headers.get("location")!).searchParams.get("error"),
        "invalid_target",
        resource,
      );
    }

    // The consent page says the client named itself.
    const first = await browser.follow(authorizeUrl(clientId, challenge));
    assert.match(first.url.pathname, /^\/signin$/, "sign-in first");
    const back = await codeFor(browser, authorizeUrl(clientId, challenge));
    assert.equal(back.searchParams.get("state"), "s-123");
    assert.equal(back.searchParams.get("iss"), AUTH);
    const code = back.searchParams.get("code")!;

    const wrong = await token(h, {
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_verifier: pkce().verifier,
      resource: RESOURCE,
    });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body["error"], "invalid_grant");

    // A second consent for a fresh code, the first spent by the wrong
    // verifier (codes are single-use).
    // The resource as a URL parser writes it, with its slash, as the
    // MCP SDK sends it: the same resource, and bound in its own form.
    const again = pkce();
    const code2 = (
      await codeFor(
        browser,
        authorizeUrl(clientId, again.challenge, { resource: `${RESOURCE}/` }),
      )
    ).searchParams.get("code")!;
    const issued = await token(h, {
      grant_type: "authorization_code",
      code: code2,
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_verifier: again.verifier,
      resource: `${RESOURCE}/`,
    });
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    assert.equal(issued.body["token_type"], "bearer");
    assert.equal(issued.body["scope"], "explainers offline_access");
    assert.equal(issued.body["resource"], RESOURCE);
    assert.ok(typeof issued.body["refresh_token"] === "string");
    // Refresh: each use rotates it, and one used twice back is dead.
    const r1 = String(issued.body["refresh_token"]);
    const retarget = await token(h, {
      grant_type: "refresh_token",
      refresh_token: r1,
      client_id: clientId,
      resource: "http://localhost:8787/mcp",
    });
    assert.equal(retarget.body["error"], "invalid_target");
    const second = await token(h, {
      grant_type: "refresh_token",
      refresh_token: r1,
      client_id: clientId,
    });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    const r2 = second.body["refresh_token"] as string;
    assert.notEqual(r2, r1, "rotated");
    assert.notEqual(second.body["access_token"], issued.body["access_token"]);
    const third = await token(h, {
      grant_type: "refresh_token",
      refresh_token: r2,
      client_id: clientId,
    });
    assert.equal(third.status, 200);
    const stale = await token(h, {
      grant_type: "refresh_token",
      refresh_token: r1,
      client_id: clientId,
    });
    assert.equal(stale.body["error"], "invalid_grant", "r1 is gone");

    // A code presented again is refused, and revokes what it issued, as
    // a stolen code being replayed would.
    const replay = await token(h, {
      grant_type: "authorization_code",
      code: code2,
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_verifier: again.verifier,
    });
    assert.equal(replay.body["error"], "invalid_grant", "a code works once");
    const revoked = await token(h, {
      grant_type: "refresh_token",
      refresh_token: third.body["refresh_token"] as string,
      client_id: clientId,
    });
    assert.equal(revoked.body["error"], "invalid_grant", "the grant is gone");
    assert.deepEqual(refused(h.server), []);
  });

  void test("a client known by its metadata document shows its domain, and gets tokens", async () => {
    const browser = new Browser(h.fetch);
    const { verifier, challenge } = pkce();
    // Sign-in names the app it is for, as consent will.
    const chooser = await browser.request(
      `${AUTH}/signin?return_to=${encodeURIComponent(authorizeUrl(CIMD, challenge).toString())}`,
    );
    const choose = await chooser.text();
    assert.match(choose, /to connect Example Client/);
    assert.match(choose, /published by <b>client\.example<\/b>/);
    // Signed in first, to see the consent page itself.
    await signedIn(browser);
    const consent = await browser.follow(authorizeUrl(CIMD, challenge));
    const html = await consent.response.text();
    assert.match(html, /Allow Example Client to use VizMode\?/);
    assert.match(html, /Published by <b>client\.example<\/b>/);
    assert.match(
      html,
      /a program on this computer/,
      "loopback redirect warned",
    );
    assert.match(html, /Signed in as <\/span>[\s\S]*ada@<wbr>example\.com/);
    assert.equal(
      consent.response.headers.get("x-frame-options"),
      "DENY",
      "never framed",
    );
    // The form may be answered with the client's redirect, and only it.
    assert.match(
      consent.response.headers.get("content-security-policy")!,
      /form-action 'self' http:\/\/127\.0\.0\.1:33418;/,
    );
    const form = formOf(html);
    const approved = await browser.submit(
      consent.url,
      form.action,
      { ...form.fields, decision: "approve" },
      (to) => to.toString().startsWith(REDIRECT),
    );
    const code = approved.stopped!.searchParams.get("code")!;
    const issued = await token(h, {
      grant_type: "authorization_code",
      code,
      client_id: CIMD,
      redirect_uri: REDIRECT,
      code_verifier: verifier,
      resource: RESOURCE,
    });
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    assert.equal(issued.body["resource"], RESOURCE);
    // Remembered: the next authorization skips the page.
    const next = pkce();
    const quick = await browser.follow(
      authorizeUrl(CIMD, next.challenge),
      (to) => to.toString().startsWith(REDIRECT),
    );
    assert.ok(
      (quick.stopped?.searchParams.get("code") ?? "") !== "",
      "consent remembered",
    );
    assert.deepEqual(refused(h.server), []);
  });

  void test("a consent page posted from another browser, or denied, issues nothing", async () => {
    const clientId = await register(h);
    const ada = new Browser(h.fetch);
    await signedIn(ada);
    const consent = await ada.follow(authorizeUrl(clientId, pkce().challenge));
    const form = formOf(await consent.response.text());
    // Mallory has the page's handle, but not Ada's cookies.
    const mallory = new Browser(h.fetch);
    const forged = await mallory.submit(consent.url, form.action, {
      ...form.fields,
      decision: "approve",
    });
    assert.notEqual(forged.response.status, 302);
    assert.equal(forged.stopped, undefined);
    // Mallory is signed in nowhere here.
    assert.match(await forged.response.text(), /You were signed out/);
    const denied = await ada.submit(
      consent.url,
      form.action,
      { ...form.fields, decision: "deny" },
      (to) => to.toString().startsWith(REDIRECT),
    );
    assert.equal(denied.stopped?.searchParams.get("error"), "access_denied");
    assert.equal(denied.stopped?.searchParams.get("code"), null);
    // The page, sent again once it was answered, is stale.
    const again = await ada.submit(consent.url, form.action, {
      ...form.fields,
      decision: "approve",
    });
    assert.equal(again.response.status, 400);
    assert.match(
      await again.response.text(),
      /This approval page no longer works/,
    );
  });

  void test("sign-in needs a verified email, its own browser, and a VizMode page to return to", async () => {
    const back = `${AUTH}/authorize?client_id=x`;
    const start = `${AUTH}/signin?return_to=${encodeURIComponent(back)}`;
    const unverified = await signInThroughStandin(
      new Browser(h.fetch),
      start,
      "nobody@example.com",
      (to) => to.pathname === "/authorize",
      { verified: false },
    );
    assert.equal(unverified.response.status, 403);
    const refusal = await unverified.response.text();
    assert.match(refusal, /no verified email/);
    // ...and offers to start again, for the same request.
    assert.ok(
      refusal.includes(
        `<a class="button primary" href="/signin?return_to=${encodeURIComponent(back)}">Start again</a>`,
      ),
      "start again",
    );

    // Canceled at the provider: said so, with a way to start again.
    const quitter = new Browser(h.fetch);
    const chooser = await quitter.request(start);
    const standin = /href="(\/signin\/standin\?[^"]+)"/.exec(
      await chooser.text(),
    )![1]!;
    const form = await quitter.follow(
      new URL(standin.replace(/&#38;/g, "&"), AUTH),
    );
    const fields = formOf(await form.response.text());
    const canceled = await quitter.submit(form.url, fields.action, {
      ...fields.fields,
      decision: "deny",
    });
    assert.equal(canceled.response.status, 403);
    const said = await canceled.response.text();
    assert.match(said, /Sign-in canceled/);
    assert.match(said, />Start again<\/a>/);

    // The provider's callback, opened in another browser.
    const ada = new Browser(h.fetch);
    const toCallback = await signInThroughStandin(
      ada,
      start,
      "ada@example.com",
      (to) => to.pathname === "/signin/standin/callback",
    );
    const callback = toCallback.stopped!;
    const elsewhere = await new Browser(h.fetch).request(callback);
    assert.equal(elsewhere.status, 400);
    assert.match(await elsewhere.text(), /another browser/);
    // In its own, it signs in and returns where it was asked to.
    const mine = await ada.request(callback);
    assert.equal(mine.status, 302);
    assert.equal(mine.headers.get("location"), back);
    assert.notEqual(ada.cookie(AUTH, "__Host-vizmode-session"), undefined);
    const cookie = mine.headers
      .getSetCookie()
      .find((c) => c.startsWith("__Host-vizmode-session="))!;
    assert.match(
      cookie,
      /; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=\d+/,
    );
    // A state that has been tampered with opens to nothing.
    // A character in the middle, changed to another, so the decoded bytes
    // always differ: the last characters of base64url carry padding bits,
    // and overwriting them sometimes left the state as it was.
    const tampered = new URL(callback);
    const state = tampered.searchParams.get("state")!;
    const at = Math.floor(state.length / 2);
    tampered.searchParams.set(
      "state",
      `${state.slice(0, at)}${state[at] === "A" ? "B" : "A"}${state.slice(at + 1)}`,
    );
    const opened = await ada.request(tampered);
    assert.equal(opened.status, 400);
    assert.match(await opened.text(), /This sign-in link does not work/);

    for (const to of [
      "https://evil.example/authorize",
      `${AUTH}/not-authorize`,
      "http://localhost:8788@evil.example/authorize",
      `${AUTH}/authorize#x`,
      "/authorize",
    ]) {
      const r = await ada.request(
        `${AUTH}/signin?return_to=${encodeURIComponent(to)}`,
      );
      assert.equal(r.status, 400, to);
      assert.match(
        await r.text(),
        /This link leads outside VizMode|This sign-in link is incomplete/,
        to,
      );
    }
    // Signed out, the session is gone for good, not just its cookie.
    const token = ada.cookie(AUTH, "__Host-vizmode-session")!;
    assert.match(
      await (await ada.request(`${AUTH}/`)).text(),
      /You are signed in/,
    );
    // Another site's form signs no one out: not on the server, and not
    // by clearing the cookie in its answer either.
    for (const headers of [
      { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "cross-site" },
      { origin: "null" },
      {},
    ]) {
      const forged = await ada.request(`${AUTH}/signout`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          ...headers,
        },
        body: new URLSearchParams({ return_to: `${SITE}/` }).toString(),
      });
      assert.equal(forged.status, 403, JSON.stringify(headers));
      assert.match(await forged.text(), /did not come from VizMode/);
      assert.equal(ada.cookie(AUTH, "__Host-vizmode-session"), token);
    }
    assert.match(
      await (await ada.request(`${AUTH}/`)).text(),
      /You are signed in/,
    );
    const out = await ada.submit(new URL(`${AUTH}/`), "/signout", {});
    assert.match(await out.response.text(), /You are signed out/);
    assert.equal(ada.cookie(AUTH, "__Host-vizmode-session"), undefined);
    const replayed = new Browser(h.fetch);
    replayed.setCookie(AUTH, "__Host-vizmode-session", token);
    const home = await replayed.request(`${AUTH}/`);
    assert.match(await home.text(), /You are not signed in/);
    assert.deepEqual(refused(h.server), []);
  });

  void test("the pages' fonts and drawings are this Worker's own", async () => {
    for (const [file, type] of [
      ["inter-400.woff2", "font/woff2"],
      ["inter-600.woff2", "font/woff2"],
      ["inter-display-600.woff2", "font/woff2"],
      ["google-sans-500.woff2", "font/woff2"],
      ["google-g.svg", "image/svg+xml"],
      ["favicon.svg", "image/svg+xml"],
    ] as const) {
      const r = await h.fetch(`${AUTH}/signin/assets/${file}`);
      assert.equal(r.status, 200, file);
      assert.equal(r.headers.get("content-type"), type, file);
      assert.equal(r.headers.get("x-content-type-options"), "nosniff");
      const body = new Uint8Array(await r.arrayBuffer());
      assert.ok(body.byteLength > 500, file);
      if (type === "font/woff2") {
        assert.equal(new TextDecoder().decode(body.slice(0, 4)), "wOF2", file);
      }
    }
    assert.equal((await h.fetch(`${AUTH}/signin/assets/x.js`)).status, 404);
    assert.equal(
      (
        await h.fetch(`${AUTH}/signin/assets/inter-400.woff2`, {
          method: "POST",
        })
      ).status,
      405,
    );
    const nowhere = await h.fetch(`${AUTH}/signin/x/y`);
    assert.equal(nowhere.status, 404);
    assert.match(await nowhere.text(), /There is no page here/);
  });

  void test("the site signs in through this session, and learns whose it is over RPC", async () => {
    const ada = new Browser(h.fetch);
    const page = `${SITE}/mine`;
    const done = await signInThroughStandin(
      ada,
      `${AUTH}/signin?return_to=${encodeURIComponent(page)}`,
      "ada@example.com",
      (to) => to.origin === SITE,
    );
    assert.equal(done.stopped?.toString(), page, "back on the site's page");
    const token = ada.cookie(AUTH, "__Host-vizmode-session")!;
    const asSite = (path: string) =>
      h.server
        .getWorker("vizmode")
        .fetch(`http://site${path}?token=${encodeURIComponent(token)}`);
    const visitor = (await (await asSite("/")).json()) as {
      email: string;
      personId: string;
    };
    assert.equal(visitor.email, "ada@example.com");
    assert.match(visitor.personId, /^[0-9a-f]{32}$/);
    // The site may not use vizmode-mcp's methods.
    const viewer = await asSite("/viewer");
    assert.equal(viewer.status, 403);
    assert.match(await viewer.text(), /not a caller of vizmode-auth/);

    // The site's Sign out ends the session and goes back to the site.
    const out = await ada.request(`${AUTH}/signout`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: SITE,
        "sec-fetch-site": "same-site",
      },
      body: new URLSearchParams({ return_to: `${SITE}/` }).toString(),
    });
    assert.equal(out.status, 302);
    assert.equal(out.headers.get("location"), `${SITE}/`);
    assert.equal(await (await asSite("/")).json(), null, "ended for good");
    assert.deepEqual(refused(h.server), []);
  });

  void test("the RPC refuses a Worker its binding does not name", async () => {
    const r = await h.server.getWorker("intruder").fetch("http://intruder/");
    assert.equal(r.status, 403);
    assert.match(await r.text(), /not a caller of vizmode-auth/);
  });

  void test("deleting an account takes the live session itself, and leaves no grant, token or person", async () => {
    /** A person signed in to a registered client, with its refresh token. */
    const connected = async (email: string) => {
      const clientId = await register(h);
      const browser = new Browser(h.fetch);
      const { verifier, challenge } = pkce();
      const code = (
        await codeFor(browser, authorizeUrl(clientId, challenge), email)
      ).searchParams.get("code")!;
      const issued = await token(h, {
        grant_type: "authorization_code",
        code,
        client_id: clientId,
        redirect_uri: REDIRECT,
        code_verifier: verifier,
        resource: RESOURCE,
      });
      assert.equal(issued.status, 200, JSON.stringify(issued.body));
      const session = browser.cookie(AUTH, "__Host-vizmode-session")!;
      return {
        clientId,
        browser,
        session,
        personId: session.split(".")[0]!,
        refresh: issued.body["refresh_token"] as string,
      };
    };
    const refreshes = async (p: { clientId: string; refresh: string }) => {
      const r = await token(h, {
        grant_type: "refresh_token",
        refresh_token: p.refresh,
        client_id: p.clientId,
        resource: RESOURCE,
      });
      if (r.status === 200) {
        p.refresh = r.body["refresh_token"] as string;
      }
      return r.status;
    };
    const asSite = async (path: string, session: string) =>
      await (
        await h.server
          .getWorker("vizmode")
          .fetch(`http://site${path}?token=${encodeURIComponent(session)}`)
      ).json();
    interface Kv {
      list(options: { prefix: string }): Promise<{ keys: { name: string }[] }>;
    }
    const kv = (
      await h.server.getWorker<{ OAUTH_KV: Kv }>("vizmode-auth").getEnv()
    ).OAUTH_KV;
    const keysOf = async (personId: string) =>
      [
        ...(await kv.list({ prefix: `grant:${personId}:` })).keys,
        ...(await kv.list({ prefix: `token:${personId}:` })).keys,
      ].map((k) => k.name);

    const ada = await connected("ada-closes@example.com");
    const eve = await connected("eve-stays@example.com");
    assert.ok((await keysOf(ada.personId)).length > 0, "Ada has a grant");

    // A Worker the binding doesn't name can't, whatever it holds.
    const intruding = await h.server
      .getWorker("intruder")
      .fetch(`http://intruder/close?token=${encodeURIComponent(ada.session)}`);
    assert.equal(intruding.status, 403);
    // Nor does anything but Ada's own live session close her account:
    // a token made up for her id, or no token at all.
    const forged = `${ada.personId}.${"A".repeat(43)}`;
    for (const t of [forged, "", "garbage", `${ada.personId}.`]) {
      assert.equal(await asSite("/close", t), false, JSON.stringify(t));
    }
    assert.notEqual(await asSite("/", ada.session), null, "Ada as she was");
    assert.equal(await refreshes(ada), 200, "her client as it was");

    // An ended session closes nothing: Eve signs out, and her old
    // cookie deletes nothing of hers.
    const evesOld = eve.session;
    await eve.browser.request(`${AUTH}/signout`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: AUTH,
      },
      body: "",
    });
    assert.equal(await asSite("/close", evesOld), false);
    assert.equal(await refreshes(eve), 200, "Eve's client still works");

    // Ada's own session deletes her account.
    assert.equal(await asSite("/close", ada.session), true);
    assert.equal(await asSite("/", ada.session), null, "signed out everywhere");
    assert.equal(await refreshes(ada), 400, "her client's access is gone");
    assert.deepEqual(await keysOf(ada.personId), [], "no grant or token left");
    assert.equal(await asSite("/close", ada.session), false, "once only");
    assert.ok((await keysOf(eve.personId)).length > 0, "Eve's grant stays");
    assert.equal(await refreshes(eve), 200);

    // Signing in again is a new account, with nothing of the old.
    const again = new Browser(h.fetch);
    await signedIn(again, "ada-closes@example.com");
    const fresh = again.cookie(AUTH, "__Host-vizmode-session")!;
    assert.notEqual(fresh, ada.session);
    assert.deepEqual(await keysOf(ada.personId), []);
    assert.deepEqual(refused(h.server), []);
  });

  void test("a grant made moments before deletion, which the store's lagging lists missed, is never exchanged and is revoked", async () => {
    // KV's lists lag its writes by up to about a minute (#146): played
    // here by putting back, after the deletion, every record of the
    // person's the store held just before it.
    interface Kv {
      list(options: { prefix: string }): Promise<{ keys: { name: string }[] }>;
      get(key: string): Promise<string | null>;
      put(key: string, value: string): Promise<void>;
    }
    const kv = (
      await h.server.getWorker<{ OAUTH_KV: Kv }>("vizmode-auth").getEnv()
    ).OAUTH_KV;
    const recordsOf = async (personId: string) => {
      const out = new Map<string, string>();
      for (const prefix of [`grant:${personId}:`, `token:${personId}:`]) {
        for (const k of (await kv.list({ prefix })).keys) {
          out.set(k.name, (await kv.get(k.name))!);
        }
      }
      return out;
    };
    const lag = async (records: ReadonlyMap<string, string>) => {
      for (const [k, v] of records) {
        await kv.put(k, v);
      }
    };
    const close = async (session: string) =>
      await (
        await h.server
          .getWorker("vizmode")
          .fetch(`http://site/close?token=${encodeURIComponent(session)}`)
      ).json();

    // Consent given, the grant written, its code not yet exchanged:
    // then the account is deleted.
    const clientId = await register(h);
    const browser = new Browser(h.fetch);
    const { verifier, challenge } = pkce();
    const code = (
      await codeFor(browser, authorizeUrl(clientId, challenge), "uma@x.org")
    ).searchParams.get("code")!;
    const session = browser.cookie(AUTH, "__Host-vizmode-session")!;
    const personId = session.split(".")[0]!;
    const records = await recordsOf(personId);
    assert.equal(records.size, 1, "the grant, with no token yet");
    assert.equal(await close(session), true);
    await lag(records);
    const exchanged = await token(h, {
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_verifier: verifier,
      resource: RESOURCE,
    });
    assert.equal(exchanged.status, 400, JSON.stringify(exchanged.body));
    assert.equal(exchanged.body["error"], "invalid_grant");
    assert.equal(exchanged.body["access_token"], undefined);
    assert.deepEqual([...(await recordsOf(personId)).keys()], [], "revoked");

    // A refresh token of a grant that escaped, after the same person
    // signed in again: a new account, which the old grant is not for.
    const ivy = new Browser(h.fetch);
    const p2 = pkce();
    const code2 = (
      await codeFor(ivy, authorizeUrl(clientId, p2.challenge), "ivy@x.org")
    ).searchParams.get("code")!;
    const issued = await token(h, {
      grant_type: "authorization_code",
      code: code2,
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_verifier: p2.verifier,
      resource: RESOURCE,
    });
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    const ivySession = ivy.cookie(AUTH, "__Host-vizmode-session")!;
    const ivysRecords = await recordsOf(ivySession.split(".")[0]!);
    assert.equal(await close(ivySession), true);
    await signedIn(new Browser(h.fetch), "ivy@x.org");
    await lag(ivysRecords);
    const renewed = await token(h, {
      grant_type: "refresh_token",
      refresh_token: issued.body["refresh_token"] as string,
      client_id: clientId,
    });
    assert.equal(renewed.status, 400, JSON.stringify(renewed.body));
    assert.equal(renewed.body["error"], "invalid_grant");
    assert.equal(
      [...(await recordsOf(ivySession.split(".")[0]!)).keys()].filter((k) =>
        k.startsWith("grant:"),
      ).length,
      0,
      "the old grant is revoked",
    );
    assert.deepEqual(refused(h.server), []);
  });

  void test("a client whose metadata document cannot be fetched is not trusted, and nothing leaves", async () => {
    const browser = new Browser(h.fetch);
    await signedIn(browser);
    const r = await browser.request(
      authorizeUrl("https://unknown.example/client.json", pkce().challenge),
    );
    assert.equal(r.status, 400);
    const html = await r.text();
    assert.match(html, /VizMode could not verify this app/);
    assert.match(html, /the one at unknown\.example did not load/);
    assert.ok(refused(h.server).length > 0, "the guard refused the fetch");
    h.server.clearLogs();
  });

  void test("registration is limited per address", async () => {
    // Past REGISTER_LIMIT's 10 a minute, in one of the limiter's minutes.
    const statuses = await inOneWindow(async () => {
      const seen: number[] = [];
      for (let i = 0; i < 12; i++) {
        const r = await h.fetch(`${AUTH}/oauth/register`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            redirect_uris: [REDIRECT],
            token_endpoint_auth_method: "none",
          }),
        });
        await r.arrayBuffer();
        seen.push(r.status);
      }
      return seen;
    });
    assert.ok(statuses.includes(429), statuses.join(" "));
  });
});

void suite("the stand-in provider", () => {
  const signinPage = async (h: Harness, url: string) => {
    const r = await h.fetch(
      `${url}/signin?return_to=${encodeURIComponent(`${url}/authorize`)}`,
    );
    return r.text();
  };

  void test("is never offered with an issuer that is not this computer", async () => {
    const h = await harness({ VIZMODE_ISSUER: "https://auth.example" });
    try {
      const r = await h.fetch(
        `http://localhost:8788/standin/authorize?client_id=vizmode-auth`,
      );
      assert.equal(r.status, 404);
      assert.equal(
        (await h.fetch("https://auth.example/standin/userinfo")).status,
        404,
      );
      assert.match(
        await signinPage(h, "https://auth.example"),
        /No way of signing in is configured/,
      );
    } finally {
      await h.server.close();
    }
  });

  void test("is never offered without VIZMODE_STANDIN, nor to a request for another host", async () => {
    const h = await harness({ VIZMODE_STANDIN: "" });
    try {
      assert.equal(
        (await h.fetch(`${AUTH}/standin/authorize?client_id=vizmode-auth`))
          .status,
        404,
      );
    } finally {
      await h.server.close();
    }
    const open = await harness();
    try {
      assert.equal(
        (await open.fetch("https://vizmode.example/standin/userinfo")).status,
        404,
      );
      assert.match(await signinPage(open, AUTH), /\/signin\/standin\?/);
    } finally {
      await open.server.close();
    }
  });
});

void suite("refresh tokens", () => {
  let h: Harness;

  before(async () => {
    // A second's grace for a replaced token, where production's is
    // five minutes (oauth/oauth-refresh.ts).
    h = await harness({ VIZMODE_TEST_REFRESH_GRACE_MS: "1000" });
  });

  after(async () => {
    await h?.server.close();
  });

  /** A registered client's grant for `email`: its first tokens. */
  const grant = async (email: string) => {
    const clientId = await register(h);
    const browser = new Browser(h.fetch);
    const { verifier, challenge } = pkce();
    const code = (
      await codeFor(browser, authorizeUrl(clientId, challenge), email)
    ).searchParams.get("code")!;
    const issued = await token(h, {
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_verifier: verifier,
    });
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    return { clientId, refresh: String(issued.body["refresh_token"]) };
  };

  const renew = (clientId: string, refresh: string) =>
    token(h, {
      grant_type: "refresh_token",
      refresh_token: refresh,
      client_id: clientId,
    });

  /** The grant's record in the store, by any of its refresh tokens. */
  const record = (refresh: string) => {
    const [userId, grantId] = refresh.split(":");
    const at = `http://store/?key=${encodeURIComponent(`grant:${userId}:${grantId}`)}`;
    const s = h.server.getWorker("store");
    return {
      read: async () =>
        (await (await s.fetch(at)).json()) as Record<string, unknown>,
      write: async (value: Record<string, unknown>) => {
        await s.fetch(at, { method: "PUT", body: JSON.stringify(value) });
      },
    };
  };

  const pause = (ms: number) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });

  void test("a replaced token is a retry for its grace, and presented after it ends the grant", async () => {
    const { clientId, refresh: r1 } = await grant("ada@example.com");
    const second = await renew(clientId, r1);
    assert.equal(second.status, 200);
    // The answer was lost, say, and the client tries again with r1:
    // taken, as the library takes the token it just replaced.
    const retried = await renew(clientId, r1);
    assert.equal(retried.status, 200, "a retry within the grace");
    const r3 = String(retried.body["refresh_token"]);
    await pause(1500);
    // r1 again, past its grace: whoever holds it beside the client is
    // not the client, and the grant ends, with the client's r3.
    const replayed = await renew(clientId, r1);
    assert.equal(replayed.status, 400, JSON.stringify(replayed.body));
    assert.equal(replayed.body["error"], "invalid_grant");
    assert.match(String(replayed.body["error_description"]), /replaced/);
    const after = await renew(clientId, r3);
    assert.equal(after.body["error"], "invalid_grant", "the grant is gone");
  });

  void test("a client that renews in turn is never refused, however long between", async () => {
    const { clientId, refresh } = await grant("bea@example.com");
    let current = refresh;
    for (let i = 0; i < 3; i++) {
      const next = await renew(clientId, current);
      assert.equal(next.status, 200, JSON.stringify(next.body));
      current = String(next.body["refresh_token"]);
      await pause(600);
    }
    // A token older than the one just replaced is refused, as the
    // library refuses it, and ends nothing.
    assert.equal(
      (await renew(clientId, refresh)).body["error"],
      "invalid_grant",
    );
    assert.equal((await renew(clientId, current)).status, 200);
  });

  void test("a grant lives a year in all, however often it is refreshed", async () => {
    const day = 24 * 60 * 60;
    const now = () => Math.floor(Date.now() / 1000);
    // A grant with an hour of its year left: renewed for that hour, not
    // for a month.
    const ending = await grant("cy@example.com");
    const first = await renew(ending.clientId, ending.refresh);
    assert.equal(first.status, 200);
    const held = record(ending.refresh);
    const made = now() - 365 * day + 3600;
    await held.write({ ...(await held.read()), createdAt: made });
    const late = await renew(
      ending.clientId,
      String(first.body["refresh_token"]),
    );
    assert.equal(late.status, 200, JSON.stringify(late.body));
    assert.ok(Number(late.body["expires_in"]) <= 3600);
    const expiresAt = Number((await held.read())["expiresAt"]);
    assert.ok(
      expiresAt <= made + 365 * day,
      `renewed to ${expiresAt - (made + 365 * day)} s past its year`,
    );
    // A grant whose year is over is refused.
    const over = await grant("dee@example.com");
    const used = await renew(over.clientId, over.refresh);
    const old = record(over.refresh);
    await old.write({ ...(await old.read()), createdAt: now() - 365 * day });
    const refused = await renew(
      over.clientId,
      String(used.body["refresh_token"]),
    );
    assert.equal(refused.status, 400, JSON.stringify(refused.body));
    assert.equal(refused.body["error"], "invalid_grant");
    assert.match(String(refused.body["error_description"]), /year/);
  });
});
