/**
 * The site and billing as an attacker meets them, through the whole
 * local stack: vizmode-mcp, vizmode-auth with billing on (test keys,
 * Stripe's API faked by the network guard) and the site as `pnpm
 * build` built it, behind a real port for Chromium. notebooks/
 * security.md, "The site and billing", says what each check stands for.
 *
 * - Every page the Worker draws carries the site's headers: framed
 *   only by the site (the embed page by anyone), nosniff, HTTPS alone,
 *   and a person's own pages kept by no cache.
 * - A post from another site changes nothing, whatever it claims or
 *   leaves out; Chromium's own cross-site form proves the same, and
 *   another site can't frame a page of the site's but the embed page.
 * - Another person, or no one, finds nothing of a private story or
 *   series: not its page, data, download, pictures, card or player,
 *   and every address of it answers them byte for byte as an id that
 *   names nothing does, so not even that it exists.
 * - The webhook takes only Stripe's signed, fresh thin events, each
 *   once, and acts on what Stripe's API says of them; a pack's price is
 *   the server's: no pack but those offered; and nothing sets up a
 *   charge for later, since auto top-up is gone.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, suite, test } from "node:test";
import type { Browser as Chrome, BrowserContext } from "playwright-core";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Outcome } from "@vizmode/site/contract";
import type { SeriesOutcome } from "@vizmode/site/series";
import { Browser } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import { launchChromium, launchWebkit } from "../../host-local/e2e/launch.ts";
import { settled } from "../../host-local/e2e/settled.ts";
import { audit } from "../test/axe.ts";
import type { Stack } from "../test/stack.ts";
import {
  AUTH,
  BEAT,
  MCP,
  authConfig,
  builtSiteWorker,
  call,
  mcpConfig,
  person,
  refused,
  sessionOf,
  webBuilt,
} from "../test/stack.ts";
import {
  deliverPayment,
  paymentEvents,
  paymentFixtures,
  signedNotification,
  standinPerson,
} from "../test/stripe-fixtures.ts";

const WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
const SECRET_KEY = "sk_test_0000000000000000000000000000";
const CHECKOUT = "https://checkout.stripe.com/c/pay/cs_test_fixture";
const PER_MINUTE = 860;
const HSTS = "max-age=31536000";

/**
 * How long one page may take. Most take a second or two; the longest
 * wait allowed inside a visit, for an island to wake, is 20 seconds.
 */
const VISIT_MS = 90_000;

/**
 * What a visit gives, or an error saying where it had got to when its time
 * ran out. A script run in a page has no limit of its own in Playwright,
 * so one that never answers would hold the test to its whole five minutes,
 * and say nothing of which page it was.
 */
async function inTime<T>(visit: Promise<T>, at: () => string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`no answer in ${VISIT_MS / 1000} s: ${at()}`)),
      VISIT_MS,
    );
  });
  try {
    return await Promise.race([visit, late]);
  } finally {
    clearTimeout(timer);
  }
}

const STRIPE_FIXTURES = {
  "POST https://api.stripe.com/v1/customers": JSON.stringify({
    id: "cus_fixture",
    object: "customer",
  }),
  // Bob's customer, deleted with his account.
  "DELETE https://api.stripe.com/v1/customers/cus_bob": JSON.stringify({
    id: "cus_bob",
    object: "customer",
    deleted: true,
  }),
  "POST https://api.stripe.com/v1/checkout/sessions": JSON.stringify({
    id: "cs_test_fixture",
    object: "checkout.session",
    url: CHECKOUT,
  }),
  // The payments the webhook is sent, as Stripe's API answers for them
  // when each thin event is read back: Ada's and Bob's 70-minute packs.
  ...paymentFixtures([
    ...["pi_sec_1", "pi_sec_2", "pi_sec_3"].map((intent) => ({
      email: "ada@example.com",
      intent,
      minutes: 70,
      cents: 1000,
    })),
    {
      email: "bob@example.com",
      intent: "pi_bob_1",
      minutes: 70,
      cents: 1000,
      customer: "cus_bob",
    },
  ]),
};

async function listening(host: string): Promise<{
  server: http.Server;
  origin: string;
}> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://${host}:${(server.address() as AddressInfo).port}`,
  };
}

/** Passes Chromium's requests to the site's Worker, as they came. */
function proxy(
  server: http.Server,
  origin: string,
  worker: { fetch: (url: URL, init: never) => Promise<unknown> },
): void {
  server.on("request", (req, res) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(chunk as Buffer);
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string") {
          headers.set(k, v);
        }
      }
      const r = (await worker.fetch(new URL(req.url ?? "/", origin), {
        method: req.method ?? "GET",
        headers,
        redirect: "manual",
        ...(chunks.length === 0 ? {} : { body: Buffer.concat(chunks) }),
      } as never)) as Response;
      const out: Record<string, string> = {};
      r.headers.forEach((v, k) => {
        out[k] = v;
      });
      res.writeHead(r.status, out);
      res.end(Buffer.from(await r.arrayBuffer()));
    })().catch((err: unknown) => {
      // Said here: a browser shows a failed cross-origin load only as
      // "access control checks", the 500 carrying no CORS header.
      console.error(`the proxy failed ${req.url ?? ""}: ${String(err)}`);
      res.writeHead(500);
      res.end(String(err));
    });
  });
}

/**
 * A payment's thin `v1.payment_intent.succeeded`, signed as Stripe signs
 * it at `t`: its notification's body, and its signature.
 */
function signed(
  intent: string,
  t = Math.floor(Date.now() / 1000),
  secret = WEBHOOK_SECRET,
): { body: string; signature: string } {
  return signedNotification(
    paymentEvents(intent)[1],
    "v1.payment_intent.succeeded",
    secret,
    t,
  );
}

