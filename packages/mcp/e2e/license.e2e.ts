/**
 * Creative Commons licenses through the whole local stack: vizmode-mcp,
 * vizmode-auth and the site as `pnpm build` built them, the site behind
 * a real port for Chrome. Ada commits a voiced story through MCP and
 * publishes it in Chrome, from her Share sheet, under CC BY-SA 4.0
 * with a pen name; the maintainer approves it; a visitor sees its
 * license on its page, in its oEmbed answer, on its gallery card and in
 * the web page and video they download. Eve copies it into a story of
 * her own through MCP, and publishes her copy in Chrome, where the
 * sheet offers only the license ShareAlike leaves her, and the service
 * refuses any other; approved, her page credits Ada's.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps screenshots of the publish step and pages.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { BrowserContext, Page } from "playwright-core";
import { chromium } from "playwright-core";
import type { Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import { Browser } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import { runReview } from "../scripts/review.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  seed,
} from "../test/narration.ts";
import type { Stack } from "../test/stack.ts";
import {
  AUTH,
  MCP,
  authConfig,
  built,
  call,
  mcpConfig,
  person,
  refused,
  sessionOf,
  viewPage,
} from "../test/stack.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const shots = process.env["VIZMODE_SHOTS"];

const TOKEN = "review-token-for-the-e2e-0123456789abcdef";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Three dots in a row",
      description: "A story published under a Creative Commons license.",
      category: "math",
    },
    script: [
      { say: "One dot sits alone in the middle of the frame." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
      { say: "Then two more join it, one on each side." },
      { add: { id: "b", use: "Dot", props: { at: [-2, 0] } } },
      { add: { id: "c", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
];

/** A beat Ada adds once her story is published, and submits as a change. */
const EDIT: Record<string, unknown> = {
  script: [
    { say: "A fourth dot waits for review before anyone sees it." },
    { add: { id: "d", use: "Dot", props: { at: [4, 0] } } },
  ],
};

const SA_DEED = "https://creativecommons.org/licenses/by-sa/4.0/";

function has(command: string): boolean {
  try {
    execFileSync(command, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function listening(): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
  };
}

/** Chrome, signed in as the person whose cookies `browser` holds. */
async function signedIn(
  chrome: import("playwright-core").Browser,
  browser: Browser,
): Promise<BrowserContext> {
  const context = await chrome.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 2,
    acceptDownloads: true,
  });
  await context.addCookies(
    [...browser.cookies(AUTH)].map(([name, value]) => ({
      name,
      value,
      domain: "localhost",
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "Lax" as const,
    })),
  );
  return context;
}

/**
 * Opens the Share sheet. A click before the page's island has hydrated
 * does nothing, so it clicks again until the sheet shows.
 */
async function openShare(page: Page): Promise<void> {
  const sheet = page.locator(".vm-popover");
  for (let tries = 0; tries < 20; tries++) {
    await page.getByRole("button", { name: "Share", exact: true }).click();
    try {
      await sheet.waitFor({ state: "visible", timeout: 1000 });
      return;
    } catch {
      // Not hydrated yet.
    }
  }
  throw new Error("the Share sheet never opened");
}

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== undefined) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shots, `${name}.png`) });
  }
}

