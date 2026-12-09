/**
 * A series published past the day's reviews (series-queue/), end to end
 * in workerd with the review agent's fixture deciding in auto mode: the
 * agent reviews three of a person's submissions a day here
 * (REVIEW_DAILY_PER_PERSON), in a day of 20 seconds
 * (VIZMODE_REVIEW_DAY_MS). Publishing a series of four sends its words
 * and as many stories as there is room for; the rest wait their turn,
 * "waiting for review" on its owner's page, never held for the cap, and
 * go on their own on the studio's alarm as the day turns, until every
 * story is approved and the series is in the gallery.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { GalleryPage, MyStory } from "@vizmode/site/contract";
import type { SeriesOutcome, SeriesView } from "@vizmode/site/series";
import type { VerdictRecord } from "../scripts/review.ts";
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
  built,
  call,
  person,
  refused,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-series-queue-0123456789ab";

/** How long the review's day lasts here. */
const DAY_MS = 20_000;

function steps(n: string): Record<string, unknown>[] {
  return [
    {
      story: {
        title: `Episode ${n}`,
        description: `The ${n} episode of a short series.`,
        category: "math",
      },
      script: [
        { say: `Episode ${n} begins, and ends a moment later.` },
        { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
      ],
    },
  ];
}

const NAMES = ["one", "two", "three", "four"];

void suite(
  "a series published past the day's reviews",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return (await r.json()) as T;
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
      assert.equal(code, 0, err);
      return out;
    };

    before(async () => {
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
          VIZMODE_REVIEWER: "fixture",
          VIZMODE_REVIEW_RETRY_MS: "100",
          REVIEW_DAILY_PER_PERSON: "3",
          VIZMODE_REVIEW_DAY_MS: String(DAY_MS),
          VIZMODE_RANK_EVERY_MS: "200",
        },
      });
      await seed(s, recorded);
    });

    after(async () => {
      await s?.server.close();
    });

    void test("the rest wait their turn, never held, and go on their own as the day turns", async () => {
      await review("agent", "mode", "auto", "--yes");
      const p = await person(s, "dee@example.com", true, "claude-ai");
      try {
        const first = (await call(p.client, "scene_get")).text;
        await viewPage(
          p.browser,
          `/s/${/^session: ([\w-]+)$/m.exec(first)![1]!}`,
        );
        const dee = p.browser
          .cookie(MCP, "__Host-vizmode-viewer")!
          .split(".")[0]!;
        const ids: string[] = [];
        for (const n of NAMES) {
          const id = await replay(p.client, steps(n));
          await narrated(p.browser, id);
          ids.push(id);
        }
        const made = await stories<SeriesOutcome>("createSeries", dee, {
          title: "Four episodes",
          description: "Four short episodes, in order.",
          category: "math",
          stories: ids,
        });
        assert.ok(made.ok, JSON.stringify(made));
        const page = made.series.page;

        // A fresh day for the person, so the count starts at nothing
        // and a day's turn is a while off.
        const into = Date.now() % DAY_MS;
        if (into > DAY_MS / 2) {
          await new Promise((r) => setTimeout(r, DAY_MS - into + 200));
        }
        const sent = await stories<SeriesOutcome>(
          "publishSeries",
          dee,
          page,
          LICENSED,
        );
        assert.ok(sent.ok, JSON.stringify(sent));
        // Three reviews a day: the words, and as many stories as there
        // is room for after them; the rest wait their turn.
        const waiting = sent.series.stories.filter(
          (x) => x.narrower === "waiting",
        ).length;
        assert.ok(
          waiting >= 2 && waiting <= 3,
          `${waiting} wait: ${JSON.stringify(sent.series.stories.map((x) => x.narrower))}`,
        );
        assert.equal(sent.series.own?.reviewsPerDay, 3);
        const stand = async (id: string) =>
          (await stories<MyStory>("myStory", dee, id)).publication?.state ??
          null;
        assert.equal(
          (await Promise.all(ids.map(stand))).filter((x) => x === null).length,
          waiting,
          "those waiting were never submitted",
        );

        // As days turn, the studio's alarm sends them; the agent approves
        // each; none is ever held for the cap.
        let states: (string | null)[] = [];
        for (let i = 0; i < 300; i++) {
          states = await Promise.all(ids.map(stand));
          if (states.every((x) => x === "published")) {
            break;
          }
          assert.ok(
            !states.includes("held"),
            `none held: ${JSON.stringify(states)}`,
          );
          await new Promise((r) => setTimeout(r, 250));
        }
        assert.deepEqual(states, [
          "published",
          "published",
          "published",
          "published",
        ]);
        const owner = await stories<SeriesView>("series", page, dee);
        assert.equal(owner.own?.publication?.state, "published");
        assert.deepEqual(
          owner.stories.map((x) => x.narrower ?? null),
          [null, null, null, null],
        );
        // No review was ever refused for the cap.
        const listed = JSON.parse(
          await review("list", "--state", "published", "--json"),
        ) as { submissions: { storyId: string; galleryId: string }[] };
        for (const id of ids) {
          const gid = listed.submissions.find(
            (x) => x.storyId === id,
          )!.galleryId;
          const r = await s.fetch(`${MCP}/review/submissions/${gid}/verdicts`, {
            headers: { authorization: `Bearer ${TOKEN}` },
          });
          const { verdicts } = (await r.json()) as {
            verdicts: VerdictRecord[];
          };
          assert.ok(
            verdicts.every((v) => v.decision === "approve"),
            JSON.stringify(verdicts),
          );
        }
        // In the gallery, its four stories folded into one card.
        let card: number | null = null;
        for (let i = 0; i < 40 && card === null; i++) {
          const g = await stories<GalleryPage>("listGallery", {});
          const found = g.stories.find((x) => x.id === page);
          card = found?.kind === "series" ? found.stories : null;
          await new Promise((r) => setTimeout(r, 100));
        }
        assert.equal(card, 4);
        assert.deepEqual(refused(s.server), []);
      } finally {
        await review("agent", "mode", "shadow", "--yes");
        await p.client.close();
      }
    });
  },
);
