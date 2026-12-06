/**
 * Rasters drawn alike everywhere: fields in each colormap, smooth and
 * as cells, with a Colorbar, drawn by the viewer's renderer in Chrome
 * and by resvg from the frame writer that server frames, films and
 * video use, in the dark theme and the light one. Then a 100 by 100
 * field animating, timed as the viewer draws it. Needs Google Chrome.
 *
 *     node --test packages/host-local/e2e/raster.e2e.ts
 *
 * Pictures go to $VIZMODE_E2E_OUT (default: a temp directory).
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import type { Frame, Mark, Scene } from "@vizmode/scene";
import {
  BACKGROUND,
  LIGHT,
  STANDARD_COMPONENTS,
  evaluateScene,
  frameToSvg,
} from "@vizmode/scene";
import { build } from "esbuild";
import type { Page } from "playwright-core";
import { chromium } from "playwright-core";
import { loadShaper } from "../src/fonts.ts";

const WIDTH = 960;
const HEIGHT = 540;

const renderer = fileURLToPath(
  new URL("../../viewer/src/renderer.ts", import.meta.url),
);

const SCENE: Scene = {
  name: "fields",
  params: { t: { value: 0.3, min: 0, max: 2 } },
  camera: {},
  nodes: [
    {
      id: "viridis",
      use: "Raster",
      props: {
        f: "exp(-((x - 0.3)^2 + y^2) / (0.2 + t))",
        x: [-2, 2],
        y: [-1.5, 1.5],
        grid: [80, 60],
        width: 4,
        range: [0, 1],
      },
      place: { center: [-5, 1.8] },
    },
    {
      id: "magma",
      use: "Raster",
      props: {
        f: "sin(2 * x) * cos(3 * y) + 1",
        grid: 40,
        width: 3,
        colormap: "magma",
        range: [0, 2],
      },
      place: { center: [-0.6, 1.8] },
    },
    {
      id: "diverging",
      use: "Raster",
      props: {
        values: [
          [-1, -0.5, 0, 0.5, 1],
          [-0.5, 0, 0.5, 1, 0.5],
          [0, 0.5, 1, 0.5, 0],
          [0.5, 1, 0.5, 0, -0.5],
        ],
        width: 3,
        colormap: "diverging",
      },
      place: { center: [3.4, 1.8] },
    },
    {
      id: "key",
      use: "Colorbar",
      props: {
        colormap: "viridis",
        range: [0, 1],
        label: "level",
        marker: 0.4,
      },
      place: { center: [6.5, 1.6] },
    },
    {
      id: "hkey",
      use: "Colorbar",
      props: {
        colormap: "diverging",
        range: [-1, 1],
        orient: "horizontal",
        length: 4,
      },
      place: { center: [-3, -2.2] },
    },
  ],
};

/** Marks as JSON, their rasters' bytes as lists, for page.evaluate. */
function portable(marks: readonly Mark[]): unknown {
  return JSON.parse(
    JSON.stringify(marks, (_, v: unknown) =>
      v instanceof Uint8Array ? { bytes: [...v] } : v,
    ),
  ) as unknown;
}

