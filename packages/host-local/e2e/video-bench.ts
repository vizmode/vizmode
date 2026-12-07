/**
 * Measures how long a browser takes to make a story's video, as
 * vizmode.ai has it made: the story's exported page, served with the
 * story CSP and framed with the site's sandbox, asked for the video by
 * the page around it (packages/viewer's video/client.ts). Writes the
 * video and prints the time it took and its size.
 *
 *     node packages/host-local/e2e/video-bench.ts <sessions> <session> \
 *       <chromium|webkit|safari> <cpu-slowdown> <out.mp4>
 *
 * - `<sessions>` is a sessions folder, such as a copy of ~/.vizmode's;
 *   nothing in it is spoken or changed.
 * - `chromium` and `webkit` are Playwright's own browsers; the Chrome
 *   installed on the computer is never opened.
 * - A CPU slowdown above 1 (Chromium only) stands in for a phone.
 *   Chromium runs an opaque-origin frame in a process of its own, which
 *   the slowdown would not reach, so the frame is kept in the tab's.
 * - `safari` opens the real Safari, which Playwright cannot drive: the
 *   page makes the video by itself and posts what it measured. Its tab
 *   is left open.
 */

import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Session } from "@vizmode/core";
import { build } from "esbuild";
import { STORY_CSP, STORY_SANDBOX } from "../../site/src/security.ts";
import { exportPage } from "../src/export.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { launchChromium, launchWebkit } from "./launch.ts";

const [root, id, which, slowdown, out] = process.argv.slice(2);
if (
  root === undefined ||
  id === undefined ||
  which === undefined ||
  out === undefined
) {
  throw new Error(
    "usage: video-bench.ts <sessions> <session> <chromium|webkit|safari> <cpu-slowdown> <out.mp4>",
  );
}
const rate = Number(slowdown ?? "1");
const session = await Session.open(
  id,
  localHost({ session: id, shaper: await loadShaper(), tts: null, root }),
);
const page = (await exportPage(session)).html;
const here = path.dirname(fileURLToPath(import.meta.url));
const script = (
  await build({
    stdin: {
      contents: `import { requestVideo } from "../../viewer/src/video/client.ts";
window.makeIt = async () => {
  const started = performance.now();
  const file = await requestVideo("/play", { sandbox: ${JSON.stringify(STORY_SANDBOX)} });
  const ms = performance.now() - started;
  await fetch("/upload", { method: "POST", body: file.blob });
  return { ms: Math.round(ms), name: file.name, bytes: file.blob.size, browser: navigator.userAgent };
};
if (location.search === "?auto") {
  window.makeIt().then(
    (r) => fetch("/result", { method: "POST", body: JSON.stringify(r) }),
    (e) => fetch("/result", { method: "POST", body: JSON.stringify({ error: String(e.message) }) }),
  );
}`,
      resolveDir: here,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    write: false,
    target: "es2022",
  })
).outputFiles[0]!.text;

let reported: ((result: string) => void) | null = null;
const body = (req: http.IncomingMessage): Promise<Buffer> =>
  new Promise((resolve) => {
    const parts: Buffer[] = [];
    req.on("data", (d: Buffer) => parts.push(d));
    req.on("end", () => resolve(Buffer.concat(parts)));
  });
const server = http.createServer((req, res) => {
  const send = (type: string, text: string, headers = {}) => {
    res.writeHead(200, { "content-type": type, ...headers });
    res.end(text);
  };
  if (req.url === "/upload") {
    void body(req)
      .then((bytes) => fs.writeFile(out, bytes))
      .then(() => res.end("ok"));
  } else if (req.url === "/result") {
    void body(req).then((bytes) => {
      res.end("ok");
      reported?.(bytes.toString());
    });
  } else if (req.url === "/play") {
    send("text/html", page, { "content-security-policy": STORY_CSP });
  } else if (req.url === "/host.js") {
    send("text/javascript", script);
  } else {
    send(
      "text/html",
      `<!doctype html><meta charset="utf-8"><title>video bench</title><script type="module" src="/host.js"></script>`,
    );
  }
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const origin = `http://localhost:${(server.address() as AddressInfo).port}`;

if (which === "safari") {
  const result = new Promise<string>((resolve) => (reported = resolve));
  spawn("open", ["-a", "Safari", `${origin}/?auto`]);
  console.log("safari", await result);
} else {
  const browser =
    which === "webkit"
      ? await launchWebkit()
      : await launchChromium({
          args:
            rate > 1
              ? [
                  "--disable-features=IsolateSandboxedIframes,site-per-process,IsolateOrigins",
                ]
              : [],
        });
  try {
    const tab = await browser.newPage();
    tab.on("console", (m) => {
      if (m.text().startsWith("vizmode:")) {
        console.log(m.text());
      }
    });
    if (which !== "webkit" && rate > 1) {
      const cdp = await tab.context().newCDPSession(tab);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate });
    }
    await tab.goto(origin);
    await tab.waitForFunction(() => "makeIt" in window);
    const result = await tab.evaluate(() =>
      (window as unknown as { makeIt: () => Promise<unknown> }).makeIt(),
    );
    console.log(
      which,
      browser.version(),
      `cpu ×${rate}`,
      JSON.stringify(result),
    );
  } finally {
    await browser.close();
  }
}
server.close();
