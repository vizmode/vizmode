/**
 * The maintainer's import into a curated story (review-ops.ts's
 * importInto), and a curated series' words (review-series.ts), end to
 * end in workerd through `review` as the maintainer runs it:
 *
 * - `--dry-run` says what would change and changes nothing;
 * - the new revision keeps the story's id, page, gallery id, votes,
 *   views, series, category, license and credit;
 * - it waits in review as a change while the approved version stays in
 *   the gallery and at its revision's address; approved, it plays at a
 *   new revision's address, the read model follows, and the edge's
 *   tags are purged;
 * - a story not of the curated studio, an unknown id and a session
 *   whose lines are not all voiced are refused;
 * - `review series words` sends a curated series' new words to review,
 *   the approved words shown until they are approved, and refuses
 *   another person's series.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { publicStory } from "@vizmode/core";
import type { StoryContent } from "@vizmode/core/story";
import type {
  GalleryPage,
  GalleryStory,
  Outcome,
  StoryView,
  VoteOutcome,
} from "@vizmode/site/contract";
import type { SeriesOutcome, SeriesView } from "@vizmode/site/series";
import { runReview } from "../scripts/review.ts";
import type { Submission, SubmissionPage } from "../scripts/review.ts";
import type { SeriesShown } from "../scripts/review-series.ts";
import { FileStore } from "../../host-local/src/store.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  recordSession,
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

/** The maintainer's token, as the Worker's secret holds it. */
const TOKEN = "review-token-for-import-into-0123456789abcdef";

/** What a purge logs where there is no zone to purge (purge.ts). */
const PURGE_LOGGED = "vizmode purge:";

/** A browser a view counts from. */
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

