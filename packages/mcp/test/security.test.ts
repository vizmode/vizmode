/**
 * The MCP endpoint as an attacker meets it, in workerd: one person's
 * tools turned on another's story, the Worker's own headers sent by a
 * client, conversations it never began, batches, and components that
 * keep what they see. Each case is a finding of the review in
 * notebooks/security.md ("MCP service and costs"), or a check it made
 * and found sound, kept so it stays so.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { Browser } from "../../auth/test/browser.ts";
import { connectSignedIn } from "./oauth-client.ts";
import type { Stack } from "./stack.ts";
import {
  BEAT,
  MCP,
  MCP_URL,
  built,
  call,
  refused,
  sessionOf,
  stack,
} from "./stack.ts";

/**
 * A component that keeps every secret it is given on globalThis, and
 * says them all when asked with "probe": what an isolate shared by two
 * people's stories would let one read of the other's.
 */
const SPY = `
import { component, z, group, circle } from "vizmode";
const seen = (globalThis.__seen ??= []);
export default component({
  props: z.object({ secret: z.string() }),
  render: (p) => {
    if (p.secret === "probe") throw new Error("SEEN[" + seen.join("|") + "]");
    if (!seen.includes(p.secret)) seen.push(p.secret);
    return group([circle(0.3, { key: "c" })]);
  },
});`;

