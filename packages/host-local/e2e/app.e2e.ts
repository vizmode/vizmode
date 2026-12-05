/**
 * VizMode as an MCP App, run the way Claude Desktop runs it: a host
 * page uses the SDK's AppBridge to load the scene_beat resource in a
 * sandboxed iframe, under a CSP built from what the resource declares,
 * and hands it the tool's result. Needs Google Chrome.
 *
 *     node --test packages/host-local/e2e/app.e2e.ts
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

/** The host side: an AppBridge talking to the shell in an iframe. */
const HOST_SCRIPT = `
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
window.contexts = [];
window.mount = async (html, csp, result) => {
  const policy = [
    "default-src 'none'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "frame-src " + csp.frameDomains.join(" "),
    "connect-src " + csp.connectDomains.join(" "),
  ].join("; ");
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "${process.env.VIZMODE_SANDBOX ?? "allow-scripts allow-same-origin"}");
  frame.style.width = "960px";
  frame.style.height = "540px";
  frame.srcdoc = html.replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">');
  document.body.appendChild(frame);
  await new Promise((r) => frame.addEventListener("load", r, { once: true }));
  const bridge = new AppBridge(null, { name: "test-host", version: "0" }, {
    openLinks: {},
    updateModelContext: { text: {} },
  }, { hostContext: { displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"] } });
  bridge.onupdatemodelcontext = async (params) => { window.contexts.push(params); return {}; };
  bridge.oninitialized = () => { bridge.sendToolResult(result); };
  await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow));
  return true;
};
`;

void suite("MCP App", () => {
  void test("the scene_beat view frames the viewer and reports back", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-app-"));
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "app", "--port", "4794"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "test-host", version: "0" });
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
    // The host page lives on its own origin, as Claude's does.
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
      hostServer.listen(4795, "127.0.0.1", () => r()),
    );
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const { tools } = await client.listTools();
      const beatTool = tools.find((t) => t.name === "scene_beat")!;
      const uri = (beatTool._meta as { ui?: { resourceUri?: string } }).ui
        ?.resourceUri;
      assert.equal(uri, "ui://vizmode/scene.html");
      const resource = await client.readResource({ uri: uri });
      const content = resource.contents[0] as unknown as {
        text: string;
        _meta: {
          ui: { csp: { frameDomains: string[]; connectDomains: string[] } };
        };
      };
      assert.match(content.text, /<div id="root">/);

      const committed = await client.callTool({
        name: "scene_beat",
        arguments: {
          params: {
            lr: {
              value: 0.3,
              min: 0,
              max: 1.2,
              control: "slider",
              label: "learning rate",
            },
          },
          script: [
            { say: "A loss curve." },
            { add: { id: "loss", use: "Plot", props: { f: "lr * x^2" } } },
          ],
        },
      });
      assert.equal(committed.isError ?? false, false);

      const page = await browser.newPage({
        viewport: { width: 1000, height: 600 },
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const consoleLines: string[] = [];
      page.on("console", (m) => consoleLines.push(`${m.type()}: ${m.text()}`));
      page.on("requestfailed", (r) =>
        consoleLines.push(`failed: ${r.url()} ${r.failure()?.errorText ?? ""}`),
      );
      if (process.env.VIZMODE_E2E_DEBUG !== undefined) {
        process.on("exit", () => console.log(consoleLines.join("\n")));
      }
      await page.goto("http://127.0.0.1:4795/");
      await page.waitForFunction(
        () => typeof (window as { mount?: unknown }).mount === "function",
      );
      await page.evaluate(
        ([html, csp, result]) =>
          (
            window as unknown as {
              mount: (...a: unknown[]) => Promise<boolean>;
            }
          ).mount(html, csp, result),
        [
          content.text,
          content._meta.ui.csp,
          {
            content: committed.content,
            structuredContent: committed.structuredContent,
          },
        ] as const,
      );

      // The shell frames the viewer, and the viewer draws the turn.
      const viewer = await waitForFrame(page, (f) =>
        f.url().includes("/s/app"),
      );
      await viewer.waitForFunction(
        () => document.querySelectorAll("svg.stage path").length > 0,
        null,
        {
          timeout: 15000,
        },
      );
      const shell = page
        .frames()
        .find((f) => f !== page.mainFrame() && !f.url().includes("/s/app"))!;
      await shell.waitForFunction(
        () => document.body.dataset.state === "ready",
        null,
        { timeout: 15000 },
      );
      await page.screenshot({
        path: path.join(process.env.VIZMODE_E2E_OUT ?? home, "app.png"),
      });

      // Dragging the slider reaches the model's context through the host.
      await viewer.waitForSelector(".control input[type=range]");
      await viewer.$eval(".control input[type=range]", (el) => {
        const input = el as HTMLInputElement;
        input.value = "1.1";
        input.dispatchEvent(new Event("input"));
        input.dispatchEvent(new Event("change"));
      });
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
      assert.match(contexts, /the user set lr to 1\.1 \(on b1\)/);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await client.close();
      hostServer.close();
    }
  });
});

async function waitForFrame(
  page: import("playwright-core").Page,
  match: (f: import("playwright-core").Frame) => boolean,
): Promise<import("playwright-core").Frame> {
  for (let i = 0; i < 150; i++) {
    const f = page.frames().find(match);
    if (f !== undefined) {
      return f;
    }
    await page.waitForTimeout(100);
  }
  throw new Error(
    `no matching frame; frames: ${page
      .frames()
      .map((f) => f.url())
      .join(", ")}`,
  );
}
