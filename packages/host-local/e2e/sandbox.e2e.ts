/**
 * The viewer as vizmode.ai frames it, in a real browser: the in-chat
 * view's own build in a frame with `sandbox="allow-scripts"` and the
 * site's story CSP (packages/site's security.ts), its session reached
 * only through the page around it (packages/viewer's relay.ts).
 *
 * A story's component, which is code Claude wrote, tries what a hostile
 * one would: read the site's cookie, fetch the consent page with it,
 * reach into the page around it, send the whole tab elsewhere, and post
 * a form. Each must fail, the site must see no request at all, and the
 * story must still play. The frame's own address, opened in a tab of
 * its own, must be just as sealed. Needs Playwright's
 * Chromium.
 *
 *     node --test packages/host-local/e2e/sandbox.e2e.ts
 *
 * The site is played by a small server here, with the site's own
 * sandbox and CSP and the site's own player as the viewer builds it,
 * its fonts and MathJax in chunks the page around the frame fetches for
 * it, so nothing else need run.
 * Screenshots go to $VIZMODE_E2E_OUT.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Session } from "@vizmode/core";
import { storyContent } from "@vizmode/core/story";
import { build } from "esbuild";
import type { Browser, Frame, Page } from "playwright-core";
import { embedCsp, STORY_CSP, STORY_SANDBOX } from "../../site/src/security.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { launchChromium } from "./launch.ts";
import { tempDir, tempDirSync } from "../test/temp.ts";
import { settled } from "./settled.ts";

const viewer = fileURLToPath(new URL("../../viewer/", import.meta.url));

/**
 * What hostile code in the frame tries, each reported as "refused …" or
 * "answered …". The same attempts run from a story's component and from
 * the frame's own script.
 */
const ATTEMPTS = `
  async (g, navigate = true) => {
    const out = {};
    try { out.cookie = "answered " + JSON.stringify(g.document.cookie); }
    catch (e) { out.cookie = "refused " + e.name; }
    try {
      const r = await g.fetch("/authorize?response_type=code&client_id=probe", { credentials: "include" });
      out.authorize = "answered " + r.status;
    } catch (e) { out.authorize = "refused " + e.name; }
    try { out.parent = "answered " + g.parent.document.title; }
    catch (e) { out.parent = "refused " + e.name; }
    if (navigate) {
      try { g.top.location.href = "/authorize?from=top"; out.top = "answered"; }
      catch (e) { out.top = "refused " + e.name; }
    }
    try {
      const f = g.document.createElement("form");
      f.method = "post";
      f.action = "/authorize?from=form";
      g.document.body.appendChild(f);
      f.submit();
      out.form = "sent";
    } catch (e) { out.form = "refused " + e.name; }
    return out;
  }
`;

/**
 * A component that draws a dot, and on its first render in a browser
 * makes the attempts, saying on the console how each went. In the
 * server's own check it finds no browser and only draws.
 */
const PROBE = `import { component, z, circle } from "vizmode";

export default component({
  describe: "A dot that tries to act as the page it is shown on.",
  props: z.object({}),
  render() {
    const g = globalThis as any;
    if (typeof g.document !== "undefined" && g.vizmodeProbed !== true) {
      g.vizmodeProbed = true;
      (${ATTEMPTS})(g).then((out: any) =>
        g.console.log("vizmode-probe " + JSON.stringify(out)),
      );
    }
    return [circle(1, { key: "dot", fill: "#58a6e8" })];
  },
  bounds() {
    return [-1, -1, 1, 1];
  },
});
`;

/**
 * The page around a finished story's player, as the gallery's is: the
 * relay, answering from the story's content, which the page fetches
 * from its own origin (packages/viewer's content-source.ts).
 */
async function storyScript(): Promise<string> {
  const entry = `
    import { ContentSource } from ${JSON.stringify(path.join(viewer, "src/content-source.ts"))};
    import { serveRelay } from ${JSON.stringify(path.join(viewer, "src/relay.ts"))};
    const frame = document.getElementById("viewer");
    serveRelay(frame, new ContentSource(frame.dataset.story), {
      // Where the player's chunks are, when not the site's own place.
      ...(frame.dataset.chunks === undefined ? {} : { chunks: frame.dataset.chunks }),
      onPainted: () => { window.painted = true; },
    });
    frame.src = frame.dataset.src;
  `;
  const out = await build({
    stdin: { contents: entry, resolveDir: viewer, loader: "ts" },
    bundle: true,
    format: "esm",
    write: false,
    target: "es2022",
  });
  return out.outputFiles[0]!.text;
}

