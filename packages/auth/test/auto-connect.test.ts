/**
 * Auto-connect in workerd: Claude's client exchanging an organization
 * member's identity assertion at the token endpoint with the JWT bearer
 * grant (src/ema/), with keys made here for Claude's client and for
 * each issuer, and every document they publish served as a fixture.
 * Each case is one claude.com's Enterprise Managed Auth docs list to
 * check before launch, or one of the coordinator's: the token for a
 * good assertion, and the right refusal, in words an admin can act on,
 * for each way one can be wrong. Nothing reaches the network.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, suite, test } from "node:test";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import { NETWORK_REFUSED } from "../src/util/net.ts";
import type { Signer } from "./jwt.ts";
import {
  base64url,
  CLAUDE_CLIENT,
  CLAUDE_JWKS,
  clientAssertion,
  confidentialClient,
  idJag,
  issuerFixtures,
  jwt,
  jti,
  now,
  signer,
  tokenForm,
} from "./jwt.ts";
import { inOneWindow } from "./limit-window.ts";

const config = new URL("../wrangler.jsonc", import.meta.url);
const maintainer = new URL("./fixtures/maintainer.ts", import.meta.url);

const AUTH = "http://localhost:8788";
const TOKEN = `${AUTH}/oauth/token`;
const RESOURCE = "http://localhost:8787";

/** Two Claude organizations' issuers, and an identity provider's. */
const ACME = "https://identity.anthropic.com/issuers/iss_acme";
const GLOBEX = "https://identity.anthropic.com/issuers/iss_globex";
const OKTA = "https://acme.okta.example/oauth2/default";
/** A client that authenticates as Claude's does, but is not Claude's. */
const OTHER_CLIENT = "https://other.example/oauth/client.json";
const OTHER_JWKS = "https://other.example/oauth/jwks.json";

const claude = signer();
const other = signer();
const acmeKey = signer();
const globexKey = signer();
const oktaKey = signer();
/** A key no one publishes. */
const stranger = signer();

