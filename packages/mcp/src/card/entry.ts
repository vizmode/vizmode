/**
 * The card isolate: a Dynamic Worker with no network that draws a
 * story's share card (card-draw.ts) from its facts and its poster's
 * PNG, and rasterizes it with resvg's WebAssembly build, as the
 * rasterizer isolate does a frame. It is apart from the Worker that
 * asks for it because fontkit, the faces and resvg's memory would
 * otherwise count against every Durable Object sharing that isolate;
 * here they cost only this one, made once and kept while cards are
 * drawn (engine/isolates.ts).
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import type { CardFacts } from "./card.ts";
import type { CardKit } from "./card-draw.ts";
import { cardKit, cardSvg } from "./card-draw.ts";
import display from "./fonts/InterDisplay-SemiBold.woff2";
import strong from "./fonts/Inter-SemiBold.ttf";
import text from "./fonts/Inter-Regular.ttf";
import symbols from "./fonts/JetBrainsMono-Bold.ttf";
import lockup from "./lockup.svg";
import wasm from "./resvg.wasm";

/** Every letter arrives as an outline, so resvg needs no fonts. */
const OPTIONS = { font: { loadSystemFonts: false } };

/** resvg's linear memory, caught as it is instantiated (see raster/entry.ts). */
let memory: WebAssembly.Memory | undefined;
const instantiate = WebAssembly.instantiate.bind(WebAssembly);
WebAssembly.instantiate = async (
  module: WebAssembly.Module,
  imports?: WebAssembly.Imports,
) => {
  const instance = await instantiate(module, imports);
  memory = instance.exports["memory"] as WebAssembly.Memory;
  return instance;
};

let ready: Promise<void> | undefined;
let kit: CardKit | undefined;

export default class Carder extends WorkerEntrypoint {
  /** The card as a PNG, 1200 × 630. */
  async png(facts: CardFacts, poster: Uint8Array): Promise<Uint8Array> {
    ready ??= initWasm(wasm);
    await ready;
    kit ??= cardKit({
      display: new Uint8Array(display),
      strong: new Uint8Array(strong),
      text: new Uint8Array(text),
      symbols: new Uint8Array(symbols),
      lockup,
    });
    // Both freed at once, as the rasterizer isolate frees its own, not
    // left to finalizers that run only between calls.
    const resvg = new Resvg(cardSvg(facts, poster, kit), OPTIONS);
    const image = resvg.render();
    resvg.free();
    try {
      return image.asPng();
    } finally {
      image.free();
    }
  }

  /** The bytes of resvg's linear memory, 0 before the first card. */
  memory(): number {
    return memory?.buffer.byteLength ?? 0;
  }
}
