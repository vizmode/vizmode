/**
 * VizMode as an MCP App, under the restrictions Claude Desktop applies:
 * the view runs in a sandboxed iframe with an opaque origin, under a
 * policy that allows no network at all and no generated code. A host
 * page drives it with the SDK's AppBridge and forwards its tool calls to
 * the real MCP server, as a host does. Needs Google Chrome.
 *
 *     node --test packages/host-local/e2e/app.e2e.ts
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

/** What Desktop's sandbox allows: inline scripts and styles, data: images and fonts, nothing else. */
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

/** The host side: an AppBridge talking to the view in an iframe. */
const HOST_SCRIPT = `
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
window.contexts = [];
window.mount = async (html, policy, result) => {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.style.width = "960px";
  frame.style.height = "700px";
  frame.srcdoc = html.replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">');
  document.body.appendChild(frame);
  await new Promise((r) => frame.addEventListener("load", r, { once: true }));
  const bridge = new AppBridge(null, { name: "test-host", version: "0" }, {
    openLinks: {},
    serverTools: {},
    updateModelContext: { text: {} },
  }, { hostContext: { displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"] } });
  bridge.oncalltool = (params) => window.callTool(params);
  bridge.onupdatemodelcontext = async (params) => { window.contexts.push(params); return {}; };
  bridge.oninitialized = () => { bridge.sendToolResult(result); };
  await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow));
  return true;
};
`;

const COMPONENT = `import { component, z, axes, fn, circle } from "vizmode";
export default component({
  props: z.object({ lr: z.number() }),
  render(p, ctx) {
    const a = axes({ x: [-3, 3], y: [-0.5, 9], width: 6, height: 4 });
    const f = fn("x^2", ctx.params);
    const dots = [];
    let x = 2.5;
    for (let i = 0; i < 6; i++) {
      dots.push(circle(0.08, { key: "d" + i, at: a.map(x, f(x)), fill: "yellow", stroke: null }));
      x = x - p.lr * 2 * x;
    }
    return [a.el, a.plot(f, { key: "curve", color: "blue" }), ...dots];
  },
});`;

