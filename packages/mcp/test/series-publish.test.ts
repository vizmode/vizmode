/**
 * Publishing a series publishes its stories (notebooks/hosting.md,
 * 2026-12-08), end to end in workerd through the site's service:
 *
 * - every story not yet published or in review goes to review as itself,
 *   under the one license and credit chosen, or the nearest license a
 *   copy may take; each keeps its own words; one with no shelf takes the
 *   series'; one with no description is left out; one published already
 *   is left as it is;
 * - it counts once against the publishing limit, not once a story;
 * - the gallery shows the series once its words and two of its stories
 *   are approved, the rest joining as they pass; a declined story stays
 *   out, its reason on its owner's series page;
 * - unpublishing takes the series out, and its stories too if asked.
 *
 * Review here is the maintainer's (no agent runs): the queue under the
 * agent's daily reviews is series-queue-review.test.ts's.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { LIMITS } from "@vizmode/auth/usage";
import type {
  GalleryPage,
  MyStory,
  Outcome,
  RenameOutcome,
} from "@vizmode/site/contract";
import type {
  SeriesOutcome,
  SeriesPublishing,
  SeriesView,
} from "@vizmode/site/series";
import { runReview } from "../scripts/review.ts";
import { narrated, recordNarration, replay, seed } from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  LICENSED,
  MCP,
  afterPrepared,
  built,
  call,
  person,
  refused,
  setLimitClock,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-publishing-a-series-0123456789";

/** A story of one beat; its description and shelf left out where asked. */
function steps(
  n: string,
  o: { description?: boolean; category?: boolean } = {},
): Record<string, unknown>[] {
  return [
    {
      story: {
        title: `Lesson ${n}`,
        ...(o.description === false
          ? {}
          : { description: `The ${n} lesson of a course.` }),
        ...(o.category === false ? {} : { category: "math" }),
      },
      script: [
        { say: `This is lesson ${n}, in order.` },
        { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
      ],
    },
  ];
}

const NAMES = ["one", "two", "three", "four", "five", "six"];

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "publishing a series publishes its stories",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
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
      assert.equal(code, 0, `review ${argv.join(" ")}: ${err}`);
      return out;
    };
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email, true, "claude-ai");
      const first = (await call(p.client, "scene_get")).text;
      const named = /^session: ([\w-]+)$/m.exec(first)![1]!;
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      return { ...p, id: token.split(".")[0]! };
    };
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
    };
    const okSeries = (o: SeriesOutcome): SeriesView => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.series;
    };
    /** A voiced story of theirs; answers its id. */
    const lesson = async (
      who: Person,
      n: string,
      o: { description?: boolean; category?: boolean } = {},
    ) => {
      const id = await replay(who.client, steps(n, o));
      await narrated(who.browser, id);
      return id;
    };
    const mine = (who: Person, id: string) =>
      stories<MyStory>("myStory", who.id, id);
    /** A story's gallery id, as review lists it. */
    const galleryIdOf = async (id: string): Promise<string> => {
      const listed = JSON.parse(
        await review("list", "--state", "in-review", "--json"),
      ) as { submissions: { storyId: string; galleryId: string }[] };
      const found = listed.submissions.find((x) => x.storyId === id);
      assert.ok(found !== undefined, `${id} is in review`);
      return found.galleryId;
    };
    /** The series as a visitor sees it: its stories' titles, or null. */
    const visitor = async (page: string) => {
      const v = await stories<SeriesView | null>("series", page, null);
      return v === null ? null : v.stories.map((x) => x.title);
    };
    /** Whether the gallery shows the series, waiting for its ranking. */
    const inGallery = async (page: string): Promise<number | null> => {
      for (let i = 0; i < 40; i++) {
        const g = await stories<GalleryPage>("listGallery", {});
        const card = g.stories.find((x) => x.id === page);
        if (card?.kind === "series") {
          return card.stories;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      return null;
    };
    const narrowers = (v: SeriesView) =>
      v.stories.map((x) => [x.title, x.narrower ?? null]);

    let ada: Person;
    let bea: Person;
    let eve: Person;

    before(async () => {
      const recorded = new Map(
        (
          await Promise.all([
            ...NAMES.map((n) => recordNarration(steps(n))),
            recordNarration(steps("copied")),
          ])
        ).flatMap((m) => [...m]),
      );
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_REVIEW_TOKEN: TOKEN,
          VIZMODE_RANK_EVERY_MS: "200",
        },
      });
      await seed(s, recorded);
      ada = await signedIn("ada@example.com");
      bea = await signedIn("bea@example.com");
      eve = await signedIn("eve@example.com");
    });

    after(async () => {
      for (const p of [ada, bea, eve]) {
        await p?.client.close();
      }
      await s?.server.close();
    });

    void test("every story not yet published goes to review as itself, under one license and credit, or the nearest a copy may take; it counts once", async () => {
      // Eve's story, published under CC BY-SA, which Ada copies.
      const hers = await lesson(eve, "copied");
      ok(
        await stories("publish", eve.id, hers, {
          license: "by-sa",
          credit: "Eve",
        }),
      );
      const gHers = await galleryIdOf(hers);
      await review("approve", gHers, "--yes");
      const forked = await call(ada.client, "scene_new", {
        from: `${MCP}/gallery/${gHers}`,
      });
      assert.equal(forked.isError, false, forked.text);
      const copy = /^session: ([\w-]+)$/m.exec(forked.text)![1]!;

      // Ada's limits are held at one moment, so that none refills while
      // the test spends them, however slowly a loaded computer runs it:
      // thirty an hour is one every two minutes.
      const held = Date.now();
      await setLimitClock(s, ada.id, held);

      // Ada's: one published already, one of her own, one with no
      // description, one with no shelf.
      const published = await lesson(ada, "one");
      ok(await stories("publish", ada.id, published, LICENSED));
      await review("approve", await galleryIdOf(published), "--yes");
      const own = await lesson(ada, "two");
      const bare = await lesson(ada, "three", { description: false });
      const shelfless = await lesson(ada, "four", { category: false });
      assert.equal((await mine(ada, shelfless)).category, null);

      // Publishing has its limit an hour. One went on the story
      // published, and all but one of the rest on its changes, each
      // submitted as its name changes: one is left, for the series and
      // all its stories.
      for (let i = 0; i < LIMITS.publish.capacity - 2; i++) {
        const renamed = await stories<RenameOutcome>(
          "rename",
          ada.id,
          published,
          { title: `Lesson one, take ${i}` },
        );
        assert.ok(renamed.ok && renamed.unsent.length === 0, `take ${i}`);
      }

      const made = okSeries(
        await stories("createSeries", ada.id, {
          title: "A course in five lessons",
          description: "Lessons meant to be watched in order.",
          category: "science",
          stories: [published, own, copy, bare, shelfless],
        }),
      );
      const page = made.page;

      // What the sheet is told first, story by story.
      const weighed = await stories<SeriesPublishing>(
        "seriesPublishing",
        ada.id,
        page,
      );
      assert.ok(weighed.credit !== null && weighed.credit !== "");
      assert.deepEqual(
        weighed.stories.map((x) => [x.id, x.standing, x.needs]),
        [
          [published, "published", []],
          [own, "submit", []],
          [copy, "submit", []],
          [bare, "needs", ["description"]],
          [shelfless, "submit", []],
        ],
      );
      assert.deepEqual(
        weighed.stories.find((x) => x.id === copy)?.licenses,
        ["by-sa"],
        "a copy of a ShareAlike story keeps its original's license",
      );
      assert.equal(
        await stories("seriesPublishing", eve.id, page),
        null,
        "nobody else's",
      );

      // Published under CC0, credited as "Ada L.": one action.
      const sent = okSeries(
        await stories("publishSeries", ada.id, page, {
          license: "cc0",
          credit: "Ada L.",
        }),
      );
      assert.equal(sent.own?.publication?.state, "in-review");
      assert.deepEqual(narrowers(sent), [
        [`Lesson one, take ${LIMITS.publish.capacity - 3}`, null],
        ["Lesson two", "in-review"],
        ["Lesson copied", "in-review"],
        ["Lesson three", "private"],
        ["Lesson four", "in-review"],
      ]);
      const standing = async (id: string) => (await mine(ada, id)).publication;
      assert.deepEqual((await standing(own))?.license, {
        id: "cc0",
        version: "1.0",
        credit: "Ada L.",
      });
      assert.deepEqual(
        (await standing(copy))?.license,
        { id: "by-sa", version: "4.0", credit: "Ada L." },
        "the nearest license its original allows",
      );
      assert.equal((await standing(shelfless))?.category, "science");
      assert.equal((await standing(bare)) ?? null, null, "left out");
      // The one published already is as it was: its license, credit and
      // words, with its own change still waiting.
      const kept = await standing(published);
      assert.equal(kept?.state, "published");
      assert.deepEqual(kept?.license, {
        id: "by",
        version: "4.0",
        credit: "A test author",
      });
      // Each kept its own words.
      assert.equal(
        (await mine(ada, own)).description,
        "The two lesson of a course.",
      );

      // It counted once: the limit is reached only now.
      const over = await stories<RenameOutcome>("rename", ada.id, published, {
        title: "Lesson one, once more",
      });
      assert.ok(over.ok);
      assert.match(over.unsent.join(" "), /limit/);

      // Once the missing description is added, the sheet offers it.
      ok(
        await stories<RenameOutcome>("rename", ada.id, bare, {
          description: "The third lesson, described at last.",
        }),
      );
      const after_ = await stories<SeriesPublishing>(
        "seriesPublishing",
        ada.id,
        page,
      );
      assert.equal(
        after_.stories.find((x) => x.id === bare)?.standing,
        "submit",
      );
      // Publishing again waits for the limit, said plainly.
      const again = await stories<SeriesOutcome>(
        "publishSeries",
        ada.id,
        page,
        {
          license: "cc0",
          credit: "Ada L.",
        },
      );
      assert.ok(!again.ok);
      assert.match(again.problems.join(" "), /limit/);
      assert.equal((await standing(bare)) ?? null, null);

      // Two minutes on, there is room for one again, and it goes.
      await setLimitClock(
        s,
        ada.id,
        held + LIMITS.publish.windowMs / LIMITS.publish.capacity,
      );
      okSeries(
        await stories("publishSeries", ada.id, page, {
          license: "cc0",
          credit: "Ada L.",
        }),
      );
      assert.equal((await standing(bare))?.state, "in-review");
      await setLimitClock(s, ada.id, null);
      assert.deepEqual(refused(s.server), []);
    });

    void test("the gallery shows it once its words and two of its stories are approved; a declined story stays out, with its reason; unpublishing takes its stories too if asked", async () => {
      const ids = [
        await lesson(bea, "one"),
        await lesson(bea, "two"),
        await lesson(bea, "three"),
      ];
      const [x, y, z] = ids as [string, string, string];
      const page = okSeries(
        await stories("createSeries", bea.id, {
          title: "Three lessons",
          description: "Three lessons, in order.",
          category: "math",
          stories: ids,
        }),
      ).page;
      okSeries(await stories("publishSeries", bea.id, page, LICENSED));
      const [gx, gy, gz] = [
        await galleryIdOf(x),
        await galleryIdOf(y),
        await galleryIdOf(z),
      ];

      // Its words approved first: a published series with no published
      // story is seen by no one, and the gallery shows nothing of it.
      await review("approve", page, "--yes");
      assert.equal(await visitor(page), null);
      await review("approve", gx, "--yes");
      assert.equal(await visitor(page), null, "a series of one is a story");
      assert.equal(
        (
          await stories<{ series?: unknown }>(
            "story",
            (await mine(bea, x)).page,
            null,
          )
        ).series ?? null,
        null,
      );
      // Two approved: it is in the gallery, standing in for them.
      await review("approve", gy, "--yes");
      assert.deepEqual(await visitor(page), ["Lesson one", "Lesson two"]);
      assert.equal(await inGallery(page), 2);
      // A declined story stays out; its owner's page says why.
      await review("decline", gz, "--reason", "It sells something.", "--yes");
      assert.deepEqual(await visitor(page), ["Lesson one", "Lesson two"]);
      const owner = await stories<SeriesView>("series", page, bea.id);
      assert.deepEqual(narrowers(owner), [
        ["Lesson one", null],
        ["Lesson two", null],
        ["Lesson three", "declined"],
      ]);
      assert.equal(owner.stories[2]?.reason, "It sells something.");
      assert.equal(
        (
          await stories<SeriesPublishing>("seriesPublishing", bea.id, page)
        ).stories.find((s_) => s_.id === z)?.standing,
        "declined",
        "publishing it again leaves a declined story out",
      );

      // Unpublished alone: the series leaves; its stories stay.
      const alone = okSeries(
        await stories("unpublishSeries", bea.id, page, false),
      );
      assert.equal(alone.own?.publication, null);
      assert.equal(await visitor(page), null);
      for (const id of [x, y]) {
        assert.equal((await mine(bea, id)).publication?.state, "published");
      }
      // Published again, and then unpublished with its stories.
      okSeries(await stories("publishSeries", bea.id, page, LICENSED));
      await review("approve", page, "--yes");
      assert.deepEqual(await visitor(page), ["Lesson one", "Lesson two"]);
      const all = okSeries(
        await stories("unpublishSeries", bea.id, page, true),
      );
      assert.equal(all.own?.publication, null);
      for (const id of [x, y]) {
        assert.equal((await mine(bea, id)).publication, null);
      }
      assert.equal(
        (await mine(bea, z)).publication?.state,
        "declined",
        "a declined story is left as it is",
      );
      const gallery = await stories<GalleryPage>("listGallery", {});
      assert.ok(
        !gallery.stories.some((c) => [page, gx, gy].includes(c.id)),
        "nothing of it is in the gallery",
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("the maintainer moves a published series, and its stories, to another shelf at once; a dry run moves nothing", async () => {
      const ids = [await lesson(eve, "five"), await lesson(eve, "six")];
      const page = okSeries(
        await stories("createSeries", eve.id, {
          title: "Two lessons",
          description: "Two lessons, in order.",
          category: "math",
          stories: ids,
        }),
      ).page;
      okSeries(await stories("publishSeries", eve.id, page, LICENSED));
      const gids = [await galleryIdOf(ids[0]!), await galleryIdOf(ids[1]!)];
      await review("approve", page, "--yes");
      for (const g of gids) {
        await review("approve", g, "--yes");
      }
      const shelf = async (category: string) =>
        (await stories<GalleryPage>("listGallery", { category })).stories.map(
          (c) => c.id,
        );
      assert.ok((await shelf("math")).includes(page));

      const dry = await review("shelve", page, "science", "--dry-run");
      assert.match(
        dry,
        /^series \S+ "Two lessons": math → science: would move$/m,
      );
      assert.equal(dry.match(/: would move$/gm)?.length, 3, dry);
      assert.ok(
        (await shelf("math")).includes(page),
        "a dry run moves nothing",
      );

      const done = await review("shelve", page, "science", "--yes");
      assert.equal(done.match(/: math → science: moved$/gm)?.length, 3, done);
      assert.ok((await shelf("science")).includes(page));
      assert.ok(!(await shelf("math")).includes(page));
      for (const id of ids) {
        const story = await mine(eve, id);
        assert.equal(story.category, "science");
        assert.equal(story.publication?.state, "published", "no review");
      }
      assert.match(
        await review("shelve", gids[0]!, "science", "--yes"),
        /: science → science: already there$/m,
      );
      assert.deepEqual(refused(s.server), []);
    });
  },
);
