/**
 * Share from the in-chat view, through the whole local stack:
 * vizmode-mcp, vizmode-auth and the site as `pnpm build` built them,
 * the site behind a real port. A person commits a story through MCP,
 * as claude.ai does; a host page in Chrome mounts the view the service
 * serves, sandboxed as Claude sandboxes it, and the person presses
 * Share. The host is asked to open the story's own page on the site,
 * which opens with its share sheet showing, on a wide screen and on a
 * phone; signed out, sign-in comes back to the same page.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps screenshots of the page as it lands.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import type { Client } from "@modelcontextprotocol/client";
import type { BrowserContext, Frame, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import { Browser, signInThroughStandin } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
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
} from "../test/stack.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = process.env["VIZMODE_SHOTS"];

const BEAT = {
  story: {
    title: "Three dots in a row",
    description: "A story shared from the view it plays in.",
    category: "math",
  },
  script: [
    { say: "One dot sits alone in the middle of the frame." },
    { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    { say: "Then two more join it, one on each side." },
    { add: { id: "b", use: "Dot", props: { at: [-2, 0] } } },
    { add: { id: "c", use: "Dot", props: { at: [2, 0] } } },
  ],
};

/** What Claude's sandbox allows the view: no network, no generated code. */
const POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "media-src data: blob:",
  "connect-src 'none'",
  "frame-src 'none'",
].join("; ");

/**
 * The host: an AppBridge for one view in a sandboxed frame, forwarding
 * its tool calls, and keeping the links it is asked to open.
 */
const HOST_SCRIPT = `
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
window.opened = [];
window.mount = async (html, policy, result, hostName = "test-host") => {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.name = "view";
  frame.style.cssText = "display:block;width:720px;height:480px;border:0";
  frame.srcdoc = html.replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">');
  document.body.appendChild(frame);
  await new Promise((r) => frame.addEventListener("load", r, { once: true }));
  const context = { displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"], theme: "dark" };
  const bridge = new AppBridge(null, { name: hostName, version: "0" }, {
    openLinks: {}, serverTools: {}, updateModelContext: { text: {} },
  }, { hostContext: context });
  window.context = (changed) => bridge.setHostContext({ ...context, ...changed });
  bridge.oncalltool = (params) => window.callTool(params);
  bridge.onupdatemodelcontext = async () => ({});
  bridge.onopenlink = async ({ url }) => { window.opened.push(url); return {}; };
  bridge.oninitialized = () => { bridge.sendToolResult(result); };
  await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow));
  return true;
};
`;

/** A server on a free port of this machine, at the origin it names. */
async function listening(): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
  };
}

/** Passes Chrome's requests, cookies and all, to a Worker. */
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

/**
 * A host page in Chrome, named `hostName` to the view, that mounts the
 * view for `shown`, a scene_show result, and forwards its tool calls to
 * `client`, as Claude's host forwards them to the service.
 */
async function openView(
  chrome: import("playwright-core").Browser,
  hostPort: http.Server,
  client: Client,
  html: string,
  shown: { content: unknown; structured: unknown },
  hostName = "test-host",
): Promise<{ host: Page; view: Frame; errors: string[] }> {
  const host = await chrome.newPage({
    viewport: { width: 760, height: 560 },
  });
  const errors: string[] = [];
  host.on("pageerror", (e) => errors.push(e.message));
  await host.exposeFunction("callTool", (p: never) => client.callTool(p));
  await host.goto(
    `http://127.0.0.1:${(hostPort.address() as AddressInfo).port}/`,
  );
  await host.waitForFunction(
    () => typeof (window as { mount?: unknown }).mount === "function",
  );
  await host.evaluate(
    ([h, policy, r, name]) =>
      (
        window as unknown as {
          mount: (...a: unknown[]) => Promise<boolean>;
        }
      ).mount(h, policy, r, name),
    [
      html,
      POLICY,
      { content: shown.content, structuredContent: shown.structured },
      hostName,
    ] as const,
  );
  const view = host.frame({ name: "view" })!;
  await view.waitForFunction(
    () => document.body.dataset.state === "ready",
    null,
    { timeout: 30000 },
  );
  return { host, view, errors };
}

