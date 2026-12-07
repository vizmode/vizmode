/**
 * Times the viewer's renderer drawing a row of moving figures in
 * Chrome: all solid, most of them faded by their own opacity, and most
 * of them dimmed by a focus, so the cost of drawing translucent nodes
 * as groups can be read against solid ones. Prints the median and the
 * 95th percentile of the time to draw a frame, and of the time until
 * the next animation frame after it, which runs late when painting
 * takes longer than a frame.
 *
 *     node packages/host-local/e2e/opacity-bench.ts [scale] [figures] \
 *       [cpu-slowdown] [other-viewer-src]
 *
 * - `scale` is the device pixel ratio, 2 for a tablet's screen.
 * - A CPU slowdown above 1 stands in for a tablet's processor.
 * - `other-viewer-src`, another checkout's packages/viewer/src, draws
 *   the same frames by its renderer too, round by round with this
 *   one's, as a before and after. Its @vizmode/scene is the scene
 *   package beside it.
 */

import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Frame, Scene, SceneNode } from "@vizmode/scene";
import { STANDARD_COMPONENTS, evaluateScene } from "@vizmode/scene";
import { build } from "esbuild";
import type { Page } from "playwright-core";
import { chromium } from "playwright-core";
import { loadShaper } from "../src/fonts.ts";

const scale = Number(process.argv[2] ?? "2");
const count = Number(process.argv[3] ?? "8");
const slowdown = Number(process.argv[4] ?? "1");
const other = process.argv[5];
const WIDTH = 1280;
const HEIGHT = 720;
const FRAMES = 120;
const ROUNDS = 3;

const here = fileURLToPath(new URL("../../viewer/src", import.meta.url));
const scenePackage = fileURLToPath(new URL("../../scene", import.meta.url));

const POSES = ["wave", "cheer", "point", "shrug", "hips", "think"];
const KINDS = ["solid", "opacity", "focus"] as const;
type Kind = (typeof KINDS)[number];

function scene(kind: Kind): Scene {
  const people: SceneNode[] = Array.from({ length: count }, (_, i) => ({
    id: `p${i}`,
    use: "Person",
    props: {
      pose: POSES[i % POSES.length]!,
      amount: { $: "a" },
      mood: i % 2 === 0 ? "happy" : "worried",
      hair: i % 3 === 0 ? "long" : "short",
      color: ["orange", "teal", "purple", "blue", "green"][i % 5]!,
    },
    ...(kind === "opacity" && i > 1 ? { opacity: 0.3 } : {}),
  }));
  return {
    name: "bench",
    params: { a: { value: 0, min: 0, max: 1 } },
    camera: {},
    nodes: [
      ...people,
      {
        id: "row",
        use: "Row",
        props: { items: people.map((p) => p.id), gap: 0.3 },
        place: [{ at: "center" }, { width: 15 }],
      },
    ],
    ...(kind === "focus" ? { focus: ["p0", "p1"] } : {}),
  };
}

