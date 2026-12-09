/**
 * Work accounts on the site, in workerd: an organization's member,
 * whom an identity assertion connected (auto-connect), gets a sign-in
 * link through the RPC their in-chat view's tool calls, and the link
 * opens a card that asks before it signs in (src/signin/signin-work.ts).
 *
 * - The card spends nothing; only Continue, posted from the card, does.
 * - The session is the site's alone: /authorize and the viewer's
 *   handoff treat it as signed out, so it can approve no other app.
 * - It ends 8 hours after the assertion behind the link.
 * - A second use of the link ends the session the first opened.
 * - A browser signed in as someone else is told, and signed out of it;
 *   one signed in to the same work account goes straight on.
 * - A personal account gets no link, and its view opens the page.
 * - Blocking the issuer refuses its assertions and links and ends its
 *   members' sessions; a proof code entered as the Tenant ID proves its
 *   admin, who may then have the list of accounts.
 * - A deleted account's link says so.
 * - Retention: a work account unused for its retention is deleted by
 *   its own alarm, through vizmode-mcp's MemberRpc (here a stand-in).
 *
 * Nothing reaches the network.
 */

import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, before, suite, test } from "node:test";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import { personIdOf } from "../src/person/person-ops.ts";
import { NETWORK_REFUSED } from "../src/util/net.ts";
import type { Fetch } from "./browser.ts";
import { Browser, formOf, signInThroughStandin } from "./browser.ts";
import {
  CLAUDE_CLIENT,
  CLAUDE_JWKS,
  clientAssertion,
  confidentialClient,
  idJag,
  issuerFixtures,
  signer,
  tokenForm,
} from "./jwt.ts";

const config = new URL("../wrangler.jsonc", import.meta.url);
const maintainer = new URL("./fixtures/maintainer.ts", import.meta.url);
const siteFixture = new URL("./fixtures/site.ts", import.meta.url);
const membersFixture = new URL("./fixtures/members.ts", import.meta.url);

const AUTH = "http://localhost:8788";
const MCP = "http://localhost:8787";
const SITE = "http://localhost:4321";
const ACME = "https://identity.anthropic.com/issuers/iss_acme";
const REDIRECT = "http://127.0.0.1:33418/callback";
const HOUR = 60 * 60 * 1000;
const STORY = JSON.stringify({ kind: "story", storyId: "s_story-1" });

const claude = signer();
const acmeKey = signer();

function fixtures(): string {
  return JSON.stringify({
    [CLAUDE_CLIENT]: confidentialClient(CLAUDE_CLIENT, CLAUDE_JWKS),
    [CLAUDE_JWKS]: JSON.stringify({ keys: [claude.jwk] }),
    ...issuerFixtures(ACME, [acmeKey]),
  });
}

const SECRETS = {
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
  GITHUB_CLIENT_ID: "",
  GITHUB_CLIENT_SECRET: "",
};

function rpcWorker(name: string, main: URL, caller: string) {
  return {
    config: {
      name,
      main: main.pathname,
      compatibility_date: "2026-11-20",
      services: [
        {
          binding: "AUTH",
          service: "vizmode-auth",
          entrypoint: "AuthRpc",
          props: { caller },
        },
      ],
    },
  };
}

interface Stack {
  readonly server: TestHarness;
  readonly fetch: Fetch;
  /** vizmode-mcp's side of AuthRpc. */
  maint(path: string, body?: Record<string, string>): Promise<unknown>;
  /** The site's side: whose a session is. */
  visitor(token: string): Promise<Record<string, unknown> | null>;
  closeAccount(token: string): Promise<boolean>;
}

