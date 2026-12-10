/**
 * A person's account, end to end in workerd, through SiteRpc as the
 * site binds it: the handle they are given as they first sign in, the
 * one index of handles under a crowd claiming one handle at once, a
 * changed handle leading on and held, "Shared by @handle" on their
 * stories, their public page, the name they are credited by, and
 * deleting the account, after which nothing of theirs is left and
 * nothing public names them. Most of it is attack: another Worker, a
 * crowd racing for a handle, a reserved or malformed one asked for past
 * the site's own check, another person's held handle, and R2 searched
 * for anything of the deleted person's.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type {
  Account,
  AccountOutcome,
  Deletion,
  HandleCheck,
  MyStory,
  MyStoryPage,
  Outcome,
  ProfileView,
  StoryView,
} from "@vizmode/site/contract";
import { HANDLE_HOLD_DAYS, handleProblem } from "@vizmode/site/handles";
import { runReview } from "../scripts/review.ts";
import type { SubmissionPage } from "../scripts/review.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  rowsOf,
  seed,
} from "./narration.ts";
import type { Recorded } from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  MCP,
  built,
  call,
  person,
  refused,
  sessionOf,
  afterPrepared,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-account-tests-0123456789";

function steps(title: string, say: string) {
  return [
    {
      story: {
        title,
        description: `A test of accounts: ${title}.`,
        category: "math",
      },
      script: [
        { say },
        { add: { id: "d", use: "Dot", props: { at: [0, 0] } } },
      ],
    },
  ];
}

const PUBLISHED = steps(
  "Ada's published story",
  "A dot Ada put in the gallery.",
);
const SHARED = steps("Ada's shared story", "A dot Ada shared only by link.");
const PRIVATE = steps("Ada's private story", "A dot nobody but Ada has seen.");
const LINS_PUBLISHED = steps("Lin's published", "Lin published this dot.");
const LINS_SHARED = steps("Lin's shared", "Lin shared this dot by link.");
const MAYS_PUBLISHED = steps(
  "May's published",
  "May put this dot in the gallery.",
);
const MAYS_IN_REVIEW = steps("May's in review", "May sent this dot to review.");
const MAYS_SERIES = steps("May's series lesson", "May's series has this dot.");

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

interface Bucket {
  list(options: { prefix?: string; cursor?: string }): Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
}

void suite(
  "accounts and handles",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(
        r.status,
        200,
        `${method}: ${r.status} ${await r.clone().text()}`,
      );
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    const review = async (...argv: string[]) => {
      let out = "";
      const code = await runReview(argv, {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (out += t),
      });
      assert.equal(code, 0, out);
      return out;
    };
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email, true, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
      await viewPage(p.browser, `/s/${named}`);
      const id = (p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "").split(
        ".",
      )[0]!;
      assert.match(id, /^[0-9a-f]{32}$/);
      return { ...p, id };
    };
    const ok = (o: Outcome): MyStory => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.story;
    };
    const okAccount = (o: AccountOutcome): Account => {
      assert.ok(o.ok, JSON.stringify(o));
      return o.account;
    };
    const publish = async (p: Person, id: string, credit: string) => {
      ok(await stories("publish", p.id, id, { license: "by", credit }));
      const listed = JSON.parse(
        await review("list", "--json"),
      ) as SubmissionPage;
      const gid = listed.submissions.find((x) => x.storyId === id)!.galleryId;
      await review("approve", gid, "--yes");
      return gid;
    };
    const bucketKeys = async (): Promise<string[]> => {
      const env = await s.server
        .getWorker<{ media: Bucket }>("vizmode-mcp")
        .getEnv();
      const keys: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await env.media.list(
          cursor === undefined ? {} : { cursor },
        );
        keys.push(...page.objects.map((o) => o.key));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor !== undefined);
      return keys;
    };

    before(async () => {
      const recorded = new Map<string, Recorded>();
      for (const set of [
        PUBLISHED,
        SHARED,
        PRIVATE,
        LINS_PUBLISHED,
        LINS_SHARED,
        MAYS_PUBLISHED,
        MAYS_IN_REVIEW,
        MAYS_SERIES,
      ]) {
        for (const [k, v] of await recordNarration(set)) {
          recorded.set(k, v);
        }
      }
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
          VIZMODE_REVIEW_TOKEN: TOKEN,
        },
      });
      await seed(s, recorded);
    });

    after(async () => {
      await s?.server.close();
    });

    void test("a person is given a neutral handle as they first sign in, and only the site may ask", async () => {
      const grace = await signedIn("grace.hopper@example.com");
      const handle = await stories<string>("handleOf", grace.id);
      assert.equal(handleProblem(handle), null);
      assert.match(handle, /^[a-z]+-[a-z]+-\d{3}$/);
      assert.doesNotMatch(handle, /grace|hopper|example/);
      const account = await stories<Account>("account", grace.id);
      assert.equal(account.handle, handle);
      assert.equal(account.credit, null);
      assert.equal(account.profile, false);
      assert.deepEqual(account.previous, []);

      for (const method of [
        "handleOf",
        "account",
        "changeHandle",
        "deleteAccount",
        "profile",
      ]) {
        const r = await s.site(`/stranger-stories/${method}`, {
          method: "POST",
          body: JSON.stringify([grace.id, "taken-by-stranger"]),
        });
        assert.equal(r.status, 403, method);
        assert.match(await r.text(), /not a caller/, method);
      }
      for (const bad of ["../x", "A".repeat(32), "", "x"]) {
        const r = await s.site("/stories/deleteAccount", {
          method: "POST",
          body: JSON.stringify([bad]),
        });
        assert.equal(r.status, 403, `a person id: ${bad}`);
        assert.match(await r.text(), /not a person id/);
      }
      assert.equal(
        await stories<string>("handleOf", grace.id),
        handle,
        "unchanged",
      );
    });

    void test("of a crowd asking for one handle at the same moment, exactly one has it", async () => {
      const crowd = Array.from({ length: 16 }, (_, i) =>
        i.toString(16).padStart(2, "0").repeat(16),
      );
      const answers = await Promise.all(
        crowd.map((id) =>
          stories<AccountOutcome>("changeHandle", id, "the-one"),
        ),
      );
      const won = answers.filter((a) => a.ok);
      assert.equal(won.length, 1, JSON.stringify(answers));
      for (const a of answers.filter((x) => !x.ok)) {
        assert.deepEqual(a, { ok: false, problems: ["That handle is taken."] });
      }
      const winner = crowd[answers.findIndex((a) => a.ok)]!;
      assert.equal(await stories<string>("handleOf", winner), "the-one");
      for (const id of crowd.filter((x) => x !== winner)) {
        assert.notEqual(await stories<string>("handleOf", id), "the-one");
      }
    });

    void test("the index refuses a malformed or reserved handle the site would never send", async () => {
      const id = "c".repeat(32);
      for (const bad of [
        "Admin",
        "admin",
        "vizmode",
        "a",
        "-x-",
        "x__y",
        "a".repeat(40),
        "@ada",
      ]) {
        const r = await stories<AccountOutcome>("changeHandle", id, bad);
        assert.equal(r.ok, false, bad);
        const c = await stories<HandleCheck>("checkHandle", id, bad);
        assert.equal(c.ok, false, bad);
      }
      const typed = await s.site("/stories/changeHandle", {
        method: "POST",
        body: JSON.stringify([id, { handle: "object" }]),
      });
      assert.deepEqual(await typed.json(), {
        ok: false,
        problems: ["Choose a handle."],
      });
    });

    void test("shared by handle, a public page once published, a changed handle that leads on, and the credit", async () => {
      const ada = await signedIn("ada@example.com");
      const eve = await signedIn("eve@example.com");
      const given = await stories<string>("handleOf", ada.id);

      const published = await replay(ada.client, PUBLISHED);
      const shared = await replay(ada.client, SHARED);
      await narrated(ada.browser, published);
      await narrated(ada.browser, shared);
      const sharedPage = ok(await stories("share", ada.id, shared)).page;

      // Shared only by link: by her handle, no page to link to.
      const asShared = (await stories<StoryView>(
        "story",
        sharedPage,
        null,
      )) as StoryView & {
        access: "shared";
      };
      assert.equal(asShared.access, "shared");
      assert.deepEqual(asShared.by, { handle: given, profile: false });
      assert.equal(
        await stories<ProfileView | null>("profile", given),
        null,
        "no page yet",
      );
      assert.doesNotMatch(JSON.stringify(asShared), /ada@example\.com|"ada"/);

      // Published under her handle, the default credit.
      const account = await stories<Account>("account", ada.id);
      const gid = await publish(
        ada,
        published,
        account.credit ?? account.handle,
      );
      const page = (await stories<MyStory>("myStory", ada.id, published)).page;
      const pub = (await stories<StoryView>(
        "story",
        page,
        null,
      )) as StoryView & {
        access: "published";
      };
      assert.equal(pub.access, "published");
      assert.deepEqual(pub.by, { handle: given, profile: true });
      assert.equal(pub.story.license?.credit, given);
      const profile = await stories<ProfileView>("profile", given);
      assert.equal(profile.kind, "profile");
      assert.ok(profile.kind === "profile");
      assert.deepEqual(
        profile.page.stories.map((x) => x.id),
        [gid],
        "only the published story, never the one shared by link",
      );
      assert.equal(profile.page.total, 1);
      assert.doesNotMatch(
        JSON.stringify(profile),
        /ada@example\.com|studio|storyId/,
      );

      // She changes her handle: the old one leads on and is hers alone.
      // Controls in what she typed, which no handle holds, are taken out.
      const changed = okAccount(
        await stories("changeHandle", ada.id, "\u200Bada-draws\u202E"),
      );
      assert.equal(changed.handle, "ada-draws");
      assert.equal(changed.previous[0]?.handle, given);
      const until = Date.parse(changed.previous[0].until);
      const days = (until - Date.parse(changed.claimedAt)) / 86_400_000;
      assert.ok(Math.abs(days - HANDLE_HOLD_DAYS) < 0.01, `${days} days`);
      assert.deepEqual(await stories("profile", given), {
        kind: "moved",
        handle: "ada-draws",
      });
      assert.deepEqual(
        await stories("changeHandle", eve.id, given),
        { ok: false, problems: ["That handle is taken."] },
        "held for Ada",
      );
      assert.deepEqual(await stories("checkHandle", eve.id, "ada-draws"), {
        ok: false,
        problems: ["That handle is taken."],
      });
      // The credit that was her handle follows it; the byline too.
      const card = await stories<{ license: { credit: string } }>(
        "galleryStory",
        gid,
      );
      assert.equal(card.license.credit, "ada-draws");
      const after = (await stories<StoryView>(
        "story",
        sharedPage,
        null,
      )) as StoryView & {
        access: "shared";
      };
      assert.deepEqual(after.by, { handle: "ada-draws", profile: true });

      // A credit name of her own, and back to her handle.
      const named = okAccount(
        await stories("setCredit", ada.id, "  Ada of the Dots "),
      );
      assert.equal(named.credit, "Ada of the Dots");
      const tooLong = await stories<AccountOutcome>(
        "setCredit",
        ada.id,
        "x".repeat(81),
      );
      assert.equal(tooLong.ok, false);
      assert.equal(
        okAccount(await stories("setCredit", ada.id, "ada-draws")).credit,
        null,
      );
      assert.equal(
        okAccount(await stories("setCredit", ada.id, "Pen")).credit,
        "Pen",
      );
      // Bidirectional controls and zero widths are taken out; a name in
      // a right-to-left script is kept.
      assert.equal(
        okAccount(await stories("setCredit", ada.id, "\u202EPen\u2066\uFEFF"))
          .credit,
        "Pen",
      );
      assert.equal(
        okAccount(await stories("setCredit", ada.id, "\u05E2\u05D3\u05D4"))
          .credit,
        "\u05E2\u05D3\u05D4",
      );
      assert.equal(
        okAccount(await stories("setCredit", ada.id, null)).credit,
        null,
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("a credit that is a new account's random handle follows it as it changes, wherever it is", async () => {
      const may = await signedIn("may@example.com");
      const given = await stories<string>("handleOf", may.id);
      const first = await stories<Account>("account", may.id);
      assert.equal(first.credit, null, "her handle, the default");

      const published = await replay(may.client, MAYS_PUBLISHED);
      const inReview = await replay(may.client, MAYS_IN_REVIEW);
      const lesson = await replay(may.client, MAYS_SERIES);
      for (const id of [published, inReview, lesson]) {
        await narrated(may.browser, id);
      }
      // Each sheet fills its credit in with her handle, as she takes it.
      const gid = await publish(may, published, given);
      ok(
        await stories("publish", may.id, inReview, {
          license: "by",
          credit: given,
        }),
      );
      const series = await stories<{ ok: true; series: { page: string } }>(
        "createSeries",
        may.id,
        {
          title: "May's course",
          description: "A series of May's.",
          category: "math",
          stories: [published, lesson],
        },
      );
      assert.ok(series.ok, JSON.stringify(series));
      const page = series.series.page;
      const offered = await stories<{ credit: string }>(
        "seriesPublishing",
        may.id,
        page,
      );
      assert.equal(offered.credit, given);
      const sent = await stories<{ ok: boolean }>(
        "publishSeries",
        may.id,
        page,
        {
          license: "by",
          credit: offered.credit,
        },
      );
      assert.ok(sent.ok, JSON.stringify(sent));

      // She changes the handle she was given.
      const changed = okAccount(
        await stories("changeHandle", may.id, "may-sketches"),
      );
      assert.equal(changed.handle, "may-sketches");
      assert.equal(changed.credit, null, "still her handle");

      // Every place that shows or uses the credit says the new handle.
      const now = await stories<Account>("account", may.id);
      assert.equal(now.handle, "may-sketches");
      assert.equal(now.credit, null);
      assert.equal(
        (await stories<{ credit: string }>("seriesPublishing", may.id, page))
          .credit,
        "may-sketches",
        "the series sheet's credit",
      );
      const card = await stories<{ license: { credit: string } }>(
        "galleryStory",
        gid,
      );
      assert.equal(card.license.credit, "may-sketches", "in the gallery");
      for (const [id, where] of [
        [published, "published"],
        [inReview, "in review"],
        [lesson, "sent with the series"],
      ] as const) {
        const mine = await stories<MyStory>("myStory", may.id, id);
        assert.equal(
          mine.publication?.license?.credit,
          "may-sketches",
          `${where}: ${JSON.stringify(mine.publication)}`,
        );
      }
      const profile = await stories<ProfileView>("profile", "may-sketches");
      assert.equal(profile.kind, "profile");
      assert.doesNotMatch(JSON.stringify(profile), new RegExp(given));

      // A name of her own stays hers as the handle changes again.
      okAccount(await stories("setCredit", may.id, "May Q."));
      const again = okAccount(
        await stories("changeHandle", may.id, "may-paints"),
      );
      assert.equal(again.credit, "May Q.");
      assert.deepEqual(refused(s.server), []);
    });

    void test("deleting an account leaves nothing of the person's, and their copies' copies play on", async () => {
      const lin = await signedIn("lin@example.com");
      const ned = await signedIn("ned@example.com");
      const published = await replay(lin.client, LINS_PUBLISHED);
      const shared = await replay(lin.client, LINS_SHARED);
      const kept = await replay(lin.client, PRIVATE);
      for (const id of [published, shared, kept]) {
        await narrated(lin.browser, id);
      }
      const sharedPage = ok(await stories("share", lin.id, shared)).page;
      const publishedStory = ok(await stories("share", lin.id, published));
      const handle = okAccount(
        await stories("changeHandle", lin.id, "lin-draws"),
      ).handle;
      const gid = await publish(lin, published, handle);
      okAccount(await stories("setCredit", lin.id, "Lin Real Name"));
      // Claude files feedback from one of Lin's stories.
      const filed = await call(lin.client, "scene_feedback", {
        message: "The dot was too small.",
        session: kept,
      });
      assert.equal(filed.isError, false, filed.text);
      // Ned copies the published one.
      const forked = await call(ned.client, "scene_new", {
        from: `${MCP}/shared/${publishedStory.page}`,
      });
      assert.equal(forked.isError, false, forked.text);
      const copy = sessionOf(forked.text);
      const nedsPage = (await stories<MyStory>("myStory", ned.id, copy)).page;

      const before = await bucketKeys();
      const lins = [published, shared, kept];
      assert.ok(before.some((k) => lins.some((id) => k.includes(id))));

      // Billing is off here, so its hook, which runs first, has no
      // customer to delete and lets the deletion go on.
      const credits = await stories<{
        billing: boolean;
        autoTopUp: { cardSaved: boolean };
      }>("credits", lin.id);
      assert.equal(credits.billing, false);
      assert.equal(credits.autoTopUp.cardSaved, false);
      assert.deepEqual(await stories<Deletion>("deleteAccount", lin.id), {
        ok: true,
      });

      // Nothing public of hers: no page, link, gallery card or profile.
      for (const p of [sharedPage, publishedStory.page]) {
        assert.equal(await stories("story", p, null), null, p);
      }
      assert.equal(await stories("galleryStory", gid), null);
      assert.equal(await stories("profile", "lin-draws"), null);
      assert.equal(
        (await stories<{ total: number }>("listGallery", { q: "Lin" })).total,
        0,
      );
      // Her handles are held a while for no one: not hers, not Ned's.
      assert.deepEqual(await stories("changeHandle", ned.id, "lin-draws"), {
        ok: false,
        problems: ["That handle is taken."],
      });
      // R2 holds nothing of her stories', and no report filed for her.
      const left = await bucketKeys();
      for (const id of lins) {
        assert.deepEqual(
          left.filter((k) => k.includes(id)),
          [],
          id,
        );
      }
      const env = await s.server
        .getWorker<{ media: Bucket }>("vizmode-mcp")
        .getEnv();
      for (const k of left.filter((x) => x.startsWith("feedback/"))) {
        const text = await (await env.media.get(k))!.text();
        assert.doesNotMatch(text, new RegExp(lin.id), k);
      }
      // Ned's copy plays on, crediting what its license asks.
      const nedsView = (await stories<StoryView>(
        "story",
        nedsPage,
        ned.id,
      )) as StoryView & {
        access: "owner";
      };
      assert.equal(nedsView.access, "owner");
      // Her studio is empty: asked again, she is a new account.
      const fresh = await stories<MyStoryPage>("myStories", lin.id);
      assert.deepEqual(fresh.stories, []);
      const again = await stories<Account>("account", lin.id);
      assert.notEqual(again.handle, "lin-draws");
      assert.equal(again.credit, null, "no credit name kept");
      // Asking again finds nothing to delete, and says done.
      assert.deepEqual(await stories<Deletion>("deleteAccount", lin.id), {
        ok: true,
      });
      // A conversation of hers is told its story is gone.
      const gone = await call(lin.client, "scene_get", { session: kept });
      assert.equal(gone.isError, true);
      assert.deepEqual(refused(s.server), []);
    });
  },
);

void suite(
  "an account's last sweep",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      // The last sweep fails once, as when the service fails for a
      // moment, and is tried again a moment later instead of a minute.
      s = await stack({
        mcpVars: {
          VIZMODE_TEST_FAULTS: "last-sweep:1",
          VIZMODE_CLOSE_RETRY_MS: "300",
        },
      });
    });

    after(async () => {
      await s?.server.close();
    });

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return (await r.json()) as T;
    };

    void test("is tried again on the studio's alarm until it succeeds", async () => {
      const p = await person(s, "mo@example.com", true, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
      await viewPage(p.browser, `/s/${named}`);
      const id = (p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "").split(
        ".",
      )[0]!;
      try {
        assert.deepEqual(await stories<Deletion>("deleteAccount", id), {
          ok: true,
        });
        // An assistant makes something in the moment before the sign-in
        // goes, which only the last sweep finds.
        const late = sessionOf(
          (
            await call(p.client, "scene_beat", {
              script: [
                { say: "Made as the account went." },
                { add: { id: "a", use: "Dot", props: {} } },
              ],
            })
          ).text,
        );
        // The last sweep fails, and says so.
        const last = await stories<Deletion>("deleteAccount", id, true);
        assert.equal(last.ok, false);
        // A moment later, the studio's alarm has finished it.
        const studioTables = async () =>
          (
            await rowsOf(
              s,
              "StudioDomain",
              id,
              "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'",
            )
          ).length;
        for (let i = 0; i < 200 && (await studioTables()) > 0; i++) {
          await new Promise((r) => setTimeout(r, 50));
        }
        assert.equal(await studioTables(), 0, "the studio is empty");
        assert.deepEqual(
          await rowsOf(
            s,
            "StoryDomain",
            late,
            "SELECT name FROM sqlite_master WHERE type = 'table'",
          ),
          [],
          "what was made late is gone",
        );
      } finally {
        await p.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