void suite(
  "the site and billing, as an attacker meets them",
  { skip: !webBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let port: http.Server;
    let elsewhere: http.Server;
    let ELSEWHERE: string;
    let chrome: Chrome;
    let ada: Awaited<ReturnType<typeof person>>;
    let bob: Awaited<ReturnType<typeof person>>;
    let adaId: string;
    /** Ada's private story: its own id and its page's. */
    let story: { id: string; page: string };

    /** A post to the site as `who`'s browser, with `headers` as given. */
    const post = (
      who: Browser,
      path: string,
      fields: Record<string, string>,
      headers: Record<string, string>,
    ) =>
      who.request(`${SITE}${path}`, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/x-www-form-urlencoded",
          ...headers,
        },
        body: new URLSearchParams(fields).toString(),
      });
    const own = { origin: "" } as Record<string, string>;
    const mine = async (who: Browser, id: string): Promise<Outcome> =>
      (await (
        await who.request(`${SITE}/mine/${id}`, {
          headers: { accept: "application/json" },
        })
      ).json()) as Outcome;

    before(async () => {
      ({ server: port, origin: SITE } = await listening("localhost"));
      ({ server: elsewhere, origin: ELSEWHERE } = await listening("127.0.0.1"));
      own["origin"] = SITE;
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: { VIZMODE_NO_NETWORK: "1", VIZMODE_TTS: "off" },
            secrets: { ELEVENLABS_API_KEY: "", ANTHROPIC_API_KEY: "" },
          },
          {
            configPath: authConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_STANDIN: "1",
              VIZMODE_SITE_ORIGIN: SITE,
              VIZMODE_TEST_FIXTURES: JSON.stringify(STRIPE_FIXTURES),
              STRIPE_SECRET_KEY: SECRET_KEY,
              STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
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
          builtSiteWorker({ VIZMODE_STORIES: "service", VIZMODE_ORIGIN: SITE }),
        ],
      });
      const { url } = await harness.listen();
      const workers = {
        [AUTH]: harness.getWorker("vizmode-auth"),
        [MCP]: harness.getWorker("vizmode-mcp"),
        [SITE]: harness.getWorker("vizmode"),
      };
      const fetch: Fetch = (input, init) => {
        const w = workers[new URL(input).origin];
        if (w === undefined) {
          throw new Error(`a test reached for ${new URL(input).origin}`);
        }
        return w.fetch(
          new URL(input),
          init as never,
        ) as unknown as Promise<Response>;
      };
      s = {
        server: harness,
        fetch,
        url,
        site: (input, init) => fetch(new URL(input, SITE), init),
      };
      proxy(port, SITE, workers[SITE]!);
      chrome = await launchChromium();

      ada = await person(s, "ada@example.com", true, "claude-ai");
      bob = await person(s, "bob@example.com", true, "claude-ai");
      adaId = (ada.browser.cookie(AUTH, "__Host-vizmode-session") ?? "").split(
        ".",
      )[0]!;
      assert.match(adaId, /^[0-9a-f]{32}$/);
      const made = await call(ada.client, "scene_beat", BEAT);
      assert.equal(made.isError, false, made.text);
      const id = sessionOf(made.text);
      const found = await mine(ada.browser, id);
      assert.ok(found.ok, JSON.stringify(found));
      story = { id, page: found.story.page };
    });

    after(async () => {
      await chrome?.close();
      await ada?.client.close();
      await bob?.client.close();
      elsewhere?.close();
      port?.close();
      await harness?.close();
    });

    void test("every page the Worker draws carries the site's headers, and a person's own are kept by no cache", async () => {
      const visitor = ada.browser;
      for (const [path, framedBy, own] of [
        ["/gallery", "'self'", false],
        ["/mine", "'self'", true],
        ["/mine/series", "'self'", true],
        ["/account", "'self'", true],
        [`/story/${story.page}`, "'self'", true],
        ["/story/AAAAAAAAAAAAAAAAAAAAAA", "'self'", false],
        ["/oembed?url=x", "'self'", false],
        ["/embed/AAAAAAAAAAAAAAAAAAAAAA", "*", false],
      ] as const) {
        const r = await visitor.request(`${SITE}${path}`);
        await r.arrayBuffer();
        const h = r.headers;
        assert.match(
          h.get("content-security-policy") ?? "",
          new RegExp(
            `(^|; )frame-ancestors ${framedBy.replace("*", "\\*")}(;|$)`,
          ),
          path,
        );
        assert.equal(h.get("x-content-type-options"), "nosniff", path);
        assert.equal(h.get("strict-transport-security"), HSTS, path);
        assert.ok(h.has("referrer-policy"), path);
        if (own) {
          assert.match(h.get("cache-control") ?? "", /no-store/, path);
          assert.doesNotMatch(h.get("cache-control") ?? "", /public/, path);
        }
      }
      // The viewer API: data no browser runs, never kept publicly.
      const api = await ada.browser.request(`${SITE}/api/sessions/${story.id}`);
      assert.equal(api.status, 200);
      await api.arrayBuffer();
      assert.equal(
        api.headers.get("content-security-policy"),
        "default-src 'none'; sandbox",
      );
      assert.equal(api.headers.get("x-content-type-options"), "nosniff");
      assert.doesNotMatch(api.headers.get("cache-control") ?? "", /public/);
    });

    void test("a post from another site changes nothing, whatever it says or leaves out", async () => {
      const forged: Record<string, string>[] = [
        { origin: "http://evil.example" },
        { origin: "null" },
        { origin: "http://evil.example", "sec-fetch-site": "same-origin" },
        { "sec-fetch-site": "cross-site" },
        { "sec-fetch-site": "same-site" },
        {},
      ];
      const asks: [string, Record<string, string>][] = [
        [`/mine/${story.id}`, { action: "share" }],
        [`/mine/${story.id}`, { action: "rename", title: "Pwned" }],
        [`/mine/${story.id}`, { action: "delete" }],
        ["/mine/series", { action: "create", title: "Pwned" }],
        ["/account", { action: "credit", credit: "Pwned" }],
        ["/account", { action: "handle", handle: "pwned-handle" }],
        ["/account", { action: "buy", pack: "70" }],
        [`/story/${story.page}/vote`, { vote: "up" }],
        [`/story/${story.page}/view`, {}],
      ];
      for (const headers of forged) {
        for (const [path, fields] of asks) {
          const r = await post(ada.browser, path, fields, headers);
          await r.arrayBuffer();
          assert.equal(
            r.status,
            403,
            `${path} ${fields["action"] ?? ""} with ${JSON.stringify(headers)}`,
          );
        }
      }
      const after = await mine(ada.browser, story.id);
      assert.ok(after.ok);
      assert.equal(after.story.share, null);
      assert.notEqual(after.story.title, "Pwned");
    });

    void test("Chromium's own cross-site form changes nothing, and another site frames only the embed page", async () => {
      const shareForm = `<form id=f method=post action="${SITE}/mine/${story.id}"><input name=action value=share></form><script>f.submit()</script>`;
      const framing = (path: string) =>
        `<iframe id=x src="${SITE}${path}"></iframe>`;
      const pages: Record<string, string> = {
        "/share": shareForm,
        "/frame-account": framing("/account"),
        "/frame-story": framing(`/story/${story.page}`),
        "/frame-embed": framing("/embed/AAAAAAAAAAAAAAAAAAAAAA"),
      };
      elsewhere.on("request", (req, res) => {
        res.writeHead(200, { "content-type": "text/html" });
        res.end(
          `<!doctype html><title>elsewhere</title>${pages[req.url ?? ""] ?? ""}`,
        );
      });
      const context = await chrome.newContext();
      await context.addCookies(
        [...ada.browser.cookies(AUTH)].map(([name, value]) => ({
          name,
          value,
          domain: "localhost",
          path: "/",
          secure: true,
          httpOnly: true,
          sameSite: "Lax" as const,
        })),
      );
      const page = await context.newPage();
      // Signed in on the site itself.
      const home = await page.goto(`${SITE}/mine`);
      assert.equal(home?.status(), 200);
      // A form on another site, sent by Chromium as it sends one. The
      // post is told by its method and its whole address: My stories,
      // just left, may still be fetching its lazy posters, under
      // /mine/<id>/ too, and each answers 200.
      const target = `${SITE}/mine/${story.id}`;
      const sent = page.waitForRequest(
        (r) => r.method() === "POST" && r.url() === target,
      );
      await page.goto(`${ELSEWHERE}/share`);
      const answer = await (await sent).response();
      assert.ok(answer !== null, "the post was answered");
      // Refused (403), by Astro's origin check before the page runs, or
      // by the page's own (fromThisSite); or, were both gone, sent to
      // sign in, since Chromium sends no SameSite=Lax session with a
      // cross-site post.
      const location = (await answer.allHeaders())["location"] ?? "";
      assert.ok(
        answer.status() === 403 ||
          (answer.status() === 302 && location.includes("/signin")),
        `the post was answered ${answer.status()} ${location}`,
      );
      const after = await mine(ada.browser, story.id);
      assert.ok(after.ok);
      assert.equal(after.story.share, null, "the story is still private");

      // Framed by another site: refused, but for the embed page.
      const framedOk = async (path: string) => {
        // Loaded, with its frames: refused or not, the frame is there.
        await page.goto(`${ELSEWHERE}${path}`);
        await settled(page);
        const frame = page.frames().find((f) => f.url().startsWith(SITE));
        if (frame === undefined) {
          return false;
        }
        return frame.evaluate(() => document.title !== "").catch(() => false);
      };
      assert.equal(await framedOk("/frame-account"), false, "/account");
      assert.equal(await framedOk("/frame-story"), false, "a story's page");
      assert.equal(await framedOk("/frame-embed"), true, "the embed page");
      await context.close();
    });

    void test("another person, or no one, finds nothing of a private story or series", async () => {
      const created = (await (
        await post(
          ada.browser,
          "/mine/series",
          { action: "create", title: "Ada's private series", story: story.id },
          own,
        )
      ).json()) as SeriesOutcome;
      assert.ok(created.ok, JSON.stringify(created));
      const series = created.series.page;
      const stranger = new Browser(s.fetch);
      for (const who of [bob.browser, stranger]) {
        for (const path of [
          `/story/${story.page}`,
          `/story/${story.page}/story.json`,
          `/story/${story.page}/export`,
          `/story/${story.page}/poster.png`,
          `/story/${story.page}/poster-light.png`,
          `/story/${story.page}/card.png`,
          `/shared/${story.page}/story.json`,
          `/shared/${story.page}/fork.json`,
          `/embed/${story.page}`,
          `/oembed?url=${encodeURIComponent(`${SITE}/story/${story.page}`)}`,
          `/series/${series}`,
          `/series/${series}/card.png`,
        ]) {
          const r = await who.request(`${SITE}${path}`);
          const body = await r.text();
          assert.ok(
            r.status === 404 ||
              (r.status === 302 &&
                !(r.headers.get("location") ?? "").includes(story.page)),
            `${path}: ${r.status} ${r.headers.get("location") ?? ""}`,
          );
          assert.doesNotMatch(body, /Two dots|private series/, path);
        }
        // By the story's own id: the owner's addresses.
        for (const path of [`/mine/${story.id}`, `/s/${story.id}`]) {
          const r = await who.request(`${SITE}${path}`, {
            headers: { accept: "application/json" },
          });
          const body = await r.text();
          assert.ok(
            r.status === 404 ||
              (r.status === 302 &&
                /\/signin\?/.test(r.headers.get("location") ?? "")) ||
              /no such story/i.test(body),
            `${path}: ${r.status}`,
          );
          assert.doesNotMatch(body, /Two dots/, path);
        }
        for (const path of [
          `/api/sessions/${story.id}`,
          `/api/sessions/${story.id}/export.html`,
          `/api/sessions/${story.id}/poster.png`,
        ]) {
          const r = await who.request(`${SITE}${path}`);
          const body = await r.text();
          assert.ok(r.status >= 400 && r.status < 500, `${path}: ${r.status}`);
          assert.doesNotMatch(body, /Two dots/, path);
        }
      }
      // Bob's own operations name Ada's story and series as none.
      const theirs = (await (
        await post(bob.browser, `/mine/${story.id}`, { action: "share" }, own)
      ).json()) as Outcome;
      assert.equal(theirs.ok, false);
      for (const fields of [
        { action: "details", title: "Pwned" },
        { action: "share" },
        { action: "delete" },
        { action: "add", story: story.id },
      ]) {
        const r = (await (
          await post(bob.browser, `/mine/series/${series}`, fields, own)
        ).json()) as { ok: boolean };
        assert.equal(r.ok, false, fields.action);
      }
      // Nor can Bob put Ada's story in a series of his.
      const bobs = (await (
        await post(
          bob.browser,
          "/mine/series",
          { action: "create", title: "Bob's", story: story.id },
          own,
        )
      ).json()) as SeriesOutcome;
      assert.ok(
        !bobs.ok || bobs.series.stories.length === 0,
        JSON.stringify(bobs),
      );
      const vote = (await (
        await post(
          bob.browser,
          `/story/${story.page}/vote`,
          { vote: "up" },
          own,
        )
      ).json()) as { ok: boolean };
      assert.equal(vote.ok, false, "no vote on a story Bob can't see");
    });

    void test("a private story or series answers anyone else exactly as an id that names nothing", async () => {
      const created = (await (
        await post(
          ada.browser,
          "/mine/series",
          { action: "create", title: "Ada's unseen series", story: story.id },
          own,
        )
      ).json()) as SeriesOutcome;
      assert.ok(created.ok, JSON.stringify(created));
      // Ids of the same shapes that name nothing: a page's, a series
      // page's (both 16 random bytes), and a story's own (its moment
      // and four random bytes).
      const real = {
        page: story.page,
        id: story.id,
        series: created.series.page,
      };
      const none = {
        page: randomBytes(16).toString("base64url"),
        id: `${story.id.slice(0, -8)}${randomBytes(4).toString("hex")}`,
        series: randomBytes(16).toString("base64url"),
      };
      type Ids = typeof real;
      // The addresses are real ones: Ada's own reach her story.
      for (const [path, status] of [
        [`/story/${real.page}`, 200],
        [`/story/${real.page}/story.json`, 200],
        [`/s/${real.id}`, 302],
        [`/api/sessions/${real.id}`, 200],
        [`/series/${real.series}`, 200],
      ] as const) {
        const r = await ada.browser.request(`${SITE}${path}`);
        await r.body?.cancel();
        assert.equal(r.status, status, `Ada: ${path}`);
      }
      const gets = (i: Ids): string[] => [
        `/story/${i.page}`,
        `/story/${i.page}?share`,
        `/story/${i.page}/story.json`,
        `/story/${i.page}/export`,
        `/story/${i.page}/poster.png`,
        `/story/${i.page}/poster-light.png`,
        `/story/${i.page}/card.png`,
        `/story/${i.page}/assets/audio/a.mp3`,
        `/story/${i.page}/r/1/story.json`,
        `/story/${i.page}/r/1/fork.json`,
        `/story/${i.page}/r/1/poster.png`,
        `/story/${i.page}/r/1/card.png`,
        `/story/${i.page}/r/1/assets/audio/a.mp3`,
        `/shared/${i.page}`,
        `/shared/${i.page}/story.json`,
        `/shared/${i.page}/fork.json`,
        `/shared/${i.page}/poster.png`,
        `/shared/${i.page}/poster-light.png`,
        `/shared/${i.page}/card.png`,
        `/shared/${i.page}/assets/audio/a.mp3`,
        `/embed/${i.page}`,
        `/gallery/${i.page}`,
        `/gallery/${i.page}/fork.json`,
        `/gallery/${i.page}/poster.png`,
        `/oembed?url=${encodeURIComponent(`${SITE}/story/${i.page}`)}`,
        `/oembed?url=${encodeURIComponent(`${SITE}/embed/${i.page}`)}`,
        `/s/${i.id}`,
        `/s/${i.id}?beat=b1`,
        `/mine/${i.id}`,
        `/mine/${i.id}?share`,
        `/mine/${i.id}/poster.png`,
        `/mine/${i.id}/poster-light.png`,
        `/api/sessions/${i.id}`,
        `/api/sessions/${i.id}/live`,
        `/api/sessions/${i.id}/export.html`,
        `/api/sessions/${i.id}/export.mp4`,
        `/api/sessions/${i.id}/poster.png`,
        `/api/sessions/${i.id}/assets/audio/a.mp3`,
        `/series/${i.series}`,
        `/series/${i.series}/card.png`,
        `/mine/series/${i.series}`,
      ];
      const posts = (i: Ids): [string, Record<string, string>][] => [
        [`/story/${i.page}/vote`, { vote: "up" }],
        [`/story/${i.page}/view`, {}],
        [`/mine/${i.id}`, { action: "share" }],
        [`/mine/${i.id}`, { action: "details", title: "Pwned" }],
        [`/mine/${i.id}`, { action: "delete" }],
        [`/mine/series/${i.series}`, { action: "details", title: "Pwned" }],
        [`/mine/series/${i.series}`, { action: "add", story: i.id }],
        ["/mine/series", { action: "create", title: "Bob's", story: i.id }],
      ];
      /**
       * What a response says, with the asked ids written as their kind,
       * so an answer that only repeats the address asked compares equal:
       * its status, the headers a client acts on, and its body.
       */
      const said = async (r: Response, i: Ids): Promise<string> => {
        const plain = (text: string) =>
          text
            .replaceAll(i.page, "<page>")
            .replaceAll(encodeURIComponent(i.page), "<page>")
            .replaceAll(i.id, "<id>")
            .replaceAll(encodeURIComponent(i.id), "<id>")
            .replaceAll(i.series, "<series>")
            // A new series of Bob's, made empty, has an id of its own.
            .replace(/"page":"[\w-]{22}"/g, '"page":"<new>"')
            // A server island's id and address are made afresh for
            // every page drawn, whatever it shows.
            .replace(
              /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
              "<island>",
            )
            .replace(/(\/_server-islands\/\w+\?e=)[^&"]+/g, "$1<sealed>");
        const headers = [
          "location",
          "content-type",
          "cache-control",
          "vary",
          "content-disposition",
          "www-authenticate",
        ]
          .map((h) => `${h}: ${plain(r.headers.get(h) ?? "-")}`)
          .join("\n");
        return `${r.status}\n${headers}\n\n${plain(await r.text())}`;
      };
      /** Where two answers first part, with a little of each around it. */
      const parting = (a: string, b: string): string => {
        let at = 0;
        while (at < a.length && a[at] === b[at]) {
          at++;
        }
        const from = Math.max(0, at - 80);
        return `\n  private: …${a.slice(from, at + 120)}\n  missing: …${b.slice(from, at + 120)}`;
      };
      const differences: string[] = [];
      const stranger = new Browser(s.fetch);
      for (const [who, name] of [
        [bob.browser, "Bob"],
        [stranger, "no one"],
      ] as const) {
        const answer = async (i: Ids, accept?: string) => {
          const out: string[] = [];
          for (const path of gets(i)) {
            const r = await who.request(`${SITE}${path}`, {
              ...(accept === undefined ? {} : { headers: { accept } }),
            });
            out.push(await said(r, i));
          }
          for (const [path, fields] of posts(i)) {
            out.push(await said(await post(who, path, fields, own), i));
          }
          return out;
        };
        for (const accept of [undefined, "application/json"]) {
          const privately = await answer(real, accept);
          const missing = await answer(none, accept);
          const all = [
            ...gets(real),
            ...posts(real).map(([p, f]) => `POST ${p} ${JSON.stringify(f)}`),
          ];
          for (const [n, path] of all.entries()) {
            if (privately[n] !== missing[n]) {
              differences.push(
                `${name}, ${accept ?? "any"}: ${path}${parting(privately[n]!, missing[n]!)}`,
              );
            }
          }
        }
      }
      assert.deepEqual(differences, []);
      // Shared, a series holding only her private story still shows no
      // one anything of it: it is as one that was never there.
      const shared = (await (
        await post(
          ada.browser,
          `/mine/series/${real.series}`,
          { action: "share" },
          own,
        )
      ).json()) as SeriesOutcome;
      assert.ok(shared.ok, JSON.stringify(shared));
      for (const [who, name] of [
        [bob.browser, "Bob"],
        [stranger, "no one"],
      ] as const) {
        for (const path of [
          (i: Ids) => `/series/${i.series}`,
          (i: Ids) => `/series/${i.series}/card.png`,
        ]) {
          const privately = await said(
            await who.request(`${SITE}${path(real)}`),
            real,
          );
          const missing = await said(
            await who.request(`${SITE}${path(none)}`),
            none,
          );
          assert.equal(privately, missing, `${name}: shared ${path(real)}`);
        }
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("the webhook takes only Stripe's signed, fresh events, each once, as Stripe's API says them", async () => {
      const hook = (body: string, signature: string | null) =>
        s.fetch(`${AUTH}/stripe/webhook`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(signature === null ? {} : { "stripe-signature": signature }),
          },
          body,
        });
      // The fixtures name Ada as the stand-in does.
      assert.equal(adaId, standinPerson("ada@example.com"));
      const bought = async () =>
        (
          (await (
            await post(ada.browser, "/account", { action: "credits" }, own)
          ).json()) as { bought: number }
        ).bought;
      const before = await bought();

      // Unsigned, signed with another secret, changed after signing,
      // or signed long ago: refused, and nothing credited.
      const good = signed("pi_sec_1");
      const stale = signed("pi_sec_2", Math.floor(Date.now() / 1000) - 600);
      const other = signed(
        "pi_sec_3",
        undefined,
        "whsec_someoneelse000000000000000000",
      );
      for (const [body, sig] of [
        [good.body, null],
        [good.body, "t=1,v1=00"],
        [good.body.replace("pi_sec_1", "pi_sec_2"), good.signature],
        [stale.body, stale.signature],
        [other.body, other.signature],
      ] as const) {
        const r = await hook(body, sig);
        assert.equal(r.status, 400, String(sig));
        await r.arrayBuffer();
      }
      assert.equal(await bought(), before);

      // Signed and fresh: credited once, however often it comes.
      const first = await hook(good.body, good.signature);
      assert.equal(first.status, 200);
      assert.equal(
        ((await first.json()) as { applied: string }).applied,
        "applied",
      );
      const again = await hook(good.body, good.signature);
      assert.equal(
        ((await again.json()) as { applied: string }).applied,
        "duplicate",
      );
      // The same payment's Checkout, told by its own event: applied,
      // crediting nothing more.
      const resent = signedNotification(
        paymentEvents("pi_sec_1")[0],
        "v1.checkout.session.completed",
        WEBHOOK_SECRET,
      );
      const twice = await hook(resent.body, resent.signature);
      assert.equal(twice.status, 200);
      await twice.arrayBuffer();
      assert.equal(await bought(), before + 70 * PER_MINUTE);
      assert.deepEqual(refused(harness), []);
    });

    void test("a pack's price is the server's, and nothing sets a charge for later", async () => {
      // Ada's tries count against buying's limit, ten an hour.
      for (const pack of [
        "-1",
        "999999999",
        "75 ",
        "75;cents=1",
        "",
        "__proto__",
      ]) {
        const r = (await (
          await post(ada.browser, "/account", { action: "buy", pack }, own)
        ).json()) as { ok: boolean; reason?: string };
        assert.equal(r.ok, false, pack);
        assert.match(r.reason ?? "", /isn't offered/, pack);
      }
      const offered = (await (
        await post(ada.browser, "/account", { action: "buy", pack: "70" }, own)
      ).json()) as { ok: boolean; url?: string };
      assert.deepEqual(offered, { ok: true, url: CHECKOUT });
      // Auto top-up is gone (Managed Payments, #182): its old action is
      // not one the page does.
      const topUp = (await (
        await post(
          bob.browser,
          "/account",
          { action: "autotopup", on: "on", pack: "70", ceiling: "20" },
          own,
        )
      ).json()) as { ok: boolean };
      assert.equal(topUp.ok, false);
    });

    void test("every page and island works under the site's CSP, no inline script but by hash, in Chromium and WebKit, with no violation and axe clean", async () => {
      // A story shared, with its page; a series shared, with its page.
      const shared = (await (
        await post(ada.browser, `/mine/${story.id}`, { action: "share" }, own)
      ).json()) as Outcome;
      assert.ok(shared.ok, JSON.stringify(shared));
      const series = (await (
        await post(
          ada.browser,
          "/mine/series",
          { action: "create", title: "Ada's shared series", story: story.id },
          own,
        )
      ).json()) as SeriesOutcome;
      assert.ok(series.ok, JSON.stringify(series));
      const seriesPage = series.series.page;
      const sharedSeries = (await (
        await post(
          ada.browser,
          `/mine/series/${seriesPage}`,
          { action: "share" },
          own,
        )
      ).json()) as SeriesOutcome;
      assert.ok(sharedSeries.ok, JSON.stringify(sharedSeries));
      const handle = (
        (
          await (
            await ada.browser.request(`${SITE}/account`, {
              headers: { accept: "text/html" },
            })
          ).text()
        ).match(/@([a-z0-9-]{3,39})/) ?? []
      )[1];

      // No page may say 'unsafe-inline' for scripts, and each starts
      // from the baseline.
      for (const path of [
        "/",
        "/gallery",
        `/story/${story.page}`,
        "/embed/x",
      ]) {
        const r = await ada.browser.request(`${SITE}${path}`);
        await r.arrayBuffer();
        const csp = r.headers.get("content-security-policy") ?? "";
        const scripts = /(?:^|; )script-src ([^;]*)/.exec(csp)?.[1] ?? "";
        assert.doesNotMatch(scripts, /unsafe-inline|unsafe-eval/, path);
        assert.match(csp, /(?:^|; )default-src 'self'(;|$)/, path);
      }

      const owned = [
        "/",
        "/mcp",
        "/privacy",
        "/terms",
        "/standards",
        "/changelog",
        "/docs",
        "/gallery",
        `/story/${story.page}`,
        "/mine",
        "/mine/series",
        `/series/${seriesPage}`,
        "/account",
        ...(handle === undefined ? [] : [`/@${handle}`]),
        "/no-such-page",
      ];
      const visited = [
        "/",
        "/gallery?q=dots",
        `/story/${story.page}`,
        `/embed/${story.page}`,
        `/series/${seriesPage}`,
      ];
      const signedIn = async (context: BrowserContext) => {
        await context.addCookies(
          [...ada.browser.cookies(AUTH)].map(([name, value]) => ({
            name,
            value,
            domain: "localhost",
            path: "/",
            secure: true,
            httpOnly: true,
            sameSite: "Lax" as const,
          })),
        );
      };
      const AXED = new Set([
        "/",
        "/gallery",
        `/story/${story.page}`,
        "/account",
        "/mine",
      ]);
      const webkit = await launchWebkit();
      try {
        for (const [name, browser] of [
          ["chromium", chrome],
          ["webkit", webkit],
        ] as const) {
          for (const [who, paths] of [
            ["owner", owned],
            ["visitor", visited],
          ] as const) {
            const context = await browser.newContext({
              viewport: { width: 1280, height: 900 },
              // WebKit keeps no Secure (__Host-) cookie from plain-HTTP
              // localhost, so Ada's goes with every request instead.
              ...(who === "owner" && name === "webkit"
                ? {
                    extraHTTPHeaders: {
                      cookie: [...ada.browser.cookies(AUTH)]
                        .map(([k, v]) => `${k}=${v}`)
                        .join("; "),
                    },
                  }
                : {}),
            });
            if (who === "owner" && name === "chromium") {
              await signedIn(context);
            }
            // Every violation, as the page reports it, and the console's.
            await context.addInitScript(() => {
              const seen: string[] = [];
              (globalThis as unknown as { __csp: string[] }).__csp = seen;
              document.addEventListener("securitypolicyviolation", (e) => {
                // The player's own frame keeps its own policy, which
                // refuses eval by design (security.ts's STORY_CSP): the
                // viewer tries it once and runs components in its
                // interpreter instead. WebKit reports that here too.
                if (
                  e.blockedURI === "eval" &&
                  e.sourceFile.includes("/viewer/")
                ) {
                  return;
                }
                seen.push(
                  `${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`,
                );
              });
            });
            const page = await context.newPage();
            const consoled: string[] = [];
            // Every error the page's console shows, said beside an island
            // that never woke: an island that fails to hydrate says so
            // only there ("[astro-island] Error hydrating …").
            const consoleErrors: string[] = [];
            page.on("console", (m) => {
              if (m.type() === "error") {
                consoleErrors.push(
                  `${m.location().url.slice(0, 80)}: ${m.text().slice(0, 400)}`,
                );
              }
            });
            page.on("console", (m) => {
              // The player's frame refusing eval, as above.
              if (m.location().url.includes("/viewer/")) {
                return;
              }
              if (/Content[- ]Security[- ]Policy|Refused to/i.test(m.text())) {
                consoled.push(m.text());
              }
            });
            // Requests that failed, and the page's own navigations, said
            // beside an island that never woke.
            const failed: string[] = [];
            page.on("requestfailed", (r) =>
              failed.push(`${r.url()}: ${r.failure()?.errorText ?? ""}`),
            );
            const navigated: string[] = [];
            page.on("framenavigated", (f) => {
              if (f === page.mainFrame()) {
                navigated.push(`${Math.round(performance.now())} ${f.url()}`);
              }
            });
            const errors: string[] = [];
            page.on("pageerror", (e) => {
              // WebKit reports the sandboxed player's frame being kept
              // from its parent, as the sandbox means it to be
              // (security.ts), as an error of the page's.
              if (
                /^Blocked a frame .* is sandboxed and lacks the "allow-same-origin" flag\.$/.test(
                  e.message,
                )
              ) {
                return;
              }
              errors.push(e.message);
            });
            let step = "";
            const visit = async (path: string): Promise<void> => {
              const where = `${name}, ${who}, ${path}`;
              step = "loading";
              await page.goto(`${SITE}${path}`, { waitUntil: "load" });
              step = "scrolling through";
              const shownAs = await page.evaluate(
                () =>
                  `${document.visibilityState}, focus ${document.hasFocus()}`,
              );
              // Islands below the fold hydrate once seen.
              await page.evaluate(async () => {
                for (let y = 0; y < document.body.scrollHeight; y += 400) {
                  scrollTo(0, y);
                  await new Promise((r) => setTimeout(r, 30));
                }
                scrollTo(0, 0);
              });
              // The first island still waiting is brought into view, and
              // held there, so one that hydrates when visible does: the
              // pass above shows each for only 30 ms, which a slow
              // machine's IntersectionObserver can miss between two
              // frames, as GitHub's runner did. The island itself has no
              // box (display: contents), so scrolling it into view does
              // nothing: its first element is scrolled to. Then the next,
              // until none waits; one that doesn't wake in 20 s ends it,
              // and fails below, saying where each was.
              step = "waking its islands";
              const asleep = () => page.locator("astro-island[ssr]").count();
              const looked: string[] = [];
              for (let n = await asleep(); n > 0; n = await asleep()) {
                looked.push(
                  await page
                    .locator("astro-island[ssr]")
                    .first()
                    .evaluate((el) => {
                      (el.firstElementChild ?? el).scrollIntoView({
                        block: "center",
                      });
                      const child =
                        el.firstElementChild?.getBoundingClientRect();
                      const root = document.documentElement;
                      const flow = (e: Element) => {
                        const s = getComputedStyle(e);
                        return `${s.overflowY}/${s.position}`;
                      };
                      return `${el.getAttribute("client")} ${el.getAttribute("component-url")}: ${el.childElementCount} children, first at ${
                        child === undefined
                          ? "none"
                          : `${Math.round(child.top)} of ${innerHeight}, ${Math.round(child.width)}x${Math.round(child.height)}`
                      }; scrolled ${Math.round(scrollY)} of ${root.scrollHeight}; html ${flow(root)}, body ${flow(document.body)} ${[...document.body.attributes].map((a) => a.name).join(" ")}; ${document.body.style.cssText}`;
                    })
                    .catch((e: unknown) => `gone: ${String(e).slice(0, 80)}`),
                );
                const woke = await page
                  .waitForFunction(
                    (before) =>
                      document.querySelectorAll("astro-island[ssr]").length <
                      before,
                    n,
                    { timeout: 20_000, polling: 100 },
                  )
                  .then(
                    () => true,
                    () => false,
                  );
                if (!woke) {
                  break;
                }
              }
              assert.deepEqual(
                await page.evaluate(() =>
                  [...document.querySelectorAll("astro-island[ssr]")].map(
                    (i) =>
                      `${i.getAttribute("component-export") ?? ""} ${i.getAttribute("client") ?? ""} ${i.getAttribute("component-url") ?? ""}`,
                  ),
                ),
                [],
                `every island hydrated: ${where}; ${JSON.stringify({
                  looked,
                  shownAs,
                  shownNow: await page.evaluate(
                    () =>
                      `${document.visibilityState}, focus ${document.hasFocus()}`,
                  ),
                  pages: browser.contexts().map((c) => c.pages().length),
                  navigated,
                  navigation: await page.evaluate(() => {
                    const n = performance.getEntriesByType("navigation")[0] as
                      | PerformanceNavigationTiming
                      | undefined;
                    return n?.type;
                  }),
                  stored: await page.evaluate(() =>
                    Object.keys(sessionStorage),
                  ),
                  failed,
                  consoleErrors,
                  errors,
                  consoled,
                  violations: await page.evaluate(
                    () => (globalThis as unknown as { __csp: string[] }).__csp,
                  ),
                  directives: await page.evaluate(() =>
                    Object.keys(
                      (globalThis as unknown as { Astro?: object }).Astro ?? {},
                    ),
                  ),
                })}`,
              );
              // The header's account link, a server island, arrived.
              step = "waiting for the account link and the player";
              if (!path.startsWith("/embed/")) {
                await page
                  .locator("header")
                  .getByRole(who === "owner" ? "button" : "link", {
                    name: who === "owner" ? /account/i : /sign in/i,
                  })
                  .first()
                  .waitFor({ timeout: 10_000 })
                  .catch((e: unknown) => {
                    throw new Error(`the account link: ${where}: ${String(e)}`);
                  });
              }
              if (path.startsWith("/story/") || path.startsWith("/embed/")) {
                await page.waitForFunction(
                  () =>
                    document.querySelector('iframe[src*="/viewer/"]') !== null,
                  undefined,
                  { timeout: 10_000 },
                );
              }
              // A violation is reported as an event queued as it
              // happens: once the page and its frames have settled,
              // every one so far has been heard.
              step = "settling";
              await settled(page);
              const reported = await page.evaluate(
                () => (globalThis as unknown as { __csp: string[] }).__csp,
              );
              assert.deepEqual(reported, [], `no violation: ${where}`);
              if (name === "chromium" && who === "owner" && AXED.has(path)) {
                step = "axe";
                assert.deepEqual(await audit(page), [], `axe: ${where}`);
              }
              // The page's players, awake now, load their stories: left
              // before then, WebKit reports each load it cancels as an
              // error of the page's ("… due to access control checks").
              step = "loading its players";
              await page
                .waitForLoadState("networkidle", { timeout: 15_000 })
                .catch(() => undefined);
            };
            for (const path of paths) {
              await inTime(
                visit(path),
                () => `${name}, ${who}, ${path}, ${step}`,
              );
            }
            assert.deepEqual(consoled, [], `${name}, ${who}: the console`);
            assert.deepEqual(errors, [], `${name}, ${who}: page errors`);
            await context.close();
          }
        }
        // And the policy holds: markup slipped into a page runs nothing,
        // neither an inline script nor an inline handler.
        for (const browser of [chrome, webkit]) {
          const context = await browser.newContext();
          const page = await context.newPage();
          await page.goto(`${SITE}/gallery`);
          const ran = await page.evaluate(async () => {
            const w = globalThis as unknown as { __ran?: string[] };
            w.__ran = [];
            const s = document.createElement("script");
            s.textContent = "globalThis.__ran.push('script')";
            document.body.append(s);
            document.body.insertAdjacentHTML(
              "beforeend",
              `<img src="data:," onerror="globalThis.__ran.push('handler')">`,
            );
            await new Promise((r) => setTimeout(r, 300));
            return w.__ran;
          });
          assert.deepEqual(ran, [], browser.browserType().name());
          await context.close();
        }
      } finally {
        await webkit.close();
      }
    });

    void test("deleting an account with minutes bought says they're lost and not refunded, and waits for the person's word", async () => {
      // Bob's 70-minute pack, told by its thin events, which the
      // fixtures answer for him as the stand-in names him.
      assert.deepEqual(await deliverPayment(s, "pi_bob_1", WEBHOOK_SECRET), [
        "applied",
        "applied",
      ]);
      const handle = (
        (await (await bob.browser.request(`${SITE}/account`)).text()).match(
          // His handle as given at sign-up, which he never changed.
          /\b([a-z]+-[a-z]+-\d{3})\b/,
        ) ?? []
      )[1];
      assert.ok(handle !== undefined, "Bob's handle");
      const LOST =
        "You have 70 minutes you bought (or were given); deleting your account loses them, and they aren't refunded.";

      // Without his word, the page deletes nothing, and says why.
      const unsaid = (await (
        await post(
          bob.browser,
          "/account",
          { action: "delete", confirm: handle },
          own,
        )
      ).json()) as { ok: boolean; problems?: string[] };
      assert.deepEqual(unsaid, {
        ok: false,
        problems: [LOST, "Say that you understand, to delete your account."],
      });

      // In the dialog: said, and Delete waits for the box as for his handle.
      const context = await chrome.newContext();
      await context.addCookies(
        [...bob.browser.cookies(AUTH)].map(([name, value]) => ({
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
      await tab.goto(`${SITE}/account`);
      for (let i = 0; i < 20; i++) {
        await tab
          .getByRole("button", { name: "Delete account…" })
          .click()
          .catch(() => undefined);
        if ((await tab.locator("[role=alertdialog]").count()) > 0) {
          break;
        }
        await tab.waitForTimeout(250);
      }
      const dialog = tab.locator("[role=alertdialog]");
      await dialog.getByText(LOST).waitFor();
      const confirm = dialog.getByRole("button", {
        name: "Delete account",
        exact: true,
      });
      await dialog.getByLabel(`To confirm, type ${handle}`).fill(handle);
      assert.equal(await confirm.isDisabled(), true, "waits for the box");
      await dialog
        .getByRole("checkbox", {
          name: "I understand these minutes are lost, and not refunded.",
        })
        .click();
      assert.equal(await confirm.isDisabled(), false);
      const axed = await audit(tab);
      assert.deepEqual(axed, [], `axe: the dialog: ${JSON.stringify(axed)}`);
      await confirm.click();
      await tab.waitForURL((u) => u.pathname === "/");
      await context.close();
      assert.deepEqual(refused(harness), []);
    });
  },
);