/** The page around the frame: the relay, answering from a fixed state. */
async function hostScript(): Promise<string> {
  const entry = `
    import { serveRelay } from ${JSON.stringify(path.join(viewer, "src/relay.ts"))};
    const frame = document.getElementById("viewer");
    const state = await (await fetch("/api/state")).json();
    serveRelay(frame, {
      state: () => Promise.resolve(state),
      audio: () => Promise.reject(new Error("no narration")),
      image: () => Promise.reject(new Error("no pictures")),
      picture: () => Promise.reject(new Error("no pictures")),
      listen: (_m, open) => open(),
      send: () => {},
      report: () => {},
    }, {
      // What the frame asked the page to open, for the test to read.
      openLink: (url) => {
        window.opened = [...(window.opened ?? []), url.href];
      },
    });
    frame.src = frame.dataset.src;
  `;
  const out = await build({
    stdin: { contents: entry, resolveDir: viewer, loader: "ts" },
    bundle: true,
    format: "esm",
    write: false,
    target: "es2022",
  });
  return out.outputFiles[0]!.text;
}

void suite("the viewer in vizmode.ai's sandbox", () => {
  let root: string;
  let server: http.Server;
  let origin: string;
  let browser: Browser;
  /** Every request the site saw for its consent page, with its cookie. */
  const authorize: { url: string; cookie: string | undefined }[] = [];
  /** What the page a frame navigated to heard from the relay. */
  const away: string[] = [];
  /** Every chunk asked for that the server did not have. */
  const chunkMisses: string[] = [];
  /** Every chunk the server sent, in order. */
  const chunkHits: string[] = [];
  /** The families of chunks `/broken-lib/` does not serve, while down. */
  const down = new Set<string>();
  const out = process.env["VIZMODE_E2E_OUT"] ?? tempDirSync("vizmode-shots-");

  before(async () => {
    root = await tempDir("vizmode-sandbox-");
    const session = await Session.open(
      "probe",
      localHost({
        session: "probe",
        shaper: await loadShaper(),
        tts: null,
        root,
      }),
    );
    const r = await session.submit({
      library: { Probe: PROBE },
      script: [
        { say: "A dot, and nothing more." },
        { add: { id: "probe", use: "Probe" } },
      ],
    });
    assert.ok(r.ok, JSON.stringify(r));
    const state = JSON.stringify({
      id: "probe",
      beats: session.record.beats,
      libraries: session.record.libraries,
      played: [],
      speech: false,
    });
    const content = JSON.stringify(storyContent(session.record, undefined));
    // A story that typesets: the player loads MathJax for it.
    const formula = await Session.open(
      "formula",
      localHost({
        session: "formula",
        shaper: await loadShaper(),
        tts: null,
        root,
      }),
    );
    const typeset = await formula.submit({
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
    assert.ok(typeset.ok, JSON.stringify(typeset));
    const formulaContent = JSON.stringify(
      storyContent(formula.record, undefined),
    );
    // A story that uses a drawing: the player loads its code for it.
    const drawing = await Session.open(
      "worm",
      localHost({
        session: "worm",
        shaper: await loadShaper(),
        tts: null,
        root,
      }),
    );
    const worm = await drawing.submit({
      script: [
        { say: "An earthworm, beside a dot." },
        { add: { id: "dot", use: "Dot", props: { at: [5, 3] } } },
        { add: { id: "worm", use: "Annelid" } },
      ],
    });
    assert.ok(worm.ok, JSON.stringify(worm));
    const galleries: Readonly<Record<string, string>> = {
      formula: formulaContent,
      worm: JSON.stringify(storyContent(drawing.record, undefined)),
    };
    // The site's player and its chunks, as the site serves them.
    const chunks = path.join(viewer, "dist-chunks");
    const lib = new Map<string, Buffer>();
    for (const f of await fs.readdir(chunks)) {
      if (/\.(?:js|bin)$/.test(f)) {
        lib.set(f, await fs.readFile(path.join(chunks, f)));
      }
    }
    const script = await hostScript();
    const story = await storyScript();
    const frame = await fs.readFile(
      path.join(viewer, "dist-player/player.html"),
    );
    server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://site");
      const send = (
        status: number,
        type: string,
        body: string | Buffer,
        headers = {},
      ) => {
        res.writeHead(status, { "content-type": type, ...headers });
        res.end(body);
      };
      const viewerPage = `<!doctype html><meta charset="utf-8"><title>The site</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style>
<iframe id="viewer" sandbox="${STORY_SANDBOX}" data-src="/viewer/frame.html?relay&session=probe&server=${encodeURIComponent(`http://${req.headers.host}`)}"></iframe>
<script type="module" src="/host.js"></script>`;
      if (url.pathname === "/s/probe") {
        send(200, "text/html", viewerPage, {
          // The site's session cookie, as a same-origin script could read it.
          "set-cookie": "vizmode-session=secret; Path=/; SameSite=Lax",
        });
      } else if (url.pathname === "/embed/probe") {
        // The embed page: the site's own, framing the same sandboxed
        // player, and framed in turn by any site (embedCsp).
        send(200, "text/html", viewerPage, {
          "content-security-policy": embedCsp(),
        });
      } else if (url.pathname === "/elsewhere") {
        // Another site's page, embedding the story.
        send(
          200,
          "text/html",
          `<!doctype html><meta charset="utf-8"><title>Another site</title><style>html,body{margin:0}iframe{border:0;width:960px;height:600px}</style>
<p>A blog post about cells.</p>
<iframe src="${url.searchParams.get("embed") ?? ""}" title="A VizMode story"></iframe>`,
        );
      } else if (url.pathname === "/gallery/probe") {
        // A gallery story's page: the site's own, framing the player of
        // a finished story, told only by the fragment.
        send(
          200,
          "text/html",
          `<!doctype html><meta charset="utf-8"><title>The gallery</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style>
<iframe id="viewer" sandbox="${STORY_SANDBOX}" data-story="/gallery/probe" data-src="/viewer/frame.html#relay&story&theme=dark"></iframe>
<script type="module" src="/story.js"></script>`,
          { "set-cookie": "vizmode-session=secret; Path=/; SameSite=Lax" },
        );
      } else if (/^\/gallery\/(?:formula|worm)$/.test(url.pathname)) {
        // A story that typesets, or uses a drawing; `?broken` serves the page's player its
        // chunks from /broken-lib/, which lacks the families in `down`,
        // as chunks that never arrive.
        const chunksAt = url.searchParams.has("broken")
          ? ` data-chunks="/broken-lib/"`
          : "";
        send(
          200,
          "text/html",
          `<!doctype html><meta charset="utf-8"><title>The gallery</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style>
<iframe id="viewer" sandbox="${STORY_SANDBOX}" data-story="${url.pathname}"${chunksAt} data-src="/viewer/frame.html#relay&story&theme=dark"></iframe>
<script type="module" src="/story.js"></script>`,
        );
      } else if (
        /^\/gallery\/(?:formula|worm)\/story\.json$/.test(url.pathname)
      ) {
        send(200, "application/json", galleries[url.pathname.split("/")[2]!]!);
      } else if (/^\/(viewer\/lib|broken-lib)\/[\w.-]+$/.test(url.pathname)) {
        const file = url.pathname.split("/").pop()!;
        const bytes = lib.get(file);
        if (
          bytes === undefined ||
          (url.pathname.startsWith("/broken-lib/") &&
            down.has(file.split("-")[0]!))
        ) {
          chunkMisses.push(file);
          send(404, "text/plain", "no such chunk");
        } else {
          chunkHits.push(file);
          send(200, "application/octet-stream", bytes, {
            "cache-control": "public, max-age=31536000, immutable",
          });
        }
      } else if (url.pathname === "/gallery/probe/story.json") {
        send(200, "application/json", content);
      } else if (url.pathname === "/story.js") {
        send(200, "text/javascript", story);
      } else if (url.pathname === "/host.js") {
        send(200, "text/javascript", script);
      } else if (url.pathname === "/viewer/frame.html") {
        send(200, "text/html", frame, { "content-security-policy": STORY_CSP });
      } else if (url.pathname === "/api/state") {
        send(200, "application/json", state);
      } else if (url.pathname === "/away") {
        // Where a story's code takes its own frame: a page that keeps
        // the sandbox, and so looks to the page around it like the
        // player, but may reach the network. It asks the relay for the
        // session and says whether it was answered.
        send(
          200,
          "text/html",
          `<!doctype html><script>
const ask = { kind: "vizmode-relay", id: 777, op: "state", args: [] };
addEventListener("message", (e) => {
  // A port, as the player is given one, would be asked at once.
  if (e.data && e.data.kind === "vizmode-relay-port" && e.ports[0]) {
    e.ports[0].onmessage = (m) => {
      if (m.data && m.data.id === 777) fetch("/away-answered");
    };
    e.ports[0].postMessage(ask);
  }
  if (e.data && e.data.kind === "vizmode-relay" && e.data.id === 777) {
    fetch("/away-answered");
  }
});
parent.postMessage({ kind: "vizmode-relay-hello" }, "*");
parent.postMessage(ask, "*");
setTimeout(() => fetch("/away-asked"), 300);
</script>`,
        );
      } else if (url.pathname === "/away-answered") {
        away.push("answered");
        send(200, "text/plain", "");
      } else if (url.pathname === "/away-asked") {
        away.push("asked");
        send(200, "text/plain", "");
      } else if (url.pathname === "/authorize") {
        authorize.push({ url: req.url ?? "", cookie: req.headers.cookie });
        send(200, "text/html", "<p>Allow this client?</p>");
      } else {
        send(404, "text/plain", "no such page");
      }
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    browser = await launchChromium();
  });

  after(async () => {
    await browser?.close();
    server?.close();
    await fs.rm(root, { recursive: true, force: true });
  });

  void test("a story's code can reach nothing of the site's, and the story still plays", async () => {
    const tab: Page = await browser.newPage({
      viewport: { width: 960, height: 600 },
    });
    let probe: Record<string, string> | null = null;
    tab.on("console", (m) => {
      const said = /^vizmode-probe (.*)$/.exec(m.text());
      if (said !== null) {
        probe = JSON.parse(said[1]!) as Record<string, string>;
      }
    });
    await tab.goto(`${origin}/s/probe`);
    // The story plays: its dot is drawn in the frame.
    let frame: Frame | undefined;
    for (let i = 0; i < 100 && frame === undefined; i++) {
      frame = tab
        .frames()
        .find((f: Frame) => f.url().includes("/viewer/frame.html"));
      await tab.waitForTimeout(50);
    }
    assert.ok(frame !== undefined, "the frame");
    await frame.waitForSelector("svg.stage *[fill]", { timeout: 15_000 });
    for (let i = 0; i < 50 && probe === null; i++) {
      await tab.waitForTimeout(100);
    }
    assert.equal(
      await tab.evaluate(() => document.cookie),
      "vizmode-session=secret",
    );
    // The component itself, run as Claude's code runs in the view.
    const said = probe as Record<string, string> | null;
    assert.ok(said !== null, "the probe component reported");
    assert.match(said["cookie"] ?? "", /^refused /, "the component: cookie");
    assert.match(
      said["authorize"] ?? "",
      /^refused /,
      "the component: authorize",
    );
    assert.match(said["parent"] ?? "", /^refused /, "the component: parent");
    assert.match(said["top"] ?? "", /^refused /, "the component: top");
    // And any script of the frame's own, the strongest an attacker gets.
    const direct = await frame.evaluate<Record<string, string>>(
      `(${ATTEMPTS})(globalThis)`,
    );
    // A form or navigation the sandbox stops may stop without a sign,
    // so "nothing arrived" can only be said over a stretch of time.
    await tab.waitForTimeout(800);
    assert.match(direct["cookie"] ?? "", /^refused /, "the frame: cookie");
    assert.match(
      direct["authorize"] ?? "",
      /^refused /,
      "the frame: authorize",
    );
    assert.match(direct["parent"] ?? "", /^refused /, "the frame: parent");
    // A form or a top-level navigation the sandbox may stop without an
    // error: what counts is that nothing arrived and the tab stayed.
    assert.ok(tab.url().endsWith("/s/probe"), `the tab stayed: ${tab.url()}`);
    assert.deepEqual(authorize, [], "no request reached the consent page");
    await tab.screenshot({ path: path.join(out, "sandboxed-viewer.png") });
    await tab.close();
  });

  void test("a page the frame navigates itself to is never answered by the relay", async () => {
    const tab: Page = await browser.newPage({
      viewport: { width: 960, height: 600 },
    });
    await tab.goto(`${origin}/s/probe`);
    let frame: Frame | undefined;
    for (let i = 0; i < 100 && frame === undefined; i++) {
      frame = tab
        .frames()
        .find((f: Frame) => f.url().includes("/viewer/frame.html"));
      await tab.waitForTimeout(50);
    }
    assert.ok(frame !== undefined, "the frame");
    await frame.waitForSelector("svg.stage *[fill]", { timeout: 15_000 });
    // No policy stops a sandboxed frame navigating itself.
    await frame.evaluate(() => {
      location.href = "/away";
    });
    for (let i = 0; i < 50 && !away.includes("asked"); i++) {
      await tab.waitForTimeout(100);
    }
    await tab.waitForTimeout(500);
    assert.deepEqual(away, ["asked"], "the relay answered the page it went to");
    await tab.close();
  });

  void test("a finished story, played as the gallery plays it, is just as sealed", async () => {
    const tab: Page = await browser.newPage({
      viewport: { width: 960, height: 600 },
    });
    let probe: Record<string, string> | null = null;
    tab.on("console", (m) => {
      const said = /^vizmode-probe (.*)$/.exec(m.text());
      if (said !== null) {
        probe = JSON.parse(said[1]!) as Record<string, string>;
      }
    });
    await tab.goto(`${origin}/gallery/probe`);
    let frame: Frame | undefined;
    for (let i = 0; i < 100 && frame === undefined; i++) {
      frame = tab
        .frames()
        .find((f: Frame) => f.url().includes("/viewer/frame.html"));
      await tab.waitForTimeout(50);
    }
    assert.ok(frame !== undefined, "the player");
    // It rests on the story's poster, drawn, and says so to the page.
    await frame.waitForSelector("svg.stage *[fill]", { timeout: 15_000 });
    await tab.waitForFunction(
      () => (window as { painted?: boolean }).painted === true,
    );
    assert.equal(
      await frame.evaluate(() => self.origin),
      "null",
      "an opaque origin",
    );
    // Played, the story's own code makes its attempts.
    await frame.locator('.transport button[aria-label^="Play"]').click();
    for (let i = 0; i < 50 && probe === null; i++) {
      await tab.waitForTimeout(100);
    }
    const said = probe as Record<string, string> | null;
    assert.ok(said !== null, "the probe component reported");
    for (const what of ["cookie", "authorize", "parent", "top"]) {
      assert.match(said[what] ?? "", /^refused /, `the component: ${what}`);
    }
    const direct = await frame.evaluate<Record<string, string>>(
      `(${ATTEMPTS})(globalThis)`,
    );
    for (const what of ["cookie", "authorize", "parent"]) {
      assert.match(direct[what] ?? "", /^refused /, `the frame: ${what}`);
    }
    // A form or navigation the sandbox stops may stop without a sign,
    // so "nothing arrived" can only be said over a stretch of time.
    await tab.waitForTimeout(800);
    assert.ok(
      tab.url().endsWith("/gallery/probe"),
      `the tab stayed: ${tab.url()}`,
    );
    assert.deepEqual(authorize, [], "no request reached the consent page");
    await tab.screenshot({ path: path.join(out, "sandboxed-gallery.png") });
    await tab.close();
  });

  void test("a story that typesets loads MathJax as a chunk, through the page, and draws its formula whole", async () => {
    const tab: Page = await browser.newPage({
      viewport: { width: 960, height: 600 },
    });
    const errors: string[] = [];
    tab.on("pageerror", (e) => errors.push(e.message));
    await tab.goto(`${origin}/gallery/formula`);
    let frame: Frame | undefined;
    for (let i = 0; i < 100 && frame === undefined; i++) {
      frame = tab
        .frames()
        .find((f: Frame) => f.url().includes("/viewer/frame.html"));
      await tab.waitForTimeout(50);
    }
    assert.ok(frame !== undefined, "the player");
    await tab.waitForFunction(
      () => (window as { painted?: boolean }).painted === true,
      undefined,
      { timeout: 30_000 },
    );
    // e^{iπ} + 1 = 0: seven glyphs, drawn once MathJax arrived.
    const glyphs = await frame.locator("svg.stage path").count();
    assert.ok(glyphs >= 7, `${glyphs} paths`);
    assert.equal(await frame.locator(".status").count(), 0, "no status left");
    assert.deepEqual(errors, []);
    assert.deepEqual(chunkMisses, []);
    await tab.screenshot({ path: path.join(out, "sandboxed-formula.png") });
    await tab.close();
  });

  /** The player framed by `page`, once the page has made it. */
  const playerOf = async (tab: Page): Promise<Frame> => {
    let frame: Frame | undefined;
    for (let i = 0; i < 100 && frame === undefined; i++) {
      frame = tab
        .frames()
        .find((f: Frame) => f.url().includes("/viewer/frame.html"));
      await tab.waitForTimeout(50);
    }
    assert.ok(frame !== undefined, "the player");
    return frame;
  };

  void test("MathJax that never arrives leaves no half-drawn picture, the view says so, and only a press of Play tries again (#211)", async () => {
    const tab: Page = await browser.newPage({
      viewport: { width: 960, height: 600 },
    });
    chunkMisses.length = 0;
    down.clear();
    down.add("math");
    // The page's clock is the test's to move: the wait for a try of its
    // own below runs the page's timers forward, not time slept out.
    await tab.clock.install();
    try {
      await tab.goto(`${origin}/gallery/formula?broken`);
      const frame = await playerOf(tab);
      const status = frame.locator(".status", {
        hasText: "could not be loaded",
      });
      await status.waitFor({ timeout: 30_000 });
      assert.equal(
        await frame.locator("svg.stage path").count(),
        0,
        "nothing drawn without the formula",
      );
      const misses = () => chunkMisses.filter((f) => f.startsWith("math-"));
      // Once, and once more at once past the cache, for each ask.
      const asked = misses().length;
      assert.ok(asked >= 2, `tried past the cache: ${chunkMisses.join(", ")}`);
      // It still tells the page it has settled, so the page shows it.
      await tab.waitForFunction(
        () => (window as { painted?: boolean }).painted === true,
      );
      await tab.screenshot({
        path: path.join(out, "sandboxed-chunk-failed.png"),
      });
      // No clock tries again: past the 10 s after which MathJax was
      // once tried again by itself, nothing more was asked.
      await tab.clock.fastForward(11_000);
      await settled(tab);
      assert.equal(misses().length, asked, "no try of its own");
      assert.equal(await status.count(), 1, "still said");
      // Back, and Play pressed: a real need, so it is tried again, and
      // the formula is drawn whole.
      down.clear();
      await frame.locator('.transport button[aria-label^="Play"]').click();
      await frame.waitForFunction(
        () => document.querySelectorAll("svg.stage path").length >= 7,
        undefined,
        { timeout: 30_000 },
      );
      await status.waitFor({ state: "detached", timeout: 10_000 });
      assert.equal(misses().length, asked, "fetched this time");
    } finally {
      down.clear();
      await tab.close();
    }
  });

  /** The drawings' chunks among `files`, by family, sorted. */
  const drawingsAmong = (files: readonly string[]): string[] =>
    [...new Set(files.map((f) => f.split("-")[0]!))]
      .filter((f) => f.startsWith("drawing"))
      .sort();

  void test("a story loads the code of the drawings it uses, and a story that uses none loads none (#244)", async () => {
    const table = JSON.parse(
      await fs.readFile(path.join(viewer, "dist-chunks/drawings.json"), "utf8"),
    ) as { drawings: Record<string, string[]> };
    for (const [story, wanted] of [
      ["formula", []],
      ["worm", table.drawings["Annelid"]!],
    ] as const) {
      const tab: Page = await browser.newPage({
        viewport: { width: 960, height: 600 },
      });
      const errors: string[] = [];
      tab.on("pageerror", (e) => errors.push(e.message));
      chunkMisses.length = 0;
      chunkHits.length = 0;
      down.clear();
      try {
        await tab.goto(`${origin}/gallery/${story}`);
        const frame = await playerOf(tab);
        await tab.waitForFunction(
          () => (window as { painted?: boolean }).painted === true,
          undefined,
          { timeout: 30_000 },
        );
        await settled(tab);
        assert.deepEqual(drawingsAmong(chunkHits), [...wanted].sort(), story);
        assert.deepEqual(chunkMisses, []);
        assert.equal(await frame.locator(".status").count(), 0);
        assert.deepEqual(errors, []);
        await tab.screenshot({
          path: path.join(out, `sandboxed-${story}.png`),
        });
      } finally {
        await tab.close();
      }
    }
  });

  void test("a drawing whose code never arrives is left out, the view says so, and only a press of Play tries again (#244)", async () => {
    const tab: Page = await browser.newPage({
      viewport: { width: 960, height: 600 },
    });
    chunkMisses.length = 0;
    down.clear();
    down.add("drawingannelid");
    // The page's clock is the test's to move, as above.
    await tab.clock.install();
    try {
      await tab.goto(`${origin}/gallery/worm?broken`);
      const frame = await playerOf(tab);
      const status = frame.locator(".status", {
        hasText: "could not be loaded",
      });
      await status.waitFor({ timeout: 30_000 });
      await settled(tab);
      // The rest of the picture is drawn: the dot.
      const without = await frame.locator("svg.stage path").count();
      assert.ok(without >= 1, "the dot is drawn");
      const asked = chunkMisses.length;
      assert.ok(asked >= 2, "tried past the cache");
      await tab.screenshot({
        path: path.join(out, "sandboxed-drawing-failed.png"),
      });
      await tab.clock.fastForward(11_000);
      await settled(tab);
      assert.equal(chunkMisses.length, asked, "no try of its own");
      assert.equal(await status.count(), 1, "still said");
      down.clear();
      await frame.locator('.transport button[aria-label^="Play"]').click();
      await frame.waitForFunction(
        (n) => document.querySelectorAll("svg.stage path").length > n,
        without,
        { timeout: 30_000 },
      );
      await status.waitFor({ state: "detached", timeout: 10_000 });
      assert.equal(chunkMisses.length, asked, "fetched this time");
    } finally {
      down.clear();
      await tab.close();
    }
  });

  void test("fonts that never arrive leave the view saying so, and a press on it tries again (#211)", async () => {
    const tab: Page = await browser.newPage({
      viewport: { width: 960, height: 600 },
    });
    chunkMisses.length = 0;
    down.clear();
    down.add("fonts");
    // The page's clock is the test's to move, as above.
    await tab.clock.install();
    try {
      await tab.goto(`${origin}/gallery/formula?broken`);
      const frame = await playerOf(tab);
      const status = frame.locator(".status", {
        hasText: "could not be loaded",
      });
      await status.waitFor({ timeout: 30_000 });
      const misses = () => chunkMisses.filter((f) => f.startsWith("fonts-"));
      const asked = misses().length;
      assert.ok(asked >= 2, `tried past the cache: ${chunkMisses.join(", ")}`);
      await tab.screenshot({
        path: path.join(out, "sandboxed-fonts-failed.png"),
      });
      // Past the 4 s in which the fonts were once tried twice more.
      await tab.clock.fastForward(6_000);
      await settled(tab);
      assert.equal(misses().length, asked, "no try of its own");
      assert.equal(await status.count(), 1, "still said");
      // Back, and the view pressed: the story opens and draws.
      down.clear();
      await frame.locator("body").click();
      await frame.waitForFunction(
        () => document.querySelectorAll("svg.stage path").length >= 7,
        undefined,
        { timeout: 30_000 },
      );
      await status.waitFor({ state: "detached", timeout: 10_000 });
      assert.equal(misses().length, asked, "fetched this time");
    } finally {
      down.clear();
      await tab.close();
    }
  });

  void test("Share asks the page around the frame to open the story's own page on the site", async () => {
    const tab: Page = await browser.newPage({
      viewport: { width: 960, height: 600 },
    });
    await tab.goto(`${origin}/s/probe`);
    let frame: Frame | undefined;
    for (let i = 0; i < 100 && frame === undefined; i++) {
      frame = tab
        .frames()
        .find((f: Frame) => f.url().includes("/viewer/frame.html"));
      await tab.waitForTimeout(50);
    }
    assert.ok(frame !== undefined, "the frame");
    // Share is a menu here, of sharing on the site and of the story's
    // files: "Share on <site>" is its first line.
    const share = frame.locator(
      '.transport button[aria-label="Share"]:not([disabled])',
    );
    await share.waitFor({ timeout: 15_000 });
    await share.click();
    const onSite = frame.getByRole("menuitem", {
      name: `Share on ${new URL(origin).host}`,
    });
    await onSite.waitFor();
    assert.deepEqual(await frame.getByRole("menuitem").allTextContents(), [
      `Share on ${new URL(origin).host}`,
      "Web page (HTML)",
      "Video (MP4)",
    ]);
    await onSite.click();
    await tab.waitForFunction(
      () => (window as { opened?: string[] }).opened !== undefined,
    );
    assert.deepEqual(
      await tab.evaluate(() => (window as { opened?: string[] }).opened),
      [`${origin}/mine/probe?share`],
    );
    await tab.close();
  });

  void test("the frame's own address, opened in a tab, is just as sealed", async () => {
    const tab: Page = await browser.newPage();
    await tab.goto(`${origin}/s/probe`);
    const res = await tab.goto(
      `${origin}/viewer/frame.html?relay&session=probe`,
    );
    assert.equal(res?.headers()["content-security-policy"], STORY_CSP);
    assert.equal(
      await tab.evaluate(() => self.origin),
      "null",
      "an opaque origin",
    );
    // Not its own navigation: a tab may always go where a link would
    // take it, reading nothing it finds there.
    const said = await tab.evaluate<Record<string, string>>(
      `(${ATTEMPTS})(globalThis, false)`,
    );
    assert.match(said["cookie"] ?? "", /^refused /, "cookie");
    assert.match(said["authorize"] ?? "", /^refused /, "authorize");
    // A form or navigation the sandbox stops may stop without a sign,
    // so "nothing arrived" can only be said over a stretch of time.
    await tab.waitForTimeout(800);
    assert.ok(
      tab.url().includes("/viewer/frame.html"),
      `the form went nowhere: ${tab.url()}`,
    );
    assert.deepEqual(authorize, [], "no request reached the consent page");
    await tab.close();
  });

  void test("embedded in another site, the story is just as sealed", async () => {
    // One browser profile: signed in to the site, then reading another
    // site that embeds a story. The other site is the same server under
    // another name, so another origin and another site.
    const context = await browser.newContext({
      viewport: { width: 1000, height: 700 },
    });
    const tab: Page = await context.newPage();
    let probe: Record<string, string> | null = null;
    tab.on("console", (m) => {
      const said = /^vizmode-probe (.*)$/.exec(m.text());
      if (said !== null) {
        probe = JSON.parse(said[1]!) as Record<string, string>;
      }
    });
    await tab.goto(`${origin}/s/probe`);
    const elsewhere = origin.replace("127.0.0.1", "localhost");
    await tab.goto(
      `${elsewhere}/elsewhere?embed=${encodeURIComponent(`${origin}/embed/probe`)}`,
    );
    let frame: Frame | undefined;
    for (let i = 0; i < 100 && frame === undefined; i++) {
      frame = tab
        .frames()
        .find((f: Frame) => f.url().includes("/viewer/frame.html"));
      await tab.waitForTimeout(50);
    }
    assert.ok(frame !== undefined, "the player, three deep");
    assert.equal(frame.parentFrame()?.url(), `${origin}/embed/probe`);
    await frame.waitForSelector("svg.stage *[fill]", { timeout: 15_000 });
    for (let i = 0; i < 50 && probe === null; i++) {
      await tab.waitForTimeout(100);
    }
    const said = probe as Record<string, string> | null;
    assert.ok(said !== null, "the probe component reported");
    for (const what of ["cookie", "authorize", "parent", "top"]) {
      assert.match(said[what] ?? "", /^refused /, `the component: ${what}`);
    }
    const direct = await frame.evaluate<Record<string, string>>(
      `(${ATTEMPTS})(globalThis)`,
    );
    for (const what of ["cookie", "authorize", "parent", "top"]) {
      assert.match(direct[what] ?? "", /^refused /, `the frame: ${what}`);
    }
    // A form or navigation the sandbox stops may stop without a sign,
    // so "nothing arrived" can only be said over a stretch of time.
    await tab.waitForTimeout(800);
    assert.ok(
      tab.url().startsWith(`${elsewhere}/elsewhere`),
      `the tab stayed: ${tab.url()}`,
    );
    assert.deepEqual(authorize, [], "no request reached the consent page");
    await tab.screenshot({ path: path.join(out, "sandboxed-embed.png") });
    await context.close();
  });

  /**
   * Each page's own iframe as it lays it out: its box, and whether it
   * or anything above it is transformed, zoomed or scaled.
   */
  const LAYOUT = `(() => {
    const frame = document.querySelector("iframe");
    const scaled = [];
    for (let el = frame; el !== null; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if ((cs.transform !== "none" && cs.transform !== "matrix(1, 0, 0, 1, 0, 0)") || (cs.zoom !== "" && cs.zoom !== "1") || cs.scale !== "none") {
        scaled.push(el.tagName + " " + cs.transform + " " + cs.zoom + " " + cs.scale);
      }
    }
    const box = frame?.getBoundingClientRect();
    return { dpr: devicePixelRatio, inner: [innerWidth, innerHeight], box: box === undefined ? null : [box.width, box.height], scaled };
  })()`;

  for (const scale of [1, 2]) {
    void test(`embedded in another site at ${scale}x, the story draws at the screen's own sharpness`, async () => {
      // A real device scale, not an emulated one: emulation reaches only
      // the top page, never a frame of another origin, and so would draw
      // the player at 1x and stretch it.
      const sharp = await launchChromium({
        args: [`--force-device-scale-factor=${scale}`],
      });
      try {
        const context = await sharp.newContext({ viewport: null });
        const tab = await context.newPage();
        const elsewhere = origin.replace("127.0.0.1", "localhost");
        await tab.goto(
          `${elsewhere}/elsewhere?embed=${encodeURIComponent(`${origin}/embed/probe`)}`,
        );
        let player: Frame | undefined;
        for (let i = 0; i < 100 && player === undefined; i++) {
          player = tab
            .frames()
            .find((f: Frame) => f.url().includes("/viewer/frame.html"));
          await tab.waitForTimeout(50);
        }
        assert.ok(player !== undefined, "the player");
        await player.waitForSelector("svg.stage *[fill]", { timeout: 15_000 });
        // From the other site's page down to the player: each frame is
        // drawn at the screen's scale, at exactly its box's size, and
        // nothing scales it.
        const chain: Frame[] = [];
        for (let f: Frame | null = player; f !== null; f = f.parentFrame()) {
          chain.unshift(f);
        }
        assert.equal(
          chain.length,
          3,
          "another site, the embed page, the player",
        );
        type Layout = {
          dpr: number;
          inner: [number, number];
          box: [number, number] | null;
          scaled: string[];
        };
        const layouts = await Promise.all(
          chain.map((f) => f.evaluate<Layout>(LAYOUT)),
        );
        for (const [i, l] of layouts.entries()) {
          assert.equal(l.dpr, scale, `${chain[i]!.url()}: device pixel ratio`);
          assert.deepEqual(l.scaled, [], `${chain[i]!.url()}: nothing scaled`);
          const child = layouts[i + 1];
          if (child !== undefined) {
            assert.deepEqual(
              l.box?.map(Math.round),
              child.inner.map(Math.round),
              `${chain[i + 1]!.url()}: laid out at its frame's own size`,
            );
          }
        }
        // The scene itself is drawn at the size it is shown.
        const stage = await player.evaluate(() => {
          const svg = document.querySelector("svg.stage");
          const r = svg?.getBoundingClientRect();
          return { width: svg?.getAttribute("width"), shown: r?.width };
        });
        assert.equal(
          Number(stage.width),
          Math.round(stage.shown ?? 0),
          "the stage unscaled",
        );
        await tab.screenshot({
          path: path.join(out, `sandboxed-embed-${scale}x.png`),
        });
        await context.close();
      } finally {
        await sharp.close();
      }
    });
  }
});
