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
 *   series: not its page, data, download, pictures, card or player.
 * - The webhook takes only Stripe's signed, fresh events, each once,
 *   and a pack's price is the server's: no pack but those offered,
 *   no ceiling past the most allowed.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 */

import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, suite, test } from "node:test";
import type { Browser as Chrome } from "playwright-core";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Outcome } from "@vizmode/site/contract";
import type { SeriesOutcome } from "@vizmode/site/series";
import { Browser } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import { launchChromium } from "../../host-local/e2e/launch.ts";
import type { Stack } from "../test/stack.ts";
import {
  AUTH,
  BEAT,
  MCP,
  authConfig,
  built,
  call,
  mcpConfig,
  person,
  refused,
  sessionOf,
} from "../test/stack.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);

const WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
const SECRET_KEY = "sk_test_0000000000000000000000000000";
const CHECKOUT = "https://checkout.stripe.com/c/pay/cs_test_fixture";
const PER_MINUTE = 860;
const HSTS = "max-age=31536000";

const STRIPE_FIXTURES = {
  "POST https://api.stripe.com/v1/customers": JSON.stringify({
    id: "cus_fixture",
    object: "customer",
  }),
  "POST https://api.stripe.com/v1/checkout/sessions": JSON.stringify({
    id: "cs_test_fixture",
    object: "checkout.session",
    url: CHECKOUT,
  }),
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
      res.writeHead(500);
      res.end(String(err));
    });
  });
}

let serial = 0;

/** A Stripe event's body, and its signature as Stripe signs it at `t`. */
function signed(
  type: string,
  object: Record<string, unknown>,
  t = Math.floor(Date.now() / 1000),
  secret = WEBHOOK_SECRET,
): { body: string; signature: string } {
  const body = JSON.stringify({
    id: `evt_sec${++serial}_${randomBytes(4).toString("hex")}`,
    object: "event",
    type,
    created: t,
    data: { object },
  });
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return { body, signature: `t=${t},v1=${v1}` };
}

void suite(
  "the site and billing, as an attacker meets them",
  { skip: !siteBuilt && "run pnpm build first" },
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
          {
            configPath: siteConfig,
            vars: { VIZMODE_STORIES: "service", VIZMODE_ORIGIN: SITE },
          },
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
        [
          "/account",
          { action: "autotopup", on: "on", pack: "75", ceiling: "500" },
        ],
        ["/account", { action: "buy", pack: "75" }],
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
      // A form on another site, sent by Chromium as it sends one.
      const sent = page.waitForResponse((r) =>
        r.url().startsWith(`${SITE}/mine/`),
      );
      await page.goto(`${ELSEWHERE}/share`);
      const answer = await sent;
      assert.notEqual(answer.status(), 200);
      const after = await mine(ada.browser, story.id);
      assert.ok(after.ok);
      assert.equal(after.story.share, null, "the story is still private");

      // Framed by another site: refused, but for the embed page.
      const framedOk = async (path: string) => {
        await page.goto(`${ELSEWHERE}${path}`);
        await page.waitForTimeout(500);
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

    void test("the webhook takes only Stripe's signed, fresh events, each once", async () => {
      const hook = (body: string, signature: string | null) =>
        s.fetch(`${AUTH}/stripe/webhook`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(signature === null ? {} : { "stripe-signature": signature }),
          },
          body,
        });
      const payment = (intent: string) => ({
        id: intent,
        object: "payment_intent",
        amount: 1000,
        amount_received: 1000,
        currency: "usd",
        status: "succeeded",
        customer: "cus_fixture",
        metadata: {
          personId: adaId,
          pack: "75",
          chars: String(75 * PER_MINUTE),
          kind: "checkout",
        },
      });
      const bought = async () =>
        (
          (await (
            await post(ada.browser, "/account", { action: "credits" }, own)
          ).json()) as { bought: number }
        ).bought;
      const before = await bought();

      // Unsigned, signed with another secret, changed after signing,
      // or signed long ago: refused, and nothing credited.
      const good = signed("payment_intent.succeeded", payment("pi_sec_1"));
      const stale = signed(
        "payment_intent.succeeded",
        payment("pi_sec_2"),
        Math.floor(Date.now() / 1000) - 600,
      );
      const other = signed(
        "payment_intent.succeeded",
        payment("pi_sec_3"),
        undefined,
        "whsec_someoneelse000000000000000000",
      );
      for (const [body, sig] of [
        [good.body, null],
        [good.body, "t=1,v1=00"],
        [good.body.replace('"amount":1000', '"amount":1'), good.signature],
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
      const resent = signed("payment_intent.succeeded", payment("pi_sec_1"));
      const twice = await hook(resent.body, resent.signature);
      assert.equal(twice.status, 200);
      await twice.arrayBuffer();
      assert.equal(await bought(), before + 75 * PER_MINUTE);
      assert.deepEqual(refused(harness), []);
    });

    void test("a pack's price and the top-up ceiling are the server's", async () => {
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
        await post(ada.browser, "/account", { action: "buy", pack: "75" }, own)
      ).json()) as { ok: boolean; url?: string };
      assert.deepEqual(offered, { ok: true, url: CHECKOUT });
      // A ceiling is whole dollars, from the pack's price to $500,
      // checked whether auto top-up is on or off (Bob's own limit).
      for (const ceiling of ["-100", "5", "100000", "5.5", "1e9"]) {
        const r = (await (
          await post(
            bob.browser,
            "/account",
            { action: "autotopup", pack: "75", ceiling },
            own,
          )
        ).json()) as { ok: boolean };
        assert.equal(r.ok, false, ceiling);
      }
      const fits = (await (
        await post(
          bob.browser,
          "/account",
          { action: "autotopup", pack: "75", ceiling: "20" },
          own,
        )
      ).json()) as { ok: boolean };
      assert.equal(fits.ok, true);
    });
  },
);
