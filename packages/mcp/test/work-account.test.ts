/**
 * A work account on the site, end to end in workerd, through
 * vizmode-mcp and vizmode-auth joined by their real service bindings
 * (PLAN.md, "Work accounts on the website"):
 *
 * 1. Claude exchanges an organization member's identity assertion for
 *    a token (auto-connect), and the member makes a story through MCP.
 * 2. The in-chat view asks scene_view_site_link, an app-only tool the
 *    model is never shown, for "Open on vizmode.ai": a sign-in link.
 * 3. The link opens the card; Continue opens a work session, which the
 *    site reads as the member's, a work account's.
 * 4. My stories and the story's page are the member's; they share it by
 *    link, and a recipient outside the organization sees it "Shared by
 *    @handle", with no email or organization.
 * 5. Publishing and voting are refused, in words the member reads.
 * 6. Unused for its retention, the account deletes itself: its alarm
 *    asks MemberRpc, which deletes its stories and then its sign-in.
 *
 * Claude's client and the organization's issuer are played with keys
 * made here (auth's test/jwt.ts); nothing reaches the network.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { MyStoryPage, StoryView } from "@vizmode/site/contract";
import { Browser } from "../../auth/test/browser.ts";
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
  LICENSED,
  MCP,
  MCP_URL,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
} from "./stack.ts";

const ISSUER = "https://identity.anthropic.com/issuers/iss_workorg";
const TOKEN = "review-token-for-the-work-account-tests-0123456789";
const SESSION = "__Host-vizmode-session";

const claude = signer();
const orgKey = signer();

function authVars(extra: Record<string, string> = {}) {
  return {
    VIZMODE_TEST_FIXTURES: JSON.stringify({
      [CLAUDE_CLIENT]: confidentialClient(CLAUDE_CLIENT, CLAUDE_JWKS),
      [CLAUDE_JWKS]: JSON.stringify({ keys: [claude.jwk] }),
      ...issuerFixtures(ISSUER, [orgKey]),
    }),
    ...extra,
  };
}

/** Claude's token for a member, by their identity assertion. */
async function exchange(s: Stack, email: string): Promise<string> {
  const r = await s.fetch(`${AUTH}/oauth/token`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "cf-connecting-ip": "198.51.100.23",
    },
    body: tokenForm({
      assertion: idJag(orgKey, {
        iss: ISSUER,
        sub: `sub-${email}`,
        email,
        aud: [AUTH],
        scope: "explainers",
      }),
      clientAssertion: clientAssertion(claude, AUTH),
      resource: MCP,
      scope: "explainers",
    }).toString(),
  });
  const body = (await r.json()) as Record<string, unknown>;
  assert.equal(r.status, 200, JSON.stringify(body));
  return body["access_token"] as string;
}

/** Claude, holding the member's token: a client that shows views. */
async function connect(s: Stack, token: string): Promise<Client> {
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
}

/** A story service call, as the site makes it. */
async function stories<T>(
  s: Stack,
  method: string,
  ...args: unknown[]
): Promise<T> {
  const r = await s.site(`/stories/${method}`, {
    method: "POST",
    body: JSON.stringify(args),
  });
  assert.equal(r.status, 200, `${method}: ${r.status}`);
  return (await r.json()) as T;
}

/** Whose a session is, as the site asks vizmode-auth. */
async function visitor(
  s: Stack,
  token: string,
): Promise<Record<string, unknown> | null> {
  const r = await s.site(`/auth/visitor?token=${encodeURIComponent(token)}`);
  return (await r.json()) as Record<string, unknown> | null;
}

