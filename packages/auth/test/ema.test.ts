/**
 * Auto-connect's own decisions, without a Worker: which issuers are
 * Claude's, which the maintainer may register, what a discovery
 * document must say and where its keys may be, each jti spent once,
 * the bucket on new accounts, and the words a refusal is answered in.
 * The whole exchange runs in workerd in auto-connect.test.ts.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const { isClaudeIssuer, issuerProblem, kindOf } =
  await import("../src/issuer/issuer.ts");
const { discover, discoveryUrl, forgetDiscoveries, readDiscovery, ttlOf } =
  await import("../src/ema/ema-discovery.ts");
const {
  accountKey,
  describe,
  exchange,
  isClaudeBearer,
  limitIssuer,
  mayUseGrant,
  trace,
} = await import("../src/ema/ema-ops.ts");
const { CLAUDE_CLIENT } = await import("../src/ema/ema.ts");
const ReplaySql = await import("../src/replay/replay-sql.ts");
const MemberSql = await import("../src/member/member-sql.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");
const { emailHash } = await import("../src/directory/directory-client.ts");
const { personIdOf } = await import("../src/person/person-ops.ts");

const ACME = "https://identity.anthropic.com/issuers/iss_01ABCdef-_9";

void suite("Claude's issuers", () => {
  void test("are https://identity.anthropic.com/issuers/<id>, written exactly", () => {
    assert.equal(isClaudeIssuer(ACME), true);
    assert.equal(kindOf(ACME), "claude");
    for (const iss of [
      "https://identity.anthropic.com/agents",
      "https://identity.anthropic.com/issuers/",
      "https://identity.anthropic.com/issuers/a/b",
      `${ACME}/`,
      `${ACME}?x=1`,
      `${ACME}#x`,
      "https://Identity.anthropic.com/issuers/iss_1",
      "https://identity.anthropic.com:443/issuers/iss_1",
      "https://identity.anthropic.com/issuers/%69ss_1",
      "https://identity.anthropic.com/issuers/../issuers/iss_1",
      "https://identity.anthropic.com.evil.example/issuers/iss_1",
      "https://evil.example/identity.anthropic.com/issuers/iss_1",
      "https://user@identity.anthropic.com/issuers/iss_1",
      "http://identity.anthropic.com/issuers/iss_1",
      `https://identity.anthropic.com/issuers/${"a".repeat(129)}`,
    ]) {
      assert.equal(isClaudeIssuer(iss), false, iss);
    }
    assert.equal(kindOf("https://acme.okta.example"), "organization");
  });

  void test("the maintainer registers only https issuers written as assertions name them", () => {
    assert.equal(issuerProblem(ACME), undefined);
    assert.equal(issuerProblem("https://acme.okta.example"), undefined);
    assert.equal(issuerProblem("https://acme.okta.example/"), undefined);
    assert.equal(
      issuerProblem("https://acme.okta.example/oauth2/default"),
      undefined,
    );
    for (const iss of [
      "http://acme.okta.example",
      "https://u:p@acme.okta.example",
      "https://acme.okta.example?x",
      "https://acme.okta.example/#",
      "https://ACME.okta.example",
      "https://acme.okta.example/a/../b",
      "https://identity.anthropic.com/agents",
      "https://identity.anthropic.com",
      "nope",
      `https://x.example/${"a".repeat(600)}`,
    ]) {
      assert.notEqual(issuerProblem(iss), undefined, iss);
    }
  });

  void test("only Claude's confidential client may use the grant", () => {
    assert.equal(mayUseGrant({ clientId: CLAUDE_CLIENT }), true);
    assert.equal(
      mayUseGrant({
        clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata",
      }),
      false,
    );
    assert.equal(mayUseGrant({ clientId: `${CLAUDE_CLIENT}/` }), false);
  });

  void test("a member's account is the issuer's and subject's, never their email's", async () => {
    const a = await personIdOf("claude", `${ACME}#sub-1`);
    assert.match(a, /^[0-9a-f]{32}$/);
    assert.notEqual(a, await personIdOf("claude", `${ACME}x#sub-1`));
    assert.notEqual(a, await personIdOf("google", `${ACME}#sub-1`));
    assert.equal(
      await emailHash(" Alex@Example.com "),
      await emailHash("alex@example.com"),
    );
    assert.notEqual(
      await emailHash("alex+1@example.com"),
      await emailHash("alex@example.com"),
    );
  });
});

void suite("a member's account", () => {
  void test("is a Claude member's email at their issuer, with the sub kept beside it", () => {
    assert.deepEqual(
      accountKey({ iss: ACME, sub: "s1", email: "Alex.B+x@Example.COM" }),
      {
        ok: true,
        provider: "claude",
        subject: `${ACME}#alex.b+x@example.com`,
        email: "alex.b+x@example.com",
        assertedSubject: "s1",
      },
    );
    const other = accountKey({
      iss: ACME,
      sub: "s2",
      email: "alex.b+x@example.com",
    });
    assert.equal(other.ok && other.subject, `${ACME}#alex.b+x@example.com`);
    for (const email of [undefined, "", "alex", "a b@example.com", 7]) {
      const r = accountKey({ iss: ACME, sub: "s1", email });
      assert.equal(r.ok, false, String(email));
      assert.match((r as { description: string }).description, /email/);
    }
  });

  void test("is an identity provider's member's sub at their issuer, with or without an email", () => {
    const okta = "https://acme.okta.example";
    assert.deepEqual(
      accountKey({ iss: okta, sub: "00u1", email: "Pat@acme.example" }),
      {
        ok: true,
        provider: "organization",
        subject: `${okta}#00u1`,
        email: "Pat@acme.example",
        assertedSubject: null,
      },
    );
    assert.equal(accountKey({ iss: okta, sub: "00u1" }).ok, true);
  });
});

void suite("limits", () => {
  void test("an issuer's exchanges are limited by its own key, and refused as temporarily_unavailable", async () => {
    const keys: string[] = [];
    const limiter = (success: boolean): RateLimit => ({
      limit: ({ key }: { key: string }) => {
        keys.push(key);
        return Promise.resolve({ success });
      },
    });
    assert.equal(await limitIssuer(limiter(true), ACME), undefined);
    const refused = await limitIssuer(limiter(false), ACME);
    assert.equal(refused?.error, "temporarily_unavailable");
    assert.equal(refused?.retryAfterSeconds, 60);
    assert.deepEqual(keys, [`ema ${ACME}`, `ema ${ACME}`]);
  });

  void test("only Claude's client's JWT bearer grant skips the per-address limit", async () => {
    const form = (
      body: Record<string, string> | string,
      type = "application/x-www-form-urlencoded",
      headers: Record<string, string> = {},
    ) =>
      new Request("https://vizmode.ai/oauth/token", {
        method: "POST",
        headers: { "content-type": type, ...headers },
        body:
          typeof body === "string"
            ? body
            : new URLSearchParams(body).toString(),
      });
    const BEARER = "urn:ietf:params:oauth:grant-type:jwt-bearer";
    const claimsOf = (iss: string) =>
      `e30.${btoa(JSON.stringify({ iss, sub: iss })).replace(/=+$/, "")}.c2ln`;
    const byId = form({
      grant_type: BEARER,
      assertion: "x",
      client_id: CLAUDE_CLIENT,
    });
    assert.equal(await isClaudeBearer(byId), true);
    assert.match(await byId.text(), /client_id=/, "left for the library");
    // Named by its client assertion alone, as the library finds it.
    assert.equal(
      await isClaudeBearer(
        form({
          grant_type: BEARER,
          assertion: "x",
          client_assertion: claimsOf(CLAUDE_CLIENT),
        }),
      ),
      true,
    );
    for (const [label, given] of [
      [
        "another client by id",
        form({
          grant_type: BEARER,
          assertion: "x",
          client_id: "https://attacker.example/client.json",
        }),
      ],
      [
        "another client by its assertion",
        form({
          grant_type: BEARER,
          assertion: "x",
          client_assertion: claimsOf("https://attacker.example/client.json"),
        }),
      ],
      ["no client", form({ grant_type: BEARER, assertion: "x" })],
      [
        "a client_id that is not the assertion's",
        form({
          grant_type: BEARER,
          assertion: "x",
          client_id: "https://attacker.example/client.json",
          client_assertion: claimsOf(CLAUDE_CLIENT),
        }),
      ],
      [
        "Basic authentication",
        form({ grant_type: BEARER, assertion: "x" }, undefined, {
          authorization: `Basic ${btoa(`${encodeURIComponent(CLAUDE_CLIENT)}:x`)}`,
        }),
      ],
      [
        "the code grant",
        form({ grant_type: "authorization_code", client_id: CLAUDE_CLIENT }),
      ],
      ["no grant", form({ assertion: "x", client_id: CLAUDE_CLIENT })],
      [
        "two grants",
        `grant_type=${encodeURIComponent(BEARER)}&grant_type=refresh_token&client_id=${encodeURIComponent(CLAUDE_CLIENT)}`,
      ],
      [
        "JSON",
        form(
          JSON.stringify({ grant_type: BEARER, client_id: CLAUDE_CLIENT }),
          "application/json",
        ),
      ],
    ] as const) {
      const request = typeof given === "string" ? form(given) : given;
      assert.equal(await isClaudeBearer(request), false, label);
    }
  });
});

void suite("discovery", () => {
  const doc = (o: Record<string, unknown>) => JSON.stringify(o);

  void test("is the issuer's openid-configuration, whose issuer is the issuer", () => {
    assert.equal(
      discoveryUrl(ACME),
      `${ACME}/.well-known/openid-configuration`,
    );
    assert.equal(
      discoveryUrl("https://idp.example/"),
      "https://idp.example/.well-known/openid-configuration",
    );
    const good = readDiscovery(
      ACME,
      doc({ issuer: ACME, jwks_uri: `${ACME}/jwks.json` }),
    );
    assert.deepEqual(good, {
      ok: true,
      value: { issuer: ACME, jwksUri: `${ACME}/jwks.json` },
    });
    const bad = (body: string, problem: RegExp, iss = ACME) => {
      const r = readDiscovery(iss, body);
      assert.equal(r.ok, false);
      assert.match((r as { problem: string }).problem, problem);
    };
    bad("{", /not JSON/);
    bad("[]", /issuer/);
    bad(
      doc({ issuer: `${ACME}/`, jwks_uri: `${ACME}/jwks.json` }),
      /names the issuer/,
    );
    bad(
      doc({
        issuer: "https://identity.anthropic.com/issuers/other",
        jwks_uri: `${ACME}/jwks.json`,
      }),
      /names the issuer/,
    );
    bad(doc({ issuer: ACME }), /jwks_uri/);
    bad(
      doc({ issuer: ACME, jwks_uri: "http://identity.anthropic.com/k" }),
      /jwks_uri/,
    );
    // A Claude issuer's keys stay on Anthropic's host.
    bad(
      doc({ issuer: ACME, jwks_uri: "https://evil.example/jwks.json" }),
      /not https:\/\/identity\.anthropic\.com/,
    );
    // An identity provider's may be anywhere https.
    assert.equal(
      readDiscovery(
        "https://idp.example",
        doc({
          issuer: "https://idp.example",
          jwks_uri: "https://keys.idp.example/k",
        }),
      ).ok,
      true,
    );
  });

  void test("follows no redirect, takes only a 200, and keeps it as its Cache-Control says, within bounds", async () => {
    forgetDiscoveries();
    const asked: { url: string; init: RequestInit }[] = [];
    let answer = () =>
      new Response(doc({ issuer: ACME, jwks_uri: `${ACME}/jwks.json` }), {
        headers: { "cache-control": "public, max-age=300" },
      });
    const get = (url: string, init: RequestInit) => {
      asked.push({ url, init });
      return Promise.resolve(answer());
    };
    const t = 1_000_000;
    assert.equal((await discover(ACME, t, get)).ok, true);
    assert.equal(asked[0]!.init.redirect, "manual");
    assert.equal((await discover(ACME, t + 299_000, get)).ok, true);
    assert.equal(asked.length, 1, "kept for its max-age");
    assert.equal((await discover(ACME, t + 301_000, get)).ok, true);
    assert.equal(asked.length, 2, "fetched again after");
    forgetDiscoveries();
    answer = () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://evil.example" },
      });
    const moved = await discover(ACME, t, get);
    assert.equal(moved.ok, false);
    assert.match((moved as { problem: string }).problem, /answered 302/);
    answer = () => new Response("x".repeat(70_000));
    assert.match(
      ((await discover(ACME, t, get)) as { problem: string }).problem,
      /too large/,
    );
    const failing = () => Promise.reject(new Error("offline"));
    assert.match(
      ((await discover(ACME, t, failing)) as { problem: string }).problem,
      /could not be fetched/,
    );
    assert.equal(ttlOf(null), 300);
    assert.equal(ttlOf("max-age=5"), 60);
    assert.equal(ttlOf("public, max-age=86400"), 3600);
    assert.equal(ttlOf("no-store"), 300);
  });
});

void suite("an issuer's object", () => {
  void test("spends each jti once, and forgets it only once it has expired", () => {
    const { sql } = memorySql();
    applyAspectMigrations(sql, ReplaySql.migrations);
    const t = 1_000_000;
    assert.equal(ReplaySql.spend(sql, "a", t + 60_000, t), true);
    assert.equal(ReplaySql.spend(sql, "a", t + 60_000, t + 1), false);
    assert.equal(ReplaySql.spend(sql, "b", t + 60_000, t + 2), true);
    assert.equal(ReplaySql.spend(sql, "a", t + 60_000, t + 59_999), false);
    // Past its expiry it is swept, and could no longer have been accepted.
    assert.equal(ReplaySql.spend(sql, "a", t + 200_000, t + 60_000), true);
  });

  void test("makes 100 accounts at once, then 100 an hour", () => {
    const { sql } = memorySql();
    applyAspectMigrations(sql, MemberSql.migrations);
    const t = 1_000_000;
    for (let i = 0; i < 100; i++) {
      assert.equal(MemberSql.admitAccount(sql, t).ok, true, `account ${i}`);
    }
    const refused = MemberSql.admitAccount(sql, t);
    assert.equal(refused.ok, false);
    assert.equal(
      (refused as { retryAfterSeconds: number }).retryAfterSeconds,
      36,
    );
    assert.equal(MemberSql.admitAccount(sql, t + 36_000).ok, true);
    assert.equal(MemberSql.admitAccount(sql, t + 36_000).ok, false);
    assert.equal(MemberSql.admitAccount(sql, t + 36_000 + 3_600_000).ok, true);
  });
});

void suite("refusals", () => {
  void test("say which check failed, for the grant and for the client's own assertion", () => {
    const ema = (reason: string, detail?: unknown) =>
      describe("invalid_grant", {
        category: "enterprise-managed-authorization",
        reason,
        detail,
      });
    assert.match(
      ema("aud_mismatch", { expected: "https://vizmode.ai", got: "x" })!,
      /aud must be https:\/\/vizmode\.ai/,
    );
    assert.match(
      ema("invalid_typ", { got: "JWT" })!,
      /oauth-id-jag\+jwt, not JWT/,
    );
    assert.match(ema("expired")!, /expired/);
    assert.match(ema("replayed")!, /exchanged before/);
    assert.match(ema("signature_failed")!, /signature/);
    assert.match(
      ema("client_id_mismatch", { expected: CLAUDE_CLIENT, got: "x" })!,
      /client_id/,
    );
    assert.equal(
      ema("mapper_denied"),
      undefined,
      "ours are answered by the trace",
    );
    assert.match(
      describe("invalid_client", {
        category: "client-authentication",
        reason: "client_assertion_invalid",
        detail: {
          clientId: CLAUDE_CLIENT,
          reason: "aud_mismatch",
          expected: "https://vizmode.ai",
        },
      })!,
      /client assertion's aud/,
    );
    assert.equal(
      describe("invalid_request", {
        category: "token-endpoint-request",
        reason: "repeated_parameter",
      }),
      undefined,
    );
    assert.equal(describe("invalid_request", undefined), undefined);
  });

  void test("our own are answered in place of the library's, keeping its headers", async () => {
    const request = new Request("https://vizmode.ai/oauth/token", {
      method: "POST",
    });
    const generic = () =>
      Promise.resolve(
        Response.json(
          {
            error: "invalid_grant",
            error_description: "Assertion was not authorized",
          },
          { status: 400, headers: { "access-control-allow-origin": "*" } },
        ),
      );
    const plain = await exchange(request, generic);
    assert.equal(
      (await plain.json<{ error_description: string }>()).error_description,
      "Assertion was not authorized",
    );
    const limited = new Request("https://vizmode.ai/oauth/token", {
      method: "POST",
    });
    const answered = await exchange(limited, (r) => {
      trace(r).denial = {
        error: "temporarily_unavailable",
        description: "later",
        retryAfterSeconds: 36,
      };
      return generic();
    });
    assert.equal(answered.status, 429);
    assert.equal(answered.headers.get("retry-after"), "36");
    assert.equal(answered.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(await answered.json(), {
      error: "temporarily_unavailable",
      error_description: "later",
    });
  });
});
