/**
 * A grant made moments before its person deleted their account, end to
 * end in workerd (#146). Deletion revokes every grant and token it can
 * list, but KV's lists lag its writes by up to about a minute, so such
 * a grant can be missed. Its token must then reach nothing: before the
 * fix, it committed beats to a studio re-made under the deleted id,
 * counted usage in their emptied ledger, and renewed itself.
 *
 * The lag is played by putting back, after the deletion, every grant
 * and token record the person had just before it: what a list that
 * missed them would have left.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { Deletion, MyStoryPage } from "@vizmode/site/contract";
import { Browser } from "../../auth/test/browser.ts";
import type { TestOAuthProvider } from "./oauth-client.ts";
import { connectSignedIn } from "./oauth-client.ts";
import type { Stack } from "./stack.ts";
import {
  AUTH,
  BEAT,
  MCP_URL,
  built,
  call,
  refused,
  sessionOf,
  stack,
} from "./stack.ts";

interface Kv {
  list(options: { prefix: string }): Promise<{ keys: { name: string }[] }>;
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

void suite(
  "a grant that outlives its account",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let kv: Kv;

    before(async () => {
      s = await stack();
      kv = (await s.server.getWorker<{ OAUTH_KV: Kv }>("vizmode-auth").getEnv())
        .OAUTH_KV;
    });

    after(async () => {
      await s?.server.close();
    });

    /**
     * A tool call as the MCP SDK's client last sent one, headers and
     * body, to send again by hand with any token.
     */
    let sent: { headers: Headers; body: Record<string, unknown> } | undefined;

    /** Signed in through an MCP client, with a beat committed. */
    const connected = async (email: string) => {
      const browser = new Browser(s.fetch);
      const { client, provider } = await connectSignedIn(MCP_URL, {
        browser,
        email,
        fetch: (input, init) => {
          if (
            typeof init?.body === "string" &&
            init.body.includes("tools/call")
          ) {
            sent = {
              headers: new Headers(init.headers),
              body: JSON.parse(init.body) as Record<string, unknown>,
            };
          }
          return s.fetch(input, init);
        },
        modern: true,
        client: "claude-ai",
      });
      const committed = await call(client, "scene_beat", BEAT);
      assert.equal(committed.isError, false, committed.text);
      const session = browser.cookie(AUTH, "__Host-vizmode-session")!;
      return {
        client,
        provider,
        session,
        personId: session.split(".")[0]!,
        story: sessionOf(committed.text),
      };
    };

    /** Every grant and token record of the person's, as the store holds it. */
    const recordsOf = async (personId: string) => {
      const out = new Map<string, string>();
      for (const prefix of [`grant:${personId}:`, `token:${personId}:`]) {
        for (const k of (await kv.list({ prefix })).keys) {
          out.set(k.name, (await kv.get(k.name))!);
        }
      }
      return out;
    };

    /** The records a lagging list would have missed, back in the store. */
    const lag = async (records: ReadonlyMap<string, string>) => {
      for (const [k, v] of records) {
        await kv.put(k, v);
      }
    };

    /** The site's Account page's Delete: vizmode-mcp's part, then vizmode-auth's. */
    const deleteAccount = async (personId: string, session: string) => {
      const r = await s.site("/stories/deleteAccount", {
        method: "POST",
        body: JSON.stringify([personId]),
      });
      assert.deepEqual((await r.json()) as Deletion, { ok: true });
      const closed = await s.site(
        `/auth/close?token=${encodeURIComponent(session)}`,
      );
      assert.equal(await closed.json(), true);
    };

    /**
     * A tool call with the token, by hand, as the client sends one: no
     * client of the test's, which would sign in again when refused.
     */
    const mcp = (token: string, name: string, args: object = {}) => {
      assert.ok(sent !== undefined, "a call to send again");
      const headers = new Headers(sent.headers);
      headers.set("authorization", `Bearer ${token}`);
      headers.set("mcp-name", name);
      const params = sent.body["params"] as Record<string, unknown>;
      return s.fetch(MCP_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({
          ...sent.body,
          params: { ...params, name, arguments: args },
        }),
      });
    };

    const refresh = async (provider: TestOAuthProvider) => {
      const r = await s.fetch(`${AUTH}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: provider.saved!.refresh_token!,
          client_id: provider.client!.client_id,
        }).toString(),
      });
      return { status: r.status, body: (await r.json()) as { error?: string } };
    };

    const storiesOf = async (personId: string) => {
      const r = await s.site("/stories/myStories", {
        method: "POST",
        body: JSON.stringify([personId]),
      });
      return ((await r.json()) as MyStoryPage).stories.map((x) => x.id);
    };

    void test("its token reaches nothing, its refresh renews nothing, and it is revoked as it is refused", async () => {
      const zoe = await connected("zoe-deletes@example.com");
      const token = zoe.provider.saved!.access_token;
      const records = await recordsOf(zoe.personId);
      assert.ok(
        [...records.keys()].some((k) => k.startsWith("grant:")) &&
          [...records.keys()].some((k) => k.startsWith("token:")),
        "a grant and its token",
      );
      // The token works up to the deletion.
      const live = await mcp(token, "scene_get", { session: zoe.story });
      const body = await live.text();
      assert.equal(live.status, 200, body);
      assert.match(body, /Two dots/);

      await deleteAccount(zoe.personId, zoe.session);
      assert.deepEqual(
        [...(await recordsOf(zoe.personId)).keys()],
        [],
        "with no lag, nothing is left to lag",
      );
      await lag(records);

      // Every tool, the one that writes most of all, refused before any
      // story is reached.
      for (const [name, args] of [
        ["scene_beat", { ...BEAT, story: { title: "From beyond" } }],
        ["scene_get", { session: zoe.story }],
        ["scene_new", {}],
        ["scene_guide", {}],
      ] as const) {
        const r = await mcp(token, name, args);
        assert.equal(r.status, 401, name);
        assert.match(r.headers.get("www-authenticate") ?? "", /invalid_token/);
      }
      // The grant was revoked as its token was refused.
      assert.deepEqual([...(await recordsOf(zoe.personId)).keys()], []);
      // Nothing was made for the deleted id.
      assert.deepEqual(await storiesOf(zoe.personId), []);

      // Its refresh token, lagging again, renews nothing, and is revoked.
      await lag(records);
      const renewed = await refresh(zoe.provider);
      assert.equal(renewed.status, 400, JSON.stringify(renewed.body));
      assert.equal(renewed.body.error, "invalid_grant");
      assert.equal(
        (await recordsOf(zoe.personId)).has(
          [...records.keys()].find((k) => k.startsWith("grant:"))!,
        ),
        false,
        "the grant is gone",
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("a grant of a deleted account does not come back when the same person signs in again", async () => {
      const yan = await connected("yan-returns@example.com");
      const old = yan.provider.saved!.access_token;
      const records = await recordsOf(yan.personId);
      await deleteAccount(yan.personId, yan.session);

      // Yan signs in again with the same account: the same person id,
      // and a new account. Then the old grant's records reappear.
      const again = await connected("yan-returns@example.com");
      assert.equal(again.personId, yan.personId, "the same id");
      const made = await storiesOf(yan.personId);
      assert.ok(made.includes(again.story) && !made.includes(yan.story));
      await lag(records);

      assert.equal((await mcp(old, "scene_get")).status, 401, "the old token");
      assert.equal((await refresh(yan.provider)).status, 400, "its refresh");
      // The new account's own client is untouched by either refusal.
      const fresh = await mcp(again.provider.saved!.access_token, "scene_get", {
        session: again.story,
      });
      assert.equal(fresh.status, 200);
      assert.equal((await refresh(again.provider)).status, 200);
      assert.deepEqual(await storiesOf(yan.personId), made, "nothing more");
      assert.deepEqual(refused(s.server), []);
    });

    void test("a person who stays keeps their grant through another's deletion", async () => {
      const kim = await connected("kim-stays@example.com");
      const lea = await connected("lea-leaves@example.com");
      const leas = await recordsOf(lea.personId);
      await deleteAccount(lea.personId, lea.session);
      await lag(leas);
      assert.equal(
        (await mcp(lea.provider.saved!.access_token, "scene_get")).status,
        401,
      );
      const r = await mcp(kim.provider.saved!.access_token, "scene_get", {
        session: kim.story,
      });
      assert.equal(r.status, 200);
      assert.equal((await refresh(kim.provider)).status, 200);
      assert.deepEqual(refused(s.server), []);
    });
  },
);
