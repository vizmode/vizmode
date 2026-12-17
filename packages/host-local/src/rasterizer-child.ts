/**
 * The rasterizer's own process. resvg is native code, and a panic in it
 * aborts whatever process it runs in; here, that is only this one.
 */

import { renderAsync } from "@resvg/resvg-js";

/**
 * VizMode writes every piece of text as outlines, so resvg needs no
 * fonts. Left to itself it loads every font on the system for each
 * picture, which took 150 ms of the 155 ms a 1920-wide frame costs.
 */
const OPTIONS = { font: { loadSystemFonts: false } };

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
  | { id: number; png: Buffer }
  | { id: number; error: string };

async function draw(m: Ask): Promise<Answer> {
  try {
    const image = await renderAsync(m.svg, OPTIONS);
    // Raw pixels go straight to a video encoder: encoding them as PNG
    // costs more than drawing them.
    return m.raw === true
      ? { id: m.id, pixels: image.pixels }
      : { id: m.id, png: image.asPng() };
  } catch (err) {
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
