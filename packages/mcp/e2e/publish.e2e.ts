/**
 * Submitting to the gallery from the Share sheet, through the whole
 * local stack: vizmode-mcp, vizmode-auth and the site as `pnpm build`
 * built them, the site behind a real port for Chrome. Submit answers at
 * once, in review, while the story is kept for review in the
 * background. Ada's assistant commits a beat before it is kept, so it
 * can't be: her sheet, open all along, says so with the reason and
 * offers Submit again. Submitted again and kept, it is approved, and
 * her open sheet follows to Published.
 *
 * A story its assistant never described lists what the gallery asks,
 * and Submit waits; its missing description is added in the story's
 * Edit details dialog, opened over the sheet from the item, which takes
 * the focus, closes alone on Escape and leaves the sheet beneath still.
 * Saved, the person is back on the step with the item ticked and the
 * focus on Submit, and submits it; the model's description is refused
 * from then on. On a wide screen and a phone, light and dark, with axe
 * finding nothing. A new account's person who changed the handle they
 * were given finds the sheet crediting the new one.
 *
 * The Worker's "prepare-waits" fault (cloudflare.ts) leaves each
 * snapshot to the story's alarm's next run for another reason, as a
 * change to the story or its shelf makes, so the test holds the moment
 * before it is kept.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps screenshots of the sheet at each step.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import type { BrowserContext, Page } from "playwright-core";
import type { Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Browser, Fetch } from "../../auth/test/browser.ts";
import { runReview } from "../scripts/review.ts";
import { audit } from "../test/axe.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  rowsOf,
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
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { openStoryShare } from "./story-share.ts";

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
      title: "A lever and its fulcrum",
      description: "Why a long lever lifts a heavy stone.",
      category: "science",
    },
    script: [
      { say: "A stone sits at one end of a plank." },
      { add: { id: "a", use: "Dot", props: { at: [-2, 0] } } },
      { say: "The fulcrum sits close beside it." },
      { add: { id: "b", use: "Dot", props: { at: [-1, 0] } } },
    ],
  },
];

/** A story its assistant titled and never described. */
const UNDESCRIBED: Record<string, unknown> = {
  story: { title: "Why bread rises", category: "food-home-and-craft" },
  script: [
    { say: "Yeast breathes out gas, and the dough holds it." },
    { add: { id: "a", use: "Dot", props: {} } },
  ],
};

/** Its assistant's next beat, which describes it too late. */
const KNEADED: Record<string, unknown> = {
  script: [
    { say: "Knead it, and it holds more." },
    { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
  ],
};

/** A beat Ada's assistant commits while she submits. */
const EDIT: Record<string, unknown> = {
  script: [
    { say: "Push down on the far end, and the stone rises." },
    { add: { id: "c", use: "Dot", props: { at: [3, 0] } } },
  ],
};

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

/** Opens the Share sheet from the player's Share, the page's one. */
async function openShare(page: Page): Promise<void> {
  await openStoryShare(page, page.locator(".vm-popover"));
}

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== undefined) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shots, `${name}.png`) });
  }
}

