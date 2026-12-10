/**
 * Share from the in-chat view, through the whole local stack:
 * vizmode-mcp, vizmode-auth and the site as `pnpm build` built them,
 * the site behind a real port. A person commits a story through MCP,
 * as claude.ai does; a host page mounts the view the service serves,
 * sandboxed as Claude sandboxes it (scripts only, an opaque origin, no
 * network, no clipboard-write granted), and the person presses Share.
 *
 * The popover opens in the view: the link copies, the switch shares and
 * unshares the story's one page for anyone, the embed code copies once
 * there is something to embed, and Open on vizmode.ai asks the host to
 * open the story's page on the site, which opens with its share sheet
 * showing; signed out, sign-in comes back to the same page. Copying is checked
 * by pasting what the clipboard holds into the host page, in Chrome,
 * which refuses the frame the clipboard API, and in WebKit, which
 * allows it; and with both ways refused, the text is left selected with
 * a line that says how to copy it.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 * VIZMODE_SHOTS=<dir> keeps screenshots: the popover at the in-chat
 * view's sizes, inline and fullscreen, desktop and phone, light and
 * dark, and the site's page as it lands. At each of those, axe-core
 * (WCAG 2.2 AA and best practices) finds nothing wrong in the view; nor
 * with a cited line's footnote marks showing, nor with the card of
 * sources a story closes on, desktop and phone, light and dark.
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
import type {
  Browser as Chrome,
  BrowserContext,
  Frame,
  Page,
} from "playwright-core";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import { Browser, signInThroughStandin } from "../../auth/test/browser.ts";
import { press } from "../../host-local/e2e/press.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import { audit } from "../test/axe.ts";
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
import { launchChromium, launchWebkit } from "../../host-local/e2e/launch.ts";
import { playerShare } from "./story-share.ts";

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

/** A story that cites its sources, one online, and closes on their card. */
const CITED = {
  story: {
    title: "Two sources",
    description: "A story whose lines cite where they come from.",
    category: "science",
    sources: {
      guide: {
        title: "A field guide",
        by: "A. Author",
        year: 2020,
        url: "https://example.org/guide",
      },
      book: { title: "A book with no page", by: "B. Writer", year: 1990 },
    },
    sourcesCard: true,
  },
  script: [
    {
      add: {
        id: "claim",
        use: "Box",
        props: { label: "A claim" },
        cite: "guide",
      },
    },
    {
      say: "This claim comes from a field guide and a book, which its marks name.",
      cite: ["guide", "book"],
    },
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
 * its tool calls, keeping the links it is asked to open, and growing
 * the frame to the height an inline view asks for, as Claude does. A
 * textarea outside the frame is where a test pastes what was copied.
 */
const HOST_SCRIPT = `
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
window.opened = [];
window.mount = async (html, policy, result, o) => {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.name = "view";
  let display = o.display;
  frame.style.cssText = "display:block;border:0;width:" + o.width + "px;height:" + (display === "inline" ? 200 : o.height) + "px";
  frame.srcdoc = html.replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">');
  document.body.style.background = o.theme === "light" ? "#ffffff" : "#262624";
  document.body.prepend(frame);
  await new Promise((r) => frame.addEventListener("load", r, { once: true }));
  const context = {
    displayMode: o.display,
    availableDisplayModes: ["inline", "fullscreen"],
    theme: o.theme,
    ...(o.insets === undefined ? {} : { safeAreaInsets: o.insets }),
  };
  const bridge = new AppBridge(null, { name: o.hostName, version: "0" }, {
    openLinks: {}, serverTools: {}, updateModelContext: { text: {} },
  }, { hostContext: context });
  window.context = (changed) => {
    display = changed.displayMode ?? display;
    if (display === "fullscreen") frame.style.height = o.height + "px";
    return bridge.setHostContext({ ...context, ...changed });
  };
  bridge.oncalltool = (params) => window.callTool(params);
  bridge.onupdatemodelcontext = async () => ({});
  bridge.onopenlink = async ({ url }) => { window.opened.push(url); return {}; };
  bridge.onsizechange = ({ height }) => {
    if (display === "inline" && height !== undefined) frame.style.height = height + "px";
  };
  bridge.oninitialized = () => { bridge.sendToolResult(result); };
  await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow));
  return true;
};
`;

/** How the host shows the view. */
interface Mount {
  readonly hostName?: string;
  readonly display?: "inline" | "fullscreen";
  readonly theme?: "light" | "dark";
  /** The frame's width, and in fullscreen its height; inline, the view says. */
  readonly width?: number;
  readonly height?: number;
  readonly insets?: Record<string, number>;
  /** The page's viewport, and whether it is a phone's. */
  readonly viewport?: { width: number; height: number };
  readonly phone?: boolean;
}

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
      // A page still loading as the stack closes: its answer was begun.
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.writeHead(500);
      res.end(String(err));
    });
  });
}

