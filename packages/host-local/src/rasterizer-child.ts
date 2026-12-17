/**
 * The rasterizer's own process: resvg's WebAssembly build for every
 * picture the model or a page is given, and its native build for a
 * video's frames. A panic in native code aborts whatever process it
 * runs in, and one in WebAssembly leaves resvg unusable; here, either
 * costs only this process.
 *
 * The WebAssembly build is the one the hosted service draws with (mcp's
 * raster isolate), and it draws the same pixels here, so a picture the
 * model judges is the same picture locally and hosted. The native build
 * of the same release rounds a few edge pixels of some strokes
 * differently (notebooks/ci.md, "2026-12-17: one rasterizer for what the
 * model sees; a component's `**`"). A video is never drawn by the service, which leaves
 * videos to the person's browser, so its frames keep the native build,
 * which draws a frame in half the time.
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import { renderAsync } from "@resvg/resvg-js";
import { Resvg, initWasm } from "@resvg/resvg-wasm";

/**
 * VizMode writes every piece of text as outlines, so resvg needs no
 * fonts. Left to itself it loads every font on the system for each
 * picture, which took 150 ms of the 155 ms a 1920-wide frame costs.
 */
const OPTIONS = { font: { loadSystemFonts: false } };

/**
 * The WebAssembly global, as this file uses it: the package's types
 * (lib esnext and Node's) declare its types but not the value.
 */
interface Wasm {
  instantiate(
    module: object,
    imports?: object,
  ): Promise<{ readonly exports: Record<string, unknown> }>;
  readonly Module: new (bytes: Uint8Array) => object;
  readonly RuntimeError: new () => Error;
}
const wasm = (globalThis as unknown as { WebAssembly: Wasm }).WebAssembly;

/**
 * resvg's linear memory, caught as it is instantiated, since its glue
 * does not export it: it only ever grows, and the parent replaces this
 * process once it holds too much (rasterizer.ts).
 */
let memory: { readonly buffer: ArrayBuffer } | undefined;
let ready: Promise<void> | undefined;

function wasmReady(): Promise<void> {
  if (ready === undefined) {
    const instantiate = wasm.instantiate.bind(wasm);
    wasm.instantiate = async (module, imports) => {
      const instance = await instantiate(module, imports);
      memory = instance.exports.memory as { buffer: ArrayBuffer };
      return instance;
    };
    const bytes = fs.readFileSync(
      createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm"),
    );
    ready = initWasm(new wasm.Module(bytes) as Parameters<typeof initWasm>[0]);
  }
  return ready;
}

interface Ask {
  readonly id: number;
  readonly svg: string;
  readonly raw?: boolean;
}

const asks: Ask[] = [];
let drawing = false;

process.on("message", (m: Ask) => {
  asks.push(m);
  if (!drawing) {
    drawing = true;
    void drawAll();
  }
});

/**
 * Draws the pictures asked for one at a time, each sent before the next
 * is begun, so the process holds one picture however many are asked for
 * at once. resvg frees a picture's memory only in a finalizer, which
 * Node runs from the event loop, and pictures arriving together are
 * handed over in a single turn of it: drawn straight away, synchronously,
 * every picture of a burst stayed held until the burst ended. Each
 * renderAsync answers in a turn of its own, and sending each picture
 * before drawing the next keeps a burst's pixels from queuing here
 * faster than the parent reads them (notebooks/ci.md, "resvg's memory").
 */
async function drawAll(): Promise<void> {
  try {
    while (true) {
      const m = asks.shift();
      if (m === undefined) {
        return;
      }
      await send(await draw(m));
    }
  } finally {
    drawing = false;
  }
}

type Answer =
  | { id: number; pixels: Buffer }
  | { id: number; png: Uint8Array; held: number }
  | { id: number; error: string };

async function draw(m: Ask): Promise<Answer> {
  try {
    if (m.raw === true) {
      // Raw pixels go straight to a video encoder: encoding them as PNG
      // costs more than drawing them.
      return { id: m.id, pixels: (await renderAsync(m.svg, OPTIONS)).pixels };
    }
    await wasmReady();
    const resvg = new Resvg(m.svg, OPTIONS);
    const image = resvg.render();
    resvg.free();
    try {
      return {
        id: m.id,
        png: image.asPng(),
        held: memory?.buffer.byteLength ?? 0,
      };
    } finally {
      image.free();
    }
  } catch (err) {
    if (err instanceof wasm.RuntimeError) {
      // A panic trapped resvg midway, and it can draw no more. The
      // process ends, as a native panic ends it: the parent reports the
      // picture in the same words, with resvg's own (written to stderr
      // as it panicked) as the cause, and starts another for the next.
      console.error(err);
      process.exit(1);
    }
    return {
      id: m.id,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Settles once the answer is written to the parent. */
function send(answer: Answer): Promise<void> {
  return new Promise((resolve) => {
    process.send!(answer, undefined, undefined, () => resolve());
  });
}