void suite(
  "submitting from the Share sheet",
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
      // Each story's lines, played as a story of its own.
      const recorded = new Map([
        ...(await recordNarration([...STEPS, EDIT])),
        ...(await recordNarration([UNDESCRIBED, KNEADED])),
      ]);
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
              VIZMODE_TEST_FAULTS: "prepare-waits",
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

    void test("Submit answers at once; a story changed before it is kept asks to be submitted again; the open sheet follows", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const id = await replay(ada.client, STEPS);
      await viewPage(ada.browser, `/s/${id}`);
      await narrated(ada.browser, id);
      const toPage = await ada.browser.request(`${SITE}/mine/${id}`);
      const page = /^\/story\/([\w-]{22})$/.exec(
        toPage.headers.get("location") ?? "",
      )?.[1];
      assert.ok(page !== undefined);
      await toPage.arrayBuffer();
      // Its poster drawn after its last change: its alarm is idle.
      for (let i = 0; i < 300; i++) {
        const rows = await rowsOf(
          s,
          "StoryDomain",
          id,
          "SELECT stale FROM Poster",
        );
        if (rows[0]?.["stale"] === 0) {
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      /** The story as the open sheet asks for it (GET as JSON). */
      const asked = async () => {
        const r = await ada.browser.request(`${SITE}/mine/${id}`, {
          headers: { accept: "application/json" },
        });
        assert.equal(r.status, 200);
        assert.match(r.headers.get("cache-control") ?? "", /no-store/);
        const o = (await r.json()) as Outcome;
        assert.ok(o.ok, JSON.stringify(o));
        return o.story;
      };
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

      // At the scale its contexts emulate: it presses the player's Share,
      // inside the story's sandboxed frame (see launchChromium).
      const chrome = await launchChromium({ scale: 2 });
      try {
        const adas = await signedIn(chrome, ada.browser);
        const tab = await adas.newPage();
        await tab.goto(`${SITE}/story/${page}`);
        await openShare(tab);
        await tab.getByText("Publish to the gallery", { exact: true }).click();
        await shot(tab, "submit-1-form");

        // Submit answers at once, in review, before anything is kept.
        const clicked = Date.now();
        await tab
          .getByRole("button", { name: "Submit under CC BY 4.0" })
          .click();
        await tab.getByText("In review", { exact: true }).waitFor();
        const answered = Date.now() - clicked;
        assert.ok(answered < 3000, `Submit answered in ${answered} ms`);
        await tab
          .getByText("It's listed once the review approves it.")
          .waitFor();
        await tab.getByText("Private · in review").waitFor();
        assert.equal((await asked()).publication?.prepared, false);
        await shot(tab, "submit-2-in-review");

        // Her assistant commits a beat before it is kept: the sheet,
        // open all along, says it wasn't submitted, and why.
        await replay(ada.client, [{ ...EDIT, session: id }]);
        await narrated(ada.browser, id);
        await tab
          .getByText("Not submitted.", { exact: true })
          .waitFor({ timeout: 30_000 });
        await tab
          .getByText(
            /Not submitted\. The story changed while it was being submitted\. Submit it again once your AI has finished\.$/,
          )
          .waitFor();
        await tab.getByText("Private · not submitted").waitFor();
        const again = tab.getByRole("button", {
          name: "Submit again under CC BY 4.0",
        });
        await again.waitFor();
        const held = await asked();
        assert.equal(held.publication?.state, "held");
        assert.equal(held.publication?.prepared, false);
        await shot(tab, "submit-3-not-submitted");

        // Submitted again: in review at once, and kept the next time its
        // story is looked at, here as its shelf changes.
        await again.click();
        await tab.getByText("In review", { exact: true }).waitFor();
        const shelf = await ada.browser.request(`${SITE}/mine/${id}`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            origin: SITE,
          },
          body: new URLSearchParams({
            action: "category",
            category: "how-things-work",
          }).toString(),
        });
        assert.equal(shelf.status, 200);
        await shelf.arrayBuffer();
        for (let i = 0; i < 200; i++) {
          if ((await asked()).publication?.prepared === true) {
            break;
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        assert.equal((await asked()).publication?.prepared, true);

        // Approved while her sheet is open, the sheet follows.
        const listed = await review("list");
        const gid = /^([\w-]{12}) {2}in-review {2}science /m.exec(listed)?.[1];
        assert.ok(gid !== undefined, listed);
        await review("approve", gid, "--yes");
        await tab
          .getByText("Published", { exact: true })
          .first()
          .waitFor({ timeout: 45_000 });
        await tab.getByText("Anyone can find it in the gallery.").waitFor();
        await shot(tab, "submit-4-published");

        // Published and not shared, the sheet never says only she can
        // watch it, and says what a link would do.
        await tab.getByRole("button", { name: "Back" }).click();
        await tab
          .getByText("Anyone can watch the approved version from the gallery.")
          .waitFor();
        assert.equal(
          await tab.getByText("Only you can watch this story.").count(),
          0,
        );
        await tab
          .getByText(/^A link is the same address as its gallery page\./)
          .waitFor();
        await shot(tab, "submit-5-published-not-shared");
        // Shared: stopping sharing says the gallery version stays.
        await tab.getByRole("button", { name: "Create link" }).click();
        await tab
          .getByText(
            /^Anyone can watch the approved version from the gallery\. If you unpublish the story, the link keeps it playing/,
          )
          .waitFor();
        await tab
          .getByRole("button", { name: "Stop sharing", exact: true })
          .click();
        await tab
          .getByText(
            /^While it's in the gallery, the approved version stays public at this address and in its embeds\./,
          )
          .waitFor();
        await shot(tab, "submit-6-stop-sharing-published");
        await tab.getByRole("button", { name: "Cancel" }).click();
        // Unpublish asks first, saying the link keeps it playing.
        await tab.getByText("Publish to the gallery", { exact: true }).click();
        await tab.getByRole("button", { name: "Unpublish" }).click();
        await tab
          .getByText(
            /^It leaves the gallery, but it's shared, so it keeps playing at its link/,
          )
          .waitFor();
        await shot(tab, "submit-7-unpublish-shared");
        await tab
          .getByRole("alertdialog")
          .getByRole("button", { name: "Unpublish" })
          .click();
        for (let i = 0; i < 100; i++) {
          if ((await asked()).publication === null) {
            break;
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        const after = await asked();
        assert.equal(after.publication, null, "out of the gallery");
        assert.notEqual(after.share, null, "and still shared");
        await adas.close();
      } finally {
        await chrome.close();
      }
      assert.deepEqual(refused(harness), []);
    });

    void test("publishing a story with no description adds one in Edit details, over the sheet, and submits it once the item is ticked", async () => {
      const pat = await person(s, "pat@example.com", true, "claude-ai");
      // At the scale its contexts emulate: it presses the player's Share,
      // inside the story's sandboxed frame (see launchChromium).
      const chrome = await launchChromium({ scale: 2 });
      try {
        for (const [kind, viewport] of [
          ["desktop", { width: 1280, height: 900 }],
          ["phone", { width: 390, height: 844 }],
        ] as const) {
          for (const colorScheme of ["light", "dark"] as const) {
            const at = (name: string) => `${name}-${kind}-${colorScheme}`;
            // A story the model titled and never described, narrated.
            const made = await call(pat.client, "scene_new");
            const id = await replay(pat.client, [
              { ...UNDESCRIBED, session: sessionOf(made.text) },
            ]);
            await viewPage(pat.browser, `/s/${id}`);
            await narrated(pat.browser, id);

            const context = await chrome.newContext({
              viewport,
              ...(kind === "phone" ? { isMobile: true, hasTouch: true } : {}),
              deviceScaleFactor: 2,
              colorScheme,
            });
            await context.addCookies(
              [...pat.browser.cookies(AUTH)].map(([name, value]) => ({
                name,
                value,
                domain: "localhost",
                path: "/",
                secure: true,
                httpOnly: true,
                sameSite: "Lax" as const,
              })),
            );
            const tab = await context.newPage();
            const errors: string[] = [];
            tab.on("pageerror", (e) => errors.push(e.message));
            const look = async (name: string) => {
              await tab.waitForTimeout(450);
              const found = await audit(tab);
              assert.deepEqual(found, [], `${name}: ${JSON.stringify(found)}`);
              if (shots !== undefined) {
                await tab.screenshot({ path: path.join(shots, `${name}.png`) });
              }
            };
            /**
             * What has the focus, by its name or its label, once it is
             * `name`, or after a few seconds of its being something else:
             * a dialog hands it back a moment after it has gone.
             */
            const focused = async (name: string) => {
              const now = () =>
                tab.evaluate(() => {
                  const el = document.activeElement;
                  const label =
                    el instanceof HTMLInputElement ||
                    el instanceof HTMLTextAreaElement
                      ? el.labels?.[0]?.textContent
                      : null;
                  return (
                    el?.getAttribute("aria-label") ??
                    label ??
                    el?.textContent ??
                    ""
                  ).trim();
                });
              let at = await now();
              for (let i = 0; i < 40 && at !== name; i++) {
                await tab.waitForTimeout(50);
                at = await now();
              }
              return at.slice(0, 80);
            };

            await tab.goto(`${SITE}/mine/${id}`);
            await tab.waitForURL(/\/story\//);
            // The sheet, from the player's Share: a bottom sheet on a
            // phone, a popover beside the button on a wide screen.
            const sheet = tab.locator(
              ".vm-sheet, .vm-popover[data-size=sheet]",
            );
            await openStoryShare(tab, sheet);
            await sheet
              .getByRole("button", { name: /^Publish to the gallery/ })
              .click();
            // What it needs: the missing description an item to add, no
            // field of its own here, and Submit waiting for it.
            await sheet
              .getByText("Before it can be listed, it needs:")
              .waitFor();
            const add = sheet.getByRole("button", {
              name: "Add a description",
            });
            await add.waitFor();
            assert.equal(
              await sheet.getByRole("button", { name: "Add a title" }).count(),
              0,
            );
            // No field but the credit's.
            assert.deepEqual(
              await sheet
                .getByRole("textbox")
                .evaluateAll((all) =>
                  all.map(
                    (el) => (el as HTMLInputElement).labels?.[0]?.textContent,
                  ),
                ),
              ["Credit as"],
            );
            const text = await sheet.innerText();
            assert.doesNotMatch(text, /assistant|your AI/i);
            const submit = sheet.getByRole("button", { name: /^Submit under/ });
            assert.ok(await submit.isDisabled(), "Submit waits for it");
            await look(at("publish-needs-description"));

            // Edit details, over the sheet, on the field it was asked for.
            const details = tab.getByRole("dialog", { name: "Edit details" });
            await add.click();
            await details.waitFor();
            assert.equal(await focused("Description"), "Description");
            assert.equal(
              await details.getByLabel("Title").inputValue(),
              "Why bread rises",
            );
            await details
              .getByText(
                "What you type here is yours: your AI won't change it.",
              )
              .waitFor();
            // Escape closes the dialog alone, back on what opened it. Pressed
            // as a person would, not within a few milliseconds of its
            // opening: Radix moves Escape from the sheet to the dialog a
            // render after the dialog mounts.
            await tab.waitForTimeout(250);
            await tab.keyboard.press("Escape");
            await details.waitFor({ state: "hidden" });
            assert.equal(
              await focused("Add a description"),
              "Add a description",
            );
            await tab.waitForTimeout(400);
            assert.ok(await sheet.isVisible(), "the sheet stays open");

            await add.click();
            await details.waitFor();
            await details
              .getByLabel("Description")
              .fill(
                "Yeast breathes out gas as it feeds, and the dough's gluten holds it.",
              );
            if (kind === "phone") {
              // Scrolling the dialog leaves the sheet beneath it still.
              const before = await sheet.evaluate((el) => el.scrollTop);
              const box = await details.boundingBox();
              assert.ok(box !== null);
              await tab.mouse.move(
                box.x + box.width / 2,
                box.y + box.height / 2,
              );
              await tab.mouse.wheel(0, 400);
              assert.equal(await sheet.evaluate((el) => el.scrollTop), before);
            }
            await look(at("publish-details-dialog"));
            await details.getByRole("button", { name: "Save" }).click();
            await details.waitFor({ state: "hidden" });

            // Back on the step: the item ticked, and Submit, with the focus.
            await sheet
              .locator('.vm-checklist li[data-met="true"]', {
                hasText: "A description",
              })
              .waitFor();
            assert.equal(await add.count(), 0);
            assert.ok(
              await submit.isEnabled(),
              "Submit waits for nothing more",
            );
            await tab.waitForFunction(() =>
              document.activeElement?.classList.contains("publish-submit"),
            );
            await sheet.getByText("Description added.").waitFor({
              state: "attached",
            });
            await look(at("publish-description-added"));

            // Submitted.
            await submit.click();
            await sheet.getByText("In review", { exact: true }).waitFor();
            await look(at("publish-submitted"));
            assert.deepEqual(errors, []);
            await context.close();

            // The person's description is theirs: the model's is refused.
            const asked = await call(pat.client, "scene_beat", {
              ...KNEADED,
              session: id,
              story: { description: "The model's own description." },
            });
            assert.match(
              asked.text,
              /story\.description: the user wrote this story's description, so it stays/,
            );
          }
        }
      } finally {
        await chrome.close();
      }
      await pat.client.close();
      assert.deepEqual(refused(harness), []);
    });

    void test("the sheet credits the handle a new account was given as its person changed it", async () => {
      const kim = await person(s, "kim@example.com", true, "claude-ai");
      const made = await call(kim.client, "scene_new");
      const id = await replay(kim.client, [
        { ...UNDESCRIBED, session: sessionOf(made.text) },
      ]);
      await viewPage(kim.browser, `/s/${id}`);
      await narrated(kim.browser, id);
      // She changes the handle she was given, as her Account page does.
      const changed = await kim.browser.request(`${SITE}/account`, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/x-www-form-urlencoded",
          origin: SITE,
        },
        body: "action=handle&handle=kim-draws",
      });
      assert.equal(changed.status, 200, await changed.clone().text());

      const chrome = await launchChromium({ scale: 2 });
      try {
        const context = await chrome.newContext({
          viewport: { width: 1280, height: 900 },
          deviceScaleFactor: 2,
        });
        await context.addCookies(
          [...kim.browser.cookies(AUTH)].map(([name, value]) => ({
            name,
            value,
            domain: "localhost",
            path: "/",
            secure: true,
            httpOnly: true,
            sameSite: "Lax" as const,
          })),
        );
        const tab = await context.newPage();
        const errors: string[] = [];
        tab.on("pageerror", (e) => errors.push(e.message));
        await tab.goto(`${SITE}/mine/${id}`);
        await tab.waitForURL(/\/story\//);
        const sheet = tab.locator(".vm-sheet, .vm-popover[data-size=sheet]");
        await openStoryShare(tab, sheet);
        await sheet
          .getByRole("button", { name: /^Publish to the gallery/ })
          .click();
        const credit = sheet.getByLabel("Credit as");
        await credit.waitFor();
        assert.equal(await credit.inputValue(), "kim-draws");
        if (shots !== undefined) {
          await tab.screenshot({
            path: path.join(shots, "publish-credit-after-handle.png"),
          });
        }
        assert.deepEqual(errors, []);
      } finally {
        await chrome.close();
      }
      await kim.client.close();
      assert.deepEqual(refused(harness), []);
    });
  },
);
