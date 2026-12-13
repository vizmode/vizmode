/**
 * A story's pictures, drawn in the site's player, through the whole
 * local stack: vizmode-mcp, vizmode-auth and the site as `pnpm build`
 * built them, the site behind a real port. Ada's assistant commits a
 * story showing two pictures, one given as data and one by its https
 * address (the Worker's test web, behind the network guard), which
 * the story stores under names. Then, in Chromium and WebKit, each
 * picture draws with its own pixels: on the story's page as its owner
 * sees it (live, from its session), as a visitor sees it once it is
 * published, and in its embed.
 *
 * The player runs in a sandboxed frame whose origin is opaque, under a
 * CSP that lets it load nothing (security.ts's STORY_CSP), so a picture
 * draws only if the page around it hands over its bytes, as it does
 * narration's (packages/viewer's relay.ts).
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps a screenshot of each page.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import type {
  Browser as Launched,
  BrowserContext,
  Frame,
  Page,
} from "playwright-core";
import type { Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import { Browser } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import { runReview } from "../scripts/review.ts";
import { narrated } from "../test/narration.ts";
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
import { launchChromium, launchWebkit } from "../../host-local/e2e/launch.ts";
import { settled } from "../../host-local/e2e/settled.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const shots = process.env["VIZMODE_SHOTS"];

const TOKEN = "review-token-for-the-e2e-0123456789abcdef";

/** The test web's 4 by 3 red PNG, rgb(220, 60, 40) (picture-test-web.ts). */
const WEB_DOT = "https://images.example.com/dot.png";

