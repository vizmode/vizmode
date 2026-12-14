/**
 * Translucent nodes drawn alike everywhere: figures faded by their own
 * opacity, by a focus, by the layout that holds them, and with their
 * labels by the Bundle that holds both, and a component's group drawn
 * as an outline pass under a fill pass and faded (#222), drawn by the
 * viewer's renderer
 * in Chrome and by resvg from the frame writer that server frames,
 * films and video use. Each faded node is one picture
 * made fainter, so the two agree, and where a part covers another in
 * the solid figure, it covers it in the faded one too. Needs
 * Playwright's Chromium.
 *
 *     node --test packages/host-local/e2e/opacity.e2e.ts
 *
 * Pictures go to $VIZMODE_E2E_OUT (default: a temp directory).
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import type { Frame, Scene, SceneNode } from "@vizmode/scene";
import {
  BACKGROUND,
  STANDARD_COMPONENTS,
  circle,
  component,
  evaluateScene,
  frameToSvg,
  group,
  rect,
  z,
} from "@vizmode/scene";
import { build } from "esbuild";
import { loadShaper } from "../src/fonts.ts";
import { launchChromium } from "./launch.ts";
import { tempDir } from "../test/temp.ts";

const WIDTH = 960;
const HEIGHT = 540;

const renderer = fileURLToPath(
  new URL("../../viewer/src/renderer.ts", import.meta.url),
);

const person = (
  id: string,
  pose: string,
  color: string,
  extra: Partial<SceneNode> = {},
): SceneNode => ({
  id,
  use: "Person",
  props: { pose, color, hair: "long", hairColor: "black" },
  ...extra,
});

/** Figures set back three ways, an icon, a four-legged animal and words. */
const SCENE: Scene = {
  name: "set back",
  params: {},
  camera: {},
  nodes: [
    person("p1", "stand", "orange"),
    person("p2", "wave", "teal", { opacity: 0.3 }),
    person("p3", "point", "purple"),
    person("p4", "cheer", "blue", { opacity: 0.3 }),
    {
      id: "front",
      use: "Row",
      props: { items: ["p1", "p2", "p3", "p4"], gap: 0.6 },
      place: [{ at: "top", margin: 0.5 }, { height: 3.4 }],
    },
    person("q1", "hips", "green"),
    person("q2", "shrug", "red"),
    {
      id: "back",
      use: "Row",
      props: { items: ["q1", "q2"], gap: 0.3 },
      place: [{ at: "bottomLeft", margin: 1.2 }, { height: 2.8 }],
      opacity: 0.35,
    },
    {
      id: "hand",
      use: "Icon",
      props: { name: "hand" },
      place: [{ at: "bottomRight", margin: 1.4 }, { height: 1.8 }],
      opacity: 0.3,
    },
    {
      id: "beast",
      use: "Quadruped",
      props: { color: "chestnut", mane: "crest", tail: "hair" },
      place: [{ at: "bottom", margin: 1.3 }, { height: 2 }],
      opacity: 0.3,
    },
  ],
};

/**
 * A figure and its labels placed freely and held in a Bundle, set back
 * as one picture, the leaders still covering the figure, beside a
 * figure left solid.
 */
const BUNDLED: Scene = {
  name: "bundled",
  params: {},
  camera: {},
  nodes: [
    person("f", "point", "teal", {
      place: [{ center: [-3, -0.3] }, { height: 4.5 }],
    }),
    {
      id: "labels",
      use: "Callouts",
      props: {
        around: "f",
        labels: [
          { to: "f.head", text: "head", side: "left" },
          { to: "f.torso", text: "torso", side: "right" },
          { to: "f.footL", text: "foot", side: "left" },
        ],
      },
    },
    { id: "held", use: "Bundle", props: { items: ["f", "labels"] } },
    person("g", "stand", "orange", {
      place: [{ center: [3, -0.3] }, { height: 4.5 }],
    }),
  ],
};

/**
 * Two solids drawn as one, an outline under a fill, in a group at the
 * opacity `fade`: the outline must not show through the fill.
 */
const Solid = component({
  props: z.object({ fade: z.number() }),
  render: (p) => {
    const shapes = (o: Record<string, unknown>) => [
      circle(1.1, { at: [-0.7, 0], ...o }),
      rect(2.2, 1.6, { at: [0.8, 0], ...o }),
    ];
    return [
      group({ key: "solid", opacity: p.fade }, [
        group(
          { key: "outline" },
          shapes({ fill: null, stroke: "red", width: 0.3 }),
        ),
        group({ key: "body" }, shapes({ fill: "orange", stroke: null })),
      ]),
    ];
  },
});

