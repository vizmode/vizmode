/**
 * Google and GitHub sign-in at the HTTP boundary: what the flow sends
 * each provider, and what it makes of their answers, recorded in the
 * shapes their documentation gives. No real client exists yet, so
 * these, with the stand-in's integration tests, are what vouch for the
 * code until one does.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { suite, test } from "node:test";
import type { Env } from "../src/cloudflare.ts";
import { begin, parseReturn } from "../src/signin/signin-flow.ts";
import { exchange, github, google } from "../src/signin/signin-providers.ts";
import { HttpError } from "../src/util/http.ts";

const env = {
  VIZMODE_ISSUER: "https://vizmode.ai",
  VIZMODE_MCP_ORIGIN: "https://mcp.vizmode.ai",
  VIZMODE_SITE_ORIGIN: "https://vizmode.ai",
  VIZMODE_AUTH_KEY: randomBytes(32).toString("base64"),
  GOOGLE_CLIENT_ID: "google-client.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "google-secret",
  GITHUB_CLIENT_ID: "Iv1.github-client",
  GITHUB_CLIENT_SECRET: "github-secret",
} as unknown as Env;

/** A provider that answers by URL, and remembers what it was asked. */
function recorded(answers: Record<string, () => Response>) {
  const asked: Request[] = [];
  const fetch = (request: Request) => {
    asked.push(request);
    const answer = answers[`${request.method} ${request.url}`];
    assert.ok(answer, `nothing recorded for ${request.method} ${request.url}`);
    return Promise.resolve(answer());
  };
  return { asked, fetch };
}

const GOOGLE_TOKEN = {
  access_token: "ya29.a0AfB_byC-recorded",
  expires_in: 3599,
  scope:
    "openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile",
  token_type: "Bearer",
  id_token: "eyJhbGciOiJSUzI1NiJ9.recorded.signature",
};

const GOOGLE_USERINFO = {
  sub: "110248495921238986420",
  name: "Ada Lovelace",
  given_name: "Ada",
  family_name: "Lovelace",
  picture: "https://lh3.googleusercontent.com/a/recorded",
  email: "ada@gmail.com",
  email_verified: true,
};

const GITHUB_USER = {
  login: "octocat",
  id: 583231,
  node_id: "MDQ6VXNlcjU4MzIzMQ==",
  name: "The Octocat",
  email: null,
};

const GITHUB_EMAILS = [
  {
    email: "octo@old.example",
    primary: false,
    verified: true,
    visibility: null,
  },
  {
    email: "octocat@github.com",
    primary: true,
    verified: true,
    visibility: "public",
  },
];

