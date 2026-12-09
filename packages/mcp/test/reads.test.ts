/**
 * The read model (src/reads/, src/mirror/), end to end in workerd:
 *
 * - a visitor's every read, through SiteRpc as the site binds it,
 *   reaches no Durable Object (VIZMODE_COUNT_DO counts the calls), and
 *   an owner's still reaches their own;
 * - a revision's address is kept for good, the same for anyone, and
 *   names nothing once the story leaves view;
 * - every change that takes something out of view purges the edge at
 *   once (the purge is logged here, as there is no zone to purge);
 * - a write the read model can't take is tried again until it lands,
 *   and a revocation it can't take refuses the change, half of nothing;
 * - after it all, `review reads verify` finds the read model equal to
 *   its writer, and `review reads backfill` writes it again unchanged.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { StoryContent } from "@vizmode/core/story";
import type {
  Account,
  GalleryPage,
  GalleryStory,
  MyStory,
  Outcome,
  ProfileView,
  StoryView,
} from "@vizmode/site/contract";
import type { SeriesOutcome, SeriesView } from "@vizmode/site/series";
import { runReview } from "../scripts/review.ts";
import type { SubmissionPage } from "../scripts/review.ts";
/** What a purge logs where there is no zone to purge (purge.ts). */
const PURGE_LOGGED = "vizmode purge:";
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