void suite(
  "a work account on the site, end to end",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack({
        mcpVars: { VIZMODE_REVIEW_TOKEN: TOKEN },
        authVars: authVars(),
      });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("from Claude's token to the story's page, shared by link to someone outside the organization", async () => {
      // 1. Auto-connect, and a story made through MCP.
      const token = await exchange(s, "rae@work.example");
      const claudeAi = await connect(s, token);
      const committed = await call(claudeAi, "scene_beat", BEAT);
      assert.equal(committed.isError, false, committed.text);
      const id = sessionOf(committed.text);

      // 2. The view's Share popover: what it learns, and the link its
      //    "Open on vizmode.ai" opens. The model is never shown the tool.
      const read = await call(claudeAi, "scene_view_sharing", { session: id });
      assert.equal(read.structured?.["account"], "work");
      const open = await call(claudeAi, "scene_view_site_link", {
        session: id,
      });
      assert.equal(open.isError, false, open.text);
      const link = new URL(open.structured?.["url"] as string);
      assert.equal(link.origin, AUTH);
      assert.equal(link.pathname, "/signin/claude");
      assert.doesNotMatch(open.text, /signin|code=/, "no link in the text");
      const { tools } = await claudeAi.listTools();
      const listed = tools.find((t) => t.name === "scene_view_site_link");
      assert.deepEqual(
        (listed?._meta as { ui?: { visibility?: unknown } } | undefined)?.ui
          ?.visibility,
        ["app"],
      );

      // 3. The card, then Continue: a work session on the site.
      const browser = new Browser(s.fetch);
      const card = await browser.request(link);
      assert.equal(card.status, 200);
      assert.match(await card.text(), /rae@<wbr>work\.example/);
      const done = await browser.request(new URL("/signin/claude", AUTH), {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: AUTH,
        },
        body: new URLSearchParams({
          code: link.searchParams.get("code")!,
        }).toString(),
      });
      assert.equal(done.status, 303);
      const to = new URL(done.headers.get("location")!);
      assert.equal(to.pathname, `/mine/${id}`);
      assert.equal(to.search, "?share");
      const seen = await visitor(s, browser.cookie(AUTH, SESSION)!);
      assert.equal(seen?.["account"], "work");
      const personId = seen?.["personId"] as string;

      // 4. My stories and the story's page are the member's.
      const mine = await stories<MyStoryPage>(s, "myStories", personId);
      assert.deepEqual(
        mine.stories.map((m) => m.id),
        [id],
      );
      const page = mine.stories[0]!.page;
      const own = await stories<StoryView>(s, "story", page, personId);
      assert.equal(own.access, "owner");
      // Shared by link: anyone may watch it, signed in or not.
      const shared = await stories<{ ok: boolean }>(s, "share", personId, id);
      assert.equal(shared.ok, true);
      const recipient = await stories<StoryView>(s, "story", page, null);
      assert.equal(recipient.access, "shared");
      assert.ok(recipient.access === "shared" && recipient.by !== null);
      const said = JSON.stringify(recipient);
      assert.doesNotMatch(said, /rae@|work\.example|iss_workorg/);
      // Unsharing stops it at once.
      await stories(s, "unshare", personId, id);
      assert.equal(await stories(s, "story", page, null), null);
      await stories(s, "share", personId, id);
      // The AI's scene_share reads the same link, and tells it who the
      // link reaches, as the view's Share tells the member.
      const told = await call(claudeAi, "scene_share", { session: id });
      assert.equal(told.isError, false, told.text);
      assert.match(
        told.text,
        /is shared by link: .*, people outside the user's organization too\./,
      );
      assert.match(told.text, new RegExp(`^link: .*/story/${page}$`, "m"));

      // 5. No gallery: publishing and voting are refused.
      const published = await stories<{ ok: boolean; problems?: string[] }>(
        s,
        "publish",
        personId,
        id,
        LICENSED,
      );
      assert.equal(published.ok, false);
      assert.match(
        published.problems!.join(" "),
        /Work accounts don't publish to the gallery/,
      );
      // Nor a series, which would publish its stories: refused before
      // anything is sent, and the story is as it was.
      const series = await stories<{
        ok: boolean;
        series?: { page: string };
      }>(s, "createSeries", personId, {
        title: "Onboarding",
        description: "The team's first week, in order.",
        category: "computing",
        stories: [id],
      });
      assert.ok(series.ok && series.series !== undefined);
      const publishedSeries = await stories<{
        ok: boolean;
        problems?: string[];
      }>(s, "publishSeries", personId, series.series.page, LICENSED);
      assert.deepEqual(publishedSeries, {
        ok: false,
        problems: [
          "Work accounts don't publish to the gallery. You can still share this series by its link.",
        ],
      });
      assert.equal(
        (await stories<{ publication: unknown }>(s, "myStory", personId, id))
          .publication,
        null,
      );
      const other = await person(s, "pat@personal.example", true, "claude-ai");
      try {
        const theirs = sessionOf(
          (await call(other.client, "scene_beat", BEAT)).text,
        );
        const otherId = (await call(other.client, "scene_view_sharing", {
          session: theirs,
        })) as { structured?: Record<string, unknown> };
        assert.equal(otherId.structured?.["account"], "personal");
        await call(other.client, "scene_view_set_sharing", {
          session: theirs,
          shared: true,
        });
        const theirPage = String(otherId.structured?.["url"]).split("/").pop()!;
        const vote = await stories<{ ok: boolean; problems?: string[] }>(
          s,
          "vote",
          personId,
          theirPage,
          "up",
        );
        assert.equal(vote.ok, false);
        assert.match(vote.problems!.join(" "), /Work accounts don't vote/);
      } finally {
        await other.client.close();
      }
      await claudeAi.close();
    });

    void test("the maintainer blocks the organization, lists its accounts for a proven admin, and deletes one", async () => {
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
      await exchange(s, "sol@work.example");
      const shown = await review("issuer", "show", ISSUER);
      assert.equal(shown.code, 0, shown.err);
      assert.match(shown.out, /not blocked/);
      assert.match(shown.out, /no admin proven/);
      const listed = await review("issuer", "members", ISSUER);
      assert.equal(listed.code, 0, listed.err);
      assert.match(listed.err, /no admin of this organization is proven/);
      assert.match(listed.out, /sol@work\.example .* 0 stories, 0 shared/);
      assert.match(listed.out, /rae@work\.example .* 1 story, 1 shared/);
      assert.equal((await review("issuer", "prove", ISSUER)).code, 2);
      const proof = await review(
        "issuer",
        "prove",
        ISSUER,
        "--contact",
        "it@work.example",
        "--yes",
      );
      assert.equal(proof.code, 0, proof.err);
      assert.match(proof.out, /proof code for .*: vizmode-[0-9a-f]{20}/);
      assert.equal((await review("issuer", "block", ISSUER)).code, 2);
      const blocked = await review("issuer", "block", ISSUER, "--yes");
      assert.equal(blocked.code, 0, blocked.err);
      assert.match(blocked.out, /blocked .*; ended \d+ sessions? on the site/);
      const r = await s.fetch(`${AUTH}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: tokenForm({
          assertion: idJag(orgKey, {
            iss: ISSUER,
            sub: "x",
            email: "sol@work.example",
            aud: [AUTH],
          }),
          clientAssertion: clientAssertion(claude, AUTH),
          resource: MCP,
        }).toString(),
      });
      assert.equal(
        ((await r.json()) as { error?: string }).error,
        "access_denied",
      );
      assert.equal(
        (await review("issuer", "unblock", ISSUER, "--yes")).code,
        0,
      );
      const found = JSON.parse(
        (await review("member", "find", "sol@work.example", "--json")).out,
      ) as { personId: string }[];
      const deleted = await review(
        "member",
        "delete",
        found[0]!.personId,
        "--yes",
      );
      assert.equal(deleted.code, 0, deleted.err);
      assert.doesNotMatch(
        (await review("issuer", "members", ISSUER)).out,
        /sol@work\.example/,
      );
      const retention = await review("member", "retention", "--yes");
      assert.equal(retention.code, 0, retention.err);
      assert.match(retention.out, /set the retention of 0 work accounts/);
    });

    void test("nothing reached the network", () => {
      assert.deepEqual(refused(s.server), []);
    });
  },
);

void suite(
  "a work account's retention, end to end",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack({
        mcpVars: { VIZMODE_REVIEW_TOKEN: TOKEN },
        // Long enough that signing in, a beat and sharing finish before
        // it runs out on a loaded machine: no call here pushes it back,
        // and at 4 s the account went before the setup was done.
        authVars: authVars({ VIZMODE_TEST_RETENTION_MS: "15000" }),
      });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("unused for its retention, the account and its stories are deleted, its shared link with them", async () => {
      const token = await exchange(s, "ash@work.example");
      const claudeAi = await connect(s, token);
      const committed = await call(claudeAi, "scene_beat", BEAT);
      assert.equal(committed.isError, false, committed.text);
      const id = sessionOf(committed.text);
      const read = await call(claudeAi, "scene_view_set_sharing", {
        session: id,
        shared: true,
      });
      const page = String(read.structured?.["url"]).split("/").pop()!;
      // Anyone's view of it is the public mirror's, which the story writes
      // after it answers: shared, once the mirror says so.
      let seen: StoryView | null = null;
      for (let i = 0; i < 100 && seen?.access !== "shared"; i++) {
        seen = await stories<StoryView | null>(s, "story", page, null);
        if (seen?.access !== "shared") {
          await new Promise((r) => setTimeout(r, 50));
        }
      }
      assert.equal(seen?.access, "shared");
      await claudeAi.close();
      let gone = false;
      for (let i = 0; i < 150 && !gone; i++) {
        await new Promise((r) => setTimeout(r, 200));
        gone =
          (await stories<StoryView | null>(s, "story", page, null)) === null;
      }
      assert.ok(gone, "the shared link stopped with the account");
      // The sign-in goes after the stories: wait for it too.
      let tokenRefused = false;
      for (let i = 0; i < 50 && !tokenRefused; i++) {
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
        await r.text();
        tokenRefused = r.status === 401;
        if (!tokenRefused) {
          await new Promise((done) => setTimeout(done, 200));
        }
      }
      assert.ok(tokenRefused, "its token reaches nothing");
    });

    void test("nothing reached the network", () => {
      assert.deepEqual(refused(s.server), []);
    });
  },
);