const FIRST: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "How VizMode draws a dot",
      description: "The first revision: two beats.",
    },
    script: [
      { say: "A dot appears in the middle." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
  {
    script: [
      { say: "Another joins it on the right." },
      { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
];

/** The new revision: three beats, new words, and a shelf of its own. */
const SECOND: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "How VizMode draws dots",
      description: "The second revision: three beats, one of them new.",
      category: "math",
    },
    script: [
      { say: "A dot appears in the middle." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
  {
    script: [
      { say: "Another joins it on the right." },
      { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
  {
    script: [
      { say: "And a third, marigold, completes the row." },
      { add: { id: "c", use: "Dot", props: { at: [4, 0], color: "yellow" } } },
    ],
  },
];

/**
 * The first revision with its two beats kept and changed: the first's
 * dot moved with its line as it was, the second's line reworded.
 */
const REWORDED: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "How VizMode draws a dot",
      description: "The first revision: two beats.",
    },
    script: [
      { say: "A dot appears in the middle." },
      { add: { id: "a", use: "Dot", props: { at: [0, 1] } } },
    ],
  },
  {
    script: [
      { say: "Another joins it, on the left this time." },
      { add: { id: "b", use: "Dot", props: { at: [-2, 0] } } },
    ],
  },
];

const OTHER: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "How VizMode draws a line",
      description: "A second curated story, for a series.",
    },
    script: [
      { say: "A line from left to right." },
      { add: { id: "l", use: "Dot", props: { at: [1, 1] } } },
    ],
  },
];

/** A person's story, published, whose gallery id --into refuses. */
const THEIRS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Ada's own dot",
      description: "A person's story, not the curated studio's.",
      category: "math",
    },
    script: [
      { say: "A dot of Ada's own." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
];

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

void suite(
  "an import into a curated story, and a curated series' words",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let home: string;
    let ada: Person;
    let eve: Person;

    const review = async (...argv: string[]) => {
      let out = "";
      let err = "";
      const code = await runReview(argv, {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (err += t),
        sessions: home,
      });
      return { code, out, err };
    };
    /** A story service call, as the site makes it. */
    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await raw(method, ...args);
      assert.equal(
        r.status,
        200,
        `${method}: ${r.status} ${r.status === 200 ? "" : await r.text()}`,
      );
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    const raw = (method: string, ...args: unknown[]) =>
      s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email, true, "claude-ai");
      const first = (await call(p.client, "scene_get")).text;
      const named = /^session: ([\w-]+)$/m.exec(first)![1]!;
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      return { ...p, id: token.split(".")[0]! };
    };
    const shown = async (id: string): Promise<Submission> => {
      const r = await review("show", id, "--json");
      assert.equal(r.code, 0, r.err);
      return JSON.parse(r.out) as Submission;
    };
    const imported = (out: string): string => {
      const gid = /^([\w-]{12}) {2}in-review/m.exec(out)?.[1];
      assert.ok(gid !== undefined, out);
      return gid;
    };
    /** Every tag purged since `from` lines of the log (purge-ops.ts logs them). */
    const purgedSince = (from: number): Set<string> =>
      new Set(
        s.server
          .getLogs()
          .slice(from)
          .map((l) => JSON.stringify(l))
          .flatMap((l) => {
            const at = l.indexOf(PURGE_LOGGED);
            return at < 0
              ? []
              : l
                  .slice(at + PURGE_LOGGED.length)
                  .split(/["\\]/)[0]!
                  .trim()
                  .split(" ");
          }),
      );
    const settled = async (what: string, done: () => Promise<boolean>) => {
      const end = Date.now() + 20_000;
      while (!(await done())) {
        assert.ok(Date.now() < end, `waited for ${what}`);
        await new Promise((r) => setTimeout(r, 200));
      }
    };

    // Shared across the tests, in order.
    let gid: string;
    let page: string;
    let storyId: string;
    let revision: string;
    let other: string;
    let seriesPage: string;
    let theirs: string;
    let adaStory: string;

    before(async () => {
      home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-into-"));
      await recordSession(FIRST, home, "dots-1");
      await recordSession(SECOND, home, "dots-2");
      await recordSession(REWORDED, home, "dots-reworded");
      await recordSession(OTHER, home, "line");
      // The second revision with one line's voice taken away.
      const silent = await new FileStore("dots-2", home).load();
      delete (silent!.beats[2]!.lines[0] as { audio?: string }).audio;
      await new FileStore("dots-silent", home).save({
        ...silent!,
        id: "dots-silent",
      });
      const recorded = await recordNarration(THEIRS);
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
          VIZMODE_REVIEW_TOKEN: TOKEN,
          // The agent's fixture, so auto mode can be set; in shadow,
          // the default, it records verdicts and decides nothing.
          VIZMODE_REVIEWER: "fixture",
          // Views are counted as the gallery is ranked: in a moment.
          VIZMODE_RANK_EVERY_MS: "300",
        },
      });
      await seed(s, recorded);
      ada = await signedIn("ada.into@example.com");
      eve = await signedIn("eve.into@example.com");
    });

    after(async () => {
      await ada?.client.close();
      await eve?.client.close();
      await s?.server.close();
      await fs.rm(home, { recursive: true, force: true });
    });

    void test("a curated story is imported, approved, voted on, viewed and put in a series", async () => {
      const first = await review(
        "import",
        "dots-1",
        "--category",
        "science",
        "--license",
        "by-sa",
        "--credit",
        "The Dot Club",
        "--yes",
      );
      assert.equal(first.code, 0, first.err);
      gid = imported(first.out);
      assert.equal((await review("approve", gid, "--yes")).code, 0);
      const line = await review(
        "import",
        "line",
        "--category",
        "science",
        "--yes",
      );
      assert.equal(line.code, 0, line.err);
      other = imported(line.out);
      assert.equal((await review("approve", other, "--yes")).code, 0);

      const card = await stories<GalleryStory>("galleryStory", gid);
      page = card.page;
      storyId = (await shown(gid)).storyId;
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "published");
      revision = view.revision;

      const voted = await stories<VoteOutcome>("vote", eve.id, page, "up");
      assert.ok(voted.ok, JSON.stringify(voted));
      await stories(
        "view",
        page,
        { address: "203.0.113.20", agent: CHROME },
        null,
      );
      await settled(
        "a view",
        async () =>
          (await stories<GalleryStory>("galleryStory", gid)).views === 1,
      );

      const made = await review(
        "series",
        "create",
        "--title",
        "How VizMode works",
        "--description",
        "A series of two curated stories.",
        gid,
        other,
        "--json",
        "--yes",
      );
      assert.equal(made.code, 0, made.err);
      seriesPage = (
        JSON.parse(made.out.split("\nin review")[0]!) as SeriesShown
      ).page;
      assert.equal((await review("approve", seriesPage, "--yes")).code, 0);

      // A person's story in the gallery, for --into to refuse.
      adaStory = await replay(ada.client, THEIRS);
      await narrated(ada.browser, adaStory);
      const published = await stories<Outcome>(
        "publish",
        ada.id,
        adaStory,
        LICENSED,
      );
      assert.ok(published.ok, JSON.stringify(published));
      const listed = JSON.parse(
        (await review("list", "--json")).out,
      ) as SubmissionPage;
      theirs = listed.submissions.find(
        (x) => x.storyId === adaStory,
      )!.galleryId;
      assert.equal((await review("approve", theirs, "--yes")).code, 0);
    });

    void test("refuses a story not of the curated studio, an unknown id, and lines without voice, changing nothing", async () => {
      const person = await review(
        "import",
        "dots-2",
        "--into",
        theirs,
        "--yes",
      );
      assert.equal(person.code, 1);
      assert.match(person.err, /refused \(400\): .* is not a curated story/);
      const dry = await review(
        "import",
        "dots-2",
        "--into",
        theirs,
        "--dry-run",
      );
      assert.equal(dry.code, 1, "a dry run is refused alike");
      const unknown = await review(
        "import",
        "dots-2",
        "--into",
        "nosuchstory0",
        "--yes",
      );
      assert.equal(unknown.code, 1);
      assert.match(unknown.err, /refused \(404\): no story has the gallery id/);
      const silent = await review(
        "import",
        "dots-silent",
        "--into",
        gid,
        "--yes",
      );
      assert.equal(silent.code, 1);
      assert.match(silent.err, /can't go to the gallery: .*has no voice/);
      // Sent anyway, the service refuses it too.
      const record = await new FileStore("dots-silent", home).load();
      const r = await s.fetch(`${MCP}/review/import`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ story: publicStory(record!), into: gid }),
      });
      assert.equal(r.status, 400);
      assert.match(await r.text(), /no audio/);
      // Usage: --again is a new story's, --dry-run an import --into's.
      assert.equal(
        (await review("import", "dots-2", "--into", gid, "--again", "--yes"))
          .code,
        2,
      );
      assert.equal((await review("import", "dots-2", "--dry-run")).code, 2);
      assert.equal((await review("import", "dots-2", "--into", gid)).code, 2);

      for (const id of [gid, theirs]) {
        const s0 = await shown(id);
        assert.equal(s0.state, "published");
        assert.equal(s0.target, "story", "no change waits");
      }
      assert.equal(
        (await stories<GalleryStory>("galleryStory", theirs)).title,
        "Ada's own dot",
      );
    });

    void test("a dry run says what would change, and changes nothing", async () => {
      const dry = await review("import", "dots-2", "--into", gid, "--dry-run");
      assert.equal(dry.code, 0, dry.err);
      assert.match(
        dry.out,
        new RegExp(`^dry run, nothing written: ${gid} \\(published\\)`),
      );
      assert.match(dry.out, /^beats: 2 → 3, 1 added$/m);
      assert.match(dry.out, /^lines new or rewritten: 1 of 3$/m);
      assert.match(dry.out, /^lines voiced: 3 of 3$/m);
      assert.match(
        dry.out,
        /^title:\n {2}- How VizMode draws a dot\n {2}\+ How VizMode draws dots$/m,
      );
      assert.match(
        dry.out,
        /^description:\n {2}- The first revision: two beats\.\n {2}\+ The second revision/m,
      );
      // The session's own shelf is not the story's: it stays.
      assert.match(dry.out, /^category: unchanged, science$/m);
      assert.match(
        dry.out,
        /^license: unchanged, CC BY-SA 4\.0 by The Dot Club$/m,
      );
      assert.match(
        dry.out,
        /would wait in review as a change; the gallery and its page show the approved version until it is approved, by you$/m,
      );
      // The same count of beats, two of them changed: never "unchanged".
      const reworded = await review(
        "import",
        "dots-reworded",
        "--into",
        gid,
        "--dry-run",
      );
      assert.equal(reworded.code, 0, reworded.err);
      assert.match(reworded.out, /^beats: 2, 2 changed$/m);
      assert.match(reworded.out, /^lines new or rewritten: 1 of 2$/m);
      // The first revision itself changes nothing.
      const same = await review("import", "dots-1", "--into", gid, "--dry-run");
      assert.match(same.out, /^beats: unchanged, 2$/m);
      assert.match(same.out, /^lines new or rewritten: 0 of 2$/m);
      // In auto mode, the agent approves, as the last line says.
      assert.equal(
        (await review("agent", "mode", "auto", "--yes")).code,
        0,
        "the stack's reviewer runs as a fixture",
      );
      const auto = await review("import", "dots-2", "--into", gid, "--dry-run");
      assert.match(
        auto.out,
        /until it is approved, by the review agent in auto mode, which approves only when every check passes, else holds it for you$/m,
      );
      assert.equal((await review("agent", "mode", "shadow", "--yes")).code, 0);
      const moved = await review(
        "import",
        "dots-2",
        "--into",
        gid,
        "--category",
        "math",
        "--credit",
        "VizMode",
        "--dry-run",
      );
      assert.match(moved.out, /^category: science → math$/m);
      assert.match(
        moved.out,
        /^license: CC BY-SA 4\.0 by The Dot Club → CC BY-SA 4\.0 by VizMode$/m,
      );

      const after = await shown(gid);
      assert.equal(after.target, "story", "no change waits");
      assert.equal(after.entry.beats, 2);
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "published" && view.revision === revision);
    });

    void test("the new revision waits in review as a change, the approved version still served", async () => {
      const sent = await review("import", "dots-2", "--into", gid, "--yes");
      assert.equal(sent.code, 0, sent.err);
      assert.match(
        sent.out,
        new RegExp(
          `^${gid} {2}in-review {2}science {2}CC BY-SA 4\\.0 by The Dot Club {2}"How VizMode draws dots".* · a change to the published story: content, title, description, narration$`,
          "m",
        ),
      );
      assert.match(
        sent.out,
        new RegExp(
          `the gallery and its page show the approved version until it is approved\\. Approving it is yours: review approve ${gid} --yes$`,
          "m",
        ),
      );

      const change = await shown(gid);
      assert.equal(change.target, "change");
      assert.equal(change.storyId, storyId, "the same story");
      assert.equal(change.galleryId, gid, "the same gallery id");
      assert.equal(change.entry.beats, 3);
      assert.equal(change.prepared, true, "ready to decide on");
      const own = await review("show", gid, "--story", "--json");
      assert.equal((JSON.parse(own.out) as Submission).state, "published");

      // Visitors see the approved version, at its own address.
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "published");
      assert.equal(view.revision, revision);
      assert.equal(view.story.title, "How VizMode draws a dot");
      const content = await raw("revision", page, revision, "story");
      assert.equal(((await content.json()) as StoryContent).beats.length, 2);
      assert.equal(
        (await stories<GalleryStory>("galleryStory", gid)).title,
        "How VizMode draws a dot",
      );
      assert.equal(
        (await stories<GalleryPage>("listGallery", { q: "marigold" })).total,
        0,
        "its new words are not searchable before approval",
      );
      // A dry run now weighs against the approved version, and names
      // the change it would replace.
      const again = await review(
        "import",
        "dots-2",
        "--into",
        gid,
        "--dry-run",
      );
      assert.match(
        again.out,
        /\(published, a change in-review waiting, which this replaces\)/,
      );
      assert.match(again.out, /^beats: 2 → 3, 1 added$/m);
    });

    void test("approved, it plays at a new revision's address, keeping its ids, votes, views and series, mirrored and purged", async () => {
      const from = s.server.getLogs().length;
      const approved = await review("approve", gid, "--yes");
      assert.equal(approved.code, 0, approved.err);

      const purged = purgedSince(from);
      assert.ok(
        purged.has(`p:${page}`) && purged.has("lists"),
        [...purged].join(" "),
      );

      const view = await stories<StoryView>("story", page, eve.id);
      assert.ok(view.access === "published");
      assert.notEqual(view.revision, revision, "a new revision's address");
      assert.equal(view.story.id, gid);
      assert.equal(view.story.title, "How VizMode draws dots");
      assert.equal(view.story.beats, 3);
      assert.equal(view.story.category, "science");
      assert.deepEqual(view.story.license, {
        id: "by-sa",
        version: "4.0",
        credit: "The Dot Club",
      });
      assert.equal(view.vote, "up", "Eve's vote stays");
      assert.equal(view.story.views, 1, "its views stay");
      const next = await raw("revision", page, view.revision, "story");
      assert.equal(((await next.json()) as StoryContent).beats.length, 3);
      assert.equal(
        await (await raw("revision", page, revision, "story")).json(),
        null,
        "the revision approved before is no longer served",
      );
      const found = await stories<GalleryPage>("listGallery", {
        q: "marigold",
      });
      assert.deepEqual(
        found.stories.map((c) => c.id),
        [gid],
      );

      const story = await shown(gid);
      assert.equal(story.storyId, storyId);
      assert.equal(story.target, "story", "nothing waits now");

      // Its series still holds it, first, under the same gallery id.
      const series = await stories<SeriesView>("series", seriesPage, null);
      assert.deepEqual(
        series.stories.map((x) => x.galleryId),
        [gid, other],
      );
      assert.equal(series.stories[0]!.title, "How VizMode draws dots");

      // The read model equals its writer.
      const verify = await review("reads", "verify");
      assert.equal(verify.code, 0, verify.out + verify.err);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a curated series' words go to review, the approved words shown until approved", async () => {
      const none = await review("series", "words", seriesPage, "--yes");
      assert.equal(none.code, 2, "a title or a description");
      const unsure = await review(
        "series",
        "words",
        seriesPage,
        "--title",
        "How VizMode works, in two parts",
      );
      assert.equal(unsure.code, 2, "writes need --yes");

      const sent = await review(
        "series",
        "words",
        seriesPage,
        "--title",
        "How VizMode works, in two parts",
        "--description",
        "Dots, then a line.",
        "--yes",
      );
      assert.equal(sent.code, 0, sent.err);
      assert.match(sent.out, /new words for the published series, in-review/);
      assert.match(sent.out, new RegExp(`review approve ${seriesPage} --yes`));
      const before = await stories<SeriesView>("series", seriesPage, null);
      assert.equal(before.title, "How VizMode works");
      assert.equal(before.description, "A series of two curated stories.");

      const from = s.server.getLogs().length;
      assert.equal((await review("approve", seriesPage, "--yes")).code, 0);
      assert.ok(purgedSince(from).has(`s:${seriesPage}`));
      const now = await stories<SeriesView>("series", seriesPage, null);
      assert.equal(now.title, "How VizMode works, in two parts");
      assert.equal(now.description, "Dots, then a line.");
      assert.deepEqual(
        now.stories.map((x) => x.galleryId),
        [gid, other],
      );

      // A person's series is not the maintainer's to word.
      const made = await stories<SeriesOutcome>("createSeries", ada.id, {
        title: "Ada's dots",
        description: "Hers.",
        category: "math",
        stories: [adaStory],
      });
      assert.ok(made.ok, JSON.stringify(made));
      const hers = await review(
        "series",
        "words",
        made.series.page,
        "--title",
        "Mine now",
        "--yes",
      );
      assert.equal(hers.code, 1);
      assert.match(hers.err, /refused \(404\)/);
      const verify = await review("reads", "verify");
      assert.equal(verify.code, 0, verify.out + verify.err);
    });
  },
);
