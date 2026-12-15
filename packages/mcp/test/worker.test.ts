/**
 * The service end to end, in workerd with the Workers' own configs:
 * vizmode-mcp and vizmode-auth together, joined by their real service
 * binding. Claude's side is the MCP SDK's client, signing in with the
 * SDK's own OAuth support through the stand-in provider; a viewer's
 * side is its page, its API and its WebSocket, signed in through the
 * handoff from vizmode-auth.
 *
 * It runs under wrangler's test harness rather than vitest-pool-workers.
 * The latest pool (0.23) pins wrangler 4.124 and a workerd of August,
 * older than the wrangler 4.171 and workerd this package runs and step 1
 * measured under, and it wants vitest, where the workspace runs every
 * test with node:test. The harness runs the real wrangler.jsonc files in
 * the same workerd as `pnpm dev`, from node:test, and the requests are
 * the ones a client sends. Requests go to each Worker at the origin its
 * config names (localhost:8787 and :8788), so the issuer, the resource
 * and the cookies are what local development has.
 *
 * Nothing may reach the network: VIZMODE_NO_NETWORK makes each Worker's
 * fetch refuse any address but its own and log that it did (net.ts),
 * and every test ends by finding no such line. The isolates have no
 * network at all. Speech is off, with a test that it is refused when on.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { APP_URI } from "@vizmode/core/hosted";
import { SITE_META, shareLink, siteOf } from "@vizmode/viewer/share";
import { Browser, signInThroughStandin } from "../../auth/test/browser.ts";
import { rowsOf } from "./narration.ts";
import type { SignIn } from "./oauth-client.ts";
import { TestOAuthProvider, connectSignedIn } from "./oauth-client.ts";
import type { Stack } from "./stack.ts";
import {
  AUTH,
  BEAT,
  MCP,
  MCP_URL,
  RING,
  beatMeta,
  built,
  call,
  mcpConfig,
  person,
  pngOf,
  refused,
  sessionOf,
  stack,
  until,
  viewPage,
  viewer,
} from "./stack.ts";

/** The id of the draft a draft's answer kept, as it says to commit it. */
function draftOf(text: string): string {
  const found = /scene_beat \{"commit": "(d[0-9a-f]{6})"\}/.exec(text)?.[1];
  assert.ok(found !== undefined, text);
  return found;
}