interface Answer {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

void suite("auto-connect", () => {
  let server: TestHarness;
  let auth: (url: string, init?: RequestInit) => Promise<Response>;
  let maint: (path: string, body?: unknown) => Promise<unknown>;

  before(async () => {
    server = createTestHarness({
      workers: [
        {
          configPath: config,
          vars: {
            VIZMODE_NO_NETWORK: "1",
            VIZMODE_TEST_FIXTURES: JSON.stringify({
              [CLAUDE_CLIENT]: confidentialClient(CLAUDE_CLIENT, CLAUDE_JWKS),
              [CLAUDE_JWKS]: JSON.stringify({ keys: [claude.jwk] }),
              [OTHER_CLIENT]: confidentialClient(OTHER_CLIENT, OTHER_JWKS),
              [OTHER_JWKS]: JSON.stringify({ keys: [other.jwk] }),
              ...issuerFixtures(ACME, [acmeKey]),
              ...issuerFixtures(GLOBEX, [globexKey]),
              ...issuerFixtures(
                OKTA,
                [oktaKey],
                "https://acme.okta.example/oauth2/default/v1/keys",
              ),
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
        {
          // vizmode-mcp's side, as its binding names it (fixtures/).
          config: {
            name: "maintainer",
            main: maintainer.pathname,
            compatibility_date: "2026-11-20",
            services: [
              {
                binding: "AUTH",
                service: "vizmode-auth",
                entrypoint: "AuthRpc",
                props: { caller: "vizmode-mcp" },
              },
            ],
          },
        },
      ],
    });
    await server.listen();
    const worker = server.getWorker("vizmode-auth");
    const m = server.getWorker("maintainer");
    let address = 0;
    auth = (url, init) => {
      // Each request from its own address, so the per-address limit on
      // the token endpoint counts none of them together.
      const headers = new Headers(init?.headers);
      headers.set("cf-connecting-ip", `203.0.113.${++address % 250}`);
      return worker.fetch(url, {
        ...init,
        headers,
      } as never) as unknown as Promise<Response>;
    };
    maint = async (path, body) => {
      const r = (await m.fetch(`http://maintainer${path}`, {
        method: body === undefined ? "GET" : "POST",
        body: body === undefined ? null : JSON.stringify(body),
      })) as unknown as Response;
      const text = await r.text();
      assert.equal(r.status, 200, text);
      return JSON.parse(text) as unknown;
    };
  });

  after(async () => {
    await server?.close();
  });

  const exchange = async (o: {
    assertion: string;
    clientAssertion?: string;
    clientId?: string;
    resource?: string | null;
    scope?: string;
  }): Promise<Answer> => {
    const r = await auth(TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: tokenForm({
        assertion: o.assertion,
        clientAssertion: o.clientAssertion ?? clientAssertion(claude, AUTH),
        ...(o.clientId === undefined ? {} : { clientId: o.clientId }),
        ...(o.resource === null ? {} : { resource: o.resource ?? RESOURCE }),
        ...(o.scope === undefined ? {} : { scope: o.scope }),
      }).toString(),
    });
    return {
      status: r.status,
      body: await r.json<Record<string, unknown>>(),
    };
  };

  /** A Claude-issued assertion for a member of ACME, as its docs show one. */
  const member = (
    claims: Record<string, unknown> = {},
    key: Signer = acmeKey,
    header = {},
  ) =>
    idJag(
      key,
      {
        iss: ACME,
        sub: "member-1",
        email: "alex@acme.example",
        aud: [AUTH],
        ...claims,
      },
      header,
    );

  const refusedWith = (a: Answer, error: string, words: RegExp) => {
    assert.equal(a.body["error"], error, JSON.stringify(a.body));
    assert.match(String(a.body["error_description"]), words);
  };

  const refused = () =>
    server
      .getLogs()
      .map((l) => JSON.stringify(l))
      .filter((l) => l.includes(NETWORK_REFUSED));

  void test("the metadata advertises the grant", async () => {
    const r = await auth(`${AUTH}/.well-known/oauth-authorization-server`);
    const meta = await r.json<Record<string, string[]>>();
    assert.ok(
      meta["grant_types_supported"]!.includes(
        "urn:ietf:params:oauth:grant-type:jwt-bearer",
      ),
    );
    assert.ok(
      meta["token_endpoint_auth_methods_supported"]!.includes(
        "private_key_jwt",
      ),
    );
    assert.ok(meta["token_endpoint_auth_methods_supported"]!.includes("none"));
    assert.deepEqual(meta["authorization_grant_profiles_supported"], [
      "urn:ietf:params:oauth:grant-profile:id-jag",
    ]);
  });

  let personId = "";

  void test("a Claude-issued assertion gets an hour's token, and no refresh token, with no registration", async () => {
    const a = await exchange({ assertion: member() });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal(typeof a.body["access_token"], "string");
    assert.equal(a.body["expires_in"], 3600);
    assert.equal(a.body["refresh_token"], undefined);
    assert.equal(a.body["scope"], "explainers");
    const valid = (await maint("/validate", {
      resource: RESOURCE,
      token: a.body["access_token"],
    })) as { userId: string; props: { personId: string } };
    assert.equal(valid.props.personId, valid.userId);
    personId = valid.userId;
    const found = (await maint("/members", { email: "Alex@Acme.example" })) as {
      personId: string;
      issuer: string;
    }[];
    assert.deepEqual(
      found.map((f) => [f.personId, f.issuer]),
      [[personId, ACME]],
    );
  });

  /** The account a token was issued for. */
  const accountOf = async (a: Answer): Promise<string> => {
    assert.equal(a.status, 200, JSON.stringify(a.body));
    const valid = (await maint("/validate", {
      resource: RESOURCE,
      token: a.body["access_token"],
    })) as { userId: string };
    return valid.userId;
  };

  void test("the same member again is the same account, with or without resource, and the token endpoint as the client assertion's aud", async () => {
    const a = await exchange({
      // The address in another case is the same address.
      assertion: member({ email: "Alex@ACME.example" }),
      clientAssertion: clientAssertion(claude, TOKEN),
      resource: null,
    });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    const valid = (await maint("/validate", {
      resource: RESOURCE,
      token: a.body["access_token"],
    })) as {
      userId: string;
    };
    assert.equal(valid.userId, personId);
  });

  void test("a Claude member is their email at their issuer: a new sub reaches the same account, and another email another", async () => {
    assert.equal(
      await accountOf(
        await exchange({ assertion: member({ sub: "a-new-opaque-sub" }) }),
      ),
      personId,
    );
    assert.notEqual(
      await accountOf(
        await exchange({
          assertion: member({ email: "alex+vizmode@acme.example" }),
        }),
      ),
      personId,
      "plus tags are kept",
    );
    assert.notEqual(
      await accountOf(
        await exchange({ assertion: member({ email: "a.lex@acme.example" }) }),
      ),
      personId,
      "dots are kept",
    );
  });

  void test("a Claude-issued assertion without an email is refused", async () => {
    for (const email of [undefined, "", "not an address", 42]) {
      refusedWith(
        await exchange({ assertion: member({ email }) }),
        "invalid_grant",
        /email/,
      );
    }
  });

  void test("the same email at another organization's issuer is another account", async () => {
    const a = await exchange({
      assertion: idJag(globexKey, {
        iss: GLOBEX,
        sub: "member-1",
        email: "alex@acme.example",
        aud: AUTH,
      }),
    });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    const valid = (await maint("/validate", {
      resource: RESOURCE,
      token: a.body["access_token"],
    })) as {
      userId: string;
    };
    assert.notEqual(valid.userId, personId);
  });

  void test("an assertion is exchanged once", async () => {
    const once = member();
    assert.equal((await exchange({ assertion: once })).status, 200);
    refusedWith(
      await exchange({ assertion: once }),
      "invalid_grant",
      /exchanged before/,
    );
  });

  void test("an issuer no one registered is refused before any key is fetched", async () => {
    const before = refused().length;
    for (const iss of [
      "https://idp.unknown.example",
      // Claude's host, but not Claude's form: one path segment after
      // /issuers/, lower-case host, no port, nothing else.
      "https://identity.anthropic.com/agents",
      `${ACME}/x`,
      `${ACME}/`,
      "https://IDENTITY.anthropic.com/issuers/iss_acme",
      "https://identity.anthropic.com:443/issuers/iss_acme",
      "https://identity.anthropic.com/issuers/../issuers/iss_acme",
      "http://identity.anthropic.com/issuers/iss_acme",
    ]) {
      const a = await exchange({ assertion: member({ iss }) });
      refusedWith(a, "invalid_grant", /does not trust the issuer/);
    }
    assert.equal(refused().length, before, "no fetch for an untrusted issuer");
  });

  void test("an aud that is not VizMode's issuer is refused", async () => {
    for (const aud of [
      "https://vizmode.ai",
      `${AUTH}/oauth/token`,
      [AUTH, "https://other.example"],
    ]) {
      refusedWith(
        await exchange({ assertion: member({ aud }) }),
        "invalid_grant",
        /aud|claim is missing/,
      );
    }
  });

  void test("an expired assertion, or one from the future, is refused", async () => {
    const t = now();
    refusedWith(
      await exchange({ assertion: member({ iat: t - 200, exp: t - 100 }) }),
      "invalid_grant",
      /expired/,
    );
    refusedWith(
      await exchange({ assertion: member({ iat: t + 600, exp: t + 645 }) }),
      "invalid_grant",
      /future/,
    );
  });

  void test("a bad signature, a wrong typ or alg none is refused", async () => {
    refusedWith(
      await exchange({ assertion: member({}, stranger, { kid: acmeKey.kid }) }),
      "invalid_grant",
      /signature/,
    );
    refusedWith(
      await exchange({ assertion: member({}, acmeKey, { typ: "JWT" }) }),
      "invalid_grant",
      /typ/,
    );
    const [h, p] = member().split(".");
    const none = `${base64url(JSON.stringify({ alg: "none", typ: "oauth-id-jag+jwt" }))}.${p}.`;
    assert.ok(h !== undefined);
    refusedWith(
      await exchange({ assertion: none }),
      "invalid_grant",
      /ES256 or RS256|well-formed/,
    );
  });

  void test("another organization's issuer cannot vouch for ACME's member", async () => {
    // Signed by GLOBEX's key, naming ACME as its issuer.
    refusedWith(
      await exchange({ assertion: member({}, globexKey) }),
      "invalid_grant",
      /kid|signature/,
    );
  });

  void test("a resource that is not VizMode's MCP server is refused as invalid_target", async () => {
    const a = await exchange({
      assertion: member(),
      resource: "https://mcp.other.example",
    });
    assert.equal(a.body["error"], "invalid_target", JSON.stringify(a.body));
    const b = await exchange({
      assertion: member({ resource: "https://mcp.other.example" }),
    });
    assert.equal(b.body["error"], "invalid_target", JSON.stringify(b.body));
  });

  void test("an assertion for another client, or without VizMode's scope, is refused", async () => {
    refusedWith(
      await exchange({ assertion: member({ client_id: OTHER_CLIENT }) }),
      "invalid_grant",
      /client_id/,
    );
    refusedWith(
      await exchange({ assertion: member({ scope: "read write" }) }),
      "invalid_scope",
      /explainers/,
    );
    assert.equal(
      (await exchange({ assertion: member({ scope: "explainers" }) })).status,
      200,
    );
  });

  void test("only Claude's client, authenticated by its keys, may use the grant", async () => {
    // Another confidential client, rightly authenticated, and named in
    // the assertion: not Claude's.
    const a = await exchange({
      assertion: member({ client_id: OTHER_CLIENT }),
      clientId: OTHER_CLIENT,
      clientAssertion: clientAssertion(other, AUTH, { clientId: OTHER_CLIENT }),
    });
    assert.equal(a.status, 400);
    refusedWith(a, "unauthorized_client", /Claude's client/);
    // Claude's client id, signed with a key it does not publish.
    const b = await exchange({
      assertion: member(),
      clientAssertion: clientAssertion(stranger, AUTH),
    });
    assert.equal(b.status, 401);
    refusedWith(b, "invalid_client", /signature|kid/);
    // Its client assertion, for another server.
    refusedWith(
      await exchange({
        assertion: member(),
        clientAssertion: clientAssertion(claude, "https://other.example"),
      }),
      "invalid_client",
      /aud/,
    );
    // No client assertion at all.
    const r = await auth(TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: member(),
        client_id: CLAUDE_CLIENT,
      }).toString(),
    });
    assert.equal(r.status, 401);
  });

  void test("a registered tenant ID is required, and an unregistered Claude issuer ignores one", async () => {
    await maint("/register", {
      issuer: GLOBEX,
      name: "Globex",
      tenant: "globex-1",
    });
    const g = (claims: Record<string, unknown>) =>
      idJag(globexKey, {
        iss: GLOBEX,
        sub: "member-2",
        email: "g@globex.example",
        aud: AUTH,
        ...claims,
      });
    refusedWith(
      await exchange({ assertion: g({}) }),
      "invalid_grant",
      /aud_tenant/,
    );
    refusedWith(
      await exchange({ assertion: g({ aud_tenant: "acme-1" }) }),
      "invalid_grant",
      /aud_tenant/,
    );
    assert.equal(
      (await exchange({ assertion: g({ aud_tenant: "globex-1" }) })).status,
      200,
    );
    assert.equal(
      (await exchange({ assertion: member({ aud_tenant: "anything" }) }))
        .status,
      200,
    );
    assert.equal(await maint("/remove", { issuer: GLOBEX }), true);
    assert.equal(
      (await exchange({ assertion: g({}) })).status,
      200,
      "a Claude issuer stays trusted",
    );
  });

  void test("an identity provider's member is their sub at their issuer, whatever their email", async () => {
    await maint("/register", { issuer: OKTA, name: "Acme (Okta)" });
    const o = (claims: Record<string, unknown>) =>
      idJag(oktaKey, { iss: OKTA, aud: AUTH, ...claims });
    const first = await accountOf(
      await exchange({
        assertion: o({ sub: "00u-kim", email: "kim@acme.example" }),
      }),
    );
    assert.equal(
      await accountOf(
        await exchange({
          assertion: o({ sub: "00u-kim", email: "kim.new@acme.example" }),
        }),
      ),
      first,
    );
    assert.notEqual(
      await accountOf(
        await exchange({
          assertion: o({ sub: "00u-other", email: "kim@acme.example" }),
        }),
      ),
      first,
    );
    // An identity provider may leave the email out.
    assert.equal(
      (await exchange({ assertion: o({ sub: "00u-quiet" }) })).status,
      200,
    );
    await maint("/remove", { issuer: OKTA });
  });

  void test("the grant is limited per issuer, not per address: many exchanges from one address are never refused as too many", async () => {
    // Past TOKEN_LIMIT's 60 a minute, in one of the limiter's minutes.
    const exchanged = await inOneWindow(async () => {
      const seen: number[] = [];
      for (let i = 0; i < 70; i++) {
        const r = (await server.getWorker("vizmode-auth").fetch(TOKEN, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            "cf-connecting-ip": "198.51.100.200",
          },
          body: tokenForm({
            assertion: "not.a.jwt",
            clientAssertion: clientAssertion(stranger, AUTH),
          }).toString(),
        })) as unknown as Response;
        seen.push(r.status);
        await r.text();
      }
      return seen;
    });
    assert.equal(exchanged.indexOf(429), -1, exchanged.join(" "));
    // Any other grant from that address still is.
    const granted = await inOneWindow(async () => {
      const seen: number[] = [];
      for (let i = 0; i < 61 && !seen.includes(429); i++) {
        const r = (await server.getWorker("vizmode-auth").fetch(TOKEN, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            "cf-connecting-ip": "198.51.100.201",
          },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code: "x",
            client_id: CLAUDE_CLIENT,
          }).toString(),
        })) as unknown as Response;
        seen.push(r.status);
        await r.text();
      }
      return seen;
    });
    assert.ok(granted.includes(429), "the code grant is limited per address");
  });

  void test("the grant naming any other client is limited per address, and stops sending the Worker to fetch its document", async () => {
    // Each request names a new metadata document, which the library
    // fetches to authenticate the client before it reads the grant: a
    // stranger's way to make this Worker fetch any URL, as often as
    // they like, were the grant exempt for every client.
    const fetchedBefore = refused().filter((l) =>
      l.includes("flood.example"),
    ).length;
    let limited = 0;
    for (let i = 0; i < 130; i++) {
      const r = (await server.getWorker("vizmode-auth").fetch(TOKEN, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "cf-connecting-ip": "198.51.100.202",
        },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion: "not.a.jwt",
          client_id: `https://flood.example/client/${i}.json`,
        }).toString(),
      })) as unknown as Response;
      if (r.status === 429) {
        limited++;
      }
      await r.text();
    }
    // Up to twice the limit of 60 may pass, if the requests straddle
    // two of the local limiter's fixed windows.
    assert.ok(limited >= 10, `limited ${limited} of 130`);
    const fetched =
      refused().filter((l) => l.includes("flood.example")).length -
      fetchedBefore;
    assert.ok(fetched > 0, "the first requests did reach the library");
    // A client assertion that names another client, with no client_id,
    // is no more Claude's.
    let alsoLimited = false;
    for (let i = 0; i < 130 && !alsoLimited; i++) {
      const r = (await server.getWorker("vizmode-auth").fetch(TOKEN, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "cf-connecting-ip": "198.51.100.203",
        },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion: "not.a.jwt",
          client_assertion_type:
            "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
          client_assertion: clientAssertion(other, AUTH, {
            clientId: OTHER_CLIENT,
          }),
        }).toString(),
      })) as unknown as Response;
      alsoLimited = r.status === 429;
      await r.text();
    }
    assert.ok(alsoLimited, "another client's assertion is limited too");
  });

  void test("an identity provider's issuer is trusted while registered, and no longer once removed", async () => {
    const o = () =>
      idJag(
        oktaKey,
        { iss: OKTA, sub: "00u1", email: "pat@acme.example", aud: AUTH },
        {},
      );
    refusedWith(
      await exchange({ assertion: o() }),
      "invalid_grant",
      /does not trust/,
    );
    await maint("/register", { issuer: OKTA, name: "Acme (Okta)" });
    const listed = (await maint("/list")) as { issuer: string; name: string }[];
    assert.deepEqual(
      listed.map((l) => l.issuer),
      [OKTA],
    );
    assert.equal((await exchange({ assertion: o() })).status, 200);
    await maint("/remove", { issuer: OKTA });
    refusedWith(
      await exchange({ assertion: o() }),
      "invalid_grant",
      /does not trust/,
    );
  });

  void test("the maintainer cannot register an issuer that is not one", async () => {
    for (const issuer of [
      "http://idp.example",
      "https://idp.example/?tenant=1",
      "https://IDP.example",
      "https://identity.anthropic.com/agents",
      "not a url",
    ]) {
      const r = await (server
        .getWorker("maintainer")
        .fetch("http://maintainer/register", {
          method: "POST",
          body: JSON.stringify({ issuer, name: "X" }),
        }) as unknown as Promise<Response>);
      assert.equal(r.status, 400, issuer);
      await r.text();
    }
  });

  void test("the maintainer deletes an account auto-connect made, and its tokens with it", async () => {
    const a = await exchange({
      assertion: idJag(acmeKey, {
        iss: ACME,
        sub: "leaver",
        email: "leaver@acme.example",
        aud: AUTH,
      }),
    });
    assert.equal(a.status, 200);
    const [found] = (await maint("/members", {
      email: "leaver@acme.example",
    })) as { personId: string }[];
    assert.ok(found !== undefined);
    assert.equal(await maint("/close", { personId: found.personId }), true);
    assert.equal(
      await maint("/validate", {
        resource: RESOURCE,
        token: a.body["access_token"],
      }),
      null,
    );
    assert.deepEqual(
      await maint("/members", { email: "leaver@acme.example" }),
      [],
    );
    assert.equal(await maint("/close", { personId: found.personId }), false);
  });

  void test("a handmade JWT with the right shape but no issuer key is refused, and nothing reached the network", async () => {
    const forged = jwt(
      stranger,
      {
        iss: ACME,
        sub: "x",
        aud: AUTH,
        client_id: CLAUDE_CLIENT,
        iat: now(),
        exp: now() + 30,
        jti: jti(),
      },
      { typ: "oauth-id-jag+jwt" },
    );
    refusedWith(
      await exchange({ assertion: forged }),
      "invalid_grant",
      /kid|signature/,
    );
    // But for the documents the per-address limit's test names on
    // purpose, to see the library try them.
    assert.deepEqual(
      refused().filter((l) => !l.includes("flood.example")),
      [],
    );
  });
});