/**
 * A host page in `browser` that mounts the view for `shown`, a
 * scene_show result, as `o` says, and forwards its tool calls to
 * `client`, as Claude's host forwards them to the service.
 */
async function openView(
  browser: Chrome,
  hostPort: http.Server,
  client: Client,
  html: string,
  shown: { content: unknown; structured: unknown },
  o: Mount = {},
): Promise<{ host: Page; view: Frame; errors: string[] }> {
  const mount = {
    hostName: o.hostName ?? "test-host",
    display: o.display ?? "inline",
    theme: o.theme ?? "dark",
    width: o.width ?? 720,
    height: o.height ?? 480,
    ...(o.insets === undefined ? {} : { insets: o.insets }),
  };
  const context = await browser.newContext({
    viewport: o.viewport ?? { width: 760, height: 560 },
    // Chromium is launched at this scale too: see launchChromium.
    deviceScaleFactor: 2,
    ...(o.phone === true ? { isMobile: true, hasTouch: true } : {}),
  });
  const host = await context.newPage();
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
    ([h, policy, r, m]) =>
      (
        window as unknown as {
          mount: (...a: unknown[]) => Promise<boolean>;
        }
      ).mount(h, policy, r, m),
    [
      html,
      POLICY,
      { content: shown.content, structuredContent: shown.structured },
      mount,
    ] as const,
  );
  // The host loads the gate, which runs the view in a frame of its own
  // (packages/viewer's gate.ts).
  const gate = host.frame({ name: "view" })!;
  let view = gate.childFrames()[0];
  for (let i = 0; view === undefined && i < 100; i++) {
    await host.waitForTimeout(50);
    view = gate.childFrames()[0];
  }
  if (view === undefined) {
    throw new Error(
      `the gate made no frame for the view: ${errors.join("; ")}`,
    );
  }
  await view.waitForFunction(
    () => document.body.dataset.state === "ready",
    null,
    { timeout: 30000 },
  );
  return { host, view, errors };
}

/** What the clipboard holds, pasted into the host page outside the view. */
async function pasted(host: Page): Promise<string> {
  const box = host.locator("#paste");
  await box.fill("");
  await box.focus();
  await host.keyboard.press("ControlOrMeta+V");
  return box.inputValue();
}

/** Waits for the popover's field `name` to hold what the service said. */
function filledIn(view: Frame, name: string) {
  return view.waitForFunction(
    (n) =>
      (document.querySelector<HTMLInputElement>(
        `.share input[aria-label="${n}"]`,
      )?.value ?? "") !== "",
    name,
    // On a timer, not animation frames, which a frame that isn't
    // drawing (the gate's nested view, between paints) may not run.
    { polling: 100 },
  );
}

/**
 * The link the popover copies: the field shows it without its scheme,
 * and names it whole as its title.
 */