const SOLIDS: Scene = {
  name: "solids",
  params: {},
  camera: {},
  nodes: [0.15, 0.5, 1].map((fade, i) => ({
    id: `s${i}`,
    use: "Solid",
    props: { fade },
    place: { center: [-4.5 + 4.5 * i, 0] },
  })),
};

/** A page running the viewer's renderer, with `draw(marks, view)`. */
async function rendererPage(): Promise<{ url: string; close(): void }> {
  const bundle = await build({
    stdin: {
      contents: `import { Renderer } from ${JSON.stringify(renderer)};
        const r = new Renderer(document.getElementById("host"));
        window.draw = (marks, view) => r.draw(marks, view);`,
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
        `<!doctype html><body style="margin:0;background:${BACKGROUND}"><div id="host" style="width:${WIDTH}px;height:${HEIGHT}px"></div><script type="module" src="/r.js"></script></body>`,
      );
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    close: () => server.close(),
  };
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

void suite("translucent nodes in the viewer and in server frames", () => {
  void test("Chrome and resvg draw faded and dimmed figures alike, each as one picture", async () => {
    const out =
      process.env.VIZMODE_E2E_OUT ?? (await tempDir("vizmode-opacity-"));
    await fs.mkdir(out, { recursive: true });
    const shaper = await loadShaper();
    // Each frame, and how many groups at least it draws.
    const frames: [string, Frame, number][] = [
      ["faded", evaluateScene(SCENE, STANDARD_COMPONENTS, shaper), 4],
      [
        "focus",
        evaluateScene({ ...SCENE, focus: ["p3"] }, STANDARD_COMPONENTS, shaper),
        4,
      ],
      [
        "bundle",
        evaluateScene(
          {
            ...BUNDLED,
            nodes: BUNDLED.nodes.map((n) =>
              n.id === "held" ? { ...n, opacity: 0.3 } : n,
            ),
          },
          STANDARD_COMPONENTS,
          shaper,
        ),
        1,
      ],
      [
        "groups",
        evaluateScene(
          SOLIDS,
          new Map([...STANDARD_COMPONENTS, ["Solid", Solid]]),
          shaper,
        ),
        2,
      ],
      [
        "bundle-focus",
        evaluateScene(
          { ...BUNDLED, focus: ["g"] },
          STANDARD_COMPONENTS,
          shaper,
        ),
        1,
      ],
    ];
    const server = await rendererPage();
    const browser = await launchChromium();
    try {
      const page = await browser.newPage({
        viewport: { width: WIDTH, height: HEIGHT },
        deviceScaleFactor: 1,
      });
      await page.goto(server.url);
      await page.waitForFunction(
        () => typeof (window as { draw?: unknown }).draw === "function",
      );
      for (const [name, frame, least] of frames) {
        assert.deepEqual(
          frame.issues.filter((i) => i.severity === "error"),
          [],
        );
        await page.evaluate(
          ([marks, view]) => {
            (
              window as unknown as { draw: (m: unknown, v: unknown) => void }
            ).draw(marks, view);
          },
          [JSON.parse(JSON.stringify(frame.marks)), frame.view] as const,
        );
        // Each faded node is a group in the live drawing too.
        const groups = await page.evaluate(
          () => document.querySelectorAll("svg.stage g[opacity]").length,
        );
        assert.ok(groups >= least, `${name}: ${groups} groups`);
        const shot = await page.screenshot({
          clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
        });
        const drawn = new Resvg(frameToSvg(frame, { width: WIDTH })).render();
        await fs.writeFile(path.join(out, `chrome-${name}.png`), shot);
        await fs.writeFile(path.join(out, `resvg-${name}.png`), drawn.asPng());
        const d = compare(pixels(shot), drawn.pixels);
        console.log(
          `${name}: mean difference ${d.mean.toFixed(3)}, pixels off ${(d.off * 100).toFixed(3)}% (${out})`,
        );
        assert.ok(d.mean < 1, `${name}: mean difference ${d.mean}`);
        assert.ok(d.off < 0.01, `${name}: ${d.off * 100}% of pixels differ`);
      }
    } finally {
      await browser.close();
      server.close();
    }
  });
});
