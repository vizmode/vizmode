/**
 * Seeding the gallery from this computer, through the whole local
 * stack: vizmode-mcp, vizmode-auth and the site as `pnpm build` built
 * them, the site behind a real port. Stories made locally, voiced, are
 * imported with the maintainer's `review import` and approved with
 * `review approve`; then the gallery finds them by a word of their
 * narration and by their titles, page by page, as its JSON and as
 * Chrome shows it, with a story approved between two pages that never
 * joins the search under way. The owl pellet story is imported too
 * where this computer has it (20261206-103441-2c1a).
 *
 * VIZMODE_E2E_SHOTS=<folder> keeps screenshots of the gallery there,
 * at a desktop's width and a phone's.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { Page } from "playwright-core";
import type { GalleryPage } from "@vizmode/site/contract";
import { storyCards } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import { sessionsDir } from "../../host-local/src/store.ts";
import { runReview } from "../scripts/review.ts";
import { MODEL, VOICE, recordSession } from "../test/narration.ts";
import { AUTH, MCP, authConfig, built, mcpConfig } from "../test/stack.ts";
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { awake } from "./island.ts";
import { tempDir } from "../../host-local/test/temp.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);

const TOKEN = "review-token-for-the-import-e2e-0123456789";

/** The owl pellet story, on the computer it was made on. */
const OWL_PELLET = "20261206-103441-2c1a";

/** How many lantern stories: more than a page of the gallery holds. */
const LANTERNS = 25;

