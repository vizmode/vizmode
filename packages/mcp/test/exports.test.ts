/**
 * What step 4 of the hosted service added, end to end in workerd: an
 * asset served only through an explainer that holds it (#77), a story
 * exported as one page over MCP and from the viewer, byte for byte the
 * page the local export makes of the same story, its poster drawn and
 * drawn again when its beat changes, and explainers nothing was made in
 * cleaned up.
 *
 * The stories are narrated with recorded audio. The same steps are
 * first played through a local session whose voice is a tone, keyed as
 * the hosted service keys its voice, and the audio and timing it made
 * are put in the hosted service's bucket. The hosted service then finds
 * every line spoken already and asks its voice for none, which the
 * network guard would refuse and log, and each test checks it did not.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { exportPage } from "../../host-local/src/export.ts";
import { loadShaper } from "../../host-local/src/fonts.ts";
import { localHost } from "../../host-local/src/host.ts";
import { FileStore } from "../../host-local/src/store.ts";
import type { Recorded } from "./narration.ts";
import {
  narrated,
  recordNarration,
  replay,
  OWN_TABLES,
  rowsOf,
  seed,
} from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  DRAFT_IDLE_MS,
  EMPTY_IDLE_MS,
  MCP,
  RING,
  built,
  call,
  person,
  refused,
  sessionOf,
  setSweepClock,
  stack,
  viewPage,
} from "./stack.ts";
import { tempDir } from "../../host-local/test/temp.ts";

const EQUATION = (tex: string) => ({
  story: { poster: { at: "nearly" } },
  script: [
    { say: "Then the equation appears below them: é ≤ ∞, nearly." },
    {
      add: {
        id: "eq",
        use: "Math",
        props: { tex },
        place: { beside: "r", side: "below", gap: 0.6 },
      },
      at: "equation",
    },
  ],
});

/**
 * A story of three turns with a component of its own, math, words past
 * ASCII, a drawing, a poster at a word of its second turn, and then
 * that turn replaced. The steps run in this order wherever they run, so that each
 * line's narration has the same neighbors, and the same cache key.
 */
const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Rings → an equation",
      description: "A test of exports, posters and assets.",
    },
    library: { Ring: RING },
    script: [
      { say: "Three rings arrive, one by one." },
      {
        add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } },
        at: ["Three", "rings", "one"],
      },
    ],
  },
  EQUATION("x^2 + y^2 = r^2"),
  {
    script: [
      { say: "And a dot to finish." },
      { add: { id: "d", use: "Dot", props: { at: [3, 1] } } },
      // A drawing, whose code the page carries (scene's drawings.ts).
      { add: { id: "w", use: "Annelid", place: { at: "bottomLeft" } } },
    ],
  },
  { ...EQUATION("x^2 + y^2 = 1"), replace: "b2" },
];

/** A story with no title. */
const UNTITLED: readonly Record<string, unknown>[] = [
  { script: [{ say: "A line with no title above it." }] },
];

