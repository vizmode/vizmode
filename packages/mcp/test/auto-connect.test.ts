/**
 * Auto-connect end to end in workerd: Claude's client exchanges an
 * organization member's identity assertion at vizmode-auth's token
 * endpoint (the JWT bearer grant, vizmode-auth's ema/), and the token
 * it gets makes a story through vizmode-mcp's MCP, as any signed-in
 * person's does. Then the maintainer's side: an identity provider's
 * issuer registered, and a member's account found by email and deleted
 * with the review CLI, after which its token reaches nothing.
 *
 * Claude's client, a Claude organization's issuer and an identity
 * provider are played with keys made here (auth's test/jwt.ts); every
 * document they publish is a fixture, so nothing reaches the network.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import {
  CLAUDE_CLIENT,
  CLAUDE_JWKS,
  clientAssertion,
  confidentialClient,
  idJag,
  issuerFixtures,
  signer,
  tokenForm,
} from "../../auth/test/jwt.ts";
import { runReview } from "../scripts/review.ts";
import type { Stack } from "./stack.ts";
import {
  AUTH,
  BEAT,
  MCP,
  MCP_URL,
  built,
  call,
  refused,
  sessionOf,
  stack,
} from "./stack.ts";

const TOKEN = "review-token-for-the-auto-connect-tests-0123456789";
const ISSUER = "https://identity.anthropic.com/issuers/iss_testorg";
const OKTA = "https://acme.okta.example/oauth2/default";

const claude = signer();
const orgKey = signer();
const oktaKey = signer();

void suite(
  "auto-connect, end to end",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack({
        mcpVars: { VIZMODE_REVIEW_TOKEN: TOKEN },
        authVars: {
          VIZMODE_TEST_FIXTURES: JSON.stringify({
            [CLAUDE_CLIENT]: confidentialClient(CLAUDE_CLIENT, CLAUDE_JWKS),
            [CLAUDE_JWKS]: JSON.stringify({ keys: [claude.jwk] }),
            ...issuerFixtures(ISSUER, [orgKey]),
            ...issuerFixtures(OKTA, [oktaKey], `${OKTA}/v1/keys`),
          }),
        },
      });
    });

    after(async () => {
      await s?.server.close();
    });

    const review = async (...argv: string[]) => {
      let out = "";
      let err = "";
      const code = await runReview(argv, {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (err += t),
      });
      return { code, out, err };
    };

    /** Claude's token request for a member, as its connection test makes it. */
    const exchange = async (assertion: string) => {
      const r = await s.fetch(`${AUTH}/oauth/token`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "cf-connecting-ip": "198.51.100.7",
        },
        body: tokenForm({
          assertion,
          clientAssertion: clientAssertion(claude, AUTH),
          resource: MCP,
          scope: "explainers",
        }).toString(),
      });
      return {
        status: r.status,
        body: (await r.json()) as Record<string, unknown>,
      };
    };

    /** An MCP client holding the token, as Claude does once it has one. */
    const connect = async (token: string) => {
      const client = new Client({ name: "claude-ai", version: "0" });
      await client.connect(
        new StreamableHTTPClientTransport(MCP_URL, {
          fetch: (input, init) => {
            const headers = new Headers(init?.headers);
            headers.set("authorization", `Bearer ${token}`);
            return s.fetch(input, { ...init, headers });
          },
        }),
      );
      return client;
    };

    let token = "";

    void test("a Claude-issued member's token makes a story through MCP", async () => {
      const a = await exchange(
        idJag(orgKey, {
          iss: ISSUER,
          sub: "member-7",
          email: "sam@org.example",
          aud: [AUTH],
          scope: "explainers",
        }),
      );
      assert.equal(a.status, 200, JSON.stringify(a.body));
      assert.equal(a.body["refresh_token"], undefined);
      token = a.body["access_token"] as string;
      const client = await connect(token);
      const committed = await call(client, "scene_beat", BEAT);
      assert.equal(committed.isError, false, committed.text);
      const named = sessionOf(committed.text);
      const got = await call(client, "scene_get", { session: named });
      assert.equal(got.isError, false, got.text);
      await client.close();
    });

    void test("an identity provider's members connect once the maintainer registers its issuer", async () => {
      const okta = () =>
        idJag(oktaKey, {
          iss: OKTA,
          sub: "00u-pat",
          email: "pat@acme.example",
          aud: AUTH,
        });
      const before = await exchange(okta());
      assert.equal(before.body["error"], "invalid_grant");
      assert.match(
        String(before.body["error_description"]),
        /does not trust the issuer/,
      );
      const refusedAdd = await review("issuer", "add", OKTA, "--name", "Acme");
      assert.equal(refusedAdd.code, 2, "needs --yes");
      const added = await review(
        "issuer",
        "add",
        OKTA,
        "--name",
        "Acme",
        "--yes",
      );
      assert.equal(added.code, 0, added.err);
      assert.match(
        (await review("issuer", "list")).out,
        /acme\.okta\.example.*Acme/,
      );
      const bad = await review(
        "issuer",
        "add",
        "http://idp.example",
        "--name",
        "X",
        "--yes",
      );
      assert.equal(bad.code, 1);
      assert.match(bad.err, /https/);
      assert.equal((await exchange(okta())).status, 200);
      assert.equal((await review("issuer", "remove", OKTA, "--yes")).code, 0);
      assert.equal((await exchange(okta())).body["error"], "invalid_grant");
    });

    void test("the maintainer finds a member's account by email and deletes it, and its token reaches nothing", async () => {
      const found = await review("member", "find", "Sam@Org.example", "--json");
      assert.equal(found.code, 0, found.err);
      const [account] = JSON.parse(found.out) as {
        personId: string;
        issuer: string;
      }[];
      assert.equal(account?.issuer, ISSUER);
      const deleted = await review(
        "member",
        "delete",
        account?.personId ?? "",
        "--yes",
      );
      assert.equal(deleted.code, 0, deleted.err);
      const after = (
        await review("member", "find", "sam@org.example", "--json")
      ).out;
      assert.deepEqual(JSON.parse(after) as unknown, []);
      const r = await s.fetch(MCP_URL.toString(), {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      });
      assert.equal(r.status, 401);
      await r.text();
    });

    void test("nothing reached the network", () => {
      assert.deepEqual(refused(s.server), []);
    });
  },
);