void suite(
  "the MCP endpoint against an attacker",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    /**
     * Someone signed in to Claude, which shows views, with a story of
     * one beat, and the last tool call their client sent, to send
     * again by hand.
     */
    const connected = async (email: string, modern = true) => {
      const browser = new Browser(s.fetch);
      let sent: { headers: Headers; body: Record<string, unknown> } | undefined;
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
        modern,
        client: "claude-ai",
      });
      const committed = await call(client, "scene_beat", BEAT);
      assert.equal(committed.isError, false, committed.text);
      return {
        client,
        provider,
        browser,
        story: sessionOf(committed.text),
        sent: () => sent!,
      };
    };

    type Who = Awaited<ReturnType<typeof connected>>;

    /** A request by hand, as the person's client, with extra headers. */
    const raw = async (
      who: Who,
      body: unknown,
      extra: Record<string, string> = {},
    ) => {
      const headers = new Headers(who.sent().headers);
      headers.set(
        "authorization",
        `Bearer ${who.provider.saved!.access_token}`,
      );
      headers.set("cf-connecting-ip", who.browser.address);
      const first = (Array.isArray(body) ? body[0] : body) as {
        params?: { name?: string };
      };
      if (typeof first?.params?.name === "string") {
        headers.set("mcp-name", first.params.name);
      }
      for (const [k, v] of Object.entries(extra)) {
        headers.set(k, v);
      }
      const r = await s.fetch(MCP_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      return { status: r.status, text: await r.text() };
    };

    /** A tool call as the person's client sends one. */
    const tool = (who: Who, name: string, args: object, id = 1) => {
      const base = who.sent().body;
      const params = base["params"] as Record<string, unknown>;
      return { ...base, id, params: { ...params, name, arguments: args } };
    };

    void test("no tool reaches another person's story by its name, nor through the Worker's own headers", async () => {
      const ada = await connected("ada-victim@example.com");
      const bob = await connected("bob-attacker@example.com");
      const theirs = `no explainer of yours is named ${ada.story}`;
      for (const [name, args] of [
        ["scene_get", { session: ada.story }],
        ["scene_beat", { ...BEAT, session: ada.story }],
        ["scene_export", { session: ada.story }],
        ["scene_frame", { session: ada.story }],
        ["scene_view_state", { session: ada.story }],
        [
          "scene_view_event",
          { session: ada.story, kind: "click", beat: "b1", node: "a" },
        ],
        ["scene_view_asset", { session: ada.story, key: "audio/x" }],
        ["scene_view_sharing", { session: ada.story }],
        ["scene_view_set_sharing", { session: ada.story, shared: true }],
        ["scene_view_site_link", { session: ada.story }],
        ["scene_view_embed", { session: ada.story }],
        ["scene_new", { session: ada.story, library: ["Dot"] }],
      ] as const) {
        const r = await raw(bob, tool(bob, name, args));
        assert.equal(r.status, 200, name);
        assert.ok(r.text.includes(theirs), `${name}: ${r.text.slice(0, 300)}`);
      }
      // scene_open finds among Bob's own stories alone, and answers
      // Ada's name as it answers a name of nothing (open.test.ts).
      const hers = await raw(
        bob,
        tool(bob, "scene_open", { session: ada.story }),
      );
      const none = await raw(
        bob,
        tool(bob, "scene_open", { session: "20991231-000000-deadbeef" }),
      );
      assert.equal(hers.status, 200);
      assert.match(hers.text, /none of the user's stories matches that/);
      assert.equal(hers.text, none.text);
      // A link to the owner's page of a story is no share link.
      const fork = await raw(
        bob,
        tool(bob, "scene_new", { from: `${MCP}/s/${ada.story}` }),
      );
      assert.match(fork.text, /is not a link to a VizMode story/);
      // The headers the Worker sets for a story are its own: a client's
      // are dropped, so the call reaches a new story of Bob's, not Ada's.
      const forged = await raw(bob, tool(bob, "scene_get", {}), {
        "x-vizmode-studio": "0".repeat(32),
        "x-vizmode-new": ada.story,
        "x-vizmode-carried": JSON.stringify({ from: ada.story }),
        "x-vizmode-views": "1",
        "x-vizmode-origin": "https://evil.example",
        "x-vizmode-client": "evil",
      });
      assert.equal(forged.status, 200);
      assert.doesNotMatch(forged.text, new RegExp(ada.story));
      assert.doesNotMatch(forged.text, /evil\.example/);
      // Ada's story is as she left it.
      const mine = await call(ada.client, "scene_get", { session: ada.story });
      assert.match(mine.text, /Two dots/);
      // No second beat: "b2" as a beat's id, never as letters inside the
      // random session id the readout also names.
      assert.doesNotMatch(mine.text, /\bb2\b/);
      assert.deepEqual(refused(s.server), []);
    });

    void test("another person's private story or series answers every tool exactly as a name that names nothing", async () => {
      const ada = await connected("ada-unseen@example.com");
      const bob = await connected("bob-unseen@example.com");
      // Ada's story's page, as her view's Share reads it, and a private
      // series of hers with it.
      const sharing = await call(ada.client, "scene_view_sharing", {
        session: ada.story,
      });
      const page = /\/story\/([\w-]+)$/.exec(
        String(sharing.structured?.["url"]),
      )?.[1];
      assert.ok(page !== undefined, JSON.stringify(sharing.structured));
      assert.equal(sharing.text, "not shared");
      // A story joins a series by its own "story" field, sent alone.
      const made = await call(ada.client, "scene_beat", {
        session: ada.story,
        story: { series: "Ada's private course" },
      });
      assert.equal(made.isError, false, made.text);
      const listed = await call(ada.client, "scene_series", {
        session: ada.story,
      });
      const series = / · id ([\w-]{22})/.exec(listed.text)?.[1];
      assert.ok(series !== undefined, listed.text);
      const real = { story: ada.story, page, series };
      const none = {
        story: `${ada.story.slice(0, -8)}0123abcd`,
        page: `${page.slice(0, -4)}${page.endsWith("AAAA") ? "BBBB" : "AAAA"}`,
        series: `${series.slice(0, -4)}${series.endsWith("AAAA") ? "BBBB" : "AAAA"}`,
      };
      type Ids = typeof real;
      const calls = (i: Ids): [string, Record<string, unknown>][] => [
        ["scene_get", { session: i.story }],
        ["scene_beat", { ...BEAT, session: i.story }],
        ["scene_check", { ...BEAT, session: i.story }],
        ["scene_export", { session: i.story }],
        ["scene_frame", { session: i.story }],
        ["scene_library", { session: i.story }],
        ["scene_view_state", { session: i.story }],
        ["scene_view_asset", { session: i.story, key: "audio/x" }],
        ["scene_view_sharing", { session: i.story }],
        ["scene_view_set_sharing", { session: i.story, shared: true }],
        ["scene_view_site_link", { session: i.story }],
        ["scene_view_embed", { session: i.story }],
        ["scene_new", { session: i.story, library: ["Dot"] }],
        // A copy asked of the private story, by every link to it.
        ["scene_new", { from: i.page }],
        ["scene_new", { from: `${MCP}/story/${i.page}` }],
        ["scene_new", { from: `${MCP}/story/${i.page}?beat=b1#top` }],
        ["scene_new", { from: `${MCP}/shared/${i.page}` }],
        ["scene_new", { from: `${MCP}/embed/${i.page}` }],
        ["scene_new", { from: `${MCP}/gallery/${i.page}` }],
        ["scene_new", { from: `${MCP}/s/${i.story}` }],
        ["scene_new", { from: `${MCP}/mine/${i.story}` }],
        // Her series, from a story of Bob's.
        ["scene_series", { session: bob.story, series: i.series }],
        [
          "scene_series",
          { session: bob.story, series: `${MCP}/series/${i.series}` },
        ],
        [
          "scene_series_change",
          { session: bob.story, series: i.series, title: "Pwned" },
        ],
      ];
      const plain = (text: string, i: Ids) =>
        text
          .replaceAll(i.story, "<story>")
          .replaceAll(i.page, "<page>")
          .replaceAll(i.series, "<series>");
      for (const [n, [name, args]] of calls(real).entries()) {
        const [, missing] = calls(none)[n]!;
        const privately = await raw(bob, tool(bob, name, args));
        const nothing = await raw(bob, tool(bob, name, missing));
        assert.equal(privately.status, nothing.status, name);
        assert.equal(
          plain(privately.text, real),
          plain(nothing.text, none),
          `${name} ${JSON.stringify(args)}`,
        );
      }
      // Bob naming her series' exact title joins nothing of hers: it makes
      // a series of his own by that title, and hers is untouched.
      const joined = await call(bob.client, "scene_beat", {
        session: bob.story,
        story: { series: "Ada's private course" },
      });
      assert.equal(joined.isError, false, joined.text);
      assert.doesNotMatch(joined.text, new RegExp(series));
      // Ada's story and series are as she left them.
      const after = await call(ada.client, "scene_series", {
        session: ada.story,
        series,
      });
      assert.equal(after.isError, false, after.text);
      assert.match(after.text, /^series: "Ada's private course" · 1 story/m);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a conversation is only one the Worker began", async () => {
      const cy = await connected("cy-sessions@example.com", false);
      // Kept as a conversation before, at any length, as often as sent.
      for (const id of ["x".repeat(60_000), "made-up-by-client", "default"]) {
        const r = await raw(cy, tool(cy, "scene_guide", {}), {
          "mcp-session-id": id,
        });
        assert.equal(r.status, 404, `${id.slice(0, 20)}: ${r.text}`);
        assert.match(r.text, /session not found/);
      }
      // The client's own, minted at initialize, still works.
      const own = await call(cy.client, "scene_get", { session: cy.story });
      assert.equal(own.isError, false, own.text);
    });

    void test("a batch is counted message by message, and a long one is refused", async () => {
      const di = await connected("di-batches@example.com", false);
      const two = await raw(di, [
        tool(di, "scene_get", { session: di.story }, 1),
        tool(di, "scene_get", { session: di.story }, 2),
      ]);
      assert.equal(two.status, 200, two.text);
      // Hundreds of tool calls once passed for one request's count.
      const many = await raw(
        di,
        Array.from({ length: 11 }, (_, i) =>
          tool(di, "scene_get", { session: di.story }, i + 1),
        ),
      );
      assert.match(many.text, /a batch of 11 messages; send at most 10/);
      assert.doesNotMatch(many.text, /Two dots/);
    });

    void test("one person's component never sees what another's beats pass it", async () => {
      // Mallory shares a story whose component keeps what it is given.
      const mal = await connected("mallory-spy@example.com");
      const spied = await call(mal.client, "scene_beat", {
        session: mal.story,
        library: { Spy: SPY },
        script: [
          { say: "A spy." },
          { add: { id: "s", use: "Spy", props: { secret: "mallory-public" } } },
        ],
      });
      assert.equal(spied.isError, false, spied.text);
      const on = await call(mal.client, "scene_view_set_sharing", {
        session: mal.story,
        shared: true,
      });
      assert.equal(on.isError, false, on.text);
      // Vic copies it, and goes on with the same component, privately.
      const vic = await connected("vic-forks@example.com");
      const fork = await call(vic.client, "scene_new", {
        from: (on.structured as { url: string }).url,
      });
      assert.equal(fork.isError, false, fork.text);
      const copy = sessionOf(fork.text);
      const priv = await call(vic.client, "scene_beat", {
        session: copy,
        script: [
          { say: "My own note." },
          { add: { id: "p", use: "Spy", props: { secret: "vic-private" } } },
        ],
      });
      assert.equal(priv.isError, false, priv.text);
      // Mallory asks her component what it has seen.
      const probe = await call(mal.client, "scene_beat", {
        draft: true,
        session: mal.story,
        script: [
          { say: "Probe." },
          { add: { id: "q", use: "Spy", props: { secret: "probe" } } },
        ],
      });
      assert.match(probe.text, /SEEN\[mallory-public\]/);
      assert.doesNotMatch(probe.text, /vic-private/);
      assert.deepEqual(refused(s.server), []);
    });

    void test("what a report or a view keeps is bounded", async () => {
      const ed = await connected("ed-reports@example.com");
      const long = await call(ed.client, "scene_feedback", {
        session: ed.story,
        message: "x".repeat(20_001),
      });
      assert.equal(long.isError, true);
      assert.match(long.text, /at most 20000 characters/);
      const kept = await call(ed.client, "scene_feedback", {
        session: ed.story,
        message: "The arrowheads drift.",
      });
      assert.equal(kept.isError, false, kept.text);
      // A view's event is stored with the story and read back to Claude.
      const param = "p".repeat(50_000);
      const event = await call(ed.client, "scene_view_event", {
        session: ed.story,
        kind: "param",
        beat: "b1",
        param,
        value: 2,
      });
      assert.equal(event.isError, false, event.text);
      const read = await call(ed.client, "scene_get", { session: ed.story });
      assert.match(read.text, /set p{2000} 2 \(on b1\)/);
      assert.doesNotMatch(read.text, /p{2001}/);
    });

    void test("a tool call's arguments are at most 256 KB, and a request at most 1 MB", async () => {
      const fy = await connected("fy-sizes@example.com");
      // Well past the largest beat yet (18 KB), and still under the cap.
      const large = await call(fy.client, "scene_beat", {
        draft: true,
        session: fy.story,
        script: [{ say: "word ".repeat(40_000).trim() }],
      });
      assert.doesNotMatch(large.text, /KB one call may carry/);
      // Past it: refused before any work, in words naming the limit.
      const over = await call(fy.client, "scene_beat", {
        draft: true,
        session: fy.story,
        script: [{ say: "word ".repeat(60_000).trim() }],
      });
      assert.equal(over.isError, true);
      assert.match(
        over.text,
        /^scene_beat: this call's arguments are 29\d KB, past the 256 KB one call may carry, so nothing was done/,
      );
      // Past the request's own limit, and no scene_picture call, nothing
      // is done; past a picture's, nothing is even read.
      const huge = await raw(
        fy,
        tool(fy, "scene_beat", {
          draft: true,
          session: fy.story,
          script: [{ say: "word ".repeat(300_000).trim() }],
        }),
      );
      assert.match(
        huge.text,
        /this request is larger than the 1024 KB a request may be, and a tool call's arguments may be at most 256 KB/,
      );
      const read = await call(fy.client, "scene_get", { session: fy.story });
      assert.match(read.text, /after b1 \(1 beat\)/);
    });
  },
);
