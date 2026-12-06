/**
 * Effects drawn alike everywhere: the same frame, with gradients, a
 * gradient along a stroke, blur, glow and screen blending, drawn by the
 * viewer's renderer in Chrome and by resvg from the frame writer that
 * server frames, films and video use. The two pictures must agree, in
 * the dark theme and in the light one. Needs Google Chrome.
 *
 *     node --test packages/host-local/e2e/effects.e2e.ts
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
import type { Frame } from "@vizmode/scene";
import {
  BACKGROUND,
  LIGHT,
  STANDARD_COMPONENTS,
  VIZMODE_MODULE as V,
  component,
  evaluateScene,
  frameToSvg,
  z,
} from "@vizmode/scene";
import { build } from "esbuild";
import type { Browser } from "playwright-core";
import { chromium, webkit } from "playwright-core";
import { loadShaper } from "../src/fonts.ts";

const WIDTH = 960;
const HEIGHT = 540;

const renderer = fileURLToPath(
  new URL("../../viewer/src/renderer.ts", import.meta.url),
);

/** Every effect, and plain marks beside them as a baseline. */
const Effects = component({
  props: z.object({}),
  render: () => [
    V.rect(2.4, 1.4, {
      key: "lin",
      at: [-5, 2],
      fill: V.linear([-1.2, 0], [1.2, 0], ["blue", "white"]),
      stroke: null,
      rotate: 20,
    }),
    V.circle(0.8, {
      key: "rad",
      at: [-2, 2],
      fill: V.radial([0, 0], 0.8, ["white", "teal", "transparent"], {
        focus: [-0.3, 0.3],
      }),
      stroke: null,
    }),
    V.arc(1, 20, 160, {
      key: "sharp",
      at: [1, 1.5],
      color: "white",
      width: 0.1,
    }),
    V.arc(1, 20, 160, {
      key: "glow",
      at: [3.6, 1.5],
      color: "#5fd7ff",
      width: 0.1,
      glow: 0.5,
    }),
    V.circle(0.5, {
      key: "blur",
      at: [6, 2],
      fill: "orange",
      stroke: null,
      blur: 0.3,
    }),
    V.circle(0.7, {
      key: "s1",
      at: [-5.4, -1],
      fill: "#a03020",
      stroke: null,
      blend: "screen",
    }),
    V.circle(0.7, {
      key: "s2",
      at: [-4.6, -1],
      fill: "#a03020",
      stroke: null,
      blend: "screen",
    }),
    V.arc(1.6, 160, 20, {
      key: "ribbon",
      at: [-1, -2.2],
      width: 0.9,
      cap: "butt",
      stroke: V.along(["transparent", "#5fd7ff", "white"]),
    }),
    V.curve(
      [
        [2, -1],
        [3, -2],
        [4.5, -0.8],
        [6, -2],
      ],
      {
        key: "trail",
        width: 0.25,
        stroke: V.along(["transparent", "orange", "yellow"]),
        glow: 0.3,
        blend: "screen",
      },
    ),
    V.group({ key: "clipped", clip: [5.5, -3.6, 7.5, -2.6] }, [
      V.circle(0.6, {
        key: "c",
        at: [6.5, -3.1],
        fill: "pink",
        stroke: null,
        glow: 0.4,
      }),
    ]),
    V.text("plain text", { key: "t", at: [-7, -3.4], size: 0.4 }),
  ],
});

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

/** The frame both renderers draw, and the page the viewer's renderer runs in. */
async function setup(): Promise<{
  frame: Frame;
  url: string;
  close: () => void;
}> {
  const shaper = await loadShaper();
  const library = new Map([...STANDARD_COMPONENTS, ["Effects", Effects]]);
  const frame: Frame = evaluateScene(
    {
      name: "fx",
      nodes: [{ id: "fx", use: "Effects" }],
      params: {},
      camera: {},
    },
    library,
    shaper,
  );
  assert.deepEqual(
    frame.issues.filter((i) => i.severity === "error"),
    [],
  );
  const bundle = await build({
    stdin: {
      contents: `import { Renderer } from ${JSON.stringify(renderer)};
        const host = document.getElementById("host");
        const r = new Renderer(host);
        window.draw = (marks, view, theme) => { r.theme = theme; r.draw(marks, view); };`,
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
    frame,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    close: () => server.close(),
  };
}

/**
 * Draws the frame in a browser, in each theme, and compares it with
 * resvg's picture of the same frame.
 */
async function agree(browser: Browser, name: string): Promise<void> {
  const out =
    process.env.VIZMODE_E2E_OUT ??
    (await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-effects-")));
  await fs.mkdir(out, { recursive: true });
  const { frame, url, close } = await setup();
  try {
    const page = await browser.newPage({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 1,
    });
    await page.goto(url);
    await page.waitForFunction(
      () => typeof (window as { draw?: unknown }).draw === "function",
    );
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
        [
          JSON.parse(JSON.stringify(frame.marks)),
          frame.view,
          theme,
          background,
        ] as const,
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
      await fs.writeFile(path.join(out, `${name}-${theme}.png`), shot);
      await fs.writeFile(path.join(out, `resvg-${theme}.png`), drawn.asPng());
      const d = compare(pixels(shot), drawn.pixels);
      console.log(
        `${name}, ${theme}: mean difference ${d.mean.toFixed(3)}, pixels off ${(d.off * 100).toFixed(3)}% (${out})`,
      );
      assert.ok(d.mean < 1, `${theme}: mean difference ${d.mean}`);
      assert.ok(d.off < 0.01, `${theme}: ${d.off * 100}% of pixels differ`);
    }
  } finally {
    close();
  }
}

void suite("effects in the viewer and in server frames", () => {
  void test("Chrome and resvg draw the same picture, dark and light", async () => {
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      await agree(browser, "chrome");
    } finally {
      await browser.close();
    }
  });

  void test("WebKit and resvg draw the same picture, dark and light", async (t) => {
    const browser = await webkit.launch().catch(() => null);
    if (browser === null) {
      t.skip("Playwright's WebKit is not installed");
      return;
    }
    try {
      await agree(browser, "webkit");
    } finally {
      await browser.close();
    }
  });
});