void suite(
  "Creative Commons licenses through the site",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let port: http.Server;

    before(async () => {
      if (shots !== undefined) {
        fs.mkdirSync(shots, { recursive: true });
      }
      const recorded = await recordNarration([...STEPS, EDIT]);
      ({ server: port, origin: SITE } = await listening());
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
      const { url } = await harness.listen();
      const mcp = harness.getWorker("vizmode-mcp");
      const auth = harness.getWorker("vizmode-auth");
      const site = harness.getWorker("vizmode");
      const fetch: Fetch = (input, init) => {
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
      s = {
        server: harness,
        fetch,
        url,
        site: (input, init) => fetch(new URL(input, SITE), init),
      };
      // Chrome reaches the site through the port, cookies, bodies and all.
      port.on("request", (req, res) => {
        void (async () => {
          const chunks: Buffer[] = [];
          for await (const c of req) {
            chunks.push(c as Buffer);
          }
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === "string") {
              headers.set(k, v);
            }
          }
          const method = req.method ?? "GET";
          const r = await site.fetch(new URL(req.url ?? "/", SITE), {
            method,
            headers: headers as never,
            redirect: "manual",
            ...(method === "GET" || method === "HEAD"
              ? {}
              : { body: Buffer.concat(chunks) }),
          });
          const out: Record<string, string> = {};
          (r.headers as unknown as Headers).forEach((v, k) => {
            out[k] = v;
          });
          res.writeHead(r.status, out);
          res.end(Buffer.from(await r.arrayBuffer()));
        })().catch((err: unknown) => {
          // A request Chrome let go of mid-answer has nothing to answer.
          if (res.headersSent) {
            res.destroy();
            return;
          }
          res.writeHead(500);
          res.end(String(err));
        });
      });
      await seed(s, recorded);
    });

    after(async () => {
      port?.close();
      await harness?.close();
    });

    void test("publish under a license, approve, view, copy, and publish the copy under the license it carries", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const eve = await person(s, "eve@example.com", true, "claude-ai");
      const id = await replay(ada.client, STEPS);
      await viewPage(ada.browser, `/s/${id}`);
      await narrated(ada.browser, id);
      const toPage = await ada.browser.request(`${SITE}/mine/${id}`);
      const page = /^\/story\/([\w-]{22})$/.exec(
        toPage.headers.get("location") ?? "",
      )?.[1];
      assert.ok(page !== undefined);
      await toPage.arrayBuffer();

      let out = "";
      const review = async (...argv: string[]) => {
        out = "";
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
      const galleryIdOf = async (title: string, credit: string) => {
        const listed = await review("list");
        const gid = new RegExp(
          `^([\\w-]{12}) {2}in-review {2}math {2}CC BY-SA 4\\.0 by ${credit} {2}"${title}"`,
          "m",
        ).exec(listed)?.[1];
        assert.ok(gid !== undefined, listed);
        return gid;
      };

      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        // Ada publishes from her Share sheet: CC BY 4.0 is preset, her
        // account's name is the credit; she chooses ShareAlike and a
        // pen name, and confirms once.
        const adas = await signedIn(chrome, ada.browser);
        const tab = await adas.newPage();
        await tab.goto(`${SITE}/story/${page}`);
        await openShare(tab);
        await tab.getByText("Publish to the gallery", { exact: true }).click();
        const license = tab.getByRole("combobox", { name: "License" });
        await license.waitFor();
        assert.match((await license.textContent()) ?? "", /CC BY 4\.0/);
        const credit = tab.getByLabel("Credit as");
        const adasHandle =
          /data-handle[^>]*>(?:<a[^>]*>)?@(?:<!-- -->)?([\w-]+)/.exec(
            await (await ada.browser.request(`${SITE}/account`)).text(),
          )?.[1];
        assert.match(adasHandle ?? "", /^[a-z]+-[a-z]+-\d{3}$/);
        assert.equal(
          await credit.inputValue(),
          adasHandle,
          "her handle, the default credit, never her account's name",
        );
        await tab.getByText(/as long as they credit you/).waitFor();
        await license.click();
        await tab.getByRole("option", { name: /CC BY-SA 4\.0/ }).click();
        await tab
          .getByText(/share what they make under the same license/)
          .waitFor();
        await credit.fill("Ada of the Dots");
        await shot(tab, "publish-step");
        // Submit answers at once: the story is kept for review after.
        const clicked = Date.now();
        await tab
          .getByRole("button", { name: "Submit under CC BY-SA 4.0" })
          .click();
        await tab.getByText("In review", { exact: true }).waitFor();
        const answered = Date.now() - clicked;
        assert.ok(answered < 3000, `Submit answered in ${answered} ms`);
        await tab
          .getByText(/Under CC BY-SA 4\.0, credited to Ada of the Dots\./)
          .waitFor();
        await shot(tab, "publish-in-review");

        // Approved while her sheet is open, the sheet follows.
        const gid = await galleryIdOf("Three dots in a row", "Ada of the Dots");
        await review("approve", gid, "--yes");
        await tab
          .getByText("Published", { exact: true })
          .first()
          .waitFor({ timeout: 45_000 });
        await tab.getByText("Anyone can find it in the gallery.").waitFor();
        await shot(tab, "publish-approved-while-open");
        await adas.close();

        // A visitor sees the license on the story's page, its card,
        // its oEmbed answer and its downloads.
        const stranger = new Browser(s.fetch);
        const html = await (
          await stranger.request(`${SITE}/story/${page}`)
        ).text();
        assert.match(html, new RegExp(`<link rel="license" href="${SA_DEED}"`));
        assert.match(html, /<meta name="author" content="Ada of the Dots"/);
        assert.match(html, /CC BY-SA 4\.0/);
        assert.match(html, /cc:attributionName[^>]*>Ada of the Dots</);
        const gallery = await (
          await stranger.request(`${SITE}/gallery?category=math`)
        ).text();
        assert.match(
          gallery,
          /title="CC BY-SA 4\.0, by Ada of the Dots"[^>]*>CC BY-SA</,
        );
        const oembed = (await (
          await stranger.request(
            `${SITE}/oembed?url=${encodeURIComponent(`${SITE}/story/${page}`)}`,
          )
        ).json()) as Record<string, string>;
        assert.equal(oembed["author_name"], "Ada of the Dots");
        assert.equal(oembed["license"], "CC BY-SA 4.0");
        assert.equal(oembed["license_url"], SA_DEED);
        const downloaded = await (
          await stranger.request(`${SITE}/story/${page}/export`)
        ).text();
        assert.match(
          downloaded,
          new RegExp(`<link rel="license" href="${SA_DEED}" />`),
        );
        assert.match(
          downloaded,
          new RegExp(`<a rel="license" href="${SA_DEED}">CC BY-SA 4\\.0</a>`),
        );
        assert.match(
          downloaded,
          /© \d{4} by <span property="cc:attributionName">Ada of the Dots<\/span>/,
        );
        assert.ok(
          downloaded.indexOf('<footer class="vizmode-license"') >
            downloaded.indexOf('id="vizmode-story"'),
          "the notice after the story's data",
        );

        // In Chrome, the visitor's page, and its video says its rights.
        const visitor = await chrome.newContext({
          viewport: { width: 1280, height: 900 },
          deviceScaleFactor: 2,
          acceptDownloads: true,
        });
        const view = await visitor.newPage();
        await view.goto(`${SITE}/story/${page}`);
        await view.getByRole("link", { name: "CC BY-SA 4.0" }).waitFor();
        await view.getByText("by Ada of the Dots").waitFor();
        await shot(view, "visitor-page");
        await openShare(view);
        await view.getByRole("button", { name: /^Download/ }).click();
        const video = view.getByRole("button", { name: /Video/ });
        // Chrome makes videos, so the row comes once the browser has said
        // it can: counted at once, it was often not there yet, and the
        // video went unmade and unchecked.
        await video.waitFor({ timeout: 30_000 });
        if (has("ffprobe")) {
          // The file, or the row's own words for why there is none.
          const download = view.waitForEvent("download", { timeout: 240_000 });
          await video.click();
          const failed = view
            .getByText("The video wasn’t made")
            .waitFor({ timeout: 240_000 })
            .then(async () => {
              const why = await view
                .locator(".vm-hint[data-tone=attention]")
                .textContent();
              throw new Error(`the video wasn't made: ${why ?? ""}`);
            });
          download.catch(() => undefined);
          failed.catch(() => undefined);
          const file = await Promise.race([download, failed]);
          const dir = fs.mkdtempSync(
            path.join(os.tmpdir(), "vizmode-license-"),
          );
          try {
            const saved = path.join(dir, "story.mp4");
            await file.saveAs(saved);
            const tags = (
              JSON.parse(
                execFileSync(
                  "ffprobe",
                  [
                    "-v",
                    "error",
                    "-show_entries",
                    "format_tags",
                    "-of",
                    "json",
                    saved,
                  ],
                  { encoding: "utf8" },
                ),
              ) as { format: { tags: Record<string, string> } }
            ).format.tags;
            assert.equal(tags["artist"], "Ada of the Dots");
            assert.match(
              tags["copyright"] ?? "",
              /^© \d{4} Ada of the Dots\. Licensed under CC BY-SA 4\.0/,
            );
            assert.equal(tags["LICENSE"], SA_DEED);
            assert.equal(tags["title"], "Three dots in a row");
          } finally {
            fs.rmSync(dir, { recursive: true, force: true });
          }
        }
        await visitor.close();

        // Eve copies it from its page into a story of her own (by the
        // address the service takes for the app's, here its own).
        const copied = await call(eve.client, "scene_new", {
          from: `${MCP}/story/${page}`,
        });
        assert.equal(copied.isError, false, copied.text);
        assert.match(
          copied.text,
          /copied from "Three dots in a row", by Ada of the Dots under CC BY-SA 4\.0:/,
        );
        const copy = sessionOf(copied.text);
        await viewPage(eve.browser, `/s/${copy}`);
        await narrated(eve.browser, copy);
        const toCopy = await eve.browser.request(`${SITE}/mine/${copy}`);
        const copyPage = /^\/story\/([\w-]{22})$/.exec(
          toCopy.headers.get("location") ?? "",
        )?.[1];
        assert.ok(copyPage !== undefined);
        await toCopy.arrayBuffer();

        // The service refuses any license ShareAlike doesn't allow,
        // whatever the page sends.
        const posted = await eve.browser.request(`${SITE}/mine/${copy}`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            origin: SITE,
          },
          body: new URLSearchParams({
            action: "publish",
            license: "by",
            credit: "Eve",
          }).toString(),
        });
        const refusal = (await posted.json()) as Outcome;
        assert.equal(refusal.ok, false);
        assert.match(
          refusal.ok ? "" : refusal.problems.join(" "),
          /publish it under CC BY-SA 4\.0/,
        );

        // Her sheet offers only CC BY-SA 4.0, and says why.
        const eves = await signedIn(chrome, eve.browser);
        const hers = await eves.newPage();
        await hers.goto(`${SITE}/story/${copyPage}`);
        await hers
          .getByText(/Made from “Three dots in a row” by Ada of the Dots/)
          .first()
          .waitFor();
        await openShare(hers);
        await hers.getByText("Publish to the gallery", { exact: true }).click();
        await hers
          .getByText(
            "Made from “Three dots in a row” by Ada of the Dots under CC BY-SA 4.0, which carries to copies.",
          )
          .waitFor();
        assert.equal(
          await hers.getByRole("combobox", { name: "License" }).count(),
          0,
          "no choice to make",
        );
        await hers.getByLabel("Credit as").fill("Eve");
        await shot(hers, "publish-copy-step");
        await hers
          .getByRole("button", { name: "Submit under CC BY-SA 4.0" })
          .click();
        await hers.getByText("In review", { exact: true }).waitFor();
        await eves.close();

        const theirs = await galleryIdOf("Three dots in a row", "Eve");
        await review("approve", theirs, "--yes");
        const copyHtml = await (
          await stranger.request(`${SITE}/story/${copyPage}`)
        ).text();
        assert.match(copyHtml, /cc:attributionName[^>]*>Eve</);
        assert.match(copyHtml, /Made from/);
        assert.match(copyHtml, new RegExp(`href="/gallery/${gid}"`));
        assert.match(copyHtml, /by Ada of the Dots,/);

        // Ada adds a beat and submits her changes from her Share sheet:
        // she is told they wait for review, and everyone else still sees
        // the story as it was approved until review approves them.
        await replay(ada.client, [{ ...EDIT, session: id }]);
        await narrated(ada.browser, id);
        const linesSeen = async () =>
          (
            (await (
              await stranger.request(`${SITE}/story/${page}/story.json`)
            ).json()) as { beats: { lines: { text: string }[] }[] }
          ).beats.flatMap((b) => b.lines.map((l) => l.text));
        const approvedLines = await linesSeen();
        assert.equal(approvedLines.length, 2);
        const again = await signedIn(chrome, ada.browser);
        const changing = await again.newPage();
        await changing.goto(`${SITE}/story/${page}`);
        await openShare(changing);
        await changing
          .getByText("Publish to the gallery", { exact: true })
          .click();
        await changing
          .getByRole("button", { name: "Submit changes", exact: true })
          .click();
        await changing
          .getByText(
            "Your changes wait for review. Until they're approved, the gallery keeps showing the story as it was approved.",
          )
          .waitFor();
        await changing
          .getByText(/Under CC BY-SA 4\.0, credited to Ada of the Dots\./)
          .waitFor();
        assert.equal(
          await changing.getByRole("combobox", { name: "License" }).count(),
          0,
          "a change keeps the license it was published under",
        );
        await shot(changing, "publish-changes-step");
        await changing
          .getByRole("button", { name: "Submit changes for review" })
          .click();
        await changing
          .getByText(
            "Your changes are waiting for review. Until they're approved, the gallery shows the story as it was approved.",
          )
          .waitFor();
        await changing.getByText("Published", { exact: true }).waitFor();
        await shot(changing, "publish-changes-in-review");
        // On a phone, as a sheet from the bottom.
        await changing.setViewportSize({ width: 390, height: 844 });
        await shot(changing, "publish-changes-in-review-phone");
        await changing.setViewportSize({ width: 1280, height: 900 });
        await changing.getByRole("button", { name: "Back" }).click();
        await changing
          .getByText("Changes in review", { exact: true })
          .waitFor();
        await shot(changing, "publish-changes-in-review-row");
        assert.deepEqual(await linesSeen(), approvedLines, "still as approved");

        // Review sees the change, and declines it with a reason she reads.
        const listedChange = await review("list");
        assert.match(
          listedChange,
          new RegExp(
            `^${gid}  in-review  math .* · a change to the published story: content, narration`,
            "m",
          ),
        );
        await review(
          "decline",
          gid,
          "--reason",
          "The fourth dot covers the caption.",
          "--yes",
        );
        await changing.reload();
        await openShare(changing);
        await changing
          .getByText("Publish to the gallery", { exact: true })
          .click();
        await changing
          .getByText(
            "Your changes weren't accepted. The fourth dot covers the caption. The gallery still shows the story as it was approved.",
          )
          .waitFor();
        await shot(changing, "publish-changes-declined");
        assert.deepEqual(await linesSeen(), approvedLines);

        // Submitted again and approved, the gallery shows the change.
        await changing
          .getByRole("button", { name: "Submit changes", exact: true })
          .click();
        await changing
          .getByRole("button", { name: "Submit changes for review" })
          .click();
        await changing
          .getByText("Your changes are waiting for review.", { exact: false })
          .waitFor();
        await review("approve", gid, "--yes");
        assert.equal((await linesSeen()).length, 3, "approved");
        await changing.reload();
        await openShare(changing);
        await changing
          .getByText("Publish to the gallery", { exact: true })
          .click();
        await changing
          .getByRole("button", { name: "Submit changes", exact: true })
          .click();
        await changing
          .getByRole("button", { name: "Submit changes for review" })
          .click();
        await changing
          .getByText(
            "Nothing to review: the gallery already shows the story as it stands.",
          )
          .waitFor();
        await shot(changing, "publish-changes-nothing-to-review");
        await again.close();
      } finally {
        await chrome.close();
      }
      await ada.client.close();
      await eve.client.close();
      assert.deepEqual(refused(harness), []);
    });
  },
);