void suite(
  "vizmode-mcp in workerd, behind vizmode-auth",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("the root asks an MCP client for a token and says where to get one", async () => {
      const challenge = await s.fetch(MCP_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      assert.equal(challenge.status, 401);
      const header = challenge.headers.get("www-authenticate") ?? "";
      assert.match(header, /^Bearer /);
      assert.match(header, /scope="explainers"/);
      const metadataUrl = /resource_metadata="([^"]+)"/.exec(header)?.[1];
      // RFC 9728: a resource with no path has its metadata at the
      // well-known path itself, with no suffix.
      assert.equal(metadataUrl, `${MCP}/.well-known/oauth-protected-resource`);
      const resource = (await (await s.fetch(metadataUrl)).json()) as Record<
        string,
        unknown
      >;
      assert.equal(resource["resource"], MCP, "the origin, with no slash");
      assert.deepEqual(resource["authorization_servers"], [AUTH]);
      assert.deepEqual(resource["scopes_supported"], ["explainers"]);
      const as = (await (
        await s.fetch(`${AUTH}/.well-known/oauth-authorization-server`)
      ).json()) as Record<string, unknown>;
      assert.equal(as["issuer"], AUTH);
      assert.deepEqual(as["protected_resources"], [MCP, `${MCP}/sandbox`]);
      // The old resource's metadata is gone with it.
      const old = await s.fetch(
        `${MCP}/.well-known/oauth-protected-resource/mcp`,
      );
      assert.equal(old.status, 404);
      // A client's GET, for the event stream, is MCP's too.
      const stream = await s.fetch(MCP_URL, {
        headers: { accept: "text/event-stream" },
      });
      assert.equal(stream.status, 401);
      assert.match(stream.headers.get("www-authenticate") ?? "", /^Bearer /);
      // A browser page on another origin is refused outright.
      const foreign = await s.fetch(MCP_URL, {
        method: "POST",
        headers: {
          origin: "https://evil.example",
          "content-type": "application/json",
        },
        body: "{}",
      });
      assert.equal(foreign.status, 403);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a signed-in client commits, drafts, reads out, frames and films, and its person's viewer receives the beat", async () => {
      const { client, browser } = await person(s, "ada@example.com");
      try {
        const { tools } = await client.listTools();
        assert.deepEqual(
          tools.map((t) => t.name).sort(),
          [
            "scene_beat",
            "scene_export",
            "scene_feedback",
            "scene_film",
            "scene_frame",
            "scene_get",
            "scene_guide",
            "scene_library",
            "scene_new",
            "scene_open",
            "scene_picture",
            "scene_series",
            "scene_series_change",
            // The hosted service's own: a local server has no links.
            "scene_share",
          ],
          "as the local server offers Claude Code, and scene_share",
        );
        const beatTool = tools.find((t) => t.name === "scene_beat")!;
        assert.match(
          JSON.stringify(beatTool.inputSchema),
          /"session":\{"description":"The explainer this call is for/,
          "every tool takes the explainer it is for",
        );
        const empty = await call(client, "scene_get");
        const id = sessionOf(empty.text);
        assert.match(empty.text, /empty session: no beats yet/);

        // The viewer signs in through the same stand-in account.
        const page = await viewPage(browser, `/s/${id}`);
        assert.equal(page.status, 200);
        assert.match(await page.text(), /<script/);
        const v = await viewer(s, browser, id);
        const drafted = await call(client, "scene_beat", {
          ...BEAT,
          draft: true,
        });
        assert.equal(drafted.isError, false, drafted.text);
        pngOf(drafted.content);
        assert.equal(v.messages.length, 0, "a draft is shown to no viewer");

        const rejected = await call(client, "scene_beat", {
          script: [{ say: "Nothing." }, { add: { id: "x", use: "Nope" } }],
        });
        assert.equal(rejected.isError, true);
        assert.match(rejected.text, /Nope/);

        const committed = await call(client, "scene_beat", {
          ...BEAT,
          session: id,
        });
        assert.equal(committed.isError, false, committed.text);
        assert.match(committed.text, /committed b1/);
        assert.equal(
          beatMeta(committed).viewer,
          `${MCP}/s/${id}?beat=b1`,
          "the viewer's page, on this server",
        );
        assert.equal(committed.structured, undefined);
        await until(
          () => v.messages.some((m) => m.type === "beat"),
          "the beat on the viewer's socket",
        );

        const readout = await call(client, "scene_get");
        assert.match(readout.text, /story: "Two dots"/);
        assert.match(readout.text, /^ {2}a +Dot/m);
        assert.match(readout.text, /^ {2}b +Dot · right of a/m);

        const frame = await call(client, "scene_frame", { at: "second" });
        assert.match(frame.text, /b1 at "second"/);
        pngOf(frame.content);
        const film = await call(client, "scene_film", { frames: 4 });
        assert.match(film.text, /4 frames/);
        pngOf(film.content);

        // What the viewer page loads first.
        const state = (await (
          await browser.request(`${MCP}/api/sessions/${id}`)
        ).json()) as {
          beats: { id: string }[];
          title: string;
          speech: boolean;
        };
        assert.deepEqual(
          state.beats.map((b) => b.id),
          ["b1"],
        );
        assert.equal(state.title, "Two dots");
        assert.equal(state.speech, false);
        // The latest explainer, from the site's root.
        const root = await browser.request(`${MCP}/`);
        assert.equal(root.status, 302);
        assert.equal(root.headers.get("location"), `${MCP}/s/${id}`);
        // A region far from a glowing Sun, or close beside it, draws in
        // resvg's WebAssembly as it does locally; it once trapped (#214).
        const sun = await call(client, "scene_beat", {
          script: [
            { say: "And a sun." },
            {
              add: { id: "sun", use: "Sun", place: { at: "left", margin: 1 } },
            },
          ],
        });
        assert.equal(sun.isError, false, sun.text);
        for (const region of [
          [6, 3, 8, 4.5],
          [-4.8, -0.3, -4.2, 0.3],
        ]) {
          const part = await call(client, "scene_frame", { region });
          assert.equal(part.isError, false, part.text);
          pngOf(part.content);
        }
        v.socket.close();
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a mistake in a beat is an ordinary rejection, as locally, never an internal error", async () => {
      const { client } = await person(s, "lin@example.com");
      try {
        const committed = await call(client, "scene_beat", BEAT);
        assert.equal(committed.isError, false, committed.text);
        const line = { say: "And a note sounds." };
        const cases: [Record<string, unknown>, RegExp][] = [
          [
            { play: { notes: ["C4"], wave: "triangle" } },
            /^error: step 2 \(play C4\): play: "wave" is "triangle"; give "sine"/m,
          ],
          [{ play: { notes: ["zzz"] } }, /play: "zzz" is not a note/],
          [{ camera: { center: "a" } }, /camera\.center: a point, \[x, y\]/],
        ];
        for (const [step, message] of cases) {
          for (const draft of [{ draft: true }, {}]) {
            const how = "draft" in draft ? "draft" : "commit";
            const r = await call(client, "scene_beat", {
              script: [line, step],
              ...draft,
            });
            assert.equal(r.isError, true, `${how}: ${r.text}`);
            assert.match(r.text, message, `${how}: ${r.text}`);
            assert.doesNotMatch(
              r.text,
              /a fault in VizMode|internal error|\.js:\d+|\.ts:\d+/,
              `${how}: ${r.text}`,
            );
          }
        }
        // The square wave plays.
        const square = await call(client, "scene_beat", {
          script: [line, { play: { notes: ["C4"], wave: "square" } }],
          draft: true,
        });
        assert.equal(square.isError, false, square.text);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a guide read naming no explainer makes none and names none", async () => {
      const { client, browser } = await person(s, "guide@example.com", true);
      try {
        const id = sessionOf((await call(client, "scene_new")).text);
        await viewPage(browser, `/s/${id}`);
        const token = browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
        const personId = token.split(".")[0]!;
        // Every explainer the studio made, listed or not.
        const explainers = async () =>
          (
            await rowsOf(
              s,
              "StudioDomain",
              personId,
              "SELECT storyId FROM Explainer",
            )
          )
            .map((e) => String(e["storyId"]))
            .sort();
        const before = await explainers();
        assert.ok(before.includes(id));
        for (const args of [{ topic: "diagrams" }, {}]) {
          const guide = await call(client, "scene_guide", args);
          assert.equal(guide.isError, false, guide.text);
          assert.doesNotMatch(guide.text, /^session: /m, "it names none");
        }
        assert.deepEqual(await explainers(), before, "it made none");
        // Named, it reaches that explainer, as every call does.
        const named = await call(client, "scene_guide", {
          topic: "diagrams",
          session: id,
        });
        assert.equal(named.isError, false, named.text);
        assert.deepEqual(await explainers(), before);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a conversation makes its explainer with its first tool call, and the person's list shows it from its first beat", async () => {
      // Claude on the web, which begins a conversation as it connects,
      // for every chat with VizMode on.
      const una = await person(s, "una@example.com", false, "claude-ai");
      const other = await person(s, "una@example.com", false, "claude-ai");
      try {
        await una.client.listTools();
        await una.client.readResource({ uri: APP_URI });
        await other.client.listTools();
        const guide = await call(other.client, "scene_guide", {
          topic: "diagrams",
        });
        assert.equal(guide.isError, false, guide.text);
        await viewPage(una.browser, "/");
        const token = una.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
        const personId = token.split(".")[0]!;
        const made = async () =>
          (
            await rowsOf(
              s,
              "StudioDomain",
              personId,
              "SELECT storyId FROM Explainer",
            )
          ).map((e) => String(e["storyId"]));
        const listed = async () =>
          (
            (await (
              await s.site(`/rpc/explainers?person=${personId}`)
            ).json()) as {
              explainers: {
                id: string;
                title: string | null;
                opening: string | null;
              }[];
            }
          ).explainers;
        // Two conversations begun, and only the one explainer that
        // serves what reads nothing of one.
        assert.equal((await made()).length, 1, "none of their own yet");
        const conversations = await rowsOf(
          s,
          "StudioDomain",
          personId,
          "SELECT storyId FROM Conversation WHERE conversationId <> 'default'",
        );
        assert.deepEqual(
          conversations.map((c) => c["storyId"]),
          ["", ""],
        );
        // A first tool call gives one its own, which the list does not
        // show while nothing is in it.
        const own = sessionOf((await call(una.client, "scene_get")).text);
        assert.equal((await made()).length, 2);
        assert.ok((await made()).includes(own));
        assert.deepEqual(await listed(), [], "nothing to show, nothing listed");
        // Its first beat, untitled: listed, by what it says first.
        const beat = await call(una.client, "scene_beat", {
          script: [
            { say: "Two dots meet in the middle." },
            { add: { id: "a", use: "Dot", props: {} } },
          ],
        });
        assert.match(beat.text, /committed b1/, beat.text);
        assert.match(
          beat.text,
          /^story: untitled; name it with "story"/m,
          "the readout asks for a title",
        );
        let shown = await listed();
        for (let i = 0; i < 100 && shown.length === 0; i++) {
          await new Promise((r) => setTimeout(r, 50));
          shown = await listed();
        }
        assert.deepEqual(shown, [
          {
            ...shown[0]!,
            id: own,
            title: null,
            opening: "Two dots meet in the middle",
          },
        ]);
        // A story listed before its studio kept openings is asked, once,
        // by My stories, which leaves when it changed as it was.
        const before = await rowsOf(
          s,
          "StudioDomain",
          personId,
          `SELECT updatedAt FROM Explainer WHERE storyId = '${own}'`,
        );
        await rowsOf(
          s,
          "StudioDomain",
          personId,
          `UPDATE Explainer SET opening = NULL WHERE storyId = '${own}'`,
        );
        const page = (await (
          await s.site("/stories/myStories", {
            method: "POST",
            body: JSON.stringify([personId]),
          })
        ).json()) as { stories: { id: string; opening: string | null }[] };
        assert.deepEqual(
          page.stories.map((m) => [m.id, m.opening]),
          [[own, "Two dots meet in the middle"]],
        );
        assert.deepEqual(
          await rowsOf(
            s,
            "StudioDomain",
            personId,
            `SELECT opening, updatedAt FROM Explainer WHERE storyId = '${own}'`,
          ),
          [{ ...before[0], opening: "Two dots meet in the middle" }],
        );
        // The views a conversation's client said it shows, as it began,
        // are its still.
        const tools = (await una.client.listTools()).tools.map((t) => t.name);
        assert.ok(tools.includes("scene_show"), tools.join(", "));
      } finally {
        await una.client.close();
        await other.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("each conversation has its explainer, and scene_open moves one to another of the person's", async () => {
      const ada = await person(s, "ada@example.com");
      const two = await connectSignedIn(MCP_URL, {
        browser: ada.browser,
        email: "ada@example.com",
        fetch: s.fetch,
      });
      try {
        const first = sessionOf((await call(ada.client, "scene_get")).text);
        const second = sessionOf((await call(two.client, "scene_get")).text);
        assert.notEqual(first, second, "two conversations, two explainers");
        await call(ada.client, "scene_beat", BEAT);
        const opened = await call(two.client, "scene_open", { session: first });
        assert.equal(opened.isError, false, opened.text);
        assert.match(opened.text, /reopened: 1 turns/);
        assert.equal(
          sessionOf((await call(two.client, "scene_get")).text),
          first,
        );
        const none = await call(two.client, "scene_open", {
          session: "no-such-one",
        });
        assert.equal(none.isError, true);
        assert.equal(
          sessionOf((await call(two.client, "scene_get")).text),
          first,
          "a name that is not the person's moves nothing",
        );
      } finally {
        await ada.client.close();
        await two.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("2026 conversations keep their own explainers by naming them, however many run at once", async () => {
      const a = await person(s, "grace@example.com", true);
      const b = await connectSignedIn(MCP_URL, {
        browser: a.browser,
        email: "grace@example.com",
        fetch: s.fetch,
        modern: true,
      });
      try {
        // Both connected before either called a tool, as two Claude Code
        // conversations open at once are.
        const one = sessionOf((await call(a.client, "scene_get")).text);
        // A first beat refused still names the explainer it reached, so
        // the retry can name it (Claude Code's first beat often is).
        const refusedFirst = await call(b.client, "scene_beat", {
          script: [{ say: "Nothing." }, { add: { id: "x", use: "Nope" } }],
        });
        assert.equal(refusedFirst.isError, true);
        const other = sessionOf(refusedFirst.text);
        assert.notEqual(one, other, "a call naming none starts a new one");
        const committed = await call(a.client, "scene_beat", {
          ...BEAT,
          session: one,
        });
        assert.match(committed.text, /committed b1/);
        const theirs = await call(b.client, "scene_get", { session: other });
        assert.match(theirs.text, /empty session/);
        const mine = await call(a.client, "scene_get", { session: one });
        assert.match(mine.text, /story: "Two dots"/);
        const next = await call(a.client, "scene_beat", {
          session: one,
          script: [{ say: "And a third." }],
        });
        assert.match(next.text, /committed b2/, next.text);
      } finally {
        await a.client.close();
        await b.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("captions a person turns off in Claude's view stay off in their next view, and are theirs alone", async () => {
      // Two conversations of Ada's, each with its own explainer, as a
      // view in each reply of claude.ai reaches them; and Eve.
      const ada = await person(s, "ada@example.com", false, "claude-ai");
      const later = await person(s, "ada@example.com", false, "claude-ai");
      const eve = await person(s, "eve@example.com", false, "claude-ai");
      try {
        const first = sessionOf(
          (await call(ada.client, "scene_beat", BEAT)).text,
        );
        const second = sessionOf(
          (await call(later.client, "scene_beat", BEAT)).text,
        );
        assert.notEqual(first, second);
        const state = async (who: typeof ada, session: string) =>
          (await call(who.client, "scene_view_state", { session })).structured;
        // Captions are on until the person says otherwise.
        assert.equal((await state(ada, first))?.["prefs"], undefined);
        const sent = await call(ada.client, "scene_view_event", {
          session: first,
          kind: "prefs",
          beat: "b1",
          captionsOn: false,
          muted: false,
        });
        assert.equal(sent.isError, false, sent.text);
        // The next view, in another conversation, opens with them off.
        assert.deepEqual((await state(later, second))?.["prefs"], {
          captionsOn: false,
          muted: false,
        });
        // Eve's are her own.
        const eves = sessionOf(
          (await call(eve.client, "scene_beat", BEAT)).text,
        );
        assert.equal((await state(eve, eves))?.["prefs"], undefined);
        // And Claude reads nothing of them.
        assert.doesNotMatch(
          (await call(ada.client, "scene_get", { session: first })).text,
          /prefs|caption/i,
        );
      } finally {
        await ada.client.close();
        await later.client.close();
        await eve.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("one person cannot reach another's explainer by its name, over MCP, the page, its API or its socket", async () => {
      const ada = await person(s, "ada@example.com");
      const eve = await person(s, "eve@example.com", true);
      try {
        const adas = sessionOf(
          (await call(ada.client, "scene_beat", BEAT)).text,
        );
        for (const [tool, args] of [
          ["scene_get", { session: adas }],
          ["scene_beat", { ...BEAT, session: adas }],
          ["scene_view_state", { session: adas }],
        ] as const) {
          const r = await call(eve.client, tool, args);
          assert.equal(r.isError, true, `${tool} reached ${r.text}`);
          assert.match(r.text, /no explainer of yours is named/);
          assert.doesNotMatch(r.text, /Two dots/);
        }
        // scene_open searches Eve's own stories alone (an earlier test
        // gave her one called "Two dots"), and answers Ada's name as it
        // answers a name of nothing.
        const opened = await call(eve.client, "scene_open", { session: adas });
        const nothing = await call(eve.client, "scene_open", {
          session: "20991231-000000-deadbeef",
        });
        assert.equal(opened.isError, true, opened.text);
        assert.equal(opened.text, nothing.text);
        assert.ok(!opened.text.includes(adas), opened.text);
        // Eve's viewer, signed in as Eve.
        await signInThroughStandin(eve.browser, `${MCP}/`, "eve@example.com");
        assert.notEqual(
          eve.browser.cookie(MCP, "__Host-vizmode-viewer"),
          undefined,
        );
        for (const path of [
          `/s/${adas}`,
          `/api/sessions/${adas}`,
          `/api/sessions/${adas}/assets/anything`,
        ]) {
          const r = await eve.browser.request(`${MCP}${path}`);
          assert.equal(r.status, 404, path);
          assert.doesNotMatch(await r.text(), /Two dots/);
        }
        await assert.rejects(viewer(s, eve.browser, adas), /no socket/);
        // Ada's own still opens, but only from her own origin's page.
        await viewPage(ada.browser, `/s/${adas}`);
        const v = await viewer(s, ada.browser, adas);
        v.socket.close();
        await assert.rejects(
          viewer(s, ada.browser, adas, "https://evil.example"),
          /no socket/,
        );
        await assert.rejects(viewer(s, ada.browser, adas, null), /no socket/);
        // And nothing of anyone's without signing in.
        const stranger = new Browser(s.fetch);
        const api = await stranger.request(`${MCP}/api/sessions/${adas}`);
        assert.equal(api.status, 401);
        const page = await stranger.request(`${MCP}/s/${adas}`);
        assert.equal(page.status, 302);
        assert.match(
          page.headers.get("location") ?? "",
          /^http:\/\/localhost:8788\/signin\?/,
        );
      } finally {
        await ada.client.close();
        await eve.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a viewer's sign-in code works once, and only for the browser that asked", async () => {
      const ada = new Browser(s.fetch);
      // To sign-in and back, stopping before the code is redeemed.
      const done = await signInThroughStandin(
        ada,
        `${MCP}/s/anything`,
        "ada@example.com",
        (to) => to.pathname === "/auth/callback",
      );
      assert.ok(done.stopped !== undefined);
      const back = done.stopped;
      assert.notEqual(back.searchParams.get("code"), null);
      const flow = back.searchParams.get("flow")!;
      // Another browser, without the flow's cookie, gets nothing.
      const mallory = new Browser(s.fetch);
      const stolen = await mallory.request(back);
      assert.equal(stolen.status, 400);
      // Nor with a verifier of its own making, and that spends the code.
      mallory.setCookie(MCP, `__Host-vizmode-viewer-signin-${flow}`, "guess");
      const guessed = await mallory.request(back);
      assert.equal(guessed.status, 400);
      assert.equal(mallory.cookie(MCP, "__Host-vizmode-viewer"), undefined);
      const used = await ada.request(back);
      assert.equal(used.status, 400, "the wrong guess spent the code");
      assert.equal(ada.cookie(MCP, "__Host-vizmode-viewer"), undefined);
      // A fresh one works, and lands where it was asked to.
      const again = await signInThroughStandin(
        ada,
        `${MCP}/s/anything`,
        "ada@example.com",
        (to) => to.pathname === "/s/anything",
      );
      assert.equal(again.stopped?.toString(), `${MCP}/s/anything`);
      assert.notEqual(ada.cookie(MCP, "__Host-vizmode-viewer"), undefined);
      // Sign-in returns only to VizMode's own pages.
      for (const to of ["https://evil.example/auth/callback", `${MCP}/s/x`]) {
        const r = await ada.request(
          `${AUTH}/signin?return_to=${encodeURIComponent(to)}&challenge=${"a".repeat(43)}`,
        );
        assert.equal(r.status, 400, to);
      }
    });

    void test("locally, where this Worker is the app, a browser's GET of the root is the viewer's", async () => {
      const browser = new Browser(s.fetch);
      for (const accept of [
        "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "*/*",
        null,
      ]) {
        const r = await browser.request(
          `${MCP}/`,
          accept === null ? {} : { headers: { accept } },
        );
        assert.equal(r.status, 302, String(accept));
        assert.match(
          r.headers.get("location") ?? "",
          /^http:\/\/localhost:8788\/signin\?/,
          "to sign in, as the viewer's root sends a stranger",
        );
        assert.equal(r.headers.get("www-authenticate"), null);
      }
      // Signed in, the root is the person's latest explainer.
      const { client, browser: signedIn } = await person(
        s,
        "root@example.com",
        true,
      );
      try {
        const id = sessionOf((await call(client, "scene_beat", BEAT)).text);
        await viewPage(signedIn, `/s/${id}`);
        const root = await signedIn.request(`${MCP}/`, {
          headers: { accept: "text/html" },
        });
        assert.equal(root.status, 302);
        assert.equal(root.headers.get("location"), `${MCP}/s/${id}`);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("the old /mcp sends a client to the root, where it signs in again and works", async () => {
      for (const method of ["POST", "GET", "DELETE"]) {
        const r = await s.fetch(new URL("/mcp", MCP), {
          method,
          redirect: "manual",
          ...(method === "POST"
            ? {
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  jsonrpc: "2.0",
                  id: 1,
                  method: "tools/list",
                }),
              }
            : {}),
        });
        assert.equal(r.status, 308, method);
        assert.equal(r.headers.get("location"), `${MCP}/`);
        assert.match(await r.text(), /moved to http:\/\/localhost:8787/);
      }
      // A client added with the old URL, as one may have been: the SDK
      // follows the redirect within the origin, meets the root's 401,
      // and signs in for the new resource.
      const browser = new Browser(s.fetch);
      const { client, provider } = await connectSignedIn(new URL("/mcp", MCP), {
        browser,
        email: "old@example.com",
        fetch: s.fetch,
        modern: true,
      });
      try {
        assert.equal(
          provider.authorizationUrl?.searchParams.get("resource"),
          MCP,
          "the new resource, as the root's metadata names it",
        );
        const got = await call(client, "scene_get");
        assert.match(got.text, /empty session: no beats yet/);
        // A token, at the root, by the methods a client may use there
        // and those it may not: refused as /mcp refused them.
        const token = provider.saved?.access_token;
        assert.ok(token !== undefined);
        for (const [method, accept] of [
          ["GET", "text/event-stream"],
          ["GET", "text/html"],
          ["DELETE", "application/json"],
        ] as const) {
          const r = await s.fetch(MCP_URL, {
            method,
            headers: { authorization: `Bearer ${token}`, accept },
          });
          assert.equal(r.status, 405, `${method} ${accept}`);
          assert.equal(r.headers.get("allow"), "POST");
        }
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("the web app reaches a person's stories through ViewerRpc, and no other Worker does", async () => {
      const { client, browser } = await person(s, "app@example.com", true);
      try {
        const id = sessionOf((await call(client, "scene_beat", BEAT)).text);
        // The person's id, as the app learns it from its own sign-in:
        // a viewer's session token begins with it.
        await viewPage(browser, `/s/${id}`);
        const token = browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
        const personId = token.split(".")[0]!;
        assert.match(personId, /^[0-9a-f]{32}$/);
        const nobody = "0".repeat(32);
        const rpc = async (
          method: string,
          person: string,
          story = id,
        ): Promise<unknown> =>
          (
            await s.site(`/rpc/${method}?person=${person}&story=${story}`)
          ).json();

        const list = (await rpc("explainers", personId)) as {
          explainers: { id: string; page: string; poster: string | null }[];
          next: string | null;
        };
        assert.equal(list.next, null, "one page holds them all");
        const mine = list.explainers.find((e) => e.id === id);
        assert.deepEqual(
          { page: mine?.page, poster: mine?.poster },
          { page: `/s/${id}`, poster: `/api/sessions/${id}/poster.png` },
        );
        assert.equal(await rpc("has", personId), true);
        assert.equal(await rpc("has", nobody), false, "not another's");
        assert.equal(await rpc("latest", personId), id);
        const state = (await rpc("viewerState", personId)) as {
          beats: { id: string }[];
        };
        assert.deepEqual(
          state.beats.map((b) => b.id),
          ["b1"],
        );
        assert.equal(await rpc("viewerState", nobody), null);

        // The viewer API, forwarded as it comes, for the person named.
        const as = (person: string) => ({
          headers: { "x-vizmode-person": person },
        });
        const api = await s.site(`/api/sessions/${id}`, as(personId));
        assert.equal(api.status, 200);
        assert.equal(
          ((await api.json()) as { title: string }).title,
          "Two dots",
        );
        assert.equal(
          (await s.site(`/api/sessions/${id}`, as(nobody))).status,
          404,
          "another's explainer is not found",
        );
        assert.equal((await s.site(`/api/sessions/${id}`)).status, 400);
        const poster = await s.site(
          `/api/sessions/${id}/poster.png`,
          as(personId),
        );
        assert.equal(poster.status, 200);
        assert.equal(poster.headers.get("content-type"), "image/png");
        await poster.body?.cancel();
        const page = await s.site(
          `/api/sessions/${id}/export.html`,
          as(personId),
        );
        assert.equal(page.status, 200);
        assert.match(await page.text(), /<html/i);
        const asset = await s.site(
          `/api/sessions/${id}/assets/${"a".repeat(64)}`,
          as(personId),
        );
        assert.equal(asset.status, 404, "a key the explainer does not hold");

        // The live socket opens only from a page on the app's origin.
        const live = async (origin: string) =>
          (await (
            await s.site(
              `/live?person=${personId}&story=${id}&origin=${encodeURIComponent(origin)}`,
            )
          ).json()) as { status: number; opened: boolean };
        assert.deepEqual(await live(MCP), { status: 101, opened: true });
        assert.deepEqual(await live("https://evil.example"), {
          status: 403,
          opened: false,
        });

        // A Worker whose binding does not say it is the app.
        const stranger = await s.site(`/stranger?person=${personId}`);
        assert.equal(stranger.status, 403);
        assert.match(await stranger.text(), /not a caller/);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a token for another resource is refused, as is one that is not a token", async () => {
      for (const token of ["not-a-token", "a:b:c"]) {
        const r = await s.fetch(MCP_URL, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        });
        assert.equal(r.status, 401, token);
        assert.match(r.headers.get("www-authenticate") ?? "", /invalid_token/);
      }
      // An authorization server that issues for another resource, whose
      // tokens this one must not take.
      const other = await stack({
        authVars: { VIZMODE_MCP_ORIGIN: "http://localhost:8789" },
      });
      try {
        const elsewhere: SignIn = {
          browser: new Browser(other.fetch),
          email: "ada@example.com",
          fetch: (input, init) => {
            const u = new URL(input);
            // The other resource's discovery, as its server would say.
            if (u.origin === "http://localhost:8789") {
              return Promise.resolve(
                u.pathname.startsWith("/.well-known/")
                  ? Response.json({
                      resource: "http://localhost:8789",
                      authorization_servers: [AUTH],
                      scopes_supported: ["explainers"],
                    })
                  : new Response(null, {
                      status: 401,
                      headers: {
                        "www-authenticate":
                          'Bearer resource_metadata="http://localhost:8789/.well-known/oauth-protected-resource"',
                      },
                    }),
              );
            }
            return other.fetch(input, init);
          },
        };
        const provider = new TestOAuthProvider(elsewhere);
        // Signs in, then fails to connect to a resource no one serves.
        await connectSignedIn(new URL("http://localhost:8789/"), {
          ...elsewhere,
          provider,
        }).catch(() => undefined);
        const token = provider.saved?.access_token;
        assert.ok(token !== undefined, "a token for the other resource");
        const r = await other.fetch(MCP_URL, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        });
        assert.equal(r.status, 401, "this resource refuses it");
      } finally {
        await other.server.close();
      }
    });

    void test("a draft's own components survive their story's eviction, and commit only with it", async () => {
      const { client } = await person(s, "ada@example.com", true);
      try {
        const id = sessionOf((await call(client, "scene_get")).text);
        const script = [
          { say: "Three rings." },
          {
            add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } },
          },
        ];
        const drafted = await call(client, "scene_beat", {
          session: id,
          library: { Ring: RING },
          script,
          draft: true,
        });
        assert.equal(drafted.isError, false, drafted.text);
        const draft = draftOf(drafted.text);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        // A beat that sends no library has no Ring: it is the draft's.
        const other = await call(client, "scene_beat", { session: id, script });
        assert.equal(other.isError, true, other.text);
        assert.ok(
          other.text.includes(
            `Ring is draft ${draft}'s own, and a draft's components commit only with it`,
          ),
          other.text,
        );
        // Committed, the draft brings it.
        const committed = await call(client, "scene_beat", {
          session: id,
          commit: draft,
        });
        assert.equal(committed.isError, false, committed.text);
        assert.match(committed.text, /committed b1/);
        const readout = await call(client, "scene_get", { session: id });
        assert.match(readout.text, /library v1: Ring/);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a component's one current source, hosted: a draft's edits go to the current source, a refused beat keeps nothing, and the draft's fix holds from its beat on", async () => {
      const { client } = await person(s, "ada@example.com", true);
      const r = (radius: string) => ({
        Ring: { edits: [{ old: "circle(0.3", new: `circle(${radius}` }] },
      });
      try {
        const id = sessionOf((await call(client, "scene_get")).text);
        const rings = {
          add: { id: "r", use: "Ring", props: { names: ["x", "y"] } },
        };
        const b1 = await call(client, "scene_beat", {
          session: id,
          library: { Ring: RING },
          script: [{ say: "Two rings." }, rings],
        });
        assert.equal(b1.isError, false, b1.text);
        // b2 commits a copy of its own.
        const b2 = await call(client, "scene_beat", {
          session: id,
          library: r("0.4"),
          script: [{ say: "Larger." }],
        });
        assert.equal(b2.isError, false, b2.text);
        // A draft in place of b1: its edits go to the current source,
        // b2's.
        const drafted = await call(client, "scene_beat", {
          session: id,
          replace: "b1",
          library: {
            Ring: { edits: [{ old: "circle(0.4", new: "circle(0.5" }] },
          },
          script: [{ say: "Two rings." }, rings],
          draft: true,
        });
        assert.equal(drafted.isError, false, drafted.text);
        const draft = draftOf(drafted.text);
        // Refused, with a null for Ring: nothing changes, the draft's
        // Ring least of all.
        const refusedBeat = await call(client, "scene_beat", {
          session: id,
          replace: "b1",
          edits: [{ old: '"use":"Ring"', new: '"use":"Rign"' }],
          library: { Ring: null },
        });
        assert.equal(refusedBeat.isError, true);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        // The story's Ring is b2's still: the draft's is its own.
        const shown = await call(client, "scene_library", {
          session: id,
          name: "Ring",
        });
        assert.match(shown.text, /circle\(0\.4/);
        // Its commit puts it in place of b1, from b1 on: b2's copy
        // gives way.
        const fixed = await call(client, "scene_beat", {
          session: id,
          commit: draft,
        });
        assert.equal(fixed.isError, false, fixed.text);
        assert.ok(
          fixed.text.includes(
            `It is draft ${draft}, which begins "Two rings."`,
          ),
          fixed.text,
        );
        assert.match(
          fixed.text,
          /note: Ring: b2 had a copy of Ring of its own, older than this one; from b1 on every beat draws this Ring/,
        );
        assert.doesNotMatch(fixed.text, /\nversions:/);
        const now = await call(client, "scene_library", {
          session: id,
          name: "Ring",
        });
        assert.match(now.text, /circle\(0\.5/);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a draft commits after its story's eviction, once, with lean readouts after the first", async () => {
      const { client } = await person(s, "ada@example.com", true);
      try {
        const id = sessionOf((await call(client, "scene_get")).text);
        const rings = {
          library: { Ring: RING },
          script: [
            { say: "Three rings." },
            {
              add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } },
            },
          ],
        };
        const drafted = await call(client, "scene_beat", {
          session: id,
          ...rings,
          draft: true,
        });
        assert.equal(drafted.isError, false, drafted.text);
        const draft = draftOf(drafted.text);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        // The story kept the draft in storage, by its id: the beat is
        // not sent again.
        const committed = await call(client, "scene_beat", {
          session: id,
          commit: draft,
        });
        assert.equal(committed.isError, false, committed.text);
        assert.ok(
          committed.text
            .replace(/ at \d\d:\d\d:\d\d\./, ".")
            .includes(
              `committed b1. It is draft ${draft}, which begins "Three rings.".`,
            ),
          committed.text,
        );
        // The first beat's readout names every standard component, from
        // the engine's isolate.
        assert.match(committed.text, /· standard: Text, Math, Line, /);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        const again = await call(client, "scene_beat", {
          session: id,
          commit: draft,
        });
        assert.equal(again.isError, true);
        assert.ok(
          again.text.includes(
            `error: commit: draft ${draft} is committed already, as b1; to change b1, send {"replace": "b1", "edits": [...]}, with "draft": true to see the change first`,
          ),
          again.text,
        );
        const next = await call(client, "scene_beat", {
          session: id,
          script: [{ say: "And again." }],
        });
        assert.equal(next.isError, false, next.text);
        assert.match(
          next.text,
          /· standard: \d+ components, as listed before \(scene_library lists them\)/,
        );
        // A later beat's readout, from the isolate, lists what changed
        // against the story's end before it, here nothing (#179).
        assert.match(
          next.text,
          /^unchanged: 1 node; scene_get shows the whole$/m,
        );
        assert.doesNotMatch(next.text, /^ {2}r +Ring /m);
        assert.match(
          (await call(client, "scene_get", { session: id })).text,
          /^ {2}r +Ring /m,
        );
        // An unknown component lists them all, from the story's own
        // library (the object has none of its own).
        const unknown = await call(client, "scene_beat", {
          session: id,
          script: [{ say: "x" }, { add: { id: "q", use: "Rnig" } }],
        });
        assert.equal(unknown.isError, true);
        assert.match(unknown.text, /^standard: Text, Math, Line, /m);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a draft reads back and is discarded as on a local server, and stays discarded after its story's eviction (#220)", async () => {
      const { client } = await person(s, "ada@example.com", true);
      try {
        const id = sessionOf((await call(client, "scene_get")).text);
        const drafted = await call(client, "scene_beat", {
          session: id,
          library: { Ring: RING },
          script: [
            { say: "Three rings." },
            {
              add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } },
            },
          ],
          draft: true,
        });
        assert.equal(drafted.isError, false, drafted.text);
        const draft = draftOf(drafted.text);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        // Read back from storage: the beat as its edits see it, then its
        // own component, which nothing else reads.
        const read = await call(client, "scene_get", {
          session: id,
          beat: draft,
        });
        assert.equal(read.isError, false, read.text);
        assert.ok(
          read.text.startsWith(
            `draft ${draft} ("Three rings.", as the first beat) as stored, one step per line`,
          ),
          read.text,
        );
        assert.ok(
          read.text.includes('\n  {"say":"Three rings."},\n'),
          read.text,
        );
        assert.ok(read.text.includes(`\n\nRing:\n${RING}`), read.text);
        const gone = await call(client, "scene_beat", {
          session: id,
          discard: draft,
        });
        assert.equal(gone.isError, false, gone.text);
        assert.ok(
          gone.text.startsWith(
            `ok: discarded draft ${draft} ("Three rings.", as the first beat).`,
          ),
          gone.text,
        );
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        assert.doesNotMatch(
          (await call(client, "scene_get", { session: id })).text,
          /\ndrafts \(the user sees none\)/,
        );
        const commit = await call(client, "scene_beat", {
          session: id,
          commit: draft,
        });
        assert.equal(commit.isError, true);
        assert.ok(
          commit.text.includes(
            `error: commit: this story has no draft "${draft}": a story keeps its latest 8 drafts, so an older one is gone, as is one discarded`,
          ),
          commit.text,
        );
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a change set, hosted: beats inserted, moved and removed as one, by name, and undone after the object's eviction, what they displaced kept in storage", async () => {
      const { client } = await person(s, "ada@example.com", true);
      try {
        const id = sessionOf((await call(client, "scene_get")).text);
        const dot = (name: string, x: number) => ({
          add: { id: name, use: "Dot", props: { at: [x, 0] } },
        });
        for (const [beat, x] of [
          ["one", -2],
          ["two", 0],
          ["three", 2],
        ] as const) {
          const r = await call(client, "scene_beat", {
            session: id,
            id: beat,
            script: [{ say: `Dot ${beat}.` }, dot(beat, x)],
          });
          assert.equal(r.isError, false, r.text);
        }
        const set = await call(client, "scene_beat", {
          session: id,
          beats: [
            {
              id: "intro",
              before: "one",
              script: [{ say: "Three dots, in a row." }],
            },
            { move: "three", before: "two" },
          ],
        });
        assert.equal(set.isError, false, set.text);
        assert.match(
          set.text,
          /^ok: inserted intro before one; moved three before two, as one change at \d\d:\d\d:\d\d\. beats: intro, one, three, two\./,
        );
        assert.match(
          set.text,
          /\nseam \(start\)→intro: "Three dots, in a row\."/,
        );
        const removed = await call(client, "scene_beat", {
          session: id,
          remove: "intro",
        });
        assert.equal(removed.isError, false, removed.text);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        // The changes outlived the object: undo takes back the removal,
        // then the set, bringing back what each displaced.
        const one = await call(client, "scene_beat", {
          session: id,
          undo: true,
        });
        assert.equal(one.isError, false, one.text);
        assert.match(
          one.text,
          /beats: intro, one, three, two\. 4 more change sets can be undone/,
        );
        const two = await call(client, "scene_beat", {
          session: id,
          undo: true,
        });
        assert.equal(two.isError, false, two.text);
        assert.match(
          two.text,
          /beats: one, two, three\. 3 more change sets can be undone/,
        );
        // Story fields alone re-commit no beat.
        const named = await call(client, "scene_beat", {
          session: id,
          story: { title: "Three dots" },
        });
        assert.equal(named.isError, false, named.text);
        assert.match(
          named.text,
          /^ok: set the story's fields, as one change\. beats: one, two, three\./,
        );
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("calls sent together reach the story's object at once, and a commit commits exactly the draft it names (#185)", async () => {
      const { client } = await person(s, "ada@example.com", true);
      try {
        const id = sessionOf((await call(client, "scene_get")).text);
        const beat = (say: string, x: number) => ({
          session: id,
          script: [
            { say },
            { add: { id: `d${x}`, use: "Dot", props: { at: [x, 0] } } },
          ],
          draft: true,
        });
        const december = draftOf(
          (await call(client, "scene_beat", beat("In December.", -1))).text,
        );
        // One batch: the next beat's draft, and December's commit. The
        // object runs them in the order they arrive, and the draft may
        // even answer before the commit arrives, as it did on CI.
        // Whatever the order, the commit commits December, and the
        // day-length beat stays a draft.
        const [next, sent] = await Promise.all([
          call(client, "scene_beat", beat("Day length.", 1)),
          call(client, "scene_beat", { session: id, commit: december }),
        ]);
        assert.equal(next.isError, false, next.text);
        const day = draftOf(next.text);
        assert.notEqual(day, december);
        assert.equal(sent.isError, false, sent.text);
        assert.ok(
          sent.text
            .replace(/ at \d\d:\d\d:\d\d\./, ".")
            .includes(
              `committed b1. It is draft ${december}, which begins "In December."`,
            ),
          sent.text,
        );
        const b1 = await call(client, "scene_get", { session: id, beat: "b1" });
        assert.match(b1.text, /"say":"In December\."/);
        const readout = (await call(client, "scene_get", { session: id })).text;
        assert.match(readout, /after b1 \(1 beat\)/);
        assert.ok(
          readout.includes(
            `drafts (the user sees none): ${day} ("Day length.", `,
          ),
          readout,
        );
        // Two drafts answered, then a commit takes the one it names, the
        // later one.
        const march = draftOf(
          (await call(client, "scene_beat", beat("In March.", 2))).text,
        );
        const april = draftOf(
          (await call(client, "scene_beat", beat("In April.", 3))).text,
        );
        const second = await call(client, "scene_beat", {
          session: id,
          commit: april,
        });
        assert.equal(second.isError, false, second.text);
        assert.ok(
          second.text
            .replace(/ at \d\d:\d\d:\d\d\./, ".")
            .includes(
              `committed b2. It is draft ${april}, which begins "In April."`,
            ),
          second.text,
        );
        const after = (await call(client, "scene_get", { session: id })).text;
        assert.match(after, /after b2 \(2 beats\)/);
        assert.ok(after.includes(`${march} ("In March.", after b1`), after);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a story with its own components is the same after its object is evicted", async () => {
      const { client } = await person(s, "ada@example.com");
      try {
        const committed = await call(client, "scene_beat", {
          library: { Ring: RING },
          script: [
            { say: "Three rings, one by one." },
            {
              add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } },
              at: ["Three", "rings", "one"],
            },
          ],
        });
        assert.equal(committed.isError, false, committed.text);
        const id = sessionOf(committed.text);
        const before = await call(client, "scene_film", { frames: 4 });
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        const readout = await call(client, "scene_get");
        assert.match(readout.text, /library v1: Ring/);
        assert.match(readout.text, /^ {2}r +Ring/m);
        const after = await call(client, "scene_film", { frames: 4 });
        assert.equal(after.text, before.text, "the same film, timed the same");
        assert.deepEqual(pngOf(after.content), pngOf(before.content));
        const ownLibrary = await call(client, "scene_library", {
          name: "Ring",
        });
        assert.match(ownLibrary.text, /arrivals/);
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a story's confidence and its sources card outlast its object's eviction", async () => {
      const { client } = await person(s, "ada@example.com");
      try {
        const committed = await call(client, "scene_beat", {
          story: {
            sources: {
              guide: { title: "A field guide", url: "https://example.org/g" },
            },
            confidence: "verified",
            sourcesCard: true,
          },
          script: [{ say: "A claim.", cite: "guide" }],
        });
        assert.equal(committed.isError, false, committed.text);
        const id = sessionOf(committed.text);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        const next = await call(client, "scene_beat", {
          script: [
            { say: "Another." },
            {
              add: {
                id: "n",
                use: "Text",
                props: { text: "n" },
                cite: "guide",
              },
            },
          ],
        });
        assert.equal(next.isError, false, next.text);
        assert.match(next.text, /^ {2}n +Text .*cites guide, verified/m);
        // The commit lists what changed, and counts the source as
        // unchanged (#179); scene_get gives the sources line whole.
        assert.match(next.text, /^unchanged: 1 source; /m);
        assert.match(
          (await call(client, "scene_get", { session: id })).text,
          /a citation that says nothing is verified · the story closes on a card of them/,
        );
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a hibernated story wakes to a viewer's event, which Claude then reads", async () => {
      const { client, browser } = await person(s, "ada@example.com");
      try {
        const id = sessionOf((await call(client, "scene_beat", BEAT)).text);
        await viewPage(browser, `/s/${id}`);
        const v = await viewer(s, browser, id);
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "hibernate",
        });
        v.socket.send(
          JSON.stringify({
            kind: "click",
            beat: "b1",
            node: "a",
            at: new Date().toISOString(),
          }),
        );
        let readout = "";
        for (let i = 0; i < 40 && !/clicked a/.test(readout); i++) {
          await new Promise((r) => setTimeout(r, 50));
          readout = (await call(client, "scene_get")).text;
        }
        assert.match(
          readout,
          /the viewer, since you last looked:\n {2}clicked a/,
        );
        v.socket.close();
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);

void suite(
  "the network guard",
  { skip: !built && "run pnpm build first" },
  () => {
    void test("refuses speech when a key is set, and says so in the log", async () => {
      const s = await stack({ mcpVars: { VIZMODE_TTS: "" } });
      try {
        await s.server.update((o) => ({
          workers: o.workers.map((w) =>
            "configPath" in w && w.configPath === mcpConfig
              ? { ...w, secrets: { ELEVENLABS_API_KEY: "not-a-key" } }
              : w,
          ),
        }));
        const { client } = await person(s, "ada@example.com");
        try {
          await call(client, "scene_beat", BEAT);
          await until(() => refused(s.server).length > 0, "the guard's line");
        } finally {
          await client.close();
        }
      } finally {
        await s.server.close();
      }
    });
  },
);

void suite(
  "vizmode-mcp in production's shape: the viewer on the web app",
  { skip: !built && "run pnpm build first" },
  () => {
    const APP = "http://localhost:8790";
    let s: Stack;

    before(async () => {
      s = await stack({ mcpVars: { VIZMODE_APP_ORIGIN: APP } });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("a browser's GET of the root goes to the app's page about MCP, and MCP's own requests never do", async () => {
      for (const [method, accept] of [
        ["GET", "text/html,application/xhtml+xml,*/*;q=0.8"],
        ["GET", "*/*"],
        ["GET", null],
        ["HEAD", "text/html"],
      ] as const) {
        const r = await s.fetch(MCP_URL, {
          method,
          redirect: "manual",
          ...(accept === null ? {} : { headers: { accept } }),
        });
        assert.equal(r.status, 302, `${method} ${accept}`);
        assert.equal(r.headers.get("location"), `${APP}/mcp`);
      }
      const rpc = JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
      });
      for (const [what, init] of [
        [
          "a POST",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              accept: "application/json, text/event-stream",
            },
            body: rpc,
          },
        ],
        [
          "a GET for the event stream",
          { headers: { accept: "text/event-stream" } },
        ],
        ["a GET with a token", { headers: { authorization: "Bearer x" } }],
        [
          "a GET naming its protocol",
          { headers: { "mcp-protocol-version": "2025-11-25" } },
        ],
        ["a DELETE", { method: "DELETE" }],
      ] as const) {
        const r = await s.fetch(MCP_URL, { redirect: "manual", ...init });
        assert.equal(r.status, 401, what);
        assert.match(r.headers.get("www-authenticate") ?? "", /^Bearer /, what);
      }
      const preflight = await s.fetch(MCP_URL, {
        method: "OPTIONS",
        redirect: "manual",
        headers: { origin: MCP, "access-control-request-method": "POST" },
      });
      assert.equal(preflight.status, 204, "a preflight is MCP's");
      // The old endpoint still goes to the root, for a client.
      const old = await s.fetch(new URL("/mcp", MCP), {
        method: "POST",
        redirect: "manual",
        body: rpc,
      });
      assert.equal(old.status, 308);
      assert.equal(old.headers.get("location"), `${MCP}/`);
      assert.deepEqual(refused(s.server), []);
    });

    void test("the viewer's old paths go to the same path on the app", async () => {
      for (const path of [
        "/s/abc?beat=b2",
        "/s/abc/",
        "/api/explainers",
        "/api/sessions/abc",
        "/api/sessions/abc/export.html",
        "/api/sessions/abc/poster.png",
        "/auth/callback?code=x&flow=y&to=%2Fs%2Fabc",
      ]) {
        const r = await s.fetch(new URL(path, MCP), { redirect: "manual" });
        assert.equal(r.status, 308, path);
        assert.equal(r.headers.get("location"), `${APP}${path}`, path);
      }
      const signout = await s.fetch(new URL("/auth/signout", MCP), {
        method: "POST",
        redirect: "manual",
      });
      assert.equal(signout.status, 308);
      assert.deepEqual(refused(s.server), []);
    });

    void test("readouts link to the story and its export on the app", async () => {
      const { client } = await person(s, "links@example.com", true);
      try {
        const committed = await call(client, "scene_beat", BEAT);
        assert.equal(committed.isError, false, committed.text);
        const id = sessionOf(committed.text);
        assert.equal(beatMeta(committed).viewer, `${APP}/s/${id}?beat=b1`);
        assert.doesNotMatch(committed.text, /localhost:8787\/s\//);
        const exported = await call(client, "scene_export", {
          session: id,
          format: "html",
        });
        assert.equal(exported.isError, false, exported.text);
        assert.ok(
          exported.text.includes(`${APP}/api/sessions/${id}/export.html`),
          exported.text,
        );
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("the in-chat view names the app as its site, where Share takes a story", async () => {
      const { client } = await person(s, "site@example.com", true, "claude-ai");
      try {
        const resource = await client.readResource({ uri: APP_URI });
        const html = (resource.contents[0] as { text: string }).text;
        const named = new RegExp(
          `<meta name="${SITE_META}" content="([^"]*)">`,
        ).exec(html)?.[1];
        // Read as the view reads it.
        assert.equal(siteOf(named), APP);
        assert.equal(
          shareLink(siteOf(named)!, "s-abc"),
          `${APP}/mine/s-abc?share`,
        );
      } finally {
        await client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