/** A PNG of `w` by `h` pixels of one RGB color. */
function solid(w: number, h: number, rgb: readonly number[]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: w * 3 }, (_, i) => rgb[i % 3]!)),
  ]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(Array(h).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A blue picture, given as data. */
const BLUE = `data:image/png;base64,${solid(64, 48, [20, 60, 230]).toString("base64")}`;

const BEAT = {
  story: {
    title: "Two pictures",
    description: "One picture given as data, one fetched by its address.",
    category: "science",
  },
  script: [
    {
      add: [
        {
          id: "blue",
          use: "Image",
          props: { src: BLUE, height: 3, radius: 0 },
          place: { center: [-3, 0] },
        },
        {
          id: "red",
          use: "Image",
          props: { src: WEB_DOT, height: 3, radius: 0 },
          place: { center: [3, 0] },
        },
      ],
    },
    { say: "A blue picture on the left, and a red one on the right." },
  ],
};

/**
 * A picture as the player drew it: the scheme of the URL it was given,
 * its loaded size, its middle's color, and its size on the stage.
 */
interface Drawn {
  readonly scheme: string;
  readonly width: number;
  readonly height: number;
  readonly rgb: readonly number[];
  readonly shown: { readonly w: number; readonly h: number };
}

/**
 * The pictures the player in `frame` draws, once it draws two: each
 * `<image>` of its stage loaded again as the frame itself loads it,
 * under its own CSP, measured and sampled in its middle.
 */
async function drawnPictures(frame: Frame): Promise<Drawn[]> {
  await frame.waitForFunction(
    () =>
      [...document.querySelectorAll("svg.stage image")].filter(
        (i) => (i.getAttribute("href") ?? "") !== "",
      ).length >= 2,
    undefined,
    { timeout: 60_000 },
  );
  return frame.evaluate(async () => {
    const out: Drawn[] = [];
    for (const el of document.querySelectorAll("svg.stage image")) {
      const href = el.getAttribute("href") ?? "";
      const img = new Image();
      img.src = href;
      await img.decode().catch(() => undefined);
      let rgb = [0, 0, 0];
      if (img.naturalWidth > 0) {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const g = canvas.getContext("2d")!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(
          Math.floor(img.naturalWidth / 2),
          Math.floor(img.naturalHeight / 2),
          1,
          1,
        ).data;
        rgb = [d[0]!, d[1]!, d[2]!];
      }
      const box = el.getBoundingClientRect();
      out.push({
        scheme: href.split(":")[0]!,
        width: img.naturalWidth,
        height: img.naturalHeight,
        rgb,
        shown: { w: box.width, h: box.height },
      });
    }
    return out;
  });
}

/** Whether `rgb` is near `want`, as color management may move it. */
function near(rgb: readonly number[], want: readonly number[]): boolean {
  return rgb.every((c, i) => Math.abs(c - want[i]!) <= 24);
}

/**
 * Asserts the player in `frame` draws the blue and the red picture,
 * each from a blob: URL made in the frame from its bytes, with its own
 * pixels, at a size on the stage.
 */
async function drawsBoth(frame: Frame, where: string): Promise<void> {
  const drawn = await drawnPictures(frame);
  const said = `${where}: ${JSON.stringify(drawn)}`;
  const blue = drawn.find((d) => d.width === 64 && d.height === 48);
  const red = drawn.find((d) => d.width === 4 && d.height === 3);
  assert.ok(blue !== undefined && red !== undefined, said);
  assert.ok(near(blue.rgb, [20, 60, 230]), said);
  assert.ok(near(red.rgb, [220, 60, 40]), said);
  for (const d of drawn) {
    assert.equal(d.scheme, "blob", said);
    assert.ok(d.shown.w > 10 && d.shown.h > 10, said);
  }
}

/**
 * Collects what the player reports of its pictures on `page`, as it
 * says them to the console: a picture that could not be loaded.
 */
function pictureReports(page: Page): string[] {
  const said: string[] = [];
  page.on("console", (m) => {
    if (/picture .* could not be loaded/.test(m.text())) {
      said.push(m.text());
    }
  });
  return said;
}

/** The site's one player in a page, framed however deep. */
async function playerFrame(page: Page): Promise<Frame> {
  for (let i = 0; i < 600; i++) {
    const found = page
      .frames()
      .find((f) => /\/viewer\/[^#]*frame/.test(f.url()));
    if (found !== undefined) {
      return found;
    }
    await page.waitForTimeout(50);
  }
  throw new Error(`no player in ${page.url()}`);
}

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== undefined) {
    await settled(page);
    await page.screenshot({ path: path.join(shots, `${name}.png`) });
  }
}

/** A browser context signed in as the person whose cookies `browser` holds. */
async function signedIn(
  launched: Launched,
  browser: Browser,
): Promise<BrowserContext> {
  const context = await launched.newContext({
    viewport: { width: 1280, height: 900 },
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

void suite(
  "pictures in the site's player",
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
      port = http.createServer();
      await new Promise<void>((resolve) =>
        port.listen(0, "127.0.0.1", resolve),
      );
      SITE = `http://localhost:${(port.address() as AddressInfo).port}`;
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_TTS: "",
              VIZMODE_TEST_FAULTS: "test-voice,test-web",
              VIZMODE_REVIEWER: "fixture",
              VIZMODE_REVIEW_RETRY_MS: "100",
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
      // The browsers reach the site through the port, cookies and all.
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
    });

    void test("each picture draws with its pixels for the owner, a visitor and the embed, in Chromium and WebKit", async () => {
      const ada = await person(
        s,
        "ada.pictures@example.com",
        true,
        "claude-ai",
      );
      const r = await call(ada.client, "scene_beat", BEAT);
      assert.equal(r.isError, false, r.text);
      const id = sessionOf(r.text);
      // Both stored with the story under names, which the beat now gives.
      const held = /^pictures \(Image "src"\): (.*)$/m.exec(r.text)?.[1];
      assert.deepEqual(held?.split(" · ").sort(), [
        "dot (4×3)",
        held?.match(/picture-[0-9a-f]{10} \(64×48\)/)?.[0],
      ]);
      const b1 = await call(ada.client, "scene_get", {
        session: id,
        beat: "b1",
      });
      assert.ok(!b1.text.includes("https:"), b1.text);
      assert.ok(!b1.text.includes("base64"), "the data is never said back");
      await viewPage(ada.browser, `/s/${id}`);
      await narrated(ada.browser, id);

      const act = async (fields: Record<string, string>): Promise<Outcome> => {
        const res = await ada.browser.request(`${SITE}/mine/${id}`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            origin: SITE,
          },
          body: new URLSearchParams(fields).toString(),
        });
        assert.equal(res.status, 200, `${fields["action"]}: ${res.status}`);
        return (await res.json()) as Outcome;
      };
      const sent = await act({
        action: "publish",
        license: "by",
        credit: "Ada",
        pictures: "yes",
      });
      assert.ok(sent.ok, JSON.stringify(sent));
      const page = sent.story.page;

      let out = "";
      const review = (...argv: string[]) =>
        runReview(argv, {
          fetch: (u, init) => s.fetch(u, init),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (out += t),
        });
      let gid: string | undefined;
      for (let i = 0; i < 300 && gid === undefined; i++) {
        out = "";
        assert.equal(await review("list"), 0, out);
        gid = /^([\w-]{12}) {2}in-review\b.*"Two pictures"/m.exec(out)?.[1];
        if (gid === undefined) {
          await new Promise((res) => setTimeout(res, 100));
        }
      }
      assert.ok(gid !== undefined, out);
      assert.equal(await review("approve", gid, "--yes"), 0, out);
      // Published: a visitor's page is the story review approved.
      const stranger = new Browser(s.fetch);
      const visible = await stranger.request(`${SITE}/story/${page}`);
      assert.equal(visible.status, 200);
      await visible.text();

      for (const [name, launch] of [
        ["chromium", launchChromium],
        ["webkit", launchWebkit],
      ] as const) {
        const launched = await launch();
        /** Opens `at` and asserts its player draws both pictures. */
        const draws = async (
          context: BrowserContext,
          at: string,
          who: string,
        ): Promise<void> => {
          const tab = await context.newPage();
          const reports = pictureReports(tab);
          await tab.goto(`${SITE}${at}`);
          await drawsBoth(await playerFrame(tab), `${name}, ${who}`);
          assert.deepEqual(reports, [], `${name}, ${who}`);
          await shot(tab, `${name}-${who.replaceAll(" ", "-")}`);
        };
        try {
          // Its owner, signed in: the player follows the live session.
          const owner = await signedIn(launched, ada.browser);
          await draws(owner, `/story/${page}`, "owner");
          await owner.close();
          // A visitor, who sees the story review approved, and its embed
          // page, which other sites frame.
          const visitor = await launched.newContext({
            viewport: { width: 1280, height: 900 },
          });
          await draws(visitor, `/story/${page}`, "visitor");
          await draws(visitor, `/embed/${page}`, "embed");
          await visitor.close();
        } finally {
          await launched.close();
        }
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