/** A page drawing marks with the renderer in `src`, a viewer's src. */
async function rendererScript(src: string): Promise<string> {
  const renderer = path.join(src, "renderer.ts");
  const scene = path.join(src, "../../scene/src/index.ts");
  const bundle = await build({
    stdin: {
      contents: `import { Renderer } from ${JSON.stringify(renderer)};
        const r = new Renderer(document.getElementById("host"));
        window.drawLive = (marks, view) => r.draw(marks, view);`,
      resolveDir: src,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    write: false,
    platform: "browser",
    alias: { "@vizmode/scene": scene },
    nodePaths: [path.join(scenePackage, "node_modules")],
  });
  return bundle.outputFiles[0]!.text;
}

const scripts = new Map<string, string>([["this", await rendererScript(here)]]);
if (other !== undefined) {
  scripts.set("other", await rendererScript(path.resolve(other)));
}
const server = http.createServer((req, res) => {
  const asked = req.url?.slice(1) ?? "";
  const name = asked.replace(/\.js$/, "");
  const js = asked.endsWith(".js") ? scripts.get(name) : undefined;
  if (js !== undefined) {
    res.writeHead(200, { "content-type": "text/javascript" });
    res.end(js);
  } else {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(
      `<!doctype html><body style="margin:0;background:#191919"><div id="host" style="width:${WIDTH}px;height:${HEIGHT}px"></div><script type="module" src="/${name}.js"></script></body>`,
    );
  }
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

const shaper = await loadShaper();
const frames = new Map<Kind, { marks: unknown[]; view: Frame["view"] }>();
for (const kind of KINDS) {
  const s = scene(kind);
  const marks: unknown[] = [];
  let view: Frame["view"] | undefined;
  for (let k = 0; k < FRAMES; k++) {
    const f = evaluateScene(s, STANDARD_COMPONENTS, shaper, {
      params: { a: (k % 60) / 59 },
    });
    view = f.view;
    marks.push(JSON.parse(JSON.stringify(f.marks)));
  }
  frames.set(kind, { marks, view: view! });
}

async function time(
  page: Page,
  kind: Kind,
): Promise<{ draw: number[]; next: number[] }> {
  const { marks, view } = frames.get(kind)!;
  return page.evaluate(
    async ([frames, view]) => {
      const w = window as unknown as {
        drawLive: (m: unknown, v: unknown) => void;
      };
      // A node's marks share their list of layers, as the player's do.
      const lists = new Map<string, unknown>();
      for (const marks of frames as { layers?: unknown }[][]) {
        for (const m of marks) {
          if (m.layers !== undefined) {
            const key = JSON.stringify(m.layers);
            m.layers = lists.get(key) ?? (lists.set(key, m.layers), m.layers);
          }
        }
      }
      const draw: number[] = [];
      const next: number[] = [];
      for (const marks of frames) {
        await new Promise(requestAnimationFrame);
        const t = performance.now();
        w.drawLive(marks, view);
        draw.push(performance.now() - t);
        await new Promise(requestAnimationFrame);
        next.push(performance.now() - t);
      }
      return { draw, next };
    },
    [marks, view] as const,
  );
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  // One page, which loads each renderer in turn: a page behind another
  // gets no animation frames.
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: scale,
  });
  if (slowdown > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: slowdown });
  }
  const results = new Map<string, { draw: number[]; next: number[] }>();
  for (let round = 0; round < ROUNDS; round++) {
    for (const kind of KINDS) {
      for (const name of scripts.keys()) {
        await page.goto(`${url}${name}`);
        await page.waitForFunction(
          () =>
            typeof (window as { drawLive?: unknown }).drawLive === "function",
        );
        const t = await time(page, kind);
        const r = results.get(`${name} ${kind}`) ?? { draw: [], next: [] };
        // The first frames build the drawing; time the rest.
        r.draw.push(...t.draw.slice(10));
        r.next.push(...t.next.slice(10));
        results.set(`${name} ${kind}`, r);
      }
    }
  }
  const at = (a: number[], q: number) =>
    [...a].sort((x, y) => x - y)[Math.floor(a.length * q)]!;
  console.log(
    `${count} figures at ${scale}x, cpu /${slowdown}, ${ROUNDS} rounds of ${FRAMES} frames`,
  );
  for (const [name, r] of results) {
    const late = r.next.filter((t) => t > 20).length / r.next.length;
    console.log(
      `${name.padEnd(14)} draw median ${at(r.draw, 0.5).toFixed(2)} ms, p95 ${at(r.draw, 0.95).toFixed(2)} ms; next frame median ${at(r.next, 0.5).toFixed(1)} ms, p95 ${at(r.next, 0.95).toFixed(1)} ms, ${(late * 100).toFixed(1)}% past 20 ms`,
    );
  }
} finally {
  await browser.close();
  server.close();
}
