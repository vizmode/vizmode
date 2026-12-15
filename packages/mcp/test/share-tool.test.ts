/**
 * scene_share, in workerd: the model's sharing by link, which does what
 * the view's Share popover does and no more, through the same checks
 * (sharing-ops.ts). It is listed to the model, marked as changing who
 * can see the person's work; it reads, shares and unshares the person's
 * own story and gives its embed code, and what it changes is what the
 * site then shows anyone; it does the same for a series, which has a
 * link and no embed; and it changes nothing of anyone else's. The local
 * server, which has no links, lists no scene_share (model-text.test.ts).
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { isToolVisibilityAppOnly } from "@modelcontextprotocol/ext-apps/app-bridge";
import type { StoryView } from "@vizmode/site/contract";
import type { SeriesView } from "@vizmode/site/series";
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

void suite(
  "scene_share, the model's sharing by link",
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
    /** Someone signed in to Claude, with a story of one beat. */
    const withStory = async (
      email: string,
      beat: Record<string, unknown> = BEAT,
    ) => {
      const p = await person(s, email, true, "claude-ai");
      const committed = await call(p.client, "scene_beat", beat);
      assert.equal(committed.isError, false, committed.text);
      return { ...p, id: sessionOf(committed.text) };
    };
    /** The address on a line of an answer that begins `label`. */
    const lineOf = (text: string, label: RegExp): string | undefined =>
      text
        .split("\n")
        .find((l) => label.test(l))
        ?.replace(label, "");

    before(async () => {
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("it is the model's, to every client, marked as changing who can see things", async () => {
      for (const client of ["claude-ai", "claude-code"] as const) {
        const p = await person(s, "ada@example.com", true, client);
        try {
          const { tools } = await p.client.listTools();
          const tool = tools.find((t) => t.name === "scene_share");
          assert.ok(tool !== undefined, client);
          assert.equal(isToolVisibilityAppOnly(tool), false, client);
          assert.deepEqual(tool.annotations, {
            title: "Share by link",
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
          });
          assert.match(
            tool.description ?? "",
            /only when the user has asked for it, in this conversation or in a workflow they set up, never on your own initiative/,
          );
          assert.deepEqual(
            Object.keys(tool.inputSchema.properties ?? {}).sort(),
            ["series", "session", "shared"],
          );
        } finally {
          await p.client.close();
        }
      }
    });

    void test("the owner reads, shares, embeds and unshares; the site shows anyone exactly that, as the view does", async () => {
      const bo = await withStory("bo@example.com");
      try {
        const read = await call(bo.client, "scene_share", { session: bo.id });
        assert.equal(read.isError, false, read.text);
        assert.match(
          read.text,
          /^ok: "Two dots" is not shared: only the user can open it\./,
        );
        const url = lineOf(
          read.text,
          /^link, which works for the user alone until it is shared: /,
        );
        assert.match(url ?? "", new RegExp(`^${SITE}/story/[\\w-]{22}$`));
        assert.doesNotMatch(read.text, /iframe/);
        const page = url!.split("/").pop()!;
        assert.equal(await stories("story", page, null), null);

        const on = await call(bo.client, "scene_share", {
          session: bo.id,
          shared: true,
        });
        assert.equal(on.isError, false, on.text);
        assert.match(
          on.text,
          /^ok: "Two dots" is shared by link: anyone who has it can watch the story as it stands/,
        );
        assert.doesNotMatch(on.text, /organization/);
        assert.equal(lineOf(on.text, /^link: /), url);
        const code = lineOf(on.text, /^embed code, for a web page: /) ?? "";
        assert.ok(
          code.startsWith(`<iframe src="${SITE}/embed/${page}" `),
          code,
        );
        assert.match(code, /title="Two dots"/);
        // Logged out, the link plays it.
        const seen = await stories<StoryView>("story", page, null);
        assert.equal(seen?.access, "shared");
        // The view's popover reads what the model did: one path.
        const view = await call(bo.client, "scene_view_sharing", {
          session: bo.id,
        });
        assert.deepEqual(view.structured, {
          url,
          shared: true,
          published: false,
          account: "personal",
        });
        // Again, the same link and the same code.
        const again = await call(bo.client, "scene_share", {
          session: bo.id,
          shared: true,
        });
        assert.equal(again.text, on.text);

        const off = await call(bo.client, "scene_share", {
          session: bo.id,
          shared: false,
        });
        assert.equal(off.isError, false, off.text);
        assert.match(off.text, /is not shared: only the user can open it/);
        assert.doesNotMatch(off.text, /iframe/);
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

    void test("another person's story or series is refused, and stays as it was", async () => {
      const cy = await withStory("cy@example.com", {
        ...BEAT,
        story: { ...BEAT.story, series: "Cy's course" },
      });
      const eve = await withStory("eve@example.com");
      try {
        const read = await call(cy.client, "scene_share", { session: cy.id });
        const page = lineOf(
          read.text,
          /^link, which works for the user alone until it is shared: /,
        )!
          .split("/")
          .pop()!;
        for (const shared of [undefined, true]) {
          const r = await call(eve.client, "scene_share", {
            session: cy.id,
            ...(shared === undefined ? {} : { shared }),
          });
          assert.equal(r.isError, true, r.text);
          assert.doesNotMatch(r.text, new RegExp(page));
        }
        assert.equal(await stories("story", page, null), null);
        // Cy's series, by its title or its id, is no series of Eve's.
        const cySeries = await call(cy.client, "scene_share", {
          session: cy.id,
          series: "Cy's course",
        });
        const seriesPage = lineOf(
          cySeries.text,
          /^link, which works for the user alone until it is shared: /,
        )!
          .split("/")
          .pop()!;
        for (const series of ["Cy's course", seriesPage]) {
          const r = await call(eve.client, "scene_share", {
            session: eve.id,
            series,
            shared: true,
          });
          assert.equal(r.isError, true, series);
          assert.match(r.text, /^series: no series of the user's is named/);
          assert.match(r.text, /scene_series lists them/);
        }
        assert.equal(await stories("series", seriesPage, null), null);
      } finally {
        await cy.client.close();
        await eve.client.close();
      }
    });

    void test("a story with nothing in it can't be shared, and the refusal says what to do", async () => {
      const di = await person(s, "di@example.com", true, "claude-ai");
      try {
        const id = sessionOf((await call(di.client, "scene_get")).text);
        const r = await call(di.client, "scene_share", {
          session: id,
          shared: true,
        });
        assert.equal(r.isError, true);
        assert.match(
          r.text,
          /no beats yet, so there is nothing to share; commit a beat first/,
        );
      } finally {
        await di.client.close();
      }
    });

    void test("a series is shared by its link alone, with the stories people won't see named", async () => {
      const fay = await withStory("fay@example.com", {
        ...BEAT,
        story: { ...BEAT.story, series: "Fay's course" },
      });
      try {
        const read = await call(fay.client, "scene_share", {
          session: fay.id,
          series: "Fay's course",
        });
        assert.equal(read.isError, false, read.text);
        assert.match(
          read.text,
          /^ok: the series "Fay's course" is not shared: only the user can open it\./,
        );
        assert.match(read.text, /A series has no embed code\./);
        const url = lineOf(
          read.text,
          /^link, which works for the user alone until it is shared: /,
        )!;
        assert.match(url, new RegExp(`^${SITE}/series/[\\w-]{22}$`));
        const page = url.split("/").pop()!;

        const on = await call(fay.client, "scene_share", {
          session: fay.id,
          series: page,
          shared: true,
        });
        assert.equal(on.isError, false, on.text);
        assert.match(
          on.text,
          /^ok: the series "Fay's course" is shared by link/,
        );
        assert.equal(lineOf(on.text, /^link: /), url);
        // Sharing the series shared none of its stories, and says so.
        assert.match(
          on.text,
          new RegExp(
            `^1 of its stories is private, so people with the link won't see it: ${fay.id}\\.`,
            "m",
          ),
        );
        assert.doesNotMatch(on.text, /iframe/);

        // Its story, shared as the answer says, is hidden no more.
        const story = await call(fay.client, "scene_share", {
          session: fay.id,
          shared: true,
        });
        assert.equal(story.isError, false, story.text);
        const after = await call(fay.client, "scene_share", {
          session: fay.id,
          series: page,
        });
        assert.doesNotMatch(after.text, /private/);
        // Logged out, the series' link shows it.
        assert.equal(
          (await stories<SeriesView>("series", page, null))?.access,
          "shared",
        );

        const off = await call(fay.client, "scene_share", {
          session: fay.id,
          series: page,
          shared: false,
        });
        assert.match(off.text, /is not shared: only the user can open it/);
        assert.equal(await stories("series", page, null), null);
      } finally {
        await fay.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
