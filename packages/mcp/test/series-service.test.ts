/**
 * Series through the site's service (SiteRpc's SeriesService), end to
 * end in workerd: Ada's own stories in her series, who sees which of
 * them at each state of the series and of each story, the gallery's
 * folding, review by the maintainer's script, deletion, and the share
 * card. Most of it is attack: Eve, a stranger, guessed ids, and reads
 * that must say nothing private. A series nobody else may see answers
 * exactly as one that was never made.
 *
 * The stories are voiced from a recording (narration.ts), since
 * published stories must be.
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
  StoryView,
} from "@vizmode/site/contract";
import type { MySeries, SeriesOutcome, SeriesView } from "@vizmode/site/series";
import { runReview } from "../scripts/review.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  seed,
} from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  LICENSED,
  MCP,
  afterPrepared,
  built,
  call,
  person,
  refused,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-series-0123456789abcdef";

/** A story of one beat, its title and line its own. */
function steps(n: string): Record<string, unknown>[] {
  return [
    {
      story: {
        title: `Lesson ${n}`,
        description: `The ${n} lesson of a course.`,
        category: "science",
        sources: {
          src: { title: `Source ${n}`, url: `https://example.org/${n}` },
        },
      },
      script: [
        { say: `This is lesson ${n}, in order.`, cite: "src" },
        { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
      ],
    },
  ];
}

const NAMES = ["one", "two", "three", "four", "five"];

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "series through the site's service",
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
    /** A story of Ada's, voiced; answers its id and page. */
    const lesson = async (n: string) => {
      const id = await replay(ada.client, steps(n));
      await narrated(ada.browser, id);
      const mine = await stories<MyStory>("myStory", ada.id, id);
      return { id, page: mine.page };
    };
    /** Publishes a story of Ada's and approves it; answers its gallery id. */
    const publish = async (id: string) => {
      ok(await stories("publish", ada.id, id, LICENSED));
      const page = (await review("list", "--json")).out;
      const gid = (
        JSON.parse(page) as {
          submissions: { storyId: string; galleryId: string }[];
        }
      ).submissions.find((x) => x.storyId === id)!.galleryId;
      const approved = await review("approve", gid, "--yes");
      assert.equal(approved.code, 0, approved.err);
      return gid;
    };
    /** What the visitor sees of a series' stories, by title, in order. */
    const titles = (v: SeriesView | null) =>
      v === null ? null : v.stories.map((x) => x.title);

    before(async () => {
      // One recording a story, as each is its own session.
      const recorded = new Map(
        (
          await Promise.all(NAMES.map((n) => recordNarration(steps(n))))
        ).flatMap((m) => [...m]),
      );
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
          VIZMODE_REVIEW_TOKEN: TOKEN,
          VIZMODE_RANK_EVERY_MS: "200",
        },
      });
      await seed(s, recorded);
      ada = await signedIn("ada@example.com");
      eve = await signedIn("eve@example.com");
    });

    after(async () => {
      await ada?.client.close();
      await eve?.client.close();
      await s?.server.close();
    });

    void test("a series at each state: each viewer sees only what they could see anyway", async () => {
      const [one, two, three, four] = [
        await lesson("one"),
        await lesson("two"),
        await lesson("three"),
        await lesson("four"),
      ];
      // one and four published; two shared by link; three private.
      const g1 = await publish(one.id);
      ok(await stories("share", ada.id, two.id));
      const g4 = await publish(four.id);

      // Eve can't put Ada's stories in a series, nor Ada Eve's.
      const eves = await replay(eve.client, steps("five"));
      const stolen = await stories<SeriesOutcome>("createSeries", eve.id, {
        title: "Not mine",
        stories: [one.id],
      });
      assert.ok(!stolen.ok);
      assert.deepEqual(stolen.problems, [
        "There is no such story among yours.",
      ]);
      const mixed = await stories<SeriesOutcome>("createSeries", ada.id, {
        title: "Mixed",
        stories: [one.id, eves],
      });
      assert.ok(!mixed.ok);

      const made = okSeries(
        await stories("createSeries", ada.id, {
          title: "A course in five lessons",
          description: "Lessons meant to be watched in order.",
          category: "science",
          stories: [one.id, two.id, three.id, four.id],
        }),
      );
      const page = made.page;
      assert.match(page, /^[A-Za-z0-9_-]{22}$/, "128 random bits");
      assert.equal(made.access, "owner");
      assert.deepEqual(titles(made), [
        "Lesson one",
        "Lesson two",
        "Lesson three",
        "Lesson four",
      ]);
      // A private series badges nothing: nothing is narrower than it.
      assert.deepEqual(
        made.stories.map((x) => x.narrower ?? null),
        [null, null, null, null],
      );

      // Private: nobody else sees anything, word for word as no series.
      for (const viewer of [null, eve.id]) {
        assert.equal(await stories("series", page, viewer), null);
        assert.equal(
          await stories("series", "AAAAAAAAAAAAAAAAAAAAAA", viewer),
          null,
        );
      }
      for (const viewer of [null, eve.id]) {
        const v = await stories<StoryView>("story", two.page, viewer);
        assert.equal(v.series ?? null, null, "a private series is nowhere");
      }
      // Eve can't change it, share it, or read it as its owner.
      for (const [method, args] of [
        ["updateSeries", [page, { title: "Mine now" }]],
        ["shareSeries", [page, true]],
        ["publishSeries", [page, LICENSED]],
        ["orderSeries", [page, [four.id, three.id, two.id, one.id]]],
        ["deleteSeries", [page]],
      ] as const) {
        const r = await stories<{ ok: boolean; problems?: string[] }>(
          method,
          eve.id,
          ...args,
        );
        assert.deepEqual(
          r,
          { ok: false, problems: ["There is no such series among yours."] },
          method,
        );
      }

      // Shared by link: the stories shared or published, numbered 1 to 3.
      const shared = okSeries(await stories("shareSeries", ada.id, page, true));
      assert.deepEqual(
        shared.stories.map((x) => x.narrower ?? null),
        [null, null, "private", null],
      );
      for (const viewer of [null, eve.id]) {
        const v = await stories<SeriesView>("series", page, viewer);
        assert.equal(v.access, "shared");
        assert.deepEqual(titles(v), [
          "Lesson one",
          "Lesson two",
          "Lesson four",
        ]);
        assert.equal(v.by?.handle !== undefined, true);
        const said = JSON.stringify(v);
        for (const secret of [
          one.id,
          three.id,
          ada.id,
          "ada@example.com",
          three.page,
        ]) {
          assert.ok(
            !said.includes(secret),
            `the shared series names ${secret}`,
          );
        }
        assert.deepEqual(
          v.sources.map((x) => x.title),
          ["Source one", "Source two", "Source four"],
          "merged from what may be seen",
        );
      }
      // Sharing the series shared no story: three is still private.
      assert.equal(await stories("story", three.page, null), null);
      // By two's link: the series, and its place in it.
      const fromTwo = await stories<StoryView>("story", two.page, null);
      assert.equal(fromTwo.access, "shared");
      assert.equal(fromTwo.series?.position, 2);
      assert.equal(fromTwo.series?.count, 3);
      // A published story's public page shows no series that is only
      // shared: its panel would list two, shared by link alone.
      const fromOne = await stories<StoryView>("story", one.page, null);
      assert.equal(fromOne.access, "published");
      assert.equal(fromOne.series ?? null, null);

      // Published: review first; meanwhile, as shared.
      // Its stories not yet published, two and three, go to review with
      // it, each as itself.
      const sent = okSeries(
        await stories("publishSeries", ada.id, page, LICENSED),
      );
      assert.equal(sent.own?.publication?.state, "in-review");
      assert.deepEqual(
        sent.stories.map((x) => x.narrower ?? null),
        [null, "in-review", "in-review", null],
      );
      const listed = await review("list");
      assert.match(
        listed.out,
        new RegExp(
          `^${page}  series  in-review  "A course in five lessons"  4 stories, 2 published$`,
          "m",
        ),
      );
      const show = await review("series", "show", page);
      assert.match(show.out, /^title: A course in five lessons$/m);
      assert.match(
        show.out,
        new RegExp(`^ {2}1\\. ${g1}  published  "Lesson one"$`, "m"),
      );
      assert.equal(
        (await stories<SeriesView>("series", page, null)).access,
        "shared",
      );
      const unexplained = await review("hold", page, "--yes");
      assert.equal(unexplained.code, 1);
      const approved = await review("approve", page, "--yes");
      assert.equal(approved.code, 0, approved.err);
      assert.match(approved.out, new RegExp(`^${page}  series  published`));

      for (const viewer of [null, eve.id]) {
        const v = await stories<SeriesView>("series", page, viewer);
        assert.equal(
          v.access,
          "published",
          "published wins, though shared too",
        );
        assert.deepEqual(titles(v), ["Lesson one", "Lesson four"]);
        assert.ok(!JSON.stringify(v).includes(two.page), "no link-only story");
      }
      const owner = await stories<SeriesView>("series", page, ada.id);
      assert.deepEqual(
        owner.stories.map((x) => x.narrower ?? null),
        [null, "in-review", "in-review", null],
      );
      // Two and three taken out of review again: the owner sees them as
      // they are, shared by link and private.
      ok(await stories("unpublish", ada.id, two.id));
      ok(await stories("unpublish", ada.id, three.id));
      assert.deepEqual(
        (await stories<SeriesView>("series", page, ada.id)).stories.map(
          (x) => x.narrower ?? null,
        ),
        [null, "link-only", "private", null],
      );
      const four_ = await stories<StoryView>("story", four.page, null);
      assert.equal(four_.series?.position, 2);
      assert.equal(four_.series?.count, 2);
      assert.equal(
        (await stories<StoryView>("story", two.page, null)).series ?? null,
        null,
        "two, by its link, is not in the published series",
      );

      // The gallery: the series stands in for one and four while browsing.
      const browse = await stories<GalleryPage>("listGallery", {});
      const card = browse.stories.find((x) => x.id === page);
      assert.ok(card?.kind === "series");
      assert.equal(card.stories, 2);
      assert.equal(card.title, "A course in five lessons");
      assert.ok(!browse.stories.some((x) => x.id === g1 || x.id === g4));
      assert.equal(browse.total, 2, "the count still counts stories");
      assert.equal(browse.cards, 1);
      const search = await stories<GalleryPage>("listGallery", { q: "lesson" });
      assert.deepEqual(
        search.stories.map((x) => x.id).sort(),
        [g1, g4].sort(),
        "search finds each story",
      );
      // Its share card draws, as anyone sees it.
      const drawn = await s.site("/stories/seriesCard", {
        method: "POST",
        body: JSON.stringify([page]),
      });
      assert.equal(drawn.status, 200);
      assert.equal(drawn.headers.get("content-type"), "image/png");

      // New words wait in review; the gallery keeps the approved ones.
      okSeries(
        await stories("updateSeries", ada.id, page, {
          title: "A course, renamed",
        }),
      );
      assert.equal(
        (await stories<SeriesView>("series", page, null)).title,
        "A course in five lessons",
      );
      assert.equal(
        (await stories<SeriesView>("series", page, ada.id)).own?.publication
          ?.change?.state,
        "in-review",
      );
      // Each new title is a new review, so new words count against
      // publishing's limit, as a published story's rename does; words
      // left as they are count nothing.
      const tries: SeriesOutcome[] = [];
      for (let i = 0; i < LIMITS.publish.capacity + 2; i++) {
        tries.push(
          await stories<SeriesOutcome>("updateSeries", ada.id, page, {
            title: `A course, renamed ${i}`,
          }),
        );
      }
      const held = tries.find((t) => !t.ok);
      assert.ok(held !== undefined && !held.ok, "the limit is reached");
      assert.match(
        held.problems.join(" "),
        /to review in the last hour, VizMode's limit/,
      );
      okSeries(
        await stories("updateSeries", ada.id, page, { category: "math" }),
      );
      assert.equal(
        (await stories<SeriesView>("series", page, null)).title,
        "A course in five lessons",
      );

      // A story unpublished leaves the public series at once. With one
      // published story left, it is not seen as published (a series of
      // one is a story), only by its link, as shared, and the gallery
      // shows the story alone.
      ok(await stories("unpublish", ada.id, four.id));
      const fewer = await stories<SeriesView>("series", page, null);
      assert.equal(fewer.access, "shared");
      assert.deepEqual(titles(fewer), ["Lesson one", "Lesson two"]);
      const unfolded = await stories<GalleryPage>("listGallery", {});
      assert.ok(unfolded.stories.some((x) => x.id === g1));
      assert.ok(!unfolded.stories.some((x) => x.id === page));
      // Not shared either: nobody else sees it, as if never made.
      okSeries(await stories("shareSeries", ada.id, page, false));
      assert.equal(await stories("series", page, null), null);

      // A story deleted leaves it too.
      assert.deepEqual(await stories("deleteStory", ada.id, one.id), {
        ok: true,
      });
      assert.equal(await stories("series", page, null), null);
      assert.equal(await stories("series", page, eve.id), null);
      const left = await stories<SeriesView>("series", page, ada.id);
      assert.deepEqual(titles(left), [
        "Lesson two",
        "Lesson three",
        "Lesson four",
      ]);

      // Deleting the series deletes no story.
      assert.deepEqual(await stories("deleteSeries", ada.id, page), {
        ok: true,
      });
      assert.equal(await stories("series", page, ada.id), null);
      for (const x of [two, three, four]) {
        assert.ok(
          (await stories<MyStory | null>("myStory", ada.id, x.id)) !== null,
          "the story stays",
        );
      }
      assert.deepEqual(await stories<MySeries[]>("mySeries", ada.id), []);
      assert.deepEqual(refused(s.server), []);
    });

    void test("one series per story: placing a story moves it; the order is the person's", async () => {
      const a = await lesson("one");
      const b = await lesson("two");
      const first = okSeries(
        await stories("createSeries", ada.id, {
          title: "First series",
          stories: [a.id, b.id],
        }),
      );
      const second = okSeries(
        await stories("createSeries", ada.id, { title: "Second series" }),
      );
      const moved = okSeries(
        await stories("placeStory", ada.id, a.id, second.page),
      );
      assert.deepEqual(titles(moved), ["Lesson one"]);
      assert.deepEqual(titles(await stories("series", first.page, ada.id)), [
        "Lesson two",
      ]);
      const own = await stories<StoryView>("story", a.page, ada.id);
      assert.equal(own.access, "owner");
      assert.equal(own.series?.page, second.page);
      assert.equal(own.series?.position, 1);
      // Each of her own stories says where it stands, on its own and in
      // her list (My stories' rows and More menus, #172).
      assert.deepEqual(
        (await stories<MyStory>("myStory", ada.id, a.id)).series,
        { page: second.page, title: "Second series", position: 1, count: 1 },
      );
      assert.deepEqual(
        (await stories<MyStory>("myStory", ada.id, b.id)).series,
        { page: first.page, title: "First series", position: 1, count: 1 },
      );
      const listed = await stories<{ stories: MyStory[] }>("myStories", ada.id);
      const placeOf = (id: string) =>
        listed.stories.find((x) => x.id === id)?.series?.title ?? null;
      assert.deepEqual(
        [placeOf(a.id), placeOf(b.id)],
        ["Second series", "First series"],
      );
      // Taken out, it stands in none.
      okSeries(await stories("placeStory", ada.id, b.id, null));
      assert.equal(
        (await stories<MyStory>("myStory", ada.id, b.id)).series,
        null,
      );
      okSeries(await stories("placeStory", ada.id, b.id, first.page));
      const wrong = await stories<SeriesOutcome>(
        "orderSeries",
        ada.id,
        first.page,
        [a.id, b.id],
      );
      assert.ok(!wrong.ok, "an order names exactly the series' stories");
      const mine = await stories<MySeries[]>("mySeries", ada.id);
      assert.deepEqual(
        mine.map((x) => [x.title, x.stories]),
        [
          ["Second series", 1],
          ["First series", 1],
        ],
      );
      for (const x of mine) {
        assert.ok(
          (await stories<{ ok: boolean }>("deleteSeries", ada.id, x.page)).ok,
        );
      }
    });

    void test("a deletion the PublicDomain never heard of is finished by deleting again", async () => {
      const a = await lesson("one");
      ok(await stories("share", ada.id, a.id));
      const made = okSeries(
        await stories("createSeries", ada.id, {
          title: "Half deleted",
          description: "Ada's notes, shared for a while.",
          stories: [a.id],
        }),
      );
      okSeries(await stories("shareSeries", ada.id, made.page, true));
      assert.ok((await stories("series", made.page, null)) !== null);
      // As when the studio's transaction committed and telling the
      // PublicDomain then failed (SeriesOps.run): the studio has no
      // series, and the public page still stands.
      const studio = await s.server
        .getWorker("vizmode-mcp")
        .getDurableObjectStorage("StudioDomain", { name: ada.id });
      await studio.exec(
        "DELETE FROM Series WHERE studioId = ? AND title = ?",
        ada.id,
        "Half deleted",
      );
      assert.ok((await stories("series", made.page, null)) !== null);
      // The owner deletes it again, and this time it is gone.
      assert.deepEqual(await stories("deleteSeries", ada.id, made.page), {
        ok: true,
      });
      assert.equal(await stories("series", made.page, null), null);
      assert.equal(await stories("series", made.page, ada.id), null);
      // Nobody else's deletion finishes it for them.
      assert.deepEqual(await stories("deleteSeries", eve.id, made.page), {
        ok: false,
        problems: ["There is no such series among yours."],
      });
    });

    void test("the refusals the site shows inline: a title used in any case, an empty title, another's series or story", async () => {
      const a = await lesson("one");
      const made = okSeries(
        await stories("createSeries", ada.id, { title: "Owls" }),
      );
      const again = await stories<SeriesOutcome>("createSeries", ada.id, {
        title: "OWLS",
      });
      assert.ok(!again.ok);
      assert.deepEqual(again.problems, [
        'You have a series called "OWLS" already.',
      ]);
      const other = okSeries(
        await stories("createSeries", ada.id, { title: "Pellets" }),
      );
      const renamed = await stories<SeriesOutcome>(
        "updateSeries",
        ada.id,
        other.page,
        { title: "owls" },
      );
      assert.ok(!renamed.ok);
      assert.deepEqual(renamed.problems, [
        'You have a series called "owls" already.',
      ]);
      const empty = await stories<SeriesOutcome>(
        "updateSeries",
        ada.id,
        other.page,
        { title: "  " },
      );
      assert.ok(!empty.ok);
      assert.deepEqual(empty.problems, ["A series needs a title."]);
      // Bidirectional controls and zero widths are taken out before
      // anything is weighed: no hidden twin of a title, no title of
      // controls alone, and words kept without them.
      const twin = await stories<SeriesOutcome>("createSeries", ada.id, {
        title: "O\u200Bwls\u202E",
      });
      assert.ok(!twin.ok);
      assert.deepEqual(twin.problems, [
        'You have a series called "Owls" already.',
      ]);
      const hidden = await stories<SeriesOutcome>(
        "updateSeries",
        ada.id,
        other.page,
        { title: "\u200B\u2066\u2069" },
      );
      assert.ok(!hidden.ok);
      assert.deepEqual(hidden.problems, ["A series needs a title."]);
      const worded = okSeries(
        await stories("updateSeries", ada.id, other.page, {
          title: "\uFEFFPellets, \u05E2\u05D3\u05D4",
          description: "Owl \u202Epellets\u202C.",
        }),
      );
      assert.equal(worded.title, "Pellets, \u05E2\u05D3\u05D4");
      assert.equal(worded.description, "Owl pellets.");
      // A story's rename from the site, too.
      ok(
        await stories("rename", ada.id, a.id, {
          title: "\u202ELesson \u200Bone",
        }),
      );
      assert.equal(
        (await stories<MyStory>("myStory", ada.id, a.id)).title,
        "Lesson one",
      );
      // Eve can neither add to Ada's series nor put Ada's story in hers.
      const eves = okSeries(
        await stories("createSeries", eve.id, { title: "Eve's" }),
      );
      for (const [who, story, page] of [
        [eve.id, a.id, made.page],
        [ada.id, a.id, eves.page],
      ] as const) {
        const r = await stories<SeriesOutcome>("placeStory", who, story, page);
        assert.ok(!r.ok);
        assert.match(
          r.problems[0]!,
          /^There is no such (story|series) among yours\.$/,
        );
      }
      for (const page of [made.page, other.page]) {
        assert.ok(
          (await stories<{ ok: boolean }>("deleteSeries", ada.id, page)).ok,
        );
      }
      assert.ok(
        (await stories<{ ok: boolean }>("deleteSeries", eve.id, eves.page)).ok,
      );
    });
  },
);
