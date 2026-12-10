/**
 * Claude's side of an in-chat view, for the e2e suites that look at one
 * (share-view.e2e.ts, voice-minutes.e2e.ts): a host page that mounts
 * the view the service serves, sandboxed as Claude sandboxes it (scripts
 * only, an opaque origin, no network, no clipboard-write granted),
 * forwards its tool calls to the person's MCP client, keeps the links it
 * is asked to open, and sizes an inline view as it asks.
 */

import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import type { Client } from "@modelcontextprotocol/client";
import type { Browser as Chrome, Frame, Page } from "playwright-core";

const here = path.dirname(fileURLToPath(import.meta.url));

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
export interface Mount {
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

/** The host page and its script, served on a free port of this machine. */
export async function hostServer(): Promise<http.Server> {
  const bundle = await build({
    stdin: { contents: HOST_SCRIPT, resolveDir: here, loader: "js" },
    bundle: true,
    format: "esm",
    write: false,
    platform: "browser",
  });
  const hostJs = bundle.outputFiles[0]!.text;
  const hostPort = http.createServer((req, res) => {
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
  return hostPort;
}

/**
 * A host page in `browser` that mounts the view for `shown`, a
 * scene_show result, as `o` says, and forwards its tool calls to
 * `client`, as Claude's host forwards them to the service.
 */
export async function openView(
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