function lantern(i: number): Record<string, unknown>[] {
  const n = String(i).padStart(2, "0");
  return [
    {
      story: {
        title: `Lantern story ${n}`,
        description: `The ${n}th of a row of lanterns.`,
      },
      script: [
        { say: `Lantern ${n} swings in the dark.` },
        { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
      ],
    },
  ];
}

const HUNT: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "How a barn owl hunts",
      description: "Listening, then the drop.",
    },
    script: [
      { say: "The owl listens for a vole beneath the snow." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
];

void suite(
  "seeding the gallery from this computer",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let SITE: string;
    let port: http.Server;
    let home: string;
    let fetchAt: (url: string, init?: RequestInit) => Promise<Response>;

    before(async () => {
      home = await tempDir("vizmode-import-e2e-");
      for (let i = 0; i < LANTERNS; i++) {
        await recordSession(lantern(i), home, `lantern-${i}`);
      }
      await recordSession(lantern(99), home, "lantern-late");
      await recordSession(HUNT, home, "hunt");
      port = http.createServer();
      await new Promise<void>((r) => port.listen(0, "127.0.0.1", r));
      SITE = `http://localhost:${(port.address() as AddressInfo).port}`;
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_TTS: "",
              VIZMODE_VOICE: VOICE,
              VIZMODE_MODEL: MODEL,
            },
            secrets: {
              ELEVENLABS_API_KEY: "a-key-the-network-guard-never-lets-out",
              ANTHROPIC_API_KEY: "",
              VIZMODE_REVIEW_TOKEN: TOKEN,
            },
          },
          {
            configPath: authConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_STANDIN: "1",
              VIZMODE_SITE_ORIGIN: SITE,
            },
            secrets: {
              VIZMODE_AUTH_KEY: randomBytes(32).toString("base64"),
              VIZMODE_CONSENT_SECRET: randomBytes(32).toString("base64"),
              GOOGLE_CLIENT_ID: "",
              GOOGLE_CLIENT_SECRET: "",
              GITHUB_CLIENT_ID: "",
              GITHUB_CLIENT_SECRET: "",
            },
          },
          {
            configPath: siteConfig,
            vars: { VIZMODE_STORIES: "service", VIZMODE_ORIGIN: SITE },
          },
        ],
      });
      await harness.listen();
      const mcp = harness.getWorker("vizmode-mcp");
      const auth = harness.getWorker("vizmode-auth");
      const site = harness.getWorker("vizmode");
      fetchAt = (input, init) => {
        const u = new URL(input);
        const w =
          u.origin === AUTH
            ? auth
            : u.origin === MCP
              ? mcp
              : u.origin === SITE
                ? site
                : undefined;
        if (w === undefined) {
          throw new Error(`a test reached for ${u.origin}`);
        }
        return w.fetch(u, init as never) as unknown as Promise<Response>;
      };
      // Chrome reaches the site through the port.
      port.on("request", (req, res) => {
        void (async () => {
          const r = await site.fetch(new URL(req.url ?? "/", SITE), {
            method: req.method ?? "GET",
          });
          const headers: Record<string, string> = {};
          (r.headers as unknown as Headers).forEach((v, k) => {
            headers[k] = v;
          });
          const body = Buffer.from(await r.arrayBuffer());
          res.writeHead(r.status, headers);
          res.end(body);
        })().catch((err: unknown) => {
          // A failure after the head was sent can only cut the reply off.
          if (res.headersSent) {
            res.destroy();
            return;
          }
          res.writeHead(500);
          res.end(String(err));
        });
      });
    });

    after(async () => {
      port?.close();
      await harness?.close();
      await fsp.rm(home, { recursive: true, force: true });
    });

    void test("import, approve, and find them page by page", async () => {
      let out = "";
      const review = async (sessions: string, ...argv: string[]) => {
        out = "";
        const code = await runReview(argv, {
          fetch: (url, init) => fetchAt(url, init),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (out += t),
          sessions,
        });
        assert.equal(code, 0, `${argv.join(" ")}: ${out}`);
        return out;
      };
      /** Imports a session and approves it; answers its gallery id. */
      const seedOne = async (
        name: string,
        category: string,
        sessions = home,
      ): Promise<string> => {
        const said = await review(
          sessions,
          "import",
          name,
          "--category",
          category,
          "--yes",
        );
        const gid = /^([\w-]{12}) {2}in-review /m.exec(said)?.[1];
        assert.ok(gid !== undefined, said);
        await review(sessions, "approve", gid, "--yes");
        return gid;
      };
      const json = async (query: string): Promise<GalleryPage> => {
        const r = await fetchAt(`${SITE}/gallery.json${query}`);
        assert.equal(r.status, 200, query);
        return (await r.json()) as GalleryPage;
      };

      const lanterns: string[] = [];
      for (let i = 0; i < LANTERNS; i++) {
        lanterns.push(await seedOne(`lantern-${i}`, "how-things-work"));
      }
      const hunt = await seedOne("hunt", "science");

      // By a word only its narration says, and by its title.
      assert.deepEqual(
        (await json("?q=vole")).stories.map((s) => s.id),
        [hunt],
      );
      assert.deepEqual(
        (await json("?q=barn%20owl")).stories.map((s) => s.id),
        [hunt],
      );

      // Page by page: every lantern once, and one approved between the
      // pages stays out of the search under way.
      const first = await json("?q=lantern");
      assert.equal(first.stories.length, 24);
      assert.equal(first.total, LANTERNS);
      assert.deepEqual(first.counts, { "how-things-work": LANTERNS });
      assert.ok(first.next !== null);
      const late = await seedOne("lantern-late", "how-things-work");
      const second = await json(
        `?q=lantern&cursor=${encodeURIComponent(first.next)}`,
      );
      assert.equal(second.next, null);
      assert.equal(second.total, LANTERNS, "as the first page counted");
      const seen = [...first.stories, ...second.stories].map((s) => s.id);
      assert.equal(new Set(seen).size, seen.length, "none twice");
      assert.deepEqual(new Set(seen), new Set(lanterns), "none skipped");
      // Begun afresh, the search finds it, newest first among equals.
      const fresh = await json("?q=lantern");
      assert.equal(fresh.total, LANTERNS + 1);
      assert.equal(fresh.stories[0]?.id, late);

      // Every story, newest first, by pages, on a shelf.
      const shelf = await json("?category=how-things-work");
      const rest = await json(
        `?category=how-things-work&cursor=${encodeURIComponent(shelf.next!)}`,
      );
      assert.deepEqual(
        [...shelf.stories, ...rest.stories].map((s) => s.id),
        [late, ...[...lanterns].reverse()],
      );

      // What a person might type, or an attacker might, reads as words.
      for (const q of [
        '"',
        "NEAR(lantern",
        "{title}: lantern",
        "lantern*",
        "'; DROP TABLE Publication; --",
        "\u0000",
      ]) {
        await json(`?q=${encodeURIComponent(q)}`);
      }
      assert.equal((await json("")).total, LANTERNS + 2, "nothing dropped");

      // The owl pellet, where this computer has it.
      if (fs.existsSync(path.join(sessionsDir(), OWL_PELLET, "session.json"))) {
        const owl = await seedOne(OWL_PELLET, "science", sessionsDir());
        assert.deepEqual(
          (await json("?q=gizzard")).stories.map((s) => s.id),
          [owl],
        );
        assert.equal(
          (await json("?q=owl%20pellet")).stories[0]?.id,
          owl,
          "its title first",
        );
        // What the site's player plays: its content, with its narration.
        const page = storyCards((await json("?q=owl%20pellet")).stories)[0]
          ?.page;
        const content = await fetchAt(`${SITE}/story/${page}/story.json`);
        assert.equal(content.status, 200);
        const told = (await content.json()) as {
          beats: { lines: { audio?: string }[] }[];
        };
        const voice = told.beats[0]?.lines[0]?.audio;
        assert.ok(voice !== undefined, "voiced");
        const heard = await fetchAt(`${SITE}/story/${page}/assets/${voice}`);
        assert.equal(heard.status, 200);
        await heard.arrayBuffer();
      }

      // As a person sees it: a page of cards, then more, in place.
      const shots = process.env["VIZMODE_E2E_SHOTS"];
      const chrome = await launchChromium();
      try {
        for (const [name, viewport, colorScheme] of [
          ["desktop", { width: 1280, height: 900 }, "light"],
          ["phone", { width: 390, height: 844 }, "light"],
          ["phone-dark", { width: 390, height: 844 }, "dark"],
        ] as const) {
          const tab = await chrome.newPage({
            viewport,
            colorScheme,
            deviceScaleFactor: 2,
          });
          const shot = async (what: string) => {
            if (shots !== undefined) {
              await tab.screenshot({
                path: path.join(shots, `gallery-${what}-${name}.png`),
              });
            }
          };
          await tab.goto(`${SITE}/gallery?q=lantern`);
          await cardsDrawn(tab, 24);
          await shot("search");
          const more = tab.getByRole("link", { name: "More stories" });
          // Before the gallery's island wakes, the link is a plain one,
          // to the next page alone, as the page is without script.
          await awake(more);
          assert.match(
            await tab.locator(".more").innerText(),
            new RegExp(`Showing 24 of ${LANTERNS + 1}`),
          );
          await shot("more-before");
          await more.click();
          await cardsDrawn(tab, LANTERNS + 1);
          assert.equal(await more.count(), 0);
          // The first story added has the focus.
          assert.equal(
            await tab.evaluate(() => document.activeElement?.textContent),
            "Lantern story 01",
          );
          await shot("more-after");
          await tab.goto(`${SITE}/gallery`);
          await tab.locator(".cards > li").first().waitFor();
          await shot("all");
          await tab.close();
        }
        // Without script, the link is a page of its own.
        const plain = await chrome.newPage({ javaScriptEnabled: false });
        await plain.goto(`${SITE}/gallery?q=lantern`);
        await plain.getByRole("link", { name: "More stories" }).click();
        assert.equal(await plain.locator(".cards > li").count(), 2);
        if (shots !== undefined) {
          await plain.screenshot({
            path: path.join(shots, "gallery-later-nojs.png"),
          });
        }
        await plain
          .getByRole("link", { name: "Back to the first stories" })
          .click();
        assert.equal(await plain.locator(".cards > li").count(), 24);
      } finally {
        await chrome.close();
      }
    });
  },
);

/**
 * Waits until the page shows `n` story cards. It polls on a timer, not
 * on animation frames, which a busy machine may run few of.
 */
async function cardsDrawn(tab: Page, n: number): Promise<void> {
  await tab.waitForFunction(
    (want) => document.querySelectorAll(".cards > li").length === want,
    n,
    { polling: 100 },
  );
}
