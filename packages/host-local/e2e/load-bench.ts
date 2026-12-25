/**
 * Measures how long the site's player takes to show a story's first
 * frame, as vizmode.ai plays it: the player as built for the site
 * (packages/site's public/viewer/…), served brotli-compressed under the
 * story CSP and framed with the site's sandbox, given the story by the
 * page around it from `story.json` (packages/viewer's relay.ts and
 * content-source.ts).
 *
 *     node packages/host-local/e2e/load-bench.ts <sessions> <session>… \
 *       [--cpu 4] [--net none|slow4g|fast4g] [--runs 5] [--warm]
 *
 * - `<sessions>` is a sessions folder, such as ~/.vizmode/sessions;
 *   nothing in it is changed.
 * - `--cpu` slows Chromium's CPU, standing in for a phone (4 is
 *   Lighthouse's mid-tier phone). Chromium runs an opaque-origin frame in
 *   a process of its own, which the slowdown would not reach, so the
 *   frame is kept in the tab's.
 * - `--net` emulates a network: Lighthouse's slow 4G (150 ms, 1.6 Mb/s)
 *   or a fast one (40 ms, 10 Mb/s).
 * - `--warm` loads each story once before measuring, so the player and
 *   whatever it loads come from the browser's cache, as on a second
 *   visit; otherwise every run starts with an empty cache.
 *
 * For each story it prints the median, in milliseconds from the page's
 * start, of when the player's file had arrived, when its script had run
 * (the frame's DOMContentLoaded), and when the story's first frame was
 * drawn, with the bytes the player's files took on the wire and the
 * JavaScript time the tab spent.
 */

import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import type { SessionRecord } from "@vizmode/core";
import { storyContent } from "@vizmode/core/story";
import { build } from "esbuild";
import type { Browser, CDPSession, Page } from "playwright-core";
import { STORY_CSP, STORY_SANDBOX } from "../../site/src/security.ts";
import { launchChromium } from "./launch.ts";

const args = process.argv.slice(2);
function option(name: string, fallback: string): string {
  const i = args.indexOf(`--${name}`);
  if (i < 0) {
    return fallback;
  }
  const value = args[i + 1] ?? fallback;
  args.splice(i, 2);
  return value;
}
const warm = args.includes("--warm");
if (warm) {
  args.splice(args.indexOf("--warm"), 1);
}
const cpu = Number(option("cpu", "1"));
const net = option("net", "none");
const runs = Number(option("runs", "5"));
const [root, ...ids] = args;
if (root === undefined || ids.length === 0) {
  console.error(
    "usage: load-bench.ts <sessions> <session>… [--cpu 4] [--net none|slow4g|fast4g] [--runs 5] [--warm]",
  );
  process.exit(2);
}

const NETWORKS: Record<
  string,
  { latency: number; downloadThroughput: number; uploadThroughput: number }
> = {
  slow4g: {
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  },
  fast4g: {
    latency: 40,
    downloadThroughput: (10 * 1024 * 1024) / 8,
    uploadThroughput: (5 * 1024 * 1024) / 8,
  },
};

const viewer = fileURLToPath(new URL("../../viewer/", import.meta.url));
const publicDir = fileURLToPath(new URL("../../site/public/", import.meta.url));

/** The site's player as built: its frame and the files it loads. */
async function playerFiles(): Promise<{
  frame: string;
  files: Map<string, Buffer>;
}> {
  const files = new Map<string, Buffer>();
  const walk = async (dir: string): Promise<void> => {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        await walk(p);
      } else {
        files.set(`/${path.relative(publicDir, p)}`, await fs.readFile(p));
      }
    }
  };
  await walk(path.join(publicDir, "viewer"));
  const frames = [...files.keys()].filter((f) => f.endsWith("/player.html"));
  if (frames.length !== 1) {
    throw new Error(
      `expected one player under site/public/viewer, found ${frames.length}: build the site first`,
    );
  }
  return { frame: frames[0]!.replace(/\.html$/, ""), files };
}

const player = await playerFiles();
const compressed = new Map<string, Buffer>();
for (const [p, bytes] of player.files) {
  compressed.set(
    p,
    zlib.brotliCompressSync(bytes, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
    }),
  );
}

const stories = new Map<string, string>();
for (const id of ids) {
  const record = JSON.parse(
    await fs.readFile(path.join(root, id, "session.json"), "utf8"),
  ) as SessionRecord;
  const poster =
    record.poster === undefined
      ? undefined
      : { beat: record.poster.beat, at: record.poster.at ?? "end" };
  stories.set(id, JSON.stringify(storyContent(record, poster)));
}

