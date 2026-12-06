/**
 * The rasterizer's own process. resvg is native code, and a panic in it
 * aborts whatever process it runs in; here, that is only this one.
 */

import { Resvg } from "@resvg/resvg-js";

/**
 * VizMode writes every piece of text as outlines, so resvg needs no
 * fonts. Left to itself it loads every font on the system for each
 * picture, which took 150 ms of the 155 ms a 1920-wide frame costs.
 */
const OPTIONS = { font: { loadSystemFonts: false } };

process.on("message", (m: { id: number; svg: string; raw?: boolean }) => {
  try {
    const image = new Resvg(m.svg, OPTIONS).render();
    // Raw pixels go straight to a video encoder: encoding them as PNG
    // costs more than drawing them.
    process.send!(
      m.raw === true
        ? { id: m.id, pixels: image.pixels }
        : { id: m.id, png: image.asPng() },
    );
  } catch (err) {
    process.send!({
      id: m.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