/** Chrome, signed in on the site as `browser` is. */
async function signedIn(
  chrome: import("playwright-core").Browser,
  browser: Browser,
  viewport: { width: number; height: number },
): Promise<BrowserContext> {
  const context = await chrome.newContext({
    viewport,
    deviceScaleFactor: 2,
    colorScheme: "dark",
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
  "Share in the in-chat view",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let sitePort: http.Server;
    let hostPort: http.Server;

    before(async () => {
      ({ server: sitePort, origin: SITE } = await listening());
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            // The site is the app: the view's Share goes there.
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_TTS: "off",
              VIZMODE_APP_ORIGIN: SITE,
            },
            secrets: { ELEVENLABS_API_KEY: "" },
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
      proxy(sitePort, SITE, site);
      const bundle = await build({
        stdin: { contents: HOST_SCRIPT, resolveDir: here, loader: "js" },
        bundle: true,
        format: "esm",
        write: false,
        platform: "browser",
      });
      const hostJs = bundle.outputFiles[0]!.text;
      hostPort = http.createServer((req, res) => {
        if (req.url === "/host.js") {
          res.writeHead(200, { "content-type": "text/javascript" });
          res.end(hostJs);
          return;
        }
        res.writeHead(200, { "content-type": "text/html" });
        res.end(
          '<!doctype html><body style="margin:0"><script type="module" src="/host.js"></script></body>',
        );
      });
      await new Promise<void>((r) => hostPort.listen(0, "127.0.0.1", r));
    });

    after(async () => {
      hostPort?.close();
      sitePort?.close();
      await harness?.close();
    });

    void test("Share opens the story's own page with its share sheet showing, signed in or not", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const shown = await call(ada.client, "scene_show");
      assert.equal(shown.isError, false, shown.text);
      const id = shown.structured?.["session"] as string;
      const committed = await call(ada.client, "scene_beat", {
        ...BEAT,
        session: id,
      });
      assert.equal(committed.isError, false, committed.text);
      const resource = await ada.client.readResource({
        uri: "ui://vizmode/scene.html",
      });
      const html = (resource.contents[0] as { text: string }).text;

      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        // The view, in Claude's sandbox: Share asks the host to open
        // the story's page on the site, and nothing else.
        const { host, view, errors } = await openView(
          chrome,
          hostPort,
          ada.client,
          html,
          shown,
        );
        const share = view.locator('.transport button[aria-label^="Share"]');
        await share.waitFor();
        const site = new URL(SITE);
        assert.equal(
          await share.getAttribute("aria-label"),
          `Share on ${site.host}`,
        );
        await view.waitForFunction(
          () =>
            !(
              document.querySelector(
                '.transport button[aria-label^="Share"]',
              ) as HTMLButtonElement
            ).disabled,
        );
        await share.click();
        await host.waitForFunction(
          () => (window as { opened?: string[] }).opened?.length === 1,
        );
        const opened = await host.evaluate(
          () => (window as unknown as { opened: string[] }).opened,
        );
        assert.deepEqual(opened, [`${SITE}/mine/${id}?share`]);
        assert.deepEqual(errors, []);
        const link = opened[0]!;

        // Signed in, as the host's browser would be: the page opens
        // with the sheet showing, and the address loses its ?share.
        for (const [kind, viewport, surface] of [
          ["desktop", { width: 1280, height: 860 }, ".vm-popover"],
          ["phone", { width: 390, height: 844 }, ".vm-sheet"],
        ] as const) {
          const context = await signedIn(chrome, ada.browser, viewport);
          try {
            const page = await context.newPage();
            await page.goto(link);
            const sheet = page.locator(surface);
            await sheet.waitFor({ state: "visible" });
            await sheet.getByText("Share", { exact: true }).first().waitFor();
            await sheet.getByRole("button", { name: "Create link" }).waitFor();
            await page.waitForFunction(() => location.search === "");
            // The story's one page, which the story's own id led to.
            assert.match(page.url(), /\/story\/[\w-]{22}$/);
            if (shots !== undefined) {
              await page.waitForTimeout(400);
              await page.screenshot({
                path: path.join(shots, `landing-${kind}.png`),
              });
            }
            // Closed, it stays closed on a reload.
            await page.keyboard.press("Escape");
            await sheet.waitFor({ state: "hidden" });
            await page.reload();
            await page.getByRole("button", { name: "Share" }).waitFor();
            assert.equal(await page.locator(surface).count(), 0);
          } finally {
            await context.close();
          }
        }

        // Signed out: sign-in comes back to the page, sheet asked open.
        const stranger = new Browser(s.fetch);
        const first = await stranger.request(link);
        assert.equal(first.status, 302);
        const signin = new URL(first.headers.get("location") ?? "");
        assert.equal(signin.pathname, "/signin");
        assert.equal(signin.searchParams.get("return_to"), link);
        const done = await signInThroughStandin(
          stranger,
          link,
          "ada@example.com",
        );
        assert.equal(done.response.status, 200);
        assert.match(done.url.href, /\/story\/[\w-]{22}\?share$/);
        assert.match(await done.response.text(), /Three dots in a row/);
      } finally {
        await chrome.close();
      }
      await ada.client.close();
      assert.deepEqual(refused(harness), []);
    });

    void test("fullscreen, the view keeps clear of the host's chrome, and the service's log says what the host sent", async () => {
      const bo = await person(s, "bo@example.com", true, "claude-ai");
      const shown = await call(bo.client, "scene_show");
      const id = shown.structured?.["session"] as string;
      const committed = await call(bo.client, "scene_beat", {
        ...BEAT,
        session: id,
      });
      assert.equal(committed.isError, false, committed.text);
      const html = (
        (await bo.client.readResource({ uri: "ui://vizmode/scene.html" }))
          .contents[0] as { text: string }
      ).text;
      const top = (view: Frame) =>
        view.evaluate(
          () => getComputedStyle(document.getElementById("root")!).paddingTop,
        );
      const setContext = (host: Page, changed: Record<string, unknown>) =>
        host.evaluate(
          (c) =>
            (
              window as unknown as { context: (c: unknown) => Promise<void> }
            ).context(c),
          changed,
        );
      const chrome = await chromium.launch({ channel: "chrome" });
      try {
        // A host that says what its chrome covers is taken at its word,
        // in fullscreen only.
        const said = await openView(chrome, hostPort, bo.client, html, shown);
        assert.equal(await top(said.view), "0px");
        await setContext(said.host, {
          displayMode: "fullscreen",
          safeAreaInsets: { top: 56, right: 0, bottom: 24, left: 0 },
        });
        await said.view.waitForFunction(
          () =>
            getComputedStyle(document.getElementById("root")!).paddingTop ===
            "56px",
        );
        await setContext(said.host, { displayMode: "inline" });
        await said.view.waitForFunction(
          () =>
            getComputedStyle(document.getElementById("root")!).paddingTop ===
            "0px",
        );
        // Claude, saying nothing of its header: the view keeps clear of
        // it itself, fullscreen, and only then.
        const claude = await openView(
          chrome,
          hostPort,
          bo.client,
          html,
          shown,
          "Claude",
        );
        assert.equal(await top(claude.view), "0px");
        await setContext(claude.host, { displayMode: "fullscreen" });
        // Its header over the top, and its message box over the bottom.
        await claude.view.waitForFunction(() => {
          const root = getComputedStyle(document.getElementById("root")!);
          return root.paddingTop === "72px" && root.paddingBottom === "80px";
        });
        // And the player fits the room left: its bar ends above the
        // message box, the scene starts below the header.
        const fit = await claude.view.evaluate(() => {
          const bar = document.querySelector(".controls-host")!;
          const frame = document.querySelector(".viewer .frame")!;
          return {
            barBottom: bar.getBoundingClientRect().bottom,
            sceneTop: frame.getBoundingClientRect().top,
            height: innerHeight,
          };
        });
        assert.ok(fit.barBottom <= fit.height - 80 + 0.5, JSON.stringify(fit));
        assert.ok(fit.sceneTop >= 72 - 0.5, JSON.stringify(fit));
        assert.deepEqual([...said.errors, ...claude.errors], []);
      } finally {
        await chrome.close();
      }
      await bo.client.close();
      // Each view told the service's log which host it is, and what that
      // host said, once at start and once on going fullscreen.
      const lines = harness
        .getLogs()
        .map((l) => JSON.stringify(l))
        .filter((l) => l.includes(`view ${id}: host `));
      const of = (pattern: RegExp) => lines.filter((l) => pattern.test(l));
      assert.equal(
        of(/host at start: test-host 0; /).length,
        1,
        lines.join("\n"),
      );
      assert.equal(of(/host at start: Claude 0; /).length, 1, lines.join("\n"));
      assert.equal(
        of(
          /host in fullscreen: test-host 0; .*safeAreaInsets \{\\"top\\":56,\\"right\\":0,\\"bottom\\":24,\\"left\\":0\}/,
        ).length,
        1,
        lines.join("\n"),
      );
      assert.equal(
        of(
          /host in fullscreen: Claude 0; .*safeAreaInsets null; kept clear \{\\"top\\":72,/,
        ).length,
        1,
        lines.join("\n"),
      );
      assert.deepEqual(refused(harness), []);
    });
  },
);