async function stack(vars: Record<string, string> = {}): Promise<Stack> {
  const server = createTestHarness({
    workers: [
      {
        configPath: config,
        vars: {
          VIZMODE_NO_NETWORK: "1",
          VIZMODE_STANDIN: "1",
          VIZMODE_TEST_FIXTURES: fixtures(),
          ...vars,
        },
        secrets: {
          VIZMODE_AUTH_KEY: randomBytes(32).toString("base64"),
          VIZMODE_CONSENT_SECRET: randomBytes(32).toString("base64"),
          ...SECRETS,
        },
      },
      rpcWorker("maintainer", maintainer, "vizmode-mcp"),
      rpcWorker("site", siteFixture, "vizmode"),
      rpcWorker("vizmode-mcp", membersFixture, "vizmode-mcp"),
    ],
  });
  await server.listen();
  const auth = server.getWorker("vizmode-auth");
  const m = server.getWorker("maintainer");
  const site = server.getWorker("site");
  const fetch: Fetch = (input, init) =>
    auth.fetch(String(input), init as never) as unknown as Promise<Response>;
  return {
    server,
    fetch,
    async maint(path, body) {
      const r = (await m.fetch(`http://maintainer${path}`, {
        method: body === undefined ? "GET" : "POST",
        body: body === undefined ? null : JSON.stringify(body),
      })) as unknown as Response;
      const text = await r.text();
      assert.equal(r.status, 200, text);
      return JSON.parse(text) as unknown;
    },
    async visitor(token) {
      const r = (await site.fetch(
        `http://site/visitor?token=${encodeURIComponent(token)}`,
      )) as unknown as Response;
      return r.json<Record<string, unknown> | null>();
    },
    async closeAccount(token) {
      const r = (await site.fetch(
        `http://site/close?token=${encodeURIComponent(token)}`,
      )) as unknown as Response;
      return r.json<boolean>();
    },
  };
}

/** Claude's exchange of a member's assertion, as its connection test makes it. */
async function exchange(
  s: Stack,
  email: string,
  extra: Record<string, unknown> = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const r = await s.fetch(`${AUTH}/oauth/token`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "cf-connecting-ip": "203.0.113.9",
    },
    body: tokenForm({
      assertion: idJag(acmeKey, {
        iss: ACME,
        sub: `sub-${email}`,
        email,
        aud: [AUTH],
        ...extra,
      }),
      clientAssertion: clientAssertion(claude, AUTH),
      resource: MCP,
    }).toString(),
  });
  return {
    status: r.status,
    body: await r.json<Record<string, unknown>>(),
  };
}

/** A member connected by an assertion now, with their person id. */
async function member(s: Stack, email: string): Promise<string> {
  const a = await exchange(s, email);
  assert.equal(a.status, 200, JSON.stringify(a.body));
  return personIdOf("claude", `${ACME}#${email}`);
}

/** The sign-in link the member's view would get for a story's page. */
async function linkFor(s: Stack, personId: string): Promise<URL> {
  const made = (await s.maint("/site-link", {
    personId,
    destination: STORY,
  })) as { kind: string; url?: string };
  assert.equal(made.kind, "link", JSON.stringify(made));
  return new URL(made.url!);
}

/** The card's Continue, posted from the card, as a browser posts it. */
async function cont(browser: Browser, link: URL): Promise<Response> {
  return browser.request(new URL("/signin/claude", AUTH), {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: AUTH,
      "sec-fetch-site": "same-origin",
    },
    body: new URLSearchParams({
      code: link.searchParams.get("code")!,
    }).toString(),
  });
}

const SESSION = "__Host-vizmode-session";

function maxAgeOf(r: Response): number {
  const line = r.headers
    .getSetCookie()
    .find((c) => c.startsWith(`${SESSION}=`));
  assert.ok(line !== undefined, "a session cookie was set");
  return Number(/Max-Age=(\d+)/.exec(line)![1]);
}

function b64url(bytes: Buffer): string {
  return bytes.toString("base64url");
}