void suite(
  "exports, posters and assets, narrated from a recording",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let recorded: Map<string, Recorded>;

    before(async () => {
      recorded = await recordNarration(STEPS);
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
        },
      });
      await seed(s, recorded);
      await seed(s, await recordNarration(UNTITLED));
    });

    after(async () => {
      await s?.server.close();
    });

    void test("an asset is served only through an explainer that holds it (#77)", async () => {
      const ada = await person(s, "ada@example.com", false, "claude-ai");
      const eve = await person(s, "eve@example.com", false, "claude-ai");
      try {
        const adas = await replay(ada.client, STEPS.slice(0, 1));
        await viewPage(ada.browser, `/s/${adas}`);
        const key = (await narrated(ada.browser, adas)).beats[0]!.lines[0]!
          .audio!;
        const own = await ada.browser.request(
          `${MCP}/api/sessions/${adas}/assets/${key}`,
        );
        assert.equal(own.status, 200);
        assert.equal(own.headers.get("content-type"), "audio/wav");
        // Hers, by her cookie: her browser may keep it, and no shared
        // cache between them.
        assert.equal(
          own.headers.get("cache-control"),
          "private, max-age=31536000, immutable",
        );
        await own.arrayBuffer();

        // Eve has an explainer of her own, and knows Ada's key.
        const eves = sessionOf((await call(eve.client, "scene_get")).text);
        await viewPage(eve.browser, `/s/${eves}`);
        const through = await eve.browser.request(
          `${MCP}/api/sessions/${eves}/assets/${key}`,
        );
        assert.equal(through.status, 404, "refused through her own");
        assert.doesNotMatch(await through.text(), /RIFF/);
        const viewed = await call(eve.client, "scene_view_asset", {
          session: eves,
          key,
        });
        assert.equal(viewed.isError, true, "and through her view's tool");
        assert.match(viewed.text, /no asset/);
        // Nor does anyone get a key no explainer of theirs names, even
        // one that is in the bucket.
        assert.ok(recorded.has(`${key}.json`));
        const unnamed = await ada.browser.request(
          `${MCP}/api/sessions/${adas}/assets/${key}.json`,
        );
        assert.equal(unnamed.status, 404);
        const adaViewed = await call(ada.client, "scene_view_asset", {
          session: adas,
          key,
        });
        assert.equal(adaViewed.isError, false, adaViewed.text);

        // Once Eve's own story says the same words, the same audio is
        // hers too: content she has, by its key.
        await replay(eve.client, [{ ...STEPS[0], session: eves }]);
        await narrated(eve.browser, eves);
        const shared = await eve.browser.request(
          `${MCP}/api/sessions/${eves}/assets/${key}`,
        );
        assert.equal(shared.status, 200);
        await shared.arrayBuffer();
      } finally {
        await ada.client.close();
        await eve.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a story exports over MCP and from the viewer as the page the local export makes of it", async () => {
      const ada = await person(s, "ada@example.com");
      const root = await tempDir("vizmode-local-");
      try {
        const id = await replay(ada.client, STEPS);
        await viewPage(ada.browser, `/s/${id}`);
        const state = await narrated(ada.browser, id);
        assert.equal(state.video, false, "the viewer offers no video here");

        // The tool takes nothing here: it makes the page. An older
        // client's "format": "html" makes the same.
        const exported = await call(ada.client, "scene_export", {
          session: id,
        });
        assert.equal(exported.isError, false, exported.text);
        const asBefore = await call(ada.client, "scene_export", {
          session: id,
          format: "html",
        });
        assert.equal(asBefore.text, exported.text);
        const link = `${MCP}/api/sessions/${id}/export.html`;
        assert.match(
          exported.text,
          /^ok: made "Rings → an equation" as a standalone web page of [\d.]+ MB\. Give the user this link/,
        );
        assert.ok(exported.text.includes(link), exported.text);

        const download = await ada.browser.request(link);
        assert.equal(download.status, 200);
        assert.equal(
          download.headers.get("content-disposition"),
          'attachment; filename="rings-an-equation.html"',
        );
        const hosted = Buffer.from(await download.arrayBuffer());
        const again = Buffer.from(
          await (await ada.browser.request(link)).arrayBuffer(),
        );
        assert.ok(again.equals(hosted), "the same page, served again");
        assert.match(
          hosted.toString(),
          /"chunks":\{"drawing\w+-[0-9a-f]{16}\.js":/,
          "it carries its drawing's code",
        );

        // The same story, exported by the local server: the hosted
        // record as a session on disk, with the same narration.
        const dir = path.join(root, id);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(
          path.join(dir, "session.json"),
          JSON.stringify({
            id,
            created: new Date().toISOString(),
            beats: state.beats,
            libraries: state.libraries,
            eventsSeen: 0,
            title: state.title,
            description: state.description,
            poster: state.poster,
          }),
        );
        const store = new FileStore(id, root);
        for (const b of state.beats) {
          for (const l of b.lines) {
            const asset = recorded.get(l.audio!);
            assert.ok(asset !== undefined, l.audio);
            await store.putAsset(l.audio!, asset.bytes, asset.type);
          }
        }
        const local = await exportPage(
          await Session.open(
            id,
            localHost({
              session: id,
              shaper: await loadShaper(),
              root,
              tts: null,
            }),
          ),
        );
        const localBytes = Buffer.from(local.html, "utf8");
        assert.equal(hosted.length, localBytes.length, "the same length");
        assert.ok(hosted.equals(localBytes), "byte for byte the same page");
        // The page carries its narration, which is what makes it big.
        const lines = state.beats.flatMap((b) => b.lines).length;
        assert.equal(
          (hosted.toString("utf8").match(/"audio\/[0-9a-f]+":\{"type"/g) ?? [])
            .length,
          lines,
        );

        // A video is made in the person's browser, from the story's page
        // on the site, and nothing here writes to the user's computer:
        // the tool offers neither, and an older client that asks for
        // one is told what to do instead.
        const video = await call(ada.client, "scene_export", {
          session: id,
          format: "video",
        });
        assert.equal(video.isError, true);
        assert.match(
          video.text,
          new RegExp(
            `in the user's own browser.*/mine/${id}, where Share, then Video.*For a file now, scene_export makes one web page`,
          ),
        );
        const mp4 = await ada.browser.request(
          `${MCP}/api/sessions/${id}/export.mp4`,
        );
        assert.equal(mp4.status, 501);
        assert.match(await mp4.text(), /a video is made in the browser/);
        const pathed = await call(ada.client, "scene_export", {
          session: id,
          path: "/tmp/story.html",
        });
        assert.equal(pathed.isError, true);
        assert.match(pathed.text, /cannot write to the user's computer/);

        // Another person's download is not found.
        const eve = await person(s, "eve@example.com");
        try {
          const eves = sessionOf((await call(eve.client, "scene_get")).text);
          await viewPage(eve.browser, `/s/${eves}`);
          const theirs = await eve.browser.request(link);
          assert.equal(theirs.status, 404);
          assert.doesNotMatch(await theirs.text(), /Rings/);
        } finally {
          await eve.client.close();
        }
      } finally {
        await ada.client.close();
        await fs.rm(root, { recursive: true, force: true });
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("an untitled story's page is named without the story's id", async () => {
      const ida = await person(s, "ida@example.com");
      try {
        const id = await replay(ida.client, UNTITLED);
        await viewPage(ida.browser, `/s/${id}`);
        await narrated(ida.browser, id);
        const download = await ida.browser.request(
          `${MCP}/api/sessions/${id}/export.html`,
        );
        assert.equal(download.status, 200);
        await download.arrayBuffer();
        const named = download.headers.get("content-disposition") ?? "";
        // The id says when the story was begun, to the second, and is
        // what its share link exists to keep to itself.
        assert.ok(!named.includes(id), named);
        assert.equal(named, 'attachment; filename="vizmode-story.html"');
      } finally {
        await ida.client.close();
      }
    });

    void test("a story's poster is drawn when it changes, and only then", async () => {
      const ada = await person(s, "ada@example.com");
      try {
        const id = await replay(ada.client, STEPS.slice(0, 2));
        await viewPage(ada.browser, `/s/${id}`);
        await narrated(ada.browser, id);
        const posterUrl = `${MCP}/api/sessions/${id}/poster.png`;
        const first = await ada.browser.request(posterUrl);
        assert.equal(first.status, 200);
        assert.equal(first.headers.get("content-type"), "image/png");
        const etag = first.headers.get("etag")!;
        const png = Buffer.from(await first.arrayBuffer());
        assert.deepEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47]);
        const cached = await ada.browser.request(posterUrl, {
          headers: { "if-none-match": etag },
        });
        assert.equal(cached.status, 304);

        const drawnOf = async () =>
          (
            await rowsOf(
              s,
              "StoryDomain",
              id,
              "SELECT stamp, drawn, stale, beat, at FROM Poster",
            )
          )[0]!;
        const drawn = await drawnOf();
        assert.equal(drawn["beat"], "b2");
        assert.equal(drawn["at"], "nearly");

        // A turn after the poster's leaves it as it was: looked at on
        // the alarm, not drawn again.
        await replay(ada.client, [{ ...STEPS[2], session: id }]);
        await narrated(ada.browser, id);
        let after = await drawnOf();
        for (let i = 0; i < 100 && after["stale"] !== 0; i++) {
          await new Promise((r) => setTimeout(r, 50));
          after = await drawnOf();
        }
        assert.equal(after["stale"], 0, "the alarm looked");
        assert.equal(after["drawn"], drawn["drawn"], "and drew nothing");
        assert.equal(after["stamp"], drawn["stamp"]);

        // Replacing the poster's turn draws it again, on the alarm,
        // with no page asking.
        await replay(ada.client, [{ ...STEPS[3], session: id }]);
        await narrated(ada.browser, id);
        let redrawn = await drawnOf();
        for (
          let i = 0;
          i < 100 &&
          (redrawn["stale"] !== 0 || redrawn["stamp"] === drawn["stamp"]);
          i++
        ) {
          await new Promise((r) => setTimeout(r, 50));
          redrawn = await drawnOf();
        }
        assert.notEqual(redrawn["stamp"], drawn["stamp"], "drawn again");
        const next = await ada.browser.request(posterUrl, {
          headers: { "if-none-match": etag },
        });
        assert.equal(next.status, 200, "the old one is no longer current");
        assert.equal(next.headers.get("etag"), `"${String(redrawn["stamp"])}"`);
        const nextPng = Buffer.from(await next.arrayBuffer());
        assert.ok(!nextPng.equals(png), "a different picture");

        // The person's list of explainers points at it.
        const list = (await (
          await ada.browser.request(`${MCP}/api/explainers`)
        ).json()) as {
          explainers: { id: string; poster: string | null; beats: number }[];
        };
        const listed = list.explainers.find((e) => e.id === id);
        assert.equal(listed?.poster, `/api/sessions/${id}/poster.png`);
        assert.equal(listed?.beats, 3);
      } finally {
        await ada.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);

void suite(
  "explainers nothing was made in",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      // The real idle times, counted on a clock the test moves
      // (setSweepClock): nothing it makes goes before it is ready.
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("are discarded once idle, and nothing anyone made is", async () => {
      const ada = await person(s, "ada@example.com", true);
      try {
        const empty = sessionOf((await call(ada.client, "scene_get")).text);
        const committed = sessionOf(
          (
            await call(ada.client, "scene_beat", {
              script: [
                { say: "One dot." },
                { add: { id: "a", use: "Dot", props: {} } },
              ],
            })
          ).text,
        );
        const drafted = await call(ada.client, "scene_beat", {
          draft: true,
          library: { Ring: RING },
          script: [
            { say: "Three rings." },
            {
              add: { id: "r", use: "Ring", props: { names: ["x", "y", "z"] } },
            },
          ],
        });
        assert.equal(drafted.isError, false, drafted.text);
        const pending = sessionOf(drafted.text);
        const draft = /scene_beat \{"commit": "(d[0-9a-f]{6})"\}/.exec(
          drafted.text,
        )?.[1];
        assert.ok(draft !== undefined, drafted.text);
        // Another empty one, made after the draft: once the clean-up has
        // taken it, it has passed over the draft too, which it keeps.
        const emptyAfter = sessionOf(
          (await call(ada.client, "scene_new", {})).text,
        );
        const reset = sessionOf(
          (
            await call(ada.client, "scene_beat", {
              script: [{ say: "Soon gone." }],
            })
          ).text,
        );
        // Its only beat taken out, the story is empty again.
        assert.equal(
          (
            await call(ada.client, "scene_beat", {
              session: reset,
              remove: "b1",
            })
          ).isError,
          false,
        );
        await viewPage(ada.browser, `/s/${committed}`);
        const token = ada.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
        const personId = token.split(".")[0]!;
        // What the person's list shows, and every explainer the studio
        // keeps, listed or not.
        const listed = async () =>
          (
            (await (
              await ada.browser.request(`${MCP}/api/explainers`)
            ).json()) as { explainers: { id: string }[] }
          ).explainers.map((e) => e.id);
        const studioKeeps = async () =>
          (
            await rowsOf(
              s,
              "StudioDomain",
              personId,
              "SELECT storyId FROM Explainer",
            )
          ).map((e) => String(e["storyId"]));
        // A day and a minute later, on the clean-up's clock, and short
        // of a draft's thirty days. Watched until the clean-up has run
        // past both empty ones: what it does decides, never how long the
        // test has waited.
        await setSweepClock(s, personId, Date.now() + EMPTY_IDLE_MS + 60_000);
        let ids = await studioKeeps();
        for (
          let i = 0;
          i < 600 && (ids.includes(empty) || ids.includes(emptyAfter));
          i++
        ) {
          await new Promise((r) => setTimeout(r, 50));
          ids = await studioKeeps();
        }
        assert.ok(!ids.includes(empty), "the empty one is gone");
        assert.ok(!ids.includes(emptyAfter), "and the one after the draft");
        for (const kept of [committed, pending, reset]) {
          assert.ok(ids.includes(kept), `${kept} is kept`);
        }
        // The list shows what ever showed a beat, a reset one too, and
        // never what a beat was only drafted in.
        const shown = await listed();
        assert.ok(shown.includes(committed));
        assert.ok(shown.includes(reset), "reset, but once shown");
        assert.ok(!shown.includes(pending), "drafted, never shown");
        const named = await call(ada.client, "scene_get", { session: empty });
        assert.equal(named.isError, true);
        assert.match(named.text, /no explainer of yours is named/);
        assert.deepEqual(
          await rowsOf(s, "StoryDomain", empty, OWN_TABLES),
          [],
          "its storage is gone",
        );
        // The draft is still there to commit, the next day.
        const later = await call(ada.client, "scene_beat", {
          session: pending,
          commit: draft,
        });
        assert.equal(later.isError, false, later.text);
        assert.match(later.text, /committed b1/);
      } finally {
        await ada.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);

void suite(
  "drafts never shown",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      // The real idle times, counted on a clock the test moves
      // (setSweepClock): nothing it makes goes before it is ready.
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("are deleted once idle long enough, through the story's own deletion", async () => {
      const bo = await person(s, "bo@example.com", true);
      try {
        const committed = sessionOf(
          (
            await call(bo.client, "scene_beat", {
              script: [
                { say: "One dot." },
                { add: { id: "a", use: "Dot", props: {} } },
              ],
            })
          ).text,
        );
        // A beat drafted and never committed: nobody can see it, so
        // nobody can delete it.
        const made = await call(bo.client, "scene_new", {});
        assert.equal(made.isError, false, made.text);
        const draft = sessionOf(made.text);
        const drafted = await call(bo.client, "scene_beat", {
          session: draft,
          draft: true,
          library: { Ring: RING },
          script: [
            { say: "Three rings." },
            {
              add: {
                id: "r",
                use: "Ring",
                props: { names: ["x", "y", "z"] },
              },
            },
          ],
        });
        assert.equal(drafted.isError, false, drafted.text);
        await viewPage(bo.browser, `/s/${committed}`);
        const personId = (
          bo.browser.cookie(MCP, "__Host-vizmode-viewer") ?? ""
        ).split(".")[0]!;
        const studioKeeps = async () =>
          (
            await rowsOf(
              s,
              "StudioDomain",
              personId,
              "SELECT storyId FROM Explainer",
            )
          ).map((e) => String(e["storyId"]));
        // That it outlives an empty one's idle time is the suite above's
        // to show, by the clean-up's own work; here it goes, thirty days
        // and a minute later on the clean-up's clock.
        await setSweepClock(s, personId, Date.now() + DRAFT_IDLE_MS + 60_000);
        let ids = await studioKeeps();
        for (let i = 0; i < 600 && ids.includes(draft); i++) {
          await new Promise((r) => setTimeout(r, 50));
          ids = await studioKeeps();
        }
        assert.ok(!ids.includes(draft), "the draft is gone");
        assert.ok(ids.includes(committed), "what showed a beat stays");
        assert.deepEqual(
          await rowsOf(s, "StoryDomain", draft, OWN_TABLES),
          [],
          "its storage is gone",
        );
        const named = await call(bo.client, "scene_get", { session: draft });
        assert.equal(named.isError, true);
      } finally {
        await bo.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
