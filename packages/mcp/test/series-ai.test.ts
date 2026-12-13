/**
 * Series as Claude makes and arranges them on the hosted service
 * (#173), end to end in workerd: a beat's "story": {"series"},
 * scene_series and scene_series_change, on the same studio aspect the site's pages change
 * (series/), so what the person does on the site and what the model
 * does meet in one place. The readout names the story's series and
 * who may see it; a series is named to the model by its page's id;
 * what the person chose stays theirs; and nobody reaches another
 * person's series, by id or by title.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { MySeries, SeriesOutcome, SeriesView } from "@vizmode/site/series";
import type { Stack } from "./stack.ts";
import {
  afterPrepared,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  viewPage,
} from "./stack.ts";
import { MCP } from "./stack.ts";

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

/** A story's first beat, named, in a series if `series` says. */
function first(title: string, series?: unknown): Record<string, unknown> {
  return {
    story: {
      title,
      description: `${title}, a test.`,
      category: "science",
      ...(series === undefined ? {} : { series }),
    },
    script: [{ say: `This is ${title}.` }, { add: { id: "a", use: "Dot" } }],
  };
}

const MORE = { script: [{ say: "And a little more." }] };

void suite(
  "series as Claude makes them, hosted",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;
    let eve: Person;

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email, true, "claude-ai");
      const first = (await call(p.client, "scene_get")).text;
      const named = /^session: ([\w-]+)$/m.exec(first)![1]!;
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      return { ...p, id: token.split(".")[0]! };
    };
    /** A new story of `who`'s, its first beat committed. */
    const story = async (who: Person, title: string, series?: unknown) => {
      const r = await call(who.client, "scene_beat", first(title, series));
      assert.equal(r.isError, false, r.text);
      return { id: sessionOf(r.text), text: r.text };
    };

    before(async () => {
      s = await stack();
      ada = await signedIn("ada@example.com");
      eve = await signedIn("eve@example.com");
    });

    after(async () => {
      await ada?.client.close();
      await eve?.client.close();
      if (s !== undefined) {
        assert.deepEqual(refused(s.server), []);
        await s.server.close();
      }
    });

    void test("a beat makes and joins a series; scene_series names it by its page", async () => {
      const one = await story(ada, "Lesson one", "A short course");
      assert.match(
        one.text,
        /^note: made a new series, "A short course", private, with this story as its first\./m,
      );
      assert.match(one.text, /^series: "A short course" · 1 of 1, private$/m);
      const two = await story(ada, "Lesson two", {
        title: "a short course",
        description: "Two lessons, in order.",
      });
      assert.match(two.text, /^series: "A short course" · 2 of 2, private$/m);

      // The same series the site lists, by the same page.
      const mine = await stories<MySeries[]>("mySeries", ada.id);
      assert.equal(mine.length, 1);
      const page = mine[0]!.page;
      assert.equal(mine[0]!.description, "Two lessons, in order.");
      assert.equal(mine[0]!.stories, 2);

      const all = await call(ada.client, "scene_series", { session: two.id });
      assert.match(
        all.text,
        new RegExp(
          `^- "A short course" · 2 stories, private · id ${page} ← this story is 2 of 2$`,
          "m",
        ),
      );
      const listed = await call(ada.client, "scene_series", {
        session: two.id,
        series: page,
      });
      assert.equal(
        listed.text,
        [
          `series: "A short course" · 2 stories, private · id ${page}`,
          "description: Two lessons, in order.",
          // Its page, to hand on: the service's, by the series' id.
          `link: ${MCP}/series/${page} (the whole series in order; anyone else sees the stories in it shared with them)`,
          `1. "Lesson one" · session ${one.id}`,
          `2. "Lesson two" · session ${two.id} ← this story`,
        ].join("\n"),
      );
      // scene_open takes the names it gives.
      const reopened = await call(ada.client, "scene_open", {
        session: one.id,
      });
      assert.match(
        reopened.text,
        /^series: "A short course" · 1 of 2, private$/m,
      );

      // Reordered by the model, as the site then shows it.
      const ordered = await call(ada.client, "scene_series_change", {
        session: one.id,
        series: "A short course",
        order: [two.id, one.id],
      });
      assert.equal(ordered.isError, false, ordered.text);
      const view = await stories<SeriesView>("series", page, ada.id);
      assert.deepEqual(
        view.stories.map((x) => x.title),
        ["Lesson two", "Lesson one"],
      );

      // Shared on the site: the readout says so.
      const shared = await stories<SeriesOutcome>(
        "shareSeries",
        ada.id,
        page,
        true,
      );
      assert.ok(shared.ok);
      assert.match(
        (await call(ada.client, "scene_get", { session: one.id })).text,
        /^series: "A short course" · 2 of 2, shared$/m,
      );
      // Joined by its page's id, or its link, as the user may paste.
      const three = await story(
        ada,
        "Lesson three",
        `https://vizmode.ai/series/${page}`,
      );
      assert.match(three.text, /^series: "A short course" · 3 of 3, shared$/m);
    });

    void test("what the person chose on the site stays theirs", async () => {
      const [mine] = await stories<MySeries[]>("mySeries", ada.id);
      const page = mine!.page;
      const renamed = await stories<SeriesOutcome>(
        "updateSeries",
        ada.id,
        page,
        {
          title: "Ada's course",
        },
      );
      assert.ok(renamed.ok);
      const four = await story(ada, "Lesson four");
      const placed = await stories<SeriesOutcome>(
        "placeStory",
        ada.id,
        four.id,
        page,
      );
      assert.ok(placed.ok);
      const kept = await call(ada.client, "scene_beat", {
        session: four.id,
        story: { series: null },
        ...MORE,
      });
      assert.equal(kept.isError, false, kept.text);
      assert.match(
        kept.text,
        /^warning: story\.series: the user put this story in "Ada's course", so it stays there; leave "series" out from now on$/m,
      );
      assert.match(kept.text, /^series: "Ada's course" · 4 of 4, shared$/m);
      const title = await call(ada.client, "scene_series_change", {
        session: four.id,
        series: page,
        title: "The model's title",
      });
      assert.match(
        title.text,
        /^warning: title: the user titled this series "Ada's course", so it stays$/m,
      );
      const [after] = await stories<MySeries[]>("mySeries", ada.id);
      assert.equal(after!.title, "Ada's course");
      assert.equal(after!.stories, 4);
    });

    void test("nobody reaches another person's series, by its id or its title", async () => {
      const [adas] = await stories<MySeries[]>("mySeries", ada.id);
      const page = adas!.page;
      const byId = await call(eve.client, "scene_beat", first("Eve's", page));
      assert.equal(byId.isError, true);
      assert.match(
        byId.text,
        new RegExp(
          `^error: story\\.series: no series of the user's has the id "${page}"`,
          "m",
        ),
      );
      const listed = await call(eve.client, "scene_series", { series: page });
      assert.equal(listed.isError, true);
      assert.match(
        listed.text,
        /^error: series: the user has no series with the id/m,
      );
      // A title Ada uses is a new series of Eve's own.
      const own = await story(eve, "Eve's own", "Ada's course");
      assert.match(own.text, /^note: made a new series, "Ada's course"/m);
      const [eves] = await stories<MySeries[]>("mySeries", eve.id);
      assert.notEqual(eves!.page, page);
      assert.equal(eves!.stories, 1);
      const [adaAfter] = await stories<MySeries[]>("mySeries", ada.id);
      assert.equal(adaAfter!.stories, 4);

      // Left by the model that made it, it leaves nothing behind.
      const left = await call(eve.client, "scene_beat", {
        session: own.id,
        story: { series: null },
        ...MORE,
      });
      assert.match(
        left.text,
        /^note: "Ada's course" had no other story, so it is gone\.$/m,
      );
      assert.deepEqual(await stories<MySeries[]>("mySeries", eve.id), []);
      assert.equal(
        (
          await call(eve.client, "scene_series", { session: own.id })
        ).text.split("\n")[0],
        "The user has no series.",
      );
    });
  },
);