void suite("Google", () => {
  void test("is offered only with its client's id and secret", () => {
    const f = recorded({}).fetch;
    assert.equal(google({ ...env, GOOGLE_CLIENT_ID: "" }, f), undefined);
    assert.equal(
      google({ ...env, GOOGLE_CLIENT_SECRET: undefined } as unknown as Env, f),
      undefined,
    );
    assert.ok(google(env, f));
  });

  void test("is asked for a code with PKCE, its scopes, and state bound to the browser", async () => {
    const provider = google(env, recorded({}).fetch)!;
    const started = await begin(env, provider, {
      kind: "authorize",
      url: "https://vizmode.ai/authorize?client_id=x",
    });
    assert.equal(started.status, 302);
    const to = new URL(started.headers.get("location")!);
    assert.equal(
      to.origin + to.pathname,
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    const q = to.searchParams;
    assert.equal(q.get("response_type"), "code");
    assert.equal(q.get("client_id"), env.GOOGLE_CLIENT_ID);
    assert.equal(
      q.get("redirect_uri"),
      "https://vizmode.ai/signin/google/callback",
    );
    assert.equal(q.get("scope"), "openid email profile");
    assert.equal(q.get("code_challenge_method"), "S256");
    assert.match(q.get("code_challenge")!, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(q.get("prompt"), "select_account");
    assert.ok((q.get("state") ?? "").length > 100, "sealed state");
    const cookie = started.headers.getSetCookie()[0]!;
    assert.match(
      cookie,
      /^__Host-vizmode-signin-[A-Za-z0-9_-]{12}=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/,
    );
  });

  void test("exchanges the code with its verifier, and reads a verified email", async () => {
    const { asked, fetch } = recorded({
      "POST https://oauth2.googleapis.com/token": () =>
        Response.json(GOOGLE_TOKEN),
      "GET https://openidconnect.googleapis.com/v1/userinfo": () =>
        Response.json(GOOGLE_USERINFO),
    });
    const provider = google(env, fetch)!;
    const tokens = await exchange(
      provider,
      "4/0AeaYSHrecorded",
      "https://vizmode.ai/signin/google/callback",
      "the-verifier",
    );
    const sent = new URLSearchParams(await asked[0]!.text());
    assert.equal(sent.get("grant_type"), "authorization_code");
    assert.equal(sent.get("code"), "4/0AeaYSHrecorded");
    assert.equal(sent.get("code_verifier"), "the-verifier");
    assert.equal(sent.get("client_secret"), "google-secret");
    assert.equal(
      sent.get("redirect_uri"),
      "https://vizmode.ai/signin/google/callback",
    );
    const profile = await provider.profile(tokens);
    assert.equal(
      asked[1]!.headers.get("authorization"),
      `Bearer ${GOOGLE_TOKEN.access_token}`,
    );
    assert.deepEqual(profile, {
      provider: "google",
      subject: GOOGLE_USERINFO.sub,
      email: "ada@gmail.com",
      name: "Ada Lovelace",
    });
  });

  void test("refuses an email Google has not verified, and says why", async () => {
    const provider = google(
      env,
      recorded({
        "GET https://openidconnect.googleapis.com/v1/userinfo": () =>
          Response.json({ ...GOOGLE_USERINFO, email_verified: false }),
      }).fetch,
    )!;
    await assert.rejects(
      provider.profile({ access_token: "t", token_type: "Bearer" }),
      (e: unknown) =>
        e instanceof HttpError &&
        e.status === 403 &&
        /no verified email/.test(e.message),
    );
  });

  void test("a refused code or a failing provider stops sign-in without its details", async () => {
    const refusing = google(
      env,
      recorded({
        "POST https://oauth2.googleapis.com/token": () =>
          Response.json(
            { error: "invalid_grant", error_description: "Bad Request" },
            { status: 400 },
          ),
      }).fetch,
    )!;
    await assert.rejects(
      exchange(refusing, "c", "https://vizmode.ai/signin/google/callback", "v"),
      (e: unknown) => e instanceof HttpError && e.status === 502,
    );
  });
});

void suite("GitHub", () => {
  const answers = {
    "POST https://github.com/login/oauth/access_token": () =>
      Response.json({
        access_token: "gho_recorded",
        token_type: "bearer",
        scope: "read:user,user:email",
      }),
    "GET https://api.github.com/user": () => Response.json(GITHUB_USER),
    "GET https://api.github.com/user/emails": () =>
      Response.json(GITHUB_EMAILS),
  };

  void test("signs in by the account's id and its primary, verified email", async () => {
    const { asked, fetch } = recorded(answers);
    const provider = github(env, fetch)!;
    const tokens = await exchange(
      provider,
      "recorded-code",
      "https://vizmode.ai/signin/github/callback",
      "the-verifier",
    );
    assert.equal(asked[0]!.headers.get("accept"), "application/json");
    const profile = await provider.profile(tokens);
    for (const r of asked.slice(1)) {
      assert.equal(r.headers.get("authorization"), "Bearer gho_recorded");
      assert.equal(r.headers.get("user-agent"), "vizmode-auth");
    }
    assert.deepEqual(profile, {
      provider: "github",
      subject: "583231",
      email: "octocat@github.com",
      name: "The Octocat",
    });
  });

  void test("refuses an account whose primary email is unverified", async () => {
    const provider = github(
      env,
      recorded({
        ...answers,
        "GET https://api.github.com/user/emails": () =>
          Response.json([
            { email: "octo@old.example", primary: false, verified: true },
            { email: "octocat@github.com", primary: true, verified: false },
          ]),
      }).fetch,
    )!;
    await assert.rejects(
      provider.profile({ access_token: "gho_recorded", token_type: "bearer" }),
      (e: unknown) => e instanceof HttpError && e.status === 403,
    );
  });

  void test("reads a refused code from the body of a 200, as GitHub sends it", async () => {
    const provider = github(
      env,
      recorded({
        "POST https://github.com/login/oauth/access_token": () =>
          Response.json({
            error: "bad_verification_code",
            error_description: "The code passed is incorrect or expired.",
            error_uri: "https://docs.github.com/apps/troubleshooting",
          }),
      }).fetch,
    )!;
    await assert.rejects(
      exchange(
        provider,
        "stale",
        "https://vizmode.ai/signin/github/callback",
        "v",
      ),
      (e: unknown) => e instanceof HttpError && e.status === 400,
    );
  });
});

void suite("Where sign-in may return", () => {
  const challenge = "a".repeat(43);

  void test("to the authorization endpoint here, or a viewer's callback with a challenge", () => {
    assert.deepEqual(
      parseReturn(env, "https://vizmode.ai/authorize?client_id=x", null),
      { kind: "authorize", url: "https://vizmode.ai/authorize?client_id=x" },
    );
    assert.deepEqual(
      parseReturn(
        env,
        "https://mcp.vizmode.ai/auth/callback?to=%2Fs%2Fx",
        challenge,
      ),
      {
        kind: "viewer",
        url: "https://mcp.vizmode.ai/auth/callback?to=%2Fs%2Fx",
        challenge,
      },
    );
  });

  void test("to a page of the site's, which is the issuer's host in production", () => {
    for (const to of [
      "https://vizmode.ai/",
      "https://vizmode.ai/mine",
      "https://vizmode.ai/s/abcd-1234?x=1",
      "https://vizmode.ai/signing-up",
    ]) {
      assert.deepEqual(parseReturn(env, to, null), { kind: "site", url: to });
    }
  });

  void test("and nowhere else", () => {
    for (const [to, c] of [
      // Sign-in's own paths are never a site page to return to.
      ["https://vizmode.ai/signout", null],
      ["https://vizmode.ai/signin/google", null],
      ["https://vizmode.ai/oauth/token", null],
      ["https://vizmode.ai/standin/authorize", null],
      ["https://vizmode.ai/.well-known/oauth-authorization-server", null],
      ["https://vizmode.ai/mine#top", null],
      ["https://www.vizmode.ai/mine", null],
      ["https://evil.example/authorize", null],
      ["https://vizmode.ai.evil.example/authorize", null],
      ["https://vizmode.ai@evil.example/authorize", null],
      ["https://vizmode.ai/authorize#fragment", null],
      ["https://vizmode.ai/signin", null],
      ["http://vizmode.ai/authorize", null],
      ["/authorize", null],
      ["javascript:alert(1)//vizmode.ai/authorize", null],
      ["https://mcp.vizmode.ai/auth/callback", null],
      ["https://mcp.vizmode.ai/auth/callback", "short"],
      ["https://mcp.vizmode.ai/s/x", challenge],
      [null, null],
    ] as const) {
      assert.throws(
        () => parseReturn(env, to, c),
        (e: unknown) => e instanceof HttpError && e.status === 400,
        String(to),
      );
    }
  });
});
