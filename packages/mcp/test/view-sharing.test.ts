/**
 * Sharing from the in-chat view (share-tools.ts), in workerd: the
 * view's three tools are the app's alone, never the model's, and each
 * decides on the service, as the conversation's person and the story's
 * owner, what the view may see and change. What they change is what
 * the site then shows anyone.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { isToolVisibilityAppOnly } from "@modelcontextprotocol/ext-apps/app-bridge";
import type { StoryView } from "@vizmode/site/contract";
import { rowsOf } from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  BEAT,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
} from "./stack.ts";

/** The site's origin, as wrangler.jsonc names it for development. */
const SITE = "http://localhost:8787";

const TOOLS = [
  "scene_view_sharing",
  "scene_view_set_sharing",
  "scene_view_embed",
  "scene_view_site_link",
] as const;

void suite(
  "sharing from the in-chat view",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    /** A story service call, as the site makes it. */
    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return (await r.json()) as T;
    };
    /** Someone signed in to Claude, which shows views, with a story of one beat. */
    const withStory = async (email: string) => {
      const p = await person(s, email, true, "claude-ai");
      const committed = await call(p.client, "scene_beat", BEAT);
      assert.equal(committed.isError, false, committed.text);
      return { ...p, id: sessionOf(committed.text) };
    };

    before(async () => {
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("the tools are the app's: listed with visibility app alone, so a host shows them to the view and never to the model", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      try {
        const { tools } = await ada.client.listTools();
        for (const name of TOOLS) {
          const tool = tools.find((t) => t.name === name);
          assert.ok(tool !== undefined, `${name} is listed`);
          assert.deepEqual(
            (tool._meta as { ui?: { visibility?: unknown } } | undefined)?.ui
              ?.visibility,
            ["app"],
            name,
          );
        }
        // The model's tools, as a host filters the list with ext-apps'
        // own test: none of the view's.
        const model = tools.filter((t) => !isToolVisibilityAppOnly(t));
        for (const name of TOOLS) {
          assert.ok(!model.some((t) => t.name === name), name);
        }
        assert.ok(model.some((t) => t.name === "scene_beat"));
        assert.deepEqual(
          model.filter((t) => t.name.startsWith("scene_view_")),
          [],
        );
      } finally {
        await ada.client.close();
      }
      // A client that shows no views, as Claude Code, is not given them
      // at all: it would list them to the model as ordinary tools.
      const code = await person(s, "ada@example.com", true, "claude-code");
      try {
        const { tools } = await code.client.listTools();
        for (const name of TOOLS) {
          assert.ok(!tools.some((t) => t.name === name), name);
        }
      } finally {
        await code.client.close();
      }
    });

    void test("the owner reads, shares, embeds and unshares; the site shows anyone exactly that", async () => {
      const bo = await withStory("bo@example.com");
      try {
        const read = await call(bo.client, "scene_view_sharing", {
          session: bo.id,
        });
        assert.equal(read.isError, false, read.text);
        const url = read.structured?.["url"] as string;
        assert.match(url, new RegExp(`^${SITE}/story/[\\w-]{22}$`));
        assert.deepEqual(read.structured, {
          url,
          shared: false,
          published: false,
          account: "personal",
        });
        const page = url.split("/").pop()!;
        // A personal account's "Open on vizmode.ai" is the story's own
        // address, with its Share sheet open: no sign-in link.
        const open = await call(bo.client, "scene_view_site_link", {
          session: bo.id,
        });
        assert.equal(open.isError, false, open.text);
        assert.deepEqual(open.structured, {
          url: `${SITE}/mine/${bo.id}?share`,
        });
        // Asked from a view that makes no narration, it opens on the
        // page's Narrate choice instead.
        const narrate = await call(bo.client, "scene_view_site_link", {
          session: bo.id,
          then: "narrate",
        });
        assert.equal(narrate.isError, false, narrate.text);
        assert.deepEqual(narrate.structured, {
          url: `${SITE}/mine/${bo.id}?narrate`,
        });
        // The same page the site's own list gives the story.
        const mine = await stories<{ page: string }>(
          "myStory",
          await personOf(bo.id),
          bo.id,
        );
        assert.equal(mine.page, page);
        assert.equal(await stories("story", page, null), null);

        // Private, nothing embeds it.
        const early = await call(bo.client, "scene_view_embed", {
          session: bo.id,
        });
        assert.equal(early.isError, true);
        assert.match(early.text, /Turn on link sharing to get the code/);

        const on = await call(bo.client, "scene_view_set_sharing", {
          session: bo.id,
          shared: true,
        });
        assert.equal(on.isError, false, on.text);
        assert.deepEqual(on.structured, {
          url,
          shared: true,
          published: false,
          account: "personal",
        });
        const seen = await stories<StoryView>("story", page, null);
        assert.equal(seen?.access, "shared");

        const embed = await call(bo.client, "scene_view_embed", {
          session: bo.id,
        });
        assert.equal(embed.isError, false, embed.text);
        const code = embed.structured?.["code"] as string;
        assert.ok(
          code.startsWith(`<iframe src="${SITE}/embed/${page}" `),
          code,
        );
        assert.match(code, /title="[^"]+"/);

        // Again, the same link: sharing is a switch on one address.
        const again = await call(bo.client, "scene_view_set_sharing", {
          session: bo.id,
          shared: true,
        });
        assert.equal(again.structured?.["url"], url);

        const off = await call(bo.client, "scene_view_set_sharing", {
          session: bo.id,
          shared: false,
        });
        assert.deepEqual(off.structured, {
          url,
          shared: false,
          published: false,
          account: "personal",
        });
        assert.equal(await stories("story", page, null), null);
        assert.equal(
          (await call(bo.client, "scene_view_embed", { session: bo.id }))
            .isError,
          true,
        );
      } finally {
        await bo.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("another person naming the story is refused by every tool, and the story stays as it was", async () => {
      const cy = await withStory("cy@example.com");
      const eve = await withStory("eve@example.com");
      try {
        const read = await call(cy.client, "scene_view_sharing", {
          session: cy.id,
        });
        const page = String(read.structured?.["url"]).split("/").pop()!;
        for (const [name, args] of [
          ["scene_view_sharing", {}],
          ["scene_view_set_sharing", { shared: true }],
          ["scene_view_embed", {}],
          ["scene_view_site_link", {}],
        ] as const) {
          const r = await call(eve.client, name, { session: cy.id, ...args });
          assert.equal(r.isError, true, name);
          assert.doesNotMatch(r.text, new RegExp(page), name);
          assert.equal(r.structured, undefined, name);
        }
        assert.equal(await stories("story", page, null), null);
        // Nor does a name that is not a story's reach anything.
        for (const session of ["../x", "", "x".repeat(65)]) {
          const r = await call(eve.client, "scene_view_sharing", { session });
          assert.equal(r.isError, true, session);
        }
      } finally {
        await cy.client.close();
        await eve.client.close();
      }
    });

    void test("a story with nothing in it can't be shared", async () => {
      const di = await person(s, "di@example.com", true, "claude-ai");
      try {
        const id = sessionOf((await call(di.client, "scene_get")).text);
        const r = await call(di.client, "scene_view_set_sharing", {
          session: id,
          shared: true,
        });
        assert.equal(r.isError, true);
        assert.match(r.text, /nothing in it yet/);
        const read = await call(di.client, "scene_view_sharing", {
          session: id,
        });
        assert.equal(read.structured?.["shared"], false);
      } finally {
        await di.client.close();
      }
    });

    /** The person whose story this is, as the site knows them. */
    async function personOf(storyId: string): Promise<string> {
      const [row] = await rowsOf(
        s,
        "StoryDomain",
        storyId,
        "SELECT studioId FROM Story",
      );
      return String(row!["studioId"]);
    }
  },
);
