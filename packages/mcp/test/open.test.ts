/**
 * scene_open on the hosted service, in workerd behind vizmode-auth:
 * one of the person's own stories, private or not, opens from any
 * conversation of theirs by its session name, by any link to it, or by
 * words from its title. Words naming several open none and list them;
 * naming none, list the latest. Another person's private story is
 * answered exactly as a name or link of nothing, byte for byte, and
 * their shared one is pointed at scene_new's `from`.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { MyStory } from "@vizmode/site/contract";
import { rowsOf } from "./narration.ts";
import { connectSignedIn } from "./oauth-client.ts";
import type { Stack } from "./stack.ts";
import {
  MCP,
  MCP_URL,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  viewPage,
} from "./stack.ts";

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

/** A first beat that names its story. */
const named = (title: string) => ({
  story: { title },
  script: [{ say: `${title}.` }, { add: { id: "a", use: "Dot", props: {} } }],
});

/** A name of the shape stories have, and a page id, that name nothing. */
const NO_STORY = "20991231-000000-deadbeef";
const NO_PAGE = "AAAAAAAAAAAAAAAAAAAAAA";

void suite(
  "scene_open finds the person's own stories from any conversation",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;
    let bob: Person;
    const ids: Record<string, string> = {};
    const pages: Record<string, string> = {};

    /** A story service call, as the site makes it. */
    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return (await r.json()) as T;
    };
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email);
      const first = (await call(p.client, "scene_get")).text;
      await viewPage(p.browser, `/s/${sessionOf(first)}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      const id = token.split(".")[0]!;
      assert.match(id, /^[0-9a-f]{32}$/);
      return { ...p, id };
    };
    /** Makes a story in the person's conversation, then leaves it. */
    const make = async (p: Person, title: string) => {
      const r = await call(p.client, "scene_beat", named(title));
      assert.equal(r.isError, false, r.text);
      ids[title] = sessionOf(r.text);
      await call(p.client, "scene_new");
    };
    /** Waits until the person's studio lists each story by its title. */
    const listed = async (p: Person, titles: readonly string[]) => {
      for (let i = 0; i < 400; i++) {
        const rows = await rowsOf(
          s,
          "StudioDomain",
          p.id,
          "SELECT title FROM Explainer WHERE listedAt IS NOT NULL",
        );
        const have = new Set(rows.map((r) => r["title"]));
        if (titles.every((t) => have.has(t))) {
          return;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.fail(`never listed: ${titles.join(", ")}`);
    };

    before(async () => {
      s = await stack();
      ada = await signedIn("ada-opens@example.com");
      bob = await signedIn("bob-opens@example.com");
      const adas = [
        "How a clock keeps time",
        "Gears in a clock",
        "Café économie",
      ];
      for (const title of adas) {
        await make(ada, title);
      }
      await make(bob, "Bob's volcano");
      await listed(ada, adas);
      await listed(bob, ["Bob's volcano"]);
      for (const title of adas) {
        pages[title] = (
          await stories<MyStory>("myStory", ada.id, ids[title])
        ).page;
      }
    });

    after(async () => {
      await ada?.client.close();
      await bob?.client.close();
      await s?.server.close();
    });

    /** Ada's second conversation, as another chat signed in to the same account. */
    const another = async () =>
      (
        await connectSignedIn(MCP_URL, {
          browser: ada.browser,
          email: "ada-opens@example.com",
          fetch: s.fetch,
        })
      ).client;

    void test("a private story opens from another conversation by its name, every link to it, and its title's words", async () => {
      const two = await another();
      try {
        const onNow = async () =>
          sessionOf((await call(two, "scene_get")).text);
        const fresh = await onNow();
        for (const title of Object.keys(ids).filter(
          (t) => t !== "Bob's volcano",
        )) {
          const id = ids[title]!;
          const page = pages[title]!;
          for (const asked of [
            id,
            `${MCP}/s/${id}`,
            `${MCP}/s/${id}?beat=b1`,
            `${MCP}/mine/${id}`,
            `${MCP}/mine/${id}?share`,
            `${MCP}/api/sessions/${id}/export.html`,
            `${MCP}/story/${page}`,
            `${MCP}/story/${page}?from=chat#top`,
            `${MCP}/story/${page}/poster.png`,
            `${MCP}/shared/${page}`,
            `${MCP}/embed/${page}`,
            `localhost:8787/story/${page}`,
          ]) {
            const r = await call(two, "scene_open", { session: asked });
            assert.equal(r.isError, false, `${asked}: ${r.text}`);
            assert.match(r.text, /^reopened: 1 turns of "/, asked);
            assert.equal(await onNow(), id, asked);
          }
        }
        for (const [words, title] of [
          ["cafe economie", "Café économie"],
          ["GEARS", "Gears in a clock"],
          ["how does a clock keep time", "How a clock keeps time"],
        ] as const) {
          const r = await call(two, "scene_open", { session: words });
          assert.equal(r.isError, false, `${words}: ${r.text}`);
          assert.equal(await onNow(), ids[title], words);
        }
        assert.notEqual(fresh, ids["Café économie"]);
      } finally {
        await two.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("words that fit several open none and list them; words that fit none list the latest", async () => {
      const two = await another();
      try {
        const onNow = async () =>
          sessionOf((await call(two, "scene_get")).text);
        const was = await onNow();
        const several = await call(two, "scene_open", { session: "clock" });
        assert.equal(several.isError, true);
        assert.match(
          several.text,
          /^session: 2 of the user's stories match, so none was opened/,
        );
        const gears = several.text.indexOf(
          `session ${ids["Gears in a clock"]}`,
        );
        const time = several.text.indexOf(
          `session ${ids["How a clock keeps time"]}`,
        );
        assert.ok(gears > 0 && time > gears, several.text);
        assert.match(several.text, /- "Gears in a clock" · changed /);
        assert.equal(await onNow(), was, "nothing opened");

        const none = await call(two, "scene_open", { session: "volcano" });
        assert.equal(none.isError, true);
        assert.match(
          none.text,
          /^session: none of the user's stories matches that\. Their latest:/,
        );
        assert.match(none.text, /scene_series/);
        assert.doesNotMatch(none.text, /volcano/i, "Bob's story is Bob's");
        assert.ok(none.text.includes(`session ${ids["Café économie"]}`));
        assert.doesNotMatch(none.text, /this conversation's/);
        assert.equal(await onNow(), was, "nothing opened");
      } finally {
        await two.close();
      }
    });

    void test("another person's private story is answered exactly as nothing, by name, link or title", async () => {
      const id = ids["How a clock keeps time"]!;
      const page = pages["How a clock keeps time"]!;
      const asked = async (session: string) => {
        const r = await call(bob.client, "scene_open", { session });
        assert.equal(r.isError, true, `${session}: ${r.text}`);
        return r.text;
      };
      const nothing = await asked(NO_STORY);
      assert.match(
        nothing,
        /^session: none of the user's stories matches that/,
      );
      assert.ok(nothing.includes(`session ${ids["Bob's volcano"]}`));
      for (const missing of [
        `${MCP}/s/${NO_STORY}`,
        `${MCP}/story/${NO_PAGE}`,
        `${MCP}/shared/${NO_PAGE}`,
        "a clock that keeps time",
      ]) {
        assert.equal(await asked(missing), nothing, missing);
      }
      for (const hers of [
        id,
        `${MCP}/s/${id}`,
        `${MCP}/mine/${id}`,
        `${MCP}/api/sessions/${id}/export.html`,
        `${MCP}/story/${page}`,
        `${MCP}/story/${page}?x=1#y`,
        `${MCP}/shared/${page}`,
        `${MCP}/embed/${page}`,
        "How a clock keeps time",
        "Café économie",
      ]) {
        assert.equal(await asked(hers), nothing, hers);
      }
      // Bob's conversation stays on what it was on.
      const mine = await call(bob.client, "scene_get");
      assert.doesNotMatch(mine.text, /clock|Café/);
      assert.deepEqual(refused(s.server), []);
    });

    void test("another person's shared story is pointed at scene_new's copy, and stays theirs", async () => {
      const title = "Gears in a clock";
      const shared = (
        await stories<{ ok: boolean }>("share", ada.id, ids[title])
      ).ok;
      assert.equal(shared, true);
      const r = await call(bob.client, "scene_open", {
        session: `${MCP}/story/${pages[title]}`,
      });
      assert.equal(r.isError, true);
      assert.match(r.text, /another person shared/);
      assert.match(r.text, /scene_new with "from": the link makes a copy/);
      assert.doesNotMatch(r.text, new RegExp(ids[title]!));
      // Its name alone is still the owner's to open.
      const byName = await call(bob.client, "scene_open", {
        session: ids[title]!,
      });
      assert.match(byName.text, /^session: none of the user's stories matches/);
      // The copy it points to is made.
      const copy = await call(bob.client, "scene_new", {
        from: `${MCP}/story/${pages[title]}`,
      });
      assert.equal(copy.isError, false, copy.text);
      assert.match(copy.text, /copied from/);
      assert.deepEqual(refused(s.server), []);
    });
  },
);