void suite("MCP App", () => {
  void test("the scene_beat view plays the turn with no network and no generated code", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-app-"));
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "app", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client(
      { name: "test-host", version: "0" },
      {
        capabilities: {
          extensions: {
            "io.modelcontextprotocol/ui": {
              mimeTypes: ["text/html;profile=mcp-app"],
            },
          },
        },
      },
    );
    await client.connect(transport);
    const bundle = await build({
      stdin: {
        contents: HOST_SCRIPT,
        resolveDir: path.dirname(cli),
        loader: "js",
      },
      bundle: true,
      format: "esm",
      write: false,
      platform: "browser",
    });
    const hostJs = bundle.outputFiles[0]!.text;
    const hostServer = http.createServer((req, res) => {
      if (req.url === "/host.js") {
        res.writeHead(200, { "content-type": "text/javascript" });
        res.end(hostJs);
      } else {
        res.writeHead(200, { "content-type": "text/html" });
        res.end(
          '<!doctype html><body style="background:#222"><script type="module" src="/host.js"></script></body>',
        );
      }
    });
    await new Promise<void>((r) =>
      hostServer.listen(0, "127.0.0.1", () => r()),
    );
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const { tools } = await client.listTools();
      const beatTool = tools.find((t) => t.name === "scene_beat")!;
      const uri = (
        beatTool._meta as { ui?: { resourceUri?: string } } | undefined
      )?.ui?.resourceUri;
      assert.equal(uri, "ui://vizmode/scene.html");
      const resource = await client.readResource({ uri: uri });
      const html = (resource.contents[0] as unknown as { text: string }).text;

      const committed = await client.callTool({
        name: "scene_beat",
        arguments: {
          library: { Steps: COMPONENT },
          params: {
            lr: {
              value: 0.3,
              min: 0,
              max: 1.2,
              label: "learning rate",
            },
          },
          script: [
            { say: "A loss curve, and the steps of descent." },
            { add: { id: "steps", use: "Steps", props: { lr: { $: "lr" } } } },
            {
              add: {
                id: "lrSlider",
                use: "Slider",
                props: { param: "lr" },
                place: { at: "bottomRight", margin: 1.3 },
              },
            },
          ],
        },
      });
      assert.equal(
        committed.isError ?? false,
        false,
        JSON.stringify(committed.content),
      );

      const page = await browser.newPage({
        viewport: { width: 1000, height: 760 },
      });
      const errors: string[] = [];
      const violations: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (/Content Security Policy|Refused to/.test(m.text())) {
          violations.push(m.text());
        }
      });
      // Tool calls from the view go to the real server, as a host forwards them.
      await page.exposeFunction(
        "callTool",
        (params: { name: string; arguments?: Record<string, unknown> }) =>
          client.callTool(params),
      );
      await page.goto(
        `http://127.0.0.1:${(hostServer.address() as AddressInfo).port}/`,
      );
      await page.waitForFunction(
        () => typeof (window as { mount?: unknown }).mount === "function",
      );
      await page.evaluate(
        ([h, policy, result]) =>
          (
            window as unknown as {
              mount: (...a: unknown[]) => Promise<boolean>;
            }
          ).mount(h, policy, result),
        [
          html,
          POLICY,
          {
            content: committed.content,
            structuredContent: committed.structuredContent,
          },
        ] as const,
      );

      const view = page.frames().find((f) => f !== page.mainFrame())!;
      const consoleLines: string[] = [];
      page.on("console", (m) =>
        consoleLines.push(`${m.type()}: ${m.text().slice(0, 300)}`),
      );
      try {
        await view.waitForFunction(
          () => document.body.dataset.state === "ready",
          null,
          { timeout: 20000 },
        );
      } catch (err) {
        const state = await view.evaluate(() => ({
          state: document.body.dataset.state,
          status: document.querySelector(".status")?.textContent,
        }));
        throw new Error(
          `view not ready: ${JSON.stringify(state)}\n${[...errors, ...violations, ...consoleLines].join("\n")}`,
          {
            cause: err,
          },
        );
      }
      await view.waitForFunction(
        () => document.querySelectorAll("svg.stage path").length > 6,
        null,
        {
          timeout: 15000,
        },
      );
      await page.waitForTimeout(3000);
      await page.screenshot({
        path: path.join(process.env.VIZMODE_E2E_OUT ?? home, "app.png"),
      });

      // The player bar: one play/pause/replay button, and a turns menu
      // that is one flat list of "play from here", with no submenus.
      await view.waitForSelector('.transport button[aria-label$="(space)"]');
      await view.click('.transport button[aria-label="Chapters"]');
      await view.waitForSelector(".menu [role=menuitem]");
      const menu = await view.evaluate(() => ({
        items: [...document.querySelectorAll(".menu [role=menuitem]")].map(
          (e) => e.textContent,
        ),
        submenus: document.querySelectorAll(".menu [aria-haspopup]").length,
      }));
      assert.equal(menu.submenus, 0, "the chapters menu has no submenus");
      assert.equal(menu.items.length, 1);
      await page.screenshot({
        path: path.join(process.env.VIZMODE_E2E_OUT ?? home, "app-menu.png"),
      });
      await page.keyboard.press("Escape");
      // Closing the menu hands focus back to its button, a moment later;
      // wait for that, or it could take the focus from the slider below.
      await view.waitForSelector(".menu", { state: "detached" });
      await view.waitForFunction(
        () => document.activeElement?.getAttribute("aria-label") === "Chapters",
      );

      // Dragging the slider reaches the model's context and the server.
      // The learning-rate slider, driven from the keyboard: End sets its maximum.
      await view.focus('.scene-control[role="slider"]');
      await page.keyboard.press("End");
      await page.waitForFunction(
        () =>
          (window as unknown as { contexts: unknown[] }).contexts.length > 0,
        null,
        {
          timeout: 5000,
        },
      );
      const contexts = await page.evaluate(() =>
        JSON.stringify((window as unknown as { contexts: unknown[] }).contexts),
      );
      assert.match(contexts, /the user set lr to 1\.2 \(on b1\)/);
      const snapshot = await client.callTool({
        name: "scene_get",
        arguments: {},
      });
      assert.match(JSON.stringify(snapshot.content), /set lr .*1\.2/);

      // Dragged with the mouse, past the start of its track: the minimum.
      const hit = (await (await view.$(
        '.scene-control[role="slider"]',
      ))!.boundingBox())!;
      await page.mouse.move(hit.x + hit.width - 12, hit.y + hit.height / 2);
      await page.mouse.down();
      await page.mouse.move(hit.x - 40, hit.y + hit.height / 2, { steps: 6 });
      await page.mouse.up();
      await page.waitForFunction(
        () =>
          JSON.stringify(
            (window as unknown as { contexts: unknown[] }).contexts,
          ).includes("set lr to 0 "),
        null,
        { timeout: 5000 },
      );
      await page.screenshot({
        path: path.join(process.env.VIZMODE_E2E_OUT ?? home, "app-slider.png"),
      });

      // Claude replaces the turn: the view already in the conversation,
      // which has no socket, finds the edit and shows the new version.
      // The replacement leaves its component out, which keeps it.
      const paths = () =>
        view.evaluate(() => document.querySelectorAll("svg.stage path").length);
      const before = await paths();
      const replaced = await client.callTool({
        name: "scene_beat",
        arguments: {
          replace: "b1",
          params: { lr: { value: 0.3, min: 0, max: 1.2 } },
          script: [
            { say: "The steps of descent, now with a title." },
            { add: { id: "steps", use: "Steps", props: { lr: { $: "lr" } } } },
            {
              add: {
                id: "title",
                use: "Text",
                props: { text: "Descent", size: 0.6 },
                place: { at: "top" },
              },
            },
          ],
        },
      });
      assert.equal(
        replaced.isError ?? false,
        false,
        JSON.stringify(replaced.content),
      );
      // The slider goes, and a title comes.
      await view.waitForFunction(
        (n) => document.querySelectorAll("svg.stage path").length !== n,
        before,
        { timeout: 15_000 },
      );
      assert.equal(await view.$('.scene-control[role="slider"]'), null);
      await view.click('.transport button[aria-label="Chapters"]');
      assert.match(
        (await view.textContent(".menu [role=menuitem]")) ?? "",
        /now with a title/,
      );
      await page.keyboard.press("Escape");
      await page.screenshot({
        path: path.join(process.env.VIZMODE_E2E_OUT ?? home, "app-edit.png"),
      });

      // The view reported how it ran, to the server's log.
      const log = await fs.readFile(
        path.join(home, "logs", "server.log"),
        "utf8",
      );
      assert.match(log, /view app: ready: 1 turns, components run interpreted/);

      assert.deepEqual(errors, []);
      assert.deepEqual(violations, []);
    } finally {
      await browser.close();
      await client.close();
      hostServer.close();
    }
  });
});