void suite("work accounts on the site", () => {
  let s: Stack;

  before(async () => {
    s = await stack();
  });

  after(async () => {
    await s?.server.close();
  });

  void test("a member's link opens a card that spends nothing, and Continue opens a session for 8 hours", async () => {
    const id = await member(s, "alex@acme.example");
    const link = await linkFor(s, id);
    assert.equal(link.origin, AUTH);
    assert.equal(link.pathname, "/signin/claude");
    const browser = new Browser(s.fetch);
    for (let i = 0; i < 2; i++) {
      // Read twice, as a chat's preview and then the person would.
      const r = await browser.request(link);
      assert.equal(r.status, 200);
      assert.deepEqual(r.headers.getSetCookie(), []);
      assert.equal(r.headers.get("referrer-policy"), "no-referrer");
      const html = await r.text();
      assert.match(html, /Open VizMode/);
      assert.match(html, /alex@<wbr>acme\.example/);
      assert.match(
        html,
        /Your work account, through your organization’s Claude/,
      );
      assert.match(
        html,
        /Only continue if you opened this from Claude yourself/,
      );
      assert.doesNotMatch(html, /This browser is signed in as/);
      assert.equal(formOf(html).action, "/signin/claude");
    }
    const started = Date.now();
    const r = await cont(browser, link);
    assert.equal(r.status, 303);
    assert.equal(r.headers.get("location"), `${SITE}/mine/s_story-1?share`);
    const age = maxAgeOf(r);
    assert.ok(age <= 8 * 3600 && age > 8 * 3600 - 120, `Max-Age ${age}`);
    const token = browser.cookie(AUTH, SESSION)!;
    const seen = await s.visitor(token);
    assert.equal(seen?.["account"], "work");
    assert.equal(seen?.["provider"], "claude");
    assert.equal(seen?.["email"], "alex@acme.example");
    assert.equal(seen?.["organization"], null);
    const ends = seen?.["sessionEndsAt"] as number;
    assert.ok(
      ends <= started + 8 * HOUR && ends > started + 8 * HOUR - 120_000,
      "8 hours after the assertion behind the link",
    );
  });

  void test("the session cannot approve an app at /authorize, nor hand sign-in to a viewer", async () => {
    const id = await member(s, "blair@acme.example");
    const browser = new Browser(s.fetch);
    assert.equal((await cont(browser, await linkFor(s, id))).status, 303);
    // A client registers, as a personal Claude Code would.
    const reg = await s.fetch(`${AUTH}/oauth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "A personal assistant",
        redirect_uris: [REDIRECT],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        application_type: "native",
      }),
    });
    assert.equal(reg.status, 201);
    const clientId = (await reg.json<{ client_id: string }>()).client_id;
    const verifier = b64url(randomBytes(32));
    const challenge = b64url(createHash("sha256").update(verifier).digest());
    const ask = new URL(`${AUTH}/authorize`);
    for (const [k, v] of Object.entries({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT,
      scope: "explainers",
      state: "s",
      resource: MCP,
      code_challenge: challenge,
      code_challenge_method: "S256",
    })) {
      ask.searchParams.set(k, v);
    }
    const r = await browser.request(ask);
    assert.equal(r.status, 302, "signed out here: to sign-in, never consent");
    const to = new URL(r.headers.get("location")!, AUTH);
    assert.equal(to.pathname, "/signin");
    const chooser = await browser.follow(to);
    assert.equal(chooser.response.status, 200);
    const html = await chooser.response.text();
    assert.match(html, /This browser is signed in to your work account/);
    assert.match(html, /Continue with the stand-in/);
    assert.doesNotMatch(html, /name="decision" value="approve"/);
    // The viewer's handoff likewise: the chooser, never a code.
    const back = new URL(`${AUTH}/signin`);
    back.searchParams.set("return_to", `${MCP}/auth/callback`);
    back.searchParams.set("challenge", challenge);
    const handoff = await browser.request(back);
    assert.equal(handoff.status, 200);
    assert.equal(handoff.headers.get("location"), null);
    await handoff.body?.cancel();
    // The work session itself still stands on the site.
    const token = browser.cookie(AUTH, SESSION)!;
    assert.equal((await s.visitor(token))?.["account"], "work");
  });

  void test("a second use of a link is refused and ends the session the first opened", async () => {
    const id = await member(s, "casey@acme.example");
    const link = await linkFor(s, id);
    const member1 = new Browser(s.fetch);
    assert.equal((await cont(member1, link)).status, 303);
    const token = member1.cookie(AUTH, SESSION)!;
    assert.notEqual(await s.visitor(token), null);
    const thief = new Browser(s.fetch);
    const again = await cont(thief, link);
    assert.equal(again.status, 400);
    assert.match(await again.text(), /This link was used already/);
    assert.equal(thief.cookie(AUTH, SESSION), undefined);
    assert.equal(await s.visitor(token), null, "the first session ended");
    const card = await new Browser(s.fetch).request(link);
    assert.equal(card.status, 400);
    assert.match(await card.text(), /used already/);
  });

  void test("Continue posted from anywhere but the card signs no one in, and spends nothing", async () => {
    const id = await member(s, "drew@acme.example");
    const link = await linkFor(s, id);
    const victim = new Browser(s.fetch);
    for (const headers of [
      { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "cross-site" },
      {},
    ]) {
      const r = await victim.request(new URL("/signin/claude", AUTH), {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          ...headers,
        },
        body: new URLSearchParams({
          code: link.searchParams.get("code")!,
        }).toString(),
      });
      assert.equal(r.status, 403, JSON.stringify(headers));
      assert.match(await r.text(), /did not come from VizMode/);
      assert.equal(victim.cookie(AUTH, SESSION), undefined);
    }
    assert.equal((await cont(new Browser(s.fetch), link)).status, 303);
  });

  void test("a browser signed in as someone else is told, and signed out of that account", async () => {
    const browser = new Browser(s.fetch);
    const signedIn = await signInThroughStandin(
      browser,
      `${AUTH}/signin?return_to=${encodeURIComponent(`${SITE}/mine`)}`,
      "ada@personal.example",
      (to) => to.origin === SITE,
    );
    assert.ok(signedIn.stopped !== undefined, "signed in, back to the site");
    const personal = browser.cookie(AUTH, SESSION)!;
    assert.equal((await s.visitor(personal))?.["account"], "personal");
    const id = await member(s, "eden@acme.example");
    const link = await linkFor(s, id);
    const card = await browser.request(link);
    const html = await card.text();
    assert.match(
      html,
      /This browser is signed in as ada@<wbr>personal\.example/,
    );
    assert.match(html, /Continuing signs that account out here/);
    assert.equal((await cont(browser, link)).status, 303);
    assert.equal(await s.visitor(personal), null, "the personal session ended");
    const work = browser.cookie(AUTH, SESSION)!;
    assert.notEqual(work, personal);
    assert.equal((await s.visitor(work))?.["account"], "work");
    // Signing in with a provider again, from its button on sign-in's
    // chooser, ends the work session.
    await signInThroughStandin(
      browser,
      `${AUTH}/signin/standin?return_to=${encodeURIComponent(`${SITE}/mine`)}`,
      "ada@personal.example",
      (to) => to.origin === SITE,
    );
    assert.equal(await s.visitor(work), null, "the work session ended");
    assert.equal(
      (await s.visitor(browser.cookie(AUTH, SESSION)!))?.["account"],
      "personal",
    );
  });

  void test("a browser signed in to the same work account goes straight on, spending nothing", async () => {
    const id = await member(s, "finn@acme.example");
    const browser = new Browser(s.fetch);
    assert.equal((await cont(browser, await linkFor(s, id))).status, 303);
    const token = browser.cookie(AUTH, SESSION)!;
    const next = await linkFor(s, id);
    const r = await browser.request(next);
    assert.equal(r.status, 302);
    assert.equal(r.headers.get("location"), `${SITE}/mine/s_story-1?share`);
    assert.equal(browser.cookie(AUTH, SESSION), token, "the same session");
    // The link was not spent: it still opens a session elsewhere.
    assert.equal((await cont(new Browser(s.fetch), next)).status, 303);
  });

  void test("a personal account gets no link: its view opens the page itself", async () => {
    const browser = new Browser(s.fetch);
    await signInThroughStandin(
      browser,
      `${AUTH}/signin?return_to=${encodeURIComponent(`${SITE}/mine`)}`,
      "mo@personal.example",
      (to) => to.origin === SITE,
    );
    const seen = await s.visitor(browser.cookie(AUTH, SESSION)!);
    assert.equal(seen?.["account"], "personal");
    const id = seen?.["personId"] as string;
    const answer = await s.maint("/site-link", {
      personId: id,
      destination: STORY,
    });
    assert.deepEqual(answer, { kind: "personal" });
    const nobody = await s.maint("/site-link", {
      personId: "f".repeat(32),
      destination: STORY,
    });
    assert.deepEqual(nobody, { kind: "personal" });
  });

  void test("a link leads only where a destination may, and only vizmode-mcp may ask for one", async () => {
    const id = await member(s, "gale@acme.example");
    const m = s.server.getWorker("maintainer");
    const r = (await m.fetch("http://maintainer/site-link", {
      method: "POST",
      body: JSON.stringify({
        personId: id,
        destination: JSON.stringify({
          kind: "page",
          path: "https://evil.example",
        }),
      }),
    })) as unknown as Response;
    assert.equal(r.status, 400);
    assert.match(await r.text(), /destination/);
  });

  void test("blocking the issuer refuses its assertions and links and ends its members' sessions", async () => {
    const id = await member(s, "harper@acme.example");
    const browser = new Browser(s.fetch);
    assert.equal((await cont(browser, await linkFor(s, id))).status, 303);
    const token = browser.cookie(AUTH, SESSION)!;
    const waiting = await linkFor(s, id);
    const blocked = (await s.maint("/block", {
      issuer: ACME,
      blocked: "yes",
    })) as { ended: number; standing: { blockedAt: number | null } };
    assert.ok(blocked.ended >= 1);
    assert.notEqual(blocked.standing.blockedAt, null);
    assert.equal(await s.visitor(token), null);
    const refused = await exchange(s, "harper@acme.example");
    assert.notEqual(refused.status, 200);
    assert.equal(refused.body["error"], "access_denied");
    assert.match(String(refused.body["error_description"]), /blocked/);
    const card = await new Browser(s.fetch).request(waiting);
    assert.equal(card.status, 403);
    assert.match(await card.text(), /not open to your organization/);
    assert.equal((await cont(new Browser(s.fetch), waiting)).status, 403);
    const noLink = (await s.maint("/site-link", {
      personId: id,
      destination: STORY,
    })) as { kind: string };
    assert.equal(noLink.kind, "refused");
    await s.maint("/block", { issuer: ACME, blocked: "no" });
    assert.equal((await exchange(s, "harper@acme.example")).status, 200);
  });

  void test("a proof code entered as the Tenant ID proves the admin, who may then have the accounts", async () => {
    await member(s, "indigo@acme.example");
    const given = (await s.maint("/prove", {
      issuer: ACME,
      contact: "it-admin@acme.example",
    })) as { proofCode: string; provenAt: number | null };
    assert.match(given.proofCode, /^vizmode-[0-9a-f]{20}$/);
    assert.equal(given.provenAt, null);
    // Another value proves nothing; the code, as aud_tenant, does, and
    // the member is connected either way.
    assert.equal(
      (await exchange(s, "indigo@acme.example", { aud_tenant: "other" }))
        .status,
      200,
    );
    let standing = (await s.maint("/standing", { issuer: ACME })) as {
      standing: { provenAt: number | null };
    };
    assert.equal(standing.standing.provenAt, null);
    assert.equal(
      (
        await exchange(s, "indigo@acme.example", {
          aud_tenant: given.proofCode,
        })
      ).status,
      200,
    );
    standing = (await s.maint("/standing", { issuer: ACME })) as {
      standing: { provenAt: number | null };
    };
    assert.notEqual(standing.standing.provenAt, null);
    const accounts = (await s.maint("/issuer-members", {
      issuer: ACME,
    })) as { email: string; createdAt: number; lastUsedAt: number }[];
    const indigo = accounts.find((a) => a.email === "indigo@acme.example");
    assert.ok(indigo !== undefined);
    assert.ok(indigo.lastUsedAt >= indigo.createdAt);
  });

  void test("a work account deleted from its Account page: its links say so, and the directory forgets it", async () => {
    const id = await member(s, "jules@acme.example");
    const browser = new Browser(s.fetch);
    assert.equal((await cont(browser, await linkFor(s, id))).status, 303);
    const waiting = await linkFor(s, id);
    assert.equal(await s.closeAccount(browser.cookie(AUTH, SESSION)!), true);
    const card = await new Browser(s.fetch).request(waiting);
    assert.equal(card.status, 410);
    assert.match(await card.text(), /This account no longer exists/);
    assert.deepEqual(
      await s.maint("/members", { email: "jules@acme.example" }),
      [],
    );
  });

  void test("the sign-in page for the site says how a work account gets in", async () => {
    const r = await new Browser(s.fetch).request(
      `${AUTH}/signin?return_to=${encodeURIComponent(`${SITE}/mine`)}`,
    );
    const html = await r.text();
    assert.match(
      html,
      /Use VizMode through your organization’s Claude\? Open it from Claude: in any story, choose Share, then Open on vizmode\.ai\./,
    );
  });

  void test("removing an organization's connection forgets whom its proof went to, and keeps a block", async () => {
    const ORG = "https://identity.anthropic.com/issuers/iss_removed";
    await s.maint("/block", { issuer: ORG, blocked: "yes" });
    await s.maint("/prove", { issuer: ORG, contact: "admin@removed.example" });
    assert.equal(await s.maint("/remove", { issuer: ORG }), true);
    const after = (await s.maint("/standing", { issuer: ORG })) as {
      standing: Record<string, unknown> | null;
    };
    assert.ok(!JSON.stringify(after).includes("removed.example"));
    assert.equal(after.standing?.["proofCode"], null);
    assert.equal(after.standing?.["provenAt"], null);
    // A block protects, and says nothing of anyone: it stays.
    assert.notEqual(after.standing?.["blockedAt"], null);
    // Unblocked and removed, nothing of the organization is kept.
    await s.maint("/block", { issuer: ORG, blocked: "no" });
    await s.maint("/prove", { issuer: ORG, contact: "admin@removed.example" });
    assert.equal(await s.maint("/remove", { issuer: ORG }), true);
    assert.equal(
      ((await s.maint("/standing", { issuer: ORG })) as { standing: unknown })
        .standing,
      null,
    );
  });

  void test("nothing reached the network", () => {
    const logs = s.server.getLogs().map((l) => JSON.stringify(l));
    assert.deepEqual(
      logs.filter((l) => l.includes(NETWORK_REFUSED)),
      [],
    );
  });
});

void suite("a work account's retention", () => {
  let s: Stack;

  before(async () => {
    s = await stack({
      VIZMODE_TEST_RETENTION_MS: "1500",
      VIZMODE_TEST_PROOF_TTL_MS: "1000",
    });
  });

  after(async () => {
    await s?.server.close();
  });

  void test("unused for its retention, the account is deleted by its own alarm, and its session and token with it", async () => {
    const id = await member(s, "kai@acme.example");
    const a = await exchange(s, "kai@acme.example");
    const token = a.body["access_token"] as string;
    const browser = new Browser(s.fetch);
    assert.equal((await cont(browser, await linkFor(s, id))).status, 303);
    const session = browser.cookie(AUTH, SESSION)!;
    assert.equal((await s.visitor(session))?.["account"], "work");
    let gone = false;
    for (let i = 0; i < 60 && !gone; i++) {
      await new Promise((r) => setTimeout(r, 200));
      gone =
        (
          (await s.maint("/members", {
            email: "kai@acme.example",
          })) as unknown[]
        ).length === 0;
    }
    assert.ok(gone, "the directory no longer lists the account");
    assert.equal(await s.visitor(session), null);
    assert.equal(
      await s.maint("/validate", { resource: MCP, token }),
      null,
      "its token reaches nothing",
    );
  });

  void test("a proof code never entered expires, and whom it went to with it", async () => {
    const ORG = "https://identity.anthropic.com/issuers/iss_quiet";
    await s.maint("/prove", { issuer: ORG, contact: "admin@quiet.example" });
    let standing: unknown = null;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 200));
      standing = (
        (await s.maint("/standing", { issuer: ORG })) as {
          standing: unknown;
        }
      ).standing;
      if (standing === null) {
        break;
      }
    }
    assert.equal(standing, null, JSON.stringify(standing));
  });

  void test("each assertion pushes the deletion back", async () => {
    await member(s, "lee@acme.example");
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 500));
      assert.equal((await exchange(s, "lee@acme.example")).status, 200);
    }
    // Three seconds in, past twice its retention, but vouched for each
    // half second: still here.
    assert.equal(
      ((await s.maint("/members", { email: "lee@acme.example" })) as unknown[])
        .length,
      1,
    );
  });

  void test("the backfill sets an alarm only where there is none", async () => {
    assert.equal(await s.maint("/keep"), 0);
  });
});