async function linkIn(view: Frame): Promise<string> {
  await filledIn(view, "Link");
  const field = view.locator('.share input[aria-label="Link"]');
  const url = (await field.getAttribute("title")) ?? "";
  assert.equal(await field.inputValue(), url.replace(/^https?:\/\//, ""));
  return url;
}

/** The view's Share button, once the story has a turn to share. */
async function shareButton(view: Frame) {
  const share = view.locator('.transport button[aria-label="Share"]');
  await share.waitFor();
  await view.waitForFunction(
    () =>
      !(
        document.querySelector(
          '.transport button[aria-label="Share"]',
        ) as HTMLButtonElement
      ).disabled,
  );
  return share;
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
            secrets: { ELEVENLABS_API_KEY: "", ANTHROPIC_API_KEY: "" },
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
          '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><textarea id="paste" style="display:block;width:300px;height:40px;margin-top:900px"></textarea><script type="module" src="/host.js"></script></body>',
        );
      });
      await new Promise<void>((r) => hostPort.listen(0, "127.0.0.1", r));
    });

    after(async () => {
      hostPort?.close();
      sitePort?.close();
      await harness?.close();
    });

    void test("Share in the view: the link copies, the switch shares the story's page, the embed copies, and More opens the page on the site", async () => {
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
      const anyone = new Browser(s.fetch);

      const chrome = await launchChromium({ scale: 2 });
      try {
        // The view, in Claude's sandbox.
        const { host, view, errors } = await openView(
          chrome,
          hostPort,
          ada.client,
          html,
          shown,
        );
        const share = await shareButton(view);
        await share.click();
        const field = (name: string) =>
          view.locator(`.share input[aria-label="${name}"]`);
        const url = await linkIn(view);
        assert.match(url, new RegExp(`^${SITE}/story/[\\w-]{22}$`));
        const page = url.split("/").pop()!;

        // Private: the switch is off and says who can open it, there is
        // nothing to embed, and the link opens nothing for anyone else.
        const toggle = view.getByRole("switch", {
          name: /Anyone with the link/,
        });
        const settled = (on: boolean) =>
          view.waitForFunction((want) => {
            const sw = document.querySelector(".share [role=switch]");
            return (
              sw?.getAttribute("aria-checked") === String(want) &&
              sw.getAttribute("aria-busy") === "false"
            );
          }, on);
        await settled(false);
        await view.getByText("Off: only you can open it").waitFor();
        assert.equal(await field("Embed").count(), 0);
        assert.equal((await anyone.request(url)).status, 404);

        // Copy: Chrome refuses a frame granted no clipboard-write the
        // clipboard API, so the field's selection is copied.
        const copyLink = view.getByRole("button", {
          name: /^Cop(y|ied) the link$/,
        });
        await copyLink.click();
        await copyLink.getByText("Copied").waitFor();
        assert.equal(await pasted(host), url);

        // Shared: anyone with the link may watch, and the embed appears.
        await toggle.click();
        await settled(true);
        await view.getByText("Can watch it, with each turn you add").waitFor();
        assert.equal((await anyone.request(url)).status, 200);
        await filledIn(view, "Embed");
        const code = await field("Embed").inputValue();
        assert.ok(
          code.startsWith(`<iframe src="${SITE}/embed/${page}" `),
          code,
        );
        const copyEmbed = view.getByRole("button", {
          name: /^Cop(y|ied) the embed code$/,
        });
        await copyEmbed.click();
        await copyEmbed.getByText("Copied").waitFor();
        assert.equal(await pasted(host), code);
        // The embed page plays it for anyone.
        assert.equal(
          (await anyone.request(`${SITE}/embed/${page}`)).status,
          200,
        );

        // Off again: the same address denies everyone else, and there
        // is nothing to embed.
        await toggle.click();
        await settled(false);
        assert.equal((await anyone.request(url)).status, 404);
        assert.equal(await field("Embed").count(), 0);

        // Neither way of copying allowed: the link is left selected,
        // and a line says how to copy it.
        await view.evaluate(() => {
          Object.defineProperty(navigator.clipboard, "writeText", {
            value: () =>
              Promise.reject(new DOMException("blocked", "NotAllowedError")),
          });
          document.execCommand = () => false;
        });
        await copyLink.click();
        await view
          .locator(".vm-copy-hint")
          .getByText(/^Press (⌘C|Ctrl\+C) to copy$/)
          .waitFor();
        assert.deepEqual(
          await view.evaluate(() => {
            const f = document.activeElement as HTMLInputElement;
            return [
              f.getAttribute("aria-label"),
              f.value,
              f.selectionStart,
              f.selectionEnd === f.value.length,
            ];
          }),
          ["Link", url, 0, true],
        );
        if (shots !== undefined) {
          await host.locator("iframe[name=view]").screenshot({
            path: path.join(shots, "view-copy-by-hand.png"),
          });
        }

        // More: the host is asked to open the story's page on the site,
        // its share sheet asked open, and the popover closes.
        await view.getByRole("button", { name: /^Open on / }).click();
        await host.waitForFunction(
          () => (window as { opened?: string[] }).opened?.length === 1,
        );
        const opened = await host.evaluate(
          () => (window as unknown as { opened: string[] }).opened,
        );
        assert.deepEqual(opened, [`${SITE}/mine/${id}?share`]);
        await view.locator(".share").waitFor({ state: "hidden" });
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
              // Straight from Chrome: Playwright's own screenshot of the
              // story's page waits on something it never gets, though
              // the page answers and draws.
              const cdp = await context.newCDPSession(page);
              const { data } = await cdp.send("Page.captureScreenshot", {
                format: "png",
              });
              fs.writeFileSync(
                path.join(shots, `landing-${kind}.png`),
                Buffer.from(data, "base64"),
              );
            }
            // Closed, it stays closed on a reload.
            await page.keyboard.press("Escape");
            await sheet.waitFor({ state: "hidden" });
            await page.reload();
            // Its one Share is the player's, "Share" here on the site.
            await playerShare(page).waitFor({ timeout: 30_000 });
            assert.equal(
              await page.getByRole("button", { name: /Share/ }).count(),
              0,
            );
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

    void test("WebKit, as Safari and the iPad's app frame the view: the clipboard API copies the link", async () => {
      const cy = await person(s, "cy@example.com", true, "claude-ai");
      const shown = await call(cy.client, "scene_show");
      const id = shown.structured?.["session"] as string;
      const committed = await call(cy.client, "scene_beat", {
        ...BEAT,
        session: id,
      });
      assert.equal(committed.isError, false, committed.text);
      const html = (
        (await cy.client.readResource({ uri: "ui://vizmode/scene.html" }))
          .contents[0] as { text: string }
      ).text;
      const browser = await launchWebkit();
      try {
        const { host, view, errors } = await openView(
          browser,
          hostPort,
          cy.client,
          html,
          shown,
        );
        // Which way copied, seen from inside the frame.
        await view.evaluate(() => {
          const write = navigator.clipboard.writeText.bind(navigator.clipboard);
          const w = window as unknown as { ways: string[] };
          w.ways = [];
          Object.defineProperty(navigator.clipboard, "writeText", {
            value: (t: string) =>
              write(t).then(() => {
                w.ways.push("clipboard API");
              }),
          });
        });
        // Pressed from the keyboard: a trusted gesture, as the clipboard
        // API wants, that no display setup can send astray (press.ts).
        await press(await shareButton(view));
        const url = await linkIn(view);
        const copy = view.getByRole("button", {
          name: /^Cop(y|ied) the link$/,
        });
        await press(copy);
        await copy.getByText("Copied").waitFor();
        assert.deepEqual(
          await view.evaluate(
            () => (window as unknown as { ways: string[] }).ways,
          ),
          ["clipboard API"],
        );
        assert.equal(await pasted(host), url);
        // WebKit reports each property of the host's window the
        // interpreter (sval) tries as it copies the globals, though the
        // view catches it; and its permission policy's answer when the
        // view asks whether its frame may go fullscreen of its own
        // (fullscreen.ts's inChatFullscreen), which this host's frame
        // may not: nothing of sharing's.
        assert.deepEqual(
          errors.filter(
            (e) =>
              !/^Blocked a frame at "null"/.test(e) &&
              !/^Permission policy 'Fullscreen' check failed/.test(e),
          ),
          [],
        );
      } finally {
        await browser.close();
      }
      await cy.client.close();
      assert.deepEqual(refused(harness), []);
    });

    void test("the popover fits the in-chat view at its real sizes, inline and fullscreen, desktop and phone, light and dark", async () => {
      // A person whose story is private, and one whose story is shared.
      // Each opens eight views in well under a minute, about 150 of the
      // view's calls; one person opening all sixteen made about 300,
      // the service's limit for a person in a minute (MCP_LIMIT), and a
      // call past it, Share's among them, was refused.
      const storyOf = async (email: string) => {
        const who = await person(s, email, true, "claude-ai");
        const shown = await call(who.client, "scene_show");
        const id = shown.structured?.["session"] as string;
        const committed = await call(who.client, "scene_beat", {
          ...BEAT,
          session: id,
        });
        assert.equal(committed.isError, false, committed.text);
        const html = (
          (await who.client.readResource({ uri: "ui://vizmode/scene.html" }))
            .contents[0] as { text: string }
        ).text;
        return { client: who.client, shown, id, html };
      };
      const stories = {
        private: await storyOf("di@example.com"),
        shared: await storyOf("dj@example.com"),
      };
      // claude.ai's sizes: the conversation's column on a desktop and on
      // a phone, and its fullscreen, whose header and message box the
      // view keeps clear of itself (insets.ts).
      const sizes: readonly [string, Mount][] = [
        [
          "desktop-inline",
          { viewport: { width: 1280, height: 900 }, width: 720 },
        ],
        [
          "desktop-fullscreen",
          {
            viewport: { width: 1280, height: 800 },
            width: 1280,
            height: 800,
            display: "fullscreen",
            hostName: "Claude",
          },
        ],
        [
          "phone-inline",
          { viewport: { width: 390, height: 844 }, width: 358, phone: true },
        ],
        [
          "phone-fullscreen",
          {
            viewport: { width: 390, height: 844 },
            width: 390,
            height: 844,
            display: "fullscreen",
            hostName: "Claude",
            phone: true,
          },
        ],
      ];
      const chrome = await launchChromium({ scale: 2 });
      try {
        for (const state of ["private", "shared"] as const) {
          const { client, shown, id, html } = stories[state];
          if (state === "shared") {
            const on = await call(client, "scene_view_set_sharing", {
              session: id,
              shared: true,
            });
            assert.equal(on.isError, false, on.text);
          }
          for (const [name, size] of sizes) {
            for (const theme of ["dark", "light"] as const) {
              const { host, view, errors } = await openView(
                chrome,
                hostPort,
                client,
                html,
                shown,
                { ...size, theme },
              );
              await (await shareButton(view)).click();
              await linkIn(view);
              if (state === "shared") {
                await filledIn(view, "Embed");
              }
              // Wholly inside the frame, and nothing to scroll to, once it
              // has settled: it comes in animated, grows as its fields
              // fill, and is placed again after it grows. Measured once
              // at once on a slow runner, it overhung the frame by a pixel.
              // So it is given up to 5 s to fit, then measured.
              await view
                .waitForFunction(
                  () => {
                    const pop = document.querySelector(".share");
                    if (pop === null) {
                      return false;
                    }
                    const r = pop.getBoundingClientRect();
                    return (
                      r.top >= 0 &&
                      r.left >= 0 &&
                      r.bottom <= innerHeight &&
                      r.right <= innerWidth &&
                      pop.scrollHeight <= pop.clientHeight + 1
                    );
                  },
                  undefined,
                  { timeout: 5000, polling: 100 },
                )
                .catch(() => undefined);
              const fit = await view.evaluate(() => {
                const pop = document.querySelector(".share")!;
                const r = pop.getBoundingClientRect();
                return {
                  inside:
                    r.top >= 0 &&
                    r.left >= 0 &&
                    r.bottom <= innerHeight &&
                    r.right <= innerWidth,
                  scrolls: pop.scrollHeight > pop.clientHeight + 1,
                  rect: [r.left, r.top, r.width, r.height],
                  frame: [innerWidth, innerHeight],
                };
              });
              const what = `${state} ${name} ${theme}: ${JSON.stringify(fit)}`;
              assert.ok(fit.inside, what);
              assert.equal(fit.scrolls, false, what);
              // And axe finds nothing wrong in the view with it open.
              assert.deepEqual(
                (await audit(view)).map(
                  (v) => `${v.id}: ${v.help} at ${JSON.stringify(v.nodes)}`,
                ),
                [],
                `axe, ${what}`,
              );
              if (shots !== undefined) {
                await host.waitForTimeout(250);
                await host.locator("iframe[name=view]").screenshot({
                  path: path.join(shots, `view-${name}-${theme}-${state}.png`),
                });
              }
              assert.deepEqual(errors, []);
              await host.context().close();
            }
          }
        }
      } finally {
        await chrome.close();
      }
      await stories.private.client.close();
      await stories.shared.client.close();
      assert.deepEqual(refused(harness), []);
    });

    void test("a cited line's marks and the sources card pass axe in the in-chat view, desktop and phone, light and dark", async () => {
      const ed = await person(s, "ed@example.com", true, "claude-ai");
      const shown = await call(ed.client, "scene_show");
      const id = shown.structured?.["session"] as string;
      const committed = await call(ed.client, "scene_beat", {
        ...CITED,
        session: id,
      });
      assert.equal(committed.isError, false, committed.text);
      const html = (
        (await ed.client.readResource({ uri: "ui://vizmode/scene.html" }))
          .contents[0] as { text: string }
      ).text;
      const sizes: readonly [string, Mount][] = [
        [
          "desktop-inline",
          { viewport: { width: 1280, height: 900 }, width: 720 },
        ],
        [
          "phone-inline",
          { viewport: { width: 390, height: 844 }, width: 358, phone: true },
        ],
      ];
      const chrome = await launchChromium({ scale: 2 });
      try {
        for (const [name, size] of sizes) {
          for (const theme of ["dark", "light"] as const) {
            const { host, view, errors } = await openView(
              chrome,
              hostPort,
              ed.client,
              html,
              shown,
              { ...size, theme },
            );
            const what = `${name} ${theme}`;
            const axe = async (moment: string) =>
              assert.deepEqual(
                (await audit(view)).map(
                  (v) => `${v.id}: ${v.help} at ${JSON.stringify(v.nodes)}`,
                ),
                [],
                `axe, ${moment}, ${what}`,
              );
            // The view rests where its reply's turns end: its turn played
            // from the start, the line shows its marks, and at the
            // story's end its card.
            await view.getByRole("button", { name: "Chapters" }).click();
            await view.getByRole("menuitem").first().click();
            await view.locator(".caption a.mark").waitFor({ timeout: 20000 });
            await axe("the caption's marks");
            if (shots !== undefined) {
              await host.locator("iframe[name=view]").screenshot({
                path: path.join(shots, `view-marks-${name}-${theme}.png`),
              });
            }
            const card = view.getByRole("dialog", { name: "Sources" });
            await card.waitFor({ timeout: 40000 });
            // Wholly inside the frame.
            const fit = await view.evaluate(() => {
              const r = document
                .querySelector(".sources-card")!
                .getBoundingClientRect();
              return (
                r.top >= 0 &&
                r.left >= 0 &&
                r.bottom <= innerHeight &&
                r.right <= innerWidth
              );
            });
            assert.ok(fit, `the card fits, ${what}`);
            await host.waitForTimeout(300);
            await axe("the sources card");
            if (shots !== undefined) {
              await host.locator("iframe[name=view]").screenshot({
                path: path.join(
                  shots,
                  `view-sources-card-${name}-${theme}.png`,
                ),
              });
            }
            assert.deepEqual(errors, []);
            await host.context().close();
          }
        }
      } finally {
        await chrome.close();
      }
      await ed.client.close();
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
      const chrome = await launchChromium({ scale: 2 });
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
          { hostName: "Claude" },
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