/** The maintainer's token, as the Worker's secret holds it. */
const TOKEN = "review-token-for-the-tests-0123456789abcdef";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Three rows of dots",
      description: "A test of the read model.",
      category: "math",
    },
    script: [
      { say: "A dot in the middle of the frame." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
  {
    script: [
      { say: "Another dot to its right." },
      { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
  {
    script: [
      { say: "And a third, quince yellow." },
      { add: { id: "c", use: "Dot", props: { at: [4, 0], color: "yellow" } } },
    ],
  },
];

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

/** The long-lived Cache-Control a revision's parts leave with. */
const PUBLISHED_FOREVER = "public, max-age=31536000, immutable";
const SHARED_FOREVER = "private, max-age=31536000, immutable";

void suite("the read model", { skip: !built && "run pnpm build first" }, () => {
  let s: Stack;
  let ada: Person;
  let eve: Person;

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
  /** A story service call's Response, as it comes. */
  const raw = (method: string, ...args: unknown[]) =>
    s.site(`/stories/${method}`, {
      method: "POST",
      body: JSON.stringify(args),
    });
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
  /** The calls into Durable Objects since the last ask, which it resets. */
  const doCalls = () => stories<Record<string, number>>("doCalls", true);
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
  const logMark = () => s.server.getLogs().length;
  /** Makes the next `n` writes to the read model fail, as D1 fails. */
  const failWrites = async (n: number) => {
    const storage = await s.server
      .getWorker("vizmode-mcp")
      .getDurableObjectStorage("PublicDomain", { name: "public" });
    await storage.exec(
      `INSERT OR REPLACE INTO MirrorState (name, value) VALUES ('fail-writes', ${n})`,
    );
  };
  /** Polls until `f` answers true, or fails after `ms`. */
  const until = async (
    what: string,
    f: () => Promise<boolean>,
    ms = 20_000,
  ) => {
    const end = Date.now() + ms;
    while (!(await f())) {
      assert.ok(Date.now() < end, `waited for ${what}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  /** A story's id, made of `steps`, voiced. */
  const made = async (steps: readonly Record<string, unknown>[]) => {
    const id = await replay(ada.client, steps);
    await narrated(ada.browser, id);
    return id;
  };
  /** Publishes a story of Ada's and approves it; its gallery id. */
  const published = async (id: string): Promise<string> => {
    ok(await stories("publish", ada.id, id, LICENSED));
    const listed = await review("list", "--json");
    const gid = (JSON.parse(listed.out) as SubmissionPage).submissions.find(
      (x) => x.storyId === id,
    )!.galleryId;
    const approved = await review("approve", gid, "--yes");
    assert.equal(approved.code, 0, approved.err);
    return gid;
  };

  // Shared across the tests, in order.
  let pub: { id: string; page: string; gid: string; revision: string };
  let link: { id: string; page: string; revision: string };
  let seriesPage: string;

  before(async () => {
    const recorded = await recordNarration(STEPS);
    s = await stack({
      speechKey: "a-key-the-network-guard-never-lets-out",
      mcpVars: {
        VIZMODE_TTS: "",
        VIZMODE_VOICE: VOICE,
        VIZMODE_MODEL: MODEL,
        VIZMODE_REVIEW_TOKEN: TOKEN,
        VIZMODE_COUNT_DO: "1",
      },
    });
    await seed(s, recorded);
    ada = await signedIn("ada.reads@example.com");
    eve = await signedIn("eve.reads@example.com");
  });

  after(async () => {
    await ada?.client.close();
    await eve?.client.close();
    await s?.server.close();
  });

  void test("a visitor's every read reaches no Durable Object, and its owner's still does", async () => {
    // A story in the gallery, one shared by link alone, and a series of
    // both, shared.
    const a = await made(STEPS.slice(0, 2));
    const gid = await published(a);
    const b = await made(STEPS.slice(0, 1));
    const bPage = ok(await stories("share", ada.id, b)).share!.shareId;
    const aPage = (await stories<MyStory>("myStory", ada.id, a)).page;
    const series = await stories<SeriesOutcome>("createSeries", ada.id, {
      title: "Dots, in order",
      description: "Two stories of dots.",
      category: "math",
      stories: [a, b],
    });
    assert.ok(series.ok, JSON.stringify(series));
    seriesPage = series.series.page;
    const shared = await stories<SeriesOutcome>(
      "shareSeries",
      ada.id,
      seriesPage,
      true,
    );
    assert.ok(shared.ok, JSON.stringify(shared));
    const { handle } = await stories<Account>("account", ada.id);

    // What a visitor's page names: the revision each plays.
    const aView = await stories<StoryView>("story", aPage, null);
    const bView = await stories<StoryView>("story", bPage, null);
    assert.ok(aView.access === "published", aView.access);
    assert.ok(bView.access === "shared" && bView.revision !== null);
    assert.equal(
      bView.story.title,
      "Three rows of dots",
      "the snapshot's words, kept as it was shared",
    );
    pub = { id: a, page: aPage, gid, revision: aView.revision };
    link = { id: b, page: bPage, revision: bView.revision };
    const content = (await (
      await raw("revision", aPage, pub.revision, "story")
    ).json()) as StoryContent;
    const key = content.beats[0]!.lines[0]!.audio!;

    await doCalls();
    // Everything a visitor's page, its parts, the gallery, a profile
    // and a series read, signed in or not.
    for (const who of [null, eve.id]) {
      await stories("story", aPage, who);
      await stories("story", bPage, who);
      await stories("series", seriesPage, who);
    }
    for (const part of ["story", "poster", "poster-light", "card"]) {
      assert.equal(
        (await raw("media", { gallery: gid }, part)).status,
        200,
        part,
      );
      assert.equal(
        (await raw("media", { share: bPage }, part)).status,
        200,
        part,
      );
    }
    for (const part of ["story", "poster", "poster-light", "card", "fork"]) {
      assert.equal(
        (await raw("revision", aPage, pub.revision, part)).status,
        200,
        part,
      );
      assert.equal(
        (await raw("revision", bPage, link.revision, part)).status,
        200,
        part,
      );
    }
    assert.equal(
      (await raw("revisionAsset", aPage, pub.revision, key)).status,
      200,
    );
    assert.equal((await raw("asset", { gallery: gid }, key)).status, 200);
    assert.equal((await raw("media", { share: bPage }, "fork")).status, 200);
    const browsed = await stories<GalleryPage>("listGallery", {});
    assert.ok(browsed.stories.length > 0);
    const searched = await stories<GalleryPage>("listGallery", { q: "dots" });
    assert.ok(searched.stories.some((c) => c.kind === "story" && c.id === gid));
    await stories("listGallery", { sort: "top", category: "math" });
    await stories("listGallery", { sort: "newest" });
    assert.ok(
      (await stories<GalleryStory | null>("galleryStory", gid)) !== null,
    );
    assert.ok((await stories("sharedStory", bPage)) !== null);
    const profile = await stories<ProfileView>("profile", handle);
    assert.equal(profile?.kind, "profile");
    assert.equal((await raw("seriesCard", seriesPage)).status, 200);
    assert.deepEqual(await doCalls(), {}, "no Durable Object");

    // The owner's own page still reads their own story, as it stands.
    const own = await stories<StoryView>("story", aPage, ada.id);
    assert.equal(own.access, "owner");
    const counted = await doCalls();
    assert.ok((counted["StudioDomain"] ?? 0) > 0, JSON.stringify(counted));
    assert.equal(counted["PublicDomain"] ?? 0, 0, "but not the PublicDomain");
    assert.deepEqual(refused(s.server), []);
  });

  void test("a revision's address is kept for good, the same for anyone, and names nothing once the story leaves view", async () => {
    const first = await raw("revision", pub.page, pub.revision, "story");
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("cache-control"), PUBLISHED_FOREVER);
    assert.equal(((await first.json()) as StoryContent).beats.length, 2);
    const snap = await raw("revision", link.page, link.revision, "story");
    assert.equal(snap.status, 200);
    assert.equal(snap.headers.get("cache-control"), SHARED_FOREVER);
    await snap.body?.cancel();
    // A revision no one is shown, and one of another story, are nothing.
    assert.equal(
      await (await raw("revision", pub.page, "made-up", "story")).json(),
      null,
    );
    assert.equal(
      await (await raw("revision", pub.page, link.revision, "story")).json(),
      null,
    );

    // A change approved: its revision plays, and the one before is gone.
    await replay(ada.client, [{ ...STEPS[2], session: pub.id }]);
    await narrated(ada.browser, pub.id);
    ok(await stories("publish", ada.id, pub.id, LICENSED));
    const from = logMark();
    const approved = await review("approve", pub.gid, "--yes");
    assert.equal(approved.code, 0, approved.err);
    // Its page and every list leave the edge, so the new revision shows.
    const purged = purgedSince(from);
    assert.ok(purged.has(`p:${pub.page}`) && purged.has("lists"));
    const now = await stories<StoryView>("story", pub.page, null);
    assert.ok(now.access === "published" && now.revision !== pub.revision);
    assert.equal(
      await (await raw("revision", pub.page, pub.revision, "story")).json(),
      null,
      "the revision approved before",
    );
    const next = await raw("revision", pub.page, now.revision, "story");
    assert.equal(((await next.json()) as StoryContent).beats.length, 3);
    pub = { ...pub, revision: now.revision };

    // The shared story's snapshot follows it as it changes; the newest
    // few stay playable, for a page loaded a moment before.
    await replay(ada.client, [{ ...STEPS[1], session: link.id }]);
    await narrated(ada.browser, link.id);
    let moved = link.revision;
    await until("the shared story's new snapshot", async () => {
      const v = await stories<StoryView>("story", link.page, null);
      moved = v.access === "shared" ? (v.revision ?? moved) : moved;
      return moved !== link.revision;
    });
    assert.equal(
      (await raw("revision", link.page, link.revision, "story")).status,
      200,
    );
    link = { ...link, revision: moved };
  });

  void test("every change that takes something out of view purges the edge at once", async () => {
    // Unsharing a story: its page, and its series' panel.
    let from = logMark();
    ok(await stories("unshare", ada.id, link.id));
    let purged = purgedSince(from);
    assert.ok(purged.has(`p:${link.page}`), [...purged].join(" "));
    assert.ok(purged.has(`s:${seriesPage}`), [...purged].join(" "));
    assert.equal(await stories("story", link.page, null), null, "at once");
    assert.equal(
      await (await raw("revision", link.page, link.revision, "story")).json(),
      null,
    );

    // Unsharing the series.
    from = logMark();
    const unshared = await stories<SeriesOutcome>(
      "shareSeries",
      ada.id,
      seriesPage,
      false,
    );
    assert.ok(unshared.ok);
    purged = purgedSince(from);
    assert.ok(purged.has(`s:${seriesPage}`), [...purged].join(" "));
    assert.equal(
      await stories<SeriesView | null>("series", seriesPage, null),
      null,
    );

    // Changing a handle: the old one's page and bylines, and the new's.
    const before = (await stories<Account>("account", ada.id)).handle;
    from = logMark();
    const changed = await stories<{ ok: boolean }>(
      "changeHandle",
      ada.id,
      "ada-reads-renamed",
    );
    assert.ok(changed.ok, JSON.stringify(changed));
    purged = purgedSince(from);
    assert.ok(purged.has(`h:${before}`) && purged.has("h:ada-reads-renamed"));

    // Taking a story out of the gallery: its page and every list.
    from = logMark();
    ok(await stories("unpublish", ada.id, pub.id));
    purged = purgedSince(from);
    assert.ok(purged.has(`p:${pub.page}`) && purged.has("lists"));
    assert.equal(await stories("galleryStory", pub.gid), null);
    assert.equal(
      await (await raw("revision", pub.page, pub.revision, "story")).json(),
      null,
    );

    // Deleting a story shared by link.
    const c = await made(STEPS.slice(0, 1));
    const cPage = ok(await stories("share", ada.id, c)).share!.shareId;
    assert.equal(
      (await stories<StoryView>("story", cPage, null)).access,
      "shared",
    );
    from = logMark();
    assert.deepEqual(await stories("deleteStory", ada.id, c), { ok: true });
    assert.ok(purgedSince(from).has(`p:${cPage}`));
    assert.equal(await stories("story", cPage, null), null);

    // Deleting an account: every page of theirs.
    const zed = await signedIn("zed.reads@example.com");
    const z = await replay(zed.client, STEPS.slice(0, 1));
    await narrated(zed.browser, z);
    const zPage = ok(await stories("share", zed.id, z)).share!.shareId;
    from = logMark();
    const deleted = await stories<{ ok: boolean }>("deleteAccount", zed.id);
    assert.ok(deleted.ok, JSON.stringify(deleted));
    assert.ok(purgedSince(from).has(`p:${zPage}`));
    assert.equal(await stories("story", zPage, null), null);
    await zed.client.close();
  });

  void test("a write the read model can't take is tried again until it lands", async () => {
    const d = await made(STEPS.slice(0, 1));
    await failWrites(2);
    const page = ok(await stories("share", ada.id, d)).share!.shareId;
    // Shared, and told so, though the read model has not caught up: the
    // alarm tries again, backing off, until it has.
    await until("the share to reach the read model", async () => {
      const v = await stories<StoryView | null>("story", page, null);
      return v?.access === "shared" && v.revision !== null;
    });
    await until("the outbox to empty", async () => {
      const r = await review("reads", "--json");
      const w = JSON.parse(r.out) as { dirty: number };
      return w.dirty === 0;
    });
  });

  void test("a revocation the read model can't take refuses the change, and changes nothing", async () => {
    const e = await made(STEPS.slice(0, 1));
    const page = ok(await stories("share", ada.id, e)).share!.shareId;
    await failWrites(1);
    const refusedNow = await raw("unshare", ada.id, e);
    assert.notEqual(refusedNow.status, 200, "refused");
    await refusedNow.body?.cancel();
    // Still shared, in the writer and in the read model alike.
    assert.ok((await stories<MyStory>("myStory", ada.id, e)).share !== null);
    assert.equal(
      (await stories<StoryView>("story", page, null)).access,
      "shared",
    );
    // Asked again, it goes, at once.
    ok(await stories("unshare", ada.id, e));
    assert.equal(await stories("story", page, null), null);
  });

  void test("the read model equals its writer, by `review reads verify`, and the backfill writes it again unchanged", async () => {
    // A vote, so votes are mirrored too.
    const f = await made(STEPS.slice(0, 1));
    const fPage = ok(await stories("share", ada.id, f)).share!.shareId;
    const voted = await stories<{ ok: boolean }>("vote", eve.id, fPage, "up");
    assert.ok(voted.ok, JSON.stringify(voted));
    const seen = await stories<StoryView>("story", fPage, eve.id);
    assert.ok(
      seen.access !== "owner" && seen.vote === "up",
      "her own vote, at once",
    );

    const verified = await review("reads", "verify");
    assert.equal(
      verified.code,
      0,
      verified.out +
        verified.err +
        s.server
          .getLogs()
          .map((l) => JSON.stringify(l))
          .filter((l) => /rror/.test(l))
          .slice(-5)
          .join(" | "),
    );
    assert.match(verified.out, / 0 differ;/);
    const backfilled = await review("reads", "backfill", "--yes");
    assert.equal(backfilled.code, 0, backfilled.err);
    assert.match(backfilled.out, /waiting: 0 entities/);
    const again = await review("reads", "verify");
    assert.equal(again.code, 0, again.out + again.err);
    assert.equal((await review("reads", "backfill")).code, 2, "needs --yes");
    assert.deepEqual(refused(s.server), []);
  });
});