/** A PNG's pixels, decoded by drawing it with resvg. */
function pixels(png: Buffer): Uint8Array {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><image width="${WIDTH}" height="${HEIGHT}" href="data:image/png;base64,${png.toString("base64")}"/></svg>`;
  return new Resvg(svg).render().pixels;
}

/**
 * How two pictures differ: the mean difference per channel, and the
 * share of pixels that differ by more than a twentieth in any channel.
 */
function compare(a: Uint8Array, b: Uint8Array): { mean: number; off: number } {
  let sum = 0;
  let off = 0;
  for (let i = 0; i < a.length; i += 4) {
    let worst = 0;
    for (let k = 0; k < 3; k++) {
      const d = Math.abs(a[i + k]! - b[i + k]!);
      sum += d;
      worst = Math.max(worst, d);
    }
    if (worst > 13) {
      off++;
    }
  }
  return { mean: sum / ((a.length / 4) * 3), off: off / (a.length / 4) };
}

/** A page running the viewer's renderer, with `draw(marks, view, theme)`. */
async function rendererPage(): Promise<{ url: string; close(): void }> {
  const bundle = await build({
    stdin: {
      contents: `import { Renderer } from ${JSON.stringify(renderer)};
        const host = document.getElementById("host");
        const r = new Renderer(host);
        const revive = (marks) => marks.map((m) => m.raster === undefined ? m
          : { ...m, raster: { ...m.raster, pixels: new Uint8Array(m.raster.pixels.bytes) } });
        window.draw = (marks, view, theme) => { r.theme = theme; r.draw(revive(marks), view); };
        window.revive = revive;
        window.drawLive = (marks, view) => r.draw(marks, view);`,
      resolveDir: path.dirname(renderer),
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    write: false,
    platform: "browser",
  });
  const js = bundle.outputFiles[0]!.text;
  const server = http.createServer((req, res) => {
    if (req.url === "/r.js") {
      res.writeHead(200, { "content-type": "text/javascript" });
      res.end(js);
    } else {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(
        `<!doctype html><body style="margin:0"><div id="host" style="width:${WIDTH}px;height:${HEIGHT}px"></div><script type="module" src="/r.js"></script></body>`,
      );
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    close: () => server.close(),
  };
}

async function open(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(
    () => typeof (window as { draw?: unknown }).draw === "function",
  );
}

void suite("rasters in the viewer and in server frames", () => {
  void test("Chrome and resvg draw the same fields, dark and light", async () => {
    const out =
      process.env.VIZMODE_E2E_OUT ??
      (await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-raster-")));
    await fs.mkdir(out, { recursive: true });
    const shaper = await loadShaper();
    const frame: Frame = evaluateScene(SCENE, STANDARD_COMPONENTS, shaper);
    assert.deepEqual(
      frame.issues.filter((i) => i.severity === "error"),
      [],
    );
    const server = await rendererPage();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({
        viewport: { width: WIDTH, height: HEIGHT },
        deviceScaleFactor: 1,
      });
      await open(page, server.url);
      for (const theme of ["dark", "light"] as const) {
        const background = theme === "dark" ? BACKGROUND : "#ffffff";
        await page.evaluate(
          ([marks, view, theme, background]) => {
            document.body.style.background = background;
            (
              window as unknown as {
                draw: (m: unknown, v: unknown, t: string) => void;
              }
            ).draw(marks, view, theme);
          },
          [portable(frame.marks), frame.view, theme, background] as const,
        );
        const shot = await page.screenshot({
          clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
        });
        const svg = frameToSvg(frame, {
          width: WIDTH,
          background,
          ...(theme === "light" ? { look: LIGHT } : {}),
        });
        const drawn = new Resvg(svg).render();
        await fs.writeFile(path.join(out, `chrome-${theme}.png`), shot);
        await fs.writeFile(path.join(out, `resvg-${theme}.png`), drawn.asPng());
        const d = compare(pixels(shot), drawn.pixels);
        console.log(
          `rasters, ${theme}: mean difference ${d.mean.toFixed(3)}, pixels off ${(d.off * 100).toFixed(3)}% (${out})`,
        );
        assert.ok(d.mean < 1, `${theme}: mean difference ${d.mean}`);
        assert.ok(d.off < 0.01, `${theme}: ${d.off * 100}% of pixels differ`);
      }
    } finally {
      await browser.close();
      server.close();
    }
  });

  void test("a 100 by 100 field animating draws within a frame's time in Chrome", async () => {
    const shaper = await loadShaper();
    const scene: Scene = {
      name: "anim",
      params: { t: { value: 0, min: 0, max: 1 } },
      camera: {},
      nodes: [
        {
          id: "heat",
          use: "Raster",
          props: {
            f: "(0.18 / (0.18 + t)) * exp(-((x - t)^2 + y^2) / (0.18 + t))",
            x: [-2, 2],
            y: [-2, 2],
            grid: 100,
            width: 6,
            colormap: "magma",
            range: [0, 1],
          },
        },
      ],
    };
    const frames: unknown[] = [];
    const t0 = performance.now();
    const n = 60;
    let view: Frame["view"] | undefined;
    for (let k = 0; k < n; k++) {
      const f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
        params: { t: k / n },
      });
      view = f.view;
      frames.push(portable(f.marks));
    }
    const evaluated = (performance.now() - t0) / n;
    const server = await rendererPage();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({
        viewport: { width: WIDTH, height: HEIGHT },
        deviceScaleFactor: 1,
      });
      await open(page, server.url);
      // Each frame is drawn in an animation frame of its own, as the
      // player draws, and the time to draw it, decoding its picture
      // included, is read on the next.
      const times = await page.evaluate(
        async ([frames, view]) => {
          const w = window as unknown as {
            revive: (m: unknown) => unknown;
            drawLive: (m: unknown, v: unknown) => void;
          };
          const live = frames.map((m) => w.revive(m));
          const draw: number[] = [];
          const paint: number[] = [];
          for (const marks of live) {
            await new Promise(requestAnimationFrame);
            const t = performance.now();
            w.drawLive(marks, view);
            draw.push(performance.now() - t);
            await new Promise(requestAnimationFrame);
            paint.push(performance.now() - t);
          }
          return { draw, paint };
        },
        [frames, view] as const,
      );
      const median = (a: number[]) =>
        [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
      const draw = median(times.draw);
      const paint = median(times.paint);
      console.log(
        `100 by 100 field: evaluated in ${evaluated.toFixed(2)} ms a frame in Node; in Chrome, drawn in a median ${draw.toFixed(2)} ms and painted by the next animation frame, ${paint.toFixed(1)} ms after the draw began`,
      );
      // Painted by the next animation frame, or the one after under
      // load: drawing a frame never costs frames of its own.
      assert.ok(draw < 8, `drawing took a median ${draw} ms`);
      assert.ok(paint < 40, `painting took a median ${paint} ms`);
    } finally {
      await browser.close();
      server.close();
    }
  });
});