const script = (
  await build({
    stdin: {
      contents: `
        import { ContentSource } from ${JSON.stringify(path.join(viewer, "src/content-source.ts"))};
        import { serveRelay } from ${JSON.stringify(path.join(viewer, "src/relay.ts"))};
        const frame = document.getElementById("viewer");
        const id = location.pathname.split("/").pop();
        serveRelay(frame, new ContentSource("/s/" + id), {
          onPainted: () => { window.painted = performance.now(); },
        });
        frame.src = frame.dataset.src;
      `,
      resolveDir: viewer,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    write: false,
    target: "es2022",
  })
).outputFiles[0]!.text;

/** The player's bytes on the wire, by run. */
let wire = 0;
const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://bench");
  const p = url.pathname;
  if (p.startsWith("/story/")) {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><meta charset="utf-8"><title>load bench</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style>
<iframe id="viewer" sandbox="${STORY_SANDBOX}" data-src="${player.frame}#relay&story&theme=dark"></iframe>
<script type="module" src="/story.js"></script>`);
  } else if (p === "/story.js") {
    res.writeHead(200, { "content-type": "text/javascript" });
    res.end(script);
  } else if (/^\/s\/[\w-]+\/story\.json$/.test(p)) {
    const id = p.split("/")[2]!;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(stories.get(id) ?? "{}");
  } else if (/^\/s\/[\w-]+\/assets\//.test(p)) {
    const [, , id, , ...key] = p.split("/");
    fs.readFile(path.join(root, id!, "assets", ...key.map(decodeURIComponent)))
      .then((bytes) => {
        res.writeHead(200, { "content-type": "audio/mpeg" });
        res.end(bytes);
      })
      .catch(() => {
        res.writeHead(404);
        res.end();
      });
  } else {
    const file = p === player.frame ? `${p}.html` : p;
    const body = compressed.get(file);
    if (body === undefined) {
      res.writeHead(404);
      res.end();
      return;
    }
    wire += body.length;
    const br = /\bbr\b/.test(String(req.headers["accept-encoding"] ?? ""));
    const type = file.endsWith(".html")
      ? "text/html; charset=utf-8"
      : file.endsWith(".js")
        ? "text/javascript"
        : "application/octet-stream";
    res.writeHead(200, {
      "content-type": type,
      "cache-control": "public, max-age=31536000, immutable",
      "access-control-allow-origin": "*",
      ...(file.endsWith(".html")
        ? { "content-security-policy": STORY_CSP }
        : {}),
      ...(br ? { "content-encoding": "br" } : {}),
    });
    res.end(br ? body : player.files.get(file));
  }
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const origin = `http://localhost:${(server.address() as AddressInfo).port}`;

const browser: Browser = await launchChromium({
  args: [
    "--disable-features=IsolateSandboxedIframes,site-per-process,IsolateOrigins",
  ],
});

interface Run {
  readonly arrived: number;
  readonly ran: number;
  readonly painted: number;
  readonly script: number;
  readonly wire: number;
}

async function prepare(tab: Page): Promise<CDPSession> {
  const cdp = await tab.context().newCDPSession(tab);
  await cdp.send("Performance.enable");
  if (cpu > 1) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  }
  const conditions = NETWORKS[net];
  if (conditions !== undefined) {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      ...conditions,
    });
  }
  return cdp;
}

async function once(tab: Page, cdp: CDPSession, id: string): Promise<Run> {
  wire = 0;
  const before = await cdp.send("Performance.getMetrics");
  await tab.goto(`${origin}/story/${id}`);
  await tab.waitForFunction(() => (window as { painted?: number }).painted, {
    timeout: 180_000,
    polling: 50,
  });
  const after = await cdp.send("Performance.getMetrics");
  const metric = (m: typeof after, name: string): number =>
    m.metrics.find((x) => x.name === name)?.value ?? 0;
  const frame = tab.frames().find((f) => f.url().includes("/viewer/"))!;
  const [page, inner] = await Promise.all([
    tab.evaluate(() => ({
      origin: performance.timeOrigin,
      painted: (window as unknown as { painted: number }).painted,
    })),
    frame.evaluate(() => {
      const nav = performance.getEntriesByType(
        "navigation",
      )[0] as PerformanceNavigationTiming;
      return {
        origin: performance.timeOrigin,
        arrived: nav.responseEnd,
        ran: nav.domContentLoadedEventEnd,
      };
    }),
  ]);
  const shift = inner.origin - page.origin;
  return {
    arrived: inner.arrived + shift,
    ran: inner.ran + shift,
    painted: page.painted,
    // The tab's count starts again when a navigation changes process.
    script:
      (metric(after, "ScriptDuration") -
        (metric(after, "ScriptDuration") >= metric(before, "ScriptDuration")
          ? metric(before, "ScriptDuration")
          : 0)) *
      1000,
    wire,
  };
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

console.log(
  `player ${player.frame}: ${player.files.size} files, ${[...player.files.values()].reduce((n, b) => n + b.length, 0)} bytes raw, ${[...compressed.values()].reduce((n, b) => n + b.length, 0)} brotli; cpu ${cpu}x, network ${net}, ${warm ? "warm" : "cold"} cache, ${runs} runs`,
);
console.log("story                      arrived   ran   painted  script  wire");
try {
  for (const id of ids) {
    const results: Run[] = [];
    for (let i = 0; i < runs; i++) {
      const context = await browser.newContext({
        viewport: { width: 960, height: 600 },
      });
      const tab = await context.newPage();
      if (process.env["VIZMODE_BENCH_LOG"] !== undefined) {
        const start = Date.now();
        tab.on("console", (m) =>
          console.log(`  ${Date.now() - start} ms: ${m.type()} ${m.text()}`),
        );
        tab.on("request", (r) =>
          console.log(`  ${Date.now() - start} ms: asked ${r.url()}`),
        );
        tab.on("requestfinished", (r) =>
          console.log(`  ${Date.now() - start} ms: loaded ${r.url()}`),
        );
        tab.on("requestfailed", (r) =>
          console.log(
            `  ${Date.now() - start} ms: FAILED ${r.url()} ${r.failure()?.errorText ?? ""}`,
          ),
        );
      }
      const cdp = await prepare(tab);
      if (warm) {
        await once(tab, cdp, id);
      }
      results.push(await once(tab, cdp, id));
      await context.close();
    }
    const m = (k: keyof Run) => Math.round(median(results.map((r) => r[k])));
    console.log(
      `${id.padEnd(24)} ${String(m("arrived")).padStart(8)} ${String(m("ran")).padStart(6)} ${String(m("painted")).padStart(8)} ${String(m("script")).padStart(7)} ${String(m("wire")).padStart(8)}`,
    );
  }
} finally {
  await browser.close();
  server.close();
}
